import { useState } from 'react';
import { AuthProvider, useAuth } from './AuthContext';
import { LoginPage } from '../features/auth/LoginPage';
import { BillingPage } from '../features/billing/BillingPage';
import { ClientsPage } from '../features/clients/ClientsPage';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { ExpensesPage } from '../features/expenses/ExpensesPage';
import { IntegrationsPage } from '../features/integrations/IntegrationsPage';
import { LeadsPage } from '../features/leads/LeadsPage';
import { PipelinePage } from '../features/pipeline/PipelinePage';
import { PurchasesPage } from '../features/purchases/PurchasesPage';
import { QuotationsPage } from '../features/quotations/QuotationsPage';
import { ReportsPage } from '../features/reports/ReportsPage';
import { SchedulePage } from '../features/schedule/SchedulePage';
import { SettingsPage } from '../features/settings/SettingsPage';
import { SyncCentrePage } from '../features/sync/SyncCentrePage';
import { WorkOrdersPage } from '../features/workorders/WorkOrdersPage';
import { AppShell, type NavTab } from '../layouts/AppShell';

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
    return <LoginPage />;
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
