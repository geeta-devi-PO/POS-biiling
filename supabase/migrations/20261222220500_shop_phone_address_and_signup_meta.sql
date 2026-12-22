/*
# Add phone and address to shops, use signup metadata, and start with empty inventory

1. Modified tables
- `shops`:
  - `phone` (text, nullable) — shop/restaurant mobile number
  - `address` (text, nullable) — shop/restaurant address

2. Updated functions
- `create_shop_for_new_user()` reads `shop_name`, `phone`, and `address` from
  `auth.users.raw_user_meta_data` when creating the shop for a new user,
  without seeding any default products.
- `ensure_shop_for_current_user()` also reads those metadata fields when lazily
  creating a shop row.
*/

ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS gst_number text;
ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS fssai_number text;
ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS address text;

CREATE OR REPLACE FUNCTION public.ensure_shop_for_current_user()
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
  SELECT id INTO shop FROM public.shops WHERE owner_id = auth.uid();
  IF shop IS NULL THEN
    SELECT raw_user_meta_data INTO meta FROM auth.users WHERE id = auth.uid();
    shop_name := COALESCE(NULLIF(TRIM(meta->>'shop_name'), ''), 'My Shop');
    shop_phone := NULLIF(TRIM(meta->>'phone'), '');
    shop_address := NULLIF(TRIM(meta->>'address'), '');

    INSERT INTO public.shops (owner_id, name, phone, address)
    VALUES (auth.uid(), shop_name, shop_phone, shop_address)
    RETURNING id INTO shop;
  END IF;
  RETURN shop;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_shop_for_new_user()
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
  IF NOT EXISTS (SELECT 1 FROM public.shops WHERE owner_id = NEW.id) THEN
    shop_name := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'shop_name'), ''), 'My Shop');
    shop_phone := NULLIF(TRIM(NEW.raw_user_meta_data->>'phone'), '');
    shop_address := NULLIF(TRIM(NEW.raw_user_meta_data->>'address'), '');

    INSERT INTO public.shops (owner_id, name, phone, address, currency_code, currency_symbol, tax_rate)
    VALUES (NEW.id, shop_name, shop_phone, shop_address, 'INR', '₹', 5);
  END IF;
  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE WARNING 'create_shop_for_new_user failed for user %: %', NEW.id, SQLERRM;
    RETURN NEW;
END;
$$;
