'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  getBoothPilotInfo,
  TABLE_PAGE_COOLDOWN_SECONDS,
  TABLE_PAGE_OPTIONS,
  useLiveTickets,
  useTablePages,
  type TablePageKind,
} from '@nix/database';
import { formatPHP } from '@/lib/mock-data';
import type { BoothZone, ConfirmedBooking } from '@/lib/types';

interface VipPassOverlayProps {
  open: boolean;
  booking: ConfirmedBooking | null;
  tableZone?: BoothZone;
  onCloseToMap: () => void;
  onToggleSplitPaid: (passCode: string, shareIndex: number) => void;
  onToast: (message: string, type?: 'info' | 'success' | 'warn') => void;
}

interface LiveTabLineItem {
  key: string;
  name: string;
  qty: number;
  unitPricePhp: number;
  lineTotalPhp: number;
  source: 'preorder' | 'live';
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

export function VipPassOverlay({
  open,
  booking,
  tableZone,
  onCloseToMap,
  onToggleSplitPaid,
  onToast,
}: VipPassOverlayProps) {
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [liveMessage, setLiveMessage] = useState('');
  const [tabSummaryOpen, setTabSummaryOpen] = useState(true);
  const [sendingKind, setSendingKind] = useState<TablePageKind | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const lastLiveMsgRef = useRef('');
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const venueId = booking?.venueId || 'interpol-cebu';

  const { tickets } = useLiveTickets({
    venueId,
    pollIntervalMs: 4000,
  });

  const { pages, approvedComps, sendPage } = useTablePages({
    venueId,
    pollIntervalMs: 2500,
    enabled: open && Boolean(booking),
  });

  // 1-second ticker while My Pass is open for smooth 60-second anti-spam cooldown countdown
  useEffect(() => {
    if (!open || !booking) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [open, booking]);

  const boothInfo = useMemo(() => {
    if (!booking) return null;
    return getBoothPilotInfo(booking.tableId, booking.tableName, tableZone);
  }, [booking, tableZone]);

  // Aggregate live items ordered on this booth (pre-ordered bottles + live POS drink tickets)
  const liveTabItems = useMemo<LiveTabLineItem[]>(() => {
    if (!booking) return [];
    const byKey = new Map<string, LiveTabLineItem>();

    for (const bottle of booking.preorderedBottles || []) {
      if (bottle.qty <= 0) continue;
      const key = `pre-${bottle.id}`;
      byKey.set(key, {
        key,
        name: bottle.name,
        qty: bottle.qty,
        unitPricePhp: bottle.price,
        lineTotalPhp: bottle.qty * bottle.price,
        source: 'preorder',
      });
    }

    const boothTickets = tickets.filter(
      (t) => t.table_id.toUpperCase() === booking.tableId.toUpperCase()
    );
    for (const ticket of boothTickets) {
      for (const item of ticket.items) {
        const key = `live-${item.sku_id}`;
        const existing = byKey.get(key);
        if (existing) {
          existing.qty += item.qty;
          existing.lineTotalPhp += item.qty * item.unit_price_php;
        } else {
          byKey.set(key, {
            key,
            name: item.name,
            qty: item.qty,
            unitPricePhp: item.unit_price_php,
            lineTotalPhp: item.qty * item.unit_price_php,
            source: 'live',
          });
        }
      }
    }

    return Array.from(byKey.values());
  }, [booking, tickets]);

  const boothApprovedComps = useMemo(() => {
    if (!booking) return [];
    return approvedComps.filter(
      (c) => c.tableCode.toUpperCase() === booking.tableId.toUpperCase()
    );
  }, [booking, approvedComps]);

  const grossOrderedPhp = useMemo(
    () => liveTabItems.reduce((sum, item) => sum + item.lineTotalPhp, 0),
    [liveTabItems]
  );

  const approvedCompsPhp = useMemo(
    () => boothApprovedComps.reduce((sum, c) => sum + Math.max(0, c.discountAmountPhp), 0),
    [boothApprovedComps]
  );

  // Latest silent table page for this guest's booth
  const latestBoothPage = useMemo(() => {
    if (!booking) return null;
    return (
      pages.find((p) => p.table_code.toUpperCase() === booking.tableId.toUpperCase()) || null
    );
  }, [booking, pages]);

  const cooldownRemainingSec = useMemo(() => {
    if (!latestBoothPage) return 0;
    const elapsedSec = Math.floor(
      (nowMs - new Date(latestBoothPage.created_at).getTime()) / 1000
    );
    return Math.max(0, TABLE_PAGE_COOLDOWN_SECONDS - Math.max(0, elapsedSec));
  }, [latestBoothPage, nowMs]);

  if (!open || !booking || !boothInfo) return null;

  const paidCount = booking.splitShares.filter((s) => s.paid).length;
  const totalShares = Math.max(1, booking.splitShares.length);
  const splitPct = Math.round((paidCount / totalShares) * 100);

  const netOrderedPhp = Math.max(0, grossOrderedPhp - approvedCompsPhp);
  const minSpendPct =
    booking.minSpend <= 0
      ? 100
      : Math.min(100, Math.round((netOrderedPhp / booking.minSpend) * 100));
  const minSpendMet = netOrderedPhp >= booking.minSpend && booking.minSpend > 0;

  const checkTotalBeforeDeposit = Math.max(
    0,
    Math.max(booking.minSpend, grossOrderedPhp) - approvedCompsPhp
  );
  const remainingBalanceDue = Math.max(0, checkTotalBeforeDeposit - booking.deposit);

  const handleSendTablePage = async (kind: TablePageKind) => {
    if (sendingKind || cooldownRemainingSec > 0) return;
    setSendingKind(kind);
    try {
      const created = await sendPage({
        tableCode: booking.tableId,
        tableName: booking.tableName,
        zone: tableZone,
        guestName: booking.guestName,
        kind,
      });
      setNowMs(Date.now());
      onToast(`Sent "${created.label}" to ${created.assigned_host}`, 'success');
    } finally {
      setSendingKind(null);
    }
  };

  const announceCopy = (ok: boolean, url: string) => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    setCopyStatus(ok ? 'copied' : 'failed');

    let msg = ok ? 'Copied split link' : 'Copy failed';
    if (msg === lastLiveMsgRef.current) {
      msg += '\u00A0'; // Ensures VoiceOver re-announces identical repeated messages
    }
    lastLiveMsgRef.current = msg;
    setLiveMessage(msg);

    if (ok) {
      onToast(`Split link copied: ${url}`, 'success');
    } else {
      onToast('Clipboard unavailable — share code manually.', 'warn');
    }

    copyTimerRef.current = setTimeout(() => {
      setCopyStatus('idle');
      setLiveMessage('');
    }, 2000);
  };

  const handleCopySplitLink = async () => {
    const url = `https://interpol.nix.ph/split/${booking.passCode}`;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else if (!legacyCopy(url)) {
        throw new Error('Copy failed');
      }
      announceCopy(true, url);
    } catch {
      const fallbackOk = legacyCopy(url);
      announceCopy(fallbackOk, url);
    }
  };

