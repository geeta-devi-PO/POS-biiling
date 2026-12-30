import { useEffect, useMemo, useState } from 'react';
import {
  Copy,
  History,
  Printer,
  Search,
  ShoppingBag,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  isLikelyNetworkError,
  mergeWithOfflineBills,
  readCachedBills,
} from '@/lib/offline-pos';
import type { Bill } from '@/lib/types';
import { classifyBillOrderType } from '@/lib/dine-in';
import { printKot, printReceipt } from '@/lib/print-receipt';
import { formatDate } from '@/lib/utils';
import { formatMoney, useShop } from '@/lib/shop-context';

type OrderTypeFilter = 'all' | 'dine-in' | 'pickup';

export default function OrderHistory() {
  const { shop } = useShop();
  const [bills, setBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<OrderTypeFilter>('all');
  const [paymentFilter, setPaymentFilter] = useState<string>('All');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [selected, setSelected] = useState<Bill | null>(null);

  const kotAllowed = Boolean(shop?.kot_enabled);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setBills(mergeWithOfflineBills(shop?.id ? readCachedBills(shop.id) : [], shop?.id));
        setError(null);
        setLoading(false);
        return;
      }
      try {
        const { data, error: err } = await supabase
          .from('bills')
          .select('*, bill_items(*)')
          .order('created_at', { ascending: false })
          .limit(1000);
        if (cancelled) return;
        if (err) {
          if (isLikelyNetworkError(err)) {
            setBills(mergeWithOfflineBills(shop?.id ? readCachedBills(shop.id) : [], shop?.id));
            setError(null);
          } else {
            setError(err.message);
          }
        } else {
          setBills(mergeWithOfflineBills((data ?? []) as Bill[], shop?.id));
          setError(null);
        }
      } catch (caught) {
        if (cancelled) return;
        if (isLikelyNetworkError(caught)) {
          setBills(mergeWithOfflineBills(shop?.id ? readCachedBills(shop.id) : [], shop?.id));
          setError(null);
        } else {
          setError(caught instanceof Error ? caught.message : 'Unable to load order history.');
        }
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [shop?.id]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bills.filter((b) => {
      const orderType = classifyBillOrderType(b);
      if (typeFilter !== 'all' && orderType !== typeFilter) return false;
      if (paymentFilter !== 'All' && b.payment_method !== paymentFilter) return false;
      if (dateFilter) {
        const localDay = new Date(b.created_at);
        const ymd = `${localDay.getFullYear()}-${String(localDay.getMonth() + 1).padStart(2, '0')}-${String(localDay.getDate()).padStart(2, '0')}`;
        if (ymd !== dateFilter) return false;
      }
      if (!q) return true;
      const itemMatch = (b.bill_items ?? []).some((it) =>
        it.product_name.toLowerCase().includes(q)
      );
      return (
        b.bill_number.toLowerCase().includes(q) ||
        b.customer_name.toLowerCase().includes(q) ||
        (b.customer_phone ?? '').toLowerCase().includes(q) ||
        itemMatch
      );
    });
  }, [bills, search, typeFilter, paymentFilter, dateFilter]);

  function handlePrintDuplicate(bill: Bill) {
    printReceipt({
      bill,
      items: bill.bill_items ?? [],
      shop,
      includeKot: false,
      duplicate: true,
    });
  }

  if (loading) {
    return <div className="py-16 text-center text-slate-400">Loading order history...</div>;
  }

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-slate-900 text-emerald-400 flex items-center justify-center">
              <History className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-semibold text-slate-900">Order History &amp; Duplicate Bills</h2>
              <p className="text-xs text-slate-500">
                Search any past order and print a duplicate receipt in one click.
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-medium">
            Showing {filtered.length} of {bills.length} orders
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_auto_auto] gap-2.5 pt-1 border-t border-slate-100">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by bill #, customer, phone, or item..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
          </div>

          <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200 self-start">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'dine-in', label: 'Dine-In' },
                { id: 'pickup', label: 'Pickup' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTypeFilter(tab.id)}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                  typeFilter === tab.id
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter by payment method"
            value={paymentFilter}
            onChange={(e) => setPaymentFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 focus:outline-none"
          >
            <option value="All">All Payments</option>
            <option value="Cash">Cash</option>
            <option value="UPI">UPI</option>
            <option value="Card">Card</option>
            <option value="Other">Other</option>
          </select>

          <div className="flex items-center gap-1.5">
            <input
              type="date"
              aria-label="Filter by date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-700 focus:outline-none"
            />
            {dateFilter && (
              <button
                type="button"
                onClick={() => setDateFilter('')}
                className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-slate-700 hover:bg-slate-50"
                title="Clear date filter"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 text-red-600 text-sm">{error}</div>}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-16 flex flex-col items-center text-slate-300">
            <History className="w-12 h-12 mb-3" />
            <p className="text-sm text-slate-400">
              {bills.length === 0
                ? 'No orders placed yet.'
                : 'No orders match your filters.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-slate-400 text-xs uppercase tracking-wide">
                  <th className="text-left px-5 py-3 font-medium">Bill #</th>
                  <th className="text-left px-5 py-3 font-medium">Type</th>
                  <th className="text-left px-5 py-3 font-medium hidden sm:table-cell">Customer</th>
                  <th className="text-left px-5 py-3 font-medium hidden lg:table-cell">Items</th>
                  <th className="text-left px-5 py-3 font-medium hidden md:table-cell">Date &amp; Time</th>
                  <th className="text-right px-5 py-3 font-medium">Total</th>
                  <th className="text-right px-5 py-3 font-medium">Duplicate Bill</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {filtered.map((bill) => {
                  const billType = classifyBillOrderType(bill);
                  const billItems = bill.bill_items ?? [];
                  const itemsSummary =
                    billItems.length > 0
                      ? billItems
                          .slice(0, 2)
                          .map((it) => `${it.quantity}× ${it.product_name}`)
                          .join(', ') +
                        (billItems.length > 2 ? ` +${billItems.length - 2} more` : '')
                      : '—';

                  return (
                    <tr
                      key={bill.id}
                      onClick={() => setSelected(bill)}
                      className="hover:bg-slate-50/70 cursor-pointer transition-colors"
                    >
                      <td className="px-5 py-3 font-medium text-slate-900">
                        <div>{bill.bill_number}</div>
                        <div className="text-[11px] text-slate-400 font-normal">
                          {bill.payment_method}
                        </div>
                      </td>
                      <td className="px-5 py-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium ${
                            billType === 'dine-in'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {billType === 'dine-in' ? (
                            <UtensilsCrossed className="w-3 h-3" />
                          ) : (
                            <ShoppingBag className="w-3 h-3" />
                          )}
                          {billType === 'dine-in' ? 'Dine-In' : 'Pickup'}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-slate-700 hidden sm:table-cell">
                        <div className="truncate max-w-[180px]">{bill.customer_name}</div>
                        {bill.customer_phone && (
                          <div className="text-[11px] text-slate-400">{bill.customer_phone}</div>
                        )}
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-500 hidden lg:table-cell">
                        <div className="truncate max-w-[240px]">{itemsSummary}</div>
                      </td>
                      <td className="px-5 py-3 text-slate-400 text-xs hidden md:table-cell whitespace-nowrap">
                        {formatDate(bill.created_at)}
                      </td>
                      <td className="px-5 py-3 text-right font-semibold text-slate-900 whitespace-nowrap">
                        {formatMoney(bill.total, shop)}
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handlePrintDuplicate(bill);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-emerald-600 transition-colors"
                        >
                          <Printer className="w-3.5 h-3.5" /> Duplicate
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selected && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex justify-end"
          onClick={() => setSelected(null)}
        >
          <div
            className="w-full max-w-md bg-white h-full shadow-xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-semibold text-slate-900">{selected.bill_number}</h2>
                  <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold uppercase">
                    Duplicate Copy
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">{formatDate(selected.created_at)}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-3 flex-1 overflow-y-auto text-sm">
              <div className="grid grid-cols-2 gap-3 pb-3 border-b border-slate-100">
                <div>
                  <p className="text-xs text-slate-400">Customer / Table</p>
                  <p className="text-slate-900 font-medium">{selected.customer_name}</p>
                  {selected.customer_phone && (
                    <p className="text-xs text-slate-500">{selected.customer_phone}</p>
                  )}
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-400">Payment</p>
                  <p className="text-slate-900 font-medium">{selected.payment_method}</p>
                </div>
              </div>

              <div className="space-y-2">
                {(selected.bill_items ?? []).map((item, i) => (
                  <div key={i} className="flex justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-slate-900 font-medium">{item.product_name}</p>
                      <p className="text-xs text-slate-400">
                        {item.quantity} × {formatMoney(item.unit_price, shop)}
                      </p>
                    </div>
                    <span className="font-medium text-slate-900 shrink-0">
                      {formatMoney(item.line_total, shop)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="border-t border-dashed border-slate-200 pt-3 space-y-1">
                <div className="flex justify-between text-slate-500">
                  <span>Subtotal</span>
                  <span>{formatMoney(selected.subtotal, shop)}</span>
                </div>
                {selected.discount > 0 && (
                  <div className="flex justify-between text-emerald-600">
                    <span>Discount</span>
                    <span>-{formatMoney(selected.discount, shop)}</span>
                  </div>
                )}
                <div className="flex justify-between text-slate-500">
                  <span>Tax</span>
                  <span>{formatMoney(selected.tax, shop)}</span>
                </div>
                <div className="flex justify-between text-base font-semibold text-slate-900 pt-1">
                  <span>Total</span>
                  <span>{formatMoney(selected.total, shop)}</span>
                </div>
              </div>
            </div>

            <div className="p-5 border-t border-slate-100 space-y-2">
              <button
                type="button"
                onClick={() => handlePrintDuplicate(selected)}
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-colors inline-flex items-center justify-center gap-2"
              >
                <Copy className="w-4 h-4" /> Print Duplicate Bill (POS 80mm)
              </button>
              {kotAllowed && (
                <button
                  type="button"
                  onClick={() =>
                    printKot({
                      bill: selected,
                      items: selected.bill_items ?? [],
                      shop,
                      kotNote: selected.customer_name,
                    })
                  }
                  className="w-full py-2.5 px-4 rounded-xl bg-amber-500 text-slate-950 text-sm font-semibold hover:bg-amber-600 transition-colors inline-flex items-center justify-center gap-2"
                >
                  <UtensilsCrossed className="w-4 h-4" /> Reprint KOT
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

