'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createNixSupabaseClient,
  formatPhpCurrency,
  INTERPOL_VIP_TABLES,
  isSpiritBottleCategory,
  readLocalApprovedComps,
  sendPushNotification,
  useLiveMenuCatalog,
  useLiveTickets,
  usePushNotifications,
  useVenueShift,
  VIP_DRINK_CATALOG,
  type DrinkTicket,
} from '@nix/database';
import { INTERPOL_CEBU_BRAND } from '@nix/ui';
import { useNixSplashActive } from '@nix/ui/splash';
import { NixNotificationToast } from '@nix/ui/pwa';
import { BarFloorEntryDrawer } from './BarFloorEntryDrawer';
import { BarLastCallModal } from './BarLastCallModal';
import { BarReconcileModal, type BarEodSummary } from './BarReconcileModal';
import { BarStock86Drawer } from './BarStock86Drawer';
import { RecentlyClearedDrawer } from './RecentlyClearedDrawer';

const ARCHIVED_TICKETS_STORAGE_KEY = 'nix_bar_archived_tickets_v1';
const BAR_EOD_LEDGER_STORAGE_KEY = 'nix_bar_eod_ledger_v1';
const LAST_CALL_HOLD_THRESHOLD_MS = 320;
const LAST_CALL_HOLD_DURATION_MS = 1800;
const LAST_CALL_RING_RADIUS = 136;
const LAST_CALL_RING_CIRCUMFERENCE = 2 * Math.PI * LAST_CALL_RING_RADIUS;

function formatBumpedClockTime(iso: string | null | undefined): string {
  if (!iso) return 'Just now';
  try {
    return new Date(iso).toLocaleTimeString('en-PH', {
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return 'Just now';
  }
}

function isBottleItemSku(skuId: string, name: string): boolean {
  const catalogMatch = VIP_DRINK_CATALOG.find(
    (item) =>
      item.sku_id === skuId || item.name.toLowerCase() === name.trim().toLowerCase()
  );
  if (catalogMatch) {
    return isSpiritBottleCategory(catalogMatch.category);
  }
  const lower = name.toLowerCase();
  return (
    !lower.includes('ice') &&
    !lower.includes('juice') &&
    !lower.includes('red bull') &&
    !lower.includes('soda') &&
    !lower.includes('water') &&
    !lower.includes('tonic') &&
    !lower.includes('coke') &&
    !lower.includes('sprite')
  );
}

function getTicketGrossPhp(ticket: DrinkTicket): number {
  return ticket.items.reduce(
    (sum, item) => sum + Math.max(0, item.qty) * Math.max(0, item.unit_price_php),
    0
  );
}

function getTicketCompPhp(ticket: DrinkTicket): number {
  const extra = ticket as DrinkTicket & { comp_amount?: number | string | null };
  const parsed = Number(extra.comp_amount ?? 0);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export interface BarVenueOverride {
  id: string;
  name: string;
  slug: string;
  isDemo: boolean;
  logoUrl?: string | null;
}

function getArchivedTicketsStorageKey(venueId: string): string {
  return venueId === 'interpol-cebu'
    ? ARCHIVED_TICKETS_STORAGE_KEY
    : `${ARCHIVED_TICKETS_STORAGE_KEY}:${venueId}`;
}

function getBarEodLedgerStorageKey(venueId: string): string {
  return venueId === 'interpol-cebu'
    ? BAR_EOD_LEDGER_STORAGE_KEY
    : `${BAR_EOD_LEDGER_STORAGE_KEY}:${venueId}`;
}

function persistBarEodSummary(summary: BarEodSummary, venueId = 'interpol-cebu'): void {
  if (typeof window === 'undefined') return;
  try {
    const key = getBarEodLedgerStorageKey(venueId);
    const raw = window.localStorage.getItem(key);
    const prev = raw ? (JSON.parse(raw) as BarEodSummary[]) : [];
    const next = [summary, ...(Array.isArray(prev) ? prev : [])].slice(0, 30);
    window.localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

function readArchivedTicketMap(venueId = 'interpol-cebu'): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(getArchivedTicketsStorageKey(venueId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, string>;
    }
  } catch {
    // Ignore storage read errors
  }
  return {};
}

function writeArchivedTicketMap(map: Record<string, string>, venueId = 'interpol-cebu'): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getArchivedTicketsStorageKey(venueId), JSON.stringify(map));
  } catch {
    // Ignore storage write errors
  }
}

const DEMO_SEED_TICKETS: DrinkTicket[] = [
  {
    id: 'seed-bar-01',
    idempotency_key: 'seed-idem-owners-001',
    table_id: "OWNER'S TABLE",
    staff_name: 'Marco (VIP Lead)',
    status: 'pending',
    notes: 'With Sparklers, Extra Ice',
    created_at: new Date(Date.now() - 95 * 1000).toISOString(),
    venue_id: INTERPOL_CEBU_BRAND.venueId,
    items: [
      { sku_id: 'don-julio-1942', name: 'Don Julio 1942', qty: 1, unit_price_php: 20000 },
      { sku_id: 'cranberry-juice', name: 'Cranberry Juice', qty: 2, unit_price_php: 250 },
    ],
  },
  {
    id: 'seed-bar-02',
    idempotency_key: 'seed-idem-vip4-002',
    table_id: 'VIP 4',
    staff_name: 'Bea (Runner)',
    status: 'preparing',
    notes: 'Chilled Glasses',
    created_at: new Date(Date.now() - 32 * 1000).toISOString(),
    venue_id: INTERPOL_CEBU_BRAND.venueId,
    items: [
      { sku_id: 'grey-goose', name: 'Grey Goose', qty: 1, unit_price_php: 4500 },
      { sku_id: 'cranberry-juice', name: 'Cranberry Juice', qty: 2, unit_price_php: 250 },
      { sku_id: 'red-bull', name: 'Red Bull', qty: 4, unit_price_php: 185 },
    ],
  },
];

const DEMO_TABLES = ["OWNER'S TABLE", 'VVIP 1', 'VIP 1', 'VIP 2', 'VIP 3', 'VIP 4', 'VIP 5'];
const DEMO_SERVERS = ['Marco (VIP Lead)', 'Bea (Runner)', 'Ken (Floor)', 'Elena (VIP Host)'];

// Rising champagne bubbles inside the concave meniscus of the w-64 Hero Bump Orb
const CHAMPAGNE_BUBBLES: ReadonlyArray<{
  x: number;
  startY: number;
  r: number;
  durationSec: number;
  delaySec: number;
  driftPx: number;
}> = [
  { x: 24, startY: 146, r: 1.9, durationSec: 2.3, delaySec: 0.1, driftPx: 4 },
  { x: 42, startY: 138, r: 1.3, durationSec: 1.9, delaySec: 0.7, driftPx: -3 },
  { x: 58, startY: 144, r: 2.4, durationSec: 2.8, delaySec: 1.4, driftPx: 5 },
  { x: 74, startY: 134, r: 1.4, durationSec: 2.1, delaySec: 0.3, driftPx: -4 },
  { x: 92, startY: 148, r: 2.0, durationSec: 2.6, delaySec: 1.9, driftPx: 3 },
  { x: 108, startY: 140, r: 1.8, durationSec: 1.85, delaySec: 0.9, driftPx: -5 },
  { x: 126, startY: 132, r: 2.5, durationSec: 3.1, delaySec: 2.2, driftPx: 4 },
  { x: 142, startY: 144, r: 1.3, durationSec: 2.0, delaySec: 0.5, driftPx: -2 },
  { x: 160, startY: 136, r: 2.0, durationSec: 2.45, delaySec: 1.6, driftPx: 5 },
  { x: 176, startY: 150, r: 2.3, durationSec: 2.95, delaySec: 0.2, driftPx: -4 },
  { x: 194, startY: 139, r: 1.4, durationSec: 1.8, delaySec: 1.1, driftPx: 3 },
  { x: 212, startY: 146, r: 1.9, durationSec: 2.35, delaySec: 2.5, driftPx: -3 },
  { x: 228, startY: 133, r: 2.4, durationSec: 3.05, delaySec: 0.8, driftPx: 6 },
  { x: 244, startY: 148, r: 1.3, durationSec: 1.95, delaySec: 1.8, driftPx: -4 },
  { x: 262, startY: 140, r: 2.0, durationSec: 2.7, delaySec: 0.4, driftPx: 4 },
  { x: 278, startY: 135, r: 1.8, durationSec: 2.15, delaySec: 2.1, driftPx: -5 },
  { x: 296, startY: 144, r: 2.5, durationSec: 3.2, delaySec: 1.2, driftPx: 3 },
  { x: 312, startY: 138, r: 1.4, durationSec: 1.9, delaySec: 2.7, driftPx: -3 },
  { x: 330, startY: 149, r: 1.9, durationSec: 2.5, delaySec: 0.6, driftPx: 4 },
  { x: 348, startY: 136, r: 1.3, durationSec: 2.2, delaySec: 1.5, driftPx: -4 },
  { x: 366, startY: 142, r: 1.9, durationSec: 2.4, delaySec: 2.4, driftPx: 3 },
  { x: 382, startY: 132, r: 1.4, durationSec: 1.85, delaySec: 1.3, driftPx: -2 },
  { x: 84, startY: 130, r: 1.9, durationSec: 2.65, delaySec: 2.8, driftPx: 5 },
  { x: 152, startY: 132, r: 1.4, durationSec: 2.05, delaySec: 0.15, driftPx: -4 },
  { x: 236, startY: 129, r: 2.3, durationSec: 2.9, delaySec: 1.7, driftPx: 3 },
  { x: 304, startY: 134, r: 1.8, durationSec: 2.25, delaySec: 2.0, driftPx: -3 },
];

const MENISCUS_FIZZ_CLUSTERS: ReadonlyArray<{
  x: number;
  y: number;
  r: number;
  durationSec: number;
  delaySec: number;
}> = [
  { x: 28, y: 26, r: 1.7, durationSec: 1.4, delaySec: 0.1 },
  { x: 64, y: 31, r: 2.1, durationSec: 1.7, delaySec: 0.5 },
  { x: 100, y: 33, r: 1.8, durationSec: 1.2, delaySec: 0.9 },
  { x: 136, y: 31, r: 2.1, durationSec: 1.6, delaySec: 0.25 },
  { x: 174, y: 26, r: 1.7, durationSec: 1.35, delaySec: 0.75 },
  { x: 226, y: 26, r: 2.1, durationSec: 1.85, delaySec: 1.1 },
  { x: 264, y: 31, r: 1.7, durationSec: 1.25, delaySec: 0.4 },
  { x: 300, y: 33, r: 2.2, durationSec: 1.65, delaySec: 0.85 },
  { x: 338, y: 31, r: 1.7, durationSec: 1.5, delaySec: 0.2 },
  { x: 374, y: 26, r: 1.6, durationSec: 1.15, delaySec: 1.3 },
];

function formatElapsed(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatRelativeAgo(iso: string | null | undefined, nowMs: number): string {
  if (!iso) return 'just now';
  const diffSec = Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 1000));
  if (diffSec < 45) return 'just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ago`;
}

function formatServerShortName(staffName?: string): string {
  if (!staffName) return 'Server';
  const cleaned = staffName.replace(/\s*\([^)]*\)\s*/g, '').trim();
  return cleaned || staffName;
}

function resolveBoothDisplay(tableId: string): { code: string; zoneLabel: string } {
  const meta = INTERPOL_VIP_TABLES.find(
    (t) => t.code.toUpperCase() === tableId.trim().toUpperCase()
  );
  if (!meta) {
    return { code: tableId, zoneLabel: 'VIP Section' };
  }
  const zoneMap: Record<string, string> = {
    dj_booth: 'DJ Booth',
    vip_couch: 'VIP Couch',
    high_table: 'High Table',
  };
  return {
    code: meta.code,
    zoneLabel: zoneMap[meta.zone] || 'VIP Section',
  };
}

function shortenDrinkName(name: string): string {
  return name
    .replace(/\s*\((750ml|700ml|1L|4-Pack|6-Pack)\)/gi, '')
    .replace(/\s+Vodka$/i, '')
    .replace(/\s+Añejo$/i, '')
    .replace(/\s+Energy$/i, '')
    .replace(/\s+Impérial$/i, '')
    .replace(/\s+&\s+Chandon.*$/i, '')
    .replace(/\s+Juice\s+Pitcher$/i, '')
    .replace(/Extra Ice Bucket \+ 4 Sparklers/i, 'Ice + Sparklers')
    .replace(/Calamansi, Lime & Salt Tray/i, 'Citrus Tray')
    .trim();
}

function isPendingOrderStatus(status: DrinkTicket['status']): boolean {
  return status === 'pending' || status === 'sent' || status === 'cached';
}

function isPreparingOrderStatus(status: DrinkTicket['status']): boolean {
  return status === 'preparing' || status === 'making';
}

