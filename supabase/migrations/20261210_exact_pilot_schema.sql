-- =============================================================================
-- Nix VIP Nightlife Platform — Exact Pilot Schema & Realtime Migration (2026-12-10)
-- Target Supabase Project: gmqahqfxlvgzapdsjedv
-- Tables: public.table_pages, public.drink_tickets, public.table_comps
-- Fully idempotent (safe to re-run in Supabase SQL Editor)
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. PUBLIC.TABLE_PAGES (Guest Silent Table Pager <-> Staff POS)
-- Exact columns queried by guest-web & staff-pos:
-- (id, booth_id, booth_label, staff_name, request_type, status, created_at, acknowledged_at)
-- -----------------------------------------------------------------------------
create table if not exists public.table_pages (
  id uuid primary key default gen_random_uuid(),
  booth_id text not null,
  booth_label text not null,
  staff_name text not null default 'Marco',
  request_type text not null default 'need_server',
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  acknowledged_at timestamptz
);

alter table public.table_pages add column if not exists booth_id text not null default 'V4';
alter table public.table_pages add column if not exists booth_label text not null default 'Booth V4 • VIP Couch';
alter table public.table_pages add column if not exists staff_name text not null default 'Marco';
alter table public.table_pages add column if not exists request_type text not null default 'need_server';
alter table public.table_pages add column if not exists status text not null default 'pending';
alter table public.table_pages add column if not exists created_at timestamptz not null default now();
alter table public.table_pages add column if not exists acknowledged_at timestamptz;

create index if not exists idx_table_pages_status_created
  on public.table_pages (status, created_at desc);

create index if not exists idx_table_pages_booth_id
  on public.table_pages (booth_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 2. PUBLIC.DRINK_TICKETS (Staff POS -> Bar Display -> Guest Live Tab)
-- Supports both live columns (venue_id, idempotency_key, table_id, table_name,
-- staff_name, server_name, items, total_amount, notes, status, created_at, updated_at)
-- and optional extended columns (booth_id, booth_label, guest_name, comp_amount,
-- ready_at, delivered_at).
-- -----------------------------------------------------------------------------
create table if not exists public.drink_tickets (
  id uuid primary key default gen_random_uuid(),
  venue_id text not null default 'interpol-cebu',
  idempotency_key text unique,
  table_id text not null default 'V4',
  table_name text,
  booth_id text,
  booth_label text,
  guest_name text,
  staff_name text not null default 'VIP Server',
  server_name text not null default 'VIP Server',
  items jsonb not null default '[]'::jsonb,
  total_amount numeric(12, 2) not null default 0,
  comp_amount numeric(12, 2) not null default 0,
  notes text,
  status text not null default 'sent',
  ready_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.drink_tickets add column if not exists venue_id text not null default 'interpol-cebu';
alter table public.drink_tickets add column if not exists idempotency_key text;
alter table public.drink_tickets add column if not exists table_id text not null default 'V4';
alter table public.drink_tickets add column if not exists table_name text;
alter table public.drink_tickets add column if not exists booth_id text;
alter table public.drink_tickets add column if not exists booth_label text;
alter table public.drink_tickets add column if not exists guest_name text;
alter table public.drink_tickets add column if not exists staff_name text not null default 'VIP Server';
alter table public.drink_tickets add column if not exists server_name text not null default 'VIP Server';
alter table public.drink_tickets add column if not exists items jsonb not null default '[]'::jsonb;
alter table public.drink_tickets add column if not exists total_amount numeric(12, 2) not null default 0;
alter table public.drink_tickets add column if not exists comp_amount numeric(12, 2) not null default 0;
alter table public.drink_tickets add column if not exists notes text;
alter table public.drink_tickets add column if not exists status text not null default 'sent';
alter table public.drink_tickets add column if not exists ready_at timestamptz;
alter table public.drink_tickets add column if not exists delivered_at timestamptz;
alter table public.drink_tickets add column if not exists created_at timestamptz not null default now();
alter table public.drink_tickets add column if not exists updated_at timestamptz not null default now();

create unique index if not exists idx_drink_tickets_idempotency_key
  on public.drink_tickets (idempotency_key)
  where idempotency_key is not null;

create index if not exists idx_drink_tickets_venue_status
  on public.drink_tickets (venue_id, status, created_at);

create index if not exists idx_drink_tickets_table_id
  on public.drink_tickets (table_id, created_at);

-- -----------------------------------------------------------------------------
-- 3. PUBLIC.TABLE_COMPS (Optional — Approved Owner/GM Comps & Discounts)
-- -----------------------------------------------------------------------------
create table if not exists public.table_comps (
  id text primary key,
  venue_id text not null default 'interpol-cebu',
  table_code text not null,
  offer_summary text not null,
  reason text not null default 'VIP Comp',
  discount_amount_php numeric(12, 2) not null default 0,
  resolved_at timestamptz default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_table_comps_venue_table
  on public.table_comps (venue_id, table_code, created_at desc);

-- -----------------------------------------------------------------------------
-- 4. OPEN PILOT RLS POLICIES (FOR ALL TO anon, authenticated)
-- -----------------------------------------------------------------------------
alter table public.table_pages enable row level security;
alter table public.drink_tickets enable row level security;
alter table public.table_comps enable row level security;

drop policy if exists "Pilot full access table_pages" on public.table_pages;
drop policy if exists "Pilot anon read table_pages" on public.table_pages;
drop policy if exists "Pilot anon insert table_pages" on public.table_pages;
drop policy if exists "Pilot anon update table_pages" on public.table_pages;
drop policy if exists "Pilot anon delete table_pages" on public.table_pages;
create policy "Pilot full access table_pages"
  on public.table_pages
  for all
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "Pilot full access drink_tickets" on public.drink_tickets;
drop policy if exists "Pilot anon read drink_tickets" on public.drink_tickets;
drop policy if exists "Pilot anon insert drink_tickets" on public.drink_tickets;
drop policy if exists "Pilot anon update drink_tickets" on public.drink_tickets;
drop policy if exists "Pilot anon delete drink_tickets" on public.drink_tickets;
create policy "Pilot full access drink_tickets"
  on public.drink_tickets
  for all
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "Pilot full access table_comps" on public.table_comps;
drop policy if exists "Pilot anon read table_comps" on public.table_comps;
drop policy if exists "Pilot anon insert table_comps" on public.table_comps;
drop policy if exists "Pilot anon update table_comps" on public.table_comps;
drop policy if exists "Pilot anon delete table_comps" on public.table_comps;
create policy "Pilot full access table_comps"
  on public.table_comps
  for all
  to anon, authenticated
  using (true)
  with check (true);

-- -----------------------------------------------------------------------------
-- 5. ENABLE SUPABASE REALTIME PUBLICATION (Full row payloads on UPDATE/DELETE)
-- -----------------------------------------------------------------------------
alter table public.table_pages replica identity full;
alter table public.drink_tickets replica identity full;
alter table public.table_comps replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'table_pages'
  ) then
    alter publication supabase_realtime add table public.table_pages;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'drink_tickets'
  ) then
    alter publication supabase_realtime add table public.drink_tickets;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'table_comps'
  ) then
    alter publication supabase_realtime add table public.table_comps;
  end if;
end $$;

-- Reload PostgREST schema cache so new columns are visible immediately
notify pgrst, 'reload schema';
