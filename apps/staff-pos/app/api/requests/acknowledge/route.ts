import { NextResponse } from 'next/server';
import {
  handleAcknowledgeTableRequest,
  type AcknowledgeTableRequestInput,
} from '@nix/database/push-server';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as AcknowledgeTableRequestInput;
    const result = await handleAcknowledgeTableRequest(body);
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  } catch {
    return NextResponse.json(
      { ok: false, reason: 'invalid_json' },
      { status: 400 }
    );
  }
}
