'use client';

import { useEffect, useState } from 'react';
import { createNixSupabaseClient } from '@nix/database';
import { NixBrandLogo } from './NixBrandLogo';

export interface StaffMenuRosterEntry {
  id: string;
  name: string;
  role: string;
  clockedIn: boolean;
  clockedInAt: string | null;
  assignedTables: string[];
}

export interface StaffMenuTableSummary {
  id: string;
  code: string;
  zone?: string;
  minSpendPhp: number;
  status: string;
  spentPhp: number;
}

interface SecurityAlertRow {
  id: string;
  table_code: string;
  server_name: string;
  status: string;
  created_at: string;
}

export interface StaffMenuPageProps {
  open: boolean;
  onClose: () => void;
  brandMode: 'interpol' | 'nix';
  onToggleBrandMode: (mode: 'interpol' | 'nix') => void;
  isDemoVenue: boolean;
  venueId: string;
  venueName: string;
  venueSlug: string;
  venueLogoUrl?: string | null;
  feeRateBps?: number;
  staffName: string;
  staffRoleLabel: string;
  ownerUnlocked: boolean;
  isSuperAdmin: boolean;
  superAdminMode: 'master' | 'sandbox';
  supabaseSyncStatus: 'live_supabase' | 'local_demo' | 'offline' | 'table_missing';
  pendingOfflineCount: number;
  isOnline: boolean;
  simulateOffline: boolean;
  onToggleSimulateOffline: () => void;
  onFlushOfflineQueue: () => void;
  activeAttendance: {
    id: string;
    shortName: string;
    clockedIn: boolean;
    clockedInAt: string | null;
  } | null;
  activeAttendanceEligible: boolean;
  onClockIn: () => void;
  onClockOut: () => void;
  onOpenFloorMap: () => void;
  onOpenRoster: () => void;
  onOpenAttendance: () => void;
  onOpenZRead: () => void;
  onOpenTicketsLog: () => void;
  onOpenOwnerOps: () => void;
  onOpenTeamSettings: () => void;
  onOpenPromoters: () => void;
  onLockOwnerView: () => void;
  onUnlockOwnerView: () => void;
  onSwitchUser: () => void;
  onSignOut: () => void;
  showSignOut: boolean;
  resettingDemo: boolean;
  onResetDemo: () => void;
  staffPush: {
    isSubscribed: boolean;
    diagnostics: {
      isStandalone: boolean;
      permission: string;
      endpoint: string | null;
      endpointPreview: string;
      lastError: string | null;
    };
    sendTestPush: () => Promise<unknown>;
  };
  rosterEntries: StaffMenuRosterEntry[];
  tableSummaries: StaffMenuTableSummary[];
  nightVolumePhp: number;
  ticketCount: number;
  pendingCompCount: number;
  memberCount: number;
}

function formatPhp(value: number): string {
  return `₱${Math.round(value).toLocaleString('en-PH')}`;
}

function ChevronRight() {
  return (
    <svg
      className="w-4 h-4 shrink-0 text-purple-300/55"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 6l6 6-6 6" />
    </svg>
  );
}

