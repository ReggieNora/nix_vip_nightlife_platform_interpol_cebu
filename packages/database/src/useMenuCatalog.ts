'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createNixSupabaseClient } from './client';
import { INTERPOL_MENU_CATALOG } from './catalog';
import type { DrinkCatalogCategory, DrinkCatalogItem, MenuItemRow } from './types';

const VALID_CATEGORIES = new Set<DrinkCatalogCategory>([
  'whisky',
  'scotch',
  'bourbon',
  'tequila',
  'vodka',
  'gin',
  'liqueur',
  'champagne',
  'cognac',
  'wines',
  'beers',
  'cocktails',
  'mixers',
  'food',
  'tobacco',
]);

const MENU_86_STORAGE_KEY = 'nix_menu_86_overrides_v1';
const MENU_86_CHANNEL_NAME = 'nix_menu_86_sync_v1';
const MENU_86_LOCAL_EVENT = 'nix:menu_86:updated';

const FALLBACK_BY_SLUG = new Map<string, DrinkCatalogItem>(
  INTERPOL_MENU_CATALOG.map((item) => [item.slug, item])
);

export interface ToggleAvailabilityResult {
  ok: boolean;
  isAvailable: boolean;
  updatedCount: number;
  error: string | null;
}

export function slugifyMenuKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function menuKeysMatch(
  item: Pick<DrinkCatalogItem, 'id' | 'slug' | 'name'>,
  row: { id?: string; slug?: string; name?: string }
): boolean {
  if (row.id && item.id && row.id === item.id) return true;
  const itemSlug = slugifyMenuKey(item.slug);
  const itemNameKey = slugifyMenuKey(item.name);
  if (row.slug) {
    const rowSlug = slugifyMenuKey(row.slug);
    if (rowSlug && (rowSlug === itemSlug || rowSlug === itemNameKey)) return true;
  }
  if (row.name) {
    const rowNameKey = slugifyMenuKey(row.name);
    if (rowNameKey && (rowNameKey === itemSlug || rowNameKey === itemNameKey)) return true;
  }
  return false;
}

export function isItemOutOfStock(item: Pick<DrinkCatalogItem, 'is_available' | 'eighty_sixed'>): boolean {
  return item.is_available === false || item.eighty_sixed === true;
}

function mapRowToCatalogItem(row: MenuItemRow, idx: number): DrinkCatalogItem {
  const fallback = FALLBACK_BY_SLUG.get(row.slug);
  const rawCat = String(row.category || '').toLowerCase() as DrinkCatalogCategory;
  const category: DrinkCatalogCategory = VALID_CATEGORIES.has(rawCat)
    ? rawCat
    : (fallback?.category ?? 'whisky');
  const bottlePrice = Number(row.bottle_price) || fallback?.bottle_price || 0;
  const shotPrice =
    row.shot_price !== null && row.shot_price !== undefined && Number(row.shot_price) > 0
      ? Number(row.shot_price)
      : (fallback?.shot_price ?? null);
  const variants =
    Array.isArray(row.variants) && row.variants.length > 0
      ? row.variants.map((v) => String(v))
      : fallback?.variants;
  const isAvailable = row.eighty_sixed === true ? false : row.is_available !== false;

  return {
    id: row.id,
    sku_id: row.slug,
    slug: row.slug,
    name: row.name || fallback?.name || row.slug,
    shortName: fallback?.shortName || row.name || row.slug,
    category,
    unit_price_php: bottlePrice,
    bottle_price: bottlePrice,
    shot_price: shotPrice,
    variants,
    badge: fallback?.badge,
    imageUrl: row.image_url || fallback?.imageUrl || '/menu/grey-goose.png',
    is_available: isAvailable,
    eighty_sixed: !isAvailable,
    sort_order: Number(row.sort_order) || fallback?.sort_order || idx + 1,
  };
}

function getMenu86StorageKey(venueId: string): string {
  return `${MENU_86_STORAGE_KEY}:${venueId}`;
}

function getMenu86ChannelName(venueId: string): string {
  return `${MENU_86_CHANNEL_NAME}:${venueId}`;
}

function getMenu86LocalEvent(venueId: string): string {
  return `${MENU_86_LOCAL_EVENT}:${venueId}`;
}

function readLocal86Overrides(venueId: string): Record<string, boolean> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(getMenu86StorageKey(venueId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, boolean>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocal86Overrides(overrides: Record<string, boolean>, venueId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getMenu86StorageKey(venueId), JSON.stringify(overrides));
    window.dispatchEvent(new CustomEvent(getMenu86LocalEvent(venueId), { detail: overrides }));
    if ('BroadcastChannel' in window) {
      const bc = new BroadcastChannel(getMenu86ChannelName(venueId));
      bc.postMessage({ type: 'MENU_86_UPDATE', overrides });
      bc.close();
    }
  } catch {
    // Ignore storage/channel errors
  }
}

