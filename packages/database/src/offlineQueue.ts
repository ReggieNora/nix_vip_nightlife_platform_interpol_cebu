import { createNixSupabaseClient, isNixDemoMode } from './client';
import type { DrinkTicket, DrinkTicketItem, DrinkTicketStatus } from './types';

const IDB_NAME = 'nix_vip_offline_db';
const IDB_VERSION = 1;
const IDB_STORE = 'drink_ticket_queue';

export const TICKETS_STORAGE_KEY = 'nix_interpol_live_tickets_v1';
export const DEMO_ZERO_SPEND_KEY = 'nix_interpol_demo_zero_spend_v1';
export const TICKETS_CHANNEL_NAME = 'nix_interpol_tickets_channel_v1';
export const TICKETS_LOCAL_EVENT = 'nix:live-tickets-updated';

// In-memory fallback if IndexedDB is unavailable (SSR or restricted browsing)
const memoryQueue = new Map<string, DrinkTicket>();
let broadcastChannelInstance: BroadcastChannel | null = null;

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `nix-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

function getBroadcastChannel(): BroadcastChannel | null {
  if (!isBrowser() || typeof BroadcastChannel === 'undefined') return null;
  if (!broadcastChannelInstance) {
    broadcastChannelInstance = new BroadcastChannel(TICKETS_CHANNEL_NAME);
  }
  return broadcastChannelInstance;
}

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (!isBrowser() || typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(IDB_NAME, IDB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          const store = db.createObjectStore(IDB_STORE, { keyPath: 'idempotency_key' });
          store.createIndex('status', 'status', { unique: false });
          store.createIndex('created_at', 'created_at', { unique: false });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Persist a ticket into IndexedDB keyed by `idempotency_key` for offline retry.
 */
export async function enqueueOfflineTicket(ticket: DrinkTicket): Promise<void> {
  memoryQueue.set(ticket.idempotency_key, ticket);
  const db = await openOfflineDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(ticket);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Remove a ticket from IndexedDB by `idempotency_key` (cancels pending retry).
 */
export async function removeOfflineTicket(idempotencyKey: string): Promise<void> {
  memoryQueue.delete(idempotencyKey);
  const db = await openOfflineDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(idempotencyKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Read all queued offline tickets from IndexedDB sorted oldest-first.
 */
export async function getPendingOfflineTickets(): Promise<DrinkTicket[]> {
  const db = await openOfflineDb();
  if (!db) {
    return Array.from(memoryQueue.values()).sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).getAll();
      req.onsuccess = () => {
        const list = (req.result as DrinkTicket[] | undefined) ?? [];
        list.sort(
          (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
        );
        resolve(list);
      };
      req.onerror = () => resolve(Array.from(memoryQueue.values()));
    } catch {
      resolve(Array.from(memoryQueue.values()));
    }
  });
}

export async function clearOfflineQueue(): Promise<void> {
  memoryQueue.clear();
  const db = await openOfflineDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/* -------------------------------------------------------------------------- */
/* LOCAL DEMO STORE + BROADCASTCHANNEL SYNC                                   */
/* -------------------------------------------------------------------------- */

export function readLocalTickets(): DrinkTicket[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(TICKETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as DrinkTicket[];
  } catch {
    return [];
  }
}

export function writeLocalTickets(tickets: DrinkTicket[], broadcast = true): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(TICKETS_STORAGE_KEY, JSON.stringify(tickets));
  } catch {
    // Ignore storage quota restrictions
  }
  if (broadcast) {
    broadcastTicketEvent({ type: 'SYNC_ALL', tickets });
  }
}

export function upsertLocalTicket(ticket: DrinkTicket, broadcast = true): DrinkTicket[] {
  const existing = readLocalTickets();
  const idx = existing.findIndex((t) => t.idempotency_key === ticket.idempotency_key);
  let next: DrinkTicket[];
  if (idx >= 0) {
    next = existing.map((t) =>
      t.idempotency_key === ticket.idempotency_key ? { ...t, ...ticket } : t
    );
  } else {
    next = [...existing, ticket];
  }
  next.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
  writeLocalTickets(next, false);
  if (broadcast) {
    broadcastTicketEvent({ type: 'UPSERT', ticket });
  }
  return next;
}

export type TicketBroadcastMessage =
  | { type: 'UPSERT'; ticket: DrinkTicket }
  | { type: 'SYNC_ALL'; tickets: DrinkTicket[] }
  | { type: 'RESET_DEMO' };

export function readDemoZeroSpendFlag(): boolean {
  if (!isBrowser()) return false;
  try {
    return window.localStorage.getItem(DEMO_ZERO_SPEND_KEY) === 'true';
  } catch {
    return false;
  }
}

export function writeDemoZeroSpendFlag(enabled: boolean): void {
  if (!isBrowser()) return;
  try {
    if (enabled) {
      window.localStorage.setItem(DEMO_ZERO_SPEND_KEY, 'true');
    } else {
      window.localStorage.removeItem(DEMO_ZERO_SPEND_KEY);
    }
  } catch {
    // Ignore storage quota restrictions
  }
}

/**
 * Resets all VIP demo patron spend balances to ₱0, clears local IndexedDB queue
 * and cached tickets, broadcasts across tabs, and optionally clears active test
 * tickets in Supabase `public.drink_tickets` when live.
 */
export async function resetDemoPatronsAndTickets(
  venueId = 'interpol-cebu'
): Promise<void> {
  await clearOfflineQueue();
  writeDemoZeroSpendFlag(true);
  writeLocalTickets([], false);
  broadcastTicketEvent({ type: 'RESET_DEMO' });
  await clearLocalBridgeTickets(venueId);

  if (!isNixDemoMode()) {
    const supabase = createNixSupabaseClient();
    if (supabase) {
      try {
        const { error } = await supabase.from('drink_tickets').delete().eq('venue_id', venueId);
        if (error && isSupabaseMissingColumnError(error)) {
          await supabase
            .from('drink_tickets')
            .delete()
            .neq('id', '00000000-0000-0000-0000-000000000000');
        }
      } catch {
        // Ignore RLS or offline delete errors during demo reset
      }
    }
  }
}

export function broadcastTicketEvent(message: TicketBroadcastMessage): void {
  if (!isBrowser()) return;
  try {
    getBroadcastChannel()?.postMessage(message);
  } catch {
    // Ignore closed channel errors
  }
  try {
    window.dispatchEvent(new CustomEvent(TICKETS_LOCAL_EVENT, { detail: message }));
  } catch {
    // Ignore dispatch errors
  }
}

/* -------------------------------------------------------------------------- */
/* LOCAL CROSS-PORT BRIDGE (/api/drink-tickets) & ERROR HELPERS               */
/* -------------------------------------------------------------------------- */

export interface SupabaseErrorLike {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
  status?: number;
}

/**
 * Detects PostgREST / Postgres 404 or missing-relation errors when `public.drink_tickets`
 * has not yet been provisioned in the connected Supabase project.
 */
export function isSupabaseMissingTableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as SupabaseErrorLike;
  const code = String(err.code || '').toUpperCase();
  const status = Number(err.status || 0);
  const message = `${err.message || ''} ${err.details || ''} ${err.hint || ''}`.toLowerCase();

  if (code === 'PGRST205' || code === '42P01' || status === 404) {
    return true;
  }

  return (
    message.includes('could not find the table') ||
    message.includes('does not exist') ||
    message.includes('not found in schema cache')
  );
}

function isSupabaseMissingColumnError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as SupabaseErrorLike;
  const code = String(err.code || '').toUpperCase();
  const message = `${err.message || ''} ${err.details || ''}`.toLowerCase();
  return (
    code === 'PGRST204' ||
    code === '42703' ||
    message.includes('could not find the') ||
    (message.includes('column') && message.includes('does not exist'))
  );
}

export async function mirrorTicketToLocalBridge(ticket: DrinkTicket): Promise<void> {
  if (!isBrowser()) return;
  try {
    await fetch('/api/drink-tickets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticket }),
    });
  } catch {
    // Best-effort bridge for localhost cross-port demo sync
  }
}

export async function clearLocalBridgeTickets(venueId = 'interpol-cebu'): Promise<void> {
  if (!isBrowser()) return;
  try {
    await fetch(`/api/drink-tickets?venueId=${encodeURIComponent(venueId)}`, {
      method: 'DELETE',
    });
  } catch {
    // Best-effort bridge reset
  }
}

export interface LocalBridgeTicketsResponse {
  tickets: DrinkTicket[];
  zeroBaseSpend: boolean;
  resetVersion: number;
}

export async function fetchLocalBridgeTickets(
  venueId = 'interpol-cebu'
): Promise<LocalBridgeTicketsResponse | null> {
  if (!isBrowser()) return null;
  try {
    const res = await fetch(`/api/drink-tickets?venueId=${encodeURIComponent(venueId)}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<LocalBridgeTicketsResponse> & { ok?: boolean };
    if (!data.ok || !Array.isArray(data.tickets)) return null;
    return {
      tickets: data.tickets,
      zeroBaseSpend: Boolean(data.zeroBaseSpend),
      resetVersion: Number(data.resetVersion || 0),
    };
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/* SUPABASE HELPER WITH TIMEOUT                                               */
/* -------------------------------------------------------------------------- */

