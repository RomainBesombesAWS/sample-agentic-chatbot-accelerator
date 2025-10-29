# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ---------------------------------------------------------------------------- #
import os
from typing import Dict, List

import boto3
from aws_lambda_powertools import Logger
from botocore.exceptions import ClientError

AWS_REGION = os.environ["AWS_REGION"]
SESSIONS_TABLE_NAME = os.environ.get("SESSIONS_TABLE_NAME", "Table???")
SESSIONS_BY_USER_ID_INDEX_NAME = os.environ.get("SESSIONS_BY_USER_ID_INDEX_NAME", "???")


dynamodb = boto3.resource("dynamodb", region_name=AWS_REGION)
table = dynamodb.Table(SESSIONS_TABLE_NAME)  # type: ignore
logger = Logger()


def get_session(session_id: str, user_id: str) -> Dict:
    """
    Retrieves a session record from DynamoDB using the session ID and user ID.

    Args:
        session_id (str): The unique identifier for the session
        user_id (str): The unique identifier for the user

    Returns:
        Dict: The session record if found, empty dict if not found or error occurs

    Raises:
        ClientError: If there is an error communicating with DynamoDB
    """
    response = {}
    try:
        response = table.get_item(Key={"SessionId": session_id, "UserId": user_id})
    except ClientError as error:
        if error.response["Error"]["Code"] == "ResourceNotFoundException":
            logger.warning("No record found with session id: %s", session_id)
        else:
            logger.exception(error)

    return response.get("Item", {})


def list_sessions_by_user_id(user_id: str) -> List:
    """
    Retrieves all session records for a given user ID from DynamoDB using a secondary index.

    Args:
        user_id (str): The unique identifier for the user

    Returns:
        List: A list of session records associated with the user ID. Returns empty list if no records found or error occurs.

    Raises:
        ClientError: If there is an error communicating with DynamoDB
    """
    items = []
    try:
        last_evaluated_key = None
        while True:
            if last_evaluated_key:
                response = table.query(
                    KeyConditionExpression="UserId = :user_id",
                    ExpressionAttributeValues={":user_id": user_id},
                    IndexName=SESSIONS_BY_USER_ID_INDEX_NAME,
                    ExclusiveStartKey=last_evaluated_key,
                )
            else:
                response = table.query(
                    KeyConditionExpression="UserId = :user_id",
                    ExpressionAttributeValues={":user_id": user_id},
                    IndexName=SESSIONS_BY_USER_ID_INDEX_NAME,
                )

            items.extend(response.get("Items", []))

            last_evaluated_key = response.get("LastEvaluatedKey")
            if not last_evaluated_key:
                break

    except ClientError as error:
        if error.response["Error"]["Code"] == "ResourceNotFoundException":
            logger.warning("No record found for user id: %s", user_id)
        else:
            logger.exception(error)

    return items


def delete_session(session_id: str, user_id: str) -> Dict:
    """
    Deletes a session record from DynamoDB using the session ID and user ID.

    Args:
        session_id (str): The unique identifier for the session
        user_id (str): The unique identifier for the user

    Returns:
        Dict: A dictionary containing:
            - id (str): The session ID that was requested to be deleted
            - deleted (bool): True if deletion was successful, False otherwise

    Raises:
        ClientError: If there is an error communicating with DynamoDB
    """
    try:
        table.delete_item(Key={"SessionId": session_id, "UserId": user_id})
    except ClientError as error:
        if error.response["Error"]["Code"] == "ResourceNotFoundException":
            logger.warning("No record found with session id: %s", session_id)
        else:
            logger.exception(error)

        return {"id": session_id, "deleted": False}

    return {"id": session_id, "deleted": True}


def delete_user_sessions(user_id: str) -> List:
    """
    Deletes all session records associated with a given user ID from DynamoDB.

    Args:
        user_id (str): The unique identifier for the user

    Returns:
        List: A list of dictionaries containing:
            - id (str): The session ID that was requested to be deleted
            - deleted (bool): True if deletion was successful, False otherwise

    Raises:
        ClientError: If there is an error communicating with DynamoDB
    """
    sessions = list_sessions_by_user_id(user_id)
    ret_value = []

    for session in sessions:
        try:
            result = delete_session(session["SessionId"], user_id)
        except ClientError as error:
            if error.response["Error"]["Code"] == "ResourceNotFoundException":
                logger.warning(
                    f"No record found with session id: {session} for user {user_id}"
                )
            else:
                logger.exception(error)
        ret_value.append({"id": session["SessionId"], "deleted": result["deleted"]})

    return ret_value


def rename_session(user_id: str, session_id: str, title: str) -> bool:
    """
    Renames a session for a given user.

    Args:
        user_id (str): The unique identifier for the user
        session_id: The identifier of the session to be renamed

    Returns:
        bool: True if the session was successfully renamed, False otherwise
    """
    try:
        table.update_item(
            Key={"SessionId": session_id, "UserId": user_id},
            UpdateExpression="SET #name = :new_name",
            ExpressionAttributeNames={"#name": "Title"},
            ExpressionAttributeValues={":new_name": title},
        )
        return True
    except ClientError as error:
        logger.exception(error)
        return False
