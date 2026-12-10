import type {
  DrinkCatalogCategory,
  DrinkCatalogItem,
  DrinkTicketItem,
  PromoterAttribution,
  StaffTableSnapshot,
  TicketBottleImage,
} from './types';

export const VIP_DRINK_CATALOG: DrinkCatalogItem[] = [
  {
    sku_id: 'greygoose-750',
    name: 'Grey Goose Vodka (750ml)',
    shortName: 'Grey Goose',
    category: 'bottle',
    unit_price_php: 6500,
    badge: 'Best Seller',
    imageUrl: '/bottles/greygoose-750.png',
  },
  {
    sku_id: 'hennessy-vsop',
    name: 'Hennessy VSOP (700ml)',
    shortName: 'Hennessy VSOP',
    category: 'bottle',
    unit_price_php: 7800,
    badge: 'VIP Classic',
    imageUrl: '/bottles/hennessy-vsop.png',
  },
  {
    sku_id: 'dj-1942',
    name: 'Don Julio 1942 Añejo',
    shortName: 'Don Julio 1942',
    category: 'bottle',
    unit_price_php: 18500,
    badge: 'Sparklers',
    imageUrl: '/bottles/dj-1942.png',
  },
  {
    sku_id: 'moet-imperial',
    name: 'Moët & Chandon Impérial',
    shortName: 'Moët Impérial',
    category: 'bottle',
    unit_price_php: 8500,
    badge: 'Parade',
    imageUrl: '/bottles/moet-imperial.png',
  },
  {
    sku_id: 'johnnie-black',
    name: 'Johnnie Walker Black (700ml)',
    shortName: 'JW Black',
    category: 'bottle',
    unit_price_php: 5200,
    imageUrl: '/bottles/johnnie-black.png',
  },
  {
    sku_id: 'belvedere-700',
    name: 'Belvedere Luminous Vodka',
    shortName: 'Belvedere LED',
    category: 'bottle',
    unit_price_php: 7200,
    badge: 'LED Bottle',
    imageUrl: '/bottles/belvedere-700.png',
  },
  {
    sku_id: 'mixer-cranberry',
    name: 'Cranberry Juice Pitcher',
    shortName: 'Cranberry Pitcher',
    category: 'mixer',
    unit_price_php: 450,
    imageUrl: '/bottles/mixer-cranberry.png',
  },
  {
    sku_id: 'mixer-tonic-6',
    name: 'Schweppes Tonic (6-Pack)',
    shortName: 'Tonic ×6',
    category: 'mixer',
    unit_price_php: 540,
    imageUrl: '/bottles/mixer-tonic-6.png',
  },
  {
    sku_id: 'mixer-redbull-4',
    name: 'Red Bull Energy (4-Pack)',
    shortName: 'Red Bull ×4',
    category: 'mixer',
    unit_price_php: 720,
    badge: 'Fast Mover',
    imageUrl: '/bottles/mixer-redbull-4.png',
  },
  {
    sku_id: 'mixer-ginger-6',
    name: 'Ginger Ale & Soda (6-Pack)',
    shortName: 'Ginger/Soda ×6',
    category: 'mixer',
    unit_price_php: 540,
    imageUrl: '/bottles/mixer-ginger-6.png',
  },
  {
    sku_id: 'chaser-calamansi',
    name: 'Calamansi, Lime & Salt Tray',
    shortName: 'Citrus + Salt',
    category: 'chaser',
    unit_price_php: 250,
    imageUrl: '/bottles/chaser-calamansi.png',
  },
  {
    sku_id: 'chaser-water-6',
    name: 'Chilled Still Water (6-Pack)',
    shortName: 'Water ×6',
    category: 'chaser',
    unit_price_php: 420,
    imageUrl: '/bottles/chaser-water-6.png',
  },
  {
    sku_id: 'chaser-ice-sparkler',
    name: 'Extra Ice Bucket + 4 Sparklers',
    shortName: 'Ice + Sparklers',
    category: 'chaser',
    unit_price_php: 600,
    imageUrl: '/bottles/chaser-ice-sparkler.png',
  },
];

