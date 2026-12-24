# ZIVANTA CRM — Initial Entity-Relationship Diagram (ERD) & Schema Specification

**Version:** 1.0 (Sprint 0 Baseline)  
**Database:** PostgreSQL 16/17 LTS | **Migrations:** Flyway (`backend/src/main/resources/db/migration/`)  
**Monetary Precision:** `NUMERIC(14, 2)` for currency amounts (INR), `NUMERIC(12, 3)` for quantities, `NUMERIC(5, 2)` for tax percentages.  
**Timestamps:** `TIMESTAMPTZ` (UTC stored; business dates `DATE` evaluated in `Asia/Kolkata` by default).  

---

## 1. Visual ERD

```mermaid
erDiagram
  COMPANIES ||--|| COMPANY_SETTINGS : configures
  COMPANIES ||--o{ USERS : employs
  USERS ||--o{ USER_ROLES : assigned
  ROLES ||--o{ USER_ROLES : grants

  COMPANIES ||--o{ CLIENTS : owns
  CLIENTS ||--o{ CLIENT_CONTACTS : has
  CLIENTS ||--o{ CLIENT_ADDRESSES : has
  CLIENTS ||--o{ QUOTATIONS : receives

  QUOTATIONS ||--|{ QUOTATION_ITEMS : contains
  QUOTATIONS ||--o{ QUOTATION_REVISIONS : snapshots
  QUOTATIONS ||--o| WORK_ORDERS : converts_to

  COMPANIES ||--o{ WORK_ORDERS : manages
  WORK_ORDERS ||--|{ WORK_ORDER_ITEMS : scopes
  WORK_ORDERS ||--o{ PURCHASE_ORDERS : references
  WORK_ORDERS ||--o{ SCHEDULES : schedules
  WORK_ORDERS ||--o{ COMPLETIONS : records
  COMPLETIONS ||--|{ COMPLETION_ITEMS : verifies

  WORK_ORDERS ||--o| INVOICES : bills
  INVOICES ||--|{ INVOICE_ITEMS : contains
  WORK_ORDERS ||--o{ PAYMENTS : receives
  PAYMENTS ||--o{ PAYMENT_ALLOCATIONS : allocates
  INVOICES ||--o{ PAYMENT_ALLOCATIONS : settles

  COMPANIES ||--o{ DOCUMENT_SEQUENCES : numbers
  COMPANIES ||--o{ ATTACHMENTS : stores
  COMPANIES ||--o{ SYNC_OPERATIONS : deduplicates
  COMPANIES ||--o{ CHANGE_FEED : orders
  COMPANIES ||--o{ AUDIT_LOGS : audits
```

---

## 2. Core Schema Design & Constraints

### 2.1 Tenancy, Identity & Settings

| Table | Key Columns & Types | Constraints & Indexes |
|---|---|---|
| `companies` | `id UUID PK`, `code VARCHAR(32) UNIQUE`, `legal_name VARCHAR(200) NOT NULL`, `trade_name VARCHAR(200)`, `status VARCHAR(20) NOT NULL`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ` | Single-company workspace in V1; `company_id` enforced on every business table. |
| `company_settings` | `company_id UUID PK FK(companies)`, `gstin VARCHAR(15)`, `state_code VARCHAR(2)`, `address_line TEXT`, `email VARCHAR(150)`, `phone VARCHAR(60)`, `bank_details_json JSONB`, `upi_id VARCHAR(100)`, `default_terms_text TEXT`, `default_payment_terms_text TEXT`, `quote_validity_days INT DEFAULT 30`, `advance_pct NUMERIC(5,2) DEFAULT 70.00`, `balance_pct NUMERIC(5,2) DEFAULT 30.00`, `fy_start_month SMALLINT DEFAULT 4`, `site_visit_taxable BOOLEAN DEFAULT FALSE`, `rounding_mode VARCHAR(20) DEFAULT 'HALF_UP'`, `offline_session_ttl_hours INT DEFAULT 168`, `version BIGINT NOT NULL DEFAULT 0`, `updated_at TIMESTAMPTZ` | Sensitive bank/UPI details configurable via Settings UI only (never seeded with real client secrets in repo). |
| `users` | `id UUID PK`, `company_id UUID NOT NULL FK`, `email VARCHAR(150) NOT NULL`, `full_name VARCHAR(120) NOT NULL`, `password_hash VARCHAR(255) NOT NULL`, `active BOOLEAN NOT NULL DEFAULT TRUE`, `locked_until TIMESTAMPTZ`, `version BIGINT DEFAULT 0`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ` | `UNIQUE(company_id, lower(email))` (functional index); password hashed via BCrypt/Argon2. |
| `roles` / `user_roles` | `roles(id UUID PK, code VARCHAR(30) UNIQUE, name VARCHAR(60))`; `user_roles(user_id UUID FK, role_id UUID FK, PK(user_id, role_id))` | Seeded roles: `ADMIN`, `SALES`, `OPERATIONS`, `ACCOUNTS`. |

