-- =============================================================================
-- Nix VIP Nightlife Platform — Venue Shift, Closing Schedule & Last Call Schema
-- Table: public.venue_shifts
-- Synchronizes venue closing window, Last Call countdown, Bar Closed cutoff,
-- and Bar Reconciled status across bar-display, staff-pos, and guest-web.
-- Fully idempotent (safe to re-run in Supabase SQL Editor).
-- =============================================================================

create table if not exists public.venue_shifts (
  venue_id text primary key default 'interpol-cebu',
  venue_closing_time text not null default '03:00',
  last_call_window_minutes integer not null default 90,
  shift_status text not null default 'OPEN',
  last_call_started_at timestamptz,
  last_call_ends_at timestamptz,
  reconciled_at timestamptz,
  reconciled_by text,
  updated_at timestamptz not null default now()
);

alter table public.venue_shifts add column if not exists venue_closing_time text not null default '03:00';
alter table public.venue_shifts add column if not exists last_call_window_minutes integer not null default 90;
alter table public.venue_shifts add column if not exists shift_status text not null default 'OPEN';
alter table public.venue_shifts add column if not exists last_call_started_at timestamptz;
alter table public.venue_shifts add column if not exists last_call_ends_at timestamptz;
alter table public.venue_shifts add column if not exists reconciled_at timestamptz;
alter table public.venue_shifts add column if not exists reconciled_by text;
alter table public.venue_shifts add column if not exists updated_at timestamptz not null default now();

alter table public.venue_shifts enable row level security;

drop policy if exists "Pilot full access venue_shifts" on public.venue_shifts;
create policy "Pilot full access venue_shifts"
  on public.venue_shifts
  for all
  to anon, authenticated
  using (true)
  with check (true);

alter table public.venue_shifts replica identity full;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'venue_shifts'
  ) then
    alter publication supabase_realtime add table public.venue_shifts;
  end if;
end $$;

insert into public.venue_shifts (venue_id, venue_closing_time, last_call_window_minutes, shift_status)
values ('interpol-cebu', '03:00', 90, 'OPEN')
on conflict (venue_id) do nothing;
