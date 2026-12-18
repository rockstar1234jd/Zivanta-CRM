import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Activity,
  ArrowRight,
  Building2,
  ClipboardList,
  FileText,
  IndianRupee,
  RefreshCw,
  Users
} from 'lucide-react';
import { useAuth } from '../../app/AuthContext';
import { dashboardApi } from '../../lib/api';
import type { DashboardSummary } from '../../types/models';
import type { NavTab } from '../../layouts/AppShell';

interface DashboardPageProps {
  onNavigate: (tab: NavTab) => void;
  onQuickCreateClient: () => void;
}

export function DashboardPage({ onNavigate, onQuickCreateClient }: DashboardPageProps) {
  const { user, db, offlineMode } = useAuth();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const canWriteClients = user?.roles.includes('ADMIN') || user?.roles.includes('SALES');

  const localCounts = useLiveQuery(async () => {
    if (!db) return { active: 0, archived: 0, pendingOps: 0, pendingQuotes: 0, activeWos: 0, upcomingSchedules: 0 };
    const [allClients, pendingOps, pendingQuotes, activeWos, upcomingSchedules] = await Promise.all([
      db.clients.toArray(),
      db.outbox.count(),
      db.quotations.filter((q) => q.status === 'DRAFT' || q.status === 'SENT').count(),
      db.workOrders.filter((w) => ['OPEN', 'SCHEDULED', 'IN_PROGRESS', 'PARTIALLY_COMPLETED'].includes(w.status)).count(),
      db.schedules.filter((s) => ['PLANNED', 'IN_PROGRESS'].includes(s.status)).count()
    ]);
    return {
      active: allClients.filter((c) => c.status === 'ACTIVE').length,
      archived: allClients.filter((c) => c.status === 'ARCHIVED').length,
      pendingOps,
      pendingQuotes,
      activeWos,
      upcomingSchedules
    };
  }, [db]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await dashboardApi.summary(fromDate || undefined, toDate || undefined);
        if (active) setSummary(res);
      } catch {
        if (active && !offlineMode) {
          setError('Could not load server summary; showing local cached counts.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [offlineMode, fromDate, toDate]);

  const activeClients = localCounts?.active ?? summary?.activeClients ?? 0;
  const archivedClients = localCounts?.archived ?? summary?.archivedClients ?? 0;
  const pendingOps = localCounts?.pendingOps ?? 0;

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          {error}
        </div>
      )}

      {/* Optional Date Range Filter */}
      <div className="flex flex-wrap items-center justify-end gap-2 text-xs">
        <span className="text-brand-muted">Billing period filter:</span>
        <input
          type="date"
          aria-label="Filter from date"
          value={fromDate}
          onChange={(e) => setFromDate(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
        />
        <span className="text-brand-muted">to</span>
        <input
          type="date"
          aria-label="Filter to date"
          value={toDate}
          onChange={(e) => setToDate(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
        />
        {(fromDate || toDate) && (
          <button
            type="button"
            onClick={() => {
              setFromDate('');
              setToDate('');
            }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-brand-navy hover:bg-slate-50"
          >
            Reset
          </button>
        )}
      </div>

      {/* KPI Cards — Strictly real data, zero fake production figures */}
      <section aria-label="Workspace metrics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-brand-muted">
            <span>Active Clients</span>
            <Users className="h-4 w-4 text-brand-goldDark" />
          </div>
          <div className="mt-2 text-2xl font-bold text-brand-navy">
            {loading && localCounts === undefined ? '—' : activeClients}
          </div>
          <div className="mt-1 text-xs text-brand-muted">
            {archivedClients} archived · {pendingOps} pending sync
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-brand-muted">
            <span>Pending Quotations</span>
            <FileText className="h-4 w-4 text-brand-goldDark" />
          </div>
          <div className="mt-2 text-2xl font-bold text-brand-navy">
            {localCounts?.pendingQuotes ?? summary?.pendingQuotations ?? 0}
          </div>
          <div className="mt-1 text-xs text-brand-muted">Draft & Sent quotations</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-brand-muted">
            <span>Active Work Orders</span>
            <ClipboardList className="h-4 w-4 text-brand-goldDark" />
          </div>
          <div className="mt-2 text-2xl font-bold text-brand-navy">
            {summary?.activeWorkOrders ?? localCounts?.activeWos ?? 0}
          </div>
          <div className="mt-1 text-xs text-brand-muted">
            {summary?.upcomingSchedules ?? localCounts?.upcomingSchedules ?? 0} upcoming site/lab schedules
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-brand-muted">
            <span>Billed vs. Cash Received</span>
            <IndianRupee className="h-4 w-4 text-brand-goldDark" />
          </div>
          <div className="mt-2 text-lg font-bold text-brand-navy">
            ₹ {summary?.receivedTotalInr ?? '0.00'}
          </div>
          <div className="mt-1 text-xs text-brand-muted">
            Billed: ₹ {summary?.billedTotalInr ?? '0.00'} · Due: ₹{' '}
            {summary?.outstandingTotalInr ?? '0.00'}
          </div>
        </div>
      </section>

      {/* Empty Workspace Onboarding State (A20) */}
      {activeClients === 0 && !loading && (
        <section className="rounded-xl border border-dashed border-brand-gold/70 bg-white p-6 text-center">
          <Building2 className="mx-auto h-8 w-8 text-brand-goldDark" />
          <h2 className="mt-2 text-base font-semibold text-brand-navy">
            Your workspace is ready
          </h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-brand-muted">
            No clients have been added yet. Register your first customer or verify company details
            under Settings before issuing quotations.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {canWriteClients && (
              <button
                type="button"
                onClick={onQuickCreateClient}
                className="min-h-[44px] rounded-lg bg-brand-navy px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Add First Client
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="min-h-[44px] rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-brand-ink hover:bg-slate-50"
            >
              Review Company Settings
            </button>
          </div>
        </section>
      )}

      {/* Quick Actions & Recent Audit Activity */}
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
          <h2 className="text-sm font-semibold text-brand-navy">Quick Actions</h2>
          <button
            type="button"
            onClick={() => onNavigate('pipeline')}
            className="flex min-h-[44px] w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-left text-xs font-medium hover:bg-slate-50"
          >
            <span className="flex items-center gap-2">
              <ClipboardList className="h-4 w-4 text-brand-navy" />
              Open 6-Stage Delivery Pipeline
            </span>
            <ArrowRight className="h-4 w-4 text-slate-400" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('billing')}
            className="flex min-h-[44px] w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-left text-xs font-medium hover:bg-slate-50"
          >
            <span className="flex items-center gap-2">
              <IndianRupee className="h-4 w-4 text-brand-navy" />
              Invoices &amp; Payment Ledger
            </span>
            <ArrowRight className="h-4 w-4 text-slate-400" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('clients')}
            className="flex min-h-[44px] w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-left text-xs font-medium hover:bg-slate-50"
          >
            <span className="flex items-center gap-2">
              <Users className="h-4 w-4 text-brand-navy" />
              Browse Client Directory
            </span>
            <ArrowRight className="h-4 w-4 text-slate-400" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('sync')}
            className="flex min-h-[44px] w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-left text-xs font-medium hover:bg-slate-50"
          >
            <span className="flex items-center gap-2">
              <RefreshCw className="h-4 w-4 text-brand-navy" />
              Inspect Sync Queue ({pendingOps})
            </span>
            <ArrowRight className="h-4 w-4 text-slate-400" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="flex min-h-[44px] w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-left text-xs font-medium hover:bg-slate-50"
          >
            <span className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-brand-navy" />
              Company & Role Settings
            </span>
            <ArrowRight className="h-4 w-4 text-slate-400" />
          </button>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-2">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
            <Activity className="h-4 w-4 text-brand-goldDark" />
            <h2 className="text-sm font-semibold text-brand-navy">Recent Audit Activity</h2>
          </div>

          {!summary || summary.recentActivity.length === 0 ? (
            <p className="mt-4 text-xs text-brand-muted">
              {offlineMode
                ? 'Audit timeline requires an online connection. Local queued operations appear in Sync Centre.'
                : 'No audited events recorded yet.'}
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {summary.recentActivity.map((ev) => (
                <li key={ev.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                  <div>
                    <span className="font-semibold text-brand-navy">{ev.action}</span>
                    <span className="ml-2 text-brand-muted">
                      {ev.entityType}
                      {typeof ev.summary?.name === 'string' ? ` · ${ev.summary.name}` : ''}
                    </span>
                  </div>
                  <time className="text-[11px] text-slate-600">
                    {new Date(ev.createdAt).toLocaleString()}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
