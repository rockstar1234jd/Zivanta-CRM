import React, { useState } from 'react';
import {
  BarChart3,
  CalendarClock,
  ClipboardList,
  Columns3,
  FileText,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShoppingBag,
  Sparkles,
  Users,
  Wallet,
  WifiOff,
  X
} from 'lucide-react';
import { useAuth } from '../app/AuthContext';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { SyncStatusBadge } from '../components/SyncStatusBadge';

export type NavTab =
  | 'dashboard'
  | 'leads'
  | 'pipeline'
  | 'clients'
  | 'quotations'
  | 'workorders'
  | 'schedule'
  | 'billing'
  | 'purchases'
  | 'expenses'
  | 'reports'
  | 'integrations'
  | 'sync'
  | 'settings';

interface AppShellProps {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  globalSearch: string;
  onGlobalSearchChange: (q: string) => void;
  onQuickCreateClient?: () => void;
  children: React.ReactNode;
}

const TAB_TITLE: Record<NavTab, string> = {
  dashboard: 'Dashboard',
  leads: 'Leads & Enquiries',
  pipeline: '11-Stage Pipeline',
  clients: 'Customer Data Base',
  quotations: 'Quotations',
  workorders: 'Work Orders',
  schedule: 'Schedule & Visits',
  billing: 'Billing (GST / Non-GST) & Payments',
  purchases: 'Purchases & Expense Bills (GST / Non-GST)',
  expenses: 'Company Expenses (Company Exp)',
  reports: 'Complete Report',
  integrations: 'Integrations & CSV',
  sync: 'Sync Centre',
  settings: 'Settings & Administration'
};

interface NavGroup {
  heading: string;
  items: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    heading: 'Overview & Sales',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'leads', label: 'Leads & Follow-ups', icon: Sparkles },
      { id: 'pipeline', label: '11-Stage Pipeline', icon: Columns3 },
      { id: 'clients', label: 'Clients (Customer DB)', icon: Users }
    ]
  },
  {
    heading: 'Delivery & Finance',
    items: [
      { id: 'quotations', label: 'Quotations', icon: FileText },
      { id: 'workorders', label: 'Work Orders', icon: ClipboardList },
      { id: 'schedule', label: 'Schedule', icon: CalendarClock },
      { id: 'billing', label: 'Billing & Payments', icon: IndianRupee },
      { id: 'purchases', label: 'Purchases & Bills', icon: ShoppingBag },
      { id: 'expenses', label: 'Company Expenses', icon: Wallet }
    ]
  },
  {
    heading: 'Reports & Platform',
    items: [
      { id: 'reports', label: 'Complete Report', icon: BarChart3 },
      { id: 'integrations', label: 'Integrations', icon: Plug },
      { id: 'sync', label: 'Sync Centre', icon: RefreshCw },
      { id: 'settings', label: 'Settings', icon: Settings }
    ]
  }
];

function getInitials(fullName?: string): string {
  if (!fullName) return 'ZU';
  const parts = fullName.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p.charAt(0).toUpperCase()).join('') || 'ZU';
}

