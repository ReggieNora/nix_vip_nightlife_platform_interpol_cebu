'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createNixSupabaseClient } from './client';

export type PushAppType = 'guest' | 'staff' | 'bar';

export interface NixInAppAlert {
  id: string;
  title: string;
  body: string;
  accent?: 'gold' | 'violet' | 'emerald' | 'rose';
  timestamp: number;
}

export interface SendPushPayload {
  appType: PushAppType;
  staffId?: string | null;
  tableId?: string | null;
  endpoint?: string | null;
  fallbackToAllStaff?: boolean;
  type?: 'table_request' | 'order_update' | 'general';
  requestId?: string | null;
  renotify?: boolean;
  actions?: Array<{ action: string; title: string }>;
  title: string;
  body: string;
  url?: string;
  tag?: string;
  urgent?: boolean;
  accent?: NixInAppAlert['accent'];
}

export interface SendPushResponse {
  ok: boolean;
  sent: number;
  failed: number;
  pruned: number;
  mode: string;
  statusCodes?: number[];
  reason?: string;
  errors?: Array<{ statusCode?: number; body?: string; message: string }>;
}

export interface PushDiagnostics {
  isStandalone: boolean;
  permission: NotificationPermission | 'unsupported';
  endpoint: string | null;
  endpointPreview: string;
  lastError: string | null;
}

export interface UsePushNotificationsOptions {
  appType: PushAppType;
  staffId?: string | null;
  tableId?: string | null;
  /** Optional custom API endpoint (defaults to '/api/notifications/send') */
  apiEndpoint?: string;
}

export interface RequestAndSubscribePushOptions {
  appType: PushAppType;
  staffId?: string | null;
  tableId?: string | null;
}

const LOCAL_ALERT_CHANNEL = 'nix_local_push_alerts_v1';

export const IOS_HOME_SCREEN_GUIDE_TEXT =
  'On iPhone: tap Share → Add to Home Screen, then open the icon to receive lock-screen alerts.';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const cleaned = base64String.trim().replace(/\s+/g, '');
  const padding = '='.repeat((4 - (cleaned.length % 4)) % 4);
  const base64 = (cleaned + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function arrayBufferToBase64(buffer: ArrayBuffer | null): string {
  if (!buffer) return '';
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

export function isIosDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent;
  return (
    /iPad|iPhone|iPod/i.test(ua) ||
    (window.navigator.platform === 'MacIntel' &&
      window.navigator.maxTouchPoints > 1)
  );
}

export function detectIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone
  );
}

export function detectIosSafariUninstalled(): boolean {
  if (typeof window === 'undefined') return false;
  if (!isIosDevice()) return false;
  return !detectIsStandalone();
}

async function upsertSubscriptionToSupabase(
  subscription: PushSubscription,
  options: RequestAndSubscribePushOptions
): Promise<boolean> {
  const supabase = createNixSupabaseClient();
  if (!supabase) return false;
  const p256dh = arrayBufferToBase64(subscription.getKey('p256dh'));
  const auth = arrayBufferToBase64(subscription.getKey('auth'));
  if (!subscription.endpoint || !p256dh || !auth) return false;

  const { error } = await supabase.from('push_subscriptions').upsert(
    {
      endpoint: subscription.endpoint,
      p256dh,
      auth,
      app_type: options.appType,
      staff_id: options.staffId ?? null,
      table_id: options.tableId ?? null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'endpoint' }
  );
  return !error;
}

async function ensureSwSubscriptionAndUpsert(
  options: RequestAndSubscribePushOptions
): Promise<{ subscription: PushSubscription | null; error: string | null }> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return { subscription: null, error: 'Service Worker unsupported' };
  }

  try {
    await navigator.serviceWorker.register('/sw.js', {
      scope: '/',
    });
    const reg = await navigator.serviceWorker.ready;
    if (!('pushManager' in reg)) {
      return { subscription: null, error: 'PushManager unavailable (add to Home Screen on iOS)' };
    }

    let sub = await reg.pushManager.getSubscription();
    const vapidKey = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '')
      .trim()
      .replace(/\s+/g, '');

    if (!sub) {
      if (!vapidKey) {
        return { subscription: null, error: 'Missing NEXT_PUBLIC_VAPID_PUBLIC_KEY' };
      }
      const applicationServerKey = urlBase64ToUint8Array(vapidKey);
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey,
      });
    }

    if (sub) {
      await upsertSubscriptionToSupabase(sub, options);
    }
    return { subscription: sub, error: null };
  } catch (err) {
    const message =
      err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    return { subscription: null, error: message };
  }
}

