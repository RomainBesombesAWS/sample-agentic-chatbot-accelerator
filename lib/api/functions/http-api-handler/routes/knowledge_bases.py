# ---------------------------------------------------------------------------- #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ---------------------------------------------------------------------------- #
import os
import boto3
from retrying import retry
from datetime import datetime, timezone

from boto3.dynamodb.conditions import Attr, Key

from typing import Sequence, Mapping, Dict, Any
from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.event_handler.appsync import Router
from genai_core.api_helper.auth import fetch_user_id
from genai_core.aoss.index_ops import IndexManager
from botocore.exceptions import ClientError

from genai_core.api_helper.types import (
    KnowledgeBase,
    S3DataSource,
    S3Document,
    KnowledgeBaseProps,
    ChunkingType,
    DataSource as DataSourceInput,
)
from genai_core.api_helper.types import StatusResponse

from genai_core.aoss.types import VectorDatabaseConfiguration, Precision, DistanceType

from genai_core.exceptions import ReadFromDynamoError

from genai_core.processing.utils import generate_doc_hash

# ------------------------- Lambda Powertools ------------------------ #
tracer = Tracer()
router = Router()
logger = Logger(service="graphQL-knowledgeBasesRoute")
# -------------------------------------------------------------------- #

# ---------------------- AWS CLIENTS/RESOURCES ----------------------- #
BEDROCK_AGENT_CLIENT = boto3.client("bedrock-agent")
DYNAMO_DB_RESOURCE = boto3.resource("dynamodb")
S3_CLIENT = boto3.client("s3")
# -------------------------------------------------------------------- #

# ------------------------- Environment Variables ------------------------ #
AWS_REGION = os.environ.get("AWS_DEFAULT_REGION")
AWS_ACCOUNT = boto3.client("sts").get_caller_identity().get("Account")
ENV_PREFIX = os.environ.get("ENV_PREFIX")
DOCUMENT_TABLE_NAME = os.environ.get("DOCUMENT_TABLE_NAME")
KB_INVENTORY_TABLE_NAME = os.environ.get("KB_INVENTORY_TABLE_NAME")
KB_ROLE_ARN = os.environ.get("KB_ROLE_ARN")
COLLECTION_ID = os.environ.get("COLLECTION_ID")
STACK_NAME = os.environ.get("STACK_NAME", "Logos")
DATA_BUCKET_ARN = os.environ.get("DATA_BUCKET_ARN")
# ------------------------------------------------------------------------ #


@router.resolver(field_name="listKnowledgeBases")
@tracer.capture_method
@fetch_user_id(router)
def list_knowledge_bases(user_id: str) -> Sequence[Mapping]:
    """List knowledge bases created with Logos in the current environment.

    This function retrieves all knowledge bases from Amazon Bedrock and filters them based on:
    - Active status
    - Stack tag matching 'logos'
    - Environment tag matching ENV_PREFIX
    - Created by CDK or the current user

    Args:
        user_id (str): ID of the current user making the request

    Returns:
        Sequence[Mapping]: List of matching knowledge bases with their details defined according to `KnowledgeBase` interface

    Raises:
        ClientError: If there is an error calling the Bedrock API
    """
    knowledge_bases = []
    logger.info(
        f"Listing Knowledge bases created with Logos in {ENV_PREFIX if ENV_PREFIX else "???"} environment"
    )
    try:
        response = BEDROCK_AGENT_CLIENT.list_knowledge_bases()
        for kb in response.get("knowledgeBaseSummaries", []):
            kb_arn = f"arn:aws:bedrock:{AWS_REGION}:{AWS_ACCOUNT}:knowledge-base/{kb["knowledgeBaseId"]}"
            kb_tags = BEDROCK_AGENT_CLIENT.list_tags_for_resource(resourceArn=kb_arn)

            tags = kb_tags.get("tags", {})
            created_by = tags.get("CreatedBy", "Admin")
            if (
                kb["status"] == "ACTIVE"
                and tags.get("Stack", "missing").lower() == STACK_NAME.lower()
                and tags.get("Environment", "missing").lower() == ENV_PREFIX
                and (created_by in ("Admin", user_id))
            ):
                kb_match = KnowledgeBase(
                    name=kb["name"],
                    id=kb["knowledgeBaseId"],
                    arn=kb_arn,
                    description=kb.get("description"),
                    owner=created_by,
                )
                logger.info(f"Matching KB created by {created_by}")
                logger.info(kb_match)
                knowledge_bases.append(kb_match.model_dump(exclude_none=True))
    except ClientError as err:
        logger.exception(err)
        raise

    logger.info(f"Found {len(knowledge_bases)} knowledge bases")
    return knowledge_bases


