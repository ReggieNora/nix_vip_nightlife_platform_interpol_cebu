'use client';

import { useEffect, useRef, useState } from 'react';
import { EVENT_NIGHTS } from '@/lib/mock-data';
import type { AppMode } from '@/lib/types';

interface NixHeaderProps {
  appMode: AppMode;
  selectedDate: string;
  hideDateTabs?: boolean;
  showGuestMenu?: boolean;
  onSelectDate: (dateId: string) => void;
  onTriggerStaffPin: () => void;
  onExitStaff: () => void;
  onViewFloorplan?: () => void;
  onResetDemo?: () => void;
}

export function NixHeader({
  appMode,
  selectedDate,
  hideDateTabs = false,
  showGuestMenu = false,
  onSelectDate,
  onTriggerStaffPin,
  onExitStaff,
  onViewFloorplan,
  onResetDemo,
}: NixHeaderProps) {
  const pressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTapTimeRef = useRef<number>(0);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [holding, setHolding] = useState(false);
  const [guestMenuOpen, setGuestMenuOpen] = useState(false);

  useEffect(() => {
    if (!showGuestMenu) {
      setGuestMenuOpen(false);
    }
  }, [showGuestMenu]);

  useEffect(() => {
    if (!guestMenuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setGuestMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setGuestMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [guestMenuOpen]);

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

  const isConciergeHeader = appMode === 'guest' && hideDateTabs;

  return (
    <header
      className={`relative z-50 shrink-0 bg-transparent overflow-visible ${
        isConciergeHeader ? 'px-4 pt-4 pb-2 min-h-[144px]' : 'px-3 pt-2.5 pb-1.5'
      }`}
    >
      <div
        className={`relative flex items-center justify-center overflow-visible ${
          isConciergeHeader ? 'min-h-[124px]' : 'min-h-[96px]'
        }`}
      >
        {/* Soft Radial Ambient Purple Backlight + Full Unclipped Interpol Black-Cat Emblem */}
        <div
          className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-visible"
          aria-hidden="true"
        >
          <div
            className={`pointer-events-none absolute rounded-full bg-[radial-gradient(circle,rgba(168,85,247,0.20)_0%,rgba(88,28,135,0.07)_42%,transparent_68%)] ${
              isConciergeHeader ? 'w-56 h-56' : 'w-48 h-48'
            }`}
          />
          <svg
            className={`relative overflow-visible text-purple-400 opacity-[0.22] drop-shadow-[0_0_18px_rgba(168,85,247,0.45)] ${
              isConciergeHeader ? 'w-[118px] h-[118px]' : 'w-[96px] h-[96px]'
            }`}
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
          className="relative z-10 flex flex-col items-center justify-center px-10 py-1 rounded-xl active:scale-95 transition-transform select-none cursor-pointer"
        >
          <h1 className="leading-none flex items-center justify-center">
            <img
              data-header-logo
              src="/interpol-logo.png"
              alt="Interpol"
              className={`h-auto object-contain opacity-95 drop-shadow-[0_2px_12px_rgba(7,4,15,0.95)] ${
                isConciergeHeader ? 'w-52 sm:w-64' : 'w-44 sm:w-52'
              }`}
            />
          </h1>
          <span
            className={`font-semibold tracking-[0.25em] text-purple-200 opacity-90 uppercase pl-[0.25em] drop-shadow-[0_1px_6px_rgba(7,4,15,0.95)] ${
              isConciergeHeader ? 'text-[13px] mt-2' : 'text-[11px] mt-1'
            }`}
          >
            VIP
          </span>
          {holding && (
            <span
              aria-hidden="true"
              className="absolute inset-0 rounded-xl border border-purple-300/60 animate-ping pointer-events-none"
            />
          )}
        </button>

        {/* Quiet Top-Right Utility Menu (Checked-In VIP Concierge Mode) */}
        {appMode === 'guest' && showGuestMenu && (
          <div ref={menuRef} className="absolute right-0 top-0 flex items-center z-20">
            <button
              type="button"
              aria-label="VIP concierge menu"
              aria-expanded={guestMenuOpen}
              aria-haspopup="menu"
              onClick={() => setGuestMenuOpen((open) => !open)}
              className="w-8 h-8 rounded-full flex items-center justify-center text-purple-200/75 hover:text-white hover:bg-white/5 active:scale-95 transition-all"
            >
              <svg
                className="w-4 h-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            </button>

            {guestMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-10 w-44 rounded-2xl border border-purple-500/25 bg-[#120A24]/95 backdrop-blur-xl shadow-[0_14px_36px_rgba(4,2,10,0.85)] p-1.5 flex flex-col gap-1 z-50"
              >
                {onViewFloorplan && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setGuestMenuOpen(false);
                      onViewFloorplan();
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-purple-100 hover:bg-purple-500/20 hover:text-white transition-colors flex items-center gap-2"
                  >
                    <svg
                      className="w-3.5 h-3.5 text-purple-300 shrink-0"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7"
                      />
                    </svg>
                    <span>View Floorplan</span>
                  </button>
                )}
                {onResetDemo && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setGuestMenuOpen(false);
                      onResetDemo();
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-purple-200/85 hover:bg-rose-500/15 hover:text-rose-200 transition-colors flex items-center gap-2"
                  >
                    <svg
                      className="w-3.5 h-3.5 text-purple-300/80 shrink-0"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                      />
                    </svg>
                    <span>Reset Demo</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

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
