# ZIVANTA CRM — Implementation Plan (Sprint 0 Baseline)

**Product:** Zivanta Technical Solution and Services — CRM & Service Operations Management  
**Brand Line:** Accuracy Builds Trust  
**Architecture:** Offline-first Modular Monolith (Java 21 + Spring Boot + PostgreSQL + React/TypeScript PWA)  
**Document Status:** Sprint 0 Planning Baseline — Pending Developer & Client Gate Approval  

---

## 1. Environment & Toolchain Audit

Inspected workspace: `c:\Users\Ankit\Desktop\ADITYA DOC\Zivanta CRM` on Windows 11 (`amd64`).

| Component | Expected / Target | Observed on Machine | Status / Action Needed |
|---|---|---|---|
| **Workspace Git** | Isolated Git repo with `.gitignore` excluding `reference/` | No `.git` inside project folder (`git rev-parse` resolves to parent `C:/Users/Ankit`) | **Action (Sprint 1):** Run `git init` in project root and create `.gitignore` ignoring `reference/`, `.env`, local storage/volumes, `node_modules/`, `target/`. |
| **Source Reference PDFs** | `reference/Quotation Format.pdf`, `reference/ZIVANTA TSS PROFILE.pdf` | Both present locally under `reference/` (note: filenames do not have `(1)` suffix) | Verified locally. Kept strictly out of source control and fixtures. |
| **Java JDK** | Java 21 LTS | `java -version` shows **Java 25.0.2 LTS**; `JAVA_HOME` is **`C:\Program Files\Java\jdk-17`** (`mvn -version` uses JDK 17). No JDK 21 folder under `C:\Program Files\Java\`. | **Blocker / Action:** Install Eclipse Temurin / Oracle JDK 21 LTS and point `JAVA_HOME` to JDK 21 (or confirm compiling with `--release 21` on JDK 25.0.2 LTS). JDK 17 must NOT be used for Spring Boot 3.4+/4.0 Java 21 builds. |
| **Maven** | Maven 3.9+ & Maven Wrapper | Apache Maven **3.9.11** installed globally | Ready; will generate `./mvnw` and `mvnw.cmd` in `backend/` in Sprint 1. |
| **Node.js / npm** | Node 20/22 LTS + npm | Node **v22.18.0**, npm **10.9.3** | Ready. |
| **Docker & Compose** | Docker Engine + Compose v2+ | Docker **29.9.3**, Docker Compose **v5.7.1** installed, **daemon is not running** (`npipe:////./pipe/dockerDesktopLinuxEngine` unreachable) | **Blocker / Action:** Start Docker Desktop (with WSL2/Linux containers enabled) before Sprint 1 PostgreSQL/Testcontainers verification. |
| **PostgreSQL CLI** | Local `psql` optional if Docker Postgres used | `psql` not found on PATH; no local PostgreSQL under `C:\Program Files\PostgreSQL` | Rely on Docker Compose PostgreSQL 16/17 for local dev & Testcontainers for integration tests. |
| **Python** | Optional tooling | Python **3.13.14** (with `PyPDF2` available) | Available for helper scripts if needed. |

---

## 2. Source Document Verification vs. Assumptions

### 2.1 Verified Directly from `reference/Quotation Format.pdf` (1 page)
1. **Visual Identity & Layout:**
   - Brand header: Gold geometric emblem + `ZIVANTA` wordmark + `TECHNICAL SOLUTION AND SERVICES` subtitle, decorative gold corner/wave accents, white/cream page canvas, dark navy/slate body text, gold section borders.
   - Company header block (top-right): Company name, registered/office address, GSTIN, email, phone numbers.
   - Two-column metadata panels (gold-bordered boxes with gold label banners):
     - **Left ("Quotation for"):** Client company name, site/billing address, Contact Person, Email, Phone. *(Client GSTIN is not displayed in this box on the PDF sample, so CRM will capture client GSTIN optionally and make display configurable.)*
     - **Right (Service Title, e.g., "Instrument Calibration"):** Quotation No. (`ZTSS/26-27/101`), Quotation Date (`DD-MM-YYYY`), Valid Till Date (`DD-MM-YYYY`), Reference ID (`ZTSS/IC/26-27/101`), Prepared By, Created By.
   - **Line Items Table:** Columns `Sr. No.`, `Description` *(spelled "Discription" in PDF — corrected in CRM)*, `GST` (%), `Qty`, `Rate`, `Amount`, `Total`, plus a summary `Total` row.
   - **Lower Split Section:**
     - Left: Bank Details box (Account Name, Account No., IFSC Code, Account Type, Bank Name), UPI "SCAN & PAY" QR image + UPI ID, and UPI transfer limit note.
     - Right: Financial Summary block (`Amount`, `CGST 9%`, `SGST 9%`, `Discount`, `Site Visit Charges`, `Total (INR)`).
   - **Financial Sample Calculation Verified:**
     - Item: Pressure Gauge, GST `18%`, Qty `2`, Rate `450.00` -> Amount `900.00`, Row Total `1,062.00`.
     - Summary: Amount `900.00` + CGST 9% `81.00` + SGST 9% `81.00` - Discount `0.00` + Site Visit Charges `500.00` = Total `1,562.00`.
     - **Important observation:** In the source PDF fixture, `Site Visit Charges` (`500.00`) is added **after** CGST/SGST without tax applied to the site visit charge itself. CRM must support configurable charge taxability so accountant/client confirmation governs live billing.
   - **Signatory & Terms Footer:**
     - Right-aligned `Authorised Signatory`.
     - `Terms & conditions.` (5 clauses: 30-day validity; calibration per agreed parameters/ranges; proper working condition; certificates post-completion; transport/courier extra unless specified).
     - `Payment Terms.` (4 clauses: 70% advance against quotation; 30% after site completion; extra charges for modifications/revisions; extra site visit charges for client-side delays).
     - Policy links list (`Privacy Policy`, `Terms & Condition`, `Payment Terms`).

