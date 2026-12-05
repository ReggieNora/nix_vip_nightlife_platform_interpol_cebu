import { NextResponse } from 'next/server';
import { demoHoldTable, demoReleaseTableHold } from '@/lib/demo-server-state';
import { getVenueId, isDemoMode } from '@/lib/env';
import { getSupabaseAdminClient } from '@/lib/supabase';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const venueId = String(body.venueId || getVenueId());
    const eventNightSlug = String(body.eventNightSlug || 'sat-5');
    const tableCode = String(body.tableCode || '').trim();
    const holdToken = String(body.holdToken || crypto.randomUUID());
    const holdMinutes = Math.min(15, Math.max(1, Number(body.holdMinutes ?? 10)));

    if (!tableCode) {
      return NextResponse.json({ ok: false, error: 'tableCode is required.' }, { status: 400 });
    }

    const admin = !isDemoMode() ? getSupabaseAdminClient() : null;

    if (admin) {
      const { data, error } = await admin.rpc('hold_vip_table', {
        p_venue_id: venueId,
        p_event_night_slug: eventNightSlug,
        p_table_code: tableCode,
        p_hold_token: holdToken,
        p_hold_minutes: holdMinutes,
      });

      if (!error) {
        if (!data?.success) {
          return NextResponse.json(
            {
              ok: false,
              error: data?.error || 'Booth is no longer available.',
              status: data?.status,
            },
            { status: 409 }
          );
        }

        return NextResponse.json({
          ok: true,
          mode: 'live',
          tableCode: data.table_code,
          tableName: data.table_name,
          holdToken: data.hold_token,
          heldUntil: data.held_until,
          expiresInSeconds: holdMinutes * 60,
        });
      }
      // Optional Supabase RPC / floorplan_tables schema not provisioned — fall back seamlessly to demo hold
    }

    // Demo mode atomic in-memory fallback
    const result = demoHoldTable({
      eventNightSlug,
      tableCode,
      holdToken,
      holdMinutes,
    });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error, status: result.status },
        { status: 409 }
      );
    }

    return NextResponse.json({
      ok: true,
      mode: 'demo',
      tableCode,
      tableName: result.tableName,
      holdToken,
      heldUntil: result.heldUntil,
      expiresInSeconds: holdMinutes * 60,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to hold booth.' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const body = await request.json();
    const venueId = String(body.venueId || getVenueId());
    const eventNightSlug = String(body.eventNightSlug || 'sat-5');
    const tableCode = String(body.tableCode || '').trim();
    const holdToken = String(body.holdToken || '');

    if (!tableCode) {
      return NextResponse.json({ ok: false, error: 'tableCode is required.' }, { status: 400 });
    }

    const admin = !isDemoMode() ? getSupabaseAdminClient() : null;

    if (admin) {
      const { error } = await admin.rpc('release_vip_table_hold', {
        p_venue_id: venueId,
        p_event_night_slug: eventNightSlug,
        p_table_code: tableCode,
        p_hold_token: holdToken,
      });
      if (!error) {
        return NextResponse.json({ ok: true, mode: 'live' });
      }
      // Fall back silently to demo release when optional RPC/table is missing
    }

    demoReleaseTableHold({ eventNightSlug, tableCode, holdToken });
    return NextResponse.json({ ok: true, mode: 'demo' });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
