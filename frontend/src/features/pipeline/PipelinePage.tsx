import { useEffect, useState } from 'react';
import { ArrowRight, Columns3, RefreshCw, Search } from 'lucide-react';
import { pipelineApi } from '../../lib/api';
import { useAuth } from '../../app/AuthContext';
import type { NavTab } from '../../layouts/AppShell';
import type { PipelineCard, PipelineStage } from '../../types/models';

const STAGES: { key: PipelineStage; short: string; label: string; color: string; pill: string }[] = [
  { key: 'NEW_LEAD', short: '1. Lead', label: '1. New Lead / Add Client', color: 'border-slate-300 bg-slate-50/80', pill: 'border-slate-300 bg-white text-brand-navy' },
  { key: 'CONTACTED', short: '2. Contacted', label: '2. Contacted (Call/WA/Mail)', color: 'border-sky-300 bg-sky-50/70', pill: 'border-sky-200 bg-sky-50 text-sky-900' },
  { key: 'MEETING_SCHEDULED', short: '3. Meeting', label: '3. Meeting / Discussion', color: 'border-cyan-300 bg-cyan-50/70', pill: 'border-cyan-200 bg-cyan-50 text-cyan-900' },
  { key: 'QUOTATION_SENT', short: '4. Proposal', label: '4. Proposal / Quote Sent', color: 'border-blue-300 bg-blue-50/70', pill: 'border-blue-200 bg-blue-50 text-blue-900' },
  { key: 'NEGOTIATION', short: '5. Follow-up', label: '5. Follow-up / Negotiation', color: 'border-violet-300 bg-violet-50/70', pill: 'border-violet-200 bg-violet-50 text-violet-900' },
  { key: 'ORDER_STATUS', short: '6. Order Status', label: '6. Order Status (Won/Lost)', color: 'border-amber-300 bg-amber-50/70', pill: 'border-amber-200 bg-amber-50 text-amber-900' },
  { key: 'PO_AWAITED', short: '7. PO Awaited', label: '7. PO / Confirmation Awaited', color: 'border-orange-300 bg-orange-50/70', pill: 'border-orange-200 bg-orange-50 text-orange-900' },
  { key: 'SCHEDULED', short: '8. Schedule', label: '8. Work / Delivery Schedule', color: 'border-indigo-300 bg-indigo-50/70', pill: 'border-indigo-200 bg-indigo-50 text-indigo-900' },
  { key: 'COMPLETED', short: '9. Completion', label: '9. Work Completion', color: 'border-teal-300 bg-teal-50/70', pill: 'border-teal-200 bg-teal-50 text-teal-900' },
  { key: 'BILLING', short: '10. Billing', label: '10. Billing (GST / Non-GST)', color: 'border-lime-300 bg-lime-50/70', pill: 'border-lime-300 bg-lime-50 text-lime-900' },
  { key: 'PAYMENT_STATUS', short: '11. Payment', label: '11. Payment Status', color: 'border-emerald-300 bg-emerald-50/70', pill: 'border-emerald-200 bg-emerald-50 text-emerald-900' }
];

interface PipelinePageProps {
  onNavigate: (tab: NavTab) => void;
}

