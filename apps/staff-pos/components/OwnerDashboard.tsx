'use client';

import { useMemo, useState } from 'react';
import {
  formatPhpCurrency,
  INTERPOL_VIP_TABLES,
  VIP_DRINK_CATALOG,
  type DrinkTicket,
  type StaffTableSnapshot,
} from '@nix/database';
import type { SettledTabRecord } from './CustomerTabModal';
import { ShiftZReadModal, type ShiftZReadData } from './ShiftZReadModal';
import {
  evaluateClockInEligibility,
  formatClockDuration,
  formatClockTime,
  type StaffAttendanceRecord,
  type StaffProfileId,
} from './staffAttendance';

export interface LiveTableWithSpend extends StaffTableSnapshot {
  currentSpendPhp: number;
  pct: number;
}

interface OwnerDashboardProps {
  tickets: DrinkTicket[];
  tablesWithLiveSpend: LiveTableWithSpend[];
  settledTabs: Record<string, SettledTabRecord>;
  outOfStockSkus: Record<string, true>;
  customMinSpends: Record<string, number>;
  recalledTicketKeys: Record<string, string>;
  attendanceRecords: Record<StaffProfileId, StaffAttendanceRecord>;
  nowMs: number;
  onToggleOutOfStock: (skuId: string) => void;
  onRestoreAllStock: () => void;
  onAdjustBoothMinSpend: (tableCode: string, nextMinPhp: number) => void;
  onResetBoothMinSpends: () => void;
  onToggleShiftOverride: (id: StaffProfileId) => void;
  onInspectTicket: (idempotencyKey: string) => void;
  onLockOwnerView: () => void;
}

type OwnerSectionFilter = 'all' | 'kpis' | 'roster' | 'stock' | 'booths' | 'audit';

const QUICK_MIN_PRESETS = [10000, 15000, 25000, 40000] as const;

const KNOWN_SERVERS = ['Marco', 'Ken', 'Bea'] as const;

const CATALOG_MAP = new Map(VIP_DRINK_CATALOG.map((item) => [item.sku_id, item]));

function isManualOverride(status: DrinkTicket['status']): boolean {
  return status === 'fulfilled_manual' || status === 'manual_override';
}

function isPouredOrCompleted(status: DrinkTicket['status']): boolean {
  return (
    status === 'ready' ||
    status === 'poured' ||
    status === 'completed' ||
    status === 'delivered' ||
    status === 'fulfilled_bar'
  );
}

function getTicketTotalPhp(ticket: DrinkTicket): number {
  return ticket.items.reduce((sum, item) => sum + item.qty * item.unit_price_php, 0);
}

function normalizeServerShortName(raw?: string): string {
  const trimmed = (raw || 'VIP Runner').trim();
  const base = trimmed.replace(/\s*\(.*\)\s*$/, '').trim();
  return base || 'VIP Runner';
}

function formatDurationLabel(avgSeconds: number | null): string {
  if (avgSeconds === null || !Number.isFinite(avgSeconds)) return '—';
  const rounded = Math.max(0, Math.round(avgSeconds));
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return mins > 0 ? `${mins}m ${String(secs).padStart(2, '0')}s` : `${secs}s`;
}

