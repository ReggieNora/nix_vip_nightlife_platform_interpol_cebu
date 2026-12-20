'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createNixSupabaseClient, isNixDemoMode } from './client';
import {
  clearOfflineQueue,
  DEMO_ZERO_SPEND_KEY,
  fetchLocalBridgeTickets,
  flushOfflineQueue,
  getPendingOfflineTickets,
  isSupabaseMissingTableError,
  markFulfilledBar,
  markFulfilledManually,
  markTicketDelivered,
  markTicketPickedUp,
  markTicketPreparing,
  markTicketReady,
  readDemoZeroSpendFlag,
  readLocalTickets,
  reopenTicket,
  resetDemoPatronsAndTickets,
  settleBoothTickets,
  submitTicket,
  TICKETS_CHANNEL_NAME,
  TICKETS_LOCAL_EVENT,
  TICKETS_STORAGE_KEY,
  upsertLocalTicket,
  writeDemoZeroSpendFlag,
  writeLocalTickets,
  type SettleBoothTicketsInput,
  type SubmitTicketInput,
  type TicketBroadcastMessage,
} from './offlineQueue';
import type { DrinkTicket, DrinkTicketStatus } from './types';

export type SupabaseSyncStatus = 'live_supabase' | 'table_missing' | 'local_demo' | 'offline';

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

const SETTLED_STATUSES = new Set<DrinkTicketStatus>(['settled', 'paid', 'closed']);

function sortTicketsOldestFirst(list: DrinkTicket[]): DrinkTicket[] {
  return [...list].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );
}

function getTicketTimestamp(ticket: DrinkTicket): number {
  const ts = new Date(ticket.updated_at || ticket.created_at).getTime();
  return Number.isFinite(ts) ? ts : 0;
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
    // Terminal settled/paid/closed status always wins over non-settled status regardless of device clock skew
    if (existing && SETTLED_STATUSES.has(existing.status) && !SETTLED_STATUSES.has(t.status)) {
      if (t.status !== 'sent') continue;
    }
    // Preserve newer optimistic/remote status updates over older in-flight poll snapshots
    if (
      existing &&
      !(SETTLED_STATUSES.has(t.status) && !SETTLED_STATUSES.has(existing.status)) &&
      getTicketTimestamp(t) < getTicketTimestamp(existing)
    ) {
      continue;
    }
    const isReopened = t.status === 'sent';
    byKey.set(t.idempotency_key, {
      ...existing,
      ...t,
      ready_at: isReopened ? null : (t.ready_at ?? existing?.ready_at ?? null),
      picked_up_at: isReopened ? null : (t.picked_up_at ?? existing?.picked_up_at ?? null),
      delivered_at: isReopened ? null : (t.delivered_at ?? existing?.delivered_at ?? null),
    });
  }
  return sortTicketsOldestFirst(Array.from(byKey.values()));
}

function reconcileWithRemoteTickets(prev: DrinkTicket[], remote: DrinkTicket[]): DrinkTicket[] {
  const remoteKeys = new Set(remote.map((t) => t.idempotency_key));
  const retainedLocal = prev.filter(
    (t) => t.status === 'cached' || t.status === 'pending' || remoteKeys.has(t.idempotency_key)
  );
  return mergeTicketLists(retainedLocal, remote);
}

function mapSupabaseTicketRow(row: Record<string, unknown>): DrinkTicket {
  const id = String(row.id);
  const idempotencyKey = String(row.idempotency_key ?? id);
  const tableId = String(row.table_id ?? row.booth_id ?? '').trim().toUpperCase() || 'VIP';
  return {
    id,
    idempotency_key: idempotencyKey,
    table_id: tableId,
    booking_id: row.booking_id ? String(row.booking_id) : null,
    items: Array.isArray(row.items) ? (row.items as DrinkTicket['items']) : [],
    total_amount: row.total_amount != null ? Number(row.total_amount) : null,
    status: row.status as DrinkTicket['status'],
    created_at: String(row.created_at),
    updated_at: row.updated_at ? String(row.updated_at) : undefined,
    ready_at: row.ready_at ? String(row.ready_at) : null,
    delivered_at: row.delivered_at ? String(row.delivered_at) : null,
    venue_id: row.venue_id ? String(row.venue_id) : 'interpol-cebu',
    staff_name: row.staff_name
      ? String(row.staff_name)
      : row.server_name
        ? String(row.server_name)
        : 'VIP Server',
    notes: row.notes ? String(row.notes) : undefined,
  };
}

