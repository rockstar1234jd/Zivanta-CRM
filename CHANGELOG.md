# Changelog

## [0.1.0-sprint1] - Completed
### Added
- Sprint 0 planning docs (`docs/IMPLEMENTATION_PLAN.md`, `docs/ERD.md`, `docs/DECISIONS.md`, `docs/TRACEABILITY.md`, `docs/TEST_PLAN.md`, `docs/PROGRESS.md`).
- Repository scaffold, Git init with `.gitignore` (excluding `reference/`), `.env.example`, `compose.yml` (`postgres:16.8-alpine`), `scripts/dev-backend.ps1`, and `scripts/dev-backend.sh`.
- Spring Boot modular monolith (`backend/`): Flyway V1 migration, cookie/CSRF Spring Security (`BCrypt`), `Client` module, `Audit` module, `Sync` module (`/sync/push` idempotency, commit-safe `change_feed` `/sync/pull`, `/sync/status`), dev-only synthetic `DevDataSeeder`, and `SyncSpikeIntegrationTest`.
- React + TypeScript + Tailwind + Vite PWA (`frontend/`): isolated per-company/user Dexie IndexedDB stores, atomic client+outbox repository, `SyncCoordinator` with Web Locks, `ClientsPage`, `SyncCentrePage`, `ConflictModal`, `LoginPage`, Vitest unit tests, and Playwright two-context E2E sync spike.