function isActiveBarTicket(status: DrinkTicket['status']): boolean {
  return isPendingOrderStatus(status) || isPreparingOrderStatus(status);
}

function isBarCompletedStatus(status: DrinkTicket['status']): boolean {
  return (
    status === 'ready' ||
    status === 'poured' ||
    status === 'completed' ||
    status === 'picked_up' ||
    status === 'delivered' ||
    status === 'settled' ||
    status === 'paid' ||
    status === 'closed' ||
    status === 'fulfilled_bar'
  );
}

function isManualOverrideStatus(status: DrinkTicket['status']): boolean {
  return status === 'fulfilled_manual' || status === 'manual_override';
}

function playDispatchChime(audioCtxRef: React.MutableRefObject<AudioContext | null>) {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioCtx();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const now = ctx.currentTime;
    const tones = [
      { freq: 880, start: 0, duration: 0.22 },
      { freq: 1174.66, start: 0.13, duration: 0.3 },
    ];

    for (const tone of tones) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(tone.freq, now + tone.start);

      gain.gain.setValueAtTime(0.0001, now + tone.start);
      gain.gain.exponentialRampToValueAtTime(0.14, now + tone.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + tone.start + tone.duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + tone.start);
      osc.stop(now + tone.start + tone.duration + 0.02);
    }
  } catch {
    // Ignore autoplay restrictions before first gesture
  }
}

function playBumpConfirmTone(audioCtxRef: React.MutableRefObject<AudioContext | null>) {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioCtx();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(659.25, now);
    osc.frequency.exponentialRampToValueAtTime(987.77, now + 0.14);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.11, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.24);
  } catch {
    // Ignore audio errors
  }
}

