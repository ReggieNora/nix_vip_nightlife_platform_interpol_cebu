'use client';

import { resolveTablePageKind, type TablePageKind } from '@nix/database';

export interface TablePageVisualConfig {
  kind: TablePageKind;
  label: string;
  headlineSuffix: string;
  sonarOuterClass: string;
  sonarMidClass: string;
  haloClass: string;
  orbClass: string;
  pillClass: string;
  badgeClass: string;
  dotClass: string;
  tileClass: string;
}

export function getTablePageVisual(requestType: unknown): TablePageVisualConfig {
  const { kind, label } = resolveTablePageKind(requestType);

  switch (kind) {
    case 'bill_out':
      return {
        kind,
        label,
        headlineSuffix: 'BILL OUT',
        sonarOuterClass: 'border-amber-300/85 shadow-[0_0_40px_rgba(251,191,36,0.52)]',
        sonarMidClass: 'border-emerald-300/70',
        haloClass: 'border-amber-400/50 shadow-[0_0_50px_rgba(245,158,11,0.4)]',
        orbClass:
          'active:scale-95 bg-gradient-to-br from-amber-400 via-amber-600 to-emerald-600 border-2 border-amber-200/85 shadow-[0_0_56px_rgba(251,191,36,0.52),inset_0_2px_18px_rgba(255,255,255,0.3)]',
        pillClass:
          'bg-amber-500/25 border-amber-300/70 text-amber-100 shadow-[0_0_16px_rgba(251,191,36,0.32)]',
        badgeClass:
          'bg-amber-500/25 border-amber-300/70 text-amber-100 shadow-[0_0_12px_rgba(251,191,36,0.32)]',
        dotClass: 'bg-amber-300 animate-ping',
        tileClass:
          'bg-amber-950/50 border-amber-400/75 shadow-[0_0_20px_rgba(251,191,36,0.28)]',
      };
    case 'ice_mixers':
      return {
        kind,
        label,
        headlineSuffix: 'ICE & MIXERS',
        sonarOuterClass: 'border-cyan-300/85 shadow-[0_0_40px_rgba(34,211,238,0.52)]',
        sonarMidClass: 'border-sky-300/70',
        haloClass: 'border-cyan-400/50 shadow-[0_0_50px_rgba(34,211,238,0.4)]',
        orbClass:
          'active:scale-95 bg-gradient-to-br from-cyan-400 via-cyan-600 to-blue-700 border-2 border-cyan-200/85 shadow-[0_0_56px_rgba(34,211,238,0.52),inset_0_2px_18px_rgba(255,255,255,0.32)]',
        pillClass:
          'bg-cyan-500/25 border-cyan-300/70 text-cyan-100 shadow-[0_0_16px_rgba(34,211,238,0.32)]',
        badgeClass:
          'bg-cyan-500/25 border-cyan-300/70 text-cyan-100 shadow-[0_0_12px_rgba(34,211,238,0.32)]',
        dotClass: 'bg-cyan-300 animate-ping',
        tileClass:
          'bg-cyan-950/50 border-cyan-400/75 shadow-[0_0_20px_rgba(34,211,238,0.28)]',
      };
    case 'more_bottles':
      return {
        kind,
        label,
        headlineSuffix: 'MORE BOTTLES',
        sonarOuterClass: 'border-violet-300/85 shadow-[0_0_40px_rgba(167,139,250,0.52)]',
        sonarMidClass: 'border-amber-300/70',
        haloClass: 'border-violet-400/50 shadow-[0_0_50px_rgba(192,132,252,0.42)]',
        orbClass:
          'active:scale-95 bg-gradient-to-br from-violet-500 via-purple-600 to-amber-500 border-2 border-amber-200/85 shadow-[0_0_58px_rgba(168,85,247,0.54),inset_0_2px_18px_rgba(255,255,255,0.3)]',
        pillClass:
          'bg-violet-500/25 border-amber-300/65 text-amber-100 shadow-[0_0_16px_rgba(168,85,247,0.34)]',
        badgeClass:
          'bg-violet-500/25 border-amber-300/65 text-amber-100 shadow-[0_0_12px_rgba(168,85,247,0.32)]',
        dotClass: 'bg-amber-300 animate-ping',
        tileClass:
          'bg-violet-950/55 border-amber-300/70 shadow-[0_0_20px_rgba(168,85,247,0.3)]',
      };
    case 'fresh_glasses':
      return {
        kind,
        label,
        headlineSuffix: 'FRESH GLASSES',
        sonarOuterClass: 'border-sky-300/85 shadow-[0_0_40px_rgba(56,189,248,0.52)]',
        sonarMidClass: 'border-white/75',
        haloClass: 'border-sky-300/50 shadow-[0_0_50px_rgba(56,189,248,0.4)]',
        orbClass:
          'active:scale-95 bg-gradient-to-br from-sky-400 via-sky-600 to-slate-700 border-2 border-white/85 shadow-[0_0_56px_rgba(56,189,248,0.52),inset_0_2px_20px_rgba(255,255,255,0.38)]',
        pillClass:
          'bg-sky-500/25 border-white/70 text-white shadow-[0_0_16px_rgba(56,189,248,0.34)]',
        badgeClass:
          'bg-sky-500/25 border-white/70 text-white shadow-[0_0_12px_rgba(56,189,248,0.32)]',
        dotClass: 'bg-sky-200 animate-ping',
        tileClass:
          'bg-sky-950/50 border-sky-300/75 shadow-[0_0_20px_rgba(56,189,248,0.28)]',
      };
    case 'call_server':
    default:
      return {
        kind: 'call_server',
        label: 'Call Server',
        headlineSuffix: 'CALL SERVER',
        sonarOuterClass: 'border-fuchsia-400/85 shadow-[0_0_40px_rgba(232,121,249,0.5)]',
        sonarMidClass: 'border-purple-300/65',
        haloClass: 'border-fuchsia-400/45 shadow-[0_0_48px_rgba(232,121,249,0.38)]',
        orbClass:
          'active:scale-95 bg-gradient-to-br from-fuchsia-500 via-purple-600 to-rose-600 border-2 border-fuchsia-300/85 shadow-[0_0_58px_rgba(232,121,249,0.55),inset_0_2px_18px_rgba(255,255,255,0.3)]',
        pillClass:
          'bg-fuchsia-500/25 border-fuchsia-400/65 text-fuchsia-100 shadow-[0_0_16px_rgba(232,121,249,0.32)]',
        badgeClass:
          'bg-fuchsia-500/25 border-fuchsia-400/65 text-fuchsia-100 shadow-[0_0_12px_rgba(232,121,249,0.3)]',
        dotClass: 'bg-fuchsia-300 animate-ping',
        tileClass:
          'bg-fuchsia-950/55 border-fuchsia-400/75 shadow-[0_0_20px_rgba(232,121,249,0.28)]',
      };
  }
}

