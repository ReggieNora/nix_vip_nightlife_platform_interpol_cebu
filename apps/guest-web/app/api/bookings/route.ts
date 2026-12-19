import { NextResponse } from 'next/server';
import { getSupabaseAdminClient, getSupabaseBrowserClient } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const venueUuidCache: Record<string, string> = {};

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      rowPayload?: Record<string, unknown>;
    };
    const rowPayload = body.rowPayload;
    if (!rowPayload || !rowPayload.venue_id) {
      return NextResponse.json(
        { ok: false, error: 'Missing booking rowPayload or venue_id.' },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdminClient() ?? getSupabaseBrowserClient();
    if (!supabase) {
      return NextResponse.json(
        { ok: false, error: 'Supabase client is not configured.' },
        { status: 500 }
      );
    }

    const workingPayload: Record<string, unknown> = { ...rowPayload };
    const rawVenueId = String(workingPayload.venue_id).trim();
    if (!UUID_REGEX.test(rawVenueId)) {
      if (venueUuidCache[rawVenueId]) {
        workingPayload.venue_id = venueUuidCache[rawVenueId];
      } else {
        const { data: venueRow } = await supabase
          .from('venues')
          .select('id')
          .eq('slug', rawVenueId)
          .maybeSingle();
        if (venueRow?.id) {
          venueUuidCache[rawVenueId] = String(venueRow.id);
          workingPayload.venue_id = String(venueRow.id);
        }
      }
    }
    let lastError: { code?: string; message?: string } | null = null;

    for (let attempt = 0; attempt < 6; attempt += 1) {
      const { data, error } = await supabase
        .from('bookings')
        .upsert(workingPayload, { onConflict: 'pass_code' })
        .select('id, pass_code, qr_token')
        .maybeSingle();

      if (!error) {
        return NextResponse.json({ ok: true, booking: data ?? null });
      }

      lastError = error;
      const missingMatch = String(error.message || '').match(
        /Could not find the '([^']+)' column/i
      );
      if (error.code === 'PGRST204' && missingMatch?.[1]) {
        delete workingPayload[missingMatch[1]];
        continue;
      }
      break;
    }

    console.error('[guest-web/api/bookings] Supabase bookings upsert error:', lastError);
    return NextResponse.json(
      { ok: false, error: lastError?.message || 'Failed to insert booking.' },
      { status: 500 }
    );
  } catch (err) {
    console.error('[guest-web/api/bookings] Unexpected error:', err);
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Booking API failed.' },
      { status: 500 }
    );
  }
}
