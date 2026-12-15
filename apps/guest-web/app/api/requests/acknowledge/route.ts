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
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to acknowledge request';
    console.error('[guest-web/api/requests/acknowledge] error:', message);
    return NextResponse.json(
      { ok: false, error: message, reason: 'acknowledge_error' },
      { status: 200 }
    );
  }
}
