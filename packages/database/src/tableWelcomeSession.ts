'use client';

import { useCallback, useEffect, useState } from 'react';
import { createNixSupabaseClient } from './client';
import { normalizeBoothCode } from './tablePager';

export interface TableWelcomeSnapshot {
  tableCode: string;
  passCode?: string | null;
  serverName?: string | null;
  checkedInAt?: string | null;
  serverScannedAt?: string | null;
  firstOrderAt?: string | null;
  welcomeAcknowledged: boolean;
  updatedAt: string;
}

const WELCOME_STORAGE_KEY = 'nix_interpol_table_welcome_v1';
const WELCOME_CHANNEL_NAME = 'nix_interpol_table_welcome_sync_v1';
const WELCOME_LOCAL_EVENT = 'nix:table_welcome:updated';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const venueUuidCache: Record<string, string> = {};

async function resolveBookingVenueUuid(
  supabase: ReturnType<typeof createNixSupabaseClient>,
  venueIdOrSlug: string
): Promise<string | null> {
  const clean = venueIdOrSlug.trim();
  if (!clean) return null;
  if (UUID_REGEX.test(clean)) return clean;
  if (venueUuidCache[clean]) return venueUuidCache[clean];
  if (!supabase) return null;
  try {
    const { data } = await supabase
      .from('venues')
      .select('id')
      .eq('slug', clean)
      .maybeSingle();
    if (data?.id && UUID_REGEX.test(String(data.id))) {
      const uuid = String(data.id);
      venueUuidCache[clean] = uuid;
      return uuid;
    }
  } catch {
    // Ignore lookup error
  }
  return null;
}

function readLocalWelcomeMap(): Record<string, TableWelcomeSnapshot> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(WELCOME_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, TableWelcomeSnapshot>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function writeLocalWelcomeSnapshot(snapshot: TableWelcomeSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    const map = readLocalWelcomeMap();
    const normTable = normalizeBoothCode(snapshot.tableCode);
    map[normTable] = snapshot;
    if (snapshot.passCode) {
      map[snapshot.passCode.toUpperCase()] = snapshot;
    }
    window.localStorage.setItem(WELCOME_STORAGE_KEY, JSON.stringify(map));
    window.dispatchEvent(new CustomEvent(WELCOME_LOCAL_EVENT, { detail: snapshot }));
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(WELCOME_CHANNEL_NAME);
      bc.postMessage(snapshot);
      bc.close();
    }
  } catch {
    // Ignore storage errors
  }
}

export async function recordTableGreetingScan(params: {
  venueId?: string;
  tableCode: string;
  passCode?: string | null;
  serverName: string;
}): Promise<{ ok: boolean; snapshot: TableWelcomeSnapshot }> {
  const venueId = (params.venueId || 'interpol-cebu').trim();
  const normTable = normalizeBoothCode(params.tableCode);
  const cleanPass = params.passCode ? params.passCode.trim().toUpperCase() : null;
  const cleanServer = params.serverName.trim() || 'Marco';
  const nowIso = new Date().toISOString();

  const snapshot: TableWelcomeSnapshot = {
    tableCode: normTable,
    passCode: cleanPass,
    serverName: cleanServer,
    serverScannedAt: nowIso,
    welcomeAcknowledged: true,
    updatedAt: nowIso,
  };

  writeLocalWelcomeSnapshot(snapshot);

  const supabase = createNixSupabaseClient();
  if (supabase) {
    try {
      const resolvedUuid = await resolveBookingVenueUuid(supabase, venueId);
      if (resolvedUuid) {
        const updatePayload: Record<string, unknown> = {
          server_name: cleanServer,
          server_scanned_at: nowIso,
          welcome_acknowledged: true,
        };

        if (cleanPass) {
          await supabase
            .from('bookings')
            .update(updatePayload)
            .eq('venue_id', resolvedUuid)
            .eq('pass_code', cleanPass);
        } else {
          await supabase
            .from('bookings')
            .update(updatePayload)
            .eq('venue_id', resolvedUuid)
            .ilike('table_code', normTable);
        }
      }
    } catch {
      // Fallback already persisted locally & API route below handles server-side write
    }
  }

  try {
    await fetch('/api/table-session/greet', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        venueId,
        tableCode: normTable,
        passCode: cleanPass,
        serverName: cleanServer,
      }),
    });
  } catch {
    // Ignore network failures when offline
  }

  return { ok: true, snapshot };
}

export async function recordTableFirstOrderAck(params: {
  venueId?: string;
  tableCode: string;
  passCode?: string | null;
}): Promise<void> {
  const venueId = (params.venueId || 'interpol-cebu').trim();
  const normTable = normalizeBoothCode(params.tableCode);
  const cleanPass = params.passCode ? params.passCode.trim().toUpperCase() : null;
  const nowIso = new Date().toISOString();

  const existing = readLocalWelcomeMap()[normTable];
  writeLocalWelcomeSnapshot({
    tableCode: normTable,
    passCode: cleanPass ?? existing?.passCode ?? null,
    serverName: existing?.serverName ?? null,
    serverScannedAt: existing?.serverScannedAt ?? null,
    firstOrderAt: existing?.firstOrderAt || nowIso,
    welcomeAcknowledged: true,
    updatedAt: nowIso,
  });

  const supabase = createNixSupabaseClient();
  if (supabase) {
    try {
      const resolvedUuid = await resolveBookingVenueUuid(supabase, venueId);
      if (resolvedUuid) {
        const payload = {
          first_order_at: nowIso,
          welcome_acknowledged: true,
        };
        if (cleanPass) {
          await supabase
            .from('bookings')
            .update(payload)
            .eq('venue_id', resolvedUuid)
            .eq('pass_code', cleanPass);
        } else {
          await supabase
            .from('bookings')
            .update(payload)
            .eq('venue_id', resolvedUuid)
            .ilike('table_code', normTable);
        }
      }
    } catch {
      // Optional columns not yet migrated — local + ticket count check still transitions orb cleanly
    }
  }
}