export const INTERPOL_VIP_TABLES: StaffTableSnapshot[] = [
  {
    id: 'DJ1',
    code: 'DJ1',
    name: 'DJ Skybox L1',
    zone: 'dj',
    guestName: 'Carlo Reyes',
    minSpendPhp: 25000,
    baseSpendPhp: 18500,
    depositPhp: 8000,
    capacity: 10,
    status: 'seated',
  },
  {
    id: 'DJ2',
    code: 'DJ2',
    name: 'DJ Skybox R1',
    zone: 'dj',
    guestName: 'Walk-In VIP',
    minSpendPhp: 25000,
    baseSpendPhp: 8000,
    depositPhp: 8000,
    capacity: 10,
    status: 'booked',
  },
  {
    id: 'V1',
    code: 'V1',
    name: 'VIP Couch V1',
    zone: 'vip',
    guestName: 'Bianca Lim',
    minSpendPhp: 18000,
    baseSpendPhp: 14300,
    depositPhp: 5000,
    capacity: 8,
    status: 'seated',
  },
  {
    id: 'V2',
    code: 'V2',
    name: 'VIP Couch V2',
    zone: 'vip',
    guestName: 'Arriving (Held)',
    minSpendPhp: 15000,
    baseSpendPhp: 5000,
    depositPhp: 5000,
    capacity: 8,
    status: 'held',
  },
  {
    id: 'V3',
    code: 'V3',
    name: 'VIP Couch V3',
    zone: 'vip',
    guestName: 'Open Booth',
    minSpendPhp: 15000,
    baseSpendPhp: 0,
    depositPhp: 5000,
    capacity: 8,
    status: 'available',
  },
  {
    id: 'V4',
    code: 'V4',
    name: 'VIP Couch V4',
    zone: 'vip',
    guestName: 'Miguel Santos',
    minSpendPhp: 15000,
    baseSpendPhp: 6500,
    depositPhp: 5000,
    capacity: 8,
    status: 'seated',
  },
  {
    id: 'V5',
    code: 'V5',
    name: 'VIP Couch V5',
    zone: 'vip',
    guestName: 'Enzo Tan',
    minSpendPhp: 15000,
    baseSpendPhp: 15600,
    depositPhp: 5000,
    capacity: 8,
    status: 'seated',
  },
  {
    id: 'V6',
    code: 'V6',
    name: 'VIP Couch V6',
    zone: 'vip',
    guestName: 'Denise Ong',
    minSpendPhp: 12000,
    baseSpendPhp: 7800,
    depositPhp: 4000,
    capacity: 6,
    status: 'seated',
  },
  {
    id: 'V7',
    code: 'V7',
    name: 'VIP Couch V7',
    zone: 'vip',
    guestName: 'Walk-In VIP',
    minSpendPhp: 12000,
    baseSpendPhp: 0,
    depositPhp: 4000,
    capacity: 6,
    status: 'booked',
  },
  {
    id: 'H1',
    code: 'H1',
    name: 'High-Top H1',
    zone: 'hightop',
    guestName: 'Paolo Go',
    minSpendPhp: 5000,
    baseSpendPhp: 3200,
    depositPhp: 2000,
    capacity: 4,
    status: 'seated',
  },
  {
    id: 'H2',
    code: 'H2',
    name: 'High-Top H2',
    zone: 'hightop',
    guestName: 'Open High-Top',
    minSpendPhp: 5000,
    baseSpendPhp: 0,
    depositPhp: 2000,
    capacity: 4,
    status: 'available',
  },
  {
    id: 'H3',
    code: 'H3',
    name: 'High-Top H3',
    zone: 'hightop',
    guestName: 'IG Bio Hold',
    minSpendPhp: 5000,
    baseSpendPhp: 2000,
    depositPhp: 2000,
    capacity: 4,
    status: 'held',
  },
  {
    id: 'H4',
    code: 'H4',
    name: 'Bar Table B1',
    zone: 'hightop',
    guestName: 'Open Bar Table',
    minSpendPhp: 4000,
    baseSpendPhp: 0,
    depositPhp: 1500,
    capacity: 4,
    status: 'available',
  },
];

export const INTERPOL_PROMOTERS: PromoterAttribution[] = [
  {
    id: 'promo-marco',
    venue_id: 'interpol-cebu',
    ref_code: 'marco',
    full_name: 'Marco Reyes',
    handle: '@marco.cebu',
    commission_rate: 0.1,
    tables_booked: 4,
    total_volume_php: 68000,
  },
  {
    id: 'promo-camille',
    venue_id: 'interpol-cebu',
    ref_code: 'camille',
    full_name: 'Camille Uy',
    handle: '@camille.cebu',
    commission_rate: 0.1,
    tables_booked: 3,
    total_volume_php: 45000,
  },
  {
    id: 'promo-javi',
    venue_id: 'interpol-cebu',
    ref_code: 'javi',
    full_name: 'Javi Soriano',
    handle: '@javi.cebu',
    commission_rate: 0.1,
    tables_booked: 2,
    total_volume_php: 20000,
  },
];

export function formatPhpCurrency(amount: number): string {
  return `₱${Math.round(amount).toLocaleString('en-PH')}`;
}

const CATEGORY_PRIORITY: Record<DrinkCatalogCategory, number> = {
  bottle: 0,
  mixer: 1,
  chaser: 2,
};

