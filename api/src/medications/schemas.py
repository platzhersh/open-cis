"""Pydantic schemas for medication orders (PRD-0013)."""

from datetime import date
from enum import StrEnum
from typing import Annotated

from pydantic import BaseModel, Field, StringConstraints, model_validator


class MedicationRoute(StrEnum):
    ORAL = "oral"
    IV = "iv"
    IM = "im"
    SC = "sc"
    TOPICAL = "topical"
    INHALED = "inhaled"
    OTHER = "other"


class MedicationStatus(StrEnum):
    ACTIVE = "active"
    STOPPED = "stopped"
    COMPLETED = "completed"  # derived: end date passed, never stored


class MedicationCode(BaseModel):
    """A coded drug concept, e.g. from ATC or SNOMED CT."""

    terminology: str = Field(min_length=1, description="Code system URI or openEHR terminology id")
    code: str = Field(min_length=1)
    display: str | None = None


class MedicationOrderCreate(BaseModel):
    patient_id: str
    medication_name: str = Field(min_length=1, max_length=200)
    medication_code: MedicationCode | None = None
    dose: float = Field(gt=0, allow_inf_nan=False)
    dose_unit: str = Field(min_length=1, max_length=30)
    frequency: str = Field(min_length=1, max_length=100)
    route: MedicationRoute | None = None
    instructions: str | None = Field(default=None, max_length=1000)
    start_date: date = Field(default_factory=date.today)
    end_date: date | None = None
    encounter_id: str | None = None
    acknowledge_allergy_warning: bool = False

    @model_validator(mode="after")
    def _end_not_before_start(self) -> "MedicationOrderCreate":
        if self.end_date is not None and self.end_date < self.start_date:
            raise ValueError("end_date must not be before start_date")
        return self


class MedicationStopRequest(BaseModel):
    # strip first so a blank (whitespace-only) reason is rejected
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


class AllergyWarning(BaseModel):
    cave_entry_id: str
    substance: str
    criticality: str
    matched_on: str = Field(default="name", description="How the conflict was detected")


class MedicationOrderResponse(BaseModel):
    composition_uid: str | None
    patient_id: str
    medication_name: str
    medication_code: MedicationCode | None = None
    dose: float
    dose_unit: str
    frequency: str
    route: MedicationRoute | None = None
    instructions: str | None = None
    start_date: date
    end_date: date | None = None
    encounter_id: str | None = None
    status: MedicationStatus
    stop_reason: str | None = None
    stopped_at: str | None = None
    template_id: str
    allergy_warnings: list[AllergyWarning] = Field(default_factory=list)


class MedicationListResponse(BaseModel):
    items: list[MedicationOrderResponse]
    total: int


class DrugLookupItem(BaseModel):
    terminology: str
    code: str
    display: str


class DrugLookupResponse(BaseModel):
    items: list[DrugLookupItem]
