'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { EVENT_NIGHTS, formatPHP, generatePassCode, resolvePromoterHandle } from '@/lib/mock-data';
import { isBookingCheckedIn, useNixStore } from '@/lib/store';
import type { AppMode, ConfirmedBooking, FloorplanTable, ToastItem, ZoneFilter } from '@/lib/types';
import { BoothBottomSheet, EmptyPassSheet } from './BoothBottomSheet';
import { CheckoutOverlay, type CheckoutFormPayload } from './CheckoutOverlay';
import { GuestFloorplan } from './GuestFloorplan';
import {
  ComplianceDialog,
  GcashSandboxDialog,
  type GcashSandboxSession,
  StaffPinDialog,
} from './Modals';
import { NixHeader } from './NixHeader';
import { StaffTerminal } from './StaffTerminal';
import { VipPassOverlay } from './VipPassOverlay';

export function NixApp() {
  const [appMode, setAppMode] = useState<AppMode>('guest');
  const [selectedDate, setSelectedDate] = useState<string>('sat-5');
  const [selectedZone, setSelectedZone] = useState<ZoneFilter>('all');
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [promoterRef, setPromoterRef] = useState<string>('marco');

  // Overlays & Modals
  const [showEmptyPassSheet, setShowEmptyPassSheet] = useState(false);
  const [showCheckout, setShowCheckout] = useState(false);
  const [showVipPass, setShowVipPass] = useState(false);
  const [browsingFloorplan, setBrowsingFloorplan] = useState(false);
  const [showStaffPin, setShowStaffPin] = useState(false);
  const [showPolicies, setShowPolicies] = useState(false);

  // Hold & Checkout async state
  const [lockingTable, setLockingTable] = useState(false);
  const [submittingCheckout, setSubmittingCheckout] = useState(false);
  const [authorizingGcash, setAuthorizingGcash] = useState(false);
  const [activeHold, setActiveHold] = useState<{
    tableId: string;
    holdToken: string;
    heldUntil: string;
  } | null>(null);
  const [pendingCheckoutForm, setPendingCheckoutForm] = useState<CheckoutFormPayload | null>(null);
  const [sandboxSession, setSandboxSession] = useState<GcashSandboxSession | null>(null);

  // Toasts
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastCounterRef = useRef(0);

  const store = useNixStore(selectedDate);
  const isCheckedInPass = isBookingCheckedIn(store.activeBooking);
  const effectiveShowVipPass =
    showVipPass || (store.localHydrated && isCheckedInPass && !browsingFloorplan);
  const prevCheckedInPassRef = useRef(false);

  // Auto-route checked-in patrons straight into Checked-In VIP Concierge (Peek Mode) on mount & live check-in
  useEffect(() => {
    if (!store.localHydrated) return;

    const justCheckedIn = isCheckedInPass && !prevCheckedInPassRef.current;
    prevCheckedInPassRef.current = isCheckedInPass;

    if (justCheckedIn) {
      setBrowsingFloorplan(false);
      setShowVipPass(true);
      if (store.activeBooking?.eventNightSlug) {
        setSelectedDate(store.activeBooking.eventNightSlug);
      }
      return;
    }

    if (isCheckedInPass && !browsingFloorplan && !showVipPass) {
      setShowVipPass(true);
      if (store.activeBooking?.eventNightSlug) {
        setSelectedDate(store.activeBooking.eventNightSlug);
      }
    }
  }, [
    store.localHydrated,
    isCheckedInPass,
    browsingFloorplan,
    showVipPass,
    store.activeBooking?.eventNightSlug,
  ]);

  const showToast = useCallback((message: string, type: ToastItem['type'] = 'info') => {
    const id = `toast-${++toastCounterRef.current}`;
    setToasts((prev) => [...prev.slice(-2), { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2800);
  }, []);

  // Capture ?ref= promoter attribution from URL query string
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('ref');
    if (ref && ref.trim()) {
      setPromoterRef(ref.trim().toLowerCase());
    }
    const checkoutParam = params.get('checkout');
    if (checkoutParam === 'success') {
      showToast('GCash payment confirmed — VIP Pass ready!', 'success');
    } else if (checkoutParam === 'cancelled') {
      showToast('GCash checkout cancelled.', 'warn');
    }
  }, [showToast]);

  const currentNight = EVENT_NIGHTS.find((n) => n.id === selectedDate) || EVENT_NIGHTS[1];

  const selectedTable: FloorplanTable | null = selectedTableId
    ? store.tables.find((t) => t.id === selectedTableId) || null
    : null;

  const checkoutTable: FloorplanTable | null = activeHold
    ? store.tables.find((t) => t.id === activeHold.tableId) || null
    : null;

  const handleSelectDate = (dateId: string) => {
    setSelectedDate(dateId);
    setSelectedTableId(null);
  };

  const handleGuestTableClick = (table: FloorplanTable) => {
    if (table.status === 'booked' || table.status === 'seated') {
      showToast(`${table.name} is already booked tonight.`, 'warn');
      return;
    }
    if (table.status === 'held') {
      showToast(`${table.name} is held in another guest's checkout.`, 'warn');
      return;
    }
    setSelectedTableId(table.id);
  };

  const handleLockTable = async () => {
    if (!selectedTable || lockingTable) return;
    setLockingTable(true);
    const holdToken =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `hold-${Date.now()}`;

    const result = await store.holdTable(selectedDate, selectedTable.id, holdToken);
    setLockingTable(false);

    if (!result.ok) {
      showToast(result.error, 'warn');
      setSelectedTableId(null);
      return;
    }

    setActiveHold({
      tableId: selectedTable.id,
      holdToken,
      heldUntil: result.heldUntil,
    });
    setSelectedTableId(null);
    setShowCheckout(true);
  };

  const handleCloseCheckout = useCallback(
    async (expired = false) => {
      if (activeHold) {
        await store.releaseHold(selectedDate, activeHold.tableId, activeHold.holdToken);
      }
      setShowCheckout(false);
      setActiveHold(null);
      setPendingCheckoutForm(null);
      setSandboxSession(null);
      if (expired) {
        showToast('10-minute table hold expired.', 'warn');
      }
    },
    [activeHold, selectedDate, showToast, store]
  );

  const handleCheckoutSubmit = async (form: CheckoutFormPayload) => {
    if (!checkoutTable || !activeHold) return;
    setSubmittingCheckout(true);
    setPendingCheckoutForm(form);

    // Streamlined Manual GoTyme InstaPay QR / Pay at Door booking flow (default until PayMongo is live)
    if (form.paymentChoice === 'instapay_qr' || form.paymentChoice === 'pay_at_door') {
      try {
        const passCode = generatePassCode();
        const promoter = resolvePromoterHandle(promoterRef);
        const nowIso = new Date().toISOString();
        const isInstaPay = form.paymentChoice === 'instapay_qr';
        const depositCredited = isInstaPay ? form.deposit : 0;

        const manualBooking: ConfirmedBooking = {
          id: `manual-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
          passCode,
          venueId: store.venueId,
          eventNightSlug: selectedDate,
          dateLabel: currentNight.label,
          tableId: checkoutTable.id,
          tableName: checkoutTable.name,
          minSpend: checkoutTable.minSpend,
          deposit: depositCredited,
          convenienceFee: 0,
          totalPaid: depositCredited,
          guestName: form.guestName,
          guestPhone: form.guestPhone,
          guestCount: form.guestCount,
          promoterRef: promoter.refCode,
          promoterHandle: promoter.handle,
          preorderedBottles: form.preorderedBottles,
          paymentMethod: form.paymentChoice,
          paymentReference: form.paymentReference ?? null,
          paymentBadge: isInstaPay ? 'PENDING VERIFICATION' : 'PAY AT DOOR',
          status: 'pending_checkin',
          checkedInAt: null,
          scanCount: 0,
          createdAt: nowIso,
          splitShares: [],
        };

        store.recordConfirmedBooking(manualBooking);
        setShowCheckout(false);
        setActiveHold(null);
        setPendingCheckoutForm(null);
        setBrowsingFloorplan(false);
        setShowVipPass(true);
        showToast(
          isInstaPay
            ? `InstaPay ref ${form.paymentReference} submitted — Pending Verification`
            : `${checkoutTable.name} locked — Pay at Door pass ready!`,
          'success'
        );
      } finally {
        setSubmittingCheckout(false);
      }
      return;
    }

    try {
      const res = await fetch('/api/checkout/gcash', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          venueId: store.venueId,
          eventNightSlug: selectedDate,
          dateLabel: currentNight.label,
          tableCode: checkoutTable.id,
          tableName: checkoutTable.name,
          minSpendPhp: checkoutTable.minSpend,
          depositPhp: checkoutTable.deposit,
          includeConvenienceFee: form.includeConvenienceFee,
          guestName: form.guestName,
          guestPhone: form.guestPhone,
          guestCount: form.guestCount,
          promoterRef,
          holdToken: activeHold.holdToken,
          preorderedBottles: form.preorderedBottles,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        showToast(data.error || 'Could not initialize GCash checkout.', 'warn');
        return;
      }

      if (data.mode === 'live' && data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }

      const digits = form.guestPhone.replace(/\D/g, '');
      const walletTail = digits.slice(-4) || '9104';

      setSandboxSession({
        sessionId: data.sessionId,
        referenceNumber: data.referenceNumber,
        totalPhp: data.totalPhp,
        walletTail,
      });
    } catch {
      showToast('Network error starting GCash session.', 'warn');
    } finally {
      setSubmittingCheckout(false);
    }
  };

  const handleAuthorizeSandboxGcash = async () => {
    if (!sandboxSession || !checkoutTable || !pendingCheckoutForm) return;
    setAuthorizingGcash(true);

    try {
      const res = await fetch('/api/webhooks/paymongo', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-nix-sandbox': 'true',
        },
        body: JSON.stringify({
          type: 'sandbox.gcash.authorized',
          sessionId: sandboxSession.sessionId,
          metadata: {
            venue_id: store.venueId,
            event_night_slug: selectedDate,
            date_label: currentNight.label,
            table_code: checkoutTable.id,
            table_name: checkoutTable.name,
            min_spend_php: checkoutTable.minSpend,
            deposit_php: pendingCheckoutForm.deposit,
            convenience_fee_php: pendingCheckoutForm.convenienceFee,
            total_paid_php: pendingCheckoutForm.totalPhp,
            guest_name: pendingCheckoutForm.guestName,
            guest_phone: pendingCheckoutForm.guestPhone,
            guest_count: pendingCheckoutForm.guestCount,
            promoter_ref: promoterRef,
            preordered_bottles: pendingCheckoutForm.preorderedBottles,
          },
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.ok || !data.booking) {
        showToast(data.error || 'Webhook confirmation failed.', 'warn');
        return;
      }

      store.recordConfirmedBooking(data.booking as ConfirmedBooking);
      setSandboxSession(null);
      setShowCheckout(false);
      setActiveHold(null);
      setPendingCheckoutForm(null);
      setBrowsingFloorplan(false);
      setShowVipPass(true);
      showToast('Webhook confirmed: Booth booked & VIP Pass ready!', 'success');
    } catch {
      showToast('Failed to reach PayMongo webhook route.', 'warn');
    } finally {
      setAuthorizingGcash(false);
    }
  };

  const handleCancelSandboxGcash = () => {
    setSandboxSession(null);
    showToast('GCash payment cancelled — table still held.', 'warn');
  };

  const handleOpenMyPass = () => {
    if (store.activeBooking) {
      setBrowsingFloorplan(false);
      setShowVipPass(true);
    } else {
      setShowEmptyPassSheet(true);
    }
  };

  const handleToggleSplitPaid = async (passCode: string, shareIndex: number) => {
    const updated = await store.toggleSplitSharePaid(passCode, shareIndex);
    if (updated?.paid) {
      showToast(`${updated.name} sent ${formatPHP(updated.share)} via GCash!`, 'success');
    }
  };

  const handleStaffCycleTable = async (tableCode: string) => {
    const updated = await store.cycleStaffTableStatus(selectedDate, tableCode);
    if (updated) {
      showToast(`${updated.name} → ${updated.status.toUpperCase()}`, 'info');
    }
  };

  const handleStaffFomo = async () => {
    const held = await store.triggerFomoHold(selectedDate);
    if (!held) {
      showToast('All booths are already held or booked.', 'warn');
      return;
    }
    showToast(`${held.name} set to HELD — synced to Guest Map!`, 'info');
  };

  return (
    <>
      {/* TOAST NOTIFICATION LAYER */}
      <div
        role="status"
        aria-live="polite"
        className="fixed top-3 inset-x-0 z-[100] flex flex-col items-center gap-1.5 pointer-events-none px-4"
      >
        {toasts.map((toast) => {
          const style =
            toast.type === 'success'
              ? 'bg-emerald-950/95 border-emerald-400/50 text-emerald-200'
              : toast.type === 'warn'
                ? 'bg-amber-950/95 border-amber-400/50 text-amber-200'
                : 'bg-velvet/95 border-purple-400/50 text-purple-100';
          return (
            <div
              key={toast.id}
              className={`pointer-events-auto border ${style} backdrop-blur-md px-3.5 py-2 rounded-full text-xs font-semibold shadow-xl transition-all duration-300`}
            >
              {toast.message}
            </div>
          );
        })}
      </div>

      {/* LOCKED 100dvh SEAMLESS MIDNIGHT-PURPLE CONTAINER */}
      <main className="relative h-full w-full max-w-[430px] bg-transparent flex flex-col overflow-hidden">
        {/* Subtle Bottom Floor Anchor Glow */}
        <div className="absolute bottom-0 inset-x-0 h-28 bg-gradient-to-t from-purple-950/35 via-purple-900/10 to-transparent pointer-events-none" />

        {/* 1. SEAMLESS BORDERLESS HEADER (INTERPOL / VIP + NIX WATERMARK + 3-COL DATES) */}
        <NixHeader
          appMode={appMode}
          selectedDate={selectedDate}
          hideDateTabs={!store.localHydrated || (effectiveShowVipPass && Boolean(store.activeBooking))}
          showGuestMenu={appMode === 'guest' && effectiveShowVipPass && isCheckedInPass}
          onSelectDate={handleSelectDate}
          onTriggerStaffPin={() => setShowStaffPin(true)}
          onExitStaff={() => {
            setAppMode('guest');
            if (isCheckedInPass) {
              setBrowsingFloorplan(false);
              setShowVipPass(true);
            }
          }}
          onViewFloorplan={() => {
            setBrowsingFloorplan(true);
            setShowVipPass(false);
          }}
          onResetDemo={() => {
            void store.resetDemoState().then(() => {
              setSelectedTableId(null);
              setBrowsingFloorplan(false);
              setShowVipPass(false);
              setShowCheckout(false);
              showToast('Demo VIP Patrons Reset', 'success');
            });
          }}
        />

        {/* 2. GUEST VIEW: ZERO-SCROLL FLOORPLAN + SLIDE-UP DRAWERS */}
        {appMode === 'guest' ? (
          <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
            {store.localHydrated && !(effectiveShowVipPass && Boolean(store.activeBooking)) && (
              <GuestFloorplan
                selectedDate={selectedDate}
                tables={store.tables}
                selectedZone={selectedZone}
                selectedTableId={selectedTableId}
                hasActivePass={Boolean(store.activeBooking)}
                checkedInBoothLabel={isCheckedInPass ? store.activeBooking?.tableId ?? null : null}
                onSelectZone={setSelectedZone}
                onSelectTable={handleGuestTableClick}
                onOpenPolicies={() => setShowPolicies(true)}
                onOpenMyPass={handleOpenMyPass}
                onReturnToVipBooth={() => {
                  setBrowsingFloorplan(false);
                  setShowVipPass(true);
                }}
              />
            )}

            <BoothBottomSheet
              table={selectedTable}
              locking={lockingTable}
              onClose={() => setSelectedTableId(null)}
              onLockTable={handleLockTable}
            />

            <EmptyPassSheet
              open={showEmptyPassSheet}
              onClose={() => setShowEmptyPassSheet(false)}
            />

            <CheckoutOverlay
              open={showCheckout}
              table={checkoutTable}
              dateLabel={currentNight.label}
              doorsOpen={currentNight.doorsOpen}
              heldUntil={activeHold?.heldUntil ?? null}
              submitting={submittingCheckout}
              onBack={() => void handleCloseCheckout(false)}
              onExpired={() => void handleCloseCheckout(true)}
              onSubmitCheckout={handleCheckoutSubmit}
            />

            <VipPassOverlay
              open={effectiveShowVipPass}
              booking={store.activeBooking}
              tableZone={
                store.activeBooking
                  ? store.tables.find((t) => t.id === store.activeBooking?.tableId)?.zone
                  : undefined
              }
              onCloseToMap={() => {
                if (isCheckedInPass) {
                  setBrowsingFloorplan(true);
                }
                setShowVipPass(false);
              }}
              onSimulateDoorCheckIn={(passCode) => {
                const nowIso = new Date().toISOString();
                const nextCount = (store.activeBooking?.scanCount ?? 0) + 1;
                setBrowsingFloorplan(false);
                store.markBookingCheckedIn(passCode, nowIso, nextCount, { syncRemote: true });
                showToast(
                  `Checked in at Interpol Door — Welcome to ${store.activeBooking?.tableName || 'your VIP booth'}!`,
                  'success'
                );
              }}
              onCompleteCheckoutSession={(passCode) => {
                store.completeCheckedInSession(passCode);
                setBrowsingFloorplan(false);
                setShowVipPass(false);
                setSelectedTableId(null);
              }}
              onToggleSplitPaid={handleToggleSplitPaid}
              onToast={showToast}
            />
          </div>
        ) : (
          /* 3. STAFF & DOOR OPS TERMINAL */
          <StaffTerminal
            tables={store.tables}
            promoters={store.promoters}
            activeBooking={store.activeBooking}
            venueId={store.venueId}
            onCycleTableStatus={handleStaffCycleTable}
            onTriggerFomo={handleStaffFomo}
            onBookingCheckedIn={(passCode, checkedInAt, scanCount) =>
              store.markBookingCheckedIn(passCode, checkedInAt, scanCount, { syncRemote: false })
            }
            onToast={showToast}
          />
        )}

        {/* NATIVE TOP-LAYER MODALS (<dialog>) */}
        <StaffPinDialog
          open={showStaffPin}
          onClose={() => setShowStaffPin(false)}
          onSuccess={() => {
            setShowStaffPin(false);
            setAppMode('staff');
            showToast('Nix Staff Terminal Unlocked', 'success');
          }}
          onInvalidPin={() => showToast('Invalid PIN — use 1234 for demo', 'warn')}
        />

        <ComplianceDialog open={showPolicies} onClose={() => setShowPolicies(false)} />

        <GcashSandboxDialog
          session={sandboxSession}
          authorizing={authorizingGcash}
          onAuthorize={handleAuthorizeSandboxGcash}
          onCancel={handleCancelSandboxGcash}
        />
      </main>
    </>
  );
}
