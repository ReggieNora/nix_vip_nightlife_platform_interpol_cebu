import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  createNixSupabaseAdminClient,
  createNixSupabaseClient,
  isNixDemoMode,
  TABLE_PAGE_OPTIONS,
  type SharedApprovedComp,
  type TablePageKind,
  type TablePageRequest,
} from '@nix/database';

export const dynamic = 'force-dynamic';

interface LocalPilotFileState {
  pagesByVenue: Record<string, TablePageRequest[]>;
  compsByVenue: Record<string, SharedApprovedComp[]>;
}

const PILOT_FILE_PATH = path.join(os.tmpdir(), 'nix-interpol-pilot-table-pages.json');

const TABLE_PAGES_SELECT_COLUMNS =
  'id, booth_id, booth_label, staff_name, request_type, status, created_at, acknowledged_at';

async function readLocalPilotFile(): Promise<LocalPilotFileState> {
  try {
    const raw = await fs.readFile(PILOT_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LocalPilotFileState>;
    return {
      pagesByVenue:
        parsed.pagesByVenue && typeof parsed.pagesByVenue === 'object' ? parsed.pagesByVenue : {},
      compsByVenue:
        parsed.compsByVenue && typeof parsed.compsByVenue === 'object' ? parsed.compsByVenue : {},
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

function resolveKind(value: unknown): { kind: TablePageKind; label: string } {
  const raw = String(value || 'need_server').trim();
  const lower = raw.toLowerCase();
  const byKind = TABLE_PAGE_OPTIONS.find((o) => o.kind === lower);
  if (byKind) return { kind: byKind.kind, label: byKind.label };
  const byLabel = TABLE_PAGE_OPTIONS.find((o) => o.label.toLowerCase() === lower);
  if (byLabel) return { kind: byLabel.kind, label: byLabel.label };
  return { kind: 'need_server', label: raw || 'Need Server' };
}

function mapSupabaseRow(row: Record<string, unknown>, venueId = 'interpol-cebu'): TablePageRequest {
  const boothId = String(row.booth_id ?? row.table_code ?? 'V4').trim().toUpperCase() || 'V4';
  const staffName = String(row.staff_name ?? row.assigned_host ?? 'Marco').trim() || 'Marco';
  const resolved = resolveKind(row.request_type ?? row.kind);
  return {
    id: String(row.id),
    venue_id: venueId,
    table_code: boothId,
    table_label: String(row.booth_label ?? row.table_label ?? `Booth ${boothId}`),
    guest_name: 'VIP Guest',
    kind: resolved.kind,
    label: resolved.label,
    assigned_host: staffName,
    status: row.status === 'acknowledged' ? 'acknowledged' : 'pending',
    created_at: String(row.created_at || new Date().toISOString()),
    acknowledged_at: row.acknowledged_at ? String(row.acknowledged_at) : null,
    acknowledged_by: row.status === 'acknowledged' ? staffName : null,
  };
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const venueId = (searchParams.get('venueId') || 'interpol-cebu').trim();
  const local = await readLocalPilotFile();
  const approvedComps = local.compsByVenue[venueId] || [];

  const supabase = getSupabaseServerClient();
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('table_pages')
        .select(TABLE_PAGES_SELECT_COLUMNS)
        .order('created_at', { ascending: false })
        .limit(40);

      if (!error && Array.isArray(data)) {
        return NextResponse.json({
          ok: true,
          live: true,
          pages: data.map((row) => mapSupabaseRow(row as Record<string, unknown>, venueId)),
          approvedComps,
        });
      }
    } catch {
      // Fall back cleanly with HTTP 200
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
    const body = (await request.json()) as Partial<TablePageRequest> & {
      booth_id?: string;
      booth_label?: string;
      staff_name?: string;
      request_type?: string;
    };
    const venueId = String(body.venue_id || 'interpol-cebu').trim();
    const boothId = String(body.booth_id ?? body.table_code ?? 'V4').trim().toUpperCase() || 'V4';
    const boothLabel = String(body.booth_label ?? body.table_label ?? `Booth ${boothId}`);
    const staffName = String(body.staff_name ?? body.assigned_host ?? 'Marco');
    const resolved = resolveKind(body.request_type ?? body.kind);

    const page: TablePageRequest = {
      id: String(body.id || randomUUID()),
      venue_id: venueId,
      table_code: boothId,
      table_label: boothLabel,
      guest_name: String(body.guest_name || 'VIP Guest'),
      kind: resolved.kind,
      label: String(body.label || resolved.label),
      assigned_host: staffName,
      status: 'pending',
      created_at: String(body.created_at || new Date().toISOString()),
      acknowledged_at: null,
      acknowledged_by: null,
    };

    const supabase = getSupabaseServerClient();
    if (supabase) {
      try {
        const { error } = await supabase.from('table_pages').insert({
          id: page.id,
          booth_id: page.table_code,
          booth_label: page.table_label,
          staff_name: page.assigned_host,
          request_type: page.kind,
          status: page.status,
          created_at: page.created_at,
          acknowledged_at: null,
        });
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
      await supabase
        .from('table_pages')
        .delete()
        .neq('id', '00000000-0000-0000-0000-000000000000');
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