const venueUuidCache = new Map<string, string>();
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function resolveVenueUuidForTicket(venueIdOrSlug: string): Promise<string> {
  const trimmed = (venueIdOrSlug || '').trim() || 'interpol-cebu';
  if (UUID_PATTERN.test(trimmed)) return trimmed;
  const cached = venueUuidCache.get(trimmed);
  if (cached) return cached;

  const supabase = createNixSupabaseClient();
  if (!supabase) return trimmed;
  try {
    const { data, error } = await supabase
      .from('venues')
      .select('id')
      .eq('slug', trimmed)
      .maybeSingle();
    if (!error && data?.id) {
      const resolved = String(data.id);
      venueUuidCache.set(trimmed, resolved);
      return resolved;
    }
  } catch {
    // Fallback to raw value if venues lookup fails
  }
  return trimmed;
}

async function upsertTicketInSupabase(
  ticket: DrinkTicket,
  timeoutMs = 5000
): Promise<{ ok: boolean; error?: string; missingTable?: boolean }> {
  const supabase = createNixSupabaseClient();
  if (!supabase) return { ok: false, error: 'Supabase not configured' };

  const resolvedVenueId = await resolveVenueUuidForTicket(ticket.venue_id || 'interpol-cebu');
  const totalAmountPhp = ticket.items.reduce(
    (sum, item) => sum + Number(item.qty || 0) * Number(item.unit_price_php || 0),
    0
  );
  const staffName = ticket.staff_name || 'VIP Server';
  const updatedAt = ticket.updated_at || new Date().toISOString();

  // Matches live production `public.drink_tickets` columns exactly (zero 400 PGRST204 retries)
  const baseLivePayload = {
    id: ticket.id,
    venue_id: resolvedVenueId,
    idempotency_key: ticket.idempotency_key,
    table_id: ticket.table_id,
    table_name: `Booth ${ticket.table_id}`,
    staff_name: staffName,
    server_name: staffName,
    items: ticket.items,
    total_amount: totalAmountPhp,
    notes: ticket.notes ?? null,
    status: ticket.status,
    created_at: ticket.created_at,
    updated_at: updatedAt,
  };
  const livePayload = ticket.booking_id
    ? { ...baseLivePayload, booking_id: ticket.booking_id }
    : baseLivePayload;

  // Fallback payload if a project provisions the alternate `booth_id` schema
  const boothSchemaPayload = {
    id: ticket.id,
    booth_id: ticket.table_id,
    booth_label: `Booth ${ticket.table_id}`,
    guest_name: 'VIP Guest',
    staff_name: staffName,
    items: ticket.items,
    total_amount: totalAmountPhp,
    comp_amount: 0,
    status: ticket.status,
    created_at: ticket.created_at,
    updated_at: updatedAt,
  };

  const timeoutPromise = new Promise<{ error: SupabaseErrorLike }>((resolve) => {
    setTimeout(() => resolve({ error: { message: 'Request timed out' } }), timeoutMs);
  });

  try {
    const result = await Promise.race([
      supabase.from('drink_tickets').upsert(livePayload, { onConflict: 'idempotency_key' }),
      timeoutPromise,
    ]);
    if (result.error) {
      if (isSupabaseMissingColumnError(result.error)) {
        if (ticket.booking_id) {
          const retryWithoutBooking = await Promise.race([
            supabase.from('drink_tickets').upsert(baseLivePayload, { onConflict: 'idempotency_key' }),
            timeoutPromise,
          ]);
          if (!retryWithoutBooking.error) {
            return { ok: true };
          }
        }
        const retry = await Promise.race([
          supabase.from('drink_tickets').upsert(boothSchemaPayload, { onConflict: 'id' }),
          timeoutPromise,
        ]);
        if (!retry.error) {
          return { ok: true };
        }
        return {
          ok: false,
          error: retry.error.message,
          missingTable: isSupabaseMissingTableError(retry.error),
        };
      }
      return {
        ok: false,
        error: result.error.message,
        missingTable: isSupabaseMissingTableError(result.error),
      };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

/* -------------------------------------------------------------------------- */
/* PUBLIC DEDUPLICATION & STATUS TRANSITION HELPERS                           */
/* -------------------------------------------------------------------------- */

export interface SubmitTicketInput {
  table_id: string;
  booking_id?: string | null;
  items: DrinkTicketItem[];
  staff_name?: string;
  notes?: string;
  venue_id?: string;
  idempotency_key?: string;
}

export interface SubmitTicketOptions {
  simulateOffline?: boolean;
  timeoutMs?: number;
}

/**
 * Attempts immediate Supabase insert (`status: 'sent'`); on network failure,
 * offline state, or timeout, saves to IndexedDB (`status: 'cached'`) for background retry.
 */
export async function submitTicket(
  input: SubmitTicketInput,
  options: SubmitTicketOptions = {}
): Promise<DrinkTicket> {
  const nowIso = new Date().toISOString();
  const baseTicket: DrinkTicket = {
    id: generateUuid(),
    idempotency_key: input.idempotency_key || generateUuid(),
    table_id: input.table_id,
    booking_id: input.booking_id ?? null,
    items: input.items,
    status: 'pending',
    created_at: nowIso,
    updated_at: nowIso,
    venue_id: input.venue_id || 'interpol-cebu',
    staff_name: input.staff_name || 'Demo Server',
    notes: input.notes,
  };

  const isOffline =
    Boolean(options.simulateOffline) || (isBrowser() && navigator.onLine === false);

  if (isOffline) {
    const cachedTicket: DrinkTicket = { ...baseTicket, status: 'cached' };
    await enqueueOfflineTicket(cachedTicket);
    upsertLocalTicket(cachedTicket, true);
    return cachedTicket;
  }

  // Demo mode online path: transition immediately to 'sent', broadcast locally, and mirror across ports
  if (isNixDemoMode()) {
    const sentTicket: DrinkTicket = { ...baseTicket, status: 'sent' };
    await removeOfflineTicket(sentTicket.idempotency_key);
    upsertLocalTicket(sentTicket, true);
    void mirrorTicketToLocalBridge(sentTicket);
    return sentTicket;
  }

  // Live Supabase path with timeout fallback to IndexedDB
  const attemptTicket: DrinkTicket = { ...baseTicket, status: 'sent' };
  const result = await upsertTicketInSupabase(attemptTicket, options.timeoutMs ?? 5000);

  if (result.ok) {
    await removeOfflineTicket(attemptTicket.idempotency_key);
    upsertLocalTicket(attemptTicket, true);
    return attemptTicket;
  }

  if (result.missingTable) {
    // Table not migrated yet: mirror to local bridge for same-host testing, while keeping queued for Supabase retry
    void mirrorTicketToLocalBridge(attemptTicket);
  }

  const cachedTicket: DrinkTicket = { ...baseTicket, status: 'cached' };
  await enqueueOfflineTicket(cachedTicket);
  upsertLocalTicket(cachedTicket, true);
  return cachedTicket;
}

/**
 * Cancels any pending IndexedDB retry and upserts the ticket with
 * `status: 'fulfilled_manual'` so Bar Display never prepares a duplicate drink.
 */
export async function markFulfilledManually(
  idempotencyKey: string,
  options: { simulateOffline?: boolean } = {}
): Promise<DrinkTicket | null> {
  // 1. Immediately cancel any pending offline retry in IndexedDB
  await removeOfflineTicket(idempotencyKey);

  const localTickets = readLocalTickets();
  const existing = localTickets.find((t) => t.idempotency_key === idempotencyKey);
  const nowIso = new Date().toISOString();

  const updatedTicket: DrinkTicket = existing
    ? { ...existing, status: 'fulfilled_manual', updated_at: nowIso }
    : {
        id: generateUuid(),
        idempotency_key: idempotencyKey,
        table_id: 'VIP',
        items: [],
        status: 'fulfilled_manual',
        created_at: nowIso,
        updated_at: nowIso,
        venue_id: 'interpol-cebu',
      };

  // 2. Persist locally & broadcast immediately to Bar Display
  upsertLocalTicket(updatedTicket, true);

  // 3. Upsert to live Supabase with status 'fulfilled_manual' (or queue tombstone if offline)
  const isOffline =
    Boolean(options.simulateOffline) || (isBrowser() && navigator.onLine === false);

  if (isNixDemoMode()) {
    void mirrorTicketToLocalBridge(updatedTicket);
  } else if (isOffline) {
    // Queue as a manual-override tombstone so reconnect sends 'fulfilled_manual', never 'sent'
    await enqueueOfflineTicket(updatedTicket);
  } else {
    const res = await upsertTicketInSupabase(updatedTicket, 5000);
    if (!res.ok) {
      if (res.missingTable) {
        void mirrorTicketToLocalBridge(updatedTicket);
      }
      await enqueueOfflineTicket(updatedTicket);
    }
  }

  return updatedTicket;
}

/**
 * Marks a ticket as acknowledged & actively pouring at the bar (`status: 'preparing'`),
 * advancing the guest's live Order Progress Tracker from "Order Sent" to "Pouring at Bar".
 */
export async function markTicketPreparing(
  idempotencyKey: string
): Promise<DrinkTicket | null> {
  await removeOfflineTicket(idempotencyKey);

  const localTickets = readLocalTickets();
  const existing = localTickets.find((t) => t.idempotency_key === idempotencyKey);
  const nowIso = new Date().toISOString();

  const updatedTicket: DrinkTicket = existing
    ? { ...existing, status: 'preparing', updated_at: nowIso }
    : {
        id: generateUuid(),
        idempotency_key: idempotencyKey,
        table_id: 'VIP',
        items: [],
        status: 'preparing',
        created_at: nowIso,
        updated_at: nowIso,
        venue_id: 'interpol-cebu',
      };

  upsertLocalTicket(updatedTicket, true);

  if (isNixDemoMode()) {
    void mirrorTicketToLocalBridge(updatedTicket);
  } else {
    const supabase = createNixSupabaseClient();
    if (supabase) {
      const { error } = await supabase
        .from('drink_tickets')
        .update({ status: 'preparing', updated_at: nowIso })
        .eq('idempotency_key', idempotencyKey);

      if (error) {
        const res = await upsertTicketInSupabase(updatedTicket, 5000);
        if (res.missingTable) {
          void mirrorTicketToLocalBridge(updatedTicket);
        }
      }
    }
  }

  return updatedTicket;
}

/**
 * Marks a ticket as ready / poured at the bar (`status: 'ready'`, `ready_at: now()`, `updated_at: now()`),
 * triggering the Server Pickup Alert on `apps/staff-pos`.
 */
export async function markTicketReady(
  idempotencyKey: string
): Promise<DrinkTicket | null> {
  await removeOfflineTicket(idempotencyKey);

  const localTickets = readLocalTickets();
  const existing = localTickets.find((t) => t.idempotency_key === idempotencyKey);
  const nowIso = new Date().toISOString();

  const updatedTicket: DrinkTicket = existing
    ? { ...existing, status: 'ready', ready_at: nowIso, updated_at: nowIso }
    : {
        id: generateUuid(),
        idempotency_key: idempotencyKey,
        table_id: 'VIP',
        items: [],
        status: 'ready',
        created_at: nowIso,
        ready_at: nowIso,
        updated_at: nowIso,
        venue_id: 'interpol-cebu',
      };

  upsertLocalTicket(updatedTicket, true);

  if (isNixDemoMode()) {
    void mirrorTicketToLocalBridge(updatedTicket);
  } else {
    const supabase = createNixSupabaseClient();
    if (supabase) {
      const { error } = await supabase
        .from('drink_tickets')
        .update({ status: 'ready', updated_at: nowIso })
        .eq('idempotency_key', idempotencyKey);

      if (error) {
        const res = await upsertTicketInSupabase(updatedTicket, 5000);
        if (res.missingTable) {
          void mirrorTicketToLocalBridge(updatedTicket);
        }
      }
    }
  }

  return updatedTicket;
}

/**
 * Marks a ticket as picked up from the bar by the server (`status: 'picked_up'`).
 * Keeps the patron's live order tracker active in "On the Way" until the server confirms table drop-off.
 */
export async function markTicketPickedUp(
  idempotencyKey: string
): Promise<DrinkTicket | null> {
  await removeOfflineTicket(idempotencyKey);

  const localTickets = readLocalTickets();
  const existing = localTickets.find((t) => t.idempotency_key === idempotencyKey);
  const nowIso = new Date().toISOString();

  const updatedTicket: DrinkTicket = existing
    ? {
        ...existing,
        status: 'picked_up',
        ready_at: existing.ready_at || existing.updated_at || nowIso,
        picked_up_at: nowIso,
        updated_at: nowIso,
      }
    : {
        id: generateUuid(),
        idempotency_key: idempotencyKey,
        table_id: 'VIP',
        items: [],
        status: 'picked_up',
        created_at: nowIso,
        ready_at: nowIso,
        picked_up_at: nowIso,
        updated_at: nowIso,
        venue_id: 'interpol-cebu',
      };

  upsertLocalTicket(updatedTicket, true);

  if (isNixDemoMode()) {
    void mirrorTicketToLocalBridge(updatedTicket);
  } else {
    const supabase = createNixSupabaseClient();
    if (supabase) {
      const { error } = await supabase
        .from('drink_tickets')
        .update({
          status: 'picked_up',
          updated_at: nowIso,
        })
        .eq('idempotency_key', idempotencyKey);

      if (error) {
        const res = await upsertTicketInSupabase(updatedTicket, 5000);
        if (res.missingTable) {
          void mirrorTicketToLocalBridge(updatedTicket);
        }
      }
    }
  }

  return updatedTicket;
}

/**
 * Marks a ticket as delivered at the VIP booth (`status: 'delivered'`).
 */
export async function markTicketDelivered(
  idempotencyKey: string
): Promise<DrinkTicket | null> {
  await removeOfflineTicket(idempotencyKey);

  const localTickets = readLocalTickets();
  const existing = localTickets.find((t) => t.idempotency_key === idempotencyKey);
  const nowIso = new Date().toISOString();

  const updatedTicket: DrinkTicket = existing
    ? {
        ...existing,
        status: 'delivered',
        ready_at: existing.ready_at || existing.updated_at || nowIso,
        delivered_at: nowIso,
        updated_at: nowIso,
      }
    : {
        id: generateUuid(),
        idempotency_key: idempotencyKey,
        table_id: 'VIP',
        items: [],
        status: 'delivered',
        created_at: nowIso,
        ready_at: nowIso,
        delivered_at: nowIso,
        updated_at: nowIso,
        venue_id: 'interpol-cebu',
      };

  upsertLocalTicket(updatedTicket, true);

  if (isNixDemoMode()) {
    void mirrorTicketToLocalBridge(updatedTicket);
  } else {
    const supabase = createNixSupabaseClient();
    if (supabase) {
      const { error } = await supabase
        .from('drink_tickets')
        .update({
          status: 'delivered',
          updated_at: nowIso,
        })
        .eq('idempotency_key', idempotencyKey);

      if (error) {
        const res = await upsertTicketInSupabase(updatedTicket, 5000);
        if (res.missingTable) {
          void mirrorTicketToLocalBridge(updatedTicket);
        }
      }
    }
  }

  return updatedTicket;
}

/**
 * Recalls / re-opens a cleared ticket back to the active Bar Dispatch queue (`status: 'sent'`).
 */
export async function reopenTicket(
  idempotencyKey: string
): Promise<DrinkTicket | null> {
  await removeOfflineTicket(idempotencyKey);

  const localTickets = readLocalTickets();
  const existing = localTickets.find((t) => t.idempotency_key === idempotencyKey);
  if (!existing) return null;

  const nowIso = new Date().toISOString();
  const updatedTicket: DrinkTicket = {
    ...existing,
    status: 'preparing',
    ready_at: null,
    picked_up_at: null,
    delivered_at: null,
    updated_at: nowIso,
  };

  upsertLocalTicket(updatedTicket, true);

  if (isNixDemoMode()) {
    void mirrorTicketToLocalBridge(updatedTicket);
  } else {
    const supabase = createNixSupabaseClient();
    if (supabase) {
      const { error } = await supabase
        .from('drink_tickets')
        .update({
          status: 'preparing',
          updated_at: nowIso,
        })
        .eq('idempotency_key', idempotencyKey);

      if (error) {
        const res = await upsertTicketInSupabase(updatedTicket, 5000);
        if (res.missingTable) {
          void mirrorTicketToLocalBridge(updatedTicket);
        }
      }
    }
  }

  return updatedTicket;
}

/**
 * Marks a ticket as poured & dispatched by the bar (`status: 'fulfilled_bar'`).
 */
export async function markFulfilledBar(
  idempotencyKey: string
): Promise<DrinkTicket | null> {
  await removeOfflineTicket(idempotencyKey);

  const localTickets = readLocalTickets();
  const existing = localTickets.find((t) => t.idempotency_key === idempotencyKey);
  const nowIso = new Date().toISOString();

  const updatedTicket: DrinkTicket = existing
    ? { ...existing, status: 'fulfilled_bar', updated_at: nowIso }
    : {
        id: generateUuid(),
        idempotency_key: idempotencyKey,
        table_id: 'VIP',
        items: [],
        status: 'fulfilled_bar',
        created_at: nowIso,
        updated_at: nowIso,
        venue_id: 'interpol-cebu',
      };

  upsertLocalTicket(updatedTicket, true);

  if (isNixDemoMode()) {
    void mirrorTicketToLocalBridge(updatedTicket);
  } else {
    const res = await upsertTicketInSupabase(updatedTicket, 5000);
    if (res.missingTable) {
      void mirrorTicketToLocalBridge(updatedTicket);
    }
  }

  return updatedTicket;
}

export interface SettleBoothTicketsInput {
  tableCode: string;
  venueId?: string;
  staffName?: string;
  method?: 'instapay' | 'cash' | 'card_terminal' | 'gcash';
  referenceNo?: string;
  amountPaidPhp?: number;
  receiptImageUrl?: string | null;
}

/**
 * Marks all active `drink_tickets` for a VIP booth as `status: 'settled'` across
 * local storage, BroadcastChannel, local bridge, and live Supabase so `guest-web`
 * immediately reflects ₱0 Balance Due and a `TAB SETTLED` state.
 * If the booth was settled before ordering any drink tickets, inserts a 0-item
 * settlement record so `guest-web` still receives the settlement in real time.
 */
export async function settleBoothTickets(
  input: SettleBoothTicketsInput
): Promise<DrinkTicket[]> {
  const code = input.tableCode.trim().toUpperCase();
  const venueId = input.venueId || 'interpol-cebu';
  const nowIso = new Date().toISOString();
  const settlementNote = `TAB_SETTLED|${input.method || 'cash'}|${input.referenceNo || ''}`;

  const localTickets = readLocalTickets();
  const matchingLocal = localTickets.filter(
    (t) => t.table_id.trim().toUpperCase() === code
  );

  let settledList: DrinkTicket[] = [];

  if (matchingLocal.length > 0) {
    for (const ticket of matchingLocal) {
      await removeOfflineTicket(ticket.idempotency_key);
      const settledTicket: DrinkTicket = {
        ...ticket,
        status: 'settled',
        updated_at: nowIso,
      };
      upsertLocalTicket(settledTicket, true);
      settledList.push(settledTicket);
    }
  } else {
    const markerId = generateUuid();
    const markerTicket: DrinkTicket = {
      id: markerId,
      idempotency_key: markerId,
      table_id: code,
      items: [],
      status: 'settled',
      notes: settlementNote,
      staff_name: input.staffName || 'VIP Server',
      venue_id: venueId,
      created_at: nowIso,
      updated_at: nowIso,
    };
    upsertLocalTicket(markerTicket, true);
    settledList = [markerTicket];
  }

  if (isNixDemoMode()) {
    for (const ticket of settledList) {
      void mirrorTicketToLocalBridge(ticket);
    }
    return settledList;
  }

  const supabase = createNixSupabaseClient();
  if (supabase) {
    // Always update ALL remote `drink_tickets` rows for this booth first (even if local cache was empty)
    const { data: updatedRows, error: updateError } = await supabase
      .from('drink_tickets')
      .update({ status: 'settled', updated_at: nowIso })
      .eq('table_id', code)
      .select('id');

    if (updateError) {
      // Fallback: if schema uses `booth_id` instead of `table_id`, try updating by `booth_id`
      if (isSupabaseMissingColumnError(updateError)) {
        const { data: boothUpdated, error: boothErr } = await supabase
          .from('drink_tickets')
          .update({ status: 'settled', updated_at: nowIso })
          .eq('booth_id', code)
          .select('id');

        if (!boothErr && Array.isArray(boothUpdated) && boothUpdated.length > 0) {
          return settledList;
        }
      }

      for (const ticket of settledList) {
        const res = await upsertTicketInSupabase(ticket, 5000);
        if (res.missingTable) {
          void mirrorTicketToLocalBridge(ticket);
        }
      }
    } else if (!Array.isArray(updatedRows) || updatedRows.length === 0) {
      // Zero existing remote rows for this booth (settled minimum before ordering drinks) — upsert marker
      const markerToInsert =
        settledList[0] ?? {
          id: generateUuid(),
          idempotency_key: generateUuid(),
          table_id: code,
          items: [],
          status: 'settled' as const,
          notes: settlementNote,
          staff_name: input.staffName || 'VIP Server',
          venue_id: venueId,
          created_at: nowIso,
          updated_at: nowIso,
        };
      const res = await upsertTicketInSupabase(markerToInsert, 5000);
      if (res.missingTable) {
        void mirrorTicketToLocalBridge(markerToInsert);
      }
    }
  }

  return settledList;
}

/**
 * Auto-flushes all queued IndexedDB tickets when connectivity returns.
 * Respects `fulfilled_manual` tombstones so cancelled tickets are never re-sent as 'sent'.
 */
export async function flushOfflineQueue(
  options: { simulateOffline?: boolean } = {}
): Promise<DrinkTicket[]> {
  const isOffline =
    Boolean(options.simulateOffline) || (isBrowser() && navigator.onLine === false);
  if (isOffline) return [];

  const queued = await getPendingOfflineTickets();
  if (queued.length === 0) return [];

  const localTickets = readLocalTickets();
  const flushed: DrinkTicket[] = [];

  for (const ticket of queued) {
    const localMatch = localTickets.find((t) => t.idempotency_key === ticket.idempotency_key);

    // Deduplication guard: never overwrite manual/bar/ready/delivered/settled fulfillment with 'sent'
    if (
      localMatch?.status === 'fulfilled_manual' ||
      localMatch?.status === 'manual_override' ||
      localMatch?.status === 'fulfilled_bar' ||
      localMatch?.status === 'ready' ||
      localMatch?.status === 'poured' ||
      localMatch?.status === 'completed' ||
      localMatch?.status === 'delivered' ||
      localMatch?.status === 'settled' ||
      localMatch?.status === 'paid' ||
      localMatch?.status === 'closed' ||
      ticket.status === 'fulfilled_manual' ||
      ticket.status === 'manual_override' ||
      ticket.status === 'settled' ||
      ticket.status === 'paid' ||
      ticket.status === 'closed'
    ) {
      const targetStatus: DrinkTicketStatus =
        localMatch?.status && localMatch.status !== 'cached' && localMatch.status !== 'pending'
          ? localMatch.status
          : 'fulfilled_manual';
      const resolvedTicket: DrinkTicket = {
        ...(localMatch || ticket),
        status: targetStatus,
        updated_at: new Date().toISOString(),
      };

      if (isNixDemoMode()) {
        await removeOfflineTicket(ticket.idempotency_key);
        upsertLocalTicket(resolvedTicket, true);
        void mirrorTicketToLocalBridge(resolvedTicket);
        flushed.push(resolvedTicket);
      } else {
        const res = await upsertTicketInSupabase(resolvedTicket, 5000);
        if (res.ok) {
          await removeOfflineTicket(ticket.idempotency_key);
          upsertLocalTicket(resolvedTicket, true);
          flushed.push(resolvedTicket);
        }
      }
      continue;
    }

    const nextTicket: DrinkTicket = {
      ...ticket,
      status: 'sent',
      updated_at: new Date().toISOString(),
    };

    if (isNixDemoMode()) {
      await removeOfflineTicket(ticket.idempotency_key);
      upsertLocalTicket(nextTicket, true);
      void mirrorTicketToLocalBridge(nextTicket);
      flushed.push(nextTicket);
    } else {
      const res = await upsertTicketInSupabase(nextTicket, 5000);
      if (res.ok) {
        await removeOfflineTicket(ticket.idempotency_key);
        upsertLocalTicket(nextTicket, true);
        flushed.push(nextTicket);
      }
    }
  }

  return flushed;
}
