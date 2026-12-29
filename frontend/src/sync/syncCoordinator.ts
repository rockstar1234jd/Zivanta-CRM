import { ApiError, apiRequest, attachmentsApi, settingsApi } from '../lib/api';
import { generateUuid } from '../lib/uuid';
import type { ZivantaTenantDb } from '../offline/db';
import type {
  ClientRecord,
  CompletionRecord,
  InvoiceRecord,
  LeadRecord,
  OutboxOperation,
  PaymentRecord,
  QuotationRecord,
  ScheduleRecord,
  SyncEntityPayload,
  SyncEntityType,
  WorkOrderRecord
} from '../types/models';

export interface SyncStatusState {
  phase: 'IDLE' | 'SYNCING' | 'OFFLINE' | 'AUTH_EXPIRED' | 'ERROR';
  reachable: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
}

interface SyncOperationResult {
  operationId: string;
  entityType: SyncEntityType;
  entityId: string;
  status: 'APPLIED' | 'CONFLICT' | 'REJECTED' | 'FORBIDDEN' | 'FAILED_DEPENDENCY';
  replayed: boolean;
  serverVersion: number | null;
  canonicalEntity: Record<string, unknown> | null;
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
  entityType: SyncEntityType;
  entityId: string;
  opType: string;
  entityVersion: number;
  tombstone: boolean;
  payload: Record<string, unknown> | null;
  occurredAt: string;
}

interface SyncPullResponse {
  items: ChangeFeedItem[];
  cursor: number;
  nextCursor: number;
  hasMore: boolean;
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
  private activePromise: Promise<void> | null = null;
  private resyncRequested = false;
  private pendingIncludeFailed = false;
  private settingsSynced = false;

  constructor(db: ZivantaTenantDb, namespace: string) {
    this.db = db;
    this.namespace = namespace;
  }

  subscribe(listener: (state: SyncStatusState) => void): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(partial: Partial<SyncStatusState>): void {
    this.state = { ...this.state, ...partial };
    for (const l of this.listeners) {
      l(this.state);
    }
  }

  start(): void {
    if (this.intervalId !== null) return;
    void this.loadLastSyncedAt();
    window.addEventListener('online', this.onOnline);
    window.addEventListener('offline', this.onOffline);
    document.addEventListener('visibilitychange', this.onVisible);
    this.intervalId = window.setInterval(() => {
      if (navigator.onLine) {
        void this.syncNow();
      }
    }, 30000);
    if (navigator.onLine) {
      void this.syncNow();
    } else {
      this.emit({ phase: 'OFFLINE', reachable: false });
    }
  }

