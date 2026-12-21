'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  createNixSupabaseClient,
  getBoothPilotInfo,
  INTERPOL_FLOOR_SERVERS,
  MENU_CATEGORIES,
  normalizeBoothCode,
  recordTableFirstOrderAck,
  sendPushNotification,
  TABLE_PAGE_COOLDOWN_SECONDS,
  useFloorAssignments,
  useLiveMenuCatalog,
  useLiveTickets,
  usePushNotifications,
  useServerRatings,
  useTablePages,
  useTableWelcomeSync,
  useVenueShift,
  type CartServeMode,
  type DrinkCatalogCategory,
  type TablePageKind,
} from '@nix/database';
import { NixNotificationToast } from '@nix/ui/pwa';
import { formatPHP } from '@/lib/mock-data';
import type { BoothZone, ConfirmedBooking } from '@/lib/types';

const DRAWER_PEEK_HEIGHT = 114;
const RADIAL_HOLD_MS = 300;
const RADIAL_CHARGE_RING_RADIUS = 102;
const RADIAL_CHARGE_RING_CIRCUMFERENCE = 2 * Math.PI * RADIAL_CHARGE_RING_RADIUS;
const ORDER_PREP_SLA_SECONDS = 300;
const ORDER_PREP_SLA_DEMO_SECONDS = 15;

interface RadialSatelliteSpec {
  kind: TablePageKind;
  label: string;
  releaseHeadline: string;
  sentHeadline: string;
  dx: number;
  dy: number;
  activeBorderClass: string;
  activeGlowClass: string;
  activeBgClass: string;
}

// 4 Cardinal Satellite Action Orbs positioned at 12, 3, 6, and 9 o'clock (radius = 114px)
const RADIAL_SATELLITES: readonly RadialSatelliteSpec[] = [
  {
    kind: 'bill_out',
    label: 'Bill Out',
    releaseHeadline: 'RELEASE TO BILL OUT',
    sentHeadline: 'BILL OUT REQUESTED',
    dx: 0,
    dy: -114,
    activeBorderClass: 'border-amber-300',
    activeGlowClass: 'shadow-[0_0_28px_rgba(251,191,36,0.68)]',
    activeBgClass: 'bg-gradient-to-br from-amber-500/85 to-amber-700/90 text-white',
  },
  {
    kind: 'ice_mixers',
    label: 'Ice & Mixers',
    releaseHeadline: 'RELEASE FOR ICE & MIXERS',
    sentHeadline: 'ICE & MIXERS SENT',
    dx: 114,
    dy: 0,
    activeBorderClass: 'border-cyan-300',
    activeGlowClass: 'shadow-[0_0_28px_rgba(34,211,238,0.68)]',
    activeBgClass: 'bg-gradient-to-br from-cyan-500/85 to-indigo-700/90 text-white',
  },
  {
    kind: 'more_bottles',
    label: 'More Bottles',
    releaseHeadline: 'RELEASE FOR MORE BOTTLES',
    sentHeadline: 'BOTTLE REQUEST SENT',
    dx: 0,
    dy: 114,
    activeBorderClass: 'border-amber-300',
    activeGlowClass: 'shadow-[0_0_28px_rgba(168,85,247,0.68)]',
    activeBgClass: 'bg-gradient-to-br from-violet-500/90 via-purple-600/90 to-amber-500/85 text-white',
  },
  {
    kind: 'fresh_glasses',
    label: 'Fresh Glasses',
    releaseHeadline: 'RELEASE FOR FRESH GLASSES',
    sentHeadline: 'FRESH GLASSES SENT',
    dx: -114,
    dy: 0,
    activeBorderClass: 'border-white',
    activeGlowClass: 'shadow-[0_0_28px_rgba(56,189,248,0.68)]',
    activeBgClass: 'bg-gradient-to-br from-sky-400/90 to-blue-700/90 text-white',
  },
] as const;

const STAR_RATING_LABELS: Record<number, string> = {
  5: '5.0 • Exceptional',
  4: '4.0 • Great Service',
  3: '3.0 • Good',
  2: '2.0 • Could Be Better',
  1: '1.0 • Needs Attention',
};

// Deterministic effervescent champagne bubbles clipped inside the concave liquid SVG (28 particles)
const CHAMPAGNE_BUBBLES: ReadonlyArray<{
  x: number;
  startY: number;
  r: number;
  durationSec: number;
  delaySec: number;
  driftPx: number;
}> = [
  { x: 24, startY: 132, r: 1.8, durationSec: 2.3, delaySec: 0.1, driftPx: 4 },
  { x: 42, startY: 124, r: 1.2, durationSec: 1.9, delaySec: 0.7, driftPx: -3 },
  { x: 58, startY: 130, r: 2.3, durationSec: 2.8, delaySec: 1.4, driftPx: 5 },
  { x: 74, startY: 120, r: 1.3, durationSec: 2.1, delaySec: 0.3, driftPx: -4 },
  { x: 92, startY: 134, r: 1.9, durationSec: 2.6, delaySec: 1.9, driftPx: 3 },
  { x: 108, startY: 126, r: 1.7, durationSec: 1.85, delaySec: 0.9, driftPx: -5 },
  { x: 126, startY: 118, r: 2.4, durationSec: 3.1, delaySec: 2.2, driftPx: 4 },
  { x: 142, startY: 130, r: 1.2, durationSec: 2.0, delaySec: 0.5, driftPx: -2 },
  { x: 160, startY: 122, r: 1.9, durationSec: 2.45, delaySec: 1.6, driftPx: 5 },
  { x: 176, startY: 136, r: 2.2, durationSec: 2.95, delaySec: 0.2, driftPx: -4 },
  { x: 194, startY: 125, r: 1.3, durationSec: 1.8, delaySec: 1.1, driftPx: 3 },
  { x: 212, startY: 132, r: 1.8, durationSec: 2.35, delaySec: 2.5, driftPx: -3 },
  { x: 228, startY: 119, r: 2.3, durationSec: 3.05, delaySec: 0.8, driftPx: 6 },
  { x: 244, startY: 134, r: 1.2, durationSec: 1.95, delaySec: 1.8, driftPx: -4 },
  { x: 262, startY: 126, r: 1.9, durationSec: 2.7, delaySec: 0.4, driftPx: 4 },
  { x: 278, startY: 121, r: 1.7, durationSec: 2.15, delaySec: 2.1, driftPx: -5 },
  { x: 296, startY: 130, r: 2.4, durationSec: 3.2, delaySec: 1.2, driftPx: 3 },
  { x: 312, startY: 124, r: 1.3, durationSec: 1.9, delaySec: 2.7, driftPx: -3 },
  { x: 330, startY: 135, r: 1.8, durationSec: 2.5, delaySec: 0.6, driftPx: 4 },
  { x: 348, startY: 122, r: 1.2, durationSec: 2.2, delaySec: 1.5, driftPx: -4 },
  { x: 366, startY: 128, r: 1.8, durationSec: 2.4, delaySec: 2.4, driftPx: 3 },
  { x: 382, startY: 118, r: 1.3, durationSec: 1.85, delaySec: 1.3, driftPx: -2 },
  { x: 84, startY: 116, r: 1.8, durationSec: 2.65, delaySec: 2.8, driftPx: 5 },
  { x: 152, startY: 118, r: 1.3, durationSec: 2.05, delaySec: 0.15, driftPx: -4 },
  { x: 236, startY: 115, r: 2.2, durationSec: 2.9, delaySec: 1.7, driftPx: 3 },
  { x: 304, startY: 120, r: 1.7, durationSec: 2.25, delaySec: 2.0, driftPx: -3 },
  { x: 118, startY: 129, r: 1.2, durationSec: 1.95, delaySec: 2.6, driftPx: 4 },
  { x: 268, startY: 136, r: 1.9, durationSec: 2.55, delaySec: 1.0, driftPx: -5 },
];

// Sparkling fizz clusters positioned directly along the curved concave meniscus (y = 22..31)
const MENISCUS_FIZZ_CLUSTERS: ReadonlyArray<{
  x: number;
  y: number;
  r: number;
  durationSec: number;
  delaySec: number;
}> = [
  { x: 28, y: 26, r: 1.6, durationSec: 1.4, delaySec: 0.1 },
  { x: 64, y: 31, r: 2.0, durationSec: 1.7, delaySec: 0.5 },
  { x: 100, y: 33, r: 1.7, durationSec: 1.2, delaySec: 0.9 },
  { x: 136, y: 31, r: 2.0, durationSec: 1.6, delaySec: 0.25 },
  { x: 174, y: 26, r: 1.6, durationSec: 1.35, delaySec: 0.75 },
  { x: 226, y: 26, r: 2.0, durationSec: 1.85, delaySec: 1.1 },
  { x: 264, y: 31, r: 1.6, durationSec: 1.25, delaySec: 0.4 },
  { x: 300, y: 33, r: 2.1, durationSec: 1.65, delaySec: 0.85 },
  { x: 338, y: 31, r: 1.6, durationSec: 1.5, delaySec: 0.2 },
  { x: 374, y: 26, r: 1.5, durationSec: 1.15, delaySec: 1.3 },
];

interface VipPassOverlayProps {
  open: boolean;
  venueSlug?: string;
  booking: ConfirmedBooking | null;
  tableZone?: BoothZone;
  onCloseToMap: () => void;
  onSimulateDoorCheckIn: (passCode: string) => void;
  onCompleteCheckoutSession?: (passCode: string) => void;
  onToggleSplitPaid: (passCode: string, shareIndex: number) => void;
  onToast: (message: string, type?: 'info' | 'success' | 'warn') => void;
}

interface LiveTabLineItem {
  key: string;
  name: string;
  qty: number;
  unitPricePhp: number;
  lineTotalPhp: number;
  source: 'preorder' | 'live';
}

