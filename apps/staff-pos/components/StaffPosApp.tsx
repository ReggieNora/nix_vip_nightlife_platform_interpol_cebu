'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  canStaffSeeTablePage,
  clearTablePagesPilotState,
  createNixSupabaseClient,
  formatPhpCurrency,
  getAssignedServerForBooth,
  INTERPOL_PROMOTERS,
  INTERPOL_VIP_TABLES,
  isSpiritBottleCategory,
  isSuperAdminEmail,
  loadRemoteSessionMemory,
  logPlatformError,
  normalizeBoothCode,
  parseCartSkuKey,
  readLocalSessionMemory,
  resolveCartLineItem,
  resolveFloorServer,
  saveUserSessionMemory,
  sendPushNotification,
  syncPilotApprovedComps,
  uploadVenueLogoFile,
  useFloorAssignments,
  useLiveMenuCatalog,
  useLiveTickets,
  useMultiTenantPlatform,
  usePushNotifications,
  useServerRatings,
  useTablePages,
  useVenueShift,
  VIP_DRINK_CATALOG,
  type DrinkTicket,
  type DrinkTicketItem,
  type NightlyPhase,
  type TablePageRequest,
  type VenueMemberRole,
  type VenueRecord,
} from '@nix/database';
import { INTERPOL_CEBU_BRAND } from '@nix/ui';
import { useNixSplashActive } from '@nix/ui/splash';
import { NixNotificationToast } from '@nix/ui/pwa';
import { CompDiscountModal } from './CompDiscountModal';
import {
  COMP_REQUESTS_STORAGE_KEY,
  COMP_SYNC_CHANNEL_NAME,
  computeBoothCompSummary,
  createDefaultCompRequests,
  fetchRemoteCompRequests,
  loadStoredCompRequests,
  persistCompRequests,
  syncCompAuditSafely,
  type CompDiscountRequest,
} from './compRequests';
import {
  CustomerTabModal,
  formatPaymentMethodLabel,
  type CustomerTabInitialStep,
  type SettledTabRecord,
} from './CustomerTabModal';
import { GmCommandDeck } from './GmCommandDeck';
import { NixMasterConsole } from './NixMasterConsole';
import { NixBrandLogo } from './NixBrandLogo';
import { OwnerDashboard } from './OwnerDashboard';
import { OwnerOnboardingWizard } from './OwnerOnboardingWizard';
import { OwnerPinModal } from './OwnerPinModal';
import { ShiftClockModal } from './ShiftClockModal';
import {
  ShiftClockOutSummaryModal,
  type ShiftClockOutSummary,
} from './ShiftClockOutSummaryModal';
import { StaffFloorStage } from './StaffFloorStage';
import { StaffPinGate } from './StaffPinGate';
import { StaffQrScannerView } from './StaffQrScannerView';
import { StaffSecurityView } from './StaffSecurityView';
import { StaffWelcomeModal } from './StaffWelcomeModal';
import {
  ATTENDANCE_STORAGE_KEY,
  createDefaultAttendanceRecords,
  evaluateClockInEligibility,
  fetchOpenStaffShifts,
  findAttendanceByStaffName,
  formatShiftHHMM,
  syncStaffShiftSafely,
  type StaffAttendanceRecord,
  type StaffProfileId,
} from './staffAttendance';
import { TicketBottleBackdrop } from './TicketBottleBackdrop';
import { getTablePageVisual, TablePageIcon } from './TablePageVisuals';
import { TicketDetailModal } from './TicketDetailModal';

const SETTLED_TABS_STORAGE_KEY = 'nix_interpol_settled_tabs_v1';
const OUT_OF_STOCK_STORAGE_KEY = 'nix_interpol_86_skus_v1';
const CUSTOM_MIN_SPENDS_STORAGE_KEY = 'nix_interpol_booth_mins_v1';

type StaffNavTab = 'order' | 'tickets' | 'promoters' | 'owner' | 'owner_ops';

const BOOTH_PRIORITY_ORDER = [
  "OWNER'S TABLE",
  'VVIP 1',
  'VIP 1',
  'VIP 2',
  'VIP 3',
  'VIP 4',
  'VIP 5',
];

function isPickupReadyStatus(status: DrinkTicket['status']): boolean {
  return status === 'ready' || status === 'poured' || status === 'completed';
}

function isManualOverrideStatus(status: DrinkTicket['status']): boolean {
  return status === 'fulfilled_manual' || status === 'manual_override';
}

function staffNamesMatch(a: string | undefined | null, b: string | undefined | null): boolean {
  if (!a || !b) return false;
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function unlockStaffAudio(audioCtxRef: React.MutableRefObject<AudioContext | null>) {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioCtx();
    }
    if (audioCtxRef.current.state === 'suspended') {
      void audioCtxRef.current.resume();
    }
  } catch {
    // Ignore autoplay errors
  }
}

/**
 * Bright two-tone Web Audio API pickup chime (C6 -> G6) distinct from the bar chime.
 */
function playPickupChime(audioCtxRef: React.MutableRefObject<AudioContext | null>) {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioCtx();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const now = ctx.currentTime;
    const notes = [
      { freq: 1046.5, start: 0, duration: 0.2 }, // C6
      { freq: 1567.98, start: 0.16, duration: 0.36 }, // G6
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(note.freq, now + note.start);

      gain.gain.setValueAtTime(0.0001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(0.18, now + note.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + note.start);
      osc.stop(now + note.start + note.duration + 0.02);
    }
  } catch {
    // Ignore audio context errors
  }
}

function triggerPickupVibration() {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate([250, 100, 250, 100, 400]);
    } catch {
      // Ignore vibration restrictions on unsupported platforms
    }
  }
}

/**
 * Subtle, gentle two-tone chime (E5 -> B5) for incoming Silent Table Pager alerts.
 */
function playTablePagerChime(audioCtxRef: React.MutableRefObject<AudioContext | null>) {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioCtx();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const now = ctx.currentTime;
    const notes = [
      { freq: 659.25, start: 0, duration: 0.16 }, // E5
      { freq: 987.77, start: 0.13, duration: 0.28 }, // B5
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, now + note.start);

      gain.gain.setValueAtTime(0.0001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(0.11, now + note.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + note.start);
      osc.stop(now + note.start + note.duration + 0.02);
    }
  } catch {
    // Ignore audio context errors
  }
}

function triggerTablePagerVibration() {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate([120, 60, 120]);
    } catch {
      // Ignore vibration restrictions
    }
  }
}

