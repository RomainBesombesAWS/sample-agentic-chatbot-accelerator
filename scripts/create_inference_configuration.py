# -----------------------------------------------------------------------
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# -----------------------------------------------------------------------
from pathlib import Path

CWD = Path(__file__).parent
WORKSPACE_DIR = CWD.parent
DESTINATION_FOLDER = WORKSPACE_DIR / "cache" / "configs"

import sys

sys.path.append("lib/shared/layers/python-sdk")

from genai_core.bedrock.types import KnowledgeBaseInferenceConfiguration
from pydantic import BaseModel
from pydantic_settings import CliApp


class CliModel(BaseModel):
    name: str
    config: KnowledgeBaseInferenceConfiguration


def save_to_json(model: CliModel):
    if not DESTINATION_FOLDER.exists():
        DESTINATION_FOLDER.mkdir(parents=True)

    # If prompt template are provided - read file containing those
    if (
        model.config.orchestrationConfiguration
        and model.config.orchestrationConfiguration.promptTemplate
    ):
        AssertionError(
            model.config.orchestrationConfiguration.promptTemplate.textPromptTemplate.endswith(
                (".txt", ".xml", ".md")
            ),
            "Orchestration template has to be passed as file.",
        )
        with open(
            model.config.orchestrationConfiguration.promptTemplate.textPromptTemplate,
            "r",
            encoding="utf-8",
        ) as fid:
            model.config.orchestrationConfiguration.promptTemplate.textPromptTemplate = (
                fid.read()
            )

    if model.config.generationConfiguration.promptTemplate:
        AssertionError(
            model.config.generationConfiguration.promptTemplate.textPromptTemplate.endswith(
                (".txt", ".xml", ".md")
            ),
            "Generation prompt template has to be passed as file.",
        )
        with open(
            model.config.generationConfiguration.promptTemplate.textPromptTemplate,
            "r",
            encoding="utf-8",
        ) as fid:
            model.config.generationConfiguration.promptTemplate.textPromptTemplate = (
                fid.read()
            )

    with open(f"{DESTINATION_FOLDER / model.name}.json", "w", encoding="utf-8") as fid:
        fid.write(
            model.config.model_dump_json(
                indent=2,
                exclude_none=True,
            )
        )


if __name__ == "__main__":
    """
    Main execution block that:
    1. Runs the CLI application to create a KnowledgeBaseInferenceConfiguration model
    2. Saves the model configuration to a JSON file

    The configuration is saved to the DESTINATION_FOLDER path with the configuration name as filename
    """
    MODEL = CliApp.run(CliModel)
    save_to_json(MODEL)
