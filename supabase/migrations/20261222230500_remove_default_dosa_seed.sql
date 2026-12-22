/*
# Remove default dosa starter menu and ensure signup trigger columns exist

1. Ensures `public.shops` has `gst_number`, `fssai_number`, `phone`, and `address`
   columns before `create_shop_for_new_user()` inserts into them.
2. Updates `create_shop_for_new_user()` and `ensure_shop_for_current_user()` so
   new shop accounts start with an empty inventory and populate `name`, `phone`,
   and `address` from `raw_user_meta_data`.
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

DROP TRIGGER IF EXISTS create_shop_for_new_user_trigger ON auth.users;
CREATE TRIGGER create_shop_for_new_user_trigger
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.create_shop_for_new_user();
