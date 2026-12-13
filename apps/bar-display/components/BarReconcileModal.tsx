'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { formatPhpCurrency } from '@nix/database';

export interface BarReconcileBreakdownRow {
  label: string;
  count: number;
  volumePhp: number;
}

export interface BarEodSummary {
  id: string;
  closedAtIso: string;
  authorizedBy: string;
  authorizedRole: string;
  totalTickets: number;
  totalItemsPoured: number;
  totalBottlesPoured: number;
  compedValuePhp: number;
  totalBarVolumePhp: number;
  boothBreakdown: BarReconcileBreakdownRow[];
  topItems: Array<{ name: string; qty: number; volumePhp: number }>;
}

interface BarReconcileModalProps {
  open: boolean;
  liveTotals: {
    totalTickets: number;
    totalItemsPoured: number;
    totalBottlesPoured: number;
    compedValuePhp: number;
    totalBarVolumePhp: number;
    boothBreakdown: BarReconcileBreakdownRow[];
    topItems: Array<{ name: string; qty: number; volumePhp: number }>;
  };
  lockedSummary: BarEodSummary | null;
  onClose: () => void;
  onConfirmReconcile: (authorizedBy: string, authorizedRole: string) => Promise<BarEodSummary>;
  onCompleteFreshShift: () => void;
}

const VALID_BAR_PINS: Record<string, { name: string; role: string }> = {
  '0000': { name: 'GM / Owner', role: 'Management' },
  '9999': { name: 'GM / Owner', role: 'Management' },
  '1111': { name: 'Head Bartender', role: 'Bar Lead' },
  '2222': { name: 'Service Well', role: 'Senior Bartender' },
  '1234': { name: 'Marco', role: 'VIP Lead' },
};

const KEYPAD_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['CLR', '0', 'DEL'],
] as const;

function formatSummaryDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-PH', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function BarReconcileModal({
  open,
  liveTotals,
  lockedSummary,
  onClose,
  onConfirmReconcile,
  onCompleteFreshShift,
}: BarReconcileModalProps) {
  const [pin, setPin] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const submittedRef = useRef(false);

  useEffect(() => {
    if (!open) {
      submittedRef.current = false;
      setPin('');
      setErrorMsg('');
      setSubmitting(false);
      setCopied(false);
    }
  }, [open]);

  // Trigger parent reconciliation strictly outside render / state updaters once 4 digits are entered
  useEffect(() => {
    if (!open || lockedSummary || pin.length !== 4 || submittedRef.current) return;
    const match = VALID_BAR_PINS[pin];
    if (!match) {
      setErrorMsg('Invalid PIN — use Bar Lead (1111) or GM (0000)');
      setPin('');
      return;
    }

    submittedRef.current = true;
    setSubmitting(true);
    setErrorMsg('');
    void onConfirmReconcile(match.name, match.role)
      .catch(() => {
        submittedRef.current = false;
        setErrorMsg('Could not lock bar ledger. Please retry.');
        setPin('');
      })
      .finally(() => {
        setSubmitting(false);
      });
  }, [pin, open, lockedSummary, onConfirmReconcile]);

  const handleDigit = useCallback(
    (digit: string) => {
      if (submitting || lockedSummary || submittedRef.current) return;
      setErrorMsg('');
      if (digit === 'CLR') {
        setPin('');
        return;
      }
      if (digit === 'DEL') {
        setPin((prev) => prev.slice(0, -1));
        return;
      }
      setPin((prev) => (prev.length >= 4 ? prev : prev + digit));
    },
    [lockedSummary, submitting]
  );

  // Support hardware keyboard entry while PIN screen is open
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (lockedSummary) {
          onCompleteFreshShift();
        } else {
          onClose();
        }
        return;
      }
      if (lockedSummary || submitting) return;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleDigit('DEL');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleDigit, lockedSummary, onClose, onCompleteFreshShift, open, submitting]);

  if (!open) return null;

  const handleCopySummary = async () => {
    if (!lockedSummary) return;
    const lines = [
      'INTERPOL CEBU — BAR EOD RECONCILIATION',
      `Closed: ${formatSummaryDateTime(lockedSummary.closedAtIso)}`,
      `Authorized By: ${lockedSummary.authorizedBy} (${lockedSummary.authorizedRole})`,
      `Completed Tickets: ${lockedSummary.totalTickets}`,
      `Total Poured: ${lockedSummary.totalItemsPoured} items (${lockedSummary.totalBottlesPoured} bottles)`,
      `Comped Items Value: ${formatPhpCurrency(lockedSummary.compedValuePhp)}`,
      `Total Bar Volume: ${formatPhpCurrency(lockedSummary.totalBarVolumePhp)}`,
      ...(lockedSummary.boothBreakdown.length > 0
        ? [
            '',
            'BY BOOTH:',
            ...lockedSummary.boothBreakdown.map(
              (b) => `• ${b.label}: ${b.count} ticket${b.count === 1 ? '' : 's'} — ${formatPhpCurrency(b.volumePhp)}`
            ),
          ]
        : []),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bar-reconcile-heading"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          if (lockedSummary) {
            onCompleteFreshShift();
          } else {
            onClose();
          }
        }
      }}
    >
      {lockedSummary ? (
        /* =============================================================== */
        /* STEP 2: LOCKED BAR EOD SUMMARY CARD                             */
        /* =============================================================== */
        <div className="w-full max-w-md rounded-3xl bg-gradient-to-b from-[#170F2B] via-[#10091E] to-[#0A0514] border border-[#E5B869]/45 shadow-[0_28px_90px_rgba(0,0,0,0.9),0_0_48px_rgba(229,184,105,0.2)] overflow-hidden">
          <div className="px-6 pt-6 pb-4 border-b border-white/[0.08] flex items-start justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-[10px] font-extrabold uppercase tracking-[0.18em] text-emerald-200">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-300" />
                Bar Ledger Locked ✓
              </span>
              <h2
                id="bar-reconcile-heading"
                className="mt-2.5 font-display font-extrabold text-xl text-white tracking-tight"
              >
                Bar EOD Summary
              </h2>
              <p className="text-xs text-purple-200/70 mt-0.5">
                {formatSummaryDateTime(lockedSummary.closedAtIso)} • Approved by{' '}
                <span className="text-[#F7DC9E] font-semibold">{lockedSummary.authorizedBy}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={onCompleteFreshShift}
              aria-label="Close Bar EOD summary"
              className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-purple-200 flex items-center justify-center transition-colors cursor-pointer"
            >
              ×
            </button>
          </div>

          <div className="p-6 space-y-4 max-h-[65dvh] overflow-y-auto thin-scroll">
            {/* Primary 4-KPI Reconciliation Grid */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl bg-white/[0.04] border border-white/[0.08] p-3">
                <span className="block text-[10px] font-bold uppercase tracking-[0.16em] text-purple-300/70">
                  Completed Tickets
                </span>
                <span className="mt-1 block font-display font-extrabold text-2xl text-white tabular-nums">
                  {lockedSummary.totalTickets}
                </span>
              </div>
              <div className="rounded-2xl bg-white/[0.04] border border-white/[0.08] p-3">
                <span className="block text-[10px] font-bold uppercase tracking-[0.16em] text-purple-300/70">
                  Bottles / Items
                </span>
                <span className="mt-1 block font-display font-extrabold text-2xl text-white tabular-nums">
                  {lockedSummary.totalItemsPoured}
                  <span className="text-xs font-semibold text-purple-300/75 ml-1.5">
                    ({lockedSummary.totalBottlesPoured} btl)
                  </span>
                </span>
              </div>
              <div className="rounded-2xl bg-white/[0.04] border border-white/[0.08] p-3">
                <span className="block text-[10px] font-bold uppercase tracking-[0.16em] text-purple-300/70">
                  Comped Items Value
                </span>
                <span className="mt-1 block font-display font-extrabold text-xl text-amber-200 tabular-nums">
                  {formatPhpCurrency(lockedSummary.compedValuePhp)}
                </span>
              </div>
              <div className="rounded-2xl bg-[#1C140A]/90 border border-[#E5B869]/45 p-3 shadow-[0_0_24px_rgba(229,184,105,0.12)]">
                <span className="block text-[10px] font-bold uppercase tracking-[0.16em] text-[#F5D28E]/80">
                  Total Bar Volume
                </span>
                <span className="mt-1 block font-display font-extrabold text-xl text-[#F7DC9E] tabular-nums">
                  {formatPhpCurrency(lockedSummary.totalBarVolumePhp)}
                </span>
              </div>
            </div>

            {/* Booth Volume Cross-Check Breakdown */}
            {lockedSummary.boothBreakdown.length > 0 && (
              <div className="rounded-2xl bg-white/[0.03] border border-white/[0.07] p-3.5 space-y-2">
                <span className="block text-[10px] font-extrabold uppercase tracking-[0.18em] text-purple-300/75">
                  Staff POS Cross-Check • By Booth
                </span>
                <div className="space-y-1.5">
                  {lockedSummary.boothBreakdown.map((row) => (
                    <div
                      key={row.label}
                      className="flex items-center justify-between text-xs text-purple-100/90"
                    >
                      <span className="font-bold text-white">
                        {row.label}{' '}
                        <span className="text-purple-300/65 font-medium">
                          ({row.count} {row.count === 1 ? 'ticket' : 'tickets'})
                        </span>
                      </span>
                      <span className="font-extrabold text-[#F7DC9E] tabular-nums">
                        {formatPhpCurrency(row.volumePhp)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Top Poured Bottles / Items */}
            {lockedSummary.topItems.length > 0 && (
              <div className="rounded-2xl bg-white/[0.03] border border-white/[0.07] p-3.5 space-y-2">
                <span className="block text-[10px] font-extrabold uppercase tracking-[0.18em] text-purple-300/75">
                  Top Poured Stock
                </span>
                <div className="space-y-1.5">
                  {lockedSummary.topItems.slice(0, 5).map((item) => (
                    <div
                      key={item.name}
                      className="flex items-center justify-between text-xs text-purple-100/90"
                    >
                      <span className="truncate pr-2">
                        <span className="font-extrabold text-amber-300 mr-1.5 tabular-nums">
                          {item.qty}×
                        </span>
                        {item.name}
                      </span>
                      <span className="shrink-0 font-semibold text-purple-200/80 tabular-nums">
                        {formatPhpCurrency(item.volumePhp)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <p className="text-[11px] text-center text-purple-300/65">
              Active bar shift counter has been archived &amp; reset for tomorrow&apos;s service.
            </p>
          </div>

          <div className="px-6 py-4 border-t border-white/[0.08] bg-black/25 flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => void handleCopySummary()}
              className="flex-1 py-3 rounded-2xl bg-white/[0.07] hover:bg-white/[0.12] border border-purple-400/30 text-xs font-extrabold uppercase tracking-wider text-purple-100 transition-all active:scale-[0.98] cursor-pointer"
            >
              {copied ? 'Copied Ledger ✓' : 'Copy EOD Summary'}
            </button>
            <button
              type="button"
              onClick={onCompleteFreshShift}
              className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-[#C8963E] via-[#E5B869] to-[#B8842E] text-[#140D04] text-xs font-display font-extrabold uppercase tracking-wider shadow-[0_0_24px_rgba(229,184,105,0.3)] hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer"
            >
              Done • Fresh Shift
            </button>
          </div>
        </div>
      ) : (
        /* =============================================================== */
        /* STEP 1: 4-DIGIT BARTENDER / GM PIN CONFIRMATION                 */
        /* =============================================================== */
        <div className="w-full max-w-sm rounded-3xl bg-gradient-to-b from-[#170E2B] via-[#10091E] to-[#090512] border border-purple-400/35 shadow-[0_28px_90px_rgba(0,0,0,0.92),0_0_44px_rgba(168,85,247,0.22)] overflow-hidden">
          <div className="px-5 pt-5 pb-3.5 border-b border-white/[0.07] flex items-start justify-between gap-2">
            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#E5B869]">
                Nightly Bar Reconciliation
              </span>
              <h2
                id="bar-reconcile-heading"
                className="mt-1 font-display font-extrabold text-lg text-white leading-tight"
              >
                Enter Bartender / GM PIN
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cancel reconciliation"
              className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-purple-200 flex items-center justify-center transition-colors cursor-pointer"
            >
              ×
            </button>
          </div>

          <div className="p-5 space-y-4">
            {/* Compact Pre-Close Ledger Preview */}
            <div className="rounded-2xl bg-white/[0.035] border border-white/[0.08] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
              <div>
                <span className="block text-[10px] font-bold uppercase tracking-wider text-purple-300/70">
                  Locking Tonight&apos;s Bar
                </span>
                <span className="font-bold text-white tabular-nums">
                  {liveTotals.totalTickets} tickets • {liveTotals.totalItemsPoured} items
                </span>
              </div>
              <div className="text-right">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-[#E5B869]/80">
                  Bar Volume
                </span>
                <span className="font-display font-extrabold text-sm text-[#F7DC9E] tabular-nums">
                  {formatPhpCurrency(liveTotals.totalBarVolumePhp)}
                </span>
              </div>
            </div>

            {/* 4-Dot PIN Indicator */}
            <div className="flex flex-col items-center gap-2 py-1">
              <div className="flex items-center gap-3.5" aria-label={`Entered ${pin.length} of 4 digits`}>
                {[0, 1, 2, 3].map((idx) => {
                  const filled = idx < pin.length;
                  return (
                    <span
                      key={idx}
                      className={`w-3.5 h-3.5 rounded-full border transition-all duration-150 ${
                        filled
                          ? 'bg-[#E5B869] border-[#F7DC9E] scale-110 shadow-[0_0_12px_rgba(229,184,105,0.75)]'
                          : 'bg-white/[0.05] border-purple-400/40'
                      }`}
                    />
                  );
                })}
              </div>
              {errorMsg ? (
                <p role="alert" className="text-[11px] font-semibold text-rose-300 text-center">
                  {errorMsg}
                </p>
              ) : (
                <p className="text-[10px] font-semibold text-purple-300/65 text-center">
                  Bar Lead PIN: 1111 • GM / Owner PIN: 0000
                </p>
              )}
            </div>

            {/* Touch-Friendly 4-Digit Numeric Keypad */}
            <div className="grid grid-cols-3 gap-2">
              {KEYPAD_ROWS.flat().map((key) => {
                const isUtility = key === 'CLR' || key === 'DEL';
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={submitting}
                    onClick={() => handleDigit(key)}
                    className={`h-12 rounded-2xl font-display font-extrabold transition-all active:scale-95 cursor-pointer ${
                      isUtility
                        ? 'bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-xs tracking-wider text-purple-200/80'
                        : 'bg-white/[0.07] hover:bg-purple-500/25 border border-purple-400/25 text-lg text-white'
                    }`}
                  >
                    {key}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
