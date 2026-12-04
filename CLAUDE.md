# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Open CIS is a minimal Clinical Information System built on openEHR/EHRBase for learning and experimentation. See [CONTEXT.md](./CONTEXT.md) for detailed architecture, tech stack, and domain concepts.

## Development Commands

### Initial Setup
```bash
# Run automated setup script (recommended)
./scripts/setup.sh

# Or manually:
docker compose up -d                    # Start infrastructure

# Python 3.11+ required - install via pyenv if needed:
# brew install pyenv
# pyenv install 3.11
# pyenv local 3.11

cd api && python3.11 -m venv .venv      # Or 'python -m venv .venv' if python3.11 is default
source .venv/bin/activate               # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
prisma generate
prisma migrate dev --name init
cd ../web && pnpm install
```

### Running Development Servers
```bash
# Terminal 1 - API (must activate venv first)
cd api && source .venv/bin/activate && uvicorn src.main:app --reload --port 8000

# Terminal 2 - Frontend
cd web && pnpm dev
```

### Testing
```bash
# Python API tests
cd api && pytest

# Frontend tests
cd web && pnpm test              # Run once
cd web && pnpm test:watch        # Watch mode
```

### Code Quality
```bash
# Python linting and type checking
cd api && ruff check .           # Lint
cd api && mypy src/              # Type check

# Frontend linting and type checking
cd web && pnpm lint              # ESLint
cd web && pnpm typecheck         # TypeScript check
```

### Database Operations
```bash
# After Prisma schema changes
cd api && prisma generate && prisma migrate dev

# Browse database
cd api && prisma studio

# Create migration without applying
cd api && prisma migrate dev --create-only --name migration_name
```

### Synthetic Data Seeding

#### Local Development Seeding
```bash
# Seed basic patient demographics (original script)
python scripts/seed.py

# Seed staging data with synthetic vitals (uses Prisma directly, no API required)
python scripts/seed_staging.py

# Or with environment variable (mimics Railway staging)
RAILWAY_ENVIRONMENT=staging python scripts/seed_staging.py
```

#### Railway Staging Deployment
Synthetic data is **automatically seeded** on Railway staging deployments when `RAILWAY_ENVIRONMENT=staging` is set.

**Configuration:**
1. In Railway staging project, set environment variable:
   ```
   RAILWAY_ENVIRONMENT=staging
   ```

2. On deployment, the Dockerfile automatically:
   - Runs `prisma migrate deploy`
   - **Seeds synthetic data** (if patient count < 3)
   - Starts the API

**Seed Script Behavior:**
- **Environment-aware**: Only runs when `RAILWAY_ENVIRONMENT=staging`
- **Idempotent**: Safe to run multiple times (checks patient count threshold)
- **Fast**: Completes in <10 seconds
- **Generates**:
  - 15 synthetic patients with realistic demographics (Faker)
  - 2-5 vital signs readings per patient
  - Clinically plausible values (BP: 90-140/60-90 mmHg, Pulse: 60-100 bpm)
  - Timestamps spread over past 1-4 weeks
  - MRN prefix: `STAGING-` to distinguish from production data

**Manual Trigger:**
```bash
# SSH into Railway container (if needed)
railway run python /scripts/seed_staging.py
```

See [ADR-0005](./docs/adr/0005-synthetic-data-generation.md) for implementation details and decision rationale.

#### Demo Reset (Railway)
A cron service resets the demo daily to the dataset in `api/src/demo/seed_data.py` (wipes EHRBase via
the Admin API and the app DB, then re-seeds through the service layer). See
[PRD-0014](./docs/prd/0014-demo-data-reset.md) and [ADR-0012](./docs/adr/0012-daily-demo-data-reset.md).
```bash
# Locally (needs ADMINAPI_ACTIVE=true on EHRBase, set in docker-compose.yml)
cd api && DEMO_RESET_ENABLED=true python -m src.demo.reset
```

### Docker & Infrastructure
```bash
# Check EHRBase status (wait 30-60s after docker compose up)
curl http://localhost:8080/ehrbase/rest/status

# View logs
docker compose logs -f ehrbase
docker compose logs -f ehrbase-db
docker compose logs -f app-db

# Rebuild specific service
docker compose up -d --build ehrbase
```

### EHRBase Operations
```bash
# List templates
curl http://localhost:8080/ehrbase/rest/definition/template/adl1.4

# Create EHR manually
curl -X POST http://localhost:8080/ehrbase/rest/ehr \
  -H "Content-Type: application/json" \
  -H "Prefer: return=representation"
```

## Versioning & Releases

This project uses **Semantic Versioning** with a single version for the monorepo (API + web). Releases are automated via GitHub Actions on every push to `main`.

