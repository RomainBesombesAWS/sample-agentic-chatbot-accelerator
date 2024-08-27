"""
Copyright 2024 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement

----------------------------------------------------------------------

Description:
    Definition of custom exceptions.
"""


class GenAICoreException(Exception):
    """Base definition of exception that functions part of `genai_core` can raise

    Attributes:
        __error_code__ (int): error code associated with the exception
    """

    __error_code__ = 400

    @classmethod
    def get_error_code(cls) -> int:
        """Get error code"""
        return cls.__error_code__

    def __str__(self) -> str:
        """Format error message."""
        return f"Custom exception: {super().__str__()}"
