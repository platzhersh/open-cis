# PRD-0013: Medications

**Version:** 0.1
**Date:** 2026-12-04
**Status:** Draft
**Owner:** Open CIS Project

---

## Executive Summary

Let clinicians record, review and stop a patient's medication orders inside the patient context, stored as openEHR compositions in EHRBase. Medications appear as a section ("app") of the patient workspace (see the section nav on the patient page) and are checked against the patient's CAVE entries so a prescriber is warned before ordering a substance the patient is allergic to.

This PRD only specifies the feature. Implementation starts once the open questions below are settled, in particular the template design, which cannot be validated without a running EHRBase.

---

## Problem Statement

**Current state**
- The patient page shows a disabled "Medications – Soon" section.
- `api/src/medications/` is a stub: `POST /api/medications` returns a placeholder without persisting (`composition_uid: null`), and `GET /api/medications/patient/{id}` runs an unverified AQL query (`MEDICATIONS_QUERY`, paths `at0070`/`at0009`) against a template that does not exist in `api/templates/`.
- The stub router has no authentication or role checks, unlike `cave` and `patients`.

**Personas**
1. **Clinician** – orders and stops medications, needs to see what a patient is currently taking and any allergy conflict.
2. **Nurse** – reads the active medication list (administration recording is out of scope for v1).
3. **Developer / learner** – wants a second worked example, beyond CAVE and vitals, of mapping a real archetype to FLAT compositions.

---

## Goals

- Record a medication order for a patient (drug, dose, frequency, route, instructions, start date).
- List a patient's medications, split into **Active** and **Past**.
- Stop (discontinue) an order with a reason, preserving history.
- Warn on allergy conflicts against the patient's active CAVE entries, at order time and in the list.
- Store everything as openEHR compositions; expose composition UID, template and archetype IDs like the vitals and CAVE panels do (openEHR transparency).

### Non-goals (v1)
- Drug–drug interaction checking and dose-range checking.
- Medication administration records (MAR) and nursing documentation.
- Prescriptions, e-prescribing or pharmacy workflow.
- A full drug catalogue. v1 uses free text with an optional coded value.

---

## Domain model

### openEHR archetypes

| Concept | Archetype |
|---|---|
| Order | `openEHR-EHR-INSTRUCTION.medication_order.v3` |
| Lifecycle (stop / change) | `openEHR-EHR-ACTION.medication.v1` (ISM transition: active → discontinued) |
| Composition | a new `Open CIS - Medication List.v1` template, root `COMPOSITION` |

One composition per order. Stopping an order does not edit history: it commits a new version of the composition (or an ACTION entry) so earlier versions stay retrievable.

### Medication order (API shape)

| Field | Type | Notes |
|---|---|---|
| `medication_name` | string, required | Free text, ≤ 200 chars |
| `medication_code` | `{terminology, code, display}` or null | Optional; ATC and SNOMED CT are already mapped in `api/src/terminology/systems.py` |
| `dose` | decimal, required | > 0 |
| `dose_unit` | string, required | e.g. `mg`, `ml`, `IU` (UCUM) |
| `frequency` | string, required | v1: free text or a fixed list (`once daily`, `twice daily`, `every 8 h`, `as needed`) |
| `route` | enum or null | `oral`, `iv`, `im`, `sc`, `topical`, `inhaled`, `other` |
| `instructions` | string or null | Patient/administrator directions |
| `start_date` | date, default today | |
| `end_date` | date or null | Planned end |
| `status` | enum | `active`, `stopped`, `completed` |
| `stop_reason` | string or null | Required when status becomes `stopped` |
| `encounter_id` | string or null | Optional link to the encounter it was ordered in |
| openEHR metadata | `composition_uid`, `template_id`, `archetype_ids` | Read-only |

`completed` is derived (end date passed), not user-set.

---

## API

