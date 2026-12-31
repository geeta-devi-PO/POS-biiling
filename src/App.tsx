import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  Ban,
  BarChart3,
  Download,
  History,
  LayoutDashboard,
  LogOut,
  Package,
  PauseCircle,
  Receipt,
  RefreshCw,
  Settings as SettingsIcon,
  ShoppingCart,
  Store,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import {
  checkDesktopAppUpdate,
  normalizeVersionLabel,
  type DesktopUpdateCheckResult,
} from '@/lib/app-downloads';
import { isDesktopApp } from '@/lib/usb-printer';
import { syncQueuedBillsForShop } from '@/lib/db';
import { syncOfflineDineInOps } from '@/lib/dine-in';
import {
  cacheBills,
  cacheProducts,
  cacheShop,
  clearOfflineShopSettingsPatch,
  getTotalPendingOfflineCount,
  isLikelyNetworkError,
  mergeWithOfflineBills,
  readCachedBills,
  readCachedProducts,
  readCachedShop,
  readOfflineShopSettingsPatch,
  saveOfflineShopSettingsPatch,
} from '@/lib/offline-pos';
import type { Bill, PosBillConfig, Product, Shop, ShopType } from '@/lib/types';
import { ShopContext, type ShopContextValue, type ShopUpdateValues } from '@/lib/shop-context';
import { DEFAULT_POS_BILL_CONFIG, resolvePosBillConfig } from '@/lib/pos-bill-config';
import { normalizeShopType, getShopPreset } from '@/lib/shop-presets';
import { mergeProductExtras } from '@/lib/product-extras';
import Auth from '@/components/Auth';

const AdminAuth = lazy(() => import('@/components/AdminAuth'));
const AdminDashboard = lazy(() => import('@/components/AdminDashboard'));
const Billing = lazy(() => import('@/components/Billing'));
const Inventory = lazy(() => import('@/components/Inventory'));
const Sales = lazy(() => import('@/components/Sales'));
const OrderHistory = lazy(() => import('@/components/OrderHistory'));
const Dashboard = lazy(() => import('@/components/Dashboard'));
const DailyReport = lazy(() => import('@/components/DailyReport'));
const Settings = lazy(() => import('@/components/Settings'));

type Tab = 'dashboard' | 'billing' | 'inventory' | 'sales' | 'history' | 'reports' | 'settings';

const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
  { id: 'billing', label: 'Billing', icon: <ShoppingCart className="w-4 h-4" /> },
  { id: 'inventory', label: 'Inventory', icon: <Package className="w-4 h-4" /> },
  { id: 'sales', label: 'Sales', icon: <Receipt className="w-4 h-4" /> },
  { id: 'history', label: 'Order History', icon: <History className="w-4 h-4" /> },
  { id: 'reports', label: 'Reports', icon: <BarChart3 className="w-4 h-4" /> },
  { id: 'settings', label: 'Settings', icon: <SettingsIcon className="w-4 h-4" /> },
];

interface LocalShopExtras {
  gst_number: string | null;
  fssai_number: string | null;
  phone: string | null;
  address: string | null;
  shop_type: ShopType | null;
  kot_enabled: boolean;
  pos_font_size: number;
  dine_in_enabled: boolean;
  dine_in_tables: number;
  pos_bill_config: PosBillConfig | null;
}

function readLocalShopExtras(shopId: string): LocalShopExtras {
  try {
    const raw = localStorage.getItem(`pos_shop_registrations_${shopId}`);
    if (!raw) {
      return {
        gst_number: null,
        fssai_number: null,
        phone: null,
        address: null,
        shop_type: null,
        kot_enabled: false,
        pos_font_size: 12,
        dine_in_enabled: false,
        dine_in_tables: 8,
        pos_bill_config: DEFAULT_POS_BILL_CONFIG,
      };
    }
    const parsed = JSON.parse(raw) as Partial<LocalShopExtras>;
    return {
      gst_number: parsed.gst_number ?? null,
      fssai_number: parsed.fssai_number ?? null,
      phone: parsed.phone ?? null,
      address: parsed.address ?? null,
      shop_type: parsed.shop_type ? normalizeShopType(parsed.shop_type) : null,
      kot_enabled: Boolean(parsed.kot_enabled),
      pos_font_size:
        typeof parsed.pos_font_size === 'number' && [10, 12, 14, 16].includes(parsed.pos_font_size)
          ? parsed.pos_font_size
          : 12,
      dine_in_enabled: Boolean(parsed.dine_in_enabled),
      dine_in_tables:
        typeof parsed.dine_in_tables === 'number' &&
          parsed.dine_in_tables >= 1 &&
          parsed.dine_in_tables <= 50
          ? Math.round(parsed.dine_in_tables)
          : 8,
      pos_bill_config: resolvePosBillConfig(parsed.pos_bill_config),
    };
  } catch {
    return {
      gst_number: null,
      fssai_number: null,
      phone: null,
      address: null,
      shop_type: null,
      kot_enabled: false,
      pos_font_size: 12,
      dine_in_enabled: false,
      dine_in_tables: 8,
      pos_bill_config: DEFAULT_POS_BILL_CONFIG,
    };
  }
}

