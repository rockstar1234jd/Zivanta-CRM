# Changelog

All notable changes in **Zivanta CRM & Service Operations Management** are documented here.

## [0.9.0] — Sprints 4–9 Complete
### Added
- **Work Orders, Customer POs & Private Attachments (Flyway `V3`):** Idempotent 1:1 `ACCEPTED` quotation conversion (`ZTSS/WO/{FY}/{seq}`), incoming Customer PO tracking, and company-isolated private file uploads/downloads (`SHA-256`, 15 MB limit).
- **Scheduling & Partial/Checklist Completion:** Site visit, lab slot (`WORK`), and delivery scheduler requiring reasons when rescheduling; append-only completion records supporting partial quantities and verified checklist gating.
- **Proposed Tax Billing & Payment Ledger (Flyway `V4`):** Draft invoice builder with server tax recalculation, concurrent-safe online finalization (`ZTSS/INV/{FY}/{seq}` + immutable `issuedSnapshotJson`), OpenPDF & offline `jsPDF` Proposed Tax Invoice renderers, INR payment ledger supporting advance receipts and dual-locked invoice allocations (`UNPAID`, `PARTIAL`, `PAID`, `OVERDUE`, `VOID`).
- **Unified 6-Stage Pipeline & Real Dashboard:** Live `PipelineService` / `PipelinePage`, plus date-range filtered `DashboardService` / `DashboardPage` totals (`billedTotalInr`, `receivedTotalInr`, `outstandingTotalInr`).
- **Full Offline Sync (Dexie v4):** Extended `SyncService` & `SyncCoordinator` across `CLIENT`, `QUOTATION`, `WORK_ORDER`, `SCHEDULE`, `COMPLETION`, `INVOICE` drafts, `PAYMENT` provisional creates, and queued offline attachments (`attachmentsQueue`), with in-flight sync promise serialization.
- **WCAG 2.2 AA Contrast & E2E Coverage:** Verified contrast tokens (`#475569`) via `@axe-core/playwright`, responsive overflow checks (`360–1440 px`), backend `WorkOrderScheduleCompletionIntegrationTest` & `BillingAndPaymentIntegrationTest`, and frontend `operationsRepo.test.ts` + `fullWorkflowAndOffline.spec.ts`.
- **Operations, CI & Documentation:** `backend/Dockerfile`, `infrastructure/nginx/nginx.conf`, `.github/workflows/ci.yml`, verified `scripts/backup.{ps1,sh}` & `scripts/restore.{ps1,sh}`, `docs/API.md`, `docs/USER_MANUAL.md`, and `docs/DEPLOYMENT.md`.
