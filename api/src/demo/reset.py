"""Reset the demo environment to the standard demo seed (PRD-0013, ADR-0012).

Run as a Railway cron job:

    python -m src.demo.reset

Steps: guard -> wipe EHRBase (Admin API) -> wipe app DB -> re-seed through the
service layer (same code paths as the REST API, minus OIDC).

Requires DEMO_RESET_ENABLED=true and EHRBase running with ADMINAPI_ACTIVE=true.
"""

import asyncio
import json
import logging
import sys
from datetime import UTC, datetime
from pathlib import Path

from src.cave.schemas import CaveEntryCreate, NkaRequest, ReactionEvent
from src.cave.service import cave_service
from src.config import settings
from src.db.client import prisma
from src.demo.seed_data import DEMO_PATIENTS, DemoPatient
from src.ehrbase import admin
from src.ehrbase.client import ehrbase_client
from src.ehrbase.templates import ensure_templates_registered
from src.encounters.schemas import EncounterCreate
from src.encounters.service import encounter_service
from src.observations.schemas import VitalSignsCreate
from src.observations.service import observation_service
from src.patients.schemas import PatientCreate
from src.patients.service import patient_service
from src.vaccinations.service import vaccination_service

logger = logging.getLogger("demo.reset")

DATA_DIR = Path(__file__).parent / "data"


class ResetRefusedError(RuntimeError):
    """The reset was refused by a safety guard; nothing was changed."""


def check_guard() -> None:
    if not settings.demo_reset_enabled:
        raise ResetRefusedError("DEMO_RESET_ENABLED is not 'true'; refusing to wipe data.")


async def wipe() -> tuple[int, int]:
    """Delete all clinical data. Returns (ehrs_deleted, patients_deleted)."""
    # Fail before touching anything if EHRBase cannot delete EHRs.
    if not await admin.admin_api_available():
        raise ResetRefusedError(
            "EHRBase Admin API unavailable. Set ADMINAPI_ACTIVE=true on the EHRBase service."
        )

    # EHRs known to EHRBase plus any referenced by the registry (orphans either way).
    ehr_ids = set(await admin.list_all_ehr_ids())
    ehr_ids |= {p.ehrId for p in await prisma.patientregistry.find_many()}

    deleted = 0
    for ehr_id in sorted(ehr_ids):
        if await admin.delete_ehr(ehr_id):
            deleted += 1
    logger.info("Deleted %d EHRs from EHRBase", deleted)

    # App DB: domain tables only. `User` is kept so logins persist; Dex tables
    # and _prisma_migrations are never touched.
    await prisma.auditlog.delete_many()
    await prisma.encounter.delete_many()
    patients = await prisma.patientregistry.delete_many()
    logger.info("Deleted %d patients from app DB", patients)
    return deleted, patients


async def seed_patient(demo: DemoPatient, now: datetime) -> None:
    patient = await patient_service.create_patient(
        PatientCreate(
            mrn=demo.mrn,
            given_name=demo.given_name,
            family_name=demo.family_name,
            birth_date=demo.birth_date,
        )
    )

    for v in demo.vitals:
        await observation_service.record_vital_signs(
            VitalSignsCreate(
                patient_id=patient.id,
                recorded_at=now - v.ago,
                systolic=v.systolic,
                diastolic=v.diastolic,
                pulse_rate=v.pulse,
            )
        )

    for e in demo.encounters:
        start = now - e.start_ago
        await encounter_service.create_encounter(
            EncounterCreate(
                patient_id=patient.id,
                type=e.type,  # type: ignore[arg-type]
                status=e.status,  # type: ignore[arg-type]
                start_time=start,
                end_time=start + e.duration if e.duration else None,
                reason=e.reason,
                provider_name=e.provider,
                location=e.location,
            )
        )

    for c in demo.cave:
        await cave_service.create_cave_entry(
            CaveEntryCreate(
                patient_id=patient.id,
                substance=c.substance,
                category=c.category,  # type: ignore[arg-type]
                reaction_type=c.reaction_type,  # type: ignore[arg-type]
                criticality=c.criticality,  # type: ignore[arg-type]
                comment=c.comment,
                reactions=(
                    [
                        ReactionEvent(
                            manifestation=c.manifestation,
                            severity=c.severity,  # type: ignore[arg-type]
                            certainty="confirmed",  # type: ignore[arg-type]
                            description=None,
                        )
                    ]
                    if c.manifestation
                    else []
                ),
            )
        )

    if demo.nka:
        await cave_service.record_nka(NkaRequest(patient_id=patient.id))

    for fixture in demo.vaccination_fixtures:
        # Fixtures are single-bundle JSON; validate before import to fail loudly.
        content = (DATA_DIR / fixture).read_bytes()
        json.loads(content)
        result = await vaccination_service.import_payload(patient.id, content, is_zip=False)
        if result.errors:
            raise RuntimeError(f"Vaccination import failed for {demo.mrn}/{fixture}")

    logger.info("Seeded %s %s (%s)", demo.given_name, demo.family_name, demo.mrn)


async def seed() -> int:
    now = datetime.now(UTC)
    for demo in DEMO_PATIENTS:
        await seed_patient(demo, now)
    return len(DEMO_PATIENTS)


async def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(name)s - %(message)s")
    check_guard()

    await prisma.connect()
    try:
        # Templates survive the wipe, but make sure they exist before seeding.
        await ensure_templates_registered()
        await wipe()
        count = await seed()
        logger.info("Demo reset complete: %d patients seeded", count)
    finally:
        await ehrbase_client.close()
        await prisma.disconnect()
    return 0


if __name__ == "__main__":
    try:
        sys.exit(asyncio.run(main()))
    except ResetRefusedError as e:
        logger.error("Reset refused: %s", e)
        sys.exit(2)
