-- Company Purchases & Vendor GST / Non-GST Bill Storage (Neon-durable BYTEA)

ALTER TABLE document_sequences DROP CONSTRAINT chk_doc_seq_type;
ALTER TABLE document_sequences ADD CONSTRAINT chk_doc_seq_type
    CHECK (doc_type IN ('QUOTATION', 'WORK_ORDER', 'INVOICE', 'LEAD', 'PURCHASE'));

CREATE TABLE company_purchases (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
    purchase_number VARCHAR(60) NOT NULL,
    bill_type VARCHAR(20) NOT NULL,
    vendor_name VARCHAR(200) NOT NULL,
    vendor_gstin VARCHAR(15),
    bill_number VARCHAR(80) NOT NULL,
    purchase_date DATE NOT NULL,
    category VARCHAR(80) NOT NULL DEFAULT 'GENERAL',
    description TEXT NOT NULL,
    hsn_sac VARCHAR(20),
    tax_mode VARCHAR(20) NOT NULL DEFAULT 'INTRA_STATE',
    taxable_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    gst_rate NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
    cgst_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    sgst_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    igst_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    total_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    payment_status VARCHAR(20) NOT NULL DEFAULT 'PAID',
    payment_method VARCHAR(30),
    payment_reference VARCHAR(120),
    notes TEXT,
    bill_file_name VARCHAR(255),
    bill_mime_type VARCHAR(80),
    bill_size_bytes BIGINT,
    created_by UUID,
    version BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_purchase_bill_type CHECK (bill_type IN ('GST', 'NON_GST')),
    CONSTRAINT chk_purchase_tax_mode CHECK (tax_mode IN ('INTRA_STATE', 'INTER_STATE', 'NON_GST')),
    CONSTRAINT chk_purchase_payment_status CHECK (payment_status IN ('PAID', 'PARTIAL', 'UNPAID')),
    CONSTRAINT chk_purchase_amounts CHECK (taxable_amount >= 0 AND total_amount >= 0),
    CONSTRAINT uq_purchase_company_id UNIQUE (company_id, id),
    CONSTRAINT uq_purchase_company_number UNIQUE (company_id, purchase_number)
);

CREATE INDEX idx_purchases_company_date ON company_purchases (company_id, purchase_date DESC, created_at DESC);
CREATE INDEX idx_purchases_company_type ON company_purchases (company_id, bill_type);

CREATE TABLE company_purchase_bills (
    purchase_id UUID PRIMARY KEY REFERENCES company_purchases(id) ON DELETE CASCADE,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
    file_data BYTEA NOT NULL,
    sha256 VARCHAR(64) NOT NULL,
    uploaded_by UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_purchase_bills_company ON company_purchase_bills (company_id);
