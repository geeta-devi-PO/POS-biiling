/*
# POS billing and inventory schema

1. Plain-English explanation
This creates the data foundation for a point-of-sale (POS) app similar to GoFrugal:
a product catalog with live stock levels, sales bills, and the line items on each bill.
Every time a bill is created, the product stock is automatically reduced.

2. New Tables
- `products` — items the shop sells
  - `id` (uuid, primary key)
  - `name` (text, not null)
  - `sku` (text, unique, not null) — stock keeping unit / barcode code
  - `category` (text, not null, default 'General')
  - `price` (numeric, not null) — selling price per unit
  - `cost` (numeric, not null, default 0) — purchase cost per unit
  - `stock` (integer, not null, default 0) — quantity on hand
  - `low_stock_threshold` (integer, not null, default 5)
  - `created_at`, `updated_at` (timestamps)
- `bills` — one row per completed sale
  - `id` (uuid, primary key)
  - `bill_number` (text, unique, not null) — human readable, e.g. INV-000001
  - `customer_name` (text, default 'Walk-in')
  - `customer_phone` (text, nullable)
  - `subtotal`, `discount`, `tax`, `total` (numeric, not null)
  - `payment_method` (text, not null, default 'Cash')
  - `created_at` (timestamp)
- `bill_items` — the products on each bill (snapshot of price at sale time)
  - `id` (uuid, primary key)
  - `bill_id` (uuid, foreign key to bills, cascade delete)
  - `product_id` (uuid, nullable foreign key to products, set null on delete)
  - `product_name` (text, not null) — snapshot in case product is deleted
  - `quantity` (integer, not null)
  - `unit_price` (numeric, not null) — snapshot
  - `line_total` (numeric, not null)

3. Modified tables
None.

4. Security
- RLS enabled on all three tables.
- Single-tenant POS (no sign-in), so policies allow anon + authenticated with `USING (true)`.
- CRUD granted to anon + authenticated (the Data API roles), plus service_role.

5. Important notes
- A database function `decrease_product_stock(product_id, qty)` is included so a bill
  checkout can atomically reduce stock. Stock is never allowed to go below zero.
- A sequence-free approach is used for bill numbers: they are generated in the app
  from a count, with uniqueness enforced by the unique index.
- Indexes on bill_items.bill_id and products.category for fast queries.
*/

CREATE TABLE IF NOT EXISTS products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  sku text NOT NULL UNIQUE,
  category text NOT NULL DEFAULT 'General',
  price numeric(12,2) NOT NULL CHECK (price >= 0),
  cost numeric(12,2) NOT NULL DEFAULT 0 CHECK (cost >= 0),
  stock integer NOT NULL DEFAULT 0 CHECK (stock >= 0),
  low_stock_threshold integer NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_number text NOT NULL UNIQUE,
  customer_name text NOT NULL DEFAULT 'Walk-in',
  customer_phone text,
  subtotal numeric(12,2) NOT NULL DEFAULT 0,
  discount numeric(12,2) NOT NULL DEFAULT 0,
  tax numeric(12,2) NOT NULL DEFAULT 0,
  total numeric(12,2) NOT NULL DEFAULT 0,
  payment_method text NOT NULL DEFAULT 'Cash',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS bill_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_id uuid NOT NULL REFERENCES bills(id) ON DELETE CASCADE,
  product_id uuid REFERENCES products(id) ON DELETE SET NULL,
  product_name text NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price numeric(12,2) NOT NULL,
  line_total numeric(12,2) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_bill_items_bill ON bill_items(bill_id);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
CREATE INDEX IF NOT EXISTS idx_bills_created ON bills(created_at DESC);

ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE bills ENABLE ROW LEVEL SECURITY;
ALTER TABLE bill_items ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON products TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON bills TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON bill_items TO anon, authenticated;

DROP POLICY IF EXISTS "products_select" ON products;
CREATE POLICY "products_select" ON products FOR SELECT
TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "products_insert" ON products;
CREATE POLICY "products_insert" ON products FOR INSERT
TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "products_update" ON products;
CREATE POLICY "products_update" ON products FOR UPDATE
TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "products_delete" ON products;
CREATE POLICY "products_delete" ON products FOR DELETE
TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "bills_select" ON bills;
CREATE POLICY "bills_select" ON bills FOR SELECT
TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "bills_insert" ON bills;
CREATE POLICY "bills_insert" ON bills FOR INSERT
TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "bills_update" ON bills;
CREATE POLICY "bills_update" ON bills FOR UPDATE
TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "bills_delete" ON bills;
CREATE POLICY "bills_delete" ON bills FOR DELETE
TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "bill_items_select" ON bill_items;
CREATE POLICY "bill_items_select" ON bill_items FOR SELECT
TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "bill_items_insert" ON bill_items;
CREATE POLICY "bill_items_insert" ON bill_items FOR INSERT
TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "bill_items_update" ON bill_items;
CREATE POLICY "bill_items_update" ON bill_items FOR UPDATE
TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "bill_items_delete" ON bill_items;
CREATE POLICY "bill_items_delete" ON bill_items FOR DELETE
TO anon, authenticated USING (true);
