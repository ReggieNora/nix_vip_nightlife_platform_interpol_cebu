-- =============================================================================
-- Custom Transparent Venue Logos (Storage + logo_url) & Tenant Data Isolation
-- =============================================================================

alter table if exists public.venues
  add column if not exists logo_url text;

-- Public Storage bucket for transparent PNG / SVG / WebP venue logos
insert into storage.buckets (id, name, public)
values ('venue-logos', 'venue-logos', true)
on conflict (id) do update set public = true;

drop policy if exists "nix_venue_logos_public_read" on storage.objects;
create policy "nix_venue_logos_public_read"
  on storage.objects
  for select
  to public
  using (bucket_id = 'venue-logos');

drop policy if exists "nix_venue_logos_public_write" on storage.objects;
create policy "nix_venue_logos_public_write"
  on storage.objects
  for all
  to anon, authenticated
  using (bucket_id = 'venue-logos')
  with check (bucket_id = 'venue-logos');

create index if not exists idx_bookings_venue_id on public.bookings(venue_id);
create index if not exists idx_floorplan_tables_venue_id on public.floorplan_tables(venue_id);
