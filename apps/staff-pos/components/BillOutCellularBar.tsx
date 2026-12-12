'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { formatPhpCurrency } from '@nix/database';

type CellularPhase = 'collapsed' | 'pinching' | 'split' | 'remerging';

interface BillOutCellularBarProps {
  /** Active bill balance due in PHP (formatted dynamically into BILL OUT • ₱{total}) */
  totalPhp: number;
  /** Controlled split flag so parent headers can show a reset `×` pill and reset on booth change */
  isSplit: boolean;
  /** Callback when staff initiates split or finishes collapsing */
  onSplitChange: (nextSplit: boolean) => void;
  /** Reset key (e.g., active booth code) — instantly resets to collapsed BILL OUT on change */
  resetKey?: string;
  /** Exact existing InstaPay, Cash, and Maya button elements — preserved 100% unchanged */
  leftButton: ReactNode;
  centerButton: ReactNode;
  rightButton: ReactNode;
}

const PINCH_DURATION_MS = 185;
const SPLIT_GLOW_DURATION_MS = 460;
const REMERGE_DURATION_MS = 190;

export function BillOutCellularBar({
  totalPhp,
  isSplit,
  onSplitChange,
  resetKey,
  leftButton,
  centerButton,
  rightButton,
}: BillOutCellularBarProps) {
  const [phase, setPhase] = useState<CellularPhase>(isSplit ? 'split' : 'collapsed');
  const [showGapGlow, setShowGapGlow] = useState(false);
  const [justMerged, setJustMerged] = useState(false);
  const timerRef = useRef<number | null>(null);
  const glowTimerRef = useRef<number | null>(null);
  const prevResetKeyRef = useRef(resetKey);

  const clearTimers = () => {
    if (typeof window === 'undefined') return;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (glowTimerRef.current !== null) {
      window.clearTimeout(glowTimerRef.current);
      glowTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearTimers();
  }, []);

  // Handle instant reset on booth change AND smooth reverse fusion on manual `×` collapse
  useEffect(() => {
    if (prevResetKeyRef.current !== resetKey) {
      prevResetKeyRef.current = resetKey;
      clearTimers();
      setShowGapGlow(false);
      setJustMerged(false);
      setPhase('collapsed');
      if (isSplit) {
        onSplitChange(false);
      }
      return;
    }

    if (!isSplit && phase === 'split') {
      clearTimers();
      setShowGapGlow(false);
      setPhase('remerging');
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        setPhase('collapsed');
        setJustMerged(true);
      }, REMERGE_DURATION_MS);
    } else if (!isSplit && phase === 'pinching') {
      clearTimers();
      setShowGapGlow(false);
      setPhase('collapsed');
    } else if (isSplit && phase === 'collapsed') {
      setPhase('split');
    }
  }, [resetKey, isSplit, phase, onSplitChange]);

  const handleBillOutTap = () => {
    if (phase !== 'collapsed') return;
    clearTimers();
    setJustMerged(false);
    setPhase('pinching');

    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setPhase('split');
      setShowGapGlow(true);
      onSplitChange(true);

      glowTimerRef.current = window.setTimeout(() => {
        glowTimerRef.current = null;
        setShowGapGlow(false);
      }, SPLIT_GLOW_DURATION_MS);
    }, PINCH_DURATION_MS);
  };

  const safeTotalPhp = Number.isFinite(totalPhp) ? Math.max(0, totalPhp) : 0;
  const formattedTotal = formatPhpCurrency(safeTotalPhp);

  if (phase === 'collapsed' || phase === 'pinching') {
    const isPinching = phase === 'pinching';
    return (
      <div className="relative h-[64px] w-full">
        <button
          type="button"
          onClick={handleBillOutTap}
          disabled={isPinching}
          aria-expanded={false}
          aria-label={`Bill Out ${formattedTotal}. Tap to reveal InstaPay, Cash, and Maya payment options`}
          className={`relative h-[64px] w-full overflow-hidden bg-gradient-to-r from-[#28104E] via-[#3D1873] to-[#28104E] border border-purple-400/30 text-white font-semibold tracking-wide rounded-2xl shadow-[0_0_24px_rgba(124,58,237,0.28)] hover:brightness-110 active:scale-[0.985] transition flex items-center justify-center ${
            isPinching
              ? 'cell-pinch-capsule'
              : justMerged
                ? 'cell-merge-capsule-in'
                : ''
          }`}
        >
          {/* Subtle champagne-amber luxury shimmer across the top hairline */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-amber-300/45 to-transparent"
          />

          {/* Emerging chromatic thirds during the pinch-and-stretch phase */}
          {isPinching && (
            <>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-[#14C8C8]/45 transition-opacity"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-1/3 w-1/3 bg-[#16A36E]/40 transition-opacity"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-0 w-1/3 bg-[#112432]/55 transition-opacity"
              />

              {/* Organic cleavage pinch points at 33.33% and 66.66% */}
              <span
                aria-hidden="true"
                className="cell-pinch-notch-top pointer-events-none absolute top-0 left-1/3 w-4 h-6 rounded-b-full bg-[#090512] shadow-[0_2px_10px_rgba(20,200,200,0.65)]"
              />
              <span
                aria-hidden="true"
                className="cell-pinch-notch-bottom pointer-events-none absolute bottom-0 left-1/3 w-4 h-6 rounded-t-full bg-[#090512] shadow-[0_-2px_10px_rgba(20,200,200,0.65)]"
              />
              <span
                aria-hidden="true"
                className="cell-pinch-notch-top pointer-events-none absolute top-0 left-2/3 w-4 h-6 rounded-b-full bg-[#090512] shadow-[0_2px_10px_rgba(117,238,165,0.65)]"
              />
              <span
                aria-hidden="true"
                className="cell-pinch-notch-bottom pointer-events-none absolute bottom-0 left-2/3 w-4 h-6 rounded-t-full bg-[#090512] shadow-[0_-2px_10px_rgba(117,238,165,0.65)]"
              />

              {/* Luminous violet-cyan-emerald tension seams right on the pinch axes */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-1 left-1/3 -translate-x-1/2 w-[3px] rounded-full bg-gradient-to-b from-purple-300 via-[#14C8C8] to-emerald-300 blur-[1.5px]"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-1 left-2/3 -translate-x-1/2 w-[3px] rounded-full bg-gradient-to-b from-purple-300 via-emerald-300 to-[#75EEA5] blur-[1.5px]"
              />
            </>
          )}

          <span
            className={`relative z-10 inline-flex items-center gap-2 font-display text-sm font-semibold tracking-[0.08em] uppercase tabular-nums ${
              isPinching ? 'cell-pinch-label-out' : ''
            }`}
          >
            <span>BILL OUT</span>
            <span className="text-amber-300/85">•</span>
            <span className="font-extrabold text-amber-100">{formattedTotal}</span>
          </span>
        </button>
      </div>
    );
  }

  const isRemerging = phase === 'remerging';

  return (
    <div className="relative h-[64px] w-full">
      {/* Brief violet-cyan-emerald edge glow inside the two opening cleavage gaps */}
      {showGapGlow && (
        <>
          <span
            aria-hidden="true"
            className="cell-gap-glow pointer-events-none absolute inset-y-0.5 left-1/3 z-20 w-3 rounded-full bg-gradient-to-b from-purple-400/95 via-[#14C8C8] to-emerald-400/95 blur-[5px]"
          />
          <span
            aria-hidden="true"
            className="cell-gap-glow pointer-events-none absolute inset-y-0.5 left-2/3 z-20 w-3 rounded-full bg-gradient-to-b from-purple-400/95 via-[#16A36E] to-[#75EEA5] blur-[5px]"
          />
        </>
      )}

      {/* Exact existing 3-button grid — buttons rendered 100% untouched inside spring slots */}
      <div className="grid grid-cols-3 gap-2 h-full">
        <div
          className={`flex [&>*]:w-full [&>*]:h-full ${
            isRemerging ? 'cell-remerge-left pointer-events-none' : 'cell-split-left'
          }`}
        >
          {leftButton}
        </div>
        <div
          className={`flex [&>*]:w-full [&>*]:h-full ${
            isRemerging ? 'cell-remerge-center pointer-events-none' : 'cell-split-center'
          }`}
        >
          {centerButton}
        </div>
        <div
          className={`flex [&>*]:w-full [&>*]:h-full ${
            isRemerging ? 'cell-remerge-right pointer-events-none' : 'cell-split-right'
          }`}
        >
          {rightButton}
        </div>
      </div>
    </div>
  );
}
