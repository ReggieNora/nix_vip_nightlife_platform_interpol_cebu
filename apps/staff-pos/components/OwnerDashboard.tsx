'use client';

import { useMemo, useState } from 'react';
import {
  formatPhpCurrency,
  INTERPOL_VIP_TABLES,
  isSpiritBottleCategory,
  MENU_CATEGORIES,
  MENU_CATEGORY_LABELS,
  parseCartSkuKey,
  VIP_DRINK_CATALOG,
  type DrinkCatalogCategory,
  type DrinkTicket,
  type StaffTableSnapshot,
} from '@nix/database';
import { formatPaymentMethodLabel, type SettledTabRecord } from './CustomerTabModal';
import type { CompDiscountRequest } from './compRequests';
import { ShiftZReadModal, type ShiftZReadData } from './ShiftZReadModal';
import {
  evaluateClockInEligibility,
  formatClockDuration,
  formatClockTime,
  type StaffAttendanceRecord,
  type StaffProfileId,
} from './staffAttendance';

export interface LiveTableWithSpend extends StaffTableSnapshot {
  grossSpendPhp: number;
  approvedCompPhp: number;
  pendingCompCount: number;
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
  compRequests: CompDiscountRequest[];
  nowMs: number;
  zReadOpen: boolean;
  staffRole?: 'owner' | 'gm' | 'staff';
  onCloseZRead: () => void;
  onToggleOutOfStock: (skuId: string) => void;
  onRestoreAllStock: () => void;
  onAdjustBoothMinSpend: (tableCode: string, nextMinPhp: number) => void;
  onResetBoothMinSpends: () => void;
  onToggleShiftOverride: (id: StaffProfileId) => void;
  onApproveCompRequest: (id: string) => void;
  onDeclineCompRequest: (id: string) => void;
  onOpenDirectComp: () => void;
  onInspectTicket: (idempotencyKey: string) => void;
}

