import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NextResponse } from 'next/server';
import type { DrinkTicket, DrinkTicketStatus } from '@nix/database';

export const dynamic = 'force-dynamic';

interface LocalDrinkTicketsFileState {
  ticketsByVenue: Record<string, DrinkTicket[]>;
  zeroSpendByVenue: Record<string, boolean>;
  resetVersionByVenue: Record<string, number>;
}

const TICKETS_BRIDGE_PATH = path.join(os.tmpdir(), 'nix-interpol-demo-drink-tickets.json');

const ADVANCED_STATUSES = new Set<DrinkTicketStatus>([
  'preparing',
  'making',
  'ready',
  'poured',
  'completed',
  'picked_up',
  'delivered',
  'settled',
  'paid',
  'closed',
  'fulfilled_manual',
  'fulfilled_bar',
  'manual_override',
]);

async function readBridgeState(): Promise<LocalDrinkTicketsFileState> {
  try {
    const raw = await fs.readFile(TICKETS_BRIDGE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LocalDrinkTicketsFileState>;
    return {
      ticketsByVenue:
        parsed.ticketsByVenue && typeof parsed.ticketsByVenue === 'object'
          ? parsed.ticketsByVenue
          : {},
      zeroSpendByVenue:
        parsed.zeroSpendByVenue && typeof parsed.zeroSpendByVenue === 'object'
          ? parsed.zeroSpendByVenue
          : {},
      resetVersionByVenue:
        parsed.resetVersionByVenue && typeof parsed.resetVersionByVenue === 'object'
          ? parsed.resetVersionByVenue
          : {},
    };
  } catch {
    return { ticketsByVenue: {}, zeroSpendByVenue: {}, resetVersionByVenue: {} };
  }
}

async function writeBridgeState(state: LocalDrinkTicketsFileState): Promise<void> {
  try {
    await fs.writeFile(TICKETS_BRIDGE_PATH, JSON.stringify(state), 'utf8');
  } catch {
    // Ignore read-only filesystem errors in serverless environments
  }
}

function sortOldestFirst(tickets: DrinkTicket[]): DrinkTicket[] {
  return [...tickets].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const venueId = (searchParams.get('venueId') || 'interpol-cebu').trim();
  const state = await readBridgeState();

  return NextResponse.json({
    ok: true,
    tickets: sortOldestFirst(state.ticketsByVenue[venueId] || []),
    zeroBaseSpend: Boolean(state.zeroSpendByVenue[venueId]),
    resetVersion: Number(state.resetVersionByVenue[venueId] || 0),
  });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Partial<DrinkTicket> & {
      ticket?: Partial<DrinkTicket>;
    };
    const raw = body.ticket ?? body;

    if (!raw.idempotency_key || !raw.table_id) {
      return NextResponse.json({ ok: false, error: 'Missing ticket fields' }, { status: 400 });
    }

    const venueId = String(raw.venue_id || 'interpol-cebu').trim();
    const nowIso = new Date().toISOString();

    const incoming: DrinkTicket = {
      id: String(raw.id || `ticket-${Date.now()}`),
      venue_id: venueId,
      idempotency_key: String(raw.idempotency_key),
      table_id: String(raw.table_id),
      staff_name: String(raw.staff_name || 'VIP Server'),
      items: Array.isArray(raw.items) ? raw.items : [],
      status: (raw.status as DrinkTicketStatus) || 'sent',
      notes: raw.notes ? String(raw.notes) : undefined,
      ready_at: raw.ready_at !== undefined ? raw.ready_at : null,
      delivered_at: raw.delivered_at !== undefined ? raw.delivered_at : null,
      created_at: String(raw.created_at || nowIso),
      updated_at: String(raw.updated_at || nowIso),
    };

    const state = await readBridgeState();
    const existingList = state.ticketsByVenue[venueId] || [];
    const existing = existingList.find((t) => t.idempotency_key === incoming.idempotency_key);

    if (
      existing &&
      ADVANCED_STATUSES.has(existing.status) &&
      (incoming.status === 'cached' || incoming.status === 'pending')
    ) {
      return NextResponse.json({ ok: true, ticket: existing });
    }

    const isReopened = incoming.status === 'sent' || incoming.status === 'preparing';
    const merged: DrinkTicket = existing
      ? {
          ...existing,
          ...incoming,
          ready_at: isReopened ? null : (incoming.ready_at ?? existing.ready_at ?? null),
          delivered_at: isReopened
            ? null
            : (incoming.delivered_at ?? existing.delivered_at ?? null),
        }
      : incoming;

    const nextList = sortOldestFirst([
      ...existingList.filter((t) => t.idempotency_key !== merged.idempotency_key),
      merged,
    ]).slice(-150);

    state.ticketsByVenue[venueId] = nextList;
    await writeBridgeState(state);

    return NextResponse.json({ ok: true, ticket: merged });
  } catch {
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}

export async function DELETE(request: Request) {
  const { searchParams } = new URL(request.url);
  const venueId = (searchParams.get('venueId') || 'interpol-cebu').trim();
  const state = await readBridgeState();
  state.ticketsByVenue[venueId] = [];
  state.zeroSpendByVenue[venueId] = true;
  state.resetVersionByVenue[venueId] = Date.now();
  await writeBridgeState(state);

  return NextResponse.json({
    ok: true,
    resetVersion: state.resetVersionByVenue[venueId],
  });
}
