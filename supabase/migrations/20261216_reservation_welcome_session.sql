-- ============================================================================
-- Interpol Cebu • Reservation Session, Server Assignment & Welcome Orb Sync
-- ============================================================================

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  pass_code text unique not null,
  venue_id text not null default 'interpol-cebu',
  event_night_slug text not null default 'sat-5',
  table_code text not null,
  table_name text not null,
  min_spend_php numeric(12, 2) not null default 0,
  deposit_php numeric(12, 2) not null default 0,
  convenience_fee_php numeric(12, 2) not null default 0,
  total_paid_php numeric(12, 2) not null default 0,
  guest_name text not null,
  guest_phone text,
  guest_count integer not null default 4,
  arrival_window text,
  promoter_ref text,
  preordered_bottles jsonb not null default '[]'::jsonb,
  payment_method text,
  payment_reference text,
  checked_in_at timestamptz,
  server_name text,
  server_scanned_at timestamptz,
  first_order_at timestamptz,
  welcome_acknowledged boolean not null default false,
  scan_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.bookings add column if not exists arrival_window text;
alter table public.bookings add column if not exists payment_method text;
alter table public.bookings add column if not exists payment_reference text;
alter table public.bookings add column if not exists server_name text;
alter table public.bookings add column if not exists server_scanned_at timestamptz;
alter table public.bookings add column if not exists first_order_at timestamptz;
alter table public.bookings add column if not exists welcome_acknowledged boolean not null default false;
alter table public.bookings add column if not exists updated_at timestamptz not null default now();

alter table public.bookings enable row level security;

drop policy if exists "Pilot full access bookings" on public.bookings;
create policy "Pilot full access bookings"
  on public.bookings
  for all
  to anon, authenticated
  using (true)
  with check (true);

alter table public.bookings replica identity full;

do $$
begin
  alter publication supabase_realtime add table public.bookings;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;
