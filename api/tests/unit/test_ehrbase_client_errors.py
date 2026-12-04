"""Tests for EHRBase client error translation."""

from unittest.mock import AsyncMock

import pytest
from oehrpy.client import CompositionDeletedError

from src.ehrbase.client import EHRBaseClient
from src.errors import CompositionNotFoundError


def _client_raising(exc: Exception) -> EHRBaseClient:
    client = EHRBaseClient()
    inner = AsyncMock()
    inner.get_composition.side_effect = exc
    client._client = inner
    return client


@pytest.mark.asyncio
async def test_get_composition_deleted_is_not_found() -> None:
    client = _client_raising(CompositionDeletedError("deleted"))
    with pytest.raises(CompositionNotFoundError):
        await client.get_composition("ehr", "uid::1")


@pytest.mark.asyncio
async def test_get_composition_formatted_deleted_is_not_found() -> None:
    client = _client_raising(CompositionDeletedError("deleted"))
    with pytest.raises(CompositionNotFoundError):
        await client.get_composition_formatted("ehr", "uid::1")
