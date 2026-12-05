import { NextResponse } from 'next/server';
import { getVenueId, isDemoMode } from '@/lib/env';
import { getSupabaseAdminClient, getSupabaseBrowserClient } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

/**
 * Safely fetches optional Supabase `floorplan_tables` and `promoters` rows on the server.
 * When those tables have not been provisioned in the Supabase project yet (404 / PGRST205 / 42P01),
 * returns HTTP 200 `{ ok: true, live: false }` so the browser silently falls back to local demo
 * data with zero console 404 errors.
 */
export async function GET(request: Request) {
  if (isDemoMode()) {
    return NextResponse.json({
      ok: true,
      live: false,
      tables: null,
      promoters: null,
    });
  }

  const supabase = getSupabaseAdminClient() ?? getSupabaseBrowserClient();
  if (!supabase) {
    return NextResponse.json({
      ok: true,
      live: false,
      tables: null,
      promoters: null,
    });
  }

  const { searchParams } = new URL(request.url);
  const venueId = (searchParams.get('venueId') || getVenueId()).trim();

  let tables: Record<string, unknown>[] | null = null;
  let promoters: Record<string, unknown>[] | null = null;

  try {
    const [tablesRes, promotersRes] = await Promise.all([
      supabase
        .from('floorplan_tables')
        .select('*')
        .eq('venue_id', venueId)
        .order('code', { ascending: true }),
      supabase
        .from('promoters')
        .select('*')
        .eq('venue_id', venueId)
        .order('total_volume_php', { ascending: false }),
    ]);

    if (!tablesRes.error && Array.isArray(tablesRes.data) && tablesRes.data.length > 0) {
      tables = tablesRes.data as Record<string, unknown>[];
    }

    if (!promotersRes.error && Array.isArray(promotersRes.data) && promotersRes.data.length > 0) {
      promoters = promotersRes.data as Record<string, unknown>[];
    }
  } catch {
    // Missing optional Supabase tables — silently fall back to local demo data
  }

  return NextResponse.json({
    ok: true,
    live: Boolean(tables || promoters),
    tables,
    promoters,
  });
}
