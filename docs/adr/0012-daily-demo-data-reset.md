# 12. Daily Demo Data Reset via Service-Layer Re-seed

Date: 2026-12-04

## Status

Accepted

## Context

The Railway staging deployment is used as a public demo. Visitors add and change data, so the demo
drifts away from a known, presentable state. We want to reset it to a standard seed every 24 hours
(see [PRD-0014](../prd/0014-demo-data-reset.md)).

Clinical data lives in **two** stores:

- **App DB** (Prisma/PostgreSQL): patient registry, encounters, audit log, users. Dex (OIDC) also
  stores its state in this database.
- **EHRBase DB**: EHRs and compositions (vitals, CAVE, vaccinations) and the registered templates.

The existing `scripts/seed_staging.py` only inserts registry rows with a random placeholder `ehrId`,
so it creates patients without any EHR in EHRBase and cannot reset anything.

## Options Considered

1. **Golden snapshot**: `pg_dump` of both databases, `pg_restore --clean` nightly, restart EHRBase
   and the API. Little code, but restoring under a running EHRBase risks stale caches, the snapshot
   goes stale with every migration or template change, and the snapshot must be stored somewhere.
2. **Wipe and re-seed through the HTTP API.** Requires an OIDC token for a non-interactive client
   (Dex has none configured) and an HTTP hop for every record.
3. **Wipe and re-seed through the service layer, in-process** (chosen).

## Decision

A dedicated one-shot Python module `api/src/demo/reset.py`, run as a **Railway cron service** built
from the existing API image (`api/railway.reset.toml`, `python -m src.demo.reset`, daily at 03:00 UTC).

1. **Guard**: refuses to run unless `DEMO_RESET_ENABLED=true`. The variable is only set on the cron
   service, so the API service (and any production environment) can never trigger it.
2. **Pre-flight**: checks the EHRBase Admin API is reachable *before* deleting anything.
3. **Wipe EHRBase**: lists all EHR IDs via AQL (`SELECT e/ehr_id/value FROM EHR e`), unions them with
   the registry's `ehrId`s, and physically deletes each via `DELETE /rest/admin/ehr/{id}`. EHRBase
   has no "delete all EHRs" endpoint. Templates are kept. Requires `ADMINAPI_ACTIVE=true` on EHRBase.
4. **Wipe app DB**: delete `AuditLog`, `Encounter`, `PatientRegistry` only. `User`, Dex tables and
   `_prisma_migrations` are untouched so logins and schema state survive.
5. **Re-seed** from `api/src/demo/seed_data.py` by calling the same service objects the routers use
   (`patient_service`, `observation_service`, `encounter_service`, `cave_service`,
   `vaccination_service`). This skips OIDC but exercises the real validation and FLAT-composition code,
   so the seed breaks loudly when the code changes, instead of silently drifting. Timestamps are
   offsets from "now".
6. Non-zero exit on failure so Railway shows the run as failed.

## Consequences

- Positive: Reset covers both stores consistently; seed doubles as a nightly smoke test of the
  EHRBase integration; no snapshot to maintain; no auth plumbing.
- Negative: ~6 patients take tens of seconds, during which the demo shows partial data. A failure
  after the wipe leaves the demo empty until the next run (re-run manually with `railway run` or the
  service's "Run now").
- Operational: EHRBase's Admin API grants destructive access. With `SECURITY_AUTHTYPE=NONE` it is
  unauthenticated, so EHRBase must stay on Railway's private network (no public domain).
- The cron service does not run migrations; the API service owns those.
- Sessions of users mid-edit when the reset runs will see "not found" errors; the UI announces the
  reset time.
