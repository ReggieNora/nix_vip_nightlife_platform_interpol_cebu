import { NextResponse } from 'next/server';
import { getAppUrl, getVenueId, hasLivePayMongo, isDemoMode } from '@/lib/env';
import { calculateCheckoutAmounts } from '@/lib/paymongo';
import { EVENT_NIGHTS } from '@/lib/mock-data';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const venueId = String(body.venueId || getVenueId());
    const fallbackNight = EVENT_NIGHTS[1] || EVENT_NIGHTS[0];
    const eventNightSlug = String(body.eventNightSlug || fallbackNight?.id || 'sat-dec-19');
    const dateLabel = String(body.dateLabel || fallbackNight?.label || 'Upcoming Night');
    const tableCode = String(body.tableCode || '').trim();
    const tableName = String(body.tableName || `VIP Booth ${tableCode}`);
    const depositPhp = Number(body.depositPhp ?? 0);
    const minSpendPhp = Number(body.minSpendPhp ?? depositPhp);
    const includeConvenienceFee = Boolean(body.includeConvenienceFee ?? true);
    const guestName = String(body.guestName || '').trim();
    const guestPhone = String(body.guestPhone || '').trim();
    const guestCount = Number(body.guestCount ?? 6);
    const promoterRef = String(body.promoterRef || 'marco').trim();
    const holdToken = String(body.holdToken || '');
    const preorderedBottles = Array.isArray(body.preorderedBottles) ? body.preorderedBottles : [];

    if (!tableCode || !guestName || depositPhp <= 0) {
      return NextResponse.json(
        { ok: false, error: 'tableCode, guestName, and a valid PHP deposit are required.' },
        { status: 400 }
      );
    }

    const { deposit, convenienceFee, totalPhp, amountCentavos } = calculateCheckoutAmounts(
      depositPhp,
      includeConvenienceFee
    );
    const referenceNumber = `VIP-${tableCode}-${eventNightSlug.toUpperCase()}`;

    // Live PayMongo GCash Checkout Session when secret key is configured
    if (!isDemoMode() && hasLivePayMongo()) {
      const secretKey = process.env.PAYMONGO_SECRET_KEY!.trim();
      const authHeader = `Basic ${Buffer.from(`${secretKey}:`).toString('base64')}`;
      const appUrl = getAppUrl();

      const lineItems: Array<{
        currency: string;
        amount: number;
        name: string;
        quantity: number;
        description?: string;
      }> = [
        {
          currency: 'PHP',
          amount: Math.round(deposit * 100),
          name: `${tableName} — VIP Escrow Lock Deposit`,
          quantity: 1,
          description: `Interpol Cebu • ${dateLabel} • 100% consumable toward ₱${minSpendPhp.toLocaleString('en-PH')} min.`,
        },
      ];

      if (includeConvenienceFee && convenienceFee > 0) {
        lineItems.push({
          currency: 'PHP',
          amount: Math.round(convenienceFee * 100),
          name: 'Nix Booking & GCash Convenience Fee (2.5%)',
          quantity: 1,
        });
      }

      const paymongoResponse = await fetch('https://api.paymongo.com/v1/checkout_sessions', {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          data: {
            attributes: {
              billing: {
                name: guestName,
                phone: guestPhone.startsWith('+63') ? guestPhone : `+63${guestPhone.replace(/\s+/g, '')}`,
              },
              send_email_receipt: false,
              show_description: true,
              show_line_items: true,
              description: `Nix VIP Table Lock — ${tableName} (${dateLabel})`,
              reference_number: referenceNumber,
              payment_method_types: ['gcash'],
              line_items: lineItems,
              success_url: `${appUrl}/?checkout=success&ref=${encodeURIComponent(referenceNumber)}`,
              cancel_url: `${appUrl}/?checkout=cancelled&table=${encodeURIComponent(tableCode)}`,
              metadata: {
                venue_id: venueId,
                event_night_slug: eventNightSlug,
                date_label: dateLabel,
                table_code: tableCode,
                table_name: tableName,
                min_spend_php: String(minSpendPhp),
                deposit_php: String(deposit),
                convenience_fee_php: String(convenienceFee),
                total_paid_php: String(totalPhp),
                guest_name: guestName,
                guest_phone: guestPhone,
                guest_count: String(guestCount),
                promoter_ref: promoterRef,
                hold_token: holdToken,
                preordered_bottles: JSON.stringify(preorderedBottles),
              },
            },
          },
        }),
      });

      const paymongoJson = await paymongoResponse.json();

      if (!paymongoResponse.ok) {
        const message =
          paymongoJson?.errors?.[0]?.detail || 'PayMongo checkout session creation failed.';
        return NextResponse.json({ ok: false, error: message }, { status: 502 });
      }

      const checkoutSession = paymongoJson.data;
      return NextResponse.json({
        ok: true,
        mode: 'live',
        sessionId: checkoutSession.id,
        checkoutUrl: checkoutSession.attributes.checkout_url,
        referenceNumber,
        currency: 'PHP',
        depositPhp: deposit,
        convenienceFeePhp: convenienceFee,
        totalPhp,
        amountCentavos,
      });
    }

    // Local Sandbox Fallback when PAYMONGO_SECRET_KEY is blank/placeholder or NEXT_PUBLIC_DEMO_MODE=true
    return NextResponse.json({
      ok: true,
      mode: 'sandbox',
      sessionId: `cs_sandbox_${crypto.randomUUID().slice(0, 12)}`,
      checkoutUrl: null,
      sandboxRedirectUrl: `/api/webhooks/paymongo`,
      referenceNumber,
      currency: 'PHP',
      depositPhp: deposit,
      convenienceFeePhp: convenienceFee,
      totalPhp,
      amountCentavos,
      holdToken,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Checkout error.' },
      { status: 500 }
    );
  }
}
