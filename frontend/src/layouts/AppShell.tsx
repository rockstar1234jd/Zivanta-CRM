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
  Sparkles,
  Users,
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
  reports: 'Complete Report',
  integrations: 'Integrations & CSV',
  sync: 'Sync Centre',
  settings: 'Settings & Administration'
};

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

  const navItems: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'leads', label: 'Leads & Follow-ups', icon: Sparkles },
    { id: 'pipeline', label: '11-Stage Pipeline', icon: Columns3 },
    { id: 'clients', label: 'Clients (Customer DB)', icon: Users },
    { id: 'quotations', label: 'Quotations', icon: FileText },
    { id: 'workorders', label: 'Work Orders', icon: ClipboardList },
    { id: 'schedule', label: 'Schedule', icon: CalendarClock },
    { id: 'billing', label: 'Billing & Payments', icon: IndianRupee },
    { id: 'reports', label: 'Complete Report', icon: BarChart3 },
    { id: 'integrations', label: 'Integrations', icon: Plug },
    { id: 'sync', label: 'Sync Centre', icon: RefreshCw },
    { id: 'settings', label: 'Settings', icon: Settings }
  ];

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
        className={`hidden md:flex md:flex-col md:justify-between bg-brand-navy text-white p-3 shrink-0 transition-all duration-150 ${
          collapsed ? 'md:w-20' : 'md:w-64'
        }`}
      >
        <div>
          <div className="flex items-center justify-between gap-2 border-b border-white/15 pb-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-brand-gold/70 bg-white/5 font-bold text-brand-gold">
                Z
              </div>
              {!collapsed && (
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold tracking-wide">ZIVANTA CRM</div>
                  <div className="truncate text-[11px] text-amber-200/80">Accuracy Builds Trust</div>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
            >
              {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </button>
          </div>

          <nav className="mt-5 space-y-1" aria-label="Primary navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onTabChange(item.id)}
                  title={item.label}
                  data-testid={`nav-${item.id}`}
                  className={`flex w-full min-h-[44px] items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
                    active
                      ? 'bg-brand-gold text-brand-navy font-semibold'
                      : 'text-slate-200 hover:bg-white/10'
                  } ${collapsed ? 'justify-center px-2' : ''}`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-white/15 pt-3 text-xs text-slate-300">
          {!collapsed && (
            <div className="mb-2">
              <div className="truncate font-medium text-white">{user?.fullName}</div>
              <div className="truncate text-slate-400">{user?.roles.join(', ')}</div>
            </div>
          )}
          <button
            type="button"
            onClick={() => void handleLogoutClick()}
            title="Sign Out"
            data-testid="desktop-logout-btn"
            className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border border-white/20 px-3 py-2 text-xs font-medium text-white hover:bg-white/10"
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex min-w-0 flex-1 flex-col pb-20 md:pb-0">
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5">
          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold text-brand-navy md:text-lg">
              {TAB_TITLE[activeTab]}
            </h1>
            <p className="truncate text-xs text-brand-muted">
              {user?.companyName} · {user?.roles.join(', ')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <form onSubmit={handleSearchSubmit} className="relative hidden sm:block">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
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
                className="min-h-[38px] w-48 rounded-lg border border-slate-300 bg-brand-ivory/50 pl-8 pr-3 text-xs lg:w-64"
              />
            </form>

            {canCreateClient && onQuickCreateClient && (
              <button
                type="button"
                onClick={onQuickCreateClient}
                aria-label="New Client"
                data-testid="topbar-quick-create"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-brand-navy px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5 text-brand-gold" />
                <span className="hidden sm:inline">New Client</span>
              </button>
            )}

            <SyncStatusBadge />
          </div>
        </header>

        {offlineMode && (
          <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>
              Offline Trusted Mode: local changes queue in IndexedDB and synchronize automatically
              when connectivity returns.
            </span>
          </div>
        )}

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 md:p-6">{children}</main>
      </div>

      {/* Mobile Bottom Navigation (>=44px touch targets) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 flex border-t border-slate-200 bg-white md:hidden"
      >
        {[
          { id: 'dashboard' as NavTab, label: 'Home', icon: LayoutDashboard },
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
              className={`flex min-h-[56px] flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium ${
                active ? 'text-brand-navy font-semibold' : 'text-slate-500'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreOpen((v) => !v)}
          className={`flex min-h-[56px] flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium ${
            activeTab === 'settings' || moreOpen ? 'text-brand-navy font-semibold' : 'text-slate-500'
          }`}
        >
          <Menu className="h-5 w-5" />
          <span>More</span>
        </button>
      </nav>

      {/* Mobile More Drawer */}
      {moreOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end bg-black/40 md:hidden"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="w-full rounded-t-2xl bg-white p-4 pb-20 shadow-xl space-y-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div className="text-xs">
                <div className="font-semibold text-brand-navy">{user?.fullName}</div>
                <div className="text-brand-muted">{user?.email}</div>
              </div>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Close menu"
                className="p-2 text-slate-500"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {(
              [
                { id: 'leads', label: 'Leads & Follow-ups', icon: Sparkles },
                { id: 'pipeline', label: '11-Stage Pipeline', icon: Columns3 },
                { id: 'workorders', label: 'Work Orders', icon: ClipboardList },
                { id: 'schedule', label: 'Schedule & Visits', icon: CalendarClock },
                { id: 'billing', label: 'Billing & Payments', icon: IndianRupee },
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
                  className="flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-brand-ink hover:bg-slate-50"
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
              className="flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50"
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
