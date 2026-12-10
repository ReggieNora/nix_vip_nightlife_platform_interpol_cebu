'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createNixSupabaseClient, isNixDemoMode } from './client';
import { normalizeBoothCode } from './tablePager';

export type FloorServerKey = 'marco' | 'ken' | 'bea' | 'elena' | 'rico';

export interface FloorServerProfile {
  id: string;
  key: FloorServerKey;
  name: string;
  fullName: string;
  role: string;
  avatarUrl: string | null;
  initials: string;
  accentGradient: string;
  baseRating: number;
  baseRatingCount: number;
  baseClosedBooths: number;
}

export interface FloorSectionDefinition {
  id: 'dj' | 'center_vip' | 'upper_rail';
  label: string;
  subtitle: string;
  boothCodes: string[];
}

export interface ServerRatingEntry {
  id: string;
  booth_id: string;
  server_name: string;
  rating: number;
  created_at: string;
}

export interface ServerRatingSummary {
  average: number;
  count: number;
  liveCount: number;
}

export const FLOOR_ASSIGNMENTS_STORAGE_KEY = 'nix_interpol_floor_assignments_v1';
export const FLOOR_ASSIGNMENTS_CHANNEL_NAME = 'nix_interpol_floor_assignments_sync_v1';
export const FLOOR_ASSIGNMENTS_LOCAL_EVENT = 'nix:floor_assignments:updated';

export const SERVER_RATINGS_STORAGE_KEY = 'nix_interpol_server_ratings_v1';
export const SERVER_RATINGS_CHANNEL_NAME = 'nix_interpol_server_ratings_sync_v1';
export const SERVER_RATINGS_LOCAL_EVENT = 'nix:server_ratings:updated';

export const INTERPOL_FLOOR_SERVERS: readonly FloorServerProfile[] = [
  {
    id: 'staff-marco',
    key: 'marco',
    name: 'Marco',
    fullName: 'Marco (VIP Lead)',
    role: 'VIP Lead',
    avatarUrl: '/avatars/marco.jpg',
    initials: 'MR',
    accentGradient: 'from-violet-500 via-purple-500 to-fuchsia-500',
    baseRating: 4.92,
    baseRatingCount: 18,
    baseClosedBooths: 2,
  },
  {
    id: 'staff-ken',
    key: 'ken',
    name: 'Ken',
    fullName: 'Ken (Floor)',
    role: 'Floor',
    avatarUrl: '/avatars/ken.jpg',
    initials: 'KL',
    accentGradient: 'from-cyan-500 via-sky-500 to-indigo-500',
    baseRating: 4.84,
    baseRatingCount: 14,
    baseClosedBooths: 1,
  },
  {
    id: 'staff-elena',
    key: 'elena',
    name: 'Elena',
    fullName: 'Elena (VIP Host)',
    role: 'VIP Host',
    avatarUrl: null,
    initials: 'EV',
    accentGradient: 'from-amber-400 via-orange-500 to-rose-500',
    baseRating: 4.9,
    baseRatingCount: 11,
    baseClosedBooths: 1,
  },
  {
    id: 'staff-rico',
    key: 'rico',
    name: 'Rico',
    fullName: 'Rico (Bottle Service)',
    role: 'Bottle Service',
    avatarUrl: null,
    initials: 'RS',
    accentGradient: 'from-emerald-400 via-teal-500 to-cyan-500',
    baseRating: 4.81,
    baseRatingCount: 9,
    baseClosedBooths: 1,
  },
  {
    id: 'staff-bea',
    key: 'bea',
    name: 'Bea',
    fullName: 'Bea (Runner)',
    role: 'Runner',
    avatarUrl: null,
    initials: 'BC',
    accentGradient: 'from-fuchsia-500 via-pink-500 to-rose-500',
    baseRating: 4.94,
    baseRatingCount: 12,
    baseClosedBooths: 1,
  },
] as const;