export function TablePageIcon({
  requestType,
  className = 'w-8 h-8 text-white drop-shadow-sm',
}: {
  requestType: unknown;
  className?: string;
}) {
  const { kind } = resolveTablePageKind(requestType);

  if (kind === 'bill_out') {
    return (
      <svg
        className={className}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z" />
        <path d="M8 7h8" />
        <path d="M8 11h8" />
        <path d="M8 15h5" />
      </svg>
    );
  }

  if (kind === 'ice_mixers') {
    return (
      <svg
        className={className}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z" />
        <path d="M12 12 20 7.5" />
        <path d="M12 12v9" />
        <path d="M12 12 4 7.5" />
      </svg>
    );
  }

  if (kind === 'more_bottles') {
    return (
      <svg
        className={className}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path d="M10 2h4" />
        <path d="M10 2v4.5L7.5 10A3 3 0 0 0 7 11.7V20a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-8.3a3 3 0 0 0-.5-1.7L14 6.5V2" />
        <path d="M7 14h10" />
      </svg>
    );
  }

  if (kind === 'fresh_glasses') {
    return (
      <svg
        className={className}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path d="M8 22h8" />
        <path d="M12 11v11" />
        <path d="m19 3-7 8-7-8Z" />
        <path d="M17.5 4.5 19 3" />
      </svg>
    );
  }

  return (
    <svg
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
      />
    </svg>
  );
}
