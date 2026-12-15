import crypto from 'node:crypto';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

interface GoogleWalletRequestBody {
  passCode?: string;
  guestName?: string;
  tableName?: string;
  dateLabel?: string;
  doorsOpen?: string;
  arrivalWindow?: string;
  guestCount?: number;
  minSpend?: number;
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as GoogleWalletRequestBody;
    const passCode = (body.passCode || '').trim();
    if (!passCode) {
      return NextResponse.json(
        { ok: false, configured: false, error: 'passCode is required.' },
        { status: 400 }
      );
    }

    const issuerId = (process.env.GOOGLE_WALLET_ISSUER_ID || '').trim();
    const clientEmail = (process.env.GOOGLE_WALLET_CLIENT_EMAIL || '').trim();
    const rawPrivateKey = (process.env.GOOGLE_WALLET_PRIVATE_KEY || '').trim();

    if (!issuerId || !clientEmail || !rawPrivateKey) {
      return NextResponse.json({
        ok: false,
        configured: false,
        fallback: 'save_image',
        message:
          'Google Wallet credentials (GOOGLE_WALLET_ISSUER_ID) are not configured yet — saving VIP Pass image instead.',
      });
    }

    const privateKey = rawPrivateKey.replace(/\\n/g, '\n');
    const classId = `${issuerId}.interpol_cebu_vip_event`;
    const safeObjectSuffix = passCode.replace(/[^A-Za-z0-9_.-]/g, '_');
    const objectId = `${issuerId}.${safeObjectSuffix}`;

    const claims = {
      iss: clientEmail,
      aud: 'google',
      typ: 'savetowallet',
      iat: Math.floor(Date.now() / 1000),
      origins: [],
      payload: {
        eventTicketObjects: [
          {
            id: objectId,
            classId,
            state: 'ACTIVE',
            ticketHolderName: body.guestName || 'VIP Guest',
            ticketNumber: passCode,
            seatInfo: {
              section: {
                defaultValue: {
                  language: 'en-US',
                  value: body.tableName || 'VIP Booth',
                },
              },
            },
            barcode: {
              type: 'QR_CODE',
              value: passCode,
              alternateText: passCode,
            },
            hexBackgroundColor: '#090512',
          },
        ],
      },
    };

    const headerB64 = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const payloadB64 = base64UrlEncode(JSON.stringify(claims));
    const signingInput = `${headerB64}.${payloadB64}`;

    const signer = crypto.createSign('RSA-SHA256');
    signer.update(signingInput);
    signer.end();
    const signatureB64 = base64UrlEncode(signer.sign(privateKey));

    const jwt = `${signingInput}.${signatureB64}`;
    const saveUrl = `https://pay.google.com/gp/v/save/${jwt}`;

    return NextResponse.json({
      ok: true,
      configured: true,
      saveUrl,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to generate Google Wallet JWT';
    console.error('[api/wallet/google] error:', message);
    return NextResponse.json(
      {
        ok: false,
        configured: false,
        fallback: 'save_image',
        error: message,
      },
      { status: 200 }
    );
  }
}
