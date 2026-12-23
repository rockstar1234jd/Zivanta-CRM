# ZIVANTA CRM — Requirements Traceability Matrix (RTM)

Maps Master Specification requirements (`P0` mandatory, `P1` conditional) to Backend Modules, Frontend Modules, Database Tables, Acceptance Criteria (`A01`–`A22`), and Target Sprint.

| Req ID | Priority | Requirement / Business Rule | Backend Module & Tables | Frontend Screen / Module | Acceptance Test(s) | Sprint |
|---|---|---|---|---|---|---|
| **REQ-01** | P0 | Single-company workspace, configurable branding, bank/UPI, terms & tax settings | `company` (`companies`, `company_settings`) | `S11` Settings | A04, A16, A20 | S1, S3, S8 |
| **REQ-02** | P0 | Secure cookie auth, BCrypt/Argon2, RBAC (`ADMIN`, `SALES`, `OPERATIONS`, `ACCOUNTS`), deny-by-default | `auth`, `security` (`users`, `roles`, `user_roles`) | `S01` Login, RBAC route guards | A13, A14, A22 | S1, S2 |
| **REQ-03** | P0 | Client CRUD, GSTIN, contacts, billing/service addresses, archive (no hard delete), Client 360 timeline | `client` (`clients`, `client_contacts`, `client_addresses`) | `S04` Clients, `features/clients` | A01, A06, A14 | S1, S2 |
| **REQ-04** | P0 | Quotation builder, dynamic line items, decimal tax/discount/site visit, validity & terms | `quotation` (`quotations`, `quotation_items`) | `S05` Quotation Builder | A01, A02, A03 | S3 |
| **REQ-05** | P0 | Quotation states (`DRAFT`, `SENT`, `ACCEPTED`, `REJECTED`, `EXPIRED`, `SUPERSEDED`, `CONVERTED`), revisions & snapshots | `quotation` (`quotation_revisions`) | `S05` Quotation Actions | A01, A10, A16 | S3 |
| **REQ-06** | P0 | Branded Quotation PDF (offline draft watermark vs. online official numbering & snapshot) | `quotation`, `company` (`document_sequences`) | `S05` PDF Preview (jsPDF + API) | A04, A10, A11, A16 | S3 |
| **REQ-07** | P0 | Idempotent conversion to Work Order (1:1 in V1), service/supply type, incoming Customer PO + upload | `workorder` (`work_orders`, `work_order_items`, `purchase_orders`) | `WorkOrdersPage`, `PipelinePage` | A01, A08 | S4 (Done) |
| **REQ-08** | P0 | Unified 11-stage sales & delivery pipeline (`New Lead` → `Payment Status`, server-validated transitions & mandatory `CLOSED_LOST` reason) | `lead`, `quotation`, `workorder`, `pipeline`, `billing` | `PipelinePage` | A01, A17 | S4–S10 (Done) |
| **REQ-09** | P0 | Work / site-visit / delivery schedule (`PLANNED`, `IN_PROGRESS`, `DONE`, `CANCELLED`), reschedule history | `scheduling` (`schedules`) | `SchedulePage` | A01, A06, A17 | S5 (Done) |
| **REQ-10** | P0 | Work completion with checklist, partial quantities, actual date, evidence attachments | `completion`, `attachment` (`completions`, `completion_items`, `attachments`) | `WorkOrdersPage` | A01, A12, A15 | S5 (Done) |
| **REQ-11** | P0 | Invoice draft, online-only finalization (`ISSUED` immutable), unique FY sequence, proposed Invoice PDF | `billing` (`invoices`, `invoice_items`, `document_sequences`) | `BillingPage`, `invoicePdf.ts` | A01, A10, A11, A16 | S6 (Done) |
| **REQ-12** | P0 | Payment ledger (`RECORDED`/`VOIDED`), advance payments, allocations, derived `UNPAID`/`PARTIAL`/`PAID`/`OVERDUE` | `payment` (`payments`, `payment_allocations`) | `BillingPage` | A01, A02, A08, A15 | S6 (Done) |
| **REQ-13** | P0 | Real Dashboard metrics (pending quotes, upcoming work, billed vs. cash received, outstanding, date filter) | `dashboard` | `DashboardPage` | A01, A20 | S8 (Done) |
| **REQ-14** | P0 | Installable PWA + IndexedDB (Dexie v4), persistent outbox, Web Locks sync leader, offline drafts | `sync` (`sync_operations`, `change_feed`) | `offline/`, `sync/`, `SyncCentrePage` | A05, A06, A07, A08 | S1, S7 (Done) |
| **REQ-15** | P0 | Conflict detection (`baseVersion != serverVersion`), explicit conflict UI (no silent overwrite for finance/status) | `sync` | `SyncCentrePage`, `ConflictModal` | A09, A21 | S1, S7 (Done) |
| **REQ-16** | P0 | Attachment queue offline with MIME/size validation, checksums, retry & quota handling | `attachment`, `sync` (`attachments`) | `operationsRepo.ts`, `SyncCoordinator` | A12, A14 | S5, S7 (Done) |
| **REQ-17** | P0 | Offline access policy (bounded TTL, lock, logout/account switch cache isolation, unsynced warning) | `auth`, `security` | `AuthContext`, `AppShell` | A13, A22 | S2, S7 (Done) |
| **REQ-18** | P0 | Audit trail of critical actions (redacted logs, no secrets/full bank data) | `audit` (`audit_logs`) | `DashboardPage`, `ClientsPage` | A09, A14 | S1–S6 (Done) |
| **REQ-19** | P0 | Responsive UI (360, 390, 768, 1024, 1440 px), WCAG 2.2 AA contrast, empty/loading/error states | `tailwind.config.js`, `layouts` | All Pages | A17, A20 | S2–S8 (Done) |
| **REQ-20** | P0 | CI pipeline, backup & verified restore, `API.md`, `USER_MANUAL.md`, `DEPLOYMENT.md` | `infrastructure/`, `scripts/`, `.github/` | N/A | A19 | S9 (Done) |
| **REQ-21** | P1 | Leads/Enquiries with Meetings (`V5`), External Webhooks (WhatsApp, Gmail, JustDial, IndiaMART, Meta/Google Ads), Customer DB CSV Import/Export, NON-GST Billing & Complete Lifecycle Report | `lead`, `integration`, `report`, `billing` (`leads`, `lead_activities`, `integration_configs`) | `LeadsPage`, `IntegrationsPage`, `ReportsPage`, `BillingPage` | `LeadIntegrationReportAndNonGstTest`, `fullWorkflowAndOffline.spec.ts` | V5 (Done) |
