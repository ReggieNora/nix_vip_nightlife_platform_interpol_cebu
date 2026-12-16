-- =============================================================================
-- Super-Admin Console Cleanup & Platform Health Logs
-- =============================================================================

-- 1. Remove any orphaned legacy /interpol pre-seed row
DELETE FROM public.venues
WHERE slug = 'interpol'
  AND owner_email IS NULL
  AND is_demo = false;

-- 2. Platform Health & Error Log Feed
create table if not exists public.platform_logs (
  id uuid primary key default gen_random_uuid(),
  level text not null default 'error' check (level in ('info', 'warn', 'error')),
  source text not null,
  message text not null,
  venue_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_platform_logs_created_at on public.platform_logs(created_at desc);

alter table public.platform_logs enable row level security;

drop policy if exists "nix_platform_logs_rw" on public.platform_logs;
create policy "nix_platform_logs_rw"
  on public.platform_logs
  for all
  to anon, authenticated
  using (true)
  with check (true);

alter table public.platform_logs replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'platform_logs'
  ) then
    alter publication supabase_realtime add table public.platform_logs;
  end if;
end $$;
