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
  const { searchParams } = new URL(request.url);
  const venueId = (searchParams.get('venueId') || getVenueId()).trim();
  const passCode = (searchParams.get('passCode') || '').trim().toUpperCase();
  const isLiveVenueQuery = Boolean(venueId && venueId !== 'interpol-cebu');

  if (isDemoMode() && !isLiveVenueQuery) {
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

  let tables: Record<string, unknown>[] | null = null;
  let promoters: Record<string, unknown>[] | null = null;
  let activeBookingRow: Record<string, unknown> | null = null;
  let bookingsLive = false;

  try {
    const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    let resolvedVenueUuid = venueId;
    if (!UUID_REGEX.test(venueId)) {
      const { data: venueRow } = await supabase
        .from('venues')
        .select('id')
        .eq('slug', venueId)
        .maybeSingle();
      if (venueRow?.id) {
        resolvedVenueUuid = String(venueRow.id);
      }
    }

    const bookingQuery = UUID_REGEX.test(resolvedVenueUuid)
      ? passCode
        ? supabase
            .from('bookings')
            .select('*')
            .eq('venue_id', resolvedVenueUuid)
            .eq('pass_code', passCode)
            .maybeSingle()
        : supabase
            .from('bookings')
            .select('*')
            .eq('venue_id', resolvedVenueUuid)
            .not('checked_in_at', 'is', null)
            .order('checked_in_at', { ascending: false })
            .limit(1)
            .maybeSingle()
      : Promise.resolve({ data: null, error: null });

    const [tablesRes, promotersRes, bookingRes] = await Promise.all([
      UUID_REGEX.test(resolvedVenueUuid)
        ? supabase
            .from('floorplan_tables')
            .select('*')
            .eq('venue_id', resolvedVenueUuid)
            .order('code', { ascending: true })
        : Promise.resolve({ data: null, error: null }),
      UUID_REGEX.test(resolvedVenueUuid)
        ? supabase
            .from('promoters')
            .select('*')
            .eq('venue_id', resolvedVenueUuid)
            .order('total_volume_php', { ascending: false })
        : Promise.resolve({ data: null, error: null }),
      bookingQuery,
    ]);

    if (!tablesRes.error && Array.isArray(tablesRes.data) && tablesRes.data.length > 0) {
      tables = tablesRes.data as Record<string, unknown>[];
    }

    if (!promotersRes.error && Array.isArray(promotersRes.data) && promotersRes.data.length > 0) {
      promoters = promotersRes.data as Record<string, unknown>[];
    }

    if (!bookingRes.error) {
      bookingsLive = true;
      if (bookingRes.data && typeof bookingRes.data === 'object') {
        activeBookingRow = bookingRes.data as Record<string, unknown>;
      }
    }
  } catch {
    // Missing optional Supabase tables — silently fall back to local demo data
  }

  return NextResponse.json({
    ok: true,
    live: Boolean(tables || promoters),
    bookingsLive,
    tables,
    promoters,
    activeBooking: activeBookingRow,
  });
}
