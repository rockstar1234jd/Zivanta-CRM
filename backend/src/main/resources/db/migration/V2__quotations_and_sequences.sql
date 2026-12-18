CREATE TABLE document_sequences (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
    doc_type VARCHAR(20) NOT NULL,
    financial_year VARCHAR(10) NOT NULL,
    prefix VARCHAR(30) NOT NULL,
    next_seq BIGINT NOT NULL DEFAULT 101,
    padding INT NOT NULL DEFAULT 3,
    CONSTRAINT chk_doc_seq_type CHECK (doc_type IN ('QUOTATION', 'WORK_ORDER', 'INVOICE')),
    CONSTRAINT chk_doc_seq_next CHECK (next_seq >= 1),
    CONSTRAINT uq_doc_seq_company_type_fy UNIQUE (company_id, doc_type, financial_year)
);

CREATE TABLE quotations (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
    client_id UUID NOT NULL,
    quote_number VARCHAR(50),
    reference_code VARCHAR(50),
    service_title VARCHAR(160) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    quote_date DATE NOT NULL,
    valid_till DATE NOT NULL,
    tax_mode VARCHAR(20) NOT NULL DEFAULT 'INTRA_STATE',
    site_visit_taxable BOOLEAN NOT NULL DEFAULT FALSE,
    subtotal_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    cgst_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    sgst_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    igst_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    discount_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    site_visit_charges NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    total_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    prepared_by_name VARCHAR(120),
    created_by UUID,
    terms_snapshot TEXT,
    payment_terms_snapshot TEXT,
    issued_snapshot_json JSONB,
    parent_quotation_id UUID,
    revision_no INT NOT NULL DEFAULT 1,
    notes TEXT,
    rejection_reason TEXT,
    version BIGINT NOT NULL DEFAULT 0,
    issued_at TIMESTAMPTZ,
    accepted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_quotations_client FOREIGN KEY (company_id, client_id)
        REFERENCES clients(company_id, id) ON DELETE RESTRICT,
    CONSTRAINT chk_quotations_status CHECK (status IN ('DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'SUPERSEDED', 'CONVERTED')),
    CONSTRAINT chk_quotations_tax_mode CHECK (tax_mode IN ('INTRA_STATE', 'INTER_STATE', 'EXEMPT')),
    CONSTRAINT chk_quotations_amounts CHECK (
        subtotal_amount >= 0 AND cgst_amount >= 0 AND sgst_amount >= 0
        AND igst_amount >= 0 AND discount_amount >= 0 AND site_visit_charges >= 0 AND total_amount >= 0
    ),
    CONSTRAINT uq_quotations_company_id UNIQUE (company_id, id)
);

CREATE UNIQUE INDEX uq_quotations_company_number ON quotations (company_id, quote_number) WHERE quote_number IS NOT NULL;
CREATE INDEX idx_quotations_company_status_date ON quotations (company_id, status, quote_date DESC);
CREATE INDEX idx_quotations_company_client ON quotations (company_id, client_id);

CREATE TABLE quotation_items (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL,
    quotation_id UUID NOT NULL,
    line_no INT NOT NULL,
    description VARCHAR(500) NOT NULL,
    hsn_sac VARCHAR(20),
    qty NUMERIC(12, 3) NOT NULL,
    unit VARCHAR(20) NOT NULL DEFAULT 'NOS',
    unit_rate NUMERIC(14, 2) NOT NULL,
    gst_rate NUMERIC(5, 2) NOT NULL,
    line_amount NUMERIC(14, 2) NOT NULL,
    tax_amount NUMERIC(14, 2) NOT NULL,
    line_total NUMERIC(14, 2) NOT NULL,
    CONSTRAINT fk_qitems_quotation FOREIGN KEY (company_id, quotation_id)
        REFERENCES quotations(company_id, id) ON DELETE CASCADE,
    CONSTRAINT chk_qitems_values CHECK (qty > 0 AND unit_rate >= 0 AND gst_rate >= 0 AND gst_rate <= 28),
    CONSTRAINT uq_qitems_line UNIQUE (quotation_id, line_no)
);

CREATE TABLE quotation_revisions (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
    quotation_id UUID NOT NULL,
    revision_no INT NOT NULL,
    snapshot_json JSONB NOT NULL,
    created_by UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_qrev_quotation FOREIGN KEY (company_id, quotation_id)
        REFERENCES quotations(company_id, id) ON DELETE CASCADE
);

CREATE INDEX idx_qrev_quotation ON quotation_revisions (company_id, quotation_id, revision_no DESC);
