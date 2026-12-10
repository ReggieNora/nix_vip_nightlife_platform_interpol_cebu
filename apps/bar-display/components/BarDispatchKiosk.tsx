'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  formatPhpCurrency,
  INTERPOL_VIP_TABLES,
  useLiveTickets,
  VIP_DRINK_CATALOG,
  type DrinkTicket,
} from '@nix/database';
import { INTERPOL_CEBU_BRAND, NIX_CAT_EMBLEM } from '@nix/ui';
import { IncomingBatchModal } from './IncomingBatchModal';
import { RecentlyClearedDrawer } from './RecentlyClearedDrawer';
import { TicketBottleBackdrop } from './TicketBottleBackdrop';
import { TicketDetailModal } from './TicketDetailModal';

const DEMO_SEED_TICKETS: DrinkTicket[] = [
  {
    id: 'seed-bar-01',
    idempotency_key: 'seed-idem-dj1-001',
    table_id: 'DJ1',
    staff_name: 'Marco (VIP Lead)',
    status: 'sent',
    notes: 'With Sparklers, Extra Ice',
    created_at: new Date(Date.now() - 95 * 1000).toISOString(),
    venue_id: INTERPOL_CEBU_BRAND.venueId,
    items: [
      { sku_id: 'dj-1942', name: 'Don Julio 1942 Añejo', qty: 1, unit_price_php: 18500 },
      { sku_id: 'chaser-calamansi', name: 'Calamansi, Lime & Salt Tray', qty: 2, unit_price_php: 250 },
      { sku_id: 'chaser-ice-sparkler', name: 'Extra Ice Bucket + 4 Sparklers', qty: 1, unit_price_php: 600 },
    ],
  },
  {
    id: 'seed-bar-02',
    idempotency_key: 'seed-idem-v4-002',
    table_id: 'V4',
    staff_name: 'Bea (Runner)',
    status: 'sent',
    notes: 'Chilled Glasses',
    created_at: new Date(Date.now() - 32 * 1000).toISOString(),
    venue_id: INTERPOL_CEBU_BRAND.venueId,
    items: [
      { sku_id: 'greygoose-750', name: 'Grey Goose Vodka (750ml)', qty: 1, unit_price_php: 6500 },
      { sku_id: 'mixer-cranberry', name: 'Cranberry Juice Pitcher', qty: 2, unit_price_php: 450 },
      { sku_id: 'mixer-redbull-4', name: 'Red Bull Energy (4-Pack)', qty: 1, unit_price_php: 720 },
    ],
  },
];

const DEMO_TABLES = ['V1', 'V3', 'V4', 'V5', 'DJ1', 'DJ2', 'H1'];
const DEMO_SERVERS = ['Marco (VIP Lead)', 'Bea (Runner)', 'Ken (Floor)'];

