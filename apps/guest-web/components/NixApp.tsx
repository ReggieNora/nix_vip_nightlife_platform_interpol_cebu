'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { generateDynamicQrToken, useMultiTenantPlatform } from '@nix/database';
import { EVENT_NIGHTS, formatPHP, generatePassCode, resolvePromoterHandle } from '@/lib/mock-data';
import { isBookingCheckedIn, useNixStore } from '@/lib/store';
import type { AppMode, ConfirmedBooking, FloorplanTable, ToastItem } from '@/lib/types';
import type { CheckoutFormPayload } from './CheckoutOverlay';
import { EventOrbitLanding } from './EventOrbitLanding';
import {
  ComplianceDialog,
  GcashSandboxDialog,
  type GcashSandboxSession,
  StaffPinDialog,
} from './Modals';
import { NixHeader } from './NixHeader';
import { StaffTerminal } from './StaffTerminal';
import {
  UnifiedReservationModal,
  type ReservationModalView,
} from './UnifiedReservationModal';
import { VipPassOverlay } from './VipPassOverlay';

export interface NixAppVenueOverride {
  id: string;
  name: string;
  slug: string;
  isDemo: boolean;
  logoUrl?: string | null;
}

export function NixApp({ venueOverride }: { venueOverride?: NixAppVenueOverride | null } = {}) {
  const [appMode, setAppMode] = useState<AppMode>('guest');
  const [selectedDate, setSelectedDate] = useState<string>(
    () => EVENT_NIGHTS[1]?.id || EVENT_NIGHTS[0]?.id || 'sat-dec-19'
  );
  const [promoterRef, setPromoterRef] = useState<string>('marco');
  const [queryVenueSlug, setQueryVenueSlug] = useState<string | null>(null);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const v = params.get('venue')?.trim().toLowerCase();
    if (v) setQueryVenueSlug(v);
  }, []);
  const targetSlug = venueOverride?.slug || queryVenueSlug;
  const { venues: tenantVenues } = useMultiTenantPlatform({ enabled: Boolean(targetSlug) });
  const liveMatchedVenue = targetSlug
    ? tenantVenues.find((v) => v.slug === targetSlug || v.id === targetSlug)
    : null;
  const resolvedVenueId = liveMatchedVenue?.id || venueOverride?.id || undefined;
  const resolvedVenueSlug = liveMatchedVenue?.slug || venueOverride?.slug || queryVenueSlug || 'interpol-cebu';
  const resolvedVenueName = liveMatchedVenue?.name || venueOverride?.name || 'Interpol';
  const resolvedLogoUrl = liveMatchedVenue?.logo_url ?? venueOverride?.logoUrl ?? null;
  const resolvedIsDemo = liveMatchedVenue
    ? liveMatchedVenue.is_demo
    : venueOverride
      ? venueOverride.isDemo
      : !queryVenueSlug;

  // Unified Reservation Modal & Checked-In Concierge states
  const [reservationModalOpen, setReservationModalOpen] = useState(false);
  const [reservationModalView, setReservationModalView] =
    useState<ReservationModalView>('floorplan');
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
  const [pendingCheckoutTable, setPendingCheckoutTable] = useState<FloorplanTable | null>(null);
  const [pendingCheckoutForm, setPendingCheckoutForm] = useState<
    (CheckoutFormPayload & { arrivalWindow: string }) | null
  >(null);
  const [sandboxSession, setSandboxSession] = useState<GcashSandboxSession | null>(null);

  // Toasts
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastCounterRef = useRef(0);

  const store = useNixStore(selectedDate, resolvedVenueId);
  const isCheckedInPass = isBookingCheckedIn(store.activeBooking);
  // Checked-In Stage 3 uses VipPassOverlay; pre-check-in reservations live inside UnifiedReservationModal (View D)
  const effectiveShowVipPass =
    store.localHydrated && isCheckedInPass && (showVipPass || !browsingFloorplan);
  const prevCheckedInPassRef = useRef(false);

  // Auto-route patrons by booking lifecycle status:
  // - confirmed / pending_checkin / paid -> lock onto QR Pass screen across reloads until scanned
  // - checked_in / seated / billed_out -> open VipPassOverlay ("CALL [SERVER]" orb / post-night survey)
  useEffect(() => {
    if (!store.localHydrated) return;

    const justCheckedIn = isCheckedInPass && !prevCheckedInPassRef.current;
    prevCheckedInPassRef.current = isCheckedInPass;

    if (justCheckedIn) {
      setReservationModalOpen(false);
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
      return;
    }

    const active = store.activeBooking;
    if (
      active &&
      !isCheckedInPass &&
      active.status !== 'completed' &&
      !reservationModalOpen
    ) {
      setSelectedDate(active.eventNightSlug);
      setReservationModalView('pass');
      setReservationModalOpen(true);
    }
  }, [
    store.localHydrated,
    isCheckedInPass,
    browsingFloorplan,
    showVipPass,
    reservationModalOpen,
    store.activeBooking,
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

  const handleSelectDate = (dateId: string) => {
    setSelectedDate(dateId);
  };

  const handleOpenOrbitReservationModal = (dateId: string) => {
    setSelectedDate(dateId);
    setReservationModalView('floorplan');
    setReservationModalOpen(true);
  };

  const handleOpenActivePassInModal = () => {
    if (store.activeBooking) {
      if (isCheckedInPass) {
        setBrowsingFloorplan(false);
        setShowVipPass(true);
        return;
      }
      setSelectedDate(store.activeBooking.eventNightSlug);
      setReservationModalView('pass');
      setReservationModalOpen(true);
    }
  };

  const handleLockTableForDetails = async (table: FloorplanTable): Promise<boolean> => {
    if (lockingTable) return false;
    setLockingTable(true);
    const holdToken =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `hold-${Date.now()}`;

    const result = await store.holdTable(selectedDate, table.id, holdToken);
    setLockingTable(false);

    if (!result.ok) {
      showToast(result.error, 'warn');
      return false;
    }

    setActiveHold({
      tableId: table.id,
      holdToken,
      heldUntil: result.heldUntil,
    });
    return true;
  };

  const handleReleaseActiveHold = useCallback(async () => {
    if (activeHold) {
      await store.releaseHold(selectedDate, activeHold.tableId, activeHold.holdToken);
    }
    setActiveHold(null);
    setPendingCheckoutTable(null);
    setPendingCheckoutForm(null);
    setSandboxSession(null);
  }, [activeHold, selectedDate, store]);

  const handleSubmitUnifiedReservation = async (
    table: FloorplanTable,
    form: CheckoutFormPayload & { arrivalWindow: string }
  ): Promise<ConfirmedBooking | null> => {
    if (!activeHold) return null;
    setSubmittingCheckout(true);
    setPendingCheckoutTable(table);
    setPendingCheckoutForm(form);

    // Manual GoTyme InstaPay QR or Reservation Hold (Pay at Door)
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
          qrToken: generateDynamicQrToken(store.venueId, table.id),
          venueId: store.venueId,
          eventNightSlug: selectedDate,
          dateLabel: currentNight.label,
          tableId: table.id,
          tableName: table.name,
          minSpend: table.minSpend,
          deposit: depositCredited,
          convenienceFee: 0,
          totalPaid: depositCredited,
          guestName: form.guestName,
          guestPhone: form.guestPhone,
          guestCount: form.guestCount,
          arrivalWindow: form.arrivalWindow,
          promoterRef: promoter.refCode,
          promoterHandle: promoter.handle,
          preorderedBottles: form.preorderedBottles,
          paymentMethod: form.paymentChoice,
          paymentReference: form.paymentReference ?? null,
          paymentBadge: isInstaPay ? 'PENDING VERIFICATION' : 'PAY AT DOOR',
          status: 'confirmed',
          checkedInAt: null,
          welcomeAcknowledged: false,
          scanCount: 0,
          createdAt: nowIso,
          splitShares: [],
        };

        store.recordConfirmedBooking(manualBooking);
        setActiveHold(null);
        setPendingCheckoutTable(null);
        setPendingCheckoutForm(null);
        showToast(
          isInstaPay
            ? `InstaPay ref ${form.paymentReference} submitted — QR Pass issued!`
            : `${table.name} reserved — QR Pass ready!`,
          'success'
        );
        return manualBooking;
      } finally {
        setSubmittingCheckout(false);
      }
    }

    // GCash / PayMongo checkout path
    try {
      const res = await fetch('/api/checkout/gcash', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          venueId: store.venueId,
          eventNightSlug: selectedDate,
          dateLabel: currentNight.label,
          tableCode: table.id,
          tableName: table.name,
          minSpendPhp: table.minSpend,
          depositPhp: table.deposit,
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
        return null;
      }

      if (data.mode === 'live' && data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return null;
      }

      const digits = form.guestPhone.replace(/\D/g, '');
      const walletTail = digits.slice(-4) || '9104';

      setSandboxSession({
        sessionId: data.sessionId,
        referenceNumber: data.referenceNumber,
        totalPhp: data.totalPhp,
        walletTail,
      });
      return null;
    } catch {
      showToast('Network error starting GCash session.', 'warn');
      return null;
    } finally {
      setSubmittingCheckout(false);
    }
  };

  const handleAuthorizeSandboxGcash = async () => {
    if (!sandboxSession || !pendingCheckoutTable || !pendingCheckoutForm) return;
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
            table_code: pendingCheckoutTable.id,
            table_name: pendingCheckoutTable.name,
            min_spend_php: pendingCheckoutTable.minSpend,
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

      const confirmed: ConfirmedBooking = {
        ...(data.booking as ConfirmedBooking),
        qrToken:
          (data.booking as ConfirmedBooking).qrToken ||
          generateDynamicQrToken(store.venueId, pendingCheckoutTable.id),
        arrivalWindow: pendingCheckoutForm.arrivalWindow,
        welcomeAcknowledged: false,
      };
      store.recordConfirmedBooking(confirmed);
      setSandboxSession(null);
      setActiveHold(null);
      setPendingCheckoutTable(null);
      setPendingCheckoutForm(null);
      setReservationModalView('pass');
      showToast('GCash deposit confirmed — Digital QR Pass ready!', 'success');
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

  const handleSimulateDoorCheckIn = (passCode: string) => {
    const nowIso = new Date().toISOString();
    const target =
      store.bookings.find((b) => b.passCode.toUpperCase() === passCode.toUpperCase()) ||
      store.activeBooking;
    const nextCount = (target?.scanCount ?? 0) + 1;
    setBrowsingFloorplan(false);
    setReservationModalOpen(false);
    store.markBookingCheckedIn(passCode, nowIso, nextCount, { syncRemote: true });
    setShowVipPass(true);
    showToast(
      `Checked in at Interpol Door — Welcome to ${target?.tableName || 'your VIP table'}!`,
      'success'
    );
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
      {/* TOAST NOTIFICATION LAYER (ARCHITECTURAL LOW-RADIUS, ZERO PILLS) */}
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
              className={`pointer-events-auto border ${style} backdrop-blur-md px-3.5 py-2 rounded-xl text-xs font-semibold shadow-xl transition-all duration-300`}
            >
              {toast.message}
            </div>
          );
        })}
      </div>

      {/* LOCKED 100dvh SEAMLESS MIDNIGHT-PURPLE CONTAINER */}
      <main className="relative h-[100dvh] min-h-[100dvh] w-full max-w-[430px] bg-transparent flex flex-col overflow-hidden pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
        {/* Subtle Bottom Floor Anchor Glow */}
        <div className="absolute bottom-0 inset-x-0 h-28 bg-gradient-to-t from-purple-950/35 via-purple-900/10 to-transparent pointer-events-none" />

        {/* 1. SEAMLESS BORDERLESS HEADER (INTERPOL CREST — NO TOP DATE PILLS) */}
        <NixHeader
          appMode={appMode}
          selectedDate={selectedDate}
          hideDateTabs={true}
          showGuestMenu={appMode === 'guest' && effectiveShowVipPass && isCheckedInPass}
          venueName={resolvedVenueName}
          venueLogoUrl={resolvedLogoUrl}
          isDemoVenue={resolvedIsDemo}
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
            setReservationModalView('floorplan');
            setReservationModalOpen(true);
          }}
          onResetDemo={() => {
            void store.resetDemoState().then(() => {
              setBrowsingFloorplan(false);
              setShowVipPass(false);
              setReservationModalOpen(false);
              showToast('Demo VIP Patrons Reset', 'success');
            });
          }}
        />

        {/* 2. GUEST VIEW: ORBITAL EVENT PICKER -> UNIFIED RESERVATION MODAL -> CHECKED-IN ORB */}
        {appMode === 'guest' ? (
          <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
            {store.localHydrated && !effectiveShowVipPass && (
              <EventOrbitLanding
                events={EVENT_NIGHTS}
                selectedDate={selectedDate}
                tablesByNight={store.tablesByNight}
                activeBooking={store.activeBooking}
                modalOpen={reservationModalOpen}
                onSelectDate={handleSelectDate}
                onOpenReservationModal={handleOpenOrbitReservationModal}
                onOpenActivePass={handleOpenActivePassInModal}
                onOpenPolicies={() => setShowPolicies(true)}
              />
            )}

            <UnifiedReservationModal
              open={reservationModalOpen}
              venueSlug={resolvedVenueSlug}
              initialView={reservationModalView}
              eventNight={currentNight}
              tables={store.tables}
              activeBooking={store.activeBooking}
              heldUntil={activeHold?.heldUntil ?? null}
              lockingTable={lockingTable}
              submittingCheckout={submittingCheckout}
              onClose={() => {
                setReservationModalOpen(false);
                if (isCheckedInPass) {
                  setBrowsingFloorplan(false);
                  setShowVipPass(true);
                }
              }}
              onLockTableForDetails={handleLockTableForDetails}
              onReleaseActiveHold={handleReleaseActiveHold}
              onSubmitReservation={handleSubmitUnifiedReservation}
              onSimulateDoorCheckIn={handleSimulateDoorCheckIn}
              onToast={showToast}
            />

            <VipPassOverlay
              open={effectiveShowVipPass}
              venueSlug={resolvedVenueSlug}
              booking={store.activeBooking}
              tableZone={
                store.activeBooking
                  ? store.tables.find((t) => t.id === store.activeBooking?.tableId)?.zone
                  : undefined
              }
              onCloseToMap={() => {
                setBrowsingFloorplan(true);
                setShowVipPass(false);
              }}
              onSimulateDoorCheckIn={handleSimulateDoorCheckIn}
              onCompleteCheckoutSession={(passCode) => {
                store.completeCheckedInSession(passCode);
                setBrowsingFloorplan(false);
                setShowVipPass(false);
                setReservationModalOpen(false);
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
            onBookingCheckedIn={(passCode, checkedInAt, scanCount, serverName) =>
              store.markBookingCheckedIn(passCode, checkedInAt, scanCount, {
                syncRemote: false,
                serverName,
              })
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
