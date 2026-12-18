# ZIVANTA CRM — Antigravity Master Build Specification

**Version:** 1.0 | **Status:** Proposed implementation baseline; client confirmation pending for marked decisions  
**Product:** Zivanta Technical Solution and Services — CRM & Service Operations Management  
**Brand line:** Accuracy Builds Trust  
**Delivery model:** Agile Incremental SDLC | **Architecture:** Offline-first modular monolith  
**Audience:** AI coding agent, developer, reviewer and QA engineer

---

## 0. Agent operating instructions (read first)

Act as a senior product engineer, Java/Spring architect, React engineer, UX designer, QA engineer and DevOps engineer. Build a real, maintainable application for a small Indian instrument calibration and supply business. This is a first commercial engagement and a reusable engineering foundation, not a throwaway demo. Keep implementation lean; do not confuse premium quality with feature count.

1. Inspect the existing repository, Git status, toolchain, available runtime and source documents before changing anything. Preserve existing work. If the repository is empty, initialize the structure in section 12. Never overwrite unrelated files or discard uncommitted changes.
2. Create `docs/IMPLEMENTATION_PLAN.md`, `docs/DECISIONS.md`, `docs/TRACEABILITY.md`, `docs/TEST_PLAN.md` and `docs/PROGRESS.md`. Record assumptions, dependencies, risks, acceptance criteria and open decisions. Show the plan before implementation. Ask the developer to approve the first sprint and any blocking commercial/business decisions; do not ask about every minor technical choice.
3. Work in small vertical slices, starting with the offline architecture spike. Implement, run, test, inspect the UI at desktop and mobile widths, fix regressions, and update progress after each sprint. Never claim a test passed unless it actually ran. Do not mark a feature done merely because a screen exists.
4. Use synthetic demo data only. Do not put actual customer details, bank account numbers, payment QR codes, passwords, tokens or real company documents into source control, test fixtures, screenshots, logs or AI prompts. Keep source PDFs in a gitignored local directory. Do not upload them to external services. Obtain permission before using the client's actual logo or other assets in public demos.
5. Never deploy to production, create paid resources, change DNS, send customer communications, make payments, or push code to a remote repository without explicit developer authorization. Do not delete databases or run destructive migrations against existing data. Use a local development database and safe, reversible changes.
6. If a dependency, tool or environment is unavailable, report the exact blocker, command attempted and remaining verification. Do not silently replace the selected backend with another language or use fake APIs as a final implementation. Pin compatible dependency versions and use lockfiles. Prefer stable supported releases and document choices.
7. Avoid Kubernetes, Kafka, microservices, separate native apps, unnecessary Redis, AI features, paid services and premature multi-tenant SaaS complexity in V1. No placeholder buttons, fake production metrics, lorem ipsum, broken links or mock-only functionality in release builds.
8. At each milestone report: completed work, files changed, commands and test results, screenshots or UI inspection results if available, unresolved issues, decisions needing approval, and the next sprint. Pause for approval at the phase gates. Keep documentation synchronized with the implementation.

## 1. Business context and source documents

Read the following files if present under `reference/` (or ask the developer for their actual local paths):

- `Quotation Format(1).pdf` — one-page existing branded quotation.
- `ZIVANTA TSS PROFILE(1).pdf` — eight-page company profile.

The company is a third-party precision instrument supply, calibration and measurement service provider. It facilitates outsourced calibration through specialized laboratories and offers on-site calibration. The profile describes pressure, temperature, electrical, dimensional, mechanical, force, weighing/mass, flow, RPM/speed, humidity/environmental and specialized instruments, plus on-site calibration and construction-material testing equipment (bitumen/asphalt and rock testing).

The quotation includes company branding, customer and contact information, quotation number, quotation date, valid-till date, reference ID, prepared-by and created-by fields, item description, GST, quantity, rate, amount, total, discount, site visit charges, payment details, signatory, terms and payment terms. The visual reference is gold, cream/white and dark navy. Recreate the layout with editable settings, not a flattened PDF screenshot. Do not invent missing invoice or order templates; create clearly labeled proposed templates pending approval.

**Document-derived sample (financial values only):** two pressure gauges at INR 450 each = INR 900; CGST 9% = INR 81; SGST 9% = INR 81; discount INR 0; site visit INR 500; sample total INR 1,562. Quotation validity defaults to 30 days. Payment terms default to 70% advance and 30% after site completion. Transport/courier charges extra unless specified. Certificates are provided after successful calibration. These are reference business terms, not a tax ruling. The tax treatment of site visit charges, discounts, transport, rounding and invoice issuance must be confirmed with the client/accountant before live billing.

