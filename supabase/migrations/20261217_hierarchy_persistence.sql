-- =============================================================================
-- Hierarchy (Master -> Owner -> Venue -> Staff/GM) & Persistent Session Memory
-- =============================================================================

-- 1. Expand venue_members.role to support elevated 'gm' staff role
alter table if exists public.venue_members
  drop constraint if exists venue_members_role_check;

alter table if exists public.venue_members
  add constraint venue_members_role_check
  check (role in ('super_admin', 'owner', 'gm', 'manager', 'server', 'bartender'));

-- 2. Add nightly_phase to venue_shifts for persistent nightly lifecycle
alter table if exists public.venue_shifts
  add column if not exists nightly_phase text not null default 'pre_open'
  check (nightly_phase in ('pre_open', 'staff_assignments', 'open', 'reconciliation'));

-- 3. Persistent User Session Memory (Active Venue, Mode, Tab)
create table if not exists public.user_session_memory (
  user_email text primary key,
  active_venue_id text,
  super_admin_mode text default 'master',
  active_tab text default 'owner',
  updated_at timestamptz not null default now()
);

alter table public.user_session_memory enable row level security;

drop policy if exists "nix_user_session_memory_rw" on public.user_session_memory;
create policy "nix_user_session_memory_rw"
  on public.user_session_memory
  for all
  to anon, authenticated
  using (true)
  with check (true);
