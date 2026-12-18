import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Archive,
  ArrowLeft,
  Clock,
  Edit3,
  MapPin,
  Plus,
  Search,
  Trash2,
  UserPlus,
  X
} from 'lucide-react';
import { useAuth } from '../../app/AuthContext';
import { Breadcrumbs } from '../../components/Breadcrumbs';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { clientsApi } from '../../lib/api';
import { generateUuid } from '../../lib/uuid';
import { clientInputSchema } from '../../lib/validation';
import {
  archiveClientOffline,
  createClientOffline,
  updateClientOffline
} from '../../offline/clientRepo';
import type {
  AddressRecord,
  ClientRecord,
  ClientStatus,
  ClientTimelineEvent,
  ContactRecord,
  RecordSyncState
} from '../../types/models';

const SYNC_PILL_STYLE: Record<RecordSyncState, string> = {
  SYNCED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  PENDING: 'bg-amber-50 text-amber-800 border-amber-200',
  SYNCING: 'bg-sky-50 text-sky-800 border-sky-200',
  FAILED: 'bg-red-50 text-red-800 border-red-200',
  CONFLICT: 'bg-red-100 text-red-900 border-red-300'
};

interface ClientsPageProps {
  externalSearch: string;
  onExternalSearchChange: (value: string) => void;
  quickCreateSignal: number;
}

