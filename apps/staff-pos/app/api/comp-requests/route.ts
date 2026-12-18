import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { createNixSupabaseAdminClient, createNixSupabaseClient } from '@nix/database';
import type { CompDiscountRequest } from '@/components/compRequests';

export const dynamic = 'force-dynamic';

const BRIDGE_FILE_PATH = path.join(os.tmpdir(), 'nix-comp-requests-bridge.json');

interface BridgeStore {
  byVenue: Record<string, CompDiscountRequest[]>;
}

async function readBridge(): Promise<BridgeStore> {
  try {
    const raw = await fs.readFile(BRIDGE_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<BridgeStore>;
    return {
      byVenue: parsed.byVenue && typeof parsed.byVenue === 'object' ? parsed.byVenue : {},
    };
  } catch {
    return { byVenue: {} };
  }
}

async function writeBridge(store: BridgeStore): Promise<void> {
  try {
    await fs.writeFile(BRIDGE_FILE_PATH, JSON.stringify(store), 'utf8');
  } catch {
    // Ignore read-only fs in serverless
  }
}

function mapRowToCompRequest(row: Record<string, unknown>): CompDiscountRequest {
  return {
    id: String(row.id),
    tableCode: String(row.table_code || ''),
    tableName: String(row.table_name || row.table_code || ''),
    guestName: String(row.guest_name || 'VIP Guest'),
    kind: (row.kind as CompDiscountRequest['kind']) || 'item_comp',
    itemSkuId: row.item_sku_id ? String(row.item_sku_id) : undefined,
    itemName: row.item_name ? String(row.item_name) : undefined,
    itemUnitPricePhp:
      row.item_unit_price_php !== null && row.item_unit_price_php !== undefined
        ? Number(row.item_unit_price_php)
        : undefined,
    percentOff:
      row.percent_off !== null && row.percent_off !== undefined
        ? Number(row.percent_off)
        : undefined,
    discountAmountPhp: Number(row.discount_amount_php ?? 0),
    offerSummary: String(row.offer_summary || 'Table Comp'),
    reason: String(row.reason || ''),
    note: row.note ? String(row.note) : undefined,
    requestedBy: String(row.requested_by || 'Staff'),
    requestedByShort: String(row.requested_by_short || row.requested_by || 'Staff'),
    status: (row.status as CompDiscountRequest['status']) || 'pending',
    approvalMode: row.approval_mode
      ? (String(row.approval_mode) as CompDiscountRequest['approvalMode'])
      : undefined,
    createdAt: String(row.created_at || new Date().toISOString()),
    resolvedAt: row.resolved_at ? String(row.resolved_at) : null,
    resolvedBy: row.resolved_by ? String(row.resolved_by) : null,
  };
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const venueId = (searchParams.get('venueId') || 'interpol-cebu').trim();
  const supabase = createNixSupabaseAdminClient() ?? createNixSupabaseClient();

  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('comp_requests')
        .select('*')
        .eq('venue_id', venueId)
        .order('created_at', { ascending: false })
        .limit(100);

      if (error) {
        console.debug('[api/comp-requests] Supabase SELECT error (falling back to bridge):', {
          venueId,
          code: error.code,
          message: error.message,
        });
      } else if (Array.isArray(data)) {
        if (data.length === 0) {
          console.debug('[api/comp-requests] Supabase returned 0 comp_requests for venue:', venueId);
        }
        const bridge = await readBridge();
        const bridgeList = bridge.byVenue[venueId] || [];
        if (data.length > 0 || bridgeList.length === 0) {
          return NextResponse.json({
            ok: true,
            live: true,
            requests: data.map((r) => mapRowToCompRequest(r as Record<string, unknown>)),
          });
        }
      }
    } catch (err) {
      console.debug('[api/comp-requests] Supabase SELECT exception:', err);
    }
  }

  const bridge = await readBridge();
  return NextResponse.json({
    ok: true,
    live: false,
    requests: bridge.byVenue[venueId] || [],
  });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      venueId?: string;
      request?: CompDiscountRequest;
    };
    const venueId = (body.venueId || 'interpol-cebu').trim();
    const entry = body.request;
    if (!entry?.id) {
      return NextResponse.json({ ok: false, error: 'Missing comp request payload' }, { status: 400 });
    }

    // Always update bridge store so cross-account localhost / pre-migration sync works immediately
    const bridge = await readBridge();
    const existing = bridge.byVenue[venueId] || [];
    const nextList = [entry, ...existing.filter((r) => r.id !== entry.id)].slice(0, 100);
    bridge.byVenue[venueId] = nextList;
    await writeBridge(bridge);

    const supabase = createNixSupabaseAdminClient() ?? createNixSupabaseClient();
    if (supabase) {
      const { error } = await supabase.from('comp_requests').upsert(
        {
          id: entry.id,
          venue_id: venueId,
          table_code: entry.tableCode,
          table_name: entry.tableName,
          guest_name: entry.guestName || 'VIP Guest',
          kind: entry.kind,
          item_sku_id: entry.itemSkuId ?? null,
          item_name: entry.itemName ?? null,
          item_unit_price_php: entry.itemUnitPricePhp ?? null,
          percent_off: entry.percentOff ?? null,
          discount_amount_php: entry.discountAmountPhp,
          offer_summary: entry.offerSummary,
          reason: entry.reason || '',
          note: entry.note ?? null,
          requested_by: entry.requestedBy,
          requested_by_short: entry.requestedByShort,
          status: entry.status,
          approval_mode: entry.approvalMode ?? null,
          created_at: entry.createdAt,
          resolved_at: entry.resolvedAt ?? null,
          resolved_by: entry.resolvedBy ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );
      if (error) {
        console.debug('[api/comp-requests] Supabase UPSERT error (bridge saved):', {
          venueId,
          code: error.code,
          message: error.message,
        });
      }
    }

    return NextResponse.json({ ok: true, request: entry });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to save comp request' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const { searchParams } = new URL(request.url);
  const venueId = (searchParams.get('venueId') || 'interpol-cebu').trim();

  const bridge = await readBridge();
  bridge.byVenue[venueId] = [];
  await writeBridge(bridge);

  const supabase = createNixSupabaseAdminClient() ?? createNixSupabaseClient();
  if (supabase) {
    try {
      await supabase.from('comp_requests').delete().eq('venue_id', venueId);
    } catch {
      // Ignore if table not provisioned
    }
  }

  return NextResponse.json({ ok: true });
}
