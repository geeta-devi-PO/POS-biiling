/*
# DPDP Act, 2023 & DPDP Rules, 2025 Compliance Support

1. Modified tables
- `public.shops`:
  - `privacy_version` (text, nullable) — version of Privacy Policy & DPDP Notice accepted at registration

2. New table
- `public.dpdp_requests`:
  - Tracks Data Principal requests under India's DPDP Act, 2023 & Rules, 2025:
    `withdrawal` (withdraw consent), `erasure` (request data deletion),
    `grievance` (grievance redressal), `access` (data summary request).
  - Owners can submit and view requests for their shop even if shop status is `hold` or `revoked`.

3. Updated functions & Admin RPCs
- `create_shop_for_new_user()` and `ensure_shop_for_current_user()` read `privacy_version`.
- `guard_shop_status_update()` locks `privacy_version` once `terms_accepted` is `true`.
- `admin_list_dpdp_requests()` and `admin_resolve_dpdp_request()` allow BB Admins to review and resolve DPDP requests.
*/

ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS privacy_version text;

CREATE TABLE IF NOT EXISTS public.dpdp_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  request_type text NOT NULL CHECK (request_type IN ('withdrawal', 'erasure', 'grievance', 'access')),
  details text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_review', 'resolved')),
  admin_response text,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_dpdp_requests_shop
  ON public.dpdp_requests(shop_id, created_at DESC);

ALTER TABLE public.dpdp_requests ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON public.dpdp_requests TO authenticated;

DROP POLICY IF EXISTS "dpdp_requests_select" ON public.dpdp_requests;
CREATE POLICY "dpdp_requests_select" ON public.dpdp_requests FOR SELECT
TO authenticated
USING (owner_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "dpdp_requests_insert" ON public.dpdp_requests;
CREATE POLICY "dpdp_requests_insert" ON public.dpdp_requests FOR INSERT
TO authenticated
WITH CHECK (
  owner_id = auth.uid()
  AND status = 'open'
  AND shop_id = (
    SELECT id FROM public.shops WHERE owner_id = auth.uid()
  )
);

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
  v_privacy_version text;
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
    v_privacy_version := COALESCE(NULLIF(TRIM(meta->>'privacy_version'), ''), v_terms_version);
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
      privacy_version,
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
      v_privacy_version,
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
  v_privacy_version text;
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
    v_privacy_version := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'privacy_version'), ''), v_terms_version);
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
      privacy_version,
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
      v_privacy_version,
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
      NEW.privacy_version IS DISTINCT FROM OLD.privacy_version OR
      NEW.terms_accepted_at IS DISTINCT FROM OLD.terms_accepted_at
    ) THEN
      RAISE EXCEPTION 'Recorded consent cannot be modified directly; raise a DPDP request';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_list_dpdp_requests()
RETURNS TABLE (
  id uuid,
  shop_id uuid,
  shop_name text,
  owner_email text,
  request_type text,
  details text,
  status text,
  admin_response text,
  created_at timestamptz,
  resolved_at timestamptz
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
    r.id,
    r.shop_id,
    s.name AS shop_name,
    u.email::text AS owner_email,
    r.request_type,
    r.details,
    r.status,
    r.admin_response,
    r.created_at,
    r.resolved_at
  FROM public.dpdp_requests r
  JOIN public.shops s ON s.id = r.shop_id
  LEFT JOIN auth.users u ON u.id = r.owner_id
  ORDER BY (r.status = 'open') DESC, r.created_at DESC;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_list_dpdp_requests() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_dpdp_requests() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_resolve_dpdp_request(
  p_request_id uuid,
  p_status text,
  p_admin_response text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  IF p_status NOT IN ('in_review', 'resolved') THEN
    RAISE EXCEPTION 'Invalid status: %', p_status;
  END IF;

  UPDATE public.dpdp_requests
  SET status = p_status,
      admin_response = NULLIF(TRIM(p_admin_response), ''),
      resolved_at = CASE WHEN p_status = 'resolved' THEN now() ELSE NULL END,
      resolved_by = auth.uid()
  WHERE id = p_request_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'DPDP request not found';
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_resolve_dpdp_request(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_resolve_dpdp_request(uuid, text, text) TO authenticated;

