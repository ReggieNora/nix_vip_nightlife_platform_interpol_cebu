'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  canStaffSeeTablePage,
  clearTablePagesPilotState,
  formatPhpCurrency,
  INTERPOL_PROMOTERS,
  INTERPOL_VIP_TABLES,
  syncPilotApprovedComps,
  useLiveTickets,
  useTablePages,
  VIP_DRINK_CATALOG,
  type DrinkCatalogCategory,
  type DrinkTicket,
  type DrinkTicketItem,
  type TablePageRequest,
} from '@nix/database';
import { INTERPOL_CEBU_BRAND, NIX_CAT_EMBLEM } from '@nix/ui';
import { CompDiscountModal } from './CompDiscountModal';
import {
  COMP_REQUESTS_STORAGE_KEY,
  COMP_SYNC_CHANNEL_NAME,
  computeBoothCompSummary,
  createDefaultCompRequests,
  loadStoredCompRequests,
  persistCompRequests,
  syncCompAuditSafely,
  type CompDiscountRequest,
} from './compRequests';
import { CustomerTabModal, type SettledTabRecord } from './CustomerTabModal';
import { OwnerDashboard } from './OwnerDashboard';
import { OwnerPinModal } from './OwnerPinModal';
import { ShiftClockModal } from './ShiftClockModal';
import {
  ShiftClockOutSummaryModal,
  type ShiftClockOutSummary,
} from './ShiftClockOutSummaryModal';
import { StaffPinGate } from './StaffPinGate';
import { StaffWelcomeModal } from './StaffWelcomeModal';
import {
  ATTENDANCE_STORAGE_KEY,
  createDefaultAttendanceRecords,
  evaluateClockInEligibility,
  findAttendanceByStaffName,
  type StaffAttendanceRecord,
  type StaffProfileId,
} from './staffAttendance';
import { TicketBottleBackdrop } from './TicketBottleBackdrop';
import { TicketDetailModal } from './TicketDetailModal';

const SETTLED_TABS_STORAGE_KEY = 'nix_interpol_settled_tabs_v1';
const OUT_OF_STOCK_STORAGE_KEY = 'nix_interpol_86_skus_v1';
const CUSTOM_MIN_SPENDS_STORAGE_KEY = 'nix_interpol_booth_mins_v1';

type StaffNavTab = 'order' | 'tickets' | 'promoters' | 'owner';

const QUICK_NOTES = ['With Sparklers', 'Extra Ice', 'Rush VIP', 'Chilled Glasses'];

function isPickupReadyStatus(status: DrinkTicket['status']): boolean {
  return status === 'ready' || status === 'poured' || status === 'completed';
}

function isManualOverrideStatus(status: DrinkTicket['status']): boolean {
  return status === 'fulfilled_manual' || status === 'manual_override';
}

function staffNamesMatch(a: string | undefined | null, b: string | undefined | null): boolean {
  if (!a || !b) return false;
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function formatPrepElapsed(createdAt: string, endMs: number): string {
  const sec = Math.max(0, Math.floor((endMs - new Date(createdAt).getTime()) / 1000));
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return mins > 0 ? `${mins}m ${String(rem).padStart(2, '0')}s` : `${rem}s`;
}

function unlockStaffAudio(audioCtxRef: React.MutableRefObject<AudioContext | null>) {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioCtx();
    }
    if (audioCtxRef.current.state === 'suspended') {
      void audioCtxRef.current.resume();
    }
  } catch {
    // Ignore autoplay errors
  }
}

/**
 * Bright two-tone Web Audio API pickup chime (C6 -> G6) distinct from the bar chime.
 */
function playPickupChime(audioCtxRef: React.MutableRefObject<AudioContext | null>) {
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
    const notes = [
      { freq: 1046.5, start: 0, duration: 0.2 }, // C6
      { freq: 1567.98, start: 0.16, duration: 0.36 }, // G6
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(note.freq, now + note.start);

      gain.gain.setValueAtTime(0.0001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(0.18, now + note.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + note.start);
      osc.stop(now + note.start + note.duration + 0.02);
    }
  } catch {
    // Ignore audio context errors
  }
}

function triggerPickupVibration() {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate([250, 100, 250, 100, 400]);
    } catch {
      // Ignore vibration restrictions on unsupported platforms
    }
  }
}

/**
 * Subtle, gentle two-tone chime (E5 -> B5) for incoming Silent Table Pager alerts.
 */
function playTablePagerChime(audioCtxRef: React.MutableRefObject<AudioContext | null>) {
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
    const notes = [
      { freq: 659.25, start: 0, duration: 0.16 }, // E5
      { freq: 987.77, start: 0.13, duration: 0.28 }, // B5
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, now + note.start);

      gain.gain.setValueAtTime(0.0001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(0.11, now + note.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + note.start);
      osc.stop(now + note.start + note.duration + 0.02);
    }
  } catch {
    // Ignore audio context errors
  }
}

function triggerTablePagerVibration() {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate([120, 60, 120]);
    } catch {
      // Ignore vibration restrictions
    }
  }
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

function getTicketTotalPhp(ticket: DrinkTicket): number {
  return ticket.items.reduce((sum, item) => sum + item.qty * item.unit_price_php, 0);
}

const CATALOG_BY_ID = new Map(VIP_DRINK_CATALOG.map((item) => [item.sku_id, item]));

function ticketBelongsToEmployee(
  ticket: DrinkTicket,
  record: StaffAttendanceRecord
): boolean {
  const raw = (ticket.staff_name || '').trim().toLowerCase();
  if (!raw) return false;
  const full = record.name.trim().toLowerCase();
  const short = record.shortName.trim().toLowerCase();
  return raw === full || raw === short || raw.startsWith(`${short} `);
}

