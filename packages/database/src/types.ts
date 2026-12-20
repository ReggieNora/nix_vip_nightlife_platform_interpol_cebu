export type BoothZone = 'dj' | 'vip' | 'hightop';

export type BoothStatus = 'available' | 'held' | 'booked' | 'seated';

export interface VipTable {
  id: string;
  venue_id: string;
  event_night_slug: string;
  code: string;
  name: string;
  zone: BoothZone;
  capacity: number;
  min_spend_php: number;
  deposit_php: number;
  vibe: string;
  status: BoothStatus;
  held_until: string | null;
  hold_token: string | null;
  guest_name: string | null;
  promoter_ref: string | null;
  svg_x: number;
  svg_y: number;
  svg_w: number;
  svg_h: number;
  updated_at?: string;
}

export type DrinkTicketStatus =
  | 'pending'
  | 'cached'
  | 'sent'
  | 'preparing'
  | 'making'
  | 'ready'
  | 'poured'
  | 'completed'
  | 'picked_up'
  | 'delivered'
  | 'settled'
  | 'paid'
  | 'closed'
  | 'fulfilled_manual'
  | 'fulfilled_bar'
  | 'manual_override';

export interface DrinkTicketItem {
  sku_id: string;
  name: string;
  qty: number;
  unit_price_php: number;
  notes?: string;
}

export interface DrinkTicket {
  id: string;
  idempotency_key: string;
  table_id: string;
  booking_id?: string | null;
  items: DrinkTicketItem[];
  total_amount?: number | null;
  status: DrinkTicketStatus;
  created_at: string;
  updated_at?: string;
  ready_at?: string | null;
  picked_up_at?: string | null;
  delivered_at?: string | null;
  venue_id?: string;
  staff_name?: string;
  notes?: string;
}

export interface PromoterAttribution {
  id: string;
  venue_id: string;
  ref_code: string;
  full_name: string;
  handle: string;
  commission_rate: number;
  tables_booked: number;
  total_volume_php: number;
}

export type DrinkCatalogCategory =
  | 'whisky'
  | 'scotch'
  | 'bourbon'
  | 'tequila'
  | 'vodka'
  | 'gin'
  | 'liqueur'
  | 'champagne'
  | 'cognac'
  | 'wines'
  | 'beers'
  | 'cocktails'
  | 'mixers'
  | 'food'
  | 'tobacco';

export interface MenuCategoryMeta {
  id: DrinkCatalogCategory;
  label: string;
  shortLabel: string;
  isSpiritBottle?: boolean;
}

export interface DrinkCatalogItem {
  id?: string;
  sku_id: string;
  slug: string;
  name: string;
  shortName: string;
  category: DrinkCatalogCategory;
  unit_price_php: number;
  bottle_price: number;
  shot_price?: number | null;
  variants?: string[];
  badge?: string;
  imageUrl: string;
  is_available?: boolean;
  eighty_sixed?: boolean;
  sort_order: number;
}

export interface MenuItemRow {
  id: string;
  slug: string;
  name: string;
  category: string;
  bottle_price: number;
  shot_price: number | null;
  variants: string[] | null;
  image_url: string;
  is_available: boolean;
  eighty_sixed?: boolean;
  sort_order: number;
  created_at?: string;
}

export interface TicketBottleImage {
  skuId: string;
  name: string;
  imageUrl: string;
  category: DrinkCatalogCategory;
  unitPricePhp: number;
}

export interface StaffTableSnapshot {
  id: string;
  code: string;
  name: string;
  zone: BoothZone;
  guestName: string;
  minSpendPhp: number;
  baseSpendPhp: number;
  depositPhp: number;
  capacity: number;
  status: BoothStatus;
}
