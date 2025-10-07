import json
import logging
import os
from typing import Any, Dict, Tuple

import boto3
from botocore.client import BaseClient

logger = logging.getLogger()
logger.setLevel(logging.INFO)

# --------------------------- AWS CLIENTS ---------------------------- #
DYNAMODB_RESOURCE = boto3.resource("dynamodb")
BEDROCK_AGENT_CLIENT = boto3.client("bedrock-agent")
EVENTS_CLIENT = boto3.client("events")
# -------------------------------------------------------------------- #


def _process_kb_item(
    item: Dict[str, Any],
    cdk_kb_ids: set,
    cdk_rule_names: set,
    processed_kbs: set,
    processed_rules: set,
    bedrock: BaseClient,
    events: BaseClient,
) -> Tuple[int, int]:
    """
    Process a single knowledge base inventory item.

    Returns:
        Tuple[int, int]: (cleanup_count_increment, preserved_count_increment)
    """
    kb_id = item.get("KnowledgeBaseId")
    data_source_id = item.get("DataSourceId")
    rule_name = item.get("S3DataProcessingRuleName")

    logger.info(
        f"Processing KB: {kb_id}, DataSource: {data_source_id}, Rule: {rule_name}"
    )

    # Check if this is a CDK-created knowledge base (by KB ID)
    if kb_id in cdk_kb_ids:
        logger.info(f"Preserving CDK-created knowledge base: {kb_id}")
        return 0, 1  # No cleanup, increment preserved count

    # This is a user-created knowledge base - clean it up
    logger.info(f"Cleaning up user-created knowledge base: {kb_id}")

    # Handle knowledge base deletion (avoid duplicates)
    if kb_id not in processed_kbs:
        try:
            # Check KB status before attempting deletion
            logger.info(f"Checking status of knowledge base: {kb_id}")
            kb_info = bedrock.get_knowledge_base(knowledgeBaseId=kb_id)
            status = kb_info["knowledgeBase"]["status"]

            if status == "ACTIVE":
                # Delete the knowledge base
                logger.info(f"Deleting knowledge base: {kb_id}")
                bedrock.delete_knowledge_base(knowledgeBaseId=kb_id)
                logger.info(f"Successfully deleted knowledge base: {kb_id}")
            elif status in [
                "CREATING",
                "DELETING",
                "UPDATING",
                "FAILED",
                "DELETE_UNSUCCESSFUL",
            ]:
                logger.info(f"Skipping KB {kb_id} - status:{status}")
            else:
                logger.warning(
                    f"KB {kb_id} in unexpected status: {status}, skipping deletion"
                )

            processed_kbs.add(kb_id)

        except Exception as e:
            logger.error(
                f"Failed to delete knowledge base {kb_id}. KB might have already been deleted. Error: {str(e)}"
            )
            processed_kbs.add(kb_id)  # Mark as processed to avoid retry
    else:
        logger.info(f"Skipping already processed knowledge base: {kb_id}")

    # Handle EventBridge rule deletion (avoid duplicates)
    # Only delete rules that are NOT CDK-created (exact name matching)
    if rule_name and rule_name not in processed_rules:
        # Check if this is a CDK-created rule (by exact rule name)
        if rule_name in cdk_rule_names:
            logger.info(f"Preserving CDK-created EventBridge rule: {rule_name}")
        else:
            # This is a user-created rule - delete it
            try:
                logger.info(f"Deleting user-created EventBridge rule: {rule_name}")

                # First, remove all targets from the rule
                try:
                    targets_response = events.list_targets_by_rule(Rule=rule_name)
                    if targets_response.get("Targets"):
                        target_ids = [
                            target["Id"] for target in targets_response["Targets"]
                        ]
                        events.remove_targets(Rule=rule_name, Ids=target_ids)
                        logger.info(f"Removed targets from rule: {rule_name}")
                except Exception as e:
                    logger.error(
                        f"Failed to remove targets from rule {rule_name}: {str(e)}"
                    )

                # Then delete the rule
                events.delete_rule(Name=rule_name)
                logger.info(f"Successfully deleted EventBridge rule: {rule_name}")

            except Exception as e:
                logger.error(f"Failed to delete EventBridge rule {rule_name}: {str(e)}")
                # Continue with other cleanup operations

        processed_rules.add(rule_name)
    elif rule_name:
        logger.info(f"Skipping already processed EventBridge rule: {rule_name}")

    return 1, 0  # Increment cleanup count, no preserved count increment


