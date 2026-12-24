import { FormEvent, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, Lock, ShieldCheck, Wifi } from 'lucide-react';
import { useAuth } from '../../app/AuthContext';
import { ApiError } from '../../lib/api';

export function LoginPage() {
  const { login, offlineExpired } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email.trim(), password);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to reach server. An online connection is required to sign in.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-brand-ivory px-4 py-8">
      {/* Subtle architectural background accents */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-brand-gold/10 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-brand-navy/10 blur-3xl"
      />

      <div className="relative grid w-full max-w-4xl overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-elevated lg:grid-cols-12 animate-fade-up">
        {/* Executive Brand Showcase Panel (Desktop) */}
        <div className="hidden flex-col justify-between bg-gradient-to-br from-brand-navy via-[#15253B] to-[#0D1724] p-8 text-white lg:col-span-5 lg:flex">
          <div>
            <div className="inline-flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-brand-gold/60 bg-white/10 text-lg font-bold text-amber-200 shadow-inner">
                Z
              </div>
              <div>
                <div className="text-base font-bold tracking-wide text-white">ZIVANTA CRM</div>
                <div className="text-xs font-medium text-amber-200">Accuracy Builds Trust</div>
              </div>
            </div>

            <h2 className="mt-8 text-2xl font-bold leading-snug text-white">
              Precision Calibration &amp; Service Operations Platform
            </h2>
            <p className="mt-3 text-xs leading-relaxed text-slate-200">
              Manage every enquiry, meeting, quotation, work order, site visit, GST / Non-GST invoice,
              and payment receipt from one unified workspace.
            </p>
          </div>

          <ul className="mt-8 space-y-3 border-t border-white/15 pt-6 text-xs text-slate-100">
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
              <span>11-stage enquiry-to-settlement lifecycle with audit history</span>
            </li>
            <li className="flex items-start gap-2.5">
              <Wifi className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
              <span>Offline-first PWA drafts &amp; automatic background sync</span>
            </li>
            <li className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
              <span>Role-scoped access &amp; immutable issued PDF snapshots</span>
            </li>
          </ul>
        </div>

        {/* Sign-in Form Panel */}
        <div className="p-6 sm:p-8 lg:col-span-7 lg:p-10">
          <div className="flex items-center gap-3 border-b border-slate-100 pb-4 lg:hidden">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-navy font-bold text-amber-200">
              Z
            </div>
            <div>
              <h1 className="text-lg font-bold text-brand-navy">Zivanta CRM</h1>
              <p className="text-xs text-brand-muted">Accuracy Builds Trust</p>
            </div>
          </div>

          <div className="hidden lg:block">
            <span className="inline-flex items-center rounded-full border border-brand-gold/30 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-brand-goldDark">
              Authorized Workspace Sign-In
            </span>
            <h1 className="mt-3 text-2xl font-bold text-brand-navy">Welcome back</h1>
            <p className="mt-1 text-xs text-brand-muted">
              Sign in with your organization credentials to open Zivanta CRM.
            </p>
          </div>

          {offlineExpired && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 animate-fade-in">
              <Lock className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Your offline trusted-device session expired. Connect to the internet and sign in to
                resume and synchronize your queued drafts.
              </span>
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-xs font-semibold uppercase tracking-wide text-brand-ink">
                Work Email
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="mt-1.5 min-h-[46px] w-full rounded-xl border border-slate-300 bg-brand-ivory/40 px-3.5 py-2.5 text-sm text-brand-ink transition focus:border-brand-goldDark focus:bg-white"
              />
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-semibold uppercase tracking-wide text-brand-ink">
                Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-brand-ivory/40 px-3.5 py-2.5 pr-11 text-sm text-brand-ink transition focus:border-brand-goldDark focus:bg-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-brand-muted hover:bg-slate-100 hover:text-brand-navy"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700 animate-fade-in">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-brand-navy px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-all duration-150 hover:bg-slate-800 active:scale-[0.99] disabled:opacity-60"
            >
              <ShieldCheck className="h-4 w-4 text-amber-300" />
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-brand-muted">
            Offline access is enabled automatically after initial online sign-in.
          </p>
        </div>
      </div>
    </div>
  );
}