### 2.2 Clients

| Table | Key Columns & Types | Constraints & Indexes |
|---|---|---|
| `clients` | `id UUID PK`, `company_id UUID NOT NULL FK`, `name VARCHAR(200) NOT NULL`, `gstin VARCHAR(15)`, `state_code VARCHAR(2)`, `status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'`, `notes TEXT`, `version BIGINT NOT NULL DEFAULT 0`, `created_by UUID`, `updated_by UUID`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ`, `archived_at TIMESTAMPTZ` | `CHECK (status IN ('ACTIVE','ARCHIVED'))`; `IDX(company_id, status, name)`. |
| `client_contacts` | `id UUID PK`, `company_id UUID NOT NULL`, `client_id UUID NOT NULL`, `name VARCHAR(120) NOT NULL`, `designation VARCHAR(80)`, `email VARCHAR(150)`, `phone VARCHAR(40)`, `is_primary BOOLEAN DEFAULT FALSE`, `version BIGINT DEFAULT 0`, `deleted_at TIMESTAMPTZ` | Composite FK `(company_id, client_id) REFERENCES clients(company_id, id)` (`UNIQUE(company_id, id)` on `clients`). |
| `client_addresses` | `id UUID PK`, `company_id UUID NOT NULL`, `client_id UUID NOT NULL`, `address_type VARCHAR(20) NOT NULL`, `line1 VARCHAR(200) NOT NULL`, `line2 VARCHAR(200)`, `city VARCHAR(80)`, `state VARCHAR(80)`, `state_code VARCHAR(2)`, `pincode VARCHAR(12)`, `is_default BOOLEAN DEFAULT FALSE`, `version BIGINT DEFAULT 0`, `deleted_at TIMESTAMPTZ` | `CHECK (address_type IN ('BILLING','SERVICE','BOTH'))`; composite FK to `clients`. |

### 2.3 Quotations & Revisions

| Table | Key Columns & Types | Constraints & Indexes |
|---|---|---|
| `quotations` | `id UUID PK`, `company_id UUID NOT NULL`, `client_id UUID NOT NULL`, `quote_number VARCHAR(50)`, `reference_code VARCHAR(50)`, `service_title VARCHAR(160) NOT NULL`, `status VARCHAR(20) NOT NULL`, `quote_date DATE NOT NULL`, `valid_till DATE NOT NULL`, `tax_mode VARCHAR(20) NOT NULL`, `subtotal_amount NUMERIC(14,2) NOT NULL`, `cgst_amount NUMERIC(14,2) NOT NULL DEFAULT 0`, `sgst_amount NUMERIC(14,2) NOT NULL DEFAULT 0`, `igst_amount NUMERIC(14,2) NOT NULL DEFAULT 0`, `discount_amount NUMERIC(14,2) NOT NULL DEFAULT 0`, `site_visit_charges NUMERIC(14,2) NOT NULL DEFAULT 0`, `total_amount NUMERIC(14,2) NOT NULL`, `prepared_by UUID`, `created_by UUID`, `terms_snapshot TEXT`, `payment_terms_snapshot TEXT`, `issued_snapshot_json JSONB`, `parent_quotation_id UUID`, `revision_no INT NOT NULL DEFAULT 1`, `version BIGINT NOT NULL DEFAULT 0`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ` | `UNIQUE(company_id, quote_number) WHERE quote_number IS NOT NULL`; `CHECK (status IN ('DRAFT','SENT','ACCEPTED','REJECTED','EXPIRED','SUPERSEDED','CONVERTED'))`; `CHECK (subtotal_amount >= 0 AND discount_amount >= 0 AND site_visit_charges >= 0 AND total_amount >= 0)`; `IDX(company_id, status, quote_date)`. |
| `quotation_items` | `id UUID PK`, `company_id UUID NOT NULL`, `quotation_id UUID NOT NULL`, `line_no INT NOT NULL`, `description VARCHAR(500) NOT NULL`, `hsn_sac VARCHAR(20)`, `qty NUMERIC(12,3) NOT NULL`, `unit VARCHAR(20) DEFAULT 'NOS'`, `unit_rate NUMERIC(14,2) NOT NULL`, `gst_rate NUMERIC(5,2) NOT NULL`, `line_amount NUMERIC(14,2) NOT NULL`, `tax_amount NUMERIC(14,2) NOT NULL`, `line_total NUMERIC(14,2) NOT NULL` | `CHECK (qty > 0 AND unit_rate >= 0 AND gst_rate >= 0)`; `UNIQUE(quotation_id, line_no)`. |
| `quotation_revisions` | `id UUID PK`, `company_id UUID NOT NULL`, `quotation_id UUID NOT NULL`, `revision_no INT NOT NULL`, `snapshot_json JSONB NOT NULL`, `created_by UUID`, `created_at TIMESTAMPTZ NOT NULL` | Immutable audit/snapshot history for every `SENT`/`ACCEPTED`/`SUPERSEDED` revision. |

