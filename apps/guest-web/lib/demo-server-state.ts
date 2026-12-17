import {
  createSeedTablesByNight,
  EVENT_NIGHTS,
  generatePassCode,
  resolvePromoterHandle,
  SEED_PROMOTERS,
  VENUE_CONFIG,
} from './mock-data';
import type { ConfirmedBooking, FloorplanTable, PromoterRecord } from './types';

interface DemoServerStore {
  tablesByNight: Record<string, FloorplanTable[]>;
  bookings: Map<string, ConfirmedBooking>;
  promoters: PromoterRecord[];
}

const globalForDemo = globalThis as unknown as { __NIX_DEMO_STORE__?: DemoServerStore };

function getStore(): DemoServerStore {
  if (!globalForDemo.__NIX_DEMO_STORE__) {
    globalForDemo.__NIX_DEMO_STORE__ = {
      tablesByNight: createSeedTablesByNight(VENUE_CONFIG.id),
      bookings: new Map<string, ConfirmedBooking>(),
      promoters: SEED_PROMOTERS.map((p) => ({ ...p })),
    };
  }
  return globalForDemo.__NIX_DEMO_STORE__;
}

export function demoHoldTable(params: {
  eventNightSlug: string;
  tableCode: string;
  holdToken: string;
  holdMinutes?: number;
}): { ok: boolean; heldUntil?: string; tableName?: string; error?: string; status?: string } {
  const store = getStore();
  const tables = store.tablesByNight[params.eventNightSlug];
  if (!tables) {
    return { ok: false, error: 'Event night not found.' };
  }
  const table = tables.find((t) => t.id === params.tableCode);
  if (!table) {
    return { ok: false, error: 'Booth not found.' };
  }

  const now = Date.now();
  if (table.status === 'held' && table.heldUntil && new Date(table.heldUntil).getTime() <= now) {
    table.status = 'available';
    table.heldUntil = null;
    table.holdToken = null;
    table.guest = null;
  }

  if (table.status === 'available' || (table.status === 'held' && table.holdToken === params.holdToken)) {
    const minutes = Math.max(1, params.holdMinutes ?? 10);
    const heldUntil = new Date(now + minutes * 60 * 1000).toISOString();
    table.status = 'held';
    table.heldUntil = heldUntil;
    table.holdToken = params.holdToken;
    table.guest = 'In Checkout (You)';
    return { ok: true, heldUntil, tableName: table.name };
  }

  return {
    ok: false,
    status: table.status,
    error:
      table.status === 'held'
        ? `${table.name} is held in another guest's checkout.`
        : `${table.name} is already booked tonight.`,
  };
}

export function demoReleaseTableHold(params: {
  eventNightSlug: string;
  tableCode: string;
  holdToken?: string;
}): boolean {
  const store = getStore();
  const tables = store.tablesByNight[params.eventNightSlug];
  if (!tables) return false;
  const table = tables.find((t) => t.id === params.tableCode);
  if (!table || table.status !== 'held') return false;
  if (params.holdToken && table.holdToken && table.holdToken !== params.holdToken) {
    return false;
  }
  table.status = 'available';
  table.heldUntil = null;
  table.holdToken = null;
  table.guest = null;
  return true;
}

