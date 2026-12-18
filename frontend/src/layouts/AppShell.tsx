import React, { useState } from 'react';
import { LogOut, RefreshCw, Users, WifiOff } from 'lucide-react';
import { useAuth } from '../app/AuthContext';
import { SyncStatusBadge } from '../components/SyncStatusBadge';

export type NavTab = 'clients' | 'sync';

interface AppShellProps {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  children: React.ReactNode;
}

export function AppShell({ activeTab, onTabChange, children }: AppShellProps) {
  const { user, offlineMode, logout } = useAuth();
  const [logoutWarningCount, setLogoutWarningCount] = useState<number | null>(null);

  const handleLogoutClick = async () => {
    const res = await logout(false);
    if (res.blockedByUnsynced > 0) {
      setLogoutWarningCount(res.blockedByUnsynced);
    }
  };

  return (
    <div className="min-h-screen bg-brand-ivory text-brand-ink flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:justify-between bg-brand-navy text-white p-4 shrink-0">
        <div>
          <div className="flex items-center gap-3 border-b border-white/15 pb-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-brand-gold/60 bg-white/5 font-bold text-brand-gold">
              Z
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold tracking-wide">ZIVANTA CRM</div>
              <div className="truncate text-[11px] text-amber-200/80">Accuracy Builds Trust</div>
            </div>
          </div>

          <nav className="mt-6 space-y-1" aria-label="Primary navigation">
            <button
              type="button"
              onClick={() => onTabChange('clients')}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                activeTab === 'clients'
                  ? 'bg-brand-gold text-brand-navy'
                  : 'text-slate-200 hover:bg-white/10'
              }`}
            >
              <Users className="h-4 w-4" />
              Clients
            </button>
            <button
              type="button"
              onClick={() => onTabChange('sync')}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                activeTab === 'sync'
                  ? 'bg-brand-gold text-brand-navy'
                  : 'text-slate-200 hover:bg-white/10'
              }`}
            >
              <RefreshCw className="h-4 w-4" />
              Sync Centre
            </button>
          </nav>
        </div>

        <div className="border-t border-white/15 pt-4 text-xs text-slate-300">
          <div className="truncate font-medium text-white">{user?.fullName}</div>
          <div className="truncate text-slate-400">{user?.companyName}</div>
          <button
            type="button"
            onClick={() => void handleLogoutClick()}
            className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-white/20 px-3 py-2 text-xs font-medium text-white hover:bg-white/10"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col pb-20 md:pb-0">
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3">
          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold text-brand-navy md:text-lg">
              {activeTab === 'clients' ? 'Clients' : 'Sync Centre'}
            </h1>
            <p className="truncate text-xs text-brand-muted">
              {user?.companyName} · {user?.roles.join(', ')}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <SyncStatusBadge />
            <button
              type="button"
              onClick={() => void handleLogoutClick()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 md:hidden"
            >
              <LogOut className="h-3.5 w-3.5" />
              Out
            </button>
          </div>
        </header>

        {offlineMode && (
          <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>
              Offline Trusted Mode: changes are queued locally in IndexedDB and sync automatically
              when reconnected.
            </span>
          </div>
        )}

        <main className="mx-auto w-full max-w-5xl flex-1 p-4 md:p-6">{children}</main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 flex border-t border-slate-200 bg-white md:hidden"
      >
        <button
          type="button"
          onClick={() => onTabChange('clients')}
          className={`flex min-h-[56px] flex-1 flex-col items-center justify-center gap-1 text-xs font-medium ${
            activeTab === 'clients' ? 'text-brand-navy font-semibold' : 'text-slate-500'
          }`}
        >
          <Users className="h-5 w-5" />
          Clients
        </button>
        <button
          type="button"
          onClick={() => onTabChange('sync')}
          className={`flex min-h-[56px] flex-1 flex-col items-center justify-center gap-1 text-xs font-medium ${
            activeTab === 'sync' ? 'text-brand-navy font-semibold' : 'text-slate-500'
          }`}
        >
          <RefreshCw className="h-5 w-5" />
          Sync Centre
        </button>
      </nav>

      {/* Unsynced Work Warning on Logout */}
      {logoutWarningCount !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <h2 className="text-base font-semibold text-red-700">Unsynced Changes Warning</h2>
            <p className="mt-2 text-sm text-slate-600">
              You have <strong>{logoutWarningCount}</strong> unsynced operation(s) queued on this
              device. Signing out clears local offline caches and those queued changes will be lost.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLogoutWarningCount(null)}
                className="min-h-[44px] rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setLogoutWarningCount(null);
                  void logout(true);
                }}
                className="min-h-[44px] rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white"
              >
                Discard & Sign Out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