**Observed numbering:** `ZTSS/26-27/101` (quotation), `ZTSS/IC/26-27/101` (reference). Other prefixes and starting sequence values are proposed only. Use Indian financial year (April–March) as a configurable default, and confirm the existing last issued number before production.

## 2. Scope and release priorities

### P0 — mandatory V1

- Secure authentication and a single-company workspace, with configurable company branding and basic user roles.
- Client management, quotations, work order / purchase order, work / delivery scheduling, work completion, billing and payment tracking.
- Connected records: carry forward approved information rather than making the user re-enter it. Maintain history and document snapshots.
- Responsive dashboard and business pipeline, search/filter within modules, practical empty/loading/error states.
- Branded quotation PDF and proposed invoice PDF, with preview, download and print. Offline draft PDF generation; official numbering and final issuance server-validated.
- Installable PWA for supported mobile and desktop browsers; offline read/write of previously synchronized records and creation of core drafts, persistent operation queue, reconnect synchronization, conflict handling and visible sync status.
- Basic attachments with explicit offline upload status; secure access, audit of critical actions, database backup and verified restore procedure.
- Production deployment instructions, user guide and end-to-end acceptance tests.

### P1 — after P0 acceptance, subject to scope approval

Instrument/service catalogue, client 360 timeline enhancements, certificate repository, outsourced lab/vendor tracking, basic CSV export, useful business reports, reminder views and richer audit browsing. Seed a small synthetic catalogue in V1 if needed for quotation usability; do not make a large catalogue a release blocker.

### P2 — future paid enhancements; do not implement by default

Calibration due reminders/automation, individual instrument serial tracking and QR labels, advanced analytics/profitability, inventory, WhatsApp/email automation, client portal, accounting integrations, multi-company SaaS, native apps and AI features.

## 3. Workflow and business rules

```mermaid
flowchart TD
  A[Add client] --> B[Create quotation]
  B --> C{Quotation accepted?}
  C -->|No| D[Revise / reject / expire]
  D -->|Revise| B
  C -->|Yes| E[Work order / customer PO]
  E --> F[Work / delivery schedule]
  F --> G[Work completion]
  G --> H[Invoice draft and final billing]
  H --> I[Record payments]
  I --> J{Balance settled?}
  J -->|No| I
  J -->|Yes| K[Close order]
```

Advance payments may be recorded against the accepted quotation/order before completion and allocated to an invoice later. Do not automatically block work because an advance is missing unless the client approves that policy. An order can contain multiple schedule entries and completion entries. Support both service and supply jobs. A customer-issued PO is an incoming reference/attachment; do not confuse it with a vendor PO issued by Zivanta. Vendor PO generation and direct orders without quotations are open decisions. Do not assume one quotation can produce multiple work orders or one order can produce multiple final invoices until partial billing policy is approved. V1 default: one conversion and one final invoice per order, with partial completion and partial payments supported. Enforce this on the server.

| Module | States (proposed baseline) | Rules |
|---|---|---|
| Client | ACTIVE, ARCHIVED | Archive rather than deleting referenced records. |
| Quotation | DRAFT, SENT, ACCEPTED, REJECTED, EXPIRED, SUPERSEDED, CONVERTED | Explicit transitions; accepted/sent snapshots preserved; revisions do not silently change orders. |
| Work order | OPEN, SCHEDULED, IN_PROGRESS, PARTIALLY_COMPLETED, COMPLETED, CANCELLED | Cancellation requires reason; completed work must satisfy approved checklist. |
| Schedule | PLANNED, IN_PROGRESS, DONE, CANCELLED | Types WORK, SITE_VISIT, DELIVERY; allow rescheduling with history. |
| Invoice | DRAFT, ISSUED, VOID | Issued invoices immutable; corrections require approved accounting workflow. No deletion or reuse of official numbers. |
| Payment status | UNPAID, PARTIAL, PAID, OVERDUE | Derived from issued amount, allocations and due date; not a manually editable invoice state. |
| Sync | PENDING, SYNCING, SYNCED, FAILED, CONFLICT | Separate from business workflow status. |

Validate transitions, authorization, document linkage and monetary values on the server. Do not let a drag-and-drop pipeline card bypass rules. Use a job/order-oriented pipeline: show unconverted quotations and active orders once each, not duplicate cards for the same job. Client registration remains a separate pipeline entry action; a client can have many independent jobs.

