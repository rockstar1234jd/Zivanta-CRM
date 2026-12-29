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
export type QuotationStatus =
  | 'DRAFT'
  | 'SENT'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'EXPIRED'
  | 'SUPERSEDED'
  | 'CONVERTED';
export type TaxMode = 'INTRA_STATE' | 'INTER_STATE' | 'EXEMPT' | 'NON_GST';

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

export interface ClientTimelineEvent {
  id: string;
  action: string;
  entityType: string;
  actorUserId?: string | null;
  summary: Record<string, unknown>;
  createdAt: string;
}

export interface ServiceTermsTemplate {
  termsText?: string | null;
  paymentTermsText?: string | null;
}

export interface CompanySettings {
  companyId: string;
  code: string;
  legalName: string;
  tradeName?: string | null;
  gstin?: string | null;
  stateCode?: string | null;
  addressLine?: string | null;
  email?: string | null;
  phone?: string | null;
  upiId?: string | null;
  defaultTermsText?: string | null;
  defaultPaymentTermsText?: string | null;
  paymentQrDataUrl?: string | null;
  signatoryImageDataUrl?: string | null;
  serviceTerms?: Record<string, ServiceTermsTemplate> | null;
  quoteValidityDays: number;
  advancePct: string | number;
  balancePct: string | number;
  fyStartMonth: number;
  siteVisitTaxable: boolean;
  roundingMode: 'HALF_UP' | 'HALF_EVEN';
  offlineSessionTtlHours: number;
  version: number;
  updatedAt: string;
}

export interface UserSummary {
  id: string;
  email: string;
  fullName: string;
  active: boolean;
  roles: UserRole[];
  version: number;
  createdAt: string;
}

export interface DashboardSummary {
  activeClients: number;
  archivedClients: number;
  pendingQuotations: number;
  activeWorkOrders: number;
  upcomingSchedules: number;
  billedTotalInr: string;
  receivedTotalInr: string;
  outstandingTotalInr: string;
  recentActivity: {
    id: string;
    action: string;
    entityType: string;
    entityId?: string | null;
    summary: Record<string, unknown>;
    createdAt: string;
  }[];
}

export interface QuotationItemRecord {
  id: string;
  lineNo: number;
  description: string;
  hsnSac?: string | null;
  qty: string;
  unit: string;
  unitRate: string;
  gstRate: string;
  lineAmount: string;
  taxAmount: string;
  lineTotal: string;
}

export interface QuotationRecord {
  id: string;
  companyId: string;
  clientId: string;
  clientName: string;
  quoteNumber?: string | null;
  referenceCode?: string | null;
  serviceTitle: string;
  status: QuotationStatus;
  quoteDate: string;
  validTill: string;
  taxMode: TaxMode;
  siteVisitTaxable: boolean;
  subtotalAmount: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  discountAmount: string;
  siteVisitCharges: string;
  totalAmount: string;
  advanceAmount: string;
  balanceAmount: string;
  preparedByName?: string | null;
  termsSnapshot?: string | null;
  paymentTermsSnapshot?: string | null;
  parentQuotationId?: string | null;
  revisionNo: number;
  notes?: string | null;
  rejectionReason?: string | null;
  version: number;
  issuedAt?: string | null;
  acceptedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  items: QuotationItemRecord[];
  issuedSnapshot?: Record<string, unknown> | null;
  syncState: RecordSyncState;
}

export type OutboxState = 'PENDING' | 'SYNCING' | 'FAILED' | 'CONFLICT';
export type SyncAction = 'CREATE' | 'UPDATE' | 'ARCHIVE' | 'RESOLVE_CONFLICT';
export type SyncEntityType =
  | 'LEAD'
  | 'CLIENT'
  | 'QUOTATION'
  | 'WORK_ORDER'
  | 'SCHEDULE'
  | 'COMPLETION'
  | 'INVOICE'
  | 'PAYMENT';

export type LeadSource =
  | 'DIRECT'
  | 'EXISTING_CLIENT'
  | 'JUSTDIAL'
  | 'INDIAMART'
  | 'META_ADS'
  | 'GOOGLE_ADS'
  | 'WHATSAPP'
  | 'EMAIL'
  | 'REFERRAL'
  | 'OTHER';

