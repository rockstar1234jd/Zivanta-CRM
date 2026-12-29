import Decimal from 'decimal.js';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Edit3,
  ExternalLink,
  FileJson,
  FileSpreadsheet,
  FileText,
  IndianRupee,
  Plus,
  Receipt,
  Search,
  ShoppingBag,
  Trash2,
  Upload,
  WifiOff
} from 'lucide-react';
import { useAuth } from '../../app/AuthContext';
import { Breadcrumbs } from '../../components/Breadcrumbs';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ApiError, purchasesApi, type PurchaseUpsertPayload } from '../../lib/api';
import {
  downloadPurchasesExcel,
  downloadPurchasesJson,
  filterPurchasesByMonth,
  monthToDateRange
} from '../../lib/billsExport';
import type {
  PurchaseBillType,
  PurchasePaymentStatus,
  PurchaseRecord,
  PurchaseSummary,
  TaxMode
} from '../../types/models';

const CATEGORIES = [
  { value: 'EQUIPMENT', label: 'Instruments & Equipment' },
  { value: 'CALIBRATION_STANDARDS', label: 'Calibration Standards / Weights' },
  { value: 'SPARES', label: 'Spares & Sensors' },
  { value: 'CONSUMABLES', label: 'Consumables & Lab Supplies' },
  { value: 'SERVICES', label: 'Subcontract / Calibration Services' },
  { value: 'SOFTWARE', label: 'Software & Subscriptions' },
  { value: 'OFFICE_EXPENSE', label: 'Office & Utilities' },
  { value: 'TRAVEL_SITE', label: 'Travel, Freight & Site Expense' },
  { value: 'OTHER', label: 'Other' }
];

const PAYMENT_METHODS = ['UPI', 'BANK_TRANSFER', 'CASH', 'CARD', 'CHEQUE', 'OTHER'];

