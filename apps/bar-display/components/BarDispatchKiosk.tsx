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
import { RecentlyClearedDrawer } from './RecentlyClearedDrawer';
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

function isManualOverrideStatus(status: DrinkTicket['status']): boolean {
  return status === 'fulfilled_manual' || status === 'manual_override';
}

function isBarCompletedStatus(status: DrinkTicket['status']): boolean {
  return (
    status === 'ready' ||
    status === 'poured' ||
    status === 'completed' ||
    status === 'delivered' ||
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
    isOnline,
    demoMode,
    demoZeroBaseSpend,
    hydrated,
    submit,
    markReady,
    fulfillManually,
    recallTicket,
    resetDemoSession,
  } = useLiveTickets({
    venueId: INTERPOL_CEBU_BRAND.venueId,
    seedDemoTickets: DEMO_SEED_TICKETS,
  });

  const [soundEnabled, setSoundEnabled] = useState(true);
  const [testFlashActive, setTestFlashActive] = useState(false);
  const [acknowledgedKeys, setAcknowledgedKeys] = useState<Record<string, true>>({});
  const [selectedTicketKey, setSelectedTicketKey] = useState<string | null>(null);
  const [clearedDrawerOpen, setClearedDrawerOpen] = useState(false);
  const [resetToast, setResetToast] = useState('');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  // Tracks tickets in manual override alert state: idempotency_key -> dismiss timestamp (ms)
  const [manualFlashUntil, setManualFlashUntil] = useState<Record<string, number>>({});
  const [dismissedManualKeys, setDismissedManualKeys] = useState<Record<string, true>>({});

  const audioCtxRef = useRef<AudioContext | null>(null);
  const seenSentKeysRef = useRef<Set<string>>(new Set());
  const seenManualKeysRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef(false);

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

  // Detect newly arrived 'sent' tickets (play chime) & manual overrides (5s flash)
  useEffect(() => {
    if (!hydrated) return;

    if (!initializedRef.current) {
      initializedRef.current = true;
      for (const t of tickets) {
        if (t.status === 'sent') seenSentKeysRef.current.add(t.idempotency_key);
        if (isManualOverrideStatus(t.status)) {
          seenManualKeysRef.current.add(t.idempotency_key);
          setDismissedManualKeys((prev) => ({ ...prev, [t.idempotency_key]: true }));
        }
      }
      return;
    }

    let hasNewSent = false;
    const newManualKeys: string[] = [];

    for (const t of tickets) {
      if (t.status === 'sent' && !seenSentKeysRef.current.has(t.idempotency_key)) {
        seenSentKeysRef.current.add(t.idempotency_key);
        hasNewSent = true;
      }

      if (isManualOverrideStatus(t.status) && !seenManualKeysRef.current.has(t.idempotency_key)) {
        seenManualKeysRef.current.add(t.idempotency_key);
        newManualKeys.push(t.idempotency_key);
      }
    }

    if (hasNewSent && soundEnabled) {
      playDispatchChime(audioCtxRef);
    }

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

  // Active kiosk queue: oldest-first 'sent' tickets + currently flashing manual-override alerts (5s window)
  const visibleQueue = useMemo(() => {
    return tickets
      .filter((t) => {
        if (t.status === 'sent') return true;
        if (isManualOverrideStatus(t.status)) {
          const expiresAt = manualFlashUntil[t.idempotency_key];
          return Boolean(expiresAt && expiresAt > nowMs && !dismissedManualKeys[t.idempotency_key]);
        }
        return false;
      })
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
  }, [dismissedManualKeys, manualFlashUntil, nowMs, tickets]);

  // Continuous peripheral flash stays active until all incoming 'sent' tickets are acknowledged (or test toggle is turned off)
  const unacknowledgedCount = useMemo(
    () =>
      visibleQueue.filter(
        (t) => t.status === 'sent' && !acknowledgedKeys[t.idempotency_key]
      ).length,
    [acknowledgedKeys, visibleQueue]
  );

  const isPeripheralFlashActive = testFlashActive || unacknowledgedCount > 0;

  const completedBarCount = useMemo(
    () => tickets.filter((t) => isBarCompletedStatus(t.status)).length,
    [tickets]
  );

  const manualOverrideCount = useMemo(
    () => tickets.filter((t) => isManualOverrideStatus(t.status)).length,
    [tickets]
  );

  const allClearedTickets = useMemo(
    () =>
      tickets
        .filter((t) => isBarCompletedStatus(t.status) || isManualOverrideStatus(t.status))
        .sort(
          (a, b) =>
            new Date(b.delivered_at || b.ready_at || b.updated_at || b.created_at).getTime() -
            new Date(a.delivered_at || a.ready_at || a.updated_at || a.created_at).getTime()
        ),
    [tickets]
  );

  const handleRecallTicket = useCallback(
    async (ticket: DrinkTicket) => {
      seenManualKeysRef.current.delete(ticket.idempotency_key);
      setDismissedManualKeys((prev) => {
        if (!prev[ticket.idempotency_key]) return prev;
        const copy = { ...prev };
        delete copy[ticket.idempotency_key];
        return copy;
      });
      setAcknowledgedKeys((prev) => ({ ...prev, [ticket.idempotency_key]: true }));
      await recallTicket(ticket.idempotency_key);
      setClearedDrawerOpen(false);
      setResetToast(`Booth ${ticket.table_id} recalled to active queue`);
      setTimeout(() => setResetToast(''), 2600);
    },
    [recallTicket]
  );

  const acknowledgeTicket = useCallback((idempotencyKey: string) => {
    setAcknowledgedKeys((prev) =>
      prev[idempotencyKey] ? prev : { ...prev, [idempotencyKey]: true }
    );
  }, []);

  const handleMarkReady = useCallback(
    async (idempotencyKey: string) => {
      acknowledgeTicket(idempotencyKey);
      await markReady(idempotencyKey);
    },
    [acknowledgeTicket, markReady]
  );

  const handleToggleTestFlash = () => {
    const next = !testFlashActive;
    setTestFlashActive(next);
    if (next) {
      setSoundEnabled(true);
      playDispatchChime(audioCtxRef);
    }
  };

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
    const bottle = VIP_DRINK_CATALOG[Math.floor(Math.random() * 6)];
    const mixer = VIP_DRINK_CATALOG[6 + Math.floor(Math.random() * 4)];

    await submit({
      table_id: table,
      staff_name: staff,
      notes: Math.random() > 0.5 ? 'Rush VIP • Sparklers' : 'Extra Ice',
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
    acknowledgeTicket(firstActiveSent.idempotency_key);
    await fulfillManually(firstActiveSent.idempotency_key);
  }, [acknowledgeTicket, fulfillManually, visibleQueue]);

  const handleResetDemo = useCallback(async () => {
    await resetDemoSession();
    setAcknowledgedKeys({});
    setManualFlashUntil({});
    setDismissedManualKeys({});
    setSelectedTicketKey(null);
    setTestFlashActive(false);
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
      {/* Subtle Reset Toast */}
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
      {/* Continuous Borderless Purple/Cyan Peripheral Edge Vignette & Ambient Radial Wash */}
      {isPeripheralFlashActive && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-50 pointer-events-none peripheral-strobe-overlay"
        />
      )}

      <div className="absolute top-0 inset-x-0 h-56 bg-gradient-to-b from-purple-900/30 via-fuchsia-950/10 to-transparent pointer-events-none" />
      <div className="absolute bottom-0 inset-x-0 h-32 bg-gradient-to-t from-purple-950/35 via-purple-900/10 to-transparent pointer-events-none" />

      {/* Kiosk Top Bar */}
      <header className="relative z-20 shrink-0 px-5 py-3.5 border-b border-purple-500/20 bg-plum/90 backdrop-blur-md flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-velvet border border-purple-400/45 flex items-center justify-center shadow-[0_0_24px_rgba(168,85,247,0.3)]">
            <svg
              className="w-6 h-6 text-purple-300"
              viewBox={NIX_CAT_EMBLEM.viewBox}
              fill="none"
              aria-hidden="true"
            >
              <path
                d={NIX_CAT_EMBLEM.silhouettePath}
                fill="currentColor"
                stroke={NIX_CAT_EMBLEM.strokeColor}
                strokeWidth="1.2"
                strokeLinejoin="round"
              />
              <path d={NIX_CAT_EMBLEM.leftEyePath} fill={NIX_CAT_EMBLEM.eyeDarkFill} />
              <path d={NIX_CAT_EMBLEM.rightEyePath} fill={NIX_CAT_EMBLEM.eyeDarkFill} />
            </svg>
          </div>
          <div>
            <h1 className="font-display font-extrabold text-xl tracking-wide text-white leading-none">
              Nix Bar Dispatch
            </h1>
            <p className="text-[11px] uppercase tracking-[0.26em] text-purple-300/80 font-bold mt-1">
              {INTERPOL_CEBU_BRAND.name} • {INTERPOL_CEBU_BRAND.city} Bar Kiosk
            </p>
          </div>
        </div>

        {/* Live Counters + Test Flash Toggle + Demo Controls */}
        <div className="flex items-center flex-wrap gap-2">
          <div className="flex items-center gap-2 rounded-2xl bg-midnight/85 border border-purple-500/25 px-3.5 py-2 text-xs font-bold tabular-nums">
            <span className="text-purple-200">
              Queue: <strong className="text-white text-sm">{visibleQueue.length}</strong>
            </span>
            <span className="text-purple-500/40">|</span>
            <span className="text-emerald-300">
              Ready/Poured: <strong className="text-sm">{completedBarCount}</strong>
            </span>
            <span className="text-purple-500/40">|</span>
            <span className="text-amber-300">
              Manual: <strong className="text-sm">{manualOverrideCount}</strong>
            </span>
          </div>

          <button
            type="button"
            aria-pressed={testFlashActive}
            onClick={handleToggleTestFlash}
            className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all active:scale-95 ${
              testFlashActive
                ? 'bg-cyan-400 text-midnight shadow-[0_0_24px_rgba(34,211,238,0.45)]'
                : 'bg-gradient-to-r from-purple-600/40 to-cyan-500/35 hover:brightness-110 border border-cyan-400/40 text-white shadow-[0_0_16px_rgba(34,211,238,0.2)]'
            }`}
          >
            {testFlashActive ? 'Stop Test Flash' : 'Start Test Flash'}
          </button>

          <button
            type="button"
            onClick={() => setClearedDrawerOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-plum hover:bg-velvet active:scale-95 border border-purple-400/40 text-xs font-extrabold text-purple-100 transition-all"
          >
            <span>Recently Cleared</span>
            <span className="px-1.5 py-0.5 rounded-full bg-purple-500/35 text-[10px] font-extrabold text-white tabular-nums">
              {allClearedTickets.length}
            </span>
          </button>

          <button
            type="button"
            aria-pressed={soundEnabled}
            onClick={handleToggleSound}
            className={`px-3 py-2 rounded-xl border text-xs font-bold transition-all ${
              soundEnabled
                ? 'bg-purple-600/30 border-purple-400/50 text-white'
                : 'bg-midnight/80 border-purple-500/25 text-purple-300/70'
            }`}
          >
            {soundEnabled ? 'Chime: ON' : 'Chime: MUTED'}
          </button>

          {demoMode && (
            <>
              <button
                type="button"
                onClick={() => void handleSimulateIncoming()}
                className="px-3 py-2 rounded-xl bg-violet-600/30 hover:bg-violet-600/45 border border-violet-400/50 text-xs font-bold text-white transition-all"
              >
                + Test Ticket
              </button>
              <button
                type="button"
                disabled={!visibleQueue.some((t) => t.status === 'sent')}
                onClick={() => void handleSimulateManualOverride()}
                className="px-3 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-40 border border-amber-400/45 text-xs font-bold text-amber-200 transition-all"
              >
                Test Manual Override
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => void handleResetDemo()}
            className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-purple-500/25 text-xs font-bold text-purple-200 transition-all"
          >
            Reset Demo
          </button>

          <span
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-extrabold ${
              isOnline
                ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                : 'bg-rose-500/20 border-rose-400/45 text-rose-200'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                isOnline ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'
              }`}
            />
            {demoMode ? 'DEMO SYNC' : isOnline ? 'LIVE' : 'OFFLINE'}
          </span>
        </div>
      </header>

      {/* Main Incoming Ticket Grid (Sorted Oldest-First) */}
      <section
        aria-label="Active bar dispatch queue"
        className="relative z-10 flex-1 min-h-0 overflow-y-auto thin-scroll p-5"
      >
        {visibleQueue.length === 0 ? (
          <div className="h-full min-h-[360px] rounded-3xl border border-dashed border-purple-500/25 bg-plum/40 flex flex-col items-center justify-center text-center p-8">
            <div className="w-16 h-16 rounded-3xl bg-purple-500/15 border border-purple-400/30 flex items-center justify-center mb-4">
              <svg
                className="w-8 h-8 text-purple-300"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h2 className="font-display font-extrabold text-2xl text-white">
              Bar Queue All Clear
            </h2>
            <p className="text-sm text-purple-200/75 mt-1.5 max-w-md">
              Incoming VIP bottle &amp; mixer tickets from Nix Staff BYOD pulse continuously with a
              borderless ambient glow until acknowledged or marked ready.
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
              const isUnacknowledged =
                ticket.status === 'sent' && !acknowledgedKeys[ticket.idempotency_key];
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
                  onClick={() => {
                    if (isUnacknowledged) acknowledgeTicket(ticket.idempotency_key);
                    setSelectedTicketKey(ticket.idempotency_key);
                  }}
                  className={`relative rounded-3xl p-5 flex flex-col justify-between gap-4 cursor-pointer transition-all hover:brightness-105 active:scale-[0.995] ${
                    isManualAlert
                      ? 'bg-zinc-900/90 manual-override-flash'
                      : isUnacknowledged
                        ? 'bg-plum/95 incoming-card-glow'
                        : isUrgent
                          ? 'bg-plum/95 shadow-[0_0_32px_rgba(244,63,94,0.24),inset_0_0_24px_rgba(244,63,94,0.14)]'
                          : isWarning
                            ? 'bg-plum/95 shadow-[0_0_26px_rgba(245,158,11,0.2),inset_0_0_20px_rgba(245,158,11,0.1)]'
                            : 'bg-plum/95 border border-purple-500/20 shadow-[0_12px_32px_rgba(139,92,246,0.16)]'
                  }`}
                >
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

                  {/* Ticket Header: Huge VIP Table Number + Pulsing NEW Badge + Elapsed Timer */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div
                        className={`min-w-[68px] h-16 px-3 rounded-2xl flex flex-col items-center justify-center ${
                          isManualAlert
                            ? 'bg-zinc-800 text-amber-200'
                            : isUnacknowledged
                              ? 'bg-gradient-to-br from-violet-600/50 to-cyan-500/35 text-white shadow-[0_0_20px_rgba(34,211,238,0.28)]'
                              : 'bg-gradient-to-br from-violet-600/35 to-purple-800/40 text-white'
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
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] uppercase tracking-wider text-purple-300/75 font-bold">
                            Server
                          </span>
                          {isUnacknowledged && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-cyan-400/20 text-[10px] font-extrabold tracking-wider text-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.3)] animate-pulse">
                              <span className="w-1.5 h-1.5 rounded-full bg-cyan-300 animate-ping" />
                              NEW
                            </span>
                          )}
                          {!isManualAlert && !isUnacknowledged && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-500/25 text-[10px] font-bold text-purple-200">
                              IN PREP
                            </span>
                          )}
                        </div>
                        <h2 className="font-display font-extrabold text-base text-white mt-0.5">
                          {ticket.staff_name || 'VIP Runner'}
                        </h2>
                        <span className="text-xs font-semibold text-purple-300 tabular-nums">
                          {formatPhpCurrency(totalPhp)}
                        </span>
                      </div>
                    </div>

                    {/* Elapsed Timer Badge */}
                    <div
                      className={`px-3 py-1.5 rounded-xl font-mono font-extrabold text-sm tabular-nums ${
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
                          <span className="font-bold text-white leading-snug">{item.name}</span>
                        </div>
                      </li>
                    ))}
                  </ul>

                  {ticket.notes && (
                    <div className="rounded-xl bg-midnight/90 px-3.5 py-2 text-xs font-semibold text-purple-200">
                      Prep Note: <span className="text-white">{ticket.notes}</span>
                    </div>
                  )}

                  {/* Actions: Acknowledge / On It (stops continuous flash) + Mark Ready / Poured */}
                  {isManualAlert ? (
                    <div className="w-full min-h-[56px] rounded-2xl bg-zinc-800/90 text-amber-200 font-display font-extrabold text-sm flex items-center justify-center text-center px-4">
                      DO NOT POUR — CLEARING IN {remainingAlertSec}s
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      {isUnacknowledged && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            acknowledgeTicket(ticket.idempotency_key);
                          }}
                          className="shrink-0 min-h-[56px] px-4 rounded-2xl bg-cyan-400/20 hover:bg-cyan-400/30 active:scale-[0.98] text-cyan-100 font-display font-extrabold text-xs tracking-wide shadow-[0_0_18px_rgba(34,211,238,0.22)] transition-all"
                        >
                          On It
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleMarkReady(ticket.idempotency_key);
                        }}
                        className="flex-1 min-h-[56px] rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:brightness-110 active:scale-[0.98] text-midnight font-display font-extrabold text-sm tracking-wide shadow-lg shadow-emerald-500/25 transition-all"
                      >
                        Mark Ready / Poured
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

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
        isUnacknowledged={Boolean(
          selectedDetailTicket &&
            selectedDetailTicket.status === 'sent' &&
            !acknowledgedKeys[selectedDetailTicket.idempotency_key]
        )}
        nowMs={nowMs}
        onClose={() => setSelectedTicketKey(null)}
        onAcknowledge={acknowledgeTicket}
        onMarkReady={(key) => void handleMarkReady(key)}
      />
    </main>
  );
}