### 2.2 Verified Directly from `reference/ZIVANTA TSS PROFILE.pdf` (8 pages)
1. **Business Model:** Third-party precision instrument supply, calibration services, and measurement solutions; facilitates outsourced calibration through specialized laboratories and performs on-site calibration. Mentions NABL-accredited/traceable certificate services.
2. **Service & Instrument Domains (Pages 3–8):**
   - Calibration categories: Pressure, Temperature, Electrical, Dimensional, Mechanical, Force, Weighing & Mass, Flow, RPM & Speed, Humidity & Environmental, Specialized Instruments, On-Site Calibration.
   - Construction Materials Testing Equipment (supply/calibration): Bitumen/Asphalt Testing Equipment (e.g., Penetration, Softening Point, Ductility, Marshall Stability) and Rock Testing Equipment (e.g., Core Cutting, Point Load Index, Rock Compression, Los Angeles Abrasion, Sieve Shaker).
3. **Taglines & Brand Copy:** `"Accuracy Builds Trust"`, `"Precision in Every Measure | Trust in Every Result."`, `"Your Partner in Precision & Performance"`.

### 2.3 Remaining Assumptions (Pending Client / Accountant Confirmation)
1. Work Order, Customer PO recording, and Tax Invoice templates are **proposed** layouts (no source PDFs exist for them).
2. Exact GST rules (place-of-supply CGST+SGST vs. IGST, HSN/SAC codes, taxability of site visit & transport charges, rounding mode) are **configurable defaults**, blocked for live tax billing until accountant sign-off.
3. Official prefixes and starting sequence numbers for Work Orders (`ZTSS/WO/26-27/...`) and Invoices (`ZTSS/INV/26-27/...`) and current last issued Quotation number (`ZTSS/26-27/101`?) must be confirmed before production cutover.
4. Direct work orders without a prior quotation and vendor PO generation to external labs are **deferred / gated** pending confirmation.
5. Exact user headcount, role assignments, offline trusted-device TTL, and production hosting/backup RPO/RTO targets.

---

## 3. UX Screen Map & Responsive Navigation

### 3.1 Visual System
- **Palette:** Brand Navy `#101C2C`, Gold Accent `#B58A38` (decorative borders/badges; darkened `#8A6520` or navy-on-gold for WCAG AA interactive text), Ivory Canvas `#F8F7F4`, Surface `#FFFFFF`, Text `#172333`, Muted `#64748B`, Success `#059669`, Warning `#D97706`, Error `#DC2626`.
- **Breakpoints:** Tested at `360px`, `390px` (mobile cards + bottom nav), `768px` (tablet), `1024px`, `1440px` (desktop collapsible sidebar + tables). Minimum `44px` touch targets on mobile.
- **Navigation Shell:**
  - **Desktop (`>=1024px`):** Collapsible navy sidebar (`Dashboard`, `Pipeline`, `Clients`, `Quotations`, `Work Orders`, `Schedule`, `Billing & Payments`, `Sync Centre`, `Settings`) + top bar (global search, Quick Create `+` menu, live Sync Status pill, Offline Lock / User menu).
  - **Mobile (`<768px`):** Sticky top header (page title + Sync Status pill + Quick Create) + bottom tab bar (`Home`, `Pipeline`, `Work`, `More` drawer for Clients, Quotations, Billing, Sync Centre, Settings).

