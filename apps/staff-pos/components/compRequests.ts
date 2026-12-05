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
      id: 'comp-demo-v1-greygoose',
      tableCode: 'V1',
      tableName: 'VIP Couch V1',
      guestName: 'Bianca Lim',
      kind: 'item_comp',
      itemSkuId: 'greygoose-750',
      itemName: 'Grey Goose Vodka',
      itemUnitPricePhp: 6500,
      discountAmountPhp: 6500,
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

export function loadStoredCompRequests(demoZeroBaseSpend: boolean): CompDiscountRequest[] {
  if (typeof window === 'undefined') {
    return demoZeroBaseSpend ? [] : createDefaultCompRequests();
  }
  try {
    const raw = window.localStorage.getItem(COMP_REQUESTS_STORAGE_KEY);
    if (raw === null) {
      return demoZeroBaseSpend ? [] : createDefaultCompRequests();
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed as CompDiscountRequest[];
    }
  } catch {
    // Ignore malformed localStorage state
  }
  return demoZeroBaseSpend ? [] : createDefaultCompRequests();
}

export function persistCompRequests(requests: CompDiscountRequest[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(COMP_REQUESTS_STORAGE_KEY, JSON.stringify(requests));
  } catch {
    // Ignore quota errors
  }

  // Broadcast live updates across local browser tabs without touching missing Supabase tables
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const channel = new BroadcastChannel(COMP_SYNC_CHANNEL_NAME);
      channel.postMessage({ type: 'comp_requests_updated', requests });
      channel.close();
    } catch {
      // Ignore BroadcastChannel errors
    }
  }
}

/**
 * Guarded no-op hook for optional Supabase `comp_requests` / `audit_logs` sync.
 * Only attempts remote writes when explicitly enabled via `NEXT_PUBLIC_ENABLE_COMP_SUPABASE_SYNC=true`,
 * preventing browser console 404 errors when optional tables are not provisioned.
 */
export async function syncCompAuditSafely(
  _entry: CompDiscountRequest
): Promise<void> {
  if (process.env.NEXT_PUBLIC_ENABLE_COMP_SUPABASE_SYNC !== 'true') {
    return;
  }
  // Reserved for live Postgres comp_requests / audit_logs table persistence when provisioned
}