## 4. Screen specifications and UX direction

Use a premium, restrained industrial SaaS style inspired by the actual Zivanta brand. Do not copy another CRM's UI. Prioritize speed of entry, legibility and clear next actions. Proposed design tokens:

| Token | Value / intent |
|---|---|
| Sidebar / brand navy | `#101C2C` |
| Gold accent | `#B58A38` (decorative; use darker accessible gold for text/buttons as needed) |
| Ivory background | `#F8F7F4` |
| Surface | `#FFFFFF` |
| Main text | `#172333` |
| Secondary text | `#64748B` |
| Success / warning / error | `#059669` / `#D97706` / `#DC2626` |
| Typography | Inter or locally hosted/system sans-serif fallback |
| Spacing | 4/8 px grid; restrained radii, subtle borders and shadows |
| Accessibility | WCAG 2.2 AA target; keyboard navigation, labels, visible focus, sufficient contrast, reduced motion |

Desktop: collapsible sidebar, top bar with search/quick create, sync status, account menu; generous workspace and clear tables. Mobile: bottom navigation Home / Pipeline / Work / More, accessible quick-create button, responsive card/list views instead of squeezed desktop tables. Use at least 44 px touch targets where practical. No horizontal page overflow at 360 px. Test 360, 390, 768, 1024 and 1440 px. Light mode first; dark mode only if core release remains on track. Avoid excessive gradients, decorative charts and animation.

| Screen | Required behavior |
|---|---|
| Login / setup | Online login, clear offline-lock state, no default production password. |
| Dashboard | Actual counts, pending quotations, upcoming work/delivery, issued invoice totals, received payments, outstanding balance; date filters; distinguish billed revenue from cash received. Empty state for new company. |
| Pipeline | Six business stages, status filters, searchable cards, next valid action, linked job detail. |
| Clients | List/search/filter, add/edit/archive, company name, GSTIN if applicable, contacts, billing/service addresses, notes and linked records. |
| Quotation builder | Client picker, service title, dynamic line items, tax/discount/charges, validity, terms, preview, draft save, send/accept status, revision and conversion. |
| Work orders / PO | Linked quotation snapshot, PO reference/upload, service/supply type, assigned user, due date, status, notes. |
| Schedule | Calendar and mobile agenda, work/site/delivery type, dates, assignee, location, status and reschedule. |
| Completion | Checklist, partial quantities, actual date, notes, evidence/certificate attachment and invoice-draft action. |
| Billing | Invoice draft, validated totals, advances, due date, finalize online, PDF, payments and outstanding balance. |
| Sync centre | Last successful sync, queue count, per-record state, retry, conflict review, pending attachments, warning before clearing local data. |
| Settings | Company identity, document templates, approved tax/terms, users/roles, numbering and backup status as permitted. |

Use consistent breadcrumbs, status badges with text (not color alone), clear confirmation for destructive actions, inline field errors, keyboard-friendly forms, unsaved-change warning and skeleton/empty/error states. Do not display fake statistics in production. Seed demo data only under an explicit development/demo profile.

## 5. Technology and architecture

- Backend: Java 21 LTS, compatible supported Spring Boot release, Maven wrapper, Spring Web MVC, Spring Security, Spring Data JPA/Hibernate, Jakarta Validation, Flyway, PostgreSQL, Actuator, OpenAPI/Swagger (compatible springdoc release).
- Frontend: React + TypeScript (strict), Vite, Tailwind CSS, shadcn/ui or accessible equivalent, Lucide, React Hook Form + Zod, TanStack Query for server state where appropriate, minimal Zustand for UI state if needed, Dexie.js/IndexedDB, Workbox or compatible Vite PWA integration, Recharts and FullCalendar only where justified. Avoid duplicated state between Query cache and IndexedDB.
- Documents: jsPDF or equivalent for offline draft generation; server-side PDF renderer for canonical issued documents. Choose compatible licenses and fonts with INR glyph support; bundle needed assets for offline use. Never rely on remote fonts or images for offline PDFs.
- Testing: JUnit 5, Mockito, Testcontainers/PostgreSQL integration tests, Vitest/Testing Library, Playwright. DevOps: Docker Compose for local development, GitHub Actions for CI, environment-based configuration. File storage: private local volume for development, private object storage or managed equivalent for production.
- Prefer same-origin HTTPS deployment (frontend static assets + reverse proxy to API) to simplify cookies, CORS and PWA. Use a modular monolith, one backend and one PostgreSQL database. No separate backend on the phone/laptop.

