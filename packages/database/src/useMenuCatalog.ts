'use client';

import { useEffect, useState } from 'react';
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

let cachedRemoteMenu: DrinkCatalogItem[] | null = null;
let remoteMenuUnavailable = false;

/**
 * Returns Interpol Cebu's complete menu catalog immediately from local fallback,
 * then hydrates live from Supabase `public.menu_items` once per session if available.
 */
export function useLiveMenuCatalog(): {
  items: DrinkCatalogItem[];
  source: 'fallback' | 'supabase';
} {
  const [items, setItems] = useState<DrinkCatalogItem[]>(
    () => cachedRemoteMenu ?? INTERPOL_MENU_CATALOG
  );
  const [source, setSource] = useState<'fallback' | 'supabase'>(() =>
    cachedRemoteMenu ? 'supabase' : 'fallback'
  );

  useEffect(() => {
    if (cachedRemoteMenu || remoteMenuUnavailable) return;
    const supabase = createNixSupabaseClient();
    if (!supabase) return;

    let cancelled = false;

    void (async () => {
      try {
        const { data, error } = await supabase
          .from('menu_items')
          .select(
            'id, slug, name, category, bottle_price, shot_price, variants, image_url, is_available, sort_order'
          )
          .eq('is_available', true)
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
        setItems(mapped);
        setSource('supabase');
      } catch {
        remoteMenuUnavailable = true;
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  return { items, source };
}
