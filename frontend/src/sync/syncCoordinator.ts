import { ApiError, apiRequest } from '../lib/api';
import { generateUuid } from '../lib/uuid';
import type { ZivantaTenantDb } from '../offline/db';
import type { ClientRecord, OutboxOperation } from '../types/models';

export interface SyncStatusState {
  phase: 'IDLE' | 'SYNCING' | 'OFFLINE' | 'AUTH_EXPIRED' | 'ERROR';
  reachable: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
}

interface SyncOperationResult {
  operationId: string;
  entityType: 'CLIENT';
  entityId: string;
  status: 'APPLIED' | 'CONFLICT' | 'REJECTED' | 'FORBIDDEN' | 'FAILED_DEPENDENCY';
  replayed: boolean;
  serverVersion: number | null;
  canonicalEntity: Omit<ClientRecord, 'syncState'> | null;
  errorCode: string | null;
  errorMessage: string | null;
}

interface SyncPushResponse {
  results: SyncOperationResult[];
  latestCursor: number;
  serverTime: string;
}

interface ChangeFeedItem {
  seq: number;
  entityType: 'CLIENT';
  entityId: string;
  opType: string;
  entityVersion: number;
  tombstone: boolean;
  payload: Omit<ClientRecord, 'syncState'> | null;
  occurredAt: string;
}

interface SyncPullResponse {
  items: ChangeFeedItem[];
  cursor: number;
  nextCursor: number;
  hasMore: boolean;
  serverTime: string;
}

interface SyncServerStatus {
  reachable: boolean;
  companyId: string;
  latestCursor: number;
  serverTime: string;
}

async function getOrCreateDeviceId(db: ZivantaTenantDb): Promise<string> {
  const existing = await db.syncMeta.get('deviceId');
  if (existing && typeof existing.value === 'string') {
    return existing.value;
  }
  const id = generateUuid();
  await db.syncMeta.put({ key: 'deviceId', value: id });
  return id;
}

async function runWithLeaderLock(lockName: string, fn: () => Promise<void>): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    await navigator.locks.request(lockName, { ifAvailable: true }, async (lock) => {
      if (!lock) return;
      await fn();
    });
    return;
  }
  await fn();
}

export class SyncCoordinator {
  private readonly db: ZivantaTenantDb;
  private readonly namespace: string;
  private state: SyncStatusState = {
    phase: 'IDLE',
    reachable: false,
    lastSyncedAt: null,
    lastError: null
  };
  private listeners = new Set<(s: SyncStatusState) => void>();
  private intervalId: number | null = null;
  private retryTimer: number | null = null;
  private backoffMs = 2000;
  private running = false;

  constructor(db: ZivantaTenantDb, namespace: string) {
    this.db = db;
    this.namespace = namespace;
  }

  getState(): SyncStatusState {
    return this.state;
  }

  subscribe(listener: (s: SyncStatusState) => void): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(partial: Partial<SyncStatusState>): void {
    this.state = { ...this.state, ...partial };
    this.listeners.forEach((l) => l(this.state));
  }

  start(): void {
    this.loadMeta();
    window.addEventListener('online', this.handleOnline);
    window.addEventListener('offline', this.handleOffline);
    this.intervalId = window.setInterval(() => {
      void this.syncNow();
    }, 30000);
    void this.syncNow();
  }

  stop(): void {
    window.removeEventListener('online', this.handleOnline);
    window.removeEventListener('offline', this.handleOffline);
    if (this.intervalId !== null) window.clearInterval(this.intervalId);
    if (this.retryTimer !== null) window.clearTimeout(this.retryTimer);
  }

  private handleOnline = (): void => {
    this.backoffMs = 2000;
    void this.syncNow();
  };

  private handleOffline = (): void => {
    this.emit({ phase: 'OFFLINE', reachable: false });
  };

  private async loadMeta(): Promise<void> {
    const last = await this.db.syncMeta.get('lastSyncedAt');
    if (last && typeof last.value === 'string') {
      this.emit({ lastSyncedAt: last.value });
    }
  }

