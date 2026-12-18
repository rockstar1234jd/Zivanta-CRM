CREATE TABLE companies (
    id UUID PRIMARY KEY,
    code VARCHAR(32) NOT NULL UNIQUE,
    legal_name VARCHAR(200) NOT NULL,
    trade_name VARCHAR(200),
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_companies_status CHECK (status IN ('ACTIVE', 'ARCHIVED'))
);

CREATE TABLE company_settings (
    company_id UUID PRIMARY KEY REFERENCES companies(id) ON DELETE RESTRICT,
    gstin VARCHAR(15),
    state_code VARCHAR(2),
    address_line TEXT,
    email VARCHAR(150),
    phone VARCHAR(60),
    bank_details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    upi_id VARCHAR(100),
    default_terms_text TEXT,
    default_payment_terms_text TEXT,
    quote_validity_days INT NOT NULL DEFAULT 30,
    advance_pct NUMERIC(5, 2) NOT NULL DEFAULT 70.00,
    balance_pct NUMERIC(5, 2) NOT NULL DEFAULT 30.00,
    fy_start_month SMALLINT NOT NULL DEFAULT 4,
    site_visit_taxable BOOLEAN NOT NULL DEFAULT FALSE,
    rounding_mode VARCHAR(20) NOT NULL DEFAULT 'HALF_UP',
    offline_session_ttl_hours INT NOT NULL DEFAULT 168,
    version BIGINT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE roles (
    id UUID PRIMARY KEY,
    code VARCHAR(30) NOT NULL UNIQUE,
    name VARCHAR(60) NOT NULL
);

INSERT INTO roles (id, code, name) VALUES
    ('11111111-1111-1111-1111-111111111101', 'ADMIN', 'Owner / Administrator'),
    ('11111111-1111-1111-1111-111111111102', 'SALES', 'Sales & Quotations'),
    ('11111111-1111-1111-1111-111111111103', 'OPERATIONS', 'Operations & Calibration'),
    ('11111111-1111-1111-1111-111111111104', 'ACCOUNTS', 'Billing & Accounts');

CREATE TABLE users (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
    email VARCHAR(150) NOT NULL,
    full_name VARCHAR(120) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    locked_until TIMESTAMPTZ,
    version BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_users_company_id UNIQUE (company_id, id)
);

CREATE UNIQUE INDEX uq_users_company_email_lower ON users (company_id, LOWER(email));
CREATE INDEX idx_users_email_lower ON users (LOWER(email));

CREATE TABLE user_roles (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_id UUID NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
    PRIMARY KEY (user_id, role_id)
);

CREATE TABLE clients (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
    name VARCHAR(200) NOT NULL,
    gstin VARCHAR(15),
    state_code VARCHAR(2),
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    notes TEXT,
    version BIGINT NOT NULL DEFAULT 0,
    created_by UUID,
    updated_by UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    archived_at TIMESTAMPTZ,
    CONSTRAINT chk_clients_status CHECK (status IN ('ACTIVE', 'ARCHIVED')),
    CONSTRAINT uq_clients_company_id UNIQUE (company_id, id)
);

CREATE INDEX idx_clients_company_status_name ON clients (company_id, status, name);

CREATE TABLE client_contacts (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL,
    client_id UUID NOT NULL,
    name VARCHAR(120) NOT NULL,
    designation VARCHAR(80),
    email VARCHAR(150),
    phone VARCHAR(40),
    is_primary BOOLEAN NOT NULL DEFAULT FALSE,
    version BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ,
    CONSTRAINT fk_client_contacts_client FOREIGN KEY (company_id, client_id)
        REFERENCES clients(company_id, id) ON DELETE CASCADE
);

CREATE INDEX idx_client_contacts_client ON client_contacts (company_id, client_id);

CREATE TABLE client_addresses (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL,
    client_id UUID NOT NULL,
    address_type VARCHAR(20) NOT NULL DEFAULT 'BOTH',
    line1 VARCHAR(200) NOT NULL,
    line2 VARCHAR(200),
    city VARCHAR(80),
    state VARCHAR(80),
    state_code VARCHAR(2),
    pincode VARCHAR(12),
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    version BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ,
    CONSTRAINT chk_client_address_type CHECK (address_type IN ('BILLING', 'SERVICE', 'BOTH')),
    CONSTRAINT fk_client_addresses_client FOREIGN KEY (company_id, client_id)
        REFERENCES clients(company_id, id) ON DELETE CASCADE
);

CREATE INDEX idx_client_addresses_client ON client_addresses (company_id, client_id);

CREATE TABLE company_sync_counters (
    company_id UUID PRIMARY KEY REFERENCES companies(id) ON DELETE RESTRICT,
    last_change_seq BIGINT NOT NULL DEFAULT 0
);

CREATE TABLE sync_operations (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
    user_id UUID NOT NULL,
    operation_id UUID NOT NULL,
    device_id VARCHAR(80),
    entity_type VARCHAR(40) NOT NULL,
    entity_id UUID NOT NULL,
    action VARCHAR(30) NOT NULL,
    payload_sha256 CHAR(64) NOT NULL,
    status VARCHAR(20) NOT NULL,
    response_json JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_sync_operations_company_op UNIQUE (company_id, operation_id)
);

CREATE TABLE change_feed (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
    company_change_seq BIGINT NOT NULL,
    entity_type VARCHAR(40) NOT NULL,
    entity_id UUID NOT NULL,
    op_type VARCHAR(20) NOT NULL,
    entity_version BIGINT NOT NULL,
    payload_json JSONB,
    tombstone BOOLEAN NOT NULL DEFAULT FALSE,
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_change_feed_company_seq UNIQUE (company_id, company_change_seq)
);

CREATE INDEX idx_change_feed_company_seq ON change_feed (company_id, company_change_seq);

CREATE TABLE audit_logs (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
    actor_user_id UUID,
    action VARCHAR(60) NOT NULL,
    entity_type VARCHAR(40) NOT NULL,
    entity_id UUID,
    summary_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_logs_company_created ON audit_logs (company_id, created_at DESC);
