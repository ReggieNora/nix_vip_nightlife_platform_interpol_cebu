import { NextResponse } from 'next/server';
import { demoResetServerState, demoScanPass } from '@/lib/demo-server-state';
import { getVenueId, isDemoMode } from '@/lib/env';
import { getSupabaseAdminClient, getSupabaseBrowserClient } from '@/lib/supabase';

function isMissingSchemaError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    code === '42703' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache')
  );
}

function resolveDefaultServerForTable(tableCode: string | null | undefined): string {
  const upper = String(tableCode || '').toUpperCase();
  if (upper.includes('OWNER') || upper.includes('VVIP')) return 'Marco';
  if (upper.startsWith('CT')) return 'Ken';
  return 'Elena';
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const venueId = String(body.venueId || getVenueId());
    const rawCode = String(body.passCode || '').trim();
    const requestedServer = typeof body.serverName === 'string' ? body.serverName.trim() : '';
    const forceMode =
      body.forceMode === 'valid' || body.forceMode === 'duplicate' ? body.forceMode : undefined;

    // Accept either a raw INT-CEB-XXXX code, a dynamic NIX-... qr_token, or a QR URL/JSON payload
    const codeMatch = rawCode.toUpperCase().match(/INT-CEB-\d{4}/);
    const tokenMatch = rawCode.toUpperCase().match(/NIX-[A-Z0-9-]+/);
    const passCode = codeMatch ? codeMatch[0] : rawCode.toUpperCase();
    const qrToken = tokenMatch ? tokenMatch[0] : null;

    if (!passCode) {
      return NextResponse.json(
        { status: 'invalid', passCode: '', message: 'Pass code is required.' },
        { status: 400 }
      );
    }

    const supabase = !isDemoMode()
      ? (getSupabaseAdminClient() ?? getSupabaseBrowserClient())
      : null;

    if (supabase && !forceMode) {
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

        let booking: Record<string, unknown> | null = null;
        let error: { code?: string; message?: string } | null = null;

        if (qrToken && UUID_REGEX.test(resolvedVenueUuid)) {
          const byToken = await supabase
            .from('bookings')
            .select('*')
            .eq('venue_id', resolvedVenueUuid)
            .eq('qr_token', qrToken)
            .maybeSingle();
          booking = (byToken.data as Record<string, unknown> | null) ?? null;
          error = byToken.error;
        }

        if (!booking && UUID_REGEX.test(resolvedVenueUuid)) {
          const byPass = await supabase
            .from('bookings')
            .select('*')
            .eq('venue_id', resolvedVenueUuid)
            .eq('pass_code', passCode)
            .maybeSingle();
          booking = (byPass.data as Record<string, unknown> | null) ?? null;
          error = byPass.error;
        }

        if (!error && booking) {
          const nextScanCount = Number(booking.scan_count ?? 0) + 1;
          const bookingId = String(booking.id);

          if (booking.checked_in_at) {
            await supabase
              .from('bookings')
              .update({ scan_count: nextScanCount })
              .eq('id', bookingId);

            return NextResponse.json({
              status: 'duplicate',
              passCode: booking.pass_code,
              tableName: booking.table_name,
              guestName: booking.guest_name,
              guestCount: booking.guest_count,
              checkedInAt: booking.checked_in_at,
              scanCount: nextScanCount,
              message: 'Screenshot alert — pass already checked in.',
            });
          }

          const nowIso = new Date().toISOString();
          // Resolve active server from venue_members if available
          let assignedMemberId: string | null = null;
          let memberServerName = '';
          try {
            const { data: activeServerRow } = await supabase
              .from('venue_members')
              .select('id, full_name')
              .eq('venue_id', venueId)
              .eq('role', 'server')
              .eq('active', true)
              .limit(1)
              .maybeSingle();
            if (activeServerRow) {
              assignedMemberId = String(activeServerRow.id);
              memberServerName = String(activeServerRow.full_name || '').split(' ')[0];
            }
          } catch {
            // Optional venue_members table
          }

          const resolvedServer =
            requestedServer ||
            memberServerName ||
            (typeof booking.server_name === 'string' && booking.server_name.trim()
              ? booking.server_name.trim()
              : resolveDefaultServerForTable(
                  String(booking.table_code || booking.table_name || '')
                ));

          const extendedUpdate = await supabase
            .from('bookings')
            .update({
              status: 'checked_in',
              checked_in_at: nowIso,
              scan_count: nextScanCount,
              assigned_server_id: assignedMemberId,
              server_name: resolvedServer,
              welcome_acknowledged: false,
            })
            .eq('id', bookingId);

          if (extendedUpdate.error) {
            await supabase
              .from('bookings')
              .update({ checked_in_at: nowIso, scan_count: nextScanCount })
              .eq('id', bookingId);
          }

          if (booking.table_id) {
            await supabase
              .from('floorplan_tables')
              .update({ status: 'seated', updated_at: nowIso })
              .eq('id', booking.table_id);
          } else if (booking.table_code && booking.event_night_slug) {
            await supabase
              .from('floorplan_tables')
              .update({ status: 'seated', updated_at: nowIso })
              .eq('venue_id', venueId)
              .eq('event_night_slug', booking.event_night_slug)
              .eq('code', booking.table_code);
          }

          return NextResponse.json({
            status: 'valid',
            passCode: booking.pass_code,
            tableName: booking.table_name,
            guestName: booking.guest_name,
            guestCount: booking.guest_count,
            checkedInAt: nowIso,
            serverName: resolvedServer,
            welcomeAcknowledged: false,
            scanCount: nextScanCount,
          });
        }

        // If `bookings` row was not present (e.g., demo/local booking) but `floorplan_tables` exists,
        // still mark the booth seated in Supabase so check-in syncs cleanly across devices.
        if ((!error || isMissingSchemaError(error)) && body.fallbackBooking?.tableId) {
          const nowIso = new Date().toISOString();
          await supabase
            .from('floorplan_tables')
            .update({
              status: 'seated',
              guest_name: body.fallbackBooking.guestName || 'VIP Guest',
              updated_at: nowIso,
            })
            .eq('venue_id', venueId)
            .eq('event_night_slug', body.fallbackBooking.eventNightSlug || 'sat-5')
            .eq('code', body.fallbackBooking.tableId);
        }
      } catch {
        // Optional Supabase tables unavailable — fall back cleanly to demo/pilot check-in
      }
    }

    // Demo / pilot check-in with duplicate scan detection
    const result = demoScanPass({
      passCode,
      serverName: requestedServer || null,
      fallbackBooking: body.fallbackBooking ?? null,
      forceMode,
    });

    const httpStatus = result.status === 'invalid' ? 404 : 200;
    return NextResponse.json(result, { status: httpStatus });
  } catch (err) {
    return NextResponse.json(
      {
        status: 'invalid',
        passCode: '',
        message: err instanceof Error ? err.message : 'Scan verification failed.',
      },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  demoResetServerState();

  const supabase = !isDemoMode()
    ? (getSupabaseAdminClient() ?? getSupabaseBrowserClient())
    : null;

  if (supabase) {
    const { searchParams } = new URL(request.url);
    const venueId = (searchParams.get('venueId') || getVenueId()).trim();
    const passCode = (searchParams.get('passCode') || '').trim().toUpperCase();

    try {
      if (passCode) {
        await supabase
          .from('bookings')
          .update({ checked_in_at: null, scan_count: 0 })
          .eq('venue_id', venueId)
          .eq('pass_code', passCode);
      } else {
        await supabase
          .from('bookings')
          .update({ checked_in_at: null, scan_count: 0 })
          .eq('venue_id', venueId)
          .not('checked_in_at', 'is', null);
      }
    } catch {
      // Optional table unavailable — ignore
    }
  }

  return NextResponse.json({ ok: true });
}
