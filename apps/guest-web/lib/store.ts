'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  clearTablePagesPilotState,
  INTERPOL_MEZZANINE_VIP_BOOTHS,
  resetDemoPatronsAndTickets,
} from '@nix/database';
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

const STORAGE_KEY = 'nix_interpol_cebu_store_v3_orbit';
const CHECKIN_SESSION_KEY = 'nix_interpol_vip_checkin_v1';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const resolvedVenueUuidCache: Record<string, string> = {};

async function resolveBookingsVenueUuid(
  supabase: ReturnType<typeof getSupabaseBrowserClient>,
  venueIdOrSlug: string
): Promise<string> {
  const clean = venueIdOrSlug.trim();
  if (!clean) return clean;
  if (UUID_REGEX.test(clean)) return clean;
  if (resolvedVenueUuidCache[clean]) return resolvedVenueUuidCache[clean];
  if (!supabase) return clean;
  try {
    const { data } = await supabase
      .from('venues')
      .select('id')
      .eq('slug', clean)
      .maybeSingle();
    if (data?.id) {
      const uuid = String(data.id);
      resolvedVenueUuidCache[clean] = uuid;
      return uuid;
    }
  } catch {
    // Fall through
  }
  return clean;
}

function getScopedStoreKey(venueId: string): string {
  return venueId === 'interpol-cebu' ? STORAGE_KEY : `${STORAGE_KEY}:${venueId}`;
}

export interface PersistedCheckInSession {
  status: 'checked_in';
  pass_code: string;
  booth_id: string;
  booth_label: string;
  event_date: string;
  checked_in_at: string;
  scan_count: number;
  server_name?: string | null;
  server_scanned_at?: string | null;
  welcome_acknowledged?: boolean;
}

export function isBookingCheckedIn(booking: ConfirmedBooking | null | undefined): boolean {
  if (!booking || booking.status === 'completed') return false;
  return Boolean(
    booking.status === 'checked_in' ||
      booking.status === 'seated' ||
      booking.status === 'billed_out' ||
      booking.checkedInAt
  );
}

function loadCheckInSession(): PersistedCheckInSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CHECKIN_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedCheckInSession>;
    if (parsed.status !== 'checked_in' || !parsed.booth_id || !parsed.pass_code) {
      return null;
    }
    return {
      status: 'checked_in',
      pass_code: String(parsed.pass_code),
      booth_id: String(parsed.booth_id),
      booth_label: String(parsed.booth_label || `VIP Booth ${parsed.booth_id}`),
      event_date: String(parsed.event_date || EVENT_NIGHTS[1]?.id || EVENT_NIGHTS[0]?.id || ''),
      checked_in_at: String(parsed.checked_in_at || new Date().toISOString()),
      scan_count: Math.max(1, Number(parsed.scan_count ?? 1)),
      server_name: typeof parsed.server_name === 'string' ? parsed.server_name : null,
      server_scanned_at:
        typeof parsed.server_scanned_at === 'string' ? parsed.server_scanned_at : null,
      welcome_acknowledged: Boolean(parsed.welcome_acknowledged),
    };
  } catch {
    return null;
  }
}

function saveCheckInSession(session: PersistedCheckInSession): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CHECKIN_SESSION_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota errors
  }
}

function clearCheckInSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(CHECKIN_SESSION_KEY);
  } catch {
    // Ignore
  }
}

