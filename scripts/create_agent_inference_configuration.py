# -----------------------------------------------------------------------
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# -----------------------------------------------------------------------
import json
from pathlib import Path

CWD = Path(__file__).parent
WORKSPACE_DIR = CWD.parent
DESTINATION_FOLDER = WORKSPACE_DIR / "cache" / "configs"

import sys

sys.path.append("lib/shared/layers/python-sdk")

from genai_core.bedrock.types import AgentKnowledgeBaseConfiguration
from genai_core.bedrock.types import AgentStreamingConfigurations
from pydantic import BaseModel
from pydantic_settings import CliApp


class CliModel(BaseModel):
    name: str
    agentId: str
    agentAliasId: str
    knowledgeBaseConfiguration: AgentKnowledgeBaseConfiguration
    streamingConfigurations: AgentStreamingConfigurations


def save_to_json(model: CliModel):
    if not DESTINATION_FOLDER.exists():
        DESTINATION_FOLDER.mkdir(parents=True)

    print(f"{DESTINATION_FOLDER / model.name}.json")
    config = {
        "agentId": model.agentId,
        "agentAliasId": model.agentAliasId,
        "knowledgeBaseConfigurations": [
            model.knowledgeBaseConfiguration.model_dump(exclude_none=True)
        ],
        "streamingConfigurations": model.streamingConfigurations.model_dump(
            exclude_none=True
        ),
    }

    with open(f"{DESTINATION_FOLDER / model.name}.json", "w", encoding="utf-8") as fid:
        json.dump(config, fid, indent=2)


if __name__ == "__main__":
    MODEL = CliApp.run(CliModel)
    save_to_json(MODEL)
