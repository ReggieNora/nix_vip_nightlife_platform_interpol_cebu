-- Extend staff_shifts for scheduled shifts + pre-shift attendance status,
-- and add staff_attendance_balances with Realtime enabled.

alter table public.staff_shifts
  alter column clock_in_at drop not null;

alter table public.staff_shifts
  add column if not exists staff_id text,
  add column if not exists shift_date date,
  add column if not exists call_time text,
  add column if not exists end_time text,
  add column if not exists assigned_zone text,
  add column if not exists status text not null default 'scheduled',
  add column if not exists eta_minutes integer,
  add column if not exists reason text,
  add column if not exists excused boolean not null default false,
  add column if not exists updated_by text;

create index if not exists idx_staff_shifts_venue_date_staff
  on public.staff_shifts (venue_id, shift_date, staff_id);

create table if not exists public.staff_attendance_balances (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null,
  staff_id text not null,
  staff_name text not null,
  sick_days_used integer not null default 0,
  sick_days_limit integer not null default 5,
  absences_count integer not null default 0,
  late_count integer not null default 0,
  updated_at timestamptz not null default now(),
  unique (venue_id, staff_id)
);

alter table public.staff_attendance_balances enable row level security;

drop policy if exists "Pilot full access staff_attendance_balances" on public.staff_attendance_balances;
create policy "Pilot full access staff_attendance_balances"
  on public.staff_attendance_balances
  for all
  to anon, authenticated
  using (true)
  with check (true);

alter table public.staff_attendance_balances replica identity full;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'staff_attendance_balances'
  ) then
    alter publication supabase_realtime add table public.staff_attendance_balances;
  end if;
end $$;
