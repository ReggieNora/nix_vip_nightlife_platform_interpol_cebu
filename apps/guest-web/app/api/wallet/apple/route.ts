import crypto from 'node:crypto';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

interface AppleWalletRequestBody {
  passCode?: string;
  guestName?: string;
  tableName?: string;
  dateLabel?: string;
  doorsOpen?: string;
  arrivalWindow?: string;
  guestCount?: number;
  minSpend?: number;
}

/**
 * Minimal uncompressed ZIP builder for `.pkpass` archives (zero external zip deps).
 */
function buildUncompressedZip(entries: Array<{ name: string; data: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    crcTable[n] = c >>> 0;
  }

  const crc32 = (buf: Buffer): number => {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i += 1) {
      crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  };

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const data = entry.data;
    const crc = crc32(data);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(0, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(data.length, 18);
    localHeader.writeUInt32LE(data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, data);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(0, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(data.length, 20);
    centralHeader.writeUInt32LE(data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + data.length;
  }

  const centralSize = centralParts.reduce((s, b) => s + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as AppleWalletRequestBody;
    const passCode = (body.passCode || '').trim();
    if (!passCode) {
      return NextResponse.json(
        { ok: false, configured: false, error: 'passCode is required.' },
        { status: 400 }
      );
    }

    const passCert = (process.env.APPLE_PASS_CERT || '').trim();
    const passKey = (process.env.APPLE_PASS_KEY || '').trim();
    const passTypeId = (process.env.APPLE_PASS_TYPE_ID || 'pass.com.nixnightlife.interpol').trim();
    const teamId = (process.env.APPLE_TEAM_ID || '').trim();

    if (!passCert || !passKey || !teamId) {
      return NextResponse.json({
        ok: false,
        configured: false,
        fallback: 'save_image',
        message:
          'Apple Wallet certificate (APPLE_PASS_CERT / APPLE_TEAM_ID) is not configured yet — saving VIP Pass image instead.',
      });
    }

    const passJsonObj = {
      formatVersion: 1,
      passTypeIdentifier: passTypeId,
      serialNumber: passCode,
      teamIdentifier: teamId,
      organizationName: 'Interpol Cebu',
      description: 'Interpol Cebu VIP Entry Pass',
      backgroundColor: 'rgb(9, 5, 18)',
      foregroundColor: 'rgb(255, 255, 255)',
      labelColor: 'rgb(229, 184, 105)',
      logoText: 'INTERPOL VIP',
      barcode: {
        message: passCode,
        format: 'PKBarcodeFormatQR',
        messageEncoding: 'iso-8859-1',
        altText: passCode,
      },
      barcodes: [
        {
          message: passCode,
          format: 'PKBarcodeFormatQR',
          messageEncoding: 'iso-8859-1',
          altText: passCode,
        },
      ],
      eventTicket: {
        primaryFields: [
          {
            key: 'table',
            label: 'TABLE / BOOTH',
            value: body.tableName || 'VIP Table',
          },
        ],
        secondaryFields: [
          {
            key: 'guest',
            label: 'GUEST',
            value: body.guestName || 'VIP Guest',
          },
          {
            key: 'night',
            label: 'EVENT NIGHT',
            value: body.dateLabel || 'Tonight',
          },
        ],
        auxiliaryFields: [
          {
            key: 'arrival',
            label: 'ARRIVAL',
            value: body.arrivalWindow || body.doorsOpen || '10:30 PM',
          },
          {
            key: 'pax',
            label: 'PARTY SIZE',
            value: `${body.guestCount || 6} Guests`,
          },
        ],
      },
    };

    const passJsonBuf = Buffer.from(JSON.stringify(passJsonObj, null, 2), 'utf8');
    const manifestObj: Record<string, string> = {
      'pass.json': crypto.createHash('sha1').update(passJsonBuf).digest('hex'),
    };
    const manifestBuf = Buffer.from(JSON.stringify(manifestObj), 'utf8');

    // Sign manifest when valid PEM private key is supplied
    const signer = crypto.createSign('RSA-SHA256');
    signer.update(manifestBuf);
    signer.end();
    const signatureBuf = signer.sign(passKey.replace(/\\n/g, '\n'));

    const pkpassZip = buildUncompressedZip([
      { name: 'pass.json', data: passJsonBuf },
      { name: 'manifest.json', data: manifestBuf },
      { name: 'signature', data: signatureBuf },
    ]);

    return new NextResponse(new Uint8Array(pkpassZip), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.apple.pkpass',
        'Content-Disposition': `attachment; filename="${passCode}.pkpass"`,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to generate Apple Wallet pass';
    console.error('[api/wallet/apple] error:', message);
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
