export type BoothZone = 'dj' | 'vip' | 'hightop';
export type ZoneFilter = 'all' | BoothZone;
export type BoothStatus = 'available' | 'held' | 'booked' | 'seated';
export type AppMode = 'guest' | 'staff';
export type StaffTab = 'floor' | 'scanner' | 'promoters';

export interface EventNight {
  id: string;
  label: string;
  tag: string;
  doorsOpen: string;
  promoTitle: string;
  promoSubtitle: string;
  promoImage: string;
  promoGlowCss: string;
  promoFallbackGradient: string;
}

export interface BottleItem {
  id: string;
  name: string;
  price: number;
  imageUrl?: string;
}

export interface PreorderedBottle {
  id: string;
  name: string;
  price: number;
  qty: number;
}

export interface FloorplanTable {
  id: string; // booth code: DJ1, DJ2, V1..V6, H1..H4
  dbId?: string;
  venueId: string;
  eventNightSlug: string;
  name: string;
  zone: BoothZone;
  floorLevel?: 'upstairs' | 'downstairs';
  capacity: number;
  minSpend: number;
  deposit: number;
  vibe: string;
  status: BoothStatus;
  heldUntil?: string | null;
  holdToken?: string | null;
  guest: string | null;
  promoter: string | null;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SplitShare {
  id: string;
  name: string;
  share: number;
  isHost: boolean;
  paid: boolean;
  paidAt?: string | null;
}

export interface ConfirmedBooking {
  id: string;
  passCode: string; // INT-CEB-XXXX
  qrToken?: string | null;
  venueId: string;
  eventNightSlug: string;
  dateLabel: string;
  tableId: string;
  tableName: string;
  minSpend: number;
  deposit: number;
  convenienceFee: number;
  totalPaid: number;
  guestName: string;
  guestPhone: string;
  guestCount: number;
  promoterRef: string;
  promoterHandle: string;
  preorderedBottles: PreorderedBottle[];
  arrivalWindow?: string | null;
  paymentMethod?: 'instapay_qr' | 'pay_at_door' | 'gcash';
  paymentReference?: string | null;
  paymentBadge?: 'PENDING VERIFICATION' | 'PAY AT DOOR' | 'ESCROW PAID' | 'PAID';
  status?:
    | 'confirmed'
    | 'paid'
    | 'pending_checkin'
    | 'checked_in'
    | 'seated'
    | 'billed_out'
    | 'completed';
  checkedInAt?: string | null;
  assignedServerId?: string | null;
  serverName?: string | null;
  serverScannedAt?: string | null;
  seatedAt?: string | null;
  firstOrderAt?: string | null;
  welcomeAcknowledged?: boolean;
  scanCount: number;
  createdAt: string;
  splitShares: SplitShare[];
}

export interface PromoterRecord {
  id: string;
  refCode: string;
  name: string;
  handle: string;
  commissionRate: number;
  tables: number;
  volume: number;
}

export interface ToastItem {
  id: string;
  message: string;
  type: 'info' | 'success' | 'warn';
}

export interface DoorScanResult {
  status: 'valid' | 'duplicate' | 'invalid';
  passCode: string;
  tableName?: string;
  guestName?: string;
  guestCount?: number;
  checkedInAt?: string;
  serverName?: string | null;
  welcomeAcknowledged?: boolean;
  scanCount?: number;
  message?: string;
}
