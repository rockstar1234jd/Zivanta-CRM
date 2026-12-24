import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, CloudOff, RefreshCw, ShieldAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAuth } from '../app/AuthContext';
import type { SyncStatusState } from '../sync/syncCoordinator';

export function SyncStatusBadge() {
  const { db, coordinator } = useAuth();
  const [syncState, setSyncState] = useState<SyncStatusState>({
    phase: 'IDLE',
    reachable: false,
    lastSyncedAt: null,
    lastError: null
  });

  useEffect(() => {
    if (!coordinator) return;
    return coordinator.subscribe(setSyncState);
  }, [coordinator]);

  const pendingCount = useLiveQuery(async () => (db ? db.outbox.count() : 0), [db]) ?? 0;
  const conflictCount = useLiveQuery(async () => (db ? db.conflicts.count() : 0), [db]) ?? 0;

  let tone = 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100/70';
  let dotColor = 'bg-emerald-500';
  let label = 'Synced';
  let Icon = RefreshCw;

  if (conflictCount > 0) {
    tone = 'bg-red-50 text-red-800 border-red-200 hover:bg-red-100/70';
    dotColor = 'bg-red-500';
    label = `${conflictCount} Conflict`;
    Icon = AlertTriangle;
  } else if (syncState.phase === 'AUTH_EXPIRED') {
    tone = 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100/70';
    dotColor = 'bg-amber-600';
    label = 'Session Expired';
    Icon = ShieldAlert;
  } else if (syncState.phase === 'OFFLINE') {
    tone = 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200/70';
    dotColor = 'bg-slate-500';
    label = pendingCount > 0 ? `Offline (${pendingCount} queued)` : 'Offline';
    Icon = CloudOff;
  } else if (syncState.phase === 'SYNCING') {
    tone = 'bg-amber-50 text-amber-800 border-amber-200';
    dotColor = 'bg-amber-500';
    label = 'Syncing...';
    Icon = RefreshCw;
  } else if (pendingCount > 0) {
    tone = 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100/70';
    dotColor = 'bg-amber-500';
    label = `${pendingCount} Pending`;
    Icon = RefreshCw;
  }

  return (
    <button
      type="button"
      onClick={() => void coordinator?.syncNow(true)}
      className={`inline-flex min-h-[38px] items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold shadow-sm transition-all duration-150 active:scale-[0.98] ${tone}`}
      title={syncState.lastError ?? 'Click to synchronize now'}
      data-testid="sync-status-pill"
    >
      <span className={`h-2 w-2 rounded-full ${dotColor} ${syncState.phase === 'SYNCING' ? 'animate-ping' : ''}`} />
      <Icon className={`h-3.5 w-3.5 ${syncState.phase === 'SYNCING' ? 'animate-spin' : ''}`} />
      <span>{label}</span>
    </button>
  );
}