export const INTERPOL_FLOOR_SECTIONS: readonly FloorSectionDefinition[] = [
  {
    id: 'dj',
    label: 'DJ Booths',
    subtitle: 'Flagship Skyboxes',
    boothCodes: ['DJ1', 'DJ2'],
  },
  {
    id: 'center_vip',
    label: 'Center VIP',
    subtitle: 'Main Floor Couches',
    boothCodes: ['V1', 'V2', 'V3', 'V4'],
  },
  {
    id: 'upper_rail',
    label: 'Upper Rail',
    subtitle: 'Elevated VIP Rail',
    boothCodes: ['V5', 'V6', 'V7'],
  },
] as const;

export const INTERPOL_GM_BOOTH_CODES: readonly string[] = [
  'DJ1',
  'DJ2',
  'V1',
  'V2',
  'V3',
  'V4',
  'V5',
  'V6',
  'V7',
] as const;

export function createDefaultFloorAssignments(): Record<string, FloorServerKey> {
  return {
    DJ1: 'marco',
    DJ2: 'marco',
    V1: 'marco',
    V2: 'elena',
    V3: 'elena',
    V4: 'marco',
    V5: 'ken',
    V6: 'ken',
    V7: 'rico',
    H1: 'ken',
    H2: 'rico',
    H3: 'bea',
    H4: 'bea',
  };
}

export function resolveFloorServer(
  keyOrName: string | null | undefined
): FloorServerProfile {
  const raw = String(keyOrName || '').trim().toLowerCase();
  if (raw) {
    const match = INTERPOL_FLOOR_SERVERS.find(
      (s) =>
        s.key === raw ||
        s.id.toLowerCase() === raw ||
        s.name.toLowerCase() === raw ||
        raw.startsWith(`${s.name.toLowerCase()} `) ||
        raw.includes(s.name.toLowerCase())
    );
    if (match) return match;
  }
  return INTERPOL_FLOOR_SERVERS[0];
}

export function getAssignedServerForBooth(
  boothCode: string,
  assignments?: Record<string, string> | null
): FloorServerProfile {
  const code = normalizeBoothCode(boothCode) || 'V4';
  const assignedKey = assignments?.[code];
  if (assignedKey) {
    return resolveFloorServer(assignedKey);
  }
  const defaults = createDefaultFloorAssignments();
  return resolveFloorServer(defaults[code] || 'marco');
}

function readLocalAssignments(): Record<string, FloorServerKey> {
  const defaults = createDefaultFloorAssignments();
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(FLOOR_ASSIGNMENTS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Record<string, string>;
    const merged: Record<string, FloorServerKey> = { ...defaults };
    for (const [k, v] of Object.entries(parsed || {})) {
      const code = normalizeBoothCode(k);
      if (code) {
        merged[code] = resolveFloorServer(v).key;
      }
    }
    return merged;
  } catch {
    return defaults;
  }
}

function writeLocalAssignments(next: Record<string, FloorServerKey>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FLOOR_ASSIGNMENTS_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(FLOOR_ASSIGNMENTS_LOCAL_EVENT, { detail: next }));
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(FLOOR_ASSIGNMENTS_CHANNEL_NAME);
      ch.postMessage({ type: 'assignments_updated', assignments: next });
      ch.close();
    }
  } catch {
    // Ignore storage errors
  }
}