All routes need an authenticated user; writes need role `ADMIN`, `CLINICIAN` or (for stopping only) `NURSE`, matching the CAVE module. Every write goes through `log_action`.

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/medications` | Create order. Returns the order plus an `allergy_warnings` list. Blocks on `high` criticality conflicts unless `acknowledge_allergy_warning: true`. |
| `GET` | `/api/medications/patient/{patient_id}` | List orders. Query: `status=active\|past\|all` (default `all`). |
| `POST` | `/api/medications/{composition_uid}/stop` | Body `{ reason }`. Moves the order to `stopped`. |

Errors follow PRD-0008 (`PatientNotFoundError` and friends). The placeholder behaviour in `MedicationService.create_medication_order` is removed.

### Allergy check

On create, match the order against `GET /api/cave/summary/{patient_id}` (active entries only):
1. Exact code match when both sides are coded.
2. Otherwise case-insensitive substring match of `medication_name` against the CAVE `substance` (and the reverse).

A match yields a warning carrying the CAVE entry and its criticality. It is advisory: the prescriber can proceed after acknowledging it, and the acknowledgement is audited. Name matching will have false negatives (brand vs. generic names); this is stated in the UI copy and is the reason for adopting a coded catalogue later.

---

## UI

Medications becomes the fifth section of the patient workspace (enabled in `PatientSectionNav`, `?tab=medications`). The CAVE banner stays visible above it, so allergies are always in view while prescribing.

- **Active** table: drug, dose + unit, frequency, route, start date, a warning chip when a CAVE conflict exists, and a *Stop* action.
- **Past** table (collapsed by default): stopped/completed orders with end date and stop reason.
- **New medication** dialog: fields above; shows the allergy warning inline and requires an acknowledgement checkbox for `high` criticality conflicts.
- **Stop** dialog: required reason.
- Empty state: "No medications recorded."
- Dashboard: no change in v1.
- Light and dark mode supported; semantic colour tokens as in the rest of the app.

---

## Implementation plan

1. **Template** – author `Open CIS - Medication List.v1.opt` from the CKM archetypes above, register it like the existing templates (ADR-0003, ADR-0011 change detection), record the design in an ADR.
2. **FLAT mapping** – `api/src/medications/flat.py`, following the vaccinations layout (one module holding all paths; suffix-based reading). Resolve paths dynamically per ADR-0008/0009 rather than hard-coding where possible.
3. **Service + router** – real persistence, AQL listing, stop, allergy check, auth and audit.
4. **Frontend** – types, Pinia store, `MedicationPanel`, order and stop dialogs, enable the section.
5. **Seed data** – a few plausible medications per staging patient in `scripts/seed_staging.py`.

### Testing
- API/service unit tests with `ehrbase_client` mocked (as the CAVE and vaccination tests do).
- Frontend component and store tests with `api` mocked.
- **Integration against a real EHRBase is required before merge**: upload the template, create, list and stop an order. This needs the Docker stack and cannot be done in a sandbox without it; it should be a documented manual check, ideally a CI job.

---

## Open questions

1. **Template ownership:** author the OPT by hand/with Archetype Designer, or generate it with oehrpy's template generator (PRD-0010 §5)? Either way it needs validating against EHRBase.
2. **One composition per order vs. one medication-list composition per patient** (as CAVE does)? Per-order is simpler to version and stop; per-list matches the template name above. This PRD assumes per-order.
3. **Coded catalogue:** is v1 free text only, or should an ATC/SNOMED lookup (via the existing terminology module) be in scope?
4. **Roles:** may nurses create orders, or only stop/read? Proposed: create = `ADMIN`/`CLINICIAN`, stop = also `NURSE`.
5. **Blocking vs. advisory** for high-criticality allergy conflicts (proposed: blocking until acknowledged).
6. **Encounter link:** required, optional, or omitted for v1?

---

## Related
- [PRD-0006: CAVE Form](./0006-cave-form.md) – allergy data used for conflict checks
- [PRD-0010: oehrpy Coverage Gaps](./0010-oehrpy-coverage-gaps.md) – medication order builder
- ADR-0003, ADR-0008, ADR-0009, ADR-0011 – template management and path resolution
