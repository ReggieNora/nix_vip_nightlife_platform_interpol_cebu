import type { BottleItem, EventNight, FloorplanTable, PromoterRecord } from './types';

export const VENUE_CONFIG = {
  id: 'interpol-cebu',
  name: 'INTERPOL',
  subtitle: 'VIP',
  legalEntity: 'Interpol Cebu Hospitality Inc.',
  address: 'Cebu IT Park, Lahug, Cebu City 6000, Philippines',
  supportEmail: 'vip@interpolcebu.ph',
  supportPhone: '+63 (32) 412-8890',
  staffPin: '1234',
} as const;

export const EVENT_NIGHTS: EventNight[] = [
  {
    id: 'fri-4',
    label: 'Fri, Dec 4',
    tag: 'Ladies Night',
    doorsOpen: '10:30 PM',
    promoTitle: 'LADIES NIGHT',
    promoSubtitle: 'FREE ENTRY FOR LADIES ALL NIGHT • 2-FOR-1 ON COCKTAILS',
    promoImage: '/events/ladies-night.jpg',
    promoGlowCss:
      '0 0 18px rgba(236, 72, 153, 0.92), 0 0 36px rgba(168, 85, 247, 0.65), 0 2px 8px rgba(7, 4, 15, 0.95)',
    promoFallbackGradient:
      'radial-gradient(ellipse at 50% 65%, rgba(236, 72, 153, 0.36) 0%, rgba(126, 34, 206, 0.28) 45%, #100c1c 100%)',
  },
  {
    id: 'sat-5',
    label: 'Sat, Dec 5',
    tag: 'DJ Kiko Live',
    doorsOpen: '10:30 PM',
    promoTitle: 'DJ KIKO LIVE',
    promoSubtitle: 'THE HOTTEST SATURDAY BEATS • SPECIAL GUEST PERFORMANCE',
    promoImage: '/events/dj-kiko-live.jpg',
    promoGlowCss:
      '0 0 18px rgba(168, 85, 247, 0.95), 0 0 36px rgba(34, 211, 238, 0.68), 0 2px 8px rgba(7, 4, 15, 0.95)',
    promoFallbackGradient:
      'radial-gradient(ellipse at 50% 65%, rgba(168, 85, 247, 0.42) 0%, rgba(14, 165, 233, 0.25) 48%, #100c1c 100%)',
  },
  {
    id: 'fri-11',
    label: 'Fri, Dec 11',
    tag: 'Midnight Bass',
    doorsOpen: '10:30 PM',
    promoTitle: 'MIDNIGHT BASS',
    promoSubtitle: 'DEEP CLUB BEAT & TECHNO VIBES • DRUM & BASS EXPERIENCE',
    promoImage: '/events/midnight-bass.jpg',
    promoGlowCss:
      '0 0 18px rgba(139, 92, 246, 0.95), 0 0 36px rgba(59, 130, 246, 0.72), 0 2px 8px rgba(7, 4, 15, 0.95)',
    promoFallbackGradient:
      'radial-gradient(ellipse at 50% 65%, rgba(109, 40, 217, 0.45) 0%, rgba(30, 64, 175, 0.3) 50%, #100c1c 100%)',
  },
];

export const ZONES = [
  { id: 'all' as const, label: 'All' },
  { id: 'vip' as const, label: 'VIP Couches' },
  { id: 'dj' as const, label: 'DJ Booth' },
  { id: 'hightop' as const, label: 'High-Tops' },
];

export const BOTTLE_CATALOG: BottleItem[] = [
  { id: 'greygoose', name: 'Grey Goose Vodka + Mixers', price: 6500 },
  { id: 'hennessy', name: 'Hennessy VSOP (700ml)', price: 7800 },
  { id: 'dj1942', name: 'Don Julio 1942 Añejo', price: 18500 },
  { id: 'moet', name: 'Moët & Chandon Impérial', price: 8500 },
];

export const SEED_PROMOTERS: PromoterRecord[] = [
  {
    id: 'promo-marco',
    refCode: 'marco',
    name: 'Marco Reyes',
    handle: '@marco.cebu',
    commissionRate: 0.1,
    tables: 4,
    volume: 68000,
  },
  {
    id: 'promo-camille',
    refCode: 'camille',
    name: 'Camille Uy',
    handle: '@camille.cebu',
    commissionRate: 0.1,
    tables: 3,
    volume: 45000,
  },
  {
    id: 'promo-javi',
    refCode: 'javi',
    name: 'Javi Soriano',
    handle: '@javi.cebu',
    commissionRate: 0.1,
    tables: 2,
    volume: 20000,
  },
];

interface BaseTableTemplate {
  id: string;
  name: string;
  zone: 'dj' | 'vip' | 'hightop';
  capacity: number;
  minSpend: number;
  deposit: number;
  vibe: string;
  satStatus: 'available' | 'held' | 'booked';
  satGuest: string | null;
  satPromoter: string | null;
  x: number;
  y: number;
  w: number;
  h: number;
}

