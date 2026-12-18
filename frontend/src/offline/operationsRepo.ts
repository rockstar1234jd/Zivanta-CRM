import { attachmentsApi } from '../lib/api';
import { calculateQuotationTotals, type QuoteLineInput } from '../lib/quotationCalc';
import { generateUuid } from '../lib/uuid';
import type {
  ChecklistItem,
  CompanySettings,
  CompletionRecord,
  InvoiceRecord,
  JobType,
  OutboxOperation,
  PaymentMethod,
  PaymentRecord,
  QueuedAttachmentRecord,
  ScheduleRecord,
  ScheduleStatus,
  ScheduleType,
  TaxMode,
  WorkOrderRecord,
  WorkOrderStatus
} from '../types/models';
import type { ZivantaTenantDb } from './db';

async function sha256Hex(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function updateWorkOrderOffline(
  db: ZivantaTenantDb,
  wo: WorkOrderRecord,
  patch: {
    jobType?: JobType;
    status?: WorkOrderStatus;
    dueDate?: string | null;
    cancelReason?: string | null;
    notes?: string | null;
  }
): Promise<WorkOrderRecord> {
  const now = new Date().toISOString();
  const updated: WorkOrderRecord = {
    ...wo,
    jobType: patch.jobType ?? wo.jobType,
    status: patch.status ?? wo.status,
    dueDate: patch.dueDate !== undefined ? patch.dueDate : wo.dueDate,
    cancelReason: patch.cancelReason !== undefined ? patch.cancelReason : wo.cancelReason,
    notes: patch.notes !== undefined ? patch.notes : wo.notes,
    updatedAt: now,
    syncState: 'PENDING'
  };

  const payload = {
    jobType: updated.jobType,
    status: updated.status,
    assignedTo: updated.assignedTo ?? null,
    dueDate: updated.dueDate ?? null,
    cancelReason: updated.cancelReason ?? null,
    notes: updated.notes ?? null
  };

  await db.transaction('rw', db.workOrders, db.outbox, async () => {
    await db.workOrders.put(updated);
    const existing = await db.outbox
      .where('entityId')
      .equals(wo.id)
      .filter((o) => o.entityType === 'WORK_ORDER' && o.state === 'PENDING')
      .first();

    if (existing) {
      await db.outbox.update(existing.operationId, { payload, createdAt: now });
    } else {
      const op: OutboxOperation = {
        operationId: generateUuid(),
        entityType: 'WORK_ORDER',
        entityId: wo.id,
        action: 'UPDATE',
        baseVersion: wo.version,
        dependsOn: [],
        payload,
        createdAt: now,
        attemptCount: 0,
        state: 'PENDING'
      };
      await db.outbox.put(op);
    }
  });
  return updated;
}

export async function createScheduleOffline(
  db: ZivantaTenantDb,
  companyId: string,
  wo: WorkOrderRecord,
  input: {
    scheduleType: ScheduleType;
    plannedStart: string;
    plannedEnd?: string | null;
    locationText?: string | null;
    notes?: string | null;
  }
): Promise<ScheduleRecord> {
  const id = generateUuid();
  const now = new Date().toISOString();
  const record: ScheduleRecord = {
    id,
    companyId,
    workOrderId: wo.id,
    orderNumber: wo.orderNumber,
    workOrderTitle: wo.title,
    scheduleType: input.scheduleType,
    status: 'PLANNED',
    plannedStart: input.plannedStart,
    plannedEnd: input.plannedEnd ?? null,
    assignedTo: wo.assignedTo ?? null,
    locationText: input.locationText?.trim() || null,
    notes: input.notes?.trim() || null,
    rescheduleReason: null,
    rescheduleCount: 0,
    version: 0,
    createdAt: now,
    updatedAt: now,
    syncState: 'PENDING'
  };

  const payload = {
    workOrderId: wo.id,
    scheduleType: input.scheduleType,
    plannedStart: input.plannedStart,
    plannedEnd: input.plannedEnd ?? null,
    assignedTo: wo.assignedTo ?? null,
    locationText: record.locationText,
    notes: record.notes
  };

  await db.transaction('rw', db.schedules, db.outbox, async () => {
    await db.schedules.put(record);
    await db.outbox.put({
      operationId: generateUuid(),
      entityType: 'SCHEDULE',
      entityId: id,
      action: 'CREATE',
      baseVersion: null,
      dependsOn: [],
      payload,
      createdAt: now,
      attemptCount: 0,
      state: 'PENDING'
    });
  });
  return record;
}

export async function updateScheduleOffline(
  db: ZivantaTenantDb,
  existing: ScheduleRecord,
  patch: {
    status?: ScheduleStatus;
    plannedStart?: string;
    plannedEnd?: string | null;
    locationText?: string | null;
    notes?: string | null;
    rescheduleReason?: string | null;
  }
): Promise<ScheduleRecord> {
  const now = new Date().toISOString();
  const timeChanged =
    patch.plannedStart !== undefined && patch.plannedStart !== existing.plannedStart;
  const updated: ScheduleRecord = {
    ...existing,
    status: patch.status ?? existing.status,
    plannedStart: patch.plannedStart ?? existing.plannedStart,
    plannedEnd: patch.plannedEnd !== undefined ? patch.plannedEnd : existing.plannedEnd,
    locationText: patch.locationText !== undefined ? patch.locationText : existing.locationText,
    notes: patch.notes !== undefined ? patch.notes : existing.notes,
    rescheduleReason: patch.rescheduleReason ?? existing.rescheduleReason,
    rescheduleCount: timeChanged ? existing.rescheduleCount + 1 : existing.rescheduleCount,
    updatedAt: now,
    syncState: 'PENDING'
  };

  const payload = {
    scheduleType: updated.scheduleType,
    status: updated.status,
    plannedStart: updated.plannedStart,
    plannedEnd: updated.plannedEnd ?? null,
    assignedTo: updated.assignedTo ?? null,
    locationText: updated.locationText ?? null,
    notes: updated.notes ?? null,
    rescheduleReason: patch.rescheduleReason ?? null
  };

  await db.transaction('rw', db.schedules, db.outbox, async () => {
    await db.schedules.put(updated);
    const pendingCreate = await db.outbox
      .where('entityId')
      .equals(existing.id)
      .filter((o) => o.entityType === 'SCHEDULE' && o.state === 'PENDING' && o.action === 'CREATE')
      .first();

    if (pendingCreate) {
      await db.outbox.update(pendingCreate.operationId, {
        payload: {
          workOrderId: existing.workOrderId,
          scheduleType: updated.scheduleType,
          plannedStart: updated.plannedStart,
          plannedEnd: updated.plannedEnd ?? null,
          assignedTo: updated.assignedTo ?? null,
          locationText: updated.locationText ?? null,
          notes: updated.notes ?? null
        },
        createdAt: now
      });
    } else {
      const pendingUpdate = await db.outbox
        .where('entityId')
        .equals(existing.id)
        .filter((o) => o.entityType === 'SCHEDULE' && o.state === 'PENDING' && o.action === 'UPDATE')
        .first();
      if (pendingUpdate) {
        await db.outbox.update(pendingUpdate.operationId, { payload, createdAt: now });
      } else {
        await db.outbox.put({
          operationId: generateUuid(),
          entityType: 'SCHEDULE',
          entityId: existing.id,
          action: 'UPDATE',
          baseVersion: existing.version,
          dependsOn: [],
          payload,
          createdAt: now,
          attemptCount: 0,
          state: 'PENDING'
        });
      }
    }
  });
  return updated;
}

export async function createCompletionOffline(
  db: ZivantaTenantDb,
  companyId: string,
  wo: WorkOrderRecord,
  input: {
    completionDate: string;
    checklist: ChecklistItem[];
    checklistPassed: boolean;
    notes?: string | null;
    items: { workOrderItemId: string; qtyCompleted: string }[];
  }
): Promise<CompletionRecord> {
  const id = generateUuid();
  const now = new Date().toISOString();

  const record: CompletionRecord = {
    id,
    companyId,
    workOrderId: wo.id,
    completionDate: input.completionDate,
    checklist: input.checklist,
    checklistPassed: input.checklistPassed,
    notes: input.notes?.trim() || null,
    evidenceAttachmentId: null,
    recordedBy: null,
    version: 0,
    createdAt: now,
    items: input.items.map((i) => ({
      id: generateUuid(),
      workOrderItemId: i.workOrderItemId,
      qtyCompleted: i.qtyCompleted
    })),
    syncState: 'PENDING'
  };

  // Optimistically update local workOrder completedQty + status
  const updatedItems = wo.items.map((wi) => {
    const delta = input.items.find((x) => x.workOrderItemId === wi.id);
    if (!delta) return wi;
    const sum = Number(wi.completedQty) + Number(delta.qtyCompleted);
    return { ...wi, completedQty: sum.toFixed(3) };
  });
  const allDone = updatedItems.every((wi) => Number(wi.completedQty) >= Number(wi.orderedQty));
  const nextStatus: WorkOrderStatus =
    allDone && input.checklistPassed ? 'COMPLETED' : 'PARTIALLY_COMPLETED';
  const updatedWo: WorkOrderRecord = {
    ...wo,
    status: nextStatus,
    items: updatedItems,
    updatedAt: now
  };

  await db.transaction('rw', db.completions, db.workOrders, db.outbox, async () => {
    await db.completions.put(record);
    await db.workOrders.put(updatedWo);
    await db.outbox.put({
      operationId: generateUuid(),
      entityType: 'COMPLETION',
      entityId: id,
      action: 'CREATE',
      baseVersion: null,
      dependsOn: [],
      payload: {
        workOrderId: wo.id,
        completionDate: input.completionDate,
        checklist: input.checklist,
        checklistPassed: input.checklistPassed,
        notes: record.notes,
        items: input.items
      },
      createdAt: now,
      attemptCount: 0,
      state: 'PENDING'
    });
  });

  return record;
}

export async function createInvoiceDraftOffline(
  db: ZivantaTenantDb,
  companyId: string,
  wo: WorkOrderRecord,
  input: {
    invoiceDate: string;
    dueDate: string;
    taxMode: TaxMode;
    siteVisitTaxable: boolean;
    discountAmount: string;
    siteVisitCharges: string;
    notes?: string | null;
    items: QuoteLineInput[];
  },
  settings?: CompanySettings | null
): Promise<InvoiceRecord> {
  const id = generateUuid();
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

  const record: InvoiceRecord = {
    id,
    companyId,
    workOrderId: wo.id,
    workOrderNumber: wo.orderNumber,
    clientId: wo.clientId,
    clientName: wo.clientName,
    invoiceNumber: null,
    status: 'DRAFT',
    derivedPaymentStatus: 'UNPAID',
    invoiceDate: input.invoiceDate,
    dueDate: input.dueDate,
    taxMode: input.taxMode,
    siteVisitTaxable: input.siteVisitTaxable,
    subtotalAmount: computed.subtotalAmount,
    cgstAmount: computed.cgstAmount,
    sgstAmount: computed.sgstAmount,
    igstAmount: computed.igstAmount,
    discountAmount: computed.discountAmount,
    siteVisitCharges: computed.siteVisitCharges,
    totalAmount: computed.totalAmount,
    paidAmount: '0.00',
    balanceDue: computed.totalAmount,
    notes: input.notes?.trim() || null,
    issuedSnapshot: null,
    issuedAt: null,
    voidReason: null,
    version: 0,
    createdAt: now,
    updatedAt: now,
    items: computed.lines.map((l) => ({
      id: generateUuid(),
      lineNo: l.lineNo,
      description: l.description,
      hsnSac: l.hsnSac ?? null,
      qty: l.qty,
      unit: l.unit,
      unitRate: l.unitRate,
      gstRate: l.gstRate,
      lineAmount: l.lineAmount,
      taxAmount: l.taxAmount,
      lineTotal: l.lineTotal
    })),
    allocations: [],
    syncState: 'PENDING'
  };

  const payload = {
    workOrderId: wo.id,
    invoiceDate: input.invoiceDate,
    dueDate: input.dueDate,
    taxMode: input.taxMode,
    siteVisitTaxable: input.siteVisitTaxable,
    discountAmount: input.discountAmount || '0.00',
    siteVisitCharges: input.siteVisitCharges || '0.00',
    notes: record.notes,
    items: input.items.map((i) => ({
      description: i.description.trim(),
      hsnSac: i.hsnSac?.trim() || null,
      qty: i.qty,
      unit: i.unit || 'NOS',
      unitRate: i.unitRate,
      gstRate: i.gstRate
    }))
  };

  await db.transaction('rw', db.invoices, db.outbox, async () => {
    await db.invoices.put(record);
    await db.outbox.put({
      operationId: generateUuid(),
      entityType: 'INVOICE',
      entityId: id,
      action: 'CREATE',
      baseVersion: null,
      dependsOn: [],
      payload,
      createdAt: now,
      attemptCount: 0,
      state: 'PENDING'
    });
  });
  return record;
}

export async function recordPaymentOffline(
  db: ZivantaTenantDb,
  companyId: string,
  input: {
    clientId: string;
    clientName: string;
    workOrderId?: string | null;
    workOrderNumber?: string | null;
    amount: string;
    paymentDate: string;
    method: PaymentMethod;
    referenceNo?: string | null;
    advance: boolean;
    notes?: string | null;
  }
): Promise<PaymentRecord> {
  const id = generateUuid();
  const now = new Date().toISOString();

  const record: PaymentRecord = {
    id,
    companyId,
    clientId: input.clientId,
    clientName: input.clientName,
    workOrderId: input.workOrderId ?? null,
    workOrderNumber: input.workOrderNumber ?? null,
    amount: Number(input.amount).toFixed(2),
    allocatedAmount: '0.00',
    unallocatedAmount: Number(input.amount).toFixed(2),
    currency: 'INR',
    paymentDate: input.paymentDate,
    method: input.method,
    referenceNo: input.referenceNo?.trim() || null,
    status: 'RECORDED',
    advance: input.advance,
    notes: input.notes?.trim() || null,
    version: 0,
    createdAt: now,
    updatedAt: now,
    allocations: [],
    syncState: 'PENDING'
  };

  // Never coalesce payments! Every payment record is append-only financial event.
  await db.transaction('rw', db.payments, db.outbox, async () => {
    await db.payments.put(record);
    await db.outbox.put({
      operationId: generateUuid(),
      entityType: 'PAYMENT',
      entityId: id,
      action: 'CREATE',
      baseVersion: null,
      dependsOn: [],
      payload: {
        clientId: input.clientId,
        workOrderId: input.workOrderId ?? null,
        amount: record.amount,
        paymentDate: input.paymentDate,
        method: input.method,
        referenceNo: record.referenceNo,
        advance: input.advance,
        notes: record.notes
      },
      createdAt: now,
      attemptCount: 0,
      state: 'PENDING'
    });
  });

  return record;
}

export async function uploadOrQueueAttachment(
  db: ZivantaTenantDb,
  entityType: string,
  entityId: string,
  file: File,
  online: boolean
): Promise<{ mode: 'UPLOADED' | 'QUEUED'; id: string }> {
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Attachment exceeds maximum size of 15 MB.');
  }
  if (online && navigator.onLine) {
    try {
      const saved = await attachmentsApi.upload(entityType, entityId, file);
      return { mode: 'UPLOADED', id: saved.id };
    } catch {
      // fall through to offline queue on network disruption
    }
  }

  // Check IndexedDB storage headroom before persisting Blob
  if (navigator.storage?.estimate) {
    const est = await navigator.storage.estimate();
    if (est.quota && est.usage && est.usage + file.size > est.quota * 0.9) {
      throw new Error('Insufficient browser offline storage quota for this attachment.');
    }
  }

  const id = generateUuid();
  const hash = await sha256Hex(file);
  const queued: QueuedAttachmentRecord = {
    id,
    entityType,
    entityId,
    fileName: file.name,
    mimeType: file.type || 'application/octet-stream',
    sizeBytes: file.size,
    sha256: hash,
    blob: file,
    state: 'PENDING',
    createdAt: new Date().toISOString()
  };
  await db.attachmentsQueue.put(queued);
  return { mode: 'QUEUED', id };
}
