import { describe, expect, it } from 'vitest';
import { changePasswordSchema, clientInputSchema } from '../../src/lib/validation';

describe('Sprint 2 Zod validation schemas', () => {
  it('validates client GSTIN, stateCode, contacts, and addresses', () => {
    const ok = clientInputSchema.safeParse({
      name: 'Alpha Calibration Labs',
      gstin: '07abcde1234f1z5',
      stateCode: '07',
      notes: '',
      contacts: [{ id: 'c1', name: 'Riya', email: 'riya@alpha.local', phone: '9000000001', isPrimary: true }],
      addresses: [{ id: 'a1', addressType: 'BOTH', line1: 'Plot 7', stateCode: '07', isDefault: true }]
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.gstin).toBe('07ABCDE1234F1Z5');
    }

    const bad = clientInputSchema.safeParse({
      name: '',
      gstin: 'INVALID_GSTIN',
      stateCode: '7',
      contacts: [{ id: 'c1', name: '', email: 'not-an-email', isPrimary: true }],
      addresses: [{ id: 'a1', addressType: 'BILLING', line1: '', isDefault: true }]
    });
    expect(bad.success).toBe(false);
  });

  it('validates password confirmation and length', () => {
    expect(
      changePasswordSchema.safeParse({
        currentPassword: 'old',
        newPassword: 'short',
        confirmPassword: 'short'
      }).success
    ).toBe(false);

    expect(
      changePasswordSchema.safeParse({
        currentPassword: 'old',
        newPassword: 'LongEnoughPassword@123',
        confirmPassword: 'MismatchPassword@123'
      }).success
    ).toBe(false);
  });
});
