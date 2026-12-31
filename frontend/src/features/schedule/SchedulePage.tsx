import { useEffect, useState } from 'react';
import { CalendarClock, Clock, Plus, RefreshCw } from 'lucide-react';
import { useAuth } from '../../app/AuthContext';
import { createScheduleOffline, updateScheduleOffline } from '../../offline/operationsRepo';
import type { ScheduleRecord, ScheduleStatus, ScheduleType, WorkOrderRecord } from '../../types/models';

export function SchedulePage() {
  const { user, db, coordinator } = useAuth();
  const [schedules, setSchedules] = useState<ScheduleRecord[]>([]);
  const [workOrders, setWorkOrders] = useState<WorkOrderRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<'ALL' | ScheduleStatus>('ALL');
  const [showCreate, setShowCreate] = useState(false);

  const [workOrderId, setWorkOrderId] = useState('');
  const [scheduleType, setScheduleType] = useState<ScheduleType>('SITE_VISIT');
  const [plannedStart, setPlannedStart] = useState(() => new Date(Date.now() + 86400_000).toISOString().slice(0, 16));
  const [plannedEnd, setPlannedEnd] = useState(() => new Date(Date.now() + 97200_000).toISOString().slice(0, 16));
  const [locationText, setLocationText] = useState('');
  const [notes, setNotes] = useState('');

  const [rescheduleTarget, setRescheduleTarget] = useState<ScheduleRecord | null>(null);
  const [newStart, setNewStart] = useState('');
  const [rescheduleReason, setRescheduleReason] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    if (!db) return;
    const [scheds, wos] = await Promise.all([
      db.schedules.orderBy('plannedStart').toArray(),
      db.workOrders.toArray()
    ]);
    setSchedules(scheds);
    const activeWos = wos.filter((w) => w.status !== 'CANCELLED' && w.status !== 'COMPLETED');
    setWorkOrders(activeWos);
    if (!workOrderId && activeWos.length > 0) {
      setWorkOrderId(activeWos[0].id);
    }
  };

  useEffect(() => {
    void loadData();
    if (!coordinator) return;
    let prevSyncedAt: string | null = null;
    return coordinator.subscribe((syncState) => {
      if (syncState.phase === 'IDLE' && syncState.lastSyncedAt && syncState.lastSyncedAt !== prevSyncedAt) {
        prevSyncedAt = syncState.lastSyncedAt;
        void loadData();
      }
    });
  }, [coordinator]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !db) return;
    setError(null);
    setMessage(null);
    const wo = workOrders.find((w) => w.id === workOrderId);
    if (!wo) {
      setError('Select an active Work Order first.');
      return;
    }
    const startIso = new Date(plannedStart).toISOString();
    const endIso = plannedEnd ? new Date(plannedEnd).toISOString() : null;
    if (endIso && endIso < startIso) {
      setError('Planned end time cannot precede planned start time.');
      return;
    }

    await createScheduleOffline(db, user.companyId, wo, {
      scheduleType,
      plannedStart: startIso,
      plannedEnd: endIso,
      locationText,
      notes
    });
    setLocationText('');
    setNotes('');
    setShowCreate(false);
    setMessage('Schedule added and queued for sync.');
    await loadData();
    void coordinator?.syncNow();
  };

  const handleStatusUpdate = async (sched: ScheduleRecord, status: ScheduleStatus) => {
    if (!db) return;
    setError(null);
    await updateScheduleOffline(db, sched, { status });
    setMessage(`Schedule marked ${status}.`);
    await loadData();
    void coordinator?.syncNow();
  };

  const handleRescheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleTarget || !db) return;
    setError(null);
    if (!rescheduleReason.trim()) {
      setError('Rescheduling requires a reason.');
      return;
    }
    await updateScheduleOffline(db, rescheduleTarget, {
      plannedStart: new Date(newStart).toISOString(),
      rescheduleReason: rescheduleReason.trim()
    });
    setRescheduleTarget(null);
    setRescheduleReason('');
    setMessage('Schedule rescheduled cleanly.');
    await loadData();
    void coordinator?.syncNow();
  };

  const filtered = schedules.filter((s) => statusFilter === 'ALL' || s.status === statusFilter);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-brand-navy">
            <CalendarClock className="h-5 w-5 text-brand-gold" />
            Site Visits &amp; Lab Schedule
          </h2>
          <p className="text-xs text-brand-muted">
            Agenda view for field site visits, calibration lab slots, and deliveries (works offline).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label="Filter schedules"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | ScheduleStatus)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-brand-navy"
          >
            <option value="ALL">All ({schedules.length})</option>
            <option value="PLANNED">PLANNED</option>
            <option value="IN_PROGRESS">IN_PROGRESS</option>
            <option value="DONE">DONE</option>
            <option value="CANCELLED">CANCELLED</option>
          </select>
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg bg-brand-navy px-3 py-2 text-xs font-medium text-white hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Schedule Slot
          </button>
        </div>
      </div>

      {message && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{message}</div>}
      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>}

      {showCreate && (
        <form onSubmit={(e) => void handleCreate(e)} className="grid grid-cols-1 gap-3 rounded-xl border border-brand-gold/40 bg-white p-4 shadow-sm md:grid-cols-2">
          <label className="text-xs">
            <span className="font-medium text-brand-navy">Work Order</span>
            <select
              required
              value={workOrderId}
              onChange={(e) => setWorkOrderId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              {workOrders.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.orderNumber} — {w.title} ({w.clientName})
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs">
            <span className="font-medium text-brand-navy">Schedule Type</span>
            <select
              value={scheduleType}
              onChange={(e) => setScheduleType(e.target.value as ScheduleType)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="SITE_VISIT">SITE_VISIT</option>
              <option value="WORK">WORK (Lab Slot)</option>
              <option value="DELIVERY">DELIVERY</option>
            </select>
          </label>
          <label className="text-xs">
            <span className="font-medium text-brand-navy">Planned Start</span>
            <input
              type="datetime-local"
              required
              value={plannedStart}
              onChange={(e) => setPlannedStart(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </label>
          <label className="text-xs">
            <span className="font-medium text-brand-navy">Planned End</span>
            <input
              type="datetime-local"
              value={plannedEnd}
              onChange={(e) => setPlannedEnd(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </label>
          <label className="text-xs">
            <span className="font-medium text-brand-navy">Site / Lab Location</span>
            <input
              type="text"
              value={locationText}
              onChange={(e) => setLocationText(e.target.value)}
              placeholder="Client plant or Zivanta calibration bay"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </label>
          <label className="text-xs">
            <span className="font-medium text-brand-navy">Notes</span>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Technician instructions"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </label>
          <div className="md:col-span-2 flex justify-end gap-2">
            <button type="button" onClick={() => setShowCreate(false)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs">
              Cancel
            </button>
            <button type="submit" className="rounded-lg bg-brand-navy px-4 py-1.5 text-xs font-semibold text-white">
              Create Schedule
            </button>
          </div>
        </form>
      )}

      {rescheduleTarget && (
        <form onSubmit={(e) => void handleRescheduleSubmit(e)} className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4">
          <div className="text-xs font-semibold text-brand-navy">
            Reschedule {rescheduleTarget.orderNumber} — {rescheduleTarget.workOrderTitle}
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <input
              type="datetime-local"
              required
              value={newStart}
              onChange={(e) => setNewStart(e.target.value)}
              className="rounded border border-slate-300 bg-white px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              placeholder="Mandatory reschedule reason..."
              value={rescheduleReason}
              onChange={(e) => setRescheduleReason(e.target.value)}
              className="rounded border border-slate-300 bg-white px-3 py-2 text-xs"
            />
          </div>
          <div className="flex gap-2">
            <button type="submit" className="rounded bg-brand-navy px-3 py-1.5 text-xs font-medium text-white">
              Confirm Reschedule
            </button>
            <button type="button" onClick={() => setRescheduleTarget(null)} className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs">
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="space-y-2">
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-brand-muted">
            No scheduled slots match your filter.
          </div>
        ) : (
          filtered.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-brand-gold">{s.orderNumber}</span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-brand-navy">
                    {s.scheduleType} · {s.status}
                  </span>
                  {s.rescheduleCount > 0 && (
                    <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                      Rescheduled ×{s.rescheduleCount}
                    </span>
                  )}
                </div>
                <div className="text-sm font-semibold text-brand-navy">{s.workOrderTitle}</div>
                <div className="flex items-center gap-1.5 text-xs text-brand-muted">
                  <Clock className="h-3.5 w-3.5" />
                  {new Date(s.plannedStart).toLocaleString()}
                  {s.locationText ? ` · ${s.locationText}` : ''}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {s.status === 'PLANNED' && (
                  <button
                    type="button"
                    onClick={() => void handleStatusUpdate(s, 'IN_PROGRESS')}
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-brand-navy hover:bg-slate-50"
                  >
                    Start
                  </button>
                )}
                {(s.status === 'PLANNED' || s.status === 'IN_PROGRESS') && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setRescheduleTarget(s);
                        setNewStart(s.plannedStart.slice(0, 16));
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-900"
                    >
                      <RefreshCw className="h-3 w-3" /> Reschedule
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleStatusUpdate(s, 'DONE')}
                      className="rounded-lg bg-teal-700 px-2.5 py-1.5 text-xs font-medium text-white"
                    >
                      Mark Done
                    </button>
                  </>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
