import { type FormEvent, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  FileCheck2,
  FileText,
  Printer,
  Receipt,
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
import type { Bill, BillItem } from '@/lib/types';
import {
  printA4Bill,
  printGstInvoice,
  printKot,
  printReceipt,
} from '@/lib/print-receipt';
import { formatDate } from '@/lib/utils';
import { formatMoney, useShop } from '@/lib/shop-context';
import { classifyBillOrderType } from '@/lib/dine-in';
import RevenuePasswordGate from '@/components/RevenuePasswordGate';

type SalesOrderFilter = 'all' | 'dine-in' | 'pickup';

export default function Sales() {
  return (
    <RevenuePasswordGate
      title="Sales & Revenue Protected"
      description="Enter your password to view daily sales, total revenue, and itemized sales totals."
    >
      <SalesContent />
    </RevenuePasswordGate>
  );
}

function SalesContent() {
  const { shop } = useShop();
  const [bills, setBills] = useState<Bill[]>([]);
  const [orderFilter, setOrderFilter] = useState<SalesOrderFilter>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Bill | null>(null);
  const [items, setItems] = useState<BillItem[]>([]);
  const [loadingItems, setLoadingItems] = useState(false);
  const kotAllowed = Boolean(shop?.kot_enabled);
  const [includeKot, setIncludeKot] = useState<boolean>(kotAllowed);

  useEffect(() => {
    setIncludeKot(Boolean(shop?.kot_enabled));
  }, [shop?.kot_enabled]);

  const gstDialogRef = useRef<HTMLDialogElement | null>(null);
  const gstTitleId = useId();
  const fieldPrefix = useId();
  const [gstSupplyType, setGstSupplyType] = useState<'intra' | 'inter'>('intra');
  const [buyerName, setBuyerName] = useState('');
  const [buyerGstin, setBuyerGstin] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [buyerAddress, setBuyerAddress] = useState('');
  const [placeOfSupply, setPlaceOfSupply] = useState('');
  const [hsnCode, setHsnCode] = useState('');
  const [auditNote, setAuditNote] = useState('');

  function openGstDialog(bill: Bill) {
    setGstSupplyType('intra');
    setBuyerName(bill.customer_name || 'Walk-in Customer');
    setBuyerGstin('');
    setBuyerPhone(bill.customer_phone ?? '');
    setBuyerAddress('');
    setPlaceOfSupply('');
    setHsnCode('');
    setAuditNote('');
    gstDialogRef.current?.showModal();
  }

  function closeGstDialog() {
    gstDialogRef.current?.close();
  }

  function handleGenerateGstBill(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selected) return;
    printGstInvoice({
      bill: selected,
      items,
      shop,
      supplyType: gstSupplyType,
      buyerName,
      buyerGstin: buyerGstin.trim().toUpperCase(),
      buyerPhone,
      buyerAddress,
      placeOfSupply,
      hsnCode,
      auditNote,
    });
    closeGstDialog();
  }

  useEffect(() => {
    (async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setBills(mergeWithOfflineBills(shop?.id ? readCachedBills(shop.id) : [], shop?.id));
        setError(null);
        setLoading(false);
        return;
      }
      try {
        const { data, error: err } = await supabase
          .from('bills')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(200);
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
        if (isLikelyNetworkError(caught)) {
          setBills(mergeWithOfflineBills(shop?.id ? readCachedBills(shop.id) : [], shop?.id));
          setError(null);
        } else {
          setError(caught instanceof Error ? caught.message : 'Unable to load sales.');
        }
      }
      setLoading(false);
    })();
  }, [shop?.id]);

  async function openBill(bill: Bill) {
    setSelected(bill);
    if (bill.id.startsWith('offline-') || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      setItems(bill.bill_items ?? []);
      setLoadingItems(false);
      return;
    }
    setLoadingItems(true);
    try {
      const { data, error: err } = await supabase
        .from('bill_items')
        .select('*')
        .eq('bill_id', bill.id);
      if (err) {
        setItems(bill.bill_items ?? []);
      } else {
        setItems((data ?? []) as BillItem[]);
      }
    } catch {
      setItems(bill.bill_items ?? []);
    }
    setLoadingItems(false);
  }

    const { dineInBills, pickupBills, visibleBills, summary } = useMemo(() => {
      const dineIn = bills.filter((b) => classifyBillOrderType(b) === 'dine-in');
      const pickup = bills.filter((b) => classifyBillOrderType(b) === 'pickup');
      const scoped =
        orderFilter === 'dine-in' ? dineIn : orderFilter === 'pickup' ? pickup : bills;

      const today = new Date().toDateString();
    const todaysBills = scoped.filter(
        (b) => new Date(b.created_at).toDateString() === today
      );
      const totalSales = scoped.reduce((s, b) => s + b.total, 0);
      return {
        dineInBills: dineIn,
        pickupBills: pickup,
        visibleBills: scoped,
        summary: {
          todayCount: todaysBills.length,
          todayTotal: todaysBills.reduce((s, b) => s + b.total, 0),
          allTotal: totalSales,
          dineInTotal: dineIn.reduce((s, b) => s + b.total, 0),
          pickupTotal: pickup.reduce((s, b) => s + b.total, 0),
        },
      };
  }, [bills, orderFilter]);

  if (loading) {
    return <div className="py-16 text-center text-slate-400">Loading sales...</div>;
  }

  return (
    <div className="space-y-5">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <p className="text-xs text-slate-400">Sales today</p>
            <p className="text-xl font-semibold text-slate-900">{formatMoney(summary.todayTotal, shop)}</p>
            <p className="text-xs text-slate-400 mt-0.5">{summary.todayCount} bills</p>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <p className="text-xs text-slate-400">
              {orderFilter === 'dine-in'
                ? 'Dine-In revenue'
                : orderFilter === 'pickup'
                  ? 'Pickup revenue'
                  : 'All-time revenue'}
            </p>
            <p className="text-xl font-semibold text-slate-900">{formatMoney(summary.allTotal, shop)}</p>
            <p className="text-xs text-slate-400 mt-0.5">{visibleBills.length} bills</p>
          </div>
            <button
              type="button"
              onClick={() => setOrderFilter(orderFilter === 'dine-in' ? 'all' : 'dine-in')}
              className={`text-left rounded-2xl border p-4 transition-colors ${orderFilter === 'dine-in'
                  ? 'bg-slate-900 text-white border-emerald-500'
                  : 'bg-white border-slate-200 hover:border-emerald-400'
                }`}
            >
              <div className="flex items-center justify-between">
                <p className={`text-xs ${orderFilter === 'dine-in' ? 'text-emerald-300' : 'text-slate-400'}`}>
                  Dine-In bills
                </p>
                <UtensilsCrossed className={`w-4 h-4 ${orderFilter === 'dine-in' ? 'text-emerald-400' : 'text-emerald-600'}`} />
              </div>
              <p className={`text-xl font-semibold mt-0.5 ${orderFilter === 'dine-in' ? 'text-white' : 'text-slate-900'}`}>
                {formatMoney(summary.dineInTotal, shop)}
              </p>
              <p className={`text-xs mt-0.5 ${orderFilter === 'dine-in' ? 'text-slate-300' : 'text-slate-400'}`}>
                {dineInBills.length} bills
              </p>
            </button>
            <button
              type="button"
              onClick={() => setOrderFilter(orderFilter === 'pickup' ? 'all' : 'pickup')}
              className={`text-left rounded-2xl border p-4 transition-colors ${orderFilter === 'pickup'
                  ? 'bg-slate-900 text-white border-emerald-500'
                  : 'bg-white border-slate-200 hover:border-slate-400'
                }`}
            >
              <div className="flex items-center justify-between">
                <p className={`text-xs ${orderFilter === 'pickup' ? 'text-emerald-300' : 'text-slate-400'}`}>
                  Pickup bills
                </p>
                <ShoppingBag className={`w-4 h-4 ${orderFilter === 'pickup' ? 'text-emerald-400' : 'text-slate-500'}`} />
              </div>
              <p className={`text-xl font-semibold mt-0.5 ${orderFilter === 'pickup' ? 'text-white' : 'text-slate-900'}`}>
                {formatMoney(summary.pickupTotal, shop)}
              </p>
              <p className={`text-xs mt-0.5 ${orderFilter === 'pickup' ? 'text-slate-300' : 'text-slate-400'}`}>
                {pickupBills.length} bills
              </p>
            </button>
          </div>

          {/* Separate All / Dine-In / Pickup Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex p-1 rounded-xl bg-white border border-slate-200">
              <button
                type="button"
                onClick={() => setOrderFilter('all')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${orderFilter === 'all'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                  }`}
              >
                All Bills ({bills.length})
              </button>
              <button
                type="button"
                onClick={() => setOrderFilter('dine-in')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${orderFilter === 'dine-in'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                  }`}
              >
                <UtensilsCrossed className="w-3.5 h-3.5" />
                Dine-In ({dineInBills.length})
              </button>
              <button
                type="button"
                onClick={() => setOrderFilter('pickup')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${orderFilter === 'pickup'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                  }`}
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                Pickup ({pickupBills.length})
              </button>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              {
                visibleBills.length === 0 ? (
                  <div className="py-16 flex flex-col items-center text-slate-300">
                    <Receipt className="w-12 h-12 mb-3" />
                    <p className="text-sm text-slate-400">
                      {bills.length === 0
                        ? 'No sales yet. Complete a sale in Billing.'
                        : `No ${orderFilter === 'dine-in' ? 'Dine-In' : 'Pickup'} bills recorded yet.`}
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-100 text-slate-400 text-xs uppercase tracking-wide">
                          <th className="text-left px-5 py-3 font-medium">Bill</th>
                          <th className="text-left px-5 py-3 font-medium">Type</th>
                          <th className="text-left px-5 py-3 font-medium hidden sm:table-cell">Customer</th>
                          <th className="text-left px-5 py-3 font-medium hidden md:table-cell">Date</th>
                          <th className="text-left px-5 py-3 font-medium">Payment</th>
                          <th className="text-right px-5 py-3 font-medium">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {visibleBills.map((b) => {
                          const billType = classifyBillOrderType(b);
                          return (
                            <tr
                              key={b.id}
                              onClick={() => openBill(b)}
                              className="hover:bg-slate-50/60 cursor-pointer transition-colors"
                            >
                              <td className="px-5 py-3 font-medium text-slate-900">{b.bill_number}</td>
                              <td className="px-5 py-3">
                                <span
                                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium ${billType === 'dine-in'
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
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )
              }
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
                  {kotAllowed && (
                    <label className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 cursor-pointer select-none">
                      <span className="inline-flex items-center gap-2 text-xs font-semibold text-amber-900">
                        <UtensilsCrossed className="w-3.5 h-3.5 text-amber-700" />
                        Include KOT with POS Bill
                      </span>
                      <input
                        type="checkbox"
                        checked={includeKot}
                        onChange={(e) => setIncludeKot(e.target.checked)}
                        className="h-4 w-4 accent-emerald-600 rounded"
                      />
                    </label>
                  )}
                  <div className={kotAllowed ? 'grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2' : 'mt-2'}>
                    <button
                      type="button"
                      onClick={() =>
                        printReceipt({
                          bill: selected,
                          items,
                          shop,
                          includeKot: kotAllowed && includeKot,
                        })
                      }
                      disabled={loadingItems}
                      className="w-full py-2.5 px-3 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2"
                    >
                      <Printer className="w-4 h-4" />
                      {kotAllowed && includeKot ? 'POS + KOT Print' : 'POS Print'}
                    </button>
                    {kotAllowed && (
                      <button
                        type="button"
                        onClick={() => printKot({ bill: selected, items, shop })}
                        disabled={loadingItems}
                        className="w-full py-2.5 px-3 rounded-xl bg-amber-500 text-slate-950 text-sm font-semibold hover:bg-amber-600 disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2"
                      >
                        <UtensilsCrossed className="w-4 h-4" /> KOT Only
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => printA4Bill({ bill: selected, items, shop })}
                    disabled={loadingItems}
                    className="w-full mt-2 py-2.5 px-3 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm font-medium hover:bg-slate-50 disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2"
                  >
                    <FileText className="w-4 h-4 text-emerald-600" /> A4 Bill Print
                  </button>
                  <button
                    type="button"
                    onClick={() => openGstDialog(selected)}
                    disabled={loadingItems}
                    className="w-full mt-2 py-2.5 px-3 rounded-xl bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2"
                  >
                    <FileCheck2 className="w-4 h-4" /> GST Bill (CA Audit)
                  </button>
                </div>
              </div>
            </div>
          )}

          <dialog
            ref={gstDialogRef}
            aria-labelledby={gstTitleId}
            {...({ closedby: 'any' } as Record<string, string>)}
            className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl backdrop:bg-slate-950/60"
          >
            {selected && (
              <form onSubmit={handleGenerateGstBill} className="flex flex-col max-h-[90vh]">
                <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-gradient-to-r from-slate-950 via-slate-900 to-emerald-950 text-white rounded-t-2xl">
                  <div>
                    <h1 id={gstTitleId} className="text-base font-semibold">
                      Generate GST Tax Invoice (CA Audit)
                    </h1>
                    <p className="text-xs text-slate-300 mt-0.5">
                      Bill {selected.bill_number} &middot; Total {formatMoney(selected.total, shop)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={closeGstDialog}
                    aria-label="Close GST bill dialog"
                    className="p-1.5 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="p-5 space-y-4 overflow-y-auto">
                  {!shop?.gst_number && (
                    <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        Your shop GSTIN is not set yet. You can still generate this GST audit invoice now, and add your GSTIN under <strong>Settings &rarr; Tax &amp; License Registrations</strong> for future invoices.
                      </span>
                    </div>
                  )}

                  <fieldset className="space-y-2">
                    <legend className="block text-xs font-medium text-slate-600">
                      GST Supply Type
                    </legend>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <label
                        htmlFor={`${fieldPrefix}-intra`}
                        className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${gstSupplyType === 'intra'
                            ? 'border-emerald-500 bg-emerald-50/70 text-slate-900 font-medium'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                          }`}
                      >
                        <input
                          id={`${fieldPrefix}-intra`}
                          type="radio"
                          name="gst_supply_type"
                          value="intra"
                          checked={gstSupplyType === 'intra'}
                          onChange={() => setGstSupplyType('intra')}
                          className="accent-emerald-600"
                        />
                        <span>Intra-State (CGST + SGST)</span>
                      </label>
                      <label
                        htmlFor={`${fieldPrefix}-inter`}
                        className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${gstSupplyType === 'inter'
                            ? 'border-emerald-500 bg-emerald-50/70 text-slate-900 font-medium'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                          }`}
                      >
                        <input
                          id={`${fieldPrefix}-inter`}
                          type="radio"
                          name="gst_supply_type"
                          value="inter"
                          checked={gstSupplyType === 'inter'}
                          onChange={() => setGstSupplyType('inter')}
                          className="accent-emerald-600"
                        />
                        <span>Inter-State (IGST)</span>
                      </label>
                    </div>
                  </fieldset>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor={`${fieldPrefix}-buyer-name`}
                        className="block text-xs font-medium text-slate-500 mb-1"
                      >
                        Buyer / Party Name
                      </label>
                      <input
                        id={`${fieldPrefix}-buyer-name`}
                        name="buyer_name"
                        type="text"
                        required
                        value={buyerName}
                        onChange={(e) => setBuyerName(e.target.value)}
                        placeholder="Party or customer name"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`${fieldPrefix}-buyer-gstin`}
                        className="block text-xs font-medium text-slate-500 mb-1"
                      >
                        Buyer GSTIN (optional, for B2B audit)
                      </label>
                      <input
                        id={`${fieldPrefix}-buyer-gstin`}
                        name="buyer_gstin"
                        type="text"
                        maxLength={15}
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        value={buyerGstin}
                        onChange={(e) => setBuyerGstin(e.target.value.toUpperCase())}
                        placeholder="e.g. 27ABCDE1234F1Z5"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor={`${fieldPrefix}-buyer-phone`}
                        className="block text-xs font-medium text-slate-500 mb-1"
                      >
                        Buyer Mobile (optional)
                      </label>
                      <input
                        id={`${fieldPrefix}-buyer-phone`}
                        name="buyer_phone"
                        type="tel"
                        inputMode="tel"
                        value={buyerPhone}
                        onChange={(e) => setBuyerPhone(e.target.value)}
                        placeholder="e.g. +91 98765 43210"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`${fieldPrefix}-pos`}
                        className="block text-xs font-medium text-slate-500 mb-1"
                      >
                        Place of Supply / State (optional)
                      </label>
                      <input
                        id={`${fieldPrefix}-pos`}
                        name="place_of_supply"
                        type="text"
                        value={placeOfSupply}
                        onChange={(e) => setPlaceOfSupply(e.target.value)}
                        placeholder="e.g. Maharashtra (27)"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor={`${fieldPrefix}-hsn`}
                        className="block text-xs font-medium text-slate-500 mb-1"
                      >
                        HSN / SAC Code (optional)
                      </label>
                      <input
                        id={`${fieldPrefix}-hsn`}
                        name="hsn_code"
                        type="text"
                        inputMode="numeric"
                        autoCorrect="off"
                        spellCheck={false}
                        value={hsnCode}
                        onChange={(e) => setHsnCode(e.target.value)}
                        placeholder="e.g. 6205 or 9963"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`${fieldPrefix}-audit-note`}
                        className="block text-xs font-medium text-slate-500 mb-1"
                      >
                        CA Audit Note / Remarks (optional)
                      </label>
                      <input
                        id={`${fieldPrefix}-audit-note`}
                        name="audit_note"
                        type="text"
                        value={auditNote}
                        onChange={(e) => setAuditNote(e.target.value)}
                        placeholder="e.g. FY 2026-27 Q3 Filing"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor={`${fieldPrefix}-buyer-address`}
                      className="block text-xs font-medium text-slate-500 mb-1"
                    >
                      Buyer Address (optional)
                    </label>
                    <textarea
                      id={`${fieldPrefix}-buyer-address`}
                      name="buyer_address"
                      rows={2}
                      value={buyerAddress}
                      onChange={(e) => setBuyerAddress(e.target.value)}
                      placeholder="Billing address for B2B / audit record"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                    />
                  </div>

                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs space-y-1.5">
                    <div className="flex justify-between text-slate-600">
                      <span>Taxable Value (after discount)</span>
                      <span className="font-medium text-slate-900">
                        {formatMoney(Math.max(selected.subtotal - selected.discount, 0), shop)}
                      </span>
                    </div>
                    {gstSupplyType === 'intra' ? (
                      <>
                        <div className="flex justify-between text-slate-600">
                          <span>CGST (50% of GST)</span>
                          <span className="font-medium text-slate-900">
                            {formatMoney(Math.round((selected.tax / 2) * 100) / 100, shop)}
                          </span>
                        </div>
                        <div className="flex justify-between text-slate-600">
                          <span>SGST (50% of GST)</span>
                          <span className="font-medium text-slate-900">
                            {formatMoney(
                              Math.round((selected.tax - Math.round((selected.tax / 2) * 100) / 100) * 100) / 100,
                              shop
                            )}
                          </span>
                        </div>
                      </>
                    ) : (
                      <div className="flex justify-between text-slate-600">
                        <span>IGST (100% of GST)</span>
                        <span className="font-medium text-slate-900">
                          {formatMoney(selected.tax, shop)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between font-semibold text-slate-900 pt-1 border-t border-slate-200">
                      <span>Reconciled Invoice Total</span>
                      <span>{formatMoney(selected.total, shop)}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2.5 px-5 py-4 border-t border-slate-100 bg-slate-50/60 rounded-b-2xl">
                  <button
                    type="button"
                    onClick={closeGstDialog}
                    className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-600 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
                  >
                    <FileCheck2 className="w-4 h-4" />
                    Generate &amp; Print / Save PDF
                  </button>
                </div>
              </form>
            )}
          </dialog>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 text-red-600 text-sm">{error}</div>
          )}
        </div>
        );
}
