'use client';

import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import { formatPhpCurrency } from '@nix/database';

interface BillOutCellularBarProps {
  /** Active bill balance due in PHP (used for accessible screen-reader labeling) */
  totalPhp: number;
  /** Stable boolean controlling whether the 3 payment buttons are split open */
  isSplitOpen: boolean;
  /** Callback to toggle split state */
  onSplitOpenChange: (nextOpen: boolean) => void;
  /** Active booth ID — resets split state strictly when switching booths */
  selectedBoothId?: string;
  /** Visual palette for the collapsed BILL OUT capsule (the 3 revealed buttons stay untouched) */
  theme?: 'violet' | 'gold';
  /** Exact existing InstaPay, Cash, and Maya button elements — preserved 100% unchanged */
  leftButton: ReactNode;
  centerButton: ReactNode;
  rightButton: ReactNode;
}

/**
 * Standalone top-level closeout bar with deterministic, GPU-accelerated
 * horizontal cellular split from a single BILL OUT pill into 3 existing buttons.
 * Reforms automatically on any outside tap when split open.
 */
export function BillOutCellularBar({
  totalPhp,
  isSplitOpen,
  onSplitOpenChange,
  selectedBoothId,
  theme = 'violet',
  leftButton,
  centerButton,
  rightButton,
}: BillOutCellularBarProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  // Reset strictly when switching to a different booth (never on general re-renders)
  useEffect(() => {
    onSplitOpenChange(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedBoothId]);

  // Tap-anywhere-outside listener active only while split open -> smoothly reforms into BILL OUT
  useEffect(() => {
    if (!isSplitOpen) return;
    const handleOutsidePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (containerRef.current && target && containerRef.current.contains(target)) {
        return;
      }
      onSplitOpenChange(false);
    };
    document.addEventListener('pointerdown', handleOutsidePointerDown);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointerDown);
    };
  }, [isSplitOpen, onSplitOpenChange]);

  const safeTotalPhp = Number.isFinite(totalPhp) ? Math.max(0, totalPhp) : 0;
  const formattedTotal = formatPhpCurrency(safeTotalPhp);

  const handleBillOutClick = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    onSplitOpenChange(true);
  };

  return (
    <div
      ref={containerRef}
      className="relative h-[60px] w-full"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      {/* State A (!isSplitOpen): Single full-width BILL OUT pill */}
      <button
        type="button"
        onClick={handleBillOutClick}
        aria-expanded={isSplitOpen}
        aria-hidden={isSplitOpen}
        tabIndex={isSplitOpen ? -1 : 0}
        aria-label={`Bill Out ${formattedTotal}. Tap to reveal InstaPay, Cash, and Maya payment options`}
        className={`absolute inset-0 w-full h-full rounded-2xl border font-semibold tracking-wide hover:brightness-110 active:scale-[0.985] flex items-center justify-center overflow-hidden transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] will-change-transform ${
          theme === 'gold'
            ? 'bg-gradient-to-r from-[#2E210C] via-[#4A3512] to-[#2E210C] border-[#E5B869]/50 text-[#F7DC9E] shadow-[0_0_24px_rgba(229,184,105,0.28)]'
            : 'bg-gradient-to-r from-[#28104E] via-[#3D1873] to-[#28104E] border-purple-400/30 text-white shadow-[0_0_24px_rgba(124,58,237,0.28)]'
        } ${
          isSplitOpen
            ? 'opacity-0 scale-x-[1.06] scale-y-[0.82] pointer-events-none z-0'
            : 'opacity-100 scale-x-100 scale-y-100 pointer-events-auto z-10'
        }`}
      >
        {/* Subtle champagne-amber top hairline highlight */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent to-transparent ${
            theme === 'gold' ? 'via-[#E5B869]/65' : 'via-amber-300/45'
          }`}
        />
        <span className="relative z-10 font-display text-sm font-extrabold tracking-[0.12em] uppercase">
          BILL OUT
        </span>
      </button>

      {/* State B (isSplitOpen): 3 existing buttons budding outward horizontally from center */}
      <div
        aria-hidden={!isSplitOpen}
        className={`absolute inset-0 grid grid-cols-3 gap-2.5 h-full ${
          isSplitOpen ? 'pointer-events-auto z-10' : 'pointer-events-none z-0'
        }`}
      >
        {/* Left button (InstaPay): translateX(100%) scaleX(0.6) opacity-0 -> translateX(0) scaleX(1) opacity-100 */}
        <div
          onClick={(e) => e.stopPropagation()}
          className={`flex [&>*]:w-full [&>*]:h-full transition-all duration-[350ms] ease-[cubic-bezier(0.22,1.35,0.36,1)] will-change-transform ${
            isSplitOpen
              ? 'translate-x-0 scale-x-100 opacity-100'
              : 'translate-x-full scale-x-[0.6] opacity-0'
          }`}
        >
          {leftButton}
        </div>

        {/* Center button (Cash): scaleX(0.5) opacity-0 -> scaleX(1) opacity-100 */}
        <div
          onClick={(e) => e.stopPropagation()}
          className={`flex [&>*]:w-full [&>*]:h-full transition-all duration-[350ms] ease-[cubic-bezier(0.22,1.35,0.36,1)] will-change-transform ${
            isSplitOpen
              ? 'scale-x-100 opacity-100'
              : 'scale-x-[0.5] opacity-0'
          }`}
        >
          {centerButton}
        </div>

        {/* Right button (Maya): translateX(-100%) scaleX(0.6) opacity-0 -> translateX(0) scaleX(1) opacity-100 */}
        <div
          onClick={(e) => e.stopPropagation()}
          className={`flex [&>*]:w-full [&>*]:h-full transition-all duration-[350ms] ease-[cubic-bezier(0.22,1.35,0.36,1)] will-change-transform ${
            isSplitOpen
              ? 'translate-x-0 scale-x-100 opacity-100'
              : '-translate-x-full scale-x-[0.6] opacity-0'
          }`}
        >
          {rightButton}
        </div>
      </div>
    </div>
  );
}