@router.resolver(field_name="listDataSources")
@tracer.capture_method
@fetch_user_id(router)
def list_data_sources(user_id: str, kbId: str) -> Sequence[Mapping]:
    """List data sources associated with a knowledge base.

    This function retrieves all data sources from a specified knowledge base in Amazon Bedrock and filters them based on:
    - Available status
    - S3 data source type

    Args:
        user_id (str): ID of the current user making the request
        kbId (str): ID of the knowledge base to list data sources from

    Returns:
        Sequence[Mapping]: List of matching data sources with their details defined according to `S3DataSource` interface

    Raises:
        ClientError: If there is an error calling the Bedrock API
    """
    data_sources = []
    logger.info(
        f"[User {user_id}]: Listing data sources associated to the Knowledge Base {kbId}"
    )
    try:
        response = BEDROCK_AGENT_CLIENT.list_data_sources(knowledgeBaseId=kbId)

        for data_source in response.get("dataSourceSummaries", []):
            data_source_id = data_source["dataSourceId"]
            detailed_response = BEDROCK_AGENT_CLIENT.get_data_source(
                knowledgeBaseId=kbId,
                dataSourceId=data_source_id,
            )
            ds_configuration = detailed_response.get("dataSource", {}).get(
                "dataSourceConfiguration", {}
            )
            ds_type = ds_configuration.get("type")

            ds_status = data_source.get("status")

            # note that it is not possible to associate tags to KB data source / assuming that KB was created with Logos
            if ds_status == "AVAILABLE" and ds_type == "S3":
                match_ds = S3DataSource(
                    name=data_source["name"],
                    id=data_source_id,
                    prefixes=ds_configuration["s3Configuration"]["inclusionPrefixes"],
                    description=data_source.get("description"),
                )
                logger.info(match_ds)
                data_sources.append(match_ds.model_dump(exclude_none=True))

    except ClientError as err:
        logger.exception(err)
        raise

    logger.info(f"Found {len(data_sources)} data sources")
    return data_sources


@router.resolver(field_name="listDocuments")
@tracer.capture_method
@fetch_user_id(router)
def list_documents(user_id: str, prefixes: Sequence[str]) -> Sequence[Mapping]:
    """List documents stored in DynamoDB that match the given S3 prefixes.

    Args:
        user_id (str): ID of the current user making the request
        prefixes (Sequence[str]): List of S3 prefixes to filter documents by

    Returns:
        Sequence[Mapping]: List of matching documents with their details defined according to S3Document interface

    Raises:
        ValueError: If DOCUMENT_TABLE_NAME environment variable is not defined
        ReadFromDynamoError: If there is an error querying the DynamoDB table
    """
    if not DOCUMENT_TABLE_NAME:
        raise ValueError("Environment variable DOCUMENT_TABLE_NAME is not defined")

    table = DYNAMO_DB_RESOURCE.Table(DOCUMENT_TABLE_NAME)

    def _query() -> Sequence:
        filter_expression = Attr("DataSourcePrefix").is_in(prefixes)
        projection_expression = "BucketName, DocumentType, ObjectName, RawInputPrefix"

        response = table.scan(
            FilterExpression=filter_expression,
            ProjectionExpression=projection_expression,
        )
        return response.get("Items", [])

    try:
        documents = _query()
    except ClientError as err:
        logger.exception(err)
        raise ReadFromDynamoError(DOCUMENT_TABLE_NAME) from err
    logger.info(
        f"[User {user_id}]: Found {len(documents)} under S3 data sources prefixes {prefixes}"
    )
    return [S3Document(**item).as_query_response() for item in documents]