function writeLocalShopExtras(shopId: string, values: Partial<LocalShopExtras>) {
  try {
    const merged = { ...readLocalShopExtras(shopId), ...values };
    localStorage.setItem(`pos_shop_registrations_${shopId}`, JSON.stringify(merged));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function isAdminPath(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.pathname === '/admin' || window.location.pathname.startsWith('/admin/');
}

export default function App() {
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() => isAdminPath());
  const [tab, setTab] = useState<Tab>('dashboard');
  const [pendingTable, setPendingTable] = useState<string | null>(null);
  const [revenueUnlocked, setRevenueUnlocked] = useState(false);
  const [session, setSession] = useState<boolean | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [adminCheckError, setAdminCheckError] = useState<string | null>(null);
  const [shop, setShop] = useState<Shop | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [shopLoading, setShopLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true
  );
  const [pendingOfflineCount, setPendingOfflineCount] = useState(0);
  const [syncingOffline, setSyncingOffline] = useState(false);
  const [syncSuccessNotice, setSyncSuccessNotice] = useState<string | null>(null);
  const [desktopUpdate, setDesktopUpdate] = useState<DesktopUpdateCheckResult | null>(null);
  const [desktopUpdateDismissedVersion, setDesktopUpdateDismissedVersion] = useState<string | null>(() => {
    try {
      return localStorage.getItem('bb_dismissed_desktop_update_version');
    } catch {
      return null;
    }
  });
  const [desktopUpdateBusy, setDesktopUpdateBusy] = useState(false);
  const [desktopUpdateProgress, setDesktopUpdateProgress] = useState<number | null>(null);
  const [desktopUpdateMessage, setDesktopUpdateMessage] = useState<string | null>(null);
  const dbShopColumnsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const robotsMeta = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (isAdminRoute) {
      document.title = 'BB Admin Portal — Business Buddy';
      if (robotsMeta) robotsMeta.content = 'noindex, nofollow';
      return;
    }
    if (robotsMeta) {
      robotsMeta.content = 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1';
    }
    if (session && shop?.name) {
      const currentTab = TABS.find((t) => t.id === tab)?.label ?? 'POS';
      document.title = `${currentTab} — ${shop.name} | Business Buddy`;
    } else {
      document.title = 'Business Buddy POS (BB.com) — Cloud Billing, GST Invoice & Inventory Software';
    }
  }, [isAdminRoute, session, shop?.name, tab]);

  const navigateAdmin = useCallback((nextAdmin: boolean) => {
    const targetPath = nextAdmin ? '/admin' : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setAdminCheckError(null);
    setIsAdminRoute(nextAdmin);
  }, []);

  useEffect(() => {
    const onPopState = () => setIsAdminRoute(isAdminPath());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;

    (async () => {
      const { data } = await supabase.auth.getSession();
      if (!active) return;

      if (data.session) {
        setSession(true);
        setUserEmail(data.session.user?.email ?? null);
        return;
      }

      if (isDesktopApp() && window.businessBuddyDesktop?.loadCredentials) {
        try {
          const saved = await window.businessBuddyDesktop.loadCredentials();
          if (!active) return;
          if (saved?.email && saved?.password) {
            if (typeof navigator !== 'undefined' && navigator.onLine === false) {
              if (readCachedShop()) {
                setUserEmail(saved.email);
                setSession(true);
                return;
              }
            } else {
              const { data: signInData, error: signInErr } =
                await supabase.auth.signInWithPassword({
                  email: saved.email,
                  password: saved.password,
                });
              if (!active) return;
              if (!signInErr && signInData.session) {
                setUserEmail(signInData.session.user?.email ?? saved.email);
                setSession(true);
                return;
              }
              if (signInErr && isLikelyNetworkError(signInErr) && readCachedShop()) {
                setUserEmail(saved.email);
                setSession(true);
                return;
              }
              if (signInErr && !isLikelyNetworkError(signInErr)) {
                await window.businessBuddyDesktop.clearCredentials?.();
              }
            }
          }
        } catch {
          // Fall back to direct desktop login page
        }
      }

      if (active) {
        setSession(false);
        setUserEmail(null);
      }
    })();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (nextSession) {
        setSession(true);
        setUserEmail(nextSession.user?.email ?? null);
      } else {
        setSession(false);
        setUserEmail(null);
        setIsAdmin(null);
        setShop(null);
        setProducts([]);
        setBills([]);
        setRevenueUnlocked(false);
        setTab('dashboard');
        setLoading(true);
        setShopLoading(true);
      }
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const verifyAdmin = useCallback(async () => {
    setAdminCheckError(null);
    const { data, error: rpcErr } = await supabase.rpc('is_current_user_admin');
    if (rpcErr) {
      setIsAdmin(false);
      setAdminCheckError(
        `Admin check failed: ${rpcErr.message}. Ensure the admin migration SQL has been run in Supabase.`
      );
      return;
    }
    if (!data) {
      setIsAdmin(false);
      await supabase.auth.signOut();
      setAdminCheckError('Access denied. This account does not have BB.com Admin permissions.');
      return;
    }
    setIsAdmin(true);
  }, []);

  useEffect(() => {
    if (isSupabaseConfigured && isAdminRoute && session) {
      void verifyAdmin();
    }
  }, [isAdminRoute, session, verifyAdmin]);

  const refreshShop = useCallback(async () => {
    const applyOfflineShopFallback = (fallbackErrMsg?: string): boolean => {
      const cached = readCachedShop();
      if (!cached) {
        if (fallbackErrMsg) setError(fallbackErrMsg);
        return false;
      }
      setShop(cached);
      setProducts(mergeProductExtras(readCachedProducts(cached.id), cached.id));
      setBills(mergeWithOfflineBills(readCachedBills(cached.id), cached.id));
      setPendingOfflineCount(getTotalPendingOfflineCount(cached.id));
      setError(null);
      setLoading(false);
      setShopLoading(false);
      return true;
    };

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      applyOfflineShopFallback('Offline and no cached shop found. Connect once to load your store.');
      return;
    }

    try {
      const { data: shopId, error: rpcErr } = await supabase.rpc(
        'ensure_shop_for_current_user'
      );
      if (rpcErr) {
        if (isLikelyNetworkError(rpcErr) && applyOfflineShopFallback()) return;
        setError(rpcErr.message);
        setShopLoading(false);
        return;
      }
      const { data, error: err } = await supabase
        .from('shops')
        .select('*')
        .eq('id', shopId)
        .maybeSingle();
      if (err) {
        if (isLikelyNetworkError(err) && applyOfflineShopFallback()) return;
        setError(err.message);
      } else if (data) {
        let row = data as Shop & Record<string, unknown>;
        dbShopColumnsRef.current = new Set(Object.keys(row));
        const localExtras = readLocalShopExtras(row.id);

        // Sync signup metadata if the DB trigger created the shop before the migration ran
        const syncKey = `pos_shop_meta_synced_${row.id}`;
        const alreadySynced = (() => {
          try {
            return localStorage.getItem(syncKey) === '1';
          } catch {
            return false;
          }
        })();
        const needsConsentSync = 'terms_accepted' in row && !row.terms_accepted;
        if (!alreadySynced || needsConsentSync) {
          const { data: userData } = await supabase.auth.getUser();
          const meta = (userData.user?.user_metadata ?? {}) as {
            shop_name?: string;
            shop_type?: string;
            phone?: string;
            address?: string;
            terms_accepted?: boolean;
            terms_version?: string;
            privacy_version?: string;
            terms_accepted_at?: string;
            consent_details?: Record<string, unknown>;
          };
          const metaName = meta.shop_name?.trim();
          const metaType = meta.shop_type ? normalizeShopType(meta.shop_type) : null;
          const metaPhone = meta.phone?.trim() || null;
          const metaAddress = meta.address?.trim() || null;

          const patch: Record<string, unknown> = {};
          if (!alreadySynced) {
            if (metaName && (row.name === 'Bai Behen Dosa' || row.name === 'My Shop')) {
              patch.name = metaName;
            }
            if ('shop_type' in row && metaType && row.shop_type === 'restaurant') {
              patch.shop_type = metaType;
            }
            if ('phone' in row && !row.phone && metaPhone) patch.phone = metaPhone;
            if ('address' in row && !row.address && metaAddress) patch.address = metaAddress;
          }
          if (needsConsentSync && meta.terms_accepted === true) {
            patch.terms_accepted = true;
            if (meta.terms_version) patch.terms_version = meta.terms_version;
            if ('privacy_version' in row && (meta.privacy_version || meta.terms_version)) {
              patch.privacy_version = meta.privacy_version || meta.terms_version;
            }
            patch.terms_accepted_at = meta.terms_accepted_at || new Date().toISOString();
            if ('consent_details' in row && meta.consent_details) {
              patch.consent_details = meta.consent_details;
            }
          }

          if (Object.keys(patch).length > 0) {
            const { data: updated } = await supabase
              .from('shops')
              .update(patch)
              .eq('id', row.id)
              .select()
              .maybeSingle();
            if (updated) row = updated as Shop & Record<string, unknown>;
          }

          if (
            !alreadySynced &&
            ((metaPhone && !('phone' in row)) ||
              (metaAddress && !('address' in row)) ||
              (metaType && !('shop_type' in row)))
          ) {
            writeLocalShopExtras(row.id, {
              phone: localExtras.phone ?? metaPhone,
              address: localExtras.address ?? metaAddress,
              shop_type: localExtras.shop_type ?? metaType,
            });
          }
          try {
            localStorage.setItem(syncKey, '1');
          } catch {
            // Ignore storage errors
          }
        }

        const latestExtras = readLocalShopExtras(row.id);
        const resolvedShop: Shop = {
          ...row,
          shop_type:
            'shop_type' in row
              ? normalizeShopType(row.shop_type as string | undefined)
              : (latestExtras.shop_type ?? 'restaurant'),
          gst_number: 'gst_number' in row ? row.gst_number : latestExtras.gst_number,
          fssai_number: 'fssai_number' in row ? row.fssai_number : latestExtras.fssai_number,
          kot_enabled: 'kot_enabled' in row ? Boolean(row.kot_enabled) : latestExtras.kot_enabled,
          pos_font_size:
            'pos_font_size' in row && typeof row.pos_font_size === 'number'
              ? row.pos_font_size
              : latestExtras.pos_font_size,
          dine_in_enabled:
            'dine_in_enabled' in row ? Boolean(row.dine_in_enabled) : latestExtras.dine_in_enabled,
          dine_in_tables:
            'dine_in_tables' in row && typeof row.dine_in_tables === 'number'
              ? row.dine_in_tables
              : latestExtras.dine_in_tables,
          pos_bill_config: resolvePosBillConfig(
            'pos_bill_config' in row && row.pos_bill_config
              ? (row.pos_bill_config as Partial<PosBillConfig>)
              : latestExtras.pos_bill_config
          ),
          phone: 'phone' in row ? row.phone : latestExtras.phone,
          address: 'address' in row ? row.address : latestExtras.address,
        };
        cacheShop(resolvedShop);
        setShop(resolvedShop);
        setPendingOfflineCount(getTotalPendingOfflineCount(resolvedShop.id));
      } else {
        setShop(null);
      }
      setShopLoading(false);
    } catch (caught) {
      if (isLikelyNetworkError(caught) && applyOfflineShopFallback()) return;
      setError(
        caught instanceof Error ? caught.message : 'Unable to load your workspace.'
      );
      setShopLoading(false);
    }
  }, []);

  const persistShopValuesRemote = useCallback(
    async (
      shopId: string,
      values: Record<string, unknown>
    ): Promise<string | null> => {
      const { error: err } = await supabase
        .from('shops')
        .update(values)
        .eq('id', shopId);
      if (!err) return null;

      const missingExtraCol =
        err.code === 'PGRST204' ||
        /gst_number|fssai_number|kot_enabled|pos_font_size|dine_in_enabled|dine_in_tables|pos_bill_config/i.test(
          err.message
        );
      if (!missingExtraCol) return err.message;

      const cols = dbShopColumnsRef.current;
      const corePayload: Record<string, unknown> = {
        currency_code: values.currency_code,
        currency_symbol: values.currency_symbol,
        tax_rate: values.tax_rate,
      };
      if (cols.has('gst_number')) corePayload.gst_number = values.gst_number;
      if (cols.has('fssai_number')) corePayload.fssai_number = values.fssai_number;
      if (cols.has('kot_enabled')) corePayload.kot_enabled = values.kot_enabled;
      if (cols.has('pos_font_size')) corePayload.pos_font_size = values.pos_font_size;
      if (cols.has('dine_in_enabled')) corePayload.dine_in_enabled = values.dine_in_enabled;
      if (cols.has('dine_in_tables')) corePayload.dine_in_tables = values.dine_in_tables;
      if (cols.has('pos_bill_config')) corePayload.pos_bill_config = values.pos_bill_config;

      const { error: coreErr } = await supabase
        .from('shops')
        .update(corePayload)
        .eq('id', shopId);
      if (coreErr) return coreErr.message;

      writeLocalShopExtras(shopId, {
        gst_number: (values.gst_number as string | null) ?? null,
        fssai_number: (values.fssai_number as string | null) ?? null,
        kot_enabled: Boolean(values.kot_enabled),
        pos_font_size: typeof values.pos_font_size === 'number' ? values.pos_font_size : 12,
        dine_in_enabled: Boolean(values.dine_in_enabled),
        dine_in_tables: typeof values.dine_in_tables === 'number' ? values.dine_in_tables : 8,
        pos_bill_config: values.pos_bill_config as PosBillConfig | null,
      });
      return null;
    },
    []
  );

  const updateShop = useCallback(
    async (values: ShopUpdateValues): Promise<string | null> => {
      if (!shop) return 'No shop found.';

      const queueLocally = () => {
        writeLocalShopExtras(shop.id, {
          gst_number: values.gst_number,
          fssai_number: values.fssai_number,
          kot_enabled: values.kot_enabled,
          pos_font_size: values.pos_font_size,
          dine_in_enabled: values.dine_in_enabled,
          dine_in_tables: values.dine_in_tables,
          pos_bill_config: values.pos_bill_config,
        });
        const localShop: Shop = { ...shop, ...values };
        cacheShop(localShop);
        setShop(localShop);
        saveOfflineShopSettingsPatch(shop.id, values as unknown as Record<string, unknown>);
        setPendingOfflineCount(getTotalPendingOfflineCount(shop.id));
      };

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        queueLocally();
        return null;
      }

      try {
        const errMsg = await persistShopValuesRemote(
          shop.id,
          values as unknown as Record<string, unknown>
        );
        if (errMsg) {
          if (isLikelyNetworkError(errMsg)) {
            queueLocally();
            return null;
          }
          return errMsg;
        }
        clearOfflineShopSettingsPatch(shop.id);
        await refreshShop();
        return null;
      } catch (caught) {
        if (isLikelyNetworkError(caught)) {
          queueLocally();
          return null;
        }
        return caught instanceof Error ? caught.message : 'Could not update settings.';
      }
    },
    [shop, persistShopValuesRemote, refreshShop]
  );

  const signOut = useCallback(async () => {
    setRevenueUnlocked(false);
    if (isDesktopApp() && window.businessBuddyDesktop?.clearCredentials) {
      await window.businessBuddyDesktop.clearCredentials();
    }
    setSession(false);
    setUserEmail(null);
    await supabase.auth.signOut();
  }, []);

  useEffect(() => {
    if (isSupabaseConfigured && !isAdminRoute && session) {
      void refreshShop();
    }
  }, [isAdminRoute, session, refreshShop]);

  const refresh = useCallback(async () => {
    const activeShopId = shop?.id;
    if (activeShopId) {
      setPendingOfflineCount(getTotalPendingOfflineCount(activeShopId));
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false && activeShopId) {
      setProducts(mergeProductExtras(readCachedProducts(activeShopId), activeShopId));
      setBills(mergeWithOfflineBills(readCachedBills(activeShopId), activeShopId));
      setError(null);
      setLoading(false);
      return;
    }

    try {
      const [productsRes, billsRes] = await Promise.all([
        supabase.from('products').select('*').order('name'),
        supabase
          .from('bills')
          .select('*, bill_items(*)')
          .order('created_at', { ascending: false })
          .limit(200),
      ]);

      if (productsRes.error) {
        if (isLikelyNetworkError(productsRes.error) && activeShopId) {
          setProducts(mergeProductExtras(readCachedProducts(activeShopId), activeShopId));
          setError(null);
        } else {
          setError(productsRes.error.message);
        }
      } else {
        const mergedProducts = mergeProductExtras(
          (productsRes.data ?? []) as Product[],
          activeShopId
        );
        if (activeShopId) cacheProducts(activeShopId, mergedProducts);
        setProducts(mergedProducts);
        setError(null);
      }

      if (billsRes.error) {
        if (isLikelyNetworkError(billsRes.error) && activeShopId) {
          setBills(mergeWithOfflineBills(readCachedBills(activeShopId), activeShopId));
        } else {
          setError(billsRes.error.message);
        }
      } else {
        const onlineBills = (billsRes.data ?? []) as Bill[];
        if (activeShopId) cacheBills(activeShopId, onlineBills);
        setBills(mergeWithOfflineBills(onlineBills, activeShopId));
      }
    } catch (caught) {
      if (isLikelyNetworkError(caught) && activeShopId) {
        setProducts(mergeProductExtras(readCachedProducts(activeShopId), activeShopId));
        setBills(mergeWithOfflineBills(readCachedBills(activeShopId), activeShopId));
        setError(null);
      } else {
        setError(caught instanceof Error ? caught.message : 'Unable to refresh store data.');
      }
    }
    setLoading(false);
  }, [shop?.id]);

  const syncOfflineNow = useCallback(async () => {
    const activeShopId = shop?.id;
    if (!activeShopId) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    if (isDesktopApp() && window.businessBuddyDesktop?.loadCredentials) {
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        if (!sessionData.session) {
          const saved = await window.businessBuddyDesktop.loadCredentials();
          if (saved?.email && saved?.password) {
            await supabase.auth.signInWithPassword({
              email: saved.email,
              password: saved.password,
            });
          }
        }
      } catch {
        // Proceed cleanly; network errors are handled below
      }
    }

    const totalBefore = getTotalPendingOfflineCount(activeShopId);
    if (totalBefore === 0) {
      setPendingOfflineCount(0);
      return;
    }

    setSyncingOffline(true);
    let totalSynced = 0;
    try {
      const pendingShopPatch = readOfflineShopSettingsPatch(activeShopId);
      if (pendingShopPatch) {
        try {
          const shopErr = await persistShopValuesRemote(activeShopId, pendingShopPatch);
          if (!shopErr) {
            clearOfflineShopSettingsPatch(activeShopId);
            totalSynced += 1;
          }
        } catch {
          // Will retry on next reconnect tick
        }
      }

      const billRes = await syncQueuedBillsForShop(activeShopId);
      totalSynced += billRes.syncedCount;

      const dineInRes = await syncOfflineDineInOps(activeShopId);
      totalSynced += dineInRes.syncedCount;

      const remaining = getTotalPendingOfflineCount(activeShopId);
      setPendingOfflineCount(remaining);

      if (totalSynced > 0) {
        await refreshShop();
        await refresh();
        setSyncSuccessNotice(
          `Synced ${totalSynced} offline update${totalSynced === 1 ? '' : 's'} to database.`
        );
      }
    } finally {
      setSyncingOffline(false);
    }
  }, [shop?.id, persistShopValuesRemote, refreshShop, refresh]);

  useEffect(() => {
    if (!syncSuccessNotice) return;
    const timer = window.setTimeout(() => setSyncSuccessNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [syncSuccessNotice]);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      void syncOfflineNow();
    };
    const onOffline = () => {
      setIsOnline(false);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine !== false) {
        setIsOnline(true);
        void syncOfflineNow();
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [syncOfflineNow]);

  useEffect(() => {
    if (!isOnline || !shop?.id || pendingOfflineCount === 0) return;
    void syncOfflineNow();
    const timer = window.setInterval(() => {
      void syncOfflineNow();
    }, 20000);
    return () => window.clearInterval(timer);
  }, [isOnline, shop?.id, pendingOfflineCount, syncOfflineNow]);

  const checkDesktopUpdateNow = useCallback(async () => {
    if (!isDesktopApp()) return;
    const currentVersion = normalizeVersionLabel(
      window.businessBuddyDesktop?.appVersion ?? '1.0.0'
    );
    setDesktopUpdateBusy(true);
    setDesktopUpdateMessage(null);
    try {
      const result = await checkDesktopAppUpdate(currentVersion);
      setDesktopUpdate(result);
      if (result.status === 'update-available') {
        setDesktopUpdateMessage(
          `Update ${result.latestVersion ?? ''} is ready to install.`
        );
      } else if (result.status === 'up-to-date') {
        setDesktopUpdateMessage(`You are on the latest version (v${currentVersion}).`);
      } else if (result.status === 'no-url') {
        setDesktopUpdateMessage('No Desktop installer URL is configured in Admin Portal yet.');
      } else if (result.error) {
        setDesktopUpdateMessage(`Could not check updates: ${result.error}`);
      }
    } finally {
      setDesktopUpdateBusy(false);
    }
  }, []);

  const installDesktopUpdateNow = useCallback(async () => {
    const targetUrl = desktopUpdate?.downloadUrl;
    if (!targetUrl || !isDesktopApp() || !window.businessBuddyDesktop?.installUpdate) return;
    setDesktopUpdateBusy(true);
    setDesktopUpdateProgress(0);
    setDesktopUpdateMessage('Downloading update installer...');
    try {
      const res = await window.businessBuddyDesktop.installUpdate(targetUrl);
      if (res.mode === 'installer') {
        setDesktopUpdateMessage(
          'Installer downloaded and launched! Follow the setup window to finish updating.'
        );
      } else {
        setDesktopUpdateMessage(
          res.reason || 'Opened update download link in your web browser.'
        );
      }
    } catch (err) {
      setDesktopUpdateMessage(
        err instanceof Error ? err.message : 'Update download failed. Please try again.'
      );
    } finally {
      setDesktopUpdateBusy(false);
      setDesktopUpdateProgress(null);
    }
  }, [desktopUpdate?.downloadUrl]);

  const dismissDesktopUpdate = useCallback(() => {
    const versionKey = desktopUpdate?.latestVersion ?? desktopUpdate?.downloadUrl ?? 'dismissed';
    setDesktopUpdateDismissedVersion(versionKey);
    try {
      localStorage.setItem('bb_dismissed_desktop_update_version', versionKey);
    } catch {
      // Ignore storage errors
    }
  }, [desktopUpdate]);

  useEffect(() => {
    if (!isDesktopApp() || !window.businessBuddyDesktop?.onUpdateProgress) return;
    return window.businessBuddyDesktop.onUpdateProgress((p) => {
      if (typeof p.percent === 'number') {
        setDesktopUpdateProgress(p.percent);
      }
    });
  }, []);

  useEffect(() => {
    if (!isDesktopApp() || !isOnline || !session) return;
    void checkDesktopUpdateNow();
  }, [isOnline, session, checkDesktopUpdateNow]);

  useEffect(() => {
    if (
      isSupabaseConfigured &&
      !isAdminRoute &&
      session &&
      !shopLoading &&
      (!shop?.status || shop.status === 'active')
    ) {
      void refresh();
    } else if (!shopLoading && shop?.status && shop.status !== 'active') {
      setLoading(false);
    }
  }, [isAdminRoute, session, shopLoading, shop?.status, refresh]);

  const mutate = useCallback(
    async (action: () => Promise<void>): Promise<string | null> => {
      try {
        await action();
        await refresh();
        return null;
      } catch (err) {
        return err instanceof Error
          ? err.message
          : 'Something went wrong. Please try again.';
      }
    },
    [refresh]
  );

  if (!isSupabaseConfigured) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-2">
          <div className="mx-auto w-11 h-11 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
            <Store className="w-6 h-6" />
          </div>
          <h1 className="font-semibold text-slate-900">Supabase not configured</h1>
          <p className="text-sm text-slate-500">
            Add{' '}
            <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 text-xs">
              VITE_SUPABASE_URL
            </code>{' '}
            and{' '}
            <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 text-xs">
              VITE_SUPABASE_ANON_KEY
            </code>{' '}
            in your deployment Environment Variables and redeploy.
          </p>
        </div>
      </div>
    );
  }

  if (isAdminRoute) {
    if (session === null || (session && isAdmin === null)) {
      return (
        <div className="min-h-screen bg-slate-950 flex items-center justify-center">
          <div className="flex items-center gap-3 text-slate-400">
            <Store className="w-6 h-6 animate-pulse" />
            <span>Loading BB Admin Portal...</span>
          </div>
        </div>
      );
    }
    if (!session || !isAdmin) {
      return (
        <Suspense
          fallback={
            <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-400 text-sm">
              Loading BB Admin Portal...
            </div>
          }
        >
          <AdminAuth
            initialError={adminCheckError}
            onSuccess={() => {
              setIsAdmin(true);
              setAdminCheckError(null);
            }}
            onBackToPos={() => navigateAdmin(false)}
          />
        </Suspense>
      );
    }
    return (
      <Suspense
        fallback={
          <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-400 text-sm">
            Loading BB Admin Dashboard...
          </div>
        }
      >
        <AdminDashboard
          adminEmail={userEmail}
          onOpenPos={() => navigateAdmin(false)}
          onSignOut={signOut}
        />
      </Suspense>
    );
  }

  if (session === null || (session && shopLoading)) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 flex items-center justify-center">
        <div className="flex items-center gap-3 text-slate-300">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center">
            <Store className="w-5 h-5 text-emerald-300 animate-pulse" />
          </div>
          <span className="text-sm font-medium">Loading your workspace...</span>
        </div>
      </div>
    );
  }

  if (!session) {
    return <Auth onOpenAdmin={() => navigateAdmin(true)} />;
  }

  if (shop?.status === 'hold' || shop?.status === 'revoked') {
    const isRevoked = shop.status === 'revoked';
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 flex flex-col justify-between p-4">
        <div className="flex-1 flex items-center justify-center">
          <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-4 shadow-2xl">
            <div
              className={`mx-auto w-12 h-12 rounded-2xl flex items-center justify-center ${isRevoked ? 'bg-red-100 text-red-600' : 'bg-amber-100 text-amber-600'
                }`}
            >
              {isRevoked ? (
                <Ban className="w-6 h-6" />
              ) : (
                <PauseCircle className="w-6 h-6" />
              )}
            </div>
            <div>
              <h1 className="text-lg font-semibold text-slate-900">
                {isRevoked ? 'Shop Access Revoked' : 'Shop Account On Hold'}
              </h1>
              <p className="text-xs text-slate-500 mt-1">{shop.name}</p>
            </div>
            <p className="text-sm text-slate-600">
              {isRevoked
                ? 'Access to this POS account has been revoked by the BB.com administrator.'
                : 'This POS account is temporarily on hold by the BB.com administrator.'}
            </p>
            {shop.status_reason && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
                <span className="font-medium">Reason:</span> {shop.status_reason}
              </div>
            )}
            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => void refreshShop()}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center justify-center gap-1.5"
              >
                <RefreshCw className="w-4 h-4" /> Refresh
              </button>
              <button
                type="button"
                onClick={() => void signOut()}
                className="flex-1 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 inline-flex items-center justify-center gap-1.5"
              >
                <LogOut className="w-4 h-4" /> Sign Out
              </button>
            </div>
          </div>
        </div>
        <footer className="text-center text-xs text-slate-400 py-3">
          &copy; 2026 BB.com &mdash; All rights reserved by BB.com since 2026.
        </footer>
      </div>
    );
  }

  const shopContext: ShopContextValue = {
    shop,
    loading: shopLoading,
    userEmail,
    revenueUnlocked,
    setRevenueUnlocked,
    refreshShop,
    updateShop,
    signOut,
    isOnline,
    pendingOfflineCount,
    syncingOffline,
    syncOfflineNow,
    desktopUpdate,
    desktopUpdateBusy,
    desktopUpdateProgress,
    desktopUpdateMessage,
    checkDesktopUpdateNow,
    installDesktopUpdateNow,
    dismissDesktopUpdate,
  };

  if (loading) {
    return (
      <ShopContext.Provider value={shopContext}>
        <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 flex items-center justify-center">
          <div className="flex items-center gap-3 text-slate-300">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center">
              <Store className="w-5 h-5 text-emerald-300 animate-pulse" />
            </div>
            <span className="text-sm font-medium">Loading your workspace...</span>
          </div>
        </div>
      </ShopContext.Provider>
    );
  }

  if (error && products.length === 0) {
    return (
      <ShopContext.Provider value={shopContext}>
        <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 flex items-center justify-center p-4">
          <div className="max-w-md bg-white rounded-2xl border border-slate-200 p-6 text-center shadow-2xl">
            <p className="font-semibold text-slate-900 mb-1">
              Couldn't load your shop data
            </p>
            <p className="text-sm text-slate-500">{error}</p>
          </div>
        </div>
      </ShopContext.Provider>
    );
  }

  const shopPreset = getShopPreset(shop?.shop_type);

  return (
    <ShopContext.Provider value={shopContext}>
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <header className="bg-gradient-to-r from-slate-950 via-slate-900 to-emerald-950 text-white border-b border-white/10 sticky top-0 z-40">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center gap-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-emerald-500 flex items-center justify-center shrink-0 shadow-lg shadow-emerald-500/20">
                <Store className="w-5 h-5 text-slate-950" />
              </div>
              <div className="min-w-0">
                <h1 className="font-semibold text-white leading-tight truncate">
                  {shop?.name ?? 'My Shop'}
                </h1>
                <p className="text-[11px] text-emerald-300/90 leading-tight truncate">
                  Business Buddy &middot; {shopPreset.label}
                </p>
              </div>
            </div>
            <nav className="hidden md:flex items-center gap-1 ml-6">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-medium transition-colors ${tab === t.id
                    ? 'bg-emerald-500 text-slate-950 shadow-sm'
                    : 'text-slate-300 hover:text-white hover:bg-white/10'
                    }`}
                >
                  {t.icon}
                  {t.label}
                </button>
              ))}
            </nav>
            <div className="ml-auto flex items-center gap-2">
              {!isOnline && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/30 text-xs font-medium text-amber-300">
                  <WifiOff className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Offline Mode</span>
                </span>
              )}
              {shop && (
                <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-lg bg-white/10 border border-white/10 text-xs font-medium text-emerald-300">
                  {shop.currency_symbol} {shop.currency_code}
                </span>
              )}
              <button
                onClick={signOut}
                title="Sign out"
                className="p-2.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
              >
                <LogOut className="w-5 h-5" />
              </button>
            </div>
          </div>
        </header>

        {(!isOnline || pendingOfflineCount > 0 || syncSuccessNotice) && (
          <div
            role="status"
            className={`border-b px-4 sm:px-6 py-2 text-xs font-medium ${
              !isOnline
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : pendingOfflineCount > 0
                  ? 'bg-sky-50 border-sky-200 text-sky-900'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-900'
            }`}
          >
            <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {!isOnline ? (
                  <WifiOff className="w-4 h-4 text-amber-600 shrink-0" />
                ) : (
                  <Wifi
                    className={`w-4 h-4 shrink-0 ${
                      pendingOfflineCount > 0 ? 'text-sky-600' : 'text-emerald-600'
                    }`}
                  />
                )}
                <span>
                  {!isOnline
                    ? `Internet disconnected — Bills continue to print & save locally${
                        pendingOfflineCount > 0
                          ? ` (${pendingOfflineCount} pending DB sync)`
                          : ''
                      }.`
                    : pendingOfflineCount > 0
                      ? syncingOffline
                        ? `Back online — syncing ${pendingOfflineCount} offline record${
                            pendingOfflineCount === 1 ? '' : 's'
                          } to database...`
                        : `${pendingOfflineCount} offline record${
                            pendingOfflineCount === 1 ? '' : 's'
                          } waiting to sync to database.`
                      : syncSuccessNotice}
                </span>
              </div>
              {pendingOfflineCount > 0 && isOnline && (
                <button
                  type="button"
                  disabled={syncingOffline}
                  onClick={() => void syncOfflineNow()}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${syncingOffline ? 'animate-spin' : ''}`} />
                  {syncingOffline ? 'Syncing...' : `Sync Now (${pendingOfflineCount})`}
                </button>
              )}
            </div>
          </div>
        )}

        {isDesktopApp() &&
          desktopUpdate?.status === 'update-available' &&
          desktopUpdateDismissedVersion !==
            (desktopUpdate.latestVersion ?? desktopUpdate.downloadUrl) && (
            <div className="border-b bg-emerald-50 border-emerald-200 text-emerald-950 px-4 sm:px-6 py-2.5 text-xs">
              <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Download className="w-4 h-4 text-emerald-600 shrink-0" />
                  <div className="min-w-0">
                    <span className="font-semibold">
                      Desktop Update Available ({desktopUpdate.latestVersion || 'New Release'})
                    </span>
                    <span className="text-emerald-800 ml-1.5">
                      Installed: v{desktopUpdate.currentVersion}
                      {desktopUpdate.remote?.file_size
                        ? ` · ${desktopUpdate.remote.file_size}`
                        : ''}
                    </span>
                    {desktopUpdate.remote?.release_notes && (
                      <span className="hidden md:inline text-emerald-700 ml-2">
                        &mdash; {desktopUpdate.remote.release_notes}
                      </span>
                    )}
                    {desktopUpdateMessage && desktopUpdateBusy && (
                      <span className="ml-2 font-medium text-emerald-800">
                        {desktopUpdateProgress !== null
                          ? `Downloading ${desktopUpdateProgress}%...`
                          : desktopUpdateMessage}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={desktopUpdateBusy}
                    onClick={() => void installDesktopUpdateNow()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {desktopUpdateBusy
                      ? desktopUpdateProgress !== null
                        ? `${desktopUpdateProgress}%`
                        : 'Updating...'
                      : 'Update Now'}
                  </button>
                  <button
                    type="button"
                    onClick={dismissDesktopUpdate}
                    aria-label="Dismiss update banner"
                    className="p-1 rounded-lg text-emerald-700 hover:bg-emerald-100"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}

        <main
          className={`flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 ${
            tab === 'billing' ? 'py-4' : 'py-6'
          }`}
        >
          <Suspense
            fallback={
              <div className="py-16 text-center text-sm text-slate-400">
                Loading view...
              </div>
            }
          >
            {tab === 'dashboard' && (
              <Dashboard
                products={products}
                bills={bills}
                onOpenBilling={(tableLabel) => {
                  setPendingTable(tableLabel ?? null);
                  setTab('billing');
                }}
                onOpenSettings={() => setTab('settings')}
              />
            )}
            {tab === 'billing' && (
              <Billing
                products={products}
                onSaleComplete={refresh}
                initialTable={pendingTable}
                onInitialTableConsumed={() => setPendingTable(null)}
              />
            )}
            {tab === 'inventory' && <Inventory products={products} onMutate={mutate} />}
            {tab === 'sales' && <Sales />}
            {tab === 'history' && <OrderHistory />}
            {tab === 'reports' && <DailyReport />}
            {tab === 'settings' && <Settings />}
          </Suspense>
        </main>

        <footer className="bg-slate-950 text-slate-400 border-t border-white/10 pb-20 md:pb-5 pt-5">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-slate-300">
              <Store className="w-4 h-4 text-emerald-400" />
              <span className="font-medium">Business Buddy</span>
              <span className="text-slate-600">&middot;</span>
              <span>{shop?.name ?? 'My Shop'}</span>
            </div>
            <span>&copy; 2026 BB.com &mdash; All rights reserved by BB.com since 2026.</span>
          </div>
        </footer>

        <nav
          style={{ paddingBottom: 'var(--sab)' }}
          className="md:hidden fixed bottom-0 inset-x-0 bg-slate-950/95 backdrop-blur-md border-t border-white/10 z-40 flex"
        >
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex-1 min-w-0 flex flex-col items-center gap-0.5 py-2.5 px-1 text-[10px] transition-colors ${tab === t.id ? 'text-emerald-400 font-medium' : 'text-slate-400'
                }`}
            >
              {t.icon}
              <span className="truncate w-full text-center">
                {t.id === 'history' ? 'Orders' : t.label}
              </span>
            </button>
          ))}
        </nav>
      </div>
    </ShopContext.Provider>
  );
}