```mermaid
flowchart TB
  subgraph Device[Each authorized device]
    UI[React responsive PWA] --> Local[(IndexedDB)]
    UI --> SW[Service worker / app shell cache]
    Local --> Outbox[Persistent operation and attachment queue]
    Outbox --> Sync[Sync coordinator]
  end
  Sync <-->|HTTPS REST when reachable| API[Spring Boot modular monolith]
  API --> Auth[Security and authorization]
  API --> Domain[Business services and workflow rules]
  Domain --> DB[(PostgreSQL)]
  API --> Files[Private file storage]
  DB --> Backup[Scheduled backup / restore]
```

Backend package-by-feature with controllers, DTOs, services, domain entities and repositories inside each module. Keep DTOs separate from JPA entities. Use transactional service boundaries, explicit domain transitions, structured errors (Problem Details or equivalent), pagination, server-side filters, optimistic locking, UTC timestamps, INR decimal calculations and explicit business date/timezone (Asia/Kolkata by default). Avoid cross-module circular dependencies. Frontend feature modules call a shared local-first repository and sync coordinator, not raw network calls for offline-capable writes.

## 6. Offline-first engineering — implement from sprint 1

### 6.1 Product contract

After initial online authentication and data download, authorized devices can reopen the installed/cached app without connectivity and read previously synchronized records, create/edit allowed clients and drafts, update schedules and completion records, record draft payments and prepare billing drafts. Final official quotation/invoice issuance, new login, password changes, user administration and other privileged actions require a verified server connection. Label provisional documents clearly as DRAFT; never misrepresent pending payments as confirmed or pending documents as issued. Cross-device updates arrive after both devices connect and synchronize. Background sync is an enhancement, not a requirement for correctness; support app-open, reconnect, periodic while open and manual sync. iOS/browser storage may be evicted; request persistent storage where supported, warn about unsynced data, and do not promise impossible recovery after device loss or browser data clearing.

### 6.2 Local data model

Use per-company/per-user isolated IndexedDB namespaces with versioned Dexie migrations. Maintain local business records, base server versions, server cursor, operation outbox, conflict records, attachment queue and offline authorization metadata. Generate UUIDs on the client; store local record update and outbox operation in one IndexedDB transaction. Every operation has `operationId`, `entityType`, `entityId`, `action`, `baseVersion`, `payload`, `dependsOn`, `createdAt`, `attemptCount` and `state`. Track a device ID for diagnostics, not authorization. Use a single sync leader across tabs (Web Locks if supported or a tested lease fallback) and prevent overlapping sync loops. Persist queue across restarts and network failures. Do not store plaintext credentials or long-lived bearer tokens in localStorage. Cache app shell and static assets; do not indiscriminately cache authenticated API responses or payment PDFs in a shared service-worker cache.

### 6.3 Sync protocol

- `POST /api/v1/sync/push`: authenticated, bounded batch of operations. Validate tenant/user permission, schema, business rules, dependency order and base version. Apply each operation transactionally with an idempotency record keyed by company + operation ID. A retry after a lost response must return the original result; reject reusing the same key with a different payload. Return per-operation status, canonical entity, server version and error/conflict details. Do not mark local records synced before acknowledgment.
- `GET /api/v1/sync/pull?cursor=...&limit=...`: authorized incremental change feed with opaque cursor, canonical records, tombstones and pagination. Use a commit-safe ordering strategy (e.g. serialized per-company change sequence assigned in the same transaction) so concurrent commits cannot skip changes. Use consistent initial snapshot + watermark, or replay from an initial cursor. Apply a page and cursor atomically in IndexedDB. Never advance cursor on failed application. Define retention and full-resync behavior; preserve unsent local operations during rebootstrap.
- `GET /api/v1/sync/status`: server reachability and relevant metadata. Use actual server requests, not `navigator.onLine` alone. Retry transient failures with exponential backoff/jitter, bounded concurrency and explicit manual retry; permanent validation/auth/conflict errors need user action. A 401 pauses sync until online reauthentication; do not drop queued operations.
- Use dependency ordering (client before quotation, quotation before order, etc.). Coalesce only safe draft updates; never collapse payment operations or audit-sensitive transitions. For records with pending local edits, incoming server changes must not silently overwrite local changes. Use explicit conflict resolution with local/server versions; for financial/status changes do not use last-write-wins. Resolution produces a new operation with current base version. Archive/tombstone rules must handle delete-vs-edit conflicts.
- Attachment uploads: store local blob with metadata and size limit, queue after parent creation, retry idempotently, use checksums where practical, show pending/failed states, validate MIME/content and authorization on server. Handle quota errors visibly. Do not claim an attachment uploaded until acknowledged.

