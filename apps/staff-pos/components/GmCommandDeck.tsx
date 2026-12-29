'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createNixSupabaseClient,
  formatPhpCurrency,
  getAssignedServerForBooth,
  INTERPOL_FLOOR_SECTIONS,
  INTERPOL_FLOOR_SERVERS,
  INTERPOL_GM_BOOTH_CODES,
  INTERPOL_MEZZANINE_VIP_BOOTHS,
  normalizeBoothCode,
  resolveFloorServer,
  useMultiTenantPlatform,
  type DrinkTicket,
  type FloorServerKey,
  type FloorServerProfile,
  type NightlyPhase,
  type ServerRatingSummary,
  type TablePageRequest,
  type VenueMemberRecord,
  type VenueShiftStatus,
} from '@nix/database';
import type { CompDiscountRequest } from './compRequests';
import { NixMapWatermarkSvg } from './NixBrandLogo';
import type { StaffShiftRow } from './staffAttendance';
import { resolveShiftVenueUuid } from './staffAttendance';
import { formatPaymentMethodLabel, type SettledTabRecord } from './CustomerTabModal';
import type { StaffBoothViewModel } from './StaffFloorStage';
import { SuperAdminTenantsPanel } from './SuperAdminTenantsPanel';
import { BoothSpendDetailOverlay } from './BoothSpendDetailOverlay';

export interface TonightReservationSummary {
  id: string;
  boothCode: string;
  guestName: string;
  partySize: number;
  minSpendPhp: number;
  depositPhp: number;
  status: string;
  notes: string | null;
  eventNightSlug: string;
}

interface GmCommandDeckProps {
  venueId?: string;
  brandMode?: 'interpol' | 'nix';
  externalStageCommand?: { action: 'floor_map' | 'roster'; nonce: number } | null;
  tonightReservations?: TonightReservationSummary[];
  tablesWithLiveSpend: StaffBoothViewModel[];
  availableEventNights?: Array<{ slug: string; label: string }>;
  selectedEventNight?: string;
  onSelectEventNight?: (slug: string) => void;
  tickets: DrinkTicket[];
  visiblePendingTablePages: TablePageRequest[];
  settledTabs: Record<string, SettledTabRecord>;
  billedOutRevenuePhp?: number;
  billedOutBoothCount?: number;
  floorAssignments: Record<string, FloorServerKey>;
  getServerRatingSummary: (serverKey: FloorServerKey) => ServerRatingSummary;
  compRequests: CompDiscountRequest[];
  pendingCompCount: number;
  shiftStatus?: VenueShiftStatus;
  barReconciledBy?: string | null;
  isDemoVenue?: boolean;
  venueMembers?: VenueMemberRecord[];
  staffRole?: 'owner' | 'gm' | 'staff';
  nightlyPhase?: NightlyPhase;
  onChangeNightlyPhase?: (phase: NightlyPhase) => Promise<unknown> | void;
  previousDayStats?: { volumePhp: number; activeBooths: number; closedAt: string } | null;
  onEndDay?: (summary: { volumePhp: number; activeBooths: number }) => Promise<void> | void;
  pendingEscalations?: TablePageRequest[];
  onAcknowledgeEscalation?: (page: TablePageRequest) => Promise<void>;
  isSuperAdmin?: boolean;
  superAdminEmail?: string | null;
  onFinalizeMasterEodCsv?: () => void;
  onAssignBooth: (boothCode: string, serverKey: FloorServerKey) => Promise<void>;
  onAssignSection: (boothCodes: string[], serverKey: FloorServerKey) => Promise<void>;
  onApproveCompRequest?: (id: string) => void;
  onDeclineCompRequest?: (id: string) => void;
  onOpenLegacyOps: () => void;
  onToast: (text: string, tone?: 'info' | 'success' | 'warn') => void;
}

type GmStageMode = 'volume' | 'map';
type GmDrawerTab = 'assignments' | 'ratings' | 'velocity' | 'tenants';
type FloorHudMode = 'spend' | 'sla' | 'staff' | 'close_out';
const HUD_MODE_ORDER: FloorHudMode[] = ['spend', 'sla', 'staff', 'close_out'];
type AssignmentTarget =
  | { kind: 'booth'; code: string; label: string }
  | { kind: 'section'; sectionId: string; label: string; boothCodes: string[] };

const DRAWER_PEEK_HEIGHT = 114;
const NIX_PLATFORM_FEE_RATE = 0.025;

const UNASSIGNED_SERVER_PROFILE: FloorServerProfile = {
  id: 'unassigned',
  key: '' as FloorServerKey,
  name: 'Unassigned',
  fullName: 'Unassigned',
  role: 'Unassigned',
  avatarUrl: null,
  initials: '—',
  accentGradient: 'from-slate-700/70 via-slate-800/70 to-slate-900/70',
  baseRating: 0,
  baseRatingCount: 0,
  baseClosedBooths: 0,
};

function ServerAvatar({
  server,
  size = 'md',
  failedAvatars,
  onAvatarError,
}: {
  server: FloorServerProfile;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  failedAvatars: Record<string, true>;
  onAvatarError: (key: string) => void;
}) {
  const sizeClass =
    size === 'xs'
      ? 'w-5 h-5 text-[9px]'
      : size === 'sm'
        ? 'w-7 h-7 text-[10px]'
        : size === 'lg'
          ? 'w-11 h-11 text-xs'
          : 'w-9 h-9 text-[11px]';

  const showImg = Boolean(server.avatarUrl && !failedAvatars[server.key]);

  return (
    <span className="relative inline-flex shrink-0">
      {showImg ? (
        <img
          src={server.avatarUrl!}
          alt={server.name}
          onError={() => onAvatarError(server.key)}
          className={`${sizeClass} rounded-full object-cover ring-1 ring-amber-300/45 shadow-sm`}
        />
      ) : (
        <span
          className={`${sizeClass} rounded-full bg-gradient-to-br ${server.accentGradient} ring-1 ring-white/25 flex items-center justify-center font-display font-extrabold text-white shadow-sm`}
        >
          {server.initials}
        </span>
      )}
      {size !== 'xs' && (
        <span
          aria-hidden="true"
          className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#140b29]"
        />
      )}
    </span>
  );
}

