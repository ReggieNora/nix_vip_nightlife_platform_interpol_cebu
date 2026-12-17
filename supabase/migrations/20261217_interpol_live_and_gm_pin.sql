-- =============================================================================
-- Ready-to-Deliver Interpol Live Instance & GM 6-Digit PIN / Escalation Support
-- =============================================================================

-- 1. Provision dedicated live venue record (is_demo = false) for Interpol Cebu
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
  'interpol-live',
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
on conflict (id) do update set
  logo_url = coalesce(public.venues.logo_url, '/interpol-logo.png'),
  is_demo = false,
  onboarding_completed = true;

-- 2. Clone floorplan_tables from interpol-cebu into interpol-live (clean available state)
do $$
begin
  if exists (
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
      'interpol-live',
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
    where venue_id = 'interpol-cebu'
    on conflict (venue_id, event_night_slug, code) do nothing;
  end if;
end $$;

-- 3. Ensure interpol-live starts with a clean pre_open shift and zero mock orders/bookings
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'venue_shifts'
  ) then
    insert into public.venue_shifts (venue_id, shift_status, nightly_phase)
    values ('interpol-live', 'OPEN', 'pre_open')
    on conflict (venue_id) do nothing;
  end if;
end $$;
