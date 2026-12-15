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
  /** Optional direct PushSubscription endpoint (used by "Send Test Push") */
  endpoint?: string | null;
  /** When true (default), falls back to all active subscribers for that app_type if no bound staff_id/table_id row exists yet */
  fallbackToAllStaff?: boolean;
  type?: 'table_request' | 'order_update' | 'general';
  requestId?: string | null;
  renotify?: boolean;
  actions?: Array<{ action: string; title: string }>;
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
  staff_id?: string | null;
  table_id?: string | null;
}

export interface PushDeliveryError {
  statusCode?: number;
  body?: string;
  message: string;
}

export interface ServerPushResult {
  ok: boolean;
  mode: 'web_push' | 'in_app_fallback';
  sent: number;
  failed: number;
  pruned: number;
  statusCodes?: number[];
  errors?: PushDeliveryError[];
  reason?: string;
}

let vapidConfigured = false;

function resolveValidVapidSubject(): string {
  const raw = (process.env.VAPID_SUBJECT || '').trim();
  if (raw.startsWith('mailto:') || raw.startsWith('https://')) {
    return raw;
  }
  return 'mailto:alerts@nixnightlife.com';
}

function ensureVapidConfigured(): boolean {
  if (vapidConfigured) return true;
  const publicKey = (
    process.env.VAPID_PUBLIC_KEY ||
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ||
    ''
  )
    .trim()
    .replace(/\s+/g, '');
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '')
    .trim()
    .replace(/\s+/g, '');
  const subject = resolveValidVapidSubject();

  if (!publicKey || !privateKey) {
    return false;
  }

  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    vapidConfigured = true;
    return true;
  } catch (err) {
    console.error('[nix-push] setVapidDetails failed:', err);
    return false;
  }
}

function normalizeMatchToken(value: string | null | undefined): string {
  return (value || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Shared server-side APNs & FCM compliant Web Push dispatcher.
 * Queries `push_subscriptions` in Supabase by `app_type` + `staff_id`/`table_id`
 * with automatic fallback to all active subscribers for that `app_type`,
 * logs exact APNs/FCM HTTP status codes, and prunes expired 404/410 endpoints.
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
      failed: 0,
      pruned: 0,
      reason: 'invalid_app_type',
    };
  }

  if (!ensureVapidConfigured()) {
    return {
      ok: true,
      mode: 'in_app_fallback',
      sent: 0,
      failed: 0,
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
      failed: 0,
      pruned: 0,
      reason: 'supabase_unconfigured',
    };
  }

  let rows: PushSubscriptionRow[] = [];

  // 1. Direct device endpoint targeting (e.g., "Send Test Push")
  if (input.endpoint && input.endpoint.trim()) {
    const { data, error } = await supabase
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth, staff_id, table_id')
      .eq('endpoint', input.endpoint.trim());

    if (error) {
      console.error('[nix-push] endpoint lookup error:', error.message);
      return {
        ok: false,
        mode: 'web_push',
        sent: 0,
        failed: 0,
        pruned: 0,
        reason: `supabase_query_error: ${error.message}`,
      };
    }
    rows = (data as PushSubscriptionRow[]) || [];
  } else {
    // 2. App-type targeting with normalized staff_id / table_id matching + safe fallback
    const { data, error } = await supabase
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth, staff_id, table_id')
      .eq('app_type', appType);

    if (error) {
      console.error('[nix-push] subscription query error:', error.message);
      return {
        ok: false,
        mode: 'web_push',
        sent: 0,
        failed: 0,
        pruned: 0,
        reason: `supabase_query_error: ${error.message}`,
      };
    }

    const allRows = (data as PushSubscriptionRow[]) || [];
    const targetStaffNorm = normalizeMatchToken(input.staffId);
    const targetTableNorm = normalizeMatchToken(input.tableId);
    const allowFallback = input.fallbackToAllStaff !== false;

    if (appType === 'staff' && targetStaffNorm) {
      const assigned = allRows.filter((row) => {
        const rowStaffNorm = normalizeMatchToken(row.staff_id);
        return (
          rowStaffNorm &&
          (rowStaffNorm === targetStaffNorm ||
            rowStaffNorm.includes(targetStaffNorm) ||
            targetStaffNorm.includes(rowStaffNorm))
        );
      });
      rows = assigned.length > 0 ? assigned : allowFallback ? allRows : [];
    } else if (appType === 'guest' && targetTableNorm) {
      const tableMatched = allRows.filter((row) => {
        const rowTableNorm = normalizeMatchToken(row.table_id);
        return rowTableNorm === targetTableNorm;
      });
      rows = tableMatched.length > 0 ? tableMatched : allowFallback ? allRows : [];
    } else {
      rows = allRows;
    }
  }

  if (rows.length === 0) {
    console.log(
      `[nix-push] no_subscribers for app_type=${appType} staff_id=${input.staffId ?? 'any'} table_id=${input.tableId ?? 'any'}`
    );
    return {
      ok: true,
      mode: 'web_push',
      sent: 0,
      failed: 0,
      pruned: 0,
      reason: 'no_subscribers',
    };
  }

  const payload = JSON.stringify({
    title,
    body,
    tag: input.tag || `nix-${appType}`,
    renotify: Boolean(input.renotify ?? Boolean(input.tag)),
    url: input.url || '/',
    tableId: input.tableId ?? null,
    staffId: input.staffId ?? null,
    type: input.type ?? 'general',
    requestId: input.requestId ?? null,
    actions: input.actions ?? undefined,
    icon: '/icon-192x192.png',
    badge: '/icon-192x192.png',
    urgent: Boolean(input.urgent),
  });

  let sent = 0;
  let failed = 0;
  const expiredIds: string[] = [];
  const statusCodes: number[] = [];
  const errors: PushDeliveryError[] = [];

  await Promise.all(
    rows.map(async (row) => {
      try {
        const response = await webpush.sendNotification(
          {
            endpoint: row.endpoint,
            keys: {
              p256dh: row.p256dh,
              auth: row.auth,
            },
          },
          payload,
          {
            TTL: 60,
            headers: {
              Urgency: 'high',
            },
          }
        );
        sent += 1;
        statusCodes.push(response.statusCode);
        console.log(
          `[nix-push] delivered app_type=${appType} statusCode=${response.statusCode} endpoint=${row.endpoint.slice(0, 48)}...`
        );
      } catch (err: unknown) {
        failed += 1;
        const pushErr = err as {
          statusCode?: number;
          body?: string;
          message?: string;
        };
        const statusCode = pushErr?.statusCode;
        const errBody = typeof pushErr?.body === 'string' ? pushErr.body.trim() : undefined;
        const errMessage =
          errBody ||
          pushErr?.message ||
          'Unknown APNs/FCM push delivery error';
        console.error(
          `[nix-push] delivery failed app_type=${appType} statusCode=${statusCode ?? 'unknown'} error=${errMessage}`
        );
        if (statusCode === 404 || statusCode === 410) {
          expiredIds.push(row.id);
        }
        errors.push({
          statusCode,
          body: errBody,
          message: errMessage,
        });
      }
    })
  );

  if (expiredIds.length > 0) {
    console.log(`[nix-push] pruning ${expiredIds.length} expired subscription(s)`);
    await supabase.from('push_subscriptions').delete().in('id', expiredIds);
  }

  return {
    ok: sent > 0 || failed === 0,
    mode: 'web_push',
    sent,
    failed,
    pruned: expiredIds.length,
    statusCodes: statusCodes.length > 0 ? statusCodes : undefined,
    errors: errors.length > 0 ? errors : undefined,
    reason: failed > 0 && sent === 0 ? 'delivery_failed' : undefined,
  };
}

