# Zivanta CRM REST API Reference

Base URL: `/api/v1` (cookie session auth `ZIVANTA_SESSION` + CSRF token header `X-XSRF-TOKEN` via `/api/v1/auth/csrf`).

## Authentication & Tenancy
Every authenticated request resolves `UserPrincipal` (`companyId`, `userId`, `roles`). Tenant scoping is enforced server-side from the authenticated session; cross-company access returns `404` or `403`.

- `GET /api/v1/auth/csrf` — Issues `XSRF-TOKEN` cookie.
- `POST /api/v1/auth/login` — Body `{ "email", "password" }`. Rate-limited; resets session.
- `POST /api/v1/auth/logout` — Invalidates session and clears `ZIVANTA_SESSION`.
- `GET /api/v1/auth/me` — Returns current `AuthUser` and `offlinePolicy.maxOfflineHours`.
- `POST /api/v1/auth/change-password` — Body `{ "currentPassword", "newPassword" }`.

## Settings, Users & Dashboard
- `GET /api/v1/settings/company` — Company details, GSTIN, state code, UPI ID, bank metadata, terms defaults, advance/balance %, FY start month, `offlineSessionTtlHours`.
- `PATCH /api/v1/settings/company` (`ADMIN`) — Version-checked update.
- `GET /api/v1/users` (`ADMIN`) / `POST /api/v1/users` (`ADMIN`) / `PATCH /api/v1/users/{id}` (`ADMIN`).
- `GET /api/v1/dashboard/summary?from=YYYY-MM-DD&to=YYYY-MM-DD` — Real counts (`activeClients`, `archivedClients`, `pendingQuotations`, `activeWorkOrders`, `upcomingSchedules`), INR totals (`billedTotalInr`, `receivedTotalInr`, `outstandingTotalInr`), and recent audit events.
- `GET /api/v1/pipeline` — Returns unified 6-stage pipeline cards (`QUOTATION_DRAFT`, `QUOTATION_SENT`, `ORDER_OPEN`, `SCHEDULED`, `COMPLETED`, `BILLED`). Each item appears at most once with its valid next action.

## Clients
- `GET /api/v1/clients?status=ACTIVE|ARCHIVED&search=...&page=0&size=50`
- `GET /api/v1/clients/{id}` / `GET /api/v1/clients/{id}/timeline`
- `POST /api/v1/clients` (`ADMIN`, `SALES`)
- `PATCH /api/v1/clients/{id}` (`ADMIN`, `SALES`) — Requires `version`.
- `POST /api/v1/clients/{id}/archive` (`ADMIN`, `SALES`) — Requires `version`.

## Quotations
- `GET /api/v1/quotations?status=...&clientId=...&search=...`
- `GET /api/v1/quotations/{id}`
- `POST /api/v1/quotations` (`ADMIN`, `SALES`) — Creates `DRAFT`; server recalculates line totals, GST (`INTRA_STATE`, `INTER_STATE`, `EXEMPT`), and rejects manipulated `expectedTotal`.
- `PATCH /api/v1/quotations/{id}` (`ADMIN`, `SALES`) — Edits `DRAFT` only with optimistic `version`.
- `POST /api/v1/quotations/{id}/issue` (`ADMIN`, `SALES`) — Online-only; allocates `ZTSS/{FY}/{seq}` and freezes immutable `issuedSnapshot`.
- `POST /api/v1/quotations/{id}/accept` (`ADMIN`, `SALES`) — Transitions `SENT` → `ACCEPTED`.
- `POST /api/v1/quotations/{id}/reject` (`ADMIN`, `SALES`) — Transitions `SENT` → `REJECTED`.
- `POST /api/v1/quotations/{id}/revise` (`ADMIN`, `SALES`) — Clones into `DRAFT` revision (`revisionNo + 1`, marks parent `SUPERSEDED`).
- `GET /api/v1/quotations/{id}/pdf` — Streams OpenPDF document using `NotoSans` (`₹`). Uses immutable snapshot when issued, or applies `DRAFT` watermark.

