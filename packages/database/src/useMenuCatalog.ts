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

function readLocal86Overrides(): Record<string, boolean> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(MENU_86_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, boolean>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocal86Overrides(overrides: Record<string, boolean>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MENU_86_STORAGE_KEY, JSON.stringify(overrides));
    window.dispatchEvent(new CustomEvent(MENU_86_LOCAL_EVENT, { detail: overrides }));
    if ('BroadcastChannel' in window) {
      const bc = new BroadcastChannel(MENU_86_CHANNEL_NAME);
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
    const hasOverride = Object.prototype.hasOwnProperty.call(overrides, item.slug);
    const isAvailable = hasOverride
      ? overrides[item.slug]
      : !isItemOutOfStock(item);
    return {
      ...item,
      is_available: isAvailable,
      eighty_sixed: !isAvailable,
    };
  });
}

let cachedRemoteMenu: DrinkCatalogItem[] | null = null;
let remoteMenuUnavailable = false;

/**
 * Returns Interpol Cebu's complete menu catalog immediately from local fallback,
 * hydrates live from Supabase `public.menu_items`, subscribes to Realtime 86 changes,
 * and exposes `toggleItemAvailability(slug)` syncing both `is_available` and `eighty_sixed`.
 */
export function useLiveMenuCatalog(): {
  items: DrinkCatalogItem[];
  outOfStockSlugs: Record<string, true>;
  source: 'fallback' | 'supabase';
  toggleItemAvailability: (
    slug: string,
    nextAvailable?: boolean
  ) => Promise<ToggleAvailabilityResult>;
} {
  const [baseItems, setBaseItems] = useState<DrinkCatalogItem[]>(
    () => cachedRemoteMenu ?? INTERPOL_MENU_CATALOG
  );
  const [overrides, setOverrides] = useState<Record<string, boolean>>(() =>
    readLocal86Overrides()
  );
  const [source, setSource] = useState<'fallback' | 'supabase'>(() =>
    cachedRemoteMenu ? 'supabase' : 'fallback'
  );

  // Sync local overrides across tabs & components
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setOverrides(readLocal86Overrides());

    const handleLocalEvent = () => {
      setOverrides(readLocal86Overrides());
    };
    const handleStorage = (e: StorageEvent) => {
      if (e.key === MENU_86_STORAGE_KEY) {
        setOverrides(readLocal86Overrides());
      }
    };

    window.addEventListener(MENU_86_LOCAL_EVENT, handleLocalEvent);
    window.addEventListener('storage', handleStorage);

    let bc: BroadcastChannel | null = null;
    if ('BroadcastChannel' in window) {
      try {
        bc = new BroadcastChannel(MENU_86_CHANNEL_NAME);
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
      window.removeEventListener(MENU_86_LOCAL_EVENT, handleLocalEvent);
      window.removeEventListener('storage', handleStorage);
      bc?.close();
    };
  }, []);

  // Hydrate all menu_items from Supabase & subscribe to live Realtime 86 updates
  useEffect(() => {
    const supabase = createNixSupabaseClient();
    if (!supabase) return;

    let cancelled = false;

    const fetchRemoteMenu = async () => {
      if (remoteMenuUnavailable) return;
      try {
        const { data, error } = await supabase
          .from('menu_items')
          .select('*')
          .order('sort_order', { ascending: true });

        if (cancelled) return;

        if (error || !Array.isArray(data) || data.length === 0) {
          if (error) {
            remoteMenuUnavailable = true;
          }
          return;
        }

        const remoteRows = (data as MenuItemRow[]).map(mapRowToCatalogItem);
        const remoteBySlug = new Map(remoteRows.map((item) => [item.slug, item]));

        // Merge remote Supabase rows onto the full Interpol catalog so partial tables
        // (e.g., only a few 86'd rows upserted so far) never hide the rest of the menu.
        const merged: DrinkCatalogItem[] = INTERPOL_MENU_CATALOG.map((fallbackItem) => {
          const remote = remoteBySlug.get(fallbackItem.slug);
          return remote ?? fallbackItem;
        });
        for (const remoteItem of remoteRows) {
          if (!FALLBACK_BY_SLUG.has(remoteItem.slug)) {
            merged.push(remoteItem);
          }
        }

        cachedRemoteMenu = merged;
        setBaseItems(merged);
        setSource('supabase');

        // Overlay authoritative Supabase availability states into local overrides
        const syncedOverrides: Record<string, boolean> = { ...readLocal86Overrides() };
        for (const item of remoteRows) {
          syncedOverrides[item.slug] = item.is_available !== false;
        }
        setOverrides(syncedOverrides);
        writeLocal86Overrides(syncedOverrides);
      } catch {
        remoteMenuUnavailable = true;
      }
    };

    if (!remoteMenuUnavailable) {
      void fetchRemoteMenu();
    }

    const uniqueChannelName = `nix_menu_items_86_${Date.now()}_${Math.random()
      .toString(36)
      .slice(2, 9)}`;
    const channel = supabase
      .channel(uniqueChannelName)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'menu_items' },
        (payload) => {
          const row = payload.new as Partial<MenuItemRow>;
          if (!row?.slug && !row?.id) return;
          const nextAvail =
            row.eighty_sixed === true ? false : row.is_available !== false;

          setBaseItems((prev) => {
            const exists = prev.some(
              (it) =>
                (row.slug && it.slug === row.slug) || (row.id && it.id === row.id)
            );
            const next = exists
              ? prev.map((it) =>
                  (row.slug && it.slug === row.slug) || (row.id && it.id === row.id)
                    ? { ...it, is_available: nextAvail, eighty_sixed: !nextAvail }
                    : it
                )
              : row.slug
                ? [...prev, mapRowToCatalogItem(row as MenuItemRow, prev.length)]
                : prev;
            cachedRemoteMenu = next;
            return next;
          });
          if (row.slug) {
            setOverrides((prev) => ({ ...prev, [row.slug!]: nextAvail }));
          }
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, []);

  const items = useMemo(
    () => applyAvailabilityOverrides(baseItems, overrides),
    [baseItems, overrides]
  );

  const outOfStockSlugs = useMemo(() => {
    const map: Record<string, true> = {};
    for (const item of items) {
      if (isItemOutOfStock(item)) {
        map[item.slug] = true;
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
        ...readLocal86Overrides(),
        [resolvedSlug]: targetAvailable,
      };
      setOverrides(nextOverrides);
      writeLocal86Overrides(nextOverrides);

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
        if (cachedRemoteMenu) {
          cachedRemoteMenu = next;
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

      const baseRow = {
        slug: resolvedSlug,
        name: current?.name || resolvedSlug,
        category: current?.category || 'whisky',
        bottle_price: current?.bottle_price ?? current?.unit_price_php ?? 0,
        shot_price: current?.shot_price ?? null,
        variants: current?.variants ?? null,
        image_url: current?.imageUrl || '/menu/grey-goose.png',
        sort_order: current?.sort_order ?? 999,
      };

      const runUpsert = async (availabilityPatch: Record<string, boolean>) => {
        return supabase
          .from('menu_items')
          .upsert(
            {
              ...baseRow,
              ...availabilityPatch,
            },
            { onConflict: 'slug' }
          )
          .select('id, slug, is_available');
      };

      try {
        let { data, error } = await runUpsert({
          is_available: targetAvailable,
          eighty_sixed: targetOutOfStock,
        });

        // Fallback if eighty_sixed column hasn't been added by migration yet
        if (error && /eighty_sixed/i.test(error.message || '')) {
          const retry = await runUpsert({ is_available: targetAvailable });
          data = retry.data;
          error = retry.error;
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
    [items]
  );

  return { items, outOfStockSlugs, source, toggleItemAvailability };
}
