import { NextResponse } from 'next/server';
import { createNixSupabaseAdminClient, createNixSupabaseClient } from '@nix/database';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      venueId?: string;
      tableCode?: string;
      passCode?: string | null;
      serverName?: string;
    };
    const venueId = (body.venueId || 'interpol-cebu').trim();
    const rawPass = (body.passCode || '').trim();
    const codeMatch = rawPass.toUpperCase().match(/INT-CEB-\d{4}/);
    const passCode = codeMatch ? codeMatch[0] : rawPass.toUpperCase();
    const tableCode = (body.tableCode || '').trim();
    const serverName = (body.serverName || 'Marco').trim();
    const nowIso = new Date().toISOString();

    const supabase = createNixSupabaseAdminClient() ?? createNixSupabaseClient();
    if (supabase) {
      try {
        const updatePayload: Record<string, unknown> = {
          server_name: serverName,
          server_scanned_at: nowIso,
          welcome_acknowledged: true,
        };
        if (passCode) {
          await supabase
            .from('bookings')
            .update(updatePayload)
            .eq('venue_id', venueId)
            .eq('pass_code', passCode);
        } else if (tableCode) {
          await supabase
            .from('bookings')
            .update(updatePayload)
            .eq('venue_id', venueId)
            .ilike('table_code', tableCode);
        }
      } catch (dbErr) {
        console.warn('[staff-pos/api/table-session/greet] supabase warning:', dbErr);
      }
    }

    return NextResponse.json({
      ok: true,
      passCode: passCode || null,
      tableCode: tableCode || null,
      serverName,
      serverScannedAt: nowIso,
      welcomeAcknowledged: true,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to record table greeting scan';
    console.error('[staff-pos/api/table-session/greet] error:', message);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
