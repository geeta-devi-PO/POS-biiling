/*
# Terms & Conditions consent storage for shopkeeper registration

1. Modified tables
- `public.shops`:
  - `terms_accepted` (boolean, not null, default false)
  - `terms_version` (text, nullable)
  - `terms_accepted_at` (timestamptz, nullable)
  - `consent_details` (jsonb, nullable)

2. Updated functions & triggers
- `create_shop_for_new_user()` and `ensure_shop_for_current_user()` read
  `terms_accepted`, `terms_version`, `terms_accepted_at`, and `consent_details`
  from `auth.users.raw_user_meta_data` when creating a shop.
- `guard_shop_status_update()` prevents non-admins from revoking or tampering
  with consent records once `terms_accepted` is `true` (allows initial `false -> true` sync).
- `admin_list_shops()` returns `terms_accepted`, `terms_version`, and
  `terms_accepted_at` so BB Admins can audit consent records.
*/

ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS terms_accepted boolean NOT NULL DEFAULT false;
ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS terms_version text;
ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz;
ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS consent_details jsonb;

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
  v_terms_accepted boolean;
  v_terms_version text;
  v_terms_accepted_at timestamptz;
  v_consent_details jsonb;
BEGIN
  SELECT id INTO shop FROM public.shops WHERE owner_id = auth.uid();
  IF shop IS NULL THEN
    SELECT raw_user_meta_data INTO meta FROM auth.users WHERE id = auth.uid();
    shop_name := COALESCE(NULLIF(TRIM(meta->>'shop_name'), ''), 'My Shop');
    shop_phone := NULLIF(TRIM(meta->>'phone'), '');
    shop_address := NULLIF(TRIM(meta->>'address'), '');
    v_shop_type := COALESCE(NULLIF(TRIM(meta->>'shop_type'), ''), 'restaurant');
    v_terms_accepted := COALESCE((meta->>'terms_accepted')::boolean, false);
    v_terms_version := NULLIF(TRIM(meta->>'terms_version'), '');
    v_terms_accepted_at := CASE
      WHEN NULLIF(TRIM(meta->>'terms_accepted_at'), '') IS NOT NULL
        THEN (meta->>'terms_accepted_at')::timestamptz
      WHEN v_terms_accepted THEN now()
      ELSE NULL
    END;
    v_consent_details := CASE
      WHEN jsonb_typeof(meta->'consent_details') = 'object' THEN meta->'consent_details'
      ELSE NULL
    END;

    INSERT INTO public.shops (
      owner_id,
      name,
      phone,
      address,
      shop_type,
      terms_accepted,
      terms_version,
      terms_accepted_at,
      consent_details
    )
    VALUES (
      auth.uid(),
      shop_name,
      shop_phone,
      shop_address,
      v_shop_type,
      v_terms_accepted,
      v_terms_version,
      v_terms_accepted_at,
      v_consent_details
    )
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
  v_terms_accepted boolean;
  v_terms_version text;
  v_terms_accepted_at timestamptz;
  v_consent_details jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.shops WHERE owner_id = NEW.id) THEN
    shop_name := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'shop_name'), ''), 'My Shop');
    shop_phone := NULLIF(TRIM(NEW.raw_user_meta_data->>'phone'), '');
    shop_address := NULLIF(TRIM(NEW.raw_user_meta_data->>'address'), '');
    v_shop_type := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'shop_type'), ''), 'restaurant');
    v_terms_accepted := COALESCE((NEW.raw_user_meta_data->>'terms_accepted')::boolean, false);
    v_terms_version := NULLIF(TRIM(NEW.raw_user_meta_data->>'terms_version'), '');
    v_terms_accepted_at := CASE
      WHEN NULLIF(TRIM(NEW.raw_user_meta_data->>'terms_accepted_at'), '') IS NOT NULL
        THEN (NEW.raw_user_meta_data->>'terms_accepted_at')::timestamptz
      WHEN v_terms_accepted THEN now()
      ELSE NULL
    END;
    v_consent_details := CASE
      WHEN jsonb_typeof(NEW.raw_user_meta_data->'consent_details') = 'object'
        THEN NEW.raw_user_meta_data->'consent_details'
      ELSE NULL
    END;

    INSERT INTO public.shops (
      owner_id,
      name,
      phone,
      address,
      shop_type,
      currency_code,
      currency_symbol,
      tax_rate,
      terms_accepted,
      terms_version,
      terms_accepted_at,
      consent_details
    )
    VALUES (
      NEW.id,
      shop_name,
      shop_phone,
      shop_address,
      v_shop_type,
      'INR',
      '₹',
      5,
      v_terms_accepted,
      v_terms_version,
      v_terms_accepted_at,
      v_consent_details
    );
  END IF;
  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE WARNING 'create_shop_for_new_user failed for user %: %', NEW.id, SQLERRM;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_shop_status_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    IF (
      NEW.status IS DISTINCT FROM OLD.status OR
      NEW.status_reason IS DISTINCT FROM OLD.status_reason OR
      NEW.status_updated_at IS DISTINCT FROM OLD.status_updated_at
    ) THEN
      RAISE EXCEPTION 'Only BB admins can change shop status';
    END IF;

    IF NEW.shop_type IS DISTINCT FROM OLD.shop_type THEN
      RAISE EXCEPTION 'Shop type cannot be changed after account creation';
    END IF;

    IF NEW.name IS DISTINCT FROM OLD.name AND OLD.name NOT IN ('My Shop', 'Bai Behen Dosa') THEN
      RAISE EXCEPTION 'Shop name cannot be changed after account creation';
    END IF;

    IF (OLD.phone IS NOT NULL AND NEW.phone IS DISTINCT FROM OLD.phone) OR
       (OLD.address IS NOT NULL AND NEW.address IS DISTINCT FROM OLD.address) THEN
      RAISE EXCEPTION 'Mobile number and address changes require BB admin approval';
    END IF;

    IF OLD.terms_accepted = true AND (
      NEW.terms_accepted IS DISTINCT FROM OLD.terms_accepted OR
      NEW.terms_version IS DISTINCT FROM OLD.terms_version OR
      NEW.terms_accepted_at IS DISTINCT FROM OLD.terms_accepted_at
    ) THEN
      RAISE EXCEPTION 'Recorded terms consent cannot be modified';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP FUNCTION IF EXISTS public.admin_list_shops();
