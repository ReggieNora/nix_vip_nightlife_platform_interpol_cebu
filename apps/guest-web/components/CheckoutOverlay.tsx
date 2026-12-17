'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import {
  INTERPOL_INSTAPAY_RECEIVER,
  slugifyMenuKey,
  useLiveMenuCatalog,
} from '@nix/database';
import { getPaymentMode } from '@/lib/env';
import { BOTTLE_CATALOG, formatPHP } from '@/lib/mock-data';
import { calculateCheckoutAmounts } from '@/lib/paymongo';
import type { FloorplanTable, PreorderedBottle } from '@/lib/types';

export type GuestCheckoutPaymentChoice = 'instapay_qr' | 'pay_at_door' | 'gcash';

export interface CheckoutFormPayload {
  guestName: string;
  guestPhone: string;
  guestCount: number;
  includeConvenienceFee: boolean;
  preorderedBottles: PreorderedBottle[];
  deposit: number;
  convenienceFee: number;
  totalPhp: number;
  paymentChoice: GuestCheckoutPaymentChoice;
  paymentReference?: string | null;
}

interface CheckoutOverlayProps {
  open: boolean;
  venueSlug?: string;
  table: FloorplanTable | null;
  dateLabel: string;
  doorsOpen: string;
  heldUntil: string | null;
  submitting: boolean;
  onBack: () => void;
  onExpired: () => void;
  onSubmitCheckout: (payload: CheckoutFormPayload) => void;
}

