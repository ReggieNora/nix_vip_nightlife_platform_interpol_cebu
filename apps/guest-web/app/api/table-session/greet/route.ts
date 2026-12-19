import { NextResponse } from 'next/server';
import { createNixSupabaseAdminClient, createNixSupabaseClient } from '@nix/database';
import { demoGreetTable } from '@/lib/demo-server-state';
import { getVenueId } from '@/lib/env';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      venueId?: string;
      tableCode?: string;
      passCode?: string | null;
      serverName?: string;
    };
    const venueId = (body.venueId || getVenueId()).trim();
    const rawPass = (body.passCode || '').trim();
    const codeMatch = rawPass.toUpperCase().match(/INT-CEB-\d{4}/);
    const tokenMatch = rawPass.toUpperCase().match(/NIX-[A-Z0-9-]+/);
    const passCode = codeMatch ? codeMatch[0] : rawPass.toUpperCase();
    const qrToken = tokenMatch ? tokenMatch[0] : null;
    const tableCode = (body.tableCode || '').trim();
    const serverName = (body.serverName || 'Marco').trim();
    const nowIso = new Date().toISOString();

    const supabase = createNixSupabaseAdminClient() ?? createNixSupabaseClient();
    if (supabase) {
      try {
        const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        let resolvedVenueUuid = venueId;
        if (!UUID_REGEX.test(venueId)) {
          const { data: venueRow } = await supabase
            .from('venues')
            .select('id')
            .eq('slug', venueId)
            .maybeSingle();
          if (venueRow?.id) resolvedVenueUuid = String(venueRow.id);
        }
        if (UUID_REGEX.test(resolvedVenueUuid)) {
          const updatePayload: Record<string, unknown> = {
            status: 'seated',
            seated_at: nowIso,
            server_name: serverName,
            server_scanned_at: nowIso,
            welcome_acknowledged: true,
          };
          if (qrToken) {
            await supabase
              .from('bookings')
              .update(updatePayload)
              .eq('venue_id', resolvedVenueUuid)
              .eq('qr_token', qrToken);
          } else if (passCode) {
            await supabase
              .from('bookings')
              .update(updatePayload)
              .eq('venue_id', resolvedVenueUuid)
              .eq('pass_code', passCode);
          } else if (tableCode) {
            await supabase
              .from('bookings')
              .update(updatePayload)
              .eq('venue_id', resolvedVenueUuid)
              .ilike('table_code', tableCode);
          }
        }
      } catch (dbErr) {
        console.warn('[guest-web/api/table-session/greet] supabase warning:', dbErr);
      }
    }

    const demoResult = demoGreetTable({
      passCode: passCode || null,
      tableCode: tableCode || null,
      serverName,
    });

    return NextResponse.json({
      ok: true,
      passCode: demoResult.passCode || passCode || null,
      tableCode: demoResult.tableCode || tableCode || null,
      serverName: demoResult.serverName,
      serverScannedAt: nowIso,
      welcomeAcknowledged: true,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to record table greeting scan';
    console.error('[guest-web/api/table-session/greet] error:', message);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
