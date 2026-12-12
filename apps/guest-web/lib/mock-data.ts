import { INTERPOL_MEZZANINE_VIP_BOOTHS, VIP_PREORDER_BOTTLES } from '@nix/database';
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
    promoImage: '/promos/ladies-night.jpg',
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
    promoImage: '/promos/dj-kiko-live.jpg',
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
    promoImage: '/promos/midnight-bass.jpg',
    promoGlowCss:
      '0 0 18px rgba(139, 92, 246, 0.95), 0 0 36px rgba(59, 130, 246, 0.72), 0 2px 8px rgba(7, 4, 15, 0.95)',
    promoFallbackGradient:
      'radial-gradient(ellipse at 50% 65%, rgba(109, 40, 217, 0.45) 0%, rgba(30, 64, 175, 0.3) 50%, #100c1c 100%)',
  },
];

export const ZONES = [{ id: 'all' as const, label: 'Mezzanine VIP' }];

export const BOTTLE_CATALOG: BottleItem[] = VIP_PREORDER_BOTTLES.map((item) => ({
  id: item.slug,
  name: item.shortName || item.name,
  price: item.bottle_price,
  imageUrl: item.imageUrl,
}));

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

const SAT_STATUS_BY_CODE: Record<
  string,
  { status: 'available' | 'held' | 'booked'; guest: string | null; promoter: string | null }
> = {
  "OWNER'S TABLE": { status: 'booked', guest: 'Carlo Reyes', promoter: 'marco' },
  'VVIP 1': { status: 'available', guest: null, promoter: null },
  'VIP 1': { status: 'booked', guest: 'Bianca Lim', promoter: 'camille' },
  'VIP 2': { status: 'held', guest: 'Pending GCash...', promoter: 'marco' },
  'VIP 3': { status: 'available', guest: null, promoter: null },
  'VIP 4': { status: 'available', guest: null, promoter: null },
  'VIP 5': { status: 'booked', guest: 'Enzo Tan', promoter: 'javi' },
};

const BASE_TABLES: BaseTableTemplate[] = INTERPOL_MEZZANINE_VIP_BOOTHS.map((booth) => {
  const sat = SAT_STATUS_BY_CODE[booth.code] ?? {
    status: 'available' as const,
    guest: null,
    promoter: null,
  };
  return {
    id: booth.code,
    name: booth.name,
    zone: booth.zone,
    capacity: booth.maxPax,
    minSpend: booth.consumableMinimumPhp,
    deposit: booth.depositPhp,
    vibe: booth.vibe,
    satStatus: sat.status,
    satGuest: sat.guest,
    satPromoter: sat.promoter,
    x: booth.svgX,
    y: booth.svgY,
    w: booth.svgW,
    h: booth.svgH,
  };
});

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
        night.id === 'fri-4' && (t.id === 'VIP 1' || t.id === 'VIP 5')
          ? 'booked'
          : night.id === 'fri-11' && t.id === "OWNER'S TABLE"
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
