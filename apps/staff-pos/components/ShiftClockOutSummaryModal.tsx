'use client';

import { useEffect } from 'react';
import { formatPhpCurrency } from '@nix/database';
import { NIX_CAT_EMBLEM } from '@nix/ui';
import { formatClockTime, type StaffProfileId } from './staffAttendance';

export interface ShiftClockOutSummary {
  staffId: StaffProfileId;
  staffName: string;
  shortName: string;
  roleLabel: string;
  clockedInAtIso: string;
  clockedOutAtIso: string;
  durationLabel: string;
  totalSalesPhp: number;
  ticketCount: number;
  bottlesSoldCount: number;
  topSellingBottleName: string;
  topSellingBottleQty: number;
  topSellingBottleRevenuePhp: number;
}

interface ShiftClockOutSummaryModalProps {
  summary: ShiftClockOutSummary | null;
  onDone: () => void;
}

export function ShiftClockOutSummaryModal({
  summary,
  onDone,
}: ShiftClockOutSummaryModalProps) {
  useEffect(() => {
    if (!summary) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDone();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [summary, onDone]);

  if (!summary) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="shift-complete-heading"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-5"
    >
      <div className="w-full max-w-[360px] rounded-[2rem] bg-plum/95 backdrop-blur-xl border border-purple-400/35 p-6 text-center space-y-4 shadow-[0_24px_80px_rgba(0,0,0,0.92),0_0_44px_rgba(168,85,247,0.28)]">
        {/* Header: Borderless Glowing Nix Cat + Shift Complete + Employee Name & Role */}
        <div className="space-y-1.5">
          <svg
            className="w-11 h-11 mx-auto text-purple-300 drop-shadow-[0_0_16px_rgba(168,85,247,0.55)]"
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

          <h2
            id="shift-complete-heading"
            className="font-display font-extrabold text-2xl text-white tracking-tight leading-tight pt-1"
          >
            Shift Complete
          </h2>
          <p className="text-xs font-semibold text-purple-300/85">
            {summary.shortName} • {summary.roleLabel}
          </p>
        </div>

        {/* Shift Duration Breakdown */}
        <div className="rounded-2xl bg-midnight/85 border border-purple-500/20 p-3.5 space-y-2.5 tabular-nums">
          <div>
            <span className="text-[9px] uppercase tracking-[0.2em] font-bold text-purple-300/75 block">
              Total Shift Duration
            </span>
            <p className="font-display font-extrabold text-2xl text-emerald-300 mt-0.5 leading-tight">
              {summary.durationLabel}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-purple-500/15 text-xs">
            <div className="rounded-xl bg-plum/70 px-2.5 py-1.5">
              <span className="block text-[9px] uppercase tracking-wider text-purple-300/70 font-bold">
                Clocked In
              </span>
              <span className="font-bold text-white block mt-0.5">
                {formatClockTime(summary.clockedInAtIso)}
              </span>
            </div>
            <div className="rounded-xl bg-plum/70 px-2.5 py-1.5">
              <span className="block text-[9px] uppercase tracking-wider text-purple-300/70 font-bold">
                Clocked Out
              </span>
              <span className="font-bold text-white block mt-0.5">
                {formatClockTime(summary.clockedOutAtIso)}
              </span>
            </div>
          </div>
        </div>

        {/* Personal Sales & Ticket Performance */}
        <div className="rounded-2xl bg-midnight/85 border border-purple-500/20 p-3.5 space-y-2.5 text-left tabular-nums">
          <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-purple-500/15">
            <span className="text-[10px] uppercase tracking-wider font-bold text-purple-300/80">
              Total Sales Generated
            </span>
            <span className="font-display font-extrabold text-lg text-white">
              {formatPhpCurrency(summary.totalSalesPhp)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-purple-300/75 font-medium">Tickets &amp; Bottles Sold</span>
            <span className="font-bold text-purple-100">
              {summary.ticketCount} {summary.ticketCount === 1 ? 'ticket' : 'tickets'} •{' '}
              {summary.bottlesSoldCount} {summary.bottlesSoldCount === 1 ? 'bottle' : 'bottles'}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-purple-300/75 font-medium shrink-0">Top Selling Bottle</span>
            <span className="font-bold text-white truncate text-right">
              {summary.topSellingBottleName !== '—'
                ? `${summary.topSellingBottleName} (×${summary.topSellingBottleQty})`
                : '—'}
            </span>
          </div>
        </div>

        {/* Dismiss Action */}
        <button
          type="button"
          onClick={onDone}
          className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-600 hover:brightness-110 active:scale-[0.99] text-white font-display font-extrabold text-sm tracking-wide violet-glow-btn transition-all"
        >
          Done
        </button>
      </div>
    </div>
  );
}
