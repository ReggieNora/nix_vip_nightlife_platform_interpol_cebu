-- Web Push device subscriptions for Interpol Cebu (Guest VIP, Staff POS, Bar Display)
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  app_type text not null check (app_type in ('guest', 'staff', 'bar')),
  staff_id text,
  table_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_push_subscriptions_app_type
  on public.push_subscriptions (app_type);

create index if not exists idx_push_subscriptions_staff_id
  on public.push_subscriptions (staff_id)
  where staff_id is not null;

create index if not exists idx_push_subscriptions_table_id
  on public.push_subscriptions (table_id)
  where table_id is not null;

alter table public.push_subscriptions enable row level security;

drop policy if exists "push_subscriptions_public_select" on public.push_subscriptions;
create policy "push_subscriptions_public_select"
  on public.push_subscriptions
  for select
  to anon, authenticated
  using (true);

drop policy if exists "push_subscriptions_public_insert" on public.push_subscriptions;
create policy "push_subscriptions_public_insert"
  on public.push_subscriptions
  for insert
  to anon, authenticated
  with check (true);

drop policy if exists "push_subscriptions_public_update" on public.push_subscriptions;
create policy "push_subscriptions_public_update"
  on public.push_subscriptions
  for update
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "push_subscriptions_public_delete" on public.push_subscriptions;
create policy "push_subscriptions_public_delete"
  on public.push_subscriptions
  for delete
  to anon, authenticated
  using (true);
