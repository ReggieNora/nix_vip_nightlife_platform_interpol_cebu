-- Ensure public.drink_tickets supports booking_id linking, anon SELECT RLS, and Realtime updates
alter table if exists public.drink_tickets
  add column if not exists booking_id uuid;

create index if not exists idx_drink_tickets_booking_id
  on public.drink_tickets (booking_id);

alter table if exists public.drink_tickets enable row level security;

drop policy if exists "Pilot full access drink_tickets" on public.drink_tickets;
create policy "Pilot full access drink_tickets"
  on public.drink_tickets
  for all
  to anon, authenticated
  using (true)
  with check (true);

alter table if exists public.drink_tickets replica identity full;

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
end $$;
