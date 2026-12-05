/*
# Multi-tenant shops, sign-in scoping, and currency/tax settings

1. Plain-English explanation
The POS now supports multiple shop owners. Each person signs up with email and
password and gets their own "shop" — their products, bills, and settings are
visible only to them. Every new sign-up automatically gets a shop named
"Bai Behen Dosa" seeded with a South Indian dosa starter menu. Shop owners can
set their own currency and tax rate, replacing the fixed dollar / 8% defaults.

2. New Tables
- `shops` — one per owner, holding business identity and preferences
  - `id` (uuid, primary key)
  - `owner_id` (uuid, not null, unique — one shop per owner)
  - `name` (text, not null) — shop display name, e.g. "Bai Behen Dosa"
  - `currency_code` (text, not null, default 'INR')
  - `currency_symbol` (text, not null, default '₹')
  - `tax_rate` (numeric, not null, default 5) — percentage, e.g. 5 means 5%
  - `created_at` (timestamp)

3. Modified tables
- `products`: added `shop_id` (foreign key to shops, cascade delete) with a
  BEFORE INSERT trigger defaulting it to the caller's shop; per-shop unique SKU.
- `bills`: added `shop_id` the same way.
- `bill_items`: columns unchanged; access flows through the parent bill's shop.
- Old demo rows (no shop) become invisible under the new policies; data preserved.

4. Security
- RLS rewritten owner-scoped with `auth.uid()` on shops/products/bills;
  bill_items scoped through its parent bill.
- Policies `TO authenticated` only (sign-in app).
- Helper functions are SECURITY DEFINER with fixed search_path; EXECUTE revoked
  from PUBLIC/anon.
- A trigger on auth.users creates the dosa shop + menu for every new sign-up.

5. Important notes
- The old global SKU unique constraint is dropped via ALTER TABLE ... DROP
  CONSTRAINT (it is constraint-backed, so DROP INDEX alone fails) and replaced
  by a per-shop unique index on (shop_id, sku).
- Old rows have NULL shop_id; NULLs never conflict in unique indexes.
*/

-- Shops table ----------------------------------------------------------------

CREATE TABLE IF NOT EXISTS shops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  currency_code text NOT NULL DEFAULT 'INR',
  currency_symbol text NOT NULL DEFAULT '₹',
  tax_rate numeric(5,2) NOT NULL DEFAULT 5 CHECK (tax_rate >= 0 AND tax_rate <= 100),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE shops ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON shops TO authenticated;

DROP POLICY IF EXISTS "shops_select_own" ON shops;
CREATE POLICY "shops_select_own" ON shops FOR SELECT
TO authenticated USING (owner_id = auth.uid());

DROP POLICY IF EXISTS "shops_insert_own" ON shops;
CREATE POLICY "shops_insert_own" ON shops FOR INSERT
TO authenticated WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "shops_update_own" ON shops;
CREATE POLICY "shops_update_own" ON shops FOR UPDATE
TO authenticated USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());

-- Shop helper functions ------------------------------------------------------

CREATE OR REPLACE FUNCTION current_shop_id()
RETURNS uuid
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT id FROM shops WHERE owner_id = auth.uid() LIMIT 1;
$$;

REVOKE EXECUTE ON FUNCTION current_shop_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION current_shop_id() TO authenticated;

CREATE OR REPLACE FUNCTION ensure_shop_for_current_user()
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  shop uuid;
BEGIN
  SELECT id INTO shop FROM shops WHERE owner_id = auth.uid();
  IF shop IS NULL THEN
    INSERT INTO shops (owner_id, name)
    VALUES (auth.uid(), 'Bai Behen Dosa')
    RETURNING id INTO shop;
  END IF;
  RETURN shop;
END;
$$;

REVOKE EXECUTE ON FUNCTION ensure_shop_for_current_user() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION ensure_shop_for_current_user() TO authenticated;

-- Auto-create a dosa shop for every new user ---------------------------------

