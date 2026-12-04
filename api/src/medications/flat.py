"""Map medication orders ↔ FLAT compositions for "Open CIS - Medication List.v1".

Model (PRD-0013, ADR-0012): one COMPOSITION per order holding an
``openEHR-EHR-INSTRUCTION.medication_order.v3`` activity. The template is assembled from CKM
archetypes by ``scripts/build_medication_opt.py`` (see ``api/templates``).

The ids were checked against the web template and FLAT example that EHRBase 2.33 (the public
sandbox) generated for this OPT (2026-12-04). All ids live in ``_KEYS``. Parsing is suffix-based
so it tolerates a different prefix. FLAT rules (CLAUDE.md): DV_TEXT / DV_DATE_TIME use the bare
path, DV_CODED_TEXT uses ``|code`` / ``|value`` / ``|terminology``, DV_QUANTITY uses
``|magnitude`` / ``|unit``. The medication item accepts DV_TEXT *and* DV_CODED_TEXT, which
EHRBase exposes as one coded node: a picked drug is ``|code``/``|value``/``|terminology``,
free text is ``|other``.

Where the archetype has no native slot, the mapping is:
- status: not stored. An order is *stopped* when it carries a stop criterion (the reason).
- stop time: overwrites the order stop date/time (the planned end is not kept separately).
- encounter link: ``order_identifier`` (DV_IDENTIFIER) of type ``encounter``.
"""

from datetime import date
from typing import Any

from src.medications.schemas import (
    MedicationCode,
    MedicationOrderResponse,
    MedicationRoute,
    MedicationStatus,
)

MEDICATION_TEMPLATE_ID = "Open CIS - Medication List.v1"
ROOT = "medication_list"
INSTRUCTION = f"{ROOT}/medication_order:0"
ORDER = f"{INSTRUCTION}/order:0"
DIRECTION = f"{ORDER}/therapeutic_direction:0"
DOSAGE = f"{DIRECTION}/dosage:0"

ENCOUNTER_IDENTIFIER_TYPE = "encounter"
ACTION_ARCHETYPE_ID = "openEHR-EHR-ACTION.medication.v1"

_KEYS = {
    "medicine": f"{ORDER}/medication_item",
    "dose": f"{DOSAGE}/dose",
    "frequency": f"{DOSAGE}/timing_-_daily:0/timing_description",
    "route": f"{ORDER}/route:0",
    "instructions": f"{ORDER}/additional_instruction:0",
    "start": f"{ORDER}/order_details/order_start_date_time",
    "end": f"{ORDER}/order_details/order_stop_date_time",
    "stop_reason": f"{ORDER}/order_details/order_stop_criterion:0",
    "encounter": f"{INSTRUCTION}/order_identifier:0",
}


def derive_status(end_date: date | None, stopped: bool = False) -> MedicationStatus:
    """The one status rule: stopped with a stop reason, completed once the end date has passed."""
    if stopped:
        return MedicationStatus.STOPPED
    if end_date is not None and end_date < date.today():
        return MedicationStatus.COMPLETED
    return MedicationStatus.ACTIVE


def _dt(d: date) -> str:
    return f"{d.isoformat()}T00:00:00Z"


