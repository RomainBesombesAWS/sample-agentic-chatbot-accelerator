# ---------------------------------------------------------------------------- #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ---------------------------------------------------------------------------- #
from __future__ import annotations

from typing import TYPE_CHECKING, Dict

from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.event_handler import AppSyncResolver
from aws_lambda_powertools.logging import correlation_paths
from routes.bedrock_agents import router as bedrock_agent_router
from routes.configs import router as configs_router
from routes.feedback import router as feedback_router
from routes.knowledge_bases import router as kb_router
from routes.metadata import router as metadata_router
from routes.questions import router as questions_router
from routes.s3access import router as s3access_router
from routes.sessions import router as sessions_router
from routes.strands import router as strands_router

if TYPE_CHECKING:
    from aws_lambda_powertools.utilities.typing import LambdaContext

# -------- Lambda PT Logger and Tracing -------- #
tracer = Tracer()
logger = Logger(service="graphQL-staticAPI")
# ---------------------------------------------- #


# ---------------- API Routes ---------------- #
app = AppSyncResolver()
app.include_router(sessions_router)
app.include_router(s3access_router)
app.include_router(configs_router)
app.include_router(feedback_router)
app.include_router(kb_router)
app.include_router(questions_router)
app.include_router(metadata_router)
app.include_router(bedrock_agent_router)
app.include_router(strands_router)
# -------------------------------------------- #


@logger.inject_lambda_context(
    log_event=False, correlation_id_path=correlation_paths.APPSYNC_RESOLVER
)
@tracer.capture_method
def handler(event: Dict, context: LambdaContext):
    logger.info(
        "Incoming request for {}".format(event["info"]["fieldName"]),
        arguments=event["arguments"],
        identify=event["identity"],
    )
    # TODO add error handling
    return app.resolve(event, context)
