/*
# Admin dashboard, shop status control (active / hold / revoked), and account deletion

1. Modified tables
- `public.shops`:
  - `status` (text, not null, default 'active') — 'active' | 'hold' | 'revoked'
  - `status_reason` (text, nullable) — optional reason set by BB admin
  - `status_updated_at` (timestamptz, nullable)

2. New tables
- `public.admin_users` — stores Supabase Auth user IDs allowed to access BB Admin Portal.

3. Security & RPCs
- `public.is_admin()` / `public.is_current_user_admin()`
- `public.admin_list_shops()` — lists all onboarded shops with owner email, product count, bill count, and revenue.
- `public.admin_set_shop_status(p_shop_id, p_status, p_reason)` — activates, holds, or revokes a shop.
- `public.admin_delete_shop_account(p_shop_id)` — permanently deletes a shop, its data, and its auth account.
- Shop RLS policies enforce `status = 'active'` for products, bills, bill_items, and shop updates,
  and a trigger prevents non-admins from altering their own `status`.

4. Granting your first admin user (run after creating/signing up your admin account):
  INSERT INTO public.admin_users (user_id, email)
  SELECT id, email FROM auth.users WHERE email = 'admin@example.com'
  ON CONFLICT (user_id) DO NOTHING;
*/

ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS gst_number text;
ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS fssai_number text;
ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS address text;
ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS shop_type text NOT NULL DEFAULT 'restaurant';
ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';
ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS status_reason text;
ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS status_updated_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'shops_status_check'
  ) THEN
    ALTER TABLE public.shops
      ADD CONSTRAINT shops_status_check CHECK (status IN ('active', 'hold', 'revoked'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.admin_users (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.admin_users TO authenticated;

DROP POLICY IF EXISTS "admin_users_select_self" ON public.admin_users;
CREATE POLICY "admin_users_select_self" ON public.admin_users FOR SELECT
TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.admin_users WHERE user_id = auth.uid()
  );
$$;

REVOKE EXECUTE ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

CREATE OR REPLACE FUNCTION public.is_current_user_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT public.is_admin();
$$;

REVOKE EXECUTE ON FUNCTION public.is_current_user_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_current_user_admin() TO authenticated;

-- Prevent shopkeepers from tampering with their own status columns
CREATE OR REPLACE FUNCTION public.guard_shop_status_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (
    NEW.status IS DISTINCT FROM OLD.status OR
    NEW.status_reason IS DISTINCT FROM OLD.status_reason OR
    NEW.status_updated_at IS DISTINCT FROM OLD.status_updated_at
  ) AND auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only BB admins can change shop status';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_shop_status_update_trigger ON public.shops;
CREATE TRIGGER guard_shop_status_update_trigger
BEFORE UPDATE ON public.shops
FOR EACH ROW EXECUTE FUNCTION public.guard_shop_status_update();

-- Enforce active shop status on RLS policies
DROP POLICY IF EXISTS "shops_update_own" ON public.shops;
CREATE POLICY "shops_update_own" ON public.shops FOR UPDATE
TO authenticated
USING (owner_id = auth.uid() AND status = 'active')
WITH CHECK (owner_id = auth.uid() AND status = 'active');

DROP POLICY IF EXISTS "products_select" ON public.products;
CREATE POLICY "products_select" ON public.products FOR SELECT
TO authenticated
USING (shop_id = (SELECT id FROM public.shops WHERE owner_id = auth.uid() AND status = 'active'));

DROP POLICY IF EXISTS "products_insert" ON public.products;
CREATE POLICY "products_insert" ON public.products FOR INSERT
TO authenticated
WITH CHECK (shop_id = (SELECT id FROM public.shops WHERE owner_id = auth.uid() AND status = 'active'));

DROP POLICY IF EXISTS "products_update" ON public.products;
CREATE POLICY "products_update" ON public.products FOR UPDATE
TO authenticated
USING (shop_id = (SELECT id FROM public.shops WHERE owner_id = auth.uid() AND status = 'active'))
WITH CHECK (shop_id = (SELECT id FROM public.shops WHERE owner_id = auth.uid() AND status = 'active'));

DROP POLICY IF EXISTS "products_delete" ON public.products;
CREATE POLICY "products_delete" ON public.products FOR DELETE
TO authenticated
USING (shop_id = (SELECT id FROM public.shops WHERE owner_id = auth.uid() AND status = 'active'));

DROP POLICY IF EXISTS "bills_select" ON public.bills;
CREATE POLICY "bills_select" ON public.bills FOR SELECT
TO authenticated
USING (shop_id = (SELECT id FROM public.shops WHERE owner_id = auth.uid() AND status = 'active'));

DROP POLICY IF EXISTS "bills_insert" ON public.bills;
CREATE POLICY "bills_insert" ON public.bills FOR INSERT
TO authenticated
WITH CHECK (shop_id = (SELECT id FROM public.shops WHERE owner_id = auth.uid() AND status = 'active'));

DROP POLICY IF EXISTS "bills_update" ON public.bills;
CREATE POLICY "bills_update" ON public.bills FOR UPDATE
TO authenticated
USING (shop_id = (SELECT id FROM public.shops WHERE owner_id = auth.uid() AND status = 'active'))
WITH CHECK (shop_id = (SELECT id FROM public.shops WHERE owner_id = auth.uid() AND status = 'active'));

DROP POLICY IF EXISTS "bills_delete" ON public.bills;
CREATE POLICY "bills_delete" ON public.bills FOR DELETE
TO authenticated
USING (shop_id = (SELECT id FROM public.shops WHERE owner_id = auth.uid() AND status = 'active'));

DROP POLICY IF EXISTS "bill_items_select" ON public.bill_items;
CREATE POLICY "bill_items_select" ON public.bill_items FOR SELECT
TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.bills
  JOIN public.shops ON public.shops.id = public.bills.shop_id
  WHERE public.bills.id = public.bill_items.bill_id
    AND public.shops.owner_id = auth.uid()
    AND public.shops.status = 'active'
));