export function demoConfirmBooking(params: {
  venueId: string;
  eventNightSlug: string;
  dateLabel: string;
  tableCode: string;
  tableName?: string;
  minSpend?: number;
  deposit?: number;
  convenienceFee: number;
  totalPaid: number;
  guestName: string;
  guestPhone: string;
  guestCount: number;
  promoterRef?: string | null;
  preorderedBottles?: { id: string; name: string; price: number; qty: number }[];
}): ConfirmedBooking {
  const store = getStore();
  const tables = store.tablesByNight[params.eventNightSlug] || [];
  const table = tables.find((t) => t.id === params.tableCode);

  const promoterInfo = resolvePromoterHandle(params.promoterRef);
  const passCode = generatePassCode();

  if (table) {
    table.status = 'booked';
    table.heldUntil = null;
    table.holdToken = null;
    table.guest = params.guestName;
    table.promoter = promoterInfo.refCode;
  }

  const minSpend = table?.minSpend ?? params.minSpend ?? 15000;
  const deposit = table?.deposit ?? params.deposit ?? 5000;
  const tableName = table?.name ?? params.tableName ?? `VIP Booth ${params.tableCode}`;

  // Credit promoter
  const promoter = store.promoters.find((p) => p.refCode === promoterInfo.refCode);
  if (promoter) {
    promoter.tables += 1;
    promoter.volume += minSpend;
  }

  const share = Math.round(deposit / 4);
  const booking: ConfirmedBooking = {
    id: crypto.randomUUID(),
    passCode,
    venueId: params.venueId,
    eventNightSlug: params.eventNightSlug,
    dateLabel: params.dateLabel,
    tableId: params.tableCode,
    tableName,
    minSpend,
    deposit,
    convenienceFee: params.convenienceFee,
    totalPaid: params.totalPaid,
    guestName: params.guestName,
    guestPhone: params.guestPhone,
    guestCount: params.guestCount,
    promoterRef: promoterInfo.refCode,
    promoterHandle: promoterInfo.handle,
    preorderedBottles: params.preorderedBottles ?? [],
    status: 'paid',
    checkedInAt: null,
    scanCount: 0,
    createdAt: new Date().toISOString(),
    splitShares: [
      { id: `${passCode}-0`, name: `${params.guestName} (Host)`, share, isHost: true, paid: true, paidAt: new Date().toISOString() },
      { id: `${passCode}-1`, name: 'Anton Sy', share, isHost: false, paid: false, paidAt: null },
      { id: `${passCode}-2`, name: 'Katrina Chua', share, isHost: false, paid: false, paidAt: null },
      { id: `${passCode}-3`, name: 'Rafa Velasco', share, isHost: false, paid: false, paidAt: null },
    ],
  };

  store.bookings.set(passCode.toUpperCase(), booking);
  return booking;
}

function defaultServerForTable(tableCode: string | undefined): string {
  const upper = String(tableCode || '').toUpperCase();
  if (upper.includes('OWNER') || upper.includes('VVIP')) return 'Marco';
  if (upper.startsWith('CT')) return 'Ken';
  return 'Elena';
}

