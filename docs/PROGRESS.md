# ZIVANTA CRM — Sprint Progress Log

## Current Status: Sprints 0–9 Complete (All Tests & Drills Verified)

| Sprint | Status | Summary |
|---|---|---|
| **Sprint 0** | **Done** | Workspace, toolchain, and source PDFs audited; implementation plan, ERD, ADRs, open business decisions, RTM, and test plan created. |
| **Sprint 1** | **Done** | Git initialized; PostgreSQL 16.8 `compose.yml`; Flyway V1; Spring Security cookie+CSRF auth; `Client` + `Sync` + `Audit` modules; React PWA + Dexie + SyncCoordinator. |
| **Sprint 2** | **Done** | Responsive collapsible desktop + mobile bottom-nav shell, brand tokens, `DashboardPage`, multi-contact/address `ClientsPage` + Zod validation + Client 360 Timeline, `SettingsPage` (company settings + `ADMIN` user/role management + change password). |
| **Sprint 3** | **Done** | Flyway `V2`; `MonetaryCalculator` (`BigDecimal`) + `decimal.js` parity; `DocumentSequenceService` (`SELECT ... FOR UPDATE`, Indian FY); `QuotationService` (drafts, revisions, immutable snapshots, online-only issue/accept/reject); OpenPDF & offline `jsPDF` with `NotoSans` (`₹` glyph) & `DRAFT` watermark. |
| **Sprint 4** | **Done** | Flyway `V3`; idempotent 1:1 `Quotation -> WorkOrder` (`ZTSS/WO/{FY}/{seq}`), incoming Customer POs, `AttachmentService` private disk storage (`SHA-256`, 15 MB limit, cross-company `404`), and unified 6-stage `PipelineService` / `PipelinePage`. |
| **Sprint 5** | **Done** | `ScheduleService` & `SchedulePage` (reschedule reason enforcement & count tracking), `CompletionService` & `WorkOrdersPage` (partial quantity updates, verified checklist completion gate, offline attachment queue). |
| **Sprint 6** | **Done** | Flyway `V4`; `BillingService` & `InvoicePdfService` (one active invoice per WO, concurrent online-only `finalize` lock assigning `ZTSS/INV/{FY}/{seq}` + immutable `issuedSnapshotJson`, `DRAFT` Proposed Tax Invoice watermark, `voidInvoice`), `PaymentService` (advance/direct INR payments, dual pessimistic locks preventing over-allocation, `UNPAID`/`PARTIAL`/`PAID`/`OVERDUE`/`VOID`), and live `DashboardService` date filtering. |
| **Sprint 7** | **Done** | Dexie v4 (`workOrders`, `schedules`, `completions`, `invoices`, `payments`, `attachmentsQueue`), `SyncService` + `SyncCoordinator` covering all 7 entity types plus queued attachments and explicit `SyncCoordinator.syncNow()` in-flight await serialization. |
| **Sprint 8** | **Done** | Full 9-tab responsive UI, WCAG 2.2 AA contrast verified via `@axe-core/playwright` (`#475569` muted token on ivory/white), smart payment form defaults, full 6-stage Playwright + Vitest suite. |
| **Sprint 9** | **Done** | Multi-stage `backend/Dockerfile`, `infrastructure/nginx/nginx.conf`, `.github/workflows/ci.yml`, `scripts/backup.{ps1,sh}` & `scripts/restore.{ps1,sh}` verified via isolated Postgres 16.8 drill, plus `API.md`, `USER_MANUAL.md`, `DEPLOYMENT.md`, and `CHANGELOG.md`. |
| **V5 Expansion** | **Done** | Flyway `V5` (`leads`, `lead_activities`, `integration_configs`, `LEAD` sequences, `NON_GST` tax mode); 11-stage Sales & Delivery Pipeline; `LeadsPage` (meetings, WhatsApp/Gmail quick-send, mandatory `CLOSED_LOST` reason, Promote to Client); webhook receivers (`WHATSAPP`, `GMAIL`, `JUSTDIAL`, `INDIAMART`, `META_ADS`, `GOOGLE_ADS`); Customer DB & Leads CSV import/export; `NON-GST BILL OF SUPPLY` PDF; Complete Lifecycle Report JSON/CSV; Dexie v5 offline `LEAD` sync. |
| **V6 / Vercel Ready** | **Done** | Root `vercel.json` (Vercel Services routing `/api/*` and `/actuator/*` to the Spring Boot `backend/` container and `/*` to `frontend/`); `DatabaseUrlEnvironmentPostProcessor` for `DATABASE_URL` / `POSTGRES_URL`; `V6__spring_session.sql` + `spring-session-jdbc` session persistence; `${PORT:${SERVER_PORT:8080}}` & forwarded-header support; verified `docker build ./backend`. |

---

## Final Verified Test & Drill Results (After Final Code Edits)
- **Backend Unit & Testcontainers PostgreSQL (`.\mvnw.cmd test`):** `14 passed, 0 failed, 0 skipped` (`MonetaryCalculatorTest` 2, `DatabaseUrlEnvironmentPostProcessorTest` 2, `QuotationIntegrationTest` 2, `ClientAndRbacIntegrationTest` 1, `SyncSpikeIntegrationTest` 3, `WorkOrderScheduleCompletionIntegrationTest` 1, `BillingAndPaymentIntegrationTest` 1, `LeadIntegrationReportAndNonGstTest` 1, `SpringSessionPersistenceTest` 1).
- **Backend Container Build (`docker build ./backend`):** Succeeded (`eclipse-temurin:21-jdk-alpine` build + `eclipse-temurin:21-jre-alpine` runtime).
- **Frontend Checks (`npm run lint && npm test && npm run build`):**
  - `tsc --noEmit` passed (`0` errors).
  - `vitest run`: `4 test files passed, 8 passed, 0 failed` (`validation.test.ts` 2, `clientRepo.test.ts` 1, `operationsRepo.test.ts` 3, `quotationCalc.test.ts` 2).
  - `vite build`: succeeded, Workbox `generateSW` precached `14` entries (`dist/sw.js`).
- **Playwright E2E, Responsive & Accessibility (`npx playwright test`):** `5 passed, 0 failed, 0 skipped` against live Spring Boot (`:8080`) + Vite PWA preview (`:5173`):
  - `fullWorkflowAndOffline.spec.ts` (full 11-stage lifecycle: Lead -> Meeting -> Promote to Client -> Quote -> Work Order -> Schedule -> Offline Attachment Queue -> Completion -> Offline Finalize Guard -> Finalize -> Payment auto-allocation -> `Settled` Stage 11 Pipeline card -> Complete Report & Integrations pages, `@axe-core/playwright` zero serious/critical violations on Dashboard, and `360/390/768/1024/1440` zero horizontal overflow).
  - `sprint2.spec.ts` (2 tests), `sprint3.spec.ts` (1 test), `syncSpike.spec.ts` (1 test).
- **Backup & Restore Drill (`scripts/backup.ps1` + `scripts/restore.ps1` into `postgres:16.8-alpine`):** Verified `database.dump` SHA-256 checksum, restored schema/data with matching row counts (`3|3|6|47|27|7|6|4` across `leads|lead_activities|integration_configs|clients|quotations|work_orders|invoices|payments`) and `12` private attachment files (`BACKUP_RESTORE_DRILL_PASSED`).
