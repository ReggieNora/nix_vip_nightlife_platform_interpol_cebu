'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createNixSupabaseClient, isNixDemoMode } from './client';
import { isSupabaseMissingTableError } from './offlineQueue';

export type VenueShiftStatus = 'OPEN' | 'LAST_CALL' | 'BAR_CLOSED' | 'RECONCILED';
export type NightlyPhase = 'pre_open' | 'staff_assignments' | 'ready' | 'open' | 'reconciliation';

export interface VenueShiftState {
  venue_id: string;
  venue_closing_time: string; // 24h HH:MM local venue time (e.g., '03:00')
  last_call_window_minutes: number; // default 90 minutes before closing
  shift_status: VenueShiftStatus;
  nightly_phase: NightlyPhase;
  last_call_started_at: string | null;
  last_call_ends_at: string | null;
  reconciled_at: string | null;
  reconciled_by: string | null;
  updated_at: string;
}

export interface ClosingWindowEvaluation {
  isWithinWindow: boolean;
  minutesUntilClose: number;
  closingLabel: string;
  unlocksAtLabel: string;
}

export const VENUE_SHIFT_STORAGE_KEY = 'nix_interpol_venue_shift_v1';
export const VENUE_SHIFT_CHANNEL_NAME = 'nix_interpol_venue_shift_sync_v1';
export const VENUE_SHIFT_LOCAL_EVENT = 'nix:venue_shift:updated';

export function getScopedShiftStorageKey(venueId = 'interpol-cebu'): string {
  return venueId === 'interpol-cebu'
    ? VENUE_SHIFT_STORAGE_KEY
    : `${VENUE_SHIFT_STORAGE_KEY}::${venueId}`;
}

const VENUE_SHIFT_SELECT_COLUMNS =
  'venue_id, venue_closing_time, last_call_window_minutes, shift_status, nightly_phase, last_call_started_at, last_call_ends_at, reconciled_at, reconciled_by, updated_at';

export function normalizeNightlyPhase(value: unknown): NightlyPhase {
  const lower = String(value || 'pre_open').trim().toLowerCase();
  if (lower === 'staff_assignments') return 'staff_assignments';
  if (lower === 'ready') return 'ready';
  if (lower === 'open') return 'open';
  if (lower === 'reconciliation' || lower === 'reconcile') return 'reconciliation';
  return 'pre_open';
}

export function createDefaultVenueShiftState(venueId = 'interpol-cebu'): VenueShiftState {
  return {
    venue_id: venueId,
    venue_closing_time: '03:00',
    last_call_window_minutes: 90,
    shift_status: 'OPEN',
    nightly_phase: 'pre_open',
    last_call_started_at: null,
    last_call_ends_at: null,
    reconciled_at: null,
    reconciled_by: null,
    updated_at: new Date(0).toISOString(),
  };
}

export function normalizeVenueShiftStatus(value: unknown): VenueShiftStatus {
  const upper = String(value || 'OPEN').trim().toUpperCase();
  if (upper === 'LAST_CALL') return 'LAST_CALL';
  if (upper === 'BAR_CLOSED') return 'BAR_CLOSED';
  if (upper === 'RECONCILED') return 'RECONCILED';
  return 'OPEN';
}

export function normalizeVenueShiftRow(
  row: Partial<VenueShiftState> | Record<string, unknown> | null | undefined,
  venueId = 'interpol-cebu'
): VenueShiftState {
  const defaults = createDefaultVenueShiftState(venueId);
  if (!row || typeof row !== 'object') return defaults;
  const r = row as Record<string, unknown>;
  const rawWindow = Number(r.last_call_window_minutes ?? defaults.last_call_window_minutes);
  const safeWindow = Number.isFinite(rawWindow) && rawWindow > 0 ? Math.round(rawWindow) : 90;
  const rawClosing = String(r.venue_closing_time || defaults.venue_closing_time).trim();
  const validClosing = /^\d{1,2}:\d{2}$/.test(rawClosing) ? rawClosing : defaults.venue_closing_time;

  return {
    venue_id: String(r.venue_id || venueId),
    venue_closing_time: validClosing,
    last_call_window_minutes: safeWindow,
    shift_status: normalizeVenueShiftStatus(r.shift_status),
    nightly_phase: normalizeNightlyPhase(r.nightly_phase),
    last_call_started_at: r.last_call_started_at ? String(r.last_call_started_at) : null,
    last_call_ends_at: r.last_call_ends_at ? String(r.last_call_ends_at) : null,
    reconciled_at: r.reconciled_at ? String(r.reconciled_at) : null,
    reconciled_by: r.reconciled_by ? String(r.reconciled_by) : null,
    updated_at: String(r.updated_at || defaults.updated_at),
  };
}

