const PLACEHOLDER_TOKENS = [
  'your-project',
  'your_supabase',
  'your_paymongo',
  'placeholder',
  'changeme',
  'pk_test_xxx',
  'sk_test_xxx',
  'whsk_xxx',
];

function isFilledValue(value: string | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  return !PLACEHOLDER_TOKENS.some((token) => lower.includes(token));
}

export function isValidHttpsUrl(value: string | undefined): boolean {
  if (!isFilledValue(value)) return false;
  const trimmed = value!.trim();
  if (!trimmed.startsWith('https://')) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function getVenueId(): string {
  return process.env.NEXT_PUBLIC_VENUE_ID?.trim() || 'interpol-cebu';
}

export function getAppUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL?.trim() || 'http://localhost:3000';
}

export function getPaymentMode(): 'manual_qr' | 'paymongo' {
  const mode = (process.env.NEXT_PUBLIC_PAYMENT_MODE || 'manual_qr').trim().toLowerCase();
  return mode === 'paymongo' ? 'paymongo' : 'manual_qr';
}

export function isDemoMode(): boolean {
  if (process.env.NEXT_PUBLIC_DEMO_MODE === 'true') return true;
  return !hasLiveSupabaseClient();
}

export function hasLiveSupabaseClient(): boolean {
  if (process.env.NEXT_PUBLIC_DEMO_MODE === 'true') return false;
  return (
    isValidHttpsUrl(process.env.NEXT_PUBLIC_SUPABASE_URL) &&
    isFilledValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
  );
}

export function hasLiveSupabaseAdmin(): boolean {
  if (process.env.NEXT_PUBLIC_DEMO_MODE === 'true') return false;
  return (
    isValidHttpsUrl(process.env.NEXT_PUBLIC_SUPABASE_URL) &&
    isFilledValue(process.env.SUPABASE_SERVICE_ROLE_KEY)
  );
}

export function hasLivePayMongo(): boolean {
  if (process.env.NEXT_PUBLIC_DEMO_MODE === 'true') return false;
  const secret = process.env.PAYMONGO_SECRET_KEY?.trim();
  if (!isFilledValue(secret)) return false;
  return Boolean(secret && (secret.startsWith('sk_test_') || secret.startsWith('sk_live_')));
}

export function hasPayMongoWebhookSecret(): boolean {
  if (process.env.NEXT_PUBLIC_DEMO_MODE === 'true') return false;
  return isFilledValue(process.env.PAYMONGO_WEBHOOK_SECRET);
}
