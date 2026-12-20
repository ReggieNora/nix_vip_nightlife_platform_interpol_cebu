-- Security alerts table for discreet server silent trigger & Security single-orb console
create table if not exists public.security_alerts (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null,
  booking_id uuid null references public.bookings(id) on delete set null,
  event_night_slug text not null,
  table_code text not null,
  server_name text not null,
  status text not null default 'active' check (status in ('active', 'resolved')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz null
);

create index if not exists idx_security_alerts_venue_status_created
  on public.security_alerts (venue_id, status, created_at desc);

alter table public.security_alerts enable row level security;

drop policy if exists "Pilot full access security_alerts" on public.security_alerts;
create policy "Pilot full access security_alerts"
  on public.security_alerts
  for all
  to anon, authenticated
  using (true)
  with check (true);

alter table public.security_alerts replica identity full;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'security_alerts'
  ) then
    alter publication supabase_realtime add table public.security_alerts;
  end if;
end $$;
