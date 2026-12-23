import { describe, expect, it } from 'vitest';
import { ZivantaTenantDb } from '../../src/offline/db';
import {
  createCompletionOffline,
  createInvoiceDraftOffline,
  createLeadOffline,
  createScheduleOffline,
  recordPaymentOffline,
  updateLeadOffline,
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

  it('supports NON_GST zero-tax drafts and offline lead creation/stage updates', async () => {
    const db = new ZivantaTenantDb('comp-lead', 'user-lead');
    const nonGstInv = await createInvoiceDraftOffline(db, 'comp-lead', sampleWo, {
      invoiceDate: '2026-12-23',
      dueDate: '2026-12-30',
      taxMode: 'NON_GST',
      siteVisitTaxable: true,
      discountAmount: '0.00',
      siteVisitCharges: '200.00',
      items: [
        {
          description: 'Inspection Service',
          qty: '2',
          unit: 'NOS',
          unitRate: '500.00',
          gstRate: '18'
        }
      ]
    });
    expect(nonGstInv.taxMode).toBe('NON_GST');
    expect(nonGstInv.cgstAmount).toBe('0.00');
    expect(nonGstInv.sgstAmount).toBe('0.00');
    expect(nonGstInv.totalAmount).toBe('1200.00');

    const lead = await createLeadOffline(db, 'comp-lead', {
      title: 'JustDial Calibration Lead',
      contactName: 'Deepak',
      source: 'JUSTDIAL',
      estimatedValueInr: '5000.00'
    });
    expect(lead.stage).toBe('NEW_LEAD');

    const updatedLead = await updateLeadOffline(db, lead, {
      stage: 'CLOSED_LOST',
      lostReason: 'Budget frozen'
    });
    expect(updatedLead.stage).toBe('CLOSED_LOST');

    const leadOps = await db.outbox.filter((o) => o.entityType === 'LEAD').toArray();
    expect(leadOps).toHaveLength(1);
    expect(leadOps[0].payload.lostReason).toBe('Budget frozen');
    db.close();
  });
});