  async syncNow(includeFailed = false): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await runWithLeaderLock(`zivanta-sync-${this.namespace}`, async () => {
        await this.executeSync(includeFailed);
      });
    } finally {
      this.running = false;
    }
  }

  private async executeSync(includeFailed: boolean): Promise<void> {
    this.emit({ phase: 'SYNCING', lastError: null });

    try {
      await apiRequest<SyncServerStatus>('/api/v1/sync/status');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        this.emit({
          phase: 'AUTH_EXPIRED',
          reachable: true,
          lastError: 'Session expired. Re-authenticate online to sync queued changes.'
        });
        return;
      }
      this.emit({
        phase: 'OFFLINE',
        reachable: false,
        lastError: 'Server unreachable — working offline'
      });
      this.scheduleRetry();
      return;
    }

    try {
      await this.pushOutbox(includeFailed);
      await this.pullChanges();
      const syncedAt = new Date().toISOString();
      await this.db.syncMeta.put({ key: 'lastSyncedAt', value: syncedAt });
      this.backoffMs = 2000;
      this.emit({
        phase: 'IDLE',
        reachable: true,
        lastSyncedAt: syncedAt,
        lastError: null
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        this.emit({
          phase: 'AUTH_EXPIRED',
          reachable: true,
          lastError: 'Session expired. Re-authenticate online to resume sync.'
        });
        return;
      }
      const message = err instanceof Error ? err.message : 'Sync failed';
      this.emit({ phase: 'ERROR', reachable: true, lastError: message });
      this.scheduleRetry();
    }
  }

  private async pushOutbox(includeFailed: boolean): Promise<void> {
    const eligibleStates = includeFailed ? ['PENDING', 'FAILED', 'SYNCING'] : ['PENDING', 'SYNCING'];
    const pending: OutboxOperation[] = await this.db.outbox
      .orderBy('createdAt')
      .filter((o) => eligibleStates.includes(o.state))
      .limit(50)
      .toArray();

    if (pending.length === 0) return;

    const deviceId = await getOrCreateDeviceId(this.db);
    await this.db.transaction('rw', dbOrThrow(this.db), async () => {
      for (const op of pending) {
        await this.db.outbox.update(op.operationId, {
          state: 'SYNCING',
          attemptCount: op.attemptCount + 1
        });
      }
    });

    let response: SyncPushResponse;
    try {
      response = await apiRequest<SyncPushResponse>('/api/v1/sync/push', {
        method: 'POST',
        body: JSON.stringify({
          deviceId,
          operations: pending.map((op) => ({
            operationId: op.operationId,
            entityType: op.entityType,
            entityId: op.entityId,
            action: op.action,
            baseVersion: op.baseVersion,
            dependsOn: op.dependsOn,
            payload: op.payload,
            createdAt: op.createdAt
          }))
        })
      });
    } catch (err) {
      await this.db.transaction('rw', this.db.outbox, async () => {
        for (const op of pending) {
          await this.db.outbox.update(op.operationId, {
            state: 'PENDING',
            lastError: err instanceof Error ? err.message : 'Network failure'
          });
        }
      });
      throw err;
    }

    await this.db.transaction('rw', this.db.clients, this.db.outbox, this.db.conflicts, async () => {
      for (const res of response.results) {
        if (res.status === 'APPLIED') {
          if (res.canonicalEntity) {
            await this.db.clients.put({
              ...res.canonicalEntity,
              syncState: 'SYNCED'
            });
          }
          await this.db.outbox.delete(res.operationId);
        } else if (res.status === 'CONFLICT') {
          const localEntity = await this.db.clients.get(res.entityId);
          const op = await this.db.outbox.get(res.operationId);
          await this.db.outbox.update(res.operationId, {
            state: 'CONFLICT',
            lastError: res.errorMessage ?? 'Version conflict'
          });
          if (localEntity) {
            await this.db.clients.update(res.entityId, { syncState: 'CONFLICT' });
            if (res.canonicalEntity) {
              await this.db.conflicts.put({
                id: `${res.entityId}:${res.operationId}`,
                operationId: res.operationId,
                entityType: 'CLIENT',
                entityId: res.entityId,
                localVersion: op?.baseVersion ?? localEntity.version,
                serverVersion: res.serverVersion ?? res.canonicalEntity.version,
                localEntity,
                serverEntity: { ...res.canonicalEntity, syncState: 'SYNCED' },
                detectedAt: new Date().toISOString()
              });
            }
          }
        } else {
          await this.db.outbox.update(res.operationId, {
            state: 'FAILED',
            lastError: res.errorMessage ?? res.errorCode ?? 'Rejected by server'
          });
          await this.db.clients.update(res.entityId, { syncState: 'FAILED' });
        }
      }
    });
  }

  private async pullChanges(): Promise<void> {
    const cursorMeta = await this.db.syncMeta.get('cursor');
    let cursor = typeof cursorMeta?.value === 'number' ? cursorMeta.value : 0;
    let hasMore = true;

    while (hasMore) {
      const pull = await apiRequest<SyncPullResponse>(
        `/api/v1/sync/pull?cursor=${cursor}&limit=100`
      );

      await this.db.transaction('rw', this.db.clients, this.db.outbox, this.db.syncMeta, async () => {
        for (const item of pull.items) {
          if (item.entityType === 'CLIENT' && item.payload) {
            const hasLocalPending = await this.db.outbox
              .where('entityId')
              .equals(item.entityId)
              .filter((o) => ['PENDING', 'SYNCING', 'CONFLICT'].includes(o.state))
              .count();

            if (hasLocalPending === 0) {
              await this.db.clients.put({
                ...item.payload,
                syncState: 'SYNCED'
              });
            }
          }
        }
        await this.db.syncMeta.put({ key: 'cursor', value: pull.nextCursor });
      });

      cursor = pull.nextCursor;
      hasMore = pull.hasMore;
    }
  }

  private scheduleRetry(): void {
    if (this.retryTimer !== null) {
      window.clearTimeout(this.retryTimer);
    }
    const jitter = Math.floor(Math.random() * 500);
    const delay = Math.min(this.backoffMs, 30000) + jitter;
    this.backoffMs = Math.min(this.backoffMs * 2, 30000);
    this.retryTimer = window.setTimeout(() => {
      void this.syncNow();
    }, delay);
  }
}

function dbOrThrow(db: ZivantaTenantDb) {
  return db.outbox;
}
