import {
  createNixSupabaseAdminClient,
  createNixSupabaseClient,
} from '@nix/database';
import type { SupabaseClient } from '@supabase/supabase-js';

export function getSupabaseBrowserClient(): SupabaseClient | null {
  return createNixSupabaseClient();
}

export function getSupabaseAdminClient(): SupabaseClient | null {
  return createNixSupabaseAdminClient();
}
