/*
# Add phone and address to shops and use signup metadata on account creation

1. Modified tables
- `shops`:
  - `phone` (text, nullable) — shop/restaurant mobile number
  - `address` (text, nullable) — shop/restaurant address

2. Updated functions
- `create_shop_for_new_user()` reads `shop_name`, `phone`, and `address` from
  `auth.users.raw_user_meta_data` when creating the shop for a new user.
- `ensure_shop_for_current_user()` also reads those metadata fields when lazily
  creating a shop row.
*/

ALTER TABLE shops ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE shops ADD COLUMN IF NOT EXISTS address text;

CREATE OR REPLACE FUNCTION ensure_shop_for_current_user()
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  shop uuid;
  meta jsonb;
  shop_name text;
  shop_phone text;
  shop_address text;
BEGIN
  SELECT id INTO shop FROM shops WHERE owner_id = auth.uid();
  IF shop IS NULL THEN
    SELECT raw_user_meta_data INTO meta FROM auth.users WHERE id = auth.uid();
    shop_name := COALESCE(NULLIF(TRIM(meta->>'shop_name'), ''), 'Bai Behen Dosa');
    shop_phone := NULLIF(TRIM(meta->>'phone'), '');
    shop_address := NULLIF(TRIM(meta->>'address'), '');

    INSERT INTO shops (owner_id, name, phone, address)
    VALUES (auth.uid(), shop_name, shop_phone, shop_address)
    RETURNING id INTO shop;
  END IF;
  RETURN shop;
END;
$$;

CREATE OR REPLACE FUNCTION create_shop_for_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_shop_id uuid;
  shop_name text;
  shop_phone text;
  shop_address text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM shops WHERE owner_id = NEW.id) THEN
    shop_name := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'shop_name'), ''), 'Bai Behen Dosa');
    shop_phone := NULLIF(TRIM(NEW.raw_user_meta_data->>'phone'), '');
    shop_address := NULLIF(TRIM(NEW.raw_user_meta_data->>'address'), '');

    INSERT INTO shops (owner_id, name, phone, address, currency_code, currency_symbol, tax_rate)
    VALUES (NEW.id, shop_name, shop_phone, shop_address, 'INR', '₹', 5)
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