### 6.4 Offline security

Use a documented, bounded offline access policy approved by client (e.g. trusted-device session for a limited period, local lock after inactivity). Offline access cannot instantly enforce remote revocation; explain this limitation. Prefer secure HttpOnly/SameSite cookies with appropriate CSRF protection and same-origin HTTPS for online sessions. Do not pretend a client-side PIN alone is equivalent to server authentication or strong encryption. If sensitive local data encryption is implemented, document key management and threat model. Restrict offline data to what the role needs, clear/lock caches on logout or account switch, and never silently erase unsynced work. Require explicit confirmation and provide safe recovery/export options for pending work where feasible. Test service-worker upgrades with pending operations and version compatibility.

## 7. Data model and financial integrity

```mermaid
erDiagram
  COMPANY ||--o{ USER : has
  COMPANY ||--o{ CLIENT : owns
  CLIENT ||--o{ CLIENT_CONTACT : has
  CLIENT ||--o{ QUOTATION : receives
  QUOTATION ||--|{ QUOTATION_ITEM : contains
  QUOTATION ||--o| WORK_ORDER : converts_to
  WORK_ORDER ||--o{ PURCHASE_ORDER : references
  WORK_ORDER ||--o{ SCHEDULE : has
  WORK_ORDER ||--o{ COMPLETION : has
  WORK_ORDER ||--o| INVOICE : bills
  INVOICE ||--|{ INVOICE_ITEM : contains
  WORK_ORDER ||--o{ PAYMENT : receives
  PAYMENT ||--o{ PAYMENT_ALLOCATION : allocates
  INVOICE ||--o{ PAYMENT_ALLOCATION : receives
```

Core tables: `companies`, `company_settings`, `users`, `roles`, `user_roles`, `clients`, `client_contacts`, `client_addresses`, `quotations`, `quotation_items`, `quotation_revisions` (or immutable version model), `work_orders`, `work_order_items`, `purchase_orders`, `schedules`, `completions`, `completion_items`, `invoices`, `invoice_items`, `payments`, `payment_allocations`, `attachments`, `document_sequences`, `sync_operations`, `change_feed`, `audit_logs`. Optional later: `instrument_categories`, `catalogue_items`, `laboratories`, `certificates`, `calibration_records`. Produce detailed ERD with types, constraints and indexes before migrations.

- UUID PKs; company ID on company-scoped data; enforce company-scoped foreign keys or equivalent database constraints and service authorization. Add created/updated timestamps, actor IDs, version fields, archive/tombstone fields as appropriate. Index company/status/date and FK fields. Use Flyway migrations, not Hibernate auto-update in production.
- Use Java `BigDecimal`, PostgreSQL `NUMERIC` with documented precision/scale, decimal strings in JSON and a decimal arithmetic library on frontend; no binary floating point for authoritative money. Define rounding at line/tax/document level with accountant approval. Validate nonnegative quantities/rates/charges, allowed tax rates and discount limits. Server recalculates and rejects mismatches; draft totals are estimates until validated.
- Configurable GST mode: CGST+SGST for applicable intra-state supply, IGST for applicable inter-state supply, exempt/zero-rated only when appropriate; confirm place-of-supply logic, HSN/SAC, taxability of charges, invoice fields and rounding. Do not assume all services have 18% GST. The source sample total is a regression fixture for its stated calculation configuration, not a general legal rule. Mark live billing blocked until tax rules and invoice template approved.
- Allocate official document sequences on server within a transaction with unique constraints and appropriate locking, scoped by company/document type/financial year. Do not use `MAX(number)+1`. Preserve issued snapshots and number history; never reuse voided numbers. Confirm starting number and prefix before go-live. Drafts use UUID/temporary labels. Use idempotent conversion/finalization commands.
- Payments are a ledger, not a mutable balance field. Store amount, date, method, reference, status and allocation. Prevent duplicate allocations, invalid currency and over-allocation; define overpayment/refund/reversal policy with client. Derived balance = issued invoice total minus valid allocations. Advance may remain unallocated until invoice exists. No real payment gateway in V1. Record payment manually, not as verified bank settlement.
- Document snapshots preserve client address, item descriptions, rates, terms, tax configuration and company identity as issued. Never regenerate an old issued document with today's settings. Protect attachments and PDFs by company/role; use private storage.

