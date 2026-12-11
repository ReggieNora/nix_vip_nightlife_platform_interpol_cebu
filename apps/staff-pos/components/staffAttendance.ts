export type StaffProfileId = 'marco' | 'ken' | 'elena' | 'bea';

export const INTERPOL_CEBU_COORDS = {
  lat: 10.3324,
  lng: 123.9114,
  radiusMeters: 75,
  label: 'Interpol Cebu (88th Ave, Banilad)',
} as const;

export const ATTENDANCE_STORAGE_KEY = 'nix_interpol_staff_attendance_v1';

export interface StaffAttendanceRecord {
  id: StaffProfileId;
  name: string;
  shortName: string;
  roleLabel: string;
  shiftWindow: string;
  inSchedule: boolean;
  scheduleNote: string;
  distanceMeters: number;
  locationLabel: string;
  clockedIn: boolean;
  clockedInAt: string | null;
  clockedOutAt: string | null;
  gpsVerified: boolean;
  gpsSource: 'demo' | 'live';
  ownerShiftOverride: boolean;
  blockedAttemptCount: number;
  lastBlockedAttemptAt: string | null;
  lastBlockedReason: string | null;
}

export interface ClockInEligibility {
  withinGeofence: boolean;
  scheduleAllowed: boolean;
  canClockIn: boolean;
  distanceLabel: string;
  geofenceRejection: string | null;
  scheduleRejection: string | null;
}

export function formatDistanceLabel(meters: number): string {
  if (meters < 1000) {
    return `${Math.max(1, Math.round(meters))}m`;
  }
  return `${(meters / 1000).toFixed(1)} km`;
}

export function calculateDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function evaluateClockInEligibility(
  record: StaffAttendanceRecord
): ClockInEligibility {
  const withinGeofence = record.distanceMeters <= INTERPOL_CEBU_COORDS.radiusMeters;
  const scheduleAllowed = record.inSchedule || record.ownerShiftOverride;
  const distanceLabel = formatDistanceLabel(record.distanceMeters);

  const geofenceRejection = withinGeofence
    ? null
    : `Outside Geofence (${distanceLabel} away)`;
  const scheduleRejection = scheduleAllowed
    ? null
    : `Off-Schedule (${record.scheduleNote})`;

  // Owner shift override authorizes the employee even if early/unscheduled during live ops
  const canClockIn = (withinGeofence && scheduleAllowed) || record.ownerShiftOverride;

  return {
    withinGeofence,
    scheduleAllowed,
    canClockIn,
    distanceLabel,
    geofenceRejection,
    scheduleRejection,
  };
}

export function formatClockDuration(startIso: string | null, nowMs: number): string {
  if (!startIso) return '0m';
  const sec = Math.max(0, Math.floor((nowMs - new Date(startIso).getTime()) / 1000));
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const remSec = sec % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  }
  if (mins > 0) {
    return `${mins}m ${String(remSec).padStart(2, '0')}s`;
  }
  return `${remSec}s`;
}

export function formatShiftHHMM(startIso: string | null, nowMs: number): string {
  if (!startIso) return '00:00';
  const totalSec = Math.max(0, Math.floor((nowMs - new Date(startIso).getTime()) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export async function syncStaffShiftSafely(payload: {
  staffId: StaffProfileId;
  staffName: string;
  event: 'clock_in' | 'clock_out';
  timestampIso: string;
}): Promise<void> {
  if (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
    try {
      const channel = new BroadcastChannel('nix_interpol_staff_shifts_sync_v1');
      channel.postMessage({ type: 'shift_event', ...payload });
      channel.close();
    } catch {
      // Ignore BroadcastChannel errors
    }
  }
  // Optional remote Postgres sync only when explicitly provisioned via env flag (prevents console 404s)
  if (process.env.NEXT_PUBLIC_ENABLE_SHIFT_SUPABASE_SYNC !== 'true') {
    return;
  }
}

export function formatClockTime(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleTimeString('en-PH', {
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

export function findAttendanceByStaffName(
  records: Record<StaffProfileId, StaffAttendanceRecord>,
  staffName: string | null
): StaffAttendanceRecord | null {
  if (!staffName) return null;
  const lower = staffName.trim().toLowerCase();
  for (const record of Object.values(records)) {
    if (
      record.name.toLowerCase() === lower ||
      lower.startsWith(record.shortName.toLowerCase())
    ) {
      return record;
    }
  }
  return null;
}

export function createDefaultAttendanceRecords(
  nowMs: number = Date.now()
): Record<StaffProfileId, StaffAttendanceRecord> {
  return {
    marco: {
      id: 'marco',
      name: 'Marco (VIP Lead)',
      shortName: 'Marco',
      roleLabel: 'VIP Lead',
      shiftWindow: '9:00 PM – 4:00 AM',
      inSchedule: true,
      scheduleNote: 'Active Shift',
      distanceMeters: 12,
      locationLabel: 'On-Site • 12m from Interpol Cebu',
      clockedIn: true,
      clockedInAt: new Date(nowMs - 72 * 60 * 1000).toISOString(),
      clockedOutAt: null,
      gpsVerified: true,
      gpsSource: 'demo',
      ownerShiftOverride: false,
      blockedAttemptCount: 0,
      lastBlockedAttemptAt: null,
      lastBlockedReason: null,
    },
    ken: {
      id: 'ken',
      name: 'Ken (Floor)',
      shortName: 'Ken',
      roleLabel: 'Floor',
      shiftWindow: '9:00 PM – 4:00 AM',
      inSchedule: true,
      scheduleNote: 'Active Shift',
      distanceMeters: 24,
      locationLabel: 'On-Site • 24m from Interpol Cebu',
      clockedIn: false,
      clockedInAt: null,
      clockedOutAt: null,
      gpsVerified: true,
      gpsSource: 'demo',
      ownerShiftOverride: false,
      blockedAttemptCount: 0,
      lastBlockedAttemptAt: null,
      lastBlockedReason: null,
    },
    elena: {
      id: 'elena',
      name: 'Elena (VIP Host)',
      shortName: 'Elena',
      roleLabel: 'VIP Host',
      shiftWindow: '9:00 PM – 4:00 AM',
      inSchedule: true,
      scheduleNote: 'Active Shift',
      distanceMeters: 18,
      locationLabel: 'On-Site • 18m from Interpol Cebu',
      clockedIn: false,
      clockedInAt: null,
      clockedOutAt: null,
      gpsVerified: true,
      gpsSource: 'demo',
      ownerShiftOverride: false,
      blockedAttemptCount: 0,
      lastBlockedAttemptAt: null,
      lastBlockedReason: null,
    },
    bea: {
      id: 'bea',
      name: 'Bea (Runner)',
      shortName: 'Bea',
      roleLabel: 'Runner',
      shiftWindow: '4:00 PM – 8:00 PM',
      inSchedule: false,
      scheduleNote: 'Shift Ended 8:00 PM',
      distanceMeters: 3400,
      locationLabel: 'Off-Site • 3.4 km away (AS Fortuna)',
      clockedIn: false,
      clockedInAt: null,
      clockedOutAt: new Date(nowMs - 180 * 60 * 1000).toISOString(),
      gpsVerified: false,
      gpsSource: 'demo',
      ownerShiftOverride: false,
      blockedAttemptCount: 1,
      lastBlockedAttemptAt: new Date(nowMs - 14 * 60 * 1000).toISOString(),
      lastBlockedReason: 'Outside Geofence (3.4 km away) • Off-Schedule (Shift Ended 8:00 PM)',
    },
  };
}