function formatShiftSummaryDuration(totalSeconds: number): string {
  const safeSec = Math.max(60, Math.round(totalSeconds));
  const hrs = Math.floor(safeSec / 3600);
  const mins = Math.floor((safeSec % 3600) / 60);
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${mins}m`;
}

function buildShiftClockOutSummary(
  record: StaffAttendanceRecord,
  tickets: DrinkTicket[],
  clockOutMs: number
): ShiftClockOutSummary {
  const clockOutDate = new Date(clockOutMs);
  const clockOutIso = clockOutDate.toISOString();

  // Use actual elapsed shift duration when >= 5 min; otherwise fall back to a realistic shift start for live demos
  let effectiveStartMs = record.clockedInAt ? new Date(record.clockedInAt).getTime() : NaN;
  const rawElapsedSec = Number.isFinite(effectiveStartMs)
    ? Math.floor((clockOutMs - effectiveStartMs) / 1000)
    : 0;

  if (!Number.isFinite(effectiveStartMs) || rawElapsedSec < 5 * 60) {
    const hour = clockOutDate.getHours();
    const minute = clockOutDate.getMinutes();
    const isNightShiftClockOut = (hour === 21 && minute >= 30) || hour >= 22 || hour < 6;

    if (isNightShiftClockOut) {
      const ninePm = new Date(clockOutMs);
      if (hour < 6) {
        ninePm.setDate(ninePm.getDate() - 1);
      }
      ninePm.setHours(21, 0, 0, 0);
      effectiveStartMs = ninePm.getTime();
    } else {
      // Daytime pitch demo fallback: 4h 18m shift window
      effectiveStartMs = clockOutMs - (4 * 60 + 18) * 60 * 1000;
    }
  }

  const effectiveElapsedSec = Math.max(60, Math.floor((clockOutMs - effectiveStartMs) / 1000));

  const staffTickets = tickets.filter((ticket) => {
    const statusStr = String(ticket.status).toLowerCase();
    if (statusStr === 'canceled' || statusStr === 'cancelled' || statusStr === 'void') {
      return false;
    }
    return ticketBelongsToEmployee(ticket, record);
  });

  let totalSalesPhp = 0;
  let bottlesSoldCount = 0;
  const bottleSalesMap = new Map<string, { name: string; qty: number; revenuePhp: number }>();

  for (const ticket of staffTickets) {
    for (const item of ticket.items) {
      const lineTotal = item.qty * item.unit_price_php;
      totalSalesPhp += lineTotal;

      const catalogEntry = CATALOG_BY_ID.get(item.sku_id);
      const isBottle = catalogEntry
        ? catalogEntry.category === 'bottle'
        : item.unit_price_php >= 4000;

      if (isBottle) {
        bottlesSoldCount += item.qty;
        const displayName = catalogEntry?.shortName || item.name;
        const existing = bottleSalesMap.get(item.sku_id);
        if (existing) {
          existing.qty += item.qty;
          existing.revenuePhp += lineTotal;
        } else {
          bottleSalesMap.set(item.sku_id, {
            name: displayName,
            qty: item.qty,
            revenuePhp: lineTotal,
          });
        }
      }
    }
  }

  const topBottle = Array.from(bottleSalesMap.values()).sort(
    (a, b) => b.revenuePhp - a.revenuePhp || b.qty - a.qty
  )[0];

  return {
    staffId: record.id,
    staffName: record.name,
    shortName: record.shortName,
    roleLabel: record.roleLabel,
    clockedInAtIso: new Date(effectiveStartMs).toISOString(),
    clockedOutAtIso: clockOutIso,
    durationLabel: formatShiftSummaryDuration(effectiveElapsedSec),
    totalSalesPhp,
    ticketCount: staffTickets.length,
    bottlesSoldCount,
    topSellingBottleName: topBottle?.name ?? '—',
    topSellingBottleQty: topBottle?.qty ?? 0,
    topSellingBottleRevenuePhp: topBottle?.revenuePhp ?? 0,
  };
}

export function StaffPosApp() {
  const [staffName, setStaffName] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<StaffNavTab>('order');
  const [selectedTableId, setSelectedTableId] = useState<string>('V4');
  const [selectedCategory, setSelectedCategory] = useState<'all' | DrinkCatalogCategory>('all');
  const [failedImageSkus, setFailedImageSkus] = useState<Record<string, true>>({});
  const [cart, setCart] = useState<Record<string, number>>({});
  const [cartOpen, setCartOpen] = useState(false);
  const [orderNotes, setOrderNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [toast, setToast] = useState<{ text: string; tone: 'info' | 'success' | 'warn' } | null>(
    null
  );

  // Full-screen emerald pickup alert queue (idempotency keys ready for THIS server)
  const [pickupAlertQueue, setPickupAlertQueue] = useState<string[]>([]);
  const [confirmingPickup, setConfirmingPickup] = useState(false);
  const [selectedTicketKey, setSelectedTicketKey] = useState<string | null>(null);
  const [customerTabTableCode, setCustomerTabTableCode] = useState<string | null>(null);
  const [settledTabs, setSettledTabs] = useState<Record<string, SettledTabRecord>>({});
  const [ownerUnlocked, setOwnerUnlocked] = useState(false);
  const [ownerPinModalOpen, setOwnerPinModalOpen] = useState(false);
  const [zReadOpen, setZReadOpen] = useState(false);
  const [outOfStockSkus, setOutOfStockSkus] = useState<Record<string, true>>({});
  const [customMinSpends, setCustomMinSpends] = useState<Record<string, number>>({});
  const [recalledTicketKeys, setRecalledTicketKeys] = useState<Record<string, string>>({});
  const [attendanceRecords, setAttendanceRecords] = useState<
    Record<StaffProfileId, StaffAttendanceRecord>
  >(() => createDefaultAttendanceRecords());
  const [compRequests, setCompRequests] = useState<CompDiscountRequest[]>(() =>
    createDefaultCompRequests()
  );
  const [compModalState, setCompModalState] = useState<{
    open: boolean;
    tableCode: string | null;
    allowTablePicker: boolean;
  }>({ open: false, tableCode: null, allowTablePicker: false });
  const [clockModalOpen, setClockModalOpen] = useState(false);
  const [welcomeModalOpen, setWelcomeModalOpen] = useState(false);
  const [clockOutSummary, setClockOutSummary] = useState<ShiftClockOutSummary | null>(null);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const headerMenuRef = useRef<HTMLDivElement | null>(null);
  const [resettingDemo, setResettingDemo] = useState(false);
  const [pinGateResetNonce, setPinGateResetNonce] = useState(0);
  const lastBoothTapRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });

  // Promoter link generator state
  const [selectedRef, setSelectedRef] = useState('marco');
  const [customRef, setCustomRef] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [liveCopyAnnouncement, setLiveCopyAnnouncement] = useState('');
  const lastCopyMsgRef = useRef('');

  const audioCtxRef = useRef<AudioContext | null>(null);
  const previousStatusesRef = useRef<Map<string, DrinkTicket['status']>>(new Map());
  const alertedReadyKeysRef = useRef<Set<string>>(new Set());
  const initializedTicketsRef = useRef(false);

  const {
    tickets,
    pendingOfflineCount,
    isOnline,
    demoMode,
    supabaseSyncStatus,
    demoZeroBaseSpend,
    hydrated,
    simulateOffline,
    setSimulateOffline,
    submit,
    fulfillManually,
    markReady,
    markPickedUp,
    markDelivered,
    settleBooth,
    flushQueue,
    resetDemoSession,
  } = useLiveTickets({
    venueId: INTERPOL_CEBU_BRAND.venueId,
    pollIntervalMs: 2500,
  });

  const showToast = useCallback(
    (text: string, tone: 'info' | 'success' | 'warn' = 'info') => {
      setToast({ text, tone });
      setTimeout(() => {
        setToast((prev) => (prev?.text === text ? null : prev));
      }, 2800);
    },
    []
  );

  const seenTablePageIdsRef = useRef<Set<string>>(new Set());
  const [acknowledgingPageId, setAcknowledgingPageId] = useState<string | null>(null);

  const { pages: tablePages, acknowledgePage: acknowledgeTablePage } = useTablePages({
    venueId: INTERPOL_CEBU_BRAND.venueId,
    pollIntervalMs: 2500,
    enabled: Boolean(staffName),
  });

  // Incoming pending silent table pages routed to assigned server (and always visible to VIP Lead & Owner)
  const visiblePendingTablePages = useMemo(() => {
    if (!staffName) return [];
    return tablePages.filter(
      (page) =>
        page.status === 'pending' && canStaffSeeTablePage(page, staffName, ownerUnlocked)
    );
  }, [ownerUnlocked, staffName, tablePages]);

  const activeTablePage = visiblePendingTablePages[0] || null;

  // Trigger subtle chime + haptic pulse once when a new incoming table page arrives
  useEffect(() => {
    if (!staffName || visiblePendingTablePages.length === 0) return;
    let hasNew = false;
    for (const page of visiblePendingTablePages) {
      if (!seenTablePageIdsRef.current.has(page.id)) {
        seenTablePageIdsRef.current.add(page.id);
        hasNew = true;
      }
    }
    if (hasNew) {
      playTablePagerChime(audioCtxRef);
      triggerTablePagerVibration();
    }
  }, [staffName, visiblePendingTablePages]);

  // Sync approved comps & discounts to Supabase + pilot endpoint so guest-web Live Tab Summary stays live
  useEffect(() => {
    const approved = compRequests
      .filter((r) => r.status === 'approved')
      .map((r) => ({
        id: r.id,
        tableCode: r.tableCode,
        offerSummary: r.offerSummary,
        reason: r.reason,
        discountAmountPhp: r.discountAmountPhp,
        resolvedAt: r.resolvedAt,
      }));
    if (approved.length > 0) {
      void syncPilotApprovedComps(INTERPOL_CEBU_BRAND.venueId, approved);
    }
  }, [compRequests]);

  const handleAcknowledgeTablePage = async (page: TablePageRequest) => {
    if (!staffName || acknowledgingPageId) return;
    setAcknowledgingPageId(page.id);
    try {
      await acknowledgeTablePage(page.id, staffName);
      showToast(`On your way to Booth ${page.table_code} (${page.label})`, 'success');
    } finally {
      setAcknowledgingPageId(null);
    }
  };

  // 1-second ticker for live elapsed wait time & 8-second manual override threshold
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Close header utility menu on outside click or Escape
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

  // Hydrate persisted settled VIP tabs, 86'd SKUs, and dynamic booth minimums
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(SETTLED_TABS_STORAGE_KEY);
      if (raw) {
        setSettledTabs(JSON.parse(raw) as Record<string, SettledTabRecord>);
      }
      const raw86 = window.localStorage.getItem(OUT_OF_STOCK_STORAGE_KEY);
      if (raw86) {
        setOutOfStockSkus(JSON.parse(raw86) as Record<string, true>);
      }
      const rawMins = window.localStorage.getItem(CUSTOM_MIN_SPENDS_STORAGE_KEY);
      if (rawMins) {
        setCustomMinSpends(JSON.parse(rawMins) as Record<string, number>);
      }
      const rawAttendance = window.localStorage.getItem(ATTENDANCE_STORAGE_KEY);
      if (rawAttendance) {
        const parsed = JSON.parse(rawAttendance) as Partial<
          Record<StaffProfileId, StaffAttendanceRecord>
        >;
        const defaults = createDefaultAttendanceRecords();
        setAttendanceRecords({
          marco: parsed.marco ? { ...defaults.marco, ...parsed.marco } : defaults.marco,
          ken: parsed.ken ? { ...defaults.ken, ...parsed.ken } : defaults.ken,
          bea: parsed.bea ? { ...defaults.bea, ...parsed.bea } : defaults.bea,
        });
      }
      setCompRequests(loadStoredCompRequests(demoZeroBaseSpend));
    } catch {
      // Ignore storage errors
    }
  }, [demoZeroBaseSpend]);

  // Keep comp/discount requests synced across tabs via BroadcastChannel & storage events
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== COMP_REQUESTS_STORAGE_KEY) return;
      setCompRequests(loadStoredCompRequests(demoZeroBaseSpend));
    };
    window.addEventListener('storage', handleStorage);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(COMP_SYNC_CHANNEL_NAME);
        channel.onmessage = (event) => {
          if (
            event.data?.type === 'comp_requests_updated' &&
            Array.isArray(event.data.requests)
          ) {
            setCompRequests(event.data.requests as CompDiscountRequest[]);
          }
        };
      } catch {
        // Ignore BroadcastChannel errors
      }
    }

    return () => {
      window.removeEventListener('storage', handleStorage);
      channel?.close();
    };
  }, [demoZeroBaseSpend]);

  // Watch UPDATE transitions to 'ready' / 'poured' / 'completed' matching active staff_name
  useEffect(() => {
    if (!hydrated || !staffName) return;

    if (!initializedTicketsRef.current) {
      initializedTicketsRef.current = true;
      for (const t of tickets) {
        previousStatusesRef.current.set(t.idempotency_key, t.status);
        // Surface any already-ready ticket for this server on sign-in
        if (
          isPickupReadyStatus(t.status) &&
          staffNamesMatch(t.staff_name, staffName) &&
          !alertedReadyKeysRef.current.has(t.idempotency_key)
        ) {
          alertedReadyKeysRef.current.add(t.idempotency_key);
          setPickupAlertQueue((prev) =>
            prev.includes(t.idempotency_key) ? prev : [...prev, t.idempotency_key]
          );
        }
      }
      return;
    }

    const newlyReadyForMe: string[] = [];
    const newlyRecalled: string[] = [];

    for (const t of tickets) {
      const prevStatus = previousStatusesRef.current.get(t.idempotency_key);
      previousStatusesRef.current.set(t.idempotency_key, t.status);

      const wasClearedOrManual =
        prevStatus &&
        (isPickupReadyStatus(prevStatus) ||
          isManualOverrideStatus(prevStatus) ||
          prevStatus === 'delivered' ||
          prevStatus === 'fulfilled_bar');

      if (wasClearedOrManual && t.status === 'sent') {
        newlyRecalled.push(t.idempotency_key);
      }

      const transitionedToReady =
        isPickupReadyStatus(t.status) && (!prevStatus || !isPickupReadyStatus(prevStatus));

      if (
        transitionedToReady &&
        staffNamesMatch(t.staff_name, staffName) &&
        !alertedReadyKeysRef.current.has(t.idempotency_key)
      ) {
        alertedReadyKeysRef.current.add(t.idempotency_key);
        newlyReadyForMe.push(t.idempotency_key);
      }
    }

    if (newlyRecalled.length > 0) {
      const nowIso = new Date().toISOString();
      setRecalledTicketKeys((prev) => {
        const next = { ...prev };
        for (const key of newlyRecalled) {
          next[key] = nowIso;
        }
        return next;
      });
    }

    // Remove alerts for tickets that already became 'delivered' elsewhere
    setPickupAlertQueue((prev) => {
      const stillReady = prev.filter((key) => {
        const match = tickets.find((t) => t.idempotency_key === key);
        return Boolean(match && isPickupReadyStatus(match.status));
      });
      if (newlyReadyForMe.length === 0) {
        return stillReady.length === prev.length ? prev : stillReady;
      }
      return [...stillReady, ...newlyReadyForMe.filter((k) => !stillReady.includes(k))];
    });
  }, [hydrated, staffName, tickets]);

  // Active pickup alert ticket (head of queue)
  const activePickupTicket = useMemo(() => {
    for (const key of pickupAlertQueue) {
      const match = tickets.find(
        (t) => t.idempotency_key === key && isPickupReadyStatus(t.status)
      );
      if (match) return match;
    }
    return null;
  }, [pickupAlertQueue, tickets]);

  // Fire bright pickup chime + haptic vibration immediately & repeat every 3 seconds while overlay is open
  useEffect(() => {
    if (!activePickupTicket) return;

    playPickupChime(audioCtxRef);
    triggerPickupVibration();

    const repeatId = setInterval(() => {
      playPickupChime(audioCtxRef);
      triggerPickupVibration();
    }, 3000);

    return () => {
      clearInterval(repeatId);
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(0);
        } catch {
          // Ignore
        }
      }
    };
  }, [activePickupTicket]);

  const handleConfirmPickup = async (ticket: DrinkTicket) => {
    if (confirmingPickup) return;
    setConfirmingPickup(true);
    try {
      await markPickedUp(ticket.idempotency_key);
      setPickupAlertQueue((prev) => prev.filter((k) => k !== ticket.idempotency_key));
      showToast(`Picked up Booth ${ticket.table_id} — tap Mark Delivered at the table`, 'info');
    } finally {
      setConfirmingPickup(false);
    }
  };

  const handleMarkDelivered = async (ticket: DrinkTicket) => {
    if (confirmingPickup) return;
    setConfirmingPickup(true);
    try {
      await markDelivered(ticket.idempotency_key);
      showToast(`Confirmed delivery to Booth ${ticket.table_id}!`, 'success');
    } finally {
      setConfirmingPickup(false);
    }
  };

  // Compute live table spend including submitted tickets, approved comps/discounts & Owner dynamic booth minimums
  const tablesWithLiveSpend = useMemo(() => {
    return INTERPOL_VIP_TABLES.map((table) => {
      const ticketSpend = tickets
        .filter((t) => t.table_id === table.code)
        .reduce((sum, t) => sum + getTicketTotalPhp(t), 0);
      const baseSpend = demoZeroBaseSpend ? 0 : table.baseSpendPhp;
      const effectiveMinSpend = customMinSpends[table.code] ?? table.minSpendPhp;
      const grossSpendPhp = baseSpend + ticketSpend;
      const compSummary = computeBoothCompSummary(table.code, compRequests);
      const approvedCompPhp = compSummary.approvedDiscountPhp;
      const pendingCompCount = compSummary.pendingRequests.length;
      const currentSpendPhp = Math.max(0, grossSpendPhp - approvedCompPhp);
      const pct =
        effectiveMinSpend <= 0
          ? 100
          : Math.min(100, Math.round((currentSpendPhp / effectiveMinSpend) * 100));
      return {
        ...table,
        minSpendPhp: effectiveMinSpend,
        baseSpendPhp: baseSpend,
        grossSpendPhp,
        approvedCompPhp,
        pendingCompCount,
        currentSpendPhp,
        pct,
      };
    });
  }, [compRequests, customMinSpends, demoZeroBaseSpend, tickets]);

  const pendingCompRequestsCount = useMemo(
    () => compRequests.filter((r) => r.status === 'pending').length,
    [compRequests]
  );

  const handleSubmitCompRequest = useCallback((request: CompDiscountRequest) => {
    setCompRequests((prev) => {
      const next = [request, ...prev];
      persistCompRequests(next);
      return next;
    });
    void syncCompAuditSafely(request);

    if (request.status === 'approved') {
      showToast(`Applied ${request.offerSummary} on Booth ${request.tableCode}`, 'success');
    } else {
      showToast(`Sent to Owner for Approval • Booth ${request.tableCode}`, 'info');
    }
  }, [showToast]);

  const handleApproveCompRequest = useCallback((id: string) => {
    const nowIso = new Date().toISOString();
    let approvedEntry: CompDiscountRequest | null = null;

    setCompRequests((prev) => {
      const next = prev.map((req) => {
        if (req.id !== id) return req;
        approvedEntry = {
          ...req,
          status: 'approved',
          approvalMode: 'owner_approved',
          resolvedAt: nowIso,
          resolvedBy: 'Owner / GM',
        };
        return approvedEntry;
      });
      persistCompRequests(next);
      return next;
    });

    if (approvedEntry) {
      const entry = approvedEntry as CompDiscountRequest;
      void syncCompAuditSafely(entry);
      showToast(`Approved ${entry.offerSummary} • Booth ${entry.tableCode}`, 'success');
    }
  }, [showToast]);

  const handleDeclineCompRequest = useCallback((id: string) => {
    const nowIso = new Date().toISOString();
    let declinedEntry: CompDiscountRequest | null = null;

    setCompRequests((prev) => {
      const next = prev.map((req) => {
        if (req.id !== id) return req;
        declinedEntry = {
          ...req,
          status: 'declined',
          resolvedAt: nowIso,
          resolvedBy: 'Owner / GM',
        };
        return declinedEntry;
      });
      persistCompRequests(next);
      return next;
    });

    if (declinedEntry) {
      const entry = declinedEntry as CompDiscountRequest;
      void syncCompAuditSafely(entry);
      showToast(`Declined comp request for Booth ${entry.tableCode}`, 'warn');
    }
  }, [showToast]);

  const handleResetDemo = async () => {
    if (resettingDemo) return;
    setResettingDemo(true);
    try {
      await resetDemoSession();
      setCart({});
      setOrderNotes('');
      setCartOpen(false);
      setPickupAlertQueue([]);
      setSelectedTicketKey(null);
      setCustomerTabTableCode(null);
      setSettledTabs({});
      setOutOfStockSkus({});
      setCustomMinSpends({});
      setRecalledTicketKeys({});
      setAttendanceRecords(createDefaultAttendanceRecords(Date.now()));
      setCompRequests([]);
      setCompModalState({ open: false, tableCode: null, allowTablePicker: false });
      persistCompRequests([]);
      await clearTablePagesPilotState(INTERPOL_CEBU_BRAND.venueId);
      seenTablePageIdsRef.current.clear();
      setClockModalOpen(false);
      setWelcomeModalOpen(false);
      setClockOutSummary(null);
      setOwnerUnlocked(false);
      setOwnerPinModalOpen(false);
      setZReadOpen(false);
      setActiveTab('order');
      setStaffName(null);
      setPinGateResetNonce((n) => n + 1);
      try {
        window.localStorage.removeItem(SETTLED_TABS_STORAGE_KEY);
        window.localStorage.removeItem(OUT_OF_STOCK_STORAGE_KEY);
        window.localStorage.removeItem(CUSTOM_MIN_SPENDS_STORAGE_KEY);
        window.localStorage.removeItem(ATTENDANCE_STORAGE_KEY);
      } catch {
        // Ignore
      }
      previousStatusesRef.current.clear();
      alertedReadyKeysRef.current.clear();
      showToast('Demo VIP Patrons Reset', 'success');
    } finally {
      setResettingDemo(false);
    }
  };

  const handleToggleOutOfStock = (skuId: string) => {
    const catalogItem = VIP_DRINK_CATALOG.find((item) => item.sku_id === skuId);
    const willBeOut = !outOfStockSkus[skuId];

    setOutOfStockSkus((prev) => {
      const next = { ...prev };
      if (willBeOut) {
        next[skuId] = true;
      } else {
        delete next[skuId];
      }
      try {
        window.localStorage.setItem(OUT_OF_STOCK_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });

    if (willBeOut) {
      // Remove from active cart if currently staged
      setCart((prev) => {
        if (!prev[skuId]) return prev;
        const clone = { ...prev };
        delete clone[skuId];
        return clone;
      });
      showToast(`86'd: ${catalogItem?.shortName || skuId} — disabled on Order menu`, 'warn');
    } else {
      showToast(`Back in stock: ${catalogItem?.shortName || skuId}`, 'success');
    }
  };

  const handleRestoreAllStock = () => {
    setOutOfStockSkus({});
    try {
      window.localStorage.removeItem(OUT_OF_STOCK_STORAGE_KEY);
    } catch {
      // Ignore
    }
    showToast('All bottles & mixers restored In Stock', 'success');
  };

  const handleAdjustBoothMinSpend = (tableCode: string, nextMinPhp: number) => {
    const clamped = Math.max(0, Math.round(nextMinPhp));
    const defaultMin = INTERPOL_VIP_TABLES.find((t) => t.code === tableCode)?.minSpendPhp;

    setCustomMinSpends((prev) => {
      const next = { ...prev };
      if (defaultMin !== undefined && clamped === defaultMin) {
        delete next[tableCode];
      } else {
        next[tableCode] = clamped;
      }
      try {
        window.localStorage.setItem(CUSTOM_MIN_SPENDS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
  };

  const handleResetBoothMinSpends = () => {
    setCustomMinSpends({});
    try {
      window.localStorage.removeItem(CUSTOM_MIN_SPENDS_STORAGE_KEY);
    } catch {
      // Ignore
    }
    showToast('Booth minimums restored to default', 'info');
  };

  const updateAttendanceRecord = useCallback(
    (id: StaffProfileId, updater: (prev: StaffAttendanceRecord) => StaffAttendanceRecord) => {
      setAttendanceRecords((prev) => {
        const next: Record<StaffProfileId, StaffAttendanceRecord> = {
          ...prev,
          [id]: updater(prev[id]),
        };
        try {
          window.localStorage.setItem(ATTENDANCE_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // Ignore
        }
        return next;
      });
    },
    []
  );

  const handleRecordBlockedAttempt = useCallback(
    (id: StaffProfileId) => {
      const current = attendanceRecords[id];
      const elig = evaluateClockInEligibility(current);
      const reasons = [elig.geofenceRejection, elig.scheduleRejection].filter(Boolean).join(' • ');
      const nowIso = new Date().toISOString();

      updateAttendanceRecord(id, (prev) => ({
        ...prev,
        blockedAttemptCount: prev.blockedAttemptCount + 1,
        lastBlockedAttemptAt: nowIso,
        lastBlockedReason: reasons || 'Outside shift/geofence window',
      }));
      showToast(
        `${current.shortName}: Clock-In Blocked — logged to Owner Roster`,
        'warn'
      );
    },
    [attendanceRecords, showToast, updateAttendanceRecord]
  );

  const handleClockIn = useCallback(
    (id: StaffProfileId) => {
      const current = attendanceRecords[id];
      const elig = evaluateClockInEligibility(current);
      if (!elig.canClockIn) {
        handleRecordBlockedAttempt(id);
        return;
      }

      const nowIso = new Date().toISOString();
      updateAttendanceRecord(id, (prev) => ({
        ...prev,
        clockedIn: true,
        clockedInAt: nowIso,
        gpsVerified: elig.withinGeofence,
      }));
      setClockModalOpen(false);
      showToast(
        current.ownerShiftOverride
          ? `${current.shortName} Clocked In (Owner Shift Override)`
          : `${current.shortName} Clocked In • GPS Verified (${elig.distanceLabel})`,
        'success'
      );
    },
    [attendanceRecords, handleRecordBlockedAttempt, showToast, updateAttendanceRecord]
  );

  const handleClockOut = useCallback(
    (id: StaffProfileId) => {
      const current = attendanceRecords[id];
      const clockOutMs = Date.now();
      const nowIso = new Date(clockOutMs).toISOString();
      const summary = buildShiftClockOutSummary(current, tickets, clockOutMs);

      updateAttendanceRecord(id, (prev) => ({
        ...prev,
        clockedIn: false,
        clockedOutAt: nowIso,
      }));

      // Immediately lock the device back to the INTERPOL / STAFF PIN screen & display Shift Summary
      setClockOutSummary(summary);
      setClockModalOpen(false);
      setWelcomeModalOpen(false);
      setHeaderMenuOpen(false);
      setOwnerUnlocked(false);
      setOwnerPinModalOpen(false);
      setZReadOpen(false);
      setSelectedTicketKey(null);
      setCustomerTabTableCode(null);
      setCartOpen(false);
      setActiveTab('order');
      setStaffName(null);
      setPinGateResetNonce((n) => n + 1);
    },
    [attendanceRecords, tickets, updateAttendanceRecord]
  );

  const handleToggleShiftOverride = useCallback(
    (id: StaffProfileId) => {
      const current = attendanceRecords[id];
      const nextOverride = !current.ownerShiftOverride;
      updateAttendanceRecord(id, (prev) => ({
        ...prev,
        ownerShiftOverride: nextOverride,
      }));
      showToast(
        nextOverride
          ? `Shift Override approved for ${current.shortName} — clock-in authorized`
          : `Shift Override revoked for ${current.shortName}`,
        nextOverride ? 'success' : 'warn'
      );
    },
    [attendanceRecords, showToast, updateAttendanceRecord]
  );

  const activeAttendance = useMemo(
    () => findAttendanceByStaffName(attendanceRecords, staffName),
    [attendanceRecords, staffName]
  );

  const activeAttendanceEligibility = useMemo(
    () => (activeAttendance ? evaluateClockInEligibility(activeAttendance) : null),
    [activeAttendance]
  );

  const handleBoothPillTap = (tableCode: string) => {
    const now = Date.now();
    const prev = lastBoothTapRef.current;
    setSelectedTableId(tableCode);

    if (prev.code === tableCode && now - prev.at < 300) {
      lastBoothTapRef.current = { code: '', at: 0 };
      setCustomerTabTableCode(tableCode);
      return;
    }
    lastBoothTapRef.current = { code: tableCode, at: now };
  };

  const handleConfirmTabSettlement = (record: SettledTabRecord) => {
    setSettledTabs((prev) => {
      const next = { ...prev, [record.tableCode]: record };
      try {
        window.localStorage.setItem(SETTLED_TABS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
    void settleBooth({
      tableCode: record.tableCode,
      venueId: INTERPOL_CEBU_BRAND.venueId,
      staffName: staffName || 'VIP Server',
      method: record.method,
      referenceNo: record.referenceId,
      amountPaidPhp: record.amountPaidPhp,
    });
    showToast(
      `Booth ${record.tableCode} Tab Settled (${record.method === 'gcash' ? 'GCash' : 'Cash'})`,
      'success'
    );
  };

  const activeCustomerTabTable = useMemo(
    () =>
      customerTabTableCode
        ? tablesWithLiveSpend.find((t) => t.code === customerTabTableCode) || null
        : null,
    [customerTabTableCode, tablesWithLiveSpend]
  );

  const selectedDetailTicket = useMemo(
    () =>
      selectedTicketKey
        ? tickets.find((t) => t.idempotency_key === selectedTicketKey) || null
        : null,
    [selectedTicketKey, tickets]
  );

  const selectedDetailTableStats = useMemo(() => {
    if (!selectedDetailTicket) return { spent: 0, minSpend: 15000 };
    const match = tablesWithLiveSpend.find((t) => t.code === selectedDetailTicket.table_id);
    return {
      spent: match?.currentSpendPhp ?? 0,
      minSpend: match?.minSpendPhp ?? 15000,
    };
  }, [selectedDetailTicket, tablesWithLiveSpend]);

  const activeTable =
    tablesWithLiveSpend.find((t) => t.code === selectedTableId) || tablesWithLiveSpend[0];

  const filteredCatalog = useMemo(() => {
    if (selectedCategory === 'all') return VIP_DRINK_CATALOG;
    return VIP_DRINK_CATALOG.filter((item) => item.category === selectedCategory);
  }, [selectedCategory]);

  const cartItems = useMemo<DrinkTicketItem[]>(() => {
    return VIP_DRINK_CATALOG.filter((item) => (cart[item.sku_id] ?? 0) > 0).map((item) => ({
      sku_id: item.sku_id,
      name: item.name,
      qty: cart[item.sku_id] ?? 0,
      unit_price_php: item.unit_price_php,
    }));
  }, [cart]);

  const cartCount = useMemo(() => cartItems.reduce((sum, i) => sum + i.qty, 0), [cartItems]);
  const cartTotalPhp = useMemo(
    () => cartItems.reduce((sum, i) => sum + i.qty * i.unit_price_php, 0),
    [cartItems]
  );

  const adjustCart = (skuId: string, delta: number) => {
    if (activeAttendance && !activeAttendance.clockedIn) {
      setClockModalOpen(true);
      showToast('Clock in on-site to unlock order entry', 'warn');
      return;
    }
    if (delta > 0 && outOfStockSkus[skuId]) {
      const item = VIP_DRINK_CATALOG.find((c) => c.sku_id === skuId);
      showToast(`${item?.shortName || 'Item'} is 86'd / Sold Out`, 'warn');
      return;
    }
    setCart((prev) => {
      const nextQty = Math.max(0, (prev[skuId] ?? 0) + delta);
      if (nextQty === 0) {
        const clone = { ...prev };
        delete clone[skuId];
        return clone;
      }
      return { ...prev, [skuId]: nextQty };
    });
  };

  const handleSendToBar = async () => {
    if (cartItems.length === 0 || submitting) return;
    unlockStaffAudio(audioCtxRef);
    setSubmitting(true);
    try {
      const created = await submit({
        table_id: activeTable.code,
        items: cartItems,
        staff_name: staffName || 'Demo Server',
        notes: orderNotes.trim() || undefined,
        venue_id: INTERPOL_CEBU_BRAND.venueId,
      });

      setCart({});
      setOrderNotes('');
      setCartOpen(false);
      setActiveTab('tickets');

      if (created.status === 'cached') {
        showToast(
          `Offline: Ticket for ${activeTable.code} cached in IndexedDB — auto-retrying`,
          'warn'
        );
      } else {
        showToast(`Dispatched ${activeTable.code} order to Bar Kiosk!`, 'success');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleManualOverride = async (ticket: DrinkTicket) => {
    await fulfillManually(ticket.idempotency_key);
    showToast(
      `${ticket.table_id} marked RUN MANUALLY — IndexedDB sync cancelled & Bar alerted`,
      'warn'
    );
  };

  const activePromoRef = (customRef.trim() || selectedRef).toLowerCase().replace(/[^a-z0-9_-]/g, '');
  const generatedLink = `https://interpol.nix.ph/?ref=${activePromoRef || 'marco'}`;

  const handleCopyPromoterLink = async () => {
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(generatedLink);
        ok = true;
      } else {
        ok = legacyCopy(generatedLink);
      }
    } catch {
      ok = legacyCopy(generatedLink);
    }

    setCopiedLink(ok);
    let msg = ok ? `Copied ${generatedLink}` : 'Copy failed';
    if (msg === lastCopyMsgRef.current) msg += '\u00A0';
    lastCopyMsgRef.current = msg;
    setLiveCopyAnnouncement(msg);
    showToast(
      ok ? `Promoter link copied: ?ref=${activePromoRef}` : 'Clipboard unavailable',
      ok ? 'success' : 'warn'
    );
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const ticketsNewestFirst = useMemo(
    () =>
      tickets
        .filter(
          (t) =>
            !(
              t.items.length === 0 &&
              (t.status === 'settled' || t.status === 'paid' || t.status === 'closed')
            )
        )
        .sort(
          (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        ),
    [tickets]
  );

  const cachedCount = tickets.filter((t) => t.status === 'cached').length;
  const activeSentCount = tickets.filter((t) => t.status === 'sent').length;
  const readyAtBarCount = tickets.filter((t) => isPickupReadyStatus(t.status)).length;
  const isOwnerView = activeTab === 'owner' && ownerUnlocked;

  return (
    <>
      {/* Toast Layer */}
      <div
        role="status"
        aria-live="polite"
        className="fixed top-3 inset-x-0 z-50 flex justify-center px-4 pointer-events-none"
      >
        {toast && (
          <div
            className={`px-3.5 py-2 rounded-full border text-xs font-semibold backdrop-blur-md shadow-xl ${
              toast.tone === 'success'
                ? 'bg-emerald-950/95 border-emerald-400/50 text-emerald-200'
                : toast.tone === 'warn'
                  ? 'bg-amber-950/95 border-amber-400/50 text-amber-200'
                  : 'bg-velvet/95 border-purple-400/50 text-purple-100'
            }`}
          >
            {toast.text}
          </div>
        )}
      </div>

      {/* Locked 100dvh Mobile BYOD Container */}
      <main className="relative h-full w-full max-w-[430px] bg-midnight sm:rounded-[2.25rem] sm:border sm:border-purple-500/25 sm:shadow-[0_0_60px_rgba(139,92,246,0.2)] flex flex-col overflow-hidden">
        <div className="absolute top-0 inset-x-0 h-44 bg-gradient-to-b from-purple-900/30 via-fuchsia-950/10 to-transparent pointer-events-none" />
        <div className="absolute bottom-0 inset-x-0 h-28 bg-gradient-to-t from-purple-950/35 via-purple-900/10 to-transparent pointer-events-none" />

        {!staffName ? (
          <StaffPinGate
            key={pinGateResetNonce}
            resetNonce={pinGateResetNonce}
            attendanceRecords={attendanceRecords}
            onUnlock={(name, options) => {
              unlockStaffAudio(audioCtxRef);
              initializedTicketsRef.current = false;
              previousStatusesRef.current.clear();
              alertedReadyKeysRef.current.clear();
              setPickupAlertQueue([]);
              setClockOutSummary(null);
              setStaffName(name);
              if (options?.isOwner) {
                setOwnerUnlocked(true);
                setClockModalOpen(false);
                setActiveTab('owner');
              } else {
                setOwnerUnlocked(false);
                setClockModalOpen(false);
                setActiveTab('order');
              }
              setWelcomeModalOpen(true);
            }}
          />
        ) : (
          <>
            {/* Centered Editorial INTERPOL / STAFF (or Gold OWNER) Header with Watermarked Nix Cat */}
            <header
              className={`relative z-30 shrink-0 px-4 pt-3 pb-2.5 border-b bg-plum/85 backdrop-blur-md transition-colors duration-300 ${
                isOwnerView ? 'border-amber-400/25' : 'border-purple-500/15'
              }`}
            >
              {/* Nix Black Cat Background Watermark (Centered behind INTERPOL / STAFF or OWNER) */}
              <div
                className="absolute inset-x-0 top-0 h-[62px] flex items-center justify-center pointer-events-none select-none overflow-hidden"
                aria-hidden="true"
              >
                <svg
                  className={`w-24 h-24 opacity-[0.26] transition-all duration-300 ${
                    isOwnerView
                      ? 'text-amber-400 drop-shadow-[0_0_16px_rgba(245,158,11,0.52)]'
                      : 'text-purple-400 drop-shadow-[0_0_14px_rgba(168,85,247,0.45)]'
                  }`}
                  viewBox={NIX_CAT_EMBLEM.viewBox}
                  fill="none"
                >
                  <path
                    d={NIX_CAT_EMBLEM.silhouettePath}
                    fill="currentColor"
                    stroke={isOwnerView ? '#FBBF24' : NIX_CAT_EMBLEM.strokeColor}
                    strokeWidth="1.1"
                    strokeLinejoin="round"
                  />
                  <path d={NIX_CAT_EMBLEM.leftEyePath} fill={NIX_CAT_EMBLEM.eyeDarkFill} />
                  <path d={NIX_CAT_EMBLEM.rightEyePath} fill={NIX_CAT_EMBLEM.eyeDarkFill} />
                </svg>
              </div>

              {/* Symmetrical Centered Lockup + Active Staff Subtitle */}
              <div className="relative flex flex-col items-center justify-center text-center select-none px-12">
                <h1 className="font-display font-extrabold text-[18px] tracking-[0.28em] text-white leading-none uppercase pl-[0.28em] drop-shadow-[0_2px_10px_rgba(7,4,15,0.95)]">
                  INTERPOL
                </h1>
                <span
                  className={`text-[9px] font-bold tracking-[0.36em] uppercase mt-0.5 pl-[0.36em] transition-colors duration-300 ${
                    isOwnerView
                      ? 'text-amber-400 drop-shadow-[0_0_12px_rgba(245,158,11,0.65)]'
                      : 'text-purple-200 drop-shadow-[0_1px_6px_rgba(7,4,15,0.95)]'
                  }`}
                >
                  {isOwnerView ? 'OWNER' : 'STAFF'}
                </span>
                <p
                  className={`text-[10px] font-semibold mt-1 truncate max-w-full transition-colors duration-300 ${
                    isOwnerView
                      ? 'text-amber-300 drop-shadow-[0_0_8px_rgba(245,158,11,0.45)]'
                      : 'text-purple-300/80 drop-shadow-[0_1px_4px_rgba(7,4,15,0.9)]'
                  }`}
                >
                  {staffName}
                </p>
              </div>

              {/* Floating Top-Right Hamburger Utility Menu Button with Live Sync Dot */}
              <div ref={headerMenuRef} className="absolute top-4 right-4 z-40">
                <button
                  type="button"
                  aria-label="Open staff menu"
                  aria-expanded={headerMenuOpen}
                  aria-haspopup="menu"
                  onClick={() => setHeaderMenuOpen((prev) => !prev)}
                  className={`relative w-9 h-9 rounded-xl border flex items-center justify-center transition-all active:scale-95 ${
                    headerMenuOpen
                      ? 'bg-purple-600/30 border-purple-400/50 text-white'
                      : 'bg-white/5 hover:bg-white/10 border-purple-500/20 text-purple-200 hover:text-white'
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
                  {/* Subtle Live Sync Status Dot */}
                  <span
                    aria-hidden="true"
                    className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full ring-2 ring-plum ${
                      supabaseSyncStatus === 'live_supabase' || supabaseSyncStatus === 'local_demo'
                        ? 'bg-emerald-400'
                        : supabaseSyncStatus === 'table_missing'
                          ? 'bg-rose-400 animate-pulse'
                          : 'bg-amber-400 animate-pulse'
                    }`}
                  />
                </button>

                {/* Midnight-Purple Utility Dropdown Menu */}
                {headerMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Staff utilities"
                    className="absolute right-0 top-[calc(100%+8px)] z-50 w-[264px] rounded-2xl bg-plum/95 backdrop-blur-xl border border-purple-400/35 shadow-[0_20px_60px_rgba(0,0,0,0.88),0_0_28px_rgba(168,85,247,0.22)] overflow-hidden divide-y divide-purple-500/15"
                  >
                    {/* Owner Mode Controls (Shown prominently at top when Owner Mode is unlocked) */}
                    {ownerUnlocked && (
                      <div className="bg-amber-500/10 divide-y divide-amber-400/15">
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setHeaderMenuOpen(false);
                            setActiveTab('owner');
                            setZReadOpen(true);
                          }}
                          className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left hover:bg-amber-500/15 transition-colors"
                        >
                          <div>
                            <span className="block text-xs font-extrabold text-amber-200">
                              View Shift Z-Read
                            </span>
                            <span className="block text-[10px] text-amber-200/70">
                              End-of-night reconciliation receipt
                            </span>
                          </div>
                          <span className="shrink-0 px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/45 text-[9px] font-extrabold uppercase text-amber-200">
                            Z-Read
                          </span>
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setHeaderMenuOpen(false);
                            setZReadOpen(false);
                            setOwnerUnlocked(false);
                            setActiveTab('order');
                            showToast('Owner View Locked', 'info');
                          }}
                          className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left hover:bg-rose-500/15 transition-colors"
                        >
                          <div>
                            <span className="block text-xs font-bold text-white">
                              Lock Owner View
                            </span>
                            <span className="block text-[10px] text-purple-300/75">
                              Return header to STAFF mode
                            </span>
                          </div>
                          <span className="text-[10px] font-bold text-amber-300">Lock GM</span>
                        </button>
                      </div>
                    )}

                    {/* 1. Connection & Sync Status */}
                    <div className="p-3 space-y-2 bg-midnight/45">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-2 h-2 shrink-0 rounded-full ${
                              supabaseSyncStatus === 'live_supabase' ||
                              supabaseSyncStatus === 'local_demo'
                                ? 'bg-emerald-400'
                                : supabaseSyncStatus === 'table_missing'
                                  ? 'bg-rose-400 animate-pulse'
                                  : 'bg-amber-400 animate-pulse'
                            }`}
                          />
                          <span className="text-xs font-bold text-white truncate">
                            {supabaseSyncStatus === 'offline'
                              ? `Offline • Cached (${pendingOfflineCount})`
                              : supabaseSyncStatus === 'table_missing'
                                ? 'Local Only • Table Missing'
                                : supabaseSyncStatus === 'live_supabase'
                                  ? pendingOfflineCount > 0
                                    ? `LIVE • Queued (${pendingOfflineCount})`
                                    : 'LIVE • Supabase'
                                  : pendingOfflineCount > 0
                                    ? `Local • Queued (${pendingOfflineCount})`
                                    : 'LOCAL BRIDGE • Synced'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const next = !simulateOffline;
                            setSimulateOffline(next);
                            showToast(
                              next
                                ? 'Wi-Fi Drop Simulated — Orders will cache in IndexedDB'
                                : 'Wi-Fi Restored — Flushing cached IndexedDB tickets',
                              next ? 'warn' : 'success'
                            );
                          }}
                          className={`shrink-0 px-2 py-0.5 rounded-md border text-[10px] font-bold transition-colors ${
                            isOnline
                              ? 'bg-white/5 hover:bg-amber-500/20 border-purple-500/25 text-purple-200 hover:text-amber-200'
                              : 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/45 text-emerald-200'
                          }`}
                        >
                          {isOnline ? 'Sim Offline' : 'Go Online'}
                        </button>
                      </div>

                      {pendingOfflineCount > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setHeaderMenuOpen(false);
                            if (simulateOffline) {
                              setSimulateOffline(false);
                              showToast('Reconnecting & flushing IndexedDB queue...', 'success');
                            } else {
                              void flushQueue();
                            }
                          }}
                          className="w-full py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-[11px] font-extrabold text-amber-100 transition-colors"
                        >
                          Retry Now ({pendingOfflineCount} cached)
                        </button>
                      )}
                    </div>

                    {/* 2. Shift & Clock In / Out */}
                    {activeAttendance && activeAttendanceEligibility && (
                      <div className="divide-y divide-purple-500/15">
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setHeaderMenuOpen(false);
                            setClockModalOpen(true);
                          }}
                          className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left hover:bg-white/5 transition-colors"
                        >
                          <div className="min-w-0">
                            <span className="block text-xs font-bold text-white">
                              Shift &amp; Clock In / Out
                            </span>
                            <span className="block text-[10px] text-purple-300/75 truncate">
                              {activeAttendance.name}
                            </span>
                          </div>
                          <span
                            className={`shrink-0 px-2 py-0.5 rounded-full border text-[9px] font-extrabold ${
                              activeAttendance.clockedIn
                                ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                                : activeAttendanceEligibility.canClockIn
                                  ? 'bg-amber-500/15 border-amber-400/45 text-amber-200'
                                  : 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                            }`}
                          >
                            {activeAttendance.clockedIn ? 'Clocked In' : 'Off Shift'}
                          </span>
                        </button>

                        {activeAttendance.clockedIn && (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => handleClockOut(activeAttendance.id)}
                            className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left bg-amber-500/5 hover:bg-amber-500/15 transition-colors"
                          >
                            <div>
                              <span className="block text-xs font-extrabold text-amber-200">
                                Clock Out &amp; Lock Shift
                              </span>
                              <span className="block text-[10px] text-amber-200/70">
                                End shift &amp; view personal sales summary
                              </span>
                            </div>
                          </button>
                        )}
                      </div>
                    )}

                    {/* 3. Switch Staff / Lock Screen */}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        setStaffName(null);
                        setPinGateResetNonce((n) => n + 1);
                        setOwnerUnlocked(false);
                        setOwnerPinModalOpen(false);
                        setZReadOpen(false);
                        setClockModalOpen(false);
                        setWelcomeModalOpen(false);
                        setActiveTab('order');
                      }}
                      className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left hover:bg-white/5 transition-colors"
                    >
                      <div>
                        <span className="block text-xs font-bold text-white">
                          Switch Staff / Lock
                        </span>
                        <span className="block text-[10px] text-purple-300/75">
                          Marco • Ken • Bea • Owner PIN
                        </span>
                      </div>
                      <span className="text-[10px] font-bold text-purple-300">Lock</span>
                    </button>

                    {/* 4. Reset Demo */}
                    <button
                      type="button"
                      role="menuitem"
                      disabled={resettingDemo}
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        void handleResetDemo();
                      }}
                      className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left hover:bg-rose-500/10 disabled:opacity-50 transition-colors"
                    >
                      <div>
                        <span className="block text-xs font-bold text-rose-200">
                          {resettingDemo ? 'Resetting Demo...' : 'Reset Demo'}
                        </span>
                        <span className="block text-[10px] text-purple-300/70">
                          Clear tabs, 86s &amp; test tickets
                        </span>
                      </div>
                    </button>
                  </div>
                )}
              </div>
            </header>

            {/* Incoming Silent Table Pager Floating High-Contrast Alert Banner */}
            {activeTablePage && (
              <div
                role="status"
                aria-live="assertive"
                className={`relative z-40 shrink-0 mx-3 mt-2 rounded-2xl border px-3.5 py-2.5 shadow-[0_12px_36px_rgba(0,0,0,0.68)] backdrop-blur-md flex items-center justify-between gap-2.5 ${
                  activeTablePage.kind === 'bill_out'
                    ? 'bg-amber-950/90 border-amber-400/60 shadow-[0_0_24px_rgba(245,158,11,0.22)]'
                    : activeTablePage.kind === 'ice_mixers'
                      ? 'bg-cyan-950/90 border-cyan-400/60 shadow-[0_0_24px_rgba(34,211,238,0.2)]'
                      : 'bg-velvet/95 border-purple-400/65 shadow-[0_0_24px_rgba(168,85,247,0.28)]'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center flex-wrap gap-1.5">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 animate-ping ${
                        activeTablePage.kind === 'bill_out'
                          ? 'bg-amber-300'
                          : activeTablePage.kind === 'ice_mixers'
                            ? 'bg-cyan-300'
                            : 'bg-fuchsia-300'
                      }`}
                    />
                    <span className="font-display font-extrabold text-xs text-white tracking-wide">
                      Booth {activeTablePage.table_code}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase tracking-wider border ${
                        activeTablePage.kind === 'bill_out'
                          ? 'bg-amber-400/20 border-amber-300/55 text-amber-100'
                          : activeTablePage.kind === 'ice_mixers'
                            ? 'bg-cyan-400/20 border-cyan-300/55 text-cyan-100'
                            : 'bg-purple-500/30 border-purple-300/55 text-purple-100'
                      }`}
                    >
                      {activeTablePage.label}
                    </span>
                    {visiblePendingTablePages.length > 1 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-white/10 text-[9px] font-bold text-white/85 tabular-nums">
                        +{visiblePendingTablePages.length - 1}
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-purple-100/85 truncate mt-0.5 tabular-nums">
                    {activeTablePage.guest_name} • Host: {activeTablePage.assigned_host} •{' '}
                    {Math.max(
                      0,
                      Math.floor((nowMs - new Date(activeTablePage.created_at).getTime()) / 1000)
                    )}
                    s ago
                  </p>
                </div>

                <button
                  type="button"
                  disabled={acknowledgingPageId === activeTablePage.id}
                  onClick={() => void handleAcknowledgeTablePage(activeTablePage)}
                  className="shrink-0 px-3 py-2 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-300 hover:brightness-110 active:scale-95 disabled:opacity-60 text-midnight font-display font-extrabold text-[11px] tracking-wide shadow-[0_4px_16px_rgba(52,211,153,0.35)] transition-all"
                >
                  {acknowledgingPageId === activeTablePage.id ? '...' : 'On My Way'}
                </button>
              </div>
            )}

            {/* Offline Queue Banner when cached tickets exist */}
            {pendingOfflineCount > 0 && (
              <div className="relative z-20 shrink-0 px-3.5 py-1.5 bg-amber-500/15 border-b border-amber-400/30 flex items-center justify-between gap-2 text-[11px] text-amber-200">
                <span className="font-semibold">
                  {pendingOfflineCount} ticket{pendingOfflineCount > 1 ? 's' : ''} cached in
                  IndexedDB
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (simulateOffline) {
                      setSimulateOffline(false);
                      showToast('Reconnecting & flushing IndexedDB queue...', 'success');
                    } else {
                      void flushQueue();
                    }
                  }}
                  className="px-2 py-0.5 rounded-md bg-amber-400/25 border border-amber-300/40 font-bold text-[10px] text-amber-100"
                >
                  {simulateOffline ? 'Reconnect & Sync' : 'Retry Now'}
                </button>
              </div>
            )}

            {/* =============================================================== */}
            {/* TAB 1: ORDER ENTRY (VIP TABLES + CATALOG + CART DRAWER)         */}
            {/* =============================================================== */}
            {activeTab === 'order' && (
              <div className="relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden">
                {/* VIP Table Selector with Min-Spend Progress Bars + Double-Tap Tab Trigger */}
                <div className="shrink-0 px-3.5 pt-2.5 pb-2 border-b border-purple-500/15 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] uppercase tracking-wider font-bold text-purple-300/80">
                      VIP Tables • <span className="normal-case text-purple-300/65">Double-tap booth for tab</span>
                    </span>
                    <span className="text-[11px] font-bold text-white tabular-nums shrink-0">
                      <span className="text-purple-300">
                        {formatPhpCurrency(activeTable.currentSpendPhp)}
                      </span>{' '}
                      / {formatPhpCurrency(activeTable.minSpendPhp)}
                    </span>
                  </div>

                  {/* Active Booth Compact Tab Action Strip (Zero Clutter) */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[10px] font-bold text-purple-200/85 truncate">
                        Booth {activeTable.code} • {activeTable.guestName}
                      </span>
                      {activeTable.pendingCompCount > 0 && !settledTabs[activeTable.code] && (
                        <span className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/45 text-[9px] font-extrabold text-amber-200">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-300 animate-pulse" />
                          Pending Owner Approval
                        </span>
                      )}
                      {activeTable.approvedCompPhp > 0 && activeTable.pendingCompCount === 0 && (
                        <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-[9px] font-bold text-emerald-200 tabular-nums">
                          -{formatPhpCurrency(activeTable.approvedCompPhp)} Comp
                        </span>
                      )}
                    </div>

                    {!settledTabs[activeTable.code] && (
                      <button
                        type="button"
                        onClick={() =>
                          setCompModalState({
                            open: true,
                            tableCode: activeTable.code,
                            allowTablePicker: false,
                          })
                        }
                        className={`shrink-0 px-2.5 py-1 rounded-lg border text-[10px] font-bold transition-all active:scale-95 ${
                          ownerUnlocked
                            ? 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/45 text-amber-200'
                            : 'bg-midnight/85 hover:bg-velvet border-purple-500/30 text-purple-200'
                        }`}
                      >
                        {ownerUnlocked ? 'Comp / Discount' : 'Request Comp / Discount'}
                      </button>
                    )}
                  </div>

                  <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
                    {tablesWithLiveSpend.map((table) => {
                      const selected = table.code === selectedTableId;
                      const met = table.pct >= 100;
                      const isSettled = Boolean(settledTabs[table.code]);
                      const hasPendingComp = !isSettled && table.pendingCompCount > 0;
                      return (
                        <button
                          key={table.code}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => handleBoothPillTap(table.code)}
                          onDoubleClick={(e) => {
                            e.preventDefault();
                            setSelectedTableId(table.code);
                            setCustomerTabTableCode(table.code);
                          }}
                          style={{ touchAction: 'manipulation' }}
                          className={`shrink-0 w-[114px] rounded-2xl p-2 border text-left transition-all select-none ${
                            isSettled
                              ? selected
                                ? 'bg-emerald-950/60 border-emerald-400 shadow-[0_0_16px_rgba(16,185,129,0.28)]'
                                : 'bg-emerald-950/35 border-emerald-500/35 hover:border-emerald-400/60'
                              : selected
                                ? 'bg-purple-600/30 border-purple-400 shadow-[0_0_16px_rgba(168,85,247,0.28)]'
                                : hasPendingComp
                                  ? 'bg-plum/85 border-amber-400/40 hover:border-amber-300/65'
                                  : 'bg-plum/85 border-purple-500/20 hover:border-purple-400/40'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-display font-extrabold text-xs text-white flex items-center gap-1">
                              <span>{table.code}</span>
                              {selected && !isSettled && (
                                <svg
                                  className="w-3 h-3 text-purple-200/90"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2.2"
                                  viewBox="0 0 24 24"
                                  aria-hidden="true"
                                >
                                  <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    d="M9 12h6m-6 4h6m2 5l-3-2-3 2-3-2-3 2V5a2 2 0 012-2h10a2 2 0 012 2v16z"
                                  />
                                </svg>
                              )}
                            </span>
                            {isSettled ? (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/25 text-[8px] font-extrabold uppercase text-emerald-200">
                                Settled
                              </span>
                            ) : hasPendingComp ? (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-[8px] font-extrabold uppercase text-amber-200">
                                Pending
                              </span>
                            ) : (
                              <span
                                className={`text-[9px] font-extrabold tabular-nums ${
                                  met ? 'text-emerald-300' : 'text-purple-300/80'
                                }`}
                              >
                                {table.pct}%
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-purple-200/75 truncate mt-0.5">
                            {table.guestName}
                          </p>
                          <div className="mt-1.5 w-full h-1.5 rounded-full bg-midnight overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                isSettled || met
                                  ? 'bg-gradient-to-r from-emerald-400 to-teal-300'
                                  : 'bg-gradient-to-r from-violet-500 to-fuchsia-500'
                              }`}
                              style={{ width: `${isSettled ? 100 : table.pct}%` }}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Category Filter Pills */}
                <div className="shrink-0 px-3.5 py-2 flex items-center gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'All Menu' },
                      { id: 'bottle', label: 'VIP Bottles' },
                      { id: 'mixer', label: 'Mixers' },
                      { id: 'chaser', label: 'Chasers' },
                    ] as const
                  ).map((cat) => {
                    const active = selectedCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSelectedCategory(cat.id)}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all ${
                          active
                            ? 'bg-purple-500 text-white shadow'
                            : 'bg-plum border border-purple-500/20 text-purple-300/80 hover:text-white'
                        }`}
                      >
                        {cat.label}
                      </button>
                    );
                  })}
                </div>

                {/* One-Tap Catalog Grid (Unified dark-studio photography for all bottles, mixers & chasers) */}
                <div className="flex-1 min-h-0 overflow-y-auto thin-scroll px-3.5 pb-4 grid grid-cols-2 gap-2 content-start">
                  {filteredCatalog.map((item) => {
                    const qty = cart[item.sku_id] ?? 0;
                    const isOutOfStock = Boolean(outOfStockSkus[item.sku_id]);
                    const showProductPhoto = Boolean(
                      item.imageUrl && !failedImageSkus[item.sku_id]
                    );

                    return (
                      <button
                        key={item.sku_id}
                        type="button"
                        disabled={isOutOfStock}
                        aria-disabled={isOutOfStock}
                        onClick={() => adjustCart(item.sku_id, 1)}
                        className={`group relative overflow-hidden rounded-2xl p-3 border text-left transition-all flex flex-col justify-between ${
                          showProductPhoto ? 'min-h-[112px] bg-[#090514]' : 'min-h-[88px] bg-plum/85'
                        } ${
                          isOutOfStock
                            ? 'cursor-not-allowed border-rose-500/40 opacity-65'
                            : qty > 0
                              ? 'active:scale-[0.98] border-purple-400 shadow-[0_0_18px_rgba(168,85,247,0.35)]'
                              : 'active:scale-[0.98] border-purple-500/20 hover:border-purple-400/45'
                        }`}
                      >
                        {/* Studio Product Photography Background + Legibility Gradient Scrim */}
                        {showProductPhoto && (
                          <>
                            <img
                              src={item.imageUrl}
                              alt=""
                              aria-hidden="true"
                              loading="eager"
                              onError={() =>
                                setFailedImageSkus((prev) => ({ ...prev, [item.sku_id]: true }))
                              }
                              className={`pointer-events-none select-none absolute inset-y-0 right-0 h-full w-[66%] object-contain object-right-bottom transition-transform duration-300 ease-out ${
                                isOutOfStock
                                  ? 'opacity-35 grayscale'
                                  : 'opacity-95 group-hover:scale-105 group-active:scale-105'
                              }`}
                            />
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-0"
                              style={{
                                background: isOutOfStock
                                  ? 'linear-gradient(135deg, rgba(24, 8, 22, 0.92) 35%, rgba(24, 8, 22, 0.72) 100%)'
                                  : 'linear-gradient(135deg, rgba(18, 12, 32, 0.92) 35%, rgba(18, 12, 32, 0.45) 100%)',
                              }}
                            />
                          </>
                        )}

                        <div className="relative z-10 flex items-start justify-between gap-1">
                          <span
                            className={`font-display font-bold text-xs leading-snug drop-shadow-[0_1px_6px_rgba(7,4,15,0.95)] pr-1 ${
                              isOutOfStock ? 'text-rose-200/80 line-through' : 'text-white'
                            }`}
                          >
                            {item.shortName}
                          </span>
                          {!isOutOfStock && qty > 0 && (
                            <span className="shrink-0 min-w-[20px] h-5 px-1.5 rounded-full bg-purple-400 text-midnight font-extrabold text-[10px] flex items-center justify-center tabular-nums shadow">
                              {qty}
                            </span>
                          )}
                        </div>
                        <div className="relative z-10 mt-2 flex items-center justify-between gap-1">
                          {isOutOfStock ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-rose-600/90 border border-rose-300/60 text-[9px] font-extrabold tracking-wider uppercase text-white shadow">
                              86&apos;D / SOLD OUT
                            </span>
                          ) : (
                            <>
                              <span className="font-display font-extrabold text-xs text-purple-100 tabular-nums drop-shadow-[0_1px_6px_rgba(7,4,15,0.95)]">
                                {formatPhpCurrency(item.unit_price_php)}
                              </span>
                              {item.badge && (
                                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-midnight/85 text-purple-200 border border-purple-400/35 truncate backdrop-blur-sm">
                                  {item.badge}
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Pinned Compact Cart Action Bar */}
                {cartCount > 0 && (
                  <div className="shrink-0 px-3.5 py-2.5 border-t border-purple-500/20 bg-plum/95 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCartOpen(true)}
                      className="flex-1 py-3 px-3.5 rounded-2xl bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-600 text-white font-display font-bold text-xs flex items-center justify-between violet-glow-btn active:scale-[0.99] transition-all"
                    >
                      <span>
                        {activeTable.code} • {cartCount} item{cartCount > 1 ? 's' : ''}
                      </span>
                      <span className="tabular-nums">
                        {formatPhpCurrency(cartTotalPhp)} • Review &amp; Send →
                      </span>
                    </button>
                  </div>
                )}

                {/* Slide-Up Cart Drawer */}
                {cartOpen && (
                  <>
                    <div
                      onClick={() => setCartOpen(false)}
                      className="absolute inset-0 z-30 bg-black/65 backdrop-blur-[2px]"
                      aria-hidden="true"
                    />
                    <div className="absolute bottom-0 inset-x-0 z-40 glass-plum rounded-t-3xl p-4 pb-5 shadow-[0_-16px_40px_rgba(0,0,0,0.85)] max-h-[82%] flex flex-col gap-3">
                      <div className="w-10 h-1 rounded-full bg-purple-400/30 mx-auto" />
                      <div className="flex items-center justify-between">
                        <div>
                          <h2 className="font-display font-extrabold text-base text-white">
                            {activeTable.name} Ticket
                          </h2>
                          <p className="text-[11px] text-purple-300/75">
                            {activeTable.guestName} •{' '}
                            {isOnline ? 'Instant Bar Dispatch' : 'Offline IndexedDB Queue'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setCartOpen(false)}
                          className="px-2.5 py-1 rounded-lg bg-white/5 text-xs text-purple-200 font-bold"
                        >
                          Close
                        </button>
                      </div>

                      <div className="flex-1 min-h-0 overflow-y-auto thin-scroll space-y-2">
                        {cartItems.map((item) => (
                          <div
                            key={item.sku_id}
                            className="flex items-center justify-between rounded-xl bg-midnight/85 border border-purple-500/20 px-3 py-2"
                          >
                            <div className="min-w-0 pr-2">
                              <p className="text-xs font-bold text-white truncate">{item.name}</p>
                              <p className="text-[11px] text-purple-300 tabular-nums">
                                {formatPhpCurrency(item.unit_price_php * item.qty)}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                aria-label={`Decrease ${item.name}`}
                                onClick={() => adjustCart(item.sku_id, -1)}
                                className="w-7 h-7 rounded-lg bg-plum border border-purple-500/30 text-white font-bold text-sm"
                              >
                                -
                              </button>
                              <span className="w-4 text-center text-xs font-extrabold text-white tabular-nums">
                                {item.qty}
                              </span>
                              <button
                                type="button"
                                aria-label={`Increase ${item.name}`}
                                onClick={() => adjustCart(item.sku_id, 1)}
                                className="w-7 h-7 rounded-lg bg-purple-600/35 border border-purple-400/40 text-purple-100 font-bold text-sm"
                              >
                                +
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Quick Bar Notes */}
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap gap-1.5">
                          {QUICK_NOTES.map((chip) => (
                            <button
                              key={chip}
                              type="button"
                              onClick={() =>
                                setOrderNotes((prev) =>
                                  prev.includes(chip) ? prev : prev ? `${prev}, ${chip}` : chip
                                )
                              }
                              className="px-2 py-1 rounded-lg bg-velvet border border-purple-500/25 text-[10px] font-semibold text-purple-200 hover:border-purple-400"
                            >
                              + {chip}
                            </button>
                          ))}
                        </div>
                        <input
                          type="text"
                          value={orderNotes}
                          onChange={(e) => setOrderNotes(e.target.value)}
                          placeholder="Optional bar prep note (sparklers, glasses...)"
                          className="w-full px-3 py-2 rounded-xl bg-midnight border border-purple-500/25 text-xs text-white placeholder-purple-400/45"
                        />
                      </div>

                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleSendToBar()}
                        className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-600 hover:brightness-110 active:scale-[0.99] disabled:opacity-60 text-white font-display font-extrabold text-sm tracking-wide violet-glow-btn"
                      >
                        {submitting
                          ? 'Dispatching...'
                          : isOnline
                            ? `Send to Bar • ${formatPhpCurrency(cartTotalPhp)}`
                            : `Cache Offline • ${formatPhpCurrency(cartTotalPhp)}`}
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* =============================================================== */}
            {/* TAB 2: LIVE TICKET STATUS, PICKUP READY & 8-SEC MANUAL OVERRIDE */}
            {/* =============================================================== */}
            {activeTab === 'tickets' && (
              <div className="relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden">
                <div className="shrink-0 px-3.5 py-2.5 border-b border-purple-500/15 grid grid-cols-3 gap-2 tabular-nums">
                  <div className="rounded-xl bg-plum/90 border border-purple-500/20 px-2.5 py-1.5">
                    <span className="text-[9px] uppercase text-purple-300/70 block">Sent</span>
                    <span className="font-display font-extrabold text-sm text-purple-200">
                      {activeSentCount}
                    </span>
                  </div>
                  <div className="rounded-xl bg-plum/90 border border-emerald-500/30 px-2.5 py-1.5">
                    <span className="text-[9px] uppercase text-emerald-300/80 block">
                      Ready at Bar
                    </span>
                    <span className="font-display font-extrabold text-sm text-emerald-300">
                      {readyAtBarCount}
                    </span>
                  </div>
                  <div className="rounded-xl bg-plum/90 border border-amber-500/25 px-2.5 py-1.5">
                    <span className="text-[9px] uppercase text-amber-300/80 block">Cached IDB</span>
                    <span className="font-display font-extrabold text-sm text-amber-300">
                      {cachedCount}
                    </span>
                  </div>
                </div>

                {/* Compact Active Booth Comp / Discount Action Strip in Tickets Tab */}
                {!settledTabs[activeTable.code] && (
                  <div className="shrink-0 px-3.5 py-2 border-b border-purple-500/15 bg-plum/45 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[10px] font-bold text-purple-200/90 truncate">
                        Booth {activeTable.code} Tab
                      </span>
                      {activeTable.pendingCompCount > 0 && (
                        <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/45 text-[9px] font-extrabold text-amber-200">
                          Pending Owner Approval
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setCompModalState({
                          open: true,
                          tableCode: activeTable.code,
                          allowTablePicker: false,
                        })
                      }
                      className={`shrink-0 px-2.5 py-1 rounded-lg border text-[10px] font-bold transition-all active:scale-95 ${
                        ownerUnlocked
                          ? 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/45 text-amber-200'
                          : 'bg-midnight/85 hover:bg-velvet border-purple-500/30 text-purple-200'
                      }`}
                    >
                      {ownerUnlocked ? 'Comp / Discount' : 'Request Comp / Discount'}
                    </button>
                  </div>
                )}

                <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-3.5 space-y-2.5">
                  {ticketsNewestFirst.length === 0 ? (
                    <div className="rounded-3xl border border-dashed border-purple-500/30 bg-plum/50 p-8 text-center space-y-2">
                      <p className="font-display font-bold text-sm text-white">
                        No Drink Tickets Yet
                      </p>
                      <p className="text-xs text-purple-300/75">
                        Select a VIP booth and tap bottles in the Order tab. Toggle Offline in the
                        header to demo IndexedDB caching &amp; the 8-second manual override.
                      </p>
                    </div>
                  ) : (
                    ticketsNewestFirst.map((ticket) => {
                      const elapsedSec = Math.max(
                        0,
                        Math.floor((nowMs - new Date(ticket.created_at).getTime()) / 1000)
                      );
                      const isCached = ticket.status === 'cached';
                      const showTimeoutOverride = isCached && elapsedSec >= 8;
                      const isSent = ticket.status === 'sent' || ticket.status === 'pending';
                      const isPreparing =
                        ticket.status === 'preparing' || ticket.status === 'making';
                      const isReadyAtBar = isPickupReadyStatus(ticket.status);
                      const isPickedUp = ticket.status === 'picked_up';
                      const isDelivered = ticket.status === 'delivered';
                      const isSettled =
                        ticket.status === 'settled' ||
                        ticket.status === 'paid' ||
                        ticket.status === 'closed';
                      const isManual = isManualOverrideStatus(ticket.status);
                      const isBarLegacy = ticket.status === 'fulfilled_bar';

                      return (
                        <article
                          key={ticket.idempotency_key}
                          onClick={() => setSelectedTicketKey(ticket.idempotency_key)}
                          className={`relative overflow-hidden rounded-2xl p-3.5 cursor-pointer transition-all hover:brightness-110 active:scale-[0.99] ${
                            isReadyAtBar
                              ? 'bg-emerald-950/60 ready-card-glow'
                              : isPickedUp
                                ? 'bg-cyan-950/45 border border-cyan-400/50 shadow-[0_0_22px_rgba(34,211,238,0.16)]'
                                : isCached
                                  ? 'bg-amber-950/35 shadow-[0_0_20px_rgba(245,158,11,0.16),inset_0_0_18px_rgba(245,158,11,0.1)]'
                                  : isSent || isPreparing
                                    ? 'bg-plum/90 border border-purple-500/20'
                                    : isManual
                                      ? 'bg-zinc-900/70 border border-amber-500/20 opacity-85'
                                      : 'bg-emerald-950/25 border border-emerald-500/20 opacity-85'
                          }`}
                        >
                          <TicketBottleBackdrop items={ticket.items} />

                          <div className="relative z-10 space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-display font-extrabold text-sm text-white">
                                  Booth {ticket.table_id}
                                </span>
                                <span className="text-[10px] text-purple-300/75 tabular-nums">
                                  {elapsedSec}s ago
                                </span>
                              </div>
                              <p className="text-[10px] text-purple-300/70">
                                {ticket.staff_name} • {formatPhpCurrency(getTicketTotalPhp(ticket))}
                              </p>
                            </div>

                            {/* Status Pill */}
                            {isCached && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-[10px] font-extrabold text-amber-200 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />
                                Cached - Retrying
                              </span>
                            )}
                            {isSent && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-500/25 border border-purple-400/50 text-[10px] font-extrabold text-purple-100 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                                <span className="w-1.5 h-1.5 rounded-full bg-purple-400" />
                                Sent
                              </span>
                            )}
                            {isPreparing && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-fuchsia-500/25 border border-fuchsia-400/55 text-[10px] font-extrabold text-fuchsia-100 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                                <span className="w-1.5 h-1.5 rounded-full bg-fuchsia-300 animate-pulse" />
                                Pouring at Bar
                              </span>
                            )}
                            {isReadyAtBar && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-300/70 text-[10px] font-extrabold text-emerald-200 animate-pulse drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 animate-ping" />
                                Ready at Bar
                              </span>
                            )}
                            {isPickedUp && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-cyan-500/25 border border-cyan-300/70 text-[10px] font-extrabold text-cyan-100 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                                <span className="w-1.5 h-1.5 rounded-full bg-cyan-300 animate-pulse" />
                                Picked Up • On the Way
                              </span>
                            )}
                            {isDelivered && (
                              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/45 text-[10px] font-extrabold text-emerald-300 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                                Delivered
                              </span>
                            )}
                            {isSettled && (
                              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-400/55 text-[10px] font-extrabold text-emerald-200 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                                Tab Settled
                              </span>
                            )}
                            {isManual && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-[10px] font-extrabold text-amber-200 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                                Run Manually
                              </span>
                            )}
                            {isBarLegacy && (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-extrabold text-emerald-300 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                                Poured by Bar
                              </span>
                            )}
                          </div>

                          {/* Itemized List */}
                          <ul className="space-y-1 text-xs text-purple-100/95 border-t border-purple-500/15 pt-2">
                            {ticket.items.map((item) => (
                              <li key={item.sku_id} className="flex justify-between tabular-nums">
                                <span className="drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                                  <strong className="text-purple-300">{item.qty}×</strong>{' '}
                                  {item.name}
                                </span>
                                <span className="font-semibold text-purple-100 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                                  {formatPhpCurrency(item.qty * item.unit_price_php)}
                                </span>
                              </li>
                            ))}
                          </ul>

                          {ticket.notes && (
                            <p className="text-[11px] text-purple-200/80 bg-midnight/70 rounded-lg px-2.5 py-1 border border-purple-500/20">
                              Note: {ticket.notes}
                            </p>
                          )}

                          {/* 8-Second Offline Delay Manual Deduplication Override */}
                          {isCached && !showTimeoutOverride && (
                            <div className="space-y-1">
                              <div className="flex justify-between text-[10px] text-amber-200/85 tabular-nums">
                                <span>Waiting for Wi-Fi sync...</span>
                                <span>Manual override in {Math.max(0, 8 - elapsedSec)}s</span>
                              </div>
                              <div className="w-full h-1.5 rounded-full bg-midnight overflow-hidden">
                                <div
                                  className="h-full bg-amber-400 transition-all duration-500"
                                  style={{ width: `${Math.min(100, (elapsedSec / 8) * 100)}%` }}
                                />
                              </div>
                            </div>
                          )}

                          {showTimeoutOverride && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleManualOverride(ticket);
                              }}
                              className="w-full py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-midnight font-display font-extrabold text-xs shadow-lg shadow-amber-500/25 transition-all"
                            >
                              Timeout? Run Manually &amp; Cancel Sync
                            </button>
                          )}

                          {isReadyAtBar && (
                            <button
                              type="button"
                              disabled={confirmingPickup}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleConfirmPickup(ticket);
                              }}
                              className="w-full py-2.5 px-3 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-midnight font-display font-extrabold text-xs shadow-lg shadow-cyan-500/25 transition-all"
                            >
                              Picked Up
                            </button>
                          )}

                          {isPickedUp && (
                            <button
                              type="button"
                              disabled={confirmingPickup}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleMarkDelivered(ticket);
                              }}
                              className="w-full py-2.5 px-3 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-midnight font-display font-extrabold text-xs shadow-lg shadow-emerald-500/25 transition-all"
                            >
                              Mark Delivered
                            </button>
                          )}

                          {isSent && (
                            <div className="flex flex-col gap-1.5">
                              {demoMode && staffNamesMatch(ticket.staff_name, staffName) && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void markReady(ticket.idempotency_key);
                                  }}
                                  className="w-full py-2 px-3 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-emerald-200 font-bold text-[11px] transition-colors"
                                >
                                  Demo: Simulate Bar Marked Ready (Test Pickup Alert)
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleManualOverride(ticket);
                                }}
                                className="w-full py-2 px-3 rounded-xl bg-white/5 hover:bg-amber-500/15 border border-amber-400/30 text-amber-200 font-bold text-[11px] transition-colors"
                              >
                                Running Manually? Alert Bar — Do Not Pour
                              </button>
                            </div>
                          )}
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* =============================================================== */}
            {/* TAB 3: PROMOTER ATTRIBUTION & COMMISSION TRACKER                */}
            {/* =============================================================== */}
            {activeTab === 'promoters' && (
              <div className="relative z-10 flex-1 min-h-0 overflow-y-auto thin-scroll p-3.5 space-y-3.5">
                {/* Link Generator Card */}
                <div className="rounded-2xl bg-plum/90 border border-purple-400/30 p-3.5 space-y-2.5">
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-purple-300 font-bold block">
                      Instant Attribution Link Generator
                    </span>
                    <h2 className="font-display font-extrabold text-sm text-white">
                      Share Tracked VIP Floorplan Link
                    </h2>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {INTERPOL_PROMOTERS.map((p) => {
                      const active = !customRef && selectedRef === p.ref_code;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setSelectedRef(p.ref_code);
                            setCustomRef('');
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all ${
                            active
                              ? 'bg-purple-500 text-white border-purple-300'
                              : 'bg-midnight border-purple-500/25 text-purple-300 hover:text-white'
                          }`}
                        >
                          ?ref={p.ref_code}
                        </button>
                      );
                    })}
                  </div>

                  <div>
                    <label
                      htmlFor="custom-promoter-ref"
                      className="block text-[10px] text-purple-300/75 mb-1"
                    >
                      Or custom promoter tag
                    </label>
                    <input
                      id="custom-promoter-ref"
                      type="text"
                      value={customRef}
                      onChange={(e) => setCustomRef(e.target.value)}
                      placeholder="e.g. nikki, cebu-vip"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      className="w-full px-3 py-2 rounded-xl bg-midnight border border-purple-500/25 text-xs text-white placeholder-purple-400/45"
                    />
                  </div>

                  <div className="rounded-xl bg-midnight border border-purple-500/25 p-2.5 flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-purple-200 truncate">
                      {generatedLink}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyPromoterLink()}
                      className="shrink-0 px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-[11px] font-bold transition-colors"
                    >
                      {copiedLink ? 'Copied!' : 'Copy'}
                    </button>
                  </div>
                  <span role="status" className="sr-only">
                    {liveCopyAnnouncement}
                  </span>
                </div>

                {/* Live Commission Leaderboard */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display font-bold text-xs text-white uppercase tracking-wider">
                      Tonight&apos;s Promoter Commissions
                    </h3>
                    <span className="text-[10px] text-purple-300">10% Auto-Cut</span>
                  </div>

                  {INTERPOL_PROMOTERS.map((p) => (
                    <div
                      key={p.id}
                      className="rounded-2xl bg-plum border border-purple-500/20 p-3 flex items-center justify-between"
                    >
                      <div>
                        <span className="font-bold text-xs text-white block">{p.full_name}</span>
                        <span className="font-mono text-[10px] text-purple-300/75">
                          ?ref={p.ref_code} • {p.tables_booked} booths
                        </span>
                      </div>
                      <div className="text-right tabular-nums">
                        <span className="font-bold text-xs text-white block">
                          {formatPhpCurrency(p.total_volume_php)}
                        </span>
                        <span className="text-[10px] font-bold text-emerald-300">
                          +{formatPhpCurrency(p.total_volume_php * p.commission_rate)} cut
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* =============================================================== */}
            {/* TAB 4: PIN-GATED OWNER / GM COMMAND CENTER                      */}
            {/* =============================================================== */}
            {activeTab === 'owner' && ownerUnlocked && (
              <OwnerDashboard
                tickets={tickets}
                tablesWithLiveSpend={tablesWithLiveSpend}
                settledTabs={settledTabs}
                outOfStockSkus={outOfStockSkus}
                customMinSpends={customMinSpends}
                recalledTicketKeys={recalledTicketKeys}
                attendanceRecords={attendanceRecords}
                compRequests={compRequests}
                nowMs={nowMs}
                zReadOpen={zReadOpen}
                onCloseZRead={() => setZReadOpen(false)}
                onToggleOutOfStock={handleToggleOutOfStock}
                onRestoreAllStock={handleRestoreAllStock}
                onAdjustBoothMinSpend={handleAdjustBoothMinSpend}
                onResetBoothMinSpends={handleResetBoothMinSpends}
                onToggleShiftOverride={handleToggleShiftOverride}
                onApproveCompRequest={handleApproveCompRequest}
                onDeclineCompRequest={handleDeclineCompRequest}
                onOpenDirectComp={() =>
                  setCompModalState({
                    open: true,
                    tableCode: activeTable.code,
                    allowTablePicker: true,
                  })
                }
                onInspectTicket={(key) => setSelectedTicketKey(key)}
              />
            )}

            {/* Bottom 4-Tab Staff & Owner Navigation */}
            <nav
              aria-label="Staff POS navigation"
              className="relative z-20 shrink-0 grid grid-cols-4 border-t border-purple-500/20 bg-plum"
            >
              {(
                [
                  { id: 'order', label: 'Order' },
                  {
                    id: 'tickets',
                    label: 'Tickets',
                    badge: activeSentCount + cachedCount + readyAtBarCount,
                  },
                  { id: 'promoters', label: 'Promoters' },
                  {
                    id: 'owner',
                    label: 'Owner',
                    isOwnerTab: true,
                    badge: pendingCompRequestsCount,
                  },
                ] as const
              ).map((tab) => {
                const active = activeTab === tab.id;
                const badgeCount = 'badge' in tab ? tab.badge : 0;
                const isOwnerTab = 'isOwnerTab' in tab && tab.isOwnerTab;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => {
                      if (isOwnerTab && !ownerUnlocked) {
                        setOwnerPinModalOpen(true);
                        return;
                      }
                      setActiveTab(tab.id);
                    }}
                    className={`py-2.5 px-1 text-[11px] border-t-2 flex items-center justify-center gap-1 transition-colors ${
                      active
                        ? isOwnerTab
                          ? 'font-bold text-amber-100 bg-amber-500/15 border-amber-300'
                          : 'font-bold text-white bg-purple-600/25 border-purple-400'
                        : isOwnerTab
                          ? 'font-semibold text-amber-200/75 hover:text-amber-100 border-transparent'
                          : 'font-semibold text-purple-300/70 hover:text-white border-transparent'
                    }`}
                  >
                    {isOwnerTab && (
                      <svg
                        className={`w-3.5 h-3.5 shrink-0 ${
                          ownerUnlocked ? 'text-amber-300' : 'text-amber-300/75'
                        }`}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.1"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z"
                        />
                        {ownerUnlocked && (
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M9.5 12l1.8 1.8 3.5-3.8"
                          />
                        )}
                      </svg>
                    )}
                    <span className="truncate">{tab.label}</span>
                    {badgeCount > 0 && (
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[9px] font-extrabold tabular-nums ${
                          isOwnerTab
                            ? 'bg-amber-500/30 text-amber-200 border border-amber-400/40'
                            : readyAtBarCount > 0
                              ? 'bg-emerald-500/35 text-emerald-100'
                              : cachedCount > 0
                                ? 'bg-amber-500/30 text-amber-200'
                                : 'bg-purple-500/35 text-purple-100'
                        }`}
                      >
                        {badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* =============================================================== */}
            {/* FULL-SCREEN BORDERLESS EMERALD PICKUP ALERT OVERLAY (3s WASH)   */}
            {/* =============================================================== */}
            {activePickupTicket && (
              <div
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="pickup-alert-title"
                className="fixed sm:absolute inset-0 z-50 pickup-emerald-flash flex flex-col justify-between p-5 text-white overflow-y-auto"
              >
                {/* Dedicated pointer-events-none radial edge vignette layer */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none fixed inset-0 z-0"
                  style={{
                    boxShadow: 'inset 0 0 90px 24px rgba(16, 185, 129, 0.45)',
                    border: 'none',
                  }}
                />
                <div className="relative z-10 space-y-2 text-center pt-3">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-300/20 text-[11px] font-extrabold uppercase tracking-[0.24em] text-emerald-100 shadow-[0_0_18px_rgba(52,211,153,0.3)]">
                    <span className="w-2 h-2 rounded-full bg-emerald-200 animate-ping" />
                    BAR DISPATCH READY
                  </div>
                  <h2
                    id="pickup-alert-title"
                    className="font-display font-extrabold text-3xl tracking-tight text-white drop-shadow-[0_4px_20px_rgba(0,0,0,0.45)]"
                  >
                    PICKUP READY • {activePickupTicket.table_id}
                  </h2>
                  <p className="text-xs font-bold text-emerald-100/90 tabular-nums">
                    Server: {activePickupTicket.staff_name} • Prep Time:{' '}
                    {formatPrepElapsed(
                      activePickupTicket.created_at,
                      activePickupTicket.updated_at
                        ? new Date(activePickupTicket.updated_at).getTime()
                        : nowMs
                    )}
                  </p>
                </div>

                {/* Itemized Bottles & Mixers Ready for Runner */}
                <div className="relative z-10 my-4 rounded-3xl bg-black/45 backdrop-blur-md p-4 space-y-2.5 shadow-[inset_0_0_28px_rgba(52,211,153,0.18)]">
                  <span className="text-[10px] uppercase tracking-widest text-emerald-200 font-bold block">
                    Collect From Main VIP Bar
                  </span>
                  <ul className="space-y-2">
                    {activePickupTicket.items.map((item) => (
                      <li
                        key={item.sku_id}
                        className="flex items-center gap-2.5 text-sm font-bold text-white"
                      >
                        <span className="shrink-0 min-w-[32px] h-8 px-2 rounded-xl bg-emerald-400 text-midnight font-display font-extrabold text-sm flex items-center justify-center tabular-nums">
                          {item.qty}×
                        </span>
                        <span className="leading-snug">{item.name}</span>
                      </li>
                    ))}
                  </ul>
                  {activePickupTicket.notes && (
                    <p className="text-xs font-semibold text-emerald-100 bg-emerald-950/70 rounded-xl px-3 py-2">
                      Note: {activePickupTicket.notes}
                    </p>
                  )}
                </div>

                {/* Prominent Confirm Pickup Button */}
                <div className="relative z-10 space-y-2 pb-2">
                  <button
                    type="button"
                    disabled={confirmingPickup}
                    onClick={() => void handleConfirmPickup(activePickupTicket)}
                    className="w-full py-4 rounded-2xl bg-white hover:bg-emerald-50 active:scale-[0.98] disabled:opacity-60 text-emerald-950 font-display font-extrabold text-base tracking-wide shadow-[0_10px_30px_rgba(0,0,0,0.4)] transition-all"
                  >
                    {confirmingPickup ? 'Confirming Pickup...' : 'Picked Up'}
                  </button>
                  {pickupAlertQueue.length > 1 && (
                    <p className="text-center text-[11px] font-bold text-emerald-100/85">
                      +{pickupAlertQueue.length - 1} more order ready after this
                    </p>
                  )}
                </div>
              </div>
            )}
            {/* CUSTOMER TAB & SETTLEMENT MODAL (GCASH / CASH) */}
            <CustomerTabModal
              table={activeCustomerTabTable}
              tickets={tickets}
              settledRecord={
                customerTabTableCode ? settledTabs[customerTabTableCode] || null : null
              }
              compRequests={compRequests}
              isOwnerMode={ownerUnlocked}
              onOpenCompDiscount={(tableCode) => {
                setCustomerTabTableCode(null);
                setCompModalState({ open: true, tableCode, allowTablePicker: false });
              }}
              onClose={() => setCustomerTabTableCode(null)}
              onConfirmSettlement={handleConfirmTabSettlement}
            />

            {/* COMP & DISCOUNT REQUEST / DIRECT GM APPLY MODAL */}
            <CompDiscountModal
              open={compModalState.open}
              initialTableCode={compModalState.tableCode}
              tables={tablesWithLiveSpend}
              tickets={tickets}
              isOwnerMode={ownerUnlocked}
              staffName={staffName}
              allowTablePicker={compModalState.allowTablePicker}
              onClose={() =>
                setCompModalState({ open: false, tableCode: null, allowTablePicker: false })
              }
              onSubmit={handleSubmitCompRequest}
            />

            {/* CENTERED WELCOME MODAL (WITH INTEGRATED CLOCK-IN WHEN OFF SHIFT) */}
            <StaffWelcomeModal
              open={welcomeModalOpen}
              staffName={staffName}
              isOwner={isOwnerView}
              record={activeAttendance}
              onClose={() => setWelcomeModalOpen(false)}
              onClockIn={handleClockIn}
            />

            {/* GEOFENCED SHIFT CLOCK IN / CLOCK OUT MODAL */}
            <ShiftClockModal
              open={clockModalOpen}
              record={activeAttendance}
              nowMs={nowMs}
              onClose={() => setClockModalOpen(false)}
              onClockIn={handleClockIn}
              onClockOut={handleClockOut}
            />

            {/* OWNER 4-DIGIT PIN PAD MODAL (DEMO PIN: 1942) */}
            <OwnerPinModal
              open={ownerPinModalOpen}
              onClose={() => setOwnerPinModalOpen(false)}
              onUnlocked={() => {
                setOwnerUnlocked(true);
                setOwnerPinModalOpen(false);
                setActiveTab('owner');
                showToast('Owner Command Unlocked', 'success');
              }}
            />

            {/* EXPANDED TICKET DETAIL MODAL */}
            <TicketDetailModal
              ticket={selectedDetailTicket}
              tableSpentPhp={selectedDetailTableStats.spent}
              tableMinSpendPhp={selectedDetailTableStats.minSpend}
              nowMs={nowMs}
              busy={confirmingPickup}
              demoMode={demoMode}
              canSimBarReady={Boolean(
                selectedDetailTicket && staffNamesMatch(selectedDetailTicket.staff_name, staffName)
              )}
              onClose={() => setSelectedTicketKey(null)}
              onConfirmPickup={(t) => void handleConfirmPickup(t)}
              onMarkDelivered={(t) => void handleMarkDelivered(t)}
              onRunManually={(t) => void handleManualOverride(t)}
              onSimBarReady={(t) => void markReady(t.idempotency_key)}
            />
          </>
        )}
      </main>

      {/* CENTERED SHIFT COMPLETE SUMMARY MODAL (OVERLAYS LOCKED PIN SCREEN ON CLOCK OUT) */}
      <ShiftClockOutSummaryModal
        summary={clockOutSummary}
        onDone={() => setClockOutSummary(null)}
      />
    </>
  );
}
