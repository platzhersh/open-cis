# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
## [0.14.1] - 2026-12-04

### Bug Fixes

- **api**: Convert CAVE template to standard OPT term definitions (#154) ([#154](https://github.com/platzhersh/open-cis/pull/154)) by @platzhersh
## [0.14.0] - 2026-12-04

### Documentation

- Add PRD-0013 for medications (#150) ([#150](https://github.com/platzhersh/open-cis/pull/150)) by @platzhersh

### Features

- **api,web**: Medications (#153) ([#153](https://github.com/platzhersh/open-cis/pull/153)) by @platzhersh
## [0.13.0] - 2026-12-04

### Bug Fixes

- **web**: Stop header wrapping at narrow widths (#152) ([#152](https://github.com/platzhersh/open-cis/pull/152)) by @platzhersh

### Features

- **web**: Add author and article series footer (#151) ([#151](https://github.com/platzhersh/open-cis/pull/151)) by @platzhersh
## [0.12.0] - 2026-12-04

### Features

- **web**: Split patient page into sections (#148) ([#148](https://github.com/platzhersh/open-cis/pull/148)) by @platzhersh
## [0.11.0] - 2026-12-04

### Features

- **web**: Dashboard icons, find-patient tile and open-patients shortcuts (#149) ([#149](https://github.com/platzhersh/open-cis/pull/149)) by @platzhersh
## [0.10.0] - 2026-12-04

### Features

- **web**: Patient search and multi-patient context tabs (#147) ([#147](https://github.com/platzhersh/open-cis/pull/147)) by @platzhersh

### Refactoring

- **web**: Remove unreachable 'Ongoing' branch from calculateDuration (#144) ([#144](https://github.com/platzhersh/open-cis/pull/144)) by @platzhersh
## [0.9.1] - 2026-12-04

### Bug Fixes

- **api**: Include ORDER BY column in vaccinations AQL SELECT (#145) ([#145](https://github.com/platzhersh/open-cis/pull/145)) by @platzhersh

### Build

- **deps**: Bump actions/checkout from 6 to 7 (#114) ([#114](https://github.com/platzhersh/open-cis/pull/114)) by @dependabot[bot]
## [0.9.0] - 2026-12-04

### Features

- **web**: Vaccination list, import and export UI (OEH-93) (#142) ([#142](https://github.com/platzhersh/open-cis/pull/142)) by @platzhersh
## [0.8.0] - 2026-12-04

### Features

- **api**: CH VACD vaccination import/export (OEH-93) (#119) ([#119](https://github.com/platzhersh/open-cis/pull/119)) by @platzhersh
## [0.7.10] - 2026-12-04

### Bug Fixes

- **web**: Show partial OIDC and terminology status as yellow on mobile (#139) ([#139](https://github.com/platzhersh/open-cis/pull/139)) by @platzhersh

### CI/CD

- Auto-merge minor and patch Dependabot updates (#138) ([#138](https://github.com/platzhersh/open-cis/pull/138)) by @platzhersh

### Miscellaneous

- **deps**: Bump softprops/action-gh-release from 2.6.1 to 3.0.5 (#141) ([#141](https://github.com/platzhersh/open-cis/pull/141)) by @dependabot[bot]
- **deps**: Bump actions/setup-python from 5 to 7 (#140) ([#140](https://github.com/platzhersh/open-cis/pull/140)) by @dependabot[bot]

### Testing

- **web**: Add tests for the router guard, App shell, OIDC helpers and vitals chart (#136) ([#136](https://github.com/platzhersh/open-cis/pull/136)) by @platzhersh
- **web**: Address review feedback on the page tests (#137) ([#137](https://github.com/platzhersh/open-cis/pull/137)) by @platzhersh

### Build

- **deps-dev**: Bump vitest from 4.0.15 to 4.1.11 in /web (#124) ([#124](https://github.com/platzhersh/open-cis/pull/124)) by @dependabot[bot]
## [0.7.9] - 2026-12-04

### Bug Fixes

- **web**: Return to the patient after deleting an encounter (#135) ([#135](https://github.com/platzhersh/open-cis/pull/135)) by @platzhersh
## [0.7.8] - 2026-12-04

### Bug Fixes

- **web**: Keep detail pages usable when a save fails and allow editing pre-1900 patients (#133) ([#133](https://github.com/platzhersh/open-cis/pull/133)) by @platzhersh

### Testing

- **web**: Add tests for VitalSignsPanel and the pages (#132) ([#132](https://github.com/platzhersh/open-cis/pull/132)) by @platzhersh
## [0.7.7] - 2026-12-04

### Bug Fixes

- **web**: Fix error handling and state bugs in dialogs and panels (#131) ([#131](https://github.com/platzhersh/open-cis/pull/131)) by @platzhersh

### Miscellaneous

- Remove dead code, fix duplicate ADR number, enforce template validation (#126) ([#126](https://github.com/platzhersh/open-cis/pull/126)) by @platzhersh

### Testing

- **web**: Add frontend unit tests and drop --passWithNoTests (#128) ([#128](https://github.com/platzhersh/open-cis/pull/128)) by @platzhersh
- **web**: Add tests for the remaining dialog components (#129) ([#129](https://github.com/platzhersh/open-cis/pull/129)) by @platzhersh

### Build

- **deps-dev**: Bump happy-dom from 20.8.9 to 21.0.4 in /web (#122) ([#122](https://github.com/platzhersh/open-cis/pull/122)) by @dependabot[bot]
## [0.7.6] - 2026-12-04

### Bug Fixes

- **web**: Repair broken pnpm lockfile (#127) ([#127](https://github.com/platzhersh/open-cis/pull/127)) by @platzhersh

### Documentation

- Add OIDC provider health monitoring to system info (#111) ([#111](https://github.com/platzhersh/open-cis/pull/111)) by @platzhersh
- Align README header with oehrpy style (#117) ([#117](https://github.com/platzhersh/open-cis/pull/117)) by @platzhersh
- Add star history chart to README (#118) ([#118](https://github.com/platzhersh/open-cis/pull/118)) by @platzhersh
- Add arc42 architecture documentation (#121) ([#121](https://github.com/platzhersh/open-cis/pull/121)) by @platzhersh

### Miscellaneous

- **api**: Bump oehrpy to 0.18.0 (#125) ([#125](https://github.com/platzhersh/open-cis/pull/125)) by @platzhersh

### Build

- **deps-dev**: Bump happy-dom from 20.0.11 to 20.8.9 in /web (#75) ([#75](https://github.com/platzhersh/open-cis/pull/75)) by @dependabot[bot]
- **deps-dev**: Bump postcss from 8.5.6 to 8.5.23 in /web (#120) ([#120](https://github.com/platzhersh/open-cis/pull/120)) by @dependabot[bot]
- **deps-dev**: Bump vite from 6.4.2 to 6.4.5 in /web (#123) ([#123](https://github.com/platzhersh/open-cis/pull/123)) by @dependabot[bot]
- **deps-dev**: Bump @eslint/js from 9.39.2 to 9.39.5 in /web (#109) ([#109](https://github.com/platzhersh/open-cis/pull/109)) by @dependabot[bot]
- **deps**: Bump actions/upload-pages-artifact from 4 to 5 (#108) ([#108](https://github.com/platzhersh/open-cis/pull/108)) by @dependabot[bot]
- **deps-dev**: Bump vue-tsc from 2.2.12 to 3.2.6 in /web (#72) ([#72](https://github.com/platzhersh/open-cis/pull/72)) by @dependabot[bot]
- **deps**: Bump serve from 14.2.5 to 14.2.6 in /web (#71) ([#71](https://github.com/platzhersh/open-cis/pull/71)) by @dependabot[bot]
## [0.7.5] - 2026-04-17

### Bug Fixes

- Disable at_hash verification in JWT token validation (#104) ([#104](https://github.com/platzhersh/open-cis/pull/104)) by @platzhersh
## [0.7.4] - 2026-04-17

### Bug Fixes

- Add OIDC server-to-server URL overrides and improve auth logging (#103) ([#103](https://github.com/platzhersh/open-cis/pull/103)) by @platzhersh
## [0.7.3] - 2026-04-17

### Bug Fixes

- Replace Dex's DEX_EXPAND_ENV with custom entrypoint for Railway (#102) ([#102](https://github.com/platzhersh/open-cis/pull/102)) by @platzhersh
## [0.7.2] - 2026-04-17

### Bug Fixes

- CORS issues by proxying OIDC token exchange through API (#101) ([#101](https://github.com/platzhersh/open-cis/pull/101)) by @platzhersh
## [0.7.1] - 2026-04-17

### Bug Fixes

- Configure Vite build-time environment variables in Docker (#100) ([#100](https://github.com/platzhersh/open-cis/pull/100)) by @platzhersh
## [0.7.0] - 2026-04-17

### Features

- Add OIDC authentication with Dex and role-based access control (#84) ([#84](https://github.com/platzhersh/open-cis/pull/84)) by @platzhersh
## [0.6.1] - 2026-04-17

### Bug Fixes

- Downgrade Tailwind CSS from v4 to v3 (#99) ([#99](https://github.com/platzhersh/open-cis/pull/99)) by @platzhersh

### Miscellaneous

- Add oehrpy SDK version to system info (#90) ([#90](https://github.com/platzhersh/open-cis/pull/90)) by @platzhersh

### Build

- **deps-dev**: Bump tailwindcss from 3.4.19 to 4.2.2 in /web (#98) ([#98](https://github.com/platzhersh/open-cis/pull/98)) by @dependabot[bot]
## [0.6.0] - 2026-04-10

### Features

- **api**: Compare templates before uploading to avoid 409/500 errors (#89) ([#89](https://github.com/platzhersh/open-cis/pull/89)) by @platzhersh
## [0.5.2] - 2026-04-10

### Bug Fixes

- Add EHRBase v2 JSON support with v1 XML fallback (#88) ([#88](https://github.com/platzhersh/open-cis/pull/88)) by @platzhersh
## [0.5.1] - 2026-04-10

### Bug Fixes

- Fix EHRBase status endpoint parsing from XML response (#87) ([#87](https://github.com/platzhersh/open-cis/pull/87)) by @platzhersh
## [0.5.0] - 2026-04-10

### Features

- Add FHIR terminology server integration (PRD-0012) (#86) ([#86](https://github.com/platzhersh/open-cis/pull/86)) by @platzhersh

### Build

- **deps**: Bump pnpm/action-setup from 4 to 5 (#63) ([#63](https://github.com/platzhersh/open-cis/pull/63)) by @dependabot[bot]
- **deps**: Bump actions/upload-pages-artifact from 3 to 4 (#64) ([#64](https://github.com/platzhersh/open-cis/pull/64)) by @dependabot[bot]
- **deps**: Bump actions/setup-node from 4 to 6 (#65) ([#65](https://github.com/platzhersh/open-cis/pull/65)) by @dependabot[bot]
- **deps**: Bump actions/checkout from 4 to 6 (#66) ([#66](https://github.com/platzhersh/open-cis/pull/66)) by @dependabot[bot]
- **deps**: Bump actions/deploy-pages from 4 to 5 (#67) ([#67](https://github.com/platzhersh/open-cis/pull/67)) by @dependabot[bot]
- **deps-dev**: Bump autoprefixer from 10.4.23 to 10.4.27 in /web (#68) ([#68](https://github.com/platzhersh/open-cis/pull/68)) by @dependabot[bot]
- **deps**: Bump vue from 3.5.26 to 3.5.31 in /web (#69) ([#69](https://github.com/platzhersh/open-cis/pull/69)) by @dependabot[bot]
- **deps-dev**: Bump vite from 5.4.21 to 6.4.2 in /web (#83) ([#83](https://github.com/platzhersh/open-cis/pull/83)) by @dependabot[bot]
## [0.4.0] - 2026-04-04

### Features

- Add ADR-0009 oehrpy Web Template integration for FLAT path sourcing (#82) ([#82](https://github.com/platzhersh/open-cis/pull/82)) by @platzhersh

### Miscellaneous

- **api**: Add ability to remove "No Known Allergies" declarations (#81) ([#81](https://github.com/platzhersh/open-cis/pull/81)) by @platzhersh
## [0.3.4] - 2026-03-29

### Bug Fixes

- **api**: Improve NKA declaration detection with dedicated AQL query (#80) ([#80](https://github.com/platzhersh/open-cis/pull/80)) by @platzhersh
## [0.3.3] - 2026-03-29

### Bug Fixes

- **api**: Resolve exclusion path dynamically from web template tree (#79) ([#79](https://github.com/platzhersh/open-cis/pull/79)) by @platzhersh
## [0.3.2] - 2026-03-29

### Bug Fixes

- **api**: Add language and encoding metadata to NKA flat composition (#78) ([#78](https://github.com/platzhersh/open-cis/pull/78)) by @platzhersh
## [0.3.1] - 2026-03-29

### Bug Fixes

- **api**: Dynamic FLAT path resolution from EHRBase web templates (#77) ([#77](https://github.com/platzhersh/open-cis/pull/77)) by @platzhersh

### Documentation

- Add PRD-0009 System Info View and update PRD index (#76) ([#76](https://github.com/platzhersh/open-cis/pull/76)) by @platzhersh
## [0.3.0] - 2026-03-29

### Features

- **web**: Improve loading indicators and mobile responsiveness (#74) ([#74](https://github.com/platzhersh/open-cis/pull/74)) by @platzhersh

### Miscellaneous

- **web**: Hide 'Open Source' text on mobile, show only GitHub icon (#73) ([#73](https://github.com/platzhersh/open-cis/pull/73)) by @platzhersh
## [0.2.2] - 2026-03-28

### Bug Fixes

- **ci**: Add dependabot.yml to restrict updates to direct dependencies (#62) ([#62](https://github.com/platzhersh/open-cis/pull/62)) by @platzhersh
## [0.2.1] - 2026-03-28

### Bug Fixes

- **api**: EHRBase v2 compatibility issues with adverse reactions and compositions (#61) ([#61](https://github.com/platzhersh/open-cis/pull/61)) by @platzhersh
## [0.2.0] - 2026-03-28

### Bug Fixes

- Update healthcheck path to /ehrbase/rest/status by @platzhersh
- Switch from pnpm to npm for global serve installation in Dockerfile. by @platzhersh
- Change Dockerfiles to not run as root (#21) ([#21](https://github.com/platzhersh/open-cis/pull/21)) by @platzhersh
- Update EHRBase URL configuration to remove /rest path (#29) ([#29](https://github.com/platzhersh/open-cis/pull/29)) by @platzhersh
- Refactor seed script to use PatientRegistry model only (#30) ([#30](https://github.com/platzhersh/open-cis/pull/30)) by @platzhersh
- Add localStorage and sessionStorage to ESLint globals (#36) ([#36](https://github.com/platzhersh/open-cis/pull/36)) by @platzhersh
- Add Open CIS Adverse Reaction List template (#42) ([#42](https://github.com/platzhersh/open-cis/pull/42)) by @platzhersh
- Adverse reaction openEHR mappings and archetype paths (#46) ([#46](https://github.com/platzhersh/open-cis/pull/46)) by @platzhersh
- Update adverse reaction field name from substance to causative_agent (#49) ([#49](https://github.com/platzhersh/open-cis/pull/49)) by @platzhersh
- Reformat Open CIS Adverse Reaction List template XML (#51) ([#51](https://github.com/platzhersh/open-cis/pull/51)) by @platzhersh
- Update composition category from persistent to event (#55) ([#55](https://github.com/platzhersh/open-cis/pull/55)) by @platzhersh
- **api**: Exclusion_global field path in NKA composition builder (#58) ([#58](https://github.com/platzhersh/open-cis/pull/58)) by @platzhersh
- **api**: Add web template endpoint and fix FLAT path indexing (#60) ([#60](https://github.com/platzhersh/open-cis/pull/60)) by @platzhersh

### CI/CD

- Add scripts directory to Railway watch patterns (#31) ([#31](https://github.com/platzhersh/open-cis/pull/31)) by @platzhersh
- Add watch patterns to ehrbase-db Railway build config (#32) ([#32](https://github.com/platzhersh/open-cis/pull/32)) by @platzhersh
- Update docs workflow to use GitHub Actions Pages deployment (#43) ([#43](https://github.com/platzhersh/open-cis/pull/43)) by @platzhersh
- Add OPT template validation script and tests (#50) ([#50](https://github.com/platzhersh/open-cis/pull/50)) by @platzhersh
- Add semantic versioning and automated release management (#59) ([#59](https://github.com/platzhersh/open-cis/pull/59)) by @platzhersh

### Documentation

- Update Python setup instructions for Python 3.11+, correct EHRBase PostgreSQL port, and add a health check section. by @platzhersh
- Add PRDs for an admin interface and patient CRUD operations, and update the PRD index. by @platzhersh
- Add ADR-0003 detailing the decision to use direct httpx integration for the openEHR API. by @platzhersh
- Add Railway referral link to README (#25) ([#25](https://github.com/platzhersh/open-cis/pull/25)) by @platzhersh
- Add openEHR API coverage gaps analysis document (#38) ([#38](https://github.com/platzhersh/open-cis/pull/38)) by @platzhersh
- Add GitHub Pages documentation site with MkDocs (#41) ([#41](https://github.com/platzhersh/open-cis/pull/41)) by @platzhersh
- Include brand kit in documentation site build (#44) ([#44](https://github.com/platzhersh/open-cis/pull/44)) by @platzhersh
- Add PRD-0008 for improved error handling across the stack (#52) ([#52](https://github.com/platzhersh/open-cis/pull/52)) by @platzhersh

### Features

- Initialize core database schema, update database port, and add development guidance for Claude. by @platzhersh
- Initialize database schema with User, AuditLog, and PatientRegistry tables, roles enum, and a migration lock. by @platzhersh
- Add Redoc and OpenAPI schema links to README and enhance patient Pydantic schemas with field descriptions. by @platzhersh
- Standardize patient birth date to ISO 8601 string format with validation and updated service layer conversions. by @platzhersh
- Configure uvicorn to use the $PORT environment variable with a default of 8000. by @platzhersh
- Add Dockerfile for web service and update Railway configuration to use it, replacing Nixpacks builder. by @platzhersh
- Configure and document staging environment for web and API. by @platzhersh
- Implement patient & encounter CRUD operations (#18) ([#18](https://github.com/platzhersh/open-cis/pull/18)) by @platzhersh
- Add GitHub link to header and adjust layout. by @platzhersh
- Add basic chart for vital signs observations (#19) ([#19](https://github.com/platzhersh/open-cis/pull/19)) by @platzhersh
- Establish architecture decision record process and enhance existing openEHR and FastAPI ADRs. by @platzhersh
- Add synthetic data for staging deployment (#24) ([#24](https://github.com/platzhersh/open-cis/pull/24)) by @platzhersh
- Integrate oehrpy SDK for type-safe EHRBase composition building (#27) ([#27](https://github.com/platzhersh/open-cis/pull/27)) by @platzhersh
- Add dark mode toggle to application header (#34) ([#34](https://github.com/platzhersh/open-cis/pull/34)) by @platzhersh
- Implement CAVE form for allergies and adverse reactions (#40) ([#40](https://github.com/platzhersh/open-cis/pull/40)) by @platzhersh
- Apply Open CIS brand kit to web application UI (#45) ([#45](https://github.com/platzhersh/open-cis/pull/45)) by @platzhersh
- Add global exception handler for unhandled errors (#54) ([#54](https://github.com/platzhersh/open-cis/pull/54)) by @platzhersh

### Miscellaneous

- Fix docker setup (#17) ([#17](https://github.com/platzhersh/open-cis/pull/17)) by @platzhersh
- Add bind-tools to Dockerfile and enhance wait-for-db script with DNS resolution checks and logging. by @platzhersh
- Remove custom database wait script and tools as base image now handles database readiness. by @platzhersh
- Migrate build and package management from npm to pnpm. by @platzhersh
- Simplify railway.toml watch patterns to cover the entire web directory. by @platzhersh
- Add templates directory to Dockerfile build context. by @platzhersh
- Upgrade lodash from 4.17.21 to 4.17.23 (#28) ([#28](https://github.com/platzhersh/open-cis/pull/28)) by @platzhersh

### Refactoring

- Update Dockerfile CMD to shell form for environment variable substitution and remove railway.toml startCommand. by @platzhersh
- Enhance EHRBase composition creation error handling by logging detailed HTTP errors and failed composition data. by @platzhersh

### Styling

- Reformat MRN description strings for better readability in patient schemas. by @platzhersh

### Build

- Switch wait script from ENTRYPOINT to CMD to preserve base image entrypoint. by @platzhersh
- Adjust Dockerfile copy paths to be relative to the repository root by @platzhersh

