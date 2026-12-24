/*
# Lock shop_type / name / phone / address on shops and add admin-approved change requests

1. New table
- `public.shop_change_requests`:
  - `id` (uuid, PK)
  - `shop_id` (uuid, FK -> public.shops)
  - `owner_id` (uuid, FK -> auth.users)
  - `requested_phone` (text, nullable)
  - `requested_address` (text, nullable)
  - `reason` (text, nullable)
  - `status` ('pending' | 'approved' | 'rejected')
  - `admin_note` (text, nullable)
  - `created_at`, `reviewed_at`, `reviewed_by`

2. Security & Triggers
- Prevents non-admin shop updates from changing `shop_type`, `name`, `phone`, `address`
  (except one-time initial sync from NULL/default).
- Allows shopkeepers to submit or withdraw a pending change request for their own active shop.
- Adds `admin_list_change_requests()` and `admin_review_change_request()` RPCs for BB admins.
*/

CREATE TABLE IF NOT EXISTS public.shop_change_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  requested_phone text,
  requested_address text,
  reason text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  admin_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_shop_one_pending_change_request
  ON public.shop_change_requests(shop_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_shop_change_requests_shop
  ON public.shop_change_requests(shop_id, created_at DESC);

ALTER TABLE public.shop_change_requests ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, DELETE ON public.shop_change_requests TO authenticated;

DROP POLICY IF EXISTS "change_requests_select" ON public.shop_change_requests;
CREATE POLICY "change_requests_select" ON public.shop_change_requests FOR SELECT
TO authenticated
USING (owner_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "change_requests_insert" ON public.shop_change_requests;
CREATE POLICY "change_requests_insert" ON public.shop_change_requests FOR INSERT
TO authenticated
WITH CHECK (
  owner_id = auth.uid()
  AND status = 'pending'
  AND shop_id = (
    SELECT id FROM public.shops WHERE owner_id = auth.uid() AND status = 'active'
  )
);

DROP POLICY IF EXISTS "change_requests_delete_pending" ON public.shop_change_requests;
CREATE POLICY "change_requests_delete_pending" ON public.shop_change_requests FOR DELETE
TO authenticated
USING (owner_id = auth.uid() AND status = 'pending');

-- Strengthen shops update guard: lock shop_type, name, phone, address for non-admins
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
  END IF;
  RETURN NEW;
END;
$$;

-- Admin RPCs for change requests ---------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_list_change_requests()
RETURNS TABLE (
  id uuid,
  shop_id uuid,
  shop_name text,
  owner_email text,
  current_phone text,
  current_address text,
  requested_phone text,
  requested_address text,
  reason text,
  status text,
  admin_note text,
  created_at timestamptz,
  reviewed_at timestamptz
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
    s.phone AS current_phone,
    s.address AS current_address,
    r.requested_phone,
    r.requested_address,
    r.reason,
    r.status,
    r.admin_note,
    r.created_at,
    r.reviewed_at
  FROM public.shop_change_requests r
  JOIN public.shops s ON s.id = r.shop_id
  LEFT JOIN auth.users u ON u.id = r.owner_id
  ORDER BY (r.status = 'pending') DESC, r.created_at DESC;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_list_change_requests() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_change_requests() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_review_change_request(
  p_request_id uuid,
  p_decision text,
  p_admin_note text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req public.shop_change_requests%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  IF p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Invalid decision: %', p_decision;
  END IF;

  SELECT * INTO v_req
  FROM public.shop_change_requests
  WHERE id = p_request_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Change request not found';
  END IF;

  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'Change request has already been reviewed';
  END IF;

  IF p_decision = 'approved' THEN
    UPDATE public.shops
    SET phone = COALESCE(NULLIF(TRIM(v_req.requested_phone), ''), phone),
        address = COALESCE(NULLIF(TRIM(v_req.requested_address), ''), address)
    WHERE id = v_req.shop_id;
  END IF;

  UPDATE public.shop_change_requests
  SET status = p_decision,
      admin_note = NULLIF(TRIM(p_admin_note), ''),
      reviewed_at = now(),
      reviewed_by = auth.uid()
  WHERE id = p_request_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_review_change_request(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_change_request(uuid, text, text) TO authenticated;

