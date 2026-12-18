import { generateUuid } from '../lib/uuid';
import type {
  AddressRecord,
  ClientRecord,
  ConflictRecord,
  ContactRecord,
  OutboxOperation
} from '../types/models';
import type { ZivantaTenantDb } from './db';

export interface ClientDraftInput {
  name: string;
  gstin?: string;
  stateCode?: string;
  notes?: string;
  contacts: ContactRecord[];
  addresses: AddressRecord[];
}

function buildPayload(input: ClientDraftInput): Record<string, unknown> {
  return {
    name: input.name.trim(),
    gstin: input.gstin?.trim() || null,
    stateCode: input.stateCode?.trim() || null,
    notes: input.notes?.trim() || null,
    contacts: input.contacts.map((c) => ({
      id: c.id || generateUuid(),
      name: c.name.trim(),
      designation: c.designation?.trim() || null,
      email: c.email?.trim() || null,
      phone: c.phone?.trim() || null,
      isPrimary: Boolean(c.isPrimary)
    })),
    addresses: input.addresses.map((a) => ({
      id: a.id || generateUuid(),
      addressType: a.addressType || 'BOTH',
      line1: a.line1.trim(),
      line2: a.line2?.trim() || null,
      city: a.city?.trim() || null,
      state: a.state?.trim() || null,
      stateCode: a.stateCode?.trim() || null,
      pincode: a.pincode?.trim() || null,
      isDefault: Boolean(a.isDefault)
    }))
  };
}

export async function createClientOffline(
  db: ZivantaTenantDb,
  companyId: string,
  input: ClientDraftInput
): Promise<ClientRecord> {
  const clientId = generateUuid();
  const operationId = generateUuid();
  const now = new Date().toISOString();
  const payload = buildPayload(input);

  const client: ClientRecord = {
    id: clientId,
    companyId,
    name: String(payload.name),
    gstin: (payload.gstin as string | null) ?? null,
    stateCode: (payload.stateCode as string | null) ?? null,
    status: 'ACTIVE',
    notes: (payload.notes as string | null) ?? null,
    version: 0,
    createdAt: now,
    updatedAt: now,
    archivedAt: null,
    contacts: payload.contacts as ContactRecord[],
    addresses: payload.addresses as AddressRecord[],
    syncState: 'PENDING'
  };

  const op: OutboxOperation = {
    operationId,
    entityType: 'CLIENT',
    entityId: clientId,
    action: 'CREATE',
    baseVersion: null,
    dependsOn: [],
    payload,
    createdAt: now,
    attemptCount: 0,
    state: 'PENDING',
    lastError: null
  };

  await db.transaction('rw', db.clients, db.outbox, async () => {
    await db.clients.put(client);
    await db.outbox.put(op);
  });

  return client;
}

export async function updateClientOffline(
  db: ZivantaTenantDb,
  clientId: string,
  input: ClientDraftInput
): Promise<ClientRecord> {
  const now = new Date().toISOString();
  const payload = buildPayload(input);

  return db.transaction('rw', db.clients, db.outbox, async () => {
    const existing = await db.clients.get(clientId);
    if (!existing) {
      throw new Error('Client not found locally');
    }

    const updated: ClientRecord = {
      ...existing,
      name: String(payload.name),
      gstin: (payload.gstin as string | null) ?? null,
      stateCode: (payload.stateCode as string | null) ?? null,
      notes: (payload.notes as string | null) ?? null,
      contacts: payload.contacts as ContactRecord[],
      addresses: payload.addresses as AddressRecord[],
      updatedAt: now,
      syncState: 'PENDING'
    };

    const pendingCreate = await db.outbox
      .where('entityId')
      .equals(clientId)
      .filter((o) => o.action === 'CREATE' && o.state === 'PENDING')
      .first();

    await db.clients.put(updated);

    if (pendingCreate) {
      await db.outbox.update(pendingCreate.operationId, {
        payload,
        lastError: null
      });
    } else {
      const op: OutboxOperation = {
        operationId: generateUuid(),
        entityType: 'CLIENT',
        entityId: clientId,
        action: 'UPDATE',
        baseVersion: existing.version,
        dependsOn: [],
        payload,
        createdAt: now,
        attemptCount: 0,
        state: 'PENDING',
        lastError: null
      };
      await db.outbox.put(op);
    }

    return updated;
  });
}

export async function archiveClientOffline(
  db: ZivantaTenantDb,
  clientId: string
): Promise<ClientRecord> {
  const now = new Date().toISOString();
  return db.transaction('rw', db.clients, db.outbox, async () => {
    const existing = await db.clients.get(clientId);
    if (!existing) {
      throw new Error('Client not found locally');
    }

    const updated: ClientRecord = {
      ...existing,
      status: 'ARCHIVED',
      archivedAt: now,
      updatedAt: now,
      syncState: 'PENDING'
    };
    await db.clients.put(updated);

    const op: OutboxOperation = {
      operationId: generateUuid(),
      entityType: 'CLIENT',
      entityId: clientId,
      action: 'ARCHIVE',
      baseVersion: existing.version,
      dependsOn: [],
      payload: {},
      createdAt: now,
      attemptCount: 0,
      state: 'PENDING',
      lastError: null
    };
    await db.outbox.put(op);
    return updated;
  });
}

export async function resolveConflictUseServer(
  db: ZivantaTenantDb,
  conflict: ConflictRecord
): Promise<void> {
  await db.transaction('rw', db.clients, db.quotations, db.outbox, db.conflicts, async () => {
    if (conflict.entityType === 'CLIENT') {
      await db.clients.put({ ...(conflict.serverEntity as ClientRecord), syncState: 'SYNCED' });
    } else {
      await db.quotations.put({
        ...(conflict.serverEntity as import('../types/models').QuotationRecord),
        syncState: 'SYNCED'
      });
    }
    await db.outbox.delete(conflict.operationId);
    await db.conflicts.delete(conflict.id);
  });
}

export async function resolveConflictKeepLocal(
  db: ZivantaTenantDb,
  conflict: ConflictRecord,
  mergedInput: ClientDraftInput
): Promise<void> {
  const now = new Date().toISOString();
  const payload = buildPayload(mergedInput);
  const localClient = conflict.localEntity as ClientRecord;

  await db.transaction('rw', db.clients, db.outbox, db.conflicts, async () => {
    await db.clients.put({
      ...localClient,
      name: String(payload.name),
      gstin: (payload.gstin as string | null) ?? null,
      stateCode: (payload.stateCode as string | null) ?? null,
      notes: (payload.notes as string | null) ?? null,
      contacts: payload.contacts as ContactRecord[],
      addresses: payload.addresses as AddressRecord[],
      version: conflict.serverVersion,
      updatedAt: now,
      syncState: 'PENDING'
    });
    await db.outbox.delete(conflict.operationId);
    await db.outbox.put({
      operationId: generateUuid(),
      entityType: 'CLIENT',
      entityId: conflict.entityId,
      action: 'RESOLVE_CONFLICT',
      baseVersion: conflict.serverVersion,
      dependsOn: [],
      payload,
      createdAt: now,
      attemptCount: 0,
      state: 'PENDING',
      lastError: null
    });
    await db.conflicts.delete(conflict.id);
  });
}