  stop(): void {
    window.removeEventListener('online', this.onOnline);
    window.removeEventListener('offline', this.onOffline);
    document.removeEventListener('visibilitychange', this.onVisible);
    if (this.intervalId !== null) {
      window.clearInterval(this.intervalId);
      this.intervalId = null;
    }
    if (this.retryTimer !== null) {
      window.clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private async loadLastSyncedAt(): Promise<void> {
    const meta = await this.db.syncMeta.get('lastSyncedAt');
    if (meta && typeof meta.value === 'string') {
      this.emit({ lastSyncedAt: meta.value });
    }
  }

  private onOnline = () => {
    this.backoffMs = 2000;
    void this.syncNow();
  };

  private onOffline = () => {
    this.emit({ phase: 'OFFLINE', reachable: false });
  };

  private onVisible = () => {
    if (document.visibilityState === 'visible' && navigator.onLine) {
      void this.syncNow();
    }
  };

  async syncNow(includeFailed = false): Promise<void> {
    if (this.running && this.activePromise) {
      this.resyncRequested = true;
      this.pendingIncludeFailed = this.pendingIncludeFailed || includeFailed;
      await this.activePromise;
      return;
    }
    this.running = true;
    const run = (async () => {
      let nextIncludeFailed = includeFailed;
      try {
        while (true) {
          await runWithLeaderLock(`zivanta_sync_${this.namespace}`, async () => {
            await this.doSync(nextIncludeFailed);
          });
          if (!this.resyncRequested) {
            break;
          }
          nextIncludeFailed = this.pendingIncludeFailed;
          this.resyncRequested = false;
          this.pendingIncludeFailed = false;
          if (!nextIncludeFailed) {
            const pendingCount =
              (await this.db.outbox.filter((o) => o.state === 'PENDING').count()) +
              (await this.db.attachmentsQueue.filter((a) => a.state === 'PENDING').count());
            if (pendingCount === 0) {
              break;
            }
          }
        }
      } finally {
        this.running = false;
        this.activePromise = null;
        this.resyncRequested = false;
        this.pendingIncludeFailed = false;
      }
    })();
    this.activePromise = run;
    await run;
  }

  private async doSync(includeFailed: boolean): Promise<void> {
    if (!navigator.onLine) {
      this.emit({ phase: 'OFFLINE', reachable: false });
      return;
    }

    this.emit({ phase: 'SYNCING', lastError: null });

    try {
      await this.pushQueuedAttachments(includeFailed);
      await this.pushOutbox(includeFailed);
      await this.pullChanges();
      if (!this.settingsSynced || (await this.db.companySettings.count()) === 0) {
        try {
          const settings = await settingsApi.get();
          await this.db.companySettings.put(settings);
          this.settingsSynced = true;
        } catch {
          // Non-fatal
        }
      }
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
      if (err instanceof TypeError || !navigator.onLine) {
        this.emit({
          phase: 'OFFLINE',
          reachable: false,
          lastError: 'Server unreachable — working offline'
        });
        this.scheduleRetry();
        return;
      }
      const message = err instanceof Error ? err.message : 'Sync failed';
      this.emit({ phase: 'ERROR', reachable: true, lastError: message });
      this.scheduleRetry();
    }
  }

  private async pushQueuedAttachments(includeFailed: boolean): Promise<void> {
    const eligible = includeFailed ? ['PENDING', 'FAILED'] : ['PENDING'];
    const queued = await this.db.attachmentsQueue
      .filter((a) => eligible.includes(a.state))
      .toArray();
    for (const item of queued) {
      await this.db.attachmentsQueue.update(item.id, { state: 'UPLOADING', lastError: null });
      try {
        await attachmentsApi.upload(item.entityType, item.entityId, item.blob, item.fileName);
        await this.db.attachmentsQueue.delete(item.id);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          await this.db.attachmentsQueue.update(item.id, { state: 'PENDING' });
          throw err;
        }
        await this.db.attachmentsQueue.update(item.id, {
          state: 'FAILED',
          lastError: err instanceof Error ? err.message : 'Attachment upload failed'
        });
      }
    }
  }

  private async putSyncedEntity(entityType: SyncEntityType, payload: Record<string, unknown>): Promise<void> {
    switch (entityType) {
      case 'LEAD':
        await this.db.leads.put({ ...(payload as unknown as Omit<LeadRecord, 'syncState'>), syncState: 'SYNCED' });
        break;
      case 'CLIENT':
        await this.db.clients.put({ ...(payload as unknown as Omit<ClientRecord, 'syncState'>), syncState: 'SYNCED' });
        break;
      case 'QUOTATION':
        await this.db.quotations.put({ ...(payload as unknown as Omit<QuotationRecord, 'syncState'>), syncState: 'SYNCED' });
        break;
      case 'WORK_ORDER':
        await this.db.workOrders.put({ ...(payload as unknown as Omit<WorkOrderRecord, 'syncState'>), syncState: 'SYNCED' });
        break;
      case 'SCHEDULE':
        await this.db.schedules.put({ ...(payload as unknown as Omit<ScheduleRecord, 'syncState'>), syncState: 'SYNCED' });
        break;
      case 'INVOICE':
        await this.db.invoices.put({ ...(payload as unknown as Omit<InvoiceRecord, 'syncState'>), syncState: 'SYNCED' });
        break;
      case 'PAYMENT':
        await this.db.payments.put({ ...(payload as unknown as Omit<PaymentRecord, 'syncState'>), syncState: 'SYNCED' });
        break;
      case 'COMPLETION':
        await this.db.completions.put({ ...(payload as unknown as Omit<CompletionRecord, 'syncState'>), syncState: 'SYNCED' });
        break;
    }
  }

  private async getLocalEntity(entityType: SyncEntityType, entityId: string): Promise<Record<string, unknown> | undefined> {
    switch (entityType) {
      case 'LEAD':
        return (await this.db.leads.get(entityId)) as unknown as Record<string, unknown> | undefined;
      case 'CLIENT':
        return (await this.db.clients.get(entityId)) as unknown as Record<string, unknown> | undefined;
      case 'QUOTATION':
        return (await this.db.quotations.get(entityId)) as unknown as Record<string, unknown> | undefined;
      case 'WORK_ORDER':
        return (await this.db.workOrders.get(entityId)) as unknown as Record<string, unknown> | undefined;
      case 'SCHEDULE':
        return (await this.db.schedules.get(entityId)) as unknown as Record<string, unknown> | undefined;
      case 'INVOICE':
        return (await this.db.invoices.get(entityId)) as unknown as Record<string, unknown> | undefined;
      case 'PAYMENT':
        return (await this.db.payments.get(entityId)) as unknown as Record<string, unknown> | undefined;
      default:
        return undefined;
    }
  }

  private async markEntitySyncState(
    entityType: SyncEntityType,
    entityId: string,
    syncState: 'CONFLICT' | 'FAILED'
  ): Promise<void> {
    switch (entityType) {
      case 'LEAD':
        await this.db.leads.update(entityId, { syncState });
        break;
      case 'CLIENT':
        await this.db.clients.update(entityId, { syncState });
        break;
      case 'QUOTATION':
        await this.db.quotations.update(entityId, { syncState });
        break;
      case 'WORK_ORDER':
        await this.db.workOrders.update(entityId, { syncState });
        break;
      case 'SCHEDULE':
        await this.db.schedules.update(entityId, { syncState });
        break;
      case 'INVOICE':
        await this.db.invoices.update(entityId, { syncState });
        break;
      case 'PAYMENT':
        await this.db.payments.update(entityId, { syncState });
        break;
      case 'COMPLETION':
        await this.db.completions.update(entityId, { syncState });
        break;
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
    await this.db.transaction('rw', this.db.outbox, async () => {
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

    await this.db.transaction(
      'rw',
      [
        this.db.leads,
        this.db.clients,
        this.db.quotations,
        this.db.workOrders,
        this.db.schedules,
        this.db.completions,
        this.db.invoices,
        this.db.payments,
        this.db.outbox,
        this.db.conflicts
      ],
      async () => {
        for (const res of response.results) {
          if (res.status === 'APPLIED') {
            await this.db.outbox.delete(res.operationId);
            const remainingOps = await this.db.outbox
              .where('entityId')
              .equals(res.entityId)
              .filter((o) => ['PENDING', 'SYNCING', 'CONFLICT'].includes(o.state))
              .toArray();
            if (remainingOps.length === 0) {
              if (res.canonicalEntity) {
                await this.putSyncedEntity(res.entityType, res.canonicalEntity);
              }
            } else if (
              res.canonicalEntity &&
              typeof res.canonicalEntity.version === 'number'
            ) {
              const latestVersion = res.canonicalEntity.version;
              for (const nextOp of remainingOps) {
                if (nextOp.state === 'PENDING' && nextOp.action === 'UPDATE') {
                  await this.db.outbox.update(nextOp.operationId, {
                    baseVersion: latestVersion
                  });
                }
              }
            }
          } else if (res.status === 'CONFLICT') {
            const op = await this.db.outbox.get(res.operationId);
            await this.db.outbox.update(res.operationId, {
              state: 'CONFLICT',
              lastError: res.errorMessage ?? 'Version conflict'
            });
            const localEntity = await this.getLocalEntity(res.entityType, res.entityId);
            await this.markEntitySyncState(res.entityType, res.entityId, 'CONFLICT');
            if (localEntity && res.canonicalEntity) {
              await this.db.conflicts.put({
                id: `${res.entityId}:${res.operationId}`,
                operationId: res.operationId,
                entityType: res.entityType,
                entityId: res.entityId,
                localVersion: op?.baseVersion ?? (typeof localEntity.version === 'number' ? localEntity.version : null),
                serverVersion: res.serverVersion ?? (typeof res.canonicalEntity.version === 'number' ? res.canonicalEntity.version : 0),
                localEntity: localEntity as unknown as SyncEntityPayload,
                serverEntity: { ...res.canonicalEntity, syncState: 'SYNCED' } as unknown as SyncEntityPayload,
                detectedAt: new Date().toISOString()
              });
            }
          } else {
            await this.db.outbox.update(res.operationId, {
              state: 'FAILED',
              lastError: res.errorMessage ?? res.errorCode ?? 'Rejected by server'
            });
            await this.markEntitySyncState(res.entityType, res.entityId, 'FAILED');
          }
        }
      }
    );
  }

  private async pullChanges(): Promise<void> {
    const cursorMeta = await this.db.syncMeta.get('cursor');
    let cursor = typeof cursorMeta?.value === 'number' ? cursorMeta.value : 0;
    let hasMore = true;

    while (hasMore) {
      const pull = await apiRequest<SyncPullResponse>(
        `/api/v1/sync/pull?cursor=${cursor}&limit=500`
      );

      await this.db.transaction(
        'rw',
        [
          this.db.leads,
          this.db.clients,
          this.db.quotations,
          this.db.workOrders,
          this.db.schedules,
          this.db.completions,
          this.db.invoices,
          this.db.payments,
          this.db.outbox,
          this.db.syncMeta
        ],
        async () => {
          for (const item of pull.items) {
            if (!item.payload) continue;
            const hasLocalPending = await this.db.outbox
              .where('entityId')
              .equals(item.entityId)
              .filter((o) => ['PENDING', 'SYNCING', 'CONFLICT'].includes(o.state))
              .count();

            if (hasLocalPending > 0) continue;
            await this.putSyncedEntity(item.entityType, item.payload);
          }
          await this.db.syncMeta.put({ key: 'cursor', value: pull.nextCursor });
        }
      );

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
