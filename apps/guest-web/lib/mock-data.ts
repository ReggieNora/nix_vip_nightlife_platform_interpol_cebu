import { INTERPOL_MEZZANINE_VIP_BOOTHS, VIP_PREORDER_BOTTLES } from '@nix/database';
import type { BottleItem, EventNight, FloorplanTable, PromoterRecord } from './types';

export const VENUE_CONFIG = {
  id: 'interpol-cebu',
  name: 'INTERPOL',
  subtitle: 'VIP',
  legalEntity: 'Interpol Cebu Hospitality Inc.',
  address: 'A.S. Fortuna Street, Mandaue City, Cebu 6014, Philippines',
  supportEmail: 'vip@interpolcebu.ph',
  supportPhone: '+63 (32) 412-8890',
  staffPin: '1234',
} as const;

const WEEKEND_EVENT_TEMPLATES = [
  {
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
  {
    tag: 'Velvet Noir',
    doorsOpen: '10:30 PM',
    promoTitle: 'VELVET NOIR',
    promoSubtitle: 'CHAMPAGNE PARADE & INTERNATIONAL GUEST DJ • VIP DRESS CODE',
    promoImage: '/promos/dj-kiko-live.jpg',
    promoGlowCss:
      '0 0 18px rgba(229, 184, 105, 0.85), 0 0 36px rgba(168, 85, 247, 0.65), 0 2px 8px rgba(7, 4, 15, 0.95)',
    promoFallbackGradient:
      'radial-gradient(ellipse at 50% 65%, rgba(229, 184, 105, 0.28) 0%, rgba(126, 34, 206, 0.32) 48%, #100c1c 100%)',
  },
  {
    tag: 'Neon Horizon',
    doorsOpen: '10:00 PM',
    promoTitle: 'NEON HORIZON',
    promoSubtitle: 'HOUSE & OPEN-FORMAT ANTHEMS • FULL MEZZANINE & MAIN FLOOR',
    promoImage: '/promos/ladies-night.jpg',
    promoGlowCss:
      '0 0 18px rgba(168, 85, 247, 0.95), 0 0 36px rgba(236, 72, 153, 0.65), 0 2px 8px rgba(7, 4, 15, 0.95)',
    promoFallbackGradient:
      'radial-gradient(ellipse at 50% 65%, rgba(147, 51, 234, 0.4) 0%, rgba(219, 39, 119, 0.24) 48%, #100c1c 100%)',
  },
] as const;

const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Generates upcoming Friday & Saturday nights in Asia/Manila time starting from today
 * (if today is Friday or Saturday) or the upcoming Friday, spanning 4 weekends (8 nights).
 */
export function generateUpcomingWeekendNights(totalNights = 8): EventNight[] {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());

  const year = Number(parts.find((p) => p.type === 'year')?.value || 2026);
  const month = Number(parts.find((p) => p.type === 'month')?.value || 12);
  const day = Number(parts.find((p) => p.type === 'day')?.value || 18);

  const cursor = new Date(Date.UTC(year, month - 1, day));
  const dow = cursor.getUTCDay(); // 0=Sun, 5=Fri, 6=Sat
  if (dow !== 5 && dow !== 6) {
    const daysUntilFri = (5 - dow + 7) % 7;
    cursor.setUTCDate(cursor.getUTCDate() + daysUntilFri);
  }

  const nights: EventNight[] = [];
  let templateIdx = cursor.getUTCDay() === 6 ? 1 : 0;

  while (nights.length < totalNights) {
    const d = cursor.getUTCDay();
    if (d === 5 || d === 6) {
      const mName = MONTH_ABBR[cursor.getUTCMonth()];
      const dayNum = cursor.getUTCDate();
      const dayName = d === 5 ? 'Fri' : 'Sat';
      const tpl = WEEKEND_EVENT_TEMPLATES[templateIdx % WEEKEND_EVENT_TEMPLATES.length];
      nights.push({
        id: `${dayName.toLowerCase()}-${mName.toLowerCase()}-${dayNum}`,
        label: `${dayName}, ${mName} ${dayNum}`,
        tag: tpl.tag,
        doorsOpen: tpl.doorsOpen,
        promoTitle: tpl.promoTitle,
        promoSubtitle: tpl.promoSubtitle,
        promoImage: tpl.promoImage,
        promoGlowCss: tpl.promoGlowCss,
        promoFallbackGradient: tpl.promoFallbackGradient,
      });
      templateIdx += 1;
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return nights;
}

export const EVENT_NIGHTS: EventNight[] = generateUpcomingWeekendNights(8);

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
  floorLevel: 'upstairs' | 'downstairs';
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
  'VVIP 2': { status: 'available', guest: null, promoter: null },
  'VIP 1': { status: 'booked', guest: 'Bianca Lim', promoter: 'camille' },
  'VIP 2': { status: 'held', guest: 'Pending GCash...', promoter: 'marco' },
  'VIP 3': { status: 'available', guest: null, promoter: null },
  'VIP 4': { status: 'available', guest: null, promoter: null },
  'VIP 5': { status: 'booked', guest: 'Enzo Tan', promoter: 'javi' },
  'VIP 7': { status: 'booked', guest: 'Rico Lim', promoter: 'marco' },
  'COUCH 2': { status: 'booked', guest: 'Camille Sy', promoter: 'camille' },
  'CT 3': { status: 'booked', guest: 'Paolo Go', promoter: 'javi' },
  'CT 8': { status: 'booked', guest: 'Bea Alonzo', promoter: 'marco' },
  'CT 14': { status: 'booked', guest: 'Katrina Uy', promoter: 'camille' },
};

const EXTRA_UPSTAIRS_BOOTHS: BaseTableTemplate[] = [
  {
    id: 'VVIP 2',
    name: 'VVIP 2',
    zone: 'dj',
    floorLevel: 'upstairs',
    capacity: 10,
    minSpend: 12000,
    deposit: 5000,
    vibe: 'Upper-Right DJ Deck • Elevated Bottle Service',
    satStatus: SAT_STATUS_BY_CODE['VVIP 2']?.status ?? 'available',
    satGuest: SAT_STATUS_BY_CODE['VVIP 2']?.guest ?? null,
    satPromoter: SAT_STATUS_BY_CODE['VVIP 2']?.promoter ?? null,
    x: 277,
    y: 26,
    w: 65,
    h: 55,
  },
  {
    id: 'VIP 6',
    name: 'VIP 6',
    zone: 'vip',
    floorLevel: 'upstairs',
    capacity: 8,
    minSpend: 6500,
    deposit: 2500,
    vibe: 'Left Mezzanine Wing • Dancefloor Overlook',
    satStatus: 'available',
    satGuest: null,
    satPromoter: null,
    x: 16,
    y: 112,
    w: 62,
    h: 48,
  },
  {
    id: 'VIP 7',
    name: 'VIP 7',
    zone: 'vip',
    floorLevel: 'upstairs',
    capacity: 8,
    minSpend: 6500,
    deposit: 2500,
    vibe: 'Mid-Left Mezzanine Wing • Prime Sightline',
    satStatus: SAT_STATUS_BY_CODE['VIP 7']?.status ?? 'available',
    satGuest: SAT_STATUS_BY_CODE['VIP 7']?.guest ?? null,
    satPromoter: SAT_STATUS_BY_CODE['VIP 7']?.promoter ?? null,
    x: 16,
    y: 174,
    w: 62,
    h: 48,
  },
  {
    id: 'VIP 8',
    name: 'VIP 8',
    zone: 'vip',
    floorLevel: 'upstairs',
    capacity: 8,
    minSpend: 6500,
    deposit: 2500,
    vibe: 'Lower-Left Mezzanine Wing • Near Stairs',
    satStatus: 'available',
    satGuest: null,
    satPromoter: null,
    x: 16,
    y: 236,
    w: 62,
    h: 48,
  },
  ...[1, 2, 3, 4, 5].map((num) => {
    const code = `COUCH ${num}`;
    const sat = SAT_STATUS_BY_CODE[code] ?? { status: 'available' as const, guest: null, promoter: null };
    return {
      id: code,
      name: `Couch ${num}`,
      zone: 'vip' as const,
      floorLevel: 'upstairs' as const,
      capacity: 6,
      minSpend: 5000,
      deposit: 2000,
      vibe: 'Center Mezzanine Lounge Couch',
      satStatus: sat.status,
      satGuest: sat.guest,
      satPromoter: sat.promoter,
      x: 90 + ((num - 1) % 3) * 56,
      y: num <= 3 ? 130 : 250,
      w: 50,
      h: 44,
    };
  }),
];

const DOWNSTAIRS_COCKTAIL_TABLES: BaseTableTemplate[] = Array.from({ length: 18 }, (_, i) => {
  const num = i + 1;
  const code = `CT ${num}`;
  const sat = SAT_STATUS_BY_CODE[code] ?? { status: 'available' as const, guest: null, promoter: null };
  const sectionLabel =
    num <= 6 ? 'Main Dancefloor Edge' : num <= 12 ? 'Main Bar High-Top' : 'Ground Lounge';
  return {
    id: code,
    name: `Cocktail ${code}`,
    zone: 'hightop' as const,
    floorLevel: 'downstairs' as const,
    capacity: 4,
    minSpend: 3000,
    deposit: 1500,
    vibe: `Downstairs • ${sectionLabel}`,
    satStatus: sat.status,
    satGuest: sat.guest,
    satPromoter: sat.promoter,
    x: 24 + ((num - 1) % 6) * 52,
    y: 80 + Math.floor((num - 1) / 6) * 90,
    w: 44,
    h: 44,
  };
});

const BASE_TABLES: BaseTableTemplate[] = [
  ...INTERPOL_MEZZANINE_VIP_BOOTHS.map((booth) => {
    const sat = SAT_STATUS_BY_CODE[booth.code] ?? {
      status: 'available' as const,
      guest: null,
      promoter: null,
    };
    return {
      id: booth.code,
      name: booth.name,
      zone: booth.zone,
      floorLevel: 'upstairs' as const,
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
  }),
  ...DOWNSTAIRS_COCKTAIL_TABLES,
];

export function createSeedTablesByNight(venueId: string = VENUE_CONFIG.id): Record<string, FloorplanTable[]> {
  const result: Record<string, FloorplanTable[]> = {};
  const isDefaultInterpolDemo = venueId === VENUE_CONFIG.id;
  const tenMinsFromNow = new Date(Date.now() + 10 * 60 * 1000).toISOString();

  for (let nightIdx = 0; nightIdx < EVENT_NIGHTS.length; nightIdx += 1) {
    const night = EVENT_NIGHTS[nightIdx];
    result[night.id] = BASE_TABLES.map((t) => {
      // Live venues (e.g. interpol-live) start with all tables clean & available — never demo bookings
      if (!isDefaultInterpolDemo) {
        return {
          id: t.id,
          venueId,
          eventNightSlug: night.id,
          name: t.name,
          zone: t.zone,
          floorLevel: t.floorLevel,
          capacity: t.capacity,
          minSpend: t.minSpend,
          deposit: t.deposit,
          vibe: t.vibe,
          status: 'available',
          heldUntil: null,
          holdToken: null,
          guest: null,
          promoter: null,
          x: t.x,
          y: t.y,
          w: t.w,
          h: t.h,
        };
      }

      // Cycle prototype occupancy across upcoming weekend nights
      if (nightIdx === 1 || (nightIdx === 0 && night.id.startsWith('sat-'))) {
        return {
          id: t.id,
          venueId,
          eventNightSlug: night.id,
          name: t.name,
          zone: t.zone,
          floorLevel: t.floorLevel,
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
        nightIdx === 0 && (t.id === 'VIP 1' || t.id === 'VIP 5')
          ? 'booked'
          : nightIdx === 2 && t.id === "OWNER'S TABLE"
            ? 'booked'
            : 'available';

      return {
        id: t.id,
        venueId,
        eventNightSlug: night.id,
        name: t.name,
        zone: t.zone,
        floorLevel: t.floorLevel,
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
