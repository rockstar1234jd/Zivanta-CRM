import { FormEvent, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Archive, Edit3, Plus, Search, X } from 'lucide-react';
import { useAuth } from '../../app/AuthContext';
import {
  archiveClientOffline,
  createClientOffline,
  updateClientOffline
} from '../../offline/clientRepo';
import { generateUuid } from '../../lib/uuid';
import type { ClientRecord, ClientStatus, RecordSyncState } from '../../types/models';

const SYNC_PILL_STYLE: Record<RecordSyncState, string> = {
  SYNCED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  PENDING: 'bg-amber-50 text-amber-800 border-amber-200',
  SYNCING: 'bg-sky-50 text-sky-800 border-sky-200',
  FAILED: 'bg-red-50 text-red-800 border-red-200',
  CONFLICT: 'bg-red-100 text-red-900 border-red-300'
};

export function ClientsPage() {
  const { user, db, coordinator } = useAuth();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ClientStatus>('ACTIVE');
  const [editing, setEditing] = useState<ClientRecord | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [name, setName] = useState('');
  const [gstin, setGstin] = useState('');
  const [stateCode, setStateCode] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [addressLine1, setAddressLine1] = useState('');
  const [city, setCity] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const canWrite = user?.roles.includes('ADMIN') || user?.roles.includes('SALES');

  const clients =
    useLiveQuery(async () => {
      if (!db) return [];
      return db.clients.orderBy('name').toArray();
    }, [db]) ?? [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients.filter((c) => {
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.gstin ?? '').toLowerCase().includes(q) ||
        c.contacts.some((ct) => ct.name.toLowerCase().includes(q))
      );
    });
  }, [clients, search, statusFilter]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setGstin('');
    setStateCode('');
    setContactName('');
    setContactPhone('');
    setContactEmail('');
    setAddressLine1('');
    setCity('');
    setNotes('');
    setFormError(null);
    setShowForm(true);
  };

  const openEdit = (client: ClientRecord) => {
    setEditing(client);
    setName(client.name);
    setGstin(client.gstin ?? '');
    setStateCode(client.stateCode ?? '');
    const primary = client.contacts[0];
    setContactName(primary?.name ?? '');
    setContactPhone(primary?.phone ?? '');
    setContactEmail(primary?.email ?? '');
    const addr = client.addresses[0];
    setAddressLine1(addr?.line1 ?? '');
    setCity(addr?.city ?? '');
    setNotes(client.notes ?? '');
    setFormError(null);
    setShowForm(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!db || !user) return;
    if (!name.trim()) {
      setFormError('Client company name is required.');
      return;
    }
    if (stateCode.trim() && !/^[0-9]{2}$/.test(stateCode.trim())) {
      setFormError('State code must be 2 digits (e.g. 07, 27).');
      return;
    }

    const contacts = contactName.trim()
      ? [
          {
            id: editing?.contacts[0]?.id ?? generateUuid(),
            name: contactName.trim(),
            phone: contactPhone.trim() || null,
            email: contactEmail.trim() || null,
            isPrimary: true
          }
        ]
      : [];

    const addresses = addressLine1.trim()
      ? [
          {
            id: editing?.addresses[0]?.id ?? generateUuid(),
            addressType: 'BOTH' as const,
            line1: addressLine1.trim(),
            city: city.trim() || null,
            stateCode: stateCode.trim() || null,
            isDefault: true
          }
        ]
      : [];

    if (editing) {
      await updateClientOffline(db, editing.id, {
        name,
        gstin,
        stateCode,
        notes,
        contacts,
        addresses
      });
    } else {
      await createClientOffline(db, user.companyId, {
        name,
        gstin,
        stateCode,
        notes,
        contacts,
        addresses
      });
    }

    setShowForm(false);
    void coordinator?.syncNow();
  };

  const handleArchive = async (client: ClientRecord) => {
    if (!db) return;
    if (!window.confirm(`Archive client "${client.name}"? Linked historical records remain intact.`)) {
      return;
    }
    await archiveClientOffline(db, client.id);
    void coordinator?.syncNow();
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search clients by name, GSTIN, or contact..."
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

      {/* Client Form Drawer / Card */}
      {showForm && (
        <form
          onSubmit={(e) => void handleSave(e)}
          className="rounded-xl border border-brand-gold/50 bg-white p-4 shadow-sm space-y-4"
          data-testid="client-form"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h2 className="text-base font-semibold text-brand-navy">
              {editing ? `Edit Client (v${editing.version})` : 'Add New Client'}
            </h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              aria-label="Close form"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {formError && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
              {formError}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-slate-700 sm:col-span-2">
              Company / Client Name *
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                data-testid="client-name-input"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </label>

            <label className="block text-xs font-medium text-slate-700">
              GSTIN (optional)
              <input
                value={gstin}
                onChange={(e) => setGstin(e.target.value.toUpperCase())}
                maxLength={15}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </label>

            <label className="block text-xs font-medium text-slate-700">
              State Code (2 digits)
              <input
                value={stateCode}
                onChange={(e) => setStateCode(e.target.value)}
                maxLength={2}
                placeholder="07"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Primary Contact Name
              <input
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Contact Phone
              <input
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Contact Email
              <input
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </label>

            <label className="block text-xs font-medium text-slate-700">
              City
              <input
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </label>

            <label className="block text-xs font-medium text-slate-700 sm:col-span-2">
              Address Line 1
              <input
                value={addressLine1}
                onChange={(e) => setAddressLine1(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </label>

            <label className="block text-xs font-medium text-slate-700 sm:col-span-2">
              Notes
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-sm"
              />
            </label>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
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

      {/* Client List */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <p className="text-sm font-medium text-brand-navy">No matching clients found</p>
          <p className="mt-1 text-xs text-brand-muted">
            Add a client to start creating quotations and service orders. Works offline too.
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
                    <h3 className="truncate text-base font-semibold text-brand-navy">
                      {client.name}
                    </h3>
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

                {canWrite && client.status === 'ACTIVE' && (
                  <div className="flex items-center gap-2">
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
                      onClick={() => void handleArchive(client)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      Archive
                    </button>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
