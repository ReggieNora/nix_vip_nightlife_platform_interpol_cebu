import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { hasLiveSupabaseAdmin, hasLiveSupabaseClient, isValidHttpsUrl } from './env';

let browserClient: SupabaseClient | null = null;
let adminClient: SupabaseClient | null = null;

export function getSupabaseBrowserClient(): SupabaseClient | null {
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

export function getSupabaseAdminClient(): SupabaseClient | null {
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
