'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  formatPhpCurrency,
  INTERPOL_INSTAPAY_RECEIVER,
  uploadCardReceiptPhoto,
  type DrinkTicket,
} from '@nix/database';
import type { CompDiscountRequest } from './compRequests';
import { BillOutCellularBar } from './BillOutCellularBar';
import { MayaCardNetworkBadges } from './PaymentBrandMarks';

export type SettlementPaymentMethod = 'instapay' | 'cash' | 'card_terminal' | 'gcash';

export interface SettledTabRecord {
  tableCode: string;
  method: SettlementPaymentMethod;
  amountPaidPhp: number;
  cashTenderedPhp?: number;
  changeGivenPhp?: number;
  referenceId: string;
  receiptImageUrl?: string | null;
  verificationStatus?: 'verified' | 'pending_verification';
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

export type CustomerTabInitialStep = 'summary' | 'instapay' | 'cash' | 'card_terminal';

interface CustomerTabModalProps {
  table: CustomerTabTableInfo | null;
  tickets: DrinkTicket[];
  settledRecord: SettledTabRecord | null;
  initialStep?: CustomerTabInitialStep;
  compRequests?: CompDiscountRequest[];
  isOwnerMode?: boolean;
  onOpenCompDiscount?: (tableCode: string) => void;
  onClose: () => void;
  onConfirmSettlement: (record: SettledTabRecord) => void;
}

type ModalStep = 'summary' | 'instapay' | 'cash' | 'card_terminal' | 'receipt';

const CASH_BILL_PRESETS = [5000, 10000, 20000, 50000];
const KEYPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', 'BACK'] as const;

export function formatPaymentMethodLabel(method: SettlementPaymentMethod): string {
  if (method === 'instapay' || method === 'gcash') return 'InstaPay / QRPH';
  if (method === 'card_terminal') return 'Maya Card POS';
  return 'Cash (PHP)';
}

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

function generateSettlementRef(prefix: 'IP' | 'CS' | 'CD', tableCode: string): string {
  const cleanCode = tableCode.replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase() || 'VIP';
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-CEB-${cleanCode}-${rand}`;
}

export function CustomerTabModal({
  table,
  tickets,
  settledRecord,
  initialStep = 'summary',
  compRequests = [],
  isOwnerMode = false,
  onOpenCompDiscount,
  onClose,
  onConfirmSettlement,
}: CustomerTabModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const receiptInputRef = useRef<HTMLInputElement>(null);
  const cashInputId = useId();
  const instapayRefInputId = useId();
  const cardRefInputId = useId();

  const [step, setStep] = useState<ModalStep>('summary');
  const [instapayRef, setInstapayRef] = useState('');
  const [instapayRefError, setInstapayRefError] = useState('');
  const [cashTenderText, setCashTenderText] = useState('');
  const [cardApprovalRef, setCardApprovalRef] = useState('');
  const [receiptImageUrl, setReceiptImageUrl] = useState<string | null>(null);
  const [receiptStorageMode, setReceiptStorageMode] = useState<'supabase' | 'local_data_url' | null>(null);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [receiptUploadError, setReceiptUploadError] = useState('');
  const [inspectingReceiptUrl, setInspectingReceiptUrl] = useState<string | null>(null);
  const [isSplitOpen, setIsSplitOpen] = useState(false);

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

  // Initialize modal step cleanly whenever opening for a booth
  useEffect(() => {
    if (!table) return;
    setInspectingReceiptUrl(null);
    setInstapayRef('');
    setInstapayRefError('');
    setCardApprovalRef('');
    setReceiptImageUrl(null);
    setReceiptStorageMode(null);
    setReceiptUploadError('');
    setUploadingReceipt(false);

    if (settledRecord) {
      setStep('receipt');
    } else {
      setStep(initialStep);
      if (initialStep === 'cash') {
        setCashTenderText(String(balanceDue));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table?.code, settledRecord, initialStep]);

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

  const openInstaPayView = () => {
    setInstapayRefError('');
    setStep('instapay');
  };

  const openCashView = () => {
    setCashTenderText(String(balanceDue));
    setStep('cash');
  };

  const openCardTerminalView = () => {
    setReceiptUploadError('');
    setStep('card_terminal');
  };

  const parsedTender = Number(cashTenderText.replace(/[^\d.]/g, '')) || 0;
  const cashChange = parsedTender - balanceDue;
  const canConfirmCash = parsedTender >= balanceDue && balanceDue > 0;

  const cleanedInstaPayRef = instapayRef.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const canConfirmInstaPay = cleanedInstaPayRef.length >= 6;
  const canConfirmCard = Boolean(receiptImageUrl) && !uploadingReceipt;

  const handleKeypadTap = (key: (typeof KEYPAD_KEYS)[number]) => {
    setCashTenderText((prev) => {
      if (key === 'BACK') return prev.slice(0, -1);
      const next = (prev === '0' ? '' : prev) + key;
      return next.slice(0, 7);
    });
  };

  const handleCaptureReceiptFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !table) return;
    setUploadingReceipt(true);
    setReceiptUploadError('');
    try {
      const uploaded = await uploadCardReceiptPhoto(file, table.code);
      setReceiptImageUrl(uploaded.url);
      setReceiptStorageMode(uploaded.storageMode);
    } catch {
      setReceiptUploadError('Could not attach card receipt photo. Please try again.');
    } finally {
      setUploadingReceipt(false);
      if (receiptInputRef.current) {
        receiptInputRef.current.value = '';
      }
    }
  };

  const handleConfirmInstaPay = () => {
    if (!table) return;
    if (!canConfirmInstaPay) {
      setInstapayRefError('Enter the 6–12 digit InstaPay / QRPH reference number from the guest receipt.');
      return;
    }
    const record: SettledTabRecord = {
      tableCode: table.code,
      method: 'instapay',
      amountPaidPhp: balanceDue,
      referenceId: cleanedInstaPayRef,
      verificationStatus: 'pending_verification',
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
      verificationStatus: 'verified',
      settledAt: new Date().toISOString(),
    };
    onConfirmSettlement(record);
    setStep('receipt');
  };

  const handleConfirmCardTerminal = () => {
    if (!table || !receiptImageUrl) return;
    const cleanedCardRef = cardApprovalRef.replace(/[^A-Za-z0-9-]/g, '').toUpperCase();
    const record: SettledTabRecord = {
      tableCode: table.code,
      method: 'card_terminal',
      amountPaidPhp: balanceDue,
      referenceId: cleanedCardRef || generateSettlementRef('CD', table.code),
      receiptImageUrl,
      verificationStatus: 'verified',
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
        <div className="relative w-full max-h-[90dvh] rounded-3xl glass-plum flex flex-col overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.88)]">
          {/* Header */}
          <div className="shrink-0 px-4 py-3.5 border-b border-purple-500/20 flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center flex-wrap gap-1.5">
                <h1
                  id="customer-tab-heading"
                  className="font-display font-extrabold text-base text-white"
                >
                  {table.name} • Closeout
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
          {/* STEP 1: TAB SUMMARY & 3-METHOD CLOSEOUT LAUNCHER                */}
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
                  <div className="pt-2 mt-1 border-t border-purple-500/20 flex justify-between items-baseline">
                    <div>
                      <span className="font-display font-extrabold text-sm text-white block">
                        Balance Due
                      </span>
                      <span className="text-[10px] text-purple-300/70">
                        Select closeout payment method
                      </span>
                    </div>
                    <span className="font-display font-extrabold text-lg text-white">
                      {formatPhpCurrency(balanceDue)}
                    </span>
                  </div>
                </div>
              </div>

              {/* 3 Streamlined Payment Methods Footer */}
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
                    <span>{isOwnerMode ? 'Comp / Discount' : 'Request Comp / Discount'}</span>
                  </button>
                )}

                {isSplitOpen && (
                  <div className="flex items-center justify-between text-[10px] text-purple-200/80 px-0.5">
                    <span className="font-bold uppercase tracking-wider">
                      Select Payment Method
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsSplitOpen(false);
                      }}
                      aria-label="Collapse payment options back to Bill Out"
                      title="Collapse to Bill Out"
                      className="w-5 h-5 rounded-full bg-white/10 hover:bg-white/20 border border-purple-400/35 text-purple-200 hover:text-white flex items-center justify-center text-[11px] font-bold leading-none transition active:scale-95"
                    >
                      ×
                    </button>
                  </div>
                )}

                <BillOutCellularBar
                  totalPhp={balanceDue}
                  isSplitOpen={isSplitOpen}
                  onSplitOpenChange={setIsSplitOpen}
                  selectedBoothId={table.code}
                  theme={
                    table.code.toUpperCase().includes('OWNER') ||
                    table.name.toUpperCase().includes('OWNER')
                      ? 'gold'
                      : 'violet'
                  }
                  leftButton={
                    <button
                      type="button"
                      aria-label="Pay via InstaPay GoTyme QR"
                      onClick={openInstaPayView}
                      className="rounded-2xl bg-[#14C8C8] hover:opacity-90 active:scale-[0.98] flex items-center justify-center p-2.5 shadow-lg shadow-[#14C8C8]/25 transition"
                    >
                      <img
                        src="/logos/instapay-logo.png"
                        alt="InstaPay"
                        className="h-11 w-auto object-contain"
                      />
                    </button>
                  }
                  centerButton={
                    <button
                      type="button"
                      onClick={openCashView}
                      className="py-2.5 px-2 rounded-2xl bg-[#16A36E] text-white hover:opacity-90 active:scale-[0.98] flex flex-col items-center justify-center gap-1 shadow-lg shadow-[#16A36E]/25 transition"
                    >
                      <span className="font-display font-extrabold text-sm leading-none">
                        Cash
                      </span>
                      <span className="text-[10px] font-bold text-white/90 leading-none">
                        Change Calc
                      </span>
                    </button>
                  }
                  rightButton={
                    <button
                      type="button"
                      aria-label="Pay via Maya Card POS (Visa, Mastercard, JCB)"
                      onClick={openCardTerminalView}
                      className="py-2.5 px-2 rounded-2xl bg-[#112432] border border-[#75EEA5]/30 text-white hover:bg-[#162e3f] active:scale-[0.98] flex flex-col items-center justify-center shadow-lg shadow-black/40 transition"
                    >
                      <img
                        src="/logos/maya-logo.png"
                        alt="Maya"
                        className="h-5 w-auto object-contain"
                      />
                      <MayaCardNetworkBadges />
                    </button>
                  }
                />
              </div>
            </>
          )}

          {/* =============================================================== */}
          {/* STEP 2A: FULL-SCREEN SCANNABLE GOTYME INSTAPAY QRPH             */}
          {/* =============================================================== */}
          {step === 'instapay' && (
            <>
              <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-4 space-y-3">
                <div className="rounded-3xl bg-[#090514] border border-cyan-400/40 p-3.5 flex flex-col items-center text-center space-y-2.5">
                  <div className="w-full flex items-center justify-between gap-2 text-left">
                    <div>
                      <div className="inline-flex items-center gap-1.5">
                        <span className="bg-white px-1.5 py-0.5 rounded flex items-center justify-center h-4">
                          <img
                            src="/logos/instapay-logo.png"
                            alt="InstaPay"
                            className="h-3.5 w-auto object-contain"
                          />
                        </span>
                        <span className="text-[9.5px] uppercase tracking-[0.18em] font-extrabold text-[#14C8C8]">
                          GoTyme QR
                        </span>
                      </div>
                      <p className="text-xs font-bold text-white mt-1">
                        {INTERPOL_INSTAPAY_RECEIVER.displayLine}
                      </p>
                    </div>
                    <span className="shrink-0 font-display font-extrabold text-xl text-[#14C8C8] tabular-nums">
                      {formatPhpCurrency(balanceDue)}
                    </span>
                  </div>

                  {/* Full-Contrast Untouched GoTyme Bank InstaPay QR */}
                  <div className="w-full max-w-[272px] rounded-2xl bg-white p-1.5 shadow-[0_14px_40px_rgba(0,0,0,0.72)]">
                    <img
                      src={INTERPOL_INSTAPAY_RECEIVER.qrImagePath}
                      alt="Interpol Cebu GoTyme Bank InstaPay QR — Angela Lindsay Tan"
                      className="w-full h-auto block rounded-xl"
                    />
                  </div>

                  <a
                    href={INTERPOL_INSTAPAY_RECEIVER.qrImagePath}
                    download={INTERPOL_INSTAPAY_RECEIVER.qrDownloadFilename}
                    className="w-full py-2 px-3 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-cyan-100 text-[11px] font-bold inline-flex items-center justify-center gap-1.5"
                  >
                    <span>Save QR to Photos</span>
                  </a>
                </div>

                {/* Required Reference Number Input */}
                <div>
                  <label
                    htmlFor={instapayRefInputId}
                    className="block text-[11px] font-semibold text-purple-100 mb-1"
                  >
                    Guest InstaPay / GCash Reference No. <span className="text-amber-300">*</span>
                  </label>
                  <input
                    id={instapayRefInputId}
                    type="text"
                    autoCapitalize="characters"
                    value={instapayRef}
                    onChange={(e) => {
                      setInstapayRef(e.target.value.slice(0, 16));
                      if (instapayRefError) setInstapayRefError('');
                    }}
                    placeholder="Enter last 6–12 digits from guest receipt"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-midnight border border-purple-500/35 focus:border-cyan-400 text-sm font-mono font-bold tracking-wider text-white placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:text-purple-300/45 focus:outline-none"
                  />
                  {instapayRefError && (
                    <p role="alert" className="mt-1 text-[11px] text-rose-300 font-medium">
                      {instapayRefError}
                    </p>
                  )}
                </div>
              </div>

              <div className="shrink-0 p-4 border-t border-purple-500/20 bg-plum/95 space-y-2">
                <button
                  type="button"
                  disabled={!canConfirmInstaPay}
                  onClick={handleConfirmInstaPay}
                  className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-cyan-500 via-teal-400 to-emerald-400 hover:brightness-110 active:scale-[0.98] disabled:opacity-45 text-midnight font-display font-extrabold text-sm shadow-lg shadow-cyan-500/30 transition-all"
                >
                  Mark Paid (Pending Verification) • {formatPhpCurrency(balanceDue)}
                </button>
                <button
                  type="button"
                  onClick={() => setStep('summary')}
                  className="w-full py-2 rounded-xl bg-white/5 hover:bg-white/10 text-purple-200 text-xs font-bold"
                >
                  Back to Closeout Methods
                </button>
              </div>
            </>
          )}

          {/* =============================================================== */}
          {/* STEP 2B: CASH TENDER KEYPAD + PRESET BILLS + AUTO CHANGE        */}
          {/* =============================================================== */}
          {step === 'cash' && (
            <>
              <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-4 space-y-3">
                <div className="rounded-2xl bg-midnight/85 border border-purple-500/20 p-3 flex items-center justify-between tabular-nums">
                  <div>
                    <span className="text-[9.5px] uppercase tracking-wider text-purple-300/75 block">
                      Balance Due
                    </span>
                    <span className="font-display font-extrabold text-xl text-white">
                      {formatPhpCurrency(balanceDue)}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[9.5px] uppercase tracking-wider text-emerald-300/80 block">
                      {canConfirmCash ? 'Change Due' : 'Shortfall'}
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

                {/* Preset Peso Bills */}
                <div className="grid grid-cols-5 gap-1.5 tabular-nums">
                  <button
                    type="button"
                    onClick={() => setCashTenderText(String(balanceDue))}
                    className={`py-2 px-1 rounded-xl border text-[10px] font-extrabold transition-all ${
                      parsedTender === balanceDue
                        ? 'bg-emerald-500/25 border-emerald-400 text-emerald-100'
                        : 'bg-midnight border-purple-500/25 text-purple-100'
                    }`}
                  >
                    Exact
                  </button>
                  {CASH_BILL_PRESETS.map((amount) => (
                    <button
                      key={amount}
                      type="button"
                      onClick={() => setCashTenderText(String(amount))}
                      className={`py-2 px-1 rounded-xl border text-[10px] font-extrabold transition-all ${
                        parsedTender === amount
                          ? 'bg-emerald-500/25 border-emerald-400 text-emerald-100'
                          : 'bg-midnight border-purple-500/25 text-purple-100'
                      }`}
                    >
                      ₱{amount / 1000}k
                    </button>
                  ))}
                </div>

                {/* Cash Received Display Input */}
                <div className="flex rounded-xl bg-midnight border border-purple-500/30 focus-within:border-emerald-400 overflow-hidden">
                  <span className="px-3 py-2.5 text-sm font-extrabold text-emerald-300 bg-emerald-500/10 border-r border-purple-500/20">
                    ₱
                  </span>
                  <input
                    id={cashInputId}
                    type="text"
                    inputMode="numeric"
                    value={cashTenderText}
                    onChange={(e) => setCashTenderText(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder={String(balanceDue)}
                    aria-label="Cash received in PHP"
                    className="w-full px-3 py-2.5 bg-transparent font-display font-extrabold text-lg text-white focus:outline-none tabular-nums"
                  />
                  {cashTenderText && (
                    <button
                      type="button"
                      onClick={() => setCashTenderText('')}
                      className="px-3 text-xs font-bold text-purple-300/75 hover:text-white"
                    >
                      Clear
                    </button>
                  )}
                </div>

                {/* Tactile Numeric Keypad */}
                <div className="grid grid-cols-3 gap-1.5">
                  {KEYPAD_KEYS.map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handleKeypadTap(key)}
                      className="py-2.5 rounded-xl bg-[#120B24] hover:bg-velvet active:scale-95 border border-purple-500/25 font-display font-extrabold text-sm text-white transition-all tabular-nums"
                    >
                      {key === 'BACK' ? '⌫' : key}
                    </button>
                  ))}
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
                  Back to Closeout Methods
                </button>
              </div>
            </>
          )}

          {/* =============================================================== */}
          {/* STEP 2C: EXTERNAL CARD TERMINAL (MANDATORY RECEIPT PHOTO)       */}
          {/* =============================================================== */}
          {step === 'card_terminal' && (
            <>
              <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-4 space-y-3.5">
                <div className="rounded-2xl bg-[#112432] border border-[#75EEA5]/35 p-3.5 flex items-center justify-between tabular-nums">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <img
                        src="/logos/maya-logo.png"
                        alt="Maya"
                        className="h-4 w-auto object-contain"
                      />
                      <span className="text-[9.5px] uppercase tracking-wider font-extrabold text-[#75EEA5]">
                        Card POS Terminal
                      </span>
                    </div>
                    <span className="font-display font-extrabold text-2xl text-white">
                      {formatPhpCurrency(balanceDue)}
                    </span>
                  </div>
                  <span className="px-2.5 py-1 rounded-xl bg-[#75EEA5]/15 border border-[#75EEA5]/40 text-[10px] font-extrabold text-[#75EEA5]">
                    Receipt Required 🧾
                  </span>
                </div>

                {/* Hidden Rear-Camera File Input */}
                <input
                  ref={receiptInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => void handleCaptureReceiptFile(e)}
                  className="hidden"
                />

                {receiptImageUrl ? (
                  <div className="rounded-2xl bg-[#090514] border border-emerald-400/45 p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-emerald-300">
                        <span className="w-2 h-2 rounded-full bg-emerald-400" />
                        Card Slip Attached
                      </span>
                      <span className="text-[9.5px] font-semibold text-purple-300/75">
                        {receiptStorageMode === 'supabase'
                          ? 'Saved to payment-receipts'
                          : 'Attached locally'}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setInspectingReceiptUrl(receiptImageUrl)}
                      className="w-full max-h-[210px] rounded-xl overflow-hidden border border-purple-500/30 bg-black flex items-center justify-center"
                    >
                      <img
                        src={receiptImageUrl}
                        alt="Captured credit card terminal receipt"
                        className="w-full max-h-[210px] object-contain"
                      />
                    </button>

                    <button
                      type="button"
                      disabled={uploadingReceipt}
                      onClick={() => receiptInputRef.current?.click()}
                      className="w-full py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-purple-400/25 text-xs font-bold text-purple-100"
                    >
                      Retake Receipt Photo
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={uploadingReceipt}
                    onClick={() => receiptInputRef.current?.click()}
                    className="w-full py-8 px-4 rounded-2xl border-2 border-dashed border-purple-400/50 bg-purple-500/10 hover:bg-purple-500/15 active:scale-[0.99] transition-all flex flex-col items-center justify-center text-center gap-2"
                  >
                    <div className="w-12 h-12 rounded-2xl bg-purple-500/25 border border-purple-300/45 flex items-center justify-center text-purple-100">
                      <svg
                        className="w-6 h-6"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M3 9a2 2 0 012-2h2.2a1 1 0 00.8-.4l1.2-1.6a1 1 0 01.8-.4h4a1 1 0 01.8.4l1.2 1.6a1 1 0 00.8.4H19a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"
                        />
                        <circle cx="12" cy="13" r="3.5" />
                      </svg>
                    </div>
                    <span className="font-display font-extrabold text-sm text-white">
                      {uploadingReceipt
                        ? 'Uploading Receipt Photo...'
                        : 'Snap Card Terminal Receipt Photo'}
                    </span>
                    <span className="text-[11px] text-purple-200/75 max-w-[260px]">
                      Mandatory before closeout — opens rear camera to attach the printed credit
                      card slip.
                    </span>
                  </button>
                )}

                {receiptUploadError && (
                  <p role="alert" className="text-[11px] text-rose-300 font-medium">
                    {receiptUploadError}
                  </p>
                )}

                {/* Optional Approval / Batch Code */}
                <div>
                  <label
                    htmlFor={cardRefInputId}
                    className="block text-[11px] font-semibold text-purple-200 mb-1"
                  >
                    Approval Code / Last 4 Digits (Optional)
                  </label>
                  <input
                    id={cardRefInputId}
                    type="text"
                    autoCapitalize="characters"
                    value={cardApprovalRef}
                    onChange={(e) => setCardApprovalRef(e.target.value.slice(0, 16))}
                    placeholder="e.g. AUTH-482190"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-midnight border border-purple-500/30 focus:border-purple-400 text-sm font-mono font-bold text-white placeholder:font-sans placeholder:font-normal placeholder:text-purple-300/45 focus:outline-none"
                  />
                </div>
              </div>

              <div className="shrink-0 p-4 border-t border-purple-500/20 bg-plum/95 space-y-2">
                <button
                  type="button"
                  disabled={!canConfirmCard}
                  onClick={handleConfirmCardTerminal}
                  className="w-full py-3.5 rounded-2xl bg-[#112432] hover:bg-[#162e3f] border border-[#75EEA5]/45 active:scale-[0.98] disabled:opacity-45 text-white font-display font-extrabold text-sm shadow-lg shadow-black/45 inline-flex items-center justify-center gap-2 transition-all"
                >
                  <img
                    src="/logos/maya-logo.png"
                    alt=""
                    aria-hidden="true"
                    className="h-3.5 w-auto object-contain"
                  />
                  <span>
                    {canConfirmCard
                      ? `Close Out Card Bill • ${formatPhpCurrency(balanceDue)}`
                      : 'Attach Receipt Photo to Close Out'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setStep('summary')}
                  className="w-full py-2 rounded-xl bg-white/5 hover:bg-white/10 text-purple-200 text-xs font-bold"
                >
                  Back to Closeout Methods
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
                    {activeSettlement.verificationStatus === 'pending_verification'
                      ? 'PAID • PENDING VERIFICATION'
                      : 'TAB SETTLED'}
                  </span>
                  <h2 className="font-display font-extrabold text-2xl text-white tabular-nums">
                    {formatPhpCurrency(activeSettlement.amountPaidPhp)}
                  </h2>
                  <p className="text-xs font-semibold text-emerald-100/90">
                    {formatPaymentMethodLabel(activeSettlement.method)} •{' '}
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
                      {formatPaymentMethodLabel(activeSettlement.method)}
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

                {activeSettlement.receiptImageUrl && (
                  <button
                    type="button"
                    onClick={() => setInspectingReceiptUrl(activeSettlement.receiptImageUrl!)}
                    className="w-full rounded-2xl bg-[#090514] border border-purple-400/35 p-2.5 flex items-center gap-3 hover:border-purple-300/65 transition-colors text-left"
                  >
                    <img
                      src={activeSettlement.receiptImageUrl}
                      alt="Card terminal slip thumbnail"
                      className="w-14 h-14 rounded-xl object-cover border border-purple-500/30 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-500/20 border border-purple-400/40 text-[10px] font-extrabold text-purple-100">
                        Receipt 🧾
                      </span>
                      <p className="text-[11px] text-purple-200/80 mt-1">
                        Tap to inspect full printed card terminal slip
                      </p>
                    </div>
                  </button>
                )}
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

          {/* Fullscreen Card Receipt Lightbox */}
          {inspectingReceiptUrl && (
            <div
              role="dialog"
              aria-label="Inspect card terminal receipt"
              onClick={() => setInspectingReceiptUrl(null)}
              className="absolute inset-0 z-50 bg-black/90 backdrop-blur-md p-4 flex flex-col items-center justify-center gap-3"
            >
              <img
                src={inspectingReceiptUrl}
                alt="Full printed credit card terminal receipt"
                className="max-h-[74dvh] max-w-full rounded-2xl object-contain border border-purple-400/40 shadow-2xl"
              />
              <button
                type="button"
                onClick={() => setInspectingReceiptUrl(null)}
                className="px-5 py-2 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-bold"
              >
                Close Receipt Preview
              </button>
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}
