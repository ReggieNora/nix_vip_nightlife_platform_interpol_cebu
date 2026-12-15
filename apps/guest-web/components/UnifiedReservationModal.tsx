'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { QRCodeCanvas, QRCodeSVG } from 'qrcode.react';
import {
  INTERPOL_INSTAPAY_RECEIVER,
  slugifyMenuKey,
  useLiveMenuCatalog,
  usePushNotifications,
} from '@nix/database';
import { getPaymentMode } from '@/lib/env';
import { BOTTLE_CATALOG, formatPHP } from '@/lib/mock-data';
import { calculateCheckoutAmounts } from '@/lib/paymongo';
import type {
  ConfirmedBooking,
  EventNight,
  FloorplanTable,
  PreorderedBottle,
  ToastItem,
} from '@/lib/types';
import type { CheckoutFormPayload, GuestCheckoutPaymentChoice } from './CheckoutOverlay';

export type ReservationModalView = 'floorplan' | 'details' | 'payment' | 'pass';

interface UnifiedReservationModalProps {
  open: boolean;
  initialView?: ReservationModalView;
  eventNight: EventNight;
  tables: FloorplanTable[];
  activeBooking: ConfirmedBooking | null;
  heldUntil: string | null;
  lockingTable: boolean;
  submittingCheckout: boolean;
  onClose: () => void;
  onLockTableForDetails: (table: FloorplanTable) => Promise<boolean>;
  onReleaseActiveHold: () => Promise<void>;
  onSubmitReservation: (
    table: FloorplanTable,
    payload: CheckoutFormPayload & { arrivalWindow: string }
  ) => Promise<ConfirmedBooking | null>;
  onSimulateDoorCheckIn: (passCode: string) => void;
  onToast: (message: string, type?: ToastItem['type']) => void;
}

interface UpstairsSpatialTile {
  code: string;
  shortLabel: string;
  left: string;
  top: string;
  width: string;
  height: string;
  isOwners?: boolean;
}

// All 16 Upstairs VIP Tables (Owner's Table, VVIP 1–2, VIP 1–8, Couch 1–5)
const UPSTAIRS_SPATIAL_TILES: readonly UpstairsSpatialTile[] = [
  { code: "OWNER'S TABLE", shortLabel: "OWNER'S TABLE", left: '3%', top: '5%', width: '27%', height: '15%', isOwners: true },
  { code: 'VVIP 1', shortLabel: 'VVIP 1', left: '56%', top: '5%', width: '19%', height: '15%' },
  { code: 'VVIP 2', shortLabel: 'VVIP 2', left: '77%', top: '5%', width: '19%', height: '15%' },
  // Left Wing VIP 6–8
  { code: 'VIP 6', shortLabel: 'VIP 6', left: '3%', top: '24%', width: '18%', height: '13%' },
  { code: 'VIP 7', shortLabel: 'VIP 7', left: '3%', top: '40%', width: '18%', height: '13%' },
  { code: 'VIP 8', shortLabel: 'VIP 8', left: '3%', top: '56%', width: '18%', height: '13%' },
  // Right Wing VIP 1–5
  { code: 'VIP 1', shortLabel: 'VIP 1', left: '79%', top: '22%', width: '18%', height: '12%' },
  { code: 'VIP 2', shortLabel: 'VIP 2', left: '79%', top: '36%', width: '18%', height: '12%' },
  { code: 'VIP 3', shortLabel: 'VIP 3', left: '79%', top: '50%', width: '18%', height: '12%' },
  { code: 'VIP 4', shortLabel: 'VIP 4', left: '79%', top: '64%', width: '18%', height: '12%' },
  { code: 'VIP 5', shortLabel: 'VIP 5', left: '79%', top: '78%', width: '18%', height: '12%' },
  // Center Mezzanine Couches 1–5
  { code: 'COUCH 1', shortLabel: 'COUCH 1', left: '24%', top: '28%', width: '16%', height: '13%' },
  { code: 'COUCH 2', shortLabel: 'COUCH 2', left: '42%', top: '28%', width: '16%', height: '13%' },
  { code: 'COUCH 3', shortLabel: 'COUCH 3', left: '60%', top: '28%', width: '16%', height: '13%' },
  { code: 'COUCH 4', shortLabel: 'COUCH 4', left: '29%', top: '60%', width: '18%', height: '13%' },
  { code: 'COUCH 5', shortLabel: 'COUCH 5', left: '51%', top: '60%', width: '18%', height: '13%' },
] as const;

const ARRIVAL_WINDOWS = [
  '10:30 PM – 11:30 PM',
  '11:30 PM – 12:30 AM',
  '12:30 AM – 1:30 AM',
] as const;

type DevicePlatform = 'ios' | 'android' | 'desktop';

