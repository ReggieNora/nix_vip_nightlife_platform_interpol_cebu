'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { formatPhpCurrency } from '@nix/database';
import { INTERPOL_CEBU_BRAND } from '@nix/ui';

export interface ZReadTopBottle {
  skuId: string;
  name: string;
  qty: number;
  revenuePhp: number;
}

export interface ZReadStaffRow {
  staffName: string;
  ticketCount: number;
  salesPhp: number;
}

export interface ShiftZReadData {
  grossRevenuePhp: number;
  settledGcashPhp: number;
  settledGcashCount: number;
  settledCashPhp: number;
  settledCashCount: number;
  openTabPhp: number;
  openBoothCount: number;
  totalTickets: number;
  waitingAtBarCount: number;
  bottlesPouredCount: number;
  totalItemsPouredCount: number;
  avgFulfillmentLabel: string;
  manualOverrideCount: number;
  manualOverridePhp: number;
  recalledCount: number;
  outOfStockCount: number;
  adjustedBoothMinsCount: number;
  topBottles: ZReadTopBottle[];
  staffLeaderboard: ZReadStaffRow[];
}

interface ShiftZReadModalProps {
  open: boolean;
  data: ShiftZReadData;
  onClose: () => void;
}

export function ShiftZReadModal({ open, data, onClose }: ShiftZReadModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);

  const zReadMeta = useMemo(() => {
    const now = new Date();
    const dateLabel = now.toLocaleDateString('en-PH', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
    const timeLabel = now.toLocaleTimeString('en-PH', {
      hour: 'numeric',
      minute: '2-digit',
    });
    const code = `Z-CEB-${String(now.getMonth() + 1).padStart(2, '0')}${String(
      now.getDate()
    ).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(
      now.getMinutes()
    ).padStart(2, '0')}`;
    return { dateLabel, timeLabel, code };
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      setCopiedSummary(false);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };

    dialog.addEventListener('close', handleClose);

    let pressedOutside = false;
    const supportsClosedBy =
      typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype;

    const isOutside = (e: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      );
    };

    const handlePointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const handlePointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e) && dialog.open) {
        dialog.close();
      }
      pressedOutside = false;
    };

    if (!supportsClosedBy) {
      dialog.addEventListener('pointerdown', handlePointerDown);
      dialog.addEventListener('pointerup', handlePointerUp);
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      if (!supportsClosedBy) {
        dialog.removeEventListener('pointerdown', handlePointerDown);
        dialog.removeEventListener('pointerup', handlePointerUp);
      }
    };
  }, [onClose]);

  const handleCopySummary = async () => {
    const lines = [
      `NIX VIP • ${INTERPOL_CEBU_BRAND.name.toUpperCase()} SHIFT Z-READ`,
      `Receipt: ${zReadMeta.code} | ${zReadMeta.dateLabel} ${zReadMeta.timeLabel}`,
      `----------------------------------------`,
      `Gross Nightly Revenue: ${formatPhpCurrency(data.grossRevenuePhp)}`,
      `  Settled GCash (${data.settledGcashCount}): ${formatPhpCurrency(data.settledGcashPhp)}`,
      `  Settled Cash (${data.settledCashCount}): ${formatPhpCurrency(data.settledCashPhp)}`,
      `  Open Tab Balance (${data.openBoothCount} booths): ${formatPhpCurrency(data.openTabPhp)}`,
      `----------------------------------------`,
      `Total Tickets: ${data.totalTickets} (Waiting: ${data.waitingAtBarCount})`,
      `Bottles Poured: ${data.bottlesPouredCount} (${data.totalItemsPouredCount} total items)`,
      `Avg Bar Speed (Sent -> Ready): ${data.avgFulfillmentLabel}`,
      `Manual Overrides: ${data.manualOverrideCount} (${formatPhpCurrency(data.manualOverridePhp)})`,
    ];

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(lines.join('\n'));
        setCopiedSummary(true);
        setTimeout(() => setCopiedSummary(false), 2200);
      }
    } catch {
      // Ignore clipboard restrictions
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="shift-zread-title"
      className="nix-detail-dialog"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="w-full max-h-[88dvh] rounded-[2rem] bg-plum/95 border border-purple-400/35 shadow-[0_24px_80px_rgba(0,0,0,0.9),0_0_40px_rgba(168,85,247,0.28)] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="shrink-0 px-5 pt-5 pb-3.5 border-b border-purple-500/20 flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/40 text-[10px] font-extrabold uppercase tracking-wider text-amber-200">
              End-of-Night Reconciliation
            </span>
            <h2
              id="shift-zread-title"
              className="font-display font-extrabold text-lg text-white mt-1.5 leading-tight"
            >
              Shift Z-Read Summary
            </h2>
            <p className="font-mono text-[10px] text-purple-300/75 mt-0.5">
              {zReadMeta.code} • {zReadMeta.dateLabel} • {zReadMeta.timeLabel}
            </p>
          </div>

          <button
            type="button"
            aria-label="Close Shift Z-Read"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-white/5 hover:bg-white/10 border border-purple-500/20 flex items-center justify-center text-purple-200"
          >
            <svg
              className="w-4 h-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Receipt Body */}
        <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-5 space-y-4">
          {/* Venue Receipt Banner */}
          <div className="rounded-2xl bg-midnight/90 border border-purple-500/25 p-4 text-center space-y-1">
            <p className="text-[10px] uppercase tracking-[0.26em] text-purple-300/75 font-bold">
              {INTERPOL_CEBU_BRAND.name} • {INTERPOL_CEBU_BRAND.city}
            </p>
            <p className="text-[11px] text-purple-200/75">Gross Nightly Revenue</p>
            <p className="font-display font-extrabold text-3xl text-white tabular-nums tracking-tight">
              {formatPhpCurrency(data.grossRevenuePhp)}
            </p>
          </div>

          {/* Tender Reconciliation */}
          <div className="rounded-2xl bg-midnight/85 border border-purple-500/20 p-3.5 space-y-2 text-xs tabular-nums">
            <h3 className="text-[10px] uppercase tracking-wider font-extrabold text-purple-300/80 border-b border-purple-500/15 pb-1.5">
              Tender &amp; Tab Reconciliation
            </h3>
            <div className="flex items-center justify-between">
              <span className="text-cyan-200">
                Settled GCash ({data.settledGcashCount} {data.settledGcashCount === 1 ? 'tab' : 'tabs'})
              </span>
              <span className="font-bold text-white">{formatPhpCurrency(data.settledGcashPhp)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-emerald-200">
                Settled Cash ({data.settledCashCount} {data.settledCashCount === 1 ? 'tab' : 'tabs'})
              </span>
              <span className="font-bold text-white">{formatPhpCurrency(data.settledCashPhp)}</span>
            </div>
            <div className="flex items-center justify-between border-t border-dashed border-purple-500/25 pt-2">
              <span className="text-purple-200/85">
                Open Tab Balance ({data.openBoothCount} active)
              </span>
              <span className="font-bold text-purple-100">{formatPhpCurrency(data.openTabPhp)}</span>
            </div>
          </div>

          {/* Bar Operations & Shrinkage */}
          <div className="rounded-2xl bg-midnight/85 border border-purple-500/20 p-3.5 space-y-2 text-xs tabular-nums">
            <h3 className="text-[10px] uppercase tracking-wider font-extrabold text-purple-300/80 border-b border-purple-500/15 pb-1.5">
              Bar Output &amp; Audit Controls
            </h3>
            <div className="flex items-center justify-between">
              <span className="text-purple-200/85">Total Tickets Dispatched</span>
              <span className="font-bold text-white">{data.totalTickets}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-purple-200/85">Premium Bottles Poured</span>
              <span className="font-bold text-white">
                {data.bottlesPouredCount} bottles{' '}
                <span className="text-purple-300/70 font-normal">
                  ({data.totalItemsPouredCount} total items)
                </span>
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-purple-200/85">Avg Bar Speed (Sent → Ready)</span>
              <span className="font-bold text-cyan-200">{data.avgFulfillmentLabel}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-amber-200">Manual Overrides (Run Manually)</span>
              <span className="font-bold text-amber-200">
                {data.manualOverrideCount} • {formatPhpCurrency(data.manualOverridePhp)}
              </span>
            </div>
            {data.recalledCount > 0 && (
              <div className="flex items-center justify-between">
                <span className="text-amber-200/85">Recalled Tickets</span>
                <span className="font-bold text-amber-200">{data.recalledCount}</span>
              </div>
            )}
            <div className="flex items-center justify-between text-[11px] text-purple-300/75 pt-1 border-t border-purple-500/15">
              <span>86&apos;d SKUs: {data.outOfStockCount}</span>
              <span>Adjusted Booth Mins: {data.adjustedBoothMinsCount}</span>
            </div>
          </div>

          {/* Top Bottles Summary */}
          {data.topBottles.length > 0 && (
            <div className="rounded-2xl bg-midnight/85 border border-purple-500/20 p-3.5 space-y-2 text-xs tabular-nums">
              <h3 className="text-[10px] uppercase tracking-wider font-extrabold text-purple-300/80 border-b border-purple-500/15 pb-1.5">
                Top Bottles Sold Tonight
              </h3>
              {data.topBottles.slice(0, 5).map((b) => (
                <div key={b.skuId} className="flex items-center justify-between gap-2">
                  <span className="text-purple-100 truncate">
                    <strong className="text-purple-300">{b.qty}×</strong> {b.name}
                  </span>
                  <span className="font-bold text-white shrink-0">
                    {formatPhpCurrency(b.revenuePhp)}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Server Sales Summary */}
          <div className="rounded-2xl bg-midnight/85 border border-purple-500/20 p-3.5 space-y-2 text-xs tabular-nums">
            <h3 className="text-[10px] uppercase tracking-wider font-extrabold text-purple-300/80 border-b border-purple-500/15 pb-1.5">
              VIP Floor Staff Sales
            </h3>
            {data.staffLeaderboard.map((row) => (
              <div key={row.staffName} className="flex items-center justify-between gap-2">
                <span className="text-purple-100">
                  {row.staffName}{' '}
                  <span className="text-purple-300/65 text-[11px]">
                    ({row.ticketCount} {row.ticketCount === 1 ? 'tkt' : 'tkts'})
                  </span>
                </span>
                <span className="font-bold text-white">{formatPhpCurrency(row.salesPhp)}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="shrink-0 p-4 border-t border-purple-500/20 bg-plum/90 flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopySummary()}
            className="flex-1 py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-purple-400/35 text-xs font-bold text-purple-100 transition-colors"
          >
            {copiedSummary ? 'Copied Z-Read!' : 'Copy Summary'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-3 rounded-xl bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-600 hover:brightness-110 text-xs font-display font-extrabold text-white violet-glow-btn transition-all"
          >
            Close Z-Read
          </button>
        </div>
      </div>
    </dialog>
  );
}
