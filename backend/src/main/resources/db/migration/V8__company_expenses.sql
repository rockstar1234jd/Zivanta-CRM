-- Company Expenses & Optional Receipt Storage (Neon-durable BYTEA)

ALTER TABLE document_sequences DROP CONSTRAINT chk_doc_seq_type;
ALTER TABLE document_sequences ADD CONSTRAINT chk_doc_seq_type
    CHECK (doc_type IN ('QUOTATION', 'WORK_ORDER', 'INVOICE', 'LEAD', 'PURCHASE', 'EXPENSE'));

CREATE TABLE company_expenses (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
    expense_number VARCHAR(60) NOT NULL,
    expense_date DATE NOT NULL,
    category VARCHAR(60) NOT NULL,
    title VARCHAR(200) NOT NULL,
    paid_to VARCHAR(160),
    paid_by VARCHAR(120),
    amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    gst_included BOOLEAN NOT NULL DEFAULT FALSE,
    gst_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    payment_method VARCHAR(30) NOT NULL DEFAULT 'UPI',
    payment_reference VARCHAR(120),
    status VARCHAR(30) NOT NULL DEFAULT 'PAID',
    notes TEXT,
    receipt_file_name VARCHAR(255),
    receipt_mime_type VARCHAR(80),
    receipt_size_bytes BIGINT,
    created_by UUID,
    version BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_expense_status CHECK (status IN ('PAID', 'REIMBURSEMENT_PENDING', 'UNPAID')),
    CONSTRAINT chk_expense_amount CHECK (amount >= 0 AND gst_amount >= 0),
    CONSTRAINT uq_expense_company_id UNIQUE (company_id, id),
    CONSTRAINT uq_expense_company_number UNIQUE (company_id, expense_number)
);

CREATE INDEX idx_expenses_company_date ON company_expenses (company_id, expense_date DESC, created_at DESC);
CREATE INDEX idx_expenses_company_cat ON company_expenses (company_id, category);

CREATE TABLE company_expense_receipts (
    expense_id UUID PRIMARY KEY REFERENCES company_expenses(id) ON DELETE CASCADE,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
    file_data BYTEA NOT NULL,
    sha256 VARCHAR(64) NOT NULL,
    uploaded_by UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_expense_receipts_company ON company_expense_receipts (company_id);
