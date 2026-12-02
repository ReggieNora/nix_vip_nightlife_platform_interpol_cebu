'use client';

import { useState } from 'react';
import { INTERPOL_CEBU_BRAND, NIX_CAT_EMBLEM } from '@nix/ui';

const STAFF_PROFILES = [
  { id: 'marco', name: 'Marco (VIP Lead)' },
  { id: 'bea', name: 'Bea (Runner)' },
  { id: 'ken', name: 'Ken (Floor)' },
];

const STAFF_PIN = '1234';

interface StaffPinGateProps {
  onUnlock: (staffName: string) => void;
}

export function StaffPinGate({ onUnlock }: StaffPinGateProps) {
  const [selectedStaff, setSelectedStaff] = useState(STAFF_PROFILES[0].name);
  const [pin, setPin] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const handleDigit = (digit: string) => {
    if (pin.length >= 4) return;
    setErrorMsg('');
    const next = pin + digit;
    setPin(next);

    if (next.length === 4) {
      if (next === STAFF_PIN) {
        setTimeout(() => onUnlock(selectedStaff), 120);
      } else {
        setErrorMsg('Invalid PIN — use 1234 or Demo Server below');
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

      {/* Server Profile Pills */}
      <div className="space-y-4 my-auto py-3">
        <div>
          <span className="block text-[10px] uppercase tracking-wider text-purple-300/75 font-bold text-center mb-2">
            Select Active Runner
          </span>
          <div className="flex flex-wrap justify-center gap-1.5" role="group" aria-label="Staff profile">
            {STAFF_PROFILES.map((profile) => {
              const active = selectedStaff === profile.name;
              return (
                <button
                  key={profile.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedStaff(profile.name)}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-all ${
                    active
                      ? 'bg-purple-600/35 border-purple-400 text-white shadow-[0_0_14px_rgba(168,85,247,0.28)]'
                      : 'bg-plum/80 border-purple-500/20 text-purple-300/75 hover:text-white'
                  }`}
                >
                  {profile.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* 4-Digit PIN Dots */}
        <div className="text-center">
          <div className="flex items-center justify-center gap-3.5 py-1.5" aria-label="PIN entry progress">
            {[0, 1, 2, 3].map((i) => (
              <span
                key={i}
                className={
                  i < pin.length
                    ? 'w-3.5 h-3.5 rounded-full bg-purple-400 shadow-[0_0_10px_#a855f7] transition-all'
                    : 'w-3.5 h-3.5 rounded-full border border-purple-400/50 bg-midnight transition-all'
                }
              />
            ))}
          </div>
          <p role="alert" className="min-h-[16px] text-[11px] font-medium text-amber-300 mt-1">
            {errorMsg || 'Enter 4-digit Staff PIN (1234)'}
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
          onClick={() => onUnlock(selectedStaff)}
          className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-600 hover:brightness-110 active:scale-[0.99] text-white font-display font-bold text-sm tracking-wide violet-glow-btn transition-all"
        >
          Demo Server — Instant Pitch Bypass
        </button>
      </div>
    </div>
  );
}