## Work Orders, Purchase Orders, Attachments, Schedules & Completions
- `POST /api/v1/quotations/{id}/convert` (`ADMIN`, `SALES`) — Idempotent 1:1 conversion from `ACCEPTED` quotation to `WorkOrderDto` (`ZTSS/WO/{FY}/{seq}`).
- `GET /api/v1/work-orders` / `GET /api/v1/work-orders/{id}` / `PATCH /api/v1/work-orders/{id}` (`ADMIN`, `SALES`, `OPERATIONS`).
- `POST /api/v1/work-orders/{id}/purchase-orders` (`ADMIN`, `SALES`, `ACCOUNTS`).
- `POST /api/v1/attachments` (multipart: `entityType`, `entityId`, `file` ≤ 15 MB) — Private disk storage with SHA-256 verification.
- `GET /api/v1/attachments?entityType=...&entityId=...` & `GET /api/v1/attachments/{id}` (company-scoped download).
- `GET /api/v1/schedules?workOrderId=...&status=...` / `POST /api/v1/schedules` / `PATCH /api/v1/schedules/{id}` (requires `rescheduleReason` when time changes).
- `GET /api/v1/work-orders/{id}/completions` / `POST /api/v1/work-orders/{id}/completions` (`ADMIN`, `SALES`, `OPERATIONS`). Supports partial quantities; `COMPLETED` requires full item completion and `checklistPassed = true`.

## Billing & Payments
- `GET /api/v1/invoices` / `GET /api/v1/invoices/{id}`
- `POST /api/v1/invoices` (`ADMIN`, `ACCOUNTS`, `SALES`) — Creates active `DRAFT` invoice against non-cancelled Work Order (max 1 active non-VOID invoice per Work Order).
- `PATCH /api/v1/invoices/{id}` (`ADMIN`, `ACCOUNTS`) — Updates `DRAFT` invoice items/charges with version check.
- `POST /api/v1/invoices/{id}/finalize` (`ADMIN`, `ACCOUNTS`) — Online-only (`PESSIMISTIC_WRITE`); assigns `ZTSS/INV/{FY}/{seq}` and freezes `issuedSnapshot`. Simultaneous finalize requests allow 1 winner and return `409` to duplicates.
- `POST /api/v1/invoices/{id}/void` (`ADMIN`, `ACCOUNTS`) — Voids invoice with mandatory `reason`.
- `GET /api/v1/invoices/{id}/pdf` — Streams OpenPDF Proposed Tax Invoice (with `DRAFT` / `VOID` watermark when applicable).
- `GET /api/v1/payments` / `GET /api/v1/payments/{id}`
- `POST /api/v1/payments` (`ADMIN`, `ACCOUNTS`, `SALES`) — Records advance or direct payment in INR (`UPI`, `NEFT_RTGS`, `BANK_TRANSFER`, `CHEQUE`, `CASH`).
- `POST /api/v1/payments/{id}/allocate` (`ADMIN`, `ACCOUNTS`) — Locks both payment and invoice rows; rejects over-allocation (`409`).
- `POST /api/v1/payments/{id}/void` (`ADMIN`, `ACCOUNTS`) — Voids payment with reason and updates linked invoice derived payment status (`UNPAID`, `PARTIAL`, `PAID`, `OVERDUE`, `VOID`).

## Offline Sync
- `GET /api/v1/sync/status` — Reachability probe.
- `POST /api/v1/sync/push` — Idempotent `operationId` batch mutation processor (`CLIENT`, `QUOTATION`, `WORK_ORDER`, `SCHEDULE`, `COMPLETION`, `INVOICE` drafts, `PAYMENT` provisional creates). Rejects offline official issuance/finalization.
- `GET /api/v1/sync/pull?cursor=0&limit=100` — Incremental tenant change-feed cursor sync.