def handler(event: Dict[str, Any], context: Any) -> Dict[str, Any]:
    """
    Custom resource handler for cleanup operations during stack deletion.
    Only runs when RequestType is 'Delete'.

    This Lambda cleans up user-created knowledge bases and EventBridge rules
    while preserving CDK-created resources.
    """

    logger.info(f"Received event: {json.dumps(event)}")

    request_type = event.get("RequestType")

    if request_type == "Delete":
        logger.info("Running cleanup during stack deletion")

        try:
            # Get CDK knowledge base IDs to preserve
            cdk_kb_ids = set()
            cdk_kb_ids_env = os.environ.get("CDK_KNOWLEDGE_BASE_IDS", "")
            if cdk_kb_ids_env:
                cdk_kb_ids = set(cdk_kb_ids_env.split(","))

            # Get CDK rule names to identify CDK-created rules
            cdk_rule_names = set()
            cdk_rule_names_env = os.environ.get("CDK_RULE_NAMES", "")
            if cdk_rule_names_env:
                cdk_rule_names = set(cdk_rule_names_env.split(","))

            logger.info(f"CDK Knowledge Base IDs to preserve: {cdk_kb_ids}")
            logger.info(f"CDK Rule names to preserve: {cdk_rule_names}")

            # Get knowledge base inventory table
            kb_inventory_table_name = os.environ.get("KB_INVENTORY_TABLE")
            if not kb_inventory_table_name:
                logger.error("KB_INVENTORY_TABLE environment variable not set")
                return _success_response("No KB inventory table configured")

            kb_table = DYNAMODB_RESOURCE.Table(kb_inventory_table_name)

            # Scan the knowledge base inventory table
            logger.info("Scanning knowledge base inventory table")
            response = kb_table.scan()

            cleanup_count = 0
            preserved_count = 0
            processed_kbs = set()  # Track processed KBs to avoid duplicates
            processed_rules = set()  # Track processed rules to avoid duplicates

            for item in response["Items"]:
                cleanup_inc, preserved_inc = _process_kb_item(
                    item,
                    cdk_kb_ids,
                    cdk_rule_names,
                    processed_kbs,
                    processed_rules,
                    BEDROCK_AGENT_CLIENT,
                    EVENTS_CLIENT,
                )
                cleanup_count += cleanup_inc
                preserved_count += preserved_inc

            # Handle pagination if there are more items
            while "LastEvaluatedKey" in response:
                logger.info("Scanning next page of knowledge base inventory")
                response = kb_table.scan(ExclusiveStartKey=response["LastEvaluatedKey"])

                for item in response["Items"]:
                    cleanup_inc, preserved_inc = _process_kb_item(
                        item,
                        cdk_kb_ids,
                        cdk_rule_names,
                        processed_kbs,
                        processed_rules,
                        BEDROCK_AGENT_CLIENT,
                        EVENTS_CLIENT,
                    )
                    cleanup_count += cleanup_inc
                    preserved_count += preserved_inc

            logger.info(
                f"Cleanup completed successfully. Cleaned up: {cleanup_count}, Preserved: {preserved_count}"
            )

        except Exception as e:
            logger.error(f"Error during cleanup: {str(e)}")
            # Continue with stack deletion even if cleanup fails
            logger.warning("Continuing with stack deletion despite cleanup errors")

    else:
        logger.info(f"No action needed for RequestType: {request_type}")

    # Return success response
    return _success_response("Cleanup operation completed")


def _success_response(message: str) -> Dict[str, Any]:
    """Helper function to return a success response"""
    return {
        "Status": "SUCCESS",
        "PhysicalResourceId": "cleanup-resource-id",
        "Data": {"Message": message},
    }
