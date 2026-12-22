import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  LayoutDashboard,
  LogOut,
  Package,
  Receipt,
  Settings as SettingsIcon,
  ShoppingCart,
  Store,
} from 'lucide-react';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type { Bill, Product, Shop, ShopType } from '@/lib/types';
import { ShopContext, type ShopContextValue, type ShopUpdateValues } from '@/lib/shop-context';
import { normalizeShopType } from '@/lib/shop-presets';
import { mergeProductExtras } from '@/lib/product-extras';
import Auth from '@/components/Auth';
import Billing from '@/components/Billing';
import Inventory from '@/components/Inventory';
import Sales from '@/components/Sales';
import Dashboard from '@/components/Dashboard';
import DailyReport from '@/components/DailyReport';
import Settings from '@/components/Settings';

type Tab = 'dashboard' | 'billing' | 'inventory' | 'sales' | 'reports' | 'settings';

const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
  { id: 'billing', label: 'Billing', icon: <ShoppingCart className="w-4 h-4" /> },
  { id: 'inventory', label: 'Inventory', icon: <Package className="w-4 h-4" /> },
  { id: 'sales', label: 'Sales', icon: <Receipt className="w-4 h-4" /> },
  { id: 'reports', label: 'Reports', icon: <BarChart3 className="w-4 h-4" /> },
  { id: 'settings', label: 'Settings', icon: <SettingsIcon className="w-4 h-4" /> },
];

