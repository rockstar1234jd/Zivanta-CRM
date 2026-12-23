import { useEffect, useState } from 'react';
import { Copy, Database, Download, Plug, RefreshCw, Upload } from 'lucide-react';
import { useAuth } from '../../app/AuthContext';
import { integrationsApi } from '../../lib/api';
import type {
  CsvImportResult,
  IntegrationConfigRecord,
  IntegrationProvider,
  LeadSource
} from '../../types/models';

const PROVIDER_META: Record<IntegrationProvider, { title: string; subtitle: string; hint: string }> = {
  WHATSAPP: {
    title: 'WhatsApp Business / Quick-Send',
    subtitle: 'Instant lead outreach templates & inbound webhook listener',
    hint: 'Enable webhook to receive inbound WhatsApp queries or configure default business phone.'
  },
  GMAIL: {
    title: 'Gmail / Email Channel',
    subtitle: 'Prefilled proposal/follow-up email launch + inbound webhook capture',
    hint: 'Configure reply-to mailbox or connect Google Apps Script / Zapier webhook.'
  },
  JUSTDIAL: {
    title: 'JustDial Leads',
    subtitle: 'Real-time JSON webhook ingestion with deduplication (leadid)',
    hint: 'Paste webhook URL and X-Webhook-Token in JustDial CRM integration settings.'
  },
  INDIAMART: {
    title: 'IndiaMART CRM Leads',
    subtitle: 'Push API webhook ingestion (UNIQUE_QUERY_ID deduplication)',
    hint: 'Configure IndiaMART Push API target URL with X-Webhook-Token header or ?token= param.'
  },
  META_ADS: {
    title: 'Meta (Facebook / Instagram) Lead Ads',
    subtitle: 'Leadgen webhook capture (leadgen_id) & CSV bulk import',
    hint: 'Connect Meta Lead Ads webhook forwarder using the tenant token below.'
  },
  GOOGLE_ADS: {
    title: 'Google Ads Lead Form Extensions',
    subtitle: 'Google Ads Lead Form webhook receiver (lead_id deduplication)',
    hint: 'Set Webhook URL and Key (token) inside Google Ads Lead Form asset settings.'
  }
};

