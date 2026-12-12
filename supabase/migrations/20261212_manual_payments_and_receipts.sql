-- =============================================================================
-- Nix VIP Nightlife Platform — Manual GoTyme InstaPay QR, Cash & External Card
-- Terminal Receipt Photo Storage Migration (2026-12-12)
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. SUPABASE STORAGE BUCKET: `payment-receipts` (Card Terminal Slip Photos)
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'payment-receipts',
  'payment-receipts',
  true,
  10485760,
  array['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Pilot read payment-receipts" on storage.objects;
create policy "Pilot read payment-receipts"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'payment-receipts');

drop policy if exists "Pilot upload payment-receipts" on storage.objects;
create policy "Pilot upload payment-receipts"
  on storage.objects
  for insert
  to anon, authenticated
  with check (bucket_id = 'payment-receipts');

drop policy if exists "Pilot update payment-receipts" on storage.objects;
create policy "Pilot update payment-receipts"
  on storage.objects
  for update
  to anon, authenticated
  using (bucket_id = 'payment-receipts')
  with check (bucket_id = 'payment-receipts');

-- -----------------------------------------------------------------------------
-- 2. PUBLIC.PAYMENT_SETTLEMENTS (Booth Bill Closeout & Card Slip Audit Log)
-- -----------------------------------------------------------------------------
create table if not exists public.payment_settlements (
  id uuid primary key default gen_random_uuid(),
  venue_id text not null default 'interpol-cebu',
  booth_id text not null,
  payment_method text not null
    check (payment_method in ('instapay', 'cash', 'card_terminal', 'gcash')),
  amount_paid_php numeric(12, 2) not null default 0,
  cash_tendered_php numeric(12, 2),
  change_given_php numeric(12, 2),
  reference_number text,
  receipt_image_url text,
  verification_status text not null default 'verified'
    check (verification_status in ('verified', 'pending_verification')),
  settled_by text not null default 'VIP Server',
  settled_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_payment_settlements_venue_booth
  on public.payment_settlements (venue_id, booth_id, settled_at desc);

alter table public.payment_settlements enable row level security;

drop policy if exists "Pilot full access payment_settlements" on public.payment_settlements;
create policy "Pilot full access payment_settlements"
  on public.payment_settlements
  for all
  to anon, authenticated
  using (true)
  with check (true);

-- -----------------------------------------------------------------------------
-- 3. EXTEND PUBLIC.BOOKINGS WITH MANUAL QR / PAY-AT-DOOR PAYMENT COLUMNS
-- -----------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.bookings') is not null then
    alter table public.bookings add column if not exists payment_method text not null default 'instapay_qr';
    alter table public.bookings add column if not exists payment_reference text;
    alter table public.bookings add column if not exists receipt_image_url text;
    alter table public.bookings add column if not exists payment_verification_status text not null default 'pending_verification';
  end if;
end $$;

notify pgrst, 'reload schema';