function applyAvailabilityOverrides(
  baseItems: DrinkCatalogItem[],
  overrides: Record<string, boolean>
): DrinkCatalogItem[] {
  return baseItems.map((item) => {
    const nameKey = slugifyMenuKey(item.name);
    const hasSlugOverride = Object.prototype.hasOwnProperty.call(overrides, item.slug);
    const hasNameOverride = Object.prototype.hasOwnProperty.call(overrides, nameKey);
    const isAvailable = hasSlugOverride
      ? overrides[item.slug]
      : hasNameOverride
        ? overrides[nameKey]
        : !isItemOutOfStock(item);
    return {
      ...item,
      is_available: isAvailable,
      eighty_sixed: !isAvailable,
    };
  });
}

const cachedRemoteMenuByVenue: Record<string, DrinkCatalogItem[]> = {};
let remoteMenuUnavailable = false;

/**
 * Returns a venue's complete menu catalog immediately from local fallback,
 * hydrates live from Supabase `public.menu_items`, subscribes to Realtime 86 changes,
 * and exposes `toggleItemAvailability(slug)` syncing both `is_available` and `eighty_sixed`.
 */
export function useLiveMenuCatalog(venueId = 'interpol-cebu'): {
  items: DrinkCatalogItem[];
  outOfStockSlugs: Record<string, true>;
  source: 'fallback' | 'supabase';
  toggleItemAvailability: (
    slug: string,
    nextAvailable?: boolean
  ) => Promise<ToggleAvailabilityResult>;
} {
  const normalizedVenueId = venueId?.trim() || 'interpol-cebu';
  const [baseItems, setBaseItems] = useState<DrinkCatalogItem[]>(
    () => cachedRemoteMenuByVenue[normalizedVenueId] ?? INTERPOL_MENU_CATALOG
  );
  const [overrides, setOverrides] = useState<Record<string, boolean>>(() =>
    readLocal86Overrides(normalizedVenueId)
  );
  const [source, setSource] = useState<'fallback' | 'supabase'>(() =>
    cachedRemoteMenuByVenue[normalizedVenueId] ? 'supabase' : 'fallback'
  );

  useEffect(() => {
    setBaseItems(cachedRemoteMenuByVenue[normalizedVenueId] ?? INTERPOL_MENU_CATALOG);
    setOverrides(readLocal86Overrides(normalizedVenueId));
    setSource(cachedRemoteMenuByVenue[normalizedVenueId] ? 'supabase' : 'fallback');
  }, [normalizedVenueId]);

  // Sync local overrides across tabs & components for this venue
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setOverrides(readLocal86Overrides(normalizedVenueId));

    const storageKey = getMenu86StorageKey(normalizedVenueId);
    const localEvent = getMenu86LocalEvent(normalizedVenueId);
    const channelName = getMenu86ChannelName(normalizedVenueId);

    const handleLocalEvent = () => {
      setOverrides(readLocal86Overrides(normalizedVenueId));
    };
    const handleStorage = (e: StorageEvent) => {
      if (e.key === storageKey) {
        setOverrides(readLocal86Overrides(normalizedVenueId));
      }
    };

    window.addEventListener(localEvent, handleLocalEvent);
    window.addEventListener('storage', handleStorage);

    let bc: BroadcastChannel | null = null;
    if ('BroadcastChannel' in window) {
      try {
        bc = new BroadcastChannel(channelName);
        bc.onmessage = (event) => {
          const msg = event.data as {
            type?: string;
            overrides?: Record<string, boolean>;
          };
          if (msg?.type === 'MENU_86_UPDATE' && msg.overrides) {
            setOverrides(msg.overrides);
          }
        };
      } catch {
        // Ignore BroadcastChannel errors
      }
    }

    return () => {
      window.removeEventListener(localEvent, handleLocalEvent);
      window.removeEventListener('storage', handleStorage);
      bc?.close();
    };
  }, [normalizedVenueId]);

  // Hydrate all menu_items from Supabase & subscribe to live Realtime 86 updates
  useEffect(() => {
    const supabase = createNixSupabaseClient();
    if (!supabase) return;

    let cancelled = false;
    const isDefaultInterpol = normalizedVenueId === 'interpol-cebu';

    const rowBelongsToVenue = (row: { venue_slug?: string | null }) => {
      const rowVenue = row.venue_slug ? String(row.venue_slug).trim() : '';
      if (!rowVenue) return isDefaultInterpol;
      return rowVenue === normalizedVenueId;
    };

    const fetchRemoteMenu = async () => {
      if (remoteMenuUnavailable) return;
      try {
        const { data, error } = await supabase
          .from('menu_items')
          .select('*')
          .order('sort_order', { ascending: true });

        if (cancelled) return;

        if (error) {
          if (/does not exist|relation/i.test(error.message || '')) {
            remoteMenuUnavailable = true;
          }
          return;
        }
        if (!Array.isArray(data) || data.length === 0) {
          return;
        }

        const scopedRows = (data as (MenuItemRow & { venue_slug?: string | null })[]).filter(
          rowBelongsToVenue
        );
        if (scopedRows.length === 0) {
          return;
        }

        const remoteRows = scopedRows.map(mapRowToCatalogItem);

        // Merge remote Supabase rows onto the full Interpol catalog by BOTH slug and normalized name
        const matchedRemoteSlugs = new Set<string>();
        const merged: DrinkCatalogItem[] = INTERPOL_MENU_CATALOG.map((fallbackItem) => {
          const remote = remoteRows.find((r) => menuKeysMatch(fallbackItem, r));
          if (remote) {
            matchedRemoteSlugs.add(remote.slug);
            return {
              ...fallbackItem,
              id: remote.id ?? fallbackItem.id,
              is_available: remote.is_available,
              eighty_sixed: remote.eighty_sixed,
              bottle_price: remote.bottle_price || fallbackItem.bottle_price,
              unit_price_php: remote.unit_price_php || fallbackItem.unit_price_php,
              shot_price: remote.shot_price ?? fallbackItem.shot_price,
              imageUrl: remote.imageUrl || fallbackItem.imageUrl,
            };
          }
          return fallbackItem;
        });
        for (const remoteItem of remoteRows) {
          if (!matchedRemoteSlugs.has(remoteItem.slug)) {
            merged.push(remoteItem);
          }
        }

        cachedRemoteMenuByVenue[normalizedVenueId] = merged;
        setBaseItems(merged);
        setSource('supabase');

        // Overlay authoritative Supabase availability states into local overrides
        const syncedOverrides: Record<string, boolean> = { ...readLocal86Overrides(normalizedVenueId) };
        for (const item of merged) {
          if (matchedRemoteSlugs.has(item.slug) || remoteRows.some((r) => menuKeysMatch(item, r))) {
            const avail = !isItemOutOfStock(item);
            syncedOverrides[item.slug] = avail;
            syncedOverrides[slugifyMenuKey(item.name)] = avail;
          }
        }
        setOverrides(syncedOverrides);
      } catch {
        // Ignore transient network errors; next poll/realtime will retry
      }
    };

    if (!remoteMenuUnavailable) {
      void fetchRemoteMenu();
    }

    // Lightweight 4s poll fallback so cross-port / cross-device 86'd changes always propagate
    const pollId = window.setInterval(() => {
      if (!remoteMenuUnavailable && document.visibilityState !== 'hidden') {
        void fetchRemoteMenu();
      }
    }, 4000);

    const uniqueChannelName = `nix_menu_items_86_${normalizedVenueId}_${Date.now()}_${Math.random()
      .toString(36)
      .slice(2, 9)}`;
    const channel = supabase
      .channel(uniqueChannelName)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'menu_items' },
        (payload) => {
          const row = payload.new as Partial<MenuItemRow> & { venue_slug?: string | null };
          if (!row?.slug && !row?.id && !row?.name) return;
          if (!rowBelongsToVenue(row)) return;
          const nextAvail =
            row.eighty_sixed === true ? false : row.is_available !== false;

          setBaseItems((prev) => {
            const exists = prev.some((it) => menuKeysMatch(it, row));
            const next = exists
              ? prev.map((it) =>
                  menuKeysMatch(it, row)
                    ? { ...it, is_available: nextAvail, eighty_sixed: !nextAvail }
                    : it
                )
              : row.slug
                ? [...prev, mapRowToCatalogItem(row as MenuItemRow, prev.length)]
                : prev;
            cachedRemoteMenuByVenue[normalizedVenueId] = next;
            return next;
          });
          setOverrides((prev) => {
            const next = { ...prev };
            if (row.slug) next[slugifyMenuKey(row.slug)] = nextAvail;
            if (row.slug) next[row.slug] = nextAvail;
            if (row.name) next[slugifyMenuKey(row.name)] = nextAvail;
            return next;
          });
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      window.clearInterval(pollId);
      void supabase.removeChannel(channel);
    };
  }, [normalizedVenueId]);

  const items = useMemo(
    () => applyAvailabilityOverrides(baseItems, overrides),
    [baseItems, overrides]
  );

  const outOfStockSlugs = useMemo(() => {
    const map: Record<string, true> = {};
    for (const item of items) {
      if (isItemOutOfStock(item)) {
        map[item.slug] = true;
        map[slugifyMenuKey(item.name)] = true;
      }
    }
    return map;
  }, [items]);

  const toggleItemAvailability = useCallback(
    async (
      slug: string,
      nextAvailable?: boolean
    ): Promise<ToggleAvailabilityResult> => {
      const current = items.find((i) => i.slug === slug || i.id === slug);
      const targetAvailable =
        typeof nextAvailable === 'boolean'
          ? nextAvailable
          : current
            ? isItemOutOfStock(current)
            : false;
      const targetOutOfStock = !targetAvailable;
      const resolvedSlug = current?.slug || slug;

      const nextOverrides = {
        ...readLocal86Overrides(normalizedVenueId),
        [resolvedSlug]: targetAvailable,
      };
      setOverrides(nextOverrides);
      writeLocal86Overrides(nextOverrides, normalizedVenueId);

      setBaseItems((prev) => {
        const next = prev.map((it) =>
          it.slug === resolvedSlug || (current?.id && it.id === current.id)
            ? {
                ...it,
                is_available: targetAvailable,
                eighty_sixed: targetOutOfStock,
              }
            : it
        );
        if (cachedRemoteMenuByVenue[normalizedVenueId]) {
          cachedRemoteMenuByVenue[normalizedVenueId] = next;
        }
        return next;
      });

      const supabase = createNixSupabaseClient();
      if (!supabase) {
        return {
          ok: true,
          isAvailable: targetAvailable,
          updatedCount: 1,
          error: null,
        };
      }

      // Explicitly map only known database columns (never spread raw client `item`)
      const payload: Record<string, unknown> = {
        slug: resolvedSlug,
        venue_slug: normalizedVenueId,
        name: current?.name || resolvedSlug,
        category: current?.category || 'whisky',
        bottle_price: current?.bottle_price ?? current?.unit_price_php ?? 0,
        shot_price: current?.shot_price ?? null,
        variants: current?.variants ?? null,
        image_url: current?.imageUrl || '/menu/grey-goose.png',
        sort_order: current?.sort_order ?? 999,
        is_available: targetAvailable,
        eighty_sixed: targetOutOfStock,
      };

      const runUpsert = async (rowPayload: Record<string, unknown>) => {
        return supabase
          .from('menu_items')
          .upsert(rowPayload, { onConflict: 'slug' })
          .select('id, slug, is_available');
      };

      try {
        let activePayload: Record<string, unknown> = { ...payload };
        let { data, error } = await runUpsert(activePayload);

        // If PostgREST reports an unknown column in schema cache (PGRST204 / 400),
        // strip that specific column and retry cleanly so 86 toggles never fail silently.
        for (let attempt = 0; attempt < 4 && error; attempt += 1) {
          const msg = error.message || '';
          const match =
            msg.match(/Could not find the '([^']+)' column/i) ||
            msg.match(/column "([^"]+)" of relation/i);
          const missingCol = match?.[1];
          if (missingCol && Object.prototype.hasOwnProperty.call(activePayload, missingCol)) {
            const nextPayload = { ...activePayload };
            delete nextPayload[missingCol];
            activePayload = nextPayload;
            const retry = await runUpsert(activePayload);
            data = retry.data;
            error = retry.error;
          } else {
            break;
          }
        }

        if (error) {
          return {
            ok: false,
            isAvailable: targetAvailable,
            updatedCount: 0,
            error: error.message,
          };
        }

        const updatedCount = Array.isArray(data) ? data.length : 0;
        if (updatedCount === 0) {
          return {
            ok: false,
            isAvailable: targetAvailable,
            updatedCount: 0,
            error:
              '0 rows upserted in Supabase (run 20261216_menu_items_86_realtime.sql to allow INSERT & UPDATE RLS on menu_items)',
          };
        }

        return {
          ok: true,
          isAvailable: targetAvailable,
          updatedCount,
          error: null,
        };
      } catch (err) {
        return {
          ok: false,
          isAvailable: targetAvailable,
          updatedCount: 0,
          error: err instanceof Error ? err.message : 'Supabase upsert failed',
        };
      }
    },
    [items, normalizedVenueId]
  );

  return { items, outOfStockSlugs, source, toggleItemAvailability };
}
