# ---------------------------------------------------------------------------- #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ---------------------------------------------------------------------------- #
import os
from typing import Optional

import boto3
from botocore.exceptions import ClientError
from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.event_handler.appsync import Router
from genai_core.api_helper.auth import fetch_user_id

# ------------------------- Lambda Powertools ------------------------ #
tracer = Tracer()
router = Router()
logger = Logger(service="graphQL-presignedUrlRoute")
# -------------------------------------------------------------------- #

s3_client = boto3.client("s3")

EXPIRES_IN_SECONDS = os.environ.get("EXPIRES_IN_SECONDS", 600)
# --------------------------- AWS CLIENTS ---------------------------- #
s3_client = boto3.client("s3")
# -------------------------------------------------------------------- #


@router.resolver(field_name="getPresignedUrl")
@tracer.capture_method
@fetch_user_id(router)
def get_presigned_url(
    user_id: str,
    s3Uri: str,
    pageNumber: Optional[int] = None,
):
    """Generate a presigned URL for accessing an S3 object.

    Args:
        user_id (str): ID of the authenticated user requesting the URL
        s3Uri (str): S3 URI in format s3://bucket-name/path/to/object
        pageNumber (Optional[int]): Page number to append to URL for PDF viewing

    Returns:
        str: Presigned URL for accessing the S3 object, with optional page number

    Example:
        >>> get_presigned_url("user123", "s3://my-bucket/doc.pdf", 5)
        'https://XXXXXXXXXXXXXXXXXXXXXXXXXX/doc.pdf?AWSAccessKeyId=...#page=5'
    """
    logger.info(f"Generating presigned URL for authenticated user {user_id}")
    # amazonq-ignore-next-line
    parts = s3Uri.replace("s3://", "").split("/")
    bucket_name = parts[0]
    object_name = "/".join(parts[1:])
    logger.info(f"Bucket: {bucket_name}")
    logger.info(f"Object key: {object_name}")
    if pageNumber:
        logger.info(f"Page number: {pageNumber}")
    url = s3_client.generate_presigned_url(
        "get_object",
        Params={"Bucket": bucket_name, "Key": object_name},
        ExpiresIn=EXPIRES_IN_SECONDS,
    )
    logger.info(f"The generated url will be valid for {EXPIRES_IN_SECONDS} seconds")
    return f"{url}#page={pageNumber}" if pageNumber else url


@router.resolver(field_name="getData")
@tracer.capture_method
@fetch_user_id(router)
def get_data(
    user_id: str,
    s3Uri: str,
) -> dict:
    """
    Retrieves Data from S3 file

    Args:
        user_id (str): The ID of the user requesting the results
        s3Uri (str): S3 URI in format s3://bucket-name/path/to/object

    Returns:
        File content as string
    """
    logger.info(f"Recovering data for user {user_id}")

    try:
        bucket, key = s3Uri[len("s3://") :].split("/", 1)
        response = s3_client.get_object(Bucket=bucket, Key=key)
        return response["Body"].read().decode("utf-8")

    except ClientError as e:
        logger.error(f"Error getting data: {str(e)}")
        raise e