@router.resolver(field_name="deleteDocument")
@tracer.capture_method
@fetch_user_id(router)
def delete_document(user_id: str, uri: str) -> Mapping:
    """Remove S3 document given uri.

    Args:
        user_id (str): ID of the current user making the request
        uri (str): S3 URI of document to delete in format s3://bucket/key

    Returns:
        Mapping: Dictionary containing:
            - id (str): The original S3 URI
            - deleted (bool): True if document was deleted successfully, False otherwise

    Raises:
        ClientError: If there is an error deleting from S3
        ValueError: If URI is not in valid format (must be s3://bucket/key)
    """
    logger.info(f"[User {user_id}]: Deleting document {uri}")
    response = {"id": uri, "deleted": False}

    try:
        if not uri.startswith("s3://"):
            raise ValueError("URI must start with s3://")

        parts = uri.replace("s3://", "").split("/", 1)
        if len(parts) != 2:
            raise ValueError("Invalid S3 URI format")

        bucket = parts[0]
        key = parts[1]

        S3_CLIENT.delete_object(Bucket=bucket, Key=key)

        logger.info(f"Successfully deleted s3://{bucket}/{key}")
        response["deleted"] = True

    except ClientError as err:
        logger.exception(err)

    return response


@router.resolver(field_name="getInputPrefix")
@tracer.capture_method
@fetch_user_id(router)
def get_input_prefix(user_id: str, kbId: str, dataSourceID: str) -> str:
    """Get the raw input prefix associated with a knowledge base data source.

    Args:
        user_id (str): ID of the current user making the request
        kbId (str): ID of the knowledge base
        dataSourceID (str): ID of the data source within the knowledge base

    Returns:
        str: The raw input prefix associated with the data source

    Raises:
        ValueError: If KB_INVENTORY_TABLE_NAME environment variable is not defined
        ReadFromDynamoError: If there is an error querying the DynamoDB table
        AssertionError: If the query returns more than one item (should be unique)
        KeyError: If the RawInputPrefix attribute is missing from the item
    """
    if not KB_INVENTORY_TABLE_NAME:
        raise ValueError("Environment variable KB_INVENTORY_TABLE_NAME is not defined")
    table = DYNAMO_DB_RESOURCE.Table(KB_INVENTORY_TABLE_NAME)

    logger.info(
        f"User {user_id} is asking for the input data prefix associated with data source [{dataSourceID}] of the KB [{kbId}]"
    )

    try:
        response = table.query(
            KeyConditionExpression=Key("KnowledgeBaseId").eq(kbId)
            & Key("DataSourceId").eq(dataSourceID),
            ProjectionExpression="RawInputPrefix",
        )

    except ClientError as err:
        logger.exception(err)
        raise ReadFromDynamoError(KB_INVENTORY_TABLE_NAME) from err

    items = response.get("Items", [])
    if len(items) != 1:
        raise AssertionError(False, "Key combination should be unique")

    prefix = items[0].get("RawInputPrefix")
    if not prefix:
        raise KeyError(
            f"Missing attribute [RawInputPrefix] for KB [{kbId}] and data source [{dataSourceID}]"
        )

    return prefix


@router.resolver(field_name="checkOnProcessStarted")
@tracer.capture_method
@fetch_user_id(router)
def check_on_process_started(user_id: str, s3ObjectNames: Sequence[str]) -> bool:
    """Check if document processing has started for all specified S3 objects."""
    logger.info(
        f"User [{user_id}] requested to add {len(s3ObjectNames)} to the data source."
    )
    key_values, found_items = _batch_get_documents(s3ObjectNames)
    response = bool(key_values) and len(found_items) == len(s3ObjectNames)
    logger.info(
        "Processing pipeline correctly started"
        if response
        else "Pending pipeline kick-off"
    )
    return response


