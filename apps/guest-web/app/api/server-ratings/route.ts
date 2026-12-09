import { NextResponse } from 'next/server';
import { isDemoMode } from '@/lib/env';
import { getSupabaseAdminClient, getSupabaseBrowserClient } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const boothId = String(body.booth_id || '').trim().toUpperCase();
    const serverName = String(body.server_name || 'Marco').trim();
    const rating = Math.max(1, Math.min(5, Math.round(Number(body.rating ?? 5))));
    const createdAt = String(body.created_at || new Date().toISOString());

    if (!boothId) {
      return NextResponse.json({ ok: true, persisted: 'local' });
    }

    const supabase = !isDemoMode()
      ? (getSupabaseAdminClient() ?? getSupabaseBrowserClient())
      : null;

    if (supabase) {
      try {
        const { error } = await supabase.from('server_ratings').insert({
          booth_id: boothId,
          server_name: serverName,
          rating,
          created_at: createdAt,
        });
        if (!error) {
          return NextResponse.json({ ok: true, persisted: 'supabase' });
        }
      } catch {
        // Optional `server_ratings` table not provisioned yet — fall back cleanly
      }
    }

    return NextResponse.json({ ok: true, persisted: 'local' });
  } catch {
    return NextResponse.json({ ok: true, persisted: 'local' });
  }
}
