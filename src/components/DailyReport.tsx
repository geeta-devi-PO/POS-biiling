import { useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  CalendarRange,
  CreditCard,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  Smartphone,
  Store,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Bill } from '@/lib/types';
import { formatMoney, useShop } from '@/lib/shop-context';
import { printHtmlInSameTab } from '@/lib/print-receipt';
import RevenuePasswordGate from '@/components/RevenuePasswordGate';

type ReportMode = 'day' | 'month' | 'year' | 'custom';

const DIGITAL_METHODS = new Set(['Card', 'UPI', 'Other']);

function toLocalYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

interface ResolvedPeriod {
  title: string;
  label: string;
  fileSlug: string;
  startYmd: string;
  endYmd: string;
  startIso: string;
  endIso: string;
  invalidRange: boolean;
}

function resolvePeriod(
  mode: ReportMode,
  day: string,
  month: string,
  year: string,
  customStart: string,
  customEnd: string
): ResolvedPeriod {
  const today = toLocalYmd(new Date());

  let startYmd = day || today;
  let endYmd = day || today;
  let title = 'Daily Sales Summary';
  let label = startYmd;
  let fileSlug = startYmd;

  if (mode === 'day') {
    const parsed = new Date(`${startYmd}T00:00:00`);
    label = parsed.toLocaleDateString('en-IN', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    fileSlug = `day-${startYmd}`;
  } else if (mode === 'month') {
    const [yStr, mStr] = (month || today.slice(0, 7)).split('-');
    const y = parseInt(yStr, 10) || new Date().getFullYear();
    const m = parseInt(mStr, 10) || new Date().getMonth() + 1;
    const lastDay = new Date(y, m, 0).getDate();
    startYmd = `${y}-${String(m).padStart(2, '0')}-01`;
    endYmd = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    title = 'Monthly Sales Summary';
    label = new Date(y, m - 1, 1).toLocaleDateString('en-IN', {
      month: 'long',
      year: 'numeric',
    });
    fileSlug = `monthly-${y}-${String(m).padStart(2, '0')}`;
  } else if (mode === 'year') {
    const y = parseInt(year, 10) || new Date().getFullYear();
    startYmd = `${y}-01-01`;
    endYmd = `${y}-12-31`;
    title = 'Yearly Sales Summary';
    label = `Year ${y}`;
    fileSlug = `yearly-${y}`;
  } else {
    startYmd = customStart || today;
    endYmd = customEnd || today;
    title = 'Custom Range Sales Summary';
    const startFmt = new Date(`${startYmd}T00:00:00`).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    const endFmt = new Date(`${endYmd}T00:00:00`).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    label = `${startFmt} to ${endFmt}`;
    fileSlug = `custom-${startYmd}-to-${endYmd}`;
  }

  const startDate = new Date(`${startYmd}T00:00:00.000`);
  const endDate = new Date(`${endYmd}T23:59:59.999`);
  const invalidRange = startDate.getTime() > endDate.getTime();

  return {
    title,
    label,
    fileSlug,
    startYmd,
    endYmd,
    startIso: startDate.toISOString(),
    endIso: endDate.toISOString(),
    invalidRange,
  };
}

export default function DailyReport() {
  return (
    <RevenuePasswordGate
      title="Reports & Revenue Protected"
      description="Enter your password to access daily, monthly, yearly, and custom sales reports."
    >
      <DailyReportContent />
    </RevenuePasswordGate>
  );
}

function DailyReportContent() {
  const { shop } = useShop();
  const now = new Date();
  const todayStr = toLocalYmd(now);
  const currentMonthStr = todayStr.slice(0, 7);
  const currentYear = now.getFullYear();

  const [mode, setMode] = useState<ReportMode>('day');
  const [date, setDate] = useState(todayStr);
  const [month, setMonth] = useState(currentMonthStr);
  const [year, setYear] = useState(String(currentYear));
  const [customStart, setCustomStart] = useState(`${currentMonthStr}-01`);
  const [customEnd, setCustomEnd] = useState(todayStr);

  const [bills, setBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const yearOptions = useMemo(() => {
    const list: string[] = [];
    for (let y = currentYear; y >= currentYear - 10; y--) {
      list.push(String(y));
    }
    return list;
  }, [currentYear]);

  const period = useMemo(
    () => resolvePeriod(mode, date, month, year, customStart, customEnd),
    [mode, date, month, year, customStart, customEnd]
  );

  useEffect(() => {
    if (period.invalidRange) {
      setBills([]);
      setError('Start date cannot be after end date.');
      setLoading(false);
      return;
    }

    let cancelled = false;
    (async () => {
      setLoading(true);
      const { data, error: err } = await supabase
        .from('bills')
        .select('*, bill_items(*)')
        .gte('created_at', period.startIso)
        .lte('created_at', period.endIso)
        .order('created_at', { ascending: false })
        .limit(10000);

      if (cancelled) return;
      if (err) {
        setError(err.message);
      } else {
        setBills((data ?? []) as Bill[]);
        setError(null);
      }
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [period.startIso, period.endIso, period.invalidRange]);

  const stats = useMemo(() => {
    const revenue = bills.reduce((s, b) => s + b.total, 0);
    const discounts = bills.reduce((s, b) => s + b.discount, 0);
    const tax = bills.reduce((s, b) => s + b.tax, 0);
    const cash = bills
      .filter((b) => !DIGITAL_METHODS.has(b.payment_method))
      .reduce((s, b) => s + b.total, 0);
    const digital = bills
      .filter((b) => DIGITAL_METHODS.has(b.payment_method))
      .reduce((s, b) => s + b.total, 0);

    const itemCounts = new Map<string, { name: string; qty: number; revenue: number }>();
    for (const bill of bills) {
      for (const item of bill.bill_items ?? []) {
        const key = item.product_name;
        const entry = itemCounts.get(key) ?? { name: key, qty: 0, revenue: 0 };
        entry.qty += item.quantity;
        entry.revenue += item.line_total;
        itemCounts.set(key, entry);
      }
    }
    const topItems = Array.from(itemCounts.values())
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 15);

    const byMethod = new Map<string, { count: number; total: number }>();
    for (const bill of bills) {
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
      billCount: bills.length,
      avgBill: bills.length > 0 ? revenue / bills.length : 0,
    };
  }, [bills]);

  function printReport() {
    if (!shop) return;
    const money = (v: number) => formatMoney(v, shop);

    const topRows = stats.topItems
      .slice(0, 8)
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
<html><head><meta charset="utf-8"><title>${escapeHtml(period.title)}</title>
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
  <p class="center">${escapeHtml(period.title)}</p>
  <p class="center">${escapeHtml(period.label)}</p>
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

    printHtmlInSameTab(html);
  }

  async function handleDownloadExcel() {
    if (!shop || period.invalidRange) return;
    setDownloading(true);
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();

      const summaryRows = [
        ['Business Name', shop.name],
        ['Report Type', period.title],
        ['Period', period.label],
        ['From Date', period.startYmd],
        ['To Date', period.endYmd],
        ['Total Bills', stats.billCount],
        ['Gross Sales', Number((stats.revenue + stats.discounts).toFixed(2))],
        ['Discounts', Number(stats.discounts.toFixed(2))],
        ['Tax Collected', Number(stats.tax.toFixed(2))],
        ['Net Revenue', Number(stats.revenue.toFixed(2))],
        ['Cash Payments', Number(stats.cash.toFixed(2))],
        ['Digital Payments (Card/UPI/Other)', Number(stats.digital.toFixed(2))],
        ['Average Bill Value', Number(stats.avgBill.toFixed(2))],
      ];
      const summarySheet = XLSX.utils.aoa_to_sheet(summaryRows);
      XLSX.utils.book_append_sheet(wb, summarySheet, 'Summary');

      const billRows = bills.map((b) => ({
        'Bill Number': b.bill_number,
        Date: new Date(b.created_at).toLocaleDateString('en-IN'),
        Time: new Date(b.created_at).toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
        }),
        Customer: b.customer_name,
        Phone: b.customer_phone ?? '',
        Payment: b.payment_method,
        Subtotal: Number(b.subtotal.toFixed(2)),
        Discount: Number(b.discount.toFixed(2)),
        Tax: Number(b.tax.toFixed(2)),
        Total: Number(b.total.toFixed(2)),
        Items: (b.bill_items ?? [])
          .map((it) => `${it.product_name} x${it.quantity}`)
          .join('; '),
      }));
      const billsSheet = XLSX.utils.json_to_sheet(
        billRows.length > 0
          ? billRows
          : [{ 'Bill Number': 'No bills in selected period' }]
      );
      XLSX.utils.book_append_sheet(wb, billsSheet, 'Bills');

      const topItemRows = stats.topItems.map((item, idx) => ({
        Rank: idx + 1,
        Item: item.name,
        'Quantity Sold': item.qty,
        Revenue: Number(item.revenue.toFixed(2)),
      }));
      const itemsSheet = XLSX.utils.json_to_sheet(
        topItemRows.length > 0
          ? topItemRows
          : [{ Rank: '-', Item: 'No items sold', 'Quantity Sold': 0, Revenue: 0 }]
      );
      XLSX.utils.book_append_sheet(wb, itemsSheet, 'Top Items');

      const safeShop = shop.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'shop';
      XLSX.writeFile(wb, `${safeShop}-${period.fileSlug}.xlsx`);
    } finally {
      setDownloading(false);
    }
  }

  function handleDownloadCsv() {
    if (!shop || period.invalidRange) return;
    const escCsv = (val: string | number) => {
      const s = String(val);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };

    const lines: string[] = [
      ['Report', period.title, 'Shop', shop.name, 'Period', period.label].map(escCsv).join(','),
      [
        'Bills',
        stats.billCount,
        'Net Revenue',
        stats.revenue.toFixed(2),
        'Tax',
        stats.tax.toFixed(2),
        'Discounts',
        stats.discounts.toFixed(2),
      ]
        .map(escCsv)
        .join(','),
      '',
      ['Bill Number', 'Date', 'Time', 'Customer', 'Phone', 'Payment', 'Subtotal', 'Discount', 'Tax', 'Total']
        .map(escCsv)
        .join(','),
    ];

    for (const b of bills) {
      const dt = new Date(b.created_at);
      lines.push(
        [
          b.bill_number,
          dt.toLocaleDateString('en-IN'),
          dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
          b.customer_name,
          b.customer_phone ?? '',
          b.payment_method,
          b.subtotal.toFixed(2),
          b.discount.toFixed(2),
          b.tax.toFixed(2),
          b.total.toFixed(2),
        ]
          .map(escCsv)
          .join(',')
      );
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeShop = shop.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'shop';
    link.href = url;
    link.download = `${safeShop}-${period.fileSlug}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      {/* Period Switcher + Controls + Download / Print */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap p-1 rounded-xl bg-slate-100 border border-slate-200">
            {(
              [
                { id: 'day', label: 'Day Report' },
                { id: 'month', label: 'Monthly Report' },
                { id: 'year', label: 'Yearly Report' },
                { id: 'custom', label: 'Custom Range' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setMode(item.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  mode === item.id
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleDownloadExcel()}
              disabled={loading || downloading || period.invalidRange}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-40 transition-colors"
            >
              <FileSpreadsheet className="w-4 h-4" />
              {downloading ? 'Exporting...' : 'Download Excel'}
            </button>
            <button
              type="button"
              onClick={handleDownloadCsv}
              disabled={loading || period.invalidRange}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 disabled:opacity-40 transition-colors"
            >
              <Download className="w-4 h-4" /> CSV
            </button>
            <button
              type="button"
              onClick={printReport}
              disabled={loading || period.invalidRange}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-40 transition-colors"
            >
              <Printer className="w-4 h-4" /> Print Report
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-3 pt-1 border-t border-slate-100">
          {mode === 'day' && (
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Report date</label>
              <input
                type="date"
                value={date}
                max={todayStr}
                onChange={(e) => setDate(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>
          )}

          {mode === 'month' && (
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Select month</label>
              <input
                type="month"
                value={month}
                max={currentMonthStr}
                onChange={(e) => setMonth(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>
          )}

          {mode === 'year' && (
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Select year</label>
              <select
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          )}

          {mode === 'custom' && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">From date</label>
                <input
                  type="date"
                  value={customStart}
                  max={todayStr}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">To date</label>
                <input
                  type="date"
                  value={customEnd}
                  max={todayStr}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>
            </>
          )}

          <div className="sm:ml-auto flex items-center gap-2 text-xs text-slate-500 py-2">
            <CalendarRange className="w-4 h-4 text-emerald-600" />
            <span>
              Showing <strong className="text-slate-900">{period.title}</strong> · {period.label}
            </span>
          </div>
        </div>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 text-red-600 text-sm">{error}</div>}

      {loading ? (
        <div className="py-16 text-center text-slate-400">Loading report...</div>
      ) : (
        <>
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
                <p className="text-sm text-slate-400 py-4">No sales in this period.</p>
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
                <p className="text-sm text-slate-400 py-4">No items sold in this period.</p>
              ) : (
                <div className="space-y-3">
                  {stats.topItems.slice(0, 8).map((item, i) => {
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
            <div className="p-5 pb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-slate-400" />
                <h2 className="font-semibold text-slate-900">Bills in this period</h2>
              </div>
              <span className="text-xs text-slate-400">{bills.length} total</span>
            </div>
            {bills.length === 0 ? (
              <p className="text-sm text-slate-400 px-5 pb-5">No bills in this period.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-slate-400 text-xs uppercase tracking-wide">
                      <th className="text-left px-5 py-2.5 font-medium">Bill</th>
                      <th className="text-left px-5 py-2.5 font-medium hidden sm:table-cell">Customer</th>
                      <th className="text-left px-5 py-2.5 font-medium hidden md:table-cell">
                        {mode === 'day' ? 'Time' : 'Date & Time'}
                      </th>
                      <th className="text-left px-5 py-2.5 font-medium">Payment</th>
                      <th className="text-right px-5 py-2.5 font-medium">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {bills.map((b) => (
                      <tr key={b.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="px-5 py-2.5 font-medium text-slate-900">{b.bill_number}</td>
                        <td className="px-5 py-2.5 text-slate-600 hidden sm:table-cell">
                          {b.customer_name}
                        </td>
                        <td className="px-5 py-2.5 text-slate-400 hidden md:table-cell">
                          {mode === 'day'
                            ? new Date(b.created_at).toLocaleTimeString('en-IN', {
                                hour: 'numeric',
                                minute: '2-digit',
                              })
                            : new Date(b.created_at).toLocaleString('en-IN', {
                                day: '2-digit',
                                month: 'short',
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
        </>
      )}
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
