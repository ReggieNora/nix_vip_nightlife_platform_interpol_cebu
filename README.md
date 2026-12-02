# Nix — VIP Nightlife Monorepo (Interpol Cebu)

Turborepo monorepo for deploying three isolated Next.js 15 frontend containers to Vercel while sharing Supabase connectivity, domain types, and Interpol Cebu branding.

## Workspace Layout

- **`apps/guest-web`** (`@nix/guest-web`, port `3000`) — Interpol Cebu VIP guest booking floorplan, GCash checkout, QR pass, split-tab, and hidden Staff Terminal (`1234`).
- **`apps/staff-pos`** (`@nix/staff-pos`, port `3001`) — Nix Staff BYOD mobile POS shell.
- **`apps/bar-display`** (`@nix/bar-display`, port `3002`) — Nix Bar Dispatch kiosk shell.
- **`packages/database`** (`@nix/database`) — Shared Supabase client initializers and core TypeScript types (`VipTable`, `DrinkTicket`, `PromoterAttribution`).
- **`packages/ui`** (`@nix/ui`) — Shared midnight-purple color tokens and Interpol Cebu black cat branding constants.
- **`supabase/schema.sql`** — Multi-tenant Postgres schema, atomic `hold_vip_table` RPC, and seed data.

## Local Development

```bash
npm install
npm run dev        # Runs all 3 containers in parallel (3000, 3001, 3002)
npm run build      # Builds all apps via Turborepo
```
