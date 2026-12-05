'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { formatPhpCurrency, type DrinkTicket } from '@nix/database';
import { INTERPOL_CEBU_BRAND } from '@nix/ui';
import type { CompDiscountRequest } from './compRequests';

export interface SettledTabRecord {
  tableCode: string;
  method: 'gcash' | 'cash';
  amountPaidPhp: number;
  cashTenderedPhp?: number;
  changeGivenPhp?: number;
  referenceId: string;
  settledAt: string;
}

export interface CustomerTabTableInfo {
  code: string;
  name: string;
  guestName: string;
  minSpendPhp: number;
  baseSpendPhp: number;
  grossSpendPhp?: number;
  approvedCompPhp?: number;
  currentSpendPhp: number;
  depositPhp: number;
  capacity: number;
}

interface CustomerTabModalProps {
  table: CustomerTabTableInfo | null;
  tickets: DrinkTicket[];
  settledRecord: SettledTabRecord | null;
  compRequests?: CompDiscountRequest[];
  isOwnerMode?: boolean;
  onOpenCompDiscount?: (tableCode: string) => void;
  onClose: () => void;
  onConfirmSettlement: (record: SettledTabRecord) => void;
}

type ModalStep = 'summary' | 'gcash' | 'cash' | 'receipt';

const CASH_BILL_PRESETS = [5000, 10000, 20000, 50000];

function formatOrderTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('en-PH', {
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

function generateSettlementRef(prefix: 'GC' | 'CS', tableCode: string): string {
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-CEB-${tableCode}-${rand}`;
}

export function CustomerTabModal({
  table,
  tickets,
  settledRecord,
  compRequests = [],
  isOwnerMode = false,
  onOpenCompDiscount,
  onClose,
  onConfirmSettlement,
}: CustomerTabModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cashInputId = useId();

  const [step, setStep] = useState<ModalStep>('summary');
  const [gcashRef, setGcashRef] = useState('');
  const [cashTenderText, setCashTenderText] = useState('');

  // Reset modal view whenever opening for a booth
  useEffect(() => {
    if (!table) return;
    if (settledRecord) {
      setStep('receipt');
    } else {
      setStep('summary');
    }
    setGcashRef(generateSettlementRef('GC', table.code));
  }, [table?.code, settledRecord]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (table && !dialog.open) {
      dialog.showModal();
    } else if (!table && dialog.open) {
      dialog.close();
    }
  }, [table]);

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

  const boothTickets = useMemo(() => {
    if (!table) return [];
    return tickets
      .filter((t) => t.table_id === table.code)
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
  }, [table, tickets]);

  const boothComps = useMemo(() => {
    if (!table) return [];
    return compRequests.filter((r) => r.tableCode === table.code);
  }, [table, compRequests]);

  const pendingBoothComps = useMemo(
    () => boothComps.filter((r) => r.status === 'pending'),
    [boothComps]
  );

  const approvedBoothComps = useMemo(
    () => boothComps.filter((r) => r.status === 'approved'),
    [boothComps]
  );

  const minSpend = table?.minSpendPhp ?? 0;
  const approvedCompPhp =
    table?.approvedCompPhp ??
    approvedBoothComps.reduce((sum, r) => sum + r.discountAmountPhp, 0);
  const grossTabSpend = table?.grossSpendPhp ?? (table?.currentSpendPhp ?? 0) + approvedCompPhp;
  const totalTabSpend = table?.currentSpendPhp ?? Math.max(0, grossTabSpend - approvedCompPhp);
  const coveredByMinimum = Math.min(grossTabSpend, minSpend);
  const remainingCredit = Math.max(0, minSpend - grossTabSpend);
  const overageAmount = Math.max(0, grossTabSpend - minSpend);
  const balanceDue = Math.max(0, Math.max(minSpend, grossTabSpend) - approvedCompPhp);

  // Sync default exact cash tender when entering cash view
  const openCashView = () => {
    setCashTenderText(String(balanceDue));
    setStep('cash');
  };

  const openGcashView = () => {
    if (table) {
      setGcashRef(generateSettlementRef('GC', table.code));
    }
    setStep('gcash');
  };

  const parsedTender = Number(cashTenderText.replace(/[^\d.]/g, '')) || 0;
  const cashChange = parsedTender - balanceDue;
  const canConfirmCash = parsedTender >= balanceDue && balanceDue > 0;

  const handleConfirmGcash = () => {
    if (!table) return;
    const record: SettledTabRecord = {
      tableCode: table.code,
      method: 'gcash',
      amountPaidPhp: balanceDue,
      referenceId: gcashRef || generateSettlementRef('GC', table.code),
      settledAt: new Date().toISOString(),
    };
    onConfirmSettlement(record);
    setStep('receipt');
  };

  const handleConfirmCash = () => {
    if (!table || !canConfirmCash) return;
    const record: SettledTabRecord = {
      tableCode: table.code,
      method: 'cash',
      amountPaidPhp: balanceDue,
      cashTenderedPhp: parsedTender,
      changeGivenPhp: Math.max(0, cashChange),
      referenceId: generateSettlementRef('CS', table.code),
      settledAt: new Date().toISOString(),
    };
    onConfirmSettlement(record);
    setStep('receipt');
  };

  const activeSettlement = settledRecord;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="customer-tab-heading"
      className="nix-detail-dialog"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      {table && (
        <div className="w-full max-h-[88dvh] rounded-3xl glass-plum flex flex-col overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.88)]">
          {/* Header */}
          <div className="shrink-0 px-4 py-3.5 border-b border-purple-500/20 flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center flex-wrap gap-1.5">
                <h1
                  id="customer-tab-heading"
                  className="font-display font-extrabold text-base text-white"
                >
                  {table.name} • Tab
                </h1>
                {activeSettlement ? (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-400/50 text-[10px] font-extrabold text-emerald-200">
                    Settled
                  </span>
                ) : (
                  <>
                    <span className="px-2 py-0.5 rounded-full bg-purple-500/25 border border-purple-400/45 text-[10px] font-extrabold text-purple-100">
                      Open Tab
                    </span>
                    {pendingBoothComps.length > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/45 text-[9px] font-extrabold text-amber-200">
                        Pending Owner Approval
                      </span>
                    )}
                  </>
                )}
              </div>
              <p className="text-[11px] text-purple-300/80 mt-0.5">
                Host: <strong className="text-white">{table.guestName}</strong> • Up to{' '}
                {table.capacity} Pax
              </p>
            </div>

            <button
              type="button"
              autoFocus
              aria-label="Close customer tab modal"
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

          {/* =============================================================== */}
          {/* STEP 1: TAB SUMMARY & ITEMIZED HISTORY                          */}
          {/* =============================================================== */}
          {step === 'summary' && (
            <>
              <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-4 space-y-3.5">
                {/* Consumable KPI Summary */}
                <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
                  <div className="rounded-2xl bg-midnight/85 border border-purple-500/20 p-2.5">
                    <span className="text-[9px] uppercase tracking-wider text-purple-300/70 block">
                      Consumable Min
                    </span>
                    <span className="font-display font-extrabold text-sm text-white mt-0.5 block">
                      {formatPhpCurrency(minSpend)}
                    </span>
                  </div>

                  <div className="rounded-2xl bg-midnight/85 border border-purple-500/20 p-2.5">
                    <span className="text-[9px] uppercase tracking-wider text-purple-300/70 block">
                      Ordered
                    </span>
                    <span className="font-display font-extrabold text-sm text-purple-200 mt-0.5 block">
                      {formatPhpCurrency(totalTabSpend)}
                    </span>
                  </div>

                  <div
                    className={`rounded-2xl p-2.5 border ${
                      overageAmount > 0
                        ? 'bg-fuchsia-950/40 border-fuchsia-400/40'
                        : 'bg-midnight/85 border-purple-500/20'
                    }`}
                  >
                    <span className="text-[9px] uppercase tracking-wider text-purple-300/75 block">
                      {overageAmount > 0 ? 'Overage' : 'Remaining'}
                    </span>
                    <span
                      className={`font-display font-extrabold text-sm mt-0.5 block ${
                        overageAmount > 0 ? 'text-fuchsia-200' : 'text-emerald-300'
                      }`}
                    >
                      {overageAmount > 0
                        ? `+${formatPhpCurrency(overageAmount)}`
                        : formatPhpCurrency(remainingCredit)}
                    </span>
                  </div>
                </div>

                {/* Full Itemized Tab History */}
                <div className="rounded-2xl bg-midnight/85 border border-purple-500/20 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase tracking-wider font-bold text-purple-300/80">
                      Itemized Tab History
                    </span>
                    <span className="text-[10px] text-purple-300/70 tabular-nums">
                      {boothTickets.length} order{boothTickets.length === 1 ? '' : 's'}
                    </span>
                  </div>

                  {table.baseSpendPhp === 0 && boothTickets.length === 0 ? (
                    <p className="text-xs text-purple-300/65 py-3 text-center">
                      No bottles or mixers ordered yet — full {formatPhpCurrency(minSpend)}{' '}
                      consumable credit available.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {table.baseSpendPhp > 0 && (
                        <div className="rounded-xl bg-plum/60 border border-purple-500/15 p-2.5 flex items-center justify-between gap-2 text-xs tabular-nums">
                          <div>
                            <p className="font-bold text-white">Opening Bottle Service</p>
                            <p className="text-[10px] text-purple-300/70">
                              Pre-tab consumable balance
                            </p>
                          </div>
                          <span className="font-bold text-purple-100">
                            {formatPhpCurrency(table.baseSpendPhp)}
                          </span>
                        </div>
                      )}

                      {boothTickets.map((ticket) => (
                        <div
                          key={ticket.idempotency_key}
                          className="rounded-xl bg-plum/65 border border-purple-500/15 p-2.5 space-y-1.5"
                        >
                          <div className="flex items-center justify-between text-[10px] text-purple-300/75">
                            <span className="font-semibold text-purple-200">
                              {ticket.staff_name || 'VIP Server'}
                            </span>
                            <span className="font-mono tabular-nums">
                              {formatOrderTime(ticket.created_at)}
                            </span>
                          </div>
                          <ul className="space-y-1 text-xs tabular-nums">
                            {ticket.items.map((item) => (
                              <li
                                key={item.sku_id}
                                className="flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <span className="text-purple-300 font-bold">{item.qty}×</span>{' '}
                                  <span className="text-white font-medium">{item.name}</span>
                                  <span className="block text-[10px] text-purple-300/65">
                                    {formatPhpCurrency(item.unit_price_php)} ea
                                  </span>
                                </div>
                                <span className="font-bold text-purple-100 shrink-0">
                                  {formatPhpCurrency(item.qty * item.unit_price_php)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Total Due Breakdown */}
                <div className="rounded-2xl bg-plum/90 border border-purple-400/25 p-3.5 space-y-1.5 text-xs tabular-nums">
                  <div className="flex justify-between text-purple-200/80">
                    <span>Consumable Minimum</span>
                    <span>{formatPhpCurrency(minSpend)}</span>
                  </div>
                  <div className="flex justify-between text-purple-200/80">
                    <span>Total Tab Spend</span>
                    <span>{formatPhpCurrency(grossTabSpend)}</span>
                  </div>
                  <div className="flex justify-between text-purple-200/80">
                    <span>Covered by Minimum</span>
                    <span>{formatPhpCurrency(coveredByMinimum)}</span>
                  </div>
                  {overageAmount > 0 && (
                    <div className="flex justify-between text-fuchsia-200 font-semibold">
                      <span>Overage Above Minimum</span>
                      <span>+{formatPhpCurrency(overageAmount)}</span>
                    </div>
                  )}
                  {approvedCompPhp > 0 && (
                    <div className="space-y-1 pt-1 border-t border-amber-400/20">
                      <div className="flex justify-between text-amber-200 font-bold">
                        <span>Comps &amp; Discounts ({approvedBoothComps.length})</span>
                        <span>-{formatPhpCurrency(approvedCompPhp)}</span>
                      </div>
                      {approvedBoothComps.map((comp) => (
                        <div
                          key={comp.id}
                          className="flex justify-between text-[10px] text-amber-200/80"
                        >
                          <span className="truncate pr-2">
                            {comp.offerSummary} • {comp.reason}
                          </span>
                          <span className="shrink-0">
                            -{formatPhpCurrency(comp.discountAmountPhp)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  {pendingBoothComps.length > 0 && (
                    <div className="rounded-xl bg-amber-950/35 border border-amber-400/35 px-2.5 py-1.5 text-[10px] text-amber-200 flex items-center justify-between gap-2">
                      <span className="truncate">
                        Pending Owner Approval: {pendingBoothComps[0].offerSummary}
                      </span>
                      <span className="shrink-0 font-extrabold uppercase text-[9px] text-amber-300">
                        Pending
                      </span>
                    </div>
                  )}
                  <div className="pt-2 mt-1 border-t border-purple-500/20 flex justify-between items-baseline">
                    <div>
                      <span className="font-display font-extrabold text-sm text-white block">
                        Balance Due
                      </span>
                      <span className="text-[10px] text-purple-300/70">
                        Full VIP check settlement
                      </span>
                    </div>
                    <span className="font-display font-extrabold text-lg text-white">
                      {formatPhpCurrency(balanceDue)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Secondary Comp / Discount + GCash & Cash Settlement Footer */}
              <div className="shrink-0 p-4 border-t border-purple-500/20 bg-plum/95 space-y-2">
                {onOpenCompDiscount && (
                  <button
                    type="button"
                    onClick={() => onOpenCompDiscount(table.code)}
                    className={`w-full py-2 px-3 rounded-xl border text-[11px] font-bold transition-all active:scale-[0.99] flex items-center justify-center gap-1.5 ${
                      isOwnerMode
                        ? 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/45 text-amber-200'
                        : 'bg-midnight/85 hover:bg-velvet border-purple-500/30 text-purple-200'
                    }`}
                  >
                    <svg
                      className={`w-3.5 h-3.5 ${isOwnerMode ? 'text-amber-300' : 'text-purple-300'}`}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.1"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M9 14l6-6m-5.5.5h.01m4.99 5h.01M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16l3.5-2 3.5 2 3.5-2 3.5 2z"
                      />
                    </svg>
                    <span>{isOwnerMode ? 'Comp / Discount' : 'Request Comp / Discount'}</span>
                  </button>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={openGcashView}
                    className="py-3.5 px-3 rounded-2xl bg-[#007DFE] hover:bg-[#006CE0] active:scale-[0.98] text-white font-display font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-lg shadow-[#007DFE]/30 transition-all"
                  >
                    <span className="w-4 h-4 rounded-full bg-white text-[#007DFE] font-extrabold text-[10px] flex items-center justify-center">
                      G
                    </span>
                    <span>Pay with GCash</span>
                  </button>

                  <button
                    type="button"
                    onClick={openCashView}
                    className="py-3.5 px-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:brightness-110 active:scale-[0.98] text-midnight font-display font-extrabold text-xs shadow-lg shadow-emerald-500/25 transition-all"
                  >
                    Pay with Cash
                  </button>
                </div>
              </div>
            </>
          )}

          {/* =============================================================== */}
          {/* STEP 2A: INLINE GCASH QR / PAYMONGO EXPRESS CHECKOUT            */}
          {/* =============================================================== */}
          {step === 'gcash' && (
            <>
              <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-4 space-y-3.5">
                <div className="rounded-3xl bg-white text-zinc-900 overflow-hidden shadow-2xl">
                  <div className="bg-[#007DFE] px-4 py-3 text-white flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-full bg-white text-[#007DFE] font-extrabold text-xs flex items-center justify-center">
                        G
                      </span>
                      <span className="font-display font-extrabold text-sm">
                        GCash Express QR
                      </span>
                    </div>
                    <span className="text-[10px] uppercase tracking-wider bg-white/20 px-2 py-0.5 rounded font-bold">
                      PayMongo PH
                    </span>
                  </div>

                  <div className="p-4 flex flex-col items-center text-center space-y-3">
                    <div>
                      <p className="text-[11px] text-zinc-500 font-semibold">
                        {INTERPOL_CEBU_BRAND.name} {INTERPOL_CEBU_BRAND.city.toUpperCase()} •{' '}
                        {table.name}
                      </p>
                      <p className="font-display font-extrabold text-3xl text-[#007DFE] mt-1 tabular-nums">
                        {formatPhpCurrency(balanceDue)}
                      </p>
                    </div>

                    <div className="p-3 rounded-2xl bg-white border-2 border-zinc-200 shadow-inner">
                      <QRCodeSVG
                        value={`nix://pay/gcash/${INTERPOL_CEBU_BRAND.venueId}/${table.code}/${balanceDue}/${gcashRef}`}
                        size={148}
                        bgColor="#FFFFFF"
                        fgColor="#07040F"
                        level="M"
                        title={`Interpol Cebu GCash QR for ${table.name}`}
                      />
                    </div>

                    <div className="w-full rounded-xl bg-zinc-100 px-3 py-2 flex items-center justify-between text-xs">
                      <span className="text-zinc-500 font-medium">Reference No.</span>
                      <span className="font-mono font-bold text-zinc-800">{gcashRef}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="shrink-0 p-4 border-t border-purple-500/20 bg-plum/95 space-y-2">
                <button
                  type="button"
                  onClick={handleConfirmGcash}
                  className="w-full py-3.5 rounded-2xl bg-[#007DFE] hover:bg-[#006CE0] active:scale-[0.98] text-white font-display font-extrabold text-sm shadow-lg shadow-[#007DFE]/30 transition-all"
                >
                  Confirm GCash Payment • {formatPhpCurrency(balanceDue)}
                </button>
                <button
                  type="button"
                  onClick={() => setStep('summary')}
                  className="w-full py-2 rounded-xl bg-white/5 hover:bg-white/10 text-purple-200 text-xs font-bold"
                >
                  Back to Tab Summary
                </button>
              </div>
            </>
          )}

          {/* =============================================================== */}
          {/* STEP 2B: CASH TENDER & LIVE CHANGE CALCULATION                  */}
          {/* =============================================================== */}
          {step === 'cash' && (
            <>
              <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-4 space-y-3.5">
                <div className="rounded-2xl bg-midnight/85 border border-purple-500/20 p-3.5 flex items-center justify-between tabular-nums">
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-purple-300/75 block">
                      Balance Due
                    </span>
                    <span className="font-display font-extrabold text-2xl text-white">
                      {formatPhpCurrency(balanceDue)}
                    </span>
                  </div>
                  <span className="px-2.5 py-1 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-xs font-bold text-emerald-300">
                    PHP Cash
                  </span>
                </div>

                {/* Smart Peso Bill Presets */}
                <div className="space-y-1.5">
                  <span className="text-[10px] uppercase tracking-wider font-bold text-purple-300/80 block">
                    Quick Cash Tender Presets
                  </span>
                  <div className="grid grid-cols-3 gap-2 tabular-nums">
                    <button
                      type="button"
                      onClick={() => setCashTenderText(String(balanceDue))}
                      className={`py-2.5 px-2 rounded-xl border text-xs font-extrabold transition-all ${
                        parsedTender === balanceDue
                          ? 'bg-emerald-500/25 border-emerald-400 text-emerald-100'
                          : 'bg-midnight border-purple-500/25 text-purple-100 hover:border-purple-400'
                      }`}
                    >
                      Exact ({formatPhpCurrency(balanceDue)})
                    </button>
                    {CASH_BILL_PRESETS.map((amount) => (
                      <button
                        key={amount}
                        type="button"
                        onClick={() => setCashTenderText(String(amount))}
                        className={`py-2.5 px-2 rounded-xl border text-xs font-extrabold transition-all ${
                          parsedTender === amount
                            ? 'bg-emerald-500/25 border-emerald-400 text-emerald-100'
                            : 'bg-midnight border-purple-500/25 text-purple-100 hover:border-purple-400'
                        }`}
                      >
                        {formatPhpCurrency(amount)}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Custom Cash Input */}
                <div>
                  <label
                    htmlFor={cashInputId}
                    className="block text-[11px] font-semibold text-purple-200 mb-1"
                  >
                    Cash Received (PHP)
                  </label>
                  <div className="flex rounded-xl bg-midnight border border-purple-500/30 focus-within:border-emerald-400 overflow-hidden">
                    <span className="px-3 py-3 text-sm font-extrabold text-emerald-300 bg-emerald-500/10 border-r border-purple-500/20">
                      ₱
                    </span>
                    <input
                      id={cashInputId}
                      type="text"
                      inputMode="numeric"
                      value={cashTenderText}
                      onChange={(e) => setCashTenderText(e.target.value.replace(/[^\d]/g, ''))}
                      placeholder={String(balanceDue)}
                      className="w-full px-3 py-3 bg-transparent font-display font-extrabold text-base text-white focus:outline-none tabular-nums"
                    />
                  </div>
                </div>

                {/* Live Change Calculation */}
                <div
                  className={`rounded-2xl p-3.5 border flex items-center justify-between tabular-nums ${
                    canConfirmCash
                      ? 'bg-emerald-950/45 border-emerald-400/45'
                      : 'bg-amber-950/40 border-amber-400/45'
                  }`}
                >
                  <span
                    className={`text-xs font-bold ${
                      canConfirmCash ? 'text-emerald-200' : 'text-amber-200'
                    }`}
                  >
                    {canConfirmCash ? 'Change Due to Guest' : 'Shortfall Remaining'}
                  </span>
                  <span
                    className={`font-display font-extrabold text-xl ${
                      canConfirmCash ? 'text-emerald-300' : 'text-amber-300'
                    }`}
                  >
                    {formatPhpCurrency(Math.abs(cashChange))}
                  </span>
                </div>
              </div>

              <div className="shrink-0 p-4 border-t border-purple-500/20 bg-plum/95 space-y-2">
                <button
                  type="button"
                  disabled={!canConfirmCash}
                  onClick={handleConfirmCash}
                  className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:brightness-110 active:scale-[0.98] disabled:opacity-45 text-midnight font-display font-extrabold text-sm shadow-lg shadow-emerald-500/25 transition-all"
                >
                  Confirm Cash Payment • {formatPhpCurrency(balanceDue)}
                </button>
                <button
                  type="button"
                  onClick={() => setStep('summary')}
                  className="w-full py-2 rounded-xl bg-white/5 hover:bg-white/10 text-purple-200 text-xs font-bold"
                >
                  Back to Tab Summary
                </button>
              </div>
            </>
          )}

          {/* =============================================================== */}
          {/* STEP 3: TAB SETTLED CONFIRMATION RECEIPT                        */}
          {/* =============================================================== */}
          {step === 'receipt' && activeSettlement && (
            <>
              <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-4 space-y-3.5">
                <div className="rounded-3xl bg-emerald-950/55 border border-emerald-400/50 p-5 text-center space-y-2">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-400/20 border border-emerald-300/50 flex items-center justify-center mx-auto text-emerald-300">
                    <svg
                      className="w-7 h-7"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.8"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                  </div>
                  <span className="text-[10px] uppercase tracking-[0.24em] font-extrabold text-emerald-300 block">
                    TAB SETTLED
                  </span>
                  <h2 className="font-display font-extrabold text-2xl text-white tabular-nums">
                    {formatPhpCurrency(activeSettlement.amountPaidPhp)}
                  </h2>
                  <p className="text-xs font-semibold text-emerald-100/90">
                    {activeSettlement.method === 'gcash' ? 'Paid via GCash' : 'Paid via Cash'} •{' '}
                    {formatOrderTime(activeSettlement.settledAt)}
                  </p>
                </div>

                <div className="rounded-2xl bg-midnight/85 border border-purple-500/20 p-3.5 space-y-2 text-xs tabular-nums">
                  <div className="flex justify-between text-purple-200/80">
                    <span>VIP Booth / Host</span>
                    <span className="font-bold text-white">
                      {table.code} • {table.guestName}
                    </span>
                  </div>
                  <div className="flex justify-between text-purple-200/80">
                    <span>Reference ID</span>
                    <span className="font-mono font-bold text-purple-100">
                      {activeSettlement.referenceId}
                    </span>
                  </div>
                  <div className="flex justify-between text-purple-200/80">
                    <span>Payment Method</span>
                    <span className="font-bold text-emerald-300">
                      {activeSettlement.method === 'gcash' ? 'GCash Express' : 'Cash (PHP)'}
                    </span>
                  </div>
                  {activeSettlement.method === 'cash' &&
                    typeof activeSettlement.cashTenderedPhp === 'number' && (
                      <>
                        <div className="flex justify-between text-purple-200/80">
                          <span>Cash Tendered</span>
                          <span className="font-bold text-white">
                            {formatPhpCurrency(activeSettlement.cashTenderedPhp)}
                          </span>
                        </div>
                        <div className="flex justify-between text-emerald-300 font-bold">
                          <span>Change Given</span>
                          <span>{formatPhpCurrency(activeSettlement.changeGivenPhp ?? 0)}</span>
                        </div>
                      </>
                    )}
                </div>
              </div>

              <div className="shrink-0 p-4 border-t border-purple-500/20 bg-plum/95">
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full py-3 rounded-2xl bg-white/10 hover:bg-white/15 text-white font-display font-bold text-sm transition-colors"
                >
                  Done
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </dialog>
  );
}
