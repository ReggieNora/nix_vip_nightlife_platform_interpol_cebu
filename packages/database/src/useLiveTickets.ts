'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createNixSupabaseClient, isNixDemoMode } from './client';
import {
  clearOfflineQueue,
  DEMO_ZERO_SPEND_KEY,
  flushOfflineQueue,
  getPendingOfflineTickets,
  markFulfilledBar,
  markFulfilledManually,
  markTicketDelivered,
  markTicketReady,
  readDemoZeroSpendFlag,
  readLocalTickets,
  reopenTicket,
  resetDemoPatronsAndTickets,
  submitTicket,
  TICKETS_CHANNEL_NAME,
  TICKETS_LOCAL_EVENT,
  TICKETS_STORAGE_KEY,
  upsertLocalTicket,
  writeLocalTickets,
  type SubmitTicketInput,
  type TicketBroadcastMessage,
} from './offlineQueue';
import type { DrinkTicket, DrinkTicketStatus } from './types';

const ADVANCED_STATUSES = new Set<DrinkTicketStatus>([
  'ready',
  'poured',
  'completed',
  'delivered',
  'fulfilled_manual',
  'fulfilled_bar',
  'manual_override',
]);

function sortTicketsOldestFirst(list: DrinkTicket[]): DrinkTicket[] {
  return [...list].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );
}

function mergeTicketLists(base: DrinkTicket[], incoming: DrinkTicket[]): DrinkTicket[] {
  const byKey = new Map<string, DrinkTicket>();
  for (const t of base) byKey.set(t.idempotency_key, t);
  for (const t of incoming) {
    const existing = byKey.get(t.idempotency_key);
    // Preserve terminal/advanced fulfillment states over stale 'cached'/'pending' entries
    if (
      existing &&
      ADVANCED_STATUSES.has(existing.status) &&
      (t.status === 'cached' || t.status === 'pending')
    ) {
      continue;
    }
    const isReopened = t.status === 'sent';
    byKey.set(t.idempotency_key, {
      ...existing,
      ...t,
      ready_at: isReopened ? null : (t.ready_at ?? existing?.ready_at ?? null),
      delivered_at: isReopened ? null : (t.delivered_at ?? existing?.delivered_at ?? null),
    });
  }
  return sortTicketsOldestFirst(Array.from(byKey.values()));
}

function mapSupabaseTicketRow(row: Record<string, unknown>): DrinkTicket {
  return {
    id: String(row.id),
    idempotency_key: String(row.idempotency_key),
    table_id: String(row.table_id),
    items: Array.isArray(row.items) ? (row.items as DrinkTicket['items']) : [],
    status: row.status as DrinkTicket['status'],
    created_at: String(row.created_at),
    updated_at: row.updated_at ? String(row.updated_at) : undefined,
    ready_at: row.ready_at ? String(row.ready_at) : null,
    delivered_at: row.delivered_at ? String(row.delivered_at) : null,
    venue_id: row.venue_id ? String(row.venue_id) : 'interpol-cebu',
    staff_name: row.staff_name ? String(row.staff_name) : 'VIP Server',
    notes: row.notes ? String(row.notes) : undefined,
  };
}

export interface UseLiveTicketsOptions {
  venueId?: string;
  seedDemoTickets?: DrinkTicket[];
  pollIntervalMs?: number;
}

