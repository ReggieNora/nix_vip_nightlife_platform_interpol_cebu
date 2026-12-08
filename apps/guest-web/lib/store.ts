'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { clearTablePagesPilotState, resetDemoPatronsAndTickets } from '@nix/database';
import { getVenueId, isDemoMode } from './env';
import {
  createSeedTablesByNight,
  EVENT_NIGHTS,
  resolvePromoterHandle,
  SEED_PROMOTERS,
} from './mock-data';
import { getSupabaseBrowserClient } from './supabase';
import type {
  BoothStatus,
  ConfirmedBooking,
  FloorplanTable,
  PromoterRecord,
  SplitShare,
} from './types';

const STORAGE_KEY = 'nix_interpol_cebu_store_v1';

interface PersistedDemoState {
  tablesByNight: Record<string, FloorplanTable[]>;
  bookings: ConfirmedBooking[];
  lastBookingPassCode: string | null;
  promoters: PromoterRecord[];
}

function loadDemoState(venueId: string): PersistedDemoState {
  const fallback: PersistedDemoState = {
    tablesByNight: createSeedTablesByNight(venueId),
    bookings: [],
    lastBookingPassCode: null,
    promoters: SEED_PROMOTERS.map((p) => ({ ...p })),
  };

  if (typeof window === 'undefined') return fallback;

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedDemoState>;
    if (!parsed.tablesByNight || !parsed.tablesByNight['sat-5']) return fallback;
    return {
      tablesByNight: parsed.tablesByNight,
      bookings: Array.isArray(parsed.bookings) ? parsed.bookings : [],
      lastBookingPassCode: parsed.lastBookingPassCode ?? null,
      promoters:
        Array.isArray(parsed.promoters) && parsed.promoters.length > 0
          ? parsed.promoters
          : fallback.promoters,
    };
  } catch {
    return fallback;
  }
}

function saveDemoState(state: PersistedDemoState) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors in restricted browsing modes
  }
}

function mapSupabaseTableRow(row: Record<string, unknown>): FloorplanTable {
  return {
    id: String(row.code),
    dbId: String(row.id),
    venueId: String(row.venue_id),
    eventNightSlug: String(row.event_night_slug),
    name: String(row.name),
    zone: row.zone as FloorplanTable['zone'],
    capacity: Number(row.capacity),
    minSpend: Number(row.min_spend_php),
    deposit: Number(row.deposit_php),
    vibe: String(row.vibe),
    status: row.status as BoothStatus,
    heldUntil: row.held_until ? String(row.held_until) : null,
    holdToken: row.hold_token ? String(row.hold_token) : null,
    guest: row.guest_name ? String(row.guest_name) : null,
    promoter: row.promoter_ref ? String(row.promoter_ref) : null,
    x: Number(row.svg_x),
    y: Number(row.svg_y),
    w: Number(row.svg_w),
    h: Number(row.svg_h),
  };
}

