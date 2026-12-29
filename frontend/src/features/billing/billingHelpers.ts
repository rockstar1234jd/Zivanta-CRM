import type { PaymentRecord } from '../../types/models';

/** Returns the smaller of unallocated advance funds and invoice balance due, formatted to 2 decimals. */
export function computeSuggestedAllocation(balanceDue: string, unallocatedAmount: string): string {
  const due = Number(balanceDue);
  const available = Number(unallocatedAmount);
  if (!Number.isFinite(due) || !Number.isFinite(available) || due <= 0 || available <= 0) {
    return '0.00';
  }
  return Math.min(due, available).toFixed(2);
}

/** Validates a partial or full payment amount against an invoice's remaining balance due. */
export function validateInvoicePaymentAmount(rawAmount: string, balanceDue: string): string | null {
  const amount = Number(rawAmount);
  const due = Number(balanceDue);
  if (!Number.isFinite(amount) || amount <= 0) {
    return 'Enter a valid payment amount greater than ₹ 0.';
  }
  if (Number.isFinite(due) && amount - due > 0.009) {
    return `Payment cannot exceed the current balance due (₹ ${due.toFixed(2)}).`;
  }
  return null;
}

/** Filters recorded payments that still carry unallocated advance/receipt funds for a given client. */
export function findClientUnallocatedPayments(payments: PaymentRecord[], clientId: string): PaymentRecord[] {
  return payments.filter(
    (p) => p.clientId === clientId && p.status === 'RECORDED' && Number(p.unallocatedAmount) > 0
  );
}
