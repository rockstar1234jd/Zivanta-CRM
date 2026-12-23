import Decimal from 'decimal.js';
import type { TaxMode } from '../types/models';

export interface QuoteLineInput {
  description: string;
  hsnSac?: string;
  qty: string;
  unit: string;
  unitRate: string;
  gstRate: string;
}

export interface ComputedQuoteLine {
  lineNo: number;
  description: string;
  hsnSac: string | null;
  qty: string;
  unit: string;
  unitRate: string;
  gstRate: string;
  lineAmount: string;
  taxAmount: string;
  lineTotal: string;
}

export interface ComputedQuotationTotals {
  lines: ComputedQuoteLine[];
  subtotalAmount: string;
  discountAmount: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  siteVisitCharges: string;
  totalAmount: string;
  advanceAmount: string;
  balanceAmount: string;
}

const HUNDRED = new Decimal(100);

export function calculateQuotationTotals(params: {
  items: QuoteLineInput[];
  taxMode: TaxMode;
  discountAmount: string;
  siteVisitCharges: string;
  siteVisitTaxable: boolean;
  advancePct?: string | number;
  roundingMode?: 'HALF_UP' | 'HALF_EVEN';
}): ComputedQuotationTotals {
  const rm = params.roundingMode === 'HALF_EVEN' ? Decimal.ROUND_HALF_EVEN : Decimal.ROUND_HALF_UP;
  const round2 = (d: Decimal) => d.toDecimalPlaces(2, rm);

  const discount = round2(new Decimal(params.discountAmount || '0'));
  const siteVisit = round2(new Decimal(params.siteVisitCharges || '0'));
  const advPct = new Decimal(params.advancePct ?? 70);

  let subtotal = new Decimal(0);
  let totalLineTaxBeforeDiscount = new Decimal(0);
  const lines: ComputedQuoteLine[] = [];

  params.items.forEach((item, idx) => {
    const qty = new Decimal(item.qty || '0').toDecimalPlaces(3, rm);
    const rate = round2(new Decimal(item.unitRate || '0'));
    const rawGst = round2(new Decimal(item.gstRate || '0'));
    const effectiveGst = params.taxMode === 'EXEMPT' || params.taxMode === 'NON_GST' ? new Decimal(0) : rawGst;

    const lineAmount = round2(qty.mul(rate));
    const lineTax = round2(lineAmount.mul(effectiveGst).div(HUNDRED));
    const lineTotal = round2(lineAmount.add(lineTax));

    subtotal = subtotal.add(lineAmount);
    totalLineTaxBeforeDiscount = totalLineTaxBeforeDiscount.add(lineTax);

    lines.push({
      lineNo: idx + 1,
      description: item.description.trim(),
      hsnSac: item.hsnSac?.trim() || null,
      qty: qty.toFixed(3),
      unit: item.unit?.trim() || 'NOS',
      unitRate: rate.toFixed(2),
      gstRate: effectiveGst.toFixed(2),
      lineAmount: lineAmount.toFixed(2),
      taxAmount: lineTax.toFixed(2),
      lineTotal: lineTotal.toFixed(2)
    });
  });

  let itemsTax = totalLineTaxBeforeDiscount;
  if (discount.gt(0) && subtotal.gt(0)) {
    const netRatio = subtotal.sub(discount).div(subtotal);
    itemsTax = new Decimal(0);
    for (const line of lines) {
      const discountedBase = new Decimal(line.lineAmount).mul(netRatio);
      const discountedLineTax = round2(discountedBase.mul(new Decimal(line.gstRate)).div(HUNDRED));
      itemsTax = itemsTax.add(discountedLineTax);
    }
  }

  let siteVisitTax = new Decimal(0);
  if (params.siteVisitTaxable && params.taxMode !== 'EXEMPT' && params.taxMode !== 'NON_GST' && siteVisit.gt(0)) {
    siteVisitTax = round2(siteVisit.mul(new Decimal(18)).div(HUNDRED));
  }

  const totalTax = round2(itemsTax.add(siteVisitTax));
  let cgst = new Decimal(0);
  let sgst = new Decimal(0);
  let igst = new Decimal(0);

  if (params.taxMode === 'INTRA_STATE') {
    cgst = round2(totalTax.div(2));
    sgst = round2(totalTax.sub(cgst));
  } else if (params.taxMode === 'INTER_STATE') {
    igst = totalTax;
  }

  const total = round2(subtotal.sub(discount).add(cgst).add(sgst).add(igst).add(siteVisit));
  const advanceAmount = round2(total.mul(advPct).div(HUNDRED));
  const balanceAmount = round2(total.sub(advanceAmount));

  return {
    lines,
    subtotalAmount: subtotal.toFixed(2),
    discountAmount: discount.toFixed(2),
    cgstAmount: cgst.toFixed(2),
    sgstAmount: sgst.toFixed(2),
    igstAmount: igst.toFixed(2),
    siteVisitCharges: siteVisit.toFixed(2),
    totalAmount: total.toFixed(2),
    advanceAmount: advanceAmount.toFixed(2),
    balanceAmount: balanceAmount.toFixed(2)
  };
}
