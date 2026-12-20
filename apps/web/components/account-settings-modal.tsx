'use client';

import React, { useState, useEffect } from 'react';
import { AuthProvidersResponse, UserSession } from '@goldpulse/types';
import {
  X,
  User,
  Lock,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Save,
  Link2,
  Unlink,
} from 'lucide-react';
import { GoogleBrandIcon } from './google-icon';
import { fetchWithCache, getCachedData } from '@/lib/client-cache';
import { usePreferences } from './preferences-provider';

interface AccountSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: UserSession;
  onUpdated: (user: UserSession) => void;
  initialError?: string | null;
  initialSuccess?: string | null;
}

export function AccountSettingsModal({
  isOpen,
  onClose,
  user,
  onUpdated,
  initialError = null,
  initialSuccess = null,
}: AccountSettingsModalProps) {
  const { t } = usePreferences();
  const [name, setName] = useState(user.name || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [linkingGoogle, setLinkingGoogle] = useState(false);
  const [unlinkingGoogle, setUnlinkingGoogle] = useState(false);
  const [googleEnabled, setGoogleEnabled] = useState<boolean | null>(() => {
    const cached = getCachedData<AuthProvidersResponse>('/api/auth/providers');
    return cached?.data?.success && typeof cached.data.google?.enabled === 'boolean'
      ? cached.data.google.enabled
      : null;
  });
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [successMsg, setSuccessMsg] = useState<string | null>(initialSuccess);

  const isPasswordlessGoogleUser = user.hasPassword === false;
  const isGoogleLinked = Boolean(user.googleLinked || user.authProvider === 'GOOGLE' || user.authProvider === 'BOTH');

  useEffect(() => {
    if (isOpen) {
      setName(user.name || '');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setAvatarFailed(false);
      setLinkingGoogle(false);
      setUnlinkingGoogle(false);
      setError(initialError || null);
      setSuccessMsg(initialSuccess || null);
    }
  }, [isOpen, user, initialError, initialSuccess]);

  useEffect(() => {
    if (!isOpen || isGoogleLinked) return;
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
        // Bỏ qua nếu không tải được trạng thái provider
      });

    return () => controller.abort();
  }, [isOpen, isGoogleLinked]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleLinkGoogle = () => {
    setError(null);
    setSuccessMsg(null);

    if (googleEnabled === false) {
      setError(t.authModal.googleErrors.google_not_configured);
      return;
    }

    setLinkingGoogle(true);
    const currentUrl = new URL(window.location.href);
    currentUrl.searchParams.delete('authError');
    currentUrl.searchParams.delete('authSuccess');
    currentUrl.searchParams.delete('authMode');
    currentUrl.searchParams.delete('authIntent');
    const returnTo = `${currentUrl.pathname}${currentUrl.search}` || '/';

    window.location.assign(`/api/auth/google?intent=link&returnTo=${encodeURIComponent(returnTo)}`);
  };

  const handleUnlinkGoogle = async () => {
    setError(null);
    setSuccessMsg(null);

    if (isPasswordlessGoogleUser) {
      setError(t.accountModal.googleUnlinkNeedPass);
      return;
    }

    setUnlinkingGoogle(true);
    try {
      const res = await fetch('/api/auth/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ unlinkGoogle: true }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || t.accountModal.errUpdateFailed);
      }
      onUpdated(data.user);
      setSuccessMsg(t.accountModal.googleUnlinkSuccess);
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setUnlinkingGoogle(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const wantsPasswordChange = Boolean(currentPassword || newPassword || confirmPassword);
    if (wantsPasswordChange) {
      if (isPasswordlessGoogleUser) {
        if (!newPassword) {
          setError(t.accountModal.errMissingNewPassword);
          return;
        }
      } else if (!currentPassword || !newPassword) {
        setError(t.accountModal.errMissingPassword);
        return;
      }

      if (newPassword.length < 6) {
        setError(t.accountModal.errShortPassword);
        return;
      }
      if (newPassword !== confirmPassword) {
        setError(t.accountModal.errMismatchPassword);
        return;
      }
    }

    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        name,
      };
      if (wantsPasswordChange) {
        if (!isPasswordlessGoogleUser) {
          payload.currentPassword = currentPassword;
        }
        payload.newPassword = newPassword;
      }

      const res = await fetch('/api/auth/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error || t.accountModal.errUpdateFailed);
      }

      onUpdated(data.user);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccessMsg(
        wantsPasswordChange
          ? isPasswordlessGoogleUser
            ? t.accountModal.successPasswordSet
            : t.accountModal.successProfileAndPassword
          : t.accountModal.successProfileOnly
      );
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md max-h-[90vh] flex flex-col bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/60 shrink-0">
          <div className="flex items-center gap-2.5">
            {user.avatarUrl && !avatarFailed ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={user.avatarUrl}
                alt={user.name || user.email}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="w-8 h-8 rounded-full object-cover ring-2 ring-amber-400/50 shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-slate-900 dark:bg-amber-500 text-amber-400 dark:text-slate-950 flex items-center justify-center font-bold text-xs shrink-0">
                {(user.name?.[0] || user.email[0]).toUpperCase()}
              </div>
            )}
            <div>
              <h3 className="font-semibold text-slate-900 dark:text-white text-base">
                {t.accountModal.title}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">{user.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.accountModal.closeAria}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-rose-500/15 border border-red-200 dark:border-rose-500/30 flex items-start gap-2 text-xs text-red-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 flex items-start gap-2 text-xs text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
              {t.accountModal.displayNameLabel}
            </label>
            <div className="relative">
              <User className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
              <input
                type="text"
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t.accountModal.displayNamePlaceholder}
                className="w-full pl-9 pr-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
              />
            </div>
          </div>

          {/* Liên kết tài khoản Google (chỉ hiển thị khi Google OAuth được bật hoặc tài khoản đã liên kết) */}
          {(googleEnabled === true || isGoogleLinked) && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            <div className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>{t.accountModal.googleSectionTitle}</span>
            </div>

            {isGoogleLinked ? (
              <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200/80 dark:border-emerald-500/25 flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 flex items-center justify-center shrink-0">
                  <GoogleBrandIcon className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                      {t.accountModal.googleConnectedBadge}
                    </span>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                    {t.accountModal.googleConnectedDesc}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={unlinkingGoogle || saving}
                  onClick={() => void handleUnlinkGoogle()}
                  title={isPasswordlessGoogleUser ? t.accountModal.googleUnlinkNeedPass : t.accountModal.googleUnlinkBtn}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-300 transition-colors shrink-0 disabled:opacity-50"
                >
                  {unlinkingGoogle ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Unlink className="w-3 h-3" />
                  )}
                  <span>
                    {unlinkingGoogle ? t.accountModal.googleUnlinking : t.accountModal.googleUnlinkBtn}
                  </span>
                </button>
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-2.5">
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  {t.accountModal.googleNotConnectedDesc}
                </p>
                <button
                  type="button"
                  disabled={linkingGoogle || saving}
                  onClick={handleLinkGoogle}
                  className="w-full py-2 px-3 rounded-xl text-xs font-semibold bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {linkingGoogle ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-500" />
                      <span>{t.accountModal.googleConnecting}</span>
                    </>
                  ) : (
                    <>
                      <GoogleBrandIcon className="w-4 h-4 shrink-0" />
                      <span>{t.accountModal.googleConnectBtn}</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
          )}

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>
                {isPasswordlessGoogleUser
                  ? t.accountModal.setPasswordTitle
                  : t.accountModal.changePasswordTitle}
              </span>
            </div>

            {isPasswordlessGoogleUser ? (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {t.accountModal.setPasswordHint}
              </p>
            ) : (
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder={t.accountModal.currentPasswordPlaceholder}
                className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
              />
            )}

            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder={t.accountModal.newPasswordPlaceholder}
              className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
            />
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder={t.accountModal.confirmPasswordPlaceholder}
              className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
            >
              {t.common.close}
            </button>
            <button
              type="submit"
              disabled={saving || linkingGoogle || unlinkingGoogle}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 transition-colors disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{t.accountModal.saveChanges}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
