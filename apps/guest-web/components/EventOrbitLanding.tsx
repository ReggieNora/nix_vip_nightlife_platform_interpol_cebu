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

function formatShortEdgeDate(label: string): { dow: string; md: string; inline: string } {
  const parts = label.split(',').map((s) => s.trim());
  const dow = (parts[0] || 'SAT').toUpperCase();
  const md = (parts[1] || label).toUpperCase();
  return {
    dow,
    md,
    inline: `${dow} • ${md}`,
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
  const activeIndex = useMemo(() => {
    const idx = events.findIndex((e) => e.id === selectedDate);
    return idx >= 0 ? idx : 0;
  }, [events, selectedDate]);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageWidth, setStageWidth] = useState<number>(390);
  const [dragOffsetX, setDragOffsetX] = useState<number>(0);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastTime: number;
    velocityX: number;
    axis: 'undecided' | 'horizontal' | 'vertical';
    moved: boolean;
  } | null>(null);
  const suppressClickUntilRef = useRef<number>(0);

  // Keep stageWidth synced to actual viewport container width so side orbs anchor flush to screen edges
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const updateWidth = () => {
      if (el.clientWidth > 0) {
        setStageWidth(el.clientWidth);
      }
    };
    updateWidth();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateWidth);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  const goToIndex = useCallback(
    (nextIdx: number) => {
      const clamped = Math.max(0, Math.min(events.length - 1, nextIdx));
      if (events[clamped]) {
        onSelectDate(events[clamped].id);
      }
    },
    [events, onSelectDate]
  );

  // Keyboard Left / Right arrow navigation
  useEffect(() => {
    if (modalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' && activeIndex > 0) {
        goToIndex(activeIndex - 1);
      } else if (e.key === 'ArrowRight' && activeIndex < events.length - 1) {
        goToIndex(activeIndex + 1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeIndex, events.length, goToIndex, modalOpen]);

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastTime: performance.now(),
      velocityX: 0,
      axis: 'undecided',
      moved: false,
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;

    if (drag.axis === 'undecided') {
      if (Math.abs(dx) < 7 && Math.abs(dy) < 7) return;
      if (Math.abs(dy) > Math.abs(dx)) {
        drag.axis = 'vertical';
        dragStateRef.current = null;
        return;
      }
      drag.axis = 'horizontal';
      drag.moved = true;
      setIsDragging(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic pointer capture errors
      }
    }

    if (drag.axis !== 'horizontal') return;

    const now = performance.now();
    const dt = Math.max(8, now - drag.lastTime);
    drag.velocityX = (e.clientX - drag.lastX) / dt;
    drag.lastX = e.clientX;
    drag.lastTime = now;

    // Rubber-band resistance when pulling past first or last event
    const atStartPullingRight = activeIndex === 0 && dx > 0;
    const atEndPullingLeft = activeIndex === events.length - 1 && dx < 0;
    const dampedDx = atStartPullingRight || atEndPullingLeft ? dx * 0.26 : dx;

    setDragOffsetX(dampedDx);
  };

  const finishStagePointerDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragStateRef.current = null;

    if (drag.moved) {
      suppressClickUntilRef.current = performance.now() + 180;
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }

      const dx = e.clientX - drag.startX;
      const vx = drag.velocityX;
      const swipeThreshold = Math.min(56, stageWidth * 0.16);

      if ((dx < -swipeThreshold || vx < -0.35) && activeIndex < events.length - 1) {
        goToIndex(activeIndex + 1);
      } else if ((dx > swipeThreshold || vx > 0.35) && activeIndex > 0) {
        goToIndex(activeIndex - 1);
      }
    }

    setIsDragging(false);
    setDragOffsetX(0);
  };

  const activeEvent = events[activeIndex] || events[0];
  const activeNightTables = tablesByNight[activeEvent?.id || 'sat-5'] || [];
  const openCount = useMemo(
    () => activeNightTables.filter((t) => t.status === 'available').length,
    [activeNightTables]
  );

  const halfViewport = Math.max(160, stageWidth / 2);
  const dragProgress = dragOffsetX / halfViewport;

  return (
    <section
      aria-label="Interpol Cebu Upcoming Event Carousel"
      className={`relative flex-1 min-h-0 w-full flex flex-col justify-between pb-4 pt-1 select-none transition-[filter,transform,opacity] duration-300 ${
        modalOpen ? 'blur-md scale-[0.98] opacity-55 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Subtle Top Venue Caption */}
      <div className="shrink-0 px-4 text-center space-y-0.5">
        <p className="text-[10px] font-extrabold uppercase tracking-[0.26em] text-purple-300/75">
          Upcoming Nights • Cebu IT Park
        </p>
        <p className="text-[11px] text-purple-200/55 font-medium">
          Swipe or tap side orbs to switch nights
        </p>
      </div>

      {/* 3-ORB HORIZONTAL SWIPE / TAP CAROUSEL STAGE (FLUSH TO VIEWPORT EDGES) */}
      <div
        ref={stageRef}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={finishStagePointerDrag}
        onPointerCancel={finishStagePointerDrag}
        style={{ touchAction: 'pan-y', userSelect: 'none' }}
        className="relative flex-1 min-h-[300px] w-full overflow-hidden flex items-center justify-center"
      >
        {/* Subtle Horizontal Horizon Glow Connecting the 3 Orbs */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-[1px] bg-gradient-to-r from-transparent via-purple-400/20 to-transparent"
        />

        {events.map((night, idx) => {
          // Relative slot position: 0 = center, -1 = left edge (-translate-x-1/2), +1 = right edge (+translate-x-1/2)
          const rel = idx - activeIndex + dragProgress;
          const absRel = Math.abs(rel);

          // Skip rendering orbs far outside the 3-orb window
          if (absRel > 1.85) return null;

          const translateX = rel * halfViewport;
          const clampedDist = Math.min(1, absRel);
          // Center orb = 248px (scale 1.0); Left/Right peeking edge orbs = ~146px (scale 0.59)
          const scale = 1 - 0.41 * clampedDist;
          const opacity =
            absRel <= 1
              ? 1 - 0.42 * absRel
              : Math.max(0, 0.58 * (1 - (absRel - 1) / 0.75));
          const centerContentOpacity = Math.max(0, 1 - absRel * 2.1);
          const sideLabelOpacity = Math.max(0, Math.min(1, (absRel - 0.35) * 1.8));
          const backdropBlurPx = (clampedDist * 2.2).toFixed(2);

          const isCenterSelected = idx === activeIndex;
          const isLeftEdge = rel < -0.15;
          const isRightEdge = rel > 0.15;
          const shortDate = formatShortEdgeDate(night.label);
          const nightTables = tablesByNight[night.id] || [];
          const nightOpenCount = nightTables.filter((t) => t.status === 'available').length;

          return (
            <button
              key={night.id}
              type="button"
              onClick={() => {
                if (performance.now() < suppressClickUntilRef.current) return;
                if (isCenterSelected) {
                  onOpenReservationModal(night.id);
                } else {
                  goToIndex(idx);
                }
              }}
              aria-label={
                isCenterSelected
                  ? `${night.promoTitle} on ${night.label} at ${night.doorsOpen} — Tap to reserve table`
                  : `Switch to ${night.label} (${night.promoTitle})`
              }
              aria-current={isCenterSelected ? 'true' : undefined}
              style={{
                left: '50%',
                top: '50%',
                transform: `translate3d(calc(-50% + ${translateX.toFixed(1)}px), -50%, 0) scale(${scale.toFixed(4)})`,
                opacity: Number(opacity.toFixed(3)),
                zIndex: isCenterSelected ? 20 : 10,
                background: night.promoFallbackGradient,
              }}
              className={`group absolute w-[248px] h-[248px] rounded-full overflow-hidden flex flex-col items-center justify-center text-center cursor-pointer will-change-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300 ${
                isDragging
                  ? 'transition-none'
                  : 'transition-[transform,opacity,box-shadow,border-color] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
              } ${
                isCenterSelected
                  ? 'border border-purple-300/50 shadow-[0_0_64px_rgba(139,92,246,0.42),inset_0_1px_22px_rgba(255,255,255,0.2)] active:scale-[0.97]'
                  : 'border border-purple-400/30 shadow-[0_0_32px_rgba(0,0,0,0.85)] hover:border-purple-300/55'
              }`}
            >
              {/* Promo Image Backdrop (Softly blurred when peeking on left/right edges) */}
              <img
                src={night.promoImage}
                alt=""
                aria-hidden="true"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                }}
                style={{
                  filter: Number(backdropBlurPx) > 0.1 ? `blur(${backdropBlurPx}px)` : undefined,
                }}
                className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-35 mix-blend-lighten"
              />

              {/* Radial Midnight Vignette & Lower-Arc Scrim for Crisp Bottom Date Readout */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'radial-gradient(circle at 50% 34%, rgba(16, 10, 32, 0.34) 0%, rgba(9, 5, 18, 0.86) 68%, rgba(6, 3, 13, 0.97) 100%)',
                }}
              />

              {/* Inner Architectural Hairline Ring */}
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute inset-2 rounded-full border transition-colors ${
                  isCenterSelected
                    ? 'border-white/15 group-hover:border-amber-300/45'
                    : 'border-purple-300/15'
                }`}
              />

              {/* ========================================================= */}
              {/* CENTER SELECTED EVENT CONTENT (DATE ANCHORED AT BOTTOM)   */}
              {/* ========================================================= */}
              <div
                aria-hidden={!isCenterSelected}
                style={{ opacity: Number(centerContentOpacity.toFixed(3)) }}
                className="relative z-10 w-full h-full px-5 pt-7 pb-5 flex flex-col items-center justify-between pointer-events-none"
              >
                {/* Top/Middle Focal Area: Event Title, Short Tagline & Architectural Reserve CTA */}
                <div className="flex-1 flex flex-col items-center justify-center space-y-2">
                  <h2
                    style={{ textShadow: night.promoGlowCss }}
                    className="font-display font-extrabold text-[22px] leading-[1.08] tracking-wide uppercase text-white"
                  >
                    {night.promoTitle}
                  </h2>

                  <p className="text-[10px] font-medium leading-snug text-purple-100/80 line-clamp-2 max-w-[186px]">
                    {night.promoSubtitle}
                  </p>

                  <span className="mt-1 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-white/10 group-hover:bg-purple-500/35 border border-purple-300/45 text-[10px] font-extrabold uppercase tracking-[0.15em] text-white shadow-[0_4px_16px_rgba(0,0,0,0.45)] transition-colors">
                    <span>Reserve Table</span>
                    <span aria-hidden="true">→</span>
                  </span>
                </div>

                {/* Bottom Arc Anchor: Event Date, Door Time & Available Table Count */}
                <div className="shrink-0 pt-2 border-t border-white/10 w-[164px] flex flex-col items-center">
                  <span className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-amber-300/95 tabular-nums drop-shadow">
                    {night.label.toUpperCase()} • {night.doorsOpen}
                  </span>
                  <span className="text-[8.5px] font-bold uppercase tracking-[0.18em] text-purple-200/70 mt-0.5 tabular-nums">
                    {nightOpenCount} Tables Available
                  </span>
                </div>
              </div>

              {/* ========================================================= */}
              {/* PEEKING EDGE ORB LABEL (POSITIONED ON VISIBLE INNER HALF) */}
              {/* ========================================================= */}
              {(isLeftEdge || isRightEdge) && (
                <div
                  aria-hidden={isCenterSelected}
                  style={{ opacity: Number(sideLabelOpacity.toFixed(3)) }}
                  className={`pointer-events-none absolute inset-y-0 z-20 flex flex-col justify-center ${
                    isLeftEdge
                      ? 'right-3 items-center text-center w-[108px]'
                      : 'left-3 items-center text-center w-[108px]'
                  }`}
                >
                  <span className="font-display font-extrabold text-[14px] uppercase tracking-[0.12em] text-amber-200/95 whitespace-nowrap tabular-nums drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
                    {shortDate.inline}
                  </span>
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* Subtle Low-Radius Event Position Indicator + Architectural Footer (Zero Pill Shapes) */}
      <div className="shrink-0 px-4 w-full space-y-3">
        {/* Minimal Rectangular Step Indicators */}
        <div className="flex items-center justify-center gap-1.5" role="tablist" aria-label="Event nights">
          {events.map((night, idx) => {
            const active = idx === activeIndex;
            return (
              <button
                key={night.id}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={`${night.label} — ${night.promoTitle}`}
                onClick={() => goToIndex(idx)}
                className={`h-1.5 rounded-xs transition-all duration-300 cursor-pointer ${
                  active
                    ? 'w-6 bg-amber-300 shadow-[0_0_8px_rgba(252,211,77,0.65)]'
                    : 'w-2 bg-purple-300/25 hover:bg-purple-300/50'
                }`}
              />
            );
          })}
        </div>

        {activeBooking && (
          <button
            type="button"
            onClick={onOpenActivePass}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#140C28]/90 hover:bg-[#1B1036] border border-emerald-400/45 shadow-[0_8px_24px_rgba(0,0,0,0.55)] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-xs bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)] shrink-0" />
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
