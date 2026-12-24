import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Building2,
  ClipboardList,
  Columns3,
  FileText,
  IndianRupee,
  RefreshCw,
  Sparkles,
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
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 animate-fade-in">
          {error}
        </div>
      )}

      {/* Executive Overview Banner + Billing Period Filter */}
      <section className="z-card flex flex-col gap-4 bg-gradient-to-r from-white via-white to-amber-50/40 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-brand-goldDark">
            Operations &amp; Revenue Overview
          </div>
          <h2 className="mt-0.5 text-lg font-bold text-brand-navy">
            Welcome, {user?.fullName ?? 'Team'}
          </h2>
          <p className="mt-0.5 text-xs text-brand-muted">
            Real-time counts across enquiries, quotations, execution schedules, and GST / Non-GST billing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-medium text-brand-muted">Billing period filter:</span>
          <input
            type="date"
            aria-label="Filter from date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 py-1.5"
          />
          <span className="text-brand-muted">to</span>
          <input
            type="date"
            aria-label="Filter to date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 py-1.5"
          />
          {(fromDate || toDate) && (
            <button
              type="button"
              onClick={() => {
                setFromDate('');
                setToDate('');
              }}
              className="z-btn-secondary min-h-[38px]"
            >
              Reset
            </button>
          )}
        </div>
      </section>

      {/* KPI Cards — Strictly real data, zero fake production figures */}
      <section aria-label="Workspace metrics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="z-card-hover border-t-4 border-t-brand-navy p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-brand-muted">
            <span>Active Clients</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100">
              <Users className="h-4 w-4 text-brand-navy" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-brand-navy tabular-nums">
            {loading && localCounts === undefined ? '—' : activeClients}
          </div>
          <div className="mt-1 text-xs text-brand-muted">
            {archivedClients} archived · {pendingOps} pending sync
          </div>
        </div>

        <div className="z-card-hover border-t-4 border-t-brand-gold p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-brand-muted">
            <span>Pending Quotations</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50">
              <FileText className="h-4 w-4 text-brand-goldDark" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-brand-navy tabular-nums">
            {localCounts?.pendingQuotes ?? summary?.pendingQuotations ?? 0}
          </div>
          <div className="mt-1 text-xs text-brand-muted">Draft &amp; Sent quotations</div>
        </div>

        <div className="z-card-hover border-t-4 border-t-sky-600 p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-brand-muted">
            <span>Active Work Orders</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-50">
              <ClipboardList className="h-4 w-4 text-sky-700" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-brand-navy tabular-nums">
            {summary?.activeWorkOrders ?? localCounts?.activeWos ?? 0}
          </div>
          <div className="mt-1 text-xs text-brand-muted">
            {summary?.upcomingSchedules ?? localCounts?.upcomingSchedules ?? 0} upcoming site/lab schedules
          </div>
        </div>

        <div className="z-card-hover border-t-4 border-t-emerald-600 p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-brand-muted">
            <span>Billed vs. Cash Received</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50">
              <IndianRupee className="h-4 w-4 text-emerald-700" />
            </span>
          </div>
          <div className="mt-2 text-lg font-bold text-brand-navy tabular-nums">
            ₹ {summary?.receivedTotalInr ?? '0.00'}
          </div>
          <div className="mt-1 text-xs text-brand-muted tabular-nums">
            Billed: ₹ {summary?.billedTotalInr ?? '0.00'} · Due: ₹{' '}
            {summary?.outstandingTotalInr ?? '0.00'}
          </div>
        </div>
      </section>

      {/* Empty Workspace Onboarding State (A20) */}
      {activeClients === 0 && !loading && (
        <section className="rounded-2xl border border-dashed border-brand-gold/70 bg-white p-6 text-center shadow-card">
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
                className="z-btn-primary min-h-[44px]"
              >
                Add First Client
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="z-btn-secondary min-h-[44px]"
            >
              Review Company Settings
            </button>
          </div>
        </section>
      )}

      {/* Quick Actions & Recent Audit Activity */}
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="z-card p-4 space-y-2.5 sm:p-5">
          <h2 className="text-sm font-bold text-brand-navy">Quick Actions</h2>
          {[
            { tab: 'leads' as NavTab, label: 'Leads, Meetings & Follow-ups', icon: Sparkles },
            { tab: 'pipeline' as NavTab, label: 'Open 11-Stage Sales & Delivery Pipeline', icon: Columns3 },
            { tab: 'billing' as NavTab, label: 'Invoices & Payment Ledger', icon: IndianRupee },
            { tab: 'reports' as NavTab, label: 'Complete Lifecycle Report', icon: BarChart3 },
            { tab: 'clients' as NavTab, label: 'Browse Client Directory', icon: Users },
            { tab: 'sync' as NavTab, label: `Inspect Sync Queue (${pendingOps})`, icon: RefreshCw },
            { tab: 'settings' as NavTab, label: 'Company & Role Settings', icon: Building2 }
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.tab}
                type="button"
                onClick={() => onNavigate(item.tab)}
                className="group flex min-h-[44px] w-full items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-left text-xs font-medium text-brand-ink transition hover:border-brand-gold/60 hover:bg-brand-ivory/60"
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 text-brand-navy" />
                  {item.label}
                </span>
                <ArrowRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-navy" />
              </button>
            );
          })}
        </section>

        <section className="z-card p-4 sm:p-5 lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-brand-goldDark" />
              <h2 className="text-sm font-bold text-brand-navy">Recent Audit Activity</h2>
            </div>
            <span className="text-[11px] font-medium text-brand-muted">
              {summary?.recentActivity.length ?? 0} latest events
            </span>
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
                <li
                  key={ev.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs transition hover:bg-slate-50/70 rounded-lg px-2 -mx-2"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-brand-navy">
                      {ev.action}
                    </span>
                    <span className="text-brand-muted">
                      {ev.entityType}
                      {typeof ev.summary?.name === 'string' ? ` · ${ev.summary.name}` : ''}
                    </span>
                  </div>
                  <time className="text-[11px] text-brand-muted tabular-nums">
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
