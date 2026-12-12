'use client';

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

function formatCompactPrice(amount: number): string {
  const k = amount / 1000;
  return Number.isInteger(k) ? `₱${k}k` : `₱${k.toFixed(1)}k`;
}

export function GuestFloorplan({
  selectedDate,
  tables,
  selectedZone: _selectedZone,
  selectedTableId,
  hasActivePass,
  checkedInBoothLabel,
  onSelectZone: _onSelectZone,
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

      {/* Single Mezzanine VIP Scope Label & Seat Chart Legend Strip (Zero Secondary Floor Tabs) */}
      <div className="relative z-20 shrink-0 px-3 pt-1 pb-1.5 flex items-center justify-between gap-2 bg-transparent">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#120B24] border border-purple-500/25 text-[9.5px] font-extrabold uppercase tracking-[0.16em] text-purple-200">
          <span className="w-1.5 h-1.5 rounded-full bg-purple-400 shadow-[0_0_6px_#a855f7]" />
          Mezzanine VIP
        </span>

        <div className="flex items-center justify-end gap-3 text-[10px] font-medium text-purple-200/75">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-purple-400 shadow-[0_0_6px_#a855f7]" />
            Open
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-400" />
            Held
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#18102b] border border-purple-700/50" />
            Full
          </span>
        </div>
      </div>

      {/* Dynamic Upward-Faded Event Promotional Banner */}
      <EventPromoBanner selectedDate={selectedDate} />

      {/* Centered Architectural Interpol Mezzanine VIP Floorplan Canvas (#090612) */}
      <div className="flex-1 min-h-0 w-full flex items-center justify-center px-2.5 py-1 relative overflow-hidden">
        <svg
          id="club-floorplan-svg"
          viewBox="0 0 360 450"
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label="Interpol Cebu Mezzanine VIP interactive floorplan"
          className="w-full h-full max-h-full select-none"
        >
          <defs>
            <radialGradient id="mezzDjNeonGlow" cx="39%" cy="8%" r="48%">
              <stop offset="0%" stopColor="#A855F7" stopOpacity="0.42" />
              <stop offset="45%" stopColor="#6D28D9" stopOpacity="0.14" />
              <stop offset="100%" stopColor="#090612" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="mezzGoldRail" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.72" />
              <stop offset="50%" stopColor="#FBBF24" stopOpacity="0.48" />
              <stop offset="100%" stopColor="#D97706" stopOpacity="0.7" />
            </linearGradient>
            <linearGradient id="mezzVioletStrip" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#D946EF" stopOpacity="0.82" />
              <stop offset="50%" stopColor="#A855F7" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#C026D3" stopOpacity="0.82" />
            </linearGradient>
            <filter id="djGlowFilter" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="3.2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <linearGradient id="ownersGoldSurface" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#1E170B" />
              <stop offset="55%" stopColor="#161108" />
              <stop offset="100%" stopColor="#100C05" />
            </linearGradient>
            <filter id="ownersGoldGlow" x="-35%" y="-35%" width="170%" height="170%">
              <feDropShadow
                dx="0"
                dy="0"
                stdDeviation="5.5"
                floodColor="#E5B869"
                floodOpacity="0.42"
              />
            </filter>
          </defs>

          {/* Outer Dark-Obsidian Architectural Enclosure (#090612) */}
          <rect
            x="6"
            y="6"
            width="348"
            height="438"
            rx="18"
            fill="#090612"
            stroke="rgba(168,85,247,0.24)"
            strokeWidth="1.5"
          />
          <rect x="6" y="6" width="348" height="240" rx="18" fill="url(#mezzDjNeonGlow)" />

          {/* Architectural Inner Structural Frame */}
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

          {/* Subtle Floor Tile Grid on Main Dancefloor */}
          <g stroke="rgba(255,255,255,0.03)" strokeWidth="0.75">
            <line x1="86" y1="90" x2="86" y2="394" />
            <line x1="158" y1="90" x2="158" y2="394" />
            <line x1="14" y1="165" x2="236" y2="165" />
            <line x1="14" y1="240" x2="236" y2="240" />
            <line x1="14" y1="315" x2="236" y2="315" />
          </g>

          {/* TOP-CENTER: DJ BOOTH WITH NEON VIOLET GLOW */}
          <g>
            {/* Top Neon Violet Bar */}
            <line
              x1="106"
              y1="20"
              x2="176"
              y2="20"
              stroke="#C084FC"
              strokeWidth="2.8"
              strokeLinecap="round"
              filter="url(#djGlowFilter)"
            />
            {/* Angled DJ Console Body */}
            <path
              d="M 104 20 L 178 20 L 178 56 L 164 68 L 118 68 L 104 56 Z"
              fill="#140B29"
              stroke="#A855F7"
              strokeWidth="1.5"
            />
            {/* Minimalist Dual Turntable Console Detail */}
            <rect
              x="114"
              y="28"
              width="54"
              height="16"
              rx="3"
              fill="#090612"
              stroke="rgba(192,132,252,0.35)"
              strokeWidth="0.8"
            />
            <circle cx="124" cy="36" r="5" fill="none" stroke="rgba(216,180,254,0.55)" strokeWidth="0.9" />
            <circle cx="124" cy="36" r="1.5" fill="#C084FC" />
            <circle cx="158" cy="36" r="5" fill="none" stroke="rgba(216,180,254,0.55)" strokeWidth="0.9" />
            <circle cx="158" cy="36" r="1.5" fill="#C084FC" />
            <rect x="136" y="31" width="10" height="10" rx="1.5" fill="rgba(168,85,247,0.25)" />
            {/* Front Angled Neon Violet Edge */}
            <path
              d="M 106 56 L 118 67 L 164 67 L 176 56"
              fill="none"
              stroke="#D946EF"
              strokeWidth="2"
              strokeLinecap="round"
              filter="url(#djGlowFilter)"
            />
            <text
              x="141"
              y="58"
              textAnchor="middle"
              fill="#F3E8FF"
              fontSize="10"
              fontWeight="800"
              letterSpacing="2"
            >
              DJ
            </text>
          </g>

          {/* TOP-RIGHT: FEMALE CR */}
          <g>
            <rect
              x="272"
              y="20"
              width="70"
              height="44"
              rx="6"
              fill="#120C22"
              stroke="rgba(148,163,184,0.22)"
              strokeWidth="1"
            />
            <text
              x="307"
              y="45"
              textAnchor="middle"
              fill="rgba(203,213,225,0.68)"
              fontSize="7.5"
              fontWeight="700"
              letterSpacing="1"
            >
              FEMALE CR
            </text>
          </g>

          {/* CENTER DANCEFLOOR WATERMARK: INTERPOL */}
          <g opacity="0.22" pointerEvents="none">
            <text
              x="126"
              y="232"
              textAnchor="middle"
              fill="#E9D5FF"
              fontSize="21"
              fontWeight="800"
              letterSpacing="4.5"
            >
              INTERPOL
            </text>
            <text
              x="126"
              y="249"
              textAnchor="middle"
              fill="#A855F7"
              fontSize="7.5"
              fontWeight="700"
              letterSpacing="2.8"
            >
              CEBU • MAIN FLOOR
            </text>
          </g>

          {/* RIGHT CORRIDOR: MEZZANINE WALKWAY + NEON ACCENT RAILS */}
          <g>
            <rect
              x="236"
              y="84"
              width="29"
              height="312"
              fill="rgba(255,255,255,0.02)"
            />
            {/* Warm Champagne-Gold Mezzanine Edge Line */}
            <line
              x1="236"
              y1="84"
              x2="236"
              y2="396"
              stroke="url(#mezzGoldRail)"
              strokeWidth="1.6"
            />
            {/* Neon Violet Booth Partition Accent Line */}
            <line
              x1="265"
              y1="84"
              x2="265"
              y2="366"
              stroke="url(#mezzVioletStrip)"
              strokeWidth="2.2"
            />
            <text
              x="251"
              y="232"
              textAnchor="middle"
              fill="rgba(233,213,255,0.58)"
              fontSize="9"
              fontWeight="800"
              letterSpacing="2.6"
              transform="rotate(90 251 232)"
            >
              MEZZANINE
            </text>
          </g>

          {/* LOWER-RIGHT: BAR + 3 BAR STOOLS */}
          <g>
            <circle cx="255" cy="386" r="4.5" fill="#18102B" stroke="rgba(251,191,36,0.45)" strokeWidth="1" />
            <circle cx="255" cy="401" r="4.5" fill="#18102B" stroke="rgba(251,191,36,0.45)" strokeWidth="1" />
            <circle cx="255" cy="416" r="4.5" fill="#18102B" stroke="rgba(251,191,36,0.45)" strokeWidth="1" />
            <rect
              x="264"
              y="374"
              width="31"
              height="54"
              rx="5"
              fill="#150E26"
              stroke="rgba(251,191,36,0.48)"
              strokeWidth="1.2"
            />
            <text
              x="279.5"
              y="404"
              textAnchor="middle"
              fill="#FDE68A"
              fontSize="8.5"
              fontWeight="800"
              letterSpacing="1.2"
            >
              BAR
            </text>
          </g>

          {/* BOTTOM-RIGHT: MALE CR */}
          <g>
            <rect
              x="301"
              y="382"
              width="41"
              height="48"
              rx="6"
              fill="#120C22"
              stroke="rgba(148,163,184,0.22)"
              strokeWidth="1"
            />
            <text
              x="321.5"
              y="404"
              textAnchor="middle"
              fill="rgba(203,213,225,0.68)"
              fontSize="7.2"
              fontWeight="700"
              letterSpacing="0.8"
            >
              MALE
            </text>
            <text
              x="321.5"
              y="415"
              textAnchor="middle"
              fill="rgba(203,213,225,0.68)"
              fontSize="7.2"
              fontWeight="700"
              letterSpacing="0.8"
            >
              CR
            </text>
          </g>

          {/* BOTTOM-LEFT: STAIRS */}
          <g>
            <rect
              x="22"
              y="354"
              width="48"
              height="76"
              rx="6"
              fill="#120C22"
              stroke="rgba(251,191,36,0.34)"
              strokeWidth="1.1"
            />
            {[364, 372, 380, 388, 396, 404].map((sy) => (
              <line
                key={sy}
                x1="26"
                y1={sy}
                x2="66"
                y2={sy}
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="1"
              />
            ))}
            <text
              x="46"
              y="422"
              textAnchor="middle"
              fill="rgba(226,232,240,0.78)"
              fontSize="7.8"
              fontWeight="800"
              letterSpacing="1.2"
            >
              STAIRS
            </text>
          </g>

          {/* BOTTOM CORRIDOR: WALK WAY */}
          <g>
            <line
              x1="74"
              y1="396"
              x2="236"
              y2="396"
              stroke="rgba(251,191,36,0.45)"
              strokeWidth="1.4"
            />
            <text
              x="160"
              y="420"
              textAnchor="middle"
              fill="rgba(226,232,240,0.65)"
              fontSize="8.5"
              fontWeight="800"
              letterSpacing="2.2"
            >
              WALK WAY
            </text>
          </g>

          {/* 7 INTERACTIVE MEZZANINE VIP BOOTH NODES */}
          <g id="svg-tables-layer">
            {tables.map((t) => {
              const isSelected = selectedTableId === t.id && t.status === 'available';
              const isOwners =
                t.id === "OWNER'S TABLE" || t.name.toUpperCase().includes('OWNER');
              const isTopFlagship = isOwners || t.id === 'VVIP 1';

              let fill = isOwners ? '#161108' : '#130D24';
              let stroke = isOwners ? 'rgba(229, 184, 105, 0.55)' : '#33205C';
              let textFill = isOwners ? '#C9A25C' : '#7C65AD';
              let glowClass = '';
              let subText = 'FULL';

              if (t.status === 'available') {
                if (isOwners) {
                  fill = isSelected ? '#241B0C' : 'url(#ownersGoldSurface)';
                  stroke = isSelected ? '#F7DC9E' : '#E5B869';
                  textFill = '#F7DC9E';
                  glowClass = isSelected ? 'svg-booth-selected' : '';
                  subText = `${formatCompactPrice(t.minSpend)} • ${t.capacity}P`;
                } else {
                  fill = isSelected ? 'rgba(192, 132, 252, 0.34)' : 'rgba(139, 92, 246, 0.18)';
                  stroke = isSelected ? '#F3E8FF' : isTopFlagship ? '#F59E0B' : '#A855F7';
                  textFill = '#FFFFFF';
                  glowClass = isSelected ? 'svg-booth-selected' : 'svg-booth-avail';
                  subText = formatCompactPrice(t.minSpend);
                }
              } else if (t.status === 'held') {
                fill = isOwners ? 'rgba(229, 184, 105, 0.2)' : 'rgba(245, 158, 11, 0.16)';
                stroke = isOwners ? '#E5B869' : '#F59E0B';
                textFill = isOwners ? '#F7DC9E' : '#FCD34D';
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
                      ? `Open, ₱${t.minSpend.toLocaleString('en-PH')} consumable, up to ${t.capacity} pax`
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
                  filter={isOwners && t.status !== 'booked' ? 'url(#ownersGoldGlow)' : undefined}
                  className={`${
                    t.status === 'available' ? 'cursor-pointer' : 'cursor-not-allowed'
                  } transition-opacity duration-200 ${glowClass}`}
                >
                  <rect
                    x={t.x}
                    y={t.y}
                    width={t.w}
                    height={t.h}
                    rx="9"
                    fill={fill}
                    stroke={stroke}
                    strokeOpacity={isOwners && !isSelected && t.status === 'available' ? 0.85 : 1}
                    strokeWidth={isSelected ? '2.4' : isOwners ? '1.8' : '1.5'}
                  />
                  {/* Subtle Architectural Booth Couch Outline Inside */}
                  {isTopFlagship ? (
                    <path
                      d={`M ${t.x + 6} ${t.y + t.h - 6} L ${t.x + 6} ${t.y + 6} L ${t.x + t.w - 6} ${t.y + 6} L ${t.x + t.w - 6} ${t.y + t.h - 6}`}
                      fill="none"
                      stroke={
                        isOwners
                          ? 'rgba(229,184,105,0.34)'
                          : t.status === 'available'
                            ? 'rgba(253,230,138,0.28)'
                            : 'rgba(255,255,255,0.08)'
                      }
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ) : (
                    <path
                      d={`M ${t.x + t.w - 14} ${t.y + 6} L ${t.x + t.w - 6} ${t.y + 6} L ${t.x + t.w - 6} ${t.y + t.h - 6} L ${t.x + t.w - 14} ${t.y + t.h - 6}`}
                      fill="none"
                      stroke={t.status === 'available' ? 'rgba(233,213,255,0.28)' : 'rgba(255,255,255,0.08)'}
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}

                  {isOwners ? (
                    <>
                      {/* Single Status Dot Top-Right */}
                      <circle
                        cx={t.x + t.w - 8.5}
                        cy={t.y + 8.5}
                        r="2.6"
                        fill={
                          t.status === 'available'
                            ? '#34D399'
                            : t.status === 'held'
                              ? '#FBBF24'
                              : '#64748B'
                        }
                      />
                      {/* Clean Crown Icon Above Title (No FLAGSHIP Pill) */}
                      <path
                        d={`M ${t.x + t.w / 2 - 4.2} ${t.y + 13.8} L ${t.x + t.w / 2 - 5.2} ${t.y + 8.4} L ${t.x + t.w / 2 - 2.3} ${t.y + 10.8} L ${t.x + t.w / 2} ${t.y + 7.6} L ${t.x + t.w / 2 + 2.3} ${t.y + 10.8} L ${t.x + t.w / 2 + 5.2} ${t.y + 8.4} L ${t.x + t.w / 2 + 4.2} ${t.y + 13.8} Z`}
                        fill="#E5B869"
                      />
                      <text
                        x={t.x + t.w / 2}
                        y={t.y + 25.5}
                        textAnchor="middle"
                        fill={textFill}
                        fontSize="8.8"
                        fontWeight="800"
                        letterSpacing="0.5"
                      >
                        OWNER&apos;S
                      </text>
                      <text
                        x={t.x + t.w / 2}
                        y={t.y + 35.5}
                        textAnchor="middle"
                        fill={textFill}
                        fontSize="8.4"
                        fontWeight="800"
                        letterSpacing="0.5"
                      >
                        TABLE
                      </text>
                      <text
                        x={t.x + t.w / 2}
                        y={t.y + 50}
                        textAnchor="middle"
                        fill={t.status === 'available' ? '#F5D28E' : textFill}
                        fontSize="8.2"
                        fontWeight="700"
                      >
                        {t.status === 'available'
                          ? `${formatCompactPrice(t.minSpend).toLowerCase()} min`
                          : subText}
                      </text>
                    </>
                  ) : (
                    <>
                      <circle
                        cx={t.x + t.w - 8.5}
                        cy={t.y + 8.5}
                        r="2.5"
                        fill={
                          t.status === 'available'
                            ? '#34D399'
                            : t.status === 'held'
                              ? '#FBBF24'
                              : '#64748B'
                        }
                      />
                      <text
                        x={t.x + t.w / 2}
                        y={t.y + t.h / 2 - 2}
                        textAnchor="middle"
                        fill={textFill}
                        fontSize="10.5"
                        fontWeight="800"
                      >
                        {t.id}
                      </text>
                      <text
                        x={t.x + t.w / 2}
                        y={t.y + t.h / 2 + 11}
                        textAnchor="middle"
                        fill={isSelected ? '#F3E8FF' : t.status === 'available' ? '#E9D5FF' : textFill}
                        fontSize="8.2"
                        fontWeight="700"
                      >
                        {t.status === 'available'
                          ? `${formatCompactPrice(t.minSpend).toLowerCase()} min`
                          : subText}
                      </text>
                    </>
                  )}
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
            {openCount} of {tables.length} VIP {openCount === 1 ? 'booth' : 'booths'} open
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
