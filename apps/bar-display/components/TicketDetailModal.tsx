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
  isUnacknowledged: boolean;
  nowMs: number;
  onClose: () => void;
  onAcknowledge: (idempotencyKey: string) => void;
  onMarkReady: (idempotencyKey: string) => void;
}

function parseServerMeta(staffName?: string): { name: string; role: string } {
  const raw = (staffName || 'VIP Runner').trim();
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
  if (status === 'delivered' || status === 'fulfilled_bar') {
    return {
      label: 'Delivered',
      classes: 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40',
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
      classes: 'bg-amber-500/20 text-amber-200 border border-amber-400/45',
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
  isUnacknowledged,
  nowMs,
  onClose,
  onAcknowledge,
  onMarkReady,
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

  const isSent = ticket?.status === 'sent';
  const isReady = Boolean(
    ticket &&
      (ticket.status === 'ready' ||
        ticket.status === 'poured' ||
        ticket.status === 'completed')
  );
  const isDelivered = Boolean(
    ticket && (ticket.status === 'delivered' || ticket.status === 'fulfilled_bar')
  );
  const isManual = Boolean(
    ticket && (ticket.status === 'fulfilled_manual' || ticket.status === 'manual_override')
  );

  const readyTimestamp =
    ticket && (isReady || isDelivered)
      ? ticket.ready_at || ticket.updated_at || null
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
      aria-labelledby="bar-ticket-detail-title"
      className="nix-detail-dialog"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      {ticket && badge && (
        <div className="w-full max-h-[86dvh] rounded-3xl bg-plum/95 backdrop-blur-xl border border-purple-400/25 flex flex-col overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.85)]">
          {/* Header */}
          <div className="shrink-0 px-5 py-4 border-b border-purple-500/20 flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center flex-wrap gap-2">
                <h1
                  id="bar-ticket-detail-title"
                  className="font-display font-extrabold text-xl text-white"
                >
                  VIP Booth {ticket.table_id}
                </h1>
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold ${badge.classes}`}>
                  {badge.label}
                </span>
                {isRushVip && (
                  <span className="px-2.5 py-0.5 rounded-full bg-fuchsia-500/25 border border-fuchsia-400/50 text-xs font-extrabold text-fuchsia-200">
                    RUSH VIP
                  </span>
                )}
              </div>
              <p className="text-xs text-purple-300/75 mt-1">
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
              className="p-2 rounded-full bg-white/5 hover:bg-white/10 text-purple-200"
            >
              <svg
                className="w-5 h-5"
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
          <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-5 space-y-4">
            {/* Patron & Staff Metadata */}
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-2xl bg-midnight/85 border border-purple-500/20 p-3.5">
                <span className="text-[11px] uppercase tracking-wider text-purple-300/70 block">
                  VIP Patron / Host
                </span>
                <span className="font-bold text-white block truncate mt-0.5">
                  {tableMeta?.guestName || 'VIP Guest'}
                </span>
                <span className="text-xs text-purple-300/80 tabular-nums">
                  {remainingCredit > 0
                    ? `${formatPhpCurrency(remainingCredit)} consumable left`
                    : 'Consumable Minimum Met'}
                </span>
              </div>

              <div className="rounded-2xl bg-midnight/85 border border-purple-500/20 p-3.5">
                <span className="text-[11px] uppercase tracking-wider text-purple-300/70 block">
                  Assigned Server
                </span>
                <span className="font-bold text-white block truncate mt-0.5">
                  {serverMeta.name}
                </span>
                <span className="text-xs text-purple-300/80">{serverMeta.role}</span>
              </div>
            </div>

            {/* Full Itemized Breakdown */}
            <div className="rounded-2xl bg-midnight/85 border border-purple-500/20 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] uppercase tracking-wider font-bold text-purple-300/80">
                  Full Itemized Breakdown
                </span>
                <span className="text-xs text-purple-300/80 tabular-nums">
                  Credit Impact: +{formatPhpCurrency(subtotal)}
                </span>
              </div>

              <ul className="divide-y divide-purple-500/15 text-sm">
                {ticket.items.map((item) => (
                  <li
                    key={item.sku_id}
                    className="py-2.5 first:pt-1 last:pb-1 flex items-center justify-between gap-3 tabular-nums"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-white">
                        <span className="text-purple-300">{item.qty}×</span> {item.name}
                      </p>
                      <p className="text-xs text-purple-300/70">
                        {formatPhpCurrency(item.unit_price_php)} each
                      </p>
                    </div>
                    <span className="font-extrabold text-purple-100 shrink-0">
                      {formatPhpCurrency(item.qty * item.unit_price_php)}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="pt-2.5 border-t border-purple-500/20 flex items-center justify-between font-extrabold tabular-nums">
                <span className="text-xs uppercase tracking-wider text-purple-200">
                  Ticket Subtotal
                </span>
                <span className="text-base text-white">{formatPhpCurrency(subtotal)}</span>
              </div>

              {ticket.notes && (
                <div className="rounded-xl bg-plum/90 border border-purple-500/25 px-3.5 py-2.5 text-xs text-purple-100">
                  <span className="text-purple-300 font-bold">Server Note:</span> {ticket.notes}
                </div>
              )}
            </div>

            {/* Live Lifecycle Timeline */}
            <div className="rounded-2xl bg-midnight/85 border border-purple-500/20 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] uppercase tracking-wider font-bold text-purple-300/80">
                  Live Lifecycle Timeline
                </span>
                <span className="text-xs font-extrabold text-cyan-300 tabular-nums">
                  Elapsed Prep: {formatPrepDuration(ticket.created_at, prepEndMs)}
                </span>
              </div>

              <ol className="space-y-2.5 text-sm tabular-nums">
                <li className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-purple-100">
                    <span className="w-2.5 h-2.5 rounded-full bg-purple-400" />
                    Order Sent
                  </span>
                  <span className="font-mono text-xs text-purple-200">
                    {formatExactTime(ticket.created_at)}
                  </span>
                </li>

                <li className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-purple-100">
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${
                        readyTimestamp ? 'bg-emerald-400' : 'bg-purple-800'
                      }`}
                    />
                    Bar Marked Ready
                  </span>
                  <span className="font-mono text-xs text-purple-200">
                    {isManual ? 'Bypassed (Manual)' : formatExactTime(readyTimestamp)}
                  </span>
                </li>

                <li className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-purple-100">
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${
                        deliveredTimestamp || isManual ? 'bg-cyan-400' : 'bg-purple-800'
                      }`}
                    />
                    Server Picked Up
                  </span>
                  <span className="font-mono text-xs text-purple-200">
                    {isManual
                      ? formatExactTime(ticket.updated_at)
                      : formatExactTime(deliveredTimestamp)}
                  </span>
                </li>
              </ol>
            </div>
          </div>

          {/* Contextual Quick Actions */}
          <div className="shrink-0 p-4 border-t border-purple-500/20 bg-plum flex items-center gap-2.5">
            {isSent ? (
              <>
                {isUnacknowledged && (
                  <button
                    type="button"
                    onClick={() => onAcknowledge(ticket.idempotency_key)}
                    className="min-h-[52px] px-5 rounded-2xl bg-cyan-400/20 hover:bg-cyan-400/30 text-cyan-100 font-display font-extrabold text-sm transition-all"
                  >
                    On It
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onMarkReady(ticket.idempotency_key)}
                  className="flex-1 min-h-[52px] rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:brightness-110 active:scale-[0.98] text-midnight font-display font-extrabold text-sm tracking-wide shadow-lg shadow-emerald-500/25 transition-all"
                >
                  Mark Ready / Poured
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="w-full min-h-[48px] rounded-2xl bg-white/10 hover:bg-white/15 text-white font-display font-bold text-sm transition-colors"
              >
                Close Details
              </button>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
