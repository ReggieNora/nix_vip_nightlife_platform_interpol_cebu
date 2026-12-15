-- ============================================================================
-- Interpol Cebu • Menu Items 86 / Out-of-Stock Enforcement & Realtime Sync
-- ============================================================================

-- 1. Keep `eighty_sixed` and `is_available` columns in sync
alter table public.menu_items
  add column if not exists eighty_sixed boolean not null default false;

update public.menu_items
set eighty_sixed = not is_available
where eighty_sixed is distinct from (not is_available);

-- 2. RLS Policies: allow SELECT and UPDATE for anon and authenticated clients
alter table public.menu_items enable row level security;

drop policy if exists "Public read menu_items" on public.menu_items;
create policy "Public read menu_items"
  on public.menu_items
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Staff and bar insert menu_items 86" on public.menu_items;
create policy "Staff and bar insert menu_items 86"
  on public.menu_items
  for insert
  to anon, authenticated
  with check (true);

drop policy if exists "Staff and bar update menu_items 86" on public.menu_items;
create policy "Staff and bar update menu_items 86"
  on public.menu_items
  for update
  to anon, authenticated
  using (true)
  with check (true);

-- 3. Enable REPLICA IDENTITY FULL + supabase_realtime publication for instant 86 broadcast
alter table public.menu_items replica identity full;

do $$
begin
  alter publication supabase_realtime add table public.menu_items;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;