export function AppShell({
  activeTab,
  onTabChange,
  globalSearch,
  onGlobalSearchChange,
  onQuickCreateClient,
  children
}: AppShellProps) {
  const { user, offlineMode, logout } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [logoutWarningCount, setLogoutWarningCount] = useState<number | null>(null);

  const canCreateClient = user?.roles.includes('ADMIN') || user?.roles.includes('SALES');

  const handleLogoutClick = async () => {
    const res = await logout(false);
    if (res.blockedByUnsynced > 0) {
      setLogoutWarningCount(res.blockedByUnsynced);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (activeTab !== 'clients') {
      onTabChange('clients');
    }
  };

  return (
    <div className="min-h-screen bg-brand-ivory text-brand-ink flex flex-col md:flex-row">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden md:sticky md:top-0 md:flex md:h-screen md:flex-col md:justify-between bg-gradient-to-b from-brand-navy via-brand-navy to-[#0B1522] text-white p-3 shrink-0 border-r border-white/10 transition-all duration-200 ${
          collapsed ? 'md:w-20' : 'md:w-64'
        }`}
      >
        <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
          <div className="flex items-center justify-between gap-2 border-b border-white/15 pb-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-300/50 bg-white/10 font-bold text-amber-200 shadow-inner">
                Z
              </div>
              {!collapsed && (
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold tracking-wide text-white">ZIVANTA CRM</div>
                  <div className="truncate text-[11px] text-amber-200">Accuracy Builds Trust</div>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="rounded-lg p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </button>
          </div>

          <nav className="mt-4 space-y-4" aria-label="Primary navigation">
            {NAV_GROUPS.map((group) => (
              <div key={group.heading}>
                {!collapsed && (
                  <div className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                    {group.heading}
                  </div>
                )}
                <div className="space-y-1">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onTabChange(item.id)}
                        title={item.label}
                        data-testid={`nav-${item.id}`}
                        className={`group flex w-full min-h-[42px] items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-all duration-150 ${
                          active
                            ? 'bg-brand-gold text-brand-navy font-semibold shadow-sm'
                            : 'text-slate-200 hover:bg-white/10 hover:text-white'
                        } ${collapsed ? 'justify-center px-2' : ''}`}
                      >
                        <Icon
                          className={`h-4 w-4 shrink-0 transition-transform duration-150 ${
                            active ? 'text-brand-navy' : 'group-hover:scale-110'
                          }`}
                        />
                        {!collapsed && <span className="truncate">{item.label}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
        </div>

        <div className="mt-3 border-t border-white/15 pt-3 text-xs text-slate-200">
          {!collapsed && (
            <div className="mb-2.5 flex items-center gap-2.5 px-1">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-200/20 text-[11px] font-bold text-amber-200 ring-1 ring-amber-200/40">
                {getInitials(user?.fullName)}
              </div>
              <div className="min-w-0">
                <div className="truncate font-semibold text-white">{user?.fullName}</div>
                <div className="truncate text-[11px] text-slate-300">{user?.roles.join(', ')}</div>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => void handleLogoutClick()}
            title="Sign Out"
            data-testid="desktop-logout-btn"
            className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-white/20 px-3 py-2 text-xs font-medium text-white transition hover:bg-white/10 active:scale-[0.99]"
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex min-w-0 flex-1 flex-col pb-20 md:pb-0">
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/90 bg-white/90 px-4 py-2.5 backdrop-blur-md">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-navy text-xs font-bold text-amber-200 md:hidden">
              Z
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-base font-bold text-brand-navy md:text-lg">
                {TAB_TITLE[activeTab]}
              </h1>
              <p className="truncate text-xs text-brand-muted">
                {user?.companyName} · {user?.roles.join(', ')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <form onSubmit={handleSearchSubmit} className="relative hidden sm:block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => {
                  onGlobalSearchChange(e.target.value);
                  if (activeTab !== 'clients' && e.target.value.trim()) {
                    onTabChange('clients');
                  }
                }}
                placeholder="Quick search clients..."
                aria-label="Global client search"
                className="min-h-[38px] w-44 rounded-xl border border-slate-300 bg-brand-ivory/60 pl-8 pr-3 text-xs transition focus:border-brand-goldDark focus:bg-white lg:w-64"
              />
            </form>

            {canCreateClient && onQuickCreateClient && (
              <button
                type="button"
                onClick={onQuickCreateClient}
                aria-label="New Client"
                data-testid="topbar-quick-create"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-brand-navy px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 active:scale-[0.98]"
              >
                <Plus className="h-3.5 w-3.5 text-amber-300" />
                <span className="hidden sm:inline">New Client</span>
              </button>
            )}

            <SyncStatusBadge />
          </div>
        </header>

        {offlineMode && (
          <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 animate-fade-in">
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>
              Offline Trusted Mode: local changes queue in IndexedDB and synchronize automatically
              when connectivity returns.
            </span>
          </div>
        )}

        <main className="mx-auto w-full max-w-7xl flex-1 p-3 sm:p-4 md:p-6">{children}</main>
      </div>

      {/* Mobile Bottom Navigation (>=44px touch targets) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 flex border-t border-slate-200 bg-white/95 backdrop-blur-md md:hidden"
      >
        {[
          { id: 'dashboard' as NavTab, label: 'Home', icon: LayoutDashboard },
          { id: 'leads' as NavTab, label: 'Leads', icon: Sparkles },
          { id: 'clients' as NavTab, label: 'Clients', icon: Users },
          { id: 'quotations' as NavTab, label: 'Quotes', icon: FileText },
          { id: 'sync' as NavTab, label: 'Sync', icon: RefreshCw }
        ].map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`mobile-nav-${item.id}`}
              onClick={() => {
                setMoreOpen(false);
                onTabChange(item.id);
              }}
              className={`relative flex min-h-[56px] flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium transition ${
                active ? 'text-brand-navy font-semibold' : 'text-brand-muted'
              }`}
            >
              {active && <span className="absolute top-0 h-0.5 w-8 rounded-b-full bg-brand-goldDark" />}
              <Icon className="h-5 w-5" />
              <span>{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreOpen((v) => !v)}
          className={`relative flex min-h-[56px] flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium transition ${
            moreOpen ? 'text-brand-navy font-semibold' : 'text-brand-muted'
          }`}
        >
          <Menu className="h-5 w-5" />
          <span>More</span>
        </button>
      </nav>

      {/* Mobile More Drawer */}
      {moreOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end bg-brand-navy/45 backdrop-blur-xs animate-fade-in md:hidden"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="max-h-[82vh] w-full overflow-y-auto rounded-t-3xl bg-white p-4 pb-20 shadow-2xl space-y-1.5 animate-slide-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-slate-300" />
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5 text-xs">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-navy font-bold text-amber-200">
                  {getInitials(user?.fullName)}
                </div>
                <div>
                  <div className="font-semibold text-brand-navy">{user?.fullName}</div>
                  <div className="text-brand-muted">{user?.email}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Close menu"
                className="rounded-lg p-2 text-brand-muted hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {(
              [
                { id: 'pipeline', label: '11-Stage Pipeline', icon: Columns3 },
                { id: 'workorders', label: 'Work Orders', icon: ClipboardList },
                { id: 'schedule', label: 'Schedule & Visits', icon: CalendarClock },
                { id: 'billing', label: 'Billing & Payments', icon: IndianRupee },
                { id: 'purchases', label: 'Purchases & Bills', icon: ShoppingBag },
                { id: 'expenses', label: 'Company Expenses', icon: Wallet },
                { id: 'reports', label: 'Complete Report', icon: BarChart3 },
                { id: 'integrations', label: 'Integrations & CSV', icon: Plug },
                { id: 'settings', label: 'Settings & Administration', icon: Settings }
              ] as const
            ).map((m) => {
              const Icon = m.icon;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onTabChange(m.id);
                  }}
                  className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-brand-ink transition hover:bg-slate-50"
                >
                  <Icon className="h-4 w-4 text-brand-navy" />
                  {m.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                void handleLogoutClick();
              }}
              data-testid="mobile-logout-btn"
              className="mt-2 flex min-h-[44px] w-full items-center gap-3 rounded-xl border border-red-100 bg-red-50/50 px-3 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-50"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={logoutWarningCount !== null}
        title="Unsynced Changes Warning"
        description={`You have ${logoutWarningCount ?? 0} unsynced operation(s) queued on this device. Signing out clears local offline caches and those queued changes will be permanently lost.`}
        confirmLabel="Discard & Sign Out"
        tone="danger"
        onCancel={() => setLogoutWarningCount(null)}
        onConfirm={() => {
          setLogoutWarningCount(null);
          void logout(true);
        }}
      />
    </div>
  );
}
