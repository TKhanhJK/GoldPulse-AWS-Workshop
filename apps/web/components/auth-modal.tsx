'use client';

import React, { useState, useEffect } from 'react';
import { AuthProvidersResponse, UserSession } from '@goldpulse/types';
import {
  X,
  Lock,
  Mail,
  User,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Loader2,
  KeyRound,
} from 'lucide-react';
import { BrandLogo } from './brand-logo';
import { GoogleBrandIcon } from './google-icon';
import { fetchWithCache, getCachedData } from '@/lib/client-cache';
import { usePreferences } from './preferences-provider';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (user: UserSession) => void;
  initialMode?: 'login' | 'register';
  initialError?: string | null;
}

export function AuthModal({
  isOpen,
  onClose,
  onSuccess,
  initialMode = 'login',
  initialError = null,
}: AuthModalProps) {
  const { t } = usePreferences();
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [googleEnabled, setGoogleEnabled] = useState<boolean | null>(() => {
    const cached = getCachedData<AuthProvidersResponse>('/api/auth/providers');
    return cached?.data?.success && typeof cached.data.google?.enabled === 'boolean'
      ? cached.data.google.enabled
      : null;
  });
  const [error, setError] = useState<string | null>(initialError);
  const [forgotSuccess, setForgotSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setError(initialError || null);
      setForgotSuccess(null);
      setGoogleLoading(false);
    }
  }, [isOpen, initialMode, initialError]);

  useEffect(() => {
    if (!isOpen) return;
    const controller = new AbortController();

    fetchWithCache<AuthProvidersResponse>('/api/auth/providers', {
      ttlMs: 120_000,
      signal: controller.signal,
    })
      .then((data) => {
        if (!controller.signal.aborted && data?.success && typeof data.google?.enabled === 'boolean') {
          setGoogleEnabled(data.google.enabled);
        }
      })
      .catch(() => {
        // Giữ nguyên trạng thái mặc định nếu không đọc được provider config
      });

    return () => controller.abort();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleGoogleSignIn = () => {
    setError(null);

    if (googleEnabled === false) {
      setError(t.authModal.googleErrors.google_not_configured);
      return;
    }

    setGoogleLoading(true);
    const currentUrl = new URL(window.location.href);
    currentUrl.searchParams.delete('authError');
    currentUrl.searchParams.delete('authSuccess');
    currentUrl.searchParams.delete('authMode');
    currentUrl.searchParams.delete('authIntent');
    const returnTo = `${currentUrl.pathname}${currentUrl.search}` || '/';

    const oauthUrl = `/api/auth/google?mode=${encodeURIComponent(mode)}&returnTo=${encodeURIComponent(returnTo)}`;
    window.location.assign(oauthUrl);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setForgotSuccess(null);
    setLoading(true);

    try {
      if (mode === 'forgot') {
        const res = await fetch('/api/auth/forgot-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error || t.authModal.fallbackError);
        }
        setForgotSuccess(data.message || t.authModal.forgotSuccessDefault);
        return;
      }

      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const bodyData = mode === 'login' ? { email, password } : { email, password, name };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyData),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error || t.authModal.fallbackError);
      }

      onSuccess(data.user);
      onClose();
      setEmail('');
      setPassword('');
      setName('');
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const isBusy = loading || googleLoading;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <BrandLogo variant="footer" />
            <span className="text-slate-300 dark:text-slate-700">|</span>
            <h3 className="font-semibold text-slate-800 dark:text-slate-100 text-sm">
              {mode === 'forgot'
                ? t.authModal.forgotTitle
                : mode === 'login'
                ? t.authModal.loginTitle
                : t.authModal.registerTitle}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab switch (ẩn khi ở chế độ quên mật khẩu) */}
        {mode !== 'forgot' && (
          <div className="flex border-b border-slate-100 dark:border-slate-800 p-1 bg-slate-100/60 dark:bg-slate-800/80 mx-6 mt-5 rounded-xl">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                setMode('login');
                setError(null);
                setForgotSuccess(null);
              }}
              className={`flex-1 py-2 text-sm font-semibold rounded-lg transition-all ${
                mode === 'login'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
              }`}
            >
              {t.authModal.loginTab}
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                setMode('register');
                setError(null);
                setForgotSuccess(null);
              }}
              className={`flex-1 py-2 text-sm font-semibold rounded-lg transition-all ${
                mode === 'register'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
              }`}
            >
              {t.authModal.registerTab}
            </button>
          </div>
        )}

        {/* Error Notification */}
        {error && (
          <div className="mx-6 mt-4 p-3 rounded-lg bg-red-50 dark:bg-rose-500/15 border border-red-200 dark:border-rose-500/30 flex items-start gap-2.5 text-sm text-red-600 dark:text-rose-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Forgot Password Success Notification */}
        {forgotSuccess && (
          <div className="mx-6 mt-4 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 flex items-start gap-2.5 text-sm text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{forgotSuccess}</span>
          </div>
        )}

        {/* Google OAuth 2.0 / OpenID Connect (chỉ hiển thị khi server đã bật Google OAuth) */}
        {mode !== 'forgot' && googleEnabled === true && (
          <div className="px-6 pt-5">
            <button
              type="button"
              disabled={isBusy}
              onClick={handleGoogleSignIn}
              data-testid="google-oauth-button"
              className="w-full py-2.5 px-4 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/80 active:scale-[0.99] text-slate-800 dark:text-slate-100 font-semibold text-sm rounded-xl border border-slate-200 dark:border-slate-700 shadow-xs transition-all flex items-center justify-center gap-2.5 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {googleLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
                  <span>{t.authModal.googleRedirecting}</span>
                </>
              ) : (
                <>
                  <GoogleBrandIcon className="w-5 h-5 shrink-0" />
                  <span>
                    {mode === 'login' ? t.authModal.googleLoginBtn : t.authModal.googleRegisterBtn}
                  </span>
                </>
              )}
            </button>

            <div className="relative my-4 flex items-center">
              <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
              <span className="px-3 text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">
                {t.authModal.orContinueWithEmail}
              </span>
              <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
            </div>
          </div>
        )}

        {/* Form Body */}
        <form onSubmit={handleSubmit} className={`px-6 pb-6 space-y-4 ${mode === 'forgot' || googleEnabled !== true ? 'pt-5' : ''}`}>
          {mode === 'forgot' && (
            <div className="flex items-start gap-3 p-3 rounded-xl bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/25 text-xs text-slate-700 dark:text-slate-300">
              <KeyRound className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <span>{t.authModal.forgotDesc}</span>
            </div>
          )}

          {mode === 'register' && (
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                {t.authModal.fullNameLabel}
              </label>
              <div className="relative">
                <User className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t.authModal.fullNamePlaceholder}
                  className="w-full pl-9 pr-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all placeholder:text-slate-400"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
              {t.authModal.emailLabel}
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full pl-9 pr-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all placeholder:text-slate-400"
              />
            </div>
          </div>

          {mode !== 'forgot' && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {t.authModal.passwordLabel}
                </label>
                {mode === 'login' && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setMode('forgot');
                      setError(null);
                      setForgotSuccess(null);
                    }}
                    className="text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline"
                  >
                    {t.authModal.forgotPasswordLink}
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t.authModal.passwordPlaceholder}
                  className="w-full pl-9 pr-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all placeholder:text-slate-400"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={isBusy}
            className="w-full mt-2 py-2.5 px-4 bg-amber-500 hover:bg-amber-600 active:scale-[0.99] text-slate-950 font-bold rounded-xl shadow-sm transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{t.authModal.processing}</span>
              </>
            ) : (
              <>
                <span>
                  {mode === 'forgot'
                    ? t.authModal.forgotSubmit
                    : mode === 'login'
                    ? t.authModal.loginSubmit
                    : t.authModal.registerSubmit}
                </span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>

          {mode === 'forgot' && (
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
                setForgotSuccess(null);
              }}
              className="w-full py-2 px-4 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white flex items-center justify-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{t.authModal.backToLogin}</span>
            </button>
          )}
        </form>

        {/* Footer info */}
        <div className="px-6 py-3.5 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-100 dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400">
          {t.authModal.footerNote}
        </div>
      </div>
    </div>
  );
}
