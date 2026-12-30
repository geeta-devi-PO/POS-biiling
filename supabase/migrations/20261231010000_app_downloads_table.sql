/*
# Public app download URLs table (Android, Desktop, iOS)

1. New table
- `public.app_downloads`:
  - `id` (uuid, PK)
  - `platform` (text, unique: 'android' | 'desktop' | 'ios')
  - `title` (text, not null)
  - `subtitle` (text, nullable)
  - `download_url` (text, nullable) — HTTPS/HTTP/relative URL to APK, DMG/EXE, or App Store / IPA
  - `version` (text, nullable)
  - `file_size` (text, nullable)
  - `release_notes` (text, nullable)
  - `is_active` (boolean, not null, default true)
  - `sort_order` (integer, not null, default 0)
  - `updated_at` (timestamptz, not null, default now())
  - `updated_by` (uuid, nullable, FK -> auth.users)

2. Security
- Public (`anon` & `authenticated`) can SELECT active rows to render download buttons on the website.
- Only BB admins (`public.is_admin()`) can INSERT, UPDATE, or DELETE rows (or view inactive rows).
*/

CREATE TABLE IF NOT EXISTS public.app_downloads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  platform text NOT NULL UNIQUE CHECK (platform IN ('android', 'desktop', 'ios')),
  title text NOT NULL,
  subtitle text,
  download_url text,
  version text,
  file_size text,
  release_notes text,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_app_downloads_sort
  ON public.app_downloads(sort_order ASC);

ALTER TABLE public.app_downloads ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.app_downloads TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.app_downloads TO authenticated;

DROP POLICY IF EXISTS "app_downloads_public_select" ON public.app_downloads;
DROP POLICY IF EXISTS "app_downloads_anon_select" ON public.app_downloads;
CREATE POLICY "app_downloads_anon_select" ON public.app_downloads FOR SELECT
TO anon
USING (is_active = true);

DROP POLICY IF EXISTS "app_downloads_auth_select" ON public.app_downloads;
CREATE POLICY "app_downloads_auth_select" ON public.app_downloads FOR SELECT
TO authenticated
USING (is_active = true OR public.is_admin());

DROP POLICY IF EXISTS "app_downloads_admin_insert" ON public.app_downloads;
CREATE POLICY "app_downloads_admin_insert" ON public.app_downloads FOR INSERT
TO authenticated
WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "app_downloads_admin_update" ON public.app_downloads;
CREATE POLICY "app_downloads_admin_update" ON public.app_downloads FOR UPDATE
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "app_downloads_admin_delete" ON public.app_downloads;
CREATE POLICY "app_downloads_admin_delete" ON public.app_downloads FOR DELETE
TO authenticated
USING (public.is_admin());

CREATE OR REPLACE FUNCTION public.touch_app_downloads_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  IF auth.uid() IS NOT NULL THEN
    NEW.updated_by := auth.uid();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_app_downloads_updated_at ON public.app_downloads;
CREATE TRIGGER trg_app_downloads_updated_at
BEFORE UPDATE ON public.app_downloads
FOR EACH ROW EXECUTE FUNCTION public.touch_app_downloads_updated_at();

INSERT INTO public.app_downloads (platform, title, subtitle, download_url, version, file_size, release_notes, is_active, sort_order)
VALUES
  (
    'android',
    'Android App',
    'Android 8.0+ (APK / Play Store)',
    NULL,
    'v1.0.0',
    '4.9 MB',
    'Mobile POS billing, KOT printing, and Wi-Fi / LAN thermal receipt printing.',
    true,
    1
  ),
  (
    'desktop',
    'Desktop App',
    'Windows & macOS Installer',
    NULL,
    'v1.0.0',
    NULL,
    'Full counter workspace with USB & network thermal printer support.',
    true,
    2
  ),
  (
    'ios',
    'iOS App',
    'iPhone & iPad (iOS 15+)',
    NULL,
    'v1.0.0',
    NULL,
    'Touchscreen billing, live dashboard, and Wi-Fi POS receipt printing.',
    true,
    3
  )
ON CONFLICT (platform) DO NOTHING;

