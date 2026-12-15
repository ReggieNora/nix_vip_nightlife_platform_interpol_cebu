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

  return {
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
    is_available: row.is_available !== false,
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
  if (Object.keys(overrides).length === 0) return baseItems;
  return baseItems.map((item) =>
    Object.prototype.hasOwnProperty.call(overrides, item.slug)
      ? { ...item, is_available: overrides[item.slug] }
      : item
  );
}

let cachedRemoteMenu: DrinkCatalogItem[] | null = null;
let remoteMenuUnavailable = false;

/**
 * Returns Interpol Cebu's complete menu catalog immediately from local fallback,
 * hydrates live from Supabase `public.menu_items`, subscribes to Realtime 86 changes,
 * and exposes `toggleItemAvailability(slug)` to 86 / restock items across all apps.
 */
export function useLiveMenuCatalog(): {
  items: DrinkCatalogItem[];
  outOfStockSlugs: Record<string, true>;
  source: 'fallback' | 'supabase';
  toggleItemAvailability: (slug: string, nextAvailable?: boolean) => Promise<boolean>;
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
          .select(
            'id, slug, name, category, bottle_price, shot_price, variants, image_url, is_available, sort_order'
          )
          .order('sort_order', { ascending: true });

        if (cancelled) return;

        if (error || !Array.isArray(data) || data.length === 0) {
          if (error) {
            remoteMenuUnavailable = true;
          }
          return;
        }

        const mapped = (data as MenuItemRow[]).map(mapRowToCatalogItem);
        cachedRemoteMenu = mapped;
        setBaseItems(mapped);
        setSource('supabase');
      } catch {
        remoteMenuUnavailable = true;
      }
    };

    if (!cachedRemoteMenu && !remoteMenuUnavailable) {
      void fetchRemoteMenu();
    }

    const uniqueChannelName = `nix_menu_items_86_${Date.now()}_${Math.random()
      .toString(36)
      .slice(2, 9)}`;
    const channel = supabase
      .channel(uniqueChannelName)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'menu_items' },
        (payload) => {
          const row = payload.new as Partial<MenuItemRow>;
          if (!row?.slug) return;
          const nextAvail = row.is_available !== false;
          setBaseItems((prev) => {
            const next = prev.map((it) =>
              it.slug === row.slug ? { ...it, is_available: nextAvail } : it
            );
            cachedRemoteMenu = next;
            return next;
          });
          setOverrides((prev) => {
            const next = { ...prev, [row.slug!]: nextAvail };
            return next;
          });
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
      if (!item.is_available) {
        map[item.slug] = true;
      }
    }
    return map;
  }, [items]);

  const toggleItemAvailability = useCallback(
    async (slug: string, nextAvailable?: boolean): Promise<boolean> => {
      const current = items.find((i) => i.slug === slug);
      const targetAvailable =
        typeof nextAvailable === 'boolean'
          ? nextAvailable
          : current
          ? !current.is_available
          : false;

      const nextOverrides = { ...readLocal86Overrides(), [slug]: targetAvailable };
      setOverrides(nextOverrides);
      writeLocal86Overrides(nextOverrides);

      setBaseItems((prev) => {
        const next = prev.map((it) =>
          it.slug === slug ? { ...it, is_available: targetAvailable } : it
        );
        if (cachedRemoteMenu) {
          cachedRemoteMenu = next;
        }
        return next;
      });

      const supabase = createNixSupabaseClient();
      if (supabase) {
        try {
          await supabase
            .from('menu_items')
            .update({ is_available: targetAvailable })
            .eq('slug', slug);
        } catch {
          // Local override already applied
        }
      }

      return targetAvailable;
    },
    [items]
  );

  return { items, outOfStockSlugs, source, toggleItemAvailability };
}
