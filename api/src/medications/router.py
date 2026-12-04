"""Router for medication orders (PRD-0013)."""

from typing import Literal

from fastapi import APIRouter, Depends, Query

from src.audit.service import log_action
from src.auth.dependencies import get_current_user
from src.auth.permissions import require_role
from src.medications.schemas import (
    DrugLookupResponse,
    MedicationListResponse,
    MedicationOrderCreate,
    MedicationOrderResponse,
    MedicationStopRequest,
)
from src.medications.service import medication_service

router = APIRouter()


@router.get("/lookup", response_model=DrugLookupResponse)
async def lookup_drugs(
    q: str = Query(..., min_length=1, description="Drug name search text"),
    current_user=Depends(get_current_user),
) -> DrugLookupResponse:
    """Type-ahead drug search (ATC via the FHIR terminology server)."""
    return await medication_service.lookup_drugs(q)


@router.post("", response_model=MedicationOrderResponse, status_code=201)
async def create_medication_order(
    data: MedicationOrderCreate,
    current_user=require_role("ADMIN", "CLINICIAN", "NURSE"),
) -> MedicationOrderResponse:
    """Create a medication order.

    Returns 409 (``allergy_conflict``) when the drug matches a high-criticality CAVE
    entry unless ``acknowledge_allergy_warning`` is true; the acknowledgement is audited.
    """
    result = await medication_service.create_medication_order(data, current_user.name)
    acknowledged = [w.model_dump() for w in result.allergy_warnings if w.criticality == "high"]
    await log_action(
        user_id=current_user.id,
        action="CREATE",
        resource="MedicationOrder",
        resource_id=result.composition_uid,
        metadata={"acknowledged_allergy_warnings": acknowledged} if acknowledged else None,
    )
    return result


@router.get("/patient/{patient_id}", response_model=MedicationListResponse)
async def list_patient_medications(
    patient_id: str,
    status: Literal["active", "past", "all"] = Query("all"),
    current_user=Depends(get_current_user),
) -> MedicationListResponse:
    """List a patient's medication orders (active, past or all)."""
    return await medication_service.list_medications(patient_id, status)


@router.post("/patient/{patient_id}/{composition_uid}/stop", response_model=MedicationOrderResponse)
async def stop_medication_order(
    patient_id: str,
    composition_uid: str,
    data: MedicationStopRequest,
    current_user=require_role("ADMIN", "CLINICIAN", "NURSE"),
) -> MedicationOrderResponse:
    """Stop (discontinue) an order; history is kept as an earlier composition version."""
    result = await medication_service.stop_medication(
        patient_id, composition_uid, data.reason, current_user.name
    )
    await log_action(
        user_id=current_user.id,
        action="UPDATE",
        resource="MedicationOrder",
        resource_id=result.composition_uid,
    )
    return result
