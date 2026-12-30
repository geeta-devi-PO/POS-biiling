/*
# Dine-In Table Management & Running Orders

1. Modified tables
- `public.shops`:
  - `dine_in_enabled` (boolean, not null, default false)
  - `dine_in_tables` (smallint, not null, default 8, 1..50)

2. New tables
- `public.dine_in_orders`:
  - Tracks active ("open") and completed ("settled" / "cancelled") table orders per shop.
  - Only one open order can exist per `(shop_id, table_label)` at a time via partial unique index.
  - `items` stores serialized cart line items (`jsonb`) so orders persist across refreshes and devices.

3. Security
- RLS enabled on `public.dine_in_orders`; shop owners can read, insert, update, and delete orders belonging to their own shop.
*/

ALTER TABLE public.shops
  ADD COLUMN IF NOT EXISTS dine_in_enabled boolean NOT NULL DEFAULT false;

ALTER TABLE public.shops
  ADD COLUMN IF NOT EXISTS dine_in_tables smallint NOT NULL DEFAULT 8;

CREATE TABLE IF NOT EXISTS public.dine_in_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  table_label text NOT NULL,
  guest_count integer NOT NULL DEFAULT 2 CHECK (guest_count >= 1 AND guest_count <= 99),
  customer_name text NOT NULL DEFAULT '',
  customer_phone text NOT NULL DEFAULT '',
  note text NOT NULL DEFAULT '',
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'settled', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_dine_in_one_open_order_per_table
  ON public.dine_in_orders(shop_id, table_label)
  WHERE status = 'open';

CREATE INDEX IF NOT EXISTS idx_dine_in_orders_shop_status
  ON public.dine_in_orders(shop_id, status, updated_at DESC);

ALTER TABLE public.dine_in_orders ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.dine_in_orders TO authenticated;

DROP POLICY IF EXISTS "dine_in_orders_owner_select" ON public.dine_in_orders;
CREATE POLICY "dine_in_orders_owner_select" ON public.dine_in_orders
FOR SELECT TO authenticated
USING (
  shop_id IN (SELECT id FROM public.shops WHERE owner_id = auth.uid())
);

DROP POLICY IF EXISTS "dine_in_orders_owner_insert" ON public.dine_in_orders;
CREATE POLICY "dine_in_orders_owner_insert" ON public.dine_in_orders
FOR INSERT TO authenticated
WITH CHECK (
  shop_id IN (SELECT id FROM public.shops WHERE owner_id = auth.uid())
);

DROP POLICY IF EXISTS "dine_in_orders_owner_update" ON public.dine_in_orders;
CREATE POLICY "dine_in_orders_owner_update" ON public.dine_in_orders
FOR UPDATE TO authenticated
USING (
  shop_id IN (SELECT id FROM public.shops WHERE owner_id = auth.uid())
)
WITH CHECK (
  shop_id IN (SELECT id FROM public.shops WHERE owner_id = auth.uid())
);

DROP POLICY IF EXISTS "dine_in_orders_owner_delete" ON public.dine_in_orders;
CREATE POLICY "dine_in_orders_owner_delete" ON public.dine_in_orders
FOR DELETE TO authenticated
USING (
  shop_id IN (SELECT id FROM public.shops WHERE owner_id = auth.uid())
);