CREATE FUNCTION public.admin_list_shops()
RETURNS TABLE (
  id uuid,
  owner_id uuid,
  owner_email text,
  name text,
  shop_type text,
  phone text,
  address text,
  gst_number text,
  fssai_number text,
  currency_code text,
  currency_symbol text,
  tax_rate numeric,
  status text,
  status_reason text,
  status_updated_at timestamptz,
  terms_accepted boolean,
  terms_version text,
  terms_accepted_at timestamptz,
  created_at timestamptz,
  product_count bigint,
  bill_count bigint,
  total_revenue numeric,
  last_bill_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  RETURN QUERY
  SELECT
    s.id,
    s.owner_id,
    u.email::text AS owner_email,
    s.name,
    s.shop_type,
    s.phone,
    s.address,
    s.gst_number,
    s.fssai_number,
    s.currency_code,
    s.currency_symbol,
    s.tax_rate,
    s.status,
    s.status_reason,
    s.status_updated_at,
    s.terms_accepted,
    s.terms_version,
    s.terms_accepted_at,
    s.created_at,
    COALESCE(p.cnt, 0)::bigint AS product_count,
    COALESCE(b.cnt, 0)::bigint AS bill_count,
    COALESCE(b.rev, 0)::numeric(12,2) AS total_revenue,
    b.last_at AS last_bill_at
  FROM public.shops s
  LEFT JOIN auth.users u ON u.id = s.owner_id
  LEFT JOIN (
    SELECT pr.shop_id, COUNT(*) AS cnt
    FROM public.products pr
    GROUP BY pr.shop_id
  ) p ON p.shop_id = s.id
  LEFT JOIN (
    SELECT bl.shop_id, COUNT(*) AS cnt, SUM(bl.total) AS rev, MAX(bl.created_at) AS last_at
    FROM public.bills bl
    GROUP BY bl.shop_id
  ) b ON b.shop_id = s.id
  ORDER BY s.created_at DESC;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_list_shops() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_shops() TO authenticated;

