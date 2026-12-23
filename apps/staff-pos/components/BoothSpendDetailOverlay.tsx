'use client';

import type { DrinkTicket } from '@nix/database';
import type { TonightReservationSummary } from './GmCommandDeck';

interface BoothSpendDetailOverlayProps {
  boothCode: string | null;
  boothName: string;
  minSpendPhp: number;
  currentSpendPhp: number;
  isSettled: boolean;
  isActive: boolean;
  assignedServerName: string;
  reservation: TonightReservationSummary | null;
  tickets: DrinkTicket[];
  onClose: () => void;
}

function formatPhp(value: number): string {
  return `₱${Math.round(value).toLocaleString('en-PH')}`;
}

function formatTime(iso: string | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-PH', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Manila',
  });
}

export function BoothSpendDetailOverlay({
  boothCode,
  boothName,
  minSpendPhp,
  currentSpendPhp,
  isSettled,
  isActive,
  assignedServerName,
  reservation,
  tickets,
  onClose,
}: BoothSpendDetailOverlayProps) {
  if (!boothCode) return null;

  const depositPhp = reservation?.depositPhp ?? 0;
  const remainingVsMin = Math.max(0, minSpendPhp - currentSpendPhp);
  const progressPct =
    minSpendPhp > 0 ? Math.min(100, Math.round((currentSpendPhp / minSpendPhp) * 100)) : 100;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${boothCode} spend breakdown`}
      onClick={onClose}
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 pt-[max(env(safe-area-inset-top),14px)] pb-[max(env(safe-area-inset-bottom),14px)] bg-black/75 backdrop-blur-md animate-[fadeIn_180ms_ease-out]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[400px] max-h-[84dvh] flex flex-col rounded-3xl bg-gradient-to-b from-[#1a0f33] via-[#120a24] to-[#090512] border border-amber-300/35 shadow-[0_24px_64px_rgba(0,0,0,0.9),0_0_32px_rgba(168,85,247,0.22)] overflow-hidden"
      >
        {/* Header */}
        <div className="shrink-0 px-4 pt-3.5 pb-3 border-b border-purple-500/20 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="font-display font-extrabold text-base text-white truncate">
                {boothName || boothCode}
              </h3>
              <span
                className={`px-2 py-0.5 rounded-full border text-[9.5px] font-extrabold uppercase tracking-wider ${
                  isSettled
                    ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                    : isActive
                      ? 'bg-purple-500/20 border-purple-400/45 text-purple-100'
                      : 'bg-white/5 border-white/15 text-purple-300/75'
                }`}
              >
                {isSettled ? 'Settled' : isActive ? 'Seated' : 'Available'}
              </span>
            </div>
            <p className="text-[11px] text-amber-300/90 font-semibold mt-0.5">
              Assigned Staff: {assignedServerName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/10 border border-purple-400/30 text-[11px] font-bold text-purple-100 active:scale-95 transition-all"
          >
            ← Map
          </button>
        </div>

        {/* Scrollable Content */}
        <div
          style={{ WebkitOverflowScrolling: 'touch' }}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y thin-scroll p-4 space-y-3.5"
        >
          {/* Current Party / Guests */}
          <div className="rounded-2xl bg-white/[0.04] border border-purple-400/20 p-3 space-y-1.5">
            <span className="text-[9.5px] font-extrabold uppercase tracking-[0.18em] text-purple-300/75 block">
              Current Party &amp; Guests
            </span>
            {reservation ? (
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="block text-sm font-extrabold text-white truncate">
                    {reservation.guestName}
                  </span>
                  <span className="block text-[11px] text-purple-200/80">
                    {reservation.partySize} {reservation.partySize === 1 ? 'Guest' : 'Guests'} •{' '}
                    {reservation.status.replace(/_/g, ' ')}
                  </span>
                </div>
                {depositPhp > 0 && (
                  <span className="shrink-0 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-[10px] font-extrabold text-emerald-200">
                    {formatPhp(depositPhp)} Deposit
                  </span>
                )}
              </div>
            ) : (
              <p className="text-xs text-purple-300/70">
                {isActive ? 'Walk-in / Active Floor Party' : 'No active party seated'}
              </p>
            )}
          </div>

          {/* Spend vs Minimum Summary */}
          <div className="rounded-2xl bg-black/35 border border-amber-400/25 p-3 space-y-2 tabular-nums">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-amber-300/85">
                Tab vs Minimum
              </span>
              <span className="text-xs font-extrabold text-white">
                {formatPhp(currentSpendPhp)} / {formatPhp(minSpendPhp)}
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-[#090512] border border-purple-500/20 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  remainingVsMin === 0 || isSettled
                    ? 'bg-gradient-to-r from-emerald-400 to-teal-300'
                    : 'bg-gradient-to-r from-amber-400 to-yellow-300'
                }`}
                style={{ width: `${Math.max(currentSpendPhp > 0 ? 6 : 0, progressPct)}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-purple-200/80">
              <span>
                {remainingVsMin === 0
                  ? 'Minimum Spend Met'
                  : `${formatPhp(remainingVsMin)} Remaining`}
              </span>
              {depositPhp > 0 && <span>Deposit Applied: {formatPhp(depositPhp)}</span>}
            </div>
          </div>

          {/* Itemized Order Breakdown */}
          <div className="space-y-2">
            <span className="text-[9.5px] font-extrabold uppercase tracking-[0.18em] text-purple-300/75 block">
              Itemized Order Breakdown ({tickets.length})
            </span>
            {tickets.length === 0 ? (
              <div className="rounded-2xl bg-white/[0.03] border border-purple-500/15 p-4 text-center">
                <span className="text-xs text-purple-300/70">No orders placed yet</span>
              </div>
            ) : (
              tickets.map((ticket) => {
                const items = Array.isArray(ticket.items) ? ticket.items : [];
                return (
                  <div
                    key={ticket.id}
                    className="rounded-2xl bg-white/[0.035] border border-purple-500/20 p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="font-mono text-purple-300/80">
                        {formatTime(ticket.created_at)} •{' '}
                        {(ticket as unknown as { server_name?: string; staff_name?: string })
                          .server_name ||
                          (ticket as unknown as { staff_name?: string }).staff_name ||
                          assignedServerName}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-100 font-bold uppercase text-[9px]">
                        {ticket.status}
                      </span>
                    </div>
                    {items.length > 0 ? (
                      <div className="space-y-1">
                        {items.map((item, idx) => (
                          <div
                            key={`${ticket.id}-item-${idx}`}
                            className="flex items-center justify-between text-xs gap-2"
                          >
                            <span className="text-white font-semibold truncate">
                              {item.qty}× {item.name}
                            </span>
                            <span className="text-amber-200 font-bold tabular-nums shrink-0">
                              {formatPhp((item.unit_price_php || 0) * (item.qty || 1))}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-white font-semibold">Order Ticket</span>
                        <span className="text-amber-200 font-bold tabular-nums">
                          {formatPhp(Number(ticket.total_amount || 0))}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
