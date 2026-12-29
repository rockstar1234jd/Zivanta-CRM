import { describe, expect, it } from 'vitest';
import { mapRowsToQuoteItems } from '../../src/lib/excelItems';

describe('mapRowsToQuoteItems', () => {
  it('parses Description, Quantity, Rate, Unit, and GST columns cleanly', () => {
    const res = mapRowsToQuoteItems([
      ['Description', 'Qty', 'Unit', 'Rate', 'GST %', 'HSN/SAC'],
      ['Pressure Gauge 0-10 Bar', 15, 'NOS', 450, 18, '998346'],
      ['Vacuum Gauge', '4', 'PCS', '600', '18%', '998346'],
      ['', '', '', '', '', '']
    ]);

    expect(res.items).toHaveLength(2);
    expect(res.items[0]).toEqual({
      description: 'Pressure Gauge 0-10 Bar',
      qty: '15',
      unit: 'NOS',
      unitRate: '450.00',
      gstRate: '18',
      hsnSac: '998346'
    });
    expect(res.items[1]).toEqual({
      description: 'Vacuum Gauge',
      qty: '4',
      unit: 'PCS',
      unitRate: '600.00',
      gstRate: '18',
      hsnSac: '998346'
    });
  });

  it('supports headerless 2-column Description and Qty sheets with defaults', () => {
    const res = mapRowsToQuoteItems([
      ['Digital Vernier Caliper', 8],
      ['Micrometer 0-25mm', 5]
    ]);
    expect(res.items).toHaveLength(2);
    expect(res.items[0].description).toBe('Digital Vernier Caliper');
    expect(res.items[0].qty).toBe('8');
    expect(res.items[0].gstRate).toBe('18');
    expect(res.items[0].unitRate).toBe('0.00');
  });

  it('throws clear error when required columns are missing', () => {
    expect(() =>
      mapRowsToQuoteItems([
        ['ColumnA', 'ColumnB'],
        ['Foo', 'Bar']
      ])
    ).toThrow(/Description/i);
  });
});
