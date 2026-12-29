import { describe, expect, it } from 'vitest';
import { computePurchaseTaxPreview } from '../../src/features/purchases/PurchasesPage';

describe('computePurchaseTaxPreview', () => {
  it('splits GST evenly into CGST and SGST for intra-state purchases', () => {
    const res = computePurchaseTaxPreview({
      billType: 'GST',
      taxMode: 'INTRA_STATE',
      taxableAmount: '10000.00',
      gstRate: '18'
    });
    expect(res).toEqual({
      cgst: '900.00',
      sgst: '900.00',
      igst: '0.00',
      total: '11800.00'
    });
  });

  it('calculates IGST for inter-state GST bills', () => {
    const res = computePurchaseTaxPreview({
      billType: 'GST',
      taxMode: 'INTER_STATE',
      taxableAmount: '5000',
      gstRate: '12'
    });
    expect(res).toEqual({
      cgst: '0.00',
      sgst: '0.00',
      igst: '600.00',
      total: '5600.00'
    });
  });

  it('applies zero tax for Non-GST purchase bills', () => {
    const res = computePurchaseTaxPreview({
      billType: 'NON_GST',
      taxMode: 'NON_GST',
      taxableAmount: '1250.50',
      gstRate: '18'
    });
    expect(res).toEqual({
      cgst: '0.00',
      sgst: '0.00',
      igst: '0.00',
      total: '1250.50'
    });
  });
});