export function GmCommandDeck({
  venueId = 'interpol-cebu',
  brandMode = 'interpol',
  externalStageCommand = null,
  tonightReservations = [],
  tablesWithLiveSpend,
  availableEventNights = [],
  selectedEventNight = 'all',
  onSelectEventNight,
  tickets,
  visiblePendingTablePages,
  settledTabs,
  billedOutRevenuePhp = 0,
  billedOutBoothCount = 0,
  floorAssignments,
  getServerRatingSummary,
  compRequests,
  pendingCompCount,
  shiftStatus = 'OPEN',
  barReconciledBy,
  isDemoVenue = true,
  venueMembers = [],
  staffRole = 'owner',
  nightlyPhase = 'pre_open',
  onChangeNightlyPhase,
  previousDayStats = null,
  onEndDay,
  pendingEscalations = [],
  onAcknowledgeEscalation,
  isSuperAdmin = false,
  superAdminEmail = null,
  onFinalizeMasterEodCsv,
  onAssignBooth,
  onAssignSection,
  onApproveCompRequest,
  onDeclineCompRequest,
  onOpenLegacyOps,
  onToast,
}: GmCommandDeckProps) {
  const {
    venues: platformVenues,
    ledger: platformLedger,
    platformSummary,
    toggleVenueFeatureFlag,
    updateVenueStatus,
    updateVenuePricing,
    deleteTenantVenue,
  } = useMultiTenantPlatform({ enabled: isSuperAdmin });
  const [superAdminScope, setSuperAdminScope] = useState<'platform' | 'sandbox'>('platform');
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageMode, setStageMode] = useState<GmStageMode>(
    nightlyPhase === 'open' ? 'map' : 'volume'
  );
  const [kpiIndex, setKpiIndex] = useState<number>(0);
  const [drawerSnap, setDrawerSnap] = useState<'peek' | 'expanded'>('peek');
  const [drawerTab, setDrawerTab] = useState<GmDrawerTab>('assignments');
  const [drawerHudMode, setDrawerHudMode] = useState<FloorHudMode>(
    nightlyPhase === 'open' ? 'spend' : 'staff'
  );
  const [spendDetailBoothCode, setSpendDetailBoothCode] = useState<string | null>(null);
  const [confirmCloseOut, setConfirmCloseOut] = useState(false);
  const [hudDragOffsetPx, setHudDragOffsetPx] = useState(0);
  const [isHudDragging, setIsHudDragging] = useState(false);
  const hudTrackDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    lockedAxis: 'x' | 'y' | null;
    offsetPx: number;
  } | null>(null);
  const headerSwipeRef = useRef<{ startX: number; startY: number } | null>(null);

  const activeHudIndex = Math.max(0, HUD_MODE_ORDER.indexOf(drawerHudMode));

  const selectHudMode = (mode: FloorHudMode) => {
    setDrawerHudMode(mode);
    setHudDragOffsetPx(0);
    setIsHudDragging(false);
  };

  const stepHudMode = (delta: 1 | -1) => {
    const nextIdx = (activeHudIndex + delta + HUD_MODE_ORDER.length) % HUD_MODE_ORDER.length;
    const nextMode = HUD_MODE_ORDER[nextIdx];
    if (nextMode) selectHudMode(nextMode);
  };

  useEffect(() => {
    if (nightlyPhase === 'open') {
      setStageMode('map');
      setDrawerHudMode('spend');
      setHudDragOffsetPx(0);
    } else if (
      nightlyPhase === 'pre_open' ||
      nightlyPhase === 'ready' ||
      nightlyPhase === 'reconciliation'
    ) {
      setStageMode('volume');
    }
  }, [nightlyPhase]);

  const handleHudTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (dragAssignState) return;
    hudTrackDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lockedAxis: null,
      offsetPx: 0,
    };
  };

  const handleHudTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = hudTrackDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId || dragAssignState) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (drag.lockedAxis === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dx) > Math.abs(dy)) {
        drag.lockedAxis = 'x';
        setIsHudDragging(true);
      } else {
        drag.lockedAxis = 'y';
        hudTrackDragRef.current = null;
        return;
      }
    }
    if (drag.lockedAxis === 'x') {
      e.stopPropagation();
      const atStartEdge = activeHudIndex === 0 && dx > 0;
      const atEndEdge = activeHudIndex === HUD_MODE_ORDER.length - 1 && dx < 0;
      const dampedDx = atStartEdge || atEndEdge ? dx * 0.28 : dx;
      drag.offsetPx = dampedDx;
      setHudDragOffsetPx(dampedDx);
    }
  };

  const handleHudTrackPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = hudTrackDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    hudTrackDragRef.current = null;
    if (drag.lockedAxis === 'x') {
      e.stopPropagation();
      const dx = drag.offsetPx;
      setIsHudDragging(false);
      setHudDragOffsetPx(0);
      if (dx <= -38 && activeHudIndex < HUD_MODE_ORDER.length - 1) {
        selectHudMode(HUD_MODE_ORDER[activeHudIndex + 1]);
      } else if (dx >= 38 && activeHudIndex > 0) {
        selectHudMode(HUD_MODE_ORDER[activeHudIndex - 1]);
      }
    }
  };

  useEffect(() => {
    if (!externalStageCommand) return;
    if (externalStageCommand.action === 'floor_map') {
      setStageMode('map');
      setDrawerSnap('peek');
    } else if (externalStageCommand.action === 'roster') {
      setStageMode('volume');
      setDrawerTab('ratings');
      setDrawerSnap('expanded');
    }
  }, [externalStageCommand]);
  const [selectedStaffDetailKey, setSelectedStaffDetailKey] = useState<FloorServerKey | null>(null);
  const [dragAssignState, setDragAssignState] = useState<{
    server: FloorServerProfile;
    currentX: number;
    currentY: number;
  } | null>(null);
  const [dragHoverTarget, setDragHoverTarget] = useState<
    { kind: 'booth'; code: string } | { kind: 'all' } | null
  >(null);
  const [confirmAssignAllServer, setConfirmAssignAllServer] =
    useState<FloorServerProfile | null>(null);
  const dragCandidateRef = useRef<{
    server: FloorServerProfile;
    pointerId: number;
    startX: number;
    startY: number;
    startMs: number;
    active: boolean;
  } | null>(null);
  const suppressNextRosterClickRef = useRef<number>(0);
  const [velocitySortBy, setVelocitySortBy] = useState<'revenue' | 'units'>('revenue');
  const [velocityBarsReady, setVelocityBarsReady] = useState(false);

  useEffect(() => {
    if (drawerTab !== 'velocity') {
      setVelocityBarsReady(false);
      return;
    }
    setVelocityBarsReady(false);
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setVelocityBarsReady(true);
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [drawerTab, velocitySortBy]);
  const [clockNowMs, setClockNowMs] = useState<number>(() => Date.now());
  const [staffShifts, setStaffShifts] = useState<StaffShiftRow[]>([]);

  useEffect(() => {
    const id = setInterval(() => setClockNowMs(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const supabase = createNixSupabaseClient();
    if (!supabase) return;
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    const loadShifts = async (vUuid: string) => {
      try {
        let query = supabase
          .from('staff_shifts')
          .select('*')
          .eq('venue_id', vUuid)
          .order('clock_in_at', { ascending: false });
        if (selectedEventNight && selectedEventNight !== 'all') {
          query = query.eq('event_night_slug', selectedEventNight);
        }
        const { data, error } = await query;
        if (!cancelled && !error && Array.isArray(data)) {
          setStaffShifts(data as StaffShiftRow[]);
        }
      } catch {
        // Ignore if staff_shifts is not migrated yet
      }
    };

    void (async () => {
      const vUuid = await resolveShiftVenueUuid(venueId);
      if (cancelled || !vUuid) return;
      await loadShifts(vUuid);
      if (cancelled) return;
      channel = supabase
        .channel(`nix-gm-staff-shifts-${vUuid}-${Date.now()}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'staff_shifts',
            filter: `venue_id=eq.${vUuid}`,
          },
          () => {
            void loadShifts(vUuid);
          }
        )
        .subscribe();
    })();

    return () => {
      cancelled = true;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [selectedEventNight, venueId]);
  const [drawerDragY, setDrawerDragY] = useState<number | null>(null);
  const [highlightedServerKey, setHighlightedServerKey] = useState<FloorServerKey | null>(null);
  const [assignBrushServerKey, setAssignBrushServerKey] = useState<FloorServerKey | null>(null);
  const [quickMapBoothCode, setQuickMapBoothCode] = useState<string | null>(null);
  const [drawerAssignTarget, setDrawerAssignTarget] = useState<AssignmentTarget | null>(null);
  const [failedAvatars, setFailedAvatars] = useState<Record<string, true>>({});
  const [inspectReceiptRecord, setInspectReceiptRecord] = useState<SettledTabRecord | null>(null);
  const [volumePulseKey, setVolumePulseKey] = useState<number>(0);
  const [orbDragOffsetX, setOrbDragOffsetX] = useState<number>(0);
  const [compReviewModalOpen, setCompReviewModalOpen] = useState(false);
  const [compReviewIndex, setCompReviewIndex] = useState(0);

  const dragRef = useRef<{
    pointerId: number;
    startY: number;
    baseTranslateY: number;
    maxTranslateY: number;
    moved: boolean;
  } | null>(null);
  const orbDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const orbSuppressClickUntilRef = useRef<number>(0);
  const orbWheelCooldownUntilRef = useRef<number>(0);
  const suppressClickUntilRef = useRef<number>(0);
  const prevVolumeRef = useRef<number | null>(null);
  const [openHoldProgress, setOpenHoldProgress] = useState(0);
  const [isHoldingOpenOrb, setIsHoldingOpenOrb] = useState(false);
  const openHoldRafRef = useRef<number | null>(null);
  const openHoldStartRef = useRef<number | null>(null);
  const openHoldCompletedRef = useRef(false);
  const didHoldRef = useRef(false);
  const [ignitionCountdownLabel, setIgnitionCountdownLabel] = useState<string | null>(null);
  const [reconcileModalStaffIndex, setReconcileModalStaffIndex] = useState<number | null>(null);
  const [reconcileModalSlideDir, setReconcileModalSlideDir] = useState<'next' | 'prev'>('next');
  const reconcileSwipeStartXRef = useRef<number | null>(null);
  const [endingDay, setEndingDay] = useState(false);

  const isReadyPhase = nightlyPhase === 'ready';

  useEffect(() => {
    if (!isReadyPhase) {
      setIgnitionCountdownLabel(null);
    }
  }, [isReadyPhase]);

  const handleAvatarError = (key: string) => {
    setFailedAvatars((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
  };

  const activeServerProfiles = useMemo<FloorServerProfile[]>(() => {
    if (isDemoVenue) {
      return [...INTERPOL_FLOOR_SERVERS];
    }
    const staffMembers = venueMembers.filter((m) => m.active !== false);
    const gradients = [
      'from-violet-500 via-purple-500 to-fuchsia-500',
      'from-amber-400 via-orange-500 to-rose-500',
      'from-cyan-500 via-sky-500 to-indigo-500',
      'from-emerald-400 via-teal-500 to-cyan-500',
    ];
    return staffMembers.map((m, idx) => {
      const parts = m.full_name.trim().split(/\s+/);
      const initials =
        parts.length >= 2
          ? `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase()
          : (m.full_name.slice(0, 2) || 'TM').toUpperCase();
      return {
        id: m.id,
        key: m.id as FloorServerKey,
        name: parts[0] || m.full_name,
        fullName: m.full_name,
        role: m.role,
        avatarUrl: null,
        initials,
        accentGradient: gradients[idx % gradients.length],
        baseRating: 5.0,
        baseRatingCount: 0,
        baseClosedBooths: 0,
      };
    });
  }, [isDemoVenue, venueMembers]);

  const resolveBoothServer = useMemo(() => {
    const serverNameByCode = new Map(
      tablesWithLiveSpend.map((t) => [
        normalizeBoothCode(t.code),
        String((t as typeof t & { serverName?: string }).serverName || '').trim(),
      ])
    );
    return (boothCode: string): FloorServerProfile => {
      if (isDemoVenue) {
        return getAssignedServerForBooth(boothCode, floorAssignments);
      }
      const code = normalizeBoothCode(boothCode);
      const hasLiveBookingRow = serverNameByCode.has(code);
      const bookingServerName = serverNameByCode.get(code) || '';
      const assignedKey = hasLiveBookingRow
        ? bookingServerName
        : floorAssignments?.[code];
      if (!assignedKey) {
        return UNASSIGNED_SERVER_PROFILE;
      }
      const lower = String(assignedKey).trim().toLowerCase();
      const matched = activeServerProfiles.find(
        (s) =>
          s.key.toLowerCase() === lower ||
          s.id.toLowerCase() === lower ||
          s.name.toLowerCase() === lower ||
          s.fullName.toLowerCase() === lower
      );
      return matched || UNASSIGNED_SERVER_PROFILE;
    };
  }, [activeServerProfiles, floorAssignments, isDemoVenue, tablesWithLiveSpend]);

  // Map booths with live status & revenue (strictly scoped to tenant when !isDemoVenue)
  const gmBooths = useMemo(() => {
    const byCode = new Map(
      tablesWithLiveSpend.map((t) => [normalizeBoothCode(t.code), t])
    );
    const boothCodeList = isDemoVenue
      ? INTERPOL_GM_BOOTH_CODES
      : tablesWithLiveSpend.map((t) => normalizeBoothCode(t.code));

    return boothCodeList.map((code) => {
      const table = byCode.get(code);
      const boothTickets = tickets.filter(
        (t) =>
          normalizeBoothCode(t.table_id) === code &&
          !['canceled', 'cancelled', 'void'].includes(String(t.status || '').toLowerCase())
      );
      const hasPendingPage = visiblePendingTablePages.some(
        (p) => normalizeBoothCode(p.table_code) === code
      );
      const hasReady = boothTickets.some((t) =>
        ['ready', 'poured', 'completed'].includes(String(t.status || '').toLowerCase())
      );
      const hasPouring = boothTickets.some((t) =>
        ['pending', 'sent', 'preparing', 'making', 'cached'].includes(
          String(t.status || '').toLowerCase()
        )
      );
      const settledTickets = boothTickets.filter((t) =>
        ['settled', 'paid', 'closed'].includes(String(t.status || '').toLowerCase())
      );
      const unsettledTickets = boothTickets.filter(
        (t) =>
          !['settled', 'paid', 'closed'].includes(String(t.status || '').toLowerCase()) &&
          t.items.length > 0
      );
      const isSettled =
        Boolean(settledTabs[code]) ||
        (settledTickets.length > 0 && unsettledTickets.length === 0);

      const bookingStatus = String(
        (table as (typeof table & { bookingStatus?: string }) | undefined)?.bookingStatus || ''
      ).toLowerCase();
      const isActive = bookingStatus === 'checked_in';

      const assignedServer = resolveBoothServer(code);
      const spendPhp = table?.currentSpendPhp ?? 0;
      const depositPhp = isActive ? (table?.depositPhp ?? 5000) : 0;

      let dotClass = 'bg-slate-400/50';
      let statusLabel = 'OPEN';
      if (hasPendingPage) {
        dotClass = 'bg-fuchsia-400 animate-ping';
        statusLabel = 'PAGE';
      } else if (hasReady) {
        dotClass = 'bg-emerald-300 animate-ping';
        statusLabel = 'PICKUP';
      } else if (hasPouring) {
        dotClass = 'bg-amber-300 animate-pulse';
        statusLabel = 'POURING';
      } else if (isSettled) {
        dotClass = 'bg-emerald-400';
        statusLabel = 'SETTLED';
      } else if (isActive) {
        dotClass = 'bg-emerald-400';
        statusLabel = 'ACTIVE';
      }

      return {
        code,
        guestName: table?.guestName ?? 'Walk-In VIP',
        minSpendPhp: table?.minSpendPhp ?? 15000,
        spendPhp,
        depositPhp,
        isActive,
        isSettled,
        hasPendingPage,
        hasReady,
        hasPouring,
        assignedServer,
        dotClass,
        statusLabel,
      };
    });
  }, [activeServerProfiles, floorAssignments, isDemoVenue, settledTabs, tablesWithLiveSpend, tickets, visiblePendingTablePages]);

  const activeBoothCount = useMemo(
    () =>
      tablesWithLiveSpend.filter(
        (t) =>
          String((t as typeof t & { bookingStatus?: string }).bookingStatus || '').toLowerCase() ===
          'checked_in'
      ).length,
    [tablesWithLiveSpend]
  );

  // Tonight's live VIP volume: delivered/settled drink_tickets for checked-in bookings + billed-out bookings for the selected night
  const nightTotalVolumePhp = useMemo(() => {
    let checkedInVolumePhp = 0;
    for (const table of tablesWithLiveSpend) {
      const bookingStatus = String(
        (table as typeof table & { bookingStatus?: string }).bookingStatus || ''
      ).toLowerCase();
      if (bookingStatus !== 'checked_in') continue;
      checkedInVolumePhp += table.currentSpendPhp;
    }
    return checkedInVolumePhp + billedOutRevenuePhp;
  }, [billedOutRevenuePhp, tablesWithLiveSpend]);

  const nixFeeSplitPhp = Math.round(nightTotalVolumePhp * NIX_PLATFORM_FEE_RATE);

  // Live Open Tab Balance across active, unsettled booths
  const { openTabBalancePhp, openBoothCount } = useMemo(() => {
    let balanceSum = 0;
    let openCount = 0;

    for (const table of tablesWithLiveSpend) {
      const code = normalizeBoothCode(table.code);
      const boothTickets = tickets.filter(
        (t) =>
          normalizeBoothCode(t.table_id) === code &&
          !['canceled', 'cancelled', 'void'].includes(String(t.status || '').toLowerCase())
      );
      const settledTickets = boothTickets.filter((t) =>
        ['settled', 'paid', 'closed'].includes(String(t.status || '').toLowerCase())
      );
      const unsettledTickets = boothTickets.filter(
        (t) =>
          !['settled', 'paid', 'closed'].includes(String(t.status || '').toLowerCase()) &&
          t.items.length > 0
      );
      const isSettled =
        Boolean(settledTabs[code]) ||
        (settledTickets.length > 0 && unsettledTickets.length === 0);
      const bookingStatus = String(
        (table as typeof table & { bookingStatus?: string }).bookingStatus || ''
      ).toLowerCase();
      const isActive = bookingStatus === 'checked_in';

      if (!isActive || isSettled) continue;

      openCount += 1;
      const hasPriorSettlement = settledTickets.length > 0;
      const unsettledSpend = unsettledTickets.reduce(
        (sum, t) => sum + t.items.reduce((s, item) => s + item.qty * item.unit_price_php, 0),
        0
      );
      const grossOpen = (hasPriorSettlement ? 0 : table.baseSpendPhp) + unsettledSpend;
      const boothOpenDue = hasPriorSettlement
        ? Math.max(0, unsettledSpend - table.approvedCompPhp)
        : Math.max(
            0,
            Math.max(table.minSpendPhp, grossOpen) - table.approvedCompPhp - table.depositPhp
          );
      balanceSum += boothOpenDue;
    }

    return { openTabBalancePhp: balanceSum, openBoothCount: openCount };
  }, [settledTabs, tablesWithLiveSpend, tickets]);

  const avgBoothSpendPhp =
    activeBoothCount > 0 ? Math.round(nightTotalVolumePhp / activeBoothCount) : 0;

  // Owner Time Tracking & Velocity Metrics (strictly scoped to selected event night)
  const { activeTableDurations, avgDeliveryOverallLabel, avgDeliveryByServer, topSellers, peakHourLabel } =
    useMemo(() => {
      const IDLE_MS = 45 * 60 * 1000;
      const formatElapsed = (ms: number) => {
        const totalMins = Math.max(0, Math.floor(ms / 60_000));
        const hrs = Math.floor(totalMins / 60);
        const mins = totalMins % 60;
        return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
      };
      const formatSpeed = (ms: number) => {
        const totalSec = Math.max(0, Math.round(ms / 1000));
        const mins = Math.floor(totalSec / 60);
        const secs = totalSec % 60;
        return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
      };

      // 1. Active Table Duration (checked_in tables only) + 45m Idle detection
      const durations = tablesWithLiveSpend
        .filter(
          (t) =>
            String((t as typeof t & { bookingStatus?: string }).bookingStatus || '').toLowerCase() ===
            'checked_in'
        )
        .map((t) => {
          const checkedInIso = (t as typeof t & { checkedInAt?: string | null }).checkedInAt;
          const checkedInMs = checkedInIso ? new Date(checkedInIso).getTime() : NaN;
          const elapsedMs = Number.isFinite(checkedInMs) ? Math.max(0, clockNowMs - checkedInMs) : 0;

          const tableCodeNorm = normalizeBoothCode(t.code);
          const tableTicketTimes = tickets
            .filter(
              (tk) =>
                (tk.booking_id && String(tk.booking_id) === t.id) ||
                (!tk.booking_id && normalizeBoothCode(tk.table_id) === tableCodeNorm)
            )
            .map((tk) => new Date(tk.created_at).getTime())
            .filter((ms) => Number.isFinite(ms));
          const lastActivityMs =
            tableTicketTimes.length > 0
              ? Math.max(...tableTicketTimes)
              : Number.isFinite(checkedInMs)
                ? checkedInMs
                : clockNowMs;
          const idleMs = Math.max(0, clockNowMs - lastActivityMs);
          return {
            id: t.id,
            code: t.code,
            guestName: t.guestName,
            elapsedLabel: Number.isFinite(checkedInMs) ? formatElapsed(elapsedMs) : '—',
            isIdle: idleMs >= IDLE_MS,
            idleLabel: formatElapsed(idleMs),
          };
        });

      // 2. Avg Order-to-Delivery Speed across delivered tickets
      const deliveryDiffs: number[] = [];
      const byServer = new Map<string, number[]>();
      for (const tk of tickets) {
        if (String(tk.status || '').toLowerCase() !== 'delivered') continue;
        const createdMs = new Date(tk.created_at).getTime();
        const completedIso = tk.delivered_at || tk.updated_at;
        const completedMs = completedIso ? new Date(completedIso).getTime() : NaN;
        if (!Number.isFinite(createdMs) || !Number.isFinite(completedMs) || completedMs < createdMs) {
          continue;
        }
        const diff = completedMs - createdMs;
        deliveryDiffs.push(diff);
        const srv = (tk.staff_name || 'VIP Server').trim();
        const arr = byServer.get(srv) ?? [];
        arr.push(diff);
        byServer.set(srv, arr);
      }
      const avgOverallMs =
        deliveryDiffs.length > 0
          ? deliveryDiffs.reduce((s, d) => s + d, 0) / deliveryDiffs.length
          : null;
      const byServerList = Array.from(byServer.entries())
        .map(([serverName, diffs]) => ({
          serverName,
          count: diffs.length,
          avgLabel: formatSpeed(diffs.reduce((s, d) => s + d, 0) / diffs.length),
        }))
        .sort((a, b) => b.count - a.count);

      // 3. Velocity Report ("Top Sellers") & Peak Hour (Asia/Manila) from delivered/settled tickets
      const itemAgg = new Map<string, { name: string; units: number; revenue: number }>();
      const hourCounts = new Map<string, number>();
      const manilaHourFmt = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Manila',
        hour: 'numeric',
        hour12: true,
      });

      for (const tk of tickets) {
        const st = String(tk.status || '').toLowerCase();
        if (st !== 'delivered' && st !== 'settled') continue;

        const createdMs = new Date(tk.created_at).getTime();
        if (Number.isFinite(createdMs)) {
          const hrLabel = manilaHourFmt.format(new Date(createdMs));
          hourCounts.set(hrLabel, (hourCounts.get(hrLabel) ?? 0) + 1);
        }

        for (const item of tk.items) {
          const qty = Math.max(0, Number(item.qty || 0));
          if (qty <= 0) continue;
          const unitPrice = Math.max(0, Number(item.unit_price_php || 0));
          const key = (item.sku_id || item.name || '').trim().toLowerCase();
          if (!key) continue;
          const existing = itemAgg.get(key);
          if (existing) {
            existing.units += qty;
            existing.revenue += qty * unitPrice;
          } else {
            itemAgg.set(key, {
              name: item.name,
              units: qty,
              revenue: qty * unitPrice,
            });
          }
        }
      }

      const sellers = Array.from(itemAgg.values()).sort((a, b) =>
        velocitySortBy === 'units'
          ? b.units - a.units || b.revenue - a.revenue
          : b.revenue - a.revenue || b.units - a.units
      );

      let bestHour: string | null = null;
      let bestHourCount = 0;
      for (const [hr, cnt] of hourCounts.entries()) {
        if (cnt > bestHourCount) {
          bestHour = hr;
          bestHourCount = cnt;
        }
      }

      return {
        activeTableDurations: durations,
        avgDeliveryOverallLabel: avgOverallMs !== null ? formatSpeed(avgOverallMs) : '—',
        avgDeliveryByServer: byServerList,
        topSellers: sellers,
        peakHourLabel: bestHour ? `${bestHour} (${bestHourCount} orders)` : 'No orders yet',
      };
    }, [clockNowMs, tablesWithLiveSpend, tickets, velocitySortBy]);

  const { approvedCompsTotalPhp, approvedCompsCount, pendingCompRequests, topPendingComp } = useMemo(() => {
    const approved = compRequests.filter((r) => r.status === 'approved');
    const pending = compRequests.filter((r) => r.status === 'pending');
    return {
      approvedCompsTotalPhp: approved.reduce(
        (sum, r) => sum + Math.max(0, r.discountAmountPhp),
        0
      ),
      approvedCompsCount: approved.length,
      pendingCompRequests: pending,
      topPendingComp: pending[0] ?? null,
    };
  }, [compRequests]);

  useEffect(() => {
    if (pendingCompRequests.length === 0) {
      setCompReviewModalOpen(false);
      setCompReviewIndex(0);
    } else if (compReviewIndex >= pendingCompRequests.length) {
      setCompReviewIndex(pendingCompRequests.length - 1);
    }
  }, [compReviewIndex, pendingCompRequests.length]);

  const isRestrictedGm = staffRole === 'gm';

  const ownerKpiSlides = useMemo(() => {
    if (isRestrictedGm) {
      return [
        {
          id: 'gm_ops_booths',
          eyebrow: 'OPERATIONAL MODE • GM',
          value: `${activeBoothCount} / ${gmBooths.length}`,
          sublabel: 'ACTIVE BOOTHS ON FLOOR',
        },
        {
          id: 'gm_ops_tickets',
          eyebrow: 'LIVE BAR DISPATCH',
          value: `${tickets.filter((t) => t.status === 'sent' || t.status === 'ready').length}`,
          sublabel: 'TICKETS IN QUEUE • PAYOUTS OWNER ONLY',
        },
      ];
    }

    if (isSuperAdmin && superAdminScope === 'platform') {
      return [
        {
          id: 'platform_earnings',
          eyebrow: 'NIX PLATFORM EARNINGS',
          value: formatPhpCurrency(platformSummary.totalPlatformEarningsPhp),
          sublabel: `${platformSummary.activeTenantsCount} ACTIVE NON-DEMO CLUBS`,
        },
        {
          id: 'platform_cuts',
          eyebrow: 'LIVE FEE CUTS',
          value: formatPhpCurrency(platformSummary.totalFeeCutPhp),
          sublabel: `ON ${formatPhpCurrency(platformSummary.totalGrossVolumePhp)} GROSS`,
        },
        {
          id: 'setup_fees',
          eyebrow: 'ONBOARDING & SETUP FEES',
          value: formatPhpCurrency(platformSummary.totalSetupFeesPhp),
          sublabel: `${platformSummary.totalTenantsCount} TOTAL TENANTS`,
        },
      ];
    }

    return [
      {
        id: 'volume',
        eyebrow: isSuperAdmin ? 'SANDBOX VOLUME' : "TONIGHT'S VOLUME",
        value: formatPhpCurrency(nightTotalVolumePhp),
        sublabel: `${activeBoothCount} ACTIVE • BILLED OUT ${formatPhpCurrency(billedOutRevenuePhp)} (${billedOutBoothCount})`,
      },
      {
        id: 'open_tabs',
        eyebrow: 'OPEN TAB BALANCE',
        value: formatPhpCurrency(openTabBalancePhp),
        sublabel: `${openBoothCount} OPEN BOOTH${openBoothCount === 1 ? '' : 'S'}`,
      },
      {
        id: 'avg_spend',
        eyebrow: 'AVG BOOTH SPEND',
        value: formatPhpCurrency(avgBoothSpendPhp),
        sublabel: 'PER ACTIVE BOOTH',
      },
      {
        id: 'comps',
        eyebrow: 'COMPS TONIGHT',
        value: formatPhpCurrency(approvedCompsTotalPhp),
        sublabel: `${approvedCompsCount} COMP${approvedCompsCount === 1 ? '' : 'S'} APPROVED`,
      },
      {
        id: 'nix_split',
        eyebrow: 'NIX FEE SPLIT (2.5%)',
        value: formatPhpCurrency(nixFeeSplitPhp),
        sublabel: 'NET PARTNER SHARE',
      },
    ];
  }, [
    activeBoothCount,
    approvedCompsCount,
    approvedCompsTotalPhp,
    avgBoothSpendPhp,
    gmBooths.length,
    isRestrictedGm,
    isSuperAdmin,
    nightTotalVolumePhp,
    nixFeeSplitPhp,
    openBoothCount,
    openTabBalancePhp,
    platformSummary.activeTenantsCount,
    platformSummary.totalFeeCutPhp,
    platformSummary.totalGrossVolumePhp,
    platformSummary.totalPlatformEarningsPhp,
    platformSummary.totalSetupFeesPhp,
    platformSummary.totalTenantsCount,
    superAdminScope,
    tickets,
  ]);

  const activeKpiSlide = ownerKpiSlides[kpiIndex] ?? ownerKpiSlides[0];

  // Trigger champagne-gold shockwave pulse whenever tonight's volume increases
  useEffect(() => {
    if (prevVolumeRef.current === null) {
      prevVolumeRef.current = nightTotalVolumePhp;
      return;
    }
    if (nightTotalVolumePhp > prevVolumeRef.current) {
      setVolumePulseKey((k) => k + 1);
    }
    prevVolumeRef.current = nightTotalVolumePhp;
  }, [nightTotalVolumePhp]);

  // Per-server stats (assigned booths, live ratings, closed booths, total VIP sales)
  const serverRosterStats = useMemo(() => {
    return activeServerProfiles.map((server) => {
      const boothList = isDemoVenue
        ? INTERPOL_GM_BOOTH_CODES
        : gmBooths.map((b) => b.code);
      const assignedCodes = boothList.filter(
        (code) => resolveBoothServer(code).key === server.key
      );

      // Compute VIP sales attributed either by ticket.staff_name OR by booth assignment
      const serverBoothSet = new Set(assignedCodes);
      let salesPhp = 0;
      let ticketCount = 0;
      const itemMap = new Map<string, { name: string; qty: number; totalPhp: number }>();
      let biggestTicket: { amountPhp: number; tableCode: string; ticketRef: string } | null = null;
      const countedTicketKeys = new Set<string>();

      for (const t of tickets) {
        const statusLower = String(t.status || '').toLowerCase();
        if (['canceled', 'cancelled', 'void'].includes(statusLower)) continue;
        const staffMatch =
          resolveFloorServer(t.staff_name).key === server.key ||
          String(t.staff_name || '').trim().toLowerCase() === server.fullName.toLowerCase() ||
          String(t.staff_name || '').trim().toLowerCase() === server.name.toLowerCase();
        const boothMatch = serverBoothSet.has(normalizeBoothCode(t.table_id));
        if (staffMatch || boothMatch) {
          const key = t.idempotency_key || t.id;
          if (!countedTicketKeys.has(key)) {
            countedTicketKeys.add(key);
            ticketCount += 1;
            const ticketTotal = t.items.reduce(
              (sum, item) => sum + item.qty * item.unit_price_php,
              0
            );
            salesPhp += ticketTotal;
            const tableCode = normalizeBoothCode(t.table_id) || t.table_id || 'VIP';
            if (!biggestTicket || ticketTotal > biggestTicket.amountPhp) {
              biggestTicket = {
                amountPhp: ticketTotal,
                tableCode,
                ticketRef: String(t.id || key).slice(0, 8).toUpperCase(),
              };
            }
            for (const item of t.items) {
              const itemName = item.name || item.sku_id || 'Bottle';
              const prev = itemMap.get(itemName) || { name: itemName, qty: 0, totalPhp: 0 };
              prev.qty += item.qty;
              prev.totalPhp += item.qty * item.unit_price_php;
              itemMap.set(itemName, prev);
            }
          }
        }
      }

      const itemsSold = Array.from(itemMap.values()).sort((a, b) => b.totalPhp - a.totalPhp);

      // Include base booth spend for booths assigned to this server
      for (const code of assignedCodes) {
        const table = tablesWithLiveSpend.find((t) => normalizeBoothCode(t.code) === code);
        if (table) {
          salesPhp += table.baseSpendPhp;
        }
      }

      const liveClosedCount = assignedCodes.filter((code) => {
        if (settledTabs[code]) return true;
        const boothTickets = tickets.filter(
          (t) => normalizeBoothCode(t.table_id) === code
        );
        return (
          boothTickets.length > 0 &&
          boothTickets.every((t) =>
            ['settled', 'paid', 'closed'].includes(String(t.status || '').toLowerCase())
          )
        );
      }).length;

      const ratingSummary = getServerRatingSummary(server.key);

      return {
        server,
        assignedCodes,
        salesPhp,
        ticketCount,
        itemsSold,
        biggestTicket,
        closedBoothsCount: isDemoVenue ? server.baseClosedBooths + liveClosedCount : liveClosedCount,
        ratingSummary,
      };
    }).sort(
      (a, b) =>
        b.salesPhp - a.salesPhp || b.ratingSummary.average - a.ratingSummary.average
    );
  }, [activeServerProfiles, floorAssignments, getServerRatingSummary, isDemoVenue, settledTabs, tablesWithLiveSpend, tickets]);

  // Drawer drag handlers
  const handleDrawerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement)?.closest('[data-no-drawer-drag="true"]')) return;
    const stageHeight = stageRef.current?.clientHeight || 580;
    const maxTranslateY = Math.max(180, stageHeight - DRAWER_PEEK_HEIGHT);
    const baseTranslateY = drawerSnap === 'peek' ? maxTranslateY : 0;
    dragRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      baseTranslateY,
      maxTranslateY,
      moved: false,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const handleDrawerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dy = e.clientY - drag.startY;
    if (Math.abs(dy) > 7) {
      drag.moved = true;
    }
    if (drag.moved) {
      const nextY = Math.max(0, Math.min(drag.maxTranslateY, drag.baseTranslateY + dy));
      setDrawerDragY(nextY);
    }
  };

  const handleDrawerPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dy = e.clientY - drag.startY;
    const { moved, maxTranslateY } = drag;
    const isCancel = e.type === 'pointercancel';
    dragRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    setDrawerDragY(null);
    if (moved) {
      suppressClickUntilRef.current = Date.now() + 240;
    }
    if (isCancel || !moved) return;

    const threshold = Math.min(60, maxTranslateY * 0.18);
    if (drawerSnap === 'expanded') {
      if (dy > threshold) {
        setAssignBrushServerKey(null);
        setDrawerSnap('peek');
      } else {
        setDrawerSnap('expanded');
      }
    } else {
      setDrawerSnap(dy < -threshold ? 'expanded' : 'peek');
    }
  };

  const handleDrawerHandleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement)?.closest('[data-no-drawer-drag="true"]')) return;
    if (Date.now() < suppressClickUntilRef.current) return;
    setDrawerSnap((prev) => {
      const next = prev === 'peek' ? 'expanded' : 'peek';
      if (next === 'peek') {
        setAssignBrushServerKey(null);
      }
      return next;
    });
  };

  // Swipeable Amber KPI Orb (unified mouse/touch pointer drag + Mac trackpad horizontal wheel)
  const cycleKpi = (delta: number) => {
    setKpiIndex((prev) => (prev + delta + ownerKpiSlides.length) % ownerKpiSlides.length);
  };

  const HOLD_ARM_DELAY_MS = 400;
  const RECONCILE_HOLD_DURATION_MS = 1500;
  const IGNITION_HOLD_DURATION_MS = 1800;

  const cancelOpenHold = () => {
    if (openHoldRafRef.current !== null) {
      cancelAnimationFrame(openHoldRafRef.current);
      openHoldRafRef.current = null;
    }
    openHoldStartRef.current = null;
    setIsHoldingOpenOrb(false);
    setIgnitionCountdownLabel(null);
    if (!openHoldCompletedRef.current) {
      setOpenHoldProgress(0);
    }
  };

  const handleOrbPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    didHoldRef.current = false;
    orbDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic capture failures
    }

    if ((nightlyPhase === 'ready' || nightlyPhase === 'open') && !topPendingComp && onChangeNightlyPhase) {
      openHoldCompletedRef.current = false;
      setOpenHoldProgress(0);
      openHoldStartRef.current = performance.now();

      const step = (now: number) => {
        if (openHoldStartRef.current === null) return;
        const elapsed = now - openHoldStartRef.current;

        if (nightlyPhase === 'ready') {
          if (elapsed >= 120) {
            didHoldRef.current = true;
            setIsHoldingOpenOrb(true);
            const pct = Math.min(1, (elapsed - 120) / IGNITION_HOLD_DURATION_MS);
            setOpenHoldProgress(pct);
            if (pct < 0.33) setIgnitionCountdownLabel('3');
            else if (pct < 0.66) setIgnitionCountdownLabel('2');
            else if (pct < 0.96) setIgnitionCountdownLabel('1');
            else setIgnitionCountdownLabel('Open!');

            if (pct >= 1) {
              openHoldCompletedRef.current = true;
              openHoldStartRef.current = null;
              openHoldRafRef.current = null;
              orbSuppressClickUntilRef.current = Date.now() + 450;
              setTimeout(() => {
                setIsHoldingOpenOrb(false);
                setOpenHoldProgress(0);
                setIgnitionCountdownLabel(null);
                void onChangeNightlyPhase('open');
                onToast('Night is Live!', 'success');
              }, 260);
              return;
            }
          }
          openHoldRafRef.current = requestAnimationFrame(step);
          return;
        }

        // Live Open orb: wait HOLD_ARM_DELAY_MS (~400ms) before arming hold ring so quick taps stay clean
        if (elapsed >= HOLD_ARM_DELAY_MS) {
          didHoldRef.current = true;
          setIsHoldingOpenOrb(true);
          const pct = Math.min(1, (elapsed - HOLD_ARM_DELAY_MS) / RECONCILE_HOLD_DURATION_MS);
          setOpenHoldProgress(pct);
          if (pct >= 1) {
            openHoldCompletedRef.current = true;
            openHoldStartRef.current = null;
            openHoldRafRef.current = null;
            setIsHoldingOpenOrb(false);
            setOpenHoldProgress(0);
            orbSuppressClickUntilRef.current = Date.now() + 450;
            void onChangeNightlyPhase('reconciliation');
            setDrawerSnap('peek');
            onToast('Closing mode active — tap Bar Sales CSV or pull drawer up.', 'info');
            return;
          }
        }
        openHoldRafRef.current = requestAnimationFrame(step);
      };
      openHoldRafRef.current = requestAnimationFrame(step);
    }
  };

  const handleOrbPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = orbDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
      drag.moved = true;
      cancelOpenHold();
    }
    if (drag.moved && nightlyPhase === 'open' && Math.abs(dx) > Math.abs(dy)) {
      setOrbDragOffsetX(Math.max(-28, Math.min(28, dx * 0.45)));
    }
  };

  const handleOrbPointerEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    const hadHeld = didHoldRef.current;
    cancelOpenHold();
    const drag = orbDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const wasMoved = drag.moved;
    const isCancel = e.type === 'pointercancel';
    orbDragRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    setOrbDragOffsetX(0);

    if (hadHeld) {
      e.preventDefault();
      orbSuppressClickUntilRef.current = Date.now() + 350;
      return;
    }

    if (wasMoved) {
      orbSuppressClickUntilRef.current = Date.now() + 240;
      if (!isCancel && nightlyPhase === 'open') {
        if (dx < -32) {
          cycleKpi(1);
        } else if (dx > 32) {
          cycleKpi(-1);
        }
      }
    }
  };

  const handleOrbWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (nightlyPhase !== 'open' || topPendingComp) return;
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    if (Math.abs(e.deltaX) <= 22) return;

    e.stopPropagation();
    const now = Date.now();
    if (now < orbWheelCooldownUntilRef.current) return;
    orbWheelCooldownUntilRef.current = now + 320;

    if (e.deltaX > 0) {
      cycleKpi(1);
    } else {
      cycleKpi(-1);
    }
  };

  const handleOrbClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (didHoldRef.current || Date.now() < orbSuppressClickUntilRef.current) {
      e.preventDefault();
      didHoldRef.current = false;
      return;
    }
    if (nightlyPhase === 'pre_open') {
      if (onChangeNightlyPhase) {
        void onChangeNightlyPhase('staff_assignments');
      }
      setDrawerSnap('peek');
      return;
    }
    if (nightlyPhase === 'staff_assignments') {
      setStageMode('map');
      setDrawerSnap('peek');
      return;
    }
    if (nightlyPhase === 'reconciliation') {
      setDrawerSnap('expanded');
      return;
    }
    if (isReadyPhase) {
      return;
    }
    if (topPendingComp) {
      onOpenLegacyOps();
      return;
    }
    cycleKpi(1);
  };

  const handleQuickAssignFromMap = async (boothCode: string, serverKey: FloorServerKey) => {
    const isUnassign = String(serverKey) === 'unassigned';
    const server = resolveFloorServer(serverKey);
    await onAssignBooth(boothCode, serverKey);
    setQuickMapBoothCode(null);
    onToast(
      isUnassign ? `Unassigned ${boothCode}` : `Assigned ${boothCode} to ${server.name}`,
      'success'
    );
  };

  const handleAssignFromDrawer = async (serverKey: FloorServerKey) => {
    if (!drawerAssignTarget) return;
    const isUnassign = String(serverKey) === 'unassigned';
    const server = resolveFloorServer(serverKey);
    if (drawerAssignTarget.kind === 'booth') {
      await onAssignBooth(drawerAssignTarget.code, serverKey);
      onToast(
        isUnassign
          ? `Unassigned ${drawerAssignTarget.code}`
          : `Assigned ${drawerAssignTarget.code} to ${server.name}`,
        'success'
      );
    } else {
      await onAssignSection(drawerAssignTarget.boothCodes, serverKey);
      onToast(
        isUnassign
          ? `Unassigned ${drawerAssignTarget.label}`
          : `Assigned ${drawerAssignTarget.label} to ${server.name}`,
        'success'
      );
    }
    setDrawerAssignTarget(null);
  };

  const detectFloorDropTarget = useCallback(
    (clientX: number, clientY: number): { kind: 'booth'; code: string } | { kind: 'all' } | null => {
      if (typeof document === 'undefined' || stageMode !== 'map') return null;
      const els = document.elementsFromPoint(clientX, clientY);
      for (const el of els) {
        const boothNode = (el as HTMLElement | SVGElement).closest?.('[data-drop-booth]');
        if (boothNode) {
          const code = boothNode.getAttribute('data-drop-booth');
          if (code) return { kind: 'booth', code };
        }
        const allNode = (el as HTMLElement | SVGElement).closest?.('[data-drop-all]');
        if (allNode) {
          return { kind: 'all' };
        }
      }
      return null;
    },
    [stageMode]
  );

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const cand = dragCandidateRef.current;
      if (!cand || e.pointerId !== cand.pointerId) return;

      const dx = e.clientX - cand.startX;
      const dy = e.clientY - cand.startY;
      const dist = Math.hypot(dx, dy);

      if (!cand.active) {
        // Horizontal swipe -> let roster strip scroll naturally
        if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) {
          dragCandidateRef.current = null;
          return;
        }
        const heldLongEnough = Date.now() - cand.startMs >= 150 && dist < 12;
        const draggedUpward = dy <= -10;
        if (!heldLongEnough && !draggedUpward) return;
        cand.active = true;
        if (stageMode !== 'map') {
          setStageMode('map');
        }
      }

      if (cand.active) {
        if (e.cancelable) e.preventDefault();
        setDragAssignState({
          server: cand.server,
          currentX: e.clientX,
          currentY: e.clientY,
        });
        setDragHoverTarget(detectFloorDropTarget(e.clientX, e.clientY));
      }
    };

    const handlePointerEnd = (e: PointerEvent) => {
      const cand = dragCandidateRef.current;
      if (!cand || e.pointerId !== cand.pointerId) return;
      dragCandidateRef.current = null;

      if (cand.active) {
        suppressNextRosterClickRef.current = Date.now() + 280;
        const target = detectFloorDropTarget(e.clientX, e.clientY);
        setDragAssignState(null);
        setDragHoverTarget(null);

        if (target?.kind === 'booth') {
          void onAssignBooth(target.code, cand.server.key);
          onToast(`Assigned ${target.code} to ${cand.server.name}`, 'success');
        } else if (target?.kind === 'all') {
          setConfirmAssignAllServer(cand.server);
        }
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: false });
    window.addEventListener('pointerup', handlePointerEnd);
    window.addEventListener('pointercancel', handlePointerEnd);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerEnd);
      window.removeEventListener('pointercancel', handlePointerEnd);
    };
  }, [detectFloorDropTarget, onAssignBooth, onToast, stageMode]);

  const handleRosterCardPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    server: FloorServerProfile
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    dragCandidateRef.current = {
      server,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startMs: Date.now(),
      active: false,
    };
  };

  const handleStaffStripTap = (serverKey: FloorServerKey) => {
    if (drawerSnap === 'expanded') {
      // One-tap paint-brush assignment mode inside expanded drawer
      setDrawerAssignTarget(null);
      setAssignBrushServerKey((prev) => {
        const next = prev === serverKey ? null : serverKey;
        if (next) {
          setDrawerTab('assignments');
        }
        return next;
      });
      return;
    }

    // Peek mode: highlight server's tables on the Floor Map stage above
    setQuickMapBoothCode(null);
    setHighlightedServerKey((prev) => {
      const next = prev === serverKey ? null : serverKey;
      if (next) {
        setStageMode('map');
      }
      return next;
    });
  };

  const handleDrawerBoothTap = async (code: string) => {
    if (assignBrushServerKey) {
      const server = resolveFloorServer(assignBrushServerKey);
      await onAssignBooth(code, assignBrushServerKey);
      onToast(`Assigned ${code} to ${server.name}`, 'success');
      return;
    }
    setDrawerAssignTarget({
      kind: 'booth',
      code,
      label: `Booth ${code}`,
    });
  };

  const handleDrawerSectionTap = async (
    sectionId: string,
    label: string,
    boothCodes: string[]
  ) => {
    if (assignBrushServerKey) {
      const server = resolveFloorServer(assignBrushServerKey);
      await onAssignSection(boothCodes, assignBrushServerKey);
      onToast(`Assigned ${label} to ${server.name}`, 'success');
      return;
    }
    setDrawerAssignTarget({
      kind: 'section',
      sectionId,
      label,
      boothCodes,
    });
  };

  const activeBrushServer = assignBrushServerKey
    ? resolveFloorServer(assignBrushServerKey)
    : null;
  const isDragging = drawerDragY !== null;
  const isDrawerBodyVisible = drawerSnap === 'expanded' || isDragging;
  const drawerTransform = isDragging
    ? `translate3d(0, ${drawerDragY.toFixed(1)}px, 0)`
    : drawerSnap === 'peek'
      ? `translate3d(0, calc(100% - ${DRAWER_PEEK_HEIGHT}px), 0)`
      : 'translate3d(0, 0, 0)';

  const gmBoothByCode = useMemo(
    () => new Map(gmBooths.map((b) => [b.code, b])),
    [gmBooths]
  );

  const boothSlaInfo = useMemo(() => {
    const now = Date.now();
    const map = new Map<
      string,
      {
        status: 'fast' | 'warning' | 'overdue';
        label: string;
        avgSec: number | null;
        openCount: number;
        maxOpenSec: number;
      }
    >();
    let totalDeliveredSec = 0;
    let totalDeliveredCount = 0;

    for (const spec of INTERPOL_MEZZANINE_VIP_BOOTHS) {
      const norm = normalizeBoothCode(spec.code);
      const boothTickets = tickets.filter(
        (t) =>
          normalizeBoothCode(t.table_id) === norm &&
          !['canceled', 'cancelled', 'void'].includes(String(t.status || '').toLowerCase())
      );
      let deliveredSec = 0;
      let deliveredCount = 0;
      let openCount = 0;
      let maxOpenSec = 0;

      for (const t of boothTickets) {
        const st = String(t.status || '').toLowerCase();
        const createdMs = t.created_at ? new Date(t.created_at).getTime() : NaN;
        const updatedMs = t.updated_at ? new Date(t.updated_at).getTime() : NaN;
        if (st === 'delivered' || st === 'settled') {
          if (!Number.isNaN(createdMs) && !Number.isNaN(updatedMs) && updatedMs >= createdMs) {
            const sec = Math.round((updatedMs - createdMs) / 1000);
            deliveredSec += sec;
            deliveredCount += 1;
            totalDeliveredSec += sec;
            totalDeliveredCount += 1;
          }
        } else {
          openCount += 1;
          if (!Number.isNaN(createdMs)) {
            maxOpenSec = Math.max(maxOpenSec, Math.round((now - createdMs) / 1000));
          }
        }
      }

      const avgSec = deliveredCount > 0 ? Math.round(deliveredSec / deliveredCount) : null;
      const status: 'fast' | 'warning' | 'overdue' =
        maxOpenSec >= 600 || (avgSec !== null && avgSec >= 600)
          ? 'overdue'
          : maxOpenSec >= 300 || (avgSec !== null && avgSec >= 300)
            ? 'warning'
            : 'fast';
      const booth = gmBoothByCode.get(spec.code);
      const label =
        openCount > 0
          ? `${Math.max(1, Math.round(maxOpenSec / 60))}m wait`
          : avgSec !== null
            ? `${Math.max(1, Math.round(avgSec / 60))}m avg`
            : booth?.isActive
              ? 'Fast'
              : 'Idle';

      map.set(spec.code, { status, label, avgSec, openCount, maxOpenSec });
    }

    const overallAvgSec =
      totalDeliveredCount > 0 ? Math.round(totalDeliveredSec / totalDeliveredCount) : null;
    return { map, overallAvgSec };
  }, [tickets, gmBoothByCode]);

  return (
    <div
      ref={stageRef}
      className="relative flex-1 min-h-0 overflow-hidden bg-transparent select-none"
    >
      {/* =================================================================== */}
      {/* LAYER 1: CENTER STAGE — VOLUME ORB <-> INTERACTIVE FLOOR MAP        */}
      {/* =================================================================== */}
      <div
        aria-hidden={drawerSnap === 'expanded' && !isDragging}
        className={`absolute inset-x-0 top-0 bottom-[114px] z-10 flex flex-col items-center justify-center bg-transparent ${
          stageMode === 'map' ? 'px-2 pt-0.5 pb-1' : 'px-4'
        }`}
      >
        {/* STAGE VIEWPORT (Compact 252px for Orb, Full Available Flex Height for Floor Map) */}
        <div
          className={`relative w-full flex items-center justify-center ${
            stageMode === 'map' ? 'flex-1 min-h-0 h-full' : 'h-[252px] sm:h-[264px]'
          }`}
        >
          {/* MODE A: RICH SOLID AMBER OWNER KPI HERO ORB (SWIPEABLE + TAP TO CYCLE) */}
          <div
            onWheel={handleOrbWheel}
            className={`absolute inset-0 flex flex-col items-center justify-center px-1 text-center transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              stageMode === 'volume'
                ? 'opacity-100 scale-100 pointer-events-auto'
                : 'opacity-0 scale-90 pointer-events-none'
            }`}
          >
            <div className="relative flex items-center justify-center">
              {/* Stage-Specific Ambient Breathing Halo */}
              {nightlyPhase === 'open' && topPendingComp ? (
                <>
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute w-52 h-52 rounded-full border-2 border-amber-300/85 shadow-[0_0_44px_rgba(245,158,11,0.55)] staff-page-sonar"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute w-52 h-52 rounded-full border border-amber-200/70 staff-page-sonar"
                    style={{ animationDelay: '0.65s' }}
                  />
                </>
              ) : nightlyPhase === 'pre_open' ? (
                <>
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute w-[228px] h-[228px] rounded-full border border-purple-400/45 shadow-[0_0_54px_rgba(139,92,246,0.38)]"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute w-[248px] h-[248px] rounded-full bg-[radial-gradient(circle,rgba(139,92,246,0.22)_0%,rgba(91,33,182,0.08)_55%,transparent_74%)] blur-md"
                  />
                </>
              ) : nightlyPhase === 'staff_assignments' ? (
                <>
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute w-[228px] h-[228px] rounded-full border border-cyan-300/45 shadow-[0_0_54px_rgba(6,182,212,0.38)]"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute w-[248px] h-[248px] rounded-full bg-[radial-gradient(circle,rgba(6,182,212,0.22)_0%,rgba(2,132,199,0.08)_55%,transparent_74%)] blur-md"
                  />
                </>
              ) : isReadyPhase ? (
                <>
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute w-[228px] h-[228px] rounded-full border border-rose-400/65 shadow-[0_0_54px_rgba(244,63,94,0.45)] animate-pulse"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute w-[248px] h-[248px] rounded-full bg-[radial-gradient(circle,rgba(244,63,94,0.24)_0%,rgba(249,115,22,0.1)_55%,transparent_74%)] blur-md animate-pulse"
                  />
                </>
              ) : nightlyPhase === 'reconciliation' ? (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute w-[228px] h-[228px] rounded-full border border-amber-300/30 shadow-[0_0_48px_rgba(217,155,78,0.24)]"
                />
              ) : (
                <>
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute w-[228px] h-[228px] rounded-full border border-amber-300/45 shadow-[0_0_54px_rgba(245,158,11,0.38)] amber-halo-breathe"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute w-[248px] h-[248px] rounded-full bg-[radial-gradient(circle,rgba(245,158,11,0.22)_0%,rgba(217,119,6,0.08)_55%,transparent_74%)] blur-md amber-halo-breathe"
                  />
                </>
              )}

              {/* Hold-to-Reconcile Progress Ring During Open Stage */}
              {nightlyPhase === 'open' && isHoldingOpenOrb && openHoldProgress > 0 && (
                <svg
                  viewBox="0 0 220 220"
                  aria-hidden="true"
                  className="pointer-events-none absolute w-[224px] h-[224px] -rotate-90 z-20"
                >
                  <circle
                    cx="110"
                    cy="110"
                    r="104"
                    fill="none"
                    stroke="rgba(251,191,36,0.95)"
                    strokeWidth="4"
                    strokeLinecap="round"
                    strokeDasharray={2 * Math.PI * 104}
                    strokeDashoffset={(2 * Math.PI * 104) * (1 - openHoldProgress)}
                  />
                </svg>
              )}

              {volumePulseKey > 0 && nightlyPhase === 'open' && (
                <span
                  key={`gm-pulse-${volumePulseKey}`}
                  aria-hidden="true"
                  className="pointer-events-none absolute w-52 h-52 rounded-full border-2 border-amber-200/85 shadow-[0_0_42px_rgba(251,191,36,0.55)] gm-volume-shockwave"
                />
              )}

              {/* Stage-Aware Central Hero Orb */}
              <button
                type="button"
                onPointerDown={handleOrbPointerDown}
                onPointerMove={handleOrbPointerMove}
                onPointerUp={handleOrbPointerEnd}
                onPointerCancel={handleOrbPointerEnd}
                onClick={handleOrbClick}
                onDragStart={(e) => e.preventDefault()}
                style={{ touchAction: 'none', userSelect: 'none' }}
                aria-label={`Nightly stage: ${nightlyPhase}`}
                className={`relative z-10 w-52 h-52 rounded-full overflow-hidden flex flex-col items-center justify-center px-5 hover:brightness-105 active:scale-95 transition-all duration-200 select-none ${
                  nightlyPhase === 'pre_open'
                    ? 'bg-gradient-to-b from-[#4C1D95] via-[#2E1065] to-[#160836] border border-purple-300/45 shadow-[inset_0_2px_18px_rgba(255,255,255,0.28),0_0_48px_rgba(124,58,237,0.45)] cursor-pointer'
                    : nightlyPhase === 'staff_assignments'
                      ? 'bg-gradient-to-b from-[#06B6D4] via-[#0284C7] to-[#0F3F66] border border-cyan-200/55 shadow-[inset_0_2px_18px_rgba(255,255,255,0.35),0_0_48px_rgba(6,182,212,0.42)] cursor-pointer'
                      : nightlyPhase === 'reconciliation'
                        ? 'bg-[#07050F] border border-amber-300/30 shadow-[0_0_44px_rgba(217,155,78,0.28)] cursor-pointer'
                        : isReadyPhase
                          ? 'bg-gradient-to-b from-orange-500 via-amber-600 to-rose-700 border border-rose-300/60 shadow-[inset_0_2px_18px_rgba(255,255,255,0.4),0_0_52px_rgba(244,63,94,0.42)] cursor-pointer'
                          : 'bg-gradient-to-b from-amber-400 via-amber-500 to-amber-700 border border-amber-200/50 shadow-[inset_0_2px_18px_rgba(255,255,255,0.45),0_0_48px_rgba(245,158,11,0.45)] cursor-grab active:cursor-grabbing'
                }`}
              >
                {/* Luminous Top Specular Dome Highlight (non-moon stages) */}
                {nightlyPhase !== 'reconciliation' && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_8%,rgba(255,255,255,0.34)_0%,rgba(254,243,199,0.08)_38%,transparent_64%)]"
                  />
                )}

                {nightlyPhase === 'pre_open' ? (
                  <div className="relative z-10 gm-kpi-fade flex flex-col items-center justify-center gap-1">
                    <span className="text-[9.5px] font-extrabold uppercase tracking-[0.2em] text-purple-200/90">
                      PRE-OPEN
                    </span>
                    <span className="font-display font-extrabold text-[24px] leading-tight text-white tabular-nums drop-shadow-sm mt-0.5">
                      {previousDayStats && !isRestrictedGm
                        ? formatPhpCurrency(previousDayStats.volumePhp)
                        : 'Ready to Begin?'}
                    </span>
                    <span className="mt-1 text-[9.5px] font-extrabold uppercase tracking-[0.15em] text-purple-200/80">
                      {previousDayStats && !isRestrictedGm
                        ? `PREV NIGHT • ${previousDayStats.activeBooths} BOOTHS`
                        : 'PREV NIGHT • ₱0'}
                    </span>
                    <span className="mt-2 text-[9px] font-extrabold uppercase tracking-[0.18em] text-amber-300">
                      TAP TO START
                    </span>
                  </div>
                ) : nightlyPhase === 'staff_assignments' ? (
                  <div className="relative z-20 pointer-events-none gm-kpi-fade flex flex-col items-center justify-center gap-1">
                    <span className="font-display font-extrabold text-[22px] leading-tight text-white drop-shadow-sm">
                      Staff Assignment
                    </span>
                    <span className="mt-2 text-[9px] font-extrabold uppercase tracking-[0.18em] text-white">
                      TAP TO OPEN FLOOR MAP
                    </span>
                  </div>
                ) : nightlyPhase === 'reconciliation' ? (
                  <>
                    {/* Astronomical Waning Crescent Moon SVG (Borrowed from Staff Clock-Out Orb) */}
                    <svg
                      viewBox="0 0 192 192"
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 w-full h-full z-[6]"
                    >
                      <defs>
                        <clipPath id="gm-lunar-sphere">
                          <circle cx="96" cy="96" r="95" />
                        </clipPath>
                        <linearGradient id="gm-lunar-lit" x1="0%" y1="12%" x2="45%" y2="88%">
                          <stop offset="0%" stopColor="#E6AF65" />
                          <stop offset="45%" stopColor="#D99B4E" />
                          <stop offset="100%" stopColor="#8C5319" />
                        </linearGradient>
                        <linearGradient id="gm-lunar-rim-stroke" x1="0%" y1="50%" x2="100%" y2="50%">
                          <stop offset="0%" stopColor="#F3C67A" stopOpacity="0.82" />
                          <stop offset="28%" stopColor="#D99B4E" stopOpacity="0.4" />
                          <stop offset="68%" stopColor="#8B5CF6" stopOpacity="0.16" />
                          <stop offset="100%" stopColor="#07050F" stopOpacity="0.5" />
                        </linearGradient>
                        <radialGradient id="gm-terminator-shadow" cx="56%" cy="50%" r="54%">
                          <stop offset="0%" stopColor="#07050F" stopOpacity="0.99" />
                          <stop offset="72%" stopColor="#07050F" stopOpacity="0.96" />
                          <stop offset="88%" stopColor="#1B100A" stopOpacity="0.68" />
                          <stop offset="100%" stopColor="#07050F" stopOpacity="0" />
                        </radialGradient>
                        <filter id="gm-terminator-feather" x="-20%" y="-20%" width="140%" height="140%">
                          <feGaussianBlur stdDeviation="7.5" />
                        </filter>
                      </defs>

                      <g clipPath="url(#gm-lunar-sphere)">
                        <rect x="0" y="0" width="192" height="192" fill="#07050F" />
                        <circle cx="96" cy="96" r="95" fill="url(#gm-lunar-lit)" />
                        <g opacity="0.28" fill="#5C340D">
                          <ellipse cx="24" cy="54" rx="14" ry="9" transform="rotate(-22 24 54)" />
                          <circle cx="14" cy="88" r="10" />
                          <ellipse cx="26" cy="118" rx="12" ry="8" transform="rotate(18 26 118)" />
                          <circle cx="38" cy="34" r="6" />
                          <circle cx="18" cy="138" r="7" />
                        </g>
                        <ellipse
                          cx="125"
                          cy="96"
                          rx="92"
                          ry="110"
                          fill="#07050F"
                          filter="url(#gm-terminator-feather)"
                        />
                        <rect x="38" y="0" width="154" height="192" fill="url(#gm-terminator-shadow)" />
                      </g>
                      <circle
                        cx="96"
                        cy="96"
                        r="95"
                        fill="none"
                        stroke="url(#gm-lunar-rim-stroke)"
                        strokeWidth="2"
                      />
                    </svg>

                    <div className="relative z-20 flex flex-col items-center justify-center gap-1 pl-3 gm-kpi-fade">
                      <span className="text-[9.5px] font-extrabold uppercase tracking-[0.2em] text-amber-200/85">
                        RECONCILE
                      </span>
                      <span className="font-display font-extrabold text-[24px] leading-tight text-white tabular-nums drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
                        {isRestrictedGm
                          ? 'Closing Ops'
                          : formatPhpCurrency(nightTotalVolumePhp)}
                      </span>
                      <span className="text-[9.5px] font-extrabold uppercase tracking-[0.16em] text-amber-200/80">
                        {shiftStatus === 'RECONCILED' ? 'BAR CSV READY' : 'CLOSING LEDGER'}
                      </span>
                    </div>
                  </>
                ) : isReadyPhase ? (
                  <div className="relative z-20 pointer-events-none flex flex-col items-center justify-center gap-1">
                    {ignitionCountdownLabel ? (
                      <div
                        key={ignitionCountdownLabel}
                        className="relative z-20 pointer-events-none nix-countdown-pop flex flex-col items-center justify-center gap-1"
                      >
                        <span className="font-display font-extrabold text-4xl leading-none text-white tabular-nums drop-shadow-sm">
                          {ignitionCountdownLabel}
                        </span>
                        <span className="text-[9.5px] font-extrabold uppercase tracking-[0.18em] text-white/95 mt-1">
                          Starting Night
                        </span>
                      </div>
                    ) : (
                      <div className="gm-kpi-fade flex flex-col items-center justify-center gap-1">
                        <span className="font-display font-extrabold text-[28px] leading-tight text-white drop-shadow-sm">
                          Ready?
                        </span>
                        <span className="mt-2 text-[9.5px] font-extrabold uppercase tracking-[0.18em] text-white/95">
                          Push to Start
                        </span>
                      </div>
                    )}
                  </div>
                ) : isHoldingOpenOrb ? (
                  <div className="relative z-10 gm-kpi-fade flex flex-col items-center justify-center gap-1">
                    <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-white">
                      CLOSING NIGHT
                    </span>
                    <span className="font-display font-extrabold text-[28px] leading-none text-white tabular-nums">
                      {Math.round(openHoldProgress * 100)}%
                    </span>
                    <span className="text-[9.5px] font-extrabold uppercase tracking-[0.16em] text-white/90">
                      HOLD FOR RECONCILE
                    </span>
                  </div>
                ) : topPendingComp ? (
                  <div
                    key={`pending-comp-${topPendingComp.id}`}
                    className="relative z-10 gm-kpi-fade flex flex-col items-center justify-center gap-1"
                  >
                    <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.2em] text-white drop-shadow-sm">
                      <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                      COMP • {topPendingComp.tableCode}
                    </span>
                    <span className="font-display font-extrabold text-[28px] leading-none tracking-tight text-white tabular-nums drop-shadow-sm mt-0.5">
                      {formatPhpCurrency(topPendingComp.discountAmountPhp)}
                    </span>
                    <span className="max-w-[152px] text-[9.5px] font-extrabold uppercase tracking-[0.14em] text-white/90 truncate drop-shadow-sm mt-0.5">
                      {topPendingComp.requestedBy} • TAP TO REVIEW
                    </span>
                    {pendingCompCount > 1 && (
                      <span className="mt-1 px-2 py-0.5 rounded-full bg-black/20 text-[9px] font-extrabold text-white tabular-nums">
                        +{pendingCompCount - 1} more pending
                      </span>
                    )}
                  </div>
                ) : (
                  <>
                    <div
                      key={activeKpiSlide.id}
                      style={{
                        transform:
                          orbDragOffsetX !== 0
                            ? `translate3d(${orbDragOffsetX.toFixed(1)}px, 0, 0)`
                            : undefined,
                      }}
                      className={`relative z-10 flex flex-col items-center justify-center gap-1 ${
                        orbDragOffsetX !== 0 ? 'transition-none' : 'gm-kpi-fade'
                      }`}
                    >
                      <span className="text-[9.5px] font-extrabold uppercase tracking-[0.2em] text-white/90 drop-shadow-sm">
                        {activeKpiSlide.eyebrow}
                      </span>

                      <span className="font-display font-extrabold text-[30px] leading-none tracking-tight text-white tabular-nums drop-shadow-sm mt-0.5">
                        {activeKpiSlide.value}
                      </span>

                      <span className="mt-1 text-[10px] font-extrabold uppercase tracking-[0.15em] text-white/90 tabular-nums drop-shadow-sm">
                        {activeKpiSlide.sublabel}
                      </span>
                    </div>

                    {/* KPI Indicator Dots + Hold Hint */}
                    <div
                      aria-hidden="true"
                      className="absolute bottom-4 inset-x-0 z-10 flex flex-col items-center justify-center gap-1"
                    >
                      <div className="flex items-center justify-center gap-1.5">
                        {ownerKpiSlides.map((slide, idx) => (
                          <span
                            key={slide.id}
                            className={`h-1.5 rounded-full transition-all duration-200 ${
                              idx === kpiIndex
                                ? 'w-3.5 bg-white shadow-[0_0_8px_rgba(255,255,255,0.85)]'
                                : 'w-1.5 bg-white/40'
                            }`}
                          />
                        ))}
                      </div>
                      <span className="text-[7.5px] font-extrabold uppercase tracking-[0.16em] text-white/70">
                        Hold to Reconcile
                      </span>
                    </div>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* MODE B: INTERACTIVE DARK-OBSIDIAN MEZZANINE VIP ARCHITECTURAL FLOOR MAP */}
          <div
            className={`absolute inset-0 flex flex-col items-center justify-center transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              stageMode === 'map'
                ? 'opacity-100 scale-100 pointer-events-auto'
                : 'opacity-0 scale-95 pointer-events-none'
            }`}
          >
            {/* Clean Floor Map Header */}
            <div className="w-full flex items-center justify-between gap-2 mb-1 px-1 shrink-0">
              <div className="min-w-0 leading-tight">
                <span className="text-[9px] font-extrabold uppercase tracking-[0.2em] text-amber-300/90 block">
                  Mezzanine VIP Floor Map
                </span>
                <span className="text-[10px] text-purple-200/75 truncate block">
                  {dragAssignState
                    ? `Drop ${dragAssignState.server.name} onto a booth or center INTERPOL`
                    : highlightedServerKey
                      ? `Showing ${resolveFloorServer(highlightedServerKey).name}'s booths`
                      : 'Drag a server onto a booth or tap any booth to reassign'}
                </span>
              </div>

              {highlightedServerKey && (
                <button
                  type="button"
                  onClick={() => setHighlightedServerKey(null)}
                  className="shrink-0 px-2.5 py-0.5 rounded-full bg-white/[0.06] border border-purple-400/25 text-[10px] font-bold text-purple-200 hover:text-white"
                >
                  All
                </button>
              )}
            </div>

            {/* Architectural Interpol Mezzanine VIP SVG (#090612) */}
            <div className="flex-1 min-h-0 w-full flex items-center justify-center">
              <svg
                viewBox="0 0 360 450"
                preserveAspectRatio="xMidYMid meet"
                role="img"
                aria-label="Interpol Cebu Mezzanine VIP GM floor map"
                className="w-full h-full max-w-full max-h-full select-none"
              >
                <defs>
                  <radialGradient id="gmMezzDjGlow" cx="39%" cy="8%" r="48%">
                    <stop offset="0%" stopColor="#A855F7" stopOpacity="0.4" />
                    <stop offset="48%" stopColor="#6D28D9" stopOpacity="0.12" />
                    <stop offset="100%" stopColor="#090612" stopOpacity="0" />
                  </radialGradient>
                </defs>

                <rect
                  x="6"
                  y="6"
                  width="348"
                  height="438"
                  rx="18"
                  fill="#090612"
                  stroke="rgba(245,158,11,0.28)"
                  strokeWidth="1.4"
                />
                <rect x="6" y="6" width="348" height="230" rx="18" fill="url(#gmMezzDjGlow)" />
                <rect
                  x="14"
                  y="14"
                  width="332"
                  height="422"
                  rx="12"
                  fill="#0D0919"
                  stroke="rgba(255,255,255,0.06)"
                  strokeWidth="1"
                />

                {/* DJ Booth (Top-Center Neon Violet) */}
                <path
                  d="M 104 20 L 178 20 L 178 56 L 164 68 L 118 68 L 104 56 Z"
                  fill="#150C2B"
                  stroke="#C084FC"
                  strokeWidth="1.6"
                />
                <text
                  x="141"
                  y="51"
                  textAnchor="middle"
                  fill="#F3E8FF"
                  fontSize="11"
                  fontWeight="800"
                  letterSpacing="2"
                >
                  DJ
                </text>

                {/* Landmarks: FEMALE CR, MEZZANINE, INTERPOL, BAR, MALE CR, STAIRS, WALK WAY */}
                <rect
                  x="272"
                  y="20"
                  width="70"
                  height="44"
                  rx="6"
                  fill="#120C22"
                  stroke="rgba(148,163,184,0.22)"
                />
                <text
                  x="307"
                  y="45"
                  textAnchor="middle"
                  fill="rgba(203,213,225,0.65)"
                  fontSize="7.5"
                  fontWeight="700"
                >
                  FEMALE CR
                </text>

                {/* Center INTERPOL Open Area Drop Zone (Assign All Booths) */}
                <g data-drop-all="true">
                  <rect
                    x="24"
                    y="168"
                    width="204"
                    height="122"
                    rx="14"
                    fill={
                      dragHoverTarget?.kind === 'all'
                        ? 'rgba(251, 191, 36, 0.22)'
                        : dragAssignState
                          ? 'rgba(168, 85, 247, 0.10)'
                          : 'transparent'
                    }
                    stroke={
                      dragHoverTarget?.kind === 'all'
                        ? '#FBBF24'
                        : dragAssignState
                          ? 'rgba(245, 158, 11, 0.55)'
                          : 'transparent'
                    }
                    strokeWidth={dragHoverTarget?.kind === 'all' ? '2.4' : '1.5'}
                    strokeDasharray="6 4"
                  />
                  {dragAssignState && (
                    <text
                      x="126"
                      y="274"
                      textAnchor="middle"
                      fill={dragHoverTarget?.kind === 'all' ? '#FDE68A' : 'rgba(247,220,158,0.85)'}
                      fontSize="9.5"
                      fontWeight="800"
                      letterSpacing="1.2"
                      style={{ pointerEvents: 'none' }}
                    >
                      DROP TO ASSIGN ALL
                    </text>
                  )}
                  {brandMode === 'nix' ? (
                    <NixMapWatermarkSvg opacity={dragAssignState ? 0.65 : 0.45} />
                  ) : (
                    <image
                      href="/interpol-logo.png"
                      x="52"
                      y="198"
                      width="148"
                      height="60"
                      preserveAspectRatio="xMidYMid meet"
                      opacity={dragAssignState ? '0.6' : '0.35'}
                      aria-label="Interpol"
                      style={{ pointerEvents: 'none', userSelect: 'none' }}
                    />
                  )}
                </g>

                <line x1="236" y1="84" x2="236" y2="396" stroke="rgba(251,191,36,0.5)" strokeWidth="1.5" />
                <line x1="265" y1="84" x2="265" y2="366" stroke="rgba(217,70,239,0.58)" strokeWidth="1.8" />
                <text
                  x="251"
                  y="232"
                  textAnchor="middle"
                  fill="rgba(233,213,255,0.52)"
                  fontSize="8.8"
                  fontWeight="800"
                  letterSpacing="2.4"
                  transform="rotate(90 251 232)"
                >
                  MEZZANINE
                </text>

                <rect
                  x="264"
                  y="374"
                  width="31"
                  height="54"
                  rx="5"
                  fill="#150E26"
                  stroke="rgba(251,191,36,0.45)"
                />
                <text x="279.5" y="404" textAnchor="middle" fill="#FDE68A" fontSize="8.2" fontWeight="800">
                  BAR
                </text>

                <rect
                  x="301"
                  y="382"
                  width="41"
                  height="48"
                  rx="6"
                  fill="#120C22"
                  stroke="rgba(148,163,184,0.22)"
                />
                <text x="321.5" y="404" textAnchor="middle" fill="rgba(203,213,225,0.65)" fontSize="7" fontWeight="700">
                  MALE
                </text>
                <text x="321.5" y="414" textAnchor="middle" fill="rgba(203,213,225,0.65)" fontSize="7" fontWeight="700">
                  CR
                </text>

                <rect
                  x="22"
                  y="354"
                  width="48"
                  height="76"
                  rx="6"
                  fill="#120C22"
                  stroke="rgba(251,191,36,0.34)"
                />
                {[366, 376, 386, 396, 406].map((sy) => (
                  <line key={sy} x1="26" y1={sy} x2="66" y2={sy} stroke="rgba(255,255,255,0.12)" strokeWidth="1" />
                ))}
                <text x="46" y="422" textAnchor="middle" fill="rgba(226,232,240,0.72)" fontSize="7.6" fontWeight="800">
                  STAIRS
                </text>

                <line x1="74" y1="396" x2="236" y2="396" stroke="rgba(251,191,36,0.42)" strokeWidth="1.3" />
                <text
                  x="160"
                  y="420"
                  textAnchor="middle"
                  fill="rgba(226,232,240,0.6)"
                  fontSize="8.4"
                  fontWeight="800"
                  letterSpacing="2"
                >
                  WALK WAY
                </text>

                {/* 7 Interactive VIP Booth Nodes */}
                {INTERPOL_MEZZANINE_VIP_BOOTHS.map((spec) => {
                  const booth = gmBoothByCode.get(spec.code);
                  if (!booth) return null;
                  const isHighlighted =
                    highlightedServerKey !== null &&
                    booth.assignedServer.key === highlightedServerKey;
                  const isDimmed =
                    highlightedServerKey !== null &&
                    booth.assignedServer.key !== highlightedServerKey;
                  const isSelectedForAssign = quickMapBoothCode === booth.code;
                  const isDropHovered =
                    dragHoverTarget?.kind === 'booth' && dragHoverTarget.code === spec.code;
                  const isOwners = spec.code === "OWNER'S TABLE";
                  const slaInfo = boothSlaInfo.map.get(spec.code);
                  const spendRatio =
                    booth.minSpendPhp > 0
                      ? Math.min(1, booth.spendPhp / booth.minSpendPhp)
                      : 0;

                  const fill = isDropHovered
                    ? 'rgba(251, 191, 36, 0.36)'
                    : isSelectedForAssign
                      ? 'rgba(229, 184, 105, 0.34)'
                      : isHighlighted
                        ? isOwners
                          ? 'rgba(229, 184, 105, 0.28)'
                          : 'rgba(168, 85, 247, 0.34)'
                        : drawerHudMode === 'close_out'
                          ? booth.isSettled
                            ? 'rgba(16, 185, 129, 0.22)'
                            : booth.isActive || booth.spendPhp > 0
                              ? 'rgba(245, 158, 11, 0.20)'
                              : 'rgba(255, 255, 255, 0.025)'
                          : drawerHudMode === 'spend' && booth.spendPhp > 0
                          ? booth.isSettled || spendRatio >= 1
                            ? 'rgba(16, 185, 129, 0.26)'
                            : `rgba(245, 158, 11, ${(0.12 + spendRatio * 0.24).toFixed(2)})`
                          : drawerHudMode === 'sla' && slaInfo?.status === 'overdue'
                            ? 'rgba(244, 63, 94, 0.24)'
                            : drawerHudMode === 'sla' && slaInfo?.status === 'warning'
                              ? 'rgba(245, 158, 11, 0.20)'
                              : booth.hasPendingPage
                                ? 'rgba(217, 70, 239, 0.28)'
                                : isOwners
                                  ? '#161108'
                                  : booth.isSettled
                                    ? 'rgba(16, 185, 129, 0.22)'
                                    : booth.isActive
                                      ? 'rgba(139, 92, 246, 0.22)'
                                      : 'rgba(255, 255, 255, 0.04)';

                  const stroke = isDropHovered
                    ? '#FBBF24'
                    : isSelectedForAssign || isHighlighted
                      ? '#F7DC9E'
                      : drawerHudMode === 'close_out'
                        ? booth.isSettled
                          ? '#34D399'
                          : booth.isActive || booth.spendPhp > 0
                            ? '#FBBF24'
                            : 'rgba(148, 163, 184, 0.25)'
                        : drawerHudMode === 'sla' && slaInfo?.status === 'overdue'
                        ? '#FB7185'
                        : drawerHudMode === 'sla' && slaInfo?.status === 'warning'
                          ? '#FBBF24'
                          : drawerHudMode === 'spend' && booth.spendPhp > 0
                            ? spendRatio >= 1 || booth.isSettled
                              ? '#34D399'
                              : '#FBBF24'
                            : booth.hasPendingPage
                              ? '#E879F9'
                              : isOwners
                                ? '#E5B869'
                                : booth.isSettled
                                  ? '#34D399'
                                  : booth.isActive
                                    ? '#A855F7'
                                    : 'rgba(168, 85, 247, 0.34)';

                  const dotFill =
                    drawerHudMode === 'sla'
                      ? slaInfo?.status === 'overdue'
                        ? '#F43F5E'
                        : slaInfo?.status === 'warning'
                          ? '#FBBF24'
                          : '#34D399'
                      : booth.hasPendingPage
                        ? '#E879F9'
                        : booth.hasReady
                          ? '#34D399'
                          : booth.hasPouring
                            ? '#FBBF24'
                            : booth.isSettled || booth.isActive
                              ? '#34D399'
                              : '#64748B';

                  const boothSubLabel =
                    drawerHudMode === 'spend'
                      ? formatPhpCurrency(booth.spendPhp)
                      : drawerHudMode === 'sla'
                        ? slaInfo?.label || 'Idle'
                        : drawerHudMode === 'close_out'
                          ? booth.isSettled
                            ? 'Ready'
                            : booth.isActive || booth.spendPhp > 0
                              ? formatPhpCurrency(booth.spendPhp)
                              : 'Idle'
                          : booth.assignedServer.name;

                  const handleBoothTap = () => {
                    if (drawerHudMode === 'spend') {
                      setSpendDetailBoothCode(booth.code);
                      return;
                    }
                    setQuickMapBoothCode((prev) => (prev === booth.code ? null : booth.code));
                  };

                  return (
                    <g
                      key={spec.code}
                      data-drop-booth={spec.code}
                      role="button"
                      tabIndex={0}
                      aria-label={`${spec.name} ${boothSubLabel}. Tap to inspect or reassign.`}
                      onClick={handleBoothTap}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleBoothTap();
                        }
                      }}
                      style={{ opacity: isDimmed ? 0.3 : 1 }}
                      className="cursor-pointer transition-opacity duration-200"
                    >
                      <rect
                        data-drop-booth={spec.code}
                        x={spec.svgX}
                        y={spec.svgY}
                        width={spec.svgW}
                        height={spec.svgH}
                        rx="9"
                        fill={fill}
                        stroke={stroke}
                        style={{ transition: 'fill 240ms ease, stroke 240ms ease' }}
                        strokeWidth={
                          isDropHovered
                            ? '3.2'
                            : isSelectedForAssign || isHighlighted
                              ? '2.2'
                              : isOwners
                                ? '1.8'
                                : '1.4'
                        }
                      />
                      {isOwners && (
                        <path
                          d={`M ${spec.svgX + 6.5} ${spec.svgY + 11.2} L ${spec.svgX + 5.5} ${spec.svgY + 7.0} L ${spec.svgX + 7.8} ${spec.svgY + 8.9} L ${spec.svgX + 9.3} ${spec.svgY + 6.5} L ${spec.svgX + 10.8} ${spec.svgY + 8.9} L ${spec.svgX + 13.1} ${spec.svgY + 7.0} L ${spec.svgX + 12.1} ${spec.svgY + 11.2} Z`}
                          fill="#E5B869"
                        />
                      )}
                      <circle
                        cx={spec.svgX + spec.svgW - 9}
                        cy={spec.svgY + 9}
                        r="3.2"
                        fill={dotFill}
                        style={{ transition: 'fill 220ms ease' }}
                      />
                      <text
                        x={spec.svgX + spec.svgW / 2}
                        y={spec.svgY + (isOwners ? 25 : 22)}
                        textAnchor="middle"
                        fill={isOwners ? '#F7DC9E' : '#FFFFFF'}
                        fontSize={isOwners ? '8.4' : '10.2'}
                        fontWeight="800"
                      >
                        {spec.shortLabel}
                      </text>
                      <text
                        x={spec.svgX + spec.svgW / 2}
                        y={spec.svgY + (isOwners ? 41 : 37)}
                        textAnchor="middle"
                        fill={
                          drawerHudMode === 'spend'
                            ? booth.spendPhp > 0
                              ? '#FDE68A'
                              : 'rgba(226,232,240,0.55)'
                            : drawerHudMode === 'sla'
                              ? slaInfo?.status === 'overdue'
                                ? '#FDA4AF'
                                : slaInfo?.status === 'warning'
                                  ? '#FDE68A'
                                  : '#A7F3D0'
                              : isOwners
                                ? '#F5D28E'
                                : '#FDE68A'
                        }
                        fontSize="8.2"
                        fontWeight="700"
                        style={{ transition: 'fill 200ms ease, opacity 200ms ease' }}
                      >
                        {boothSubLabel}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Quick Two-Tap Assign Server Pill Bar (Anchored Overlay so Stage Height Stays Locked) */}
            <div
              className={`absolute inset-x-0 bottom-0 z-20 transition-all duration-200 ease-out ${
                quickMapBoothCode
                  ? 'opacity-100 translate-y-0 pointer-events-auto'
                  : 'opacity-0 translate-y-2 pointer-events-none'
              }`}
            >
              {quickMapBoothCode && (
                <div className="relative rounded-2xl liquid-glass px-3 py-2.5 space-y-2">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="font-extrabold uppercase tracking-wider text-amber-200">
                      Assign {quickMapBoothCode} Server
                    </span>
                    <button
                      type="button"
                      onClick={() => setQuickMapBoothCode(null)}
                      className="text-purple-300/75 hover:text-white font-semibold"
                    >
                      Close
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {activeServerProfiles.length === 0 ? (
                      <span className="text-[11px] text-purple-300/70 py-1">
                        No staff members in venue roster yet
                      </span>
                    ) : (
                      activeServerProfiles.map((server) => {
                        const current = resolveBoothServer(quickMapBoothCode).key === server.key;
                        return (
                          <button
                            key={server.key}
                            type="button"
                            onClick={() => void handleQuickAssignFromMap(quickMapBoothCode, server.key)}
                            className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border text-[11px] font-bold transition-all active:scale-95 ${
                              current
                                ? 'bg-amber-400/20 border-amber-300/70 text-amber-100'
                                : 'bg-white/[0.05] hover:bg-purple-500/25 border-purple-400/25 text-purple-100'
                            }`}
                          >
                            <ServerAvatar
                              server={server}
                              size="xs"
                              failedAvatars={failedAvatars}
                              onAvatarError={handleAvatarError}
                            />
                            <span>{server.name}</span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* LIVE OWNER ALERTS: COMP REQUESTS & ESCALATIONS BEYOND GM */}
        {!isRestrictedGm && (pendingCompCount > 0 || pendingEscalations.length > 0) && (
          <div
            onClick={() => {
              if (pendingCompRequests.length > 0) {
                setCompReviewIndex(0);
                setCompReviewModalOpen(true);
              }
            }}
            className={`mb-3 w-full max-w-[360px] rounded-xl bg-amber-500/15 border border-amber-400/55 px-3 py-2 flex items-center justify-between gap-2 text-left shadow-[0_0_24px_rgba(245,158,11,0.25)] ${
              pendingCompRequests.length > 0 ? 'cursor-pointer hover:bg-amber-500/20 transition-colors' : ''
            }`}
          >
            <div className="min-w-0">
              <span className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-amber-200 block">
                Owner Alert • Action Required
              </span>
              <span className="text-[11px] text-amber-100/90 block truncate">
                {pendingCompCount > 0
                  ? `${pendingCompCount} Comp Request${pendingCompCount === 1 ? '' : 's'}`
                  : ''}
                {pendingCompCount > 0 && pendingEscalations.length > 0 ? ' • ' : ''}
                {pendingEscalations.length > 0
                  ? `${pendingEscalations.length} Escalation (${pendingEscalations[0]?.table_code})`
                  : ''}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {pendingCompCount > 0 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setCompReviewIndex(0);
                    setCompReviewModalOpen(true);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-[#140D04] text-[10px] font-extrabold uppercase tracking-wider cursor-pointer transition-colors"
                >
                  Review
                </button>
              )}
              {pendingEscalations.length > 0 && onAcknowledgeEscalation && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void onAcknowledgeEscalation(pendingEscalations[0]);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[10px] font-extrabold uppercase tracking-wider cursor-pointer"
                >
                  Resolve
                </button>
              )}
            </div>
          </div>
        )}

        {/* Ready-to-Export Master EOD CSV Signal When Bar Completes Reconciliation */}
        {shiftStatus === 'RECONCILED' && onFinalizeMasterEodCsv && (
          <div className="mt-3 w-full max-w-[360px] rounded-2xl bg-gradient-to-r from-emerald-950/90 via-[#152019]/90 to-[#1F170A]/90 border border-emerald-400/55 shadow-[0_0_32px_rgba(52,211,153,0.24)] px-3.5 py-2.5 flex items-center justify-between gap-2.5">
            <div className="text-left min-w-0">
              <span className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.16em] text-emerald-200">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                Bar Reconciled • Ready to Finalize Master EOD CSV
              </span>
              <span className="block text-[10px] text-emerald-100/75 truncate mt-0.5">
                Approved by {barReconciledBy || 'Bar Lead'} • Auto-emails Owner &amp; GM
              </span>
            </div>
            <button
              type="button"
              onClick={onFinalizeMasterEodCsv}
              className="shrink-0 px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#C8963E] via-[#E5B869] to-[#B8842E] text-[#140D04] font-display font-extrabold text-[10px] uppercase tracking-wider shadow-[0_0_16px_rgba(229,184,105,0.35)] hover:brightness-110 active:scale-95 transition-all cursor-pointer"
            >
              Export CSV
            </button>
          </div>
        )}

        {/* PERSISTENT RETURN PILL WHEN VIEWING FLOOR MAP DURING STAFF ASSIGNMENT */}
        {nightlyPhase === 'staff_assignments' && stageMode === 'map' && (
          <button
            type="button"
            onClick={() => {
              setQuickMapBoothCode(null);
              setHighlightedServerKey(null);
              setStageMode('volume');
            }}
            className="mt-1.5 mb-0.5 shrink-0 inline-flex items-center justify-center gap-1.5 min-w-[118px] px-4 py-1.5 rounded-full bg-white/[0.06] hover:bg-amber-500/15 active:scale-95 border border-amber-300/30 text-[11px] font-bold tracking-wide text-amber-100/90 shadow-[0_6px_22px_rgba(0,0,0,0.45)] transition-all"
          >
            <svg
              className="w-3.5 h-3.5 text-amber-300/90"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
            </svg>
            <span>Return</span>
          </button>
        )}
      </div>

      {/* =================================================================== */}
      {/* LAYER 2: GRAB-STYLE BOTTOM DRAWER (PEEK STAFF STRIP <-> EXPANDED)   */}
      {/* =================================================================== */}
      <div
        style={{ transform: drawerTransform }}
        className={`absolute inset-x-0 top-1 bottom-0 z-20 flex flex-col rounded-t-[28px] liquid-glass overflow-hidden ${
          isDragging
            ? 'transition-none'
            : 'transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]'
        }`}
      >
        {/* ALWAYS-VISIBLE GRAB HANDLE + HORIZONTAL ON-SHIFT STAFF STRIP */}
        <div
          role="region"
          aria-label="GM roster and floor assignments drawer handle"
          onPointerDown={handleDrawerPointerDown}
          onPointerMove={handleDrawerPointerMove}
          onPointerUp={handleDrawerPointerEnd}
          onPointerCancel={handleDrawerPointerEnd}
          onClick={handleDrawerHandleClick}
          style={{ touchAction: 'none', userSelect: 'none' }}
          className="shrink-0 pt-2 pb-[max(env(safe-area-inset-bottom),8px)] cursor-grab active:cursor-grabbing select-none"
        >
          {/* Centered Gold-Tinted Pill Grab Handle */}
          <div className="flex justify-center pb-1.5">
            <span className="w-10 h-1 rounded-full bg-amber-300/40" aria-hidden="true" />
          </div>

          {drawerSnap === 'expanded' && shiftStatus === 'RECONCILED' && onFinalizeMasterEodCsv && (
            <div
              data-no-drawer-drag="true"
              className="mx-4 mb-3 rounded-2xl bg-gradient-to-r from-emerald-950/95 via-[#131F18] to-[#1D150A] border border-emerald-400/55 p-3 flex items-center justify-between gap-3 shadow-[0_0_24px_rgba(52,211,153,0.18)]"
            >
              <div className="min-w-0">
                <span className="block text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-emerald-200">
                  Bar Reconciled • Ready to Finalize Master EOD CSV
                </span>
                <span className="block text-[10.5px] text-purple-200/75 mt-0.5">
                  Bar ledger locked by {barReconciledBy || 'Bar Lead'}. Tap to generate &amp; email Owner + GM.
                </span>
              </div>
              <button
                type="button"
                data-no-drawer-drag="true"
                onClick={(e) => {
                  e.stopPropagation();
                  onFinalizeMasterEodCsv();
                }}
                className="shrink-0 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#C8963E] via-[#E5B869] to-[#B8842E] text-[#140D04] font-display font-extrabold text-[10.5px] uppercase tracking-wider shadow-[0_0_18px_rgba(229,184,105,0.35)] hover:brightness-110 active:scale-95 transition-all cursor-pointer"
              >
                Finalize CSV
              </button>
            </div>
          )}

          {nightlyPhase === 'reconciliation' ? (
            <div
              data-no-drawer-drag="true"
              onPointerDown={(e) => e.stopPropagation()}
              className="mx-4 my-2"
            >
              <button
                type="button"
                data-no-drawer-drag="true"
                disabled={shiftStatus !== 'RECONCILED'}
                onClick={(e) => {
                  e.stopPropagation();
                  if (shiftStatus === 'RECONCILED') {
                    onFinalizeMasterEodCsv?.();
                  }
                }}
                className={`w-full py-3.5 px-4 rounded-2xl border flex flex-col items-center justify-center gap-1 transition-all ${
                  shiftStatus === 'RECONCILED'
                    ? 'bg-emerald-950/20 hover:bg-emerald-950/30 border-emerald-500/40 shadow-[0_0_24px_rgba(16,185,129,0.18)] cursor-pointer active:scale-[0.98]'
                    : 'bg-[#1A1429] border-amber-500/30 shadow-[0_0_24px_rgba(245,158,11,0.12)] cursor-not-allowed'
                }`}
              >
                <span className="inline-flex items-center justify-center gap-2 font-display font-extrabold text-sm tracking-wide text-white">
                  <svg
                    className={`w-4 h-4 shrink-0 ${
                      shiftStatus === 'RECONCILED' ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
                    <path d="M14 2v4a2 2 0 0 0 2 2h4" />
                    <path d="M8 13h2" />
                    <path d="M14 13h2" />
                    <path d="M8 17h2" />
                    <path d="M14 17h2" />
                  </svg>
                  <span>Nightly Sales Report</span>
                </span>

                {shiftStatus === 'RECONCILED' ? (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.16em] text-emerald-400">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.9)]" />
                    <span>Ready</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.16em] text-amber-400">
                    <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                    <span>Pending</span>
                  </span>
                )}
              </button>
            </div>
          ) : nightlyPhase === 'pre_open' && stageMode !== 'map' ? (
            <>
              <div className="px-4 flex items-center justify-between gap-2 mb-2">
                <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-purple-200/80">
                  Tonight&apos;s Reservations
                </span>
                <div className="flex items-center gap-1.5 min-w-0">
                  {onSelectEventNight ? (
                    <select
                      aria-label="Filter reservations by event night"
                      data-no-drawer-drag="true"
                      value={selectedEventNight}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => onSelectEventNight(e.target.value)}
                      className="max-w-[130px] truncate rounded-lg bg-[#160d2d] border border-purple-400/30 px-2 py-0.5 text-[10px] font-bold text-amber-200 focus:outline-none focus:border-amber-300/65"
                    >
                      <option value="all">All Nights</option>
                      {availableEventNights.map((night) => (
                        <option key={night.slug} value={night.slug}>
                          {night.label}
                        </option>
                      ))}
                    </select>
                  ) : null}
                  <span className="shrink-0 px-2 py-0.5 rounded-full bg-purple-500/20 border border-purple-400/30 text-[10px] font-extrabold text-purple-100 tabular-nums">
                    {tonightReservations.length} Booked
                  </span>
                </div>
              </div>

              {/* Horizontal Scrollable Pre-Open Reservations Strip */}
              <div
                data-no-drawer-drag="true"
                onPointerDown={(e) => e.stopPropagation()}
                style={{ touchAction: 'pan-x' }}
                className="flex items-center gap-2 overflow-x-auto no-scrollbar px-4 py-0.5 select-none"
              >
                {tonightReservations.length === 0 ? (
                  <div className="w-full px-3.5 py-2.5 rounded-2xl border border-purple-400/15 bg-white/[0.03] text-center">
                    <span className="text-xs font-semibold text-purple-200/70">
                      No VIP reservations yet
                    </span>
                  </div>
                ) : (
                  tonightReservations.map((res) => {
                    const statusLower = res.status.toLowerCase();
                    const isCheckedIn = statusLower === 'checked_in';
                    const isPendingDeposit =
                      statusLower === 'pending' ||
                      statusLower === 'pending_deposit' ||
                      (res.depositPhp <= 0 && !isCheckedIn && statusLower !== 'confirmed');
                    const statusLabel = isCheckedIn
                      ? 'Checked In'
                      : isPendingDeposit
                        ? 'Pending Deposit'
                        : 'Confirmed';
                    const dotColor = isCheckedIn
                      ? 'bg-cyan-400'
                      : isPendingDeposit
                        ? 'bg-amber-400 animate-pulse'
                        : 'bg-emerald-400';

                    return (
                      <div
                        key={res.id}
                        className="shrink-0 min-w-[164px] max-w-[196px] px-3 py-2 rounded-2xl border border-purple-400/20 bg-white/[0.045] text-left space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display font-extrabold text-xs text-white truncate">
                            {res.boothCode}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[9.5px] font-bold text-purple-200/85 shrink-0">
                            <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
                            {statusLabel}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[10.5px]">
                          <span className="text-purple-100/85 font-semibold truncate">
                            {res.guestName}
                          </span>
                          <span className="text-amber-300 font-extrabold tabular-nums shrink-0">
                            {formatPhpCurrency(res.minSpendPhp)}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          ) : (
            <div>
              <div className="px-4 flex items-center justify-between gap-2 mb-2">
                {drawerSnap === 'expanded' && activeBrushServer ? (
                  <span className="text-[10px] font-extrabold tracking-wide text-amber-300 truncate">
                    Assigning {activeBrushServer.name} • Tap any booth or section
                  </span>
                ) : (
                  <div
                    data-no-drawer-drag="true"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      headerSwipeRef.current = { startX: e.clientX, startY: e.clientY };
                    }}
                    onPointerUp={(e) => {
                      const start = headerSwipeRef.current;
                      headerSwipeRef.current = null;
                      if (!start) return;
                      const dx = e.clientX - start.startX;
                      const dy = e.clientY - start.startY;
                      if (Math.abs(dx) >= 32 && Math.abs(dx) > Math.abs(dy) * 1.2) {
                        e.stopPropagation();
                        stepHudMode(dx < 0 ? 1 : -1);
                      }
                    }}
                    onTouchStart={(e) => e.stopPropagation()}
                    onTouchMove={(e) => e.stopPropagation()}
                    style={{ touchAction: 'pan-x' }}
                    className="relative flex items-center min-w-0 touch-pan-x select-none rounded-full liquid-glass-pill px-1 py-0.5"
                  >
                    <button
                      type="button"
                      aria-label="Previous drawer mode"
                      onClick={(e) => {
                        e.stopPropagation();
                        stepHudMode(-1);
                      }}
                      className="min-w-[44px] h-[44px] -my-3 -ml-1.5 flex items-center justify-center text-white/80 hover:text-amber-300 active:scale-90 transition-all shrink-0"
                    >
                      <svg
                        className="w-4 h-4"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.4"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                      </svg>
                    </button>

                    <button
                      type="button"
                      aria-label="Cycle drawer mode"
                      onClick={(e) => {
                        e.stopPropagation();
                        stepHudMode(1);
                      }}
                      className="min-h-[44px] -my-2.5 px-1 flex flex-col items-center justify-center min-w-0 active:scale-95 transition-transform"
                    >
                      <span className="relative h-4 w-28 overflow-hidden flex items-center justify-center">
                        {HUD_MODE_ORDER.map((mode) => {
                          const isActive = drawerHudMode === mode;
                          const label =
                            mode === 'spend'
                              ? 'SPEND'
                              : mode === 'sla'
                                ? 'SLA'
                                : mode === 'close_out'
                                  ? 'CLOSE OUT'
                                  : 'ASSIGNMENTS';
                          return (
                            <span
                              key={`lbl-${mode}`}
                              className={`absolute inset-0 flex items-center justify-center text-[12.5px] font-display font-extrabold uppercase tracking-[0.18em] text-white leading-none transition-all duration-200 ease-out ${
                                isActive
                                  ? 'opacity-100 translate-y-0'
                                  : 'opacity-0 translate-y-1 pointer-events-none'
                              }`}
                            >
                              {label}
                            </span>
                          );
                        })}
                      </span>
                      <span
                        aria-hidden="true"
                        className="relative mt-1.5 w-24 h-[3px] rounded-full bg-purple-300/20 overflow-hidden"
                      >
                        <span
                          style={{
                            transform: `translate3d(${activeHudIndex * 100}%, 0, 0)`,
                          }}
                          className="absolute top-0 left-0 h-full w-1/4 rounded-full bg-amber-300 shadow-[0_0_8px_rgba(252,211,77,0.65)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                        />
                      </span>
                    </button>

                    <button
                      type="button"
                      aria-label="Next drawer mode"
                      onClick={(e) => {
                        e.stopPropagation();
                        stepHudMode(1);
                      }}
                      className="min-w-[44px] h-[44px] -my-3 -mr-1.5 flex items-center justify-center text-white/80 hover:text-amber-300 active:scale-90 transition-all shrink-0"
                    >
                      <svg
                        className="w-4 h-4"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.4"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                      </svg>
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-1.5 shrink-0 min-w-0">
                  {onSelectEventNight && (
                    <select
                      aria-label="Filter by event night"
                      data-no-drawer-drag="true"
                      value={selectedEventNight}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => onSelectEventNight(e.target.value)}
                      className="relative max-w-[118px] truncate rounded-full liquid-glass-pill px-3 py-1.5 text-[10.5px] font-bold text-white focus:outline-none"
                    >
                      <option value="all">All Nights</option>
                      {availableEventNights.map((night) => (
                        <option key={night.slug} value={night.slug}>
                          {night.label}
                        </option>
                      ))}
                    </select>
                  )}
                  {drawerSnap === 'expanded' && activeBrushServer && (
                    <button
                      type="button"
                      data-no-drawer-drag="true"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        setAssignBrushServerKey(null);
                      }}
                      className="shrink-0 px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/50 text-[9.5px] font-extrabold text-amber-200"
                    >
                      Done
                    </button>
                  )}
                </div>
              </div>

              {/* GPU-Accelerated 4-Tab Carousel: Spend | SLA | Assignments | Close Out */}
              <div
                data-no-drawer-drag="true"
                onPointerDown={handleHudTrackPointerDown}
                onPointerMove={handleHudTrackPointerMove}
                onPointerUp={handleHudTrackPointerEnd}
                onPointerCancel={handleHudTrackPointerEnd}
                onTouchStart={(e) => e.stopPropagation()}
                onTouchMove={(e) => e.stopPropagation()}
                style={{
                  touchAction: dragAssignState ? 'none' : 'pan-x',
                }}
                className="overflow-hidden touch-pan-x select-none"
              >
                <div
                  style={{
                    transform: `translate3d(calc(-${activeHudIndex * 100}% + ${hudDragOffsetPx}px), 0, 0)`,
                    transition: isHudDragging
                      ? 'none'
                      : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
                    backfaceVisibility: 'hidden',
                  }}
                  className="flex w-full will-change-transform transform-gpu"
                >
                {/* SLIDE 1: SPEND */}
                <div className="min-w-full w-full shrink-0 px-4 py-0.5 flex items-center gap-2 overflow-x-auto no-scrollbar">
                  <div className="shrink-0 px-3 py-2 rounded-2xl border border-amber-400/30 bg-amber-500/10 text-left">
                    <span className="block text-[9px] font-extrabold uppercase tracking-wider text-amber-200/80">
                      Total Floor
                    </span>
                    <span className="block font-display font-extrabold text-xs text-white tabular-nums mt-0.5">
                      {formatPhpCurrency(nightTotalVolumePhp)}
                    </span>
                  </div>
                  {gmBooths.map((booth) => (
                    <button
                      key={`peek-spend-${booth.code}`}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSpendDetailBoothCode(booth.code);
                      }}
                      className="shrink-0 px-3 py-2 rounded-2xl border border-purple-400/20 bg-white/[0.045] hover:bg-white/[0.08] text-left transition-all active:scale-95"
                    >
                      <span className="block font-display font-extrabold text-[11px] text-white leading-none">
                        {booth.code}
                      </span>
                      <span className="block text-[10px] font-bold text-amber-300 tabular-nums mt-1">
                        {formatPhpCurrency(booth.spendPhp)}
                      </span>
                    </button>
                  ))}
                </div>

                {/* SLIDE 2: SLA / SERVICE SPEED */}
                <div className="min-w-full w-full shrink-0 px-4 py-0.5 flex items-center gap-2 overflow-x-auto no-scrollbar">
                  <div className="shrink-0 px-3 py-2 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 text-left">
                    <span className="block text-[9px] font-extrabold uppercase tracking-wider text-emerald-200/80">
                      Avg Speed
                    </span>
                    <span className="block font-display font-extrabold text-xs text-white tabular-nums mt-0.5">
                      {boothSlaInfo.overallAvgSec !== null
                        ? `${Math.max(1, Math.round(boothSlaInfo.overallAvgSec / 60))}m avg`
                        : 'Fast'}
                    </span>
                  </div>
                  {gmBooths.map((booth) => {
                    const sla = boothSlaInfo.map.get(booth.code);
                    const dotColor =
                      sla?.status === 'overdue'
                        ? 'bg-rose-400 animate-pulse'
                        : sla?.status === 'warning'
                          ? 'bg-amber-400'
                          : 'bg-emerald-400';
                    return (
                      <div
                        key={`peek-sla-${booth.code}`}
                        className="shrink-0 px-3 py-2 rounded-2xl border border-purple-400/20 bg-white/[0.045] text-left"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
                          <span className="font-display font-extrabold text-[11px] text-white leading-none">
                            {booth.code}
                          </span>
                        </div>
                        <span className="block text-[10px] font-semibold text-purple-200/85 mt-1">
                          {sla?.label || 'Idle'}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* SLIDE 3: ASSIGNMENTS / ON-SHIFT STAFF ROSTER */}
                <div className="min-w-full w-full shrink-0 px-4 py-0.5 flex items-center gap-2 overflow-x-auto no-scrollbar">
                {serverRosterStats.map(({ server, assignedCodes, ratingSummary }) => {
                  const isPaintActive =
                    drawerSnap === 'expanded' && assignBrushServerKey === server.key;
                  const isPeekHighlighted =
                    drawerSnap === 'peek' && highlightedServerKey === server.key;
                  const isSelected = isPaintActive || isPeekHighlighted;
                  const isBeingDragged = dragAssignState?.server.key === server.key;
                  const visibleCodes = assignedCodes.slice(0, 2);
                  const extraCodes = Math.max(0, assignedCodes.length - visibleCodes.length);

                  return (
                    <button
                      key={server.key}
                      type="button"
                      data-no-drawer-drag="true"
                      aria-pressed={isSelected}
                      onPointerDown={(e) => handleRosterCardPointerDown(e, server)}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (Date.now() < suppressNextRosterClickRef.current) return;
                        handleStaffStripTap(server.key);
                      }}
                      style={{ touchAction: dragAssignState ? 'none' : 'pan-x' }}
                      className={`shrink-0 flex items-center gap-2.5 pl-2 pr-3 py-2 rounded-2xl border text-left transition-all active:scale-95 select-none cursor-grab active:cursor-grabbing ${
                        isBeingDragged
                          ? 'opacity-45 scale-95 border-amber-400/70'
                          : isPaintActive
                            ? 'ring-2 ring-amber-400 bg-amber-500/10 border-amber-300/70 shadow-[0_0_20px_rgba(251,191,36,0.28)]'
                            : isPeekHighlighted
                              ? 'bg-amber-500/18 border-amber-300/70 shadow-[0_0_20px_rgba(251,191,36,0.25)]'
                              : 'bg-white/[0.045] hover:bg-white/[0.08] border-purple-400/20'
                      }`}
                    >
                      <ServerAvatar
                        server={server}
                        size="md"
                        failedAvatars={failedAvatars}
                        onAvatarError={handleAvatarError}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-display font-extrabold text-xs text-white leading-none">
                            {server.name}
                          </span>
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-amber-300 tabular-nums">
                            ★ {ratingSummary.average.toFixed(1)}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center gap-1">
                          {visibleCodes.length > 0 ? (
                            <>
                              {visibleCodes.map((code) => (
                                <span
                                  key={code}
                                  className="px-1.5 py-0.5 rounded-md bg-purple-500/25 border border-purple-400/30 text-[9px] font-extrabold text-purple-100 leading-none"
                                >
                                  {code}
                                </span>
                              ))}
                              {extraCodes > 0 && (
                                <span className="text-[9px] font-bold text-purple-300/80 tabular-nums">
                                  +{extraCodes}
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="text-[9px] font-semibold text-purple-300/60">
                              Floating
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
                </div>

                {/* SLIDE 4: CLOSE OUT */}
                <div className="min-w-full w-full shrink-0 px-4 py-0.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span className="block text-[9.5px] font-extrabold uppercase tracking-wider text-amber-300/85">
                      Night Total • {activeBoothCount} Open
                    </span>
                    <span className="block font-display font-extrabold text-sm text-white tabular-nums">
                      {formatPhpCurrency(nightTotalVolumePhp)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setConfirmCloseOut(true);
                    }}
                    className="shrink-0 px-4 py-2 rounded-xl bg-gradient-to-r from-[#C8963E] via-[#E5B869] to-[#B8842E] text-[#140D04] font-display font-extrabold text-[11px] uppercase tracking-wider shadow-[0_0_20px_rgba(229,184,105,0.3)] active:scale-95 transition-all"
                  >
                    End Night / Close Out
                  </button>
                </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ================================================================= */}
        {/* EXPANDED BODY: HIDDEN IN PEEK MODE SO ZERO TABS EVER CLIP         */}
        {/* ================================================================= */}
        <div
          aria-hidden={!isDrawerBodyVisible}
          className={`relative flex-1 min-h-0 flex flex-col bg-midnight/45 overflow-hidden transition-opacity duration-200 ${
            isDrawerBodyVisible
              ? 'opacity-100 pointer-events-auto'
              : 'opacity-0 pointer-events-none'
          }`}
        >
          {/* --------------------------------------------------------------- */}
          {/* STAGE 4: RECONCILIATION DRAWER (STAFF NUMBERS + BAR CSV + END)  */}
          {/* --------------------------------------------------------------- */}
          {nightlyPhase === 'reconciliation' ? (
            <div className="flex-1 min-h-0 overflow-y-auto thin-scroll px-4 pb-6 space-y-3">
              {/* Top Summary: Total Sales Breakdown */}
              <div className="rounded-2xl bg-gradient-to-br from-[#1b1136] via-plum to-midnight border border-amber-400/35 p-3.5 space-y-2.5 tabular-nums">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[9.5px] font-extrabold uppercase tracking-[0.18em] text-amber-300 block">
                      Total Sales Breakdown
                    </span>
                    <span className="font-display font-extrabold text-2xl text-white block mt-0.5">
                      {isRestrictedGm ? 'Restricted' : formatPhpCurrency(nightTotalVolumePhp)}
                    </span>
                  </div>
                  <div className="text-right text-[10px] text-purple-200/80">
                    <span className="block font-bold">
                      {tickets.filter((t) => !['canceled', 'cancelled', 'void'].includes(String(t.status || '').toLowerCase())).length} Orders
                    </span>
                    <span className="block text-amber-300/90 font-bold">
                      {isRestrictedGm ? `${approvedCompsCount} Comps` : `${formatPhpCurrency(approvedCompsTotalPhp)} Comps`}
                    </span>
                  </div>
                </div>

                {!isRestrictedGm && (
                  <div className="grid grid-cols-3 gap-1.5 pt-2 border-t border-white/10">
                    <div className="rounded-xl bg-black/30 border border-cyan-400/25 px-2.5 py-1.5">
                      <span className="text-[8.5px] font-bold uppercase text-cyan-300 block">
                        InstaPay
                      </span>
                      <span className="font-display font-extrabold text-xs text-white">
                        {formatPhpCurrency(
                          Object.values(settledTabs)
                            .filter((r) => r.method === 'instapay' || r.method === 'gcash')
                            .reduce((s, r) => s + r.amountPaidPhp, 0)
                        )}
                      </span>
                    </div>
                    <div className="rounded-xl bg-black/30 border border-emerald-400/25 px-2.5 py-1.5">
                      <span className="text-[8.5px] font-bold uppercase text-emerald-300 block">
                        Cash
                      </span>
                      <span className="font-display font-extrabold text-xs text-white">
                        {formatPhpCurrency(
                          Object.values(settledTabs)
                            .filter((r) => r.method === 'cash')
                            .reduce((s, r) => s + r.amountPaidPhp, 0)
                        )}
                      </span>
                    </div>
                    <div className="rounded-xl bg-black/30 border border-fuchsia-400/25 px-2.5 py-1.5">
                      <span className="text-[8.5px] font-bold uppercase text-fuchsia-300 block">
                        Card POS
                      </span>
                      <span className="font-display font-extrabold text-xs text-white">
                        {formatPhpCurrency(
                          Object.values(settledTabs)
                            .filter((r) => r.method === 'card_terminal')
                            .reduce((s, r) => s + r.amountPaidPhp, 0)
                        )}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Per-Staff Sales Breakdown (Interactive Drilldown) */}
              <div className="rounded-2xl bg-white/[0.035] border border-purple-500/20 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-amber-300">
                    Per-Staff Sales Breakdown
                  </span>
                  <span className="text-[10px] text-purple-300/75">
                    Tap staff for drilldown
                  </span>
                </div>
                {serverRosterStats.length === 0 ? (
                  <p className="text-xs text-purple-200/70 py-2 text-center">
                    No staff roster recorded for this shift.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {serverRosterStats.map(
                      ({ server, assignedCodes, salesPhp, ticketCount, closedBoothsCount }, idx) => (
                        <button
                          key={server.key}
                          type="button"
                          onClick={() => setReconcileModalStaffIndex(idx)}
                          className="w-full px-3 py-2.5 rounded-xl bg-black/30 hover:bg-white/[0.06] border border-white/10 hover:border-amber-400/35 flex items-center justify-between gap-2 text-left transition-all cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <ServerAvatar
                              server={server}
                              size="sm"
                              failedAvatars={failedAvatars}
                              onAvatarError={handleAvatarError}
                            />
                            <div className="min-w-0">
                              <p className="font-display font-extrabold text-xs text-white truncate">
                                {server.fullName}
                              </p>
                              <p className="text-[10px] text-purple-300/75 truncate">
                                {assignedCodes.length > 0 ? assignedCodes.join(', ') : 'No tables'} •{' '}
                                {ticketCount} tickets • {closedBoothsCount} closed
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-display font-extrabold text-xs text-amber-300 tabular-nums">
                              {isRestrictedGm
                                ? `${closedBoothsCount} closed`
                                : formatPhpCurrency(salesPhp)}
                            </span>
                            <span className="text-[10px] text-purple-300/70">›</span>
                          </div>
                        </button>
                      )
                    )}
                  </div>
                )}
              </div>

              {/* Bottom CTA: End Day */}
              <button
                type="button"
                disabled={endingDay}
                onClick={async () => {
                  setEndingDay(true);
                  try {
                    await onEndDay?.({
                      volumePhp: nightTotalVolumePhp,
                      activeBooths: activeBoothCount,
                    });
                    setReconcileModalStaffIndex(null);
                    setDrawerSnap('peek');
                  } finally {
                    setEndingDay(false);
                  }
                }}
                className="w-full py-3 rounded-2xl bg-gradient-to-r from-[#C8963E] via-[#E5B869] to-[#B8842E] text-[#140D04] font-display font-extrabold text-xs uppercase tracking-wider shadow-[0_0_24px_rgba(229,184,105,0.3)] hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-60"
              >
                {endingDay ? 'Closing Shift…' : 'End Day'}
              </button>
            </div>
          ) : nightlyPhase === 'pre_open' && stageMode !== 'map' ? (
            <div className="flex-1 min-h-0 overflow-y-auto thin-scroll px-4 pt-2 pb-6 space-y-2.5">
              {tonightReservations.length === 0 ? (
                <div className="rounded-2xl border border-purple-400/20 bg-white/[0.03] p-6 text-center">
                  <p className="text-xs font-bold text-purple-200/80">No VIP reservations yet</p>
                  <p className="text-[11px] text-purple-300/60 mt-1">
                    Confirmed and pending VIP bookings for the selected night will appear here.
                  </p>
                </div>
              ) : (
                tonightReservations.map((res) => {
                  const statusLower = res.status.toLowerCase();
                  const isCheckedIn = statusLower === 'checked_in';
                  const isPendingDeposit =
                    statusLower === 'pending' ||
                    statusLower === 'pending_deposit' ||
                    (res.depositPhp <= 0 && !isCheckedIn && statusLower !== 'confirmed');
                  const statusLabel = isCheckedIn
                    ? 'Checked In'
                    : isPendingDeposit
                      ? 'Pending Deposit'
                      : 'Confirmed';
                  const badgeClass = isCheckedIn
                    ? 'bg-cyan-500/20 border-cyan-400/45 text-cyan-200'
                    : isPendingDeposit
                      ? 'bg-amber-500/20 border-amber-400/45 text-amber-200'
                      : 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200';

                  return (
                    <div
                      key={`expanded-res-${res.id}`}
                      className="rounded-2xl bg-gradient-to-b from-[#170e2c]/95 to-[#0f081e]/95 border border-purple-400/25 p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-display font-extrabold text-sm text-white block truncate">
                            {res.boothCode} • {res.guestName}
                          </span>
                          <span className="text-[11px] text-purple-200/75 block">
                            {res.partySize} {res.partySize === 1 ? 'Guest' : 'Guests'} •{' '}
                            {res.depositPhp > 0
                              ? `Deposit ${formatPhpCurrency(res.depositPhp)} Paid`
                              : 'Deposit Pending'}
                          </span>
                        </div>
                        <span
                          className={`shrink-0 px-2.5 py-0.5 rounded-full border text-[10px] font-extrabold ${badgeClass}`}
                        >
                          {statusLabel}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-xs pt-1.5 border-t border-purple-500/15">
                        <span className="text-purple-300/75">Minimum Spend</span>
                        <span className="font-extrabold text-amber-300 tabular-nums">
                          {formatPhpCurrency(res.minSpendPhp)}
                        </span>
                      </div>

                      {res.notes && (
                        <p className="text-[11px] text-purple-100/80 bg-black/30 rounded-xl px-3 py-2 border border-purple-500/15">
                          {res.notes}
                        </p>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <div className="flex-1 min-h-0 overflow-hidden">
              <div
                style={{
                  transform: `translate3d(-${activeHudIndex * 100}%, 0, 0)`,
                  transition: 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
                  backfaceVisibility: 'hidden',
                }}
                className="flex w-full h-full will-change-transform transform-gpu"
              >
                {/* EXPANDED PANEL 1: SPEND */}
                <div
                  style={{ WebkitOverflowScrolling: 'touch' }}
                  className="min-w-full w-full h-full shrink-0 overflow-y-auto overscroll-contain touch-pan-y thin-scroll px-4 pt-2 pb-6 space-y-2.5"
                >
              <div className="rounded-2xl bg-gradient-to-r from-[#1b1136] to-[#120a24] border border-amber-400/30 p-3 flex items-center justify-between">
                <div>
                  <span className="text-[9.5px] font-extrabold uppercase tracking-[0.18em] text-amber-300 block">
                    Live Floor Spend
                  </span>
                  <span className="font-display font-extrabold text-xl text-white tabular-nums">
                    {formatPhpCurrency(nightTotalVolumePhp)}
                  </span>
                </div>
                <span className="text-[11px] font-bold text-purple-200/80">
                  Tap any booth for breakdown
                </span>
              </div>
              {gmBooths.map((booth) => {
                const pct =
                  booth.minSpendPhp > 0
                    ? Math.min(100, Math.round((booth.spendPhp / booth.minSpendPhp) * 100))
                    : 0;
                return (
                  <button
                    key={`exp-spend-${booth.code}`}
                    type="button"
                    onClick={() => setSpendDetailBoothCode(booth.code)}
                    className="w-full rounded-2xl bg-white/[0.04] hover:bg-white/[0.07] border border-purple-400/20 p-3 text-left space-y-1.5 transition-all active:scale-[0.99]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-extrabold text-xs text-white">
                        {booth.code} • {booth.assignedServer.name}
                      </span>
                      <span className="text-xs font-extrabold text-amber-300 tabular-nums">
                        {formatPhpCurrency(booth.spendPhp)} / {formatPhpCurrency(booth.minSpendPhp)}
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-black/45 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          booth.isSettled || pct >= 100 ? 'bg-emerald-400' : 'bg-amber-400'
                        }`}
                        style={{ width: `${Math.max(booth.spendPhp > 0 ? 5 : 0, pct)}%` }}
                      />
                    </div>
                  </button>
                );
              })}
                </div>

                {/* EXPANDED PANEL 2: SLA */}
                <div
                  style={{ WebkitOverflowScrolling: 'touch' }}
                  className="min-w-full w-full h-full shrink-0 overflow-y-auto overscroll-contain touch-pan-y thin-scroll px-4 pt-2 pb-6 space-y-2.5"
                >
              <div className="rounded-2xl bg-gradient-to-r from-[#122620] to-[#120a24] border border-emerald-400/30 p-3 flex items-center justify-between">
                <div>
                  <span className="text-[9.5px] font-extrabold uppercase tracking-[0.18em] text-emerald-300 block">
                    Floor Service Speed (SLA)
                  </span>
                  <span className="font-display font-extrabold text-xl text-white tabular-nums">
                    {boothSlaInfo.overallAvgSec !== null
                      ? `${Math.max(1, Math.round(boothSlaInfo.overallAvgSec / 60))}m avg delivery`
                      : 'All Zones Clear'}
                  </span>
                </div>
              </div>
              {gmBooths.map((booth) => {
                const sla = boothSlaInfo.map.get(booth.code);
                const badgeClass =
                  sla?.status === 'overdue'
                    ? 'bg-rose-500/20 border-rose-400/45 text-rose-200'
                    : sla?.status === 'warning'
                      ? 'bg-amber-500/20 border-amber-400/45 text-amber-200'
                      : 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200';
                return (
                  <div
                    key={`exp-sla-${booth.code}`}
                    className="rounded-2xl bg-white/[0.04] border border-purple-400/20 p-3 flex items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-display font-extrabold text-xs text-white block">
                        {booth.code} • {booth.assignedServer.name}
                      </span>
                      <span className="text-[11px] text-purple-200/75 block">
                        {sla?.openCount ? `${sla.openCount} open ticket(s)` : 'No pending tickets'}
                      </span>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full border text-[10px] font-extrabold ${badgeClass}`}
                    >
                      {sla?.status === 'overdue'
                        ? `Overdue • ${sla.label}`
                        : sla?.status === 'warning'
                          ? `Slow • ${sla.label}`
                          : sla?.label || 'Fast'}
                    </span>
                  </div>
                );
              })}
                </div>

                {/* EXPANDED PANEL 3: ASSIGNMENTS / STAFF / VELOCITY / TENANTS */}
                <div className="min-w-full w-full h-full shrink-0 flex flex-col min-h-0">
                  {/* Compact Top Tab Toggle */}
          <div className="shrink-0 px-4 pt-2 pb-2.5 flex flex-col gap-2">
            {isSuperAdmin && (
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-amber-500/10 border border-amber-300/35">
                <button
                  type="button"
                  onClick={() => {
                    setSuperAdminScope('platform');
                    setKpiIndex(0);
                  }}
                  className={`py-1 px-2 rounded-lg text-[10px] font-extrabold uppercase tracking-wider transition-all ${
                    superAdminScope === 'platform'
                      ? 'bg-amber-400 text-[#140D04]'
                      : 'text-amber-200/80 hover:text-white'
                  }`}
                >
                  Platform Earnings
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSuperAdminScope('sandbox');
                    setKpiIndex(0);
                  }}
                  className={`py-1 px-2 rounded-lg text-[10px] font-extrabold uppercase tracking-wider transition-all ${
                    superAdminScope === 'sandbox'
                      ? 'bg-purple-600 text-white'
                      : 'text-purple-200/80 hover:text-white'
                  }`}
                >
                  Demo Sandbox
                </button>
              </div>
            )}

            <div
              className={`flex-1 grid ${isSuperAdmin ? 'grid-cols-4' : 'grid-cols-3'} p-1 rounded-2xl bg-midnight/90 border border-purple-500/20`}
            >
              <button
                type="button"
                onClick={() => setDrawerTab('assignments')}
                className={`py-1.5 px-2 rounded-xl text-[11px] font-display font-bold transition-all ${
                  drawerTab === 'assignments'
                    ? 'bg-gradient-to-r from-amber-500/90 to-amber-400 text-midnight shadow-[0_2px_12px_rgba(245,158,11,0.35)]'
                    : 'text-purple-200/75 hover:text-white'
                }`}
              >
                Assignments
              </button>
              <button
                type="button"
                onClick={() => {
                  setAssignBrushServerKey(null);
                  setDrawerTab('ratings');
                }}
                className={`py-1.5 px-2 rounded-xl text-[11px] font-display font-bold transition-all ${
                  drawerTab === 'ratings'
                    ? 'bg-gradient-to-r from-amber-500/90 to-amber-400 text-midnight shadow-[0_2px_12px_rgba(245,158,11,0.35)]'
                    : 'text-purple-200/75 hover:text-white'
                }`}
              >
                Staff &amp; Ratings
              </button>
              <button
                type="button"
                onClick={() => {
                  setAssignBrushServerKey(null);
                  setDrawerTab('velocity');
                }}
                className={`py-1.5 px-2 rounded-xl text-[11px] font-display font-bold transition-all ${
                  drawerTab === 'velocity'
                    ? 'bg-gradient-to-r from-amber-500/90 to-amber-400 text-midnight shadow-[0_2px_12px_rgba(245,158,11,0.35)]'
                    : 'text-purple-200/75 hover:text-white'
                }`}
              >
                Velocity
              </button>
              {isSuperAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setAssignBrushServerKey(null);
                    setDrawerTab('tenants');
                  }}
                  className={`py-1.5 px-2 rounded-xl text-[11px] font-display font-bold transition-all ${
                    drawerTab === 'tenants'
                      ? 'bg-gradient-to-r from-amber-500/90 to-amber-400 text-midnight shadow-[0_2px_12px_rgba(245,158,11,0.35)]'
                      : 'text-purple-200/75 hover:text-white'
                  }`}
                >
                  Tenants
                </button>
              )}
            </div>
          </div>

          {drawerTab === 'velocity' && (
            <div className="flex-1 min-h-0 overflow-y-auto thin-scroll px-4 pb-5 space-y-3">
              {/* Velocity Report ("Top Sellers") */}
              <div className="rounded-2xl bg-white/[0.035] border border-purple-500/20 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-purple-200/80 block">
                      Top Sellers • Velocity
                    </span>
                    <span className="text-[10.5px] text-purple-300/75">
                      Peak Hour (Manila):{' '}
                      <strong className="text-amber-200">{peakHourLabel}</strong>
                    </span>
                  </div>
                  <div className="flex items-center rounded-lg bg-midnight/90 border border-purple-500/25 p-0.5 text-[10px] font-bold">
                    <button
                      type="button"
                      onClick={() => setVelocitySortBy('revenue')}
                      className={`px-2 py-0.5 rounded-md transition-colors ${
                        velocitySortBy === 'revenue'
                          ? 'bg-amber-400 text-midnight'
                          : 'text-purple-200/75 hover:text-white'
                      }`}
                    >
                      Revenue
                    </button>
                    <button
                      type="button"
                      onClick={() => setVelocitySortBy('units')}
                      className={`px-2 py-0.5 rounded-md transition-colors ${
                        velocitySortBy === 'units'
                          ? 'bg-amber-400 text-midnight'
                          : 'text-purple-200/75 hover:text-white'
                      }`}
                    >
                      Units
                    </button>
                  </div>
                </div>

                {topSellers.length === 0 ? (
                  <p className="text-xs text-purple-200/65">
                    No delivered or settled drink items for this night yet.
                  </p>
                ) : (
                  (() => {
                    const visibleSellers = topSellers.slice(0, 10);
                    const maxValue = Math.max(
                      1,
                      ...visibleSellers.map((i) =>
                        velocitySortBy === 'units' ? i.units : i.revenue
                      )
                    );
                    return (
                      <div>
                        {/* Dedicated Animated Horizontal Bar Graph */}
                        <div className="space-y-2.5 pt-1">
                          {visibleSellers.map((item, idx) => {
                            const val = velocitySortBy === 'units' ? item.units : item.revenue;
                            const pct = Math.max(4, Math.round((val / maxValue) * 100));
                            const valueLabel =
                              velocitySortBy === 'units'
                                ? `${item.units}×`
                                : formatPhpCurrency(item.revenue);
                            return (
                              <div key={`bar-${item.name}-${idx}`} className="space-y-1">
                                <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                                  <span className="font-semibold text-purple-100 truncate">
                                    {item.name}
                                  </span>
                                  <span className="font-bold text-amber-300 shrink-0">
                                    {valueLabel}
                                  </span>
                                </div>
                                <div className="w-full h-3 rounded-full bg-black/45 border border-white/10 overflow-hidden">
                                  <div
                                    style={{
                                      width: `${velocityBarsReady ? pct : 0}%`,
                                      background:
                                        'linear-gradient(90deg, #f59e0b 0%, #fbbf24 60%, #fde68a 100%)',
                                      height: '100%',
                                      borderRadius: '9999px',
                                      transition: 'width 700ms cubic-bezier(0.22, 1, 0.36, 1)',
                                    }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {/* Clean Written Summary List Below */}
                        <div className="mt-5 pt-4 border-t border-white/10 space-y-1.5">
                          {visibleSellers.map((item, idx) => (
                            <div
                              key={`row-${item.name}-${idx}`}
                              className="flex items-center justify-between gap-2 rounded-xl bg-midnight/75 border border-purple-500/15 px-3 py-2 text-xs tabular-nums"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-[10px] font-extrabold text-amber-300/90 w-5 shrink-0">
                                  #{idx + 1}
                                </span>
                                <span className="font-semibold text-white truncate">
                                  {item.name}
                                </span>
                              </div>
                              <div className="flex items-center gap-3 shrink-0">
                                <span className="text-[11px] font-bold text-purple-200/85">
                                  {item.units}×
                                </span>
                                <span className="font-display font-extrabold text-emerald-300">
                                  {formatPhpCurrency(item.revenue)}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()
                )}
              </div>
            </div>
          )}

          {drawerTab === 'tenants' && isSuperAdmin && (
            <div className="flex-1 min-h-0 overflow-y-auto thin-scroll px-4 pb-5">
              <SuperAdminTenantsPanel
                actorEmail={superAdminEmail || ''}
                venues={platformVenues}
                ledger={platformLedger}
                onToggleFeatureFlag={toggleVenueFeatureFlag}
                onUpdateVenueStatus={updateVenueStatus}
                onUpdateVenuePricing={updateVenuePricing}
                onDeleteTenant={deleteTenantVenue}
                onToast={onToast}
              />
            </div>
          )}

          {/* --------------------------------------------------------------- */}
          {/* TAB 1: FLOOR ASSIGNMENTS (ONE-TAP PAINT BRUSH OR PICKER)        */}
          {/* --------------------------------------------------------------- */}
          {drawerTab === 'assignments' && (
            <div
              style={{ WebkitOverflowScrolling: 'touch' }}
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y thin-scroll px-4 pb-5 space-y-3"
            >
              {INTERPOL_FLOOR_SECTIONS.map((section) => {
                const sectionServers = new Set(
                  section.boothCodes.map((code) => resolveBoothServer(code).name)
                );
                const unifiedHost =
                  sectionServers.size === 1 ? Array.from(sectionServers)[0] : 'Mixed';

                return (
                  <div
                    key={section.id}
                    className="rounded-2xl bg-white/[0.035] border border-purple-500/20 p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="font-display font-extrabold text-sm text-white leading-tight">
                          {section.label}
                        </h3>
                        <p className="text-[10px] text-purple-300/75 mt-0.5">
                          {section.subtitle} • {unifiedHost}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void handleDrawerSectionTap(
                            section.id,
                            section.label,
                            section.boothCodes
                          )
                        }
                        className={`shrink-0 px-2.5 py-1 rounded-full border text-[10px] font-extrabold transition-all active:scale-95 ${
                          activeBrushServer
                            ? 'bg-amber-400/25 hover:bg-amber-400/35 border-amber-300/70 text-amber-100 shadow-[0_0_12px_rgba(251,191,36,0.2)]'
                            : 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-300/40 text-amber-200'
                        }`}
                      >
                        {activeBrushServer
                          ? `Assign to ${activeBrushServer.name}`
                          : 'Assign Section'}
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {section.boothCodes.map((code) => {
                        const server = resolveBoothServer(code);
                        const boothInfo = gmBooths.find((b) => b.code === code);
                        const belongsToBrush =
                          activeBrushServer !== null && server.key === activeBrushServer.key;
                        return (
                          <button
                            key={code}
                            type="button"
                            onClick={() => void handleDrawerBoothTap(code)}
                            className={`rounded-xl px-2.5 py-2 border flex items-center justify-between gap-2 text-left transition-all active:scale-[0.97] ${
                              belongsToBrush
                                ? 'bg-amber-500/15 border-amber-300/65 shadow-[0_0_14px_rgba(251,191,36,0.2)]'
                                : activeBrushServer
                                  ? 'bg-midnight/75 hover:bg-amber-500/12 border-purple-500/25 hover:border-amber-300/60'
                                  : 'bg-midnight/75 hover:bg-velvet/80 border-purple-500/20 hover:border-amber-300/45'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <ServerAvatar
                                server={server}
                                size="sm"
                                failedAvatars={failedAvatars}
                                onAvatarError={handleAvatarError}
                              />
                              <div className="min-w-0">
                                <span className="font-display font-extrabold text-xs text-white block leading-none">
                                  {code}
                                </span>
                                <span className="text-[10px] text-purple-200/80 block mt-0.5 truncate">
                                  {server.name}
                                </span>
                              </div>
                            </div>
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                boothInfo?.dotClass ?? 'bg-emerald-400'
                              }`}
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {/* Dynamic Bottom CTA: Confirm (Staff Assignment) vs Comp Approvals & Z-Read (Open) */}
              {nightlyPhase === 'staff_assignments' ? (
                <button
                  type="button"
                  onClick={() => {
                    setAssignBrushServerKey(null);
                    setDrawerSnap('peek');
                    if (onChangeNightlyPhase) {
                      void onChangeNightlyPhase('ready');
                    }
                    onToast('Staff assignments confirmed — hold orb to start night.', 'success');
                  }}
                  className="w-full py-3 rounded-2xl bg-gradient-to-r from-[#06B6D4] to-[#0284C7] text-white font-display font-extrabold text-xs uppercase tracking-wider shadow-[0_0_22px_rgba(6,182,212,0.35)] hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer"
                >
                  Confirm
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenLegacyOps}
                  className="w-full py-2.5 px-3.5 rounded-2xl bg-white/[0.03] hover:bg-white/[0.07] border border-purple-500/20 flex items-center justify-between text-xs font-bold text-purple-200 transition-colors"
                >
                  <span>Comp Approvals, 86 SKUs &amp; Shift Z-Read</span>
                  <span className="text-amber-300 font-extrabold">
                    {pendingCompCount > 0 ? `${pendingCompCount} Pending →` : 'Open →'}
                  </span>
                </button>
              )}
            </div>
          )}

          {/* --------------------------------------------------------------- */}
          {/* TAB 2: STAFF & RATINGS LEADERBOARD (ZERO SPREADSHEET GRIDS)     */}
          {/* --------------------------------------------------------------- */}
          {drawerTab === 'ratings' && (
            <div className="flex-1 min-h-0 overflow-y-auto thin-scroll px-4 pb-5 space-y-2.5">
              {serverRosterStats.map(
                ({ server, assignedCodes, salesPhp, closedBoothsCount, ratingSummary }) => {
                  const sFull = server.fullName.trim().toLowerCase();
                  const sName = server.name.trim().toLowerCase();
                  const sFirst = sFull.split(/[\s(]+/)[0] || sName;
                  const matchingShifts = staffShifts.filter((sh) => {
                    const raw = sh.staff_name.trim().toLowerCase();
                    if (!raw) return false;
                    if (raw === sFull || raw === sName) return true;
                    const rawFirst = raw.split(/[\s(]+/)[0] || raw;
                    return Boolean(sFirst && rawFirst === sFirst);
                  });
                  const openShift = matchingShifts.find((sh) => !sh.clock_out_at);
                  const latestShift = openShift ?? matchingShifts[0] ?? null;
                  const totalWorkedMins = matchingShifts.reduce((acc, sh) => {
                    const inMs = new Date(sh.clock_in_at).getTime();
                    const outMs = sh.clock_out_at
                      ? new Date(sh.clock_out_at).getTime()
                      : clockNowMs;
                    if (!Number.isFinite(inMs) || !Number.isFinite(outMs)) return acc;
                    return acc + Math.max(0, Math.floor((outMs - inMs) / 60_000));
                  }, 0);
                  const workedHrs = Math.floor(totalWorkedMins / 60);
                  const workedMins = totalWorkedMins % 60;
                  const workedLabel =
                    matchingShifts.length > 0
                      ? workedHrs > 0
                        ? `${workedHrs}h ${workedMins}m`
                        : `${workedMins}m`
                      : null;

                  return (
                    <button
                      type="button"
                      key={server.key}
                      onClick={() => setSelectedStaffDetailKey(server.key)}
                      className="w-full text-left rounded-2xl bg-white/[0.035] hover:bg-white/[0.06] border border-purple-500/20 hover:border-amber-400/40 active:scale-[0.99] transition-all cursor-pointer p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <ServerAvatar
                          server={server}
                          size="lg"
                          failedAvatars={failedAvatars}
                          onAvatarError={handleAvatarError}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-display font-extrabold text-sm text-white truncate">
                              {server.name}
                            </span>
                            {ratingSummary.count > 0 && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400/12 border border-amber-400/30 text-[11px] font-extrabold text-amber-300 tabular-nums">
                                ★ {ratingSummary.average.toFixed(2)}
                              </span>
                            )}
                            {latestShift && (
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wider border ${
                                  openShift
                                    ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-300'
                                    : 'bg-white/5 border-white/15 text-purple-200/70'
                                }`}
                              >
                                {openShift ? 'On Shift' : 'Clocked Out'}
                                {workedLabel ? ` • ${workedLabel}` : ''}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-purple-200/75 mt-0.5 truncate">
                            {server.role} •{' '}
                            {ratingSummary.count > 0
                              ? `${ratingSummary.count} ratings`
                              : 'No ratings yet'}
                            {ratingSummary.liveCount > 0 && (
                              <span className="text-emerald-300 font-semibold">
                                {' '}
                                (+{ratingSummary.liveCount} tonight)
                              </span>
                            )}
                          </p>
                          <div className="mt-1.5 flex items-center flex-wrap gap-1">
                            {assignedCodes.length > 0 ? (
                              assignedCodes.map((code) => (
                                <span
                                  key={code}
                                  className="px-1.5 py-0.5 rounded-md bg-purple-500/20 text-[9px] font-bold text-purple-200"
                                >
                                  {code}
                                </span>
                              ))
                            ) : (
                              <span className="text-[10px] text-purple-300/55">
                                No assigned tables
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0 tabular-nums">
                        <span className="font-display font-extrabold text-sm text-white block">
                          {formatPhpCurrency(salesPhp)}
                        </span>
                        <span className="text-[10px] font-semibold text-emerald-300/90 block mt-0.5">
                          {closedBoothsCount} closed tonight
                        </span>
                      </div>
                    </button>
                  );
                }
              )}

              {/* Closed-Out Bills & Attached Card Terminal Slips */}
              {Object.keys(settledTabs).length > 0 && (
                <div className="rounded-2xl bg-white/[0.035] border border-purple-500/20 p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-amber-300/90">
                      Closed Bills &amp; Receipts
                    </span>
                    <span className="text-[10px] text-purple-300/70 tabular-nums">
                      {Object.keys(settledTabs).length} settled
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {Object.values(settledTabs)
                      .sort(
                        (a, b) =>
                          new Date(b.settledAt).getTime() - new Date(a.settledAt).getTime()
                      )
                      .map((rec) => (
                        <div
                          key={`${rec.tableCode}-${rec.settledAt}`}
                          className="rounded-xl bg-midnight/85 border border-purple-500/20 px-2.5 py-2 flex items-center justify-between gap-2 text-xs tabular-nums"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-display font-extrabold text-white">
                                {rec.tableCode}
                              </span>
                              <span className="font-bold text-emerald-300">
                                {formatPhpCurrency(rec.amountPaidPhp)}
                              </span>
                            </div>
                            <span className="text-[10px] text-purple-300/75 block truncate">
                              {formatPaymentMethodLabel(rec.method)} • Ref {rec.referenceId}
                            </span>
                          </div>
                          {rec.receiptImageUrl && (
                            <button
                              type="button"
                              onClick={() => setInspectReceiptRecord(rec)}
                              className="shrink-0 inline-flex items-center gap-1.5 pl-1 pr-2 py-1 rounded-xl bg-purple-500/20 hover:bg-purple-500/35 border border-purple-400/45 text-[10px] font-extrabold text-purple-100"
                            >
                              <img
                                src={rec.receiptImageUrl}
                                alt=""
                                className="w-6 h-6 rounded-lg object-cover border border-purple-300/40"
                              />
                              <span>Receipt 🧾</span>
                            </button>
                          )}
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </div>
          )}
                </div>

                {/* EXPANDED PANEL 4: CLOSE OUT */}
                <div
                  style={{ WebkitOverflowScrolling: 'touch' }}
                  className="min-w-full w-full h-full shrink-0 overflow-y-auto overscroll-contain touch-pan-y thin-scroll px-4 pt-2 pb-6 space-y-3"
                >
                  <div className="rounded-2xl bg-gradient-to-br from-[#1f160c] via-[#170e2c] to-[#0f081e] border border-amber-400/35 p-3.5 space-y-2.5 tabular-nums">
                    <span className="text-[9.5px] font-extrabold uppercase tracking-[0.18em] text-amber-300 block">
                      Close Out Checklist
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      <div className="rounded-xl bg-black/35 border border-purple-500/20 p-2.5">
                        <span className="block text-[9px] uppercase text-purple-300/75">Total Rev</span>
                        <span className="block font-display font-extrabold text-xs text-white mt-0.5">
                          {formatPhpCurrency(nightTotalVolumePhp)}
                        </span>
                      </div>
                      <div className="rounded-xl bg-black/35 border border-purple-500/20 p-2.5">
                        <span className="block text-[9px] uppercase text-purple-300/75">Open Tabs</span>
                        <span className="block font-display font-extrabold text-xs text-amber-300 mt-0.5">
                          {activeBoothCount}
                        </span>
                      </div>
                      <div className="rounded-xl bg-black/35 border border-purple-500/20 p-2.5">
                        <span className="block text-[9px] uppercase text-purple-300/75">Tickets</span>
                        <span className="block font-display font-extrabold text-xs text-emerald-300 mt-0.5">
                          {
                            tickets.filter(
                              (t) =>
                                !['canceled', 'cancelled', 'void'].includes(
                                  String(t.status || '').toLowerCase()
                                )
                            ).length
                          }
                        </span>
                      </div>
                    </div>
                  </div>

                  {!confirmCloseOut ? (
                    <button
                      type="button"
                      onClick={() => setConfirmCloseOut(true)}
                      className="w-full py-3 rounded-2xl bg-gradient-to-r from-[#C8963E] via-[#E5B869] to-[#B8842E] text-[#140D04] font-display font-extrabold text-xs uppercase tracking-wider shadow-[0_0_24px_rgba(229,184,105,0.3)] hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer"
                    >
                      End Night / Close Out
                    </button>
                  ) : (
                    <div className="rounded-2xl bg-rose-950/35 border border-rose-400/40 p-3.5 space-y-2.5">
                      <p className="text-xs font-bold text-white">
                        Confirm End Night &amp; return to Pre-Open Orb?
                      </p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmCloseOut(false)}
                          className="flex-1 py-2 rounded-xl bg-white/5 border border-purple-400/30 text-xs font-bold text-purple-100"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={endingDay}
                          onClick={async () => {
                            setEndingDay(true);
                            try {
                              await onEndDay?.({
                                volumePhp: nightTotalVolumePhp,
                                activeBooths: activeBoothCount,
                              });
                              setConfirmCloseOut(false);
                              setDrawerSnap('peek');
                              setStageMode('volume');
                            } finally {
                              setEndingDay(false);
                            }
                          }}
                          className="flex-1 py-2 rounded-xl bg-gradient-to-r from-rose-500 to-amber-500 text-white font-display font-extrabold text-xs uppercase tracking-wider disabled:opacity-60"
                        >
                          {endingDay ? 'Closing…' : 'Confirm Close Out'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* SLEEK SERVER SELECTOR SHEET OVERLAY (FOR SECTION / BOOTH ASSIGNMENT) */}
          {drawerAssignTarget && (
            <div className="absolute inset-0 z-30 bg-[#0c061a]/92 backdrop-blur-md flex flex-col justify-end p-4">
              <div className="rounded-3xl bg-gradient-to-b from-[#1e123b] to-midnight border border-amber-300/35 p-4 space-y-3 shadow-[0_20px_54px_rgba(0,0,0,0.85)]">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-amber-300 block">
                      Live Floor Assignment
                    </span>
                    <h3 className="font-display font-extrabold text-base text-white">
                      Select Server for {drawerAssignTarget.label}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDrawerAssignTarget(null)}
                    className="px-2.5 py-1 rounded-full bg-white/[0.08] text-xs font-bold text-purple-200 hover:text-white"
                  >
                    Cancel
                  </button>
                </div>

                <div className="space-y-1.5">
                  {activeServerProfiles.length === 0 ? (
                    <p className="text-xs text-purple-200/75 py-4 text-center">
                      No staff members added yet. Add staff in Settings → Team to assign tables.
                    </p>
                  ) : (
                    activeServerProfiles.map((server) => {
                      const ratingSummary = getServerRatingSummary(server.key);
                      const isCurrent =
                        drawerAssignTarget.kind === 'booth'
                          ? resolveBoothServer(drawerAssignTarget.code).key === server.key
                          : drawerAssignTarget.boothCodes.every(
                              (code) => resolveBoothServer(code).key === server.key
                            );

                      return (
                        <button
                          key={server.key}
                          type="button"
                          onClick={() => void handleAssignFromDrawer(server.key)}
                          className={`w-full rounded-2xl px-3 py-2.5 border flex items-center justify-between gap-2 transition-all active:scale-[0.98] ${
                            isCurrent
                              ? 'bg-amber-500/18 border-amber-300/65 text-white'
                              : 'bg-white/[0.04] hover:bg-purple-500/20 border-purple-400/20 text-purple-100'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <ServerAvatar
                              server={server}
                              size="sm"
                              failedAvatars={failedAvatars}
                              onAvatarError={handleAvatarError}
                            />
                            <div className="text-left min-w-0">
                              <span className="font-display font-extrabold text-xs text-white block leading-none">
                                {server.name}
                              </span>
                              <span className="text-[10px] text-purple-300/80 block mt-0.5">
                                {server.role}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[11px] font-bold text-amber-300 tabular-nums">
                              ★ {ratingSummary.average.toFixed(1)}
                            </span>
                            {isCurrent && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-400/25 text-[9px] font-extrabold uppercase text-amber-200">
                                Active
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })
                  )}
                  {activeServerProfiles.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleAssignFromDrawer('unassigned' as FloorServerKey)}
                      className="w-full rounded-2xl px-3 py-2 border border-rose-400/25 bg-rose-950/20 hover:bg-rose-950/35 text-xs font-bold text-rose-200/90 transition-all active:scale-[0.98]"
                    >
                      Unassign / Clear Server
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
          {/* FULLSCREEN CARD RECEIPT INSPECTION LIGHTBOX */}
          {inspectReceiptRecord?.receiptImageUrl && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Card terminal slip for ${inspectReceiptRecord.tableCode}`}
              onClick={() => setInspectReceiptRecord(null)}
              className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md p-4 flex flex-col items-center justify-center gap-3"
            >
              <div className="text-center">
                <span className="text-[10px] uppercase tracking-[0.2em] font-extrabold text-amber-300 block">
                  Card Terminal Receipt • {inspectReceiptRecord.tableCode}
                </span>
                <p className="text-xs font-bold text-white tabular-nums mt-0.5">
                  {formatPhpCurrency(inspectReceiptRecord.amountPaidPhp)} • Ref{' '}
                  {inspectReceiptRecord.referenceId}
                </p>
              </div>
              <img
                src={inspectReceiptRecord.receiptImageUrl}
                alt={`Card receipt for ${inspectReceiptRecord.tableCode}`}
                className="max-h-[72dvh] max-w-full rounded-2xl object-contain border border-purple-400/45 shadow-2xl"
              />
              <button
                type="button"
                onClick={() => setInspectReceiptRecord(null)}
                className="px-5 py-2 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-bold"
              >
                Close Slip
              </button>
            </div>
          )}
          {/* GLASS-BLURRED SWIPEABLE PER-STAFF RECONCILE DRILLDOWN MODAL */}
          {reconcileModalStaffIndex !== null &&
            serverRosterStats[reconcileModalStaffIndex] &&
            (() => {
              const activeStat = serverRosterStats[reconcileModalStaffIndex];
              const totalStaff = serverRosterStats.length;
              const goPrev = () => {
                setReconcileModalSlideDir('prev');
                setReconcileModalStaffIndex((prev) =>
                  prev === null ? null : (prev - 1 + totalStaff) % totalStaff
                );
              };
              const goNext = () => {
                setReconcileModalSlideDir('next');
                setReconcileModalStaffIndex((prev) =>
                  prev === null ? null : (prev + 1) % totalStaff
                );
              };

              return (
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-label={`Sales breakdown for ${activeStat.server.fullName}`}
                  onClick={() => setReconcileModalStaffIndex(null)}
                  className="fixed inset-0 z-50 bg-black/50 backdrop-blur-md flex items-center justify-center p-4"
                >
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="relative w-full max-w-[360px] flex items-center justify-center"
                  >
                    {/* Outer Left Cycle Arrow */}
                    {totalStaff > 1 && (
                      <button
                        type="button"
                        aria-label="Previous staff member"
                        onClick={goPrev}
                        className="absolute -left-2.5 sm:-left-11 z-20 w-9 h-9 rounded-full bg-[#1a0f33]/90 hover:bg-purple-600/80 border border-amber-400/40 text-white text-lg font-bold flex items-center justify-center shadow-lg active:scale-90 transition-all cursor-pointer"
                      >
                        ‹
                      </button>
                    )}

                    <div
                      key={activeStat.server.key}
                      onPointerDown={(e) => {
                        reconcileSwipeStartXRef.current = e.clientX;
                      }}
                      onPointerUp={(e) => {
                        if (reconcileSwipeStartXRef.current === null) return;
                        const dx = e.clientX - reconcileSwipeStartXRef.current;
                        reconcileSwipeStartXRef.current = null;
                        if (totalStaff > 1) {
                          if (dx < -40) goNext();
                          else if (dx > 40) goPrev();
                        }
                      }}
                      style={{ touchAction: 'pan-y' }}
                      className={`w-full rounded-2xl bg-[#120A24]/95 border border-amber-400/35 p-4 space-y-3.5 shadow-[0_24px_64px_rgba(0,0,0,0.85)] ${
                        reconcileModalSlideDir === 'prev' ? 'nix-slide-prev' : 'nix-slide-next'
                      }`}
                    >
                      {/* Header with Only × Close Button */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <ServerAvatar
                            server={activeStat.server}
                            size="md"
                            failedAvatars={failedAvatars}
                            onAvatarError={handleAvatarError}
                          />
                          <div className="min-w-0">
                            <h3 className="font-display font-extrabold text-sm text-white truncate">
                              {activeStat.server.fullName}
                            </h3>
                            <p className="text-[10px] uppercase tracking-wider text-purple-300/80">
                              {activeStat.server.role} •{' '}
                              {isRestrictedGm
                                ? `${activeStat.closedBoothsCount} closed`
                                : formatPhpCurrency(activeStat.salesPhp)}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          aria-label="Close staff modal"
                          onClick={() => setReconcileModalStaffIndex(null)}
                          className="shrink-0 w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center justify-center cursor-pointer"
                        >
                          ×
                        </button>
                      </div>

                      {/* Biggest Ticket */}
                      <div className="px-3 py-2.5 rounded-xl bg-amber-500/10 border border-amber-400/35 flex items-center justify-between gap-2 text-xs">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-200">
                          Biggest Ticket
                        </span>
                        <span className="font-bold text-white tabular-nums">
                          {activeStat.biggestTicket
                            ? `${isRestrictedGm ? '' : `${formatPhpCurrency(activeStat.biggestTicket.amountPhp)} • `}${activeStat.biggestTicket.tableCode} (#${activeStat.biggestTicket.ticketRef})`
                            : 'None yet'}
                        </span>
                      </div>

                      {/* What They Sold */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-purple-300/80">
                            What They Sold
                          </span>
                          <span className="text-[10px] text-purple-300/70 tabular-nums">
                            {activeStat.itemsSold.reduce((s, i) => s + i.qty, 0)} items •{' '}
                            {activeStat.ticketCount} tickets
                          </span>
                        </div>

                        {activeStat.itemsSold.length === 0 ? (
                          <p className="text-xs text-purple-300/60 py-4 text-center">
                            No drink or bottle items sold on this shift.
                          </p>
                        ) : (
                          <div className="space-y-1.5 max-h-[210px] overflow-y-auto thin-scroll pr-1">
                            {activeStat.itemsSold.map((item) => (
                              <div
                                key={item.name}
                                className="px-2.5 py-1.5 rounded-lg bg-black/30 border border-white/10 flex items-center justify-between gap-2 text-xs tabular-nums"
                              >
                                <span className="text-purple-100 truncate">
                                  {item.qty}× {item.name}
                                </span>
                                {!isRestrictedGm && (
                                  <span className="text-amber-300 font-bold shrink-0">
                                    {formatPhpCurrency(item.totalPhp)}
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {totalStaff > 1 && (
                        <p className="text-[9.5px] text-center text-purple-300/60 uppercase tracking-widest">
                          Swipe or tap ‹ › ({reconcileModalStaffIndex + 1} / {totalStaff})
                        </p>
                      )}
                    </div>

                    {/* Outer Right Cycle Arrow */}
                    {totalStaff > 1 && (
                      <button
                        type="button"
                        aria-label="Next staff member"
                        onClick={goNext}
                        className="absolute -right-2.5 sm:-right-11 z-20 w-9 h-9 rounded-full bg-[#1a0f33]/90 hover:bg-purple-600/80 border border-amber-400/40 text-white text-lg font-bold flex items-center justify-center shadow-lg active:scale-90 transition-all cursor-pointer"
                      >
                        ›
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}
        </div>
      </div>

      {/* DIRECT OWNER COMP REQUEST APPROVE / DENY MODAL */}
      {compReviewModalOpen && pendingCompRequests.length > 0 && (() => {
        const safeIdx = Math.min(compReviewIndex, pendingCompRequests.length - 1);
        const activeComp = pendingCompRequests[safeIdx];
        if (!activeComp) return null;
        const createdTime = (() => {
          try {
            return new Date(activeComp.createdAt).toLocaleTimeString([], {
              hour: 'numeric',
              minute: '2-digit',
            });
          } catch {
            return '';
          }
        })();
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Review Comp Request"
            onClick={() => setCompReviewModalOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xl gm-kpi-fade"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-[360px] rounded-2xl liquid-glass p-5 space-y-4"
            >
              {/* Modal Header */}
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-amber-300">
                      Comp Request
                    </span>
                    {pendingCompRequests.length > 1 && (
                      <span className="px-2 py-0.5 rounded-md bg-amber-400/15 border border-amber-300/35 text-[9.5px] font-extrabold text-amber-200 tabular-nums">
                        {safeIdx + 1} of {pendingCompRequests.length}
                      </span>
                    )}
                  </div>
                  <h3 className="font-display font-extrabold text-lg text-white mt-0.5">
                    {activeComp.tableName || activeComp.tableCode}
                  </h3>
                  {activeComp.guestName && (
                    <span className="text-[11px] text-purple-200/75 block">
                      Guest: {activeComp.guestName}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  aria-label="Close comp review modal"
                  onClick={() => setCompReviewModalOpen(false)}
                  className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/15 text-white/80 hover:text-white text-xs font-bold flex items-center justify-center cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {/* Comped Item & Value */}
              <div className="rounded-xl bg-[#0A0515] border border-purple-400/25 p-3.5 space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-bold text-white">
                    {activeComp.offerSummary || activeComp.itemName || 'Table Comp'}
                  </span>
                  <span className="font-display font-extrabold text-base text-amber-300 tabular-nums shrink-0">
                    {formatPhpCurrency(activeComp.discountAmountPhp)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] text-purple-200/75 border-t border-white/10 pt-2">
                  <span>
                    Requested by <strong className="text-white">{activeComp.requestedBy}</strong>
                  </span>
                  {createdTime && <span className="tabular-nums">{createdTime}</span>}
                </div>
                {(activeComp.reason || activeComp.note) && (
                  <div className="text-[11px] text-purple-100/85 bg-white/[0.04] rounded-lg px-2.5 py-2 border border-white/[0.06]">
                    <span className="text-[9.5px] font-bold uppercase tracking-wider text-purple-300/75 block mb-0.5">
                      Reason
                    </span>
                    <span>{activeComp.reason}</span>
                    {activeComp.note ? ` — ${activeComp.note}` : ''}
                  </div>
                )}
              </div>

              {/* Stepper controls if multiple pending */}
              {pendingCompRequests.length > 1 && (
                <div className="flex items-center justify-between text-[11px] text-purple-200/75">
                  <button
                    type="button"
                    disabled={safeIdx === 0}
                    onClick={() => setCompReviewIndex((i) => Math.max(0, i - 1))}
                    className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-35 cursor-pointer"
                  >
                    ← Prev
                  </button>
                  <button
                    type="button"
                    disabled={safeIdx >= pendingCompRequests.length - 1}
                    onClick={() =>
                      setCompReviewIndex((i) => Math.min(pendingCompRequests.length - 1, i + 1))
                    }
                    className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-35 cursor-pointer"
                  >
                    Next →
                  </button>
                </div>
              )}

              {/* Direct Approve / Deny Actions */}
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const isLast = pendingCompRequests.length <= 1;
                    onDeclineCompRequest?.(activeComp.id);
                    if (isLast) setCompReviewModalOpen(false);
                  }}
                  className="py-2.5 px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-xs font-display font-extrabold uppercase tracking-wider text-rose-200 transition-colors cursor-pointer"
                >
                  Deny
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const isLast = pendingCompRequests.length <= 1;
                    onApproveCompRequest?.(activeComp.id);
                    if (isLast) setCompReviewModalOpen(false);
                  }}
                  className="py-2.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#04140D] text-xs font-display font-extrabold uppercase tracking-wider shadow-[0_6px_20px_rgba(16,185,129,0.35)] transition-colors cursor-pointer"
                >
                  Approve Comp
                </button>
              </div>
            </div>
          </div>
        );
      })()}
      {/* Floating Touch Drag Ghost Avatar */}
      {dragAssignState && (
        <div
          aria-hidden="true"
          style={{
            left: `${dragAssignState.currentX}px`,
            top: `${dragAssignState.currentY}px`,
          }}
          className="fixed z-[90] pointer-events-none -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-1"
        >
          <div className="p-1.5 rounded-full bg-[#120B22]/90 border-2 border-amber-300/85 shadow-[0_0_32px_rgba(251,191,36,0.65)] scale-110">
            <ServerAvatar
              server={dragAssignState.server}
              size="lg"
              failedAvatars={failedAvatars}
              onAvatarError={handleAvatarError}
            />
          </div>
          <span className="px-2 py-0.5 rounded bg-black/80 border border-amber-400/45 text-[10px] font-extrabold text-amber-200 whitespace-nowrap shadow-lg">
            {dragAssignState.server.name}
          </span>
        </div>
      )}

      {/* Confirmation Modal for Drop on Center INTERPOL Open Area (Assign All 7 Booths) */}
      {confirmAssignAllServer && (() => {
        const nightLabel =
          selectedEventNight === 'all'
            ? 'All Nights'
            : availableEventNights.find((n) => n.slug === selectedEventNight)?.label ||
              selectedEventNight;
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Confirm Assign All Booths"
            onClick={() => setConfirmAssignAllServer(null)}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 pt-[max(env(safe-area-inset-top),16px)] pb-[max(env(safe-area-inset-bottom),16px)] bg-black/75 backdrop-blur-md"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-[360px] rounded-2xl liquid-glass p-5 space-y-4 text-white"
            >
              <div className="space-y-1">
                <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-amber-300/90 block">
                  Are You Sure?
                </span>
                <h3 className="font-display font-extrabold text-base text-white leading-snug">
                  Assign all 7 VIP booths to {confirmAssignAllServer.name} for {nightLabel}?
                </h3>
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setConfirmAssignAllServer(null)}
                  className="py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-display font-extrabold uppercase tracking-wider text-purple-100 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const targetServer = confirmAssignAllServer;
                    setConfirmAssignAllServer(null);
                    void onAssignSection([...INTERPOL_GM_BOOTH_CODES], targetServer.key);
                    onToast(
                      `Assigned all 7 VIP booths to ${targetServer.name}`,
                      'success'
                    );
                  }}
                  className="py-2.5 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-midnight text-xs font-display font-extrabold uppercase tracking-wider shadow-[0_6px_20px_rgba(245,158,11,0.35)] transition-colors cursor-pointer"
                >
                  Assign All
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Staff Detail Modal (Time Worked, Sales by booking_id, Service Speed, Ratings) */}
      {selectedStaffDetailKey && (() => {
        const stat = serverRosterStats.find((s) => s.server.key === selectedStaffDetailKey);
        if (!stat) return null;
        const { server, ratingSummary } = stat;
        const sFull = server.fullName.trim().toLowerCase();
        const sName = server.name.trim().toLowerCase();
        const sFirst = sFull.split(/[\s(]+/)[0] || sName;
        const matchesStaff = (rawName?: string | null) => {
          const raw = String(rawName || '').trim().toLowerCase();
          if (!raw) return false;
          if (raw === sFull || raw === sName) return true;
          const rawFirst = raw.split(/[\s(]+/)[0] || raw;
          return Boolean(sFirst && rawFirst === sFirst);
        };

        // Time Worked
        const matchingShifts = staffShifts.filter((sh) => matchesStaff(sh.staff_name));
        const openShift = matchingShifts.find((sh) => !sh.clock_out_at) ?? null;
        const latestShift = openShift ?? matchingShifts[0] ?? null;
        const totalWorkedMins = matchingShifts.reduce((acc, sh) => {
          const inMs = new Date(sh.clock_in_at).getTime();
          const outMs = sh.clock_out_at ? new Date(sh.clock_out_at).getTime() : clockNowMs;
          if (!Number.isFinite(inMs) || !Number.isFinite(outMs)) return acc;
          return acc + Math.max(0, Math.floor((outMs - inMs) / 60_000));
        }, 0);
        const wHrs = Math.floor(totalWorkedMins / 60);
        const wMins = totalWorkedMins % 60;
        const totalDurationLabel =
          matchingShifts.length > 0 ? (wHrs > 0 ? `${wHrs}h ${wMins}m` : `${wMins}m`) : '—';
        const manilaFmt = new Intl.DateTimeFormat('en-PH', {
          timeZone: 'Asia/Manila',
          hour: 'numeric',
          minute: '2-digit',
        });
        const clockInLabel = latestShift
          ? manilaFmt.format(new Date(latestShift.clock_in_at))
          : '—';
        const clockOutLabel =
          latestShift?.clock_out_at
            ? manilaFmt.format(new Date(latestShift.clock_out_at))
            : null;

        // Sales & Table Count (matched by booking_id to this staff member's bookings)
        const staffBookings = tablesWithLiveSpend.filter((t) =>
          matchesStaff((t as typeof t & { serverName?: string }).serverName)
        );
        const staffBookingIds = new Set(staffBookings.map((b) => b.id));
        const staffTickets = tickets.filter((tk) => {
          const st = String(tk.status || '').toLowerCase();
          if (st !== 'delivered' && st !== 'settled') return false;
          if (tk.booking_id && staffBookingIds.has(String(tk.booking_id))) return true;
          return matchesStaff(tk.staff_name);
        });
        const staffSalesPhp = staffTickets.reduce((sum, tk) => {
          const explicit = Number(tk.total_amount ?? 0);
          if (Number.isFinite(explicit) && explicit > 0) return sum + explicit;
          return sum + tk.items.reduce((s, it) => s + it.qty * it.unit_price_php, 0);
        }, 0);

        // Service Speed across delivered tickets
        const speedDiffs: number[] = [];
        for (const tk of tickets) {
          if (String(tk.status || '').toLowerCase() !== 'delivered') continue;
          const belongs =
            (tk.booking_id && staffBookingIds.has(String(tk.booking_id))) ||
            matchesStaff(tk.staff_name);
          if (!belongs) continue;
          const cMs = new Date(tk.created_at).getTime();
          const dIso = tk.delivered_at || tk.updated_at;
          const dMs = dIso ? new Date(dIso).getTime() : NaN;
          if (Number.isFinite(cMs) && Number.isFinite(dMs) && dMs >= cMs) {
            speedDiffs.push(dMs - cMs);
          }
        }
        const avgSpeedLabel =
          speedDiffs.length > 0
            ? (() => {
                const sec = Math.round(
                  speedDiffs.reduce((s, d) => s + d, 0) / speedDiffs.length / 1000
                );
                const m = Math.floor(sec / 60);
                const s = sec % 60;
                return m > 0 ? `${m}m ${s}s` : `${s}s`;
              })()
            : '—';

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${server.name} details`}
            onClick={() => setSelectedStaffDetailKey(null)}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 pt-[max(env(safe-area-inset-top),16px)] pb-[max(env(safe-area-inset-bottom),16px)] bg-black/75 backdrop-blur-md"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[390px] rounded-2xl bg-[#120B22]/95 border border-purple-400/35 p-5 shadow-[0_24px_64px_rgba(0,0,0,0.85)] space-y-4 text-white"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-amber-300/90 block">
                    {server.role}
                  </span>
                  <h3 className="font-display font-extrabold text-lg text-white leading-tight">
                    {server.fullName}
                  </h3>
                </div>
                <button
                  type="button"
                  aria-label="Close staff detail modal"
                  onClick={() => setSelectedStaffDetailKey(null)}
                  className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 flex items-center justify-center text-sm font-bold text-purple-100 cursor-pointer"
                >
                  ×
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs tabular-nums">
                <div className="rounded-xl bg-white/[0.04] border border-purple-500/20 p-3 space-y-1">
                  <span className="text-[9.5px] font-extrabold uppercase tracking-wider text-purple-300/75 block">
                    Time Worked
                  </span>
                  <span className="font-display font-extrabold text-base text-white block">
                    {totalDurationLabel}
                  </span>
                  <span className="text-[10.5px] text-purple-200/75 block">
                    {openShift ? 'On Shift' : latestShift ? 'Clocked Out' : 'Not Clocked In'}
                  </span>
                  <span className="text-[10px] text-purple-300/65 block">
                    In {clockInLabel}
                    {clockOutLabel ? ` • Out ${clockOutLabel}` : ''}
                  </span>
                </div>

                <div className="rounded-xl bg-white/[0.04] border border-purple-500/20 p-3 space-y-1">
                  <span className="text-[9.5px] font-extrabold uppercase tracking-wider text-purple-300/75 block">
                    Sales &amp; Tables
                  </span>
                  <span className="font-display font-extrabold text-base text-emerald-300 block">
                    {formatPhpCurrency(staffSalesPhp)}
                  </span>
                  <span className="text-[10.5px] text-purple-200/75 block">
                    {staffBookings.length} table{staffBookings.length === 1 ? '' : 's'} assigned
                  </span>
                  <span className="text-[10px] text-purple-300/65 block">
                    {staffTickets.length} delivered/settled
                  </span>
                </div>

                <div className="rounded-xl bg-white/[0.04] border border-purple-500/20 p-3 space-y-1">
                  <span className="text-[9.5px] font-extrabold uppercase tracking-wider text-purple-300/75 block">
                    Service Speed
                  </span>
                  <span className="font-display font-extrabold text-base text-amber-200 block">
                    {avgSpeedLabel}
                  </span>
                  <span className="text-[10px] text-purple-300/65 block">
                    Avg order-to-delivery
                  </span>
                </div>

                <div className="rounded-xl bg-white/[0.04] border border-purple-500/20 p-3 space-y-1">
                  <span className="text-[9.5px] font-extrabold uppercase tracking-wider text-purple-300/75 block">
                    Ratings
                  </span>
                  {ratingSummary.count > 0 ? (
                    <>
                      <span className="font-display font-extrabold text-base text-amber-300 block">
                        ★ {ratingSummary.average.toFixed(2)}
                      </span>
                      <span className="text-[10px] text-purple-200/75 block">
                        {ratingSummary.count} rating{ratingSummary.count === 1 ? '' : 's'}
                      </span>
                    </>
                  ) : (
                    <span className="text-xs font-semibold text-purple-300/70 block pt-1">
                      No ratings yet
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {(() => {
        if (!spendDetailBoothCode) return null;
        const booth = gmBoothByCode.get(spendDetailBoothCode);
        if (!booth) return null;
        const norm = normalizeBoothCode(spendDetailBoothCode);
        const matchingRes =
          tonightReservations.find((r) => normalizeBoothCode(r.boothCode) === norm) ?? null;
        const boothTickets = tickets.filter(
          (t) =>
            normalizeBoothCode(t.table_id) === norm &&
            !['canceled', 'cancelled', 'void'].includes(String(t.status || '').toLowerCase())
        );
        return (
          <BoothSpendDetailOverlay
            boothCode={booth.code}
            boothName={booth.code}
            minSpendPhp={booth.minSpendPhp}
            currentSpendPhp={booth.spendPhp}
            isSettled={booth.isSettled}
            isActive={booth.isActive}
            assignedServerName={booth.assignedServer.name}
            reservation={matchingRes}
            tickets={boothTickets}
            onClose={() => setSpendDetailBoothCode(null)}
          />
        );
      })()}
      {confirmCloseOut && drawerSnap === 'peek' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Close Out"
          onClick={() => setConfirmCloseOut(false)}
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 pt-[max(env(safe-area-inset-top),16px)] pb-[max(env(safe-area-inset-bottom),16px)] bg-black/75 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-[340px] rounded-3xl liquid-glass p-5 space-y-4"
          >
            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-amber-300 block">
                Close Out Night
              </span>
              <h3 className="font-display font-extrabold text-base text-white mt-1">
                End Night &amp; Return to Pre-Open?
              </h3>
              <p className="text-xs text-purple-200/80 mt-1">
                Total Revenue: {formatPhpCurrency(nightTotalVolumePhp)} • Open Tabs:{' '}
                {activeBoothCount}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmCloseOut(false)}
                className="flex-1 py-2.5 rounded-xl bg-white/5 border border-purple-400/30 text-xs font-bold text-purple-100"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={endingDay}
                onClick={async () => {
                  setEndingDay(true);
                  try {
                    await onEndDay?.({
                      volumePhp: nightTotalVolumePhp,
                      activeBooths: activeBoothCount,
                    });
                    setConfirmCloseOut(false);
                    setDrawerSnap('peek');
                    setStageMode('volume');
                  } finally {
                    setEndingDay(false);
                  }
                }}
                className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-[#C8963E] via-[#E5B869] to-[#B8842E] text-[#140D04] font-display font-extrabold text-xs uppercase tracking-wider disabled:opacity-60"
              >
                {endingDay ? 'Closing…' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