CREATE OR REPLACE FUNCTION create_shop_for_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_shop_id uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM shops WHERE owner_id = NEW.id) THEN
    INSERT INTO shops (owner_id, name, currency_code, currency_symbol, tax_rate)
    VALUES (NEW.id, 'Bai Behen Dosa', 'INR', '₹', 5)
    RETURNING id INTO new_shop_id;

    INSERT INTO products (shop_id, name, sku, category, price, cost, stock, low_stock_threshold) VALUES
      (new_shop_id, 'Plain Dosa', 'DOS-001', 'Dosas', 60, 22, 100, 20),
      (new_shop_id, 'Masala Dosa', 'DOS-002', 'Dosas', 90, 32, 100, 20),
      (new_shop_id, 'Mysore Masala Dosa', 'DOS-003', 'Dosas', 110, 40, 80, 20),
      (new_shop_id, 'Ghee Roast Dosa', 'DOS-004', 'Dosas', 120, 45, 80, 20),
      (new_shop_id, 'Paper Dosa', 'DOS-005', 'Dosas', 100, 36, 60, 15),
      (new_shop_id, 'Cheese Dosa', 'DOS-006', 'Dosas', 130, 55, 60, 15),
      (new_shop_id, 'Onion Uttapam', 'UTP-001', 'Uttapam', 95, 35, 50, 12),
      (new_shop_id, 'Tomato Uttapam', 'UTP-002', 'Uttapam', 95, 35, 50, 12),
      (new_shop_id, 'Idli (2 pcs)', 'SOU-001', 'Idli & Vada', 45, 15, 120, 25),
      (new_shop_id, 'Medu Vada (2 pcs)', 'SOU-002', 'Idli & Vada', 50, 18, 100, 25),
      (new_shop_id, 'Sambar (extra)', 'SOU-003', 'Idli & Vada', 25, 8, 200, 40),
      (new_shop_id, 'Coconut Chutney (extra)', 'SOU-004', 'Idli & Vada', 20, 6, 200, 40),
      (new_shop_id, 'Filter Coffee', 'BEV-001', 'Beverages', 30, 9, 150, 30),
      (new_shop_id, 'Masala Chai', 'BEV-002', 'Beverages', 30, 9, 150, 30),
      (new_shop_id, 'Lassi (glass)', 'BEV-003', 'Beverages', 55, 20, 60, 15),
      (new_shop_id, 'Bottled Water 500ml', 'BEV-004', 'Beverages', 15, 8, 200, 40);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS create_shop_for_new_user_trigger ON auth.users;
CREATE TRIGGER create_shop_for_new_user_trigger
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION create_shop_for_new_user();

-- Shop scoping on products and bills -----------------------------------------

ALTER TABLE products ADD COLUMN IF NOT EXISTS shop_id uuid REFERENCES shops(id) ON DELETE CASCADE;
ALTER TABLE bills ADD COLUMN IF NOT EXISTS shop_id uuid REFERENCES shops(id) ON DELETE CASCADE;

ALTER TABLE products DROP CONSTRAINT IF EXISTS products_sku_key;

CREATE UNIQUE INDEX IF NOT EXISTS products_shop_sku_key ON products(shop_id, sku);

CREATE OR REPLACE FUNCTION set_shop_id()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.shop_id IS NULL THEN
    NEW.shop_id := current_shop_id();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_products_shop ON products;
CREATE TRIGGER set_products_shop
BEFORE INSERT ON products
FOR EACH ROW EXECUTE FUNCTION set_shop_id();

DROP TRIGGER IF EXISTS set_bills_shop ON bills;
CREATE TRIGGER set_bills_shop
BEFORE INSERT ON bills
FOR EACH ROW EXECUTE FUNCTION set_shop_id();

-- RLS: owner-scoped through the shop -----------------------------------------

DROP POLICY IF EXISTS "products_select" ON products;
CREATE POLICY "products_select" ON products FOR SELECT
TO authenticated
USING (shop_id = (SELECT id FROM shops WHERE owner_id = auth.uid()));

