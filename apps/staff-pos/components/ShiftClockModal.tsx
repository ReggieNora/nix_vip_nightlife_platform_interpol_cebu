'use client';

import { useEffect, useRef } from 'react';
import {
  evaluateClockInEligibility,
  formatClockDuration,
  formatClockTime,
  type StaffAttendanceRecord,
  type StaffProfileId,
} from './staffAttendance';

interface ShiftClockModalProps {
  open: boolean;
  record: StaffAttendanceRecord | null;
  nowMs: number;
  onClose: () => void;
  onClockIn: (id: StaffProfileId) => void;
  onClockOut: (id: StaffProfileId) => void;
}

export function ShiftClockModal({
  open,
  record,
  nowMs,
  onClose,
  onClockIn,
  onClockOut,
}: ShiftClockModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && record && !dialog.open) {
      dialog.showModal();
    } else if ((!open || !record) && dialog.open) {
      dialog.close();
    }
  }, [open, record]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };

    dialog.addEventListener('close', handleClose);

    let pressedOutside = false;
    const supportsClosedBy =
      typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype;

    const isOutside = (e: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      );
    };

    const handlePointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const handlePointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e) && dialog.open) {
        dialog.close();
      }
      pressedOutside = false;
    };

    if (!supportsClosedBy) {
      dialog.addEventListener('pointerdown', handlePointerDown);
      dialog.addEventListener('pointerup', handlePointerUp);
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      if (!supportsClosedBy) {
        dialog.removeEventListener('pointerdown', handlePointerDown);
        dialog.removeEventListener('pointerup', handlePointerUp);
      }
    };
  }, [onClose]);

  if (!record) return null;

  const eligibility = evaluateClockInEligibility(record);
  const isBlocked = !record.clockedIn && !eligibility.canClockIn;

  const statusLine = isBlocked
    ? `Blocked • ${eligibility.distanceLabel} away & Outside Shift`
    : record.ownerShiftOverride && !eligibility.withinGeofence
      ? 'Owner Shift Override Approved'
      : record.locationLabel;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="shift-clock-modal-title"
      className="nix-detail-dialog"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="w-full max-w-[360px] mx-auto rounded-[2rem] bg-plum/95 border border-purple-400/35 shadow-[0_24px_80px_rgba(0,0,0,0.9),0_0_40px_rgba(168,85,247,0.28)] p-6 text-center space-y-5">
        {/* Identity & Shift Window */}
        <div className="space-y-1.5">
          <p className="text-[10px] uppercase tracking-[0.24em] font-extrabold text-purple-300/75">
            {record.clockedIn ? 'Active Shift' : 'Shift Check-In'}
          </p>
          <h2
            id="shift-clock-modal-title"
            className="font-display font-extrabold text-xl text-white leading-tight"
          >
            {record.name}
          </h2>
          <p className="text-sm font-semibold text-purple-100/90 tabular-nums">
            {record.shiftWindow}
          </p>
          {record.clockedIn && (
            <p className="text-xs text-purple-300/75 tabular-nums">
              Since {formatClockTime(record.clockedInAt)} •{' '}
              {formatClockDuration(record.clockedInAt, nowMs)}
            </p>
          )}
        </div>

        {/* Single Concise Status Line */}
        <div
          role={isBlocked ? 'alert' : 'status'}
          className="rounded-xl bg-midnight/80 border border-purple-500/20 px-3.5 py-2.5"
        >
          <p
            className={`text-xs font-semibold tabular-nums ${
              isBlocked ? 'text-rose-300' : 'text-emerald-300/85'
            }`}
          >
            {statusLine}
          </p>
        </div>

        {/* Single Crisp Action Button + Subtle Dismiss Link */}
        <div className="space-y-3">
          {record.clockedIn ? (
            <button
              type="button"
              onClick={() => onClockOut(record.id)}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-110 active:scale-[0.99] text-midnight font-display font-extrabold text-sm tracking-wide shadow-lg shadow-amber-500/25 transition-all"
            >
              Clock Out
            </button>
          ) : eligibility.canClockIn ? (
            <button
              type="button"
              onClick={() => onClockIn(record.id)}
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
            {record.clockedIn ? 'Close' : 'View Only'}
          </button>
        </div>
      </div>
    </dialog>
  );
}
