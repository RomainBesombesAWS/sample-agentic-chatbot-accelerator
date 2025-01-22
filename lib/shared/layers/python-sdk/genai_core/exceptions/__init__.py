# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ------------------------------------------------------------------------ #
class GenAICoreException(Exception):
    """Base definition of exception that functions part of `genai_core` can raise

    Attributes:
        __error_code__ (int): error code associated with the exception
    """

    __error_code__ = 0

    @classmethod
    def get_error_code(cls) -> str:
        """Get error code"""
        return str(cls.__error_code__).zfill(3)

    def __str__(self) -> str:
        """Format error message."""
        return f"Custom exception: {super().__str__()}"


class UserNotFoundException(GenAICoreException):
    """Exception raised when a user is not found in the system.

    Error code: 001
    """

    __error_code__ = 1

    def __str__(self):
        return f"[{self.get_error_code()}]: User not found."
