'use client';

import { useRef, useState } from 'react';
import { EVENT_NIGHTS } from '@/lib/mock-data';
import type { AppMode } from '@/lib/types';

interface NixHeaderProps {
  appMode: AppMode;
  selectedDate: string;
  hideDateTabs?: boolean;
  onSelectDate: (dateId: string) => void;
  onTriggerStaffPin: () => void;
  onExitStaff: () => void;
  onResetDemo?: () => void;
}

export function NixHeader({
  appMode,
  selectedDate,
  hideDateTabs = false,
  onSelectDate,
  onTriggerStaffPin,
  onExitStaff,
  onResetDemo,
}: NixHeaderProps) {
  const pressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTapTimeRef = useRef<number>(0);
  const [holding, setHolding] = useState(false);

  const startHold = () => {
    setHolding(true);
    pressTimerRef.current = setTimeout(() => {
      setHolding(false);
      onTriggerStaffPin();
    }, 700);
  };

  const cancelHold = () => {
    setHolding(false);
    if (pressTimerRef.current) {
      clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
  };

  const handleClick = () => {
    const now = Date.now();
    if (now - lastTapTimeRef.current < 450) {
      cancelHold();
      onTriggerStaffPin();
    }
    lastTapTimeRef.current = now;
  };

  return (
    <header className="relative z-20 shrink-0 px-3 pt-2 pb-1.5 bg-transparent overflow-hidden">
      {/* Nix Black Cat Background Watermark (Framed behind title) */}
      <div
        className="absolute inset-x-0 top-0 h-[56px] flex items-center justify-center pointer-events-none select-none overflow-hidden"
        aria-hidden="true"
      >
        <svg
          className="w-24 h-24 text-purple-400 opacity-[0.26] drop-shadow-[0_0_14px_rgba(168,85,247,0.45)]"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M5 3.5L8.6 7.4C9.65 7.05 10.8 6.85 12 6.85C13.2 6.85 14.35 7.05 15.4 7.4L19 3.5L19.6 11.4C19.85 12.2 20 13.05 20 13.95C20 18.1 16.4 20.5 12 20.5C7.6 20.5 4 18.1 4 13.95C4 13.05 4.15 12.2 4.4 11.4L5 3.5Z"
            fill="currentColor"
            stroke="#C084FC"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          <path d="M8.1 12.6L10.4 13.5L8.5 14.3L8.1 12.6Z" fill="#07040F" />
          <path d="M15.9 12.6L13.6 13.5L15.5 14.3L15.9 12.6Z" fill="#07040F" />
        </svg>
      </div>

      <div className="relative flex items-center justify-center min-h-[34px]">
        {/* Centered Editorial Venue Title (Double-click / Double-tap / 700ms Hold for Staff PIN) */}
        <button
          id="nix-secret-trigger"
          type="button"
          title="Double-click or hold for Staff PIN"
          onPointerDown={startHold}
          onPointerUp={cancelHold}
          onPointerLeave={cancelHold}
          onPointerCancel={cancelHold}
          onDoubleClick={(e) => {
            e.preventDefault();
            cancelHold();
            onTriggerStaffPin();
          }}
          onClick={handleClick}
          className="relative flex flex-col items-center justify-center px-6 py-0.5 rounded-xl active:scale-95 transition-transform select-none cursor-pointer"
        >
          <h1 className="font-display font-extrabold text-[18px] tracking-[0.28em] text-white leading-none uppercase pl-[0.28em] drop-shadow-[0_2px_10px_rgba(7,4,15,0.95)]">
            INTERPOL
          </h1>
          <span className="text-[9px] font-bold tracking-[0.36em] text-purple-200 uppercase mt-0.5 pl-[0.36em] drop-shadow-[0_1px_6px_rgba(7,4,15,0.95)]">
            VIP
          </span>
          {holding && (
            <span
              aria-hidden="true"
              className="absolute inset-0 rounded-xl border border-purple-300/60 animate-ping pointer-events-none"
            />
          )}
        </button>

        {/* Staff Controls (Only visible when inside Staff Terminal) */}
        {appMode === 'staff' && (
          <div className="absolute right-0 flex items-center gap-1.5">
            {onResetDemo && (
              <button
                type="button"
                onClick={onResetDemo}
                className="px-2 py-1 rounded-xl bg-white/5 hover:bg-white/10 border border-purple-500/25 text-[10px] font-bold text-purple-200 transition-all"
              >
                Reset Demo
              </button>
            )}
            <button
              type="button"
              onClick={onExitStaff}
              className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-[10px] font-bold text-rose-200 transition-all"
            >
              <span>Exit Staff</span>
            </button>
          </div>
        )}
      </div>

      {/* Full-Width 3-Column Date Grid (Hidden while viewing an active My Pass screen) */}
      {appMode === 'guest' && !hideDateTabs && (
        <div className="relative mt-1.5 grid grid-cols-3 gap-1.5" role="group" aria-label="Event nights">
          {EVENT_NIGHTS.map((d) => {
            const active = d.id === selectedDate;
            return (
              <button
                key={d.id}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectDate(d.id)}
                className={`w-full px-2 py-1 rounded-xl border text-center transition-all ${
                  active
                    ? 'bg-purple-600/30 border-purple-400 text-white shadow-[0_0_12px_rgba(168,85,247,0.2)]'
                    : 'bg-plum/85 border-purple-500/20 text-purple-300/70 hover:text-white'
                }`}
              >
                <span className="text-[11px] font-bold block leading-tight">{d.label}</span>
                <span
                  className={`text-[9px] block leading-tight truncate ${
                    active ? 'text-purple-200' : 'text-purple-400/60'
                  }`}
                >
                  {d.tag}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </header>
  );
}
