'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createNixSupabaseClient, isNixDemoMode } from './client';
import { getAssignedServerForBooth } from './floorAssignments';
import { isSupabaseMissingTableError } from './offlineQueue';
import type { BoothZone } from './types';
import type { SupabaseSyncStatus } from './useLiveTickets';

export type TablePageKind =
  | 'call_server'
  | 'bill_out'
  | 'ice_mixers'
  | 'more_bottles'
  | 'fresh_glasses'
  | 'manager_escalation';
export type TablePageStatus = 'pending' | 'acknowledged';

export interface TablePageRequest {
  id: string;
  venue_id: string;
  booth_id: string;
  booth_name: string;
  table_code: string;
  table_label: string;
  guest_name: string;
  request_type: TablePageKind;
  kind: TablePageKind;
  label: string;
  assigned_host: string;
  status: TablePageStatus;
  created_at: string;
  acknowledged_at: string | null;
  acknowledged_by: string | null;
}

export interface SharedApprovedComp {
  id: string;
  tableCode: string;
  offerSummary: string;
  reason: string;
  discountAmountPhp: number;
  resolvedAt?: string | null;
}

export interface AssignedServerProfile {
  id: string;
  name: string;
  role: string;
  avatarUrl: string | null;
  rating: number;
}

export interface BoothPilotInfo {
  code: string;
  zoneLabel: string;
  spaceLabel: string;
  assignedHost: string;
  assignedHostFull: string;
  assignedServer: AssignedServerProfile;
}

export const TABLE_PAGE_COOLDOWN_SECONDS = 60;

export const TABLE_PAGE_OPTIONS: readonly {
  kind: TablePageKind;
  label: string;
  shortHint: string;
}[] = [
  { kind: 'call_server', label: 'Call Server', shortHint: 'Table Service' },
  { kind: 'bill_out', label: 'Bill Out', shortHint: 'Settle Check' },
  { kind: 'ice_mixers', label: 'Ice & Mixers', shortHint: 'Refill Bucket' },
  { kind: 'more_bottles', label: 'More Bottles', shortHint: 'Menu / Round' },
  { kind: 'fresh_glasses', label: 'Fresh Glasses', shortHint: 'Glassware & Tidy' },
] as const;

export const TABLE_PAGES_STORAGE_KEY = 'nix_interpol_table_pages_v1';
export const TABLE_PAGES_COMPS_STORAGE_KEY = 'nix_interpol_pilot_approved_comps_v1';
export const TABLE_PAGES_CHANNEL_NAME = 'nix_interpol_table_pages_sync_v1';
export const TABLE_PAGES_LOCAL_EVENT = 'nix:table_pages:updated';

const TABLE_PAGES_SELECT_COLUMNS =
  'id, booth_id, booth_label, staff_name, request_type, status, created_at, acknowledged_at';

function generatePageUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Normalizes Mezzanine VIP booth identifiers across apps:
 * `"Owner's Table"` -> `"OWNER'S TABLE"`, `"vvip1"` -> `"VVIP 1"`,
 * `"VIP 4"` / `"V4"` / `"Booth VIP 4"` -> `"VIP 4"`.
 */
export function normalizeBoothCode(value: string | null | undefined): string {
  const raw = String(value || '')
    .trim()
    .toUpperCase();
  if (!raw) return '';
  if (raw.includes('OWNER')) return "OWNER'S TABLE";
  const vvipMatch = raw.match(/\bVVIP[\s\-_]*1\b/);
  if (vvipMatch) return 'VVIP 1';
  const vipMatch = raw.match(/\bVIP[\s\-_]*([1-5])\b/);
  if (vipMatch) return `VIP ${vipMatch[1]}`;
  const cleaned = raw
    .replace(/^VIP\s+COUCH\s+/, '')
    .replace(/^DJ\s+BOOTH\s+/, '')
    .replace(/^HIGH-?TOP\s+/, '')
    .replace(/^BOOTH\s+/, '')
    .replace(/^TABLE\s+/, '')
    .trim();
  const shortVip = cleaned.match(/^V([1-5])$/);
  if (shortVip) return `VIP ${shortVip[1]}`;
  if (cleaned === 'DJ1') return "OWNER'S TABLE";
  if (cleaned === 'DJ2') return 'VVIP 1';
  return cleaned;
}

