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
  } catch {
    return NextResponse.json(
      { ok: false, mode: 'in_app_fallback', sent: 0, pruned: 0 },
      { status: 400 }
    );
  }
}