function detectDevicePlatform(): DevicePlatform {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  if (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

export function UnifiedReservationModal({
  open,
  initialView = 'floorplan',
  eventNight,
  tables,
  activeBooking,
  heldUntil,
  lockingTable,
  submittingCheckout,
  onClose,
  onLockTableForDetails,
  onReleaseActiveHold,
  onSubmitReservation,
  onSimulateDoorCheckIn,
  onToast,
}: UnifiedReservationModalProps) {
  const nameInputId = useId();
  const phoneInputId = useId();
  const refInputId = useId();

  const paymentMode = getPaymentMode();
  const isManualQrMode = paymentMode === 'manual_qr';
  const guestPush = usePushNotifications({ appType: 'guest' });

  const [view, setView] = useState<ReservationModalView>(initialView);
  const [floorLevel, setFloorLevel] = useState<'upstairs' | 'downstairs'>('upstairs');
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);

  // Guest Details state (View B)
  const [guestName, setGuestName] = useState('Miguel Santos');
  const [guestPhone, setGuestPhone] = useState('+63 917 842 9104');
  const [guestCount, setGuestCount] = useState(6);
  const [arrivalWindow, setArrivalWindow] = useState<string>(ARRIVAL_WINDOWS[0]);
  const [detailsError, setDetailsError] = useState('');

  // Payment & Pre-order state (View C)
  const [paymentChoice, setPaymentChoice] = useState<GuestCheckoutPaymentChoice>('instapay_qr');
  const [instapayRef, setInstapayRef] = useState('');
  const [includeConvenienceFee] = useState(true);
  const [bottleQty, setBottleQty] = useState<Record<string, number>>({});
  const [paymentError, setPaymentError] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(600);

  // Digital Pass & Wallet state (View D)
  const [issuedBooking, setIssuedBooking] = useState<ConfirmedBooking | null>(null);
  const [walletBusy, setWalletBusy] = useState<'apple' | 'google' | 'image' | null>(null);
  const [devicePlatform, setDevicePlatform] = useState<DevicePlatform>('desktop');
  const hiddenQrCanvasWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDevicePlatform(detectDevicePlatform());
  }, []);

  // Sync view when modal opens
  useEffect(() => {
    if (!open) return;
    setView(initialView);
    setDetailsError('');
    setPaymentError('');
    if (initialView === 'pass' && activeBooking) {
      setIssuedBooking(activeBooking);
    }
  }, [open, initialView, activeBooking]);

  // Update View D automatically if GCash sandbox webhook completes externally while modal is open
  useEffect(() => {
    if (open && view === 'payment' && activeBooking && activeBooking.eventNightSlug === eventNight.id) {
      if (selectedTableId && activeBooking.tableId === selectedTableId) {
        setIssuedBooking(activeBooking);
        setView('pass');
      }
    }
  }, [open, view, activeBooking, eventNight.id, selectedTableId]);

  // 10-minute table hold countdown in Views B & C
  useEffect(() => {
    if (!open || (view !== 'details' && view !== 'payment')) return;
    const computeRemaining = () => {
      if (!heldUntil) return 599;
      const diff = Math.floor((new Date(heldUntil).getTime() - Date.now()) / 1000);
      return Math.max(0, diff);
    };
    setSecondsLeft(computeRemaining());
    const id = window.setInterval(() => {
      const rem = computeRemaining();
      setSecondsLeft(rem);
      if (rem <= 0) {
        window.clearInterval(id);
        void onReleaseActiveHold();
        setView('floorplan');
        onToast('10-minute table hold expired. Please re-select your booth.', 'warn');
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [open, view, heldUntil, onReleaseActiveHold, onToast]);

  // Escape key handler
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        void handleDismissModal();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, view]);

  const tableByCode = useMemo(() => {
    const map = new Map<string, FloorplanTable>();
    for (const t of tables) {
      map.set(t.id.toUpperCase(), t);
    }
    return map;
  }, [tables]);

  const downstairsTables = useMemo(
    () =>
      tables.filter(
        (t) => t.floorLevel === 'downstairs' || t.id.toUpperCase().startsWith('CT ')
      ),
    [tables]
  );

  const selectedTable = useMemo(
    () => (selectedTableId ? tableByCode.get(selectedTableId.toUpperCase()) ?? null : null),
    [selectedTableId, tableByCode]
  );

  // Live 86'd menu enforcement for pre-order bottles
  const { items: liveMenuItems } = useLiveMenuCatalog();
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
    liveOutOfStockKeys.has(bottle.id) || liveOutOfStockKeys.has(slugifyMenuKey(bottle.name));

  if (!open) return null;

  const passBooking = issuedBooking || activeBooking;
  const isSelectedOwners = Boolean(
    selectedTable &&
      (selectedTable.id.toUpperCase() === "OWNER'S TABLE" ||
        selectedTable.name.toUpperCase().includes('OWNER'))
  );

  const handleDismissModal = async () => {
    if (view === 'details' || view === 'payment') {
      await onReleaseActiveHold();
    }
    onClose();
  };

  const handlePickTableOnMap = (table: FloorplanTable | undefined, codeFallback: string) => {
    if (!table) return;
    const isHeldBySelf = table.status === 'held' && table.guest === 'In Checkout (You)';
    if (table.status === 'booked' || table.status === 'seated') {
      onToast(`${table.name} is already reserved for ${eventNight.label}.`, 'warn');
      return;
    }
    if (table.status === 'held' && !isHeldBySelf) {
      onToast(`${table.name} is currently held in another guest's checkout.`, 'warn');
      return;
    }
    setSelectedTableId(table.id || codeFallback);
    setGuestCount((prev) => Math.min(Math.max(2, prev), table.capacity));
  };

  const handleContinueFromFloorplan = async () => {
    if (!selectedTable || lockingTable) return;
    // Synchronous user-gesture Web Push prompt for iOS Home Screen PWA compatibility
    void guestPush.requestAndSubscribePush({
      appType: 'guest',
      tableId: selectedTable.id,
    });

    const locked = await onLockTableForDetails(selectedTable);
    if (locked) {
      setBottleQty({});
      setInstapayRef('');
      setPaymentError('');
      setDetailsError('');
      setView('details');
    }
  };

  const handleContinueFromDetails = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTable) return;
    if (!guestName.trim()) {
      setDetailsError('Please enter the primary guest name for the VIP door list.');
      document.getElementById(nameInputId)?.focus();
      return;
    }
    if (guestPhone.replace(/\D/g, '').length < 7) {
      setDetailsError('Please enter a valid mobile number for reservation updates.');
      document.getElementById(phoneInputId)?.focus();
      return;
    }
    setDetailsError('');
    setPaymentChoice(isManualQrMode ? 'instapay_qr' : 'gcash');
    setView('payment');
  };

  const adjustBottleQty = (id: string, delta: number) => {
    const target = BOTTLE_CATALOG.find((b) => b.id === id);
    if (delta > 0 && target && isBottle86(target)) return;
    setBottleQty((prev) => ({
      ...prev,
      [id]: Math.max(0, (prev[id] ?? 0) + delta),
    }));
  };

  const handleConfirmPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTable || submittingCheckout) return;

    const cleanedRef = instapayRef.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (paymentChoice === 'instapay_qr' && (cleanedRef.length < 6 || cleanedRef.length > 16)) {
      setPaymentError('Enter the last 6–12 characters of your InstaPay / GCash reference number.');
      document.getElementById(refInputId)?.focus();
      return;
    }

    const blockedBottles = BOTTLE_CATALOG.filter(
      (b) => (bottleQty[b.id] ?? 0) > 0 && isBottle86(b)
    );
    if (blockedBottles.length > 0) {
      setPaymentError(
        `Remove unavailable items before confirming: ${blockedBottles.map((b) => b.name).join(', ')}`
      );
      return;
    }

    setPaymentError('');
    const preorderedBottles: PreorderedBottle[] = BOTTLE_CATALOG.filter(
      (b) => (bottleQty[b.id] ?? 0) > 0
    ).map((b) => ({
      ...b,
      qty: bottleQty[b.id] ?? 0,
    }));

    const paymongoAmounts = calculateCheckoutAmounts(selectedTable.deposit, includeConvenienceFee);
    const deposit = selectedTable.deposit;
    const convenienceFee = paymentChoice === 'gcash' ? paymongoAmounts.convenienceFee : 0;
    const totalPhp =
      paymentChoice === 'pay_at_door'
        ? 0
        : paymentChoice === 'gcash'
          ? paymongoAmounts.totalPhp
          : deposit;

    const confirmed = await onSubmitReservation(selectedTable, {
      guestName: guestName.trim(),
      guestPhone: guestPhone.trim(),
      guestCount,
      arrivalWindow,
      includeConvenienceFee: paymentChoice === 'gcash' ? includeConvenienceFee : false,
      preorderedBottles,
      deposit,
      convenienceFee,
      totalPhp,
      paymentChoice,
      paymentReference: paymentChoice === 'instapay_qr' ? cleanedRef : null,
    });

    if (confirmed) {
      setIssuedBooking(confirmed);
      setView('pass');
    }
  };

  const exportPassImagePng = async (bookingToExport: ConfirmedBooking) => {
    setWalletBusy('image');
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 760;
      canvas.height = 1120;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Obsidian-violet luxury pass background
      const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
      grad.addColorStop(0, '#140B29');
      grad.addColorStop(0.5, '#0B0618');
      grad.addColorStop(1, '#06030D');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const isPassOwners = bookingToExport.tableId.toUpperCase() === "OWNER'S TABLE";
      ctx.strokeStyle = isPassOwners ? 'rgba(229, 184, 105, 0.75)' : 'rgba(168, 85, 247, 0.55)';
      ctx.lineWidth = 4;
      ctx.strokeRect(24, 24, canvas.width - 48, canvas.height - 48);

      // Header text
      ctx.fillStyle = isPassOwners ? '#E5B869' : '#C084FC';
      ctx.font = 'bold 22px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('INTERPOL CEBU • VIP ENTRY PASS', canvas.width / 2, 92);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 46px system-ui, -apple-system, sans-serif';
      ctx.fillText(bookingToExport.tableName.toUpperCase(), canvas.width / 2, 156);

      ctx.fillStyle = '#D8B4FE';
      ctx.font = '600 24px system-ui, -apple-system, sans-serif';
      ctx.fillText(
        `${bookingToExport.dateLabel}  •  ${bookingToExport.arrivalWindow || 'Doors 10:30 PM'}`,
        canvas.width / 2,
        198
      );

      // White high-contrast QR container
      const qrBoxSize = 420;
      const qrBoxX = (canvas.width - qrBoxSize) / 2;
      const qrBoxY = 248;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize);

      const sourceQrCanvas = hiddenQrCanvasWrapRef.current?.querySelector('canvas');
      if (sourceQrCanvas) {
        ctx.drawImage(sourceQrCanvas, qrBoxX + 28, qrBoxY + 28, qrBoxSize - 56, qrBoxSize - 56);
      }

      // Pass code & guest metadata
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 34px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText(bookingToExport.passCode, canvas.width / 2, 730);

      ctx.textAlign = 'left';
      const metaLeft = 84;
      const metaRight = canvas.width - 84;

      const drawRow = (label: string, value: string, y: number) => {
        ctx.fillStyle = 'rgba(216, 180, 254, 0.72)';
        ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(label.toUpperCase(), metaLeft, y);

        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 23px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(value, metaRight, y);
      };

      drawRow('Primary Guest', bookingToExport.guestName, 815);
      drawRow('Party Size', `${bookingToExport.guestCount} Guests`, 865);
      drawRow('Consumable Min.', formatPHP(bookingToExport.minSpend), 915);
      drawRow(
        'Deposit Credited',
        bookingToExport.deposit > 0 ? formatPHP(bookingToExport.deposit) : 'Pay at Door',
        965
      );

      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(216, 180, 254, 0.55)';
      ctx.font = '500 18px system-ui, -apple-system, sans-serif';
      ctx.fillText('Present this QR pass at the Interpol VIP Host Desk', canvas.width / 2, 1046);

      const dataUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `${bookingToExport.passCode}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      onToast('VIP QR Pass saved to your device photos/downloads.', 'success');
    } catch {
      onToast('Unable to export pass image on this browser.', 'warn');
    } finally {
      setWalletBusy(null);
    }
  };

  const handleAddToAppleWallet = async () => {
    if (!passBooking || walletBusy) return;
    setWalletBusy('apple');
    try {
      const res = await fetch('/api/wallet/apple', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          passCode: passBooking.passCode,
          tableName: passBooking.tableName,
          tableCode: passBooking.tableId,
          guestName: passBooking.guestName,
          guestCount: passBooking.guestCount,
          dateLabel: passBooking.dateLabel,
          arrivalWindow: passBooking.arrivalWindow || ARRIVAL_WINDOWS[0],
          minSpendPhp: passBooking.minSpend,
          depositPhp: passBooking.deposit,
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/vnd.apple.pkpass')) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${passBooking.passCode}.pkpass`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        onToast('Opening Apple Wallet pass…', 'success');
        return;
      }

      const data = (await res.json().catch(() => ({}))) as { message?: string };
      onToast(
        data.message || 'Apple Wallet cert pending — saving high-res Pass Image instead.',
        'info'
      );
      await exportPassImagePng(passBooking);
    } catch {
      onToast('Network error contacting Apple Wallet service — saving Pass Image.', 'warn');
      await exportPassImagePng(passBooking);
    } finally {
      setWalletBusy(null);
    }
  };

  const handleSaveToGoogleWallet = async () => {
    if (!passBooking || walletBusy) return;
    setWalletBusy('google');
    try {
      const res = await fetch('/api/wallet/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          passCode: passBooking.passCode,
          tableName: passBooking.tableName,
          tableCode: passBooking.tableId,
          guestName: passBooking.guestName,
          guestCount: passBooking.guestCount,
          dateLabel: passBooking.dateLabel,
          arrivalWindow: passBooking.arrivalWindow || ARRIVAL_WINDOWS[0],
          minSpendPhp: passBooking.minSpend,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        configured?: boolean;
        saveUrl?: string;
        message?: string;
      };

      if (res.ok && data.ok && data.saveUrl) {
        window.open(data.saveUrl, '_blank', 'noopener,noreferrer');
        onToast('Opening Google Wallet save prompt…', 'success');
        return;
      }

      onToast(
        data.message || 'Google Wallet issuer pending — saving high-res Pass Image instead.',
        'info'
      );
      await exportPassImagePng(passBooking);
    } catch {
      onToast('Network error contacting Google Wallet service — saving Pass Image.', 'warn');
      await exportPassImagePng(passBooking);
    } finally {
      setWalletBusy(null);
    }
  };

  const minutesText = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secondsText = String(secondsLeft % 60).padStart(2, '0');

  const steps: Array<{ id: ReservationModalView; code: string; label: string }> = [
    { id: 'floorplan', code: '01', label: 'Floor' },
    { id: 'details', code: '02', label: 'Details' },
    { id: 'payment', code: '03', label: 'Payment' },
    { id: 'pass', code: '04', label: 'Pass' },
  ];
  const currentStepIdx = steps.findIndex((s) => s.id === view);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Interpol VIP Reservation — ${eventNight.promoTitle}`}
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-[#05030B]/75 backdrop-blur-2xl"
    >
      <div className="relative w-full max-w-[420px] h-[min(92dvh,760px)] rounded-xl bg-gradient-to-b from-[#140B28]/95 via-[#0B0617]/98 to-[#07040F]/98 border border-purple-400/30 shadow-[0_24px_80px_rgba(0,0,0,0.92),0_0_40px_rgba(139,92,246,0.18)] flex flex-col overflow-hidden">
        {/* MODAL TOP BAR: ARCHITECTURAL NAVIGATION & STEP TRACKER (ZERO PILLS) */}
        <div className="shrink-0 px-3.5 pt-3 pb-2.5 border-b border-purple-500/20 bg-[#120A24]/90 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {(view === 'details' || view === 'payment') && (
                <button
                  type="button"
                  onClick={() => {
                    if (view === 'payment') {
                      setView('details');
                    } else {
                      void onReleaseActiveHold();
                      setView('floorplan');
                    }
                  }}
                  aria-label="Previous step"
                  className="shrink-0 w-7 h-7 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-purple-400/30 flex items-center justify-center text-purple-100 transition-colors cursor-pointer"
                >
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
              )}
              <div className="min-w-0">
                <p className="text-[9.5px] font-extrabold uppercase tracking-[0.2em] text-amber-300/90 truncate">
                  {eventNight.label} • {eventNight.doorsOpen}
                </p>
                <h2 className="font-display font-extrabold text-sm text-white uppercase tracking-wide truncate">
                  {eventNight.promoTitle}
                </h2>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {(view === 'details' || view === 'payment') && (
                <div className="px-2 py-1 rounded-md bg-amber-500/15 border border-amber-400/35 text-[10px] font-extrabold text-amber-200 tabular-nums">
                  HOLD {minutesText}:{secondsText}
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleDismissModal()}
                aria-label="Close reservation modal"
                className="w-7 h-7 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] border border-purple-400/25 flex items-center justify-center text-purple-200 hover:text-white transition-colors cursor-pointer"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>

          {/* 4-STEP ARCHITECTURAL PROGRESS BAR */}
          <div className="grid grid-cols-4 gap-1.5">
            {steps.map((step, idx) => {
              const isCurrent = step.id === view;
              const isDone = idx < currentStepIdx;
              return (
                <div
                  key={step.id}
                  className={`px-2 py-1 rounded-md border text-[9.5px] font-extrabold uppercase tracking-wider flex items-center justify-center gap-1 transition-colors ${
                    isCurrent
                      ? 'bg-purple-500/30 border-purple-300/65 text-white'
                      : isDone
                        ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                        : 'bg-white/[0.03] border-white/10 text-purple-300/45'
                  }`}
                >
                  <span className="opacity-75 tabular-nums">{isDone ? '✓' : step.code}</span>
                  <span>{step.label}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* ================================================================= */}
        {/* VIEW A: INTERACTIVE UPSTAIRS VIP & DOWNSTAIRS CT 1–18 FLOOR PLAN  */}
        {/* ================================================================= */}
        {view === 'floorplan' && (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {/* Floor Level Architectural Toggle + Legend */}
            <div className="shrink-0 px-3.5 pt-2.5 pb-2 flex items-center justify-between gap-2">
              <div className="inline-grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#080512] border border-purple-500/25">
                <button
                  type="button"
                  onClick={() => setFloorLevel('upstairs')}
                  className={`px-2.5 py-1 rounded-md text-[10px] font-extrabold uppercase tracking-wider transition-colors cursor-pointer ${
                    floorLevel === 'upstairs'
                      ? 'bg-purple-600 text-white shadow-sm'
                      : 'text-purple-300/70 hover:text-white'
                  }`}
                >
                  Upstairs VIP (16)
                </button>
                <button
                  type="button"
                  onClick={() => setFloorLevel('downstairs')}
                  className={`px-2.5 py-1 rounded-md text-[10px] font-extrabold uppercase tracking-wider transition-colors cursor-pointer ${
                    floorLevel === 'downstairs'
                      ? 'bg-purple-600 text-white shadow-sm'
                      : 'text-purple-300/70 hover:text-white'
                  }`}
                >
                  Downstairs CT (18)
                </button>
              </div>

              <div className="flex items-center gap-2 text-[9.5px] font-bold text-purple-200/75">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-xs bg-emerald-400" />
                  Open
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-xs bg-amber-400" />
                  Held
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-xs bg-purple-400/35" />
                  Taken
                </span>
              </div>
            </div>

            {/* Interactive Spatial Map Canvas */}
            <div className="flex-1 min-h-0 px-3.5 pb-2 overflow-y-auto thin-scroll">
              {floorLevel === 'upstairs' ? (
                <div className="relative w-full h-full min-h-[348px] rounded-xl bg-[#080511] border border-purple-500/25 overflow-hidden select-none">
                  {/* DJ Booth Top-Center Landmark */}
                  <div
                    aria-hidden="true"
                    style={{ left: '32%', top: '5%', width: '22%', height: '12%' }}
                    className="absolute rounded-lg bg-[#120A26] border border-fuchsia-400/45 shadow-[0_0_16px_rgba(217,70,239,0.22)] flex items-center justify-center"
                  >
                    <span className="text-[9.5px] font-extrabold uppercase tracking-[0.2em] text-fuchsia-200">
                      DJ BOOTH
                    </span>
                  </div>

                  {/* Center Interpol Crest Watermark */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 flex items-center justify-center"
                  >
                    <img
                      src="/interpol-logo.png"
                      alt=""
                      className="w-28 h-auto object-contain opacity-20"
                    />
                  </div>

                  {/* Architectural Landmarks: Stairs & Bar */}
                  <div
                    aria-hidden="true"
                    style={{ left: '3%', bottom: '4%', width: '20%', height: '10%' }}
                    className="absolute rounded-md bg-white/[0.03] border border-white/10 flex items-center justify-center text-[8.5px] font-bold uppercase tracking-widest text-purple-200/45"
                  >
                    Stairs
                  </div>
                  <div
                    aria-hidden="true"
                    style={{ left: '53%', bottom: '4%', width: '23%', height: '10%' }}
                    className="absolute rounded-md bg-amber-500/[0.06] border border-amber-400/25 flex items-center justify-center text-[8.5px] font-bold uppercase tracking-widest text-amber-200/65"
                  >
                    VIP Bar
                  </div>

                  {/* 16 Clickable Upstairs VIP Booths */}
                  {UPSTAIRS_SPATIAL_TILES.map((tile) => {
                    const table = tableByCode.get(tile.code.toUpperCase());
                    const status = table?.status ?? 'available';
                    const isAvailable =
                      status === 'available' ||
                      (status === 'held' && table?.guest === 'In Checkout (You)');
                    const isSelected =
                      selectedTable?.id.toUpperCase() === tile.code.toUpperCase();
                    const isOwners = Boolean(tile.isOwners);
                    const minK = table ? `${(table.minSpend / 1000).toFixed(table.minSpend % 1000 === 0 ? 0 : 1)}k` : '6.5k';

                    return (
                      <button
                        key={tile.code}
                        type="button"
                        onClick={() => handlePickTableOnMap(table, tile.code)}
                        style={{
                          left: tile.left,
                          top: tile.top,
                          width: tile.width,
                          height: tile.height,
                        }}
                        className={`absolute rounded-lg border px-1.5 py-1 flex flex-col justify-between text-left transition-all cursor-pointer ${
                          isSelected
                            ? isOwners
                              ? 'bg-[#261C0B] border-2 border-[#E5B869] shadow-[0_0_20px_rgba(229,184,105,0.5)] z-20 scale-[1.03]'
                              : 'bg-purple-600/45 border-2 border-white shadow-[0_0_18px_rgba(168,85,247,0.65)] z-20 scale-[1.03]'
                            : !isAvailable
                              ? 'bg-[#0F0A1C]/75 border-white/10 opacity-45'
                              : isOwners
                                ? 'bg-[#161108] hover:bg-[#20180B] border-[#E5B869]/75 shadow-[0_0_16px_rgba(229,184,105,0.22)]'
                                : 'bg-[#150D2A]/95 hover:bg-[#211340] border-purple-400/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 w-full">
                          <span
                            className={`text-[9px] font-extrabold tracking-tight leading-none whitespace-nowrap truncate ${
                              isOwners ? 'text-[#F7DC9E]' : 'text-white'
                            }`}
                          >
                            {tile.shortLabel}
                          </span>
                          <span
                            className={`w-1.5 h-1.5 rounded-xs shrink-0 ${
                              status === 'available'
                                ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]'
                                : status === 'held'
                                  ? 'bg-amber-400'
                                  : 'bg-purple-300/35'
                            }`}
                          />
                        </div>
                        <div className="flex items-center justify-between gap-1 w-full">
                          <span
                            className={`text-[8px] font-bold tabular-nums leading-none ${
                              !isAvailable
                                ? 'text-purple-300/50'
                                : isOwners
                                  ? 'text-[#E5B869]'
                                  : 'text-purple-200/85'
                            }`}
                          >
                            {isAvailable ? `₱${minK}` : status === 'held' ? 'HELD' : 'BOOKED'}
                          </span>
                          {table && (
                            <span className="text-[7.5px] font-semibold text-purple-300/60 tabular-nums leading-none">
                              {table.capacity}p
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                /* DOWNSTAIRS COCKTAIL TABLES CT 1–18 */
                <div className="rounded-xl bg-[#080511] border border-purple-500/25 p-3 space-y-2.5">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-purple-200/80">
                      Main Floor Cocktail High-Tops (CT 1–18)
                    </span>
                    <span className="text-[10px] font-bold text-purple-300/70">
                      ₱3,000 Min • 4 Pax
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {downstairsTables.map((table) => {
                      const isAvailable =
                        table.status === 'available' ||
                        (table.status === 'held' && table.guest === 'In Checkout (You)');
                      const isSelected = selectedTable?.id === table.id;
                      return (
                        <button
                          key={table.id}
                          type="button"
                          onClick={() => handlePickTableOnMap(table, table.id)}
                          className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-purple-600/45 border-2 border-white shadow-[0_0_16px_rgba(168,85,247,0.55)]'
                              : !isAvailable
                                ? 'bg-[#0F0A1C]/70 border-white/10 opacity-45'
                                : 'bg-[#150D2A] hover:bg-[#20143D] border-purple-400/35'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-display font-extrabold text-xs text-white whitespace-nowrap">
                              {table.id}
                            </span>
                            <span
                              className={`w-1.5 h-1.5 rounded-xs ${
                                table.status === 'available'
                                  ? 'bg-emerald-400'
                                  : table.status === 'held'
                                    ? 'bg-amber-400'
                                    : 'bg-purple-300/35'
                              }`}
                            />
                          </div>
                          <p className="text-[9.5px] font-semibold text-purple-200/75 mt-1 tabular-nums">
                            {isAvailable
                              ? `${formatPHP(table.minSpend)} min`
                              : table.status.toUpperCase()}
                          </p>
                          <p className="text-[8.5px] text-purple-300/55 mt-0.5">
                            Up to {table.capacity} guests
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Selected Table Summary Dock + Architectural CTA */}
            <div className="shrink-0 p-3.5 border-t border-purple-500/20 bg-[#110922]/95 space-y-2.5">
              {selectedTable ? (
                <>
                  <div
                    className={`p-2.5 rounded-lg border flex items-center justify-between gap-2 ${
                      isSelectedOwners
                        ? 'bg-[#161108] border-[#E5B869]/70'
                        : 'bg-[#190F32] border-purple-400/35'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        {isSelectedOwners && (
                          <svg className="w-3.5 h-3.5 text-[#E5B869] shrink-0" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M3 18h18v2H3v-2zm0-2l2-9 4.5 4L12 5l2.5 6L19 7l2 9H3z" />
                          </svg>
                        )}
                        <span
                          className={`font-display font-extrabold text-sm whitespace-nowrap ${
                            isSelectedOwners ? 'text-[#F7DC9E]' : 'text-white'
                          }`}
                        >
                          {selectedTable.name}
                        </span>
                        <span className="px-1.5 py-0.5 rounded-md bg-white/[0.07] border border-white/15 text-[9px] font-extrabold uppercase tracking-wider text-purple-100">
                          {selectedTable.capacity} PAX
                        </span>
                      </div>
                      <p className="text-[10.5px] text-purple-200/75 truncate mt-0.5">
                        Consumable Min: <strong className="text-white">{formatPHP(selectedTable.minSpend)}</strong> • Lock Deposit:{' '}
                        <strong className="text-white">{formatPHP(selectedTable.deposit)}</strong>
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={lockingTable}
                    onClick={() => void handleContinueFromFloorplan()}
                    className={`w-full py-3 px-4 rounded-lg font-display font-extrabold text-xs uppercase tracking-[0.14em] flex items-center justify-between transition-all cursor-pointer disabled:opacity-60 ${
                      isSelectedOwners
                        ? 'bg-gradient-to-r from-[#C8963E] via-[#E5B869] to-[#B8842E] text-[#140D04] shadow-[0_8px_24px_rgba(229,184,105,0.35)]'
                        : 'bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-600 text-white shadow-[0_8px_24px_rgba(139,92,246,0.4)]'
                    }`}
                  >
                    <span>{lockingTable ? 'Locking Table Hold…' : 'Continue to Guest Details'}</span>
                    <span>→</span>
                  </button>
                </>
              ) : (
                <div className="py-2 text-center text-xs font-medium text-purple-200/65">
                  Tap an open green booth or cocktail table on the map to view minimum spend &amp; reserve.
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* VIEW B: GUEST DETAILS FORM                                        */}
        {/* ================================================================= */}
        {view === 'details' && selectedTable && (
          <form onSubmit={handleContinueFromDetails} className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-3.5 space-y-3.5">
              {/* Selected Table Architectural Summary Banner */}
              <div
                className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                  isSelectedOwners
                    ? 'bg-[#161108] border-[#E5B869]/75'
                    : 'bg-[#180E30] border-purple-400/35'
                }`}
              >
                <div>
                  <span className="text-[9.5px] font-extrabold uppercase tracking-wider text-purple-300/80 block">
                    Selected Table • {eventNight.label}
                  </span>
                  <h3
                    className={`font-display font-extrabold text-base mt-0.5 ${
                      isSelectedOwners ? 'text-[#F7DC9E]' : 'text-white'
                    }`}
                  >
                    {selectedTable.name}
                  </h3>
                  <span className="text-[11px] text-purple-200/75">
                    Max {selectedTable.capacity} Guests • Deposit Credited to Tab
                  </span>
                </div>
                <div className="text-right shrink-0">
                  <span className="text-[9.5px] uppercase tracking-wider text-purple-300/75 block">
                    Min. Spend
                  </span>
                  <span className="font-display font-extrabold text-base text-white tabular-nums">
                    {formatPHP(selectedTable.minSpend)}
                  </span>
                </div>
              </div>

              {detailsError && (
                <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-400/45 text-xs font-semibold text-rose-200">
                  {detailsError}
                </div>
              )}

              {/* Primary Guest Name */}
              <div className="space-y-1">
                <label htmlFor={nameInputId} className="block text-[10.5px] font-extrabold uppercase tracking-wider text-purple-200/85">
                  Primary Guest Full Name
                </label>
                <input
                  id={nameInputId}
                  type="text"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="e.g. Miguel Santos"
                  className="w-full px-3 py-2.5 rounded-lg bg-[#090513] border border-purple-400/35 focus:border-purple-300 focus:outline-none text-sm font-medium text-white placeholder:text-purple-300/35"
                />
              </div>

              {/* Mobile Number */}
              <div className="space-y-1">
                <label htmlFor={phoneInputId} className="block text-[10.5px] font-extrabold uppercase tracking-wider text-purple-200/85">
                  Mobile Number (SMS / WhatsApp)
                </label>
                <input
                  id={phoneInputId}
                  type="tel"
                  value={guestPhone}
                  onChange={(e) => setGuestPhone(e.target.value)}
                  placeholder="+63 917 842 9104"
                  className="w-full px-3 py-2.5 rounded-lg bg-[#090513] border border-purple-400/35 focus:border-purple-300 focus:outline-none text-sm font-medium text-white placeholder:text-purple-300/35 tabular-nums"
                />
              </div>

              {/* Party Size Stepper (Low-Radius Architectural Controls) */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-purple-200/85">
                    Party Size
                  </span>
                  <span className="text-[10.5px] font-semibold text-purple-300/75">
                    Up to {selectedTable.capacity} guests
                  </span>
                </div>
                <div className="p-2 rounded-lg bg-[#090513] border border-purple-400/30 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setGuestCount((c) => Math.max(1, c - 1))}
                    className="w-9 h-9 rounded-md bg-white/[0.06] hover:bg-white/[0.12] border border-purple-400/30 text-base font-bold text-white flex items-center justify-center cursor-pointer"
                  >
                    −
                  </button>
                  <span className="font-display font-extrabold text-sm text-white tabular-nums">
                    {guestCount} {guestCount === 1 ? 'Guest' : 'Guests'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setGuestCount((c) => Math.min(selectedTable.capacity, c + 1))}
                    className="w-9 h-9 rounded-md bg-purple-600/35 hover:bg-purple-600/55 border border-purple-400/45 text-base font-bold text-white flex items-center justify-center cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Arrival Window Grid */}
              <div className="space-y-1.5">
                <span className="block text-[10.5px] font-extrabold uppercase tracking-wider text-purple-200/85">
                  Estimated Arrival Window
                </span>
                <div className="grid grid-cols-1 gap-1.5">
                  {ARRIVAL_WINDOWS.map((win) => {
                    const active = arrivalWindow === win;
                    return (
                      <button
                        key={win}
                        type="button"
                        onClick={() => setArrivalWindow(win)}
                        className={`px-3 py-2 rounded-lg border text-xs font-bold flex items-center justify-between transition-colors cursor-pointer ${
                          active
                            ? 'bg-purple-600/35 border-purple-300/75 text-white'
                            : 'bg-[#090513] border-purple-400/25 text-purple-200/75 hover:text-white'
                        }`}
                      >
                        <span>{win}</span>
                        <span className="text-[10px] uppercase tracking-wider">
                          {active ? 'Selected ✓' : 'Select'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="shrink-0 p-3.5 border-t border-purple-500/20 bg-[#110922]/95">
              <button
                type="submit"
                className={`w-full py-3 px-4 rounded-lg font-display font-extrabold text-xs uppercase tracking-[0.14em] flex items-center justify-between transition-all cursor-pointer ${
                  isSelectedOwners
                    ? 'bg-gradient-to-r from-[#C8963E] via-[#E5B869] to-[#B8842E] text-[#140D04] shadow-[0_8px_24px_rgba(229,184,105,0.35)]'
                    : 'bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-600 text-white shadow-[0_8px_24px_rgba(139,92,246,0.4)]'
                }`}
              >
                <span>Continue to Deposit &amp; Bottles</span>
                <span>→</span>
              </button>
            </div>
          </form>
        )}

        {/* ================================================================= */}
        {/* VIEW C: PAYMENT / DEPOSIT CHECKOUT & OPTIONAL BOTTLE PRE-ORDER    */}
        {/* ================================================================= */}
        {view === 'payment' && selectedTable && (
          <form onSubmit={handleConfirmPayment} className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-3.5 space-y-3.5">
              {/* Guest & Deposit Summary Strip */}
              <div className="p-3 rounded-xl bg-[#160D2D] border border-purple-400/30 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-display font-extrabold text-xs text-white truncate">
                    {selectedTable.name} • {guestName} ({guestCount}p)
                  </p>
                  <p className="text-[10.5px] text-purple-200/70 truncate mt-0.5">
                    Arrival {arrivalWindow} • {formatPHP(selectedTable.minSpend)} consumable
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <span className="text-[9.5px] uppercase tracking-wider text-purple-300/75 block">
                    Lock Deposit
                  </span>
                  <span className="font-display font-extrabold text-sm text-amber-300 tabular-nums">
                    {formatPHP(selectedTable.deposit)}
                  </span>
                </div>
              </div>

              {paymentError && (
                <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-400/45 text-xs font-semibold text-rose-200">
                  {paymentError}
                </div>
              )}

              {/* Architectural Payment Method Switcher */}
              <div className="space-y-1.5">
                <span className="block text-[10.5px] font-extrabold uppercase tracking-wider text-purple-200/85">
                  Deposit Method
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentChoice(isManualQrMode ? 'instapay_qr' : 'gcash')}
                    className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      paymentChoice === 'instapay_qr' || paymentChoice === 'gcash'
                        ? 'bg-[#14C8C8]/20 border-[#14C8C8] text-white'
                        : 'bg-[#090513] border-purple-400/25 text-purple-200/75'
                    }`}
                  >
                    <span className="block text-xs font-extrabold">
                      {isManualQrMode ? 'InstaPay / QRPH' : 'GCash Escrow'}
                    </span>
                    <span className="block text-[10px] text-purple-200/75 mt-0.5">
                      {formatPHP(selectedTable.deposit)} lock deposit
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentChoice('pay_at_door')}
                    className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      paymentChoice === 'pay_at_door'
                        ? 'bg-purple-600/35 border-purple-300/80 text-white'
                        : 'bg-[#090513] border-purple-400/25 text-purple-200/75'
                    }`}
                  >
                    <span className="block text-xs font-extrabold">Reservation Hold</span>
                    <span className="block text-[10px] text-purple-200/75 mt-0.5">
                      Settle at VIP Host Desk
                    </span>
                  </button>
                </div>
              </div>

              {/* GoTyme InstaPay QR Panel */}
              {paymentChoice === 'instapay_qr' && (
                <div className="p-3 rounded-xl bg-[#090513] border border-[#14C8C8]/45 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#14C8C8]">
                        {INTERPOL_INSTAPAY_RECEIVER.bankName} • InstaPay QRPH
                      </p>
                      <p className="text-xs font-bold text-white">
                        {INTERPOL_INSTAPAY_RECEIVER.accountName} ({INTERPOL_INSTAPAY_RECEIVER.maskedAccount})
                      </p>
                    </div>
                    <a
                      href={INTERPOL_INSTAPAY_RECEIVER.qrImagePath}
                      download="interpol-gotyme-instapay-qr.jpg"
                      className="shrink-0 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/20 text-[10px] font-extrabold uppercase tracking-wider text-white"
                    >
                      Save QR
                    </a>
                  </div>

                  <div className="flex justify-center">
                    <img
                      src={INTERPOL_INSTAPAY_RECEIVER.qrImagePath}
                      alt="Interpol Cebu GoTyme InstaPay QR"
                      className="w-44 h-auto rounded-lg border border-white/20 bg-white p-1"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor={refInputId} className="block text-[10px] font-extrabold uppercase tracking-wider text-purple-200/85">
                      InstaPay / GCash Reference Number (Last 6–12 digits)
                    </label>
                    <input
                      id={refInputId}
                      type="text"
                      value={instapayRef}
                      onChange={(e) => setInstapayRef(e.target.value)}
                      placeholder="e.g. 90481273"
                      className="w-full px-3 py-2 rounded-lg bg-[#120A24] border border-purple-400/35 focus:border-[#14C8C8] focus:outline-none text-xs font-mono font-bold text-white uppercase tracking-wider"
                    />
                  </div>
                </div>
              )}

              {/* Optional Pre-Order Bottles with Live 86 Enforcement */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-purple-200/85">
                    Chilled on Arrival (Optional)
                  </span>
                  <span className="text-[10px] text-purple-300/65">
                    Counts toward minimum spend
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {BOTTLE_CATALOG.map((bottle) => {
                    const qty = bottleQty[bottle.id] ?? 0;
                    const soldOut = isBottle86(bottle);
                    return (
                      <div
                        key={bottle.id}
                        aria-disabled={soldOut}
                        className={`relative overflow-hidden rounded-xl border bg-[#080412] p-2.5 flex flex-col justify-between min-h-[96px] ${
                          soldOut
                            ? 'border-white/15 pointer-events-none select-none'
                            : qty > 0
                              ? 'border-purple-300/70 bg-[#170D30]'
                              : 'border-purple-500/25'
                        }`}
                      >
                        {soldOut && (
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
                              className="w-[78%] h-[78%] max-w-[120px] max-h-[120px] opacity-80"
                            >
                              <circle cx="12" cy="12" r="9.5" />
                              <line x1="5.3" y1="5.3" x2="18.7" y2="18.7" />
                            </svg>
                          </div>
                        )}

                        <div className={soldOut ? 'grayscale opacity-50' : ''}>
                          <p className="font-display font-bold text-[11px] text-white leading-snug">
                            {bottle.name}
                          </p>
                          <p className="text-[10.5px] font-extrabold text-purple-200 tabular-nums mt-0.5">
                            {formatPHP(bottle.price)}
                          </p>
                        </div>

                        <div
                          className={`mt-2 flex items-center justify-end gap-1.5 ${
                            soldOut ? 'grayscale opacity-50' : ''
                          }`}
                        >
                          {qty > 0 && (
                            <>
                              <button
                                type="button"
                                onClick={() => adjustBottleQty(bottle.id, -1)}
                                className="w-6 h-6 rounded-md bg-white/10 border border-white/20 text-xs font-bold text-white flex items-center justify-center cursor-pointer"
                              >
                                −
                              </button>
                              <span className="text-xs font-extrabold text-white tabular-nums w-4 text-center">
                                {qty}
                              </span>
                            </>
                          )}
                          <button
                            type="button"
                            disabled={soldOut}
                            onClick={() => adjustBottleQty(bottle.id, 1)}
                            className="px-2 h-6 rounded-md bg-purple-600/40 hover:bg-purple-600/65 border border-purple-400/45 text-[10px] font-extrabold text-white cursor-pointer disabled:opacity-40"
                          >
                            {qty > 0 ? '+' : '+ Add'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="shrink-0 p-3.5 border-t border-purple-500/20 bg-[#110922]/95">
              <button
                type="submit"
                disabled={submittingCheckout}
                className={`w-full py-3 px-4 rounded-lg font-display font-extrabold text-xs uppercase tracking-[0.14em] flex items-center justify-between transition-all cursor-pointer disabled:opacity-60 ${
                  isSelectedOwners
                    ? 'bg-gradient-to-r from-[#C8963E] via-[#E5B869] to-[#B8842E] text-[#140D04] shadow-[0_8px_24px_rgba(229,184,105,0.35)]'
                    : 'bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-600 text-white shadow-[0_8px_24px_rgba(139,92,246,0.4)]'
                }`}
              >
                <span>
                  {submittingCheckout ? 'Confirming Reservation…' : 'Confirm & Issue QR Pass'}
                </span>
                <span className="tabular-nums">
                  {paymentChoice === 'pay_at_door'
                    ? 'Hold Table →'
                    : `${formatPHP(selectedTable.deposit)} →`}
                </span>
              </button>
            </div>
          </form>
        )}

        {/* ================================================================= */}
        {/* VIEW D: DIGITAL QR PASS & DEVICE-AWARE NATIVE WALLET BUTTONS      */}
        {/* ================================================================= */}
        {view === 'pass' && passBooking && (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-3.5 space-y-3">
              {/* Confirmed Pass Card */}
              {(() => {
                const isPassOwners = passBooking.tableId.toUpperCase() === "OWNER'S TABLE";
                return (
                  <div
                    className={`rounded-xl border p-3.5 space-y-3 ${
                      isPassOwners
                        ? 'bg-[#151007] border-[#E5B869]/75 shadow-[0_0_28px_rgba(229,184,105,0.2)]'
                        : 'bg-[#140B29] border-purple-400/40 shadow-[0_0_28px_rgba(139,92,246,0.18)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[9.5px] font-extrabold uppercase tracking-[0.18em] text-emerald-300 block">
                          Reservation Confirmed
                        </span>
                        <h3
                          className={`font-display font-extrabold text-lg leading-tight mt-0.5 ${
                            isPassOwners ? 'text-[#F7DC9E]' : 'text-white'
                          }`}
                        >
                          {passBooking.tableName}
                        </h3>
                        <p className="text-[11px] text-purple-200/80">
                          {passBooking.dateLabel} • {passBooking.arrivalWindow || 'Doors 10:30 PM'}
                        </p>
                      </div>
                      <span className="px-2 py-1 rounded-md bg-emerald-500/15 border border-emerald-400/40 text-[9.5px] font-extrabold uppercase tracking-wider text-emerald-200">
                        {passBooking.paymentBadge || 'VIP PASS'}
                      </span>
                    </div>

                    {/* High-Contrast Scannable Entry QR Code */}
                    <div className="flex flex-col items-center justify-center py-2">
                      <div className="p-3 rounded-xl bg-white shadow-[0_10px_30px_rgba(0,0,0,0.65)]">
                        <QRCodeSVG
                          value={passBooking.passCode}
                          size={168}
                          level="H"
                          includeMargin={false}
                          bgColor="#FFFFFF"
                          fgColor="#07040F"
                        />
                      </div>
                      {/* Hidden Canvas QR used for crisp PNG export */}
                      <div ref={hiddenQrCanvasWrapRef} className="hidden" aria-hidden="true">
                        <QRCodeCanvas
                          value={passBooking.passCode}
                          size={360}
                          level="H"
                          includeMargin={false}
                          bgColor="#FFFFFF"
                          fgColor="#07040F"
                        />
                      </div>
                      <p className="mt-2 font-mono font-extrabold text-sm tracking-[0.2em] text-white">
                        {passBooking.passCode}
                      </p>
                      <p className="text-[10px] text-purple-200/65">
                        Present at Interpol VIP Door for instant check-in
                      </p>
                    </div>

                    {/* Reservation Metadata Grid */}
                    <div className="grid grid-cols-3 gap-1.5 pt-2 border-t border-white/10 text-center">
                      <div className="p-1.5 rounded-lg bg-black/30">
                        <span className="text-[8.5px] uppercase tracking-wider text-purple-300/70 block">
                          Guest
                        </span>
                        <span className="text-[11px] font-bold text-white truncate block">
                          {passBooking.guestName}
                        </span>
                      </div>
                      <div className="p-1.5 rounded-lg bg-black/30">
                        <span className="text-[8.5px] uppercase tracking-wider text-purple-300/70 block">
                          Party
                        </span>
                        <span className="text-[11px] font-bold text-white tabular-nums block">
                          {passBooking.guestCount} Pax
                        </span>
                      </div>
                      <div className="p-1.5 rounded-lg bg-black/30">
                        <span className="text-[8.5px] uppercase tracking-wider text-purple-300/70 block">
                          Min. Spend
                        </span>
                        <span className="text-[11px] font-bold text-white tabular-nums block">
                          {formatPHP(passBooking.minSpend)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* DEVICE-AWARE NATIVE WALLET ACTIONS (ARCHITECTURAL LOW-RADIUS, ZERO PILLS) */}
              <div className="space-y-2">
                {devicePlatform === 'ios' && (
                  <button
                    type="button"
                    disabled={walletBusy !== null}
                    onClick={() => void handleAddToAppleWallet()}
                    className="w-full py-3 px-4 rounded-lg bg-black hover:bg-neutral-900 border border-white/25 text-white font-display font-extrabold text-xs tracking-wide flex items-center justify-center gap-2.5 shadow-lg transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <svg className="w-4 h-4 fill-current shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.33c.64-.78 1.08-1.86.96-2.94-.93.04-2.06.62-2.72 1.4-.58.68-1.1 1.78-.96 2.84 1.04.08 2.08-.52 2.72-1.3z" />
                    </svg>
                    <span>
                      {walletBusy === 'apple' ? 'Generating Apple Wallet Pass…' : 'Add to Apple Wallet'}
                    </span>
                  </button>
                )}

                {devicePlatform === 'android' && (
                  <button
                    type="button"
                    disabled={walletBusy !== null}
                    onClick={() => void handleSaveToGoogleWallet()}
                    className="w-full py-3 px-4 rounded-lg bg-[#1A73E8] hover:bg-[#1765CC] border border-white/20 text-white font-display font-extrabold text-xs tracking-wide flex items-center justify-center gap-2.5 shadow-lg transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1">
                      <rect x="3" y="6" width="18" height="13" rx="2.5" />
                      <path d="M3 10h18" />
                    </svg>
                    <span>
                      {walletBusy === 'google' ? 'Preparing Google Wallet…' : 'Save to Google Wallet'}
                    </span>
                  </button>
                )}

                {devicePlatform === 'desktop' && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={walletBusy !== null}
                      onClick={() => void handleAddToAppleWallet()}
                      className="py-2.5 px-3 rounded-lg bg-black hover:bg-neutral-900 border border-white/25 text-white font-display font-bold text-[11px] flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <svg className="w-3.5 h-3.5 fill-current shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.33c.64-.78 1.08-1.86.96-2.94-.93.04-2.06.62-2.72 1.4-.58.68-1.1 1.78-.96 2.84 1.04.08 2.08-.52 2.72-1.3z" />
                      </svg>
                      <span>Add to Apple Wallet</span>
                    </button>

                    <button
                      type="button"
                      disabled={walletBusy !== null}
                      onClick={() => void handleSaveToGoogleWallet()}
                      className="py-2.5 px-3 rounded-lg bg-[#1A73E8] hover:bg-[#1765CC] border border-white/20 text-white font-display font-bold text-[11px] flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1">
                        <rect x="3" y="6" width="18" height="13" rx="2.5" />
                        <path d="M3 10h18" />
                      </svg>
                      <span>Save to Google Wallet</span>
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  disabled={walletBusy !== null}
                  onClick={() => void exportPassImagePng(passBooking)}
                  className="w-full py-2.5 px-4 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] border border-purple-400/30 text-xs font-bold text-purple-100 flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                >
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5 5-5M12 15V3" />
                  </svg>
                  <span>{walletBusy === 'image' ? 'Saving Image…' : 'Save Pass Image'}</span>
                </button>
              </div>
            </div>

            {/* Bottom Actions: Demo Door Scan Trigger + Done */}
            <div className="shrink-0 p-3.5 border-t border-purple-500/20 bg-[#110922]/95 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  onSimulateDoorCheckIn(passBooking.passCode);
                  onClose();
                }}
                className="py-2.5 px-3 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-[11px] font-extrabold uppercase tracking-wider text-emerald-200 transition-colors cursor-pointer"
              >
                Door Check-In (Demo)
              </button>
              <button
                type="button"
                onClick={onClose}
                className="py-2.5 px-3 rounded-lg bg-purple-600/35 hover:bg-purple-600/50 border border-purple-400/45 text-[11px] font-extrabold uppercase tracking-wider text-white transition-colors cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
