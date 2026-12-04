-- =============================================================================
-- Nix VIP Nightlife Platform — Multi-Tenant Postgres Schema & Seed Data
-- Venue: Interpol Cebu (interpol-cebu) + future Cebu venues
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. VENUES (Multi-tenant root)
-- -----------------------------------------------------------------------------
create table if not exists public.venues (
  id text primary key, -- e.g. 'interpol-cebu'
  name text not null,
  subtitle text not null default 'VIP',
  city text not null default 'Cebu City',
  legal_entity text not null,
  address text not null,
  support_email text not null,
  support_phone text not null,
  staff_pin text not null default '1234',
  currency text not null default 'PHP',
  created_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 2. EVENT NIGHTS
-- -----------------------------------------------------------------------------
create table if not exists public.event_nights (
  id uuid primary key default gen_random_uuid(),
  venue_id text not null references public.venues(id) on delete cascade,
  slug text not null, -- e.g. 'fri-4', 'sat-5', 'fri-11'
  label text not null, -- e.g. 'Sat, Dec 5'
  tag text not null,   -- e.g. 'DJ Kiko Live'
  event_date date not null,
  doors_open text not null default '10:30 PM',
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (venue_id, slug)
);

-- -----------------------------------------------------------------------------
-- 3. PROMOTERS
-- -----------------------------------------------------------------------------
create table if not exists public.promoters (
  id uuid primary key default gen_random_uuid(),
  venue_id text not null references public.venues(id) on delete cascade,
  ref_code text not null, -- matches ?ref=marco
  full_name text not null,
  handle text not null,
  commission_rate numeric(5, 4) not null default 0.1000,
  tables_booked int not null default 0,
  total_volume_php numeric(12, 2) not null default 0,
  created_at timestamptz not null default now(),
  unique (venue_id, ref_code)
);

-- -----------------------------------------------------------------------------
-- 4. FLOORPLAN TABLES (Real-time VIP inventory per venue + night)
-- -----------------------------------------------------------------------------
create table if not exists public.floorplan_tables (
  id uuid primary key default gen_random_uuid(),
  venue_id text not null references public.venues(id) on delete cascade,
  event_night_id uuid not null references public.event_nights(id) on delete cascade,
  event_night_slug text not null,
  code text not null, -- DJ1, DJ2, V1..V6, H1..H4
  name text not null,
  zone text not null check (zone in ('dj', 'vip', 'hightop')),
  capacity int not null,
  min_spend_php int not null,
  deposit_php int not null,
  vibe text not null,
  status text not null default 'available'
    check (status in ('available', 'held', 'booked', 'seated')),
  held_until timestamptz,
  hold_token text,
  guest_name text,
  promoter_ref text,
  svg_x int not null,
  svg_y int not null,
  svg_w int not null,
  svg_h int not null,
  updated_at timestamptz not null default now(),
  unique (venue_id, event_night_slug, code)
);

create index if not exists idx_floorplan_tables_venue_night
  on public.floorplan_tables (venue_id, event_night_slug);

create index if not exists idx_floorplan_tables_held_until
  on public.floorplan_tables (held_until)
  where status = 'held';

-- -----------------------------------------------------------------------------
-- 5. BOOKINGS (Confirmed escrow reservations & door QR passes)
-- -----------------------------------------------------------------------------
create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  venue_id text not null references public.venues(id) on delete cascade,
  event_night_id uuid references public.event_nights(id) on delete set null,
  event_night_slug text not null,
  table_id uuid references public.floorplan_tables(id) on delete set null,
  table_code text not null,
  table_name text not null,
  pass_code text not null unique, -- INT-CEB-XXXX
  guest_name text not null,
  guest_phone text not null,
  guest_count int not null default 6,
  promoter_ref text,
  min_spend_php int not null,
  deposit_php int not null,
  convenience_fee_php numeric(10, 2) not null default 0,
  total_paid_php numeric(10, 2) not null,
  preordered_bottles jsonb not null default '[]'::jsonb,
  paymongo_checkout_id text,
  paymongo_payment_intent_id text,
  payment_status text not null default 'paid'
    check (payment_status in ('pending', 'paid', 'failed', 'refunded')),
  checked_in_at timestamptz,
  scan_count int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_bookings_venue_night
  on public.bookings (venue_id, event_night_slug);

create index if not exists idx_bookings_pass_code
  on public.bookings (pass_code);

create index if not exists idx_bookings_promoter_ref
  on public.bookings (venue_id, promoter_ref);

-- -----------------------------------------------------------------------------
-- 6. SPLIT SHARES (GCash social tab-splitting per booking)
-- -----------------------------------------------------------------------------
create table if not exists public.split_shares (
  id uuid primary key default gen_random_uuid(),
  venue_id text not null references public.venues(id) on delete cascade,
  booking_id uuid not null references public.bookings(id) on delete cascade,
  pass_code text not null,
  friend_name text not null,
  share_php int not null,
  is_host boolean not null default false,
  paid boolean not null default false,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_split_shares_booking
  on public.split_shares (booking_id);

create index if not exists idx_split_shares_pass_code
  on public.split_shares (pass_code);

-- -----------------------------------------------------------------------------
-- 6B. DRINK TICKETS (VIP Bottle & Drink Dispatch with Idempotency Deduplication)
-- -----------------------------------------------------------------------------
create table if not exists public.drink_tickets (
  id uuid primary key default gen_random_uuid(),
  venue_id text not null references public.venues(id) on delete cascade default 'interpol-cebu',
  idempotency_key text not null unique,
  table_id text not null,
  staff_name text not null default 'VIP Server',
  items jsonb not null default '[]'::jsonb,
  status text not null default 'pending'
    check (status in ('pending', 'cached', 'sent', 'ready', 'poured', 'completed', 'delivered', 'fulfilled_manual', 'fulfilled_bar', 'manual_override')),
  notes text,
  ready_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_drink_tickets_venue_status
  on public.drink_tickets (venue_id, status, created_at);

create index if not exists idx_drink_tickets_table
  on public.drink_tickets (venue_id, table_id);

-- -----------------------------------------------------------------------------
-- 7. ATOMIC RPC: hold_vip_table (Prevents double-bookings with 10-min row lock)
-- -----------------------------------------------------------------------------
create or replace function public.hold_vip_table(
  p_venue_id text,
  p_event_night_slug text,
  p_table_code text,
  p_hold_token text,
  p_hold_minutes int default 10
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_table public.floorplan_tables%rowtype;
  v_expires_at timestamptz := now() + make_interval(mins => greatest(1, p_hold_minutes));
begin
  -- Row-level pessimistic lock prevents concurrent double-holds
  select *
  into v_table
  from public.floorplan_tables
  where venue_id = p_venue_id
    and event_night_slug = p_event_night_slug
    and code = p_table_code
  for update;

  if not found then
    return jsonb_build_object(
      'success', false,
      'error', 'Booth not found for this event night.'
    );
  end if;

  -- Release expired hold automatically if previous checkout timed out
  if v_table.status = 'held' and v_table.held_until is not null and v_table.held_until <= now() then
    v_table.status := 'available';
    v_table.held_until := null;
    v_table.hold_token := null;
    v_table.guest_name := null;
  end if;

  -- Allow hold if available, or if the same checkout token refreshes its own hold
  if v_table.status = 'available' or (v_table.status = 'held' and v_table.hold_token = p_hold_token) then
    update public.floorplan_tables
    set
      status = 'held',
      held_until = v_expires_at,
      hold_token = p_hold_token,
      guest_name = 'In Checkout',
      updated_at = now()
    where id = v_table.id;

    return jsonb_build_object(
      'success', true,
      'table_id', v_table.id,
      'table_code', v_table.code,
      'table_name', v_table.name,
      'held_until', v_expires_at,
      'hold_token', p_hold_token
    );
  end if;

  return jsonb_build_object(
    'success', false,
    'error', case
      when v_table.status = 'held' then 'Booth is currently held in another guest''s checkout.'
      else 'Booth is already booked tonight.'
    end,
    'status', v_table.status,
    'held_until', v_table.held_until
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- 8. ATOMIC RPC: release_vip_table_hold
-- -----------------------------------------------------------------------------
create or replace function public.release_vip_table_hold(
  p_venue_id text,
  p_event_night_slug text,
  p_table_code text,
  p_hold_token text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated int;
begin
  update public.floorplan_tables
  set
    status = 'available',
    held_until = null,
    hold_token = null,
    guest_name = null,
    updated_at = now()
  where venue_id = p_venue_id
    and event_night_slug = p_event_night_slug
    and code = p_table_code
    and status = 'held'
    and (hold_token = p_hold_token or held_until <= now());

  get diagnostics v_updated = row_count;
  return jsonb_build_object('success', v_updated > 0);
end;
$$;

-- -----------------------------------------------------------------------------
-- 9. ATOMIC RPC: credit_promoter_booking (Webhook promoter attribution)
-- -----------------------------------------------------------------------------
create or replace function public.credit_promoter_booking(
  p_venue_id text,
  p_ref_code text,
  p_volume_php numeric
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_ref_code is null or trim(p_ref_code) = '' then
    return;
  end if;

  update public.promoters
  set
    tables_booked = tables_booked + 1,
    total_volume_php = total_volume_php + coalesce(p_volume_php, 0)
  where venue_id = p_venue_id
    and lower(ref_code) = lower(trim(p_ref_code));
end;
$$;

-- -----------------------------------------------------------------------------
-- 10. ROW LEVEL SECURITY & REALTIME PUBLICATION
-- -----------------------------------------------------------------------------
alter table public.venues enable row level security;
alter table public.event_nights enable row level security;
alter table public.promoters enable row level security;
alter table public.floorplan_tables enable row level security;
alter table public.bookings enable row level security;
alter table public.split_shares enable row level security;
alter table public.drink_tickets enable row level security;

-- Public read policies for guest floorplan & split-tab experience
drop policy if exists "Public read venues" on public.venues;
create policy "Public read venues" on public.venues for select using (true);

drop policy if exists "Public read event_nights" on public.event_nights;
create policy "Public read event_nights" on public.event_nights for select using (true);

drop policy if exists "Public read floorplan_tables" on public.floorplan_tables;
create policy "Public read floorplan_tables" on public.floorplan_tables for select using (true);

drop policy if exists "Staff demo update floorplan_tables" on public.floorplan_tables;
create policy "Staff demo update floorplan_tables" on public.floorplan_tables for update using (true);

drop policy if exists "Public read promoters" on public.promoters;
create policy "Public read promoters" on public.promoters for select using (true);

drop policy if exists "Public read bookings" on public.bookings;
create policy "Public read bookings" on public.bookings for select using (true);

drop policy if exists "Public read split_shares" on public.split_shares;
create policy "Public read split_shares" on public.split_shares for select using (true);

drop policy if exists "Public update split_shares" on public.split_shares;
create policy "Public update split_shares" on public.split_shares for update using (true);

drop policy if exists "Staff read drink_tickets" on public.drink_tickets;
create policy "Staff read drink_tickets" on public.drink_tickets for select using (true);

drop policy if exists "Staff upsert drink_tickets" on public.drink_tickets;
create policy "Staff upsert drink_tickets" on public.drink_tickets for insert with check (true);

drop policy if exists "Staff update drink_tickets" on public.drink_tickets;
create policy "Staff update drink_tickets" on public.drink_tickets for update using (true);

drop policy if exists "Staff delete drink_tickets" on public.drink_tickets;
create policy "Staff delete drink_tickets" on public.drink_tickets for delete using (true);

-- Enable Supabase Realtime on live tables
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'floorplan_tables'
  ) then
    alter publication supabase_realtime add table public.floorplan_tables;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'bookings'
  ) then
    alter publication supabase_realtime add table public.bookings;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'split_shares'
  ) then
    alter publication supabase_realtime add table public.split_shares;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'drink_tickets'
  ) then
    alter publication supabase_realtime add table public.drink_tickets;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 11. SEED DATA: INTERPOL CEBU (interpol-cebu)
-- -----------------------------------------------------------------------------
insert into public.venues (id, name, subtitle, city, legal_entity, address, support_email, support_phone, staff_pin)
values (
  'interpol-cebu',
  'INTERPOL',
  'VIP',
  'Cebu City',
  'Interpol Cebu Hospitality Inc.',
  'Cebu IT Park, Lahug, Cebu City 6000, Philippines',
  'vip@interpolcebu.ph',
  '+63 (32) 412-8890',
  '1234'
)
on conflict (id) do nothing;

-- Seed 3 Event Nights
insert into public.event_nights (venue_id, slug, label, tag, event_date, doors_open, sort_order)
values
  ('interpol-cebu', 'fri-4',  'Fri, Dec 4',  'Ladies Night',  '2026-12-04', '10:30 PM', 1),
  ('interpol-cebu', 'sat-5',  'Sat, Dec 5',  'DJ Kiko Live',  '2026-12-05', '10:30 PM', 2),
  ('interpol-cebu', 'fri-11', 'Fri, Dec 11', 'Midnight Bass', '2026-12-11', '10:30 PM', 3)
on conflict (venue_id, slug) do nothing;

-- Seed Promoters (Marco, Camille, Javi)
insert into public.promoters (venue_id, ref_code, full_name, handle, commission_rate, tables_booked, total_volume_php)
values
  ('interpol-cebu', 'marco',   'Marco Reyes',  '@marco.cebu',   0.1000, 4, 68000),
  ('interpol-cebu', 'camille', 'Camille Uy',   '@camille.cebu', 0.1000, 3, 45000),
  ('interpol-cebu', 'javi',    'Javi Soriano', '@javi.cebu',    0.1000, 2, 20000)
on conflict (venue_id, ref_code) do nothing;

-- Seed 12 Booths (DJ1-DJ2, V1-V6, H1-H4) across all 3 seeded event nights
do $$
declare
  v_night record;
begin
  for v_night in
    select id, slug from public.event_nights where venue_id = 'interpol-cebu'
  loop
    insert into public.floorplan_tables (
      venue_id, event_night_id, event_night_slug,
      code, name, zone, capacity, min_spend_php, deposit_php, vibe,
      status, held_until, guest_name, promoter_ref,
      svg_x, svg_y, svg_w, svg_h
    )
    values
      ('interpol-cebu', v_night.id, v_night.slug, 'DJ1', 'DJ Skybox L1', 'dj', 10, 25000, 8000, 'Behind DJ Decks',
        case when v_night.slug = 'sat-5' then 'booked' else 'available' end, null,
        case when v_night.slug = 'sat-5' then 'Carlo Reyes' else null end,
        case when v_night.slug = 'sat-5' then 'marco' else null end,
        18, 66, 74, 46),

      ('interpol-cebu', v_night.id, v_night.slug, 'DJ2', 'DJ Skybox R1', 'dj', 10, 25000, 8000, 'Front-row DJ view',
        'available', null, null, null,
        268, 66, 74, 46),

      ('interpol-cebu', v_night.id, v_night.slug, 'V1', 'VIP Couch V1', 'vip', 8, 18000, 5000, 'High Visibility',
        case when v_night.slug = 'sat-5' then 'booked' else 'available' end, null,
        case when v_night.slug = 'sat-5' then 'Bianca Lim' else null end,
        case when v_night.slug = 'sat-5' then 'camille' else null end,
        18, 130, 70, 52),

      ('interpol-cebu', v_night.id, v_night.slug, 'V2', 'VIP Couch V2', 'vip', 8, 15000, 5000, 'Center Dancefloor',
        case when v_night.slug = 'sat-5' then 'held' else 'available' end,
        case when v_night.slug = 'sat-5' then now() + interval '10 minutes' else null end,
        case when v_night.slug = 'sat-5' then 'Pending GCash...' else null end,
        case when v_night.slug = 'sat-5' then 'marco' else null end,
        18, 196, 70, 52),

      ('interpol-cebu', v_night.id, v_night.slug, 'V3', 'VIP Couch V3', 'vip', 8, 15000, 5000, 'Velvet Lounge',
        'available', null, null, null,
        18, 262, 70, 52),

      ('interpol-cebu', v_night.id, v_night.slug, 'V4', 'VIP Couch V4', 'vip', 8, 15000, 5000, 'Front-row DJ view',
        'available', null, null, null,
        272, 130, 70, 52),

      ('interpol-cebu', v_night.id, v_night.slug, 'V5', 'VIP Couch V5', 'vip', 8, 15000, 5000, 'Center Dancefloor',
        case when v_night.slug = 'sat-5' then 'booked' else 'available' end, null,
        case when v_night.slug = 'sat-5' then 'Enzo Tan' else null end,
        case when v_night.slug = 'sat-5' then 'javi' else null end,
        272, 196, 70, 52),

      ('interpol-cebu', v_night.id, v_night.slug, 'V6', 'VIP Couch V6', 'vip', 6, 12000, 4000, 'Private Corner',
        case when v_night.slug = 'sat-5' then 'booked' else 'available' end, null,
        case when v_night.slug = 'sat-5' then 'Denise Ong' else null end,
        case when v_night.slug = 'sat-5' then 'camille' else null end,
        272, 262, 70, 52),

      ('interpol-cebu', v_night.id, v_night.slug, 'H1', 'High-Top H1', 'hightop', 4, 5000, 2000, 'Dancefloor Edge',
        case when v_night.slug = 'sat-5' then 'booked' else 'available' end, null,
        case when v_night.slug = 'sat-5' then 'Paolo Go' else null end,
        case when v_night.slug = 'sat-5' then 'javi' else null end,
        110, 286, 42, 40),

      ('interpol-cebu', v_night.id, v_night.slug, 'H2', 'High-Top H2', 'hightop', 4, 5000, 2000, 'Dancefloor Edge',
        'available', null, null, null,
        159, 286, 42, 40),

      ('interpol-cebu', v_night.id, v_night.slug, 'H3', 'High-Top H3', 'hightop', 4, 5000, 2000, 'Near VIP Lane',
        case when v_night.slug = 'sat-5' then 'held' else 'available' end,
        case when v_night.slug = 'sat-5' then now() + interval '10 minutes' else null end,
        case when v_night.slug = 'sat-5' then 'Pending GCash...' else null end,
        case when v_night.slug = 'sat-5' then 'ig-bio' else null end,
        208, 286, 42, 40),

      ('interpol-cebu', v_night.id, v_night.slug, 'H4', 'Bar Table B1', 'hightop', 4, 4000, 1500, 'Quick Bar Access',
        'available', null, null, null,
        154, 372, 52, 40)
    on conflict (venue_id, event_night_slug, code) do nothing;
  end loop;
end $$;