export function getBoothPilotInfo(
  tableCode: string,
  tableName?: string,
  zone?: BoothZone,
  assignmentOverrides?: Record<string, string> | null,
  ratingOverrides?: Record<string, number> | null
): BoothPilotInfo {
  const code = normalizeBoothCode(tableCode) || 'VIP 1';
  const isFlagshipDj = code === "OWNER'S TABLE" || code === 'VVIP 1';
  const inferredZone: BoothZone = zone ?? (isFlagshipDj ? 'dj' : 'vip');

  const zoneLabel = isFlagshipDj ? 'DJ Flagship VIP' : 'Mezzanine VIP';

  const spaceLabel =
    code === "OWNER'S TABLE"
      ? "Owner's Table • DJ VIP"
      : `${code} • ${zoneLabel}`;

  const serverProfile = getAssignedServerForBooth(code, assignmentOverrides);
  const liveRating =
    ratingOverrides?.[serverProfile.key] ??
    ratingOverrides?.[serverProfile.name.toLowerCase()] ??
    serverProfile.baseRating;

  const assignedServer: AssignedServerProfile = {
    id: serverProfile.id,
    name: serverProfile.name,
    role: serverProfile.role,
    avatarUrl: serverProfile.avatarUrl,
    rating: Math.round(liveRating * 10) / 10,
  };
  const assignedHost = assignedServer.name;
  const assignedHostFull = `${assignedServer.name} (${assignedServer.role})`;

  void tableName;
  return {
    code,
    zoneLabel,
    spaceLabel,
    assignedHost,
    assignedHostFull,
    assignedServer,
  };
}

/**
 * Table pages are routed to the booth's assigned server and are always visible to VIP Lead & Owner.
 */
export function canStaffSeeTablePage(
  page: TablePageRequest,
  staffName: string | null | undefined,
  isOwner: boolean
): boolean {
  if (isOwner) return true;
  if (!staffName) return false;
  const lower = staffName.trim().toLowerCase();
  if (lower.includes('vip lead') || lower.includes('owner') || lower.includes('gm')) {
    return true;
  }
  const host = page.assigned_host.trim().toLowerCase();
  return lower.startsWith(host) || lower.includes(host);
}

export function resolveTablePageKind(value: unknown): { kind: TablePageKind; label: string } {
  const raw = String(value || 'call_server').trim();
  const lower = raw.toLowerCase();
  if (lower === 'manager_escalation' || lower.includes('escalat')) {
    return { kind: 'manager_escalation', label: 'Owner Escalation' };
  }
  const byKind = TABLE_PAGE_OPTIONS.find((o) => o.kind === lower);
  if (byKind) return { kind: byKind.kind, label: byKind.label };
  const byLabel = TABLE_PAGE_OPTIONS.find((o) => o.label.toLowerCase() === lower);
  if (byLabel) return { kind: byLabel.kind, label: byLabel.label };
  if (lower === 'need_server' || lower === 'need server' || lower === 'call server') {
    return { kind: 'call_server', label: 'Call Server' };
  }
  if (lower.includes('bill') || lower.includes('check')) {
    return { kind: 'bill_out', label: 'Bill Out' };
  }
  if (lower.includes('ice') || lower.includes('mixer')) {
    return { kind: 'ice_mixers', label: 'Ice & Mixers' };
  }
  if (lower === 'order_bottle' || lower.includes('bottle') || lower.includes('order')) {
    return { kind: 'more_bottles', label: 'More Bottles' };
  }
  if (lower.includes('glass') || lower.includes('tidy')) {
    return { kind: 'fresh_glasses', label: 'Fresh Glasses' };
  }
  return { kind: 'call_server', label: 'Call Server' };
}

function mapSupabaseTablePageRow(
  row: Record<string, unknown>,
  venueId = 'interpol-cebu'
): TablePageRequest {
  const boothId =
    normalizeBoothCode(String(row.booth_id ?? row.table_code ?? 'VIP 1')) || 'VIP 1';
  const resolved = resolveTablePageKind(row.request_type ?? row.kind ?? row.label);
  const staffName = String(row.staff_name ?? row.assigned_host ?? 'Marco').trim() || 'Marco';
  const boothName =
    String(row.booth_name ?? row.booth_label ?? row.table_label ?? boothId).trim() || boothId;

  return {
    id: String(row.id),
    venue_id: String(row.venue_id || venueId),
    booth_id: boothId,
    booth_name: boothName,
    table_code: boothId,
    table_label: boothName,
    guest_name: String(row.guest_name || 'VIP Guest'),
    request_type: resolved.kind,
    kind: resolved.kind,
    label: resolved.label,
    assigned_host: staffName,
    status: row.status === 'acknowledged' ? 'acknowledged' : 'pending',
    created_at: String(row.created_at || new Date().toISOString()),
    acknowledged_at: row.acknowledged_at ? String(row.acknowledged_at) : null,
    acknowledged_by: row.acknowledged_by
      ? String(row.acknowledged_by)
      : row.status === 'acknowledged'
        ? staffName
        : null,
  };
}

