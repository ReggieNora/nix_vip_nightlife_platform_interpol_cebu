-- Ensure public.bookings allows anon/authenticated inserts, selects, and door check-in updates
alter table if exists public.bookings
  add column if not exists event_id text,
  add column if not exists event_title text,
  add column if not exists qr_token text,
  add column if not exists scan_count integer not null default 0;

alter table if exists public.bookings enable row level security;

drop policy if exists "Allow anon & authenticated select bookings" on public.bookings;
create policy "Allow anon & authenticated select bookings"
  on public.bookings for select
  to anon, authenticated
  using (true);

drop policy if exists "Allow anon & authenticated insert bookings" on public.bookings;
create policy "Allow anon & authenticated insert bookings"
  on public.bookings for insert
  to anon, authenticated
  with check (true);

drop policy if exists "Allow anon & authenticated update bookings" on public.bookings;
create policy "Allow anon & authenticated update bookings"
  on public.bookings for update
  to anon, authenticated
  using (true)
  with check (true);
