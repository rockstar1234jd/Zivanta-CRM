import { useEffect, useState } from 'react';
import {
  CalendarPlus,
  CheckCircle2,
  Mail,
  MessageCircle,
  Phone,
  Plus,
  Search,
  Sparkles,
  UserPlus,
  XCircle
} from 'lucide-react';
import { useAuth } from '../../app/AuthContext';
import type { NavTab } from '../../layouts/AppShell';
import { leadsApi } from '../../lib/api';
import { createLeadOffline, updateLeadOffline } from '../../offline/operationsRepo';
import type {
  ClientRecord,
  LeadActivityType,
  LeadRecord,
  LeadSource,
  LeadStage
} from '../../types/models';

const SOURCES: LeadSource[] = [
  'DIRECT',
  'EXISTING_CLIENT',
  'JUSTDIAL',
  'INDIAMART',
  'META_ADS',
  'GOOGLE_ADS',
  'WHATSAPP',
  'EMAIL',
  'REFERRAL',
  'OTHER'
];

const STAGES: { key: LeadStage; label: string }[] = [
  { key: 'NEW_LEAD', label: '1. New Lead / Enquiry' },
  { key: 'CONTACTED', label: '2. Contacted' },
  { key: 'MEETING_SCHEDULED', label: '3. Meeting / Discussion' },
  { key: 'QUOTATION_SENT', label: '4. Proposal / Quotation Sent' },
  { key: 'NEGOTIATION', label: '5. Follow-up / Negotiation' },
  { key: 'CLOSED_WON', label: '6. Order Status (Won)' },
  { key: 'CLOSED_LOST', label: '6. Order Status (Closed Lost)' },
  { key: 'PO_AWAITED', label: '7. PO / Confirmation Awaited' }
];

interface LeadsPageProps {
  onNavigate: (tab: NavTab) => void;
}