function legacyCopy(text: string): boolean {
  const previousFocus = document.activeElement as HTMLElement | null;
  const field = Object.assign(document.createElement('textarea'), { value: text });
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  document.body.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } finally {
    field.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

function getTicketTotalPhp(ticket: DrinkTicket): number {
  const explicitTotal = Number(ticket.total_amount ?? 0);
  if (Number.isFinite(explicitTotal) && explicitTotal > 0) {
    return explicitTotal;
  }
  return ticket.items.reduce((sum, item) => sum + item.qty * item.unit_price_php, 0);
}

const CATALOG_BY_ID = new Map(VIP_DRINK_CATALOG.map((item) => [item.sku_id, item]));

function ticketBelongsToEmployee(
  ticket: DrinkTicket,
  record: StaffAttendanceRecord
): boolean {
  const raw = (ticket.staff_name || '').trim().toLowerCase();
  if (!raw) return false;
  const full = record.name.trim().toLowerCase();
  const short = record.shortName.trim().toLowerCase();
  return raw === full || raw === short || raw.startsWith(`${short} `);
}

function formatShiftSummaryDuration(totalSeconds: number): string {
  const safeSec = Math.max(60, Math.round(totalSeconds));
  const hrs = Math.floor(safeSec / 3600);
  const mins = Math.floor((safeSec % 3600) / 60);
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${mins}m`;
}

function buildShiftClockOutSummary(
  record: StaffAttendanceRecord,
  tickets: DrinkTicket[],
  clockOutMs: number
): ShiftClockOutSummary {
  const clockOutDate = new Date(clockOutMs);
  const clockOutIso = clockOutDate.toISOString();

  // Use actual elapsed shift duration when >= 5 min; otherwise fall back to a realistic shift start for live demos
  let effectiveStartMs = record.clockedInAt ? new Date(record.clockedInAt).getTime() : NaN;
  const rawElapsedSec = Number.isFinite(effectiveStartMs)
    ? Math.floor((clockOutMs - effectiveStartMs) / 1000)
    : 0;

  if (!Number.isFinite(effectiveStartMs) || rawElapsedSec < 5 * 60) {
    const hour = clockOutDate.getHours();
    const minute = clockOutDate.getMinutes();
    const isNightShiftClockOut = (hour === 21 && minute >= 30) || hour >= 22 || hour < 6;

    if (isNightShiftClockOut) {
      const ninePm = new Date(clockOutMs);
      if (hour < 6) {
        ninePm.setDate(ninePm.getDate() - 1);
      }
      ninePm.setHours(21, 0, 0, 0);
      effectiveStartMs = ninePm.getTime();
    } else {
      // Daytime pitch demo fallback: 4h 18m shift window
      effectiveStartMs = clockOutMs - (4 * 60 + 18) * 60 * 1000;
    }
  }

  const effectiveElapsedSec = Math.max(60, Math.floor((clockOutMs - effectiveStartMs) / 1000));

  const staffTickets = tickets.filter((ticket) => {
    const statusStr = String(ticket.status).toLowerCase();
    if (statusStr === 'canceled' || statusStr === 'cancelled' || statusStr === 'void') {
      return false;
    }
    return ticketBelongsToEmployee(ticket, record);
  });

  let totalSalesPhp = 0;
  let bottlesSoldCount = 0;
  const bottleSalesMap = new Map<string, { name: string; qty: number; revenuePhp: number }>();

  for (const ticket of staffTickets) {
    for (const item of ticket.items) {
      const lineTotal = item.qty * item.unit_price_php;
      totalSalesPhp += lineTotal;

      const parsedSku = parseCartSkuKey(item.sku_id);
      const catalogEntry = CATALOG_BY_ID.get(parsedSku.baseSlug);
      const isBottle = catalogEntry
        ? parsedSku.serveMode !== 'shot' && isSpiritBottleCategory(catalogEntry.category)
        : item.unit_price_php >= 2000;

      if (isBottle) {
        bottlesSoldCount += item.qty;
        const displayName = catalogEntry?.shortName || item.name;
        const existing = bottleSalesMap.get(item.sku_id);
        if (existing) {
          existing.qty += item.qty;
          existing.revenuePhp += lineTotal;
        } else {
          bottleSalesMap.set(item.sku_id, {
            name: displayName,
            qty: item.qty,
            revenuePhp: lineTotal,
          });
        }
      }
    }
  }

  const topBottle = Array.from(bottleSalesMap.values()).sort(
    (a, b) => b.revenuePhp - a.revenuePhp || b.qty - a.qty
  )[0];

  return {
    staffId: record.id,
    staffName: record.name,
    shortName: record.shortName,
    roleLabel: record.roleLabel,
    clockedInAtIso: new Date(effectiveStartMs).toISOString(),
    clockedOutAtIso: clockOutIso,
    durationLabel: formatShiftSummaryDuration(effectiveElapsedSec),
    totalSalesPhp,
    ticketCount: staffTickets.length,
    bottlesSoldCount,
    topSellingBottleName: topBottle?.name ?? '—',
    topSellingBottleQty: topBottle?.qty ?? 0,
    topSellingBottleRevenuePhp: topBottle?.revenuePhp ?? 0,
  };
}

interface LocalDeviceStaffSession {
  id: string;
  name: string;
  role: 'owner' | 'gm' | 'staff' | 'qr_scanner' | 'security';
  isOwner: boolean;
  isQrScanner: boolean;
  isSecurity?: boolean;
  loggedInAt: string;
}

function getInitialVenueSessionKey(fallbackKey: string): string {
  if (typeof window !== 'undefined') {
    const q = new URLSearchParams(window.location.search).get('venue');
    if (q && q.trim()) return q.trim().toLowerCase();
  }
  return (fallbackKey || 'interpol-cebu').trim().toLowerCase() || 'interpol-cebu';
}

function readLocalDeviceStaffSession(venueKey: string): LocalDeviceStaffSession | null {
  if (typeof window === 'undefined') return null;
  const cleanKey = (venueKey || 'interpol-cebu').trim().toLowerCase() || 'interpol-cebu';
  try {
    const raw = window.localStorage.getItem(`nix_staff_session:${cleanKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalDeviceStaffSession>;
    if (!parsed || !parsed.name) return null;
    return {
      id: String(parsed.id || parsed.name),
      name: String(parsed.name),
      role: (parsed.role as LocalDeviceStaffSession['role']) || 'staff',
      isOwner: Boolean(parsed.isOwner),
      isQrScanner: Boolean(parsed.isQrScanner),
      isSecurity: Boolean(parsed.isSecurity),
      loggedInAt: String(parsed.loggedInAt || new Date().toISOString()),
    };
  } catch {
    return null;
  }
}

function writeLocalDeviceStaffSession(
  venueKeys: string[],
  session: LocalDeviceStaffSession
): void {
  if (typeof window === 'undefined') return;
  const uniqueKeys = Array.from(
    new Set(
      venueKeys
        .map((k) => k.trim().toLowerCase())
        .filter(Boolean)
    )
  );
  for (const key of uniqueKeys) {
    try {
      window.localStorage.setItem(`nix_staff_session:${key}`, JSON.stringify(session));
    } catch {
      // Ignore storage quota errors
    }
  }
}

function clearLocalDeviceStaffSession(venueKeys: string[]): void {
  if (typeof window === 'undefined') return;
  const uniqueKeys = Array.from(
    new Set(
      venueKeys
        .map((k) => k.trim().toLowerCase())
        .filter(Boolean)
    )
  );
  for (const key of uniqueKeys) {
    try {
      window.localStorage.removeItem(`nix_staff_session:${key}`);
    } catch {
      // Ignore storage errors
    }
  }
}

export function StaffPosApp() {
  const isSplashActive = useNixSplashActive();
  const initialSessionMemory = useMemo(() => readLocalSessionMemory(null), []);
  const hasSavedOAuthSession = Boolean(initialSessionMemory?.user_email);
  const initialDeviceSession = useMemo(() => {
    const key = getInitialVenueSessionKey(initialSessionMemory?.active_venue_id || 'interpol-cebu');
    return readLocalDeviceStaffSession(key) || readLocalDeviceStaffSession('interpol-cebu');
  }, [initialSessionMemory?.active_venue_id]);
  const [staffName, setStaffName] = useState<string | null>(() => {
    if (initialDeviceSession?.name) return initialDeviceSession.name;
    if (!initialSessionMemory?.user_email) return null;
    return isSuperAdminEmail(initialSessionMemory.user_email) ? 'Nix Master' : 'Owner';
  });
  const [activeTab, setActiveTab] = useState<StaffNavTab>(() => {
    if (initialDeviceSession) {
      return initialDeviceSession.isOwner ? 'owner' : 'order';
    }
    return (initialSessionMemory?.active_tab as StaffNavTab) || (hasSavedOAuthSession ? 'owner' : 'order');
  });
  const [selectedTableId, setSelectedTableId] = useState<string>('VVIP 1');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [orderNotes, setOrderNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [toast, setToast] = useState<{ text: string; tone: 'info' | 'success' | 'warn' } | null>(
    null
  );

  // Ready-at-bar chime queue (idempotency keys ready for THIS server)
  const [pickupAlertQueue, setPickupAlertQueue] = useState<string[]>([]);
  const [confirmingPickup, setConfirmingPickup] = useState(false);
  const [selectedTicketKey, setSelectedTicketKey] = useState<string | null>(null);
  const [customerTabTableCode, setCustomerTabTableCode] = useState<string | null>(null);
  const [customerTabInitialStep, setCustomerTabInitialStep] =
    useState<CustomerTabInitialStep>('summary');
  const [settledTabs, setSettledTabs] = useState<Record<string, SettledTabRecord>>({});
  const [liveBookings, setLiveBookings] = useState<Array<Record<string, unknown>>>([]);
  const [liveBookingDrinkTotals, setLiveBookingDrinkTotals] = useState<Record<string, number>>({});
  const [selectedEventNight, setSelectedEventNight] = useState<string>('all');
  const [brandMode, setBrandMode] = useState<'interpol' | 'nix'>('interpol');
  const brandSyncChannelRef = useRef<ReturnType<
    NonNullable<ReturnType<typeof createNixSupabaseClient>>['channel']
  > | null>(null);
  const hasExplicitNightSelectionRef = useRef(false);
  const [ownerUnlocked, setOwnerUnlocked] = useState<boolean>(
    () => Boolean(initialDeviceSession?.isOwner) || hasSavedOAuthSession
  );
  const [staffRole, setStaffRole] = useState<'owner' | 'gm' | 'staff'>(() => {
    if (initialDeviceSession) {
      return initialDeviceSession.role === 'qr_scanner' || initialDeviceSession.role === 'security'
        ? 'staff'
        : initialDeviceSession.role;
    }
    return hasSavedOAuthSession ? 'owner' : 'staff';
  });
  const [isQrScannerMode, setIsQrScannerMode] = useState<boolean>(() =>
    Boolean(initialDeviceSession?.isQrScanner)
  );
  const [isSecurityMode, setIsSecurityMode] = useState<boolean>(() =>
    Boolean(initialDeviceSession?.isSecurity)
  );
  const [promoteTargetId, setPromoteTargetId] = useState<string | null>(null);
  const [promotePin, setPromotePin] = useState('');
  const [oauthUserEmail, setOauthUserEmail] = useState<string | null>(
    initialSessionMemory?.user_email ?? null
  );
  const [authHydrating, setAuthHydrating] = useState<boolean>(
    () => !hasSavedOAuthSession && Boolean(createNixSupabaseClient())
  );
  const [isSuperAdmin, setIsSuperAdmin] = useState<boolean>(() =>
    Boolean(initialSessionMemory?.user_email && isSuperAdminEmail(initialSessionMemory.user_email))
  );
  const [superAdminMode, setSuperAdminMode] = useState<'master' | 'sandbox'>(
    initialSessionMemory?.super_admin_mode ?? 'master'
  );
  const [onboardingCompleted, setOnboardingCompleted] = useState<boolean | null>(null);
  const [showOnboardingWizard, setShowOnboardingWizard] = useState(false);
  const [activeTenantVenueId, setActiveTenantVenueId] = useState<string>(
    initialSessionMemory?.active_venue_id || 'interpol-cebu'
  );
  const [teamModalOpen, setTeamModalOpen] = useState(false);
  const [logoModalOpen, setLogoModalOpen] = useState(false);
  const [logoUploading, setLogoUploading] = useState(false);
  const [logoError, setLogoError] = useState('');
  const logoFileInputRef = useRef<HTMLInputElement | null>(null);
  const [newTeamName, setNewTeamName] = useState('');
  const [newTeamEmail, setNewTeamEmail] = useState('');
  const [newTeamRole, setNewTeamRole] = useState<VenueMemberRole>('server');
  const [newTeamPin, setNewTeamPin] = useState('1234');
  const [ownerPinModalOpen, setOwnerPinModalOpen] = useState(false);
  const [zReadOpen, setZReadOpen] = useState(false);
  const [outOfStockSkus, setOutOfStockSkus] = useState<Record<string, true>>({});
  const [customMinSpends, setCustomMinSpends] = useState<Record<string, number>>({});
  const [recalledTicketKeys, setRecalledTicketKeys] = useState<Record<string, string>>({});
  const [attendanceRecords, setAttendanceRecords] = useState<
    Record<StaffProfileId, StaffAttendanceRecord>
  >(() => createDefaultAttendanceRecords());
  const [compRequests, setCompRequests] = useState<CompDiscountRequest[]>(() =>
    createDefaultCompRequests()
  );
  const [compModalState, setCompModalState] = useState<{
    open: boolean;
    tableCode: string | null;
    allowTablePicker: boolean;
  }>({ open: false, tableCode: null, allowTablePicker: false });
  const [clockModalOpen, setClockModalOpen] = useState(false);
  const [welcomeModalOpen, setWelcomeModalOpen] = useState(false);
  const [clockOutSummary, setClockOutSummary] = useState<ShiftClockOutSummary | null>(null);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const headerMenuRef = useRef<HTMLDivElement | null>(null);
  const [resettingDemo, setResettingDemo] = useState(false);
  const [pinGateResetNonce, setPinGateResetNonce] = useState(0);

  // Promoter link generator state
  const [selectedRef, setSelectedRef] = useState('marco');
  const [customRef, setCustomRef] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedSurfaceUrlKey, setCopiedSurfaceUrlKey] = useState<string | null>(null);
  const [liveCopyAnnouncement, setLiveCopyAnnouncement] = useState('');
  const lastCopyMsgRef = useRef('');

  const audioCtxRef = useRef<AudioContext | null>(null);
  const previousStatusesRef = useRef<Map<string, DrinkTicket['status']>>(new Map());
  const alertedReadyKeysRef = useRef<Set<string>>(new Set());
  const initializedTicketsRef = useRef(false);

  const {
    venues: tenantVenues,
    members: tenantMembers,
    venueTablesByVenueId,
    hydrated: tenantHydrated,
    createOrUpdateBlankTenantVenue,
    updateVenueLogoUrl,
    saveVenueTables,
    addVenueMember,
    updateVenueMember,
    removeVenueMember,
  } = useMultiTenantPlatform({ enabled: true });

  const activeTenantVenue = useMemo(
    () => tenantVenues.find((v) => v.id === activeTenantVenueId) || tenantVenues[0] || null,
    [activeTenantVenueId, tenantVenues]
  );

  const isDemoVenue = !activeTenantVenue || activeTenantVenue.is_demo === true;
  const scopedVenueId = isDemoVenue ? INTERPOL_CEBU_BRAND.venueId : activeTenantVenue.id;

  const ownerVenues = useMemo(() => {
    if (!oauthUserEmail || isSuperAdmin) return [];
    const clean = oauthUserEmail.trim().toLowerCase();
    return tenantVenues.filter(
      (v) => !v.is_demo && v.owner_email?.toLowerCase() === clean
    );
  }, [isSuperAdmin, oauthUserEmail, tenantVenues]);

  // Google OAuth session listener for Master Super-Admin & Multi-Venue Club Owners
  useEffect(() => {
    const supabase = createNixSupabaseClient();
    if (!supabase) {
      setAuthHydrating(false);
      setOnboardingCompleted(true);
      return;
    }

    let cancelled = false;

    const applyOAuthSession = async (
      authUser: { id?: string; email?: string | null } | null | undefined
    ) => {
      const cleanEmail = (authUser?.email || '').trim().toLowerCase();
      const authUserId = authUser?.id ? String(authUser.id) : null;
      if (!cleanEmail) {
        if (!cancelled) {
          setOauthUserEmail(null);
          setIsSuperAdmin(false);
          setOnboardingCompleted(true);
          setShowOnboardingWizard(false);
        }
        return;
      }
      if (!cancelled) {
        setOauthUserEmail(cleanEmail);
      }

      let savedMemory: Awaited<ReturnType<typeof loadRemoteSessionMemory>> = null;
      try {
        savedMemory = await loadRemoteSessionMemory(cleanEmail);
      } catch {
        savedMemory = null;
      }
      if (cancelled) return;

      let isDbSuperAdmin = isSuperAdminEmail(cleanEmail);
      if (!isDbSuperAdmin) {
        const memMatch = tenantMembers.some(
          (m) =>
            m.active !== false &&
            (m.role === 'super_admin' || m.is_super_admin === true) &&
            ((authUserId && m.user_id === authUserId) ||
              (m.email && m.email.trim().toLowerCase() === cleanEmail))
        );
        if (memMatch) {
          isDbSuperAdmin = true;
        } else {
          try {
            const { data: superRows } = await supabase
              .from('venue_members')
              .select('role, is_super_admin')
              .eq('active', true)
              .or(
                authUserId
                  ? `user_id.eq.${authUserId},email.ilike.${cleanEmail}`
                  : `email.ilike.${cleanEmail}`
              )
              .limit(5);
            if (
              Array.isArray(superRows) &&
              superRows.some((r) => r.role === 'super_admin' || r.is_super_admin === true)
            ) {
              isDbSuperAdmin = true;
            }
          } catch {
            // Ignore lookup errors
          }
        }
      }
      if (cancelled) return;

      if (isDbSuperAdmin) {
        setIsSuperAdmin(true);
        setSuperAdminMode(savedMemory?.super_admin_mode ?? 'master');
        if (savedMemory?.active_venue_id) {
          setActiveTenantVenueId(savedMemory.active_venue_id);
        }
        setOwnerUnlocked(true);
        setStaffRole('owner');
        setStaffName('Nix Master');
        setActiveTab((savedMemory?.active_tab as StaffNavTab) || 'owner');
        setOnboardingCompleted(true);
        setShowOnboardingWizard(false);
        return;
      }

      if (!tenantHydrated) {
        return;
      }

      setIsSuperAdmin(false);

      // 1. Check venue_members by auth.user.id FIRST
      let targetVenue: VenueRecord | null = null;
      if (authUserId) {
        try {
          const { data: memberRows } = await supabase
            .from('venue_members')
            .select('venue_id, role')
            .eq('user_id', authUserId)
            .eq('active', true);

          if (Array.isArray(memberRows) && memberRows.length > 0) {
            const preferredRow =
              (savedMemory?.active_venue_id
                ? memberRows.find((r) => String(r.venue_id) === savedMemory.active_venue_id)
                : null) || memberRows[0];
            const memberVenueId = String(preferredRow.venue_id);
            targetVenue =
              tenantVenues.find((v) => !v.is_demo && v.id === memberVenueId) || null;
            if (!targetVenue) {
              const { data: remoteVenue } = await supabase
                .from('venues')
                .select('*')
                .eq('id', memberVenueId)
                .eq('is_demo', false)
                .maybeSingle();
              if (remoteVenue) {
                targetVenue = remoteVenue as VenueRecord;
              }
            }
          }
        } catch {
          // Fall through to owner_email lookup
        }
      }

      // 2. Fallback: match venues where owner_email (case-insensitive) === auth.user.email
      if (!targetVenue) {
        const ownedList = tenantVenues.filter(
          (v) => !v.is_demo && v.owner_email?.toLowerCase() === cleanEmail
        );
        const rememberedVenue = savedMemory?.active_venue_id
          ? ownedList.find((v) => v.id === savedMemory.active_venue_id)
          : null;
        targetVenue = rememberedVenue || ownedList[0] || null;

        if (!targetVenue) {
          try {
            const { data: remoteOwnedVenues } = await supabase
              .from('venues')
              .select('*')
              .ilike('owner_email', cleanEmail)
              .eq('is_demo', false);
            if (Array.isArray(remoteOwnedVenues) && remoteOwnedVenues.length > 0) {
              const rememberedRemote = savedMemory?.active_venue_id
                ? remoteOwnedVenues.find(
                    (v) => String(v.id) === savedMemory.active_venue_id
                  )
                : null;
              targetVenue = (rememberedRemote || remoteOwnedVenues[0]) as VenueRecord;
            }
          } catch {
            // Ignore remote lookup errors
          }
        }

        // Auto-link / upsert user into venue_members with role = 'owner' and user_id = auth.user.id
        if (targetVenue && authUserId) {
          try {
            const { data: existingOwnerRows } = await supabase
              .from('venue_members')
              .select('id')
              .eq('venue_id', targetVenue.id)
              .eq('role', 'owner')
              .limit(1);

            if (Array.isArray(existingOwnerRows) && existingOwnerRows.length > 0) {
              await supabase
                .from('venue_members')
                .update({
                  user_id: authUserId,
                  email: cleanEmail,
                  active: true,
                  updated_at: new Date().toISOString(),
                })
                .eq('id', existingOwnerRows[0].id);
            } else {
              await supabase.from('venue_members').insert({
                venue_id: targetVenue.id,
                user_id: authUserId,
                email: cleanEmail,
                full_name: `${targetVenue.name} Owner`,
                role: 'owner',
                pin_code: '8888',
                active: true,
              });
            }
          } catch {
            // Best-effort member auto-link
          }
        }
      }

      if (cancelled) return;

      const hasPreExistingVenue = Boolean(targetVenue && targetVenue.name?.trim());
      const shouldSkipWizard =
        Boolean(targetVenue?.onboarding_completed) || hasPreExistingVenue;

      if (!targetVenue || !shouldSkipWizard) {
        if (targetVenue) {
          setActiveTenantVenueId(targetVenue.id);
        }
        setStaffRole('owner');
        setOnboardingCompleted(false);
        setShowOnboardingWizard(true);
      } else {
        setActiveTenantVenueId(targetVenue.id);
        setOwnerUnlocked(true);
        setStaffRole('owner');
        setStaffName(targetVenue.name);
        setActiveTab((savedMemory?.active_tab as StaffNavTab) || 'owner');
        setOnboardingCompleted(true);
        setShowOnboardingWizard(false);
      }
    };

    void supabase.auth
      .getSession()
      .then(async ({ data }) => {
        await applyOAuthSession(data.session?.user);
      })
      .catch(() => {
        if (!cancelled) {
          setOnboardingCompleted((prev) => prev ?? true);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setAuthHydrating(false);
        }
      });

    const { data: authSub } = supabase.auth.onAuthStateChange((_event, session) => {
      void applyOAuthSession(session?.user);
    });

    return () => {
      cancelled = true;
      authSub.subscription.unsubscribe();
    };
  }, [hasSavedOAuthSession, tenantHydrated, tenantVenues]);

  // Support ?venue=<slug> query parameter on POS launch so direct venue POS links open that venue
  useEffect(() => {
    if (typeof window === 'undefined' || !tenantHydrated || tenantVenues.length === 0) return;
    const raw = new URLSearchParams(window.location.search).get('venue');
    const clean = (raw || '').trim().toLowerCase();
    if (!clean) return;
    const matched = tenantVenues.find(
      (v) => v.slug.toLowerCase() === clean || v.id.toLowerCase() === clean
    );
    if (matched && matched.id !== activeTenantVenueId) {
      setActiveTenantVenueId(matched.id);
    }
  }, [activeTenantVenueId, tenantHydrated, tenantVenues]);

  // Persist active venue, mode, and tab to Supabase + localStorage whenever changed
  useEffect(() => {
    if (!oauthUserEmail) return;
    void saveUserSessionMemory({
      user_email: oauthUserEmail,
      active_venue_id: activeTenantVenueId,
      super_admin_mode: superAdminMode,
      active_tab: activeTab,
    });
  }, [activeTab, activeTenantVenueId, oauthUserEmail, superAdminMode]);

  const {
    tickets,
    pendingOfflineCount,
    isOnline,
    demoMode,
    supabaseSyncStatus,
    demoZeroBaseSpend,
    hydrated,
    simulateOffline,
    setSimulateOffline,
    submit,
    fulfillManually,
    markReady,
    markPickedUp,
    markDelivered,
    settleBooth,
    flushQueue,
    resetDemoSession,
  } = useLiveTickets({
    venueId: scopedVenueId,
    pollIntervalMs: 2500,
  });

  const showToast = useCallback(
    (text: string, tone: 'info' | 'success' | 'warn' = 'info') => {
      setToast({ text, tone });
      setTimeout(() => {
        setToast((prev) => (prev?.text === text ? null : prev));
      }, 2800);
    },
    []
  );

  const seenTablePageIdsRef = useRef<Set<string>>(new Set());
  const handledAckRequestIdsRef = useRef<Set<string>>(new Set());
  const [acknowledgingPageId, setAcknowledgingPageId] = useState<string | null>(null);

  const { pages: tablePages, acknowledgePage: acknowledgeTablePage } = useTablePages({
    venueId: scopedVenueId,
    pollIntervalMs: 2500,
    enabled: Boolean(staffName),
  });

  const staffPush = usePushNotifications({
    appType: 'staff',
    staffId: staffName || null,
  });

  const {
    assignments: floorAssignments,
    assignBooth: handleAssignFloorBooth,
    assignSection: handleAssignFloorSection,
    resetAssignments: resetFloorAssignments,
  } = useFloorAssignments({
    venueId: scopedVenueId,
    enabled: Boolean(staffName),
  });

  const { getServerRatingSummary } = useServerRatings({
    venueId: scopedVenueId,
    enabled: Boolean(staffName),
  });

  const {
    shift: venueShift,
    shiftHydrated,
    lastCallRemainingMs,
    lastCallCountdownLabel,
    setNightlyPhase,
    reopenShift: reopenVenueShift,
  } = useVenueShift({
    venueId: scopedVenueId,
    pollIntervalMs: 3000,
    enabled: Boolean(staffName),
  });

  const [dismissedLastCallKey, setDismissedLastCallKey] = useState<string | null>(null);
  const isBarClosedForNight =
    venueShift.shift_status === 'BAR_CLOSED' || venueShift.shift_status === 'RECONCILED';
  const showLastCallBanner =
    venueShift.shift_status === 'LAST_CALL' &&
    dismissedLastCallKey !== (venueShift.last_call_started_at || 'active');

  // Incoming pending silent table pages routed to assigned server (and always visible to VIP Lead & Owner)
  const visiblePendingTablePages = useMemo(() => {
    if (!staffName) return [];
    return tablePages.filter(
      (page) =>
        page.status === 'pending' && canStaffSeeTablePage(page, staffName, ownerUnlocked)
    );
  }, [ownerUnlocked, staffName, tablePages]);

  const activeTablePage = visiblePendingTablePages[0] || null;

  // Trigger subtle chime + haptic pulse + live toast once when a new incoming table page arrives
  useEffect(() => {
    if (!staffName || visiblePendingTablePages.length === 0) return;
    let newestPage: TablePageRequest | null = null;
    for (const page of visiblePendingTablePages) {
      if (!seenTablePageIdsRef.current.has(page.id)) {
        seenTablePageIdsRef.current.add(page.id);
        newestPage = page;
      }
    }
    if (newestPage) {
      playTablePagerChime(audioCtxRef);
      triggerTablePagerVibration();
      const pageTableMeta = INTERPOL_VIP_TABLES.find(
        (t) => t.code === newestPage.table_code
      );
      staffPush.triggerInAppAlert(
        {
          title: `Table ${pageTableMeta?.name || newestPage.table_code} Needs Assistance`,
          body: `${newestPage.guest_name || 'VIP Guest'} requested ${newestPage.label}`,
          accent: 'gold',
        },
        'urgent'
      );
    }
  }, [staffName, visiblePendingTablePages, staffPush]);

  // iOS 1-Tap Auto-Acknowledge Fallback: when tapping a notification banner opens /?ackRequestId=...
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const ackRequestId = params.get('ackRequestId')?.trim();
    if (!ackRequestId || handledAckRequestIdsRef.current.has(ackRequestId)) return;

    handledAckRequestIdsRef.current.add(ackRequestId);

    // Clear ackRequestId from URL immediately so refreshes never re-trigger it
    params.delete('ackRequestId');
    const cleanQuery = params.toString();
    const cleanUrl = `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ''}${window.location.hash}`;
    window.history.replaceState({}, '', cleanUrl);

    const matchedPage = tablePages.find((p) => p.id === ackRequestId);
    const matchedTableMeta = matchedPage
      ? INTERPOL_VIP_TABLES.find((t) => t.code === matchedPage.table_code)
      : null;
    const fallbackTableLabel =
      matchedTableMeta?.name || matchedPage?.table_code || 'VIP Table';
    const ackStaff = staffName || 'VIP Staff';

    void (async () => {
      try {
        await acknowledgeTablePage(ackRequestId, ackStaff);
      } catch {
        // Continue to server API acknowledge below
      }

      let resolvedTableLabel = fallbackTableLabel;
      try {
        const res = await fetch('/api/requests/acknowledge', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            requestId: ackRequestId,
            staffId: ackStaff,
            tableId: matchedPage?.table_code ?? null,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          tableLabel?: string | null;
        };
        if (data.tableLabel) {
          resolvedTableLabel = data.tableLabel;
        }
      } catch {
        // Ignore network errors — local acknowledgment already applied
      }

      showToast(`Marked "I'm on it" for ${resolvedTableLabel}`, 'success');
      staffPush.triggerInAppAlert(
        {
          title: `Marked "I'm on it" for ${resolvedTableLabel}`,
          body: 'Patron has been notified that you are on the way.',
          accent: 'emerald',
        },
        'ready'
      );
    })();
  }, [acknowledgeTablePage, showToast, staffName, staffPush, tablePages]);

  // Sync approved comps & discounts to Supabase + pilot endpoint so guest-web Live Tab Summary stays live
  useEffect(() => {
    const approved = compRequests
      .filter((r) => r.status === 'approved')
      .map((r) => ({
        id: r.id,
        tableCode: r.tableCode,
        offerSummary: r.offerSummary,
        reason: r.reason,
        discountAmountPhp: r.discountAmountPhp,
        resolvedAt: r.resolvedAt,
      }));
    if (approved.length > 0) {
      void syncPilotApprovedComps(INTERPOL_CEBU_BRAND.venueId, approved);
    }
  }, [compRequests]);

  const handleAcknowledgeTablePage = async (page: TablePageRequest) => {
    if (!staffName || acknowledgingPageId) return;
    setAcknowledgingPageId(page.id);
    try {
      await acknowledgeTablePage(page.id, staffName);
      showToast(`On your way to Booth ${page.table_code} (${page.label})`, 'success');
    } finally {
      setAcknowledgingPageId(null);
    }
  };

  // 1-second ticker for live elapsed wait time & 8-second manual override threshold
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Close header utility menu on outside click or Escape
  useEffect(() => {
    if (!headerMenuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (headerMenuRef.current && !headerMenuRef.current.contains(e.target as Node)) {
        setHeaderMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setHeaderMenuOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [headerMenuOpen]);

  // Hydrate persisted settled VIP tabs, 86'd SKUs, and dynamic booth minimums strictly scoped by venue_id
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const suffix = isDemoVenue ? '' : `::${scopedVenueId}`;
    try {
      const raw = window.localStorage.getItem(`${SETTLED_TABS_STORAGE_KEY}${suffix}`);
      setSettledTabs(raw ? (JSON.parse(raw) as Record<string, SettledTabRecord>) : {});

      const raw86 = window.localStorage.getItem(`${OUT_OF_STOCK_STORAGE_KEY}${suffix}`);
      setOutOfStockSkus(raw86 ? (JSON.parse(raw86) as Record<string, true>) : {});

      const rawMins = window.localStorage.getItem(`${CUSTOM_MIN_SPENDS_STORAGE_KEY}${suffix}`);
      setCustomMinSpends(rawMins ? (JSON.parse(rawMins) as Record<string, number>) : {});

      if (isDemoVenue) {
        const rawAttendance = window.localStorage.getItem(ATTENDANCE_STORAGE_KEY);
        if (rawAttendance) {
          const parsed = JSON.parse(rawAttendance) as Partial<
            Record<StaffProfileId, StaffAttendanceRecord>
          >;
          const defaults = createDefaultAttendanceRecords();
          setAttendanceRecords({
            marco: parsed.marco ? { ...defaults.marco, ...parsed.marco } : defaults.marco,
            ken: parsed.ken ? { ...defaults.ken, ...parsed.ken } : defaults.ken,
            elena: parsed.elena ? { ...defaults.elena, ...parsed.elena } : defaults.elena,
            bea: parsed.bea ? { ...defaults.bea, ...parsed.bea } : defaults.bea,
          });
        }
        setCompRequests(loadStoredCompRequests(demoZeroBaseSpend, scopedVenueId));
      } else {
        setCompRequests(loadStoredCompRequests(true, scopedVenueId));
      }
    } catch {
      // Ignore storage errors
    }
  }, [demoZeroBaseSpend, isDemoVenue, scopedVenueId]);

  // Keep comp/discount requests synced across tabs, accounts, and sessions (API/Supabase + Realtime + BroadcastChannel)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let cancelled = false;

    const mergeRemote = (remoteList: CompDiscountRequest[]) => {
      setCompRequests((prev) => {
        const byId = new Map<string, CompDiscountRequest>();
        for (const item of remoteList) {
          byId.set(item.id, item);
        }
        for (const localItem of prev) {
          const remoteItem = byId.get(localItem.id);
          if (!remoteItem) {
            // Keep locally created pending items until remote confirms
            byId.set(localItem.id, localItem);
          } else if (
            localItem.status !== 'pending' &&
            remoteItem.status === 'pending' &&
            localItem.resolvedAt
          ) {
            // Preserve local resolution if remote hasn't caught up yet
            byId.set(localItem.id, localItem);
          }
        }
        const merged = Array.from(byId.values()).sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        persistCompRequests(merged, scopedVenueId);
        return merged;
      });
    };

    const syncFromRemote = async () => {
      const remote = await fetchRemoteCompRequests(scopedVenueId);
      if (!cancelled && remote && remote.length > 0) {
        mergeRemote(remote);
      }
    };

    void syncFromRemote();

    const pollId = window.setInterval(() => {
      if (document.visibilityState !== 'hidden') {
        void syncFromRemote();
      }
    }, 3000);

    const handleFocus = () => {
      void syncFromRemote();
    };
    window.addEventListener('focus', handleFocus);

    const expectedStorageKey =
      scopedVenueId === 'interpol-cebu'
        ? COMP_REQUESTS_STORAGE_KEY
        : `${COMP_REQUESTS_STORAGE_KEY}:${scopedVenueId}`;

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== expectedStorageKey) return;
      setCompRequests(loadStoredCompRequests(demoZeroBaseSpend, scopedVenueId));
    };
    window.addEventListener('storage', handleStorage);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(COMP_SYNC_CHANNEL_NAME);
        channel.onmessage = (event) => {
          if (
            event.data?.type === 'comp_requests_updated' &&
            Array.isArray(event.data.requests) &&
            (!event.data.venueId || event.data.venueId === scopedVenueId)
          ) {
            setCompRequests(event.data.requests as CompDiscountRequest[]);
          }
        };
      } catch {
        // Ignore BroadcastChannel errors
      }
    }

    const supabase = createNixSupabaseClient();
    const rtChannel = supabase
      ? supabase
          .channel(`nix-comp-requests-${scopedVenueId}-${Date.now()}`)
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'comp_requests',
              filter: `venue_id=eq.${scopedVenueId}`,
            },
            () => {
              void syncFromRemote();
            }
          )
          .subscribe()
      : null;

    return () => {
      cancelled = true;
      window.clearInterval(pollId);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('storage', handleStorage);
      channel?.close();
      if (supabase && rtChannel) {
        void supabase.removeChannel(rtChannel);
      }
    };
  }, [activeTab, demoZeroBaseSpend, scopedVenueId, staffName]);

  // Watch UPDATE transitions to 'ready' / 'poured' / 'completed' matching active staff_name
  useEffect(() => {
    if (!hydrated || !staffName) return;

    if (!initializedTicketsRef.current) {
      initializedTicketsRef.current = true;
      for (const t of tickets) {
        previousStatusesRef.current.set(t.idempotency_key, t.status);
        // Surface any already-ready ticket for this server on sign-in
        if (
          isPickupReadyStatus(t.status) &&
          staffNamesMatch(t.staff_name, staffName) &&
          !alertedReadyKeysRef.current.has(t.idempotency_key)
        ) {
          alertedReadyKeysRef.current.add(t.idempotency_key);
          setPickupAlertQueue((prev) =>
            prev.includes(t.idempotency_key) ? prev : [...prev, t.idempotency_key]
          );
        }
      }
      return;
    }

    const newlyReadyForMe: string[] = [];
    const newlyRecalled: string[] = [];

    for (const t of tickets) {
      const prevStatus = previousStatusesRef.current.get(t.idempotency_key);
      previousStatusesRef.current.set(t.idempotency_key, t.status);

      const wasClearedOrManual =
        prevStatus &&
        (isPickupReadyStatus(prevStatus) ||
          isManualOverrideStatus(prevStatus) ||
          prevStatus === 'delivered' ||
          prevStatus === 'fulfilled_bar');

      if (wasClearedOrManual && t.status === 'sent') {
        newlyRecalled.push(t.idempotency_key);
      }

      const transitionedToReady =
        isPickupReadyStatus(t.status) && (!prevStatus || !isPickupReadyStatus(prevStatus));

      if (
        transitionedToReady &&
        staffNamesMatch(t.staff_name, staffName) &&
        !alertedReadyKeysRef.current.has(t.idempotency_key)
      ) {
        alertedReadyKeysRef.current.add(t.idempotency_key);
        newlyReadyForMe.push(t.idempotency_key);
      }
    }

    if (newlyRecalled.length > 0) {
      const nowIso = new Date().toISOString();
      setRecalledTicketKeys((prev) => {
        const next = { ...prev };
        for (const key of newlyRecalled) {
          next[key] = nowIso;
        }
        return next;
      });
    }

    // Remove alerts for tickets that already became 'delivered' elsewhere
    setPickupAlertQueue((prev) => {
      const stillReady = prev.filter((key) => {
        const match = tickets.find((t) => t.idempotency_key === key);
        return Boolean(match && isPickupReadyStatus(match.status));
      });
      if (newlyReadyForMe.length === 0) {
        return stillReady.length === prev.length ? prev : stillReady;
      }
      return [...stillReady, ...newlyReadyForMe.filter((k) => !stillReady.includes(k))];
    });
  }, [hydrated, staffName, tickets]);

  // Active pickup alert ticket (head of queue)
  const activePickupTicket = useMemo(() => {
    for (const key of pickupAlertQueue) {
      const match = tickets.find(
        (t) => t.idempotency_key === key && isPickupReadyStatus(t.status)
      );
      if (match) return match;
    }
    return null;
  }, [pickupAlertQueue, tickets]);

  // Fire bright pickup chime + haptic vibration immediately & repeat every 3 seconds while overlay is open
  useEffect(() => {
    if (!activePickupTicket) return;

    playPickupChime(audioCtxRef);
    triggerPickupVibration();

    const repeatId = setInterval(() => {
      playPickupChime(audioCtxRef);
      triggerPickupVibration();
    }, 3000);

    return () => {
      clearInterval(repeatId);
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(0);
        } catch {
          // Ignore
        }
      }
    };
  }, [activePickupTicket]);

  const handleConfirmPickup = async (ticket: DrinkTicket) => {
    if (confirmingPickup) return;
    setConfirmingPickup(true);
    try {
      await markPickedUp(ticket.idempotency_key);
      setPickupAlertQueue((prev) => prev.filter((k) => k !== ticket.idempotency_key));
      showToast(`Picked up Booth ${ticket.table_id} — tap Mark Delivered at the table`, 'info');
      const tableMeta = INTERPOL_VIP_TABLES.find((t) => t.code === ticket.table_id);
      const tableLabel = tableMeta?.name || ticket.table_id;
      void sendPushNotification({
        appType: 'guest',
        tableId: ticket.table_id,
        type: 'order_update',
        title: `On the Way • Table ${tableLabel}`,
        body: `Your server is heading to ${tableLabel} with your order.`,
        tag: `order-${ticket.idempotency_key}`,
        renotify: true,
        urgent: true,
        accent: 'gold',
      });
    } finally {
      setConfirmingPickup(false);
    }
  };

  const handleMarkDelivered = async (ticket: DrinkTicket) => {
    if (confirmingPickup) return;
    setConfirmingPickup(true);
    try {
      await markDelivered(ticket.idempotency_key);
      showToast(`Confirmed delivery to Booth ${ticket.table_id}!`, 'success');
      const tableMeta = INTERPOL_VIP_TABLES.find((t) => t.code === ticket.table_id);
      const tableLabel = tableMeta?.name || ticket.table_id;
      void sendPushNotification({
        appType: 'guest',
        tableId: ticket.table_id,
        type: 'order_update',
        title: `Served • Table ${tableLabel}`,
        body: `Your order has been delivered to ${tableLabel}. Enjoy!`,
        tag: `order-${ticket.idempotency_key}`,
        renotify: true,
        urgent: true,
        accent: 'emerald',
      });
    } finally {
      setConfirmingPickup(false);
    }
  };

  // Fetch live active bookings from Supabase `public.bookings` and subscribe to Realtime INSERT/UPDATE
  useEffect(() => {
    const supabase = createNixSupabaseClient();
    if (!supabase || !scopedVenueId) {
      setLiveBookings([]);
      return;
    }

    let cancelled = false;
    let rtChannel: ReturnType<typeof supabase.channel> | null = null;
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    const resolveVenueUuid = async (): Promise<string | null> => {
      if (uuidRegex.test(scopedVenueId)) return scopedVenueId;
      try {
        const { data } = await supabase
          .from('venues')
          .select('id')
          .eq('slug', scopedVenueId)
          .maybeSingle();
        if (data?.id && uuidRegex.test(String(data.id))) {
          return String(data.id);
        }
      } catch {
        // Ignore lookup error
      }
      return null;
    };

    const fetchActiveBookings = async (venueUuid: string) => {
      try {
        const { data, error } = await supabase
          .from('bookings')
          .select('*')
          .eq('venue_id', venueUuid)
          .in('status', [
            'confirmed',
            'checked_in',
            'seated',
            'pending_checkin',
            'paid',
            'billed_out',
            'completed',
          ])
          .order('created_at', { ascending: false });

        if (!cancelled && !error && Array.isArray(data)) {
          setLiveBookings(data as Array<Record<string, unknown>>);
        }
      } catch {
        // Ignore transient fetch errors
      }
    };

    void (async () => {
      const venueUuid = await resolveVenueUuid();
      if (cancelled || !venueUuid) {
        if (!cancelled) setLiveBookings([]);
        return;
      }

      await fetchActiveBookings(venueUuid);
      if (cancelled) return;

      rtChannel = supabase
        .channel(`nix-staff-bookings-${venueUuid}-${Date.now()}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'bookings',
            filter: `venue_id=eq.${venueUuid}`,
          },
          () => {
            void fetchActiveBookings(venueUuid);
          }
        )
        .subscribe();
    })();

    const handleFocus = () => {
      void (async () => {
        const venueUuid = await resolveVenueUuid();
        if (venueUuid && !cancelled) {
          await fetchActiveBookings(venueUuid);
        }
      })();
    };
    window.addEventListener('focus', handleFocus);

    return () => {
      cancelled = true;
      window.removeEventListener('focus', handleFocus);
      if (rtChannel) {
        void supabase.removeChannel(rtChannel);
      }
    };
  }, [scopedVenueId]);

  // Direct Supabase fetch + Realtime on `public.drink_tickets` keyed by `booking_id`
  // for `status` in ['delivered', 'settled'] (never filtered by server_name).
  useEffect(() => {
    const supabase = createNixSupabaseClient();
    const bookingIds = liveBookings
      .map((row) => String(row.id || '').trim())
      .filter((id) =>
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
      );

    if (!supabase || bookingIds.length === 0) {
      setLiveBookingDrinkTotals({});
      return;
    }

    let cancelled = false;

    const fetchBookingDrinkTotals = async () => {
      try {
        const { data, error } = await supabase
          .from('drink_tickets')
          .select('id, booking_id, status, total_amount, items')
          .in('booking_id', bookingIds)
          .in('status', ['delivered', 'settled']);

        if (error) {
          console.error('[StaffPosApp] Failed to fetch drink_tickets by booking_id:', error);
          return;
        }

        if (!cancelled && Array.isArray(data)) {
          const totals: Record<string, number> = {};
          for (const row of data) {
            const bId = row.booking_id ? String(row.booking_id).trim() : '';
            if (!bId) continue;
            const amt = Number(row.total_amount ?? 0);
            const itemSum = Array.isArray(row.items)
              ? (row.items as Array<{ qty?: number; unit_price_php?: number }>).reduce(
                  (s, it) => s + Number(it.qty || 0) * Number(it.unit_price_php || 0),
                  0
                )
              : 0;
            const ticketAmount = Number.isFinite(amt) && amt > 0 ? amt : itemSum;
            totals[bId] = (totals[bId] ?? 0) + ticketAmount;
          }
          setLiveBookingDrinkTotals(totals);
        }
      } catch (err) {
        console.error('[StaffPosApp] Unexpected error fetching drink_tickets:', err);
      }
    };

    void fetchBookingDrinkTotals();

    const channel = supabase
      .channel(`nix-staff-booking-drink-totals-${scopedVenueId}-${Date.now()}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'drink_tickets',
        },
        () => {
          void fetchBookingDrinkTotals();
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, [liveBookings, scopedVenueId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const savedBrand = window.localStorage.getItem(`nix_demo_brand_mode:${scopedVenueId}`);
      setBrandMode(savedBrand === 'nix' ? 'nix' : 'interpol');
    } catch {
      setBrandMode('interpol');
    }
  }, [scopedVenueId]);

  useEffect(() => {
    const supabase = createNixSupabaseClient();
    if (!supabase) return;
    const channel = supabase
      .channel(`venue-sync:${scopedVenueId}`)
      .on('broadcast', { event: 'brand_mode' }, (msg) => {
        const nextMode = msg.payload?.brandMode === 'nix' ? 'nix' : 'interpol';
        setBrandMode(nextMode);
        if (typeof window !== 'undefined') {
          try {
            window.localStorage.setItem(`nix_demo_brand_mode:${scopedVenueId}`, nextMode);
          } catch {
            // Ignore
          }
        }
      })
      .subscribe();
    brandSyncChannelRef.current = channel;
    return () => {
      brandSyncChannelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [scopedVenueId]);

  const handleToggleBrandMode = useCallback(
    (nextMode: 'interpol' | 'nix') => {
      setBrandMode(nextMode);
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(`nix_demo_brand_mode:${scopedVenueId}`, nextMode);
        } catch {
          // Ignore
        }
      }
      if (brandSyncChannelRef.current) {
        void brandSyncChannelRef.current.send({
          type: 'broadcast',
          event: 'brand_mode',
          payload: { brandMode: nextMode },
        });
      }
    },
    [scopedVenueId]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = window.localStorage.getItem(`nix_owner_selected_night:${scopedVenueId}`);
      if (saved && saved.trim()) {
        hasExplicitNightSelectionRef.current = true;
        setSelectedEventNight(saved.trim());
      } else {
        hasExplicitNightSelectionRef.current = false;
        setSelectedEventNight('all');
      }
    } catch {
      hasExplicitNightSelectionRef.current = false;
      setSelectedEventNight('all');
    }
  }, [scopedVenueId]);

  const handleSelectEventNight = useCallback(
    (nightSlug: string) => {
      const clean = nightSlug.trim() || 'all';
      hasExplicitNightSelectionRef.current = true;
      setSelectedEventNight(clean);
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(`nix_owner_selected_night:${scopedVenueId}`, clean);
        } catch {
          // Ignore storage error
        }
      }
    },
    [scopedVenueId]
  );

  const availableEventNights = useMemo(() => {
    const bySlug = new Map<string, string>();
    for (const row of liveBookings) {
      const slug = String(row.event_night_slug || '').trim();
      if (!slug || bySlug.has(slug)) continue;
      const title = String(row.event_title || '').trim();
      const readableSlug = slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
      bySlug.set(slug, title ? `${readableSlug} • ${title}` : readableSlug);
    }
    return Array.from(bySlug.entries())
      .map(([slug, label]) => ({ slug, label }))
      .sort((a, b) => a.slug.localeCompare(b.slug));
  }, [liveBookings]);

  useEffect(() => {
    if (!hasExplicitNightSelectionRef.current && availableEventNights.length > 0) {
      setSelectedEventNight(availableEventNights[0].slug);
    }
  }, [availableEventNights]);

  const scopedLiveBookings = useMemo(() => {
    if (selectedEventNight === 'all') return liveBookings;
    return liveBookings.filter(
      (row) => String(row.event_night_slug || '').trim() === selectedEventNight
    );
  }, [liveBookings, selectedEventNight]);

  const resolveAssignedStaffDisplayName = useCallback(
    (serverKey: string): string => {
      if (!isDemoVenue) {
        const keyLower = String(serverKey || '').trim().toLowerCase();
        const member = tenantMembers.find(
          (m) =>
            m.venue_id === scopedVenueId &&
            (m.id.toLowerCase() === keyLower || m.full_name.trim().toLowerCase() === keyLower)
        );
        if (member?.full_name) {
          return member.full_name.trim();
        }
      }
      return resolveFloorServer(serverKey as Parameters<typeof resolveFloorServer>[0]).name.trim();
    },
    [isDemoVenue, scopedVenueId, tenantMembers]
  );

  const syncBookingServerAssignment = useCallback(
    async (boothCodes: string[], serverKey: string) => {
      const isUnassign = serverKey === 'unassigned' || !String(serverKey || '').trim();
      const selectedStaffName = isUnassign ? null : resolveAssignedStaffDisplayName(serverKey);
      if ((!isUnassign && !selectedStaffName) || boothCodes.length === 0) return;

      const normCodes = new Set(
        boothCodes.map((c) => c.trim().toUpperCase()).filter(Boolean)
      );
      if (normCodes.size === 0) return;

      const targetBookingRows = scopedLiveBookings.filter((row) =>
        normCodes.has(
          String(row.table_code || row.table_name || '')
            .trim()
            .toUpperCase()
        )
      );
      const targetIdSet = new Set(
        targetBookingRows.map((row) => String(row.id || '')).filter(Boolean)
      );

      // Optimistically update local liveBookings for the selected event night only
      setLiveBookings((prev) =>
        prev.map((row) => {
          const rowId = String(row.id || '');
          const rowCode = String(row.table_code || row.table_name || '')
            .trim()
            .toUpperCase();
          const rowNight = String(row.event_night_slug || '').trim();
          const nightMatches =
            selectedEventNight === 'all' || rowNight === selectedEventNight;
          if (targetIdSet.size > 0 ? targetIdSet.has(rowId) : normCodes.has(rowCode) && nightMatches) {
            return { ...row, server_name: selectedStaffName };
          }
          return row;
        })
      );

      const supabase = createNixSupabaseClient();
      if (!supabase) return;

      try {
        let venueUuid = scopedVenueId;
        const isUuid =
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            scopedVenueId
          );
        if (!isUuid) {
          const { data: venueRow, error: venueErr } = await supabase
            .from('venues')
            .select('id')
            .eq('slug', scopedVenueId)
            .maybeSingle();
          if (venueErr) {
            console.error('[StaffPosApp] Failed to resolve venue UUID for assignment:', venueErr);
            showToast(`Could not resolve venue for assignment: ${venueErr.message}`, 'warn');
            return;
          }
          if (!venueRow?.id) return;
          venueUuid = String(venueRow.id);
        }

        const matchingIds = Array.from(targetIdSet);
        const activeStatuses = ['confirmed', 'checked_in', 'seated', 'pending_checkin', 'paid'];
        let query = supabase
          .from('bookings')
          .update({ server_name: selectedStaffName })
          .eq('venue_id', venueUuid)
          .in('status', activeStatuses);

        if (selectedEventNight !== 'all') {
          query = query.eq('event_night_slug', selectedEventNight);
        }

        if (matchingIds.length > 0) {
          query = query.in('id', matchingIds);
        } else if (normCodes.size === 1) {
          query = query.ilike('table_code', Array.from(normCodes)[0]);
        } else {
          query = query.in('table_code', Array.from(normCodes));
        }

        const { data: updatedRows, error: updateErr } = await query.select(
          'id, table_code, event_night_slug, server_name, status'
        );

        if (updateErr) {
          console.error('[StaffPosApp] Failed to assign server_name on bookings:', updateErr);
          showToast(`Assignment sync failed: ${updateErr.message}`, 'warn');
          return;
        }

        if (Array.isArray(updatedRows) && updatedRows.length > 0) {
          const updatedById = new Map(updatedRows.map((r) => [String(r.id), r]));
          setLiveBookings((prev) =>
            prev.map((row) => {
              const updated = updatedById.get(String(row.id));
              return updated ? { ...row, server_name: updated.server_name } : row;
            })
          );
        }
      } catch (err) {
        console.error('[StaffPosApp] Unexpected error syncing booking assignment:', err);
        showToast(
          `Assignment sync error: ${err instanceof Error ? err.message : 'Unknown error'}`,
          'warn'
        );
      }
    },
    [resolveAssignedStaffDisplayName, scopedLiveBookings, scopedVenueId, selectedEventNight, showToast]
  );

  const handleAssignBoothWithBookingSync = useCallback(
    async (boothCode: string, serverKey: Parameters<typeof handleAssignFloorBooth>[1]) => {
      await handleAssignFloorBooth(boothCode, serverKey);
      await syncBookingServerAssignment([boothCode], serverKey);
    },
    [handleAssignFloorBooth, syncBookingServerAssignment]
  );

  const handleAssignSectionWithBookingSync = useCallback(
    async (boothCodes: string[], serverKey: Parameters<typeof handleAssignFloorSection>[1]) => {
      await handleAssignFloorSection(boothCodes, serverKey);
      await syncBookingServerAssignment(boothCodes, serverKey);
    },
    [handleAssignFloorSection, syncBookingServerAssignment]
  );

  // Scope drink_tickets to bookings in the selected event_night_slug via booking_id
  // (with safe fallback to normalized table_code only when booking_id is null on legacy rows)
  const scopedManagementTickets = useMemo(() => {
    const nonCanceled = tickets.filter(
      (t) => !['canceled', 'cancelled', 'void'].includes(String(t.status || '').toLowerCase())
    );
    if (selectedEventNight === 'all') return nonCanceled;
    const bookingIds = new Set(
      scopedLiveBookings.map((row) => String(row.id || '')).filter(Boolean)
    );
    const scopedTableCodes = new Set(
      scopedLiveBookings
        .map((row) => normalizeBoothCode(String(row.table_code || row.table_name || '')))
        .filter(Boolean)
    );
    return nonCanceled.filter((t) => {
      if (t.booking_id) {
        return bookingIds.has(String(t.booking_id));
      }
      return scopedTableCodes.has(normalizeBoothCode(t.table_id));
    });
  }, [scopedLiveBookings, selectedEventNight, tickets]);

  // Live billed-out / completed bookings total from Supabase `public.bookings` + `public.drink_tickets`
  // Scoped to the Owner/GM's selected event night
  const nightlyBilledOutMetrics = useMemo(() => {
    let billedOutRevenuePhp = 0;
    let billedOutBoothCount = 0;
    const seenIds = new Set<string>();

    for (const row of scopedLiveBookings) {
      const rowStatus = String(row.status || '').toLowerCase();
      if (rowStatus !== 'billed_out' && rowStatus !== 'completed') continue;
      const rowId = String(row.id || '');
      if (rowId && seenIds.has(rowId)) continue;
      if (rowId) seenIds.add(rowId);

      billedOutBoothCount += 1;
      const directTicketTotal = rowId ? (liveBookingDrinkTotals[rowId] ?? 0) : 0;
      const tableCode = String(row.table_code || row.table_name || '').trim().toUpperCase();
      const fallbackTicketSum = scopedManagementTickets
        .filter((t) => {
          const st = String(t.status || '').toLowerCase();
          if (st !== 'delivered' && st !== 'settled') return false;
          if (t.booking_id) {
            return rowId ? String(t.booking_id) === rowId : false;
          }
          return Boolean(tableCode && normalizeBoothCode(t.table_id) === normalizeBoothCode(tableCode));
        })
        .reduce((sum, t) => sum + getTicketTotalPhp(t), 0);
      const ticketSum = directTicketTotal > 0 ? directTicketTotal : fallbackTicketSum;
      if (ticketSum > 0) {
        billedOutRevenuePhp += ticketSum;
      } else {
        const paidPhp = Number(row.total_paid_php ?? 0);
        const depositPhp = Number(row.deposit_php ?? 0);
        billedOutRevenuePhp +=
          Number.isFinite(paidPhp) && paidPhp > 0
            ? paidPhp
            : Number.isFinite(depositPhp)
              ? depositPhp
              : 0;
      }
    }

    return { billedOutRevenuePhp, billedOutBoothCount };
  }, [liveBookingDrinkTotals, scopedLiveBookings, scopedManagementTickets]);

  const buildTablesWithLiveSpend = useCallback(
    (
      sourceBookings: Array<Record<string, unknown>>,
      sourceTickets: typeof tickets = tickets,
      strictBookingIdMatch = false
    ) => {
      const byTableCode = new Map<
        string,
        {
          id: string;
          code: string;
          name: string;
          zone: 'dj' | 'vip' | 'hightop';
          guestName: string;
          minSpendPhp: number;
          baseSpendPhp: number;
          depositPhp: number;
          capacity: number;
          status: 'available' | 'held' | 'booked' | 'seated';
          bookingStatus: string;
          eventNightSlug?: string;
          checkedInAt?: string | null;
          serverName: string;
        }
      >();

      for (const row of sourceBookings) {
        const code = String(row.table_code || row.table_name || '').trim();
        if (!code) continue;
        const rawStatus = String(row.status || '').toLowerCase();
        if (rawStatus === 'billed_out' || rawStatus === 'completed') continue;
        const normCode = code.toUpperCase();
        const existingEntry = byTableCode.get(normCode);
        if (existingEntry && existingEntry.bookingStatus === 'checked_in') continue;
        if (existingEntry && rawStatus !== 'checked_in') continue;

        const mappedStatus: 'available' | 'held' | 'booked' | 'seated' =
          rawStatus === 'checked_in' || rawStatus === 'seated' ? 'seated' : 'booked';

        const venueTableMeta = (venueTablesByVenueId[scopedVenueId] || []).find(
          (vt) => vt.code.trim().toUpperCase() === normCode
        );
        const demoMeta = INTERPOL_VIP_TABLES.find(
          (dt) => dt.code.trim().toUpperCase() === normCode
        );

        const preordered = Array.isArray(row.preordered_bottles)
          ? (row.preordered_bottles as Array<{ qty?: number; price?: number }>).reduce(
              (sum, b) => sum + Math.max(0, Number(b.qty || 0)) * Math.max(0, Number(b.price || 0)),
              0
            )
          : 0;

        byTableCode.set(normCode, {
          id: String(row.id || normCode),
          code,
          name: String(row.table_name || venueTableMeta?.name || demoMeta?.name || code),
          zone: normCode.includes('OWNER') || normCode.includes('DJ') ? 'dj' : 'vip',
          guestName: String(row.guest_name || 'VIP Guest'),
          minSpendPhp: Number(
            row.min_spend_php ?? venueTableMeta?.min_spend_php ?? demoMeta?.minSpendPhp ?? 15000
          ),
          baseSpendPhp: preordered,
          depositPhp: Number(row.deposit_php ?? 0),
          capacity: Number(
            row.guest_count ?? venueTableMeta?.capacity ?? demoMeta?.capacity ?? 6
          ),
          status: mappedStatus,
          bookingStatus: rawStatus,
          eventNightSlug: String(row.event_night_slug || '').trim() || undefined,
          checkedInAt: row.checked_in_at ? String(row.checked_in_at) : null,
          serverName: String(row.server_name || '').trim(),
        });
      }

      const sourceTables = Array.from(byTableCode.values());

      return sourceTables.map((table) => {
        const normTableCode = normalizeBoothCode(table.code);
        const directBookingSpend = liveBookingDrinkTotals[table.id];
        const fallbackTicketSpend = sourceTickets
          .filter((t) => {
            const st = String(t.status || '').toLowerCase();
            if (st !== 'delivered' && st !== 'settled') {
              return false;
            }
            if (t.booking_id) {
              return String(t.booking_id) === table.id;
            }
            return normalizeBoothCode(t.table_id) === normTableCode;
          })
          .reduce((sum, t) => sum + getTicketTotalPhp(t), 0);
        const ticketSpend =
          directBookingSpend !== undefined ? directBookingSpend : fallbackTicketSpend;
        const baseSpend = table.baseSpendPhp;
        const effectiveMinSpend = customMinSpends[table.code] ?? table.minSpendPhp;
        const grossSpendPhp = baseSpend + ticketSpend;
        const scopedComps = isDemoVenue ? compRequests : [];
        const compSummary = computeBoothCompSummary(table.code, scopedComps);
        const approvedCompPhp = compSummary.approvedDiscountPhp;
        const pendingCompCount = compSummary.pendingRequests.length;
        const currentSpendPhp = Math.max(0, grossSpendPhp - approvedCompPhp);
        const pct =
          effectiveMinSpend <= 0
            ? 100
            : Math.min(100, Math.round((currentSpendPhp / effectiveMinSpend) * 100));
        return {
          ...table,
          minSpendPhp: effectiveMinSpend,
          baseSpendPhp: baseSpend,
          grossSpendPhp,
          approvedCompPhp,
          pendingCompCount,
          currentSpendPhp,
          pct,
        };
      });
    },
    [
      compRequests,
      customMinSpends,
      isDemoVenue,
      liveBookingDrinkTotals,
      scopedVenueId,
      tickets,
      venueTablesByVenueId,
    ]
  );

  // Compute live table spend strictly from Supabase `public.bookings` scoped to active venue
  const tablesWithLiveSpend = useMemo(
    () => buildTablesWithLiveSpend(liveBookings),
    [buildTablesWithLiveSpend, liveBookings]
  );

  // Owner / GM management table list scoped to the selected event night
  const managementTablesWithLiveSpend = useMemo(
    () =>
      buildTablesWithLiveSpend(
        scopedLiveBookings,
        scopedManagementTickets,
        selectedEventNight !== 'all'
      ),
    [buildTablesWithLiveSpend, scopedLiveBookings, scopedManagementTickets, selectedEventNight]
  );

  const pendingCompRequestsCount = useMemo(
    () => compRequests.filter((r) => r.status === 'pending').length,
    [compRequests]
  );

  const handleSubmitCompRequest = useCallback((request: CompDiscountRequest) => {
    setCompRequests((prev) => {
      const next = [request, ...prev.filter((r) => r.id !== request.id)];
      persistCompRequests(next, scopedVenueId);
      return next;
    });
    void syncCompAuditSafely(request, scopedVenueId);

    if (request.status === 'approved') {
      showToast(`Applied ${request.offerSummary} on Booth ${request.tableCode}`, 'success');
    } else {
      showToast(`Sent to Owner for Approval • Booth ${request.tableCode}`, 'info');
    }
  }, [scopedVenueId, showToast]);

  const handleApproveCompRequest = useCallback((id: string) => {
    const nowIso = new Date().toISOString();
    let approvedEntry: CompDiscountRequest | null = null;

    setCompRequests((prev) => {
      const next = prev.map((req) => {
        if (req.id !== id) return req;
        approvedEntry = {
          ...req,
          status: 'approved',
          approvalMode: 'owner_approved',
          resolvedAt: nowIso,
          resolvedBy: 'Owner / GM',
        };
        return approvedEntry;
      });
      persistCompRequests(next, scopedVenueId);
      return next;
    });

    if (approvedEntry) {
      const entry = approvedEntry as CompDiscountRequest;
      void syncCompAuditSafely(entry, scopedVenueId);
      showToast(`Approved ${entry.offerSummary} • Booth ${entry.tableCode}`, 'success');
    }
  }, [scopedVenueId, showToast]);

  const handleDeclineCompRequest = useCallback((id: string) => {
    const nowIso = new Date().toISOString();
    let declinedEntry: CompDiscountRequest | null = null;

    setCompRequests((prev) => {
      const next = prev.map((req) => {
        if (req.id !== id) return req;
        declinedEntry = {
          ...req,
          status: 'declined',
          resolvedAt: nowIso,
          resolvedBy: 'Owner / GM',
        };
        return declinedEntry;
      });
      persistCompRequests(next, scopedVenueId);
      return next;
    });

    if (declinedEntry) {
      const entry = declinedEntry as CompDiscountRequest;
      void syncCompAuditSafely(entry, scopedVenueId);
      showToast(`Declined comp request for Booth ${entry.tableCode}`, 'warn');
    }
  }, [scopedVenueId, showToast]);

  const handleResetDemo = async () => {
    if (resettingDemo) return;
    setResettingDemo(true);
    try {
      await resetDemoSession();
      setCart({});
      setOrderNotes('');
      setPickupAlertQueue([]);
      setSelectedTicketKey(null);
      setCustomerTabTableCode(null);
      setSettledTabs({});
      setOutOfStockSkus({});
      setCustomMinSpends({});
      setRecalledTicketKeys({});
      setAttendanceRecords(createDefaultAttendanceRecords(Date.now()));
      setCompRequests([]);
      setCompModalState({ open: false, tableCode: null, allowTablePicker: false });
      persistCompRequests([], scopedVenueId);
      try {
        await fetch(`/api/comp-requests?venueId=${encodeURIComponent(scopedVenueId)}`, {
          method: 'DELETE',
        });
      } catch {
        // Ignore
      }
      await clearTablePagesPilotState(INTERPOL_CEBU_BRAND.venueId);
      await resetFloorAssignments();
      await reopenVenueShift();
      seenTablePageIdsRef.current.clear();
      setClockModalOpen(false);
      setWelcomeModalOpen(false);
      setClockOutSummary(null);
      setOwnerUnlocked(false);
      setOwnerPinModalOpen(false);
      setZReadOpen(false);
      setActiveTab('order');
      setStaffName(null);
      setPinGateResetNonce((n) => n + 1);
      try {
        window.localStorage.removeItem(SETTLED_TABS_STORAGE_KEY);
        window.localStorage.removeItem(OUT_OF_STOCK_STORAGE_KEY);
        window.localStorage.removeItem(CUSTOM_MIN_SPENDS_STORAGE_KEY);
        window.localStorage.removeItem(ATTENDANCE_STORAGE_KEY);
      } catch {
        // Ignore
      }
      previousStatusesRef.current.clear();
      alertedReadyKeysRef.current.clear();
      showToast('Demo VIP Patrons Reset', 'success');
    } finally {
      setResettingDemo(false);
    }
  };

  const handleToggleOutOfStock = (skuId: string) => {
    const catalogItem = liveMenuCatalog.find((item) => item.sku_id === skuId);
    const willBeOut = !outOfStockSkus[skuId];

    setOutOfStockSkus((prev) => {
      const next = { ...prev };
      if (willBeOut) {
        next[skuId] = true;
      } else {
        delete next[skuId];
      }
      try {
        const suffix = isDemoVenue ? '' : `::${scopedVenueId}`;
        window.localStorage.setItem(`${OUT_OF_STOCK_STORAGE_KEY}${suffix}`, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });

    void toggleMenuAvailability(skuId, !willBeOut).then((res) => {
      if (!res.ok) {
        showToast(`Supabase 86 sync warning: ${res.error || '0 rows updated'}`, 'warn');
      }
    });

    if (willBeOut) {
      showToast(`86'd: ${catalogItem?.shortName || skuId} — disabled on Order menu`, 'warn');
    } else {
      showToast(`Back in stock: ${catalogItem?.shortName || skuId}`, 'success');
    }
  };

  const handleRestoreAllStock = () => {
    setOutOfStockSkus({});
    try {
      window.localStorage.removeItem(OUT_OF_STOCK_STORAGE_KEY);
    } catch {
      // Ignore
    }
    showToast('All bottles & mixers restored In Stock', 'success');
  };

  const handleAdjustBoothMinSpend = (tableCode: string, nextMinPhp: number) => {
    const clamped = Math.max(0, Math.round(nextMinPhp));
    const defaultMin = INTERPOL_VIP_TABLES.find((t) => t.code === tableCode)?.minSpendPhp;

    setCustomMinSpends((prev) => {
      const next = { ...prev };
      if (defaultMin !== undefined && clamped === defaultMin) {
        delete next[tableCode];
      } else {
        next[tableCode] = clamped;
      }
      try {
        window.localStorage.setItem(CUSTOM_MIN_SPENDS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
  };

  const handleResetBoothMinSpends = () => {
    setCustomMinSpends({});
    try {
      window.localStorage.removeItem(CUSTOM_MIN_SPENDS_STORAGE_KEY);
    } catch {
      // Ignore
    }
    showToast('Booth minimums restored to default', 'info');
  };

  const updateAttendanceRecord = useCallback(
    (id: StaffProfileId, updater: (prev: StaffAttendanceRecord) => StaffAttendanceRecord) => {
      setAttendanceRecords((prev) => {
        const next: Record<StaffProfileId, StaffAttendanceRecord> = {
          ...prev,
          [id]: updater(prev[id]),
        };
        try {
          window.localStorage.setItem(ATTENDANCE_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // Ignore
        }
        return next;
      });
    },
    []
  );

  const handleRecordBlockedAttempt = useCallback(
    (id: StaffProfileId) => {
      const current = attendanceRecords[id];
      const elig = evaluateClockInEligibility(current);
      const reasons = [elig.geofenceRejection, elig.scheduleRejection].filter(Boolean).join(' • ');
      const nowIso = new Date().toISOString();

      updateAttendanceRecord(id, (prev) => ({
        ...prev,
        blockedAttemptCount: prev.blockedAttemptCount + 1,
        lastBlockedAttemptAt: nowIso,
        lastBlockedReason: reasons || 'Outside shift/geofence window',
      }));
      showToast(
        `${current.shortName}: Clock-In Blocked — logged to Owner Roster`,
        'warn'
      );
    },
    [attendanceRecords, showToast, updateAttendanceRecord]
  );

  const handleClockIn = useCallback(
    (id: StaffProfileId) => {
      const current = attendanceRecords[id];
      const elig = evaluateClockInEligibility(current);
      if (!elig.canClockIn) {
        handleRecordBlockedAttempt(id);
        return;
      }

      const nowIso = new Date().toISOString();
      updateAttendanceRecord(id, (prev) => ({
        ...prev,
        clockedIn: true,
        clockedInAt: nowIso,
        gpsVerified: elig.withinGeofence,
      }));
      setClockModalOpen(false);
      showToast(
        current.ownerShiftOverride
          ? `${current.shortName} Clocked In (Owner Shift Override)`
          : `${current.shortName} Clocked In • GPS Verified (${elig.distanceLabel})`,
        'success'
      );
    },
    [attendanceRecords, handleRecordBlockedAttempt, showToast, updateAttendanceRecord]
  );

  const handleClockOut = useCallback(
    (id: StaffProfileId) => {
      const current = attendanceRecords[id];
      const clockOutMs = Date.now();
      const nowIso = new Date(clockOutMs).toISOString();
      const summary = buildShiftClockOutSummary(current, tickets, clockOutMs);

      updateAttendanceRecord(id, (prev) => ({
        ...prev,
        clockedIn: false,
        clockedOutAt: nowIso,
      }));

      // Immediately lock the device back to the INTERPOL / STAFF PIN screen & display Shift Summary
      setClockOutSummary(summary);
      setClockModalOpen(false);
      setWelcomeModalOpen(false);
      setHeaderMenuOpen(false);
      setOwnerUnlocked(false);
      setOwnerPinModalOpen(false);
      setZReadOpen(false);
      setSelectedTicketKey(null);
      setCustomerTabTableCode(null);
      setActiveTab('order');
      setStaffName(null);
      clearLocalDeviceStaffSession([activeTenantVenue?.slug || '', scopedVenueId]);
      setPinGateResetNonce((n) => n + 1);
    },
    [activeTenantVenue?.slug, attendanceRecords, scopedVenueId, tickets, updateAttendanceRecord]
  );

  // Tactile Press-and-Hold Orb Clock-In (persists clocked_in_at cleanly)
  const handleOrbClockIn = useCallback(
    (id: StaffProfileId, timestampIso: string) => {
      const current = attendanceRecords[id];
      updateAttendanceRecord(id, (prev) => ({
        ...prev,
        clockedIn: true,
        clockedInAt: timestampIso,
        gpsVerified: true,
      }));
      void syncStaffShiftSafely({
        staffId: id,
        staffName: current?.name || staffName || id,
        event: 'clock_in',
        timestampIso,
        venueId: scopedVenueId,
        eventNightSlug:
          selectedEventNight === 'all'
            ? availableEventNights[0]?.slug || 'live'
            : selectedEventNight,
        role: staffRole === 'owner' || staffRole === 'gm' ? staffRole : 'server',
      });
    },
    [
      attendanceRecords,
      availableEventNights,
      scopedVenueId,
      selectedEventNight,
      staffName,
      staffRole,
      updateAttendanceRecord,
    ]
  );

  // Tactile 3.0s Press-and-Hold Countdown Clock-Out (records clocked_out_at & returns cleanly to TAP TO LOGIN orb)
  const handleOrbClockOut = useCallback(
    (id: StaffProfileId, timestampIso: string) => {
      const current = attendanceRecords[id];
      updateAttendanceRecord(id, (prev) => ({
        ...prev,
        clockedIn: false,
        clockedOutAt: timestampIso,
      }));
      void syncStaffShiftSafely({
        staffId: id,
        staffName: current?.name || staffName || id,
        event: 'clock_out',
        timestampIso,
        venueId: scopedVenueId,
        eventNightSlug:
          selectedEventNight === 'all'
            ? availableEventNights[0]?.slug || 'live'
            : selectedEventNight,
        role: staffRole === 'owner' || staffRole === 'gm' ? staffRole : 'server',
      });

      setClockOutSummary(null);
      setClockModalOpen(false);
      setWelcomeModalOpen(false);
      setHeaderMenuOpen(false);
      setOwnerUnlocked(false);
      setOwnerPinModalOpen(false);
      setZReadOpen(false);
      setSelectedTicketKey(null);
      setCustomerTabTableCode(null);
      setActiveTab('order');
      setStaffName(null);
      clearLocalDeviceStaffSession([activeTenantVenue?.slug || '', scopedVenueId]);
      setPinGateResetNonce((n) => n + 1);
    },
    [
      activeTenantVenue?.slug,
      attendanceRecords,
      availableEventNights,
      scopedVenueId,
      selectedEventNight,
      staffName,
      staffRole,
      updateAttendanceRecord,
    ]
  );

  // Hydrate open clock-in state from Supabase public.staff_shifts on mount/venue switch
  useEffect(() => {
    let cancelled = false;
    void fetchOpenStaffShifts(scopedVenueId).then((openShifts) => {
      if (cancelled || openShifts.length === 0) return;
      setAttendanceRecords((prev) => {
        const next = { ...prev };
        let changed = false;
        for (const shift of openShifts) {
          const match = findAttendanceByStaffName(next, shift.staff_name);
          if (match) {
            next[match.id] = {
              ...match,
              clockedIn: true,
              clockedInAt: shift.clock_in_at,
              clockedOutAt: null,
            };
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [scopedVenueId]);

  const handleToggleShiftOverride = useCallback(
    (id: StaffProfileId) => {
      const current = attendanceRecords[id];
      const nextOverride = !current.ownerShiftOverride;
      updateAttendanceRecord(id, (prev) => ({
        ...prev,
        ownerShiftOverride: nextOverride,
      }));
      showToast(
        nextOverride
          ? `Shift Override approved for ${current.shortName} — clock-in authorized`
          : `Shift Override revoked for ${current.shortName}`,
        nextOverride ? 'success' : 'warn'
      );
    },
    [attendanceRecords, showToast, updateAttendanceRecord]
  );

  const activeAttendance = useMemo(
    () => findAttendanceByStaffName(attendanceRecords, staffName),
    [attendanceRecords, staffName]
  );

  const activeAttendanceEligibility = useMemo(
    () => (activeAttendance ? evaluateClockInEligibility(activeAttendance) : null),
    [activeAttendance]
  );

  const handleConfirmTabSettlement = (record: SettledTabRecord) => {
    setSettledTabs((prev) => {
      const next = { ...prev, [record.tableCode]: record };
      try {
        const suffix = isDemoVenue ? '' : `::${scopedVenueId}`;
        window.localStorage.setItem(`${SETTLED_TABS_STORAGE_KEY}${suffix}`, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
    void settleBooth({
      tableCode: record.tableCode,
      venueId: scopedVenueId,
      staffName: staffName || 'VIP Server',
      method: record.method,
      referenceNo: record.referenceId,
      amountPaidPhp: record.amountPaidPhp,
      receiptImageUrl: record.receiptImageUrl ?? null,
    });

    // Mark active booking(s) for this table as 'billed_out' in Supabase so guest-web transitions to post-night survey
    const supabase = createNixSupabaseClient();
    if (supabase) {
      void (async () => {
        try {
          const uuidRegex =
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
          let targetVenueUuid = scopedVenueId;
          if (!uuidRegex.test(targetVenueUuid)) {
            const { data: vRow } = await supabase
              .from('venues')
              .select('id')
              .eq('slug', targetVenueUuid)
              .maybeSingle();
            if (vRow?.id) targetVenueUuid = String(vRow.id);
          }
          if (uuidRegex.test(targetVenueUuid)) {
            const { error: billErr } = await supabase
              .from('bookings')
              .update({ status: 'billed_out', total_paid_php: record.amountPaidPhp })
              .eq('venue_id', targetVenueUuid)
              .ilike('table_code', record.tableCode)
              .in('status', ['checked_in', 'seated', 'confirmed', 'pending_checkin', 'paid']);
            if (billErr) {
              await supabase
                .from('bookings')
                .update({ status: 'billed_out' })
                .eq('venue_id', targetVenueUuid)
                .ilike('table_code', record.tableCode)
                .in('status', ['checked_in', 'seated', 'confirmed', 'pending_checkin', 'paid']);
            }
          }
        } catch {
          // Ignore if bookings table or status update is unavailable
        }
      })();
    }
    showToast(
      `Booth ${record.tableCode} Tab Settled (${formatPaymentMethodLabel(record.method)})`,
      'success'
    );
  };

  const activeCustomerTabTable = useMemo(
    () =>
      customerTabTableCode
        ? tablesWithLiveSpend.find((t) => t.code === customerTabTableCode) || null
        : null,
    [customerTabTableCode, tablesWithLiveSpend]
  );

  const selectedDetailTicket = useMemo(
    () =>
      selectedTicketKey
        ? tickets.find((t) => t.idempotency_key === selectedTicketKey) || null
        : null,
    [selectedTicketKey, tickets]
  );

  const selectedDetailTableStats = useMemo(() => {
    if (!selectedDetailTicket) return { spent: 0, minSpend: 15000 };
    const match = tablesWithLiveSpend.find((t) => t.code === selectedDetailTicket.table_id);
    return {
      spent: match?.currentSpendPhp ?? 0,
      minSpend: match?.minSpendPhp ?? 15000,
    };
  }, [selectedDetailTicket, tablesWithLiveSpend]);

  // Role-scoped VIP booths from live public.bookings:
  // - Owner / GM / Manager: all active venue bookings
  // - Regular Server / Staff: strictly bookings where server_name matches logged-in staffName (empty if none)
  const activeBooths = useMemo(() => {
    const isManagement = ownerUnlocked || staffRole === 'owner' || staffRole === 'gm';
    const cleanStaff = (staffName || '').trim().toLowerCase();
    const firstToken = cleanStaff.split(/[\s(]+/)[0] || cleanStaff;

    const list = isManagement
      ? tablesWithLiveSpend
      : tablesWithLiveSpend.filter((t) => {
          const bStatus = String((t as typeof t & { bookingStatus?: string }).bookingStatus || '').toLowerCase();
          if (bStatus !== 'checked_in') return false;
          const bookingServer = ((t as typeof t & { serverName?: string }).serverName || '')
            .trim()
            .toLowerCase();
          if (!bookingServer || !cleanStaff) return false;
          if (bookingServer === cleanStaff) return true;
          const bookingFirst = bookingServer.split(/[\s(]+/)[0] || bookingServer;
          return Boolean(firstToken && bookingFirst === firstToken);
        });

    return [...list].sort((a, b) => {
      const aIdx = BOOTH_PRIORITY_ORDER.indexOf(a.code.toUpperCase());
      const bIdx = BOOTH_PRIORITY_ORDER.indexOf(b.code.toUpperCase());
      if (aIdx !== -1 && bIdx !== -1) return aIdx - bIdx;
      if (aIdx !== -1) return -1;
      if (bIdx !== -1) return 1;
      return a.code.localeCompare(b.code);
    });
  }, [ownerUnlocked, staffName, staffRole, tablesWithLiveSpend]);

  const isManagementView = ownerUnlocked || staffRole === 'owner' || staffRole === 'gm';
  const activeTable = isManagementView
    ? activeBooths.find((t) => t.code === selectedTableId) ||
      tablesWithLiveSpend.find((t) => t.code === selectedTableId) ||
      activeBooths[0] ||
      tablesWithLiveSpend[0] ||
      null
    : activeBooths.find((t) => t.code === selectedTableId) || activeBooths[0] || null;
  const activeTableCode = activeTable?.code || selectedTableId || '';

  const [optimisticSecurityAlertBooth, setOptimisticSecurityAlertBooth] = useState<{
    code: string;
    nonce: number;
  } | null>(null);
  const logoSilentTapTimestampsRef = useRef<number[]>([]);

  const handleHeaderLogoSilentTap = useCallback(() => {
    if (!staffName || !activeTable || ownerUnlocked) return;
    const now = Date.now();
    const prev = logoSilentTapTimestampsRef.current;
    const lastTap = prev[prev.length - 1];
    if (lastTap !== undefined && now - lastTap > 600) {
      logoSilentTapTimestampsRef.current = [now];
      return;
    }
    const recent = prev.filter((t) => now - t <= 3000);
    recent.push(now);
    logoSilentTapTimestampsRef.current = recent;
    if (recent.length < 10) return;

    logoSilentTapTimestampsRef.current = [];
    setOptimisticSecurityAlertBooth({ code: activeTable.code, nonce: now });
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(100);
      } catch {
        // Ignore
      }
    }

    const supabase = createNixSupabaseClient();
    if (!supabase) return;
    void (async () => {
      try {
        let vUuid = scopedVenueId;
        const isUuid =
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(vUuid);
        if (!isUuid) {
          const { data } = await supabase
            .from('venues')
            .select('id')
            .eq('slug', vUuid)
            .maybeSingle();
          if (data?.id) vUuid = String(data.id);
        }
        const isFinalUuid =
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(vUuid);
        if (!isFinalUuid) return;

        const isBookingUuid =
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            String(activeTable.id || '')
          );
        const { error } = await supabase.from('security_alerts').insert({
          venue_id: vUuid,
          booking_id: isBookingUuid ? activeTable.id : null,
          event_night_slug:
            (activeTable as typeof activeTable & { eventNightSlug?: string }).eventNightSlug ||
            'live',
          table_code: activeTable.code,
          server_name: staffName.trim(),
          status: 'active',
        });
        if (error) {
          console.error('[StaffPosApp] Failed to insert security_alert:', error);
        }
      } catch (err) {
        console.error('[StaffPosApp] Unexpected error inserting security_alert:', err);
      }
    })();
  }, [activeTable, ownerUnlocked, scopedVenueId, staffName]);

  const {
    items: liveMenuCatalog,
    outOfStockSlugs: liveMenuOutOfStockSlugs,
    toggleItemAvailability: toggleMenuAvailability,
  } = useLiveMenuCatalog(activeTenantVenue?.slug || 'interpol-cebu');

  // Keep Staff POS 86'd SKUs synced in real time with Bar Display Quick 86 & Supabase menu_items
  useEffect(() => {
    setOutOfStockSkus((prev) => {
      const prevKeys = Object.keys(prev).sort().join(',');
      const nextKeys = Object.keys(liveMenuOutOfStockSlugs).sort().join(',');
      if (prevKeys === nextKeys) return prev;
      return { ...liveMenuOutOfStockSlugs };
    });
  }, [liveMenuOutOfStockSlugs]);

  const cartItems = useMemo<DrinkTicketItem[]>(() => {
    const resolved: DrinkTicketItem[] = [];
    for (const [cartKey, qty] of Object.entries(cart)) {
      if (!qty || qty <= 0) continue;
      const line = resolveCartLineItem(cartKey, qty, liveMenuCatalog);
      if (line) resolved.push(line);
    }
    return resolved;
  }, [cart, liveMenuCatalog]);

  const adjustCart = (skuId: string, delta: number) => {
    if (isBarClosedForNight && delta > 0) {
      showToast('Bar Closed for the Night — only tab review & Bill Out remain active.', 'warn');
      return;
    }
    if (activeAttendance && !activeAttendance.clockedIn) {
      setClockModalOpen(true);
      showToast('Clock in to unlock order entry', 'warn');
      return;
    }
    const { baseSlug } = parseCartSkuKey(skuId);
    const catalogMatch = liveMenuCatalog.find((c) => c.sku_id === baseSlug || c.slug === baseSlug);
    const isItem86 = Boolean(
      outOfStockSkus[baseSlug] ||
        catalogMatch?.is_available === false ||
        catalogMatch?.eighty_sixed === true
    );
    if (delta > 0 && isItem86) {
      showToast(`${catalogMatch?.shortName || 'Item'} is 86'd / Out of Stock`, 'warn');
      return;
    }
    setCart((prev) => {
      const nextQty = Math.max(0, (prev[skuId] ?? 0) + delta);
      if (nextQty === 0) {
        const clone = { ...prev };
        delete clone[skuId];
        return clone;
      }
      return { ...prev, [skuId]: nextQty };
    });
  };

  const handleSendToBar = async (): Promise<boolean> => {
    if (isBarClosedForNight) {
      showToast('Bar Closed for the Night — new drink orders are disabled.', 'warn');
      return false;
    }
    if (cartItems.length === 0 || submitting) return false;

    // Cart & Order Submission Guard: block dispatch if any item in cart was marked 86'd
    const blockedCartItems = cartItems.filter((ci) => {
      const { baseSlug } = parseCartSkuKey(ci.sku_id);
      const match = liveMenuCatalog.find((c) => c.sku_id === baseSlug || c.slug === baseSlug);
      return Boolean(
        outOfStockSkus[baseSlug] ||
          match?.is_available === false ||
          match?.eighty_sixed === true
      );
    });
    if (blockedCartItems.length > 0) {
      const names = blockedCartItems.map((ci) => ci.name).join(', ');
      showToast(`Remove 86'd / Out of Stock item(s) before sending: ${names}`, 'warn');
      return false;
    }
    if (!activeTable?.code) {
      showToast('No active booth selected.', 'warn');
      return false;
    }
    unlockStaffAudio(audioCtxRef);
    setSubmitting(true);
    try {
      const normalizedTableCode = activeTable.code.trim().toUpperCase();
      const matchingBooking = liveBookings.find(
        (b) => String(b.table_code || '').trim().toUpperCase() === normalizedTableCode
      );
      const created = await submit({
        table_id: activeTable.code,
        booking_id: matchingBooking?.id ? String(matchingBooking.id) : undefined,
        items: cartItems,
        staff_name: staffName || 'Demo Server',
        notes: orderNotes.trim() || undefined,
        venue_id: scopedVenueId,
      });

      // If ordering a fresh round on a previously settled booth, reopen it locally
      if (settledTabs[activeTable.code]) {
        setSettledTabs((prev) => {
          const next = { ...prev };
          delete next[activeTable.code];
          try {
            window.localStorage.setItem(SETTLED_TABS_STORAGE_KEY, JSON.stringify(next));
          } catch {
            // Ignore
          }
          return next;
        });
      }

      setCart({});
      setOrderNotes('');

      if (created.status === 'cached') {
        showToast(
          `Offline: Ticket for ${activeTable.code} cached in IndexedDB — auto-retrying`,
          'warn'
        );
      } else {
        showToast(`Dispatched ${activeTable.code} order to Bar Kiosk!`, 'success');
        const firstItem = cartItems[0];
        const summary =
          cartItems.length > 1 && firstItem
            ? `${firstItem.qty}× ${firstItem.name} +${cartItems.length - 1} more`
            : firstItem
            ? `${firstItem.qty}× ${firstItem.name}`
            : 'New VIP bottle order';
        void sendPushNotification({
          appType: 'bar',
          tableId: activeTable.code,
          title: `New VIP Ticket • ${activeTable.code}`,
          body: `${summary} (by ${staffName || 'Server'})`,
          tag: `bar-order-${activeTable.code}`,
          urgent: true,
          accent: 'gold',
        });
        void sendPushNotification({
          appType: 'guest',
          tableId: activeTable.code,
          type: 'order_update',
          title: `Order Confirmed • Table ${activeTable.name}`,
          body: `Your order for ${activeTable.name} has been confirmed.`,
          tag: `order-${created.idempotency_key}`,
          renotify: true,
          urgent: true,
          accent: 'violet',
        });
      }
      return true;
    } finally {
      setSubmitting(false);
    }
  };

  const handleManualOverride = async (ticket: DrinkTicket) => {
    await fulfillManually(ticket.idempotency_key);
    showToast(
      `${ticket.table_id} marked RUN MANUALLY — IndexedDB sync cancelled & Bar alerted`,
      'warn'
    );
  };

  const activePromoRef = (customRef.trim() || selectedRef).toLowerCase().replace(/[^a-z0-9_-]/g, '');
  // Master EOD CSV Export + Owner/GM Email Handoff
  const handleFinalizeMasterEodCsv = useCallback(() => {
    const now = new Date();
    const dateStamp = now.toISOString().slice(0, 10);
    const csvEscape = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;

    const header = [
      'Booth',
      'Status',
      'Guest',
      'Assigned Server',
      'Min Spend (PHP)',
      'Deposit Credited (PHP)',
      'Gross Spend (PHP)',
      'Approved Comps (PHP)',
      'Net Spend (PHP)',
      'Settled Method',
      'Settled Amount (PHP)',
    ];

    const rows = tablesWithLiveSpend.map((table) => {
      const code = table.code.trim().toUpperCase();
      const settled = settledTabs[code];
      const server = getAssignedServerForBooth(code, floorAssignments).name;
      return [
        table.code,
        settled ? 'SETTLED' : table.status.toUpperCase(),
        table.guestName,
        server,
        table.minSpendPhp,
        table.depositPhp,
        table.grossSpendPhp,
        table.approvedCompPhp,
        table.currentSpendPhp,
        settled ? formatPaymentMethodLabel(settled.method) : 'OPEN',
        settled ? settled.amountPaidPhp : 0,
      ]
        .map(csvEscape)
        .join(',');
    });

    const totalVolume = tablesWithLiveSpend.reduce((s, t) => s + t.currentSpendPhp, 0);
    const totalComps = tablesWithLiveSpend.reduce((s, t) => s + t.approvedCompPhp, 0);
    const footerRows = [
      '',
      [
        'MASTER EOD SUMMARY',
        `Shift Status: ${venueShift.shift_status}`,
        `Bar Reconciled By: ${venueShift.reconciled_by || 'Bar Lead'}`,
        `Total VIP Volume: ${totalVolume}`,
        `Total Comps: ${totalComps}`,
        `Generated: ${now.toISOString()}`,
      ]
        .map(csvEscape)
        .join(','),
    ];

    const csvContent = [header.map(csvEscape).join(','), ...rows, ...footerRows].join('\n');

    try {
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Interpol-Cebu-Master-EOD-${dateStamp}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch {
      // Ignore download errors in restricted browsers
    }

    const emailSubject = encodeURIComponent(
      `Interpol Cebu Master EOD Report — ${dateStamp} (${formatPhpCurrency(totalVolume)})`
    );
    const emailBody = encodeURIComponent(
      [
        `Interpol Cebu Master EOD Summary (${dateStamp})`,
        `Bar Ledger Reconciled By: ${venueShift.reconciled_by || 'Bar Lead'}`,
        `Total Nightly VIP Volume: ${formatPhpCurrency(totalVolume)}`,
        `Total Approved Comps: ${formatPhpCurrency(totalComps)}`,
        `Total Bar Tickets: ${tickets.length}`,
        '',
        `Attached / downloaded file: Interpol-Cebu-Master-EOD-${dateStamp}.csv`,
      ].join('\n')
    );

    try {
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(csvContent);
      }
      window.open(
        `mailto:owner@interpolcebu.ph,gm@interpolcebu.ph?subject=${emailSubject}&body=${emailBody}`,
        '_self'
      );
    } catch {
      // Ignore mailto errors
    }

    showToast('Master EOD CSV downloaded & Owner/GM email prepared', 'success');
  }, [
    floorAssignments,
    settledTabs,
    showToast,
    tablesWithLiveSpend,
    tickets.length,
    venueShift.reconciled_by,
    venueShift.shift_status,
  ]);

  const generatedLink = `https://interpol.nix.ph/?ref=${activePromoRef || 'marco'}`;

  const handleCopyPromoterLink = async () => {
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(generatedLink);
        ok = true;
      } else {
        ok = legacyCopy(generatedLink);
      }
    } catch {
      ok = legacyCopy(generatedLink);
    }

    setCopiedLink(ok);
    let msg = ok ? `Copied ${generatedLink}` : 'Copy failed';
    if (msg === lastCopyMsgRef.current) msg += '\u00A0';
    lastCopyMsgRef.current = msg;
    setLiveCopyAnnouncement(msg);
    showToast(
      ok ? `Promoter link copied: ?ref=${activePromoRef}` : 'Clipboard unavailable',
      ok ? 'success' : 'warn'
    );
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const ticketsNewestFirst = useMemo(
    () =>
      tickets
        .filter(
          (t) =>
            !(
              t.items.length === 0 &&
              (t.status === 'settled' || t.status === 'paid' || t.status === 'closed')
            )
        )
        .sort(
          (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        ),
    [tickets]
  );

  const cachedCount = tickets.filter((t) => t.status === 'cached').length;
  const activeSentCount = tickets.filter((t) => t.status === 'sent').length;
  const readyAtBarCount = tickets.filter((t) => isPickupReadyStatus(t.status)).length;
  const isOwnerView = (activeTab === 'owner' || activeTab === 'owner_ops') && ownerUnlocked;

  const [bootTimeoutReached, setBootTimeoutReached] = useState(false);

  const venueLoading = !tenantHydrated;
  const effectiveShiftHydrated = !staffName || shiftHydrated;
  const sessionHydrated =
    effectiveShiftHydrated && (!oauthUserEmail || isSuperAdmin || onboardingCompleted !== null);
  const isAppReady = bootTimeoutReached || (!authHydrating && !venueLoading && sessionHydrated);

  useEffect(() => {
    if (isAppReady) return;
    const timeoutId = window.setTimeout(() => {
      console.debug('[Nix Boot] Safety timeout reached; forcing isAppReady', {
        authHydrating,
        venueLoading,
        tenantHydrated,
        shiftHydrated,
        effectiveShiftHydrated,
        oauthUserEmail,
        isSuperAdmin,
        onboardingCompleted,
        staffName,
      });
      setBootTimeoutReached(true);
    }, 5000);
    return () => window.clearTimeout(timeoutId);
  }, [
    authHydrating,
    effectiveShiftHydrated,
    isAppReady,
    isSuperAdmin,
    oauthUserEmail,
    onboardingCompleted,
    shiftHydrated,
    staffName,
    tenantHydrated,
    venueLoading,
  ]);

  if (!isAppReady) {
    return (
      <main className="relative h-[100dvh] min-h-[100dvh] w-full max-w-[430px] bg-[#0F0A1A] flex items-center justify-center overflow-hidden pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
        <div className="w-8 h-8 rounded-full border-2 border-purple-400/20 border-t-amber-300/70 animate-spin" />
      </main>
    );
  }

  if (isQrScannerMode && staffName) {
    return (
      <StaffQrScannerView
        venueId={scopedVenueId}
        venueName={activeTenantVenue?.name || 'Interpol'}
        onExit={() => {
          clearLocalDeviceStaffSession([activeTenantVenue?.slug || '', scopedVenueId]);
          setIsQrScannerMode(false);
          setStaffName(null);
          setOwnerUnlocked(false);
          setPinGateResetNonce((n) => n + 1);
        }}
      />
    );
  }

  if (isSecurityMode && staffName) {
    return (
      <StaffSecurityView
        venueId={scopedVenueId}
        venueName={activeTenantVenue?.name || 'Interpol'}
        onExit={() => {
          clearLocalDeviceStaffSession([activeTenantVenue?.slug || '', scopedVenueId]);
          setIsSecurityMode(false);
          setStaffName(null);
          setOwnerUnlocked(false);
          setPinGateResetNonce((n) => n + 1);
        }}
      />
    );
  }

  return (
    <>
      {/* Toast Layer */}
      <div
        role="status"
        aria-live="polite"
        className="fixed top-[max(env(safe-area-inset-top),12px)] inset-x-0 z-50 flex justify-center px-4 pointer-events-none"
      >
        {toast && (
          <div
            className={`px-3.5 py-2 rounded-full border text-xs font-semibold backdrop-blur-md shadow-xl ${
              toast.tone === 'success'
                ? 'bg-emerald-950/95 border-emerald-400/50 text-emerald-200'
                : toast.tone === 'warn'
                  ? 'bg-amber-950/95 border-amber-400/50 text-amber-200'
                  : 'bg-velvet/95 border-purple-400/50 text-purple-100'
            }`}
          >
            {toast.text}
          </div>
        )}
      </div>

      {/* Locked 100dvh Seamless Midnight-Purple Mobile BYOD Container (Zero Outer Border) */}
      <main className="relative h-[100dvh] min-h-[100dvh] w-full max-w-[430px] bg-transparent flex flex-col overflow-hidden pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
        {authHydrating && !staffName ? (
          <div className="flex-1 flex items-center justify-center bg-[#07050f]">
            <div className="w-8 h-8 rounded-full border-2 border-purple-400/25 border-t-amber-300 animate-spin" />
          </div>
        ) : !staffName ? (
          <StaffPinGate
            key={pinGateResetNonce}
            resetNonce={pinGateResetNonce}
            attendanceRecords={attendanceRecords}
            isDemoVenue={isDemoVenue}
            brandMode={brandMode}
            venueId={scopedVenueId}
            venueMembers={tenantMembers.filter((m) => m.venue_id === scopedVenueId)}
            gmMembers={tenantMembers.filter(
              (m) => m.venue_id === scopedVenueId && m.role === 'gm'
            )}
            onOrbClockIn={handleOrbClockIn}
            onUnlock={(name, options) => {
              unlockStaffAudio(audioCtxRef);
              initializedTicketsRef.current = false;
              previousStatusesRef.current.clear();
              alertedReadyKeysRef.current.clear();
              setPickupAlertQueue([]);
              setClockOutSummary(null);
              setStaffName(name);
              const sessionKeys = [activeTenantVenue?.slug || '', scopedVenueId];
              if (options?.isQrScanner) {
                writeLocalDeviceStaffSession(sessionKeys, {
                  id: 'qr-scanner',
                  name,
                  role: 'qr_scanner',
                  isOwner: false,
                  isQrScanner: true,
                  isSecurity: false,
                  loggedInAt: new Date().toISOString(),
                });
                setIsQrScannerMode(true);
                setIsSecurityMode(false);
                setOwnerUnlocked(false);
                setClockModalOpen(false);
                setWelcomeModalOpen(false);
                return;
              }
              if (options?.isSecurity) {
                if (typeof window !== 'undefined' && typeof Notification !== 'undefined') {
                  try {
                    void Notification.requestPermission();
                  } catch {
                    // Ignore
                  }
                }
                writeLocalDeviceStaffSession(sessionKeys, {
                  id: 'security',
                  name,
                  role: 'security',
                  isOwner: false,
                  isQrScanner: false,
                  isSecurity: true,
                  loggedInAt: new Date().toISOString(),
                });
                setIsSecurityMode(true);
                setIsQrScannerMode(false);
                setOwnerUnlocked(false);
                setClockModalOpen(false);
                setWelcomeModalOpen(false);
                return;
              }
              setIsQrScannerMode(false);
              setIsSecurityMode(false);
              const resolvedRole = options?.role ?? (options?.isOwner ? 'owner' : 'staff');
              writeLocalDeviceStaffSession(sessionKeys, {
                id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
                name,
                role: resolvedRole,
                isOwner: Boolean(options?.isOwner),
                isQrScanner: false,
                loggedInAt: new Date().toISOString(),
              });
              setStaffRole(resolvedRole);
              if (options?.isOwner) {
                setOwnerUnlocked(true);
                setClockModalOpen(false);
                setWelcomeModalOpen(false);
                setActiveTab('owner');
              } else {
                setOwnerUnlocked(false);
                setClockModalOpen(false);
                setActiveTab('order');
                const serverKey = resolveFloorServer(name).key;
                const firstAssigned = BOOTH_PRIORITY_ORDER.find(
                  (code) => getAssignedServerForBooth(code, floorAssignments).key === serverKey
                );
                if (firstAssigned) {
                  setSelectedTableId(firstAssigned);
                }
                // Morph directly from the login Hero Orb into the live Order / Booth Orb without an interrupting modal
                setWelcomeModalOpen(false);
              }
            }}
          />
        ) : (
          <>
            {/* Seamless Unclipped Interpol Cat Emblem Header (Zero Border / Divider Line) */}
            <header className="relative z-50 shrink-0 bg-transparent overflow-visible px-4 pt-[max(env(safe-area-inset-top),12px)] pb-2 min-h-[132px]">
              <div className="relative flex items-center justify-center overflow-visible min-h-[124px]">
                {/* Soft Radial Ambient Backlight + Full Unclipped Interpol Black-Cat Emblem */}
                <div
                  className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-visible"
                  aria-hidden="true"
                >
                  <div
                    className={`pointer-events-none absolute w-56 h-56 rounded-full ${
                      isOwnerView
                        ? 'bg-[radial-gradient(circle,rgba(245,158,11,0.22)_0%,rgba(180,83,9,0.08)_42%,transparent_68%)]'
                        : 'bg-[radial-gradient(circle,rgba(168,85,247,0.20)_0%,rgba(88,28,135,0.07)_42%,transparent_68%)]'
                    }`}
                  />
                </div>

                {/* Symmetrical Centered Lockup (NIX MASTER vs INTERPOL) */}
                <div
                  onClick={handleHeaderLogoSilentTap}
                  className="relative z-10 flex flex-col items-center justify-center text-center select-none px-12"
                  style={{
                    transform: 'translateZ(0)',
                    willChange: 'opacity',
                    touchAction: 'manipulation',
                    WebkitTouchCallout: 'none',
                  }}
                >
                  {isSuperAdmin && superAdminMode === 'master' ? (
                    <div className="flex flex-col items-center justify-center py-2">
                      <span className="text-[9px] font-extrabold uppercase tracking-[0.28em] text-amber-300/85">
                        SaaS Platform Console
                      </span>
                      <h1 className="font-display font-extrabold text-2xl sm:text-[28px] tracking-[0.18em] uppercase text-white drop-shadow-[0_2px_14px_rgba(245,158,11,0.35)] mt-0.5">
                        NIX MASTER
                      </h1>
                    </div>
                  ) : brandMode === 'nix' ? (
                    <h1 className="leading-none flex items-center justify-center py-0.5">
                      <div
                        data-header-logo
                        style={{ transform: 'translateZ(0)', willChange: 'opacity' }}
                        className={isSplashActive ? 'opacity-0 pointer-events-none' : 'opacity-100'}
                      >
                        <NixBrandLogo variant="header" />
                      </div>
                    </h1>
                  ) : isDemoVenue ? (
                    <h1 className="leading-none flex items-center justify-center">
                      <img
                        data-header-logo
                        src="/interpol-logo.png"
                        alt="Interpol"
                        width={256}
                        height={116}
                        loading="eager"
                        decoding="sync"
                        style={{ transform: 'translateZ(0)', willChange: 'opacity' }}
                        className={`w-52 sm:w-64 h-auto object-contain drop-shadow-[0_2px_12px_rgba(7,4,15,0.95)] ${
                          isSplashActive ? 'opacity-0 pointer-events-none' : 'opacity-100'
                        }`}
                      />
                    </h1>
                  ) : activeTenantVenue?.logo_url ? (
                    <h1 className="leading-none flex items-center justify-center py-1">
                      <img
                        data-header-logo
                        src={activeTenantVenue.logo_url}
                        alt={activeTenantVenue.name}
                        style={{ transform: 'translateZ(0)', willChange: 'opacity' }}
                        className={`max-h-10 max-w-[200px] w-auto object-contain drop-shadow-[0_2px_12px_rgba(7,4,15,0.95)] ${
                          isSplashActive ? 'opacity-0 pointer-events-none' : 'opacity-100'
                        }`}
                      />
                    </h1>
                  ) : (
                    <h1 className="leading-none flex items-center justify-center py-1">
                      <span
                        data-header-logo
                        className={`font-display font-extrabold text-3xl tracking-[0.28em] uppercase text-white drop-shadow-[0_0_18px_rgba(168,85,247,0.7)] ${
                          isSplashActive ? 'opacity-0 pointer-events-none' : 'opacity-100'
                        }`}
                      >
                        NIX
                      </span>
                    </h1>
                  )}
                  <p
                    className={`text-[11px] font-semibold mt-0.5 truncate max-w-full transition-colors duration-300 ${
                      isOwnerView
                        ? 'text-amber-300/90 drop-shadow-[0_0_8px_rgba(245,158,11,0.45)]'
                        : 'text-purple-300/80 drop-shadow-[0_1px_4px_rgba(7,4,15,0.9)]'
                    }`}
                  >
                    {isSuperAdmin && superAdminMode === 'master'
                      ? oauthUserEmail || 'Super-Admin'
                      : isSuperAdmin && superAdminMode === 'sandbox'
                        ? brandMode === 'nix'
                          ? 'NIX Demo Venue • Owner Mode'
                          : 'Interpol Demo Sandbox • Owner Mode'
                        : brandMode === 'nix'
                          ? `${staffName} • NIX Venue Intelligence`
                          : staffName}
                  </p>
                  {isSuperAdmin && (
                    <div className="mt-2 inline-grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[#0D071B]/90 border border-amber-300/35">
                      <button
                        type="button"
                        onClick={() => {
                          setSuperAdminMode('master');
                          setActiveTab('owner');
                        }}
                        className={`px-2.5 py-1 rounded-md text-[9.5px] font-extrabold uppercase tracking-wider transition-all cursor-pointer ${
                          superAdminMode === 'master'
                            ? 'bg-amber-400 text-[#140D04]'
                            : 'text-amber-200/75 hover:text-white'
                        }`}
                      >
                        NIX MASTER
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSuperAdminMode('sandbox');
                          setActiveTenantVenueId('interpol-cebu');
                          setActiveTab('owner');
                        }}
                        className={`px-2.5 py-1 rounded-md text-[9.5px] font-extrabold uppercase tracking-wider transition-all cursor-pointer ${
                          superAdminMode === 'sandbox'
                            ? 'bg-purple-600 text-white'
                            : 'text-purple-200/75 hover:text-white'
                        }`}
                      >
                        DEMO SANDBOX
                      </button>
                    </div>
                  )}
                </div>

                {/* Quiet Top-Right Utility Hamburger Menu Button with Live Sync Dot */}
                <div ref={headerMenuRef} className="absolute right-0 top-0 z-40">
                  <button
                    type="button"
                    aria-label="Open staff menu"
                    aria-expanded={headerMenuOpen}
                    aria-haspopup="menu"
                    onClick={() => setHeaderMenuOpen((prev) => !prev)}
                    className={`relative w-9 h-9 rounded-full flex items-center justify-center transition-all active:scale-95 ${
                      headerMenuOpen
                        ? 'bg-purple-600/30 text-white'
                        : 'text-purple-200/80 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <svg
                      className="w-4 h-4"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.1"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      {headerMenuOpen ? (
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M6 18L18 6M6 6l12 12"
                        />
                      ) : (
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M4 7h16M4 12h16M4 17h16"
                        />
                      )}
                    </svg>
                    {/* Subtle Live Sync Status Dot */}
                    <span
                      aria-hidden="true"
                      className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full ring-2 ring-[#090512] ${
                        supabaseSyncStatus === 'live_supabase' ||
                        supabaseSyncStatus === 'local_demo'
                          ? 'bg-emerald-400'
                          : supabaseSyncStatus === 'table_missing'
                            ? 'bg-rose-400 animate-pulse'
                            : 'bg-amber-400 animate-pulse'
                      }`}
                    />
                  </button>

                  {/* Midnight-Purple Utility Dropdown Menu */}
                  {headerMenuOpen && (
                    <div
                      role="menu"
                      aria-label="Staff utilities"
                      className="absolute right-0 top-[calc(100%+8px)] z-50 w-[268px] rounded-2xl bg-[#120A24]/95 backdrop-blur-xl border border-purple-400/35 shadow-[0_20px_60px_rgba(0,0,0,0.88),0_0_28px_rgba(168,85,247,0.22)] overflow-hidden divide-y divide-purple-500/15"
                    >
                      {/* 1. FLOOR SECTION (Hidden in Master Mode) */}
                      {!(isSuperAdmin && superAdminMode === 'master') && (
                        <div className="p-1.5 space-y-0.5 bg-midnight/40">
                          <span className="px-3 pt-1 pb-0.5 block text-[9px] font-extrabold uppercase tracking-[0.18em] text-purple-300/60">
                            Floor
                          </span>
                          {activeTab !== 'order' && (
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setHeaderMenuOpen(false);
                                setActiveTab('order');
                              }}
                              className="w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-xs font-bold text-purple-100 hover:bg-purple-500/20 transition-colors"
                            >
                              <span>Floor Action Stage</span>
                              <span className="text-[10px] text-purple-300">Orb</span>
                            </button>
                          )}
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setHeaderMenuOpen(false);
                              setActiveTab('tickets');
                            }}
                            className={`w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-xs font-bold transition-colors ${
                              activeTab === 'tickets'
                                ? 'bg-purple-500/25 text-white'
                                : 'text-purple-100 hover:bg-white/5'
                            }`}
                          >
                            <span>Live Tickets Log</span>
                            {(activeSentCount + cachedCount + readyAtBarCount) > 0 && (
                              <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/25 text-[10px] font-extrabold text-emerald-200 tabular-nums">
                                {activeSentCount + cachedCount + readyAtBarCount}
                              </span>
                            )}
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setHeaderMenuOpen(false);
                              setActiveTab('promoters');
                            }}
                            className={`w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-xs font-bold transition-colors ${
                              activeTab === 'promoters'
                                ? 'bg-purple-500/25 text-white'
                                : 'text-purple-100 hover:bg-white/5'
                            }`}
                          >
                            <span>Promoters &amp; Links</span>
                            <span className="text-[10px] text-purple-300/75">10% Cut</span>
                          </button>
                        </div>
                      )}

                      {/* 2. OWNER / GM COMMAND SECTION (Strictly Hidden When Locked or Master Mode) */}
                      {!(isSuperAdmin && superAdminMode === 'master') && ownerUnlocked && (
                        <div className="p-1.5 space-y-0.5 bg-amber-500/10">
                          <span className="px-3 pt-1 pb-0.5 block text-[9px] font-extrabold uppercase tracking-[0.18em] text-amber-300/75">
                            Owner / GM Command
                          </span>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setHeaderMenuOpen(false);
                              setActiveTab('owner');
                            }}
                            className={`w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-xs font-bold transition-colors ${
                              activeTab === 'owner'
                                ? 'bg-amber-500/20 text-amber-100'
                                : 'text-amber-200/90 hover:bg-amber-500/15'
                            }`}
                          >
                            <span>Command Deck</span>
                            <span className="text-[10px] text-amber-300/80">Open</span>
                          </button>

                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setHeaderMenuOpen(false);
                              setActiveTab('owner_ops');
                            }}
                            className="w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-xs font-bold text-amber-200 hover:bg-amber-500/15 transition-colors"
                          >
                            <span>Comps, 86 SKUs &amp; Audit</span>
                            {pendingCompRequestsCount > 0 ? (
                              <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-amber-400/25 border border-amber-300/50 text-[9px] font-extrabold text-amber-100 tabular-nums">
                                {pendingCompRequestsCount}
                              </span>
                            ) : (
                              <span className="text-[10px] text-amber-300/80">Ops</span>
                            )}
                          </button>

                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setHeaderMenuOpen(false);
                              setActiveTab('owner_ops');
                              setZReadOpen(true);
                            }}
                            className="w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-xs font-bold text-amber-200 hover:bg-amber-500/15 transition-colors"
                          >
                            <span>View Shift Z-Read</span>
                            <span className="text-[10px] text-amber-300/80">Z-Read</span>
                          </button>

                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setHeaderMenuOpen(false);
                              setTeamModalOpen(true);
                            }}
                            className="w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-xs font-bold text-purple-100 hover:bg-white/5 transition-colors"
                          >
                            <span>Settings → Team</span>
                            <span className="text-[10px] text-purple-300/75">
                              {tenantMembers.filter((m) => m.venue_id === activeTenantVenueId).length}
                            </span>
                          </button>

                          <div className="px-3 py-2 rounded-xl flex items-center justify-between gap-2 bg-white/[0.03] border border-purple-400/20 mt-1">
                            <span className="text-[11px] font-bold text-purple-100">
                              Demo Brand
                            </span>
                            <div className="inline-grid grid-cols-2 p-0.5 rounded-lg bg-[#0D071B] border border-purple-400/30 text-[9.5px] font-extrabold uppercase tracking-wider">
                              <button
                                type="button"
                                onClick={() => handleToggleBrandMode('interpol')}
                                className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                                  brandMode === 'interpol'
                                    ? 'bg-amber-400 text-midnight'
                                    : 'text-purple-200/75 hover:text-white'
                                }`}
                              >
                                Interpol
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleBrandMode('nix')}
                                className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                                  brandMode === 'nix'
                                    ? 'bg-violet-500 text-white'
                                    : 'text-purple-200/75 hover:text-white'
                                }`}
                              >
                                NIX
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* 1. Push Diagnostics & Send Test Push (Master Only) */}
                      {isSuperAdmin && (
                        <div className="p-1.5 space-y-1 bg-midnight/35">
                        <div className="px-2.5 py-2 rounded-xl bg-black/35 border border-purple-500/20 font-mono text-[10px] leading-relaxed space-y-0.5">
                          <div className="flex items-center justify-between text-[9.5px] font-sans font-bold uppercase tracking-wider text-purple-300/80 mb-0.5">
                            <span>Push Status</span>
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                staffPush.isSubscribed ? 'bg-emerald-400' : 'bg-[#E5B869]'
                              }`}
                            />
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-purple-300/75">Standalone:</span>
                            <span
                              className={
                                staffPush.diagnostics.isStandalone
                                  ? 'text-emerald-300 font-semibold'
                                  : 'text-amber-300 font-semibold'
                              }
                            >
                              {String(staffPush.diagnostics.isStandalone)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-purple-300/75">Permission:</span>
                            <span
                              className={
                                staffPush.diagnostics.permission === 'granted'
                                  ? 'text-emerald-300 font-semibold'
                                  : staffPush.diagnostics.permission === 'denied'
                                  ? 'text-rose-300 font-semibold'
                                  : 'text-amber-300 font-semibold'
                              }
                            >
                              {staffPush.diagnostics.permission}
                            </span>
                          </div>
                          <div className="pt-0.5 border-t border-purple-500/15">
                            <span className="text-purple-300/75 block">Endpoint:</span>
                            <span
                              className={`block break-all text-[9.5px] ${
                                staffPush.diagnostics.lastError
                                  ? 'text-rose-300'
                                  : staffPush.diagnostics.endpoint
                                  ? 'text-emerald-200'
                                  : 'text-purple-200/70'
                              }`}
                            >
                              {staffPush.diagnostics.endpointPreview}
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setHeaderMenuOpen(false);
                            void staffPush.sendTestPush();
                          }}
                          className="w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-xs font-bold text-[#F7DC9E] bg-[#E5B869]/10 hover:bg-[#E5B869]/20 transition-colors"
                        >
                          <span>Send Test Push</span>
                          <span className="text-[10px] text-[#F7DC9E]/80">APNs / HTTP</span>
                        </button>
                      </div>
                      )}

                      {/* 1. Connection & Sync Status (Master Only) */}
                      {isSuperAdmin && (
                      <div className="p-3 space-y-2 bg-midnight/45">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-2 h-2 shrink-0 rounded-full ${
                                supabaseSyncStatus === 'live_supabase' ||
                                supabaseSyncStatus === 'local_demo'
                                  ? 'bg-emerald-400'
                                  : supabaseSyncStatus === 'table_missing'
                                    ? 'bg-rose-400 animate-pulse'
                                    : 'bg-amber-400 animate-pulse'
                              }`}
                            />
                            <span className="text-xs font-bold text-white truncate">
                              {supabaseSyncStatus === 'offline'
                                ? `Offline • Cached (${pendingOfflineCount})`
                                : supabaseSyncStatus === 'table_missing'
                                  ? 'Local Only • Table Missing'
                                  : supabaseSyncStatus === 'live_supabase'
                                    ? pendingOfflineCount > 0
                                      ? `LIVE • Queued (${pendingOfflineCount})`
                                      : 'LIVE • Supabase'
                                    : pendingOfflineCount > 0
                                      ? `Local • Queued (${pendingOfflineCount})`
                                      : 'LOCAL BRIDGE • Synced'}
                            </span>
                          </div>
                          {isSuperAdmin && (
                            <button
                              type="button"
                              onClick={() => {
                                const next = !simulateOffline;
                                setSimulateOffline(next);
                                showToast(
                                  next
                                    ? 'Wi-Fi Drop Simulated — Orders will cache in IndexedDB'
                                    : 'Wi-Fi Restored — Flushing cached IndexedDB tickets',
                                  next ? 'warn' : 'success'
                                );
                              }}
                              className={`shrink-0 px-2 py-0.5 rounded-md border text-[10px] font-bold transition-colors ${
                                isOnline
                                  ? 'bg-white/5 hover:bg-amber-500/20 border-purple-500/25 text-purple-200 hover:text-amber-200'
                                  : 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/45 text-emerald-200'
                              }`}
                            >
                              {isOnline ? 'Sim Offline' : 'Go Online'}
                            </button>
                          )}
                        </div>

                        {pendingOfflineCount > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setHeaderMenuOpen(false);
                              if (simulateOffline) {
                                setSimulateOffline(false);
                                showToast('Reconnecting & flushing IndexedDB queue...', 'success');
                              } else {
                                void flushQueue();
                              }
                            }}
                            className="w-full py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-[11px] font-extrabold text-amber-100 transition-colors"
                          >
                            Retry Now ({pendingOfflineCount} cached)
                          </button>
                        )}
                      </div>
                      )}

                      {/* 2. Shift Status (Hidden in Master Mode) */}
                      {!(isSuperAdmin && superAdminMode === 'master') &&
                        activeAttendance &&
                        activeAttendanceEligibility && (
                        <div className="divide-y divide-purple-500/15">
                          <div className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left">
                            <div className="min-w-0">
                              <span className="block text-xs font-bold text-white tabular-nums">
                                {activeAttendance.clockedIn
                                  ? `On Shift • ${formatShiftHHMM(activeAttendance.clockedInAt, nowMs)}`
                                  : 'Off Shift'}
                              </span>
                              <span className="block text-[10px] text-purple-300/75 truncate">
                                {activeAttendance.clockedIn
                                  ? 'Hold floor orb 3s to clock out'
                                  : 'Tap below to start shift'}
                              </span>
                            </div>
                            {activeAttendance.clockedIn ? (
                              <span className="shrink-0 px-2 py-0.5 rounded-full border text-[9px] font-extrabold bg-emerald-500/15 border-emerald-400/45 text-emerald-200">
                                Active
                              </span>
                            ) : (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setHeaderMenuOpen(false);
                                  handleOrbClockIn(activeAttendance.id, new Date().toISOString());
                                  showToast(`${activeAttendance.shortName} Clocked In ✓`, 'success');
                                }}
                                className="shrink-0 px-2.5 py-1 rounded-full border text-[9px] font-extrabold bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/50 text-amber-100"
                              >
                                Clock In
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      {/* 3. Session Section (Hidden in Master Mode except Sign Out) */}
                      {!(isSuperAdmin && superAdminMode === 'master') && (
                        <div className="p-1.5 space-y-0.5 bg-midnight/40">
                          <span className="px-3 pt-1 pb-0.5 block text-[9px] font-extrabold uppercase tracking-[0.18em] text-purple-300/60">
                            Session
                          </span>
                          {ownerUnlocked ? (
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setHeaderMenuOpen(false);
                                setZReadOpen(false);
                                setTeamModalOpen(false);
                                setLogoModalOpen(false);
                                setOwnerUnlocked(false);
                                setActiveTab('order');
                                showToast('Owner View Locked', 'info');
                              }}
                              className="w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-xs font-bold text-white hover:bg-rose-500/15 transition-colors"
                            >
                              <span>Lock Owner View</span>
                              <span className="text-[10px] text-amber-300">Lock</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setHeaderMenuOpen(false);
                                setOwnerPinModalOpen(true);
                              }}
                              className="w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-xs font-bold text-amber-200 hover:bg-amber-500/15 transition-colors"
                            >
                              <span>Unlock Owner View</span>
                              <span className="text-[10px] text-amber-300">PIN</span>
                            </button>
                          )}

                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setHeaderMenuOpen(false);
                              clearLocalDeviceStaffSession([
                                activeTenantVenue?.slug || '',
                                scopedVenueId,
                              ]);
                              setIsQrScannerMode(false);
                              setStaffName(null);
                              setPinGateResetNonce((n) => n + 1);
                              setOwnerUnlocked(false);
                              setOwnerPinModalOpen(false);
                              setZReadOpen(false);
                              setTeamModalOpen(false);
                              setLogoModalOpen(false);
                              setClockModalOpen(false);
                              setWelcomeModalOpen(false);
                              setActiveTab('order');
                            }}
                            className="w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-xs font-bold text-white hover:bg-white/5 transition-colors"
                          >
                            <span>Lock / Switch Staff</span>
                            <span className="text-[10px] text-purple-300">Lock</span>
                          </button>
                        </div>
                      )}

                      {/* 4. Reset Demo (Master Only) */}
                      {isSuperAdmin && (
                        <button
                          type="button"
                          role="menuitem"
                          disabled={resettingDemo}
                          onClick={() => {
                            setHeaderMenuOpen(false);
                            void handleResetDemo();
                          }}
                          className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-rose-500/10 disabled:opacity-50 transition-colors"
                        >
                          <div>
                            <span className="block text-xs font-bold text-rose-200">
                              {resettingDemo ? 'Resetting Demo...' : 'Reset Demo'}
                            </span>
                            <span className="block text-[10px] text-purple-300/70">
                              Clear tabs, 86s &amp; test tickets
                            </span>
                          </div>
                        </button>
                      )}

                      {/* 5. Sign Out (Supabase OAuth + Local Session Reset) */}
                      <button
                        type="button"
                        role="menuitem"
                        onClick={async () => {
                          setHeaderMenuOpen(false);
                          try {
                            const supabase = createNixSupabaseClient();
                            if (supabase) {
                              await supabase.auth.signOut({ scope: 'local' });
                            }
                          } catch (err) {
                            void logPlatformError({
                              source: 'auth/signOut',
                              message: err instanceof Error ? err.message : 'Sign out error',
                            });
                          }
                          clearLocalDeviceStaffSession([
                            activeTenantVenue?.slug || '',
                            scopedVenueId,
                          ]);
                          setIsQrScannerMode(false);
                          setOauthUserEmail(null);
                          setIsSuperAdmin(false);
                          setSuperAdminMode('master');
                          setOwnerUnlocked(false);
                          setOwnerPinModalOpen(false);
                          setShowOnboardingWizard(false);
                          setActiveTenantVenueId('interpol-cebu');
                          setStaffName(null);
                          setActiveTab('order');
                          setPinGateResetNonce((n) => n + 1);
                          showToast('Signed out cleanly.', 'info');
                        }}
                        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-rose-500/15 transition-colors"
                      >
                        <div>
                          <span className="block text-xs font-extrabold text-rose-300">
                            Sign Out
                          </span>
                          <span className="block text-[10px] text-purple-300/70">
                            End OAuth session &amp; return to login
                          </span>
                        </div>
                        <span className="text-[10px] font-bold text-rose-300/80">Exit</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </header>

            {/* STRICT NIX MASTER CONSOLE vs SINGLE-CLUB / DEMO SANDBOX ROUTING */}
            {isSuperAdmin && superAdminMode === 'master' ? (
              <NixMasterConsole
                superAdminEmail={oauthUserEmail || ''}
                activeQrPassesCount={tablesWithLiveSpend.filter((t) => t.status === 'seated' || t.status === 'booked').length}
                supabaseSyncStatus={supabaseSyncStatus}
                onResetDemoSandbox={handleResetDemo}
                onToast={showToast}
              />
            ) : (
              <>
            {/* Compact Return Bar When Viewing Secondary Screens (Tickets / Promoters / Owner Ops) */}
            {activeTab !== 'order' && activeTab !== 'owner' && (
              <div className="relative z-20 shrink-0 px-4 pb-2 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab(activeTab === 'owner_ops' ? 'owner' : 'order')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-purple-400/25 text-xs font-bold text-purple-100 transition-colors"
                >
                  <svg
                    className="w-3.5 h-3.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.3"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                  </svg>
                  <span>
                    {activeTab === 'owner_ops' ? 'GM Command Deck' : 'Floor Stage'}
                  </span>
                </button>
              </div>
            )}

            {/* Prominent Dismissible LAST CALL Alert Banner */}
            {showLastCallBanner && (
              <div
                role="alert"
                className="relative z-30 shrink-0 mx-4 mb-2 px-3.5 py-2.5 rounded-2xl bg-gradient-to-r from-amber-500/25 via-amber-600/20 to-amber-500/25 border border-amber-300/65 shadow-[0_0_24px_rgba(245,158,11,0.28)] flex items-center justify-between gap-2.5"
              >
                <div className="min-w-0">
                  <span className="block text-[11px] font-display font-extrabold uppercase tracking-[0.14em] text-amber-100 tabular-nums">
                    LAST CALL • {lastCallCountdownLabel} LEFT
                  </span>
                  <span className="block text-[10.5px] font-semibold text-amber-200/85 truncate">
                    Submit final VIP drink orders before bar cutoff
                  </span>
                </div>
                <button
                  type="button"
                  aria-label="Dismiss Last Call alert"
                  onClick={() =>
                    setDismissedLastCallKey(venueShift.last_call_started_at || 'active')
                  }
                  className="shrink-0 w-7 h-7 rounded-full bg-amber-400/20 hover:bg-amber-400/35 text-amber-100 font-bold text-sm flex items-center justify-center transition-colors cursor-pointer"
                >
                  ×
                </button>
              </div>
            )}

            {/* Offline Queue Banner when cached tickets exist */}
            {pendingOfflineCount > 0 && (
              <div className="relative z-20 shrink-0 mx-4 mb-2 px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-between gap-2 text-[11px] text-amber-200">
                <span className="font-semibold">
                  {pendingOfflineCount} ticket{pendingOfflineCount > 1 ? 's' : ''} cached offline
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (simulateOffline) {
                      setSimulateOffline(false);
                      showToast('Reconnecting & flushing IndexedDB queue...', 'success');
                    } else {
                      void flushQueue();
                    }
                  }}
                  className="px-2 py-0.5 rounded-md bg-amber-400/25 border border-amber-300/40 font-bold text-[10px] text-amber-100"
                >
                  {simulateOffline ? 'Reconnect' : 'Retry'}
                </button>
              </div>
            )}

            {/* =============================================================== */}
            {/* PRIMARY FLOOR VIEW: SINGLE HERO ACTION ORB + SWIPEABLE DRAWER   */}
            {/* =============================================================== */}
            {activeTab === 'order' && (
              <StaffFloorStage
                venueId={scopedVenueId}
                venueSlug={activeTenantVenue?.slug || 'interpol-cebu'}
                booths={activeBooths}
                allBooths={tablesWithLiveSpend}
                focusedBoothCode={activeTableCode}
                onSelectBooth={setSelectedTableId}
                tickets={tickets}
                visiblePendingTablePages={visiblePendingTablePages}
                settledTabs={settledTabs}
                compRequests={compRequests}
                outOfStockSkus={outOfStockSkus}
                cart={cart}
                orderNotes={orderNotes}
                submitting={submitting}
                isOnline={isOnline}
                demoMode={demoMode}
                ownerUnlocked={ownerUnlocked}
                staffName={staffName}
                barClosed={isBarClosedForNight}
                optimisticSecurityAlertBooth={optimisticSecurityAlertBooth}
                shiftStatus={venueShift.shift_status}
                lastCallCountdownLabel={lastCallCountdownLabel}
                lastCallRemainingMs={lastCallRemainingMs}
                lastCallStartedAt={venueShift.last_call_started_at}
                lastCallEndsAt={venueShift.last_call_ends_at}
                floorAssignments={floorAssignments}
                isClockedIn={Boolean(activeAttendance?.clockedIn)}
                onUniversalOrbClockOut={
                  activeAttendance
                    ? (timestampIso) => handleOrbClockOut(activeAttendance.id, timestampIso)
                    : undefined
                }
                acknowledgingPageId={acknowledgingPageId}
                confirmingPickup={confirmingPickup}
                onAcknowledgePage={handleAcknowledgeTablePage}
                onConfirmPickup={handleConfirmPickup}
                onMarkDelivered={handleMarkDelivered}
                onSimBarReady={async (key) => {
                  await markReady(key);
                }}
                onAdjustCart={adjustCart}
                onChangeOrderNotes={setOrderNotes}
                onSendToBar={handleSendToBar}
                onSettleBooth={handleConfirmTabSettlement}
                onOpenCompModal={(code) =>
                  setCompModalState({
                    open: true,
                    tableCode: code,
                    allowTablePicker: false,
                  })
                }
                onOpenCustomerTabModal={(code, step) => {
                  setCustomerTabInitialStep(step ?? 'summary');
                  setCustomerTabTableCode(code);
                }}
                onInspectTicket={(key) => setSelectedTicketKey(key)}
              />
            )}

            {/* =============================================================== */}
            {/* TAB 2: LIVE TICKET STATUS, PICKUP READY & 8-SEC MANUAL OVERRIDE */}
            {/* =============================================================== */}
            {activeTab === 'tickets' && (
              <div className="relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden">
                <div className="shrink-0 px-3.5 py-2.5 border-b border-purple-500/15 grid grid-cols-3 gap-2 tabular-nums">
                  <div className="rounded-xl bg-plum/90 border border-purple-500/20 px-2.5 py-1.5">
                    <span className="text-[9px] uppercase text-purple-300/70 block">Sent</span>
                    <span className="font-display font-extrabold text-sm text-purple-200">
                      {activeSentCount}
                    </span>
                  </div>
                  <div className="rounded-xl bg-plum/90 border border-emerald-500/30 px-2.5 py-1.5">
                    <span className="text-[9px] uppercase text-emerald-300/80 block">
                      Ready at Bar
                    </span>
                    <span className="font-display font-extrabold text-sm text-emerald-300">
                      {readyAtBarCount}
                    </span>
                  </div>
                  <div className="rounded-xl bg-plum/90 border border-amber-500/25 px-2.5 py-1.5">
                    <span className="text-[9px] uppercase text-amber-300/80 block">Cached IDB</span>
                    <span className="font-display font-extrabold text-sm text-amber-300">
                      {cachedCount}
                    </span>
                  </div>
                </div>

                {/* Compact Active Booth Comp / Discount Action Strip in Tickets Tab */}
                {activeTable && !settledTabs[activeTable.code] && (
                  <div className="shrink-0 px-3.5 py-2 border-b border-purple-500/15 bg-plum/45 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[10px] font-bold text-purple-200/90 truncate">
                        Booth {activeTable.code} Tab
                      </span>
                      {activeTable.pendingCompCount > 0 && (
                        <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/45 text-[9px] font-extrabold text-amber-200">
                          Pending Owner Approval
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setCompModalState({
                          open: true,
                          tableCode: activeTable.code,
                          allowTablePicker: false,
                        })
                      }
                      className={`shrink-0 px-2.5 py-1 rounded-lg border text-[10px] font-bold transition-all active:scale-95 ${
                        ownerUnlocked
                          ? 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/45 text-amber-200'
                          : 'bg-midnight/85 hover:bg-velvet border-purple-500/30 text-purple-200'
                      }`}
                    >
                      {ownerUnlocked ? 'Comp / Discount' : 'Request Comp / Discount'}
                    </button>
                  </div>
                )}

                <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-3.5 space-y-2.5">
                  {ticketsNewestFirst.length === 0 ? (
                    <div className="rounded-3xl border border-dashed border-purple-500/30 bg-plum/50 p-8 text-center space-y-2">
                      <p className="font-display font-bold text-sm text-white">
                        No Drink Tickets Yet
                      </p>
                      <p className="text-xs text-purple-300/75">
                        Select a VIP booth and tap bottles in the Order tab. Toggle Offline in the
                        header to demo IndexedDB caching &amp; the 8-second manual override.
                      </p>
                    </div>
                  ) : (
                    ticketsNewestFirst.map((ticket) => {
                      const elapsedSec = Math.max(
                        0,
                        Math.floor((nowMs - new Date(ticket.created_at).getTime()) / 1000)
                      );
                      const isCached = ticket.status === 'cached';
                      const showTimeoutOverride = isCached && elapsedSec >= 8;
                      const isSent = ticket.status === 'sent' || ticket.status === 'pending';
                      const isPreparing =
                        ticket.status === 'preparing' || ticket.status === 'making';
                      const isReadyAtBar = isPickupReadyStatus(ticket.status);
                      const isPickedUp = ticket.status === 'picked_up';
                      const isDelivered = ticket.status === 'delivered';
                      const isSettled =
                        ticket.status === 'settled' ||
                        ticket.status === 'paid' ||
                        ticket.status === 'closed';
                      const isManual = isManualOverrideStatus(ticket.status);
                      const isBarLegacy = ticket.status === 'fulfilled_bar';

                      return (
                        <article
                          key={ticket.idempotency_key}
                          onClick={() => setSelectedTicketKey(ticket.idempotency_key)}
                          className={`relative overflow-hidden rounded-2xl p-3.5 cursor-pointer transition-all hover:brightness-110 active:scale-[0.99] ${
                            isReadyAtBar
                              ? 'bg-emerald-950/60 ready-card-glow'
                              : isPickedUp
                                ? 'bg-cyan-950/45 border border-cyan-400/50 shadow-[0_0_22px_rgba(34,211,238,0.16)]'
                                : isCached
                                  ? 'bg-amber-950/35 shadow-[0_0_20px_rgba(245,158,11,0.16),inset_0_0_18px_rgba(245,158,11,0.1)]'
                                  : isSent || isPreparing
                                    ? 'bg-plum/90 border border-purple-500/20'
                                    : isManual
                                      ? 'bg-zinc-900/70 border border-amber-500/20 opacity-85'
                                      : 'bg-emerald-950/25 border border-emerald-500/20 opacity-85'
                          }`}
                        >
                          <TicketBottleBackdrop items={ticket.items} />

                          <div className="relative z-10 space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-display font-extrabold text-sm text-white">
                                  Booth {ticket.table_id}
                                </span>
                                <span className="text-[10px] text-purple-300/75 tabular-nums">
                                  {elapsedSec}s ago
                                </span>
                              </div>
                              <p className="text-[10px] text-purple-300/70">
                                {ticket.staff_name} • {formatPhpCurrency(getTicketTotalPhp(ticket))}
                              </p>
                            </div>

                            {/* Status Pill */}
                            {isCached && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-[10px] font-extrabold text-amber-200 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />
                                Cached - Retrying
                              </span>
                            )}
                            {isSent && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-violet-500/25 border border-violet-400/50 text-[10px] font-extrabold text-violet-100 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                                <span className="w-1.5 h-1.5 rounded-full bg-violet-300 animate-pulse" />
                                Order Sent
                              </span>
                            )}
                            {isPreparing && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/25 border border-amber-400/55 text-[10px] font-extrabold text-amber-100 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-300 animate-pulse" />
                                Bar Pouring
                              </span>
                            )}
                            {isReadyAtBar && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-300/70 text-[10px] font-extrabold text-emerald-200 animate-pulse drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 animate-ping" />
                                Pick Up Order
                              </span>
                            )}
                            {isPickedUp && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-cyan-500/25 border border-cyan-300/70 text-[10px] font-extrabold text-cyan-100 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                                <span className="w-1.5 h-1.5 rounded-full bg-cyan-300 animate-pulse" />
                                Picked Up • On the Way
                              </span>
                            )}
                            {isDelivered && (
                              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/45 text-[10px] font-extrabold text-emerald-300 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                                Delivered
                              </span>
                            )}
                            {isSettled && (
                              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-400/55 text-[10px] font-extrabold text-emerald-200 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                                Tab Settled
                              </span>
                            )}
                            {isManual && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-[10px] font-extrabold text-amber-200 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                                Run Manually
                              </span>
                            )}
                            {isBarLegacy && (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-extrabold text-emerald-300 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                                Poured by Bar
                              </span>
                            )}
                          </div>

                          {/* Itemized List */}
                          <ul className="space-y-1 text-xs text-purple-100/95 border-t border-purple-500/15 pt-2">
                            {ticket.items.map((item) => (
                              <li key={item.sku_id} className="flex justify-between tabular-nums">
                                <span className="drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                                  <strong className="text-purple-300">{item.qty}×</strong>{' '}
                                  {item.name}
                                </span>
                                <span className="font-semibold text-purple-100 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                                  {formatPhpCurrency(item.qty * item.unit_price_php)}
                                </span>
                              </li>
                            ))}
                          </ul>

                          {ticket.notes && (
                            <p className="text-[11px] text-purple-200/80 bg-midnight/70 rounded-lg px-2.5 py-1 border border-purple-500/20">
                              Note: {ticket.notes}
                            </p>
                          )}

                          {/* 8-Second Offline Delay Manual Deduplication Override */}
                          {isCached && !showTimeoutOverride && (
                            <div className="space-y-1">
                              <div className="flex justify-between text-[10px] text-amber-200/85 tabular-nums">
                                <span>Waiting for Wi-Fi sync...</span>
                                <span>Manual override in {Math.max(0, 8 - elapsedSec)}s</span>
                              </div>
                              <div className="w-full h-1.5 rounded-full bg-midnight overflow-hidden">
                                <div
                                  className="h-full bg-amber-400 transition-all duration-500"
                                  style={{ width: `${Math.min(100, (elapsedSec / 8) * 100)}%` }}
                                />
                              </div>
                            </div>
                          )}

                          {showTimeoutOverride && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleManualOverride(ticket);
                              }}
                              className="w-full py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-midnight font-display font-extrabold text-xs shadow-lg shadow-amber-500/25 transition-all"
                            >
                              Timeout? Run Manually &amp; Cancel Sync
                            </button>
                          )}

                          {isReadyAtBar && (
                            <button
                              type="button"
                              disabled={confirmingPickup}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleConfirmPickup(ticket);
                              }}
                              className="w-full py-2.5 px-3 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-midnight font-display font-extrabold text-xs shadow-lg shadow-cyan-500/25 transition-all"
                            >
                              Picked Up
                            </button>
                          )}

                          {isPickedUp && (
                            <button
                              type="button"
                              disabled={confirmingPickup}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleMarkDelivered(ticket);
                              }}
                              className="w-full py-2.5 px-3 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-midnight font-display font-extrabold text-xs shadow-lg shadow-emerald-500/25 transition-all"
                            >
                              Mark Delivered
                            </button>
                          )}

                          {isSent && (
                            <div className="flex flex-col gap-1.5">
                              {demoMode && staffNamesMatch(ticket.staff_name, staffName) && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void markReady(ticket.idempotency_key);
                                  }}
                                  className="w-full py-2 px-3 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-emerald-200 font-bold text-[11px] transition-colors"
                                >
                                  Demo: Simulate Bar Marked Ready (Test Pickup Alert)
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleManualOverride(ticket);
                                }}
                                className="w-full py-2 px-3 rounded-xl bg-white/5 hover:bg-amber-500/15 border border-amber-400/30 text-amber-200 font-bold text-[11px] transition-colors"
                              >
                                Running Manually? Alert Bar — Do Not Pour
                              </button>
                            </div>
                          )}
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* =============================================================== */}
            {/* TAB 3: PROMOTER ATTRIBUTION & COMMISSION TRACKER                */}
            {/* =============================================================== */}
            {activeTab === 'promoters' && (
              <div className="relative z-10 flex-1 min-h-0 overflow-y-auto thin-scroll p-3.5 space-y-3.5">
                {/* Link Generator Card */}
                <div className="rounded-2xl bg-plum/90 border border-purple-400/30 p-3.5 space-y-2.5">
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-purple-300 font-bold block">
                      Instant Attribution Link Generator
                    </span>
                    <h2 className="font-display font-extrabold text-sm text-white">
                      Share Tracked VIP Floorplan Link
                    </h2>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {INTERPOL_PROMOTERS.map((p) => {
                      const active = !customRef && selectedRef === p.ref_code;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setSelectedRef(p.ref_code);
                            setCustomRef('');
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all ${
                            active
                              ? 'bg-purple-500 text-white border-purple-300'
                              : 'bg-midnight border-purple-500/25 text-purple-300 hover:text-white'
                          }`}
                        >
                          ?ref={p.ref_code}
                        </button>
                      );
                    })}
                  </div>

                  <div>
                    <label
                      htmlFor="custom-promoter-ref"
                      className="block text-[10px] text-purple-300/75 mb-1"
                    >
                      Or custom promoter tag
                    </label>
                    <input
                      id="custom-promoter-ref"
                      type="text"
                      value={customRef}
                      onChange={(e) => setCustomRef(e.target.value)}
                      placeholder="e.g. nikki, cebu-vip"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      className="w-full px-3 py-2 rounded-xl bg-midnight border border-purple-500/25 text-xs text-white placeholder-purple-400/45"
                    />
                  </div>

                  <div className="rounded-xl bg-midnight border border-purple-500/25 p-2.5 flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-purple-200 truncate">
                      {generatedLink}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyPromoterLink()}
                      className="shrink-0 px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-[11px] font-bold transition-colors"
                    >
                      {copiedLink ? 'Copied!' : 'Copy'}
                    </button>
                  </div>
                  <span role="status" className="sr-only">
                    {liveCopyAnnouncement}
                  </span>
                </div>

                {/* Live Commission Leaderboard */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display font-bold text-xs text-white uppercase tracking-wider">
                      Tonight&apos;s Promoter Commissions
                    </h3>
                    <span className="text-[10px] text-purple-300">10% Auto-Cut</span>
                  </div>

                  {INTERPOL_PROMOTERS.map((p) => (
                    <div
                      key={p.id}
                      className="rounded-2xl bg-plum border border-purple-500/20 p-3 flex items-center justify-between"
                    >
                      <div>
                        <span className="font-bold text-xs text-white block">{p.full_name}</span>
                        <span className="font-mono text-[10px] text-purple-300/75">
                          ?ref={p.ref_code} • {p.tables_booked} booths
                        </span>
                      </div>
                      <div className="text-right tabular-nums">
                        <span className="font-bold text-xs text-white block">
                          {formatPhpCurrency(p.total_volume_php)}
                        </span>
                        <span className="text-[10px] font-bold text-emerald-300">
                          +{formatPhpCurrency(p.total_volume_php * p.commission_rate)} cut
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* =============================================================== */}
            {/* TAB 4A: UNIFIED OWNER / GM FLOOR COMMAND DECK (100dvh STAGE)    */}
            {/* =============================================================== */}
            {activeTab === 'owner' && ownerUnlocked && (
              <GmCommandDeck
                venueId={scopedVenueId}
                brandMode={brandMode}
                tablesWithLiveSpend={managementTablesWithLiveSpend}
                availableEventNights={availableEventNights}
                selectedEventNight={selectedEventNight}
                onSelectEventNight={handleSelectEventNight}
                tickets={scopedManagementTickets}
                visiblePendingTablePages={visiblePendingTablePages}
                settledTabs={settledTabs}
                billedOutRevenuePhp={nightlyBilledOutMetrics.billedOutRevenuePhp}
                billedOutBoothCount={nightlyBilledOutMetrics.billedOutBoothCount}
                floorAssignments={floorAssignments}
                getServerRatingSummary={getServerRatingSummary}
                compRequests={compRequests}
                pendingCompCount={pendingCompRequestsCount}
                shiftStatus={venueShift.shift_status}
                barReconciledBy={venueShift.reconciled_by}
                isDemoVenue={isDemoVenue}
                venueMembers={tenantMembers.filter((m) => m.venue_id === scopedVenueId)}
                staffRole={staffRole}
                nightlyPhase={venueShift.nightly_phase}
                onChangeNightlyPhase={setNightlyPhase}
                previousDayStats={(() => {
                  if (typeof window === 'undefined') return null;
                  try {
                    const raw = window.localStorage.getItem(`nix_prev_day_stats:${scopedVenueId}`);
                    return raw ? (JSON.parse(raw) as { volumePhp: number; activeBooths: number; closedAt: string }) : null;
                  } catch {
                    return null;
                  }
                })()}
                onEndDay={async (summary) => {
                  if (typeof window !== 'undefined') {
                    try {
                      window.localStorage.setItem(
                        `nix_prev_day_stats:${scopedVenueId}`,
                        JSON.stringify({
                          volumePhp: summary.volumePhp,
                          activeBooths: summary.activeBooths,
                          closedAt: new Date().toISOString(),
                        })
                      );
                    } catch {
                      // Ignore
                    }
                  }
                  await reopenVenueShift();
                  await setNightlyPhase('pre_open');
                  showToast('Day ended & archived. Ready for next shift.', 'success');
                }}
                pendingEscalations={visiblePendingTablePages.filter(
                  (p) => p.kind === 'manager_escalation'
                )}
                onAcknowledgeEscalation={handleAcknowledgeTablePage}
                isSuperAdmin={isSuperAdmin}
                superAdminEmail={oauthUserEmail}
                onFinalizeMasterEodCsv={handleFinalizeMasterEodCsv}
                onAssignBooth={handleAssignBoothWithBookingSync}
                onAssignSection={handleAssignSectionWithBookingSync}
                onApproveCompRequest={handleApproveCompRequest}
                onDeclineCompRequest={handleDeclineCompRequest}
                onOpenLegacyOps={() => setActiveTab('owner_ops')}
                onToast={showToast}
              />
            )}

            {/* =============================================================== */}
            {/* TAB 4B: OWNER OPS, COMP APPROVALS, 86 SKUS & Z-READ             */}
            {/* =============================================================== */}
            {activeTab === 'owner_ops' && ownerUnlocked && (
              <OwnerDashboard
                tickets={tickets}
                tablesWithLiveSpend={tablesWithLiveSpend}
                settledTabs={settledTabs}
                outOfStockSkus={outOfStockSkus}
                customMinSpends={customMinSpends}
                recalledTicketKeys={recalledTicketKeys}
                attendanceRecords={attendanceRecords}
                compRequests={compRequests}
                nowMs={nowMs}
                zReadOpen={zReadOpen}
                staffRole={staffRole}
                onCloseZRead={() => setZReadOpen(false)}
                onToggleOutOfStock={handleToggleOutOfStock}
                onRestoreAllStock={handleRestoreAllStock}
                onAdjustBoothMinSpend={handleAdjustBoothMinSpend}
                onResetBoothMinSpends={handleResetBoothMinSpends}
                onToggleShiftOverride={handleToggleShiftOverride}
                onApproveCompRequest={handleApproveCompRequest}
                onDeclineCompRequest={handleDeclineCompRequest}
                onOpenDirectComp={() =>
                  setCompModalState({
                    open: true,
                    tableCode: activeTable?.code ?? null,
                    allowTablePicker: true,
                  })
                }
                onInspectTicket={(key) => setSelectedTicketKey(key)}
              />
            )}

            {/* CUSTOMER TAB & SETTLEMENT MODAL (INSTAPAY QR / CASH / CARD POS) */}
            <CustomerTabModal
              table={activeCustomerTabTable}
              tickets={tickets}
              settledRecord={
                customerTabTableCode ? settledTabs[customerTabTableCode] || null : null
              }
              initialStep={customerTabInitialStep}
              compRequests={compRequests}
              isOwnerMode={ownerUnlocked}
              onOpenCompDiscount={(tableCode) => {
                setCustomerTabTableCode(null);
                setCompModalState({ open: true, tableCode, allowTablePicker: false });
              }}
              onClose={() => {
                setCustomerTabTableCode(null);
                setCustomerTabInitialStep('summary');
              }}
              onConfirmSettlement={handleConfirmTabSettlement}
            />

            {/* COMP & DISCOUNT REQUEST / DIRECT GM APPLY MODAL */}
            <CompDiscountModal
              open={compModalState.open}
              initialTableCode={compModalState.tableCode}
              tables={tablesWithLiveSpend}
              tickets={tickets}
              isOwnerMode={ownerUnlocked}
              staffName={staffName}
              allowTablePicker={compModalState.allowTablePicker}
              onClose={() =>
                setCompModalState({ open: false, tableCode: null, allowTablePicker: false })
              }
              onSubmit={handleSubmitCompRequest}
            />

            {/* CENTERED WELCOME MODAL (WITH INTEGRATED CLOCK-IN WHEN OFF SHIFT) */}
            <StaffWelcomeModal
              open={welcomeModalOpen}
              staffName={staffName}
              isOwner={isOwnerView}
              record={activeAttendance}
              onClose={() => setWelcomeModalOpen(false)}
              onClockIn={handleClockIn}
            />

            {/* GEOFENCED SHIFT CLOCK IN / CLOCK OUT MODAL */}
            <ShiftClockModal
              open={clockModalOpen}
              record={activeAttendance}
              nowMs={nowMs}
              onClose={() => setClockModalOpen(false)}
              onClockIn={handleClockIn}
              onClockOut={handleClockOut}
            />

            {/* OWNER 4-DIGIT / GM 6-DIGIT PIN PAD MODAL */}
            <OwnerPinModal
              open={ownerPinModalOpen}
              gmMembers={tenantMembers.filter(
                (m) => m.venue_id === scopedVenueId && m.role === 'gm'
              )}
              onClose={() => setOwnerPinModalOpen(false)}
              onUnlocked={(role, memberName) => {
                setOwnerUnlocked(true);
                setStaffRole(role === 'gm' ? 'gm' : 'owner');
                if (role === 'gm' && memberName) {
                  setStaffName(memberName);
                }
                setOwnerPinModalOpen(false);
                setActiveTab('owner');
                showToast(
                  role === 'gm' ? 'GM Operational Command Unlocked' : 'Owner Command Unlocked',
                  'success'
                );
              }}
            />

            {/* EXPANDED TICKET DETAIL MODAL */}
            <TicketDetailModal
              ticket={selectedDetailTicket}
              tableSpentPhp={selectedDetailTableStats.spent}
              tableMinSpendPhp={selectedDetailTableStats.minSpend}
              nowMs={nowMs}
              busy={confirmingPickup}
              demoMode={demoMode}
              canSimBarReady={Boolean(
                selectedDetailTicket && staffNamesMatch(selectedDetailTicket.staff_name, staffName)
              )}
              onClose={() => setSelectedTicketKey(null)}
              onConfirmPickup={(t) => void handleConfirmPickup(t)}
              onMarkDelivered={(t) => void handleMarkDelivered(t)}
              onRunManually={(t) => void handleManualOverride(t)}
              onSimBarReady={(t) => void markReady(t.idempotency_key)}
            />
              </>
            )}
          </>
        )}
      </main>

      {/* SUSPENDED / REVOKED TENANT LOCKOUT */}
      {activeTenantVenue &&
        !activeTenantVenue.is_demo &&
        (activeTenantVenue.status === 'suspended' || activeTenantVenue.status === 'revoked') && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-6 bg-[#07040F]/95 backdrop-blur-2xl text-center">
            <div className="max-w-[360px] rounded-xl bg-[#160B1E] border border-rose-500/45 p-6 space-y-3">
              <span className="px-2.5 py-1 rounded bg-rose-500/20 border border-rose-400/45 text-[10px] font-extrabold uppercase tracking-wider text-rose-200">
                Account {activeTenantVenue.status}
              </span>
              <h2 className="font-display font-extrabold text-lg text-white">
                {activeTenantVenue.name} Access Paused
              </h2>
              <p className="text-xs text-purple-200/75 leading-relaxed">
                This venue account is currently {activeTenantVenue.status}. Contact Nix Platform Support to restore access.
              </p>
            </div>
          </div>
        )}

      {/* BLANK-SLATE GOOGLE OAUTH OWNER ONBOARDING WIZARD */}
      {isAppReady &&
        !isSuperAdmin &&
        !isSuperAdminEmail(oauthUserEmail) &&
        showOnboardingWizard &&
        oauthUserEmail &&
        !(activeTenantVenue && !activeTenantVenue.is_demo && activeTenantVenue.name?.trim()) && (
        <OwnerOnboardingWizard
          ownerEmail={oauthUserEmail}
          existingVenue={!isDemoVenue ? activeTenantVenue : null}
          onComplete={async ({ venue, booths, staffRoster }) => {
            const created = await createOrUpdateBlankTenantVenue(venue);
            if (booths.length > 0) {
              await saveVenueTables(created.id, booths);
            }
            for (const member of staffRoster) {
              await addVenueMember({ ...member, venue_id: created.id });
            }
            setActiveTenantVenueId(created.id);
            setShowOnboardingWizard(false);
            setOwnerUnlocked(true);
            setStaffName(created.name);
            setActiveTab('owner');
            showToast(`${created.name} launched! Starting at ₱0 revenue.`, 'success');
            return created;
          }}
          onSignOut={async () => {
            const supabase = createNixSupabaseClient();
            if (supabase) await supabase.auth.signOut();
            setOauthUserEmail(null);
            setShowOnboardingWizard(false);
          }}
        />
      )}

      {/* VENUE LOGO UPLOAD / REPLACE MODAL (CLUB OWNERS) */}
      {logoModalOpen && activeTenantVenue && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Upload Venue Logo"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
          onClick={() => setLogoModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[380px] rounded-xl bg-[#120A24] border border-amber-300/35 p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[9.5px] font-extrabold uppercase tracking-wider text-amber-300 block">
                  Venue Branding
                </span>
                <h3 className="font-display font-extrabold text-sm text-white">
                  {activeTenantVenue.name} Logo
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setLogoModalOpen(false)}
                className="w-7 h-7 rounded-lg bg-white/10 text-xs font-bold text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            <p className="text-[11px] text-purple-200/75 leading-relaxed">
              Upload a transparent horizontal mark (PNG, SVG, or WebP • recommended ~3:1 ratio, 400×120px). If cleared, your header shows the glowing <strong className="text-white">NIX</strong> placeholder.
            </p>

            <input
              ref={logoFileInputRef}
              type="file"
              accept="image/png,image/svg+xml,image/webp,.png,.svg,.webp"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                setLogoError('');
                setLogoUploading(true);
                try {
                  const res = await uploadVenueLogoFile(activeTenantVenue.id, file);
                  if (!res.ok || !res.url) {
                    setLogoError(res.error || 'Logo upload failed.');
                    return;
                  }
                  await updateVenueLogoUrl(activeTenantVenue.id, res.url);
                  showToast('Venue logo updated live!', 'success');
                  setLogoModalOpen(false);
                } finally {
                  setLogoUploading(false);
                }
              }}
            />

            {activeTenantVenue.logo_url && (
              <div className="p-3 rounded-lg bg-[#080412] border border-white/10 flex items-center justify-center">
                <img
                  src={activeTenantVenue.logo_url}
                  alt={activeTenantVenue.name}
                  className="max-h-12 max-w-[210px] w-auto object-contain"
                />
              </div>
            )}

            {logoError && (
              <p className="text-[11px] font-semibold text-rose-300">{logoError}</p>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={logoUploading}
                onClick={() => logoFileInputRef.current?.click()}
                className="flex-1 py-2.5 px-3 rounded-lg bg-gradient-to-r from-[#C8963E] via-[#E5B869] to-[#B8842E] text-[#140D04] text-xs font-extrabold uppercase tracking-wider cursor-pointer disabled:opacity-60"
              >
                {logoUploading
                  ? 'Uploading…'
                  : activeTenantVenue.logo_url
                    ? 'Replace Logo'
                    : 'Upload PNG / SVG'}
              </button>
              {activeTenantVenue.logo_url && (
                <button
                  type="button"
                  onClick={async () => {
                    await updateVenueLogoUrl(activeTenantVenue.id, null);
                    showToast('Reverted to NIX placeholder wordmark.', 'info');
                    setLogoModalOpen(false);
                  }}
                  className="py-2.5 px-3 rounded-lg bg-rose-500/15 border border-rose-400/40 text-xs font-bold text-rose-200 cursor-pointer"
                >
                  Remove
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SETTINGS -> TEAM ROSTER MODAL (Strictly Gated Behind ownerUnlocked) */}
      {ownerUnlocked && teamModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Settings Team Roster"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
          onClick={() => setTeamModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[380px] max-h-[82dvh] rounded-xl bg-[#120A24] border border-purple-400/35 p-4 flex flex-col gap-3 overflow-hidden"
          >
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[9.5px] font-extrabold uppercase tracking-wider text-amber-300 block">
                  Settings • Team &amp; Venue
                </span>
                <h3 className="font-display font-extrabold text-sm text-white">
                  {activeTenantVenue?.name || 'Venue Staff'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setTeamModalOpen(false)}
                className="w-7 h-7 rounded-lg bg-white/10 text-xs font-bold text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            {!isDemoVenue && (
              <div className="px-3 py-2 rounded-lg bg-[#080412] border border-amber-400/25 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-amber-200">Venue Logo</span>
                <button
                  type="button"
                  onClick={() => {
                    setTeamModalOpen(false);
                    setLogoError('');
                    setLogoModalOpen(true);
                  }}
                  className="px-2.5 py-1 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-[10px] font-extrabold text-amber-200 cursor-pointer"
                >
                  {activeTenantVenue?.logo_url ? 'Replace' : 'Upload'}
                </button>
              </div>
            )}

            {activeTenantVenue?.slug && (
              <div className="p-2.5 rounded-lg bg-[#080412] border border-purple-400/25 space-y-1.5">
                <span className="text-[9.5px] font-extrabold uppercase tracking-wider text-purple-300/80 block">
                  Venue Surface URLs
                </span>
                {(() => {
                  const slug = activeTenantVenue.slug;
                  const guestBase = (
                    process.env.NEXT_PUBLIC_GUEST_APP_URL || ''
                  ).replace(/\/$/, '');
                  const barBase = (
                    process.env.NEXT_PUBLIC_BAR_APP_URL || ''
                  ).replace(/\/$/, '');
                  const posBase =
                    typeof window !== 'undefined' ? window.location.origin : '';
                  const links = [
                    {
                      key: 'guest',
                      label: 'Guest Booking',
                      url: guestBase ? `${guestBase}/book/${slug}` : `/book/${slug}`,
                    },
                    {
                      key: 'bar',
                      label: 'Bar Dispatch',
                      url: barBase ? `${barBase}/${slug}` : `/${slug}`,
                    },
                    {
                      key: 'pos',
                      label: 'Staff / Owner POS',
                      url: posBase ? `${posBase}/?venue=${slug}` : `/?venue=${slug}`,
                    },
                  ];
                  return links.map((item) => (
                    <div
                      key={item.key}
                      className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-[#120A24] border border-white/10"
                    >
                      <div className="min-w-0">
                        <span className="text-[9px] font-bold uppercase tracking-wider text-purple-300/75 block">
                          {item.label}
                        </span>
                        <span className="text-[10.5px] font-mono text-purple-100 truncate block">
                          {item.url}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(item.url);
                            setCopiedSurfaceUrlKey(item.key);
                            showToast(`Copied ${item.label} URL`, 'success');
                            setTimeout(
                              () =>
                                setCopiedSurfaceUrlKey((prev) =>
                                  prev === item.key ? null : prev
                                ),
                              1800
                            );
                          } catch {
                            showToast(`Copy failed — ${item.url}`, 'warn');
                          }
                        }}
                        className="shrink-0 px-2.5 py-1 rounded-md bg-purple-600/35 hover:bg-purple-600/55 border border-purple-400/40 text-[10px] font-extrabold text-white cursor-pointer"
                      >
                        {copiedSurfaceUrlKey === item.key ? 'Copied ✓' : 'Copy'}
                      </button>
                    </div>
                  ));
                })()}
              </div>
            )}

            <div className="p-2.5 rounded-lg bg-[#080412] border border-purple-400/25 space-y-2">
              <input
                type="text"
                value={newTeamName}
                onChange={(e) => setNewTeamName(e.target.value)}
                placeholder="Staff Full Name"
                className="w-full px-2.5 py-1.5 rounded bg-[#120A24] border border-purple-400/30 text-xs text-white"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={newTeamRole}
                  onChange={(e) => {
                    const nextRole = e.target.value as VenueMemberRole;
                    setNewTeamRole(nextRole);
                    setNewTeamPin(nextRole === 'gm' ? '' : '1234');
                  }}
                  className="px-2 py-1.5 rounded bg-[#120A24] border border-purple-400/30 text-xs text-white"
                >
                  <option value="gm">GM (6-Digit PIN)</option>
                  <option value="manager">Manager</option>
                  <option value="server">Server</option>
                  <option value="bartender">Bartender</option>
                </select>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={newTeamRole === 'gm' ? 6 : 4}
                  value={newTeamPin}
                  onChange={(e) => setNewTeamPin(e.target.value.replace(/\D/g, ''))}
                  placeholder={newTeamRole === 'gm' ? '6-digit GM PIN' : '4-digit PIN'}
                  className="px-2 py-1.5 rounded bg-[#120A24] border border-purple-400/30 text-xs text-white font-mono"
                />
              </div>
              <button
                type="button"
                onClick={async () => {
                  if (!newTeamName.trim()) return;
                  if (newTeamRole === 'gm' && !/^\d{6}$/.test(newTeamPin)) {
                    showToast('GM requires a 6-digit numeric PIN.', 'warn');
                    return;
                  }
                  await addVenueMember({
                    venue_id: activeTenantVenueId,
                    email:
                      newTeamEmail.trim() ||
                      `${newTeamName.trim().toLowerCase().replace(/\s+/g, '.')}@nix.vip`,
                    full_name: newTeamName.trim(),
                    role: newTeamRole,
                    pin_code: newTeamPin || '1234',
                    active: true,
                  });
                  setNewTeamName('');
                  setNewTeamEmail('');
                  setNewTeamPin(newTeamRole === 'gm' ? '' : '1234');
                  showToast('Team member added.', 'success');
                }}
                className="w-full py-1.5 rounded-md bg-purple-600/40 border border-purple-400/45 text-xs font-bold text-white cursor-pointer"
              >
                + Add Team Member
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto thin-scroll space-y-1.5">
              {tenantMembers
                .filter((m) => m.venue_id === activeTenantVenueId)
                .map((m) => (
                  <div
                    key={m.id}
                    className="px-3 py-2 rounded-lg bg-white/[0.04] border border-white/10 space-y-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-white truncate">{m.full_name}</p>
                        <p className="text-[10px] text-purple-300/75 uppercase tracking-wider">
                          {m.role} • PIN {m.pin_code || '1234'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {m.role !== 'owner' && m.role !== 'gm' && (
                          <button
                            type="button"
                            onClick={() => {
                              setPromoteTargetId((prev) => (prev === m.id ? null : m.id));
                              setPromotePin('');
                            }}
                            className="px-2 py-1 rounded bg-amber-500/15 border border-amber-400/35 text-[10px] font-bold text-amber-200 cursor-pointer"
                          >
                            Promote GM
                          </button>
                        )}
                        {m.role !== 'owner' && (
                          <button
                            type="button"
                            onClick={() => void removeVenueMember(m.id)}
                            className="px-2 py-1 rounded bg-rose-500/15 border border-rose-400/35 text-[10px] font-bold text-rose-200 cursor-pointer"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                    {promoteTargetId === m.id && (
                      <div className="flex items-center gap-1.5 pt-1 border-t border-white/10">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={promotePin}
                          onChange={(e) => setPromotePin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder="Assign 6-digit GM PIN"
                          className="flex-1 px-2 py-1 rounded bg-[#080412] border border-amber-400/35 text-[11px] text-white font-mono"
                        />
                        <button
                          type="button"
                          disabled={!/^\d{6}$/.test(promotePin)}
                          onClick={async () => {
                            await updateVenueMember(m.id, {
                              role: 'gm',
                              pin_code: promotePin,
                            });
                            setPromoteTargetId(null);
                            setPromotePin('');
                            showToast(`${m.full_name} promoted to GM`, 'success');
                          }}
                          className="px-2.5 py-1 rounded bg-amber-500 text-[#140D04] text-[10px] font-extrabold cursor-pointer disabled:opacity-45"
                        >
                          Confirm
                        </button>
                      </div>
                    )}
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* CENTERED SHIFT COMPLETE SUMMARY MODAL (OVERLAYS LOCKED PIN SCREEN ON CLOCK OUT) */}
      <ShiftClockOutSummaryModal
        summary={clockOutSummary}
        onDone={() => setClockOutSummary(null)}
      />

      <NixNotificationToast
        alert={staffPush.activeAlert}
        onDismiss={staffPush.dismissAlert}
      />
    </>
  );
}