function toSupabaseTablePageRow(page: TablePageRequest) {
  return {
    id: page.id,
    booth_id: normalizeBoothCode(page.booth_id || page.table_code) || 'VIP 1',
    booth_label: page.booth_name || page.table_label,
    staff_name: page.assigned_host,
    request_type: page.request_type || page.kind,
    status: page.status,
    created_at: page.created_at,
    acknowledged_at: page.acknowledged_at,
  };
}

function sortPagesNewestFirst(list: TablePageRequest[]): TablePageRequest[] {
  return [...list].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
}

function mergePages(base: TablePageRequest[], incoming: TablePageRequest[]): TablePageRequest[] {
  const byId = new Map<string, TablePageRequest>();
  for (const p of base) byId.set(p.id, p);
  for (const p of incoming) {
    const existing = byId.get(p.id);
    // Preserve 'acknowledged' over stale 'pending'
    if (existing?.status === 'acknowledged' && p.status === 'pending') {
      continue;
    }
    const resolvedGuest =
      p.guest_name && p.guest_name !== 'VIP Guest'
        ? p.guest_name
        : existing?.guest_name && existing.guest_name !== 'VIP Guest'
          ? existing.guest_name
          : p.guest_name || 'VIP Guest';
    byId.set(p.id, {
      ...existing,
      ...p,
      guest_name: resolvedGuest,
      acknowledged_by: p.acknowledged_by ?? existing?.acknowledged_by ?? null,
    });
  }
  return sortPagesNewestFirst(Array.from(byId.values()));
}

function reconcilePagesWithRemote(
  prev: TablePageRequest[],
  remote: TablePageRequest[]
): TablePageRequest[] {
  const remoteIds = new Set(remote.map((p) => p.id));
  const retained = prev.filter((p) => remoteIds.has(p.id));
  return mergePages(retained, remote);
}

export function readLocalTablePages(): TablePageRequest[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(TABLE_PAGES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sortPagesNewestFirst(
      parsed.map((item) => mapSupabaseTablePageRow(item as Record<string, unknown>))
    );
  } catch {
    return [];
  }
}

export function writeLocalTablePages(pages: TablePageRequest[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TABLE_PAGES_STORAGE_KEY, JSON.stringify(pages));
  } catch {
    // Ignore storage quota errors
  }

  try {
    window.dispatchEvent(new CustomEvent(TABLE_PAGES_LOCAL_EVENT, { detail: pages }));
  } catch {
    // Ignore
  }

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const channel = new BroadcastChannel(TABLE_PAGES_CHANNEL_NAME);
      channel.postMessage({ type: 'pages_updated', pages });
      channel.close();
    } catch {
      // Ignore
    }
  }
}

export function readLocalApprovedComps(): SharedApprovedComp[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(TABLE_PAGES_COMPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SharedApprovedComp[]) : [];
  } catch {
    return [];
  }
}

export function writeLocalApprovedComps(comps: SharedApprovedComp[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TABLE_PAGES_COMPS_STORAGE_KEY, JSON.stringify(comps));
  } catch {
    // Ignore
  }
}

export async function clearTablePagesPilotState(venueId = 'interpol-cebu'): Promise<void> {
  writeLocalTablePages([]);
  writeLocalApprovedComps([]);

  if (!isNixDemoMode()) {
    const supabase = createNixSupabaseClient();
    if (supabase) {
      try {
        await supabase
          .from('table_pages')
          .delete()
          .neq('id', '00000000-0000-0000-0000-000000000000');
      } catch {
        // Ignore if table not provisioned
      }
    }
  }

  try {
    await fetch(`/api/table-pages?venueId=${encodeURIComponent(venueId)}`, {
      method: 'DELETE',
    });
  } catch {
    // Local clear already applied
  }
}

