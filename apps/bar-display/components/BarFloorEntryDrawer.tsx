'use client';

import { useMemo, useState } from 'react';
import {
  INTERPOL_VIP_TABLES,
  type DrinkTicket,
} from '@nix/database';

interface BarFloorEntryDrawerProps {
  open: boolean;
  tickets: DrinkTicket[];
  onClose: () => void;
  onToast: (message: string) => void;
}

type FloorLevel = 'upstairs' | 'downstairs';

interface DownstairsTableSpec {
  code: string;
  label: string;
  section: 'Dancefloor' | 'Main Bar' | 'Lounge';
}

const DOWNSTAIRS_COCKTAIL_TABLES: readonly DownstairsTableSpec[] = Array.from(
  { length: 18 },
  (_, idx) => {
    const num = idx + 1;
    const section = num <= 6 ? 'Dancefloor' : num <= 12 ? 'Main Bar' : 'Lounge';
    return {
      code: `CT ${num}`,
      label: `CT ${num}`,
      section,
    };
  }
);

const VIP_MAP_COORDS: Record<string, { left: string; top: string; width: string }> = {
  OWNERS: { left: '3%', top: '8%', width: '28%' },
  VVIP1: { left: '61%', top: '8%', width: '24%' },
  VIP1: { left: '78%', top: '24%', width: '19%' },
  VIP2: { left: '78%', top: '37%', width: '19%' },
  VIP3: { left: '78%', top: '50%', width: '19%' },
  VIP4: { left: '78%', top: '63%', width: '19%' },
  VIP5: { left: '78%', top: '76%', width: '19%' },
};

const DEFAULT_VIP_RESERVATIONS: Record<
  string,
  { guestName: string; passCode: string; status: 'checked_in' | 'reserved' | 'open' }
> = {
  OWNERS: { guestName: 'Carlo Reyes', passCode: 'NIX-OWN-210', status: 'checked_in' },
  VVIP1: { guestName: 'Bianca Lim', passCode: 'NIX-VV1-884', status: 'reserved' },
  VIP1: { guestName: 'Marco Tan', passCode: 'NIX-VP1-442', status: 'checked_in' },
  VIP2: { guestName: 'Sofia Uy', passCode: 'NIX-VP2-319', status: 'reserved' },
  VIP3: { guestName: 'Open Booth', passCode: '', status: 'open' },
  VIP4: { guestName: 'Miguel Go', passCode: 'NIX-VP4-705', status: 'checked_in' },
  VIP5: { guestName: 'Open Booth', passCode: '', status: 'open' },
};