function formatAuditTime(iso?: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleTimeString('en-PH', {
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '—';
  }
}

export function OwnerDashboard({
  tickets,
  tablesWithLiveSpend,
  settledTabs,
  outOfStockSkus,
  customMinSpends,
  recalledTicketKeys,
  attendanceRecords,
  nowMs,
  onToggleOutOfStock,
  onRestoreAllStock,
  onAdjustBoothMinSpend,
  onResetBoothMinSpends,
  onToggleShiftOverride,
  onInspectTicket,
  onLockOwnerView,
}: OwnerDashboardProps) {
  const [section, setSection] = useState<OwnerSectionFilter>('all');
  const [expandedBoothCode, setExpandedBoothCode] = useState<string | null>(null);
  const [zReadOpen, setZReadOpen] = useState(false);

  const metrics = useMemo(() => {
    const settledList = Object.values(settledTabs);
    const settledGcashRecords = settledList.filter((r) => r.method === 'gcash');
    const settledCashRecords = settledList.filter((r) => r.method === 'cash');

    const settledGcashPhp = settledGcashRecords.reduce((sum, r) => sum + r.amountPaidPhp, 0);
    const settledCashPhp = settledCashRecords.reduce((sum, r) => sum + r.amountPaidPhp, 0);

    const knownTableCodes = new Set(tablesWithLiveSpend.map((t) => t.code));
    let openTabPhp = 0;
    let openBoothCount = 0;

    for (const table of tablesWithLiveSpend) {
      if (settledTabs[table.code]) continue;
      if (table.currentSpendPhp > 0) {
        openTabPhp += table.currentSpendPhp;
        openBoothCount += 1;
      }
    }

    // Include any ticket whose table_id is outside the default table list
    for (const ticket of tickets) {
      if (!knownTableCodes.has(ticket.table_id) && !settledTabs[ticket.table_id]) {
        openTabPhp += getTicketTotalPhp(ticket);
      }
    }

    const grossRevenuePhp = settledGcashPhp + settledCashPhp + openTabPhp;

    // Bar Queue & Fulfillment Speed
    const waitingAtBarCount = tickets.filter(
      (t) => t.status === 'sent' || t.status === 'cached'
    ).length;

    let bottlesPouredCount = 0;
    let totalItemsPouredCount = 0;
    const fulfillmentDurationsSec: number[] = [];

    for (const ticket of tickets) {
      const poured = isPouredOrCompleted(ticket.status) || isManualOverride(ticket.status);
      if (poured) {
        for (const item of ticket.items) {
          const catalogEntry = CATALOG_MAP.get(item.sku_id);
          const isBottle = catalogEntry
            ? catalogEntry.category === 'bottle'
            : item.unit_price_php >= 4000;
          if (isBottle) {
            bottlesPouredCount += item.qty;
          }
          totalItemsPouredCount += item.qty;
        }
      }

      if (isPouredOrCompleted(ticket.status)) {
        const endIso = ticket.ready_at || ticket.updated_at;
        if (endIso) {
          const deltaSec =
            (new Date(endIso).getTime() - new Date(ticket.created_at).getTime()) / 1000;
          if (deltaSec >= 0 && deltaSec < 14400) {
            fulfillmentDurationsSec.push(deltaSec);
          }
        }
      }
    }

    const avgFulfillmentSec =
      fulfillmentDurationsSec.length > 0
        ? fulfillmentDurationsSec.reduce((a, b) => a + b, 0) / fulfillmentDurationsSec.length
        : null;
    const avgFulfillmentLabel = formatDurationLabel(avgFulfillmentSec);

    // Top Bottles by Revenue (prioritizing flagship bottles, falling back to all items if none)
    const bottleTotals = new Map<
      string,
      { skuId: string; name: string; imageUrl?: string; qty: number; revenuePhp: number }
    >();
    const allItemTotals = new Map<
      string,
      { skuId: string; name: string; imageUrl?: string; qty: number; revenuePhp: number }
    >();

    for (const ticket of tickets) {
      for (const item of ticket.items) {
        const catalogEntry = CATALOG_MAP.get(item.sku_id);
        const displayName = catalogEntry?.shortName || item.name;
        const rev = item.qty * item.unit_price_php;
        const isBottle = catalogEntry
          ? catalogEntry.category === 'bottle'
          : item.unit_price_php >= 4000;

        const targetMap = isBottle ? bottleTotals : null;
        if (targetMap) {
          const prev = targetMap.get(item.sku_id);
          if (prev) {
            prev.qty += item.qty;
            prev.revenuePhp += rev;
          } else {
            targetMap.set(item.sku_id, {
              skuId: item.sku_id,
              name: displayName,
              imageUrl: catalogEntry?.imageUrl,
              qty: item.qty,
              revenuePhp: rev,
            });
          }
        }

        const prevAll = allItemTotals.get(item.sku_id);
        if (prevAll) {
          prevAll.qty += item.qty;
          prevAll.revenuePhp += rev;
        } else {
          allItemTotals.set(item.sku_id, {
            skuId: item.sku_id,
            name: displayName,
            imageUrl: catalogEntry?.imageUrl,
            qty: item.qty,
            revenuePhp: rev,
          });
        }
      }
    }

    const topBottles = Array.from(
      (bottleTotals.size > 0 ? bottleTotals : allItemTotals).values()
    ).sort((a, b) => b.revenuePhp - a.revenuePhp || b.qty - a.qty);

    // VIP Server Sales Leaderboard (always include Marco, Ken, Bea)
    const staffMap = new Map<string, { staffName: string; ticketCount: number; salesPhp: number }>();
    for (const server of KNOWN_SERVERS) {
      staffMap.set(server.toLowerCase(), { staffName: server, ticketCount: 0, salesPhp: 0 });
    }

    for (const ticket of tickets) {
      const shortName = normalizeServerShortName(ticket.staff_name);
      const key = shortName.toLowerCase();
      const ticketRev = getTicketTotalPhp(ticket);
      const existing = staffMap.get(key);
      if (existing) {
        existing.ticketCount += 1;
        existing.salesPhp += ticketRev;
      } else {
        staffMap.set(key, {
          staffName: shortName,
          ticketCount: 1,
          salesPhp: ticketRev,
        });
      }
    }

    const staffLeaderboard = Array.from(staffMap.values()).sort(
      (a, b) => b.salesPhp - a.salesPhp || b.ticketCount - a.ticketCount
    );

    // Shrinkage & Manual Override / Recalled Audit Log
    const auditEntries = tickets
      .filter((t) => {
        if (isManualOverride(t.status)) return true;
        if (recalledTicketKeys[t.idempotency_key]) return true;
        // Also detect cross-device recalls where updated_at is notably newer than created_at while back in 'sent'
        if (t.status === 'sent' && t.updated_at && !t.ready_at) {
          const diffMs = new Date(t.updated_at).getTime() - new Date(t.created_at).getTime();
          if (diffMs > 8000) return true;
        }
        return false;
      })
      .map((ticket) => {
        const manual = isManualOverride(ticket.status);
        const recalledAt = recalledTicketKeys[ticket.idempotency_key];
        const eventTimestamp = recalledAt || ticket.updated_at || ticket.created_at;
        return {
          ticket,
          reason: manual ? ('manual_override' as const) : ('recalled' as const),
          totalPhp: getTicketTotalPhp(ticket),
          eventTimestamp,
        };
      })
      .sort(
        (a, b) =>
          new Date(b.eventTimestamp).getTime() - new Date(a.eventTimestamp).getTime()
      );

    const manualEntries = auditEntries.filter((e) => e.reason === 'manual_override');
    const manualOverrideCount = manualEntries.length;
    const manualOverridePhp = manualEntries.reduce((sum, e) => sum + e.totalPhp, 0);
    const recalledCount = auditEntries.filter((e) => e.reason === 'recalled').length;

    const outOfStockCount = Object.keys(outOfStockSkus).length;
    const adjustedBoothMinsCount = Object.keys(customMinSpends).length;

    const zReadData: ShiftZReadData = {
      grossRevenuePhp,
      settledGcashPhp,
      settledGcashCount: settledGcashRecords.length,
      settledCashPhp,
      settledCashCount: settledCashRecords.length,
      openTabPhp,
      openBoothCount,
      totalTickets: tickets.length,
      waitingAtBarCount,
      bottlesPouredCount,
      totalItemsPouredCount,
      avgFulfillmentLabel,
      manualOverrideCount,
      manualOverridePhp,
      recalledCount,
      outOfStockCount,
      adjustedBoothMinsCount,
      topBottles,
      staffLeaderboard,
    };

    return {
      grossRevenuePhp,
      settledGcashPhp,
      settledGcashCount: settledGcashRecords.length,
      settledCashPhp,
      settledCashCount: settledCashRecords.length,
      openTabPhp,
      openBoothCount,
      waitingAtBarCount,
      bottlesPouredCount,
      totalItemsPouredCount,
      avgFulfillmentLabel,
      topBottles,
      staffLeaderboard,
      auditEntries,
      manualOverrideCount,
      outOfStockCount,
      adjustedBoothMinsCount,
      zReadData,
    };
  }, [tickets, tablesWithLiveSpend, settledTabs, outOfStockSkus, customMinSpends, recalledTicketKeys]);

  const topBottleMaxRev = metrics.topBottles[0]?.revenuePhp || 1;
  const topStaffMaxSales = metrics.staffLeaderboard[0]?.salesPhp || 1;

  const rosterList = useMemo(
    () => [attendanceRecords.marco, attendanceRecords.ken, attendanceRecords.bea],
    [attendanceRecords]
  );
  const totalBlockedAttempts = rosterList.reduce((sum, r) => sum + r.blockedAttemptCount, 0);
  const clockedInCount = rosterList.filter((r) => r.clockedIn).length;

  const showKpis = section === 'all' || section === 'kpis';
  const showRoster = section === 'all' || section === 'roster';
  const showStock = section === 'all' || section === 'stock';
  const showBooths = section === 'all' || section === 'booths';
  const showAudit = section === 'all' || section === 'audit';

  return (
    <div className="relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Owner Command Sub-Header */}
      <div className="shrink-0 px-3.5 pt-2.5 pb-2 border-b border-purple-500/20 bg-plum/75 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 shrink-0 rounded-xl bg-amber-500/20 border border-amber-400/45 flex items-center justify-center">
              <svg
                className="w-4 h-4 text-amber-300"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z"
                />
              </svg>
            </span>
            <div className="min-w-0">
              <h2 className="font-display font-extrabold text-xs text-white leading-tight truncate">
                Owner Command
              </h2>
              <p className="text-[10px] text-amber-200/80 font-semibold truncate">
                Interpol Cebu • Live GM Controls
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setZReadOpen(true)}
              className="px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-violet-600/85 to-fuchsia-600/85 hover:brightness-110 active:scale-95 border border-purple-300/35 text-[10px] font-extrabold text-white shadow-[0_0_14px_rgba(168,85,247,0.3)] transition-all"
            >
              View Shift Z-Read
            </button>
            <button
              type="button"
              onClick={onLockOwnerView}
              className="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-rose-500/20 border border-purple-500/25 hover:border-rose-400/45 text-[10px] font-bold text-purple-200 hover:text-rose-200 transition-colors"
            >
              Lock Owner View
            </button>
          </div>
        </div>

        {/* Sub-section Quick Jump Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'kpis', label: 'KPIs' },
              {
                id: 'roster',
                label:
                  totalBlockedAttempts > 0
                    ? `Roster (${clockedInCount}/3 • ${totalBlockedAttempts}!)`
                    : `Roster (${clockedInCount}/3)`,
              },
              {
                id: 'stock',
                label: metrics.outOfStockCount > 0 ? `86 Stock (${metrics.outOfStockCount})` : '86 Stock',
              },
              {
                id: 'booths',
                label:
                  metrics.adjustedBoothMinsCount > 0
                    ? `Booth Mins (${metrics.adjustedBoothMinsCount})`
                    : 'Booth Mins',
              },
              {
                id: 'audit',
                label:
                  metrics.auditEntries.length > 0
                    ? `Audit (${metrics.auditEntries.length})`
                    : 'Audit',
              },
            ] as const
          ).map((pill) => {
            const active = section === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSection(pill.id)}
                className={`shrink-0 px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all ${
                  active
                    ? 'bg-purple-500 text-white shadow'
                    : 'bg-midnight/90 border border-purple-500/20 text-purple-300/80 hover:text-white'
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Owner Dashboard Content */}
      <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-3.5 space-y-4 pb-6">
        {/* ============================================================= */}
        {/* 1. LIVE FLOOR & REVENUE KPIs                                  */}
        {/* ============================================================= */}
        {showKpis && (
          <section aria-label="Live Floor and Revenue KPIs" className="space-y-3">
            {/* Nightly Gross Revenue Hero Card */}
            <div className="rounded-2xl bg-gradient-to-br from-velvet via-plum to-midnight border border-purple-400/35 p-4 space-y-3 shadow-[0_12px_32px_rgba(139,92,246,0.2)]">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[10px] uppercase tracking-[0.2em] font-extrabold text-purple-300/85 block">
                    Nightly Gross Revenue
                  </span>
                  <p className="font-display font-extrabold text-2xl text-white tabular-nums mt-0.5 tracking-tight">
                    {formatPhpCurrency(metrics.grossRevenuePhp)}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-[9px] font-extrabold uppercase text-emerald-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Live Feed
                </span>
              </div>

              {/* 3-Way Breakdown */}
              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-purple-500/20 tabular-nums">
                <div className="rounded-xl bg-midnight/85 border border-cyan-400/25 px-2.5 py-2">
                  <span className="text-[9px] uppercase tracking-wider font-bold text-cyan-300/85 block">
                    Settled GCash
                  </span>
                  <span className="font-display font-extrabold text-xs text-white block mt-0.5">
                    {formatPhpCurrency(metrics.settledGcashPhp)}
                  </span>
                  <span className="text-[9px] text-cyan-200/65">
                    {metrics.settledGcashCount} {metrics.settledGcashCount === 1 ? 'tab' : 'tabs'}
                  </span>
                </div>

                <div className="rounded-xl bg-midnight/85 border border-emerald-400/25 px-2.5 py-2">
                  <span className="text-[9px] uppercase tracking-wider font-bold text-emerald-300/85 block">
                    Settled Cash
                  </span>
                  <span className="font-display font-extrabold text-xs text-white block mt-0.5">
                    {formatPhpCurrency(metrics.settledCashPhp)}
                  </span>
                  <span className="text-[9px] text-emerald-200/65">
                    {metrics.settledCashCount} {metrics.settledCashCount === 1 ? 'tab' : 'tabs'}
                  </span>
                </div>

                <div className="rounded-xl bg-midnight/85 border border-purple-400/25 px-2.5 py-2">
                  <span className="text-[9px] uppercase tracking-wider font-bold text-purple-300/85 block">
                    Open Tabs
                  </span>
                  <span className="font-display font-extrabold text-xs text-white block mt-0.5">
                    {formatPhpCurrency(metrics.openTabPhp)}
                  </span>
                  <span className="text-[9px] text-purple-300/65">
                    {metrics.openBoothCount} active
                  </span>
                </div>
              </div>
            </div>

            {/* Bar Speed & Queue Health */}
            <div className="grid grid-cols-3 gap-2 tabular-nums">
              <div className="rounded-2xl bg-plum/90 border border-purple-500/20 p-3">
                <span className="text-[9px] uppercase tracking-wider font-bold text-purple-300/75 block">
                  Bar Queue
                </span>
                <span
                  className={`font-display font-extrabold text-lg block mt-0.5 ${
                    metrics.waitingAtBarCount > 0 ? 'text-amber-300' : 'text-emerald-300'
                  }`}
                >
                  {metrics.waitingAtBarCount}
                </span>
                <span className="text-[9px] text-purple-300/65">waiting now</span>
              </div>

              <div className="rounded-2xl bg-plum/90 border border-purple-500/20 p-3">
                <span className="text-[9px] uppercase tracking-wider font-bold text-purple-300/75 block">
                  Bottles Poured
                </span>
                <span className="font-display font-extrabold text-lg text-white block mt-0.5">
                  {metrics.bottlesPouredCount}
                </span>
                <span className="text-[9px] text-purple-300/65">
                  {metrics.totalItemsPouredCount} items total
                </span>
              </div>

              <div className="rounded-2xl bg-plum/90 border border-purple-500/20 p-3">
                <span className="text-[9px] uppercase tracking-wider font-bold text-purple-300/75 block">
                  Avg Bar Speed
                </span>
                <span className="font-display font-extrabold text-lg text-cyan-200 block mt-0.5">
                  {metrics.avgFulfillmentLabel}
                </span>
                <span className="text-[9px] text-purple-300/65">Sent → Ready</span>
              </div>
            </div>

            {/* Top Bottles by Revenue */}
            <div className="rounded-2xl bg-plum/85 border border-purple-500/20 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-xs text-white uppercase tracking-wider">
                  Top Bottles by Revenue
                </h3>
                <span className="text-[10px] text-purple-300/70">Tonight</span>
              </div>

              {metrics.topBottles.length === 0 ? (
                <p className="text-[11px] text-purple-300/65 py-2 text-center">
                  No drink orders rung up yet tonight.
                </p>
              ) : (
                <div className="space-y-2">
                  {metrics.topBottles.slice(0, 4).map((bottle, idx) => {
                    const widthPct = Math.max(
                      8,
                      Math.round((bottle.revenuePhp / topBottleMaxRev) * 100)
                    );
                    return (
                      <div key={bottle.skuId} className="flex items-center gap-2.5">
                        <div className="w-8 h-8 shrink-0 rounded-xl bg-[#090514] border border-purple-500/25 overflow-hidden flex items-center justify-center">
                          {bottle.imageUrl ? (
                            <img
                              src={bottle.imageUrl}
                              alt=""
                              aria-hidden="true"
                              className="w-full h-full object-contain p-0.5"
                            />
                          ) : (
                            <span className="text-[10px] font-bold text-purple-300">
                              #{idx + 1}
                            </span>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
                            <span className="font-bold text-white truncate">
                              {bottle.name}{' '}
                              <span className="text-[10px] font-semibold text-purple-300">
                                ×{bottle.qty}
                              </span>
                            </span>
                            <span className="font-extrabold text-purple-100 shrink-0">
                              {formatPhpCurrency(bottle.revenuePhp)}
                            </span>
                          </div>
                          <div className="mt-1 w-full h-1.5 rounded-full bg-midnight overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-400 transition-all duration-300"
                              style={{ width: `${widthPct}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* VIP Server Sales Leaderboard */}
            <div className="rounded-2xl bg-plum/85 border border-purple-500/20 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-xs text-white uppercase tracking-wider">
                  VIP Staff Leaderboard
                </h3>
                <span className="text-[10px] text-purple-300/70">Marco • Ken • Bea</span>
              </div>

              <div className="space-y-2">
                {metrics.staffLeaderboard.map((staff, idx) => {
                  const pct =
                    staff.salesPhp > 0
                      ? Math.max(8, Math.round((staff.salesPhp / topStaffMaxSales) * 100))
                      : 0;
                  return (
                    <div key={staff.staffName} className="space-y-1">
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-5 h-5 rounded-md flex items-center justify-center text-[10px] font-extrabold ${
                              idx === 0 && staff.salesPhp > 0
                                ? 'bg-amber-400/25 text-amber-200 border border-amber-300/40'
                                : 'bg-midnight text-purple-300 border border-purple-500/20'
                            }`}
                          >
                            {idx + 1}
                          </span>
                          <span className="font-bold text-white truncate">{staff.staffName}</span>
                          <span className="text-[10px] text-purple-300/70">
                            {staff.ticketCount} {staff.ticketCount === 1 ? 'tkt' : 'tkts'}
                          </span>
                        </div>
                        <span className="font-extrabold text-white shrink-0">
                          {formatPhpCurrency(staff.salesPhp)}
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-midnight overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            idx === 0
                              ? 'bg-gradient-to-r from-amber-400 to-fuchsia-400'
                              : 'bg-gradient-to-r from-purple-500 to-cyan-400'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* ============================================================= */}
        {/* 2. STAFF ATTENDANCE & SHIFT ROSTER (GEOFENCED + OVERRIDE)     */}
        {/* ============================================================= */}
        {showRoster && (
          <section
            aria-label="Staff Attendance and Shift Roster"
            className="rounded-2xl bg-plum/85 border border-purple-500/25 p-3.5 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display font-bold text-xs text-white uppercase tracking-wider">
                  Staff Attendance &amp; Shift Roster
                </h3>
                <p className="text-[10px] text-purple-300/75 mt-0.5">
                  75m Interpol Cebu GPS perimeter &amp; shift schedule gate
                </p>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-[10px] font-extrabold text-emerald-200 tabular-nums">
                {clockedInCount}/{rosterList.length} On Duty
              </span>
            </div>

            <div className="space-y-2">
              {rosterList.map((emp) => {
                const elig = evaluateClockInEligibility(emp);
                const isBlocked = !emp.clockedIn && !elig.canClockIn;
                const needsOverrideControl = !emp.inSchedule || emp.ownerShiftOverride;

                return (
                  <div
                    key={emp.id}
                    className={`rounded-xl p-3 border space-y-2 transition-colors ${
                      emp.clockedIn
                        ? 'bg-emerald-950/25 border-emerald-500/30'
                        : isBlocked
                          ? 'bg-rose-950/30 border-rose-500/35'
                          : 'bg-midnight/85 border-purple-500/20'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-display font-extrabold text-xs text-white">
                            {emp.name}
                          </span>
                          {emp.ownerShiftOverride && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/25 border border-amber-400/45 text-[8px] font-extrabold uppercase text-amber-200">
                              Override Approved
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-purple-300/80 tabular-nums mt-0.5">
                          Shift: {emp.shiftWindow} •{' '}
                          {emp.clockedIn
                            ? `In ${formatClockTime(emp.clockedInAt)} (${formatClockDuration(
                                emp.clockedInAt,
                                nowMs
                              )})`
                            : emp.clockedOutAt
                              ? `Out ${formatClockTime(emp.clockedOutAt)}`
                              : 'Not clocked in yet'}
                        </p>
                      </div>

                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase border ${
                          emp.clockedIn
                            ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                            : isBlocked
                              ? 'bg-rose-500/25 border-rose-400/55 text-rose-100'
                              : 'bg-cyan-500/20 border-cyan-400/45 text-cyan-200'
                        }`}
                      >
                        {emp.clockedIn
                          ? 'Clocked In'
                          : isBlocked
                            ? 'Blocked'
                            : 'Ready'}
                      </span>
                    </div>

                    {/* Geofence Telemetry Pill */}
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border font-bold ${
                          elig.withinGeofence
                            ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                            : 'bg-rose-500/20 border-rose-400/45 text-rose-200'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            elig.withinGeofence ? 'bg-emerald-400' : 'bg-rose-400'
                          }`}
                        />
                        {elig.withinGeofence
                          ? `GPS Verified • ${elig.distanceLabel}`
                          : `Outside Perimeter • ${elig.distanceLabel} away`}
                      </span>
                      <span className="text-purple-300/70 truncate">{emp.locationLabel}</span>
                    </div>

                    {/* Blocked Clock-In Attempt Alert */}
                    {emp.blockedAttemptCount > 0 && (
                      <div className="rounded-lg bg-rose-950/60 border border-rose-500/35 px-2.5 py-2 space-y-0.5">
                        <div className="flex items-center justify-between gap-2 text-[10px]">
                          <span className="font-extrabold text-rose-200 uppercase tracking-wider">
                            Blocked Clock-In Alert ({emp.blockedAttemptCount})
                          </span>
                          <span className="font-mono text-rose-300/80 tabular-nums">
                            {formatAuditTime(emp.lastBlockedAttemptAt)}
                          </span>
                        </div>
                        {emp.lastBlockedReason && (
                          <p className="text-[10px] text-rose-100/85 leading-snug">
                            {emp.lastBlockedReason}
                          </p>
                        )}
                      </div>
                    )}

                    {/* One-Tap Owner Shift Override for Unscheduled / Blocked Staff */}
                    {needsOverrideControl && (
                      <button
                        type="button"
                        onClick={() => onToggleShiftOverride(emp.id)}
                        className={`w-full py-2 px-3 rounded-xl border text-[11px] font-extrabold transition-all active:scale-[0.99] ${
                          emp.ownerShiftOverride
                            ? 'bg-white/5 hover:bg-rose-500/20 border-amber-400/40 text-amber-200'
                            : 'bg-gradient-to-r from-amber-500/90 to-orange-500/90 hover:brightness-110 border-amber-300/60 text-midnight shadow-[0_4px_16px_rgba(245,158,11,0.28)]'
                        }`}
                      >
                        {emp.ownerShiftOverride
                          ? `Revoke Shift Override for ${emp.shortName}`
                          : `Approve Shift Override for ${emp.shortName}`}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* ============================================================= */}
        {/* 3. 86 / OUT-OF-STOCK BOTTLE TOGGLES                           */}
        {/* ============================================================= */}
        {showStock && (
          <section
            aria-label="86 Out of Stock Controls"
            className="rounded-2xl bg-plum/85 border border-purple-500/20 p-3.5 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display font-bold text-xs text-white uppercase tracking-wider">
                  86 / Out-of-Stock Controls
                </h3>
                <p className="text-[10px] text-purple-300/75 mt-0.5">
                  Instant live disable on the Staff Order menu
                </p>
              </div>
              {metrics.outOfStockCount > 0 && (
                <button
                  type="button"
                  onClick={onRestoreAllStock}
                  className="px-2 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-[10px] font-bold text-emerald-200 transition-colors"
                >
                  Restore All
                </button>
              )}
            </div>

            <div className="space-y-1.5">
              {VIP_DRINK_CATALOG.map((item) => {
                const isOut = Boolean(outOfStockSkus[item.sku_id]);
                return (
                  <div
                    key={item.sku_id}
                    className={`rounded-xl px-2.5 py-2 border flex items-center justify-between gap-2.5 transition-colors ${
                      isOut
                        ? 'bg-rose-950/35 border-rose-500/35'
                        : 'bg-midnight/80 border-purple-500/15'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-8 h-8 shrink-0 rounded-lg bg-[#090514] border border-purple-500/20 overflow-hidden flex items-center justify-center ${
                          isOut ? 'opacity-45 grayscale' : ''
                        }`}
                      >
                        {item.imageUrl && (
                          <img
                            src={item.imageUrl}
                            alt=""
                            aria-hidden="true"
                            className="w-full h-full object-contain p-0.5"
                          />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p
                          className={`text-xs font-bold truncate ${
                            isOut ? 'text-rose-200/80 line-through' : 'text-white'
                          }`}
                        >
                          {item.shortName}
                        </p>
                        <p className="text-[10px] text-purple-300/70 tabular-nums">
                          {formatPhpCurrency(item.unit_price_php)} • {item.category}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={!isOut}
                      onClick={() => onToggleOutOfStock(item.sku_id)}
                      className={`shrink-0 px-2.5 py-1.5 rounded-xl border text-[10px] font-extrabold transition-all active:scale-95 ${
                        isOut
                          ? 'bg-rose-500/25 border-rose-400/60 text-rose-100 shadow-[0_0_12px_rgba(244,63,94,0.28)]'
                          : 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200 hover:bg-emerald-500/25'
                      }`}
                    >
                      {isOut ? "86'd (Sold Out)" : 'In Stock'}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* ============================================================= */}
        {/* 3. DYNAMIC BOOTH MINIMUM SPEND ADJUSTER                       */}
        {/* ============================================================= */}
        {showBooths && (
          <section
            aria-label="Dynamic Booth Minimum Spend Adjuster"
            className="rounded-2xl bg-plum/85 border border-purple-500/20 p-3.5 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display font-bold text-xs text-white uppercase tracking-wider">
                  Dynamic Booth Minimums
                </h3>
                <p className="text-[10px] text-purple-300/75 mt-0.5">
                  Live updates Order progress &amp; Customer Tab math
                </p>
              </div>
              {metrics.adjustedBoothMinsCount > 0 && (
                <button
                  type="button"
                  onClick={onResetBoothMinSpends}
                  className="px-2 py-1 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 border border-purple-400/35 text-[10px] font-bold text-purple-100 transition-colors"
                >
                  Reset Mins
                </button>
              )}
            </div>

            <div className="space-y-2">
              {tablesWithLiveSpend.map((table) => {
                const defaultMin =
                  INTERPOL_VIP_TABLES.find((t) => t.code === table.code)?.minSpendPhp ??
                  table.minSpendPhp;
                const isModified = customMinSpends[table.code] !== undefined;
                const isExpanded = expandedBoothCode === table.code;

                return (
                  <div
                    key={table.code}
                    className={`rounded-xl p-2.5 border space-y-2 transition-colors ${
                      isModified
                        ? 'bg-velvet/75 border-purple-400/45'
                        : 'bg-midnight/80 border-purple-500/15'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedBoothCode((prev) =>
                            prev === table.code ? null : table.code
                          )
                        }
                        className="text-left min-w-0 flex-1"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="font-display font-extrabold text-xs text-white">
                            Booth {table.code}
                          </span>
                          {isModified && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-[8px] font-extrabold uppercase text-amber-200">
                              Custom
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-purple-300/75 truncate tabular-nums">
                          {table.guestName} • Spent {formatPhpCurrency(table.currentSpendPhp)} /{' '}
                          <strong className="text-white">
                            {formatPhpCurrency(table.minSpendPhp)}
                          </strong>
                        </p>
                      </button>

                      {/* -₱2,500 / +₱2,500 Steppers */}
                      <div className="flex items-center gap-1 shrink-0 tabular-nums">
                        <button
                          type="button"
                          aria-label={`Decrease Booth ${table.code} minimum by 2500 pesos`}
                          onClick={() =>
                            onAdjustBoothMinSpend(
                              table.code,
                              Math.max(0, table.minSpendPhp - 2500)
                            )
                          }
                          className="px-2 py-1.5 rounded-lg bg-plum hover:bg-velvet active:scale-95 border border-purple-500/30 text-[10px] font-extrabold text-purple-100"
                        >
                          -₱2.5k
                        </button>
                        <button
                          type="button"
                          aria-label={`Increase Booth ${table.code} minimum by 2500 pesos`}
                          onClick={() =>
                            onAdjustBoothMinSpend(table.code, table.minSpendPhp + 2500)
                          }
                          className="px-2 py-1.5 rounded-lg bg-purple-600/35 hover:bg-purple-600/50 active:scale-95 border border-purple-400/45 text-[10px] font-extrabold text-white"
                        >
                          +₱2.5k
                        </button>
                      </div>
                    </div>

                    {/* Quick Presets Drawer (Tap booth name to toggle, or always shown when modified) */}
                    {(isExpanded || isModified) && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-purple-500/15">
                        {QUICK_MIN_PRESETS.map((preset) => {
                          const active = table.minSpendPhp === preset;
                          return (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => onAdjustBoothMinSpend(table.code, preset)}
                              className={`px-2 py-1 rounded-lg text-[10px] font-bold tabular-nums border transition-colors ${
                                active
                                  ? 'bg-purple-500 border-purple-300 text-white'
                                  : 'bg-midnight border-purple-500/25 text-purple-200 hover:border-purple-400'
                              }`}
                            >
                              ₱{preset / 1000}k
                            </button>
                          );
                        })}
                        {isModified && (
                          <button
                            type="button"
                            onClick={() => onAdjustBoothMinSpend(table.code, defaultMin)}
                            className="ml-auto text-[10px] font-semibold text-purple-300/80 hover:text-white underline"
                          >
                            Default ({formatPhpCurrency(defaultMin)})
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* ============================================================= */}
        {/* 4. SHRINKAGE & MANUAL OVERRIDE AUDIT LOG                      */}
        {/* ============================================================= */}
        {showAudit && (
          <section
            aria-label="Override and Void Audit Log"
            className="rounded-2xl bg-plum/85 border border-amber-500/25 p-3.5 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display font-bold text-xs text-white uppercase tracking-wider">
                  Override &amp; Void Audit
                </h3>
                <p className="text-[10px] text-amber-200/75 mt-0.5">
                  Manual off-network pours &amp; recalled bar tickets
                </p>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums border ${
                  metrics.auditEntries.length > 0
                    ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                    : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                }`}
              >
                {metrics.auditEntries.length} flagged
              </span>
            </div>

            {metrics.auditEntries.length === 0 ? (
              <div className="rounded-xl bg-midnight/75 border border-emerald-500/20 p-4 text-center space-y-1">
                <p className="text-xs font-bold text-emerald-200">Zero Shrinkage Flags Tonight</p>
                <p className="text-[11px] text-purple-300/70">
                  All drink tickets have flowed cleanly through Bar Dispatch with no manual
                  overrides or recalls.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {metrics.auditEntries.map(({ ticket, reason, totalPhp, eventTimestamp }) => (
                  <button
                    key={`${ticket.idempotency_key}-${reason}`}
                    type="button"
                    onClick={() => onInspectTicket(ticket.idempotency_key)}
                    className="w-full text-left rounded-xl bg-midnight/85 hover:bg-velvet/70 border border-amber-500/30 p-3 space-y-1.5 transition-colors cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-display font-extrabold text-xs text-white">
                          Booth {ticket.table_id}
                        </span>
                        <span className="text-[10px] text-purple-300/75 ml-1.5">
                          {ticket.staff_name || 'VIP Runner'}
                        </span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase shrink-0 border ${
                          reason === 'manual_override'
                            ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                            : 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                        }`}
                      >
                        {reason === 'manual_override' ? 'Run Manually' : 'Recalled'}
                      </span>
                    </div>

                    <p className="text-[11px] text-purple-100/90 leading-snug">
                      {ticket.items.map((i) => `${i.qty}× ${i.name}`).join(', ')}
                    </p>

                    <div className="flex items-center justify-between text-[10px] tabular-nums pt-1 border-t border-purple-500/15">
                      <span className="font-extrabold text-amber-200">
                        {formatPhpCurrency(totalPhp)}
                      </span>
                      <span className="font-mono text-purple-300/70">
                        {formatAuditTime(eventTimestamp)}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}
      </div>

      {/* End-of-Night Shift Z-Read Modal */}
      <ShiftZReadModal
        open={zReadOpen}
        data={metrics.zReadData}
        onClose={() => setZReadOpen(false)}
      />
    </div>
  );
}
