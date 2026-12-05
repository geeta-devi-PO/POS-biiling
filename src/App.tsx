import { useCallback, useEffect, useState } from 'react';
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
import type { Bill, Product, Shop } from '@/lib/types';
import { ShopContext, type ShopContextValue, type ShopUpdateValues } from '@/lib/shop-context';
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

function readLocalRegistrations(shopId: string): {
  gst_number: string | null;
  fssai_number: string | null;
} {
  try {
    const raw = localStorage.getItem(`pos_shop_registrations_${shopId}`);
    if (!raw) return { gst_number: null, fssai_number: null };
    const parsed = JSON.parse(raw) as { gst_number?: string | null; fssai_number?: string | null };
    return {
      gst_number: parsed.gst_number ?? null,
      fssai_number: parsed.fssai_number ?? null,
    };
  } catch {
    return { gst_number: null, fssai_number: null };
  }
}

function writeLocalRegistrations(
  shopId: string,
  values: { gst_number: string | null; fssai_number: string | null }
) {
  try {
    localStorage.setItem(`pos_shop_registrations_${shopId}`, JSON.stringify(values));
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
      const row = data as Shop & Record<string, unknown>;
      const hasDbRegistrations = 'gst_number' in row || 'fssai_number' in row;
      setShop(
        hasDbRegistrations
          ? row
          : { ...row, ...readLocalRegistrations(row.id) }
      );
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
        const missingRegCol =
          err.code === 'PGRST204' ||
          /gst_number|fssai_number/i.test(err.message);
        if (!missingRegCol) return err.message;

        const { error: coreErr } = await supabase
          .from('shops')
          .update({
            name: values.name,
            currency_code: values.currency_code,
            currency_symbol: values.currency_symbol,
            tax_rate: values.tax_rate,
          })
          .eq('id', shop.id);
        if (coreErr) return coreErr.message;

        writeLocalRegistrations(shop.id, {
          gst_number: values.gst_number,
          fssai_number: values.fssai_number,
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
    else setProducts((productsRes.data ?? []) as Product[]);
    if (billsRes.error) setError(billsRes.error.message);
    else setBills((billsRes.data ?? []) as Bill[]);
    setLoading(false);
  }, []);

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
    return <Auth onError={setError} />;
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
      <div className="min-h-screen bg-slate-50">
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
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-colors ${
                    tab === t.id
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

        <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 pb-24 md:pb-6">
          {tab === 'dashboard' && <Dashboard products={products} bills={bills} />}
          {tab === 'billing' && (
            <Billing products={products} onSaleComplete={refresh} />
          )}
          {tab === 'inventory' && <Inventory products={products} onMutate={mutate} />}
          {tab === 'sales' && <Sales />}
          {tab === 'reports' && <DailyReport />}
          {tab === 'settings' && <Settings />}
        </main>

        <nav className="md:hidden fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 z-40 flex">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex-1 flex flex-col items-center gap-0.5 py-2.5 text-[11px] transition-colors ${
                tab === t.id ? 'text-slate-900' : 'text-slate-400'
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
