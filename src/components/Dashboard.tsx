import { useMemo } from 'react';
import { AlertTriangle, DollarSign, Package, TrendingUp } from 'lucide-react';
import type { Bill, Product } from '@/lib/types';
import { formatMoney, useShop } from '@/lib/shop-context';

interface DashboardProps {
  products: Product[];
  bills: Bill[];
}

export default function Dashboard({ products, bills }: DashboardProps) {
  const { shop } = useShop();
  const stats = useMemo(() => {
    const today = new Date().toDateString();
    const todaysBills = bills.filter(
      (b) => new Date(b.created_at).toDateString() === today
    );
    const revenue = bills.reduce((s, b) => s + b.total, 0);
    const itemsSold = new Map<string, number>();
    for (const bill of bills) {
      for (const item of bill.bill_items ?? []) {
        itemsSold.set(
          item.product_name,
          (itemsSold.get(item.product_name) ?? 0) + item.quantity
        );
      }
    }
    const topItems = Array.from(itemsSold.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
    const lowStock = products
      .filter((p) => p.stock <= p.low_stock_threshold)
      .sort((a, b) => a.stock - b.stock)
      .slice(0, 6);
    const recentBills = bills.slice(0, 6);
    return {
      todayTotal: todaysBills.reduce((s, b) => s + b.total, 0),
      todayCount: todaysBills.length,
      revenue,
      billCount: bills.length,
      topItems,
      lowStock,
      recentBills,
    };
  }, [products, bills]);

  const last14 = useMemo(() => {
    const days: { label: string; total: number }[] = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toDateString();
      const total = bills
        .filter((b) => new Date(b.created_at).toDateString() === key)
        .reduce((s, b) => s + b.total, 0);
      days.push({ label: d.toLocaleDateString('en-US', { weekday: 'short' }), total });
    }
    return days;
  }, [bills]);

  const maxDay = Math.max(...last14.map((d) => d.total), 1);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          label="Sales today"
          value={formatMoney(stats.todayTotal, shop)}
          sub={`${stats.todayCount} bills`}
          icon={<DollarSign className="w-5 h-5" />}
          tone="hero"
        />
        <StatCard
          label="All-time revenue"
          value={formatMoney(stats.revenue, shop)}
          sub={`${stats.billCount} bills`}
          icon={<TrendingUp className="w-5 h-5" />}
          tone="emerald"
        />
        <StatCard
          label="Products"
          value={String(products.length)}
          sub="in catalog"
          icon={<Package className="w-5 h-5" />}
          tone="slate"
        />
        <StatCard
          label="Low / out of stock"
          value={String(stats.lowStock.length)}
          sub="need restocking"
          icon={<AlertTriangle className="w-5 h-5" />}
          tone="amber"
        />
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
        <h2 className="font-semibold text-slate-900 mb-4">Last 14 days</h2>
        <div className="flex items-end gap-1.5 h-32">
          {last14.map((d, i) => (
            <div key={i} className="flex-1 flex flex-col items-center gap-1.5 group">
              <div className="w-full flex items-end justify-center" style={{ height: 104 }}>
                <div
                  className="w-full max-w-8 rounded-t-md bg-emerald-500/80 group-hover:bg-emerald-600 transition-colors relative"
                  style={{ height: `${Math.max((d.total / maxDay) * 100, 2)}%` }}
                >
                  <span className="absolute -top-6 left-1/2 -translate-x-1/2 text-[10px] text-slate-600 opacity-0 group-hover:opacity-100 whitespace-nowrap">
                    {formatMoney(d.total, shop)}
                  </span>
                </div>
              </div>
              <span className="text-[10px] text-slate-400">{d.label}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <h2 className="font-semibold text-slate-900 mb-3">Best sellers</h2>
          {stats.topItems.length === 0 ? (
            <p className="text-sm text-slate-400 py-4">No sales yet.</p>
          ) : (
            <div className="space-y-3">
              {stats.topItems.map(([name, qty], i) => (
                <div key={name} className="flex items-center gap-3">
                  <span className="w-6 h-6 rounded-full bg-slate-100 text-slate-500 text-xs font-semibold flex items-center justify-center">
                    {i + 1}
                  </span>
                  <span className="flex-1 text-sm text-slate-700 truncate">{name}</span>
                  <span className="text-sm font-medium text-slate-900">{qty} sold</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <h2 className="font-semibold text-slate-900 mb-3">Restock alerts</h2>
          {stats.lowStock.length === 0 ? (
            <p className="text-sm text-slate-400 py-4">All products well stocked.</p>
          ) : (
            <div className="space-y-3">
              {stats.lowStock.map((p) => (
                <div key={p.id} className="flex items-center gap-3">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      p.stock === 0 ? 'bg-red-500' : 'bg-amber-500'
                    }`}
                  />
                  <span className="flex-1 text-sm text-slate-700 truncate">{p.name}</span>
                  <span
                    className={`text-sm font-medium ${
                      p.stock === 0 ? 'text-red-500' : 'text-amber-600'
                    }`}
                  >
                    {p.stock} left
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-5">
        <h2 className="font-semibold text-slate-900 mb-3">Recent bills</h2>
        {stats.recentBills.length === 0 ? (
          <p className="text-sm text-slate-400 py-4">No bills yet.</p>
        ) : (
          <div className="divide-y divide-slate-50">
            {stats.recentBills.map((b) => (
              <div key={b.id} className="flex items-center justify-between py-2.5 text-sm">
                <div>
                  <p className="font-medium text-slate-900">{b.bill_number}</p>
                  <p className="text-xs text-slate-400">
                    {b.customer_name} · {new Date(b.created_at).toLocaleDateString()}
                  </p>
                </div>
                <span className="font-semibold text-slate-900">{formatMoney(b.total, shop)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  sub,
  icon,
  tone,
}: {
  label: string;
  value: string;
  sub: string;
  icon: React.ReactNode;
  tone: 'hero' | 'slate' | 'emerald' | 'amber';
}) {
  if (tone === 'hero') {
    return (
      <div className="rounded-2xl bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 text-white p-4 flex items-center gap-3 shadow-sm border border-slate-800">
        <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-emerald-500 text-slate-950">
          {icon}
        </div>
        <div className="min-w-0">
          <p className="text-xs text-slate-300">{label}</p>
          <p className="font-semibold text-white truncate">{value}</p>
          <p className="text-xs text-emerald-300">{sub}</p>
        </div>
      </div>
    );
  }
  const tones = {
    slate: 'bg-slate-100 text-slate-600',
    emerald: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    amber: 'bg-amber-50 text-amber-600 border border-amber-200',
  } as const;
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3 shadow-sm">
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${tones[tone]}`}>
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-xs text-slate-400">{label}</p>
        <p className="font-semibold text-slate-900 truncate">{value}</p>
        <p className="text-xs text-slate-400">{sub}</p>
      </div>
    </div>
  );
}