export function useNixStore(selectedDate: string) {
  const venueId = getVenueId();
  const demoMode = isDemoMode();

  const [tablesByNight, setTablesByNight] = useState<Record<string, FloorplanTable[]>>(() =>
    createSeedTablesByNight(venueId)
  );
  const [bookings, setBookings] = useState<ConfirmedBooking[]>([]);
  const [lastBookingPassCode, setLastBookingPassCode] = useState<string | null>(null);
  const [promoters, setPromoters] = useState<PromoterRecord[]>(() =>
    SEED_PROMOTERS.map((p) => ({ ...p }))
  );
  const [liveTablesAvailable, setLiveTablesAvailable] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  // Hydrate local demo store or safely probe optional live Supabase floorplan/promoter tables
  useEffect(() => {
    const hydrateLocalFallback = () => {
      const stored = loadDemoState(venueId);
      setTablesByNight(stored.tablesByNight);
      setBookings(stored.bookings);
      setLastBookingPassCode(stored.lastBookingPassCode);
      setPromoters(stored.promoters);
      setLiveTablesAvailable(false);
      setHydrated(true);
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY) return;
      const next = loadDemoState(venueId);
      setTablesByNight(next.tablesByNight);
      setBookings(next.bookings);
      setLastBookingPassCode(next.lastBookingPassCode);
      setPromoters(next.promoters);
    };

    if (demoMode) {
      hydrateLocalFallback();
      window.addEventListener('storage', handleStorage);
      return () => window.removeEventListener('storage', handleStorage);
    }

    let cancelled = false;
    let activeChannel: ReturnType<NonNullable<ReturnType<typeof getSupabaseBrowserClient>>['channel']> | null =
      null;
    let activeSupabase: ReturnType<typeof getSupabaseBrowserClient> = null;
    let storageListenerAttached = false;

    const loadLive = async () => {
      interface VenueStateResponse {
        ok?: boolean;
        live?: boolean;
        tables?: Record<string, unknown>[] | null;
        promoters?: Record<string, unknown>[] | null;
      }

      let liveData: VenueStateResponse | null = null;

      try {
        const res = await fetch(`/api/venue/state?venueId=${encodeURIComponent(venueId)}`, {
          cache: 'no-store',
        });
        if (res.ok) {
          liveData = (await res.json()) as VenueStateResponse;
        }
      } catch {
        // Network error — fall back silently to local demo state
      }

      if (cancelled) return;

      if (!liveData?.live) {
        hydrateLocalFallback();
        window.addEventListener('storage', handleStorage);
        storageListenerAttached = true;
        return;
      }

      if (Array.isArray(liveData.tables) && liveData.tables.length > 0) {
        const grouped: Record<string, FloorplanTable[]> = {};
        for (const night of EVENT_NIGHTS) {
          grouped[night.id] = [];
        }
        for (const row of liveData.tables) {
          const mapped = mapSupabaseTableRow(row);
          if (!grouped[mapped.eventNightSlug]) grouped[mapped.eventNightSlug] = [];
          grouped[mapped.eventNightSlug].push(mapped);
        }
        setTablesByNight(grouped);
      }

      if (Array.isArray(liveData.promoters) && liveData.promoters.length > 0) {
        setPromoters(
          liveData.promoters.map((row) => ({
            id: String(row.id),
            refCode: String(row.ref_code),
            name: String(row.full_name),
            handle: String(row.handle),
            commissionRate: Number(row.commission_rate ?? 0.1),
            tables: Number(row.tables_booked ?? 0),
            volume: Number(row.total_volume_php ?? 0),
          }))
        );
      }

      // Restore user's last confirmed pass from localStorage if present
      const localBackup = loadDemoState(venueId);
      if (localBackup.bookings.length > 0) {
        setBookings(localBackup.bookings);
        setLastBookingPassCode(localBackup.lastBookingPassCode);
      }

      setLiveTablesAvailable(true);
      setHydrated(true);

      // Attach Realtime channel only after verifying optional tables exist in Supabase
      const supabase = getSupabaseBrowserClient();
      if (!supabase || cancelled) return;
      activeSupabase = supabase;

      activeChannel = supabase
        .channel(`nix-venue-${venueId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'floorplan_tables',
            filter: `venue_id=eq.${venueId}`,
          },
          (payload) => {
            const row = payload.new as Record<string, unknown> | undefined;
            if (!row || !row.code || !row.event_night_slug) return;
            const mapped = mapSupabaseTableRow(row);
            setTablesByNight((prev) => {
              const list = prev[mapped.eventNightSlug] || [];
              const exists = list.some((t) => t.id === mapped.id);
              const nextList = exists
                ? list.map((t) => (t.id === mapped.id ? mapped : t))
                : [...list, mapped];
              return { ...prev, [mapped.eventNightSlug]: nextList };
            });
          }
        )
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'split_shares',
            filter: `venue_id=eq.${venueId}`,
          },
          (payload) => {
            const row = payload.new as Record<string, unknown> | undefined;
            if (!row || !row.id) return;
            setBookings((prev) =>
              prev.map((booking) => {
                if (booking.passCode !== String(row.pass_code)) return booking;
                return {
                  ...booking,
                  splitShares: booking.splitShares.map((s) =>
                    s.id === String(row.id)
                      ? { ...s, paid: Boolean(row.paid), paidAt: row.paid_at ? String(row.paid_at) : null }
                      : s
                  ),
                };
              })
            );
          }
        )
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'promoters',
            filter: `venue_id=eq.${venueId}`,
          },
          (payload) => {
            const row = payload.new as Record<string, unknown> | undefined;
            if (!row || !row.ref_code) return;
            setPromoters((prev) =>
              prev.map((p) =>
                p.refCode === String(row.ref_code)
                  ? {
                      ...p,
                      tables: Number(row.tables_booked ?? p.tables),
                      volume: Number(row.total_volume_php ?? p.volume),
                    }
                  : p
              )
            );
          }
        )
        .subscribe();
    };

    void loadLive();

    return () => {
      cancelled = true;
      if (storageListenerAttached) {
        window.removeEventListener('storage', handleStorage);
      }
      if (activeSupabase && activeChannel) {
        void activeSupabase.removeChannel(activeChannel);
      }
    };
  }, [demoMode, venueId]);

  // Persist demo/fallback state changes to localStorage
  useEffect(() => {
    if (!hydrated) return;
    if (demoMode || !liveTablesAvailable) {
      saveDemoState({ tablesByNight, bookings, lastBookingPassCode, promoters });
    } else if (bookings.length > 0) {
      const existing = loadDemoState(venueId);
      saveDemoState({ ...existing, bookings, lastBookingPassCode });
    }
  }, [
    hydrated,
    demoMode,
    liveTablesAvailable,
    tablesByNight,
    bookings,
    lastBookingPassCode,
    promoters,
    venueId,
  ]);

  const tables = useMemo(() => tablesByNight[selectedDate] || [], [tablesByNight, selectedDate]);

  const activeBooking = useMemo(() => {
    if (!lastBookingPassCode) return null;
    return bookings.find((b) => b.passCode === lastBookingPassCode) || bookings[0] || null;
  }, [bookings, lastBookingPassCode]);

  const updateLocalTable = useCallback(
    (nightSlug: string, tableCode: string, patch: Partial<FloorplanTable>) => {
      setTablesByNight((prev) => ({
        ...prev,
        [nightSlug]: (prev[nightSlug] || []).map((t) =>
          t.id === tableCode ? { ...t, ...patch } : t
        ),
      }));
    },
    []
  );

  const holdTable = useCallback(
    async (nightSlug: string, tableCode: string, holdToken: string) => {
      const res = await fetch('/api/tables/hold', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          venueId,
          eventNightSlug: nightSlug,
          tableCode,
          holdToken,
          holdMinutes: 10,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        return { ok: false as const, error: data.error || 'Could not hold booth.' };
      }

      updateLocalTable(nightSlug, tableCode, {
        status: 'held',
        heldUntil: data.heldUntil,
        holdToken,
        guest: 'In Checkout (You)',
      });

      return {
        ok: true as const,
        heldUntil: String(data.heldUntil),
        expiresInSeconds: Number(data.expiresInSeconds ?? 600),
      };
    },
    [updateLocalTable, venueId]
  );

  const releaseHold = useCallback(
    async (nightSlug: string, tableCode: string, holdToken: string) => {
      updateLocalTable(nightSlug, tableCode, {
        status: 'available',
        heldUntil: null,
        holdToken: null,
        guest: null,
      });

      try {
        await fetch('/api/tables/hold', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            venueId,
            eventNightSlug: nightSlug,
            tableCode,
            holdToken,
          }),
        });
      } catch {
        // Optimistic release already applied locally
      }
    },
    [updateLocalTable, venueId]
  );

  const recordConfirmedBooking = useCallback(
    (booking: ConfirmedBooking) => {
      updateLocalTable(booking.eventNightSlug, booking.tableId, {
        status: 'booked',
        heldUntil: null,
        holdToken: null,
        guest: booking.guestName,
        promoter: booking.promoterRef,
      });

      setBookings((prev) => [booking, ...prev.filter((b) => b.passCode !== booking.passCode)]);
      setLastBookingPassCode(booking.passCode);

      if (demoMode || !liveTablesAvailable) {
        const promo = resolvePromoterHandle(booking.promoterRef);
        setPromoters((prev) =>
          prev.map((p) =>
            p.refCode === promo.refCode
              ? { ...p, tables: p.tables + 1, volume: p.volume + booking.minSpend }
              : p
          )
        );
      }
    },
    [demoMode, liveTablesAvailable, updateLocalTable]
  );

  const toggleSplitSharePaid = useCallback(
    async (passCode: string, shareIndex: number): Promise<SplitShare | null> => {
      let toggledShare: SplitShare | null = null;

      setBookings((prev) =>
        prev.map((booking) => {
          if (booking.passCode !== passCode) return booking;
          const nextShares = booking.splitShares.map((share, idx) => {
            if (idx !== shareIndex || share.isHost) return share;
            const nextPaid = !share.paid;
            toggledShare = {
              ...share,
              paid: nextPaid,
              paidAt: nextPaid ? new Date().toISOString() : null,
            };
            return toggledShare;
          });
          return { ...booking, splitShares: nextShares };
        })
      );

      if (!demoMode && liveTablesAvailable && toggledShare) {
        const supabase = getSupabaseBrowserClient();
        const shareSnapshot = toggledShare as SplitShare;
        if (supabase) {
          try {
            await supabase
              .from('split_shares')
              .update({ paid: shareSnapshot.paid, paid_at: shareSnapshot.paidAt })
              .eq('id', shareSnapshot.id);
          } catch {
            // Optional Supabase table unavailable — local state already updated
          }
        }
      }

      return toggledShare;
    },
    [demoMode, liveTablesAvailable]
  );

  const cycleStaffTableStatus = useCallback(
    async (nightSlug: string, tableCode: string): Promise<FloorplanTable | null> => {
      const order: BoothStatus[] = ['available', 'held', 'booked', 'seated'];
      const target = (tablesByNight[nightSlug] || []).find((t) => t.id === tableCode);
      if (!target) return null;
      const nextStatus = order[(order.indexOf(target.status) + 1) % order.length];
      const nextHeldUntil =
        nextStatus === 'held' ? new Date(Date.now() + 10 * 60 * 1000).toISOString() : null;

      updateLocalTable(nightSlug, tableCode, {
        status: nextStatus,
        heldUntil: nextHeldUntil,
        guest:
          nextStatus === 'available'
            ? null
            : nextStatus === 'held'
              ? 'Manager Hold'
              : target.guest || 'Walk-in VIP',
      });

      if (!demoMode && liveTablesAvailable) {
        const supabase = getSupabaseBrowserClient();
        if (supabase) {
          try {
            await supabase
              .from('floorplan_tables')
              .update({
                status: nextStatus,
                held_until: nextHeldUntil,
                updated_at: new Date().toISOString(),
              })
              .eq('venue_id', venueId)
              .eq('event_night_slug', nightSlug)
              .eq('code', tableCode);
          } catch {
            // Optional Supabase table unavailable — local state already updated
          }
        }
      }

      return { ...target, status: nextStatus };
    },
    [demoMode, liveTablesAvailable, tablesByNight, updateLocalTable, venueId]
  );

  const triggerFomoHold = useCallback(
    async (nightSlug: string): Promise<FloorplanTable | null> => {
      const open = (tablesByNight[nightSlug] || []).find((t) => t.status === 'available');
      if (!open) return null;

      const heldUntil = new Date(Date.now() + 10 * 60 * 1000).toISOString();
      updateLocalTable(nightSlug, open.id, {
        status: 'held',
        heldUntil,
        guest: 'Manager FOMO Hold',
      });

      if (!demoMode && liveTablesAvailable) {
        const supabase = getSupabaseBrowserClient();
        if (supabase) {
          try {
            await supabase
              .from('floorplan_tables')
              .update({
                status: 'held',
                held_until: heldUntil,
                guest_name: 'Manager FOMO Hold',
                updated_at: new Date().toISOString(),
              })
              .eq('venue_id', venueId)
              .eq('event_night_slug', nightSlug)
              .eq('code', open.id);
          } catch {
            // Optional Supabase table unavailable — local state already updated
          }
        }
      }

      return open;
    },
    [demoMode, liveTablesAvailable, tablesByNight, updateLocalTable, venueId]
  );

  const markBookingCheckedIn = useCallback(
    (passCode: string, checkedInAt: string, scanCount: number) => {
      setBookings((prev) =>
        prev.map((b) =>
          b.passCode.toUpperCase() === passCode.toUpperCase()
            ? { ...b, checkedInAt, scanCount }
            : b
        )
      );
      const booking = bookings.find((b) => b.passCode.toUpperCase() === passCode.toUpperCase());
      if (booking) {
        updateLocalTable(booking.eventNightSlug, booking.tableId, { status: 'seated' });
      }
    },
    [bookings, updateLocalTable]
  );

  const resetDemoState = useCallback(async () => {
    const freshTables = createSeedTablesByNight(venueId);
    const freshPromoters = SEED_PROMOTERS.map((p) => ({ ...p }));
    setTablesByNight(freshTables);
    setBookings([]);
    setLastBookingPassCode(null);
    setPromoters(freshPromoters);
    saveDemoState({
      tablesByNight: freshTables,
      bookings: [],
      lastBookingPassCode: null,
      promoters: freshPromoters,
    });
    await resetDemoPatronsAndTickets(venueId);
    await clearTablePagesPilotState(venueId);
  }, [venueId]);

  return {
    venueId,
    demoMode,
    hydrated,
    tables,
    tablesByNight,
    bookings,
    activeBooking,
    promoters,
    holdTable,
    releaseHold,
    recordConfirmedBooking,
    toggleSplitSharePaid,
    cycleStaffTableStatus,
    triggerFomoHold,
    markBookingCheckedIn,
    resetDemoState,
  };
}
