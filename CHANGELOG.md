# Changelog

All notable changes in **Zivanta CRM & Service Operations Management** are documented here.

## [0.11.0] — Vercel Services & Cloud PostgreSQL Readiness (`V6`)
### Added
- **Vercel Services Routing (`vercel.json`):** Configured `frontend` (`vite` SPA with deep-link `/index.html` fallback & PWA cache headers) and `backend` (`container` runtime via `backend/Dockerfile`), routing `/api/(.*)` and `/actuator/(.*)` to `backend` to eliminate `/api/*` `404` errors on Vercel.
- **Cloud Database & Session Support (`V6__spring_session.sql`):** Added `DatabaseUrlEnvironmentPostProcessor` to parse `DATABASE_URL` / `POSTGRES_URL` (`postgresql://...` / `postgres://...`), `server.port: ${PORT:${SERVER_PORT:8080}}` + `forward-headers-strategy: framework`, and `spring-session-jdbc` for persistent `ZIVANTA_SESSION` storage in PostgreSQL.

## [0.10.0] — 11-Stage Sales & Delivery CRM, Integrations, NON-GST & Complete Report (`V5`)
### Added
- **Leads, Follow-ups & Meetings (`V5__leads_integrations_nongst.sql`):** Enquiry tracking from `DIRECT`, `EXISTING_CLIENT`, `JUSTDIAL`, `INDIAMART`, `META_ADS`, `GOOGLE_ADS`, `WHATSAPP`, `EMAIL`, and `REFERRAL` (`ZTSS/LD/{FY}/{seq}`), meeting scheduler, WhatsApp (`wa.me`) & Gmail (`mailto:`) quick outreach with automatic logging, mandatory `lostReason` for `CLOSED_LOST`, pessimistic write locking on concurrent lead activity/promotion, and 1-click Promote to Client.
- **11-Stage Unified Pipeline:** Expanded `PipelineService` & `PipelinePage` across Stages 1–11 (`New Lead`, `Contacted`, `Meeting Scheduled`, `Quotation Sent`, `Negotiation`, `Order Status`, `PO Awaited`, `Work / Delivery Schedule`, `Work Completion`, `Billing`, `Payment Status`).
- **External Integrations & Customer Database CSV:** Admin token-secured webhooks (`/api/v1/integrations/webhooks/{provider}` for `WHATSAPP`, `GMAIL`, `JUSTDIAL`, `INDIAMART`, `META_ADS`, `GOOGLE_ADS`) with `externalRef` deduplication, Customer DB CSV export (`/export/clients.csv`), and bulk Clients/Leads CSV import.
- **NON-GST Billing (`0%` Bill of Supply):** Added `TaxMode.NON_GST` across server calculations (`MonetaryCalculator`), quotation/invoice builders, `jsPDF`, and OpenPDF (`NON-GST INVOICE / BILL OF SUPPLY`).
- **Complete Lifecycle Report & Offline Leads Sync:** Added `/api/v1/reports/complete` & `.csv` (`ReportsPage`), plus `LEAD` offline sync support in Dexie v5, `operationsRepo.ts`, `SyncCoordinator.ts`, and `SyncService.java`.

## [0.9.0] — Sprints 4–9 Complete
### Added
- **Work Orders, Customer POs & Private Attachments (Flyway `V3`):** Idempotent 1:1 `ACCEPTED` quotation conversion (`ZTSS/WO/{FY}/{seq}`), incoming Customer PO tracking, and company-isolated private file uploads/downloads (`SHA-256`, 15 MB limit).
- **Scheduling & Partial/Checklist Completion:** Site visit, lab slot (`WORK`), and delivery scheduler requiring reasons when rescheduling; append-only completion records supporting partial quantities and verified checklist gating.
- **Proposed Tax Billing & Payment Ledger (Flyway `V4`):** Draft invoice builder with server tax recalculation, concurrent-safe online finalization (`ZTSS/INV/{FY}/{seq}` + immutable `issuedSnapshotJson`), OpenPDF & offline `jsPDF` Proposed Tax Invoice renderers, INR payment ledger supporting advance receipts and dual-locked invoice allocations (`UNPAID`, `PARTIAL`, `PAID`, `OVERDUE`, `VOID`).
- **Unified 6-Stage Pipeline & Real Dashboard:** Live `PipelineService` / `PipelinePage`, plus date-range filtered `DashboardService` / `DashboardPage` totals (`billedTotalInr`, `receivedTotalInr`, `outstandingTotalInr`).
- **Full Offline Sync (Dexie v4):** Extended `SyncService` & `SyncCoordinator` across `CLIENT`, `QUOTATION`, `WORK_ORDER`, `SCHEDULE`, `COMPLETION`, `INVOICE` drafts, `PAYMENT` provisional creates, and queued offline attachments (`attachmentsQueue`), with in-flight sync promise serialization.
- **WCAG 2.2 AA Contrast & E2E Coverage:** Verified contrast tokens (`#475569`) via `@axe-core/playwright`, responsive overflow checks (`360–1440 px`), backend `WorkOrderScheduleCompletionIntegrationTest` & `BillingAndPaymentIntegrationTest`, and frontend `operationsRepo.test.ts` + `fullWorkflowAndOffline.spec.ts`.
- **Operations, CI & Documentation:** `backend/Dockerfile`, `infrastructure/nginx/nginx.conf`, `.github/workflows/ci.yml`, verified `scripts/backup.{ps1,sh}` & `scripts/restore.{ps1,sh}`, `docs/API.md`, `docs/USER_MANUAL.md`, and `docs/DEPLOYMENT.md`.
