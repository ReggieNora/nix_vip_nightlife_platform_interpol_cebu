'use client';

import { useMemo, useState } from 'react';
import {
  formatPhpCurrency,
  useMultiTenantPlatform,
} from '@nix/database';
import { SuperAdminTenantsPanel } from './SuperAdminTenantsPanel';

interface NixMasterConsoleProps {
  superAdminEmail: string;
  activeQrPassesCount: number;
  supabaseSyncStatus: string;
  onResetDemoSandbox: () => Promise<void>;
  onToast: (message: string, tone?: 'info' | 'success' | 'warn') => void;
}

type MasterConsoleTab = 'financials' | 'tenants' | 'health';

export function NixMasterConsole({
  superAdminEmail,
  activeQrPassesCount,
  supabaseSyncStatus,
  onResetDemoSandbox,
  onToast,
}: NixMasterConsoleProps) {
  const [tab, setTab] = useState<MasterConsoleTab>('financials');
  const [kpiIndex, setKpiIndex] = useState(0);
  const [resettingDemo, setResettingDemo] = useState(false);

  const {
    venues,
    ledger,
    platformLogs,
    realtimeStatus,
    platformSummary,
    toggleVenueFeatureFlag,
    updateVenueStatus,
    updateVenuePricing,
    provisionNewVenue,
    deleteTenantVenue,
  } = useMultiTenantPlatform({ enabled: true });

  const nonDemoVenues = useMemo(() => venues.filter((v) => !v.is_demo), [venues]);

  const kpiSlides = useMemo(
    () => [
      {
        id: 'total_earnings',
        eyebrow: 'NIX PLATFORM EARNINGS',
        value: formatPhpCurrency(platformSummary.totalPlatformEarningsPhp),
        sublabel: `${platformSummary.activeTenantsCount} ACTIVE NON-DEMO CLUBS`,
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
        sublabel: `${platformSummary.totalTenantsCount} TOTAL TENANTS`,
      },
    ],
    [platformSummary]
  );

  const activeSlide = kpiSlides[kpiIndex] ?? kpiSlides[0];

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden px-4 pb-4 space-y-3">
      {/* 3-TAB SAAS OPERATOR SWITCHER (ZERO SINGLE-CLUB UI) */}
      <div className="shrink-0 grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0D071B] border border-amber-400/25">
        {(
          [
            { id: 'financials', label: 'Financials' },
            { id: 'tenants', label: 'Tenants' },
            { id: 'health', label: 'Platform Health' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`py-2 px-2 rounded-lg text-[11px] font-display font-extrabold uppercase tracking-wider transition-all cursor-pointer ${
              tab === item.id
                ? 'bg-gradient-to-r from-amber-500 to-amber-400 text-[#140D04] shadow-[0_2px_14px_rgba(245,158,11,0.35)]'
                : 'text-purple-200/75 hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* TAB 1: FINANCIALS (CUMULATIVE PLATFORM EARNINGS ACROSS ALL LIVE NON-DEMO TENANTS) */}
      {tab === 'financials' && (
        <div className="flex-1 min-h-0 overflow-y-auto thin-scroll space-y-3.5">
          {/* Mirrored Executive Amber-Gold Hero Volume Orb */}
          <div className="py-3 flex flex-col items-center justify-center text-center">
            <button
              type="button"
              onClick={() => setKpiIndex((i) => (i + 1) % kpiSlides.length)}
              className="relative w-48 h-48 rounded-full overflow-hidden flex flex-col items-center justify-center px-5 bg-gradient-to-b from-amber-400 via-amber-500 to-amber-700 border border-amber-200/55 shadow-[inset_0_2px_18px_rgba(255,255,255,0.45),0_0_48px_rgba(245,158,11,0.38)] hover:brightness-105 active:scale-95 transition-all cursor-pointer"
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
          </div>

          {/* 3-Column Platform Summary Strip */}
          <div className="grid grid-cols-3 gap-2 tabular-nums">
            <div className="p-2.5 rounded-xl bg-[#120A24]/90 border border-purple-400/25">
              <span className="text-[9px] font-bold uppercase tracking-wider text-purple-300/75 block">
                Fee Cuts
              </span>
              <span className="font-display font-extrabold text-sm text-white mt-0.5 block">
                {formatPhpCurrency(platformSummary.totalFeeCutPhp)}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-[#120A24]/90 border border-purple-400/25">
              <span className="text-[9px] font-bold uppercase tracking-wider text-purple-300/75 block">
                Setup Fees
              </span>
              <span className="font-display font-extrabold text-sm text-amber-300 mt-0.5 block">
                {formatPhpCurrency(platformSummary.totalSetupFeesPhp)}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-[#120A24]/90 border border-purple-400/25">
              <span className="text-[9px] font-bold uppercase tracking-wider text-purple-300/75 block">
                Gross Volume
              </span>
              <span className="font-display font-extrabold text-sm text-emerald-300 mt-0.5 block">
                {formatPhpCurrency(platformSummary.totalGrossVolumePhp)}
              </span>
            </div>
          </div>

          {/* Per-Club Earnings Breakdown (Non-Demo Tenants Only) */}
          <div className="rounded-xl bg-[#110922]/90 border border-purple-400/25 p-3 space-y-2">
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
                No live non-demo clubs onboarded yet. New Google OAuth owners appear here automatically.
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

      {/* TAB 2: TENANTS ADMINISTRATION */}
      {tab === 'tenants' && (
        <div className="flex-1 min-h-0 overflow-y-auto thin-scroll">
          <SuperAdminTenantsPanel
            actorEmail={superAdminEmail}
            venues={venues}
            ledger={ledger}
            onToggleFeatureFlag={toggleVenueFeatureFlag}
            onUpdateVenueStatus={updateVenueStatus}
            onUpdateVenuePricing={updateVenuePricing}
            onProvisionVenue={provisionNewVenue}
            onDeleteTenant={deleteTenantVenue}
            onToast={onToast}
          />
        </div>
      )}

      {/* TAB 3: PLATFORM HEALTH */}
      {tab === 'health' && (
        <div className="flex-1 min-h-0 overflow-y-auto thin-scroll space-y-3">
          {/* Live Telemetry Cards */}
          <div className="grid grid-cols-2 gap-2">
            <div className="p-3 rounded-xl bg-[#120A24]/90 border border-purple-400/25">
              <span className="text-[9.5px] font-bold uppercase tracking-wider text-purple-300/75 block">
                Supabase Realtime
              </span>
              <div className="flex items-center gap-1.5 mt-1">
                <span
                  className={`w-2 h-2 rounded-full ${
                    realtimeStatus === 'connected'
                      ? 'bg-emerald-400'
                      : realtimeStatus === 'connecting'
                        ? 'bg-amber-400 animate-pulse'
                        : 'bg-purple-400'
                  }`}
                />
                <span className="font-display font-extrabold text-xs text-white uppercase">
                  {realtimeStatus === 'connected'
                    ? 'Connected'
                    : realtimeStatus === 'connecting'
                      ? 'Connecting'
                      : supabaseSyncStatus}
                </span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#120A24]/90 border border-purple-400/25">
              <span className="text-[9.5px] font-bold uppercase tracking-wider text-purple-300/75 block">
                Live Venues &amp; Passes
              </span>
              <span className="font-display font-extrabold text-xs text-white mt-1 block tabular-nums">
                {platformSummary.activeTenantsCount} Live • {activeQrPassesCount} Active QR
              </span>
            </div>
          </div>

          {/* One-Click Reset Demo Sandbox */}
          <div className="p-3 rounded-xl bg-[#161108]/90 border border-[#E5B869]/45 flex items-center justify-between gap-3">
            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#F7DC9E] block">
                Interpol Demo Sandbox
              </span>
              <p className="text-[11px] text-[#C8B99E]">
                Clear test tickets, tabs, and check-ins in interpol-cebu.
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
              {resettingDemo ? 'Resetting…' : 'Reset Demo Sandbox'}
            </button>
          </div>

          {/* Recent Client / API / OAuth Error Log Feed */}
          <div className="rounded-xl bg-[#110922]/90 border border-purple-400/25 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-amber-300">
                Platform Log Feed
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
  );
}