export function ClientsPage({
  externalSearch,
  onExternalSearchChange,
  quickCreateSignal
}: ClientsPageProps) {
  const { user, db, coordinator, offlineMode } = useAuth();
  const [statusFilter, setStatusFilter] = useState<'ALL' | ClientStatus>('ACTIVE');
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [timeline, setTimeline] = useState<ClientTimelineEvent[]>([]);
  const [timelineLoading, setTimelineLoading] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<ClientRecord | null>(null);
  const [dirty, setDirty] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<ClientRecord | null>(null);

  const [name, setName] = useState('');
  const [gstin, setGstin] = useState('');
  const [stateCode, setStateCode] = useState('');
  const [notes, setNotes] = useState('');
  const [contacts, setContacts] = useState<ContactRecord[]>([]);
  const [addresses, setAddresses] = useState<AddressRecord[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const canWrite = Boolean(user?.roles.includes('ADMIN') || user?.roles.includes('SALES'));

  const clients =
    useLiveQuery(async () => {
      if (!db) return [];
      return db.clients.orderBy('name').toArray();
    }, [db]) ?? [];

  const selectedClient = useMemo(
    () => clients.find((c) => c.id === selectedClientId) ?? null,
    [clients, selectedClientId]
  );

  const pendingOpsForSelected =
    useLiveQuery(async () => {
      if (!db || !selectedClientId) return [];
      return db.outbox.where('entityId').equals(selectedClientId).toArray();
    }, [db, selectedClientId]) ?? [];

  useEffect(() => {
    if (quickCreateSignal > 0 && canWrite) {
      openCreate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quickCreateSignal]);

  useEffect(() => {
    if (!selectedClientId) {
      setTimeline([]);
      return;
    }
    let active = true;
    const loadTimeline = async () => {
      setTimelineLoading(true);
      try {
        const events = await clientsApi.timeline(selectedClientId);
        if (active) setTimeline(events);
      } catch {
        if (active) setTimeline([]);
      } finally {
        if (active) setTimelineLoading(false);
      }
    };
    void loadTimeline();
    return () => {
      active = false;
    };
  }, [selectedClientId, selectedClient?.version, selectedClient?.syncState]);

  const filtered = useMemo(() => {
    const q = externalSearch.trim().toLowerCase();
    return clients.filter((c) => {
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.gstin ?? '').toLowerCase().includes(q) ||
        c.contacts.some((ct) => ct.name.toLowerCase().includes(q)) ||
        c.addresses.some((a) => (a.city ?? '').toLowerCase().includes(q))
      );
    });
  }, [clients, externalSearch, statusFilter]);

  function openCreate() {
    setEditing(null);
    setName('');
    setGstin('');
    setStateCode('');
    setNotes('');
    setContacts([{ id: generateUuid(), name: '', designation: '', email: '', phone: '', isPrimary: true }]);
    setAddresses([
      {
        id: generateUuid(),
        addressType: 'BOTH',
        line1: '',
        line2: '',
        city: '',
        state: '',
        stateCode: '',
        pincode: '',
        isDefault: true
      }
    ]);
    setFieldErrors({});
    setDirty(false);
    setShowForm(true);
  }

  function openEdit(client: ClientRecord) {
    setEditing(client);
    setName(client.name);
    setGstin(client.gstin ?? '');
    setStateCode(client.stateCode ?? '');
    setNotes(client.notes ?? '');
    setContacts(
      client.contacts.length > 0
        ? client.contacts.map((c) => ({ ...c }))
        : [{ id: generateUuid(), name: '', designation: '', email: '', phone: '', isPrimary: true }]
    );
    setAddresses(
      client.addresses.length > 0
        ? client.addresses.map((a) => ({ ...a }))
        : [
            {
              id: generateUuid(),
              addressType: 'BOTH',
              line1: '',
              line2: '',
              city: '',
              state: '',
              stateCode: '',
              pincode: '',
              isDefault: true
            }
          ]
    );
    setFieldErrors({});
    setDirty(false);
    setShowForm(true);
  }

  const requestCloseForm = () => {
    if (dirty) {
      setConfirmDiscardOpen(true);
    } else {
      setShowForm(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!db || !user) return;

    const cleanContacts = contacts.filter(
      (c) => c.name.trim() || (c.email ?? '').trim() || (c.phone ?? '').trim()
    );
    const cleanAddresses = addresses.filter(
      (a) => a.line1.trim() || (a.city ?? '').trim() || (a.pincode ?? '').trim()
    );

    const parsed = clientInputSchema.safeParse({
      name,
      gstin,
      stateCode,
      notes,
      contacts: cleanContacts.map((c) => ({
        ...c,
        designation: c.designation ?? '',
        email: c.email ?? '',
        phone: c.phone ?? ''
      })),
      addresses: cleanAddresses.map((a) => ({
        ...a,
        line2: a.line2 ?? '',
        city: a.city ?? '',
        state: a.state ?? '',
        stateCode: a.stateCode ?? '',
        pincode: a.pincode ?? ''
      }))
    });

    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.join('.');
        if (!errs[key]) errs[key] = issue.message;
      }
      setFieldErrors(errs);
      return;
    }

    const validData = parsed.data;
    const payload = {
      name: validData.name,
      gstin: validData.gstin || '',
      stateCode: validData.stateCode || '',
      notes: validData.notes || '',
      contacts: validData.contacts,
      addresses: validData.addresses
    };

    if (editing) {
      await updateClientOffline(db, editing.id, payload);
    } else {
      await createClientOffline(db, user.companyId, payload);
    }

    setShowForm(false);
    setDirty(false);
    void coordinator?.syncNow();
  };

  const confirmArchive = async () => {
    if (!db || !archiveTarget) return;
    await archiveClientOffline(db, archiveTarget.id);
    setArchiveTarget(null);
    void coordinator?.syncNow();
  };

  return (
    <div className="space-y-4">
      <Breadcrumbs
        items={
          selectedClient
            ? [
                { label: 'Clients', onClick: () => setSelectedClientId(null) },
                { label: selectedClient.name }
              ]
            : [{ label: 'Clients' }]
        }
      />

      {/* Form Modal/Panel */}
      {showForm && (
        <form
          onSubmit={(e) => void handleSave(e)}
          noValidate
          className="rounded-xl border border-brand-gold/60 bg-white p-4 sm:p-5 shadow-sm space-y-5"
          data-testid="client-form"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-base font-semibold text-brand-navy">
              {editing ? `Edit Client (v${editing.version})` : 'Add New Client'}
            </h2>
            <button
              type="button"
              onClick={requestCloseForm}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              aria-label="Close form"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Core Identity */}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-slate-700 sm:col-span-2">
              Company / Client Name *
              <input
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setDirty(true);
                }}
                data-testid="client-name-input"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
              {fieldErrors.name && (
                <span className="mt-1 block text-xs text-red-600">{fieldErrors.name}</span>
              )}
            </label>

            <label className="block text-xs font-medium text-slate-700">
              GSTIN (optional)
              <input
                value={gstin}
                onChange={(e) => {
                  setGstin(e.target.value.toUpperCase());
                  setDirty(true);
                }}
                maxLength={15}
                placeholder="07ABCDE1234F1Z5"
                data-testid="client-gstin-input"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
              {fieldErrors.gstin && (
                <span className="mt-1 block text-xs text-red-600">{fieldErrors.gstin}</span>
              )}
            </label>

            <label className="block text-xs font-medium text-slate-700">
              State Code (2 digits)
              <input
                value={stateCode}
                onChange={(e) => {
                  setStateCode(e.target.value);
                  setDirty(true);
                }}
                maxLength={2}
                placeholder="07"
                data-testid="client-state-input"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
              {fieldErrors.stateCode && (
                <span className="mt-1 block text-xs text-red-600">{fieldErrors.stateCode}</span>
              )}
            </label>
          </div>

          {/* Contacts Section */}
          <div className="space-y-2 border-t border-slate-100 pt-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-brand-navy">
                Contacts ({contacts.length})
              </h3>
              <button
                type="button"
                onClick={() => {
                  setDirty(true);
                  setContacts((prev) => [
                    ...prev,
                    {
                      id: generateUuid(),
                      name: '',
                      designation: '',
                      email: '',
                      phone: '',
                      isPrimary: prev.length === 0
                    }
                  ]);
                }}
                data-testid="add-contact-btn"
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium hover:bg-slate-50"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Add Contact
              </button>
            </div>

            {contacts.map((contact, idx) => (
              <div
                key={contact.id}
                className="grid gap-2 rounded-lg border border-slate-200 bg-brand-ivory/40 p-3 sm:grid-cols-4"
              >
                <label className="block text-[11px] font-medium text-slate-700">
                  Name
                  <input
                    value={contact.name}
                    onChange={(e) => {
                      setDirty(true);
                      const val = e.target.value;
                      setContacts((prev) =>
                        prev.map((c, i) => (i === idx ? { ...c, name: val } : c))
                      );
                    }}
                    placeholder="Contact person"
                    data-testid={`contact-name-${idx}`}
                    className="mt-1 min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs"
                  />
                  {fieldErrors[`contacts.${idx}.name`] && (
                    <span className="mt-0.5 block text-[11px] text-red-600">
                      {fieldErrors[`contacts.${idx}.name`]}
                    </span>
                  )}
                </label>

                <label className="block text-[11px] font-medium text-slate-700">
                  Designation
                  <input
                    value={contact.designation ?? ''}
                    onChange={(e) => {
                      setDirty(true);
                      const val = e.target.value;
                      setContacts((prev) =>
                        prev.map((c, i) => (i === idx ? { ...c, designation: val } : c))
                      );
                    }}
                    placeholder="QA / Purchase"
                    className="mt-1 min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs"
                  />
                </label>

                <label className="block text-[11px] font-medium text-slate-700">
                  Phone
                  <input
                    value={contact.phone ?? ''}
                    onChange={(e) => {
                      setDirty(true);
                      const val = e.target.value;
                      setContacts((prev) =>
                        prev.map((c, i) => (i === idx ? { ...c, phone: val } : c))
                      );
                    }}
                    placeholder="+91 ..."
                    className="mt-1 min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs"
                  />
                </label>

                <div className="flex items-end gap-1.5">
                  <label className="block flex-1 text-[11px] font-medium text-slate-700">
                    Email
                    <input
                      type="email"
                      value={contact.email ?? ''}
                      onChange={(e) => {
                        setDirty(true);
                        const val = e.target.value;
                        setContacts((prev) =>
                          prev.map((c, i) => (i === idx ? { ...c, email: val } : c))
                        );
                      }}
                      className="mt-1 min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs"
                    />
                    {fieldErrors[`contacts.${idx}.email`] && (
                      <span className="mt-0.5 block text-[11px] text-red-600">
                        {fieldErrors[`contacts.${idx}.email`]}
                      </span>
                    )}
                  </label>
                  {contacts.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        setDirty(true);
                        setContacts((prev) => prev.filter((_, i) => i !== idx));
                      }}
                      aria-label="Remove contact"
                      className="mb-0.5 rounded-md p-2 text-slate-500 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Addresses Section */}
          <div className="space-y-2 border-t border-slate-100 pt-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-brand-navy">
                Addresses ({addresses.length})
              </h3>
              <button
                type="button"
                onClick={() => {
                  setDirty(true);
                  setAddresses((prev) => [
                    ...prev,
                    {
                      id: generateUuid(),
                      addressType: 'SERVICE',
                      line1: '',
                      line2: '',
                      city: '',
                      state: '',
                      stateCode: '',
                      pincode: '',
                      isDefault: prev.length === 0
                    }
                  ]);
                }}
                data-testid="add-address-btn"
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium hover:bg-slate-50"
              >
                <MapPin className="h-3.5 w-3.5" />
                Add Address
              </button>
            </div>

            {addresses.map((addr, idx) => (
              <div
                key={addr.id}
                className="grid gap-2 rounded-lg border border-slate-200 bg-brand-ivory/40 p-3 sm:grid-cols-4"
              >
                <label className="block text-[11px] font-medium text-slate-700">
                  Type
                  <select
                    value={addr.addressType}
                    onChange={(e) => {
                      setDirty(true);
                      const val = e.target.value as AddressRecord['addressType'];
                      setAddresses((prev) =>
                        prev.map((a, i) => (i === idx ? { ...a, addressType: val } : a))
                      );
                    }}
                    className="mt-1 min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-2 text-xs"
                  >
                    <option value="BOTH">Billing & Service</option>
                    <option value="BILLING">Billing</option>
                    <option value="SERVICE">Service Site</option>
                  </select>
                </label>

                <label className="block text-[11px] font-medium text-slate-700 sm:col-span-2">
                  Address Line 1
                  <input
                    value={addr.line1}
                    onChange={(e) => {
                      setDirty(true);
                      const val = e.target.value;
                      setAddresses((prev) =>
                        prev.map((a, i) => (i === idx ? { ...a, line1: val } : a))
                      );
                    }}
                    data-testid={`address-line1-${idx}`}
                    className="mt-1 min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs"
                  />
                  {fieldErrors[`addresses.${idx}.line1`] && (
                    <span className="mt-0.5 block text-[11px] text-red-600">
                      {fieldErrors[`addresses.${idx}.line1`]}
                    </span>
                  )}
                </label>

                <div className="flex items-end gap-1.5">
                  <label className="block flex-1 text-[11px] font-medium text-slate-700">
                    City
                    <input
                      value={addr.city ?? ''}
                      onChange={(e) => {
                        setDirty(true);
                        const val = e.target.value;
                        setAddresses((prev) =>
                          prev.map((a, i) => (i === idx ? { ...a, city: val } : a))
                        );
                      }}
                      className="mt-1 min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs"
                    />
                  </label>
                  {addresses.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        setDirty(true);
                        setAddresses((prev) => prev.filter((_, i) => i !== idx));
                      }}
                      aria-label="Remove address"
                      className="mb-0.5 rounded-md p-2 text-slate-500 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <label className="block text-xs font-medium text-slate-700">
            Notes
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => {
                setNotes(e.target.value);
                setDirty(true);
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-sm"
            />
          </label>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={requestCloseForm}
              className="min-h-[44px] rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="save-client-btn"
              className="min-h-[44px] rounded-lg bg-brand-navy px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800"
            >
              Save Client
            </button>
          </div>
        </form>
      )}

      {/* Client 360 Detail View */}
      {selectedClient && !showForm && (
        <section
          className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-5"
          data-testid="client-detail-view"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => setSelectedClientId(null)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-navy hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Clients
              </button>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <h2 className="text-lg font-bold text-brand-navy">{selectedClient.name}</h2>
                <span
                  className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                    SYNC_PILL_STYLE[selectedClient.syncState]
                  }`}
                >
                  {selectedClient.syncState}
                </span>
                <span className="text-xs text-brand-muted">v{selectedClient.version}</span>
              </div>
              <p className="text-xs text-brand-muted">
                {selectedClient.gstin ? `GSTIN: ${selectedClient.gstin}` : 'No GSTIN'} ·{' '}
                {selectedClient.stateCode ? `State Code: ${selectedClient.stateCode}` : 'No state code'}
              </p>
            </div>

            {canWrite && selectedClient.status === 'ACTIVE' && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openEdit(selectedClient)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-50"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => setArchiveTarget(selectedClient)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                >
                  <Archive className="h-3.5 w-3.5" />
                  Archive
                </button>
              </div>
            )}
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-brand-muted">
                Contacts ({selectedClient.contacts.length})
              </h3>
              {selectedClient.contacts.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">No contacts recorded.</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {selectedClient.contacts.map((c) => (
                    <li key={c.id} className="rounded-lg border border-slate-200 p-3 text-xs">
                      <div className="font-semibold text-brand-navy">
                        {c.name} {c.designation ? `· ${c.designation}` : ''}
                      </div>
                      <div className="mt-1 text-slate-600">
                        {c.phone || 'No phone'} · {c.email || 'No email'}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-brand-muted">
                Addresses ({selectedClient.addresses.length})
              </h3>
              {selectedClient.addresses.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">No addresses recorded.</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {selectedClient.addresses.map((a) => (
                    <li key={a.id} className="rounded-lg border border-slate-200 p-3 text-xs">
                      <div className="font-semibold text-brand-navy">{a.addressType}</div>
                      <div className="mt-1 text-slate-600">
                        {a.line1}
                        {a.city ? `, ${a.city}` : ''}
                        {a.state ? `, ${a.state}` : ''}
                        {a.pincode ? ` - ${a.pincode}` : ''}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {selectedClient.notes && (
            <div className="rounded-lg bg-brand-ivory p-3 text-xs text-brand-ink">
              <span className="font-semibold">Notes: </span>
              {selectedClient.notes}
            </div>
          )}

          {/* Client 360 Timeline */}
          <div className="border-t border-slate-100 pt-4">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-brand-goldDark" />
              <h3 className="text-sm font-semibold text-brand-navy">Client Timeline</h3>
            </div>

            {pendingOpsForSelected.length > 0 && (
              <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                {pendingOpsForSelected.length} local queued change(s) pending server sync.
              </div>
            )}

            {timelineLoading ? (
              <p className="mt-3 text-xs text-brand-muted">Loading server timeline...</p>
            ) : timeline.length === 0 ? (
              <p className="mt-3 text-xs text-brand-muted">
                {offlineMode
                  ? 'Offline mode — server timeline appears when connected.'
                  : 'No server timeline events yet.'}
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100">
                {timeline.map((ev) => (
                  <li key={ev.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
                    <span className="font-medium text-brand-navy">{ev.action}</span>
                    <time className="text-[11px] text-slate-400">
                      {new Date(ev.createdAt).toLocaleString()}
                    </time>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      {/* Client Directory List */}
      {!selectedClient && (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={externalSearch}
                onChange={(e) => onExternalSearchChange(e.target.value)}
                placeholder="Search clients by name, GSTIN, contact, or city..."
                aria-label="Search clients"
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm"
              />
            </div>

            <div className="flex items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | ClientStatus)}
                aria-label="Filter client status"
                className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="ACTIVE">Active</option>
                <option value="ARCHIVED">Archived</option>
                <option value="ALL">All</option>
              </select>

              {canWrite && (
                <button
                  type="button"
                  onClick={openCreate}
                  data-testid="new-client-btn"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-brand-navy px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
                >
                  <Plus className="h-4 w-4 text-brand-gold" />
                  New Client
                </button>
              )}
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <p className="text-sm font-medium text-brand-navy">No matching clients found</p>
              <p className="mt-1 text-xs text-brand-muted">
                {canWrite
                  ? 'Add a client to start creating quotations and service orders. Works offline too.'
                  : 'No client records match your search filter.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filtered.map((client) => (
                <article
                  key={client.id}
                  data-testid={`client-card-${client.name}`}
                  className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedClientId(client.id)}
                          className="truncate text-left text-base font-semibold text-brand-navy hover:underline"
                        >
                          {client.name}
                        </button>
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                            SYNC_PILL_STYLE[client.syncState]
                          }`}
                        >
                          {client.syncState}
                        </span>
                        {client.status === 'ARCHIVED' && (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                            ARCHIVED
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-brand-muted">
                        <span>v{client.version}</span>
                        {client.gstin && <span>GSTIN: {client.gstin}</span>}
                        {client.contacts[0] && (
                          <span>
                            Contact: {client.contacts[0].name}
                            {client.contacts[0].phone ? ` (${client.contacts[0].phone})` : ''}
                          </span>
                        )}
                        {client.addresses[0]?.city && <span>{client.addresses[0].city}</span>}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedClientId(client.id)}
                        className="inline-flex min-h-[40px] items-center rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-brand-navy hover:bg-slate-50"
                      >
                        Timeline
                      </button>
                      {canWrite && client.status === 'ACTIVE' && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEdit(client)}
                            data-testid={`edit-client-${client.name}`}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setArchiveTarget(client)}
                            data-testid={`archive-client-${client.name}`}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Archive className="h-3.5 w-3.5" />
                            Archive
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={confirmDiscardOpen}
        title="Discard unsaved changes?"
        description="You have unsaved edits in this client form. Closing now will lose those edits."
        confirmLabel="Discard Edits"
        tone="danger"
        onCancel={() => setConfirmDiscardOpen(false)}
        onConfirm={() => {
          setConfirmDiscardOpen(false);
          setDirty(false);
          setShowForm(false);
        }}
      />

      <ConfirmDialog
        open={archiveTarget !== null}
        title="Archive Client"
        description={`Archive "${archiveTarget?.name ?? ''}"? Historical quotations, orders, and invoices linked to this client remain preserved.`}
        confirmLabel="Archive Client"
        tone="danger"
        onCancel={() => setArchiveTarget(null)}
        onConfirm={() => void confirmArchive()}
      />
    </div>
  );
}