@router.resolver(field_name="checkOnDocumentsRemoved")
@tracer.capture_method
@fetch_user_id(router)
def check_on_documents_removed(user_id: str, s3ObjectNames: Sequence[str]) -> bool:
    """Check if documents have been removed from DynamoDB."""
    logger.info(
        f"User [{user_id}] requested to remove {len(s3ObjectNames)} to the data source."
    )
    logger.info(s3ObjectNames)
    key_values, found_items = _batch_get_documents(s3ObjectNames)
    response = bool(key_values) and len(found_items) == 0
    logger.info("Documents removed" if response else "Cleanup in progress")
    return response


@router.resolver(field_name="checkOnSyncInProgress")
@tracer.capture_method
@fetch_user_id(router)
def check_on_kb_sync_in_progress(user_id: str, kbId: str) -> bool:
    """Check if a knowledge base data source sync is currently in progress.

    This function checks the status of the latest ingestion job for a given knowledge base data source
    to determine if synchronization is still ongoing.

    Args:
        user_id (str): ID of the current user making the request
        kbId (str): ID of the knowledge base to check

    Returns:
        bool: True if sync is in progress (status is 'IN_PROGRESS' or 'PENDING'), False otherwise

    Raises:
        ClientError: If there is an error calling the Bedrock API
    """
    logger.info(
        f"User [{user_id}] is using the playground. Check if sync is in progress."
    )
    is_in_progress = False
    try:
        response_ds_list = BEDROCK_AGENT_CLIENT.list_data_sources(knowledgeBaseId=kbId)

        for data_source in response_ds_list.get("dataSourceSummaries", []):
            data_source_id = data_source["dataSourceId"]

            response = BEDROCK_AGENT_CLIENT.list_ingestion_jobs(
                knowledgeBaseId=kbId,
                dataSourceId=data_source_id,
            )

            if response.get("ingestionJobSummaries"):
                # Some objects might fail because of launching sync while another is already running
                # We remove those "known" conditions from the analysis
                active_jobs = [
                    job
                    for job in response["ingestionJobSummaries"]
                    if job.get("status") != "FAILED"
                ]
                if active_jobs:
                    latest_job = response["ingestionJobSummaries"][0]
                    job_id = latest_job.get("ingestionJobId")
                    logger.info(f"Latest ingestion job ID is: {job_id}")
                    job_status = latest_job.get("status")
                    logger.info(f"Job {job_id} status = {job_status}")
                    is_in_progress = job_status in ["IN_PROGRESS", "PENDING"]

                    if is_in_progress:
                        break

    except ClientError as err:
        logger.exception(err)
        raise
    return is_in_progress


@router.resolver(field_name="checkOnProcessCompleted")
@tracer.capture_method
@fetch_user_id(router)
def check_on_process_completed(user_id: str, s3ObjectNames: Sequence[str]) -> bool:
    """Check if document processing has completed for all specified S3 objects."""
    logger.info(
        f"User [{user_id}] requested to add {len(s3ObjectNames)} to the data source."
    )
    key_values, found_items = _batch_get_documents(
        s3ObjectNames, projection_expression="DocumentId, DocumentStatus"
    )
    response = (
        bool(key_values)
        and len(found_items) == len(s3ObjectNames)
        and all(item.get("DocumentStatus") != "IN_PROGRESS" for item in found_items)
    )
    logger.info("Documents added" if response else "Processing pipeline in progress")
    return response