function rowMatchesVenue(
  row: Record<string, unknown>,
  venueIdOrAliases: string | Set<string>
): boolean {
  if (!row.venue_id) return true;
  const rowVenue = String(row.venue_id);
  if (typeof venueIdOrAliases === 'string') {
    return rowVenue === venueIdOrAliases;
  }
  return venueIdOrAliases.has(rowVenue);
}

export interface UseLiveTicketsOptions {
  venueId?: string;
  seedDemoTickets?: DrinkTicket[];
  pollIntervalMs?: number;
}

export function useLiveTickets(options: UseLiveTicketsOptions = {}) {
  const venueId = options.venueId || 'interpol-cebu';
  const pollIntervalMs = options.pollIntervalMs ?? 2000;
  const demoMode = isNixDemoMode();

  const [tickets, setTickets] = useState<DrinkTicket[]>([]);
  const [pendingOfflineCount, setPendingOfflineCount] = useState(0);
  const [isOnline, setIsOnline] = useState(true);
  const [simulateOffline, setSimulateOffline] = useState(false);
  const [demoZeroBaseSpend, setDemoZeroBaseSpend] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [supabaseSyncStatus, setSupabaseSyncStatus] = useState<SupabaseSyncStatus>(() =>
    demoMode ? 'local_demo' : 'live_supabase'
  );

  const simulateOfflineRef = useRef(simulateOffline);
  simulateOfflineRef.current = simulateOffline;
  const lastResetVersionRef = useRef<number>(0);
  const venueAliasesRef = useRef<Set<string>>(new Set([venueId]));

  useEffect(() => {
    const nextAliases = new Set<string>([venueId]);
    venueAliasesRef.current = nextAliases;
    if (demoMode) return;
    const supabase = createNixSupabaseClient();
    if (!supabase) return;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(venueId);
    let cancelled = false;
    void (async () => {
      try {
        const query = supabase
          .from('venues')
          .select('id, slug')
          .eq(isUuid ? 'id' : 'slug', venueId)
          .maybeSingle();
        const { data, error } = await query;
        if (!cancelled && !error && data) {
          if (data.id) nextAliases.add(String(data.id));
          if (data.slug) nextAliases.add(String(data.slug));
          venueAliasesRef.current = new Set(nextAliases);
        }
      } catch {
        // Ignore lookup error
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [venueId, demoMode]);

  const refreshPendingCount = useCallback(async () => {
    const pending = await getPendingOfflineTickets();
    setPendingOfflineCount(pending.length);
  }, []);

  const syncFlush = useCallback(async () => {
    if (simulateOfflineRef.current) return [];
    const flushed = await flushOfflineQueue({ simulateOffline: false });
    if (flushed.length > 0) {
      setTickets((prev) => {
        const merged = mergeTicketLists(prev, flushed);
        writeLocalTickets(merged, false);
        return merged;
      });
    }
    await refreshPendingCount();
    return flushed;
  }, [refreshPendingCount]);

  // 1. Initial load (localStorage + IndexedDB + local cross-port bridge or live Supabase)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsOnline(navigator.onLine);

    let cancelled = false;

    const hydrate = async () => {
      const isDefaultDemo = venueId === 'interpol-cebu';
      let zeroSpend = isDefaultDemo ? readDemoZeroSpendFlag() : true;
      const hasStoredKey = window.localStorage.getItem(TICKETS_STORAGE_KEY) !== null;
      let local = readLocalTickets().filter((t) =>
        rowMatchesVenue(t as unknown as Record<string, unknown>, venueAliasesRef.current)
      );
      const queued = (await getPendingOfflineTickets()).filter((t) =>
        rowMatchesVenue(t as unknown as Record<string, unknown>, venueAliasesRef.current)
      );

      if (demoMode) {
        setSupabaseSyncStatus('local_demo');
        if (isDefaultDemo) {
          const bridge = await fetchLocalBridgeTickets(venueId);
          if (cancelled) return;

          if (bridge) {
            if (bridge.resetVersion > 0) {
              lastResetVersionRef.current = bridge.resetVersion;
            }
            if (bridge.zeroBaseSpend) {
              zeroSpend = true;
              writeDemoZeroSpendFlag(true);
            }
            if (bridge.tickets.length > 0) {
              local = mergeTicketLists(local, bridge.tickets);
              writeLocalTickets(local, false);
            } else if (bridge.zeroBaseSpend && bridge.resetVersion > 0) {
              local = [];
              writeLocalTickets([], false);
            }
          }

          if (!hasStoredKey && !zeroSpend && local.length === 0 && options.seedDemoTickets?.length) {
            local = sortTicketsOldestFirst(options.seedDemoTickets);
            writeLocalTickets(local, false);
          }
        }

        setDemoZeroBaseSpend(zeroSpend);
        setTickets(mergeTicketLists(local, queued));
        setPendingOfflineCount(queued.length);
        setHydrated(true);
        return;
      }

      setDemoZeroBaseSpend(zeroSpend);
      setTickets(mergeTicketLists(local, queued));
      setPendingOfflineCount(queued.length);

      const supabase = createNixSupabaseClient();
      if (!supabase) {
        setSupabaseSyncStatus('local_demo');
      } else {
        const { data, error } = await supabase
          .from('drink_tickets')
          .select('*')
          .order('created_at', { ascending: true })
          .limit(100);

        if (!cancelled) {
          if (!error && data) {
            setSupabaseSyncStatus('live_supabase');
            const remote = data
              .filter((row) => rowMatchesVenue(row as Record<string, unknown>, venueAliasesRef.current))
              .map((row) => mapSupabaseTicketRow(row as Record<string, unknown>));
            setTickets((prev) => {
              const merged = reconcileWithRemoteTickets(prev, remote);
              writeLocalTickets(merged, false);
              return merged;
            });
          } else if (error && isSupabaseMissingTableError(error)) {
            console.error('[useLiveTickets] Supabase drink_tickets table missing or unreachable:', error);
            setSupabaseSyncStatus('table_missing');
            const bridge = await fetchLocalBridgeTickets(venueId);
            if (!cancelled && bridge && bridge.tickets.length > 0) {
              setTickets((prev) => {
                const merged = mergeTicketLists(prev, bridge.tickets);
                writeLocalTickets(merged, false);
                return merged;
              });
            }
          } else if (error) {
            console.error('[useLiveTickets] Supabase drink_tickets select failed:', error);
            setSupabaseSyncStatus(navigator.onLine ? 'table_missing' : 'offline');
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

  // 2. BroadcastChannel + localStorage + CustomEvent sync across same-origin browser tabs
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

  // 3. Live Supabase Realtime subscription (INSERT, UPDATE & DELETE) + 2s polling fallback
  //    (and in Demo Mode, 2s cross-port /api/drink-tickets bridge polling)
  useEffect(() => {
    const syncFromLocalBridge = async () => {
      const bridge = await fetchLocalBridgeTickets(venueId);
      if (!bridge) return;

      if (bridge.resetVersion > lastResetVersionRef.current) {
        lastResetVersionRef.current = bridge.resetVersion;
        writeDemoZeroSpendFlag(bridge.zeroBaseSpend);
        setDemoZeroBaseSpend(bridge.zeroBaseSpend);
        const nextList = sortTicketsOldestFirst(bridge.tickets);
        writeLocalTickets(nextList, false);
        setTickets(nextList);
        return;
      }

      if (bridge.zeroBaseSpend) {
        setDemoZeroBaseSpend(true);
      }

      if (bridge.tickets.length > 0) {
        setTickets((prev) => {
          const merged = mergeTicketLists(prev, bridge.tickets);
          writeLocalTickets(merged, false);
          return merged;
        });
      }
    };

    if (demoMode) {
      setSupabaseSyncStatus('local_demo');
      const bridgePollId = setInterval(() => {
        if (typeof navigator !== 'undefined' && !navigator.onLine) return;
        if (simulateOfflineRef.current) return;
        void syncFromLocalBridge();
      }, pollIntervalMs);

      return () => {
        clearInterval(bridgePollId);
      };
    }

    const supabase = createNixSupabaseClient();
    if (!supabase) {
      setSupabaseSyncStatus('local_demo');
      const bridgePollId = setInterval(() => {
        if (typeof navigator !== 'undefined' && !navigator.onLine) return;
        if (simulateOfflineRef.current) return;
        void syncFromLocalBridge();
      }, pollIntervalMs);

      return () => {
        clearInterval(bridgePollId);
      };
    }

    const handleRealtimeRow = (row: Record<string, unknown> | undefined) => {
      if (!row || (!row.idempotency_key && !row.id)) return;
      if (!rowMatchesVenue(row, venueAliasesRef.current)) return;
      setSupabaseSyncStatus('live_supabase');
      const mapped = mapSupabaseTicketRow(row);
      upsertLocalTicket(mapped, false);
      setTickets((prev) => mergeTicketLists(prev, [mapped]));
    };

    const handleRealtimeDelete = (oldRow: Record<string, unknown> | undefined) => {
      if (!oldRow) return;
      const oldKey = oldRow.idempotency_key ? String(oldRow.idempotency_key) : null;
      const oldId = oldRow.id ? String(oldRow.id) : null;
      if (!oldKey && !oldId) return;

      setTickets((prev) => {
        const next = prev.filter(
          (t) =>
            (oldKey ? t.idempotency_key !== oldKey : true) &&
            (oldId ? t.id !== oldId : true)
        );
        writeLocalTickets(next, false);
        return next;
      });
    };

    const channel = supabase
      .channel(`nix-drink-tickets-${venueId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'drink_tickets',
        },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            handleRealtimeDelete(payload.old as Record<string, unknown> | undefined);
          } else {
            handleRealtimeRow(payload.new as Record<string, unknown> | undefined);
          }
        }
      )
      .subscribe();

    // 2-second background fetch fallback guarantees convergence even if Realtime publication
    // is not yet enabled on `public.drink_tickets` or club Wi-Fi drops WebSocket frames.
    // Backs off for 30s on 404/400 schema errors so optional/unmigrated tables never spam console.
    let supabasePollBackoffUntil = 0;
    const pollId = setInterval(async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (simulateOfflineRef.current) return;

      if (Date.now() < supabasePollBackoffUntil) {
        await syncFromLocalBridge();
        return;
      }

      const { data, error } = await supabase
        .from('drink_tickets')
        .select('*')
        .order('created_at', { ascending: true })
        .limit(100);

      if (!error && data) {
        supabasePollBackoffUntil = 0;
        setSupabaseSyncStatus('live_supabase');
        const remote = data
          .filter((row) => rowMatchesVenue(row as Record<string, unknown>, venueAliasesRef.current))
          .map((row) => mapSupabaseTicketRow(row as Record<string, unknown>));
        setTickets((prev) => {
          const merged = reconcileWithRemoteTickets(prev, remote);
          writeLocalTickets(merged, false);
          return merged;
        });
      } else if (error && isSupabaseMissingTableError(error)) {
        console.error('[useLiveTickets] Poll drink_tickets table missing:', error);
        supabasePollBackoffUntil = Date.now() + 30_000;
        setSupabaseSyncStatus('table_missing');
        await syncFromLocalBridge();
      } else if (error) {
        console.error('[useLiveTickets] Poll drink_tickets select failed:', error);
        supabasePollBackoffUntil = Date.now() + 30_000;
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

  const markPreparing = useCallback(
    async (idempotencyKey: string) => {
      const updated = await markTicketPreparing(idempotencyKey);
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

  const markPickedUp = useCallback(
    async (idempotencyKey: string) => {
      const updated = await markTicketPickedUp(idempotencyKey);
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

  const settleBooth = useCallback(
    async (input: SettleBoothTicketsInput) => {
      const settled = await settleBoothTickets({
        ...input,
        venueId: input.venueId || venueId,
      });
      if (settled.length > 0) {
        setTickets((prev) => mergeTicketLists(prev, settled));
      }
      await refreshPendingCount();
      return settled;
    },
    [refreshPendingCount, venueId]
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

  const resolvedSyncStatus: SupabaseSyncStatus =
    !isOnline || simulateOffline
      ? 'offline'
      : demoMode
        ? 'local_demo'
        : supabaseSyncStatus;

  return {
    tickets,
    pendingOfflineCount,
    isOnline: isOnline && !simulateOffline,
    browserOnline: isOnline,
    demoMode,
    supabaseSyncStatus: resolvedSyncStatus,
    demoZeroBaseSpend,
    hydrated,
    simulateOffline,
    setSimulateOffline,
    submit,
    fulfillManually,
    markPreparing,
    markReady,
    markPickedUp,
    markDelivered,
    fulfillBar,
    recallTicket,
    settleBooth,
    flushQueue: syncFlush,
    resetDemoQueue,
    resetDemoSession,
  };
}
