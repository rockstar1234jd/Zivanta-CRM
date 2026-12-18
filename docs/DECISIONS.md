# ZIVANTA CRM — Architecture & Business Decisions Log

**Last Updated:** Sprint 0  

---

## Part A: Architecture Decision Records (ADRs)

### ADR-001: Modular Monolith with Package-by-Feature
- **Decision:** Build a single Spring Boot (Java 21) application organized by domain module (`auth`, `company`, `client`, `quotation`, `workorder`, `scheduling`, `completion`, `billing`, `payment`, `attachment`, `sync`, `audit`, `dashboard`), backed by one PostgreSQL database.
- **Rationale:** Matches single-company scale, enables ACID transactions across quotation conversion, numbering, change-feed sequencing, and payment allocations without distributed transaction overhead.

### ADR-002: Same-Origin Deployment & Cookie Session Auth
- **Decision:** Serve the React SPA from the same origin as `/api/v1` (via reverse proxy in production / Vite proxy in dev), using Spring Security session cookies (`HttpOnly`, `SameSite=Lax`, `Secure` in HTTPS) with `CookieCsrfTokenRepository`.
- **Rationale:** Avoids storing bearer tokens in `localStorage` (XSS exposure), simplifies PWA fetch credentials, and cleanly enforces online reauthentication on `401`.

### ADR-003: Commit-Safe Incremental Change Feed (`company_change_seq`)
- **Decision:** Assign `company_change_seq` inside the domain transaction by acquiring an exclusive row lock (`SELECT ... FOR UPDATE`) on `company_sync_counters(company_id)` before inserting into `change_feed`.
- **Rationale:** Plain `BIGSERIAL` can commit out-of-order across concurrent transactions, causing `/sync/pull?cursor=...` to skip changes committed slightly later with a lower ID. Locking the per-company counter guarantees monotonically visible commit order per company without cross-company contention.

### ADR-004: Dual PDF Strategy (Draft Offline vs. Canonical Server-Side)
- **Decision:** Use `jsPDF` (with bundled Noto Sans / Roboto font containing the `₹` U+20B9 glyph) for offline `DRAFT`-watermarked preview/download; use a deterministic server-side PDF generator (OpenPDF / Flying Saucer with bundled font) for official issued quotations and finalized tax invoices.
- **Rationale:** Prevents client clock/DOM tampering on official documents and guarantees immutable issued snapshots (`issued_snapshot_json`).

### ADR-005: Exact Decimal Monetary Arithmetic
- **Decision:** Store `NUMERIC(14,2)` in PostgreSQL, process with `BigDecimal` in Java, serialize monetary fields as decimal strings in JSON, and compute client-side previews with `decimal.js`.
- **Rationale:** Eliminates IEEE-754 binary floating-point rounding drift between browser and server.

### ADR-006: Single-Leader Tab Sync & Conflict Policy
- **Decision:** Use Web Locks API (`navigator.locks`) with an IndexedDB lease fallback so only one browser tab executes sync loops. Reject last-write-wins for status/financial mutations; surface explicit conflict UI when `baseVersion != serverVersion`.
- **Rationale:** Prevents duplicate outbox pushes across tabs and avoids silent financial data loss.

### ADR-007: Local Java Toolchain Alignment
- **Decision:** Target Java 21 bytecode (`<java.version>21</java.version>`). Since `JAVA_HOME` on the dev machine currently points to JDK 17 (with JDK 25.0.2 LTS also present), Sprint 1 requires switching `JAVA_HOME` to JDK 21 LTS (recommended) or JDK 25 LTS with `--release 21`.
- **Rationale:** Spring Boot 3.4+ / 4.0 requires Java 17/21+ and project spec mandates Java 21 LTS.

---

## Part B: Open Commercial & Business Decisions (Confirmation Matrix)

| ID | Topic | Proposed V1 Safe Default | Blocking For | Client / Accountant Confirmation Needed |
|---|---|---|---|---|
| **BD-01** | **Users, Devices & Roles** | 4 roles (`ADMIN`, `SALES`, `OPERATIONS`, `ACCOUNTS`), small team (<15 users), admin provisions accounts. | Sprint 2 RBAC finalization | Confirm exact user count, devices (phones/laptops), and which roles each staff member gets. |
| **BD-02** | **Taxation & Rounding Rules** | Configurable CGST+SGST vs. IGST; line-level GST%; `site_visit_taxable = FALSE` (matching sample fixture `1,562.00`); `HALF_UP` to 2 decimals. | **Sprint 6 / Live Billing (Hard Blocker)** | Accountant must confirm taxability of site visit/transport charges, discount treatment (pre-tax vs. post-tax), HSN/SAC codes, and rounding mode. |
| **BD-03** | **Official Document Numbering** | Indian FY (`Apr–Mar`); Quote `ZTSS/{FY}/{seq}`, Ref `ZTSS/IC/{FY}/{seq}`, WO `ZTSS/WO/{FY}/{seq}`, Invoice `ZTSS/INV/{FY}/{seq}`. | **Sprint 3/6 Go-Live** | Confirm last issued Quotation number (`101`?) and exact approved prefixes for Work Orders and Tax Invoices. |
| **BD-04** | **Work Order & Invoice Templates** | Proposed branded navy/gold/ivory templates derived from Quotation PDF. | **Sprint 6 UAT** | Client must approve proposed Work Order & Invoice layouts or provide existing formats. |
| **BD-05** | **Workflow Cardinality & Direct Orders** | 1 Quotation -> max 1 Work Order -> max 1 Final Invoice; partial completions & partial/advance payments allowed; no direct Work Order without Quotation in V1. | Sprint 4/6 | Confirm if direct orders without quotes or milestone partial invoices are needed in V1. |
| **BD-06** | **Overpayments, Refunds & Void/Credit Notes** | Block over-allocation; issued invoices cannot be deleted (`VOID` status only); no credit-note module in V1 unless required. | Sprint 6 | Confirm statutory correction workflow (Credit Note vs. Void + Reissue) with accountant. |
| **BD-07** | **Offline Access Policy & TTL** | Trusted device session valid for 7 days offline (configurable); inactivity lock after 30 min; online required for login & official issuance. | Sprint 7 | Confirm acceptable offline window and role restriction for field technicians. |
| **BD-08** | **Official Brand Assets & Bank/UPI Details** | Placeholder/synthetic data in repo & tests; client uploads real logo, signature, bank account, UPI QR via Settings in private production env. | Pre-Production | Client provides approved assets securely; never commit to Git. |
| **BD-09** | **Data Migration / Legacy Registers** | Clean start (zero legacy Excel import in V1). | Post-P0 / Pre-Launch | Confirm if historical clients/open quotes need one-time CSV import. |
| **BD-10** | **Hosting, Backups & RPO/RTO** | Docker Compose on single VPS/cloud VM + daily encrypted automated PostgreSQL + file volume backups (target RPO 24h, RTO 4h). | **Sprint 9 / Deployment** | Confirm hosting provider, budget approval, domain/SSL, and backup retention period. |
| **BD-11** | **P1 Scope (Catalogue / Certificates / Reports)** | Small synthetic instrument seed allowed for usability; full catalogue, lab tracking, and CSV reports deferred to Sprint 8 only if P0 is on track. | Sprint 8 | Confirm priority among P1 items after Sprint 6 review. |
