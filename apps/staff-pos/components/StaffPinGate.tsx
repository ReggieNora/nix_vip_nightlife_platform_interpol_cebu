'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  createNixSupabaseClient,
  usePushNotifications,
  verifyMemberPin,
  type VenueMemberRecord,
} from '@nix/database';
import { useNixSplashActive } from '@nix/ui/splash';
import { NixNotificationToast } from '@nix/ui/pwa';
import { OWNER_DEMO_PIN, OWNER_VALID_PINS } from './OwnerPinModal';
import { type StaffAttendanceRecord, type StaffProfileId } from './staffAttendance';

interface StaffPinGateProps {
  attendanceRecords: Record<StaffProfileId, StaffAttendanceRecord>;
  resetNonce?: number;
  terminalLocked?: boolean;
  activeVenueName?: string | null;
  activeVenueLogoUrl?: string | null;
  isDemoVenue?: boolean;
  venueMembers?: VenueMemberRecord[];
  onOrbClockIn?: (id: StaffProfileId, timestampIso: string) => void;
  onResetMemberPin?: (memberId: string, nextPin: string) => Promise<void>;
  onUnlock: (
    staffName: string,
    options?: { isOwner?: boolean; role?: 'owner' | 'gm' | 'staff'; member?: VenueMemberRecord }
  ) => void;
}

