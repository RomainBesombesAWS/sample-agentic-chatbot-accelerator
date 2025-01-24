# Copyright 2024 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ----------------------------------------------------------------------

import re
from hashlib import blake2b
from typing import Dict


def generate_doc_hash(document_key: str, prefix_level: int = 1) -> str:
    """Generate a hash string from a document key.

    Args:
        document_key (str): The document key to generate hash from
        prefix_level (int, optional): Number of path segments to skip from start. Defaults to 1.

    Returns:
        str: A 32-character hash string formatted as 4 groups of 8 characters separated by hyphens

    Example:

        >>> generate_doc_hash("path/to/document")
        'a1b2c3d4-e5f6g7h8-i9j0k1l2-m3n4o5p6'
    """
    hash_val = blake2b(digest_size=16)
    hash_val.update("/".join(document_key.split("/")[prefix_level:]).encode("UTF-8"))
    h_as_str = hash_val.hexdigest()
    return f"{h_as_str[0:8]}-{h_as_str[8:16]}-{h_as_str[16:24]}-{h_as_str[24:32]}"
