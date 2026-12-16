import { NextResponse } from 'next/server';
import {
  createNixSupabaseAdminClient,
  createNixSupabaseClient,
  isSuperAdminEmail,
  type VenueFeatureFlags,
  type VenueStatus,
} from '@nix/database';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      actorEmail?: string;
      action:
        | 'provision_venue'
        | 'set_status'
        | 'toggle_flag'
        | 'transfer_owner'
        | 'force_reauth'
        | 'update_pricing'
        | 'delete_tenant';
      venueId: string;
      name?: string;
      city?: string;
      timezone?: string;
      ownerEmail?: string;
      status?: VenueStatus;
      featureFlags?: VenueFeatureFlags;
      newOwnerEmail?: string;
      feeRateBps?: number;
      setupFeePhp?: number;
    };

    const actorEmail = (body.actorEmail || '').trim().toLowerCase();
    if (actorEmail && !isSuperAdminEmail(actorEmail)) {
      return NextResponse.json(
        { ok: false, error: 'Unauthorized: Super-Admin privileges required.' },
        { status: 403 }
      );
    }

    const supabase = createNixSupabaseAdminClient() ?? createNixSupabaseClient();
    if (!supabase) {
      return NextResponse.json({ ok: true, mode: 'local_demo' });
    }

    const nowIso = new Date().toISOString();

    if (body.action === 'provision_venue' && body.name && body.ownerEmail) {
      const cleanEmail = body.ownerEmail.trim().toLowerCase();
      const venueRow = {
        id: body.venueId,
        name: body.name.trim(),
        slug: body.venueId,
        city: (body.city || 'Cebu City').trim(),
        timezone: (body.timezone || 'Asia/Manila').trim(),
        is_demo: false,
        onboarding_completed: false,
        status: 'active',
        fee_rate_bps: Math.max(0, Number(body.feeRateBps ?? 250)),
        setup_fee_php: Math.max(0, Number(body.setupFeePhp ?? 0)),
        owner_email: cleanEmail,
        logo_url: null,
        updated_at: nowIso,
      };
      await supabase.from('venues').upsert(venueRow, { onConflict: 'id' });
      await supabase.from('venue_members').insert({
        venue_id: body.venueId,
        email: cleanEmail,
        full_name: `${body.name.trim()} Owner`,
        role: 'owner',
        active: true,
      });
      return NextResponse.json({ ok: true, action: 'provision_venue', venue: venueRow });
    }

    if (body.action === 'set_status' && body.status) {
      await supabase
        .from('venues')
        .update({ status: body.status, updated_at: nowIso })
        .eq('id', body.venueId);
      return NextResponse.json({ ok: true, action: 'set_status', status: body.status });
    }

    if (body.action === 'toggle_flag' && body.featureFlags) {
      await supabase
        .from('venues')
        .update({ feature_flags: body.featureFlags, updated_at: nowIso })
        .eq('id', body.venueId);
      return NextResponse.json({ ok: true, action: 'toggle_flag' });
    }

    if (body.action === 'transfer_owner' && body.newOwnerEmail) {
      const cleanEmail = body.newOwnerEmail.trim().toLowerCase();
      await supabase
        .from('venues')
        .update({ owner_email: cleanEmail, updated_at: nowIso })
        .eq('id', body.venueId);

      // Update venue_members owner record if present
      await supabase
        .from('venue_members')
        .update({ email: cleanEmail, updated_at: nowIso })
        .eq('venue_id', body.venueId)
        .eq('role', 'owner');

      return NextResponse.json({
        ok: true,
        action: 'transfer_owner',
        ownerEmail: cleanEmail,
      });
    }

    if (body.action === 'update_pricing') {
      const feeRateBps = Math.max(0, Math.min(5000, Number(body.feeRateBps ?? 250)));
      const setupFeePhp = Math.max(0, Number(body.setupFeePhp ?? 0));
      await supabase
        .from('venues')
        .update({ fee_rate_bps: feeRateBps, setup_fee_php: setupFeePhp, updated_at: nowIso })
        .eq('id', body.venueId);
      return NextResponse.json({
        ok: true,
        action: 'update_pricing',
        feeRateBps,
        setupFeePhp,
      });
    }

    if (body.action === 'delete_tenant') {
      await supabase
        .from('venues')
        .delete()
        .eq('id', body.venueId)
        .eq('is_demo', false);
      return NextResponse.json({ ok: true, action: 'delete_tenant', venueId: body.venueId });
    }

    if (body.action === 'force_reauth') {
      const adminClient = createNixSupabaseAdminClient();
      let invalidatedSessions = 0;

      if (adminClient) {
        const { data: members } = await adminClient
          .from('venue_members')
          .select('user_id')
          .eq('venue_id', body.venueId)
          .not('user_id', 'is', null);

        for (const m of members || []) {
          if (m.user_id) {
            try {
              await adminClient.auth.admin.signOut(String(m.user_id));
              invalidatedSessions += 1;
            } catch {
              // Ignore individual signOut failure
            }
          }
        }
      }

      return NextResponse.json({
        ok: true,
        action: 'force_reauth',
        invalidatedSessions,
      });
    }

    return NextResponse.json({ ok: false, error: 'Unsupported admin action.' }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Tenant admin request failed';
    console.error('[staff-pos/api/admin/tenants] error:', message);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
