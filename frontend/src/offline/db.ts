import Dexie, { type Table } from 'dexie';
import type {
  AuthUser,
  ClientRecord,
  CompanySettings,
  CompletionRecord,
  ConflictRecord,
  InvoiceRecord,
  LeadRecord,
  OutboxOperation,
  PaymentRecord,
  QueuedAttachmentRecord,
  QuotationRecord,
  ScheduleRecord,
  SyncMetaRecord,
  WorkOrderRecord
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
  leads!: Table<LeadRecord, string>;
  clients!: Table<ClientRecord, string>;
  quotations!: Table<QuotationRecord, string>;
  workOrders!: Table<WorkOrderRecord, string>;
  schedules!: Table<ScheduleRecord, string>;
  completions!: Table<CompletionRecord, string>;
  invoices!: Table<InvoiceRecord, string>;
  payments!: Table<PaymentRecord, string>;
  attachmentsQueue!: Table<QueuedAttachmentRecord, string>;
  outbox!: Table<OutboxOperation, string>;
  conflicts!: Table<ConflictRecord, string>;
  syncMeta!: Table<SyncMetaRecord, string>;
  companySettings!: Table<CompanySettings, string>;

  constructor(companyId: string, userId: string) {
    super(`zivanta_crm_${companyId}_${userId}`);
    this.version(1).stores({
      clients: 'id, status, name, syncState, updatedAt',
      outbox: 'operationId, entityType, entityId, state, createdAt',
      conflicts: 'id, operationId, entityId',
      syncMeta: 'key'
    });
    this.version(2).stores({
      clients: 'id, status, name, syncState, updatedAt',
      outbox: 'operationId, entityType, entityId, state, createdAt',
      conflicts: 'id, operationId, entityId',
      syncMeta: 'key',
      companySettings: 'companyId'
    });
    this.version(3).stores({
      clients: 'id, status, name, syncState, updatedAt',
      quotations: 'id, clientId, status, quoteDate, quoteNumber, syncState, updatedAt',
      outbox: 'operationId, entityType, entityId, state, createdAt',
      conflicts: 'id, operationId, entityId',
      syncMeta: 'key',
      companySettings: 'companyId'
    });
    this.version(4).stores({
      clients: 'id, status, name, syncState, updatedAt',
      quotations: 'id, clientId, status, quoteDate, quoteNumber, syncState, updatedAt',
      workOrders: 'id, clientId, quotationId, status, orderNumber, syncState, updatedAt',
      schedules: 'id, workOrderId, status, plannedStart, syncState, updatedAt',
      completions: 'id, workOrderId, completionDate, syncState, createdAt',
      invoices: 'id, workOrderId, clientId, status, invoiceNumber, dueDate, syncState, updatedAt',
      payments: 'id, clientId, workOrderId, status, paymentDate, syncState, updatedAt',
      attachmentsQueue: 'id, entityType, entityId, state, createdAt',
      outbox: 'operationId, entityType, entityId, state, createdAt',
      conflicts: 'id, operationId, entityId',
      syncMeta: 'key',
      companySettings: 'companyId'
    });
    this.version(5).stores({
      leads: 'id, stage, source, leadNumber, clientId, syncState, updatedAt',
      clients: 'id, status, name, syncState, updatedAt',
      quotations: 'id, clientId, status, quoteDate, quoteNumber, syncState, updatedAt',
      workOrders: 'id, clientId, quotationId, status, orderNumber, syncState, updatedAt',
      schedules: 'id, workOrderId, status, plannedStart, syncState, updatedAt',
      completions: 'id, workOrderId, completionDate, syncState, createdAt',
      invoices: 'id, workOrderId, clientId, status, invoiceNumber, dueDate, syncState, updatedAt',
      payments: 'id, clientId, workOrderId, status, paymentDate, syncState, updatedAt',
      attachmentsQueue: 'id, entityType, entityId, state, createdAt',
      outbox: 'operationId, entityType, entityId, state, createdAt',
      conflicts: 'id, operationId, entityId',
      syncMeta: 'key',
      companySettings: 'companyId'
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
