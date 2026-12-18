# ZIVANTA CRM — Test Plan & Acceptance Matrix

**Version:** 1.0 (Sprint 0 Baseline)  
**Test Policy:** Zero mocked-only claims. Features are marked done only after real automated tests run against PostgreSQL / IndexedDB / browser contexts and pass. Use synthetic demo data exclusively.

---

## 1. Test Pyramid & Tooling

| Layer | Framework / Runtime | Scope | Execution Trigger |
|---|---|---|---|
| **Backend Unit** | JUnit 5 + Mockito + AssertJ | `BigDecimal` tax/discount/rounding engine, state machine transitions, FY numbering formatters, RBAC permission evaluators, idempotency hash verification. | Every commit / Maven `test` |
| **Backend Integration** | Spring Boot Test + **Testcontainers (PostgreSQL)** | Flyway migrations, unique constraints, `SELECT ... FOR UPDATE` concurrent document numbering, transaction rollbacks, `change_feed` commit ordering, tenant isolation (`403` cross-company), private attachment access. | Every PR / Sprint exit (`verify`) |
| **Frontend Unit & Component** | Vitest + React Testing Library + `fake-indexeddb` | `decimal.js` quotation calculation parity, Zod form validation, Dexie schema & atomic outbox writes, sync backoff/conflict state machine, role-guarded components. | Every commit / `npm test` |
| **End-to-End & Two-Device Offline** | **Playwright** (Chromium; two isolated browser contexts) | Full 6-stage online workflow, PDF generation, offline create/reload/reconnect/retry, two-context cross-device sync & conflict resolution, responsive viewports (`360x800`, `390x844`, `768x1024`, `1024x768`, `1440x900`). | Sprint gates & CI E2E job |
| **Accessibility & Quality** | `@axe-core/playwright` + keyboard navigation audit | WCAG 2.2 AA contrast, form labels, focus rings, reduced motion, zero horizontal scroll at `360px`. | Sprint 2, Sprint 8, Sprint 9 |
| **Backup & Restore Drill** | Shell/PowerShell script + isolated Postgres container | `pg_dump` + attachment volume archive restored into a clean DB/volume and verified via API read checks. | Sprint 9 Gate |

---

## 2. Mandatory Acceptance Test Matrix (A01–A22)

| ID | Scenario | Concrete Verification Method | Pass Criteria | Target Sprint |
|---|---|---|---|---|
| **A01** | Complete online 6-stage workflow | Playwright E2E | Client -> Quote -> Accept/Convert -> PO -> Schedule -> Completion -> Invoice Draft -> Finalize -> Payment & Balance = 0; no re-entry of approved data. | S6 |
| **A02** | Quotation sample fixture | JUnit 5 + Vitest + Playwright | 2x Pressure Gauge @ `450.00` = `900.00`, CGST 9% `81.00`, SGST 9% `81.00`, Discount `0.00`, Site Visit `500.00` -> Total `1,562.00`; `70/30` split = `1,093.40` / `468.60`. | S3 |
| **A03** | Multiple items, tax modes, discounts | JUnit 5 + Integration | Intra-state CGST+SGST vs. inter-state IGST; negative qty/rate/invalid discount rejected (`400`/`422`); server recalculation rejects tampered totals. | S3 |
| **A04** | Quotation PDF fidelity | Playwright + PDF text/visual check | Brand navy/gold/ivory layout, `₹` glyph renders, page breaks clean, `DRAFT` watermark when unissued, zero real client PII in fixtures. | S3 |
| **A05** | Offline fresh app reopen | Playwright `setOffline(true)` + reload | Installed/cached app shell loads `< 2s` target (reported with env conditions); cached records readable within offline TTL policy. | S1 / S7 |
| **A06** | Offline create drafts | Playwright offline + IndexedDB inspection | Creating client, quotation draft, schedule, completion offline persists in Dexie + outbox across page reload/close-reopen. | S1 / S7 |
| **A07** | Reconnect Device A then pull Device B | Playwright 2-context E2E | Context A syncs outbox on reconnect; Context B pulls via `/sync/pull` and sees canonical records with zero duplicates. | S1 / S7 |
| **A08** | Network drop after commit before response | Playwright route abort on first response + retry | Client retries same `operationId`; server `sync_operations` returns original result; no duplicate order/invoice/payment created. | S1 / S7 |
| **A09** | Concurrent edit conflict (2 devices) | Playwright 2-context E2E | Device A pushes v1->v2; Device B pushes stale `baseVersion: 1` -> `CONFLICT` surfaced visibly in Sync Centre; resolution audited; no silent overwrite. | S1 / S7 |
| **A10** | Concurrent official document issuance | JUnit ExecutorService + Testcontainers | 10 concurrent threads finalizing/issuing assign unique sequential numbers; repeat finalize with same idempotency key returns identical invoice. | S3 / S6 |
| **A11** | Offline finalization guard | Playwright offline + UI/API check | Draft creation works offline; official Quote Issue / Invoice Finalize disabled with clear message; server rejects if attempted. | S3 / S6 |
| **A12** | Offline attachment & quota failure | Playwright + Vitest simulated `QuotaExceededError` | Attachment stays queued across reload; quota/upload error visible; resumes cleanly on retry; server validates MIME/size. | S5 / S7 |
| **A13** | Expired / revoked session handling | Playwright + Integration | Server returns `401` on expired cookie; sync pauses without dropping queued operations; re-login resumes sync smoothly. | S2 / S7 |
| **A14** | Cross-company & role access denial | Spring MockMvc / Testcontainers | Cross-company reads/writes/attachments/sync return `403`/`404`; `OPERATIONS` cannot finalize invoices or edit company settings. | S2–S7 |
| **A15** | Partial completion, advance & partial payment | Integration + Playwright | Multiple partial completions track remaining qty; advance recorded before invoice, allocated later; over-allocation rejected; status transitions `UNPAID` -> `PARTIAL` -> `PAID`. | S5 / S6 |
| **A16** | Issued document snapshot immutability | Integration + PDF check | Editing client address or company terms after issuing Quote/Invoice does not alter previously issued PDF content. | S3 / S6 |
| **A17** | Mobile & desktop responsive UX | Playwright multi-viewport + axe-core | Zero horizontal overflow at `360px` & `390px`; `>=44px` touch targets on primary mobile controls; keyboard tab order works on desktop. | S2–S8 |
| **A18** | Service worker upgrade with unsynced queue | Playwright SW version bump test | Active SW update preserves IndexedDB records and outbox queue; Dexie schema migration completes cleanly. | S7 |
| **A19** | Backup & restore verification | Automated script + Testcontainers/Docker | Full DB + attachments backup restored into fresh instance; row counts, PDFs, and checksums match pre-backup state. | S9 |
| **A20** | Empty workspace & error states | Playwright clean DB + mocked 500 | New company shows zero fake stats and clear empty CTAs; failed API calls show actionable retry states. | S2, S8 |
| **A21** | Change-feed concurrency & pagination | Testcontainers parallel writes + `/sync/pull` | Concurrent commits never skip `company_change_seq`; small `limit=2` pagination + interrupted pull resumes with zero lost updates or tombstones. | S1 / S7 |
| **A22** | Logout & account switch isolation | Playwright multi-user E2E | Unsynced queue triggers explicit warning on logout; switching user uses separate IndexedDB namespace with zero cross-account leakage. | S2 / S7 |
