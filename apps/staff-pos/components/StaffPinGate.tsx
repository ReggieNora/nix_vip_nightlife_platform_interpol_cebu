'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { NIX_CAT_EMBLEM } from '@nix/ui';
import { OWNER_DEMO_PIN } from './OwnerPinModal';
import {
  evaluateClockInEligibility,
  type StaffAttendanceRecord,
  type StaffProfileId,
} from './staffAttendance';

type WheelSlot =
  | { kind: 'placeholder'; id: 'unselected'; label: string }
  | { kind: 'staff'; id: StaffProfileId; name: string; isOwner: false }
  | { kind: 'owner'; id: 'owner'; name: string; isOwner: true };

const WHEEL_SLOTS: readonly WheelSlot[] = [
  { kind: 'placeholder', id: 'unselected', label: '— Roll to Select Staff —' },
  { kind: 'staff', id: 'marco', name: 'Marco (VIP Lead)', isOwner: false },
  { kind: 'staff', id: 'ken', name: 'Ken (Floor)', isOwner: false },
  { kind: 'staff', id: 'bea', name: 'Bea (Runner)', isOwner: false },
  { kind: 'owner', id: 'owner', name: 'Owner / GM', isOwner: true },
] as const;

const ITEM_HEIGHT = 44;
const STAFF_PIN = '1234';

const WHEEL_FADE_MASK_STYLE = {
  WebkitMaskImage:
    'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.45) 18%, black 36%, black 64%, rgba(0,0,0,0.45) 82%, transparent 100%)',
  maskImage:
    'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.45) 18%, black 36%, black 64%, rgba(0,0,0,0.45) 82%, transparent 100%)',
  WebkitMaskRepeat: 'no-repeat',
  maskRepeat: 'no-repeat',
  WebkitMaskSize: '100% 100%',
  maskSize: '100% 100%',
} as const;

interface StaffPinGateProps {
  attendanceRecords: Record<StaffProfileId, StaffAttendanceRecord>;
  resetNonce?: number;
  onUnlock: (staffName: string, options?: { isOwner?: boolean }) => void;
}

