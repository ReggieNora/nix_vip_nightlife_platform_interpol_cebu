'use client';

import { useEffect, useRef, useState } from 'react';
import {
  calculateDistanceMeters,
  evaluateClockInEligibility,
  formatClockDuration,
  formatClockTime,
  formatDistanceLabel,
  INTERPOL_CEBU_COORDS,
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
  onToggleDemoLocation: (id: StaffProfileId) => void;
  onApplyLiveGps: (id: StaffProfileId, distanceMeters: number) => void;
  onResetDemoGps: (id: StaffProfileId) => void;
  onRecordBlockedAttempt: (id: StaffProfileId) => void;
}

export function ShiftClockModal({
  open,
  record,
  nowMs,
  onClose,
  onClockIn,
  onClockOut,
  onToggleDemoLocation,
  onApplyLiveGps,
  onResetDemoGps,
  onRecordBlockedAttempt,
}: ShiftClockModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsStatusMsg, setGpsStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && record && !dialog.open) {
      setGpsStatusMsg(null);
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

  const handleCheckRealGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatusMsg('Browser Geolocation unavailable — using Demo Telemetry.');
      return;
    }

    setGpsLoading(true);
    setGpsStatusMsg('Querying live device GPS coordinates...');

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const meters = calculateDistanceMeters(
          pos.coords.latitude,
          pos.coords.longitude,
          INTERPOL_CEBU_COORDS.lat,
          INTERPOL_CEBU_COORDS.lng
        );
        onApplyLiveGps(record.id, meters);
        setGpsLoading(false);
        setGpsStatusMsg(
          `Live GPS lock: ${formatDistanceLabel(meters)} from Interpol Cebu (±${Math.round(
            pos.coords.accuracy
          )}m)`
        );
      },
      () => {
        setGpsLoading(false);
        setGpsStatusMsg('GPS permission denied or indoors — Demo Telemetry active.');
      },
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 15000 }
    );
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="shift-clock-modal-title"
      className="nix-detail-dialog"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="w-full max-h-[90dvh] rounded-[2rem] bg-plum/95 border border-purple-400/35 shadow-[0_24px_80px_rgba(0,0,0,0.9),0_0_40px_rgba(168,85,247,0.28)] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="shrink-0 px-5 pt-5 pb-3.5 border-b border-purple-500/20 flex items-start justify-between gap-3">
          <div>
            <span className="text-[10px] uppercase tracking-[0.22em] font-extrabold text-purple-300/80 block">
              Geofenced Shift Attendance
            </span>
            <h2
              id="shift-clock-modal-title"
              className="font-display font-extrabold text-lg text-white leading-tight mt-0.5"
            >
              {record.name}
            </h2>
            <p className="text-[11px] text-purple-300/75 mt-0.5">
              {INTERPOL_CEBU_COORDS.label}
            </p>
          </div>

          <button
            type="button"
            aria-label="Close Shift Attendance modal"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-white/5 hover:bg-white/10 border border-purple-500/20 flex items-center justify-center text-purple-200"
          >
            <svg
              className="w-4 h-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto thin-scroll p-5 space-y-3.5">
          {/* Current Status Banner */}
          <div
            className={`rounded-2xl p-3.5 border flex items-center justify-between gap-3 ${
              record.clockedIn
                ? 'bg-emerald-950/50 border-emerald-400/45'
                : eligibility.canClockIn
                  ? 'bg-purple-950/55 border-purple-400/40'
                  : 'bg-rose-950/50 border-rose-400/45'
            }`}
          >
            <div>
              <span className="text-[10px] uppercase tracking-wider font-bold text-purple-200/75 block">
                Current Status
              </span>
              <p className="font-display font-extrabold text-base text-white mt-0.5">
                {record.clockedIn
                  ? 'Clocked In'
                  : eligibility.canClockIn
                    ? 'Ready to Clock In'
                    : 'Clock-In Blocked'}
              </p>
              <p className="text-[11px] text-purple-200/80 tabular-nums mt-0.5">
                {record.clockedIn
                  ? `Since ${formatClockTime(record.clockedInAt)} • Duration ${formatClockDuration(
                      record.clockedInAt,
                      nowMs
                    )}`
                  : record.clockedOutAt
                    ? `Last clocked out ${formatClockTime(record.clockedOutAt)}`
                    : 'Not yet clocked in for tonight'}
              </p>
            </div>

            <span
              className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-extrabold border ${
                record.clockedIn
                  ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                  : eligibility.canClockIn
                    ? 'bg-cyan-500/20 border-cyan-400/45 text-cyan-200'
                    : 'bg-rose-500/20 border-rose-400/50 text-rose-200'
              }`}
            >
              {record.clockedIn
                ? 'ON DUTY'
                : eligibility.canClockIn
                  ? 'VERIFIED'
                  : 'BLOCKED'}
            </span>
          </div>

          {/* Factor 1: Scheduled Shift Window */}
          <div className="rounded-2xl bg-midnight/85 border border-purple-500/20 p-3.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] uppercase tracking-wider font-bold text-purple-300/75">
                1. Scheduled Shift Window
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold border ${
                  record.ownerShiftOverride
                    ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                    : record.inSchedule
                      ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                      : 'bg-rose-500/20 border-rose-400/45 text-rose-200'
                }`}
              >
                {record.ownerShiftOverride
                  ? 'Owner Override Approved'
                  : record.inSchedule
                    ? 'Active Shift'
                    : record.scheduleNote}
              </span>
            </div>
            <p className="font-display font-bold text-sm text-white tabular-nums">
              {record.shiftWindow}
            </p>
          </div>

          {/* Factor 2: Live GPS Geofence Radius Check */}
          <div className="rounded-2xl bg-midnight/85 border border-purple-500/20 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] uppercase tracking-wider font-bold text-purple-300/75">
                2. GPS Geofence (75m Perimeter)
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold border tabular-nums ${
                  eligibility.withinGeofence
                    ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                    : 'bg-rose-500/20 border-rose-400/45 text-rose-200'
                }`}
              >
                {eligibility.withinGeofence
                  ? `Within 75m Club Perimeter`
                  : `Outside Club Perimeter • ${eligibility.distanceLabel} away`}
              </span>
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-purple-100">{record.locationLabel}</span>
              <span className="font-mono text-[10px] text-purple-300/70 uppercase">
                {record.gpsSource === 'live' ? 'Live GPS' : 'Demo GPS'}
              </span>
            </div>

            {/* Visual Perimeter Proximity Bar */}
            <div className="w-full h-1.5 rounded-full bg-plum overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  eligibility.withinGeofence
                    ? 'bg-gradient-to-r from-emerald-400 to-teal-300'
                    : 'bg-gradient-to-r from-rose-500 to-red-400'
                }`}
                style={{
                  width: eligibility.withinGeofence
                    ? `${Math.max(15, 100 - Math.round((record.distanceMeters / 75) * 80))}%`
                    : '100%',
                }}
              />
            </div>
          </div>

          {/* Two-Factor Rejection Pills when Blocked */}
          {!eligibility.canClockIn && !record.clockedIn && (
            <div
              role="alert"
              className="rounded-2xl bg-rose-950/45 border border-rose-400/40 p-3.5 space-y-2"
            >
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-rose-200">
                Two-Factor Clock-In Rejection
              </p>
              <div className="flex flex-wrap gap-1.5">
                {eligibility.geofenceRejection && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-500/25 border border-rose-400/55 text-[10px] font-extrabold text-rose-100">
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                    {eligibility.geofenceRejection}
                  </span>
                )}
                {eligibility.scheduleRejection && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/50 text-[10px] font-extrabold text-amber-100">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                    {eligibility.scheduleRejection}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-rose-200/80 leading-relaxed">
                Off-premise and unscheduled clock-ins are blocked automatically. Ask the GM / Owner
                to approve a shift override in the <strong>Owner</strong> tab.
              </p>
            </div>
          )}

          {/* Primary Clock In / Clock Out CTA */}
          <div className="pt-1 space-y-2">
            {record.clockedIn ? (
              <button
                type="button"
                onClick={() => onClockOut(record.id)}
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-110 active:scale-[0.99] text-midnight font-display font-extrabold text-sm tracking-wide shadow-lg shadow-amber-500/25 transition-all"
              >
                Clock Out • End Active Shift
              </button>
            ) : eligibility.canClockIn ? (
              <button
                type="button"
                onClick={() => onClockIn(record.id)}
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:brightness-110 active:scale-[0.99] text-midnight font-display font-extrabold text-sm tracking-wide shadow-lg shadow-emerald-500/25 transition-all"
              >
                {record.ownerShiftOverride
                  ? 'Clock In (Owner Override Authorized)'
                  : 'Clock In • Verify GPS & Unlock POS'}
              </button>
            ) : (
              <div className="space-y-1.5">
                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  className="w-full py-3.5 rounded-2xl bg-rose-950/70 border border-rose-500/40 text-rose-200/70 font-display font-extrabold text-sm tracking-wide cursor-not-allowed"
                >
                  Clock In Blocked
                </button>
                <button
                  type="button"
                  onClick={() => onRecordBlockedAttempt(record.id)}
                  className="w-full py-2 rounded-xl bg-white/5 hover:bg-rose-500/15 border border-rose-400/30 text-[11px] font-bold text-rose-200 transition-colors"
                >
                  Attempt Clock-In (Logs Alert to Owner Roster)
                </button>
              </div>
            )}
          </div>

          {/* Subtle Pitch Demo Telemetry & Live GPS Controls */}
          <div className="rounded-2xl bg-midnight/65 border border-purple-500/15 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] uppercase tracking-wider font-bold text-purple-300/65">
                Pitch Demo &amp; GPS Controls
              </span>
              {record.gpsSource === 'live' && (
                <button
                  type="button"
                  onClick={() => {
                    onResetDemoGps(record.id);
                    setGpsStatusMsg('Reverted to Interpol Cebu Demo Telemetry.');
                  }}
                  className="text-[10px] font-bold text-purple-300 underline hover:text-white"
                >
                  Use Demo GPS
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onToggleDemoLocation(record.id)}
                className="px-2.5 py-2 rounded-xl bg-plum hover:bg-velvet border border-purple-500/25 text-[10px] font-bold text-purple-100 transition-colors"
              >
                {eligibility.withinGeofence
                  ? 'Simulate Off-Site (3.4 km)'
                  : 'Simulate On-Site (18m)'}
              </button>

              <button
                type="button"
                disabled={gpsLoading}
                onClick={handleCheckRealGps}
                className="px-2.5 py-2 rounded-xl bg-plum hover:bg-velvet disabled:opacity-50 border border-purple-500/25 text-[10px] font-bold text-cyan-200 transition-colors"
              >
                {gpsLoading ? 'Locating GPS...' : 'Test Real Device GPS'}
              </button>
            </div>

            {gpsStatusMsg && (
              <p className="text-[10px] text-purple-200/75 text-center">{gpsStatusMsg}</p>
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
}
