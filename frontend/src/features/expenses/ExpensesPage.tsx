import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  IndianRupee,
  Plus,
  Receipt,
  Search,
  Trash2,
  Upload,
  Wallet,
  WifiOff
} from 'lucide-react';
import { useAuth } from '../../app/AuthContext';
import { Breadcrumbs } from '../../components/Breadcrumbs';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ApiError, expensesApi, type ExpenseUpsertPayload } from '../../lib/api';
import type { ExpenseRecord, ExpenseStatus, ExpenseSummary } from '../../types/models';

export const EXPENSE_CATEGORIES = [
  { value: 'SALARY_WAGES', label: 'Salary & Staff Wages' },
  { value: 'RENT_FACILITY', label: 'Office / Lab Rent & Maintenance' },
  { value: 'ELECTRICITY_UTILITIES', label: 'Electricity & Water Bills' },
  { value: 'INTERNET_PHONE', label: 'Internet, Mobile & SaaS' },
  { value: 'TRAVEL_CONVEYANCE', label: 'Site Travel, Hotel & Conveyance' },
  { value: 'FUEL_VEHICLE', label: 'Petrol / Diesel & Vehicle Expense' },
  { value: 'COURIER_FREIGHT', label: 'Courier, Transport & Freight' },
  { value: 'OFFICE_PANTRY', label: 'Office Supplies, Stationery & Tea/Pantry' },
  { value: 'REPAIR_MAINTENANCE', label: 'Instrument / Equipment Repair' },
  { value: 'MARKETING_ADS', label: 'Marketing, Meta / Google Ads & Justdial' },
  { value: 'PROFESSIONAL_FEES', label: 'CA, Legal & Audit Fees' },
  { value: 'LICENSES_FEES', label: 'NABL, ISO & Govt Fees' },
  { value: 'MISCELLANEOUS', label: 'Miscellaneous / Petty Cash' }
] as const;

const PAYMENT_METHODS = ['UPI', 'CASH', 'BANK_TRANSFER', 'CARD', 'CHEQUE', 'PETTY_CASH'];

export function getExpenseCategoryLabel(code: string): string {
  return EXPENSE_CATEGORIES.find((c) => c.value === code)?.label ?? code.replace(/_/g, ' ');
}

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

