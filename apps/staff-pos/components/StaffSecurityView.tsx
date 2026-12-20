'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createNixSupabaseClient } from '@nix/database';

interface SecurityAlertRow {
  id: string;
  venue_id: string;
  booking_id: string | null;
  event_night_slug: string;
  table_code: string;
  server_name: string;
  status: 'active' | 'resolved';
  created_at: string;
  resolved_at: string | null;
}

interface StaffSecurityViewProps {
  venueId: string;
  venueName: string;
  onExit: () => void;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RESOLVE_HOLD_MS = 1500;
const RING_RADIUS = 98;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function playSecurityChime(audioCtxRef: React.MutableRefObject<AudioContext | null>): void {
  if (typeof window === 'undefined') return;
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtxRef.current) {
      audioCtxRef.current = new Ctx();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const now = ctx.currentTime;
    const freqs = [880, 660, 880];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.16);
      gain.gain.setValueAtTime(0.001, now + idx * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.16 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.16 + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.16);
      osc.stop(now + idx * 0.16 + 0.15);
    });
  } catch {
    // Ignore WebAudio restrictions before user interaction
  }
}

export function StaffSecurityView({ venueId, venueName, onExit }: StaffSecurityViewProps) {
  const [resolvedVenueUuid, setResolvedVenueUuid] = useState<string | null>(() =>
    UUID_REGEX.test(venueId) ? venueId : null
  );
  const [activeAlerts, setActiveAlerts] = useState<SecurityAlertRow[]>([]);
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      return 'unsupported';
    }
    return Notification.permission;
  });
  const [resolving, setResolving] = useState(false);
  const [holdProgress, setHoldProgress] = useState(0);
  const [isHolding, setIsHolding] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const seenAlertIdsRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef(false);
  const holdRafRef = useRef<number | null>(null);
  const holdStartRef = useRef<number | null>(null);
  const holdCompletedRef = useRef(false);

  const unlockAudioAndRequestNotifications = useCallback(async () => {
    if (typeof window !== 'undefined') {
      try {
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (Ctx) {
          if (!audioCtxRef.current) audioCtxRef.current = new Ctx();
          if (audioCtxRef.current.state === 'suspended') {
            await audioCtxRef.current.resume();
          }
        }
      } catch {
        // Ignore audio unlock error
      }
      if (typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
        try {
          const perm = await Notification.requestPermission();
          setNotificationPermission(perm);
        } catch {
          // Ignore permission error
        }
      }
    }
  }, []);

  // Request notification permission on Security mount (if supported)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
    setNotificationPermission(Notification.permission);
    if (Notification.permission === 'default') {
      void Notification.requestPermission()
        .then((perm) => setNotificationPermission(perm))
        .catch(() => {});
    }
  }, []);

  // Resolve venue slug -> UUID
  useEffect(() => {
    if (UUID_REGEX.test(venueId)) {
      setResolvedVenueUuid(venueId);
      return;
    }
    const supabase = createNixSupabaseClient();
    if (!supabase) return;
    let cancelled = false;
    void (async () => {
      try {
        const { data } = await supabase
          .from('venues')
          .select('id')
          .eq('slug', venueId)
          .maybeSingle();
        if (!cancelled && data?.id) {
          setResolvedVenueUuid(String(data.id));
        }
      } catch {
        // Ignore lookup error
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [venueId]);

  const fireIncomingAlertEffects = useCallback((alert: SecurityAlertRow) => {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate([250, 100, 250, 100, 250]);
      } catch {
        // Ignore vibrate error
      }
    }
    playSecurityChime(audioCtxRef);
    if (
      typeof window !== 'undefined' &&
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted'
    ) {
      try {
        new Notification('SECURITY ALERT', {
          body: `Assistance needed at ${alert.table_code}`,
          tag: `security-alert-${alert.id}`,
        });
      } catch {
        // Ignore Notification constructor error on browsers requiring SW registration
      }
    }
  }, []);

  // Fetch active security alerts + Realtime subscription
  useEffect(() => {
    if (!resolvedVenueUuid) return;
    const supabase = createNixSupabaseClient();
    if (!supabase) return;

    let cancelled = false;

    const fetchActive = async () => {
      try {
        const { data, error } = await supabase
          .from('security_alerts')
          .select('*')
          .eq('venue_id', resolvedVenueUuid)
          .eq('status', 'active')
          .order('created_at', { ascending: false });

        if (error) {
          console.error('[StaffSecurityView] Failed to load security_alerts:', error);
          if (!cancelled) setErrorMsg(error.message);
          return;
        }

        if (!cancelled && Array.isArray(data)) {
          setErrorMsg(null);
          const rows = data as SecurityAlertRow[];
          if (initializedRef.current) {
            for (const row of rows) {
              if (!seenAlertIdsRef.current.has(row.id)) {
                seenAlertIdsRef.current.add(row.id);
                fireIncomingAlertEffects(row);
              }
            }
          } else {
            for (const row of rows) {
              seenAlertIdsRef.current.add(row.id);
            }
            initializedRef.current = true;
          }
          setActiveAlerts(rows);
        }
      } catch (err) {
        console.error('[StaffSecurityView] Unexpected error loading security_alerts:', err);
      }
    };

    void fetchActive();

    const channel = supabase
      .channel(`nix-security-alerts-${resolvedVenueUuid}-${Date.now()}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'security_alerts',
          filter: `venue_id=eq.${resolvedVenueUuid}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const row = payload.new as SecurityAlertRow | undefined;
            if (row && row.status === 'active' && !seenAlertIdsRef.current.has(row.id)) {
              seenAlertIdsRef.current.add(row.id);
              fireIncomingAlertEffects(row);
            }
          }
          void fetchActive();
        }
      )
      .subscribe();

    const pollId = setInterval(() => {
      void fetchActive();
    }, 5000);

    return () => {
      cancelled = true;
      clearInterval(pollId);
      void supabase.removeChannel(channel);
    };
  }, [fireIncomingAlertEffects, resolvedVenueUuid]);

  const currentAlert = activeAlerts[0] ?? null;

  const resolveCurrentAlert = useCallback(async () => {
    if (!currentAlert || resolving) return;
    setResolving(true);
    const targetId = currentAlert.id;
    setActiveAlerts((prev) => prev.filter((a) => a.id !== targetId));
    try {
      const supabase = createNixSupabaseClient();
      if (supabase) {
        const { error } = await supabase
          .from('security_alerts')
          .update({
            status: 'resolved',
            resolved_at: new Date().toISOString(),
          })
          .eq('id', targetId);
        if (error) {
          console.error('[StaffSecurityView] Failed to resolve alert:', error);
          setErrorMsg(error.message);
        }
      }
    } finally {
      setResolving(false);
    }
  }, [currentAlert, resolving]);

  const cancelHold = useCallback(() => {
    if (holdRafRef.current !== null) {
      cancelAnimationFrame(holdRafRef.current);
      holdRafRef.current = null;
    }
    holdStartRef.current = null;
    setIsHolding(false);
    setHoldProgress(0);
  }, []);

  useEffect(() => {
    return () => {
      if (holdRafRef.current !== null) {
        cancelAnimationFrame(holdRafRef.current);
      }
    };
  }, []);

  const handleOrbPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    void unlockAudioAndRequestNotifications();
    if (!currentAlert || resolving) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors
    }
    holdCompletedRef.current = false;
    holdStartRef.current = performance.now();
    setIsHolding(true);
    setHoldProgress(0);

    const tick = (now: number) => {
      if (holdStartRef.current === null) return;
      const elapsed = now - holdStartRef.current;
      const pct = Math.min(1, elapsed / RESOLVE_HOLD_MS);
      setHoldProgress(pct);
      if (pct >= 1) {
        holdCompletedRef.current = true;
        holdRafRef.current = null;
        holdStartRef.current = null;
        setIsHolding(false);
        setHoldProgress(0);
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          try {
            navigator.vibrate(80);
          } catch {
            // Ignore
          }
        }
        void resolveCurrentAlert();
        return;
      }
      holdRafRef.current = requestAnimationFrame(tick);
    };

    holdRafRef.current = requestAnimationFrame(tick);
  };

  const handleOrbPointerEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    if (!holdCompletedRef.current) {
      cancelHold();
    }
  };

  const dashOffset = RING_CIRCUMFERENCE * (1 - holdProgress);

  return (
    <main className="relative h-[100dvh] min-h-[100dvh] w-full max-w-[430px] bg-[#090512] flex flex-col overflow-hidden text-white pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      {/* Subtle Ambient Red Glow */}
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-0 transition-opacity duration-500 ${
          currentAlert
            ? 'bg-[radial-gradient(circle_at_50%_50%,rgba(239,68,68,0.24)_0%,transparent_65%)] opacity-100'
            : 'bg-[radial-gradient(circle_at_50%_50%,rgba(190,18,60,0.12)_0%,transparent_65%)] opacity-80'
        }`}
      />

      {/* Top Header */}
      <header className="relative z-20 shrink-0 px-4 pt-[max(env(safe-area-inset-top),12px)] pb-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <span className="text-[9.5px] font-extrabold uppercase tracking-[0.22em] text-rose-300/90 block">
            Security Console
          </span>
          <h1 className="font-display font-extrabold text-sm text-white truncate">
            {venueName}
          </h1>
        </div>
        <button
          type="button"
          onClick={onExit}
          className="shrink-0 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-[11px] font-bold text-purple-100 cursor-pointer transition-colors"
        >
          Exit / Switch User
        </button>
      </header>

      {/* Optional Tap-to-Enable Push Banner */}
      {notificationPermission !== 'granted' && notificationPermission !== 'unsupported' && (
        <div className="relative z-20 px-4">
          <button
            type="button"
            onClick={() => void unlockAudioAndRequestNotifications()}
            className="w-full py-2 px-3 rounded-xl bg-rose-950/60 hover:bg-rose-900/60 border border-rose-400/40 text-[11px] font-bold text-rose-100 text-center transition-colors cursor-pointer"
          >
            Tap to Enable Security Alert Notifications &amp; Chime
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="relative z-20 px-4 pt-2">
          <p className="text-[11px] text-rose-300/90 text-center">{errorMsg}</p>
        </div>
      )}

      {/* Centered Single Red Orb */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 pb-[max(env(safe-area-inset-bottom),24px)]">
        <div className="relative flex items-center justify-center">
          {/* Strobe / Ambient Outer Rings */}
          {currentAlert ? (
            <>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute w-[260px] h-[260px] rounded-full bg-red-600/30 animate-ping"
                style={{ animationDuration: '0.9s' }}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute w-[232px] h-[232px] rounded-full border-2 border-red-400/75 shadow-[0_0_72px_rgba(239,68,68,0.75)] animate-pulse"
                style={{ animationDuration: '0.6s' }}
              />
            </>
          ) : (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute w-[224px] h-[224px] rounded-full border border-rose-500/30 shadow-[0_0_48px_rgba(225,29,72,0.28)]"
            />
          )}

          {/* 1.5s Hold-to-Resolve Radial Progress Ring */}
          {currentAlert && (
            <svg
              className="pointer-events-none absolute w-[224px] h-[224px] -rotate-90 z-30 overflow-visible"
              viewBox="0 0 220 220"
              aria-hidden="true"
            >
              <circle
                cx="110"
                cy="110"
                r={RING_RADIUS}
                fill="none"
                stroke="rgba(255,255,255,0.14)"
                strokeWidth="4"
              />
              <circle
                cx="110"
                cy="110"
                r={RING_RADIUS}
                fill="none"
                stroke="#ffffff"
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={dashOffset}
              />
            </svg>
          )}

          <button
            type="button"
            onPointerDown={handleOrbPointerDown}
            onPointerUp={handleOrbPointerEnd}
            onPointerLeave={handleOrbPointerEnd}
            onPointerCancel={handleOrbPointerEnd}
            onContextMenu={(e) => e.preventDefault()}
            style={{ touchAction: 'none', userSelect: 'none' }}
            aria-label={
              currentAlert
                ? `Security alert at ${currentAlert.table_code}. Press and hold 1.5 seconds to resolve.`
                : 'All Clear'
            }
            className={`relative z-20 w-[clamp(176px,48vw,208px)] h-[clamp(176px,48vw,208px)] rounded-full flex flex-col items-center justify-center px-5 text-center transition-all select-none cursor-pointer ${
              currentAlert
                ? `${
                    isHolding ? 'scale-[0.96]' : 'scale-100'
                  } bg-gradient-to-br from-red-500 via-red-600 to-rose-700 border-2 border-red-200/90 shadow-[0_0_68px_rgba(239,68,68,0.75),inset_0_2px_22px_rgba(255,255,255,0.3)]`
                : 'bg-gradient-to-br from-rose-950/90 via-red-950/90 to-[#1a070d] border border-rose-500/45 shadow-[0_0_44px_rgba(225,29,72,0.35),inset_0_2px_18px_rgba(255,255,255,0.12)]'
            }`}
          >
            {currentAlert ? (
              <>
                <span className="text-[10px] font-extrabold uppercase tracking-[0.22em] text-red-100/90">
                  {isHolding ? 'HOLD TO RESOLVE' : 'SILENT ALERT'}
                </span>
                <span className="mt-1 font-display font-extrabold text-xl leading-tight text-white uppercase tracking-wide">
                  {currentAlert.table_code}
                </span>
                <span className="mt-1 text-xs font-semibold text-red-100/90 truncate max-w-full">
                  {currentAlert.server_name}
                </span>
                {activeAlerts.length > 1 && (
                  <span className="mt-2 px-2 py-0.5 rounded bg-black/35 border border-white/25 text-[10px] font-extrabold uppercase tracking-wider text-white">
                    +{activeAlerts.length - 1} more
                  </span>
                )}
              </>
            ) : (
              <>
                <span className="text-[10px] font-extrabold uppercase tracking-[0.22em] text-rose-300/80">
                  STANDBY
                </span>
                <span className="mt-1 font-display font-extrabold text-xl text-white tracking-wide">
                  All Clear
                </span>
              </>
            )}
          </button>
        </div>

        <p className="mt-6 text-[11px] font-semibold uppercase tracking-[0.16em] text-purple-200/60 text-center">
          {currentAlert
            ? 'Press & hold orb for 1.5s to mark resolved'
            : 'Monitoring silent floor alerts'}
        </p>
      </div>
    </main>
  );
}
