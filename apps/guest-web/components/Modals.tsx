'use client';

import { useEffect, useState } from 'react';
import { formatPHP, VENUE_CONFIG } from '@/lib/mock-data';
import { NativeDialog } from './NativeDialog';

/* -------------------------------------------------------------------------- */
/* 1. SECRET STAFF 4-DIGIT PIN DIALOG                                         */
/* -------------------------------------------------------------------------- */
interface StaffPinDialogProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  onInvalidPin: () => void;
}

export function StaffPinDialog({
  open,
  onClose,
  onSuccess,
  onInvalidPin,
}: StaffPinDialogProps) {
  const [pinBuffer, setPinBuffer] = useState('');

  useEffect(() => {
    if (!open) setPinBuffer('');
  }, [open]);

  const pressDigit = (digit: string) => {
    if (pinBuffer.length >= 4) return;
    const next = pinBuffer + digit;
    setPinBuffer(next);

    if (next.length === 4) {
      if (next === VENUE_CONFIG.staffPin) {
        setTimeout(() => {
          setPinBuffer('');
          onSuccess();
        }, 150);
      } else {
        onInvalidPin();
        setTimeout(() => setPinBuffer(''), 300);
      }
    }
  };

  return (
    <NativeDialog open={open} onClose={onClose} ariaLabelledBy="staff-pin-heading">
      <div className="w-full max-w-[330px] rounded-3xl glass-plum p-5 text-center space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <span className="text-[10px] uppercase tracking-widest text-purple-300 font-bold">
            Nix Staff Terminal
          </span>
          <button
            type="button"
            aria-label="Close staff PIN modal"
            onClick={onClose}
            className="text-purple-300/70 hover:text-white p-1"
          >
            <svg
              className="w-4 h-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div>
          <h1 id="staff-pin-heading" className="font-display font-extrabold text-base text-white">
            Enter 4-Digit Venue PIN
          </h1>
          <p className="text-[11px] text-purple-200/70 mt-0.5">
            Door Bouncer &amp; Floor Manager Access
          </p>
        </div>

        {/* 4 PIN Dots */}
        <div className="flex items-center justify-center gap-3 py-1" aria-label="PIN progress">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className={
                i < pinBuffer.length
                  ? 'w-3.5 h-3.5 rounded-full bg-purple-400 shadow-[0_0_8px_#a855f7]'
                  : 'w-3.5 h-3.5 rounded-full border border-purple-400/50 bg-midnight'
              }
            />
          ))}
        </div>

        {/* Compact Numeric Keypad */}
        <div className="grid grid-cols-3 gap-2 text-sm font-display font-bold">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => pressDigit(d)}
              className="py-2.5 rounded-xl bg-midnight/90 hover:bg-velvet border border-purple-500/20 text-white"
            >
              {d}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setPinBuffer('')}
            className="py-2.5 rounded-xl bg-midnight/60 text-purple-300 text-xs"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={() => pressDigit('0')}
            className="py-2.5 rounded-xl bg-midnight/90 hover:bg-velvet border border-purple-500/20 text-white"
          >
            0
          </button>
          <button
            type="button"
            onClick={onSuccess}
            className="py-2.5 rounded-xl bg-purple-600/30 border border-purple-400/40 text-purple-200 text-[10px]"
          >
            1234
          </button>
        </div>

        {/* Pitch Presenter Shortcut */}
        <button
          type="button"
          autoFocus
          onClick={onSuccess}
          className="w-full py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 text-white text-xs font-bold shadow-md"
        >
          Demo Hint: Tap 1234 or Auto-Enter Staff Mode
        </button>
      </div>
    </NativeDialog>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. PAYMONGO COMPLIANCE & MERCHANT POLICIES DIALOG                          */
/* -------------------------------------------------------------------------- */
interface ComplianceDialogProps {
  open: boolean;
  onClose: () => void;
}

