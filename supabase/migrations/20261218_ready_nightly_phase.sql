-- =============================================================================
-- Add 'ready' to venue_shifts.nightly_phase check constraint
-- =============================================================================

alter table if exists public.venue_shifts
  drop constraint if exists venue_shifts_nightly_phase_check;

alter table if exists public.venue_shifts
  add constraint venue_shifts_nightly_phase_check
  check (nightly_phase in ('pre_open', 'staff_assignments', 'ready', 'open', 'reconciliation'));