export function StaffPinGate({
  attendanceRecords,
  resetNonce = 0,
  onUnlock,
}: StaffPinGateProps) {
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [scrollProgress, setScrollProgress] = useState<number>(0);
  const [pin, setPin] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Always start (and reset) cleanly on Slot 0 ("— Roll to Select Staff —")
  useEffect(() => {
    setActiveIndex(0);
    setScrollProgress(0);
    setPin('');
    setErrorMsg('');
    if (wheelRef.current) {
      wheelRef.current.scrollTop = 0;
    }
  }, [resetNonce]);

  const activeSlot = WHEEL_SLOTS[activeIndex] ?? WHEEL_SLOTS[0];
  const selectedProfile = activeSlot.kind === 'placeholder' ? null : activeSlot;
  const isOwnerSelected = selectedProfile?.kind === 'owner';

  const activeAttendance =
    selectedProfile?.kind === 'staff' ? attendanceRecords[selectedProfile.id] : null;
  const activeEligibility = activeAttendance
    ? evaluateClockInEligibility(activeAttendance)
    : null;
  const isSelectedBlocked = Boolean(
    activeAttendance &&
      !activeAttendance.clockedIn &&
      activeEligibility &&
      !activeEligibility.canClockIn
  );

  const expectedPin = isOwnerSelected ? OWNER_DEMO_PIN : STAFF_PIN;

  const scrollToIndex = useCallback((index: number) => {
    const clamped = Math.max(0, Math.min(WHEEL_SLOTS.length - 1, index));
    const el = wheelRef.current;
    if (el) {
      el.scrollTo({ top: clamped * ITEM_HEIGHT, behavior: 'smooth' });
    }
    setActiveIndex((prev) => {
      if (prev !== clamped) {
        setPin('');
        setErrorMsg('');
      }
      return clamped;
    });
  }, []);

  const handleWheelScroll = useCallback(() => {
    const el = wheelRef.current;
    if (!el) return;
    const rawProgress = el.scrollTop / ITEM_HEIGHT;
    const clampedProgress = Math.max(0, Math.min(WHEEL_SLOTS.length - 1, rawProgress));
    setScrollProgress(clampedProgress);

    const nearest = Math.round(clampedProgress);
    setActiveIndex((prev) => {
      if (prev !== nearest) {
        setPin('');
        setErrorMsg('');
      }
      return nearest;
    });
  }, []);

  const handleWheelKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      scrollToIndex(activeIndex + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      scrollToIndex(activeIndex - 1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      scrollToIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      scrollToIndex(WHEEL_SLOTS.length - 1);
    }
  };

  const handleDigit = (digit: string) => {
    if (!selectedProfile) return;
    if (pin.length >= 4) return;
    setErrorMsg('');
    const next = pin + digit;
    setPin(next);

    if (next.length === 4) {
      if (next === expectedPin) {
        const targetName = selectedProfile.name;
        const targetIsOwner = selectedProfile.isOwner;
        setTimeout(() => onUnlock(targetName, { isOwner: targetIsOwner }), 120);
      } else {
        setErrorMsg(
          isOwnerSelected
            ? `Invalid Owner PIN — Demo PIN: ${OWNER_DEMO_PIN}`
            : 'Invalid PIN — use 1234 or Demo Server below'
        );
        setTimeout(() => setPin(''), 300);
      }
    }
  };

  return (
    <div className="relative z-10 flex-1 min-h-0 flex flex-col justify-between p-5 overflow-y-auto thin-scroll">
      {/* Top Brand Lockup */}
      <div className="text-center pt-1">
        <svg
          className={`w-11 h-11 mx-auto transition-colors duration-300 ${
            isOwnerSelected
              ? 'text-amber-300 drop-shadow-[0_0_18px_rgba(245,158,11,0.52)]'
              : 'text-purple-300 drop-shadow-[0_0_18px_rgba(168,85,247,0.48)]'
          }`}
          viewBox={NIX_CAT_EMBLEM.viewBox}
          fill="none"
          aria-hidden="true"
        >
          <path
            d={NIX_CAT_EMBLEM.silhouettePath}
            fill="currentColor"
            stroke={isOwnerSelected ? 'rgba(253, 224, 71, 0.45)' : NIX_CAT_EMBLEM.strokeColor}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path d={NIX_CAT_EMBLEM.leftEyePath} fill={NIX_CAT_EMBLEM.eyeDarkFill} />
          <path d={NIX_CAT_EMBLEM.rightEyePath} fill={NIX_CAT_EMBLEM.eyeDarkFill} />
        </svg>

        <h1 className="font-display font-extrabold text-[20px] tracking-[0.28em] text-white leading-none uppercase pl-[0.28em] mt-2.5 drop-shadow-[0_2px_10px_rgba(7,4,15,0.95)]">
          INTERPOL
        </h1>
        <p
          className={`text-[10px] font-bold tracking-[0.36em] uppercase mt-1 pl-[0.36em] transition-colors duration-300 ${
            isOwnerSelected
              ? 'text-amber-400 drop-shadow-[0_0_10px_rgba(245,158,11,0.55)]'
              : 'text-purple-200 drop-shadow-[0_1px_6px_rgba(7,4,15,0.95)]'
          }`}
        >
          {isOwnerSelected ? 'OWNER' : 'STAFF'}
        </p>
      </div>

      {/* Tactile Vertical Wheel / Drum Role Picker + Contextual Status Card + Keypad */}
      <div className="space-y-3 my-auto py-2">
        <div>
          <span className="block text-[10px] uppercase tracking-[0.18em] text-purple-300/75 font-bold text-center mb-2">
            Select Active Role
          </span>

          {/* iOS-Style 3D Perspective Vertical Scroll-Snap Drum Picker */}
          <div
            role="listbox"
            aria-label="Select active staff or owner role"
            aria-activedescendant={`role-wheel-slot-${activeSlot.id}`}
            tabIndex={0}
            onKeyDown={handleWheelKeyDown}
            className={`h-[132px] w-full max-w-[300px] mx-auto relative overflow-hidden rounded-2xl bg-plum/55 border transition-colors duration-200 shadow-[inset_0_10px_24px_rgba(4,2,10,0.82)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400/70 ${
              isOwnerSelected
                ? 'border-amber-400/35'
                : isSelectedBlocked
                  ? 'border-rose-500/35'
                  : 'border-purple-500/25'
            }`}
          >
            {/* Top & Bottom Soft Recessed Shadow Vignettes */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-midnight/95 via-midnight/45 to-transparent z-30"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-midnight/95 via-midnight/45 to-transparent z-30"
            />

            {/* Centered Active Slot Glass Highlight Band */}
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-x-2 top-1/2 -translate-y-1/2 h-[44px] rounded-xl border-y transition-all duration-200 z-10 flex items-center justify-end pr-2.5 ${
                isOwnerSelected
                  ? 'border-amber-400/50 bg-amber-500/12 shadow-[0_0_18px_rgba(245,158,11,0.2)]'
                  : isSelectedBlocked
                    ? 'border-rose-400/45 bg-rose-500/12 shadow-[0_0_16px_rgba(244,63,94,0.18)]'
                    : 'border-purple-500/40 bg-purple-500/10 shadow-[0_0_16px_rgba(168,85,247,0.16)]'
              }`}
            >
              {/* Subtle vertical roll cue */}
              <svg
                className={`w-3 h-3 transition-opacity duration-200 ${
                  selectedProfile
                    ? isOwnerSelected
                      ? 'text-amber-300/45'
                      : 'text-purple-300/35'
                    : 'text-purple-300/65'
                }`}
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M8 9l4-4 4 4M16 15l-4 4-4-4" />
              </svg>
            </div>

            {/* Scrollable Snap-Mandatory Drum Track */}
            <div
              ref={wheelRef}
              onScroll={handleWheelScroll}
              className="h-full w-full overflow-y-scroll snap-y snap-mandatory no-scrollbar relative z-20"
              style={{
                ...WHEEL_FADE_MASK_STYLE,
                perspective: '420px',
                scrollSnapType: 'y mandatory',
                WebkitOverflowScrolling: 'touch',
              }}
            >
              {/* Top 44px spacer so Slot 0 starts dead-center */}
              <div className="h-[44px] shrink-0" aria-hidden="true" />

              {WHEEL_SLOTS.map((slot, idx) => {
                const distance = idx - scrollProgress;
                const clampedDist = Math.max(-2, Math.min(2, distance));
                const rotateX = clampedDist * -24;
                const scale = 1 - Math.abs(clampedDist) * 0.1;
                const opacity = Math.max(0.28, 1 - Math.abs(clampedDist) * 0.42);
                const isCentered = activeIndex === idx;

                const staffRec =
                  slot.kind === 'staff' ? attendanceRecords[slot.id] : null;
                const staffElig = staffRec ? evaluateClockInEligibility(staffRec) : null;
                const slotClockedIn = Boolean(staffRec?.clockedIn);
                const slotBlocked = Boolean(
                  staffRec && !staffRec.clockedIn && staffElig && !staffElig.canClockIn
                );

                return (
                  <button
                    key={slot.id}
                    id={`role-wheel-slot-${slot.id}`}
                    type="button"
                    role="option"
                    aria-selected={isCentered}
                    onClick={() => scrollToIndex(idx)}
                    className="h-[44px] w-full shrink-0 snap-center flex items-center justify-center gap-2 px-4 cursor-pointer select-none focus:outline-none"
                    style={{
                      transform: `rotateX(${rotateX.toFixed(1)}deg) scale(${scale.toFixed(3)})`,
                      opacity,
                      transformOrigin: 'center center',
                      willChange: 'transform, opacity',
                    }}
                  >
                    {slot.kind === 'placeholder' ? (
                      <span className="text-[12px] font-medium italic tracking-wide text-purple-300/75">
                        {slot.label}
                      </span>
                    ) : slot.kind === 'owner' ? (
                      <>
                        <svg
                          className="w-3.5 h-3.5 text-amber-300 shrink-0 drop-shadow-[0_0_8px_rgba(245,158,11,0.55)]"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z"
                          />
                        </svg>
                        <span
                          className={`text-[13px] font-display font-extrabold tracking-wide ${
                            isCentered ? 'text-amber-200' : 'text-amber-300/80'
                          }`}
                        >
                          {slot.name}
                        </span>
                      </>
                    ) : (
                      <>
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            slotClockedIn
                              ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]'
                              : slotBlocked
                                ? 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.75)]'
                                : 'bg-cyan-300 shadow-[0_0_8px_rgba(103,232,249,0.7)]'
                          }`}
                        />
                        <span
                          className={`text-[13px] font-display font-bold tracking-wide ${
                            isCentered
                              ? slotBlocked
                                ? 'text-rose-100'
                                : 'text-white'
                              : 'text-purple-200/85'
                          }`}
                        >
                          {slot.name}
                        </span>
                      </>
                    )}
                  </button>
                );
              })}

              {/* Bottom 44px spacer so last slot centers cleanly */}
              <div className="h-[44px] shrink-0" aria-hidden="true" />
            </div>
          </div>

          {/* Conditional Contextual Shift / Owner Status Card (Hidden while on Slot 0) */}
          <div
            aria-live="polite"
            className={`overflow-hidden transition-all duration-200 ease-out ${
              selectedProfile ? 'max-h-[88px] opacity-100 mt-2.5' : 'max-h-0 opacity-0 mt-0'
            }`}
          >
            {activeAttendance && activeEligibility ? (
              <div
                className={`mx-auto max-w-[300px] rounded-xl px-3 py-2 border text-[10px] flex items-center justify-between gap-2 ${
                  activeAttendance.clockedIn
                    ? 'bg-emerald-950/35 border-emerald-500/35 text-emerald-200'
                    : activeEligibility.canClockIn
                      ? 'bg-plum/90 border-cyan-400/35 text-cyan-100'
                      : 'bg-rose-950/40 border-rose-500/40 text-rose-200'
                }`}
              >
                <div className="min-w-0">
                  <p className="font-bold truncate">Shift: {activeAttendance.shiftWindow}</p>
                  <p className="text-[9px] opacity-85 truncate">
                    {activeAttendance.locationLabel}
                  </p>
                </div>
                <span
                  className={`shrink-0 px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase border ${
                    activeAttendance.clockedIn
                      ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                      : activeEligibility.canClockIn
                        ? 'bg-cyan-500/20 border-cyan-400/45 text-cyan-100'
                        : 'bg-rose-500/25 border-rose-400/50 text-rose-100'
                  }`}
                >
                  {activeAttendance.clockedIn
                    ? 'Clocked In'
                    : activeEligibility.canClockIn
                      ? 'Ready'
                      : 'Blocked'}
                </span>
              </div>
            ) : isOwnerSelected ? (
              <div className="mx-auto max-w-[300px] rounded-xl px-3 py-2 border bg-amber-950/35 border-amber-400/40 text-amber-200 flex items-center justify-center gap-2 shadow-[0_0_16px_rgba(245,158,11,0.14)]">
                <svg
                  className="w-3.5 h-3.5 text-amber-300 shrink-0"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z"
                  />
                </svg>
                <span className="text-[10px] font-extrabold tracking-wide text-amber-100 truncate">
                  Owner / GM Command • Full Club &amp; Audit Access
                </span>
              </div>
            ) : null}
          </div>
        </div>

        {/* 4-Digit PIN Dots & Prompt */}
        <div className="text-center">
          <div
            className={`flex items-center justify-center gap-3.5 py-1 transition-opacity duration-200 ${
              selectedProfile ? 'opacity-100' : 'opacity-40'
            }`}
            aria-label="PIN entry progress"
          >
            {[0, 1, 2, 3].map((i) => (
              <span
                key={i}
                className={
                  i < pin.length
                    ? isOwnerSelected
                      ? 'w-3.5 h-3.5 rounded-full bg-amber-300 shadow-[0_0_10px_#fcd34d] transition-all'
                      : 'w-3.5 h-3.5 rounded-full bg-purple-400 shadow-[0_0_10px_#a855f7] transition-all'
                    : 'w-3.5 h-3.5 rounded-full border border-purple-400/50 bg-midnight transition-all'
                }
              />
            ))}
          </div>
          <p
            role="alert"
            className={`min-h-[16px] text-[11px] font-medium mt-1 transition-colors duration-200 ${
              errorMsg
                ? 'text-rose-300'
                : selectedProfile
                  ? 'text-amber-300'
                  : 'text-purple-300/70'
            }`}
          >
            {errorMsg ||
              (!selectedProfile
                ? 'Select a staff member above to enter PIN'
                : isOwnerSelected
                  ? `Enter 4-digit Owner PIN (Demo PIN: ${OWNER_DEMO_PIN})`
                  : 'Enter 4-digit Staff PIN (1234)')}
          </p>
        </div>

        {/* Numeric Keypad (Dimmed & Disabled Until Profile Dialed In) */}
        <div
          aria-disabled={!selectedProfile}
          className={`grid grid-cols-3 gap-2 max-w-[270px] mx-auto transition-opacity duration-200 ${
            selectedProfile ? 'opacity-100' : 'opacity-35 pointer-events-none select-none'
          }`}
        >
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button
              key={digit}
              type="button"
              disabled={!selectedProfile}
              onClick={() => handleDigit(digit)}
              className="py-2.5 rounded-2xl bg-plum/90 hover:bg-velvet active:scale-95 border border-purple-500/25 font-display font-bold text-base text-white transition-all disabled:cursor-not-allowed"
            >
              {digit}
            </button>
          ))}
          <button
            type="button"
            disabled={!selectedProfile}
            onClick={() => {
              setPin('');
              setErrorMsg('');
            }}
            className="py-2.5 rounded-2xl bg-plum/60 hover:bg-velvet border border-purple-500/20 text-xs font-bold text-purple-300 disabled:cursor-not-allowed"
          >
            Clear
          </button>
          <button
            type="button"
            disabled={!selectedProfile}
            onClick={() => handleDigit('0')}
            className="py-2.5 rounded-2xl bg-plum/90 hover:bg-velvet active:scale-95 border border-purple-500/25 font-display font-bold text-base text-white transition-all disabled:cursor-not-allowed"
          >
            0
          </button>
          <button
            type="button"
            disabled={!selectedProfile}
            onClick={() => setPin((prev) => prev.slice(0, -1))}
            className="py-2.5 rounded-2xl bg-plum/60 hover:bg-velvet border border-purple-500/20 text-xs font-bold text-purple-300 disabled:cursor-not-allowed"
          >
            Del
          </button>
        </div>
      </div>

      {/* Pitch Bypass CTA */}
      <div className="pt-1.5">
        <button
          type="button"
          disabled={!selectedProfile}
          onClick={() => {
            if (!selectedProfile) return;
            onUnlock(selectedProfile.name, { isOwner: selectedProfile.isOwner });
          }}
          className={`w-full py-3 rounded-2xl font-display font-bold text-sm tracking-wide transition-all ${
            !selectedProfile
              ? 'bg-plum/70 border border-purple-500/20 text-purple-300/45 cursor-not-allowed'
              : isOwnerSelected
                ? 'bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-500 text-midnight hover:brightness-110 active:scale-[0.99] shadow-[0_6px_24px_rgba(245,158,11,0.38)]'
                : 'bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-600 hover:brightness-110 active:scale-[0.99] text-white violet-glow-btn'
          }`}
        >
          {!selectedProfile
            ? 'Roll Wheel Above to Select Role'
            : isOwnerSelected
              ? 'Owner Command — Instant Pitch Bypass'
              : 'Demo Server — Instant Pitch Bypass'}
        </button>
      </div>
    </div>
  );
}
