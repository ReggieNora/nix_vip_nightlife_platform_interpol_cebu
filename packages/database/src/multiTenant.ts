'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createNixSupabaseClient } from './client';

export type VenueStatus = 'active' | 'suspended' | 'revoked';

export interface VenueFeatureFlags {
  wallet_passes: boolean;
  live_payments: boolean;
  bar_kds: boolean;
  staff_push: boolean;
  [key: string]: boolean | undefined;
}

export interface FeatureFlagDefinition {
  key: string;
  label: string;
  description: string;
}

export const FEATURE_FLAG_REGISTRY: FeatureFlagDefinition[] = [
  {
    key: 'wallet_passes',
    label: 'Wallet Passes',
    description: 'Dynamic Apple/Google Wallet & QR entry passes',
  },
  {
    key: 'live_payments',
    label: 'Live Payments',
    description: 'InstaPay, Cash & Maya Card POS closeout',
  },
  {
    key: 'bar_kds',
    label: 'Bar KDS',
    description: 'Realtime Bar Dispatch & 86 inventory sync',
  },
  {
    key: 'staff_push',
    label: 'Staff Push',
    description: 'Web Push alerts for staff & owner escalations',
  },
];

export const DEFAULT_FEATURE_FLAGS: VenueFeatureFlags = {
  wallet_passes: true,
  live_payments: true,
  bar_kds: true,
  staff_push: true,
};

export interface VenueRecord {
  id: string;
  name: string;
  slug: string;
  city: string;
  timezone: string;
  is_demo: boolean;
  onboarding_completed: boolean;
  status: VenueStatus;
  fee_rate_bps: number;
  setup_fee_php: number;
  feature_flags: VenueFeatureFlags;
  owner_email: string | null;
  logo_url?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface VenueTableDraft {
  id: string;
  venue_id: string;
  code: string;
  name: string;
  capacity: number;
  min_spend_php: number;
  deposit_php: number;
  status: 'available' | 'held' | 'booked' | 'seated';
}

export type VenueMemberRole =
  | 'super_admin'
  | 'owner'
  | 'gm'
  | 'manager'
  | 'server'
  | 'bartender';

export interface VenueMemberRecord {
  id: string;
  venue_id: string;
  user_id?: string | null;
  email: string;
  full_name: string;
  role: VenueMemberRole;
  pin_code?: string | null;
  active: boolean;
  is_super_admin?: boolean;
  created_at?: string;
}

export type PlatformLedgerEntryType = 'reservation_fee' | 'order_fee' | 'setup_fee';

export interface PlatformLedgerEntry {
  id: string;
  venue_id: string;
  venue_name: string;
  entry_type: PlatformLedgerEntryType;
  gross_amount_php: number;
  nix_fee_php: number;
  fee_rate_bps: number;
  reference_id?: string | null;
  is_demo: boolean;
  created_at: string;
}

export type QrSessionStatus = 'confirmed' | 'checked_in' | 'seated' | 'completed';

export interface PlatformLogEntry {
  id: string;
  level: 'info' | 'warn' | 'error';
  source: string;
  message: string;
  venue_id?: string | null;
  created_at: string;
}

const TENANT_STORAGE_KEY = 'nix_multi_tenant_store_v1';
const TENANT_TABLES_STORAGE_KEY = 'nix_tenant_tables_v1';
const PLATFORM_LOGS_STORAGE_KEY = 'nix_platform_logs_v1';
const TENANT_LOCAL_EVENT = 'nix:multi_tenant:updated';

const ALLOWED_LOGO_MIME_TYPES = new Set([
  'image/png',
  'image/svg+xml',
  'image/webp',
]);

export async function uploadVenueLogoFile(
  venueId: string,
  file: File
): Promise<{ ok: boolean; url?: string; error?: string }> {
  if (!ALLOWED_LOGO_MIME_TYPES.has(file.type)) {
    return {
      ok: false,
      error: 'Please upload a transparent PNG, SVG, or WebP logo file.',
    };
  }

  const ext =
    file.type === 'image/svg+xml'
      ? 'svg'
      : file.type === 'image/webp'
        ? 'webp'
        : 'png';

  const supabase = createNixSupabaseClient();
  if (supabase) {
    try {
      const path = `${venueId}/logo.${ext}`;
      const { error: uploadError } = await supabase.storage
        .from('venue-logos')
        .upload(path, file, {
          upsert: true,
          contentType: file.type,
          cacheControl: '3600',
        });

      if (!uploadError) {
        const { data: pub } = supabase.storage.from('venue-logos').getPublicUrl(path);
        if (pub?.publicUrl) {
          return { ok: true, url: `${pub.publicUrl}?t=${Date.now()}` };
        }
      }
    } catch {
      // Fall through to compressed data URL fallback if Storage bucket is not provisioned yet
    }
  }

  // Fallback: read as data URL (safe for SVG & compact PNG/WebP logos)
  try {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read logo file'));
      reader.readAsDataURL(file);
    });
    if (!dataUrl) {
      return { ok: false, error: 'Could not read image file.' };
    }
    return { ok: true, url: dataUrl };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Logo upload failed.',
    };
  }
}