DROP POLICY IF EXISTS "products_insert" ON products;
CREATE POLICY "products_insert" ON products FOR INSERT
TO authenticated
WITH CHECK (shop_id = (SELECT id FROM shops WHERE owner_id = auth.uid()));

DROP POLICY IF EXISTS "products_update" ON products;
CREATE POLICY "products_update" ON products FOR UPDATE
TO authenticated
USING (shop_id = (SELECT id FROM shops WHERE owner_id = auth.uid()))
WITH CHECK (shop_id = (SELECT id FROM shops WHERE owner_id = auth.uid()));

DROP POLICY IF EXISTS "products_delete" ON products;
CREATE POLICY "products_delete" ON products FOR DELETE
TO authenticated
USING (shop_id = (SELECT id FROM shops WHERE owner_id = auth.uid()));

DROP POLICY IF EXISTS "bills_select" ON bills;
CREATE POLICY "bills_select" ON bills FOR SELECT
TO authenticated
USING (shop_id = (SELECT id FROM shops WHERE owner_id = auth.uid()));

DROP POLICY IF EXISTS "bills_insert" ON bills;
CREATE POLICY "bills_insert" ON bills FOR INSERT
TO authenticated
WITH CHECK (shop_id = (SELECT id FROM shops WHERE owner_id = auth.uid()));

DROP POLICY IF EXISTS "bills_update" ON bills;
CREATE POLICY "bills_update" ON bills FOR UPDATE
TO authenticated
USING (shop_id = (SELECT id FROM shops WHERE owner_id = auth.uid()))
WITH CHECK (shop_id = (SELECT id FROM shops WHERE owner_id = auth.uid()));

DROP POLICY IF EXISTS "bills_delete" ON bills;
CREATE POLICY "bills_delete" ON bills FOR DELETE
TO authenticated
USING (shop_id = (SELECT id FROM shops WHERE owner_id = auth.uid()));

DROP POLICY IF EXISTS "bill_items_select" ON bill_items;
CREATE POLICY "bill_items_select" ON bill_items FOR SELECT
TO authenticated
USING (EXISTS (
  SELECT 1 FROM bills
  WHERE bills.id = bill_items.bill_id
  AND bills.shop_id = (SELECT id FROM shops WHERE owner_id = auth.uid())
));

DROP POLICY IF EXISTS "bill_items_insert" ON bill_items;
CREATE POLICY "bill_items_insert" ON bill_items FOR INSERT
TO authenticated
WITH CHECK (EXISTS (
  SELECT 1 FROM bills
  WHERE bills.id = bill_items.bill_id
  AND bills.shop_id = (SELECT id FROM shops WHERE owner_id = auth.uid())
));

DROP POLICY IF EXISTS "bill_items_update" ON bill_items;
CREATE POLICY "bill_items_update" ON bill_items FOR UPDATE
TO authenticated
USING (EXISTS (
  SELECT 1 FROM bills
  WHERE bills.id = bill_items.bill_id
  AND bills.shop_id = (SELECT id FROM shops WHERE owner_id = auth.uid())
))
WITH CHECK (EXISTS (
  SELECT 1 FROM bills
  WHERE bills.id = bill_items.bill_id
  AND bills.shop_id = (SELECT id FROM shops WHERE owner_id = auth.uid())
));

DROP POLICY IF EXISTS "bill_items_delete" ON bill_items;
CREATE POLICY "bill_items_delete" ON bill_items FOR DELETE
TO authenticated
USING (EXISTS (
  SELECT 1 FROM bills
  WHERE bills.id = bill_items.bill_id
  AND bills.shop_id = (SELECT id FROM shops WHERE owner_id = auth.uid())
));

-- Grants (sign-in app) ---------------------------------------------------------

GRANT SELECT, INSERT, UPDATE, DELETE ON products TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON bills TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON bill_items TO authenticated;
