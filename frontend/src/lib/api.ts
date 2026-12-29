import type {
  AttachmentRecord,
  AuthUser,
  ClientTimelineEvent,
  CompanySettings,
  CompleteReportSummary,
  CompletionRecord,
  CsvImportResult,
  DashboardSummary,
  ExpenseListResponse,
  ExpenseRecord,
  ExpenseStatus,
  IntegrationConfigRecord,
  IntegrationProvider,
  InvoiceRecord,
  JobType,
  LeadActivityChannel,
  LeadActivityType,
  LeadRecord,
  LeadSource,
  LeadStage,
  PaymentMethod,
  PaymentRecord,
  PipelineCard,
  PurchaseBillType,
  PurchaseListResponse,
  PurchaseOrderRecord,
  PurchasePaymentStatus,
  PurchaseRecord,
  QuotationRecord,
  ScheduleRecord,
  TaxMode,
  UserRole,
  UserSummary,
  WorkOrderRecord
} from '../types/models';

const API_BASE = ((import.meta as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

export function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function readCookie(name: string): string | null {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = document.cookie.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

async function ensureCsrfToken(): Promise<string | null> {
  let token = readCookie('XSRF-TOKEN');
  if (!token) {
    await fetch(apiUrl('/api/v1/auth/csrf'), { credentials: 'include' });
    token = readCookie('XSRF-TOKEN');
  }
  return token;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const headers = new Headers(options.headers ?? {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const csrf = await ensureCsrfToken();
    if (csrf) {
      headers.set('X-XSRF-TOKEN', csrf);
    }
  }

  const response = await fetch(apiUrl(path), {
    ...options,
    method,
    headers,
    credentials: 'include'
  });

  if (!response.ok) {
    let code = 'HTTP_ERROR';
    let message = `Request failed (${response.status})`;
    try {
      const body = await response.json();
      if (body?.code) code = String(body.code);
      if (body?.detail) message = String(body.detail);
      else if (body?.message) message = String(body.message);
    } catch {
      // keep fallback
    }
    throw new ApiError(response.status, code, message);
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export const authApi = {
  login: (email: string, password: string) =>
    apiRequest<AuthUser>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    }),
  logout: () => apiRequest<{ loggedOut: boolean }>('/api/v1/auth/logout', { method: 'POST' }),
  me: () => apiRequest<AuthUser>('/api/v1/auth/me'),
  changePassword: (currentPassword: string, newPassword: string) =>
    apiRequest<{ changed: boolean }>('/api/v1/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword })
    })
};

export const clientsApi = {
  timeline: (clientId: string) => apiRequest<ClientTimelineEvent[]>(`/api/v1/clients/${clientId}/timeline`)
};

export const settingsApi = {
  get: () => apiRequest<CompanySettings>('/api/v1/settings/company'),
  update: (payload: Omit<CompanySettings, 'companyId' | 'code' | 'updatedAt'>) =>
    apiRequest<CompanySettings>('/api/v1/settings/company', {
      method: 'PATCH',
      body: JSON.stringify(payload)
    })
};

export const usersApi = {
  list: () => apiRequest<UserSummary[]>('/api/v1/users'),
  create: (payload: { email: string; fullName: string; password: string; roles: UserRole[] }) =>
    apiRequest<UserSummary>('/api/v1/users', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  update: (id: string, payload: { version: number; fullName: string; active: boolean; roles: UserRole[] }) =>
    apiRequest<UserSummary>(`/api/v1/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    })
};

export const dashboardApi = {
  summary: (from?: string, to?: string) => {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    const qs = params.toString();
    return apiRequest<DashboardSummary>(`/api/v1/dashboard/summary${qs ? `?${qs}` : ''}`);
  }
};

export const pipelineApi = {
  list: () => apiRequest<PipelineCard[]>('/api/v1/pipeline')
};

export const quotationsApi = {
  issue: (id: string) =>
    apiRequest<QuotationRecord>(`/api/v1/quotations/${id}/issue`, { method: 'POST' }),
  accept: (id: string) =>
    apiRequest<QuotationRecord>(`/api/v1/quotations/${id}/accept`, { method: 'POST' }),
  reject: (id: string, reason?: string) =>
    apiRequest<QuotationRecord>(`/api/v1/quotations/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason ?? null })
    }),
  revise: (id: string) =>
    apiRequest<QuotationRecord>(`/api/v1/quotations/${id}/revise`, { method: 'POST' }),
  convert: (
    id: string,
    payload?: { jobType?: JobType; assignedTo?: string | null; dueDate?: string | null; notes?: string | null }
  ) =>
    apiRequest<WorkOrderRecord>(`/api/v1/quotations/${id}/convert`, {
      method: 'POST',
      body: JSON.stringify(payload ?? {})
    }),
  pdfUrl: (id: string, includeSignatory = true) =>
    apiUrl(`/api/v1/quotations/${id}/pdf?includeSignatory=${includeSignatory}`)
};

export const workOrdersApi = {
  get: (id: string) => apiRequest<WorkOrderRecord>(`/api/v1/work-orders/${id}`),
  addPurchaseOrder: (
    workOrderId: string,
    payload: { poNumber: string; poDate?: string | null; poAmount?: string | null; attachmentId?: string | null; notes?: string | null }
  ) =>
    apiRequest<PurchaseOrderRecord>(`/api/v1/work-orders/${workOrderId}/purchase-orders`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  listCompletions: (workOrderId: string) =>
    apiRequest<CompletionRecord[]>(`/api/v1/work-orders/${workOrderId}/completions`),
  recordCompletion: (
    workOrderId: string,
    payload: {
      id?: string;
      completionDate: string;
      checklist: { label: string; done: boolean }[];
      checklistPassed: boolean;
      notes?: string | null;
      evidenceAttachmentId?: string | null;
      items: { workOrderItemId: string; qtyCompleted: string }[];
    }
  ) =>
    apiRequest<CompletionRecord>(`/api/v1/work-orders/${workOrderId}/completions`, {
      method: 'POST',
      body: JSON.stringify(payload)
    })
};

export const attachmentsApi = {
  list: (entityType: string, entityId: string) =>
    apiRequest<AttachmentRecord[]>(
      `/api/v1/attachments?entityType=${encodeURIComponent(entityType)}&entityId=${encodeURIComponent(entityId)}`
    ),
  upload: async (entityType: string, entityId: string, file: File | Blob, fileName?: string): Promise<AttachmentRecord> => {
    const csrf = await ensureCsrfToken();
    const form = new FormData();
    form.append('entityType', entityType);
    form.append('entityId', entityId);
    form.append('file', file, fileName ?? (file instanceof File ? file.name : 'attachment'));

    const headers = new Headers();
    if (csrf) headers.set('X-XSRF-TOKEN', csrf);

    const res = await fetch(apiUrl('/api/v1/attachments'), {
      method: 'POST',
      headers,
      body: form,
      credentials: 'include'
    });
    if (!res.ok) {
      let code = 'UPLOAD_ERROR';
      let message = `Upload failed (${res.status})`;
      try {
        const body = await res.json();
        if (body?.code) code = String(body.code);
        if (body?.detail) message = String(body.detail);
      } catch {
        // fallback
      }
      throw new ApiError(res.status, code, message);
    }
    return (await res.json()) as AttachmentRecord;
  },
  downloadUrl: (id: string) => apiUrl(`/api/v1/attachments/${id}`)
};

export const schedulesApi = {
  list: (workOrderId?: string) =>
    apiRequest<ScheduleRecord[]>(
      `/api/v1/schedules${workOrderId ? `?workOrderId=${encodeURIComponent(workOrderId)}` : ''}`
    )
};

export const invoicesApi = {
  get: (id: string) => apiRequest<InvoiceRecord>(`/api/v1/invoices/${id}`),
  create: (payload: {
    workOrderId: string;
    invoiceDate?: string;
    dueDate?: string;
    taxMode?: TaxMode;
    notes?: string;
  }) =>
    apiRequest<InvoiceRecord>('/api/v1/invoices', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  finalize: (id: string) => apiRequest<InvoiceRecord>(`/api/v1/invoices/${id}/finalize`, { method: 'POST' }),
  voidInvoice: (id: string, version: number, reason: string) =>
    apiRequest<InvoiceRecord>(`/api/v1/invoices/${id}/void`, {
      method: 'POST',
      body: JSON.stringify({ version, reason })
    }),
  pdfUrl: (id: string, includeSignatory = true) =>
    apiUrl(`/api/v1/invoices/${id}/pdf?includeSignatory=${includeSignatory}`)
};

export const leadsApi = {
  list: (params?: { stage?: LeadStage; source?: LeadSource; search?: string }) => {
    const qs = new URLSearchParams();
    if (params?.stage) qs.set('stage', params.stage);
    if (params?.source) qs.set('source', params.source);
    if (params?.search) qs.set('search', params.search);
    const s = qs.toString();
    return apiRequest<LeadRecord[]>(`/api/v1/leads${s ? `?${s}` : ''}`);
  },
  get: (id: string) => apiRequest<LeadRecord>(`/api/v1/leads/${id}`),
  create: (payload: {
    id?: string;
    title: string;
    companyName?: string | null;
    contactName: string;
    contactPhone?: string | null;
    contactEmail?: string | null;
    source?: LeadSource;
    stage?: LeadStage;
    clientId?: string | null;
    nextFollowUpAt?: string | null;
    estimatedValueInr?: string | null;
    notes?: string | null;
  }) =>
    apiRequest<LeadRecord>('/api/v1/leads', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  update: (
    id: string,
    payload: {
      version: number;
      title?: string;
      companyName?: string | null;
      contactName?: string;
      contactPhone?: string | null;
      contactEmail?: string | null;
      source?: LeadSource;
      stage?: LeadStage;
      clientId?: string | null;
      quotationId?: string | null;
      workOrderId?: string | null;
      lostReason?: string | null;
      nextFollowUpAt?: string | null;
      estimatedValueInr?: string | null;
      notes?: string | null;
    }
  ) =>
    apiRequest<LeadRecord>(`/api/v1/leads/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }),
  addActivity: (
    leadId: string,
    payload: {
      activityType: LeadActivityType;
      channel?: LeadActivityChannel;
      subject: string;
      notes?: string | null;
      scheduledAt?: string | null;
      meetingLocation?: string | null;
      completedNow?: boolean;
    }
  ) =>
    apiRequest<LeadRecord>(`/api/v1/leads/${leadId}/activities`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  promoteToClient: (leadId: string) =>
    apiRequest<LeadRecord>(`/api/v1/leads/${leadId}/promote-client`, { method: 'POST' })
};

export const integrationsApi = {
  listConfigs: () => apiRequest<IntegrationConfigRecord[]>('/api/v1/integrations/configs'),
  updateConfig: (
    provider: IntegrationProvider,
    payload: { enabled: boolean; config?: Record<string, string>; rotateToken?: boolean }
  ) =>
    apiRequest<IntegrationConfigRecord>(`/api/v1/integrations/configs/${provider}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }),
  exportClientsCsvUrl: () => apiUrl('/api/v1/integrations/export/clients.csv'),
  importClientsCsv: async (file: File): Promise<CsvImportResult> => {
    const csrf = await ensureCsrfToken();
    const form = new FormData();
    form.append('file', file);
    const headers = new Headers();
    if (csrf) headers.set('X-XSRF-TOKEN', csrf);
    const res = await fetch(apiUrl('/api/v1/integrations/import/clients'), {
      method: 'POST',
      headers,
      body: form,
      credentials: 'include'
    });
    if (!res.ok) throw new ApiError(res.status, 'IMPORT_ERROR', `CSV import failed (${res.status})`);
    return (await res.json()) as CsvImportResult;
  },
  importLeadsCsv: async (file: File, source?: LeadSource): Promise<CsvImportResult> => {
    const csrf = await ensureCsrfToken();
    const form = new FormData();
    form.append('file', file);
    if (source) form.append('source', source);
    const headers = new Headers();
    if (csrf) headers.set('X-XSRF-TOKEN', csrf);
    const res = await fetch(apiUrl('/api/v1/integrations/import/leads'), {
      method: 'POST',
      headers,
      body: form,
      credentials: 'include'
    });
    if (!res.ok) throw new ApiError(res.status, 'IMPORT_ERROR', `Lead CSV import failed (${res.status})`);
    return (await res.json()) as CsvImportResult;
  }
};

export const reportsApi = {
  complete: (from?: string, to?: string) => {
    const qs = new URLSearchParams();
    if (from) qs.set('from', from);
    if (to) qs.set('to', to);
    const s = qs.toString();
    return apiRequest<CompleteReportSummary>(`/api/v1/reports/complete${s ? `?${s}` : ''}`);
  },
  completeCsvUrl: (from?: string, to?: string) => {
    const qs = new URLSearchParams();
    if (from) qs.set('from', from);
    if (to) qs.set('to', to);
    const s = qs.toString();
    return apiUrl(`/api/v1/reports/complete.csv${s ? `?${s}` : ''}`);
  }
};

export const paymentsApi = {
  list: (clientId?: string) =>
    apiRequest<PaymentRecord[]>(
      `/api/v1/payments${clientId ? `?clientId=${encodeURIComponent(clientId)}` : ''}`
    ),
  record: (payload: {
    id?: string;
    clientId: string;
    workOrderId?: string | null;
    amount: string;
    paymentDate: string;
    method: PaymentMethod;
    referenceNo?: string | null;
    advance: boolean;
    notes?: string | null;
    allocateInvoiceId?: string | null;
  }) =>
    apiRequest<PaymentRecord>('/api/v1/payments', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  allocate: (paymentId: string, invoiceId: string, allocatedAmount: string) =>
    apiRequest<PaymentRecord>(`/api/v1/payments/${paymentId}/allocate`, {
      method: 'POST',
      body: JSON.stringify({ invoiceId, allocatedAmount })
    }),
  voidPayment: (paymentId: string, version: number, reason: string) =>
    apiRequest<PaymentRecord>(`/api/v1/payments/${paymentId}/void`, {
      method: 'POST',
      body: JSON.stringify({ version, reason })
    })
};

export interface PurchaseUpsertPayload {
  billType: PurchaseBillType;
  vendorName: string;
  vendorGstin?: string | null;
  billNumber: string;
  purchaseDate: string;
  category?: string;
  description: string;
  hsnSac?: string | null;
  taxMode?: TaxMode;
  taxableAmount: string;
  gstRate: string;
  paymentStatus: PurchasePaymentStatus;
  paymentMethod?: string | null;
  paymentReference?: string | null;
  notes?: string | null;
}

export const purchasesApi = {
  list: (params?: {
    billType?: PurchaseBillType | 'ALL';
    paymentStatus?: PurchasePaymentStatus | 'ALL';
    from?: string;
    to?: string;
    search?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.billType && params.billType !== 'ALL') qs.set('billType', params.billType);
    if (params?.paymentStatus && params.paymentStatus !== 'ALL') {
      qs.set('paymentStatus', params.paymentStatus);
    }
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    if (params?.search?.trim()) qs.set('search', params.search.trim());
    const s = qs.toString();
    return apiRequest<PurchaseListResponse>(`/api/v1/purchases${s ? `?${s}` : ''}`);
  },
  create: (payload: PurchaseUpsertPayload) =>
    apiRequest<PurchaseRecord>('/api/v1/purchases', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  update: (id: string, payload: PurchaseUpsertPayload & { version: number }) =>
    apiRequest<PurchaseRecord>(`/api/v1/purchases/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }),
  uploadBill: async (id: string, file: File): Promise<PurchaseRecord> => {
    const csrf = await ensureCsrfToken();
    const form = new FormData();
    form.append('file', file);
    const headers = new Headers();
    if (csrf) headers.set('X-XSRF-TOKEN', csrf);
    const res = await fetch(apiUrl(`/api/v1/purchases/${id}/bill`), {
      method: 'POST',
      headers,
      body: form,
      credentials: 'include'
    });
    if (!res.ok) {
      let msg = `Bill upload failed (${res.status})`;
      try {
        const body = await res.json();
        if (body?.detail) msg = String(body.detail);
        else if (body?.message) msg = String(body.message);
      } catch {
        // ignore parse failure
      }
      throw new ApiError(res.status, 'PURCHASE_BILL_UPLOAD_FAILED', msg);
    }
    return (await res.json()) as PurchaseRecord;
  },
  billUrl: (id: string) => apiUrl(`/api/v1/purchases/${id}/bill`),
  exportCsvUrl: (params?: {
    billType?: PurchaseBillType | 'ALL';
    paymentStatus?: PurchasePaymentStatus | 'ALL';
    from?: string;
    to?: string;
    search?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.billType && params.billType !== 'ALL') qs.set('billType', params.billType);
    if (params?.paymentStatus && params.paymentStatus !== 'ALL') {
      qs.set('paymentStatus', params.paymentStatus);
    }
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    if (params?.search?.trim()) qs.set('search', params.search.trim());
    const s = qs.toString();
    return apiUrl(`/api/v1/purchases/export.csv${s ? `?${s}` : ''}`);
  },
  remove: (id: string) =>
    apiRequest<void>(`/api/v1/purchases/${id}`, {
      method: 'DELETE'
    })
};

export interface ExpenseUpsertPayload {
  expenseDate: string;
  category: string;
  title: string;
  paidTo?: string | null;
  paidBy?: string | null;
  amount: string;
  gstIncluded: boolean;
  gstAmount?: string | null;
  paymentMethod?: string | null;
  paymentReference?: string | null;
  status: ExpenseStatus;
  notes?: string | null;
}

export const expensesApi = {
  list: (params?: {
    category?: string | 'ALL';
    status?: ExpenseStatus | 'ALL';
    from?: string;
    to?: string;
    search?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.category && params.category !== 'ALL') qs.set('category', params.category);
    if (params?.status && params.status !== 'ALL') qs.set('status', params.status);
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    if (params?.search?.trim()) qs.set('search', params.search.trim());
    const s = qs.toString();
    return apiRequest<ExpenseListResponse>(`/api/v1/expenses${s ? `?${s}` : ''}`);
  },
  create: (payload: ExpenseUpsertPayload) =>
    apiRequest<ExpenseRecord>('/api/v1/expenses', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  update: (id: string, payload: ExpenseUpsertPayload & { version: number }) =>
    apiRequest<ExpenseRecord>(`/api/v1/expenses/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }),
  uploadReceipt: async (id: string, file: File): Promise<ExpenseRecord> => {
    const csrf = await ensureCsrfToken();
    const form = new FormData();
    form.append('file', file);
    const headers = new Headers();
    if (csrf) headers.set('X-XSRF-TOKEN', csrf);
    const res = await fetch(apiUrl(`/api/v1/expenses/${id}/receipt`), {
      method: 'POST',
      headers,
      body: form,
      credentials: 'include'
    });
    if (!res.ok) {
      let msg = `Receipt upload failed (${res.status})`;
      try {
        const body = await res.json();
        if (body?.detail) msg = String(body.detail);
        else if (body?.message) msg = String(body.message);
      } catch {
        // ignore parse failure
      }
      throw new ApiError(res.status, 'EXPENSE_RECEIPT_UPLOAD_FAILED', msg);
    }
    return (await res.json()) as ExpenseRecord;
  },
  receiptUrl: (id: string) => apiUrl(`/api/v1/expenses/${id}/receipt`),
  exportCsvUrl: (params?: {
    category?: string | 'ALL';
    status?: ExpenseStatus | 'ALL';
    from?: string;
    to?: string;
    search?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.category && params.category !== 'ALL') qs.set('category', params.category);
    if (params?.status && params.status !== 'ALL') qs.set('status', params.status);
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    if (params?.search?.trim()) qs.set('search', params.search.trim());
    const s = qs.toString();
    return apiUrl(`/api/v1/expenses/export.csv${s ? `?${s}` : ''}`);
  },
  remove: (id: string) =>
    apiRequest<void>(`/api/v1/expenses/${id}`, {
      method: 'DELETE'
    })
};