export function useLiveTickets(options: UseLiveTicketsOptions = {}) {
  const venueId = options.venueId || 'interpol-cebu';
  const pollIntervalMs = options.pollIntervalMs ?? 5000;
  const demoMode = isNixDemoMode();

  const [tickets, setTickets] = useState<DrinkTicket[]>([]);
  const [pendingOfflineCount, setPendingOfflineCount] = useState(0);
  const [isOnline, setIsOnline] = useState(true);
  const [simulateOffline, setSimulateOffline] = useState(false);
  const [demoZeroBaseSpend, setDemoZeroBaseSpend] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  const simulateOfflineRef = useRef(simulateOffline);
  simulateOfflineRef.current = simulateOffline;

  const refreshPendingCount = useCallback(async () => {
    const pending = await getPendingOfflineTickets();
    setPendingOfflineCount(pending.length);
  }, []);

  const syncFlush = useCallback(async () => {
    if (simulateOfflineRef.current) return [];
    const flushed = await flushOfflineQueue({ simulateOffline: false });
    if (flushed.length > 0) {
      setTickets((prev) => mergeTicketLists(prev, flushed));
    }
    await refreshPendingCount();
    return flushed;
  }, [refreshPendingCount]);

  // 1. Initial load (localStorage + IndexedDB + optional live Supabase)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsOnline(navigator.onLine);

    let cancelled = false;

    const hydrate = async () => {
      const zeroSpend = readDemoZeroSpendFlag();
      setDemoZeroBaseSpend(zeroSpend);

      const hasStoredKey = window.localStorage.getItem(TICKETS_STORAGE_KEY) !== null;
      let local = readLocalTickets();
      const queued = await getPendingOfflineTickets();

      if (demoMode && !hasStoredKey && !zeroSpend && options.seedDemoTickets?.length) {
        local = sortTicketsOldestFirst(options.seedDemoTickets);
        writeLocalTickets(local, false);
      }

      if (cancelled) return;
      setTickets(mergeTicketLists(local, queued));
      setPendingOfflineCount(queued.length);

      if (!demoMode) {
        const supabase = createNixSupabaseClient();
        if (supabase) {
          const { data, error } = await supabase
            .from('drink_tickets')
            .select('*')
            .eq('venue_id', venueId)
            .order('created_at', { ascending: true })
            .limit(100);

          if (!cancelled && !error && data) {
            const remote = data.map((row) =>
              mapSupabaseTicketRow(row as Record<string, unknown>)
            );
            setTickets((prev) => mergeTicketLists(prev, remote));
          }
        }
      }

      if (!cancelled) {
        setHydrated(true);
      }
    };

    void hydrate();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demoMode, venueId]);

  // 2. BroadcastChannel + localStorage + CustomEvent sync across browser tabs
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const applyBroadcast = (msg: TicketBroadcastMessage) => {
      if (msg.type === 'UPSERT') {
        setTickets((prev) => mergeTicketLists(prev, [msg.ticket]));
      } else if (msg.type === 'SYNC_ALL') {
        setTickets(sortTicketsOldestFirst(msg.tickets));
      } else if (msg.type === 'RESET_DEMO') {
        setTickets([]);
        setPendingOfflineCount(0);
        setDemoZeroBaseSpend(true);
      }
      void refreshPendingCount();
    };

    const handleLocalEvent = (event: Event) => {
      const custom = event as CustomEvent<TicketBroadcastMessage>;
      if (custom.detail) applyBroadcast(custom.detail);
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key === DEMO_ZERO_SPEND_KEY) {
        setDemoZeroBaseSpend(readDemoZeroSpendFlag());
        return;
      }
      if (event.key !== TICKETS_STORAGE_KEY) return;
      setTickets(sortTicketsOldestFirst(readLocalTickets()));
      void refreshPendingCount();
    };

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(TICKETS_CHANNEL_NAME);
      channel.onmessage = (event: MessageEvent<TicketBroadcastMessage>) => {
        if (event.data) applyBroadcast(event.data);
      };
    }

    window.addEventListener(TICKETS_LOCAL_EVENT, handleLocalEvent);
    window.addEventListener('storage', handleStorage);

    return () => {
      window.removeEventListener(TICKETS_LOCAL_EVENT, handleLocalEvent);
      window.removeEventListener('storage', handleStorage);
      channel?.close();
    };
  }, [refreshPendingCount]);

  // 3. Live Supabase Realtime subscription (INSERT & UPDATE) + fallback poll
  useEffect(() => {
    if (demoMode) return;
    const supabase = createNixSupabaseClient();
    if (!supabase) return;

    const handleRealtimeRow = (row: Record<string, unknown> | undefined) => {
      if (!row || !row.idempotency_key) return;
      const mapped = mapSupabaseTicketRow(row);
      upsertLocalTicket(mapped, false);
      setTickets((prev) => mergeTicketLists(prev, [mapped]));
    };

    const channel = supabase
      .channel(`nix-drink-tickets-${venueId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'drink_tickets',
          filter: `venue_id=eq.${venueId}`,
        },
        (payload) => handleRealtimeRow(payload.new as Record<string, unknown> | undefined)
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'drink_tickets',
          filter: `venue_id=eq.${venueId}`,
        },
        (payload) => handleRealtimeRow(payload.new as Record<string, unknown> | undefined)
      )
      .subscribe();

    // Fallback poll ensures dropped club Wi-Fi WebSocket frames still converge quickly
    const pollId = setInterval(async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (simulateOfflineRef.current) return;

      const { data, error } = await supabase
        .from('drink_tickets')
        .select('*')
        .eq('venue_id', venueId)
        .order('created_at', { ascending: true })
        .limit(100);

      if (!error && data) {
        const remote = data.map((row) =>
          mapSupabaseTicketRow(row as Record<string, unknown>)
        );
        setTickets((prev) => mergeTicketLists(prev, remote));
      }
    }, pollIntervalMs);

    return () => {
      clearInterval(pollId);
      void supabase.removeChannel(channel);
    };
  }, [demoMode, pollIntervalMs, venueId]);

  // 4. Online/Offline listeners + background retry loop for IndexedDB queue
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleOnline = () => {
      setIsOnline(true);
      void syncFlush();
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const retryInterval = setInterval(() => {
      if (navigator.onLine && !simulateOfflineRef.current) {
        void syncFlush();
      }
    }, 4000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      clearInterval(retryInterval);
    };
  }, [syncFlush]);

  // Auto-flush immediately when user switches off simulated Wi-Fi drop
  useEffect(() => {
    if (!simulateOffline && typeof navigator !== 'undefined' && navigator.onLine) {
      void syncFlush();
    }
  }, [simulateOffline, syncFlush]);

  const submit = useCallback(
    async (input: SubmitTicketInput) => {
      const ticket = await submitTicket(
        { ...input, venue_id: input.venue_id || venueId },
        { simulateOffline: simulateOfflineRef.current }
      );
      setTickets((prev) => mergeTicketLists(prev, [ticket]));
      await refreshPendingCount();
      return ticket;
    },
    [refreshPendingCount, venueId]
  );

  const fulfillManually = useCallback(
    async (idempotencyKey: string) => {
      const updated = await markFulfilledManually(idempotencyKey, {
        simulateOffline: simulateOfflineRef.current,
      });
      if (updated) {
        setTickets((prev) => mergeTicketLists(prev, [updated]));
      }
      await refreshPendingCount();
      return updated;
    },
    [refreshPendingCount]
  );

  const markReady = useCallback(
    async (idempotencyKey: string) => {
      const updated = await markTicketReady(idempotencyKey);
      if (updated) {
        setTickets((prev) => mergeTicketLists(prev, [updated]));
      }
      await refreshPendingCount();
      return updated;
    },
    [refreshPendingCount]
  );

  const markDelivered = useCallback(
    async (idempotencyKey: string) => {
      const updated = await markTicketDelivered(idempotencyKey);
      if (updated) {
        setTickets((prev) => mergeTicketLists(prev, [updated]));
      }
      await refreshPendingCount();
      return updated;
    },
    [refreshPendingCount]
  );

  const fulfillBar = useCallback(
    async (idempotencyKey: string) => {
      const updated = await markFulfilledBar(idempotencyKey);
      if (updated) {
        setTickets((prev) => mergeTicketLists(prev, [updated]));
      }
      await refreshPendingCount();
      return updated;
    },
    [refreshPendingCount]
  );

  const recallTicket = useCallback(
    async (idempotencyKey: string) => {
      const updated = await reopenTicket(idempotencyKey);
      if (updated) {
        setTickets((prev) => mergeTicketLists(prev, [updated]));
      }
      await refreshPendingCount();
      return updated;
    },
    [refreshPendingCount]
  );

  const resetDemoQueue = useCallback(async () => {
    await clearOfflineQueue();
    writeLocalTickets([], true);
    setTickets([]);
    setPendingOfflineCount(0);
  }, []);

  const resetDemoSession = useCallback(async () => {
    await resetDemoPatronsAndTickets(venueId);
    setTickets([]);
    setPendingOfflineCount(0);
    setDemoZeroBaseSpend(true);
  }, [venueId]);

  return {
    tickets,
    pendingOfflineCount,
    isOnline: isOnline && !simulateOffline,
    browserOnline: isOnline,
    demoMode,
    demoZeroBaseSpend,
    hydrated,
    simulateOffline,
    setSimulateOffline,
    submit,
    fulfillManually,
    markReady,
    markDelivered,
    fulfillBar,
    recallTicket,
    flushQueue: syncFlush,
    resetDemoQueue,
    resetDemoSession,
  };
}