export interface AcknowledgeTableRequestInput {
  requestId?: string | null;
  staffId?: string | null;
  tableId?: string | null;
}

export interface AcknowledgeTableRequestResult {
  ok: boolean;
  requestId: string | null;
  tableId: string | null;
  tableLabel: string | null;
  notifiedGuest: boolean;
  reason?: string;
}

/**
 * Shared server-side handler for POST /api/requests/acknowledge.
 * Marks `table_pages` row as `acknowledged` in Supabase and pushes a confirmation
 * back to the patron (`app_type: 'guest'`) that staff is on the way.
 */
export async function handleAcknowledgeTableRequest(
  input: AcknowledgeTableRequestInput
): Promise<AcknowledgeTableRequestResult> {
  const requestId = (input.requestId || '').trim();
  const staffLabel = (input.staffId || 'Your server').trim();
  let tableId = (input.tableId || '').trim() || null;
  let tableLabel: string | null = tableId;

  if (!requestId) {
    return {
      ok: false,
      requestId: null,
      tableId,
      tableLabel,
      notifiedGuest: false,
      reason: 'missing_request_id',
    };
  }

  const supabase =
    createNixSupabaseAdminClient() ?? createNixSupabaseClient();
  const acknowledgedAt = new Date().toISOString();

  if (supabase) {
    const { data, error } = await supabase
      .from('table_pages')
      .update({
        status: 'acknowledged',
        acknowledged_at: acknowledgedAt,
        ...(input.staffId ? { staff_name: staffLabel } : {}),
      })
      .eq('id', requestId)
      .select('id, booth_id, booth_label, staff_name')
      .maybeSingle();

    if (error) {
      console.error('[nix-ack] failed to update table_pages:', error.message);
    } else if (data) {
      const row = data as {
        booth_id?: string | null;
        booth_label?: string | null;
      };
      if (row.booth_id) tableId = row.booth_id;
      if (row.booth_label) tableLabel = row.booth_label;
    }
  }

  const pushRes = await handleSendPushNotification({
    appType: 'guest',
    tableId,
    type: 'general',
    tag: `ack-${requestId}`,
    renotify: true,
    title: `${staffLabel} is on the way`,
    body: tableLabel
      ? `Your request for Table ${tableLabel} has been acknowledged.`
      : 'Your server acknowledged your request and is heading to your table.',
    url: '/',
    urgent: true,
  });

  return {
    ok: true,
    requestId,
    tableId,
    tableLabel,
    notifiedGuest: pushRes.sent > 0,
  };
}
