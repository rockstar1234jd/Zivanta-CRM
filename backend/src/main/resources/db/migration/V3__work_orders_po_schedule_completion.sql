CREATE TABLE attachments (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
    entity_type VARCHAR(30) NOT NULL,
    entity_id UUID NOT NULL,
    original_filename VARCHAR(255) NOT NULL,
    storage_key VARCHAR(500) NOT NULL,
    mime_type VARCHAR(120) NOT NULL,
    size_bytes BIGINT NOT NULL,
    sha256 CHAR(64) NOT NULL,
    uploaded_by UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_attachments_size CHECK (size_bytes > 0 AND size_bytes <= 15728640),
    CONSTRAINT uq_attachments_company_id UNIQUE (company_id, id)
);

CREATE INDEX idx_attachments_entity ON attachments (company_id, entity_type, entity_id);

CREATE TABLE work_orders (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
    client_id UUID NOT NULL,
    quotation_id UUID,
    order_number VARCHAR(50),
    job_type VARCHAR(20) NOT NULL DEFAULT 'SERVICE',
    title VARCHAR(200) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'OPEN',
    assigned_to UUID,
    due_date DATE,
    cancel_reason TEXT,
    notes TEXT,
    quotation_snapshot_json JSONB,
    version BIGINT NOT NULL DEFAULT 0,
    created_by UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_wo_client FOREIGN KEY (company_id, client_id)
        REFERENCES clients(company_id, id) ON DELETE RESTRICT,
    CONSTRAINT fk_wo_quotation FOREIGN KEY (company_id, quotation_id)
        REFERENCES quotations(company_id, id) ON DELETE RESTRICT,
    CONSTRAINT chk_wo_job_type CHECK (job_type IN ('SERVICE', 'SUPPLY', 'MIXED')),
    CONSTRAINT chk_wo_status CHECK (status IN ('OPEN', 'SCHEDULED', 'IN_PROGRESS', 'PARTIALLY_COMPLETED', 'COMPLETED', 'CANCELLED')),
    CONSTRAINT uq_wo_company_id UNIQUE (company_id, id)
);

CREATE UNIQUE INDEX uq_wo_company_quotation ON work_orders (company_id, quotation_id) WHERE quotation_id IS NOT NULL;
CREATE UNIQUE INDEX uq_wo_company_number ON work_orders (company_id, order_number) WHERE order_number IS NOT NULL;
CREATE INDEX idx_wo_company_status ON work_orders (company_id, status, due_date);

CREATE TABLE work_order_items (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL,
    work_order_id UUID NOT NULL,
    quotation_item_id UUID,
    line_no INT NOT NULL,
    description VARCHAR(500) NOT NULL,
    ordered_qty NUMERIC(12, 3) NOT NULL,
    completed_qty NUMERIC(12, 3) NOT NULL DEFAULT 0,
    unit VARCHAR(20) NOT NULL DEFAULT 'NOS',
    unit_rate NUMERIC(14, 2) NOT NULL,
    gst_rate NUMERIC(5, 2) NOT NULL,
    CONSTRAINT fk_woi_wo FOREIGN KEY (company_id, work_order_id)
        REFERENCES work_orders(company_id, id) ON DELETE CASCADE,
    CONSTRAINT chk_woi_qty CHECK (ordered_qty > 0 AND completed_qty >= 0 AND completed_qty <= ordered_qty),
    CONSTRAINT uq_woi_line UNIQUE (work_order_id, line_no)
);

CREATE TABLE purchase_orders (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL,
    work_order_id UUID NOT NULL,
    po_number VARCHAR(80) NOT NULL,
    po_date DATE,
    po_amount NUMERIC(14, 2),
    attachment_id UUID,
    notes TEXT,
    created_by UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_po_wo FOREIGN KEY (company_id, work_order_id)
        REFERENCES work_orders(company_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_po_attachment FOREIGN KEY (company_id, attachment_id)
        REFERENCES attachments(company_id, id) ON DELETE SET NULL
);

CREATE INDEX idx_po_wo ON purchase_orders (company_id, work_order_id);

CREATE TABLE schedules (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL,
    work_order_id UUID NOT NULL,
    schedule_type VARCHAR(20) NOT NULL DEFAULT 'WORK',
    status VARCHAR(20) NOT NULL DEFAULT 'PLANNED',
    planned_start TIMESTAMPTZ NOT NULL,
    planned_end TIMESTAMPTZ,
    assigned_to UUID,
    location_text TEXT,
    notes TEXT,
    reschedule_reason TEXT,
    reschedule_count INT NOT NULL DEFAULT 0,
    version BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_sched_wo FOREIGN KEY (company_id, work_order_id)
        REFERENCES work_orders(company_id, id) ON DELETE CASCADE,
    CONSTRAINT chk_sched_type CHECK (schedule_type IN ('WORK', 'SITE_VISIT', 'DELIVERY')),
    CONSTRAINT chk_sched_status CHECK (status IN ('PLANNED', 'IN_PROGRESS', 'DONE', 'CANCELLED'))
);

CREATE INDEX idx_sched_company_start ON schedules (company_id, planned_start, status);

CREATE TABLE completions (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL,
    work_order_id UUID NOT NULL,
    completion_date DATE NOT NULL,
    checklist_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    checklist_passed BOOLEAN NOT NULL DEFAULT FALSE,
    notes TEXT,
    evidence_attachment_id UUID,
    recorded_by UUID,
    version BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_comp_wo FOREIGN KEY (company_id, work_order_id)
        REFERENCES work_orders(company_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_comp_attachment FOREIGN KEY (company_id, evidence_attachment_id)
        REFERENCES attachments(company_id, id) ON DELETE SET NULL,
    CONSTRAINT uq_comp_company_id UNIQUE (company_id, id)
);

CREATE INDEX idx_comp_wo ON completions (company_id, work_order_id);

CREATE TABLE completion_items (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL,
    completion_id UUID NOT NULL,
    work_order_item_id UUID NOT NULL,
    qty_completed NUMERIC(12, 3) NOT NULL,
    CONSTRAINT fk_ci_comp FOREIGN KEY (company_id, completion_id)
        REFERENCES completions(company_id, id) ON DELETE CASCADE,
    CONSTRAINT chk_ci_qty CHECK (qty_completed > 0)
);
