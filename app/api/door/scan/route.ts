import { NextResponse } from 'next/server';
import { demoScanPass } from '@/lib/demo-server-state';
import { getVenueId, isDemoMode } from '@/lib/env';
import { getSupabaseAdminClient } from '@/lib/supabase';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const venueId = String(body.venueId || getVenueId());
    const rawCode = String(body.passCode || '').trim();
    const forceMode =
      body.forceMode === 'valid' || body.forceMode === 'duplicate' ? body.forceMode : undefined;

    // Accept either a raw INT-CEB-XXXX code or a QR JSON/URL payload containing INT-CEB-XXXX
    const codeMatch = rawCode.toUpperCase().match(/INT-CEB-\d{4}/);
    const passCode = codeMatch ? codeMatch[0] : rawCode.toUpperCase();

    if (!passCode) {
      return NextResponse.json(
        { status: 'invalid', passCode: '', message: 'Pass code is required.' },
        { status: 400 }
      );
    }

    const admin = !isDemoMode() ? getSupabaseAdminClient() : null;

    if (admin && !forceMode) {
      const { data: booking, error } = await admin
        .from('bookings')
        .select('*')
        .eq('venue_id', venueId)
        .eq('pass_code', passCode)
        .maybeSingle();

      if (error) {
        return NextResponse.json(
          { status: 'invalid', passCode, message: error.message },
          { status: 500 }
        );
      }

      if (!booking) {
        return NextResponse.json(
          {
            status: 'invalid',
            passCode,
            message: `Pass ${passCode} was not found for Interpol Cebu.`,
          },
          { status: 404 }
        );
      }

      const nextScanCount = Number(booking.scan_count ?? 0) + 1;

      if (booking.checked_in_at) {
        await admin
          .from('bookings')
          .update({ scan_count: nextScanCount })
          .eq('id', booking.id);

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
      await admin
        .from('bookings')
        .update({ checked_in_at: nowIso, scan_count: nextScanCount })
        .eq('id', booking.id);

      if (booking.table_id) {
        await admin
          .from('floorplan_tables')
          .update({ status: 'seated', updated_at: nowIso })
          .eq('id', booking.table_id);
      }

      return NextResponse.json({
        status: 'valid',
        passCode: booking.pass_code,
        tableName: booking.table_name,
        guestName: booking.guest_name,
        guestCount: booking.guest_count,
        checkedInAt: nowIso,
        scanCount: nextScanCount,
      });
    }

    // Demo mode check-in with duplicate scan detection
    const result = demoScanPass({
      passCode,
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