export function clearFloorAssignmentsLocal(): Record<string, FloorServerKey> {
  const defaults = createDefaultFloorAssignments();
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(FLOOR_ASSIGNMENTS_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
  writeLocalAssignments(defaults);
  return defaults;
}

export function useFloorAssignments(options: { venueId?: string; enabled?: boolean } = {}) {
  const venueId = options.venueId || 'interpol-cebu';
  const enabled = options.enabled ?? true;
  const demoMode = isNixDemoMode();

  const [assignments, setAssignments] = useState<Record<string, FloorServerKey>>(() =>
    createDefaultFloorAssignments()
  );
  const assignmentsRef = useRef<Record<string, FloorServerKey>>(assignments);
  assignmentsRef.current = assignments;

  const realtimeChannelRef = useRef<ReturnType<
    NonNullable<ReturnType<typeof createNixSupabaseClient>>['channel']
  > | null>(null);
  const instanceIdRef = useRef<string>(
    `fa-${Math.random().toString(36).slice(2, 10)}`
  );

  // Hydrate from localStorage + safe server API route on mount
  useEffect(() => {
    if (!enabled) return;
    const local = readLocalAssignments();
    setAssignments(local);

    let active = true;
    const fetchServer = async () => {
      try {
        const res = await fetch(
          `/api/floor-assignments?venueId=${encodeURIComponent(venueId)}`,
          { cache: 'no-store' }
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          assignments?: Record<string, string> | null;
        };
        if (!active || !data?.assignments || Object.keys(data.assignments).length === 0) {
          return;
        }
        const merged: Record<string, FloorServerKey> = {
          ...readLocalAssignments(),
        };
        for (const [k, v] of Object.entries(data.assignments)) {
          const code = normalizeBoothCode(k);
          if (code) merged[code] = resolveFloorServer(v).key;
        }
        setAssignments(merged);
        try {
          window.localStorage.setItem(FLOOR_ASSIGNMENTS_STORAGE_KEY, JSON.stringify(merged));
        } catch {
          // Ignore
        }
      } catch {
        // Optional route — local state stays active
      }
    };

    void fetchServer();
    return () => {
      active = false;
    };
  }, [enabled, venueId]);

  // Same-origin cross-tab sync (BroadcastChannel + storage + custom event)
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    const handleStorage = (e: StorageEvent) => {
      if (e.key !== FLOOR_ASSIGNMENTS_STORAGE_KEY) return;
      setAssignments(readLocalAssignments());
    };
    const handleLocal = () => {
      setAssignments(readLocalAssignments());
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener(FLOOR_ASSIGNMENTS_LOCAL_EVENT, handleLocal);

    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        bc = new BroadcastChannel(FLOOR_ASSIGNMENTS_CHANNEL_NAME);
        bc.onmessage = (event) => {
          if (event.data?.type === 'assignments_updated' && event.data.assignments) {
            setAssignments(event.data.assignments as Record<string, FloorServerKey>);
          }
        };
      } catch {
        // Ignore
      }
    }

    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener(FLOOR_ASSIGNMENTS_LOCAL_EVENT, handleLocal);
      bc?.close();
    };
  }, [enabled]);

  // Cross-domain Realtime Broadcast sync (works across guest-web & staff-pos with zero 404s)
  useEffect(() => {
    if (!enabled || demoMode) return;
    const supabase = createNixSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel(`nix_floor_assignments_${venueId}`, {
        config: { broadcast: { self: false } },
      })
      .on('broadcast', { event: 'assignments_updated' }, (msg) => {
        const incoming = msg.payload?.assignments as Record<string, string> | undefined;
        if (!incoming) return;
        const next: Record<string, FloorServerKey> = { ...createDefaultFloorAssignments() };
        for (const [k, v] of Object.entries(incoming)) {
          const code = normalizeBoothCode(k);
          if (code) next[code] = resolveFloorServer(v).key;
        }
        setAssignments(next);
        try {
          window.localStorage.setItem(FLOOR_ASSIGNMENTS_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // Ignore
        }
      })
      .on('broadcast', { event: 'request_assignments' }, (msg) => {
        if (msg.payload?.requester === instanceIdRef.current) return;
        void channel.send({
          type: 'broadcast',
          event: 'assignments_updated',
          payload: {
            venueId,
            assignments: assignmentsRef.current,
          },
        });
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          void channel.send({
            type: 'broadcast',
            event: 'request_assignments',
            payload: { venueId, requester: instanceIdRef.current },
          });
        }
      });

    realtimeChannelRef.current = channel;

    return () => {
      realtimeChannelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [demoMode, enabled, venueId]);

  const persistAndBroadcast = useCallback(
    async (next: Record<string, FloorServerKey>) => {
      setAssignments(next);
      writeLocalAssignments(next);

      if (realtimeChannelRef.current) {
        try {
          await realtimeChannelRef.current.send({
            type: 'broadcast',
            event: 'assignments_updated',
            payload: { venueId, assignments: next },
          });
        } catch {
          // Non-fatal
        }
      }

      try {
        await fetch('/api/floor-assignments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ venueId, assignments: next }),
        });
      } catch {
        // Already persisted locally & broadcast over Realtime
      }
    },
    [venueId]
  );

  const assignBooth = useCallback(
    async (boothCode: string, serverKey: FloorServerKey) => {
      const code = normalizeBoothCode(boothCode);
      if (!code) return;
      const next: Record<string, FloorServerKey> = {
        ...assignmentsRef.current,
        [code]: serverKey,
      };
      await persistAndBroadcast(next);
    },
    [persistAndBroadcast]
  );

  const assignSection = useCallback(
    async (boothCodes: string[], serverKey: FloorServerKey) => {
      const next: Record<string, FloorServerKey> = { ...assignmentsRef.current };
      for (const raw of boothCodes) {
        const code = normalizeBoothCode(raw);
        if (code) next[code] = serverKey;
      }
      await persistAndBroadcast(next);
    },
    [persistAndBroadcast]
  );

  const resetAssignments = useCallback(async () => {
    const defaults = createDefaultFloorAssignments();
    await persistAndBroadcast(defaults);
  }, [persistAndBroadcast]);

  return {
    assignments,
    assignBooth,
    assignSection,
    resetAssignments,
  };
}