export function LeadsPage({ onNavigate }: LeadsPageProps) {
  const { user, db, coordinator, offlineMode } = useAuth();
  const [leads, setLeads] = useState<LeadRecord[]>([]);
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [stageFilter, setStageFilter] = useState<'ALL' | LeadStage>('ALL');
  const [sourceFilter, setSourceFilter] = useState<'ALL' | LeadSource>('ALL');
  const [search, setSearch] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [source, setSource] = useState<LeadSource>('DIRECT');
  const [clientId, setClientId] = useState('');
  const [estValue, setEstValue] = useState('');
  const [followUpAt, setFollowUpAt] = useState('');
  const [notes, setNotes] = useState('');

  // Activity / Meeting form
  const [actType, setActType] = useState<LeadActivityType>('MEETING');
  const [actSubject, setActSubject] = useState('');
  const [actNotes, setActNotes] = useState('');
  const [actWhen, setActWhen] = useState(() => new Date(Date.now() + 86400_000).toISOString().slice(0, 16));
  const [actLocation, setActLocation] = useState('');
  const [showActivityForm, setShowActivityForm] = useState(false);

  // Closed Lost modal prompt
  const [lostPromptLead, setLostPromptLead] = useState<LeadRecord | null>(null);
  const [lostReasonInput, setLostReasonInput] = useState('');

  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadData = async () => {
    if (!db) return;
    const [cls, localLeads] = await Promise.all([
      db.clients.toArray(),
      db.leads.orderBy('updatedAt').reverse().toArray()
    ]);
    setClients(cls);
    if (!offlineMode && navigator.onLine) {
      try {
        const remote = await leadsApi.list();
        for (const r of remote) {
          const hasPending = await db.outbox
            .where('entityId')
            .equals(r.id)
            .filter((o) => ['PENDING', 'SYNCING', 'CONFLICT'].includes(o.state))
            .count();
          if (hasPending === 0) {
            await db.leads.put({ ...r, syncState: 'SYNCED' });
          }
        }
        const refreshed = await db.leads.orderBy('updatedAt').reverse().toArray();
        setLeads(refreshed);
        if (!selectedId && refreshed.length > 0) setSelectedId(refreshed[0].id);
        return;
      } catch {
        // fallback to IndexedDB cache
      }
    }
    setLeads(localLeads);
    if (!selectedId && localLeads.length > 0) setSelectedId(localLeads[0].id);
  };

  useEffect(() => {
    void loadData();
  }, [offlineMode]);

  const selected = leads.find((l) => l.id === selectedId) ?? null;

  const handleCreateLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!db || !user) return;
    setError(null);
    setMessage(null);
    const created = await createLeadOffline(db, user.companyId, {
      title,
      companyName: companyName || null,
      contactName,
      contactPhone: contactPhone || null,
      contactEmail: contactEmail || null,
      source,
      clientId: clientId || null,
      nextFollowUpAt: followUpAt ? new Date(followUpAt).toISOString() : null,
      estimatedValueInr: estValue || null,
      notes: notes || null
    });
    setTitle('');
    setCompanyName('');
    setContactName('');
    setContactPhone('');
    setContactEmail('');
    setEstValue('');
    setFollowUpAt('');
    setNotes('');
    setShowCreate(false);
    setSelectedId(created.id);
    setMessage('Enquiry / Lead saved and queued.');
    await coordinator?.syncNow();
    await loadData();
  };

  const handleStageChange = async (lead: LeadRecord, nextStage: LeadStage) => {
    if (!db) return;
    setError(null);
    setMessage(null);
    if (nextStage === 'CLOSED_LOST') {
      setLostPromptLead(lead);
      setLostReasonInput(lead.lostReason ?? '');
      return;
    }
    await updateLeadOffline(db, lead, { stage: nextStage });
    setMessage(`Lead stage updated to ${nextStage}.`);
    await coordinator?.syncNow();
    await loadData();
  };

  const handleConfirmClosedLost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!db || !lostPromptLead) return;
    if (!lostReasonInput.trim()) {
      setError('Recording a reason is mandatory when marking a deal Closed Lost.');
      return;
    }
    await updateLeadOffline(db, lostPromptLead, {
      stage: 'CLOSED_LOST',
      lostReason: lostReasonInput.trim()
    });
    setLostPromptLead(null);
    setLostReasonInput('');
    setMessage('Deal marked CLOSED_LOST with recorded reason.');
    await coordinator?.syncNow();
    await loadData();
  };

  const handleLogActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !db || busy) return;
    setError(null);
    if (offlineMode || !navigator.onLine) {
      setError('Logging meetings/activities onto server requires online connectivity.');
      return;
    }
    setBusy(true);
    try {
      await coordinator?.syncNow();
      const updated = await leadsApi.addActivity(selected.id, {
        activityType: actType,
        subject: actSubject,
        notes: actNotes || null,
        scheduledAt: actType === 'MEETING' || actType === 'FOLLOW_UP' ? new Date(actWhen).toISOString() : null,
        meetingLocation: actType === 'MEETING' ? actLocation || null : null,
        completedNow: actType !== 'MEETING' && actType !== 'FOLLOW_UP'
      });
      await db.leads.put({ ...updated, syncState: 'SYNCED' });
      setActSubject('');
      setActNotes('');
      setActLocation('');
      setShowActivityForm(false);
      setMessage(`${actType} logged on ${updated.leadNumber}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to log activity');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickChannel = async (lead: LeadRecord, kind: 'WHATSAPP' | 'GMAIL' | 'CALL') => {
    if (kind === 'WHATSAPP') {
      const digits = (lead.contactPhone ?? '').replace(/[^0-9]/g, '');
      const text = encodeURIComponent(
        `Hello ${lead.contactName}, regarding your enquiry "${lead.title}" with Zivanta Technical Solution & Services.`
      );
      window.open(`https://wa.me/${digits}?text=${text}`, '_blank', 'noopener,noreferrer');
    } else if (kind === 'GMAIL') {
      const subject = encodeURIComponent(`Zivanta TSS Enquiry: ${lead.title}`);
      const body = encodeURIComponent(`Dear ${lead.contactName},\n\nThank you for your enquiry (${lead.title}).\n\nRegards,\nZivanta Team`);
      window.open(`mailto:${lead.contactEmail ?? ''}?subject=${subject}&body=${body}`, '_blank', 'noopener,noreferrer');
    }
    if (!offlineMode && navigator.onLine && db) {
      try {
        await coordinator?.syncNow();
        const updated = await leadsApi.addActivity(lead.id, {
          activityType: kind === 'GMAIL' ? 'EMAIL' : kind,
          channel: kind === 'WHATSAPP' ? 'WHATSAPP' : kind === 'GMAIL' ? 'GMAIL' : 'PHONE',
          subject: `${kind} outreach initiated`,
          completedNow: true
        });
        await db.leads.put({ ...updated, syncState: 'SYNCED' });
        await loadData();
      } catch {
        // non-fatal
      }
    }
  };

  const handlePromoteClient = async (lead: LeadRecord) => {
    if (!db || offlineMode) {
      setError('Promoting a lead to a Client record requires online connectivity.');
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      await coordinator?.syncNow();
      const updated = await leadsApi.promoteToClient(lead.id);
      await db.leads.put({ ...updated, syncState: 'SYNCED' });
      await coordinator?.syncNow();
      setMessage(`Promoted to Client cleanly (${updated.clientName ?? 'Linked'}).`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to promote lead');
    } finally {
      setBusy(false);
    }
  };

  const q = search.trim().toLowerCase();
  const filtered = leads.filter((l) => {
    if (stageFilter !== 'ALL' && l.stage !== stageFilter) return false;
    if (sourceFilter !== 'ALL' && l.source !== sourceFilter) return false;
    if (!q) return true;
    return (
      l.leadNumber.toLowerCase().includes(q) ||
      l.title.toLowerCase().includes(q) ||
      l.contactName.toLowerCase().includes(q) ||
      (l.companyName ?? '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-brand-navy">
            <Sparkles className="h-5 w-5 text-brand-gold" />
            Leads, Follow-ups &amp; Meetings (Stages 1–7)
          </h2>
          <p className="text-xs text-brand-muted">
            Track inbound enquiries from Direct, Existing, JustDial, IndiaMART, Meta/Google Ads, WhatsApp &amp; Email.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          data-testid="new-lead-btn"
          className="inline-flex items-center gap-1.5 rounded-lg bg-brand-navy px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
        >
          <Plus className="h-3.5 w-3.5 text-brand-gold" />
          New Lead / Enquiry
        </button>
      </div>

      {message && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{message}</div>}
      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>}

      {showCreate && (
        <form onSubmit={(e) => void handleCreateLead(e)} className="grid grid-cols-1 gap-3 rounded-xl border border-brand-gold/50 bg-white p-4 shadow-sm md:grid-cols-3">
          <label className="text-xs">
            <span className="font-medium text-brand-navy">Enquiry Title *</span>
            <input
              type="text"
              required
              placeholder="e.g., Pressure & Thermal Calibration"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            />
          </label>
          <label className="text-xs">
            <span className="font-medium text-brand-navy">Source *</span>
            <select
              value={source}
              onChange={(e) => setSource(e.target.value as LeadSource)}
              className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            >
              {SOURCES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
          <label className="text-xs">
            <span className="font-medium text-brand-navy">Existing Client (optional)</span>
            <select
              value={clientId}
              onChange={(e) => {
                setClientId(e.target.value);
                if (e.target.value) setSource('EXISTING_CLIENT');
              }}
              className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            >
              <option value="">New Prospect</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
          <label className="text-xs">
            <span className="font-medium text-brand-navy">Contact Person *</span>
            <input
              type="text"
              required
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            />
          </label>
          <label className="text-xs">
            <span className="font-medium text-brand-navy">Company / Plant Name</span>
            <input
              type="text"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            />
          </label>
          <label className="text-xs">
            <span className="font-medium text-brand-navy">Phone / WhatsApp</span>
            <input
              type="text"
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            />
          </label>
          <label className="text-xs">
            <span className="font-medium text-brand-navy">Email (Gmail)</span>
            <input
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            />
          </label>
          <label className="text-xs">
            <span className="font-medium text-brand-navy">Est. Value (₹ INR)</span>
            <input
              type="number"
              step="0.01"
              min="0"
              value={estValue}
              onChange={(e) => setEstValue(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            />
          </label>
          <label className="text-xs">
            <span className="font-medium text-brand-navy">Next Follow-up Reminder</span>
            <input
              type="datetime-local"
              value={followUpAt}
              onChange={(e) => setFollowUpAt(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            />
          </label>
          <label className="md:col-span-3 text-xs">
            <span className="font-medium text-brand-navy">Notes</span>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            />
          </label>
          <div className="md:col-span-3 flex justify-end gap-2">
            <button type="button" onClick={() => setShowCreate(false)} className="rounded border border-slate-300 px-3 py-1.5 text-xs">Cancel</button>
            <button type="submit" data-testid="save-lead-btn" className="rounded bg-brand-navy px-4 py-1.5 text-xs font-semibold text-white">Save Lead</button>
          </div>
        </form>
      )}

      {lostPromptLead && (
        <form onSubmit={(e) => void handleConfirmClosedLost(e)} className="space-y-2 rounded-xl border border-red-300 bg-red-50 p-4">
          <div className="text-xs font-semibold text-red-900">
            Mark {lostPromptLead.leadNumber} as CLOSED LOST — Mandatory Reason
          </div>
          <input
            type="text"
            required
            placeholder="Reason deal was lost (e.g., Price, timeline, competitor)..."
            value={lostReasonInput}
            onChange={(e) => setLostReasonInput(e.target.value)}
            className="w-full rounded border border-red-300 bg-white px-3 py-2 text-xs"
          />
          <div className="flex gap-2">
            <button type="submit" className="rounded bg-red-700 px-3 py-1.5 text-xs font-semibold text-white">Confirm Closed Lost</button>
            <button type="button" onClick={() => setLostPromptLead(null)} className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs">Cancel</button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search lead #, title, company, or contact..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs"
          />
        </div>
        <select
          aria-label="Filter stage"
          value={stageFilter}
          onChange={(e) => setStageFilter(e.target.value as 'ALL' | LeadStage)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
        >
          <option value="ALL">All Stages ({leads.length})</option>
          {STAGES.map((s) => (
            <option key={s.key} value={s.key}>{s.label}</option>
          ))}
        </select>
        <select
          aria-label="Filter source"
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value as 'ALL' | LeadSource)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
        >
          <option value="ALL">All Sources</option>
          {SOURCES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="space-y-2 lg:col-span-5">
          {filtered.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-brand-muted">
              No enquiries match your filters.
            </div>
          ) : (
            filtered.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => setSelectedId(l.id)}
                className={`w-full rounded-2xl border p-3.5 text-left transition-all duration-150 ${
                  selected?.id === l.id
                    ? 'border-brand-gold bg-white shadow-elevated ring-1 ring-brand-gold/40'
                    : 'border-slate-200/90 bg-white shadow-card hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-brand-goldDark">{l.leadNumber} · {l.source}</span>
                  <span className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                    l.stage === 'CLOSED_LOST'
                      ? 'bg-red-100 text-red-800'
                      : l.stage === 'CLOSED_WON'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-100 text-brand-navy'
                  }`}>
                    {l.stage}
                  </span>
                </div>
                <div className="mt-1 text-sm font-semibold text-brand-navy">{l.title}</div>
                <div className="text-xs text-brand-muted">
                  {l.companyName ? `${l.companyName} · ` : ''}{l.contactName}
                </div>
              </button>
            ))
          )}
        </div>

        <div className="lg:col-span-7">
          {!selected ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-brand-muted">
              Select a lead to log WhatsApp/Email outreach, schedule a meeting, mark Won/Lost, or promote to Client.
            </div>
          ) : (
            <div className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-card sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <div className="text-xs font-bold text-brand-goldDark">{selected.leadNumber} · {selected.source}</div>
                  <h3 className="text-base font-semibold text-brand-navy">{selected.title}</h3>
                  <div className="text-xs text-brand-muted">
                    {selected.contactName} {selected.contactPhone ? `· ${selected.contactPhone}` : ''} {selected.contactEmail ? `· ${selected.contactEmail}` : ''}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleQuickChannel(selected, 'WHATSAPP')}
                    className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white"
                  >
                    <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleQuickChannel(selected, 'GMAIL')}
                    className="inline-flex items-center gap-1 rounded bg-blue-700 px-2.5 py-1.5 text-xs font-medium text-white"
                  >
                    <Mail className="h-3.5 w-3.5" /> Gmail
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleQuickChannel(selected, 'CALL')}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-brand-navy"
                  >
                    <Phone className="h-3.5 w-3.5" /> Log Call
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="text-xs">
                  <span className="font-medium text-brand-muted">Pipeline Stage</span>
                  <select
                    value={selected.stage}
                    onChange={(e) => void handleStageChange(selected, e.target.value as LeadStage)}
                    className="mt-1 w-full rounded border border-slate-300 bg-brand-ivory px-2.5 py-1.5 text-xs font-semibold text-brand-navy"
                  >
                    {STAGES.map((s) => (
                      <option key={s.key} value={s.key}>{s.label}</option>
                    ))}
                  </select>
                </label>

                <div className="flex flex-wrap items-end gap-2">
                  {!selected.clientId ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handlePromoteClient(selected)}
                      className="inline-flex items-center gap-1 rounded-lg border border-brand-navy px-3 py-1.5 text-xs font-medium text-brand-navy hover:bg-slate-50 disabled:opacity-50"
                    >
                      <UserPlus className="h-3.5 w-3.5" /> Promote to Client
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onNavigate('quotations')}
                      className="inline-flex items-center gap-1 rounded-lg bg-brand-navy px-3 py-1.5 text-xs font-medium text-white"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-brand-gold" /> Share Quotation ({selected.clientName})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setActType('MEETING');
                      setShowActivityForm((v) => !v);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-brand-gold px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <CalendarPlus className="h-3.5 w-3.5" /> Schedule Meeting / Follow-up
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleStageChange(selected, 'CLOSED_LOST')}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-300 px-2.5 py-1.5 text-xs font-medium text-red-700"
                  >
                    <XCircle className="h-3.5 w-3.5" /> Mark Lost
                  </button>
                </div>
              </div>

              {selected.lostReason && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900">
                  <strong>Closed Lost Reason:</strong> {selected.lostReason}
                </div>
              )}

              {showActivityForm && (
                <form onSubmit={(e) => void handleLogActivity(e)} className="grid grid-cols-1 gap-2 rounded-lg border border-brand-gold/50 bg-brand-ivory p-3 sm:grid-cols-2">
                  <select
                    value={actType}
                    onChange={(e) => setActType(e.target.value as LeadActivityType)}
                    className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  >
                    <option value="MEETING">Meeting / Discussion</option>
                    <option value="FOLLOW_UP">Follow-up / Negotiation Reminder</option>
                    <option value="CALL">Call</option>
                    <option value="WHATSAPP">WhatsApp</option>
                    <option value="EMAIL">Email (Gmail)</option>
                    <option value="NOTE">Note</option>
                  </select>
                  <input
                    type="text"
                    required
                    placeholder="Meeting / Activity subject..."
                    value={actSubject}
                    onChange={(e) => setActSubject(e.target.value)}
                    className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                  {(actType === 'MEETING' || actType === 'FOLLOW_UP') && (
                    <input
                      type="datetime-local"
                      value={actWhen}
                      onChange={(e) => setActWhen(e.target.value)}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  )}
                  {actType === 'MEETING' && (
                    <input
                      type="text"
                      placeholder="Location / Meet link..."
                      value={actLocation}
                      onChange={(e) => setActLocation(e.target.value)}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  )}
                  <input
                    type="text"
                    placeholder="Discussion notes..."
                    value={actNotes}
                    onChange={(e) => setActNotes(e.target.value)}
                    className="sm:col-span-2 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                  <div className="sm:col-span-2 flex justify-end gap-2">
                    <button type="button" onClick={() => setShowActivityForm(false)} className="rounded border border-slate-300 bg-white px-3 py-1 text-xs">Cancel</button>
                    <button type="submit" className="rounded bg-brand-navy px-3 py-1 text-xs font-semibold text-white">Save Activity</button>
                  </div>
                </form>
              )}

              <div className="border-t border-slate-100 pt-3">
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-brand-muted">
                  Communication &amp; Meeting Log ({selected.activities.length})
                </h4>
                <div className="space-y-1.5">
                  {selected.activities.length === 0 ? (
                    <div className="text-xs text-brand-muted">No activities logged yet.</div>
                  ) : (
                    selected.activities.map((a) => (
                      <div key={a.id} className="rounded border border-slate-200 px-3 py-2 text-xs">
                        <div className="flex items-center justify-between font-semibold text-brand-navy">
                          <span>{a.activityType} ({a.channel}) — {a.subject}</span>
                          <span className="text-[11px] font-normal text-brand-muted">
                            {new Date(a.createdAt).toLocaleString()}
                          </span>
                        </div>
                        {(a.scheduledAt || a.meetingLocation) && (
                          <div className="text-[11px] text-amber-800">
                            Scheduled: {a.scheduledAt ? new Date(a.scheduledAt).toLocaleString() : '—'}
                            {a.meetingLocation ? ` · ${a.meetingLocation}` : ''}
                          </div>
                        )}
                        {a.notes && <div className="text-brand-muted">{a.notes}</div>}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