function legacyCopy(text: string): boolean {
  const previousFocus = document.activeElement as HTMLElement | null;
  const field = Object.assign(document.createElement('textarea'), { value: text });
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  document.body.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } finally {
    field.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

export function VipPassOverlay({
  open,
  venueSlug = 'interpol-cebu',
  booking,
  tableZone,
  onCloseToMap,
  onSimulateDoorCheckIn,
  onCompleteCheckoutSession,
  onToast,
}: VipPassOverlayProps) {
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [liveMessage, setLiveMessage] = useState('');
  const [showEntryQrModal, setShowEntryQrModal] = useState(false);
  const [showPaidReceipt, setShowPaidReceipt] = useState(false);
  const [drawerSnap, setDrawerSnap] = useState<'expanded' | 'peek'>('peek');
  const [drawerDragY, setDrawerDragY] = useState<number | null>(null);
  const [heroReadyPulse, setHeroReadyPulse] = useState(false);
  const [bellTapRinging, setBellTapRinging] = useState(false);
  const bellRingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [ackCelebration, setAckCelebration] = useState(false);
  const ackCelebrationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const celebratedAckIdsRef = useRef<Set<string>>(new Set());
  const prevPageStatusRef = useRef<{ id: string; status: string } | null>(null);
  const [postCheckoutPhase, setPostCheckoutPhase] = useState<'idle' | 'rate' | 'thank_you'>('idle');
  const [selectedStars, setSelectedStars] = useState<number>(5);
  const [submittingRating, setSubmittingRating] = useState(false);
  const hasSeenUnsettledRef = useRef(false);
  const triggeredSettlementKeyRef = useRef<string | null>(null);
  const thankYouTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [deliveredConfirmation, setDeliveredConfirmation] = useState<{
    summaryLabel: string;
    ticketKeys: string[];
    fading: boolean;
  } | null>(null);
  const [deliveredStripIndex, setDeliveredStripIndex] = useState(0);
  const deliveredStripRef = useRef<HTMLDivElement | null>(null);
  const deliveredStripDragRef = useRef<{
    pointerId: number;
    startX: number;
    startScrollLeft: number;
  } | null>(null);
  const prevInFlightRef = useRef<{ keys: string[]; summaryLabel: string } | null>(null);
  const deliveredFadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const deliveredClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [avatarFailedId, setAvatarFailedId] = useState<string | null>(null);
  const [sendingKind, setSendingKind] = useState<TablePageKind | null>(null);
  const [slaDemoMode, setSlaDemoMode] = useState(false);
  const [slaForceOverflow, setSlaForceOverflow] = useState(false);
  const slaNotifiedOrderRef = useRef<string | null>(null);
  const seenGuestTicketStagesRef = useRef<Record<string, string>>({});
  const guestTicketsSeededRef = useRef(false);
  const guestPush = usePushNotifications({
    appType: 'guest',
    tableId: booking?.tableId ?? null,
  });
  const [drawerPanelTab, setDrawerPanelTab] = useState<'tab' | 'menu'>('tab');
  const [flipBarBeat, setFlipBarBeat] = useState<'tab' | 'consumable'>('tab');
  const [flipBarPaused, setFlipBarPaused] = useState(false);
  const [guestMenuCategory, setGuestMenuCategory] = useState<'all' | DrinkCatalogCategory>('all');
  const [guestMenuSearch, setGuestMenuSearch] = useState<string>('');
  const [guestMenuServeMode, setGuestMenuServeMode] = useState<Record<string, CartServeMode>>({});
  const [guestCart, setGuestCart] = useState<Record<string, number>>({});
  const [submittingGuestOrder, setSubmittingGuestOrder] = useState(false);
  const { items: guestMenuCatalog } = useLiveMenuCatalog(venueSlug);

  const filteredGuestMenu = useMemo(() => {
    const query = guestMenuSearch.trim().toLowerCase();
    return guestMenuCatalog.filter((item) => {
      if (guestMenuCategory !== 'all' && item.category !== guestMenuCategory) return false;
      if (!query) return true;
      if (item.name.toLowerCase().includes(query) || item.shortName.toLowerCase().includes(query)) {
        return true;
      }
      return Boolean(item.variants?.some((v) => v.toLowerCase().includes(query)));
    });
  }, [guestMenuCatalog, guestMenuCategory, guestMenuSearch]);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const prevCooldownActiveRef = useRef(false);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const drawerDragRef = useRef<{
    pointerId: number;
    startY: number;
    baseTranslateY: number;
    maxTranslateY: number;
    moved: boolean;
  } | null>(null);

  // Press-and-Hold Radial Satellite Menu state & refs
  const [radialPhase, setRadialPhase] = useState<'idle' | 'charging' | 'open'>('idle');
  const [radialChargeProgress, setRadialChargeProgress] = useState<number>(0);
  const [activeSatelliteKind, setActiveSatelliteKind] = useState<TablePageKind | null>(null);
  const [lastDispatchedConfirm, setLastDispatchedConfirm] = useState<{
    headline: string;
    subLabel: string;
  } | null>(null);
  const orbButtonRef = useRef<HTMLButtonElement | null>(null);
  const radialRafRef = useRef<number | null>(null);
  const confirmToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeSatelliteKindRef = useRef<TablePageKind | null>(null);
  const orbGestureRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    centerX: number;
    centerY: number;
    startMs: number;
    opened: boolean;
    dragged: boolean;
  } | null>(null);

  const lastLiveMsgRef = useRef('');
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const venueId = booking?.venueId || 'interpol-cebu';
  const isCheckedIn = Boolean(booking?.checkedInAt || booking?.status === 'checked_in');
  const [liveBookingServerName, setLiveBookingServerName] = useState<string | undefined>(undefined);

  useEffect(() => {
    setLiveBookingServerName(undefined);
    if (!open || !booking) return;
    const supabase = createNixSupabaseClient();
    if (!supabase) return;

    const bookingId = booking.id ? String(booking.id).trim() : '';
    const passCode = booking.passCode ? String(booking.passCode).trim() : '';
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(bookingId);
    if (!isUuid && !passCode) return;

    let cancelled = false;
    const fetchServerName = async () => {
      try {
        const query = supabase
          .from('bookings')
          .select('id, pass_code, server_name')
          .eq(isUuid ? 'id' : 'pass_code', isUuid ? bookingId : passCode)
          .maybeSingle();
        const { data, error } = await query;
        if (!cancelled && !error && data) {
          setLiveBookingServerName(data.server_name ? String(data.server_name).trim() : '');
        }
      } catch {
        // Ignore transient lookup error
      }
    };

    void fetchServerName();

    const channel = supabase
      .channel(`nix-patron-booking-server-${isUuid ? bookingId : passCode}-${Date.now()}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'bookings',
          filter: isUuid ? `id=eq.${bookingId}` : `pass_code=eq.${passCode}`,
        },
        (payload) => {
          const row = payload.new as Record<string, unknown> | undefined;
          if (!row) return;
          if ('server_name' in row) {
            setLiveBookingServerName(row.server_name ? String(row.server_name).trim() : '');
          }
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, [open, booking?.id, booking?.passCode]);

  const { tickets, submit: submitLiveTicket } = useLiveTickets({
    venueId,
    pollIntervalMs: 2000,
  });

  const welcomeSync = useTableWelcomeSync({
    venueId,
    tableCode: booking?.tableId ?? null,
    passCode: booking?.passCode ?? null,
    enabled: open && Boolean(booking) && isCheckedIn,
  });

  const { pages, approvedComps, sendPage } = useTablePages({
    venueId,
    pollIntervalMs: 2500,
    enabled: open && Boolean(booking) && isCheckedIn,
  });

  const { assignments: floorAssignments } = useFloorAssignments({
    venueId,
    enabled: open && Boolean(booking),
  });

  const { recordRating, getServerRatingSummary } = useServerRatings({
    venueId,
    enabled: open && Boolean(booking),
  });

  const {
    shift: venueShift,
    lastCallCountdownLabel,
    lastCallRemainingMs,
  } = useVenueShift({
    venueId,
    pollIntervalMs: 3000,
    enabled: open && Boolean(booking) && isCheckedIn,
  });

  const isGuestLastCall = venueShift.shift_status === 'LAST_CALL';
  const isGuestBarClosed =
    venueShift.shift_status === 'BAR_CLOSED' || venueShift.shift_status === 'RECONCILED';

  // Alternate Live Tab (100% fill) <-> Consumable Meter (consumedPercent% fill) every 3.5s
  useEffect(() => {
    if (!open || !isCheckedIn || drawerPanelTab !== 'tab' || flipBarPaused) return;
    const timer = window.setInterval(() => {
      setFlipBarBeat((prev) => (prev === 'tab' ? 'consumable' : 'tab'));
    }, 3500);
    return () => window.clearInterval(timer);
  }, [open, isCheckedIn, drawerPanelTab, flipBarPaused]);
  const guestLastCallShadedDeg = useMemo(() => {
    if (!isGuestLastCall) return 0;
    const startMs = venueShift.last_call_started_at
      ? new Date(venueShift.last_call_started_at).getTime()
      : 0;
    const endMs = venueShift.last_call_ends_at
      ? new Date(venueShift.last_call_ends_at).getTime()
      : 0;
    const totalMs =
      Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs
        ? endMs - startMs
        : 30 * 60 * 1000;
    const elapsedMs = Math.max(0, totalMs - Math.max(0, lastCallRemainingMs));
    return Math.max(0, Math.min(360, (elapsedMs / totalMs) * 360));
  }, [
    isGuestLastCall,
    lastCallRemainingMs,
    venueShift.last_call_ends_at,
    venueShift.last_call_started_at,
  ]);

  // Reset modal overlay, bottom sheet snap state & pager wheel cleanly whenever pass closes or stage changes
  useEffect(() => {
    if (!open || !isCheckedIn) {
      setShowEntryQrModal(false);
      setShowPaidReceipt(false);
      setDrawerSnap('peek');
      setDrawerDragY(null);
      drawerDragRef.current = null;
      setRadialPhase('idle');
      setRadialChargeProgress(0);
      setActiveSatelliteKind(null);
      activeSatelliteKindRef.current = null;
      orbGestureRef.current = null;
      setLastDispatchedConfirm(null);
      if (radialRafRef.current !== null) {
        cancelAnimationFrame(radialRafRef.current);
        radialRafRef.current = null;
      }
      if (confirmToastTimerRef.current) {
        clearTimeout(confirmToastTimerRef.current);
        confirmToastTimerRef.current = null;
      }
      if (bellRingTimerRef.current) {
        clearTimeout(bellRingTimerRef.current);
        bellRingTimerRef.current = null;
      }
      if (ackCelebrationTimerRef.current) {
        clearTimeout(ackCelebrationTimerRef.current);
        ackCelebrationTimerRef.current = null;
      }
      if (thankYouTimerRef.current) {
        clearTimeout(thankYouTimerRef.current);
        thankYouTimerRef.current = null;
      }
      if (deliveredFadeTimerRef.current) {
        clearTimeout(deliveredFadeTimerRef.current);
        deliveredFadeTimerRef.current = null;
      }
      if (deliveredClearTimerRef.current) {
        clearTimeout(deliveredClearTimerRef.current);
        deliveredClearTimerRef.current = null;
      }
      setBellTapRinging(false);
      setAckCelebration(false);
      setPostCheckoutPhase('idle');
      setSelectedStars(5);
      setSubmittingRating(false);
      setDeliveredConfirmation(null);
      setDeliveredStripIndex(0);
      prevInFlightRef.current = null;
      hasSeenUnsettledRef.current = false;
      triggeredSettlementKeyRef.current = null;
    }
    return () => {
      if (radialRafRef.current !== null) {
        cancelAnimationFrame(radialRafRef.current);
        radialRafRef.current = null;
      }
      if (confirmToastTimerRef.current) {
        clearTimeout(confirmToastTimerRef.current);
        confirmToastTimerRef.current = null;
      }
      if (bellRingTimerRef.current) {
        clearTimeout(bellRingTimerRef.current);
        bellRingTimerRef.current = null;
      }
      if (ackCelebrationTimerRef.current) {
        clearTimeout(ackCelebrationTimerRef.current);
        ackCelebrationTimerRef.current = null;
      }
      if (thankYouTimerRef.current) {
        clearTimeout(thankYouTimerRef.current);
        thankYouTimerRef.current = null;
      }
      if (deliveredFadeTimerRef.current) {
        clearTimeout(deliveredFadeTimerRef.current);
        deliveredFadeTimerRef.current = null;
      }
      if (deliveredClearTimerRef.current) {
        clearTimeout(deliveredClearTimerRef.current);
        deliveredClearTimerRef.current = null;
      }
    };
  }, [open, isCheckedIn]);

  const handleDrawerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const stageHeight = stageRef.current?.clientHeight || 560;
    const maxTranslateY = Math.max(180, stageHeight - DRAWER_PEEK_HEIGHT);
    const baseTranslateY = drawerSnap === 'peek' ? maxTranslateY : 0;
    drawerDragRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      baseTranslateY,
      maxTranslateY,
      moved: false,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors on synthetic events
    }
  };

  const handleDrawerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = drawerDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const deltaY = e.clientY - drag.startY;
    if (Math.abs(deltaY) > 6) {
      drag.moved = true;
    }
    if (drag.moved) {
      const nextY = Math.max(0, Math.min(drag.maxTranslateY, drag.baseTranslateY + deltaY));
      setDrawerDragY(nextY);
    }
  };

  const handleDrawerPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = drawerDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const deltaY = e.clientY - drag.startY;
    const wasMoved = drag.moved;
    drawerDragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    setDrawerDragY(null);

    if (!wasMoved) {
      setDrawerSnap((prev) => (prev === 'expanded' ? 'peek' : 'expanded'));
      return;
    }

    const threshold = Math.min(64, drag.maxTranslateY * 0.18);
    if (drawerSnap === 'expanded') {
      setDrawerSnap(deltaY > threshold ? 'peek' : 'expanded');
    } else {
      setDrawerSnap(deltaY < -threshold ? 'expanded' : 'peek');
    }
  };

  // Close Entry QR modal on Escape
  useEffect(() => {
    if (!showEntryQrModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowEntryQrModal(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showEntryQrModal]);

  const boothInfo = useMemo(() => {
    if (!booking) return null;
    const ratingOverrides: Record<string, number> = {};
    for (const s of INTERPOL_FLOOR_SERVERS) {
      ratingOverrides[s.key] = getServerRatingSummary(s.key).average;
    }
    return getBoothPilotInfo(
      booking.tableId,
      booking.tableName,
      tableZone,
      floorAssignments,
      ratingOverrides
    );
  }, [booking, floorAssignments, getServerRatingSummary, tableZone]);

  // Split active/unsettled vs settled/paid/closed non-canceled drink tickets for this booth
  const { unsettledTickets, settledTickets } = useMemo(() => {
    if (!booking) return { unsettledTickets: [], settledTickets: [] };
    const targetCode = normalizeBoothCode(booking.tableId);
    const unsettled: typeof tickets = [];
    const settled: typeof tickets = [];

    for (const t of tickets) {
      const statusLower = String(t.status || '').toLowerCase();
      if (statusLower === 'canceled' || statusLower === 'cancelled' || statusLower === 'void') {
        continue;
      }
      if (
        !(t.booking_id && booking.id && t.booking_id === booking.id) &&
        normalizeBoothCode(t.table_id) !== targetCode
      ) {
        continue;
      }
      if (statusLower === 'settled' || statusLower === 'paid' || statusLower === 'closed') {
        settled.push(t);
      } else {
        unsettled.push(t);
      }
    }

    return { unsettledTickets: unsettled, settledTickets: settled };
  }, [booking, tickets]);

  const hasPriorSettlement = settledTickets.length > 0;
  const isTabSettled = hasPriorSettlement && unsettledTickets.length === 0;

  // Post-Scan Welcome Orb lifecycle:
  // Active after door check-in until EITHER the assigned server scans/greets at the table
  // OR the first drink/bottle order for this session is submitted.
  const sessionOrderCount = useMemo(() => {
    const checkedInAtMs = booking?.checkedInAt ? new Date(booking.checkedInAt).getTime() : 0;
    return [...unsettledTickets, ...settledTickets].filter((t) => {
      if (!t.items || t.items.length === 0) return false;
      if (!checkedInAtMs || !Number.isFinite(checkedInAtMs)) return true;
      const createdMs = new Date(t.created_at).getTime();
      return !Number.isFinite(createdMs) || createdMs >= checkedInAtMs - 5_000;
    }).length;
  }, [booking?.checkedInAt, settledTickets, unsettledTickets]);

  const firstOrderSyncedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!open || !booking || !isCheckedIn) return;
    if (sessionOrderCount <= 0) return;
    const key = `${booking.passCode}:${booking.checkedInAt || 'active'}`;
    if (firstOrderSyncedRef.current === key) return;
    firstOrderSyncedRef.current = key;
    void recordTableFirstOrderAck({
      venueId,
      tableCode: booking.tableId,
      passCode: booking.passCode,
    });
  }, [booking, isCheckedIn, open, sessionOrderCount, venueId]);

  const isWelcomeAcknowledged = Boolean(
    booking?.status === 'seated' ||
      booking?.seatedAt ||
      booking?.welcomeAcknowledged ||
      booking?.serverScannedAt ||
      booking?.firstOrderAt ||
      welcomeSync?.welcomeAcknowledged ||
      welcomeSync?.serverScannedAt ||
      welcomeSync?.firstOrderAt ||
      sessionOrderCount > 0
  );
  const isWelcomeOrbActive = isCheckedIn && !isWelcomeAcknowledged && !isTabSettled;
  const liveServerName = (
    liveBookingServerName !== undefined ? liveBookingServerName : booking?.serverName || ''
  ).trim();
  const welcomeServerName = liveServerName;
  const welcomeOrbMessage = welcomeServerName
    ? `Welcome! Your server ${welcomeServerName} will meet you shortly`
    : 'Welcome! Your server will meet you shortly';

  const settlementSessionKey = useMemo(() => {
    if (!booking || !isTabSettled) return null;
    const ids = settledTickets
      .map((t) => t.idempotency_key || t.id)
      .sort()
      .join(',');
    return `${booking.passCode.toUpperCase()}:${ids}`;
  }, [booking, isTabSettled, settledTickets]);

  // Trigger post-checkout Server Rating modal immediately when Supabase booking status transitions to 'billed_out'
  useEffect(() => {
    if (!open || !booking || postCheckoutPhase !== 'idle') return;
    if (booking.status === 'billed_out') {
      triggeredSettlementKeyRef.current = settlementSessionKey;
      setShowEntryQrModal(false);
      setSelectedStars(5);
      setPostCheckoutPhase('rate');
    }
  }, [booking, open, postCheckoutPhase, settlementSessionKey]);

  // Trigger post-checkout Server Rating modal once when the checked-in session's tab settles
  useEffect(() => {
    if (!open || !booking || !isCheckedIn) return;

    if (unsettledTickets.length > 0) {
      hasSeenUnsettledRef.current = true;
      return;
    }

    if (!isTabSettled || !settlementSessionKey) return;
    if (triggeredSettlementKeyRef.current === settlementSessionKey) return;

    const checkedInMs = booking.checkedInAt ? new Date(booking.checkedInAt).getTime() : 0;
    const hasSessionSettledTicket = settledTickets.some((t) => {
      const ts = new Date(t.updated_at || t.created_at).getTime();
      return !checkedInMs || ts >= checkedInMs - 15_000;
    });

    if (!hasSeenUnsettledRef.current && !hasSessionSettledTicket) return;

    triggeredSettlementKeyRef.current = settlementSessionKey;
    setShowEntryQrModal(false);
    setSelectedStars(5);
    setPostCheckoutPhase('rate');
  }, [
    open,
    booking,
    isCheckedIn,
    unsettledTickets.length,
    isTabSettled,
    settlementSessionKey,
    settledTickets,
  ]);

  // Active in-flight order tracker for Peek Mode:
  // Node 0 (Order Sent): pending/cached/sent
  // Node 1 (Pouring at Bar): preparing/making/ready/poured/completed (bumped by bar-display)
  // Node 2 (On the Way): picked_up (server confirmed pickup from bar, en route to booth)
  const activeOrderTracker = useMemo(() => {
    const inFlight = unsettledTickets.filter((t) => {
      if (!t.items || t.items.length === 0) return false;
      const s = String(t.status || '').toLowerCase();
      return (
        s === 'pending' ||
        s === 'cached' ||
        s === 'sent' ||
        s === 'preparing' ||
        s === 'making' ||
        s === 'ready' ||
        s === 'poured' ||
        s === 'completed' ||
        s === 'picked_up'
      );
    });

    if (inFlight.length === 0) return null;

    let stageIndex: 0 | 1 | 2 = 0;
    for (const t of inFlight) {
      const s = String(t.status || '').toLowerCase();
      if (s === 'picked_up') {
        stageIndex = 2;
        break;
      }
      if (
        s === 'preparing' ||
        s === 'making' ||
        s === 'ready' ||
        s === 'poured' ||
        s === 'completed'
      ) {
        stageIndex = 1;
      }
    }

    const aggregated: Array<{ name: string; qty: number }> = [];
    const byName = new Map<string, { name: string; qty: number }>();
    for (const t of inFlight) {
      for (const item of t.items) {
        const cleanName = item.name.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
        const key = item.sku_id || cleanName.toLowerCase();
        const existing = byName.get(key);
        if (existing) {
          existing.qty += item.qty;
        } else {
          const entry = { name: cleanName, qty: item.qty };
          byName.set(key, entry);
          aggregated.push(entry);
        }
      }
    }

    const primary = aggregated[0];
    const extraCount = Math.max(0, aggregated.length - 1);
    const summaryLabel = primary
      ? `${primary.qty}× ${primary.name}${extraCount > 0 ? ` • +${extraCount} more` : ''}`
      : 'Active Booth Order';

    const stageLabel =
      stageIndex === 2 ? 'On the Way' : stageIndex === 1 ? 'Pouring at Bar' : 'Order Sent';

    const validTimestamps = inFlight
      .map((t) => new Date(t.created_at).getTime())
      .filter((ms) => Number.isFinite(ms) && ms > 0);
    const createdAtMs =
      validTimestamps.length > 0 ? Math.min(...validTimestamps) : Date.now();

    return {
      stageIndex,
      stageLabel,
      summaryLabel,
      createdAtMs,
      ticketCount: inFlight.length,
      ticketKeys: inFlight.map((t) => t.idempotency_key || t.id),
    };
  }, [unsettledTickets]);

  // Delivered order history for the current booth session (most-recent first)
  const deliveredOrderHistory = useMemo(() => {
    const delivered = unsettledTickets
      .filter((t) => {
        if (!t.items || t.items.length === 0) return false;
        return String(t.status || '').toLowerCase() === 'delivered';
      })
      .sort((a, b) => {
        const aMs = new Date(a.delivered_at || a.updated_at || a.created_at).getTime();
        const bMs = new Date(b.delivered_at || b.updated_at || b.created_at).getTime();
        return bMs - aMs;
      });

    return delivered.map((t) => {
      const aggregated: Array<{ name: string; qty: number }> = [];
      const byName = new Map<string, { name: string; qty: number }>();
      for (const item of t.items) {
        const cleanName = item.name.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
        const key = item.sku_id || cleanName.toLowerCase();
        const existing = byName.get(key);
        if (existing) {
          existing.qty += item.qty;
        } else {
          const entry = { name: cleanName, qty: item.qty };
          byName.set(key, entry);
          aggregated.push(entry);
        }
      }
      const primary = aggregated[0];
      const extraCount = Math.max(0, aggregated.length - 1);
      const summaryLabel = primary
        ? `${primary.qty}× ${primary.name}${extraCount > 0 ? ` • +${extraCount} more` : ''}`
        : 'VIP Booth Order';

      const tsIso = t.delivered_at || t.updated_at || t.created_at;
      let timeLabel = '';
      try {
        timeLabel = new Date(tsIso).toLocaleTimeString('en-PH', {
          hour: 'numeric',
          minute: '2-digit',
        });
      } catch {
        timeLabel = '';
      }

      return {
        id: t.idempotency_key || t.id,
        summaryLabel,
        timeLabel,
      };
    });
  }, [unsettledTickets]);

  // Hide newly delivered ticket from the decayed strip until its ~1.5s "Delivered ✓" flash collapses into it
  const visibleDeliveredHistory = useMemo(() => {
    if (!deliveredConfirmation || activeOrderTracker) return deliveredOrderHistory;
    const flashingSet = new Set(deliveredConfirmation.ticketKeys);
    return deliveredOrderHistory.filter((item) => !flashingSet.has(item.id));
  }, [deliveredOrderHistory, deliveredConfirmation, activeOrderTracker]);

  const latestDeliveredId = visibleDeliveredHistory[0]?.id ?? null;

  // Snap delivered history strip back to index 0 (most recent) whenever a new round lands in history
  useEffect(() => {
    setDeliveredStripIndex(0);
    if (deliveredStripRef.current) {
      deliveredStripRef.current.scrollTo({ left: 0, behavior: 'smooth' });
    }
  }, [visibleDeliveredHistory.length, latestDeliveredId]);

  // Foreground & non-installed iOS Safari Realtime fallback:
  // Watch live Supabase ticket status transitions for this table and pop a gold/purple toast + chime
  useEffect(() => {
    if (!open || !booking || !isCheckedIn) {
      guestTicketsSeededRef.current = false;
      seenGuestTicketStagesRef.current = {};
      return;
    }

    const toDeliveryStage = (
      rawStatus: string | undefined
    ): 'confirmed' | 'preparing' | 'on_the_way' | 'served' | null => {
      const s = String(rawStatus || '').toLowerCase();
      if (s === 'pending' || s === 'sent' || s === 'confirmed') return 'confirmed';
      if (s === 'preparing' || s === 'making' || s === 'ready') return 'preparing';
      if (s === 'picked_up' || s === 'on_the_way' || s === 'out_for_delivery') {
        return 'on_the_way';
      }
      if (s === 'delivered' || s === 'served') return 'served';
      return null;
    };

    if (!guestTicketsSeededRef.current) {
      for (const t of unsettledTickets) {
        const key = t.idempotency_key || t.id;
        const stage = toDeliveryStage(t.status);
        if (key && stage) {
          seenGuestTicketStagesRef.current[key] = stage;
        }
      }
      guestTicketsSeededRef.current = true;
      return;
    }

    const tableLabel = booking.tableName || booking.tableId;
    for (const t of unsettledTickets) {
      const key = t.idempotency_key || t.id;
      const nextStage = toDeliveryStage(t.status);
      if (!key || !nextStage) continue;
      const prevStage = seenGuestTicketStagesRef.current[key];
      if (prevStage === nextStage) continue;
      seenGuestTicketStagesRef.current[key] = nextStage;

      if (nextStage === 'confirmed') {
        guestPush.triggerInAppAlert(
          {
            title: `Order Confirmed • Table ${tableLabel}`,
            body: `Your order for ${tableLabel} has been confirmed.`,
            accent: 'violet',
          },
          'default'
        );
      } else if (nextStage === 'preparing') {
        guestPush.triggerInAppAlert(
          {
            title: `Preparing Your Order • Table ${tableLabel}`,
            body: `The bar is preparing your drinks for ${tableLabel}.`,
            accent: 'gold',
          },
          'default'
        );
      } else if (nextStage === 'on_the_way') {
        guestPush.triggerInAppAlert(
          {
            title: `On the Way • Table ${tableLabel}`,
            body: `Your server is heading to ${tableLabel} with your order.`,
            accent: 'gold',
          },
          'ready'
        );
      } else if (nextStage === 'served') {
        guestPush.triggerInAppAlert(
          {
            title: `Served • Table ${tableLabel}`,
            body: `Your order has been delivered to ${tableLabel}. Enjoy!`,
            accent: 'emerald',
          },
          'ready'
        );
      }
    }
  }, [open, booking, isCheckedIn, unsettledTickets, guestPush]);

  // Trigger push + in-app alert when an in-flight order crosses the SLA delay threshold
  useEffect(() => {
    if (!open || !booking || !isCheckedIn || !activeOrderTracker) {
      if (!activeOrderTracker) {
        slaNotifiedOrderRef.current = null;
      }
      return;
    }
    const isStillPouring =
      activeOrderTracker.stageIndex === 0 || activeOrderTracker.stageIndex === 1;
    if (!isStillPouring) return;

    const elapsedSec = Math.max(0, Math.floor((nowMs - activeOrderTracker.createdAtMs) / 1000));
    const thresholdSec = slaDemoMode
      ? ORDER_PREP_SLA_DEMO_SECONDS
      : ORDER_PREP_SLA_SECONDS;
    const isDelayed = slaForceOverflow || elapsedSec >= thresholdSec;
    const orderFingerprint = activeOrderTracker.ticketKeys.join('|');

    if (isDelayed && slaNotifiedOrderRef.current !== orderFingerprint) {
      slaNotifiedOrderRef.current = orderFingerprint;
      const serverName = boothInfo?.assignedServer.name ?? 'your server';
      guestPush.triggerInAppAlert(
        {
          title: 'Sorry for the Wait',
          body: `Your order is taking longer than usual — we alerted ${serverName} to check on it.`,
          accent: 'gold',
        },
        'urgent'
      );
      void sendPushNotification({
        appType: 'staff',
        staffId: boothInfo?.assignedServer.name ?? null,
        tableId: booking.tableId,
        title: `SLA Delay • ${booking.tableName}`,
        body: `${activeOrderTracker.summaryLabel} exceeded prep SLA — please check bar.`,
        tag: `sla-${booking.tableId}`,
        urgent: true,
        accent: 'rose',
      });
    }
  }, [
    open,
    booking,
    isCheckedIn,
    activeOrderTracker,
    nowMs,
    slaDemoMode,
    slaForceOverflow,
    boothInfo?.assignedServer.name,
    guestPush,
  ]);

  // Briefly flash "Delivered ✓" (~1.5s), then smoothly decay into the compact muted bottom history strip
  useEffect(() => {
    if (!open || !booking || !isCheckedIn) return;

    if (activeOrderTracker) {
      prevInFlightRef.current = {
        keys: activeOrderTracker.ticketKeys,
        summaryLabel: activeOrderTracker.summaryLabel,
      };
      if (deliveredFadeTimerRef.current) {
        clearTimeout(deliveredFadeTimerRef.current);
        deliveredFadeTimerRef.current = null;
      }
      if (deliveredClearTimerRef.current) {
        clearTimeout(deliveredClearTimerRef.current);
        deliveredClearTimerRef.current = null;
      }
      setDeliveredConfirmation(null);
      return;
    }

    const prevInFlight = prevInFlightRef.current;
    if (!prevInFlight) return;
    prevInFlightRef.current = null;

    const deliveredKeys = unsettledTickets
      .filter((t) => {
        const key = t.idempotency_key || t.id;
        return prevInFlight.keys.includes(key) && String(t.status || '').toLowerCase() === 'delivered';
      })
      .map((t) => t.idempotency_key || t.id);

    if (deliveredKeys.length === 0) return;

    setDeliveredConfirmation({
      summaryLabel: prevInFlight.summaryLabel,
      ticketKeys: deliveredKeys,
      fading: false,
    });

    if (deliveredFadeTimerRef.current) clearTimeout(deliveredFadeTimerRef.current);
    if (deliveredClearTimerRef.current) clearTimeout(deliveredClearTimerRef.current);

    // Show DELIVERED inside the hero orb for 2.5s, then smoothly hand off to the muted bottom strip
    deliveredFadeTimerRef.current = setTimeout(() => {
      setDeliveredConfirmation((prev) => (prev ? { ...prev, fading: true } : null));
      deliveredFadeTimerRef.current = null;
    }, 2150);

    deliveredClearTimerRef.current = setTimeout(() => {
      setDeliveredConfirmation(null);
      deliveredClearTimerRef.current = null;
    }, 2500);
  }, [open, booking, isCheckedIn, activeOrderTracker, unsettledTickets]);

  // Aggregate active unpaid items (pre-ordered bottles only before first settlement + unsettled POS tickets)
  const unsettledTabItems = useMemo<LiveTabLineItem[]>(() => {
    if (!booking) return [];
    const byKey = new Map<string, LiveTabLineItem>();

    if (!hasPriorSettlement) {
      for (const bottle of booking.preorderedBottles || []) {
        if (bottle.qty <= 0) continue;
        const key = `pre-${bottle.id}`;
        byKey.set(key, {
          key,
          name: bottle.name,
          qty: bottle.qty,
          unitPricePhp: bottle.price,
          lineTotalPhp: bottle.qty * bottle.price,
          source: 'preorder',
        });
      }
    }

    for (const ticket of unsettledTickets) {
      for (const item of ticket.items) {
        const key = `live-${item.sku_id}`;
        const existing = byKey.get(key);
        if (existing) {
          existing.qty += item.qty;
          existing.lineTotalPhp += item.qty * item.unit_price_php;
        } else {
          byKey.set(key, {
            key,
            name: item.name,
            qty: item.qty,
            unitPricePhp: item.unit_price_php,
            lineTotalPhp: item.qty * item.unit_price_php,
            source: 'live',
          });
        }
      }
    }

    return Array.from(byKey.values());
  }, [booking, hasPriorSettlement, unsettledTickets]);

  // Aggregate paid / settled items for the collapsible "Paid Receipt" list
  const settledTabItems = useMemo<LiveTabLineItem[]>(() => {
    if (!booking || !hasPriorSettlement) return [];
    const byKey = new Map<string, LiveTabLineItem>();

    for (const bottle of booking.preorderedBottles || []) {
      if (bottle.qty <= 0) continue;
      const key = `pre-${bottle.id}`;
      byKey.set(key, {
        key,
        name: bottle.name,
        qty: bottle.qty,
        unitPricePhp: bottle.price,
        lineTotalPhp: bottle.qty * bottle.price,
        source: 'preorder',
      });
    }

    for (const ticket of settledTickets) {
      for (const item of ticket.items) {
        const key = `settled-${item.sku_id}`;
        const existing = byKey.get(key);
        if (existing) {
          existing.qty += item.qty;
          existing.lineTotalPhp += item.qty * item.unit_price_php;
        } else {
          byKey.set(key, {
            key,
            name: item.name,
            qty: item.qty,
            unitPricePhp: item.unit_price_php,
            lineTotalPhp: item.qty * item.unit_price_php,
            source: 'live',
          });
        }
      }
    }

    return Array.from(byKey.values());
  }, [booking, hasPriorSettlement, settledTickets]);

  const boothApprovedComps = useMemo(() => {
    if (!booking) return [];
    const targetCode = normalizeBoothCode(booking.tableId);
    return approvedComps.filter((c) => normalizeBoothCode(c.tableCode) === targetCode);
  }, [booking, approvedComps]);

  const unsettledGrossPhp = useMemo(
    () => unsettledTabItems.reduce((sum, item) => sum + item.lineTotalPhp, 0),
    [unsettledTabItems]
  );

  const settledGrossPhp = useMemo(
    () => settledTabItems.reduce((sum, item) => sum + item.lineTotalPhp, 0),
    [settledTabItems]
  );

  const totalOrderedPhp = unsettledGrossPhp + settledGrossPhp;

  const approvedCompsPhp = useMemo(
    () => boothApprovedComps.reduce((sum, c) => sum + Math.max(0, c.discountAmountPhp), 0),
    [boothApprovedComps]
  );

  // Latest silent table page for this guest's booth
  const latestBoothPage = useMemo(() => {
    if (!booking) return null;
    const targetCode = normalizeBoothCode(booking.tableId);
    return pages.find((p) => normalizeBoothCode(p.table_code) === targetCode) || null;
  }, [booking, pages]);

  const isLatestPageAcknowledged = Boolean(
    latestBoothPage &&
      (latestBoothPage.status === 'acknowledged' ||
        String(latestBoothPage.status).toLowerCase() === 'on_it')
  );

  const cooldownTotalMs = TABLE_PAGE_COOLDOWN_SECONDS * 1000;
  const cooldownElapsedMs = useMemo(() => {
    if (!latestBoothPage) return cooldownTotalMs;
    return Math.max(0, nowMs - new Date(latestBoothPage.created_at).getTime());
  }, [cooldownTotalMs, latestBoothPage, nowMs]);

  // Clear remaining radial cooldown sweep immediately once staff acknowledges the page
  const cooldownRemainingMs =
    latestBoothPage && !isLatestPageAcknowledged
      ? Math.max(0, cooldownTotalMs - cooldownElapsedMs)
      : 0;
  const cooldownRemainingSec = Math.ceil(cooldownRemainingMs / 1000);
  const cooldownUnshadedDeg =
    cooldownRemainingMs > 0
      ? Math.max(0, Math.min(360, (cooldownElapsedMs / cooldownTotalMs) * 360))
      : 360;
  const isCooldownActive = cooldownRemainingMs > 0;

  // Trigger celebratory Thumbs-Up morph (~3s) when server taps "On It" / acknowledges active page
  useEffect(() => {
    if (!latestBoothPage) {
      prevPageStatusRef.current = null;
      return;
    }

    const prev = prevPageStatusRef.current;
    prevPageStatusRef.current = { id: latestBoothPage.id, status: latestBoothPage.status };

    const transitionedToAck =
      isLatestPageAcknowledged &&
      prev?.id === latestBoothPage.id &&
      prev.status !== 'acknowledged' &&
      String(prev.status).toLowerCase() !== 'on_it';

    const freshlyAckedMs = latestBoothPage.acknowledged_at
      ? Date.now() - new Date(latestBoothPage.acknowledged_at).getTime()
      : Number.POSITIVE_INFINITY;
    const isFreshlyAcked = isLatestPageAcknowledged && freshlyAckedMs >= 0 && freshlyAckedMs < 4000;

    if (
      (transitionedToAck || isFreshlyAcked) &&
      !celebratedAckIdsRef.current.has(latestBoothPage.id)
    ) {
      celebratedAckIdsRef.current.add(latestBoothPage.id);
      setBellTapRinging(false);
      setAckCelebration(true);

      if (ackCelebrationTimerRef.current) {
        clearTimeout(ackCelebrationTimerRef.current);
      }
      ackCelebrationTimerRef.current = setTimeout(() => {
        setAckCelebration(false);
        setHeroReadyPulse(true);
        ackCelebrationTimerRef.current = setTimeout(() => {
          setHeroReadyPulse(false);
          ackCelebrationTimerRef.current = null;
        }, 750);
      }, 3000);
    }
  }, [latestBoothPage, isLatestPageAcknowledged]);

  // Smooth 100ms ticker during active 60s radial clock-sweep cooldown (quiet 1s ticker when idle)
  useEffect(() => {
    if (!open || !booking || !isCheckedIn) return;
    setNowMs(Date.now());
    const intervalMs = isCooldownActive || Boolean(sendingKind) ? 100 : 1000;
    const id = window.setInterval(() => setNowMs(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [open, booking, isCheckedIn, isCooldownActive, sendingKind]);

  // Subtle completion pulse when the radial cooldown sweep hits 360deg (0s remaining) naturally
  useEffect(() => {
    const wasActive = prevCooldownActiveRef.current;
    prevCooldownActiveRef.current = isCooldownActive;
    if (wasActive && !isCooldownActive && !isLatestPageAcknowledged) {
      setHeroReadyPulse(true);
      const timer = window.setTimeout(() => setHeroReadyPulse(false), 850);
      return () => window.clearTimeout(timer);
    }
  }, [isCooldownActive, isLatestPageAcknowledged]);

  if (!open || !booking || !boothInfo) return null;

  const netOrderedPhp = Math.max(0, totalOrderedPhp - approvedCompsPhp);
  const minSpendPct = isTabSettled
    ? 100
    : booking.minSpend <= 0
      ? 100
      : Math.min(100, Math.round((netOrderedPhp / booking.minSpend) * 100));
  const minSpendMet = isTabSettled || (netOrderedPhp >= booking.minSpend && booking.minSpend > 0);
  const minSpendRemainingPhp = isTabSettled
    ? 0
    : Math.max(0, booking.minSpend - netOrderedPhp);

  // Never double-charge already-settled rounds or minimum spend if new drinks are ordered after settlement
  const remainingBalanceDue = isTabSettled
    ? 0
    : hasPriorSettlement
      ? Math.max(0, unsettledGrossPhp - approvedCompsPhp)
      : Math.max(
          0,
          Math.max(booking.minSpend, unsettledGrossPhp) - approvedCompsPhp - booking.deposit
        );

  const handleSendTablePage = async (kind: TablePageKind) => {
    if (sendingKind || cooldownRemainingSec > 0 || ackCelebration) return;
    if (bellRingTimerRef.current) {
      clearTimeout(bellRingTimerRef.current);
    }
    setBellTapRinging(true);
    bellRingTimerRef.current = setTimeout(() => {
      setBellTapRinging(false);
      bellRingTimerRef.current = null;
    }, 820);

    setSendingKind(kind);
    try {
      const created = await sendPage({
        tableCode: booking.tableId,
        tableName: booking.tableName,
        zone: tableZone,
        guestName: booking.guestName,
        kind,
        assignedHostOverride: boothInfo.assignedServer.name,
      });
      setNowMs(Date.now());
      const satSpec = RADIAL_SATELLITES.find((s) => s.kind === kind);
      const serverName = created.assigned_host || liveServerName || 'VIP Server';
      if (confirmToastTimerRef.current) {
        clearTimeout(confirmToastTimerRef.current);
      }
      setLastDispatchedConfirm({
        headline: satSpec ? satSpec.sentHeadline : `${serverName.toUpperCase()} NOTIFIED`,
        subLabel:
          kind === 'call_server'
            ? 'HEADING TO YOUR BOOTH'
            : `SENT TO ${serverName.toUpperCase()}`,
      });
      confirmToastTimerRef.current = setTimeout(() => {
        setLastDispatchedConfirm(null);
        confirmToastTimerRef.current = null;
      }, 2800);
      onToast(
        kind === 'call_server'
          ? `${serverName} notified • Heading to your booth`
          : `Sent "${created.label}" to ${serverName}`,
        'success'
      );

      void sendPushNotification({
        appType: 'staff',
        staffId: serverName,
        tableId: booking.tableId,
        fallbackToAllStaff: true,
        type: 'table_request',
        requestId: created.id,
        url: `/?ackRequestId=${encodeURIComponent(created.id)}`,
        actions: [{ action: 'ack_request', title: "I'm on it" }],
        title: `Table ${booking.tableName} Needs Assistance`,
        body: `${booking.guestName} requested ${created.label}`,
        tag: `table-request-${created.id}`,
        renotify: true,
        urgent: true,
        accent: 'gold',
      });
    } finally {
      setSendingKind(null);
    }
  };

  const resetRadialMenu = () => {
    if (radialRafRef.current !== null) {
      cancelAnimationFrame(radialRafRef.current);
      radialRafRef.current = null;
    }
    orbGestureRef.current = null;
    activeSatelliteKindRef.current = null;
    setActiveSatelliteKind(null);
    setRadialPhase('idle');
    setRadialChargeProgress(0);
  };

  const handleHeroOrbPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (isPagerLocked || ackCelebration || sendingKind) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    if (booking?.tableId) {
      void guestPush.requestAndSubscribePush({
        appType: 'guest',
        tableId: booking.tableId,
      });
    }
    const rect = orbButtonRef.current?.getBoundingClientRect();
    const centerX = rect ? rect.left + rect.width / 2 : e.clientX;
    const centerY = rect ? rect.top + rect.height / 2 : e.clientY;
    const startMs = performance.now();

    orbGestureRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      centerX,
      centerY,
      startMs,
      opened: false,
      dragged: false,
    };
    activeSatelliteKindRef.current = null;
    setActiveSatelliteKind(null);
    setRadialPhase('charging');
    setRadialChargeProgress(0);

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors on synthetic events
    }

    const tickCharge = (now: number) => {
      const gesture = orbGestureRef.current;
      if (!gesture || gesture.pointerId !== e.pointerId) return;
      const elapsed = now - gesture.startMs;
      const pct = Math.max(0, Math.min(1, elapsed / RADIAL_HOLD_MS));
      setRadialChargeProgress(pct);
      if (elapsed >= RADIAL_HOLD_MS) {
        gesture.opened = true;
        radialRafRef.current = null;
        setRadialPhase('open');
        setRadialChargeProgress(1);
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(12);
        }
        return;
      }
      radialRafRef.current = requestAnimationFrame(tickCharge);
    };
    radialRafRef.current = requestAnimationFrame(tickCharge);
  };

  const handleHeroOrbPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const gesture = orbGestureRef.current;
    if (!gesture || gesture.pointerId !== e.pointerId) return;

    if (Math.hypot(e.clientX - gesture.startX, e.clientY - gesture.startY) > 14) {
      gesture.dragged = true;
    }

    if (!gesture.opened) return;

    const dx = e.clientX - gesture.centerX;
    const dy = e.clientY - gesture.centerY;
    const dist = Math.hypot(dx, dy);

    let nextKind: TablePageKind | null = null;
    if (dist >= 58 && dist <= 198) {
      let bestDist = Infinity;
      for (const sat of RADIAL_SATELLITES) {
        const dSat = Math.hypot(dx - sat.dx, dy - sat.dy);
        if (dSat < 78 && dSat < bestDist) {
          bestDist = dSat;
          nextKind = sat.kind;
        }
      }
    }

    if (nextKind !== activeSatelliteKindRef.current) {
      activeSatelliteKindRef.current = nextKind;
      setActiveSatelliteKind(nextKind);
      if (nextKind && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(15);
      }
    }
  };

  const handleHeroOrbPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const gesture = orbGestureRef.current;
    if (!gesture || gesture.pointerId !== e.pointerId) return;

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }

    const wasOpen = gesture.opened;
    const wasDragged = gesture.dragged;
    const elapsed = performance.now() - gesture.startMs;
    const chosenKind = activeSatelliteKindRef.current;

    resetRadialMenu();

    if (wasOpen) {
      if (chosenKind) {
        void handleSendTablePage(chosenKind);
      }
      return;
    }

    // Quick Tap (< 300ms release without dragging)
    if (elapsed < RADIAL_HOLD_MS && !wasDragged) {
      if (isWelcomeOrbActive) {
        // Surface the patron's Entry QR pass so the arriving server can scan & greet immediately
        setShowEntryQrModal(true);
        return;
      }
      void handleSendTablePage('call_server');
    }
  };

  const handleHeroOrbPointerCancel = (e: React.PointerEvent<HTMLButtonElement>) => {
    const gesture = orbGestureRef.current;
    if (!gesture || gesture.pointerId !== e.pointerId) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    resetRadialMenu();
  };

  const handleFinishPostCheckout = (rating: number | null) => {
    if (submittingRating) return;
    setSubmittingRating(true);

    const createdAt = new Date().toISOString();
    if (rating !== null) {
      void recordRating({
        booth_id: boothInfo.code,
        server_name: liveServerName || 'VIP Server',
        rating,
        created_at: createdAt,
      });
    }

    setSubmittingRating(false);
    setPostCheckoutPhase('thank_you');

    if (thankYouTimerRef.current) {
      clearTimeout(thankYouTimerRef.current);
    }
    const passCodeToClear = booking.passCode;
    thankYouTimerRef.current = setTimeout(() => {
      thankYouTimerRef.current = null;
      setPostCheckoutPhase('idle');
      if (onCompleteCheckoutSession) {
        onCompleteCheckoutSession(passCodeToClear);
      } else {
        onCloseToMap();
      }
    }, 2500);
  };

  const announceCopy = (ok: boolean, url: string) => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    setCopyStatus(ok ? 'copied' : 'failed');

    let msg = ok ? 'Copied split link' : 'Copy failed';
    if (msg === lastLiveMsgRef.current) {
      msg += '\u00A0'; // Ensures VoiceOver re-announces identical repeated messages
    }
    lastLiveMsgRef.current = msg;
    setLiveMessage(msg);

    if (ok) {
      onToast(`Split link copied: ${url}`, 'success');
    } else {
      onToast('Clipboard unavailable — share code manually.', 'warn');
    }

    copyTimerRef.current = setTimeout(() => {
      setCopyStatus('idle');
      setLiveMessage('');
    }, 2000);
  };

  const handleCopySplitLink = async () => {
    const url = `https://interpol.nix.ph/split/${booking.passCode}`;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else if (!legacyCopy(url)) {
        throw new Error('Copy failed');
      }
      announceCopy(true, url);
    } catch {
      const fallbackOk = legacyCopy(url);
      announceCopy(fallbackOk, url);
    }
  };

  const handleSavePass = () => {
    const summary = [
      'NIX VIP FAST-PASS — INTERPOL CEBU',
      `Pass Code: ${booking.passCode}`,
      `Assigned Space: ${boothInfo.spaceLabel}`,
      `VIP Host: Hosted by ${boothInfo.assignedHost}`,
      `Date: ${booking.dateLabel} • 10:30 PM`,
      `Guest: ${booking.guestName} (${booking.guestCount} Pax)`,
      `Escrow Paid: ${formatPHP(booking.deposit)}`,
      `Remaining Balance Due: ${formatPHP(remainingBalanceDue)}`,
      `Promoter: ${booking.promoterHandle}`,
    ].join('\n');

    try {
      const blob = new Blob([summary], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${booking.passCode}.txt`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // Fallback to toast confirmation
    }
    onToast('VIP Pass saved & sent via SMS!', 'success');
  };

  const passBadgeLabel =
    booking.paymentBadge ??
    (booking.paymentMethod === 'instapay_qr'
      ? 'PENDING VERIFICATION'
      : booking.paymentMethod === 'pay_at_door'
        ? 'PAY AT DOOR'
        : 'ESCROW PAID');

  const isPendingVerification = passBadgeLabel === 'PENDING VERIFICATION';
  const isPayAtDoor = passBadgeLabel === 'PAY AT DOOR';
  const isOwnersTable = Boolean(
    booking &&
      (normalizeBoothCode(booking.tableId) === "OWNER'S TABLE" ||
        booking.tableName.toUpperCase().includes('OWNER'))
  );

  const renderFastPassCard = (qrSize: number) => (
    <div
      className={`w-full rounded-3xl p-4 relative overflow-hidden ${
        isOwnersTable
          ? 'bg-gradient-to-b from-[#1E160A] via-[#161108] to-[#0D0904] border border-[#E5B869]/80 shadow-[0_0_32px_rgba(229,184,105,0.28)]'
          : 'vip-pass-card'
      }`}
    >
      <div
        className={`absolute -right-8 -top-8 w-28 h-28 rounded-full blur-xl pointer-events-none ${
          isOwnersTable ? 'bg-[#E5B869]/25' : 'bg-fuchsia-500/20'
        }`}
      />

      <div
        className={`flex items-start justify-between border-b pb-3 gap-2 ${
          isOwnersTable ? 'border-[#E5B869]/25' : 'border-purple-400/20'
        }`}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            {isOwnersTable && (
              <svg
                className="w-3.5 h-3.5 text-[#E5B869] shrink-0"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M3 18h18v2H3v-2zm0-2l2-9 4.5 4L12 5l2.5 6L19 7l2 9H3z" />
              </svg>
            )}
            <span
              className={`text-[10px] tracking-[0.22em] font-bold uppercase block ${
                isOwnersTable ? 'text-[#E5B869]' : 'text-purple-300'
              }`}
            >
              {isOwnersTable ? "OWNER'S VIP PASS" : 'VIP FAST-PASS'}
            </span>
          </div>
          <h2
            className={`font-display font-extrabold text-xl mt-0.5 truncate ${
              isOwnersTable ? 'text-[#F7DC9E]' : 'text-white'
            }`}
          >
            {booking.tableName.toUpperCase()}
          </h2>
          <p
            className={`text-xs mt-0.5 ${
              isOwnersTable ? 'text-[#F5D28E]/80' : 'text-purple-200/80'
            }`}
          >
            {booking.dateLabel} • 10:30 PM
          </p>
        </div>
        <div className="text-right shrink-0">
          <span
            className={`inline-flex items-center px-2 py-0.5 rounded-md text-[9.5px] font-extrabold uppercase tracking-wider border ${
              isPendingVerification
                ? 'bg-amber-500/20 text-amber-200 border-amber-400/45'
                : isPayAtDoor
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/45'
                  : isOwnersTable
                    ? 'bg-[#E5B869]/15 text-[#F5D28E] border-[#E5B869]/45'
                    : 'bg-emerald-500/20 text-emerald-300 border-emerald-400/35'
            }`}
          >
            {passBadgeLabel}
          </span>
          <p
            className={`font-display font-extrabold text-sm mt-1 tabular-nums ${
              isOwnersTable ? 'text-[#F7DC9E]' : 'text-white'
            }`}
          >
            {isPayAtDoor ? `Min ${formatPHP(booking.minSpend)}` : formatPHP(booking.deposit)}
          </p>
        </div>
      </div>

      {/* Centered Circular VIP Pass Halo + High-Contrast Scannable Door QR Code */}
      <div className="my-4 flex flex-col items-center text-center">
        <div
          className={`relative p-5 rounded-full border-2 flex items-center justify-center shadow-[0_12px_36px_rgba(0,0,0,0.65)] ${
            isOwnersTable
              ? 'bg-gradient-to-b from-[#E5B869]/25 via-[#1C1409] to-[#0C0904] border-[#E5B869]/85 shadow-[0_0_38px_rgba(229,184,105,0.38)]'
              : isPendingVerification
                ? 'bg-gradient-to-b from-amber-500/20 via-[#160D2E] to-[#0B0618] border-amber-400/65 shadow-[0_0_32px_rgba(245,158,11,0.28)]'
                : isPayAtDoor
                  ? 'bg-gradient-to-b from-cyan-500/20 via-[#160D2E] to-[#0B0618] border-cyan-400/60 shadow-[0_0_32px_rgba(6,182,212,0.28)]'
                  : 'bg-gradient-to-b from-purple-500/25 via-[#160D2E] to-[#0B0618] border-purple-400/65 shadow-[0_0_32px_rgba(168,85,247,0.3)]'
          }`}
        >
          <div
            className={`bg-white p-2.5 rounded-2xl shadow-inner ${
              isOwnersTable ? 'ring-2 ring-[#E5B869]/50' : ''
            }`}
          >
            <QRCodeSVG
              value={booking.qrToken || booking.passCode || booking.id}
              size={Math.min(qrSize, 132)}
              bgColor="#FFFFFF"
              fgColor="#07040F"
              level="M"
              title={`VIP Door QR Pass ${booking.passCode}`}
            />
          </div>
        </div>
        <span
          className={`mt-2.5 font-mono text-xs font-bold tracking-[0.18em] ${
            isOwnersTable ? 'text-[#F7DC9E]' : 'text-purple-100'
          }`}
        >
          {booking.passCode}
        </span>
        {booking.paymentReference && (
          <span className="mt-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 font-mono text-[10px] font-bold text-amber-200">
            InstaPay Ref: {booking.paymentReference}
          </span>
        )}
        <p
          className={`text-[11px] mt-1 ${
            isOwnersTable ? 'text-[#F5D28E]/80' : 'text-purple-200/80'
          }`}
        >
          <strong className={isOwnersTable ? 'text-[#F7DC9E]' : 'text-white'}>
            {booking.guestName}
          </strong>{' '}
          ({booking.guestCount} Pax) •{' '}
          <span
            className={`font-semibold ${
              isOwnersTable ? 'text-[#E5B869]' : 'text-purple-300'
            }`}
          >
            {booking.promoterHandle}
          </span>
        </p>
      </div>

      <div
        className={`pt-2.5 border-t border-dashed flex items-center justify-between text-[11px] ${
          isOwnersTable
            ? 'border-[#E5B869]/30 text-[#F5D28E]/85'
            : 'border-purple-400/25 text-purple-200/80'
        }`}
      >
        <span className="inline-flex items-center gap-1.5">
          <svg
            className={`w-3.5 h-3.5 ${isOwnersTable ? 'text-[#E5B869]' : 'text-purple-300'}`}
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M5 3.5L8.6 7.4C9.65 7.05 10.8 6.85 12 6.85C13.2 6.85 14.35 7.05 15.4 7.4L19 3.5L19.6 11.4C19.85 12.2 20 13.05 20 13.95C20 18.1 16.4 20.5 12 20.5C7.6 20.5 4 18.1 4 13.95C4 13.05 4.15 12.2 4.4 11.4L5 3.5Z"
              fill="#07040F"
              stroke={isOwnersTable ? '#E5B869' : '#C084FC'}
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <path
              d="M8.1 12.6L10.4 13.5L8.5 14.3L8.1 12.6Z"
              fill={isOwnersTable ? '#F7DC9E' : '#E9D5FF'}
            />
            <path
              d="M15.9 12.6L13.6 13.5L15.5 14.3L15.9 12.6Z"
              fill={isOwnersTable ? '#F7DC9E' : '#E9D5FF'}
            />
          </svg>
          <span>{isPayAtDoor ? 'Settle at VIP Door' : 'Verified by Nix'}</span>
        </span>
        <span
          className={`font-bold tabular-nums ${
            isOwnersTable ? 'text-[#F7DC9E]' : 'text-white'
          }`}
        >
          Balance: {formatPHP(remainingBalanceDue)}
        </span>
      </div>
    </div>
  );

  // =========================================================================
  // STAGE 2: PRE-CHECK-IN ENTRY QR PASS (ZERO-SCROLL, NO PAGER OR TAB YET)
  // =========================================================================
  if (!isCheckedIn) {
    return (
      <div className="absolute inset-0 z-40 bg-midnight flex flex-col overflow-hidden">
        {/* Compact Top Bar */}
        <div className="shrink-0 px-4 py-2.5 border-b border-purple-500/20 bg-plum/90 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-purple-200">
            <span className="w-2 h-2 rounded-full bg-purple-400 shadow-[0_0_8px_#a855f7]" />
            Entry QR Pass • Ready
          </span>
          <button
            type="button"
            onClick={onCloseToMap}
            className="text-xs font-semibold text-purple-300 hover:text-white underline"
          >
            Back to Floorplan
          </button>
        </div>

        {/* Centered VIP FAST-PASS Canvas (Locked to Single Viewport) */}
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center px-4 py-3 gap-3 overflow-hidden">
          {renderFastPassCard(136)}

          {/* Compact Utility Actions */}
          <div className="w-full grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleSavePass}
              className="py-2.5 px-3 rounded-xl bg-plum hover:bg-velvet border border-purple-500/30 text-xs font-bold text-white flex items-center justify-center gap-1.5 transition-colors"
            >
              <svg
                className="w-3.5 h-3.5 text-purple-300"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
                />
              </svg>
              <span>Save Pass</span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={handleCopySplitLink}
                data-copied={copyStatus === 'copied' ? '' : undefined}
                data-failed={copyStatus === 'failed' ? '' : undefined}
                className="w-full py-2.5 px-3 rounded-xl bg-purple-600/25 hover:bg-purple-600/35 border border-purple-400/40 text-xs font-bold text-purple-200 flex items-center justify-center gap-1.5 transition-colors"
              >
                {copyStatus === 'copied' ? (
                  <svg
                    className="w-3.5 h-3.5 text-emerald-300"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                ) : (
                  <svg
                    className="w-3.5 h-3.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z"
                    />
                  </svg>
                )}
                <span>{copyStatus === 'copied' ? 'Copied!' : 'Split Link'}</span>
              </button>
              <span role="status" className="sr-only">
                {liveMessage}
              </span>
            </div>
          </div>
        </div>

        {/* Subtle Door Check-In / Demo Scan Trigger */}
        <div className="shrink-0 px-4 pb-4 pt-1 text-center space-y-1.5">
          <p className="text-[10px] text-purple-300/70">
            Present this QR at the velvet rope to unlock VIP table service
          </p>
          <button
            type="button"
            onClick={() => {
              void guestPush.requestAndSubscribePush({
                appType: 'guest',
                tableId: booking.tableId,
              });
              onSimulateDoorCheckIn(booking.passCode);
            }}
            className="w-full py-2.5 px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 active:scale-[0.99] border border-emerald-400/40 text-emerald-200 font-display font-bold text-xs tracking-wide inline-flex items-center justify-center gap-2 transition-all"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 animate-pulse" />
            <span>Check In at Door • Simulate Door Scan</span>
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // STAGE 3: CHECKED-IN VIP CONCIERGE — GRAB-STYLE TWO-STATE BOTTOM SHEET
  // =========================================================================
  const isDraggingDrawer = drawerDragY !== null;
  const isPagerLocked = Boolean(sendingKind) || cooldownRemainingSec > 0;
  const drawerTransform = isDraggingDrawer
    ? `translate3d(0, ${drawerDragY.toFixed(1)}px, 0)`
    : drawerSnap === 'peek'
      ? `translate3d(0, calc(100% - ${DRAWER_PEEK_HEIGHT}px), 0)`
      : 'translate3d(0, 0, 0)';

  return (
    <div className="absolute inset-0 z-40 bg-transparent flex flex-col overflow-hidden">
      {/* Zero-Scroll Two-Layer Interactive Stage */}
      <div ref={stageRef} className="relative flex-1 min-h-0 overflow-hidden bg-transparent">
        {/* LAYER 1: ULTRA-CLEAN AMBIENT STAGE — UNIFIED HERO ORB + BOTTOM DELIVERED STRIP */}
        <div
          aria-hidden={drawerSnap === 'expanded' && !isDraggingDrawer}
          className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 px-5 pt-2 pb-[114px] text-center bg-transparent"
        >
          {/* Main Centered Hero Orb */}
          {(() => {
            const heroOrder =
              !ackCelebration && !isPagerLocked && activeOrderTracker ? activeOrderTracker : null;
            const isOrderSent = heroOrder?.stageIndex === 0;
            const isOrderPouring = heroOrder?.stageIndex === 1;
            const isOrderOnTheWay = heroOrder?.stageIndex === 2;
            const isOrderDeliveredHero =
              !ackCelebration &&
              !isPagerLocked &&
              !activeOrderTracker &&
              Boolean(deliveredConfirmation);
            const deliveredHeroSummary = deliveredConfirmation
              ? deliveredConfirmation.summaryLabel.replace(/\s*•\s*\+/, ' +').toUpperCase()
              : '';
            const serverUpper = liveServerName ? liveServerName.toUpperCase() : '';
            const orderElapsedSec = heroOrder
              ? Math.max(0, Math.floor((nowMs - heroOrder.createdAtMs) / 1000))
              : 0;
            const orderElapsedLabel = `${Math.floor(orderElapsedSec / 60)}:${String(
              orderElapsedSec % 60
            ).padStart(2, '0')} ELAPSED`;
            const activeSlaThresholdSec = slaDemoMode
              ? ORDER_PREP_SLA_DEMO_SECONDS
              : ORDER_PREP_SLA_SECONDS;
            const isOrderSlaOverflow = Boolean(
              (isOrderPouring || isOrderSent) &&
                (slaForceOverflow || orderElapsedSec >= activeSlaThresholdSec)
            );

            const isRadialOpen = radialPhase === 'open';
            const isRadialCharging = radialPhase === 'charging';
            const showServerPortraitWatermark = Boolean(
              boothInfo.assignedServer.avatarUrl &&
                avatarFailedId !== boothInfo.assignedServer.id &&
                !isRadialOpen &&
                !isOrderPouring &&
                !isOrderSent &&
                !isOrderOnTheWay &&
                !isOrderDeliveredHero &&
                !isOrderSlaOverflow
            );
            const activeSatelliteSpec = activeSatelliteKind
              ? RADIAL_SATELLITES.find((s) => s.kind === activeSatelliteKind) ?? null
              : null;
            const chargeRingDashOffset =
              RADIAL_CHARGE_RING_CIRCUMFERENCE * (1 - radialChargeProgress);

            const renderSatelliteIcon = (kind: TablePageKind) => {
              if (kind === 'bill_out') {
                return (
                  <svg
                    className="w-5 h-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z" />
                    <path d="M8 7h8" />
                    <path d="M8 11h8" />
                    <path d="M8 15h5" />
                  </svg>
                );
              }
              if (kind === 'ice_mixers') {
                return (
                  <svg
                    className="w-5 h-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z" />
                    <path d="M12 12 20 7.5" />
                    <path d="M12 12v9" />
                    <path d="M12 12 4 7.5" />
                  </svg>
                );
              }
              if (kind === 'more_bottles') {
                return (
                  <svg
                    className="w-5 h-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path d="M10 2h4" />
                    <path d="M10 2v4.5L7.5 10A3 3 0 0 0 7 11.7V20a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-8.3a3 3 0 0 0-.5-1.7L14 6.5V2" />
                    <path d="M7 14h10" />
                  </svg>
                );
              }
              return (
                <svg
                  className="w-5 h-5"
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
                  <path d="M17.5 4.5 19 3" />
                </svg>
              );
            };

            return (
              <div
                className="flex-1 min-h-0 w-full flex flex-col items-center justify-center touch-none select-none"
                style={{ touchAction: 'none', userSelect: 'none' }}
              >
                {/* Unified Circular Hero Orb + Press-and-Hold 4-Satellite Radial Menu */}
                <div className="relative flex items-center justify-center touch-none select-none">
                  {/* Subtle Ambient Radial Backdrop When Satellites Bloom */}
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute w-[312px] h-[312px] rounded-full bg-[radial-gradient(circle,rgba(126,34,206,0.22)_0%,rgba(15,10,30,0.45)_62%,transparent_76%)] transition-all duration-300 ${
                      isRadialOpen ? 'opacity-100 scale-100' : 'opacity-0 scale-75'
                    }`}
                  />

                  {/* Subtle Radial Hold Charge Ring (0ms -> 300ms) */}
                  {(isRadialCharging || isRadialOpen) && (
                    <svg
                      className="pointer-events-none absolute w-[220px] h-[220px] -rotate-90 z-20 overflow-visible"
                      viewBox="0 0 220 220"
                      aria-hidden="true"
                    >
                      <defs>
                        <linearGradient id="guest-radial-charge-ring" x1="0%" y1="0%" x2="100%" y2="100%">
                          <stop offset="0%" stopColor={isOwnersTable ? '#E5B869' : '#C084FC'} />
                          <stop offset="55%" stopColor={isOwnersTable ? '#F7DC9E' : '#E879F9'} />
                          <stop offset="100%" stopColor="#38BDF8" />
                        </linearGradient>
                      </defs>
                      <circle
                        cx="110"
                        cy="110"
                        r={RADIAL_CHARGE_RING_RADIUS}
                        fill="none"
                        stroke={isOwnersTable ? 'rgba(229,184,105,0.22)' : 'rgba(192,132,252,0.22)'}
                        strokeWidth="3"
                      />
                      <circle
                        cx="110"
                        cy="110"
                        r={RADIAL_CHARGE_RING_RADIUS}
                        fill="none"
                        stroke="url(#guest-radial-charge-ring)"
                        strokeWidth="4"
                        strokeLinecap="round"
                        strokeDasharray={RADIAL_CHARGE_RING_CIRCUMFERENCE}
                        strokeDashoffset={chargeRingDashOffset}
                        style={{
                          filter: isOwnersTable
                            ? 'drop-shadow(0 0 8px rgba(229, 184, 105, 0.7))'
                            : 'drop-shadow(0 0 8px rgba(192, 132, 252, 0.7))',
                        }}
                      />
                    </svg>
                  )}

                  {/* 4 Cardinal Radial Satellite Action Orbs (Top: Bill Out, Right: Ice & Mixers, Bottom: More Bottles, Left: Fresh Glasses) */}
                  {RADIAL_SATELLITES.map((sat, idx) => {
                    const isActive = isRadialOpen && activeSatelliteKind === sat.kind;
                    return (
                      <div
                        key={sat.kind}
                        aria-hidden={!isRadialOpen}
                        style={{
                          transform: isRadialOpen
                            ? `translate3d(${sat.dx}px, ${sat.dy}px, 0) scale(${isActive ? 1.25 : 1})`
                            : 'translate3d(0px, 0px, 0) scale(0.25)',
                          transitionDelay: isRadialOpen ? `${idx * 25}ms` : '0ms',
                        }}
                        className={`pointer-events-none absolute z-30 w-[68px] h-[68px] rounded-full border flex flex-col items-center justify-center gap-0.5 px-1 text-center transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] will-change-transform ${
                          isRadialOpen ? 'opacity-100' : 'opacity-0'
                        } ${
                          isActive
                            ? `${sat.activeBgClass} ${sat.activeBorderClass} ${sat.activeGlowClass} border-2`
                            : 'bg-[#170E2E]/95 border-purple-400/40 text-purple-100 shadow-[0_8px_24px_rgba(0,0,0,0.68),0_0_16px_rgba(139,92,246,0.22)] backdrop-blur-md'
                        }`}
                      >
                        <span className="shrink-0">{renderSatelliteIcon(sat.kind)}</span>
                        <span className="text-[8.5px] font-display font-extrabold leading-[1.05] tracking-tight">
                          {sat.label}
                        </span>
                      </div>
                    );
                  })}

                  {/* Owner's Table Champagne-Gold Consumable Progress Arc Around Hero Orb */}
                  {!isRadialOpen && !isRadialCharging && isOwnersTable && (
                    <svg
                      className="pointer-events-none absolute w-[220px] h-[220px] -rotate-90 z-20 overflow-visible"
                      viewBox="0 0 220 220"
                      aria-hidden="true"
                    >
                      <defs>
                        <linearGradient id="guest-orb-owners-gold-arc" x1="0%" y1="0%" x2="100%" y2="100%">
                          <stop offset="0%" stopColor="#C8943E" />
                          <stop offset="55%" stopColor="#E5B869" />
                          <stop offset="100%" stopColor="#F7DC9E" />
                        </linearGradient>
                      </defs>
                      <circle
                        cx="110"
                        cy="110"
                        r={RADIAL_CHARGE_RING_RADIUS}
                        fill="none"
                        stroke="rgba(229, 184, 105, 0.24)"
                        strokeWidth="3.5"
                      />
                      <circle
                        cx="110"
                        cy="110"
                        r={RADIAL_CHARGE_RING_RADIUS}
                        fill="none"
                        stroke="url(#guest-orb-owners-gold-arc)"
                        strokeWidth="4.5"
                        strokeLinecap="round"
                        strokeDasharray={RADIAL_CHARGE_RING_CIRCUMFERENCE}
                        strokeDashoffset={
                          RADIAL_CHARGE_RING_CIRCUMFERENCE * (1 - Math.max(0, Math.min(100, minSpendPct)) / 100)
                        }
                        style={{
                          transition: 'stroke-dashoffset 420ms cubic-bezier(0.22, 1, 0.36, 1)',
                          filter: 'drop-shadow(0 0 10px rgba(229, 184, 105, 0.65))',
                        }}
                      />
                    </svg>
                  )}

                  {!isRadialOpen && (ackCelebration || isOrderDeliveredHero) ? (
                    <>
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute w-48 h-48 rounded-full border-2 border-emerald-400/70 shadow-[0_0_32px_rgba(52,211,153,0.45)] emerald-shockwave-ring"
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute w-52 h-52 rounded-full border border-emerald-400/35 shadow-[0_0_44px_rgba(52,211,153,0.3)]"
                      />
                    </>
                  ) : !isRadialOpen && isOrderOnTheWay ? (
                    <>
                      {/* Stage 3: Energetic Double Emerald Sonar Pulse (~1.2s) */}
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute w-48 h-48 rounded-full border-2 border-emerald-400/80 shadow-[0_0_38px_rgba(52,211,153,0.45)] emerald-sonar-ring"
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute w-48 h-48 rounded-full border border-emerald-300/65 shadow-[0_0_32px_rgba(52,211,153,0.35)] emerald-sonar-ring"
                        style={{ animationDelay: '0.6s' }}
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute w-52 h-52 rounded-full border border-emerald-400/45 shadow-[0_0_44px_rgba(52,211,153,0.38)]"
                      />
                    </>
                  ) : !isRadialOpen && isOrderSlaOverflow ? (
                    <>
                      {/* SLA Overflow Halo & Animated Golden Liquid Droplets Trickling Down Outer Rim */}
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute w-52 h-52 rounded-full border-2 border-amber-300/75 shadow-[0_0_48px_rgba(245,158,11,0.5)] amber-halo-breathe"
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute w-56 h-56 rounded-full bg-amber-400/15 blur-md amber-halo-breathe"
                      />
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute w-48 h-48 z-20 overflow-visible"
                      >
                        <span
                          className="overflow-drip absolute left-[18px] top-[14px] w-2 h-3 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-500 shadow-[0_0_8px_rgba(251,191,36,0.75)]"
                          style={{ '--drip-duration': '2.1s', animationDelay: '0s' } as React.CSSProperties}
                        />
                        <span
                          className="overflow-drip absolute right-[16px] top-[20px] w-2 h-3.5 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-500 shadow-[0_0_8px_rgba(251,191,36,0.75)]"
                          style={{ '--drip-duration': '2.4s', animationDelay: '0.55s' } as React.CSSProperties}
                        />
                        <span
                          className="overflow-drip absolute left-[4px] top-[64px] w-1.5 h-2.5 rounded-full bg-gradient-to-b from-amber-100 via-amber-300 to-amber-500 shadow-[0_0_6px_rgba(251,191,36,0.7)]"
                          style={{ '--drip-duration': '1.9s', animationDelay: '0.95s' } as React.CSSProperties}
                        />
                        <span
                          className="overflow-drip absolute right-[5px] top-[72px] w-1.5 h-3 rounded-full bg-gradient-to-b from-amber-100 via-amber-300 to-amber-500 shadow-[0_0_6px_rgba(251,191,36,0.7)]"
                          style={{ '--drip-duration': '2.3s', animationDelay: '1.35s' } as React.CSSProperties}
                        />
                        <span
                          className="overflow-drip absolute left-[44px] bottom-[8px] w-2 h-3 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-600 shadow-[0_0_8px_rgba(245,158,11,0.75)]"
                          style={{ '--drip-duration': '2.0s', animationDelay: '0.35s' } as React.CSSProperties}
                        />
                        <span
                          className="overflow-drip absolute right-[42px] bottom-[6px] w-2 h-3 rounded-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-600 shadow-[0_0_8px_rgba(245,158,11,0.75)]"
                          style={{ '--drip-duration': '2.25s', animationDelay: '1.1s' } as React.CSSProperties}
                        />
                      </div>
                    </>
                  ) : !isRadialOpen && isOrderPouring ? (
                    <>
                      {/* Stage 2: Warm Champagne-Amber Breathing Outer Halo (2.4s ease-in-out) */}
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute w-52 h-52 rounded-full border border-amber-300/60 shadow-[0_0_36px_rgba(251,191,36,0.35)] amber-halo-breathe"
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute w-56 h-56 rounded-full bg-amber-400/10 blur-md amber-halo-breathe"
                      />
                    </>
                  ) : !isRadialOpen && isOrderSent ? (
                    <>
                      {/* Stage 1: Single Soft Violet Outward Ripple on Arrival -> Calm Steady Purple Glow */}
                      <span
                        key={`ripple-${heroOrder?.ticketKeys.join(',')}`}
                        aria-hidden="true"
                        className="pointer-events-none absolute w-48 h-48 rounded-full border-2 border-violet-400/70 shadow-[0_0_30px_rgba(139,92,246,0.45)] order-sent-ripple"
                      />
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute w-52 h-52 rounded-full border border-violet-400/50 shadow-[0_0_42px_rgba(139,92,246,0.36)]"
                      />
                    </>
                  ) : !isRadialOpen && (!isPagerLocked || heroReadyPulse) ? (
                    <>
                      <span
                        aria-hidden="true"
                        className={`pointer-events-none absolute w-56 h-56 rounded-full animate-ping ${
                          heroReadyPulse
                            ? 'bg-purple-400/35'
                            : isGuestLastCall
                              ? 'bg-amber-400/20'
                              : isOwnersTable
                                ? 'bg-[#E5B869]/15'
                                : 'bg-purple-500/15'
                        }`}
                        style={{ animationDuration: heroReadyPulse ? '0.85s' : '2.9s' }}
                      />
                      <span
                        aria-hidden="true"
                        className={`pointer-events-none absolute w-52 h-52 rounded-full border ${
                          isGuestLastCall
                            ? 'border-amber-300/65 shadow-[0_0_50px_rgba(245,158,11,0.4)]'
                            : isOwnersTable
                              ? 'border-[#E5B869]/75 shadow-[0_0_52px_rgba(229,184,105,0.42)]'
                              : 'border-purple-400/30 shadow-[0_0_50px_rgba(168,85,247,0.36)]'
                        }`}
                      />
                    </>
                  ) : null}

                  <button
                    ref={orbButtonRef}
                    type="button"
                    disabled={isPagerLocked || ackCelebration}
                    onPointerDown={handleHeroOrbPointerDown}
                    onPointerMove={handleHeroOrbPointerMove}
                    onPointerUp={handleHeroOrbPointerUp}
                    onPointerCancel={handleHeroOrbPointerCancel}
                    onContextMenu={(e) => e.preventDefault()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        void handleSendTablePage('call_server');
                      }
                    }}
                    style={{
                      touchAction: 'none',
                      userSelect: 'none',
                      WebkitTouchCallout: 'none',
                    }}
                    aria-label={
                      ackCelebration
                        ? `${latestBoothPage?.acknowledged_by || boothInfo.assignedServer.name} is on the way`
                        : isPagerLocked
                          ? `Calling ${boothInfo.assignedServer.name}, ready in ${cooldownRemainingSec} seconds`
                          : `Tap to call ${boothInfo.assignedServer.name}, or press and hold to slide toward Bill Out, Ice & Mixers, More Bottles, or Fresh Glasses`
                    }
                    className={`relative z-10 w-48 h-48 rounded-full overflow-hidden flex flex-col items-center justify-center gap-1.5 px-4 transition-all duration-300 touch-none select-none text-white ${
                      isRadialOpen
                        ? 'bg-gradient-to-br from-violet-500 via-purple-600 to-fuchsia-600 scale-[0.84] border-2 border-purple-200/75 shadow-[0_0_40px_rgba(168,85,247,0.45),inset_0_2px_18px_rgba(255,255,255,0.28)] cursor-grabbing'
                        : isRadialCharging
                          ? 'bg-gradient-to-br from-violet-500 via-purple-600 to-fuchsia-600 scale-[0.94] border-2 border-purple-200/70 shadow-[0_0_48px_rgba(168,85,247,0.58),inset_0_2px_18px_rgba(255,255,255,0.3)] cursor-pointer'
                          : ackCelebration
                            ? 'bg-gradient-to-br from-violet-500 via-purple-600 to-fuchsia-600 scale-[1.03] border border-emerald-400/70 shadow-[0_0_46px_rgba(52,211,153,0.38),inset_0_2px_18px_rgba(255,255,255,0.28)] cursor-default'
                            : isPagerLocked
                              ? 'bg-gradient-to-br from-violet-500 via-purple-600 to-fuchsia-600 border border-purple-300/35 shadow-[0_0_32px_rgba(139,92,246,0.32)] cursor-not-allowed'
                              : isOrderDeliveredHero
                                ? 'bg-gradient-to-br from-violet-500 via-purple-600 to-fuchsia-600 border-2 border-emerald-400/75 shadow-[0_0_44px_rgba(52,211,153,0.4),inset_0_2px_18px_rgba(255,255,255,0.28)] hover:brightness-110 active:scale-95 cursor-pointer'
                                : isOrderOnTheWay
                                  ? 'bg-gradient-to-br from-violet-500 via-purple-600 to-fuchsia-600 border-2 border-emerald-400/80 shadow-[0_0_38px_rgba(52,211,153,0.45),inset_0_2px_18px_rgba(255,255,255,0.28)] hover:brightness-110 active:scale-95 cursor-pointer'
                                  : isOrderSlaOverflow
                                    ? 'bg-gradient-to-br from-amber-600 via-amber-700 to-violet-800 border-2 border-amber-300/85 shadow-[0_0_52px_rgba(245,158,11,0.55),inset_0_2px_18px_rgba(255,255,255,0.28)] hover:brightness-110 active:scale-95 cursor-pointer'
                                    : isOrderPouring
                                      ? 'bg-gradient-to-br from-violet-500 via-purple-600 to-fuchsia-600 border-2 border-amber-300/60 shadow-[0_0_36px_rgba(251,191,36,0.35),inset_0_2px_18px_rgba(255,255,255,0.25)] hover:brightness-110 active:scale-95 cursor-pointer'
                                    : isOrderSent
                                      ? 'bg-gradient-to-br from-indigo-600 via-violet-600 to-purple-700 border-2 border-violet-300/65 shadow-[0_0_44px_rgba(139,92,246,0.45),inset_0_2px_18px_rgba(255,255,255,0.25)] hover:brightness-110 active:scale-95 cursor-pointer'
                                      : isGuestLastCall
                                        ? 'bg-gradient-to-br from-violet-600 via-purple-600 to-amber-600 border-2 border-amber-300/75 shadow-[0_0_52px_rgba(245,158,11,0.45),inset_0_2px_18px_rgba(255,255,255,0.28)] hover:brightness-110 active:scale-95 cursor-pointer'
                                        : isOwnersTable
                                          ? 'bg-gradient-to-br from-[#35240C] via-[#6B4A18] to-[#261907] border-2 border-[#E5B869]/85 shadow-[0_0_56px_rgba(229,184,105,0.45),inset_0_2px_20px_rgba(247,220,158,0.34)] hover:brightness-110 active:scale-95 cursor-pointer'
                                          : `bg-gradient-to-br from-violet-500 via-purple-600 to-fuchsia-600 border border-purple-200/45 shadow-[0_0_56px_rgba(168,85,247,0.58),inset_0_2px_18px_rgba(255,255,255,0.28)] hover:brightness-110 active:scale-95 cursor-pointer ${
                                              heroReadyPulse ? 'scale-105 ring-2 ring-purple-200/75' : ''
                                            }`
                    }`}
                  >
                    {/* Full-Bleed Server Portrait Watermark + Soft Dark-Amber/Obsidian Radial Vignette */}
                    {showServerPortraitWatermark && boothInfo.assignedServer.avatarUrl && (
                      <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={boothInfo.assignedServer.avatarUrl}
                          alt=""
                          aria-hidden="true"
                          onError={() => setAvatarFailedId(boothInfo.assignedServer.id)}
                          className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover object-center opacity-30 grayscale-[35%] sepia-[25%] z-[1]"
                        />
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 rounded-full z-[2]"
                          style={{
                            background: isOwnersTable
                              ? 'radial-gradient(circle at 50% 42%, rgba(53, 36, 12, 0.18) 25%, rgba(28, 18, 6, 0.72) 76%, rgba(16, 10, 4, 0.92) 100%)'
                              : 'radial-gradient(circle at 50% 42%, rgba(76, 29, 149, 0.18) 25%, rgba(30, 12, 62, 0.72) 76%, rgba(15, 6, 34, 0.92) 100%)',
                          }}
                        />
                      </>
                    )}

                    {/* Last Call Radial/Conic Closing Circular Shading Sweep */}
                    {isGuestLastCall && !isRadialOpen && !isPagerLocked && !ackCelebration && !heroOrder && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 rounded-full z-10"
                        style={{
                          background: `conic-gradient(rgba(9, 5, 18, 0.58) 0deg, rgba(9, 5, 18, 0.58) ${guestLastCallShadedDeg.toFixed(1)}deg, transparent ${guestLastCallShadedDeg.toFixed(1)}deg, transparent 360deg)`,
                        }}
                      />
                    )}
                    {/* Stage 2 Interior: Seamless Concave Meniscus SVG Liquid Pour Loop (or Top-Rim SLA Overflow) + Clipped Champagne Bubbles */}
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-0 rounded-full overflow-hidden z-[5] bg-transparent transition-opacity duration-500 ${
                        isOrderPouring || isOrderSlaOverflow ? 'opacity-100' : 'opacity-0'
                      }`}
                    >
                      <span
                        className={`absolute inset-0 bg-transparent ${
                          isOrderSlaOverflow
                            ? 'liquid-overflow-rim'
                            : isOrderPouring
                              ? 'liquid-pour-loop'
                              : 'translate-y-full'
                        }`}
                      >
                        {/* Secondary Translucent Back-Wave (Subtle Depth & Counter-Slosh) */}
                        <svg
                          className="liquid-slosh-secondary absolute left-0 -top-[20px] w-[200%] h-[200px] max-w-none bg-transparent"
                          viewBox="0 0 400 200"
                          preserveAspectRatio="none"
                          aria-hidden="true"
                        >
                          <defs>
                            <linearGradient id="nix-champagne-back" x1="0%" y1="100%" x2="0%" y2="0%">
                              <stop offset="0%" stopColor="rgba(245, 158, 11, 0.34)" />
                              <stop offset="58%" stopColor="rgba(251, 191, 36, 0.22)" />
                              <stop offset="100%" stopColor="rgba(252, 211, 77, 0.14)" />
                            </linearGradient>
                          </defs>
                          <path
                            d="M0,26 Q100,40 200,26 Q300,40 400,26 L400,200 L0,200 Z"
                            fill="url(#nix-champagne-back)"
                          />
                        </svg>

                        {/* Primary Concave Meniscus Liquid Wave + Strictly Clipped Champagne Bubbles */}
                        <svg
                          className="liquid-slosh-primary absolute left-0 -top-[18px] w-[200%] h-[200px] max-w-none bg-transparent"
                          viewBox="0 0 400 200"
                          preserveAspectRatio="none"
                          aria-hidden="true"
                        >
                          <defs>
                            <linearGradient id="nix-champagne-front" x1="0%" y1="100%" x2="0%" y2="0%">
                              <stop offset="0%" stopColor="rgba(245, 158, 11, 0.48)" />
                              <stop offset="52%" stopColor="rgba(251, 191, 36, 0.32)" />
                              <stop offset="100%" stopColor="rgba(252, 211, 77, 0.2)" />
                            </linearGradient>
                            <clipPath id="nix-champagne-meniscus-clip">
                              <path d="M0,22 Q100,38 200,22 Q300,38 400,22 L400,200 L0,200 Z" />
                            </clipPath>
                          </defs>

                          {/* Concave Champagne Fill */}
                          <path
                            d="M0,22 Q100,38 200,22 Q300,38 400,22 L400,200 L0,200 Z"
                            fill="url(#nix-champagne-front)"
                          />

                          {/* Delicate Curved Meniscus Rim Highlight (Follows Concave Surface — Zero Straight Line) */}
                          <path
                            d="M0,22 Q100,38 200,22 Q300,38 400,22"
                            fill="none"
                            stroke="rgba(254, 243, 199, 0.42)"
                            strokeWidth="1.6"
                          />

                          {/* Rising Champagne Bubbles & Meniscus Fizz Strictly Clipped Below Concave Surface */}
                          {(isOrderPouring || isOrderSlaOverflow) && (
                            <g clipPath="url(#nix-champagne-meniscus-clip)">
                              {MENISCUS_FIZZ_CLUSTERS.map((fizz, idx) => (
                                <circle
                                  key={`fizz-${idx}`}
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
                                  key={`bubble-${idx}`}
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

                    {/* Radial Clock-Sweep ("Unshading Pie") Cooldown Overlay (Manual Page Cooldown Only) */}
                    {isPagerLocked && !ackCelebration && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 rounded-full z-10"
                        style={{
                          background: sendingKind
                            ? 'rgba(15, 10, 30, 0.72)'
                            : `conic-gradient(transparent 0deg, transparent ${cooldownUnshadedDeg.toFixed(1)}deg, rgba(15, 10, 30, 0.72) ${cooldownUnshadedDeg.toFixed(1)}deg, rgba(15, 10, 30, 0.72) 360deg)`,
                        }}
                      />
                    )}

                    {/* Integrated Orb Content (Above Liquid & Radial Overlays at z-20) */}
                    <div
                      className={`relative z-20 flex flex-col items-center justify-center gap-1.5 transition-opacity duration-300 ${
                        isOrderDeliveredHero && deliveredConfirmation?.fading
                          ? 'opacity-0'
                          : 'opacity-100'
                      }`}
                    >
                      {/* Morphing Icon Slot: Bell / Thumbs-Up / Delivered Check / Stage 1-3 Icons */}
                      <div
                        className={`relative flex items-center justify-center ${
                          isOrderSent
                            ? 'w-16 h-9 overflow-hidden'
                            : isOrderOnTheWay
                              ? 'w-14 h-7 overflow-hidden'
                              : 'w-9 h-9'
                        }`}
                        style={
                          isOrderSent || isOrderOnTheWay
                            ? {
                                WebkitMaskImage:
                                  'linear-gradient(to right, transparent 0%, black 18%, black 82%, transparent 100%)',
                                maskImage:
                                  'linear-gradient(to right, transparent 0%, black 18%, black 82%, transparent 100%)',
                              }
                            : undefined
                        }
                      >
                        {ackCelebration ? (
                          <svg
                            className="thumbs-up-pop w-9 h-9 text-white drop-shadow-sm"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <path d="M7 10v12" />
                            <path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" />
                          </svg>
                        ) : isOrderDeliveredHero ? (
                          /* Delivered Stage Icon: Crisp White Checkmark */
                          <svg
                            className="thumbs-up-pop w-8 h-8 text-white drop-shadow-sm"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth={2.8}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <path d="M20 6 9 17l-5-5" />
                          </svg>
                        ) : isOrderSent ? (
                          /* Stage 1 Icon: Gliding Minimalist Paper Airplane with Subtle Speed Trail */
                          <div className="paper-plane-glide relative flex items-center justify-center">
                            <svg
                              className="w-7 h-7 text-white drop-shadow-sm overflow-visible"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.9"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              {/* Faint motion lines / speed trail */}
                              <path d="M1.5 17.5 4.8 15.8" strokeOpacity="0.45" strokeWidth="1.5" />
                              <path d="M3.2 20.5 6.8 18.7" strokeOpacity="0.3" strokeWidth="1.4" />
                              {/* Minimalist Paper Airplane */}
                              <path d="M21.5 3.5 10.6 14.4" />
                              <path d="M21.5 3.5 14.5 21l-3.9-6.6L4 10.5 21.5 3.5Z" />
                            </svg>
                          </div>
                        ) : isOrderPouring ? (
                          /* Stage 2 Icon: Crisp Cocktail / Martini Glass */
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
                        ) : isOrderOnTheWay ? (
                          /* Stage 3 Icon: Left-to-Right Gliding Forward Chevrons (>>>) with Center Beat */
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
                        ) : isWelcomeOrbActive && !isRadialOpen && !isPagerLocked ? (
                          /* Post-Check-In Welcome Icon: Warm Sparkle / Greeting Crest */
                          <svg
                            className="w-8 h-8 text-amber-200 drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.9"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3z" />
                            <path d="M19 16l.9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9L19 16z" />
                          </svg>
                        ) : (
                          <svg
                            className={`w-9 h-9 text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)] ${
                              bellTapRinging
                                ? 'bell-ring-tap'
                                : isPagerLocked
                                  ? 'bell-ring-ambient'
                                  : ''
                            }`}
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.9"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
                            />
                          </svg>
                        )}
                      </div>

                      {/* Main Bold Orb Headline */}
                      <span
                        className={`font-display font-extrabold tracking-wider leading-tight text-center text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)] ${
                          isRadialOpen
                            ? activeSatelliteSpec
                              ? 'uppercase text-[13px] max-w-[136px]'
                              : 'uppercase text-[13.5px]'
                            : ackCelebration || isOrderDeliveredHero
                              ? 'uppercase text-[16px]'
                              : isPagerLocked
                                ? lastDispatchedConfirm
                                  ? 'uppercase text-[13.5px] max-w-[140px]'
                                  : 'uppercase text-[15.5px]'
                                : isOrderPouring
                                  ? 'uppercase text-[14px]'
                                  : heroOrder
                                    ? 'uppercase text-[16px]'
                                    : isWelcomeOrbActive && !isGuestBarClosed
                                      ? 'text-[12px] font-bold tracking-normal leading-snug max-w-[156px] px-1'
                                      : 'uppercase text-[16px]'
                        }`}
                      >
                        {isRadialOpen
                          ? activeSatelliteSpec
                            ? activeSatelliteSpec.releaseHeadline
                            : 'SLIDE TO PICK'
                          : ackCelebration
                            ? 'ON THE WAY'
                            : isPagerLocked
                              ? lastDispatchedConfirm
                                ? lastDispatchedConfirm.headline
                                : `CALLING ${serverUpper}`
                              : isOrderDeliveredHero
                                ? 'DELIVERED'
                                : isOrderSent
                                  ? 'ORDER SENT'
                                  : isOrderPouring
                                    ? 'POURING AT BAR'
                                    : isOrderOnTheWay
                                      ? 'ON THE WAY'
                                      : isGuestBarClosed
                                        ? 'BAR CLOSED'
                                        : isWelcomeOrbActive
                                          ? welcomeOrbMessage
                                          : serverUpper
                                            ? `CALL ${serverUpper}`
                                            : 'CALL SERVER'}
                      </span>

                      {/* Sub-Label */}
                      {isRadialOpen ? (
                        <span className="text-[9px] font-extrabold uppercase tracking-[0.14em] text-purple-100/85 drop-shadow-sm">
                          {activeSatelliteSpec ? activeSatelliteSpec.label : 'RELEASE TO CANCEL'}
                        </span>
                      ) : ackCelebration ? (
                        <span className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-white/90 drop-shadow-sm">
                          {(latestBoothPage?.acknowledged_by || liveServerName || 'Your server').toUpperCase()} IS ON IT
                        </span>
                      ) : isPagerLocked ? (
                        lastDispatchedConfirm ? (
                          <span className="text-[9px] font-extrabold uppercase tracking-[0.14em] text-purple-100/90 drop-shadow-sm">
                            {lastDispatchedConfirm.subLabel}
                          </span>
                        ) : null
                      ) : isOrderDeliveredHero ? (
                        <span className="max-w-[134px] text-[8.5px] font-extrabold uppercase tracking-[0.09em] leading-snug text-white/90 line-clamp-2 drop-shadow-sm">
                          {deliveredHeroSummary}
                        </span>
                      ) : isOrderSent || isOrderPouring || isOrderOnTheWay ? (
                        <span className="tracking-[0.16em] text-xs font-semibold text-purple-200/80 mt-1 tabular-nums drop-shadow-sm">
                          {orderElapsedLabel}
                        </span>
                      ) : isGuestLastCall ? (
                        <span className="text-[9.5px] font-extrabold uppercase tracking-[0.16em] text-amber-200 drop-shadow-sm tabular-nums">
                          LAST CALL • {lastCallCountdownLabel}
                        </span>
                      ) : isGuestBarClosed ? (
                        <span className="text-[9.5px] font-extrabold uppercase tracking-[0.16em] text-rose-200/90 drop-shadow-sm">
                          TAB &amp; ENTRY QR BELOW
                        </span>
                      ) : isWelcomeOrbActive ? (
                        <span className="text-[8.5px] font-extrabold uppercase tracking-[0.14em] text-amber-200/95 drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]">
                          TAP QR • HOLD FOR SERVER
                        </span>
                      ) : (
                        <span className="text-[9px] font-extrabold uppercase tracking-[0.14em] text-purple-100/95 drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]">
                          TAP TO CALL • HOLD FOR MENU
                        </span>
                      )}
                    </div>
                  </button>
                </div>

                {/* Friendly VIP Recovery Caption + Subtle 15s SLA Demo Override During Active Pour/Queue */}
                {!isRadialOpen && isOrderSlaOverflow && (
                  <p className="mt-4 max-w-[260px] text-[11.5px] font-medium leading-snug text-amber-200/90 drop-shadow-sm gm-kpi-fade">
                    Pouring a little heavy tonight—hang tight, your round is up next.
                  </p>
                )}

                {!isRadialOpen && (isOrderPouring || isOrderSent) && (
                  <div className="mt-2.5 flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSlaDemoMode((prev) => {
                          const next = !prev;
                          if (!next) setSlaForceOverflow(false);
                          return next;
                        });
                      }}
                      className={`px-2.5 py-1 rounded-md border text-[9px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                        slaDemoMode
                          ? 'bg-amber-500/20 border-amber-300/55 text-amber-200'
                          : 'bg-white/[0.04] border-purple-400/25 text-purple-200/60 hover:text-purple-100'
                      }`}
                    >
                      {slaDemoMode ? '15s SLA Active' : '15s SLA Test'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSlaForceOverflow((prev) => !prev)}
                      className={`px-2.5 py-1 rounded-md border text-[9px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                        slaForceOverflow
                          ? 'bg-amber-400/25 border-amber-300/65 text-amber-100'
                          : 'bg-white/[0.04] border-purple-400/25 text-purple-200/60 hover:text-purple-100'
                      }`}
                    >
                      {slaForceOverflow ? 'Reset Overflow' : 'Preview Overflow'}
                    </button>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Decayed Completed Orders Strip (Muted & Horizontally Swipeable Above Peeked Drawer) */}
          {visibleDeliveredHistory.length > 0 && (
            <div
              key={`delivered-strip-${latestDeliveredId}`}
              className="delivered-strip-settle shrink-0 w-full max-w-[330px] pt-1 space-y-1.5"
            >
              <div
                ref={deliveredStripRef}
                role="region"
                aria-label="Delivered orders history"
                onScroll={(e) => {
                  const el = e.currentTarget;
                  if (el.clientWidth <= 0) return;
                  const idx = Math.round(el.scrollLeft / el.clientWidth);
                  setDeliveredStripIndex(
                    Math.max(0, Math.min(visibleDeliveredHistory.length - 1, idx))
                  );
                }}
                onPointerDown={(e) => {
                  if (visibleDeliveredHistory.length <= 1) return;
                  deliveredStripDragRef.current = {
                    pointerId: e.pointerId,
                    startX: e.clientX,
                    startScrollLeft: e.currentTarget.scrollLeft,
                  };
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // Ignore
                  }
                }}
                onPointerMove={(e) => {
                  const drag = deliveredStripDragRef.current;
                  if (!drag || drag.pointerId !== e.pointerId) return;
                  const dx = e.clientX - drag.startX;
                  e.currentTarget.scrollLeft = drag.startScrollLeft - dx;
                }}
                onPointerUp={(e) => {
                  const drag = deliveredStripDragRef.current;
                  if (!drag || drag.pointerId !== e.pointerId) return;
                  deliveredStripDragRef.current = null;
                  try {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  } catch {
                    // Ignore
                  }
                  const el = e.currentTarget;
                  if (el.clientWidth > 0) {
                    const targetIdx = Math.max(
                      0,
                      Math.min(
                        visibleDeliveredHistory.length - 1,
                        Math.round(el.scrollLeft / el.clientWidth)
                      )
                    );
                    el.scrollTo({ left: targetIdx * el.clientWidth, behavior: 'smooth' });
                    setDeliveredStripIndex(targetIdx);
                  }
                }}
                onPointerCancel={() => {
                  deliveredStripDragRef.current = null;
                }}
                className={`flex w-full overflow-x-auto snap-x snap-mandatory no-scrollbar select-none ${
                  visibleDeliveredHistory.length > 1 ? 'cursor-grab active:cursor-grabbing' : ''
                }`}
              >
                {visibleDeliveredHistory.map((item) => (
                  <div
                    key={item.id}
                    className="w-full shrink-0 snap-center bg-white/[0.03] border border-white/[0.07] text-purple-200/55 px-3.5 py-2 rounded-xl flex items-center justify-between gap-2.5 text-left"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="shrink-0 w-4 h-4 rounded-full bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-purple-200/50">
                        <svg
                          className="w-2.5 h-2.5"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.6"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                      </span>
                      <span className="text-[11px] font-medium text-purple-200/60 truncate">
                        {item.summaryLabel}
                      </span>
                    </div>
                    <span className="shrink-0 text-[10px] font-medium text-purple-300/40 tabular-nums">
                      {item.timeLabel ? `Delivered • ${item.timeLabel}` : 'Delivered'}
                    </span>
                  </div>
                ))}
              </div>

              {visibleDeliveredHistory.length > 1 && (
                <div
                  className="flex items-center justify-center gap-1.5"
                  aria-label="Delivered order slides"
                >
                  {visibleDeliveredHistory.map((item, idx) => {
                    const active = idx === deliveredStripIndex;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-label={`View delivered order ${idx + 1} of ${visibleDeliveredHistory.length}`}
                        onClick={() => {
                          setDeliveredStripIndex(idx);
                          const el = deliveredStripRef.current;
                          if (el && el.clientWidth > 0) {
                            el.scrollTo({ left: idx * el.clientWidth, behavior: 'smooth' });
                          }
                        }}
                        className={`h-1.5 rounded-full transition-all duration-200 ${
                          active ? 'w-3.5 bg-purple-300/55' : 'w-1.5 bg-white/15 hover:bg-white/30'
                        }`}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* LAYER 2: GRAB-STYLE INTERACTIVE BOTTOM SHEET DRAWER (1:1 STAFF-POS PARITY) */}
        {(() => {
          const zoneLabel =
            isOwnersTable ||
            tableZone === 'dj' ||
            normalizeBoothCode(boothInfo.code) === 'VVIP 1'
              ? 'Beside DJ'
              : 'Mezzanine';
          const flipBarRemainingPhp = isTabSettled ? 0 : Math.max(0, minSpendRemainingPhp);
          const flipBarConsumedPct = isTabSettled
            ? 100
            : booking.minSpend > 0
              ? Math.max(0, Math.min(100, (netOrderedPhp / booking.minSpend) * 100))
              : 0;
          const isFlipBarMinimumMet = isTabSettled || minSpendRemainingPhp <= 0;
          const frontFaceFillWidthPct =
            flipBarBeat === 'tab' ? 100 : isFlipBarMinimumMet ? 100 : flipBarConsumedPct;

          return (
            <div
              style={{ transform: drawerTransform }}
              className={`absolute inset-x-0 top-1.5 bottom-0 z-20 flex flex-col rounded-t-[28px] border-t border-x overflow-hidden pb-[max(env(safe-area-inset-bottom),8px)] ${
                isOwnersTable
                  ? 'bg-gradient-to-b from-[#1F170B] via-[#120D06] to-midnight border-[#E5B869]/45 shadow-[0_-18px_52px_rgba(0,0,0,0.88),0_-2px_28px_rgba(229,184,105,0.18)]'
                  : 'bg-gradient-to-b from-[#170e2c] via-plum to-midnight border-purple-400/35 shadow-[0_-18px_52px_rgba(0,0,0,0.85),0_-2px_28px_rgba(168,85,247,0.2)]'
              } ${
                isDraggingDrawer
                  ? 'transition-none'
                  : 'transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]'
              }`}
            >
              {/* ALWAYS-VISIBLE GRAB HANDLE + BOOTH SUMMARY HEADER */}
              <div
                role="button"
                tabIndex={0}
                aria-expanded={drawerSnap === 'expanded'}
                aria-label={
                  drawerSnap === 'expanded'
                    ? 'Slide down VIP tab drawer to reveal Call Server orb'
                    : 'Slide up VIP tab drawer to view Live Tab and Entry QR'
                }
                onPointerDown={handleDrawerPointerDown}
                onPointerMove={handleDrawerPointerMove}
                onPointerUp={handleDrawerPointerEnd}
                onPointerCancel={handleDrawerPointerEnd}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setDrawerSnap((prev) => (prev === 'expanded' ? 'peek' : 'expanded'));
                  }
                }}
                className={`shrink-0 touch-none select-none cursor-grab active:cursor-grabbing px-4 pt-2 ${
                  drawerSnap === 'peek'
                    ? 'pb-[max(env(safe-area-inset-bottom),10px)]'
                    : 'pb-2.5'
                } bg-gradient-to-b from-white/[0.04] to-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-purple-400/70`}
              >
                {/* Sleek Centered Pill Grab Handle */}
                <div className="flex justify-center pb-1.5">
                  <span
                    className={`w-10 h-1 rounded-full ${
                      isOwnersTable ? 'bg-[#E5B869]/60' : 'bg-purple-400/40'
                    }`}
                    aria-hidden="true"
                  />
                </div>

                {/* Row 1: Crown + Booth Name (Left, zero truncation) | Status Pill (Right) */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {isOwnersTable && (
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
                        isOwnersTable ? 'text-[#F7DC9E]' : 'text-white'
                      }`}
                    >
                      {boothInfo.code}
                    </h2>
                  </div>

                  <span
                    className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[10px] font-extrabold uppercase tracking-wider ${
                      isTabSettled
                        ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-100 shadow-[0_0_12px_rgba(16,185,129,0.28)]'
                        : isOwnersTable
                          ? 'bg-[#E5B869]/15 text-[#F5D28E] border-[#E5B869]/45'
                          : 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isTabSettled
                          ? 'bg-emerald-300'
                          : isOwnersTable
                            ? 'bg-[#E5B869] shadow-[0_0_6px_rgba(229,184,105,0.85)]'
                            : 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.85)]'
                      }`}
                    />
                    {isTabSettled ? 'TAB SETTLED' : 'CHECKED IN'}
                  </span>
                </div>

                {/* Row 2: Guest Name • Concise Zone + Inline Server Host & Rating */}
                <div className="flex items-center justify-between gap-2 mt-1 min-w-0">
                  <p
                    className={`text-xs font-medium truncate ${
                      isOwnersTable ? 'text-[#C8B99E]' : 'text-purple-200/80'
                    }`}
                  >
                    {booking.guestName} • {zoneLabel}
                  </p>

                  <div className="shrink-0 flex items-center justify-center gap-2">
                    <span
                      aria-hidden="true"
                      className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.85)] shrink-0"
                    />
                    <span
                      className={`text-[11px] font-semibold ${
                        isOwnersTable ? 'text-[#F7DC9E]/90' : 'text-purple-100/90'
                      }`}
                    >
                      {boothInfo.assignedServer.name}
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-300 tabular-nums">
                      <span aria-hidden="true">★</span>
                      <span>{boothInfo.assignedServer.rating.toFixed(1)}</span>
                    </span>
                  </div>
                </div>

                {/* Minimum Spend Progress Bar (Visible on Collapsed Card; Hidden on Expanded Header where Flip Bar takes over) */}
                <div
                  aria-hidden={drawerSnap === 'expanded'}
                  className={`overflow-hidden transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    drawerSnap === 'expanded'
                      ? 'max-h-0 opacity-0 mt-0 pointer-events-none'
                      : 'max-h-14 opacity-100 mt-2'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] tabular-nums">
                      <span
                        className={`font-semibold ${
                          isOwnersTable ? 'text-[#F7DC9E]/90' : 'text-purple-200/90'
                        }`}
                      >
                        {isTabSettled
                          ? 'Tab Settled • ₱0 Due'
                          : minSpendRemainingPhp === 0
                            ? 'Minimum Spend Met'
                            : `${formatPHP(minSpendRemainingPhp)} Minimum Remaining`}
                      </span>
                      <span
                        className={`font-semibold ${
                          isOwnersTable ? 'text-[#E5B869]' : 'text-purple-300/75'
                        }`}
                      >
                        {formatPHP(netOrderedPhp)} / {formatPHP(booking.minSpend)}
                      </span>
                    </div>
                    <div
                      className={`w-full h-1.5 rounded-full bg-midnight/90 overflow-hidden border ${
                        isOwnersTable ? 'border-[#E5B869]/35' : 'border-purple-500/15'
                      }`}
                    >
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isTabSettled || minSpendPct >= 100
                            ? 'bg-gradient-to-r from-emerald-400 to-teal-300'
                            : isOwnersTable
                              ? 'bg-gradient-to-r from-[#C8943E] via-[#E5B869] to-[#F7DC9E]'
                              : 'bg-gradient-to-r from-violet-500 via-purple-400 to-fuchsia-400'
                        }`}
                        style={{
                          width: `${Math.max(netOrderedPhp > 0 || isTabSettled ? 6 : 0, minSpendPct)}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* EXPANDED BODY: 3D REVERSIBLE FLIP BAR + LIVE TAB / MENU + ENTRY QR CODE */}
              <div
                aria-hidden={drawerSnap === 'peek' && !isDraggingDrawer}
                className={`relative flex-1 min-h-0 flex-col border-t overflow-hidden transition-opacity duration-200 ${
                  drawerSnap === 'peek' && !isDraggingDrawer
                    ? 'hidden opacity-0 pointer-events-none'
                    : 'flex opacity-100'
                } ${
                  isOwnersTable
                    ? 'border-[#E5B869]/25 bg-[#0E0A05]/85'
                    : 'border-purple-500/15 bg-midnight/45'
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
                      setDrawerPanelTab((prev) => (prev === 'tab' ? 'menu' : 'tab'));
                    }}
                    aria-pressed={drawerPanelTab === 'menu'}
                    aria-label={
                      drawerPanelTab === 'tab'
                        ? `Viewing Live Tab (${formatPHP(remainingBalanceDue)}), Consumable ${formatPHP(netOrderedPhp)} of ${formatPHP(booking.minSpend)}. Tap to flip to Menu.`
                        : `Viewing Menu. Tap to flip back to Live Tab (${formatPHP(remainingBalanceDue)}).`
                    }
                    style={{ perspective: '1000px' }}
                    className="w-full h-[46px] rounded-xl cursor-pointer select-none block active:scale-[0.985] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400/70"
                  >
                    <div
                      style={{
                        transformStyle: 'preserve-3d',
                        transform: drawerPanelTab === 'menu' ? 'rotateX(180deg)' : 'rotateX(0deg)',
                      }}
                      className="relative w-full h-full rounded-xl transition-transform duration-500 ease-[cubic-bezier(0.34,1.35,0.64,1)] will-change-transform"
                    >
                      {/* FRONT FACE (rotateX(0deg)) */}
                      <div
                        style={{
                          backfaceVisibility: 'hidden',
                          WebkitBackfaceVisibility: 'hidden',
                          transform: 'rotateX(0deg)',
                        }}
                        className={`absolute inset-0 rounded-xl overflow-hidden border transition-colors duration-300 ease-out ${
                          flipBarBeat === 'consumable' && isFlipBarMinimumMet
                            ? isOwnersTable
                              ? 'bg-[#1A1309] border-emerald-400/60'
                              : 'bg-[#170E2B] border-emerald-400/60'
                            : isOwnersTable
                              ? 'bg-[#1A1309] border-[#E5B869]/50'
                              : 'bg-[#170E2B] border-purple-500/45'
                        }`}
                      >
                        <div
                          aria-hidden="true"
                          style={{
                            transform: `scaleX(${(frontFaceFillWidthPct / 100).toFixed(4)})`,
                            transformOrigin: 'left center',
                            willChange: 'transform',
                          }}
                          className={`absolute inset-0 rounded-xl transition-transform duration-700 ease-out ${
                            flipBarBeat === 'consumable' && isFlipBarMinimumMet
                              ? 'bg-gradient-to-r from-emerald-500 via-emerald-400 to-teal-300'
                              : isOwnersTable
                                ? 'bg-gradient-to-r from-[#C8963E] via-[#E5B869] to-[#B8842E]'
                                : 'bg-gradient-to-r from-[#6D28D9] to-[#8B5CF6]'
                          }`}
                        />

                        {/* BEAT 1 LABEL — Live Tab • ₱{balanceDue} */}
                        <div
                          aria-hidden={flipBarBeat !== 'tab'}
                          className={`absolute inset-0 z-10 px-4 flex items-center justify-center transition-opacity duration-300 ease-out ${
                            isOwnersTable ? 'text-[#140D04]' : 'text-white'
                          } ${flipBarBeat === 'tab' ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
                        >
                          <span className="font-display text-[13px] font-semibold tracking-wide inline-flex items-center gap-1.5 tabular-nums">
                            <span>Live Tab</span>
                            <span className="opacity-70">•</span>
                            <span className="font-extrabold">
                              {isTabSettled ? 'Settled' : formatPHP(remainingBalanceDue)}
                            </span>
                          </span>
                        </div>

                        {/* BEAT 2 LABEL — Consumable • ₱{remainingAmount} left */}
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
                              isOwnersTable && !isFlipBarMinimumMet ? 'text-[#F7DC9E]' : 'text-white'
                            }`}
                          >
                            <span>Consumable</span>
                            <span className="opacity-80">•</span>
                            <span className="font-extrabold">
                              {formatPHP(flipBarRemainingPhp)} left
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
                        className={`absolute inset-0 rounded-xl px-4 flex items-center justify-center ${
                          isOwnersTable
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
                  {/* SUB-VIEW 1: INTERPOL CEBU DARK-STUDIO MENU */}
                  <div
                    aria-hidden={drawerPanelTab !== 'menu'}
                    className={`absolute inset-0 flex flex-col overflow-hidden transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${
                      drawerPanelTab === 'menu'
                        ? 'opacity-100 translate-y-0 pointer-events-auto z-10'
                        : 'opacity-0 translate-y-2 pointer-events-none z-0'
                    }`}
                  >
                    {isGuestBarClosed && (
                      <div className="shrink-0 mx-4 mb-2 px-3.5 py-2 rounded-2xl bg-rose-500/15 border border-rose-400/45 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold uppercase tracking-wider text-rose-100">
                          Bar Closed for the Night
                        </span>
                        <span className="text-[10px] font-bold text-rose-200/80">
                          View Only
                        </span>
                      </div>
                    )}

                    <div className="shrink-0 px-4 pb-2 space-y-2">
                      <input
                        type="search"
                        value={guestMenuSearch}
                        onChange={(e) => setGuestMenuSearch(e.target.value)}
                        placeholder="Search bottles, cocktails, bar chow…"
                        aria-label="Search Interpol Cebu menu"
                        className={`w-full rounded-xl bg-[#07040E] border focus:outline-none px-3 py-2 text-xs text-white placeholder:text-purple-300/45 ${
                          isOwnersTable
                            ? 'border-[#E5B869]/30 focus:border-[#E5B869]/75'
                            : 'border-purple-900/45 focus:border-purple-400/70'
                        }`}
                      />

                      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                        <button
                          type="button"
                          onClick={() => setGuestMenuCategory('all')}
                          className={`shrink-0 px-2.5 py-1 rounded-lg text-[10.5px] font-bold transition-colors ${
                            guestMenuCategory === 'all'
                              ? isOwnersTable
                                ? 'bg-[#E5B869] text-[#140D04]'
                                : 'bg-purple-500 text-white'
                              : isOwnersTable
                                ? 'bg-[#140F08] border border-[#E5B869]/25 text-[#C8B99E]'
                                : 'bg-[#120B24] border border-purple-900/45 text-purple-300/80'
                          }`}
                        >
                          All
                        </button>
                        {MENU_CATEGORIES.map((cat) => (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => setGuestMenuCategory(cat.id)}
                            className={`shrink-0 px-2.5 py-1 rounded-lg text-[10.5px] font-bold transition-colors ${
                              guestMenuCategory === cat.id
                                ? isOwnersTable
                                  ? 'bg-[#E5B869] text-[#140D04]'
                                  : 'bg-purple-500 text-white'
                                : isOwnersTable
                                  ? 'bg-[#140F08] border border-[#E5B869]/25 text-[#C8B99E]'
                                  : 'bg-[#120B24] border border-purple-900/45 text-purple-300/80'
                            }`}
                          >
                            {cat.shortLabel}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex-1 min-h-0 overflow-y-auto thin-scroll px-4 pb-3 grid grid-cols-2 gap-2 content-start">
                      {filteredGuestMenu.map((item) => {
                        const hasShot = typeof item.shot_price === 'number' && item.shot_price > 0;
                        const serveMode: CartServeMode = hasShot
                          ? (guestMenuServeMode[item.sku_id] ?? 'bottle')
                          : 'bottle';
                        const price =
                          serveMode === 'shot' && hasShot ? item.shot_price! : item.bottle_price;
                        const isSoldOut =
                          item.is_available === false || item.eighty_sixed === true;

                        return (
                          <div
                            key={item.sku_id}
                            aria-disabled={isSoldOut}
                            style={{
                              contentVisibility: 'auto',
                              containIntrinsicSize: '120px',
                            }}
                            className={`group relative overflow-hidden rounded-2xl border bg-[#07040E] min-h-[108px] flex flex-col justify-between p-2.5 ${
                              isSoldOut
                                ? 'border-white/15 pointer-events-none select-none'
                                : isOwnersTable
                                  ? 'border-[#E5B869]/25'
                                  : 'border-purple-900/40'
                            }`}
                          >
                            {isSoldOut && (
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
                            {item.imageUrl && (
                              <div
                                aria-hidden="true"
                                className={`pointer-events-none select-none absolute inset-0 ${
                                  isSoldOut ? 'grayscale opacity-50' : ''
                                }`}
                              >
                                <img
                                  src={item.imageUrl}
                                  alt=""
                                  width={120}
                                  height={120}
                                  loading="lazy"
                                  decoding="async"
                                  className="absolute inset-y-0 right-0 h-full w-[62%] object-contain object-right-bottom mix-blend-lighten opacity-95"
                                />
                                <div
                                  className="absolute inset-0"
                                  style={{
                                    background:
                                      'linear-gradient(105deg, rgba(7, 4, 14, 0.95) 34%, rgba(7, 4, 14, 0.54) 64%, rgba(7, 4, 14, 0.12) 100%)',
                                  }}
                                />
                              </div>
                            )}

                            <div
                              className={`relative z-10 space-y-1 max-w-[78%] ${
                                isSoldOut ? 'grayscale opacity-50' : ''
                              }`}
                            >
                              <p className="font-display font-bold text-[11.5px] leading-snug text-white drop-shadow-[0_1px_6px_rgba(5,3,10,0.95)]">
                                {item.shortName}
                              </p>
                              {item.variants && item.variants.length > 0 && (
                                <p className="text-[9px] text-purple-300/75 leading-tight line-clamp-2">
                                  {item.variants.join(' • ')}
                                </p>
                              )}
                            </div>

                            <div
                              className={`relative z-10 mt-2 flex items-end justify-between gap-1 ${
                                isSoldOut ? 'grayscale opacity-50' : ''
                              }`}
                            >
                              <span className="font-display font-extrabold text-xs text-white tabular-nums drop-shadow-[0_1px_6px_rgba(5,3,10,0.95)]">
                                {formatPHP(price)}
                              </span>
                              {hasShot && (
                                <div className="inline-flex rounded-md bg-[#05030A]/90 border border-purple-900/50 p-0.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setGuestMenuServeMode((prev) => ({
                                        ...prev,
                                        [item.sku_id]: 'bottle',
                                      }))
                                    }
                                    className={`px-1.5 py-0.5 rounded text-[8.5px] font-extrabold ${
                                      serveMode === 'bottle'
                                        ? isOwnersTable
                                          ? 'bg-[#E5B869] text-[#140D04]'
                                          : 'bg-purple-500 text-white'
                                        : 'text-purple-300/75'
                                    }`}
                                  >
                                    Btl
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setGuestMenuServeMode((prev) => ({
                                        ...prev,
                                        [item.sku_id]: 'shot',
                                      }))
                                    }
                                    className={`px-1.5 py-0.5 rounded text-[8.5px] font-extrabold ${
                                      serveMode === 'shot'
                                        ? 'bg-amber-500 text-midnight'
                                        : 'text-purple-300/75'
                                    }`}
                                  >
                                    Shot
                                  </button>
                                </div>
                              )}
                              {!isGuestBarClosed && !isSoldOut && (() => {
                                const cartKey = `${item.sku_id}::${serveMode}`;
                                const qtyInCart = guestCart[cartKey] ?? 0;
                                return qtyInCart > 0 ? (
                                  <div className="inline-flex items-center gap-1 bg-[#05030A]/90 border border-purple-500/40 rounded-md p-0.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setGuestCart((prev) => ({
                                          ...prev,
                                          [cartKey]: Math.max(0, (prev[cartKey] ?? 0) - 1),
                                        }))
                                      }
                                      className="w-5 h-5 rounded-xs bg-white/10 text-[10px] font-bold text-white flex items-center justify-center cursor-pointer"
                                    >
                                      −
                                    </button>
                                    <span className="text-[10px] font-extrabold text-white tabular-nums px-0.5">
                                      {qtyInCart}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setGuestCart((prev) => ({
                                          ...prev,
                                          [cartKey]: (prev[cartKey] ?? 0) + 1,
                                        }))
                                      }
                                      className="w-5 h-5 rounded-xs bg-purple-600/60 text-[10px] font-bold text-white flex items-center justify-center cursor-pointer"
                                    >
                                      +
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setGuestCart((prev) => ({
                                        ...prev,
                                        [cartKey]: (prev[cartKey] ?? 0) + 1,
                                      }))
                                    }
                                    className={`px-2 py-0.5 rounded-md border text-[9.5px] font-extrabold transition-colors cursor-pointer ${
                                      isOwnersTable
                                        ? 'bg-[#1F170B] border-[#E5B869]/45 text-[#F7DC9E] hover:bg-[#2A1F0F]'
                                        : 'bg-purple-600/35 border-purple-400/45 text-white hover:bg-purple-600/55'
                                    }`}
                                  >
                                    + Add
                                  </button>
                                );
                              })()}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Pinned Guest Self-Order Bar (Submits First/Subsequent Drink Order & Transitions Orb) */}
                    {(() => {
                      const activeEntries = Object.entries(guestCart).filter(([, q]) => q > 0);
                      if (activeEntries.length === 0 || isGuestBarClosed) return null;
                      const cartItems = activeEntries
                        .map(([key, qty]) => {
                          const [skuId, mode] = key.split('::');
                          const catalogItem = guestMenuCatalog.find((c) => c.sku_id === skuId);
                          if (
                            !catalogItem ||
                            catalogItem.is_available === false ||
                            catalogItem.eighty_sixed === true
                          ) {
                            return null;
                          }
                          const isShot = mode === 'shot' && typeof catalogItem.shot_price === 'number';
                          const unitPrice = isShot ? catalogItem.shot_price! : catalogItem.bottle_price;
                          return {
                            sku_id: skuId,
                            name: isShot ? `${catalogItem.name} (Shot)` : catalogItem.name,
                            qty,
                            unit_price_php: unitPrice,
                          };
                        })
                        .filter((x): x is NonNullable<typeof x> => Boolean(x));

                      if (cartItems.length === 0) return null;
                      const cartTotalPhp = cartItems.reduce(
                        (s, i) => s + i.unit_price_php * i.qty,
                        0
                      );

                      return (
                        <div className="shrink-0 px-4 pt-2 pb-3.5 border-t border-purple-500/20 bg-[#100920]/95">
                          <button
                            type="button"
                            disabled={submittingGuestOrder}
                            onClick={async () => {
                              if (submittingGuestOrder) return;
                              setSubmittingGuestOrder(true);
                              try {
                                await submitLiveTicket({
                                  table_id: booking.tableId,
                                  venue_id: venueId,
                                  staff_name: welcomeServerName || boothInfo.assignedServer.name,
                                  items: cartItems,
                                  notes: `VIP Table Order • ${booking.guestName}`,
                                });
                                await recordTableFirstOrderAck({
                                  venueId,
                                  tableCode: booking.tableId,
                                  passCode: booking.passCode,
                                });
                                setGuestCart({});
                                setDrawerSnap('peek');
                                onToast('Order sent to Bar & your VIP Server!', 'success');
                              } finally {
                                setSubmittingGuestOrder(false);
                              }
                            }}
                            className={`w-full py-3 px-5 rounded-xl font-display font-extrabold text-sm tracking-wide flex items-center justify-between transition-all cursor-pointer disabled:opacity-60 ${
                              isOwnersTable
                                ? 'bg-gradient-to-r from-[#C8963E] via-[#E5B869] to-[#B8842E] text-[#140D04] shadow-[0_8px_24px_rgba(229,184,105,0.35)]'
                                : 'bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-600 text-white shadow-[0_8px_24px_rgba(139,92,246,0.4)]'
                            }`}
                          >
                            <span>{submittingGuestOrder ? 'Sending Order…' : 'Send Order'}</span>
                            <span className="tabular-nums">{formatPHP(cartTotalPhp)}</span>
                          </button>
                        </div>
                      );
                    })()}
                  </div>

                  {/* SUB-VIEW 2: LIVE TAB & ENTRY QR CODE */}
                  <div
                    aria-hidden={drawerPanelTab === 'menu'}
                    className={`absolute inset-0 flex flex-col overflow-hidden transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${
                      drawerPanelTab !== 'menu'
                        ? 'opacity-100 translate-y-0 pointer-events-auto z-10'
                        : 'opacity-0 -translate-y-2 pointer-events-none z-0'
                    }`}
                  >
                    <div className="flex-1 min-h-0 overflow-y-auto thin-scroll px-4 pb-3 space-y-2.5">
                      {/* Itemized Tab List */}
                      <div
                        className={`rounded-2xl border p-3 space-y-2 ${
                          isOwnersTable
                            ? 'bg-[#140F08]/90 border-[#E5B869]/25'
                            : 'bg-midnight/85 border-purple-500/20'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-[10px] font-extrabold uppercase tracking-wider ${
                              isOwnersTable ? 'text-[#E5B869]' : 'text-purple-300/80'
                            }`}
                          >
                            ITEMIZED TAB • {boothInfo.code}
                          </span>
                          {isTabSettled && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/45 text-[9.5px] font-extrabold uppercase tracking-wider text-emerald-200">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-300" />
                              Settled
                            </span>
                          )}
                        </div>

                        {isTabSettled ? (
                          <div className="space-y-2">
                            <div className="py-2 text-center space-y-1">
                              <p className="text-xs font-extrabold text-emerald-300">
                                Paid / Settled in Full
                              </p>
                              <p
                                className={`text-[11px] ${
                                  isOwnersTable ? 'text-[#C8B99E]' : 'text-purple-300/75'
                                }`}
                              >
                                Your booth check is cleared — ₱0 balance remaining.
                              </p>
                            </div>

                            {settledTabItems.length > 0 && (
                              <div className="rounded-xl bg-midnight/75 border border-emerald-500/20 overflow-hidden">
                                <button
                                  type="button"
                                  aria-expanded={showPaidReceipt}
                                  onClick={() => setShowPaidReceipt((prev) => !prev)}
                                  className="w-full px-2.5 py-1.5 flex items-center justify-between text-[10.5px] font-bold text-emerald-200/90 hover:bg-emerald-500/10 transition-colors"
                                >
                                  <span>
                                    Paid Receipt ({settledTabItems.reduce((s, i) => s + i.qty, 0)} items •{' '}
                                    {formatPHP(settledGrossPhp)})
                                  </span>
                                  <span className="text-[10px] text-emerald-300">
                                    {showPaidReceipt ? 'Hide ⌃' : 'View ⌄'}
                                  </span>
                                </button>
                                {showPaidReceipt && (
                                  <ul className="px-2.5 pb-2 pt-1 space-y-1 border-t border-emerald-500/15">
                                    {settledTabItems.map((item) => (
                                      <li
                                        key={item.key}
                                        className="flex items-center justify-between gap-2 text-[11px] text-purple-200/75"
                                      >
                                        <span className="truncate">
                                          <strong className="text-emerald-300/90">{item.qty}×</strong>{' '}
                                          {item.name}
                                        </span>
                                        <span className="shrink-0 font-semibold line-through decoration-emerald-400/50">
                                          {formatPHP(item.lineTotalPhp)}
                                        </span>
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            )}
                          </div>
                        ) : unsettledTabItems.length === 0 ? (
                          <div className="py-3 text-center">
                            <p
                              className={`text-xs ${
                                isOwnersTable ? 'text-[#C8B99E]' : 'text-purple-200/75'
                              }`}
                            >
                              No drinks ordered on {boothInfo.code} yet.
                            </p>
                          </div>
                        ) : (
                          <ul className="space-y-1.5 text-xs tabular-nums">
                            {unsettledTabItems.map((item) => (
                              <li
                                key={item.key}
                                className={`flex items-center justify-between gap-2 ${
                                  isOwnersTable ? 'text-[#F7DC9E]/95' : 'text-purple-100'
                                }`}
                              >
                                <span className="truncate">
                                  <span
                                    className={`font-extrabold mr-1.5 ${
                                      isOwnersTable ? 'text-[#E5B869]' : 'text-purple-300'
                                    }`}
                                  >
                                    {item.qty}×
                                  </span>
                                  {item.name}
                                </span>
                                <span className="font-bold text-white shrink-0">
                                  {formatPHP(item.lineTotalPhp)}
                                </span>
                              </li>
                            ))}
                            {boothApprovedComps.map((comp) => (
                              <li
                                key={comp.id}
                                className="flex items-center justify-between gap-2 text-emerald-300 text-[11px]"
                              >
                                <span className="truncate">Comp • {comp.offerSummary}</span>
                                <span className="font-extrabold shrink-0">
                                  -{formatPHP(comp.discountAmountPhp)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}

                        {unsettledTickets.length > 0 && (
                          <div className="pt-2 border-t border-white/10 space-y-1.5">
                            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-purple-200/60">
                              Live Order Status
                            </p>
                            <ul className="space-y-1.5">
                              {unsettledTickets.slice().reverse().map((ticket) => {
                                const s = String(ticket.status || 'sent').toLowerCase();
                                const statusMeta =
                                  s === 'delivered' ||
                                  s === 'fulfilled_manual' ||
                                  s === 'fulfilled_bar' ||
                                  s === 'manual_override'
                                    ? {
                                        label: 'Served',
                                        badgeClass:
                                          'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
                                      }
                                    : s === 'ready' ||
                                        s === 'poured' ||
                                        s === 'completed' ||
                                        s === 'picked_up'
                                      ? {
                                          label: s === 'picked_up' ? 'On the Way' : 'Ready',
                                          badgeClass:
                                            'bg-cyan-500/15 text-cyan-200 border-cyan-400/35',
                                        }
                                      : s === 'preparing' || s === 'making'
                                        ? {
                                            label: 'Preparing',
                                            badgeClass:
                                              'bg-amber-500/15 text-amber-200 border-amber-400/35',
                                          }
                                        : {
                                            label: 'Ordered',
                                            badgeClass:
                                              'bg-purple-500/15 text-purple-200 border-purple-400/30',
                                          };
                                const summary = ticket.items
                                  .map((item) => `${item.qty}× ${item.name}`)
                                  .join(', ');
                                return (
                                  <li
                                    key={ticket.idempotency_key || ticket.id}
                                    className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.03] border border-white/10 px-2.5 py-1.5 text-[11px]"
                                  >
                                    <span className="truncate text-white/90 font-medium">
                                      {summary || 'Order'}
                                    </span>
                                    <span
                                      className={`shrink-0 px-2 py-0.5 rounded border text-[9px] font-bold uppercase tracking-wider ${statusMeta.badgeClass}`}
                                    >
                                      {statusMeta.label}
                                    </span>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        )}

                        {!isTabSettled && hasPriorSettlement && settledTabItems.length > 0 && (
                          <div className="rounded-xl bg-emerald-950/25 border border-emerald-500/20 overflow-hidden">
                            <button
                              type="button"
                              aria-expanded={showPaidReceipt}
                              onClick={() => setShowPaidReceipt((prev) => !prev)}
                              className="w-full px-2.5 py-1.5 flex items-center justify-between text-[10px] font-bold text-emerald-200/85 hover:bg-emerald-500/10 transition-colors"
                            >
                              <span>
                                Previous Paid Receipt ({settledTabItems.reduce((s, i) => s + i.qty, 0)}{' '}
                                items • Paid)
                              </span>
                              <span>{showPaidReceipt ? 'Hide ⌃' : 'View ⌄'}</span>
                            </button>
                            {showPaidReceipt && (
                              <ul className="px-2.5 pb-1.5 pt-1 space-y-1 border-t border-emerald-500/15">
                                {settledTabItems.map((item) => (
                                  <li
                                    key={item.key}
                                    className="flex items-center justify-between gap-2 text-[10.5px] text-purple-200/70"
                                  >
                                    <span className="truncate">
                                      {item.qty}× {item.name}
                                    </span>
                                    <span className="shrink-0 line-through decoration-emerald-400/50">
                                      {formatPHP(item.lineTotalPhp)}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Compact Balance Breakdown Card */}
                      <div
                        className={`rounded-2xl border p-3 space-y-1.5 text-xs tabular-nums ${
                          isOwnersTable
                            ? 'bg-[#140F08]/90 border-[#E5B869]/25'
                            : 'bg-midnight/85 border-purple-500/20'
                        }`}
                      >
                        {!hasPriorSettlement && (
                          <div
                            className={`flex items-center justify-between ${
                              isOwnersTable ? 'text-[#C8B99E]' : 'text-purple-300/80'
                            }`}
                          >
                            <span>Consumable Minimum</span>
                            <span className="font-semibold text-white">
                              {formatPHP(booking.minSpend)}
                            </span>
                          </div>
                        )}
                        <div
                          className={`flex items-center justify-between ${
                            isOwnersTable ? 'text-[#C8B99E]' : 'text-purple-300/80'
                          }`}
                        >
                          <span>Items Ordered</span>
                          <span className="font-semibold text-white">
                            {formatPHP(totalOrderedPhp)}
                          </span>
                        </div>
                        {approvedCompsPhp > 0 && !isTabSettled && (
                          <div className="flex items-center justify-between text-emerald-300">
                            <span>Approved Comps / Discounts</span>
                            <span className="font-bold">-{formatPHP(approvedCompsPhp)}</span>
                          </div>
                        )}
                        {booking.deposit > 0 && !hasPriorSettlement && (
                          <div className="flex items-center justify-between text-emerald-300">
                            <span>Deposit Credited (Escrow)</span>
                            <span className="font-bold">-{formatPHP(booking.deposit)}</span>
                          </div>
                        )}
                        <div
                          className={`pt-1.5 mt-1 border-t flex items-center justify-between ${
                            isOwnersTable ? 'border-[#E5B869]/25' : 'border-purple-500/20'
                          }`}
                        >
                          <span
                            className={`font-display font-extrabold ${
                              isOwnersTable ? 'text-[#F7DC9E]' : 'text-white'
                            }`}
                          >
                            Remaining Balance Due
                          </span>
                          <span
                            className={`font-display font-extrabold text-base ${
                              isTabSettled
                                ? 'text-emerald-300'
                                : isOwnersTable
                                  ? 'text-[#F7DC9E]'
                                  : 'text-white'
                            }`}
                          >
                            {formatPHP(remainingBalanceDue)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Pinned Entry QR Code Action Bar (1:1 Staff-POS Bill Out Swap) */}
                    <div className="shrink-0 px-4 pt-1 pb-4 bg-transparent">
                      <button
                        type="button"
                        onClick={() => setShowEntryQrModal(true)}
                        className={`w-full h-[54px] rounded-xl border font-display font-extrabold text-sm tracking-wide inline-flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer ${
                          isOwnersTable
                            ? 'bg-gradient-to-r from-[#C8963E] via-[#E5B869] to-[#B8842E] border-[#F7DC9E]/55 text-[#140D04] shadow-[0_0_24px_rgba(229,184,105,0.3)] hover:brightness-105'
                            : 'bg-gradient-to-r from-[#28104E] via-[#3D1873] to-[#28104E] border-purple-400/35 text-white shadow-[0_0_24px_rgba(124,58,237,0.28)] hover:brightness-110'
                        }`}
                      >
                        <svg
                          className="w-4 h-4 shrink-0"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M4 4h6v6H4V4zm10 0h6v6h-6V4zM4 14h6v6H4v-6zm10 3h2m2 0h2m-6-3v6m4-3v3"
                          />
                        </svg>
                        <span>Entry QR Code</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {/* CENTERED ENTRY QR RE-VERIFICATION MODAL */}
      {showEntryQrModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="VIP Fast-Pass Entry QR"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => setShowEntryQrModal(false)}
        >
          <div
            className="w-full max-w-[360px] space-y-2.5"
            onClick={(e) => e.stopPropagation()}
          >
            {renderFastPassCard(140)}
            <button
              type="button"
              onClick={() => setShowEntryQrModal(false)}
              className="w-full py-2.5 rounded-xl bg-plum hover:bg-velvet border border-purple-400/35 text-xs font-display font-bold text-white transition-colors"
            >
              Close Entry QR
            </button>
          </div>
        </div>
      )}

      {/* POST-CHECKOUT SERVER RATING & THANK-YOU CONFIRMATION MODAL */}
      {postCheckoutPhase !== 'idle' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={
            postCheckoutPhase === 'rate'
              ? `Rate ${boothInfo.assignedServer.name}`
              : 'Thank you for partying at Interpol'
          }
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#07040F]/88 backdrop-blur-xl px-5 py-6"
        >
          <div className="w-full max-w-[356px] rounded-[28px] border border-purple-400/30 bg-gradient-to-b from-[#1a1033]/98 via-[#110a24]/98 to-[#0a0616]/98 px-6 py-7 shadow-[0_24px_64px_rgba(0,0,0,0.8),0_0_44px_rgba(168,85,247,0.18)] text-center flex flex-col items-center">
            {postCheckoutPhase === 'rate' ? (
              <>
                {/* Top Settled Pill Badge */}
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/45 text-[10px] font-extrabold uppercase tracking-[0.16em] text-emerald-200 mb-5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 shadow-[0_0_8px_#34d399]" />
                  TAB SETTLED • ₱0 DUE
                </span>

                {/* Assigned Server Portrait */}
                <div className="relative mb-3">
                  {boothInfo.assignedServer.avatarUrl &&
                  avatarFailedId !== boothInfo.assignedServer.id ? (
                    <img
                      src={boothInfo.assignedServer.avatarUrl}
                      alt={boothInfo.assignedServer.name}
                      onError={() => setAvatarFailedId(boothInfo.assignedServer.id)}
                      className="w-16 h-16 rounded-full object-cover ring-2 ring-purple-400/55 shadow-[0_0_24px_rgba(168,85,247,0.35)]"
                    />
                  ) : (
                    <span className="w-16 h-16 rounded-full bg-gradient-to-br from-purple-500 to-violet-700 ring-2 ring-purple-400/55 flex items-center justify-center text-xl font-display font-extrabold text-white shadow-[0_0_24px_rgba(168,85,247,0.35)]">
                      {boothInfo.assignedServer.name.charAt(0).toUpperCase()}
                    </span>
                  )}
                </div>

                {/* Headline & Booth Subtitle */}
                <h2 className="font-display font-extrabold text-[22px] text-white leading-tight">
                  Rate {boothInfo.assignedServer.name}
                </h2>
                <p className="text-xs font-medium text-purple-200/75 mt-1">
                  {boothInfo.spaceLabel}
                </p>

                {/* Interactive 5-Star Rating Selector */}
                <div className="mt-5 mb-2 w-full flex flex-col items-center gap-2.5">
                  <div
                    role="radiogroup"
                    aria-label={`Star rating for ${boothInfo.assignedServer.name}`}
                    className="flex items-center justify-center gap-2"
                  >
                    {[1, 2, 3, 4, 5].map((star) => {
                      const active = star <= selectedStars;
                      return (
                        <button
                          key={star}
                          type="button"
                          role="radio"
                          aria-checked={selectedStars === star}
                          aria-label={`${star} ${star === 1 ? 'star' : 'stars'}`}
                          onClick={() => setSelectedStars(star)}
                          className={`p-1 rounded-xl transition-all duration-150 cursor-pointer active:scale-90 hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70 ${
                            active ? 'scale-105' : 'scale-100 opacity-65 hover:opacity-90'
                          }`}
                        >
                          <svg
                            className={`w-10 h-10 transition-all duration-150 ${
                              active
                                ? 'text-amber-400 drop-shadow-[0_0_12px_rgba(251,191,36,0.55)]'
                                : 'text-purple-300/30'
                            }`}
                            fill={active ? 'currentColor' : 'none'}
                            stroke="currentColor"
                            strokeWidth="1.6"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                          </svg>
                        </button>
                      );
                    })}
                  </div>

                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/10 border border-amber-400/25 text-xs font-bold text-amber-200 tabular-nums">
                    {STAR_RATING_LABELS[selectedStars] || '5.0 • Exceptional'}
                  </span>
                </div>

                {/* Primary CTA + Subtle Skip */}
                <div className="mt-5 w-full flex flex-col items-center gap-2">
                  <button
                    type="button"
                    disabled={submittingRating}
                    onClick={() => handleFinishPostCheckout(selectedStars)}
                    className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-600 hover:brightness-110 active:scale-[0.98] text-white font-display font-bold text-sm tracking-wide shadow-[0_10px_28px_rgba(147,51,234,0.42)] transition-all disabled:opacity-60"
                  >
                    Submit Rating
                  </button>
                  <button
                    type="button"
                    disabled={submittingRating}
                    onClick={() => handleFinishPostCheckout(null)}
                    className="px-4 py-1.5 text-xs font-semibold text-purple-300/65 hover:text-purple-200 transition-colors"
                  >
                    Skip
                  </button>
                </div>
              </>
            ) : (
              /* THANK-YOU CONFIRMATION PHASE (2.5s AUTO-RETURN TO FLOORPLAN) */
              <div className="py-4 flex flex-col items-center gap-3.5">
                <div className="relative flex items-center justify-center">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute w-24 h-24 rounded-full border border-emerald-400/45 emerald-shockwave-ring"
                  />
                  <span className="thumbs-up-pop w-16 h-16 rounded-full bg-emerald-500/20 border border-emerald-400/60 shadow-[0_0_36px_rgba(16,185,129,0.45)] flex items-center justify-center text-emerald-300">
                    <svg
                      className="w-8 h-8"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path d="M5 13l4 4L19 7" />
                    </svg>
                  </span>
                </div>

                <div className="space-y-1">
                  <h2 className="font-display font-extrabold text-2xl text-white">
                    Thank You!
                  </h2>
                  <p className="text-sm font-semibold text-purple-100">
                    Thank you for partying at Interpol
                  </p>
                  <p className="text-xs text-purple-300/75 pt-0.5">
                    Your VIP session is complete
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      <NixNotificationToast
        alert={guestPush.activeAlert}
        onDismiss={guestPush.dismissAlert}
      />
    </div>
  );
}
