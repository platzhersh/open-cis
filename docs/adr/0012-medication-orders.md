# ADR-0012: Medication orders as openEHR compositions

- Status: Accepted (template drafted, EHRBase integration unverified, see Consequences)
- Context: [PRD-0013](../prd/0013-medications.md)

## Decision

- One composition per medication order, template `Open CIS - Medication List.v1`.
- Stopping an order commits a **new version** of the composition (status `stopped`, reason, timestamp) rather than deleting it; the history stays in EHRBase's version log. `completed` is derived from the end date and never stored.
- Drug selection is a coded lookup (ATC via the FHIR terminology server) with a free-text fallback; the picked code is stored as DV_CODED_TEXT, free text as DV_TEXT.
- ADMIN, CLINICIAN and NURSE may create and stop orders.
- Allergy check: active CAVE entries are matched against the drug name (and the selected code's display). CAVE substances carry no codes, so the match is **name-based only** and can miss synonyms/brand names. A high-criticality hit answers `409 allergy_conflict` until the request is re-sent with `acknowledge_allergy_warning`; the acknowledgement is written to the audit log. Lower criticality only warns.
- The encounter link is optional and stored as a reference string.

## Consequences

- oehrpy parses and validates OPTs and generates builders; it does **not** author them. The OPT is therefore assembled from CKM archetypes by `scripts/build_medication_opt.py` (COMPOSITION.medication_list.v1 → INSTRUCTION.medication_order.v3 → CLUSTER.therapeutic_direction.v1 → CLUSTER.dosage.v2 → CLUSTER.timing_daily.v1) into `api/templates/Open CIS - Medication List.v1.opt`. Template-level change: the medication item also accepts DV_CODED_TEXT. Re-run the script to regenerate; replace it with an Archetype Designer export if the template is later maintained there.
- Fields the archetype has no slot for are mapped pragmatically: **status** is not stored (an order is stopped when it has a stop criterion = the reason); the stop time **replaces** the planned stop date/time; the **encounter link** is an `order_identifier` of type `encounter`. `ACTIVITY.timing` (mandatory) is written as `R1`.
- The OPT and the FLAT ids in `api/src/medications/flat.py` (`_KEYS`) are **not verified against EHRBase**. A unit test checks that every `_KEYS` path exists in the OPT under EHRBase's naming rule, which catches drift but is not proof; the authority is EHRBase's web template after upload. Until then the template is deliberately **not** in `REQUIRED_TEMPLATES`, so a rejected upload cannot break startup.
- `oehrpy-validate-opt` reports `INVALID_RM_TYPE` for CKM's `STRING`/`INTEGER`/`BOOLEAN`/`DV_INTERVAL<...>` nodes. The OPT already in use (`IDCR - Vital Signs Encounter.v1.opt`) gets the same errors, so they are validator false positives, not defects of this template. Its FLAT collision check is also exponential on deep templates and hangs on this one (it had to be skipped).
- The drug ValueSet URL (`DRUG_VALUE_SET_URL`) is unconfirmed on the configured terminology server; lookup degrades to free text.
