import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NextResponse } from 'next/server';
import {
  createNixSupabaseAdminClient,
  createNixSupabaseClient,
  isNixDemoMode,
  normalizeBoothCode,
} from '@nix/database';

export const dynamic = 'force-dynamic';

const ASSIGNMENTS_FILE_PATH = path.join(os.tmpdir(), 'nix-interpol-floor-assignments.json');

async function readLocalFile(): Promise<Record<string, Record<string, string>>> {
  try {
    const raw = await fs.readFile(ASSIGNMENTS_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, Record<string, string>>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

async function writeLocalFile(data: Record<string, Record<string, string>>): Promise<void> {
  try {
    await fs.writeFile(ASSIGNMENTS_FILE_PATH, JSON.stringify(data), 'utf8');
  } catch {
    // Ignore read-only serverless filesystem
  }
}

function getSupabaseServerClient() {
  if (isNixDemoMode()) return null;
  return createNixSupabaseAdminClient() ?? createNixSupabaseClient();
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const venueId = searchParams.get('venueId') || 'interpol-cebu';

  const supabase = getSupabaseServerClient();
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('booth_assignments')
        .select('booth_id, server_key')
        .eq('venue_id', venueId);

      if (!error && Array.isArray(data) && data.length > 0) {
        const mapped: Record<string, string> = {};
        for (const row of data) {
          const code = normalizeBoothCode(String(row.booth_id || ''));
          if (code && row.server_key) {
            mapped[code] = String(row.server_key);
          }
        }
        return NextResponse.json({ ok: true, source: 'supabase', assignments: mapped });
      }
    } catch {
      // Optional table not migrated yet — fall back silently
    }
  }

  const all = await readLocalFile();
  return NextResponse.json({
    ok: true,
    source: 'local',
    assignments: all[venueId] ?? null,
  });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      venueId?: string;
      assignments?: Record<string, string>;
    };
    const venueId = String(body.venueId || 'interpol-cebu');
    const incoming = body.assignments && typeof body.assignments === 'object' ? body.assignments : {};
    const sanitized: Record<string, string> = {};
    for (const [k, v] of Object.entries(incoming)) {
      const code = normalizeBoothCode(k);
      if (code && v) {
        sanitized[code] = String(v).trim().toLowerCase();
      }
    }

    const all = await readLocalFile();
    all[venueId] = sanitized;
    await writeLocalFile(all);

    const supabase = getSupabaseServerClient();
    if (supabase && Object.keys(sanitized).length > 0) {
      try {
        const nowIso = new Date().toISOString();
        const rows = Object.entries(sanitized).map(([booth_id, server_key]) => ({
          venue_id: venueId,
          booth_id,
          server_key,
          updated_at: nowIso,
        }));
        const { error } = await supabase
          .from('booth_assignments')
          .upsert(rows, { onConflict: 'venue_id,booth_id' });
        if (!error) {
          return NextResponse.json({ ok: true, persisted: 'supabase', assignments: sanitized });
        }
      } catch {
        // Optional table not migrated yet
      }
    }

    return NextResponse.json({ ok: true, persisted: 'local', assignments: sanitized });
  } catch {
    return NextResponse.json({ ok: true, persisted: 'local', assignments: {} });
  }
}