const DEFAULT_SUPER_ADMIN_EMAILS = ['speedracr35@gmail.com'];

export function getSuperAdminEmails(): string[] {
  const raw =
    (typeof process !== 'undefined' &&
      (process.env.NEXT_PUBLIC_SUPER_ADMIN_EMAIL ||
        process.env.NEXT_PUBLIC_SUPER_ADMIN_EMAILS ||
        process.env.SUPER_ADMIN_EMAILS)) ||
    '';
  const envList = raw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return Array.from(new Set([...DEFAULT_SUPER_ADMIN_EMAILS, ...envList]));
}

export function isSuperAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  const allowList = getSuperAdminEmails();
  return allowList.includes(normalized);
}

export function generateDynamicQrToken(venueSlug = 'interpol-cebu', tableCode = 'VIP'): string {
  const prefix = venueSlug
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 4)
    .toUpperCase() || 'NIX';
  const tableTag = tableCode
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 4)
    .toUpperCase() || 'VIP';
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase()
      : Math.random().toString(36).slice(2, 12).toUpperCase();
  return `NIX-${prefix}-${tableTag}-${rand}`;
}

const SEED_VENUES: VenueRecord[] = [
  {
    id: 'interpol-cebu',
    name: 'Interpol Cebu (Demo Sandbox)',
    slug: 'interpol-cebu',
    city: 'Cebu City',
    timezone: 'Asia/Manila',
    is_demo: true,
    onboarding_completed: true,
    status: 'active',
    fee_rate_bps: 250,
    setup_fee_php: 0,
    feature_flags: { ...DEFAULT_FEATURE_FLAGS },
    owner_email: null,
    logo_url: '/interpol-logo.png',
    created_at: new Date().toISOString(),
  },
  {
    id: '00000000-0000-4000-8000-000000000002',
    name: 'Interpol Cebu',
    slug: 'interpol-live',
    city: 'Cebu City',
    timezone: 'Asia/Manila',
    is_demo: false,
    onboarding_completed: true,
    status: 'active',
    fee_rate_bps: 250,
    setup_fee_php: 0,
    feature_flags: { ...DEFAULT_FEATURE_FLAGS },
    owner_email: null,
    logo_url: '/interpol-logo.png',
    created_at: new Date().toISOString(),
  },
];

