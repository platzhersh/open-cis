"""Allergy (CAVE) conflict check for medication orders.

Advisory name matching: CAVE substances are free text (no codes), so the order's
name and the display text of its selected code are compared to the substance by
case-insensitive substring. Brand vs. generic names and language differences are
missed, which is why the UI states that the check is not exhaustive.
"""

from collections.abc import Iterable

from src.medications.schemas import AllergyWarning, MedicationCode


def _norm(value: str | None) -> str:
    return (value or "").strip().casefold()


def _value(x: object) -> str:
    return str(getattr(x, "value", x))


def find_allergy_conflicts(
    medication_name: str,
    medication_code: MedicationCode | None,
    cave_entries: Iterable,
) -> list[AllergyWarning]:
    """Return a warning for every active CAVE entry that matches the medication.

    ``cave_entries`` are CAVE response objects (``id``, ``substance``, ``status``,
    ``criticality``); only entries whose status is ``active`` are considered.
    """
    display = medication_code.display if medication_code else None
    names = {n for n in (_norm(medication_name), _norm(display)) if n}
    warnings: list[AllergyWarning] = []
    for entry in cave_entries:
        if _norm(_value(entry.status)) != "active":
            continue
        substance = _norm(entry.substance)
        if substance and any(substance in n or n in substance for n in names):
            warnings.append(
                AllergyWarning(
                    cave_entry_id=entry.id,
                    substance=entry.substance,
                    criticality=_value(entry.criticality),
                    matched_on="name",
                )
            )
    return warnings


def blocking(warnings: Iterable[AllergyWarning]) -> list[AllergyWarning]:
    """Warnings that stop an order until the prescriber acknowledges them."""
    return [w for w in warnings if w.criticality == "high"]
