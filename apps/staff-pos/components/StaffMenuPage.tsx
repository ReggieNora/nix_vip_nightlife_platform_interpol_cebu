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
    null | 'roster' | 'night_summary' | 'tables' | 'payments' | 'security_log'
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
        <div className="flex-1 min-h-0 overflow-y-auto thin-scroll px-4 pb-3 space-y-3.5">
          {/* SECTION 1: CORE CONTROLS (Visible to all roles) */}
          {!isMasterConsole && (
            <section className="rounded-2xl bg-gradient-to-b from-[#170e2c]/95 to-[#0f081e]/95 border border-purple-400/25 shadow-[0_12px_32px_rgba(0,0,0,0.45)] overflow-hidden divide-y divide-purple-500/15">
              <div className="px-4 py-2.5 flex items-center justify-between">
                <span className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-purple-300/75">
                  Core Controls
                </span>
                <span className="text-[10px] font-semibold text-purple-300/60">
                  {brandMode === 'nix' ? 'NIX Venue Intelligence' : venueName}
                </span>
              </div>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenFloorMap();
                }}
                className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-white/[0.04] active:bg-white/[0.07] transition-colors"
              >
                <div>
                  <span className="block text-[13px] font-bold text-white">Floor Map</span>
                  <span className="block text-[11px] text-purple-300/70">
                    Mezzanine VIP tables &amp; live floor layout
                  </span>
                </div>
                <span className="text-xs font-bold text-amber-300/90">Open →</span>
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
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-white/[0.04] active:bg-white/[0.07] transition-colors"
                >
                  <div>
                    <span className="block text-[13px] font-bold text-white">
                      On-Shift Roster / Staff
                    </span>
                    <span className="block text-[11px] text-purple-300/70">
                      Clocked-in team, ratings &amp; booth assignments
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-purple-500/20 border border-purple-400/30 text-[10.5px] font-extrabold text-purple-200 tabular-nums">
                    {rosterEntries.filter((r) => r.clockedIn).length}/{rosterEntries.length}
                  </span>
                </button>
                {expandedPanel === 'roster' && !ownerUnlocked && (
                  <div className="px-4 pb-3 space-y-1.5">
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
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-white/[0.04] active:bg-white/[0.07] transition-colors"
                >
                  <div>
                    <span className="block text-[13px] font-bold text-white">Clock In / Out</span>
                    <span className="block text-[11px] text-purple-300/70">
                      {activeAttendance.clockedIn
                        ? 'Currently On Shift • Tap to clock out'
                        : 'Currently Off Shift • Tap to start shift'}
                    </span>
                  </div>
                  <span
                    className={`shrink-0 px-2.5 py-1 rounded-full border text-[10px] font-extrabold ${
                      activeAttendance.clockedIn
                        ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                        : 'bg-amber-500/20 border-amber-400/50 text-amber-100'
                    }`}
                  >
                    {activeAttendance.clockedIn ? 'Clock Out' : 'Clock In'}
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
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-amber-500/10 transition-colors"
                >
                  <div>
                    <span className="block text-[13px] font-bold text-amber-200">
                      Unlock Owner / GM View
                    </span>
                    <span className="block text-[11px] text-amber-300/70">
                      Enter management PIN for reports &amp; controls
                    </span>
                  </div>
                  <span className="text-[11px] font-extrabold text-amber-300">PIN</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSwitchUser();
                }}
                className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-white/[0.04] active:bg-white/[0.07] transition-colors"
              >
                <div>
                  <span className="block text-[13px] font-bold text-white">
                    Switch User / Lock Wheel
                  </span>
                  <span className="block text-[11px] text-purple-300/70">
                    Return to the staff login orb
                  </span>
                </div>
                <span className="text-xs font-bold text-purple-300">Switch</span>
              </button>

              {showSignOut && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onSignOut();
                  }}
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-rose-500/10 transition-colors"
                >
                  <span className="text-[13px] font-bold text-rose-200">Sign Out</span>
                  <span className="text-[11px] font-bold text-rose-300/80">OAuth</span>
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
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-amber-500/10 transition-colors"
                >
                  <div>
                    <span className="block text-[13px] font-bold text-amber-100">
                      Night Summary / Reports
                    </span>
                    <span className="block text-[11px] text-amber-200/70">
                      Revenue totals, Z-Read &amp; drink ticket log
                    </span>
                  </div>
                  <span className="text-xs font-extrabold text-amber-300 tabular-nums">
                    {formatPhp(nightVolumePhp)}
                  </span>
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
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-amber-500/10 transition-colors"
                >
                  <div>
                    <span className="block text-[13px] font-bold text-amber-100">
                      Tables &amp; Minimums
                    </span>
                    <span className="block text-[11px] text-amber-200/70">
                      VIP booths, minimum spends &amp; comps/86 audit
                    </span>
                  </div>
                  <span className="text-[11px] font-bold text-amber-300/90 tabular-nums">
                    {tableSummaries.length} Booths
                  </span>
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
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-amber-500/10 transition-colors"
                >
                  <div>
                    <span className="block text-[13px] font-bold text-amber-100">
                      Venue &amp; Payments
                    </span>
                    <span className="block text-[11px] text-amber-200/70">
                      GCash / PayMongo status, fee rate &amp; team settings
                    </span>
                  </div>
                  <span className="text-[11px] font-bold text-emerald-300">
                    {(feeRateBps / 100).toFixed(1)}% Fee
                  </span>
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
              <div className="px-4 py-2.5 flex items-center justify-between">
                <span className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-purple-300/75">
                  Debug / Master Tools
                </span>
                <span className="text-[10px] font-mono text-purple-300/60">v1.0.0</span>
              </div>

              {/* Demo Brand Toggle */}
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <div>
                  <span className="block text-[13px] font-bold text-white">Demo Brand</span>
                  <span className="block text-[11px] text-purple-300/70">
                    Syncs Interpol ↔ NIX UI across devices
                  </span>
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

              {/* App & Sync Status + Force Refresh */}
              <div className="px-4 py-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`w-2 h-2 shrink-0 rounded-full ${syncDotClass}`} />
                    <span className="text-xs font-bold text-white truncate">{syncLabel}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="shrink-0 px-3 py-1 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 border border-purple-400/40 text-[11px] font-bold text-purple-100 active:scale-95 transition-all"
                  >
                    Force Refresh
                  </button>
                </div>

                {isSuperAdmin && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={onToggleSimulateOffline}
                      className={`px-2.5 py-1 rounded-lg border text-[10.5px] font-bold transition-colors ${
                        isOnline
                          ? 'bg-white/5 border-purple-500/25 text-purple-200'
                          : 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                      }`}
                    >
                      {isOnline ? 'Sim Offline' : 'Go Online'}
                    </button>
                    {pendingOfflineCount > 0 && (
                      <button
                        type="button"
                        onClick={onFlushOfflineQueue}
                        className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/40 text-[10.5px] font-bold text-amber-100"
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
                      className="px-2.5 py-1 rounded-lg bg-[#E5B869]/15 border border-[#E5B869]/40 text-[10.5px] font-bold text-[#F7DC9E]"
                    >
                      Send Test Push ({staffPush.isSubscribed ? 'On' : 'Off'})
                    </button>
                  </div>
                )}

                {isSuperAdmin && (
                  <div className="px-3 py-2 rounded-xl bg-black/35 border border-purple-500/20 font-mono text-[10px] space-y-0.5">
                    <div className="flex justify-between">
                      <span className="text-purple-300/70">Standalone:</span>
                      <span className="text-emerald-300">
                        {String(staffPush.diagnostics.isStandalone)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-purple-300/70">Permission:</span>
                      <span className="text-amber-300">{staffPush.diagnostics.permission}</span>
                    </div>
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
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-white/[0.04] transition-colors"
                >
                  <div>
                    <span className="block text-[13px] font-bold text-white">
                      Security Log / Alarm Test
                    </span>
                    <span className="block text-[11px] text-purple-300/70">
                      Silent 10-tap alarm triggers (logo tap stays active)
                    </span>
                  </div>
                  <span className="text-[11px] font-bold text-purple-300">View</span>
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
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-rose-500/10 disabled:opacity-50 transition-colors"
                >
                  <div>
                    <span className="block text-[13px] font-bold text-rose-200">
                      {resettingDemo ? 'Resetting Demo...' : 'Reset Demo'}
                    </span>
                    <span className="block text-[11px] text-purple-300/70">
                      Clear tabs, 86s &amp; test tickets
                    </span>
                  </div>
                </button>
              )}

              {isMasterConsole && showSignOut && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onSignOut();
                  }}
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-rose-500/10 transition-colors"
                >
                  <span className="text-[13px] font-bold text-rose-200">Sign Out</span>
                  <span className="text-[11px] font-bold text-rose-300/80">OAuth</span>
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