export function demoScanPass(params: {
  passCode: string;
  serverName?: string | null;
  fallbackBooking?: {
    passCode: string;
    tableName: string;
    guestName: string;
    guestCount: number;
    eventNightSlug?: string;
    tableId?: string;
  } | null;
  forceMode?: 'valid' | 'duplicate';
}) {
  const store = getStore();
  const normalized = params.passCode.trim().toUpperCase();

  if (params.forceMode === 'duplicate') {
    const existing = store.bookings.get(normalized);
    const checkedInAt = existing?.checkedInAt || new Date().toISOString();
    return {
      status: 'duplicate' as const,
      passCode: normalized,
      tableName: existing?.tableName || params.fallbackBooking?.tableName || 'VIP COUCH V4',
      guestName: existing?.guestName || params.fallbackBooking?.guestName || 'Miguel Santos',
      guestCount: existing?.guestCount || params.fallbackBooking?.guestCount || 6,
      checkedInAt,
      scanCount: (existing?.scanCount ?? 1) + 1,
      message: 'Pass was already checked in at the velvet rope.',
    };
  }

  let booking = store.bookings.get(normalized);

  // If server restarted or demo booking lives only in client localStorage, hydrate it cleanly
  if (!booking && params.fallbackBooking && params.fallbackBooking.passCode.toUpperCase() === normalized) {
    booking = {
      id: crypto.randomUUID(),
      passCode: normalized,
      venueId: VENUE_CONFIG.id,
      eventNightSlug: params.fallbackBooking.eventNightSlug || EVENT_NIGHTS[1]?.id || EVENT_NIGHTS[0]?.id || 'sat-dec-19',
      dateLabel: EVENT_NIGHTS[1]?.label || EVENT_NIGHTS[0]?.label || 'Upcoming Night',
      tableId: params.fallbackBooking.tableId || 'V4',
      tableName: params.fallbackBooking.tableName,
      minSpend: 15000,
      deposit: 5000,
      convenienceFee: 125,
      totalPaid: 5125,
      guestName: params.fallbackBooking.guestName,
      guestPhone: '+63 917 842 9104',
      guestCount: params.fallbackBooking.guestCount,
      promoterRef: 'marco',
      promoterHandle: '@marco.cebu',
      preorderedBottles: [],
      checkedInAt: null,
      scanCount: 0,
      createdAt: new Date().toISOString(),
      splitShares: [],
    };
    store.bookings.set(normalized, booking);
  }

  if (!booking) {
    if (params.forceMode === 'valid') {
      const assignedServer =
        (params.serverName || '').trim() || defaultServerForTable(params.fallbackBooking?.tableId);
      return {
        status: 'valid' as const,
        passCode: normalized,
        tableName: params.fallbackBooking?.tableName || 'VIP COUCH V4',
        guestName: params.fallbackBooking?.guestName || 'Miguel Santos',
        guestCount: params.fallbackBooking?.guestCount || 6,
        checkedInAt: new Date().toISOString(),
        serverName: assignedServer,
        welcomeAcknowledged: false,
        scanCount: 1,
      };
    }
    return {
      status: 'invalid' as const,
      passCode: normalized,
      message: `No VIP reservation found for ${normalized}.`,
    };
  }

  if (params.forceMode !== 'valid' && booking.checkedInAt) {
    booking.scanCount += 1;
    return {
      status: 'duplicate' as const,
      passCode: booking.passCode,
      tableName: booking.tableName,
      guestName: booking.guestName,
      guestCount: booking.guestCount,
      checkedInAt: booking.checkedInAt,
      scanCount: booking.scanCount,
      message: 'Screenshot alert — pass already checked in.',
    };
  }

  const assignedServer =
    (params.serverName || '').trim() ||
    booking.serverName ||
    defaultServerForTable(booking.tableId);
  booking.status = 'checked_in';
  booking.checkedInAt = new Date().toISOString();
  booking.serverName = assignedServer;
  booking.welcomeAcknowledged = false;
  booking.scanCount = Math.max(1, booking.scanCount + 1);

  // Mark booth seated
  const nightTables = store.tablesByNight[booking.eventNightSlug];
  const booth = nightTables?.find((t) => t.id === booking!.tableId);
  if (booth) {
    booth.status = 'seated';
  }

  return {
    status: 'valid' as const,
    passCode: booking.passCode,
    tableName: booking.tableName,
    guestName: booking.guestName,
    guestCount: booking.guestCount,
    checkedInAt: booking.checkedInAt,
    serverName: assignedServer,
    welcomeAcknowledged: false,
    scanCount: booking.scanCount,
  };
}

export function demoGreetTable(params: {
  passCode?: string | null;
  tableCode?: string | null;
  serverName?: string | null;
}): {
  ok: boolean;
  passCode?: string;
  tableCode?: string;
  serverName: string;
  serverScannedAt: string;
  welcomeAcknowledged: true;
} {
  const store = getStore();
  const nowIso = new Date().toISOString();
  const normalizedPass = (params.passCode || '').trim().toUpperCase();
  const normalizedTable = (params.tableCode || '').trim().toUpperCase();

  let matched: ConfirmedBooking | undefined;
  if (normalizedPass) {
    matched = store.bookings.get(normalizedPass);
  }
  if (!matched && normalizedTable) {
    for (const b of store.bookings.values()) {
      if (b.tableId.toUpperCase() === normalizedTable) {
        matched = b;
        break;
      }
    }
  }

  const resolvedServer =
    (params.serverName || '').trim() ||
    matched?.serverName ||
    defaultServerForTable(matched?.tableId || normalizedTable);

  if (matched) {
    matched.serverName = resolvedServer;
    matched.serverScannedAt = nowIso;
    matched.welcomeAcknowledged = true;
  }

  return {
    ok: true,
    passCode: matched?.passCode || (normalizedPass || undefined),
    tableCode: matched?.tableId || (normalizedTable || undefined),
    serverName: resolvedServer,
    serverScannedAt: nowIso,
    welcomeAcknowledged: true,
  };
}

export function demoResetServerState(): void {
  globalForDemo.__NIX_DEMO_STORE__ = {
    tablesByNight: createSeedTablesByNight(VENUE_CONFIG.id),
    bookings: new Map<string, ConfirmedBooking>(),
    promoters: SEED_PROMOTERS.map((p) => ({ ...p })),
  };
}
