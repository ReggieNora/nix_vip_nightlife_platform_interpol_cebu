'use client';

import { useEffect, useRef } from 'react';
import { formatPhpCurrency, type DrinkTicket } from '@nix/database';

interface IncomingBatchModalProps {
  tickets: DrinkTicket[];
  demoMode: boolean;
  onAcknowledgeAll: () => void;
  onSimulateAnother?: () => void;
}

function isRushVipTicket(ticket: DrinkTicket): boolean {
  return Boolean(ticket.notes && /(rush|vip|sparkler|priority)/i.test(ticket.notes));
}

function summarizeItems(ticket: DrinkTicket): string {
  return ticket.items.map((item) => `${item.qty}x ${item.name}`).join(', ');
}

export function IncomingBatchModal({
  tickets,
  demoMode,
  onAcknowledgeAll,
  onSimulateAnother,
}: IncomingBatchModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const open = tickets.length > 0;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Require explicit "On It" dismissal rather than accidental Esc cancel
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleCancel = (e: Event) => {
      e.preventDefault();
    };
    const handleClose = () => {
      dialog.returnValue = '';
    };

    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleClose);
    };
  }, []);

  const count = tickets.length;
  const headingText = count === 1 ? 'NEW VIP ORDER' : `${count} NEW VIP ORDERS`;
  const grandTotalPhp = tickets.reduce(
    (sum, t) => sum + t.items.reduce((s, i) => s + i.qty * i.unit_price_php, 0),
    0
  );

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="incoming-batch-modal-title"
      className="nix-batch-dialog"
      {...({ closedby: 'none' } as Record<string, string>)}
    >
      {open && (
        <>
          {/* Borderless Continuous Peripheral Edge Vignette glowing around the full viewport */}
          <div
            aria-hidden="true"
            className="fixed inset-0 z-0 pointer-events-none peripheral-strobe-overlay"
          />

          {/* High-Contrast Midnight-Purple Center Batch Modal */}
          <div className="relative z-10 w-full max-w-[560px] max-h-[88dvh] rounded-[2rem] bg-plum/95 backdrop-blur-2xl flex flex-col overflow-hidden shadow-[0_24px_80px_rgba(0,0,0,0.9),0_0_50px_rgba(168,85,247,0.32),inset_0_0_32px_rgba(34,211,238,0.16)]">
            {/* Dynamic Counter Header */}
            <div className="shrink-0 px-6 pt-6 pb-4 border-b border-purple-500/20 text-center space-y-2">
              <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-cyan-400/20 text-cyan-200 text-xs font-extrabold uppercase tracking-[0.22em] shadow-[0_0_20px_rgba(34,211,238,0.28)]">
                <span className="w-2 h-2 rounded-full bg-cyan-300 animate-ping" />
                <span>INCOMING BAR DISPATCH</span>
              </div>

              <div className="flex items-center justify-center gap-3">
                <span className="inline-flex items-center justify-center min-w-[44px] h-11 px-3 rounded-2xl bg-gradient-to-br from-violet-500 to-cyan-400 text-midnight font-display font-extrabold text-2xl tabular-nums shadow-[0_0_24px_rgba(34,211,238,0.4)]">
                  {count}
                </span>
                <h1
                  id="incoming-batch-modal-title"
                  className="font-display font-extrabold text-2xl sm:text-3xl tracking-tight text-white"
                >
                  {headingText}
                </h1>
              </div>

              <p className="text-xs font-semibold text-purple-200/80 tabular-nums">
                Batch Total: <strong className="text-white">{formatPhpCurrency(grandTotalPhp)}</strong>{' '}
                • Tap <strong className="text-cyan-200">On It</strong> to silence alert &amp; start
                pouring
              </p>
            </div>

            {/* Batch Preview List */}
            <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-5 space-y-3">
              {tickets.map((ticket) => {
                const ticketTotal = ticket.items.reduce(
                  (sum, item) => sum + item.qty * item.unit_price_php,
                  0
                );
                const isRush = isRushVipTicket(ticket);

                return (
                  <div
                    key={ticket.idempotency_key}
                    className="rounded-2xl bg-midnight/90 p-4 flex items-start gap-3.5 shadow-[inset_0_0_24px_rgba(168,85,247,0.14)]"
                  >
                    {/* Large Booth / Table ID */}
                    <div className="shrink-0 min-w-[60px] h-14 px-2.5 rounded-2xl bg-gradient-to-br from-violet-600/50 to-cyan-500/35 flex flex-col items-center justify-center text-white shadow-[0_0_18px_rgba(34,211,238,0.22)]">
                      <span className="text-[9px] font-bold uppercase tracking-widest opacity-80">
                        VIP
                      </span>
                      <span className="font-display font-extrabold text-xl leading-none">
                        {ticket.table_id}
                      </span>
                    </div>

                    {/* Server, Item Summary, Peso Total & RUSH VIP Badge */}
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center flex-wrap gap-1.5 min-w-0">
                          <span className="font-display font-extrabold text-sm text-white truncate">
                            {ticket.staff_name || 'VIP Server'}
                          </span>
                          {isRush && (
                            <span className="px-2 py-0.5 rounded-full bg-fuchsia-500/30 text-[10px] font-extrabold tracking-wider text-fuchsia-200 shadow-[0_0_12px_rgba(217,70,239,0.35)]">
                              RUSH VIP
                            </span>
                          )}
                        </div>
                        <span className="shrink-0 font-display font-extrabold text-sm text-cyan-200 tabular-nums">
                          {formatPhpCurrency(ticketTotal)}
                        </span>
                      </div>

                      <p className="text-sm font-semibold text-purple-100 leading-snug">
                        {summarizeItems(ticket)}
                      </p>

                      {ticket.notes && (
                        <p className="text-xs text-purple-300/85">Note: {ticket.notes}</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Single Primary Dismissal CTA ("On It") */}
            <div className="shrink-0 p-5 border-t border-purple-500/20 bg-plum/95 space-y-2.5">
              <button
                type="button"
                autoFocus
                onClick={onAcknowledgeAll}
                className="w-full min-h-[56px] rounded-2xl bg-gradient-to-r from-cyan-400 via-teal-300 to-emerald-400 hover:brightness-110 active:scale-[0.98] text-midnight font-display font-extrabold text-lg tracking-wide shadow-[0_10px_32px_rgba(34,211,238,0.35)] transition-all"
              >
                On It
              </button>

              {demoMode && onSimulateAnother && (
                <button
                  type="button"
                  onClick={onSimulateAnother}
                  className="w-full py-2 rounded-xl bg-white/5 hover:bg-white/10 text-[11px] font-bold text-purple-200/85 transition-colors"
                >
                  + Demo: Stack Another Incoming VIP Order ({count + 1})
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </dialog>
  );
}
