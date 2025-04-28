# ---------------------------------------------------------------------------- #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ---------------------------------------------------------------------------- #
import os
import json
import boto3
from botocore.exceptions import ClientError

from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.event_handler.appsync import Router

from genai_core.api_helper.auth import fetch_user_id
from genai_core.api_helper.types import StatusResponse

from genai_core.data.s3 import load_json, upload_json


# ------------------------- Lambda Powertools ------------------------ #
tracer = Tracer()
router = Router()
logger = Logger(service="graphQL-knowledgeBasesRoute")
# -------------------------------------------------------------------- #

# ---------------------- AWS CLIENTS/RESOURCES ----------------------- #
DYNAMO_DB_RESOURCE = boto3.resource("dynamodb")
S3_CLIENT = boto3.client("s3")
# -------------------------------------------------------------------- #

# ------------------------- Environment Variables ------------------------ #
AWS_REGION = os.environ.get("AWS_DEFAULT_REGION")
AWS_ACCOUNT = boto3.client("sts").get_caller_identity().get("Account")
ENV_PREFIX = os.environ.get("ENV_PREFIX")
DOCUMENT_TABLE_NAME = os.environ.get("DOCUMENT_TABLE_NAME")
DATA_BUCKET_ARN = os.environ.get("DATA_BUCKET_ARN")
# ------------------------------------------------------------------------ #


@router.resolver(field_name="getDocumentMetadata")
@tracer.capture_method
@fetch_user_id(router)
def get_document_metadata(user_id: str, documentId: str) -> str:
    """
    Retrieves metadata associated with a specific document.

    Args:
        user_id (str): ID of the user requesting the metadata
        documentId (str): ID of the document to retrieve metadata for

    Returns:
        str: JSON string containing the document's metadata attributes

    Raises:
        KeyError: If metadata attributes are missing
        ClientError: If there are AWS service errors
        ValueError: If metadata cannot be parsed
    """
    logger.info(
        f"User {user_id} is asking for metadata associated with document {documentId}"
    )
    table = DYNAMO_DB_RESOURCE.Table(DOCUMENT_TABLE_NAME)

    try:
        s3_uri_metadata_file = _get_metadata_uri(table, documentId)

        logger.info(f"Metadata located at: {s3_uri_metadata_file}")
        metadata_file_content = load_json(s3_uri_metadata_file, S3_CLIENT)
        metadata_attributes = metadata_file_content["metadataAttributes"]
        logger.info("Metadata successfully retrieved")

    except (KeyError, ClientError, ValueError) as err:
        logger.error(f"Failed to fetch attributes of document {documentId}")
        logger.exception(err)
        raise err

    logger.info(metadata_attributes)

    return json.dumps(metadata_attributes)


@router.resolver(field_name="updateMetadata")
@tracer.capture_method
@fetch_user_id(router)
def update_document_metadata(user_id: str, documentId: str, metadata: str) -> bool:
    """
    Updates metadata for a specific document in both S3 and DynamoDB.

    Args:
        user_id (str): ID of the user requesting the metadata update
        documentId (str): ID of the document to update metadata for
        metadata (str): JSON string containing the new metadata values

    Returns:
        bool: True if update was successful, False otherwise

    Raises:
        json.JSONDecodeError: If metadata string cannot be parsed as JSON
        ClientError: If there are AWS service errors accessing S3 or DynamoDB
    """
    logger.info(
        f"User {user_id} wants to update metadata associated with document {documentId}"
    )
    table = DYNAMO_DB_RESOURCE.Table(DOCUMENT_TABLE_NAME)
    try:
        metadata_values = json.loads(metadata)
        logger.info("New metadata values")
        logger.info(metadata_values)

        s3_uri_metadata_file = _get_metadata_uri(table, documentId)
        parts = s3_uri_metadata_file.replace("s3://", "").split("/")
        fmt_metadata = {
            "metadataAttributes": metadata_values,
        }
        upload_json(S3_CLIENT, fmt_metadata, parts[0], "/".join(parts[1:]))
        logger.info("Updated metadata JSON file")

        table.update_item(
            Key={"DocumentId": documentId},
            UpdateExpression="SET Metadata = :metadata",
            ExpressionAttributeValues={":metadata": metadata_values},
        )
        logger.info("Updated table with metadata")

    except (json.JSONDecodeError, ClientError) as err:
        logger.error("Failed to update the metadata file")
        logger.exception(err)
        return {
            "status": (
                StatusResponse.SERVICE_ERROR.value
                if isinstance(err, ClientError)
                else (
                    StatusResponse.INVALID_CONFIG.value
                    if isinstance(err, json.JSONDecodeError)
                    else StatusResponse.UNKNOWN_ERROR.value
                )
            )
        }

    return {
        "id": documentId,
        "status": StatusResponse.SUCCESSFUL.value,
    }


### Helpers ###


def _get_metadata_uri(table, documentId: str) -> str:
    response = table.get_item(Key={"DocumentId": documentId})
    attributes = response["Item"]
    logger.info("Fetched attributes from document table")

    return f"s3://{attributes['BucketName']}/{attributes['DataSourcePrefix']}/{documentId}{attributes['Extension']}.metadata.json"
