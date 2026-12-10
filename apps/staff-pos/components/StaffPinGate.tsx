'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { NIX_CAT_EMBLEM } from '@nix/ui';
import { OWNER_DEMO_PIN, OWNER_VALID_PINS } from './OwnerPinModal';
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
  { kind: 'owner', id: 'owner', name: 'Owner / GM (Management)', isOwner: true },
] as const;

const ITEM_HEIGHT = 40;
const STAFF_PIN = '1234';

const WHEEL_FADE_MASK_STYLE = {
  WebkitMaskImage:
    'linear-gradient(to bottom, transparent 0%, black 28%, black 72%, transparent 100%)',
  maskImage:
    'linear-gradient(to bottom, transparent 0%, black 28%, black 72%, transparent 100%)',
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
      const isValidPin = isOwnerSelected ? OWNER_VALID_PINS.has(next) : next === expectedPin;
      if (isValidPin) {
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

  const isSelected = Boolean(selectedProfile);

  return (
    <div className="relative z-10 flex-1 min-h-0 flex flex-col justify-center px-5 py-4 overflow-y-auto no-scrollbar">
      {/* UPPER GROUP: Interpol Brand Lockup + Role Wheel Picker (Centered when idle, glides up smoothly on selection) */}
      <div
        className={`shrink-0 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isSelected ? 'space-y-3' : 'space-y-6'
        }`}
      >
        {/* Top Brand Lockup */}
        <div className="text-center">
          <svg
            className={`mx-auto transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              isSelected ? 'w-10 h-10' : 'w-12 h-12'
            } ${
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

        {/* Tactile Frameless Vertical Wheel / Drum Role Picker */}
        <div>
          <span className="block text-[10px] uppercase tracking-[0.18em] text-purple-300/75 font-bold text-center mb-1.5">
            Select Active Role
          </span>

          {/* Frameless iOS-Style 3D Perspective Vertical Scroll-Snap Drum Picker */}
          <div
            role="listbox"
            aria-label="Select active staff or owner role"
            aria-activedescendant={`role-wheel-slot-${activeSlot.id}`}
            tabIndex={0}
            onKeyDown={handleWheelKeyDown}
            className="h-[108px] w-full max-w-[300px] mx-auto relative overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400/70 rounded-xl"
          >
            {/* Centered Active Slot Glass Highlight Pill */}
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-x-1 top-1/2 -translate-y-1/2 h-[40px] rounded-xl border-y transition-all duration-200 z-10 flex items-center justify-end pr-3 ${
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
              {/* Top 34px spacer so 40px Slot 0 starts dead-center inside 108px viewport */}
              <div className="h-[34px] shrink-0" aria-hidden="true" />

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
                    className="h-[40px] w-full shrink-0 snap-center flex items-center justify-center gap-2 px-4 cursor-pointer select-none focus:outline-none"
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

              {/* Bottom 34px spacer so last 40px slot centers cleanly */}
              <div className="h-[34px] shrink-0" aria-hidden="true" />
            </div>
          </div>
        </div>
      </div>

      {/* COORDINATED SLIDE-UP PIN SECTION (Completely collapsed/hidden until a staff profile is selected) */}
      <div
        aria-hidden={!isSelected}
        className={`grid transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isSelected
            ? 'grid-rows-[1fr] opacity-100 translate-y-0 mt-2.5 pointer-events-auto'
            : 'grid-rows-[0fr] opacity-0 translate-y-10 mt-0 pointer-events-none'
        }`}
      >
        <div className="overflow-hidden">
          <div className="space-y-3 pt-0.5 pb-1">
            {/* Contextual Shift / Owner Status Card */}
            <div aria-live="polite">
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

            {/* 4-Digit PIN Dots & Active Prompt */}
            <div className="text-center">
              <div
                className="flex items-center justify-center gap-3.5 py-1"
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
                  errorMsg ? 'text-rose-300' : 'text-amber-300'
                }`}
              >
                {errorMsg ||
                  (isOwnerSelected
                    ? `Enter 4-digit Owner PIN (Demo PIN: ${OWNER_DEMO_PIN})`
                    : 'Enter 4-digit Staff PIN (1234)')}
              </p>
            </div>

            {/* Active Numeric Keypad */}
            <div className="grid grid-cols-3 gap-2 max-w-[270px] mx-auto">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  disabled={!isSelected}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => handleDigit(digit)}
                  className="py-2.5 rounded-2xl bg-plum/90 hover:bg-velvet active:scale-95 border border-purple-500/25 font-display font-bold text-base text-white transition-all"
                >
                  {digit}
                </button>
              ))}
              <button
                type="button"
                disabled={!isSelected}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => {
                  setPin('');
                  setErrorMsg('');
                }}
                className="py-2.5 rounded-2xl bg-plum/60 hover:bg-velvet border border-purple-500/20 text-xs font-bold text-purple-300"
              >
                Clear
              </button>
              <button
                type="button"
                disabled={!isSelected}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => handleDigit('0')}
                className="py-2.5 rounded-2xl bg-plum/90 hover:bg-velvet active:scale-95 border border-purple-500/25 font-display font-bold text-base text-white transition-all"
              >
                0
              </button>
              <button
                type="button"
                disabled={!isSelected}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => setPin((prev) => prev.slice(0, -1))}
                className="py-2.5 rounded-2xl bg-plum/60 hover:bg-velvet border border-purple-500/20 text-xs font-bold text-purple-300"
              >
                Del
              </button>
            </div>

            {/* Active Unlock / Instant Pitch Bypass CTA */}
            <div className="pt-1 max-w-[300px] mx-auto">
              <button
                type="button"
                disabled={!isSelected}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => {
                  if (!selectedProfile) return;
                  onUnlock(selectedProfile.name, { isOwner: selectedProfile.isOwner });
                }}
                className={`w-full py-3 rounded-2xl font-display font-bold text-sm tracking-wide transition-all ${
                  isOwnerSelected
                    ? 'bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-500 text-midnight hover:brightness-110 active:scale-[0.99] shadow-[0_6px_24px_rgba(245,158,11,0.38)]'
                    : 'bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-600 hover:brightness-110 active:scale-[0.99] text-white violet-glow-btn'
                }`}
              >
                {isOwnerSelected
                  ? 'Owner Command — Instant Pitch Bypass'
                  : 'Demo Server — Instant Pitch Bypass'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
