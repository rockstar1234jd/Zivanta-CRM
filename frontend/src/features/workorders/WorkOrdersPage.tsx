import { useEffect, useState } from 'react';
import { CheckSquare, ClipboardList, Download, Paperclip, Plus, Receipt, Upload } from 'lucide-react';
import { attachmentsApi, workOrdersApi } from '../../lib/api';
import { useAuth } from '../../app/AuthContext';
import type { NavTab } from '../../layouts/AppShell';
import {
  createCompletionOffline,
  createInvoiceDraftOffline,
  updateWorkOrderOffline,
  uploadOrQueueAttachment
} from '../../offline/operationsRepo';
import type {
  AttachmentRecord,
  ChecklistItem,
  CompletionRecord,
  QueuedAttachmentRecord,
  WorkOrderRecord,
  WorkOrderStatus
} from '../../types/models';

interface WorkOrdersPageProps {
  onNavigate: (tab: NavTab) => void;
}

const DEFAULT_CHECKLIST: ChecklistItem[] = [
  { label: 'Calibrated / serviced as per agreed scope', done: true },
  { label: 'Reference standards & master instruments verified', done: true },
  { label: 'Customer sign-off / test readings recorded', done: true }
];

export function WorkOrdersPage({ onNavigate }: WorkOrdersPageProps) {
  const { user, db, coordinator, offlineMode } = useAuth();
  const [orders, setOrders] = useState<WorkOrderRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [completions, setCompletions] = useState<CompletionRecord[]>([]);
  const [attachments, setAttachments] = useState<AttachmentRecord[]>([]);
  const [queuedAtts, setQueuedAtts] = useState<QueuedAttachmentRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<'ALL' | WorkOrderStatus>('ALL');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // PO modal state
  const [showPoForm, setShowPoForm] = useState(false);
  const [poNumber, setPoNumber] = useState('');
  const [poDate, setPoDate] = useState(new Date().toISOString().slice(0, 10));
  const [poAmount, setPoAmount] = useState('');
  const [poNotes, setPoNotes] = useState('');
  const [poAttachmentId, setPoAttachmentId] = useState<string | null>(null);

  // Completion form state
  const [showCompForm, setShowCompForm] = useState(false);
  const [compDate, setCompDate] = useState(new Date().toISOString().slice(0, 10));
  const [compChecklist, setCompChecklist] = useState<ChecklistItem[]>(DEFAULT_CHECKLIST);
  const [compNotes, setCompNotes] = useState('');
  const [compQtys, setCompQtys] = useState<Record<string, string>>({});

  const loadOrders = async () => {
    if (!db) return;
    const rows = await db.workOrders.orderBy('updatedAt').reverse().toArray();
    setOrders(rows);
    if (!selectedId && rows.length > 0) {
      setSelectedId(rows[0].id);
    }
  };

  useEffect(() => {
    void loadOrders();
    if (!coordinator) return;
    let prevSyncedAt: string | null = null;
    return coordinator.subscribe((syncState) => {
      if (syncState.phase === 'IDLE' && syncState.lastSyncedAt && syncState.lastSyncedAt !== prevSyncedAt) {
        prevSyncedAt = syncState.lastSyncedAt;
        void loadOrders();
      }
    });
  }, [coordinator]);

  const selected = orders.find((o) => o.id === selectedId) ?? null;

  const loadDetails = async (wo: WorkOrderRecord) => {
    if (!db) return;
    const localComp = await db.completions.where('workOrderId').equals(wo.id).toArray();
    setCompletions(localComp);
    const qAtt = await db.attachmentsQueue.where('entityId').equals(wo.id).toArray();
    setQueuedAtts(qAtt);
    if (!offlineMode && navigator.onLine) {
      try {
        const [freshWo, compList, attList] = await Promise.all([
          workOrdersApi.get(wo.id),
          workOrdersApi.listCompletions(wo.id),
          attachmentsApi.list('WORK_ORDER', wo.id)
        ]);
        await db.workOrders.put({ ...freshWo, syncState: 'SYNCED' });
        for (const c of compList) {
          await db.completions.put({ ...c, syncState: 'SYNCED' });
        }
        setCompletions(compList);
        setAttachments(attList);
      } catch {
        setAttachments([]);
      }
    }
  };

  useEffect(() => {
    if (selected) {
      void loadDetails(selected);
      const initial: Record<string, string> = {};
      for (const it of selected.items) {
        const rem = Math.max(0, Number(it.orderedQty) - Number(it.completedQty));
        initial[it.id] = rem > 0 ? rem.toFixed(3) : '0.000';
      }
      setCompQtys(initial);
    }
  }, [selected?.id, offlineMode]);

  const handleFileUpload = async (file: File | undefined) => {
    if (!file || !selected || !db) return;
    setError(null);
    setMessage(null);
    try {
      const res = await uploadOrQueueAttachment(db, 'WORK_ORDER', selected.id, file, !offlineMode);
      if (res.mode === 'UPLOADED') {
        setPoAttachmentId(res.id);
        setMessage(`Uploaded ${file.name} securely.`);
        await loadDetails(selected);
      } else {
        setMessage(`Offline: ${file.name} queued for upload when connectivity returns.`);
        await loadDetails(selected);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process attachment');
    }
  };

  const handleSavePo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setError(null);
    setMessage(null);
    if (offlineMode || !navigator.onLine) {
      setError('Customer PO linking requires online connectivity to attach server records.');
      return;
    }
    try {
      await workOrdersApi.addPurchaseOrder(selected.id, {
        poNumber,
        poDate: poDate || null,
        poAmount: poAmount || null,
        attachmentId: poAttachmentId,
        notes: poNotes || null
      });
      setPoNumber('');
      setPoAmount('');
      setPoNotes('');
      setPoAttachmentId(null);
      setShowPoForm(false);
      setMessage('Customer PO recorded on work order.');
      await loadDetails(selected);
      await loadOrders();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record PO');
    }
  };

  const handleRecordCompletion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !user || !db) return;
    setError(null);
    setMessage(null);

    const items = Object.entries(compQtys)
      .filter(([, q]) => Number(q) > 0)
      .map(([workOrderItemId, qtyCompleted]) => ({ workOrderItemId, qtyCompleted }));
    if (items.length === 0) {
      setError('Enter at least one positive completed quantity.');
      return;
    }
    const allChecklistDone = compChecklist.every((c) => c.done);

    try {
      await createCompletionOffline(db, user.companyId, selected, {
        completionDate: compDate,
        checklist: compChecklist,
        checklistPassed: allChecklistDone,
        notes: compNotes || null,
        items
      });
      setShowCompForm(false);
      setCompNotes('');
      setMessage(
        allChecklistDone
          ? 'Completion & verified checklist recorded.'
          : 'Partial completion recorded (checklist incomplete).'
      );
      await loadOrders();
      void coordinator?.syncNow();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save completion');
    }
  };

  const handleStatusChange = async (status: WorkOrderStatus) => {
    if (!selected || !db) return;
    setError(null);
    await updateWorkOrderOffline(db, selected, { status });
    setMessage(`Work order queued status change -> ${status}`);
    await loadOrders();
    void coordinator?.syncNow();
  };

  const handleCreateInvoiceDraft = async () => {
    if (!selected || !user || !db) return;
    setError(null);
    setMessage(null);
    const existingInv = await db.invoices
      .where('workOrderId')
      .equals(selected.id)
      .filter((i) => i.status !== 'VOID')
      .first();
    if (existingInv) {
      onNavigate('billing');
      return;
    }
    const settings = await db.companySettings.get(user.companyId);
    const today = new Date().toISOString().slice(0, 10);
    const due = new Date(Date.now() + 15 * 86400_000).toISOString().slice(0, 10);
    const snap = selected.quotationSnapshot ?? {};
    const taxMode = (snap.taxMode as 'INTRA_STATE' | 'INTER_STATE' | 'EXEMPT' | 'NON_GST' | undefined) ?? 'INTRA_STATE';
    await createInvoiceDraftOffline(
      db,
      user.companyId,
      selected,
      {
        invoiceDate: today,
        dueDate: due,
        taxMode,
        siteVisitTaxable: Boolean(snap.siteVisitTaxable),
        discountAmount: String(snap.discountAmount ?? '0.00'),
        siteVisitCharges: String(snap.siteVisitCharges ?? '0.00'),
        notes: `Against ${selected.orderNumber}`,
        items: selected.items.map((it) => ({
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
    void coordinator?.syncNow();
    onNavigate('billing');
  };

  const filtered = orders.filter((o) => statusFilter === 'ALL' || o.status === statusFilter);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-brand-navy">
            <ClipboardList className="h-5 w-5 text-brand-gold" />
            Work Orders &amp; Completion
          </h2>
          <p className="text-xs text-brand-muted">
            Convert accepted quotations into Work Orders, record Customer POs, capture completions, and draft invoices.
          </p>
        </div>
        <select
          aria-label="Filter work orders"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'ALL' | WorkOrderStatus)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-brand-navy"
        >
          <option value="ALL">All Work Orders ({orders.length})</option>
          {(['OPEN', 'SCHEDULED', 'IN_PROGRESS', 'PARTIALLY_COMPLETED', 'COMPLETED', 'CANCELLED'] as WorkOrderStatus[]).map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
      </div>

      {message && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{message}</div>}
      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="space-y-2 lg:col-span-4">
          {filtered.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-brand-muted">
              No work orders found. Accept a quotation on Quotations and convert it to a Work Order.
            </div>
          ) : (
            filtered.map((wo) => (
              <button
                key={wo.id}
                type="button"
                onClick={() => setSelectedId(wo.id)}
                className={`w-full rounded-xl border p-3 text-left transition ${
                  selected?.id === wo.id
                    ? 'border-brand-gold bg-white shadow-sm ring-1 ring-brand-gold/40'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-brand-gold">{wo.orderNumber}</span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-brand-navy">
                    {wo.status}
                  </span>
                </div>
                <div className="mt-1 text-sm font-semibold text-brand-navy">{wo.title}</div>
                <div className="text-xs text-brand-muted">{wo.clientName}</div>
              </button>
            ))
          )}
        </div>

        <div className="lg:col-span-8">
          {!selected ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-brand-muted">
              Select a work order to inspect items, PO attachments, and completion records.
            </div>
          ) : (
            <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <div className="text-xs font-bold text-brand-gold">
                    {selected.orderNumber} · {selected.jobType}
                  </div>
                  <h3 className="text-base font-semibold text-brand-navy">{selected.title}</h3>
                  <div className="text-xs text-brand-muted">Client: {selected.clientName}</div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {selected.status === 'OPEN' && (
                    <button
                      type="button"
                      onClick={() => void handleStatusChange('IN_PROGRESS')}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-brand-navy hover:bg-slate-50"
                    >
                      Start Work
                    </button>
                  )}
                  {selected.status !== 'COMPLETED' && selected.status !== 'CANCELLED' && (
                    <button
                      type="button"
                      onClick={() => setShowCompForm((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-lg bg-brand-navy px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                    >
                      <CheckSquare className="h-3.5 w-3.5" />
                      Record Completion
                    </button>
                  )}
                  {selected.status !== 'CANCELLED' && (
                    <button
                      type="button"
                      onClick={() => void handleCreateInvoiceDraft()}
                      className="inline-flex items-center gap-1 rounded-lg bg-brand-gold px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
                    >
                      <Receipt className="h-3.5 w-3.5" />
                      Prepare Invoice Draft
                    </button>
                  )}
                </div>
              </div>

              {/* Line Items Progress */}
              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-brand-muted">
                  Scope &amp; Quantity Progress
                </h4>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-brand-ivory text-brand-navy">
                      <tr>
                        <th className="p-2">Item</th>
                        <th className="p-2 text-right">Ordered</th>
                        <th className="p-2 text-right">Completed</th>
                        <th className="p-2 text-right">Rate (₹)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selected.items.map((it) => (
                        <tr key={it.id} className="border-t border-slate-100">
                          <td className="p-2 font-medium text-brand-navy">{it.description}</td>
                          <td className="p-2 text-right">{it.orderedQty} {it.unit}</td>
                          <td className="p-2 text-right font-semibold text-teal-700">{it.completedQty} {it.unit}</td>
                          <td className="p-2 text-right">₹ {it.unitRate}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Completion Checklist Form */}
              {showCompForm && (
                <form onSubmit={(e) => void handleRecordCompletion(e)} className="space-y-3 rounded-lg border border-teal-200 bg-teal-50/40 p-3">
                  <div className="text-xs font-semibold text-brand-navy">Completion Verification &amp; Quantities</div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <label className="text-xs">
                      <span className="block text-brand-muted">Completion Date</span>
                      <input
                        type="date"
                        value={compDate}
                        onChange={(e) => setCompDate(e.target.value)}
                        className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        required
                      />
                    </label>
                    <label className="text-xs">
                      <span className="block text-brand-muted">Field / Calibration Notes</span>
                      <input
                        type="text"
                        value={compNotes}
                        onChange={(e) => setCompNotes(e.target.value)}
                        placeholder="Certificate ref or partial note"
                        className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </label>
                  </div>
                  <div className="space-y-1">
                    {selected.items.map((it) => (
                      <div key={it.id} className="flex items-center justify-between gap-2 text-xs">
                        <span>{it.description} (rem: {Math.max(0, Number(it.orderedQty) - Number(it.completedQty)).toFixed(3)})</span>
                        <input
                          type="number"
                          step="0.001"
                          min="0"
                          max={Math.max(0, Number(it.orderedQty) - Number(it.completedQty))}
                          value={compQtys[it.id] ?? '0'}
                          onChange={(e) => setCompQtys({ ...compQtys, [it.id]: e.target.value })}
                          className="w-28 rounded border border-slate-300 bg-white px-2 py-1 text-right text-xs"
                        />
                      </div>
                    ))}
                  </div>
                  <div className="space-y-1 border-t border-teal-200/70 pt-2">
                    {compChecklist.map((chk, idx) => (
                      <label key={chk.label} className="flex items-center gap-2 text-xs text-brand-navy">
                        <input
                          type="checkbox"
                          checked={chk.done}
                          onChange={(e) => {
                            const next = [...compChecklist];
                            next[idx] = { ...chk, done: e.target.checked };
                            setCompChecklist(next);
                          }}
                        />
                        {chk.label}
                      </label>
                    ))}
                  </div>
                  <button
                    type="submit"
                    className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                  >
                    Save Completion Record
                  </button>
                </form>
              )}

              {/* Customer PO & Attachments */}
              <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-3 md:grid-cols-2">
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-brand-muted">
                      Customer Purchase Orders ({selected.purchaseOrders.length})
                    </h4>
                    <button
                      type="button"
                      onClick={() => setShowPoForm((v) => !v)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-brand-navy hover:underline"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add PO
                    </button>
                  </div>
                  {showPoForm && (
                    <form onSubmit={(e) => void handleSavePo(e)} className="mb-2 space-y-2 rounded-lg border border-slate-200 bg-brand-ivory p-2.5">
                      <input
                        type="text"
                        required
                        placeholder="Customer PO Number"
                        value={poNumber}
                        onChange={(e) => setPoNumber(e.target.value)}
                        className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="date"
                          value={poDate}
                          onChange={(e) => setPoDate(e.target.value)}
                          className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <input
                          type="number"
                          step="0.01"
                          placeholder="PO Amount ₹"
                          value={poAmount}
                          onChange={(e) => setPoAmount(e.target.value)}
                          className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      <button
                        type="submit"
                        className="rounded bg-brand-navy px-3 py-1 text-xs font-medium text-white"
                      >
                        Save Customer PO
                      </button>
                    </form>
                  )}
                  <div className="space-y-1.5">
                    {selected.purchaseOrders.map((po) => (
                      <div key={po.id} className="rounded border border-slate-200 px-2.5 py-2 text-xs">
                        <div className="font-semibold text-brand-navy">{po.poNumber}</div>
                        <div className="text-brand-muted">
                          {po.poDate ?? '—'} · {po.poAmount ? `₹ ${po.poAmount}` : 'No amount'}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <h4 className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-brand-muted">
                      <Paperclip className="h-3.5 w-3.5" />
                      Private Attachments ({attachments.length + queuedAtts.length})
                    </h4>
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-brand-navy hover:bg-slate-50">
                      <Upload className="h-3.5 w-3.5" />
                      Attach PDF/Photo
                      <input
                        type="file"
                        accept=".pdf,image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          void handleFileUpload(e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                  <div className="space-y-1.5">
                    {queuedAtts.map((qa) => (
                      <div key={qa.id} className="flex items-center justify-between rounded border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs">
                        <span className="truncate">{qa.fileName}</span>
                        <span className="font-semibold text-amber-800">QUEUED ({qa.state})</span>
                      </div>
                    ))}
                    {attachments.map((att) => (
                      <div key={att.id} className="flex items-center justify-between rounded border border-slate-200 px-2.5 py-1.5 text-xs">
                        <span className="truncate">{att.originalFilename}</span>
                        <a
                          href={attachmentsApi.downloadUrl(att.id)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-brand-navy hover:underline"
                        >
                          <Download className="h-3 w-3" /> Download
                        </a>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {completions.length > 0 && (
                <div className="border-t border-slate-100 pt-3">
                  <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-brand-muted">
                    Completion History ({completions.length})
                  </h4>
                  <div className="space-y-1">
                    {completions.map((c) => (
                      <div key={c.id} className="flex items-center justify-between rounded border border-slate-200 px-2.5 py-1.5 text-xs">
                        <span>
                          {c.completionDate} · {c.checklistPassed ? 'Checklist Passed' : 'Checklist Incomplete'}
                          {c.notes ? ` · ${c.notes}` : ''}
                        </span>
                        <span className="text-[11px] text-brand-muted">{c.items.length} item(s)</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
