'use client';

import { ZONES } from '@/lib/mock-data';
import type { FloorplanTable, ZoneFilter } from '@/lib/types';
import { EventPromoBanner } from './EventPromoBanner';

interface GuestFloorplanProps {
  selectedDate: string;
  tables: FloorplanTable[];
  selectedZone: ZoneFilter;
  selectedTableId: string | null;
  hasActivePass: boolean;
  checkedInBoothLabel?: string | null;
  onSelectZone: (zone: ZoneFilter) => void;
  onSelectTable: (table: FloorplanTable) => void;
  onOpenPolicies: () => void;
  onOpenMyPass: () => void;
  onReturnToVipBooth?: () => void;
}

export function GuestFloorplan({
  selectedDate,
  tables,
  selectedZone,
  selectedTableId,
  hasActivePass,
  checkedInBoothLabel,
  onSelectZone,
  onSelectTable,
  onOpenPolicies,
  onOpenMyPass,
  onReturnToVipBooth,
}: GuestFloorplanProps) {
  const openCount = tables.filter((t) => t.status === 'available').length;

  return (
    <>
      {/* Persistent Return-to-Booth Pill when a Checked-In Patron temporarily browses the Floorplan */}
      {checkedInBoothLabel && onReturnToVipBooth && (
        <div className="relative z-30 shrink-0 px-3 pt-1 pb-0.5 flex justify-center">
          <button
            type="button"
            onClick={onReturnToVipBooth}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-emerald-500/20 via-purple-600/35 to-fuchsia-600/30 hover:from-emerald-500/30 hover:via-purple-600/45 border border-emerald-400/45 text-[11px] font-bold text-white shadow-[0_0_18px_rgba(16,185,129,0.22)] active:scale-[0.98] transition-all"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_#34d399]" />
            <span>Return to VIP Booth</span>
            <span className="px-1.5 py-0.5 rounded-full bg-white/10 text-[10px] font-extrabold text-emerald-200">
              {checkedInBoothLabel}
            </span>
            <svg
              className="w-3.5 h-3.5 text-emerald-200"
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

      {/* Centered Zone Filter Pills & Seat Chart Legend Strip (Blended seamlessly) */}
      <div className="relative z-20 shrink-0 px-3 pt-1 pb-1.5 flex flex-col items-center justify-center gap-1.5 bg-transparent">
        <div
          className="flex items-center justify-center flex-wrap gap-1.5"
          role="group"
          aria-label="Filter booths by zone"
        >
          {ZONES.map((z) => {
            const active = z.id === selectedZone;
            return (
              <button
                key={z.id}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectZone(z.id)}
                className={`shrink-0 px-2 py-1 rounded-lg text-[10px] font-bold transition-all ${
                  active
                    ? 'bg-purple-500 text-white shadow'
                    : 'bg-plum text-purple-300/75 hover:text-white border border-purple-500/15'
                }`}
              >
                {z.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-center gap-3.5 text-[10px] font-medium text-purple-200/75">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-purple-400 shadow-[0_0_6px_#a855f7]" />
            Open
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-400" />
            Held
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-purple-950 border border-purple-700/50" />
            Full
          </span>
        </div>
      </div>

      {/* Dynamic Upward-Faded Event Promotional Banner */}
      <EventPromoBanner selectedDate={selectedDate} />

      {/* Centered SVG Floorplan Canvas (Balanced equally top & bottom without stretching) */}
      <div className="flex-1 min-h-0 w-full flex items-center justify-center px-3 py-1 relative overflow-hidden">
        <svg
          id="club-floorplan-svg"
          viewBox="0 0 360 440"
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label="Interpol Cebu interactive VIP floorplan"
          className="w-full h-full max-h-full select-none"
        >
          <defs>
            <radialGradient id="midnightDjGlow" cx="50%" cy="0%" r="75%">
              <stop offset="0%" stopColor="#9333EA" stopOpacity="0.38" />
              <stop offset="55%" stopColor="#4C1D95" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#07040F" stopOpacity="0" />
            </radialGradient>
            <pattern id="purpleGrid" width="20" height="20" patternUnits="userSpaceOnUse">
              <path
                d="M 20 0 L 0 0 0 20"
                fill="none"
                stroke="rgba(168,85,247,0.06)"
                strokeWidth="0.7"
              />
            </pattern>
          </defs>

          {/* Club Floor Background */}
          <rect
            x="4"
            y="4"
            width="352"
            height="432"
            rx="22"
            fill="#0B0618"
            stroke="rgba(168,85,247,0.22)"
            strokeWidth="1.5"
          />
          <rect x="4" y="4" width="352" height="432" rx="22" fill="url(#purpleGrid)" />
          <rect x="4" y="4" width="352" height="225" rx="22" fill="url(#midnightDjGlow)" />

          {/* DJ BOOTH */}
          <path
            d="M 96 14 L 264 14 L 246 52 L 114 52 Z"
            fill="#180D30"
            stroke="#A855F7"
            strokeWidth="1.6"
          />
          <text
            x="180"
            y="36"
            textAnchor="middle"
            fill="#E9D5FF"
            fontSize="10.5"
            fontWeight="800"
            letterSpacing="2.8"
          >
            DJ BOOTH
          </text>

          {/* DANCEFLOOR */}
          <rect
            x="108"
            y="132"
            width="144"
            height="130"
            rx="16"
            fill="rgba(139,92,246,0.05)"
            stroke="rgba(168,85,247,0.18)"
            strokeDasharray="4 4"
          />
          <text
            x="180"
            y="193"
            textAnchor="middle"
            fill="#7E5BEF"
            fontSize="10.5"
            fontWeight="800"
            letterSpacing="2.5"
          >
            DANCEFLOOR
          </text>
          <text
            x="180"
            y="209"
            textAnchor="middle"
            fill="#5B3FA8"
            fontSize="8"
            fontWeight="600"
            letterSpacing="1.2"
          >
            LASER &amp; LED RIG
          </text>

          {/* MAIN BAR */}
          <rect
            x="20"
            y="364"
            width="118"
            height="54"
            rx="10"
            fill="#150C2B"
            stroke="rgba(168,85,247,0.24)"
            strokeWidth="1.2"
          />
          <text
            x="79"
            y="395"
            textAnchor="middle"
            fill="#C4B5FD"
            fontSize="9.5"
            fontWeight="700"
            letterSpacing="1.8"
          >
            MAIN BAR
          </text>

          {/* VIP VELVET ROPE ENTRANCE */}
          <rect
            x="234"
            y="398"
            width="104"
            height="22"
            rx="6"
            fill="rgba(168,85,247,0.16)"
            stroke="rgba(192,132,252,0.45)"
            strokeWidth="1"
          />
          <text
            x="286"
            y="412"
            textAnchor="middle"
            fill="#E9D5FF"
            fontSize="8.5"
            fontWeight="700"
            letterSpacing="1.4"
          >
            VIP ENTRANCE
          </text>

          {/* Dynamic Booth Nodes */}
          <g id="svg-tables-layer">
            {tables.map((t) => {
              const dimmed = selectedZone !== 'all' && t.zone !== selectedZone;
              const isSelected = selectedTableId === t.id && t.status === 'available';

              let fill = '#120B24';
              let stroke = '#311E59';
              let textFill = '#6D549E';
              let glowClass = '';
              let subText = 'FULL';

              if (t.status === 'available') {
                fill = isSelected ? 'rgba(192, 132, 252, 0.36)' : 'rgba(139, 92, 246, 0.20)';
                stroke = isSelected ? '#F3E8FF' : '#A855F7';
                textFill = '#FFFFFF';
                glowClass = isSelected ? 'svg-booth-selected' : 'svg-booth-avail';
                subText = `₱${t.minSpend / 1000}k`;
              } else if (t.status === 'held') {
                fill = 'rgba(245, 158, 11, 0.16)';
                stroke = '#F59E0B';
                textFill = '#FCD34D';
                glowClass = 'amber-pulse';
                subText = 'HELD';
              }

              return (
                <g
                  key={t.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`${t.name} — ${
                    t.status === 'available'
                      ? `Open, ₱${t.minSpend.toLocaleString('en-PH')} minimum`
                      : t.status === 'held'
                        ? 'Currently held'
                        : 'Fully booked'
                  }`}
                  onClick={() => onSelectTable(t)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectTable(t);
                    }
                  }}
                  className={`${
                    t.status === 'available' ? 'cursor-pointer' : 'cursor-not-allowed'
                  } transition-opacity duration-200 ${glowClass}`}
                  style={{ opacity: dimmed ? 0.2 : 1 }}
                >
                  <rect
                    x={t.x}
                    y={t.y}
                    width={t.w}
                    height={t.h}
                    rx="10"
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={isSelected ? '2.4' : '1.5'}
                  />
                  <text
                    x={t.x + t.w / 2}
                    y={t.y + t.h / 2 - 2}
                    textAnchor="middle"
                    fill={textFill}
                    fontSize="11"
                    fontWeight="800"
                  >
                    {t.id}
                  </text>
                  <text
                    x={t.x + t.w / 2}
                    y={t.y + t.h / 2 + 10}
                    textAnchor="middle"
                    fill={isSelected ? '#F3E8FF' : textFill}
                    fontSize="8.5"
                    fontWeight="600"
                  >
                    {subText}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      {/* Compact Pinned Bottom Prompt Bar + Policies & My Pass (shrink-0) */}
      <div className="shrink-0 px-3.5 py-2 border-t border-purple-500/15 bg-plum/95 flex items-center justify-between gap-2 z-20">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="shrink-0 w-1.5 h-1.5 rounded-full bg-purple-400 animate-ping" />
          <span className="text-[11px] text-purple-100 font-semibold truncate">
            {openCount} {openCount === 1 ? 'booth' : 'booths'} open
          </span>
        </div>

        <div className="shrink-0 flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenPolicies}
            className="text-[10px] text-purple-300/80 hover:text-white underline"
          >
            Policies
          </button>
          <button
            type="button"
            onClick={onOpenMyPass}
            className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-500/25 hover:bg-purple-500/35 border border-purple-400/45 text-[11px] font-bold text-white transition-all active:scale-95 shadow-sm"
          >
            <svg
              className="w-3 h-3 text-purple-200"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M15 5v2m0 4v2m0 4v2M5 5a2 2 0 00-2 2v3a2 2 0 110 4v3a2 2 0 002 2h14a2 2 0 002-2v-3a2 2 0 110-4V7a2 2 0 00-2-2H5z"
              />
            </svg>
            <span>My Pass</span>
            {hasActivePass && (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399]" />
            )}
          </button>
        </div>
      </div>
    </>
  );
}