export function ComplianceDialog({ open, onClose }: ComplianceDialogProps) {
  return (
    <NativeDialog open={open} onClose={onClose} ariaLabelledBy="compliance-heading">
      <div className="w-full max-h-[82dvh] rounded-3xl glass-plum flex flex-col overflow-hidden shadow-2xl">
        <div className="shrink-0 px-4 py-3 border-b border-purple-500/20 flex items-center justify-between">
          <div>
            <span className="text-[10px] uppercase tracking-wider text-purple-300 font-bold">
              Merchant &amp; Booking Policies
            </span>
            <h1 id="compliance-heading" className="font-display font-extrabold text-sm text-white">
              Interpol Cebu • Nix Platform
            </h1>
          </div>
          <button
            type="button"
            autoFocus
            aria-label="Close policies"
            onClick={onClose}
            className="p-1.5 rounded-full bg-white/5 text-purple-300 hover:text-white"
          >
            <svg
              className="w-4 h-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-4 space-y-3 text-xs text-purple-100/85 leading-relaxed">
          <div className="rounded-2xl bg-midnight/80 border border-purple-500/20 p-3 space-y-1">
            <p className="font-bold text-white">Venue &amp; Merchant Details</p>
            <p>{VENUE_CONFIG.legalEntity}</p>
            <p>{VENUE_CONFIG.address}</p>
            <p>
              Support: {VENUE_CONFIG.supportEmail} • {VENUE_CONFIG.supportPhone}
            </p>
          </div>
          <div>
            <p className="font-bold text-white mb-0.5">1. Currency &amp; Table Deposits (PHP)</p>
            <p>
              All VIP table minimums (₱4,000 – ₱25,000) and escrow lock deposits (₱1,500 – ₱8,000)
              are quoted and settled in Philippine Pesos (PHP) via PayMongo / GCash. Deposits apply
              100% toward your table&apos;s consumable bottle minimum.
            </p>
          </div>
          <div>
            <p className="font-bold text-white mb-0.5">2. Cancellation &amp; No-Show Policy</p>
            <p>
              VIP booths are held until 11:30 PM on the reserved event date. Cancellations made at
              least 24 hours prior convert to a 30-day consumable bar credit. Unclaimed booths after
              11:30 PM forfeit the lock deposit and reopen for walk-in guests.
            </p>
          </div>
          <div>
            <p className="font-bold text-white mb-0.5">3. Privacy &amp; Door Verification</p>
            <p>
              Guest names and mobile numbers are collected solely for SMS VIP QR Pass delivery and
              door entry verification in compliance with the Philippine Data Privacy Act of 2012
              (RA 10173).
            </p>
          </div>
        </div>
      </div>
    </NativeDialog>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. SIMULATED PAYMONGO / GCASH AUTHORIZATION DIALOG                         */
/* -------------------------------------------------------------------------- */
export interface GcashSandboxSession {
  sessionId: string;
  referenceNumber: string;
  totalPhp: number;
  walletTail: string;
}

interface GcashSandboxDialogProps {
  session: GcashSandboxSession | null;
  authorizing: boolean;
  onAuthorize: () => void;
  onCancel: () => void;
}

export function GcashSandboxDialog({
  session,
  authorizing,
  onAuthorize,
  onCancel,
}: GcashSandboxDialogProps) {
  return (
    <NativeDialog
      open={Boolean(session)}
      onClose={onCancel}
      ariaLabelledBy="gcash-sandbox-heading"
    >
      {session && (
        <div className="w-full rounded-3xl bg-white text-zinc-900 overflow-hidden shadow-2xl">
          <div className="bg-[#007DFE] px-4 py-3.5 text-white flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-full bg-white text-[#007DFE] font-extrabold flex items-center justify-center text-xs">
                G
              </div>
              <h1 id="gcash-sandbox-heading" className="font-bold text-sm">
                GCash Express Send
              </h1>
            </div>
            <span className="text-[9px] uppercase tracking-wider bg-white/20 px-2 py-0.5 rounded font-bold">
              PayMongo Sandbox
            </span>
          </div>

          <div className="p-4 space-y-3.5">
            <div className="text-center border-b border-zinc-200 pb-3">
              <p className="text-[11px] text-zinc-500">Merchant</p>
              <p className="font-bold text-sm text-zinc-900">INTERPOL CEBU</p>
              <p className="font-display font-extrabold text-2xl text-[#007DFE] mt-1.5 tabular-nums">
                {formatPHP(session.totalPhp, 2)}
              </p>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-zinc-500">GCash Wallet</span>
                <span className="font-semibold text-zinc-800">•••• {session.walletTail}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Sandbox Balance</span>
                <span className="font-semibold text-emerald-600 tabular-nums">₱50,000.00</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Booking Ref</span>
                <span className="font-mono text-zinc-700">{session.referenceNumber}</span>
              </div>
            </div>

            <div className="pt-1 space-y-2">
              <button
                type="button"
                autoFocus
                disabled={authorizing}
                onClick={onAuthorize}
                className="w-full py-3 rounded-xl bg-[#007DFE] hover:bg-[#006CE0] disabled:opacity-60 text-white font-bold text-sm shadow-md transition-all"
              >
                {authorizing ? 'Confirming Webhook...' : 'Authorize Payment'}
              </button>
              <button
                type="button"
                disabled={authorizing}
                onClick={onCancel}
                className="w-full py-2 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-600 font-semibold text-xs transition-colors"
              >
                Cancel / Simulate Fail
              </button>
            </div>
          </div>
        </div>
      )}
    </NativeDialog>
  );
}
