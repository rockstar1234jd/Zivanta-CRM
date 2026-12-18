import { describe, expect, it } from 'vitest';
import { calculateQuotationTotals } from '../../src/lib/quotationCalc';

describe('Sprint 3 decimal.js quotation calculator parity', () => {
  it('matches A02 sample fixture: 2 pressure gauges @ 450 + 18% GST + 500 site visit = 1562.00 and 70/30 split', () => {
    const res = calculateQuotationTotals({
      items: [
        {
          description: 'Pressure Gauge',
          qty: '2',
          unit: 'NOS',
          unitRate: '450.00',
          gstRate: '18'
        }
      ],
      taxMode: 'INTRA_STATE',
      discountAmount: '0.00',
      siteVisitCharges: '500.00',
      siteVisitTaxable: false,
      advancePct: 70,
      roundingMode: 'HALF_UP'
    });

    expect(res.subtotalAmount).toBe('900.00');
    expect(res.cgstAmount).toBe('81.00');
    expect(res.sgstAmount).toBe('81.00');
    expect(res.igstAmount).toBe('0.00');
    expect(res.siteVisitCharges).toBe('500.00');
    expect(res.totalAmount).toBe('1562.00');
    expect(res.lines[0].lineTotal).toBe('1062.00');
    expect(res.advanceAmount).toBe('1093.40');
    expect(res.balanceAmount).toBe('468.60');
  });

  it('handles INTER_STATE, pre-tax discount, and EXEMPT modes', () => {
    const inter = calculateQuotationTotals({
      items: [
        { description: 'RTD Sensor', qty: '2', unit: 'NOS', unitRate: '1000.00', gstRate: '18' },
        { description: 'Thermowell', qty: '1', unit: 'NOS', unitRate: '500.00', gstRate: '12' }
      ],
      taxMode: 'INTER_STATE',
      discountAmount: '250.00',
      siteVisitCharges: '500.00',
      siteVisitTaxable: true
    });

    expect(inter.subtotalAmount).toBe('2500.00');
    expect(inter.igstAmount).toBe('468.00');
    expect(inter.totalAmount).toBe('3218.00');

    const exempt = calculateQuotationTotals({
      items: [{ description: 'Multimeter', qty: '1', unit: 'NOS', unitRate: '1200.00', gstRate: '18' }],
      taxMode: 'EXEMPT',
      discountAmount: '0.00',
      siteVisitCharges: '0.00',
      siteVisitTaxable: false
    });
    expect(exempt.totalAmount).toBe('1200.00');
    expect(exempt.cgstAmount).toBe('0.00');
  });
});