DROP POLICY IF EXISTS "bill_items_insert" ON public.bill_items;
CREATE POLICY "bill_items_insert" ON public.bill_items FOR INSERT
TO authenticated
WITH CHECK (EXISTS (
  SELECT 1 FROM public.bills
  JOIN public.shops ON public.shops.id = public.bills.shop_id
  WHERE public.bills.id = public.bill_items.bill_id
    AND public.shops.owner_id = auth.uid()
    AND public.shops.status = 'active'
));

DROP POLICY IF EXISTS "bill_items_update" ON public.bill_items;
CREATE POLICY "bill_items_update" ON public.bill_items FOR UPDATE
TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.bills
  JOIN public.shops ON public.shops.id = public.bills.shop_id
  WHERE public.bills.id = public.bill_items.bill_id
    AND public.shops.owner_id = auth.uid()
    AND public.shops.status = 'active'
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.bills
  JOIN public.shops ON public.shops.id = public.bills.shop_id
  WHERE public.bills.id = public.bill_items.bill_id
    AND public.shops.owner_id = auth.uid()
    AND public.shops.status = 'active'
));

DROP POLICY IF EXISTS "bill_items_delete" ON public.bill_items;
CREATE POLICY "bill_items_delete" ON public.bill_items FOR DELETE
TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.bills
  JOIN public.shops ON public.shops.id = public.bills.shop_id
  WHERE public.bills.id = public.bill_items.bill_id
    AND public.shops.owner_id = auth.uid()
    AND public.shops.status = 'active'
));

-- Admin RPCs ------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_list_shops()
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

CREATE OR REPLACE FUNCTION public.admin_set_shop_status(
  p_shop_id uuid,
  p_status text,
  p_reason text DEFAULT NULL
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

  IF p_status NOT IN ('active', 'hold', 'revoked') THEN
    RAISE EXCEPTION 'Invalid status: %', p_status;
  END IF;

  UPDATE public.shops
  SET status = p_status,
      status_reason = CASE
        WHEN p_status = 'active' THEN NULL
        ELSE NULLIF(TRIM(p_reason), '')
      END,
      status_updated_at = now()
  WHERE id = p_shop_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Shop not found';
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_set_shop_status(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_shop_status(uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_delete_shop_account(p_shop_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner_id uuid;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  SELECT owner_id INTO v_owner_id FROM public.shops WHERE id = p_shop_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Shop not found';
  END IF;

  IF v_owner_id = auth.uid() THEN
    RAISE EXCEPTION 'Cannot delete your own admin account';
  END IF;

  IF EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = v_owner_id) THEN
    RAISE EXCEPTION 'Cannot delete an account that has admin privileges';
  END IF;

  DELETE FROM public.shops WHERE id = p_shop_id;

  IF v_owner_id IS NOT NULL THEN
    DELETE FROM auth.users WHERE id = v_owner_id;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_delete_shop_account(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_shop_account(uuid) TO authenticated;

