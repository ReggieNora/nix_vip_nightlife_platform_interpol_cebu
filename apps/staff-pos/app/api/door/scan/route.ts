import { NextResponse } from 'next/server';
import { createNixSupabaseAdminClient, createNixSupabaseClient } from '@nix/database';

export const dynamic = 'force-dynamic';

function extractBookingLookup(rawInput: string): {
  rawUpper: string;
  passCode: string;
  qrToken: string | null;
  uuidId: string | null;
} {
  let candidate = rawInput.trim();

  // Support JSON QR payloads like {"passCode":"INT-CEB-1234","qrToken":"NIX-..."}
  if (candidate.startsWith('{')) {
    try {
      const parsed = JSON.parse(candidate) as Record<string, unknown>;
      candidate = String(
        parsed.qrToken || parsed.qr_token || parsed.passCode || parsed.pass_code || parsed.id || candidate
      ).trim();
    } catch {
      // Fall through to string parsing
    }
  }

  // Support URL QR payloads like https://.../pass?code=INT-CEB-1234&token=NIX-...
  if (/^https?:\/\//i.test(candidate)) {
    try {
      const u = new URL(candidate);
      const tokenParam = u.searchParams.get('token') || u.searchParams.get('qr_token');
      const codeParam =
        u.searchParams.get('pass') || u.searchParams.get('code') || u.searchParams.get('passCode');
      if (tokenParam) candidate = tokenParam.trim();
      else if (codeParam) candidate = codeParam.trim();
    } catch {
      // Ignore URL parse errors
    }
  }

  const rawUpper = candidate.toUpperCase();
  const codeMatch = rawUpper.match(/INT-CEB-\d{4}/);
  const tokenMatch = rawUpper.match(/NIX-[A-Z0-9-]+/);
  const uuidMatch = candidate.match(
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i
  );

  return {
    rawUpper,
    passCode: codeMatch ? codeMatch[0] : rawUpper,
    qrToken: tokenMatch ? tokenMatch[0] : null,
    uuidId: uuidMatch ? uuidMatch[0] : null,
  };
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      venueId?: string;
      code?: string;
      passCode?: string;
    };
    const rawVenueId = String(body.venueId || 'interpol-cebu').trim();
    const rawCode = String(body.code || body.passCode || '').trim();

    if (!rawCode) {
      return NextResponse.json({
        status: 'invalid',
        passCode: '',
        message: 'Enter or scan a booking code or QR pass.',
      });
    }

    const { rawUpper, passCode, qrToken, uuidId } = extractBookingLookup(rawCode);
    const supabase = createNixSupabaseAdminClient() ?? createNixSupabaseClient();

    if (!supabase) {
      return NextResponse.json({
        status: 'invalid',
        passCode,
        message: 'Supabase client unavailable for booking verification.',
      });
    }

    const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    let venueId = rawVenueId;
    if (!UUID_REGEX.test(rawVenueId)) {
      const { data: venueRow } = await supabase
        .from('venues')
        .select('id')
        .eq('slug', rawVenueId)
        .maybeSingle();
      if (venueRow?.id) {
        venueId = String(venueRow.id);
      }
    }

    if (!UUID_REGEX.test(venueId)) {
      return NextResponse.json({
        status: 'invalid',
        passCode: passCode || rawUpper,
        message: `Venue "${rawVenueId}" could not be resolved.`,
      });
    }

    let booking: Record<string, unknown> | null = null;
    let queryError: { code?: string; message?: string } | null = null;

    // 1. Try qr_token match scoped to venueId
    if (qrToken) {
      const byToken = await supabase
        .from('bookings')
        .select('*')
        .eq('venue_id', venueId)
        .eq('qr_token', qrToken)
        .maybeSingle();
      if (!byToken.error && byToken.data) {
        booking = byToken.data as Record<string, unknown>;
      } else if (byToken.error) {
        queryError = byToken.error;
      }
    }

    // 2. Try pass_code match scoped to venueId
    if (!booking && passCode) {
      const byPass = await supabase
        .from('bookings')
        .select('*')
        .eq('venue_id', venueId)
        .ilike('pass_code', passCode)
        .maybeSingle();
      if (!byPass.error && byPass.data) {
        booking = byPass.data as Record<string, unknown>;
      } else if (byPass.error) {
        queryError = byPass.error;
      }
    }

    // 3. Try UUID id match scoped to venueId
    if (!booking && uuidId) {
      const byId = await supabase
        .from('bookings')
        .select('*')
        .eq('venue_id', venueId)
        .eq('id', uuidId)
        .maybeSingle();
      if (!byId.error && byId.data) {
        booking = byId.data as Record<string, unknown>;
      } else if (byId.error) {
        queryError = byId.error;
      }
    }

    if (!booking) {
      if (queryError) {
        console.debug('[staff-pos/api/door/scan] booking lookup error:', {
          venueId,
          rawUpper,
          code: queryError.code,
          message: queryError.message,
        });
      }
      return NextResponse.json({
        status: 'invalid',
        passCode: passCode || rawUpper,
        message: `Booking "${passCode || rawUpper}" not found for this venue.`,
      });
    }

    const bookingId = String(booking.id);
    const nextScanCount = Number(booking.scan_count ?? 0) + 1;
    const isAlreadyCheckedIn = Boolean(
      booking.checked_in_at ||
        booking.status === 'checked_in' ||
        booking.status === 'seated'
    );

    if (isAlreadyCheckedIn) {
      try {
        await supabase
          .from('bookings')
          .update({ scan_count: nextScanCount })
          .eq('id', bookingId)
          .eq('venue_id', venueId);
      } catch {
        // Optional scan_count column
      }

      return NextResponse.json({
        status: 'duplicate',
        passCode: String(booking.pass_code || passCode),
        tableCode: String(booking.table_code || ''),
        tableName: String(booking.table_name || booking.table_code || 'VIP Table'),
        guestName: String(booking.guest_name || 'VIP Guest'),
        guestCount: Number(booking.guest_count ?? 0),
        checkedInAt: booking.checked_in_at ? String(booking.checked_in_at) : null,
        scanCount: nextScanCount,
        message: 'Already checked in earlier.',
      });
    }

    const nowIso = new Date().toISOString();
    const { error: updateErr } = await supabase
      .from('bookings')
      .update({
        status: 'checked_in',
        checked_in_at: nowIso,
        server_scanned_at: nowIso,
        scan_count: nextScanCount,
      })
      .eq('id', bookingId)
      .eq('venue_id', venueId);

    if (updateErr) {
      // Retry minimal update in case scan_count / server_scanned_at columns are absent
      await supabase
        .from('bookings')
        .update({
          status: 'checked_in',
          checked_in_at: nowIso,
        })
        .eq('id', bookingId)
        .eq('venue_id', venueId);
    }

    // Best-effort mark matching floorplan table as seated
    const tableCode = String(booking.table_code || '').trim();
    const eventNightSlug = String(booking.event_night_slug || '').trim();
    if (tableCode) {
      try {
        let tableQuery = supabase
          .from('floorplan_tables')
          .update({ status: 'seated' })
          .eq('venue_id', venueId)
          .eq('code', tableCode);
        if (eventNightSlug) {
          tableQuery = tableQuery.eq('event_night_slug', eventNightSlug);
        }
        await tableQuery;
      } catch {
        // Ignore if floorplan_tables isn't provisioned
      }
    }

    return NextResponse.json({
      status: 'valid',
      passCode: String(booking.pass_code || passCode),
      tableCode,
      tableName: String(booking.table_name || tableCode || 'VIP Table'),
      guestName: String(booking.guest_name || 'VIP Guest'),
      guestCount: Number(booking.guest_count ?? 0),
      checkedInAt: nowIso,
      scanCount: nextScanCount,
      message: 'Guest checked in.',
    });
  } catch (err) {
    return NextResponse.json(
      {
        status: 'invalid',
        passCode: '',
        message: err instanceof Error ? err.message : 'QR verification failed.',
      },
      { status: 500 }
    );
  }
}