function reconcileBookingsWithCheckIn(
  bookings: ConfirmedBooking[],
  lastBookingPassCode: string | null,
  checkIn: PersistedCheckInSession | null,
  venueId: string
): { bookings: ConfirmedBooking[]; lastBookingPassCode: string | null } {
  if (!checkIn) {
    return { bookings, lastBookingPassCode };
  }

  const normalizedCode = checkIn.pass_code.toUpperCase();
  const matched = bookings.some((b) => b.passCode.toUpperCase() === normalizedCode);

  if (matched) {
    const nextBookings = bookings.map((b) =>
      b.passCode.toUpperCase() === normalizedCode
        ? {
            ...b,
            status: 'checked_in' as const,
            checkedInAt: b.checkedInAt || checkIn.checked_in_at,
            serverName: b.serverName ?? checkIn.server_name ?? null,
            serverScannedAt: b.serverScannedAt ?? checkIn.server_scanned_at ?? null,
            welcomeAcknowledged: Boolean(b.welcomeAcknowledged || checkIn.welcome_acknowledged),
            scanCount: Math.max(1, b.scanCount || checkIn.scan_count),
          }
        : b
    );
    return {
      bookings: nextBookings,
      lastBookingPassCode: lastBookingPassCode || checkIn.pass_code,
    };
  }

  // Fallback: reconstruct checked-in booking if check-in snapshot exists without the full store record
  const night = EVENT_NIGHTS.find((n) => n.id === checkIn.event_date) || EVENT_NIGHTS[1];
  const fallbackBooking: ConfirmedBooking = {
    id: `checkin-${normalizedCode}`,
    passCode: checkIn.pass_code,
    venueId,
    eventNightSlug: night.id,
    dateLabel: night.label,
    tableId: checkIn.booth_id,
    tableName: checkIn.booth_label,
    minSpend: 15000,
    deposit: 5000,
    convenienceFee: 0,
    totalPaid: 5000,
    guestName: 'VIP Guest',
    guestPhone: '+63 917 842 9104',
    guestCount: 6,
    promoterRef: 'marco',
    promoterHandle: '@marco.cebu',
    preorderedBottles: [],
    status: 'checked_in',
    checkedInAt: checkIn.checked_in_at,
    serverName: checkIn.server_name ?? null,
    serverScannedAt: checkIn.server_scanned_at ?? null,
    welcomeAcknowledged: Boolean(checkIn.welcome_acknowledged),
    scanCount: checkIn.scan_count,
    createdAt: checkIn.checked_in_at,
    splitShares: [],
  };

  return {
    bookings: [fallbackBooking, ...bookings],
    lastBookingPassCode: lastBookingPassCode || checkIn.pass_code,
  };
}

function mapSupabaseBookingRow(
  row: Record<string, unknown>,
  existing?: ConfirmedBooking | null
): ConfirmedBooking {
  const eventNightSlug = String(
    row.event_night_slug || existing?.eventNightSlug || EVENT_NIGHTS[1]?.id || EVENT_NIGHTS[0]?.id || ''
  );
  const night = EVENT_NIGHTS.find((n) => n.id === eventNightSlug) || EVENT_NIGHTS[1] || EVENT_NIGHTS[0];
  const checkedInAt = row.checked_in_at ? String(row.checked_in_at) : existing?.checkedInAt ?? null;
  const promoterRef = String(row.promoter_ref || existing?.promoterRef || 'marco');
  const promoterInfo = resolvePromoterHandle(promoterRef);
  const preorderedBottles = Array.isArray(row.preordered_bottles)
    ? (row.preordered_bottles as ConfirmedBooking['preorderedBottles'])
    : existing?.preorderedBottles ?? [];

  return {
    id: String(row.id || existing?.id || `booking-${row.pass_code}`),
    passCode: String(row.pass_code || existing?.passCode || ''),
    qrToken: row.qr_token ? String(row.qr_token) : existing?.qrToken ?? null,
    venueId: String(row.venue_id || existing?.venueId || 'interpol-cebu'),
    eventNightSlug,
    dateLabel: existing?.dateLabel || night.label,
    tableId: String(row.table_code || existing?.tableId || 'VIP 1'),
    tableName: String(row.table_name || existing?.tableName || `${row.table_code || 'VIP 1'}`),
    minSpend: Number(row.min_spend_php ?? existing?.minSpend ?? 15000),
    deposit: Number(row.deposit_php ?? existing?.deposit ?? 5000),
    convenienceFee: Number(row.convenience_fee_php ?? existing?.convenienceFee ?? 0),
    totalPaid: Number(row.total_paid_php ?? existing?.totalPaid ?? 5000),
    guestName: String(row.guest_name || existing?.guestName || 'VIP Guest'),
    guestPhone: String(row.guest_phone || existing?.guestPhone || '+63 917 842 9104'),
    guestCount: Number(row.guest_count ?? existing?.guestCount ?? 6),
    promoterRef: promoterInfo.refCode,
    promoterHandle: promoterInfo.handle,
    preorderedBottles,
    arrivalWindow: row.arrival_window
      ? String(row.arrival_window)
      : existing?.arrivalWindow ?? null,
    paymentMethod: (row.payment_method as ConfirmedBooking['paymentMethod']) ?? existing?.paymentMethod,
    paymentReference: row.payment_reference
      ? String(row.payment_reference)
      : existing?.paymentReference ?? null,
    status:
      row.status === 'completed'
        ? 'completed'
        : row.status === 'billed_out'
          ? 'billed_out'
          : row.status === 'seated' || row.seated_at
            ? 'seated'
            : row.status === 'checked_in' || checkedInAt
              ? 'checked_in'
              : (row.status as ConfirmedBooking['status']) || existing?.status || 'confirmed',
    checkedInAt,
    assignedServerId: row.assigned_server_id
      ? String(row.assigned_server_id)
      : existing?.assignedServerId ?? null,
    serverName:
      'server_name' in row
        ? row.server_name
          ? String(row.server_name).trim()
          : null
        : (existing?.serverName ?? null),
    serverScannedAt: row.server_scanned_at
      ? String(row.server_scanned_at)
      : existing?.serverScannedAt ?? null,
    seatedAt: row.seated_at ? String(row.seated_at) : existing?.seatedAt ?? null,
    firstOrderAt: row.first_order_at
      ? String(row.first_order_at)
      : existing?.firstOrderAt ?? null,
    welcomeAcknowledged:
      typeof row.welcome_acknowledged === 'boolean'
        ? row.welcome_acknowledged
        : Boolean(
            row.seated_at ||
              row.server_scanned_at ||
              row.first_order_at ||
              existing?.welcomeAcknowledged
          ),
    scanCount: Number(row.scan_count ?? existing?.scanCount ?? (checkedInAt ? 1 : 0)),
    createdAt: String(row.created_at || existing?.createdAt || new Date().toISOString()),
    splitShares: existing?.splitShares ?? [],
  };
}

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
    const raw = window.localStorage.getItem(getScopedStoreKey(venueId));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedDemoState>;
    if (!parsed.tablesByNight || !parsed.tablesByNight[EVENT_NIGHTS[0]?.id || '']) return fallback;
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