  const handleSavePass = () => {
    const summary = [
      'NIX VIP FAST-PASS — INTERPOL CEBU',
      `Pass Code: ${booking.passCode}`,
      `Assigned Space: ${boothInfo.spaceLabel}`,
      `VIP Host: Hosted by ${boothInfo.assignedHost}`,
      `Date: ${booking.dateLabel} • 10:30 PM`,
      `Guest: ${booking.guestName} (${booking.guestCount} Pax)`,
      `Escrow Paid: ${formatPHP(booking.deposit)}`,
      `Remaining Balance Due: ${formatPHP(remainingBalanceDue)}`,
      `Promoter: ${booking.promoterHandle}`,
    ].join('\n');

    try {
      const blob = new Blob([summary], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${booking.passCode}.txt`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // Fallback to toast confirmation
    }
    onToast('VIP Pass saved & sent via SMS!', 'success');
  };

  return (
    <div className="absolute inset-0 z-40 bg-midnight flex flex-col overflow-hidden">
      <div className="shrink-0 px-4 py-3 border-b border-purple-500/20 bg-plum/90 flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-400">
          <svg
            className="w-4 h-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
          {booking.checkedInAt ? 'Nix VIP Pass • Checked In' : 'Nix VIP Pass • Active'}
        </span>
        <button
          type="button"
          onClick={onCloseToMap}
          className="text-xs font-semibold text-purple-300 hover:text-white underline"
        >
          Back to Floorplan
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-4 space-y-3.5">
        {/* 1. ASSIGNED SPACE CARD + LIVE MINIMUM SPEND PROGRESS */}
        <section
          aria-label="Assigned VIP space and minimum spend progress"
          className="rounded-3xl bg-gradient-to-br from-velvet/95 via-plum to-midnight border border-purple-400/35 p-3.5 space-y-2.5 shadow-[0_10px_30px_rgba(139,92,246,0.18)]"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[9px] uppercase tracking-[0.22em] font-extrabold text-purple-300/80 block">
                Assigned Space
              </span>
              <h2 className="font-display font-extrabold text-base text-white tracking-wide mt-0.5 truncate">
                {boothInfo.spaceLabel}
              </h2>
              <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-purple-200/85 mt-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399]" />
                <span>Hosted by {boothInfo.assignedHost}</span>
              </p>
            </div>

            <span
              className={`shrink-0 px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase tracking-wider border ${
                booking.checkedInAt
                  ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                  : 'bg-purple-500/20 border-purple-400/40 text-purple-100'
              }`}
            >
              {booking.checkedInAt ? 'Checked In' : 'Confirmed'}
            </span>
          </div>

          {/* Compact Minimum Spend Progress Bar */}
          <div className="pt-2 border-t border-purple-500/20 space-y-1.5 tabular-nums">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold text-white">
                {formatPHP(netOrderedPhp)}{' '}
                <span className="text-purple-300/75 font-medium">
                  / {formatPHP(booking.minSpend)} Minimum
                </span>
              </span>
              <span
                className={`text-[10px] font-extrabold ${
                  minSpendMet ? 'text-emerald-300' : 'text-purple-200'
                }`}
              >
                {minSpendMet ? 'Min Met' : `${minSpendPct}%`}
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-midnight/95 overflow-hidden border border-purple-500/15">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  minSpendMet
                    ? 'bg-gradient-to-r from-emerald-400 to-teal-300'
                    : 'bg-gradient-to-r from-violet-500 via-purple-400 to-fuchsia-400'
                }`}
                style={{ width: `${Math.max(netOrderedPhp > 0 ? 6 : 0, minSpendPct)}%` }}
              />
            </div>
          </div>
        </section>

        {/* 2. ONE-TAP SILENT TABLE PAGER ("CALL SERVER") */}
        <section
          aria-label="Silent table pager"
          className="rounded-2xl bg-plum/90 border border-purple-500/25 p-3 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-xs font-display font-extrabold text-white tracking-wide">
                Call Server
              </h3>
              <p className="text-[10px] text-purple-300/75 truncate">
                Silent table pager • {boothInfo.assignedHost}
              </p>
            </div>

            {latestBoothPage?.status === 'pending' ? (
              <span className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/45 text-[10px] font-extrabold text-amber-200">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-300 animate-ping" />
                <span>Sent to {latestBoothPage.assigned_host} • Waiting...</span>
              </span>
            ) : latestBoothPage?.status === 'acknowledged' ? (
              <span className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/45 text-[10px] font-extrabold text-emerald-200">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-300" />
                <span>
                  {latestBoothPage.acknowledged_by || latestBoothPage.assigned_host} is on the way
                </span>
              </span>
            ) : null}
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {TABLE_PAGE_OPTIONS.map((option) => {
              const isLatestKind = latestBoothPage?.kind === option.kind;
              const isCooldownActive = cooldownRemainingSec > 0;
              const isSending = sendingKind === option.kind;

              return (
                <button
                  key={option.kind}
                  type="button"
                  disabled={Boolean(sendingKind) || isCooldownActive}
                  onClick={() => void handleSendTablePage(option.kind)}
                  className={`py-2.5 px-2 rounded-xl border text-center transition-all active:scale-[0.97] disabled:cursor-not-allowed ${
                    isLatestKind && latestBoothPage?.status === 'pending'
                      ? 'bg-amber-500/20 border-amber-400/60 text-amber-100 shadow-[0_0_14px_rgba(245,158,11,0.2)]'
                      : isLatestKind && latestBoothPage?.status === 'acknowledged' && isCooldownActive
                        ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-100'
                        : isCooldownActive
                          ? 'bg-midnight/60 border-purple-500/15 text-purple-300/45 opacity-60'
                          : 'bg-midnight/90 hover:bg-velvet/80 border-purple-500/30 hover:border-purple-400/65 text-white'
                  }`}
                >
                  <span className="block font-display font-bold text-[11px] leading-tight">
                    {isSending ? 'Sending...' : option.label}
                  </span>
                  <span className="block text-[9px] text-purple-300/65 mt-0.5 leading-none">
                    {option.shortHint}
                  </span>
                </button>
              );
            })}
          </div>

          {cooldownRemainingSec > 0 && (
            <p className="text-[10px] text-purple-300/70 text-center tabular-nums">
              {latestBoothPage?.status === 'acknowledged'
                ? `${latestBoothPage.acknowledged_by || boothInfo.assignedHost} acknowledged your request • Next page available in ${cooldownRemainingSec}s`
                : `Alert active for ${latestBoothPage?.label} • Cooldown ${cooldownRemainingSec}s`}
            </p>
          )}
        </section>

        {/* 3. COLLAPSIBLE / COMPACT LIVE TAB SUMMARY */}
        <section
          aria-label="Live booth tab summary"
          className="rounded-2xl bg-plum/90 border border-purple-500/25 overflow-hidden"
        >
          <button
            type="button"
            aria-expanded={tabSummaryOpen}
            onClick={() => setTabSummaryOpen((prev) => !prev)}
            className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left hover:bg-white/[0.02] transition-colors"
          >
            <div className="min-w-0">
              <h3 className="text-xs font-display font-extrabold text-white">Live Tab Summary</h3>
              <p className="text-[10px] text-purple-300/75 tabular-nums">
                {liveTabItems.length} {liveTabItems.length === 1 ? 'item' : 'items'} ordered
                {approvedCompsPhp > 0 ? ` • -${formatPHP(approvedCompsPhp)} comped` : ''}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0 tabular-nums">
              <div className="text-right">
                <span className="block text-[9px] uppercase tracking-wider text-purple-300/70">
                  Balance Due
                </span>
                <span className="font-display font-extrabold text-xs text-white">
                  {formatPHP(remainingBalanceDue)}
                </span>
              </div>
              <svg
                className={`w-4 h-4 text-purple-300 transition-transform duration-200 ${
                  tabSummaryOpen ? 'rotate-180' : ''
                }`}
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
              </svg>
            </div>
          </button>

          {tabSummaryOpen && (
            <div className="px-3.5 pb-3.5 pt-2 border-t border-purple-500/15 space-y-2.5 text-xs tabular-nums">
              {liveTabItems.length === 0 ? (
                <p className="text-[11px] text-purple-300/70 text-center py-2">
                  No bottles or mixers rung up yet — full {formatPHP(booking.minSpend)} minimum
                  consumable ready.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {liveTabItems.map((item) => (
                    <li
                      key={item.key}
                      className="flex items-center justify-between gap-2 rounded-xl bg-midnight/85 border border-purple-500/15 px-2.5 py-2"
                    >
                      <div className="min-w-0">
                        <span className="text-purple-300 font-bold">{item.qty}×</span>{' '}
                        <span className="text-white font-semibold">{item.name}</span>
                        <span className="block text-[10px] text-purple-300/65">
                          {formatPHP(item.unitPricePhp)} ea
                        </span>
                      </div>
                      <span className="font-bold text-purple-100 shrink-0">
                        {formatPHP(item.lineTotalPhp)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              {/* Approved Comps & Discounts */}
              {boothApprovedComps.length > 0 && (
                <div className="rounded-xl bg-amber-950/30 border border-amber-400/30 px-2.5 py-2 space-y-1">
                  {boothApprovedComps.map((comp) => (
                    <div
                      key={comp.id}
                      className="flex items-center justify-between gap-2 text-[11px]"
                    >
                      <span className="text-amber-200 font-semibold truncate">
                        {comp.offerSummary}
                      </span>
                      <span className="shrink-0 font-extrabold text-amber-300">
                        -{formatPHP(comp.discountAmountPhp)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Totals & Deposit Credit Breakdown */}
              <div className="pt-2 border-t border-purple-500/20 space-y-1 text-[11px]">
                <div className="flex justify-between text-purple-200/80">
                  <span>Consumable Minimum</span>
                  <span>{formatPHP(booking.minSpend)}</span>
                </div>
                <div className="flex justify-between text-purple-200/80">
                  <span>Items Ordered</span>
                  <span>{formatPHP(grossOrderedPhp)}</span>
                </div>
                {approvedCompsPhp > 0 && (
                  <div className="flex justify-between text-amber-200 font-semibold">
                    <span>Approved Comps / Discounts</span>
                    <span>-{formatPHP(approvedCompsPhp)}</span>
                  </div>
                )}
                <div className="flex justify-between text-emerald-300 font-semibold">
                  <span>GCash Deposit Credited</span>
                  <span>-{formatPHP(booking.deposit)}</span>
                </div>
                <div className="pt-1.5 mt-1 border-t border-purple-500/20 flex justify-between items-baseline">
                  <span className="font-display font-extrabold text-xs text-white">
                    Remaining Balance Due
                  </span>
                  <span className="font-display font-extrabold text-base text-white">
                    {formatPHP(remainingBalanceDue)}
                  </span>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* 4. VIP BOARDING PASS QR CARD */}
        <div className="rounded-3xl vip-pass-card p-4 relative overflow-hidden">
          <div className="absolute -right-8 -top-8 w-28 h-28 rounded-full bg-fuchsia-500/20 blur-xl pointer-events-none" />

          <div className="flex items-start justify-between border-b border-purple-400/20 pb-3">
            <div>
              <span className="text-[10px] tracking-[0.22em] text-purple-300 font-bold uppercase">
                VIP FAST-PASS
              </span>
              <h2 className="font-display font-extrabold text-xl text-white mt-0.5">
                {booking.tableName.toUpperCase()}
              </h2>
              <p className="text-xs text-purple-200/80 mt-0.5">{booking.dateLabel} • 10:30 PM</p>
            </div>
            <div className="text-right">
              <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 text-[10px] font-bold border border-emerald-400/30">
                ESCROW PAID
              </span>
              <p className="font-display font-extrabold text-sm text-white mt-1 tabular-nums">
                {formatPHP(booking.deposit)}
              </p>
            </div>
          </div>

          {/* High-Contrast White-Box Real Scannable QR Code (qrcode.react) */}
          <div className="my-3.5 flex items-center gap-3.5">
            <div className="bg-white p-2 rounded-xl shrink-0 shadow-lg">
              <QRCodeSVG
                value={booking.passCode}
                size={80}
                bgColor="#FFFFFF"
                fgColor="#07040F"
                level="M"
                title={`VIP Door QR Pass ${booking.passCode}`}
              />
            </div>
            <div className="space-y-1 text-xs min-w-0">
              <div>
                <span className="text-[10px] uppercase tracking-wider text-purple-300/70 block">
                  Primary Host
                </span>
                <span className="font-bold text-white truncate block">
                  {booking.guestName} ({booking.guestCount} Pax)
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase tracking-wider text-purple-300/70 block">
                  Promoter
                </span>
                <span className="text-purple-300 font-semibold">{booking.promoterHandle}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase tracking-wider text-purple-300/70 block">
                  Pass Code
                </span>
                <span className="font-mono text-[11px] text-purple-100">{booking.passCode}</span>
              </div>
            </div>
          </div>

          <div className="pt-2.5 border-t border-dashed border-purple-400/25 flex items-center justify-between text-[11px] text-purple-200/80">
            <span className="inline-flex items-center gap-1.5">
              <svg className="w-3.5 h-3.5 text-purple-300" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M5 3.5L8.6 7.4C9.65 7.05 10.8 6.85 12 6.85C13.2 6.85 14.35 7.05 15.4 7.4L19 3.5L19.6 11.4C19.85 12.2 20 13.05 20 13.95C20 18.1 16.4 20.5 12 20.5C7.6 20.5 4 18.1 4 13.95C4 13.05 4.15 12.2 4.4 11.4L5 3.5Z"
                  fill="#07040F"
                  stroke="#C084FC"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
                <path d="M8.1 12.6L10.4 13.5L8.5 14.3L8.1 12.6Z" fill="#E9D5FF" />
                <path d="M15.9 12.6L13.6 13.5L15.5 14.3L15.9 12.6Z" fill="#E9D5FF" />
              </svg>
              <span>Verified by Nix</span>
            </span>
            <span className="font-bold text-white tabular-nums">
              Balance: {formatPHP(remainingBalanceDue)}
            </span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleSavePass}
            className="py-2.5 px-3 rounded-xl bg-plum hover:bg-velvet border border-purple-500/30 text-xs font-bold text-white flex items-center justify-center gap-1.5"
          >
            <svg
              className="w-4 h-4 text-purple-300"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
              />
            </svg>
            <span>Save Pass</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={handleCopySplitLink}
              data-copied={copyStatus === 'copied' ? '' : undefined}
              data-failed={copyStatus === 'failed' ? '' : undefined}
              className="w-full py-2.5 px-3 rounded-xl bg-purple-600/25 hover:bg-purple-600/35 border border-purple-400/40 text-xs font-bold text-purple-200 flex items-center justify-center gap-1.5"
            >
              {copyStatus === 'copied' ? (
                <svg
                  className="w-4 h-4 text-emerald-300"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              ) : (
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z"
                  />
                </svg>
              )}
              <span>{copyStatus === 'copied' ? 'Copied!' : 'Split Link'}</span>
            </button>
            <span role="status" className="sr-only">
              {liveMessage}
            </span>
          </div>
        </div>

        {/* Interactive Split Tab with Friends */}
        <div className="rounded-2xl bg-plum border border-purple-500/25 p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-bold text-white">Split Tab with Friends (GCash)</h3>
              <p className="text-[10px] text-purple-300/75">
                Tap a friend to simulate paying their share
              </p>
            </div>
            <span className="text-xs font-extrabold text-purple-300 tabular-nums">
              {paidCount}/{totalShares} Paid
            </span>
          </div>

          {/* Progress Bar */}
          <div className="w-full h-1.5 rounded-full bg-midnight overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-violet-500 to-fuchsia-500 transition-all duration-300"
              style={{ width: `${splitPct}%` }}
            />
          </div>

          <div className="space-y-1.5">
            {booking.splitShares.map((f, idx) => (
              <button
                key={f.id}
                type="button"
                disabled={f.isHost}
                onClick={() => onToggleSplitPaid(booking.passCode, idx)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-xs transition-all text-left ${
                  f.paid
                    ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                    : 'bg-midnight/90 border-purple-500/20 text-purple-100 hover:border-purple-400/50 cursor-pointer'
                } ${f.isHost ? 'cursor-default' : ''}`}
              >
                <span className="font-medium">{f.name}</span>
                <div className="flex items-center gap-2 tabular-nums">
                  <span>{formatPHP(f.share)}</span>
                  <span
                    className={`px-2 py-0.5 rounded text-[9px] font-extrabold ${
                      f.paid
                        ? 'bg-emerald-500/25 text-emerald-300'
                        : 'bg-purple-500/25 text-purple-200'
                    }`}
                  >
                    {f.paid ? 'PAID' : 'TAP TO PAY'}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