### 2.4 Work Orders, Customer POs, Schedules & Completions

| Table | Key Columns & Types | Constraints & Indexes |
|---|---|---|
| `work_orders` | `id UUID PK`, `company_id UUID NOT NULL`, `client_id UUID NOT NULL`, `quotation_id UUID`, `order_number VARCHAR(50)`, `job_type VARCHAR(20) NOT NULL`, `title VARCHAR(200) NOT NULL`, `status VARCHAR(30) NOT NULL`, `assigned_to UUID`, `due_date DATE`, `cancel_reason TEXT`, `quotation_snapshot_json JSONB`, `version BIGINT NOT NULL DEFAULT 0`, `created_by UUID`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ` | `UNIQUE(company_id, quotation_id) WHERE quotation_id IS NOT NULL` (enforces 1:1 conversion in V1); `UNIQUE(company_id, order_number) WHERE order_number IS NOT NULL`; `CHECK (job_type IN ('SERVICE','SUPPLY','MIXED'))`; `CHECK (status IN ('OPEN','SCHEDULED','IN_PROGRESS','PARTIALLY_COMPLETED','COMPLETED','CANCELLED'))`. |
| `work_order_items` | `id UUID PK`, `company_id UUID NOT NULL`, `work_order_id UUID NOT NULL`, `quotation_item_id UUID`, `line_no INT NOT NULL`, `description VARCHAR(500) NOT NULL`, `ordered_qty NUMERIC(12,3) NOT NULL`, `completed_qty NUMERIC(12,3) NOT NULL DEFAULT 0`, `unit_rate NUMERIC(14,2) NOT NULL`, `gst_rate NUMERIC(5,2) NOT NULL` | `CHECK (completed_qty >= 0 AND completed_qty <= ordered_qty)`. |
| `purchase_orders` | `id UUID PK`, `company_id UUID NOT NULL`, `work_order_id UUID NOT NULL`, `po_number VARCHAR(80) NOT NULL`, `po_date DATE`, `po_amount NUMERIC(14,2)`, `attachment_id UUID`, `notes TEXT`, `created_by UUID`, `created_at TIMESTAMPTZ` | Incoming customer-issued PO reference only. |
| `schedules` | `id UUID PK`, `company_id UUID NOT NULL`, `work_order_id UUID NOT NULL`, `schedule_type VARCHAR(20) NOT NULL`, `status VARCHAR(20) NOT NULL`, `planned_start TIMESTAMPTZ NOT NULL`, `planned_end TIMESTAMPTZ`, `assigned_to UUID`, `location_text TEXT`, `reschedule_reason TEXT`, `reschedule_count INT NOT NULL DEFAULT 0`, `version BIGINT NOT NULL DEFAULT 0`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ` | `CHECK (schedule_type IN ('WORK','SITE_VISIT','DELIVERY'))`; `CHECK (status IN ('PLANNED','IN_PROGRESS','DONE','CANCELLED'))`; `IDX(company_id, planned_start, status)`. |
| `completions` | `id UUID PK`, `company_id UUID NOT NULL`, `work_order_id UUID NOT NULL`, `completion_date DATE NOT NULL`, `checklist_json JSONB NOT NULL`, `checklist_passed BOOLEAN NOT NULL DEFAULT FALSE`, `notes TEXT`, `recorded_by UUID`, `version BIGINT NOT NULL DEFAULT 0`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ` | Multiple partial completion records allowed per order; full completion requires `checklist_passed = TRUE`. |
| `completion_items` | `id UUID PK`, `company_id UUID NOT NULL`, `completion_id UUID NOT NULL`, `work_order_item_id UUID NOT NULL`, `qty_completed NUMERIC(12,3) NOT NULL` | `CHECK (qty_completed > 0)`. |

### 2.5 Billing & Payment Ledger

| Table | Key Columns & Types | Constraints & Indexes |
|---|---|---|
| `invoices` | `id UUID PK`, `company_id UUID NOT NULL`, `work_order_id UUID NOT NULL`, `client_id UUID NOT NULL`, `invoice_number VARCHAR(50)`, `status VARCHAR(20) NOT NULL`, `invoice_date DATE`, `due_date DATE`, `tax_mode VARCHAR(20) NOT NULL`, `subtotal_amount NUMERIC(14,2) NOT NULL`, `cgst_amount NUMERIC(14,2) NOT NULL DEFAULT 0`, `sgst_amount NUMERIC(14,2) NOT NULL DEFAULT 0`, `igst_amount NUMERIC(14,2) NOT NULL DEFAULT 0`, `discount_amount NUMERIC(14,2) NOT NULL DEFAULT 0`, `site_visit_charges NUMERIC(14,2) NOT NULL DEFAULT 0`, `total_amount NUMERIC(14,2) NOT NULL`, `issued_snapshot_json JSONB`, `issued_at TIMESTAMPTZ`, `issued_by UUID`, `void_reason TEXT`, `version BIGINT NOT NULL DEFAULT 0`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ` | `UNIQUE(company_id, work_order_id) WHERE status <> 'VOID'` (1 active invoice per order in V1); `UNIQUE(company_id, invoice_number) WHERE invoice_number IS NOT NULL`; `CHECK (status IN ('DRAFT','ISSUED','VOID'))`; payment status (`UNPAID`,`PARTIAL`,`PAID`,`OVERDUE`) derived dynamically via allocations and `due_date`. |
| `invoice_items` | `id UUID PK`, `company_id UUID NOT NULL`, `invoice_id UUID NOT NULL`, `line_no INT NOT NULL`, `description VARCHAR(500) NOT NULL`, `hsn_sac VARCHAR(20)`, `qty NUMERIC(12,3) NOT NULL`, `unit_rate NUMERIC(14,2) NOT NULL`, `gst_rate NUMERIC(5,2) NOT NULL`, `line_amount NUMERIC(14,2) NOT NULL`, `tax_amount NUMERIC(14,2) NOT NULL`, `line_total NUMERIC(14,2) NOT NULL` | Immutable once `invoices.status = 'ISSUED'`. |
| `payments` | `id UUID PK`, `company_id UUID NOT NULL`, `client_id UUID NOT NULL`, `work_order_id UUID`, `amount NUMERIC(14,2) NOT NULL`, `currency VARCHAR(3) NOT NULL DEFAULT 'INR'`, `payment_date DATE NOT NULL`, `method VARCHAR(30) NOT NULL`, `reference_no VARCHAR(100)`, `status VARCHAR(20) NOT NULL DEFAULT 'RECORDED'`, `is_advance BOOLEAN NOT NULL DEFAULT FALSE`, `notes TEXT`, `version BIGINT NOT NULL DEFAULT 0`, `recorded_by UUID`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ` | `CHECK (amount > 0)`; `CHECK (currency = 'INR')`; `CHECK (status IN ('RECORDED','VOIDED'))`. Never stores mutable balance. |
| `payment_allocations` | `id UUID PK`, `company_id UUID NOT NULL`, `payment_id UUID NOT NULL`, `invoice_id UUID NOT NULL`, `allocated_amount NUMERIC(14,2) NOT NULL`, `allocated_at TIMESTAMPTZ NOT NULL`, `allocated_by UUID` | `CHECK (allocated_amount > 0)`; service-level row locking prevents sum of allocations exceeding `payment.amount` or `invoice.total_amount`. |

### 2.6 Infrastructure: Numbering, Attachments, Sync & Audit

| Table | Key Columns & Types | Constraints & Indexes |
|---|---|---|
| `document_sequences` | `id UUID PK`, `company_id UUID NOT NULL`, `doc_type VARCHAR(20) NOT NULL`, `financial_year VARCHAR(10) NOT NULL`, `prefix VARCHAR(30) NOT NULL`, `next_seq BIGINT NOT NULL`, `padding INT NOT NULL DEFAULT 3` | `UNIQUE(company_id, doc_type, financial_year)`; locked with `SELECT ... FOR UPDATE` inside issuance transaction. |
| `attachments` | `id UUID PK`, `company_id UUID NOT NULL`, `entity_type VARCHAR(30) NOT NULL`, `entity_id UUID NOT NULL`, `original_filename VARCHAR(255) NOT NULL`, `storage_key VARCHAR(500) NOT NULL`, `mime_type VARCHAR(120) NOT NULL`, `size_bytes BIGINT NOT NULL`, `sha256 CHAR(64) NOT NULL`, `uploaded_by UUID`, `created_at TIMESTAMPTZ` | `IDX(company_id, entity_type, entity_id)`; stored in private storage path, served only after company/role authorization. |
| `sync_operations` | `id UUID PK`, `company_id UUID NOT NULL`, `user_id UUID NOT NULL`, `operation_id UUID NOT NULL`, `device_id VARCHAR(80)`, `entity_type VARCHAR(40) NOT NULL`, `entity_id UUID NOT NULL`, `action VARCHAR(30) NOT NULL`, `payload_sha256 CHAR(64) NOT NULL`, `status VARCHAR(20) NOT NULL`, `response_json JSONB NOT NULL`, `created_at TIMESTAMPTZ NOT NULL` | `UNIQUE(company_id, operation_id)`; enforces idempotent retry and rejects payload tampering for an existing key. |
| `change_feed` | `change_seq BIGSERIAL PK`, `company_id UUID NOT NULL`, `entity_type VARCHAR(40) NOT NULL`, `entity_id UUID NOT NULL`, `op_type VARCHAR(20) NOT NULL`, `entity_version BIGINT NOT NULL`, `payload_json JSONB`, `tombstone BOOLEAN NOT NULL DEFAULT FALSE`, `occurred_at TIMESTAMPTZ NOT NULL` | Per-company gap-safe ordering: `company_change_seq BIGINT NOT NULL` assigned via locked counter row per company inside commit transaction! `UNIQUE(company_id, company_change_seq)`. |
| `audit_logs` | `id UUID PK`, `company_id UUID NOT NULL`, `actor_user_id UUID`, `action VARCHAR(60) NOT NULL`, `entity_type VARCHAR(40) NOT NULL`, `entity_id UUID`, `summary_json JSONB`, `created_at TIMESTAMPTZ NOT NULL` | Append-only audit trail for document issuance, transitions, payments, role/settings updates, and conflict resolutions. |

---

## 3. Initial Flyway Migration Strategy

- `V1__init_tenancy_auth_clients_sync.sql` (Sprint 1): `companies`, `company_settings`, `users`, `roles`, `user_roles`, `clients`, `client_contacts`, `client_addresses`, `sync_operations`, `change_feed` (with `company_sync_counters`), `audit_logs`.
- `V2__quotations_and_sequences.sql` (Sprint 3): `document_sequences`, `quotations`, `quotation_items`, `quotation_revisions`.
- `V3__work_orders_po_schedule_completion.sql` (Sprint 4–5): `work_orders`, `work_order_items`, `purchase_orders`, `schedules`, `completions`, `completion_items`, `attachments`.
- `V4__billing_and_payments.sql` (Sprint 6): `invoices`, `invoice_items`, `payments`, `payment_allocations`.
- `V5__leads_integrations_nongst.sql`: `leads`, `lead_activities`, `integration_configs`, `LEAD` doc sequence type, and `NON_GST` tax mode across quotations and invoices.
- `V6__spring_session.sql`: `SPRING_SESSION` and `SPRING_SESSION_ATTRIBUTES` for JDBC session persistence across serverless/container restarts.