function formatMinutesOfDay12h(totalMins: number): string {
  const normalized = ((totalMins % 1440) + 1440) % 1440;
  const hours24 = Math.floor(normalized / 60);
  const mins = normalized % 60;
  const period = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${String(mins).padStart(2, '0')} ${period}`;
}

/**
 * Evaluates whether the current local venue time falls within `windowMinutes` before
 * `closingTimeHHMM` (or within a 120-minute late-closing grace buffer after closing time).
 */
export function evaluateClosingWindow(
  closingTimeHHMM: string,
  windowMinutes: number,
  nowDate: Date = new Date()
): ClosingWindowEvaluation {
  const [hStr, mStr] = (closingTimeHHMM || '03:00').split(':');
  const closeHour = Math.max(0, Math.min(23, Number(hStr) || 3));
  const closeMin = Math.max(0, Math.min(59, Number(mStr) || 0));
  const closeMinutesOfDay = closeHour * 60 + closeMin;
  const nowMinutesOfDay = nowDate.getHours() * 60 + nowDate.getMinutes();

  // Signed minutes from now until closing time (wrap into [-180, +1260] so past-closing up to 3h stays negative)
  let deltaMins = closeMinutesOfDay - nowMinutesOfDay;
  if (deltaMins < -180) {
    deltaMins += 1440;
  } else if (deltaMins > 1260) {
    deltaMins -= 1440;
  }

  const safeWindow = Math.max(15, Math.min(360, windowMinutes || 90));
  const isWithinWindow = deltaMins <= safeWindow && deltaMins >= -120;

  return {
    isWithinWindow,
    minutesUntilClose: Math.max(0, deltaMins),
    closingLabel: formatMinutesOfDay12h(closeMinutesOfDay),
    unlocksAtLabel: formatMinutesOfDay12h(closeMinutesOfDay - safeWindow),
  };
}

export function formatLastCallCountdown(remainingMs: number): string {
  const safeSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(safeSec / 60);
  const secs = safeSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function readLocalVenueShift(venueId: string): VenueShiftState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(getScopedShiftStorageKey(venueId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (parsed && parsed.venue_id === venueId) {
      return normalizeVenueShiftRow(parsed, venueId);
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

function writeLocalVenueShift(state: VenueShiftState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getScopedShiftStorageKey(state.venue_id), JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
  try {
    window.dispatchEvent(new CustomEvent(VENUE_SHIFT_LOCAL_EVENT, { detail: state }));
  } catch {
    // Ignore
  }
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const ch = new BroadcastChannel(VENUE_SHIFT_CHANNEL_NAME);
      ch.postMessage({ type: 'shift_updated', shift: state });
      ch.close();
    } catch {
      // Ignore
    }
  }
}

const PHASE_ORDER: Record<NightlyPhase, number> = {
  pre_open: 0,
  staff_assignments: 1,
  ready: 2,
  open: 3,
  reconciliation: 4,
};

function pickNewerShift(prev: VenueShiftState, incoming: VenueShiftState): VenueShiftState {
  const prevMs = new Date(prev.updated_at).getTime();
  const incMs = new Date(incoming.updated_at).getTime();
  if (Number.isFinite(incMs) && Number.isFinite(prevMs) && incMs < prevMs) {
    return prev;
  }
  // Never regress a local 'ready' phase back to 'staff_assignments' from a stale DB response
  if (
    prev.nightly_phase === 'ready' &&
    incoming.nightly_phase === 'staff_assignments' &&
    Number.isFinite(prevMs) &&
    Date.now() - prevMs < 12 * 60 * 60 * 1000
  ) {
    return prev;
  }
  // Never regress 'open' or 'reconciliation' back to 'staff_assignments' if timestamps are equal
  if (
    incMs === prevMs &&
    PHASE_ORDER[prev.nightly_phase] > PHASE_ORDER[incoming.nightly_phase]
  ) {
    return prev;
  }
  return incoming;
}

export interface UseVenueShiftOptions {
  venueId?: string;
  pollIntervalMs?: number;
  enabled?: boolean;
}

export function useVenueShift(options: UseVenueShiftOptions = {}) {
  const venueId = options.venueId || 'interpol-cebu';
  const pollIntervalMs = options.pollIntervalMs ?? 3000;
  const enabled = options.enabled ?? true;
  const demoMode = isNixDemoMode();

  const [shift, setShift] = useState<VenueShiftState>(
    () => readLocalVenueShift(venueId) ?? createDefaultVenueShiftState(venueId)
  );
  const [shiftHydrated, setShiftHydrated] = useState<boolean>(() =>
    Boolean(readLocalVenueShift(venueId))
  );
  const prevVenueIdRef = useRef(venueId);

  useEffect(() => {
    if (prevVenueIdRef.current !== venueId) {
      prevVenueIdRef.current = venueId;
      const local = readLocalVenueShift(venueId);
      setShift(local ?? createDefaultVenueShiftState(venueId));
      setShiftHydrated(Boolean(local));
    }
  }, [venueId]);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const supabaseBackoffUntilRef = useRef(0);
  const rtChannelRef = useRef<
    ReturnType<NonNullable<ReturnType<typeof createNixSupabaseClient>>['channel']> | null
  >(null);
  const autoClosedEndsAtRef = useRef<string | null>(null);

  const applyIncomingShift = useCallback(
    (incoming: VenueShiftState, writeLocal = true) => {
      setShift((prev) => {
        const next = pickNewerShift(prev, incoming);
        if (writeLocal && typeof window !== 'undefined') {
          try {
            window.localStorage.setItem(getScopedShiftStorageKey(next.venue_id), JSON.stringify(next));
          } catch {
            // Ignore
          }
        }
        return next;
      });
    },
    []
  );

  const fetchFromFallbackApi = useCallback(async () => {
    try {
      const res = await fetch(`/api/venue-shift?venueId=${encodeURIComponent(venueId)}`, {
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = (await res.json()) as { ok?: boolean; shift?: VenueShiftState };
      if (data.shift) {
        applyIncomingShift(normalizeVenueShiftRow(data.shift, venueId));
      }
    } catch {
      // Offline / local fallback
    }
  }, [applyIncomingShift, venueId]);

  const fetchFromServer = useCallback(async () => {
    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;

      if (demoMode) {
        await fetchFromFallbackApi();
        return;
      }

      const supabase = createNixSupabaseClient();
      if (!supabase || Date.now() < supabaseBackoffUntilRef.current) {
        await fetchFromFallbackApi();
        return;
      }

      const { data, error } = await supabase
        .from('venue_shifts')
        .select(VENUE_SHIFT_SELECT_COLUMNS)
        .eq('venue_id', venueId)
        .maybeSingle();

      if (!error && data) {
        supabaseBackoffUntilRef.current = 0;
        applyIncomingShift(normalizeVenueShiftRow(data as Record<string, unknown>, venueId));
        return;
      }

      if (error && isSupabaseMissingTableError(error)) {
        supabaseBackoffUntilRef.current = Date.now() + 60_000;
        await fetchFromFallbackApi();
      } else if (error) {
        supabaseBackoffUntilRef.current = Date.now() + 30_000;
        await fetchFromFallbackApi();
      }
    } finally {
      setShiftHydrated(true);
    }
  }, [applyIncomingShift, demoMode, fetchFromFallbackApi, venueId]);

  const persistShift = useCallback(
    async (next: VenueShiftState): Promise<VenueShiftState> => {
      setShift(next);
      writeLocalVenueShift(next);

      if (!demoMode) {
        if (rtChannelRef.current) {
          void rtChannelRef.current.send({
            type: 'broadcast',
            event: 'shift_updated',
            payload: next,
          });
        }
        const supabase = createNixSupabaseClient();
        if (supabase && Date.now() >= supabaseBackoffUntilRef.current) {
          const { error } = await supabase
            .from('venue_shifts')
            .upsert(next, { onConflict: 'venue_id' });
          if (error) {
            console.error(
              '[nix/venueShift] Supabase upsert failed:',
              error.code,
              error.message,
              { venue_id: next.venue_id, nightly_phase: next.nightly_phase }
            );
            if (isSupabaseMissingTableError(error)) {
              supabaseBackoffUntilRef.current = Date.now() + 60_000;
            }
          }
        }
      }

      try {
        await fetch('/api/venue-shift', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(next),
        });
      } catch {
        // Already persisted locally
      }

      return next;
    },
    [demoMode]
  );

  // 1. Local hydration, cross-tab listeners & polling fallback
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') {
      setShiftHydrated(true);
      return;
    }

    const cached = readLocalVenueShift(venueId);
    if (cached) {
      setShift(cached);
    }
    void fetchFromServer();

    const handleStorage = (event: StorageEvent) => {
      if (event.key === getScopedShiftStorageKey(venueId)) {
        const next = readLocalVenueShift(venueId);
        if (next) applyIncomingShift(next, false);
      }
    };

    const handleLocalEvent = (event: Event) => {
      const detail = (event as CustomEvent<VenueShiftState>).detail;
      if (detail && detail.venue_id === venueId) {
        applyIncomingShift(normalizeVenueShiftRow(detail, venueId), false);
      }
    };

    window.addEventListener('storage', handleStorage);
    window.addEventListener(VENUE_SHIFT_LOCAL_EVENT, handleLocalEvent);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(VENUE_SHIFT_CHANNEL_NAME);
        channel.onmessage = (event) => {
          if (event.data?.type === 'shift_updated' && event.data.shift) {
            applyIncomingShift(normalizeVenueShiftRow(event.data.shift, venueId), false);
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
      window.removeEventListener(VENUE_SHIFT_LOCAL_EVENT, handleLocalEvent);
      channel?.close();
      window.clearInterval(pollId);
    };
  }, [applyIncomingShift, enabled, fetchFromServer, pollIntervalMs, venueId]);

  // 2. Supabase Realtime (`postgres_changes` + Broadcast) subscription
  useEffect(() => {
    if (!enabled || demoMode) return;
    const supabase = createNixSupabaseClient();
    if (!supabase) return;

    const rtChannel = supabase
      .channel(`nix-venue-shift-${venueId}`, {
        config: { broadcast: { self: false } },
      })
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'venue_shifts',
          filter: `venue_id=eq.${venueId}`,
        },
        (payload) => {
          const row = payload.new as Record<string, unknown> | undefined;
          if (row && row.venue_id) {
            applyIncomingShift(normalizeVenueShiftRow(row, venueId));
          }
        }
      )
      .on('broadcast', { event: 'shift_updated' }, ({ payload }) => {
        if (payload && typeof payload === 'object') {
          applyIncomingShift(normalizeVenueShiftRow(payload as Record<string, unknown>, venueId));
        }
      })
      .subscribe();

    rtChannelRef.current = rtChannel;

    return () => {
      if (rtChannelRef.current === rtChannel) {
        rtChannelRef.current = null;
      }
      void supabase.removeChannel(rtChannel);
    };
  }, [applyIncomingShift, demoMode, enabled, venueId]);

  // 3. Live countdown ticker (1s during LAST_CALL, 15s otherwise)
  useEffect(() => {
    if (!enabled) return;
    setNowMs(Date.now());
    const intervalMs = shift.shift_status === 'LAST_CALL' ? 1000 : 15000;
    const id = window.setInterval(() => setNowMs(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [enabled, shift.shift_status]);

  const lastCallRemainingMs = useMemo(() => {
    if (shift.shift_status !== 'LAST_CALL' || !shift.last_call_ends_at) return 0;
    return Math.max(0, new Date(shift.last_call_ends_at).getTime() - nowMs);
  }, [nowMs, shift.last_call_ends_at, shift.shift_status]);

  const lastCallCountdownLabel = useMemo(
    () => formatLastCallCountdown(lastCallRemainingMs),
    [lastCallRemainingMs]
  );

  const closingWindow = useMemo(
    () =>
      evaluateClosingWindow(
        shift.venue_closing_time,
        shift.last_call_window_minutes,
        new Date(nowMs)
      ),
    [nowMs, shift.last_call_window_minutes, shift.venue_closing_time]
  );

  // 4. Auto-transition LAST_CALL -> BAR_CLOSED when countdown reaches 00:00
  useEffect(() => {
    if (shift.shift_status !== 'LAST_CALL' || !shift.last_call_ends_at) return;
    if (lastCallRemainingMs > 0) return;
    if (autoClosedEndsAtRef.current === shift.last_call_ends_at) return;

    autoClosedEndsAtRef.current = shift.last_call_ends_at;
    const next: VenueShiftState = {
      ...shift,
      shift_status: 'BAR_CLOSED',
      updated_at: new Date().toISOString(),
    };
    void persistShift(next);
  }, [lastCallRemainingMs, persistShift, shift]);

  const activateLastCall = useCallback(
    async (durationMinutes: 15 | 30): Promise<VenueShiftState> => {
      const startedMs = Date.now();
      const startedIso = new Date(startedMs).toISOString();
      const endsIso = new Date(startedMs + durationMinutes * 60 * 1000).toISOString();
      autoClosedEndsAtRef.current = null;
      return persistShift({
        ...shift,
        shift_status: 'LAST_CALL',
        last_call_started_at: startedIso,
        last_call_ends_at: endsIso,
        reconciled_at: null,
        reconciled_by: null,
        updated_at: startedIso,
      });
    },
    [persistShift, shift]
  );

  const closeBarNow = useCallback(async (): Promise<VenueShiftState> => {
    const nowIso = new Date().toISOString();
    return persistShift({
      ...shift,
      shift_status: 'BAR_CLOSED',
      last_call_ends_at: shift.last_call_ends_at || nowIso,
      updated_at: nowIso,
    });
  }, [persistShift, shift]);

  const markShiftReconciled = useCallback(
    async (reconciledBy: string): Promise<VenueShiftState> => {
      const nowIso = new Date().toISOString();
      return persistShift({
        ...shift,
        shift_status: 'RECONCILED',
        reconciled_at: nowIso,
        reconciled_by: reconciledBy,
        updated_at: nowIso,
      });
    },
    [persistShift, shift]
  );

  const reopenShift = useCallback(async (): Promise<VenueShiftState> => {
    const nowIso = new Date().toISOString();
    autoClosedEndsAtRef.current = null;
    return persistShift({
      ...shift,
      shift_status: 'OPEN',
      last_call_started_at: null,
      last_call_ends_at: null,
      reconciled_at: null,
      reconciled_by: null,
      updated_at: nowIso,
    });
  }, [persistShift, shift]);

  const updateSchedule = useCallback(
    async (venueClosingTime: string, windowMinutes: number): Promise<VenueShiftState> => {
      const nowIso = new Date().toISOString();
      return persistShift({
        ...shift,
        venue_closing_time: venueClosingTime,
        last_call_window_minutes: windowMinutes,
        updated_at: nowIso,
      });
    },
    [persistShift, shift]
  );

  const setNightlyPhase = useCallback(
    async (nightlyPhase: NightlyPhase): Promise<VenueShiftState> => {
      const nowIso = new Date().toISOString();
      return persistShift({
        ...shift,
        nightly_phase: nightlyPhase,
        shift_status:
          nightlyPhase === 'reconciliation'
            ? shift.shift_status === 'OPEN'
              ? 'BAR_CLOSED'
              : shift.shift_status
            : nightlyPhase === 'open'
              ? 'OPEN'
              : shift.shift_status,
        updated_at: nowIso,
      });
    },
    [persistShift, shift]
  );

  return {
    shift,
    shiftHydrated,
    closingWindow,
    lastCallRemainingMs,
    lastCallCountdownLabel,
    activateLastCall,
    closeBarNow,
    markShiftReconciled,
    reopenShift,
    updateSchedule,
    setNightlyPhase,
    refreshShift: fetchFromServer,
  };
}