@router.resolver(field_name="createKnowledgeBase")
@tracer.capture_method
@fetch_user_id(router)
def create_knowledge_base(user_id: str, props: Mapping) -> Dict:
    """Create a new knowledge base with vector search capabilities.

    This function creates a new knowledge base in Amazon Bedrock with:
    - OpenSearch Serverless vector index for storage
    - Specified embedding model configuration
    - Field mappings for vectors, text and metadata

    Args:
        user_id (str): ID of the current user making the request
        props (Mapping): Knowledge base properties including:
            - name (str): Name of the knowledge base
            - description (str, optional): Description of the knowledge base
            - model: Model configuration including:
                - id (str): Bedrock model ID
                - vectorSize (int): Embedding vector dimensions
                - precision (str): Vector precision type

    Returns:
        Dict: Dictionary containing:
            - id (str): ID of created knowledge base, or "NA" if creation failed
            - successful (bool): True if creation succeeded, False otherwise

    Raises:
        ClientError: If there is an error creating the knowledge base
        ValueError: If required properties are missing or invalid
    """
    logger.info(f"User [{user_id}] wants to create a new Knowledge base")
    parsed_props = KnowledgeBaseProps.model_validate(props)

    logger.info("Initializing open search serverless client...")
    index_manager = IndexManager(
        collection_id=COLLECTION_ID,
        aws_region=AWS_REGION,
        logger=logger,
    )
    logger.info(f"Ready to add index to collection {COLLECTION_ID}")
    index_name = f"index-of-{parsed_props.name.lower()}"[:32]
    index_manager.create_index(
        index_name=index_name,
        config=VectorDatabaseConfiguration(
            dimension=parsed_props.model.vectorSize,
            precision=Precision(parsed_props.model.precision.value.lower()),
            distance_type=DistanceType(
                "hamming"
                if parsed_props.model.precision.value.lower() == "binary"
                else "l2"
            ),
        ),
    )
    logger.info(f"Creating index named {index_name}")

    opensearchServerlessConfiguration = {
        "collectionArn": f"arn:aws:aoss:{AWS_REGION}:{AWS_ACCOUNT}:collection/{COLLECTION_ID}",
        "vectorIndexName": index_name,
        "fieldMapping": {
            "vectorField": index_manager.__vector_field_name__,
            "textField": index_manager.__text_chunk_name__,
            "metadataField": index_manager.__metadata_name__,
        },
    }

    status = StatusResponse.UNKNOWN_ERROR.value
    kb_id = "NA"
    table = DYNAMO_DB_RESOURCE.Table(KB_INVENTORY_TABLE_NAME)
    try:
        response = _create_kb_with_retry(
            user_id, parsed_props, opensearchServerlessConfiguration
        )
        kb_id = response.get("knowledgeBase", {}).get("knowledgeBaseId", "AssertFalse")
        logger.info(f"Successfully created the Knowledge Base {kb_id}")

        for data_source_props in parsed_props.dataSources:
            _create_data_source(table, user_id, kb_id, data_source_props)

        status = StatusResponse.SUCCESSFUL.value

    except ClientError as err:
        logger.error(f"Knowledge base creation failed")
        logger.exception(err)

    return {
        "id": kb_id,
        "status": status,
    }


@router.resolver(field_name="createDataSource")
@tracer.capture_method
@fetch_user_id(router)
def create_data_source(user_id: str, kbId: str, props: Mapping) -> Dict:
    """Create a new data source in an existing knowledge base.

    Args:
        user_id (str): ID of the current user making the request
        kbId (str): ID of the knowledge base to add the data source to
        props (Mapping): See `DataSourceInput` for arguments

    Returns:
        Dict: Dictionary containing:
            - id (str): ID of created data source, or "NA" if creation failed
            - successful (bool): True if creation succeeded, False otherwise

    Raises:
        ClientError: If there is an error creating the data source
    """
    parsed_props = DataSourceInput.model_validate(props)
    table = DYNAMO_DB_RESOURCE.Table(KB_INVENTORY_TABLE_NAME)
    status = StatusResponse.UNKNOWN_ERROR.value
    ds_id = "NA"
    try:
        ds_id = _create_data_source(table, user_id, kbId, parsed_props)
        status = StatusResponse.SUCCESSFUL.value
    except ClientError as err:
        logger.error(err)
        logger.exception(err)

    return {
        "id": ds_id,
        "status": status,
    }


