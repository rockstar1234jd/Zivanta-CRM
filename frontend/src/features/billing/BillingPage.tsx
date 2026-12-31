import { useEffect, useState } from 'react';
import {
  Banknote,
  Calendar,
  CheckCircle2,
  CreditCard,
  FileDown,
  FileJson,
  FileSpreadsheet,
  IndianRupee,
  Lock,
  Mail,
  MessageCircle,
  Plus,
  Printer,
  Receipt,
  ShieldCheck
} from 'lucide-react';
import { invoicesApi, paymentsApi, quotationsApi } from '../../lib/api';
import {
  downloadSalesBillsExcel,
  downloadSalesBillsJson,
  filterInvoicesByMonth
} from '../../lib/billsExport';
import { generateDraftInvoicePdf } from '../../lib/invoicePdf';
import { generateDraftQuotationPdf } from '../../lib/quotationPdf';
import { useAuth } from '../../app/AuthContext';
import { createInvoiceDraftOffline, recordPaymentOffline } from '../../offline/operationsRepo';
import {
  computeSuggestedAllocation,
  findClientUnallocatedPayments,
  validateInvoicePaymentAmount
} from './billingHelpers';
import type {
  ClientRecord,
  CompanySettings,
  DerivedPaymentStatus,
  InvoiceRecord,
  PaymentMethod,
  PaymentRecord,
  QuotationRecord,
  WorkOrderRecord
} from '../../types/models';

function badgeColor(status: DerivedPaymentStatus): string {
  switch (status) {
    case 'PAID':
      return 'bg-emerald-100 text-emerald-800';
    case 'PARTIAL':
      return 'bg-amber-100 text-amber-800';
    case 'OVERDUE':
      return 'bg-red-100 text-red-800';
    case 'VOID':
      return 'bg-slate-200 text-slate-600';
    default:
      return 'bg-blue-100 text-blue-800';
  }
}

