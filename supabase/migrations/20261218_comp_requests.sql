-- Shared VIP Comp & Discount Requests table (Staff -> Owner real-time sync)
create table if not exists public.comp_requests (
  id text primary key,
  venue_id text not null default 'interpol-cebu',
  table_code text not null,
  table_name text not null,
  guest_name text not null default 'VIP Guest',
  kind text not null default 'item_comp',
  item_sku_id text,
  item_name text,
  item_unit_price_php numeric,
  percent_off numeric,
  discount_amount_php numeric not null default 0,
  offer_summary text not null,
  reason text not null default '',
  note text,
  requested_by text not null,
  requested_by_short text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  approval_mode text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by text,
  updated_at timestamptz not null default now()
);

create index if not exists comp_requests_venue_status_idx
  on public.comp_requests (venue_id, status, created_at desc);

alter table public.comp_requests enable row level security;

drop policy if exists "Allow anon & authenticated select comp_requests" on public.comp_requests;
create policy "Allow anon & authenticated select comp_requests"
  on public.comp_requests for select
  to anon, authenticated
  using (true);

drop policy if exists "Allow anon & authenticated insert comp_requests" on public.comp_requests;
create policy "Allow anon & authenticated insert comp_requests"
  on public.comp_requests for insert
  to anon, authenticated
  with check (true);

drop policy if exists "Allow anon & authenticated update comp_requests" on public.comp_requests;
create policy "Allow anon & authenticated update comp_requests"
  on public.comp_requests for update
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "Allow anon & authenticated delete comp_requests" on public.comp_requests;
create policy "Allow anon & authenticated delete comp_requests"
  on public.comp_requests for delete
  to anon, authenticated
  using (true);

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'comp_requests'
  ) then
    alter publication supabase_realtime add table public.comp_requests;
  end if;
exception when others then
  null;
end $$;