export async function syncPilotApprovedComps(
  venueId: string,
  comps: SharedApprovedComp[]
): Promise<void> {
  writeLocalApprovedComps(comps);

  try {
    await fetch('/api/table-pages', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ venueId, approvedComps: comps }),
    });
  } catch {
    // Non-blocking sync
  }
}

export interface SendTablePageInput {
  tableCode: string;
  tableName?: string;
  zone?: BoothZone;
  guestName: string;
  kind: TablePageKind;
  assignedHostOverride?: string;
}

export interface UseTablePagesOptions {
  venueId?: string;
  pollIntervalMs?: number;
  enabled?: boolean;
}

export function useTablePages(options: UseTablePagesOptions = {}) {
  const venueId = options.venueId || 'interpol-cebu';
  const pollIntervalMs = options.pollIntervalMs ?? 2500;
  const enabled = options.enabled ?? true;
  const demoMode = isNixDemoMode();

  const [pages, setPages] = useState<TablePageRequest[]>([]);
  const [approvedComps, setApprovedComps] = useState<SharedApprovedComp[]>([]);
  const [isOnline, setIsOnline] = useState(true);
  const [syncStatus, setSyncStatus] = useState<SupabaseSyncStatus>(() =>
    demoMode ? 'local_demo' : 'live_supabase'
  );
  const lastRemoteLiveRef = useRef(false);
  const supabaseBackoffUntilRef = useRef(0);
  const rtChannelRef = useRef<ReturnType<NonNullable<ReturnType<typeof createNixSupabaseClient>>['channel']> | null>(null);

  const fetchFromFallbackApi = useCallback(async () => {
    try {
      const res = await fetch(`/api/table-pages?venueId=${encodeURIComponent(venueId)}`, {
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        ok?: boolean;
        live?: boolean;
        pages?: TablePageRequest[];
        approvedComps?: SharedApprovedComp[];
      };

      if (Array.isArray(data.pages)) {
        setPages((prev) => {
          const next =
            data.pages!.length === 0
              ? data.live || demoMode
                ? []
                : prev
              : mergePages(prev, data.pages!);
          if (typeof window !== 'undefined') {
            try {
              window.localStorage.setItem(TABLE_PAGES_STORAGE_KEY, JSON.stringify(next));
            } catch {
              // Ignore
            }
          }
          return next;
        });
      }

      if (Array.isArray(data.approvedComps) && (data.approvedComps.length > 0 || demoMode)) {
        setApprovedComps(data.approvedComps);
        writeLocalApprovedComps(data.approvedComps);
      }
    } catch {
      // Silently rely on local state when offline
    }
  }, [demoMode, venueId]);

  const fetchFromServer = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setIsOnline(false);
      return;
    }

    if (demoMode) {
      setSyncStatus('local_demo');
      await fetchFromFallbackApi();
      return;
    }

    const supabase = createNixSupabaseClient();
    if (!supabase) {
      setSyncStatus('local_demo');
      await fetchFromFallbackApi();
      return;
    }

    // Back off direct PostgREST polling for 30s after a 404/400 schema error to prevent console spam
    if (Date.now() < supabaseBackoffUntilRef.current) {
      await fetchFromFallbackApi();
      return;
    }

    const { data: pagesData, error: pagesError } = await supabase
      .from('table_pages')
      .select(TABLE_PAGES_SELECT_COLUMNS)
      .order('created_at', { ascending: false })
      .limit(50);

    if (!pagesError && Array.isArray(pagesData)) {
      lastRemoteLiveRef.current = true;
      supabaseBackoffUntilRef.current = 0;
      setSyncStatus('live_supabase');
      const remotePages = pagesData.map((row) =>
        mapSupabaseTablePageRow(row as Record<string, unknown>, venueId)
      );
      setPages((prev) => {
        const next = reconcilePagesWithRemote(prev, remotePages);
        if (typeof window !== 'undefined') {
          try {
            window.localStorage.setItem(TABLE_PAGES_STORAGE_KEY, JSON.stringify(next));
          } catch {
            // Ignore
          }
        }
        return next;
      });
    } else if (pagesError && isSupabaseMissingTableError(pagesError)) {
      supabaseBackoffUntilRef.current = Date.now() + 30_000;
      setSyncStatus('table_missing');
      await fetchFromFallbackApi();
    } else if (pagesError) {
      supabaseBackoffUntilRef.current = Date.now() + 30_000;
      setSyncStatus(
        typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'table_missing'
      );
    }
  }, [demoMode, fetchFromFallbackApi, venueId]);

  // 1. Local hydration + cross-tab listeners + 2.5s polling fallback + online/offline tracking
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    setIsOnline(navigator.onLine);

    setPages(readLocalTablePages().filter((p) => p.venue_id === venueId));
    setApprovedComps(venueId === 'interpol-cebu' ? readLocalApprovedComps() : []);
    void fetchFromServer();

    const handleOnline = () => {
      setIsOnline(true);
      void fetchFromServer();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key === TABLE_PAGES_STORAGE_KEY) {
        setPages(readLocalTablePages().filter((p) => p.venue_id === venueId));
      } else if (event.key === TABLE_PAGES_COMPS_STORAGE_KEY) {
        setApprovedComps(venueId === 'interpol-cebu' ? readLocalApprovedComps() : []);
      }
    };

    const handleLocalEvent = (event: Event) => {
      const detail = (event as CustomEvent<TablePageRequest[]>).detail;
      if (Array.isArray(detail)) {
        setPages(detail);
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('storage', handleStorage);
    window.addEventListener(TABLE_PAGES_LOCAL_EVENT, handleLocalEvent);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(TABLE_PAGES_CHANNEL_NAME);
        channel.onmessage = (event) => {
          if (event.data?.type === 'pages_updated' && Array.isArray(event.data.pages)) {
            setPages(event.data.pages as TablePageRequest[]);
          }
        };
      } catch {
        // Ignore
      }
    }

    const pollId = window.setInterval(() => {
      void fetchFromServer();
    }, pollIntervalMs);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener(TABLE_PAGES_LOCAL_EVENT, handleLocalEvent);
      channel?.close();
      window.clearInterval(pollId);
    };
  }, [enabled, fetchFromServer, pollIntervalMs]);

  // 2. Live Supabase Realtime subscription on `public.table_pages`
  useEffect(() => {
    if (!enabled || demoMode) return;
    const supabase = createNixSupabaseClient();
    if (!supabase) return;

    const handlePageUpsert = (row: Record<string, unknown> | undefined) => {
      if (!row || !row.id) return;
      setSyncStatus('live_supabase');
      const mapped = mapSupabaseTablePageRow(row, venueId);
      setPages((prev) => {
        const next = mergePages(prev, [mapped]);
        if (typeof window !== 'undefined') {
          try {
            window.localStorage.setItem(TABLE_PAGES_STORAGE_KEY, JSON.stringify(next));
          } catch {
            // Ignore
          }
        }
        return next;
      });
    };

    const handlePageDelete = (oldRow: Record<string, unknown> | undefined) => {
      if (!oldRow || !oldRow.id) return;
      const oldId = String(oldRow.id);
      setPages((prev) => {
        const next = prev.filter((p) => p.id !== oldId);
        if (typeof window !== 'undefined') {
          try {
            window.localStorage.setItem(TABLE_PAGES_STORAGE_KEY, JSON.stringify(next));
          } catch {
            // Ignore
          }
        }
        return next;
      });
    };

    const rtChannel = supabase
      .channel(`nix-table-pages-${venueId}`, {
        config: { broadcast: { self: false } },
      })
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'table_pages',
        },
        (payload) => handlePageUpsert(payload.new as Record<string, unknown> | undefined)
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'table_pages',
        },
        (payload) => handlePageUpsert(payload.new as Record<string, unknown> | undefined)
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'table_pages',
        },
        (payload) => handlePageDelete(payload.old as Record<string, unknown> | undefined)
      )
      .on('broadcast', { event: 'table_page' }, ({ payload }) => {
        if (payload && typeof payload === 'object') {
          handlePageUpsert(payload as Record<string, unknown>);
        }
      })
      .on('broadcast', { event: 'table_page_ack' }, ({ payload }) => {
        const data = payload as
          | { id?: string; acknowledged_at?: string; acknowledged_by?: string }
          | undefined;
        if (!data?.id) return;
        setPages((prev) => {
          const next = prev.map((p) =>
            p.id === data.id
              ? {
                  ...p,
                  status: 'acknowledged' as const,
                  acknowledged_at: data.acknowledged_at || new Date().toISOString(),
                  acknowledged_by: data.acknowledged_by || p.assigned_host,
                }
              : p
          );
          if (typeof window !== 'undefined') {
            try {
              window.localStorage.setItem(TABLE_PAGES_STORAGE_KEY, JSON.stringify(next));
            } catch {
              // Ignore
            }
          }
          return next;
        });
      })
      .subscribe();

    rtChannelRef.current = rtChannel;

    return () => {
      if (rtChannelRef.current === rtChannel) {
        rtChannelRef.current = null;
      }
      void supabase.removeChannel(rtChannel);
    };
  }, [demoMode, enabled, venueId]);

  const sendPage = useCallback(
    async (input: SendTablePageInput): Promise<TablePageRequest> => {
      const info = getBoothPilotInfo(input.tableCode, input.tableName, input.zone);
      const resolved = resolveTablePageKind(input.kind);
      const nowIso = new Date().toISOString();
      const boothName = input.tableName?.trim() || info.code;

      const nextPage: TablePageRequest = {
        id: generatePageUuid(),
        venue_id: venueId,
        booth_id: info.code,
        booth_name: boothName,
        table_code: info.code,
        table_label: info.spaceLabel,
        guest_name: input.guestName || 'VIP Guest',
        request_type: resolved.kind,
        kind: resolved.kind,
        label: resolved.label,
        assigned_host: input.assignedHostOverride?.trim() || info.assignedHost,
        status: 'pending',
        created_at: nowIso,
        acknowledged_at: null,
        acknowledged_by: null,
      };

      setPages((prev) => {
        const merged = mergePages(prev, [nextPage]);
        writeLocalTablePages(merged);
        return merged;
      });

      if (!demoMode) {
        if (rtChannelRef.current) {
          void rtChannelRef.current.send({
            type: 'broadcast',
            event: 'table_page',
            payload: nextPage,
          });
        }
        const supabase = createNixSupabaseClient();
        if (supabase) {
          const { error } = await supabase
            .from('table_pages')
            .insert(toSupabaseTablePageRow(nextPage));
          if (!error) {
            setSyncStatus('live_supabase');
            return nextPage;
          }
          if (isSupabaseMissingTableError(error)) {
            setSyncStatus('table_missing');
          }
        }
      }

      try {
        await fetch('/api/table-pages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(nextPage),
        });
      } catch {
        // Already persisted locally
      }

      return nextPage;
    },
    [demoMode, venueId]
  );

  const acknowledgePage = useCallback(
    async (pageId: string, staffName: string): Promise<void> => {
      const ackAt = new Date().toISOString();
      const shortName = staffName.replace(/\s*\(.*\)\s*$/, '').trim() || 'Server';

      setPages((prev) => {
        const next = prev.map((p) =>
          p.id === pageId
            ? {
                ...p,
                status: 'acknowledged' as const,
                acknowledged_at: ackAt,
                acknowledged_by: shortName,
              }
            : p
        );
        writeLocalTablePages(next);
        return next;
      });

      if (!demoMode) {
        if (rtChannelRef.current) {
          void rtChannelRef.current.send({
            type: 'broadcast',
            event: 'table_page_ack',
            payload: {
              id: pageId,
              acknowledged_at: ackAt,
              acknowledged_by: shortName,
            },
          });
        }
        const supabase = createNixSupabaseClient();
        if (supabase) {
          const { error } = await supabase
            .from('table_pages')
            .update({
              status: 'acknowledged',
              acknowledged_at: ackAt,
            })
            .eq('id', pageId);
          if (!error) {
            setSyncStatus('live_supabase');
            return;
          }
          if (isSupabaseMissingTableError(error)) {
            setSyncStatus('table_missing');
          }
        }
      }

      try {
        await fetch('/api/table-pages', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            venueId,
            id: pageId,
            acknowledgedBy: shortName,
            acknowledgedAt: ackAt,
          }),
        });
      } catch {
        // Already updated locally
      }
    },
    [demoMode, venueId]
  );

  const resetPages = useCallback(async () => {
    setPages([]);
    setApprovedComps([]);
    await clearTablePagesPilotState(venueId);
  }, [venueId]);

  const tablePagerSyncStatus: SupabaseSyncStatus = !isOnline
    ? 'offline'
    : demoMode
      ? 'local_demo'
      : syncStatus;

  return {
    pages,
    approvedComps,
    tablePagerSyncStatus,
    sendPage,
    acknowledgePage,
    resetPages,
    refreshPages: fetchFromServer,
  };
}
