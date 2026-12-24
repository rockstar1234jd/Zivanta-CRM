import { useEffect, useState } from 'react';
import { BarChart3, Download, RefreshCw } from 'lucide-react';
import { useAuth } from '../../app/AuthContext';
import { reportsApi } from '../../lib/api';
import type { CompleteReportSummary } from '../../types/models';

export function ReportsPage() {
  const { offlineMode } = useAuth();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [report, setReport] = useState<CompleteReportSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadReport = async () => {
    if (offlineMode || !navigator.onLine) {
      setError('Complete lifecycle reporting requires an active online connection.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await reportsApi.complete(from || undefined, to || undefined);
      setReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load complete report');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadReport();
  }, [offlineMode, from, to]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-brand-navy">
            <BarChart3 className="h-5 w-5 text-brand-gold" />
            Complete Lifecycle Report
          </h2>
          <p className="text-xs text-brand-muted">
            End-to-end traceability report spanning Leads, Quotations, Work Orders, Schedules, GST/Non-GST Billing, and Payment Status.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="date"
            aria-label="Report from date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
          />
          <input
            type="date"
            aria-label="Report to date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
          />
          <button
            type="button"
            onClick={() => void loadReport()}
            disabled={loading}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-brand-navy"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <a
            href={reportsApi.completeCsvUrl(from || undefined, to || undefined)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-navy px-3 py-1.5 font-semibold text-white hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5 text-brand-gold" />
            Export Complete Report (.csv)
          </a>
        </div>
      </div>

      {error && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">{error}</div>}

      {report && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            {[
              { label: 'Total Leads', value: report.totalLeads },
              { label: 'Deals Won', value: report.closedWonLeads },
              { label: 'Closed Lost', value: report.closedLostLeads },
              { label: 'Quotations', value: report.totalQuotations },
              { label: 'Work Orders', value: report.totalWorkOrders },
              { label: 'GST Invoices', value: report.totalInvoicesGst },
              { label: 'Non-GST Bills', value: report.totalInvoicesNonGst }
            ].map((m) => (
              <div key={m.label} className="z-card-hover p-3.5">
                <div className="text-[11px] font-medium text-brand-muted">{m.label}</div>
                <div className="mt-1 text-xl font-bold text-brand-navy tabular-nums">{m.value}</div>
              </div>
            ))}
          </div>

          <div className="z-card overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="bg-brand-ivory text-brand-navy">
                <tr>
                  <th className="p-2.5">Lead</th>
                  <th className="p-2.5">Source</th>
                  <th className="p-2.5">Stage</th>
                  <th className="p-2.5">Client / Prospect</th>
                  <th className="p-2.5">Quote</th>
                  <th className="p-2.5">Work Order</th>
                  <th className="p-2.5">Invoice</th>
                  <th className="p-2.5">Tax Mode</th>
                  <th className="p-2.5 text-right">Total (₹)</th>
                  <th className="p-2.5 text-right">Paid (₹)</th>
                  <th className="p-2.5">Payment</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.rows.map((r, i) => (
                  <tr key={i} className="transition-colors hover:bg-slate-50/80">
                    <td className="p-2.5 font-semibold text-brand-goldDark">{r.leadNumber ?? '—'}</td>
                    <td className="p-2.5">{r.leadSource ?? 'DIRECT'}</td>
                    <td className="p-2.5">{r.leadStage ?? '—'}</td>
                    <td className="p-2.5 font-medium text-brand-navy">{r.clientName}</td>
                    <td className="p-2.5">{r.quoteNumber ?? r.quoteStatus ?? '—'}</td>
                    <td className="p-2.5">{r.workOrderNumber ?? r.workOrderStatus ?? '—'}</td>
                    <td className="p-2.5">{r.invoiceNumber ?? '—'}</td>
                    <td className="p-2.5">{r.taxMode ?? '—'}</td>
                    <td className="p-2.5 text-right font-semibold tabular-nums">₹ {r.invoiceTotalInr}</td>
                    <td className="p-2.5 text-right font-medium text-emerald-700 tabular-nums">₹ {r.paidAmountInr}</td>
                    <td className="p-2.5">{r.paymentStatus ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