@router.resolver(field_name="deleteKnowledgeBase")
@tracer.capture_method
@fetch_user_id(router)
def delete_knowledge_base(user_id: str, kbId: str) -> Dict:
    """Delete a knowledge base and its associated vector index.

    Args:
        user_id (str): ID of the current user making the request
        kbId (str): ID of the knowledge base to delete

    Returns:
        Dict: Dictionary containing:
            - id (str): ID of the deleted knowledge base
            - successful (bool): True if deletion succeeded, False otherwise

    Raises:
        ClientError: If there is an error deleting the knowledge base or vector index
    """
    status = StatusResponse.UNKNOWN_ERROR.value
    kb_arn = f"arn:aws:bedrock:{AWS_REGION}:{AWS_ACCOUNT}:knowledge-base/{kbId}"
    kb_tags = BEDROCK_AGENT_CLIENT.list_tags_for_resource(resourceArn=kb_arn)
    tags = kb_tags.get("tags", {})
    created_by = tags.get("CreatedBy", "CDK")
    table = DYNAMO_DB_RESOURCE.Table(KB_INVENTORY_TABLE_NAME)

    if created_by != user_id:
        logger.warning(
            f"The knowledge [{kbId}] was created by [{created_by}], and [{user_id}] is not allowed to remove it."
        )
    else:
        try:
            kb_props = BEDROCK_AGENT_CLIENT.get_knowledge_base(knowledgeBaseId=kbId)
            logger.info(kb_props)

            vector_index_name = kb_props["knowledgeBase"]["storageConfiguration"][
                "opensearchServerlessConfiguration"
            ]["vectorIndexName"]
            logger.info(vector_index_name)

            index_manager = IndexManager(
                collection_id=COLLECTION_ID,
                aws_region=AWS_REGION,
                logger=logger,
            )
            successful_index_delete = index_manager.delete_index(vector_index_name)
            if successful_index_delete:
                logger.info(f"Deleted aoss index {vector_index_name}")
                response_list_ds = BEDROCK_AGENT_CLIENT.list_data_sources(
                    knowledgeBaseId=kbId
                )
                data_source_ids = [
                    elem["dataSourceId"]
                    for elem in response_list_ds.get("dataSourceSummaries", [])
                ]

                BEDROCK_AGENT_CLIENT.delete_knowledge_base(knowledgeBaseId=kbId)
                logger.info(f"Deleted Knowledge Base {kbId}")

                for ds_id in data_source_ids:
                    table.delete_item(
                        Key={
                            "KnowledgeBaseId": kbId,
                            "DataSourceId": ds_id,
                        }
                    )
                    logger.info(f"Remove record {kbId}-{ds_id} from DynamoDB table")

                status = StatusResponse.SUCCESSFUL.value
        except ClientError as err:
            logger.error(err)
            logger.exception(err)
    return {
        "id": kbId,
        "status": status,
    }


@router.resolver(field_name="deleteDataSource")
@tracer.capture_method
@fetch_user_id(router)
def delete_data_source(user_id: str, kbId: str, dataSourceId: str) -> Dict:
    """Delete a data source from a knowledge base.

    Only the user who created the knowledge base is allowed to delete its data sources.

    Args:
        user_id (str): ID of the current user making the request
        kbId (str): ID of the knowledge base containing the data source
        dataSourceId (str): ID of the data source to delete

    Returns:
        Dict: Dictionary containing:
            - id (str): ID of the deleted data source
            - successful (bool): True if deletion succeeded, False otherwise

    Raises:
        ClientError: If there is an error deleting the data source
    """
    status = StatusResponse.UNKNOWN_ERROR.value

    kb_arn = f"arn:aws:bedrock:{AWS_REGION}:{AWS_ACCOUNT}:knowledge-base/{kbId}"
    kb_tags = BEDROCK_AGENT_CLIENT.list_tags_for_resource(resourceArn=kb_arn)
    tags = kb_tags.get("tags", {})
    created_by = tags.get("CreatedBy", "CDK")
    table = DYNAMO_DB_RESOURCE.Table(KB_INVENTORY_TABLE_NAME)

    if created_by != user_id:
        logger.warning(
            f"The knowledge [{kbId}] was created by [{created_by}], and [{user_id}] is not allowed to remove data source from it."
        )
    else:
        try:
            BEDROCK_AGENT_CLIENT.delete_data_source(
                knowledgeBaseId=kbId,
                dataSourceId=dataSourceId,
            )
            table.delete_item(
                Key={
                    "KnowledgeBaseId": kbId,
                    "DataSourceId": dataSourceId,
                }
            )
            logger.info(f"Remove record {kbId}-{dataSourceId} from DynamoDB table")
            status = StatusResponse.SUCCESSFUL.value

        except ClientError as err:
            logger.error(err)
            logger.exception(err)

    return {
        "id": dataSourceId,
        "status": status,
    }