## 8. REST API contract (baseline)

Use `/api/v1`, OpenAPI, DTO validation, consistent pagination, Problem Details error format, and idempotency for side-effecting commands. Design complete request/response schemas and status codes in `docs/API.md` before implementing each module. Representative endpoints:

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/auth/login`, `/auth/logout` | Session lifecycle |
| GET | `/auth/me` | Current identity and permissions |
| GET/POST | `/clients` | List/create |
| GET/PATCH | `/clients/{id}` | Detail/update with version |
| POST | `/clients/{id}/archive` | Archive |
| GET | `/clients/{id}/timeline` | Linked records |
| GET/POST | `/quotations` | List/create drafts |
| GET/PATCH | `/quotations/{id}` | Detail/edit draft |
| POST | `/quotations/{id}/issue`, `/accept`, `/reject`, `/revise`, `/convert` | Validated lifecycle actions (each suffix appended to quotation ID) |
| GET | `/quotations/{id}/pdf` | Authorized document download |
| GET/POST | `/work-orders` | List/create if permitted |
| GET/PATCH | `/work-orders/{id}` | Detail/update |
| POST | `/work-orders/{id}/purchase-orders` | Record incoming PO |
| GET/POST | `/schedules` | List/create |
| PATCH | `/schedules/{id}` | Reschedule/update |
| POST | `/work-orders/{id}/completions` | Record completion |
| GET/POST | `/invoices` | List/create draft |
| GET/PATCH | `/invoices/{id}` | Detail/edit draft |
| POST | `/invoices/{id}/finalize` | Issue canonical invoice online |
| GET | `/invoices/{id}/pdf` | Authorized PDF |
| POST | `/payments` | Record payment |
| POST | `/payments/{id}/allocations` | Allocate advance/payment |
| GET | `/dashboard/summary` | Real business metrics |
| POST | `/attachments` | Authorized file upload |
| GET | `/attachments/{id}` | Authorized download |
| GET/PATCH | `/settings/company` | Company configuration |
| POST | `/sync/push` | Push operations |
| GET | `/sync/pull`, `/sync/status` | Pull changes/status |

Proposed endpoints can be refined without breaking documented client contracts. Ensure online and offline write paths share the same domain rules and transaction services. Do not implement a generic sync endpoint that bypasses authorization or validation.

## 9. Security, reliability and operations

- Roles proposed: OWNER/ADMIN (settings/users/all business records), SALES (clients/quotes/orders), OPERATIONS (assigned jobs/schedules/completion), ACCOUNTS (billing/payments). Confirm exact permissions and user count. Start with admin and only necessary roles. Server checks every resource/action; hiding UI buttons is not authorization. Use deny-by-default and tenant-scoped queries.
- Password hashing via Spring Security supported adaptive encoder (BCrypt/Argon2), secure sessions, CSRF for cookie auth, HTTPS, input validation, rate limiting on login, no secrets in Git or logs, least-privilege DB user, private attachments, safe filenames, upload limits and content checks. Configure CORS narrowly if cross-origin is unavoidable. Do not expose sensitive Actuator endpoints or Swagger in production by default.
- Audit critical actions: document issue/revision/void, order transitions, payment/allocation changes, role/settings changes and conflict resolution. Record actor, time, action, entity and necessary redacted details. Never log passwords, full bank details or tokens.
- Daily automated encrypted/offsite backups as an initial target, retention and RPO/RTO agreed with client. Include file storage backup. Test restoration to a separate environment. Use monitoring/health checks, structured redacted logs, rollback instructions and migration compatibility. Do not promise recovery of data never synchronized to server.
- Deployment: Docker images with pinned versions, non-root where practical, health checks, persistent volumes, `.env.example` with placeholders, HTTPS reverse proxy, client-owned hosting account if agreed. Hosting, domain, maintenance and external service costs are separate commercial decisions. No production deployment until UAT and explicit approval.

## 10. Acceptance test matrix (minimum)

| ID | Scenario | Pass criteria |
|---|---|---|
| A01 | Complete online six-stage workflow | Linked records, valid states, no re-entry of approved data, correct billing. |
| A02 | Quotation sample fixture | INR 900 + 81 + 81 + 500 = 1,562 under the source sample configuration; 70/30 split 1,093.40/468.60. |
| A03 | Multiple items/tax modes/discounts | Approved rounding and totals match server; invalid inputs rejected. |
| A04 | Quote PDF | Branding/layout, fields, INR, page breaks and terms correct; draft watermark; no real customer data in fixture. |
| A05 | Offline fresh app reopening after initial setup | App shell loads, cached records accessible within policy. |
| A06 | Offline create client + quotation + schedule/completion drafts | Local transaction persists records and queue after reload/restart. |
| A07 | Reconnect phone then laptop | Pending operations acknowledged; second device pulls canonical records; no duplicates. |
| A08 | Network loss after server commit before response | Retry returns same result; no duplicate order, invoice or payment. |
| A09 | Two devices edit same record | Version conflict shown; no silent overwrite; resolution audited. |
| A10 | Concurrent document issuance | Unique official numbers; repeat finalize is idempotent. |
| A11 | Offline finalization | Draft allowed; official issue blocked with clear message. |
| A12 | Offline attachment / quota failure | Queue survives restart; error visible; upload resumes safely. |
| A13 | Expired/revoked session | Online API rejects unauthorized access; queue preserved; offline policy enforced as designed. |
| A14 | Cross-company and role access | Unauthorized reads/writes/downloads denied, including sync endpoints. |
| A15 | Partial completion / advance / partial payment | Correct quantities, allocation and outstanding balance. |
| A16 | Issued document snapshot | Later client/settings edits do not change issued PDF content. |
| A17 | Mobile/desktop responsive UX | No overflow at target widths; usable touch/keyboard controls. |
| A18 | Service worker update with unsynced changes | Queue retained; version migration tested. |
| A19 | Backup restore | Database and linked files recover in separate test environment. |
| A20 | Empty workspace and errors | No fake metrics; meaningful loading, empty and error states. |
| A21 | Change-feed concurrency / pagination | No skipped changes; cursor resumes after interruption; tombstones propagate. |
| A22 | Logout/account switch | No cross-account cache leakage; unsynced work warning and safe handling. |

Run unit tests for tax, rounding, states and permissions; PostgreSQL integration tests for constraints, transaction rollback, numbering and sync idempotency; frontend tests for validation and local persistence; Playwright for full workflows and offline/network failure. Use two independent browser contexts for device simulation and test on actual client phone/laptop before launch. Do not claim real iOS/Android compatibility from desktop emulation alone. Target WCAG AA and reasonable performance (cached app open <2s, typical API p95 <500ms under agreed load); measure and report device/network/load conditions rather than claiming targets achieved.

## 11. Agile sprint plan and phase gates

| Sprint | Vertical slice | Exit criteria |
|---|---|---|
| 0 | Repo/source audit, requirements, UX direction, ERD/API plan | Developer approves plan; unresolved client decisions recorded. |
| 1 | Toolchain, Docker/Postgres/Flyway, React shell, PWA/IndexedDB, auth skeleton, one client sync spike | Offline create/reload/reconnect/retry and two-context pull demonstrated before expanding modules. |
| 2 | Design system, navigation, real auth and role checks, client CRUD | Responsive UI, authorization and offline client acceptance tests pass. |
| 3 | Quotation builder, decimal engine, document snapshots, branded PDF drafts and online issue | Sample fixture, revision and numbering tests pass; PDF visual review. |
| 4 | Work order/PO and pipeline | Idempotent conversion, PO attachment and valid transitions pass. |
| 5 | Work/delivery calendar and completion | Mobile agenda, partial completion and attachment queue pass. |
| 6 | Billing, advances and payment ledger | Draft/finalize, allocation, totals and duplicate prevention pass; accountant decisions required for live issue. |
| 7 | Complete sync coverage, conflicts, change feed, offline access policy | Network-failure and two-device acceptance suite passes. |
| 8 | Real dashboard, polish, approved P1 items only | Accurate metrics, accessibility checks and mobile usability review. |
| 9 | CI, security review, backup/restore, UAT, documentation and deployment readiness | All P0 acceptance tests pass or blockers explicitly reported; no production launch without approval. |

Do not estimate delivery as guaranteed. Previous planning assumption was about 51 working days; re-estimate after sprint 0 and the offline spike based on actual availability and complexity. Phase gates: approve plan; approve UI direction and offline spike; approve tax/document policies before live issuance; approve UAT before production. If schedule slips, defer P1/P2, not data integrity or required offline workflow.

## 12. Repository structure and developer experience

```text
zivanta-crm/
  backend/
    pom.xml
    mvnw / mvnw.cmd / .mvn/
    Dockerfile
    src/main/java/com/zivanta/crm/
      common/ config/ security/ auth/ company/ client/
      quotation/ workorder/ scheduling/ completion/
      billing/ payment/ attachment/ sync/ audit/ dashboard/
    src/main/resources/application.yml
    src/main/resources/db/migration/
    src/test/
  frontend/
    package.json
    package-lock.json (or one chosen package-manager lockfile)
    src/app/ components/ layouts/ features/ offline/ sync/
    src/lib/ styles/ types/
    public/
    tests/
  docs/
    BRD.md SRS.md HLD.md LLD.md ERD.md API.md
    IMPLEMENTATION_PLAN.md DECISIONS.md TRACEABILITY.md
    TEST_PLAN.md PROGRESS.md USER_MANUAL.md DEPLOYMENT.md
  reference/                 # gitignored, local source PDFs/assets
  infrastructure/
  scripts/
  .github/workflows/ci.yml
  compose.yml
  .env.example
  .gitignore
  README.md
  CHANGELOG.md
