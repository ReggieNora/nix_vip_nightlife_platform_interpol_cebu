# Nix — VIP Nightlife Platform (Interpol Cebu)

Next.js 15 (App Router) + Tailwind CSS + Supabase + PayMongo VIP booking and door operations platform for **Interpol Cebu**.

## Instant Local Run (Demo Mode)

`.env.local` is pre-configured with `NEXT_PUBLIC_DEMO_MODE=true` so the entire booking, GCash sandbox checkout, QR pass, tab-splitting, and Staff Terminal flow runs immediately without live API keys:

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.
- **Staff Terminal**: Double-click, double-tap, or hold `INTERPOL / VIP` for 700ms and enter PIN `1234`.
- **Promoter Attribution**: Append `?ref=marco`, `?ref=camille`, or `?ref=javi` to the URL.

## Going Live (Supabase + PayMongo)

1. Run [`supabase/schema.sql`](./supabase/schema.sql) in the Supabase SQL Editor to create the multi-tenant tables, atomic `hold_vip_table` RPC, Realtime publication, and Interpol Cebu seed data.
2. Fill in your Supabase and PayMongo keys in `.env.local` and set `NEXT_PUBLIC_DEMO_MODE=false`.
3. Configure your PayMongo webhook endpoint to `POST https://<your-domain>/api/webhooks/paymongo` for `checkout_session.payment.paid`.
