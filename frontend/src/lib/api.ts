import type {
  AttachmentRecord,
  AuthUser,
  ClientTimelineEvent,
  CompanySettings,
  CompletionRecord,
  DashboardSummary,
  InvoiceRecord,
  JobType,
  PaymentMethod,
  PaymentRecord,
  PipelineCard,
  PurchaseOrderRecord,
  QuotationRecord,
  ScheduleRecord,
  UserRole,
  UserSummary,
  WorkOrderRecord
} from '../types/models';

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
    await fetch('/api/v1/auth/csrf', { credentials: 'include' });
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

  const response = await fetch(path, {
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
  pdfUrl: (id: string) => `/api/v1/quotations/${id}/pdf`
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

    const res = await fetch('/api/v1/attachments', {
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
  downloadUrl: (id: string) => `/api/v1/attachments/${id}`
};

export const schedulesApi = {
  list: (workOrderId?: string) =>
    apiRequest<ScheduleRecord[]>(
      `/api/v1/schedules${workOrderId ? `?workOrderId=${encodeURIComponent(workOrderId)}` : ''}`
    )
};

export const invoicesApi = {
  finalize: (id: string) => apiRequest<InvoiceRecord>(`/api/v1/invoices/${id}/finalize`, { method: 'POST' }),
  voidInvoice: (id: string, version: number, reason: string) =>
    apiRequest<InvoiceRecord>(`/api/v1/invoices/${id}/void`, {
      method: 'POST',
      body: JSON.stringify({ version, reason })
    }),
  pdfUrl: (id: string) => `/api/v1/invoices/${id}/pdf`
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
