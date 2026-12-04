# ADR-0012: Medication orders as openEHR compositions

- Status: Accepted (integration unverified, see Consequences)
- Context: [PRD-0013](../prd/0013-medications.md)

## Decision

- One composition per medication order, template `Open CIS - Medication List.v1`.
- Stopping an order commits a **new version** of the composition (status `stopped`, reason, timestamp) rather than deleting it; the history stays in EHRBase's version log. `completed` is derived from the end date and never stored.
- Drug selection is a coded lookup (ATC via the FHIR terminology server) with a free-text fallback; the picked code is stored as DV_CODED_TEXT, free text as DV_TEXT.
- ADMIN, CLINICIAN and NURSE may create and stop orders.
- Allergy check: active CAVE entries are matched against the drug name (and the selected code's display). CAVE substances carry no codes, so the match is **name-based only** and can miss synonyms/brand names. A high-criticality hit answers `409 allergy_conflict` until the request is re-sent with `acknowledge_allergy_warning`; the acknowledgement is written to the audit log. Lower criticality only warns.
- The encounter link is optional and stored as a reference string.

## Consequences

- oehrpy parses and validates OPTs and generates builders; it does **not** author them. The OPT for `Open CIS - Medication List.v1` must be supplied (e.g. built in Archetype Designer), validated with `oehrpy-validate-opt`, and uploaded to EHRBase. This corrects the PRD's "generate with oehrpy" premise.
- The FLAT paths in `api/src/medications/flat.py` (`_KEYS`) are an intended layout and were **not** checked against EHRBase's web template. They must be reconciled with the real template; all path knowledge is in that one dict.
- The template is deliberately not in `REQUIRED_TEMPLATES` until the OPT exists, so startup does not fail.
- The drug ValueSet URL (`DRUG_VALUE_SET_URL`) is unconfirmed on the configured terminology server; lookup degrades to free text.