export function BarFloorEntryDrawer({
  open,
  tickets,
  onClose,
  onToast,
}: BarFloorEntryDrawerProps) {
  const [floorLevel, setFloorLevel] = useState<FloorLevel>('upstairs');
  const [selectedTableCode, setSelectedTableCode] = useState<string | null>(null);
  const [checkedInOverrides, setCheckedInOverrides] = useState<Record<string, boolean>>({});
  const [qrInput, setQrInput] = useState('');

  // Map live ticket activity by table_id so bartenders see where runners are heading
  const tableActivityMap = useMemo(() => {
    const map: Record<
      string,
      { pouring: number; ready: number; enRoute: number; serverName: string | null }
    > = {};

    for (const t of tickets) {
      const code = t.table_id;
      if (!map[code]) {
        map[code] = { pouring: 0, ready: 0, enRoute: 0, serverName: t.staff_name || null };
      }
      const status = String(t.status || '').toLowerCase();
      if (status === 'pending' || status === 'sent' || status === 'preparing' || status === 'making') {
        map[code].pouring += 1;
      } else if (status === 'ready') {
        map[code].ready += 1;
      } else if (status === 'picked_up') {
        map[code].enRoute += 1;
      }
      if (t.staff_name) {
        map[code].serverName = t.staff_name;
      }
    }
    return map;
  }, [tickets]);

  const selectedVipTable = useMemo(() => {
    if (!selectedTableCode) return null;
    return INTERPOL_VIP_TABLES.find((t) => t.code === selectedTableCode) ?? null;
  }, [selectedTableCode]);

  const selectedReservation = selectedTableCode
    ? DEFAULT_VIP_RESERVATIONS[selectedTableCode] ?? null
    : null;
  const isSelectedCheckedIn = Boolean(
    selectedTableCode &&
      (checkedInOverrides[selectedTableCode] || selectedReservation?.status === 'checked_in')
  );

  if (!open) return null;

  const handleBackupCheckIn = () => {
    if (!selectedTableCode) return;
    const tableName = selectedVipTable?.name || selectedTableCode;
    setCheckedInOverrides((prev) => ({ ...prev, [selectedTableCode]: true }));
    setQrInput('');
    onToast(`Door Backup: Checked in ${selectedReservation?.guestName || 'Guest'} at ${tableName}`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm animate-fadeIn"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Interpol Floor Map and Entry Backup"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl max-h-[86dvh] rounded-t-3xl border-t border-x border-purple-400/25 bg-[#0D071B]/96 backdrop-blur-2xl shadow-[0_-24px_80px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden"
      >
        {/* Top Grab Handle + Header + Floor Level Toggle */}
        <div className="shrink-0 px-5 pt-3 pb-3 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div>
              <h2 className="font-display font-extrabold text-base tracking-wide text-white">
                Floor Map &amp; Entry Backup
              </h2>
              <p className="text-[11px] text-purple-200/70">
                Track active runners or tap any reserved booth to verify QR &amp; check in guests
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Upstairs VIP / Downstairs CT 1–18 Toggle */}
            <div className="p-1 rounded-full bg-white/[0.05] border border-white/[0.09] flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setFloorLevel('upstairs');
                  setSelectedTableCode(null);
                }}
                className={`px-3 py-1 rounded-full text-[11px] font-bold transition-all ${
                  floorLevel === 'upstairs'
                    ? 'bg-gradient-to-r from-[#C8963E] via-[#E5B869] to-[#B8842E] text-[#140D04] shadow-[0_0_14px_rgba(229,184,105,0.3)]'
                    : 'text-purple-200/75 hover:text-white'
                }`}
              >
                Upstairs VIP
              </button>
              <button
                type="button"
                onClick={() => {
                  setFloorLevel('downstairs');
                  setSelectedTableCode(null);
                }}
                className={`px-3 py-1 rounded-full text-[11px] font-bold transition-all ${
                  floorLevel === 'downstairs'
                    ? 'bg-purple-600 text-white shadow-[0_0_14px_rgba(147,51,234,0.35)]'
                    : 'text-purple-200/75 hover:text-white'
                }`}
              >
                Downstairs CT 1–18
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close floor map drawer"
              className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-purple-200 hover:text-white flex items-center justify-center text-sm transition-colors"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Main Content: Interactive Map + Entry Backup Inspector */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left / Center Map Canvas */}
          <div className="lg:col-span-8">
            {floorLevel === 'upstairs' ? (
              <div className="relative w-full aspect-[16/10] min-h-[300px] rounded-2xl border border-purple-400/20 bg-[#090612] overflow-hidden p-3">
                {/* Architectural Landmarks */}
                <div className="absolute left-[34%] top-[6%] w-[24%] h-[12%] rounded-xl border border-purple-400/45 bg-purple-950/35 flex items-center justify-center shadow-[0_0_24px_rgba(168,85,247,0.22)]">
                  <span className="text-[10px] font-extrabold uppercase tracking-[0.26em] text-purple-200">
                    DJ BOOTH
                  </span>
                </div>
                <div className="absolute right-[3%] top-[6%] px-2 py-1 rounded-lg border border-white/10 bg-white/[0.03] text-[9px] font-bold uppercase tracking-wider text-purple-300/55">
                  Female CR
                </div>
                <div className="absolute left-[3%] bottom-[6%] px-3 py-1.5 rounded-lg border border-amber-400/25 bg-amber-500/5 text-[9.5px] font-bold uppercase tracking-widest text-amber-200/70">
                  Stairs
                </div>
                <div className="absolute left-[34%] bottom-[6%] text-[9.5px] font-bold uppercase tracking-[0.24em] text-purple-300/40">
                  Walk Way
                </div>
                <div className="absolute right-[24%] bottom-[6%] px-3 py-1.5 rounded-lg border border-amber-400/35 bg-amber-500/10 text-[9.5px] font-extrabold uppercase tracking-widest text-amber-200/90">
                  Service Bar
                </div>

                {/* Subtle Interpol Watermark */}
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/interpol-logo.png"
                    alt=""
                    className="w-36 h-auto object-contain opacity-20 select-none"
                  />
                </div>

                {/* 7 Interactive Mezzanine VIP Booths */}
                {INTERPOL_VIP_TABLES.map((table) => {
                  const pos = VIP_MAP_COORDS[table.code];
                  if (!pos) return null;
                  const isOwners = table.code === 'OWNERS';
                  const isSelected = selectedTableCode === table.code;
                  const activity = tableActivityMap[table.code];
                  const res = DEFAULT_VIP_RESERVATIONS[table.code];
                  const isCheckedIn = Boolean(
                    checkedInOverrides[table.code] || res?.status === 'checked_in'
                  );
                  const isReserved = !isCheckedIn && res?.status === 'reserved';

                  return (
                    <button
                      key={table.code}
                      type="button"
                      onClick={() => setSelectedTableCode(table.code)}
                      style={{ left: pos.left, top: pos.top, width: pos.width }}
                      className={`absolute rounded-xl px-2.5 py-2 text-left transition-all active:scale-95 ${
                        isOwners
                          ? 'bg-[#161108]/95 border border-[#E5B869]/75 shadow-[0_0_20px_rgba(229,184,105,0.22)]'
                          : 'bg-[#130B24]/95 border border-purple-400/30 hover:border-purple-300/60'
                      } ${
                        isSelected
                          ? 'ring-2 ring-white/90 scale-[1.03] z-20'
                          : 'z-10'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`text-[10.5px] font-extrabold tracking-tight whitespace-nowrap ${
                            isOwners ? 'text-[#F7DC9E]' : 'text-white'
                          }`}
                        >
                          {table.name}
                        </span>
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            activity?.enRoute
                              ? 'bg-cyan-400 animate-pulse'
                              : activity?.pouring || activity?.ready
                                ? 'bg-amber-400 animate-pulse'
                                : isCheckedIn
                                  ? 'bg-emerald-400'
                                  : isReserved
                                    ? 'bg-purple-400'
                                    : 'bg-white/25'
                          }`}
                        />
                      </div>
                      <p className="mt-0.5 text-[10px] text-purple-200/75 truncate">
                        {res?.guestName || 'Open'}
                      </p>
                      {(activity?.enRoute || activity?.ready || activity?.pouring) ? (
                        <span className="mt-1 inline-block px-1.5 py-0.5 rounded bg-amber-500/20 text-[9px] font-extrabold uppercase tracking-wider text-amber-200">
                          {activity.enRoute
                            ? 'Runner En Route'
                            : activity.ready
                              ? 'Ready @ Bar'
                              : 'Pouring'}
                        </span>
                      ) : (
                        <span className="mt-0.5 block text-[9px] font-bold uppercase tracking-wider text-purple-300/60">
                          {isCheckedIn ? 'Checked In' : isReserved ? 'Reserved • Tap QR' : 'Open'}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              /* Downstairs Cocktail Tables CT 1–18 */
              <div className="rounded-2xl border border-purple-400/20 bg-[#090612] p-4 space-y-3">
                <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-[0.2em] text-purple-300/70">
                  <span>Main Floor • Cocktail Tables CT 1–18</span>
                  <span className="text-amber-200/80">Tap table for status</span>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                  {DOWNSTAIRS_COCKTAIL_TABLES.map((ct) => {
                    const activity = tableActivityMap[ct.code];
                    const isSelected = selectedTableCode === ct.code;
                    const isCheckedIn = Boolean(checkedInOverrides[ct.code]);
                    return (
                      <button
                        key={ct.code}
                        type="button"
                        onClick={() => setSelectedTableCode(ct.code)}
                        className={`rounded-xl px-2.5 py-3 border text-left transition-all active:scale-95 ${
                          isSelected
                            ? 'bg-purple-600/30 border-purple-300 ring-2 ring-white/80'
                            : activity?.pouring || activity?.ready || activity?.enRoute
                              ? 'bg-amber-500/12 border-amber-400/45'
                              : isCheckedIn
                                ? 'bg-emerald-500/12 border-emerald-400/35'
                                : 'bg-white/[0.035] border-white/[0.08] hover:border-purple-400/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-display font-extrabold text-xs text-white">
                            {ct.label}
                          </span>
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              activity?.enRoute
                                ? 'bg-cyan-400 animate-pulse'
                                : activity?.pouring || activity?.ready
                                  ? 'bg-amber-400 animate-pulse'
                                  : isCheckedIn
                                    ? 'bg-emerald-400'
                                    : 'bg-white/25'
                            }`}
                          />
                        </div>
                        <span className="mt-1 block text-[9.5px] text-purple-300/65 truncate">
                          {activity?.enRoute
                            ? 'En Route'
                            : activity?.pouring
                              ? 'Pouring'
                              : isCheckedIn
                                ? 'Seated'
                                : ct.section}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Right Panel: Entry / Door Backup & QR Pass Verification */}
          <div className="lg:col-span-4 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 flex flex-col justify-between gap-4">
            {selectedTableCode ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-amber-300/85">
                      Entry Backup
                    </span>
                    <h3 className="font-display font-extrabold text-lg text-white">
                      {selectedVipTable?.name || selectedTableCode}
                    </h3>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                      isSelectedCheckedIn
                        ? 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-200'
                        : selectedReservation?.status === 'reserved'
                          ? 'bg-purple-500/20 border border-purple-400/40 text-purple-200'
                          : 'bg-white/10 text-purple-200/75'
                    }`}
                  >
                    {isSelectedCheckedIn
                      ? 'Checked In'
                      : selectedReservation?.status === 'reserved'
                        ? 'Reserved'
                        : 'Open'}
                  </span>
                </div>

                <div className="rounded-xl bg-black/30 border border-white/[0.07] p-3 space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-purple-300/70">Guest</span>
                    <span className="font-bold text-white">
                      {selectedReservation?.guestName || 'Walk-In / Open'}
                    </span>
                  </div>
                  {selectedReservation?.passCode && (
                    <div className="flex justify-between">
                      <span className="text-purple-300/70">QR Pass</span>
                      <span className="font-mono font-bold text-amber-200">
                        {selectedReservation.passCode}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-purple-300/70">Active Runner</span>
                    <span className="font-semibold text-purple-100">
                      {tableActivityMap[selectedTableCode]?.serverName || 'Unassigned'}
                    </span>
                  </div>
                </div>

                {!isSelectedCheckedIn ? (
                  <div className="space-y-2.5 pt-1">
                    <input
                      type="text"
                      value={qrInput}
                      onChange={(e) => setQrInput(e.target.value)}
                      placeholder="Scan or enter QR pass code (optional)"
                      className="w-full rounded-xl bg-black/40 border border-purple-400/25 px-3 py-2 text-xs text-white placeholder:text-purple-300/45 focus:outline-none focus:border-amber-300/60"
                    />
                    <button
                      type="button"
                      onClick={handleBackupCheckIn}
                      className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#C8963E] via-[#E5B869] to-[#B8842E] text-[#140D04] font-display font-extrabold text-xs uppercase tracking-wider shadow-[0_0_20px_rgba(229,184,105,0.28)] active:scale-95 transition-all"
                    >
                      Verify QR &amp; Check In Guest
                    </button>
                  </div>
                ) : (
                  <div className="rounded-xl bg-emerald-500/12 border border-emerald-400/30 px-3 py-2.5 text-xs font-semibold text-emerald-200">
                    ✓ Guest is checked in and VIP table service is active.
                  </div>
                )}
              </div>
            ) : (
              <div className="my-auto text-center space-y-2 py-8">
                <p className="font-display font-bold text-sm text-white">
                  Select Any Table on the Map
                </p>
                <p className="text-xs text-purple-300/70 leading-relaxed">
                  Tap an Upstairs VIP booth or Downstairs cocktail table to see live runner status or verify a guest&apos;s QR pass for door backup.
                </p>
              </div>
            )}

            <div className="pt-3 border-t border-white/[0.07] flex items-center justify-between text-[10px] text-purple-300/65">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-400" /> Pouring / Ready
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-cyan-400" /> En Route
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400" /> Checked In
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