### 3.2 Screen Inventory (11 Core Screens)

| ID | Screen | Route | Primary Purpose & Key Controls | Offline Behavior |
|---|---|---|---|---|
| **S01** | **Login & Offline Unlock** | `/login` | Online email/password login (cookie session); clear Offline Trusted-Session banner & lock/unlock prompt when offline; zero default production passwords. | Online required for fresh login; cached trusted session unlocks local workspace within TTL. |
| **S02** | **Dashboard** | `/` | Real aggregated metrics (pending quotations, upcoming schedule, issued invoice total, cash received, outstanding balance), date range filter, billed vs. collected distinction, empty onboarding state. | Reads from local IndexedDB snapshot + shows "Offline estimate" indicator if unsynced drafts exist. |
| **S03** | **Job Pipeline** | `/pipeline` | Six-stage job-oriented board/list (`Quotation Draft/Sent`, `Accepted / Ready for Order`, `Scheduled`, `In Progress`, `Completed / Ready to Bill`, `Billed / Settled`). Single card per job (unconverted quote OR active order), search/filter, next valid server-enforced action button. | View/filter cached jobs; permitted draft actions queue cleanly; official actions disabled offline with tooltip. |
| **S04** | **Clients** | `/clients`, `/clients/:id` | Search/filter active & archived clients; add/edit/archive; GSTIN, contacts, billing & service addresses, notes, Client 360 linked records timeline. | Full create/edit draft & cached read offline; archive queued with conflict check. |
| **S05** | **Quotation Builder & Viewer** | `/quotations`, `/quotations/:id` | Client picker, service title, line items (description, HSN/SAC optional, GST %, qty, rate), discount, site visit charges, validity, terms, live summary, PDF draft preview/print, Issue / Accept / Reject / Revise / Convert actions. | Draft save, edit, & local jsPDF DRAFT-watermarked preview work offline; Issue/Convert require online connection. |
| **S06** | **Work Orders & Customer PO** | `/work-orders`, `/work-orders/:id` | Immutable quotation snapshot header, service/supply tag, assignee, due date, status transitions, incoming Customer PO metadata & attachment upload, linked schedules/completions/payments. | Read & permitted field/note updates offline; PO file queued in attachment outbox. |
| **S07** | **Work & Delivery Schedule** | `/schedule` | Desktop calendar + mobile agenda view; types `WORK`, `SITE_VISIT`, `DELIVERY`; assignee, location, reschedule with reason/history, status (`PLANNED`, `IN_PROGRESS`, `DONE`, `CANCELLED`). | Create/reschedule/update status offline; queued to outbox. |
| **S08** | **Work Completion** | `/work-orders/:id/completion` | Structured completion checklist, partial quantities per order item, actual completion date, technician notes, evidence/certificate attachment upload, "Create Invoice Draft" action. | Record completion & attach photos/PDFs offline (queued with quota checks). |
| **S09** | **Billing & Payment Ledger** | `/billing`, `/invoices/:id`, `/payments` | Invoice draft builder (carried from order/completion), advance allocation, due date, online Finalize (locks snapshot & assigns official number), canonical PDF download, payment ledger recording & allocation, derived `UNPAID`/`PARTIAL`/`PAID`/`OVERDUE`. | Invoice draft & provisional payment record allowed offline (marked `DRAFT`/`PENDING SYNC`); Finalize blocked offline. |
| **S10** | **Sync Centre** | `/sync` | Connectivity probe status, last successful sync timestamp, pending operation queue count, per-record state (`PENDING`, `SYNCING`, `SYNCED`, `FAILED`, `CONFLICT`), pending attachments, manual Retry/Sync Now, side-by-side Conflict Resolver, safe local-data clear warning. | Always accessible offline; primary diagnostic & recovery hub. |
| **S11** | **Settings & Admin** | `/settings` | Company profile, branding/logo/signatory/UPI settings (OWNER/ADMIN), tax & terms defaults, document numbering prefixes/FY config, user/role management, backup/health status. | Read-only cached company settings offline; modifications require online ADMIN session. |

---

## 4. Offline Sync Spike Plan (Sprint 1 Vertical Slice)

Before building Quotations, Orders, or Billing, Sprint 1 validates the full offline-first engine end-to-end on the **Client** module:

