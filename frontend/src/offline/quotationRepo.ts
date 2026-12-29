import { calculateQuotationTotals, type QuoteLineInput } from '../lib/quotationCalc';
import { generateUuid } from '../lib/uuid';
import type {
  CompanySettings,
  OutboxOperation,
  QuotationRecord,
  TaxMode
} from '../types/models';
import type { ZivantaTenantDb } from './db';

export interface QuotationDraftInput {
  clientId: string;
  clientName: string;
  serviceTitle: string;
  quoteDate: string;
  validTill: string;
  taxMode: TaxMode;
  siteVisitTaxable: boolean;
  discountAmount: string;
  siteVisitCharges: string;
  preparedByName?: string;
  termsSnapshot?: string;
  paymentTermsSnapshot?: string;
  notes?: string;
  items: QuoteLineInput[];
}

function buildPayload(
  input: QuotationDraftInput,
  expectedTotal: string
): Record<string, unknown> {
  return {
    clientId: input.clientId,
    serviceTitle: input.serviceTitle.trim(),
    quoteDate: input.quoteDate,
    validTill: input.validTill,
    taxMode: input.taxMode,
    siteVisitTaxable: input.siteVisitTaxable,
    discountAmount: input.discountAmount || '0.00',
    siteVisitCharges: input.siteVisitCharges || '0.00',
    preparedByName: input.preparedByName?.trim() || null,
    termsSnapshot: input.termsSnapshot?.trim() || null,
    paymentTermsSnapshot: input.paymentTermsSnapshot?.trim() || null,
    notes: input.notes?.trim() || null,
    expectedTotal,
    items: input.items.map((i) => ({
      description: i.description.trim(),
      hsnSac: i.hsnSac?.trim() || null,
      qty: i.qty,
      unit: i.unit || 'NOS',
      unitRate: i.unitRate,
      gstRate: i.gstRate
    }))
  };
}

export async function createQuotationDraftOffline(
  db: ZivantaTenantDb,
  companyId: string,
  input: QuotationDraftInput,
  settings?: CompanySettings | null
): Promise<QuotationRecord> {
  const quotationId = generateUuid();
  const operationId = generateUuid();
  const now = new Date().toISOString();

  const computed = calculateQuotationTotals({
    items: input.items,
    taxMode: input.taxMode,
    discountAmount: input.discountAmount,
    siteVisitCharges: input.siteVisitCharges,
    siteVisitTaxable: input.siteVisitTaxable,
    advancePct: settings?.advancePct ?? 70,
    roundingMode: settings?.roundingMode ?? 'HALF_UP'
  });

  const payload = buildPayload(input, computed.totalAmount);

  const record: QuotationRecord = {
    id: quotationId,
    companyId,
    clientId: input.clientId,
    clientName: input.clientName,
    quoteNumber: null,
    referenceCode: null,
    serviceTitle: input.serviceTitle.trim(),
    status: 'DRAFT',
    quoteDate: input.quoteDate,
    validTill: input.validTill,
    taxMode: input.taxMode,
    siteVisitTaxable: input.siteVisitTaxable,
    subtotalAmount: computed.subtotalAmount,
    cgstAmount: computed.cgstAmount,
    sgstAmount: computed.sgstAmount,
    igstAmount: computed.igstAmount,
    discountAmount: computed.discountAmount,
    siteVisitCharges: computed.siteVisitCharges,
    totalAmount: computed.totalAmount,
    advanceAmount: computed.advanceAmount,
    balanceAmount: computed.balanceAmount,
    preparedByName: input.preparedByName?.trim() || null,
    termsSnapshot: input.termsSnapshot?.trim() || settings?.defaultTermsText || null,
    paymentTermsSnapshot:
      input.paymentTermsSnapshot?.trim() || settings?.defaultPaymentTermsText || null,
    parentQuotationId: null,
    revisionNo: 1,
    notes: input.notes?.trim() || null,
    rejectionReason: null,
    version: 0,
    issuedAt: null,
    acceptedAt: null,
    createdAt: now,
    updatedAt: now,
    items: computed.lines.map((l) => ({ id: generateUuid(), ...l })),
    issuedSnapshot: null,
    syncState: 'PENDING'
  };

  return db.transaction('rw', db.quotations, db.outbox, async () => {
    const pendingClientOp = await db.outbox
      .where('entityId')
      .equals(input.clientId)
      .filter((o) => o.entityType === 'CLIENT' && o.action === 'CREATE' && o.state === 'PENDING')
      .first();

    const op: OutboxOperation = {
      operationId,
      entityType: 'QUOTATION',
      entityId: quotationId,
      action: 'CREATE',
      baseVersion: null,
      dependsOn: pendingClientOp ? [pendingClientOp.operationId] : [],
      payload,
      createdAt: now,
      attemptCount: 0,
      state: 'PENDING',
      lastError: null
    };

    await db.quotations.put(record);
    await db.outbox.put(op);
    return record;
  });
}

