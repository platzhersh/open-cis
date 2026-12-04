"""EHRBase Admin API helpers (physical deletion of EHRs).

The openEHR REST API can only logically delete compositions, so the demo reset
(PRD-0013) uses EHRBase's Admin API, which must be enabled on the EHRBase
service with ``ADMINAPI_ACTIVE=true``. Admin API base path: ``/rest/admin``.
"""

import logging

import httpx

from src.config import settings
from src.ehrbase.client import ehrbase_client
from src.errors import EHRBaseUnavailableError

logger = logging.getLogger(__name__)

LIST_EHR_IDS_QUERY = "SELECT e/ehr_id/value FROM EHR e"


def _admin_client() -> httpx.AsyncClient:
    auth = (
        (settings.ehrbase_user, settings.ehrbase_password)
        if settings.ehrbase_user and settings.ehrbase_password
        else None
    )
    return httpx.AsyncClient(
        base_url=f"{settings.ehrbase_url.rstrip('/')}/rest/admin",
        auth=auth,
        timeout=settings.ehrbase_timeout,
        verify=settings.ehrbase_verify_ssl,
    )


async def admin_api_available() -> bool:
    """Return True if the EHRBase Admin API is enabled and accessible."""
    try:
        async with _admin_client() as client:
            response = await client.get("/status")
    except (httpx.RequestError, OSError) as e:
        raise EHRBaseUnavailableError(message="Cannot connect to EHRBase.") from e
    return response.status_code == 200


async def list_all_ehr_ids() -> list[str]:
    """List every EHR ID known to EHRBase (including ones unknown to the app DB)."""
    result = await ehrbase_client.execute_aql(LIST_EHR_IDS_QUERY)
    return [str(row[0]) for row in result.get("rows", []) if row and row[0]]


async def delete_ehr(ehr_id: str) -> bool:
    """Physically delete an EHR with all compositions. Returns False if it did not exist."""
    try:
        async with _admin_client() as client:
            response = await client.delete(f"/ehr/{ehr_id}")
    except (httpx.RequestError, OSError) as e:
        raise EHRBaseUnavailableError(message="Cannot connect to EHRBase.") from e
    if response.status_code == 404:
        return False
    response.raise_for_status()
    return True
