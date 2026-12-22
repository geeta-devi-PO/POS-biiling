/*
# Add shop_type to shops and sub_category / unit_label to products

1. Modified tables
- `public.shops`:
  - `shop_type` (text, not null, default 'restaurant') — 'restaurant' | 'grocery' | 'garments' | 'general'
- `public.products`:
  - `sub_category` (text, nullable) — e.g. 'T-Shirt', 'Jeans', 'Loose', 'Packaged'
  - `unit_label` (text, nullable) — size or measurement for 1 unit, e.g. '1 kg', '10 kg', 'S', 'M', 'L', 'XL', '30', '32', '34'

2. Updated functions
- `create_shop_for_new_user()` and `ensure_shop_for_current_user()` read
  `shop_type` from `raw_user_meta_data` when creating a shop.
*/

ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS shop_type text NOT NULL DEFAULT 'restaurant';
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS sub_category text;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS unit_label text;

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
  v_shop_type text;
BEGIN
  SELECT id INTO shop FROM public.shops WHERE owner_id = auth.uid();
  IF shop IS NULL THEN
    SELECT raw_user_meta_data INTO meta FROM auth.users WHERE id = auth.uid();
    shop_name := COALESCE(NULLIF(TRIM(meta->>'shop_name'), ''), 'My Shop');
    shop_phone := NULLIF(TRIM(meta->>'phone'), '');
    shop_address := NULLIF(TRIM(meta->>'address'), '');
    v_shop_type := COALESCE(NULLIF(TRIM(meta->>'shop_type'), ''), 'restaurant');

    INSERT INTO public.shops (owner_id, name, phone, address, shop_type)
    VALUES (auth.uid(), shop_name, shop_phone, shop_address, v_shop_type)
    RETURNING id INTO shop;
  END IF;
  RETURN shop;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.ensure_shop_for_current_user() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ensure_shop_for_current_user() TO authenticated;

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
  v_shop_type text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.shops WHERE owner_id = NEW.id) THEN
    shop_name := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'shop_name'), ''), 'My Shop');
    shop_phone := NULLIF(TRIM(NEW.raw_user_meta_data->>'phone'), '');
    shop_address := NULLIF(TRIM(NEW.raw_user_meta_data->>'address'), '');
    v_shop_type := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'shop_type'), ''), 'restaurant');

    INSERT INTO public.shops (owner_id, name, phone, address, shop_type, currency_code, currency_symbol, tax_rate)
    VALUES (NEW.id, shop_name, shop_phone, shop_address, v_shop_type, 'INR', '₹', 5);
  END IF;
  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE WARNING 'create_shop_for_new_user failed for user %: %', NEW.id, SQLERRM;
    RETURN NEW;
END;
$$;

