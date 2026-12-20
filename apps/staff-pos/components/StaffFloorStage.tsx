'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildCartSkuKey,
  createNixSupabaseClient,
  formatPhpCurrency,
  getAssignedServerForBooth,
  INTERPOL_MEZZANINE_VIP_BOOTHS,
  MENU_CATEGORIES,
  parseCartSkuKey,
  recordTableFirstOrderAck,
  recordTableGreetingScan,
  resolveCartLineItem,
  resolveFloorServer,
  useLiveMenuCatalog,
  useTableWelcomeSync,
  type CartServeMode,
  type DrinkCatalogCategory,
  type DrinkTicket,
  type DrinkTicketItem,
  type FloorServerKey,
  type StaffTableSnapshot,
  type TablePageRequest,
  type VenueShiftStatus,
} from '@nix/database';
import type { CompDiscountRequest } from './compRequests';
import type { CustomerTabInitialStep, SettledTabRecord } from './CustomerTabModal';
import { BillOutCellularBar } from './BillOutCellularBar';
import { MayaCardNetworkBadges } from './PaymentBrandMarks';
import { getTablePageVisual, TablePageIcon } from './TablePageVisuals';

export interface StaffBoothViewModel extends StaffTableSnapshot {
  grossSpendPhp: number;
  approvedCompPhp: number;
  pendingCompCount: number;
  currentSpendPhp: number;
  pct: number;
  eventNightSlug?: string;
}

export type FloorDrawerSubView = 'menu' | 'tab';

interface StaffFloorStageProps {
  venueId?: string;
  venueSlug?: string;
  booths: StaffBoothViewModel[];
  allBooths?: StaffBoothViewModel[];
  focusedBoothCode: string;
  onSelectBooth: (code: string) => void;
  tickets: DrinkTicket[];
  visiblePendingTablePages: TablePageRequest[];
  settledTabs: Record<string, SettledTabRecord>;
  compRequests: CompDiscountRequest[];
  outOfStockSkus: Record<string, true>;
  cart: Record<string, number>;
  orderNotes: string;
  submitting: boolean;
  isOnline: boolean;
  demoMode: boolean;
  ownerUnlocked: boolean;
  staffName: string;
  barClosed?: boolean;
  shiftStatus?: VenueShiftStatus;
  lastCallCountdownLabel?: string;
  lastCallRemainingMs?: number;
  lastCallStartedAt?: string | null;
  lastCallEndsAt?: string | null;
  floorAssignments?: Record<string, FloorServerKey>;
  isClockedIn?: boolean;
  onUniversalOrbClockOut?: (timestampIso: string) => void;
  acknowledgingPageId: string | null;
  confirmingPickup: boolean;
  onAcknowledgePage: (page: TablePageRequest) => Promise<void>;
  onConfirmPickup: (ticket: DrinkTicket) => Promise<void>;
  onMarkDelivered: (ticket: DrinkTicket) => Promise<void>;
  onSimBarReady: (ticketKey: string) => Promise<void>;
  onAdjustCart: (skuId: string, delta: number) => void;
  onChangeOrderNotes: (notes: string) => void;
  onSendToBar: () => Promise<boolean>;
  onSettleBooth: (record: SettledTabRecord) => void;
  onOpenCompModal: (tableCode: string) => void;
  onOpenCustomerTabModal: (tableCode: string, initialStep?: CustomerTabInitialStep) => void;
  onInspectTicket: (ticketKey: string) => void;
}

const DRAWER_PEEK_HEIGHT = 144;
const LONG_PRESS_THRESHOLD_MS = 350;
const CLOCK_OUT_COUNTDOWN_MS = 3000;
const CLOCK_OUT_RING_RADIUS = 102;
const CLOCK_OUT_RING_CIRCUMFERENCE = 2 * Math.PI * CLOCK_OUT_RING_RADIUS;
const QUICK_NOTES = ['With Sparklers', 'Extra Ice', 'Rush VIP', 'Chilled Glasses'];

const CHAMPAGNE_BUBBLES: Array<{
  x: number;
  startY: number;
  r: number;
  durationSec: number;
  delaySec: number;
  driftPx: number;
}> = [
  { x: 24, startY: 162, r: 1.4, durationSec: 2.3, delaySec: -0.4, driftPx: 4 },
  { x: 46, startY: 150, r: 2.1, durationSec: 2.8, delaySec: -1.7, driftPx: -3 },
  { x: 68, startY: 168, r: 1.2, durationSec: 1.9, delaySec: -0.9, driftPx: 5 },
  { x: 92, startY: 158, r: 2.3, durationSec: 3.1, delaySec: -2.2, driftPx: -4 },
  { x: 118, startY: 166, r: 1.5, durationSec: 2.1, delaySec: -0.2, driftPx: 3 },
  { x: 142, startY: 152, r: 1.9, durationSec: 2.6, delaySec: -1.4, driftPx: -5 },
  { x: 166, startY: 160, r: 1.3, durationSec: 2.0, delaySec: -2.6, driftPx: 4 },
  { x: 190, startY: 170, r: 2.2, durationSec: 2.9, delaySec: -0.8, driftPx: -3 },
  { x: 214, startY: 156, r: 1.4, durationSec: 2.2, delaySec: -1.9, driftPx: 5 },
  { x: 238, startY: 164, r: 2.0, durationSec: 2.7, delaySec: -0.5, driftPx: -4 },
  { x: 262, startY: 154, r: 1.2, durationSec: 1.8, delaySec: -1.2, driftPx: 3 },
  { x: 286, startY: 168, r: 2.3, durationSec: 3.0, delaySec: -2.4, driftPx: -5 },
  { x: 310, startY: 158, r: 1.6, durationSec: 2.4, delaySec: -0.7, driftPx: 4 },
  { x: 334, startY: 166, r: 1.9, durationSec: 2.5, delaySec: -1.6, driftPx: -3 },
  { x: 358, startY: 152, r: 1.3, durationSec: 2.0, delaySec: -2.1, driftPx: 5 },
  { x: 382, startY: 162, r: 2.1, durationSec: 2.8, delaySec: -0.3, driftPx: -4 },
  { x: 36, startY: 132, r: 1.2, durationSec: 2.5, delaySec: -1.1, driftPx: 3 },
  { x: 80, startY: 138, r: 1.7, durationSec: 2.9, delaySec: -2.0, driftPx: -4 },
  { x: 130, startY: 128, r: 1.3, durationSec: 2.1, delaySec: -0.6, driftPx: 4 },
  { x: 178, startY: 136, r: 2.0, durationSec: 3.2, delaySec: -2.7, driftPx: -3 },
  { x: 226, startY: 130, r: 1.5, durationSec: 2.3, delaySec: -1.3, driftPx: 4 },
  { x: 274, startY: 140, r: 1.8, durationSec: 2.6, delaySec: -0.9, driftPx: -4 },
  { x: 322, startY: 132, r: 1.3, durationSec: 2.0, delaySec: -1.8, driftPx: 3 },
  { x: 370, startY: 138, r: 1.9, durationSec: 2.7, delaySec: -2.5, driftPx: -3 },
];

const MENISCUS_FIZZ_CLUSTERS: Array<{
  x: number;
  y: number;
  r: number;
  durationSec: number;
  delaySec: number;
}> = [
  { x: 42, y: 30, r: 1.5, durationSec: 1.5, delaySec: -0.3 },
  { x: 86, y: 33, r: 1.9, durationSec: 1.8, delaySec: -1.0 },
  { x: 124, y: 32, r: 1.4, durationSec: 1.4, delaySec: -0.6 },
  { x: 168, y: 27, r: 1.7, durationSec: 2.0, delaySec: -1.4 },
  { x: 212, y: 26, r: 1.4, durationSec: 1.6, delaySec: -0.2 },
  { x: 256, y: 31, r: 1.9, durationSec: 1.9, delaySec: -0.9 },
  { x: 298, y: 33, r: 1.5, durationSec: 1.5, delaySec: -1.3 },
  { x: 342, y: 30, r: 1.7, durationSec: 1.7, delaySec: -0.5 },
  { x: 376, y: 26, r: 1.3, durationSec: 1.4, delaySec: -1.1 },
];

function normalizeBoothCode(code: string | null | undefined): string {
  return String(code || '').trim().toUpperCase();
}

function getZoneDisplayLabel(zone: StaffTableSnapshot['zone']): string {
  if (zone === 'dj') return 'Beside DJ';
  return 'Mezzanine';
}

