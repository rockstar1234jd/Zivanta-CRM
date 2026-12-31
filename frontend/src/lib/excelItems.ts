import type { Row } from 'read-excel-file/browser';
import type { SheetData } from 'write-excel-file/browser';
import type { QuoteLineInput } from './quotationCalc';

export interface ExcelImportResult {
  items: QuoteLineInput[];
  skippedRows: number;
}

function normalizeHeader(cell: unknown): string {
  return String(cell ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function parseCsvRows(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && clean[i + 1] === '\n') i += 1;
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((c) => c.length > 0)) {
    rows.push(row);
  }
  return rows;
}

function toNumericString(value: unknown, fallback: string): string {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  const raw = String(value ?? '')
    .replace(/[₹,\s%]/g, '')
    .trim();
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? String(parsed) : fallback;
}

function findColumnIndex(headers: string[], candidates: string[]): number {
  for (const cand of candidates) {
    const exact = headers.indexOf(cand);
    if (exact >= 0) return exact;
  }
  for (let i = 0; i < headers.length; i += 1) {
    if (candidates.some((c) => headers[i].includes(c))) {
      return i;
    }
  }
  return -1;
}

export function mapRowsToQuoteItems(rawRows: (string | number | boolean | Date | null)[][]): ExcelImportResult {
  const rows = rawRows.filter((r) => r.some((cell) => String(cell ?? '').trim().length > 0));
  if (rows.length === 0) {
    throw new Error('The uploaded file is empty.');
  }

  const firstHeaders = rows[0].map(normalizeHeader);
  let descIdx = findColumnIndex(firstHeaders, [
    'description',
    'itemdescription',
    'particulars',
    'instrument',
    'itemname',
    'item',
    'service',
    'product',
    'name',
    'desc'
  ]);
  let qtyIdx = findColumnIndex(firstHeaders, ['qty', 'quantity', 'qnty', 'count']);
  let rateIdx = findColumnIndex(firstHeaders, ['unitrate', 'rate', 'unitprice', 'price']);
  let gstIdx = findColumnIndex(firstHeaders, ['gstrate', 'gst', 'taxrate', 'tax']);
  let unitIdx = findColumnIndex(firstHeaders, ['unit', 'uom']);
  let hsnIdx = findColumnIndex(firstHeaders, ['hsnsac', 'hsn', 'sac', 'hsncode']);

  let startRow = 1;
  // Support headerless 2-column sheets like [Description, Qty]
  if (descIdx < 0 && qtyIdx < 0) {
    const col1Num = Number(String(rows[0][1] ?? '').trim());
    if (rows[0].length >= 2 && String(rows[0][0] ?? '').trim().length > 0 && Number.isFinite(col1Num) && col1Num > 0) {
      descIdx = 0;
      qtyIdx = 1;
      rateIdx = rows[0].length >= 3 ? 2 : -1;
      gstIdx = rows[0].length >= 4 ? 3 : -1;
      unitIdx = -1;
      hsnIdx = -1;
      startRow = 0;
    } else {
      throw new Error(
        'Could not find "Description" and "Qty" columns in the first row. Download the sample Excel to see the expected format.'
      );
    }
  }
  if (descIdx < 0) {
    throw new Error('Missing a "Description" column.');
  }

  const items: QuoteLineInput[] = [];
  let skippedRows = 0;

  for (let i = startRow; i < rows.length; i += 1) {
    const row = rows[i];
    const description = String(row[descIdx] ?? '').trim();
    if (!description) {
      skippedRows += 1;
      continue;
    }

    const qtyNum = Number(toNumericString(qtyIdx >= 0 ? row[qtyIdx] : '1', '1'));
    const safeQty = Number.isFinite(qtyNum) && qtyNum > 0 ? String(qtyNum) : '1';

    const rateNum = Number(toNumericString(rateIdx >= 0 ? row[rateIdx] : '0.00', '0.00'));
    const safeRate = Number.isFinite(rateNum) && rateNum >= 0 ? rateNum.toFixed(2) : '0.00';

    const gstNum = Number(toNumericString(gstIdx >= 0 ? row[gstIdx] : '18', '18'));
    const safeGst =
      Number.isFinite(gstNum) && gstNum >= 0 && gstNum <= 28 ? String(gstNum) : '18';

    const unitRaw = unitIdx >= 0 ? String(row[unitIdx] ?? '').trim().toUpperCase() : '';
    const hsnRaw = hsnIdx >= 0 ? String(row[hsnIdx] ?? '').trim() : '';

    items.push({
      description,
      qty: safeQty,
      unit: unitRaw || 'NOS',
      unitRate: safeRate,
      gstRate: safeGst,
      hsnSac: hsnRaw
    });
  }

  if (items.length === 0) {
    throw new Error('No valid line items with Description were found in the uploaded sheet.');
  }

  return { items, skippedRows };
}

export async function parseQuotationItemsFile(file: File): Promise<ExcelImportResult> {
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith('.csv')) {
    const text = await file.text();
    return mapRowsToQuoteItems(parseCsvRows(text));
  }
  if (lowerName.endsWith('.xlsx')) {
    const { readSheet } = await import('read-excel-file/browser');
    const rows: Row[] = await readSheet(file);
    return mapRowsToQuoteItems(rows);
  }
  if (lowerName.endsWith('.xls')) {
    throw new Error('Legacy .xls binary format is not supported in browser. Please save as .xlsx or .csv.');
  }
  throw new Error('Unsupported file format. Please upload an .xlsx Excel file or .csv file.');
}

export async function downloadSampleItemsExcel(): Promise<void> {
  const sheetData: SheetData = [
    [
      { value: 'Description', fontWeight: 'bold' as const },
      { value: 'Qty', fontWeight: 'bold' as const },
      { value: 'Unit', fontWeight: 'bold' as const },
      { value: 'Rate', fontWeight: 'bold' as const },
      { value: 'GST %', fontWeight: 'bold' as const },
      { value: 'HSN/SAC', fontWeight: 'bold' as const }
    ],
    [
      { value: 'Pressure Gauge Calibration (0-10 Bar)' },
      { value: 15, type: Number },
      { value: 'NOS' },
      { value: 450, type: Number },
      { value: 18, type: Number },
      { value: '998346' }
    ],
    [
      { value: 'Digital Temperature Indicator Calibration' },
      { value: 6, type: Number },
      { value: 'NOS' },
      { value: 650, type: Number },
      { value: 18, type: Number },
      { value: '998346' }
    ]
  ];
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  await writeXlsxFile(sheetData, {
    columns: [{ width: 40 }, { width: 10 }, { width: 10 }, { width: 12 }, { width: 10 }, { width: 14 }]
  }).toFile('zivanta-quotation-items-template.xlsx');
}
