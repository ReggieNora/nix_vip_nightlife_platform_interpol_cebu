'use client';

import { useState } from 'react';
import { INTERPOL_CEBU_BRAND, NIX_CAT_EMBLEM } from '@nix/ui';
import { OWNER_DEMO_PIN } from './OwnerPinModal';
import {
  evaluateClockInEligibility,
  type StaffAttendanceRecord,
  type StaffProfileId,
} from './staffAttendance';

const STAFF_PROFILES = [
  { id: 'marco' as const, name: 'Marco (VIP Lead)', isOwner: false },
  { id: 'ken' as const, name: 'Ken (Floor)', isOwner: false },
  { id: 'bea' as const, name: 'Bea (Runner)', isOwner: false },
  { id: 'owner' as const, name: 'Owner / GM', isOwner: true },
] as const;

const STAFF_PIN = '1234';

interface StaffPinGateProps {
  attendanceRecords: Record<StaffProfileId, StaffAttendanceRecord>;
  onUnlock: (staffName: string, options?: { isOwner?: boolean }) => void;
}

export function StaffPinGate({ attendanceRecords, onUnlock }: StaffPinGateProps) {
  const [selectedProfileId, setSelectedProfileId] = useState<string>(STAFF_PROFILES[0].id);
  const [pin, setPin] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const activeProfile =
    STAFF_PROFILES.find((p) => p.id === selectedProfileId) || STAFF_PROFILES[0];
  const expectedPin = activeProfile.isOwner ? OWNER_DEMO_PIN : STAFF_PIN;
  const activeAttendance =
    !activeProfile.isOwner ? attendanceRecords[activeProfile.id] : null;
  const activeEligibility = activeAttendance
    ? evaluateClockInEligibility(activeAttendance)
    : null;

  const handleDigit = (digit: string) => {
    if (pin.length >= 4) return;
    setErrorMsg('');
    const next = pin + digit;
    setPin(next);

    if (next.length === 4) {
      if (next === expectedPin) {
        setTimeout(
          () => onUnlock(activeProfile.name, { isOwner: activeProfile.isOwner }),
          120
        );
      } else {
        setErrorMsg(
          activeProfile.isOwner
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
      <div className="text-center pt-2">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-plum border border-purple-400/40 flex items-center justify-center shadow-[0_0_32px_rgba(168,85,247,0.3)]">
          <svg className="w-8 h-8 text-purple-300" viewBox={NIX_CAT_EMBLEM.viewBox} fill="none" aria-hidden="true">
            <path
              d={NIX_CAT_EMBLEM.silhouettePath}
              fill="currentColor"
              stroke={NIX_CAT_EMBLEM.strokeColor}
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            <path d={NIX_CAT_EMBLEM.leftEyePath} fill={NIX_CAT_EMBLEM.eyeDarkFill} />
            <path d={NIX_CAT_EMBLEM.rightEyePath} fill={NIX_CAT_EMBLEM.eyeDarkFill} />
          </svg>
        </div>

        <h1 className="font-display font-extrabold text-xl text-white tracking-wide mt-3">
          Nix Staff BYOD
        </h1>
        <p className="text-[11px] uppercase tracking-[0.26em] text-purple-300/80 font-bold mt-0.5">
          {INTERPOL_CEBU_BRAND.name} • {INTERPOL_CEBU_BRAND.city}
        </p>
      </div>

      {/* Server / Owner Role Pills */}
      <div className="space-y-4 my-auto py-3">
        <div>
          <span className="block text-[10px] uppercase tracking-wider text-purple-300/75 font-bold text-center mb-2">
            Select Active Role
          </span>
          <div className="flex flex-wrap justify-center gap-1.5" role="group" aria-label="Staff or Owner role">
            {STAFF_PROFILES.map((profile) => {
              const active = selectedProfileId === profile.id;
              const rec = !profile.isOwner ? attendanceRecords[profile.id] : null;
              const elig = rec ? evaluateClockInEligibility(rec) : null;
              const isBlocked = Boolean(rec && !rec.clockedIn && elig && !elig.canClockIn);
              const isClockedIn = Boolean(rec?.clockedIn);
              return (
                <button
                  key={profile.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setSelectedProfileId(profile.id);
                    setPin('');
                    setErrorMsg('');
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-all ${
                    active
                      ? profile.isOwner
                        ? 'bg-amber-500/25 border-amber-300 text-amber-100 shadow-[0_0_14px_rgba(245,158,11,0.28)]'
                        : isBlocked
                          ? 'bg-rose-500/25 border-rose-400 text-rose-100 shadow-[0_0_14px_rgba(244,63,94,0.25)]'
                          : 'bg-purple-600/35 border-purple-400 text-white shadow-[0_0_14px_rgba(168,85,247,0.28)]'
                      : profile.isOwner
                        ? 'bg-plum/80 border-amber-400/25 text-amber-200/80 hover:text-amber-100'
                        : isBlocked
                          ? 'bg-plum/80 border-rose-500/30 text-rose-200/80 hover:text-rose-100'
                          : 'bg-plum/80 border-purple-500/20 text-purple-300/75 hover:text-white'
                  }`}
                >
                  {profile.isOwner ? (
                    <svg
                      className="w-3 h-3 text-amber-300"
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
                  ) : (
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isClockedIn
                          ? 'bg-emerald-400'
                          : isBlocked
                            ? 'bg-rose-400'
                            : 'bg-cyan-300'
                      }`}
                    />
                  )}
                  <span>{profile.name}</span>
                </button>
              );
            })}
          </div>

          {/* Live Shift & Geofence Preview for Selected Employee */}
          {activeAttendance && activeEligibility && (
            <div
              className={`mt-2.5 mx-auto max-w-[330px] rounded-xl px-3 py-2 border text-[10px] flex items-center justify-between gap-2 ${
                activeAttendance.clockedIn
                  ? 'bg-emerald-950/35 border-emerald-500/30 text-emerald-200'
                  : activeEligibility.canClockIn
                    ? 'bg-plum/90 border-cyan-400/30 text-cyan-100'
                    : 'bg-rose-950/40 border-rose-500/35 text-rose-200'
              }`}
            >
              <div className="min-w-0">
                <p className="font-bold truncate">
                  Shift: {activeAttendance.shiftWindow}
                </p>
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
          )}
        </div>

        {/* 4-Digit PIN Dots */}
        <div className="text-center">
          <div className="flex items-center justify-center gap-3.5 py-1.5" aria-label="PIN entry progress">
            {[0, 1, 2, 3].map((i) => (
              <span
                key={i}
                className={
                  i < pin.length
                    ? activeProfile.isOwner
                      ? 'w-3.5 h-3.5 rounded-full bg-amber-300 shadow-[0_0_10px_#fcd34d] transition-all'
                      : 'w-3.5 h-3.5 rounded-full bg-purple-400 shadow-[0_0_10px_#a855f7] transition-all'
                    : 'w-3.5 h-3.5 rounded-full border border-purple-400/50 bg-midnight transition-all'
                }
              />
            ))}
          </div>
          <p role="alert" className="min-h-[16px] text-[11px] font-medium text-amber-300 mt-1">
            {errorMsg ||
              (activeProfile.isOwner
                ? `Enter 4-digit Owner PIN (Demo PIN: ${OWNER_DEMO_PIN})`
                : 'Enter 4-digit Staff PIN (1234)')}
          </p>
        </div>

        {/* Numeric Keypad */}
        <div className="grid grid-cols-3 gap-2 max-w-[270px] mx-auto">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button
              key={digit}
              type="button"
              onClick={() => handleDigit(digit)}
              className="py-3 rounded-2xl bg-plum/90 hover:bg-velvet active:scale-95 border border-purple-500/25 font-display font-bold text-base text-white transition-all"
            >
              {digit}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setPin('');
              setErrorMsg('');
            }}
            className="py-3 rounded-2xl bg-plum/60 hover:bg-velvet border border-purple-500/20 text-xs font-bold text-purple-300"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="py-3 rounded-2xl bg-plum/90 hover:bg-velvet active:scale-95 border border-purple-500/25 font-display font-bold text-base text-white transition-all"
          >
            0
          </button>
          <button
            type="button"
            onClick={() => setPin((prev) => prev.slice(0, -1))}
            className="py-3 rounded-2xl bg-plum/60 hover:bg-velvet border border-purple-500/20 text-xs font-bold text-purple-300"
          >
            Del
          </button>
        </div>
      </div>

      {/* Pitch Bypass CTA */}
      <div className="pt-2">
        <button
          type="button"
          onClick={() => onUnlock(activeProfile.name, { isOwner: activeProfile.isOwner })}
          className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-600 hover:brightness-110 active:scale-[0.99] text-white font-display font-bold text-sm tracking-wide violet-glow-btn transition-all"
        >
          {activeProfile.isOwner
            ? 'Owner Command — Instant Pitch Bypass'
            : 'Demo Server — Instant Pitch Bypass'}
        </button>
      </div>
    </div>
  );
}
