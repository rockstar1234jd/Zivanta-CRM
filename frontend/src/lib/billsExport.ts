import Decimal from 'decimal.js';
import type { Row, Sheet } from 'write-excel-file/browser';
import type { ClientRecord, InvoiceRecord, PurchaseRecord } from '../types/models';

function toNum(val?: string | number | null): number {
  const n = Number(val ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function sumDecimals(values: Array<string | number | null | undefined>): string {
  return values
    .reduce((acc, v) => acc.plus(new Decimal(v ?? 0)), new Decimal(0))
    .toDecimalPlaces(2)
    .toFixed(2);
}

/** Computes inclusive [from, to] ISO dates for a YYYY-MM string (or undefined when 'ALL'). */
export function monthToDateRange(month: string): { from?: string; to?: string } {
  if (!month || month === 'ALL' || !/^\d{4}-\d{2}$/.test(month)) {
    return {};
  }
  const [yStr, mStr] = month.split('-');
  const year = Number(yStr);
  const m = Number(mStr);
  const lastDay = new Date(Date.UTC(year, m, 0)).getUTCDate();
  return {
    from: `${yStr}-${mStr}-01`,
    to: `${yStr}-${mStr}-${String(lastDay).padStart(2, '0')}`
  };
}

/** Filters sales invoices by YYYY-MM month (or returns all when month is 'ALL') sorted chronologically. */
export function filterInvoicesByMonth(invoices: InvoiceRecord[], month: string): InvoiceRecord[] {
  const filtered =
    !month || month === 'ALL'
      ? [...invoices]
      : invoices.filter((inv) => inv.invoiceDate.startsWith(month));

  return filtered.sort((a, b) => {
    const dateCmp = a.invoiceDate.localeCompare(b.invoiceDate);
    if (dateCmp !== 0) return dateCmp;
    return (a.invoiceNumber ?? a.id).localeCompare(b.invoiceNumber ?? b.id);
  });
}

/** Filters purchase bills by YYYY-MM month (or returns all when month is 'ALL') sorted chronologically. */
export function filterPurchasesByMonth(purchases: PurchaseRecord[], month: string): PurchaseRecord[] {
  const filtered =
    !month || month === 'ALL'
      ? [...purchases]
      : purchases.filter((p) => p.purchaseDate.startsWith(month));

  return filtered.sort((a, b) => {
    const dateCmp = a.purchaseDate.localeCompare(b.purchaseDate);
    if (dateCmp !== 0) return dateCmp;
    return a.purchaseNumber.localeCompare(b.purchaseNumber);
  });
}

export function buildSalesBillsJsonPayload(params: {
  invoices: InvoiceRecord[];
  clients: ClientRecord[];
  month: string;
  companyName?: string;
}) {
  const clientById = new Map(params.clients.map((c) => [c.id, c]));
  const active = params.invoices.filter((i) => i.status !== 'VOID');

  return {
    exportType: 'ZIVANTA_SALES_BILLS',
    exportedAt: new Date().toISOString(),
    month: params.month || 'ALL',
    companyName: params.companyName ?? 'Zivanta Technical Solution & Services',
    summary: {
      billCount: params.invoices.length,
      issuedCount: params.invoices.filter((i) => i.status === 'ISSUED').length,
      draftCount: params.invoices.filter((i) => i.status === 'DRAFT').length,
      voidCount: params.invoices.filter((i) => i.status === 'VOID').length,
      gstCount: active.filter((i) => i.taxMode !== 'NON_GST').length,
      nonGstCount: active.filter((i) => i.taxMode === 'NON_GST').length,
      subtotalInr: sumDecimals(active.map((i) => i.subtotalAmount)),
      cgstInr: sumDecimals(active.map((i) => i.cgstAmount)),
      sgstInr: sumDecimals(active.map((i) => i.sgstAmount)),
      igstInr: sumDecimals(active.map((i) => i.igstAmount)),
      totalBilledInr: sumDecimals(active.map((i) => i.totalAmount)),
      totalPaidInr: sumDecimals(active.map((i) => i.paidAmount)),
      totalBalanceDueInr: sumDecimals(active.map((i) => i.balanceDue))
    },
    bills: params.invoices.map((inv) => {
      const client = clientById.get(inv.clientId);
      return {
        id: inv.id,
        invoiceNumber: inv.invoiceNumber ?? 'DRAFT',
        status: inv.status,
        paymentStatus: inv.derivedPaymentStatus,
        invoiceDate: inv.invoiceDate,
        dueDate: inv.dueDate,
        taxMode: inv.taxMode,
        billCategory: inv.taxMode === 'NON_GST' ? 'NON_GST' : 'GST',
        workOrderNumber: inv.workOrderNumber,
        clientId: inv.clientId,
        clientName: inv.clientName,
        clientGstin: client?.gstin ?? null,
        clientStateCode: client?.stateCode ?? null,
        subtotalAmount: inv.subtotalAmount,
        cgstAmount: inv.cgstAmount,
        sgstAmount: inv.sgstAmount,
        igstAmount: inv.igstAmount,
        discountAmount: inv.discountAmount,
        siteVisitCharges: inv.siteVisitCharges,
        totalAmount: inv.totalAmount,
        paidAmount: inv.paidAmount,
        balanceDue: inv.balanceDue,
        notes: inv.notes ?? null,
        issuedAt: inv.issuedAt ?? null,
        items: inv.items,
        allocations: inv.allocations ?? []
      };
    })
  };
}

export function buildSalesBillsSheets(params: {
  invoices: InvoiceRecord[];
  clients: ClientRecord[];
}): Sheet<Blob>[] {
  const clientById = new Map(params.clients.map((c) => [c.id, c]));
  const active = params.invoices.filter((i) => i.status !== 'VOID');

  const billHeader: Row = [
    { value: 'Invoice No.', fontWeight: 'bold' },
    { value: 'Status', fontWeight: 'bold' },
    { value: 'Payment Status', fontWeight: 'bold' },
    { value: 'Invoice Date', fontWeight: 'bold' },
    { value: 'Due Date', fontWeight: 'bold' },
    { value: 'Client Name', fontWeight: 'bold' },
    { value: 'Client GSTIN', fontWeight: 'bold' },
    { value: 'Work Order', fontWeight: 'bold' },
    { value: 'Tax Mode', fontWeight: 'bold' },
    { value: 'Subtotal (INR)', fontWeight: 'bold' },
    { value: 'CGST (INR)', fontWeight: 'bold' },
    { value: 'SGST (INR)', fontWeight: 'bold' },
    { value: 'IGST (INR)', fontWeight: 'bold' },
    { value: 'Discount (INR)', fontWeight: 'bold' },
    { value: 'Site Visit (INR)', fontWeight: 'bold' },
    { value: 'Total (INR)', fontWeight: 'bold' },
    { value: 'Paid (INR)', fontWeight: 'bold' },
    { value: 'Balance Due (INR)', fontWeight: 'bold' },
    { value: 'Notes', fontWeight: 'bold' }
  ];

  const billRows: Row[] = params.invoices.map((inv) => {
    const client = clientById.get(inv.clientId);
    return [
      { value: inv.invoiceNumber ?? 'DRAFT' },
      { value: inv.status },
      { value: inv.derivedPaymentStatus },
      { value: inv.invoiceDate },
      { value: inv.dueDate },
      { value: inv.clientName },
      { value: client?.gstin ?? '' },
      { value: inv.workOrderNumber },
      { value: inv.taxMode },
      { value: toNum(inv.subtotalAmount), type: Number, format: '#,##0.00' },
      { value: toNum(inv.cgstAmount), type: Number, format: '#,##0.00' },
      { value: toNum(inv.sgstAmount), type: Number, format: '#,##0.00' },
      { value: toNum(inv.igstAmount), type: Number, format: '#,##0.00' },
      { value: toNum(inv.discountAmount), type: Number, format: '#,##0.00' },
      { value: toNum(inv.siteVisitCharges), type: Number, format: '#,##0.00' },
      { value: toNum(inv.totalAmount), type: Number, format: '#,##0.00' },
      { value: toNum(inv.paidAmount), type: Number, format: '#,##0.00' },
      { value: toNum(inv.balanceDue), type: Number, format: '#,##0.00' },
      { value: inv.notes ?? '' }
    ];
  });

  const billTotalsRow: Row = [
    { value: 'TOTAL (excl. VOID)', fontWeight: 'bold' },
    { value: `${active.length} active`, fontWeight: 'bold' },
    { value: '' },
    { value: '' },
    { value: '' },
    { value: '' },
    { value: '' },
    { value: '' },
    { value: '' },
    { value: Number(sumDecimals(active.map((i) => i.subtotalAmount))), type: Number, format: '#,##0.00', fontWeight: 'bold' },
    { value: Number(sumDecimals(active.map((i) => i.cgstAmount))), type: Number, format: '#,##0.00', fontWeight: 'bold' },
    { value: Number(sumDecimals(active.map((i) => i.sgstAmount))), type: Number, format: '#,##0.00', fontWeight: 'bold' },
    { value: Number(sumDecimals(active.map((i) => i.igstAmount))), type: Number, format: '#,##0.00', fontWeight: 'bold' },
    { value: Number(sumDecimals(active.map((i) => i.discountAmount))), type: Number, format: '#,##0.00', fontWeight: 'bold' },
    { value: Number(sumDecimals(active.map((i) => i.siteVisitCharges))), type: Number, format: '#,##0.00', fontWeight: 'bold' },
    { value: Number(sumDecimals(active.map((i) => i.totalAmount))), type: Number, format: '#,##0.00', fontWeight: 'bold' },
    { value: Number(sumDecimals(active.map((i) => i.paidAmount))), type: Number, format: '#,##0.00', fontWeight: 'bold' },
    { value: Number(sumDecimals(active.map((i) => i.balanceDue))), type: Number, format: '#,##0.00', fontWeight: 'bold' },
    { value: '' }
  ];

  const itemsHeader: Row = [
    { value: 'Invoice No.', fontWeight: 'bold' },
    { value: 'Invoice Date', fontWeight: 'bold' },
    { value: 'Client Name', fontWeight: 'bold' },
    { value: 'Line No.', fontWeight: 'bold' },
    { value: 'Description', fontWeight: 'bold' },
    { value: 'HSN/SAC', fontWeight: 'bold' },
    { value: 'Qty', fontWeight: 'bold' },
    { value: 'Unit', fontWeight: 'bold' },
    { value: 'Rate (INR)', fontWeight: 'bold' },
    { value: 'GST %', fontWeight: 'bold' },
    { value: 'Amount (INR)', fontWeight: 'bold' },
    { value: 'Tax (INR)', fontWeight: 'bold' },
    { value: 'Line Total (INR)', fontWeight: 'bold' }
  ];

  const itemRows: Row[] = params.invoices.flatMap((inv) =>
    (inv.items ?? []).map((it) => [
      { value: inv.invoiceNumber ?? 'DRAFT' },
      { value: inv.invoiceDate },
      { value: inv.clientName },
      { value: it.lineNo, type: Number },
      { value: it.description },
      { value: it.hsnSac ?? '' },
      { value: toNum(it.qty), type: Number },
      { value: it.unit },
      { value: toNum(it.unitRate), type: Number, format: '#,##0.00' },
      { value: toNum(it.gstRate), type: Number, format: '0.00' },
      { value: toNum(it.lineAmount), type: Number, format: '#,##0.00' },
      { value: toNum(it.taxAmount), type: Number, format: '#,##0.00' },
      { value: toNum(it.lineTotal), type: Number, format: '#,##0.00' }
    ])
  );

  const paymentHeader: Row = [
    { value: 'Invoice No.', fontWeight: 'bold' },
    { value: 'Client Name', fontWeight: 'bold' },
    { value: 'Payment Date', fontWeight: 'bold' },
    { value: 'Method', fontWeight: 'bold' },
    { value: 'Reference / UTR', fontWeight: 'bold' },
    { value: 'Advance', fontWeight: 'bold' },
    { value: 'Allocated Amount (INR)', fontWeight: 'bold' }
  ];

  const paymentRows: Row[] = params.invoices.flatMap((inv) =>
    (inv.allocations ?? []).map((al) => [
      { value: inv.invoiceNumber ?? 'DRAFT' },
      { value: inv.clientName },
      { value: al.paymentDate },
      { value: al.method },
      { value: al.paymentReference ?? '' },
      { value: al.advance ? 'Yes' : 'No' },
      { value: toNum(al.allocatedAmount), type: Number, format: '#,##0.00' }
    ])
  );

  return [
    {
      sheet: 'Sales Bills',
      data: [billHeader, ...billRows, billTotalsRow],
      columns: [
        { width: 20 }, { width: 10 }, { width: 15 }, { width: 13 }, { width: 13 },
        { width: 28 }, { width: 18 }, { width: 18 }, { width: 14 }, { width: 15 },
        { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 15 },
        { width: 15 }, { width: 15 }, { width: 16 }, { width: 28 }
      ]
    },
    {
      sheet: 'Bill Line Items',
      data: [itemsHeader, ...itemRows],
      columns: [
        { width: 20 }, { width: 13 }, { width: 26 }, { width: 9 }, { width: 38 },
        { width: 12 }, { width: 10 }, { width: 10 }, { width: 14 }, { width: 10 },
        { width: 15 }, { width: 14 }, { width: 16 }
      ]
    },
    {
      sheet: 'Payments Applied',
      data: [paymentHeader, ...paymentRows],
      columns: [
        { width: 20 }, { width: 26 }, { width: 14 }, { width: 16 }, { width: 24 },
        { width: 10 }, { width: 20 }
      ]
    }
  ];
}

export function buildPurchasesJsonPayload(params: {
  purchases: PurchaseRecord[];
  month: string;
  companyName?: string;
}) {
  const bills = params.purchases;
  return {
    exportType: 'ZIVANTA_PURCHASE_BILLS',
    exportedAt: new Date().toISOString(),
    month: params.month || 'ALL',
    companyName: params.companyName ?? 'Zivanta Technical Solution & Services',
    summary: {
      billCount: bills.length,
      gstCount: bills.filter((p) => p.billType === 'GST').length,
      nonGstCount: bills.filter((p) => p.billType === 'NON_GST').length,
      withAttachedBillFile: bills.filter((p) => p.hasBillFile).length,
      totalTaxableInr: sumDecimals(bills.map((p) => p.taxableAmount)),
      totalCgstInr: sumDecimals(bills.map((p) => p.cgstAmount)),
      totalSgstInr: sumDecimals(bills.map((p) => p.sgstAmount)),
      totalIgstInr: sumDecimals(bills.map((p) => p.igstAmount)),
      totalSpendInr: sumDecimals(bills.map((p) => p.totalAmount))
    },
    bills
  };
}

export function buildPurchasesSheets(purchases: PurchaseRecord[]): Sheet<Blob>[] {
  const header: Row = [
    { value: 'Purchase #', fontWeight: 'bold' },
    { value: 'Bill Type', fontWeight: 'bold' },
    { value: 'Date', fontWeight: 'bold' },
    { value: 'Vendor Name', fontWeight: 'bold' },
    { value: 'Vendor GSTIN', fontWeight: 'bold' },
    { value: 'Vendor Bill #', fontWeight: 'bold' },
    { value: 'Category', fontWeight: 'bold' },
    { value: 'Description', fontWeight: 'bold' },
    { value: 'HSN/SAC', fontWeight: 'bold' },
    { value: 'Taxable (INR)', fontWeight: 'bold' },
    { value: 'GST %', fontWeight: 'bold' },
    { value: 'CGST (INR)', fontWeight: 'bold' },
    { value: 'SGST (INR)', fontWeight: 'bold' },
    { value: 'IGST (INR)', fontWeight: 'bold' },
    { value: 'Total (INR)', fontWeight: 'bold' },
    { value: 'Payment Status', fontWeight: 'bold' },
    { value: 'Method', fontWeight: 'bold' },
    { value: 'Reference', fontWeight: 'bold' },
    { value: 'Bill Uploaded', fontWeight: 'bold' }
  ];

  const rows: Row[] = purchases.map((p) => [
    { value: p.purchaseNumber },
    { value: p.billType },
    { value: p.purchaseDate },
    { value: p.vendorName },
    { value: p.vendorGstin ?? '' },
    { value: p.billNumber },
    { value: p.category },
    { value: p.description },
    { value: p.hsnSac ?? '' },
    { value: toNum(p.taxableAmount), type: Number, format: '#,##0.00' },
    { value: toNum(p.gstRate), type: Number, format: '0.00' },
    { value: toNum(p.cgstAmount), type: Number, format: '#,##0.00' },
    { value: toNum(p.sgstAmount), type: Number, format: '#,##0.00' },
    { value: toNum(p.igstAmount), type: Number, format: '#,##0.00' },
    { value: toNum(p.totalAmount), type: Number, format: '#,##0.00' },
    { value: p.paymentStatus },
    { value: p.paymentMethod ?? '' },
    { value: p.paymentReference ?? '' },
    { value: p.hasBillFile ? p.billFileName ?? 'Yes' : 'No' }
  ]);

  const totals: Row = [
    { value: 'TOTAL', fontWeight: 'bold' },
    { value: `${purchases.length} bills`, fontWeight: 'bold' },
    { value: '' },
    { value: '' },
    { value: '' },
    { value: '' },
    { value: '' },
    { value: '' },
    { value: '' },
    { value: Number(sumDecimals(purchases.map((p) => p.taxableAmount))), type: Number, format: '#,##0.00', fontWeight: 'bold' },
    { value: '' },
    { value: Number(sumDecimals(purchases.map((p) => p.cgstAmount))), type: Number, format: '#,##0.00', fontWeight: 'bold' },
    { value: Number(sumDecimals(purchases.map((p) => p.sgstAmount))), type: Number, format: '#,##0.00', fontWeight: 'bold' },
    { value: Number(sumDecimals(purchases.map((p) => p.igstAmount))), type: Number, format: '#,##0.00', fontWeight: 'bold' },
    { value: Number(sumDecimals(purchases.map((p) => p.totalAmount))), type: Number, format: '#,##0.00', fontWeight: 'bold' },
    { value: '' },
    { value: '' },
    { value: '' },
    { value: '' }
  ];

  return [
    {
      sheet: 'Purchase Bills',
      data: [header, ...rows, totals],
      columns: [
        { width: 18 }, { width: 10 }, { width: 13 }, { width: 26 }, { width: 18 },
        { width: 18 }, { width: 18 }, { width: 32 }, { width: 12 }, { width: 15 },
        { width: 10 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 15 },
        { width: 15 }, { width: 14 }, { width: 20 }, { width: 22 }
      ]
    }
  ];
}

function triggerJsonDownload(payload: unknown, fileName: string): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function downloadSalesBillsJson(params: {
  invoices: InvoiceRecord[];
  clients: ClientRecord[];
  month: string;
  companyName?: string;
}): void {
  const suffix = params.month && params.month !== 'ALL' ? params.month : 'all-months';
  const payload = buildSalesBillsJsonPayload(params);
  triggerJsonDownload(payload, `zivanta-bills-${suffix}.json`);
}

export async function downloadSalesBillsExcel(params: {
  invoices: InvoiceRecord[];
  clients: ClientRecord[];
  month: string;
}): Promise<void> {
  const suffix = params.month && params.month !== 'ALL' ? params.month : 'all-months';
  const sheets = buildSalesBillsSheets(params);
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  await writeXlsxFile(sheets).toFile(`zivanta-bills-${suffix}.xlsx`);
}

export function downloadPurchasesJson(params: {
  purchases: PurchaseRecord[];
  month: string;
  companyName?: string;
}): void {
  const suffix = params.month && params.month !== 'ALL' ? params.month : 'all-months';
  const payload = buildPurchasesJsonPayload(params);
  triggerJsonDownload(payload, `zivanta-purchases-${suffix}.json`);
}

export async function downloadPurchasesExcel(params: {
  purchases: PurchaseRecord[];
  month: string;
}): Promise<void> {
  const suffix = params.month && params.month !== 'ALL' ? params.month : 'all-months';
  const sheets = buildPurchasesSheets(params.purchases);
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  await writeXlsxFile(sheets).toFile(`zivanta-purchases-${suffix}.xlsx`);
}