@router.resolver(field_name="syncKnowledgeBase")
@tracer.capture_method
@fetch_user_id(router)
def sync_knowledge_base(user_id: str, kbId: str) -> Dict:
    """Synchronize all data sources in a knowledge base.

    Args:
        user_id (str): ID of the current user making the request
        kbId (str): ID of the knowledge base to synchronize

    Returns:
        Dict: Dictionary containing:
            - id (str): ID of the knowledge base that was synchronized
            - successful (bool): True if sync jobs were started successfully, False otherwise

    Raises:
        ClientError: If there is an error starting the ingestion jobs
    """
    status = StatusResponse.UNKNOWN_ERROR.value
    logger.info(
        f"User [{user_id}] is starting a sync job on all the data sources associated with the Knowledge base {kbId}"
    )
    table = DYNAMO_DB_RESOURCE.Table(KB_INVENTORY_TABLE_NAME)
    try:
        response = BEDROCK_AGENT_CLIENT.list_data_sources(knowledgeBaseId=kbId)
        for data_source in response.get("dataSourceSummaries", []):
            data_source_id = data_source["dataSourceId"]

            BEDROCK_AGENT_CLIENT.start_ingestion_job(
                dataSourceId=data_source_id,
                knowledgeBaseId=kbId,
            )
            timestamp = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
            table.update_item(
                Key={
                    "KnowledgeBaseId": kbId,
                    "DataSourceId": data_source_id,
                },
                UpdateExpression="SET S3RequestTimestamp = :currentTime",
                ExpressionAttributeValues={
                    ":currentTime": timestamp,
                },
            )

        status = StatusResponse.SUCCESSFUL.value
    except ClientError as err:
        logger.error(err)
        logger.exception(err)

    return {
        "id": kbId,
        "status": status,
    }


### Helpers ###
def _batch_get_documents(
    s3ObjectNames: Sequence[str], projection_expression: str = None
) -> tuple[list, list]:
    """Common function to get documents from DynamoDB.

    Args:
        s3ObjectNames (Sequence[str]): List of S3 object names to query
        projection_expression (str, optional): DynamoDB projection expression

    Returns:
        tuple: (key_values, found_items)

    Raises:
        ReadFromDynamoError: If there is an error querying the DynamoDB table
    """
    logger.info(s3ObjectNames)
    key_values = [{"DocumentId": generate_doc_hash(elem)} for elem in s3ObjectNames]

    if not key_values:
        return [], []

    logger.info(key_values)

    request_items = {"Keys": key_values}
    if projection_expression:
        request_items["ProjectionExpression"] = projection_expression

    try:
        response = DYNAMO_DB_RESOURCE.meta.client.batch_get_item(
            RequestItems={DOCUMENT_TABLE_NAME: request_items}
        )
    except ClientError as err:
        logger.exception(err)
        raise ReadFromDynamoError(KB_INVENTORY_TABLE_NAME) from err

    found_items = response.get("Responses", {}).get(DOCUMENT_TABLE_NAME, [])
    return key_values, found_items


