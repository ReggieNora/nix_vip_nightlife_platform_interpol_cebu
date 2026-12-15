'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ConfirmedBooking, EventNight, FloorplanTable } from '@/lib/types';

interface EventOrbitLandingProps {
  events: EventNight[];
  selectedDate: string;
  tablesByNight: Record<string, FloorplanTable[]>;
  activeBooking: ConfirmedBooking | null;
  modalOpen: boolean;
  onSelectDate: (dateId: string) => void;
  onOpenReservationModal: (dateId: string) => void;
  onOpenActivePass: () => void;
  onOpenPolicies: () => void;
}

const ORBIT_RADIUS_PX = 132;

function normalizeDeg(angle: number): number {
  let a = angle % 360;
  if (a > 180) a -= 360;
  if (a < -180) a += 360;
  return a;
}

function splitDateParts(label: string): { dow: string; md: string } {
  const parts = label.split(',').map((s) => s.trim());
  return {
    dow: (parts[0] || 'SAT').toUpperCase(),
    md: (parts[1] || label).toUpperCase(),
  };
}

export function EventOrbitLanding({
  events,
  selectedDate,
  tablesByNight,
  activeBooking,
  modalOpen,
  onSelectDate,
  onOpenReservationModal,
  onOpenActivePass,
  onOpenPolicies,
}: EventOrbitLandingProps) {
  const stepDeg = events.length > 0 ? 360 / events.length : 72;

  const initialIndex = useMemo(() => {
    const idx = events.findIndex((e) => e.id === selectedDate);
    return idx >= 0 ? idx : 0;
  }, [events, selectedDate]);

  const [focusedIndex, setFocusedIndex] = useState<number>(initialIndex);
  const focusedIndexRef = useRef<number>(initialIndex);

  const dialContainerRef = useRef<HTMLDivElement | null>(null);
  const wheelRingRef = useRef<HTMLDivElement | null>(null);
  const nodeInnerRefs = useRef<Array<HTMLDivElement | null>>([]);

  // Zero-re-render 60/120fps rotation state (angle 0 puts index 0 at 12 o'clock)
  const rotationRef = useRef<number>(-initialIndex * stepDeg);
  const targetRotationRef = useRef<number>(-initialIndex * stepDeg);
  const velocityRef = useRef<number>(0);
  const isDraggingRef = useRef<boolean>(false);
  const rafRef = useRef<number | null>(null);

  const pointerDragRef = useRef<{
    pointerId: number;
    lastPointerAngle: number;
    startX: number;
    startY: number;
    moved: boolean;
    lastMoveTime: number;
  } | null>(null);

  const applyWheelTransform = useCallback(
    (deg: number) => {
      if (wheelRingRef.current) {
        wheelRingRef.current.style.transform = `translate3d(0, 0, 0) rotate(${deg.toFixed(2)}deg)`;
      }
      for (let i = 0; i < nodeInnerRefs.current.length; i += 1) {
        const nodeEl = nodeInnerRefs.current[i];
        if (nodeEl) {
          nodeEl.style.transform = `translate3d(0, 0, 0) rotate(${(-deg).toFixed(2)}deg)`;
        }
      }
    },
    []
  );

  const resolveNearestIndex = useCallback(
    (deg: number): number => {
      if (events.length === 0) return 0;
      const rawIdx = Math.round(-deg / stepDeg);
      return ((rawIdx % events.length) + events.length) % events.length;
    },
    [events.length, stepDeg]
  );

  const commitIndexIfChanged = useCallback(
    (nextIdx: number) => {
      if (nextIdx !== focusedIndexRef.current && events[nextIdx]) {
        focusedIndexRef.current = nextIdx;
        setFocusedIndex(nextIdx);
        onSelectDate(events[nextIdx].id);
      }
    },
    [events, onSelectDate]
  );

  const startSpringAnimation = useCallback(() => {
    if (rafRef.current !== null) return;

    const tick = () => {
      if (isDraggingRef.current) {
        rafRef.current = null;
        return;
      }

      const current = rotationRef.current;
      const target = targetRotationRef.current;
      const diff = target - current;

      if (Math.abs(diff) < 0.08 && Math.abs(velocityRef.current) < 0.08) {
        rotationRef.current = target;
        velocityRef.current = 0;
        applyWheelTransform(target);
        commitIndexIfChanged(resolveNearestIndex(target));
        rafRef.current = null;
        return;
      }

      velocityRef.current = velocityRef.current * 0.76 + diff * 0.16;
      const next = current + velocityRef.current;
      rotationRef.current = next;
      applyWheelTransform(next);
      commitIndexIfChanged(resolveNearestIndex(next));

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [applyWheelTransform, commitIndexIfChanged, resolveNearestIndex]);

  const snapToEventIndex = useCallback(
    (targetIdx: number) => {
      if (events.length === 0) return;
      const current = rotationRef.current;
      const desiredMod = -targetIdx * stepDeg;
      const delta = normalizeDeg(desiredMod - current);
      targetRotationRef.current = current + delta;
      commitIndexIfChanged(targetIdx);
      startSpringAnimation();
    },
    [commitIndexIfChanged, events.length, startSpringAnimation, stepDeg]
  );

  // Sync external selectedDate updates cleanly
  useEffect(() => {
    const idx = events.findIndex((e) => e.id === selectedDate);
    if (idx >= 0 && idx !== focusedIndexRef.current) {
      snapToEventIndex(idx);
    }
  }, [events, selectedDate, snapToEventIndex]);

  // Apply initial GPU transform on mount & clean up RAF on unmount
  useEffect(() => {
    applyWheelTransform(rotationRef.current);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [applyWheelTransform]);

  const getPointerAngleDeg = (clientX: number, clientY: number): number => {
    const rect = dialContainerRef.current?.getBoundingClientRect();
    if (!rect) return 0;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    return (Math.atan2(clientY - cy, clientX - cx) * 180) / Math.PI;
  };

  const handleOrbitPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Let direct button clicks on center orb or nodes handle taps unless dragged
    if ((e.target as HTMLElement)?.closest('[data-center-orb="true"]')) {
      return;
    }
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    isDraggingRef.current = true;
    velocityRef.current = 0;
    pointerDragRef.current = {
      pointerId: e.pointerId,
      lastPointerAngle: getPointerAngleDeg(e.clientX, e.clientY),
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
      lastMoveTime: performance.now(),
    };
  };

  const handleOrbitPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = pointerDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const dist = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
    if (!drag.moved && dist > 7) {
      drag.moved = true;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic event capture errors
      }
    }
    if (!drag.moved) return;

    const nextAngle = getPointerAngleDeg(e.clientX, e.clientY);
    const delta = normalizeDeg(nextAngle - drag.lastPointerAngle);
    const now = performance.now();
    const dt = Math.max(8, now - drag.lastMoveTime);

    drag.lastPointerAngle = nextAngle;
    drag.lastMoveTime = now;

    const updated = rotationRef.current + delta;
    rotationRef.current = updated;
    velocityRef.current = (delta / dt) * 14;
    applyWheelTransform(updated);
    commitIndexIfChanged(resolveNearestIndex(updated));
  };

  const finishOrbitDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = pointerDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    pointerDragRef.current = null;
    isDraggingRef.current = false;

    if (drag.moved) {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
      const projected = rotationRef.current + velocityRef.current * 4.5;
      const snapSteps = Math.round(projected / stepDeg);
      targetRotationRef.current = snapSteps * stepDeg;
      startSpringAnimation();
    }
  };

  const activeEvent = events[focusedIndex] || events[0];
  const activeNightTables = tablesByNight[activeEvent?.id || 'sat-5'] || [];
  const openCount = useMemo(
    () => activeNightTables.filter((t) => t.status === 'available').length,
    [activeNightTables]
  );

  return (
    <section
      aria-label="Interpol Cebu Upcoming Event Orbit"
      className={`relative flex-1 min-h-0 flex flex-col items-center justify-between px-4 pb-4 pt-1 select-none transition-[filter,transform,opacity] duration-300 ${
        modalOpen ? 'blur-md scale-[0.98] opacity-55 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Subtle Top Instruction Caption */}
      <div className="shrink-0 text-center space-y-0.5">
        <p className="text-[10px] font-extrabold uppercase tracking-[0.26em] text-purple-300/75">
          Upcoming Nights • Cebu IT Park
        </p>
        <p className="text-[11px] text-purple-200/55 font-medium">
          Spin or tap an orbiting night • Tap center orb to reserve
        </p>
      </div>

      {/* TRUE 1:1 SQUARE EVENT ORBIT STAGE */}
      <div className="relative flex-1 min-h-0 w-full flex items-center justify-center">
        <div
          ref={dialContainerRef}
          onPointerDown={handleOrbitPointerDown}
          onPointerMove={handleOrbitPointerMove}
          onPointerUp={finishOrbitDrag}
          onPointerCancel={finishOrbitDrag}
          style={{ touchAction: 'none', userSelect: 'none' }}
          className="relative w-[344px] h-[344px] aspect-square flex items-center justify-center"
        >
          {/* Ambient Orbital Halo & Subtle Guide Ring */}
          <div
            aria-hidden="true"
            style={{
              width: `${ORBIT_RADIUS_PX * 2}px`,
              height: `${ORBIT_RADIUS_PX * 2}px`,
            }}
            className="pointer-events-none absolute rounded-full border border-purple-400/15 shadow-[0_0_64px_rgba(139,92,246,0.12)]"
          />

          {/* 12 O'Clock Active Alignment Notch */}
          <div
            aria-hidden="true"
            style={{ top: `calc(50% - ${ORBIT_RADIUS_PX + 36}px)` }}
            className="pointer-events-none absolute left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-sm rotate-45 bg-amber-300/80 shadow-[0_0_10px_rgba(252,211,77,0.8)]"
          />

          {/* GPU-ROTATED ORBITAL NODES RING */}
          <div
            ref={wheelRingRef}
            className="absolute inset-0 will-change-transform pointer-events-none"
          >
            {events.map((night, idx) => {
              const angleDeg = idx * stepDeg - 90;
              const rad = (angleDeg * Math.PI) / 180;
              const x = Math.cos(rad) * ORBIT_RADIUS_PX;
              const y = Math.sin(rad) * ORBIT_RADIUS_PX;
              const isFocused = idx === focusedIndex;
              const { dow, md } = splitDateParts(night.label);
              const nightTables = tablesByNight[night.id] || [];
              const nightOpen = nightTables.filter((t) => t.status === 'available').length;

              return (
                <div
                  key={night.id}
                  style={{
                    left: `calc(50% + ${x.toFixed(2)}px)`,
                    top: `calc(50% + ${y.toFixed(2)}px)`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className="absolute w-[66px] h-[66px] pointer-events-auto"
                >
                  <div
                    ref={(el) => {
                      nodeInnerRefs.current[idx] = el;
                    }}
                    className="w-full h-full will-change-transform"
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (pointerDragRef.current?.moved) return;
                        if (isFocused) {
                          onOpenReservationModal(night.id);
                        } else {
                          snapToEventIndex(idx);
                        }
                      }}
                      aria-label={`${night.label} — ${night.promoTitle} (${nightOpen} tables open)`}
                      aria-pressed={isFocused}
                      className={`group relative w-full h-full rounded-full flex flex-col items-center justify-center text-center transition-[border-color,box-shadow,background-color] duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 ${
                        isFocused
                          ? 'bg-gradient-to-b from-[#2E165A] via-[#1B0D38] to-[#0E0720] border-2 border-amber-300/85 shadow-[0_0_24px_rgba(229,184,105,0.42),inset_0_1px_10px_rgba(255,255,255,0.2)] scale-105'
                          : 'bg-[#110A22]/90 hover:bg-[#1A1033] border border-purple-400/30 shadow-[0_6px_20px_rgba(0,0,0,0.65)]'
                      }`}
                    >
                      <span
                        className={`text-[8.5px] font-extrabold tracking-[0.16em] leading-none ${
                          isFocused ? 'text-amber-300' : 'text-purple-300/75'
                        }`}
                      >
                        {dow}
                      </span>
                      <span className="font-display font-extrabold text-[12px] text-white leading-tight mt-0.5 tabular-nums">
                        {md}
                      </span>
                      <span
                        className={`text-[7.5px] font-bold uppercase tracking-wider mt-0.5 truncate max-w-[54px] ${
                          isFocused ? 'text-purple-100/95' : 'text-purple-300/60'
                        }`}
                      >
                        {nightOpen} OPEN
                      </span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* CENTER HERO EVENT ORB (TAP TO OPEN UNIFIED RESERVATION MODAL) */}
          {activeEvent && (
            <button
              type="button"
              data-center-orb="true"
              onClick={() => onOpenReservationModal(activeEvent.id)}
              aria-label={`Reserve a table for ${activeEvent.promoTitle} on ${activeEvent.label}`}
              className="group relative z-10 w-[178px] h-[178px] rounded-full overflow-hidden flex flex-col items-center justify-center p-4 text-center cursor-pointer transition-transform duration-200 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300 border border-purple-300/45 shadow-[0_0_50px_rgba(139,92,246,0.42),inset_0_1px_18px_rgba(255,255,255,0.18)]"
              style={{
                background: activeEvent.promoFallbackGradient,
              }}
            >
              {/* Promo Backdrop Image Watermark + Midnight Scrim */}
              <img
                src={activeEvent.promoImage}
                alt=""
                aria-hidden="true"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                }}
                className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-35 mix-blend-lighten transition-opacity duration-300"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'radial-gradient(circle at 50% 38%, rgba(16, 10, 32, 0.38) 0%, rgba(9, 5, 18, 0.86) 72%, rgba(7, 4, 15, 0.96) 100%)',
                }}
              />

              {/* Inner Double Ring */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-1.5 rounded-full border border-white/15 group-hover:border-amber-300/45 transition-colors"
              />

              {/* Focused Event Details */}
              <div className="relative z-10 flex flex-col items-center justify-center space-y-1">
                <span className="text-[9px] font-extrabold uppercase tracking-[0.18em] text-amber-300/95 drop-shadow">
                  {activeEvent.label} • {activeEvent.doorsOpen}
                </span>

                <h2
                  style={{ textShadow: activeEvent.promoGlowCss }}
                  className="font-display font-extrabold text-[17px] leading-tight tracking-wide uppercase text-white px-1"
                >
                  {activeEvent.promoTitle}
                </h2>

                <p className="text-[9px] font-medium leading-snug text-purple-100/80 line-clamp-2 max-w-[144px]">
                  {activeEvent.promoSubtitle}
                </p>

                <span className="mt-1.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/10 group-hover:bg-purple-500/35 border border-purple-300/40 text-[9.5px] font-extrabold uppercase tracking-[0.14em] text-white transition-colors">
                  <span>Reserve Table</span>
                  <span aria-hidden="true">→</span>
                </span>
              </div>
            </button>
          )}
        </div>
      </div>

      {/* ARCHITECTURAL LOW-RADIUS FOOTER (ZERO PILL SHAPES) */}
      <div className="shrink-0 w-full space-y-2">
        {activeBooking && (
          <button
            type="button"
            onClick={onOpenActivePass}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#140C28]/90 hover:bg-[#1B1036] border border-emerald-400/45 shadow-[0_8px_24px_rgba(0,0,0,0.55)] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-sm bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)] shrink-0" />
                <span className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-emerald-300">
                  Active Reservation • {activeBooking.dateLabel}
                </span>
              </div>
              <p className="font-display font-bold text-xs text-white truncate mt-0.5">
                {activeBooking.tableName} • {activeBooking.passCode}
              </p>
            </div>
            <span className="shrink-0 px-2.5 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/45 text-[10px] font-extrabold uppercase tracking-wider text-emerald-100">
              QR Pass →
            </span>
          </button>
        )}

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => activeEvent && onOpenReservationModal(activeEvent.id)}
            className="flex-1 py-2.5 px-3.5 rounded-lg bg-gradient-to-r from-[#2A1252] via-[#3E1B78] to-[#2A1252] hover:brightness-110 border border-purple-400/40 text-xs font-display font-extrabold uppercase tracking-[0.14em] text-white shadow-[0_6px_22px_rgba(124,58,237,0.28)] flex items-center justify-between transition-all cursor-pointer"
          >
            <span>Explore Floor Plan</span>
            <span className="text-[10.5px] font-bold text-purple-200/90 tabular-nums">
              {openCount} Open →
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenPolicies}
            className="shrink-0 py-2.5 px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-purple-400/25 text-[10.5px] font-bold uppercase tracking-wider text-purple-200/80 hover:text-white transition-colors cursor-pointer"
          >
            VIP Rules
          </button>
        </div>
      </div>
    </section>
  );
}