1. **Backend Foundation:**
   - Spring Boot 3.4+ (Java 21) modular monolith with PostgreSQL + Flyway (`V1__init_core.sql` creating `companies`, `users`, `roles`, `user_roles`, `clients`, `client_contacts`, `client_addresses`, `sync_operations`, `change_feed`, `audit_logs`).
   - Session auth (`/api/v1/auth/login`, `/logout`, `/me`) using Spring Security HttpOnly/SameSite cookies + CSRF token (`CookieCsrfTokenRepository`).
   - `Client` CRUD + archive with `version` optimistic locking.
   - `POST /api/v1/sync/push`: validates tenant/role, dependency order, base version, executes transactionally, stores idempotency record `(company_id, operation_id)` with SHA-256 payload hash (rejects payload mismatch, replays exact cached response on retry).
   - `GET /api/v1/sync/pull?cursor={seq}&limit={n}`: reads `change_feed` ordered by monotonically increasing per-company `change_seq` assigned inside the same DB transaction (`SELECT ... FOR UPDATE` on company sequence row or Postgres sequence + transaction watermark safety), returning canonical records + tombstones + `nextCursor`.
   - `GET /api/v1/sync/status`: lightweight health/auth/server-time probe.
2. **Frontend Foundation:**
   - Vite + React + TypeScript (strict) + Tailwind + Workbox (`vite-plugin-pwa`) precaching app shell.
   - Dexie.js database namespaced per `companyId:userId` (`zivanta_crm_{companyId}_{userId}`): tables `clients`, `outboxOperations`, `syncMeta`, `conflicts`, `attachmentsQueue`.
   - Atomic local write helper: `db.transaction('rw', db.clients, db.outboxOperations, ...)` mutates the local record and appends an outbox item with client-generated UUID + `operationId` + `baseVersion`.
   - Sync Coordinator: single-leader execution via `navigator.locks.request('zivanta-sync-leader', ...)` with IndexedDB lease fallback; triggers on app open, `online` event, periodic interval while open, and manual Sync button; exponential backoff + jitter on 5xx/network errors; pauses cleanly on `401`.
3. **Spike Verification Gate:**
   - Playwright test launches **two independent browser contexts** (Device A "Phone" + Device B "Laptop"):
     - Both log in online and sync initial clients.
     - Device A goes offline (`context.setOffline(true)`), creates a new client, reloads page -> client & pending badge persist.
     - Device A reconnects, simulates lost push response (retry idempotency check) -> acknowledged once, zero duplicates.
     - Device B pulls changes -> receives canonical client automatically.
     - Both edit the same client offline -> conflict surfaced visibly on second push, resolved without silent overwrite.

---

## 5. Agile Sprint Roadmap & Phase Gates

| Sprint | Vertical Slice | Key Deliverables | Exit Criteria / Gate |
|---|---|---|---|
| **0** | Discovery & Architecture | Environment audit, PDF verification, `IMPLEMENTATION_PLAN.md`, `ERD.md`, `DECISIONS.md`, `TRACEABILITY.md`, `TEST_PLAN.md`, `PROGRESS.md` | **Gate 0:** Developer approves plan, JDK/Docker readiness, & Sprint 1 start. |
| **1** | Offline Sync & Auth Spike | Repo init, Docker Postgres, Flyway V1, Spring Security auth, React PWA shell, Dexie + Outbox + Sync Coordinator, Client sync spike | Two-context offline create/reload/reconnect/retry/pull & conflict demo passes in Playwright. |
| **2** | Design System, Auth/RBAC & Clients | Navy/gold/ivory design tokens, responsive desktop/mobile nav, role enforcement (`ADMIN`, `SALES`, `OPERATIONS`, `ACCOUNTS`), full Client CRUD + Contacts + Addresses + Archive + Client Timeline | Responsive checks (360–1440 px), RBAC integration tests, and offline client tests pass. **Gate 1:** UI direction & offline spike sign-off. |
| **3** | Quotation Builder & PDF Engine | `quotations`, `quotation_items`, `quotation_revisions`, `BigDecimal` / `decimal.js` arithmetic, `document_sequences`, draft jsPDF + server OpenPDF/HTML-to-PDF canonical output, issue/accept/reject/revise | Fixture A02 (`900 + 81 + 81 + 500 = 1,562`, `70/30` = `1093.40/468.60`) passes; PDF visual layout review. |
| **4** | Work Orders, Customer PO & Pipeline | Idempotent quotation->work order conversion, incoming PO metadata + attachment upload, 6-stage job pipeline (no duplicate cards), server transition validation | Transition, idempotency, and PO attachment tests pass. |
| **5** | Scheduling & Completion | Calendar + mobile agenda (`WORK`/`SITE_VISIT`/`DELIVERY`), reschedule history, completion checklists, partial quantities, evidence attachments | Partial completion, mobile agenda, and offline attachment queue tests pass. |
| **6** | Billing, Advances & Payment Ledger | Invoice drafts, advance linkage, online-only finalization + immutable snapshot, payment ledger & allocations, derived `UNPAID`/`PARTIAL`/`PAID`/`OVERDUE` | Totals, over-allocation prevention, concurrency numbering pass. **Gate 2:** Accountant/client approval of tax rules & invoice/WO templates. |
| **7** | Full Offline Coverage & Hardening | Sync push/pull/conflicts across Quotations (drafts), Work Orders, Schedules, Completions, Payment drafts, Invoice drafts; change-feed cursor edge cases; offline lock & logout wipe policy | Full A05–A14, A18, A21, A22 two-device offline & security suite passes. |
| **8** | Dashboard, Polish & Approved P1 | Real-data Dashboard (`dashboard/summary`), date filters, accessibility pass (WCAG 2.2 AA), empty/error states, small synthetic instrument catalogue seed (if P1 approved) | Lighthouse/axe checks, mobile usability review, zero fake metrics. |
| **9** | CI, Backup/Restore, UAT & Docs | GitHub Actions CI, security audit, backup/restore script + verified separate-DB restore test, `USER_MANUAL.md`, `DEPLOYMENT.md`, `API.md`, client demo script | **Gate 3:** All P0 acceptance tests (A01–A22) pass; UAT approval before any production deployment. |