export function ExpensesPage() {
  const { user, offlineMode } = useAuth();
  const canWrite = Boolean(
    user?.roles.includes('ADMIN') ||
      user?.roles.includes('ACCOUNTS') ||
      user?.roles.includes('OPERATIONS')
  );
  const canDelete = Boolean(user?.roles.includes('ADMIN') || user?.roles.includes('ACCOUNTS'));

  const [items, setItems] = useState<ExpenseRecord[]>([]);
  const [summary, setSummary] = useState<ExpenseSummary | null>(null);
  const [loading, setLoading] = useState(false);

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ExpenseStatus>('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<ExpenseRecord | null>(null);
  const [expenseDate, setExpenseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [category, setCategory] = useState<string>('TRAVEL_CONVEYANCE');
  const [title, setTitle] = useState('');
  const [paidTo, setPaidTo] = useState('');
  const [paidBy, setPaidBy] = useState(user?.fullName ?? 'Company Account');
  const [amount, setAmount] = useState('');
  const [gstIncluded, setGstIncluded] = useState(false);
  const [gstAmount, setGstAmount] = useState('0.00');
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [paymentReference, setPaymentReference] = useState('');
  const [status, setStatus] = useState<ExpenseStatus>('PAID');
  const [notes, setNotes] = useState('');
  const [pendingReceiptFile, setPendingReceiptFile] = useState<File | null>(null);

  const [busy, setBusy] = useState(false);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExpenseRecord | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadExpenses = useCallback(async () => {
    if (offlineMode || !navigator.onLine) return;
    setLoading(true);
    try {
      const res = await expensesApi.list({
        category: catFilter,
        status: statusFilter,
        from: fromDate || undefined,
        to: toDate || undefined,
        search: search || undefined
      });
      setItems(res.items);
      setSummary(res.summary);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load company expenses.');
    } finally {
      setLoading(false);
    }
  }, [offlineMode, catFilter, statusFilter, fromDate, toDate, search]);

  useEffect(() => {
    void loadExpenses();
  }, [loadExpenses]);

  const topCategories = useMemo(
    () => Object.entries(summary?.categoryTotals ?? {}).slice(0, 4),
    [summary?.categoryTotals]
  );

  const openNewForm = () => {
    setEditing(null);
    setExpenseDate(new Date().toISOString().slice(0, 10));
    setCategory('TRAVEL_CONVEYANCE');
    setTitle('');
    setPaidTo('');
    setPaidBy(user?.fullName ?? 'Company Account');
    setAmount('');
    setGstIncluded(false);
    setGstAmount('0.00');
    setPaymentMethod('UPI');
    setPaymentReference('');
    setStatus('PAID');
    setNotes('');
    setPendingReceiptFile(null);
    setError(null);
    setShowForm(true);
  };

  const openEditForm = (rec: ExpenseRecord) => {
    setEditing(rec);
    setExpenseDate(rec.expenseDate);
    setCategory(rec.category);
    setTitle(rec.title);
    setPaidTo(rec.paidTo ?? '');
    setPaidBy(rec.paidBy ?? '');
    setAmount(rec.amount);
    setGstIncluded(rec.gstIncluded);
    setGstAmount(rec.gstAmount);
    setPaymentMethod(rec.paymentMethod || 'UPI');
    setPaymentReference(rec.paymentReference ?? '');
    setStatus(rec.status);
    setNotes(rec.notes ?? '');
    setPendingReceiptFile(null);
    setError(null);
    setShowForm(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (offlineMode) {
      setError('An active server connection is required to save company expenses.');
      return;
    }
    setError(null);
    setMessage(null);

    if (!title.trim()) {
      setError('Expense title / particulars is required.');
      return;
    }
    const amtNum = Number(amount);
    if (!Number.isFinite(amtNum) || amtNum < 0) {
      setError('Enter a valid non-negative expense amount.');
      return;
    }
    if (pendingReceiptFile && pendingReceiptFile.size > 4 * 1024 * 1024) {
      setError('Selected receipt file exceeds 4 MB limit.');
      return;
    }

    const payload: ExpenseUpsertPayload = {
      expenseDate,
      category,
      title: title.trim(),
      paidTo: paidTo.trim() || null,
      paidBy: paidBy.trim() || null,
      amount: amtNum.toFixed(2),
      gstIncluded,
      gstAmount: gstIncluded ? Number(gstAmount || 0).toFixed(2) : '0.00',
      paymentMethod,
      paymentReference: paymentReference.trim() || null,
      status,
      notes: notes.trim() || null
    };

    setBusy(true);
    try {
      let saved = editing
        ? await expensesApi.update(editing.id, { ...payload, version: editing.version })
        : await expensesApi.create(payload);

      if (pendingReceiptFile) {
        saved = await expensesApi.uploadReceipt(saved.id, pendingReceiptFile);
      }

      setShowForm(false);
      setMessage(
        pendingReceiptFile
          ? `Saved expense ${saved.expenseNumber} with receipt "${saved.receiptFileName}".`
          : `Saved company expense ${saved.expenseNumber}.`
      );
      await loadExpenses();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save expense.');
    } finally {
      setBusy(false);
    }
  };

  const handleRowReceiptUpload = async (expenseId: string, file: File) => {
    if (offlineMode) {
      setError('Uploading receipts requires an active server connection.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setError('Receipt file must be 4 MB or smaller.');
      return;
    }
    setUploadingId(expenseId);
    setError(null);
    setMessage(null);
    try {
      const updated = await expensesApi.uploadReceipt(expenseId, file);
      setMessage(`Attached receipt "${updated.receiptFileName}" to ${updated.expenseNumber}.`);
      await loadExpenses();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Receipt upload failed.');
    } finally {
      setUploadingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    setError(null);
    try {
      await expensesApi.remove(deleteTarget.id);
      setMessage(`Deleted expense ${deleteTarget.expenseNumber}.`);
      setDeleteTarget(null);
      await loadExpenses();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete expense.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: 'Company Expenses' }]} />

      {offlineMode && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <WifiOff className="h-4 w-4 shrink-0" />
          <span>
            Company Expenses and receipt uploads require an active server connection.
          </span>
        </div>
      )}

      {/* Company Expense Summary Cards */}
      <section aria-label="Company expense summary" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-brand-navy border-t-4 border-t-brand-gold bg-gradient-to-br from-brand-navy via-[#15253B] to-[#0D1724] p-4 text-white shadow-elevated">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-amber-200">
              Total Company Exp
            </span>
            <Wallet className="h-4 w-4 text-amber-200" />
          </div>
          <div className="mt-2 text-2xl font-extrabold tabular-nums">
            ₹ {formatInr(summary?.totalExpenseInr)}
          </div>
          <div className="mt-1 text-[11px] text-slate-200">
            {summary?.totalCount ?? 0} entry(s) · {summary?.withReceiptCount ?? 0} receipt(s)
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 border-t-4 border-t-sky-600 bg-gradient-to-br from-white to-sky-50/60 p-4 shadow-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-sky-900">
              This Month
            </span>
            <Calendar className="h-4 w-4 text-sky-700" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-brand-navy tabular-nums">
            ₹ {formatInr(summary?.thisMonthExpenseInr)}
          </div>
          <div className="mt-1 text-[11px] text-brand-muted">Current month operating spend</div>
        </div>

        <div className="rounded-2xl border border-amber-200 border-t-4 border-t-amber-600 bg-gradient-to-br from-white to-amber-50/70 p-4 shadow-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-amber-950">
              Reimbursement / Unpaid
            </span>
            <IndianRupee className="h-4 w-4 text-amber-700" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-amber-950 tabular-nums">
            ₹ {formatInr(
              Number(summary?.pendingReimbursementInr ?? 0) + Number(summary?.unpaidInr ?? 0)
            )}
          </div>
          <div className="mt-1 text-[11px] text-brand-muted">
            Staff pending: ₹ {formatInr(summary?.pendingReimbursementInr)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 border-t-4 border-t-brand-goldDark bg-white p-4 shadow-card">
          <div className="text-xs font-semibold uppercase tracking-wide text-brand-navy">
            Top Categories
          </div>
          {topCategories.length === 0 ? (
            <div className="mt-2 text-xs text-brand-muted">No expenses logged yet</div>
          ) : (
            <div className="mt-2 space-y-1">
              {topCategories.map(([cat, amt]) => (
                <div key={cat} className="flex items-center justify-between text-[11px]">
                  <span className="truncate pr-2 text-slate-700">{getExpenseCategoryLabel(cat)}</span>
                  <span className="shrink-0 font-semibold text-brand-navy tabular-nums">
                    ₹ {formatInr(amt)}
                  </span>
                </div>
              ))}
            </div>
          )}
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

      {/* Search & Filters */}
      <div className="z-card p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search expense title, paid to, paid by, or notes..."
              aria-label="Search company expenses"
              className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={expensesApi.exportCsvUrl({
                category: catFilter,
                status: statusFilter,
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
                onClick={openNewForm}
                data-testid="new-expense-btn"
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-brand-navy px-4 text-xs font-semibold text-white shadow-sm hover:bg-slate-800 disabled:opacity-50"
              >
                <Plus className="h-4 w-4 text-amber-300" />
                Add Company Expense
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            aria-label="Filter by expense category"
            data-testid="expense-category-filter"
            className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
          >
            <option value="ALL">All Expense Categories</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | ExpenseStatus)}
            aria-label="Filter by expense status"
            className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
          >
            <option value="ALL">All Statuses</option>
            <option value="PAID">Paid</option>
            <option value="REIMBURSEMENT_PENDING">Reimbursement Pending</option>
            <option value="UNPAID">Unpaid</option>
          </select>

          <input
            type="date"
            aria-label="Expense from date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
          />
          <input
            type="date"
            aria-label="Expense to date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
          />
          {(fromDate || toDate || catFilter !== 'ALL' || statusFilter !== 'ALL' || search) && (
            <button
              type="button"
              onClick={() => {
                setFromDate('');
                setToDate('');
                setCatFilter('ALL');
                setStatusFilter('ALL');
                setSearch('');
              }}
              className="text-xs font-medium text-brand-goldDark hover:underline"
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {/* Add / Edit Company Expense Form */}
      {showForm && (
        <form
          onSubmit={(e) => void handleSave(e)}
          data-testid="expense-form"
          className="rounded-2xl border border-brand-gold/60 bg-white p-4 sm:p-5 shadow-elevated space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-base font-bold text-brand-navy">
                {editing ? `Edit Expense (${editing.expenseNumber})` : 'Add Company Expense'}
              </h2>
              <p className="text-[11px] text-brand-muted">
                Log salaries, rent, electricity, travel, fuel, courier, repairs, marketing, or any
                company spend.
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

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block text-xs font-medium text-slate-700">
              Expense Category *
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                data-testid="expense-category-select"
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Expense Title / Particulars *
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Site Visit Travel - Bhiwadi"
                data-testid="expense-title-input"
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Amount (₹ INR) *
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                data-testid="expense-amount-input"
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Expense Date *
              <input
                type="date"
                required
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Paid To (Vendor / Person)
              <input
                value={paidTo}
                onChange={(e) => setPaidTo(e.target.value)}
                placeholder="e.g. BSES / IndianOil / Staff Name"
                data-testid="expense-paidto-input"
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Paid By (Account / Employee)
              <input
                value={paidBy}
                onChange={(e) => setPaidBy(e.target.value)}
                placeholder="e.g. Company Account / Petty Cash"
                data-testid="expense-paidby-input"
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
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
              Payment / Approval Status
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ExpenseStatus)}
                data-testid="expense-status-select"
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="PAID">Paid</option>
                <option value="REIMBURSEMENT_PENDING">Reimbursement Pending (Staff Paid)</option>
                <option value="UNPAID">Unpaid / Due</option>
              </select>
            </label>

            <label className="block text-xs font-medium text-slate-700">
              UTR / Ref No.
              <input
                value={paymentReference}
                onChange={(e) => setPaymentReference(e.target.value)}
                placeholder="Optional UPI / voucher ref"
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </label>
          </div>

          <div className="grid gap-4 border-t border-slate-100 pt-3 md:grid-cols-2">
            <div className="space-y-2.5">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-brand-navy">
                <input
                  type="checkbox"
                  checked={gstIncluded}
                  onChange={(e) => setGstIncluded(e.target.checked)}
                />
                Amount includes GST (Optional GST break-up)
              </label>
              {gstIncluded && (
                <label className="block text-xs font-medium text-slate-700">
                  GST Portion Inside Amount (₹ INR)
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={gstAmount}
                    onChange={(e) => setGstAmount(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </label>
              )}
              <label className="block text-xs font-medium text-slate-700">
                Notes (Optional)
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Purpose, client visit details, voucher notes..."
                  className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs"
                />
              </label>
            </div>

            <div className="rounded-xl border border-dashed border-brand-goldDark/50 bg-brand-ivory/40 p-3.5 space-y-2 h-fit">
              <div className="flex items-center gap-2 text-xs font-semibold text-brand-navy">
                <Upload className="h-4 w-4 text-brand-goldDark" />
                <span>Attach Receipt / Slip / Bill (Optional)</span>
              </div>
              <p className="text-[11px] text-brand-muted">
                Upload PDF, PNG, JPEG, or WEBP photo (max 4 MB). Stored securely in the database.
              </p>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-brand-navy hover:bg-slate-50">
                <FileText className="h-3.5 w-3.5 text-brand-goldDark" />
                <span>{pendingReceiptFile ? pendingReceiptFile.name : 'Choose Receipt File'}</span>
                <input
                  type="file"
                  accept="application/pdf,image/png,image/jpeg,image/webp"
                  className="hidden"
                  data-testid="expense-receipt-file-input"
                  onChange={(e) => setPendingReceiptFile(e.target.files?.[0] ?? null)}
                />
              </label>
              {pendingReceiptFile && (
                <div className="flex items-center gap-1.5 text-[11px] text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>
                    Ready: {pendingReceiptFile.name} ({formatBytes(pendingReceiptFile.size)})
                  </span>
                </div>
              )}
            </div>
          </div>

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
              data-testid="save-expense-btn"
              className="min-h-[42px] rounded-xl bg-brand-navy px-5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {busy ? 'Saving...' : editing ? 'Update Expense' : 'Save Company Expense'}
            </button>
          </div>
        </form>
      )}

      {/* Expenses List */}
      {loading && items.length === 0 ? (
        <div className="z-card p-8 text-center text-xs text-brand-muted">
          Loading company expenses...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <Receipt className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-2 text-sm font-semibold text-brand-navy">No company expenses logged</p>
          <p className="mt-1 text-xs text-brand-muted">
            Add daily or monthly expenses such as rent, travel, fuel, salaries, utilities, or petty
            cash spend.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((exp) => (
            <article
              key={exp.id}
              data-testid={`expense-card-${exp.id}`}
              className="z-card-hover p-4 space-y-2.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-brand-navy">{exp.title}</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                      {getExpenseCategoryLabel(exp.category)}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        exp.status === 'PAID'
                          ? 'bg-emerald-100 text-emerald-900'
                          : exp.status === 'REIMBURSEMENT_PENDING'
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-red-50 text-red-800'
                      }`}
                    >
                      {exp.status.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="text-[11px] text-brand-muted">
                    {exp.expenseNumber} · {exp.expenseDate} · {exp.paymentMethod.replace('_', ' ')}
                    {exp.paidTo ? ` · Paid to: ${exp.paidTo}` : ''}
                    {exp.paidBy ? ` · Paid by: ${exp.paidBy}` : ''}
                  </div>
                  {exp.notes && <div className="text-xs text-slate-600">{exp.notes}</div>}
                </div>

                <div className="shrink-0 text-right">
                  <div className="text-base font-extrabold text-brand-navy tabular-nums">
                    ₹ {formatInr(exp.amount)}
                  </div>
                  {exp.gstIncluded && (
                    <div className="text-[11px] text-emerald-800 tabular-nums">
                      Incl. GST ₹ {formatInr(exp.gstAmount)}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  {exp.hasReceiptFile ? (
                    <a
                      href={expensesApi.receiptUrl(exp.id)}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid={`view-receipt-${exp.id}`}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      View Receipt ({exp.receiptFileName}
                      {exp.receiptSizeBytes ? ` · ${formatBytes(exp.receiptSizeBytes)}` : ''})
                    </a>
                  ) : (
                    <span className="text-[11px] text-slate-500">No receipt attached</span>
                  )}

                  {canWrite && !offlineMode && (
                    <label className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-brand-navy hover:bg-slate-50">
                      <Upload className="h-3.5 w-3.5 text-brand-goldDark" />
                      <span>
                        {uploadingId === exp.id
                          ? 'Uploading...'
                          : exp.hasReceiptFile
                            ? 'Replace Receipt'
                            : 'Attach Receipt'}
                      </span>
                      <input
                        type="file"
                        accept="application/pdf,image/png,image/jpeg,image/webp"
                        className="hidden"
                        disabled={uploadingId === exp.id}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (f) void handleRowReceiptUpload(exp.id, f);
                        }}
                      />
                    </label>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {canWrite && !offlineMode && (
                    <button
                      type="button"
                      onClick={() => openEditForm(exp)}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-300 px-2.5 text-xs font-medium text-brand-navy hover:bg-slate-50"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit
                    </button>
                  )}
                  {canDelete && !offlineMode && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(exp)}
                      aria-label={`Delete expense ${exp.expenseNumber}`}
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
        title="Delete Company Expense?"
        description={`This permanently removes ${deleteTarget?.expenseNumber ?? ''} (${deleteTarget?.title ?? ''}) and any attached receipt from your company records.`}
        confirmLabel="Delete Expense"
        tone="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
