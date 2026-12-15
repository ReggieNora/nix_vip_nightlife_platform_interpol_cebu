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
  reason?: string;
  errors?: Array<{ statusCode?: number; message: string }>;
}

export interface UsePushNotificationsOptions {
  appType: PushAppType;
  staffId?: string | null;
  tableId?: string | null;
  /** Optional custom API endpoint (defaults to '/api/notifications/send') */
  apiEndpoint?: string;
}

const LOCAL_ALERT_CHANNEL = 'nix_local_push_alerts_v1';

export const IOS_HOME_SCREEN_GUIDE_TEXT =
  'On iPhone: tap Share → Add to Home Screen, then open the icon to receive lock-screen alerts.';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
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

export function detectIosSafariUninstalled(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent;
  const isIos =
    /iPad|iPhone|iPod/i.test(ua) ||
    (window.navigator.platform === 'MacIntel' &&
      window.navigator.maxTouchPoints > 1);
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    Boolean(
      (window.navigator as unknown as { standalone?: boolean }).standalone
    );
  return isIos && !isStandalone;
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
  const [isIosSafariUninstalled, setIsIosSafariUninstalled] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [activeAlert, setActiveAlert] = useState<NixInAppAlert | null>(null);
  const dismissTimerRef = useRef<number | null>(null);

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

  // Passive check on mount: NEVER calls Notification.requestPermission() here (iOS requires user gesture)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    setIsIosSafariUninstalled(detectIosSafariUninstalled());

    if (!('Notification' in window)) {
      setPermission('unsupported');
    } else {
      setPermission(Notification.permission);
    }

    if (!('serviceWorker' in navigator)) return;

    let cancelled = false;
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then(async (registration) => {
        if (cancelled) return;
        try {
          if ('pushManager' in registration) {
            const existing = await registration.pushManager.getSubscription();
            if (!cancelled && existing) {
              setIsSubscribed(true);
            }
          }
        } catch {
          // Ignore PushManager check failures
        }
      })
      .catch(() => {
        // Ignore SW registration failure on unsupported/insecure contexts
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Listen for same-origin local demo alerts via BroadcastChannel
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

  const upsertSubscription = useCallback(
    async (subscription: PushSubscription) => {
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
          app_type: appType,
          staff_id: staffId ?? null,
          table_id: tableId ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'endpoint' }
      );
      return !error;
    },
    [appType, staffId, tableId]
  );

  // Keep Supabase subscription metadata synced when staffId/tableId changes
  useEffect(() => {
    if (
      !isSubscribed ||
      typeof window === 'undefined' ||
      !('serviceWorker' in navigator)
    ) {
      return;
    }
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager?.getSubscription())
      .then((sub) => {
        if (sub) {
          void upsertSubscription(sub);
        }
      })
      .catch(() => {});
  }, [isSubscribed, staffId, tableId, upsertSubscription]);

  /**
   * MUST be called directly from a user onClick handler (iOS WebKit requirement).
   * Calls Notification.requestPermission() synchronously as the first await to preserve
   * iOS user-gesture activation, then registers /sw.js, subscribes via PushManager,
   * and saves to Supabase push_subscriptions.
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
      // CRITICAL for iOS WebKit: requestPermission must run first inside the user click gesture
      const result = await Notification.requestPermission();
      setPermission(result);

      if (result !== 'granted') {
        setStatusMessage('Notifications blocked — using in-app alerts.');
        triggerInAppAlert({
          title: 'Notifications Blocked',
          body: 'Enable Notifications in Settings for lock-screen alerts. In-app chimes remain active.',
          accent: 'rose',
        });
        return false;
      }

      const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
      if ('serviceWorker' in navigator) {
        const registration = await navigator.serviceWorker.register('/sw.js', {
          scope: '/',
        });
        const readyReg = await navigator.serviceWorker.ready;
        const activeReg = readyReg || registration;

        if ('pushManager' in activeReg && vapidKey) {
          let sub = await activeReg.pushManager.getSubscription();
          if (!sub) {
            sub = await activeReg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlBase64ToUint8Array(vapidKey),
            });
          }
          const saved = await upsertSubscription(sub);
          setIsSubscribed(true);
          setStatusMessage(
            saved
              ? 'Live lock-screen push alerts enabled.'
              : 'Device subscribed (Supabase offline — local alerts active).'
          );
        } else {
          setIsSubscribed(true);
          setStatusMessage(
            vapidKey
              ? 'PushManager unavailable — using in-app alerts.'
              : 'Alerts enabled (set NEXT_PUBLIC_VAPID_PUBLIC_KEY for APNs/Web Push).'
          );
        }
      } else {
        setIsSubscribed(true);
        setStatusMessage('Alerts enabled (in-app mode).');
      }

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
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Subscription failed';
      setStatusMessage(`Push setup note: ${msg}`);
      triggerInAppAlert({
        title: 'Push Setup Diagnostic',
        body: `${msg}. In-app chime & banner alerts remain active.`,
        accent: 'rose',
      });
      return false;
    } finally {
      setIsSubscribing(false);
    }
  }, [appType, triggerInAppAlert, upsertSubscription]);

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
      if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager?.getSubscription();
        if (sub?.endpoint) {
          currentEndpoint = sub.endpoint;
          // Ensure Supabase has the latest record before testing
          await upsertSubscription(sub);
        }
      }
    } catch {
      // Proceed with fallback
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
      triggerInAppAlert(
        {
          title: `Test Push Delivered (${res.sent})`,
          body: `APNs/FCM accepted push for ${appType}${
            res.pruned > 0 ? ` • pruned ${res.pruned} stale token(s)` : ''
          }.`,
          accent: 'emerald',
        },
        'ready'
      );
      return;
    }

    if (res.errors && res.errors.length > 0) {
      const first = res.errors[0];
      triggerInAppAlert(
        {
          title: `Push Error ${first.statusCode ?? ''}`.trim(),
          body: `${first.message}${
            res.pruned > 0 ? ` (pruned ${res.pruned} expired token)` : ''
          }`,
          accent: 'rose',
        },
        'urgent'
      );
      return;
    }

    // Fallback: show diagnostic reason + local native notification if granted
    const reasonText =
      res.reason === 'vapid_keys_missing'
        ? 'Server VAPID keys not set — using local chime & banner.'
        : res.reason === 'no_subscribers'
        ? 'No saved subscription for this device yet — tap "Enable Live Alerts" first.'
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
  }, [appType, apiEndpoint, staffId, tableId, triggerInAppAlert, upsertSubscription]);

  useEffect(() => {
    return () => {
      if (dismissTimerRef.current) {
        window.clearTimeout(dismissTimerRef.current);
      }
    };
  }, []);

  return {
    permission,
    isSupported: permission !== 'unsupported',
    isSubscribed,
    isSubscribing,
    isIosSafariUninstalled,
    statusMessage,
    activeAlert,
    enableNotifications,
    sendTestPush,
    sendTestAlert: sendTestPush,
    triggerInAppAlert,
    dismissAlert,
  };
}
