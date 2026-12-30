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

