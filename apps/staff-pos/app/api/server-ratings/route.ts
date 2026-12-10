import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NextResponse } from 'next/server';
import {
  createNixSupabaseAdminClient,
  createNixSupabaseClient,
  isNixDemoMode,
  normalizeBoothCode,
  type ServerRatingEntry,
} from '@nix/database';

export const dynamic = 'force-dynamic';

const RATINGS_FILE_PATH = path.join(os.tmpdir(), 'nix-interpol-server-ratings.json');

async function readLocalRatings(): Promise<ServerRatingEntry[]> {
  try {
    const raw = await fs.readFile(RATINGS_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ServerRatingEntry[]) : [];
  } catch {
    return [];
  }
}

async function writeLocalRatings(entries: ServerRatingEntry[]): Promise<void> {
  try {
    await fs.writeFile(RATINGS_FILE_PATH, JSON.stringify(entries.slice(0, 120)), 'utf8');
  } catch {
    // Ignore read-only filesystem
  }
}

function getSupabaseServerClient() {
  if (isNixDemoMode()) return null;
  return createNixSupabaseAdminClient() ?? createNixSupabaseClient();
}

export async function GET() {
  const local = await readLocalRatings();
  const supabase = getSupabaseServerClient();

  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('server_ratings')
        .select('id, booth_id, server_name, rating, created_at')
        .order('created_at', { ascending: false })
        .limit(100);

      if (!error && Array.isArray(data)) {
        const mapped: ServerRatingEntry[] = data.map((row, idx) => ({
          id: String(row.id || `sb-${idx}-${row.created_at || ''}`),
          booth_id: normalizeBoothCode(String(row.booth_id || 'V4')) || 'V4',
          server_name: String(row.server_name || 'Marco').trim(),
          rating: Math.max(1, Math.min(5, Number(row.rating ?? 5))),
          created_at: String(row.created_at || new Date().toISOString()),
        }));
        return NextResponse.json({
          ok: true,
          source: 'supabase',
          ratings: [...mapped, ...local],
        });
      }
    } catch {
      // Optional table not migrated yet
    }
  }

  return NextResponse.json({ ok: true, source: 'local', ratings: local });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Partial<ServerRatingEntry>;
    const boothId = normalizeBoothCode(String(body.booth_id || '')) || 'V4';
    const serverName = String(body.server_name || 'Marco').trim();
    const rating = Math.max(1, Math.min(5, Math.round(Number(body.rating ?? 5))));
    const createdAt = String(body.created_at || new Date().toISOString());

    const entry: ServerRatingEntry = {
      id: String(body.id || `rating-${Date.now()}`),
      booth_id: boothId,
      server_name: serverName,
      rating,
      created_at: createdAt,
    };

    const existing = await readLocalRatings();
    await writeLocalRatings([entry, ...existing]);

    const supabase = getSupabaseServerClient();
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
        // Optional table not migrated yet
      }
    }

    return NextResponse.json({ ok: true, persisted: 'local' });
  } catch {
    return NextResponse.json({ ok: true, persisted: 'local' });
  }
}
