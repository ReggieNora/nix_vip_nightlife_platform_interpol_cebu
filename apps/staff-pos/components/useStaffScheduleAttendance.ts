'use client';

import { useCallback, useEffect, useState } from 'react';
import { createNixSupabaseClient } from '@nix/database';

export type AttendanceStatus = 'scheduled' | 'on_time' | 'late' | 'absent';

export interface StaffScheduleShift {
  id: string;
  venue_id: string;
  staff_id: string;
  staff_name: string;
  shift_date: string;
  call_time: string;
  end_time: string;
  assigned_zone?: string | null;
  status: AttendanceStatus;
  eta_minutes: number | null;
  reason: string | null;
  excused?: boolean;
  updated_by?: string | null;
}

export interface StaffAttendanceBalance {
  venue_id: string;
  staff_id: string;
  staff_name: string;
  sick_days_used: number;
  sick_days_limit: number;
  absences_count: number;
  late_count: number;
}

const DEMO_DEFAULT_STAFF = [
  { id: 'marco', name: 'Marco', zone: "Owner's / VVIP 1" },
  { id: 'elena', name: 'Elena', zone: 'VIP 1–3' },
  { id: 'ken', name: 'Ken', zone: 'VIP 4–5' },
  { id: 'bea', name: 'Bea', zone: 'VIP Floating' },
];

function getTodayManilaIso(): string {
  try {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function getNextDates(count: number): string[] {
  const base = new Date();
  const out: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const d = new Date(base.getTime() + i * 86400000);
    out.push(d.toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }));
  }
  return out;
}

function buildSeedSchedules(venueId: string): StaffScheduleShift[] {
  const dates = getNextDates(3);
  const rows: StaffScheduleShift[] = [];
  for (const s of DEMO_DEFAULT_STAFF) {
    dates.forEach((dt, idx) => {
      rows.push({
        id: `seed-${venueId}-${s.id}-${dt}`,
        venue_id: venueId,
        staff_id: s.id,
        staff_name: s.name,
        shift_date: dt,
        call_time: '9:30 PM',
        end_time: '4:00 AM',
        assigned_zone: s.zone,
        status: idx === 0 ? 'on_time' : 'scheduled',
        eta_minutes: null,
        reason: null,
        excused: false,
        updated_by: 'system',
      });
    });
  }
  return rows;
}

function buildSeedBalances(venueId: string): Record<string, StaffAttendanceBalance> {
  const map: Record<string, StaffAttendanceBalance> = {};
  for (const s of DEMO_DEFAULT_STAFF) {
    map[s.id] = {
      venue_id: venueId,
      staff_id: s.id,
      staff_name: s.name,
      sick_days_used: 0,
      sick_days_limit: 5,
      absences_count: 0,
      late_count: 0,
    };
  }
  return map;
}

