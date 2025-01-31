# ----------------------------------------------------------------------- #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
#
# ----------------------------------------------------------------------- #
from enum import Enum

# ------------------------- Constants ------------------------ #
VIDEO_EXTENSIONS = (
    ".mp3",
    ".mp4",
    ".wav",
    ".flac",
    ".ogg",
    ".amr",
    ".webm",
)
BEDROCK_KB_SUPPORTED_OFFICE_EXTENSIONS = (
    ".doc",
    ".docx",
    ".xls",
    ".xlsx",
)
# ------------------------------------------------------------- #


class ProcessingStates(Enum):
    """
    Enum class representing the various states of a transcription processing job.

    Attributes:
        SUBMITTED: Initial state when job is submitted
        SUCCEEDED: Job completed successfully
        TRANSCRIPT_NOT_FOUND: Transcript could not be found
        TRANSCRIBE_IN_PROGRESS: Amazon Transcribe job for audio to text in progress
    """

    SUBMITTED = "SUBMITTED"
    SUCCEEDED = "SUCCEEDED"
    TRANSCRIBE_IN_PROGRESS = "TRANSCRIBE_IN_PROGRESS"
    TRANSCRIPT_NOT_FOUND = "TRANSCRIPT_NOT_FOUND"


class TextExtractionStates(Enum):
    """
    Enum class representing the various states of a text extraction job.

    Attributes:
        NOT_STARTED: Initial state before job begins
        SUCCEEDED: Job completed successfully
        FAILED: Job failed to complete
        IN_PROGRESS: Job is currently running
        FILENAME_NOT_SUPPORTED: The filename format is not supported
        NOT_REQUIRED: Text extraction is not needed for this file
        FILE_EXTENSION_NOT_SUPPORTED: The file extension is not supported for text extraction
    """

    NOT_STARTED = "NOT_STARTED"
    SUCCEEDED = "SUCCEEDED"
    FAILED = "FAILED"
    IN_PROGRESS = "IN_PROGRESS"
    FILENAME_NOT_SUPPORTED = "FILENAME_NOT_SUPPORTED"
    NOT_REQUIRED = "NOT_REQUIRED"
    FILE_EXTENSION_NOT_SUPPORTED = "FILE_EXTENSION_NOT_SUPPORTED"
