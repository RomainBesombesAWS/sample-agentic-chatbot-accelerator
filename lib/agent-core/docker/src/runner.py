# -----------------------------------------------------------------------
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# -----------------------------------------------------------------------
from __future__ import annotations

import re
from typing import TYPE_CHECKING, AsyncGenerator, Sequence, Union

from strands import Agent
from strands.agent import AgentResult
from strands.types.exceptions import EventLoopException, ModelThrottledException

from .types import EStreamEvent, StrandToken
from .utils import extract_tag_content

if TYPE_CHECKING:
    from logging import Logger as StdLogger

    from aws_lambda_powertools import Logger


class StrandsAgentCaller:
    """A class for making calls to Amazon Bedrock service using Strands Agent.

    This class handles initialization and invocation of a Strands Agent that uses
    Amazon Bedrock models for inference. It manages AWS credentials, session creation,
    model configuration and agent setup. The agent can be used to generate streaming
    responses from Bedrock models based on input prompts.

    Args:
        client (BaseClient): The AWS client to use for making API calls to Bedrock
        logger (Union[StdLogger, Logger]): Logger instance for logging events and debugging
        config (StrandsAgentInferenceConfiguration): Configuration for the Strands agent
            including model settings, system prompts, tools, messages, and trace_attributes

    Attributes:
        _agent (Agent): The configured Strands agent instance used for inference
        _buffer (str): Buffer to store partial response tokens
        _is_final (bool): Flag indicating if final response has been received

    Static Attributes:
        __final_answer_tag__ (str): the XML tag that wraps the final answer
        __split_text_pattern__ (re.Pattern): pattern to split stream's tokens. This pattern matches:
            1. Tags like <thinking>
            2. Words with optional newlines attached
            3. Standalone newlines
    """

    __final_answer_tag__ = "final"
    __split_text_pattern__: re.Pattern = re.compile(r"<[^>]+>|\S+?(?=<)|(?:\S+\n?)|\n")

    def __init__(
        self,
        logger: Union[StdLogger, Logger],
        agent: Agent,
    ):
        self._logger = logger
        self._agent = agent

        self._buffer = ""
        self._is_final = False

    @property
    def agent(self) -> Agent:
        return self._agent

    async def invoke_stream(
        self,
        user_prompt: str,
        user_id: str,
        session_id: str,
    ) -> AsyncGenerator[StrandToken, None]:
        """Invokes the Strands agent with a prompt and streams the response.

        Args:
            prompt (str): Message from the user that is sent to for the agent.
            user_id (str): User identifier, passed as context to the agent
            session_id (str): Session, passed as context to the agent

        Yields:
            StrandToken: A token containing the agent's response text and a flag indicating
                the type of response (thinking token, final response token, or stream complete).
                The final response is extracted from the "final" tag in the agent's message content.

        Raises:
            AssertionError: If the prompt sequence is empty.
            StrandsAgentsError: If the agent encounters an error during processing.
        """
        self._is_final = False

        try:
            async for event in self._agent.stream_async(
                user_prompt,
                invocation_state={"userId": user_id, "sessionId": session_id},
            ):
                self._logger.debug(event)
                if "data" in event:
                    self._buffer += event["data"]
                    words: Sequence[str] = self.__split_text_pattern__.findall(
                        self._buffer
                    )
                    self._logger.debug(f"Words in this event: {words}")

                    if len(words) > 1:
                        # Process all words except the last one (keep last as buffer)
                        for word in words[:-1]:
                            word_check = word.replace("\n", "")
                            if word_check.startswith("<") and word_check.endswith(">"):
                                # Handle XML tags
                                if word_check == f"<{self.__final_answer_tag__}>":
                                    self._is_final = True
                            else:
                                # Yield text tokens
                                yield StrandToken(
                                    value=(word if word.endswith("\n") else f"{word} "),
                                    flag=(
                                        EStreamEvent.FINAL_RESPONSE_TOKEN
                                        if self._is_final
                                        else EStreamEvent.THINKING_TOKEN
                                    ),
                                )
                        # Keep the last word as the new buffer
                        self._buffer = words[-1]

                if (
                    "result" in event
                ):  # this event is unique and contains the final AgentResult
                    raw_final_response: AgentResult = event["result"]
                    self._logger.info(
                        "Agent result event",
                        extra={
                            "agentResponse": raw_final_response.to_dict(),
                            "agentMetrics": raw_final_response.metrics.accumulated_usage,
                            "latencyMs": raw_final_response.metrics.accumulated_metrics.get(
                                "latencyMs", "??"
                            ),
                        },
                    )
                    # str(AgentResult) extract text content from agent's answer
                    final_answer = extract_tag_content(
                        str(raw_final_response), self.__final_answer_tag__
                    )
                    yield StrandToken(
                        value=(
                            final_answer if final_answer else str(raw_final_response)
                        ).strip(),
                        flag=EStreamEvent.STREAM_COMPLETE,
                    )
        except (EventLoopException, ModelThrottledException) as err:
            self._logger.error(str(err))
            self._logger.exception(err)
            raise
