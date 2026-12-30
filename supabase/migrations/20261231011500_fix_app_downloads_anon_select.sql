/*
Fix public (anon) SELECT access on public.app_downloads.
The previous combined policy referenced public.is_admin(), which anon cannot execute.
Splitting anon vs authenticated policies lets signed-out website visitors read active download URLs.
*/

DROP POLICY IF EXISTS "app_downloads_public_select" ON public.app_downloads;

DROP POLICY IF EXISTS "app_downloads_anon_select" ON public.app_downloads;
CREATE POLICY "app_downloads_anon_select" ON public.app_downloads FOR SELECT
TO anon
USING (is_active = true);

DROP POLICY IF EXISTS "app_downloads_auth_select" ON public.app_downloads;
CREATE POLICY "app_downloads_auth_select" ON public.app_downloads FOR SELECT
TO authenticated
USING (is_active = true OR public.is_admin());

