'use client';

import { useEffect, useRef } from 'react';
import {
  formatPhpCurrency,
  INTERPOL_VIP_TABLES,
  type DrinkTicket,
} from '@nix/database';

interface TicketDetailModalProps {
  ticket: DrinkTicket | null;
  tableSpentPhp: number;
  tableMinSpendPhp: number;
  nowMs: number;
  busy?: boolean;
  demoMode?: boolean;
  canSimBarReady?: boolean;
  onClose: () => void;
  onConfirmPickup: (ticket: DrinkTicket) => void;
  onMarkDelivered?: (ticket: DrinkTicket) => void;
  onRunManually: (ticket: DrinkTicket) => void;
  onSimBarReady?: (ticket: DrinkTicket) => void;
}

function parseServerMeta(staffName?: string): { name: string; role: string } {
  const raw = (staffName || 'VIP Server').trim();
  const match = raw.match(/^(.+?)\s*\((.+)\)$/);
  if (match) {
    return { name: match[1].trim(), role: match[2].trim() };
  }
  return { name: raw, role: 'VIP Floor Server' };
}

function formatExactTime(iso?: string | null): string {
  if (!iso) return 'Pending';
  try {
    return new Date(iso).toLocaleTimeString('en-PH', {
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '—';
  }
}

function formatPrepDuration(startIso: string, endMs: number): string {
  const sec = Math.max(0, Math.floor((endMs - new Date(startIso).getTime()) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${String(s).padStart(2, '0')}s` : `${s}s`;
}

function getStatusBadge(status: DrinkTicket['status']): { label: string; classes: string } {
  if (status === 'ready' || status === 'poured' || status === 'completed') {
    return {
      label: 'Ready at Bar',
      classes: 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/50',
    };
  }
  if (status === 'picked_up') {
    return {
      label: 'Picked Up • On the Way',
      classes: 'bg-cyan-500/25 text-cyan-100 border border-cyan-400/55',
    };
  }
  if (status === 'delivered' || status === 'fulfilled_bar') {
    return {
      label: 'Delivered',
      classes: 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/35',
    };
  }
  if (status === 'cached') {
    return {
      label: 'Cached',
      classes: 'bg-amber-500/20 text-amber-200 border border-amber-400/45',
    };
  }
  if (status === 'fulfilled_manual' || status === 'manual_override') {
    return {
      label: 'Manual Override',
      classes: 'bg-amber-500/15 text-amber-200 border border-amber-400/35',
    };
  }
  return {
    label: 'Sent',
    classes: 'bg-purple-500/25 text-purple-100 border border-purple-400/45',
  };
}

export function TicketDetailModal({
  ticket,
  tableSpentPhp,
  tableMinSpendPhp,
  nowMs,
  busy = false,
  demoMode = false,
  canSimBarReady = false,
  onClose,
  onConfirmPickup,
  onMarkDelivered,
  onRunManually,
  onSimBarReady,
}: TicketDetailModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (ticket && !dialog.open) {
      dialog.showModal();
    } else if (!ticket && dialog.open) {
      dialog.close();
    }
  }, [ticket]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };

    dialog.addEventListener('close', handleClose);

    // Fallback light-dismiss where native <dialog closedby="any"> is unsupported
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

  const tableMeta = ticket
    ? INTERPOL_VIP_TABLES.find((t) => t.code === ticket.table_id)
    : undefined;
  const serverMeta = parseServerMeta(ticket?.staff_name);
  const badge = ticket ? getStatusBadge(ticket.status) : null;
  const subtotal = ticket
    ? ticket.items.reduce((sum, i) => sum + i.qty * i.unit_price_php, 0)
    : 0;
  const remainingCredit = Math.max(0, tableMinSpendPhp - tableSpentPhp);
  const isRushVip = Boolean(
    ticket?.notes && /(rush|vip|sparkler|priority)/i.test(ticket.notes)
  );

  const isReady = Boolean(
    ticket &&
      (ticket.status === 'ready' ||
        ticket.status === 'poured' ||
        ticket.status === 'completed')
  );
  const isPickedUp = Boolean(ticket && ticket.status === 'picked_up');
  const isDelivered = Boolean(
    ticket && (ticket.status === 'delivered' || ticket.status === 'fulfilled_bar')
  );
  const isManual = Boolean(
    ticket && (ticket.status === 'fulfilled_manual' || ticket.status === 'manual_override')
  );
  const isCached = ticket?.status === 'cached';
  const isSent = ticket?.status === 'sent';

  const readyTimestamp =
    ticket && (isReady || isPickedUp || isDelivered)
      ? ticket.ready_at || ticket.updated_at || null
      : null;
  const pickedUpTimestamp =
    ticket && (isPickedUp || isDelivered)
      ? ticket.picked_up_at || ticket.updated_at || null
      : null;
  const deliveredTimestamp =
    ticket && isDelivered ? ticket.delivered_at || ticket.updated_at || null : null;

  const prepEndMs = readyTimestamp
    ? new Date(readyTimestamp).getTime()
    : deliveredTimestamp
      ? new Date(deliveredTimestamp).getTime()
      : nowMs;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="staff-ticket-detail-title"
      className="nix-detail-dialog"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      {ticket && badge && (
        <div className="w-full max-h-[86dvh] rounded-3xl glass-plum flex flex-col overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.85)]">
          {/* Header */}
          <div className="shrink-0 px-4 py-3.5 border-b border-purple-500/20 flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center flex-wrap gap-1.5">
                <h1
                  id="staff-ticket-detail-title"
                  className="font-display font-extrabold text-base text-white"
                >
                  Booth {ticket.table_id}
                </h1>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${badge.classes}`}>
                  {badge.label}
                </span>
                {isRushVip && (
                  <span className="px-2 py-0.5 rounded-full bg-fuchsia-500/25 border border-fuchsia-400/50 text-[10px] font-extrabold text-fuchsia-200">
                    RUSH VIP
                  </span>
                )}
              </div>
              <p className="text-[11px] text-purple-300/75 mt-0.5">
                {tableMeta?.name || `VIP Table ${ticket.table_id}`} •{' '}
                <span className="font-mono uppercase">
                  ID {ticket.idempotency_key.slice(0, 8)}
                </span>
              </p>
            </div>

            <button
              type="button"
              autoFocus
              aria-label="Close ticket details"
              onClick={onClose}
              className="p-1.5 rounded-full bg-white/5 hover:bg-white/10 text-purple-200"
            >
              <svg
                className="w-4 h-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-4 space-y-3.5">
            {/* Patron & Staff Metadata */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-2xl bg-midnight/85 border border-purple-500/20 p-3">
                <span className="text-[10px] uppercase tracking-wider text-purple-300/70 block">
                  VIP Patron / Host
                </span>
                <span className="font-bold text-white block truncate mt-0.5">
                  {tableMeta?.guestName || 'VIP Guest'}
                </span>
                <span className="text-[10px] text-purple-300/75 tabular-nums">
                  {remainingCredit > 0
                    ? `${formatPhpCurrency(remainingCredit)} min left`
                    : 'Consumable Min Met'}
                </span>
              </div>

              <div className="rounded-2xl bg-midnight/85 border border-purple-500/20 p-3">
                <span className="text-[10px] uppercase tracking-wider text-purple-300/70 block">
                  Assigned Server
                </span>
                <span className="font-bold text-white block truncate mt-0.5">
                  {serverMeta.name}
                </span>
                <span className="text-[10px] text-purple-300/75">{serverMeta.role}</span>
              </div>
            </div>

            {/* Full Itemized Breakdown */}
            <div className="rounded-2xl bg-midnight/85 border border-purple-500/20 p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase tracking-wider font-bold text-purple-300/80">
                  Itemized Breakdown
                </span>
                <span className="text-[10px] text-purple-300/70 tabular-nums">
                  Impact: +{formatPhpCurrency(subtotal)}
                </span>
              </div>

              <ul className="divide-y divide-purple-500/15 text-xs">
                {ticket.items.map((item) => (
                  <li
                    key={item.sku_id}
                    className="py-2 first:pt-0.5 last:pb-0.5 flex items-center justify-between gap-2 tabular-nums"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-white">
                        <span className="text-purple-300">{item.qty}×</span> {item.name}
                      </p>
                      <p className="text-[10px] text-purple-300/70">
                        {formatPhpCurrency(item.unit_price_php)} each
                      </p>
                    </div>
                    <span className="font-bold text-purple-100 shrink-0">
                      {formatPhpCurrency(item.qty * item.unit_price_php)}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="pt-2 border-t border-purple-500/20 flex items-center justify-between text-xs font-extrabold tabular-nums">
                <span className="text-purple-200">Ticket Subtotal</span>
                <span className="text-sm text-white">{formatPhpCurrency(subtotal)}</span>
              </div>

              {ticket.notes && (
                <div className="rounded-xl bg-plum/90 border border-purple-500/25 px-3 py-2 text-[11px] text-purple-100">
                  <span className="text-purple-300 font-bold">Server Note:</span> {ticket.notes}
                </div>
              )}
            </div>

            {/* Live Lifecycle Timeline */}
            <div className="rounded-2xl bg-midnight/85 border border-purple-500/20 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase tracking-wider font-bold text-purple-300/80">
                  Live Lifecycle Timeline
                </span>
                <span className="text-[10px] font-bold text-cyan-300 tabular-nums">
                  Prep: {formatPrepDuration(ticket.created_at, prepEndMs)}
                </span>
              </div>

              <ol className="space-y-2 text-xs tabular-nums">
                <li className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-purple-100">
                    <span className="w-2 h-2 rounded-full bg-purple-400" />
                    Order Sent
                  </span>
                  <span className="font-mono text-[11px] text-purple-200">
                    {formatExactTime(ticket.created_at)}
                  </span>
                </li>

                <li className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-purple-100">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        readyTimestamp ? 'bg-emerald-400' : 'bg-purple-800'
                      }`}
                    />
                    Bar Marked Ready
                  </span>
                  <span className="font-mono text-[11px] text-purple-200">
                    {isManual ? 'Bypassed (Manual)' : formatExactTime(readyTimestamp)}
                  </span>
                </li>

                <li className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-purple-100">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        pickedUpTimestamp || isManual ? 'bg-cyan-400' : 'bg-purple-800'
                      }`}
                    />
                    Server Picked Up
                  </span>
                  <span className="font-mono text-[11px] text-purple-200">
                    {isManual
                      ? formatExactTime(ticket.updated_at)
                      : formatExactTime(pickedUpTimestamp)}
                  </span>
                </li>

                <li className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-purple-100">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        deliveredTimestamp || isManual ? 'bg-emerald-400' : 'bg-purple-800'
                      }`}
                    />
                    Delivered to Table
                  </span>
                  <span className="font-mono text-[11px] text-purple-200">
                    {isManual
                      ? formatExactTime(ticket.updated_at)
                      : formatExactTime(deliveredTimestamp)}
                  </span>
                </li>
              </ol>
            </div>
          </div>

          {/* Contextual Quick Actions */}
          <div className="shrink-0 p-4 border-t border-purple-500/20 bg-plum/95 space-y-2">
            {isReady && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onConfirmPickup(ticket)}
                className="w-full py-3 rounded-2xl bg-cyan-400 hover:bg-cyan-300 disabled:opacity-60 text-midnight font-display font-extrabold text-sm shadow-lg shadow-cyan-500/25 transition-all"
              >
                {busy ? 'Confirming...' : 'Picked Up'}
              </button>
            )}

            {isPickedUp && onMarkDelivered && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onMarkDelivered(ticket)}
                className="w-full py-3 rounded-2xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-60 text-midnight font-display font-extrabold text-sm shadow-lg shadow-emerald-500/25 transition-all"
              >
                {busy ? 'Confirming...' : 'Mark Delivered'}
              </button>
            )}

            {isCached && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onRunManually(ticket)}
                className="w-full py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-midnight font-display font-extrabold text-xs shadow-lg shadow-amber-500/25 transition-all"
              >
                Run Manually &amp; Cancel Sync
              </button>
            )}

            {isSent && (
              <div className="flex flex-col gap-2">
                {demoMode && canSimBarReady && onSimBarReady && (
                  <button
                    type="button"
                    onClick={() => onSimBarReady(ticket)}
                    className="w-full py-2.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-emerald-200 font-bold text-xs transition-colors"
                  >
                    Demo: Mark Ready at Bar
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onRunManually(ticket)}
                  className="w-full py-2.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-200 font-bold text-xs transition-colors"
                >
                  Run Manually — Cancel Bar Pour
                </button>
              </div>
            )}

            {(isDelivered || isManual) && (
              <button
                type="button"
                onClick={onClose}
                className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs transition-colors"
              >
                Done
              </button>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
