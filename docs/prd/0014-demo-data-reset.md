# PRD: Daily Demo Data Reset

## Overview

The public Railway demo is reset to a standard demo dataset every 24 hours, so every visitor starts
from a clean, presentable state. Design rationale: [ADR-0012](../adr/0012-daily-demo-data-reset.md).

## Motivation

Visitors add test patients, junk names and unrealistic data (e.g. birth dates in 2026). Within days the
demo no longer shows what Open CIS can do. We need a repeatable return to a known state.

## Requirements

### 1. Scheduled reset
- Runs daily at 03:00 UTC as a Railway cron service.
- Can be triggered manually (Railway "Run now", or `railway run python -m src.demo.reset`).

### 2. Complete wipe
- All EHRs and compositions in EHRBase (including EHRs unknown to the app DB). Templates are kept.
- Patients, encounters and audit log in the app DB. Users and Dex state are kept.

### 3. Standard demo seed
Created through the service layer; timestamps relative to the reset time.

| MRN | Patient | Highlights |
|-----|---------|-----------|
| MRN-0001 | James Con | 4 vitals (BP trending down), in-progress ambulatory encounter, NKA declared |
| MRN-0002 | John Rambo | 2 vitals, planned home visit, finished ED visit, CAVE: penicillin (high) |
| MRN-0003 | Fritz Kobler | 5 vitals, in-progress inpatient stay, CAVE: latex, peanuts |
| MRN-2323 | Michael Jordan | planned surgery, CAVE: ibuprofen intolerance |
| MRN-0004 | Hans Muster | 4 CH VACD vaccination records, NKA declared |
| MRN-0005 | Maria Rossi | in-progress ED encounter, cancelled virtual visit, CAVE: shellfish |

All demo data is fictional. Definition: `api/src/demo/seed_data.py`.

### 4. Safety
- Refuses to run unless `DEMO_RESET_ENABLED=true` (set only on the cron service).
- Aborts before deleting anything if the EHRBase Admin API is unavailable.
- Exit code 0 on success, 2 if refused, non-zero on any other failure.

### 5. Visibility (follow-up, not in this change)
- UI banner: "Demo data resets daily at 03:00 UTC" when `VITE_APP_MODE=demo`.

## Deployment (Railway)

1. **EHRBase service**: add `ADMINAPI_ACTIVE=true`. Keep it private (no public domain).
2. **New service** `demo-reset` from this repo: Settings > Config as code path = `/api/railway.reset.toml`.
3. Variables on `demo-reset`: `DATABASE_URL`, `EHRBASE_URL` (same values as the API service),
   `EHRBASE_USER`/`EHRBASE_PASSWORD` if EHRBase auth is enabled, `DEMO_RESET_ENABLED=true`.
4. Run it once manually and verify, then let the cron take over.

## Out of Scope
- Resetting production or per-visitor sandboxes.
- Restoring Dex-registered users (they persist).

## Acceptance Criteria
- After a run, `/patients` shows exactly the six demo patients, each with the data above and valid EHR IDs.
- Data added before the run is gone from both EHRBase and the app DB.
- Running twice in a row yields the same result (idempotent).
- A run with `DEMO_RESET_ENABLED` unset deletes nothing.
