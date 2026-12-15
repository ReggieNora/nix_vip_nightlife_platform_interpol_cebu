import { NextResponse } from 'next/server';
import {
  handleSendPushNotification,
  type ServerPushRequestBody,
} from '@nix/database/push-server';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as ServerPushRequestBody;
    const result = await handleSendPushNotification(body);
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to send notification';
    console.error('[bar-display/api/notifications/send] error:', message);
    return NextResponse.json(
      { ok: false, mode: 'in_app_fallback', sent: 0, failed: 0, pruned: 0, error: message },
      { status: 200 }
    );
  }
}
