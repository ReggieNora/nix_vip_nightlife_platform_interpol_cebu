'use client';

import React, { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface InstallPwaBannerProps {
  /** Short app title shown in the banner (e.g. "Interpol VIP", "Nix Staff", "Nix Bar") */
  appName: string;
  /** Subtitle describing why to install */
  subtitle?: string;
}

const DISMISS_STORAGE_KEY = 'nix_pwa_banner_dismissed_v1';

/**
 * Dismissible midnight-purple & brushed-gold PWA install banner.
 * - On Chrome/Android/Desktop: captures `beforeinstallprompt` and triggers the native install prompt.
 * - On iOS Safari (not standalone): shows "Tap Share -> Add to Home Screen for live table & order alerts".
 * - Hidden automatically when already running in standalone PWA mode or dismissed.
 */
export function InstallPwaBanner({
  appName,
  subtitle = 'Install for full-screen mode & live table alerts',
}: InstallPwaBannerProps) {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [dismissed, setDismissed] = useState(true);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const isStandalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      Boolean(
        (window.navigator as unknown as { standalone?: boolean }).standalone
      );

    if (isStandalone) return;

    try {
      if (window.sessionStorage.getItem(DISMISS_STORAGE_KEY) === 'true') {
        return;
      }
    } catch {
      // Ignore storage errors
    }

    const ua = window.navigator.userAgent;
    const isIos =
      /iPad|iPhone|iPod/i.test(ua) ||
      (window.navigator.platform === 'MacIntel' &&
        window.navigator.maxTouchPoints > 1);
    const isSafari = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua);

    if (isIos && isSafari) {
      setShowIosGuide(true);
      setDismissed(false);
    }

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setShowIosGuide(false);
      setDismissed(false);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setDismissed(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  if (dismissed || (!deferredPrompt && !showIosGuide)) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.sessionStorage.setItem(DISMISS_STORAGE_KEY, 'true');
    } catch {
      // Ignore storage errors
    }
  };

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    setInstalling(true);
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setDismissed(true);
      }
      setDeferredPrompt(null);
    } catch {
      // Ignore prompt errors
    } finally {
      setInstalling(false);
    }
  };

  return (
    <div
      role="region"
      aria-label={`Install ${appName}`}
      className="fixed bottom-4 left-1/2 z-[70] w-[calc(100%-24px)] max-w-md -translate-x-1/2 rounded-2xl border border-[#E5B869]/35 bg-[#120A22]/95 px-3.5 py-3 shadow-[0_14px_40px_rgba(0,0,0,0.65),0_0_24px_rgba(229,184,105,0.14)] backdrop-blur-xl"
    >
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E5B869]/30 bg-[#07050F]">
          <img
            src="/icons/icon-192.png"
            alt={appName}
            className="h-8 w-8 rounded-lg object-contain"
          />
        </div>

        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-semibold tracking-wide text-[#F7DC9E]">
            {showIosGuide ? `Install ${appName}` : `Add ${appName} App`}
          </p>
          <p className="mt-0.5 text-[11px] leading-snug text-purple-100/80">
            {showIosGuide
              ? 'On iPhone: tap Share → Add to Home Screen, then open the icon to receive lock-screen alerts.'
              : subtitle}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {deferredPrompt && (
            <button
              type="button"
              onClick={handleInstall}
              disabled={installing}
              className="rounded-full bg-gradient-to-r from-[#C8963E] via-[#E5B869] to-[#B8842E] px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-[#140D04] shadow-[0_0_16px_rgba(229,184,105,0.3)] transition hover:brightness-110 active:scale-95 disabled:opacity-60"
            >
              {installing ? 'Adding…' : 'Install'}
            </button>
          )}
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss install banner"
            className="flex h-7 w-7 items-center justify-center rounded-full border border-white/10 bg-white/5 text-xs text-purple-200/75 transition hover:bg-white/10 hover:text-white"
          >
            ✕
          </button>
        </div>
      </div>
    </div>
  );
}

export interface NixNotificationToastProps {
  alert: {
    id: string;
    title: string;
    body: string;
    accent?: 'gold' | 'violet' | 'emerald' | 'rose';
  } | null;
  onDismiss: () => void;
}

/**
 * High-contrast luxury gold/violet in-app alert banner paired with Web Audio chimes.
 */
export function NixNotificationToast({
  alert,
  onDismiss,
}: NixNotificationToastProps) {
  if (!alert) return null;

  const accentClasses =
    alert.accent === 'emerald'
      ? 'border-emerald-400/45 shadow-[0_12px_36px_rgba(0,0,0,0.65),0_0_24px_rgba(16,185,129,0.22)]'
      : alert.accent === 'rose'
      ? 'border-rose-400/45 shadow-[0_12px_36px_rgba(0,0,0,0.65),0_0_24px_rgba(244,63,94,0.24)]'
      : alert.accent === 'violet'
      ? 'border-purple-400/45 shadow-[0_12px_36px_rgba(0,0,0,0.65),0_0_24px_rgba(139,92,246,0.28)]'
      : 'border-[#E5B869]/55 shadow-[0_12px_36px_rgba(0,0,0,0.65),0_0_26px_rgba(229,184,105,0.28)]';

  const dotClasses =
    alert.accent === 'emerald'
      ? 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.85)]'
      : alert.accent === 'rose'
      ? 'bg-rose-400 shadow-[0_0_10px_rgba(251,113,133,0.85)]'
      : alert.accent === 'violet'
      ? 'bg-purple-400 shadow-[0_0_10px_rgba(167,139,250,0.85)]'
      : 'bg-[#E5B869] shadow-[0_0_10px_rgba(229,184,105,0.9)]';

  return (
    <div
      key={alert.id}
      role="status"
      aria-live="polite"
      onClick={onDismiss}
      className={`fixed left-1/2 top-4 z-[90] w-[calc(100%-24px)] max-w-md -translate-x-1/2 cursor-pointer rounded-2xl border bg-[#120A22]/95 px-4 py-3 backdrop-blur-xl transition-all ${accentClasses}`}
      style={{ top: 'max(16px, env(safe-area-inset-top))' }}
    >
      <div className="flex items-start gap-3">
        <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${dotClasses}`} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-bold tracking-wide text-white">
            {alert.title}
          </p>
          <p className="mt-0.5 text-[11px] leading-snug text-purple-100/85">
            {alert.body}
          </p>
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDismiss();
          }}
          aria-label="Dismiss notification"
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] text-purple-200/70 hover:bg-white/10 hover:text-white"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
