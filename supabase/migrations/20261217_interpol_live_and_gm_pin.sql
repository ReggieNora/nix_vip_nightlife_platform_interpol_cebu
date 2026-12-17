-- =============================================================================
-- Ready-to-Deliver Interpol Live Instance & GM 6-Digit PIN / Escalation Support
-- =============================================================================

-- 1. Ensure logo_url column exists on public.venues
alter table if exists public.venues
  add column if not exists logo_url text;

-- 2. Provision dedicated live venue record (is_demo = false) for Interpol Cebu
--    using a valid UUID for id and keeping 'interpol-live' strictly in slug.
insert into public.venues (
  id,
  name,
  slug,
  city,
  timezone,
  is_demo,
  onboarding_completed,
  status,
  fee_rate_bps,
  setup_fee_php,
  feature_flags,
  owner_email,
  logo_url
)
values (
  gen_random_uuid(),
  'Interpol Cebu',
  'interpol-live',
  'Cebu City',
  'Asia/Manila',
  false,
  true,
  'active',
  250,
  0,
  '{"wallet_passes":true,"live_payments":true,"bar_kds":true,"staff_push":true}'::jsonb,
  null,
  '/interpol-logo.png'
)
on conflict (slug) do update set
  logo_url = coalesce(public.venues.logo_url, '/interpol-logo.png'),
  is_demo = false,
  onboarding_completed = true;

-- 3. Clone floorplan_tables from demo ('interpol-cebu') into live ('interpol-live')
--    and initialize a clean pre_open shift using the resolved UUIDs.
do $$
declare
  v_live_id uuid;
  v_demo_id uuid;
begin
  select id into v_live_id from public.venues where slug = 'interpol-live' limit 1;
  select id into v_demo_id from public.venues where slug = 'interpol-cebu' limit 1;

  if v_live_id is not null and v_demo_id is not null and exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'floorplan_tables'
  ) then
    insert into public.floorplan_tables (
      venue_id,
      event_night_slug,
      code,
      name,
      zone,
      capacity,
      min_spend_php,
      deposit_php,
      vibe,
      status,
      svg_x,
      svg_y,
      svg_w,
      svg_h
    )
    select
      v_live_id,
      event_night_slug,
      code,
      name,
      zone,
      capacity,
      min_spend_php,
      deposit_php,
      vibe,
      'available',
      svg_x,
      svg_y,
      svg_w,
      svg_h
    from public.floorplan_tables
    where venue_id::text = v_demo_id::text
    on conflict (venue_id, event_night_slug, code) do nothing;
  end if;

  if v_live_id is not null and exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'venue_shifts'
  ) then
    insert into public.venue_shifts (venue_id, shift_status, nightly_phase)
    values (v_live_id::text, 'OPEN', 'pre_open')
    on conflict (venue_id) do nothing;
  end if;
end $$;