export async function updateQuotationDraftOffline(
  db: ZivantaTenantDb,
  quotationId: string,
  input: QuotationDraftInput,
  settings?: CompanySettings | null
): Promise<QuotationRecord> {
  const now = new Date().toISOString();
  const computed = calculateQuotationTotals({
    items: input.items,
    taxMode: input.taxMode,
    discountAmount: input.discountAmount,
    siteVisitCharges: input.siteVisitCharges,
    siteVisitTaxable: input.siteVisitTaxable,
    advancePct: settings?.advancePct ?? 70,
    roundingMode: settings?.roundingMode ?? 'HALF_UP'
  });

  const payload = buildPayload(input, computed.totalAmount);

  return db.transaction('rw', db.quotations, db.outbox, async () => {
    const existing = await db.quotations.get(quotationId);
    if (!existing) throw new Error('Quotation not found locally');
    if (existing.status !== 'DRAFT') throw new Error('Only DRAFT quotations can be edited');

    const updated: QuotationRecord = {
      ...existing,
      clientId: input.clientId,
      clientName: input.clientName,
      serviceTitle: input.serviceTitle.trim(),
      quoteDate: input.quoteDate,
      validTill: input.validTill,
      taxMode: input.taxMode,
      siteVisitTaxable: input.siteVisitTaxable,
      subtotalAmount: computed.subtotalAmount,
      cgstAmount: computed.cgstAmount,
      sgstAmount: computed.sgstAmount,
      igstAmount: computed.igstAmount,
      discountAmount: computed.discountAmount,
      siteVisitCharges: computed.siteVisitCharges,
      totalAmount: computed.totalAmount,
      advanceAmount: computed.advanceAmount,
      balanceAmount: computed.balanceAmount,
      preparedByName: input.preparedByName?.trim() || null,
      termsSnapshot: input.termsSnapshot?.trim() || existing.termsSnapshot,
      paymentTermsSnapshot: input.paymentTermsSnapshot?.trim() || existing.paymentTermsSnapshot,
      notes: input.notes?.trim() || null,
      updatedAt: now,
      items: computed.lines.map((l) => ({ id: generateUuid(), ...l })),
      syncState: 'PENDING'
    };

    const pendingCreate = await db.outbox
      .where('entityId')
      .equals(quotationId)
      .filter((o) => o.entityType === 'QUOTATION' && o.action === 'CREATE' && o.state === 'PENDING')
      .first();
    const syncingCreate = pendingCreate
      ? undefined
      : await db.outbox
          .where('entityId')
          .equals(quotationId)
          .filter((o) => o.entityType === 'QUOTATION' && o.action === 'CREATE' && o.state === 'SYNCING')
          .first();

    await db.quotations.put(updated);
    if (pendingCreate) {
      await db.outbox.update(pendingCreate.operationId, { payload, lastError: null });
    } else {
      await db.outbox.put({
        operationId: generateUuid(),
        entityType: 'QUOTATION',
        entityId: quotationId,
        action: 'UPDATE',
        baseVersion: existing.version,
        dependsOn: syncingCreate ? [syncingCreate.operationId] : [],
        payload,
        createdAt: now,
        attemptCount: 0,
        state: 'PENDING',
        lastError: null
      });
    }
    return updated;
  });
}
