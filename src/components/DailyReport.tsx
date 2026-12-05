import { useEffect, useMemo, useState } from 'react';
import { Banknote, CreditCard, FileText, Printer, Smartphone, Store } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Bill, BillItem, Shop } from '@/lib/types';
import { formatMoney } from '@/lib/shop-context';
import { useShop } from '@/lib/shop-context';

const DIGITAL_METHODS = new Set(['Card', 'UPI', 'Other']);

export default function DailyReport() {
  const { shop } = useShop();
  const [bills, setBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [date, setDate] = useState(() => {
    const d = new Date();
    return d.toISOString().slice(0, 10);
  });

  useEffect(() => {
    (async () => {
      setLoading(true);
      const { data, error: err } = await supabase
        .from('bills')
        .select('*, bill_items(*)')
        .order('created_at', { ascending: false })
        .limit(500);
      if (err) setError(err.message);
      else {
        setBills((data ?? []) as Bill[]);
        setError(null);
      }
      setLoading(false);
    })();
  }, []);

  const report = useMemo(() => {
    const dayBills = bills.filter(
      (b) => new Date(b.created_at).toDateString() === new Date(`${date}T00:00:00`).toDateString()
    );
    const itemsByBill = new Map<string, BillItem[]>();
    return {
      dayBills,
      itemsByBill,
    };
  }, [bills, date]);

  const stats = useMemo(() => {
    const { dayBills } = report;
    const revenue = dayBills.reduce((s, b) => s + b.total, 0);
    const discounts = dayBills.reduce((s, b) => s + b.discount, 0);
    const tax = dayBills.reduce((s, b) => s + b.tax, 0);
    const cash = dayBills
      .filter((b) => !DIGITAL_METHODS.has(b.payment_method))
      .reduce((s, b) => s + b.total, 0);
    const digital = dayBills
      .filter((b) => DIGITAL_METHODS.has(b.payment_method))
      .reduce((s, b) => s + b.total, 0);

    const itemCounts = new Map<string, { name: string; qty: number; revenue: number }>();
    for (const bill of dayBills) {
      const items = bill.bill_items ?? [];
      for (const item of items) {
        const key = item.product_name;
        const entry = itemCounts.get(key) ?? { name: key, qty: 0, revenue: 0 };
        entry.qty += item.quantity;
        entry.revenue += item.line_total;
        itemCounts.set(key, entry);
      }
    }
    const topItems = Array.from(itemCounts.values())
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 8);

    const byMethod = new Map<string, { count: number; total: number }>();
    for (const bill of dayBills) {
      const entry = byMethod.get(bill.payment_method) ?? { count: 0, total: 0 };
      entry.count += 1;
      entry.total += bill.total;
      byMethod.set(bill.payment_method, entry);
    }

    return {
      revenue,
      discounts,
      tax,
      cash,
      digital,
      topItems,
      byMethod: Array.from(byMethod.entries()).sort((a, b) => b[1].total - a[1].total),
      billCount: dayBills.length,
      avgBill: dayBills.length > 0 ? revenue / dayBills.length : 0,
    };
  }, [report]);

  function printReport() {
    if (!shop) return;
    const symbol = shop.currency_symbol;
    const money = (v: number) => formatMoney(v, shop);
    const dateLabel = new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });

    const topRows = stats.topItems
      .map(
        (item, i) =>
          `<tr><td>${i + 1}. ${escapeHtml(item.name)}</td><td class="right">${item.qty}</td><td class="right">${money(item.revenue)}</td></tr>`
      )
      .join('');
    const methodRows = stats.byMethod
      .map(
        ([method, m]) =>
          `<tr><td>${escapeHtml(method)} (${m.count})</td><td class="right">${money(m.total)}</td></tr>`
      )
      .join('');

    const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>Daily Report</title>
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body { font-family:'Courier New',monospace; width:80mm; margin:0 auto; padding:6mm 4mm; font-size:12px; line-height:1.5; }
  h1 { font-size:15px; text-align:center; }
  h2 { font-size:12px; margin:8px 0 4px; border-bottom:1px dashed #000; }
  .center { text-align:center; }
  .row { display:flex; justify-content:space-between; }
  table { width:100%; border-collapse:collapse; }
  td { padding:2px 0; vertical-align:top; }
  .right { text-align:right; white-space:nowrap; }
  .big td { font-weight:bold; font-size:14px; padding-top:4px; }
  @page { margin:0; }
</style></head>
<body>
  <h1>${escapeHtml(shop.name)}</h1>
  <p class="center">Daily Sales Summary</p>
  <p class="center">${escapeHtml(dateLabel)}</p>
  <h2>Takings</h2>
  <div class="row"><span>Bills</span><span>${stats.billCount}</span></div>
  <div class="row"><span>Gross sales</span><span>${money(stats.revenue + stats.discounts)}</span></div>
  <div class="row"><span>Discounts</span><span>-${money(stats.discounts)}</span></div>
  <div class="row"><span>Tax collected</span><span>${money(stats.tax)}</span></div>
  <table class="big"><tr><td>NET REVENUE</td><td class="right">${money(stats.revenue)}</td></tr></table>
  <h2>Payments</h2>
  ${methodRows || '<div class="row"><span>No sales</span><span></span></div>'}
  <h2>Top Sellers</h2>
  ${topRows || '<div class="row"><span>No items sold</span><span></span></div>'}
  <p class="center" style="margin-top:10px">*** End of Report ***</p>
</body></html>`;

    const win = window.open('', '_blank', 'width=420,height=680');
    if (!win) {
      alert('Please allow pop-ups to print the report.');
      return;
    }
    win.document.write(html);
    win.document.close();
    win.focus();
    win.print();
  }

  if (loading) {
    return <div className="py-16 text-center text-slate-400">Loading report...</div>;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1.5">Report date</label>
          <input
            type="date"
            value={date}
            max={new Date().toISOString().slice(0, 10)}
            onChange={(e) => setDate(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10"
          />
        </div>
        <button
          onClick={printReport}
          className="sm:ml-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors"
        >
          <Printer className="w-4 h-4" /> Print Day Report
        </button>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 text-red-600 text-sm">{error}</div>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <SummaryCard
          label="Net revenue"
          value={formatMoney(stats.revenue, shop)}
          sub={`${stats.billCount} bills`}
          icon={<Store className="w-5 h-5" />}
          tone="slate"
        />
        <SummaryCard
          label="Cash"
          value={formatMoney(stats.cash, shop)}
          sub="counter payments"
          icon={<Banknote className="w-5 h-5" />}
          tone="emerald"
        />
        <SummaryCard
          label="Digital"
          value={formatMoney(stats.digital, shop)}
          sub="card, UPI, other"
          icon={<Smartphone className="w-5 h-5" />}
          tone="blue"
        />
        <SummaryCard
          label="Avg. bill"
          value={formatMoney(stats.avgBill, shop)}
          sub="per customer"
          icon={<CreditCard className="w-5 h-5" />}
          tone="amber"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <h2 className="font-semibold text-slate-900 mb-1">Cash vs Digital</h2>
          <p className="text-xs text-slate-400 mb-4">How customers paid</p>
          {stats.revenue === 0 ? (
            <p className="text-sm text-slate-400 py-4">No sales on this day.</p>
          ) : (
            <div className="space-y-4">
              <div>
                <div className="flex justify-between text-sm mb-1.5">
                  <span className="flex items-center gap-1.5 text-slate-600">
                    <Banknote className="w-4 h-4 text-emerald-600" /> Cash
                  </span>
                  <span className="font-medium text-slate-900">
                    {formatMoney(stats.cash, shop)}
                    <span className="text-slate-400 font-normal">
                      {' '}
                      ({Math.round((stats.cash / stats.revenue) * 100)}%)
                    </span>
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all"
                    style={{ width: `${(stats.cash / stats.revenue) * 100}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-sm mb-1.5">
                  <span className="flex items-center gap-1.5 text-slate-600">
                    <Smartphone className="w-4 h-4 text-sky-600" /> Digital
                  </span>
                  <span className="font-medium text-slate-900">
                    {formatMoney(stats.digital, shop)}
                    <span className="text-slate-400 font-normal">
                      {' '}
                      ({Math.round((stats.digital / stats.revenue) * 100)}%)
                    </span>
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-sky-500 transition-all"
                    style={{ width: `${(stats.digital / stats.revenue) * 100}%` }}
                  />
                </div>
              </div>
              {stats.byMethod.length > 2 && (
                <div className="pt-2 border-t border-slate-100 space-y-1.5">
                  {stats.byMethod
                    .filter(([m]) => m !== 'Cash')
                    .map(([method, m]) => (
                      <div key={method} className="flex justify-between text-sm text-slate-500">
                        <span>
                          {method} ({m.count} bills)
                        </span>
                        <span>{formatMoney(m.total, shop)}</span>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <h2 className="font-semibold text-slate-900 mb-1">Top-selling items</h2>
          <p className="text-xs text-slate-400 mb-4">By quantity sold</p>
          {stats.topItems.length === 0 ? (
            <p className="text-sm text-slate-400 py-4">No items sold on this day.</p>
          ) : (
            <div className="space-y-3">
              {stats.topItems.map((item, i) => {
                const maxQty = stats.topItems[0].qty;
                return (
                  <div key={item.name} className="flex items-center gap-3">
                    <span className="w-6 h-6 rounded-full bg-slate-100 text-slate-500 text-xs font-semibold flex items-center justify-center shrink-0">
                      {i + 1}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between text-sm mb-1">
                        <span className="text-slate-700 truncate">{item.name}</span>
                        <span className="text-slate-900 font-medium whitespace-nowrap ml-2">
                          {item.qty} sold
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-slate-900/70"
                          style={{ width: `${(item.qty / maxQty) * 100}%` }}
                        />
                      </div>
                    </div>
                    <span className="text-xs text-slate-400 w-20 text-right">
                      {formatMoney(item.revenue, shop)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="p-5 pb-3 flex items-center gap-2">
          <FileText className="w-5 h-5 text-slate-400" />
          <h2 className="font-semibold text-slate-900">Bills on this day</h2>
        </div>
        {report.dayBills.length === 0 ? (
          <p className="text-sm text-slate-400 px-5 pb-5">No bills on this day.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-slate-400 text-xs uppercase tracking-wide">
                  <th className="text-left px-5 py-2.5 font-medium">Bill</th>
                  <th className="text-left px-5 py-2.5 font-medium hidden sm:table-cell">Customer</th>
                  <th className="text-left px-5 py-2.5 font-medium hidden md:table-cell">Time</th>
                  <th className="text-left px-5 py-2.5 font-medium">Payment</th>
                  <th className="text-right px-5 py-2.5 font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {report.dayBills.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="px-5 py-2.5 font-medium text-slate-900">{b.bill_number}</td>
                    <td className="px-5 py-2.5 text-slate-600 hidden sm:table-cell">
                      {b.customer_name}
                    </td>
                    <td className="px-5 py-2.5 text-slate-400 hidden md:table-cell">
                      {new Date(b.created_at).toLocaleTimeString('en-IN', {
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="px-5 py-2.5">
                      <span className="inline-block px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs">
                        {b.payment_method}
                      </span>
                    </td>
                    <td className="px-5 py-2.5 text-right font-semibold text-slate-900">
                      {formatMoney(b.total, shop)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function SummaryCard({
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
  tone: 'slate' | 'emerald' | 'blue' | 'amber';
}) {
  const tones = {
    slate: 'bg-slate-100 text-slate-600',
    emerald: 'bg-emerald-100 text-emerald-600',
    blue: 'bg-sky-100 text-sky-600',
    amber: 'bg-amber-100 text-amber-600',
  } as const;
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3">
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