export function StaffPinGate({
  terminalLocked = false,
  activeVenueName = null,
  activeVenueLogoUrl = null,
  isDemoVenue = true,
  venueMembers = [],
  onResetMemberPin,
  onUnlock,
}: StaffPinGateProps) {
  const isSplashActive = useNixSplashActive();
  const staffGatePush = usePushNotifications({ appType: 'staff', staffId: null });

  const [oauthBusy, setOauthBusy] = useState(false);
  const [oauthError, setOauthError] = useState('');

  // Mid-shift PIN Lock & PIN-only Staff Access state
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState('');
  const [pinShakeKey, setPinShakeKey] = useState(0);
  const [resetMode, setResetMode] = useState(false);
  const [resetMemberId, setResetMemberId] = useState<string>('');
  const [resetNewPin, setResetNewPin] = useState('');

  const activeStaffMembers = venueMembers.filter(
    (m) => m.active !== false && m.role !== 'super_admin'
  );

  useEffect(() => {
    setPin('');
    setPinError('');
    setResetMode(false);
  }, [terminalLocked]);

  const handleGoogleSignIn = async () => {
    setOauthError('');
    const supabase = createNixSupabaseClient();
    if (!supabase) {
      setOauthError('Configure Supabase Auth to enable Google Sign-In.');
      return;
    }
    setOauthBusy(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
        },
      });
      if (error) {
        setOauthError(error.message);
      }
    } finally {
      setOauthBusy(false);
    }
  };

  const verifyAndUnlockPin = useCallback(
    async (candidatePin: string) => {
      // 1. Check active venue_members (hashed & scoped to venue_id)
      for (const member of activeStaffMembers) {
        const matched = await verifyMemberPin(candidatePin, member);
        if (matched) {
          void staffGatePush.requestAndSubscribePush({
            appType: 'staff',
            staffId: member.full_name,
          });
          const mappedRole: 'owner' | 'gm' | 'staff' =
            member.role === 'owner'
              ? 'owner'
              : member.role === 'gm' || member.role === 'manager'
                ? 'gm'
                : 'staff';
          onUnlock(member.full_name, {
            isOwner: mappedRole === 'owner' || mappedRole === 'gm',
            role: mappedRole,
            member,
          });
          return true;
        }
      }

      // 2. Owner / GM session unlock PIN (8888 / 0000 / 1234 in demo)
      if (OWNER_VALID_PINS.has(candidatePin)) {
        void staffGatePush.requestAndSubscribePush({
          appType: 'staff',
          staffId: activeVenueName || 'Owner / GM',
        });
        onUnlock(activeVenueName || 'Owner / GM', {
          isOwner: true,
          role: 'owner',
        });
        return true;
      }

      if (candidatePin === '1234') {
        void staffGatePush.requestAndSubscribePush({
          appType: 'staff',
          staffId: 'Marco (VIP Lead)',
        });
        onUnlock('Marco (VIP Lead)', { isOwner: false, role: 'staff' });
        return true;
      }

      return false;
    },
    [activeStaffMembers, activeVenueName, onUnlock, staffGatePush]
  );

  const handlePinDigit = useCallback(
    async (digit: string) => {
      if (pin.length >= 6) return;
      setPinError('');
      const next = pin + digit;
      setPin(next);

      if (next.length >= 4) {
        const ok = await verifyAndUnlockPin(next);
        if (!ok && next.length === 6) {
          setPinShakeKey((k) => k + 1);
          setPinError(`Invalid PIN • Try Staff PIN or ${OWNER_DEMO_PIN}`);
          setTimeout(() => setPin(''), 420);
        }
      }
    },
    [pin, verifyAndUnlockPin]
  );

  const handleManualSubmitPin = async () => {
    if (pin.length < 4) {
      setPinShakeKey((k) => k + 1);
      setPinError('Enter 4 to 6 digits');
      return;
    }
    const ok = await verifyAndUnlockPin(pin);
    if (!ok) {
      setPinShakeKey((k) => k + 1);
      setPinError(`Invalid PIN • Try Staff PIN or ${OWNER_DEMO_PIN}`);
      setTimeout(() => setPin(''), 420);
    }
  };

  return (
    <div className="relative flex-1 min-h-0 flex flex-col items-center justify-between px-5 pt-4 pb-6 overflow-hidden select-none">
      {/* Ambient Obsidian-Violet Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 42%, rgba(124, 58, 237, 0.2) 0%, rgba(17, 9, 34, 0.25) 45%, transparent 74%)',
        }}
      />

      {/* TOP VENUE / NIX HEADER */}
      <header className="relative z-10 shrink-0 flex flex-col items-center text-center pt-3">
        {terminalLocked && !isDemoVenue && activeVenueLogoUrl ? (
          <img
            src={activeVenueLogoUrl}
            alt={activeVenueName || 'Venue'}
            className="max-h-10 max-w-[200px] w-auto object-contain drop-shadow-[0_2px_12px_rgba(7,4,15,0.95)]"
          />
        ) : terminalLocked && !isDemoVenue ? (
          <span className="font-display font-extrabold text-3xl tracking-[0.28em] uppercase text-white drop-shadow-[0_0_18px_rgba(168,85,247,0.7)]">
            NIX
          </span>
        ) : (
          <img
            data-header-logo
            src="/interpol-logo.png"
            alt="Interpol"
            width={220}
            height={98}
            className={`w-44 sm:w-52 h-auto object-contain drop-shadow-[0_2px_12px_rgba(7,4,15,0.95)] ${
              isSplashActive ? 'opacity-0 pointer-events-none' : 'opacity-100'
            }`}
          />
        )}
        <span className="mt-1 text-[10px] font-extrabold uppercase tracking-[0.24em] text-purple-300/75">
          {terminalLocked
            ? `${activeVenueName || 'Terminal'} • Shift Locked`
            : 'VIP Nightlife Operating System'}
        </span>
      </header>

      {/* =================================================================== */}
      {/* VIEW A: INITIAL LOGIN — SINGLE CLEAN GOOGLE OAUTH + DEMO SANDBOX    */}
      {/* =================================================================== */}
      {!terminalLocked ? (
        <div className="relative z-10 flex-1 w-full max-w-[360px] flex flex-col items-center justify-center space-y-6">
          {/* Glowing Center Hero Orb */}
          <button
            type="button"
            disabled={oauthBusy}
            onClick={() => void handleGoogleSignIn()}
            className="group relative w-[216px] h-[216px] rounded-full flex flex-col items-center justify-center text-center p-6 border border-purple-300/45 shadow-[0_0_64px_rgba(139,92,246,0.4),inset_0_2px_22px_rgba(255,255,255,0.2)] hover:brightness-110 active:scale-95 transition-all cursor-pointer disabled:opacity-60"
            style={{
              background:
                'radial-gradient(circle at 50% 28%, rgba(91, 33, 182, 0.92) 0%, rgba(28, 13, 56, 0.96) 64%, rgba(10, 5, 22, 0.99) 100%)',
            }}
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-1.5 rounded-full border border-white/15 group-hover:border-amber-300/45 transition-colors"
            />
            <svg className="w-8 h-8 mb-2" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.9-5.4 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.5 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12z"
              />
            </svg>
            <span className="font-display font-extrabold text-sm tracking-wide uppercase text-white">
              {oauthBusy ? 'Connecting…' : 'Sign in with Google'}
            </span>
            <span className="mt-1 text-[9.5px] font-bold uppercase tracking-[0.18em] text-amber-200/85">
              Owner • GM • Master
            </span>
          </button>

          {oauthError && (
            <p className="text-xs font-semibold text-rose-300 text-center max-w-[300px]">
              {oauthError}
            </p>
          )}

          {/* Quick Demo Sandbox Switcher for Master Testing */}
          <button
            type="button"
            onClick={() =>
              onUnlock('Interpol Demo Owner', { isOwner: true, role: 'owner' })
            }
            className="px-4 py-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-purple-400/25 text-[11px] font-bold uppercase tracking-[0.16em] text-purple-200/80 hover:text-white transition-colors cursor-pointer"
          >
            Enter Demo Sandbox →
          </button>
        </div>
      ) : (
        /* ================================================================= */
        /* VIEW B: MID-SHIFT TERMINAL LOCK — NUMERIC 4-6 DIGIT STAFF/GM PIN   */
        /* ================================================================= */
        <div className="relative z-10 flex-1 w-full max-w-[360px] flex flex-col justify-between py-2">
          <div className="flex flex-col items-center text-center my-2">
            {/* PIN Progress Dots */}
            <div
              key={pinShakeKey}
              className={`mt-2 flex items-center justify-center gap-3 ${
                pinError ? 'pin-shake' : ''
              }`}
            >
              {[0, 1, 2, 3, 4, 5].map((idx) => {
                const filled = idx < pin.length;
                if (idx >= 4 && pin.length <= 4) return null;
                return (
                  <span
                    key={idx}
                    className={`w-3.5 h-3.5 rounded-full transition-all duration-150 ${
                      pinError
                        ? 'bg-rose-500 border border-rose-300 shadow-[0_0_14px_rgba(244,63,94,0.8)]'
                        : filled
                          ? 'bg-amber-300 border border-amber-100 scale-110 shadow-[0_0_16px_rgba(251,191,36,0.8)]'
                          : 'bg-white/[0.06] border border-purple-300/40'
                    }`}
                  />
                );
              })}
            </div>

            <p
              role="alert"
              className={`mt-2.5 min-h-[18px] text-xs font-semibold ${
                pinError ? 'text-rose-300' : 'text-purple-200/75'
              }`}
            >
              {pinError || 'Enter 4–6 digit Staff or Owner PIN to unlock'}
            </p>
          </div>

          {!resetMode ? (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2.5">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                  <button
                    key={digit}
                    type="button"
                    onClick={() => void handlePinDigit(digit)}
                    className="h-14 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] active:scale-95 border border-purple-300/20 font-display font-bold text-xl text-white transition-all cursor-pointer"
                  >
                    {digit}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setPin('');
                    setPinError('');
                  }}
                  className="h-14 rounded-xl bg-white/[0.035] hover:bg-white/[0.08] border border-purple-300/15 text-xs font-extrabold uppercase tracking-wider text-purple-200/80 cursor-pointer"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={() => void handlePinDigit('0')}
                  className="h-14 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] active:scale-95 border border-purple-300/20 font-display font-bold text-xl text-white transition-all cursor-pointer"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={() => void handleManualSubmitPin()}
                  className="h-14 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-300/45 text-xs font-extrabold uppercase tracking-wider text-amber-200 cursor-pointer"
                >
                  Unlock
                </button>
              </div>

              {onResetMemberPin && activeStaffMembers.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setResetMemberId(activeStaffMembers[0]?.id || '');
                    setResetNewPin('');
                    setResetMode(true);
                  }}
                  className="w-full py-1.5 text-[11px] font-semibold text-purple-300/70 hover:text-white transition-colors cursor-pointer"
                >
                  Reset Staff PIN
                </button>
              )}
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-[#120A24]/95 border border-purple-400/30 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                  Reset Staff PIN
                </span>
                <button
                  type="button"
                  onClick={() => setResetMode(false)}
                  className="text-xs font-bold text-purple-200/75 hover:text-white cursor-pointer"
                >
                  Back to Keypad
                </button>
              </div>
              <select
                value={resetMemberId}
                onChange={(e) => setResetMemberId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#080412] border border-purple-400/30 text-xs text-white"
              >
                {activeStaffMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name} ({m.role})
                  </option>
                ))}
              </select>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={resetNewPin}
                onChange={(e) => setResetNewPin(e.target.value.replace(/\D/g, ''))}
                placeholder="New 4–6 digit PIN"
                className="w-full px-3 py-2 rounded-lg bg-[#080412] border border-purple-400/30 text-xs text-white font-mono"
              />
              <button
                type="button"
                disabled={!resetMemberId || resetNewPin.length < 4}
                onClick={async () => {
                  if (!onResetMemberPin || !resetMemberId) return;
                  await onResetMemberPin(resetMemberId, resetNewPin);
                  setResetMode(false);
                  setPinError('Staff PIN updated ✓');
                }}
                className="w-full py-2 rounded-lg bg-amber-500 text-[#140D04] text-xs font-extrabold uppercase tracking-wider cursor-pointer disabled:opacity-50"
              >
                Save New PIN
              </button>
            </div>
          )}
        </div>
      )}

      <NixNotificationToast
        alert={staffGatePush.activeAlert}
        onDismiss={staffGatePush.dismissAlert}
      />
    </div>
  );
}