def build_medication_flat(
    order: MedicationOrderResponse, composer_name: str = "CIS System"
) -> dict[str, Any]:
    """Build the FLAT composition for an order (new or stopped)."""
    k = _KEYS
    stopped = order.status is MedicationStatus.STOPPED
    flat: dict[str, Any] = {
        f"{ROOT}/context/start_time": _dt(order.start_date),
        f"{ROOT}/context/setting|code": "238",
        f"{ROOT}/context/setting|value": "other care",
        f"{ROOT}/context/setting|terminology": "openehr",
        f"{ROOT}/category|code": "433",
        f"{ROOT}/category|value": "event",
        f"{ROOT}/category|terminology": "openehr",
        f"{ROOT}/language|code": "en",
        f"{ROOT}/language|terminology": "ISO_639-1",
        f"{ROOT}/territory|code": "CH",
        f"{ROOT}/territory|terminology": "ISO_3166-1",
        f"{ROOT}/composer|name": composer_name,
        f"{INSTRUCTION}/language|code": "en",
        f"{INSTRUCTION}/language|terminology": "ISO_639-1",
        f"{INSTRUCTION}/encoding|code": "UTF-8",
        f"{INSTRUCTION}/encoding|terminology": "IANA_character-sets",
        f"{INSTRUCTION}/narrative": (
            f"{order.medication_name} {order.dose:g} {order.dose_unit} {order.frequency}"
        ),
        f"{ORDER}/action_archetype_id": ACTION_ARCHETYPE_ID,  # mandatory
        f"{ORDER}/timing": "R1",  # ACTIVITY.timing (DV_PARSABLE); the real timing is in the dosage
        f"{ORDER}/timing|formalism": "timing",
        f"{k['dose']}|magnitude": order.dose,
        f"{k['dose']}|unit": order.dose_unit,
        f"{k['frequency']}": order.frequency,
        f"{k['start']}": _dt(order.start_date),
    }
    if order.medication_code:
        c = order.medication_code
        flat[f"{k['medicine']}|code"] = c.code
        flat[f"{k['medicine']}|value"] = c.display or order.medication_name
        flat[f"{k['medicine']}|terminology"] = c.terminology
    else:
        flat[f"{k['medicine']}|other"] = order.medication_name
    if order.route:
        flat[k["route"]] = order.route.value
    if order.instructions:
        flat[k["instructions"]] = order.instructions
    if order.encounter_id:
        flat[f"{k['encounter']}|id"] = order.encounter_id
        flat[f"{k['encounter']}|type"] = ENCOUNTER_IDENTIFIER_TYPE
    if stopped:
        # A stopped order carries its reason and the actual stop time (replaces the planned end)
        flat[k["stop_reason"]] = order.stop_reason or "stopped"
        flat[k["end"]] = order.stopped_at or (_dt(order.end_date) if order.end_date else None)
    elif order.end_date:
        flat[k["end"]] = _dt(order.end_date)
    return {key: value for key, value in flat.items() if value is not None}


def parse_medication_flat(
    flat: dict[str, Any], composition_uid: str | None, patient_id: str
) -> MedicationOrderResponse | None:
    """Rebuild an order from a FLAT composition (suffix matching); None if not an order."""

    def find(path: str) -> Any:
        # Compare from the first node below the instruction so a different root prefix still matches
        tail = path.split("/", 2)[-1] if path.startswith(f"{INSTRUCTION}/") else path
        for key, value in flat.items():
            if key.endswith(f"/{tail}") and value not in (None, ""):
                return value
        return None

    k = _KEYS
    code = find(f"{k['medicine']}|code")
    name = (
        find(f"{k['medicine']}|value")
        if code is not None
        else find(f"{k['medicine']}|other") or find(k["medicine"])
    )
    magnitude = find(f"{k['dose']}|magnitude")
    start = find(k["start"]) or find("start_time")
    if name is None or magnitude is None or start is None:
        return None
    end = find(k["end"])
    route = find(k["route"])
    stop_reason = find(k["stop_reason"])
    end_date = date.fromisoformat(str(end)[:10]) if end else None
    status = derive_status(end_date, stopped=stop_reason is not None)
    return MedicationOrderResponse(
        composition_uid=composition_uid,
        patient_id=patient_id,
        medication_name=str(name),
        medication_code=(
            MedicationCode(
                terminology=str(find(f"{k['medicine']}|terminology") or ""),
                code=str(code),
                display=str(name),
            )
            if code is not None and find(f"{k['medicine']}|terminology")
            else None
        ),
        dose=float(magnitude),
        dose_unit=str(find(f"{k['dose']}|unit") or ""),
        frequency=str(find(k["frequency"]) or ""),
        route=MedicationRoute(route) if route in {r.value for r in MedicationRoute} else None,
        instructions=find(k["instructions"]),
        start_date=date.fromisoformat(str(start)[:10]),
        end_date=end_date,
        encounter_id=(
            find(f"{k['encounter']}|id")
            if find(f"{k['encounter']}|type") == ENCOUNTER_IDENTIFIER_TYPE
            else None
        ),
        status=status,
        stop_reason=stop_reason,
        stopped_at=str(end) if status is MedicationStatus.STOPPED and end else None,
        template_id=MEDICATION_TEMPLATE_ID,
    )
