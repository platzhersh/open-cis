"""Map medication orders ↔ FLAT compositions for "Open CIS - Medication List.v1".

Model (PRD-0013): one COMPOSITION per order holding an
``openEHR-EHR-INSTRUCTION.medication_order.v3`` activity. Stopping an order commits a
new version of the same composition with ``order_status`` = ``stopped``.

NOTE: The FLAT ids below are the *intended* template layout. The .opt is not in the
repository yet, so they MUST be checked against the template's web template
(``GET /api/system/...`` / ``ehrbase_client.get_web_template``) once it is uploaded;
all ids live in ``_KEYS`` so a correction is a one-place change. Parsing back is
suffix-based, so it tolerates a different path prefix. Per the FLAT rules in CLAUDE.md:
DV_TEXT / DV_DATE_TIME use the bare path (no ``|value``), DV_CODED_TEXT uses
``|code`` / ``|value`` / ``|terminology``, DV_QUANTITY uses ``|magnitude`` / ``|unit``.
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
ORDER = f"{ROOT}/medication_order:0/order:0"

_KEYS = {
    "medicine": "medicine",
    "dose": "dose_amount",
    "frequency": "timing",
    "route": "route",
    "instructions": "additional_instruction",
    "start": "order_start_date",
    "end": "order_stop_date",
    "encounter": "encounter_reference",
    "status": "order_status",
    "stop_reason": "stop_reason",
    "stopped_at": "stopped_at",
}


def _dt(d: date) -> str:
    return f"{d.isoformat()}T00:00:00Z"


def build_medication_flat(
    order: MedicationOrderResponse, composer_name: str = "CIS System"
) -> dict[str, Any]:
    """Build the FLAT composition for an order (new or stopped)."""
    k = _KEYS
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
        f"{ORDER}/{k['dose']}|magnitude": order.dose,
        f"{ORDER}/{k['dose']}|unit": order.dose_unit,
        f"{ORDER}/{k['frequency']}": order.frequency,
        f"{ORDER}/{k['start']}": _dt(order.start_date),
        f"{ORDER}/{k['status']}": order.status.value,
    }
    if order.medication_code:
        c = order.medication_code
        flat[f"{ORDER}/{k['medicine']}|code"] = c.code
        flat[f"{ORDER}/{k['medicine']}|value"] = c.display or order.medication_name
        flat[f"{ORDER}/{k['medicine']}|terminology"] = c.terminology
    else:
        flat[f"{ORDER}/{k['medicine']}"] = order.medication_name
    optional = {
        "route": order.route.value if order.route else None,
        "instructions": order.instructions,
        "end": _dt(order.end_date) if order.end_date else None,
        "encounter": order.encounter_id,
        "stop_reason": order.stop_reason,
        "stopped_at": order.stopped_at,
    }
    for key, value in optional.items():
        if value is not None:
            flat[f"{ORDER}/{_KEYS[key]}"] = value
    return flat


def parse_medication_flat(
    flat: dict[str, Any], composition_uid: str | None, patient_id: str
) -> MedicationOrderResponse | None:
    """Rebuild an order from a FLAT composition (suffix matching); None if not an order."""

    def find(suffix: str) -> Any:
        for key, value in flat.items():
            if key.endswith(f"/{suffix}") and value not in (None, ""):
                return value
        return None

    k = _KEYS
    code = find(f"{k['medicine']}|code")
    name = find(f"{k['medicine']}|value") if code is not None else find(k["medicine"])
    magnitude = find(f"{k['dose']}|magnitude")
    start = find(k["start"]) or find("start_time")
    if name is None or magnitude is None or start is None:
        return None
    end = find(k["end"])
    route = find(k["route"])
    status = MedicationStatus(find(k["status"]) or "active")
    end_date = date.fromisoformat(str(end)[:10]) if end else None
    if status is MedicationStatus.ACTIVE and end_date and end_date < date.today():
        status = MedicationStatus.COMPLETED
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
        encounter_id=find(k["encounter"]),
        status=status,
        stop_reason=find(k["stop_reason"]),
        stopped_at=find(k["stopped_at"]),
        template_id=MEDICATION_TEMPLATE_ID,
    )
