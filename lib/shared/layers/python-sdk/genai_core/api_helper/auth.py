# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ------------------------------------------------------------------------ #
from __future__ import annotations

from typing import TYPE_CHECKING, Optional

if TYPE_CHECKING:
    from aws_lambda_powertools.event_handler.appsync import Router


def get_user_id(router: Router) -> Optional[str]:
    """Get the user ID from the AppSync event identity.

    Args:
        router (Router): The AppSync router instance containing the current event

    Returns:
        Optional[str]: The user ID (sub) from the identity if present, otherwise None
    """
    user_id = router.current_event.get("identity", {}).get("sub")

    return user_id
