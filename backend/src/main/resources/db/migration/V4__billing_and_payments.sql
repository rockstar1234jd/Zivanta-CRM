CREATE TABLE invoices (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
    work_order_id UUID NOT NULL,
    client_id UUID NOT NULL,
    invoice_number VARCHAR(50),
    status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    invoice_date DATE NOT NULL,
    due_date DATE NOT NULL,
    tax_mode VARCHAR(20) NOT NULL DEFAULT 'INTRA_STATE',
    site_visit_taxable BOOLEAN NOT NULL DEFAULT FALSE,
    subtotal_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    cgst_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    sgst_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    igst_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    discount_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    site_visit_charges NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    total_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
    notes TEXT,
    issued_snapshot_json JSONB,
    issued_at TIMESTAMPTZ,
    issued_by UUID,
    void_reason TEXT,
    version BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_inv_wo FOREIGN KEY (company_id, work_order_id)
        REFERENCES work_orders(company_id, id) ON DELETE RESTRICT,
    CONSTRAINT fk_inv_client FOREIGN KEY (company_id, client_id)
        REFERENCES clients(company_id, id) ON DELETE RESTRICT,
    CONSTRAINT chk_inv_status CHECK (status IN ('DRAFT', 'ISSUED', 'VOID')),
    CONSTRAINT chk_inv_tax_mode CHECK (tax_mode IN ('INTRA_STATE', 'INTER_STATE', 'EXEMPT')),
    CONSTRAINT chk_inv_amounts CHECK (
        subtotal_amount >= 0 AND cgst_amount >= 0 AND sgst_amount >= 0
        AND igst_amount >= 0 AND discount_amount >= 0 AND site_visit_charges >= 0 AND total_amount >= 0
    ),
    CONSTRAINT uq_inv_company_id UNIQUE (company_id, id)
);

CREATE UNIQUE INDEX uq_inv_active_wo ON invoices (company_id, work_order_id) WHERE status <> 'VOID';
CREATE UNIQUE INDEX uq_inv_company_number ON invoices (company_id, invoice_number) WHERE invoice_number IS NOT NULL;
CREATE INDEX idx_inv_company_status ON invoices (company_id, status, due_date);

CREATE TABLE invoice_items (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL,
    invoice_id UUID NOT NULL,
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
    CONSTRAINT fk_ii_invoice FOREIGN KEY (company_id, invoice_id)
        REFERENCES invoices(company_id, id) ON DELETE CASCADE,
    CONSTRAINT chk_ii_values CHECK (qty > 0 AND unit_rate >= 0 AND gst_rate >= 0 AND gst_rate <= 28),
    CONSTRAINT uq_ii_line UNIQUE (invoice_id, line_no)
);

CREATE TABLE payments (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
    client_id UUID NOT NULL,
    work_order_id UUID,
    amount NUMERIC(14, 2) NOT NULL,
    currency VARCHAR(3) NOT NULL DEFAULT 'INR',
    payment_date DATE NOT NULL,
    method VARCHAR(30) NOT NULL,
    reference_no VARCHAR(100),
    status VARCHAR(20) NOT NULL DEFAULT 'RECORDED',
    is_advance BOOLEAN NOT NULL DEFAULT FALSE,
    notes TEXT,
    version BIGINT NOT NULL DEFAULT 0,
    recorded_by UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_pay_client FOREIGN KEY (company_id, client_id)
        REFERENCES clients(company_id, id) ON DELETE RESTRICT,
    CONSTRAINT fk_pay_wo FOREIGN KEY (company_id, work_order_id)
        REFERENCES work_orders(company_id, id) ON DELETE RESTRICT,
    CONSTRAINT chk_pay_amount CHECK (amount > 0),
    CONSTRAINT chk_pay_currency CHECK (currency = 'INR'),
    CONSTRAINT chk_pay_status CHECK (status IN ('RECORDED', 'VOIDED')),
    CONSTRAINT chk_pay_method CHECK (method IN ('UPI', 'NEFT_RTGS', 'BANK_TRANSFER', 'CHEQUE', 'CASH')),
    CONSTRAINT uq_pay_company_id UNIQUE (company_id, id)
);

CREATE INDEX idx_pay_company_client ON payments (company_id, client_id, payment_date DESC);

CREATE TABLE payment_allocations (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL,
    payment_id UUID NOT NULL,
    invoice_id UUID NOT NULL,
    allocated_amount NUMERIC(14, 2) NOT NULL,
    allocated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    allocated_by UUID,
    CONSTRAINT fk_pa_payment FOREIGN KEY (company_id, payment_id)
        REFERENCES payments(company_id, id) ON DELETE RESTRICT,
    CONSTRAINT fk_pa_invoice FOREIGN KEY (company_id, invoice_id)
        REFERENCES invoices(company_id, id) ON DELETE RESTRICT,
    CONSTRAINT chk_pa_amount CHECK (allocated_amount > 0)
);

CREATE INDEX idx_pa_invoice ON payment_allocations (company_id, invoice_id);
CREATE INDEX idx_pa_payment ON payment_allocations (company_id, payment_id);
