import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import type { AppDownload, AppDownloadPlatform } from '@/lib/types';

export const PLATFORM_ORDER: AppDownloadPlatform[] = ['android', 'desktop', 'ios'];

export const PLATFORM_LABELS: Record<AppDownloadPlatform, string> = {
  android: 'Android App',
  desktop: 'Desktop App',
  ios: 'iOS App',
};

export const DEFAULT_APP_DOWNLOADS: AppDownload[] = [
  {
    id: 'default-android',
    platform: 'android',
    title: 'Android App',
    subtitle: 'Android 8.0+ (APK / Play Store)',
    download_url: null,
    version: 'v1.0.0',
    file_size: '4.9 MB',
    release_notes: 'Mobile POS billing, KOT printing, and Wi-Fi / LAN thermal receipt printing.',
    is_active: true,
    sort_order: 1,
    updated_at: '2026-12-31T00:00:00Z',
  },
  {
    id: 'default-desktop',
    platform: 'desktop',
    title: 'Desktop App',
    subtitle: 'Windows & macOS Installer',
    download_url: null,
    version: 'v1.0.0',
    file_size: null,
    release_notes: 'Full counter workspace with USB & network thermal printer support.',
    is_active: true,
    sort_order: 2,
    updated_at: '2026-12-31T00:00:00Z',
  },
  {
    id: 'default-ios',
    platform: 'ios',
    title: 'iOS App',
    subtitle: 'iPhone & iPad (iOS 15+)',
    download_url: null,
    version: 'v1.0.0',
    file_size: null,
    release_notes: 'Touchscreen billing, live dashboard, and Wi-Fi POS receipt printing.',
    is_active: true,
    sort_order: 3,
    updated_at: '2026-12-31T00:00:00Z',
  },
];

/**
 * Allows only safe http:, https:, or root-relative download URLs.
 */
export function sanitizeDownloadUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function sortAppDownloads(rows: AppDownload[]): AppDownload[] {
  return [...rows].sort((a, b) => {
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
    return PLATFORM_ORDER.indexOf(a.platform) - PLATFORM_ORDER.indexOf(b.platform);
  });
}

export function normalizeVersionLabel(version?: string | null): string {
  const clean = (version ?? '').trim().replace(/^v/i, '');
  return clean || '1.0.0';
}

export function compareVersions(a?: string | null, b?: string | null): number {
  const partsA = normalizeVersionLabel(a)
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map((n) => parseInt(n, 10));
  const partsB = normalizeVersionLabel(b)
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map((n) => parseInt(n, 10));
  const len = Math.max(partsA.length, partsB.length, 3);
  for (let i = 0; i < len; i += 1) {
    const va = partsA[i] ?? 0;
    const vb = partsB[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export interface DesktopUpdateCheckResult {
  status: 'update-available' | 'up-to-date' | 'no-url' | 'error';
  currentVersion: string;
  latestVersion: string | null;
  downloadUrl: string | null;
  remote: AppDownload | null;
  error?: string;
}

export async function checkDesktopAppUpdate(
  currentVersion: string
): Promise<DesktopUpdateCheckResult> {
  if (!isSupabaseConfigured) {
    return {
      status: 'error',
      currentVersion,
      latestVersion: null,
      downloadUrl: null,
      remote: null,
      error: 'Supabase not configured.',
    };
  }

  const { data, error } = await supabase
    .from('app_downloads')
    .select('*')
    .eq('platform', 'desktop')
    .eq('is_active', true)
    .maybeSingle();

  if (error) {
    return {
      status: 'error',
      currentVersion,
      latestVersion: null,
      downloadUrl: null,
      remote: null,
      error: error.message,
    };
  }

  const row = (data as AppDownload | null) ?? null;
  const cleanUrl = sanitizeDownloadUrl(row?.download_url);
  if (!row || !cleanUrl) {
    return {
      status: 'no-url',
      currentVersion,
      latestVersion: row?.version ?? null,
      downloadUrl: null,
      remote: row,
    };
  }

  const newer = compareVersions(row.version, currentVersion) > 0;
  return {
    status: newer ? 'update-available' : 'up-to-date',
    currentVersion,
    latestVersion: row.version ?? null,
    downloadUrl: cleanUrl,
    remote: row,
  };
}