export function useStaffScheduleAttendance({
  venueId,
  isDemoVenue,
}: {
  venueId: string;
  isDemoVenue: boolean;
}) {
  const scheduleStorageKey = `nix_staff_schedules_v1:${venueId}`;
  const balanceStorageKey = `nix_staff_balances_v1:${venueId}`;

  const [schedules, setSchedules] = useState<StaffScheduleShift[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(scheduleStorageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as StaffScheduleShift[];
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      } catch {
        // Ignore
      }
    }
    return isDemoVenue ? buildSeedSchedules(venueId) : [];
  });

  const [balances, setBalances] = useState<Record<string, StaffAttendanceBalance>>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(balanceStorageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as Record<string, StaffAttendanceBalance>;
          if (parsed && typeof parsed === 'object') return parsed;
        }
      } catch {
        // Ignore
      }
    }
    return isDemoVenue ? buildSeedBalances(venueId) : {};
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(scheduleStorageKey, JSON.stringify(schedules));
    } catch {
      // Ignore
    }
  }, [schedules, scheduleStorageKey]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(balanceStorageKey, JSON.stringify(balances));
    } catch {
      // Ignore
    }
  }, [balances, balanceStorageKey]);

  const fetchFromSupabase = useCallback(async () => {
    const supabase = createNixSupabaseClient();
    if (!supabase || !venueId) return;

    try {
      const { data: shiftRows, error: shiftErr } = await supabase
        .from('staff_shifts')
        .select(
          'id, venue_id, staff_id, staff_name, shift_date, call_time, end_time, assigned_zone, status, eta_minutes, reason, excused, updated_by'
        )
        .eq('venue_id', venueId)
        .not('shift_date', 'is', null)
        .order('shift_date', { ascending: true });

      if (!shiftErr && Array.isArray(shiftRows) && shiftRows.length > 0) {
        setSchedules(
          shiftRows.map((r) => ({
            id: String(r.id),
            venue_id: String(r.venue_id),
            staff_id: String(r.staff_id || r.staff_name || '').toLowerCase(),
            staff_name: String(r.staff_name || ''),
            shift_date: String(r.shift_date),
            call_time: String(r.call_time || '9:30 PM'),
            end_time: String(r.end_time || '4:00 AM'),
            assigned_zone: r.assigned_zone ? String(r.assigned_zone) : null,
            status: (r.status as AttendanceStatus) || 'scheduled',
            eta_minutes: typeof r.eta_minutes === 'number' ? r.eta_minutes : null,
            reason: r.reason ? String(r.reason) : null,
            excused: Boolean(r.excused),
            updated_by: r.updated_by ? String(r.updated_by) : null,
          }))
        );
      }
    } catch {
      // Table/columns may not be migrated yet; keep local cache
    }

    try {
      const { data: balRows, error: balErr } = await supabase
        .from('staff_attendance_balances')
        .select(
          'venue_id, staff_id, staff_name, sick_days_used, sick_days_limit, absences_count, late_count'
        )
        .eq('venue_id', venueId);

      if (!balErr && Array.isArray(balRows) && balRows.length > 0) {
        const next: Record<string, StaffAttendanceBalance> = {};
        for (const r of balRows) {
          const sid = String(r.staff_id || '').toLowerCase();
          if (!sid) continue;
          next[sid] = {
            venue_id: String(r.venue_id),
            staff_id: sid,
            staff_name: String(r.staff_name || sid),
            sick_days_used: Number(r.sick_days_used || 0),
            sick_days_limit: Number(r.sick_days_limit || 5),
            absences_count: Number(r.absences_count || 0),
            late_count: Number(r.late_count || 0),
          };
        }
        setBalances((prev) => ({ ...prev, ...next }));
      }
    } catch {
      // Ignore if table not migrated yet
    }
  }, [venueId]);

  useEffect(() => {
    void fetchFromSupabase();
    const supabase = createNixSupabaseClient();
    if (!supabase || !venueId) return;

    const channel = supabase
      .channel(`staff-attendance-${venueId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'staff_shifts', filter: `venue_id=eq.${venueId}` },
        () => {
          void fetchFromSupabase();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'staff_attendance_balances',
          filter: `venue_id=eq.${venueId}`,
        },
        () => {
          void fetchFromSupabase();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [fetchFromSupabase, venueId]);

  const updatePreShiftStatus = useCallback(
    async (params: {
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
    }) => {
      const today = params.shiftDate || getTodayManilaIso();
      const sid = params.staffId.trim().toLowerCase();
      const existing = schedules.find(
        (s) => s.staff_id.toLowerCase() === sid && s.shift_date === today
      );
      const nextShift: StaffScheduleShift = {
        id: existing?.id || `local-${venueId}-${sid}-${today}`,
        venue_id: venueId,
        staff_id: sid,
        staff_name: params.staffName,
        shift_date: today,
        call_time: params.callTime || existing?.call_time || '9:30 PM',
        end_time: params.endTime || existing?.end_time || '4:00 AM',
        assigned_zone:
          params.assignedZone !== undefined ? params.assignedZone : (existing?.assigned_zone ?? null),
        status: params.status,
        eta_minutes: params.status === 'late' ? (params.etaMinutes ?? 15) : null,
        reason: params.status === 'absent' ? (params.reason ?? 'Sick') : (params.reason ?? null),
        excused: params.excused ?? existing?.excused ?? false,
        updated_by: params.updatedBy,
      };

      setSchedules((prev) => {
        const filtered = prev.filter(
          (s) => !(s.staff_id.toLowerCase() === sid && s.shift_date === today)
        );
        return [...filtered, nextShift].sort((a, b) => a.shift_date.localeCompare(b.shift_date));
      });

      const supabase = createNixSupabaseClient();
      if (!supabase || !venueId) return;
      try {
        if (existing && !existing.id.startsWith('seed-') && !existing.id.startsWith('local-')) {
          await supabase
            .from('staff_shifts')
            .update({
              status: nextShift.status,
              eta_minutes: nextShift.eta_minutes,
              reason: nextShift.reason,
              excused: nextShift.excused,
              call_time: nextShift.call_time,
              end_time: nextShift.end_time,
              assigned_zone: nextShift.assigned_zone,
              updated_by: nextShift.updated_by,
            })
            .eq('id', existing.id);
        } else {
          await supabase.from('staff_shifts').insert({
            venue_id: venueId,
            event_night_slug: today,
            staff_id: sid,
            staff_name: params.staffName,
            role: 'server',
            shift_date: today,
            call_time: nextShift.call_time,
            end_time: nextShift.end_time,
            assigned_zone: nextShift.assigned_zone,
            status: nextShift.status,
            eta_minutes: nextShift.eta_minutes,
            reason: nextShift.reason,
            excused: nextShift.excused,
            updated_by: nextShift.updated_by,
          });
        }
      } catch {
        // Local state already updated cleanly
      }
    },
    [schedules, venueId]
  );

  const updateAttendanceBalance = useCallback(
    async (balance: StaffAttendanceBalance) => {
      const sid = balance.staff_id.trim().toLowerCase();
      const next = { ...balance, staff_id: sid, venue_id: venueId };
      setBalances((prev) => ({ ...prev, [sid]: next }));

      const supabase = createNixSupabaseClient();
      if (!supabase || !venueId) return;
      try {
        await supabase.from('staff_attendance_balances').upsert(
          {
            venue_id: venueId,
            staff_id: sid,
            staff_name: next.staff_name,
            sick_days_used: next.sick_days_used,
            sick_days_limit: next.sick_days_limit,
            absences_count: next.absences_count,
            late_count: next.late_count,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'venue_id,staff_id' }
        );
      } catch {
        // Ignore if table not migrated yet
      }
    },
    [venueId]
  );

  const getTodayShiftForStaff = useCallback(
    (staffKeyOrName: string): StaffScheduleShift | null => {
      const today = getTodayManilaIso();
      const norm = staffKeyOrName.trim().toLowerCase();
      return (
        schedules.find(
          (s) =>
            s.shift_date === today &&
            (s.staff_id.toLowerCase() === norm || s.staff_name.trim().toLowerCase() === norm)
        ) ??
        schedules.find(
          (s) => s.staff_id.toLowerCase() === norm || s.staff_name.trim().toLowerCase() === norm
        ) ??
        null
      );
    },
    [schedules]
  );

  return {
    schedules,
    balances,
    updatePreShiftStatus,
    updateAttendanceBalance,
    getTodayShiftForStaff,
  };
}
