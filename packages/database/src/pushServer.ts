import * as webpush from 'web-push';
import {
  createNixSupabaseAdminClient,
  createNixSupabaseClient,
} from './client';
import type { PushAppType } from './pushNotifications';

export interface ServerPushRequestBody {
  appType?: PushAppType;
  staffId?: string | null;
  tableId?: string | null;
  title?: string;
  body?: string;
  url?: string;
  tag?: string;
  urgent?: boolean;
}

interface PushSubscriptionRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface ServerPushResult {
  ok: boolean;
  mode: 'web_push' | 'in_app_fallback';
  sent: number;
  pruned: number;
  reason?: string;
}

let vapidConfigured = false;

function ensureVapidConfigured(): boolean {
  if (vapidConfigured) return true;
  const publicKey = (
    process.env.VAPID_PUBLIC_KEY ||
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ||
    ''
  ).trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (
    process.env.VAPID_SUBJECT || 'mailto:vip@interpolcebu.com'
  ).trim();

  if (!publicKey || !privateKey) {
    return false;
  }

  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    vapidConfigured = true;
    return true;
  } catch {
    return false;
  }
}

/**
 * Shared server-side Web Push dispatcher for Next.js App Router route handlers.
 * Queries `push_subscriptions` in Supabase, sends payloads via `web-push`,
 * prunes expired 404/410 subscriptions, and falls back gracefully when VAPID
 * or Supabase credentials are not configured.
 */
export async function handleSendPushNotification(
  input: ServerPushRequestBody
): Promise<ServerPushResult> {
  const title = (input.title || 'Interpol VIP').trim();
  const body = (input.body || 'New live update from Interpol Cebu').trim();
  const appType = input.appType;

  if (!appType || !['guest', 'staff', 'bar'].includes(appType)) {
    return {
      ok: true,
      mode: 'in_app_fallback',
      sent: 0,
      pruned: 0,
      reason: 'invalid_app_type',
    };
  }

  if (!ensureVapidConfigured()) {
    return {
      ok: true,
      mode: 'in_app_fallback',
      sent: 0,
      pruned: 0,
      reason: 'vapid_keys_missing',
    };
  }

  const supabase =
    createNixSupabaseAdminClient() ?? createNixSupabaseClient();
  if (!supabase) {
    return {
      ok: true,
      mode: 'in_app_fallback',
      sent: 0,
      pruned: 0,
      reason: 'supabase_unconfigured',
    };
  }

  let query = supabase
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .eq('app_type', appType);

  if (input.staffId) {
    query = query.eq('staff_id', input.staffId);
  }
  if (input.tableId) {
    query = query.eq('table_id', input.tableId);
  }

  const { data, error } = await query;
  if (error || !data || data.length === 0) {
    return {
      ok: true,
      mode: 'web_push',
      sent: 0,
      pruned: 0,
      reason: error ? 'query_error' : 'no_subscribers',
    };
  }

  const rows = data as PushSubscriptionRow[];
  const payload = JSON.stringify({
    title,
    body,
    url: input.url || '/',
    tag: input.tag || `nix-${appType}`,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    urgent: Boolean(input.urgent),
  });

  let sent = 0;
  const expiredIds: string[] = [];

  await Promise.all(
    rows.map(async (row) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: row.endpoint,
            keys: {
              p256dh: row.p256dh,
              auth: row.auth,
            },
          },
          payload,
          { TTL: 60 }
        );
        sent += 1;
      } catch (err: unknown) {
        const statusCode = (err as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          expiredIds.push(row.id);
        }
      }
    })
  );

  if (expiredIds.length > 0) {
    await supabase.from('push_subscriptions').delete().in('id', expiredIds);
  }

  return {
    ok: true,
    mode: 'web_push',
    sent,
    pruned: expiredIds.length,
  };
}
