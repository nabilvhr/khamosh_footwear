# Khamosh Footwear ERP

Inventory, POS with Indian GST, reports and accounting for Khamosh Footwear (one shop, four departments, one warehouse).

Stack: React + TypeScript + Vite, Tailwind, TanStack Query, Supabase (Postgres, Auth), Vercel.

## Run locally

```bash
cp .env.example .env     # fill in the Supabase URL and publishable key
npm install
npm run dev
```

## Database

All stock and document logic lives in Postgres (`supabase/migrations`). The app only reads views and calls
`rpc` functions such as `create_purchase_order`, `confirm_grn`, `send_transfer`, `receive_transfer`,
`post_opening_stock`. Apply migrations with the Supabase CLI (`supabase db push`) or paste them into the SQL editor.

Roles (`profiles.role`): owner, store_manager, dept_manager, warehouse, biller. Row level security enforces what
each role can read; writes go through security-definer functions that check the role again.

## Label printing

Labels are 50 x 25 mm, two across, on a TSC TE244 (thermal transfer, 203 dpi). The app sends raw TSPL through
[QZ Tray](https://qz.io) when it is installed on the PC; otherwise it opens a print window sized to the label.

## Phase 1 scope

Articles and barcodes, suppliers, purchase orders with Print labels, receiving by scan (GRN), opening stock,
stock transfers between warehouse and departments, stock view per location.
