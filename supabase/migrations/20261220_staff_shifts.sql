-- Staff Clock In / Clock Out shifts table with Realtime enabled
create table if not exists public.staff_shifts (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null,
  event_night_slug text not null,
  staff_name text not null,
  role text not null,
  clock_in_at timestamptz not null default now(),
  clock_out_at timestamptz null
);

create index if not exists idx_staff_shifts_venue_night_clockin
  on public.staff_shifts (venue_id, event_night_slug, clock_in_at desc);

create index if not exists idx_staff_shifts_open
  on public.staff_shifts (venue_id, staff_name, clock_out_at);

alter table public.staff_shifts enable row level security;

drop policy if exists "Pilot full access staff_shifts" on public.staff_shifts;
create policy "Pilot full access staff_shifts"
  on public.staff_shifts
  for all
  to anon, authenticated
  using (true)
  with check (true);

alter table public.staff_shifts replica identity full;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'staff_shifts'
  ) then
    alter publication supabase_realtime add table public.staff_shifts;
  end if;
end $$;
