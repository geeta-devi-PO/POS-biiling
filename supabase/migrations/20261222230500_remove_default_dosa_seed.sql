/*
# Remove default dosa starter menu for new shops

Updates `create_shop_for_new_user()` and `ensure_shop_for_current_user()` so
new shop accounts start with an empty inventory and create their own products
manually or via Excel / menu image import.
*/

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
    shop_name := COALESCE(NULLIF(TRIM(meta->>'shop_name'), ''), 'My Shop');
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
  shop_name text;
  shop_phone text;
  shop_address text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM shops WHERE owner_id = NEW.id) THEN
    shop_name := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'shop_name'), ''), 'My Shop');
    shop_phone := NULLIF(TRIM(NEW.raw_user_meta_data->>'phone'), '');
    shop_address := NULLIF(TRIM(NEW.raw_user_meta_data->>'address'), '');

    INSERT INTO shops (owner_id, name, phone, address, currency_code, currency_symbol, tax_rate)
    VALUES (NEW.id, shop_name, shop_phone, shop_address, 'INR', '₹', 5);
  END IF;
  RETURN NEW;
END;
$$;