type OwnerSectionTab = 'pulse' | 'roster' | 'stock' | 'booths' | 'audit';
type PulseSubTab = 'bottles' | 'staff';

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
  compRequests,
  nowMs,
  zReadOpen,
  staffRole = 'owner',
  onCloseZRead,
  onToggleOutOfStock,
  onRestoreAllStock,
  onAdjustBoothMinSpend,
  onResetBoothMinSpends,
  onToggleShiftOverride,
  onApproveCompRequest,
  onDeclineCompRequest,
  onOpenDirectComp,
  onInspectTicket,
}: OwnerDashboardProps) {
  const [section, setSection] = useState<OwnerSectionTab>('pulse');
  const [pulseSubTab, setPulseSubTab] = useState<PulseSubTab>('bottles');
  const [expandedBoothCode, setExpandedBoothCode] = useState<string | null>(null);

  const [stockFilterCat, setStockFilterCat] = useState<'all' | DrinkCatalogCategory>('all');
  const [stockSearch, setStockSearch] = useState('');
  const [inspectReceiptRecord, setInspectReceiptRecord] = useState<SettledTabRecord | null>(null);

  const filteredStockCatalog = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    return VIP_DRINK_CATALOG.filter((item) => {
      if (stockFilterCat !== 'all' && item.category !== stockFilterCat) return false;
      if (!q) return true;
      return item.name.toLowerCase().includes(q) || item.shortName.toLowerCase().includes(q);
    });
  }, [stockFilterCat, stockSearch]);

  const metrics = useMemo(() => {
    const settledList = Object.values(settledTabs).sort(
      (a, b) => new Date(b.settledAt).getTime() - new Date(a.settledAt).getTime()
    );
    const settledGcashRecords = settledList.filter(
      (r) => r.method === 'instapay' || r.method === 'gcash'
    );
    const settledCashRecords = settledList.filter((r) => r.method === 'cash');
    const settledCardRecords = settledList.filter((r) => r.method === 'card_terminal');

    const settledGcashPhp = settledGcashRecords.reduce((sum, r) => sum + r.amountPaidPhp, 0);
    const settledCashPhp = settledCashRecords.reduce((sum, r) => sum + r.amountPaidPhp, 0);
    const settledCardPhp = settledCardRecords.reduce((sum, r) => sum + r.amountPaidPhp, 0);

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

    const grossRevenuePhp = settledGcashPhp + settledCashPhp + settledCardPhp + openTabPhp;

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
          const parsed = parseCartSkuKey(item.sku_id);
          const catalogEntry = CATALOG_MAP.get(parsed.baseSlug);
          const isBottle = catalogEntry
            ? parsed.serveMode !== 'shot' && isSpiritBottleCategory(catalogEntry.category)
            : item.unit_price_php >= 2000;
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
        const parsed = parseCartSkuKey(item.sku_id);
        const catalogEntry = CATALOG_MAP.get(parsed.baseSlug);
        const displayName = catalogEntry?.shortName || item.name;
        const rev = item.qty * item.unit_price_php;
        const isBottle = catalogEntry
          ? parsed.serveMode !== 'shot' && isSpiritBottleCategory(catalogEntry.category)
          : item.unit_price_php >= 2000;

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
      settledList,
      settledGcashPhp,
      settledGcashCount: settledGcashRecords.length,
      settledCashPhp,
      settledCashCount: settledCashRecords.length,
      settledCardPhp,
      settledCardCount: settledCardRecords.length,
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

  const pendingCompRequests = useMemo(
    () =>
      compRequests
        .filter((r) => r.status === 'pending')
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [compRequests]
  );

  const resolvedCompRequests = useMemo(
    () =>
      compRequests
        .filter((r) => r.status !== 'pending')
        .sort(
          (a, b) =>
            new Date(b.resolvedAt || b.createdAt).getTime() -
            new Date(a.resolvedAt || a.createdAt).getTime()
        ),
    [compRequests]
  );

  const auditPillCount = pendingCompRequests.length + metrics.auditEntries.length;

  return (
    <div className="relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Pinned Compact KPI Summary + Exclusive Section Tabs */}
      <div className="shrink-0 px-3.5 pt-2.5 pb-2 space-y-2 border-b border-purple-500/15">
        {/* Nightly Gross Revenue Hero Card (Hidden for restricted GM role) */}
        <section aria-label="Live Floor and Revenue KPIs" className="space-y-2">
          {staffRole === 'gm' ? (
            <div className="rounded-2xl bg-gradient-to-br from-velvet via-plum to-midnight border border-amber-400/35 p-3 flex items-center justify-between gap-2">
              <div>
                <span className="text-[9px] uppercase tracking-[0.2em] font-extrabold text-amber-300 block">
                  GM Operational Mode
                </span>
                <p className="text-xs font-bold text-white mt-0.5">
                  Floor Ops, Comps &amp; Reconciliation Active • Payouts Owner Only
                </p>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-[9px] font-extrabold uppercase text-amber-200">
                GM
              </span>
            </div>
          ) : (
            <div className="rounded-2xl bg-gradient-to-br from-velvet via-plum to-midnight border border-purple-400/35 p-3 space-y-2 shadow-[0_10px_28px_rgba(139,92,246,0.18)]">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[9px] uppercase tracking-[0.2em] font-extrabold text-purple-300/85 block">
                  Nightly Gross Revenue
                </span>
                <p className="font-display font-extrabold text-2xl text-white tabular-nums leading-tight mt-0.5 tracking-tight">
                  {formatPhpCurrency(metrics.grossRevenuePhp)}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-[9px] font-extrabold uppercase text-emerald-200">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Live Feed
              </span>
            </div>

            {/* 4-Way Revenue Breakdown (InstaPay QR | Cash | Card POS | Open Tabs) */}
            <div className="grid grid-cols-4 gap-1.5 pt-1.5 border-t border-purple-500/20 tabular-nums">
              <div className="rounded-xl bg-midnight/85 border border-cyan-400/25 px-2 py-1.5">
                <span className="text-[7.5px] uppercase tracking-wider font-bold text-cyan-300/85 block truncate">
                  InstaPay
                </span>
                <span className="font-display font-extrabold text-[11px] text-white block mt-0.5 truncate">
                  {formatPhpCurrency(metrics.settledGcashPhp)}
                </span>
                <span className="text-[8.5px] text-cyan-200/65 leading-none block mt-0.5">
                  {metrics.settledGcashCount} {metrics.settledGcashCount === 1 ? 'bill' : 'bills'}
                </span>
              </div>

              <div className="rounded-xl bg-midnight/85 border border-emerald-400/25 px-2 py-1.5">
                <span className="text-[7.5px] uppercase tracking-wider font-bold text-emerald-300/85 block truncate">
                  Cash
                </span>
                <span className="font-display font-extrabold text-[11px] text-white block mt-0.5 truncate">
                  {formatPhpCurrency(metrics.settledCashPhp)}
                </span>
                <span className="text-[8.5px] text-emerald-200/65 leading-none block mt-0.5">
                  {metrics.settledCashCount} {metrics.settledCashCount === 1 ? 'bill' : 'bills'}
                </span>
              </div>

              <div className="rounded-xl bg-midnight/85 border border-fuchsia-400/25 px-2 py-1.5">
                <span className="text-[7.5px] uppercase tracking-wider font-bold text-fuchsia-300/85 block truncate">
                  Card POS
                </span>
                <span className="font-display font-extrabold text-[11px] text-white block mt-0.5 truncate">
                  {formatPhpCurrency(metrics.settledCardPhp)}
                </span>
                <span className="text-[8.5px] text-fuchsia-200/65 leading-none block mt-0.5">
                  {metrics.settledCardCount} {metrics.settledCardCount === 1 ? 'slip' : 'slips'}
                </span>
              </div>

              <div className="rounded-xl bg-midnight/85 border border-purple-400/25 px-2 py-1.5">
                <span className="text-[7.5px] uppercase tracking-wider font-bold text-purple-300/85 block truncate">
                  Open Tabs
                </span>
                <span className="font-display font-extrabold text-[11px] text-white block mt-0.5 truncate">
                  {formatPhpCurrency(metrics.openTabPhp)}
                </span>
                <span className="text-[8.5px] text-purple-300/65 leading-none block mt-0.5">
                  {metrics.openBoothCount} active
                </span>
              </div>
            </div>
          </div>
          )}

          {/* Bar Speed & Queue Health (Compact 3-Column Strip) */}
          <div className="grid grid-cols-3 gap-1.5 tabular-nums">
            <div className="rounded-xl bg-plum/90 border border-purple-500/20 px-2.5 py-2">
              <span className="text-[8px] uppercase tracking-wider font-bold text-purple-300/75 block">
                Bar Queue
              </span>
              <span
                className={`font-display font-extrabold text-base leading-tight block mt-0.5 ${
                  metrics.waitingAtBarCount > 0 ? 'text-amber-300' : 'text-emerald-300'
                }`}
              >
                {metrics.waitingAtBarCount}
              </span>
              <span className="text-[9px] text-purple-300/65 leading-none block mt-0.5">
                waiting now
              </span>
            </div>

            <div className="rounded-xl bg-plum/90 border border-purple-500/20 px-2.5 py-2">
              <span className="text-[8px] uppercase tracking-wider font-bold text-purple-300/75 block">
                Bottles Poured
              </span>
              <span className="font-display font-extrabold text-base text-white leading-tight block mt-0.5">
                {metrics.bottlesPouredCount}
              </span>
              <span className="text-[9px] text-purple-300/65 leading-none block mt-0.5">
                {metrics.totalItemsPouredCount} items total
              </span>
            </div>

            <div className="rounded-xl bg-plum/90 border border-purple-500/20 px-2.5 py-2">
              <span className="text-[8px] uppercase tracking-wider font-bold text-purple-300/75 block">
                Avg Bar Speed
              </span>
              <span className="font-display font-extrabold text-base text-cyan-200 leading-tight block mt-0.5">
                {metrics.avgFulfillmentLabel}
              </span>
              <span className="text-[9px] text-purple-300/65 leading-none block mt-0.5">
                Sent → Ready
              </span>
            </div>
          </div>
        </section>

        {/* Exclusive Single-Section Tab Pills */}
        <div
          role="tablist"
          aria-label="Owner command sections"
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5"
        >
          {(
            [
              { id: 'pulse', label: 'Pulse' },
              {
                id: 'roster',
                label:
                  totalBlockedAttempts > 0
                    ? `Roster (${clockedInCount}/3 • ${totalBlockedAttempts}!)`
                    : `Roster (${clockedInCount}/3)`,
              },
              {
                id: 'stock',
                label:
                  metrics.outOfStockCount > 0
                    ? `86 Stock (${metrics.outOfStockCount})`
                    : '86 Stock',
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
                label: auditPillCount > 0 ? `Audit (${auditPillCount})` : 'Audit',
                hasPendingAlert: pendingCompRequests.length > 0,
              },
            ] as readonly { id: OwnerSectionTab; label: string; hasPendingAlert?: boolean }[]
          ).map((pill) => {
            const active = section === pill.id;
            const highlightPending = Boolean(pill.hasPendingAlert);
            return (
              <button
                key={pill.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSection(pill.id)}
                className={`shrink-0 px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all inline-flex items-center gap-1.5 ${
                  active
                    ? 'bg-amber-500/25 border border-amber-400/55 text-amber-100 shadow-[0_0_12px_rgba(245,158,11,0.2)]'
                    : highlightPending
                      ? 'bg-amber-500/15 border border-amber-400/45 text-amber-200 shadow-[0_0_10px_rgba(245,158,11,0.16)]'
                      : 'bg-plum/85 border border-purple-500/20 text-purple-300/80 hover:text-white'
                }`}
              >
                {highlightPending && (
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-300 animate-pulse" />
                )}
                <span>{pill.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Single-Section Panel */}
      <div className="flex-1 min-h-0 overflow-y-auto thin-scroll px-3.5 py-2.5 pb-4">
        {/* ============================================================= */}
        {/* TAB 1: PULSE (TOP BOTTLES | VIP STAFF LEADERBOARD)            */}
        {/* ============================================================= */}
        {section === 'pulse' && (
          <section
            role="tabpanel"
            aria-label="Tonight's Pulse"
            className="rounded-2xl bg-plum/85 border border-purple-500/20 p-3 space-y-2.5"
          >
            {/* Segmented Sub-Toggle */}
            <div className="flex items-center justify-between gap-2">
              <div
                role="tablist"
                aria-label="Pulse view toggle"
                className="inline-flex rounded-xl bg-midnight/90 border border-purple-500/25 p-0.5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={pulseSubTab === 'bottles'}
                  onClick={() => setPulseSubTab('bottles')}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold transition-all ${
                    pulseSubTab === 'bottles'
                      ? 'bg-purple-600 text-white shadow'
                      : 'text-purple-300/75 hover:text-white'
                  }`}
                >
                  Top Bottles
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={pulseSubTab === 'staff'}
                  onClick={() => setPulseSubTab('staff')}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold transition-all ${
                    pulseSubTab === 'staff'
                      ? 'bg-purple-600 text-white shadow'
                      : 'text-purple-300/75 hover:text-white'
                  }`}
                >
                  Leaderboard
                </button>
              </div>

              <span className="text-[10px] text-purple-300/70 font-semibold">
                {pulseSubTab === 'bottles' ? 'By Revenue' : 'Marco • Ken • Bea'}
              </span>
            </div>

            {pulseSubTab === 'bottles' ? (
              metrics.topBottles.length === 0 ? (
                <p className="text-[11px] text-purple-300/65 py-6 text-center">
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
              )
            ) : (
              <div className="space-y-2.5 pt-0.5">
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
            )}
          </section>
        )}

        {/* ============================================================= */}
        {/* TAB 2: STAFF ATTENDANCE & SHIFT ROSTER (GEOFENCED + OVERRIDE) */}
        {/* ============================================================= */}
        {section === 'roster' && (
          <section
            role="tabpanel"
            aria-label="Staff Attendance and Shift Roster"
            className="rounded-2xl bg-plum/85 border border-purple-500/25 p-3 space-y-2"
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
        {section === 'stock' && (
          <section
            role="tabpanel"
            aria-label="86 Out of Stock Controls"
            className="rounded-2xl bg-plum/85 border border-purple-500/20 p-3 space-y-2"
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
              <input
                type="search"
                value={stockSearch}
                onChange={(e) => setStockSearch(e.target.value)}
                placeholder="Filter 86 menu items…"
                className="w-full rounded-xl bg-[#07040E] border border-purple-900/45 px-2.5 py-1.5 text-[11px] text-white placeholder:text-purple-300/45 focus:outline-none focus:border-purple-400/70"
              />
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
                <button
                  type="button"
                  onClick={() => setStockFilterCat('all')}
                  className={`shrink-0 px-2 py-0.5 rounded-lg text-[9.5px] font-bold ${
                    stockFilterCat === 'all'
                      ? 'bg-purple-500 text-white'
                      : 'bg-midnight/85 border border-purple-500/20 text-purple-300/80'
                  }`}
                >
                  All
                </button>
                {MENU_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setStockFilterCat(cat.id)}
                    className={`shrink-0 px-2 py-0.5 rounded-lg text-[9.5px] font-bold ${
                      stockFilterCat === cat.id
                        ? 'bg-purple-500 text-white'
                        : 'bg-midnight/85 border border-purple-500/20 text-purple-300/80'
                    }`}
                  >
                    {cat.shortLabel}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 max-h-[340px] overflow-y-auto thin-scroll pr-0.5">
              {filteredStockCatalog.map((item) => {
                const isOut = Boolean(outOfStockSkus[item.sku_id]);
                return (
                  <div
                    key={item.sku_id}
                    className={`rounded-xl px-2.5 py-2 border flex items-center justify-between gap-2.5 transition-colors ${
                      isOut
                        ? 'bg-rose-950/35 border-rose-500/35'
                        : 'bg-[#07040E] border-purple-900/40'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-8 h-8 shrink-0 rounded-lg bg-[#05030A] border border-purple-900/40 overflow-hidden flex items-center justify-center ${
                          isOut ? 'opacity-45 grayscale' : ''
                        }`}
                      >
                        {item.imageUrl && (
                          <img
                            src={item.imageUrl}
                            alt=""
                            aria-hidden="true"
                            loading="lazy"
                            className="w-full h-full object-contain p-0.5 mix-blend-lighten"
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
                          {formatPhpCurrency(item.unit_price_php)} • {MENU_CATEGORY_LABELS[item.category]}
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
        {section === 'booths' && (
          <section
            role="tabpanel"
            aria-label="Dynamic Booth Minimum Spend Adjuster"
            className="rounded-2xl bg-plum/85 border border-purple-500/20 p-3 space-y-2"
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
        {/* 4. COMP APPROVALS, DIRECT GM COMP & OVERRIDE AUDIT LOG        */}
        {/* ============================================================= */}
        {section === 'audit' && (
          <div role="tabpanel" aria-label="Comp approvals and Audit Log" className="space-y-2.5">
            {/* Compact Direct GM Comp / Discount Control */}
            <button
              type="button"
              onClick={onOpenDirectComp}
              className="w-full py-2.5 px-3.5 rounded-2xl bg-gradient-to-r from-amber-500/20 via-amber-400/15 to-yellow-500/20 hover:from-amber-500/30 hover:to-yellow-500/30 active:scale-[0.99] border border-amber-400/45 text-amber-100 font-display font-extrabold text-xs tracking-wide flex items-center justify-center gap-2 shadow-[0_0_18px_rgba(245,158,11,0.14)] transition-all"
            >
              <svg
                className="w-3.5 h-3.5 text-amber-300"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 5v14M5 12h14" />
              </svg>
              <span>+ Direct Table Comp / Discount</span>
            </button>

            {/* Pending Comp & Discount Requests Queue */}
            <section
              aria-label="Pending Comp and Discount Requests"
              className={`rounded-2xl p-3 space-y-2 border ${
                pendingCompRequests.length > 0
                  ? 'bg-amber-950/25 border-amber-400/40 shadow-[0_0_20px_rgba(245,158,11,0.1)]'
                  : 'bg-plum/85 border-purple-500/20'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display font-bold text-xs text-white uppercase tracking-wider">
                    Pending Comp &amp; Discount Requests
                  </h3>
                  <p className="text-[10px] text-amber-200/75 mt-0.5">
                    Staff requests awaiting Owner / GM approval
                  </p>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums border ${
                    pendingCompRequests.length > 0
                      ? 'bg-amber-500/25 border-amber-300/60 text-amber-100'
                      : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                  }`}
                >
                  {pendingCompRequests.length} waiting
                </span>
              </div>

              {pendingCompRequests.length === 0 ? (
                <div className="rounded-xl bg-midnight/75 border border-purple-500/15 px-3 py-3 text-center">
                  <p className="text-[11px] font-semibold text-purple-200/80">
                    No pending staff comp or discount requests.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {pendingCompRequests.map((req) => (
                    <div
                      key={req.id}
                      className="rounded-xl bg-midnight/90 border border-amber-400/35 p-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center flex-wrap gap-1.5">
                            <span className="font-display font-extrabold text-xs text-white">
                              Booth {req.tableCode}
                            </span>
                            <span className="text-[10px] text-purple-300/75 truncate">
                              • {req.guestName}
                            </span>
                          </div>
                          <p className="text-[10px] text-amber-200/85 mt-0.5">
                            Requested by <strong className="text-white">{req.requestedByShort}</strong> •{' '}
                            <span className="font-mono text-purple-300/70">
                              {formatAuditTime(req.createdAt)}
                            </span>
                          </p>
                        </div>

                        <span className="shrink-0 px-2 py-0.5 rounded-full bg-purple-500/20 border border-purple-400/35 text-[9px] font-bold text-purple-100">
                          {req.reason}
                        </span>
                      </div>

                      <div className="rounded-lg bg-plum/75 border border-amber-400/20 px-2.5 py-2 flex items-center justify-between gap-2 tabular-nums">
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-amber-100 leading-snug">
                            {req.offerSummary}
                          </p>
                          {req.note && (
                            <p className="text-[10px] text-purple-200/75 mt-0.5 truncate">
                              “{req.note}”
                            </p>
                          )}
                        </div>
                        <span className="shrink-0 font-display font-extrabold text-xs text-amber-300">
                          -{formatPhpCurrency(req.discountAmountPhp)}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => onApproveCompRequest(req.id)}
                          className="py-2 rounded-xl bg-gradient-to-r from-emerald-500 via-emerald-400 to-amber-300 hover:brightness-110 active:scale-[0.98] text-midnight font-display font-extrabold text-[11px] shadow-[0_4px_16px_rgba(16,185,129,0.28)] transition-all"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeclineCompRequest(req.id)}
                          className="py-2 rounded-xl bg-rose-950/55 hover:bg-rose-900/60 active:scale-[0.98] border border-rose-500/40 text-rose-200 font-display font-bold text-[11px] transition-all"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Historical Audit Trail (Comp Approvals + Manual Overrides & Recalls) */}
            <section
              aria-label="Override, Comp and Void Audit Trail"
              className="rounded-2xl bg-plum/85 border border-purple-500/20 p-3 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display font-bold text-xs text-white uppercase tracking-wider">
                    Audit Trail &amp; Overrides
                  </h3>
                  <p className="text-[10px] text-purple-300/75 mt-0.5">
                    Comp resolutions, manual pours &amp; recalled tickets
                  </p>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums border ${
                    metrics.auditEntries.length + resolvedCompRequests.length > 0
                      ? 'bg-amber-500/20 border-amber-400/45 text-amber-200'
                      : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                  }`}
                >
                  {metrics.auditEntries.length + resolvedCompRequests.length} logged
                </span>
              </div>

              {metrics.auditEntries.length === 0 && resolvedCompRequests.length === 0 ? (
                <div className="rounded-xl bg-midnight/75 border border-emerald-500/20 p-4 text-center space-y-1">
                  <p className="text-xs font-bold text-emerald-200">Clean Audit Trail Tonight</p>
                  <p className="text-[11px] text-purple-300/70">
                    No resolved comps, manual overrides, or bar recalls logged yet.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {/* Resolved Comp & Discount Audit Entries */}
                  {resolvedCompRequests.map((entry) => {
                    const isApproved = entry.status === 'approved';
                    const isDirectGm = entry.approvalMode === 'direct_gm';
                    return (
                      <div
                        key={entry.id}
                        className={`rounded-xl bg-midnight/85 border p-3 space-y-1.5 ${
                          isApproved ? 'border-emerald-500/30' : 'border-rose-500/25'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-display font-extrabold text-xs text-white">
                              Booth {entry.tableCode}
                            </span>
                            <span className="text-[10px] text-purple-300/75 ml-1.5">
                              {isDirectGm ? 'Owner / GM' : `Req: ${entry.requestedByShort}`}
                            </span>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase shrink-0 border ${
                              isDirectGm
                                ? 'bg-amber-500/20 border-amber-300/55 text-amber-200'
                                : isApproved
                                  ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                                  : 'bg-rose-500/15 border-rose-400/40 text-rose-200'
                            }`}
                          >
                            {isDirectGm
                              ? 'Approved (Direct GM)'
                              : isApproved
                                ? 'Approved by Owner / GM'
                                : 'Declined'}
                          </span>
                        </div>

                        <p className="text-[11px] text-purple-100/95 font-semibold leading-snug">
                          {entry.offerSummary} •{' '}
                          <span className="font-normal text-purple-300/80">{entry.reason}</span>
                        </p>
                        {entry.note && (
                          <p className="text-[10px] text-purple-300/70 truncate">“{entry.note}”</p>
                        )}

                        <div className="flex items-center justify-between text-[10px] tabular-nums pt-1 border-t border-purple-500/15">
                          <span
                            className={`font-extrabold ${
                              isApproved ? 'text-amber-200' : 'text-rose-300/75 line-through'
                            }`}
                          >
                            -{formatPhpCurrency(entry.discountAmountPhp)}
                          </span>
                          <span className="font-mono text-purple-300/70">
                            {formatAuditTime(entry.resolvedAt || entry.createdAt)}
                          </span>
                        </div>
                      </div>
                    );
                  })}

                  {/* Manual Override & Recalled Bar Ticket Entries */}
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

            {/* Closed-Out Bills & Card Terminal Receipts */}
            {metrics.settledList.length > 0 && (
              <section
                aria-label="Closed-Out Bills and Card Receipts"
                className="rounded-2xl bg-plum/85 border border-purple-500/20 p-3 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-display font-bold text-xs text-white uppercase tracking-wider">
                    Closed-Out Bills ({metrics.settledList.length})
                  </h3>
                  <span className="text-[10px] text-purple-300/75">Tap card slip to inspect</span>
                </div>
                <div className="space-y-1.5">
                  {metrics.settledList.map((rec) => (
                    <div
                      key={`${rec.tableCode}-${rec.settledAt}`}
                      className="rounded-xl bg-midnight/85 border border-purple-500/20 px-2.5 py-2 flex items-center justify-between gap-2 text-xs tabular-nums"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-display font-extrabold text-white">
                            {rec.tableCode}
                          </span>
                          <span className="text-[10px] font-bold text-emerald-300">
                            {formatPhpCurrency(rec.amountPaidPhp)}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-purple-500/20 text-[9px] font-bold text-purple-200">
                            {formatPaymentMethodLabel(rec.method)}
                          </span>
                        </div>
                        <span className="text-[10px] font-mono text-purple-300/70 block mt-0.5 truncate">
                          Ref: {rec.referenceId} • {formatAuditTime(rec.settledAt)}
                        </span>
                      </div>

                      {rec.receiptImageUrl && (
                        <button
                          type="button"
                          onClick={() => setInspectReceiptRecord(rec)}
                          className="shrink-0 inline-flex items-center gap-1.5 pl-1 pr-2 py-1 rounded-xl bg-purple-500/20 hover:bg-purple-500/30 border border-purple-400/45 text-[10px] font-extrabold text-purple-100 transition-colors"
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
              </section>
            )}
          </div>
        )}
      </div>

      {/* Fullscreen Card Terminal Receipt Lightbox (Owner / GM Audit) */}
      {inspectReceiptRecord?.receiptImageUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Card terminal receipt for ${inspectReceiptRecord.tableCode}`}
          onClick={() => setInspectReceiptRecord(null)}
          className="fixed inset-0 z-50 bg-black/88 backdrop-blur-md p-4 flex flex-col items-center justify-center gap-3"
        >
          <div className="text-center">
            <span className="text-[10px] uppercase tracking-[0.2em] font-extrabold text-amber-300 block">
              Card Terminal Slip • {inspectReceiptRecord.tableCode}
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

      {/* End-of-Night Shift Z-Read Modal (Owner Only) */}
      <ShiftZReadModal
        open={zReadOpen && staffRole !== 'gm'}
        data={metrics.zReadData}
        onClose={onCloseZRead}
      />
    </div>
  );
}
