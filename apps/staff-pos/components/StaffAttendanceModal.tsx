'use client';

import { useState } from 'react';
import type {
  AttendanceStatus,
  StaffAttendanceBalance,
  StaffScheduleShift,
} from './useStaffScheduleAttendance';

interface StaffAttendanceModalProps {
  open: boolean;
  onClose: () => void;
  isOwnerOrGm: boolean;
  currentStaffId: string;
  currentStaffName: string;
  schedules: StaffScheduleShift[];
  balances: Record<string, StaffAttendanceBalance>;
  onUpdatePreShiftStatus: (params: {
    staffId: string;
    staffName: string;
    status: AttendanceStatus;
    etaMinutes?: number | null;
    reason?: string | null;
    excused?: boolean;
    updatedBy: string;
    shiftDate?: string;
    callTime?: string;
    endTime?: string;
    assignedZone?: string | null;
  }) => Promise<void>;
  onUpdateBalance: (balance: StaffAttendanceBalance) => Promise<void>;
  venueId: string;
}

export function StaffAttendanceModal({
  open,
  onClose,
  isOwnerOrGm,
  currentStaffId,
  currentStaffName,
  schedules,
  balances,
  onUpdatePreShiftStatus,
  onUpdateBalance,
  venueId,
}: StaffAttendanceModalProps) {
  const [selectedEta, setSelectedEta] = useState<number>(15);
  const [selectedReason, setSelectedReason] = useState<string>('Sick');
  const [editingShiftId, setEditingShiftId] = useState<string | null>(null);
  const [editCallTime, setEditCallTime] = useState<string>('9:30 PM');

  if (!open) return null;

  const sid = currentStaffId.trim().toLowerCase();
  const mySchedules = schedules.filter(
    (s) => s.staff_id.toLowerCase() === sid || s.staff_name.trim().toLowerCase() === sid
  );
  const todayShift = mySchedules[0] ?? null;
  const myBalance: StaffAttendanceBalance = balances[sid] ?? {
    venue_id: venueId,
    staff_id: sid,
    staff_name: currentStaffName,
    sick_days_used: 0,
    sick_days_limit: 5,
    absences_count: 0,
    late_count: 0,
  };

  const uniqueStaffIds = Array.from(
    new Set([...schedules.map((s) => s.staff_id.toLowerCase()), ...Object.keys(balances)])
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Attendance and Schedules"
      onClick={onClose}
      className="fixed inset-0 z-[75] flex items-center justify-center p-4 pt-[max(env(safe-area-inset-top),14px)] pb-[max(env(safe-area-inset-bottom),14px)] bg-black/75 backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-[400px] max-h-[84dvh] flex flex-col rounded-3xl liquid-glass overflow-hidden text-white"
      >
        <div className="shrink-0 px-4 pt-3.5 pb-3 border-b border-white/10 flex items-center justify-between gap-2">
          <div>
            <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-amber-300 block">
              {isOwnerOrGm ? 'Staff Attendance & Schedules' : 'My Shift & Attendance'}
            </span>
            <h3 className="font-display font-extrabold text-base text-white">
              {isOwnerOrGm ? 'Team Attendance Control' : currentStaffName}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-[11px] font-bold text-white"
          >
            Close
          </button>
        </div>

        <div
          style={{ WebkitOverflowScrolling: 'touch' }}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y thin-scroll p-4 space-y-4"
        >
          {/* STAFF SELF-SERVICE VIEW */}
          {!isOwnerOrGm && (
            <>
              <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 space-y-3">
                <span className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-white/75 block">
                  Pre-Shift Status
                </span>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void onUpdatePreShiftStatus({
                        staffId: sid,
                        staffName: currentStaffName,
                        status: 'on_time',
                        updatedBy: currentStaffName,
                      })
                    }
                    className={`py-2.5 px-2 rounded-xl border text-xs font-extrabold transition-all ${
                      todayShift?.status === 'on_time'
                        ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200 shadow-[0_0_16px_rgba(16,185,129,0.25)]'
                        : 'bg-white/5 border-white/10 text-white/80'
                    }`}
                  >
                    ● On Time
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void onUpdatePreShiftStatus({
                        staffId: sid,
                        staffName: currentStaffName,
                        status: 'late',
                        etaMinutes: selectedEta,
                        updatedBy: currentStaffName,
                      })
                    }
                    className={`py-2.5 px-2 rounded-xl border text-xs font-extrabold transition-all ${
                      todayShift?.status === 'late'
                        ? 'bg-amber-500/25 border-amber-400 text-amber-200 shadow-[0_0_16px_rgba(245,158,11,0.25)]'
                        : 'bg-white/5 border-white/10 text-white/80'
                    }`}
                  >
                    ● Late
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void onUpdatePreShiftStatus({
                        staffId: sid,
                        staffName: currentStaffName,
                        status: 'absent',
                        reason: selectedReason,
                        updatedBy: currentStaffName,
                      })
                    }
                    className={`py-2.5 px-2 rounded-xl border text-xs font-extrabold transition-all ${
                      todayShift?.status === 'absent'
                        ? 'bg-rose-500/25 border-rose-400 text-rose-200 shadow-[0_0_16px_rgba(244,63,94,0.25)]'
                        : 'bg-white/5 border-white/10 text-white/80'
                    }`}
                  >
                    ● Absent
                  </button>
                </div>

                {/* Optional ETA / Reason quick chips */}
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[10px] text-white/65">ETA (if late):</span>
                  <div className="flex gap-1.5">
                    {[15, 30, 45].map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => {
                          setSelectedEta(mins);
                          if (todayShift?.status === 'late') {
                            void onUpdatePreShiftStatus({
                              staffId: sid,
                              staffName: currentStaffName,
                              status: 'late',
                              etaMinutes: mins,
                              updatedBy: currentStaffName,
                            });
                          }
                        }}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold border ${
                          selectedEta === mins
                            ? 'bg-amber-400/25 border-amber-300 text-amber-100'
                            : 'bg-white/5 border-white/10 text-white/70'
                        }`}
                      >
                        +{mins}m
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] text-white/65">Reason (if out):</span>
                  <div className="flex gap-1.5">
                    {['Sick', 'Emergency', 'Personal'].map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => {
                          setSelectedReason(r);
                          if (todayShift?.status === 'absent') {
                            void onUpdatePreShiftStatus({
                              staffId: sid,
                              staffName: currentStaffName,
                              status: 'absent',
                              reason: r,
                              updatedBy: currentStaffName,
                            });
                          }
                        }}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold border ${
                          selectedReason === r
                            ? 'bg-rose-400/25 border-rose-300 text-rose-100'
                            : 'bg-white/5 border-white/10 text-white/70'
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Attendance Balances */}
              <div className="grid grid-cols-3 gap-2 tabular-nums">
                <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-2.5">
                  <span className="block text-[9px] uppercase text-white/60">Absences</span>
                  <span className="block font-display font-extrabold text-sm text-white mt-0.5">
                    {myBalance.absences_count}
                  </span>
                </div>
                <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-2.5">
                  <span className="block text-[9px] uppercase text-white/60">Late</span>
                  <span className="block font-display font-extrabold text-sm text-amber-300 mt-0.5">
                    {myBalance.late_count}
                  </span>
                </div>
                <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-2.5">
                  <span className="block text-[9px] uppercase text-white/60">Sick Days</span>
                  <span className="block font-display font-extrabold text-sm text-emerald-300 mt-0.5">
                    {myBalance.sick_days_used} / {myBalance.sick_days_limit}
                  </span>
                </div>
              </div>

              {/* Upcoming Schedule */}
              <div className="space-y-2">
                <span className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-white/75 block">
                  Upcoming Schedule
                </span>
                {mySchedules.length === 0 ? (
                  <p className="text-xs text-white/60">No shifts scheduled yet.</p>
                ) : (
                  mySchedules.map((shift) => (
                    <div
                      key={shift.id}
                      className="rounded-2xl bg-white/[0.04] border border-white/10 p-3 flex items-center justify-between text-xs"
                    >
                      <div>
                        <span className="font-bold text-white block">{shift.shift_date}</span>
                        <span className="text-[11px] text-white/70">
                          {shift.call_time} – {shift.end_time}
                          {shift.assigned_zone ? ` • ${shift.assigned_zone}` : ''}
                        </span>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-bold uppercase text-white">
                        {shift.status.replace('_', ' ')}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </>
          )}

          {/* OWNER / GM MANAGEMENT VIEW */}
          {isOwnerOrGm && (
            <div className="space-y-3">
              {uniqueStaffIds.length === 0 ? (
                <p className="text-xs text-white/65 text-center py-6">
                  No staff schedules recorded for this venue yet.
                </p>
              ) : (
                uniqueStaffIds.map((staffKey) => {
                  const staffSchedules = schedules.filter(
                    (s) => s.staff_id.toLowerCase() === staffKey
                  );
                  const latest = staffSchedules[0];
                  const bal: StaffAttendanceBalance = balances[staffKey] ?? {
                    venue_id: venueId,
                    staff_id: staffKey,
                    staff_name: latest?.staff_name || staffKey,
                    sick_days_used: 0,
                    sick_days_limit: 5,
                    absences_count: 0,
                    late_count: 0,
                  };
                  const dotClass =
                    latest?.status === 'absent'
                      ? 'bg-rose-400'
                      : latest?.status === 'late'
                        ? 'bg-amber-400'
                        : 'bg-emerald-400';

                  return (
                    <div
                      key={staffKey}
                      className="rounded-2xl bg-white/[0.04] border border-white/10 p-3 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${dotClass}`} />
                          <div className="min-w-0">
                            <span className="font-display font-extrabold text-sm text-white block truncate">
                              {bal.staff_name}
                            </span>
                            <span className="text-[10.5px] text-white/70 block">
                              {latest ? `${latest.shift_date} • ${latest.call_time}` : 'Unscheduled'}
                              {latest?.status === 'late' && latest.eta_minutes
                                ? ` • +${latest.eta_minutes}m ETA`
                                : ''}
                              {latest?.status === 'absent' && latest.reason
                                ? ` • ${latest.reason}`
                                : ''}
                              {latest?.excused ? ' • Excused' : ''}
                            </span>
                          </div>
                        </div>
                        {latest && (
                          <button
                            type="button"
                            onClick={() =>
                              void onUpdatePreShiftStatus({
                                staffId: staffKey,
                                staffName: bal.staff_name,
                                status: latest.status,
                                excused: !latest.excused,
                                updatedBy: currentStaffName,
                                shiftDate: latest.shift_date,
                              })
                            }
                            className={`px-2 py-1 rounded-lg border text-[10px] font-bold ${
                              latest.excused
                                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                                : 'bg-white/5 border-white/15 text-white/80'
                            }`}
                          >
                            {latest.excused ? 'Excused ✓' : 'Mark Excused'}
                          </button>
                        )}
                      </div>

                      {/* Edit Call Time */}
                      {latest && editingShiftId === latest.id ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={editCallTime}
                            onChange={(e) => setEditCallTime(e.target.value)}
                            className="flex-1 rounded-lg bg-black/40 border border-white/20 px-2.5 py-1 text-xs text-white"
                            placeholder="9:30 PM"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              void onUpdatePreShiftStatus({
                                staffId: staffKey,
                                staffName: bal.staff_name,
                                status: latest.status,
                                callTime: editCallTime,
                                updatedBy: currentStaffName,
                                shiftDate: latest.shift_date,
                              });
                              setEditingShiftId(null);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-amber-400 text-midnight text-[10px] font-extrabold"
                          >
                            Save
                          </button>
                        </div>
                      ) : (
                        latest && (
                          <div className="flex items-center justify-between text-[10.5px]">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingShiftId(latest.id);
                                setEditCallTime(latest.call_time);
                              }}
                              className="text-amber-300 font-bold hover:underline"
                            >
                              Edit Call Time ({latest.call_time})
                            </button>
                            <div className="flex items-center gap-1.5">
                              {(['on_time', 'late', 'absent'] as AttendanceStatus[]).map((st) => (
                                <button
                                  key={st}
                                  type="button"
                                  onClick={() =>
                                    void onUpdatePreShiftStatus({
                                      staffId: staffKey,
                                      staffName: bal.staff_name,
                                      status: st,
                                      updatedBy: currentStaffName,
                                      shiftDate: latest.shift_date,
                                    })
                                  }
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border ${
                                    latest.status === st
                                      ? 'bg-white/20 border-white/40 text-white'
                                      : 'bg-white/5 border-white/10 text-white/60'
                                  }`}
                                >
                                  {st === 'on_time' ? 'On' : st}
                                </button>
                              ))}
                            </div>
                          </div>
                        )
                      )}

                      {/* Adjust Leave / Balances */}
                      <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-white/10 text-[10px] tabular-nums">
                        <div className="flex items-center justify-between bg-black/30 rounded-lg px-2 py-1">
                          <span className="text-white/60">Sick</span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                void onUpdateBalance({
                                  ...bal,
                                  sick_days_used: Math.max(0, bal.sick_days_used - 1),
                                })
                              }
                              className="px-1 text-white/70 hover:text-white"
                            >
                              -
                            </button>
                            <span className="font-bold text-white">
                              {bal.sick_days_used}/{bal.sick_days_limit}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                void onUpdateBalance({
                                  ...bal,
                                  sick_days_used: bal.sick_days_used + 1,
                                })
                              }
                              className="px-1 text-white/70 hover:text-white"
                            >
                              +
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center justify-between bg-black/30 rounded-lg px-2 py-1">
                          <span className="text-white/60">Late</span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                void onUpdateBalance({
                                  ...bal,
                                  late_count: Math.max(0, bal.late_count - 1),
                                })
                              }
                              className="px-1 text-white/70 hover:text-white"
                            >
                              -
                            </button>
                            <span className="font-bold text-amber-300">{bal.late_count}</span>
                            <button
                              type="button"
                              onClick={() =>
                                void onUpdateBalance({
                                  ...bal,
                                  late_count: bal.late_count + 1,
                                })
                              }
                              className="px-1 text-white/70 hover:text-white"
                            >
                              +
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center justify-between bg-black/30 rounded-lg px-2 py-1">
                          <span className="text-white/60">Abs</span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                void onUpdateBalance({
                                  ...bal,
                                  absences_count: Math.max(0, bal.absences_count - 1),
                                })
                              }
                              className="px-1 text-white/70 hover:text-white"
                            >
                              -
                            </button>
                            <span className="font-bold text-rose-300">{bal.absences_count}</span>
                            <button
                              type="button"
                              onClick={() =>
                                void onUpdateBalance({
                                  ...bal,
                                  absences_count: bal.absences_count + 1,
                                })
                              }
                              className="px-1 text-white/70 hover:text-white"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