export type LeadStage =
  | 'NEW_LEAD'
  | 'CONTACTED'
  | 'MEETING_SCHEDULED'
  | 'QUOTATION_SENT'
  | 'NEGOTIATION'
  | 'CLOSED_WON'
  | 'CLOSED_LOST'
  | 'PO_AWAITED';

export type LeadActivityType = 'CALL' | 'EMAIL' | 'WHATSAPP' | 'MEETING' | 'FOLLOW_UP' | 'NOTE';
export type LeadActivityChannel = 'DIRECT' | 'WHATSAPP' | 'GMAIL' | 'PHONE' | 'IN_PERSON' | 'SYSTEM';

export interface LeadActivityRecord {
  id: string;
  leadId: string;
  activityType: LeadActivityType;
  channel: LeadActivityChannel;
  subject: string;
  notes?: string | null;
  scheduledAt?: string | null;
  meetingLocation?: string | null;
  completedAt?: string | null;
  createdBy?: string | null;
  createdAt: string;
}

export interface LeadRecord {
  id: string;
  companyId: string;
  leadNumber: string;
  title: string;
  companyName?: string | null;
  contactName: string;
  contactPhone?: string | null;
  contactEmail?: string | null;
  source: LeadSource;
  stage: LeadStage;
  clientId?: string | null;
  clientName?: string | null;
  quotationId?: string | null;
  workOrderId?: string | null;
  lostReason?: string | null;
  nextFollowUpAt?: string | null;
  estimatedValueInr?: string | null;
  notes?: string | null;
  ownerUserId?: string | null;
  externalRef?: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  activities: LeadActivityRecord[];
  syncState: RecordSyncState;
}

export type IntegrationProvider =
  | 'WHATSAPP'
  | 'GMAIL'
  | 'JUSTDIAL'
  | 'INDIAMART'
  | 'META_ADS'
  | 'GOOGLE_ADS';

export interface IntegrationConfigRecord {
  id: string;
  provider: IntegrationProvider;
  enabled: boolean;
  webhookUrl: string;
  webhookToken: string;
  config: Record<string, string>;
  lastReceivedAt?: string | null;
  eventsReceived: number;
  updatedAt: string;
}

export interface CsvImportResult {
  totalRows: number;
  createdCount: number;
  skippedCount: number;
  errors: string[];
}

export interface CompleteReportRow {
  leadNumber?: string | null;
  leadSource?: string | null;
  leadStage?: string | null;
  clientName: string;
  quoteNumber?: string | null;
  quoteStatus?: string | null;
  workOrderNumber?: string | null;
  workOrderStatus?: string | null;
  scheduleCount: number;
  invoiceNumber?: string | null;
  taxMode?: string | null;
  invoiceTotalInr: string;
  paidAmountInr: string;
  balanceDueInr: string;
  paymentStatus?: string | null;
  updatedAt: string;
}

export interface CompleteReportSummary {
  totalLeads: number;
  closedWonLeads: number;
  closedLostLeads: number;
  totalQuotations: number;
  totalWorkOrders: number;
  totalInvoicesGst: number;
  totalInvoicesNonGst: number;
  rows: CompleteReportRow[];
}

export type WorkOrderStatus =
  | 'OPEN'
  | 'SCHEDULED'
  | 'IN_PROGRESS'
  | 'PARTIALLY_COMPLETED'
  | 'COMPLETED'
  | 'CANCELLED';

export type JobType = 'SERVICE' | 'SUPPLY' | 'MIXED';

export interface WorkOrderItemRecord {
  id: string;
  lineNo: number;
  description: string;
  orderedQty: string;
  completedQty: string;
  unit: string;
  unitRate: string;
  gstRate: string;
}

export interface PurchaseOrderRecord {
  id: string;
  workOrderId: string;
  poNumber: string;
  poDate?: string | null;
  poAmount?: string | null;
  attachmentId?: string | null;
  notes?: string | null;
  createdAt: string;
}

