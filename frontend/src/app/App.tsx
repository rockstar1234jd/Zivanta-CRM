import { useState } from 'react';
import { AuthProvider, useAuth } from './AuthContext';
import { LoginPage } from '../features/auth/LoginPage';
import { BillingPage } from '../features/billing/BillingPage';
import { ClientsPage } from '../features/clients/ClientsPage';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { IntegrationsPage } from '../features/integrations/IntegrationsPage';
import { LeadsPage } from '../features/leads/LeadsPage';
import { PipelinePage } from '../features/pipeline/PipelinePage';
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
      <div className="flex min-h-screen items-center justify-center bg-brand-ivory text-sm text-brand-muted">
        Loading workspace...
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
      {tab === 'reports' && <ReportsPage />}
      {tab === 'integrations' && <IntegrationsPage />}
      {tab === 'sync' && <SyncCentrePage />}
      {tab === 'settings' && <SettingsPage />}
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
