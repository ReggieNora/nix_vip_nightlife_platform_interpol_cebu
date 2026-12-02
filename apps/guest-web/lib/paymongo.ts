import crypto from 'crypto';

export interface PayMongoSignatureParts {
  timestamp: string;
  testSignature?: string;
  liveSignature?: string;
}

export function parsePayMongoSignature(header: string | null): PayMongoSignatureParts | null {
  if (!header) return null;
  const parts = header.split(',').reduce<Record<string, string>>((acc, segment) => {
    const [key, value] = segment.split('=');
    if (key && value) {
      acc[key.trim()] = value.trim();
    }
    return acc;
  }, {});

  if (!parts.t) return null;
  return {
    timestamp: parts.t,
    testSignature: parts.te,
    liveSignature: parts.li,
  };
}

/**
 * Verifies the official PayMongo `Paymongo-Signature` HMAC-SHA256 header.
 * Format: `t=<unix_timestamp>,te=<test_hmac>,li=<live_hmac>`
 * Payload signed by PayMongo: `${timestamp}.${rawBody}`
 */
export function verifyPayMongoSignature(
  rawBody: string,
  signatureHeader: string | null,
  webhookSecret: string,
  isLiveMode = false
): boolean {
  const parsed = parsePayMongoSignature(signatureHeader);
  if (!parsed) return false;

  const expectedSig = isLiveMode ? parsed.liveSignature : parsed.testSignature || parsed.liveSignature;
  if (!expectedSig) return false;

  const signedPayload = `${parsed.timestamp}.${rawBody}`;
  const computed = crypto.createHmac('sha256', webhookSecret).update(signedPayload).digest('hex');

  try {
    const a = Buffer.from(computed, 'hex');
    const b = Buffer.from(expectedSig, 'hex');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function calculateCheckoutAmounts(depositPhp: number, includeConvenienceFee: boolean) {
  const deposit = Math.max(0, Math.round(depositPhp));
  const convenienceFee = includeConvenienceFee ? Math.round(deposit * 0.025 * 100) / 100 : 0;
  const totalPhp = Math.round((deposit + convenienceFee) * 100) / 100;
  const amountCentavos = Math.round(totalPhp * 100);
  return { deposit, convenienceFee, totalPhp, amountCentavos };
}
