'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  formatPhpCurrency,
  INTERPOL_VIP_TABLES,
  type DrinkTicket,
} from '@nix/database';
import { TicketBottleBackdrop } from './TicketBottleBackdrop';

type ClearedFilter = 'all' | 'booths' | 'manual';

interface RecentlyClearedDrawerProps {
  open: boolean;
  clearedTickets: DrinkTicket[];
  onClose: () => void;
  onRecallTicket: (ticket: DrinkTicket) => void;
}

function isManualStatus(status: DrinkTicket['status']): boolean {
  return status === 'fulfilled_manual' || status === 'manual_override';
}

function parseServerMeta(staffName?: string): { name: string; role: string } {
  const raw = (staffName || 'VIP Runner').trim();
  const match = raw.match(/^(.+?)\s*\((.+)\)$/);
  if (match) {
    return { name: match[1].trim(), role: match[2].trim() };
  }
  return { name: raw, role: 'VIP Floor Server' };
}

function formatShortTime(iso?: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleTimeString('en-PH', {
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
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

function formatDuration(startIso: string, endIso?: string | null): string {
  if (!endIso) return '—';
  const sec = Math.max(
    0,
    Math.floor((new Date(endIso).getTime() - new Date(startIso).getTime()) / 1000)
  );
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return mins > 0 ? `${mins}m ${String(rem).padStart(2, '0')}s` : `${rem}s`;
}

function getClearedStatusPill(status: DrinkTicket['status']): {
  label: string;
  classes: string;
} {
  if (isManualStatus(status)) {
    return {
      label: 'Run Manually',
      classes: 'bg-amber-500/20 text-amber-200 border border-amber-400/45',
    };
  }
  if (status === 'delivered' || status === 'fulfilled_bar') {
    return {
      label: 'Delivered',
      classes: 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/45',
    };
  }
  return {
    label: 'Ready',
    classes: 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/45',
  };
}

export function RecentlyClearedDrawer({
  open,
  clearedTickets,
  onClose,
  onRecallTicket,
}: RecentlyClearedDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [filter, setFilter] = useState<ClearedFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [recallingKey, setRecallingKey] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    if (!open) {
      setExpandedKey(null);
      setRecallingKey(null);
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

  const manualCount = useMemo(
    () => clearedTickets.filter((t) => isManualStatus(t.status)).length,
    [clearedTickets]
  );

  const boothCount = useMemo(
    () => clearedTickets.filter((t) => !isManualStatus(t.status)).length,
    [clearedTickets]
  );

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return clearedTickets.filter((ticket) => {
      if (filter === 'manual' && !isManualStatus(ticket.status)) return false;
      if (filter === 'booths' && isManualStatus(ticket.status)) return false;

      if (!q) return true;
      const inTable = ticket.table_id.toLowerCase().includes(q);
      const inStaff = (ticket.staff_name || '').toLowerCase().includes(q);
      const inItems = ticket.items.some((i) => i.name.toLowerCase().includes(q));
      const inNotes = (ticket.notes || '').toLowerCase().includes(q);
      return inTable || inStaff || inItems || inNotes;
    });
  }, [clearedTickets, filter, searchQuery]);

  const handleRecall = (ticket: DrinkTicket) => {
    setRecallingKey(ticket.idempotency_key);
    onRecallTicket(ticket);
    setExpandedKey(null);
    setRecallingKey(null);
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="recently-cleared-heading"
      className="nix-drawer-dialog"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="w-full h-full bg-midnight border-l border-purple-500/25 flex flex-col overflow-hidden shadow-[-20px_0_60px_rgba(0,0,0,0.85)]">
        {/* Drawer Header */}
        <div className="shrink-0 px-5 py-4 border-b border-purple-500/20 bg-plum/90 flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1
                id="recently-cleared-heading"
                className="font-display font-extrabold text-lg text-white"
              >
                Recently Cleared
              </h1>
              <span className="px-2 py-0.5 rounded-full bg-purple-500/25 border border-purple-400/40 text-xs font-extrabold text-purple-100 tabular-nums">
                {clearedTickets.length}
              </span>
            </div>
            <p className="text-xs text-purple-300/75 mt-0.5">
              Tap any cleared ticket to inspect breakdown, timeline, or recall to queue
            </p>
          </div>

          <button
            type="button"
            autoFocus
            aria-label="Close recently cleared drawer"
            onClick={onClose}
            className="p-2 rounded-full bg-white/5 hover:bg-white/10 text-purple-200 transition-colors"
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

        {/* Search & Filter Strip */}
        <div className="shrink-0 px-5 py-3 border-b border-purple-500/15 bg-plum/50 space-y-2.5">
          <div className="relative">
            <label htmlFor="cleared-search-input" className="sr-only">
              Search cleared orders by booth, server, or bottle
            </label>
            <input
              id="cleared-search-input"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by booth (VVIP 1, VIP 1–5), server, or bottle..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-midnight border border-purple-500/25 text-xs text-white placeholder-purple-400/50 focus:outline-none focus:border-purple-400"
            />
          </div>

          <div className="flex items-center gap-1.5" role="group" aria-label="Filter cleared tickets">
            {(
              [
                { id: 'all', label: `All (${clearedTickets.length})` },
                { id: 'booths', label: `Booths (${boothCount})` },
                { id: 'manual', label: `Manual Overrides (${manualCount})` },
              ] as const
            ).map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition-all ${
                    active
                      ? 'bg-purple-500 text-white shadow'
                      : 'bg-midnight/90 border border-purple-500/20 text-purple-300/80 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Cleared Ticket List (Newest-First) */}
        <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-4 space-y-2.5">
          {filteredTickets.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-purple-500/25 bg-plum/35 p-10 text-center space-y-1.5">
              <p className="font-display font-bold text-sm text-white">No Cleared Orders Match</p>
              <p className="text-xs text-purple-300/70">
                {clearedTickets.length === 0
                  ? 'Orders marked Ready / Poured or Run Manually appear here.'
                  : 'Try switching the filter or clearing your search query.'}
              </p>
            </div>
          ) : (
            filteredTickets.map((ticket) => {
              const isExpanded = expandedKey === ticket.idempotency_key;
              const pill = getClearedStatusPill(ticket.status);
              const itemCount = ticket.items.reduce((sum, i) => sum + i.qty, 0);
              const subtotal = ticket.items.reduce(
                (sum, i) => sum + i.qty * i.unit_price_php,
                0
              );
              const clearedIso =
                ticket.delivered_at || ticket.ready_at || ticket.updated_at || ticket.created_at;
              const tableMeta = INTERPOL_VIP_TABLES.find((t) => t.code === ticket.table_id);
              const serverMeta = parseServerMeta(ticket.staff_name);
              const isManual = isManualStatus(ticket.status);
              const readyIso = !isManual ? ticket.ready_at || ticket.updated_at : null;
              const deliveredIso =
                ticket.status === 'delivered' || ticket.status === 'fulfilled_bar'
                  ? ticket.delivered_at || ticket.updated_at
                  : null;

              return (
                <div
                  key={ticket.idempotency_key}
                  className={`rounded-2xl border transition-all overflow-hidden ${
                    isExpanded
                      ? 'bg-plum/95 border-purple-400/50 shadow-[0_8px_28px_rgba(139,92,246,0.2)]'
                      : 'bg-plum/70 border-purple-500/20 hover:border-purple-400/40 hover:bg-plum/90'
                  }`}
                >
                  {/* Clickable Summary Row */}
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() =>
                      setExpandedKey((prev) =>
                        prev === ticket.idempotency_key ? null : ticket.idempotency_key
                      )
                    }
                    className="relative overflow-hidden w-full p-3.5 text-left cursor-pointer"
                  >
                    <TicketBottleBackdrop items={ticket.items} compact lowPriority />

                    <div className="relative z-10 w-full flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="shrink-0 min-w-[48px] h-11 px-2 rounded-xl bg-velvet border border-purple-400/30 flex items-center justify-center font-display font-extrabold text-sm text-white">
                        {ticket.table_id}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-white truncate drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                            {serverMeta.name}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] ${pill.classes}`}>
                            {pill.label}
                          </span>
                        </div>
                        <p className="text-xs text-purple-200/90 tabular-nums mt-0.5 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                          {itemCount} {itemCount === 1 ? 'item' : 'items'} •{' '}
                          <span className="font-semibold text-white">
                            {formatPhpCurrency(subtotal)}
                          </span>{' '}
                          • Cleared {formatShortTime(clearedIso)}
                        </p>
                      </div>
                    </div>

                    <svg
                      className={`w-4 h-4 shrink-0 text-purple-200 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] transition-transform duration-200 ${
                        isExpanded ? 'rotate-180' : ''
                      }`}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                    </svg>
                    </div>
                  </button>

                  {/* Expanded Inline Ticket Details */}
                  {isExpanded && (
                    <div className="px-4 pb-4 pt-2 border-t border-purple-500/20 space-y-3 bg-midnight/55">
                      {/* Patron / Server / Idempotency Meta */}
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="rounded-xl bg-midnight/90 border border-purple-500/15 p-2.5">
                          <span className="text-[10px] uppercase tracking-wider text-purple-300/70 block">
                            VIP Host / Booth
                          </span>
                          <span className="font-bold text-white block truncate mt-0.5">
                            {tableMeta?.guestName || 'VIP Patron'}
                          </span>
                          <span className="text-[10px] text-purple-300/75">
                            {tableMeta?.name || `Table ${ticket.table_id}`}
                          </span>
                        </div>
                        <div className="rounded-xl bg-midnight/90 border border-purple-500/15 p-2.5">
                          <span className="text-[10px] uppercase tracking-wider text-purple-300/70 block">
                            Server &amp; Ticket ID
                          </span>
                          <span className="font-bold text-white block truncate mt-0.5">
                            {serverMeta.name} ({serverMeta.role})
                          </span>
                          <span className="font-mono text-[10px] text-purple-300/75 uppercase">
                            ID {ticket.idempotency_key.slice(0, 8)}
                          </span>
                        </div>
                      </div>

                      {/* Itemized Breakdown */}
                      <div className="rounded-xl bg-midnight/90 border border-purple-500/15 p-3 space-y-2">
                        <span className="text-[10px] uppercase tracking-wider font-bold text-purple-300/75 block">
                          Itemized Bottles &amp; Mixers
                        </span>
                        <ul className="divide-y divide-purple-500/15 text-xs">
                          {ticket.items.map((item) => (
                            <li
                              key={item.sku_id}
                              className="py-1.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2 tabular-nums"
                            >
                              <div className="min-w-0">
                                <p className="font-bold text-white">
                                  <span className="text-purple-300">{item.qty}×</span> {item.name}
                                </p>
                                <p className="text-[10px] text-purple-300/65">
                                  {formatPhpCurrency(item.unit_price_php)} ea
                                </p>
                              </div>
                              <span className="font-bold text-purple-100 shrink-0">
                                {formatPhpCurrency(item.qty * item.unit_price_php)}
                              </span>
                            </li>
                          ))}
                        </ul>
                        <div className="pt-2 border-t border-purple-500/20 flex items-center justify-between text-xs font-extrabold tabular-nums">
                          <span className="text-purple-200">Total</span>
                          <span className="text-white">{formatPhpCurrency(subtotal)}</span>
                        </div>

                        {ticket.notes && (
                          <p className="rounded-lg bg-plum/90 border border-purple-500/20 px-2.5 py-1.5 text-[11px] text-purple-100">
                            <span className="font-bold text-purple-300">Notes:</span> {ticket.notes}
                          </p>
                        )}
                      </div>

                      {/* Full Lifecycle Timeline */}
                      <div className="rounded-xl bg-midnight/90 border border-purple-500/15 p-3 space-y-1.5 text-xs tabular-nums">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[10px] uppercase tracking-wider font-bold text-purple-300/75">
                            Fulfillment Lifecycle
                          </span>
                          <span className="text-[11px] font-bold text-cyan-300">
                            Duration: {formatDuration(ticket.created_at, clearedIso)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-purple-100">
                          <span className="text-purple-300/80">Sent</span>
                          <span className="font-mono text-[11px]">
                            {formatExactTime(ticket.created_at)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-purple-100">
                          <span className="text-purple-300/80">Marked Ready</span>
                          <span className="font-mono text-[11px]">
                            {isManual ? 'Bypassed (Manual)' : formatExactTime(readyIso)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-purple-100">
                          <span className="text-purple-300/80">Picked Up / Delivered</span>
                          <span className="font-mono text-[11px]">
                            {isManual
                              ? formatExactTime(ticket.updated_at)
                              : formatExactTime(deliveredIso)}
                          </span>
                        </div>
                      </div>

                      {/* Recall / Re-open Ticket Button */}
                      <button
                        type="button"
                        disabled={recallingKey === ticket.idempotency_key}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRecall(ticket);
                        }}
                        className="w-full py-2.5 px-3.5 rounded-xl bg-purple-600/30 hover:bg-purple-600/45 active:scale-[0.99] border border-purple-400/45 text-xs font-extrabold text-white transition-all"
                      >
                        {recallingKey === ticket.idempotency_key
                          ? 'Recalling...'
                          : 'Recall / Re-open Ticket → Active Queue'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </dialog>
  );
}
