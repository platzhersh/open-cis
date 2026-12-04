"""Fixed demo dataset (PRD-0013).

All timestamps are expressed as offsets from "now" so the demo always looks fresh.
Names and MRNs are fictional.
"""

from dataclasses import dataclass, field
from datetime import timedelta
from typing import Literal

MINUTES = timedelta(minutes=1)
HOURS = timedelta(hours=1)
DAYS = timedelta(days=1)


@dataclass(frozen=True)
class DemoVitals:
    ago: timedelta
    systolic: int | None = None
    diastolic: int | None = None
    pulse: int | None = None


@dataclass(frozen=True)
class DemoEncounter:
    type: Literal["ambulatory", "emergency", "inpatient", "virtual", "home", "field"]
    status: Literal["planned", "in-progress", "finished", "cancelled"]
    start_ago: timedelta  # negative timedelta = in the future
    duration: timedelta | None = None  # sets end_time (required for "finished")
    reason: str | None = None
    provider: str | None = None
    location: str | None = None


@dataclass(frozen=True)
class DemoCave:
    substance: str
    category: Literal["medication", "food", "environment", "other"]
    reaction_type: Literal["allergy", "intolerance", "unknown"]
    criticality: Literal["low", "high", "indeterminate"]
    manifestation: str | None = None
    severity: Literal["mild", "moderate", "severe"] = "moderate"
    comment: str | None = None


@dataclass(frozen=True)
class DemoPatient:
    mrn: str
    given_name: str
    family_name: str
    birth_date: str
    vitals: list[DemoVitals] = field(default_factory=list)
    encounters: list[DemoEncounter] = field(default_factory=list)
    cave: list[DemoCave] = field(default_factory=list)
    nka: bool = False  # "no known allergies" declaration
    vaccination_fixtures: list[str] = field(default_factory=list)  # files in data/


DEMO_PATIENTS: list[DemoPatient] = [
    DemoPatient(
        mrn="MRN-0001",
        given_name="James",
        family_name="Con",
        birth_date="1960-01-01",
        vitals=[
            DemoVitals(6 * DAYS, 132, 84, 78),
            DemoVitals(4 * DAYS, 128, 82, 74),
            DemoVitals(2 * DAYS, 126, 80, 72),
            DemoVitals(3 * HOURS, 124, 78, 70),
        ],
        encounters=[
            DemoEncounter(
                "ambulatory", "in-progress", 2 * HOURS, reason="Hypertension follow-up",
                provider="Dr. Meier", location="Outpatient clinic A",
            ),
            DemoEncounter(
                "ambulatory", "finished", 30 * DAYS, 1 * HOURS, reason="Annual check-up",
                provider="Dr. Meier", location="Outpatient clinic A",
            ),
        ],
        nka=True,
    ),
    DemoPatient(
        mrn="MRN-0002",
        given_name="John",
        family_name="Rambo",
        birth_date="1959-01-01",
        vitals=[
            DemoVitals(5 * DAYS, 118, 76, 64),
            DemoVitals(1 * DAYS, 122, 78, 66),
        ],
        encounters=[
            DemoEncounter(
                "home", "planned", -2 * DAYS, reason="Wound care visit",
                provider="Dr. Kovalsky", location="Sienna 34, Warsaw, Poland",
            ),
            DemoEncounter(
                "emergency", "finished", 20 * DAYS, 5 * HOURS, reason="Laceration, left forearm",
                provider="Dr. Kovalsky", location="Emergency department",
            ),
        ],
        cave=[
            DemoCave(
                "Penicillin", "medication", "allergy", "high",
                manifestation="Anaphylaxis", severity="severe", comment="Documented 1998",
            ),
        ],
    ),
    DemoPatient(
        mrn="MRN-0003",
        given_name="Fritz",
        family_name="Kobler",
        birth_date="1957-01-03",
        vitals=[
            DemoVitals(10 * DAYS, 148, 92, 88),
            DemoVitals(7 * DAYS, 142, 90, 84),
            DemoVitals(3 * DAYS, 138, 86, 80),
            DemoVitals(1 * DAYS, 136, 84, 78),
            DemoVitals(2 * HOURS, 134, 82, 76),
        ],
        encounters=[
            DemoEncounter(
                "inpatient", "in-progress", 3 * DAYS, reason="Cardiac monitoring",
                provider="Dr. Brunner", location="Room 42",
            ),
            DemoEncounter(
                "virtual", "finished", 45 * DAYS, 30 * MINUTES,
                reason="Medication review", provider="Dr. Brunner",
            ),
        ],
        cave=[
            DemoCave(
                "Latex", "environment", "allergy", "indeterminate",
                manifestation="Contact dermatitis", severity="mild",
            ),
            DemoCave("Peanuts", "food", "allergy", "high", manifestation="Urticaria"),
        ],
    ),
    DemoPatient(
        mrn="MRN-2323",
        given_name="Michael",
        family_name="Jordan",
        birth_date="1963-02-17",
        vitals=[DemoVitals(2 * DAYS, 120, 78, 58)],
        encounters=[
            DemoEncounter(
                "inpatient", "planned", -7 * DAYS, reason="Elective knee surgery",
                provider="Dr. Brunner", location="Surgical ward",
            ),
        ],
        cave=[
            DemoCave(
                "Ibuprofen", "medication", "intolerance", "low",
                manifestation="Gastric irritation", severity="mild",
            ),
        ],
    ),
    DemoPatient(
        mrn="MRN-0004",
        given_name="Hans",
        family_name="Muster",
        birth_date="1985-01-01",
        vitals=[DemoVitals(14 * DAYS, 116, 74, 68)],
        encounters=[
            DemoEncounter(
                "ambulatory", "finished", 14 * DAYS, 45 * MINUTES,
                reason="Travel vaccination consultation", provider="Dr. Meier",
                location="Vaccination centre",
            ),
        ],
        nka=True,
        vaccination_fixtures=[
            "immunization-01.json",
            "immunization-02.json",
            "immunization-03.json",
            "immunization-04.json",
        ],
    ),
    DemoPatient(
        mrn="MRN-0005",
        given_name="Maria",
        family_name="Rossi",
        birth_date="1992-06-30",
        vitals=[
            DemoVitals(3 * DAYS, 112, 70, 72),
            DemoVitals(3 * HOURS, 108, 68, 96),
        ],
        encounters=[
            DemoEncounter(
                "emergency", "in-progress", 3 * HOURS, reason="Palpitations",
                provider="Dr. Keller", location="Emergency department",
            ),
            DemoEncounter(
                "virtual", "cancelled", 5 * DAYS, reason="Follow-up (cancelled by patient)",
                provider="Dr. Keller",
            ),
        ],
        cave=[
            DemoCave(
                "Shellfish", "food", "allergy", "high",
                manifestation="Angioedema", severity="severe",
            ),
        ],
    ),
]