interface LocalShopExtras {
  gst_number: string | null;
  fssai_number: string | null;
  phone: string | null;
  address: string | null;
  shop_type: ShopType | null;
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
      };
    }
    const parsed = JSON.parse(raw) as Partial<LocalShopExtras>;
    return {
      gst_number: parsed.gst_number ?? null,
      fssai_number: parsed.fssai_number ?? null,
      phone: parsed.phone ?? null,
      address: parsed.address ?? null,
      shop_type: parsed.shop_type ? normalizeShopType(parsed.shop_type) : null,
    };
  } catch {
    return {
      gst_number: null,
      fssai_number: null,
      phone: null,
      address: null,
      shop_type: null,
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

export default function App() {
  const [tab, setTab] = useState<Tab>('dashboard');
  const [session, setSession] = useState<boolean | null>(null);
  const [shop, setShop] = useState<Shop | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [shopLoading, setShopLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const dbShopColumnsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(!!data.session);
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(!!session);
      if (!session) {
        setShop(null);
        setProducts([]);
        setBills([]);
        setTab('dashboard');
        setLoading(true);
        setShopLoading(true);
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  const refreshShop = useCallback(async () => {
    const { data: shopId, error: rpcErr } = await supabase.rpc(
      'ensure_shop_for_current_user'
    );
    if (rpcErr) {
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
      if (!alreadySynced) {
        const { data: userData } = await supabase.auth.getUser();
        const meta = (userData.user?.user_metadata ?? {}) as {
          shop_name?: string;
          shop_type?: string;
          phone?: string;
          address?: string;
        };
        const metaName = meta.shop_name?.trim();
        const metaType = meta.shop_type ? normalizeShopType(meta.shop_type) : null;
        const metaPhone = meta.phone?.trim() || null;
        const metaAddress = meta.address?.trim() || null;

        const patch: Record<string, unknown> = {};
        if (metaName && (row.name === 'Bai Behen Dosa' || row.name === 'My Shop')) {
          patch.name = metaName;
        }
        if ('shop_type' in row && metaType && row.shop_type === 'restaurant') {
          patch.shop_type = metaType;
        }
        if ('phone' in row && !row.phone && metaPhone) patch.phone = metaPhone;
        if ('address' in row && !row.address && metaAddress) patch.address = metaAddress;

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
          (metaPhone && !('phone' in row)) ||
          (metaAddress && !('address' in row)) ||
          (metaType && !('shop_type' in row))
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
      setShop({
        ...row,
        shop_type:
          'shop_type' in row
            ? normalizeShopType(row.shop_type as string | undefined)
            : (latestExtras.shop_type ?? 'restaurant'),
        gst_number: 'gst_number' in row ? row.gst_number : latestExtras.gst_number,
        fssai_number: 'fssai_number' in row ? row.fssai_number : latestExtras.fssai_number,
        phone: 'phone' in row ? row.phone : latestExtras.phone,
        address: 'address' in row ? row.address : latestExtras.address,
      });
    } else {
      setShop(null);
    }
    setShopLoading(false);
  }, []);

  const updateShop = useCallback(
    async (values: ShopUpdateValues): Promise<string | null> => {
      if (!shop) return 'No shop found.';
      const { error: err } = await supabase
        .from('shops')
        .update(values)
        .eq('id', shop.id);
      if (err) {
        const missingExtraCol =
          err.code === 'PGRST204' ||
          /gst_number|fssai_number|phone|address|shop_type/i.test(err.message);
        if (!missingExtraCol) return err.message;

        const cols = dbShopColumnsRef.current;
        const corePayload: Record<string, unknown> = {
          name: values.name,
          currency_code: values.currency_code,
          currency_symbol: values.currency_symbol,
          tax_rate: values.tax_rate,
        };
        if (cols.has('shop_type')) corePayload.shop_type = values.shop_type;
        if (cols.has('gst_number')) corePayload.gst_number = values.gst_number;
        if (cols.has('fssai_number')) corePayload.fssai_number = values.fssai_number;
        if (cols.has('phone')) corePayload.phone = values.phone;
        if (cols.has('address')) corePayload.address = values.address;

        const { error: coreErr } = await supabase
          .from('shops')
          .update(corePayload)
          .eq('id', shop.id);
        if (coreErr) return coreErr.message;

        writeLocalShopExtras(shop.id, {
          shop_type: values.shop_type,
          gst_number: values.gst_number,
          fssai_number: values.fssai_number,
          phone: values.phone,
          address: values.address,
        });
      }
      await refreshShop();
      return null;
    },
    [shop, refreshShop]
  );

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
  }, []);

  useEffect(() => {
    if (isSupabaseConfigured && session) refreshShop();
  }, [session, refreshShop]);

  const refresh = useCallback(async () => {
    const [productsRes, billsRes] = await Promise.all([
      supabase.from('products').select('*').order('name'),
      supabase
        .from('bills')
        .select('*, bill_items(*)')
        .order('created_at', { ascending: false })
        .limit(200),
    ]);
    if (productsRes.error) setError(productsRes.error.message);
    else setProducts(mergeProductExtras((productsRes.data ?? []) as Product[], shop?.id));
    if (billsRes.error) setError(billsRes.error.message);
    else setBills((billsRes.data ?? []) as Bill[]);
    setLoading(false);
  }, [shop?.id]);

  useEffect(() => {
    if (isSupabaseConfigured && session && !shopLoading) refresh();
  }, [session, shopLoading, refresh]);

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

  if (session === null || (session && shopLoading)) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex items-center gap-3 text-slate-400">
          <Store className="w-6 h-6 animate-pulse" />
          <span>Loading your shop...</span>
        </div>
      </div>
    );
  }

  if (!session) {
    return <Auth />;
  }

  const shopContext: ShopContextValue = { shop, loading: shopLoading, refreshShop, updateShop, signOut };

  if (loading) {
    return (
      <ShopContext.Provider value={shopContext}>
        <div className="min-h-screen bg-slate-50 flex items-center justify-center">
          <div className="flex items-center gap-3 text-slate-400">
            <Store className="w-6 h-6 animate-pulse" />
            <span>Loading your shop...</span>
          </div>
        </div>
      </ShopContext.Provider>
    );
  }

  if (error && products.length === 0) {
    return (
      <ShopContext.Provider value={shopContext}>
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
          <div className="max-w-md bg-white rounded-2xl border border-slate-200 p-6 text-center">
            <p className="font-semibold text-slate-900 mb-1">
              Couldn't load your shop data
            </p>
            <p className="text-sm text-slate-500">{error}</p>
          </div>
        </div>
      </ShopContext.Provider>
    );
  }

  return (
    <ShopContext.Provider value={shopContext}>
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <header className="bg-white border-b border-slate-200 sticky top-0 z-40">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center gap-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-slate-900 flex items-center justify-center shrink-0">
                <Store className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0">
                <h1 className="font-semibold text-slate-900 leading-tight truncate">
                  {shop?.name ?? 'My Shop'}
                </h1>
                <p className="text-[11px] text-slate-400 leading-tight">
                  Billing & Inventory
                </p>
              </div>
            </div>
            <nav className="hidden md:flex items-center gap-1 ml-6">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-colors ${tab === t.id
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                >
                  {t.icon}
                  {t.label}
                </button>
              ))}
            </nav>
            <button
              onClick={signOut}
              title="Sign out"
              className="ml-auto p-2.5 rounded-xl text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition-colors"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6">
          {tab === 'dashboard' && <Dashboard products={products} bills={bills} />}
          {tab === 'billing' && (
            <Billing products={products} onSaleComplete={refresh} />
          )}
          {tab === 'inventory' && <Inventory products={products} onMutate={mutate} />}
          {tab === 'sales' && <Sales />}
          {tab === 'reports' && <DailyReport />}
          {tab === 'settings' && <Settings />}
        </main>

        <footer className="border-t border-slate-200 bg-white/70 pb-20 md:pb-4 pt-4">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-1 text-xs text-slate-400">
            <span>{shop?.name ?? 'My Shop'}</span>
            <span>&copy; 2026 BB.com &mdash; All rights reserved by BB.com since 2026.</span>
          </div>
        </footer>

        <nav className="md:hidden fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 z-40 flex">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex-1 flex flex-col items-center gap-0.5 py-2.5 text-[11px] transition-colors ${tab === t.id ? 'text-slate-900' : 'text-slate-400'
                }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </nav>
      </div>
    </ShopContext.Provider>
  );
}
