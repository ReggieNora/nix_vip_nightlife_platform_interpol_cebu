import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { isDemoMode } from '@/lib/env';
import { getSupabaseAdminClient, getSupabaseBrowserClient } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

interface LocalRatingEntry {
  id: string;
  booth_id: string;
  server_name: string;
  rating: number;
  created_at: string;
}

const RATINGS_FILE_PATH = path.join(os.tmpdir(), 'nix-interpol-server-ratings.json');

async function readLocalRatings(): Promise<LocalRatingEntry[]> {
  try {
    const raw = await fs.readFile(RATINGS_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocalRatingEntry[]) : [];
  } catch {
    return [];
  }
}

async function writeLocalRatings(entries: LocalRatingEntry[]): Promise<void> {
  try {
    await fs.writeFile(RATINGS_FILE_PATH, JSON.stringify(entries.slice(0, 120)), 'utf8');
  } catch {
    // Ignore read-only filesystem
  }
}

export async function GET() {
  const local = await readLocalRatings();
  const supabase = !isDemoMode()
    ? (getSupabaseAdminClient() ?? getSupabaseBrowserClient())
    : null;

  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('server_ratings')
        .select('id, booth_id, server_name, rating, created_at')
        .order('created_at', { ascending: false })
        .limit(100);

      if (!error && Array.isArray(data)) {
        const mapped: LocalRatingEntry[] = data.map((row, idx) => ({
          id: String(row.id || `sb-${idx}-${row.created_at || ''}`),
          booth_id: String(row.booth_id || 'V4').trim().toUpperCase(),
          server_name: String(row.server_name || 'Marco').trim(),
          rating: Math.max(1, Math.min(5, Number(row.rating ?? 5))),
          created_at: String(row.created_at || new Date().toISOString()),
        }));
        return NextResponse.json({ ok: true, source: 'supabase', ratings: [...mapped, ...local] });
      }
    } catch {
      // Optional table not provisioned yet
    }
  }

  return NextResponse.json({ ok: true, source: 'local', ratings: local });
}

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

    const entry: LocalRatingEntry = {
      id: String(body.id || `rating-${Date.now()}`),
      booth_id: boothId,
      server_name: serverName,
      rating,
      created_at: createdAt,
    };
    const existing = await readLocalRatings();
    await writeLocalRatings([entry, ...existing]);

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
