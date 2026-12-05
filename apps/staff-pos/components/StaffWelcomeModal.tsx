'use client';

import { useEffect } from 'react';
import { NIX_CAT_EMBLEM } from '@nix/ui';
import {
  evaluateClockInEligibility,
  type StaffAttendanceRecord,
  type StaffProfileId,
} from './staffAttendance';

interface StaffWelcomeModalProps {
  open: boolean;
  staffName: string | null;
  isOwner: boolean;
  record: StaffAttendanceRecord | null;
  onClose: () => void;
  onClockIn: (id: StaffProfileId) => void;
}

function parseDisplayIdentity(
  staffName: string,
  record: StaffAttendanceRecord | null,
  isOwner: boolean
): { firstName: string; roleLine: string } {
  if (isOwner) {
    return { firstName: 'Owner', roleLine: 'GM • Full Access' };
  }
  if (record) {
    return { firstName: record.shortName, roleLine: record.roleLabel };
  }
  const match = staffName.trim().match(/^([^(]+?)(?:\s*\(([^)]+)\))?$/);
  const rawName = match?.[1]?.trim() || staffName.trim();
  const firstName = rawName.split(/\s+/)[0] || rawName;
  const roleLine = match?.[2]?.trim() || 'VIP Floor Staff';
  return { firstName, roleLine };
}

export function StaffWelcomeModal({
  open,
  staffName,
  isOwner,
  record,
  onClose,
  onClockIn,
}: StaffWelcomeModalProps) {
  const needsClockAction = Boolean(!isOwner && record && !record.clockedIn);

  // Auto-dismiss smoothly after 1.6s when staff is already clocked in (or Owner)
  useEffect(() => {
    if (!open || needsClockAction) return;
    const timer = setTimeout(() => {
      onClose();
    }, 1600);
    return () => clearTimeout(timer);
  }, [open, needsClockAction, onClose]);

  // Allow Escape key to dismiss cleanly
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open || !staffName) return null;

  const { firstName, roleLine } = parseDisplayIdentity(staffName, record, isOwner);
  const eligibility = record ? evaluateClockInEligibility(record) : null;
  const isBlocked = Boolean(record && !record.clockedIn && eligibility && !eligibility.canClockIn);

  const statusLine = record
    ? isBlocked
      ? `Blocked • ${eligibility?.distanceLabel} away & Outside Shift`
      : record.ownerShiftOverride && !eligibility?.withinGeofence
        ? 'Owner Shift Override Approved'
        : record.locationLabel
    : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="staff-welcome-heading"
      onClick={() => {
        if (!needsClockAction) {
          onClose();
        }
      }}
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-5 ${
        !needsClockAction ? 'cursor-pointer' : ''
      }`}
    >
      <div
        onClick={(e) => {
          if (needsClockAction) {
            e.stopPropagation();
          }
        }}
        className={`w-full max-w-[340px] rounded-[2rem] bg-plum/95 backdrop-blur-xl border p-6 text-center space-y-4 shadow-[0_24px_80px_rgba(0,0,0,0.9),0_0_44px_rgba(168,85,247,0.28)] ${
          isOwner ? 'border-amber-400/40' : 'border-purple-400/35'
        }`}
      >
        {/* Borderless Glowing Nix Cat Emblem */}
        <svg
          className={`w-12 h-12 mx-auto ${
            isOwner
              ? 'text-amber-400 drop-shadow-[0_0_18px_rgba(245,158,11,0.55)]'
              : 'text-purple-300 drop-shadow-[0_0_18px_rgba(168,85,247,0.55)]'
          }`}
          viewBox={NIX_CAT_EMBLEM.viewBox}
          fill="none"
          aria-hidden="true"
        >
          <path
            d={NIX_CAT_EMBLEM.silhouettePath}
            fill="currentColor"
            stroke={isOwner ? '#FBBF24' : NIX_CAT_EMBLEM.strokeColor}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path d={NIX_CAT_EMBLEM.leftEyePath} fill={NIX_CAT_EMBLEM.eyeDarkFill} />
          <path d={NIX_CAT_EMBLEM.rightEyePath} fill={NIX_CAT_EMBLEM.eyeDarkFill} />
        </svg>

        {/* Welcome Heading + Role Line */}
        <div className="space-y-1">
          <h2
            id="staff-welcome-heading"
            className="font-display font-extrabold text-2xl text-white tracking-tight leading-tight"
          >
            Welcome, {firstName}
          </h2>
          <p
            className={`text-xs font-semibold ${
              isOwner ? 'text-amber-300' : 'text-purple-300/80'
            }`}
          >
            {roleLine}
          </p>
        </div>

        {/* Integrated Clock-In Prompt (when staff is not yet clocked in / blocked) */}
        {needsClockAction && record && eligibility ? (
          <div className="space-y-4 pt-1">
            <div className="rounded-xl bg-midnight/80 border border-purple-500/20 px-3.5 py-2.5 space-y-1">
              <p className="text-xs font-semibold text-purple-100/90 tabular-nums">
                {record.shiftWindow}
              </p>
              {statusLine && (
                <p
                  role={isBlocked ? 'alert' : 'status'}
                  className={`text-[11px] font-semibold tabular-nums ${
                    isBlocked ? 'text-rose-300' : 'text-emerald-300/85'
                  }`}
                >
                  {statusLine}
                </p>
              )}
            </div>

            <div className="space-y-2.5">
              {eligibility.canClockIn ? (
                <button
                  type="button"
                  onClick={() => {
                    onClockIn(record.id);
                    onClose();
                  }}
                  className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:brightness-110 active:scale-[0.99] text-midnight font-display font-extrabold text-sm tracking-wide shadow-lg shadow-emerald-500/25 transition-all"
                >
                  Clock In
                </button>
              ) : (
                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  className="w-full py-3.5 rounded-2xl bg-rose-950/70 border border-rose-500/40 text-rose-200/75 font-display font-extrabold text-sm tracking-wide cursor-not-allowed"
                >
                  Clock In Unavailable
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                className="inline-block text-xs font-semibold text-purple-300/75 hover:text-white transition-colors"
              >
                View Only
              </button>
            </div>
          </div>
        ) : (
          /* Already Clocked In / Owner subtle confirmation line */
          <p className="text-[11px] font-medium text-emerald-300/80">
            {isOwner
              ? 'Owner Command Ready'
              : record
                ? `Clocked In • ${record.locationLabel}`
                : 'Ready for Floor Service'}
          </p>
        )}
      </div>
    </div>
  );
}
