# ZIVANTA CRM — Sprint Progress Log

## Current Status: Sprint 1 Complete — Ready for Sprint 2 Approval

| Sprint | Status | Summary |
|---|---|---|
| **Sprint 0** | **Done** | Workspace, toolchain, and source PDFs audited; implementation plan, ERD, ADRs, open business decisions, RTM, and test plan created. Approved by developer. |
| **Sprint 1** | **Done (All Tests Passing)** | Git initialized (`.gitignore` excludes `reference/`); `compose.yml` PostgreSQL 16.8; Flyway V1; Spring Security cookie+CSRF auth; `Client` + `Sync` (`push`/`pull`/`status`) + `Audit` modules; React/TS/Tailwind PWA + Dexie outbox + SyncCoordinator; Testcontainers integration suite (3/3), Vitest (1/1), Vite PWA build, and 2-context Playwright E2E sync spike (1/1) passed. |
| **Sprint 2** | **Next (Pending Approval)** | Design system polish, full responsive navigation shell, multi-role RBAC (`ADMIN`, `SALES`, `OPERATIONS`, `ACCOUNTS`) user flows, complete Client CRUD + contacts/addresses UI + Client 360 timeline, and offline/role acceptance tests. |
| Sprints 3–9 | Planned | Sequential vertical slices per `docs/IMPLEMENTATION_PLAN.md`. |

---

## Sprint 1 Verification Results
- **Backend PostgreSQL Integration Tests (`SyncSpikeIntegrationTest`):** 3/3 passed (`postgres:16.8-alpine` via Testcontainers). Verified `401` unauthenticated guard, `OPERATIONS` write denial, `push` idempotency replay & key-reuse rejection, cross-company isolation, optimistic lock `CONFLICT` + `RESOLVE_CONFLICT` audit, and concurrent gap-free `company_change_seq` pagination.
- **Frontend Checks:** `tsc --noEmit` passed, `vitest run` passed (1/1), `vite build` generated production PWA (`dist/sw.js`).
- **Playwright Two-Context Offline Sync Spike (`syncSpike.spec.ts`):** 1/1 passed against live Spring Boot + PostgreSQL + Vite PWA preview (`390x844` phone & `1280x800` laptop): offline client creation, offline reload via Service Worker, simulated lost-response idempotent retry, laptop pull without duplicates, conflict detection, and merged resolution.

---

## Environment Fixes Applied for Local Windows Dev
1. **Java 17 vs. Java 21+ Runtime:** System `JAVA_HOME` pointed to `jdk-17`, causing `UnsupportedClassVersionError` (class file 65.0 vs. 61.0) on `spring-boot:run`. Added `scripts/dev-backend.ps1` (auto-selects JDK 21/25 and prepends `JAVA_HOME\bin` to `PATH`, activates `dev` profile, and ensures `postgres` container is running).
2. **Docker Engine 29 / Testcontainers:** Added `backend/src/test/resources/docker-java.properties` (`api.version=1.44`) for Docker Engine 29 compatibility.
3. **Hibernate Schema Validation:** Annotated `SyncOperationEntity.payloadSha256` with `@JdbcTypeCode(SqlTypes.CHAR)` and `CompanySettingsEntity.addressLine` with `columnDefinition = "TEXT"` to match Flyway V1 types.