export function StaffMenuPage({
  open,
  onClose,
  brandMode,
  onToggleBrandMode,
  isDemoVenue,
  venueId,
  venueName,
  venueSlug,
  venueLogoUrl,
  feeRateBps = 250,
  staffName,
  staffRoleLabel,
  ownerUnlocked,
  isSuperAdmin,
  superAdminMode,
  supabaseSyncStatus,
  pendingOfflineCount,
  isOnline,
  onToggleSimulateOffline,
  onFlushOfflineQueue,
  activeAttendance,
  activeAttendanceEligible,
  onClockIn,
  onClockOut,
  onOpenFloorMap,
  onOpenRoster,
  onOpenAttendance,
  onOpenZRead,
  onOpenTicketsLog,
  onOpenOwnerOps,
  onOpenTeamSettings,
  onOpenPromoters,
  onLockOwnerView,
  onUnlockOwnerView,
  onSwitchUser,
  onSignOut,
  showSignOut,
  resettingDemo,
  onResetDemo,
  staffPush,
  rosterEntries,
  tableSummaries,
  nightVolumePhp,
  ticketCount,
  pendingCompCount,
  memberCount,
}: StaffMenuPageProps) {
  const [expandedPanel, setExpandedPanel] = useState<
    null | 'roster' | 'night_summary' | 'tables' | 'payments' | 'sync_status' | 'security_log'
  >(null);
  const [securityAlerts, setSecurityAlerts] = useState<SecurityAlertRow[]>([]);
  const [securityLoading, setSecurityLoading] = useState(false);

  useEffect(() => {
    if (!open) {
      setExpandedPanel(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open || expandedPanel !== 'security_log') return;
    const supabase = createNixSupabaseClient();
    if (!supabase || !venueId) return;
    let cancelled = false;
    setSecurityLoading(true);
    void supabase
      .from('security_alerts')
      .select('id, table_code, server_name, status, created_at')
      .eq('venue_id', venueId)
      .order('created_at', { ascending: false })
      .limit(10)
      .then(({ data }) => {
        if (!cancelled) {
          setSecurityAlerts((data as SecurityAlertRow[] | null) ?? []);
          setSecurityLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, expandedPanel, venueId]);

  if (!open) return null;

  const isMasterConsole = isSuperAdmin && superAdminMode === 'master';
  const canSeeDebugTools = ownerUnlocked || isSuperAdmin;
  const syncLabel =
    supabaseSyncStatus === 'offline'
      ? `Offline • Cached (${pendingOfflineCount})`
      : supabaseSyncStatus === 'table_missing'
        ? 'Local Only • Table Missing'
        : supabaseSyncStatus === 'live_supabase'
          ? pendingOfflineCount > 0
            ? `LIVE • Queued (${pendingOfflineCount})`
            : 'LIVE • Supabase'
          : pendingOfflineCount > 0
            ? `Local • Queued (${pendingOfflineCount})`
            : 'LOCAL BRIDGE • Synced';

  const syncDotClass =
    supabaseSyncStatus === 'live_supabase' || supabaseSyncStatus === 'local_demo'
      ? 'bg-emerald-400'
      : supabaseSyncStatus === 'table_missing'
        ? 'bg-rose-400 animate-pulse'
        : 'bg-amber-400 animate-pulse';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Staff Menu"
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="fixed inset-0 z-[70] h-[100dvh] w-full bg-[#090512] bg-[radial-gradient(ellipse_90%_45%_at_50%_0%,rgba(126,34,206,0.32)_0%,rgba(76,29,149,0.14)_48%,transparent_82%)] flex flex-col items-center overflow-hidden"
    >
      <div className="w-full max-w-[430px] h-full flex flex-col pt-[max(env(safe-area-inset-top),12px)] pb-[max(env(safe-area-inset-bottom),12px)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
        {/* Top Bar with Active Brand Logo & Close */}
        <div className="relative shrink-0 px-4 pt-1 pb-3 flex items-center justify-between gap-3">
          <div className="w-9 h-9" aria-hidden="true" />
          <div className="flex flex-col items-center justify-center text-center min-w-0">
            {brandMode === 'nix' ? (
              <NixBrandLogo variant="header" className="h-14 sm:h-16 w-auto" />
            ) : isDemoVenue ? (
              <img
                src="/interpol-logo.png"
                alt="Interpol"
                className="w-36 sm:w-40 h-auto object-contain drop-shadow-[0_2px_12px_rgba(7,4,15,0.95)]"
              />
            ) : venueLogoUrl ? (
              <img
                src={venueLogoUrl}
                alt={venueName}
                className="max-h-9 max-w-[160px] w-auto object-contain"
              />
            ) : (
              <span className="font-display font-extrabold text-2xl tracking-[0.26em] uppercase text-white">
                {venueName}
              </span>
            )}
            <span className="text-[10.5px] font-semibold text-purple-200/80 mt-0.5 truncate max-w-[240px]">
              {staffName} • {staffRoleLabel}
            </span>
          </div>

          <button
            type="button"
            aria-label="Close menu"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/10 border border-purple-400/25 flex items-center justify-center text-purple-100 active:scale-95 transition-all"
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

        {/* Scrollable Menu Cards */}
        <div
          style={{ WebkitOverflowScrolling: 'touch' }}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y thin-scroll px-4 pb-3 space-y-3.5"
        >
          {/* SECTION 1: CORE CONTROLS (Visible to all roles) */}
          {!isMasterConsole && (
            <section className="rounded-2xl bg-gradient-to-b from-[#170e2c]/95 to-[#0f081e]/95 border border-purple-400/25 shadow-[0_12px_32px_rgba(0,0,0,0.45)] overflow-hidden divide-y divide-purple-500/15">
              <div className="px-4 py-2.5">
                <span className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-purple-300/75">
                  Core Controls
                </span>
              </div>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenFloorMap();
                }}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.04] active:bg-white/[0.07] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <svg
                    className="w-4 h-4 shrink-0 text-amber-300/90"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7"
                    />
                  </svg>
                  <span className="text-[13px] font-bold text-white truncate">Floor Map</span>
                </div>
                <ChevronRight />
              </button>

              <div>
                <button
                  type="button"
                  onClick={() => {
                    if (ownerUnlocked) {
                      onClose();
                      onOpenRoster();
                    } else {
                      setExpandedPanel((p) => (p === 'roster' ? null : 'roster'));
                    }
                  }}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.04] active:bg-white/[0.07] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <svg
                      className="w-4 h-4 shrink-0 text-purple-300/90"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"
                      />
                    </svg>
                    <span className="text-[13px] font-bold text-white truncate">
                      On-Shift Roster / Staff
                    </span>
                  </div>
                  <ChevronRight />
                </button>
                {expandedPanel === 'roster' && !ownerUnlocked && (
                  <div className="px-4 pb-3 space-y-1.5">
                    <p className="text-[10.5px] font-semibold text-purple-300/75">
                      {rosterEntries.filter((r) => r.clockedIn).length} of {rosterEntries.length} on
                      shift
                    </p>
                    {rosterEntries.map((entry) => (
                      <div
                        key={entry.id}
                        className="px-3 py-2 rounded-xl bg-black/30 border border-purple-500/20 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <span className="block text-xs font-bold text-white truncate">
                            {entry.name}
                          </span>
                          <span className="block text-[10px] text-purple-300/70 truncate">
                            {entry.role}
                            {entry.assignedTables.length > 0
                              ? ` • ${entry.assignedTables.join(', ')}`
                              : ' • Unassigned'}
                          </span>
                        </div>
                        <span
                          className={`shrink-0 px-2 py-0.5 rounded-full text-[9.5px] font-extrabold border ${
                            entry.clockedIn
                              ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                              : 'bg-white/5 border-white/15 text-purple-300/60'
                          }`}
                        >
                          {entry.clockedIn ? 'On Shift' : 'Off Shift'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {activeAttendance && activeAttendanceEligible && (
                <button
                  type="button"
                  onClick={() => {
                    if (activeAttendance.clockedIn) {
                      onClockOut();
                    } else {
                      onClockIn();
                    }
                  }}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.04] active:bg-white/[0.07] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <svg
                      className="w-4 h-4 shrink-0 text-emerald-300/90"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                    </svg>
                    <span className="text-[13px] font-bold text-white truncate">
                      Clock In / Out
                    </span>
                  </div>
                  <span
                    className={`shrink-0 px-2.5 py-0.5 rounded-full border text-[10px] font-extrabold ${
                      activeAttendance.clockedIn
                        ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                        : 'bg-amber-500/20 border-amber-400/50 text-amber-100'
                    }`}
                  >
                    {activeAttendance.clockedIn ? 'On Shift' : 'Clock In'}
                  </span>
                </button>
              )}

              {!ownerUnlocked && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onUnlockOwnerView();
                  }}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-amber-500/10 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <svg
                      className="w-4 h-4 shrink-0 text-amber-300"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                      />
                    </svg>
                    <span className="text-[13px] font-bold text-amber-200 truncate">
                      Unlock Owner / GM View
                    </span>
                  </div>
                  <ChevronRight />
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSwitchUser();
                }}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.04] active:bg-white/[0.07] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <svg
                    className="w-4 h-4 shrink-0 text-purple-300/90"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
                    />
                  </svg>
                  <span className="text-[13px] font-bold text-white truncate">
                    Switch User / Sign Out
                  </span>
                </div>
                <ChevronRight />
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAttendance();
                }}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.04] active:bg-white/[0.07] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <svg
                    className="w-4 h-4 shrink-0 text-emerald-300/90"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
                    />
                  </svg>
                  <span className="text-[13px] font-bold text-white truncate">
                    Shift &amp; Attendance
                  </span>
                </div>
                <ChevronRight />
              </button>

              {showSignOut && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onSignOut();
                  }}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-rose-500/10 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <svg
                      className="w-4 h-4 shrink-0 text-rose-300"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15m3 0l3-3m0 0l-3-3m3 3H9"
                      />
                    </svg>
                    <span className="text-[13px] font-bold text-rose-200 truncate">
                      Sign Out (OAuth)
                    </span>
                  </div>
                  <ChevronRight />
                </button>
              )}
            </section>
          )}

          {/* SECTION 2: OWNER / GM MANAGEMENT (Role-gated to Owner / GM only) */}
          {!isMasterConsole && ownerUnlocked && (
            <section className="rounded-2xl bg-gradient-to-b from-[#1f160c]/95 to-[#120b1d]/95 border border-amber-400/30 shadow-[0_12px_32px_rgba(0,0,0,0.45)] overflow-hidden divide-y divide-amber-400/15">
              <div className="px-4 py-2.5 flex items-center justify-between">
                <span className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-amber-300/85">
                  Owner / GM Management
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onLockOwnerView();
                  }}
                  className="text-[10px] font-bold text-amber-200/80 hover:text-amber-100"
                >
                  Lock View
                </button>
              </div>

              {/* Night Summary / Reports */}
              <div>
                <button
                  type="button"
                  onClick={() =>
                    setExpandedPanel((p) => (p === 'night_summary' ? null : 'night_summary'))
                  }
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-amber-500/10 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <svg
                      className="w-4 h-4 shrink-0 text-amber-300"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
                      />
                    </svg>
                    <span className="text-[13px] font-bold text-amber-100 truncate">
                      Night Summary / Reports
                    </span>
                  </div>
                  <ChevronRight />
                </button>
                {expandedPanel === 'night_summary' && (
                  <div className="px-4 pb-3 space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <div className="p-2.5 rounded-xl bg-black/35 border border-amber-400/20">
                        <span className="block text-[9.5px] uppercase tracking-wider text-amber-200/70">
                          Night Volume
                        </span>
                        <span className="block text-sm font-extrabold text-white tabular-nums mt-0.5">
                          {formatPhp(nightVolumePhp)}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-black/35 border border-amber-400/20">
                        <span className="block text-[9.5px] uppercase tracking-wider text-amber-200/70">
                          Drink Tickets
                        </span>
                        <span className="block text-sm font-extrabold text-white tabular-nums mt-0.5">
                          {ticketCount}
                        </span>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenZRead();
                        }}
                        className="flex-1 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-xs font-extrabold text-amber-100"
                      >
                        Shift Z-Read
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenTicketsLog();
                        }}
                        className="flex-1 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-purple-400/30 text-xs font-bold text-purple-100"
                      >
                        Live Tickets Log
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Tables & Minimums */}
              <div>
                <button
                  type="button"
                  onClick={() => setExpandedPanel((p) => (p === 'tables' ? null : 'tables'))}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-amber-500/10 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <svg
                      className="w-4 h-4 shrink-0 text-amber-300"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M4 6h16M4 10h16M4 14h16M4 18h16"
                      />
                    </svg>
                    <span className="text-[13px] font-bold text-amber-100 truncate">
                      Tables &amp; Minimums
                    </span>
                  </div>
                  <ChevronRight />
                </button>
                {expandedPanel === 'tables' && (
                  <div className="px-4 pb-3 space-y-2">
                    <div className="max-h-40 overflow-y-auto thin-scroll space-y-1.5">
                      {tableSummaries.map((t) => (
                        <div
                          key={t.id}
                          className="px-3 py-1.5 rounded-xl bg-black/35 border border-amber-400/20 flex items-center justify-between text-xs"
                        >
                          <span className="font-bold text-white">{t.code}</span>
                          <span className="text-amber-200/90 tabular-nums">
                            {formatPhp(t.spentPhp)} / {formatPhp(t.minSpendPhp)}
                          </span>
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenOwnerOps();
                      }}
                      className="w-full py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-xs font-extrabold text-amber-100 flex items-center justify-center gap-2"
                    >
                      <span>Open Comps, 86 SKUs &amp; Audit</span>
                      {pendingCompCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-midnight text-[10px] font-extrabold">
                          {pendingCompCount}
                        </span>
                      )}
                    </button>
                  </div>
                )}
              </div>

              {/* Venue & Payments */}
              <div>
                <button
                  type="button"
                  onClick={() => setExpandedPanel((p) => (p === 'payments' ? null : 'payments'))}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-amber-500/10 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <svg
                      className="w-4 h-4 shrink-0 text-amber-300"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z"
                      />
                    </svg>
                    <span className="text-[13px] font-bold text-amber-100 truncate">
                      Venue &amp; Payments
                    </span>
                  </div>
                  <ChevronRight />
                </button>
                {expandedPanel === 'payments' && (
                  <div className="px-4 pb-3 space-y-2">
                    <div className="p-2.5 rounded-xl bg-black/35 border border-amber-400/20 text-xs space-y-1">
                      <div className="flex justify-between">
                        <span className="text-purple-200/70">Venue Slug</span>
                        <span className="font-mono text-white">{venueSlug}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-purple-200/70">Gateway</span>
                        <span className="font-semibold text-emerald-300">
                          GCash / PayMongo Ready
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-purple-200/70">Platform Fee</span>
                        <span className="font-semibold text-amber-200">
                          {(feeRateBps / 100).toFixed(2)}% ({feeRateBps} bps)
                        </span>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenTeamSettings();
                        }}
                        className="flex-1 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-xs font-extrabold text-amber-100"
                      >
                        Team ({memberCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenPromoters();
                        }}
                        className="flex-1 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-purple-400/30 text-xs font-bold text-purple-100"
                      >
                        Promoters
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* SECTION 3: DEBUG / MASTER TOOLS (Hidden from regular staff; Owner/GM or Master only) */}
          {canSeeDebugTools && (
            <section className="rounded-2xl bg-gradient-to-b from-[#170e2c]/95 to-[#0d0719]/95 border border-purple-400/25 shadow-[0_12px_32px_rgba(0,0,0,0.45)] overflow-hidden divide-y divide-purple-500/15">
              <div className="px-4 py-2.5">
                <span className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-purple-300/75">
                  Debug / Master Tools
                </span>
              </div>

              {/* Demo Brand Toggle */}
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <svg
                    className="w-4 h-4 shrink-0 text-violet-300"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01"
                    />
                  </svg>
                  <span className="text-[13px] font-bold text-white truncate">Demo Brand</span>
                </div>
                <div className="inline-grid grid-cols-2 p-0.5 rounded-xl bg-[#090512] border border-purple-400/35 text-[10px] font-extrabold uppercase tracking-wider shrink-0">
                  <button
                    type="button"
                    onClick={() => onToggleBrandMode('interpol')}
                    className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                      brandMode === 'interpol'
                        ? 'bg-amber-400 text-midnight'
                        : 'text-purple-200/75 hover:text-white'
                    }`}
                  >
                    Interpol
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleBrandMode('nix')}
                    className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                      brandMode === 'nix'
                        ? 'bg-violet-500 text-white'
                        : 'text-purple-200/75 hover:text-white'
                    }`}
                  >
                    NIX
                  </button>
                </div>
              </div>

              {/* App & Sync Status */}
              <div>
                <button
                  type="button"
                  onClick={() =>
                    setExpandedPanel((p) => (p === 'sync_status' ? null : 'sync_status'))
                  }
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.04] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className={`w-2.5 h-2.5 shrink-0 rounded-full ${syncDotClass}`} />
                    <span className="text-[13px] font-bold text-white truncate">
                      App &amp; Sync Status
                    </span>
                  </div>
                  <ChevronRight />
                </button>
                {expandedPanel === 'sync_status' && (
                  <div className="px-4 pb-3 space-y-2.5">
                    <div className="p-2.5 rounded-xl bg-black/35 border border-purple-500/20 text-xs space-y-1">
                      <div className="flex justify-between">
                        <span className="text-purple-300/70">Sync</span>
                        <span className="font-bold text-white">{syncLabel}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-purple-300/70">Version</span>
                        <span className="font-mono text-purple-200">v1.0.0</span>
                      </div>
                      {isSuperAdmin && (
                        <>
                          <div className="flex justify-between">
                            <span className="text-purple-300/70">Standalone</span>
                            <span className="font-mono text-emerald-300">
                              {String(staffPush.diagnostics.isStandalone)}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-purple-300/70">Push</span>
                            <span className="font-mono text-amber-300">
                              {staffPush.diagnostics.permission}
                            </span>
                          </div>
                        </>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => window.location.reload()}
                        className="flex-1 py-2 rounded-xl bg-purple-500/20 hover:bg-purple-500/30 border border-purple-400/40 text-xs font-bold text-purple-100 active:scale-95 transition-all"
                      >
                        Force Refresh
                      </button>
                      {isSuperAdmin && (
                        <button
                          type="button"
                          onClick={onToggleSimulateOffline}
                          className={`px-3 py-2 rounded-xl border text-xs font-bold transition-colors ${
                            isOnline
                              ? 'bg-white/5 border-purple-500/25 text-purple-200'
                              : 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                          }`}
                        >
                          {isOnline ? 'Sim Offline' : 'Go Online'}
                        </button>
                      )}
                    </div>
                    {isSuperAdmin && (
                      <div className="flex flex-wrap gap-2">
                        {pendingOfflineCount > 0 && (
                          <button
                            type="button"
                            onClick={onFlushOfflineQueue}
                            className="flex-1 py-2 rounded-xl bg-amber-500/20 border border-amber-400/40 text-xs font-bold text-amber-100"
                          >
                            Flush Queue ({pendingOfflineCount})
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            void staffPush.sendTestPush();
                          }}
                          className="flex-1 py-2 rounded-xl bg-[#E5B869]/15 border border-[#E5B869]/40 text-xs font-bold text-[#F7DC9E]"
                        >
                          Send Test Push
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Security Log / Alarm Test */}
              <div>
                <button
                  type="button"
                  onClick={() =>
                    setExpandedPanel((p) => (p === 'security_log' ? null : 'security_log'))
                  }
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.04] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <svg
                      className="w-4 h-4 shrink-0 text-rose-300"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"
                      />
                    </svg>
                    <span className="text-[13px] font-bold text-white truncate">
                      Security Log / Alarm Test
                    </span>
                  </div>
                  <ChevronRight />
                </button>
                {expandedPanel === 'security_log' && (
                  <div className="px-4 pb-3 space-y-1.5">
                    {securityLoading ? (
                      <p className="text-[11px] text-purple-300/70">Loading security log...</p>
                    ) : securityAlerts.length === 0 ? (
                      <p className="text-[11px] text-purple-300/70">
                        No silent alarm triggers logged for this venue.
                      </p>
                    ) : (
                      securityAlerts.map((alert) => (
                        <div
                          key={alert.id}
                          className="px-3 py-1.5 rounded-xl bg-black/35 border border-purple-500/20 flex items-center justify-between text-[11px]"
                        >
                          <span className="font-bold text-white">
                            {alert.table_code} • {alert.server_name}
                          </span>
                          <span
                            className={`font-bold uppercase text-[9.5px] ${
                              alert.status === 'active' ? 'text-rose-300' : 'text-emerald-300'
                            }`}
                          >
                            {alert.status}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {isSuperAdmin && (
                <button
                  type="button"
                  disabled={resettingDemo}
                  onClick={() => {
                    onClose();
                    void onResetDemo();
                  }}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-rose-500/10 disabled:opacity-50 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <svg
                      className="w-4 h-4 shrink-0 text-rose-300"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                      />
                    </svg>
                    <span className="text-[13px] font-bold text-rose-200 truncate">
                      {resettingDemo ? 'Resetting Demo...' : 'Reset Demo'}
                    </span>
                  </div>
                  <ChevronRight />
                </button>
              )}

              {isMasterConsole && showSignOut && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onSignOut();
                  }}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-rose-500/10 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <svg
                      className="w-4 h-4 shrink-0 text-rose-300"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15m3 0l3-3m0 0l-3-3m3 3H9"
                      />
                    </svg>
                    <span className="text-[13px] font-bold text-rose-200 truncate">Sign Out</span>
                  </div>
                  <ChevronRight />
                </button>
              )}
            </section>
          )}
        </div>

        {/* Bottom Return Pill + Subtle POWERED BY NIX Footer */}
        <div className="shrink-0 px-4 pt-2 pb-1 flex flex-col items-center gap-2.5 border-t border-purple-500/15 bg-[#090512]/80">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center gap-2 px-6 py-2 rounded-full bg-white/[0.07] hover:bg-purple-500/20 active:scale-95 border border-purple-400/35 text-xs font-extrabold tracking-wide text-purple-100 shadow-[0_6px_22px_rgba(0,0,0,0.45)] transition-all"
          >
            <svg
              className="w-3.5 h-3.5 text-amber-300/90"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18"
              />
            </svg>
            <span>Return</span>
          </button>
          <span className="text-[9.5px] font-semibold tracking-[0.26em] uppercase text-amber-300/65 select-none">
            POWERED BY NIX
          </span>
        </div>
      </div>
    </div>
  );
}
