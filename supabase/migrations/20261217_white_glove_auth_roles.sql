-- =============================================================================
-- White-Glove Tenant Provisioning, GM Role & Hashed Staff PINs
-- =============================================================================

alter table if exists public.venue_members
  add column if not exists pin_hash text;

-- Expand role check constraint to include 'gm'
alter table if exists public.venue_members
  drop constraint if exists venue_members_role_check;

alter table if exists public.venue_members
  add constraint venue_members_role_check
  check (role in ('super_admin', 'owner', 'gm', 'manager', 'server', 'bartender'));