export function BarDispatchKiosk({
  venueOverride = null,
}: {
  venueOverride?: BarVenueOverride | null;
} = {}) {
  const isSplashActive = useNixSplashActive();
  const [queryVenueOverride, setQueryVenueOverride] = useState<BarVenueOverride | null>(() => {
    if (venueOverride || typeof window === 'undefined') return null;
    const raw = new URLSearchParams(window.location.search).get('venue');
    const clean = (raw || '').trim().toLowerCase();
    if (!clean) return null;
    return {
      id: clean,
      name: clean === 'interpol-cebu' ? 'Interpol' : clean,
      slug: clean,
      isDemo: clean === 'interpol-cebu',
      logoUrl: null,
    };
  });

  useEffect(() => {
    if (venueOverride || typeof window === 'undefined') return;
    const raw = new URLSearchParams(window.location.search).get('venue');
    const clean = (raw || '').trim().toLowerCase();
    if (!clean) return;
    const supabase = createNixSupabaseClient();
    if (!supabase) return;
    let cancelled = false;
    void supabase
      .from('venues')
      .select('id, name, slug, is_demo, logo_url')
      .eq('slug', clean)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled || !data) return;
        setQueryVenueOverride({
          id: String(data.id),
          name: String(data.name),
          slug: String(data.slug || data.id),
          isDemo: Boolean(data.is_demo),
          logoUrl: data.logo_url ? String(data.logo_url) : null,
        });
      });
    return () => {
      cancelled = true;
    };
  }, [venueOverride]);

  const activeVenue = venueOverride ?? queryVenueOverride;
  const scopedVenueId = activeVenue?.id || INTERPOL_CEBU_BRAND.venueId;
  const scopedVenueSlug = activeVenue?.slug || 'interpol-cebu';
  const isDemoVenue = activeVenue ? activeVenue.isDemo : true;

  const barPush = usePushNotifications({ appType: 'bar' });
  const { items: liveMenuCatalog, toggleItemAvailability } = useLiveMenuCatalog(scopedVenueSlug);
  const [floorDrawerOpen, setFloorDrawerOpen] = useState(false);
  const [stock86DrawerOpen, setStock86DrawerOpen] = useState(false);
  const stock86DragStartYRef = useRef<number | null>(null);
  const {
    tickets,
    supabaseSyncStatus,
    hydrated,
    submit,
    markPreparing,
    markReady,
    recallTicket,
    resetDemoSession,
  } = useLiveTickets({
    venueId: scopedVenueId,
    seedDemoTickets: isDemoVenue ? DEMO_SEED_TICKETS : [],
    pollIntervalMs: 2000,
  });

  const {
    shift,
    closingWindow,
    lastCallCountdownLabel,
    activateLastCall,
    closeBarNow,
    markShiftReconciled,
    reopenShift,
  } = useVenueShift({
    venueId: scopedVenueId,
    pollIntervalMs: 3000,
  });

  const [soundEnabled, setSoundEnabled] = useState(true);
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const [queueOrderKeys, setQueueOrderKeys] = useState<string[]>([]);
  const [orbFlash, setOrbFlash] = useState<{
    kind: 'accepted' | 'ready';
    tableId: string;
    serverName: string;
    key: number;
  } | null>(null);
  const [clearedDrawerOpen, setClearedDrawerOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [reconcileModalOpen, setReconcileModalOpen] = useState(false);
  const [lastCallModalOpen, setLastCallModalOpen] = useState(false);
  const [demoUnlockClosingWindow, setDemoUnlockClosingWindow] = useState(false);
  const [lastCallHoldProgress, setLastCallHoldProgress] = useState(0);
  const [isHoldingLastCall, setIsHoldingLastCall] = useState(false);
  const [lockedEodSummary, setLockedEodSummary] = useState<BarEodSummary | null>(null);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [archivedTicketMap, setArchivedTicketMap] = useState<Record<string, string>>({});

  useEffect(() => {
    setArchivedTicketMap(readArchivedTicketMap(scopedVenueId));
  }, [scopedVenueId]);

  const headerMenuRef = useRef<HTMLDivElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const seenActiveKeysRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef(false);
  const orbFlashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCardTapRef = useRef<{ key: string; at: number } | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const holdRafRef = useRef<number | null>(null);
  const holdStartMsRef = useRef<number | null>(null);
  const holdPointerIdRef = useRef<number | null>(null);
  const holdNotifiedLockedRef = useRef(false);
  const suppressNextOrbClickRef = useRef(false);

  const showToast = useCallback((message: string) => {
    setToastMsg(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(''), 2400);
  }, []);

  // Screen Wake Lock (mount, visibility resume, and first user gesture) with silent fallback
  const requestScreenWakeLock = useCallback(async () => {
    if (typeof navigator === 'undefined') return;
    if (!('wakeLock' in navigator) || typeof navigator.wakeLock?.request !== 'function') return;
    if (wakeLockRef.current && !wakeLockRef.current.released) return;
    try {
      const sentinel = await navigator.wakeLock.request('screen');
      wakeLockRef.current = sentinel;
      setWakeLockActive(true);
    } catch {
      // Silently ignore unsupported / permission / background failures
    }
  }, []);

  useEffect(() => {
    void requestScreenWakeLock();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void requestScreenWakeLock();
      }
    };

    const handleFirstGesture = () => {
      void requestScreenWakeLock();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pointerdown', handleFirstGesture, { passive: true, once: true });

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pointerdown', handleFirstGesture);
      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => undefined);
        wakeLockRef.current = null;
      }
    };
  }, [requestScreenWakeLock]);

  // Close top-right utility menu on outside click or Escape
  useEffect(() => {
    if (!headerMenuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (headerMenuRef.current && !headerMenuRef.current.contains(e.target as Node)) {
        setHeaderMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setHeaderMenuOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [headerMenuOpen]);

  // 500ms clock tick for crisp MM:SS timers & relative timestamps
  useEffect(() => {
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 500);
    return () => clearInterval(id);
  }, []);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (orbFlashTimerRef.current) clearTimeout(orbFlashTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (holdRafRef.current !== null) cancelAnimationFrame(holdRafRef.current);
    };
  }, []);

  // Active tickets sorted oldest-first (highest urgency top-left)
  const activeTickets = useMemo(() => {
    return tickets
      .filter((t) => isActiveBarTicket(t.status))
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
  }, [tickets]);

  const unacknowledgedTickets = useMemo(
    () => activeTickets.filter((t) => isPendingOrderStatus(t.status)),
    [activeTickets]
  );

  // Detect newly arrived pending tickets -> play chime + auto-focus incoming alert
  useEffect(() => {
    if (!hydrated) return;

    if (!initializedRef.current) {
      initializedRef.current = true;
      for (const t of activeTickets) {
        seenActiveKeysRef.current.add(t.idempotency_key);
      }
      return;
    }

    const freshPendingTickets: DrinkTicket[] = [];
    for (const t of activeTickets) {
      if (!seenActiveKeysRef.current.has(t.idempotency_key)) {
        seenActiveKeysRef.current.add(t.idempotency_key);
        if (isPendingOrderStatus(t.status)) {
          freshPendingTickets.push(t);
        }
      }
    }

    if (freshPendingTickets.length > 0) {
      if (soundEnabled) {
        playDispatchChime(audioCtxRef);
      }
      setFocusedKey((prev) => {
        const current = activeTickets.find((t) => t.idempotency_key === prev);
        if (current && isPendingOrderStatus(current.status)) {
          return prev;
        }
        return freshPendingTickets[0].idempotency_key;
      });
    }
  }, [activeTickets, hydrated, soundEnabled]);

  // Repeat subtle alert chime while unacknowledged incoming orders remain pending
  useEffect(() => {
    if (unacknowledgedTickets.length === 0 || !soundEnabled) return;
    const id = setInterval(() => {
      playDispatchChime(audioCtxRef);
    }, 5500);
    return () => clearInterval(id);
  }, [soundEnabled, unacknowledgedTickets.length]);

  // Auto-interrupt history drawer immediately whenever a live VIP bar order arrives
  useEffect(() => {
    if (activeTickets.length > 0) {
      setIsHistoryOpen(false);
      if (!lockedEodSummary) {
        setReconcileModalOpen(false);
      }
    }
  }, [activeTickets.length, lockedEodSummary]);

  // Sync FIFO queueOrderKeys with activeTickets
  useEffect(() => {
    const activeKeys = activeTickets.map((t) => t.idempotency_key);
    const activeSet = new Set(activeKeys);
    setQueueOrderKeys((prev) => {
      const kept = prev.filter((k) => activeSet.has(k));
      const keptSet = new Set(kept);
      const added = activeKeys.filter((k) => !keptSet.has(k));
      const next = [...kept, ...added];
      if (next.length === prev.length && next.every((k, i) => k === prev[i])) {
        return prev;
      }
      return next;
    });
  }, [activeTickets]);

  const orderedActiveTickets = useMemo(() => {
    if (!activeTickets.length) return [];
    const byKey = new Map(activeTickets.map((t) => [t.idempotency_key, t]));
    const ordered: DrinkTicket[] = [];
    const seen = new Set<string>();
    for (const k of queueOrderKeys) {
      const match = byKey.get(k);
      if (match) {
        ordered.push(match);
        seen.add(k);
      }
    }
    for (const t of activeTickets) {
      if (!seen.has(t.idempotency_key)) {
        ordered.push(t);
      }
    }
    return ordered;
  }, [activeTickets, queueOrderKeys]);

  // Maintain valid focused ticket (auto-advance to front of orderedActiveTickets when current disappears)
  useEffect(() => {
    if (orderedActiveTickets.length === 0) {
      if (focusedKey !== null) setFocusedKey(null);
      return;
    }
    const stillActive = focusedKey
      ? orderedActiveTickets.some((t) => t.idempotency_key === focusedKey)
      : false;
    if (!stillActive) {
      setFocusedKey(orderedActiveTickets[0].idempotency_key);
    }
  }, [orderedActiveTickets, focusedKey]);

  const focusedTicket = useMemo(() => {
    if (!orderedActiveTickets.length) return null;
    return (
      orderedActiveTickets.find((t) => t.idempotency_key === focusedKey) ||
      orderedActiveTickets[0]
    );
  }, [orderedActiveTickets, focusedKey]);

  // Bottom iPad Dock: persist ALL bumped tickets for the entire shift (ready / picked_up / delivered / settled) until Archive Night
  const recentlyBumpedTickets = useMemo(() => {
    return tickets
      .filter((t) => {
        if (t.items.length === 0) return false;
        if (!isBarCompletedStatus(t.status)) return false;
        const archivedAt = (t as DrinkTicket & { archived_at?: string | null }).archived_at;
        if (archivedAt || String(t.status || '').toLowerCase() === 'archived') return false;
        if (archivedTicketMap[t.idempotency_key]) return false;
        return true;
      })
      .sort(
        (a, b) =>
          new Date(b.ready_at || b.updated_at || b.created_at).getTime() -
          new Date(a.ready_at || a.updated_at || a.created_at).getTime()
      );
  }, [archivedTicketMap, tickets]);

  // All cleared tickets for full history slide-over drawer (keeps full historical data even after Archive Night)
  const allClearedTickets = useMemo(() => {
    return tickets
      .filter(
        (t) =>
          (t.items.length > 0 && isBarCompletedStatus(t.status)) ||
          isManualOverrideStatus(t.status)
      )
      .sort(
        (a, b) =>
          new Date(b.delivered_at || b.ready_at || b.updated_at || b.created_at).getTime() -
          new Date(a.delivered_at || a.ready_at || a.updated_at || a.created_at).getTime()
      );
  }, [tickets]);

  // Step 1 Action: Acknowledge order (pending/sent -> preparing) and cycle it to the back of the orb stack
  const handleAcceptTicket = useCallback(
    async (ticket: DrinkTicket) => {
      const remaining = orderedActiveTickets.filter(
        (t) => t.idempotency_key !== ticket.idempotency_key
      );
      setQueueOrderKeys((prev) => [
        ...prev.filter((k) => k !== ticket.idempotency_key),
        ticket.idempotency_key,
      ]);
      setFocusedKey(remaining[0]?.idempotency_key ?? ticket.idempotency_key);

      if (soundEnabled) {
        playBumpConfirmTone(audioCtxRef);
      }

      const tableMeta = INTERPOL_VIP_TABLES.find((t) => t.code === ticket.table_id);
      const tableLabel = tableMeta?.name || ticket.table_id;
      showToast(`Accepted • ${tableLabel} moved to pouring`);

      await markPreparing(ticket.idempotency_key);

      void sendPushNotification({
        appType: 'guest',
        tableId: ticket.table_id,
        type: 'order_update',
        title: `Preparing Your Order • Table ${tableLabel}`,
        body: `The bar is preparing your drinks for ${tableLabel}.`,
        tag: `order-${ticket.idempotency_key}`,
        renotify: true,
        urgent: true,
        accent: 'gold',
      });
    },
    [markPreparing, orderedActiveTickets, showToast, soundEnabled]
  );

  // Step 2 Action: Mark Ready for Pickup (preparing -> ready) -> emerald flash, moves to Recently Bumped, advances queue
  const handleBumpTicket = useCallback(
    async (ticket: DrinkTicket) => {
      const serverShort = formatServerShortName(ticket.staff_name);
      const remaining = activeTickets.filter((t) => t.idempotency_key !== ticket.idempotency_key);
      setFocusedKey(remaining[0]?.idempotency_key ?? null);

      setOrbFlash({
        kind: 'ready',
        tableId: ticket.table_id,
        serverName: serverShort,
        key: Date.now(),
      });
      if (orbFlashTimerRef.current) clearTimeout(orbFlashTimerRef.current);
      orbFlashTimerRef.current = setTimeout(() => {
        setOrbFlash(null);
      }, 1500);

      if (soundEnabled) {
        playBumpConfirmTone(audioCtxRef);
      }

      await markReady(ticket.idempotency_key);

      const firstItem = ticket.items[0];
      const itemSummary =
        ticket.items.length > 1 && firstItem
          ? `${firstItem.qty}× ${firstItem.name} +${ticket.items.length - 1} more`
          : firstItem
          ? `${firstItem.qty}× ${firstItem.name}`
          : 'VIP drink order';

      void sendPushNotification({
        appType: 'staff',
        staffId: ticket.staff_name,
        tableId: ticket.table_id,
        fallbackToAllStaff: true,
        title: `Order Ready • ${ticket.table_id}`,
        body: `${itemSummary} ready at Service Well for ${serverShort}`,
        tag: `ready-staff-${ticket.idempotency_key}`,
        urgent: true,
        accent: 'emerald',
      });

      const readyTableMeta = INTERPOL_VIP_TABLES.find((t) => t.code === ticket.table_id);
      const readyTableLabel = readyTableMeta?.name || ticket.table_id;
      void sendPushNotification({
        appType: 'guest',
        tableId: ticket.table_id,
        type: 'order_update',
        title: `Drinks Ready • Table ${readyTableLabel}`,
        body: `${itemSummary} is ready at the bar and being picked up for your table.`,
        tag: `order-${ticket.idempotency_key}`,
        renotify: true,
        accent: 'emerald',
      });
    },
    [activeTickets, markReady, soundEnabled]
  );

  // Unified 2-step primary action for Orb tap / Spacebar
  const handleOrbPrimaryAction = useCallback(
    (ticket: DrinkTicket) => {
      if (isPendingOrderStatus(ticket.status)) {
        void handleAcceptTicket(ticket);
      } else {
        void handleBumpTicket(ticket);
      }
    },
    [handleAcceptTicket, handleBumpTicket]
  );

  // Single tap focuses ticket in Hero Orb; double-tap executes current step (pending -> preparing, preparing -> ready)
  const handleTicketCardTap = useCallback(
    (ticket: DrinkTicket) => {
      const now = Date.now();
      const prevTap = lastCardTapRef.current;
      if (prevTap && prevTap.key === ticket.idempotency_key && now - prevTap.at < 320) {
        lastCardTapRef.current = null;
        handleOrbPrimaryAction(ticket);
        return;
      }
      lastCardTapRef.current = { key: ticket.idempotency_key, at: now };

      setOrbFlash(null);
      setQueueOrderKeys((prev) => [
        ticket.idempotency_key,
        ...prev.filter((k) => k !== ticket.idempotency_key),
      ]);
      setFocusedKey(ticket.idempotency_key);
    },
    [handleOrbPrimaryAction]
  );

  // Live Tonight's Reconciliation Totals (active unarchived completed shift tickets)
  const reconcileTotals = useMemo(() => {
    let totalItemsPoured = 0;
    let totalBottlesPoured = 0;
    let totalBarVolumePhp = 0;
    let ticketLevelCompsPhp = 0;

    const boothMap = new Map<string, { label: string; count: number; volumePhp: number }>();
    const itemMap = new Map<string, { name: string; qty: number; volumePhp: number }>();

    for (const ticket of recentlyBumpedTickets) {
      const ticketGross = getTicketGrossPhp(ticket);
      totalBarVolumePhp += ticketGross;
      ticketLevelCompsPhp += getTicketCompPhp(ticket);

      const boothCode = resolveBoothDisplay(ticket.table_id).code;
      const boothEntry = boothMap.get(boothCode) || {
        label: boothCode,
        count: 0,
        volumePhp: 0,
      };
      boothEntry.count += 1;
      boothEntry.volumePhp += ticketGross;
      boothMap.set(boothCode, boothEntry);

      for (const item of ticket.items) {
        totalItemsPoured += item.qty;
        if (isBottleItemSku(item.sku_id, item.name)) {
          totalBottlesPoured += item.qty;
        }
        const cleanName = shortenDrinkName(item.name);
        const key = cleanName.toLowerCase();
        const existing = itemMap.get(key) || { name: cleanName, qty: 0, volumePhp: 0 };
        existing.qty += item.qty;
        existing.volumePhp += item.qty * item.unit_price_php;
        itemMap.set(key, existing);
      }
    }

    const approvedCompsPhp =
      recentlyBumpedTickets.length > 0
        ? readLocalApprovedComps().reduce(
            (sum, comp) => sum + Math.max(0, comp.discountAmountPhp || 0),
            0
          )
        : 0;

    const compedValuePhp = Math.max(ticketLevelCompsPhp, approvedCompsPhp);

    return {
      totalTickets: recentlyBumpedTickets.length,
      totalItemsPoured,
      totalBottlesPoured,
      compedValuePhp,
      totalBarVolumePhp,
      boothBreakdown: Array.from(boothMap.values()).sort((a, b) => b.volumePhp - a.volumePhp),
      topItems: Array.from(itemMap.values()).sort(
        (a, b) => b.qty - a.qty || b.volumePhp - a.volumePhp
      ),
    };
  }, [recentlyBumpedTickets]);

  // PIN-confirmed End-of-Night Bar Reconciliation: locks ledger snapshot, archives shift tickets, resets counter
  const handleConfirmBarReconcile = useCallback(
    async (authorizedBy: string, authorizedRole: string): Promise<BarEodSummary> => {
      const closedAtIso = new Date().toISOString();
      const summary: BarEodSummary = {
        id: `bar-eod-${Date.now()}`,
        closedAtIso,
        authorizedBy,
        authorizedRole,
        totalTickets: reconcileTotals.totalTickets,
        totalItemsPoured: reconcileTotals.totalItemsPoured,
        totalBottlesPoured: reconcileTotals.totalBottlesPoured,
        compedValuePhp: reconcileTotals.compedValuePhp,
        totalBarVolumePhp: reconcileTotals.totalBarVolumePhp,
        boothBreakdown: reconcileTotals.boothBreakdown,
        topItems: reconcileTotals.topItems,
      };

      persistBarEodSummary(summary, scopedVenueId);
      setLockedEodSummary(summary);

      const keysToArchive = recentlyBumpedTickets.map((t) => t.idempotency_key);
      if (keysToArchive.length > 0) {
        const nextArchived = { ...archivedTicketMap };
        for (const key of keysToArchive) {
          nextArchived[key] = closedAtIso;
        }
        writeArchivedTicketMap(nextArchived, scopedVenueId);
        setArchivedTicketMap(nextArchived);

        try {
          const supabase = createNixSupabaseClient();
          if (supabase) {
            await supabase
              .from('drink_tickets')
              .update({ archived_at: closedAtIso, updated_at: closedAtIso })
              .in('idempotency_key', keysToArchive);
          }
        } catch {
          // Gracefully ignore if archived_at column is not yet added in Supabase
        }
      }

      await markShiftReconciled(authorizedBy);
      showToast(`Bar shift reconciled & locked by ${authorizedBy}`);
      return summary;
    },
    [archivedTicketMap, markShiftReconciled, recentlyBumpedTickets, reconcileTotals, scopedVenueId, showToast]
  );

  // Recall bumped ticket back to 'preparing' in Supabase & focus it in the Hero Orb
  const handleRecallTicket = useCallback(
    async (ticket: DrinkTicket) => {
      seenActiveKeysRef.current.add(ticket.idempotency_key);
      setOrbFlash(null);
      setIsHistoryOpen(false);
      setArchivedTicketMap((prev) => {
        if (!prev[ticket.idempotency_key]) return prev;
        const next = { ...prev };
        delete next[ticket.idempotency_key];
        writeArchivedTicketMap(next, scopedVenueId);
        return next;
      });
      await recallTicket(ticket.idempotency_key);
      setFocusedKey(ticket.idempotency_key);
      setClearedDrawerOpen(false);
      showToast(`Recalled Booth ${ticket.table_id} back to well`);
    },
    [recallTicket, scopedVenueId, showToast]
  );

  // End-of-Night Archive: stamps archived_at in Supabase (if column exists) & localStorage so board starts fresh without deleting history
  const handleArchiveNight = useCallback(async () => {
    const keysToArchive = recentlyBumpedTickets.map((t) => t.idempotency_key);
    if (keysToArchive.length === 0) {
      showToast('No bumped shift tickets to archive');
      return;
    }

    const nowIso = new Date().toISOString();
    setArchivedTicketMap((prev) => {
      const next = { ...prev };
      for (const key of keysToArchive) {
        next[key] = nowIso;
      }
      writeArchivedTicketMap(next, scopedVenueId);
      return next;
    });

    try {
      const supabase = createNixSupabaseClient();
      if (supabase) {
        await supabase
          .from('drink_tickets')
          .update({ archived_at: nowIso, updated_at: nowIso })
          .in('idempotency_key', keysToArchive);
      }
    } catch {
      // Gracefully ignore if archived_at column has not been added yet; local archive still clears the dock
    }

    showToast(`Archived ${keysToArchive.length} shift ticket${keysToArchive.length === 1 ? '' : 's'} — Ready for next night`);
  }, [recentlyBumpedTickets, scopedVenueId, showToast]);

  // Keyboard Space shortcut -> executes current step on focused ticket (Accept receipt -> Mark ready)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (clearedDrawerOpen || headerMenuOpen || reconcileModalOpen || lastCallModalOpen) return;
      if (!focusedTicket) return;
      e.preventDefault();
      if (orbFlash) {
        setOrbFlash(null);
        return;
      }
      handleOrbPrimaryAction(focusedTicket);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    clearedDrawerOpen,
    focusedTicket,
    handleOrbPrimaryAction,
    headerMenuOpen,
    lastCallModalOpen,
    orbFlash,
    reconcileModalOpen,
  ]);

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    if (next) {
      playDispatchChime(audioCtxRef);
    }
  };

  const handleSimulateIncoming = useCallback(async () => {
    const table = DEMO_TABLES[Math.floor(Math.random() * DEMO_TABLES.length)];
    const staff = DEMO_SERVERS[Math.floor(Math.random() * DEMO_SERVERS.length)];
    const bottles = VIP_DRINK_CATALOG.filter((item) => isSpiritBottleCategory(item.category));
    const mixers = VIP_DRINK_CATALOG.filter((item) => item.category === 'mixers');
    const bottle = bottles[Math.floor(Math.random() * bottles.length)] ?? VIP_DRINK_CATALOG[0];
    const mixer = mixers[Math.floor(Math.random() * mixers.length)] ?? VIP_DRINK_CATALOG[0];

    await submit({
      table_id: table,
      staff_name: staff,
      notes: Math.random() > 0.45 ? 'Rush VIP • Sparklers' : 'Extra Ice',
      items: [
        {
          sku_id: bottle.sku_id,
          name: bottle.name,
          qty: 1,
          unit_price_php: bottle.unit_price_php,
        },
        {
          sku_id: mixer.sku_id,
          name: mixer.name,
          qty: 2,
          unit_price_php: mixer.unit_price_php,
        },
      ],
    });
  }, [submit]);

  const handleResetDemo = useCallback(async () => {
    await resetDemoSession();
    await reopenShift();
    setFocusedKey(null);
    setOrbFlash(null);
    setClearedDrawerOpen(false);
    setIsHistoryOpen(false);
    setArchivedTicketMap({});
    writeArchivedTicketMap({}, scopedVenueId);
    seenActiveKeysRef.current.clear();
    showToast('Bar queue & shift reset');
  }, [reopenShift, resetDemoSession, scopedVenueId, showToast]);

  const cancelLastCallHold = useCallback(() => {
    if (holdRafRef.current !== null) {
      cancelAnimationFrame(holdRafRef.current);
      holdRafRef.current = null;
    }
    holdStartMsRef.current = null;
    holdPointerIdRef.current = null;
    holdNotifiedLockedRef.current = false;
    setIsHoldingLastCall(false);
    setLastCallHoldProgress(0);
  }, []);

  const isClosingWindowUnlocked = closingWindow.isWithinWindow || demoUnlockClosingWindow;
  const isShiftLastCall = shift.shift_status === 'LAST_CALL';
  const isShiftBarClosed = shift.shift_status === 'BAR_CLOSED';
  const isShiftReconciled = shift.shift_status === 'RECONCILED';
  const canHoldForLastCall =
    !focusedTicket && !orbFlash && shift.shift_status === 'OPEN';

  const handleOrbPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    void barPush.requestAndSubscribePush({ appType: 'bar' });
    if (!canHoldForLastCall) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    cancelLastCallHold();
    holdPointerIdRef.current = e.pointerId;
    holdStartMsRef.current = performance.now();
    holdNotifiedLockedRef.current = false;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic capture failures
    }

    const tick = (now: number) => {
      if (holdStartMsRef.current === null || holdPointerIdRef.current !== e.pointerId) return;
      const elapsed = now - holdStartMsRef.current;

      if (elapsed >= LAST_CALL_HOLD_THRESHOLD_MS) {
        if (!isClosingWindowUnlocked) {
          if (!holdNotifiedLockedRef.current && elapsed >= 520) {
            holdNotifiedLockedRef.current = true;
            suppressNextOrbClickRef.current = true;
            showToast(
              `Last Call unlocks within ${shift.last_call_window_minutes} mins of closing time (${closingWindow.unlocksAtLabel})`
            );
            cancelLastCallHold();
          } else {
            holdRafRef.current = requestAnimationFrame(tick);
          }
          return;
        }

        const holdElapsed = elapsed - LAST_CALL_HOLD_THRESHOLD_MS;
        const pct = Math.max(0, Math.min(1, holdElapsed / LAST_CALL_HOLD_DURATION_MS));
        setIsHoldingLastCall(true);
        setLastCallHoldProgress(pct);

        if (pct >= 1) {
          suppressNextOrbClickRef.current = true;
          cancelLastCallHold();
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            navigator.vibrate(20);
          }
          setLastCallModalOpen(true);
          return;
        }
      }

      holdRafRef.current = requestAnimationFrame(tick);
    };

    holdRafRef.current = requestAnimationFrame(tick);
  };

  const handleOrbPointerUpOrCancel = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (holdPointerIdRef.current !== e.pointerId) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    const wasHoldingRing = isHoldingLastCall;
    cancelLastCallHold();
    if (wasHoldingRing) {
      // Suppress trailing click toggle when user released a partial Last Call hold early
      suppressNextOrbClickRef.current = true;
    }
  };

  const handleActivateLastCallConfirm = useCallback(
    async (durationMinutes: 15 | 30, authorizedBy: string) => {
      await activateLastCall(durationMinutes);
      if (soundEnabled) {
        playBumpConfirmTone(audioCtxRef);
      }
      showToast(`Last Call activated (${durationMinutes}m) by ${authorizedBy}`);
    },
    [activateLastCall, showToast, soundEnabled]
  );

  const handleCloseBarNow = useCallback(async () => {
    await closeBarNow();
    showToast('Bar closed for the night — ready to reconcile');
  }, [closeBarNow, showToast]);

  const focusedServerShort = focusedTicket ? formatServerShortName(focusedTicket.staff_name) : '';
  const focusedTableName = focusedTicket
    ? (
        INTERPOL_VIP_TABLES.find((t) => t.code === focusedTicket.table_id)?.name ||
        focusedTicket.table_id
      ).toUpperCase()
    : '';
  const waitingQueueCount = Math.max(0, activeTickets.length - 1);
  const isFocusedPending = Boolean(focusedTicket && isPendingOrderStatus(focusedTicket.status));
  const isFocusedPreparing = Boolean(focusedTicket && isPreparingOrderStatus(focusedTicket.status));
  const isIncomingStrobeActive = unacknowledgedTickets.length > 0;
  const isShowingOrbFlash = orbFlash !== null;
  const isDispatchActive = activeTickets.length > 0 || isShowingOrbFlash;
  const showHistoryPanel = isHistoryOpen && !isDispatchActive;
  const isLiquidActive = isFocusedPreparing && !isShowingOrbFlash;

  const eightySixedCount = useMemo(
    () => liveMenuCatalog.filter((item) => !item.is_available).length,
    [liveMenuCatalog]
  );

  const activeTableCount = useMemo(() => {
    const activeSet = new Set<string>(["OWNER'S TABLE", 'VIP 1', 'VIP 4', 'COUCH 2']);
    for (const t of activeTickets) {
      if (t.table_id) activeSet.add(t.table_id.toUpperCase());
    }
    return activeSet.size;
  }, [activeTickets]);

  const handleToggleQuick86 = useCallback(
    async (slug: string, displayName: string) => {
      const result = await toggleItemAvailability(slug);
      if (!result.ok || result.updatedCount === 0) {
        showToast(
          `86 sync error for ${displayName}: ${result.error || '0 rows updated in Supabase'}`
        );
        return;
      }
      showToast(
        result.isAvailable
          ? `Back in stock: ${displayName}`
          : `86'd: ${displayName} — blocked on Staff & Guest menus`
      );
    },
    [showToast, toggleItemAvailability]
  );

  return (
    <main className="relative h-[100dvh] w-full overflow-hidden overscroll-none select-none touch-manipulation text-purple-50 flex flex-col bg-[#090512] bg-[radial-gradient(ellipse_88%_42%_at_50%_0%,rgba(126,34,206,0.32)_0%,rgba(76,29,149,0.14)_48%,transparent_80%),radial-gradient(circle_at_50%_52%,rgba(147,51,234,0.14)_0%,transparent_54%)]">
      {/* Subtle Peripheral Ambient Pulse When New Order Arrives */}
      {isIncomingStrobeActive && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-40 peripheral-strobe-overlay"
        />
      )}

      {/* Subtle Floating Toast */}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-5 inset-x-0 z-50 flex justify-center pointer-events-none"
        >
          <span className="px-4 py-2 rounded-full bg-emerald-950/95 border border-emerald-400/50 text-emerald-200 text-xs font-bold shadow-xl backdrop-blur-md">
            {toastMsg}
          </span>
        </div>
      )}

      {/* =================================================================== */}
      {/* BORDERLESS INTERPOL BAR HEADER (iPadOS SAFE-AREA AWARE)             */}
      {/* =================================================================== */}
      <header className="relative z-30 shrink-0 bg-transparent overflow-visible px-5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2">
        <div className="relative flex items-center justify-end min-h-[108px]">
          {/* Centered Unclipped Interpol Black-Cat Emblem + INTERPOL BAR Lockup */}
          <div className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-visible">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute w-52 h-52 rounded-full bg-[radial-gradient(circle,rgba(168,85,247,0.22)_0%,rgba(88,28,135,0.08)_44%,transparent_70%)]"
            />
            <div
              className="absolute inset-0 flex flex-col items-center justify-center text-center"
              style={{ transform: 'translateZ(0)', willChange: 'opacity' }}
            >
              <h1 className="leading-none flex flex-col items-center justify-center">
                {activeVenue && !activeVenue.isDemo ? (
                  activeVenue.logoUrl ? (
                    <>
                      <img
                        data-header-logo
                        src={activeVenue.logoUrl}
                        alt={activeVenue.name}
                        className={`max-h-10 max-w-[200px] w-auto object-contain drop-shadow-[0_2px_12px_rgba(9,5,18,0.95)] ${
                          isSplashActive ? 'opacity-0 pointer-events-none' : 'opacity-100'
                        }`}
                      />
                      <span className="mt-1 text-[9px] font-bold uppercase tracking-[0.26em] text-purple-200/75">
                        {activeVenue.name} • BAR
                      </span>
                    </>
                  ) : (
                    <>
                      <span
                        data-header-logo
                        className={`text-2xl font-black tracking-[0.28em] text-white drop-shadow-[0_0_16px_rgba(168,85,247,0.45)] ${
                          isSplashActive ? 'opacity-0 pointer-events-none' : 'opacity-100'
                        }`}
                      >
                        NIX
                      </span>
                      <span className="mt-0.5 text-[9px] font-bold uppercase tracking-[0.26em] text-purple-200/75">
                        {activeVenue.name} • BAR
                      </span>
                    </>
                  )
                ) : (
                  <img
                    data-header-logo
                    src="/interpol-logo.png"
                    alt="Interpol"
                    width={224}
                    height={102}
                    loading="eager"
                    decoding="sync"
                    style={{ transform: 'translateZ(0)', willChange: 'opacity' }}
                    className={`w-48 sm:w-56 h-auto object-contain drop-shadow-[0_2px_12px_rgba(9,5,18,0.95)] ${
                      isSplashActive ? 'opacity-0 pointer-events-none' : 'opacity-100'
                    }`}
                  />
                )}
              </h1>
            </div>
          </div>

          {/* Right Utility Controls: Quick Chime Toggle + Hamburger Menu */}
          <div className="relative z-20 flex items-center gap-2">
            <button
              type="button"
              onClick={handleToggleSound}
              aria-label={soundEnabled ? 'Mute bar chime' : 'Enable bar chime'}
              className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all active:scale-95 ${
                soundEnabled
                  ? 'bg-white/[0.05] text-purple-100 hover:bg-white/[0.09]'
                  : 'bg-white/[0.03] text-purple-400/60 hover:bg-white/[0.07]'
              }`}
            >
              {soundEnabled ? (
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"
                  />
                </svg>
              ) : (
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15zM17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2"
                  />
                </svg>
              )}
            </button>

            <div ref={headerMenuRef} className="relative">
              <button
                type="button"
                aria-label="Open bar terminal menu"
                aria-expanded={headerMenuOpen}
                aria-haspopup="menu"
                onClick={() => setHeaderMenuOpen((prev) => !prev)}
                className={`relative w-10 h-10 rounded-xl flex items-center justify-center transition-all active:scale-95 ${
                  headerMenuOpen
                    ? 'bg-purple-500/30 text-white'
                    : 'bg-white/[0.05] hover:bg-white/[0.09] text-purple-100'
                }`}
              >
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  {headerMenuOpen ? (
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  ) : (
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 7h16M4 12h16M4 17h16" />
                  )}
                </svg>
                <span
                  aria-hidden="true"
                  className={`absolute top-2 right-2 w-2 h-2 rounded-full ${
                    supabaseSyncStatus === 'live_supabase' || supabaseSyncStatus === 'local_demo'
                      ? 'bg-emerald-400'
                      : supabaseSyncStatus === 'table_missing'
                        ? 'bg-rose-400 animate-pulse'
                        : 'bg-amber-400 animate-pulse'
                  }`}
                />
              </button>

              {headerMenuOpen && (
                <div
                  role="menu"
                  aria-label="Bar terminal utilities"
                  className="absolute right-0 top-[calc(100%+8px)] z-50 w-[280px] rounded-2xl bg-[#150b29]/95 backdrop-blur-xl border border-purple-400/30 shadow-[0_20px_60px_rgba(0,0,0,0.9),0_0_28px_rgba(168,85,247,0.22)] overflow-hidden divide-y divide-purple-500/15"
                >
                  <div className="px-4 py-3 bg-black/25 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-2 h-2 shrink-0 rounded-full ${
                            supabaseSyncStatus === 'live_supabase' ||
                            supabaseSyncStatus === 'local_demo'
                              ? 'bg-emerald-400 animate-pulse'
                              : supabaseSyncStatus === 'table_missing'
                                ? 'bg-rose-400 animate-pulse'
                                : 'bg-amber-400'
                          }`}
                        />
                        <span className="text-xs font-extrabold text-white truncate">
                          {supabaseSyncStatus === 'live_supabase'
                            ? 'LIVE • Supabase'
                            : supabaseSyncStatus === 'table_missing'
                              ? 'Local Only • Table Missing'
                              : supabaseSyncStatus === 'local_demo'
                                ? 'LOCAL BRIDGE • Synced'
                                : 'Offline'}
                        </span>
                      </div>
                      <span className="text-[10px] font-semibold text-purple-300/75">
                        {wakeLockActive ? 'Screen Awake' : INTERPOL_CEBU_BRAND.city}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      setClearedDrawerOpen(true);
                    }}
                    className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-white/5 transition-colors"
                  >
                    <div>
                      <span className="block text-xs font-bold text-white">Full History &amp; Recall</span>
                      <span className="block text-[10px] text-purple-300/70">
                        View all bumped &amp; delivered tickets
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-purple-500/30 text-[10px] font-extrabold text-white tabular-nums">
                      {allClearedTickets.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      void handleArchiveNight();
                    }}
                    className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-purple-500/15 transition-colors"
                  >
                    <div>
                      <span className="block text-xs font-bold text-purple-100">Archive Night</span>
                      <span className="block text-[10px] text-purple-300/70">
                        Clear bottom dock for next shift (keeps history)
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-extrabold text-purple-200 tabular-nums">
                      {recentlyBumpedTickets.length}
                    </span>
                  </button>

                  <div className="px-4 py-2.5 bg-black/20 font-mono text-[10px] leading-relaxed space-y-0.5">
                    <div className="flex items-center justify-between font-sans text-[9.5px] font-bold uppercase tracking-wider text-purple-300/80 mb-0.5">
                      <span>Push Status</span>
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          barPush.isSubscribed ? 'bg-emerald-400' : 'bg-[#E5B869]'
                        }`}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-purple-300/75">Standalone:</span>
                      <span
                        className={
                          barPush.diagnostics.isStandalone
                            ? 'text-emerald-300 font-semibold'
                            : 'text-amber-300 font-semibold'
                        }
                      >
                        {String(barPush.diagnostics.isStandalone)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-purple-300/75">Permission:</span>
                      <span
                        className={
                          barPush.diagnostics.permission === 'granted'
                            ? 'text-emerald-300 font-semibold'
                            : barPush.diagnostics.permission === 'denied'
                            ? 'text-rose-300 font-semibold'
                            : 'text-amber-300 font-semibold'
                        }
                      >
                        {barPush.diagnostics.permission}
                      </span>
                    </div>
                    <div className="pt-0.5 border-t border-purple-500/15">
                      <span className="text-purple-300/75 block">Endpoint:</span>
                      <span
                        className={`block break-all text-[9.5px] ${
                          barPush.diagnostics.lastError
                            ? 'text-rose-300'
                            : barPush.diagnostics.endpoint
                            ? 'text-emerald-200'
                            : 'text-purple-200/70'
                        }`}
                      >
                        {barPush.diagnostics.endpointPreview}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      void barPush.sendTestPush();
                    }}
                    className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-[#E5B869]/10 transition-colors"
                  >
                    <div>
                      <span className="block text-xs font-bold text-[#F7DC9E]">
                        Send Test Push
                      </span>
                      <span className="block text-[10px] text-purple-300/70">
                        Verify APNs / FCM delivery &amp; HTTP status
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-[#E5B869]/15 text-[10px] font-extrabold text-[#F7DC9E]">
                      HTTP
                    </span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      setDemoUnlockClosingWindow((prev) => {
                        const next = !prev;
                        showToast(
                          next
                            ? 'Closing window unlocked for testing — hold orb 2s for Last Call'
                            : `Closing schedule active (${closingWindow.unlocksAtLabel} – ${closingWindow.closingLabel})`
                        );
                        return next;
                      });
                    }}
                    className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-amber-500/10 transition-colors"
                  >
                    <div>
                      <span className="block text-xs font-bold text-amber-200">
                        {demoUnlockClosingWindow
                          ? 'Closing Window: Unlocked (Demo)'
                          : 'Simulate Closing Window'}
                      </span>
                      <span className="block text-[10px] text-purple-300/70">
                        {demoUnlockClosingWindow
                          ? 'Tap to restore real 90m closing gate'
                          : `Auto-unlocks at ${closingWindow.unlocksAtLabel} (${closingWindow.closingLabel} close)`}
                      </span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[9.5px] font-extrabold uppercase ${
                        demoUnlockClosingWindow
                          ? 'bg-amber-400/25 text-amber-200'
                          : 'bg-white/10 text-purple-200/80'
                      }`}
                    >
                      {demoUnlockClosingWindow ? 'ON' : 'OFF'}
                    </span>
                  </button>

                  {shift.shift_status !== 'OPEN' && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        void reopenShift().then(() =>
                          showToast('Bar reopened — shift status set to OPEN')
                        );
                      }}
                      className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-emerald-500/10 transition-colors"
                    >
                      <div>
                        <span className="block text-xs font-bold text-emerald-200">
                          Reopen Bar Shift
                        </span>
                        <span className="block text-[10px] text-purple-300/70">
                          Reset status from {shift.shift_status.replace('_', ' ')} back to OPEN
                        </span>
                      </div>
                      <span className="text-[10px] font-extrabold text-emerald-300">OPEN</span>
                    </button>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      void handleSimulateIncoming();
                    }}
                    className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-amber-500/10 transition-colors"
                  >
                    <div>
                      <span className="block text-xs font-bold text-amber-200">
                        Simulate VIP Drink Order
                      </span>
                      <span className="block text-[10px] text-purple-300/70">
                        Send test ticket into active rail
                      </span>
                    </div>
                    <span className="text-[10px] font-extrabold text-amber-300">+ Order</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      void handleResetDemo();
                    }}
                    className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-rose-500/10 transition-colors"
                  >
                    <div>
                      <span className="block text-xs font-bold text-rose-200">Reset Demo</span>
                      <span className="block text-[10px] text-purple-300/70">
                        Clear active &amp; bumped bar queue
                      </span>
                    </div>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* =================================================================== */}
      {/* LEXUS LFA SLIDING HERO ORB STAGE (0 ACTIVE CENTER <-> ACTIVE RIGHT) */}
      {/* =================================================================== */}
      <section className="relative z-10 flex-1 min-h-0 px-5 pb-2 overflow-hidden">
        {/* LEFT STAGE: BORDERLESS ACTIVE TICKET RAIL (PURE BACKGROUND WHEN 0 ACTIVE) */}
        <div
          aria-hidden={activeTickets.length === 0}
          className={`absolute top-0 bottom-[280px] md:bottom-0 left-5 right-5 md:right-[39%] lg:right-[35%] flex flex-col min-h-0 overflow-hidden transition-all duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
            activeTickets.length > 0
              ? 'opacity-100 translate-x-0 pointer-events-auto'
              : 'opacity-0 -translate-x-8 pointer-events-none'
          }`}
        >
          {activeTickets.length > 0 && (
            <div className="flex-1 min-h-0 overflow-y-auto thin-scroll pt-4 px-1.5 pb-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 content-start">
                {activeTickets.map((ticket) => {
                  const isFocused = focusedTicket?.idempotency_key === ticket.idempotency_key;
                  const isPending = isPendingOrderStatus(ticket.status);
                  const elapsedSec = Math.max(
                    0,
                    Math.floor((nowMs - new Date(ticket.created_at).getTime()) / 1000)
                  );
                  const elapsedStyle =
                    elapsedSec >= 240
                      ? 'bg-rose-500/20 border-rose-400/45 text-rose-200 animate-pulse'
                      : elapsedSec >= 120
                        ? 'bg-amber-500/18 border-amber-400/40 text-amber-200'
                        : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200';
                  const boothInfo = resolveBoothDisplay(ticket.table_id);
                  const serverName = formatServerShortName(ticket.staff_name);

                  return (
                    <button
                      key={ticket.idempotency_key}
                      type="button"
                      onClick={() => handleTicketCardTap(ticket)}
                      className={`group relative text-left rounded-3xl p-4 transition-all duration-200 active:scale-[0.985] focus:outline-none ${
                        isFocused
                          ? isPending
                            ? 'bg-white/[0.095] ring-2 ring-fuchsia-400/85 shadow-[0_0_30px_rgba(217,70,239,0.28),0_0_24px_rgba(245,158,11,0.26)]'
                            : 'bg-white/[0.085] ring-2 ring-amber-400/80 shadow-[0_0_28px_rgba(245,158,11,0.20),0_0_24px_rgba(168,85,247,0.28)]'
                          : 'bg-white/[0.04] hover:bg-white/[0.065] ring-1 ring-white/[0.08]'
                      } ${isPending ? 'incoming-card-glow' : ''}`}
                    >
                      {/* Top Row: Booth ID + Zone & Color-Coded MM:SS Elapsed Badge */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-display font-extrabold text-xl tracking-tight text-white leading-none">
                              {boothInfo.code}
                            </span>
                            <span className="text-xs font-semibold text-purple-200/70 truncate">
                              • {boothInfo.zoneLabel}
                            </span>
                          </div>
                          <div className="mt-1.5 flex items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-purple-200/85">
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  isPending
                                    ? 'bg-fuchsia-400 animate-ping'
                                    : isFocused
                                      ? 'bg-amber-300'
                                      : 'bg-purple-400'
                                }`}
                              />
                              {serverName}
                            </span>
                            {isPending ? (
                              <span className="px-2 py-0.5 rounded-full bg-gradient-to-r from-fuchsia-500/35 to-amber-500/35 border border-amber-300/60 text-[9px] font-extrabold uppercase tracking-wider text-amber-100 animate-pulse">
                                NEW
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/45 text-[9px] font-extrabold uppercase tracking-wider text-amber-200">
                                POURING
                              </span>
                            )}
                          </div>
                        </div>

                        <span
                          className={`shrink-0 px-2.5 py-1 rounded-full border text-xs font-extrabold tabular-nums ${elapsedStyle}`}
                        >
                          {formatElapsed(elapsedSec)}
                        </span>
                      </div>

                      {/* High-Contrast Itemized Drinks List (Full Untruncated Names) */}
                      <ul className="mt-3.5 space-y-2">
                        {ticket.items.map((item, itemIdx) => (
                          <li
                            key={`${ticket.idempotency_key}-${item.sku_id}-${itemIdx}`}
                            className="flex items-baseline gap-2.5 text-lg font-semibold leading-snug text-white"
                          >
                            <span className="shrink-0 font-display font-extrabold text-amber-300 tabular-nums">
                              {item.qty}×
                            </span>
                            <span className="break-words">{item.name}</span>
                          </li>
                        ))}
                      </ul>

                      {/* Notes + Clean Active-Target Status Footer */}
                      {(ticket.notes || !isFocused) && (
                        <div className="mt-3.5 pt-2.5 border-t border-white/[0.06] flex items-center justify-between gap-2">
                          {ticket.notes ? (
                            <span className="text-[11px] font-semibold text-amber-200/90 break-words">
                              ★ {ticket.notes}
                            </span>
                          ) : (
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-purple-300/55">
                              Tap card to select
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* LEFT PANEL (IDLE HISTORY MODE): COMPLETED TICKETS SCROLL + NIGHTLY RECONCILIATION FOOTER */}
        <aside
          aria-hidden={!showHistoryPanel}
          aria-label="Completed tickets and nightly bar reconciliation"
          className={`absolute top-1 bottom-1 left-5 right-5 md:right-auto md:w-[54%] max-w-xl z-20 flex flex-col rounded-3xl bg-[#10091E]/88 backdrop-blur-xl border border-purple-400/25 shadow-[0_24px_70px_rgba(0,0,0,0.78),0_0_32px_rgba(168,85,247,0.14)] overflow-hidden transition-all duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
            showHistoryPanel
              ? 'opacity-100 translate-x-0 pointer-events-auto'
              : 'opacity-0 -translate-x-10 pointer-events-none'
          }`}
        >
          {/* Drawer Header */}
          <div className="shrink-0 px-5 py-3.5 border-b border-white/[0.07] bg-white/[0.02] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <h2 className="font-display font-extrabold text-base text-white tracking-tight truncate">
                Completed Tickets
              </h2>
              <span className="shrink-0 px-2.5 py-0.5 rounded-full bg-purple-500/25 border border-purple-400/35 text-[10px] font-extrabold uppercase tracking-wider text-purple-100 tabular-nums">
                {recentlyBumpedTickets.length} Tonight
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsHistoryOpen(false)}
              aria-label="Close completed tickets panel"
              className="shrink-0 px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-[11px] font-bold text-purple-200 hover:text-white transition-colors cursor-pointer"
            >
              Close
            </button>
          </div>

          {/* Scrollable Reverse-Chronological Completed Ticket List */}
          <div className="flex-1 min-h-0 overflow-y-auto thin-scroll px-4 py-3.5 space-y-2.5">
            {recentlyBumpedTickets.length === 0 ? (
              <div className="h-full min-h-[180px] flex flex-col items-center justify-center text-center px-6 py-8">
                <div className="w-11 h-11 rounded-full bg-white/[0.04] border border-purple-400/20 flex items-center justify-center text-purple-300/60 mb-3">
                  <svg
                    className="w-5 h-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                <p className="font-display font-bold text-sm text-purple-100/85">
                  No completed tickets yet tonight
                </p>
                <p className="text-xs text-purple-300/55 mt-1">
                  Bumped VIP bar tickets will appear here in reverse-chronological order.
                </p>
              </div>
            ) : (
              recentlyBumpedTickets.map((ticket) => {
                const boothInfo = resolveBoothDisplay(ticket.table_id);
                const isOwnersBooth = boothInfo.code.toUpperCase() === "OWNER'S TABLE";
                const serverShort = formatServerShortName(ticket.staff_name);
                const bumpedClock = formatBumpedClockTime(
                  ticket.ready_at || ticket.updated_at || ticket.created_at
                );
                const ticketTotalPhp = getTicketGrossPhp(ticket);
                const ticketCompPhp = getTicketCompPhp(ticket);

                return (
                  <article
                    key={ticket.idempotency_key}
                    className={`rounded-2xl p-3.5 border transition-colors ${
                      isOwnersBooth
                        ? 'bg-[#171109]/90 border-[#E5B869]/35'
                        : 'bg-white/[0.04] border-white/[0.08]'
                    }`}
                  >
                    {/* Top Row: Booth Name + Server + Bumped Timestamp */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`font-display font-extrabold text-sm tracking-tight truncate ${
                            isOwnersBooth ? 'text-[#F7DC9E]' : 'text-white'
                          }`}
                        >
                          {boothInfo.code}
                        </span>
                        <span className="text-[11px] font-semibold text-purple-200/75 truncate">
                          • {serverShort}
                        </span>
                      </div>
                      <span className="shrink-0 text-[11px] font-bold text-purple-200/70 tabular-nums">
                        {bumpedClock}
                      </span>
                    </div>

                    {/* Itemized Order Lines */}
                    <ul className="mt-2 space-y-1">
                      {ticket.items.map((item, idx) => (
                        <li
                          key={`${ticket.idempotency_key}-hist-${item.sku_id}-${idx}`}
                          className="flex items-baseline justify-between gap-2 text-xs text-purple-100/90"
                        >
                          <span className="truncate">
                            <span className="font-extrabold text-amber-300 mr-1.5 tabular-nums">
                              {item.qty}x
                            </span>
                            <span className="font-medium text-white/95">{item.name}</span>
                          </span>
                          <span className="shrink-0 text-[11px] font-semibold text-purple-300/65 tabular-nums">
                            {formatPhpCurrency(item.qty * item.unit_price_php)}
                          </span>
                        </li>
                      ))}
                    </ul>

                    {/* Footer Row: Ticket Total + Recall / Reprint Button */}
                    <div className="mt-2.5 pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-display font-extrabold text-sm text-white tabular-nums">
                          {formatPhpCurrency(ticketTotalPhp)}
                        </span>
                        {ticketCompPhp > 0 && (
                          <span className="px-1.5 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/35 text-[9.5px] font-bold text-amber-200 tabular-nums">
                            Comp {formatPhpCurrency(ticketCompPhp)}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleRecallTicket(ticket)}
                        className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 active:scale-95 border border-amber-400/35 text-[11px] font-extrabold text-amber-200 transition-all cursor-pointer"
                      >
                        Recall / Reprint
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </div>

          {/* Pinned Nightly Bar Reconciliation Footer */}
          <div className="shrink-0 border-t border-purple-400/20 bg-[#0B0617]/95 px-4 py-3.5">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#E5B869]">
                Reconcile Bar for the Night
              </span>
              <span className="text-[10px] font-semibold text-purple-300/65">
                Live Shift Ledger
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="rounded-xl bg-white/[0.04] border border-white/[0.07] px-2.5 py-2">
                <span className="block text-[9px] font-bold uppercase tracking-wider text-purple-300/65">
                  Completed
                </span>
                <span className="mt-0.5 block font-display font-extrabold text-sm text-white tabular-nums">
                  {reconcileTotals.totalTickets}
                </span>
              </div>
              <div className="rounded-xl bg-white/[0.04] border border-white/[0.07] px-2.5 py-2">
                <span className="block text-[9px] font-bold uppercase tracking-wider text-purple-300/65">
                  Poured
                </span>
                <span className="mt-0.5 block font-display font-extrabold text-sm text-white tabular-nums">
                  {reconcileTotals.totalItemsPoured}
                  <span className="text-[10px] font-semibold text-purple-300/70 ml-1">
                    ({reconcileTotals.totalBottlesPoured}b)
                  </span>
                </span>
              </div>
              <div className="rounded-xl bg-white/[0.04] border border-white/[0.07] px-2.5 py-2">
                <span className="block text-[9px] font-bold uppercase tracking-wider text-purple-300/65">
                  Comped
                </span>
                <span className="mt-0.5 block font-display font-extrabold text-sm text-amber-200 tabular-nums">
                  {formatPhpCurrency(reconcileTotals.compedValuePhp)}
                </span>
              </div>
              <div className="rounded-xl bg-[#1A1309]/90 border border-[#E5B869]/35 px-2.5 py-2">
                <span className="block text-[9px] font-bold uppercase tracking-wider text-[#F5D28E]/80">
                  Bar Volume
                </span>
                <span className="mt-0.5 block font-display font-extrabold text-sm text-[#F7DC9E] tabular-nums">
                  {formatPhpCurrency(reconcileTotals.totalBarVolumePhp)}
                </span>
              </div>
            </div>

            {(() => {
              const hasActiveBlockingTickets = activeTickets.length > 0;
              const isReconcileBlockedByActive = hasActiveBlockingTickets;
              const isReconcileBlockedByLastCall =
                !hasActiveBlockingTickets && isShiftLastCall;
              const isReconcileDisabled =
                isReconcileBlockedByActive || isReconcileBlockedByLastCall;

              return (
                <div className="mt-3 space-y-2">
                  {isShiftLastCall && (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-400/40">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-200 tabular-nums">
                        Last Call • {lastCallCountdownLabel}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCloseBarNow()}
                        className="px-2.5 py-1 rounded-lg bg-amber-400/25 hover:bg-amber-400/35 border border-amber-300/50 text-[10px] font-extrabold uppercase tracking-wider text-amber-100 transition-colors cursor-pointer"
                      >
                        Close Bar Now
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={isReconcileDisabled}
                    onClick={() => {
                      setLockedEodSummary(null);
                      setReconcileModalOpen(true);
                    }}
                    className={`w-full py-3 rounded-2xl font-display font-extrabold text-xs uppercase tracking-[0.16em] transition-all ${
                      isReconcileDisabled
                        ? 'bg-white/[0.06] border border-white/[0.12] text-purple-200/60 cursor-not-allowed'
                        : 'bg-gradient-to-r from-[#C8963E] via-[#E5B869] to-[#B8842E] text-[#140D04] shadow-[0_0_24px_rgba(229,184,105,0.32)] hover:brightness-110 active:scale-[0.985] cursor-pointer'
                    }`}
                  >
                    {isReconcileBlockedByActive
                      ? `${activeTickets.length} active ticket${activeTickets.length === 1 ? '' : 's'} must be bumped first`
                      : isReconcileBlockedByLastCall
                        ? `Last Call Active (${lastCallCountdownLabel}) — Close Bar First`
                        : isShiftReconciled
                          ? 'Bar Reconciled ✓ • Re-Lock Ledger'
                          : 'Reconcile & Close Night'}
                  </button>
                </div>
              );
            })()}
          </div>
        </aside>

        {/* SLIDING HERO ORB LAYER: DEAD-CENTER WHEN IDLE, GLIDES RIGHT WHEN ACTIVE OR HISTORY OPEN */}
        <div
          className={`pointer-events-none absolute inset-0 flex items-center justify-center transition-opacity duration-300 ${
            showHistoryPanel ? 'opacity-0 md:opacity-100' : 'opacity-100'
          }`}
        >
          <div
            className={`w-full flex flex-col items-center justify-center transition-transform duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${
              isDispatchActive
                ? 'translate-y-[30%] md:translate-y-0 md:translate-x-[30.5%] lg:translate-x-[32.5%]'
                : showHistoryPanel
                  ? 'md:translate-x-[30.5%] lg:translate-x-[32.5%] md:scale-[0.84]'
                  : 'translate-x-0 translate-y-0 scale-100'
            }`}
          >
            <div className="pointer-events-auto relative flex items-center justify-center">
            {/* Ambient / Status Halo Rings Behind the w-64 Hero Orb */}
            {isShowingOrbFlash ? (
              <>
                <span
                  key={`orb-sonar-1-${orbFlash.key}`}
                  aria-hidden="true"
                  className={`pointer-events-none absolute w-64 h-64 rounded-full border-2 emerald-sonar-ring ${
                    orbFlash.kind === 'accepted'
                      ? 'border-violet-300/85 shadow-[0_0_46px_rgba(167,139,250,0.52)]'
                      : 'border-emerald-400/80 shadow-[0_0_46px_rgba(52,211,153,0.48)]'
                  }`}
                />
                <span
                  key={`orb-sonar-2-${orbFlash.key}`}
                  aria-hidden="true"
                  className={`pointer-events-none absolute w-64 h-64 rounded-full border emerald-sonar-ring ${
                    orbFlash.kind === 'accepted'
                      ? 'border-emerald-300/70'
                      : 'border-emerald-300/65'
                  }`}
                  style={{ animationDelay: '0.42s' }}
                />
              </>
            ) : isFocusedPending ? (
              <>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute w-64 h-64 rounded-full border-2 border-amber-300/85 shadow-[0_0_48px_rgba(245,158,11,0.5)] incoming-orb-sonar"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute w-64 h-64 rounded-full border-2 border-fuchsia-400/75 shadow-[0_0_42px_rgba(217,70,239,0.45)] incoming-orb-sonar"
                  style={{ animationDelay: '0.6s' }}
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute w-[294px] h-[294px] rounded-full bg-[radial-gradient(circle,rgba(245,158,11,0.22)_0%,rgba(168,85,247,0.16)_52%,transparent_74%)] blur-md amber-halo-breathe"
                />
              </>
            ) : isFocusedPreparing ? (
              <>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute w-[274px] h-[274px] rounded-full border border-amber-300/45 shadow-[0_0_54px_rgba(251,191,36,0.34)] amber-halo-breathe"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute w-[296px] h-[296px] rounded-full bg-[radial-gradient(circle,rgba(251,191,36,0.18)_0%,rgba(168,85,247,0.08)_55%,transparent_74%)] blur-md amber-halo-breathe"
                />
              </>
            ) : isShiftLastCall ? (
              <>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute w-[274px] h-[274px] rounded-full border-2 border-amber-400/70 shadow-[0_0_54px_rgba(245,158,11,0.42)] amber-halo-breathe"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute w-[298px] h-[298px] rounded-full bg-[radial-gradient(circle,rgba(245,158,11,0.2)_0%,rgba(168,85,247,0.08)_56%,transparent_75%)] blur-md amber-halo-breathe"
                />
              </>
            ) : isShiftBarClosed ? (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute w-[274px] h-[274px] rounded-full border border-rose-400/55 shadow-[0_0_46px_rgba(244,63,94,0.28)]"
              />
            ) : isShiftReconciled ? (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute w-[274px] h-[274px] rounded-full border border-emerald-400/50 shadow-[0_0_46px_rgba(52,211,153,0.28)]"
              />
            ) : (
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute w-[272px] h-[272px] rounded-full border transition-all duration-300 ${
                  showHistoryPanel
                    ? 'border-purple-300/45 shadow-[0_0_52px_rgba(168,85,247,0.34)]'
                    : isClosingWindowUnlocked
                      ? 'border-amber-300/45 shadow-[0_0_48px_rgba(245,158,11,0.22)]'
                      : 'border-purple-400/25 shadow-[0_0_42px_rgba(168,85,247,0.18)]'
                }`}
              />
            )}

            {/* Glowing Amber/Gold Press-and-Hold Last Call SVG Progress Ring */}
            {isHoldingLastCall && (
              <svg
                className="pointer-events-none absolute w-[288px] h-[288px] -rotate-90 z-30 overflow-visible"
                viewBox="0 0 288 288"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="bar-last-call-hold-ring" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#FDE68A" />
                    <stop offset="50%" stopColor="#F59E0B" />
                    <stop offset="100%" stopColor="#D97706" />
                  </linearGradient>
                </defs>
                <circle
                  cx="144"
                  cy="144"
                  r={LAST_CALL_RING_RADIUS}
                  fill="none"
                  stroke="rgba(251, 191, 36, 0.22)"
                  strokeWidth="5"
                />
                <circle
                  cx="144"
                  cy="144"
                  r={LAST_CALL_RING_RADIUS}
                  fill="none"
                  stroke="url(#bar-last-call-hold-ring)"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={LAST_CALL_RING_CIRCUMFERENCE}
                  strokeDashoffset={LAST_CALL_RING_CIRCUMFERENCE * (1 - lastCallHoldProgress)}
                  style={{
                    filter: 'drop-shadow(0 0 12px rgba(251, 191, 36, 0.85))',
                  }}
                />
              </svg>
            )}

            {/* Vertical Fanned Stack of Queued Order Orbs Behind & Above Front Active Orb */}
            {!isShowingOrbFlash &&
              focusedTicket &&
              orderedActiveTickets.length > 1 &&
              [
                focusedTicket,
                ...orderedActiveTickets.filter(
                  (t) => t.idempotency_key !== focusedTicket.idempotency_key
                ),
              ]
                .slice(1, 4)
                .reverse()
                .map((queuedTicket, revIdx, arr) => {
                  const depth = arr.length - revIdx;
                  const queuedTableName =
                    INTERPOL_VIP_TABLES.find((t) => t.code === queuedTicket.table_id)
                      ?.name || queuedTicket.table_id;
                  const isPendingQueued = isPendingOrderStatus(queuedTicket.status);
                  const stepOffsetY = depth === 1 ? -64 : depth === 2 ? -122 : -174;
                  const stepScale = 1 - depth * 0.06;
                  const stepOpacity = depth === 1 ? 0.85 : depth === 2 ? 0.65 : 0.45;
                  const ringStyle =
                    depth === 1
                      ? 'border-cyan-300/60 bg-gradient-to-b from-cyan-950/80 via-[#121c38] to-[#0a0f22] shadow-[0_0_36px_rgba(34,211,238,0.32)]'
                      : depth === 2
                        ? 'border-indigo-300/55 bg-gradient-to-b from-indigo-950/80 via-[#1a113b] to-[#0e0824] shadow-[0_0_32px_rgba(129,140,248,0.3)]'
                        : 'border-amber-300/50 bg-gradient-to-b from-amber-950/75 via-[#281336] to-[#12081e] shadow-[0_0_28px_rgba(251,191,36,0.28)]';
                  return (
                    <div
                      key={queuedTicket.idempotency_key}
                      aria-hidden="true"
                      style={{
                        zIndex: 9 - depth,
                        opacity: stepOpacity,
                        transform: `translate3d(0, ${stepOffsetY}px, 0) scale(${stepScale})`,
                      }}
                      className={`pointer-events-none absolute w-64 h-64 rounded-full border flex flex-col items-center justify-start pt-4 px-6 text-center transition-all duration-300 ease-out ${ringStyle}`}
                    >
                      <span className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-white/95 truncate max-w-[170px] drop-shadow-sm">
                        {queuedTableName}
                      </span>
                      <span className="text-[8.5px] font-bold uppercase tracking-[0.2em] text-cyan-200/80 mt-0.5">
                        {isPendingQueued ? 'WAITING' : 'POURING'}
                      </span>
                    </div>
                  );
                })}

            {/* Signature Circular Hero Orb (w-64 h-64) */}
            <button
              type="button"
              onPointerDown={handleOrbPointerDown}
              onPointerUp={handleOrbPointerUpOrCancel}
              onPointerCancel={handleOrbPointerUpOrCancel}
              onContextMenu={(e) => e.preventDefault()}
              onClick={() => {
                if (suppressNextOrbClickRef.current) {
                  suppressNextOrbClickRef.current = false;
                  return;
                }
                if (isShowingOrbFlash) {
                  setOrbFlash(null);
                  return;
                }
                if (focusedTicket) {
                  handleOrbPrimaryAction(focusedTicket);
                  return;
                }
                setIsHistoryOpen((prev) => !prev);
              }}
              style={{ touchAction: 'none', userSelect: 'none' }}
              aria-expanded={!focusedTicket && !isShowingOrbFlash ? showHistoryPanel : undefined}
              aria-label={
                isShowingOrbFlash
                  ? orbFlash.kind === 'accepted'
                    ? `Order received for Booth ${orbFlash.tableId}`
                    : `Ready for ${orbFlash.serverName}`
                  : isFocusedPending && focusedTicket
                    ? `Accept incoming order for Booth ${focusedTicket.table_id} from ${focusedServerShort}`
                    : focusedTicket
                      ? `Mark Booth ${focusedTicket.table_id} ready for ${focusedServerShort}`
                      : showHistoryPanel
                        ? 'Close completed ticket history and return orb to center'
                        : isShiftLastCall
                          ? `Last Call active, ${lastCallCountdownLabel} remaining. Tap for completed tickets.`
                          : isShiftBarClosed
                            ? 'Bar closed for the night. Tap to open reconciliation.'
                            : 'Bar caught up — tap for completed tickets or hold 2 seconds for Last Call'
              }
              className={`relative z-10 w-64 h-64 rounded-full overflow-hidden flex flex-col items-center justify-center px-6 text-center transition-all duration-300 active:scale-95 cursor-pointer ${
                isHoldingLastCall
                  ? 'scale-[0.96] bg-[radial-gradient(circle_at_50%_28%,rgba(245,158,11,0.42),rgba(28,16,8,0.96))] border-2 border-amber-300/85 shadow-[inset_0_2px_20px_rgba(255,255,255,0.22),0_0_56px_rgba(245,158,11,0.48)]'
                  : isShowingOrbFlash
                    ? orbFlash.kind === 'accepted'
                      ? 'bg-gradient-to-br from-violet-500 via-purple-600 to-emerald-600 border-2 border-emerald-300/80 shadow-[inset_0_2px_20px_rgba(255,255,255,0.35),0_0_52px_rgba(139,92,246,0.48)]'
                      : 'bg-gradient-to-b from-emerald-500/85 via-emerald-600/85 to-emerald-800/90 border border-emerald-300/75 shadow-[inset_0_2px_20px_rgba(255,255,255,0.35),0_0_52px_rgba(52,211,153,0.45)]'
                    : isFocusedPending
                      ? 'bg-gradient-to-br from-violet-600 via-fuchsia-600 to-amber-500 border-2 border-amber-300/85 shadow-[inset_0_2px_22px_rgba(255,255,255,0.34),0_0_58px_rgba(245,158,11,0.46),0_0_40px_rgba(168,85,247,0.52)] hover:brightness-110'
                      : isFocusedPreparing
                        ? 'bg-gradient-to-b from-[#2a1454] via-[#1c0d3b] to-[#110726] border border-amber-300/60 shadow-[inset_0_2px_20px_rgba(255,255,255,0.18),0_0_48px_rgba(251,191,36,0.34)] hover:brightness-110'
                        : isShiftLastCall
                          ? 'bg-[radial-gradient(circle_at_50%_26%,rgba(245,158,11,0.38),rgba(24,14,10,0.96))] border-2 border-amber-300/75 shadow-[inset_0_2px_18px_rgba(254,243,199,0.2),0_0_54px_rgba(245,158,11,0.4)] hover:brightness-110'
                          : isShiftBarClosed
                            ? 'bg-[radial-gradient(circle_at_50%_28%,rgba(244,63,94,0.24),rgba(17,10,30,0.95))] border-2 border-rose-400/55 shadow-[inset_0_2px_16px_rgba(255,255,255,0.1),0_0_46px_rgba(244,63,94,0.26)] hover:brightness-110'
                            : isShiftReconciled
                              ? 'bg-[radial-gradient(circle_at_50%_28%,rgba(16,185,129,0.26),rgba(10,18,24,0.95))] border-2 border-emerald-400/55 shadow-[inset_0_2px_16px_rgba(255,255,255,0.1),0_0_46px_rgba(16,185,129,0.28)] hover:brightness-110'
                              : showHistoryPanel
                                ? 'bg-[radial-gradient(circle_at_50%_28%,rgba(147,51,234,0.38),rgba(17,10,34,0.96))] border-2 border-purple-300/55 shadow-[inset_0_2px_18px_rgba(255,255,255,0.14),0_0_52px_rgba(168,85,247,0.34)] hover:brightness-110'
                                : 'bg-[radial-gradient(circle_at_50%_28%,rgba(126,34,206,0.28),rgba(17,10,34,0.94))] border border-purple-400/30 shadow-[inset_0_2px_16px_rgba(255,255,255,0.08),0_0_44px_rgba(168,85,247,0.2)] hover:border-purple-300/55 hover:shadow-[inset_0_2px_18px_rgba(255,255,255,0.14),0_0_54px_rgba(168,85,247,0.36)]'
              }`}
            >
              {/* Step 2 Only: Champagne-Amber Rising Concave Liquid & Sparkling Bubbles Layer (z-0) */}
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 rounded-full overflow-hidden z-0 bg-transparent transition-opacity duration-500 ${
                  isLiquidActive ? 'opacity-100' : 'opacity-0'
                }`}
              >
                <span
                  className={`absolute inset-0 bg-transparent ${
                    isLiquidActive ? 'liquid-pour-loop' : 'translate-y-full'
                  }`}
                >
                  {/* Secondary Counter-Sloshing Champagne Back-Wave */}
                  <svg
                    className="liquid-slosh-secondary absolute left-0 -top-[22px] w-[200%] h-[240px] max-w-none bg-transparent"
                    viewBox="0 0 400 200"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <defs>
                      <linearGradient id="bar-champagne-back" x1="0%" y1="100%" x2="0%" y2="0%">
                        <stop offset="0%" stopColor="rgba(245, 158, 11, 0.38)" />
                        <stop offset="58%" stopColor="rgba(251, 191, 36, 0.25)" />
                        <stop offset="100%" stopColor="rgba(252, 211, 77, 0.16)" />
                      </linearGradient>
                    </defs>
                    <path
                      d="M0,26 Q100,40 200,26 Q300,40 400,26 L400,200 L0,200 Z"
                      fill="url(#bar-champagne-back)"
                    />
                  </svg>

                  {/* Primary Concave Meniscus Wave + Strictly Clipped Rising Bubbles */}
                  <svg
                    className="liquid-slosh-primary absolute left-0 -top-[20px] w-[200%] h-[240px] max-w-none bg-transparent"
                    viewBox="0 0 400 200"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <defs>
                      <linearGradient id="bar-champagne-front" x1="0%" y1="100%" x2="0%" y2="0%">
                        <stop offset="0%" stopColor="rgba(245, 158, 11, 0.54)" />
                        <stop offset="52%" stopColor="rgba(251, 191, 36, 0.36)" />
                        <stop offset="100%" stopColor="rgba(252, 211, 77, 0.22)" />
                      </linearGradient>
                      <clipPath id="bar-champagne-meniscus-clip">
                        <path d="M0,22 Q100,38 200,22 Q300,38 400,22 L400,200 L0,200 Z" />
                      </clipPath>
                    </defs>

                    <path
                      d="M0,22 Q100,38 200,22 Q300,38 400,22 L400,200 L0,200 Z"
                      fill="url(#bar-champagne-front)"
                    />

                    <path
                      d="M0,22 Q100,38 200,22 Q300,38 400,22"
                      fill="none"
                      stroke="rgba(254, 243, 199, 0.45)"
                      strokeWidth="1.6"
                    />

                    {isLiquidActive && (
                      <g clipPath="url(#bar-champagne-meniscus-clip)">
                        {MENISCUS_FIZZ_CLUSTERS.map((fizz, idx) => (
                          <circle
                            key={`bar-fizz-${idx}`}
                            cx={fizz.x}
                            cy={fizz.y}
                            r={fizz.r}
                            fill="rgba(254, 243, 199, 0.75)"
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
                            key={`bar-bubble-${idx}`}
                            cx={b.x}
                            cy={b.startY}
                            r={b.r}
                            fill="rgba(253, 230, 138, 0.7)"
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

              {/* Crisp White Foreground Content (z-10) */}
              {isShowingOrbFlash ? (
                <div className="relative z-10 flex flex-col items-center justify-center gap-1.5">
                  <svg
                    className="w-10 h-10 text-white drop-shadow-sm"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.6"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                  <span className="font-display font-extrabold text-xl tracking-wide text-white uppercase drop-shadow-sm">
                    {orbFlash.kind === 'accepted'
                      ? 'ORDER RECEIVED ✓'
                      : `READY FOR ${orbFlash.serverName.toUpperCase()} ✓`}
                  </span>
                  <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/90 drop-shadow-sm">
                    {orbFlash.kind === 'accepted'
                      ? `BOOTH ${orbFlash.tableId} • NOW POURING`
                      : `BOOTH ${orbFlash.tableId} • DISPATCHED`}
                  </span>
                </div>
              ) : isFocusedPending && focusedTicket ? (
                <div
                  key={`orb-front-${focusedTicket.idempotency_key}`}
                  className="relative z-10 flex flex-col items-center justify-center gap-1.5 gm-kpi-fade"
                >
                  <span className="font-display font-extrabold text-[23px] leading-tight tracking-[0.12em] uppercase text-white drop-shadow-sm max-w-[205px] line-clamp-2">
                    {focusedTableName}
                  </span>
                  <span className="text-xs font-extrabold uppercase tracking-[0.24em] text-amber-200/95 drop-shadow-sm">
                    ACCEPT
                  </span>
                  {waitingQueueCount > 0 && (
                    <span className="mt-1 px-2.5 py-0.5 rounded-full bg-white/[0.12] border border-white/20 text-[9.5px] font-extrabold uppercase tracking-[0.18em] text-white/90 tabular-nums">
                      +{waitingQueueCount} WAITING
                    </span>
                  )}
                </div>
              ) : focusedTicket ? (
                <div
                  key={`orb-front-${focusedTicket.idempotency_key}`}
                  className="relative z-10 flex flex-col items-center justify-center gap-1.5 gm-kpi-fade"
                >
                  <span className="font-display font-extrabold text-[23px] leading-tight tracking-[0.12em] uppercase text-white drop-shadow-sm max-w-[205px] line-clamp-2">
                    {focusedTableName}
                  </span>
                  <span className="text-xs font-extrabold uppercase tracking-[0.24em] text-amber-200/95 drop-shadow-sm">
                    READY
                  </span>
                  {waitingQueueCount > 0 && (
                    <span className="mt-1 px-2.5 py-0.5 rounded-full bg-white/[0.12] border border-white/20 text-[9.5px] font-extrabold uppercase tracking-[0.18em] text-white/90 tabular-nums">
                      +{waitingQueueCount} WAITING
                    </span>
                  )}
                </div>
              ) : isHoldingLastCall ? (
                <div className="relative z-10 flex flex-col items-center justify-center gap-1.5">
                  <span className="text-[10px] font-extrabold uppercase tracking-[0.22em] text-amber-200">
                    HOLD TO ACTIVATE
                  </span>
                  <span className="font-display font-extrabold text-xl tracking-[0.14em] text-white uppercase">
                    LAST CALL
                  </span>
                  <span className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-amber-100/80">
                    Release to cancel
                  </span>
                </div>
              ) : isShiftLastCall ? (
                <div className="relative z-10 flex flex-col items-center justify-center gap-1.5">
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/60 text-[10px] font-extrabold uppercase tracking-[0.2em] text-amber-200">
                    LAST CALL
                  </span>
                  <span className="font-display font-extrabold text-4xl tracking-tight text-white tabular-nums drop-shadow-sm">
                    {lastCallCountdownLabel}
                  </span>
                  <span className="text-[10.5px] font-bold uppercase tracking-[0.18em] text-amber-100/80 tabular-nums">
                    {showHistoryPanel
                      ? `${recentlyBumpedTickets.length} COMPLETED • TAP TO CLOSE`
                      : '0 ACTIVE • TAP FOR HISTORY'}
                  </span>
                </div>
              ) : isShiftBarClosed ? (
                <div className="relative z-10 flex flex-col items-center justify-center gap-1.5">
                  <span className="px-2.5 py-0.5 rounded-full bg-rose-500/20 border border-rose-300/50 text-[10px] font-extrabold uppercase tracking-[0.2em] text-rose-200">
                    CUTOFF ACTIVE
                  </span>
                  <span className="font-display font-extrabold text-xl tracking-[0.14em] text-white uppercase">
                    BAR CLOSED
                  </span>
                  <span className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-purple-200/75">
                    {showHistoryPanel ? 'TAP TO CLOSE PANEL' : 'TAP TO RECONCILE NIGHT'}
                  </span>
                </div>
              ) : isShiftReconciled ? (
                <div className="relative z-10 flex flex-col items-center justify-center gap-1.5">
                  <svg
                    className="w-8 h-8 text-emerald-300"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                  <span className="font-display font-extrabold text-lg tracking-[0.14em] text-white uppercase">
                    BAR RECONCILED
                  </span>
                  <span className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-emerald-200/80">
                    LEDGER LOCKED • GM READY
                  </span>
                </div>
              ) : (
                <div className="relative z-10 flex flex-col items-center justify-center gap-2">
                  <span className="font-display font-extrabold text-[30px] leading-none tracking-[0.2em] text-white uppercase">
                    IDLE
                  </span>
                  <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-purple-200/70 tabular-nums">
                    {showHistoryPanel
                      ? `${recentlyBumpedTickets.length} COMPLETED`
                      : '0 ACTIVE TICKETS'}
                  </span>
                  {showHistoryPanel && (
                    <span className="mt-1 px-2.5 py-0.5 rounded-full bg-white/[0.08] border border-purple-300/30 text-[9.5px] font-extrabold uppercase tracking-[0.18em] text-purple-100">
                      Tap to Close
                    </span>
                  )}
                </div>
              )}
            </button>
          </div>

            {/* Minimal Centered Helper Caption + Quick Close Bar Now Control */}
            <div className="mt-5 flex flex-col items-center gap-2 text-center">
              {isFocusedPending || isFocusedPreparing ? (
                <p className="text-[11px] font-semibold tracking-wide text-purple-200/70 flex items-center justify-center gap-1.5">
                  <span>Tap or press</span>
                  <kbd className="px-1.5 py-0.5 rounded-md border border-purple-300/35 bg-white/[0.06] font-mono text-[10px] font-bold tracking-wider text-purple-100 shadow-[inset_0_-1px_0_rgba(255,255,255,0.12)]">
                    SPACE
                  </kbd>
                </p>
              ) : (
                <p className="text-[11px] font-semibold tracking-wide text-purple-200/70">
                  {showHistoryPanel
                    ? 'Tap orb to close history & return to center'
                    : isShiftLastCall
                      ? `LAST CALL • ${lastCallCountdownLabel} remaining • Tap orb for completed tickets`
                      : isShiftBarClosed
                        ? 'Bar closed — tap orb to review & reconcile night'
                        : isShiftReconciled
                          ? 'Bar ledger locked — GM ready to export Master EOD CSV'
                          : isClosingWindowUnlocked
                            ? 'Tap orb for completed tickets • Hold Orb 2s for Last Call'
                            : 'Tap orb for completed tickets'}
                </p>
              )}

              {isShiftLastCall && !isDispatchActive && (
                <button
                  type="button"
                  onClick={() => void handleCloseBarNow()}
                  className="pointer-events-auto px-3.5 py-1.5 rounded-full bg-amber-500/18 hover:bg-amber-500/30 active:scale-95 border border-amber-300/50 text-[11px] font-extrabold uppercase tracking-wider text-amber-100 transition-all cursor-pointer"
                >
                  Close Bar Now
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* =================================================================== */}
      {/* BOTTOM FULL-WIDTH INVENTORY SLIDE-UP DRAWER HANDLE                  */}
      {/* =================================================================== */}
      <footer className="relative z-20 shrink-0 px-0 pt-1">
        <div
          role="button"
          tabIndex={0}
          aria-label="Open Inventory drawer"
          onClick={() => setStock86DrawerOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setStock86DrawerOpen(true);
            }
          }}
          onPointerDown={(e) => {
            stock86DragStartYRef.current = e.clientY;
          }}
          onPointerMove={(e) => {
            if (
              stock86DragStartYRef.current !== null &&
              stock86DragStartYRef.current - e.clientY > 24
            ) {
              stock86DragStartYRef.current = null;
              setStock86DrawerOpen(true);
            }
          }}
          onPointerUp={() => {
            stock86DragStartYRef.current = null;
          }}
          onPointerCancel={() => {
            stock86DragStartYRef.current = null;
          }}
          className="relative w-full rounded-t-[26px] border-t border-x border-purple-400/20 bg-[#10091E]/92 hover:bg-[#140B26]/95 backdrop-blur-2xl shadow-[0_-14px_44px_rgba(0,0,0,0.65)] px-5 pt-2.5 pb-[max(0.9rem,env(safe-area-inset-bottom))] flex items-center justify-center cursor-pointer transition-colors select-none"
        >
          {/* Centered Subtle Grab Bar + INVENTORY Label */}
          <div className="flex flex-col items-center justify-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-1 w-11 rounded-sm bg-purple-300/35"
            />
            <div className="flex items-center gap-2">
              <span className="font-display font-extrabold text-[11px] uppercase tracking-[0.26em] text-purple-100/90">
                INVENTORY
              </span>
              {eightySixedCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-rose-500/25 border border-rose-400/55 text-[10px] font-extrabold text-rose-100 tabular-nums leading-none">
                  {eightySixedCount} 86&apos;d
                </span>
              )}
            </div>
          </div>

          {/* Revealed Only When Orb Is Tapped (History / Expanded State) */}
          {showHistoryPanel && (
            <div
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute right-5 top-1/2 -translate-y-1/2 flex items-center gap-2"
            >
              <button
                type="button"
                onClick={() => setFloorDrawerOpen(true)}
                className="shrink-0 min-h-[34px] px-3 rounded-lg bg-purple-500/18 hover:bg-purple-500/30 active:scale-95 border border-purple-400/35 text-[11px] font-extrabold tracking-wide text-purple-100 hover:text-white transition-all whitespace-nowrap inline-flex items-center gap-2"
              >
                <span>Floor &amp; Entry</span>
                <span className="px-1.5 py-0.5 rounded bg-amber-400/25 border border-amber-300/45 text-[10px] font-extrabold text-amber-200 tabular-nums leading-none">
                  {activeTableCount}
                </span>
              </button>

              <button
                type="button"
                onClick={() => void handleArchiveNight()}
                className="shrink-0 min-h-[34px] px-3 rounded-lg bg-white/[0.06] hover:bg-purple-500/20 active:scale-95 border border-white/[0.12] text-[11px] font-bold tracking-wide text-purple-200/90 hover:text-white transition-all whitespace-nowrap"
              >
                Archive Night
              </button>
            </div>
          )}
        </div>
      </footer>

      {/* Pull-Up Bar 86 / Stock Menu Drawer */}
      <BarStock86Drawer
        open={stock86DrawerOpen}
        items={liveMenuCatalog}
        onToggleItem={(slug, name) => void handleToggleQuick86(slug, name)}
        onClose={() => setStock86DrawerOpen(false)}
      />

      {/* Slide-Up Floor Map & Entry Backup Drawer */}
      <BarFloorEntryDrawer
        open={floorDrawerOpen}
        tickets={tickets}
        onClose={() => setFloorDrawerOpen(false)}
        onToast={showToast}
      />

      {/* Slide-Over Full History & Recall Drawer (Accessible From Top-Right Menu) */}
      <RecentlyClearedDrawer
        open={clearedDrawerOpen}
        clearedTickets={allClearedTickets}
        onClose={() => setClearedDrawerOpen(false)}
        onRecallTicket={(ticket) => {
          void handleRecallTicket(ticket);
        }}
      />

      {/* PIN-Protected Nightly Bar Reconciliation & Locked EOD Summary Modal */}
      <BarReconcileModal
        open={reconcileModalOpen}
        liveTotals={reconcileTotals}
        lockedSummary={lockedEodSummary}
        onClose={() => {
          setReconcileModalOpen(false);
          setLockedEodSummary(null);
        }}
        onConfirmReconcile={handleConfirmBarReconcile}
        onCompleteFreshShift={() => {
          setReconcileModalOpen(false);
          setLockedEodSummary(null);
          setIsHistoryOpen(false);
        }}
      />

      {/* Time-Gated Press-and-Hold Last Call Duration & PIN Modal */}
      <BarLastCallModal
        open={lastCallModalOpen}
        closingLabel={closingWindow.closingLabel}
        onClose={() => setLastCallModalOpen(false)}
        onActivateLastCall={handleActivateLastCallConfirm}
      />

      <NixNotificationToast
        alert={barPush.activeAlert}
        onDismiss={barPush.dismissAlert}
      />
    </main>
  );
}
