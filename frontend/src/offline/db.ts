import Dexie, { type Table } from 'dexie';
import type {
  AuthUser,
  ClientRecord,
  ConflictRecord,
  OutboxOperation,
  SyncMetaRecord
} from '../types/models';

export interface OfflineSessionRecord {
  id: string; // 'active'
  user: AuthUser;
  authenticatedAt: string;
}

class MetaDatabase extends Dexie {
  sessions!: Table<OfflineSessionRecord, string>;

  constructor() {
    super('zivanta_crm_meta');
    this.version(1).stores({
      sessions: 'id'
    });
  }
}

export const metaDb = new MetaDatabase();

export class ZivantaTenantDb extends Dexie {
  clients!: Table<ClientRecord, string>;
  outbox!: Table<OutboxOperation, string>;
  conflicts!: Table<ConflictRecord, string>;
  syncMeta!: Table<SyncMetaRecord, string>;

  constructor(companyId: string, userId: string) {
    super(`zivanta_crm_${companyId}_${userId}`);
    this.version(1).stores({
      clients: 'id, status, name, syncState, updatedAt',
      outbox: 'operationId, entityType, entityId, state, createdAt',
      conflicts: 'id, operationId, entityId',
      syncMeta: 'key'
    });
  }
}

let activeDb: ZivantaTenantDb | null = null;
let activeNamespace: string | null = null;

export function getTenantDb(companyId: string, userId: string): ZivantaTenantDb {
  const ns = `${companyId}_${userId}`;
  if (activeDb && activeNamespace === ns) {
    return activeDb;
  }
  if (activeDb) {
    activeDb.close();
  }
  activeDb = new ZivantaTenantDb(companyId, userId);
  activeNamespace = ns;
  return activeDb;
}

export function closeTenantDb(): void {
  if (activeDb) {
    activeDb.close();
    activeDb = null;
    activeNamespace = null;
  }
}

export async function clearTenantDb(companyId: string, userId: string): Promise<void> {
  closeTenantDb();
  await Dexie.delete(`zivanta_crm_${companyId}_${userId}`);
}
