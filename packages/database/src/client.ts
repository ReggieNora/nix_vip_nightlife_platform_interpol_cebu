import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const PLACEHOLDER_TOKENS = [
  'your-project',
  'your_supabase',
  'your_paymongo',
  'placeholder',
  'changeme',
  'pk_test_xxx',
  'sk_test_xxx',
  'whsk_xxx',
];

function isFilledValue(value: string | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  return !PLACEHOLDER_TOKENS.some((token) => lower.includes(token));
}

export function isValidHttpsUrl(value: string | undefined): boolean {
  if (!isFilledValue(value)) return false;
  const trimmed = value!.trim();
  if (!trimmed.startsWith('https://')) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function hasLiveSupabaseClient(): boolean {
  if (process.env.NEXT_PUBLIC_DEMO_MODE === 'true') return false;
  return (
    isValidHttpsUrl(process.env.NEXT_PUBLIC_SUPABASE_URL) &&
    isFilledValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
  );
}

export function hasLiveSupabaseAdmin(): boolean {
  if (process.env.NEXT_PUBLIC_DEMO_MODE === 'true') return false;
  return (
    isValidHttpsUrl(process.env.NEXT_PUBLIC_SUPABASE_URL) &&
    isFilledValue(process.env.SUPABASE_SERVICE_ROLE_KEY)
  );
}

export function isNixDemoMode(): boolean {
  if (process.env.NEXT_PUBLIC_DEMO_MODE === 'true') return true;
  return !hasLiveSupabaseClient();
}

let browserClient: SupabaseClient | null = null;
let adminClient: SupabaseClient | null = null;

/**
 * Shared browser Supabase client initializer.
 * Strictly guards against placeholder env vars and Demo Mode.
 */
export function createNixSupabaseClient(): SupabaseClient | null {
  if (process.env.NEXT_PUBLIC_DEMO_MODE === 'true') return null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!hasLiveSupabaseClient() || !isValidHttpsUrl(url) || !anonKey) {
    return null;
  }

  if (!browserClient) {
    browserClient = createClient(url!, anonKey, {
      realtime: {
        params: { eventsPerSecond: 10 },
      },
    });
  }

  return browserClient;
}

/**
 * Shared server-side Supabase service-role client initializer.
 * Strictly guards against placeholder env vars and Demo Mode.
 */
export function createNixSupabaseAdminClient(): SupabaseClient | null {
  if (process.env.NEXT_PUBLIC_DEMO_MODE === 'true') return null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!hasLiveSupabaseAdmin() || !isValidHttpsUrl(url) || !serviceKey) {
    return null;
  }

  if (!adminClient) {
    adminClient = createClient(url!, serviceKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }

  return adminClient;
}