export function IntegrationsPage() {
  const { user, offlineMode } = useAuth();
  const [configs, setConfigs] = useState<IntegrationConfigRecord[]>([]);
  const [leadSourceImport, setLeadSourceImport] = useState<LeadSource>('JUSTDIAL');
  const [importResult, setImportResult] = useState<CsvImportResult | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isAdmin = Boolean(user?.roles.includes('ADMIN'));

  const loadConfigs = async () => {
    if (!isAdmin || offlineMode || !navigator.onLine) return;
    try {
      const list = await integrationsApi.listConfigs();
      setConfigs(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load integrations');
    }
  };

  useEffect(() => {
    void loadConfigs();
  }, [isAdmin, offlineMode]);

  const handleToggle = async (cfg: IntegrationConfigRecord) => {
    setError(null);
    setMessage(null);
    try {
      const updated = await integrationsApi.updateConfig(cfg.provider, {
        enabled: !cfg.enabled,
        config: cfg.config,
        rotateToken: false
      });
      setConfigs((prev) => prev.map((c) => (c.provider === cfg.provider ? updated : c)));
      setMessage(`${PROVIDER_META[cfg.provider].title} ${updated.enabled ? 'enabled' : 'disabled'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update integration');
    }
  };

  const handleRotate = async (cfg: IntegrationConfigRecord) => {
    setError(null);
    const updated = await integrationsApi.updateConfig(cfg.provider, {
      enabled: cfg.enabled,
      config: cfg.config,
      rotateToken: true
    });
    setConfigs((prev) => prev.map((c) => (c.provider === cfg.provider ? updated : c)));
    setMessage(`Webhook token rotated for ${cfg.provider}.`);
  };

  const handleClientsCsvUpload = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setImportResult(null);
    try {
      const res = await integrationsApi.importClientsCsv(file);
      setImportResult(res);
      setMessage(`Customer Database import processed: ${res.createdCount} created, ${res.skippedCount} skipped.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Customer CSV import failed');
    }
  };

  const handleLeadsCsvUpload = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setImportResult(null);
    try {
      const res = await integrationsApi.importLeadsCsv(file, leadSourceImport);
      setImportResult(res);
      setMessage(`Leads CSV import (${leadSourceImport}): ${res.createdCount} created, ${res.skippedCount} skipped.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Leads CSV import failed');
    }
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <div className="space-y-6">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-semibold text-brand-navy">
          <Plug className="h-5 w-5 text-brand-gold" />
          Integrations &amp; Customer Database
        </h2>
        <p className="text-xs text-brand-muted">
          Connect WhatsApp, Gmail, JustDial, IndiaMART, Meta Ads &amp; Google Ads webhooks, and import/export your Customer Database.
        </p>
      </div>

      {message && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{message}</div>}
      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>}

      {/* Customer Database Export & Bulk CSV Import */}
      <section className="rounded-xl border border-brand-gold/40 bg-white p-4 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-brand-navy">
              <Database className="h-4 w-4 text-brand-gold" />
              Customer Data Base &amp; Bulk Lead Import
            </h3>
            <p className="text-xs text-brand-muted">
              Download active customers with contacts/GSTIN or import CSV spreadsheets from JustDial, IndiaMART, Meta, or Google Ads.
            </p>
          </div>
          <a
            href={integrationsApi.exportClientsCsvUrl()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-navy px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5 text-brand-gold" />
            Export Customer DB (.csv)
          </a>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-lg border border-slate-200 bg-brand-ivory p-3 space-y-2">
            <div className="text-xs font-semibold text-brand-navy">Import Customer Database (.csv)</div>
            <p className="text-[11px] text-brand-muted">
              Columns: Client Name, GSTIN, State Code, Primary Contact, Email, Phone, Address, Notes
            </p>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-brand-navy hover:bg-slate-50">
              <Upload className="h-3.5 w-3.5" />
              Upload Clients CSV
              <input
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  void handleClientsCsvUpload(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          <div className="rounded-lg border border-slate-200 bg-brand-ivory p-3 space-y-2">
            <div className="text-xs font-semibold text-brand-navy">Import Leads CSV (JustDial / IndiaMART / Meta / Google Ads)</div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={leadSourceImport}
                onChange={(e) => setLeadSourceImport(e.target.value as LeadSource)}
                className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="JUSTDIAL">JustDial</option>
                <option value="INDIAMART">IndiaMART</option>
                <option value="META_ADS">Meta Ads</option>
                <option value="GOOGLE_ADS">Google Ads</option>
                <option value="WHATSAPP">WhatsApp</option>
                <option value="DIRECT">Direct</option>
              </select>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-brand-navy hover:bg-slate-50">
                <Upload className="h-3.5 w-3.5" />
                Upload Leads CSV
                <input
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    void handleLeadsCsvUpload(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>
        </div>

        {importResult && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
            <div>Total rows: {importResult.totalRows} · Created: {importResult.createdCount} · Skipped: {importResult.skippedCount}</div>
            {importResult.errors.length > 0 && (
              <ul className="mt-1 list-disc pl-5 text-red-700">
                {importResult.errors.slice(0, 5).map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* Channel Webhook Settings (ADMIN) */}
      {isAdmin ? (
        <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {configs.map((cfg) => {
            const meta = PROVIDER_META[cfg.provider];
            const fullUrl = `${origin}${cfg.webhookUrl}?token=${cfg.webhookToken}`;
            return (
              <div key={cfg.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-brand-navy">{meta.title}</h3>
                    <p className="text-[11px] text-brand-muted">{meta.subtitle}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleToggle(cfg)}
                    data-testid={`toggle-${cfg.provider}`}
                    className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                      cfg.enabled ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {cfg.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                </div>

                <div className="rounded bg-brand-ivory p-2 text-[11px] space-y-1">
                  <div className="font-medium text-brand-navy">Inbound Webhook URL</div>
                  <div className="flex items-center justify-between gap-2 break-all font-mono text-[10px] text-brand-muted">
                    <span>{fullUrl}</span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(fullUrl);
                        setMessage(`Copied ${cfg.provider} webhook URL.`);
                      }}
                      className="shrink-0 rounded border border-slate-300 bg-white p-1 text-brand-navy"
                      aria-label={`Copy ${cfg.provider} webhook URL`}
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] text-brand-muted">
                  <span>
                    Events ingested: <strong>{cfg.eventsReceived}</strong>
                    {cfg.lastReceivedAt ? ` · Last: ${new Date(cfg.lastReceivedAt).toLocaleString()}` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleRotate(cfg)}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-brand-navy hover:bg-slate-50"
                  >
                    <RefreshCw className="h-3 w-3" /> Rotate Token
                  </button>
                </div>
              </div>
            );
          })}
        </section>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-brand-muted">
          Webhook secret tokens and provider activation are restricted to Administrator users.
        </div>
      )}
    </div>
  );
}