export function BillingPage() {
  const { user, db, coordinator, offlineMode } = useAuth();
  const [subTab, setSubTab] = useState<'invoices' | 'payments'>('invoices');
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [workOrders, setWorkOrders] = useState<WorkOrderRecord[]>([]);
  const [quotations, setQuotations] = useState<QuotationRecord[]>([]);
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [companySettings, setCompanySettings] = useState<CompanySettings | null>(null);
  const [selectedInvId, setSelectedInvId] = useState<string | null>(null);
  const [includeLinkedQuote, setIncludeLinkedQuote] = useState(true);

  // Payment creation state
  const [showPayForm, setShowPayForm] = useState(false);
  const [payClientId, setPayClientId] = useState('');
  const [payWorkOrderId, setPayWorkOrderId] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [payMethod, setPayMethod] = useState<PaymentMethod>('UPI');
  const [payRef, setPayRef] = useState('');
  const [payAdvance, setPayAdvance] = useState(false);
  const [payAllocInvId, setPayAllocInvId] = useState('');

  // Allocation dialog state
  const [allocPayment, setAllocPayment] = useState<PaymentRecord | null>(null);
  const [allocInvId, setAllocInvId] = useState('');
  const [allocAmount, setAllocAmount] = useState('');

  // Inline payment update state for an issued invoice
  const [showInlinePayForm, setShowInlinePayForm] = useState(false);
  const [inlinePayAmount, setInlinePayAmount] = useState('');
  const [inlinePayDate, setInlinePayDate] = useState(new Date().toISOString().slice(0, 10));
  const [inlinePayMethod, setInlinePayMethod] = useState<PaymentMethod>('UPI');
  const [inlinePayRef, setInlinePayRef] = useState('');
  const [inlineSubmitting, setInlineSubmitting] = useState(false);

  const [draftMode, setDraftMode] = useState<'AUTO_GST' | 'NON_GST'>('AUTO_GST');
  const [exportMonth, setExportMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [exportAllMonths, setExportAllMonths] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    if (!db) return;
    const [invs, pays, wos, qts, cls, settingsRow] = await Promise.all([
      db.invoices.orderBy('updatedAt').reverse().toArray(),
      db.payments.orderBy('paymentDate').reverse().toArray(),
      db.workOrders.toArray(),
      db.quotations.toArray(),
      db.clients.toArray(),
      user ? db.companySettings.get(user.companyId) : Promise.resolve(undefined)
    ]);
    const sortedClients = [...cls].sort((a, b) => a.name.localeCompare(b.name));
    setInvoices(invs);
    setPayments(pays);
    setWorkOrders(wos);
    setQuotations(qts);
    setClients(sortedClients);
    setCompanySettings(settingsRow ?? null);
    if (!selectedInvId && invs.length > 0) setSelectedInvId(invs[0].id);
    if (!payClientId && sortedClients.length > 0) setPayClientId(sortedClients[0].id);
  };

  useEffect(() => {
    void loadData();
    if (!coordinator) return;
    let prevSyncedAt: string | null = null;
    return coordinator.subscribe((syncState) => {
      if (syncState.phase === 'IDLE' && syncState.lastSyncedAt && syncState.lastSyncedAt !== prevSyncedAt) {
        prevSyncedAt = syncState.lastSyncedAt;
        void loadData();
      }
    });
  }, [coordinator]);

  const selectedInv = invoices.find((i) => i.id === selectedInvId) ?? null;
  const selectedClient = selectedInv ? clients.find((c) => c.id === selectedInv.clientId) ?? null : null;
  const selectedWo = selectedInv ? workOrders.find((w) => w.id === selectedInv.workOrderId) ?? null : null;
  const linkedQuote = selectedWo ? quotations.find((q) => q.id === selectedWo.quotationId) ?? null : null;
  const userRoles = user?.roles ?? [];
  const canRecordPayment = userRoles.includes('ADMIN') || userRoles.includes('ACCOUNTS') || userRoles.includes('SALES');
  const canAllocatePayment = userRoles.includes('ADMIN') || userRoles.includes('ACCOUNTS');
  const clientUnallocatedAdvances = selectedInv
    ? findClientUnallocatedPayments(payments, selectedInv.clientId)
    : [];

  const handleCreateDraftForWo = async (wo: WorkOrderRecord) => {
    if (!user || !db) return;
    setError(null);
    const settings = await db.companySettings.get(user.companyId);
    const today = new Date().toISOString().slice(0, 10);
    const due = new Date(Date.now() + 15 * 86400_000).toISOString().slice(0, 10);
    const snap = wo.quotationSnapshot ?? {};
    const snapTaxMode = (snap.taxMode as 'INTRA_STATE' | 'INTER_STATE' | 'EXEMPT' | 'NON_GST' | undefined) ?? 'INTRA_STATE';
    const taxMode = draftMode === 'NON_GST' ? 'NON_GST' : snapTaxMode;
    const created = await createInvoiceDraftOffline(
      db,
      user.companyId,
      wo,
      {
        invoiceDate: today,
        dueDate: due,
        taxMode,
        siteVisitTaxable: Boolean(snap.siteVisitTaxable),
        discountAmount: String(snap.discountAmount ?? '0.00'),
        siteVisitCharges: String(snap.siteVisitCharges ?? '0.00'),
        notes: `Bill against ${wo.orderNumber}`,
        items: wo.items.map((it) => ({
          description: it.description,
          hsnSac: '998739',
          qty: it.orderedQty,
          unit: it.unit,
          unitRate: it.unitRate,
          gstRate: it.gstRate
        }))
      },
      settings
    );
    setSelectedInvId(created.id);
    setMessage('Invoice draft prepared.');
    await loadData();
    void coordinator?.syncNow();
  };

  const handleFinalize = async (inv: InvoiceRecord) => {
    if (!db) return;
    setError(null);
    setMessage(null);
    if (offlineMode || !navigator.onLine) {
      setError('Online connection required: official tax invoice numbering and issuance are blocked offline.');
      return;
    }
    try {
      await coordinator?.syncNow();
      const issued = await invoicesApi.finalize(inv.id);
      await db.invoices.put({ ...issued, syncState: 'SYNCED' });
      setMessage(`Invoice finalized cleanly as ${issued.invoiceNumber}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to finalize invoice');
    }
  };

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const downloadInvoicePdfFile = async (inv: InvoiceRecord, includeSignatory = true) => {
    const baseName = inv.invoiceNumber
      ? inv.invoiceNumber.replace(/\//g, '_')
      : `INV_DRAFT_${inv.id.slice(0, 8)}`;
    const suffix = includeSignatory ? 'Digital' : 'PrintBlank';
    const filename = `${baseName}-${suffix}.pdf`;

    if (!offlineMode && navigator.onLine && inv.syncState === 'SYNCED') {
      try {
        const res = await fetch(invoicesApi.pdfUrl(inv.id, includeSignatory), {
          credentials: 'include'
        });
        if (res.ok) {
          triggerBlobDownload(await res.blob(), filename);
          return;
        }
      } catch {
        // Fallback to local generator below
      }
    }
    if (!db) return;
    const client = await db.clients.get(inv.clientId);
    const settings = user ? await db.companySettings.get(user.companyId) : null;
    const blob = await generateDraftInvoicePdf({
      invoice: inv,
      client,
      settings,
      companyName: user?.companyName ?? 'Zivanta Technical Solution & Services',
      includeSignatory
    });
    triggerBlobDownload(blob, filename);
  };

  const downloadQuotationPdfFile = async (quote: QuotationRecord) => {
    const baseName = quote.quoteNumber
      ? quote.quoteNumber.replace(/\//g, '_')
      : `QUOTE_${quote.id.slice(0, 8)}`;
    const filename = `${baseName}-Digital.pdf`;

    if (!offlineMode && navigator.onLine && quote.syncState === 'SYNCED' && quote.status !== 'DRAFT') {
      try {
        const res = await fetch(quotationsApi.pdfUrl(quote.id, true), { credentials: 'include' });
        if (res.ok) {
          triggerBlobDownload(await res.blob(), filename);
          return;
        }
      } catch {
        // Fallback to local generator below
      }
    }
    if (!db) return;
    const client = await db.clients.get(quote.clientId);
    const settings = user ? await db.companySettings.get(user.companyId) : null;
    const blob = await generateDraftQuotationPdf({
      quotation: quote,
      client,
      settings,
      companyName: user?.companyName ?? 'Zivanta Technical Solution & Services',
      includeSignatory: true
    });
    triggerBlobDownload(blob, filename);
  };

  const handleDownloadPdf = async (inv: InvoiceRecord, includeSignatory = true) => {
    if (!offlineMode && navigator.onLine && inv.syncState === 'SYNCED') {
      window.open(invoicesApi.pdfUrl(inv.id, includeSignatory), '_blank', 'noopener,noreferrer');
      return;
    }
    await downloadInvoicePdfFile(inv, includeSignatory);
  };

  const buildInvoiceShareText = (inv: InvoiceRecord, quote: QuotationRecord | null) => {
    const invNum = inv.invoiceNumber ?? `DRAFT-${inv.id.slice(0, 8).toUpperCase()}`;
    const contactName = selectedClient?.contacts?.[0]?.name || inv.clientName;
    const lines = [
      `Hello ${contactName},`,
      `Please find attached Proposed Tax Bill ${invNum} (${inv.taxMode === 'NON_GST' ? 'Non-GST' : 'GST'}).`,
      `Total Amount: INR ${inv.totalAmount} | Paid: INR ${inv.paidAmount} | Balance Due: INR ${inv.balanceDue}.`,
      `Due Date: ${inv.dueDate}.`
    ];
    if (quote) {
      lines.push(
        `Linked Quotation: ${quote.quoteNumber ?? `DRAFT-${quote.id.slice(0, 8).toUpperCase()}`} (${quote.serviceTitle}).`
      );
    }
    lines.push(`Regards,\n${companySettings?.legalName || user?.companyName || 'Zivanta CRM'}`);
    return lines.join('\n');
  };

  const handleShareWhatsApp = async (inv: InvoiceRecord) => {
    setError(null);
    await downloadInvoicePdfFile(inv, true);
    const quoteToAttach = includeLinkedQuote ? linkedQuote : null;
    if (quoteToAttach) {
      await downloadQuotationPdfFile(quoteToAttach);
    }
    const rawPhone = selectedClient?.contacts?.[0]?.phone ?? '';
    const digits = rawPhone.replace(/[^\d]/g, '');
    const waPhone = digits.length === 10 ? `91${digits}` : digits;
    const msg = encodeURIComponent(buildInvoiceShareText(inv, quoteToAttach));
    const url = waPhone ? `https://wa.me/${waPhone}?text=${msg}` : `https://wa.me/?text=${msg}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    setMessage(
      quoteToAttach
        ? 'Bill PDF & Linked Quotation PDF (with Authorised Signatory & QR) downloaded — attach both PDFs in WhatsApp.'
        : 'Bill PDF (with Authorised Signatory & QR) downloaded — attach the downloaded PDF in WhatsApp.'
    );
  };

  const handleShareEmail = async (inv: InvoiceRecord) => {
    setError(null);
    await downloadInvoicePdfFile(inv, true);
    const quoteToAttach = includeLinkedQuote ? linkedQuote : null;
    if (quoteToAttach) {
      await downloadQuotationPdfFile(quoteToAttach);
    }
    const email = selectedClient?.contacts?.[0]?.email ?? '';
    const invNum = inv.invoiceNumber ?? `DRAFT-${inv.id.slice(0, 8).toUpperCase()}`;
    const subjectText = quoteToAttach
      ? `Invoice ${invNum} & Quotation ${quoteToAttach.quoteNumber ?? ''} — ${inv.clientName}`
      : `Invoice ${invNum} — ${inv.clientName}`;
    const subject = encodeURIComponent(subjectText);
    const body = encodeURIComponent(buildInvoiceShareText(inv, quoteToAttach));
    window.location.href = `mailto:${encodeURIComponent(email)}?subject=${subject}&body=${body}`;
    setMessage(
      quoteToAttach
        ? 'Bill PDF & Linked Quotation PDF (with Authorised Signatory & QR) downloaded — attach both PDFs to your email draft.'
        : 'Bill PDF (with Authorised Signatory & QR) downloaded — attach the downloaded PDF to your email draft.'
    );
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !db) return;
    setError(null);
    setMessage(null);
    const client = clients.find((c) => c.id === payClientId);
    const wo = workOrders.find((w) => w.id === payWorkOrderId);

    if (!offlineMode && navigator.onLine) {
      try {
        const saved = await paymentsApi.record({
          clientId: payClientId,
          workOrderId: payWorkOrderId || null,
          amount: payAmount,
          paymentDate: payDate,
          method: payMethod,
          referenceNo: payRef || null,
          advance: payAdvance,
          allocateInvoiceId: payAllocInvId || null
        });
        await db.payments.put({ ...saved, syncState: 'SYNCED' });
        if (payAllocInvId) {
          const updatedInv = await invoicesApi.get(payAllocInvId);
          await db.invoices.put({ ...updatedInv, syncState: 'SYNCED' });
        }
        setPayAmount('');
        setPayRef('');
        setShowPayForm(false);
        setMessage('Payment recorded cleanly.');
        await coordinator?.syncNow();
        await loadData();
        return;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Payment save failed');
        return;
      }
    }

    // Offline provisional payment record
    await recordPaymentOffline(db, user.companyId, {
      clientId: payClientId,
      clientName: client?.name ?? 'Client',
      workOrderId: payWorkOrderId || null,
      workOrderNumber: wo?.orderNumber ?? null,
      amount: payAmount,
      paymentDate: payDate,
      method: payMethod,
      referenceNo: payRef || null,
      advance: payAdvance
    });
    setPayAmount('');
    setPayRef('');
    setShowPayForm(false);
    setMessage('Offline provisional payment queued (sync & allocate online later).');
    await loadData();
    void coordinator?.syncNow();
  };

  const handleAllocateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocPayment || !db) return;
    setError(null);
    if (offlineMode || !navigator.onLine) {
      setError('Allocating advance payments against issued invoices requires online connectivity.');
      return;
    }
    try {
      const updated = await paymentsApi.allocate(allocPayment.id, allocInvId, allocAmount);
      await db.payments.put({ ...updated, syncState: 'SYNCED' });
      const updatedInv = await invoicesApi.get(allocInvId);
      await db.invoices.put({ ...updatedInv, syncState: 'SYNCED' });
      setAllocPayment(null);
      setAllocAmount('');
      setMessage('Payment allocated cleanly.');
      void coordinator?.syncNow();
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Allocation rejected');
    }
  };

  const openInlinePaymentForm = (inv: InvoiceRecord) => {
    setError(null);
    setMessage(null);
    setInlinePayAmount(inv.balanceDue);
    setInlinePayDate(new Date().toISOString().slice(0, 10));
    setInlinePayMethod('UPI');
    setInlinePayRef('');
    setShowInlinePayForm(true);
  };

  const handleInlineInvoicePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInv || !db) return;
    setError(null);
    setMessage(null);

    const validationError = validateInvoicePaymentAmount(inlinePayAmount, selectedInv.balanceDue);
    if (validationError) {
      setError(validationError);
      return;
    }
    if (offlineMode || !navigator.onLine) {
      setError('Online connection required to update payment against an official issued invoice.');
      return;
    }

    setInlineSubmitting(true);
    try {
      const savedPayment = await paymentsApi.record({
        clientId: selectedInv.clientId,
        workOrderId: selectedInv.workOrderId,
        amount: Number(inlinePayAmount).toFixed(2),
        paymentDate: inlinePayDate,
        method: inlinePayMethod,
        referenceNo: inlinePayRef.trim() || null,
        advance: false,
        allocateInvoiceId: selectedInv.id
      });
      await db.payments.put({ ...savedPayment, syncState: 'SYNCED' });
      const refreshedInv = await invoicesApi.get(selectedInv.id);
      await db.invoices.put({ ...refreshedInv, syncState: 'SYNCED' });

      setShowInlinePayForm(false);
      setInlinePayRef('');
      setMessage(
        `Payment ₹ ${Number(inlinePayAmount).toFixed(2)} updated for ${refreshedInv.invoiceNumber ?? 'invoice'} (${refreshedInv.derivedPaymentStatus}).`
      );
      await coordinator?.syncNow();
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update invoice payment');
    } finally {
      setInlineSubmitting(false);
    }
  };

  const handleApplyAdvanceToSelected = async (advancePayment: PaymentRecord) => {
    if (!selectedInv || !db) return;
    setError(null);
    setMessage(null);
    if (offlineMode || !navigator.onLine) {
      setError('Online connection required to apply advance payment against an issued invoice.');
      return;
    }
    const applyAmt = computeSuggestedAllocation(selectedInv.balanceDue, advancePayment.unallocatedAmount);
    if (Number(applyAmt) <= 0) return;

    setInlineSubmitting(true);
    try {
      const updatedPayment = await paymentsApi.allocate(advancePayment.id, selectedInv.id, applyAmt);
      await db.payments.put({ ...updatedPayment, syncState: 'SYNCED' });
      const refreshedInv = await invoicesApi.get(selectedInv.id);
      await db.invoices.put({ ...refreshedInv, syncState: 'SYNCED' });
      setMessage(
        `Applied ₹ ${applyAmt} from existing advance to ${refreshedInv.invoiceNumber ?? 'invoice'} (${refreshedInv.derivedPaymentStatus}).`
      );
      await coordinator?.syncNow();
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to apply existing advance');
    } finally {
      setInlineSubmitting(false);
    }
  };

  const eligibleWosForDraft = workOrders.filter(
    (w) =>
      w.status !== 'CANCELLED' &&
      !invoices.some((i) => i.workOrderId === w.id && i.status !== 'VOID')
  );

  const exportMonthKey = exportAllMonths ? 'ALL' : exportMonth;
  const exportTargetInvoices = filterInvoicesByMonth(invoices, exportMonthKey);

  const handleBulkExport = async (format: 'xlsx' | 'json') => {
    setError(null);
    setMessage(null);
    if (exportTargetInvoices.length === 0) {
      setError(
        exportAllMonths
          ? 'No bills available to export yet.'
          : `No bills found for ${exportMonth}. Choose another month or switch to All Months.`
      );
      return;
    }
    setExporting(true);
    try {
      const label = exportAllMonths ? 'all months' : exportMonth;
      if (format === 'xlsx') {
        await downloadSalesBillsExcel({
          invoices: exportTargetInvoices,
          clients,
          month: exportMonthKey
        });
        setMessage(`Downloaded ${exportTargetInvoices.length} bill(s) as Excel (.xlsx) for ${label}.`);
      } else {
        downloadSalesBillsJson({
          invoices: exportTargetInvoices,
          clients,
          month: exportMonthKey,
          companyName: user?.companyName
        });
        setMessage(`Downloaded ${exportTargetInvoices.length} bill(s) as JSON (.json) for ${label}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export monthly bills');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-brand-navy">
            <IndianRupee className="h-5 w-5 text-brand-gold" />
            Proposed Tax Billing &amp; Payment Ledger
          </h2>
          <p className="text-xs text-brand-muted">
            Issue immutable Proposed Tax Invoices, record advance/balance receipts in INR, and prevent over-allocation.
          </p>
        </div>
        <div className="flex rounded-lg border border-slate-300 bg-white p-0.5 text-xs font-medium">
          <button
            type="button"
            onClick={() => setSubTab('invoices')}
            className={`rounded-md px-3 py-1.5 ${subTab === 'invoices' ? 'bg-brand-navy text-white' : 'text-brand-navy'}`}
          >
            Invoices ({invoices.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('payments')}
            className={`rounded-md px-3 py-1.5 ${subTab === 'payments' ? 'bg-brand-navy text-white' : 'text-brand-navy'}`}
          >
            Payments Ledger ({payments.length})
          </button>
        </div>
      </div>

      {message && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{message}</div>}
      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>}

      {subTab === 'invoices' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-brand-navy">
                <Calendar className="h-3.5 w-3.5 text-brand-gold" />
                Monthly Bills Download:
              </span>
              <input
                type="month"
                aria-label="Export bills month"
                disabled={exportAllMonths}
                value={exportMonth}
                onChange={(e) => setExportMonth(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-brand-navy disabled:bg-slate-100 disabled:text-slate-400"
              />
              <button
                type="button"
                onClick={() => setExportAllMonths((v) => !v)}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                  exportAllMonths
                    ? 'border-brand-navy bg-brand-navy text-white'
                    : 'border-slate-300 bg-brand-ivory text-brand-navy hover:bg-slate-100'
                }`}
              >
                {exportAllMonths ? 'All Months ✓' : 'All Months'}
              </button>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-700">
                {exportTargetInvoices.length} {exportTargetInvoices.length === 1 ? 'bill' : 'bills'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={exporting}
                data-testid="export-bills-excel-btn"
                onClick={() => void handleBulkExport('xlsx')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-60"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                Download Excel (.xlsx)
              </button>
              <button
                type="button"
                disabled={exporting}
                data-testid="export-bills-json-btn"
                onClick={() => void handleBulkExport('json')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-brand-ivory px-3 py-1.5 text-xs font-semibold text-brand-navy hover:bg-amber-50 disabled:opacity-60"
              >
                <FileJson className="h-3.5 w-3.5 text-brand-goldDark" />
                Download JSON (.json)
              </button>
            </div>
          </div>

          {eligibleWosForDraft.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-brand-gold/40 bg-white p-3 text-xs">
              <span className="font-semibold text-brand-navy">Ready to Draft Invoice:</span>
              <select
                aria-label="Invoice billing type"
                value={draftMode}
                onChange={(e) => setDraftMode(e.target.value as 'AUTO_GST' | 'NON_GST')}
                className="rounded border border-slate-300 bg-brand-ivory px-2 py-1 text-xs font-medium text-brand-navy"
              >
                <option value="AUTO_GST">GST Invoice</option>
                <option value="NON_GST">Non-GST Bill of Supply (0%)</option>
              </select>
              {eligibleWosForDraft.map((wo) => (
                <button
                  key={wo.id}
                  type="button"
                  onClick={() => void handleCreateDraftForWo(wo)}
                  className="inline-flex items-center gap-1 rounded-lg bg-brand-ivory px-2.5 py-1 font-medium text-brand-navy hover:bg-amber-50 border border-brand-gold/50"
                >
                  <Plus className="h-3 w-3" /> {wo.orderNumber} ({wo.clientName})
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="space-y-2 lg:col-span-5">
              {invoices.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-brand-muted">
                  No invoices drafted yet.
                </div>
              ) : (
                invoices.map((inv) => (
                  <button
                    key={inv.id}
                    type="button"
                    onClick={() => {
                      setSelectedInvId(inv.id);
                      setShowInlinePayForm(false);
                    }}
                    className={`w-full rounded-xl border p-3 text-left transition ${
                      selectedInv?.id === inv.id
                        ? 'border-brand-gold bg-white shadow-sm ring-1 ring-brand-gold/40'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-brand-gold">
                        {inv.invoiceNumber ?? 'DRAFT INV'}
                      </span>
                      <span className={`rounded px-2 py-0.5 text-[10px] font-semibold ${badgeColor(inv.derivedPaymentStatus)}`}>
                        {inv.derivedPaymentStatus}
                      </span>
                    </div>
                    <div className="mt-1 text-sm font-semibold text-brand-navy">{inv.clientName}</div>
                    <div className="mt-1 flex items-center justify-between text-xs text-brand-muted">
                      <span>{inv.workOrderNumber}</span>
                      <span className="font-semibold text-brand-navy">₹ {inv.totalAmount}</span>
                    </div>
                  </button>
                ))
              )}
            </div>

            <div className="lg:col-span-7">
              {!selectedInv ? (
                <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-brand-muted">
                  Select an invoice to view details, finalize, or download PDF.
                </div>
              ) : (
                <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                    <div>
                      <div className="text-xs font-bold text-brand-gold">
                        {selectedInv.invoiceNumber ?? 'DRAFT'} · {selectedInv.status} · {selectedInv.taxMode}
                      </div>
                      <h3 className="text-base font-semibold text-brand-navy">{selectedInv.clientName}</h3>
                      <div className="text-xs text-brand-muted">
                        Date: {selectedInv.invoiceDate} · Due: {selectedInv.dueDate}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {selectedInv.status === 'ISSUED' && Number(selectedInv.balanceDue) > 0 && canRecordPayment && (
                        <button
                          type="button"
                          data-testid="invoice-record-payment-btn"
                          onClick={() =>
                            showInlinePayForm ? setShowInlinePayForm(false) : openInlinePaymentForm(selectedInv)
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                        >
                          <CreditCard className="h-3.5 w-3.5" />
                          {showInlinePayForm ? 'Cancel Payment Update' : 'Update / Record Payment'}
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid="invoice-download-pdf-btn"
                        title="Downloads PDF including Authorised Signatory and Payment QR"
                        onClick={() => void handleDownloadPdf(selectedInv, true)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-brand-navy hover:bg-slate-50"
                      >
                        <FileDown className="h-3.5 w-3.5 text-brand-goldDark" />
                        Proposed Tax Invoice PDF
                      </button>
                      <button
                        type="button"
                        data-testid="invoice-print-blank-btn"
                        title="Print PDF with blank Authorised Signatory area for physical stamp/signature"
                        onClick={() => void handleDownloadPdf(selectedInv, false)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        Print Blank
                      </button>
                      <button
                        type="button"
                        data-testid="invoice-share-wa-btn"
                        title="Download Bill PDF (with Authorised Signatory) & send on WhatsApp"
                        onClick={() => void handleShareWhatsApp(selectedInv)}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        WhatsApp
                      </button>
                      <button
                        type="button"
                        data-testid="invoice-share-email-btn"
                        title="Download Bill PDF (with Authorised Signatory) & send by Email"
                        onClick={() => void handleShareEmail(selectedInv)}
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-900 hover:bg-sky-100"
                      >
                        <Mail className="h-3.5 w-3.5" />
                        Email
                      </button>
                      {selectedInv.status === 'DRAFT' && (
                        <button
                          type="button"
                          onClick={() => void handleFinalize(selectedInv)}
                          title={offlineMode ? 'Requires online connectivity' : 'Issue final official invoice'}
                          className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold text-white ${
                            offlineMode
                              ? 'cursor-not-allowed bg-slate-400'
                              : 'bg-brand-navy hover:bg-slate-800'
                          }`}
                        >
                          {offlineMode ? <Lock className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                          Finalize &amp; Issue
                        </button>
                      )}
                    </div>
                  </div>

                  {linkedQuote && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-gold/30 bg-brand-ivory/60 px-3 py-2 text-[11px] text-brand-navy">
                      <label className="inline-flex cursor-pointer items-center gap-2 font-medium">
                        <input
                          type="checkbox"
                          checked={includeLinkedQuote}
                          onChange={(e) => setIncludeLinkedQuote(e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-slate-300 text-brand-navy"
                        />
                        <span>
                          Also include Linked Quotation{' '}
                          <strong>{linkedQuote.quoteNumber ?? 'Draft'}</strong> when sending via WhatsApp / Email
                        </span>
                      </label>
                      <button
                        type="button"
                        onClick={() => void downloadQuotationPdfFile(linkedQuote)}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-brand-navy hover:bg-slate-50"
                      >
                        <FileDown className="h-3 w-3 text-brand-goldDark" />
                        Quotation PDF
                      </button>
                    </div>
                  )}

                  {selectedInv.status === 'ISSUED' && (
                    <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                      <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-navy" />
                      <span>
                        GST &amp; line-item totals on an issued bill are audit-locked.{' '}
                        {Number(selectedInv.balanceDue) > 0
                          ? 'When client payment arrives (partial or full), click "Update / Record Payment" above to change Due → Partial → Paid.'
                          : 'Full payment has been settled for this invoice.'}
                      </span>
                    </div>
                  )}

                  {showInlinePayForm && selectedInv.status === 'ISSUED' && Number(selectedInv.balanceDue) > 0 && (
                    <form
                      onSubmit={(e) => void handleInlineInvoicePayment(e)}
                      data-testid="invoice-inline-payment-form"
                      className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-semibold text-emerald-950">
                          Update Client Payment for {selectedInv.invoiceNumber ?? 'Invoice'}
                        </div>
                        <span className="text-[11px] text-emerald-800">
                          Remaining Due: ₹ {selectedInv.balanceDue}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                        <label className="text-xs">
                          <span className="font-medium text-brand-navy">Amount Received (₹)</span>
                          <input
                            required
                            type="number"
                            step="0.01"
                            min="0.01"
                            max={selectedInv.balanceDue}
                            value={inlinePayAmount}
                            onChange={(e) => setInlinePayAmount(e.target.value)}
                            className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                          />
                        </label>
                        <label className="text-xs">
                          <span className="font-medium text-brand-navy">Payment Date</span>
                          <input
                            required
                            type="date"
                            value={inlinePayDate}
                            onChange={(e) => setInlinePayDate(e.target.value)}
                            className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                          />
                        </label>
                        <label className="text-xs">
                          <span className="font-medium text-brand-navy">Method</span>
                          <select
                            value={inlinePayMethod}
                            onChange={(e) => setInlinePayMethod(e.target.value as PaymentMethod)}
                            className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                          >
                            <option value="UPI">UPI</option>
                            <option value="NEFT_RTGS">NEFT / RTGS</option>
                            <option value="BANK_TRANSFER">Bank Transfer</option>
                            <option value="CHEQUE">Cheque</option>
                            <option value="CASH">Cash</option>
                          </select>
                        </label>
                        <label className="text-xs">
                          <span className="font-medium text-brand-navy">UTR / Ref No.</span>
                          <input
                            value={inlinePayRef}
                            onChange={(e) => setInlinePayRef(e.target.value)}
                            placeholder="UPI / UTR / Cheque #"
                            className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                          />
                        </label>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-600">
                          Enter ₹ {selectedInv.balanceDue} for full settlement (PAID), or less for PARTIAL.
                        </span>
                        <button
                          type="submit"
                          disabled={inlineSubmitting}
                          className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                        >
                          {inlineSubmitting ? 'Updating...' : 'Save Payment Update'}
                        </button>
                      </div>

                      {canAllocatePayment && clientUnallocatedAdvances.length > 0 && (
                        <div className="border-t border-emerald-200 pt-2">
                          <div className="mb-1.5 text-[11px] font-semibold text-brand-navy">
                            Or Apply Existing Unallocated Advance from {selectedInv.clientName}:
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {clientUnallocatedAdvances.map((adv) => {
                              const suggested = computeSuggestedAllocation(selectedInv.balanceDue, adv.unallocatedAmount);
                              return (
                                <button
                                  key={adv.id}
                                  type="button"
                                  disabled={inlineSubmitting}
                                  onClick={() => void handleApplyAdvanceToSelected(adv)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-medium text-brand-navy hover:bg-amber-50"
                                >
                                  <Banknote className="h-3 w-3 text-amber-700" />
                                  Apply ₹ {suggested} ({adv.method} · {adv.paymentDate})
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </form>
                  )}

                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-brand-ivory p-3 text-xs">
                    <div>
                      <div className="text-brand-muted">Total</div>
                      <div className="font-bold text-brand-navy">₹ {selectedInv.totalAmount}</div>
                    </div>
                    <div>
                      <div className="text-brand-muted">Paid</div>
                      <div className="font-bold text-emerald-700">₹ {selectedInv.paidAmount}</div>
                    </div>
                    <div>
                      <div className="text-brand-muted">Balance Due</div>
                      <div className="font-bold text-amber-800">₹ {selectedInv.balanceDue}</div>
                    </div>
                  </div>

                  {selectedInv.allocations && selectedInv.allocations.length > 0 && (
                    <div className="rounded-lg border border-slate-200 p-3">
                      <div className="mb-2 text-xs font-semibold text-brand-navy">
                        Payments Applied ({selectedInv.allocations.length})
                      </div>
                      <div className="space-y-1.5">
                        {selectedInv.allocations.map((alloc) => (
                          <div
                            key={alloc.allocationId}
                            className="flex flex-wrap items-center justify-between gap-2 rounded bg-slate-50 px-2.5 py-1.5 text-xs"
                          >
                            <span className="text-slate-700">
                              {alloc.paymentDate} · {alloc.method}
                              {alloc.paymentReference ? ` · Ref: ${alloc.paymentReference}` : ''}
                              {alloc.advance ? ' (Advance)' : ''}
                            </span>
                            <span className="font-semibold text-emerald-700">₹ {alloc.allocatedAmount}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-brand-navy">
                        <tr>
                          <th className="p-2">Description</th>
                          <th className="p-2 text-right">Qty</th>
                          <th className="p-2 text-right">Rate</th>
                          <th className="p-2 text-right">GST</th>
                          <th className="p-2 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedInv.items.map((it) => (
                          <tr key={it.id} className="border-t border-slate-100">
                            <td className="p-2">{it.description}</td>
                            <td className="p-2 text-right">{it.qty}</td>
                            <td className="p-2 text-right">₹ {it.unitRate}</td>
                            <td className="p-2 text-right">{it.gstRate}%</td>
                            <td className="p-2 text-right font-semibold">₹ {it.lineTotal}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                if (!showPayForm && selectedInv) {
                  setPayClientId(selectedInv.clientId);
                  setPayWorkOrderId(selectedInv.workOrderId);
                  if (selectedInv.status === 'ISSUED' && Number(selectedInv.balanceDue) > 0) {
                    setPayAllocInvId(selectedInv.id);
                    setPayAmount(selectedInv.balanceDue);
                  }
                }
                setShowPayForm((v) => !v);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-brand-navy px-3 py-2 text-xs font-medium text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Record Payment / Advance
            </button>
          </div>

          {showPayForm && (
            <form onSubmit={(e) => void handleRecordPayment(e)} className="grid grid-cols-1 gap-3 rounded-xl border border-brand-gold/40 bg-white p-4 shadow-sm md:grid-cols-3">
              <label className="text-xs">
                <span className="font-medium text-brand-navy">Client</span>
                <select
                  required
                  value={payClientId}
                  onChange={(e) => setPayClientId(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-2 text-xs"
                >
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs">
                <span className="font-medium text-brand-navy">Work Order (optional)</span>
                <select
                  value={payWorkOrderId}
                  onChange={(e) => setPayWorkOrderId(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-2 text-xs"
                >
                  <option value="">None / General Advance</option>
                  {workOrders
                    .filter((w) => !payClientId || w.clientId === payClientId)
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.orderNumber} — {w.title}
                      </option>
                    ))}
                </select>
              </label>
              <label className="text-xs">
                <span className="font-medium text-brand-navy">Amount (₹ INR)</span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-2 text-xs"
                />
              </label>
              <label className="text-xs">
                <span className="font-medium text-brand-navy">Method</span>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-2 text-xs"
                >
                  {(['UPI', 'NEFT_RTGS', 'BANK_TRANSFER', 'CHEQUE', 'CASH'] as PaymentMethod[]).map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs">
                <span className="font-medium text-brand-navy">Reference / UTR / Cheque No.</span>
                <input
                  type="text"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-2 text-xs"
                />
              </label>
              <label className="text-xs">
                <span className="font-medium text-brand-navy">Payment Date</span>
                <input
                  type="date"
                  required
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-2 text-xs"
                />
              </label>
              {!offlineMode && (
                <label className="text-xs">
                  <span className="font-medium text-brand-navy">Auto-Allocate to Invoice (optional)</span>
                  <select
                    value={payAllocInvId}
                    onChange={(e) => setPayAllocInvId(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-300 px-2.5 py-2 text-xs"
                  >
                    <option value="">Keep Unallocated / Advance</option>
                    {invoices
                      .filter((i) => i.status === 'ISSUED' && i.clientId === payClientId && Number(i.balanceDue) > 0)
                      .map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.invoiceNumber} (Due: ₹ {i.balanceDue})
                        </option>
                      ))}
                  </select>
                </label>
              )}
              <label className="flex items-center gap-2 pt-4 text-xs font-medium text-brand-navy">
                <input
                  type="checkbox"
                  checked={payAdvance}
                  onChange={(e) => setPayAdvance(e.target.checked)}
                />
                Advance Payment
              </label>
              <div className="md:col-span-3 flex justify-end gap-2">
                <button type="button" onClick={() => setShowPayForm(false)} className="rounded border border-slate-300 px-3 py-1.5 text-xs">
                  Cancel
                </button>
                <button type="submit" className="rounded bg-brand-navy px-4 py-1.5 text-xs font-semibold text-white">
                  Save Payment
                </button>
              </div>
            </form>
          )}

          {allocPayment && (
            <form onSubmit={(e) => void handleAllocateSubmit(e)} className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4">
              <div className="text-xs font-semibold text-brand-navy">
                Allocate Unallocated Balance (₹ {allocPayment.unallocatedAmount}) for {allocPayment.clientName}
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <select
                  required
                  value={allocInvId}
                  onChange={(e) => setAllocInvId(e.target.value)}
                  className="rounded border border-slate-300 bg-white px-2.5 py-2 text-xs"
                >
                  <option value="">Select Issued Invoice...</option>
                  {invoices
                    .filter((i) => i.status === 'ISSUED' && i.clientId === allocPayment.clientId && Number(i.balanceDue) > 0)
                    .map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.invoiceNumber} (Balance Due: ₹ {i.balanceDue})
                      </option>
                    ))}
                </select>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="Amount to allocate ₹"
                  value={allocAmount}
                  onChange={(e) => setAllocAmount(e.target.value)}
                  className="rounded border border-slate-300 bg-white px-2.5 py-2 text-xs"
                />
              </div>
              <div className="flex gap-2">
                <button type="submit" className="rounded bg-brand-navy px-3 py-1.5 text-xs font-semibold text-white">
                  Allocate Now
                </button>
                <button type="button" onClick={() => setAllocPayment(null)} className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs">
                  Cancel
                </button>
              </div>
            </form>
          )}

          <div className="space-y-2">
            {payments.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div>
                  <div className="flex items-center gap-2">
                    <Banknote className="h-4 w-4 text-brand-gold" />
                    <span className="text-sm font-bold text-brand-navy">₹ {p.amount}</span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold">
                      {p.method} {p.advance ? '· ADVANCE' : ''} · {p.status}
                    </span>
                  </div>
                  <div className="text-xs text-brand-muted">
                    {p.clientName} · {p.paymentDate} {p.referenceNo ? `· Ref: ${p.referenceNo}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <div className="text-right">
                    <div className="text-brand-muted">Unallocated</div>
                    <div className="font-semibold text-amber-800">₹ {p.unallocatedAmount}</div>
                  </div>
                  {p.status === 'RECORDED' && Number(p.unallocatedAmount) > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setAllocPayment(p);
                        setAllocAmount(p.unallocatedAmount);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-brand-navy px-2.5 py-1.5 text-xs font-medium text-white"
                    >
                      <Receipt className="h-3 w-3" /> Allocate
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
