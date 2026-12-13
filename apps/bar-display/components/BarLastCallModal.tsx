'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

interface BarLastCallModalProps {
  open: boolean;
  closingLabel: string;
  onClose: () => void;
  onActivateLastCall: (durationMinutes: 15 | 30, authorizedBy: string) => Promise<void>;
}

const VALID_LAST_CALL_PINS: Record<string, { name: string; role: string }> = {
  '0000': { name: 'GM / Owner', role: 'Management' },
  '9999': { name: 'GM / Owner', role: 'Management' },
  '1111': { name: 'Head Bartender', role: 'Bar Lead' },
  '2222': { name: 'Service Well', role: 'Senior Bartender' },
};

const KEYPAD_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['CLR', '0', 'DEL'],
] as const;

export function BarLastCallModal({
  open,
  closingLabel,
  onClose,
  onActivateLastCall,
}: BarLastCallModalProps) {
  const [duration, setDuration] = useState<15 | 30>(30);
  const [pin, setPin] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submittedRef = useRef(false);

  useEffect(() => {
    if (!open) {
      submittedRef.current = false;
      setDuration(30);
      setPin('');
      setErrorMsg('');
      setSubmitting(false);
    }
  }, [open]);

  // Trigger Last Call strictly outside render / state updaters once 4 digits are entered
  useEffect(() => {
    if (!open || pin.length !== 4 || submittedRef.current) return;
    const match = VALID_LAST_CALL_PINS[pin];
    if (!match) {
      setErrorMsg('Invalid PIN — Head Bartender (1111) or GM (0000)');
      setPin('');
      return;
    }

    submittedRef.current = true;
    setSubmitting(true);
    setErrorMsg('');
    void onActivateLastCall(duration, match.name)
      .then(() => {
        onClose();
      })
      .catch(() => {
        submittedRef.current = false;
        setErrorMsg('Could not start Last Call. Please retry.');
        setPin('');
      })
      .finally(() => {
        setSubmitting(false);
      });
  }, [duration, onActivateLastCall, onClose, open, pin]);

  const handleDigit = useCallback(
    (digit: string) => {
      if (submitting || submittedRef.current) return;
      setErrorMsg('');
      if (digit === 'CLR') {
        setPin('');
        return;
      }
      if (digit === 'DEL') {
        setPin((prev) => prev.slice(0, -1));
        return;
      }
      setPin((prev) => (prev.length >= 4 ? prev : prev + digit));
    },
    [submitting]
  );

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (!submitting) onClose();
        return;
      }
      if (submitting) return;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleDigit('DEL');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleDigit, onClose, open, submitting]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bar-last-call-heading"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-sm rounded-3xl bg-gradient-to-b from-[#1B1308] via-[#120B1E] to-[#090512] border border-amber-400/45 shadow-[0_28px_90px_rgba(0,0,0,0.92),0_0_48px_rgba(245,158,11,0.24)] overflow-hidden">
        <div className="px-5 pt-5 pb-3.5 border-b border-amber-400/15 flex items-start justify-between gap-2">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.2em] text-amber-300">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-300 animate-pulse" />
              Trigger Venue Last Call
            </span>
            <h2
              id="bar-last-call-heading"
              className="mt-1 font-display font-extrabold text-lg text-white leading-tight"
            >
              Select Countdown &amp; Confirm PIN
            </h2>
            <p className="text-[11px] text-amber-200/70 mt-0.5">
              Scheduled closing: {closingLabel} • Broadcasts to Staff POS &amp; VIP Guests
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cancel Last Call"
            className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-purple-200 flex items-center justify-center transition-colors cursor-pointer"
          >
            ×
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Duration Selector (15m vs 30m) */}
          <div className="space-y-1.5">
            <span className="block text-[10px] font-bold uppercase tracking-[0.16em] text-amber-200/80">
              Last Call Window
            </span>
            <div className="grid grid-cols-2 gap-2">
              {([15, 30] as const).map((mins) => {
                const active = duration === mins;
                return (
                  <button
                    key={mins}
                    type="button"
                    disabled={submitting}
                    onClick={() => setDuration(mins)}
                    className={`py-2.5 rounded-2xl border font-display font-extrabold text-sm transition-all cursor-pointer ${
                      active
                        ? 'bg-gradient-to-r from-[#C8963E] via-[#E5B869] to-[#B8842E] border-[#F7DC9E] text-[#140D04] shadow-[0_0_20px_rgba(229,184,105,0.38)]'
                        : 'bg-white/[0.04] border-white/[0.1] text-purple-200/85 hover:bg-white/[0.08]'
                    }`}
                  >
                    {mins} Min Countdown
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4-Dot PIN Indicator */}
          <div className="flex flex-col items-center gap-2 pt-1">
            <div className="flex items-center gap-3.5" aria-label={`Entered ${pin.length} of 4 digits`}>
              {[0, 1, 2, 3].map((idx) => {
                const filled = idx < pin.length;
                return (
                  <span
                    key={idx}
                    className={`w-3.5 h-3.5 rounded-full border transition-all duration-150 ${
                      filled
                        ? 'bg-amber-300 border-amber-100 scale-110 shadow-[0_0_12px_rgba(251,191,36,0.8)]'
                        : 'bg-white/[0.05] border-amber-400/40'
                    }`}
                  />
                );
              })}
            </div>
            {errorMsg ? (
              <p role="alert" className="text-[11px] font-semibold text-rose-300 text-center">
                {errorMsg}
              </p>
            ) : (
              <p className="text-[10px] font-semibold text-amber-200/65 text-center">
                Head Bartender PIN: 1111 • GM / Owner PIN: 0000
              </p>
            )}
          </div>

          {/* Touch-Friendly 4-Digit Numeric Keypad */}
          <div className="grid grid-cols-3 gap-2">
            {KEYPAD_ROWS.flat().map((key) => {
              const isUtility = key === 'CLR' || key === 'DEL';
              return (
                <button
                  key={key}
                  type="button"
                  disabled={submitting}
                  onClick={() => handleDigit(key)}
                  className={`h-12 rounded-2xl font-display font-extrabold transition-all active:scale-95 cursor-pointer ${
                    isUtility
                      ? 'bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-xs tracking-wider text-purple-200/80'
                      : 'bg-white/[0.07] hover:bg-amber-500/20 border border-amber-400/25 text-lg text-white'
                  }`}
                >
                  {key}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
