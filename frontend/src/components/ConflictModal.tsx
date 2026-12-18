import { useState } from 'react';
import { AlertTriangle, Check, X } from 'lucide-react';
import { resolveConflictKeepLocal, resolveConflictUseServer } from '../offline/clientRepo';
import type { ZivantaTenantDb } from '../offline/db';
import type { ClientRecord, ConflictRecord } from '../types/models';

interface ConflictModalProps {
  db: ZivantaTenantDb;
  conflict: ConflictRecord;
  onResolved: () => void;
  onClose: () => void;
}

export function ConflictModal({ db, conflict, onResolved, onClose }: ConflictModalProps) {
  const localClient = conflict.localEntity as ClientRecord;
  const serverClient = conflict.serverEntity as ClientRecord;
  const [name, setName] = useState(localClient.name ?? '');
  const [gstin, setGstin] = useState(localClient.gstin ?? '');
  const [stateCode, setStateCode] = useState(localClient.stateCode ?? '');
  const [notes, setNotes] = useState(localClient.notes ?? '');
  const [saving, setSaving] = useState(false);

  const handleUseServer = async () => {
    setSaving(true);
    try {
      await resolveConflictUseServer(db, conflict);
      onResolved();
    } finally {
      setSaving(false);
    }
  };

  const handleKeepMerged = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      await resolveConflictKeepLocal(db, conflict, {
        name,
        gstin,
        stateCode,
        notes,
        contacts: localClient.contacts ?? [],
        addresses: localClient.addresses ?? []
      });
      onResolved();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="conflict-title"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2 text-red-700">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <h2 id="conflict-title" className="text-lg font-semibold">
              Version Conflict Detected
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            aria-label="Close conflict dialog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-3 text-sm text-slate-600">
          This client was updated on another device (Server v{conflict.serverVersion}) while your
          device edited v{conflict.localVersion ?? 0}. Choose which version to keep or adjust the
          merged fields below.
        </p>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
            <div className="font-semibold text-brand-navy">
              Server Version (v{conflict.serverVersion})
            </div>
            <dl className="mt-2 space-y-1 text-xs text-slate-700">
              <div>
                <dt className="font-medium text-slate-500">Name</dt>
                <dd>{serverClient.name}</dd>
              </div>
              <div>
                <dt className="font-medium text-slate-500">GSTIN</dt>
                <dd>{serverClient.gstin || '—'}</dd>
              </div>
              <div>
                <dt className="font-medium text-slate-500">State Code</dt>
                <dd>{serverClient.stateCode || '—'}</dd>
              </div>
              <div>
                <dt className="font-medium text-slate-500">Notes</dt>
                <dd>{serverClient.notes || '—'}</dd>
              </div>
            </dl>
          </div>

          <div className="rounded-lg border border-amber-300 bg-amber-50/50 p-3 text-sm">
            <div className="font-semibold text-brand-navy">Your Merged Resolution</div>
            <div className="mt-2 space-y-2">
              <label className="block text-xs font-medium text-slate-700">
                Client Name
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block text-xs font-medium text-slate-700">
                  GSTIN
                  <input
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  State Code
                  <input
                    value={stateCode}
                    onChange={(e) => setStateCode(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  />
                </label>
              </div>
              <label className="block text-xs font-medium text-slate-700">
                Notes
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                />
              </label>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap justify-end gap-3 border-t border-slate-200 pt-4">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleUseServer()}
            className="min-h-[44px] rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Discard Local & Use Server
          </button>
          <button
            type="button"
            disabled={saving || !name.trim()}
            onClick={() => void handleKeepMerged()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-brand-navy px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Check className="h-4 w-4" />
            Save Merged & Sync
          </button>
        </div>
      </div>
    </div>
  );
}