const SEED_MEMBERS: VenueMemberRecord[] = [
  {
    id: 'mem-marco',
    venue_id: 'interpol-cebu',
    email: 'marco@interpolcebu.ph',
    full_name: 'Marco Reyes',
    role: 'server',
    pin_code: '1234',
    active: true,
  },
  {
    id: 'mem-ken',
    venue_id: 'interpol-cebu',
    email: 'ken@interpolcebu.ph',
    full_name: 'Ken Lim',
    role: 'server',
    pin_code: '1234',
    active: true,
  },
  {
    id: 'mem-elena',
    venue_id: 'interpol-cebu',
    email: 'elena@interpolcebu.ph',
    full_name: 'Elena Velasco',
    role: 'server',
    pin_code: '1234',
    active: true,
  },
  {
    id: 'mem-bea',
    venue_id: 'interpol-cebu',
    email: 'bea@interpolcebu.ph',
    full_name: 'Bea Chua',
    role: 'bartender',
    pin_code: '1234',
    active: true,
  },
];

interface LocalTenantStore {
  venues: VenueRecord[];
  members: VenueMemberRecord[];
  ledger: PlatformLedgerEntry[];
}

function readLocalTenantStore(): LocalTenantStore {
  const fallback: LocalTenantStore = {
    venues: SEED_VENUES,
    members: SEED_MEMBERS,
    ledger: [],
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(TENANT_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<LocalTenantStore>;
    return {
      venues: Array.isArray(parsed.venues) && parsed.venues.length > 0 ? parsed.venues : SEED_VENUES,
      members: Array.isArray(parsed.members) ? parsed.members : SEED_MEMBERS,
      ledger: Array.isArray(parsed.ledger) ? parsed.ledger : [],
    };
  } catch {
    return fallback;
  }
}

function writeLocalTenantStore(next: LocalTenantStore): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TENANT_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(TENANT_LOCAL_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

function readLocalPlatformLogs(): PlatformLogEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PLATFORM_LOGS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PlatformLogEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function logPlatformError(entry: {
  level?: 'info' | 'warn' | 'error';
  source: string;
  message: string;
  venue_id?: string | null;
}): Promise<void> {
  const record: PlatformLogEntry = {
    id:
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    level: entry.level || 'error',
    source: entry.source,
    message: entry.message,
    venue_id: entry.venue_id ?? null,
    created_at: new Date().toISOString(),
  };

  if (typeof window !== 'undefined') {
    try {
      const existing = readLocalPlatformLogs();
      window.localStorage.setItem(
        PLATFORM_LOGS_STORAGE_KEY,
        JSON.stringify([record, ...existing].slice(0, 50))
      );
      window.dispatchEvent(new CustomEvent(TENANT_LOCAL_EVENT));
    } catch {
      // Ignore storage errors
    }
  }

  const supabase = createNixSupabaseClient();
  if (supabase) {
    try {
      await supabase.from('platform_logs').insert(record);
    } catch {
      // Optional table
    }
  }
}

function readLocalTenantTables(): Record<string, VenueTableDraft[]> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(TENANT_TABLES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, VenueTableDraft[]>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalTenantTables(next: Record<string, VenueTableDraft[]>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TENANT_TABLES_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(TENANT_LOCAL_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

const SESSION_MEMORY_STORAGE_KEY = 'nix_user_session_memory_v1';

export interface UserSessionMemory {
  user_email: string;
  active_venue_id: string | null;
  super_admin_mode: 'master' | 'sandbox';
  active_tab: string;
  updated_at: string;
}

export function readLocalSessionMemory(userEmail?: string | null): UserSessionMemory | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SESSION_MEMORY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserSessionMemory;
    if (userEmail && parsed.user_email && parsed.user_email !== userEmail.trim().toLowerCase()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function saveUserSessionMemory(
  memory: Omit<UserSessionMemory, 'updated_at'>
): Promise<void> {
  const cleanEmail = memory.user_email.trim().toLowerCase();
  if (!cleanEmail) return;
  const payload: UserSessionMemory = {
    ...memory,
    user_email: cleanEmail,
    updated_at: new Date().toISOString(),
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SESSION_MEMORY_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }

  const supabase = createNixSupabaseClient();
  if (supabase) {
    try {
      await supabase
        .from('user_session_memory')
        .upsert(payload, { onConflict: 'user_email' });
    } catch {
      // Optional table not yet migrated
    }
  }
}

export async function loadRemoteSessionMemory(
  userEmail: string
): Promise<UserSessionMemory | null> {
  const cleanEmail = userEmail.trim().toLowerCase();
  if (!cleanEmail) return null;
  const supabase = createNixSupabaseClient();
  if (!supabase) return readLocalSessionMemory(cleanEmail);
  try {
    const { data, error } = await supabase
      .from('user_session_memory')
      .select('*')
      .eq('user_email', cleanEmail)
      .maybeSingle();
    if (!error && data) {
      const mapped: UserSessionMemory = {
        user_email: String(data.user_email),
        active_venue_id: data.active_venue_id ? String(data.active_venue_id) : null,
        super_admin_mode:
          data.super_admin_mode === 'sandbox' ? 'sandbox' : 'master',
        active_tab: String(data.active_tab || 'owner'),
        updated_at: String(data.updated_at || new Date().toISOString()),
      };
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(SESSION_MEMORY_STORAGE_KEY, JSON.stringify(mapped));
        } catch {
          // Ignore
        }
      }
      return mapped;
    }
  } catch {
    // Fallback to local
  }
  return readLocalSessionMemory(cleanEmail);
}

export function useMultiTenantPlatform(options?: { enabled?: boolean }) {
  const enabled = options?.enabled !== false;
  const [venues, setVenues] = useState<VenueRecord[]>(() => SEED_VENUES);
  const [members, setMembers] = useState<VenueMemberRecord[]>(() => SEED_MEMBERS);
  const [ledger, setLedger] = useState<PlatformLedgerEntry[]>([]);
  const [venueTablesByVenueId, setVenueTablesByVenueId] = useState<
    Record<string, VenueTableDraft[]>
  >({});
  const [platformLogs, setPlatformLogs] = useState<PlatformLogEntry[]>([]);
  const [realtimeStatus, setRealtimeStatus] = useState<'connected' | 'connecting' | 'local'>('local');
  const [hydrated, setHydrated] = useState(false);

  const syncFromLocal = useCallback(() => {
    const local = readLocalTenantStore();
    const cleanedVenues = local.venues.filter(
      (v) => !(v.slug === 'interpol' && !v.owner_email && !v.is_demo)
    );
    setVenues(cleanedVenues);
    setMembers(local.members);
    setLedger(local.ledger);
    setVenueTablesByVenueId(readLocalTenantTables());
    setPlatformLogs(readLocalPlatformLogs());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    syncFromLocal();

    const handleLocal = () => syncFromLocal();
    const handleStorage = (e: StorageEvent) => {
      if (e.key === TENANT_STORAGE_KEY) syncFromLocal();
    };
    window.addEventListener(TENANT_LOCAL_EVENT, handleLocal);
    window.addEventListener('storage', handleStorage);

    const supabase = createNixSupabaseClient();
    let cancelled = false;

    const loadRemote = async () => {
      if (!supabase || cancelled) return;
      try {
        const [vRes, mRes, lRes, logsRes] = await Promise.all([
          supabase.from('venues').select('*').order('created_at', { ascending: true }),
          supabase.from('venue_members').select('*').order('created_at', { ascending: true }),
          supabase.from('platform_ledger').select('*').order('created_at', { ascending: false }).limit(200),
          supabase.from('platform_logs').select('*').order('created_at', { ascending: false }).limit(40),
        ]);

        if (!cancelled && !vRes.error && Array.isArray(vRes.data) && vRes.data.length > 0) {
          const mappedVenues: VenueRecord[] = vRes.data
            .filter(
              (r) =>
                !(
                  String(r.slug || r.id) === 'interpol' &&
                  !r.owner_email &&
                  !Boolean(r.is_demo)
                )
            )
            .map((r) => ({
              id: String(r.id),
              name: String(r.name),
              slug: String(r.slug || r.id),
              city: String(r.city || 'Cebu City'),
              timezone: String(r.timezone || 'Asia/Manila'),
              is_demo: Boolean(r.is_demo),
              onboarding_completed: Boolean(r.onboarding_completed),
              status: (r.status as VenueStatus) || 'active',
              fee_rate_bps: Number(r.fee_rate_bps ?? 250),
              setup_fee_php: Number(r.setup_fee_php ?? 0),
              feature_flags: {
                ...DEFAULT_FEATURE_FLAGS,
                ...((r.feature_flags as Partial<VenueFeatureFlags>) || {}),
              },
              owner_email: r.owner_email ? String(r.owner_email) : null,
              logo_url: r.logo_url ? String(r.logo_url) : null,
              created_at: String(r.created_at || new Date().toISOString()),
            }));
          setVenues(mappedVenues);
        }

        if (!cancelled && !mRes.error && Array.isArray(mRes.data)) {
          setMembers(
            mRes.data.map((r) => ({
              id: String(r.id),
              venue_id: String(r.venue_id),
              user_id: r.user_id ? String(r.user_id) : null,
              email: String(r.email),
              full_name: String(r.full_name),
              role: (r.role as VenueMemberRole) || 'server',
              pin_code: r.pin_code ? String(r.pin_code) : null,
              active: r.active !== false,
              is_super_admin: Boolean(r.is_super_admin),
              created_at: r.created_at ? String(r.created_at) : undefined,
            }))
          );
        }

        if (!cancelled && !lRes.error && Array.isArray(lRes.data)) {
          setLedger(
            lRes.data.map((r) => ({
              id: String(r.id),
              venue_id: String(r.venue_id),
              venue_name: String(r.venue_name || r.venue_id),
              entry_type: (r.entry_type as PlatformLedgerEntryType) || 'order_fee',
              gross_amount_php: Number(r.gross_amount_php ?? 0),
              nix_fee_php: Number(r.nix_fee_php ?? 0),
              fee_rate_bps: Number(r.fee_rate_bps ?? 250),
              reference_id: r.reference_id ? String(r.reference_id) : null,
              is_demo: Boolean(r.is_demo),
              created_at: String(r.created_at || new Date().toISOString()),
            }))
          );
        }

        if (!cancelled && !logsRes.error && Array.isArray(logsRes.data)) {
          setPlatformLogs(
            logsRes.data.map((r) => ({
              id: String(r.id),
              level: (r.level as PlatformLogEntry['level']) || 'error',
              source: String(r.source || 'api'),
              message: String(r.message || ''),
              venue_id: r.venue_id ? String(r.venue_id) : null,
              created_at: String(r.created_at || new Date().toISOString()),
            }))
          );
        }
      } catch {
        // Optional multi-tenant tables not yet migrated — local store remains active
      }
    };

    void loadRemote();

    if (supabase) {
      setRealtimeStatus('connecting');
    }

    const channelName = `nix_multi_tenant_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const channel = supabase
      ? supabase
          .channel(channelName)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'venues' }, () => {
            void loadRemote();
          })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'venue_members' }, () => {
            void loadRemote();
          })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'platform_ledger' }, () => {
            void loadRemote();
          })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'platform_logs' }, () => {
            void loadRemote();
          })
          .subscribe((status) => {
            if (status === 'SUBSCRIBED') setRealtimeStatus('connected');
            else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') setRealtimeStatus('local');
          })
      : null;

    return () => {
      cancelled = true;
      window.removeEventListener(TENANT_LOCAL_EVENT, handleLocal);
      window.removeEventListener('storage', handleStorage);
      if (supabase && channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [enabled, syncFromLocal]);

  const toggleVenueFeatureFlag = useCallback(
    async (venueId: string, flagKey: keyof VenueFeatureFlags) => {
      let nextFlags: VenueFeatureFlags = { ...DEFAULT_FEATURE_FLAGS };
      setVenues((prev) => {
        const next = prev.map((v) => {
          if (v.id !== venueId) return v;
          nextFlags = { ...v.feature_flags, [flagKey]: !v.feature_flags[flagKey] };
          return { ...v, feature_flags: nextFlags, updated_at: new Date().toISOString() };
        });
        const local = readLocalTenantStore();
        writeLocalTenantStore({ ...local, venues: next });
        return next;
      });

      const supabase = createNixSupabaseClient();
      if (supabase) {
        try {
          await supabase
            .from('venues')
            .update({ feature_flags: nextFlags, updated_at: new Date().toISOString() })
            .eq('id', venueId);
        } catch {
          // Ignore if remote table is not yet migrated
        }
      }
    },
    []
  );

  const updateVenueStatus = useCallback(async (venueId: string, status: VenueStatus) => {
    const nowIso = new Date().toISOString();
    setVenues((prev) => {
      const next = prev.map((v) =>
        v.id === venueId ? { ...v, status, updated_at: nowIso } : v
      );
      const local = readLocalTenantStore();
      writeLocalTenantStore({ ...local, venues: next });
      return next;
    });

    const supabase = createNixSupabaseClient();
    if (supabase) {
      try {
        await supabase.from('venues').update({ status, updated_at: nowIso }).eq('id', venueId);
      } catch {
        // Ignore
      }
    }
  }, []);

  const updateVenuePricing = useCallback(
    async (venueId: string, feeRateBps: number, setupFeePhp: number) => {
      const nowIso = new Date().toISOString();
      setVenues((prev) => {
        const next = prev.map((v) =>
          v.id === venueId
            ? { ...v, fee_rate_bps: feeRateBps, setup_fee_php: setupFeePhp, updated_at: nowIso }
            : v
        );
        const local = readLocalTenantStore();
        writeLocalTenantStore({ ...local, venues: next });
        return next;
      });

      const supabase = createNixSupabaseClient();
      if (supabase) {
        try {
          await supabase
            .from('venues')
            .update({ fee_rate_bps: feeRateBps, setup_fee_php: setupFeePhp, updated_at: nowIso })
            .eq('id', venueId);
        } catch {
          // Ignore
        }
      }
    },
    []
  );

  const deleteTenantVenue = useCallback(async (venueId: string) => {
    setVenues((prev) => {
      const next = prev.filter((v) => v.id !== venueId || v.is_demo);
      const local = readLocalTenantStore();
      writeLocalTenantStore({ ...local, venues: next });
      return next;
    });

    const supabase = createNixSupabaseClient();
    if (supabase) {
      try {
        await supabase.from('venues').delete().eq('id', venueId).eq('is_demo', false);
      } catch {
        // Ignore
      }
    }
  }, []);

  const updateVenueLogoUrl = useCallback(async (venueId: string, logoUrl: string | null) => {
    const nowIso = new Date().toISOString();
    setVenues((prev) => {
      const next = prev.map((v) =>
        v.id === venueId ? { ...v, logo_url: logoUrl, updated_at: nowIso } : v
      );
      const local = readLocalTenantStore();
      writeLocalTenantStore({ ...local, venues: next });
      return next;
    });

    const supabase = createNixSupabaseClient();
    if (supabase) {
      try {
        await supabase
          .from('venues')
          .update({ logo_url: logoUrl, updated_at: nowIso })
          .eq('id', venueId);
      } catch {
        // Ignore if remote table/column is not yet migrated
      }
    }
  }, []);

  const saveVenueTables = useCallback(
    async (
      venueId: string,
      drafts: Array<{ name: string; capacity: number; minSpendPhp: number }>
    ) => {
      const mapped: VenueTableDraft[] = drafts.map((d, idx) => ({
        id: `${venueId}-tbl-${idx + 1}`,
        venue_id: venueId,
        code: d.name.trim().toUpperCase(),
        name: d.name.trim(),
        capacity: Math.max(1, d.capacity || 4),
        min_spend_php: Math.max(0, d.minSpendPhp || 0),
        deposit_php: 0,
        status: 'available',
      }));

      setVenueTablesByVenueId((prev) => {
        const next = { ...prev, [venueId]: mapped };
        writeLocalTenantTables(next);
        return next;
      });

      const supabase = createNixSupabaseClient();
      if (supabase && mapped.length > 0) {
        try {
          await supabase.from('floorplan_tables').upsert(
            mapped.map((m, idx) => ({
              venue_id: venueId,
              event_night_slug: 'default',
              code: m.code,
              name: m.name,
              zone: 'vip',
              capacity: m.capacity,
              min_spend_php: m.min_spend_php,
              deposit_php: 0,
              vibe: 'VIP Booth',
              status: 'available',
              svg_x: 20 + (idx % 3) * 100,
              svg_y: 40 + Math.floor(idx / 3) * 80,
              svg_w: 84,
              svg_h: 56,
            })),
            { onConflict: 'venue_id,event_night_slug,code' }
          );
        } catch {
          // Local tenant tables already persisted
        }
      }
    },
    []
  );

  const createOrUpdateBlankTenantVenue = useCallback(
    async (params: {
      ownerEmail: string;
      name: string;
      slug: string;
      city: string;
      timezone: string;
      logoUrl?: string | null;
      onboardingCompleted?: boolean;
    }): Promise<VenueRecord> => {
      const nowIso = new Date().toISOString();
      const cleanSlug = params.slug
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/(^-|-$)/g, '') || `venue-${Date.now()}`;

      const generatedId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : '00000000-0000-4000-8000-' + Date.now().toString(16).padStart(12, '0').slice(-12);

      const record: VenueRecord = {
        id: generatedId,
        name: params.name.trim(),
        slug: cleanSlug,
        city: params.city.trim() || 'Cebu City',
        timezone: params.timezone.trim() || 'Asia/Manila',
        is_demo: false,
        onboarding_completed: Boolean(params.onboardingCompleted),
        status: 'active',
        fee_rate_bps: 250,
        setup_fee_php: 0,
        feature_flags: { ...DEFAULT_FEATURE_FLAGS },
        owner_email: params.ownerEmail.trim().toLowerCase(),
        logo_url: params.logoUrl ?? null,
        created_at: nowIso,
        updated_at: nowIso,
      };

      setVenues((prev) => {
        const filtered = prev.filter((v) => v.slug !== record.slug && v.id !== record.id);
        const next = [...filtered, record];
        const local = readLocalTenantStore();
        writeLocalTenantStore({ ...local, venues: next });
        return next;
      });

      const supabase = createNixSupabaseClient();
      if (supabase) {
        try {
          await supabase.from('venues').upsert(record, { onConflict: 'slug' });
        } catch {
          // Ignore
        }
      }

      return record;
    },
    []
  );

  const addVenueMember = useCallback(
    async (member: Omit<VenueMemberRecord, 'id' | 'created_at'>): Promise<VenueMemberRecord> => {
      const created: VenueMemberRecord = {
        ...member,
        id:
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        created_at: new Date().toISOString(),
      };

      setMembers((prev) => {
        const next = [...prev, created];
        const local = readLocalTenantStore();
        writeLocalTenantStore({ ...local, members: next });
        return next;
      });

      const supabase = createNixSupabaseClient();
      if (supabase) {
        try {
          await supabase.from('venue_members').insert(created);
        } catch {
          // Ignore
        }
      }

      return created;
    },
    []
  );

  const updateVenueMember = useCallback(
    async (
      memberId: string,
      patch: Partial<Pick<VenueMemberRecord, 'role' | 'pin_code' | 'full_name' | 'email' | 'active'>>
    ) => {
      setMembers((prev) => {
        const next = prev.map((m) => (m.id === memberId ? { ...m, ...patch } : m));
        const local = readLocalTenantStore();
        writeLocalTenantStore({ ...local, members: next });
        return next;
      });

      const supabase = createNixSupabaseClient();
      if (supabase) {
        try {
          await supabase.from('venue_members').update(patch).eq('id', memberId);
        } catch {
          // Ignore
        }
      }
    },
    []
  );

  const removeVenueMember = useCallback(async (memberId: string) => {
    setMembers((prev) => {
      const next = prev.filter((m) => m.id !== memberId);
      const local = readLocalTenantStore();
      writeLocalTenantStore({ ...local, members: next });
      return next;
    });

    const supabase = createNixSupabaseClient();
    if (supabase) {
      try {
        await supabase.from('venue_members').delete().eq('id', memberId);
      } catch {
        // Ignore
      }
    }
  }, []);

  const transferVenueOwnerEmail = useCallback(
    async (venueId: string, newOwnerEmail: string) => {
      const cleanEmail = newOwnerEmail.trim().toLowerCase();
      const nowIso = new Date().toISOString();
      setVenues((prev) => {
        const next = prev.map((v) =>
          v.id === venueId ? { ...v, owner_email: cleanEmail || null, updated_at: nowIso } : v
        );
        const local = readLocalTenantStore();
        writeLocalTenantStore({ ...local, venues: next });
        return next;
      });
      setMembers((prev) => {
        const next = prev.map((m) =>
          m.venue_id === venueId && m.role === 'owner' ? { ...m, email: cleanEmail } : m
        );
        const local = readLocalTenantStore();
        writeLocalTenantStore({ ...local, members: next });
        return next;
      });
    },
    []
  );

  const resetLiveVenueState = useCallback((venueId: string) => {
    setLedger((prev) => {
      const next = prev.filter((e) => e.venue_id !== venueId);
      const local = readLocalTenantStore();
      writeLocalTenantStore({ ...local, ledger: next });
      return next;
    });
    if (typeof window !== 'undefined') {
      try {
        const keysToRemove: string[] = [];
        for (let i = 0; i < window.localStorage.length; i += 1) {
          const k = window.localStorage.key(i);
          if (k && k.includes(venueId) && !k.includes('nix_multi_tenant_store')) {
            keysToRemove.push(k);
          }
        }
        keysToRemove.forEach((k) => window.localStorage.removeItem(k));
      } catch {
        // Ignore
      }
    }
  }, []);

  // Cumulative platform earnings across all active non-demo tenants
  const platformSummary = useMemo(() => {
    const nonDemoVenues = venues.filter((v) => !v.is_demo);
    const nonDemoLedger = ledger.filter((e) => !e.is_demo);
    const totalFeeCutPhp = nonDemoLedger
      .filter((e) => e.entry_type !== 'setup_fee')
      .reduce((sum, e) => sum + e.nix_fee_php, 0);
    const totalSetupFeesPhp =
      nonDemoLedger
        .filter((e) => e.entry_type === 'setup_fee')
        .reduce((sum, e) => sum + e.nix_fee_php, 0) +
      nonDemoVenues.reduce((sum, v) => sum + (v.setup_fee_php || 0), 0);
    const totalGrossVolumePhp = nonDemoLedger.reduce((sum, e) => sum + e.gross_amount_php, 0);

    return {
      activeTenantsCount: nonDemoVenues.filter((v) => v.status === 'active').length,
      totalTenantsCount: nonDemoVenues.length,
      totalPlatformEarningsPhp: totalFeeCutPhp + totalSetupFeesPhp,
      totalFeeCutPhp,
      totalSetupFeesPhp,
      totalGrossVolumePhp,
    };
  }, [ledger, venues]);

  return {
    venues,
    members,
    ledger,
    venueTablesByVenueId,
    platformLogs,
    realtimeStatus,
    hydrated,
    platformSummary,
    toggleVenueFeatureFlag,
    updateVenueStatus,
    updateVenuePricing,
    updateVenueLogoUrl,
    saveVenueTables,
    deleteTenantVenue,
    createOrUpdateBlankTenantVenue,
    addVenueMember,
    updateVenueMember,
    removeVenueMember,
    transferVenueOwnerEmail,
    resetLiveVenueState,
  };
}
