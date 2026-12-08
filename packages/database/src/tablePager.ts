'use client';

import { useCallback, useEffect, useState } from 'react';
import type { BoothZone } from './types';

export type TablePageKind = 'need_server' | 'ice_mixers' | 'order_bottle' | 'bill_out';
export type TablePageStatus = 'pending' | 'acknowledged';

export interface TablePageRequest {
  id: string;
  venue_id: string;
  table_code: string;
  table_label: string;
  guest_name: string;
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

export interface BoothPilotInfo {
  code: string;
  zoneLabel: string;
  spaceLabel: string;
  assignedHost: string;
  assignedHostFull: string;
}

export const TABLE_PAGE_COOLDOWN_SECONDS = 60;

export const TABLE_PAGE_OPTIONS: readonly {
  kind: TablePageKind;
  label: string;
  shortHint: string;
}[] = [
  { kind: 'need_server', label: 'Need Server', shortHint: 'Table Service' },
  { kind: 'ice_mixers', label: 'Ice & Mixers', shortHint: 'Refill Bucket' },
  { kind: 'order_bottle', label: 'Order Bottle', shortHint: 'Menu / Round' },
  { kind: 'bill_out', label: 'Bill Out', shortHint: 'Settle Check' },
] as const;

export const TABLE_PAGES_STORAGE_KEY = 'nix_interpol_table_pages_v1';
export const TABLE_PAGES_COMPS_STORAGE_KEY = 'nix_interpol_pilot_approved_comps_v1';
export const TABLE_PAGES_CHANNEL_NAME = 'nix_interpol_table_pages_sync_v1';
export const TABLE_PAGES_LOCAL_EVENT = 'nix:table_pages:updated';

export function getBoothPilotInfo(
  tableCode: string,
  tableName?: string,
  zone?: BoothZone
): BoothPilotInfo {
  const code = (tableCode || 'V4').trim().toUpperCase();
  const inferredZone: BoothZone =
    zone ??
    (code.startsWith('DJ')
      ? 'dj'
      : code.startsWith('H') || code.startsWith('B')
        ? 'hightop'
        : 'vip');

  const zoneLabel =
    inferredZone === 'dj'
      ? 'DJ Booth'
      : inferredZone === 'hightop'
        ? 'High-Top'
        : 'VIP Couch';

  const spaceLabel =
    inferredZone === 'dj'
      ? `${code} • ${zoneLabel}`
      : `Booth ${code} • ${zoneLabel}`;

  // Route flagship DJ skyboxes and VIP Couches V1–V4 to Marco (VIP Lead), V5–V6 & High-Tops to Ken (Floor)
  const isKenSection =
    code === 'V5' || code === 'V6' || code.startsWith('H') || code.startsWith('B');
  const assignedHost = isKenSection ? 'Ken' : 'Marco';
  const assignedHostFull = isKenSection ? 'Ken (Floor)' : 'Marco (VIP Lead)';

  void tableName;
  return {
    code,
    zoneLabel,
    spaceLabel,
    assignedHost,
    assignedHostFull,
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
    byId.set(p.id, {
      ...existing,
      ...p,
    });
  }
  return sortPagesNewestFirst(Array.from(byId.values()));
}

export function readLocalTablePages(): TablePageRequest[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(TABLE_PAGES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? sortPagesNewestFirst(parsed as TablePageRequest[]) : [];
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

  const [pages, setPages] = useState<TablePageRequest[]>([]);
  const [approvedComps, setApprovedComps] = useState<SharedApprovedComp[]>([]);

  const fetchFromServer = useCallback(async () => {
    try {
      const res = await fetch(`/api/table-pages?venueId=${encodeURIComponent(venueId)}`, {
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        ok?: boolean;
        clearedAt?: number;
        pages?: TablePageRequest[];
        approvedComps?: SharedApprovedComp[];
      };

      if (Array.isArray(data.pages)) {
        setPages((prev) => {
          // If server was explicitly reset to empty, trust empty list when server reports 0
          const next = data.pages!.length === 0 ? [] : mergePages(prev, data.pages!);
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

      if (Array.isArray(data.approvedComps)) {
        setApprovedComps(data.approvedComps);
        writeLocalApprovedComps(data.approvedComps);
      }
    } catch {
      // Silently rely on local state when offline
    }
  }, [venueId]);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    setPages(readLocalTablePages());
    setApprovedComps(readLocalApprovedComps());
    void fetchFromServer();

    const handleStorage = (event: StorageEvent) => {
      if (event.key === TABLE_PAGES_STORAGE_KEY) {
        setPages(readLocalTablePages());
      } else if (event.key === TABLE_PAGES_COMPS_STORAGE_KEY) {
        setApprovedComps(readLocalApprovedComps());
      }
    };

    const handleLocalEvent = (event: Event) => {
      const detail = (event as CustomEvent<TablePageRequest[]>).detail;
      if (Array.isArray(detail)) {
        setPages(detail);
      }
    };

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
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener(TABLE_PAGES_LOCAL_EVENT, handleLocalEvent);
      channel?.close();
      window.clearInterval(pollId);
    };
  }, [enabled, fetchFromServer, pollIntervalMs]);

  const sendPage = useCallback(
    async (input: SendTablePageInput): Promise<TablePageRequest> => {
      const info = getBoothPilotInfo(input.tableCode, input.tableName, input.zone);
      const option =
        TABLE_PAGE_OPTIONS.find((o) => o.kind === input.kind) ?? TABLE_PAGE_OPTIONS[0];
      const nowIso = new Date().toISOString();

      const nextPage: TablePageRequest = {
        id: `page-${info.code.toLowerCase()}-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
        venue_id: venueId,
        table_code: info.code,
        table_label: info.spaceLabel,
        guest_name: input.guestName || 'VIP Guest',
        kind: option.kind,
        label: option.label,
        assigned_host: info.assignedHost,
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
    [venueId]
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
    [venueId]
  );

  const resetPages = useCallback(async () => {
    setPages([]);
    setApprovedComps([]);
    await clearTablePagesPilotState(venueId);
  }, [venueId]);

  return {
    pages,
    approvedComps,
    sendPage,
    acknowledgePage,
    resetPages,
    refreshPages: fetchFromServer,
  };
}
