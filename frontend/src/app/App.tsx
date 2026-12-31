import { Suspense, lazy, useState } from 'react';
import { AuthProvider, useAuth } from './AuthContext';
import { AppShell, type NavTab } from '../layouts/AppShell';

const LoginPage = lazy(() =>
  import('../features/auth/LoginPage').then((m) => ({ default: m.LoginPage }))
);
const BillingPage = lazy(() =>
  import('../features/billing/BillingPage').then((m) => ({ default: m.BillingPage }))
);
const ClientsPage = lazy(() =>
  import('../features/clients/ClientsPage').then((m) => ({ default: m.ClientsPage }))
);
const DashboardPage = lazy(() =>
  import('../features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const ExpensesPage = lazy(() =>
  import('../features/expenses/ExpensesPage').then((m) => ({ default: m.ExpensesPage }))
);
const IntegrationsPage = lazy(() =>
  import('../features/integrations/IntegrationsPage').then((m) => ({ default: m.IntegrationsPage }))
);
const LeadsPage = lazy(() =>
  import('../features/leads/LeadsPage').then((m) => ({ default: m.LeadsPage }))
);
const PipelinePage = lazy(() =>
  import('../features/pipeline/PipelinePage').then((m) => ({ default: m.PipelinePage }))
);
const PurchasesPage = lazy(() =>
  import('../features/purchases/PurchasesPage').then((m) => ({ default: m.PurchasesPage }))
);
const QuotationsPage = lazy(() =>
  import('../features/quotations/QuotationsPage').then((m) => ({ default: m.QuotationsPage }))
);
const ReportsPage = lazy(() =>
  import('../features/reports/ReportsPage').then((m) => ({ default: m.ReportsPage }))
);
const SchedulePage = lazy(() =>
  import('../features/schedule/SchedulePage').then((m) => ({ default: m.SchedulePage }))
);
const SettingsPage = lazy(() =>
  import('../features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const SyncCentrePage = lazy(() =>
  import('../features/sync/SyncCentrePage').then((m) => ({ default: m.SyncCentrePage }))
);
const WorkOrdersPage = lazy(() =>
  import('../features/workorders/WorkOrdersPage').then((m) => ({ default: m.WorkOrdersPage }))
);

function ViewFallback() {
  return (
    <div className="flex min-h-[240px] items-center justify-center text-xs font-medium text-brand-muted">
      Loading view...
    </div>
  );
}

function AppContent() {
  const { user, loading } = useAuth();
  const [tab, setTab] = useState<NavTab>('dashboard');
  const [globalSearch, setGlobalSearch] = useState('');
  const [quickCreateSignal, setQuickCreateSignal] = useState(0);

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-brand-ivory text-sm text-brand-muted">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-navy text-lg font-bold text-amber-200 shadow-elevated animate-pulse">
          Z
        </div>
        <span className="font-medium text-brand-navy">Loading workspace...</span>
      </div>
    );
  }

  if (!user) {
    return (
      <Suspense fallback={<ViewFallback />}>
        <LoginPage />
      </Suspense>
    );
  }

  const triggerQuickCreateClient = () => {
    setTab('clients');
    setQuickCreateSignal((n) => n + 1);
  };

  return (
    <AppShell
      activeTab={tab}
      onTabChange={setTab}
      globalSearch={globalSearch}
      onGlobalSearchChange={setGlobalSearch}
      onQuickCreateClient={triggerQuickCreateClient}
    >
      <div key={tab} className="animate-fade-up">
        <Suspense fallback={<ViewFallback />}>
          {tab === 'dashboard' && (
            <DashboardPage onNavigate={setTab} onQuickCreateClient={triggerQuickCreateClient} />
          )}
          {tab === 'leads' && <LeadsPage onNavigate={setTab} />}
          {tab === 'pipeline' && <PipelinePage onNavigate={setTab} />}
          {tab === 'clients' && (
            <ClientsPage
              externalSearch={globalSearch}
              onExternalSearchChange={setGlobalSearch}
              quickCreateSignal={quickCreateSignal}
            />
          )}
          {tab === 'quotations' && (
            <QuotationsPage onConverted={() => setTab('workorders')} />
          )}
          {tab === 'workorders' && <WorkOrdersPage onNavigate={setTab} />}
          {tab === 'schedule' && <SchedulePage />}
          {tab === 'billing' && <BillingPage />}
          {tab === 'purchases' && <PurchasesPage />}
          {tab === 'expenses' && <ExpensesPage />}
          {tab === 'reports' && <ReportsPage />}
          {tab === 'integrations' && <IntegrationsPage />}
          {tab === 'sync' && <SyncCentrePage />}
          {tab === 'settings' && <SettingsPage />}
        </Suspense>
      </div>
    </AppShell>
  );
}

export function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
