-- =============================================================================
-- Nix VIP Nightlife Platform — Pilot Realtime Dispatch Migration (2026-12-09)
-- Tables: public.drink_tickets, public.table_pages
-- Safe to run standalone or on top of supabase/schema.sql (fully idempotent)
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. DRINK TICKETS (Staff POS -> Bar Display -> Guest Live Tab)
-- -----------------------------------------------------------------------------
create table if not exists public.drink_tickets (
  id uuid primary key default gen_random_uuid(),
  venue_id text not null default 'interpol-cebu',
  idempotency_key text not null unique,
  table_id text not null,
  staff_name text not null default 'VIP Server',
  items jsonb not null default '[]'::jsonb,
  status text not null default 'sent'
    check (
      status in (
        'pending',
        'cached',
        'sent',
        'ready',
        'poured',
        'completed',
        'delivered',
        'fulfilled_manual',
        'fulfilled_bar',
        'manual_override'
      )
    ),
  notes text,
  ready_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Ensure newer columns exist if drink_tickets was created by an earlier script
alter table public.drink_tickets add column if not exists ready_at timestamptz;
alter table public.drink_tickets add column if not exists delivered_at timestamptz;
alter table public.drink_tickets add column if not exists notes text;
alter table public.drink_tickets add column if not exists staff_name text not null default 'VIP Server';
alter table public.drink_tickets add column if not exists venue_id text not null default 'interpol-cebu';

create index if not exists idx_drink_tickets_venue_status
  on public.drink_tickets (venue_id, status, created_at);

create index if not exists idx_drink_tickets_table
  on public.drink_tickets (venue_id, table_id);

-- -----------------------------------------------------------------------------
-- 2. TABLE PAGES (Guest Silent Table Pager -> Staff POS Floating Alert)
-- -----------------------------------------------------------------------------
create table if not exists public.table_pages (
  id text primary key,
  venue_id text not null default 'interpol-cebu',
  table_code text not null,
  table_label text not null,
  guest_name text not null default 'VIP Guest',
  kind text not null default 'need_server'
    check (kind in ('need_server', 'ice_mixers', 'order_bottle', 'bill_out')),
  label text not null default 'Need Server',
  assigned_host text not null default 'Marco',
  status text not null default 'pending'
    check (status in ('pending', 'acknowledged')),
  created_at timestamptz not null default now(),
  acknowledged_at timestamptz,
  acknowledged_by text
);

create index if not exists idx_table_pages_venue_status
  on public.table_pages (venue_id, status, created_at desc);

create index if not exists idx_table_pages_table_code
  on public.table_pages (venue_id, table_code, created_at desc);

-- -----------------------------------------------------------------------------
-- 2B. TABLE COMPS (Staff/Owner Approved Comps & Discounts -> Guest Live Tab)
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
-- 3. OPEN PILOT RLS POLICIES (anon + authenticated read / insert / update / delete)
-- -----------------------------------------------------------------------------
alter table public.drink_tickets enable row level security;
alter table public.table_pages enable row level security;
alter table public.table_comps enable row level security;

drop policy if exists "Pilot anon read drink_tickets" on public.drink_tickets;
create policy "Pilot anon read drink_tickets"
  on public.drink_tickets for select
  to anon, authenticated
  using (true);

drop policy if exists "Pilot anon insert drink_tickets" on public.drink_tickets;
create policy "Pilot anon insert drink_tickets"
  on public.drink_tickets for insert
  to anon, authenticated
  with check (true);

drop policy if exists "Pilot anon update drink_tickets" on public.drink_tickets;
create policy "Pilot anon update drink_tickets"
  on public.drink_tickets for update
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "Pilot anon delete drink_tickets" on public.drink_tickets;
create policy "Pilot anon delete drink_tickets"
  on public.drink_tickets for delete
  to anon, authenticated
  using (true);

drop policy if exists "Pilot anon read table_pages" on public.table_pages;
create policy "Pilot anon read table_pages"
  on public.table_pages for select
  to anon, authenticated
  using (true);

drop policy if exists "Pilot anon insert table_pages" on public.table_pages;
create policy "Pilot anon insert table_pages"
  on public.table_pages for insert
  to anon, authenticated
  with check (true);

drop policy if exists "Pilot anon update table_pages" on public.table_pages;
create policy "Pilot anon update table_pages"
  on public.table_pages for update
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "Pilot anon delete table_pages" on public.table_pages;
create policy "Pilot anon delete table_pages"
  on public.table_pages for delete
  to anon, authenticated
  using (true);

drop policy if exists "Pilot anon read table_comps" on public.table_comps;
create policy "Pilot anon read table_comps"
  on public.table_comps for select
  to anon, authenticated
  using (true);

drop policy if exists "Pilot anon insert table_comps" on public.table_comps;
create policy "Pilot anon insert table_comps"
  on public.table_comps for insert
  to anon, authenticated
  with check (true);

drop policy if exists "Pilot anon update table_comps" on public.table_comps;
create policy "Pilot anon update table_comps"
  on public.table_comps for update
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "Pilot anon delete table_comps" on public.table_comps;
create policy "Pilot anon delete table_comps"
  on public.table_comps for delete
  to anon, authenticated
  using (true);

-- -----------------------------------------------------------------------------
-- 4. ENABLE SUPABASE REALTIME PUBLICATION (Full row payloads on UPDATE/DELETE)
-- -----------------------------------------------------------------------------
alter table public.drink_tickets replica identity full;
alter table public.table_pages replica identity full;
alter table public.table_comps replica identity full;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'drink_tickets'
  ) then
    alter publication supabase_realtime add table public.drink_tickets;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'table_pages'
  ) then
    alter publication supabase_realtime add table public.table_pages;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'table_comps'
  ) then
    alter publication supabase_realtime add table public.table_comps;
  end if;
end $$;
