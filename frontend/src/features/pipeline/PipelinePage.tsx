import { useEffect, useState } from 'react';
import { ArrowRight, Columns3, RefreshCw, Search } from 'lucide-react';
import { pipelineApi } from '../../lib/api';
import { useAuth } from '../../app/AuthContext';
import type { NavTab } from '../../layouts/AppShell';
import type { PipelineCard, PipelineStage } from '../../types/models';

const STAGES: { key: PipelineStage; label: string; color: string }[] = [
  { key: 'QUOTATION_DRAFT', label: '1. Quote Draft', color: 'border-slate-300 bg-slate-50' },
  { key: 'QUOTATION_SENT', label: '2. Quote Sent', color: 'border-blue-300 bg-blue-50/70' },
  { key: 'ORDER_OPEN', label: '3. Accepted / Order Open', color: 'border-amber-300 bg-amber-50/70' },
  { key: 'SCHEDULED', label: '4. Scheduled / In Progress', color: 'border-indigo-300 bg-indigo-50/70' },
  { key: 'COMPLETED', label: '5. Completed / To Bill', color: 'border-teal-300 bg-teal-50/70' },
  { key: 'BILLED', label: '6. Billed / Payments', color: 'border-emerald-300 bg-emerald-50/70' }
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
    const [quotes, orders, invoices] = await Promise.all([
      db.quotations.toArray(),
      db.workOrders.toArray(),
      db.invoices.toArray()
    ]);

    const invByWo = new Map(
      invoices.filter((i) => i.status !== 'VOID').map((i) => [i.workOrderId, i])
    );

    for (const q of quotes) {
      if (!['DRAFT', 'SENT', 'ACCEPTED'].includes(q.status)) continue;
      built.push({
        stage: q.status === 'DRAFT' ? 'QUOTATION_DRAFT' : q.status === 'SENT' ? 'QUOTATION_SENT' : 'ORDER_OPEN',
        entityType: 'QUOTATION',
        entityId: q.id,
        referenceNumber: q.quoteNumber ?? 'DRAFT',
        title: q.serviceTitle,
        clientId: q.clientId,
        clientName: q.clientName,
        status: q.status,
        nextAction: q.status === 'DRAFT' ? 'Issue Quote' : q.status === 'SENT' ? 'Mark Accepted' : 'Convert to Order',
        amountInr: q.totalAmount,
        relevantDate: q.validTill
      });
    }

    for (const wo of orders) {
      if (wo.status === 'CANCELLED') continue;
      const inv = invByWo.get(wo.id);
      if (inv && inv.status === 'ISSUED') {
        built.push({
          stage: 'BILLED',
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
      built.push({
        stage: wo.status === 'OPEN' ? 'ORDER_OPEN' : wo.status === 'SCHEDULED' || wo.status === 'IN_PROGRESS' ? 'SCHEDULED' : 'COMPLETED',
        entityType: 'WORK_ORDER',
        entityId: wo.id,
        referenceNumber: wo.orderNumber,
        title: wo.title,
        clientId: wo.clientId,
        clientName: wo.clientName,
        status: wo.status,
        nextAction: inv ? 'Finalize Invoice' : wo.status === 'OPEN' ? 'Schedule Work' : wo.status === 'COMPLETED' ? 'Prepare Invoice' : 'Record Completion',
        amountInr: (wo.quotationSnapshot?.totalAmount as string | undefined) ?? null,
        relevantDate: wo.dueDate ?? null
      });
    }
    setCards(built);
    setSourceNote('Showing cached offline pipeline from local IndexedDB.');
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
    if (card.entityType === 'QUOTATION') {
      onNavigate('quotations');
    } else if (card.entityType === 'INVOICE' || card.nextAction === 'Finalize Invoice' || card.nextAction === 'Prepare Invoice') {
      onNavigate('billing');
    } else if (card.nextAction === 'Schedule Work') {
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
          <h2 className="flex items-center gap-2 text-lg font-semibold text-brand-navy">
            <Columns3 className="h-5 w-5 text-brand-gold" />
            Service Delivery Pipeline
          </h2>
          <p className="text-xs text-brand-muted">
            Single unified lifecycle view across Quotations, Work Orders, Scheduling, Completion, and Billing.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-brand-navy hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Pipeline
        </button>
      </div>

      {sourceNote && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {sourceNote}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search job ref, title, or client..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-brand-gold focus:outline-none"
          />
        </div>
        <select
          aria-label="Filter by stage"
          value={stageFilter}
          onChange={(e) => setStageFilter(e.target.value as 'ALL' | PipelineStage)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-brand-navy"
        >
          <option value="ALL">All 6 Stages ({cards.length})</option>
          {STAGES.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label} ({cards.filter((c) => c.stage === s.key).length})
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {STAGES.filter((s) => stageFilter === 'ALL' || s.key === stageFilter).map((stage) => {
          const stageCards = filtered.filter((c) => c.stage === stage.key);
          return (
            <section
              key={stage.key}
              className={`flex flex-col rounded-xl border p-3 ${stage.color}`}
            >
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-brand-navy">
                  {stage.label}
                </h3>
                <span className="rounded-full bg-white px-2 py-0.5 text-xs font-bold text-brand-navy shadow-sm">
                  {stageCards.length}
                </span>
              </div>
              <div className="space-y-2">
                {stageCards.length === 0 ? (
                  <p className="py-6 text-center text-xs text-brand-muted">No jobs in this stage</p>
                ) : (
                  stageCards.map((card) => (
                    <div
                      key={`${card.entityType}-${card.entityId}`}
                      className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-bold text-brand-gold">{card.referenceNumber}</span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                          {card.status}
                        </span>
                      </div>
                      <div className="mt-1 text-sm font-semibold text-brand-navy">{card.title}</div>
                      <div className="text-xs text-brand-muted">{card.clientName}</div>
                      <div className="mt-2 flex items-center justify-between text-xs">
                        <span className="font-semibold text-brand-navy">
                          {card.amountInr ? `₹ ${card.amountInr}` : '—'}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleAction(card)}
                          className="inline-flex items-center gap-1 rounded bg-brand-navy px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800"
                        >
                          {card.nextAction}
                          <ArrowRight className="h-3 w-3" />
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
