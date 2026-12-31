import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ApiError, authApi } from '../lib/api';
import {
  clearTenantDb,
  closeTenantDb,
  getTenantDb,
  metaDb,
  type ZivantaTenantDb
} from '../offline/db';
import { SyncCoordinator } from '../sync/syncCoordinator';
import type { AuthUser } from '../types/models';

interface AuthContextValue {
  user: AuthUser | null;
  db: ZivantaTenantDb | null;
  coordinator: SyncCoordinator | null;
  loading: boolean;
  offlineMode: boolean;
  offlineExpired: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: (forceWithUnsynced?: boolean) => Promise<{ blockedByUnsynced: number }>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function isWithinOfflineTtl(authenticatedAt: string, maxHours: number): boolean {
  const authTime = Date.parse(authenticatedAt);
  if (Number.isNaN(authTime)) return false;
  return Date.now() - authTime <= maxHours * 3600 * 1000;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [offlineMode, setOfflineMode] = useState(false);
  const [offlineExpired, setOfflineExpired] = useState(false);

  const bootstrap = useCallback(async () => {
    const cached = await metaDb.sessions.get('active');
    const hasValidCached = Boolean(
      cached && isWithinOfflineTtl(cached.authenticatedAt, cached.user.offlinePolicy.maxOfflineHours)
    );
    if (hasValidCached && cached) {
      // Unblock initial UI immediately from trusted IndexedDB cache while verifying session in background
      setUser(cached.user);
      setOfflineMode(!navigator.onLine);
      setOfflineExpired(false);
      setLoading(false);
    } else {
      setLoading(true);
    }

    try {
      const me = await authApi.me();
      await metaDb.sessions.put({
        id: 'active',
        user: me,
        authenticatedAt: new Date().toISOString()
      });
      setUser(me);
      setOfflineMode(false);
      setOfflineExpired(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setUser(null);
        setOfflineMode(false);
      } else if (cached) {
        if (hasValidCached) {
          setUser(cached.user);
          setOfflineMode(true);
          setOfflineExpired(false);
        } else {
          setUser(null);
          setOfflineMode(true);
          setOfflineExpired(true);
        }
      } else {
        setUser(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  const db = useMemo(() => {
    if (!user) return null;
    return getTenantDb(user.companyId, user.userId);
  }, [user]);

  const coordinator = useMemo(() => {
    if (!user || !db) return null;
    return new SyncCoordinator(db, `${user.companyId}_${user.userId}`);
  }, [user, db]);

  useEffect(() => {
    if (!coordinator) return;
    coordinator.start();
    const unsubscribe = coordinator.subscribe((syncState) => {
      if (syncState.phase === 'OFFLINE') {
        setOfflineMode(true);
      } else if (syncState.reachable) {
        setOfflineMode(false);
      }
    });
    const onOffline = () => setOfflineMode(true);
    window.addEventListener('offline', onOffline);
    return () => {
      unsubscribe();
      window.removeEventListener('offline', onOffline);
      coordinator.stop();
    };
  }, [coordinator]);

  const login = useCallback(async (email: string, password: string) => {
    const me = await authApi.login(email, password);
    const previous = await metaDb.sessions.get('active');
    if (previous && (previous.user.userId !== me.userId || previous.user.companyId !== me.companyId)) {
      closeTenantDb();
    }
    await metaDb.sessions.put({
      id: 'active',
      user: me,
      authenticatedAt: new Date().toISOString()
    });
    setUser(me);
    setOfflineMode(false);
    setOfflineExpired(false);
  }, []);

  const logout = useCallback(
    async (forceWithUnsynced = false): Promise<{ blockedByUnsynced: number }> => {
      if (db && !forceWithUnsynced) {
        const unsynced = await db.outbox.count();
        if (unsynced > 0) {
          return { blockedByUnsynced: unsynced };
        }
      }
      try {
        await authApi.logout();
      } catch {
        // Proceed with local lock/clear if offline and forced
      }
      if (user) {
        await clearTenantDb(user.companyId, user.userId);
      } else {
        closeTenantDb();
      }
      await metaDb.sessions.delete('active');
      setUser(null);
      setOfflineMode(false);
      return { blockedByUnsynced: 0 };
    },
    [db, user]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      db,
      coordinator,
      loading,
      offlineMode,
      offlineExpired,
      login,
      logout,
      refreshSession: bootstrap
    }),
    [user, db, coordinator, loading, offlineMode, offlineExpired, login, logout, bootstrap]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