function formatElapsed(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatAckTime(iso?: string): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString('en-PH', {
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function isManualOverrideStatus(status: DrinkTicket['status']): boolean {
  return status === 'fulfilled_manual' || status === 'manual_override';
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

/**
 * Unlocks & plays a crisp Web Audio API two-tone alert chime for incoming VIP bar orders.
 */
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
      { freq: 880, start: 0, duration: 0.24 }, // A5
      { freq: 1174.66, start: 0.14, duration: 0.34 }, // D6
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

export function BarDispatchKiosk() {
  const {
    tickets,
    demoMode,
    supabaseSyncStatus,
    demoZeroBaseSpend,
    hydrated,
    submit,
    markPreparing,
    markReady,
    fulfillManually,
    recallTicket,
    resetDemoSession,
  } = useLiveTickets({
    venueId: INTERPOL_CEBU_BRAND.venueId,
    seedDemoTickets: DEMO_SEED_TICKETS,
    pollIntervalMs: 2000,
  });

  const [soundEnabled, setSoundEnabled] = useState(true);
  // Queue of unacknowledged incoming `sent` idempotency_keys held in the center modal until "On It"
  const [unacknowledgedIds, setUnacknowledgedIds] = useState<string[]>([]);
  // Timestamp when each ticket was acknowledged into "In Prep"
  const [acknowledgedAtMap, setAcknowledgedAtMap] = useState<Record<string, string>>({});
  const [selectedTicketKey, setSelectedTicketKey] = useState<string | null>(null);
  const [clearedDrawerOpen, setClearedDrawerOpen] = useState(false);
  const [resetToast, setResetToast] = useState('');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  // Tracks tickets in manual override alert state: idempotency_key -> dismiss timestamp (ms)
  const [manualFlashUntil, setManualFlashUntil] = useState<Record<string, number>>({});
  const [dismissedManualKeys, setDismissedManualKeys] = useState<Record<string, true>>({});

  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const headerMenuRef = useRef<HTMLDivElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const seenSentKeysRef = useRef<Set<string>>(new Set());
  const seenManualKeysRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef(false);

  // Close bar header utility menu on outside click or Escape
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

  // 500ms ticker for crisp elapsed timers and 5-second manual-override auto-dismiss
  useEffect(() => {
    const id = setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      setManualFlashUntil((prev) => {
        let changed = false;
        const next: Record<string, number> = {};
        const newlyDismissed: string[] = [];
        for (const [key, expiresAt] of Object.entries(prev)) {
          if (expiresAt <= now) {
            changed = true;
            newlyDismissed.push(key);
          } else {
            next[key] = expiresAt;
          }
        }
        if (newlyDismissed.length > 0) {
          setDismissedManualKeys((old) => {
            const copy = { ...old };
            for (const k of newlyDismissed) copy[k] = true;
            return copy;
          });
        }
        return changed ? next : prev;
      });
    }, 500);
    return () => clearInterval(id);
  }, []);

  // Detect newly arrived `sent` tickets (enqueue into unacknowledged batch modal + chime) & manual overrides
  useEffect(() => {
    if (!hydrated) return;

    if (!initializedRef.current) {
      initializedRef.current = true;
      const initialAck: Record<string, string> = {};
      for (const t of tickets) {
        if (t.status === 'sent' || t.status === 'preparing' || t.status === 'making') {
          seenSentKeysRef.current.add(t.idempotency_key);
          initialAck[t.idempotency_key] = t.updated_at || t.created_at;
        }
        if (isManualOverrideStatus(t.status)) {
          seenManualKeysRef.current.add(t.idempotency_key);
          setDismissedManualKeys((prev) => ({ ...prev, [t.idempotency_key]: true }));
        }
      }
      if (Object.keys(initialAck).length > 0) {
        setAcknowledgedAtMap((prev) => ({ ...initialAck, ...prev }));
      }
      return;
    }

    const newlyInsertedSentKeys: string[] = [];
    const newManualKeys: string[] = [];

    for (const t of tickets) {
      if (t.status === 'sent' && !seenSentKeysRef.current.has(t.idempotency_key)) {
        seenSentKeysRef.current.add(t.idempotency_key);
        newlyInsertedSentKeys.push(t.idempotency_key);
      }

      if (isManualOverrideStatus(t.status) && !seenManualKeysRef.current.has(t.idempotency_key)) {
        seenManualKeysRef.current.add(t.idempotency_key);
        newManualKeys.push(t.idempotency_key);
      }
    }

    if (newlyInsertedSentKeys.length > 0) {
      setUnacknowledgedIds((prev) => [
        ...prev,
        ...newlyInsertedSentKeys.filter((k) => !prev.includes(k)),
      ]);
      if (soundEnabled) {
        playDispatchChime(audioCtxRef);
      }
    }

    // Prune any ticket from unacknowledgedIds if it already moved out of `sent` (e.g. manual override)
    setUnacknowledgedIds((prev) => {
      const stillSent = prev.filter((key) => {
        const match = tickets.find((t) => t.idempotency_key === key);
        return Boolean(match && match.status === 'sent');
      });
      return stillSent.length === prev.length ? prev : stillSent;
    });

    if (newManualKeys.length > 0) {
      const expiresAt = Date.now() + 5000;
      setManualFlashUntil((prev) => {
        const next = { ...prev };
        for (const key of newManualKeys) {
          next[key] = expiresAt;
        }
        return next;
      });
    }
  }, [hydrated, soundEnabled, tickets]);

  // Live array of unacknowledged incoming `sent` tickets held for the batched "On It" modal
  const unacknowledgedTickets = useMemo(() => {
    const idSet = new Set(unacknowledgedIds);
    return tickets
      .filter((t) => t.status === 'sent' && idSet.has(t.idempotency_key))
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
  }, [tickets, unacknowledgedIds]);

  const unacknowledgedKeySet = useMemo(
    () => new Set(unacknowledgedTickets.map((t) => t.idempotency_key)),
    [unacknowledgedTickets]
  );

  // Repeat the Web Audio alert chime continuously while unacknowledgedTickets.length > 0
  useEffect(() => {
    if (unacknowledgedTickets.length === 0 || !soundEnabled) return;
    const repeatChimeId = setInterval(() => {
      playDispatchChime(audioCtxRef);
    }, 3500);
    return () => clearInterval(repeatChimeId);
  }, [soundEnabled, unacknowledgedTickets.length]);

  // Active Dispatch grid: acknowledged `sent` / `preparing` tickets + 5-second manual-override alerts
  const visibleQueue = useMemo(() => {
    return tickets
      .filter((t) => {
        if (t.status === 'preparing' || t.status === 'making') {
          return true;
        }
        if (t.status === 'sent') {
          return !unacknowledgedKeySet.has(t.idempotency_key);
        }
        if (isManualOverrideStatus(t.status)) {
          const expiresAt = manualFlashUntil[t.idempotency_key];
          return Boolean(expiresAt && expiresAt > nowMs && !dismissedManualKeys[t.idempotency_key]);
        }
        return false;
      })
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
  }, [dismissedManualKeys, manualFlashUntil, nowMs, tickets, unacknowledgedKeySet]);

  const completedBarCount = useMemo(
    () => tickets.filter((t) => t.items.length > 0 && isBarCompletedStatus(t.status)).length,
    [tickets]
  );

  const manualOverrideCount = useMemo(
    () => tickets.filter((t) => isManualOverrideStatus(t.status)).length,
    [tickets]
  );

  const allClearedTickets = useMemo(
    () =>
      tickets
        .filter(
          (t) =>
            (t.items.length > 0 && isBarCompletedStatus(t.status)) ||
            isManualOverrideStatus(t.status)
        )
        .sort(
          (a, b) =>
            new Date(b.delivered_at || b.ready_at || b.updated_at || b.created_at).getTime() -
            new Date(a.delivered_at || a.ready_at || a.updated_at || a.created_at).getTime()
        ),
    [tickets]
  );

  // "On It" batch acknowledgment: stops strobe & chime, closes modal, advances status -> 'preparing' in Supabase
  const handleAcknowledgeBatch = useCallback(() => {
    const nowIso = new Date().toISOString();
    const toPrepare = [...unacknowledgedTickets];
    setAcknowledgedAtMap((prev) => {
      const next = { ...prev };
      for (const ticket of toPrepare) {
        next[ticket.idempotency_key] = nowIso;
      }
      return next;
    });
    setUnacknowledgedIds([]);
    for (const ticket of toPrepare) {
      void markPreparing(ticket.idempotency_key);
    }
  }, [markPreparing, unacknowledgedTickets]);

  const handleMarkReady = useCallback(
    async (idempotencyKey: string) => {
      await markReady(idempotencyKey);
    },
    [markReady]
  );

  const handleRecallTicket = useCallback(
    async (ticket: DrinkTicket) => {
      seenManualKeysRef.current.delete(ticket.idempotency_key);
      // Mark as seen so recalled ticket drops straight back into In Prep active queue
      seenSentKeysRef.current.add(ticket.idempotency_key);
      setDismissedManualKeys((prev) => {
        if (!prev[ticket.idempotency_key]) return prev;
        const copy = { ...prev };
        delete copy[ticket.idempotency_key];
        return copy;
      });
      setAcknowledgedAtMap((prev) => ({
        ...prev,
        [ticket.idempotency_key]: new Date().toISOString(),
      }));
      await recallTicket(ticket.idempotency_key);
      setClearedDrawerOpen(false);
      setResetToast(`Booth ${ticket.table_id} recalled to active queue`);
      setTimeout(() => setResetToast(''), 2600);
    },
    [recallTicket]
  );

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    if (next) {
      playDispatchChime(audioCtxRef);
    }
  };

  // Creates a real mock incoming `sent` ticket that flows into the exact batched "On It" modal
  const handleSimulateIncoming = useCallback(async () => {
    setSoundEnabled(true);
    // Unlock Safari Web Audio on user gesture; the arrival effect plays the chime once
    if (typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        try {
          if (!audioCtxRef.current) audioCtxRef.current = new AudioCtx();
          if (audioCtxRef.current.state === 'suspended') void audioCtxRef.current.resume();
        } catch {
          // Ignore
        }
      }
    }

    const table = DEMO_TABLES[Math.floor(Math.random() * DEMO_TABLES.length)];
    const staff = DEMO_SERVERS[Math.floor(Math.random() * DEMO_SERVERS.length)];
    const bottle = VIP_DRINK_CATALOG[Math.floor(Math.random() * 6)];
    const mixer = VIP_DRINK_CATALOG[6 + Math.floor(Math.random() * 4)];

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

  const handleSimulateManualOverride = useCallback(async () => {
    const firstActiveSent = visibleQueue.find((t) => t.status === 'sent');
    if (!firstActiveSent) return;
    await fulfillManually(firstActiveSent.idempotency_key);
  }, [fulfillManually, visibleQueue]);

  const handleResetDemo = useCallback(async () => {
    await resetDemoSession();
    setUnacknowledgedIds([]);
    setAcknowledgedAtMap({});
    setManualFlashUntil({});
    setDismissedManualKeys({});
    setSelectedTicketKey(null);
    setClearedDrawerOpen(false);
    seenSentKeysRef.current.clear();
    seenManualKeysRef.current.clear();
    setResetToast('Demo VIP Patrons Reset');
    setTimeout(() => setResetToast(''), 2600);
  }, [resetDemoSession]);

  const selectedDetailTicket = useMemo(
    () =>
      selectedTicketKey
        ? tickets.find((t) => t.idempotency_key === selectedTicketKey) || null
        : null,
    [selectedTicketKey, tickets]
  );

  const selectedDetailTableStats = useMemo(() => {
    if (!selectedDetailTicket) return { spent: 0, minSpend: 15000 };
    const tableMeta = INTERPOL_VIP_TABLES.find((t) => t.code === selectedDetailTicket.table_id);
    const ticketSpend = tickets
      .filter((t) => t.table_id === selectedDetailTicket.table_id)
      .reduce(
        (sum, t) => sum + t.items.reduce((s, i) => s + i.qty * i.unit_price_php, 0),
        0
      );
    const baseSpend = demoZeroBaseSpend ? 0 : (tableMeta?.baseSpendPhp ?? 0);
    return {
      spent: baseSpend + ticketSpend,
      minSpend: tableMeta?.minSpendPhp ?? 15000,
    };
  }, [demoZeroBaseSpend, selectedDetailTicket, tickets]);

  return (
    <main className="relative h-[100dvh] w-full bg-midnight text-purple-50 flex flex-col overflow-hidden select-none">
      {/* Subtle Toast */}
      {resetToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-4 inset-x-0 z-50 flex justify-center pointer-events-none"
        >
          <span className="px-4 py-2 rounded-full bg-emerald-950/95 border border-emerald-400/50 text-emerald-200 text-xs font-bold shadow-xl">
            {resetToast}
          </span>
        </div>
      )}

      <div className="absolute top-0 inset-x-0 h-56 bg-gradient-to-b from-purple-900/30 via-fuchsia-950/10 to-transparent pointer-events-none" />
      <div className="absolute bottom-0 inset-x-0 h-32 bg-gradient-to-t from-purple-950/35 via-purple-900/10 to-transparent pointer-events-none" />

      {/* Centered Editorial INTERPOL / DISPATCH Header with Watermarked Nix Cat */}
      <header className="relative z-30 shrink-0 px-4 pt-3 pb-2.5 border-b border-purple-500/20 bg-plum/90 backdrop-blur-md">
        {/* Nix Black Cat Background Watermark (Centered behind INTERPOL / DISPATCH) */}
        <div
          className="absolute inset-x-0 top-0 h-[66px] flex items-center justify-center pointer-events-none select-none overflow-hidden"
          aria-hidden="true"
        >
          <svg
            className="w-24 sm:w-28 h-24 sm:h-28 text-purple-400 opacity-[0.26] drop-shadow-[0_0_14px_rgba(168,85,247,0.45)]"
            viewBox={NIX_CAT_EMBLEM.viewBox}
            fill="none"
          >
            <path
              d={NIX_CAT_EMBLEM.silhouettePath}
              fill="currentColor"
              stroke={NIX_CAT_EMBLEM.strokeColor}
              strokeWidth="1.1"
              strokeLinejoin="round"
            />
            <path d={NIX_CAT_EMBLEM.leftEyePath} fill={NIX_CAT_EMBLEM.eyeDarkFill} />
            <path d={NIX_CAT_EMBLEM.rightEyePath} fill={NIX_CAT_EMBLEM.eyeDarkFill} />
          </svg>
        </div>

        {/* Symmetrical Centered Editorial INTERPOL / DISPATCH Lockup + Subtle Live Metrics Line */}
        <div className="relative flex flex-col items-center justify-center text-center select-none px-12">
          <h1 className="font-display font-extrabold text-[18px] sm:text-[20px] tracking-[0.28em] text-white leading-none uppercase pl-[0.28em] drop-shadow-[0_2px_10px_rgba(7,4,15,0.95)]">
            INTERPOL
          </h1>
          <span className="text-[9px] sm:text-[10px] font-bold tracking-[0.36em] text-purple-200 uppercase mt-0.5 pl-[0.36em] drop-shadow-[0_1px_6px_rgba(7,4,15,0.95)]">
            DISPATCH
          </span>
          <p className="text-[10px] text-purple-300/80 font-semibold mt-1 tabular-nums drop-shadow-[0_1px_4px_rgba(7,4,15,0.9)]">
            In Prep: <span className="text-white">{visibleQueue.length}</span> • Ready:{' '}
            <span className="text-emerald-300">{completedBarCount}</span>
            {manualOverrideCount > 0 && (
              <>
                {' '}
                • Manual: <span className="text-amber-300">{manualOverrideCount}</span>
              </>
            )}
          </p>
        </div>

        {/* Floating Top-Right Clean Hamburger Utility Menu */}
        <div ref={headerMenuRef} className="absolute top-4 right-4 z-40">
          <button
            type="button"
            aria-label="Open bar kiosk menu"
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

          {/* Midnight-Purple Bar Utility Dropdown Menu */}
          {headerMenuOpen && (
            <div
              role="menu"
              aria-label="Bar kiosk utilities"
              className="absolute right-0 top-[calc(100%+8px)] z-50 w-[280px] rounded-2xl bg-plum/95 backdrop-blur-xl border border-purple-400/35 shadow-[0_20px_60px_rgba(0,0,0,0.88),0_0_28px_rgba(168,85,247,0.22)] overflow-hidden divide-y divide-purple-500/15"
            >
              {/* Connection Status & Shift Counts */}
              <div className="px-4 py-3 bg-midnight/45 space-y-2.5">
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
                  <span className="text-[10px] font-semibold text-purple-300/75 shrink-0">
                    {INTERPOL_CEBU_BRAND.city}
                  </span>
                </div>

                {supabaseSyncStatus === 'table_missing' && (
                  <p className="text-[10px] leading-snug text-rose-200/85 bg-rose-500/10 border border-rose-500/25 rounded-lg px-2 py-1.5">
                    Supabase <span className="font-mono font-semibold">drink_tickets</span> table
                    returned 404. Run{' '}
                    <span className="font-mono font-semibold">20261209_realtime_dispatch.sql</span>.
                  </p>
                )}

                <div className="grid grid-cols-3 gap-1.5 text-center tabular-nums">
                  <div className="rounded-lg bg-plum/85 border border-purple-500/20 py-1.5 px-1">
                    <span className="block text-[9px] uppercase text-purple-300/70 font-bold">
                      In Prep
                    </span>
                    <span className="block text-xs font-extrabold text-white">
                      {visibleQueue.length}
                    </span>
                  </div>
                  <div className="rounded-lg bg-plum/85 border border-emerald-500/20 py-1.5 px-1">
                    <span className="block text-[9px] uppercase text-emerald-300/75 font-bold">
                      Ready/Poured
                    </span>
                    <span className="block text-xs font-extrabold text-emerald-300">
                      {completedBarCount}
                    </span>
                  </div>
                  <div className="rounded-lg bg-plum/85 border border-amber-500/20 py-1.5 px-1">
                    <span className="block text-[9px] uppercase text-amber-300/75 font-bold">
                      Manual
                    </span>
                    <span className="block text-xs font-extrabold text-amber-300">
                      {manualOverrideCount}
                    </span>
                  </div>
                </div>
              </div>

              {/* Recently Cleared (N) */}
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
                  <span className="block text-xs font-bold text-white">Recently Cleared</span>
                  <span className="block text-[10px] text-purple-300/75">
                    Inspect history or recall orders
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-purple-500/35 border border-purple-400/40 text-[10px] font-extrabold text-white tabular-nums">
                  {allClearedTickets.length}
                </span>
              </button>

              {/* Chime Audio Toggle (Chime: ON / OFF) */}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  handleToggleSound();
                }}
                className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-white/5 transition-colors"
              >
                <div>
                  <span className="block text-xs font-bold text-white">
                    Chime: {soundEnabled ? 'ON' : 'OFF'}
                  </span>
                  <span className="block text-[10px] text-purple-300/75">
                    Unlock &amp; toggle bar alert chime
                  </span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full border text-[10px] font-extrabold ${
                    soundEnabled
                      ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                      : 'bg-white/5 border-purple-500/25 text-purple-300/70'
                  }`}
                >
                  {soundEnabled ? 'ON' : 'OFF'}
                </span>
              </button>

              {/* Test Strobe & Chime */}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setHeaderMenuOpen(false);
                  if (unacknowledgedTickets.length > 0) {
                    handleAcknowledgeBatch();
                  } else {
                    void handleSimulateIncoming();
                  }
                }}
                className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-cyan-500/10 transition-colors"
              >
                <div>
                  <span className="block text-xs font-bold text-cyan-200">
                    {unacknowledgedTickets.length > 0
                      ? 'Stop Test Strobe & Alert'
                      : 'Test Strobe & Chime'}
                  </span>
                  <span className="block text-[10px] text-purple-300/75">
                    {unacknowledgedTickets.length > 0
                      ? 'Silence active strobe & acknowledge batch'
                      : 'Trigger peripheral flash & On It modal'}
                  </span>
                </div>
              </button>

              {/* Demo Manual Override */}
              {demoMode && (
                <button
                  type="button"
                  role="menuitem"
                  disabled={!visibleQueue.some((t) => t.status === 'sent')}
                  onClick={() => {
                    setHeaderMenuOpen(false);
                    void handleSimulateManualOverride();
                  }}
                  className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-amber-500/10 disabled:opacity-40 transition-colors"
                >
                  <div>
                    <span className="block text-xs font-bold text-amber-200">
                      Test Manual Override
                    </span>
                    <span className="block text-[10px] text-purple-300/75">
                      Flash DO NOT POUR deduplication alert
                    </span>
                  </div>
                </button>
              )}

              {/* Reset Demo */}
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
                    Clear active queue &amp; test tickets
                  </span>
                </div>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Main Active Dispatch Grid (Dedicated exclusively to acknowledged In-Prep tickets) */}
      <section
        aria-label="Active bar dispatch queue"
        className="relative z-10 flex-1 min-h-0 overflow-y-auto thin-scroll p-5"
      >
        {visibleQueue.length === 0 ? (
          <div className="h-full min-h-[380px] flex flex-col items-center justify-center text-center px-6 py-10">
            {/* Borderless Ambient Glow + Custom Tilted Bottle & Empty Rocks Glass SVG */}
            <div className="relative flex items-center justify-center mb-4">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute w-44 h-28 rounded-full blur-2xl opacity-45"
                style={{
                  background:
                    'radial-gradient(circle, rgba(168, 85, 247, 0.55) 0%, rgba(192, 132, 252, 0.16) 55%, transparent 100%)',
                }}
              />
              <svg
                className="relative w-[130px] h-[90px] drop-shadow-[0_0_16px_rgba(168,85,247,0.35)]"
                viewBox="0 0 140 96"
                fill="none"
                aria-hidden="true"
              >
                {/* Subtle resting bar surface line */}
                <line
                  x1="14"
                  y1="83"
                  x2="128"
                  y2="83"
                  stroke="#A855F7"
                  strokeOpacity="0.28"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />

                {/* Tilted Luxury Spirit Bottle resting on its side */}
                <g
                  transform="translate(50 56) rotate(68)"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  {/* Bottle Silhouette */}
                  <path
                    d="M -4 -39 H 4 V -23 C 4 -17 13.5 -14 13.5 -6 V 27 C 13.5 30 11 32 8 32 H -8 C -11 32 -13.5 30 -13.5 27 V -6 C -13.5 -14 -4 -17 -4 -23 Z"
                    stroke="#C084FC"
                    strokeWidth="1.75"
                    fill="#A855F7"
                    fillOpacity="0.07"
                  />
                  {/* Neck Lip & Collar */}
                  <line x1="-5.2" y1="-39" x2="5.2" y2="-39" stroke="#C084FC" strokeWidth="1.75" />
                  <line
                    x1="-4"
                    y1="-33.5"
                    x2="4"
                    y2="-33.5"
                    stroke="#A855F7"
                    strokeWidth="1.5"
                    strokeOpacity="0.75"
                  />
                  {/* Minimalist Label Frame */}
                  <rect
                    x="-9"
                    y="-1"
                    width="18"
                    height="18"
                    rx="2.5"
                    stroke="#A855F7"
                    strokeWidth="1.5"
                    strokeOpacity="0.8"
                  />
                  <line
                    x1="-5"
                    y1="6"
                    x2="5"
                    y2="6"
                    stroke="#C084FC"
                    strokeWidth="1.4"
                    strokeOpacity="0.65"
                  />
                  <line
                    x1="-3.5"
                    y1="10.5"
                    x2="3.5"
                    y2="10.5"
                    stroke="#A855F7"
                    strokeWidth="1.4"
                    strokeOpacity="0.5"
                  />
                  {/* Glass Specular Highlight */}
                  <path
                    d="M -9.2 -8 C -9.2 -12 -6 -15 -4.2 -18"
                    stroke="#E9D5FF"
                    strokeWidth="1.4"
                    strokeOpacity="0.5"
                  />
                </g>

                {/* Empty Rocks / Lowball Glass */}
                <g strokeLinecap="round" strokeLinejoin="round">
                  {/* Rim Ellipse */}
                  <ellipse
                    cx="111"
                    cy="50"
                    rx="13.5"
                    ry="3"
                    stroke="#C084FC"
                    strokeWidth="1.75"
                  />
                  {/* Tapered Crystal Walls & Base */}
                  <path
                    d="M 97.5 50 L 99.8 78.5 C 100.1 80.7 104.8 82.2 111 82.2 C 117.2 82.2 121.9 80.7 122.2 78.5 L 124.5 50"
                    stroke="#C084FC"
                    strokeWidth="1.75"
                    fill="#A855F7"
                    fillOpacity="0.06"
                  />
                  {/* Thick Heavy Crystal Base Line */}
                  <path
                    d="M 99.6 74 C 103 76 119 76 122.4 74"
                    stroke="#A855F7"
                    strokeWidth="1.5"
                    strokeOpacity="0.7"
                  />
                  {/* Subtle Vertical Glass Glint */}
                  <line
                    x1="103"
                    y1="57"
                    x2="104"
                    y2="69"
                    stroke="#E9D5FF"
                    strokeWidth="1.4"
                    strokeOpacity="0.45"
                  />
                </g>

                {/* Delicate Ambient Glints */}
                <path
                  d="M 90 22 V 28 M 87 25 H 93"
                  stroke="#C084FC"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeOpacity="0.65"
                />
                <circle cx="101" cy="34" r="1.3" fill="#A855F7" fillOpacity="0.6" />
              </svg>
            </div>

            <h2 className="font-display font-extrabold text-2xl text-white tracking-tight">
              No Orders Yet
            </h2>
            <p className="text-xs sm:text-sm text-purple-200/70 mt-1.5 max-w-md">
              Waiting for VIP floor tickets • Open <strong className="text-white">☰</strong> and tap{' '}
              <strong className="text-purple-100">Test Strobe &amp; Chime</strong> to preview
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {visibleQueue.map((ticket) => {
              const elapsedSec = Math.max(
                0,
                Math.floor((nowMs - new Date(ticket.created_at).getTime()) / 1000)
              );
              const isManualAlert = isManualOverrideStatus(ticket.status);
              const ackTime = formatAckTime(
                acknowledgedAtMap[ticket.idempotency_key] || ticket.created_at
              );
              const remainingAlertMs = Math.max(
                0,
                (manualFlashUntil[ticket.idempotency_key] ?? 0) - nowMs
              );
              const remainingAlertSec = Math.ceil(remainingAlertMs / 1000);
              const alertProgressPct = Math.min(100, (remainingAlertMs / 5000) * 100);

              const isUrgent = !isManualAlert && elapsedSec >= 300;
              const isWarning = !isManualAlert && elapsedSec >= 180 && elapsedSec < 300;
              const totalPhp = ticket.items.reduce(
                (sum, i) => sum + i.qty * i.unit_price_php,
                0
              );

              return (
                <article
                  key={ticket.idempotency_key}
                  onClick={() => setSelectedTicketKey(ticket.idempotency_key)}
                  className={`relative overflow-hidden rounded-3xl p-5 flex flex-col cursor-pointer transition-all hover:brightness-105 active:scale-[0.995] ${
                    isManualAlert
                      ? 'bg-zinc-900/90 manual-override-flash'
                      : isUrgent
                        ? 'bg-plum/95 shadow-[0_0_32px_rgba(244,63,94,0.24),inset_0_0_24px_rgba(244,63,94,0.14)]'
                        : isWarning
                          ? 'bg-plum/95 shadow-[0_0_26px_rgba(245,158,11,0.2),inset_0_0_20px_rgba(245,158,11,0.1)]'
                          : 'bg-plum/95 border border-purple-500/20 shadow-[0_12px_32px_rgba(139,92,246,0.16)]'
                  }`}
                >
                  <TicketBottleBackdrop items={ticket.items} />

                  <div className="relative z-10 flex flex-1 flex-col justify-between gap-4">
                  {/* Manual Override Flash Banner (Auto-Dismisses after 5s) */}
                  {isManualAlert && (
                    <div
                      role="alert"
                      className="rounded-2xl bg-amber-500/20 px-3.5 py-2.5 space-y-1.5 shadow-[inset_0_0_18px_rgba(245,158,11,0.25)]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display font-extrabold text-xs tracking-wider uppercase text-amber-200">
                          RUN MANUALLY BY SERVER — DO NOT POUR
                        </span>
                        <span className="font-mono text-xs font-bold text-amber-100 tabular-nums">
                          {remainingAlertSec}s
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-black/50 overflow-hidden">
                        <div
                          className="h-full bg-amber-400 transition-all duration-300"
                          style={{ width: `${alertProgressPct}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Ticket Header: VIP Table Number + In Prep Acknowledged Badge + Elapsed Timer */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div
                        className={`min-w-[68px] h-16 px-3 rounded-2xl flex flex-col items-center justify-center ${
                          isManualAlert
                            ? 'bg-zinc-800 text-amber-200'
                            : 'bg-gradient-to-br from-violet-600/40 to-purple-800/45 text-white'
                        }`}
                      >
                        <span className="text-[9px] uppercase tracking-widest opacity-80 font-bold">
                          VIP
                        </span>
                        <span className="font-display font-extrabold text-2xl leading-none">
                          {ticket.table_id}
                        </span>
                      </div>

                      <div>
                        <div className="flex items-center flex-wrap gap-1.5">
                          <span className="text-[11px] uppercase tracking-wider text-purple-300/75 font-bold">
                            Server
                          </span>
                          {!isManualAlert && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-cyan-500/15 text-[10px] font-bold text-cyan-200 tabular-nums">
                              In Prep {ackTime ? `• ${ackTime}` : ''}
                            </span>
                          )}
                        </div>
                        <h2 className="font-display font-extrabold text-base text-white mt-0.5 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                          {ticket.staff_name || 'VIP Runner'}
                        </h2>
                        <span className="text-xs font-semibold text-purple-200 tabular-nums drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                          {formatPhpCurrency(totalPhp)}
                        </span>
                      </div>
                    </div>

                    {/* Elapsed Timer Badge */}
                    <div
                      className={`px-3 py-1.5 rounded-xl font-mono font-extrabold text-sm tabular-nums drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] ${
                        isManualAlert
                          ? 'bg-zinc-800 text-zinc-300 line-through'
                          : isUrgent
                            ? 'bg-rose-500/25 text-rose-200 animate-pulse'
                            : isWarning
                              ? 'bg-amber-500/20 text-amber-200'
                              : 'bg-midnight/90 text-purple-100'
                      }`}
                    >
                      {formatElapsed(elapsedSec)}
                    </div>
                  </div>

                  {/* Large Legible Itemized Bottles & Mixers */}
                  <ul
                    className={`space-y-2.5 border-y border-purple-500/15 py-3.5 ${
                      isManualAlert ? 'opacity-55 line-through' : ''
                    }`}
                  >
                    {ticket.items.map((item) => (
                      <li
                        key={item.sku_id}
                        className="flex items-center justify-between gap-3 text-base"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="shrink-0 min-w-[36px] h-9 px-2 rounded-xl bg-purple-500/25 text-white font-display font-extrabold text-base flex items-center justify-center tabular-nums">
                            {item.qty}×
                          </span>
                          <span className="font-bold text-white leading-snug drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                            {item.name}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>

                  {ticket.notes && (
                    <div className="rounded-xl bg-midnight/90 px-3.5 py-2 text-xs font-semibold text-purple-200">
                      Prep Note: <span className="text-white">{ticket.notes}</span>
                    </div>
                  )}

                  {/* Primary Action CTA: Mark Ready / Poured */}
                  {isManualAlert ? (
                    <div className="w-full min-h-[56px] rounded-2xl bg-zinc-800/90 text-amber-200 font-display font-extrabold text-sm flex items-center justify-center text-center px-4">
                      DO NOT POUR — CLEARING IN {remainingAlertSec}s
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleMarkReady(ticket.idempotency_key);
                      }}
                      className="w-full min-h-[56px] rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:brightness-110 active:scale-[0.98] text-midnight font-display font-extrabold text-sm tracking-wide shadow-lg shadow-emerald-500/25 transition-all"
                    >
                      Mark Ready / Poured
                    </button>
                  )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Batched Incoming Order Alert Modal ("On It" Acknowledgment Flow) */}
      <IncomingBatchModal
        tickets={unacknowledgedTickets}
        demoMode={demoMode}
        onAcknowledgeAll={handleAcknowledgeBatch}
        onSimulateAnother={() => void handleSimulateIncoming()}
      />

      {/* On-Demand Recently Cleared Slide-Over Drawer */}
      <RecentlyClearedDrawer
        open={clearedDrawerOpen}
        clearedTickets={allClearedTickets}
        onClose={() => setClearedDrawerOpen(false)}
        onRecallTicket={(ticket) => void handleRecallTicket(ticket)}
      />

      {/* Expanded Ticket Detail Modal */}
      <TicketDetailModal
        ticket={selectedDetailTicket}
        tableSpentPhp={selectedDetailTableStats.spent}
        tableMinSpendPhp={selectedDetailTableStats.minSpend}
        isUnacknowledged={false}
        nowMs={nowMs}
        onClose={() => setSelectedTicketKey(null)}
        onAcknowledge={() => {}}
        onMarkReady={(key) => void handleMarkReady(key)}
      />
    </main>
  );
}
