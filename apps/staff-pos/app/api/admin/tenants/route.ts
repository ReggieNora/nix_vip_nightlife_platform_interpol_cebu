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
        | 'set_status'
        | 'toggle_flag'
        | 'transfer_owner'
        | 'force_reauth'
        | 'update_pricing'
        | 'delete_tenant'
        | 'create_venue'
        | 'reset_live_venue';
      venueId: string;
      status?: VenueStatus;
      featureFlags?: VenueFeatureFlags;
      newOwnerEmail?: string;
      feeRateBps?: number;
      setupFeePhp?: number;
      name?: string;
      city?: string;
      cloneFromDemo?: boolean;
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
      const { data: updatedVenue } = await supabase
        .from('venues')
        .update({
          owner_email: cleanEmail,
          onboarding_completed: true,
          updated_at: nowIso,
        })
        .eq('id', body.venueId)
        .select('id, name')
        .maybeSingle();

      // Update venue_members owner record if present, clearing stale user_id so new owner links on next OAuth
      const { data: updatedMembers } = await supabase
        .from('venue_members')
        .update({ email: cleanEmail, user_id: null, active: true, updated_at: nowIso })
        .eq('venue_id', body.venueId)
        .eq('role', 'owner')
        .select('id');

      if (!Array.isArray(updatedMembers) || updatedMembers.length === 0) {
        await supabase.from('venue_members').insert({
          venue_id: body.venueId,
          email: cleanEmail,
          full_name: `${updatedVenue?.name || 'Venue'} Owner`,
          role: 'owner',
          pin_code: '8888',
          active: true,
        });
      }

      // Clear any stale session memory (e.g. TinyClub) for this email so next login lands directly on this venue
      try {
        await supabase.from('user_session_memory').upsert(
          {
            user_email: cleanEmail,
            active_venue_id: body.venueId,
            active_tab: 'owner',
            updated_at: nowIso,
          },
          { onConflict: 'user_email' }
        );
      } catch {
        // Ignore if user_session_memory table is not provisioned
      }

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

    if (body.action === 'create_venue') {
      const cleanName = String(body.name || '').trim();
      if (!cleanName) {
        return NextResponse.json({ ok: false, error: 'Venue name is required.' }, { status: 400 });
      }
      let cleanSlug =
        cleanName
          .toLowerCase()
          .replace(/[^a-z0-9-]+/g, '-')
          .replace(/(^-|-$)/g, '') || `venue-${Date.now().toString(36)}`;

      const { data: existingWithSlug } = await supabase
        .from('venues')
        .select('id')
        .eq('slug', cleanSlug)
        .maybeSingle();
      if (existingWithSlug?.id) {
        cleanSlug = `${cleanSlug}-${Math.random().toString(36).slice(2, 6)}`;
      }

      const feeRateBps = Math.max(0, Math.min(5000, Number(body.feeRateBps ?? 250)));
      const setupFeePhp = Math.max(0, Number(body.setupFeePhp ?? 0));
      const cleanOwnerEmail = body.newOwnerEmail ? body.newOwnerEmail.trim().toLowerCase() : null;

      const venuePayload = {
        name: cleanName,
        slug: cleanSlug,
        city: String(body.city || 'Cebu City').trim() || 'Cebu City',
        timezone: 'Asia/Manila',
        is_demo: false,
        onboarding_completed: true,
        status: 'active',
        fee_rate_bps: feeRateBps,
        setup_fee_php: setupFeePhp,
        feature_flags: {
          wallet_passes: true,
          live_payments: true,
          bar_kds: true,
          staff_push: true,
        },
        owner_email: cleanOwnerEmail,
        logo_url: null,
        created_at: nowIso,
        updated_at: nowIso,
      };

      const { data: upsertedVenue, error: upsertErr } = await supabase
        .from('venues')
        .upsert(venuePayload, { onConflict: 'slug' })
        .select('id, slug')
        .single();
      if (upsertErr || !upsertedVenue) {
        return NextResponse.json(
          { ok: false, error: upsertErr?.message || 'Failed to provision venue.' },
          { status: 500 }
        );
      }

      const targetVenueId = String(upsertedVenue.id);

      if (cleanOwnerEmail) {
        await supabase.from('venue_members').insert({
          venue_id: targetVenueId,
          email: cleanOwnerEmail,
          full_name: `${cleanName} Owner`,
          role: 'owner',
          pin_code: '8888',
          active: true,
        });
      }

      await supabase.from('venue_shifts').upsert(
        { venue_id: targetVenueId, shift_status: 'OPEN', nightly_phase: 'pre_open' },
        { onConflict: 'venue_id' }
      );

      let seededTablesCount = 0;
      if (body.cloneFromDemo) {
        const { data: demoVenue } = await supabase
          .from('venues')
          .select('id')
          .eq('slug', 'interpol-cebu')
          .maybeSingle();
        const demoVenueId = demoVenue?.id ? String(demoVenue.id) : null;
        const { data: demoTables } = demoVenueId
          ? await supabase.from('floorplan_tables').select('*').eq('venue_id', demoVenueId)
          : { data: null };
        if (Array.isArray(demoTables) && demoTables.length > 0) {
          await supabase.from('floorplan_tables').upsert(
            demoTables.map((t) => ({
              venue_id: targetVenueId,
              event_night_slug: t.event_night_slug,
              code: t.code,
              name: t.name,
              zone: t.zone,
              capacity: t.capacity,
              min_spend_php: t.min_spend_php,
              deposit_php: t.deposit_php,
              vibe: t.vibe,
              status: 'available',
              svg_x: t.svg_x,
              svg_y: t.svg_y,
              svg_w: t.svg_w,
              svg_h: t.svg_h,
            })),
            { onConflict: 'venue_id,event_night_slug,code' }
          );
          seededTablesCount = demoTables.length;
        }
      }

      if (seededTablesCount === 0) {
        const defaultTables = [
          {
            venue_id: targetVenueId,
            event_night_slug: 'default',
            code: "OWNER'S TABLE",
            name: "Owner's Table",
            zone: 'DJ',
            capacity: 10,
            min_spend_php: 25000,
            deposit_php: 5000,
            vibe: 'Stagefront Flagship',
            status: 'available',
            svg_x: 4,
            svg_y: 5,
            svg_w: 27,
            svg_h: 18,
          },
          {
            venue_id: targetVenueId,
            event_night_slug: 'default',
            code: 'VIP 1',
            name: 'VIP 1',
            zone: 'VIP',
            capacity: 8,
            min_spend_php: 15000,
            deposit_php: 3000,
            vibe: 'Main Floor VIP',
            status: 'available',
            svg_x: 68,
            svg_y: 12,
            svg_w: 24,
            svg_h: 16,
          },
          {
            venue_id: targetVenueId,
            event_night_slug: 'default',
            code: 'VIP 2',
            name: 'VIP 2',
            zone: 'VIP',
            capacity: 8,
            min_spend_php: 15000,
            deposit_php: 3000,
            vibe: 'Main Floor VIP',
            status: 'available',
            svg_x: 68,
            svg_y: 34,
            svg_w: 24,
            svg_h: 16,
          },
          {
            venue_id: targetVenueId,
            event_night_slug: 'default',
            code: 'VIP 3',
            name: 'VIP 3',
            zone: 'Couch',
            capacity: 6,
            min_spend_php: 10000,
            deposit_php: 2000,
            vibe: 'Lounge Booth',
            status: 'available',
            svg_x: 68,
            svg_y: 56,
            svg_w: 24,
            svg_h: 16,
          },
        ];
        await supabase
          .from('floorplan_tables')
          .upsert(defaultTables, { onConflict: 'venue_id,event_night_slug,code' });
      }

      return NextResponse.json({
        ok: true,
        action: 'create_venue',
        venue: { ...venuePayload, id: targetVenueId },
      });
    }

    if (body.action === 'reset_live_venue') {
      const targetId = body.venueId;
      // Wipe operational test data scoped strictly to targetId while preserving venue, members, logo, and floorplan
      const wipeOps = [
        supabase.from('drink_tickets').delete().eq('venue_id', targetId),
        supabase.from('table_pages').delete().eq('venue_id', targetId),
        supabase.from('bookings').delete().eq('venue_id', targetId),
        supabase.from('platform_ledger').delete().eq('venue_id', targetId),
        supabase
          .from('floorplan_tables')
          .update({ status: 'available', held_until: null, hold_token: null })
          .eq('venue_id', targetId),
        supabase.from('venue_shifts').upsert(
          {
            venue_id: targetId,
            shift_status: 'OPEN',
            nightly_phase: 'pre_open',
            last_call_started_at: null,
            last_call_ends_at: null,
            reconciled_at: null,
            reconciled_by: null,
            updated_at: nowIso,
          },
          { onConflict: 'venue_id' }
        ),
      ];
      await Promise.allSettled(wipeOps);
      return NextResponse.json({ ok: true, action: 'reset_live_venue', venueId: targetId });
    }

    return NextResponse.json({ ok: false, error: 'Unsupported admin action.' }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Tenant admin request failed';
    console.error('[staff-pos/api/admin/tenants] error:', message);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