const KEYWORD_TO_SKU: Array<{ pattern: RegExp; skuId: string }> = [
  { pattern: /\b(don\s*julio|1942|anejo|tequila)\b/, skuId: 'dj-1942' },
  { pattern: /\b(moet|chandon|champagne|imperial)\b/, skuId: 'moet-imperial' },
  { pattern: /\b(hennessy|cognac|vsop)\b/, skuId: 'hennessy-vsop' },
  { pattern: /\b(belvedere|luminous)\b/, skuId: 'belvedere-700' },
  { pattern: /\b(grey\s*goose|greygoose)\b/, skuId: 'greygoose-750' },
  { pattern: /\b(johnnie|walker|jw\s*black|whisk(?:e)?y)\b/, skuId: 'johnnie-black' },
  { pattern: /\bvodka\b/, skuId: 'greygoose-750' },
  { pattern: /\b(red\s*bull|redbull|energy)\b/, skuId: 'mixer-redbull-4' },
  { pattern: /\bcranberry\b/, skuId: 'mixer-cranberry' },
  { pattern: /\b(tonic|schweppes)\b/, skuId: 'mixer-tonic-6' },
  { pattern: /\b(ginger|club\s*soda|soda)\b/, skuId: 'mixer-ginger-6' },
  { pattern: /\b(calamansi|citrus|lime|salt)\b/, skuId: 'chaser-calamansi' },
  { pattern: /\bwater\b/, skuId: 'chaser-water-6' },
  { pattern: /\b(ice|sparkler)\b/, skuId: 'chaser-ice-sparkler' },
];

function normalizeCatalogKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const CATALOG_BY_SKU = new Map<string, DrinkCatalogItem>(
  VIP_DRINK_CATALOG.map((entry) => [entry.sku_id.toLowerCase(), entry])
);

const CATALOG_BY_NORMALIZED_NAME = new Map<string, DrinkCatalogItem>();
for (const entry of VIP_DRINK_CATALOG) {
  CATALOG_BY_NORMALIZED_NAME.set(normalizeCatalogKey(entry.name), entry);
  CATALOG_BY_NORMALIZED_NAME.set(normalizeCatalogKey(entry.shortName), entry);
}

function matchCatalogItem(item: DrinkTicketItem): DrinkCatalogItem | null {
  const skuKey = item.sku_id?.trim().toLowerCase();
  if (skuKey) {
    const exactSku = CATALOG_BY_SKU.get(skuKey);
    if (exactSku) return exactSku;
  }

  const normalizedName = normalizeCatalogKey(item.name || '');
  if (normalizedName) {
    const exactName = CATALOG_BY_NORMALIZED_NAME.get(normalizedName);
    if (exactName) return exactName;

    for (const { pattern, skuId } of KEYWORD_TO_SKU) {
      if (pattern.test(normalizedName)) {
        return CATALOG_BY_SKU.get(skuId) ?? null;
      }
    }
  }

  if (skuKey) {
    const normalizedSku = normalizeCatalogKey(skuKey);
    for (const { pattern, skuId } of KEYWORD_TO_SKU) {
      if (pattern.test(normalizedSku)) {
        return CATALOG_BY_SKU.get(skuId) ?? null;
      }
    }
  }

  return null;
}

/**
 * Resolves a ticket's line items to deduplicated studio bottle/mixer assets,
 * prioritizing flagship bottles ahead of mixers/chasers and highest unit price first.
 */
export function getTicketBottleImages(
  items: DrinkTicketItem[],
  maxImages = 3
): TicketBottleImage[] {
  if (!Array.isArray(items) || items.length === 0 || maxImages <= 0) {
    return [];
  }

  const byImageUrl = new Map<
    string,
    TicketBottleImage & { totalQty: number }
  >();

  for (const item of items) {
    const catalogItem = matchCatalogItem(item);
    if (!catalogItem?.imageUrl) continue;

    const unitPricePhp = Math.max(
      Number(item.unit_price_php) || 0,
      catalogItem.unit_price_php
    );
    const qty = Math.max(1, Number(item.qty) || 1);
    const existing = byImageUrl.get(catalogItem.imageUrl);

    if (existing) {
      existing.totalQty += qty;
      if (unitPricePhp > existing.unitPricePhp) {
        existing.unitPricePhp = unitPricePhp;
      }
    } else {
      byImageUrl.set(catalogItem.imageUrl, {
        skuId: catalogItem.sku_id,
        name: catalogItem.shortName || catalogItem.name,
        imageUrl: catalogItem.imageUrl,
        category: catalogItem.category,
        unitPricePhp,
        totalQty: qty,
      });
    }
  }

  return Array.from(byImageUrl.values())
    .sort((a, b) => {
      const catDiff = CATEGORY_PRIORITY[a.category] - CATEGORY_PRIORITY[b.category];
      if (catDiff !== 0) return catDiff;
      if (b.unitPricePhp !== a.unitPricePhp) return b.unitPricePhp - a.unitPricePhp;
      return b.totalQty - a.totalQty;
    })
    .slice(0, maxImages)
    .map(({ totalQty: _totalQty, ...rest }) => rest);
}
