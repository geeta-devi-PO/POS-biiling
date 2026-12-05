/*
# Stock decrease function and seed products

1. Plain-English explanation
Adds a database function that safely reduces a product's stock when a sale happens,
refusing to go below zero. Also seeds a small starter catalog so the shop has
products to sell on first launch.

2. New functions
- `decrease_product_stock(p_product_id uuid, p_qty integer)` — returns the new stock
  level. Raises an error if the product does not exist or stock would go negative.
  SECURITY DEFINER so the anon-key client can apply it through the Data API RPC.

3. Modified tables
None.

4. Security
- EXECUTE granted to anon + authenticated; revoked from PUBLIC so it is not open wider.
- Function has a fixed search_path.

5. Important notes
- Seed uses ON CONFLICT (sku) DO NOTHING so re-running never duplicates products.
*/

CREATE OR REPLACE FUNCTION decrease_product_stock(p_product_id uuid, p_qty integer)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_stock integer;
BEGIN
  IF p_qty IS NULL OR p_qty <= 0 THEN
    RAISE EXCEPTION 'Quantity must be positive';
  END IF;

  UPDATE products
  SET stock = stock - p_qty,
      updated_at = now()
  WHERE id = p_product_id
  RETURNING stock INTO new_stock;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found';
  END IF;

  IF new_stock < 0 THEN
    RAISE EXCEPTION 'Insufficient stock for product %', p_product_id;
  END IF;

  RETURN new_stock;
END;
$$;

REVOKE EXECUTE ON FUNCTION decrease_product_stock(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION decrease_product_stock(uuid, integer) TO anon, authenticated;

INSERT INTO products (name, sku, category, price, cost, stock, low_stock_threshold) VALUES
  ('Basmati Rice 5kg', 'GRN-001', 'Groceries', 8.99, 6.50, 40, 10),
  ('Whole Milk 1L', 'DRY-101', 'Dairy', 1.29, 0.90, 60, 15),
  ('Cheddar Cheese 250g', 'DRY-102', 'Dairy', 4.49, 3.10, 25, 8),
  ('Brown Eggs (Dozen)', 'DRY-103', 'Dairy', 3.79, 2.60, 30, 10),
  ('Espresso Beans 500g', 'BEV-201', 'Beverages', 12.50, 8.00, 18, 6),
  ('Green Tea 25 bags', 'BEV-202', 'Beverages', 5.25, 3.40, 22, 8),
  ('Orange Juice 1L', 'BEV-203', 'Beverages', 3.99, 2.75, 26, 10),
  ('Dark Chocolate Bar', 'SNK-301', 'Snacks', 2.49, 1.40, 50, 12),
  ('Salted Cashews 200g', 'SNK-302', 'Snacks', 6.75, 4.50, 15, 6),
  ('Paper Towels 4 rolls', 'HHM-401', 'Household', 4.25, 2.90, 20, 8),
  ('Dish Soap 500ml', 'HHM-402', 'Household', 2.99, 1.80, 14, 5),
  ('Laundry Detergent 2L', 'HHM-403', 'Household', 9.99, 7.20, 9, 5)
ON CONFLICT (sku) DO NOTHING;