/**
 * Safe to attach directly to any Login / Clock In / Join Table button `onClick` handler.
 * Calls `Notification.requestPermission()` synchronously BEFORE any `await` so iOS WebKit
 * preserves the user-gesture token, then awaits `navigator.serviceWorker.ready`, subscribes
 * via PushManager with a properly trimmed Base64URL->Uint8Array key, and upserts to Supabase.
 */
export function requestAndSubscribePush(
  options: RequestAndSubscribePushOptions
): Promise<{
  permission: NotificationPermission | 'unsupported';
  subscribed: boolean;
  endpoint: string | null;
  error: string | null;
}> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return Promise.resolve({
      permission: 'unsupported',
      subscribed: false,
      endpoint: null,
      error: 'Notifications API unsupported',
    });
  }

  if (detectIosSafariUninstalled()) {
    return Promise.resolve({
      permission: Notification.permission,
      subscribed: false,
      endpoint: null,
      error: 'iOS requires Add to Home Screen',
    });
  }

  // CRITICAL: Start Notification.requestPermission() synchronously inside the user gesture
  // BEFORE any async serviceWorker / Supabase awaits so iOS WebKit honors the prompt.
  const permissionPromise: Promise<NotificationPermission> =
    Notification.permission === 'default'
      ? Notification.requestPermission()
      : Promise.resolve(Notification.permission);

  return permissionPromise
    .then(async (perm) => {
      if (perm !== 'granted') {
        return {
          permission: perm,
          subscribed: false,
          endpoint: null,
          error: `Permission ${perm}`,
        };
      }
      const { subscription, error } = await ensureSwSubscriptionAndUpsert(options);
      return {
        permission: perm,
        subscribed: Boolean(subscription),
        endpoint: subscription?.endpoint ?? null,
        error,
      };
    })
    .catch((err) => ({
      permission: Notification.permission,
      subscribed: false,
      endpoint: null,
      error: err instanceof Error ? err.message : String(err),
    }));
}

/**
 * Plays a warm, luxury harmonic chime via Web Audio API.
 * Safe to call anywhere — fails silently if browser autoplay policy blocks audio.
 */
export function playNixNotificationChime(
  variant: 'default' | 'urgent' | 'ready' = 'default'
): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes =
      variant === 'urgent'
        ? [587.33, 880, 1174.66] // D5 -> A5 -> D6
        : variant === 'ready'
        ? [523.25, 659.25, 783.99, 1046.5] // C5 -> E5 -> G5 -> C6
        : [523.25, 783.99]; // C5 -> G5

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);

      gain.gain.setValueAtTime(0.0001, now + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.09 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.09 + 0.42);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.45);
    });

    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 1200);
  } catch {
    // Ignore audio context errors when not unlocked by user gesture
  }
}

/**
 * Triggers a Web Push notification via /api/notifications/send and broadcasts
 * a lightweight same-origin fallback alert for demo tabs.
 */
export async function sendPushNotification(
  payload: SendPushPayload,
  apiEndpoint = '/api/notifications/send'
): Promise<SendPushResponse> {
  try {
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      const bc = new BroadcastChannel(LOCAL_ALERT_CHANNEL);
      bc.postMessage({
        type: 'NIX_ALERT',
        payload,
        timestamp: Date.now(),
      });
      bc.close();
    }
  } catch {
    // Ignore BroadcastChannel errors
  }

  try {
    const res = await fetch(apiEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as Partial<SendPushResponse>;
    if (!res.ok) {
      return {
        ok: false,
        sent: 0,
        failed: 1,
        pruned: 0,
        mode: 'error',
        reason: `HTTP ${res.status}`,
        errors: data.errors ?? [{ statusCode: res.status, message: `HTTP ${res.status}` }],
      };
    }
    return {
      ok: Boolean(data.ok),
      sent: Number(data.sent ?? 0),
      failed: Number(data.failed ?? 0),
      pruned: Number(data.pruned ?? 0),
      mode: data.mode ?? 'unknown',
      statusCodes: Array.isArray(data.statusCodes) ? data.statusCodes : undefined,
      reason: data.reason,
      errors: data.errors,
    };
  } catch (err) {
    return {
      ok: false,
      sent: 0,
      failed: 1,
      pruned: 0,
      mode: 'in_app_fallback',
      reason: err instanceof Error ? err.message : 'network_error',
    };
  }
}

