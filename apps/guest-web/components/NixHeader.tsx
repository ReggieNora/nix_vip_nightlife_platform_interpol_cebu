'use client';

import { useEffect, useRef, useState } from 'react';
import { useNixSplashActive } from '@nix/ui/splash';
import { NixNotificationToast } from '@nix/ui/pwa';
import { usePushNotifications } from '@nix/database';
import { EVENT_NIGHTS } from '@/lib/mock-data';
import type { AppMode } from '@/lib/types';

interface NixHeaderProps {
  appMode: AppMode;
  selectedDate: string;
  hideDateTabs?: boolean;
  showGuestMenu?: boolean;
  venueName?: string;
  venueLogoUrl?: string | null;
  isDemoVenue?: boolean;
  onSelectDate: (dateId: string) => void;
  onTriggerStaffPin: () => void;
  onExitStaff: () => void;
  onViewFloorplan?: () => void;
  onResetDemo?: () => void;
}

export function NixHeader({
  appMode,
  selectedDate,
  hideDateTabs = false,
  showGuestMenu = false,
  venueName = 'Interpol',
  venueLogoUrl = null,
  isDemoVenue = true,
  onSelectDate,
  onTriggerStaffPin,
  onExitStaff,
  onViewFloorplan,
  onResetDemo,
}: NixHeaderProps) {
  const pressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTapTimeRef = useRef<number>(0);
  const logoTapCountRef = useRef<number>(0);
  const logoTapResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const staffPinTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const isSplashActive = useNixSplashActive();
  const [holding, setHolding] = useState(false);
  const [guestMenuOpen, setGuestMenuOpen] = useState(false);
  const [showPushDebugStrip, setShowPushDebugStrip] = useState(false);
  const push = usePushNotifications({ appType: 'guest' });

  useEffect(() => {
    if (!showGuestMenu) {
      setGuestMenuOpen(false);
    }
  }, [showGuestMenu]);

  useEffect(() => {
    if (!guestMenuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setGuestMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setGuestMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [guestMenuOpen]);

  const startHold = () => {
    setHolding(true);
    pressTimerRef.current = setTimeout(() => {
      setHolding(false);
      onTriggerStaffPin();
    }, 700);
  };

  const cancelHold = () => {
    setHolding(false);
    if (pressTimerRef.current) {
      clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
  };

  const handleClick = () => {
    const now = Date.now();
    const isRapid = now - lastTapTimeRef.current < 650;
    lastTapTimeRef.current = now;

    if (logoTapResetTimerRef.current) {
      clearTimeout(logoTapResetTimerRef.current);
    }
    logoTapCountRef.current = isRapid ? logoTapCountRef.current + 1 : 1;

    if (staffPinTapTimerRef.current) {
      clearTimeout(staffPinTapTimerRef.current);
      staffPinTapTimerRef.current = null;
    }

    if (logoTapCountRef.current >= 5) {
      cancelHold();
      logoTapCountRef.current = 0;
      setShowPushDebugStrip((prev) => !prev);
      return;
    }

    if (logoTapCountRef.current === 2) {
      // Wait briefly so rapid 5-tap push debug doesn't accidentally open Staff PIN
      staffPinTapTimerRef.current = setTimeout(() => {
        if (logoTapCountRef.current === 2) {
          cancelHold();
          logoTapCountRef.current = 0;
          onTriggerStaffPin();
        }
      }, 380);
    }

    logoTapResetTimerRef.current = setTimeout(() => {
      logoTapCountRef.current = 0;
    }, 2200);
  };

  const isConciergeHeader = appMode === 'guest' && hideDateTabs;

  return (
    <header
      className={`relative z-50 shrink-0 bg-transparent overflow-visible ${
        isConciergeHeader
          ? 'px-4 pt-[calc(env(safe-area-inset-top,0px)+14px)] pb-2 min-h-[132px]'
          : 'px-3 pt-[calc(env(safe-area-inset-top,0px)+14px)] pb-1.5'
      }`}
    >
      <div
        className={`relative flex items-center justify-center overflow-visible ${
          isConciergeHeader ? 'min-h-[124px]' : 'min-h-[96px]'
        }`}
      >
        {/* Centered Editorial Venue Title (Double-click / Double-tap / 700ms Hold for Staff PIN) */}
        <button
          id="nix-secret-trigger"
          type="button"
          title="Double-click or hold for Staff PIN"
          onPointerDown={startHold}
          onPointerUp={cancelHold}
          onPointerLeave={cancelHold}
          onPointerCancel={cancelHold}
          onClick={handleClick}
          className="relative z-10 flex flex-col items-center justify-center px-10 py-1 rounded-xl active:scale-95 transition-transform select-none cursor-pointer"
        >
          <h1
            className="leading-none flex flex-col items-center justify-center"
            style={{ transform: 'translateZ(0)', willChange: 'opacity' }}
          >
            {isDemoVenue ? (
              <img
                data-header-logo
                src="/interpol-logo.png"
                alt="Interpol"
                width={256}
                height={116}
                loading="eager"
                decoding="sync"
                style={{ transform: 'translateZ(0)', willChange: 'opacity' }}
                className={`h-auto object-contain drop-shadow-[0_2px_12px_rgba(7,4,15,0.95)] ${
                  isConciergeHeader ? 'w-52 sm:w-64' : 'w-44 sm:w-52'
                } ${isSplashActive ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}
              />
            ) : venueLogoUrl ? (
              <>
                <img
                  data-header-logo
                  src={venueLogoUrl}
                  alt={venueName}
                  style={{ transform: 'translateZ(0)', willChange: 'opacity' }}
                  className={`max-h-10 max-w-[200px] w-auto object-contain drop-shadow-[0_2px_12px_rgba(7,4,15,0.95)] ${
                    isSplashActive ? 'opacity-0 pointer-events-none' : 'opacity-100'
                  }`}
                />
                <span className="text-[11px] font-semibold text-purple-200/80 mt-1">
                  {venueName}
                </span>
              </>
            ) : (
              <>
                <span
                  data-header-logo
                  className={`font-display font-extrabold text-3xl tracking-[0.28em] uppercase text-white drop-shadow-[0_0_18px_rgba(168,85,247,0.7)] ${
                    isSplashActive ? 'opacity-0 pointer-events-none' : 'opacity-100'
                  }`}
                >
                  NIX
                </span>
                <span className="text-[11px] font-semibold text-purple-200/80 mt-0.5">
                  {venueName}
                </span>
              </>
            )}
          </h1>
          {holding && (
            <span
              aria-hidden="true"
              className="absolute inset-0 rounded-xl border border-purple-300/60 animate-ping pointer-events-none"
            />
          )}
        </button>

        {/* Quiet Top-Right Utility Menu (Checked-In VIP Concierge Mode) */}
        {appMode === 'guest' && showGuestMenu && (
          <div ref={menuRef} className="absolute right-0 top-0 flex items-center z-20">
            <button
              type="button"
              aria-label="VIP concierge menu"
              aria-expanded={guestMenuOpen}
              aria-haspopup="menu"
              onClick={() => setGuestMenuOpen((open) => !open)}
              className="w-8 h-8 rounded-lg border border-purple-500/20 flex items-center justify-center text-purple-200/75 hover:text-white hover:bg-white/5 active:scale-95 transition-all"
            >
              <svg
                className="w-4 h-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            </button>

            {guestMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-10 w-44 rounded-xl border border-purple-500/25 bg-[#120A24]/95 backdrop-blur-xl shadow-[0_14px_36px_rgba(4,2,10,0.85)] p-1.5 flex flex-col gap-1 z-50"
              >
                {onViewFloorplan && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setGuestMenuOpen(false);
                      onViewFloorplan();
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-purple-100 hover:bg-purple-500/20 hover:text-white transition-colors flex items-center gap-2"
                  >
                    <svg
                      className="w-3.5 h-3.5 text-purple-300 shrink-0"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7"
                      />
                    </svg>
                    <span>View Floorplan</span>
                  </button>
                )}
                {onResetDemo && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setGuestMenuOpen(false);
                      onResetDemo();
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-purple-200/85 hover:bg-rose-500/15 hover:text-rose-200 transition-colors flex items-center gap-2"
                  >
                    <svg
                      className="w-3.5 h-3.5 text-purple-300/80 shrink-0"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                      />
                    </svg>
                    <span>Reset Demo</span>
                  </button>
                )}
                <div className="my-0.5 h-px bg-purple-500/20" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setGuestMenuOpen(false);
                    void push.enableNotifications();
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-[#F7DC9E] hover:bg-[#E5B869]/15 transition-colors flex items-center justify-between gap-2"
                >
                  <span>{push.isSubscribed ? 'Live Alerts On' : 'Enable Live Alerts'}</span>
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      push.isSubscribed ? 'bg-emerald-400' : 'bg-[#E5B869]'
                    }`}
                  />
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setGuestMenuOpen(false);
                    void push.sendTestPush();
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-purple-200/90 hover:bg-purple-500/20 hover:text-white transition-colors flex items-center justify-between gap-2"
                >
                  <span>Send Test Push</span>
                  <span className="text-[10px] text-purple-300/70">Verify</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Staff Controls (Only visible when inside Staff Terminal) */}
        {appMode === 'staff' && (
          <div className="absolute right-0 flex items-center gap-1.5">
            {onResetDemo && (
              <button
                type="button"
                onClick={onResetDemo}
                className="px-2 py-1 rounded-xl bg-white/5 hover:bg-white/10 border border-purple-500/25 text-[10px] font-bold text-purple-200 transition-all"
              >
                Reset Demo
              </button>
            )}
            <button
              type="button"
              onClick={onExitStaff}
              className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-[10px] font-bold text-rose-200 transition-all"
            >
              <span>Exit Staff</span>
            </button>
          </div>
        )}
      </div>

      {/* Compact Tap-5-Times Push Diagnostic Strip (Patron Header Debug) */}
      {showPushDebugStrip && (
        <div className="mx-auto mt-1 mb-1 max-w-sm rounded-xl border border-[#E5B869]/40 bg-[#120A22]/95 px-3 py-2 font-mono text-[10px] leading-relaxed shadow-[0_10px_30px_rgba(0,0,0,0.75)] backdrop-blur-xl">
          <div className="flex items-center justify-between gap-2 pb-1 mb-1 border-b border-purple-500/20 font-sans">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#F7DC9E]">
              Push Status
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void push.sendTestPush()}
                className="px-2 py-0.5 rounded-full bg-[#E5B869]/20 text-[9.5px] font-bold text-[#F7DC9E] hover:bg-[#E5B869]/30"
              >
                Send Test Push
              </button>
              <button
                type="button"
                onClick={() => setShowPushDebugStrip(false)}
                aria-label="Close push status"
                className="text-[11px] text-purple-300/75 hover:text-white px-1"
              >
                ✕
              </button>
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-purple-300/75">Standalone:</span>
            <span className={push.diagnostics.isStandalone ? 'text-emerald-300' : 'text-amber-300'}>
              {String(push.diagnostics.isStandalone)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-purple-300/75">Permission:</span>
            <span
              className={
                push.diagnostics.permission === 'granted'
                  ? 'text-emerald-300'
                  : push.diagnostics.permission === 'denied'
                  ? 'text-rose-300'
                  : 'text-amber-300'
              }
            >
              {push.diagnostics.permission}
            </span>
          </div>
          <div className="flex items-start justify-between gap-2">
            <span className="text-purple-300/75 shrink-0">Endpoint:</span>
            <span
              className={`text-right break-all ${
                push.diagnostics.lastError
                  ? 'text-rose-300'
                  : push.diagnostics.endpoint
                  ? 'text-emerald-200'
                  : 'text-purple-200/70'
              }`}
            >
              {push.diagnostics.endpointPreview}
            </span>
          </div>
        </div>
      )}

      {/* Full-Width 3-Column Date Grid (Hidden while viewing an active My Pass screen) */}
      {appMode === 'guest' && !hideDateTabs && (
        <div className="relative mt-1.5 grid grid-cols-3 gap-1.5" role="group" aria-label="Event nights">
          {EVENT_NIGHTS.map((d) => {
            const active = d.id === selectedDate;
            return (
              <button
                key={d.id}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectDate(d.id)}
                className={`w-full px-2 py-1 rounded-xl border text-center transition-all ${
                  active
                    ? 'bg-purple-600/30 border-purple-400 text-white shadow-[0_0_12px_rgba(168,85,247,0.2)]'
                    : 'bg-plum/85 border-purple-500/20 text-purple-300/70 hover:text-white'
                }`}
              >
                <span className="text-[11px] font-bold block leading-tight">{d.label}</span>
                <span
                  className={`text-[9px] block leading-tight truncate ${
                    active ? 'text-purple-200' : 'text-purple-400/60'
                  }`}
                >
                  {d.tag}
                </span>
              </button>
            );
          })}
        </div>
      )}
      <NixNotificationToast alert={push.activeAlert} onDismiss={push.dismissAlert} />
    </header>
  );
}