```

Provide reproducible local setup for Windows and Linux/macOS: prerequisites, `docker compose up` (or documented equivalent), Maven wrapper test/build, frontend install/test/build, Playwright setup, database migration, demo seed, local URLs and troubleshooting. Do not assume Docker or Java is already installed. CI must run backend tests, frontend lint/typecheck/tests/build and relevant integration/E2E jobs with explicit prerequisites. No secrets in sample environment file. Use dev-only seed profile with synthetic company/client records and configurable test credentials; production starts with a secure admin provisioning flow.

## 13. Open decisions — confirm before binding implementation/go-live

| Decision | Proposed safe default / blocker |
|---|---|
| Number of users, devices, roles | Small single-company deployment; confirm actual access needs. |
| Source code ownership / reuse | Separate generic engine and client branding; no reuse of confidential data; confirm rights before selling derivative products. |
| Work order, customer PO and invoice formats | Proposed templates only until client supplies approved examples. |
| GST, HSN/SAC, place of supply, charge/discount taxability and rounding | Configurable; accountant approval required before live invoice issue. |
| Official document numbering | Match quotation convention; confirm FY, prefix and last issued number for each type. |
| Advance policy, partial billing, refunds, overpayments, void/credit notes | Record advance; one final invoice per order initially; confirm exceptions and statutory correction process. |
| Offline policy and data scope | Trusted device, bounded offline access, no official issuance offline; confirm with client. |
| Hosting, backup retention, storage limits and maintenance | No paid resources until approved; confirm RPO/RTO and ongoing costs. |
| Actual logo, signature, bank/payment QR and policy links | Client provides approved assets securely; never copy sensitive data into repo. |
| Data migration and import | Not assumed in V1; confirm existing Excel/register data and import requirements. |
| Certificate handling | Store authorized certificates; do not generate or claim accreditation. |
| Timeline and P1/P2 features | Re-estimate after spike; obtain approval for scope changes. |

## 14. Definition of done and client demonstration

A feature is done only when its UI, backend/domain rules, data persistence, permission checks, relevant offline behavior, tests and documentation are complete. A release is ready only when all mandatory acceptance tests are verified, known critical defects are resolved, backups restored in a test environment, and client UAT is approved. Document any unverified browser/device or environment limitation.

Demo with synthetic data: register a client → build quotation with two pressure gauges → preview branded PDF → accept/convert → record customer PO → schedule work → complete job → create invoice draft → issue online → allocate advance and remaining payment. Then disconnect a test phone/browser, create a new draft, close/reopen, show pending queue, reconnect, and demonstrate the laptop receiving the record without duplication. Show conflict handling if appropriate. Do not simulate a successful sync with fake UI. Deliver a concise user manual, installation instructions, backup/restore guide and client training. Request feedback/testimonial and permission before publishing a sanitized case study.

---

## 15. Start command for the coding agent

Read this specification and inspect the workspace. **Execute Sprint 0 only first.** Produce a concrete implementation plan, requirements traceability matrix, initial ERD, architecture decisions, UX screen map, offline sync spike plan, test strategy, environment check and a list of blocking questions. Show what you can verify from the source PDFs and what remains an assumption. Do not write production feature code until I approve the plan. After approval, implement Sprint 1 as a tested vertical slice, not a collection of disconnected screens. Continue incrementally through the phase gates. Keep the project lean, real, responsive, secure and offline-capable.
