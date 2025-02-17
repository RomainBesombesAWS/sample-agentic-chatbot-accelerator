# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ------------------------------------------------------------------------ #
from dataclasses import dataclass
from typing import Sequence


class LogosException(Exception):
    """Base definition of exception that functions part of `genai_core` can raise

    Attributes:
        __error_code__ (int): error code associated with the exception
    """

    __error_code__ = 0
    __app__ = "LOGOS"

    @classmethod
    def get_error_code(cls) -> str:
        """Get error code"""
        return f"{cls.__app__}-{str(cls.__error_code__).zfill(3)}"

    def __str__(self) -> str:
        """Format error message."""
        return f"Custom exception: {super().__str__()}"


class UserNotFoundException(LogosException):
    """Exception raised when a user is not found in the system.

    Error code: 001
    """

    __error_code__ = 1

    def __str__(self):
        return f"[{self.get_error_code()}] User not found"


@dataclass
class WriteToDynamoError(LogosException):
    __error_code__ = 2

    table_name: str

    def __str__(self):
        return f"[{self.get_error_code()}] Unable to write to table {self.table_name}"


@dataclass
class ReadFromDynamoError(LogosException):
    __error_code__ = 3

    table_name: str

    def __str__(self):
        return f"[{self.get_error_code()}] Unable to read from table {self.table_name}"


class StartTranscribeJobError(LogosException):
    __error_code__ = 4

    def __str__(self):
        return f"[{self.get_error_code()}] Unable to start Amazon Transcribe job"


class TranscribeJobFailed(LogosException):
    __error_code__ = 5

    def __str__(self):
        return f"[{self.get_error_code()}] Unable to complete Amazon Transcribe job"


@dataclass
class BadClient(LogosException):
    __error_code__ = 6

    methods: Sequence[str]

    def __str__(self):
        return f"[{self.get_error_code()}] The AWS client is missing the following methods: {','.join(self.methods)}"


@dataclass
class InvalidReference(LogosException):
    __error_code__ = 7

    reference_type: str
    reference_id: str

    def __str__(self):
        return f"[{self.get_error_code()}] Reference of type {self.reference_type} with identifier {self.reference_id} is not valid"
