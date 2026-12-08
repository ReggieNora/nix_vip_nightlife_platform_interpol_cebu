import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NextResponse } from 'next/server';
import {
  createNixSupabaseAdminClient,
  createNixSupabaseClient,
  isNixDemoMode,
  type SharedApprovedComp,
  type TablePageRequest,
} from '@nix/database';

export const dynamic = 'force-dynamic';

interface LocalPilotFileState {
  pagesByVenue: Record<string, TablePageRequest[]>;
  compsByVenue: Record<string, SharedApprovedComp[]>;
}

const PILOT_FILE_PATH = path.join(os.tmpdir(), 'nix-interpol-pilot-table-pages.json');

async function readLocalPilotFile(): Promise<LocalPilotFileState> {
  try {
    const raw = await fs.readFile(PILOT_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LocalPilotFileState>;
    return {
      pagesByVenue: parsed.pagesByVenue && typeof parsed.pagesByVenue === 'object' ? parsed.pagesByVenue : {},
      compsByVenue: parsed.compsByVenue && typeof parsed.compsByVenue === 'object' ? parsed.compsByVenue : {},
    };
  } catch {
    return { pagesByVenue: {}, compsByVenue: {} };
  }
}

async function writeLocalPilotFile(state: LocalPilotFileState): Promise<void> {
  try {
    await fs.writeFile(PILOT_FILE_PATH, JSON.stringify(state), 'utf8');
  } catch {
    // Ignore read-only filesystem errors in serverless environments
  }
}

function getSupabaseServerClient() {
  if (isNixDemoMode()) return null;
  return createNixSupabaseAdminClient() ?? createNixSupabaseClient();
}

function mapSupabaseRow(row: Record<string, unknown>): TablePageRequest {
  return {
    id: String(row.id),
    venue_id: String(row.venue_id || 'interpol-cebu'),
    table_code: String(row.table_code || 'V4'),
    table_label: String(row.table_label || `Booth ${String(row.table_code || 'V4')}`),
    guest_name: String(row.guest_name || 'VIP Guest'),
    kind: (row.kind as TablePageRequest['kind']) || 'need_server',
    label: String(row.label || 'Need Server'),
    assigned_host: String(row.assigned_host || 'Marco'),
    status: row.status === 'acknowledged' ? 'acknowledged' : 'pending',
    created_at: String(row.created_at || new Date().toISOString()),
    acknowledged_at: row.acknowledged_at ? String(row.acknowledged_at) : null,
    acknowledged_by: row.acknowledged_by ? String(row.acknowledged_by) : null,
  };
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const venueId = (searchParams.get('venueId') || 'interpol-cebu').trim();
  const local = await readLocalPilotFile();
  const approvedComps = local.compsByVenue[venueId] || [];

  const supabase = getSupabaseServerClient();
  if (supabase) {
    let liveComps = approvedComps;
    try {
      const { data: compRows, error: compErr } = await supabase
        .from('table_comps')
        .select('*')
        .eq('venue_id', venueId)
        .order('created_at', { ascending: false })
        .limit(50);
      if (!compErr && Array.isArray(compRows)) {
        liveComps = compRows.map((row) => {
          const r = row as Record<string, unknown>;
          return {
            id: String(r.id),
            tableCode: String(r.table_code || 'V4'),
            offerSummary: String(r.offer_summary || 'Approved Comp'),
            reason: String(r.reason || 'VIP Comp'),
            discountAmountPhp: Number(r.discount_amount_php || 0) || 0,
            resolvedAt: r.resolved_at ? String(r.resolved_at) : null,
          };
        });
      }
    } catch {
      // Optional `table_comps` table not migrated yet
    }

    try {
      const { data, error } = await supabase
        .from('table_pages')
        .select('*')
        .eq('venue_id', venueId)
        .order('created_at', { ascending: false })
        .limit(40);

      if (!error && Array.isArray(data)) {
        return NextResponse.json({
          ok: true,
          live: true,
          pages: data.map((row) => mapSupabaseRow(row as Record<string, unknown>)),
          approvedComps: liveComps,
        });
      }
    } catch {
      // Optional `table_pages` table not migrated yet — fall back silently with HTTP 200
    }
  }

  return NextResponse.json({
    ok: true,
    live: false,
    pages: local.pagesByVenue[venueId] || [],
    approvedComps,
  });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Partial<TablePageRequest>;
    const venueId = String(body.venue_id || 'interpol-cebu').trim();

    const page: TablePageRequest = {
      id: String(body.id || `page-${Date.now()}`),
      venue_id: venueId,
      table_code: String(body.table_code || 'V4'),
      table_label: String(body.table_label || `Booth ${String(body.table_code || 'V4')}`),
      guest_name: String(body.guest_name || 'VIP Guest'),
      kind: (body.kind as TablePageRequest['kind']) || 'need_server',
      label: String(body.label || 'Need Server'),
      assigned_host: String(body.assigned_host || 'Marco'),
      status: 'pending',
      created_at: String(body.created_at || new Date().toISOString()),
      acknowledged_at: null,
      acknowledged_by: null,
    };

    const supabase = getSupabaseServerClient();
    if (supabase) {
      try {
        const { error } = await supabase.from('table_pages').upsert(page, { onConflict: 'id' });
        if (!error) {
          return NextResponse.json({ ok: true, live: true, page });
        }
      } catch {
        // Fall through to local demo fallback
      }
    }

    const local = await readLocalPilotFile();
    const existing = local.pagesByVenue[venueId] || [];
    local.pagesByVenue[venueId] = [page, ...existing.filter((p) => p.id !== page.id)].slice(0, 40);
    await writeLocalPilotFile(local);

    return NextResponse.json({ ok: true, live: false, page });
  } catch {
    return NextResponse.json({ ok: false, live: false }, { status: 200 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as {
      venueId?: string;
      id?: string;
      acknowledgedBy?: string;
      acknowledgedAt?: string;
    };
    const venueId = String(body.venueId || 'interpol-cebu').trim();
    const pageId = String(body.id || '').trim();
    const acknowledgedBy = String(body.acknowledgedBy || 'Server').trim();
    const acknowledgedAt = String(body.acknowledgedAt || new Date().toISOString());

    if (!pageId) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }

    const supabase = getSupabaseServerClient();
    if (supabase) {
      try {
        const { error } = await supabase
          .from('table_pages')
          .update({
            status: 'acknowledged',
            acknowledged_by: acknowledgedBy,
            acknowledged_at: acknowledgedAt,
          })
          .eq('id', pageId);

        if (!error) {
          return NextResponse.json({ ok: true, live: true });
        }
      } catch {
        // Fall through to local fallback
      }
    }

    const local = await readLocalPilotFile();
    const existing = local.pagesByVenue[venueId] || [];
    local.pagesByVenue[venueId] = existing.map((p) =>
      p.id === pageId
        ? {
            ...p,
            status: 'acknowledged',
            acknowledged_by: acknowledgedBy,
            acknowledged_at: acknowledgedAt,
          }
        : p
    );
    await writeLocalPilotFile(local);

    return NextResponse.json({ ok: true, live: false });
  } catch {
    return NextResponse.json({ ok: false, live: false }, { status: 200 });
  }
}

export async function PUT(request: Request) {
  try {
    const body = (await request.json()) as {
      venueId?: string;
      approvedComps?: SharedApprovedComp[];
    };
    const venueId = String(body.venueId || 'interpol-cebu').trim();
    const comps = Array.isArray(body.approvedComps) ? body.approvedComps : [];

    const supabase = getSupabaseServerClient();
    if (supabase && comps.length > 0) {
      try {
        const rows = comps.map((c) => ({
          id: c.id,
          venue_id: venueId,
          table_code: c.tableCode,
          offer_summary: c.offerSummary,
          reason: c.reason,
          discount_amount_php: c.discountAmountPhp,
          resolved_at: c.resolvedAt || new Date().toISOString(),
        }));
        const { error } = await supabase.from('table_comps').upsert(rows, { onConflict: 'id' });
        if (!error) {
          return NextResponse.json({ ok: true, live: true });
        }
      } catch {
        // Fall through to local file fallback
      }
    }

    const local = await readLocalPilotFile();
    local.compsByVenue[venueId] = comps;
    await writeLocalPilotFile(local);

    return NextResponse.json({ ok: true, live: false });
  } catch {
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}

export async function DELETE(request: Request) {
  const { searchParams } = new URL(request.url);
  const venueId = (searchParams.get('venueId') || 'interpol-cebu').trim();

  const supabase = getSupabaseServerClient();
  if (supabase) {
    try {
      await supabase.from('table_pages').delete().eq('venue_id', venueId);
    } catch {
      // Ignore if table not provisioned
    }
    try {
      await supabase.from('table_comps').delete().eq('venue_id', venueId);
    } catch {
      // Ignore if table not provisioned
    }
  }

  const local = await readLocalPilotFile();
  local.pagesByVenue[venueId] = [];
  local.compsByVenue[venueId] = [];
  await writeLocalPilotFile(local);

  return NextResponse.json({ ok: true });
}
