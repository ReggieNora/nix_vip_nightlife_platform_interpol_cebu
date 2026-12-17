'use client';

import { useEffect, useRef, useState } from 'react';
import { INTERPOL_CEBU_BRAND } from '@nix/ui';
import type { VenueMemberRecord } from '@nix/database';

export const OWNER_DEMO_PIN = '0000';
export const OWNER_VALID_PINS = new Set(['0000', '9999', '1942']);

interface OwnerPinModalProps {
  open: boolean;
  gmMembers?: VenueMemberRecord[];
  onClose: () => void;
  onUnlocked: (role?: 'owner' | 'gm', memberName?: string) => void;
}

export function OwnerPinModal({
  open,
  gmMembers = [],
  onClose,
  onUnlocked,
}: OwnerPinModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [pin, setPin] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      setPin('');
      setErrorMsg('');
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };

    dialog.addEventListener('close', handleClose);

    // Fallback light-dismiss where native <dialog closedby="any"> is unsupported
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

  const activeGmPins = gmMembers.filter((m) => m.role === 'gm' && /^\d{6}$/.test(m.pin_code || ''));
  const maxDigits = activeGmPins.length > 0 ? 6 : 4;

  const handleDigit = (digit: string) => {
    if (pin.length >= maxDigits) return;
    setErrorMsg('');
    const next = pin + digit;
    setPin(next);

    if (next.length === 4 && OWNER_VALID_PINS.has(next)) {
      setTimeout(() => {
        onUnlocked('owner');
      }, 120);
      return;
    }

    if (next.length === 6) {
      const matchedGm = activeGmPins.find((m) => m.pin_code === next);
      if (matchedGm) {
        setTimeout(() => {
          onUnlocked('gm', matchedGm.full_name);
        }, 120);
      } else {
        setErrorMsg('Invalid Owner (4-digit) or GM (6-digit) PIN');
        setTimeout(() => setPin(''), 320);
      }
      return;
    }

    if (next.length === 4 && maxDigits === 4 && !OWNER_VALID_PINS.has(next)) {
      setErrorMsg('Invalid Owner PIN — try 0000');
      setTimeout(() => setPin(''), 320);
    }
  };

  // Support keyboard digits / Backspace while open on desktop
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        setPin((prev) => prev.slice(0, -1));
        setErrorMsg('');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="owner-pin-modal-title"
      className="nix-detail-dialog"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="w-full rounded-[2rem] bg-plum/95 border border-purple-400/35 shadow-[0_24px_70px_rgba(0,0,0,0.85),0_0_40px_rgba(168,85,247,0.28)] overflow-hidden">
        {/* Top Bar */}
        <div className="px-5 pt-5 pb-3 flex items-start justify-between gap-3 border-b border-purple-500/15">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-500/25 via-purple-600/35 to-fuchsia-600/30 border border-amber-300/40 flex items-center justify-center shadow-[0_0_20px_rgba(245,158,11,0.22)]">
              <svg
                className="w-5 h-5 text-amber-300"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z"
                />
                <path strokeLinecap="round" strokeLinejoin="round" d="M9.5 12l1.8 1.8 3.5-3.8" />
              </svg>
            </div>
            <div>
              <h2
                id="owner-pin-modal-title"
                className="font-display font-extrabold text-base text-white leading-tight"
              >
                Owner Command Access
              </h2>
              <p className="text-[11px] text-purple-300/75 mt-0.5">
                {INTERPOL_CEBU_BRAND.name} • GM &amp; Venue Owner Only
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="Close Owner PIN modal"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-white/5 hover:bg-white/10 border border-purple-500/20 flex items-center justify-center text-purple-200"
          >
            <svg
              className="w-4 h-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* PIN Dots + Keypad */}
        <div className="p-5 space-y-4">
          <div className="text-center space-y-1.5">
            <div
              className="flex items-center justify-center gap-3 py-1.5"
              aria-label="Owner or GM PIN entry progress"
            >
              {Array.from({ length: maxDigits }).map((_, idx) => (
                <span
                  key={idx}
                  className={
                    idx < pin.length
                      ? 'w-3.5 h-3.5 rounded-full bg-amber-300 shadow-[0_0_12px_rgba(252,211,77,0.85)] transition-all scale-110'
                      : 'w-3.5 h-3.5 rounded-full border border-purple-400/50 bg-midnight transition-all'
                  }
                />
              ))}
            </div>

            <p
              role="alert"
              className={`min-h-[16px] text-xs font-semibold ${
                errorMsg ? 'text-rose-300' : 'text-purple-200/80'
              }`}
            >
              {errorMsg ||
                (maxDigits === 6
                  ? 'Enter 4-digit Owner PIN or 6-digit GM PIN'
                  : 'Enter 4-digit Owner / GM PIN')}
            </p>
            <p className="text-[11px] text-purple-300/50 font-medium">
              Demo PIN: {OWNER_DEMO_PIN}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2 max-w-[270px] mx-auto">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
              <button
                key={digit}
                type="button"
                onClick={() => handleDigit(digit)}
                className="py-3 rounded-2xl bg-midnight/90 hover:bg-velvet active:scale-95 border border-purple-500/25 font-display font-bold text-base text-white transition-all"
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
              className="py-3 rounded-2xl bg-midnight/60 hover:bg-velvet border border-purple-500/20 text-xs font-bold text-purple-300"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => handleDigit('0')}
              className="py-3 rounded-2xl bg-midnight/90 hover:bg-velvet active:scale-95 border border-purple-500/25 font-display font-bold text-base text-white transition-all"
            >
              0
            </button>
            <button
              type="button"
              onClick={() => {
                setPin((prev) => prev.slice(0, -1));
                setErrorMsg('');
              }}
              className="py-3 rounded-2xl bg-midnight/60 hover:bg-velvet border border-purple-500/20 text-xs font-bold text-purple-300"
            >
              Del
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
