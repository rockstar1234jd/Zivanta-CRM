export type UserRole = 'ADMIN' | 'SALES' | 'OPERATIONS' | 'ACCOUNTS';

export interface AuthUser {
  userId: string;
  companyId: string;
  companyName: string;
  email: string;
  fullName: string;
  roles: UserRole[];
  offlinePolicy: {
    maxOfflineHours: number;
  };
}

export type ClientStatus = 'ACTIVE' | 'ARCHIVED';
export type RecordSyncState = 'SYNCED' | 'PENDING' | 'SYNCING' | 'FAILED' | 'CONFLICT';

export interface ContactRecord {
  id: string;
  name: string;
  designation?: string | null;
  email?: string | null;
  phone?: string | null;
  isPrimary: boolean;
}

export interface AddressRecord {
  id: string;
  addressType: 'BILLING' | 'SERVICE' | 'BOTH';
  line1: string;
  line2?: string | null;
  city?: string | null;
  state?: string | null;
  stateCode?: string | null;
  pincode?: string | null;
  isDefault: boolean;
}

export interface ClientRecord {
  id: string;
  companyId: string;
  name: string;
  gstin?: string | null;
  stateCode?: string | null;
  status: ClientStatus;
  notes?: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  archivedAt?: string | null;
  contacts: ContactRecord[];
  addresses: AddressRecord[];
  syncState: RecordSyncState;
}

export type OutboxState = 'PENDING' | 'SYNCING' | 'FAILED' | 'CONFLICT';
export type SyncAction = 'CREATE' | 'UPDATE' | 'ARCHIVE' | 'RESOLVE_CONFLICT';

export interface OutboxOperation {
  operationId: string;
  entityType: 'CLIENT';
  entityId: string;
  action: SyncAction;
  baseVersion: number | null;
  dependsOn: string[];
  payload: Record<string, unknown>;
  createdAt: string;
  attemptCount: number;
  state: OutboxState;
  lastError?: string | null;
}

export interface ConflictRecord {
  id: string;
  operationId: string;
  entityType: 'CLIENT';
  entityId: string;
  localVersion: number | null;
  serverVersion: number;
  localEntity: ClientRecord;
  serverEntity: ClientRecord;
  detectedAt: string;
}

export interface SyncMetaRecord {
  key: string;
  value: unknown;
}