export interface WorkOrderRecord {
  id: string;
  companyId: string;
  clientId: string;
  clientName: string;
  quotationId: string;
  orderNumber: string;
  jobType: JobType;
  title: string;
  status: WorkOrderStatus;
  assignedTo?: string | null;
  dueDate?: string | null;
  cancelReason?: string | null;
  notes?: string | null;
  quotationSnapshot?: Record<string, unknown> | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  items: WorkOrderItemRecord[];
  purchaseOrders: PurchaseOrderRecord[];
  syncState: RecordSyncState;
}

export type PipelineStage =
  | 'NEW_LEAD'
  | 'CONTACTED'
  | 'MEETING_SCHEDULED'
  | 'QUOTATION_SENT'
  | 'NEGOTIATION'
  | 'ORDER_STATUS'
  | 'PO_AWAITED'
  | 'SCHEDULED'
  | 'COMPLETED'
  | 'BILLING'
  | 'PAYMENT_STATUS';

export interface PipelineCard {
  stage: PipelineStage;
  entityType: 'LEAD' | 'QUOTATION' | 'WORK_ORDER' | 'INVOICE';
  entityId: string;
  referenceNumber: string;
  title: string;
  clientId: string;
  clientName: string;
  status: string;
  nextAction: string;
  amountInr?: string | null;
  relevantDate?: string | null;
}

export type ScheduleType = 'WORK' | 'SITE_VISIT' | 'DELIVERY';
export type ScheduleStatus = 'PLANNED' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED';

export interface ScheduleRecord {
  id: string;
  companyId: string;
  workOrderId: string;
  orderNumber: string;
  workOrderTitle: string;
  scheduleType: ScheduleType;
  status: ScheduleStatus;
  plannedStart: string;
  plannedEnd?: string | null;
  assignedTo?: string | null;
  locationText?: string | null;
  notes?: string | null;
  rescheduleReason?: string | null;
  rescheduleCount: number;
  version: number;
  createdAt: string;
  updatedAt: string;
  syncState: RecordSyncState;
}

export interface CompletionItemRecord {
  id: string;
  workOrderItemId: string;
  qtyCompleted: string;
}

export interface ChecklistItem {
  label: string;
  done: boolean;
}

export interface CompletionRecord {
  id: string;
  companyId: string;
  workOrderId: string;
  completionDate: string;
  checklist: ChecklistItem[];
  checklistPassed: boolean;
  notes?: string | null;
  evidenceAttachmentId?: string | null;
  recordedBy?: string | null;
  version: number;
  createdAt: string;
  items: CompletionItemRecord[];
  syncState?: RecordSyncState;
}

export interface AttachmentRecord {
  id: string;
  entityType: string;
  entityId: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  createdAt: string;
}

export interface QueuedAttachmentRecord {
  id: string;
  entityType: string;
  entityId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  blob: Blob;
  state: 'PENDING' | 'UPLOADING' | 'FAILED';
  lastError?: string | null;
  createdAt: string;
}

export type InvoiceStatus = 'DRAFT' | 'ISSUED' | 'VOID';
export type DerivedPaymentStatus = 'UNPAID' | 'PARTIAL' | 'PAID' | 'OVERDUE' | 'VOID';

export interface InvoiceItemRecord {
  id: string;
  lineNo: number;
  description: string;
  hsnSac?: string | null;
  qty: string;
  unit: string;
  unitRate: string;
  gstRate: string;
  lineAmount: string;
  taxAmount: string;
  lineTotal: string;
}

export interface InvoiceAllocationSummary {
  allocationId: string;
  paymentId: string;
  paymentReference?: string | null;
  paymentDate: string;
  method: PaymentMethod;
  advance: boolean;
  allocatedAmount: string;
}

export interface InvoiceRecord {
  id: string;
  companyId: string;
  workOrderId: string;
  workOrderNumber: string;
  clientId: string;
  clientName: string;
  invoiceNumber?: string | null;
  status: InvoiceStatus;
  derivedPaymentStatus: DerivedPaymentStatus;
  invoiceDate: string;
  dueDate: string;
  taxMode: TaxMode;
  siteVisitTaxable: boolean;
  subtotalAmount: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  discountAmount: string;
  siteVisitCharges: string;
  totalAmount: string;
  paidAmount: string;
  balanceDue: string;
  notes?: string | null;
  issuedSnapshot?: Record<string, unknown> | null;
  issuedAt?: string | null;
  voidReason?: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  items: InvoiceItemRecord[];
  allocations: InvoiceAllocationSummary[];
  syncState: RecordSyncState;
}