export function useTableWelcomeSync(params: {
  venueId?: string;
  tableCode?: string | null;
  passCode?: string | null;
  enabled?: boolean;
}) {
  const venueId = (params.venueId || '').trim();
  const normTable = params.tableCode ? normalizeBoothCode(params.tableCode) : '';
  const cleanPass = params.passCode ? params.passCode.trim().toUpperCase() : '';
  const enabled =
    params.enabled !== false &&
    Boolean(venueId && venueId !== 'null' && venueId !== 'undefined') &&
    Boolean(normTable || cleanPass);

  const [snapshot, setSnapshot] = useState<TableWelcomeSnapshot | null>(null);

  const refreshLocal = useCallback(() => {
    if (!normTable && !cleanPass) return;
    const map = readLocalWelcomeMap();
    const match = (cleanPass && map[cleanPass]) || (normTable && map[normTable]) || null;
    if (match) {
      setSnapshot(match);
    }
  }, [cleanPass, normTable]);

  useEffect(() => {
    if (!enabled) {
      setSnapshot(null);
      return;
    }

    refreshLocal();

    const handleStorage = (e: StorageEvent) => {
      if (e.key === WELCOME_STORAGE_KEY) refreshLocal();
    };
    const handleCustom = () => refreshLocal();

    window.addEventListener('storage', handleStorage);
    window.addEventListener(WELCOME_LOCAL_EVENT, handleCustom);

    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel(WELCOME_CHANNEL_NAME);
      bc.onmessage = () => refreshLocal();
    }

    const supabase = createNixSupabaseClient();
    let cancelled = false;
    let remoteDisabled = false;
    let useMinimalColumns = false;
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    let resolvedUuid = uuidRegex.test(venueId) ? venueId : '';

    const fetchRemote = async () => {
      if (!supabase || cancelled || remoteDisabled || !venueId) return;
      try {
        if (!resolvedUuid) {
          const { data: venueRow } = await supabase
            .from('venues')
            .select('id')
            .eq('slug', venueId)
            .maybeSingle();
          if (venueRow?.id && uuidRegex.test(String(venueRow.id))) {
            resolvedUuid = String(venueRow.id);
          } else {
            remoteDisabled = true;
            return;
          }
        }

        const selectCols = useMinimalColumns
          ? 'pass_code, table_code, server_name, checked_in_at'
          : 'pass_code, table_code, server_name, checked_in_at, server_scanned_at, first_order_at, welcome_acknowledged';

        let query = supabase
          .from('bookings')
          .select(selectCols)
          .eq('venue_id', resolvedUuid);

        if (cleanPass) {
          query = query.eq('pass_code', cleanPass);
        } else if (normTable) {
          query = query.ilike('table_code', normTable).order('created_at', { ascending: false });
        }

        const { data, error } = await query.limit(1).maybeSingle();
        if (error) {
          const errCode = String(error.code || '');
          if (!useMinimalColumns && (errCode === '42703' || errCode === 'PGRST204')) {
            useMinimalColumns = true;
            return;
          }
          // Stop polling on 400 / invalid UUID (22P02) / missing table (42P01, PGRST205) so we never loop 400s
          remoteDisabled = true;
          return;
        }
        if (data && !cancelled) {
          const row = data as unknown as Record<string, unknown>;
          const ack =
            Boolean(row.welcome_acknowledged) ||
            Boolean(row.server_scanned_at) ||
            Boolean(row.first_order_at);
          setSnapshot((prev) => ({
            tableCode: normTable || String(row.table_code || ''),
            passCode: String(row.pass_code || cleanPass || ''),
            serverName: row.server_name ? String(row.server_name) : prev?.serverName ?? null,
            checkedInAt: row.checked_in_at ? String(row.checked_in_at) : prev?.checkedInAt ?? null,
            serverScannedAt: row.server_scanned_at
              ? String(row.server_scanned_at)
              : prev?.serverScannedAt ?? null,
            firstOrderAt: row.first_order_at
              ? String(row.first_order_at)
              : prev?.firstOrderAt ?? null,
            welcomeAcknowledged: Boolean(ack || prev?.welcomeAcknowledged),
            updatedAt: new Date().toISOString(),
          }));
        }
      } catch {
        remoteDisabled = true;
      }
    };

    void fetchRemote();
    const pollTimer = window.setInterval(() => {
      void fetchRemote();
    }, 3000);

    const channelName = `nix_table_welcome_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const channel = supabase
      ? supabase
          .channel(channelName)
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'bookings',
            },
            (payload) => {
              const row = payload.new as Record<string, unknown> | undefined;
              if (!row) return;
              const rowPass = String(row.pass_code || '').toUpperCase();
              const rowTable = row.table_code ? normalizeBoothCode(String(row.table_code)) : '';
              if (
                (cleanPass && rowPass === cleanPass) ||
                (!cleanPass && normTable && rowTable === normTable)
              ) {
                void fetchRemote();
              }
            }
          )
          .subscribe()
      : null;

    return () => {
      cancelled = true;
      window.clearInterval(pollTimer);
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener(WELCOME_LOCAL_EVENT, handleCustom);
      if (bc) bc.close();
      if (supabase && channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [cleanPass, enabled, normTable, refreshLocal, venueId]);

  return snapshot;
}
