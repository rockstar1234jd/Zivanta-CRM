import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, CheckCircle2, RefreshCw, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAuth } from '../../app/AuthContext';
import { ConflictModal } from '../../components/ConflictModal';
import type { SyncStatusState } from '../../sync/syncCoordinator';
import type { ConflictRecord } from '../../types/models';

export function SyncCentrePage() {
  const { db, coordinator, logout } = useAuth();
  const [syncState, setSyncState] = useState<SyncStatusState>({
    phase: 'IDLE',
    reachable: false,
    lastSyncedAt: null,
    lastError: null
  });
  const [activeConflict, setActiveConflict] = useState<ConflictRecord | null>(null);

  useEffect(() => {
    if (!coordinator) return;
    return coordinator.subscribe(setSyncState);
  }, [coordinator]);

  const outbox = useLiveQuery(async () => (db ? db.outbox.orderBy('createdAt').toArray() : []), [db]) ?? [];
  const queuedAttachments =
    useLiveQuery(async () => (db ? db.attachmentsQueue.orderBy('createdAt').toArray() : []), [db]) ?? [];
  const conflicts = useLiveQuery(async () => (db ? db.conflicts.toArray() : []), [db]) ?? [];
  const cursorMeta = useLiveQuery(async () => (db ? db.syncMeta.get('cursor') : undefined), [db]);

  const handleClearLocal = async () => {
    if (outbox.length > 0) {
      const ok = window.confirm(
        `Warning: ${outbox.length} unsynced operation(s) have NOT been sent to the server. Clearing local data will permanently delete them. Continue?`
      );
      if (!ok) return;
    } else if (!window.confirm('Clear local cached data and sign out?')) {
      return;
    }
    await logout(true);
  };

  return (
    <div className="space-y-5">
      {/* Status Summary Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-brand-navy">Synchronization Status</h2>
            <p className="mt-1 text-xs text-brand-muted">
              Phase: <strong>{syncState.phase}</strong> · Change Cursor:{' '}
              <strong>{String(cursorMeta?.value ?? 0)}</strong> · Last Sync:{' '}
              <strong>
                {syncState.lastSyncedAt
                  ? new Date(syncState.lastSyncedAt).toLocaleString()
                  : 'Not yet synced'}
              </strong>
            </p>
            {syncState.lastError && (
              <p className="mt-1 text-xs text-amber-800">{syncState.lastError}</p>
            )}
          </div>

          <button
            type="button"
            onClick={() => void coordinator?.syncNow(true)}
            data-testid="manual-sync-btn"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-brand-navy px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
          >
            <RefreshCw className={`h-4 w-4 ${syncState.phase === 'SYNCING' ? 'animate-spin' : ''}`} />
            Sync & Retry Now
          </button>
        </div>
      </section>

      {/* Queued Attachments */}
      {queuedAttachments.length > 0 && (
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-2">
          <h3 className="text-sm font-semibold text-amber-900">
            Pending Offline Attachments ({queuedAttachments.length})
          </h3>
          {queuedAttachments.map((att) => (
            <div key={att.id} className="flex items-center justify-between rounded bg-white px-3 py-2 text-xs">
              <span>{att.fileName} ({(att.sizeBytes / 1024).toFixed(1)} KB)</span>
              <span className="font-semibold text-amber-800">{att.state}</span>
            </div>
          ))}
        </section>
      )}

      {/* Conflicts */}
      {conflicts.length > 0 && (
        <section className="rounded-xl border border-red-300 bg-red-50 p-4 space-y-3">
          <div className="flex items-center gap-2 text-red-800">
            <AlertTriangle className="h-5 w-5" />
            <h3 className="text-sm font-semibold">Conflicts Requiring Review ({conflicts.length})</h3>
          </div>
          {conflicts.map((conflict) => (
            <div
              key={conflict.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-white p-3"
            >
              <div className="text-xs">
                <div className="font-semibold text-brand-navy">
                  {(() => {
                    const e = conflict.localEntity as unknown as Record<string, unknown>;
                    return String(
                      e.name ?? e.serviceTitle ?? e.title ?? e.invoiceNumber ?? conflict.entityType
                    );
                  })()}
                </div>
                <div className="text-slate-600">
                  Local based on v{conflict.localVersion ?? 0} vs. Server v{conflict.serverVersion}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveConflict(conflict)}
                data-testid={`resolve-conflict-${conflict.entityId}`}
                className="min-h-[40px] rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
              >
                Review & Resolve
              </button>
            </div>
          ))}
        </section>
      )}

      {/* Outbox Queue */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h3 className="text-sm font-semibold text-brand-navy">
          Persistent Outbox Queue ({outbox.length})
        </h3>
        {outbox.length === 0 ? (
          <div className="mt-3 flex items-center gap-2 text-xs text-emerald-700">
            <CheckCircle2 className="h-4 w-4" />
            All local changes have been acknowledged by the server.
          </div>
        ) : (
          <div className="mt-3 space-y-2">
            {outbox.map((op) => (
              <div
                key={op.operationId}
                data-testid={`outbox-op-${op.action}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-xs"
              >
                <div>
                  <div className="font-semibold text-brand-navy">
                    {op.entityType} · {op.action}
                  </div>
                  <div className="text-slate-500">
                    Op: {op.operationId.slice(0, 8)}… · Attempts: {op.attemptCount}
                    {op.lastError ? ` · ${op.lastError}` : ''}
                  </div>
                </div>
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-medium text-amber-900">
                  {op.state}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Safe Clear Local Data */}
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600">
            <strong className="text-brand-ink">Reset Local Device Cache</strong> — Clears IndexedDB
            records for this user. Never clears without confirmation if items are pending.
          </div>
          <button
            type="button"
            onClick={() => void handleClearLocal()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-red-300 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear Local Cache
          </button>
        </div>
      </section>

      {db && activeConflict && (
        <ConflictModal
          db={db}
          conflict={activeConflict}
          onClose={() => setActiveConflict(null)}
          onResolved={() => {
            setActiveConflict(null);
            void coordinator?.syncNow(true);
          }}
        />
      )}
    </div>
  );
}
