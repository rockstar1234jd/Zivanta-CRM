import { describe, expect, it } from 'vitest';
import { EXPENSE_CATEGORIES, getExpenseCategoryLabel } from '../../src/features/expenses/ExpensesPage';

describe('Company expense helpers', () => {
  it('resolves human-friendly labels for built-in expense categories', () => {
    expect(getExpenseCategoryLabel('TRAVEL_CONVEYANCE')).toBe('Site Travel, Hotel & Conveyance');
    expect(getExpenseCategoryLabel('SALARY_WAGES')).toBe('Salary & Staff Wages');
    expect(getExpenseCategoryLabel('CUSTOM_OTHER')).toBe('CUSTOM OTHER');
  });

  it('includes essential company expense categories', () => {
    const codes = EXPENSE_CATEGORIES.map((c) => c.value);
    expect(codes).toContain('RENT_FACILITY');
    expect(codes).toContain('ELECTRICITY_UTILITIES');
    expect(codes).toContain('FUEL_VEHICLE');
    expect(codes).toContain('MISCELLANEOUS');
  });
});
