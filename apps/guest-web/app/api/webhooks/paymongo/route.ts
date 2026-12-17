import { NextResponse } from 'next/server';
import { demoConfirmBooking } from '@/lib/demo-server-state';
import { getVenueId, hasPayMongoWebhookSecret, isDemoMode } from '@/lib/env';
import { EVENT_NIGHTS, generatePassCode, resolvePromoterHandle } from '@/lib/mock-data';
import { verifyPayMongoSignature } from '@/lib/paymongo';
import { getSupabaseAdminClient, getSupabaseBrowserClient } from '@/lib/supabase';

interface WebhookMetadata {
  venue_id?: string;
  event_night_slug?: string;
  date_label?: string;
  table_code?: string;
  table_name?: string;
  min_spend_php?: string | number;
  deposit_php?: string | number;
  convenience_fee_php?: string | number;
  total_paid_php?: string | number;
  guest_name?: string;
  guest_phone?: string;
  guest_count?: string | number;
  promoter_ref?: string;
  preordered_bottles?: string | Array<{ id: string; name: string; price: number; qty: number }>;
}

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const signatureHeader = request.headers.get('paymongo-signature');
    const isSandboxHeader = request.headers.get('x-nix-sandbox') === 'true';

    // Verify HMAC signature when a live PayMongo webhook secret is configured
    if (!isDemoMode() && hasPayMongoWebhookSecret() && !isSandboxHeader) {
      const secret = process.env.PAYMONGO_WEBHOOK_SECRET!.trim();
      const isLiveKey = Boolean(process.env.PAYMONGO_SECRET_KEY?.startsWith('sk_live_'));
      const valid = verifyPayMongoSignature(rawBody, signatureHeader, secret, isLiveKey);
      if (!valid) {
        return NextResponse.json(
          { ok: false, error: 'Invalid Paymongo-Signature header.' },
          { status: 401 }
        );
      }
    }

    const payload = JSON.parse(rawBody);

    // Support both official PayMongo webhook envelope and local sandbox confirmation payload
    const eventType: string =
      payload?.data?.attributes?.type ||
      payload?.type ||
      'checkout_session.payment.paid';

    if (
      eventType !== 'checkout_session.payment.paid' &&
      eventType !== 'payment.paid' &&
      eventType !== 'sandbox.gcash.authorized'
    ) {
      return NextResponse.json({ ok: true, ignored: true, eventType });
    }

    const resourceAttributes =
      payload?.data?.attributes?.data?.attributes || payload?.attributes || payload;
    const meta: WebhookMetadata = resourceAttributes?.metadata || payload?.metadata || {};

    const fallbackNight = EVENT_NIGHTS[1] || EVENT_NIGHTS[0];
    const venueId = String(meta.venue_id || getVenueId());
    const eventNightSlug = String(meta.event_night_slug || fallbackNight?.id || 'sat-dec-19');
    const dateLabel = String(meta.date_label || fallbackNight?.label || 'Upcoming Night');
    const tableCode = String(meta.table_code || '').trim();
    const tableName = String(meta.table_name || `VIP Booth ${tableCode}`);
    const minSpend = Number(meta.min_spend_php ?? 15000);
    const deposit = Number(meta.deposit_php ?? 5000);
    const convenienceFee = Number(meta.convenience_fee_php ?? 0);
    const totalPaid = Number(meta.total_paid_php ?? deposit + convenienceFee);
    const guestName = String(meta.guest_name || 'VIP Guest').trim();
    const guestPhone = String(meta.guest_phone || '+63 917 842 9104').trim();
    const guestCount = Number(meta.guest_count ?? 6);
    const promoterRef = String(meta.promoter_ref || 'marco').trim();

    let preorderedBottles: Array<{ id: string; name: string; price: number; qty: number }> = [];
    if (typeof meta.preordered_bottles === 'string') {
      try {
        preorderedBottles = JSON.parse(meta.preordered_bottles);
      } catch {
        preorderedBottles = [];
      }
    } else if (Array.isArray(meta.preordered_bottles)) {
      preorderedBottles = meta.preordered_bottles;
    }

    if (!tableCode) {
      return NextResponse.json(
        { ok: false, error: 'Missing table_code in webhook metadata.' },
        { status: 400 }
      );
    }

    const admin = !isDemoMode()
      ? (getSupabaseAdminClient() ?? getSupabaseBrowserClient())
      : null;

    if (admin) {
      const passCode = generatePassCode();
      const promoterInfo = resolvePromoterHandle(promoterRef);

      // 1. Update booth from held -> booked
      const { data: tableRow } = await admin
        .from('floorplan_tables')
        .update({
          status: 'booked',
          held_until: null,
          hold_token: null,
          guest_name: guestName,
          promoter_ref: promoterInfo.refCode,
          updated_at: new Date().toISOString(),
        })
        .eq('venue_id', venueId)
        .eq('event_night_slug', eventNightSlug)
        .eq('code', tableCode)
        .select('id, event_night_id, name, min_spend_php, deposit_php')
        .single();

      // 2. Insert confirmed booking
      const { data: bookingRow, error: bookingError } = await admin
        .from('bookings')
        .insert({
          venue_id: venueId,
          event_night_id: tableRow?.event_night_id ?? null,
          event_night_slug: eventNightSlug,
          table_id: tableRow?.id ?? null,
          table_code: tableCode,
          table_name: tableRow?.name ?? tableName,
          pass_code: passCode,
          guest_name: guestName,
          guest_phone: guestPhone,
          guest_count: guestCount,
          promoter_ref: promoterInfo.refCode,
          min_spend_php: tableRow?.min_spend_php ?? minSpend,
          deposit_php: tableRow?.deposit_php ?? deposit,
          convenience_fee_php: convenienceFee,
          total_paid_php: totalPaid,
          preordered_bottles: preorderedBottles,
          paymongo_checkout_id: payload?.data?.attributes?.data?.id ?? payload?.sessionId ?? null,
          payment_status: 'paid',
        })
        .select('*')
        .single();

      if (bookingError) {
        return NextResponse.json({ ok: false, error: bookingError.message }, { status: 500 });
      }

      // 3. Seed 4 GCash split shares
      const sharePhp = Math.round((tableRow?.deposit_php ?? deposit) / 4);
      const { data: splitRows } = await admin
        .from('split_shares')
        .insert([
          {
            venue_id: venueId,
            booking_id: bookingRow.id,
            pass_code: passCode,
            friend_name: `${guestName} (Host)`,
            share_php: sharePhp,
            is_host: true,
            paid: true,
            paid_at: new Date().toISOString(),
          },
          {
            venue_id: venueId,
            booking_id: bookingRow.id,
            pass_code: passCode,
            friend_name: 'Anton Sy',
            share_php: sharePhp,
            is_host: false,
            paid: false,
          },
          {
            venue_id: venueId,
            booking_id: bookingRow.id,
            pass_code: passCode,
            friend_name: 'Katrina Chua',
            share_php: sharePhp,
            is_host: false,
            paid: false,
          },
          {
            venue_id: venueId,
            booking_id: bookingRow.id,
            pass_code: passCode,
            friend_name: 'Rafa Velasco',
            share_php: sharePhp,
            is_host: false,
            paid: false,
          },
        ])
        .select('*');

      // 4. Credit promoter ?ref= tag
      await admin.rpc('credit_promoter_booking', {
        p_venue_id: venueId,
        p_ref_code: promoterInfo.refCode,
        p_volume_php: tableRow?.min_spend_php ?? minSpend,
      });

      return NextResponse.json({
        ok: true,
        mode: 'live',
        booking: {
          id: bookingRow.id,
          passCode,
          venueId,
          eventNightSlug,
          dateLabel,
          tableId: tableCode,
          tableName: bookingRow.table_name,
          minSpend: Number(bookingRow.min_spend_php),
          deposit: Number(bookingRow.deposit_php),
          convenienceFee: Number(bookingRow.convenience_fee_php),
          totalPaid: Number(bookingRow.total_paid_php),
          guestName,
          guestPhone,
          guestCount,
          promoterRef: promoterInfo.refCode,
          promoterHandle: promoterInfo.handle,
          preorderedBottles,
          checkedInAt: null,
          scanCount: 0,
          createdAt: bookingRow.created_at,
          splitShares: (splitRows || []).map((s) => ({
            id: s.id,
            name: s.friend_name,
            share: Number(s.share_php),
            isHost: Boolean(s.is_host),
            paid: Boolean(s.paid),
            paidAt: s.paid_at,
          })),
        },
      });
    }

    // Demo/Sandbox confirmation
    const booking = demoConfirmBooking({
      venueId,
      eventNightSlug,
      dateLabel,
      tableCode,
      tableName,
      minSpend,
      deposit,
      convenienceFee,
      totalPaid,
      guestName,
      guestPhone,
      guestCount,
      promoterRef,
      preorderedBottles,
    });

    return NextResponse.json({
      ok: true,
      mode: 'demo',
      booking,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Webhook processing failed.' },
      { status: 500 }
    );
  }
}
