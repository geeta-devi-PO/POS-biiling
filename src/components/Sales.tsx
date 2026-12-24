import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Printer, Receipt, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Bill, BillItem } from '@/lib/types';
import { printReceipt } from '@/lib/print-receipt';
import { formatDate } from '@/lib/utils';
import { formatMoney, useShop } from '@/lib/shop-context';

export default function Sales() {
  const { shop } = useShop();
  const [bills, setBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Bill | null>(null);
  const [items, setItems] = useState<BillItem[]>([]);
  const [loadingItems, setLoadingItems] = useState(false);

  useEffect(() => {
    (async () => {
      const { data, error: err } = await supabase
        .from('bills')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);
      if (err) setError(err.message);
      else {
        setBills((data ?? []) as Bill[]);
        setError(null);
      }
      setLoading(false);
    })();
  }, []);

  async function openBill(bill: Bill) {
    setSelected(bill);
    setLoadingItems(true);
    const { data, error: err } = await supabase
      .from('bill_items')
      .select('*')
      .eq('bill_id', bill.id);
    if (err) {
      setItems([]);
    } else {
      setItems((data ?? []) as BillItem[]);
    }
    setLoadingItems(false);
  }

  const summary = useMemo(() => {
    const today = new Date().toDateString();
    const todaysBills = bills.filter(
      (b) => new Date(b.created_at).toDateString() === today
    );
    const totalSales = bills.reduce((s, b) => s + b.total, 0);
    return {
      todayCount: todaysBills.length,
      todayTotal: todaysBills.reduce((s, b) => s + b.total, 0),
      allTotal: totalSales,
    };
  }, [bills]);

  if (loading) {
    return <div className="py-16 text-center text-slate-400">Loading sales...</div>;
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-xs text-slate-400">Sales today</p>
          <p className="text-xl font-semibold text-slate-900">{formatMoney(summary.todayTotal, shop)}</p>
          <p className="text-xs text-slate-400 mt-0.5">{summary.todayCount} bills</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-xs text-slate-400">All-time revenue</p>
          <p className="text-xl font-semibold text-slate-900">{formatMoney(summary.allTotal, shop)}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <p className="text-xs text-slate-400">Total bills</p>
          <p className="text-xl font-semibold text-slate-900">{bills.length}</p>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        {bills.length === 0 ? (
          <div className="py-16 flex flex-col items-center text-slate-300">
            <Receipt className="w-12 h-12 mb-3" />
            <p className="text-sm text-slate-400">No sales yet. Complete a sale in Billing.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-slate-400 text-xs uppercase tracking-wide">
                  <th className="text-left px-5 py-3 font-medium">Bill</th>
                  <th className="text-left px-5 py-3 font-medium hidden sm:table-cell">Customer</th>
                  <th className="text-left px-5 py-3 font-medium hidden md:table-cell">Date</th>
                  <th className="text-left px-5 py-3 font-medium">Payment</th>
                  <th className="text-right px-5 py-3 font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {bills.map((b) => (
                  <tr
                    key={b.id}
                    onClick={() => openBill(b)}
                    className="hover:bg-slate-50/60 cursor-pointer transition-colors"
                  >
                    <td className="px-5 py-3 font-medium text-slate-900">{b.bill_number}</td>
                    <td className="px-5 py-3 text-slate-600 hidden sm:table-cell">
                      {b.customer_name}
                    </td>
                    <td className="px-5 py-3 text-slate-400 hidden md:table-cell">
                      {formatDate(b.created_at)}
                    </td>
                    <td className="px-5 py-3">
                      <span className="inline-block px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs">
                        {b.payment_method}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right font-semibold text-slate-900 flex items-center justify-end gap-1">
                      {formatMoney(b.total, shop)}
                      <ChevronDown className="w-3.5 h-3.5 text-slate-300" />
                    </td>
                  </tr>
                ))}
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
                <h2 className="font-semibold text-slate-900">{selected.bill_number}</h2>
                <p className="text-xs text-slate-400">{formatDate(selected.created_at)}</p>
              </div>
              <button
                onClick={() => setSelected(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3 flex-1 overflow-y-auto">
              {(shop?.gst_number || shop?.fssai_number) && (
                <div className="grid grid-cols-2 gap-3 text-sm pb-3 border-b border-slate-100">
                  {shop?.gst_number && (
                    <div>
                      <p className="text-xs text-slate-400">GSTIN</p>
                      <p className="text-slate-900 font-mono text-xs mt-0.5">{shop.gst_number}</p>
                    </div>
                  )}
                  {shop?.fssai_number && (
                    <div>
                      <p className="text-xs text-slate-400">FSSAI</p>
                      <p className="text-slate-900 font-mono text-xs mt-0.5">{shop.fssai_number}</p>
                    </div>
                  )}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-xs text-slate-400">Customer</p>
                  <p className="text-slate-900">{selected.customer_name}</p>
                  {selected.customer_phone && (
                    <p className="text-xs text-slate-500 mt-0.5">{selected.customer_phone}</p>
                  )}
                </div>
                <div>
                  <p className="text-xs text-slate-400">Payment</p>
                  <p className="text-slate-900">{selected.payment_method}</p>
                </div>
              </div>
              {loadingItems ? (
                <p className="text-sm text-slate-400 py-6 text-center">Loading items...</p>
              ) : (
                <div className="space-y-2 pt-2">
                  {items.map((item) => (
                    <div key={item.id} className="flex justify-between gap-2 text-sm">
                      <div className="min-w-0">
                        <p className="text-slate-700">{item.product_name}</p>
                        <p className="text-xs text-slate-400">
                          {item.quantity} × {formatMoney(item.unit_price, shop)}
                        </p>
                      </div>
                      <span className="text-slate-900 shrink-0">
                        {formatMoney(item.line_total, shop)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="border-t border-slate-100 p-5 space-y-1.5 text-sm">
              <div className="flex justify-between text-slate-500">
                <span>Total Price</span>
                <span>{formatMoney(selected.subtotal, shop)}</span>
              </div>
              {selected.discount > 0 && (
                <>
                  <div className="flex justify-between text-emerald-600">
                    <span>Discount</span>
                    <span>-{formatMoney(selected.discount, shop)}</span>
                  </div>
                  <div className="flex justify-between text-slate-700 font-medium">
                    <span>Offer Price</span>
                    <span>{formatMoney(Math.max(selected.subtotal - selected.discount, 0), shop)}</span>
                  </div>
                </>
              )}
              <div className="flex justify-between text-slate-500">
                <span>Tax</span>
                <span>{formatMoney(selected.tax, shop)}</span>
              </div>
              <div className="flex justify-between text-lg font-semibold text-slate-900 pt-1">
                <span>Total</span>
                <span>{formatMoney(selected.total, shop)}</span>
              </div>
              <button
                onClick={() => printReceipt({ bill: selected, items, shop })}
                disabled={loadingItems}
                className="w-full mt-2 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2"
              >
                <Printer className="w-4 h-4" /> Print Bill
              </button>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-lg bg-red-50 text-red-600 text-sm">{error}</div>
      )}
    </div>
  );
}
