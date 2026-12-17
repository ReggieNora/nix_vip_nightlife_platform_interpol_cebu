import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NextResponse } from 'next/server';
import {
  createDefaultVenueShiftState,
  createNixSupabaseAdminClient,
  createNixSupabaseClient,
  isNixDemoMode,
  normalizeVenueShiftRow,
  type VenueShiftState,
} from '@nix/database';

export const dynamic = 'force-dynamic';

const SHIFT_BRIDGE_PATH = path.join(os.tmpdir(), 'nix-interpol-venue-shift.json');

interface ShiftBridgeFile {
  byVenue: Record<string, VenueShiftState>;
}

async function readBridge(): Promise<ShiftBridgeFile> {
  try {
    const raw = await fs.readFile(SHIFT_BRIDGE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<ShiftBridgeFile>;
    return {
      byVenue: parsed.byVenue && typeof parsed.byVenue === 'object' ? parsed.byVenue : {},
    };
  } catch {
    return { byVenue: {} };
  }
}

async function writeBridge(data: ShiftBridgeFile): Promise<void> {
  try {
    await fs.writeFile(SHIFT_BRIDGE_PATH, JSON.stringify(data), 'utf8');
  } catch {
    // Ignore read-only filesystem errors
  }
}

function getSupabaseServerClient() {
  if (isNixDemoMode()) return null;
  return createNixSupabaseAdminClient() ?? createNixSupabaseClient();
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const venueId = (searchParams.get('venueId') || 'interpol-cebu').trim();

  const supabase = getSupabaseServerClient();
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('venue_shifts')
        .select(
          'venue_id, venue_closing_time, last_call_window_minutes, shift_status, nightly_phase, last_call_started_at, last_call_ends_at, reconciled_at, reconciled_by, updated_at'
        )
        .eq('venue_id', venueId)
        .maybeSingle();

      if (!error && data) {
        return NextResponse.json({
          ok: true,
          live: true,
          shift: normalizeVenueShiftRow(data as Record<string, unknown>, venueId),
        });
      }
    } catch {
      // Fall through to local bridge
    }
  }

  const bridge = await readBridge();
  const shift = bridge.byVenue[venueId]
    ? normalizeVenueShiftRow(bridge.byVenue[venueId], venueId)
    : createDefaultVenueShiftState(venueId);

  return NextResponse.json({ ok: true, live: false, shift });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Partial<VenueShiftState>;
    const venueId = String(body.venue_id || 'interpol-cebu').trim();
    const shift = normalizeVenueShiftRow(
      { ...body, updated_at: body.updated_at || new Date().toISOString() },
      venueId
    );

    const supabase = getSupabaseServerClient();
    if (supabase) {
      try {
        const { error } = await supabase
          .from('venue_shifts')
          .upsert(shift, { onConflict: 'venue_id' });
        if (!error) {
          const bridge = await readBridge();
          bridge.byVenue[venueId] = shift;
          await writeBridge(bridge);
          return NextResponse.json({ ok: true, live: true, shift });
        }
        console.error(
          '[api/venue-shift] Supabase upsert failed:',
          error.code,
          error.message,
          { venue_id: venueId, nightly_phase: shift.nightly_phase }
        );
      } catch {
        // Fall through to local bridge
      }
    }

    const bridge = await readBridge();
    bridge.byVenue[venueId] = shift;
    await writeBridge(bridge);
    return NextResponse.json({ ok: true, live: false, shift });
  } catch {
    return NextResponse.json({ ok: false, live: false }, { status: 200 });
  }
}
