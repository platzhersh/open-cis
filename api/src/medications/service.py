"""Medication service: orders as openEHR compositions in EHRBase (PRD-0013)."""

import logging
from datetime import UTC, datetime
from typing import Any

from src.cave.service import cave_service
from src.ehrbase.client import ehrbase_client
from src.ehrbase.queries import MEDICATIONS_QUERY
from src.encounters.service import encounter_service
from src.errors import (
    AllergyConflictError,
    CompositionNotFoundError,
    EHRBaseValidationError,
    PatientNotFoundError,
)
from src.medications.allergy import blocking, find_allergy_conflicts
from src.medications.flat import (
    MEDICATION_TEMPLATE_ID,
    build_medication_flat,
    derive_status,
    parse_medication_flat,
)
from src.medications.schemas import (
    AllergyWarning,
    DrugLookupItem,
    DrugLookupResponse,
    MedicationListResponse,
    MedicationOrderCreate,
    MedicationOrderResponse,
    MedicationStatus,
)
from src.patients.repository import find_patient_by_id
from src.terminology.client import terminology_client

logger = logging.getLogger(__name__)

# ValueSet searched by the drug lookup. ATC (WHO) via the FHIR terminology server;
# confirm availability on the configured server (see PRD-0013, "Remaining risks").
DRUG_VALUE_SET_URL = "http://www.whocc.no/atc"
DRUG_LOOKUP_MIN_CHARS = 2
DRUG_LOOKUP_LIMIT = 20


class MedicationService:
    async def _ehr_id(self, patient_id: str) -> str:
        patient = await find_patient_by_id(patient_id)
        if not patient:
            raise PatientNotFoundError(message=f"Patient {patient_id} not found")
        return str(patient.ehrId)

    async def _allergy_warnings(self, data: MedicationOrderCreate) -> list[AllergyWarning]:
        summary = await cave_service.get_cave_summary(data.patient_id)
        return find_allergy_conflicts(data.medication_name, data.medication_code, summary.entries)

    async def create_medication_order(
        self, data: MedicationOrderCreate, composer_name: str = "CIS System"
    ) -> MedicationOrderResponse:
        ehr_id = await self._ehr_id(data.patient_id)

        if data.encounter_id:
            encounter = await encounter_service.get_encounter(data.encounter_id)
            if encounter is None or encounter.patient_id != data.patient_id:
                raise EHRBaseValidationError(
                    message="The encounter does not exist or belongs to another patient",
                    details={"encounter_id": data.encounter_id},
                )

        warnings = await self._allergy_warnings(data)
        blockers = blocking(warnings)
        if blockers and not data.acknowledge_allergy_warning:
            raise AllergyConflictError(
                message="Medication conflicts with a high-criticality allergy (CAVE)",
                details={"allergy_warnings": [w.model_dump() for w in blockers]},
            )

        order = MedicationOrderResponse(
            composition_uid=None,
            patient_id=data.patient_id,
            medication_name=data.medication_name,
            medication_code=data.medication_code,
            dose=data.dose,
            dose_unit=data.dose_unit,
            frequency=data.frequency,
            route=data.route,
            instructions=data.instructions,
            start_date=data.start_date,
            end_date=data.end_date,
            encounter_id=data.encounter_id,
            status=derive_status(data.end_date),
            template_id=MEDICATION_TEMPLATE_ID,
        )
        created = await ehrbase_client.create_composition(
            ehr_id=ehr_id,
            template_id=MEDICATION_TEMPLATE_ID,
            composition=build_medication_flat(order, composer_name),
            format="FLAT",
        )
        order.composition_uid = created.get("compositionUid")
        order.allergy_warnings = warnings
        return order

    async def list_medications(
        self, patient_id: str, status: str = "all"
    ) -> MedicationListResponse:
        ehr_id = await self._ehr_id(patient_id)
        result = await ehrbase_client.execute_aql(MEDICATIONS_QUERY, parameters={"ehr_id": ehr_id})
        items: list[MedicationOrderResponse] = []
        for row in result.get("rows", []):
            uid = row[0]
            flat = await ehrbase_client.get_composition_formatted(ehr_id, uid, "FLAT")
            order = parse_medication_flat(flat, uid, patient_id)
            if order:
                items.append(order)
        if status == "active":
            items = [o for o in items if o.status is MedicationStatus.ACTIVE]
        elif status == "past":
            items = [o for o in items if o.status is not MedicationStatus.ACTIVE]
        return MedicationListResponse(items=items, total=len(items))

    async def _current_version(self, ehr_id: str, composition_uid: str) -> str:
        """The latest version UID of the order that `composition_uid` (any version) belongs to."""
        versioned = composition_uid.split("::")[0]
        result = await ehrbase_client.execute_aql(MEDICATIONS_QUERY, parameters={"ehr_id": ehr_id})
        for row in result.get("rows", []):
            if str(row[0]).split("::")[0] == versioned:
                return str(row[0])
        raise CompositionNotFoundError(message=f"Medication order {composition_uid} not found")

    async def stop_medication(
        self,
        patient_id: str,
        composition_uid: str,
        reason: str,
        composer_name: str = "CIS System",
    ) -> MedicationOrderResponse:
        """Commit a new version of the order with status ``stopped`` and the reason."""
        ehr_id = await self._ehr_id(patient_id)
        # The caller may hold a superseded version (e.g. a retry after a stop that succeeded):
        # act on the current one so the retry returns the stopped order and the update's
        # precondition is the version that is actually latest.
        composition_uid = await self._current_version(ehr_id, composition_uid)
        flat = await ehrbase_client.get_composition_formatted(ehr_id, composition_uid, "FLAT")
        order = parse_medication_flat(flat, composition_uid, patient_id)
        if order is None:
            raise CompositionNotFoundError(message=f"Medication order {composition_uid} not found")
        if order.status is MedicationStatus.STOPPED:
            return order  # idempotent

        order.status = MedicationStatus.STOPPED
        order.stop_reason = reason
        order.stopped_at = datetime.now(UTC).isoformat()
        updated = await ehrbase_client.update_composition(
            ehr_id=ehr_id,
            composition_uid=composition_uid,
            template_id=MEDICATION_TEMPLATE_ID,
            composition=build_medication_flat(order, composer_name),
            format="FLAT",
        )
        order.composition_uid = updated.get("compositionUid", composition_uid)
        return order

    async def lookup_drugs(self, query: str) -> DrugLookupResponse:
        """Type-ahead drug search against the FHIR terminology server (ATC)."""
        query = query.strip()
        if len(query) < DRUG_LOOKUP_MIN_CHARS:
            return DrugLookupResponse(items=[])
        expansion: dict[str, Any] = await terminology_client.expand(
            DRUG_VALUE_SET_URL, filter=query, count=DRUG_LOOKUP_LIMIT
        )
        contains = (expansion.get("expansion") or {}).get("contains") or []
        items = [
            DrugLookupItem(
                terminology=c.get("system") or DRUG_VALUE_SET_URL,
                code=c["code"],
                display=c.get("display") or c["code"],
            )
            for c in contains
            if c.get("code")
        ]
        return DrugLookupResponse(items=items)


medication_service = MedicationService()
