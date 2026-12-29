import { FormEvent, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Building2,
  ImagePlus,
  KeyRound,
  Plus,
  QrCode,
  Shield,
  Trash2,
  UserPlus,
  WifiOff
} from 'lucide-react';
import { useAuth } from '../../app/AuthContext';
import { ApiError, authApi, settingsApi, usersApi } from '../../lib/api';
import { fileToNormalizedPngDataUrl } from '../../lib/imageUtils';
import { changePasswordSchema } from '../../lib/validation';
import type { CompanySettings, ServiceTermsTemplate, UserRole, UserSummary } from '../../types/models';

const ALL_ROLES: UserRole[] = ['ADMIN', 'SALES', 'OPERATIONS', 'ACCOUNTS'];

export function SettingsPage() {
  const { user, db, offlineMode } = useAuth();
  const isAdmin = Boolean(user?.roles.includes('ADMIN'));

  const cachedSettings = useLiveQuery(
    async () => (db && user ? db.companySettings.get(user.companyId) : undefined),
    [db, user]
  );

  const [settings, setSettings] = useState<CompanySettings | null>(null);
  const [settingsMsg, setSettingsMsg] = useState<string | null>(null);
  const [settingsErr, setSettingsErr] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [newServiceName, setNewServiceName] = useState('');

  const [users, setUsers] = useState<UserSummary[]>([]);
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserName, setNewUserName] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('SALES');
  const [userMsg, setUserMsg] = useState<string | null>(null);
  const [userErr, setUserErr] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdMsg, setPwdMsg] = useState<string | null>(null);
  const [pwdErr, setPwdErr] = useState<string | null>(null);

  useEffect(() => {
    if (cachedSettings && !settings) {
      setSettings(cachedSettings);
    }
  }, [cachedSettings, settings]);

  useEffect(() => {
    if (offlineMode) return;
    let active = true;
    const load = async () => {
      try {
        const s = await settingsApi.get();
        if (active) {
          setSettings(s);
          if (db) await db.companySettings.put(s);
        }
      } catch {
        // fallback to cachedSettings
      }
      if (isAdmin) {
        try {
          const list = await usersApi.list();
          if (active) setUsers(list);
        } catch {
          // ignore
        }
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [db, isAdmin, offlineMode]);

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!settings || !isAdmin || offlineMode) return;
    setSettingsMsg(null);
    setSettingsErr(null);
    setSavingSettings(true);
    try {
      const updated = await settingsApi.update({
        version: settings.version,
        legalName: settings.legalName,
        tradeName: settings.tradeName ?? '',
        gstin: settings.gstin ?? '',
        stateCode: settings.stateCode ?? '',
        addressLine: settings.addressLine ?? '',
        email: settings.email ?? '',
        phone: settings.phone ?? '',
        upiId: settings.upiId ?? '',
        defaultTermsText: settings.defaultTermsText ?? '',
        defaultPaymentTermsText: settings.defaultPaymentTermsText ?? '',
        paymentQrDataUrl: settings.paymentQrDataUrl ?? '',
        signatoryImageDataUrl: settings.signatoryImageDataUrl ?? '',
        serviceTerms: settings.serviceTerms ?? {},
        quoteValidityDays: Number(settings.quoteValidityDays),
        advancePct: Number(settings.advancePct),
        balancePct: Number(settings.balancePct),
        fyStartMonth: Number(settings.fyStartMonth),
        siteVisitTaxable: settings.siteVisitTaxable,
        roundingMode: settings.roundingMode,
        offlineSessionTtlHours: Number(settings.offlineSessionTtlHours)
      });
      setSettings(updated);
      if (db) await db.companySettings.put(updated);
      setSettingsMsg('Company settings saved.');
    } catch (err) {
      setSettingsErr(err instanceof ApiError ? err.message : 'Failed to save settings');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin || offlineMode) return;
    setUserMsg(null);
    setUserErr(null);
    try {
      const created = await usersApi.create({
        email: newUserEmail.trim(),
        fullName: newUserName.trim(),
        password: newUserPassword,
        roles: [newUserRole]
      });
      setUsers((prev) => [...prev, created]);
      setNewUserEmail('');
      setNewUserName('');
      setNewUserPassword('');
      setUserMsg(`User ${created.email} created.`);
    } catch (err) {
      setUserErr(err instanceof ApiError ? err.message : 'Failed to create user');
    }
  };

  const handleToggleUserActive = async (u: UserSummary) => {
    if (!isAdmin || offlineMode) return;
    setUserMsg(null);
    setUserErr(null);
    try {
      const updated = await usersApi.update(u.id, {
        version: u.version,
        fullName: u.fullName,
        active: !u.active,
        roles: u.roles
      });
      setUsers((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
    } catch (err) {
      setUserErr(err instanceof ApiError ? err.message : 'Failed to update user');
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwdMsg(null);
    setPwdErr(null);
    const parsed = changePasswordSchema.safeParse({
      currentPassword,
      newPassword,
      confirmPassword
    });
    if (!parsed.success) {
      setPwdErr(parsed.error.issues[0]?.message ?? 'Invalid password input');
      return;
    }
    try {
      await authApi.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwdMsg('Password updated successfully.');
    } catch (err) {
      setPwdErr(err instanceof ApiError ? err.message : 'Failed to change password');
    }
  };

  return (
    <div className="space-y-6">
      {offlineMode && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <WifiOff className="h-4 w-4 shrink-0" />
          <span>
            Settings, user administration, and password changes require a verified online server
            connection.
          </span>
        </div>
      )}

      {/* Company Settings */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <Building2 className="h-4 w-4 text-brand-goldDark" />
          <h2 className="text-base font-semibold text-brand-navy">Company Identity & Defaults</h2>
        </div>

        {!settings ? (
          <p className="mt-4 text-xs text-brand-muted">Loading company configuration...</p>
        ) : (
          <form onSubmit={(e) => void handleSaveSettings(e)} className="mt-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-medium text-slate-700">
                Legal Name
                <input
                  disabled={!isAdmin || offlineMode}
                  value={settings.legalName}
                  onChange={(e) => setSettings({ ...settings, legalName: e.target.value })}
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 px-3 text-sm disabled:bg-slate-50"
                />
              </label>

              <label className="block text-xs font-medium text-slate-700">
                Trade Name
                <input
                  disabled={!isAdmin || offlineMode}
                  value={settings.tradeName ?? ''}
                  onChange={(e) => setSettings({ ...settings, tradeName: e.target.value })}
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 px-3 text-sm disabled:bg-slate-50"
                />
              </label>

              <label className="block text-xs font-medium text-slate-700">
                Company GSTIN
                <input
                  disabled={!isAdmin || offlineMode}
                  value={settings.gstin ?? ''}
                  onChange={(e) => setSettings({ ...settings, gstin: e.target.value.toUpperCase() })}
                  maxLength={15}
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 px-3 text-sm disabled:bg-slate-50"
                />
              </label>

              <label className="block text-xs font-medium text-slate-700">
                State Code
                <input
                  disabled={!isAdmin || offlineMode}
                  value={settings.stateCode ?? ''}
                  onChange={(e) => setSettings({ ...settings, stateCode: e.target.value })}
                  maxLength={2}
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 px-3 text-sm disabled:bg-slate-50"
                />
              </label>

              <label className="block text-xs font-medium text-slate-700">
                Contact Email
                <input
                  disabled={!isAdmin || offlineMode}
                  value={settings.email ?? ''}
                  onChange={(e) => setSettings({ ...settings, email: e.target.value })}
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 px-3 text-sm disabled:bg-slate-50"
                />
              </label>

              <label className="block text-xs font-medium text-slate-700">
                Contact Phone
                <input
                  disabled={!isAdmin || offlineMode}
                  value={settings.phone ?? ''}
                  onChange={(e) => setSettings({ ...settings, phone: e.target.value })}
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 px-3 text-sm disabled:bg-slate-50"
                />
              </label>

              <label className="block text-xs font-medium text-slate-700 sm:col-span-2">
                Registered Address
                <textarea
                  rows={2}
                  disabled={!isAdmin || offlineMode}
                  value={settings.addressLine ?? ''}
                  onChange={(e) => setSettings({ ...settings, addressLine: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-sm disabled:bg-slate-50"
                />
              </label>

              <label className="block text-xs font-medium text-slate-700">
                Quote Validity (days)
                <input
                  type="number"
                  min={1}
                  max={365}
                  disabled={!isAdmin || offlineMode}
                  value={settings.quoteValidityDays}
                  onChange={(e) =>
                    setSettings({ ...settings, quoteValidityDays: Number(e.target.value) })
                  }
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 px-3 text-sm disabled:bg-slate-50"
                />
              </label>

              <label className="block text-xs font-medium text-slate-700">
                Offline Session TTL (hours)
                <input
                  type="number"
                  min={1}
                  max={720}
                  disabled={!isAdmin || offlineMode}
                  value={settings.offlineSessionTtlHours}
                  onChange={(e) =>
                    setSettings({ ...settings, offlineSessionTtlHours: Number(e.target.value) })
                  }
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 px-3 text-sm disabled:bg-slate-50"
                />
              </label>

              <label className="block text-xs font-medium text-slate-700 sm:col-span-2">
                UPI ID (Fallback QR if no custom QR uploaded)
                <input
                  disabled={!isAdmin || offlineMode}
                  placeholder="e.g. zivanta@icici"
                  value={settings.upiId ?? ''}
                  onChange={(e) => setSettings({ ...settings, upiId: e.target.value })}
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 px-3 text-sm disabled:bg-slate-50"
                />
              </label>
            </div>

            {/* Payment QR & Authorised Signatory Images */}
            <div className="grid gap-4 rounded-xl border border-slate-200 bg-brand-ivory/40 p-4 sm:grid-cols-2">
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-brand-navy">
                  <QrCode className="h-4 w-4 text-brand-goldDark" />
                  <span>Payment QR Code (Quotation &amp; Invoice PDF)</span>
                </div>
                <p className="text-[11px] text-brand-muted">
                  Attach your GPay / PhonePe / Bank UPI QR image. If left empty, a scannable UPI QR
                  will be auto-generated from the UPI ID above.
                </p>
                {settings.paymentQrDataUrl && (
                  <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-2.5">
                    <img
                      src={settings.paymentQrDataUrl}
                      alt="Company Payment QR"
                      className="h-20 w-20 rounded border border-slate-200 object-contain"
                    />
                    {isAdmin && !offlineMode && (
                      <button
                        type="button"
                        onClick={() => setSettings({ ...settings, paymentQrDataUrl: '' })}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove QR
                      </button>
                    )}
                  </div>
                )}
                {isAdmin && !offlineMode && (
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-brand-navy hover:bg-slate-50">
                    <ImagePlus className="h-3.5 w-3.5 text-brand-goldDark" />
                    <span>{settings.paymentQrDataUrl ? 'Replace Payment QR' : 'Attach Payment QR'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      data-testid="settings-qr-upload"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        try {
                          const dataUrl = await fileToNormalizedPngDataUrl(file, 420);
                          setSettings({ ...settings, paymentQrDataUrl: dataUrl });
                          setSettingsErr(null);
                        } catch (err) {
                          setSettingsErr(err instanceof Error ? err.message : 'Invalid QR image');
                        }
                      }}
                    />
                  </label>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-brand-navy">
                  <ImagePlus className="h-4 w-4 text-brand-goldDark" />
                  <span>Authorised Signatory (Signature &amp; Stamp)</span>
                </div>
                <p className="text-[11px] text-brand-muted">
                  Included automatically in Digital PDFs for WhatsApp &amp; Email. Stays blank when
                  printing hard copies.
                </p>
                {settings.signatoryImageDataUrl && (
                  <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-2.5">
                    <img
                      src={settings.signatoryImageDataUrl}
                      alt="Authorised Signatory Stamp and Signature"
                      className="h-16 max-w-[160px] rounded border border-slate-200 object-contain"
                    />
                    {isAdmin && !offlineMode && (
                      <button
                        type="button"
                        onClick={() => setSettings({ ...settings, signatoryImageDataUrl: '' })}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    )}
                  </div>
                )}
                {isAdmin && !offlineMode && (
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-brand-navy hover:bg-slate-50">
                    <ImagePlus className="h-3.5 w-3.5 text-brand-goldDark" />
                    <span>
                      {settings.signatoryImageDataUrl
                        ? 'Replace Signature / Stamp'
                        : 'Attach Signature / Stamp'}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      data-testid="settings-signatory-upload"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        try {
                          const dataUrl = await fileToNormalizedPngDataUrl(file, 480);
                          setSettings({ ...settings, signatoryImageDataUrl: dataUrl });
                          setSettingsErr(null);
                        } catch (err) {
                          setSettingsErr(err instanceof Error ? err.message : 'Invalid signatory image');
                        }
                      }}
                    />
                  </label>
                )}
              </div>
            </div>

            {/* Default & Service-Wise Terms & Payment Terms */}
            <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-brand-navy">
                  Default Quotation Terms &amp; Payment Terms
                </h3>
                <p className="mt-0.5 text-[11px] text-brand-muted">
                  Used as fallback when no service-specific template is configured below.
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs font-medium text-slate-700">
                  Default Terms &amp; Conditions
                  <textarea
                    rows={4}
                    disabled={!isAdmin || offlineMode}
                    value={settings.defaultTermsText ?? ''}
                    onChange={(e) =>
                      setSettings({ ...settings, defaultTermsText: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-xs disabled:bg-slate-50"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Default Payment Terms
                  <textarea
                    rows={4}
                    disabled={!isAdmin || offlineMode}
                    value={settings.defaultPaymentTermsText ?? ''}
                    onChange={(e) =>
                      setSettings({ ...settings, defaultPaymentTermsText: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-xs disabled:bg-slate-50"
                  />
                </label>
              </div>

              <div className="space-y-3 border-t border-slate-100 pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-semibold text-brand-navy">
                      Service-Wise Terms &amp; Payment Terms
                    </h4>
                    <p className="text-[11px] text-brand-muted">
                      Selecting a matching Service Title in Quotation Builder loads its T&amp;C and
                      Payment Terms automatically.
                    </p>
                  </div>
                  {isAdmin && !offlineMode && (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={newServiceName}
                        onChange={(e) => setNewServiceName(e.target.value)}
                        placeholder="e.g. HVAC Validation"
                        className="min-h-[36px] rounded-lg border border-slate-300 px-2.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const key = newServiceName.trim();
                          if (!key) return;
                          const currentMap: Record<string, ServiceTermsTemplate> = {
                            ...(settings.serviceTerms ?? {})
                          };
                          if (!currentMap[key]) {
                            currentMap[key] = {
                              termsText: settings.defaultTermsText ?? '',
                              paymentTermsText: settings.defaultPaymentTermsText ?? ''
                            };
                          }
                          setSettings({ ...settings, serviceTerms: currentMap });
                          setNewServiceName('');
                        }}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-brand-navy hover:bg-slate-50"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Service
                      </button>
                    </div>
                  )}
                </div>

                {Object.entries(settings.serviceTerms ?? {}).map(([serviceName, tpl]) => (
                  <div
                    key={serviceName}
                    className="space-y-2 rounded-lg border border-slate-200 bg-brand-ivory/40 p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-brand-navy">{serviceName}</span>
                      {isAdmin && !offlineMode && (
                        <button
                          type="button"
                          onClick={() => {
                            const next = { ...(settings.serviceTerms ?? {}) };
                            delete next[serviceName];
                            setSettings({ ...settings, serviceTerms: next });
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-red-700 hover:underline"
                        >
                          <Trash2 className="h-3 w-3" />
                          Remove
                        </button>
                      )}
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <label className="block text-[11px] font-medium text-slate-700">
                        Terms &amp; Conditions
                        <textarea
                          rows={3}
                          disabled={!isAdmin || offlineMode}
                          value={tpl.termsText ?? ''}
                          onChange={(e) => {
                            const next = { ...(settings.serviceTerms ?? {}) };
                            next[serviceName] = { ...tpl, termsText: e.target.value };
                            setSettings({ ...settings, serviceTerms: next });
                          }}
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white p-2 text-xs disabled:bg-slate-50"
                        />
                      </label>
                      <label className="block text-[11px] font-medium text-slate-700">
                        Payment Terms
                        <textarea
                          rows={3}
                          disabled={!isAdmin || offlineMode}
                          value={tpl.paymentTermsText ?? ''}
                          onChange={(e) => {
                            const next = { ...(settings.serviceTerms ?? {}) };
                            next[serviceName] = { ...tpl, paymentTermsText: e.target.value };
                            setSettings({ ...settings, serviceTerms: next });
                          }}
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white p-2 text-xs disabled:bg-slate-50"
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {settingsMsg && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-800">
                {settingsMsg}
              </div>
            )}
            {settingsErr && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
                {settingsErr}
              </div>
            )}

            {isAdmin && (
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingSettings || offlineMode}
                  data-testid="save-settings-btn"
                  className="min-h-[44px] rounded-lg bg-brand-navy px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {savingSettings ? 'Saving...' : 'Save Company Settings'}
                </button>
              </div>
            )}
          </form>
        )}
      </section>

      {/* Users & Roles (ADMIN Only) */}
      {isAdmin && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Shield className="h-4 w-4 text-brand-goldDark" />
            <h2 className="text-base font-semibold text-brand-navy">Users & Role Access</h2>
          </div>

          <form
            onSubmit={(e) => void handleCreateUser(e)}
            className="grid gap-3 rounded-lg border border-slate-200 bg-brand-ivory/40 p-3 sm:grid-cols-4"
          >
            <input
              type="text"
              required
              placeholder="Full Name"
              value={newUserName}
              onChange={(e) => setNewUserName(e.target.value)}
              disabled={offlineMode}
              className="min-h-[40px] rounded-md border border-slate-300 bg-white px-2.5 text-xs"
            />
            <input
              type="email"
              required
              placeholder="Work Email"
              value={newUserEmail}
              onChange={(e) => setNewUserEmail(e.target.value)}
              disabled={offlineMode}
              className="min-h-[40px] rounded-md border border-slate-300 bg-white px-2.5 text-xs"
            />
            <input
              type="password"
              required
              minLength={10}
              placeholder="Temp Password (10+ chars)"
              value={newUserPassword}
              onChange={(e) => setNewUserPassword(e.target.value)}
              disabled={offlineMode}
              className="min-h-[40px] rounded-md border border-slate-300 bg-white px-2.5 text-xs"
            />
            <div className="flex gap-2">
              <select
                value={newUserRole}
                onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                disabled={offlineMode}
                className="min-h-[40px] flex-1 rounded-md border border-slate-300 bg-white px-2 text-xs"
              >
                {ALL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={offlineMode}
                className="inline-flex min-h-[40px] items-center gap-1 rounded-md bg-brand-navy px-3 text-xs font-semibold text-white disabled:opacity-50"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>
          </form>

          {userMsg && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-800">
              {userMsg}
            </div>
          )}
          {userErr && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
              {userErr}
            </div>
          )}

          <div className="divide-y divide-slate-100">
            {users.map((u) => (
              <div
                key={u.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
              >
                <div>
                  <div className="font-semibold text-brand-navy">
                    {u.fullName}{' '}
                    <span className="font-normal text-brand-muted">({u.email})</span>
                  </div>
                  <div className="mt-0.5 text-slate-600">
                    Roles: {u.roles.join(', ')} · Status: {u.active ? 'Active' : 'Inactive'}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={offlineMode}
                  onClick={() => void handleToggleUserActive(u)}
                  className="min-h-[36px] rounded-lg border border-slate-300 px-3 py-1 text-xs font-medium hover:bg-slate-50 disabled:opacity-50"
                >
                  {u.active ? 'Deactivate' : 'Activate'}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Password Change */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <KeyRound className="h-4 w-4 text-brand-goldDark" />
          <h2 className="text-base font-semibold text-brand-navy">Change My Password</h2>
        </div>

        <form onSubmit={(e) => void handleChangePassword(e)} className="mt-4 grid gap-3 sm:grid-cols-3">
          <input
            type="password"
            placeholder="Current Password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            disabled={offlineMode}
            className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm disabled:bg-slate-50"
          />
          <input
            type="password"
            placeholder="New Password (10+ chars)"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            disabled={offlineMode}
            className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm disabled:bg-slate-50"
          />
          <input
            type="password"
            placeholder="Confirm New Password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            disabled={offlineMode}
            className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm disabled:bg-slate-50"
          />

          {pwdMsg && (
            <div className="sm:col-span-3 rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-800">
              {pwdMsg}
            </div>
          )}
          {pwdErr && (
            <div className="sm:col-span-3 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
              {pwdErr}
            </div>
          )}

          <div className="sm:col-span-3 flex justify-end">
            <button
              type="submit"
              disabled={offlineMode}
              className="min-h-[44px] rounded-lg bg-brand-navy px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              Update Password
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
