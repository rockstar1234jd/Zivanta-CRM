import { describe, expect, it } from 'vitest';
import { ZivantaTenantDb } from '../../src/offline/db';
import {
  createCompletionOffline,
  createInvoiceDraftOffline,
  createScheduleOffline,
  recordPaymentOffline,
  updateScheduleOffline
} from '../../src/offline/operationsRepo';
import type { WorkOrderRecord } from '../../src/types/models';

const sampleWo: WorkOrderRecord = {
  id: 'wo-1',
  companyId: 'comp-1',
  clientId: 'client-1',
  clientName: 'Test Labs Ltd',
  quotationId: 'q-1',
  orderNumber: 'ZTSS/WO/26-27/101',
  jobType: 'SERVICE',
  title: 'Gauge Calibration',
  status: 'OPEN',
  version: 0,
  createdAt: '2026-11-05T00:00:00Z',
  updatedAt: '2026-11-05T00:00:00Z',
  items: [
    {
      id: 'woi-1',
      lineNo: 1,
      description: 'Pressure Gauge',
      orderedQty: '4.000',
      completedQty: '0.000',
      unit: 'NOS',
      unitRate: '450.00',
      gstRate: '18.00'
    }
  ],
  purchaseOrders: [],
  syncState: 'SYNCED'
};

describe('operationsRepo offline workflows', () => {
  it('coalesces schedule edits cleanly and updates partial/full completion state', async () => {
    const db = new ZivantaTenantDb('comp-ops', 'user-ops');
    await db.workOrders.put(sampleWo);

    const sched = await createScheduleOffline(db, 'comp-ops', sampleWo, {
      scheduleType: 'SITE_VISIT',
      plannedStart: '2026-11-10T09:00:00Z',
      locationText: 'Site A'
    });
    expect(sched.syncState).toBe('PENDING');

    const resched = await updateScheduleOffline(db, sched, {
      plannedStart: '2026-11-11T10:00:00Z',
      rescheduleReason: 'Site access delayed'
    });
    expect(resched.rescheduleCount).toBe(1);

    const schedOps = await db.outbox.where('entityId').equals(sched.id).toArray();
    expect(schedOps).toHaveLength(1);
    expect(schedOps[0].action).toBe('CREATE');

    await createCompletionOffline(db, 'comp-ops', sampleWo, {
      completionDate: '2026-11-11',
      checklist: [{ label: 'Master verified', done: true }],
      checklistPassed: true,
      items: [{ workOrderItemId: 'woi-1', qtyCompleted: '2.000' }]
    });
    const woAfterPartial = await db.workOrders.get('wo-1');
    expect(woAfterPartial?.status).toBe('PARTIALLY_COMPLETED');

    await createCompletionOffline(db, 'comp-ops', woAfterPartial!, {
      completionDate: '2026-11-12',
      checklist: [{ label: 'Master verified', done: true }],
      checklistPassed: true,
      items: [{ workOrderItemId: 'woi-1', qtyCompleted: '2.000' }]
    });
    const woAfterFull = await db.workOrders.get('wo-1');
    expect(woAfterFull?.status).toBe('COMPLETED');

    db.close();
  });

  it('drafts invoices in INR and never coalesces provisional payments', async () => {
    const db = new ZivantaTenantDb('comp-bill', 'user-bill');
    const inv = await createInvoiceDraftOffline(db, 'comp-bill', sampleWo, {
      invoiceDate: '2026-11-12',
      dueDate: '2026-11-27',
      taxMode: 'INTRA_STATE',
      siteVisitTaxable: false,
      discountAmount: '0.00',
      siteVisitCharges: '500.00',
      items: [
        {
          description: 'Pressure Gauge',
          hsnSac: '998739',
          qty: '2',
          unit: 'NOS',
          unitRate: '450.00',
          gstRate: '18'
        }
      ]
    });
    expect(inv.totalAmount).toBe('1562.00');
    expect(inv.status).toBe('DRAFT');

    await recordPaymentOffline(db, 'comp-bill', {
      clientId: 'client-1',
      clientName: 'Test Labs Ltd',
      amount: '500.00',
      paymentDate: '2026-11-12',
      method: 'UPI',
      advance: true
    });
    await recordPaymentOffline(db, 'comp-bill', {
      clientId: 'client-1',
      clientName: 'Test Labs Ltd',
      amount: '500.00',
      paymentDate: '2026-11-12',
      method: 'CASH',
      advance: false
    });

    const payOps = await db.outbox.filter((o) => o.entityType === 'PAYMENT').toArray();
    expect(payOps).toHaveLength(2);
    db.close();
  });
});
