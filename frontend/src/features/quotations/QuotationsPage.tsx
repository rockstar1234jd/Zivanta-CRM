import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  CheckCircle2,
  CopyPlus,
  Download,
  Edit3,
  FileCheck2,
  FileSpreadsheet,
  ImagePlus,
  Mail,
  MessageCircle,
  Plus,
  Printer,
  QrCode,
  Search,
  Trash2,
  Upload,
  WifiOff,
  XCircle
} from 'lucide-react';
import { useAuth } from '../../app/AuthContext';
import { Breadcrumbs } from '../../components/Breadcrumbs';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ApiError, quotationsApi, settingsApi } from '../../lib/api';
import { downloadSampleItemsExcel, parseQuotationItemsFile } from '../../lib/excelItems';
import { fileToNormalizedPngDataUrl, generateUpiQrDataUrl } from '../../lib/imageUtils';
import { calculateQuotationTotals, type QuoteLineInput } from '../../lib/quotationCalc';
import { generateDraftQuotationPdf } from '../../lib/quotationPdf';
import {
  createQuotationDraftOffline,
  updateQuotationDraftOffline
} from '../../offline/quotationRepo';
import type {
  CompanySettings,
  QuotationRecord,
  QuotationStatus,
  TaxMode
} from '../../types/models';

const STATUS_STYLE: Record<QuotationStatus, string> = {
  DRAFT: 'bg-slate-100 text-slate-800 border-slate-300',
  SENT: 'bg-amber-50 text-amber-900 border-amber-300',
  ACCEPTED: 'bg-emerald-50 text-emerald-800 border-emerald-300',
  REJECTED: 'bg-red-50 text-red-800 border-red-200',
  EXPIRED: 'bg-slate-100 text-slate-600 border-slate-200',
  SUPERSEDED: 'bg-slate-100 text-slate-500 border-slate-200',
  CONVERTED: 'bg-sky-50 text-sky-900 border-sky-200'
};

const DEFAULT_TERMS = `1. This quotation is valid for 30 days from the date of issue, unless otherwise specified.
2. Instruments shall be calibrated as per the agreed parameters and ranges.
3. Instruments must be in proper working condition for calibration.
4. Calibration certificates shall be provided after successful completion of calibration.
5. Transportation and courier charges shall be extra unless specified.`;

const DEFAULT_PAYMENT_TERMS = `1. 70% Advance payment against Quotation.
2. 30% payment after site completion.
3. Any additional modifications or revisions beyond the agreed scope will be charged separately.
4. Any additional site visit charges arising from client-side delays shall be borne by the client.`;

const COMMON_SERVICES = [
  'Instrument Calibration',
  'Annual Maintenance Contract',
  'HVAC Validation',
  'Cleanroom Qualification',
  'Supply & Installation'
];

function resolveServiceDefaults(
  service: string,
  settings?: CompanySettings | null
): { termsText: string; paymentTermsText: string } {
  const target = service.trim().toLowerCase();
  const entries = Object.entries(settings?.serviceTerms ?? {});
  const matched = entries.find(([k]) => k.trim().toLowerCase() === target)?.[1];
  return {
    termsText: matched?.termsText?.trim() || settings?.defaultTermsText || DEFAULT_TERMS,
    paymentTermsText:
      matched?.paymentTermsText?.trim() || settings?.defaultPaymentTermsText || DEFAULT_PAYMENT_TERMS
  };
}