export function PipelinePage({ onNavigate }: PipelinePageProps) {
  const { db, offlineMode } = useAuth();
  const [cards, setCards] = useState<PipelineCard[]>([]);
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<'ALL' | PipelineStage>('ALL');
  const [loading, setLoading] = useState(false);
  const [sourceNote, setSourceNote] = useState<string | null>(null);

  const loadFromOfflineDb = async () => {
    if (!db) return;
    const built: PipelineCard[] = [];
    const [leads, quotes, orders, invoices] = await Promise.all([
      db.leads.toArray(),
      db.quotations.toArray(),
      db.workOrders.toArray(),
      db.invoices.toArray()
    ]);

    for (const l of leads) {
      if (l.workOrderId || l.quotationId) continue;
      const stageMap: Record<string, PipelineStage> = {
        NEW_LEAD: 'NEW_LEAD',
        CONTACTED: 'CONTACTED',
        MEETING_SCHEDULED: 'MEETING_SCHEDULED',
        QUOTATION_SENT: 'QUOTATION_SENT',
        NEGOTIATION: 'NEGOTIATION',
        CLOSED_WON: 'ORDER_STATUS',
        CLOSED_LOST: 'ORDER_STATUS',
        PO_AWAITED: 'PO_AWAITED'
      };
      built.push({
        stage: stageMap[l.stage] ?? 'NEW_LEAD',
        entityType: 'LEAD',
        entityId: l.id,
        referenceNumber: l.leadNumber,
        title: l.title,
        clientId: l.clientId ?? l.id,
        clientName: l.companyName || l.contactName,
        status: l.stage,
        nextAction: 'Open Lead',
        amountInr: l.estimatedValueInr ?? null,
        relevantDate: l.nextFollowUpAt ? l.nextFollowUpAt.slice(0, 10) : null
      });
    }

    const invByWo = new Map(
      invoices.filter((i) => i.status !== 'VOID').map((i) => [i.workOrderId, i])
    );

    for (const q of quotes) {
      if (!['DRAFT', 'SENT', 'ACCEPTED', 'REJECTED'].includes(q.status)) continue;
      built.push({
        stage:
          q.status === 'ACCEPTED'
            ? 'PO_AWAITED'
            : q.status === 'REJECTED'
              ? 'ORDER_STATUS'
              : 'QUOTATION_SENT',
        entityType: 'QUOTATION',
        entityId: q.id,
        referenceNumber: q.quoteNumber ?? 'DRAFT',
        title: q.serviceTitle,
        clientId: q.clientId,
        clientName: q.clientName,
        status: q.status,
        nextAction:
          q.status === 'DRAFT'
            ? 'Issue Quote'
            : q.status === 'SENT'
              ? 'Follow Up / Accept'
              : q.status === 'ACCEPTED'
                ? 'Convert to Order'
                : 'Revise Quote',
        amountInr: q.totalAmount,
        relevantDate: q.validTill
      });
    }

    for (const wo of orders) {
      if (wo.status === 'CANCELLED') continue;
      const inv = invByWo.get(wo.id);
      if (inv && inv.status === 'ISSUED') {
        built.push({
          stage: 'PAYMENT_STATUS',
          entityType: 'INVOICE',
          entityId: inv.id,
          referenceNumber: inv.invoiceNumber ?? 'INV',
          title: wo.title,
          clientId: wo.clientId,
          clientName: inv.clientName,
          status: inv.derivedPaymentStatus,
          nextAction: inv.derivedPaymentStatus === 'PAID' ? 'Settled' : 'Record Payment',
          amountInr: inv.totalAmount,
          relevantDate: inv.dueDate
        });
        continue;
      }
      if (inv && inv.status === 'DRAFT') {
        built.push({
          stage: 'BILLING',
          entityType: 'INVOICE',
          entityId: inv.id,
          referenceNumber: `DRAFT INV (${wo.orderNumber})`,
          title: wo.title,
          clientId: wo.clientId,
          clientName: inv.clientName,
          status: inv.taxMode,
          nextAction: 'Finalize Invoice',
          amountInr: inv.totalAmount,
          relevantDate: inv.dueDate
        });
        continue;
      }
      built.push({
        stage:
          wo.status === 'OPEN'
            ? wo.purchaseOrders.length > 0
              ? 'ORDER_STATUS'
              : 'PO_AWAITED'
            : wo.status === 'SCHEDULED' || wo.status === 'IN_PROGRESS'
              ? 'SCHEDULED'
              : 'COMPLETED',
        entityType: 'WORK_ORDER',
        entityId: wo.id,
        referenceNumber: wo.orderNumber,
        title: wo.title,
        clientId: wo.clientId,
        clientName: wo.clientName,
        status: wo.status,
        nextAction:
          wo.status === 'OPEN'
            ? 'Schedule Work'
            : wo.status === 'COMPLETED'
              ? 'Prepare Invoice'
              : 'Record Completion',
        amountInr: (wo.quotationSnapshot?.totalAmount as string | undefined) ?? null,
        relevantDate: wo.dueDate ?? null
      });
    }
    setCards(built);
    setSourceNote('Showing cached offline 11-stage pipeline from local IndexedDB.');
  };

  const refresh = async () => {
    setLoading(true);
    try {
      if (!offlineMode && navigator.onLine) {
        const list = await pipelineApi.list();
        setCards(list);
        setSourceNote(null);
      } else {
        await loadFromOfflineDb();
      }
    } catch {
      await loadFromOfflineDb();
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, [offlineMode]);

  const handleAction = (card: PipelineCard) => {
    if (card.entityType === 'LEAD') {
      onNavigate('leads');
    } else if (card.entityType === 'QUOTATION') {
      onNavigate('quotations');
    } else if (
      card.entityType === 'INVOICE' ||
      card.nextAction === 'Finalize Invoice' ||
      card.nextAction === 'Prepare Invoice'
    ) {
      onNavigate('billing');
    } else if (card.nextAction.includes('Schedule')) {
      onNavigate('schedule');
    } else {
      onNavigate('workorders');
    }
  };

  const q = search.trim().toLowerCase();
  const filtered = cards.filter((c) => {
    if (stageFilter !== 'ALL' && c.stage !== stageFilter) return false;
    if (!q) return true;
    return (
      c.referenceNumber.toLowerCase().includes(q) ||
      c.title.toLowerCase().includes(q) ||
      c.clientName.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-brand-navy">
            <Columns3 className="h-5 w-5 text-brand-goldDark" />
            11-Stage Sales &amp; Delivery Pipeline
          </h2>
          <p className="text-xs text-brand-muted">
            End-to-end lifecycle from New Lead, Contact, Meeting, Proposal, Negotiation, Won/Lost &amp; PO to Delivery, GST/Non-GST Billing &amp; Payment.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={loading}
          className="z-btn-secondary"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Pipeline
        </button>
      </div>

      {sourceNote && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {sourceNote}
        </div>
      )}

      {/* Interactive Stage Summary Bar */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setStageFilter('ALL')}
          className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
            stageFilter === 'ALL'
              ? 'border-brand-navy bg-brand-navy text-white shadow-sm'
              : 'border-slate-300 bg-white text-brand-navy hover:bg-slate-50'
          }`}
        >
          All Stages ({cards.length})
        </button>
        {STAGES.map((s) => {
          const count = cards.filter((c) => c.stage === s.key).length;
          const active = stageFilter === s.key;
          return (
            <button
              key={s.key}
              type="button"
              onClick={() => setStageFilter(active ? 'ALL' : s.key)}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                active
                  ? 'border-brand-navy bg-brand-navy text-white shadow-sm'
                  : `${s.pill} hover:border-brand-goldDark`
              }`}
            >
              {s.short} · <span className="font-bold tabular-nums">{count}</span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search job ref, lead, title, or client..."
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm transition focus:border-brand-goldDark focus:outline-none"
          />
        </div>
        <select
          aria-label="Filter by stage"
          value={stageFilter}
          onChange={(e) => setStageFilter(e.target.value as 'ALL' | PipelineStage)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-brand-navy"
        >
          <option value="ALL">All 11 Stages ({cards.length})</option>
          {STAGES.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label} ({cards.filter((c) => c.stage === s.key).length})
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
        {STAGES.filter((s) => stageFilter === 'ALL' || s.key === stageFilter).map((stage) => {
          const stageCards = filtered.filter((c) => c.stage === stage.key);
          return (
            <section
              key={stage.key}
              className={`flex flex-col rounded-2xl border p-3.5 shadow-card ${stage.color}`}
            >
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-brand-navy">
                  {stage.label}
                </h3>
                <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-brand-navy shadow-sm tabular-nums">
                  {stageCards.length}
                </span>
              </div>
              <div className="space-y-2">
                {stageCards.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-300/80 bg-white/60 py-5 text-center text-xs text-brand-muted">
                    No items in this stage
                  </p>
                ) : (
                  stageCards.map((card) => (
                    <div
                      key={`${card.entityType}-${card.entityId}`}
                      className="rounded-xl border border-slate-200/90 bg-white p-3 shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:border-brand-gold/60 hover:shadow-md"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-bold text-brand-goldDark">{card.referenceNumber}</span>
                        <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                          {card.status}
                        </span>
                      </div>
                      <div className="mt-1 text-sm font-semibold text-brand-navy">{card.title}</div>
                      <div className="text-xs text-brand-muted">{card.clientName}</div>
                      <div className="mt-2.5 flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-brand-navy tabular-nums">
                          {card.amountInr ? `₹ ${card.amountInr}` : '—'}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleAction(card)}
                          className="group inline-flex items-center gap-1 rounded-lg bg-brand-navy px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-slate-800 active:scale-[0.98]"
                        >
                          {card.nextAction}
                          <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