function formatCompactMinK(amountPhp: number): string {
  if (amountPhp >= 1000) {
    const k = amountPhp / 1000;
    return `₱${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  }
  return formatPhpCurrency(amountPhp);
}

function isPickupReadyStatus(status: DrinkTicket['status']): boolean {
  const s = String(status || '').toLowerCase();
  return s === 'ready' || s === 'poured' || s === 'completed';
}

function isBarPouringStatus(status: DrinkTicket['status']): boolean {
  const s = String(status || '').toLowerCase();
  return s === 'preparing' || s === 'making';
}

function isOrderSentStatus(status: DrinkTicket['status']): boolean {
  const s = String(status || '').toLowerCase();
  return s === 'pending' || s === 'sent' || s === 'cached';
}

function isSettledStatus(status: DrinkTicket['status']): boolean {
  const s = String(status || '').toLowerCase();
  return s === 'settled' || s === 'paid' || s === 'closed';
}

function isCanceledStatus(status: DrinkTicket['status']): boolean {
  const s = String(status || '').toLowerCase();
  return s === 'canceled' || s === 'cancelled' || s === 'void';
}

function summarizeTicketItems(ticket: DrinkTicket): string {
  if (!ticket.items || ticket.items.length === 0) return 'VIP Order';
  const primary = ticket.items[0];
  const cleanName = primary.name.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  const extraCount = Math.max(0, ticket.items.length - 1);
  return `${primary.qty}× ${cleanName}${extraCount > 0 ? ` +${extraCount} more` : ''}`;
}

interface BoothStatusBadge {
  label: string;
  className: string;
  dotClass: string;
  tileClass: string;
  isUrgent: boolean;
}

function getBoothStatusBadge(
  booth: StaffBoothViewModel,
  state: {
    pendingPage: TablePageRequest | null;
    readyTicket: DrinkTicket | null;
    pickedUpTicket: DrinkTicket | null;
    pouringTicket: DrinkTicket | null;
    sentTicket: DrinkTicket | null;
    isSettled: boolean;
  }
): BoothStatusBadge {
  if (state.pendingPage) {
    const pageVisual = getTablePageVisual(state.pendingPage.request_type ?? state.pendingPage.kind);
    return {
      label: pageVisual.headlineSuffix,
      className: pageVisual.badgeClass,
      dotClass: pageVisual.dotClass,
      tileClass: pageVisual.tileClass,
      isUrgent: true,
    };
  }
  if (state.readyTicket) {
    return {
      label: 'PICK UP',
      className:
        'bg-emerald-500/25 border-emerald-400/65 text-emerald-100 shadow-[0_0_12px_rgba(52,211,153,0.3)]',
      dotClass: 'bg-emerald-300 animate-ping',
      tileClass:
        'bg-emerald-950/60 border-emerald-400/75 shadow-[0_0_20px_rgba(52,211,153,0.28)]',
      isUrgent: true,
    };
  }
  if (state.pickedUpTicket) {
    return {
      label: 'ON WAY',
      className: 'bg-cyan-500/20 border-cyan-400/55 text-cyan-100',
      dotClass: 'bg-cyan-300 animate-pulse',
      tileClass: 'bg-cyan-950/45 border-cyan-400/65 shadow-[0_0_16px_rgba(34,211,238,0.22)]',
      isUrgent: true,
    };
  }
  if (state.pouringTicket) {
    return {
      label: 'BAR POURING',
      className: 'bg-amber-500/20 border-amber-400/55 text-amber-100',
      dotClass: 'bg-amber-300 animate-pulse',
      tileClass: 'bg-amber-950/35 border-amber-400/50',
      isUrgent: false,
    };
  }
  if (state.sentTicket) {
    return {
      label: 'ORDER SENT',
      className: 'bg-violet-500/20 border-violet-400/55 text-violet-100',
      dotClass: 'bg-violet-300 animate-pulse',
      tileClass: 'bg-violet-950/40 border-violet-400/45',
      isUrgent: false,
    };
  }
  if (state.isSettled) {
    return {
      label: 'TAB SETTLED',
      className: 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200',
      dotClass: 'bg-emerald-400',
      tileClass: 'bg-emerald-950/30 border-emerald-500/35',
      isUrgent: false,
    };
  }
  if (booth.status === 'available') {
    return {
      label: 'OPEN',
      className: 'bg-white/[0.06] border-white/15 text-purple-200/70',
      dotClass: 'bg-purple-300/45',
      tileClass: 'bg-midnight/60 border-purple-500/15 opacity-80',
      isUrgent: false,
    };
  }
  return {
    label: 'CHECKED IN',
    className: 'bg-purple-500/20 border-purple-400/40 text-purple-200',
    dotClass: 'bg-emerald-400',
    tileClass: 'bg-plum/85 border-purple-500/25',
    isUrgent: false,
  };
}

type HeroOrbAction =
  | {
      priority: 1;
      kind: 'guest_page';
      boothCode: string;
      page: TablePageRequest;
    }
  | {
      priority: 2;
      kind: 'pickup_ready';
      boothCode: string;
      ticket: DrinkTicket;
    }
  | {
      priority: 3;
      kind: 'in_transit';
      boothCode: string;
      ticket: DrinkTicket;
    }
  | {
      priority: 4;
      kind: 'pouring';
      boothCode: string;
      ticket: DrinkTicket;
    }
  | {
      priority: 4;
      kind: 'order_sent';
      boothCode: string;
      ticket: DrinkTicket;
    }
  | {
      priority: 5;
      kind: 'idle_add_drink';
      boothCode: string;
    };

export function StaffFloorStage({
  venueId,
  venueSlug = 'interpol-cebu',
  booths,
  allBooths,
  focusedBoothCode,
  onSelectBooth,
  tickets,
  visiblePendingTablePages,
  settledTabs,
  compRequests,
  outOfStockSkus,
  cart,
  orderNotes,
  submitting,
  isOnline,
  demoMode,
  ownerUnlocked,
  staffName,
  barClosed = false,
  shiftStatus = 'OPEN',
  lastCallCountdownLabel,
  lastCallRemainingMs = 0,
  lastCallStartedAt,
  lastCallEndsAt,
  floorAssignments,
  isClockedIn = false,
  onUniversalOrbClockOut,
  acknowledgingPageId,
  confirmingPickup,
  onAcknowledgePage,
  onConfirmPickup,
  onMarkDelivered,
  onSimBarReady,
  onAdjustCart,
  onChangeOrderNotes,
  onSendToBar,
  onSettleBooth: _onSettleBooth,
  onOpenCompModal,
  onOpenCustomerTabModal,
  onInspectTicket,
}: StaffFloorStageProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const { items: menuCatalog } = useLiveMenuCatalog(venueSlug);
  const [drawerSnap, setDrawerSnap] = useState<'peek' | 'expanded' | 'overview'>('peek');
  const [drawerSubView, setDrawerSubView] = useState<FloorDrawerSubView>('tab');
  const [selectedCategory, setSelectedCategory] = useState<'all' | DrinkCatalogCategory>('all');
  const [menuSearch, setMenuSearch] = useState<string>('');
  const [cardServeMode, setCardServeMode] = useState<Record<string, CartServeMode>>({});
  const [cardSelectedVariant, setCardSelectedVariant] = useState<Record<string, string>>({});
  const [failedImageSkus, setFailedImageSkus] = useState<Record<string, true>>({});
  const [drawerDragY, setDrawerDragY] = useState<number | null>(null);
  const [horizontalSwipeX, setHorizontalSwipeX] = useState<number>(0);
  const [isSplitOpen, setIsSplitOpen] = useState<boolean>(false);
  const [flipBarBeat, setFlipBarBeat] = useState<'tab' | 'consumable'>('tab');
  const [flipBarPaused, setFlipBarPaused] = useState<boolean>(false);
  const [greetModalOpen, setGreetModalOpen] = useState<boolean>(false);
  const [greetPassInput, setGreetPassInput] = useState<string>('');
  const [greetingInFlight, setGreetingInFlight] = useState<boolean>(false);

  // Reset the 3D Flip Bar cleanly back to Live Tab (rotateX(0deg)) when switching booths
  useEffect(() => {
    setDrawerSubView('tab');
    setFlipBarBeat('tab');
  }, [focusedBoothCode]);

  // Silent Security Alert state (active rows in public.security_alerts for this venue)
  const [securityAlertActiveByBooth, setSecurityAlertActiveByBooth] = useState<
    Record<string, boolean>
  >({});
  const silentTapTimestampsRef = useRef<number[]>([]);
  const resolvedVenueUuidRef = useRef<string | null>(
    venueId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(venueId)
      ? venueId
      : null
  );

  useEffect(() => {
    const supabase = createNixSupabaseClient();
    if (!supabase) return;
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    const resolveUuid = async (): Promise<string | null> => {
      if (
        venueId &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(venueId)
      ) {
        resolvedVenueUuidRef.current = venueId;
        return venueId;
      }
      const targetSlug = (venueId || venueSlug || 'interpol-cebu').trim();
      const { data } = await supabase
        .from('venues')
        .select('id')
        .eq('slug', targetSlug)
        .maybeSingle();
      if (data?.id) {
        resolvedVenueUuidRef.current = String(data.id);
        return String(data.id);
      }
      return null;
    };

    const syncActiveAlerts = async (vUuid: string) => {
      try {
        const { data, error } = await supabase
          .from('security_alerts')
          .select('id, table_code, status')
          .eq('venue_id', vUuid)
          .eq('status', 'active');
        if (!cancelled && !error && Array.isArray(data)) {
          const nextMap: Record<string, boolean> = {};
          for (const row of data) {
            const code = normalizeBoothCode(String(row.table_code || ''));
            if (code) nextMap[code] = true;
          }
          setSecurityAlertActiveByBooth(nextMap);
        }
      } catch {
        // Ignore if security_alerts is not migrated yet
      }
    };

    void (async () => {
      const vUuid = await resolveUuid();
      if (cancelled || !vUuid) return;
      await syncActiveAlerts(vUuid);
      if (cancelled) return;
      channel = supabase
        .channel(`nix-floor-security-alerts-${vUuid}-${Date.now()}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'security_alerts',
            filter: `venue_id=eq.${vUuid}`,
          },
          () => {
            void syncActiveAlerts(vUuid);
          }
        )
        .subscribe();
    })();

    return () => {
      cancelled = true;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [venueId, venueSlug]);

  const triggerSilentSecurityAlert = useCallback(
    async (targetBooth: StaffBoothViewModel) => {
      const normCode = normalizeBoothCode(targetBooth.code);
      setSecurityAlertActiveByBooth((prev) => ({ ...prev, [normCode]: true }));
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(100);
        } catch {
          // Ignore
        }
      }

      const supabase = createNixSupabaseClient();
      if (!supabase) return;
      try {
        let vUuid = resolvedVenueUuidRef.current;
        if (!vUuid) {
          const targetSlug = (venueId || venueSlug || 'interpol-cebu').trim();
          const { data } = await supabase
            .from('venues')
            .select('id')
            .eq('slug', targetSlug)
            .maybeSingle();
          if (data?.id) {
            vUuid = String(data.id);
            resolvedVenueUuidRef.current = vUuid;
          }
        }
        if (!vUuid) return;

        const isBookingUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          String(targetBooth.id || '')
        );
        const { error } = await supabase.from('security_alerts').insert({
          venue_id: vUuid,
          booking_id: isBookingUuid ? targetBooth.id : null,
          event_night_slug: targetBooth.eventNightSlug || 'live',
          table_code: targetBooth.code,
          server_name: (staffName || 'VIP Server').trim(),
          status: 'active',
        });
        if (error) {
          console.error('[StaffFloorStage] Failed to insert security_alert:', error);
        }
      } catch (err) {
        console.error('[StaffFloorStage] Unexpected error inserting security_alert:', err);
      }
    },
    [staffName, venueId, venueSlug]
  );

  // Live sum & rows of `public.drink_tickets` keyed by `booking_id` for `status` in ['delivered', 'settled']
  const [liveDrinkTotalsByBookingId, setLiveDrinkTotalsByBookingId] = useState<
    Record<string, number>
  >({});
  const [liveDrinkTicketsByBookingId, setLiveDrinkTicketsByBookingId] = useState<
    Record<string, Array<{ id: string; status: string; total_amount: number; items: DrinkTicketItem[]; notes?: string }>>
  >({});
  const activeBookingIdsKey = useMemo(
    () =>
      Array.from(
        new Set(
          [...booths, ...(allBooths ?? [])]
            .map((b) => String(b.id || '').trim())
            .filter((id) =>
              /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
            )
        )
      )
        .sort()
        .join(','),
    [allBooths, booths]
  );

  useEffect(() => {
    const supabase = createNixSupabaseClient();
    const bookingIds = activeBookingIdsKey ? activeBookingIdsKey.split(',').filter(Boolean) : [];
    if (!supabase || bookingIds.length === 0) {
      setLiveDrinkTotalsByBookingId({});
      setLiveDrinkTicketsByBookingId({});
      return;
    }

    let cancelled = false;

    const fetchTotals = async () => {
      try {
        const { data, error } = await supabase
          .from('drink_tickets')
          .select('id, booking_id, status, total_amount, items, notes')
          .in('booking_id', bookingIds)
          .in('status', ['delivered', 'settled']);

        if (error) {
          console.error('[StaffFloorStage] Failed to fetch drink_tickets by booking_id:', error);
          return;
        }

        if (!cancelled && Array.isArray(data)) {
          const next: Record<string, number> = {};
          const nextTickets: Record<
            string,
            Array<{ id: string; status: string; total_amount: number; items: DrinkTicketItem[]; notes?: string }>
          > = {};
          for (const row of data) {
            const bId = row.booking_id ? String(row.booking_id).trim() : '';
            if (!bId) continue;
            const totalAmt = Number(row.total_amount || 0);
            next[bId] = (next[bId] ?? 0) + totalAmt;
            if (!nextTickets[bId]) nextTickets[bId] = [];
            nextTickets[bId].push({
              id: String(row.id),
              status: String(row.status || ''),
              total_amount: totalAmt,
              items: Array.isArray(row.items) ? (row.items as DrinkTicketItem[]) : [],
              notes: row.notes ? String(row.notes) : undefined,
            });
          }
          setLiveDrinkTotalsByBookingId(next);
          setLiveDrinkTicketsByBookingId(nextTickets);
        }
      } catch (err) {
        console.error('[StaffFloorStage] Unexpected error fetching drink_tickets:', err);
      }
    };

    void fetchTotals();

    const channel = supabase
      .channel(`nix-floor-stage-drink-totals-${Date.now()}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'drink_tickets',
        },
        () => {
          void fetchTotals();
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, [activeBookingIdsKey]);

  // Universal Tap (<350ms) vs Long-Press (>=350ms -> 3.0s Countdown) Clock-Out state
  const [clockOutPhase, setClockOutPhase] = useState<'idle' | 'holding' | 'done_flash'>('idle');
  const [clockedOutAtLabel, setClockedOutAtLabel] = useState('');
  const [clockOutProgress, setClockOutProgress] = useState<number>(0);
  const longPressThresholdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clockOutRafRef = useRef<number | null>(null);
  const clockOutStartMsRef = useRef<number | null>(null);
  const clockOutFinishTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clockOutCompletedRef = useRef<boolean>(false);
  const suppressOrbTapUntilRef = useRef<number>(0);

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    baseTranslateY: number;
    maxTranslateY: number;
    axis: 'undecided' | 'vertical' | 'horizontal';
    moved: boolean;
  } | null>(null);
  const suppressNextClickUntilRef = useRef<number>(0);
  const wheelCooldownUntilRef = useRef<number>(0);
  const lastHeaderTapAtRef = useRef<number>(0);
  const singleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const overviewBooths = useMemo(
    () => (allBooths && allBooths.length > 0 ? allBooths : booths),
    [allBooths, booths]
  );

  const overviewBoothByCode = useMemo(
    () => new Map(overviewBooths.map((b) => [normalizeBoothCode(b.code), b])),
    [overviewBooths]
  );

  const activeServerProfile = useMemo(
    () => (ownerUnlocked ? null : resolveFloorServer(staffName)),
    [ownerUnlocked, staffName]
  );

  // Clean up any pending timers / animation frames on unmount
  useEffect(() => {
    return () => {
      if (singleTapTimerRef.current) {
        clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      if (longPressThresholdTimerRef.current) {
        clearTimeout(longPressThresholdTimerRef.current);
        longPressThresholdTimerRef.current = null;
      }
      if (clockOutRafRef.current !== null) {
        cancelAnimationFrame(clockOutRafRef.current);
        clockOutRafRef.current = null;
      }
      if (clockOutFinishTimerRef.current) {
        clearTimeout(clockOutFinishTimerRef.current);
        clockOutFinishTimerRef.current = null;
      }
    };
  }, []);

  const focusedIndex = useMemo(() => {
    const idx = booths.findIndex(
      (b) => normalizeBoothCode(b.code) === normalizeBoothCode(focusedBoothCode)
    );
    return idx >= 0 ? idx : 0;
  }, [booths, focusedBoothCode]);

  const hasNoAssignedTables = booths.length === 0;
  const focusedBooth: StaffBoothViewModel = booths[focusedIndex] ||
    booths[0] || {
      id: 'empty-booth',
      code: '',
      name: 'No tables assigned yet',
      zone: 'vip',
      guestName: 'Waiting for check-ins or assignments',
      minSpendPhp: 0,
      baseSpendPhp: 0,
      depositPhp: 0,
      capacity: 0,
      status: 'available',
      grossSpendPhp: 0,
      approvedCompPhp: 0,
      pendingCompCount: 0,
      currentSpendPhp: 0,
      pct: 0,
    };
  const focusedWelcomeSync = useTableWelcomeSync({
    venueId,
    tableCode: focusedBooth.code || null,
    enabled: Boolean(venueId && focusedBooth.code),
  });

  const cycleBooth = useCallback(
    (delta: number) => {
      if (booths.length <= 1) return;
      const nextIndex = (focusedIndex + delta + booths.length) % booths.length;
      const next = booths[nextIndex];
      if (next) {
        onSelectBooth(next.code);
      }
    },
    [booths, focusedIndex, onSelectBooth]
  );

  // Per-booth ticket, page & spend indexing across ALL venue booths (carousel + All VIP Tables grid)
  const boothStateByCode = useMemo(() => {
    const map = new Map<
      string,
      {
        pendingPage: TablePageRequest | null;
        readyTicket: DrinkTicket | null;
        pickedUpTicket: DrinkTicket | null;
        pouringTicket: DrinkTicket | null;
        sentTicket: DrinkTicket | null;
        unsettledTickets: DrinkTicket[];
        settledTickets: DrinkTicket[];
        isSettled: boolean;
        netOrderedPhp: number;
        minSpendRemainingPhp: number;
        minSpendPct: number;
        remainingBalanceDue: number;
        pendingCompsCount: number;
        badge: BoothStatusBadge;
      }
    >();

    const seen = new Set<string>();
    const combined: StaffBoothViewModel[] = [];
    for (const b of [...booths, ...overviewBooths]) {
      const code = normalizeBoothCode(b.code);
      if (!seen.has(code)) {
        seen.add(code);
        combined.push(b);
      }
    }

    for (const booth of combined) {
      const code = normalizeBoothCode(booth.code);
      const pendingPage =
        visiblePendingTablePages.find((p) => normalizeBoothCode(p.table_code) === code) || null;

      const boothTickets = tickets
        .filter((t) => {
          if (isCanceledStatus(t.status)) return false;
          if (t.booking_id) {
            return String(t.booking_id) === booth.id;
          }
          return normalizeBoothCode(t.table_id) === code;
        })
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

      const settledTickets = boothTickets.filter((t) => isSettledStatus(t.status));
      const unsettledTickets = boothTickets.filter(
        (t) =>
          !isSettledStatus(t.status) &&
          (t.items.length > 0 || Number(t.total_amount ?? 0) > 0)
      );

      const readyTicket = unsettledTickets.find((t) => isPickupReadyStatus(t.status)) || null;
      const pickedUpTicket =
        unsettledTickets.find((t) => String(t.status || '').toLowerCase() === 'picked_up') || null;
      const pouringTicket = unsettledTickets.find((t) => isBarPouringStatus(t.status)) || null;
      const sentTicket = unsettledTickets.find((t) => isOrderSentStatus(t.status)) || null;

      const hasLocalSettled = Boolean(settledTabs[booth.code]);
      const isSettled =
        unsettledTickets.length === 0 &&
        (hasLocalSettled || (settledTickets.length > 0 && boothTickets.length > 0));

      const hasPriorSettlement = settledTickets.length > 0;
      const deliveredOrSettledSpend = boothTickets
        .filter((t) => {
          const st = String(t.status || '').toLowerCase();
          return st === 'delivered' || st === 'settled';
        })
        .reduce((sum, t) => {
          const explicit = Number(t.total_amount ?? 0);
          if (Number.isFinite(explicit) && explicit > 0) return sum + explicit;
          return sum + t.items.reduce((s, i) => s + i.qty * i.unit_price_php, 0);
        }, 0);
      const ticketsSpend = Math.max(deliveredOrSettledSpend, booth.currentSpendPhp);
      const baseSpend = hasPriorSettlement ? 0 : booth.baseSpendPhp;
      const grossOrderedPhp = baseSpend + ticketsSpend;

      const boothComps = compRequests.filter(
        (r) => normalizeBoothCode(r.tableCode) === code
      );
      const approvedCompPhp = boothComps
        .filter((r) => r.status === 'approved')
        .reduce((sum, r) => sum + Math.max(0, r.discountAmountPhp), 0);
      const pendingCompsCount = boothComps.filter((r) => r.status === 'pending').length;

      const netOrderedPhp = Math.max(0, grossOrderedPhp - approvedCompPhp);
      const minSpendPhp = booth.minSpendPhp;
      const depositPhp = hasPriorSettlement ? 0 : booth.depositPhp;

      const minSpendRemainingPhp = isSettled ? 0 : Math.max(0, minSpendPhp - netOrderedPhp);
      const minSpendPct = isSettled
        ? 100
        : minSpendPhp <= 0
          ? 100
          : Math.min(100, Math.round((netOrderedPhp / minSpendPhp) * 100));
      const remainingBalanceDue = isSettled
        ? 0
        : hasPriorSettlement
          ? Math.max(0, ticketsSpend - approvedCompPhp)
          : Math.max(0, Math.max(minSpendPhp, grossOrderedPhp) - approvedCompPhp - depositPhp);

      const badge = getBoothStatusBadge(booth, {
        pendingPage,
        readyTicket,
        pickedUpTicket,
        pouringTicket,
        sentTicket,
        isSettled,
      });

      map.set(code, {
        pendingPage,
        readyTicket,
        pickedUpTicket,
        pouringTicket,
        sentTicket,
        unsettledTickets,
        settledTickets,
        isSettled,
        netOrderedPhp,
        minSpendRemainingPhp,
        minSpendPct,
        remainingBalanceDue,
        pendingCompsCount,
        badge,
      });
    }

    return map;
  }, [booths, compRequests, overviewBooths, settledTabs, tickets, visiblePendingTablePages]);

  const focusedCodeNorm = normalizeBoothCode(focusedBooth?.code);
  const focusedState = boothStateByCode.get(focusedCodeNorm) ?? {
    pendingPage: null,
    readyTicket: null,
    pickedUpTicket: null,
    pouringTicket: null,
    sentTicket: null,
    unsettledTickets: [],
    settledTickets: [],
    isSettled: false,
    netOrderedPhp: 0,
    minSpendRemainingPhp: focusedBooth?.minSpendPhp ?? 0,
    minSpendPct: 0,
    remainingBalanceDue: 0,
    pendingCompsCount: 0,
    badge: getBoothStatusBadge(focusedBooth, {
      pendingPage: null,
      readyTicket: null,
      pickedUpTicket: null,
      pouringTicket: null,
      sentTicket: null,
      isSettled: false,
    }),
  };

  // Resolve Hero Orb Priority (1 -> 2 -> 3 -> 4 -> Idle Default)
  // Always prefers the focused booth within each tier while surfacing urgent pages/pickups from other booths
  const heroAction = useMemo<HeroOrbAction>(() => {
    // Priority 1: Active Guest Page (focused booth first, else any active pending page)
    const urgentPage = focusedState.pendingPage || visiblePendingTablePages[0] || null;
    if (urgentPage) {
      return {
        priority: 1,
        kind: 'guest_page',
        boothCode: normalizeBoothCode(urgentPage.table_code) || focusedBooth.code,
        page: urgentPage,
      };
    }

    // Priority 2: Bar Order Ready for Pickup (focused booth first, else any active booth)
    const anyReadyTicket =
      focusedState.readyTicket ||
      tickets
        .filter((t) => isPickupReadyStatus(t.status) && t.items.length > 0)
        .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())[0] ||
      null;
    if (anyReadyTicket) {
      return {
        priority: 2,
        kind: 'pickup_ready',
        boothCode: normalizeBoothCode(anyReadyTicket.table_id) || focusedBooth.code,
        ticket: anyReadyTicket,
      };
    }

    // Priority 3: Order In Transit (picked_up -> awaiting Mark Delivered)
    const anyPickedUpTicket =
      focusedState.pickedUpTicket ||
      tickets
        .filter(
          (t) => String(t.status || '').toLowerCase() === 'picked_up' && t.items.length > 0
        )
        .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())[0] ||
      null;
    if (anyPickedUpTicket) {
      return {
        priority: 3,
        kind: 'in_transit',
        boothCode: normalizeBoothCode(anyPickedUpTicket.table_id) || focusedBooth.code,
        ticket: anyPickedUpTicket,
      };
    }

    // Priority 4a: Order Confirmed & Actively Pouring at Bar for focused booth
    if (focusedState.pouringTicket) {
      return {
        priority: 4,
        kind: 'pouring',
        boothCode: focusedBooth.code,
        ticket: focusedState.pouringTicket,
      };
    }

    // Priority 4b: Order Sent & Waiting for Bar Confirmation for focused booth
    if (focusedState.sentTicket) {
      return {
        priority: 4,
        kind: 'order_sent',
        boothCode: focusedBooth.code,
        ticket: focusedState.sentTicket,
      };
    }

    // Idle Default: ADD DRINK for focused booth
    return {
      priority: 5,
      kind: 'idle_add_drink',
      boothCode: focusedBooth.code,
    };
  }, [focusedBooth.code, focusedState, tickets, visiblePendingTablePages]);

  // Financial & itemized breakdown for the focused booth's Live Tab view
  const focusedTabMetrics = useMemo(() => {
    const byKey = new Map<
      string,
      { sku_id: string; name: string; qty: number; unitPricePhp: number; lineTotalPhp: number }
    >();

    const fallbackBookingTickets = tickets
      .filter((t) => {
        const st = String(t.status || '').toLowerCase();
        return (
          Boolean(t.booking_id && String(t.booking_id) === focusedBooth.id) &&
          (st === 'delivered' || st === 'settled')
        );
      })
      .map((t) => ({
        id: t.id,
        status: String(t.status || ''),
        total_amount: Number(t.total_amount || 0),
        items: t.items,
        notes: t.notes,
      }));

    const liveBookingTickets =
      liveDrinkTicketsByBookingId[focusedBooth.id] ?? fallbackBookingTickets;

    for (const ticket of liveBookingTickets) {
      if (ticket.items.length > 0) {
        for (const item of ticket.items) {
          const key = item.sku_id || item.name.toLowerCase();
          const lineTotal =
            Number(item.qty || 0) * Number(item.unit_price_php || 0) ||
            Number(ticket.total_amount || 0);
          const existing = byKey.get(key);
          if (existing) {
            existing.qty += item.qty;
            existing.lineTotalPhp += lineTotal;
          } else {
            byKey.set(key, {
              sku_id: item.sku_id,
              name: item.name,
              qty: item.qty,
              unitPricePhp: item.unit_price_php || lineTotal,
              lineTotalPhp: lineTotal,
            });
          }
        }
      } else if (ticket.total_amount > 0) {
        const key = `ticket-${ticket.id}`;
        byKey.set(key, {
          sku_id: key,
          name: ticket.notes || 'Delivered Order',
          qty: 1,
          unitPricePhp: ticket.total_amount,
          lineTotalPhp: ticket.total_amount,
        });
      }
    }

    const unsettledItems = Array.from(byKey.values());
    const hasLocalSettled = Boolean(settledTabs[focusedBooth.code]);
    const hasPriorSettlement = hasLocalSettled;
    const baseSpend = hasPriorSettlement ? 0 : focusedBooth.baseSpendPhp;
    const directBookingSpend = liveDrinkTotalsByBookingId[focusedBooth.id];
    const ticketsSpend =
      directBookingSpend !== undefined
        ? directBookingSpend
        : liveBookingTickets.reduce((sum, t) => sum + Number(t.total_amount || 0), 0);
    const grossOrderedPhp = baseSpend + ticketsSpend;

    const boothComps = compRequests.filter(
      (r) => normalizeBoothCode(r.tableCode) === focusedCodeNorm
    );
    const approvedComps = boothComps.filter((r) => r.status === 'approved');
    const pendingComps = boothComps.filter((r) => r.status === 'pending');
    const approvedCompPhp = approvedComps.reduce(
      (sum, r) => sum + Math.max(0, r.discountAmountPhp),
      0
    );

    const netOrderedPhp = Math.max(0, grossOrderedPhp - approvedCompPhp);
    const minSpendPhp = focusedBooth.minSpendPhp;
    const depositPhp = hasPriorSettlement ? 0 : focusedBooth.depositPhp;

    const minSpendRemainingPhp = Math.max(0, minSpendPhp - netOrderedPhp);
    const minSpendPct =
      minSpendPhp <= 0 ? 100 : Math.min(100, Math.round((netOrderedPhp / minSpendPhp) * 100));

    const remainingBalanceDue = hasLocalSettled
      ? 0
      : Math.max(0, Math.max(minSpendPhp, grossOrderedPhp) - approvedCompPhp - depositPhp);

    return {
      unsettledItems,
      hasPriorSettlement,
      baseSpend,
      grossOrderedPhp,
      approvedComps,
      pendingComps,
      approvedCompPhp,
      netOrderedPhp,
      minSpendPhp,
      depositPhp,
      minSpendRemainingPhp,
      minSpendPct,
      remainingBalanceDue,
    };
  }, [
    compRequests,
    focusedBooth,
    focusedCodeNorm,
    liveDrinkTicketsByBookingId,
    liveDrinkTotalsByBookingId,
    settledTabs,
    tickets,
  ]);

  const filteredCatalog = useMemo(() => {
    const query = menuSearch.trim().toLowerCase();
    return menuCatalog.filter((item) => {
      if (selectedCategory !== 'all' && item.category !== selectedCategory) return false;
      if (!query) return true;
      if (item.name.toLowerCase().includes(query) || item.shortName.toLowerCase().includes(query)) {
        return true;
      }
      if (item.variants?.some((v) => v.toLowerCase().includes(query))) {
        return true;
      }
      return false;
    });
  }, [menuCatalog, menuSearch, selectedCategory]);

  const cartItems = useMemo<DrinkTicketItem[]>(() => {
    const resolved: DrinkTicketItem[] = [];
    for (const [cartKey, qty] of Object.entries(cart)) {
      if (!qty || qty <= 0) continue;
      const line = resolveCartLineItem(cartKey, qty, menuCatalog);
      if (line) resolved.push(line);
    }
    return resolved;
  }, [cart, menuCatalog]);

  const totalQtyByBaseSlug = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const [cartKey, qty] of Object.entries(cart)) {
      if (!qty || qty <= 0) continue;
      const { baseSlug } = parseCartSkuKey(cartKey);
      counts[baseSlug] = (counts[baseSlug] ?? 0) + qty;
    }
    return counts;
  }, [cart]);

  const cartCount = useMemo(() => cartItems.reduce((sum, i) => sum + i.qty, 0), [cartItems]);
  const cartTotalPhp = useMemo(
    () => cartItems.reduce((sum, i) => sum + i.qty * i.unit_price_php, 0),
    [cartItems]
  );

  // Keyboard arrow shortcuts for desktop booth cycling when peeked
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (drawerSnap !== 'peek') return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key === 'ArrowRight') {
        cycleBooth(1);
      } else if (e.key === 'ArrowLeft') {
        cycleBooth(-1);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [cycleBooth, drawerSnap]);

  // Unified Pointer (mouse + touch) 2D Axis-Locked Drag & Horizontal Booth Swipe Handlers
  const handleDrawerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement)?.closest('button[data-no-drawer-drag="true"]')) {
      return;
    }
    const stageHeight = stageRef.current?.clientHeight || 580;
    const maxTranslateY = Math.max(180, stageHeight - DRAWER_PEEK_HEIGHT);
    const baseTranslateY = drawerSnap === 'peek' ? maxTranslateY : 0;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      baseTranslateY,
      maxTranslateY,
      axis: 'undecided',
      moved: false,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic capture failures
    }
  };

  const handleDrawerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;

    if (drag.axis === 'undecided') {
      if (Math.abs(dx) <= 8 && Math.abs(dy) <= 8) return;
      if (singleTapTimerRef.current) {
        clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      if (Math.abs(dx) > Math.abs(dy) && booths.length > 1 && drawerSnap !== 'overview') {
        drag.axis = 'horizontal';
      } else {
        drag.axis = 'vertical';
      }
      drag.moved = true;
    }

    if (drag.axis === 'horizontal') {
      const clampedX = Math.max(-160, Math.min(160, dx));
      setHorizontalSwipeX(clampedX);
    } else if (drag.axis === 'vertical') {
      const nextY = Math.max(0, Math.min(drag.maxTranslateY, drag.baseTranslateY + dy));
      setDrawerDragY(nextY);
    }
  };

  const handleDrawerPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const { axis, moved, maxTranslateY } = drag;
    const isCancel = e.type === 'pointercancel';
    dragRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }

    setDrawerDragY(null);
    setHorizontalSwipeX(0);

    if (moved) {
      // Suppress any trailing desktop mouse click event after a drag release
      suppressNextClickUntilRef.current = Date.now() + 260;
      lastHeaderTapAtRef.current = 0;
    }

    if (isCancel) {
      return;
    }

    if (!moved) {
      // Pure tap/click handled via onClick/onDoubleClick so horizontal drags never accidentally expand
      return;
    }

    if (axis === 'horizontal') {
      if (dx < -40) {
        cycleBooth(1);
      } else if (dx > 40) {
        cycleBooth(-1);
      }
      return;
    }

    const threshold = Math.min(64, maxTranslateY * 0.18);
    if (drawerSnap === 'expanded' || drawerSnap === 'overview') {
      setDrawerSnap(dy > threshold ? 'peek' : drawerSnap);
    } else {
      if (dy < -threshold) {
        setDrawerSubView('tab');
        setDrawerSnap('expanded');
      } else {
        setDrawerSnap('peek');
      }
    }
  };

  const openOverviewGrid = useCallback(() => {
    if (singleTapTimerRef.current) {
      clearTimeout(singleTapTimerRef.current);
      singleTapTimerRef.current = null;
    }
    lastHeaderTapAtRef.current = 0;
    setDrawerSnap('overview');
  }, []);

  const handleDrawerHeaderClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement)?.closest('button[data-no-drawer-drag="true"]')) {
      return;
    }
    if (Date.now() < suppressNextClickUntilRef.current) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    if (drawerSnap !== 'peek') {
      if (singleTapTimerRef.current) {
        clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      lastHeaderTapAtRef.current = 0;
      setDrawerSnap('peek');
      return;
    }

    const now = Date.now();
    if (now - lastHeaderTapAtRef.current <= 300) {
      // Double-tap / double-click detected on peeked booth drawer -> open All VIP Tables overview grid
      openOverviewGrid();
      return;
    }

    lastHeaderTapAtRef.current = now;
    if (singleTapTimerRef.current) {
      clearTimeout(singleTapTimerRef.current);
    }
    singleTapTimerRef.current = setTimeout(() => {
      singleTapTimerRef.current = null;
      lastHeaderTapAtRef.current = 0;
      setDrawerSubView('tab');
      setDrawerSnap('expanded');
    }, 260);
  };

  const handleDrawerHeaderDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement)?.closest('button[data-no-drawer-drag="true"]')) {
      return;
    }
    if (Date.now() < suppressNextClickUntilRef.current) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    openOverviewGrid();
  };

  const handleSelectOverviewBooth = (code: string) => {
    onSelectBooth(code);
    setDrawerSnap('peek');
  };

  // macOS two-finger trackpad horizontal swipe support with 350ms cooldown
  const handleDrawerWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (drawerSnap === 'overview' || booths.length <= 1) return;
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    if (Math.abs(e.deltaX) <= 25) return;

    e.stopPropagation();
    const now = Date.now();
    if (now < wheelCooldownUntilRef.current) return;
    wheelCooldownUntilRef.current = now + 350;

    if (e.deltaX > 0) {
      cycleBooth(1);
    } else {
      cycleBooth(-1);
    }
  };

  const cancelClockOutHold = useCallback(() => {
    if (longPressThresholdTimerRef.current) {
      clearTimeout(longPressThresholdTimerRef.current);
      longPressThresholdTimerRef.current = null;
    }
    if (clockOutRafRef.current !== null) {
      cancelAnimationFrame(clockOutRafRef.current);
      clockOutRafRef.current = null;
    }
    clockOutStartMsRef.current = null;
    if (!clockOutCompletedRef.current) {
      setClockOutPhase('idle');
      setClockOutProgress(0);
    }
  }, []);

  const handleOrbPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!isClockedIn || !onUniversalOrbClockOut || clockOutPhase === 'done_flash' || isOrbBusy) {
      return;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    clockOutCompletedRef.current = false;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic capture failures
    }

    if (longPressThresholdTimerRef.current) {
      clearTimeout(longPressThresholdTimerRef.current);
    }

    // Differentiate Quick Tap (< 350ms) vs. Long-Press Clock Out (>= 350ms)
    longPressThresholdTimerRef.current = setTimeout(() => {
      longPressThresholdTimerRef.current = null;
      suppressOrbTapUntilRef.current = Date.now() + 6000;
      setClockOutPhase('holding');
      clockOutStartMsRef.current = performance.now();

      const tick = (now: number) => {
        if (clockOutStartMsRef.current === null) return;
        const elapsed = now - clockOutStartMsRef.current;
        const progress = Math.min(1, elapsed / CLOCK_OUT_COUNTDOWN_MS);
        setClockOutProgress(progress);

        if (progress >= 1) {
          clockOutCompletedRef.current = true;
          clockOutRafRef.current = null;
          clockOutStartMsRef.current = null;
          const nowDate = new Date();
          setClockedOutAtLabel(
            nowDate.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
          );
          setClockOutPhase('done_flash');

          const nowIso = nowDate.toISOString();
          if (clockOutFinishTimerRef.current) clearTimeout(clockOutFinishTimerRef.current);
          clockOutFinishTimerRef.current = setTimeout(() => {
            onUniversalOrbClockOut(nowIso);
          }, 1250);
          return;
        }

        clockOutRafRef.current = requestAnimationFrame(tick);
      };

      clockOutRafRef.current = requestAnimationFrame(tick);
    }, LONG_PRESS_THRESHOLD_MS);
  };

  const handleOrbPointerEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }

    const wasHoldingClockOut = clockOutPhase === 'holding';
    if (!clockOutCompletedRef.current) {
      cancelClockOutHold();
      if (wasHoldingClockOut) {
        // Suppress trailing click event after releasing a long-press hold early
        suppressOrbTapUntilRef.current = Date.now() + 260;
      }
    }
  };

  const handleOrbPress = async () => {
    if (clockOutPhase !== 'idle' || Date.now() < suppressOrbTapUntilRef.current) {
      return;
    }

    // Discreet 10-tap silent security trigger (10 taps within 3s, resetting if >600ms pause)
    if (focusedBooth) {
      const now = Date.now();
      const prev = silentTapTimestampsRef.current;
      const lastTap = prev[prev.length - 1];
      if (lastTap !== undefined && now - lastTap > 600) {
        silentTapTimestampsRef.current = [now];
      } else {
        const recent = prev.filter((t) => now - t <= 3000);
        recent.push(now);
        silentTapTimestampsRef.current = recent;
        if (recent.length >= 10) {
          silentTapTimestampsRef.current = [];
          void triggerSilentSecurityAlert(focusedBooth);
          return;
        }
      }
    }

    if (heroAction.kind === 'guest_page') {
      onSelectBooth(heroAction.boothCode);
      await onAcknowledgePage(heroAction.page);
      return;
    }
    if (heroAction.kind === 'pickup_ready') {
      onSelectBooth(heroAction.boothCode);
      await onConfirmPickup(heroAction.ticket);
      return;
    }
    if (heroAction.kind === 'in_transit') {
      onSelectBooth(heroAction.boothCode);
      await onMarkDelivered(heroAction.ticket);
      return;
    }
    if (heroAction.kind === 'pouring' || heroAction.kind === 'order_sent') {
      // Allow tapping Order Sent / Bar Pouring orb to open Drink Menu (or Live Tab when bar is closed)
      setDrawerSubView(barClosed ? 'tab' : 'menu');
      setDrawerSnap('expanded');
      return;
    }
    // Priority 5: Idle ADD DRINK -> Expand drawer into Menu (or Live Tab / Bill Out when Bar Closed)
    setDrawerSubView(barClosed ? 'tab' : 'menu');
    setDrawerSnap('expanded');
  };

  const handleSendToBarAndCollapse = async () => {
    const ok = await onSendToBar();
    if (ok) {
      if (focusedBooth?.code) {
        void recordTableFirstOrderAck({ tableCode: focusedBooth.code });
      }
      setDrawerSnap('peek');
    }
  };

  const focusedSettledRecord = focusedBooth ? settledTabs[focusedBooth.code] || null : null;

  const isDraggingVertical = drawerDragY !== null;
  const isDraggingHorizontal = horizontalSwipeX !== 0;
  const isOverviewOpen = drawerSnap === 'overview';
  const drawerTransform = isDraggingVertical
    ? `translate3d(0, ${drawerDragY.toFixed(1)}px, 0)`
    : drawerSnap === 'peek'
      ? `translate3d(0, calc(100% - ${DRAWER_PEEK_HEIGHT}px), 0)`
      : 'translate3d(0, 0, 0)';

  const isOrbBusy =
    (heroAction.kind === 'guest_page' && acknowledgingPageId === heroAction.page.id) ||
    ((heroAction.kind === 'pickup_ready' || heroAction.kind === 'in_transit') && confirmingPickup);

  const activePageVisual =
    heroAction.kind === 'guest_page'
      ? getTablePageVisual(heroAction.page.request_type ?? heroAction.page.kind)
      : null;

  const isFocusedSecurityAlertActive = Boolean(
    focusedBooth &&
      securityAlertActiveByBooth[normalizeBoothCode(focusedBooth.code)] &&
      clockOutPhase === 'idle'
  );
  const orbSubText = useMemo(() => {
    if (isFocusedSecurityAlertActive && focusedBooth) {
      return `${focusedBooth.code} • SECURITY ALERTED`;
    }
    if (heroAction.kind === 'guest_page') {
      const guest = heroAction.page.guest_name?.trim();
      const hasNamedGuest = Boolean(guest && guest.toLowerCase() !== 'vip guest');
      return hasNamedGuest ? `${guest} • TAP TO ACKNOWLEDGE` : 'TAP TO ACKNOWLEDGE';
    }
    if (heroAction.kind === 'pickup_ready') {
      return `${heroAction.boothCode} • ${summarizeTicketItems(heroAction.ticket)}`;
    }
    if (heroAction.kind === 'in_transit') {
      return `${heroAction.boothCode} • ${summarizeTicketItems(heroAction.ticket)}`;
    }
    if (heroAction.kind === 'pouring') {
      return `${heroAction.boothCode} • BAR CONFIRMED & POURING`;
    }
    if (heroAction.kind === 'order_sent') {
      return heroAction.ticket.status === 'cached'
        ? `${heroAction.boothCode} • CACHED OFFLINE`
        : `${heroAction.boothCode} • WAITING FOR BAR`;
    }
    if (barClosed) {
      return `${heroAction.boothCode} • TAP TO REVIEW & BILL OUT`;
    }
    if (shiftStatus === 'LAST_CALL' && lastCallCountdownLabel) {
      return `LAST CALL • ${lastCallCountdownLabel}`;
    }
    if (hasNoAssignedTables) {
      return 'Waiting for check-ins or assignments';
    }
    return `TAP TO ORDER FOR ${heroAction.boothCode}`;
  }, [
    barClosed,
    focusedBooth,
    hasNoAssignedTables,
    heroAction,
    isFocusedSecurityAlertActive,
    lastCallCountdownLabel,
    shiftStatus,
  ]);

  const orbHeadline = useMemo(() => {
    if (heroAction.kind === 'guest_page') {
      const visual = getTablePageVisual(heroAction.page.request_type ?? heroAction.page.kind);
      return `${heroAction.boothCode} • ${visual.headlineSuffix}`;
    }
    if (heroAction.kind === 'pickup_ready') return 'PICK UP ORDER';
    if (heroAction.kind === 'in_transit') return 'MARK DELIVERED';
    if (heroAction.kind === 'pouring') return 'BAR POURING';
    if (heroAction.kind === 'order_sent') return 'ORDER SENT';
    if (barClosed) return 'BAR CLOSED';
    if (hasNoAssignedTables) return 'NO TABLES ASSIGNED';
    return 'ADD DRINK';
  }, [barClosed, hasNoAssignedTables, heroAction]);

  const isClockOutHolding = clockOutPhase === 'holding';
  const isClockOutDone = clockOutPhase === 'done_flash';
  const isClockOutOverride = isClockOutHolding || isClockOutDone;
  const clockOutCountdownDigit = Math.max(
    1,
    Math.min(3, Math.ceil((1 - clockOutProgress) * 3))
  );
  const clockOutDashOffset = CLOCK_OUT_RING_CIRCUMFERENCE * (1 - clockOutProgress);
  const isPouringOrb = heroAction.kind === 'pouring' && !isClockOutOverride;
  const isLastCallOrb =
    shiftStatus === 'LAST_CALL' && !isClockOutOverride && heroAction.kind === 'idle_add_drink';
  const lastCallShadedDeg = useMemo(() => {
    if (!isLastCallOrb) return 0;
    const startMs = lastCallStartedAt ? new Date(lastCallStartedAt).getTime() : 0;
    const endMs = lastCallEndsAt ? new Date(lastCallEndsAt).getTime() : 0;
    const totalMs =
      Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs
        ? endMs - startMs
        : 30 * 60 * 1000;
    const elapsedMs = Math.max(0, totalMs - Math.max(0, lastCallRemainingMs));
    return Math.max(0, Math.min(360, (elapsedMs / totalMs) * 360));
  }, [isLastCallOrb, lastCallEndsAt, lastCallRemainingMs, lastCallStartedAt]);
  const isFocusedOwners = Boolean(
    focusedBooth && normalizeBoothCode(focusedBooth.code) === "OWNER'S TABLE"
  );
  const ownersArcPct = Math.max(0, Math.min(100, focusedTabMetrics.minSpendPct));
  const ownersArcDashOffset = CLOCK_OUT_RING_CIRCUMFERENCE * (1 - ownersArcPct / 100);

  const flipBarRemainingPhp = focusedState.isSettled
    ? 0
    : Math.max(0, focusedTabMetrics.minSpendRemainingPhp);
  const flipBarConsumedPct = useMemo(() => {
    if (focusedState.isSettled) return 100;
    if (focusedTabMetrics.minSpendPhp <= 0) return 0;
    return Math.max(
      0,
      Math.min(100, (focusedTabMetrics.grossOrderedPhp / focusedTabMetrics.minSpendPhp) * 100)
    );
  }, [
    focusedState.isSettled,
    focusedTabMetrics.grossOrderedPhp,
    focusedTabMetrics.minSpendPhp,
  ]);
  const isFlipBarMinimumMet = focusedState.isSettled || flipBarConsumedPct >= 100;
  const frontFaceFillWidthPct = flipBarBeat === 'tab' ? 100 : flipBarConsumedPct;

  // Alternate Live Tab (100% fill) <-> Consumable Meter (consumedPercent% fill) every 3.5s
  useEffect(() => {
    if (drawerSnap !== 'expanded' || drawerSubView !== 'tab') {
      setFlipBarBeat('tab');
      return;
    }
    if (flipBarPaused) return;
    const id = window.setInterval(() => {
      setFlipBarBeat((prev) => (prev === 'tab' ? 'consumable' : 'tab'));
    }, 3500);
    return () => window.clearInterval(id);
  }, [drawerSnap, drawerSubView, flipBarPaused]);

  // Count any other booths with urgent pages or ready pickups so the server has peripheral awareness
  const otherUrgentCount = useMemo(() => {
    let count = 0;
    if (heroAction.kind === 'guest_page' && visiblePendingTablePages.length > 1) {
      count += visiblePendingTablePages.length - 1;
    }
    const readyCount = tickets.filter(
      (t) => isPickupReadyStatus(t.status) && t.items.length > 0
    ).length;
    if (heroAction.kind === 'guest_page') {
      count += readyCount;
    } else if (heroAction.kind === 'pickup_ready' && readyCount > 1) {
      count += readyCount - 1;
    }
    return count;
  }, [heroAction.kind, tickets, visiblePendingTablePages.length]);

  return (
    <div
      ref={stageRef}
      className="relative flex-1 min-h-0 overflow-hidden bg-transparent select-none"
    >
      {/* =================================================================== */}
      {/* LAYER 1: SEAMLESS MIDNIGHT-PURPLE STAGE + SINGLE HERO ACTION ORB    */}
      {/* =================================================================== */}
      <div
        aria-hidden={drawerSnap !== 'peek' && !isDraggingVertical}
        className="absolute inset-0 z-10 flex flex-col items-center justify-center px-5 pb-[148px] text-center bg-transparent"
      >
        <div className="relative flex items-center justify-center">
          {/* Universal Long-Press Clock-Out Perimeter Halos & 3.0s Crimson-Amber SVG Ring */}
          {isClockOutDone ? (
            <>
              {/* Subtle Left-Biased Warm Amber Outer Rim Glow */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute w-48 h-48 rounded-full shadow-[-12px_0_34px_rgba(217,155,78,0.42),0_0_46px_rgba(7,5,15,0.85)]"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute w-[204px] h-[204px] rounded-full bg-[radial-gradient(circle_at_12%_50%,rgba(217,155,78,0.22)_0%,rgba(140,83,25,0.08)_38%,transparent_66%)] blur-md"
              />
            </>
          ) : isClockOutHolding ? (
            <>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute w-[228px] h-[228px] rounded-full bg-[radial-gradient(circle,rgba(244,63,94,0.34)_0%,rgba(245,158,11,0.18)_52%,transparent_74%)] blur-md scale-105 transition-all duration-200"
              />
              <svg
                className="pointer-events-none absolute w-[220px] h-[220px] -rotate-90 z-30 overflow-visible"
                viewBox="0 0 220 220"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="floor-orb-clockout-ring" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#fbbf24" />
                    <stop offset="55%" stopColor="#fb7185" />
                    <stop offset="100%" stopColor="#f43f5e" />
                  </linearGradient>
                </defs>
                <circle
                  cx="110"
                  cy="110"
                  r={CLOCK_OUT_RING_RADIUS}
                  fill="none"
                  stroke="rgba(244, 63, 94, 0.24)"
                  strokeWidth="4"
                />
                <circle
                  cx="110"
                  cy="110"
                  r={CLOCK_OUT_RING_RADIUS}
                  fill="none"
                  stroke="url(#floor-orb-clockout-ring)"
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeDasharray={CLOCK_OUT_RING_CIRCUMFERENCE}
                  strokeDashoffset={clockOutDashOffset}
                  style={{
                    transition: isClockOutHolding ? 'none' : 'stroke-dashoffset 220ms ease-out',
                    filter: 'drop-shadow(0 0 10px rgba(244, 63, 94, 0.78))',
                  }}
                />
              </svg>
            </>
          ) : null}

          {/* Outer Contextual Rings / Halos (Hidden while Long-Press Clock-Out is active) */}
          {!isClockOutOverride && heroAction.kind === 'guest_page' && activePageVisual && (
            <>
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute w-48 h-48 rounded-full border-2 staff-page-sonar ${activePageVisual.sonarOuterClass}`}
              />
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute w-48 h-48 rounded-full border staff-page-sonar ${activePageVisual.sonarMidClass}`}
                style={{ animationDelay: '0.65s' }}
              />
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute w-52 h-52 rounded-full border ${activePageVisual.haloClass}`}
              />
            </>
          )}

          {!isClockOutOverride && heroAction.kind === 'pickup_ready' && (
            <>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute w-48 h-48 rounded-full border-2 border-emerald-400/85 shadow-[0_0_42px_rgba(52,211,153,0.5)] emerald-sonar-ring"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute w-48 h-48 rounded-full border border-teal-300/70 shadow-[0_0_34px_rgba(45,212,191,0.4)] emerald-sonar-ring"
                style={{ animationDelay: '0.6s' }}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute w-52 h-52 rounded-full border border-emerald-400/50 shadow-[0_0_52px_rgba(16,185,129,0.42)]"
              />
            </>
          )}

          {!isClockOutOverride && heroAction.kind === 'in_transit' && (
            <>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute w-48 h-48 rounded-full border-2 border-emerald-400/80 shadow-[0_0_38px_rgba(52,211,153,0.45)] emerald-sonar-ring"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute w-52 h-52 rounded-full border border-emerald-400/45 shadow-[0_0_44px_rgba(52,211,153,0.36)]"
              />
            </>
          )}

          {!isClockOutOverride && heroAction.kind === 'pouring' && (
            <>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute w-52 h-52 rounded-full border border-amber-300/60 shadow-[0_0_38px_rgba(251,191,36,0.36)] amber-halo-breathe"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute w-56 h-56 rounded-full bg-amber-400/10 blur-md amber-halo-breathe"
              />
            </>
          )}

          {!isClockOutOverride && heroAction.kind === 'order_sent' && (
            <>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute w-52 h-52 rounded-full border border-violet-400/65 shadow-[0_0_40px_rgba(139,92,246,0.42)]"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute w-56 h-56 rounded-full bg-violet-500/12 blur-md animate-pulse"
              />
            </>
          )}

          {/* Owner's Table Champagne-Gold Consumable Progress Arc Around Hero Orb */}
          {!isClockOutOverride && isFocusedOwners && (
            <svg
              className="pointer-events-none absolute w-[220px] h-[220px] -rotate-90 z-20 overflow-visible"
              viewBox="0 0 220 220"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="floor-orb-owners-gold-arc" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#C8943E" />
                  <stop offset="55%" stopColor="#E5B869" />
                  <stop offset="100%" stopColor="#F7DC9E" />
                </linearGradient>
              </defs>
              <circle
                cx="110"
                cy="110"
                r={CLOCK_OUT_RING_RADIUS}
                fill="none"
                stroke="rgba(229, 184, 105, 0.24)"
                strokeWidth="3.5"
              />
              <circle
                cx="110"
                cy="110"
                r={CLOCK_OUT_RING_RADIUS}
                fill="none"
                stroke="url(#floor-orb-owners-gold-arc)"
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeDasharray={CLOCK_OUT_RING_CIRCUMFERENCE}
                strokeDashoffset={ownersArcDashOffset}
                style={{
                  transition: 'stroke-dashoffset 420ms cubic-bezier(0.22, 1, 0.36, 1)',
                  filter: 'drop-shadow(0 0 10px rgba(229, 184, 105, 0.65))',
                }}
              />
            </svg>
          )}

          {!isClockOutOverride && heroAction.kind === 'idle_add_drink' && (
            <>
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute w-56 h-56 rounded-full animate-ping ${
                  isFocusedOwners ? 'bg-[#E5B869]/15' : 'bg-purple-500/15'
                }`}
                style={{ animationDuration: '2.9s' }}
              />
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute w-52 h-52 rounded-full border ${
                  isFocusedOwners
                    ? 'border-[#E5B869]/75 shadow-[0_0_52px_rgba(229,184,105,0.42)]'
                    : 'border-purple-400/30 shadow-[0_0_50px_rgba(168,85,247,0.36)]'
                }`}
              />
            </>
          )}

          {/* Hero 192px (w-48 h-48) Circular Action Orb (Tap = Floor Action, Long-Press >= 350ms = Clock Out) */}
          <button
            type="button"
            disabled={isOrbBusy || isClockOutDone}
            onPointerDown={handleOrbPointerDown}
            onPointerUp={handleOrbPointerEnd}
            onPointerLeave={handleOrbPointerEnd}
            onPointerCancel={handleOrbPointerEnd}
            onContextMenu={(e) => e.preventDefault()}
            onClick={() => void handleOrbPress()}
            style={{ touchAction: 'none', userSelect: 'none' }}
            aria-label={
              isClockOutDone
                ? 'Clocked out. Good night.'
                : isClockOutHolding
                  ? `Hold to clock out ${clockOutCountdownDigit}. Release to cancel.`
                  : `${orbHeadline} — ${orbSubText}`
            }
            className={`relative z-10 w-[clamp(160px,42vw,192px)] h-[clamp(160px,42vw,192px)] rounded-full overflow-hidden flex flex-col items-center justify-center gap-1.5 px-4 transition-all duration-300 select-none text-white disabled:opacity-90 cursor-pointer ${
              isClockOutDone
                ? 'bg-[#07050f] shadow-[inset_6px_0_18px_rgba(217,155,78,0.24),0_0_40px_rgba(7,5,15,0.95)]'
                : isClockOutHolding
                  ? 'scale-[0.96] bg-gradient-to-br from-rose-600 via-rose-700 to-amber-700 border-2 border-rose-300/85 shadow-[0_0_56px_rgba(244,63,94,0.52),inset_0_2px_20px_rgba(255,255,255,0.28)]'
                  : isFocusedSecurityAlertActive
                    ? 'animate-pulse bg-gradient-to-br from-red-500 via-red-600 to-rose-700 border-2 border-red-200/90 shadow-[0_0_64px_rgba(239,68,68,0.75),inset_0_2px_20px_rgba(255,255,255,0.3)]'
                    : heroAction.kind === 'guest_page' && activePageVisual
                    ? activePageVisual.orbClass
                    : heroAction.kind === 'pickup_ready'
                      ? 'active:scale-95 bg-gradient-to-br from-emerald-500 via-teal-600 to-emerald-700 border-2 border-emerald-300/85 shadow-[0_0_56px_rgba(16,185,129,0.55),inset_0_2px_18px_rgba(255,255,255,0.3)]'
                      : heroAction.kind === 'in_transit'
                        ? 'active:scale-95 bg-gradient-to-br from-violet-500 via-purple-600 to-emerald-600 border-2 border-emerald-400/85 shadow-[0_0_48px_rgba(52,211,153,0.48),inset_0_2px_18px_rgba(255,255,255,0.28)]'
                        : heroAction.kind === 'pouring'
                          ? 'active:scale-95 bg-gradient-to-br from-violet-500 via-purple-600 to-fuchsia-600 border-2 border-amber-300/65 shadow-[0_0_40px_rgba(251,191,36,0.36),inset_0_2px_18px_rgba(255,255,255,0.25)]'
                          : heroAction.kind === 'order_sent'
                            ? 'active:scale-95 bg-gradient-to-br from-indigo-600 via-violet-600 to-purple-700 border-2 border-violet-300/65 shadow-[0_0_44px_rgba(139,92,246,0.45),inset_0_2px_18px_rgba(255,255,255,0.25)]'
                            : isFocusedOwners
                              ? 'active:scale-95 bg-gradient-to-br from-[#35240C] via-[#6B4A18] to-[#261907] border-2 border-[#E5B869]/85 shadow-[0_0_56px_rgba(229,184,105,0.45),inset_0_2px_20px_rgba(247,220,158,0.34)] hover:brightness-110'
                              : 'active:scale-95 bg-gradient-to-br from-violet-500 via-purple-600 to-fuchsia-600 border border-purple-200/45 shadow-[0_0_56px_rgba(168,85,247,0.58),inset_0_2px_18px_rgba(255,255,255,0.28)] hover:brightness-110'
            }`}
          >
            {/* Priority 4 Interior: Concave Meniscus Champagne-Amber SVG Wave + Clipped Bubbles */}
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 rounded-full overflow-hidden z-[5] bg-transparent transition-opacity duration-500 ${
                isPouringOrb ? 'opacity-100' : 'opacity-0'
              }`}
            >
              <span
                className={`absolute inset-0 bg-transparent ${
                  isPouringOrb ? 'liquid-pour-loop' : 'translate-y-full'
                }`}
              >
                <svg
                  className="liquid-slosh-secondary absolute left-0 -top-[20px] w-[200%] h-[200px] max-w-none bg-transparent"
                  viewBox="0 0 400 200"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient id="staff-champagne-back" x1="0%" y1="100%" x2="0%" y2="0%">
                      <stop offset="0%" stopColor="rgba(245, 158, 11, 0.34)" />
                      <stop offset="58%" stopColor="rgba(251, 191, 36, 0.22)" />
                      <stop offset="100%" stopColor="rgba(252, 211, 77, 0.14)" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M0,26 Q100,40 200,26 Q300,40 400,26 L400,200 L0,200 Z"
                    fill="url(#staff-champagne-back)"
                  />
                </svg>

                <svg
                  className="liquid-slosh-primary absolute left-0 -top-[18px] w-[200%] h-[200px] max-w-none bg-transparent"
                  viewBox="0 0 400 200"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient id="staff-champagne-front" x1="0%" y1="100%" x2="0%" y2="0%">
                      <stop offset="0%" stopColor="rgba(245, 158, 11, 0.48)" />
                      <stop offset="52%" stopColor="rgba(251, 191, 36, 0.32)" />
                      <stop offset="100%" stopColor="rgba(252, 211, 77, 0.2)" />
                    </linearGradient>
                    <clipPath id="staff-champagne-meniscus-clip">
                      <path d="M0,22 Q100,38 200,22 Q300,38 400,22 L400,200 L0,200 Z" />
                    </clipPath>
                  </defs>

                  <path
                    d="M0,22 Q100,38 200,22 Q300,38 400,22 L400,200 L0,200 Z"
                    fill="url(#staff-champagne-front)"
                  />
                  <path
                    d="M0,22 Q100,38 200,22 Q300,38 400,22"
                    fill="none"
                    stroke="rgba(254, 243, 199, 0.42)"
                    strokeWidth="1.6"
                  />

                  {isPouringOrb && (
                    <g clipPath="url(#staff-champagne-meniscus-clip)">
                      {MENISCUS_FIZZ_CLUSTERS.map((fizz, idx) => (
                        <circle
                          key={`staff-fizz-${idx}`}
                          cx={fizz.x}
                          cy={fizz.y}
                          r={fizz.r}
                          fill="rgba(254, 243, 199, 0.72)"
                          className="champagne-fizz"
                          style={{
                            transformBox: 'fill-box',
                            transformOrigin: 'center',
                            animationDuration: `${fizz.durationSec}s`,
                            animationDelay: `${fizz.delaySec}s`,
                          }}
                        />
                      ))}
                      {CHAMPAGNE_BUBBLES.map((b, idx) => (
                        <circle
                          key={`staff-bubble-${idx}`}
                          cx={b.x}
                          cy={b.startY}
                          r={b.r}
                          fill="rgba(253, 230, 138, 0.65)"
                          className="champagne-bubble"
                          style={
                            {
                              transformBox: 'fill-box',
                              transformOrigin: 'center',
                              animationDuration: `${b.durationSec}s`,
                              animationDelay: `${b.delaySec}s`,
                              '--bubble-drift': `${b.driftPx}px`,
                            } as React.CSSProperties
                          }
                        />
                      ))}
                    </g>
                  )}
                </svg>
              </span>
            </span>

            {/* Last Call Radial/Conic Closing Circular Shading Sweep (z-10) */}
            {isLastCallOrb && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-full z-10"
                style={{
                  background: `conic-gradient(rgba(9, 5, 18, 0.58) 0deg, rgba(9, 5, 18, 0.58) ${lastCallShadedDeg.toFixed(1)}deg, transparent ${lastCallShadedDeg.toFixed(1)}deg, transparent 360deg)`,
                }}
              />
            )}

            {/* Crisp White Foreground Content (z-20) */}
            {isClockOutDone ? (
              <>
                {/* Astronomical Waning Crescent Moon Hugging Left Inner Rim (~11 o'clock to ~7 o'clock) */}
                <svg
                  viewBox="0 0 192 192"
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 w-full h-full z-[6]"
                >
                  <defs>
                    <clipPath id="nix-lunar-sphere">
                      <circle cx="96" cy="96" r="95" />
                    </clipPath>
                    <linearGradient id="nix-lunar-lit" x1="0%" y1="12%" x2="45%" y2="88%">
                      <stop offset="0%" stopColor="#E6AF65" />
                      <stop offset="45%" stopColor="#D99B4E" />
                      <stop offset="100%" stopColor="#8C5319" />
                    </linearGradient>
                    <linearGradient id="nix-lunar-rim-stroke" x1="0%" y1="50%" x2="100%" y2="50%">
                      <stop offset="0%" stopColor="#F3C67A" stopOpacity="0.82" />
                      <stop offset="28%" stopColor="#D99B4E" stopOpacity="0.4" />
                      <stop offset="68%" stopColor="#8B5CF6" stopOpacity="0.16" />
                      <stop offset="100%" stopColor="#07050F" stopOpacity="0.5" />
                    </linearGradient>
                    <radialGradient id="nix-terminator-shadow" cx="56%" cy="50%" r="54%">
                      <stop offset="0%" stopColor="#07050F" stopOpacity="0.99" />
                      <stop offset="72%" stopColor="#07050F" stopOpacity="0.96" />
                      <stop offset="88%" stopColor="#1B100A" stopOpacity="0.68" />
                      <stop offset="100%" stopColor="#07050F" stopOpacity="0" />
                    </radialGradient>
                    <filter id="nix-terminator-feather" x="-20%" y="-20%" width="140%" height="140%">
                      <feGaussianBlur stdDeviation="7.5" />
                    </filter>
                  </defs>

                  <g clipPath="url(#nix-lunar-sphere)">
                    {/* Deep Obsidian Lunar Void */}
                    <rect x="0" y="0" width="192" height="192" fill="#07050F" />

                    {/* Illuminated Golden-Amber Lunar Surface Underlay (Revealed on Left Rim) */}
                    <circle cx="96" cy="96" r="95" fill="url(#nix-lunar-lit)" />

                    {/* Soft Lunar Mare & Crater Texture Along the Left Crescent Arc */}
                    <g opacity="0.28" fill="#5C340D">
                      <ellipse cx="24" cy="54" rx="14" ry="9" transform="rotate(-22 24 54)" />
                      <circle cx="14" cy="88" r="10" />
                      <ellipse cx="26" cy="118" rx="12" ry="8" transform="rotate(18 26 118)" />
                      <circle cx="38" cy="34" r="6" />
                      <circle cx="18" cy="138" r="7" />
                      <circle cx="32" cy="74" r="4.5" />
                      <circle cx="10" cy="106" r="5" />
                    </g>
                    <g opacity="0.22" fill="#FDE68A">
                      <circle cx="19" cy="68" r="3.5" />
                      <circle cx="13" cy="122" r="2.8" />
                      <circle cx="29" cy="44" r="2.5" />
                      <circle cx="22" cy="146" r="3" />
                    </g>

                    {/* Feathered Terminator Shadow Confining Illumination to Left ~20-25% Rim */}
                    <ellipse
                      cx="125"
                      cy="96"
                      rx="92"
                      ry="110"
                      fill="#07050F"
                      filter="url(#nix-terminator-feather)"
                    />
                    <rect x="38" y="0" width="154" height="192" fill="url(#nix-terminator-shadow)" />
                  </g>

                  {/* Warm Amber Left Rim -> Faint Violet/Dark Right Edge */}
                  <circle
                    cx="96"
                    cy="96"
                    r="95"
                    fill="none"
                    stroke="url(#nix-lunar-rim-stroke)"
                    strokeWidth="2"
                  />
                </svg>

                <div className="relative z-20 flex flex-col items-center justify-center gap-1 pl-3 gm-kpi-fade">
                  <span className="font-display font-extrabold text-[15px] tracking-wide leading-tight text-center text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
                    Clocked Out @{' '}
                    {clockedOutAtLabel ||
                      new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                  </span>
                  <span className="text-[10.5px] font-extrabold uppercase tracking-[0.22em] text-amber-200/80 drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)]">
                    Good night
                  </span>
                </div>
              </>
            ) : isClockOutHolding ? (
              <div className="relative z-20 flex flex-col items-center justify-center gap-1.5 gm-kpi-fade">
                <span
                  key={clockOutCountdownDigit}
                  className="font-display font-extrabold text-5xl leading-none text-white tabular-nums drop-shadow-sm"
                >
                  {clockOutCountdownDigit}
                </span>
                <span className="font-display font-extrabold text-[12px] tracking-wider uppercase leading-tight text-center text-white drop-shadow-sm">
                  HOLD TO CLOCK OUT • {clockOutCountdownDigit}
                </span>
                <span className="text-[9.5px] font-bold uppercase tracking-[0.16em] text-rose-100/90">
                  Release to cancel
                </span>
              </div>
            ) : (
            <div className="relative z-20 flex flex-col items-center justify-center gap-1.5">
              {/* Contextual Icon */}
              <div
                className={`relative flex items-center justify-center ${
                  heroAction.kind === 'in_transit' || heroAction.kind === 'order_sent'
                    ? 'w-14 h-8 overflow-hidden'
                    : 'w-9 h-9'
                }`}
                style={
                  heroAction.kind === 'in_transit' || heroAction.kind === 'order_sent'
                    ? {
                        WebkitMaskImage:
                          'linear-gradient(to right, transparent 0%, black 20%, black 80%, transparent 100%)',
                        maskImage:
                          'linear-gradient(to right, transparent 0%, black 20%, black 80%, transparent 100%)',
                      }
                    : undefined
                }
              >
                {heroAction.kind === 'guest_page' ? (
                  <TablePageIcon
                    requestType={heroAction.page.request_type ?? heroAction.page.kind}
                    className={
                      (activePageVisual?.kind ?? 'call_server') === 'call_server'
                        ? 'staff-bell-alert w-8 h-8 text-white drop-shadow-sm'
                        : 'w-8 h-8 text-white drop-shadow-sm animate-pulse'
                    }
                  />
                ) : heroAction.kind === 'pickup_ready' ? (
                  <svg
                    className="w-8 h-8 text-white drop-shadow-sm"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path d="M5 17h14" />
                    <path d="M6 17a6 6 0 0 1 12 0" />
                    <path d="M12 11V8" />
                    <path d="M10 8h4" />
                    <path d="M3 20h18" />
                  </svg>
                ) : heroAction.kind === 'in_transit' ? (
                  <div className="arrow-glide-loop flex items-center justify-center -space-x-2.5 text-white drop-shadow-sm">
                    <svg
                      className="w-5 h-5 opacity-55"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2.5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path d="m9 6 6 6-6 6" />
                    </svg>
                    <svg
                      className="w-5 h-5 opacity-80"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2.5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path d="m9 6 6 6-6 6" />
                    </svg>
                    <svg
                      className="w-5 h-5 opacity-100"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2.5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path d="m9 6 6 6-6 6" />
                    </svg>
                  </div>
                ) : heroAction.kind === 'pouring' ? (
                  <svg
                    className="w-7 h-7 text-white drop-shadow-sm"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path d="M8 22h8" />
                    <path d="M12 11v11" />
                    <path d="m19 3-7 8-7-8Z" />
                    <path d="M8.5 6.5h7" />
                  </svg>
                ) : heroAction.kind === 'order_sent' ? (
                  <svg
                    className="paper-plane-glide w-7 h-7 text-white drop-shadow-sm"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path d="M22 2 11 13" />
                    <path d="m22 2-7 20-4-9-9-4Z" />
                  </svg>
                ) : (
                  /* Idle ADD DRINK: Crisp Plus-Cocktail Icon */
                  <svg
                    className="w-8 h-8 text-white drop-shadow-sm"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path d="M7 22h7" />
                    <path d="M10.5 11v11" />
                    <path d="m17 3-6.5 8L4 3Z" />
                    <path d="M18.5 11v5" />
                    <path d="M16 13.5h5" />
                  </svg>
                )}
              </div>

              {/* Bold Orb Headline */}
              <span
                className={`font-display font-extrabold tracking-wider uppercase leading-tight text-center text-white drop-shadow-sm max-w-[164px] ${
                  heroAction.kind === 'guest_page'
                    ? 'text-[14px]'
                    : heroAction.kind === 'pouring' || heroAction.kind === 'in_transit'
                      ? 'text-[14.5px]'
                      : heroAction.kind === 'pickup_ready'
                        ? 'text-[15.5px]'
                        : 'text-[17px]'
                }`}
              >
                {orbHeadline}
              </span>

              {/* Contextual Sub-Label */}
              <span className="max-w-[154px] text-[9.5px] font-extrabold uppercase tracking-[0.12em] leading-snug text-white/90 line-clamp-2 drop-shadow-sm">
                {orbSubText}
              </span>
            </div>
            )}
          </button>
        </div>

        {/* Subtle Peripheral Indicator (Only when multiple urgent alerts exist or demo simulate ready) */}
        <div className="mt-6 min-h-[28px] flex items-center justify-center gap-2">
          {otherUrgentCount > 0 && (
            <span className="px-3 py-1 rounded-full bg-white/[0.06] border border-purple-400/25 text-[10px] font-bold text-purple-100/85 tabular-nums">
              +{otherUrgentCount} more urgent floor alert{otherUrgentCount > 1 ? 's' : ''}
            </span>
          )}
          {heroAction.kind === 'pouring' && demoMode && (
            <button
              type="button"
              onClick={() => void onSimBarReady(heroAction.ticket.idempotency_key)}
              className="px-3 py-1 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-[10px] font-bold text-emerald-200 transition-colors"
            >
              Demo: Simulate Bar Ready
            </button>
          )}
        </div>
      </div>

      {/* =================================================================== */}
      {/* LAYER 2: GRAB-STYLE SWIPEABLE BOOTH DRAWER (PEEK <-> EXPANDED/GRID) */}
      {/* =================================================================== */}
      <div
        style={{ transform: drawerTransform }}
        onWheel={drawerSnap === 'peek' ? handleDrawerWheel : undefined}
        className={`absolute inset-x-0 top-1 bottom-0 z-20 flex flex-col rounded-t-[28px] border-t border-x overflow-hidden pb-[max(env(safe-area-inset-bottom),12px)] ${
          isFocusedOwners && !isOverviewOpen
            ? 'bg-gradient-to-b from-[#1B140A] via-[#130E08] to-midnight border-[#E5B869]/65 shadow-[0_-18px_52px_rgba(0,0,0,0.85),0_-2px_28px_rgba(229,184,105,0.22)]'
            : 'bg-gradient-to-b from-[#170e2c] via-plum to-midnight border-purple-400/35 shadow-[0_-18px_52px_rgba(0,0,0,0.85),0_-2px_28px_rgba(168,85,247,0.2)]'
        } ${
          isDraggingVertical
            ? 'transition-none'
            : 'transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]'
        }`}
      >
        {/* ALWAYS-VISIBLE GRAB HANDLE + PHYSICAL SLIDING CAROUSEL / OVERVIEW HEADER */}
        <div
          role="region"
          aria-label={
            isOverviewOpen
              ? 'All VIP Tables overview header'
              : `Focused booth ${focusedBooth.code} drawer handle`
          }
          onPointerDown={handleDrawerPointerDown}
          onPointerMove={handleDrawerPointerMove}
          onPointerUp={handleDrawerPointerEnd}
          onPointerCancel={handleDrawerPointerEnd}
          onClick={handleDrawerHeaderClick}
          onDoubleClick={handleDrawerHeaderDoubleClick}
          onWheel={handleDrawerWheel}
          onDragStart={(e) => e.preventDefault()}
          style={{ touchAction: 'none', userSelect: 'none' }}
          className="shrink-0 pt-2.5 pb-3 cursor-grab active:cursor-grabbing select-none overscroll-x-contain"
        >
          {/* Sleek Centered Pill Grab Handle */}
          <div className="flex justify-center pb-2.5">
            <span
              className={`w-10 h-1 rounded-full ${
                isFocusedOwners && !isOverviewOpen ? 'bg-[#E5B869]/60' : 'bg-purple-400/40'
              }`}
              aria-hidden="true"
            />
          </div>

          {isOverviewOpen ? (
            /* OVERVIEW HEADER BAR (SMOOTHLY REVEALED ON DOUBLE-CLICK / DOUBLE-TAP) */
            <div className="px-4 flex items-center justify-between gap-2 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]">
              <div className="min-w-0">
                <h2 className="font-display font-extrabold text-[15px] text-white leading-tight">
                  All VIP Tables
                </h2>
                <p className="text-[11px] text-purple-200/75 font-medium mt-0.5">
                  Tap any booth to focus • {overviewBooths.length} VIP spaces
                </p>
              </div>
              <button
                type="button"
                data-no-drawer-drag="true"
                onClick={(e) => {
                  e.stopPropagation();
                  setDrawerSnap('peek');
                }}
                className="shrink-0 px-3 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-purple-400/30 text-[11px] font-bold text-purple-100 transition-colors"
              >
                Done
              </button>
            </div>
          ) : (
            <>
              {/* PHYSICAL HORIZONTAL SLIDING CARD CAROUSEL VIEWPORT */}
              <div className="w-full overflow-hidden">
                <div
                  style={{
                    transform: `translate3d(calc(-${focusedIndex * 100}% + ${horizontalSwipeX.toFixed(1)}px), 0, 0)`,
                  }}
                  className={`flex w-full will-change-transform ${
                    isDraggingHorizontal
                      ? 'transition-none'
                      : 'transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]'
                  }`}
                >
                  {booths.map((booth) => {
                    const bCode = normalizeBoothCode(booth.code);
                    const bState = boothStateByCode.get(bCode);
                    const badge =
                      bState?.badge ??
                      getBoothStatusBadge(booth, {
                        pendingPage: null,
                        readyTicket: null,
                        pickedUpTicket: null,
                        pouringTicket: null,
                        sentTicket: null,
                        isSettled: false,
                      });
                    const isSettled = bState?.isSettled ?? false;
                    const propTicketsSpent = tickets
                      .filter((t) => {
                        const st = String(t.status || '').toLowerCase();
                        return (
                          Boolean(t.booking_id && String(t.booking_id) === booth.id) &&
                          (st === 'delivered' || st === 'settled')
                        );
                      })
                      .reduce((sum, t) => sum + Number(t.total_amount || 0), 0);
                    const directSpent = liveDrinkTotalsByBookingId[booth.id];
                    const spent = directSpent !== undefined ? directSpent : propTicketsSpent;
                    const minSpend = booth.minSpendPhp;
                    const minRemaining = Math.max(0, minSpend - spent);
                    const minPct =
                      minSpend <= 0 ? 100 : Math.min(100, Math.round((spent / minSpend) * 100));
                    const pendingCompsCount = bState?.pendingCompsCount ?? 0;
                    const isBoothOwners = bCode === "OWNER'S TABLE";

                    return (
                      <div key={booth.code} className="w-full shrink-0 px-4">
                        {/* Row 1: Crown + Booth Name (Left, zero truncation) | Status Pill (Right) */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {isBoothOwners && (
                              <svg
                                className="w-3.5 h-3.5 text-[#E5B869] shrink-0"
                                viewBox="0 0 24 24"
                                fill="currentColor"
                                aria-hidden="true"
                              >
                                <path d="M3 18h18v2H3v-2zm0-2l2-9 4.5 4L12 5l2.5 6L19 7l2 9H3z" />
                              </svg>
                            )}
                            <h2
                              className={`font-display font-extrabold text-[15px] leading-tight whitespace-nowrap ${
                                isBoothOwners ? 'text-[#F7DC9E]' : 'text-white'
                              }`}
                            >
                              {booth.code}
                            </h2>
                          </div>

                          <span
                            className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10px] font-extrabold uppercase tracking-wider ${
                              isBoothOwners && !badge.isUrgent && !isSettled
                                ? 'bg-[#E5B869]/15 text-[#F5D28E] border-[#E5B869]/45'
                                : badge.className
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                isBoothOwners && !badge.isUrgent && !isSettled
                                  ? 'bg-[#E5B869] shadow-[0_0_6px_rgba(229,184,105,0.85)]'
                                  : badge.dotClass
                              }`}
                            />
                            {badge.label}
                          </span>
                        </div>

                        {/* Row 2: Guest Name • Concise Zone Subtitle */}
                        <p
                          className={`text-xs font-medium truncate mt-0.5 ${
                            isBoothOwners ? 'text-[#C8B99E]' : 'text-purple-200/80'
                          }`}
                        >
                          {booth.guestName} • {getZoneDisplayLabel(booth.zone)}
                          {pendingCompsCount > 0 && !isSettled && (
                            <span className="ml-1.5 text-[11px] font-bold text-amber-300">
                              • Pending Comp
                            </span>
                          )}
                        </p>

                        {/* Minimum Spend Progress Bar (Visible on Collapsed Card; Hidden on Expanded Header where Flip Bar takes over) */}
                        <div
                          aria-hidden={drawerSnap === 'expanded'}
                          className={`overflow-hidden transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                            drawerSnap === 'expanded'
                              ? 'max-h-0 opacity-0 mt-0 pointer-events-none'
                              : 'max-h-14 opacity-100 mt-2.5'
                          }`}
                        >
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px] tabular-nums">
                              <span
                                className={`font-semibold ${
                                  isBoothOwners ? 'text-[#F7DC9E]/90' : 'text-purple-200/90'
                                }`}
                              >
                                {spent >= minSpend
                                  ? spent > minSpend
                                    ? `+${formatPhpCurrency(spent - minSpend)} Over Minimum`
                                    : 'Minimum Met'
                                  : `${formatPhpCurrency(minRemaining)} Minimum Remaining`}
                              </span>
                              <span
                                className={`font-semibold ${
                                  isBoothOwners ? 'text-[#E5B869]' : 'text-purple-300/75'
                                }`}
                              >
                                {formatPhpCurrency(spent)} /{' '}
                                {formatPhpCurrency(minSpend)}
                              </span>
                            </div>
                            <div
                              className={`w-full h-1.5 rounded-full bg-midnight/90 overflow-hidden border ${
                                isBoothOwners ? 'border-[#E5B869]/35' : 'border-purple-500/15'
                              }`}
                            >
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${
                                  isSettled || minPct >= 100
                                    ? 'bg-gradient-to-r from-emerald-400 to-teal-300'
                                    : isBoothOwners
                                      ? 'bg-gradient-to-r from-[#C8943E] via-[#E5B869] to-[#F7DC9E]'
                                      : 'bg-gradient-to-r from-violet-500 via-purple-500 to-fuchsia-500'
                                }`}
                                style={{ width: `${minPct}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* STATIONARY HORIZONTAL PAGINATION CONTROLS (< • • • >) */}
              {booths.length > 1 && (
                <div className="mt-2.5 px-4 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    data-no-drawer-drag="true"
                    aria-label="Previous booth"
                    onClick={(e) => {
                      e.stopPropagation();
                      cycleBooth(-1);
                    }}
                    className="w-6 h-6 rounded-full flex items-center justify-center text-purple-300/60 hover:text-white hover:bg-white/10 transition-colors"
                  >
                    <svg
                      className="w-3 h-3"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                    </svg>
                  </button>

                  <div
                    className="flex items-center gap-1.5"
                    role="tablist"
                    aria-label="Active VIP booths"
                  >
                    {booths.map((b, idx) => {
                      const isActive = idx === focusedIndex;
                      const bNorm = normalizeBoothCode(b.code);
                      const bState = boothStateByCode.get(bNorm);
                      const hasUrgent = Boolean(bState?.pendingPage || bState?.readyTicket);
                      const isDotOwners = bNorm === "OWNER'S TABLE";
                      return (
                        <button
                          key={b.code}
                          type="button"
                          role="tab"
                          aria-selected={isActive}
                          aria-label={`Focus booth ${b.code}`}
                          data-no-drawer-drag="true"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectBooth(b.code);
                          }}
                          className={`h-1.5 rounded-full transition-all duration-200 ${
                            isActive
                              ? hasUrgent
                                ? 'w-4 bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]'
                                : isDotOwners
                                  ? 'w-4 bg-[#E5B869] shadow-[0_0_8px_rgba(229,184,105,0.75)]'
                                  : 'w-4 bg-purple-300 shadow-[0_0_8px_rgba(216,180,254,0.6)]'
                              : hasUrgent
                                ? 'w-1.5 bg-fuchsia-400 animate-pulse'
                                : isDotOwners
                                  ? 'w-1.5 bg-[#E5B869]/50 hover:bg-[#E5B869]/80'
                                  : 'w-1.5 bg-white/20 hover:bg-white/40'
                          }`}
                        />
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    data-no-drawer-drag="true"
                    aria-label="Next booth"
                    onClick={(e) => {
                      e.stopPropagation();
                      cycleBooth(1);
                    }}
                    className="w-6 h-6 rounded-full flex items-center justify-center text-purple-300/60 hover:text-white hover:bg-white/10 transition-colors"
                  >
                    <svg
                      className="w-3 h-3"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                    </svg>
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* ================================================================= */}
        {/* EXPANDED BODY: ALL VIP TABLES OVERVIEW GRID OR MENU / LIVE TAB    */}
        {/* ================================================================= */}
        <div
          className={`relative flex-1 min-h-0 flex flex-col border-t overflow-hidden ${
            isFocusedOwners && !isOverviewOpen
              ? 'border-[#E5B869]/25 bg-[#0E0A05]/85'
              : 'border-purple-500/15 bg-midnight/45'
          }`}
        >
          {/* ANIMATED SPATIAL MEZZANINE VIP MINI-MAP (DOUBLE-CLICK / DOUBLE-TAP) */}
          <div
            aria-hidden={!isOverviewOpen}
            className={`absolute inset-0 z-20 flex flex-col bg-[#090612] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              isOverviewOpen
                ? 'opacity-100 scale-100 pointer-events-auto'
                : 'opacity-0 scale-[0.96] pointer-events-none'
            }`}
          >
            {/* Compact Spatial Map Legend Bar */}
            <div className="shrink-0 px-3.5 pt-2.5 pb-1.5 flex items-center justify-between gap-2 text-[9.5px] font-semibold text-purple-200/75">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399]" />
                  Active
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-amber-400" />
                  Held
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-slate-500" />
                  Open
                </span>
              </div>
              {activeServerProfile && (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-purple-500/15 border border-purple-400/30 text-[9px] font-bold text-purple-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-purple-400" />
                  {activeServerProfile.name}&apos;s Section
                </span>
              )}
            </div>

            {/* Interactive Spatial Mezzanine VIP Mini-Map Container */}
            <div className="flex-1 min-h-0 overflow-y-auto thin-scroll px-3 pb-3.5 flex flex-col">
              <div className="relative w-full flex-1 min-h-[468px] rounded-2xl bg-[#090612] border border-purple-500/20 overflow-hidden shadow-[inset_0_0_36px_rgba(88,28,135,0.16)]">
                {/* Non-Interactive Subtle Architectural Guides (SVG Backdrop) */}
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  className="pointer-events-none select-none absolute inset-0 w-full h-full"
                >
                  <defs>
                    <radialGradient id="staffMapDjGlow" cx="42%" cy="8%" r="44%">
                      <stop offset="0%" stopColor="#A855F7" stopOpacity="0.28" />
                      <stop offset="55%" stopColor="#6D28D9" stopOpacity="0.08" />
                      <stop offset="100%" stopColor="#090612" stopOpacity="0" />
                    </radialGradient>
                  </defs>

                  <rect x="0" y="0" width="100" height="58" fill="url(#staffMapDjGlow)" />

                  {/* Subtle Main Floor Architectural Tile Lines */}
                  <g stroke="rgba(255,255,255,0.03)" strokeWidth="0.25">
                    <line x1="22" y1="20" x2="22" y2="86" />
                    <line x1="42" y1="20" x2="42" y2="86" />
                    <line x1="3" y1="42" x2="59" y2="42" />
                    <line x1="3" y1="62" x2="59" y2="62" />
                  </g>

                  {/* Mezzanine Vertical Walkway Borders (Gold Left Rail + Neon Violet Booth Edge) */}
                  <line
                    x1="59.5"
                    y1="19"
                    x2="59.5"
                    y2="87"
                    stroke="rgba(251,191,36,0.36)"
                    strokeWidth="0.45"
                  />
                  <line
                    x1="66.5"
                    y1="18.5"
                    x2="66.5"
                    y2="82.5"
                    stroke="rgba(192,132,252,0.42)"
                    strokeWidth="0.55"
                  />

                  {/* Bottom Walk Way Top Border */}
                  <line
                    x1="24"
                    y1="87"
                    x2="59.5"
                    y2="87"
                    stroke="rgba(251,191,36,0.3)"
                    strokeWidth="0.4"
                  />
                </svg>

                {/* LANDMARK: DJ BOOTH (Top-Center with Neon Violet Accent Line) */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none select-none absolute left-[40.5%] top-[2.8%] w-[11.5%] h-[13.5%] rounded-b-xl rounded-t-md bg-[#130A26] border border-purple-500/45 shadow-[0_0_20px_rgba(168,85,247,0.28)] flex flex-col items-center justify-between py-1.5 overflow-hidden"
                >
                  <span className="w-[82%] h-[2px] rounded-full bg-fuchsia-400 shadow-[0_0_8px_#e879f9]" />
                  <span className="font-display font-extrabold text-[10px] tracking-[0.2em] text-purple-200/90 leading-none">
                    DJ
                  </span>
                  <span className="w-[70%] h-[2px] rounded-full bg-violet-400 shadow-[0_0_8px_#a78bfa]" />
                </div>

                {/* LANDMARK: FEMALE CR (Top-Right Corner) */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none select-none absolute left-[83%] top-[2.8%] w-[14.5%] h-[12%] rounded-lg bg-[#100A1F]/90 border border-white/[0.07] flex items-center justify-center px-1 text-center"
                >
                  <span className="text-[7.5px] font-bold uppercase tracking-wider text-slate-400/75 leading-tight">
                    Female CR
                  </span>
                </div>

                {/* LANDMARK: INTERPOL DANCEFLOOR WATERMARK */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none select-none absolute left-[4%] top-[44%] w-[54%] flex flex-col items-center justify-center text-center"
                >
                  <img
                    src="/interpol-logo.png"
                    alt="Interpol"
                    className="w-32 sm:w-40 h-auto object-contain opacity-35 pointer-events-none select-none"
                  />
                </div>

                {/* LANDMARK: MEZZANINE WALKWAY LABEL */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none select-none absolute left-[59.5%] top-[21%] w-[7%] h-[61%] flex items-center justify-center"
                >
                  <span className="[writing-mode:vertical-rl] text-[8.5px] font-extrabold uppercase tracking-[0.3em] text-purple-200/45">
                    MEZZANINE
                  </span>
                </div>

                {/* LANDMARK: STAIRS (Bottom-Left) */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none select-none absolute left-[3%] top-[76.5%] w-[19%] h-[20.5%] rounded-xl bg-[#110B20]/90 border border-amber-400/20 flex flex-col justify-between p-1.5 overflow-hidden"
                >
                  <div className="space-y-1.5 pt-0.5">
                    {[0, 1, 2, 3].map((step) => (
                      <div key={step} className="w-full h-[1px] bg-white/12" />
                    ))}
                  </div>
                  <span className="text-center text-[8px] font-extrabold uppercase tracking-[0.16em] text-slate-300/70">
                    STAIRS
                  </span>
                </div>

                {/* LANDMARK: WALK WAY (Bottom Corridor) */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none select-none absolute left-[24%] top-[88.5%] w-[36%] h-[8%] flex items-center justify-center"
                >
                  <span className="text-[8.5px] font-extrabold uppercase tracking-[0.24em] text-slate-300/50">
                    WALK WAY
                  </span>
                </div>

                {/* LANDMARK: BAR (Lower-Right) */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none select-none absolute left-[68.5%] top-[84.5%] w-[16%] h-[12%] rounded-lg bg-[#150E26]/95 border border-amber-400/35 flex items-center justify-center"
                >
                  <span className="text-[8.5px] font-extrabold uppercase tracking-[0.18em] text-amber-200/80">
                    BAR
                  </span>
                </div>

                {/* LANDMARK: MALE CR (Bottom-Right Corner) */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none select-none absolute left-[86%] top-[85.5%] w-[11%] h-[11%] rounded-lg bg-[#100A1F]/90 border border-white/[0.07] flex items-center justify-center px-0.5 text-center"
                >
                  <span className="text-[7px] font-bold uppercase tracking-wide text-slate-400/75 leading-tight">
                    Male CR
                  </span>
                </div>

                {/* 7 CLICKABLE MEZZANINE VIP BOOTH ZONES (EXACT SPATIAL POSITIONS) */}
                {INTERPOL_MEZZANINE_VIP_BOOTHS.map((spec) => {
                  const booth = overviewBoothByCode.get(spec.code);
                  if (!booth) return null;

                  const bCode = normalizeBoothCode(booth.code);
                  const isFocused = bCode === focusedCodeNorm;
                  const bState = boothStateByCode.get(bCode);
                  const isSettled = bState?.isSettled ?? false;
                  const hasPendingPage = Boolean(bState?.pendingPage);
                  const hasReadyPickup = Boolean(bState?.readyTicket);
                  const minPct = Math.max(0, Math.min(100, bState?.minSpendPct ?? booth.pct));
                  const balanceDue = bState?.remainingBalanceDue ?? 0;

                  const assignedServer = getAssignedServerForBooth(bCode, floorAssignments);
                  const isAssignedToActiveServer =
                    !activeServerProfile || assignedServer.key === activeServerProfile.key;

                  const isOpenBooth =
                    booth.status === 'available' &&
                    !isSettled &&
                    !hasPendingPage &&
                    booth.currentSpendPhp === 0;
                  const isHeldBooth = booth.status === 'held' && !isSettled;

                  // Exact spatial percentage boxes matching Interpol's Mezzanine blueprint:
                  // Generous top-left width for OWNER'S TABLE so title + crown + dot never clips
                  const boxStyle: React.CSSProperties =
                    spec.code === "OWNER'S TABLE"
                      ? { left: '2.5%', top: '2.8%', width: '36.5%', height: '14.2%' }
                      : spec.code === 'VVIP 1'
                        ? { left: '53.5%', top: '2.8%', width: '28%', height: '14.2%' }
                        : {
                            left: '68%',
                            top: `${spec.yPercent - 5.9}%`,
                            width: '29.5%',
                            height: '11.9%',
                          };

                  const pendingPageVisual = bState?.pendingPage
                    ? getTablePageVisual(bState.pendingPage.request_type ?? bState.pendingPage.kind)
                    : null;

                  const statusDotClass = pendingPageVisual
                    ? pendingPageVisual.dotClass
                    : hasReadyPickup
                      ? 'bg-emerald-300 animate-ping'
                      : isHeldBooth
                        ? 'bg-amber-400'
                        : isOpenBooth
                          ? 'bg-slate-400/75'
                          : 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.85)]';

                  const guestDisplay =
                    isOpenBooth || booth.guestName.toLowerCase().startsWith('open')
                      ? 'Open'
                      : booth.guestName;

                  const isOwners = spec.code === "OWNER'S TABLE";
                  const telemetryLabel = isSettled
                    ? '₱0 due'
                    : isOpenBooth
                      ? `${formatCompactMinK(booth.minSpendPhp)} min`
                      : `${formatPhpCurrency(balanceDue)} due`;

                  return (
                    <button
                      key={spec.code}
                      type="button"
                      style={boxStyle}
                      onClick={() => handleSelectOverviewBooth(booth.code)}
                      aria-label={`${spec.name} — ${guestDisplay}, ${telemetryLabel}`}
                      className={`group absolute overflow-hidden rounded-xl px-2 pt-1.5 pb-2 border text-left flex flex-col justify-between transition-all duration-200 active:scale-[0.97] ${
                        isOwners
                          ? isFocused
                            ? 'z-20 bg-[#1B1409] border-[#E5B869] ring-2 ring-[#F5D28E]/80 shadow-[0_0_26px_rgba(229,184,105,0.48)]'
                            : hasPendingPage
                              ? 'z-10 bg-[#1F140B] border-fuchsia-400/80 shadow-[0_0_22px_rgba(229,184,105,0.34),0_0_16px_rgba(232,121,249,0.3)]'
                              : 'z-10 bg-[#161108] border-[#E5B869]/80 shadow-[0_0_22px_rgba(229,184,105,0.28)] hover:border-[#F5D28E]'
                          : isFocused
                            ? 'z-20 bg-[#1B1036] border-amber-300/85 ring-2 ring-purple-400/75 shadow-[0_0_24px_rgba(168,85,247,0.45),0_0_16px_rgba(251,191,36,0.3)]'
                            : hasPendingPage
                              ? 'z-10 bg-fuchsia-950/60 border-fuchsia-400/75 shadow-[0_0_18px_rgba(232,121,249,0.32)]'
                              : isAssignedToActiveServer
                                ? 'z-10 bg-[#140C29]/95 border-purple-400/40 hover:border-purple-300/70'
                                : 'z-10 bg-[#0E091C]/90 border-white/[0.11] opacity-80 hover:opacity-100 hover:border-purple-400/45'
                      }`}
                    >
                      {/* Row 1: Full Table Title (Zero Truncation) + Single Glowing Status Dot */}
                      <div className="flex items-center justify-between gap-1.5 w-full">
                        <span
                          className={`inline-flex items-center gap-1 font-display font-bold text-[11px] tracking-tight whitespace-nowrap leading-none ${
                            isOwners ? 'text-[#F7DC9E]' : 'text-white'
                          }`}
                        >
                          {isOwners && (
                            <svg
                              className="w-2.5 h-2.5 text-[#E5B869] shrink-0"
                              viewBox="0 0 24 24"
                              fill="currentColor"
                              aria-hidden="true"
                            >
                              <path d="M3 18h18v2H3v-2zm0-2l2-9 4.5 4L12 5l2.5 6L19 7l2 9H3z" />
                            </svg>
                          )}
                          <span>{spec.code}</span>
                        </span>
                        <span className={`w-2 h-2 rounded-full shrink-0 ${statusDotClass}`} />
                      </div>

                      {/* Row 2: Clean Single-Line Guest Name (or Open) */}
                      <p
                        className={`text-xs font-medium leading-tight truncate ${
                          isOwners
                            ? isOpenBooth
                              ? 'text-[#F5D28E]/65'
                              : 'text-[#F7DC9E]'
                            : isOpenBooth
                              ? 'text-purple-200/55'
                              : 'text-white'
                        }`}
                      >
                        {guestDisplay}
                      </p>

                      {/* Row 3: Financial Summary (₱{due} due or ₱{min}k min) */}
                      <p
                        className={`text-[11px] font-semibold leading-none tabular-nums truncate ${
                          isSettled
                            ? 'text-emerald-300'
                            : isOwners
                              ? 'text-[#F5D28E]'
                              : isHeldBooth
                                ? 'text-amber-200/90'
                                : 'text-purple-200/75'
                        }`}
                      >
                        {telemetryLabel}
                      </p>

                      {/* Flush Bottom Micro-Progress Bar */}
                      <div
                        aria-hidden="true"
                        className="absolute inset-x-0 bottom-0 h-[3px] bg-black/50"
                      >
                        <div
                          className={`h-full transition-all duration-300 ${
                            isSettled || minPct >= 100
                              ? 'bg-gradient-to-r from-emerald-400 to-teal-300'
                              : isOwners
                                ? 'bg-gradient-to-r from-[#C8943E] via-[#E5B869] to-[#F7DC9E]'
                                : isHeldBooth
                                  ? 'bg-gradient-to-r from-amber-400 to-amber-300'
                                  : hasPendingPage
                                    ? 'bg-gradient-to-r from-fuchsia-400 to-purple-400'
                                    : isFocused
                                      ? 'bg-gradient-to-r from-amber-300 via-purple-400 to-fuchsia-400'
                                      : 'bg-gradient-to-r from-violet-500 to-purple-400'
                          }`}
                          style={{ width: `${isOpenBooth ? 0 : Math.max(minPct, 6)}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* SINGLE-BOOTH EXPANDED VIEW (Menu | Live Tab) */}
          <div
            aria-hidden={isOverviewOpen}
            className={`flex-1 min-h-0 flex flex-col overflow-hidden transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              isOverviewOpen
                ? 'opacity-0 scale-[0.97] pointer-events-none'
                : 'opacity-100 scale-100'
            }`}
          >
          {/* Single Full-Width 3D Reversible Flip Bar (Live Tab / Consumable Meter 0deg <-> Menu 180deg) */}
          <div className="shrink-0 px-4 pt-2.5 pb-2">
            <button
              type="button"
              onMouseEnter={() => setFlipBarPaused(true)}
              onMouseLeave={() => setFlipBarPaused(false)}
              onPointerDown={() => setFlipBarPaused(true)}
              onPointerUp={() => setFlipBarPaused(false)}
              onPointerCancel={() => setFlipBarPaused(false)}
              onClick={(e) => {
                e.stopPropagation();
                setFlipBarPaused(false);
                setDrawerSubView((prev) => (prev === 'tab' ? 'menu' : 'tab'));
              }}
              aria-pressed={drawerSubView === 'menu'}
              aria-label={
                drawerSubView === 'tab'
                  ? `Viewing Live Tab (${formatPhpCurrency(focusedTabMetrics.remainingBalanceDue)}), Consumable ${formatPhpCurrency(focusedTabMetrics.grossOrderedPhp)} of ${formatPhpCurrency(focusedTabMetrics.minSpendPhp)}. Tap to flip to Menu.`
                  : `Viewing Menu. Tap to flip back to Live Tab (${formatPhpCurrency(focusedTabMetrics.remainingBalanceDue)}).`
              }
              style={{ perspective: '1000px' }}
              className="w-full h-[46px] rounded-full cursor-pointer select-none block active:scale-[0.985] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400/70"
            >
              <div
                style={{
                  transformStyle: 'preserve-3d',
                  transform: drawerSubView === 'menu' ? 'rotateX(180deg)' : 'rotateX(0deg)',
                }}
                className="relative w-full h-full rounded-full transition-transform duration-500 ease-[cubic-bezier(0.34,1.35,0.64,1)] will-change-transform"
              >
                {/* FRONT FACE (rotateX(0deg) — Unified Track: 100% on Live Tab <-> consumedPercent% Right-to-Left on Consumable) */}
                <div
                  style={{
                    backfaceVisibility: 'hidden',
                    WebkitBackfaceVisibility: 'hidden',
                    transform: 'rotateX(0deg)',
                  }}
                  className={`absolute inset-0 rounded-full overflow-hidden border transition-colors duration-300 ease-out ${
                    flipBarBeat === 'consumable' && isFlipBarMinimumMet
                      ? isFocusedOwners
                        ? 'bg-[#1A1309] border-emerald-400/60'
                        : 'bg-[#170E2B] border-emerald-400/60'
                      : isFocusedOwners
                        ? 'bg-[#1A1309] border-[#E5B869]/50'
                        : 'bg-[#170E2B] border-purple-500/45'
                  }`}
                >
                  {/* Single Continuous Left-Anchored GPU scaleX Fill Layer */}
                  <div
                    aria-hidden="true"
                    style={{
                      transform: `scaleX(${(frontFaceFillWidthPct / 100).toFixed(4)})`,
                      transformOrigin: 'left center',
                      willChange: 'transform',
                    }}
                    className={`absolute inset-0 rounded-full transition-transform duration-700 ease-out ${
                      flipBarBeat === 'consumable' && isFlipBarMinimumMet
                        ? 'bg-gradient-to-r from-emerald-500 via-emerald-400 to-teal-300'
                        : isFocusedOwners
                          ? 'bg-gradient-to-r from-[#C8963E] via-[#E5B869] to-[#B8842E]'
                          : 'bg-gradient-to-r from-[#6D28D9] to-[#8B5CF6]'
                    }`}
                  />

                  {/* BEAT 1 LABEL — Live Tab • ₱{balanceDue} */}
                  <div
                    aria-hidden={flipBarBeat !== 'tab'}
                    className={`absolute inset-0 z-10 px-4 flex items-center justify-center transition-opacity duration-300 ease-out ${
                      isFocusedOwners ? 'text-[#140D04]' : 'text-white'
                    } ${flipBarBeat === 'tab' ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
                  >
                    <span className="font-display text-[13px] font-semibold tracking-wide inline-flex items-center gap-1.5 tabular-nums">
                      <span>Live Tab</span>
                      <span className="opacity-70">•</span>
                      <span className="font-extrabold">
                        {settledTabs[focusedBooth.code]
                          ? 'Settled'
                          : formatPhpCurrency(focusedTabMetrics.grossOrderedPhp)}
                      </span>
                    </span>
                  </div>

                  {/* BEAT 2 LABEL — Consumable • ₱{remainingAmount} left (High-contrast on 0% dark or 100% filled) */}
                  <div
                    aria-hidden={flipBarBeat !== 'consumable'}
                    className={`absolute inset-0 z-10 px-4 flex items-center justify-center transition-opacity duration-300 ease-out ${
                      flipBarBeat === 'consumable'
                        ? 'opacity-100'
                        : 'opacity-0 pointer-events-none'
                    }`}
                  >
                    <span
                      className={`font-display text-[13px] font-bold tracking-wide drop-shadow-[0_1px_3px_rgba(0,0,0,0.88)] inline-flex items-center gap-1.5 tabular-nums ${
                        isFocusedOwners && !isFlipBarMinimumMet ? 'text-[#F7DC9E]' : 'text-white'
                      }`}
                    >
                      <span>Consumable</span>
                      <span className="opacity-80">•</span>
                      <span className="font-extrabold">
                        {formatPhpCurrency(flipBarRemainingPhp)} left
                      </span>
                    </span>
                  </div>
                </div>

                {/* BACK FACE (rotateX(180deg) — Menu Catalog View) */}
                <div
                  style={{
                    backfaceVisibility: 'hidden',
                    WebkitBackfaceVisibility: 'hidden',
                    transform: 'rotateX(180deg)',
                  }}
                  className={`absolute inset-0 rounded-full px-4 flex items-center justify-center ${
                    isFocusedOwners
                      ? 'bg-[#1A1309] border border-[#E5B869]/50 text-[#F7DC9E] shadow-[0_0_18px_rgba(229,184,105,0.18)]'
                      : 'bg-[#170E2B] border border-purple-500/45 text-white shadow-[0_0_18px_rgba(139,92,246,0.22)]'
                  }`}
                >
                  <span className="font-display text-[13px] font-bold tracking-wide">
                    Menu
                  </span>
                </div>
              </div>
            </button>
          </div>

          {/* KEEP-MOUNTED DUAL VIEWPORT (GPU transform/opacity swap eliminates image re-decode lag) */}
          <div className="relative flex-1 min-h-0 overflow-hidden">
          {/* --------------------------------------------------------------- */}
          {/* SUB-VIEW 1: INTERPOL CEBU DARK-STUDIO MENU                      */}
          {/* --------------------------------------------------------------- */}
          <div
            aria-hidden={drawerSubView !== 'menu'}
            className={`absolute inset-0 flex flex-col overflow-hidden transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${
              drawerSubView === 'menu'
                ? 'opacity-100 translate-y-0 pointer-events-auto z-10'
                : 'opacity-0 translate-y-2 pointer-events-none z-0'
            }`}
          >
              {barClosed && (
                <div className="shrink-0 mx-4 mb-2 px-3.5 py-2.5 rounded-2xl bg-rose-500/15 border border-rose-400/45 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="block text-[11px] font-extrabold uppercase tracking-wider text-rose-100">
                      Bar Closed for the Night
                    </span>
                    <span className="block text-[10px] text-rose-200/80">
                      New drink orders disabled • Tab review &amp; Bill Out remain active
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDrawerSubView('tab')}
                    className="shrink-0 px-2.5 py-1 rounded-xl bg-rose-500/25 border border-rose-300/50 text-[10px] font-extrabold uppercase text-rose-100"
                  >
                    Live Tab
                  </button>
                </div>
              )}
              {/* Compact Search Input */}
              <div className="shrink-0 px-4 pb-1.5">
                <div className="relative flex items-center">
                  <input
                    type="search"
                    value={menuSearch}
                    onChange={(e) => setMenuSearch(e.target.value)}
                    placeholder="Search bottles, cocktails, food, IQOS…"
                    aria-label="Search Interpol Cebu menu"
                    className={`w-full rounded-xl border focus:outline-none px-3 py-1.5 pr-7 text-[11.5px] text-white transition-colors ${
                      isFocusedOwners
                        ? 'bg-[#120D06] border-[#E5B869]/30 focus:border-[#E5B869]/75 placeholder:text-[#C8B99E]/50'
                        : 'bg-[#07040E] border-purple-900/45 focus:border-purple-400/70 placeholder:text-purple-300/45'
                    }`}
                  />
                  {menuSearch && (
                    <button
                      type="button"
                      aria-label="Clear menu search"
                      onClick={() => setMenuSearch('')}
                      className={`absolute right-2 text-[11px] font-bold px-1 ${
                        isFocusedOwners
                          ? 'text-[#E5B869]/75 hover:text-[#F7DC9E]'
                          : 'text-purple-300/70 hover:text-white'
                      }`}
                    >
                      ×
                    </button>
                  )}
                </div>
              </div>

              {/* Scrollable Category Filter Pills (All 15 Interpol Categories) */}
              <div className="shrink-0 px-4 pb-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {(
                  [
                    { id: 'all' as const, label: 'All Menu' },
                    ...MENU_CATEGORIES.map((c) => ({ id: c.id, label: c.shortLabel })),
                  ] as const
                ).map((cat) => {
                  const active = selectedCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedCategory(cat.id)}
                      className={`shrink-0 px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all ${
                        active
                          ? isFocusedOwners
                            ? 'bg-gradient-to-r from-[#C8963E] via-[#E5B869] to-[#B8842E] text-[#140D04] shadow-[0_0_12px_rgba(229,184,105,0.35)]'
                            : 'bg-purple-500 text-white shadow-[0_0_12px_rgba(168,85,247,0.45)]'
                          : isFocusedOwners
                            ? 'bg-[#140F08] border border-[#E5B869]/25 text-[#C8B99E] hover:text-[#F7DC9E]'
                            : 'bg-[#120B24] border border-purple-900/45 text-purple-300/80 hover:text-white'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              {/* Scrollable 2-Column Dark-Studio Catalog Grid */}
              <div className="flex-1 min-h-0 overflow-y-auto thin-scroll px-4 pb-3 grid grid-cols-2 gap-2 content-start">
                {filteredCatalog.length === 0 ? (
                  <div className="col-span-2 py-8 text-center">
                    <p className="text-xs font-semibold text-purple-200/75">
                      No menu items match &ldquo;{menuSearch}&rdquo;
                    </p>
                  </div>
                ) : (
                  filteredCatalog.map((item) => {
                    const hasShot = typeof item.shot_price === 'number' && item.shot_price > 0;
                    const serveMode: CartServeMode = hasShot
                      ? (cardServeMode[item.sku_id] ?? 'bottle')
                      : 'bottle';
                    const hasVariants = Array.isArray(item.variants) && item.variants.length > 0;
                    const activeVariant = hasVariants
                      ? (cardSelectedVariant[item.sku_id] ?? item.variants![0])
                      : null;
                    const activeCartKey = buildCartSkuKey(item.sku_id, {
                      serveMode,
                      variant: serveMode === 'bottle' ? activeVariant : null,
                    });
                    const activeQty = cart[activeCartKey] ?? 0;
                    const totalItemQty = totalQtyByBaseSlug[item.sku_id] ?? 0;
                    const displayPrice =
                      serveMode === 'shot' && hasShot ? item.shot_price! : item.bottle_price;
                    const isOutOfStock = Boolean(
                      outOfStockSkus[item.sku_id] ||
                        item.is_available === false ||
                        item.eighty_sixed === true
                    );
                    const showProductPhoto = Boolean(
                      item.imageUrl && !failedImageSkus[item.sku_id]
                    );

                    return (
                      <div
                        key={item.sku_id}
                        style={{
                          contentVisibility: 'auto',
                          containIntrinsicSize: '120px',
                        }}
                        className={`group relative overflow-hidden rounded-2xl border transition-colors flex flex-col justify-between bg-[#07040E] ${
                          hasVariants || hasShot ? 'min-h-[126px]' : 'min-h-[108px]'
                        } ${
                          isOutOfStock
                            ? 'border-white/15'
                            : totalItemQty > 0
                              ? isFocusedOwners
                                ? 'border-[#E5B869] bg-[#1A1308]'
                                : 'border-purple-400 bg-[#120B24]'
                              : isFocusedOwners
                                ? 'border-[#E5B869]/25 hover:border-[#E5B869]/55'
                                : 'border-purple-900/40 hover:border-purple-500/50'
                        }`}
                      >
                        {/* Dark-Studio Product Photograph Flush-Right on #05030A Ground */}
                        {showProductPhoto && (
                          <div
                            aria-hidden="true"
                            className={`pointer-events-none select-none absolute inset-0 ${
                              isOutOfStock ? 'grayscale opacity-50' : ''
                            }`}
                          >
                            <img
                              src={item.imageUrl}
                              alt=""
                              width={120}
                              height={120}
                              loading="lazy"
                              decoding="async"
                              onError={() =>
                                setFailedImageSkus((prev) => ({ ...prev, [item.sku_id]: true }))
                              }
                              className={`absolute inset-y-0 right-0 h-full w-[62%] object-contain object-right-bottom mix-blend-lighten transition-transform duration-300 ease-out ${
                                isOutOfStock
                                  ? 'opacity-90'
                                  : 'opacity-95 group-hover:scale-105'
                              }`}
                            />
                            <div
                              className="absolute inset-0"
                              style={{
                                background:
                                  'linear-gradient(105deg, rgba(7, 4, 14, 0.95) 34%, rgba(7, 4, 14, 0.56) 62%, rgba(7, 4, 14, 0.12) 100%)',
                              }}
                            />
                          </div>
                        )}

                        {/* Full-Card Vibrant Red Crossed-Out Circle Overlay */}
                        {isOutOfStock && (
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
                          >
                            <svg
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="#ef4444"
                              strokeWidth="2"
                              strokeLinecap="round"
                              className="w-[78%] h-[78%] max-w-[140px] max-h-[140px] opacity-80 drop-shadow-[0_2px_12px_rgba(0,0,0,0.65)]"
                            >
                              <circle cx="12" cy="12" r="9.5" />
                              <line x1="5.3" y1="5.3" x2="18.7" y2="18.7" />
                            </svg>
                          </div>
                        )}

                        <button
                          type="button"
                          disabled={isOutOfStock}
                          aria-disabled={isOutOfStock}
                          onClick={() => {
                            if (isOutOfStock) return;
                            onAdjustCart(activeCartKey, 1);
                          }}
                          className={`relative z-10 flex-1 w-full p-2.5 text-left flex flex-col justify-between gap-2 active:scale-[0.98] disabled:cursor-not-allowed transition-transform ${
                            isOutOfStock ? 'pointer-events-none grayscale opacity-50' : ''
                          }`}
                        >
                          {/* Top-Left Bold White Title + Cart Qty Badge */}
                          <div className="flex items-start justify-between gap-1">
                            <span className="font-display font-bold text-[12px] leading-snug drop-shadow-[0_1px_8px_rgba(5,3,10,0.98)] max-w-[78%] text-white">
                              {item.shortName}
                            </span>
                            {!isOutOfStock && totalItemQty > 0 && (
                              <span
                                className={`shrink-0 min-w-[20px] h-5 px-1.5 rounded-full font-extrabold text-[10px] flex items-center justify-center tabular-nums shadow ${
                                  isFocusedOwners
                                    ? 'bg-[#E5B869] text-[#140D04]'
                                    : 'bg-purple-400 text-midnight'
                                }`}
                              >
                                {totalItemQty}
                              </span>
                            )}
                          </div>

                          {/* Bottom-Left Bold White ₱ Price */}
                          <div className="flex items-end justify-between gap-1">
                            <div className="flex flex-col">
                              <span className="font-display font-extrabold text-[13px] text-white tabular-nums drop-shadow-[0_1px_8px_rgba(5,3,10,0.98)]">
                                {formatPhpCurrency(displayPrice)}
                              </span>
                              {hasShot && (
                                <span className="text-[9px] font-semibold text-purple-300/80 leading-none mt-0.5">
                                  {serveMode === 'shot' ? 'Per Shot' : 'Full Bottle'}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>

                        {/* Compact Bottle / Shot Toggle Pill (when shot_price exists) */}
                        {!isOutOfStock && hasShot && (
                          <div className="relative z-20 px-2 pb-1.5 flex items-center gap-1">
                            <div className="inline-flex rounded-lg bg-[#05030A]/90 border border-purple-900/50 p-0.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCardServeMode((prev) => ({ ...prev, [item.sku_id]: 'bottle' }));
                                }}
                                className={`px-2 py-0.5 rounded-md text-[9.5px] font-extrabold transition-colors ${
                                  serveMode === 'bottle'
                                    ? 'bg-purple-500 text-white'
                                    : 'text-purple-300/75 hover:text-white'
                                }`}
                              >
                                Bottle
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCardServeMode((prev) => ({ ...prev, [item.sku_id]: 'shot' }));
                                }}
                                className={`px-2 py-0.5 rounded-md text-[9.5px] font-extrabold transition-colors ${
                                  serveMode === 'shot'
                                    ? 'bg-amber-500 text-midnight'
                                    : 'text-purple-300/75 hover:text-white'
                                }`}
                              >
                                Shot
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Compact Variant Pill Selector (Wings flavors, Pizza, Shooters, IQOS, ZYN, etc.) */}
                        {!isOutOfStock && hasVariants && (
                          <div className="relative z-20 px-2 pb-1.5 flex items-center gap-1 overflow-x-auto no-scrollbar">
                            {item.variants!.map((variant) => {
                              const selected = activeVariant === variant;
                              return (
                                <button
                                  key={variant}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setCardSelectedVariant((prev) => ({
                                      ...prev,
                                      [item.sku_id]: variant,
                                    }));
                                  }}
                                  className={`shrink-0 px-1.5 py-0.5 rounded-md border text-[9px] font-bold transition-colors ${
                                    selected
                                      ? 'bg-purple-500/85 border-purple-300/70 text-white'
                                      : 'bg-[#05030A]/85 border-purple-900/50 text-purple-300/75 hover:text-white'
                                  }`}
                                >
                                  {variant}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {/* Inline Quick Stepper When Active Selection Is In Cart */}
                        {!isOutOfStock && activeQty > 0 && (
                          <div className="relative z-20 flex items-center justify-between gap-1 px-2 py-1 bg-[#05030A]/95 border-t border-purple-500/25">
                            <button
                              type="button"
                              aria-label={`Remove one ${item.shortName}`}
                              onClick={() => onAdjustCart(activeCartKey, -1)}
                              className="w-6 h-5 rounded-md bg-[#120B24] border border-purple-500/35 text-purple-100 font-bold text-xs flex items-center justify-center active:scale-90"
                            >
                              -
                            </button>
                            <span className="text-[10px] font-extrabold text-purple-100 tabular-nums truncate">
                              {activeQty}× {serveMode === 'shot' ? 'Shot' : activeVariant || ''}
                            </span>
                            <button
                              type="button"
                              aria-label={`Add one more ${item.shortName}`}
                              onClick={() => onAdjustCart(activeCartKey, 1)}
                              className="w-6 h-5 rounded-md bg-purple-600/45 border border-purple-400/50 text-white font-bold text-xs flex items-center justify-center active:scale-90"
                            >
                              +
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Pinned Order Notes + Send to Bar Action Footer */}
              {cartCount > 0 && (() => {
                const cartOutOfStockEntries = Object.entries(cart).filter(([cartKey, qty]) => {
                  if (!qty || qty <= 0) return false;
                  const { baseSlug } = parseCartSkuKey(cartKey);
                  const match = menuCatalog.find(
                    (c) => c.sku_id === baseSlug || c.slug === baseSlug
                  );
                  return Boolean(
                    outOfStockSkus[baseSlug] ||
                      match?.is_available === false ||
                      match?.eighty_sixed === true
                  );
                });
                const hasBlocked86InCart = cartOutOfStockEntries.length > 0;

                return (
                <div
                  className={`shrink-0 px-4 pt-2.5 pb-4 border-t space-y-2 ${
                    isFocusedOwners
                      ? 'border-[#E5B869]/25 bg-[#120D06]'
                      : 'border-purple-500/20 bg-plum/95'
                  }`}
                >
                  {/* Cart 86'd / Out of Stock Blocker Banner */}
                  {hasBlocked86InCart && (
                    <div className="rounded-xl border border-rose-400/55 bg-rose-500/15 px-3 py-2 space-y-1.5">
                      <p className="text-[10.5px] font-extrabold uppercase tracking-wider text-rose-200">
                        Out of Stock in Cart — Remove to Send
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {cartOutOfStockEntries.map(([cartKey, qty]) => {
                          const { baseSlug } = parseCartSkuKey(cartKey);
                          const match = menuCatalog.find(
                            (c) => c.sku_id === baseSlug || c.slug === baseSlug
                          );
                          return (
                            <button
                              key={cartKey}
                              type="button"
                              onClick={() => onAdjustCart(cartKey, -qty)}
                              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-rose-500/25 hover:bg-rose-500/40 border border-rose-300/50 text-[10.5px] font-bold text-rose-100"
                            >
                              <span className="line-through">
                                {qty}× {match?.shortName || baseSlug}
                              </span>
                              <span className="text-rose-200">Remove ✕</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Compact Quick Note Chips */}
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {QUICK_NOTES.map((chip) => {
                      const active = orderNotes.includes(chip);
                      return (
                        <button
                          key={chip}
                          type="button"
                          onClick={() =>
                            onChangeOrderNotes(
                              active
                                ? orderNotes
                                    .split(',')
                                    .map((s) => s.trim())
                                    .filter((s) => s && s !== chip)
                                    .join(', ')
                                : orderNotes
                                  ? `${orderNotes}, ${chip}`
                                  : chip
                            )
                          }
                          className={`shrink-0 px-2 py-0.5 rounded-lg border text-[10px] font-semibold transition-colors ${
                            active
                              ? isFocusedOwners
                                ? 'bg-[#E5B869]/25 border-[#E5B869]/60 text-[#F7DC9E]'
                                : 'bg-purple-500/30 border-purple-300/60 text-white'
                              : isFocusedOwners
                                ? 'bg-[#140F08] border-[#E5B869]/25 text-[#C8B99E] hover:text-[#F7DC9E]'
                                : 'bg-midnight/85 border-purple-500/20 text-purple-300/80 hover:text-white'
                          }`}
                        >
                          {active ? '✓ ' : '+ '}
                          {chip}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    disabled={submitting || barClosed || hasBlocked86InCart}
                    onClick={() => {
                      if (hasBlocked86InCart) return;
                      void handleSendToBarAndCollapse();
                    }}
                    className={`w-full py-3.5 px-6 rounded-2xl active:scale-[0.99] disabled:opacity-60 font-display font-extrabold text-sm tracking-wide flex items-center justify-between transition-all ${
                      barClosed || hasBlocked86InCart
                        ? 'bg-white/[0.08] border border-rose-400/40 text-rose-200 cursor-not-allowed'
                        : isFocusedOwners
                          ? 'hover:brightness-110 bg-gradient-to-r from-[#C8963E] via-[#E5B869] to-[#B8842E] text-[#140D04] shadow-[0_8px_28px_rgba(229,184,105,0.35)]'
                          : 'hover:brightness-110 bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-600 text-white shadow-[0_8px_28px_rgba(139,92,246,0.45)]'
                    }`}
                  >
                    <span>
                      {barClosed
                        ? 'Bar Closed for the Night'
                        : hasBlocked86InCart
                          ? "Remove 86'd Items to Send"
                          : submitting
                            ? 'Dispatching...'
                            : isOnline
                              ? 'Send Order'
                              : 'Cache Offline'}
                    </span>
                    <span className="tabular-nums">
                      {formatPhpCurrency(cartTotalPhp)}
                    </span>
                  </button>
                </div>
                );
              })()}
            </div>

          {/* --------------------------------------------------------------- */}
          {/* SUB-VIEW 2: LIVE TAB & SETTLE / BILL OUT                        */}
          {/* --------------------------------------------------------------- */}
          <div
            aria-hidden={drawerSubView !== 'tab'}
            className={`absolute inset-0 flex flex-col overflow-hidden transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${
              drawerSubView === 'tab'
                ? 'opacity-100 translate-y-0 pointer-events-auto z-10'
                : 'opacity-0 -translate-y-2 pointer-events-none z-0'
            }`}
          >
              <div className="flex-1 min-h-0 overflow-y-auto thin-scroll px-4 pb-3 space-y-2.5">
                {/* Active In-Flight Booth Tickets (Quick Tap to Inspect or Advance) */}
                {focusedState.unsettledTickets.some(
                  (t) =>
                    isPickupReadyStatus(t.status) ||
                    String(t.status || '').toLowerCase() === 'picked_up' ||
                    isBarPouringStatus(t.status) ||
                    isOrderSentStatus(t.status)
                ) && (
                  <div className="space-y-1.5">
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wider block ${
                        isFocusedOwners ? 'text-[#E5B869]' : 'text-purple-300/75'
                      }`}
                    >
                      Active Bar Orders
                    </span>
                    {focusedState.unsettledTickets
                      .filter(
                        (t) =>
                          isPickupReadyStatus(t.status) ||
                          String(t.status || '').toLowerCase() === 'picked_up' ||
                          isBarPouringStatus(t.status) ||
                          isOrderSentStatus(t.status)
                      )
                      .map((ticket) => {
                        const ready = isPickupReadyStatus(ticket.status);
                        const picked = String(ticket.status || '').toLowerCase() === 'picked_up';
                        const barPouring = isBarPouringStatus(ticket.status);
                        return (
                          <div
                            key={ticket.idempotency_key}
                            onClick={() => onInspectTicket(ticket.idempotency_key)}
                            className={`rounded-xl px-3 py-2 border flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                              ready
                                ? 'bg-emerald-950/55 border-emerald-400/55'
                                : picked
                                  ? 'bg-cyan-950/40 border-cyan-400/45'
                                  : barPouring
                                    ? 'bg-amber-950/35 border-amber-400/45'
                                    : 'bg-plum/85 border-violet-400/40'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-white truncate">
                                {summarizeTicketItems(ticket)}
                              </p>
                              <p className="text-[10px] text-purple-200/75">
                                {ready
                                  ? 'Ready at Service Well'
                                  : picked
                                    ? 'Picked Up • In Transit'
                                    : barPouring
                                      ? 'Bar Confirmed • Preparing'
                                      : ticket.status === 'cached'
                                        ? 'Cached Offline • Retrying'
                                        : 'Waiting for Bar Confirmation'}
                              </p>
                            </div>
                            {ready ? (
                              <button
                                type="button"
                                disabled={confirmingPickup}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void onConfirmPickup(ticket);
                                }}
                                className="shrink-0 px-2.5 py-1 rounded-lg bg-emerald-400 text-midnight font-display font-extrabold text-[10px]"
                              >
                                Pick Up Order
                              </button>
                            ) : picked ? (
                              <button
                                type="button"
                                disabled={confirmingPickup}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void onMarkDelivered(ticket);
                                }}
                                className="shrink-0 px-2.5 py-1 rounded-lg bg-emerald-400 text-midnight font-display font-extrabold text-[10px]"
                              >
                                Delivered
                              </button>
                            ) : barPouring ? (
                              <span className="shrink-0 px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/45 text-[9px] font-extrabold uppercase tracking-wider text-amber-200">
                                Bar Pouring
                              </span>
                            ) : (
                              <span className="shrink-0 px-2 py-0.5 rounded-full bg-violet-500/20 border border-violet-400/45 text-[9px] font-extrabold uppercase tracking-wider text-violet-200">
                                Order Sent
                              </span>
                            )}
                          </div>
                        );
                      })}
                  </div>
                )}

                {/* Itemized Booth Tab */}
                <div
                  className={`rounded-2xl border p-3 space-y-2 ${
                    isFocusedOwners
                      ? 'bg-[#140F08]/90 border-[#E5B869]/25'
                      : 'bg-plum/75 border-purple-500/20'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wider ${
                        isFocusedOwners ? 'text-[#E5B869]' : 'text-purple-300/80'
                      }`}
                    >
                      Itemized Tab • {focusedBooth.code}
                    </span>
                    {!focusedState.isSettled && (
                      <div className="flex items-center gap-1.5">
                        {focusedWelcomeSync?.welcomeAcknowledged ? (
                          <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-[10px] font-bold text-emerald-200">
                            Greeted ✓
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setGreetPassInput('');
                              setGreetModalOpen(true);
                            }}
                            className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold transition-colors cursor-pointer ${
                              isFocusedOwners
                                ? 'bg-[#1F170B] hover:bg-[#2A1F0F] border-[#E5B869]/45 text-[#F7DC9E]'
                                : 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/45 text-emerald-200'
                            }`}
                          >
                            Scan Table QR
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenCompModal(focusedBooth.code)}
                          className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold transition-colors ${
                            isFocusedOwners
                              ? 'bg-[#1F170B] hover:bg-[#2A1F0F] border-[#E5B869]/35 text-[#F5D28E]'
                              : ownerUnlocked
                                ? 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/45 text-amber-200'
                                : 'bg-midnight/85 hover:bg-velvet border-purple-500/30 text-purple-200'
                          }`}
                        >
                          {ownerUnlocked ? 'Comp / Discount' : 'Request Comp'}
                        </button>
                      </div>
                    )}
                  </div>

                  {focusedState.isSettled ? (
                    <div className="py-3 text-center space-y-1">
                      <p className="text-xs font-extrabold text-emerald-300">
                        Paid / Settled in Full
                      </p>
                      <p
                        className={`text-[11px] ${
                          isFocusedOwners ? 'text-[#C8B99E]' : 'text-purple-300/75'
                        }`}
                      >
                        Patron app updated to ₱0 due &amp; server rating triggered.
                      </p>
                    </div>
                  ) : focusedTabMetrics.unsettledItems.length === 0 &&
                    focusedTabMetrics.baseSpend === 0 ? (
                    <div className="py-3 text-center space-y-1.5">
                      <p
                        className={`text-xs ${
                          isFocusedOwners ? 'text-[#C8B99E]' : 'text-purple-200/75'
                        }`}
                      >
                        No drinks ordered on {focusedBooth.code} yet.
                      </p>
                      <button
                        type="button"
                        onClick={() => setDrawerSubView('menu')}
                        className={`px-3 py-1 rounded-lg border text-[11px] font-bold transition-colors ${
                          isFocusedOwners
                            ? 'bg-[#1F170B] border-[#E5B869]/40 text-[#F7DC9E] hover:bg-[#2A1F0F]'
                            : 'bg-purple-600/30 border-purple-400/45 text-purple-100 hover:bg-purple-600/45'
                        }`}
                      >
                        + Add First Bottle
                      </button>
                    </div>
                  ) : (
                    <ul className="space-y-1.5 text-xs tabular-nums">
                      {focusedTabMetrics.baseSpend > 0 && (
                        <li
                          className={`flex items-center justify-between gap-2 ${
                            isFocusedOwners ? 'text-[#C8B99E]' : 'text-purple-200/80'
                          }`}
                        >
                          <span className="truncate">Opening Booth Bottle Package</span>
                          <span className="font-bold text-white shrink-0">
                            {formatPhpCurrency(focusedTabMetrics.baseSpend)}
                          </span>
                        </li>
                      )}
                      {focusedTabMetrics.unsettledItems.map((item) => (
                        <li
                          key={item.sku_id}
                          className={`flex items-center justify-between gap-2 ${
                            isFocusedOwners ? 'text-[#F7DC9E]/95' : 'text-purple-100'
                          }`}
                        >
                          <span className="truncate">
                            <span
                              className={`font-extrabold mr-1.5 ${
                                isFocusedOwners ? 'text-[#E5B869]' : 'text-purple-300'
                              }`}
                            >
                              {item.qty}×
                            </span>
                            {item.name}
                          </span>
                          <span className="font-bold text-white shrink-0">
                            {formatPhpCurrency(item.lineTotalPhp)}
                          </span>
                        </li>
                      ))}
                      {focusedTabMetrics.approvedComps.map((comp) => (
                        <li
                          key={comp.id}
                          className="flex items-center justify-between gap-2 text-emerald-300 text-[11px]"
                        >
                          <span className="truncate">Comp • {comp.offerSummary}</span>
                          <span className="font-extrabold shrink-0">
                            -{formatPhpCurrency(comp.discountAmountPhp)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Compact Balance Breakdown Card */}
                <div
                  className={`rounded-2xl border p-3 space-y-1.5 text-xs tabular-nums ${
                    isFocusedOwners
                      ? 'bg-[#140F08]/90 border-[#E5B869]/25'
                      : 'bg-midnight/85 border-purple-500/20'
                  }`}
                >
                  <div
                    className={`flex items-center justify-between ${
                      isFocusedOwners ? 'text-[#C8B99E]' : 'text-purple-300/80'
                    }`}
                  >
                    <span>Consumable Minimum</span>
                    <span className="font-semibold text-white">
                      {formatPhpCurrency(focusedTabMetrics.minSpendPhp)}
                    </span>
                  </div>
                  <div
                    className={`flex items-center justify-between ${
                      isFocusedOwners ? 'text-[#C8B99E]' : 'text-purple-300/80'
                    }`}
                  >
                    <span>Items Ordered</span>
                    <span className="font-semibold text-white">
                      {formatPhpCurrency(focusedTabMetrics.grossOrderedPhp)}
                    </span>
                  </div>
                  {focusedTabMetrics.approvedCompPhp > 0 && (
                    <div className="flex items-center justify-between text-emerald-300">
                      <span>Approved Comps / Discounts</span>
                      <span className="font-bold">
                        -{formatPhpCurrency(focusedTabMetrics.approvedCompPhp)}
                      </span>
                    </div>
                  )}
                  {focusedTabMetrics.depositPhp > 0 && (
                    <div className="flex items-center justify-between text-emerald-300">
                      <span>Deposit Credited (Escrow)</span>
                      <span className="font-bold">
                        -{formatPhpCurrency(focusedTabMetrics.depositPhp)}
                      </span>
                    </div>
                  )}
                  <div
                    className={`pt-1.5 mt-1 border-t flex items-center justify-between ${
                      isFocusedOwners ? 'border-[#E5B869]/25' : 'border-purple-500/20'
                    }`}
                  >
                    <span
                      className={`font-display font-extrabold ${
                        isFocusedOwners ? 'text-[#F7DC9E]' : 'text-white'
                      }`}
                    >
                      Remaining Balance Due
                    </span>
                    <span
                      className={`font-display font-extrabold text-base ${
                        focusedState.isSettled
                          ? 'text-emerald-300'
                          : isFocusedOwners
                            ? 'text-[#F7DC9E]'
                            : 'text-white'
                      }`}
                    >
                      {formatPhpCurrency(focusedTabMetrics.remainingBalanceDue)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Pinned Settle & Bill Out Action Bar (Borderless Seamless Footer) */}
              <div className="shrink-0 px-4 pt-1 pb-4 bg-transparent">
                {focusedState.isSettled ? (
                  <div className="flex items-center gap-2">
                    <div className="flex-1 py-3 px-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-400/45 text-emerald-200 font-display font-extrabold text-xs text-center">
                      TAB SETTLED • ₱0 DUE
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenCustomerTabModal(focusedBooth.code, 'summary')}
                      className={`py-2.5 px-3 rounded-2xl border font-bold text-xs inline-flex items-center gap-1.5 transition-colors ${
                        isFocusedOwners
                          ? 'bg-[#1F170B] hover:bg-[#2A1F0F] border-[#E5B869]/40 text-[#F7DC9E]'
                          : 'bg-white/5 hover:bg-white/10 border-purple-400/35 text-purple-100'
                      }`}
                    >
                      {focusedSettledRecord?.receiptImageUrl && (
                        <img
                          src={focusedSettledRecord.receiptImageUrl}
                          alt=""
                          className="w-5 h-5 rounded object-cover border border-purple-300/40"
                        />
                      )}
                      <span>Receipt 🧾</span>
                    </button>
                  </div>
                ) : (
                  <BillOutCellularBar
                      totalPhp={focusedTabMetrics.remainingBalanceDue}
                      isSplitOpen={isSplitOpen}
                      onSplitOpenChange={setIsSplitOpen}
                      selectedBoothId={focusedBooth.code}
                      theme={isFocusedOwners ? 'gold' : 'violet'}
                      leftButton={
                        <button
                          type="button"
                          aria-label="Pay via InstaPay GoTyme QR"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenCustomerTabModal(focusedBooth.code, 'instapay');
                          }}
                          className="rounded-2xl bg-[#14C8C8] hover:opacity-90 active:scale-[0.98] flex items-center justify-center p-2.5 shadow-lg shadow-[#14C8C8]/25 transition"
                        >
                          <img
                            src="/logos/instapay-logo.png"
                            alt="InstaPay"
                            className="h-11 w-auto object-contain"
                          />
                        </button>
                      }
                      centerButton={
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenCustomerTabModal(focusedBooth.code, 'cash');
                          }}
                          className="py-2.5 px-2 rounded-2xl bg-[#16A36E] text-white hover:opacity-90 active:scale-[0.98] flex flex-col items-center justify-center gap-1 shadow-lg shadow-[#16A36E]/25 transition"
                        >
                          <span className="font-display font-extrabold text-sm leading-none">
                            Cash
                          </span>
                          <span className="text-[10px] font-bold text-white/90 leading-none">
                            Change Calc
                          </span>
                        </button>
                      }
                      rightButton={
                        <button
                          type="button"
                          aria-label="Pay via Maya Card POS (Visa, Mastercard, JCB)"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenCustomerTabModal(focusedBooth.code, 'card_terminal');
                          }}
                          className="py-2.5 px-2 rounded-2xl bg-[#112432] border border-[#75EEA5]/30 text-white hover:bg-[#162e3f] active:scale-[0.98] flex flex-col items-center justify-center shadow-lg shadow-black/40 transition"
                        >
                          <img
                            src="/logos/maya-logo.png"
                            alt="Maya"
                            className="h-5 w-auto object-contain"
                          />
                          <MayaCardNetworkBadges />
                        </button>
                      }
                    />
                )}
              </div>
            </div>
          </div>
          </div>
        </div>
      </div>
      {greetModalOpen && focusedBooth && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Scan Table QR & Greet ${focusedBooth.code}`}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
          onClick={() => setGreetModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[360px] rounded-xl bg-[#120A24] border border-purple-400/35 shadow-2xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
                  Table Arrival Greeting
                </p>
                <h3 className="font-display font-extrabold text-base text-white">
                  {focusedBooth.code} • {focusedBooth.guestName || 'VIP Guest'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setGreetModalOpen(false)}
                className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/15 border border-purple-400/30 text-xs font-bold text-white flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-purple-200/80 leading-relaxed">
              Scan or enter the patron&apos;s QR Pass Code (optional) to confirm your greeting and unlock active ordering on their phone.
            </p>

            <input
              type="text"
              value={greetPassInput}
              onChange={(e) => setGreetPassInput(e.target.value)}
              placeholder="INT-CEB-XXXX (optional)"
              className="w-full px-3 py-2 rounded-lg bg-[#080412] border border-purple-400/35 focus:border-emerald-400 focus:outline-none text-xs font-mono font-bold text-white uppercase tracking-wider"
            />

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setGreetModalOpen(false)}
                className="py-2.5 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-purple-400/25 text-xs font-bold text-purple-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={greetingInFlight}
                onClick={async () => {
                  if (greetingInFlight) return;
                  setGreetingInFlight(true);
                  try {
                    const resolvedServer =
                      activeServerProfile?.name || staffName.split(' ')[0] || 'Server';
                    await recordTableGreetingScan({
                      tableCode: focusedBooth.code,
                      passCode: greetPassInput.trim() || null,
                      serverName: resolvedServer,
                    });
                    setGreetModalOpen(false);
                  } finally {
                    setGreetingInFlight(false);
                  }
                }}
                className="py-2.5 px-3 rounded-lg bg-emerald-500/25 hover:bg-emerald-500/35 border border-emerald-400/55 text-xs font-extrabold text-emerald-100 cursor-pointer disabled:opacity-60"
              >
                {greetingInFlight ? 'Confirming…' : 'Confirm Greet ✓'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
