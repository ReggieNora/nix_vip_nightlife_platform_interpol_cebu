'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NixBrandLogo } from './NixBrandLogo';
import { useNixSplashActive } from '@nix/ui/splash';
import { NixNotificationToast } from '@nix/ui/pwa';
import {
  createNixSupabaseClient,
  usePushNotifications,
  type VenueMemberRecord,
} from '@nix/database';
import { OWNER_DEMO_PIN, OWNER_VALID_PINS } from './OwnerPinModal';
import {
  evaluateClockInEligibility,
  type StaffAttendanceRecord,
  type StaffProfileId,
} from './staffAttendance';

type AuthStage =
  | 'idle'
  | 'selecting'
  | 'pin'
  | 'clock_in'
  | 'clocked_in_flash'
  | 'authenticated';

const CLOCK_IN_HOLD_MS = 1500;
const HOLD_RING_RADIUS = 102;
const HOLD_RING_CIRCUMFERENCE = 2 * Math.PI * HOLD_RING_RADIUS;

interface OrbStaffProfile {
  id: string;
  staffProfileId?: StaffProfileId;
  shortName: string;
  fullName: string;
  role: string;
  memberRole?: VenueMemberRecord['role'];
  pinCode?: string | null;
  avatarUrl: string | null;
  initials: string;
  accentGradient: string;
  isOwner: boolean;
  isQrScanner?: boolean;
  isSecurity?: boolean;
  floatDurationSec: number;
  floatDelaySec: number;
}

const QR_SCANNER_PROFILE: OrbStaffProfile = {
  id: 'qr-scanner',
  shortName: 'QR Scanner',
  fullName: 'QR Scanner',
  role: 'DOOR',
  avatarUrl: null,
  initials: 'QR',
  accentGradient: 'from-emerald-500 via-teal-500 to-cyan-600',
  isOwner: false,
  isQrScanner: true,
  floatDurationSec: 4.1,
  floatDelaySec: -0.9,
};

const SECURITY_PROFILE: OrbStaffProfile = {
  id: 'security',
  shortName: 'Security',
  fullName: 'Security',
  role: 'SECURITY',
  avatarUrl: null,
  initials: 'SEC',
  accentGradient: 'from-rose-600 via-red-600 to-rose-700',
  isOwner: false,
  isSecurity: true,
  floatDurationSec: 3.9,
  floatDelaySec: -1.4,
};

const DEMO_ORB_STAFF_PROFILES: readonly OrbStaffProfile[] = [
  {
    id: 'marco',
    staffProfileId: 'marco',
    shortName: 'Marco',
    fullName: 'Marco (VIP Lead)',
    role: 'VIP Lead',
    avatarUrl: '/avatars/marco.jpg',
    initials: 'MR',
    accentGradient: 'from-violet-500 via-purple-500 to-fuchsia-500',
    isOwner: false,
    floatDurationSec: 3.8,
    floatDelaySec: 0,
  },
  {
    id: 'ken',
    staffProfileId: 'ken',
    shortName: 'Ken',
    fullName: 'Ken (Floor)',
    role: 'Floor',
    avatarUrl: '/avatars/ken.jpg',
    initials: 'KL',
    accentGradient: 'from-cyan-500 via-sky-500 to-indigo-500',
    isOwner: false,
    floatDurationSec: 4.3,
    floatDelaySec: -0.9,
  },
  {
    id: 'elena',
    staffProfileId: 'elena',
    shortName: 'Elena',
    fullName: 'Elena (VIP Host)',
    role: 'VIP Host',
    avatarUrl: null,
    initials: 'EV',
    accentGradient: 'from-amber-400 via-orange-500 to-rose-500',
    isOwner: false,
    floatDurationSec: 4.1,
    floatDelaySec: -1.7,
  },
  {
    id: 'bea',
    staffProfileId: 'bea',
    shortName: 'Bea',
    fullName: 'Bea (Runner)',
    role: 'Runner',
    avatarUrl: null,
    initials: 'BR',
    accentGradient: 'from-fuchsia-500 via-pink-500 to-rose-500',
    isOwner: false,
    floatDurationSec: 4.5,
    floatDelaySec: -2.4,
  },
  {
    id: 'owner',
    shortName: 'Owner / GM',
    fullName: 'Owner / GM (Management)',
    role: 'Management',
    avatarUrl: null,
    initials: 'GM',
    accentGradient: 'from-amber-400 via-amber-500 to-yellow-600',
    isOwner: true,
    floatDurationSec: 3.9,
    floatDelaySec: -3.1,
  },
] as const;

const OWNER_FALLBACK_PROFILE: OrbStaffProfile = {
  id: 'owner',
  shortName: 'Owner / GM',
  fullName: 'Owner / GM (Management)',
  role: 'Management',
  memberRole: 'owner',
  avatarUrl: null,
  initials: 'OW',
  accentGradient: 'from-amber-400 via-amber-500 to-yellow-600',
  isOwner: true,
  floatDurationSec: 3.9,
  floatDelaySec: 0,
};

const ORBIT_RADIUS_PX = 184;
const STAFF_PIN = '1234';

function buildInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ST';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
}

function wrapAngleDelta(deltaDeg: number): number {
  let d = ((deltaDeg + 180) % 360 + 360) % 360 - 180;
  if (d === -180) d = 180;
  return d;
}

interface StaffPinGateProps {
  attendanceRecords: Record<StaffProfileId, StaffAttendanceRecord>;
  isDemoVenue?: boolean;
  brandMode?: 'interpol' | 'nix';
  venueId?: string;
  venueMembers?: VenueMemberRecord[];
  gmMembers?: VenueMemberRecord[];
  resetNonce?: number;
  onOrbClockIn: (id: StaffProfileId, timestampIso: string) => void;
  onUnlock: (
    staffName: string,
    options?: {
      isOwner?: boolean;
      role?: 'owner' | 'gm' | 'staff';
      isQrScanner?: boolean;
      isSecurity?: boolean;
    }
  ) => void;
}

