'use client';

export const COMP_REQUESTS_STORAGE_KEY = 'nix_interpol_comp_requests_v1';
export const COMP_SYNC_CHANNEL_NAME = 'nix_interpol_comp_sync_v1';

export const COMP_REASON_PRESETS = [
  'VIP Regular',
  'Birthday / Celebration',
  'Service Recovery',
  'Promoter / House Guest',
] as const;

export const TABLE_DISCOUNT_PERCENT_PRESETS = [10, 15, 20] as const;

export type CompDiscountKind = 'item_comp' | 'percent_discount' | 'amount_discount';
export type CompRequestStatus = 'pending' | 'approved' | 'declined';

export interface CompDiscountRequest {
  id: string;
  tableCode: string;
  tableName: string;
  guestName: string;
  kind: CompDiscountKind;
  itemSkuId?: string;
  itemName?: string;
  itemUnitPricePhp?: number;
  percentOff?: number;
  discountAmountPhp: number;
  offerSummary: string;
  reason: string;
  note?: string;
  requestedBy: string;
  requestedByShort: string;
  status: CompRequestStatus;
  approvalMode?: 'owner_approved' | 'direct_gm';
  createdAt: string;
  resolvedAt: string | null;
  resolvedBy: string | null;
}

export interface BoothCompSummary {
  approvedDiscountPhp: number;
  approvedRequests: CompDiscountRequest[];
  pendingRequests: CompDiscountRequest[];
}

export function normalizeShortStaffName(raw?: string | null): string {
  const trimmed = (raw || 'VIP Staff').trim();
  if (trimmed.toLowerCase().includes('owner') || trimmed.toLowerCase().includes('gm')) {
    return 'Owner / GM';
  }
  const base = trimmed.replace(/\s*\(.*\)\s*$/, '').trim();
  return base || 'VIP Staff';
}

export function computeBoothCompSummary(
  tableCode: string,
  requests: CompDiscountRequest[]
): BoothCompSummary {
  const boothItems = requests.filter((r) => r.tableCode === tableCode);
  const approvedRequests = boothItems.filter((r) => r.status === 'approved');
  const pendingRequests = boothItems.filter((r) => r.status === 'pending');
  const approvedDiscountPhp = approvedRequests.reduce(
    (sum, r) => sum + Math.max(0, Number(r.discountAmountPhp) || 0),
    0
  );

  return {
    approvedDiscountPhp,
    approvedRequests,
    pendingRequests,
  };
}

/**
 * Clean initial demo comp state featuring 1 realistic pending VIP comp request
 * so the Owner Dashboard Audit pill immediately demonstrates live approvals.
 */
export function createDefaultCompRequests(nowMs: number = Date.now()): CompDiscountRequest[] {
  return [
    {
      id: 'comp-demo-vip1-greygoose',
      tableCode: 'VIP 1',
      tableName: 'VIP 1',
      guestName: 'Bianca Lim',
      kind: 'item_comp',
      itemSkuId: 'grey-goose',
      itemName: 'Grey Goose',
      itemUnitPricePhp: 4500,
      discountAmountPhp: 4500,
      offerSummary: 'Comp: Grey Goose Vodka (₱6,500)',
      reason: 'VIP Regular',
      note: 'Weekly VIP table host celebration',
      requestedBy: 'Marco (VIP Lead)',
      requestedByShort: 'Marco',
      status: 'pending',
      createdAt: new Date(nowMs - 4 * 60 * 1000).toISOString(),
      resolvedAt: null,
      resolvedBy: null,
    },
  ];
}

function getScopedCompStorageKey(venueId = 'interpol-cebu'): string {
  return venueId === 'interpol-cebu'
    ? COMP_REQUESTS_STORAGE_KEY
    : `${COMP_REQUESTS_STORAGE_KEY}:${venueId}`;
}

export function loadStoredCompRequests(
  demoZeroBaseSpend: boolean,
  venueId = 'interpol-cebu'
): CompDiscountRequest[] {
  const isDemo = venueId === 'interpol-cebu';
  if (typeof window === 'undefined') {
    return isDemo && !demoZeroBaseSpend ? createDefaultCompRequests() : [];
  }
  try {
    const raw = window.localStorage.getItem(getScopedCompStorageKey(venueId));
    if (raw === null) {
      return isDemo && !demoZeroBaseSpend ? createDefaultCompRequests() : [];
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed as CompDiscountRequest[];
    }
  } catch {
    // Ignore malformed localStorage state
  }
  return isDemo && !demoZeroBaseSpend ? createDefaultCompRequests() : [];
}

export function persistCompRequests(
  requests: CompDiscountRequest[],
  venueId = 'interpol-cebu'
) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getScopedCompStorageKey(venueId), JSON.stringify(requests));
  } catch {
    // Ignore quota errors
  }

  // Broadcast live updates across local browser tabs
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const channel = new BroadcastChannel(COMP_SYNC_CHANNEL_NAME);
      channel.postMessage({ type: 'comp_requests_updated', venueId, requests });
      channel.close();
    } catch {
      // Ignore BroadcastChannel errors
    }
  }
}

export async function fetchRemoteCompRequests(
  venueId = 'interpol-cebu'
): Promise<CompDiscountRequest[] | null> {
  try {
    const res = await fetch(`/api/comp-requests?venueId=${encodeURIComponent(venueId)}`, {
      cache: 'no-store',
    });
    if (!res.ok) {
      console.debug('[compRequests] GET /api/comp-requests failed:', res.status, venueId);
      return null;
    }
    const data = (await res.json()) as {
      ok?: boolean;
      requests?: CompDiscountRequest[];
    };
    if (data?.ok && Array.isArray(data.requests)) {
      return data.requests;
    }
  } catch (err) {
    console.debug('[compRequests] fetchRemoteCompRequests error:', err);
  }
  return null;
}

export async function syncCompAuditSafely(
  entry: CompDiscountRequest,
  venueId = 'interpol-cebu'
): Promise<void> {
  try {
    const res = await fetch('/api/comp-requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ venueId, request: entry }),
    });
    if (!res.ok) {
      console.debug('[compRequests] POST /api/comp-requests failed:', res.status, entry.id);
    }
  } catch (err) {
    console.debug('[compRequests] syncCompAuditSafely error:', err);
  }
}
