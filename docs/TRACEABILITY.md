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
| **REQ-07** | P0 | Idempotent conversion to Work Order (1:1 in V1), service/supply type, incoming Customer PO + upload | `workorder` (`work_orders`, `work_order_items`, `purchase_orders`) | `S06` Work Orders, `S03` Pipeline | A01, A08 | S4 |
| **REQ-08** | P0 | Six-stage job-oriented pipeline (unconverted quotes + active orders once each; server-validated actions) | `quotation`, `workorder`, `billing` | `S03` Pipeline | A01, A17 | S4 |
| **REQ-09** | P0 | Work / site-visit / delivery schedule (`PLANNED`, `IN_PROGRESS`, `DONE`, `CANCELLED`), reschedule history | `scheduling` (`schedules`) | `S07` Schedule (Calendar + Mobile Agenda) | A01, A06, A17 | S5 |
| **REQ-10** | P0 | Work completion with checklist, partial quantities, actual date, evidence attachments | `completion`, `attachment` (`completions`, `completion_items`, `attachments`) | `S08` Completion | A01, A12, A15 | S5 |
| **REQ-11** | P0 | Invoice draft, online-only finalization (`ISSUED` immutable), unique FY sequence, proposed Invoice PDF | `billing` (`invoices`, `invoice_items`, `document_sequences`) | `S09` Billing | A01, A10, A11, A16 | S6 |
| **REQ-12** | P0 | Payment ledger (`RECORDED`/`VOIDED`), advance payments, allocations, derived `UNPAID`/`PARTIAL`/`PAID`/`OVERDUE` | `payment` (`payments`, `payment_allocations`) | `S09` Billing & Payments | A01, A02, A08, A15 | S6 |
| **REQ-13** | P0 | Real Dashboard metrics (pending quotes, upcoming work, billed vs. cash received, outstanding, date filter) | `dashboard` | `S02` Dashboard | A01, A20 | S8 |
| **REQ-14** | P0 | Installable PWA + IndexedDB (Dexie), persistent outbox, Web Locks sync leader, offline drafts | `sync` (`sync_operations`, `change_feed`) | `offline/`, `sync/`, `S10` Sync Centre | A05, A06, A07, A08 | S1, S7 |
| **REQ-15** | P0 | Conflict detection (`baseVersion != serverVersion`), explicit conflict UI (no silent overwrite for finance/status) | `sync` | `S10` Sync Centre Conflict Modal | A09, A21 | S1, S7 |
| **REQ-16** | P0 | Attachment queue offline with MIME/size validation, checksums, retry & quota handling | `attachment`, `sync` (`attachments`) | `offline/attachmentQueue` | A12, A14 | S5, S7 |
| **REQ-17** | P0 | Offline access policy (bounded TTL, lock, logout/account switch cache isolation, unsynced warning) | `auth`, `security` | `S01` Offline Lock, `S10` Clear Guard | A13, A22 | S2, S7 |
| **REQ-18** | P0 | Audit trail of critical actions (redacted logs, no secrets/full bank data) | `audit` (`audit_logs`) | `S11` / Audit API | A09, A14 | S1–S6 |
| **REQ-19** | P0 | Responsive UI (360, 390, 768, 1024, 1440 px), WCAG 2.2 AA, empty/loading/error states | `frontend/src/styles`, `layouts` | All Screens (`S01`–`S11`) | A17, A20 | S2–S8 |
| **REQ-20** | P0 | CI pipeline, backup & verified restore, `USER_MANUAL.md`, `DEPLOYMENT.md` | `infrastructure/`, `scripts/`, `.github/` | N/A | A19 | S9 |
| **REQ-21** | P1 | Small instrument/service catalogue seed, client timeline enhancements, certificate repository, CSV export | `catalogue` (optional) | `S04`, `S05` quick-pick | Post-P0 scope | S8 (if approved) |
