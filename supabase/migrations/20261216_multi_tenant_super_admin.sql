-- =============================================================================
-- Nix Multi-Tenant Super-Admin, Platform Ledger & Dynamic QR Lifecycle
-- =============================================================================

create table if not exists public.venues (
  id text primary key,
  name text not null,
  slug text not null unique,
  city text default 'Cebu City',
  timezone text default 'Asia/Manila',
  is_demo boolean not null default false,
  onboarding_completed boolean not null default false,
  status text not null default 'active' check (status in ('active', 'suspended', 'revoked')),
  fee_rate_bps integer not null default 250,
  setup_fee_php numeric(12, 2) not null default 0,
  feature_flags jsonb not null default '{"wallet_passes": true, "live_payments": true, "bar_kds": true, "staff_push": true}'::jsonb,
  owner_email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table if exists public.venues
  add column if not exists city text default 'Cebu City',
  add column if not exists timezone text default 'Asia/Manila',
  add column if not exists is_demo boolean not null default false,
  add column if not exists onboarding_completed boolean not null default false,
  add column if not exists status text not null default 'active',
  add column if not exists fee_rate_bps integer not null default 250,
  add column if not exists setup_fee_php numeric(12, 2) not null default 0,
  add column if not exists feature_flags jsonb not null default '{"wallet_passes": true, "live_payments": true, "bar_kds": true, "staff_push": true}'::jsonb,
  add column if not exists owner_email text,
  add column if not exists updated_at timestamptz not null default now();

insert into public.venues (
  id, name, slug, city, timezone, is_demo, onboarding_completed, status, fee_rate_bps, setup_fee_php, owner_email
)
values (
  'interpol-cebu',
  'Interpol Cebu (Demo Sandbox)',
  'interpol-cebu',
  'Cebu City',
  'Asia/Manila',
  true,
  true,
  'active',
  250,
  0,
  null
)
on conflict (slug) do update set
  is_demo = excluded.is_demo,
  onboarding_completed = true,
  updated_at = now();

create table if not exists public.venue_members (
  id uuid primary key default gen_random_uuid(),
  venue_id text not null references public.venues(id) on delete cascade,
  user_id uuid,
  email text not null,
  full_name text not null,
  role text not null check (role in ('super_admin', 'owner', 'manager', 'server', 'bartender')),
  pin_code text,
  active boolean not null default true,
  is_super_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_venue_members_venue_id on public.venue_members(venue_id);
create index if not exists idx_venue_members_email on public.venue_members(lower(email));

create table if not exists public.platform_ledger (
  id uuid primary key default gen_random_uuid(),
  venue_id text not null references public.venues(id) on delete cascade,
  venue_name text,
  entry_type text not null check (entry_type in ('reservation_fee', 'order_fee', 'setup_fee')),
  gross_amount_php numeric(12, 2) not null default 0,
  nix_fee_php numeric(12, 2) not null default 0,
  fee_rate_bps integer not null default 250,
  reference_id text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_platform_ledger_venue_id on public.platform_ledger(venue_id);

-- Dynamic QR Check-In Lifecycle columns on public.bookings
alter table if exists public.bookings
  add column if not exists qr_token text,
  add column if not exists status text default 'confirmed',
  add column if not exists assigned_server_id text,
  add column if not exists seated_at timestamptz;

create unique index if not exists idx_bookings_qr_token on public.bookings(qr_token) where qr_token is not null;

-- RLS & Realtime
alter table public.venues enable row level security;
alter table public.venue_members enable row level security;
alter table public.platform_ledger enable row level security;

drop policy if exists "nix_venues_rw" on public.venues;
create policy "nix_venues_rw" on public.venues for all to anon, authenticated using (true) with check (true);

drop policy if exists "nix_venue_members_rw" on public.venue_members;
create policy "nix_venue_members_rw" on public.venue_members for all to anon, authenticated using (true) with check (true);

drop policy if exists "nix_platform_ledger_rw" on public.platform_ledger;
create policy "nix_platform_ledger_rw" on public.platform_ledger for all to anon, authenticated using (true) with check (true);

alter table public.venues replica identity full;
alter table public.venue_members replica identity full;
alter table public.platform_ledger replica identity full;
alter table public.bookings replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'venues'
  ) then
    alter publication supabase_realtime add table public.venues;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'venue_members'
  ) then
    alter publication supabase_realtime add table public.venue_members;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'platform_ledger'
  ) then
    alter publication supabase_realtime add table public.platform_ledger;
  end if;
end $$;
