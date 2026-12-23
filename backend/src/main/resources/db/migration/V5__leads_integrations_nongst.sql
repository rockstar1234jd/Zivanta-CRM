-- Stage 1-7 Leads/Enquiries, Meetings/Follow-ups, External Integrations, and NON_GST Billing

ALTER TABLE document_sequences DROP CONSTRAINT chk_doc_seq_type;
ALTER TABLE document_sequences ADD CONSTRAINT chk_doc_seq_type
    CHECK (doc_type IN ('QUOTATION', 'WORK_ORDER', 'INVOICE', 'LEAD'));

ALTER TABLE quotations DROP CONSTRAINT chk_quotations_tax_mode;
ALTER TABLE quotations ADD CONSTRAINT chk_quotations_tax_mode
    CHECK (tax_mode IN ('INTRA_STATE', 'INTER_STATE', 'EXEMPT', 'NON_GST'));

ALTER TABLE invoices DROP CONSTRAINT chk_inv_tax_mode;
ALTER TABLE invoices ADD CONSTRAINT chk_inv_tax_mode
    CHECK (tax_mode IN ('INTRA_STATE', 'INTER_STATE', 'EXEMPT', 'NON_GST'));

CREATE TABLE leads (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
    lead_number VARCHAR(50) NOT NULL,
    title VARCHAR(200) NOT NULL,
    company_name VARCHAR(200),
    contact_name VARCHAR(120) NOT NULL,
    contact_phone VARCHAR(40),
    contact_email VARCHAR(150),
    source VARCHAR(30) NOT NULL DEFAULT 'DIRECT',
    stage VARCHAR(30) NOT NULL DEFAULT 'NEW_LEAD',
    client_id UUID,
    quotation_id UUID,
    work_order_id UUID,
    lost_reason TEXT,
    next_follow_up_at TIMESTAMPTZ,
    estimated_value_inr NUMERIC(14, 2),
    notes TEXT,
    owner_user_id UUID,
    external_ref VARCHAR(120),
    version BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_leads_client FOREIGN KEY (company_id, client_id)
        REFERENCES clients(company_id, id) ON DELETE SET NULL,
    CONSTRAINT fk_leads_quote FOREIGN KEY (company_id, quotation_id)
        REFERENCES quotations(company_id, id) ON DELETE SET NULL,
    CONSTRAINT fk_leads_wo FOREIGN KEY (company_id, work_order_id)
        REFERENCES work_orders(company_id, id) ON DELETE SET NULL,
    CONSTRAINT chk_leads_source CHECK (source IN (
        'DIRECT', 'EXISTING_CLIENT', 'JUSTDIAL', 'INDIAMART',
        'META_ADS', 'GOOGLE_ADS', 'WHATSAPP', 'EMAIL', 'REFERRAL', 'OTHER'
    )),
    CONSTRAINT chk_leads_stage CHECK (stage IN (
        'NEW_LEAD', 'CONTACTED', 'MEETING_SCHEDULED', 'QUOTATION_SENT',
        'NEGOTIATION', 'CLOSED_WON', 'CLOSED_LOST', 'PO_AWAITED'
    )),
    CONSTRAINT chk_leads_lost_reason CHECK (
        stage <> 'CLOSED_LOST' OR (lost_reason IS NOT NULL AND length(btrim(lost_reason)) > 0)
    ),
    CONSTRAINT uq_leads_company_id UNIQUE (company_id, id),
    CONSTRAINT uq_leads_company_number UNIQUE (company_id, lead_number)
);

CREATE UNIQUE INDEX uq_leads_external_ref ON leads (company_id, source, external_ref)
    WHERE external_ref IS NOT NULL;
CREATE INDEX idx_leads_company_stage ON leads (company_id, stage, updated_at DESC);
CREATE INDEX idx_leads_company_followup ON leads (company_id, next_follow_up_at);

CREATE TABLE lead_activities (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
    lead_id UUID NOT NULL,
    activity_type VARCHAR(30) NOT NULL,
    channel VARCHAR(30) NOT NULL DEFAULT 'DIRECT',
    subject VARCHAR(200) NOT NULL,
    notes TEXT,
    scheduled_at TIMESTAMPTZ,
    meeting_location VARCHAR(255),
    completed_at TIMESTAMPTZ,
    created_by UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_lact_lead FOREIGN KEY (company_id, lead_id)
        REFERENCES leads(company_id, id) ON DELETE CASCADE,
    CONSTRAINT chk_lact_type CHECK (activity_type IN (
        'CALL', 'EMAIL', 'WHATSAPP', 'MEETING', 'FOLLOW_UP', 'NOTE'
    )),
    CONSTRAINT chk_lact_channel CHECK (channel IN (
        'DIRECT', 'WHATSAPP', 'GMAIL', 'PHONE', 'IN_PERSON', 'SYSTEM'
    ))
);

CREATE INDEX idx_lact_lead_created ON lead_activities (company_id, lead_id, created_at DESC);

CREATE TABLE integration_configs (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
    provider VARCHAR(30) NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    webhook_token VARCHAR(120) NOT NULL,
    config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    last_received_at TIMESTAMPTZ,
    events_received BIGINT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_int_provider CHECK (provider IN (
        'WHATSAPP', 'GMAIL', 'JUSTDIAL', 'INDIAMART', 'META_ADS', 'GOOGLE_ADS'
    )),
    CONSTRAINT uq_int_company_provider UNIQUE (company_id, provider),
    CONSTRAINT uq_int_webhook_token UNIQUE (webhook_token)
);