export type PaymentMethod = 'UPI' | 'NEFT_RTGS' | 'BANK_TRANSFER' | 'CHEQUE' | 'CASH';
export type PaymentStatus = 'RECORDED' | 'VOIDED';

export interface PaymentAllocationRecord {
  id: string;
  paymentId: string;
  invoiceId: string;
  invoiceNumber?: string | null;
  allocatedAmount: string;
  allocatedAt: string;
}

export interface PaymentRecord {
  id: string;
  companyId: string;
  clientId: string;
  clientName: string;
  workOrderId?: string | null;
  workOrderNumber?: string | null;
  amount: string;
  allocatedAmount: string;
  unallocatedAmount: string;
  currency: 'INR';
  paymentDate: string;
  method: PaymentMethod;
  referenceNo?: string | null;
  status: PaymentStatus;
  advance: boolean;
  notes?: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  allocations: PaymentAllocationRecord[];
  syncState: RecordSyncState;
}

export interface OutboxOperation {
  operationId: string;
  entityType: SyncEntityType;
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

export type SyncEntityPayload =
  | LeadRecord
  | ClientRecord
  | QuotationRecord
  | WorkOrderRecord
  | ScheduleRecord
  | InvoiceRecord
  | PaymentRecord;

export interface ConflictRecord {
  id: string;
  operationId: string;
  entityType: SyncEntityType;
  entityId: string;
  localVersion: number | null;
  serverVersion: number;
  localEntity: SyncEntityPayload;
  serverEntity: SyncEntityPayload;
  detectedAt: string;
}

export interface SyncMetaRecord {
  key: string;
  value: unknown;
}

export type PurchaseBillType = 'GST' | 'NON_GST';
export type PurchasePaymentStatus = 'PAID' | 'PARTIAL' | 'UNPAID';

export interface PurchaseRecord {
  id: string;
  purchaseNumber: string;
  billType: PurchaseBillType;
  vendorName: string;
  vendorGstin?: string | null;
  billNumber: string;
  purchaseDate: string;
  category: string;
  description: string;
  hsnSac?: string | null;
  taxMode: TaxMode;
  taxableAmount: string;
  gstRate: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  totalAmount: string;
  paymentStatus: PurchasePaymentStatus;
  paymentMethod?: string | null;
  paymentReference?: string | null;
  notes?: string | null;
  hasBillFile: boolean;
  billFileName?: string | null;
  billMimeType?: string | null;
  billSizeBytes?: number | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseSummary {
  totalCount: number;
  gstCount: number;
  nonGstCount: number;
  withBillCount: number;
  totalSpendInr: string;
  gstSpendInr: string;
  nonGstSpendInr: string;
  totalInputGstInr: string;
  unpaidInr: string;
}

export interface PurchaseListResponse {
  summary: PurchaseSummary;
  items: PurchaseRecord[];
}

export type ExpenseStatus = 'PAID' | 'REIMBURSEMENT_PENDING' | 'UNPAID';

export interface ExpenseRecord {
  id: string;
  expenseNumber: string;
  expenseDate: string;
  category: string;
  title: string;
  paidTo?: string | null;
  paidBy?: string | null;
  amount: string;
  gstIncluded: boolean;
  gstAmount: string;
  paymentMethod: string;
  paymentReference?: string | null;
  status: ExpenseStatus;
  notes?: string | null;
  hasReceiptFile: boolean;
  receiptFileName?: string | null;
  receiptMimeType?: string | null;
  receiptSizeBytes?: number | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseSummary {
  totalCount: number;
  withReceiptCount: number;
  totalExpenseInr: string;
  thisMonthExpenseInr: string;
  pendingReimbursementInr: string;
  unpaidInr: string;
  categoryTotals: Record<string, string>;
}

export interface ExpenseListResponse {
  summary: ExpenseSummary;
  items: ExpenseRecord[];
}
