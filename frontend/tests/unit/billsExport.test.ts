import { describe, expect, it } from 'vitest';
import {
  buildPurchasesJsonPayload,
  buildPurchasesSheets,
  buildSalesBillsJsonPayload,
  buildSalesBillsSheets,
  filterInvoicesByMonth,
  filterPurchasesByMonth,
  monthToDateRange
} from '../../src/lib/billsExport';
import type { ClientRecord, InvoiceRecord, PurchaseRecord } from '../../src/types/models';

const sampleClients = [
  { id: 'c1', name: 'Yanshika Enterprises', gstin: '07DXQPR1952A1Z9', stateCode: '07' }
] as ClientRecord[];

const sampleInvoices = [
  {
    id: 'inv-1',
    clientId: 'c1',
    clientName: 'Yanshika Enterprises',
    workOrderNumber: 'ZTSS/WO/26-27/001',
    invoiceNumber: 'ZTSS/INV/26-27/001',
    status: 'ISSUED',
    derivedPaymentStatus: 'PARTIAL',
    invoiceDate: '2026-12-10',
    dueDate: '2026-12-25',
    taxMode: 'INTRA_STATE',
    subtotalAmount: '1000.00',
    cgstAmount: '90.00',
    sgstAmount: '90.00',
    igstAmount: '0.00',
    discountAmount: '0.00',
    siteVisitCharges: '0.00',
    totalAmount: '1180.00',
    paidAmount: '500.00',
    balanceDue: '680.00',
    items: [
      {
        id: 'it-1',
        lineNo: 1,
        description: 'Pressure Gauge',
        hsnSac: '998346',
        qty: '2',
        unit: 'NOS',
        unitRate: '500.00',
        gstRate: '18.00',
        lineAmount: '1000.00',
        taxAmount: '180.00',
        lineTotal: '1180.00'
      }
    ],
    allocations: []
  },
  {
    id: 'inv-2',
    clientId: 'c1',
    clientName: 'Yanshika Enterprises',
    workOrderNumber: 'ZTSS/WO/26-27/002',
    invoiceNumber: 'ZTSS/INV/26-27/002',
    status: 'VOID',
    derivedPaymentStatus: 'VOID',
    invoiceDate: '2026-12-18',
    dueDate: '2027-01-02',
    taxMode: 'INTRA_STATE',
    subtotalAmount: '500.00',
    cgstAmount: '45.00',
    sgstAmount: '45.00',
    igstAmount: '0.00',
    discountAmount: '0.00',
    siteVisitCharges: '0.00',
    totalAmount: '590.00',
    paidAmount: '0.00',
    balanceDue: '0.00',
    items: [],
    allocations: []
  },
  {
    id: 'inv-3',
    clientId: 'c1',
    clientName: 'Yanshika Enterprises',
    workOrderNumber: 'ZTSS/WO/26-27/003',
    invoiceNumber: 'ZTSS/INV/26-27/003',
    status: 'ISSUED',
    derivedPaymentStatus: 'PAID',
    invoiceDate: '2026-11-28',
    dueDate: '2026-12-12',
    taxMode: 'NON_GST',
    subtotalAmount: '2000.00',
    cgstAmount: '0.00',
    sgstAmount: '0.00',
    igstAmount: '0.00',
    discountAmount: '0.00',
    siteVisitCharges: '0.00',
    totalAmount: '2000.00',
    paidAmount: '2000.00',
    balanceDue: '0.00',
    items: [],
    allocations: []
  }
] as unknown as InvoiceRecord[];

const samplePurchases = [
  {
    id: 'p1',
    purchaseNumber: 'ZTSS/PUR/26-27/001',
    billType: 'GST',
    vendorName: 'Metro Lab Supplies',
    vendorGstin: '07AAAAA0000A1Z5',
    billNumber: 'MLS-99',
    purchaseDate: '2026-12-05',
    category: 'EQUIPMENT',
    description: 'Master Gauge',
    hsnSac: '9026',
    taxMode: 'INTRA_STATE',
    taxableAmount: '1000.00',
    gstRate: '18.00',
    cgstAmount: '90.00',
    sgstAmount: '90.00',
    igstAmount: '0.00',
    totalAmount: '1180.00',
    paymentStatus: 'PAID',
    hasBillFile: true,
    billFileName: 'bill.pdf'
  },
  {
    id: 'p2',
    purchaseNumber: 'ZTSS/PUR/26-27/002',
    billType: 'NON_GST',
    vendorName: 'Local Hardware',
    billNumber: 'CASH-12',
    purchaseDate: '2026-11-20',
    category: 'SPARES',
    description: 'Washers',
    taxMode: 'NON_GST',
    taxableAmount: '200.00',
    gstRate: '0.00',
    cgstAmount: '0.00',
    sgstAmount: '0.00',
    igstAmount: '0.00',
    totalAmount: '200.00',
    paymentStatus: 'PAID',
    hasBillFile: false
  }
] as PurchaseRecord[];

describe('billsExport', () => {
  it('computes month date range cleanly including leap years', () => {
    expect(monthToDateRange('2026-12')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(monthToDateRange('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(monthToDateRange('ALL')).toEqual({});
  });

  it('filters sales invoices by month and excludes VOID from summary totals', () => {
    const dec = filterInvoicesByMonth(sampleInvoices, '2026-12');
    expect(dec.map((i) => i.id)).toEqual(['inv-1', 'inv-2']);

    const json = buildSalesBillsJsonPayload({
      invoices: dec,
      clients: sampleClients,
      month: '2026-12'
    });
    expect(json.summary.billCount).toBe(2);
    expect(json.summary.voidCount).toBe(1);
    expect(json.summary.totalBilledInr).toBe('1180.00');
    expect(json.summary.totalPaidInr).toBe('500.00');
    expect(json.summary.totalBalanceDueInr).toBe('680.00');
    expect(json.bills[0].clientGstin).toBe('07DXQPR1952A1Z9');

    const sheets = buildSalesBillsSheets({ invoices: dec, clients: sampleClients });
    expect(sheets).toHaveLength(3);
    expect(sheets.map((s) => s.sheet)).toEqual(['Sales Bills', 'Bill Line Items', 'Payments Applied']);
  });

  it('filters purchases by month and builds JSON + Excel sheet', () => {
    const decPurchases = filterPurchasesByMonth(samplePurchases, '2026-12');
    expect(decPurchases.map((p) => p.id)).toEqual(['p1']);

    const json = buildPurchasesJsonPayload({ purchases: decPurchases, month: '2026-12' });
    expect(json.summary.gstCount).toBe(1);
    expect(json.summary.totalSpendInr).toBe('1180.00');

    const sheets = buildPurchasesSheets(decPurchases);
    expect(sheets).toHaveLength(1);
    expect(sheets[0].sheet).toBe('Purchase Bills');
  });
});