function saveDemoState(state: PersistedDemoState, venueId = 'interpol-cebu') {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getScopedStoreKey(venueId), JSON.stringify(state));
  } catch {
    // Ignore storage quota errors in restricted browsing modes
  }
}

function mapSupabaseTableRow(row: Record<string, unknown>): FloorplanTable {
  const code = String(row.code);
  const spec = INTERPOL_MEZZANINE_VIP_BOOTHS.find((b) => b.code === code);
  return {
    id: code,
    dbId: String(row.id),
    venueId: String(row.venue_id),
    eventNightSlug: String(row.event_night_slug),
    name: spec?.name ?? String(row.name),
    zone: (spec?.zone ?? row.zone) as FloorplanTable['zone'],
    capacity: spec?.maxPax ?? Number(row.capacity),
    minSpend: spec?.consumableMinimumPhp ?? Number(row.min_spend_php),
    deposit: spec?.depositPhp ?? Number(row.deposit_php),
    vibe: spec?.vibe ?? String(row.vibe),
    status: row.status as BoothStatus,
    heldUntil: row.held_until ? String(row.held_until) : null,
    holdToken: row.hold_token ? String(row.hold_token) : null,
    guest: row.guest_name ? String(row.guest_name) : null,
    promoter: row.promoter_ref ? String(row.promoter_ref) : null,
    x: spec?.svgX ?? Number(row.svg_x),
    y: spec?.svgY ?? Number(row.svg_y),
    w: spec?.svgW ?? Number(row.svg_w),
    h: spec?.svgH ?? Number(row.svg_h),
  };
}