const BASE_TABLES: BaseTableTemplate[] = [
  { id: 'DJ1', name: 'DJ Skybox L1', zone: 'dj', capacity: 10, minSpend: 25000, deposit: 8000, vibe: 'Behind DJ Decks', satStatus: 'booked', satGuest: 'Carlo Reyes', satPromoter: 'marco', x: 18, y: 66, w: 74, h: 46 },
  { id: 'DJ2', name: 'DJ Skybox R1', zone: 'dj', capacity: 10, minSpend: 25000, deposit: 8000, vibe: 'Front-row DJ view', satStatus: 'available', satGuest: null, satPromoter: null, x: 268, y: 66, w: 74, h: 46 },

  { id: 'V1', name: 'VIP Couch V1', zone: 'vip', capacity: 8, minSpend: 18000, deposit: 5000, vibe: 'High Visibility', satStatus: 'booked', satGuest: 'Bianca Lim', satPromoter: 'camille', x: 18, y: 130, w: 70, h: 52 },
  { id: 'V2', name: 'VIP Couch V2', zone: 'vip', capacity: 8, minSpend: 15000, deposit: 5000, vibe: 'Center Dancefloor', satStatus: 'held', satGuest: 'Pending GCash...', satPromoter: 'marco', x: 18, y: 196, w: 70, h: 52 },
  { id: 'V3', name: 'VIP Couch V3', zone: 'vip', capacity: 8, minSpend: 15000, deposit: 5000, vibe: 'Velvet Lounge', satStatus: 'available', satGuest: null, satPromoter: null, x: 18, y: 262, w: 70, h: 52 },

  { id: 'V4', name: 'VIP Couch V4', zone: 'vip', capacity: 8, minSpend: 15000, deposit: 5000, vibe: 'Front-row DJ view', satStatus: 'available', satGuest: null, satPromoter: null, x: 272, y: 130, w: 70, h: 52 },
  { id: 'V5', name: 'VIP Couch V5', zone: 'vip', capacity: 8, minSpend: 15000, deposit: 5000, vibe: 'Center Dancefloor', satStatus: 'booked', satGuest: 'Enzo Tan', satPromoter: 'javi', x: 272, y: 196, w: 70, h: 52 },
  { id: 'V6', name: 'VIP Couch V6', zone: 'vip', capacity: 6, minSpend: 12000, deposit: 4000, vibe: 'Private Corner', satStatus: 'booked', satGuest: 'Denise Ong', satPromoter: 'camille', x: 272, y: 262, w: 70, h: 52 },

  { id: 'H1', name: 'High-Top H1', zone: 'hightop', capacity: 4, minSpend: 5000, deposit: 2000, vibe: 'Dancefloor Edge', satStatus: 'booked', satGuest: 'Paolo Go', satPromoter: 'javi', x: 110, y: 286, w: 42, h: 40 },
  { id: 'H2', name: 'High-Top H2', zone: 'hightop', capacity: 4, minSpend: 5000, deposit: 2000, vibe: 'Dancefloor Edge', satStatus: 'available', satGuest: null, satPromoter: null, x: 159, y: 286, w: 42, h: 40 },
  { id: 'H3', name: 'High-Top H3', zone: 'hightop', capacity: 4, minSpend: 5000, deposit: 2000, vibe: 'Near VIP Lane', satStatus: 'held', satGuest: 'Pending GCash...', satPromoter: 'IG Bio', x: 208, y: 286, w: 42, h: 40 },
  { id: 'H4', name: 'Bar Table B1', zone: 'hightop', capacity: 4, minSpend: 4000, deposit: 1500, vibe: 'Quick Bar Access', satStatus: 'available', satGuest: null, satPromoter: null, x: 154, y: 372, w: 52, h: 40 },
];

export function createSeedTablesByNight(venueId: string = VENUE_CONFIG.id): Record<string, FloorplanTable[]> {
  const result: Record<string, FloorplanTable[]> = {};
  const tenMinsFromNow = new Date(Date.now() + 10 * 60 * 1000).toISOString();

  for (const night of EVENT_NIGHTS) {
    result[night.id] = BASE_TABLES.map((t) => {
      // Sat Dec 5 matches the exact prototype occupancy; Fri nights have slightly lighter pre-bookings
      if (night.id === 'sat-5') {
        return {
          id: t.id,
          venueId,
          eventNightSlug: night.id,
          name: t.name,
          zone: t.zone,
          capacity: t.capacity,
          minSpend: t.minSpend,
          deposit: t.deposit,
          vibe: t.vibe,
          status: t.satStatus,
          heldUntil: t.satStatus === 'held' ? tenMinsFromNow : null,
          holdToken: null,
          guest: t.satGuest,
          promoter: t.satPromoter,
          x: t.x,
          y: t.y,
          w: t.w,
          h: t.h,
        };
      }

      const prebookedFri =
        night.id === 'fri-4' && (t.id === 'V1' || t.id === 'V5' || t.id === 'H1')
          ? 'booked'
          : night.id === 'fri-11' && t.id === 'DJ1'
            ? 'booked'
            : 'available';

      return {
        id: t.id,
        venueId,
        eventNightSlug: night.id,
        name: t.name,
        zone: t.zone,
        capacity: t.capacity,
        minSpend: t.minSpend,
        deposit: t.deposit,
        vibe: t.vibe,
        status: prebookedFri,
        heldUntil: null,
        holdToken: null,
        guest: prebookedFri === 'booked' ? t.satGuest : null,
        promoter: prebookedFri === 'booked' ? t.satPromoter : null,
        x: t.x,
        y: t.y,
        w: t.w,
        h: t.h,
      };
    });
  }

  return result;
}

export function formatPHP(amount: number, decimals = 0): string {
  return (
    '₱' +
    Number(amount).toLocaleString('en-PH', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })
  );
}

export function resolvePromoterHandle(refCode: string | null | undefined): { refCode: string; handle: string } {
  const normalized = (refCode || 'marco').trim().toLowerCase();
  const match = SEED_PROMOTERS.find((p) => p.refCode === normalized);
  if (match) {
    return { refCode: match.refCode, handle: match.handle };
  }
  return { refCode: normalized || 'marco', handle: `@${normalized || 'marco'}.cebu` };
}

export function generatePassCode(): string {
  const randomFour = Math.floor(1000 + Math.random() * 9000);
  return `INT-CEB-${randomFour}`;
}