---

## 6. Risks, Dependencies & Mitigations

1. **JDK 17 vs. Java 21 LTS Mismatch:** `JAVA_HOME` is currently JDK 17 while JDK 25.0.2 is also installed. *Mitigation:* Install JDK 21 LTS (or explicitly verify Spring Boot 3.4+ / Maven compiler `--release 21` compatibility) before Sprint 1.
2. **Docker Daemon Stopped:** PostgreSQL and Testcontainers depend on Docker Desktop running. *Mitigation:* Start Docker Desktop and verify `docker compose` health in Sprint 1 setup.
3. **Tax & Rounding Ambiguity (Site Visit Charges / Discounts):** Source quotation adds Rs. 500 site visit charges without GST, whereas Indian GST composite/ancillary service rules may require GST depending on SAC/accountant advice. *Mitigation:* Implement configurable line-level & charge-level tax flags; block live billing release until accountant confirms.
4. **iOS Safari / PWA Eviction & Offline Security:** Browsers may evict IndexedDB under storage pressure; offline access cannot enforce instant remote revocation. *Mitigation:* Call `navigator.storage.persist()`, show persistent storage & unsynced count prominently, document bounded offline session TTL, and never promise recovery of unsynced data if device storage is wiped.
5. **Dual Decimal Precision Drift (JS vs. Java):** Floating-point `number` causes rounding mismatches (`0.1 + 0.2`). *Mitigation:* Strings in JSON API, `BigDecimal` in Java, `decimal.js` on React frontend, and server authoritative recalculation on every save/issue.

---

## 7. Blocking Questions for Developer / Client Approval

1. **Sprint 0 / Sprint 1 Technical Approval:**
   - Do you approve initializing a local Git repository inside `c:\Users\Ankit\Desktop\ADITYA DOC\Zivanta CRM` with `reference/` gitignored?
   - Can you install **JDK 21 LTS** (or confirm using JDK 25 LTS targeting Java 21) and start **Docker Desktop** before Sprint 1?
   - Do you approve the Sprint 0 architecture, ERD, and UX direction to begin Sprint 1 (Offline Sync & Auth Spike)?
2. **Commercial / Accounting Questions (Needed Before Gate 2 / Live Billing, Safe Defaults Used Meanwhile):**
   - **Taxation:** Should Site Visit Charges and Transport Charges attract 18% GST (or match primary service SAC), and are discounts always pre-tax? Which rounding rule (half-up to nearest rupee vs. 2 decimals) does the accountant require?
   - **Numbering:** Confirm current FY (`26-27`), prefixes, and last issued sequence numbers for Quotations (`ZTSS/26-27/...`), Work Orders, and Tax Invoices.
   - **Templates:** Are the proposed Work Order and Tax Invoice layouts acceptable, or will the client provide existing templates and sanitized logo/signature/bank/UPI assets securely outside Git?
   - **Workflow Scope:** Should V1 allow direct Work Orders without a Quotation, or multiple invoices per Work Order (milestone/partial billing), or keep V1 default (`1 Quotation -> 1 Work Order -> 1 Final Invoice`)?
   - **Users & Offline Policy:** How many initial users/devices, which roles are active day-one, and what offline trusted-device session duration (e.g., 7 days with 30-min inactivity lock) is acceptable?
