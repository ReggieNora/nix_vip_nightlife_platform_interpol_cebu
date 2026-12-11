'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { NIX_CAT_EMBLEM } from '@nix/ui';
import {
  formatShiftHHMM,
  type StaffAttendanceRecord,
  type StaffProfileId,
} from './staffAttendance';

const CLOCK_IN_HOLD_MS = 1500;
const CLOCK_OUT_HOLD_MS = 3000;
const RING_RADIUS = 102;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

interface ShiftClockOrbOverlayProps {
  open: boolean;
  record: StaffAttendanceRecord | null;
  nowMs: number;
  onClose: () => void;
  onCompleteClockIn: (id: StaffProfileId, timestampIso: string) => void;
  onCompleteClockOut: (id: StaffProfileId, timestampIso: string) => void;
}

export function ShiftClockOrbOverlay({
  open,
  record,
  nowMs,
  onClose,
  onCompleteClockIn,
  onCompleteClockOut,
}: ShiftClockOrbOverlayProps) {
  const [isHolding, setIsHolding] = useState(false);
  const [holdProgress, setHoldProgress] = useState(0);
  const [phase, setPhase] = useState<'ready' | 'clocked_in_flash' | 'clocked_out_flash'>('ready');

  const rafRef = useRef<number | null>(null);
  const holdStartRef = useRef<number | null>(null);
  const finishTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const completedRef = useRef(false);

  const isClockedIn = Boolean(record?.clockedIn);
  const holdDurationMs = isClockedIn ? CLOCK_OUT_HOLD_MS : CLOCK_IN_HOLD_MS;

  const cancelHold = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    holdStartRef.current = null;
    setIsHolding(false);
    if (!completedRef.current) {
      setHoldProgress(0);
    }
  }, []);

  // Reset state whenever modal opens/closes
  useEffect(() => {
    if (!open) {
      cancelHold();
      if (finishTimerRef.current) {
        clearTimeout(finishTimerRef.current);
        finishTimerRef.current = null;
      }
      completedRef.current = false;
      setHoldProgress(0);
      setPhase('ready');
    }
  }, [cancelHold, open]);

  // Escape key closes when not mid-flash
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && phase === 'ready') {
        cancelHold();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [cancelHold, onClose, open, phase]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (finishTimerRef.current) clearTimeout(finishTimerRef.current);
    };
  }, []);

  if (!open || !record) return null;

  const shiftDurationHHMM = formatShiftHHMM(record.clockedInAt, nowMs);
  const remainingCountdown = Math.max(
    1,
    Math.min(3, Math.ceil((1 - holdProgress) * 3))
  );

  const handleHoldStart = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (phase !== 'ready') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    completedRef.current = false;
    setIsHolding(true);
    holdStartRef.current = performance.now();

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer capture failures
    }

    const tick = (now: number) => {
      if (holdStartRef.current === null) return;
      const elapsed = now - holdStartRef.current;
      const progress = Math.min(1, elapsed / holdDurationMs);
      setHoldProgress(progress);

      if (progress >= 1) {
        completedRef.current = true;
        rafRef.current = null;
        holdStartRef.current = null;
        setIsHolding(false);

        const nowIso = new Date().toISOString();
        if (isClockedIn) {
          setPhase('clocked_out_flash');
          finishTimerRef.current = setTimeout(() => {
            onCompleteClockOut(record.id, nowIso);
          }, 1300);
        } else {
          setPhase('clocked_in_flash');
          onCompleteClockIn(record.id, nowIso);
          finishTimerRef.current = setTimeout(() => {
            onClose();
          }, 950);
        }
        return;
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  };

  const handleHoldEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    if (!completedRef.current) {
      cancelHold();
    }
  };

  const dashOffset = RING_CIRCUMFERENCE * (1 - holdProgress);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isClockedIn ? 'Clock out of shift' : 'Clock in to shift'}
      className="fixed inset-0 z-50 flex flex-col items-center bg-[#090512]/94 backdrop-blur-2xl select-none touch-manipulation"
    >
      <div className="relative w-full max-w-[430px] h-full flex flex-col overflow-hidden">
        {/* Top Header with Back Button + Unclipped Interpol Emblem */}
        <header className="relative z-20 shrink-0 bg-transparent overflow-visible px-4 pt-5 pb-2 min-h-[112px]">
          <div className="relative flex items-center justify-center overflow-visible min-h-[90px]">
            {phase === 'ready' && (
              <button
                type="button"
                onClick={() => {
                  cancelHold();
                  onClose();
                }}
                className="absolute left-0 top-0 z-30 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.11] active:scale-95 border border-purple-300/25 text-xs font-bold text-purple-100 transition-all"
              >
                <span aria-hidden="true">←</span>
                <span>Back</span>
              </button>
            )}

            <div
              className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-visible"
              aria-hidden="true"
            >
              <div className="pointer-events-none absolute w-44 h-44 rounded-full bg-[radial-gradient(circle,rgba(168,85,247,0.20)_0%,rgba(88,28,135,0.07)_42%,transparent_68%)]" />
              <svg
                className="relative w-[90px] h-[90px] overflow-visible opacity-[0.26] text-purple-400 drop-shadow-[0_0_16px_rgba(168,85,247,0.45)]"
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

            <div className="relative z-10 flex flex-col items-center justify-center text-center">
              <h2 className="font-display font-bold text-[19px] tracking-[0.28em] text-white leading-none uppercase pl-[0.28em]">
                INTERPOL
              </h2>
              <span className="text-xs font-semibold tracking-[0.35em] text-purple-200/90 uppercase mt-1 pl-[0.35em]">
                SHIFT
              </span>
              <p className="text-[10px] font-semibold text-purple-300/75 mt-1">
                {record.name}
              </p>
            </div>
          </div>
        </header>

        {/* Centered Tactile Press-and-Hold Shift Hero Orb */}
        <div className="relative flex-1 min-h-0 flex flex-col items-center justify-center px-6 pb-16 text-center">
          <div className="relative flex items-center justify-center">
            {/* Ambient Halo Behind Orb */}
            {phase === 'clocked_out_flash' || phase === 'clocked_in_flash' ? (
              <>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute w-48 h-48 rounded-full border-2 border-emerald-400/85 shadow-[0_0_48px_rgba(52,211,153,0.52)] emerald-sonar-ring"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute w-48 h-48 rounded-full border border-amber-300/75 emerald-sonar-ring"
                  style={{ animationDelay: '0.35s' }}
                />
              </>
            ) : isClockedIn ? (
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute w-[224px] h-[224px] rounded-full blur-md transition-all duration-300 ${
                  isHolding
                    ? 'bg-[radial-gradient(circle,rgba(244,63,94,0.34)_0%,rgba(245,158,11,0.18)_52%,transparent_74%)] scale-105'
                    : 'bg-[radial-gradient(circle,rgba(244,63,94,0.14)_0%,rgba(168,85,247,0.12)_52%,transparent_74%)]'
                }`}
              />
            ) : (
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute w-[224px] h-[224px] rounded-full blur-md transition-all duration-300 ${
                  isHolding
                    ? 'bg-[radial-gradient(circle,rgba(251,191,36,0.36)_0%,rgba(168,85,247,0.14)_52%,transparent_74%)] scale-105'
                    : 'bg-[radial-gradient(circle,rgba(251,191,36,0.16)_0%,rgba(168,85,247,0.12)_52%,transparent_74%)]'
                }`}
              />
            )}

            {/* SVG Perimeter Progress Ring (1.5s Champagne-Amber Clock-In / 3.0s Crimson-Amber Clock-Out) */}
            <svg
              className="pointer-events-none absolute w-[220px] h-[220px] -rotate-90 z-30 overflow-visible"
              viewBox="0 0 220 220"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="shift-ring-clockout" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#fbbf24" />
                  <stop offset="55%" stopColor="#fb7185" />
                  <stop offset="100%" stopColor="#f43f5e" />
                </linearGradient>
                <linearGradient id="shift-ring-clockin" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#fde68a" />
                  <stop offset="55%" stopColor="#fbbf24" />
                  <stop offset="100%" stopColor="#f59e0b" />
                </linearGradient>
              </defs>

              {/* Subtle Base Track Ring */}
              <circle
                cx="110"
                cy="110"
                r={RING_RADIUS}
                fill="none"
                stroke={
                  isClockedIn
                    ? 'rgba(244, 63, 94, 0.2)'
                    : 'rgba(251, 191, 36, 0.2)'
                }
                strokeWidth="4"
              />

              {/* Active Progress Sweep */}
              <circle
                cx="110"
                cy="110"
                r={RING_RADIUS}
                fill="none"
                stroke={
                  isClockedIn
                    ? 'url(#shift-ring-clockout)'
                    : 'url(#shift-ring-clockin)'
                }
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={dashOffset}
                style={{
                  transition: isHolding ? 'none' : 'stroke-dashoffset 220ms ease-out',
                  filter: isClockedIn
                    ? 'drop-shadow(0 0 10px rgba(244, 63, 94, 0.72))'
                    : 'drop-shadow(0 0 10px rgba(251, 191, 36, 0.72))',
                }}
              />
            </svg>

            {/* Core w-48 h-48 Interactive Hold Orb */}
            <button
              type="button"
              disabled={phase !== 'ready'}
              onPointerDown={handleHoldStart}
              onPointerUp={handleHoldEnd}
              onPointerLeave={handleHoldEnd}
              onPointerCancel={handleHoldEnd}
              onContextMenu={(e) => e.preventDefault()}
              style={{ touchAction: 'none', userSelect: 'none' }}
              aria-label={
                isClockedIn
                  ? `On shift ${shiftDurationHHMM}. Press and hold for 3 seconds to clock out.`
                  : `Welcome ${record.shortName}. Press and hold for 1.5 seconds to clock in.`
              }
              className={`relative z-20 w-48 h-48 rounded-full overflow-hidden flex flex-col items-center justify-center px-5 text-center text-white transition-all duration-200 select-none cursor-pointer ${
                phase === 'clocked_out_flash' || phase === 'clocked_in_flash'
                  ? 'bg-gradient-to-br from-emerald-500 via-teal-600 to-emerald-700 border-2 border-emerald-300/85 shadow-[0_0_58px_rgba(52,211,153,0.55),inset_0_2px_20px_rgba(255,255,255,0.34)]'
                  : isClockedIn
                    ? isHolding
                      ? 'scale-[0.96] bg-gradient-to-br from-rose-600 via-rose-700 to-amber-700 border-2 border-rose-300/80 shadow-[0_0_54px_rgba(244,63,94,0.52),inset_0_2px_20px_rgba(255,255,255,0.28)]'
                      : 'bg-gradient-to-b from-[#2b1038] via-[#1c0b2b] to-[#11061c] border border-rose-400/45 shadow-[0_0_46px_rgba(244,63,94,0.24),inset_0_2px_18px_rgba(255,255,255,0.16)]'
                    : isHolding
                      ? 'scale-[0.96] bg-gradient-to-br from-amber-500 via-amber-600 to-violet-700 border-2 border-amber-200/85 shadow-[0_0_54px_rgba(251,191,36,0.52),inset_0_2px_20px_rgba(255,255,255,0.3)]'
                      : 'bg-gradient-to-b from-[#28134d] via-[#1a0d38] to-[#100722] border border-amber-300/55 shadow-[0_0_48px_rgba(251,191,36,0.28),inset_0_2px_18px_rgba(255,255,255,0.18)]'
              }`}
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_10%,rgba(255,255,255,0.25)_0%,rgba(255,255,255,0.04)_42%,transparent_68%)]"
              />

              {phase === 'clocked_out_flash' ? (
                <div className="relative z-10 flex flex-col items-center justify-center gap-1.5 gm-kpi-fade">
                  <svg
                    className="w-9 h-9 text-white drop-shadow-sm"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.6"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                  <span className="font-display font-extrabold text-[14px] tracking-wider uppercase leading-snug text-white drop-shadow-sm">
                    CLOCKED OUT • SHIFT LOGGED ✓
                  </span>
                </div>
              ) : phase === 'clocked_in_flash' ? (
                <div className="relative z-10 flex flex-col items-center justify-center gap-1.5 gm-kpi-fade">
                  <svg
                    className="w-9 h-9 text-white drop-shadow-sm"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.6"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                  <span className="font-display font-extrabold text-[16px] tracking-wider uppercase leading-tight text-white drop-shadow-sm">
                    CLOCKED IN ✓
                  </span>
                  <span className="text-[9.5px] font-extrabold uppercase tracking-[0.2em] text-white/90">
                    READY FOR SERVICE
                  </span>
                </div>
              ) : isClockedIn ? (
                isHolding ? (
                  <div className="relative z-10 flex flex-col items-center justify-center gap-1">
                    <span
                      key={remainingCountdown}
                      className="font-display font-extrabold text-6xl leading-none text-white tabular-nums drop-shadow-sm gm-kpi-fade"
                    >
                      {remainingCountdown}
                    </span>
                    <span className="mt-1 text-[9.5px] font-extrabold uppercase tracking-[0.18em] text-rose-100/95">
                      HOLDING TO CLOCK OUT
                    </span>
                  </div>
                ) : (
                  <div className="relative z-10 flex flex-col items-center justify-center gap-1.5">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/45 text-[9.5px] font-extrabold uppercase tracking-[0.16em] text-emerald-200 tabular-nums">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      ON SHIFT • {shiftDurationHHMM}
                    </span>
                    <span className="font-display font-extrabold text-[18px] tracking-wider uppercase leading-tight text-white drop-shadow-sm mt-1">
                      CLOCK OUT
                    </span>
                    <span className="text-[9.5px] font-bold uppercase tracking-[0.16em] text-rose-200/90 leading-snug">
                      PRESS &amp; HOLD TO CLOCK OUT
                    </span>
                  </div>
                )
              ) : (
                <div className="relative z-10 flex flex-col items-center justify-center gap-1.5">
                  <span className="font-display font-extrabold text-[17px] tracking-wider uppercase leading-tight text-white drop-shadow-sm">
                    WELCOME, {record.shortName.toUpperCase()}
                  </span>
                  <span className="text-[9.5px] font-extrabold uppercase tracking-[0.16em] text-amber-200/95 leading-snug">
                    {isHolding
                      ? `CLOCKING IN • ${Math.round(holdProgress * 100)}%`
                      : 'PRESS & HOLD TO CLOCK IN'}
                  </span>
                </div>
              )}
            </button>
          </div>

          <p className="mt-6 text-[11px] font-semibold tracking-wide text-purple-200/60">
            {phase !== 'ready'
              ? 'Updating shift ledger...'
              : isClockedIn
                ? 'Hold continuously for 3 seconds • Release early to cancel'
                : 'Hold for 1.5 seconds to start your shift'}
          </p>
        </div>
      </div>
    </div>
  );
}