### Commit Messages & PR Titles
All commits must follow [Conventional Commits](https://www.conventionalcommits.org/):
```
feat(web): add patient timeline view    # → minor bump
fix(api): correct AQL query             # → patch bump
feat!: redesign API response format     # → major bump (breaking)
```

Types: `feat`, `fix`, `docs`, `ci`, `refactor`, `test`, `chore`, `perf`, `style`
Scopes (optional): `api`, `web`, `ehrbase`, `db`, `infra`

**PR titles must also follow this format.** When PRs are squash-merged, the PR title becomes the merge commit message on `main`, which is what drives the changelog and version bump. Examples:
```
feat(web): add patient timeline view
fix(api): handle missing EHR gracefully
docs: add deployment guide
```

### How Releases Work
1. Merge a PR (or push) to `main` — the PR title (squash-merge commit) determines the version bump
2. GitHub Actions automatically: bumps version → generates changelog → tags → creates GitHub Release
3. Non-releasable commits (`docs`, `ci`, `chore`) skip the release

### Version Locations
- `web/package.json` — frontend version (injected at build time via `__APP_VERSION__`)
- `api/pyproject.toml` — API version (read via `importlib.metadata`)
- `api/src/main.py` — FastAPI `app.version` (also bumped by CI)
- `GET /api/version` — runtime version endpoint

### Changelog
`CHANGELOG.md` is auto-generated by [git-cliff](https://git-cliff.org/) from conventional commits. Do not edit manually.

## Code Organization

### Service Layer Pattern (Python API)
Each domain module (e.g., `api/src/patients/`) follows this structure:
- `router.py`: FastAPI route definitions and HTTP handling
- `service.py`: Business logic layer (orchestrates repository and EHRBase calls)
- `repository.py`: Prisma database operations (when app DB is used)
- `schemas.py`: Pydantic models for request/response validation

### EHRBase Integration (`api/src/ehrbase/`)
- `client.py`: Core EHRBase REST API client (singleton: `ehrbase_client`)
- `compositions.py`: Helpers for creating/parsing compositions
- `templates.py`: Template management utilities
- `queries.py`: AQL query builders and executors

### Frontend Structure (`web/src/`)
- `pages/`: Vue components for routes
- `stores/`: Pinia state management
- `composables/`: Reusable composition functions
- `types/`: TypeScript type definitions
- `lib/`: UI component library (shadcn-vue)

## Important Notes

### EHRBase Startup Delay
EHRBase takes 30-60 seconds to become available after `docker compose up`. Always check `/ehrbase/rest/status` before running the API.

### Port Configuration
- Frontend dev server: `http://localhost:5173`
- Backend API: `http://localhost:8000`
- EHRBase REST API: `http://localhost:8080/ehrbase/rest`
- App PostgreSQL: `localhost:5454`
- EHRBase PostgreSQL: `localhost:5433`

### Environment Variables
Copy `.env.example` to `.env` (locally) and configure:
- `DATABASE_URL`: Prisma connection to app database
- `EHRBASE_URL`: EHRBase REST API endpoint
- `CORS_ORIGINS`: JSON array of allowed origins
- `VITE_API_URL`: Frontend API base URL

### Coding Standards
- **Python**: Type hints required everywhere (enforced by mypy config), all functions must be `async`
- **TypeScript**: Strict mode enabled, no implicit any
- **HTTP**: Use `httpx.AsyncClient` for async requests (never `requests`)
- **Database**: Prisma client is async-only (`interface = "asyncio"`)

### Light / Dark Mode Support
The frontend supports both light and dark themes via Tailwind CSS `dark:` variants. All UI implementations must work correctly in both modes:
- Use semantic color tokens (`text-foreground`, `bg-background`, `text-muted-foreground`, etc.) from shadcn-vue where possible
- When using hardcoded Tailwind color classes (e.g., `bg-red-50`, `text-gray-700`), always include corresponding `dark:` variants (e.g., `dark:bg-red-950`, `dark:text-gray-300`)
- Test components visually in both light and dark mode before considering them complete

### EHRBase FLAT Format Rules
When building FLAT compositions for EHRBase (v2), suffixes depend on the RM data type:
- **DV_TEXT**: bare path, no suffix — `path/to/substance`: `"Peanuts"`
- **DV_DATE_TIME**: bare path, no suffix — `path/to/onset`: `"2024-01-01T00:00:00Z"`
- **DV_CODED_TEXT**: use `|code`, `|value`, `|terminology` — `path/to/status|code`: `"at0127"`
- **DV_QUANTITY**: use `|magnitude`, `|unit`
- **DV_BOOLEAN**: bare path
- Do **NOT** use `|value` for DV_TEXT or DV_DATE_TIME — EHRBase will reject with "Could not consume Parts"
- Reference working example: `VitalSignsBuilder` from oehrpy SDK

### Railway Deployment
Each service has a `railway.toml` for deployment configuration. See individual service directories for details.
