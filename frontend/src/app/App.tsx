import { useState } from 'react';
import { AuthProvider, useAuth } from './AuthContext';
import { LoginPage } from '../features/auth/LoginPage';
import { ClientsPage } from '../features/clients/ClientsPage';
import { SyncCentrePage } from '../features/sync/SyncCentrePage';
import { AppShell, type NavTab } from '../layouts/AppShell';

function AppContent() {
  const { user, loading } = useAuth();
  const [tab, setTab] = useState<NavTab>('clients');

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

  return (
    <AppShell activeTab={tab} onTabChange={setTab}>
      {tab === 'clients' ? <ClientsPage /> : <SyncCentrePage />}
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