export function usePushNotifications({
  appType,
  staffId = null,
  tableId = null,
  apiEndpoint = '/api/notifications/send',
}: UsePushNotificationsOptions) {
  const [permission, setPermission] = useState<
    NotificationPermission | 'unsupported'
  >('default');
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isSubscribing, setIsSubscribing] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIosSafariUninstalled, setIsIosSafariUninstalled] = useState(false);
  const [subscriptionEndpoint, setSubscriptionEndpoint] = useState<string | null>(null);
  const [lastSubscribeError, setLastSubscribeError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [activeAlert, setActiveAlert] = useState<NixInAppAlert | null>(null);
  const dismissTimerRef = useRef<number | null>(null);
  const autoPromptedRef = useRef(false);

  const dismissAlert = useCallback(() => {
    if (dismissTimerRef.current) {
      window.clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
    setActiveAlert(null);
  }, []);

  const triggerInAppAlert = useCallback(
    (
      alert: Omit<NixInAppAlert, 'id' | 'timestamp'>,
      chimeVariant: 'default' | 'urgent' | 'ready' = 'default'
    ) => {
      playNixNotificationChime(chimeVariant);
      if (dismissTimerRef.current) {
        window.clearTimeout(dismissTimerRef.current);
      }
      setActiveAlert({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title: alert.title,
        body: alert.body,
        accent: alert.accent ?? 'gold',
        timestamp: Date.now(),
      });
      dismissTimerRef.current = window.setTimeout(() => {
        setActiveAlert(null);
        dismissTimerRef.current = null;
      }, 6000);
    },
    []
  );

  // 1. Auto-register SW and auto-subscribe whenever Notification.permission === 'granted'
  //    AND whenever staffId or tableId is set/updated so Supabase rows are never orphaned with null IDs.
  useEffect(() => {
    if (typeof window === 'undefined') return;

    setIsStandalone(detectIsStandalone());
    setIsIosSafariUninstalled(detectIosSafariUninstalled());

    if (!('Notification' in window)) {
      setPermission('unsupported');
      return;
    }

    const currentPerm = Notification.permission;
    setPermission(currentPerm);

    let cancelled = false;

    if (currentPerm === 'granted') {
      ensureSwSubscriptionAndUpsert({ appType, staffId, tableId })
        .then(({ subscription, error }) => {
          if (cancelled) return;
          if (subscription) {
            setIsSubscribed(true);
            setSubscriptionEndpoint(subscription.endpoint);
            setLastSubscribeError(null);
          } else if (error) {
            setLastSubscribeError(error);
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setLastSubscribeError(err instanceof Error ? err.message : String(err));
          }
        });
    } else if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
    }

    return () => {
      cancelled = true;
    };
  }, [appType, staffId, tableId]);

  // 2. Android / Desktop Auto-Prompt: on non-iOS browsers where permission is 'default',
  //    automatically request permission & subscribe on login / table entry (or mount for bar).
  useEffect(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (autoPromptedRef.current) return;
    if (isIosDevice()) return;
    if (Notification.permission !== 'default') return;

    const hasIdentity =
      appType === 'bar' ||
      (appType === 'staff' && Boolean(staffId)) ||
      (appType === 'guest' && Boolean(tableId));

    if (!hasIdentity) return;

    autoPromptedRef.current = true;
    void requestAndSubscribePush({ appType, staffId, tableId }).then((res) => {
      setPermission(res.permission);
      if (res.subscribed) {
        setIsSubscribed(true);
      }
      if (res.endpoint) {
        setSubscriptionEndpoint(res.endpoint);
        setLastSubscribeError(null);
      } else if (res.error) {
        setLastSubscribeError(res.error);
      }
    });
  }, [appType, staffId, tableId]);

  // 3. Listen for same-origin local demo alerts via BroadcastChannel
  useEffect(() => {
    if (typeof window === 'undefined' || !('BroadcastChannel' in window)) return;
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel(LOCAL_ALERT_CHANNEL);
      bc.onmessage = (event) => {
        const msg = event.data as {
          type?: string;
          payload?: SendPushPayload;
        };
        if (msg?.type !== 'NIX_ALERT' || !msg.payload) return;
        const p = msg.payload;
        if (p.appType !== appType) return;
        if (
          p.tableId &&
          tableId &&
          p.tableId.toLowerCase() !== tableId.toLowerCase()
        ) {
          return;
        }
        triggerInAppAlert(
          {
            title: p.title,
            body: p.body,
            accent: p.accent ?? (p.urgent ? 'gold' : 'violet'),
          },
          p.urgent ? 'urgent' : 'ready'
        );
      };
    } catch {
      // Ignore BroadcastChannel errors
    }

    return () => {
      bc?.close();
    };
  }, [appType, tableId, triggerInAppAlert]);

  /**
   * Synchronous user-gesture push trigger for Login / Clock In / Join Table taps.
   */
  const triggerRequestAndSubscribe = useCallback(
    (overrides?: Partial<RequestAndSubscribePushOptions>) => {
      const merged: RequestAndSubscribePushOptions = {
        appType: overrides?.appType ?? appType,
        staffId: overrides?.staffId !== undefined ? overrides.staffId : staffId,
        tableId: overrides?.tableId !== undefined ? overrides.tableId : tableId,
      };
      const promise = requestAndSubscribePush(merged);
      void promise.then((res) => {
        setPermission(res.permission);
        if (res.subscribed) {
          setIsSubscribed(true);
        }
        if (res.endpoint) {
          setSubscriptionEndpoint(res.endpoint);
          setLastSubscribeError(null);
        } else if (res.error) {
          setLastSubscribeError(res.error);
        }
      });
      return promise;
    },
    [appType, staffId, tableId]
  );

  /**
   * Interactive menu trigger with toast feedback (used in hamburger menu).
   */
  const enableNotifications = useCallback(async (): Promise<boolean> => {
    if (typeof window === 'undefined') return false;

    if (detectIosSafariUninstalled()) {
      setIsIosSafariUninstalled(true);
      setStatusMessage(IOS_HOME_SCREEN_GUIDE_TEXT);
      triggerInAppAlert({
        title: 'Add to Home Screen for iOS Push',
        body: IOS_HOME_SCREEN_GUIDE_TEXT,
        accent: 'gold',
      });
      return false;
    }

    if (!('Notification' in window)) {
      setPermission('unsupported');
      setStatusMessage('In-app audio & banner alerts active.');
      triggerInAppAlert({
        title: 'In-App Alerts Active',
        body: 'Browser push is unavailable here; using live chime + banner alerts.',
        accent: 'violet',
      });
      return false;
    }

    setIsSubscribing(true);
    setStatusMessage(null);
    try {
      const res = await triggerRequestAndSubscribe();
      if (res.permission !== 'granted') {
        setStatusMessage('Notifications blocked — using in-app alerts.');
        triggerInAppAlert({
          title: 'Notifications Blocked',
          body: 'Enable Notifications in Settings for lock-screen alerts. In-app chimes remain active.',
          accent: 'rose',
        });
        return false;
      }
      setStatusMessage(
        res.subscribed
          ? 'Live lock-screen push alerts enabled.'
          : 'Alerts enabled (in-app fallback active).'
      );
      triggerInAppAlert(
        {
          title: 'Live Alerts Enabled',
          body:
            appType === 'guest'
              ? 'You will be notified for every stage of your order and server updates.'
              : appType === 'bar'
              ? 'You will receive instant alerts for every incoming VIP bar ticket.'
              : 'You will receive instant lock-screen alerts for guest calls and ready orders.',
          accent: 'emerald',
        },
        'ready'
      );
      return true;
    } finally {
      setIsSubscribing(false);
    }
  }, [appType, triggerInAppAlert, triggerRequestAndSubscribe]);

  /**
   * Sends a diagnostic test push targeting this device's current PushSubscription
   * endpoint via /api/notifications/send and surfaces any APNs/WebPush status or error.
   */
  const sendTestPush = useCallback(async () => {
    const labelMap: Record<PushAppType, { title: string; body: string }> = {
      guest: {
        title: 'Interpol VIP • Test Alert',
        body: 'Live table & drink delivery notifications are working on this device.',
      },
      staff: {
        title: "Table Owner's Table Needs Assistance",
        body: 'Test Push • VIP guest requested Ice & Mixers.',
      },
      bar: {
        title: 'Nix Bar • Test Ticket Alert',
        body: "Test Push • 1× Grey Goose + 4× Red Bull for Owner's Table.",
      },
    };
    const copy = labelMap[appType];

    if (detectIosSafariUninstalled()) {
      triggerInAppAlert(
        {
          title: 'iPhone Home Screen Required',
          body: IOS_HOME_SCREEN_GUIDE_TEXT,
          accent: 'gold',
        },
        'default'
      );
      return;
    }

    let currentEndpoint: string | null = null;
    try {
      const { subscription, error } = await ensureSwSubscriptionAndUpsert({
        appType,
        staffId,
        tableId,
      });
      if (subscription?.endpoint) {
        currentEndpoint = subscription.endpoint;
        setSubscriptionEndpoint(subscription.endpoint);
        setLastSubscribeError(null);
      } else if (error) {
        setLastSubscribeError(error);
      }
    } catch (err) {
      setLastSubscribeError(err instanceof Error ? err.message : String(err));
    }

    const res = await sendPushNotification(
      {
        appType,
        staffId,
        tableId,
        endpoint: currentEndpoint,
        fallbackToAllStaff: false,
        title: copy.title,
        body: copy.body,
        url: '/',
        tag: `nix-test-${appType}-${Date.now()}`,
        urgent: true,
        accent: 'gold',
      },
      apiEndpoint
    );

    if (res.mode === 'web_push' && res.sent > 0) {
      const httpCode = res.statusCodes?.[0] ?? 201;
      triggerInAppAlert(
        {
          title: `Test Push Sent (${res.sent}) • HTTP ${httpCode}`,
          body: `APNs/FCM returned ${httpCode}${
            res.failed > 0 ? ` • ${res.failed} failed` : ''
          }${res.pruned > 0 ? ` • pruned ${res.pruned}` : ''}`,
          accent: 'emerald',
        },
        'ready'
      );
      return;
    }

    if (res.errors && res.errors.length > 0) {
      const first = res.errors[0];
      const detail = first.body || first.message;
      triggerInAppAlert(
        {
          title: `APNs/Push Error ${first.statusCode ?? ''}`.trim(),
          body: `${detail}${
            res.pruned > 0 ? ` (pruned ${res.pruned} expired)` : ''
          }`,
          accent: 'rose',
        },
        'urgent'
      );
      return;
    }

    const reasonText =
      res.reason === 'vapid_keys_missing'
        ? 'Server VAPID keys not set — using local chime & banner.'
        : res.reason === 'no_subscribers'
        ? 'No saved subscription for this device yet — allow notifications on login first.'
        : res.reason === 'supabase_unconfigured'
        ? 'Supabase offline — showing local demo alert.'
        : res.reason
        ? `Status: ${res.reason}`
        : 'Local demo alert triggered.';

    triggerInAppAlert(
      {
        title: copy.title,
        body: reasonText,
        accent: res.reason === 'no_subscribers' ? 'gold' : 'violet',
      },
      'ready'
    );
  }, [appType, apiEndpoint, staffId, tableId, triggerInAppAlert]);

  useEffect(() => {
    return () => {
      if (dismissTimerRef.current) {
        window.clearTimeout(dismissTimerRef.current);
      }
    };
  }, []);

  const diagnostics: PushDiagnostics = {
    isStandalone,
    permission,
    endpoint: subscriptionEndpoint,
    endpointPreview: subscriptionEndpoint
      ? `${subscriptionEndpoint.slice(0, 28)}…`
      : lastSubscribeError
      ? lastSubscribeError
      : 'None (not subscribed)',
    lastError: lastSubscribeError,
  };

  return {
    permission,
    isSupported: permission !== 'unsupported',
    isSubscribed,
    isSubscribing,
    isStandalone,
    isIosSafariUninstalled,
    diagnostics,
    statusMessage,
    activeAlert,
    requestAndSubscribePush: triggerRequestAndSubscribe,
    enableNotifications,
    sendTestPush,
    sendTestAlert: sendTestPush,
    triggerInAppAlert,
    dismissAlert,
  };
}