function formatInr(val?: string | number | null): string {
  const num = Number(val ?? 0);
  if (!Number.isFinite(num)) return '0.00';
  return num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function computePurchaseTaxPreview(params: {
  billType: PurchaseBillType;
  taxMode: TaxMode;
  taxableAmount: string;
  gstRate: string;
}): {
  cgst: string;
  sgst: string;
  igst: string;
  total: string;
} {
  try {
    const taxable = new Decimal(params.taxableAmount || '0').toDecimalPlaces(2);
    if (taxable.lt(0)) {
      return { cgst: '0.00', sgst: '0.00', igst: '0.00', total: '0.00' };
    }
    if (params.billType === 'NON_GST') {
      return {
        cgst: '0.00',
        sgst: '0.00',
        igst: '0.00',
        total: taxable.toFixed(2)
      };
    }
    const rate = new Decimal(params.gstRate || '0');
    const totalTax = taxable.mul(rate).div(100).toDecimalPlaces(2);
    if (params.taxMode === 'INTER_STATE') {
      return {
        cgst: '0.00',
        sgst: '0.00',
        igst: totalTax.toFixed(2),
        total: taxable.add(totalTax).toFixed(2)
      };
    }
    const cgst = totalTax.div(2).toDecimalPlaces(2);
    const sgst = totalTax.minus(cgst).toDecimalPlaces(2);
    return {
      cgst: cgst.toFixed(2),
      sgst: sgst.toFixed(2),
      igst: '0.00',
      total: taxable.add(cgst).add(sgst).toFixed(2)
    };
  } catch {
    return { cgst: '0.00', sgst: '0.00', igst: '0.00', total: '0.00' };
  }
}

export function PurchasesPage() {
  const { user, offlineMode } = useAuth();
  const canWrite = Boolean(
    user?.roles.includes('ADMIN') ||
      user?.roles.includes('ACCOUNTS') ||
      user?.roles.includes('OPERATIONS')
  );
  const canDelete = Boolean(user?.roles.includes('ADMIN') || user?.roles.includes('ACCOUNTS'));

  const [items, setItems] = useState<PurchaseRecord[]>([]);
  const [summary, setSummary] = useState<PurchaseSummary | null>(null);
  const [loading, setLoading] = useState(false);

  const [search, setSearch] = useState('');
  const [billTypeFilter, setBillTypeFilter] = useState<'ALL' | PurchaseBillType>('ALL');
  const [payFilter, setPayFilter] = useState<'ALL' | PurchasePaymentStatus>('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [exportMonth, setExportMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [exportAllMonths, setExportAllMonths] = useState(false);
  const [exporting, setExporting] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<PurchaseRecord | null>(null);
  const [billType, setBillType] = useState<PurchaseBillType>('GST');
  const [vendorName, setVendorName] = useState('');
  const [vendorGstin, setVendorGstin] = useState('');
  const [billNumber, setBillNumber] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [category, setCategory] = useState('EQUIPMENT');
  const [description, setDescription] = useState('');
  const [hsnSac, setHsnSac] = useState('');
  const [taxMode, setTaxMode] = useState<TaxMode>('INTRA_STATE');
  const [taxableAmount, setTaxableAmount] = useState('');
  const [gstRate, setGstRate] = useState('18');
  const [paymentStatus, setPaymentStatus] = useState<PurchasePaymentStatus>('PAID');
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [paymentReference, setPaymentReference] = useState('');
  const [notes, setNotes] = useState('');
  const [pendingBillFile, setPendingBillFile] = useState<File | null>(null);

  const [busy, setBusy] = useState(false);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PurchaseRecord | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadPurchases = useCallback(async () => {
    if (offlineMode || !navigator.onLine) return;
    setLoading(true);
    try {
      const res = await purchasesApi.list({
        billType: billTypeFilter,
        paymentStatus: payFilter,
        from: fromDate || undefined,
        to: toDate || undefined,
        search: search || undefined
      });
      setItems(res.items);
      setSummary(res.summary);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load purchase register.');
    } finally {
      setLoading(false);
    }
  }, [offlineMode, billTypeFilter, payFilter, fromDate, toDate, search]);

  useEffect(() => {
    void loadPurchases();
  }, [loadPurchases]);

  const taxPreview = useMemo(
    () =>
      computePurchaseTaxPreview({
        billType,
        taxMode,
        taxableAmount,
        gstRate
      }),
    [billType, taxMode, taxableAmount, gstRate]
  );

  const openNewForm = (presetType: PurchaseBillType = 'GST') => {
    setEditing(null);
    setBillType(presetType);
    setVendorName('');
    setVendorGstin('');
    setBillNumber('');
    setPurchaseDate(new Date().toISOString().slice(0, 10));
    setCategory('EQUIPMENT');
    setDescription('');
    setHsnSac('');
    setTaxMode(presetType === 'NON_GST' ? 'NON_GST' : 'INTRA_STATE');
    setTaxableAmount('');
    setGstRate(presetType === 'NON_GST' ? '0' : '18');
    setPaymentStatus('PAID');
    setPaymentMethod('UPI');
    setPaymentReference('');
    setNotes('');
    setPendingBillFile(null);
    setError(null);
    setShowForm(true);
  };

  const openEditForm = (rec: PurchaseRecord) => {
    setEditing(rec);
    setBillType(rec.billType);
    setVendorName(rec.vendorName);
    setVendorGstin(rec.vendorGstin ?? '');
    setBillNumber(rec.billNumber);
    setPurchaseDate(rec.purchaseDate);
    setCategory(rec.category);
    setDescription(rec.description);
    setHsnSac(rec.hsnSac ?? '');
    setTaxMode(rec.billType === 'NON_GST' ? 'NON_GST' : rec.taxMode);
    setTaxableAmount(rec.taxableAmount);
    setGstRate(String(Number(rec.gstRate)));
    setPaymentStatus(rec.paymentStatus);
    setPaymentMethod(rec.paymentMethod ?? 'UPI');
    setPaymentReference(rec.paymentReference ?? '');
    setNotes(rec.notes ?? '');
    setPendingBillFile(null);
    setError(null);
    setShowForm(true);
  };

  const handleMonthlyPurchaseExport = async (format: 'xlsx' | 'json') => {
    setError(null);
    setMessage(null);
    setExporting(true);
    try {
      const monthKey = exportAllMonths ? 'ALL' : exportMonth;
      let sourceRows = items;
      if (!offlineMode && navigator.onLine) {
        const range = monthToDateRange(monthKey);
        const res = await purchasesApi.list(range);
        sourceRows = res.items;
      }
      const monthly = filterPurchasesByMonth(sourceRows, monthKey);
      if (monthly.length === 0) {
        setError(
          exportAllMonths
            ? 'No purchase bills found to export.'
            : `No purchase bills found for ${exportMonth}. Choose another month or All Months.`
        );
        return;
      }
      const label = exportAllMonths ? 'all months' : exportMonth;
      if (format === 'xlsx') {
        await downloadPurchasesExcel({ purchases: monthly, month: monthKey });
        setMessage(`Downloaded ${monthly.length} purchase bill(s) as Excel (.xlsx) for ${label}.`);
      } else {
        downloadPurchasesJson({
          purchases: monthly,
          month: monthKey,
          companyName: user?.companyName
        });
        setMessage(`Downloaded ${monthly.length} purchase bill(s) as JSON (.json) for ${label}.`);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to export monthly purchase bills.');
    } finally {
      setExporting(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (offlineMode) {
      setError('An active server connection is required to record purchases and upload bills.');
      return;
    }
    setError(null);
    setMessage(null);

    if (!vendorName.trim() || !billNumber.trim() || !description.trim()) {
      setError('Vendor name, Bill number, and Purchase description are required.');
      return;
    }
    const baseAmt = Number(taxableAmount);
    if (!Number.isFinite(baseAmt) || baseAmt < 0) {
      setError('Enter a valid non-negative amount.');
      return;
    }
    if (pendingBillFile && pendingBillFile.size > 4 * 1024 * 1024) {
      setError('Selected bill file exceeds 4 MB limit.');
      return;
    }

    const payload: PurchaseUpsertPayload = {
      billType,
      vendorName: vendorName.trim(),
      vendorGstin: billType === 'GST' && vendorGstin.trim() ? vendorGstin.trim().toUpperCase() : null,
      billNumber: billNumber.trim(),
      purchaseDate,
      category,
      description: description.trim(),
      hsnSac: billType === 'GST' && hsnSac.trim() ? hsnSac.trim() : null,
      taxMode: billType === 'NON_GST' ? 'NON_GST' : taxMode === 'INTER_STATE' ? 'INTER_STATE' : 'INTRA_STATE',
      taxableAmount: baseAmt.toFixed(2),
      gstRate: billType === 'NON_GST' ? '0.00' : Number(gstRate || 0).toFixed(2),
      paymentStatus,
      paymentMethod,
      paymentReference: paymentReference.trim() || null,
      notes: notes.trim() || null
    };

    setBusy(true);
    try {
      let saved = editing
        ? await purchasesApi.update(editing.id, { ...payload, version: editing.version })
        : await purchasesApi.create(payload);

      if (pendingBillFile) {
        saved = await purchasesApi.uploadBill(saved.id, pendingBillFile);
      }

      setShowForm(false);
      setMessage(
        pendingBillFile
          ? `Saved ${saved.purchaseNumber} (${saved.billType === 'GST' ? 'GST' : 'Non-GST'}) with uploaded bill "${saved.billFileName}".`
          : `Saved ${saved.purchaseNumber} (${saved.billType === 'GST' ? 'GST' : 'Non-GST'}).`
      );
      await loadPurchases();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save purchase entry.');
    } finally {
      setBusy(false);
    }
  };

  const handleRowBillUpload = async (purchaseId: string, file: File) => {
    if (offlineMode) {
      setError('Uploading bill documents requires an active server connection.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setError('Bill file must be 4 MB or smaller.');
      return;
    }
    setUploadingId(purchaseId);
    setError(null);
    setMessage(null);
    try {
      const updated = await purchasesApi.uploadBill(purchaseId, file);
      setMessage(`Uploaded bill "${updated.billFileName}" for ${updated.purchaseNumber}.`);
      await loadPurchases();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Bill upload failed.');
    } finally {
      setUploadingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    setError(null);
    try {
      await purchasesApi.remove(deleteTarget.id);
      setMessage(`Deleted purchase ${deleteTarget.purchaseNumber}.`);
      setDeleteTarget(null);
      await loadPurchases();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete purchase.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: 'Purchases & Expense Bills' }]} />

      {offlineMode && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <WifiOff className="h-4 w-4 shrink-0" />
          <span>
            Purchase bill uploads and ledger updates require an active server connection so files
            are stored durably.
          </span>
        </div>
      )}

      {/* Highlighted Purchase Summary Cards */}
      <section aria-label="Purchase summary" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-brand-navy border-t-4 border-t-brand-gold bg-gradient-to-br from-brand-navy via-[#15253B] to-[#0D1724] p-4 text-white shadow-elevated">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-amber-200">
              Total Purchases
            </span>
            <ShoppingBag className="h-4 w-4 text-amber-200" />
          </div>
          <div className="mt-2 text-2xl font-extrabold tabular-nums">
            ₹ {formatInr(summary?.totalSpendInr)}
          </div>
          <div className="mt-1 text-[11px] text-slate-200">
            {summary?.totalCount ?? 0} bill(s) · {summary?.withBillCount ?? 0} file(s) attached
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-200 border-t-4 border-t-emerald-600 bg-gradient-to-br from-white to-emerald-50/70 p-4 shadow-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-emerald-900">
              GST Purchases
            </span>
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
              {summary?.gstCount ?? 0} Bills
            </span>
          </div>
          <div className="mt-2 text-2xl font-extrabold text-emerald-950 tabular-nums">
            ₹ {formatInr(summary?.gstSpendInr)}
          </div>
          <div className="mt-1 text-[11px] text-emerald-900">
            Input GST Credit: ₹ {formatInr(summary?.totalInputGstInr)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 border-t-4 border-t-slate-600 bg-white p-4 shadow-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-700">
              Non-GST Purchases
            </span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
              {summary?.nonGstCount ?? 0} Bills
            </span>
          </div>
          <div className="mt-2 text-2xl font-extrabold text-brand-navy tabular-nums">
            ₹ {formatInr(summary?.nonGstSpendInr)}
          </div>
          <div className="mt-1 text-[11px] text-brand-muted">
            Cash memos, local spares &amp; exempt vendors
          </div>
        </div>

        <div className="rounded-2xl border border-amber-200 border-t-4 border-t-amber-600 bg-gradient-to-br from-white to-amber-50/70 p-4 shadow-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-amber-950">
              Unpaid / Partial
            </span>
            <IndianRupee className="h-4 w-4 text-amber-700" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-amber-950 tabular-nums">
            ₹ {formatInr(summary?.unpaidInr)}
          </div>
          <div className="mt-1 text-[11px] text-brand-muted">Pending vendor settlements</div>
        </div>
      </section>

      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-900">
          {message}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Action & Filter Toolbar */}
      <div className="z-card p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search vendor, bill #, GSTIN, or purchased item..."
              aria-label="Search purchases"
              className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="month"
              aria-label="Export purchases month"
              disabled={exportAllMonths}
              value={exportMonth}
              onChange={(e) => setExportMonth(e.target.value)}
              className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs text-brand-navy disabled:bg-slate-100 disabled:text-slate-400"
            />
            <button
              type="button"
              onClick={() => setExportAllMonths((v) => !v)}
              className={`min-h-[42px] rounded-xl border px-2.5 text-xs font-medium ${
                exportAllMonths
                  ? 'border-brand-navy bg-brand-navy text-white'
                  : 'border-slate-300 bg-brand-ivory text-brand-navy hover:bg-slate-100'
              }`}
            >
              {exportAllMonths ? 'All ✓' : 'All'}
            </button>
            <button
              type="button"
              disabled={exporting}
              data-testid="export-purchases-excel-btn"
              onClick={() => void handleMonthlyPurchaseExport('xlsx')}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-60"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
              Excel (.xlsx)
            </button>
            <button
              type="button"
              disabled={exporting}
              data-testid="export-purchases-json-btn"
              onClick={() => void handleMonthlyPurchaseExport('json')}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-300 bg-brand-ivory px-3 text-xs font-semibold text-brand-navy hover:bg-amber-50 disabled:opacity-60"
            >
              <FileJson className="h-3.5 w-3.5 text-brand-goldDark" />
              JSON (.json)
            </button>
            <a
              href={purchasesApi.exportCsvUrl({
                billType: billTypeFilter,
                paymentStatus: payFilter,
                from: fromDate || undefined,
                to: toDate || undefined,
                search: search || undefined
              })}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-brand-navy hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5 text-brand-goldDark" />
              Export CSV
            </a>

            {canWrite && (
              <button
                type="button"
                disabled={offlineMode}
                onClick={() => openNewForm('GST')}
                data-testid="new-purchase-btn"
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-brand-navy px-4 text-xs font-semibold text-white shadow-sm hover:bg-slate-800 disabled:opacity-50"
              >
                <Plus className="h-4 w-4 text-amber-300" />
                Add Purchase / Upload Bill
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={billTypeFilter}
            onChange={(e) => setBillTypeFilter(e.target.value as 'ALL' | PurchaseBillType)}
            aria-label="Filter by bill type"
            data-testid="purchase-type-filter"
            className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
          >
            <option value="ALL">All Bills (GST &amp; Non-GST)</option>
            <option value="GST">GST Bills Only</option>
            <option value="NON_GST">Non-GST Bills Only</option>
          </select>

          <select
            value={payFilter}
            onChange={(e) => setPayFilter(e.target.value as 'ALL' | PurchasePaymentStatus)}
            aria-label="Filter by payment status"
            className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
          >
            <option value="ALL">All Payment Statuses</option>
            <option value="PAID">Paid</option>
            <option value="PARTIAL">Partial</option>
            <option value="UNPAID">Unpaid</option>
          </select>

          <input
            type="date"
            aria-label="Purchase from date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
          />
          <input
            type="date"
            aria-label="Purchase to date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
          />
          {(fromDate || toDate || billTypeFilter !== 'ALL' || payFilter !== 'ALL' || search) && (
            <button
              type="button"
              onClick={() => {
                setFromDate('');
                setToDate('');
                setBillTypeFilter('ALL');
                setPayFilter('ALL');
                setSearch('');
              }}
              className="text-xs font-medium text-brand-goldDark hover:underline"
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {/* Create / Edit Purchase Form */}
      {showForm && (
        <form
          onSubmit={(e) => void handleSave(e)}
          data-testid="purchase-form"
          className="rounded-2xl border border-brand-gold/60 bg-white p-4 sm:p-5 shadow-elevated space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-base font-bold text-brand-navy">
                {editing ? `Edit Purchase (${editing.purchaseNumber})` : 'Record Company Purchase & Upload Bill'}
              </h2>
              <p className="text-[11px] text-brand-muted">
                Choose GST or Non-GST bill, enter purchase details, and attach PDF / Photo bill copy.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="min-h-[36px] rounded-lg border border-slate-300 px-3 text-xs font-medium"
            >
              Cancel
            </button>
          </div>

          {/* Bill Type Switcher */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-brand-navy">Bill Type:</span>
            <button
              type="button"
              data-testid="purchase-billtype-gst"
              onClick={() => {
                setBillType('GST');
                setTaxMode('INTRA_STATE');
                if (Number(gstRate) === 0) setGstRate('18');
              }}
              className={`min-h-[38px] rounded-xl border px-3.5 text-xs font-semibold transition ${
                billType === 'GST'
                  ? 'border-emerald-700 bg-emerald-700 text-white shadow-sm'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              GST Bill (Tax Invoice)
            </button>
            <button
              type="button"
              data-testid="purchase-billtype-nongst"
              onClick={() => {
                setBillType('NON_GST');
                setTaxMode('NON_GST');
                setGstRate('0');
              }}
              className={`min-h-[38px] rounded-xl border px-3.5 text-xs font-semibold transition ${
                billType === 'NON_GST'
                  ? 'border-brand-navy bg-brand-navy text-white shadow-sm'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              Non-GST Bill / Cash Memo
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block text-xs font-medium text-slate-700">
              Vendor / Supplier Name *
              <input
                required
                value={vendorName}
                onChange={(e) => setVendorName(e.target.value)}
                placeholder="e.g. Fluke Calibration India"
                data-testid="purchase-vendor-input"
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Vendor Bill / Invoice No. *
              <input
                required
                value={billNumber}
                onChange={(e) => setBillNumber(e.target.value)}
                placeholder="e.g. INV-2026-889"
                data-testid="purchase-billno-input"
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Purchase Date *
              <input
                type="date"
                required
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </label>

            {billType === 'GST' && (
              <>
                <label className="block text-xs font-medium text-slate-700">
                  Vendor GSTIN (Optional)
                  <input
                    maxLength={15}
                    value={vendorGstin}
                    onChange={(e) => setVendorGstin(e.target.value.toUpperCase())}
                    placeholder="e.g. 07ABCDE1234F1Z5"
                    data-testid="purchase-gstin-input"
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </label>

                <label className="block text-xs font-medium text-slate-700">
                  HSN / SAC
                  <input
                    maxLength={20}
                    value={hsnSac}
                    onChange={(e) => setHsnSac(e.target.value)}
                    placeholder="e.g. 90262000"
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </label>

                <label className="block text-xs font-medium text-slate-700">
                  GST Tax Mode
                  <select
                    value={taxMode === 'INTER_STATE' ? 'INTER_STATE' : 'INTRA_STATE'}
                    onChange={(e) => setTaxMode(e.target.value as TaxMode)}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  >
                    <option value="INTRA_STATE">Intra-State (CGST + SGST)</option>
                    <option value="INTER_STATE">Inter-State (IGST)</option>
                  </select>
                </label>
              </>
            )}

            <label className="block text-xs font-medium text-slate-700">
              Purchase Category
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-medium text-slate-700">
              {billType === 'GST' ? 'Taxable Amount (₹ INR) *' : 'Bill Amount (₹ INR) *'}
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={taxableAmount}
                onChange={(e) => setTaxableAmount(e.target.value)}
                placeholder="0.00"
                data-testid="purchase-amount-input"
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </label>

            {billType === 'GST' && (
              <label className="block text-xs font-medium text-slate-700">
                GST Rate (%)
                <select
                  value={gstRate}
                  onChange={(e) => setGstRate(e.target.value)}
                  data-testid="purchase-gstrate-select"
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="0">0% (Exempt / Nil)</option>
                  <option value="5">5%</option>
                  <option value="12">12%</option>
                  <option value="18">18%</option>
                  <option value="28">28%</option>
                </select>
              </label>
            )}

            <label className="block text-xs font-medium text-slate-700 sm:col-span-2 lg:col-span-3">
              Item / Purchase Description *
              <input
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What was purchased for the company? e.g. Master Pressure Gauge Set (0-400 Bar)"
                data-testid="purchase-description-input"
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Payment Status
              <select
                value={paymentStatus}
                onChange={(e) => setPaymentStatus(e.target.value as PurchasePaymentStatus)}
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="PAID">Paid</option>
                <option value="PARTIAL">Partial</option>
                <option value="UNPAID">Unpaid / Credit</option>
              </select>
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Payment Mode
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m.replace('_', ' ')}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-medium text-slate-700">
              UTR / Ref No.
              <input
                value={paymentReference}
                onChange={(e) => setPaymentReference(e.target.value)}
                placeholder="Optional reference"
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </label>
          </div>

          {/* Bill Upload & Live Calculation Strip */}
          <div className="grid gap-4 border-t border-slate-100 pt-3 md:grid-cols-2">
            <div className="rounded-xl border border-dashed border-brand-goldDark/50 bg-brand-ivory/40 p-3.5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-brand-navy">
                <Upload className="h-4 w-4 text-brand-goldDark" />
                <span>Attach {billType === 'GST' ? 'GST' : 'Non-GST'} Bill Copy (PDF / Photo)</span>
              </div>
              <p className="text-[11px] text-brand-muted">
                Accepted: PDF, PNG, JPEG, WEBP (max 4 MB). Stored securely in database across devices.
              </p>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-brand-navy hover:bg-slate-50">
                <FileText className="h-3.5 w-3.5 text-brand-goldDark" />
                <span>{pendingBillFile ? pendingBillFile.name : 'Choose Bill File'}</span>
                <input
                  type="file"
                  accept="application/pdf,image/png,image/jpeg,image/webp"
                  className="hidden"
                  data-testid="purchase-bill-file-input"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    setPendingBillFile(f);
                  }}
                />
              </label>
              {pendingBillFile && (
                <div className="flex items-center gap-2 text-[11px] text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>
                    Ready to upload: {pendingBillFile.name} ({formatBytes(pendingBillFile.size)})
                  </span>
                </div>
              )}
              {!pendingBillFile && editing?.hasBillFile && (
                <div className="text-[11px] text-slate-600">
                  Current bill attached: <strong>{editing.billFileName}</strong> (choose a file to
                  replace)
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-brand-ivory p-3.5 text-xs space-y-1.5">
              <div className="font-semibold text-brand-navy border-b border-slate-200 pb-1.5">
                Bill Total Breakdown ({billType === 'GST' ? 'GST Input Summary' : 'Non-GST Bill'})
              </div>
              <div className="flex justify-between">
                <span>Base / Taxable</span>
                <span className="tabular-nums">₹ {formatInr(taxableAmount || 0)}</span>
              </div>
              {billType === 'GST' && taxMode === 'INTER_STATE' && (
                <div className="flex justify-between">
                  <span>IGST ({gstRate}%)</span>
                  <span className="tabular-nums">₹ {formatInr(taxPreview.igst)}</span>
                </div>
              )}
              {billType === 'GST' && taxMode !== 'INTER_STATE' && (
                <>
                  <div className="flex justify-between">
                    <span>CGST ({Number(gstRate || 0) / 2}%)</span>
                    <span className="tabular-nums">₹ {formatInr(taxPreview.cgst)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>SGST ({Number(gstRate || 0) / 2}%)</span>
                    <span className="tabular-nums">₹ {formatInr(taxPreview.sgst)}</span>
                  </div>
                </>
              )}
              <div className="flex justify-between border-t border-slate-300 pt-1.5 text-sm font-bold text-brand-navy">
                <span>Grand Total</span>
                <span data-testid="purchase-live-total" className="tabular-nums">
                  ₹ {formatInr(taxPreview.total)}
                </span>
              </div>
            </div>
          </div>

          <label className="block text-xs font-medium text-slate-700">
            Notes (Optional)
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Warranty, serial number, PO reference..."
              className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs"
            />
          </label>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="min-h-[42px] rounded-xl border border-slate-300 px-4 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              data-testid="save-purchase-btn"
              className="min-h-[42px] rounded-xl bg-brand-navy px-5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {busy ? 'Saving...' : editing ? 'Update Purchase' : 'Save Purchase & Upload Bill'}
            </button>
          </div>
        </form>
      )}

      {/* Purchase Ledger List */}
      {loading && items.length === 0 ? (
        <div className="z-card p-8 text-center text-xs text-brand-muted">Loading purchases...</div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <Receipt className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-2 text-sm font-semibold text-brand-navy">No company purchases recorded</p>
          <p className="mt-1 text-xs text-brand-muted">
            Record equipment, spares, consumables, or vendor services and upload their GST or
            Non-GST bills.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((p) => (
            <article
              key={p.id}
              data-testid={`purchase-card-${p.id}`}
              className="z-card-hover p-4 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-brand-navy">{p.vendorName}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        p.billType === 'GST'
                          ? 'bg-emerald-100 text-emerald-900'
                          : 'bg-slate-100 text-slate-800'
                      }`}
                    >
                      {p.billType === 'GST' ? `GST (${Number(p.gstRate)}%)` : 'NON-GST'}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        p.paymentStatus === 'PAID'
                          ? 'bg-emerald-50 text-emerald-800'
                          : p.paymentStatus === 'PARTIAL'
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-red-50 text-red-800'
                      }`}
                    >
                      {p.paymentStatus}
                    </span>
                  </div>
                  <div className="text-xs text-slate-700">{p.description}</div>
                  <div className="text-[11px] text-brand-muted">
                    {p.purchaseNumber} · Bill #{p.billNumber} · {p.purchaseDate} · {p.category}
                    {p.vendorGstin ? ` · GSTIN: ${p.vendorGstin}` : ''}
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className="text-base font-extrabold text-brand-navy tabular-nums">
                    ₹ {formatInr(p.totalAmount)}
                  </div>
                  {p.billType === 'GST' && (
                    <div className="text-[11px] text-brand-muted tabular-nums">
                      Base ₹ {formatInr(p.taxableAmount)} + Tax ₹{' '}
                      {formatInr(
                        Number(p.cgstAmount) + Number(p.sgstAmount) + Number(p.igstAmount)
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  {p.hasBillFile ? (
                    <a
                      href={purchasesApi.billUrl(p.id)}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid={`view-bill-${p.id}`}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      View Bill ({p.billFileName}
                      {p.billSizeBytes ? ` · ${formatBytes(p.billSizeBytes)}` : ''})
                    </a>
                  ) : (
                    <span className="text-[11px] text-amber-800">No bill uploaded yet</span>
                  )}

                  {canWrite && !offlineMode && (
                    <label className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-brand-navy hover:bg-slate-50">
                      <Upload className="h-3.5 w-3.5 text-brand-goldDark" />
                      <span>
                        {uploadingId === p.id
                          ? 'Uploading...'
                          : p.hasBillFile
                            ? 'Replace Bill'
                            : 'Upload Bill'}
                      </span>
                      <input
                        type="file"
                        accept="application/pdf,image/png,image/jpeg,image/webp"
                        className="hidden"
                        disabled={uploadingId === p.id}
                        data-testid={`upload-bill-${p.id}`}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (f) void handleRowBillUpload(p.id, f);
                        }}
                      />
                    </label>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {canWrite && !offlineMode && (
                    <button
                      type="button"
                      onClick={() => openEditForm(p)}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-300 px-2.5 text-xs font-medium text-brand-navy hover:bg-slate-50"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit
                    </button>
                  )}
                  {canDelete && !offlineMode && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(p)}
                      aria-label={`Delete purchase ${p.purchaseNumber}`}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-red-200 px-2.5 text-xs font-medium text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Purchase Record?"
        description={`This permanently removes ${deleteTarget?.purchaseNumber ?? ''} (${deleteTarget?.vendorName ?? ''}) and any attached bill file from your company ledger.`}
        confirmLabel="Delete Purchase"
        tone="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
