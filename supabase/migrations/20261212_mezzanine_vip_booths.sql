-- =============================================================================
-- Nix VIP Nightlife Platform — Interpol Cebu Mezzanine VIP Floorplan Migration
-- Scopes venue inventory exclusively to Interpol's 7 Mezzanine VIP booths for
-- the December 21 live club pilot:
--   OWNER'S TABLE, VVIP 1, VIP 1, VIP 2, VIP 3, VIP 4, VIP 5
-- Safe & idempotent: updates `public.tables` (pilot Mezzanine booth catalog)
-- AND `public.floorplan_tables` (if provisioned from base schema).
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. PUBLIC.TABLES (Canonical 7 Mezzanine VIP Booths with Consumable & Max Pax)
-- -----------------------------------------------------------------------------
create table if not exists public.tables (
  id uuid primary key default gen_random_uuid(),
  venue_id text not null default 'interpol-cebu',
  code text not null unique,
  name text not null,
  zone text not null default 'vip',
  consumable_minimum numeric(12, 2) not null,
  deposit_php numeric(12, 2) not null default 3500,
  max_pax integer not null default 8,
  x_percent numeric(5, 2) not null,
  y_percent numeric(5, 2) not null,
  svg_x integer not null,
  svg_y integer not null,
  svg_w integer not null,
  svg_h integer not null,
  status text not null default 'available',
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.tables add column if not exists venue_id text not null default 'interpol-cebu';
alter table public.tables add column if not exists code text;
alter table public.tables add column if not exists name text;
alter table public.tables add column if not exists zone text not null default 'vip';
alter table public.tables add column if not exists consumable_minimum numeric(12, 2) not null default 8500;
alter table public.tables add column if not exists deposit_php numeric(12, 2) not null default 3500;
alter table public.tables add column if not exists max_pax integer not null default 8;
alter table public.tables add column if not exists x_percent numeric(5, 2) not null default 84;
alter table public.tables add column if not exists y_percent numeric(5, 2) not null default 50;
alter table public.tables add column if not exists svg_x integer not null default 272;
alter table public.tables add column if not exists svg_y integer not null default 199;
alter table public.tables add column if not exists svg_w integer not null default 70;
alter table public.tables add column if not exists svg_h integer not null default 52;
alter table public.tables add column if not exists status text not null default 'available';
alter table public.tables add column if not exists sort_order integer not null default 0;
alter table public.tables add column if not exists updated_at timestamptz not null default now();

create unique index if not exists idx_tables_code on public.tables (code);

-- Remove any legacy non-Mezzanine demo tables (DJ1, DJ2, V1..V7, H1..H4, etc.)
delete from public.tables
where venue_id = 'interpol-cebu'
  and code not in ('OWNER''S TABLE', 'VVIP 1', 'VIP 1', 'VIP 2', 'VIP 3', 'VIP 4', 'VIP 5');

insert into public.tables
  (venue_id, code, name, zone, consumable_minimum, deposit_php, max_pax, x_percent, y_percent, svg_x, svg_y, svg_w, svg_h, status, sort_order)
values
  ('interpol-cebu', 'OWNER''S TABLE', 'Owner''s Table', 'dj', 12000, 5000, 10, 16, 12, 18, 20, 80, 60, 'booked', 1),
  ('interpol-cebu', 'VVIP 1', 'VVIP 1', 'dj', 12000, 5000, 10, 62, 12, 184, 20, 80, 60, 'available', 2),
  ('interpol-cebu', 'VIP 1', 'VIP 1', 'vip', 6500, 3000, 8, 84, 24, 272, 82, 70, 52, 'booked', 3),
  ('interpol-cebu', 'VIP 2', 'VIP 2', 'vip', 8500, 3500, 8, 84, 37, 272, 140, 70, 52, 'held', 4),
  ('interpol-cebu', 'VIP 3', 'VIP 3', 'vip', 8500, 3500, 8, 84, 50, 272, 199, 70, 52, 'available', 5),
  ('interpol-cebu', 'VIP 4', 'VIP 4', 'vip', 8500, 3500, 8, 84, 63, 272, 257, 70, 52, 'available', 6),
  ('interpol-cebu', 'VIP 5', 'VIP 5', 'vip', 8500, 3500, 8, 84, 76, 272, 316, 70, 52, 'booked', 7)
on conflict (code) do update set
  name = excluded.name,
  zone = excluded.zone,
  consumable_minimum = excluded.consumable_minimum,
  deposit_php = excluded.deposit_php,
  max_pax = excluded.max_pax,
  x_percent = excluded.x_percent,
  y_percent = excluded.y_percent,
  svg_x = excluded.svg_x,
  svg_y = excluded.svg_y,
  svg_w = excluded.svg_w,
  svg_h = excluded.svg_h,
  sort_order = excluded.sort_order,
  updated_at = now();

alter table public.tables enable row level security;

drop policy if exists "Public read tables" on public.tables;
create policy "Public read tables"
  on public.tables
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Pilot manage tables" on public.tables;
create policy "Pilot manage tables"
  on public.tables
  for all
  to anon, authenticated
  using (true)
  with check (true);

-- -----------------------------------------------------------------------------
-- 2. SYNC PUBLIC.FLOORPLAN_TABLES (If provisioned from base schema.sql)
-- -----------------------------------------------------------------------------
do $$
declare
  v_night record;
begin
  if to_regclass('public.floorplan_tables') is not null
     and to_regclass('public.event_nights') is not null then

    delete from public.floorplan_tables
    where venue_id = 'interpol-cebu'
      and code not in ('OWNER''S TABLE', 'VVIP 1', 'VIP 1', 'VIP 2', 'VIP 3', 'VIP 4', 'VIP 5');

    for v_night in
      select id, slug from public.event_nights where venue_id = 'interpol-cebu'
    loop
      insert into public.floorplan_tables (
        venue_id, event_night_id, event_night_slug, code, name, zone,
        capacity, min_spend_php, deposit_php, vibe, status,
        held_until, guest_name, promoter_ref, svg_x, svg_y, svg_w, svg_h
      )
      values
        ('interpol-cebu', v_night.id, v_night.slug, 'OWNER''S TABLE', 'Owner''s Table', 'dj', 10, 12000, 5000, 'DJ Left Flagship',
          case when v_night.slug = 'sat-5' then 'booked' else 'available' end,
          null, case when v_night.slug = 'sat-5' then 'Carlo Reyes' else null end,
          case when v_night.slug = 'sat-5' then 'marco' else null end, 18, 20, 80, 60),
        ('interpol-cebu', v_night.id, v_night.slug, 'VVIP 1', 'VVIP 1', 'dj', 10, 12000, 5000, 'DJ Right Flagship',
          'available', null, null, null, 184, 20, 80, 60),
        ('interpol-cebu', v_night.id, v_night.slug, 'VIP 1', 'VIP 1', 'vip', 8, 6500, 3000, 'Upper Mezzanine',
          case when v_night.slug = 'sat-5' then 'booked' else 'available' end,
          null, case when v_night.slug = 'sat-5' then 'Bianca Lim' else null end,
          case when v_night.slug = 'sat-5' then 'camille' else null end, 272, 82, 70, 52),
        ('interpol-cebu', v_night.id, v_night.slug, 'VIP 2', 'VIP 2', 'vip', 8, 8500, 3500, 'Mid-Upper Mezzanine',
          case when v_night.slug = 'sat-5' then 'held' else 'available' end,
          case when v_night.slug = 'sat-5' then now() + interval '10 minutes' else null end,
          case when v_night.slug = 'sat-5' then 'Pending GCash...' else null end,
          case when v_night.slug = 'sat-5' then 'marco' else null end, 272, 140, 70, 52),
        ('interpol-cebu', v_night.id, v_night.slug, 'VIP 3', 'VIP 3', 'vip', 8, 8500, 3500, 'Center Mezzanine',
          'available', null, null, null, 272, 199, 70, 52),
        ('interpol-cebu', v_night.id, v_night.slug, 'VIP 4', 'VIP 4', 'vip', 8, 8500, 3500, 'Mid-Lower Mezzanine',
          'available', null, null, null, 272, 257, 70, 52),
        ('interpol-cebu', v_night.id, v_night.slug, 'VIP 5', 'VIP 5', 'vip', 8, 8500, 3500, 'Mezzanine Above Bar',
          case when v_night.slug = 'sat-5' then 'booked' else 'available' end,
          null, case when v_night.slug = 'sat-5' then 'Enzo Tan' else null end,
          case when v_night.slug = 'sat-5' then 'javi' else null end, 272, 316, 70, 52)
      on conflict (venue_id, event_night_slug, code) do update set
        name = excluded.name,
        zone = excluded.zone,
        capacity = excluded.capacity,
        min_spend_php = excluded.min_spend_php,
        deposit_php = excluded.deposit_php,
        vibe = excluded.vibe,
        svg_x = excluded.svg_x,
        svg_y = excluded.svg_y,
        svg_w = excluded.svg_w,
        svg_h = excluded.svg_h,
        updated_at = now();
    end loop;
  end if;
end $$;

notify pgrst, 'reload schema';
