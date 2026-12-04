# ADR-0012: Medication orders as openEHR compositions

- Status: Accepted (template and FLAT ids verified against EHRBase 2.33 on the public sandbox; end-to-end composition create/stop not yet exercised, see Consequences)
- Context: [PRD-0013](../prd/0013-medications.md)

## Decision

- One composition per medication order, template `Open CIS - Medication List.v1`.
- Stopping an order commits a **new version** of the composition (status `stopped`, reason, timestamp) rather than deleting it; the history stays in EHRBase's version log. `completed` is derived from the end date and never stored.
- Drug selection is a coded lookup (ATC via the FHIR terminology server) with a free-text fallback; the picked code is stored as DV_CODED_TEXT, free text as DV_TEXT.
- ADMIN, CLINICIAN and NURSE may create and stop orders.
- Allergy check: active CAVE entries are matched against the drug name (and the selected code's display). CAVE substances carry no codes, so the match is **name-based only** and can miss synonyms/brand names. A high-criticality hit answers `409 allergy_conflict` until the request is re-sent with `acknowledge_allergy_warning`; the acknowledgement is written to the audit log. Lower criticality only warns.
- The encounter link is optional and stored as a reference string.

## Consequences

- oehrpy parses and validates OPTs and generates builders; it does **not** author them. The OPT is therefore assembled from CKM archetypes by `scripts/build_medication_opt.py` (COMPOSITION.medication_list.v1 → INSTRUCTION.medication_order.v3 → CLUSTER.therapeutic_direction.v1 → CLUSTER.dosage.v2 → CLUSTER.timing_daily.v1) into `api/templates/Open CIS - Medication List.v1.opt`. Template-level changes: the medication item also accepts DV_CODED_TEXT, the dose is a single quantity (no range), and every archetype node the app does not use is pruned (medication safety, dispense directions, body site, ...), which keeps the OPT at ~850 lines instead of ~5000 and its FLAT surface reviewable. To expose more of the order, extend `KEEP` in the script. Re-run the script to regenerate; replace it with an Archetype Designer export if the template is later maintained there.
- Fields the archetype has no slot for are mapped pragmatically: **status** is not stored (an order is stopped when it has a stop criterion = the reason); the stop time **replaces** the planned stop date/time; the **encounter link** is an `order_identifier` of type `encounter`. `ACTIVITY.timing` (mandatory) is written as `R1`.
- **Verified against EHRBase 2.33 (public sandbox, 2026-12-04):** the OPT uploads (201) and the web template and FLAT example EHRBase generates for it match `_KEYS` after three corrections found that way: `Timing - daily` becomes `timing_-_daily`; `ACTIVITY.action_archetype_id` is mandatory; the medication item is exposed as one coded node, so free text is `|other` and a picked drug `|code`/`|value`/`|terminology`. `timing` is a bare DV_PARSABLE path with `|formalism`. A unit test keeps `_KEYS` and the OPT in sync. Creating and stopping an actual composition has not been exercised against EHRBase. The template is registered at API startup via `REQUIRED_TEMPLATES` like the other templates, so no manual upload step is needed on a fresh deployment; a failed sync only logs a warning at startup, and ordering then fails at EHRBase until it succeeds.
- **Term definitions must use the standard OPT form**, one `<term_definitions code="at0000">` per code. CKM's archetype XML nests them as `<term_definitions language="en"><items code=...>`; EHRBase 2.33 answers an upload of that form with an opaque HTTP 500. The generator converts. `Open CIS - Adverse Reaction List.v1.opt` used the nested form and was rejected the same way on 2.33; it has been converted with `scripts/convert_opt_term_definitions.py`, and a unit test keeps every template in `api/templates/` in the standard form.
- `oehrpy-validate-opt` only understands the nested form, so it reports `MISSING_TERM_DEF` on the standard form (as it does for `IDCR - Vital Signs Encounter.v1.opt`); the medication template is validated in CI as advisory only. Its FLAT collision check is also exponential in nesting depth (it hung on the unpruned template).
- The drug ValueSet URL (`DRUG_VALUE_SET_URL`) is unconfirmed on the configured terminology server; lookup degrades to free text.
