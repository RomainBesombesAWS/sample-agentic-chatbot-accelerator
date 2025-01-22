# ---------------------------------------------------------------------------- #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ---------------------------------------------------------------------------- #

import json
from functools import wraps

from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.event_handler.appsync import Router
from genai_core.api_helper import sessions as session_helper
from genai_core.api_helper.auth import get_user_id
from genai_core.exceptions import UserNotFoundException

tracer = Tracer()
router = Router()
logger = Logger(service="graphQL-sessionsRoute")


def fetch_user_id(func):
    @wraps(func)
    def wrapper(*args, **kwargs):
        user_id = get_user_id(router)
        if user_id is None:
            raise UserNotFoundException()
        return func(user_id=user_id, *args, **kwargs)

    return wrapper


@router.resolver(field_name="listSessions")
@tracer.capture_method
@fetch_user_id
def get_sessions(user_id: str):
    sessions = session_helper.list_sessions_by_user_id(user_id)

    return [
        {
            "id": session.get("SessionId"),
            "title": session.get("History", [{}])[0]
            .get("data", {})
            .get("content", "<no title>"),
            "startTime": f'{session.get("StartTime")}',
        }
        for session in sessions
    ]


@router.resolver(field_name="getSession")
@tracer.capture_method
@fetch_user_id
def get_session(user_id: str, id: str):
    session = session_helper.get_session(id, user_id)
    if not session:
        return None

    history = []
    # TODO update the following depending on the history's content
    for item in session.get("History"):
        if item.get("render", False) is False:
            continue
        data = item.get("data", {})
        history_item = {
            "type": item.get("type"),
            "content": data.get("content"),
        }
        if "rationales" in data:
            history_item["rationales"] = json.dumps(data.get("rationales"))
        if "references" in data:
            history_item["references"] = json.dumps(data.get("references"))
        history.append(history_item)

    return {
        "id": session.get("SessionId"),
        "title": session.get("History", [{}])[0]
        .get("data", {})
        .get("content", "<no title>"),
        "startTime": f'{session.get("StartTime")}',
        "history": history,
    }


@router.resolver(field_name="deleteUserSessions")
@tracer.capture_method
@fetch_user_id
def delete_user_sessions(user_id: str):
    return session_helper.delete_user_sessions(user_id)


@router.resolver(field_name="deleteSession")
@tracer.capture_method
@fetch_user_id
def delete_session(user_id: str, id: str):
    return session_helper.delete_session(id, user_id)