function addDaysIso(isoDate: string, days: number): string {
  const dt = new Date(`${isoDate}T00:00:00`);
  dt.setDate(dt.getDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function QuotationsPage({ onConverted }: { onConverted?: () => void } = {}) {
  const { user, db, coordinator, offlineMode } = useAuth();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | QuotationStatus>('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showBuilder, setShowBuilder] = useState(false);
  const [editingQuote, setEditingQuote] = useState<QuotationRecord | null>(null);

  const [clientId, setClientId] = useState('');
  const [serviceTitle, setServiceTitle] = useState('Instrument Calibration');
  const [quoteDate, setQuoteDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [validTill, setValidTill] = useState(() =>
    addDaysIso(new Date().toISOString().slice(0, 10), 30)
  );
  const [taxMode, setTaxMode] = useState<TaxMode>('INTRA_STATE');
  const [siteVisitTaxable, setSiteVisitTaxable] = useState(false);
  const [discountAmount, setDiscountAmount] = useState('0.00');
  const [siteVisitCharges, setSiteVisitCharges] = useState('500.00');
  const [preparedByName, setPreparedByName] = useState(user?.fullName ?? '');
  const [termsSnapshot, setTermsSnapshot] = useState(DEFAULT_TERMS);
  const [paymentTermsSnapshot, setPaymentTermsSnapshot] = useState(DEFAULT_PAYMENT_TERMS);
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<QuoteLineInput[]>([
    { description: '', hsnSac: '', qty: '1', unit: 'NOS', unitRate: '0.00', gstRate: '18' }
  ]);
  const [formError, setFormError] = useState<string | null>(null);

  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [confirmIssueOpen, setConfirmIssueOpen] = useState(false);

  const [termsCustomized, setTermsCustomized] = useState(false);
  const [saveTermsForService, setSaveTermsForService] = useState(false);
  const [excelAppendMode, setExcelAppendMode] = useState(false);
  const [excelImportMsg, setExcelImportMsg] = useState<string | null>(null);

  const [editingDetailTerms, setEditingDetailTerms] = useState(false);
  const [detailTermsDraft, setDetailTermsDraft] = useState('');
  const [detailPaymentTermsDraft, setDetailPaymentTermsDraft] = useState('');
  const [saveDetailTermsToService, setSaveDetailTermsToService] = useState(false);

  const [localQrOverride, setLocalQrOverride] = useState<string | null>(null);
  const [localSignatoryOverride, setLocalSignatoryOverride] = useState<string | null>(null);
  const [autoUpiQrDataUrl, setAutoUpiQrDataUrl] = useState<string | null>(null);

  const canWrite = Boolean(user?.roles.includes('ADMIN') || user?.roles.includes('SALES'));
  const isAdmin = Boolean(user?.roles.includes('ADMIN'));

  const clients =
    useLiveQuery(
      async () => (db ? db.clients.filter((c) => c.status === 'ACTIVE').sortBy('name') : []),
      [db]
    ) ?? [];

  const quotations =
    useLiveQuery(
      async () => (db ? db.quotations.orderBy('updatedAt').reverse().toArray() : []),
      [db]
    ) ?? [];

  const settings = useLiveQuery(
    async () => (db && user ? db.companySettings.get(user.companyId) : undefined),
    [db, user]
  );

  useEffect(() => {
    if (showBuilder && !editingQuote && !clientId && clients.length > 0) {
      setClientId(clients[0].id);
    }
  }, [showBuilder, editingQuote, clientId, clients]);

  const selectedQuote = useMemo(
    () => quotations.find((q) => q.id === selectedId) ?? null,
    [quotations, selectedId]
  );

  const selectedClient = useMemo(
    () => clients.find((c) => c.id === selectedQuote?.clientId) ?? null,
    [clients, selectedQuote]
  );

  useEffect(() => {
    if (!user) return;
    try {
      setLocalQrOverride(localStorage.getItem(`zivanta_local_qr_${user.companyId}`));
      setLocalSignatoryOverride(localStorage.getItem(`zivanta_local_sig_${user.companyId}`));
    } catch {
      // Ignore storage access errors
    }
  }, [user]);

  useEffect(() => {
    let active = true;
    const effectiveCustomQr = localQrOverride || settings?.paymentQrDataUrl;
    if (effectiveCustomQr || !settings?.upiId) {
      setAutoUpiQrDataUrl(null);
      return;
    }
    void generateUpiQrDataUrl(
      settings.upiId,
      settings.legalName || user?.companyName,
      selectedQuote?.advanceAmount
    ).then((url) => {
      if (active) setAutoUpiQrDataUrl(url);
    });
    return () => {
      active = false;
    };
  }, [
    localQrOverride,
    settings?.paymentQrDataUrl,
    settings?.upiId,
    settings?.legalName,
    user?.companyName,
    selectedQuote?.advanceAmount
  ]);

  useEffect(() => {
    setEditingDetailTerms(false);
  }, [selectedId]);

  const effectivePaymentQr =
    localQrOverride || settings?.paymentQrDataUrl || autoUpiQrDataUrl || null;
  const effectiveSignatoryImage =
    localSignatoryOverride || settings?.signatoryImageDataUrl || null;

  const serviceOptions = useMemo(() => {
    const set = new Set(COMMON_SERVICES);
    Object.keys(settings?.serviceTerms ?? {}).forEach((k) => set.add(k));
    return Array.from(set);
  }, [settings?.serviceTerms]);

  const liveTotals = useMemo(() => {
    try {
      return calculateQuotationTotals({
        items,
        taxMode,
        discountAmount,
        siteVisitCharges,
        siteVisitTaxable,
        advancePct: settings?.advancePct ?? 70,
        roundingMode: settings?.roundingMode ?? 'HALF_UP'
      });
    } catch {
      return null;
    }
  }, [items, taxMode, discountAmount, siteVisitCharges, siteVisitTaxable, settings]);

  const filteredQuotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return quotations.filter((item) => {
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.clientName.toLowerCase().includes(q) ||
        item.serviceTitle.toLowerCase().includes(q) ||
        (item.quoteNumber ?? '').toLowerCase().includes(q)
      );
    });
  }, [quotations, search, statusFilter]);

  const openNewBuilder = () => {
    const today = new Date().toISOString().slice(0, 10);
    const defaultSvc = 'Instrument Calibration';
    const resolved = resolveServiceDefaults(defaultSvc, settings);
    setEditingQuote(null);
    setClientId(clients[0]?.id ?? '');
    setServiceTitle(defaultSvc);
    setQuoteDate(today);
    setValidTill(addDaysIso(today, settings?.quoteValidityDays ?? 30));
    setTaxMode('INTRA_STATE');
    setSiteVisitTaxable(settings?.siteVisitTaxable ?? false);
    setDiscountAmount('0.00');
    setSiteVisitCharges('0.00');
    setPreparedByName(user?.fullName ?? '');
    setTermsSnapshot(resolved.termsText);
    setPaymentTermsSnapshot(resolved.paymentTermsText);
    setTermsCustomized(false);
    setSaveTermsForService(false);
    setExcelImportMsg(null);
    setNotes('');
    setItems([
      { description: '', hsnSac: '', qty: '1', unit: 'NOS', unitRate: '450.00', gstRate: '18' }
    ]);
    setFormError(null);
    setShowBuilder(true);
  };

  const openEditBuilder = (quote: QuotationRecord) => {
    setEditingQuote(quote);
    setClientId(quote.clientId);
    setServiceTitle(quote.serviceTitle);
    setQuoteDate(quote.quoteDate);
    setValidTill(quote.validTill);
    setTaxMode(quote.taxMode);
    setSiteVisitTaxable(quote.siteVisitTaxable);
    setDiscountAmount(quote.discountAmount);
    setSiteVisitCharges(quote.siteVisitCharges);
    setPreparedByName(quote.preparedByName ?? '');
    setTermsSnapshot(quote.termsSnapshot ?? DEFAULT_TERMS);
    setPaymentTermsSnapshot(quote.paymentTermsSnapshot ?? DEFAULT_PAYMENT_TERMS);
    setTermsCustomized(true);
    setSaveTermsForService(false);
    setExcelImportMsg(null);
    setNotes(quote.notes ?? '');
    setItems(
      quote.items.map((i) => ({
        description: i.description,
        hsnSac: i.hsnSac ?? '',
        qty: String(Number(i.qty)),
        unit: i.unit,
        unitRate: i.unitRate,
        gstRate: String(Number(i.gstRate))
      }))
    );
    setFormError(null);
    setShowBuilder(true);
  };

  const handleSaveDraft = async (e: FormEvent) => {
    e.preventDefault();
    if (!db || !user) return;
    setFormError(null);

    const client = clients.find((c) => c.id === clientId);
    if (!client) {
      setFormError('Please select an active client.');
      return;
    }
    if (!serviceTitle.trim()) {
      setFormError('Service title is required.');
      return;
    }
    const cleanItems = items.filter((i) => i.description.trim().length > 0);
    if (cleanItems.length === 0) {
      setFormError('Add at least one line item with a description.');
      return;
    }
    for (const item of cleanItems) {
      if (Number(item.qty) <= 0 || Number(item.unitRate) < 0 || Number(item.gstRate) < 0 || Number(item.gstRate) > 28) {
        setFormError('Line items must have positive quantity, non-negative rate, and GST 0–28%.');
        return;
      }
    }
    if (liveTotals && Number(discountAmount) > Number(liveTotals.subtotalAmount)) {
      setFormError('Discount cannot exceed item subtotal.');
      return;
    }

    const input = {
      clientId: client.id,
      clientName: client.name,
      serviceTitle,
      quoteDate,
      validTill,
      taxMode,
      siteVisitTaxable,
      discountAmount: discountAmount || '0.00',
      siteVisitCharges: siteVisitCharges || '0.00',
      preparedByName,
      termsSnapshot,
      paymentTermsSnapshot,
      notes,
      items: cleanItems
    };

    const saved = editingQuote
      ? await updateQuotationDraftOffline(db, editingQuote.id, input, settings)
      : await createQuotationDraftOffline(db, user.companyId, input, settings);

    if (saveTermsForService && isAdmin && !offlineMode && settings) {
      try {
        const nextServiceTerms = {
          ...(settings.serviceTerms ?? {}),
          [serviceTitle.trim()]: {
            termsText: termsSnapshot.trim(),
            paymentTermsText: paymentTermsSnapshot.trim()
          }
        };
        const updatedSettings = await persistCompanySettingsPatch({
          serviceTerms: nextServiceTerms
        });
        if (updatedSettings) {
          setActionMsg('Draft and service-wise terms saved. Syncing...');
        }
      } catch {
        // Non-fatal: draft was still saved
      }
    }

    setShowBuilder(false);
    setSelectedId(saved.id);
    setActionMsg('Draft saved locally. Syncing with server...');
    setActionErr(null);
    void coordinator?.syncNow();
  };

  const persistCompanySettingsPatch = async (
    patch: Partial<Pick<CompanySettings, 'paymentQrDataUrl' | 'signatoryImageDataUrl' | 'serviceTerms'>>
  ): Promise<CompanySettings | null> => {
    if (!settings || !isAdmin || offlineMode || !db) return null;
    const latest = await settingsApi.get().catch(() => settings);
    const updated = await settingsApi.update({
      version: latest.version,
      legalName: latest.legalName,
      tradeName: latest.tradeName ?? '',
      gstin: latest.gstin ?? '',
      stateCode: latest.stateCode ?? '',
      addressLine: latest.addressLine ?? '',
      email: latest.email ?? '',
      phone: latest.phone ?? '',
      upiId: latest.upiId ?? '',
      defaultTermsText: latest.defaultTermsText ?? '',
      defaultPaymentTermsText: latest.defaultPaymentTermsText ?? '',
      paymentQrDataUrl: patch.paymentQrDataUrl ?? latest.paymentQrDataUrl ?? '',
      signatoryImageDataUrl: patch.signatoryImageDataUrl ?? latest.signatoryImageDataUrl ?? '',
      serviceTerms: patch.serviceTerms ?? latest.serviceTerms ?? {},
      quoteValidityDays: Number(latest.quoteValidityDays),
      advancePct: Number(latest.advancePct),
      balancePct: Number(latest.balancePct),
      fyStartMonth: Number(latest.fyStartMonth),
      siteVisitTaxable: latest.siteVisitTaxable,
      roundingMode: latest.roundingMode,
      offlineSessionTtlHours: Number(latest.offlineSessionTtlHours)
    });
    await db.companySettings.put(updated);
    return updated;
  };

  const handleExcelUpload = async (file: File) => {
    setFormError(null);
    setExcelImportMsg(null);
    try {
      const result = await parseQuotationItemsFile(file);
      const hasOnlyBlankRow =
        items.length === 1 && items[0].description.trim() === '' && Number(items[0].qty) === 1;
      if (excelAppendMode && !hasOnlyBlankRow) {
        setItems((prev) => [...prev, ...result.items]);
      } else {
        setItems(result.items);
      }
      setExcelImportMsg(
        `Imported ${result.items.length} item(s) from ${file.name}${
          result.skippedRows > 0 ? ` (${result.skippedRows} blank row(s) skipped)` : ''
        }.`
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to parse Excel / CSV file.');
    }
  };

  const handleAttachSignatoryImage = async (file: File) => {
    if (!user) return;
    setActionErr(null);
    setActionMsg(null);
    try {
      const dataUrl = await fileToNormalizedPngDataUrl(file, 480);
      localStorage.setItem(`zivanta_local_sig_${user.companyId}`, dataUrl);
      setLocalSignatoryOverride(dataUrl);
      if (isAdmin && !offlineMode && settings) {
        setActionMsg(
          'Signature & Stamp attached. Syncing to Company Settings for Digital PDFs (WhatsApp / Email)...'
        );
        await persistCompanySettingsPatch({ signatoryImageDataUrl: dataUrl });
        localStorage.removeItem(`zivanta_local_sig_${user.companyId}`);
        setLocalSignatoryOverride(null);
        setActionMsg(
          'Signature & Stamp image saved for Digital PDFs (WhatsApp / Email). Physical prints keep Authorised Signatory blank.'
        );
      } else {
        setActionMsg(
          'Signature & Stamp attached on this device for Digital PDFs (WhatsApp / Email). Physical prints keep Authorised Signatory blank.'
        );
      }
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Failed to attach signature/stamp image.');
    }
  };

  const handleRemoveSignatoryImage = async () => {
    if (!user) return;
    setActionErr(null);
    setActionMsg(null);
    try {
      localStorage.removeItem(`zivanta_local_sig_${user.companyId}`);
      setLocalSignatoryOverride(null);
      if (isAdmin && !offlineMode && settings) {
        await persistCompanySettingsPatch({ signatoryImageDataUrl: '' });
      }
      setActionMsg('Authorised Signatory image cleared.');
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Could not remove signatory image.');
    }
  };

  const handleAttachQrImage = async (file: File) => {
    if (!user) return;
    setActionErr(null);
    setActionMsg(null);
    try {
      const dataUrl = await fileToNormalizedPngDataUrl(file, 420);
      localStorage.setItem(`zivanta_local_qr_${user.companyId}`, dataUrl);
      setLocalQrOverride(dataUrl);
      if (isAdmin && !offlineMode && settings) {
        setActionMsg('Payment QR attached. Syncing to Company Settings...');
        await persistCompanySettingsPatch({ paymentQrDataUrl: dataUrl });
        localStorage.removeItem(`zivanta_local_qr_${user.companyId}`);
        setLocalQrOverride(null);
        setActionMsg('Payment QR updated in Company Settings and attached to quotations.');
      } else {
        setActionMsg('Payment QR attached locally on this device.');
      }
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Failed to attach Payment QR image.');
    }
  };

  const handleSaveDetailTerms = async (quote: QuotationRecord) => {
    if (!db || quote.status !== 'DRAFT') return;
    setBusyAction(true);
    setActionErr(null);
    setActionMsg(null);
    try {
      const updatedQuote = await updateQuotationDraftOffline(
        db,
        quote.id,
        {
          clientId: quote.clientId,
          clientName: quote.clientName,
          serviceTitle: quote.serviceTitle,
          quoteDate: quote.quoteDate,
          validTill: quote.validTill,
          taxMode: quote.taxMode,
          siteVisitTaxable: quote.siteVisitTaxable,
          discountAmount: quote.discountAmount,
          siteVisitCharges: quote.siteVisitCharges,
          preparedByName: quote.preparedByName ?? undefined,
          termsSnapshot: detailTermsDraft,
          paymentTermsSnapshot: detailPaymentTermsDraft,
          notes: quote.notes ?? undefined,
          items: quote.items.map((i) => ({
            description: i.description,
            hsnSac: i.hsnSac ?? '',
            qty: String(Number(i.qty)),
            unit: i.unit,
            unitRate: i.unitRate,
            gstRate: String(Number(i.gstRate))
          }))
        },
        settings
      );

      if (saveDetailTermsToService && isAdmin && !offlineMode && settings) {
        await persistCompanySettingsPatch({
          serviceTerms: {
            ...(settings.serviceTerms ?? {}),
            [quote.serviceTitle.trim()]: {
              termsText: detailTermsDraft.trim(),
              paymentTermsText: detailPaymentTermsDraft.trim()
            }
          }
        });
      }

      setSelectedId(updatedQuote.id);
      setEditingDetailTerms(false);
      setActionMsg('Terms & Conditions and Payment Terms updated.');
      void coordinator?.syncNow();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Failed to update terms.');
    } finally {
      setBusyAction(false);
    }
  };

  const runOnlineLifecycle = async (fn: () => Promise<QuotationRecord>, okMsg: string) => {
    if (!db || offlineMode) return;
    setBusyAction(true);
    setActionErr(null);
    setActionMsg(null);
    try {
      await coordinator?.syncNow();
      const updated = await fn();
      await db.quotations.put({ ...updated, syncState: 'SYNCED' });
      setSelectedId(updated.id);
      setActionMsg(okMsg);
    } catch (err) {
      setActionErr(err instanceof ApiError ? err.message : 'Online server action failed');
    } finally {
      setBusyAction(false);
    }
  };

  const handleDownloadPdf = async (quote: QuotationRecord, includeSignatory = true) => {
    if (!user) return;
    const hasLocalOnlyMedia = Boolean(localQrOverride || (includeSignatory && localSignatoryOverride));
    if (
      quote.status !== 'DRAFT' &&
      !offlineMode &&
      quote.syncState === 'SYNCED' &&
      !hasLocalOnlyMedia
    ) {
      window.open(quotationsApi.pdfUrl(quote.id, includeSignatory), '_blank', 'noopener,noreferrer');
      return;
    }
    const blob = await generateDraftQuotationPdf({
      quotation: quote,
      client: selectedClient,
      settings,
      companyName: user.companyName,
      includeSignatory,
      paymentQrOverrideDataUrl: localQrOverride,
      signatoryOverrideDataUrl: localSignatoryOverride
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const suffix = includeSignatory ? 'Digital' : 'PrintBlank';
    a.download = `${quote.quoteNumber || `DRAFT-${quote.id.slice(0, 8)}`}-${suffix}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const buildShareText = (quote: QuotationRecord) => {
    const num = quote.quoteNumber || `DRAFT-${quote.id.slice(0, 8).toUpperCase()}`;
    return `Hello ${selectedClient?.contacts?.[0]?.name || quote.clientName},\nPlease find attached Quotation ${num} for ${quote.serviceTitle}.\nTotal Amount: INR ${quote.totalAmount} (Advance 70%: INR ${quote.advanceAmount}).\nValid Till: ${quote.validTill}.\nRegards,\n${settings?.legalName || user?.companyName || 'Zivanta CRM'}`;
  };

  const handleShareWhatsApp = async (quote: QuotationRecord) => {
    await handleDownloadPdf(quote, true);
    const rawPhone = selectedClient?.contacts?.[0]?.phone ?? '';
    const digits = rawPhone.replace(/[^\d]/g, '');
    const waPhone = digits.length === 10 ? `91${digits}` : digits;
    const msg = encodeURIComponent(buildShareText(quote));
    const url = waPhone ? `https://wa.me/${waPhone}?text=${msg}` : `https://wa.me/?text=${msg}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    setActionMsg(
      'Digital PDF (with Payment QR & Signature) downloaded — attach the downloaded PDF in the WhatsApp chat window.'
    );
  };

  const handleShareEmail = async (quote: QuotationRecord) => {
    await handleDownloadPdf(quote, true);
    const email = selectedClient?.contacts?.[0]?.email ?? '';
    const num = quote.quoteNumber || `DRAFT-${quote.id.slice(0, 8).toUpperCase()}`;
    const subject = encodeURIComponent(`Quotation ${num} — ${quote.serviceTitle}`);
    const body = encodeURIComponent(buildShareText(quote));
    window.location.href = `mailto:${encodeURIComponent(email)}?subject=${subject}&body=${body}`;
    setActionMsg(
      'Digital PDF (with Payment QR & Signature) downloaded — attach the PDF file to your email draft.'
    );
  };

  const handleConvertToWorkOrder = async (quote: QuotationRecord) => {
    if (!db || offlineMode) return;
    setBusyAction(true);
    setActionErr(null);
    setActionMsg(null);
    try {
      await coordinator?.syncNow();
      const wo = await quotationsApi.convert(quote.id, { jobType: 'SERVICE' });
      await db.workOrders.put({ ...wo, syncState: 'SYNCED' });
      await db.quotations.put({ ...quote, status: 'CONVERTED', syncState: 'SYNCED' });
      setActionMsg(`Converted to Work Order ${wo.orderNumber}.`);
      if (onConverted) {
        onConverted();
      }
    } catch (err) {
      setActionErr(err instanceof ApiError ? err.message : 'Conversion failed');
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className="space-y-4">
      <Breadcrumbs
        items={
          selectedQuote && !showBuilder
            ? [
                { label: 'Quotations', onClick: () => setSelectedId(null) },
                { label: selectedQuote.quoteNumber || 'Draft Quotation' }
              ]
            : [{ label: 'Quotations' }]
        }
      />

      {/* Quotation Builder */}
      {showBuilder && (
        <form
          onSubmit={(e) => void handleSaveDraft(e)}
          className="rounded-xl border border-brand-gold/60 bg-white p-4 sm:p-5 shadow-sm space-y-5"
          data-testid="quotation-builder-form"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-base font-semibold text-brand-navy">
              {editingQuote ? `Edit Draft (Rev ${editingQuote.revisionNo})` : 'New Quotation Draft'}
            </h2>
            <button
              type="button"
              onClick={() => setShowBuilder(false)}
              className="min-h-[38px] rounded-lg border border-slate-300 px-3 text-xs font-medium"
            >
              Cancel
            </button>
          </div>

          {formError && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {formError}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block text-xs font-medium text-slate-700">
              Client *
              <select
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                data-testid="quote-client-select"
                className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">Select client...</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Service / Job Title *
              <input
                list="zivanta-service-titles"
                value={serviceTitle}
                onChange={(e) => {
                  const val = e.target.value;
                  setServiceTitle(val);
                  if (!editingQuote && !termsCustomized) {
                    const resolved = resolveServiceDefaults(val, settings);
                    setTermsSnapshot(resolved.termsText);
                    setPaymentTermsSnapshot(resolved.paymentTermsText);
                  }
                }}
                data-testid="quote-service-input"
                className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
              <datalist id="zivanta-service-titles">
                {serviceOptions.map((svc) => (
                  <option key={svc} value={svc} />
                ))}
              </datalist>
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Tax Mode
              <select
                value={taxMode}
                onChange={(e) => setTaxMode(e.target.value as TaxMode)}
                data-testid="quote-taxmode-select"
                className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="INTRA_STATE">Intra-State (CGST + SGST)</option>
                <option value="INTER_STATE">Inter-State (IGST)</option>
                <option value="EXEMPT">Exempt / Zero GST</option>
                <option value="NON_GST">Non-GST Bill of Supply</option>
              </select>
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Quotation Date
              <input
                type="date"
                value={quoteDate}
                onChange={(e) => setQuoteDate(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Valid Till
              <input
                type="date"
                value={validTill}
                onChange={(e) => setValidTill(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Prepared By
              <input
                value={preparedByName}
                onChange={(e) => setPreparedByName(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </label>
          </div>

          {/* Line Items */}
          <div className="space-y-2 border-t border-slate-100 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-brand-navy">
                Line Items ({items.length})
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600">
                  <input
                    type="checkbox"
                    checked={excelAppendMode}
                    onChange={(e) => setExcelAppendMode(e.target.checked)}
                  />
                  Append rows
                </label>
                <button
                  type="button"
                  onClick={() => void downloadSampleItemsExcel()}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                  Sample Excel
                </button>
                <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-lg border border-brand-goldDark/50 bg-amber-50/70 px-2.5 text-xs font-semibold text-brand-navy hover:bg-amber-100/70">
                  <Upload className="h-3.5 w-3.5 text-brand-goldDark" />
                  Upload Excel / CSV
                  <input
                    type="file"
                    accept=".xlsx,.csv"
                    className="hidden"
                    data-testid="quote-excel-upload-input"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) void handleExcelUpload(f);
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setItems((prev) => [
                      ...prev,
                      { description: '', hsnSac: '', qty: '1', unit: 'NOS', unitRate: '0.00', gstRate: '18' }
                    ])
                  }
                  data-testid="quote-add-item-btn"
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-300 px-2.5 text-xs font-medium hover:bg-slate-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Item
                </button>
              </div>
            </div>

            {excelImportMsg && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                {excelImportMsg}
              </div>
            )}

            {items.map((item, idx) => (
              <div
                key={idx}
                className="grid gap-2 rounded-lg border border-slate-200 bg-brand-ivory/40 p-3 sm:grid-cols-6"
              >
                <label className="block text-[11px] font-medium text-slate-700 sm:col-span-2">
                  Description *
                  <input
                    value={item.description}
                    onChange={(e) => {
                      const val = e.target.value;
                      setItems((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, description: val } : x))
                      );
                    }}
                    placeholder="e.g. Pressure Gauge"
                    data-testid={`quote-item-desc-${idx}`}
                    className="mt-1 min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs"
                  />
                </label>

                <label className="block text-[11px] font-medium text-slate-700">
                  Qty
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    value={item.qty}
                    onChange={(e) => {
                      const val = e.target.value;
                      setItems((prev) => prev.map((x, i) => (i === idx ? { ...x, qty: val } : x)));
                    }}
                    data-testid={`quote-item-qty-${idx}`}
                    className="mt-1 min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-2 text-xs"
                  />
                </label>

                <label className="block text-[11px] font-medium text-slate-700">
                  Rate (₹)
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={item.unitRate}
                    onChange={(e) => {
                      const val = e.target.value;
                      setItems((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, unitRate: val } : x))
                      );
                    }}
                    data-testid={`quote-item-rate-${idx}`}
                    className="mt-1 min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-2 text-xs"
                  />
                </label>

                <label className="block text-[11px] font-medium text-slate-700">
                  GST %
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="28"
                    value={item.gstRate}
                    onChange={(e) => {
                      const val = e.target.value;
                      setItems((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, gstRate: val } : x))
                      );
                    }}
                    data-testid={`quote-item-gst-${idx}`}
                    className="mt-1 min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-2 text-xs"
                  />
                </label>

                <div className="flex items-end justify-between gap-2">
                  <div className="text-xs font-semibold text-brand-navy">
                    ₹ {liveTotals?.lines[idx]?.lineTotal ?? '0.00'}
                  </div>
                  {items.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="Remove item"
                      className="rounded-md p-2 text-slate-500 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Charges & Live Totals */}
          <div className="grid gap-4 border-t border-slate-100 pt-3 md:grid-cols-2">
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-medium text-slate-700">
                  Discount (₹)
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={discountAmount}
                    onChange={(e) => setDiscountAmount(e.target.value)}
                    data-testid="quote-discount-input"
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Site Visit Charges (₹)
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={siteVisitCharges}
                    onChange={(e) => setSiteVisitCharges(e.target.value)}
                    data-testid="quote-sitevisit-input"
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </label>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={siteVisitTaxable}
                  onChange={(e) => setSiteVisitTaxable(e.target.checked)}
                />
                Apply 18% GST to Site Visit Charges
              </label>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-xs font-semibold text-brand-navy">
                  Service T&amp;C &amp; Payment Terms ({serviceTitle || 'General'})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const resolved = resolveServiceDefaults(serviceTitle, settings);
                    setTermsSnapshot(resolved.termsText);
                    setPaymentTermsSnapshot(resolved.paymentTermsText);
                    setTermsCustomized(false);
                  }}
                  className="text-[11px] font-semibold text-brand-goldDark hover:underline"
                >
                  Load Service Defaults
                </button>
              </div>
              <label className="block text-xs font-medium text-slate-700">
                Terms & Conditions
                <textarea
                  rows={3}
                  value={termsSnapshot}
                  onChange={(e) => {
                    setTermsSnapshot(e.target.value);
                    setTermsCustomized(true);
                  }}
                  data-testid="quote-terms-textarea"
                  className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Payment Terms
                <textarea
                  rows={3}
                  value={paymentTermsSnapshot}
                  onChange={(e) => {
                    setPaymentTermsSnapshot(e.target.value);
                    setTermsCustomized(true);
                  }}
                  data-testid="quote-payment-terms-textarea"
                  className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs"
                />
              </label>
              {isAdmin && !offlineMode && (
                <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={saveTermsForService}
                    onChange={(e) => setSaveTermsForService(e.target.checked)}
                  />
                  Save T&amp;C &amp; Payment Terms as default template for &ldquo;{serviceTitle || 'Service'}&rdquo;
                </label>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-brand-ivory p-4 space-y-2 text-sm h-fit">
              <div className="font-semibold text-brand-navy border-b border-slate-200 pb-2">
                Authoritative Calculation Preview
              </div>
              <div className="flex justify-between text-xs">
                <span>Subtotal</span>
                <span>₹ {liveTotals?.subtotalAmount ?? '0.00'}</span>
              </div>
              {taxMode === 'INTER_STATE' ? (
                <div className="flex justify-between text-xs">
                  <span>IGST</span>
                  <span>₹ {liveTotals?.igstAmount ?? '0.00'}</span>
                </div>
              ) : (
                <>
                  <div className="flex justify-between text-xs">
                    <span>CGST</span>
                    <span>₹ {liveTotals?.cgstAmount ?? '0.00'}</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span>SGST</span>
                    <span>₹ {liveTotals?.sgstAmount ?? '0.00'}</span>
                  </div>
                </>
              )}
              <div className="flex justify-between text-xs">
                <span>Discount</span>
                <span>- ₹ {liveTotals?.discountAmount ?? '0.00'}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span>Site Visit Charges</span>
                <span>₹ {liveTotals?.siteVisitCharges ?? '0.00'}</span>
              </div>
              <div className="flex justify-between border-t border-slate-300 pt-2 text-base font-bold text-brand-navy">
                <span>Total (INR)</span>
                <span data-testid="quote-live-total">₹ {liveTotals?.totalAmount ?? '0.00'}</span>
              </div>
              <div className="pt-1 text-xs text-brand-muted">
                70% Advance: ₹ {liveTotals?.advanceAmount ?? '0.00'} · 30% Balance: ₹{' '}
                {liveTotals?.balanceAmount ?? '0.00'}
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => setShowBuilder(false)}
              className="min-h-[44px] rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="quote-save-draft-btn"
              className="min-h-[44px] rounded-lg bg-brand-navy px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800"
            >
              Save Quotation Draft
            </button>
          </div>
        </form>
      )}

      {/* Quotation Detail View */}
      {selectedQuote && !showBuilder && (
        <section
          className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-5"
          data-testid="quotation-detail-view"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-navy hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Quotations
              </button>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <h2 className="text-lg font-bold text-brand-navy">
                  {selectedQuote.quoteNumber || `Draft (${selectedQuote.serviceTitle})`}
                </h2>
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    STATUS_STYLE[selectedQuote.status]
                  }`}
                >
                  {selectedQuote.status}
                </span>
                <span className="text-xs text-brand-muted">
                  Rev {selectedQuote.revisionNo} · {selectedQuote.syncState}
                </span>
              </div>
              <p className="text-xs text-brand-muted">
                Client: <strong>{selectedQuote.clientName}</strong> · Date: {selectedQuote.quoteDate} ·
                Valid Till: {selectedQuote.validTill}
              </p>
            </div>

            <div className="no-print flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleDownloadPdf(selectedQuote, true)}
                data-testid="quote-download-pdf-btn"
                title="Downloads PDF including Payment QR and attached Signature / Stamp for WhatsApp or Email"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-brand-navy hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5 text-brand-goldDark" />
                {selectedQuote.status === 'DRAFT'
                  ? 'Digital Draft PDF'
                  : 'Digital PDF (WA / Email)'}
              </button>

              <button
                type="button"
                onClick={() => void handleDownloadPdf(selectedQuote, false)}
                data-testid="quote-print-blank-btn"
                title="Generates PDF with blank Authorised Signatory area for physical printing & stamp"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Printer className="h-3.5 w-3.5" />
                Print PDF (Blank Signatory)
              </button>

              <button
                type="button"
                onClick={() => void handleShareWhatsApp(selectedQuote)}
                data-testid="quote-share-wa-btn"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                WhatsApp
              </button>

              <button
                type="button"
                onClick={() => void handleShareEmail(selectedQuote)}
                data-testid="quote-share-email-btn"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-900 hover:bg-sky-100"
              >
                <Mail className="h-3.5 w-3.5" />
                Email
              </button>

              {canWrite && selectedQuote.status === 'DRAFT' && (
                <>
                  <button
                    type="button"
                    onClick={() => openEditBuilder(selectedQuote)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-50"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit Draft
                  </button>
                  <button
                    type="button"
                    disabled={offlineMode || busyAction}
                    onClick={() => setConfirmIssueOpen(true)}
                    data-testid="quote-issue-btn"
                    title={
                      offlineMode
                        ? 'Online connection required to issue official quotation'
                        : 'Assign official quotation number and freeze snapshot'
                    }
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-brand-navy px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    <FileCheck2 className="h-3.5 w-3.5 text-brand-gold" />
                    Issue Official Quote
                  </button>
                </>
              )}

              {canWrite && selectedQuote.status === 'SENT' && (
                <>
                  <button
                    type="button"
                    disabled={offlineMode || busyAction}
                    onClick={() =>
                      void runOnlineLifecycle(
                        () => quotationsApi.accept(selectedQuote.id),
                        'Quotation marked as ACCEPTED.'
                      )
                    }
                    data-testid="quote-accept-btn"
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Accept
                  </button>
                  <button
                    type="button"
                    disabled={offlineMode || busyAction}
                    onClick={() =>
                      void runOnlineLifecycle(
                        () => quotationsApi.reject(selectedQuote.id),
                        'Quotation marked as REJECTED.'
                      )
                    }
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-red-300 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Reject
                  </button>
                </>
              )}

              {canWrite && selectedQuote.status === 'ACCEPTED' && (
                <button
                  type="button"
                  disabled={offlineMode || busyAction}
                  onClick={() => void handleConvertToWorkOrder(selectedQuote)}
                  data-testid="quote-convert-btn"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-brand-navy px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  <FileCheck2 className="h-3.5 w-3.5 text-brand-gold" />
                  Convert to Work Order
                </button>
              )}

              {canWrite &&
                ['SENT', 'REJECTED', 'EXPIRED'].includes(selectedQuote.status) && (
                  <button
                    type="button"
                    disabled={offlineMode || busyAction}
                    onClick={() =>
                      void runOnlineLifecycle(
                        () => quotationsApi.revise(selectedQuote.id),
                        'Created new DRAFT revision.'
                      )
                    }
                    data-testid="quote-revise-btn"
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 disabled:opacity-50"
                  >
                    <CopyPlus className="h-3.5 w-3.5" />
                    Revise
                  </button>
                )}
            </div>
          </div>

          {offlineMode && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>
                Offline mode: Draft editing and Draft PDF download are available. Official issuance,
                acceptance, and revisions require an online server connection.
              </span>
            </div>
          )}

          {actionMsg && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
              {actionMsg}
            </div>
          )}
          {actionErr && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {actionErr}
            </div>
          )}

          {/* Items table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-brand-ivory text-brand-navy">
                <tr>
                  <th className="p-2.5">#</th>
                  <th className="p-2.5">Description</th>
                  <th className="p-2.5 text-right">GST</th>
                  <th className="p-2.5 text-right">Qty</th>
                  <th className="p-2.5 text-right">Rate</th>
                  <th className="p-2.5 text-right">Amount</th>
                  <th className="p-2.5 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {selectedQuote.items.map((item) => (
                  <tr key={item.id}>
                    <td className="p-2.5">{item.lineNo}</td>
                    <td className="p-2.5 font-medium text-brand-navy">{item.description}</td>
                    <td className="p-2.5 text-right">{item.gstRate}%</td>
                    <td className="p-2.5 text-right">{Number(item.qty)}</td>
                    <td className="p-2.5 text-right">₹ {item.unitRate}</td>
                    <td className="p-2.5 text-right">₹ {item.lineAmount}</td>
                    <td className="p-2.5 text-right font-semibold">₹ {item.lineTotal}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {/* Payment Split & Attached Payment QR */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-brand-gold/50 bg-white p-4 text-xs">
              <div className="space-y-1.5">
                <div className="font-semibold text-brand-navy">Payment &amp; Schedule Summary</div>
                <div>Advance (70%): ₹ {selectedQuote.advanceAmount}</div>
                <div>Balance (30%): ₹ {selectedQuote.balanceAmount}</div>
                {settings?.upiId && (
                  <div className="text-[11px] text-brand-muted">UPI ID: {settings.upiId}</div>
                )}
                {canWrite && (
                  <div className="no-print pt-1.5 flex flex-wrap items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-medium text-brand-navy hover:bg-slate-50">
                      <QrCode className="h-3.5 w-3.5 text-brand-goldDark" />
                      <span>{effectivePaymentQr ? 'Change Payment QR' : 'Attach Payment QR'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        data-testid="quote-attach-qr-input"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (f) void handleAttachQrImage(f);
                        }}
                      />
                    </label>
                  </div>
                )}
              </div>

              {effectivePaymentQr ? (
                <div className="flex flex-col items-center rounded-lg border border-slate-200 bg-brand-ivory/40 p-2">
                  <img
                    src={effectivePaymentQr}
                    alt="Payment QR Code"
                    data-testid="quote-payment-qr-img"
                    className="h-24 w-24 rounded object-contain bg-white"
                  />
                  <span className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                    Scan to Pay
                  </span>
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-slate-300 px-3 py-4 text-center text-[11px] text-brand-muted">
                  No Payment QR attached yet
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-brand-ivory p-4 text-xs space-y-1">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>₹ {selectedQuote.subtotalAmount}</span>
              </div>
              <div className="flex justify-between">
                <span>CGST / SGST / IGST</span>
                <span>
                  ₹ {selectedQuote.cgstAmount} / ₹ {selectedQuote.sgstAmount} / ₹{' '}
                  {selectedQuote.igstAmount}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Discount</span>
                <span>- ₹ {selectedQuote.discountAmount}</span>
              </div>
              <div className="flex justify-between">
                <span>Site Visit Charges</span>
                <span>₹ {selectedQuote.siteVisitCharges}</span>
              </div>
              <div className="flex justify-between border-t border-slate-300 pt-1.5 text-sm font-bold text-brand-navy">
                <span>Total (INR)</span>
                <span>₹ {selectedQuote.totalAmount}</span>
              </div>
            </div>
          </div>

          {/* Authorised Signatory (Digital Image vs Blank Print) & Editable Terms */}
          <div className="grid gap-4 lg:grid-cols-3">
            {/* Authorised Signatory Panel */}
            <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-brand-navy">
                    Authorised Signatory
                  </span>
                  {canWrite && (
                    <div className="no-print flex items-center gap-1.5">
                      <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-medium text-brand-navy hover:bg-slate-50">
                        <ImagePlus className="h-3.5 w-3.5 text-brand-goldDark" />
                        <span>{effectiveSignatoryImage ? 'Change Image' : 'Attach Image'}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          data-testid="quote-attach-signatory-input"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) void handleAttachSignatoryImage(f);
                          }}
                        />
                      </label>
                      {effectiveSignatoryImage && (
                        <button
                          type="button"
                          onClick={() => void handleRemoveSignatoryImage()}
                          className="rounded-lg border border-red-200 p-1.5 text-red-700 hover:bg-red-50"
                          title="Remove attached signature/stamp"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
                <p className="no-print text-[11px] text-brand-muted">
                  Attach Signature / Stamp for direct WhatsApp or Email sharing. Physical printouts
                  keep this signatory box blank.
                </p>
              </div>

              <div className="mt-4 flex flex-col items-end justify-end rounded-lg border border-dashed border-slate-200 bg-brand-ivory/25 p-3">
                <div className="flex h-16 w-full items-center justify-end">
                  {effectiveSignatoryImage ? (
                    <img
                      src={effectiveSignatoryImage}
                      alt="Authorised Signatory Signature and Stamp"
                      data-testid="quote-signatory-img"
                      className="print:hidden max-h-14 max-w-[160px] object-contain"
                    />
                  ) : (
                    <span className="no-print text-[11px] text-slate-400">
                      Blank signing area
                    </span>
                  )}
                </div>
                <div className="mt-1 border-t border-slate-400 pt-1 text-right text-xs font-bold text-brand-navy">
                  Authorised Signatory
                </div>
              </div>
            </div>

            {/* Terms & Conditions + Payment Terms */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 lg:col-span-2 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-brand-navy">
                    Terms &amp; Payment Terms — {selectedQuote.serviceTitle}
                  </h3>
                </div>
                {canWrite && selectedQuote.status === 'DRAFT' && !editingDetailTerms && (
                  <button
                    type="button"
                    data-testid="quote-edit-terms-btn"
                    onClick={() => {
                      setDetailTermsDraft(selectedQuote.termsSnapshot ?? DEFAULT_TERMS);
                      setDetailPaymentTermsDraft(
                        selectedQuote.paymentTermsSnapshot ?? DEFAULT_PAYMENT_TERMS
                      );
                      setSaveDetailTermsToService(false);
                      setEditingDetailTerms(true);
                    }}
                    className="no-print inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-brand-navy hover:bg-slate-50"
                  >
                    <Edit3 className="h-3 w-3 text-brand-goldDark" />
                    Edit T&amp;C &amp; Payment Terms
                  </button>
                )}
                {canWrite &&
                  ['SENT', 'REJECTED', 'EXPIRED'].includes(selectedQuote.status) && (
                    <button
                      type="button"
                      disabled={offlineMode || busyAction}
                      onClick={() =>
                        void runOnlineLifecycle(
                          () => quotationsApi.revise(selectedQuote.id),
                          'Created editable Draft revision so you can update Terms & Payment Terms.'
                        )
                      }
                      className="no-print inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-medium text-brand-navy hover:bg-slate-50 disabled:opacity-50"
                    >
                      <CopyPlus className="h-3 w-3" />
                      Revise to Edit Terms
                    </button>
                  )}
              </div>

              {editingDetailTerms ? (
                <div className="no-print space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-[11px] font-medium text-slate-700">
                      Terms &amp; Conditions
                      <textarea
                        rows={5}
                        value={detailTermsDraft}
                        onChange={(e) => setDetailTermsDraft(e.target.value)}
                        data-testid="quote-detail-terms-textarea"
                        className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs"
                      />
                    </label>
                    <label className="block text-[11px] font-medium text-slate-700">
                      Payment Terms
                      <textarea
                        rows={5}
                        value={detailPaymentTermsDraft}
                        onChange={(e) => setDetailPaymentTermsDraft(e.target.value)}
                        data-testid="quote-detail-payment-terms-textarea"
                        className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs"
                      />
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {isAdmin && !offlineMode ? (
                      <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                        <input
                          type="checkbox"
                          checked={saveDetailTermsToService}
                          onChange={(e) => setSaveDetailTermsToService(e.target.checked)}
                        />
                        Also save as default template for &ldquo;{selectedQuote.serviceTitle}&rdquo;
                      </label>
                    ) : (
                      <span />
                    )}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingDetailTerms(false)}
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={busyAction}
                        data-testid="quote-save-terms-btn"
                        onClick={() => void handleSaveDetailTerms(selectedQuote)}
                        className="rounded-lg bg-brand-navy px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                      >
                        Save Terms
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 text-xs">
                  <div>
                    <div className="font-semibold text-brand-goldDark">Terms &amp; Conditions</div>
                    <p className="mt-1 whitespace-pre-line text-[11px] leading-relaxed text-slate-600">
                      {selectedQuote.termsSnapshot || '—'}
                    </p>
                  </div>
                  <div>
                    <div className="font-semibold text-brand-goldDark">Payment Terms</div>
                    <p className="mt-1 whitespace-pre-line text-[11px] leading-relaxed text-slate-600">
                      {selectedQuote.paymentTermsSnapshot || '—'}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Quotation List */}
      {!selectedQuote && !showBuilder && (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by quote #, client, or service title..."
                aria-label="Search quotations"
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm"
              />
            </div>
            <div className="flex items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | QuotationStatus)}
                aria-label="Filter quotation status"
                className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="ALL">All Statuses</option>
                <option value="DRAFT">Draft</option>
                <option value="SENT">Sent</option>
                <option value="ACCEPTED">Accepted</option>
                <option value="REJECTED">Rejected</option>
                <option value="SUPERSEDED">Superseded</option>
              </select>
              {canWrite && (
                <button
                  type="button"
                  onClick={openNewBuilder}
                  data-testid="new-quotation-btn"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-brand-navy px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
                >
                  <Plus className="h-4 w-4 text-brand-gold" />
                  New Quotation
                </button>
              )}
            </div>
          </div>

          {filteredQuotes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <p className="text-sm font-medium text-brand-navy">No quotations yet</p>
              <p className="mt-1 text-xs text-brand-muted">
                Create a quotation draft for any active client. Drafts work offline and issue online.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredQuotes.map((q) => (
                <article
                  key={q.id}
                  data-testid={`quote-card-${q.id}`}
                  onClick={() => setSelectedId(q.id)}
                  className="cursor-pointer rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-brand-gold"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-brand-navy">
                          {q.quoteNumber || `Draft — ${q.serviceTitle}`}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                            STATUS_STYLE[q.status]
                          }`}
                        >
                          {q.status}
                        </span>
                        <span className="text-[11px] text-brand-muted">{q.syncState}</span>
                      </div>
                      <div className="mt-1 text-xs text-brand-muted">
                        {q.clientName} · {q.serviceTitle} · {q.quoteDate}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-bold text-brand-navy">₹ {q.totalAmount}</div>
                      <div className="text-[11px] text-brand-muted">{q.items.length} item(s)</div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={confirmIssueOpen}
        title="Issue Official Quotation?"
        description="Issuing assigns the next official FY quotation number and locks an immutable snapshot for PDF generation. Subsequent edits require creating a revision."
        confirmLabel="Issue Official Quote"
        onCancel={() => setConfirmIssueOpen(false)}
        onConfirm={() => {
          setConfirmIssueOpen(false);
          if (selectedQuote) {
            void runOnlineLifecycle(
              () => quotationsApi.issue(selectedQuote.id),
              'Quotation officially issued with locked snapshot.'
            );
          }
        }}
      />
    </div>
  );
}
