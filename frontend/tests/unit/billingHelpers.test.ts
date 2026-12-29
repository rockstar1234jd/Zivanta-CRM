import { describe, expect, it } from 'vitest';
import {
  computeSuggestedAllocation,
  findClientUnallocatedPayments,
  validateInvoicePaymentAmount
} from '../../src/features/billing/billingHelpers';
import type { PaymentRecord } from '../../src/types/models';

describe('billingHelpers', () => {
  it('computes minimum of invoice balance due and unallocated payment', () => {
    expect(computeSuggestedAllocation('13300.00', '5000.00')).toBe('5000.00');
    expect(computeSuggestedAllocation('4000.00', '5000.00')).toBe('4000.00');
    expect(computeSuggestedAllocation('0.00', '5000.00')).toBe('0.00');
  });

  it('validates partial, full, and excessive payment amounts', () => {
    expect(validateInvoicePaymentAmount('5000.00', '13300.00')).toBeNull();
    expect(validateInvoicePaymentAmount('13300.00', '13300.00')).toBeNull();
    expect(validateInvoicePaymentAmount('0', '13300.00')).toMatch(/greater than/i);
    expect(validateInvoicePaymentAmount('14000.00', '13300.00')).toMatch(/exceed/i);
  });

  it('filters recorded unallocated payments for a specific client', () => {
    const sample = [
      { id: '1', clientId: 'c1', status: 'RECORDED', unallocatedAmount: '2500.00' },
      { id: '2', clientId: 'c1', status: 'VOIDED', unallocatedAmount: '2500.00' },
      { id: '3', clientId: 'c1', status: 'RECORDED', unallocatedAmount: '0.00' },
      { id: '4', clientId: 'c2', status: 'RECORDED', unallocatedAmount: '1000.00' }
    ] as PaymentRecord[];

    const matches = findClientUnallocatedPayments(sample, 'c1');
    expect(matches.map((m) => m.id)).toEqual(['1']);
  });
});
