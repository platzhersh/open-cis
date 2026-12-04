"""Tests for the demo reset (PRD-0013)."""

import json
from datetime import UTC, datetime
from unittest.mock import AsyncMock, MagicMock

import pytest

from src.config import settings
from src.demo import reset
from src.demo.seed_data import DEMO_PATIENTS
from src.encounters.schemas import EncounterCreate
from src.observations.schemas import VitalSignsCreate


def test_guard_refuses_when_not_enabled(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "demo_reset_enabled", False)
    with pytest.raises(reset.ResetRefusedError):
        reset.check_guard()


def test_guard_allows_when_enabled(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "demo_reset_enabled", True)
    reset.check_guard()


@pytest.mark.asyncio
async def test_wipe_aborts_before_any_deletion_if_admin_api_missing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(reset.admin, "admin_api_available", AsyncMock(return_value=False))
    delete_ehr = AsyncMock()
    fake_prisma = MagicMock()
    monkeypatch.setattr(reset.admin, "delete_ehr", delete_ehr)
    monkeypatch.setattr(reset, "prisma", fake_prisma)

    with pytest.raises(reset.ResetRefusedError):
        await reset.wipe()

    delete_ehr.assert_not_called()
    fake_prisma.patientregistry.delete_many.assert_not_called()


@pytest.mark.asyncio
async def test_wipe_deletes_ehrbase_orphans_and_registry_ehrs(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(reset.admin, "admin_api_available", AsyncMock(return_value=True))
    monkeypatch.setattr(reset.admin, "list_all_ehr_ids", AsyncMock(return_value=["a", "b"]))
    delete_ehr = AsyncMock(return_value=True)
    monkeypatch.setattr(reset.admin, "delete_ehr", delete_ehr)

    fake_prisma = MagicMock()
    fake_prisma.patientregistry.find_many = AsyncMock(
        return_value=[MagicMock(ehrId="b"), MagicMock(ehrId="c")]
    )
    fake_prisma.patientregistry.delete_many = AsyncMock(return_value=2)
    fake_prisma.encounter.delete_many = AsyncMock()
    fake_prisma.auditlog.delete_many = AsyncMock()
    monkeypatch.setattr(reset, "prisma", fake_prisma)

    ehrs, patients = await reset.wipe()

    assert sorted(c.args[0] for c in delete_ehr.call_args_list) == ["a", "b", "c"]
    assert (ehrs, patients) == (3, 2)
    fake_prisma.auditlog.delete_many.assert_awaited_once()


def test_seed_data_is_valid_for_the_real_schemas() -> None:
    now = datetime.now(UTC)
    mrns = [p.mrn for p in DEMO_PATIENTS]
    assert len(mrns) == len(set(mrns))

    for p in DEMO_PATIENTS:
        for v in p.vitals:
            VitalSignsCreate(
                patient_id="x",
                recorded_at=now - v.ago,
                systolic=v.systolic,
                diastolic=v.diastolic,
                pulse_rate=v.pulse,
            )
        for e in p.encounters:
            start = now - e.start_ago
            EncounterCreate(
                patient_id="x",
                type=e.type,  # type: ignore[arg-type]
                status=e.status,  # type: ignore[arg-type]
                start_time=start,
                end_time=start + e.duration if e.duration else None,
                reason=e.reason,
                provider_name=e.provider,
                location=e.location,
            )
            if e.status == "finished":
                assert e.duration is not None, f"{p.mrn}: finished encounter needs duration"
        for name in p.vaccination_fixtures:
            json.loads((reset.DATA_DIR / name).read_text())
