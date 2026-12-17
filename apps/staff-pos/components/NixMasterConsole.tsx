'use client';

import { useMemo, useRef, useState } from 'react';
import {
  FEATURE_FLAG_REGISTRY,
  formatPhpCurrency,
  useMultiTenantPlatform,
  type VenueRecord,
} from '@nix/database';

interface NixMasterConsoleProps {
  superAdminEmail: string;
  activeQrPassesCount: number;
  supabaseSyncStatus: string;
  onResetDemoSandbox: () => Promise<void>;
  onToast: (message: string, tone?: 'info' | 'success' | 'warn') => void;
}

type MasterDrawerTab = 'venues' | 'financials' | 'health';
type DrawerSnap = 'peek' | 'expanded';

const PEEK_VISIBLE_PX = 140;

export function NixMasterConsole({
  superAdminEmail,
  activeQrPassesCount,
  supabaseSyncStatus,
  onResetDemoSandbox,
  onToast,
}: NixMasterConsoleProps) {
  const [drawerSnap, setDrawerSnap] = useState<DrawerSnap>('peek');
  const [drawerTab, setDrawerTab] = useState<MasterDrawerTab>('venues');
  const [kpiIndex, setKpiIndex] = useState(0);
  const [selectedVenueId, setSelectedVenueId] = useState<string | null>(null);

  // Add Venue form state
  const [showAddVenue, setShowAddVenue] = useState(false);
  const [newVenueName, setNewVenueName] = useState('');
  const [newVenueCity, setNewVenueCity] = useState('Cebu City');
  const [newVenueOwnerEmail, setNewVenueOwnerEmail] = useState('');
  const [newVenueFeePct, setNewVenueFeePct] = useState('2.5');
  const [newVenueSetupFee, setNewVenueSetupFee] = useState('0');
  const [cloneFromDemo, setCloneFromDemo] = useState(true);
  const [creatingVenue, setCreatingVenue] = useState(false);

  // Per-venue inline action states
  const [confirmDeleteVenueId, setConfirmDeleteVenueId] = useState<string | null>(null);
  const [confirmResetLiveId, setConfirmResetLiveId] = useState<string | null>(null);
  const [recoveryEmailInput, setRecoveryEmailInput] = useState('');
  const [feePctInput, setFeePctInput] = useState('2.5');
  const [setupFeeInput, setSetupFeeInput] = useState('0');
  const [customFlagKey, setCustomFlagKey] = useState('');
  const [busyVenueId, setBusyVenueId] = useState<string | null>(null);
  const [resettingDemo, setResettingDemo] = useState(false);
  const [copiedUrlKey, setCopiedUrlKey] = useState<string | null>(null);

  const handleCopyVenueUrl = async (key: string, url: string, label: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrlKey(key);
      onToast?.(`Copied ${label}`);
      setTimeout(() => setCopiedUrlKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      onToast?.(`Copy failed — ${url}`);
    }
  };

  // Drawer drag gesture state (1:1 with GmCommandDeck)
  const [dragOffsetPx, setDragOffsetPx] = useState<number | null>(null);
  const dragStartRef = useRef<{
    pointerId: number;
    startY: number;
    startSnap: DrawerSnap;
    moved: boolean;
  } | null>(null);

  const {
    venues,
    ledger,
    platformLogs,
    realtimeStatus,
    platformSummary,
    toggleVenueFeatureFlag,
    updateVenueStatus,
    updateVenuePricing,
    deleteTenantVenue,
    createOrUpdateBlankTenantVenue,
    transferVenueOwnerEmail,
    resetLiveVenueState,
  } = useMultiTenantPlatform({ enabled: true });

  const visibleVenues = useMemo(
    () =>
      venues.filter(
        (v) => !(v.slug === 'interpol' && !v.owner_email && !v.is_demo)
      ),
    [venues]
  );

  const nonDemoVenues = useMemo(
    () => visibleVenues.filter((v) => !v.is_demo),
    [visibleVenues]
  );

  const selectedVenue: VenueRecord | null = useMemo(
    () => visibleVenues.find((v) => v.id === selectedVenueId) || null,
    [selectedVenueId, visibleVenues]
  );

  const kpiSlides = useMemo(
    () => [
      {
        id: 'total_earnings',
        eyebrow: 'NIX PLATFORM EARNINGS',
        value: formatPhpCurrency(platformSummary.totalPlatformEarningsPhp),
        sublabel: `${platformSummary.activeTenantsCount} ACTIVE LIVE VENUES`,
      },
      {
        id: 'fee_cuts',
        eyebrow: 'LIVE FEE CUTS EARNED',
        value: formatPhpCurrency(platformSummary.totalFeeCutPhp),
        sublabel: `ON ${formatPhpCurrency(platformSummary.totalGrossVolumePhp)} GROSS`,
      },
      {
        id: 'setup_fees',
        eyebrow: 'SETUP FEES COLLECTED',
        value: formatPhpCurrency(platformSummary.totalSetupFeesPhp),
        sublabel: `${platformSummary.totalTenantsCount} TOTAL LIVE TENANTS`,
      },
    ],
    [platformSummary]
  );

  const activeSlide = kpiSlides[kpiIndex] ?? kpiSlides[0];
  const recentErrorCount = platformLogs.filter((l) => l.level === 'error').length;
  const isSystemNominal = recentErrorCount === 0;

  // Drawer transform math (matches GmCommandDeck)
  const isDragging = dragOffsetPx !== null;
  const drawerTransform = isDragging
    ? drawerSnap === 'expanded'
      ? `translate3d(0, ${Math.max(0, dragOffsetPx)}px, 0)`
      : `translate3d(0, calc(100% - ${PEEK_VISIBLE_PX}px + ${Math.min(0, dragOffsetPx)}px), 0)`
    : drawerSnap === 'expanded'
      ? 'translate3d(0, 0%, 0)'
      : `translate3d(0, calc(100% - ${PEEK_VISIBLE_PX}px), 0)`;

  const handleDrawerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-no-drawer-drag="true"]')) return;
    dragStartRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startSnap: drawerSnap,
      moved: false,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic capture failures
    }
  };

  const handleDrawerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStartRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dy = e.clientY - drag.startY;
    if (Math.abs(dy) > 6) drag.moved = true;
    setDragOffsetPx(dy);
  };

  const handleDrawerPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStartRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dy = e.clientY - drag.startY;
    if (drag.moved) {
      if (drag.startSnap === 'peek' && dy < -48) {
        setDrawerSnap('expanded');
      } else if (drag.startSnap === 'expanded' && dy > 48) {
        setDrawerSnap('peek');
      }
    }
    dragStartRef.current = null;
    setDragOffsetPx(null);
  };

  const handleDrawerHandleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-no-drawer-drag="true"]')) return;
    setDrawerSnap((prev) => (prev === 'peek' ? 'expanded' : 'peek'));
  };

  const callAdminApi = async (
    venueId: string,
    payload: Record<string, unknown>,
    successMsg: string
  ) => {
    setBusyVenueId(venueId);
    try {
      const res = await fetch('/api/admin/tenants', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actorEmail: superAdminEmail, venueId, ...payload }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || data.ok === false) {
        onToast(data.error || 'Admin action failed.', 'warn');
        return false;
      }
      onToast(successMsg, 'success');
      return true;
    } catch {
      onToast('Network error contacting tenant admin API.', 'warn');
      return false;
    } finally {
      setBusyVenueId(null);
    }
  };

  const selectVenue = (venue: VenueRecord) => {
    if (selectedVenueId === venue.id) {
      setSelectedVenueId(null);
      return;
    }
    setSelectedVenueId(venue.id);
    setRecoveryEmailInput(venue.owner_email || '');
    setFeePctInput((venue.fee_rate_bps / 100).toFixed(2));
    setSetupFeeInput(String(venue.setup_fee_php || 0));
    setConfirmDeleteVenueId(null);
    setConfirmResetLiveId(null);
  };

  const handleCreateVenue = async () => {
    const cleanName = newVenueName.trim();
    if (!cleanName || creatingVenue) return;
    setCreatingVenue(true);
    try {
      const cleanSlug =
        cleanName
          .toLowerCase()
          .replace(/[^a-z0-9-]+/g, '-')
          .replace(/(^-|-$)/g, '') || `venue-${Date.now().toString(36)}`;
      const bps = Math.round((parseFloat(newVenueFeePct) || 2.5) * 100);
      const setup = Math.max(0, parseFloat(newVenueSetupFee) || 0);

      const created = await createOrUpdateBlankTenantVenue({
        ownerEmail: newVenueOwnerEmail.trim().toLowerCase(),
        name: cleanName,
        slug: cleanSlug,
        city: newVenueCity.trim() || 'Cebu City',
        timezone: 'Asia/Manila',
        logoUrl: null,
        onboardingCompleted: true,
      });

      await updateVenuePricing(created.id, bps, setup);

      await callAdminApi(
        created.id,
        {
          action: 'create_venue',
          name: cleanName,
          city: newVenueCity.trim() || 'Cebu City',
          newOwnerEmail: newVenueOwnerEmail.trim().toLowerCase() || undefined,
          feeRateBps: bps,
          setupFeePhp: setup,
          cloneFromDemo,
        },
        `${cleanName} provisioned`
      );

      setNewVenueName('');
      setNewVenueOwnerEmail('');
      setShowAddVenue(false);
      setSelectedVenueId(created.id);
    } finally {
      setCreatingVenue(false);
    }
  };

  const isDrawerBodyVisible = drawerSnap === 'expanded' || isDragging;

  return (
    <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* =================================================================== */}
      {/* LAYER 1: HERO STAGE (1:1 OWNER APP KPI ORB)                         */}
      {/* =================================================================== */}
      <div
        className="relative flex-1 flex flex-col items-center justify-center px-6 text-center"
        style={{ paddingBottom: `${PEEK_VISIBLE_PX + 12}px` }}
      >
        {/* Ambient radial glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
          style={{ paddingBottom: `${PEEK_VISIBLE_PX}px` }}
        >
          <div className="w-72 h-72 rounded-full bg-amber-500/12 blur-[70px]" />
        </div>

        {/* Hero KPI Orb */}
        <button
          type="button"
          onClick={() => setKpiIndex((i) => (i + 1) % kpiSlides.length)}
          className="relative w-52 h-52 rounded-full overflow-hidden flex flex-col items-center justify-center px-5 bg-gradient-to-b from-amber-400 via-amber-500 to-amber-700 border border-amber-200/55 shadow-[inset_0_2px_18px_rgba(255,255,255,0.45),0_0_54px_rgba(245,158,11,0.38)] hover:brightness-105 active:scale-95 transition-all cursor-pointer"
        >
          <span className="text-[9.5px] font-extrabold uppercase tracking-[0.18em] text-[#140D04]/80">
            {activeSlide.eyebrow}
          </span>
          <span className="font-display font-extrabold text-2xl text-[#140D04] tabular-nums mt-1">
            {activeSlide.value}
          </span>
          <span className="text-[9px] font-extrabold uppercase tracking-[0.14em] text-[#140D04]/75 mt-1">
            {activeSlide.sublabel}
          </span>
          <span className="text-[8.5px] font-bold uppercase tracking-widest text-[#140D04]/55 mt-2">
            Tap to cycle KPI
          </span>
        </button>

        {/* Quiet Quick-Jump Stage Pill */}
        <button
          type="button"
          onClick={() => {
            setDrawerTab('venues');
            setDrawerSnap('expanded');
          }}
          className="mt-4 inline-flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-lg bg-white/[0.06] hover:bg-amber-500/15 active:scale-95 border border-amber-300/30 text-[11px] font-bold tracking-wide text-amber-100/90 shadow-[0_6px_22px_rgba(0,0,0,0.45)] transition-all cursor-pointer"
        >
          <span>Manage {visibleVenues.length} Venues</span>
        </button>
      </div>

      {/* =================================================================== */}
      {/* LAYER 2: GRAB-STYLE BOTTOM DRAWER (PLATFORM HEALTH <-> EXPANDED)    */}
      {/* =================================================================== */}
      <div
        style={{ transform: drawerTransform }}
        className={`absolute inset-x-0 top-1 bottom-0 z-20 flex flex-col rounded-t-[28px] bg-gradient-to-b from-[#1a0f33] via-plum to-midnight border-t border-x border-amber-300/30 shadow-[0_-18px_52px_rgba(0,0,0,0.85),0_-2px_28px_rgba(245,158,11,0.14)] overflow-hidden ${
          isDragging
            ? 'transition-none'
            : 'transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]'
        }`}
      >
        {/* ALWAYS-VISIBLE GRAB HANDLE + AT-A-GLANCE PLATFORM HEALTH STRIP */}
        <div
          role="region"
          aria-label="Master platform health and venues drawer"
          onPointerDown={handleDrawerPointerDown}
          onPointerMove={handleDrawerPointerMove}
          onPointerUp={handleDrawerPointerEnd}
          onPointerCancel={handleDrawerPointerEnd}
          onClick={handleDrawerHandleClick}
          style={{ touchAction: 'none', userSelect: 'none' }}
          className="shrink-0 pt-2.5 pb-3.5 cursor-grab active:cursor-grabbing select-none"
        >
          <div className="flex justify-center pb-2">
            <span className="w-10 h-1 rounded-full bg-amber-300/40" aria-hidden="true" />
          </div>

          <div className="px-4 flex items-center justify-between gap-2 mb-2">
            <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-purple-200/80">
              Platform Health
            </span>
            <span className="text-[9.5px] font-bold text-amber-300/80">
              {drawerSnap === 'peek' ? 'Tap or drag up' : 'Tap to collapse'}
            </span>
          </div>

          {/* 3-Column Platform Health Preview Strip */}
          <div className="px-4 grid grid-cols-3 gap-2 tabular-nums">
            <div className="px-2.5 py-2 rounded-xl bg-white/[0.045] border border-purple-400/20">
              <span className="text-[8.5px] font-bold uppercase tracking-wider text-purple-300/75 block">
                Active Venues
              </span>
              <span className="font-display font-extrabold text-xs text-white mt-0.5 block">
                {platformSummary.activeTenantsCount} Live / {visibleVenues.length} Total
              </span>
            </div>

            <div className="px-2.5 py-2 rounded-xl bg-white/[0.045] border border-purple-400/20">
              <span className="text-[8.5px] font-bold uppercase tracking-wider text-purple-300/75 block">
                Live Status
              </span>
              <span className="inline-flex items-center gap-1.5 font-display font-extrabold text-xs text-white mt-0.5">
                <span
                  className={`w-2 h-2 rounded-full ${
                    realtimeStatus === 'connected'
                      ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]'
                      : realtimeStatus === 'connecting'
                        ? 'bg-amber-400 animate-pulse'
                        : 'bg-purple-400'
                  }`}
                />
                <span>
                  {realtimeStatus === 'connected'
                    ? 'LIVE'
                    : realtimeStatus === 'connecting'
                      ? 'SYNC'
                      : supabaseSyncStatus.toUpperCase()}
                </span>
              </span>
            </div>

            <div className="px-2.5 py-2 rounded-xl bg-white/[0.045] border border-purple-400/20">
              <span className="text-[8.5px] font-bold uppercase tracking-wider text-purple-300/75 block">
                System
              </span>
              <span
                className={`font-display font-extrabold text-xs mt-0.5 block ${
                  isSystemNominal ? 'text-emerald-300' : 'text-amber-300'
                }`}
              >
                {isSystemNominal ? 'NOMINAL' : `${recentErrorCount} Alerts`}
              </span>
            </div>
          </div>
        </div>

        {/* ================================================================= */}
        {/* EXPANDED DRAWER BODY                                              */}
        {/* ================================================================= */}
        <div
          aria-hidden={!isDrawerBodyVisible}
          className={`relative flex-1 min-h-0 flex flex-col bg-midnight/45 overflow-hidden transition-opacity duration-200 ${
            isDrawerBodyVisible
              ? 'opacity-100 pointer-events-auto'
              : 'opacity-0 pointer-events-none'
          }`}
        >
          {/* Drawer Tab Switcher */}
          <div className="shrink-0 px-4 pt-1 pb-2.5">
            <div className="grid grid-cols-3 p-1 rounded-xl bg-midnight/90 border border-purple-500/20">
              {(
                [
                  { id: 'venues', label: 'Venues' },
                  { id: 'financials', label: 'Financials' },
                  { id: 'health', label: 'Health & Logs' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setDrawerTab(t.id)}
                  className={`py-1.5 px-2 rounded-lg text-[11px] font-display font-bold transition-all cursor-pointer ${
                    drawerTab === t.id
                      ? 'bg-gradient-to-r from-amber-500/90 to-amber-400 text-midnight shadow-[0_2px_12px_rgba(245,158,11,0.35)]'
                      : 'text-purple-200/75 hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* --------------------------------------------------------------- */}
          {/* TAB 1: VENUES & MANAGEMENT ACTIONS                              */}
          {/* --------------------------------------------------------------- */}
          {drawerTab === 'venues' && (
            <div className="flex-1 min-h-0 overflow-y-auto thin-scroll px-4 pb-6 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-amber-300">
                  Controlled Venues ({visibleVenues.length})
                </span>
                <button
                  type="button"
                  onClick={() => setShowAddVenue((prev) => !prev)}
                  className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-[10px] font-extrabold uppercase tracking-wider text-amber-200 cursor-pointer"
                >
                  {showAddVenue ? 'Close' : '+ Add Venue'}
                </button>
              </div>

              {/* + ADD VENUE FORM */}
              {showAddVenue && (
                <div className="p-3 rounded-xl bg-[#120A24] border border-amber-400/35 space-y-2">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300 block">
                    Provision New Live Venue
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={newVenueName}
                      onChange={(e) => setNewVenueName(e.target.value)}
                      placeholder="Venue Name"
                      className="px-2.5 py-1.5 rounded-lg bg-[#080412] border border-purple-400/30 text-xs text-white"
                    />
                    <input
                      type="text"
                      value={newVenueCity}
                      onChange={(e) => setNewVenueCity(e.target.value)}
                      placeholder="City"
                      className="px-2.5 py-1.5 rounded-lg bg-[#080412] border border-purple-400/30 text-xs text-white"
                    />
                  </div>
                  <input
                    type="email"
                    value={newVenueOwnerEmail}
                    onChange={(e) => setNewVenueOwnerEmail(e.target.value)}
                    placeholder="Owner Google Email (optional)"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#080412] border border-purple-400/30 text-xs text-white"
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="number"
                      step="0.1"
                      value={newVenueFeePct}
                      onChange={(e) => setNewVenueFeePct(e.target.value)}
                      placeholder="Fee Cut %"
                      className="px-2.5 py-1.5 rounded-lg bg-[#080412] border border-purple-400/30 text-xs text-white tabular-nums"
                    />
                    <input
                      type="number"
                      value={newVenueSetupFee}
                      onChange={(e) => setNewVenueSetupFee(e.target.value)}
                      placeholder="Setup Fee ₱"
                      className="px-2.5 py-1.5 rounded-lg bg-[#080412] border border-purple-400/30 text-xs text-white tabular-nums"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-[11px] text-purple-200/85 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cloneFromDemo}
                      onChange={(e) => setCloneFromDemo(e.target.checked)}
                      className="accent-amber-400"
                    />
                    <span>Clone Interpol VIP floorplan layout</span>
                  </label>
                  <button
                    type="button"
                    disabled={!newVenueName.trim() || creatingVenue}
                    onClick={() => void handleCreateVenue()}
                    className="w-full py-2 rounded-lg bg-gradient-to-r from-amber-500 to-amber-400 text-[#140D04] text-xs font-extrabold uppercase tracking-wider cursor-pointer disabled:opacity-50"
                  >
                    {creatingVenue ? 'Provisioning…' : 'Create Live Venue'}
                  </button>
                </div>
              )}

              {/* VENUE LIST */}
              <div className="space-y-2">
                {visibleVenues.map((venue) => {
                  const isSelected = selectedVenue?.id === venue.id;
                  const isBusy = busyVenueId === venue.id;
                  const isInterpolLive = venue.slug === 'interpol-live';

                  const statusBadge = venue.is_demo
                    ? { label: 'DEMO', cls: 'bg-[#E5B869]/20 border-[#E5B869]/50 text-[#F7DC9E]' }
                    : venue.status === 'suspended'
                      ? { label: 'SUSPENDED', cls: 'bg-amber-500/20 border-amber-400/45 text-amber-200' }
                      : venue.status === 'revoked'
                        ? { label: 'REVOKED', cls: 'bg-rose-500/20 border-rose-400/45 text-rose-200' }
                        : { label: 'LIVE', cls: 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200' };

                  const flagKeys = Array.from(
                    new Set([
                      ...FEATURE_FLAG_REGISTRY.map((f) => f.key),
                      ...Object.keys(venue.feature_flags || {}),
                    ])
                  );

                  return (
                    <div
                      key={venue.id}
                      className={`rounded-xl border transition-all ${
                        isSelected
                          ? 'bg-[#16112B] border-amber-400/55 shadow-[0_0_24px_rgba(245,158,11,0.12)]'
                          : 'bg-white/[0.035] border-purple-400/20 hover:border-purple-400/40'
                      }`}
                    >
                      {/* Venue Row Trigger */}
                      <button
                        type="button"
                        onClick={() => selectVenue(venue)}
                        className="w-full p-3 text-left flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-display font-extrabold text-xs text-white truncate">
                              {venue.name}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[8.5px] font-extrabold uppercase tracking-wider ${statusBadge.cls}`}
                            >
                              {statusBadge.label}
                            </span>
                          </div>
                          <p className="text-[10px] text-purple-200/70 truncate mt-0.5">
                            /{venue.slug} • {venue.owner_email || (venue.is_demo ? 'Demo Sandbox' : 'Unassigned Owner')}
                          </p>
                        </div>
                        <span className="text-xs text-purple-300/70 shrink-0">
                          {isSelected ? '▾' : '▸'}
                        </span>
                      </button>

                      {/* EXPANDED VENUE MANAGEMENT ACTIONS */}
                      {isSelected && (
                        <div className="px-3 pb-3 pt-2 border-t border-white/10 space-y-3">
                          {/* Primary Lifecycle Actions */}
                          {!venue.is_demo && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {venue.status === 'active' ? (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={async () => {
                                    await updateVenueStatus(venue.id, 'suspended');
                                    void callAdminApi(
                                      venue.id,
                                      { action: 'set_status', status: 'suspended' },
                                      `${venue.name} suspended`
                                    );
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-[10px] font-extrabold text-amber-200 cursor-pointer"
                                >
                                  Suspend
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={async () => {
                                    await updateVenueStatus(venue.id, 'active');
                                    void callAdminApi(
                                      venue.id,
                                      { action: 'set_status', status: 'active' },
                                      `${venue.name} reactivated`
                                    );
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-[10px] font-extrabold text-emerald-200 cursor-pointer"
                                >
                                  Reactivate
                                </button>
                              )}

                              {confirmDeleteVenueId === venue.id ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={async () => {
                                      await deleteTenantVenue(venue.id);
                                      await callAdminApi(
                                        venue.id,
                                        { action: 'delete_tenant' },
                                        `Deleted ${venue.name}`
                                      );
                                      setSelectedVenueId(null);
                                      setConfirmDeleteVenueId(null);
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-[10px] font-extrabold cursor-pointer"
                                  >
                                    Confirm Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteVenueId(null)}
                                    className="px-2 py-1.5 rounded-lg bg-white/10 text-[10px] text-purple-200 cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteVenueId(venue.id)}
                                  className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-[10px] font-extrabold text-rose-200 cursor-pointer"
                                >
                                  Delete
                                </button>
                              )}
                            </div>
                          )}

                          {/* INTERPOL LIVE TEST RESET BUTTON (MASTER ONLY) */}
                          {isInterpolLive && (
                            <div className="p-2.5 rounded-lg bg-[#1A1309] border border-[#E5B869]/45 flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#F7DC9E] block">
                                  Interpol Live Test Reset
                                </span>
                                <span className="text-[10px] text-[#C8B99E]">
                                  Wipe test bookings, orders &amp; shifts back to ₱0.
                                </span>
                              </div>
                              {confirmResetLiveId === venue.id ? (
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={async () => {
                                      resetLiveVenueState(venue.id);
                                      await callAdminApi(
                                        venue.id,
                                        { action: 'reset_live_venue' },
                                        'Interpol Live wiped to ₱0 clean slate'
                                      );
                                      setConfirmResetLiveId(null);
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg bg-[#E5B869] text-[#140D04] text-[10px] font-extrabold cursor-pointer"
                                  >
                                    Confirm ₱0 Reset
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmResetLiveId(null)}
                                    className="px-2 py-1.5 rounded-lg bg-white/10 text-[10px] text-purple-200 cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmResetLiveId(venue.id)}
                                  className="shrink-0 px-2.5 py-1.5 rounded-lg bg-[#E5B869]/20 hover:bg-[#E5B869]/35 border border-[#E5B869]/55 text-[10px] font-extrabold text-[#F7DC9E] cursor-pointer"
                                >
                                  Reset Live Venue
                                </button>
                              )}
                            </div>
                          )}

                          {/* COPYABLE VENUE SURFACE URLS */}
                          <div className="space-y-1.5 pt-1 border-t border-white/10">
                            <span className="text-[9.5px] font-extrabold uppercase tracking-wider text-purple-300/80 block">
                              Venue Surface URLs
                            </span>
                            {(() => {
                              const guestBase = (
                                process.env.NEXT_PUBLIC_GUEST_APP_URL || ''
                              ).replace(/\/$/, '');
                              const barBase = (
                                process.env.NEXT_PUBLIC_BAR_APP_URL || ''
                              ).replace(/\/$/, '');
                              const posBase =
                                typeof window !== 'undefined' ? window.location.origin : '';
                              const guestUrl = guestBase
                                ? `${guestBase}/book/${venue.slug}`
                                : `/book/${venue.slug}`;
                              const barUrl = barBase
                                ? `${barBase}/${venue.slug}`
                                : `/${venue.slug} (Bar App)`;
                              const posUrl = posBase
                                ? `${posBase}/?venue=${venue.slug}`
                                : `/?venue=${venue.slug}`;
                              const links = [
                                {
                                  key: `${venue.id}-guest`,
                                  label: 'Guest Booking',
                                  url: guestUrl,
                                  copyValue: guestBase
                                    ? `${guestBase}/book/${venue.slug}`
                                    : `/book/${venue.slug}`,
                                },
                                {
                                  key: `${venue.id}-bar`,
                                  label: 'Bar Dispatch',
                                  url: barUrl,
                                  copyValue: barBase
                                    ? `${barBase}/${venue.slug}`
                                    : `/${venue.slug}`,
                                },
                                {
                                  key: `${venue.id}-pos`,
                                  label: 'Staff / Owner POS',
                                  url: posUrl,
                                  copyValue: posUrl,
                                },
                              ];
                              return (
                                <div className="space-y-1">
                                  {links.map((item) => (
                                    <div
                                      key={item.key}
                                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#080412] border border-purple-400/20"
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
                                        onClick={() =>
                                          void handleCopyVenueUrl(
                                            item.key,
                                            item.copyValue,
                                            `${item.label} URL`
                                          )
                                        }
                                        className="shrink-0 px-2.5 py-1 rounded-md bg-purple-600/35 hover:bg-purple-600/55 border border-purple-400/40 text-[10px] font-extrabold text-white cursor-pointer"
                                      >
                                        {copiedUrlKey === item.key ? 'Copied ✓' : 'Copy'}
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              );
                            })()}
                          </div>

                          {/* DYNAMIC FEATURE FLAGS */}
                          <div className="space-y-1.5">
                            <span className="text-[9.5px] font-extrabold uppercase tracking-wider text-purple-300/80 block">
                              Feature Flags
                            </span>
                            <div className="grid grid-cols-2 gap-1.5">
                              {flagKeys.map((key) => {
                                const def = FEATURE_FLAG_REGISTRY.find((f) => f.key === key);
                                const enabled = Boolean(venue.feature_flags?.[key]);
                                return (
                                  <button
                                    key={key}
                                    type="button"
                                    disabled={isBusy}
                                    onClick={async () => {
                                      await toggleVenueFeatureFlag(venue.id, key);
                                      const nextFlags = {
                                        ...venue.feature_flags,
                                        [key]: !enabled,
                                      };
                                      void callAdminApi(
                                        venue.id,
                                        { action: 'toggle_flag', featureFlags: nextFlags },
                                        `${venue.name}: ${def?.label || key} ${!enabled ? 'ON' : 'OFF'}`
                                      );
                                    }}
                                    className={`px-2.5 py-1.5 rounded-lg border text-[10px] font-bold flex items-center justify-between cursor-pointer ${
                                      enabled
                                        ? 'bg-purple-600/25 border-purple-400/45 text-white'
                                        : 'bg-black/30 border-white/10 text-purple-300/55'
                                    }`}
                                  >
                                    <span className="truncate">{def?.label || key}</span>
                                    <span className={enabled ? 'text-emerald-300' : 'text-rose-300/70'}>
                                      {enabled ? 'ON' : 'OFF'}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                            {/* Add custom extensible flag */}
                            <div className="flex items-center gap-1.5 pt-0.5">
                              <input
                                type="text"
                                value={customFlagKey}
                                onChange={(e) => setCustomFlagKey(e.target.value)}
                                placeholder="Add custom flag key (e.g. vip_waitlist)"
                                className="flex-1 px-2 py-1 rounded-lg bg-[#080412] border border-purple-400/25 text-[10.5px] text-white"
                              />
                              <button
                                type="button"
                                disabled={!customFlagKey.trim() || isBusy}
                                onClick={async () => {
                                  const cleanKey = customFlagKey
                                    .trim()
                                    .toLowerCase()
                                    .replace(/[^a-z0-9_]+/g, '_');
                                  if (!cleanKey) return;
                                  await toggleVenueFeatureFlag(venue.id, cleanKey);
                                  const nextFlags = {
                                    ...venue.feature_flags,
                                    [cleanKey]: true,
                                  };
                                  void callAdminApi(
                                    venue.id,
                                    { action: 'toggle_flag', featureFlags: nextFlags },
                                    `Added flag ${cleanKey}`
                                  );
                                  setCustomFlagKey('');
                                }}
                                className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[10px] font-bold text-purple-100 cursor-pointer disabled:opacity-40"
                              >
                                + Flag
                              </button>
                            </div>
                          </div>

                          {/* RE-AUTHENTICATION & OWNER EMAIL RECOVERY */}
                          {!venue.is_demo && (
                            <div className="space-y-1.5 pt-1 border-t border-white/10">
                              <span className="text-[9.5px] font-extrabold uppercase tracking-wider text-purple-300/80 block">
                                Owner Google Email Recovery &amp; Re-Auth
                              </span>
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="email"
                                  value={recoveryEmailInput}
                                  onChange={(e) => setRecoveryEmailInput(e.target.value)}
                                  placeholder="owner@gmail.com"
                                  className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#080412] border border-purple-400/30 text-[11px] text-white"
                                />
                                <button
                                  type="button"
                                  disabled={!recoveryEmailInput.trim() || isBusy}
                                  onClick={async () => {
                                    const clean = recoveryEmailInput.trim().toLowerCase();
                                    await transferVenueOwnerEmail(venue.id, clean);
                                    void callAdminApi(
                                      venue.id,
                                      { action: 'transfer_owner', newOwnerEmail: clean },
                                      `Owner email set to ${clean}`
                                    );
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-amber-500 text-[#140D04] text-[10px] font-extrabold cursor-pointer disabled:opacity-45"
                                >
                                  Reassign
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void callAdminApi(
                                      venue.id,
                                      { action: 'force_reauth' },
                                      `Forced re-auth for ${venue.name}`
                                    )
                                  }
                                  className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-purple-400/30 text-[10px] font-bold text-purple-100 cursor-pointer"
                                >
                                  Re-Auth
                                </button>
                              </div>
                            </div>
                          )}

                          {/* PRICING (FEE CUT & SETUP FEE) */}
                          {!venue.is_demo && (
                            <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-white/10">
                              <div>
                                <span className="text-[8.5px] uppercase text-purple-300/75 block mb-0.5">
                                  Fee Cut %
                                </span>
                                <input
                                  type="number"
                                  step="0.1"
                                  min="0"
                                  max="50"
                                  value={feePctInput}
                                  onChange={(e) => setFeePctInput(e.target.value)}
                                  className="w-full px-2 py-1.5 rounded-lg bg-[#080412] border border-amber-400/30 text-[11px] text-white tabular-nums"
                                />
                              </div>
                              <div>
                                <span className="text-[8.5px] uppercase text-purple-300/75 block mb-0.5">
                                  Setup Fee ₱
                                </span>
                                <input
                                  type="number"
                                  min="0"
                                  value={setupFeeInput}
                                  onChange={(e) => setSetupFeeInput(e.target.value)}
                                  className="w-full px-2 py-1.5 rounded-lg bg-[#080412] border border-amber-400/30 text-[11px] text-white tabular-nums"
                                />
                              </div>
                              <div className="flex items-end">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={async () => {
                                    const bps = Math.round((parseFloat(feePctInput) || 0) * 100);
                                    const setup = Math.max(0, parseFloat(setupFeeInput) || 0);
                                    await updateVenuePricing(venue.id, bps, setup);
                                    void callAdminApi(
                                      venue.id,
                                      { action: 'update_pricing', feeRateBps: bps, setupFeePhp: setup },
                                      `Updated pricing for ${venue.name}`
                                    );
                                  }}
                                  className="w-full py-1.5 rounded-lg bg-purple-600/45 hover:bg-purple-600/65 border border-purple-400/45 text-[10px] font-extrabold text-white cursor-pointer"
                                >
                                  Save Fee
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* --------------------------------------------------------------- */}
          {/* TAB 2: FINANCIALS BREAKDOWN                                     */}
          {/* --------------------------------------------------------------- */}
          {drawerTab === 'financials' && (
            <div className="flex-1 min-h-0 overflow-y-auto thin-scroll px-4 pb-6 space-y-3">
              <div className="grid grid-cols-3 gap-2 tabular-nums">
                <div className="p-2.5 rounded-xl bg-white/[0.04] border border-purple-400/25">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-purple-300/75 block">
                    Fee Cuts
                  </span>
                  <span className="font-display font-extrabold text-sm text-white mt-0.5 block">
                    {formatPhpCurrency(platformSummary.totalFeeCutPhp)}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-white/[0.04] border border-purple-400/25">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-purple-300/75 block">
                    Setup Fees
                  </span>
                  <span className="font-display font-extrabold text-sm text-amber-300 mt-0.5 block">
                    {formatPhpCurrency(platformSummary.totalSetupFeesPhp)}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-white/[0.04] border border-purple-400/25">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-purple-300/75 block">
                    Gross Volume
                  </span>
                  <span className="font-display font-extrabold text-sm text-emerald-300 mt-0.5 block">
                    {formatPhpCurrency(platformSummary.totalGrossVolumePhp)}
                  </span>
                </div>
              </div>

              <div className="rounded-xl bg-white/[0.035] border border-purple-400/20 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-amber-300">
                    Per-Club Earnings Breakdown
                  </span>
                  <span className="text-[10px] font-bold text-purple-300/70">
                    {nonDemoVenues.length} Live Club{nonDemoVenues.length === 1 ? '' : 's'}
                  </span>
                </div>
                {nonDemoVenues.length === 0 ? (
                  <p className="text-xs text-purple-200/70 py-3 text-center">
                    No live clubs onboarded yet.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {nonDemoVenues.map((club) => {
                      const clubLedger = ledger.filter((e) => e.venue_id === club.id && !e.is_demo);
                      const clubFeeCut = clubLedger.reduce((s, e) => s + e.nix_fee_php, 0);
                      const clubTotal = clubFeeCut + (club.setup_fee_php || 0);
                      return (
                        <div
                          key={club.id}
                          className="px-3 py-2 rounded-lg bg-black/30 border border-white/10 flex items-center justify-between gap-2 text-xs tabular-nums"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-white truncate">{club.name}</p>
                            <p className="text-[10px] text-purple-300/75 truncate">
                              {(club.fee_rate_bps / 100).toFixed(2)}% cut • Setup{' '}
                              {formatPhpCurrency(club.setup_fee_php || 0)}
                            </p>
                          </div>
                          <span className="font-display font-extrabold text-amber-300 shrink-0">
                            {formatPhpCurrency(clubTotal)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* --------------------------------------------------------------- */}
          {/* TAB 3: HEALTH & LOGS                                            */}
          {/* --------------------------------------------------------------- */}
          {drawerTab === 'health' && (
            <div className="flex-1 min-h-0 overflow-y-auto thin-scroll px-4 pb-6 space-y-3">
              <div className="p-3 rounded-xl bg-[#161108]/90 border border-[#E5B869]/45 flex items-center justify-between gap-3">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#F7DC9E] block">
                    Interpol Demo Sandbox
                  </span>
                  <p className="text-[11px] text-[#C8B99E]">
                    Reset test tickets, tabs, and check-ins in interpol-cebu.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={resettingDemo}
                  onClick={async () => {
                    setResettingDemo(true);
                    try {
                      await onResetDemoSandbox();
                      onToast('Interpol Demo Sandbox reset cleanly.', 'success');
                    } finally {
                      setResettingDemo(false);
                    }
                  }}
                  className="shrink-0 px-3 py-2 rounded-lg bg-[#E5B869] hover:brightness-110 text-[#140D04] text-[10.5px] font-extrabold uppercase tracking-wider cursor-pointer disabled:opacity-60"
                >
                  {resettingDemo ? 'Resetting…' : 'Reset Demo'}
                </button>
              </div>

              <div className="rounded-xl bg-white/[0.035] border border-purple-400/20 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-amber-300">
                    Platform Log Feed ({activeQrPassesCount} Active QR)
                  </span>
                  <span className="text-[10px] text-purple-300/70 tabular-nums">
                    {platformLogs.length} events
                  </span>
                </div>

                {platformLogs.length === 0 ? (
                  <p className="text-xs text-emerald-300/85 py-3 text-center">
                    No recent client, API, or OAuth errors recorded.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {platformLogs.slice(0, 20).map((log) => (
                      <div
                        key={log.id}
                        className="p-2 rounded-lg bg-black/35 border border-white/10 text-[11px] space-y-0.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-[9px] font-extrabold uppercase tracking-wider ${
                              log.level === 'error'
                                ? 'text-rose-300'
                                : log.level === 'warn'
                                  ? 'text-amber-300'
                                  : 'text-emerald-300'
                            }`}
                          >
                            [{log.level}] {log.source}
                          </span>
                          <span className="text-[9px] text-purple-300/60 tabular-nums">
                            {new Date(log.created_at).toLocaleTimeString('en-PH', {
                              hour: 'numeric',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <p className="text-purple-100/90 break-words">{log.message}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