function readLocalServerRatings(): ServerRatingEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SERVER_RATINGS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item === 'object')
      .map((item, idx) => ({
        id: String(item.id || `lr-${idx}-${item.created_at || ''}`),
        booth_id: normalizeBoothCode(String(item.booth_id || 'V4')) || 'V4',
        server_name: String(item.server_name || 'Marco').trim(),
        rating: Math.max(1, Math.min(5, Number(item.rating ?? 5))),
        created_at: String(item.created_at || new Date().toISOString()),
      }));
  } catch {
    return [];
  }
}

function mergeRatings(
  base: ServerRatingEntry[],
  incoming: ServerRatingEntry[]
): ServerRatingEntry[] {
  const byKey = new Map<string, ServerRatingEntry>();
  for (const r of [...base, ...incoming]) {
    const key = `${r.booth_id}|${r.server_name.toLowerCase()}|${r.created_at}`;
    if (!byKey.has(key)) {
      byKey.set(key, r);
    }
  }
  return Array.from(byKey.values()).sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
}

export function useServerRatings(options: { venueId?: string; enabled?: boolean } = {}) {
  const venueId = options.venueId || 'interpol-cebu';
  const enabled = options.enabled ?? true;
  const demoMode = isNixDemoMode();

  const [ratings, setRatings] = useState<ServerRatingEntry[]>([]);
  const realtimeChannelRef = useRef<ReturnType<
    NonNullable<ReturnType<typeof createNixSupabaseClient>>['channel']
  > | null>(null);

  useEffect(() => {
    if (!enabled) return;
    setRatings(readLocalServerRatings());

    let active = true;
    const fetchServerRatings = async () => {
      try {
        const res = await fetch('/api/server-ratings', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { ratings?: ServerRatingEntry[] };
        if (!active || !Array.isArray(data?.ratings)) return;
        setRatings((prev) => mergeRatings(prev, data.ratings || []));
      } catch {
        // Optional route
      }
    };
    void fetchServerRatings();

    const handleStorage = (e: StorageEvent) => {
      if (e.key !== SERVER_RATINGS_STORAGE_KEY) return;
      setRatings((prev) => mergeRatings(prev, readLocalServerRatings()));
    };
    const handleLocal = () => {
      setRatings((prev) => mergeRatings(prev, readLocalServerRatings()));
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener(SERVER_RATINGS_LOCAL_EVENT, handleLocal);

    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        bc = new BroadcastChannel(SERVER_RATINGS_CHANNEL_NAME);
        bc.onmessage = (event) => {
          if (event.data?.type === 'rating_added' && event.data.entry) {
            setRatings((prev) => mergeRatings(prev, [event.data.entry as ServerRatingEntry]));
          }
        };
      } catch {
        // Ignore
      }
    }

    return () => {
      active = false;
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener(SERVER_RATINGS_LOCAL_EVENT, handleLocal);
      bc?.close();
    };
  }, [enabled]);

  // Cross-domain Realtime Broadcast for instant post-checkout rating sync
  useEffect(() => {
    if (!enabled || demoMode) return;
    const supabase = createNixSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel(`nix_server_ratings_${venueId}`, {
        config: { broadcast: { self: false } },
      })
      .on('broadcast', { event: 'rating_added' }, (msg) => {
        const entry = msg.payload?.entry as ServerRatingEntry | undefined;
        if (!entry) return;
        setRatings((prev) => mergeRatings(prev, [entry]));
      })
      .subscribe();

    realtimeChannelRef.current = channel;
    return () => {
      realtimeChannelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [demoMode, enabled, venueId]);

  const recordRating = useCallback(
    async (input: {
      booth_id: string;
      server_name: string;
      rating: number;
      created_at?: string;
    }) => {
      const entry: ServerRatingEntry = {
        id: `rating-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        booth_id: normalizeBoothCode(input.booth_id) || 'V4',
        server_name: input.server_name.trim() || 'Marco',
        rating: Math.max(1, Math.min(5, Math.round(input.rating))),
        created_at: input.created_at || new Date().toISOString(),
      };

      setRatings((prev) => {
        const next = mergeRatings(prev, [entry]);
        try {
          window.localStorage.setItem(
            SERVER_RATINGS_STORAGE_KEY,
            JSON.stringify(next.slice(0, 80))
          );
          window.dispatchEvent(new CustomEvent(SERVER_RATINGS_LOCAL_EVENT, { detail: entry }));
          if (typeof BroadcastChannel !== 'undefined') {
            const ch = new BroadcastChannel(SERVER_RATINGS_CHANNEL_NAME);
            ch.postMessage({ type: 'rating_added', entry });
            ch.close();
          }
        } catch {
          // Ignore
        }
        return next;
      });

      if (realtimeChannelRef.current) {
        try {
          await realtimeChannelRef.current.send({
            type: 'broadcast',
            event: 'rating_added',
            payload: { venueId, entry },
          });
        } catch {
          // Non-fatal
        }
      }

      try {
        await fetch('/api/server-ratings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(entry),
        });
      } catch {
        // Local persistence already succeeded
      }
    },
    [venueId]
  );

  const getServerRatingSummary = useCallback(
    (serverKey: FloorServerKey): ServerRatingSummary => {
      const profile = resolveFloorServer(serverKey);
      const matching = ratings.filter(
        (r) => resolveFloorServer(r.server_name).key === profile.key
      );
      const baseSum = profile.baseRating * profile.baseRatingCount;
      const liveSum = matching.reduce((sum, r) => sum + r.rating, 0);
      const totalCount = profile.baseRatingCount + matching.length;
      const average =
        totalCount > 0 ? Math.round(((baseSum + liveSum) / totalCount) * 100) / 100 : 5.0;

      return {
        average,
        count: totalCount,
        liveCount: matching.length,
      };
    },
    [ratings]
  );

  return {
    ratings,
    recordRating,
    getServerRatingSummary,
  };
}