@retry(wait_random_min=5000, wait_random_max=10000, stop_max_attempt_number=4)
def _create_kb_with_retry(
    user_id: str,
    kb_props: KnowledgeBaseProps,
    opensearchServerlessConfiguration: Dict,
) -> Mapping:
    """Helper function to create a knowledge base with retry logic."""
    args = {
        "name": kb_props.name,
        "roleArn": KB_ROLE_ARN,
        "knowledgeBaseConfiguration": {
            "type": "VECTOR",
            "vectorKnowledgeBaseConfiguration": {
                "embeddingModelArn": f"arn:aws:bedrock:{AWS_REGION}::foundation-model/{kb_props.model.id}",
                "embeddingModelConfiguration": {
                    "bedrockEmbeddingModelConfiguration": {
                        "dimensions": kb_props.model.vectorSize,
                        "embeddingDataType": kb_props.model.precision_for_kb,
                    }
                },
            },
        },
        "storageConfiguration": {
            "type": "OPENSEARCH_SERVERLESS",
            "opensearchServerlessConfiguration": opensearchServerlessConfiguration,
        },
        "tags": {
            "Stack": STACK_NAME,
            "Environment": ENV_PREFIX,
            "CreatedBy": user_id,
        },
    }
    if kb_props.description:
        args["description"] = kb_props.description

    logger.info(args)
    response = BEDROCK_AGENT_CLIENT.create_knowledge_base(**args)
    logger.info(response)
    return response


def _create_data_source(
    table: Any, user_id: str, kb_id: str, props: DataSourceInput
) -> str:
    """Implementation of association of a data source to an existing knowledge base"""
    chunking_configuration = {"chunkingStrategy": props.chunkingProps.type.value}
    if props.chunkingProps.type == ChunkingType.FIXED:
        chunking_configuration["fixedSizeChunkingConfiguration"] = {
            "maxTokens": props.chunkingProps.fixedChunkingProps.maxTokens,
            "overlapPercentage": props.chunkingProps.fixedChunkingProps.overlapPercentage,
        }
    elif props.chunkingProps.type == ChunkingType.HIERARCHICAL:
        chunking_configuration["hierarchicalChunkingConfiguration"] = {
            "levelConfigurations": [
                {
                    "maxTokens": props.chunkingProps.hierarchicalChunkingProps.maxParentTokenSize
                },
                {
                    "maxTokens": props.chunkingProps.hierarchicalChunkingProps.maxChildTokenSize
                },
            ],
            "overlapTokens": props.chunkingProps.hierarchicalChunkingProps.overlapTokens,
        }
    elif props.chunkingProps.type == ChunkingType.SEMANTIC:
        chunking_configuration["semanticChunkingConfiguration"] = {
            "breakpointPercentileThreshold": props.chunkingProps.semanticChunkingProps.breakpointPercentileThreshold,
            "bufferSize": props.chunkingProps.semanticChunkingProps.bufferSize,
            "maxTokens": props.chunkingProps.semanticChunkingProps.maxTokens,
        }
    else:
        assert (
            props.chunkingProps == ChunkingType.NONE
        ), f"Add implementation for chunking type {props.chunkingProps.type}"
    response_ds_creation = BEDROCK_AGENT_CLIENT.create_data_source(
        dataDeletionPolicy="DELETE",
        dataSourceConfiguration={
            "s3Configuration": {
                "bucketArn": DATA_BUCKET_ARN,
                "bucketOwnerAccountId": AWS_ACCOUNT,
                "inclusionPrefixes": [props.dataSourcePrefix],
            },
            "type": "S3",
        },
        description=props.description,
        knowledgeBaseId=kb_id,
        name=props.id,
        vectorIngestionConfiguration={
            "chunkingConfiguration": chunking_configuration,
        },
    )

    ds_id = response_ds_creation["dataSource"]["dataSourceId"]

    table.update_item(
        Key={
            "KnowledgeBaseId": kb_id,
            "DataSourceId": ds_id,
        },
        UpdateExpression="SET DataSourcePrefix = :dsPrefix, RawInputPrefix = :rawPrefix, CreatedBy = :creator",
        ExpressionAttributeValues={
            ":dsPrefix": props.dataSourcePrefix,
            ":rawPrefix": props.inputPrefix,
            ":creator": user_id,
        },
    )
    return ds_id