export function StaffPinGate({
  attendanceRecords,
  isDemoVenue = true,
  brandMode = 'interpol',
  venueId,
  venueMembers = [],
  gmMembers = [],
  resetNonce = 0,
  onOrbClockIn,
  onUnlock,
}: StaffPinGateProps) {
  const isSplashActive = useNixSplashActive();
  const [authStage, setAuthStage] = useState<AuthStage>('idle');
  const [isOrbFlipped, setIsOrbFlipped] = useState(false);
  const orbTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [activeStaffIndex, setActiveStaffIndex] = useState<number>(0);
  const [remoteVenueMembers, setRemoteVenueMembers] = useState<VenueMemberRecord[] | null>(null);

  useEffect(() => {
    if (authStage !== 'idle') {
      setIsOrbFlipped(false);
    }
  }, [authStage]);

  useEffect(() => {
    return () => {
      if (orbTapTimerRef.current) {
        clearTimeout(orbTapTimerRef.current);
        orbTapTimerRef.current = null;
      }
    };
  }, []);

  // Strict venue_id query on public.venue_members for live venues
  useEffect(() => {
    if (isDemoVenue || !venueId) {
      setRemoteVenueMembers(null);
      return;
    }
    let cancelled = false;
    const supabase = createNixSupabaseClient();
    if (!supabase) return;
    void supabase
      .from('venue_members')
      .select('*')
      .eq('venue_id', venueId)
      .eq('active', true)
      .order('created_at', { ascending: true })
      .then(({ data, error }) => {
        if (cancelled || error || !Array.isArray(data)) return;
        setRemoteVenueMembers(
          data.map((r) => ({
            id: String(r.id),
            venue_id: String(r.venue_id),
            user_id: r.user_id ? String(r.user_id) : null,
            email: String(r.email || ''),
            full_name: String(r.full_name || 'Staff'),
            role: (r.role as VenueMemberRecord['role']) || 'server',
            pin_code: r.pin_code ? String(r.pin_code) : null,
            active: r.active !== false,
            is_super_admin: Boolean(r.is_super_admin),
            created_at: r.created_at ? String(r.created_at) : undefined,
          }))
        );
      });
    return () => {
      cancelled = true;
    };
  }, [isDemoVenue, venueId]);

  const effectiveLiveMembers = useMemo(() => {
    if (isDemoVenue) return [];
    const source = remoteVenueMembers ?? venueMembers;
    return source.filter(
      (m) => (!venueId || m.venue_id === venueId) && m.active !== false && m.role !== 'super_admin'
    );
  }, [isDemoVenue, remoteVenueMembers, venueId, venueMembers]);

  const liveNonOwnerStaff = useMemo(
    () => effectiveLiveMembers.filter((m) => m.role !== 'owner'),
    [effectiveLiveMembers]
  );

  const isLiveEmptyRoster = false;

  const orbProfiles: readonly OrbStaffProfile[] = useMemo(() => {
    if (isDemoVenue) {
      return [...DEMO_ORB_STAFF_PROFILES, QR_SCANNER_PROFILE, SECURITY_PROFILE];
    }
    if (liveNonOwnerStaff.length === 0) {
      return [QR_SCANNER_PROFILE, SECURITY_PROFILE, OWNER_FALLBACK_PROFILE];
    }
    const mapped: OrbStaffProfile[] = liveNonOwnerStaff.map((m, idx) => {
      const firstName = m.full_name.trim().split(/\s+/)[0] || m.full_name;
      const isGm = m.role === 'gm';
      const roleLabel = isGm
        ? 'GM'
        : m.role === 'manager'
          ? 'Manager'
          : m.role === 'bartender'
            ? 'Bartender'
            : 'Server';
      return {
        id: m.id,
        shortName: firstName,
        fullName: m.full_name,
        role: roleLabel,
        memberRole: m.role,
        pinCode: m.pin_code ?? '1234',
        avatarUrl: null,
        initials: buildInitials(m.full_name),
        accentGradient: isGm
          ? 'from-amber-400 via-amber-500 to-yellow-600'
          : 'from-violet-500 via-purple-500 to-fuchsia-500',
        isOwner: isGm,
        floatDurationSec: 3.8 + (idx % 4) * 0.25,
        floatDelaySec: -(idx * 0.6),
      };
    });
    mapped.push(QR_SCANNER_PROFILE);
    mapped.push(SECURITY_PROFILE);
    mapped.push(OWNER_FALLBACK_PROFILE);
    return mapped;
  }, [isDemoVenue, liveNonOwnerStaff]);

  const profileCount = Math.max(1, orbProfiles.length);
  const stepDeg = 360 / profileCount;

  const selectedStaffForPush = orbProfiles[activeStaffIndex] ?? orbProfiles[0];
  const staffGatePush = usePushNotifications({
    appType: 'staff',
    staffId: selectedStaffForPush?.fullName ?? null,
  });
  const [isDraggingOrbit, setIsDraggingOrbit] = useState(false);
  const [failedAvatars, setFailedAvatars] = useState<Record<string, true>>({});
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState('');
  const [pinShakeKey, setPinShakeKey] = useState(0);
  const [unlockedName, setUnlockedName] = useState<string>('');
  const [isHoldingClockIn, setIsHoldingClockIn] = useState(false);
  const [clockInProgress, setClockInProgress] = useState(0);
  const [clockedInAtLabel, setClockedInAtLabel] = useState('');

  const orbitStageRef = useRef<HTMLDivElement | null>(null);
  const wheelRingRef = useRef<HTMLDivElement | null>(null);
  const nodeCounterRotRefs = useRef<(HTMLDivElement | null)[]>([]);
  const rotationRef = useRef<number>(0);
  const activeIndexRef = useRef<number>(0);
  const animRafRef = useRef<number | null>(null);
  const dragRafRef = useRef<number | null>(null);
  const holdRafRef = useRef<number | null>(null);
  const holdStartRef = useRef<number | null>(null);
  const holdCompletedRef = useRef(false);
  const wheelCooldownUntilRef = useRef<number>(0);
  const unlockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressBubbleClickUntilRef = useRef<number>(0);

  const dragStateRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    centerX: number;
    centerY: number;
    lastAngleDeg: number;
    pendingAngleDeg: number;
    samples: Array<{ deltaDeg: number; dtMs: number }>;
    lastSampleTime: number;
    moved: boolean;
  } | null>(null);

  const applyWheelRotation = useCallback((deg: number, fireHaptic = false) => {
    rotationRef.current = deg;
    if (wheelRingRef.current) {
      wheelRingRef.current.style.transform = `translate3d(0, 0, 0) rotate(${deg.toFixed(3)}deg)`;
    }
    const counterTransform = `translate3d(0, 0, 0) rotate(${(-deg).toFixed(3)}deg)`;
    const nodes = nodeCounterRotRefs.current;
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      if (node) {
        node.style.transform = counterTransform;
      }
    }

    const raw = Math.round(-deg / stepDeg);
    const nextIdx = ((raw % profileCount) + profileCount) % profileCount;
    if (nextIdx !== activeIndexRef.current) {
      activeIndexRef.current = nextIdx;
      setActiveStaffIndex(nextIdx);
      if (fireHaptic && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(8);
        } catch {
          // Ignore unsupported haptic environments
        }
      }
    }
  }, [profileCount, stepDeg]);

  const stopOrbitAnimation = useCallback(() => {
    if (animRafRef.current !== null) {
      cancelAnimationFrame(animRafRef.current);
      animRafRef.current = null;
    }
    if (dragRafRef.current !== null) {
      cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = null;
    }
  }, []);

  const animateRotationTo = useCallback(
    (targetDeg: number, durationMs = 250) => {
      stopOrbitAnimation();
      const startDeg = rotationRef.current;
      const diff = targetDeg - startDeg;
      if (Math.abs(diff) < 0.05) {
        applyWheelRotation(targetDeg, false);
        return;
      }

      const startTime = performance.now();
      const tick = (now: number) => {
        const elapsed = now - startTime;
        const t = Math.min(1, elapsed / durationMs);
        // Fast cubic-bezier-like ease-out (~250ms) with crisp magnetic settle
        const eased = 1 - Math.pow(1 - t, 3);
        const current = startDeg + diff * eased;
        applyWheelRotation(current, true);
        if (t < 1) {
          animRafRef.current = requestAnimationFrame(tick);
        } else {
          applyWheelRotation(targetDeg, false);
          animRafRef.current = null;
        }
      };

      animRafRef.current = requestAnimationFrame(tick);
    },
    [applyWheelRotation, stopOrbitAnimation]
  );

  const cancelClockInHold = useCallback(() => {
    if (holdRafRef.current !== null) {
      cancelAnimationFrame(holdRafRef.current);
      holdRafRef.current = null;
    }
    holdStartRef.current = null;
    setIsHoldingClockIn(false);
    if (!holdCompletedRef.current) {
      setClockInProgress(0);
    }
  }, []);

  // Reset cleanly back to closed resting Hero Orb whenever resetNonce increments
  useEffect(() => {
    stopOrbitAnimation();
    cancelClockInHold();
    if (unlockTimerRef.current) {
      clearTimeout(unlockTimerRef.current);
      unlockTimerRef.current = null;
    }
    holdCompletedRef.current = false;
    activeIndexRef.current = 0;
    applyWheelRotation(0, false);
    setActiveStaffIndex(0);
    setAuthStage('idle');
    setIsDraggingOrbit(false);
    setPin('');
    setPinError('');
    setUnlockedName('');
    setClockInProgress(0);
  }, [applyWheelRotation, cancelClockInHold, resetNonce, stopOrbitAnimation]);

  // Cleanup animation frames & timers on unmount
  useEffect(() => {
    return () => {
      stopOrbitAnimation();
      if (holdRafRef.current !== null) cancelAnimationFrame(holdRafRef.current);
      if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
    };
  }, [stopOrbitAnimation]);

  const activeIndex = activeStaffIndex < orbProfiles.length ? activeStaffIndex : 0;
  const activeProfile = orbProfiles[activeIndex] ?? orbProfiles[0];
  const isOwnerActive = activeProfile.isOwner;

  const activeStatusLabel = useMemo(() => {
    if (activeProfile.isOwner) return 'COMMAND';
    if (activeProfile.staffProfileId) {
      const rec = attendanceRecords[activeProfile.staffProfileId];
      if (rec) {
        if (rec.clockedIn) return 'ON SHIFT';
        const elig = evaluateClockInEligibility(rec);
        return elig.canClockIn ? 'ON SHIFT' : 'OFF SHIFT';
      }
    }
    return 'ON SHIFT';
  }, [activeProfile, attendanceRecords]);

  // Rotate shortest angular distance so profile `index` lands at 12 o'clock
  const snapToProfileIndex = useCallback(
    (index: number) => {
      const currentPosOfIndex = (index * stepDeg + rotationRef.current) % 360;
      const deltaToTop = wrapAngleDelta(-currentPosOfIndex);
      const targetDeg = rotationRef.current + deltaToTop;
      animateRotationTo(targetDeg, 250);
    },
    [animateRotationTo, stepDeg]
  );

  const scheduleDragFrame = useCallback(() => {
    if (dragRafRef.current !== null) return;
    dragRafRef.current = requestAnimationFrame(() => {
      dragRafRef.current = null;
      const drag = dragStateRef.current;
      if (!drag || !drag.moved) return;
      applyWheelRotation(drag.pendingAngleDeg, true);
    });
  }, [applyWheelRotation]);

  const handleOrbitPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (authStage !== 'selecting') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement)?.closest('[data-center-hero-orb="true"]')) return;

    const centerEl = wheelRingRef.current ?? orbitStageRef.current;
    if (!centerEl) return;
    const rect = centerEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const angleDeg = (Math.atan2(e.clientY - cy, e.clientX - cx) * 180) / Math.PI;

    stopOrbitAnimation();
    dragStateRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      centerX: cx,
      centerY: cy,
      lastAngleDeg: angleDeg,
      pendingAngleDeg: rotationRef.current,
      samples: [],
      lastSampleTime: performance.now(),
      moved: false,
    };

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic capture failures
    }
  };

  const handleOrbitPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const distMoved = Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY);
    if (!drag.moved && distMoved > 7) {
      drag.moved = true;
      setIsDraggingOrbit(true);
    }

    if (!drag.moved) return;

    const angleDeg = (Math.atan2(e.clientY - drag.centerY, e.clientX - drag.centerX) * 180) / Math.PI;
    const deltaDeg = wrapAngleDelta(angleDeg - drag.lastAngleDeg);
    const now = performance.now();
    const dtMs = Math.max(1, now - drag.lastSampleTime);

    drag.lastAngleDeg = angleDeg;
    drag.lastSampleTime = now;
    drag.pendingAngleDeg += deltaDeg;
    drag.samples.push({ deltaDeg, dtMs });
    if (drag.samples.length > 3) {
      drag.samples.shift();
    }

    scheduleDragFrame();
  };

  const handleOrbitPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const { moved, samples, pendingAngleDeg } = drag;
    dragStateRef.current = null;
    if (dragRafRef.current !== null) {
      cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = null;
    }
    setIsDraggingOrbit(false);

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }

    if (moved) {
      suppressBubbleClickUntilRef.current = Date.now() + 220;
      applyWheelRotation(pendingAngleDeg, false);

      // Compute angular velocity from the last 2-3 pointer samples
      let totalDelta = 0;
      let totalDt = 0;
      for (let i = 0; i < samples.length; i++) {
        totalDelta += samples[i].deltaDeg;
        totalDt += samples[i].dtMs;
      }
      const velocity = totalDt > 0 ? totalDelta / totalDt : 0;
      const inertiaDeg = Math.max(-180, Math.min(180, velocity * 140));
      const projectedAngle = rotationRef.current + inertiaDeg;
      const snappedDeg = Math.round(projectedAngle / stepDeg) * stepDeg;
      animateRotationTo(snappedDeg, 250);
    }
  };

  const handleOrbitWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (authStage !== 'selecting') return;
    const dominant = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(dominant) < 18) return;

    const now = Date.now();
    if (now < wheelCooldownUntilRef.current) return;
    wheelCooldownUntilRef.current = now + 240;

    const direction = dominant > 0 ? -1 : 1;
    const currentDetent = Math.round(rotationRef.current / stepDeg) * stepDeg;
    animateRotationTo(currentDetent + direction * stepDeg, 250);
  };

  const handleGoogleOAuthSignIn = async () => {
    const supabase = createNixSupabaseClient();
    if (!supabase) {
      setPinError('Configure Supabase Auth to enable Google OAuth.');
      return;
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
      },
    });
    if (error) {
      setPinError(error.message);
    }
  };

  const handleFrontOrbClick = () => {
    if (isClockInReady) return;
    if (authStage === 'idle') {
      if (orbTapTimerRef.current) {
        clearTimeout(orbTapTimerRef.current);
        orbTapTimerRef.current = null;
        setIsOrbFlipped(true);
        return;
      }
      orbTapTimerRef.current = setTimeout(() => {
        orbTapTimerRef.current = null;
        handleCenterOrbPress();
      }, 220);
      return;
    }
    handleCenterOrbPress();
  };

  const handleBackOrbClick = () => {
    if (authStage !== 'idle' || !isOrbFlipped) return;
    if (orbTapTimerRef.current) {
      clearTimeout(orbTapTimerRef.current);
      orbTapTimerRef.current = null;
      setIsOrbFlipped(false);
      return;
    }
    orbTapTimerRef.current = setTimeout(() => {
      orbTapTimerRef.current = null;
      void handleGoogleOAuthSignIn();
    }, 220);
  };

  const handleCenterOrbPress = () => {
    if (authStage === 'idle') {
      if (isLiveEmptyRoster) {
        setPin('');
        setPinError('');
        setAuthStage('pin');
        return;
      }
      setAuthStage('selecting');
      return;
    }
    if (authStage === 'selecting') {
      if (activeProfile?.isQrScanner) {
        onUnlock('QR Scanner', { isOwner: false, isQrScanner: true });
        return;
      }
      if (activeProfile?.isSecurity) {
        onUnlock('Security', { isOwner: false, isSecurity: true });
        return;
      }
      setPin('');
      setPinError('');
      setAuthStage('pin');
    }
  };

  const activeGmPins = useMemo(() => {
    const combined = [...effectiveLiveMembers, ...gmMembers];
    const seen = new Set<string>();
    return combined.filter((m) => {
      if (m.role !== 'gm' || !/^\d{6}$/.test(m.pin_code || '')) return false;
      if (seen.has(m.id)) return false;
      seen.add(m.id);
      return true;
    });
  }, [effectiveLiveMembers, gmMembers]);

  const handlePinDigit = useCallback(
    (digit: string) => {
      if (authStage !== 'pin') return;
      const allowSixDigits = activeProfile.isOwner && activeGmPins.length > 0;
      const maxLen = allowSixDigits ? 6 : 4;
      if (pin.length >= maxLen) return;

      setPinError('');
      const next = pin + digit;
      setPin(next);

      // 4-digit Owner PIN or regular Staff PIN
      if (next.length === 4) {
        if (activeProfile.isOwner && activeProfile.memberRole !== 'gm') {
          if (OWNER_VALID_PINS.has(next)) {
            setUnlockedName(activeProfile.shortName);
            void staffGatePush.requestAndSubscribePush({
              appType: 'staff',
              staffId: activeProfile.fullName,
            });
            setAuthStage('authenticated');
            if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
            unlockTimerRef.current = setTimeout(() => {
              onUnlock(activeProfile.fullName, { isOwner: true, role: 'owner' });
            }, 760);
            return;
          }
          if (!allowSixDigits) {
            setPinShakeKey((k) => k + 1);
            setPinError(`Invalid Owner PIN • Try ${OWNER_DEMO_PIN}`);
            setTimeout(() => setPin(''), 420);
          }
          return;
        }

        const expectedStaffPin = activeProfile.pinCode || STAFF_PIN;
        if (activeProfile.memberRole !== 'gm' && next === expectedStaffPin) {
          setUnlockedName(activeProfile.shortName);
          const targetFullName = activeProfile.fullName;
          void staffGatePush.requestAndSubscribePush({
            appType: 'staff',
            staffId: targetFullName,
          });
          const activeAttendance = activeProfile.staffProfileId
            ? attendanceRecords[activeProfile.staffProfileId]
            : null;
          const alreadyClockedIn = Boolean(activeAttendance?.clockedIn);

          if (!alreadyClockedIn && activeProfile.staffProfileId) {
            holdCompletedRef.current = false;
            setClockInProgress(0);
            setIsHoldingClockIn(false);
            setAuthStage('clock_in');
          } else {
            setAuthStage('authenticated');
            if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
            unlockTimerRef.current = setTimeout(() => {
              onUnlock(targetFullName, { isOwner: false, role: 'staff' });
            }, 760);
          }
        } else {
          setPinShakeKey((k) => k + 1);
          setPinError(`Invalid PIN • Try ${STAFF_PIN}`);
          setTimeout(() => setPin(''), 420);
        }
        return;
      }

      // 6-digit GM PIN
      if (next.length === 6 && activeProfile.isOwner) {
        const matchedGm = activeGmPins.find((m) => m.pin_code === next);
        if (matchedGm) {
          setUnlockedName(matchedGm.full_name);
          void staffGatePush.requestAndSubscribePush({
            appType: 'staff',
            staffId: matchedGm.full_name,
          });
          setAuthStage('authenticated');
          if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
          unlockTimerRef.current = setTimeout(() => {
            onUnlock(matchedGm.full_name, { isOwner: true, role: 'gm' });
          }, 760);
        } else {
          setPinShakeKey((k) => k + 1);
          setPinError('Invalid Owner (4-digit) or GM (6-digit) PIN');
          setTimeout(() => setPin(''), 420);
        }
      }
    },
    [activeGmPins, activeProfile, attendanceRecords, authStage, onUnlock, pin, staffGatePush]
  );

  // Tactile 1.5-second Press-and-Hold Clock-In gesture handlers
  const handleClockInHoldStart = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (authStage !== 'clock_in') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    holdCompletedRef.current = false;
    setIsHoldingClockIn(true);
    holdStartRef.current = performance.now();

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic capture failures
    }

    const tick = (now: number) => {
      if (holdStartRef.current === null) return;
      const elapsed = now - holdStartRef.current;
      const progress = Math.min(1, elapsed / CLOCK_IN_HOLD_MS);
      setClockInProgress(progress);

      if (progress >= 1) {
        holdCompletedRef.current = true;
        holdRafRef.current = null;
        holdStartRef.current = null;
        setIsHoldingClockIn(false);

        const now = new Date();
        const nowIso = now.toISOString();
        setClockedInAtLabel(
          now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
        );
        if (activeProfile.staffProfileId) {
          onOrbClockIn(activeProfile.staffProfileId, nowIso);
        }
        setAuthStage('clocked_in_flash');

        const targetFullName = activeProfile.fullName;
        if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
        unlockTimerRef.current = setTimeout(() => {
          onUnlock(targetFullName, { isOwner: false });
        }, 900);
        return;
      }

      holdRafRef.current = requestAnimationFrame(tick);
    };

    holdRafRef.current = requestAnimationFrame(tick);
  };

  const handleClockInHoldEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (authStage !== 'clock_in') return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    if (!holdCompletedRef.current) {
      cancelClockInHold();
    }
  };

  // Keyboard support for PIN pad (0-9, Backspace, Escape) and orbital arrow keys
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (authStage === 'pin') {
        if (e.key >= '0' && e.key <= '9') {
          e.preventDefault();
          handlePinDigit(e.key);
        } else if (e.key === 'Backspace') {
          e.preventDefault();
          setPin((prev) => prev.slice(0, -1));
          setPinError('');
        } else if (e.key === 'Escape') {
          e.preventDefault();
          setPin('');
          setPinError('');
          setAuthStage('selecting');
        }
        return;
      }

      if (authStage === 'selecting') {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          const currentDetent = Math.round(rotationRef.current / stepDeg) * stepDeg;
          animateRotationTo(currentDetent - stepDeg, 320);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          const currentDetent = Math.round(rotationRef.current / stepDeg) * stepDeg;
          animateRotationTo(currentDetent + stepDeg, 320);
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setPin('');
          setPinError('');
          setAuthStage('pin');
        } else if (e.key === 'Escape') {
          e.preventDefault();
          setAuthStage('idle');
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [animateRotationTo, authStage, handlePinDigit]);

  const markAvatarFailed = (id: string) => {
    setFailedAvatars((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
  };

  const renderRoleIcon = (profile: OrbStaffProfile, iconClassName: string) => {
    if (profile.isSecurity) {
      return (
        <svg
          className={iconClassName}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        </svg>
      );
    }
    if (profile.isQrScanner) {
      return (
        <svg
          className={iconClassName}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <rect x="3" y="3" width="7" height="7" rx="1" />
          <rect x="14" y="3" width="7" height="7" rx="1" />
          <rect x="3" y="14" width="7" height="7" rx="1" />
          <path d="M14 14h3v3h-3zM20 14v3h-1M14 20h3M20 20h1" />
        </svg>
      );
    }
    if (profile.isOwner) {
      return (
        <svg
          className={iconClassName}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z"
          />
        </svg>
      );
    }
    return null;
  };

  const renderProfileAvatar = (profile: OrbStaffProfile, sizeClass: string, textClass: string) => {
    if (profile.isSecurity || profile.isQrScanner) {
      return (
        <span
          className={`${sizeClass} rounded-full bg-gradient-to-br ${profile.accentGradient} flex items-center justify-center text-white shadow-inner`}
        >
          {renderRoleIcon(profile, 'w-6 h-6 text-white')}
        </span>
      );
    }
    const showPhoto = Boolean(profile.avatarUrl && !failedAvatars[profile.id]);
    if (showPhoto && profile.avatarUrl) {
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={profile.avatarUrl}
          alt={profile.shortName}
          onError={() => markAvatarFailed(profile.id)}
          className={`${sizeClass} rounded-full object-cover shrink-0`}
        />
      );
    }

    if (profile.isOwner) {
      return (
        <span
          className={`${sizeClass} rounded-full bg-gradient-to-br from-amber-400 via-amber-500 to-yellow-600 flex items-center justify-center shrink-0 text-midnight shadow-inner`}
        >
          {renderRoleIcon(profile, 'w-1/2 h-1/2')}
        </span>
      );
    }

    return (
      <span
        className={`${sizeClass} rounded-full bg-gradient-to-br ${profile.accentGradient} flex items-center justify-center shrink-0 font-display font-extrabold text-white ${textClass}`}
      >
        {profile.initials}
      </span>
    );
  };

  const bubblesBloomed = authStage === 'selecting' || authStage === 'pin';
  const isClockInReady = authStage === 'clock_in';
  const isClockedInFlash = authStage === 'clocked_in_flash';
  const isAuthenticatedFlash = authStage === 'authenticated';
  const isSuccessFlash = isAuthenticatedFlash || isClockedInFlash;
  const clockInDashOffset = HOLD_RING_CIRCUMFERENCE * (1 - clockInProgress);

  return (
    <div className="relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden select-none touch-manipulation">
      {/* =================================================================== */}
      {/* MINIMAL SEAMLESS INTERPOL STAFF HEADER                              */}
      {/* =================================================================== */}
      <header className="relative z-20 shrink-0 bg-transparent overflow-visible px-4 pt-5 pb-2 min-h-[136px]">
        <div className="relative flex items-center justify-center overflow-visible min-h-[116px]">
          <div
            className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-visible"
            aria-hidden="true"
          >
            <div
              className={`pointer-events-none absolute w-56 h-56 rounded-full transition-all duration-500 ${
                bubblesBloomed && isOwnerActive
                  ? 'bg-[radial-gradient(circle,rgba(245,158,11,0.22)_0%,rgba(180,83,9,0.08)_42%,transparent_68%)]'
                  : 'bg-[radial-gradient(circle,rgba(168,85,247,0.20)_0%,rgba(88,28,135,0.07)_42%,transparent_68%)]'
              }`}
            />
          </div>

          <div
            className="relative z-10 flex flex-col items-center justify-center text-center"
            style={{ transform: 'translateZ(0)', willChange: 'opacity' }}
          >
            <h1 className="leading-none flex items-center justify-center">
              {brandMode === 'nix' ? (
                <div
                  data-header-logo
                  style={{ transform: 'translateZ(0)', willChange: 'opacity' }}
                  className={isSplashActive ? 'opacity-0 pointer-events-none' : 'opacity-100'}
                >
                  <NixBrandLogo variant="login" />
                </div>
              ) : (
                <img
                  data-header-logo
                  src="/interpol-logo.png"
                  alt="Interpol"
                  width={224}
                  height={102}
                  loading="eager"
                  decoding="sync"
                  style={{ transform: 'translateZ(0)', willChange: 'opacity' }}
                  className={`w-48 sm:w-56 h-auto object-contain drop-shadow-[0_2px_14px_rgba(7,4,15,0.95)] ${
                    isSplashActive ? 'opacity-0 pointer-events-none' : 'opacity-100'
                  }`}
                />
              )}
            </h1>
          </div>
        </div>
      </header>

      {/* =================================================================== */}
      {/* FREE-FLOATING SINGLE-ORB LOGIN STAGE (ZERO ORBITAL TRACK LINES)     */}
      {/* =================================================================== */}
      <div
        ref={orbitStageRef}
        onClick={() => {
          if (authStage === 'idle' && isOrbFlipped) {
            if (orbTapTimerRef.current) {
              clearTimeout(orbTapTimerRef.current);
              orbTapTimerRef.current = null;
            }
            setIsOrbFlipped(false);
          }
        }}
        onPointerDown={handleOrbitPointerDown}
        onPointerMove={handleOrbitPointerMove}
        onPointerUp={handleOrbitPointerEnd}
        onPointerCancel={handleOrbitPointerEnd}
        onWheel={handleOrbitWheel}
        style={{
          touchAction: 'none',
          userSelect: 'none',
          WebkitUserSelect: 'none',
        }}
        className={`relative flex-1 min-h-0 flex items-center justify-center overflow-visible pb-12 select-none ${
          authStage === 'selecting'
            ? isDraggingOrbit
              ? 'cursor-grabbing'
              : 'cursor-grab'
            : ''
        }`}
      >
        {/* STRICT 1:1 SQUARE STAGE ANCHOR (Center (0,0) Shared Identically by Orbit Ring & Center Orb) */}
        <div className="relative w-[368px] aspect-square flex items-center justify-center">
          {/* STATIC NON-ROTATING AMBIENT GLOW LAYER (GPU-Friendly — Never Re-Rasterized During Drag) */}
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute w-[368px] aspect-square rounded-full blur-2xl transition-opacity duration-500 ${
              bubblesBloomed ? 'opacity-100' : 'opacity-0'
            } bg-[radial-gradient(circle,rgba(168,85,247,0.16)_0%,rgba(251,191,36,0.08)_46%,transparent_72%)]`}
          />

          {/* GPU-COMPOSITED STRICT 1:1 SQUARE ROTATING ORBITAL RING (Zero React Re-Renders on Drag) */}
          <div
            ref={wheelRingRef}
            aria-hidden={!bubblesBloomed}
            style={{
              transform: `translate3d(0, 0, 0) rotate(${rotationRef.current.toFixed(3)}deg)`,
              willChange: 'transform',
            }}
            className={`pointer-events-none absolute inset-0 w-full aspect-square ${
              bubblesBloomed ? 'z-10' : 'z-0'
            }`}
          >
            {orbProfiles.map((profile, idx) => {
              const staticAngleRad = ((idx * stepDeg - 90) * Math.PI) / 180;
              const x = Math.cos(staticAngleRad) * ORBIT_RADIUS_PX;
              const y = Math.sin(staticAngleRad) * ORBIT_RADIUS_PX;
              const isActive = idx === activeIndex;

              const tx = bubblesBloomed ? x : 0;
              const ty = bubblesBloomed ? y : 0;
              const scale = bubblesBloomed ? (isActive ? 1.12 : 0.92) : 0;
              const opacity = bubblesBloomed ? (isActive ? 1 : 0.84) : 0;

              return (
                <div
                  key={profile.id}
                  style={{
                    left: '50%',
                    top: '50%',
                    transform: `translate3d(calc(-50% + ${tx.toFixed(1)}px), calc(-50% + ${ty.toFixed(1)}px), 0) scale(${scale.toFixed(3)})`,
                    opacity,
                    transition: isDraggingOrbit
                      ? 'none'
                      : bubblesBloomed
                        ? `transform 380ms cubic-bezier(0.34, 1.56, 0.64, 1) ${idx * 20}ms, opacity 260ms ease ${idx * 16}ms`
                        : 'transform 320ms cubic-bezier(0.32, 0.72, 0, 1), opacity 220ms ease',
                    willChange: 'transform, opacity',
                  }}
                  className={`absolute w-16 h-16 flex items-center justify-center ${
                    isActive ? 'z-20' : 'z-10'
                  }`}
                >
                  {/* Counter-Rotated Node Wrapper Anchored Strictly to Avatar Center (64x64) */}
                  <div
                    ref={(el) => {
                      nodeCounterRotRefs.current[idx] = el;
                    }}
                    style={{
                      transform: `translate3d(0, 0, 0) rotate(${(-rotationRef.current).toFixed(3)}deg)`,
                      willChange: 'transform',
                    }}
                    className="w-16 h-16 flex items-center justify-center"
                  >
                    <div
                      className={`w-16 h-16 flex items-center justify-center ${
                        bubblesBloomed && !isDraggingOrbit ? 'staff-bubble-float' : ''
                      }`}
                      style={{
                        animationDuration: `${profile.floatDurationSec}s`,
                        animationDelay: `${profile.floatDelaySec}s`,
                      }}
                    >
                      <button
                        type="button"
                        tabIndex={authStage === 'selecting' ? 0 : -1}
                        aria-label={`Select ${profile.shortName}, ${profile.role}`}
                        aria-pressed={isActive}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (Date.now() < suppressBubbleClickUntilRef.current) return;
                          if (authStage !== 'selecting') return;
                          if (isActive) {
                            if (profile.isQrScanner) {
                              onUnlock('QR Scanner', { isOwner: false, isQrScanner: true });
                              return;
                            }
                            if (profile.isSecurity) {
                              onUnlock('Security', { isOwner: false, isSecurity: true });
                              return;
                            }
                            setPin('');
                            setPinError('');
                            setAuthStage('pin');
                          } else {
                            snapToProfileIndex(idx);
                          }
                        }}
                        className={`pointer-events-auto group relative w-16 h-16 rounded-full flex items-center justify-center focus:outline-none cursor-pointer ${
                          bubblesBloomed ? '' : 'pointer-events-none'
                        }`}
                      >
                        <div
                          className={`relative p-1 rounded-full ${
                            isDraggingOrbit ? '' : 'transition-colors duration-200'
                          } ${
                            isActive
                              ? 'bg-amber-400/20 ring-2 ring-amber-300/90'
                              : 'bg-[#120926]/90 ring-1 ring-purple-300/30 hover:ring-purple-300/60'
                          }`}
                        >
                          {renderProfileAvatar(profile, 'w-12 h-12', 'text-sm')}
                          {!profile.isOwner && (
                            <span
                              aria-hidden="true"
                              className={`absolute bottom-0.5 right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-[#090512] ${
                                profile.staffProfileId &&
                                attendanceRecords[profile.staffProfileId] &&
                                !attendanceRecords[profile.staffProfileId].clockedIn &&
                                !evaluateClockInEligibility(attendanceRecords[profile.staffProfileId])
                                  .canClockIn
                                  ? 'bg-rose-400'
                                  : 'bg-emerald-400'
                              }`}
                            />
                          )}
                        </div>

                        {/* Label Hung Absolutely Below Avatar Circle So Pivot Stays Centered */}
                        <div
                          style={{
                            top: '100%',
                            marginTop: '6px',
                            left: '50%',
                            transform: 'translateX(-50%)',
                          }}
                          className="pointer-events-none absolute px-2 py-0.5 rounded-full bg-[#090512]/90 text-center leading-tight"
                        >
                          <span
                            className={`block text-[10.5px] font-display font-extrabold whitespace-nowrap ${
                              isActive
                                ? 'text-amber-100'
                                : 'text-purple-100/85 group-hover:text-white'
                            }`}
                          >
                            {profile.shortName}
                          </span>
                          <span
                            className={`block text-[8.5px] font-semibold uppercase tracking-wider whitespace-nowrap ${
                              isActive ? 'text-amber-300/90' : 'text-purple-300/60'
                            }`}
                          >
                            {profile.role}
                          </span>
                        </div>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* ================================================================= */}
          {/* CENTER NIX HERO ORB (z-20) — RESTING -> PROFILE -> CLOCK IN/MORPH */}
          {/* ================================================================= */}
        <div className="relative z-20 flex flex-col items-center justify-center">
          <div className="relative flex items-center justify-center">
            {/* Dynamic Outer Ambient Halos */}
            {isSuccessFlash ? (
              <>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute w-48 h-48 rounded-full border-2 border-emerald-400/85 shadow-[0_0_46px_rgba(52,211,153,0.52)] emerald-sonar-ring"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute w-48 h-48 rounded-full border border-amber-300/75 emerald-sonar-ring"
                  style={{ animationDelay: '0.35s' }}
                />
              </>
            ) : isClockInReady ? (
              <>
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute w-[228px] h-[228px] rounded-full blur-md transition-all duration-300 ${
                    isHoldingClockIn
                      ? 'bg-[radial-gradient(circle,rgba(251,191,36,0.36)_0%,rgba(168,85,247,0.14)_52%,transparent_74%)] scale-105'
                      : 'bg-[radial-gradient(circle,rgba(251,191,36,0.18)_0%,rgba(168,85,247,0.12)_52%,transparent_74%)] amber-halo-breathe'
                  }`}
                />
                {/* Glowing Champagne-Amber 1.5s SVG Radial Progress Ring */}
                <svg
                  className="pointer-events-none absolute w-[220px] h-[220px] -rotate-90 z-30 overflow-visible"
                  viewBox="0 0 220 220"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient id="login-clockin-amber" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#fef3c7" />
                      <stop offset="50%" stopColor="#fbbf24" />
                      <stop offset="100%" stopColor="#f59e0b" />
                    </linearGradient>
                  </defs>
                  <circle
                    cx="110"
                    cy="110"
                    r={HOLD_RING_RADIUS}
                    fill="none"
                    stroke="rgba(251, 191, 36, 0.2)"
                    strokeWidth="4"
                  />
                  <circle
                    cx="110"
                    cy="110"
                    r={HOLD_RING_RADIUS}
                    fill="none"
                    stroke="url(#login-clockin-amber)"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray={HOLD_RING_CIRCUMFERENCE}
                    strokeDashoffset={clockInDashOffset}
                    style={{
                      transition: isHoldingClockIn ? 'none' : 'stroke-dashoffset 220ms ease-out',
                      filter: 'drop-shadow(0 0 10px rgba(251, 191, 36, 0.78))',
                    }}
                  />
                </svg>
              </>
            ) : authStage === 'selecting' ? (
              <>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute w-[208px] h-[208px] rounded-full border border-amber-300/45 shadow-[0_0_50px_rgba(251,191,36,0.28)] amber-halo-breathe"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute w-[228px] h-[228px] rounded-full bg-[radial-gradient(circle,rgba(251,191,36,0.16)_0%,rgba(168,85,247,0.1)_50%,transparent_72%)] blur-md amber-halo-breathe"
                />
              </>
            ) : (
              <>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute w-56 h-56 rounded-full bg-purple-500/12 animate-ping"
                  style={{ animationDuration: '3.2s' }}
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute w-[208px] h-[208px] rounded-full border border-purple-400/30 shadow-[0_0_48px_rgba(168,85,247,0.32)]"
                />
              </>
            )}

            {/* Core 192px (w-48 h-48) 3D Flip Interactive Hero Orb */}
            <div
              className="relative z-20 w-48 h-48"
              style={{ perspective: '1000px' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div
                className="relative w-full h-full transition-transform duration-500 ease-out"
                style={{
                  transformStyle: 'preserve-3d',
                  transform:
                    authStage === 'idle' && isOrbFlipped
                      ? 'rotateY(180deg)'
                      : 'rotateY(0deg)',
                }}
              >
                {/* FRONT FACE: Standard Staff / GM / Owner Login Orb */}
                <button
                  type="button"
                  data-center-hero-orb="true"
                  disabled={isSuccessFlash}
                  onClick={handleFrontOrbClick}
                  onPointerDown={
                    isClockInReady
                      ? (e) => {
                          void staffGatePush.requestAndSubscribePush({
                            appType: 'staff',
                            staffId: activeProfile.fullName,
                          });
                          handleClockInHoldStart(e);
                        }
                      : undefined
                  }
                  onPointerUp={isClockInReady ? handleClockInHoldEnd : undefined}
                  onPointerLeave={isClockInReady ? handleClockInHoldEnd : undefined}
                  onPointerCancel={isClockInReady ? handleClockInHoldEnd : undefined}
                  onContextMenu={(e) => e.preventDefault()}
                  style={{
                    touchAction: 'none',
                    userSelect: 'none',
                    backfaceVisibility: 'hidden',
                    WebkitBackfaceVisibility: 'hidden',
                  }}
                  aria-label={
                    authStage === 'idle'
                      ? 'Tap to login, or double-tap for Master or Owner Google Sign In'
                      : authStage === 'selecting'
                        ? `Enter PIN for ${activeProfile.shortName}, ${activeProfile.role}`
                        : isClockInReady
                          ? `Welcome ${activeProfile.shortName}. Press and hold for 1.5 seconds to clock in.`
                          : isClockedInFlash
                            ? 'Clocked in. Ready for service.'
                            : `Unlocked ${unlockedName}`
                  }
                  className={`relative w-48 h-48 rounded-full overflow-hidden flex flex-col items-center justify-center px-4 text-center text-white transition-all duration-300 cursor-pointer select-none ${
                    authStage === 'idle' && isOrbFlipped
                      ? 'pointer-events-none'
                      : 'pointer-events-auto'
                  } ${
                    isClockedInFlash
                      ? 'bg-gradient-to-b from-[#28134d] via-[#1a0d38] to-[#100722] border-2 border-amber-300/80 shadow-[0_0_54px_rgba(251,191,36,0.4),inset_0_2px_20px_rgba(255,255,255,0.24)]'
                      : isAuthenticatedFlash
                        ? 'bg-gradient-to-br from-emerald-500 via-teal-600 to-emerald-700 border-2 border-emerald-300/85 shadow-[0_0_58px_rgba(52,211,153,0.55),inset_0_2px_20px_rgba(255,255,255,0.34)]'
                        : isClockInReady
                        ? isHoldingClockIn
                          ? 'scale-[0.96] bg-gradient-to-br from-amber-500 via-amber-600 to-violet-700 border-2 border-amber-200/85 shadow-[0_0_56px_rgba(251,191,36,0.52),inset_0_2px_20px_rgba(255,255,255,0.3)]'
                          : 'bg-gradient-to-b from-[#28134d] via-[#1a0d38] to-[#100722] border-2 border-amber-300/60 shadow-[0_0_50px_rgba(251,191,36,0.3),inset_0_2px_18px_rgba(255,255,255,0.2)]'
                        : authStage === 'selecting'
                          ? isOwnerActive
                            ? 'active:scale-95 bg-gradient-to-b from-[#2f1a0a] via-[#1f120b] to-[#12091d] border-2 border-amber-300/75 shadow-[0_0_52px_rgba(245,158,11,0.38),inset_0_2px_18px_rgba(255,255,255,0.2)] hover:brightness-110'
                            : 'active:scale-95 bg-gradient-to-b from-[#28134d] via-[#1a0d38] to-[#100722] border-2 border-amber-300/55 shadow-[0_0_50px_rgba(168,85,247,0.4),0_0_26px_rgba(251,191,36,0.22),inset_0_2px_18px_rgba(255,255,255,0.2)] hover:brightness-110'
                          : 'active:scale-95 bg-gradient-to-br from-violet-600 via-purple-600 to-fuchsia-600 border border-purple-200/45 orb-rest-breathe hover:brightness-110'
                  }`}
                >
              {/* Full-Bleed Center Portrait Crossfade + Bottom-to-Top Dark Scrim (Selecting, Clock-In & Clocked-In Modes) */}
              {(authStage === 'selecting' || isClockInReady || isClockedInFlash) && (
                <>
                  {orbProfiles.map((profile) => {
                    const isSelected = profile.id === activeProfile.id;
                    const hasPhoto = Boolean(profile.avatarUrl && !failedAvatars[profile.id]);
                    return (
                      <div
                        key={`center-portrait-${profile.id}`}
                        aria-hidden="true"
                        className={`pointer-events-none absolute inset-0 rounded-full overflow-hidden transition-all duration-300 ease-out ${
                          isSelected ? 'opacity-100 scale-100' : 'opacity-0 scale-105'
                        }`}
                      >
                        {hasPhoto ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={profile.avatarUrl!}
                            alt=""
                            onError={() =>
                              setFailedAvatars((prev) =>
                                prev[profile.id] ? prev : { ...prev, [profile.id]: true }
                              )
                            }
                            className="w-full h-full object-cover object-center"
                          />
                        ) : profile.isQrScanner || profile.isSecurity || profile.isOwner ? (
                          <div
                            className={`w-full h-full bg-gradient-to-br ${profile.accentGradient} flex items-center justify-center pb-7`}
                          >
                            {renderRoleIcon(profile, 'w-20 h-20 text-white opacity-30 select-none')}
                          </div>
                        ) : (
                          <div
                            className={`w-full h-full bg-gradient-to-br ${profile.accentGradient} flex items-center justify-center`}
                          >
                            <span className="font-display font-black text-6xl tracking-tight text-white/25 select-none pb-7">
                              {profile.initials}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-full z-[5]"
                    style={{
                      background:
                        'linear-gradient(to top, rgba(10, 6, 20, 0.92) 0%, rgba(10, 6, 20, 0.55) 55%, transparent 100%)',
                    }}
                  />
                </>
              )}

              {/* Specular Glass Top Highlight */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-[6] bg-[radial-gradient(circle_at_50%_10%,rgba(255,255,255,0.28)_0%,rgba(255,255,255,0.04)_42%,transparent_68%)]"
              />

              {isClockedInFlash ? (
                <div className="relative z-10 w-full h-full flex items-center justify-center px-3 gm-kpi-fade">
                  <span className="font-display font-extrabold text-[15px] tracking-wide leading-tight text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.92)]">
                    Clocked In @{' '}
                    <span className="text-amber-300">
                      {clockedInAtLabel ||
                        new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                    </span>
                  </span>
                </div>
              ) : isAuthenticatedFlash ? (
                <div className="relative z-10 flex flex-col items-center justify-center gap-1.5 gm-kpi-fade">
                  <svg
                    className="w-9 h-9 text-white drop-shadow-sm"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.6"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                  <span className="font-display font-extrabold text-[15px] tracking-wider uppercase leading-tight text-white drop-shadow-sm">
                    UNLOCKED • {unlockedName.toUpperCase()} ✓
                  </span>
                  <span className="text-[9.5px] font-extrabold uppercase tracking-[0.2em] text-white/90">
                    READY FOR SERVICE
                  </span>
                </div>
              ) : isClockInReady ? (
                <div className="relative z-10 w-full h-full flex flex-col items-center justify-end pb-6 gap-1 gm-kpi-fade">
                  <span className="font-display font-extrabold text-[16px] tracking-wide uppercase leading-tight text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
                    WELCOME, {activeProfile.shortName.toUpperCase()}
                  </span>
                  <span className="text-[9.5px] font-extrabold uppercase tracking-[0.16em] text-amber-300 leading-snug max-w-[152px] drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                    {isHoldingClockIn
                      ? `CLOCKING IN • ${Math.round(clockInProgress * 100)}%`
                      : 'PRESS & HOLD TO CLOCK IN'}
                  </span>
                </div>
              ) : authStage === 'selecting' ? (
                <div
                  key={activeProfile.id}
                  className="relative z-10 w-full h-full flex flex-col items-center justify-end pb-5 gap-0.5 gm-kpi-fade"
                >
                  <span className="font-display font-extrabold text-[17px] leading-tight text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)] truncate max-w-[152px]">
                    {activeProfile.shortName}
                  </span>
                  <span className="text-[9.5px] font-extrabold uppercase tracking-[0.16em] text-purple-100/90 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)] truncate max-w-[158px]">
                    {activeProfile.role} • {activeStatusLabel}
                  </span>
                  <span className="mt-1 text-[9.5px] font-extrabold uppercase tracking-[0.18em] text-amber-300 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                    {activeProfile.isQrScanner
                      ? 'TAP TO OPEN SCANNER'
                      : activeProfile.isSecurity
                        ? 'TAP TO OPEN SECURITY'
                        : 'TAP TO ENTER PIN'}
                  </span>
                </div>
              ) : (
                <div className="relative z-10 flex flex-col items-center justify-center gap-1.5">
                  <svg
                    className="w-8 h-8 text-white/95 drop-shadow-sm"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path d="M12 11c0-1.1.9-2 2-2s2 .9 2 2v3a4 4 0 0 1-8 0v-4a6 6 0 0 1 12 0v2" />
                    <path d="M8 11V9a4 4 0 0 1 7.6-1.7" />
                    <path d="M12 14v2" />
                  </svg>
                  <span className="font-display font-extrabold text-[17px] tracking-[0.14em] uppercase leading-none text-white drop-shadow-sm mt-0.5">
                    TAP TO LOGIN
                  </span>
                  <span className="text-[9.5px] font-bold uppercase tracking-[0.18em] text-purple-100/85">
                    STAFF • GM • OWNER
                  </span>
                </div>
              )}
                </button>

                {/* BACK FACE: Master / Owner Google OAuth Sign-In Orb (Revealed on Double-Tap) */}
                <div
                  role="button"
                  tabIndex={authStage === 'idle' && isOrbFlipped ? 0 : -1}
                  aria-hidden={!(authStage === 'idle' && isOrbFlipped)}
                  aria-label="Master or Owner Google Sign In. Tap to sign in with Google, or double-tap to flip back."
                  onClick={handleBackOrbClick}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      void handleGoogleOAuthSignIn();
                    } else if (e.key === 'Escape') {
                      setIsOrbFlipped(false);
                    }
                  }}
                  onContextMenu={(e) => e.preventDefault()}
                  style={{
                    touchAction: 'none',
                    userSelect: 'none',
                    backfaceVisibility: 'hidden',
                    WebkitBackfaceVisibility: 'hidden',
                    transform: 'rotateY(180deg)',
                  }}
                  className={`absolute inset-0 w-48 h-48 rounded-full overflow-hidden flex flex-col items-center justify-center px-4 text-center text-white cursor-pointer select-none bg-[radial-gradient(circle_at_50%_22%,#1d1433_0%,#0c0718_62%,#06030d_100%)] border border-amber-200/45 shadow-[0_0_52px_rgba(251,191,36,0.22),0_0_28px_rgba(255,255,255,0.12),inset_0_2px_20px_rgba(255,255,255,0.16)] hover:brightness-110 active:scale-95 transition-all ${
                    authStage === 'idle' && isOrbFlipped
                      ? 'pointer-events-auto'
                      : 'pointer-events-none'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 z-[6] bg-[radial-gradient(circle_at_50%_10%,rgba(255,255,255,0.22)_0%,rgba(255,255,255,0.04)_42%,transparent_68%)]"
                  />
                  <div className="relative z-10 flex flex-col items-center justify-center gap-1.5 pt-2">
                    <svg
                      className="w-8 h-8 drop-shadow-[0_2px_8px_rgba(0,0,0,0.6)]"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                      />
                    </svg>
                    <span className="font-display font-extrabold text-[13.5px] tracking-[0.14em] uppercase leading-tight text-white drop-shadow-sm mt-0.5">
                      MASTER / OWNER
                    </span>
                    <span className="text-[9px] font-bold uppercase tracking-[0.16em] text-amber-200/90">
                      SIGN IN WITH GOOGLE
                    </span>
                    <button
                      type="button"
                      aria-label="Flip back to staff login"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (orbTapTimerRef.current) {
                          clearTimeout(orbTapTimerRef.current);
                          orbTapTimerRef.current = null;
                        }
                        setIsOrbFlipped(false);
                      }}
                      className="mt-1 p-1 rounded-full text-purple-200/65 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <svg
                        className="w-3.5 h-3.5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <path d="M9 14L4 9l5-5" />
                        <path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5v0a5.5 5.5 0 0 1-5.5 5.5H11" />
                      </svg>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Secondary Subtle Escape Links Centered Directly Along Vertical Centerline Below Orb */}
          {isClockInReady && (
            <div className="absolute inset-x-0 top-[calc(50%+120px)] z-30 flex justify-center">
              <div className="flex flex-col items-center justify-center text-center mx-auto w-full gap-2 gm-kpi-fade">
                <button
                  type="button"
                  onClick={() => {
                    void staffGatePush.requestAndSubscribePush({
                      appType: 'staff',
                      staffId: activeProfile.fullName,
                    });
                    cancelClockInHold();
                    onUnlock(activeProfile.fullName, { isOwner: false });
                  }}
                  className="text-xs font-semibold text-purple-200/75 hover:text-white underline decoration-purple-400/40 underline-offset-4 transition-colors whitespace-nowrap"
                >
                  Skip Clock-In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    cancelClockInHold();
                    setPin('');
                    setPinError('');
                    setAuthStage('selecting');
                  }}
                  className="text-[11px] font-semibold text-purple-300/60 hover:text-purple-100 transition-colors whitespace-nowrap"
                >
                  ← Switch Staff
                </button>
              </div>
            </div>
          )}
        </div>
        </div>
      </div>

      {/* =================================================================== */}
      {/* STATE 3: FULL-SCREEN DARK-VIOLET & CHAMPAGNE-AMBER PIN TAKEOVER     */}
      {/* =================================================================== */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Enter PIN for ${activeProfile.shortName}`}
        aria-hidden={authStage !== 'pin'}
        className={`fixed inset-0 z-50 flex flex-col items-center justify-between bg-[#090512]/92 backdrop-blur-2xl px-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          authStage === 'pin'
            ? 'opacity-100 scale-100 pointer-events-auto'
            : 'opacity-0 scale-95 pointer-events-none'
        }`}
      >
        <div className="w-full max-w-[380px] flex flex-col flex-1 justify-between">
          {/* Top Bar: ← Back Button */}
          <div className="flex items-center justify-between">
            <button
              type="button"
              tabIndex={authStage === 'pin' ? 0 : -1}
              onClick={() => {
                setPin('');
                setPinError('');
                setAuthStage(isLiveEmptyRoster ? 'idle' : 'selecting');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.11] active:scale-95 border border-purple-300/25 text-xs font-bold text-purple-100 transition-all"
            >
              <span aria-hidden="true">←</span>
              <span>Back</span>
            </button>
            <span className="text-[10px] font-extrabold uppercase tracking-[0.22em] text-amber-300/80">
              {activeProfile.isOwner ? 'GM ACCESS' : 'STAFF PIN'}
            </span>
          </div>

          {/* Selected Profile Identity + 4 Glowing Circular PIN Dots */}
          <div className="flex flex-col items-center text-center my-4">
            <div className="p-1 rounded-full ring-2 ring-amber-300/75 shadow-[0_0_28px_rgba(251,191,36,0.35)]">
              {renderProfileAvatar(activeProfile, 'w-16 h-16', 'text-lg')}
            </div>

            <h2 className="mt-3 font-display font-extrabold text-xl text-white tracking-wide">
              {activeProfile.shortName}
            </h2>
            <span className="mt-1 inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-amber-400/12 border border-amber-300/35 text-[10px] font-extrabold uppercase tracking-[0.18em] text-amber-200">
              {activeProfile.role} • {activeStatusLabel}
            </span>

            {/* 4 or 6 Glowing Circular PIN Dots (Crimson Shake on Wrong PIN) */}
            <div
              key={pinShakeKey}
              className={`mt-6 flex items-center justify-center gap-3.5 ${
                pinError ? 'pin-shake' : ''
              }`}
              aria-label="PIN progress"
            >
              {Array.from({
                length: activeProfile.isOwner && activeGmPins.length > 0 ? 6 : 4,
              }).map((_, dotIdx) => {
                const filled = dotIdx < pin.length;
                return (
                  <span
                    key={dotIdx}
                    className={`w-4 h-4 rounded-full transition-all duration-150 ${
                      pinError
                        ? 'bg-rose-500 border border-rose-300 shadow-[0_0_16px_rgba(244,63,94,0.85)]'
                        : filled
                          ? 'bg-amber-300 border border-amber-100 scale-110 shadow-[0_0_18px_rgba(251,191,36,0.85)]'
                          : 'bg-white/[0.06] border border-purple-300/40'
                    }`}
                  />
                );
              })}
            </div>

            <p
              role="alert"
              className={`mt-3 min-h-[18px] text-xs font-semibold tracking-wide transition-colors ${
                pinError ? 'text-rose-300' : 'text-purple-200/70'
              }`}
            >
              {pinError ||
                (activeProfile.isOwner
                  ? `Enter 4-digit Owner PIN (${OWNER_DEMO_PIN})`
                  : `Enter 4-digit Staff PIN (${STAFF_PIN})`)}
            </p>
          </div>

          {/* Oversized Thumb-Friendly Frosted Glass Keypad (Auto-Submits on 4th Digit) */}
          <div className="grid grid-cols-3 gap-3 pb-2">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
              <button
                key={digit}
                type="button"
                tabIndex={authStage === 'pin' ? 0 : -1}
                onClick={() => handlePinDigit(digit)}
                className="h-16 rounded-2xl bg-white/[0.06] hover:bg-white/[0.11] active:scale-95 active:bg-amber-400/20 border border-purple-300/20 hover:border-amber-300/40 backdrop-blur-xl font-display font-bold text-2xl text-white shadow-[0_8px_24px_rgba(0,0,0,0.45)] transition-all"
              >
                {digit}
              </button>
            ))}

            <button
              type="button"
              tabIndex={authStage === 'pin' ? 0 : -1}
              onClick={() => {
                setPin('');
                setPinError('');
              }}
              className="h-16 rounded-2xl bg-white/[0.035] hover:bg-white/[0.08] active:scale-95 border border-purple-300/15 backdrop-blur-xl text-xs font-extrabold uppercase tracking-wider text-purple-200/80 hover:text-white transition-all"
            >
              Clear
            </button>

            <button
              type="button"
              tabIndex={authStage === 'pin' ? 0 : -1}
              onClick={() => handlePinDigit('0')}
              className="h-16 rounded-2xl bg-white/[0.06] hover:bg-white/[0.11] active:scale-95 active:bg-amber-400/20 border border-purple-300/20 hover:border-amber-300/40 backdrop-blur-xl font-display font-bold text-2xl text-white shadow-[0_8px_24px_rgba(0,0,0,0.45)] transition-all"
            >
              0
            </button>

            <button
              type="button"
              tabIndex={authStage === 'pin' ? 0 : -1}
              aria-label="Backspace"
              onClick={() => {
                setPin((prev) => prev.slice(0, -1));
                setPinError('');
              }}
              className="h-16 rounded-2xl bg-white/[0.035] hover:bg-white/[0.08] active:scale-95 border border-purple-300/15 backdrop-blur-xl text-lg font-bold text-purple-200/85 hover:text-white transition-all"
            >
              ⌫
            </button>
          </div>

          {/* Google OAuth Sign-In for Master Super-Admin & Club Owners */}
          {activeProfile.isOwner && (
            <button
              type="button"
              tabIndex={authStage === 'pin' ? 0 : -1}
              onClick={async () => {
                const supabase = createNixSupabaseClient();
                if (!supabase) {
                  setPinError('Configure Supabase Auth to enable Google OAuth.');
                  return;
                }
                const { error } = await supabase.auth.signInWithOAuth({
                  provider: 'google',
                  options: {
                    redirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
                  },
                });
                if (error) {
                  setPinError(error.message);
                }
              }}
              className="mt-2 w-full py-3 px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-amber-300/35 text-xs font-display font-bold text-white flex items-center justify-center gap-2.5 transition-all cursor-pointer"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
              <span>Continue with Google (Owner / Master)</span>
            </button>
          )}
        </div>
      </div>
      <NixNotificationToast
        alert={staffGatePush.activeAlert}
        onDismiss={staffGatePush.dismissAlert}
      />
    </div>
  );
}
