# Hawas Cafe POS

Next.js 16 App Router application for Hawas Cafe cashiering, live orders, inventory, shift reconciliation, and admin menu maintenance.

## Setup

1. Install the dependencies with `npm install`.
2. Copy `.env.example` to `.env.local` and fill in the Supabase project URL and anon key.
3. Apply `supabase/migrations/202612080001_hawas_cafe_core.sql` in the Supabase SQL editor or with the Supabase CLI, then apply `supabase/hawas_menu_seed.sql` to upsert the Hawas Cafe catalog. The schema migration creates the core tables, row-level policies, auth profile bootstrap, inventory trigger, and transactional sale, stock-movement, and shift-close functions. Neither SQL file creates sample orders, shifts, inventory, or waste records.
4. Create cashier accounts through Supabase Auth. New accounts receive the `cashier` role. Promote the intended owner account in the SQL editor with `update public.profiles set role = 'admin' where id = '<auth-user-uuid>';`.
5. Run `npm run dev` for development or `npm run build` and `npm start` to serve the production build.

The menu seed intentionally leaves catalog prices at `0.000` because no verified price list was supplied. An administrator must enter real prices in Owner Reports & Menu before items can be sold. Inventory quantities, minimums, costs, recipes, sales, and shifts begin empty and must be entered from cafe records. The register keeps disconnected sales in a browser-local retry queue and uses an idempotency key when syncing. Each browser must reconnect and authenticate before queued sales can sync. Treat this as a single-cafe operational prototype until payment-provider processing, printer hardware integration, data retention, and deployment secrets are configured for the cafe.

## Database branding

The migration seeds `cafe_settings.business_name` as `Hawas Cafe`; receipt preview, app metadata, help, and top navigation use the same name.