export function useNixStore(selectedDate: string, venueIdOverride?: string | null) {
  const venueId = venueIdOverride || getVenueId();
  const demoMode = isDemoMode() && venueId === 'interpol-cebu';

  const [tablesByNight, setTablesByNight] = useState<Record<string, FloorplanTable[]>>(() =>
    createSeedTablesByNight(venueId)
  );
  const [bookings, setBookings] = useState<ConfirmedBooking[]>([]);
  const [lastBookingPassCode, setLastBookingPassCode] = useState<string | null>(null);
  const [promoters, setPromoters] = useState<PromoterRecord[]>(() =>
    SEED_PROMOTERS.map((p) => ({ ...p }))
  );
  const [liveTablesAvailable, setLiveTablesAvailable] = useState(false);
  const [localHydrated, setLocalHydrated] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  // Hydrate local store + check-in state IMMEDIATELY on mount, then safely sync optional Supabase tables
  useEffect(() => {
    const readReconciledLocal = () => {
      const stored = loadDemoState(venueId);
      const checkIn = loadCheckInSession();
      const reconciled = reconcileBookingsWithCheckIn(
        stored.bookings,
        stored.lastBookingPassCode,
        checkIn,
        venueId
      );
      return {
        ...stored,
        bookings: reconciled.bookings,
        lastBookingPassCode: reconciled.lastBookingPassCode,
      };
    };

    // 1. Synchronous immediate local hydration so checked-in patrons never flash the floorplan on load
    const initialLocal = readReconciledLocal();
    setTablesByNight(initialLocal.tablesByNight);
    setBookings(initialLocal.bookings);
    setLastBookingPassCode(initialLocal.lastBookingPassCode);
    setPromoters(initialLocal.promoters);
    setLocalHydrated(true);

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY && event.key !== CHECKIN_SESSION_KEY) return;
      const next = readReconciledLocal();
      setTablesByNight(next.tablesByNight);
      setBookings(next.bookings);
      setLastBookingPassCode(next.lastBookingPassCode);
      setPromoters(next.promoters);
    };

    window.addEventListener('storage', handleStorage);

    if (demoMode) {
      setLiveTablesAvailable(false);
      setHydrated(true);
      return () => window.removeEventListener('storage', handleStorage);
    }

    let cancelled = false;
    let activeChannel: ReturnType<NonNullable<ReturnType<typeof getSupabaseBrowserClient>>['channel']> | null =
      null;
    let activeSupabase: ReturnType<typeof getSupabaseBrowserClient> = null;

    const loadLive = async () => {
      interface VenueStateResponse {
        ok?: boolean;
        live?: boolean;
        bookingsLive?: boolean;
        tables?: Record<string, unknown>[] | null;
        promoters?: Record<string, unknown>[] | null;
        activeBooking?: Record<string, unknown> | null;
      }

      let liveData: VenueStateResponse | null = null;
      const passQuery = initialLocal.lastBookingPassCode
        ? `&passCode=${encodeURIComponent(initialLocal.lastBookingPassCode)}`
        : '';

      try {
        const res = await fetch(
          `/api/venue/state?venueId=${encodeURIComponent(venueId)}${passQuery}`,
          { cache: 'no-store' }
        );
        if (res.ok) {
          liveData = (await res.json()) as VenueStateResponse;
        }
      } catch {
        // Network error — keep hydrated local state cleanly
      }

      if (cancelled) return;

      // Merge any checked-in booking returned from Supabase `bookings`
      if (liveData?.activeBooking && liveData.activeBooking.pass_code) {
        const remoteRow = liveData.activeBooking;
        const remoteCode = String(remoteRow.pass_code);
        setBookings((prev) => {
          const existing =
            prev.find((b) => b.passCode.toUpperCase() === remoteCode.toUpperCase()) || null;
          const mapped = mapSupabaseBookingRow(remoteRow, existing);
          if (isBookingCheckedIn(mapped)) {
            saveCheckInSession({
              status: 'checked_in',
              pass_code: mapped.passCode,
              booth_id: mapped.tableId,
              booth_label: mapped.tableName,
              event_date: mapped.eventNightSlug,
              checked_in_at: mapped.checkedInAt || new Date().toISOString(),
              scan_count: Math.max(1, mapped.scanCount || 1),
              server_name: mapped.serverName ?? null,
              server_scanned_at: mapped.serverScannedAt ?? null,
              welcome_acknowledged: Boolean(mapped.welcomeAcknowledged),
            });
          }
          return [mapped, ...prev.filter((b) => b.passCode.toUpperCase() !== remoteCode.toUpperCase())];
        });
        setLastBookingPassCode((prev) => prev || remoteCode);
      }

      const supabase = getSupabaseBrowserClient();

      if (Array.isArray(liveData?.tables) && liveData.tables.length > 0) {
        const seedBase = createSeedTablesByNight(venueId);
        const remoteByNightAndCode = new Map<string, FloorplanTable>();
        for (const row of liveData.tables) {
          const mapped = mapSupabaseTableRow(row);
          remoteByNightAndCode.set(`${mapped.eventNightSlug}::${mapped.id}`, mapped);
        }
        const mergedGrouped: Record<string, FloorplanTable[]> = {};
        for (const night of EVENT_NIGHTS) {
          mergedGrouped[night.id] = (seedBase[night.id] || []).map((seedTable) => {
            const liveOverride = remoteByNightAndCode.get(`${night.id}::${seedTable.id}`);
            return liveOverride ? { ...seedTable, ...liveOverride, floorLevel: seedTable.floorLevel } : seedTable;
          });
        }
        setTablesByNight(mergedGrouped);

        // If Supabase marks the patron's active booth as `seated`, sync their pass to checked_in
        setBookings((prev) =>
          prev.map((b) => {
            if (isBookingCheckedIn(b)) return b;
            const tableMatch = (mergedGrouped[b.eventNightSlug] || []).find((t) => t.id === b.tableId);
            if (tableMatch?.status === 'seated') {
              const nowIso = new Date().toISOString();
              saveCheckInSession({
                status: 'checked_in',
                pass_code: b.passCode,
                booth_id: b.tableId,
                booth_label: b.tableName,
                event_date: b.eventNightSlug,
                checked_in_at: nowIso,
                scan_count: Math.max(1, b.scanCount || 1),
                server_name: b.serverName ?? null,
                server_scanned_at: b.serverScannedAt ?? null,
                welcome_acknowledged: Boolean(b.welcomeAcknowledged),
              });
              return {
                ...b,
                status: 'checked_in',
                checkedInAt: nowIso,
                scanCount: Math.max(1, b.scanCount || 1),
              };
            }
            return b;
          })
        );
      }

      if (Array.isArray(liveData?.promoters) && liveData.promoters.length > 0) {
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

      setLiveTablesAvailable(Boolean(liveData?.live));
      setHydrated(true);

      if (!supabase || cancelled) return;
      activeSupabase = supabase;

      const uniqueChannelName = `nix-venue-${venueId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      let channel = supabase.channel(uniqueChannelName);

      if (liveData?.live) {
        channel = channel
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

              if (mapped.status === 'seated') {
                setBookings((prev) =>
                  prev.map((b) => {
                    if (
                      isBookingCheckedIn(b) ||
                      b.tableId !== mapped.id ||
                      b.eventNightSlug !== mapped.eventNightSlug
                    ) {
                      return b;
                    }
                    const nowIso = new Date().toISOString();
                    saveCheckInSession({
                      status: 'checked_in',
                      pass_code: b.passCode,
                      booth_id: b.tableId,
                      booth_label: b.tableName,
                      event_date: b.eventNightSlug,
                      checked_in_at: nowIso,
                      scan_count: Math.max(1, b.scanCount || 1),
                    });
                    return {
                      ...b,
                      status: 'checked_in',
                      checkedInAt: nowIso,
                      scanCount: Math.max(1, b.scanCount || 1),
                    };
                  })
                );
              }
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
                        ? {
                            ...s,
                            paid: Boolean(row.paid),
                            paidAt: row.paid_at ? String(row.paid_at) : null,
                          }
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
          );
      }

      channel = channel.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'bookings',
        },
        (payload) => {
          const row = payload.new as Record<string, unknown> | undefined;
          if (!row || !row.pass_code) return;
          const expectedUuid = resolvedVenueUuidCache[venueId] || venueId;
          if (
            row.venue_id &&
            String(row.venue_id) !== venueId &&
            String(row.venue_id) !== expectedUuid
          ) {
            return;
          }
          const code = String(row.pass_code);
          setBookings((prev) => {
            const existing =
              prev.find((b) => b.passCode.toUpperCase() === code.toUpperCase()) || null;
            if (!existing) return prev;
            const mapped = mapSupabaseBookingRow(row, existing);
            if (mapped.status === 'completed') {
              clearCheckInSession();
            } else if (isBookingCheckedIn(mapped)) {
              saveCheckInSession({
                status: 'checked_in',
                pass_code: mapped.passCode,
                booth_id: mapped.tableId,
                booth_label: mapped.tableName,
                event_date: mapped.eventNightSlug,
                checked_in_at: mapped.checkedInAt || new Date().toISOString(),
                scan_count: Math.max(1, mapped.scanCount || 1),
                server_name: mapped.serverName ?? null,
                server_scanned_at: mapped.serverScannedAt ?? null,
                welcome_acknowledged: Boolean(mapped.welcomeAcknowledged),
              });
            }
            return prev.map((b) =>
              b.passCode.toUpperCase() === code.toUpperCase() ? mapped : b
            );
          });
        }
      );

      activeChannel = channel.subscribe();
    };

    void loadLive();

    return () => {
      cancelled = true;
      window.removeEventListener('storage', handleStorage);
      if (activeSupabase && activeChannel) {
        void activeSupabase.removeChannel(activeChannel);
      }
    };
  }, [demoMode, venueId]);

  // Persist demo/fallback state changes to localStorage
  useEffect(() => {
    if (!localHydrated) return;
    if (demoMode || !liveTablesAvailable) {
      saveDemoState({ tablesByNight, bookings, lastBookingPassCode, promoters }, venueId);
    } else if (bookings.length > 0) {
      const existing = loadDemoState(venueId);
      saveDemoState({ ...existing, bookings, lastBookingPassCode }, venueId);
    }
  }, [
    localHydrated,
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
    const match = bookings.find(
      (b) => b.passCode === lastBookingPassCode && b.status !== 'completed'
    );
    if (match) return match;
    return bookings.find((b) => b.status !== 'completed') || null;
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
      if (!isBookingCheckedIn(booking)) {
        clearCheckInSession();
      }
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

      // Always persist confirmed reservation to Supabase `public.bookings` scoped to booking.venueId
      const supabase = getSupabaseBrowserClient();
      const rowPayload: Record<string, unknown> = {
        pass_code: booking.passCode,
        qr_token: booking.qrToken ?? booking.passCode,
        venue_id: booking.venueId,
        event_id: booking.eventNightSlug,
        event_title: booking.dateLabel,
        event_night_slug: booking.eventNightSlug,
        table_code: booking.tableId,
        table_name: booking.tableName,
        min_spend_php: booking.minSpend,
        deposit_php: booking.deposit,
        convenience_fee_php: booking.convenienceFee,
        total_paid_php: booking.totalPaid,
        guest_name: booking.guestName,
        guest_phone: booking.guestPhone,
        guest_count: booking.guestCount,
        arrival_window: booking.arrivalWindow ?? null,
        promoter_ref: booking.promoterRef,
        preordered_bottles: booking.preorderedBottles,
        payment_method: booking.paymentMethod ?? 'instapay_qr',
        payment_reference: booking.paymentReference ?? null,
        status: booking.status ?? 'confirmed',
        checked_in_at: booking.checkedInAt ?? null,
        assigned_server_id: booking.assignedServerId ?? null,
        server_name: booking.serverName ?? null,
        seated_at: booking.seatedAt ?? null,
        welcome_acknowledged: Boolean(booking.welcomeAcknowledged),
        scan_count: booking.scanCount ?? 0,
      };

      void (async () => {
        const resolvedUuid = await resolveBookingsVenueUuid(supabase, booking.venueId);
        rowPayload.venue_id = resolvedUuid;

        let savedRow: { id?: string; pass_code?: string; qr_token?: string } | null = null;
        if (supabase && UUID_REGEX.test(resolvedUuid)) {
          let attempt = 0;
          let lastErr: { code?: string; message?: string } | null = null;
          while (attempt < 6) {
            attempt += 1;
            const { data, error } = await supabase
              .from('bookings')
              .upsert(rowPayload, { onConflict: 'pass_code' })
              .select('id, pass_code, qr_token')
              .maybeSingle();
            if (!error) {
              savedRow = data as { id?: string; pass_code?: string; qr_token?: string } | null;
              lastErr = null;
              break;
            }
            lastErr = error;
            const missingMatch = String(error.message || '').match(
              /Could not find the '([^']+)' column/i
            );
            if (error.code === 'PGRST204' && missingMatch?.[1]) {
              delete rowPayload[missingMatch[1]];
              continue;
            }
            break;
          }
          if (lastErr) {
            console.error('[guest-web/store] Supabase bookings insert failed:', {
              venueId: booking.venueId,
              passCode: booking.passCode,
              code: lastErr.code,
              message: lastErr.message,
            });
          }
        }

        // Server-side API fallback if browser anon insert was blocked or Supabase client unavailable
        if (!savedRow) {
          try {
            const apiRes = await fetch('/api/bookings', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ rowPayload }),
            });
            const apiJson = (await apiRes.json()) as {
              ok?: boolean;
              booking?: { id?: string; pass_code?: string; qr_token?: string } | null;
              error?: string;
            };
            if (!apiRes.ok || !apiJson.ok) {
              console.error('[guest-web/store] /api/bookings fallback failed:', apiJson.error);
            } else if (apiJson.booking) {
              savedRow = apiJson.booking;
            }
          } catch (apiErr) {
            console.error('[guest-web/store] /api/bookings network error:', apiErr);
          }
        }

        if (savedRow?.id) {
          const persistedId = String(savedRow.id);
          setBookings((prev) =>
            prev.map((b) => (b.passCode === booking.passCode ? { ...b, id: persistedId } : b))
          );
        }
      })();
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
    (
      passCode: string,
      checkedInAt: string,
      scanCount: number,
      options?: { syncRemote?: boolean; serverName?: string | null }
    ) => {
      const normalizedCode = passCode.toUpperCase();
      let matchedBooking: ConfirmedBooking | null = null;

      setBookings((prev) => {
        const next = prev.map((b) => {
          if (b.passCode.toUpperCase() !== normalizedCode) return b;
          const resolvedServer =
            (options?.serverName || '').trim() ||
            b.serverName ||
            (b.tableId.toUpperCase().includes('OWNER') || b.tableId.toUpperCase().includes('VVIP')
              ? 'Marco'
              : b.tableId.toUpperCase().startsWith('CT')
                ? 'Ken'
                : 'Elena');
          const updated: ConfirmedBooking = {
            ...b,
            status: 'checked_in',
            checkedInAt,
            serverName: resolvedServer,
            welcomeAcknowledged: false,
            scanCount: Math.max(1, scanCount),
          };
          matchedBooking = updated;
          return updated;
        });

        // Synchronously persist check-in snapshot + booking store so instant reloads preserve state
        const target =
          matchedBooking ||
          next.find((b) => b.passCode.toUpperCase() === normalizedCode) ||
          null;
        if (target) {
          saveCheckInSession({
            status: 'checked_in',
            pass_code: target.passCode,
            booth_id: target.tableId,
            booth_label: target.tableName,
            event_date: target.eventNightSlug,
            checked_in_at: checkedInAt,
            scan_count: Math.max(1, scanCount),
            server_name: target.serverName ?? null,
            server_scanned_at: target.serverScannedAt ?? null,
            welcome_acknowledged: false,
          });
        }
        const existing = loadDemoState(venueId);
        saveDemoState({
          ...existing,
          bookings: next,
          lastBookingPassCode: target?.passCode ?? existing.lastBookingPassCode,
        });

        return next;
      });

      const booking =
        matchedBooking ||
        bookings.find((b) => b.passCode.toUpperCase() === normalizedCode) ||
        null;

      if (booking) {
        updateLocalTable(booking.eventNightSlug, booking.tableId, { status: 'seated' });
      }

      // Persist check-in state to Supabase (`bookings` / `floorplan_tables`) & server state cleanly
      if (options?.syncRemote !== false) {
        void fetch('/api/door/scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            venueId,
            passCode,
            serverName: options?.serverName ?? booking?.serverName ?? undefined,
            fallbackBooking: booking
              ? {
                  passCode: booking.passCode,
                  tableName: booking.tableName,
                  guestName: booking.guestName,
                  guestCount: booking.guestCount,
                  eventNightSlug: booking.eventNightSlug,
                  tableId: booking.tableId,
                }
              : null,
          }),
        }).catch(() => {
          // Local check-in state is already persisted
        });
      }
    },
    [bookings, updateLocalTable, venueId]
  );

  const acknowledgeTableWelcome = useCallback(
    (passCode: string, serverName?: string | null) => {
      const normalizedCode = passCode.toUpperCase();
      const nowIso = new Date().toISOString();
      setBookings((prev) => {
        const next = prev.map((b) => {
          if (b.passCode.toUpperCase() !== normalizedCode) return b;
          const updated: ConfirmedBooking = {
            ...b,
            serverName: (serverName || '').trim() || b.serverName || null,
            serverScannedAt: b.serverScannedAt || nowIso,
            welcomeAcknowledged: true,
          };
          saveCheckInSession({
            status: 'checked_in',
            pass_code: updated.passCode,
            booth_id: updated.tableId,
            booth_label: updated.tableName,
            event_date: updated.eventNightSlug,
            checked_in_at: updated.checkedInAt || nowIso,
            scan_count: Math.max(1, updated.scanCount || 1),
            server_name: updated.serverName ?? null,
            server_scanned_at: updated.serverScannedAt ?? nowIso,
            welcome_acknowledged: true,
          });
          return updated;
        });
        const existing = loadDemoState(venueId);
        saveDemoState({ ...existing, bookings: next });
        return next;
      });
    },
    [venueId]
  );

  const completeCheckedInSession = useCallback(
    (passCode: string) => {
      const normalizedCode = passCode.toUpperCase();
      const targetBooking =
        bookings.find((b) => b.passCode.toUpperCase() === normalizedCode) || null;

      clearCheckInSession();

      setBookings((prev) => {
        const remaining = prev.filter((b) => b.passCode.toUpperCase() !== normalizedCode);
        const existing = loadDemoState(venueId);
        const nextTablesByNight = targetBooking
          ? {
              ...existing.tablesByNight,
              [targetBooking.eventNightSlug]: (
                existing.tablesByNight[targetBooking.eventNightSlug] || []
              ).map((t) =>
                t.id === targetBooking.tableId
                  ? { ...t, status: 'available' as const, guest: null, promoter: null }
                  : t
              ),
            }
          : existing.tablesByNight;

        saveDemoState(
          {
            ...existing,
            tablesByNight: nextTablesByNight,
            bookings: remaining,
            lastBookingPassCode: null,
          },
          venueId
        );
        return remaining;
      });

      setLastBookingPassCode(null);

      // Mark booking as 'completed' in Supabase `public.bookings` so the patron lock clears everywhere
      const supabase = getSupabaseBrowserClient();
      if (supabase && normalizedCode) {
        void supabase
          .from('bookings')
          .update({ status: 'completed' })
          .ilike('pass_code', normalizedCode)
          .then(({ error }) => {
            if (error) {
              console.debug('[guest-web/store] bookings complete update warning:', error.message);
            }
          });
      }

      if (targetBooking) {
        updateLocalTable(targetBooking.eventNightSlug, targetBooking.tableId, {
          status: 'available',
          guest: null,
          promoter: null,
        });
      }

      // Clear server/Supabase check-in flag for this completed pass so reload doesn't re-enter Peek Mode
      void fetch(
        `/api/door/scan?venueId=${encodeURIComponent(venueId)}&passCode=${encodeURIComponent(passCode)}`,
        { method: 'DELETE' }
      ).catch(() => {
        // Local session state is already cleared
      });
    },
    [bookings, updateLocalTable, venueId]
  );

  const resetDemoState = useCallback(async () => {
    const freshTables = createSeedTablesByNight(venueId);
    const freshPromoters = SEED_PROMOTERS.map((p) => ({ ...p }));
    setTablesByNight(freshTables);
    setBookings([]);
    setLastBookingPassCode(null);
    setPromoters(freshPromoters);
    clearCheckInSession();
    saveDemoState({
      tablesByNight: freshTables,
      bookings: [],
      lastBookingPassCode: null,
      promoters: freshPromoters,
    });
    try {
      await fetch(`/api/door/scan?venueId=${encodeURIComponent(venueId)}`, {
        method: 'DELETE',
      });
    } catch {
      // Ignore network errors during demo reset
    }
    await resetDemoPatronsAndTickets(venueId);
    await clearTablePagesPilotState(venueId);
  }, [venueId]);

  return {
    venueId,
    demoMode,
    localHydrated,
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
    acknowledgeTableWelcome,
    completeCheckedInSession,
    resetDemoState,
  };
}