export function CheckoutOverlay({
  open,
  venueSlug = 'interpol-cebu',
  table,
  dateLabel,
  doorsOpen,
  heldUntil,
  submitting,
  onBack,
  onExpired,
  onSubmitCheckout,
}: CheckoutOverlayProps) {
  const nameId = useId();
  const phoneId = useId();
  const countId = useId();
  const feeSwitchId = useId();
  const refInputId = useId();

  const paymentMode = getPaymentMode();
  const isManualQrMode = paymentMode === 'manual_qr';

  const [guestName, setGuestName] = useState('Miguel Santos');
  const [guestPhone, setGuestPhone] = useState('917 842 9104');
  const [guestCount, setGuestCount] = useState(6);
  const [includeConvenienceFee, setIncludeConvenienceFee] = useState(true);
  const [manualMethod, setManualMethod] = useState<'instapay_qr' | 'pay_at_door'>('instapay_qr');
  const [instapayRef, setInstapayRef] = useState('');
  const [bottleQty, setBottleQty] = useState<Record<string, number>>({});
  const [secondsLeft, setSecondsLeft] = useState(599);
  const [validationError, setValidationError] = useState('');
  const [refError, setRefError] = useState('');

  const [supportsNativeSwitch, setSupportsNativeSwitch] = useState(false);

  // Feature-detect native <input type="checkbox" switch> support for graceful CSS fallback
  useEffect(() => {
    if (
      typeof HTMLInputElement !== 'undefined' &&
      'switch' in HTMLInputElement.prototype
    ) {
      setSupportsNativeSwitch(true);
    }
  }, []);

  // Sync 10-minute hold countdown to heldUntil from /api/tables/hold
  useEffect(() => {
    if (!open) return;

    const computeRemaining = () => {
      if (!heldUntil) return 599;
      const diff = Math.floor((new Date(heldUntil).getTime() - Date.now()) / 1000);
      return Math.max(0, diff);
    };

    setSecondsLeft(computeRemaining());

    const timer = setInterval(() => {
      const next = computeRemaining();
      setSecondsLeft(next);
      if (next <= 0) {
        clearInterval(timer);
        onExpired();
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [open, heldUntil, onExpired]);

  // Reset bottle selection & reference when opening checkout for a new table
  useEffect(() => {
    if (open) {
      setBottleQty({});
      setValidationError('');
      setRefError('');
      setInstapayRef('');
      setManualMethod('instapay_qr');
    }
  }, [open, table?.id]);

  const totalBottlesAdded = useMemo(
    () => Object.values(bottleQty).reduce((sum, q) => sum + q, 0),
    [bottleQty]
  );
  const { items: liveMenuItems } = useLiveMenuCatalog(venueSlug);

  const liveOutOfStockKeys = useMemo(() => {
    const set = new Set<string>();
    for (const item of liveMenuItems) {
      if (item.is_available === false || item.eighty_sixed === true) {
        set.add(item.slug);
        set.add(item.sku_id);
        set.add(slugifyMenuKey(item.name));
      }
    }
    return set;
  }, [liveMenuItems]);

  const isBottle86 = (bottle: { id: string; name: string }): boolean =>
    liveOutOfStockKeys.has(bottle.id) ||
    liveOutOfStockKeys.has(slugifyMenuKey(bottle.name));

  if (!open || !table) return null;

  const paymongoAmounts = calculateCheckoutAmounts(table.deposit, includeConvenienceFee);
  const deposit = table.deposit;
  const convenienceFee = isManualQrMode ? 0 : paymongoAmounts.convenienceFee;
  const totalPhp = isManualQrMode
    ? manualMethod === 'pay_at_door'
      ? 0
      : deposit
    : paymongoAmounts.totalPhp;

  const cleanedRef = instapayRef.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const isRefValid = cleanedRef.length >= 6 && cleanedRef.length <= 16;

  const minutesText = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secondsText = String(secondsLeft % 60).padStart(2, '0');

  const adjustBottle = (id: string, delta: number) => {
    const target = BOTTLE_CATALOG.find((b) => b.id === id);
    if (delta > 0 && target && isBottle86(target)) return;
    setBottleQty((prev) => ({
      ...prev,
      [id]: Math.max(0, (prev[id] ?? 0) + delta),
    }));
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmedName = guestName.trim();
    if (!trimmedName) {
      setValidationError('Enter your full name for the VIP door list.');
      document.getElementById(nameId)?.focus();
      return;
    }

    if (isManualQrMode && manualMethod === 'instapay_qr' && !isRefValid) {
      setRefError('Enter the last 6–12 digits of your InstaPay / GCash reference number.');
      document.getElementById(refInputId)?.focus();
      return;
    }

    const blockedBottles = BOTTLE_CATALOG.filter(
      (b) => (bottleQty[b.id] ?? 0) > 0 && isBottle86(b)
    );
    if (blockedBottles.length > 0) {
      setValidationError(
        `Remove 86'd items before ordering: ${blockedBottles.map((b) => b.name).join(', ')}`
      );
      return;
    }

    setValidationError('');
    setRefError('');
    const preorderedBottles: PreorderedBottle[] = BOTTLE_CATALOG.filter(
      (b) => (bottleQty[b.id] ?? 0) > 0
    ).map((b) => ({
      ...b,
      qty: bottleQty[b.id] ?? 0,
    }));

    onSubmitCheckout({
      guestName: trimmedName,
      guestPhone: guestPhone.trim() || '917 842 9104',
      guestCount,
      includeConvenienceFee: isManualQrMode ? false : includeConvenienceFee,
      preorderedBottles,
      deposit,
      convenienceFee,
      totalPhp,
      paymentChoice: isManualQrMode ? manualMethod : 'gcash',
      paymentReference: isManualQrMode && manualMethod === 'instapay_qr' ? cleanedRef : null,
    });
  };

  return (
    <div className="absolute inset-0 z-40 bg-midnight flex flex-col overflow-hidden">
      {/* Checkout Header (shrink-0) */}
      <div className="shrink-0 px-4 py-3 border-b border-purple-500/20 bg-plum/90 flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="text-xs font-semibold text-purple-300 hover:text-white flex items-center gap-1"
        >
          <svg
            className="w-4 h-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          <span>Floorplan</span>
        </button>

        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-400/35 text-amber-300 text-[11px] font-semibold tabular-nums">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />
          <span>
            Hold <strong>{`${minutesText}:${secondsText}`}</strong>
          </span>
        </div>
      </div>

      {/* Semantic Form wrapping scrollable body + pinned CTA */}
      <form
        onSubmit={handleSubmit}
        noValidate
        className="flex-1 min-h-0 flex flex-col overflow-hidden"
      >
        <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-4 space-y-3.5">
          {/* Selected Booth Card */}
          {(() => {
            const isOwners =
              table.id === "OWNER'S TABLE" || table.name.toUpperCase().includes('OWNER');
            return (
              <div
                className={`rounded-2xl p-3.5 flex items-center justify-between border ${
                  isOwners
                    ? 'bg-[#161108] border-[#E5B869]/80 shadow-[0_0_22px_rgba(229,184,105,0.26)]'
                    : 'bg-gradient-to-r from-plum to-velvet border-purple-400/35'
                }`}
              >
                <div className="min-w-0">
                  <span
                    className={`text-[10px] uppercase tracking-wider font-semibold block ${
                      isOwners ? 'text-[#E5B869]' : 'text-purple-300'
                    }`}
                  >
                    {dateLabel} • {doorsOpen}
                  </span>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    {isOwners && (
                      <svg
                        className="w-4 h-4 text-[#E5B869] shrink-0"
                        viewBox="0 0 24 24"
                        fill="currentColor"
                        aria-hidden="true"
                      >
                        <path d="M3 18h18v2H3v-2zm0-2l2-9 4.5 4L12 5l2.5 6L19 7l2 9H3z" />
                      </svg>
                    )}
                    <h2
                      className={`font-display font-extrabold text-lg whitespace-nowrap leading-tight ${
                        isOwners ? 'text-[#F7DC9E]' : 'text-white'
                      }`}
                    >
                      {table.name}
                    </h2>
                  </div>
                  <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                    <span
                      className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[9.5px] font-extrabold uppercase tracking-wider border ${
                        isOwners
                          ? 'bg-[#E5B869]/15 text-[#F5D28E] border-[#E5B869]/40'
                          : 'bg-white/[0.06] text-purple-200/85 border-purple-400/20'
                      }`}
                    >
                      {table.capacity} PAX LIMIT
                    </span>
                    <span
                      className={`text-[11px] font-medium tabular-nums ${
                        isOwners ? 'text-[#C8B99E]' : 'text-purple-200/75'
                      }`}
                    >
                      • {table.zone === 'dj' ? 'Beside DJ' : 'Mezzanine'} • {formatPHP(table.minSpend)} min
                    </span>
                  </div>
                </div>
                <div className="text-right shrink-0 pl-2">
                  <span
                    className={`text-[10px] block ${
                      isOwners ? 'text-[#E5B869]/75' : 'text-purple-300/70'
                    }`}
                  >
                    Deposit
                  </span>
                  <span
                    className={`font-display font-extrabold text-lg tabular-nums ${
                      isOwners ? 'text-[#F7DC9E]' : 'text-purple-200'
                    }`}
                  >
                    {formatPHP(table.deposit)}
                  </span>
                </div>
              </div>
            );
          })()}

          {/* Zero-Login Fields */}
          <div className="space-y-2.5">
            <div>
              <label htmlFor={nameId} className="block text-[11px] font-medium text-purple-200 mb-1">
                Full Name (Door VIP List) <span aria-hidden="true">*</span>
              </label>
              <input
                id={nameId}
                name="guestName"
                type="text"
                required
                autoComplete="name"
                enterKeyHint="next"
                value={guestName}
                aria-invalid={validationError ? 'true' : undefined}
                aria-describedby={validationError ? 'checkout-name-error' : undefined}
                onChange={(e) => {
                  setGuestName(e.target.value);
                  if (validationError && e.target.value.trim()) setValidationError('');
                }}
                placeholder="Your full name"
                className="nix-input w-full px-3.5 py-2.5 rounded-xl bg-plum border border-purple-500/25 text-sm text-white placeholder-purple-400/40 focus:outline-none focus:border-purple-400"
              />
              {validationError && (
                <p
                  id="checkout-name-error"
                  role="alert"
                  className="mt-1 text-[11px] text-rose-300 font-medium"
                >
                  {validationError}
                </p>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label
                  htmlFor={phoneId}
                  className="block text-[11px] font-medium text-purple-200 mb-1"
                >
                  Mobile Number (SMS QR)
                </label>
                <div className="flex rounded-xl bg-plum border border-purple-500/25 focus-within:border-purple-400 overflow-hidden">
                  <span className="px-2.5 py-2.5 text-xs text-purple-300 bg-purple-500/10 border-r border-purple-500/20 font-semibold">
                    +63
                  </span>
                  <input
                    id={phoneId}
                    name="guestPhone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel-national"
                    enterKeyHint="done"
                    value={guestPhone}
                    onChange={(e) => setGuestPhone(e.target.value)}
                    placeholder="917 555 0192"
                    className="nix-input w-full px-2.5 py-2.5 bg-transparent text-sm text-white focus:outline-none tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor={countId}
                  className="block text-[11px] font-medium text-purple-200 mb-1"
                >
                  Guests
                </label>
                <select
                  id={countId}
                  name="guestCount"
                  value={guestCount}
                  onChange={(e) => setGuestCount(Number(e.target.value))}
                  className="w-full px-2.5 py-2.5 rounded-xl bg-plum border border-purple-500/25 text-sm text-white focus:outline-none focus:border-purple-400 tabular-nums"
                >
                  <option value={4}>4 Pax</option>
                  <option value={6}>6 Pax</option>
                  <option value={8}>8 Pax</option>
                  {table.capacity >= 10 && <option value={10}>10 Pax</option>}
                </select>
              </div>
            </div>
          </div>

          {/* Native <details> Collapsible Pre-Order Bottle Menu */}
          <details className="bottle-accordion rounded-2xl border border-purple-500/25 bg-plum/70 overflow-hidden">
            <summary className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-purple-500/10 transition-colors select-none">
              <div>
                <span className="text-xs font-bold text-white block">
                  Pre-Order Bottles (Arrival Ready)
                </span>
                <span className="text-[10px] text-purple-300/75">
                  Counts toward your consumable minimum
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {totalBottlesAdded > 0 && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/30 text-purple-200 font-bold">
                    {totalBottlesAdded} added
                  </span>
                )}
                <svg
                  className="bottle-chevron w-4 h-4 text-purple-300 transition-transform duration-200"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                </svg>
              </div>
            </summary>

            <div className="px-3 pb-3 pt-2 border-t border-purple-500/15 grid grid-cols-2 gap-2">
              {BOTTLE_CATALOG.map((b) => {
                const qty = bottleQty[b.id] ?? 0;
                const isOutOfStock = isBottle86(b);
                return (
                  <div
                    key={b.id}
                    aria-disabled={isOutOfStock}
                    className={`group relative overflow-hidden rounded-2xl border bg-[#07040E] min-h-[104px] flex flex-col justify-between transition-all ${
                      isOutOfStock
                        ? 'border-white/15'
                        : qty > 0
                          ? 'border-purple-400 bg-[#120B24] shadow-[0_0_16px_rgba(168,85,247,0.32)]'
                          : 'border-purple-900/40'
                    }`}
                  >
                    {b.imageUrl && (
                      <div
                        aria-hidden="true"
                        className={`pointer-events-none select-none absolute inset-0 ${
                          isOutOfStock ? 'grayscale opacity-50' : ''
                        }`}
                      >
                        <img
                          src={b.imageUrl}
                          alt=""
                          loading="lazy"
                          className="absolute inset-y-0 right-0 h-full w-[60%] object-contain object-right-bottom mix-blend-lighten opacity-95"
                        />
                        <div
                          className="absolute inset-0"
                          style={{
                            background:
                              'linear-gradient(105deg, rgba(7, 4, 14, 0.94) 34%, rgba(7, 4, 14, 0.56) 64%, rgba(7, 4, 14, 0.14) 100%)',
                          }}
                        />
                      </div>
                    )}

                    {isOutOfStock && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
                      >
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="#ef4444"
                          strokeWidth="2"
                          strokeLinecap="round"
                          className="w-[78%] h-[78%] max-w-[140px] max-h-[140px] opacity-80 drop-shadow-[0_2px_12px_rgba(0,0,0,0.65)]"
                        >
                          <circle cx="12" cy="12" r="9.5" />
                          <line x1="5.3" y1="5.3" x2="18.7" y2="18.7" />
                        </svg>
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={isOutOfStock}
                      aria-disabled={isOutOfStock}
                      onClick={() => {
                        if (isOutOfStock) return;
                        adjustBottle(b.id, 1);
                      }}
                      className={`relative z-10 flex-1 w-full p-2.5 text-left flex flex-col justify-between gap-2 ${
                        isOutOfStock ? 'pointer-events-none cursor-not-allowed grayscale opacity-50' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1">
                        <span className="font-display font-bold text-[11.5px] leading-snug max-w-[78%] drop-shadow-[0_1px_6px_rgba(5,3,10,0.95)] text-white">
                          {b.name}
                        </span>
                        {!isOutOfStock && qty > 0 && (
                          <span className="shrink-0 min-w-[18px] h-[18px] px-1 rounded-full bg-purple-400 text-midnight font-extrabold text-[9.5px] flex items-center justify-center tabular-nums">
                            {qty}
                          </span>
                        )}
                      </div>
                      <span className="font-display font-extrabold text-xs text-white tabular-nums drop-shadow-[0_1px_6px_rgba(5,3,10,0.95)]">
                        {formatPHP(b.price)}
                      </span>
                    </button>

                    {qty > 0 && (
                      <div className="relative z-20 flex items-center justify-between gap-1 px-2 py-1 bg-[#05030A]/95 border-t border-purple-500/25">
                        <button
                          type="button"
                          aria-label={`Remove ${b.name}`}
                          onClick={() => adjustBottle(b.id, -1)}
                          className="w-6 h-5 rounded-md bg-[#120B24] border border-purple-500/35 text-white text-xs font-bold flex items-center justify-center"
                        >
                          -
                        </button>
                        <span className="text-[10px] font-extrabold text-purple-100 tabular-nums">
                          {qty}×
                        </span>
                        <button
                          type="button"
                          aria-label={`Add ${b.name}`}
                          onClick={() => adjustBottle(b.id, 1)}
                          className="w-6 h-5 rounded-md bg-purple-600/45 border border-purple-400/50 text-white text-xs font-bold flex items-center justify-center"
                        >
                          +
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </details>

          {/* ================================================================= */}
          {/* PAYMENT SECTION: MANUAL GOTYME INSTAPAY QR / PAY AT DOOR (DEFAULT)*/}
          {/* ================================================================= */}
          {isManualQrMode ? (
            <div className="rounded-2xl bg-plum/90 border border-purple-500/25 p-3.5 space-y-3">
              {/* Two Streamlined Checkout Paths */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-midnight/90 border border-purple-500/20">
                <button
                  type="button"
                  onClick={() => {
                    setManualMethod('instapay_qr');
                    setRefError('');
                  }}
                  className={`py-2 px-2 rounded-lg text-[11px] font-display font-extrabold transition-all flex items-center justify-center gap-1.5 ${
                    manualMethod === 'instapay_qr'
                      ? 'bg-[#14C8C8] text-black shadow'
                      : 'text-purple-200/80 hover:text-white'
                  }`}
                >
                  <span className="bg-white px-1.5 py-0.5 rounded flex items-center justify-center h-4">
                    <img
                      src="/logos/instapay-logo.png"
                      alt="InstaPay"
                      className="h-3.5 w-auto object-contain"
                    />
                  </span>
                  <span>GoTyme QR</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setManualMethod('pay_at_door');
                    setRefError('');
                  }}
                  className={`py-2 px-2 rounded-lg text-[11px] font-display font-extrabold transition-all ${
                    manualMethod === 'pay_at_door'
                      ? 'bg-[#112432] border border-[#75EEA5]/35 text-white shadow'
                      : 'text-purple-200/80 hover:text-white'
                  }`}
                >
                  Pay at Door
                </button>
              </div>

              {manualMethod === 'instapay_qr' ? (
                <div className="space-y-3">
                  {/* Official GoTyme Bank InstaPay QR Card (Untouched High-Contrast Quiet Zones) */}
                  <div className="rounded-2xl bg-[#090514] border border-cyan-400/35 p-3 flex flex-col items-center text-center space-y-2.5">
                    <div className="w-full flex items-center justify-between gap-2 text-left">
                      <div>
                        <span className="text-[9.5px] uppercase tracking-[0.18em] font-extrabold text-cyan-300 block">
                          Official Deposit QR
                        </span>
                        <p className="text-[11px] font-bold text-white leading-snug mt-0.5">
                          {INTERPOL_INSTAPAY_RECEIVER.displayLine}
                        </p>
                      </div>
                      <span className="shrink-0 font-display font-extrabold text-base text-cyan-200 tabular-nums">
                        {formatPHP(deposit)}
                      </span>
                    </div>

                    <div className="w-full max-w-[236px] rounded-2xl bg-white p-1.5 shadow-[0_12px_34px_rgba(0,0,0,0.65)]">
                      <img
                        src={INTERPOL_INSTAPAY_RECEIVER.qrImagePath}
                        alt="Interpol Cebu GoTyme Bank InstaPay QR — Angela Lindsay Tan"
                        className="w-full h-auto block rounded-xl"
                      />
                    </div>

                    <a
                      href={INTERPOL_INSTAPAY_RECEIVER.qrImagePath}
                      download={INTERPOL_INSTAPAY_RECEIVER.qrDownloadFilename}
                      className="w-full py-2 px-3 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-cyan-100 font-display font-bold text-xs inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <svg
                        className="w-3.5 h-3.5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5 5-5M12 15V3"
                        />
                      </svg>
                      <span>Save QR to Photos</span>
                    </a>
                    <p className="text-[10px] text-purple-200/70 leading-snug">
                      Save &amp; upload into GCash, Maya, or your banking app, then enter the
                      receipt reference number below.
                    </p>
                  </div>

                  {/* Required InstaPay / GCash Reference Number Input */}
                  <div>
                    <label
                      htmlFor={refInputId}
                      className="block text-[11px] font-semibold text-purple-100 mb-1"
                    >
                      InstaPay / GCash Reference Number <span className="text-amber-300">*</span>
                    </label>
                    <input
                      id={refInputId}
                      type="text"
                      inputMode="text"
                      autoCapitalize="characters"
                      value={instapayRef}
                      onChange={(e) => {
                        setInstapayRef(e.target.value.slice(0, 16));
                        if (refError) setRefError('');
                      }}
                      placeholder="Last 6–12 digits (e.g. 84920144)"
                      className="nix-input w-full px-3.5 py-2.5 rounded-xl bg-midnight border border-purple-500/35 focus:border-cyan-400 text-sm font-mono font-bold tracking-wider text-white placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:text-purple-300/45 focus:outline-none"
                    />
                    {refError && (
                      <p role="alert" className="mt-1 text-[11px] text-rose-300 font-medium">
                        {refError}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl bg-midnight/85 border border-purple-500/25 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-display font-extrabold text-white">
                      Pay at Door on Arrival
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-purple-500/20 border border-purple-400/40 text-[9.5px] font-extrabold text-purple-200">
                      ₱0 DUE NOW
                    </span>
                  </div>
                  <p className="text-[11px] text-purple-200/75 leading-relaxed">
                    Lock <strong className="text-white">{table.name}</strong> now and settle your{' '}
                    <strong className="text-white tabular-nums">{formatPHP(table.minSpend)}</strong>{' '}
                    consumable minimum at the VIP door via:
                  </p>
                  <div className="flex items-center flex-wrap gap-1.5 pt-0.5">
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#14C8C8] text-black text-[10px] font-extrabold">
                      <span className="bg-white px-1.5 py-0.5 rounded flex items-center justify-center h-4">
                        <img
                          src="/logos/instapay-logo.png"
                          alt="InstaPay"
                          className="h-3 w-auto object-contain"
                        />
                      </span>
                      GoTyme QR
                    </span>
                    <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#16A36E] text-white text-[10px] font-extrabold">
                      Cash
                    </span>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#112432] border border-[#75EEA5]/35 text-[#75EEA5] text-[10px] font-extrabold">
                      <img
                        src="/logos/maya-logo.png"
                        alt="Maya"
                        className="h-3 w-auto object-contain"
                      />
                      Card POS
                    </span>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* PayMongo Gateway Checkout Block (When NEXT_PUBLIC_PAYMENT_MODE="paymongo") */
            <div className="rounded-2xl bg-plum border border-purple-500/25 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor={feeSwitchId} className="cursor-pointer">
                  <span className="text-xs font-semibold text-white block">
                    2.5% Guest Convenience Fee
                  </span>
                  <span className="block text-[10px] text-purple-300/70">
                    Club retains 100% of table deposit
                  </span>
                </label>

                <input
                  id={feeSwitchId}
                  name="includeConvenienceFee"
                  type="checkbox"
                  role={supportsNativeSwitch ? undefined : 'switch'}
                  checked={includeConvenienceFee}
                  onChange={(e) => setIncludeConvenienceFee(e.target.checked)}
                  className={`nix-switch shrink-0 ${
                    supportsNativeSwitch ? 'nix-switch-native' : 'nix-switch-fallback'
                  }`}
                  {...({ switch: '' } as Record<string, string>)}
                />
              </div>

              <div className="pt-2 border-t border-purple-500/15 space-y-1 text-xs tabular-nums">
                <div className="flex justify-between text-purple-200/75">
                  <span>Table Lock Deposit</span>
                  <span>{formatPHP(deposit, 2)}</span>
                </div>
                {includeConvenienceFee && (
                  <div className="flex justify-between text-purple-200/75">
                    <span>Booking &amp; GCash Fee (2.5%)</span>
                    <span>{formatPHP(convenienceFee, 2)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-bold text-white pt-1 border-t border-purple-500/15">
                  <span>Due Now via GCash</span>
                  <span className="text-purple-300">{formatPHP(totalPhp, 2)}</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Pinned Primary Checkout CTA Footer (shrink-0) */}
        <div className="shrink-0 p-4 border-t border-purple-500/20 bg-plum/95">
          {isManualQrMode ? (
            manualMethod === 'instapay_qr' ? (
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-cyan-500 via-teal-400 to-emerald-400 hover:brightness-110 active:scale-[0.99] disabled:opacity-55 text-midnight font-display font-extrabold text-sm flex items-center justify-center gap-2 shadow-[0_8px_28px_rgba(6,182,212,0.35)] transition-all"
              >
                <span>
                  {submitting
                    ? 'Generating VIP Pass...'
                    : `Confirm InstaPay Ref • ${formatPHP(deposit)}`}
                </span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-600 hover:brightness-110 active:scale-[0.99] disabled:opacity-55 text-white font-display font-extrabold text-sm flex items-center justify-center gap-2 shadow-[0_8px_28px_rgba(139,92,246,0.42)] transition-all"
              >
                <span>
                  {submitting ? 'Locking VIP Booth...' : 'Lock Booth • Pay at Door'}
                </span>
              </button>
            )
          ) : (
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 rounded-2xl bg-[#007DFE] hover:bg-[#006CE0] active:scale-[0.99] disabled:opacity-60 text-white font-display font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-[#007DFE]/30 transition-all"
            >
              <span className="w-5 h-5 rounded-full bg-white text-[#007DFE] font-extrabold text-xs flex items-center justify-center">
                G
              </span>
              <span>
                {submitting ? 'Connecting to PayMongo...' : `Pay ${formatPHP(totalPhp)} with GCash`}
              </span>
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
