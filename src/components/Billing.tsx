import { useMemo, useState } from 'react';
import { Check, Minus, Plus, Printer, Search, ShoppingCart, Trash2, X } from 'lucide-react';
import type { Bill, CartLine, Product } from '@/lib/types';
import { useShop } from '@/lib/shop-context';
import { formatMoney } from '@/lib/shop-context';
import { printReceipt } from '@/lib/print-receipt';
import { checkout, type CheckoutPayload } from '@/lib/db';

interface BillingProps {
  products: Product[];
  onSaleComplete: () => void;
}

export default function Billing({ products, onSaleComplete }: BillingProps) {
  const { shop } = useShop();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [subCategory, setSubCategory] = useState('All');
  const [selectedVariantByGroup, setSelectedVariantByGroup] = useState<Record<string, string>>({});
  const [cart, setCart] = useState<CartLine[]>([]);
  const [discount, setDiscount] = useState('0');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<Bill | null>(null);
  const [error, setError] = useState<string | null>(null);

  const taxRatePct = shop?.tax_rate ?? 5;

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(products.map((p) => p.category))).sort()],
    [products]
  );

  const subCategories = useMemo(() => {
    const scoped =
      category === 'All' ? products : products.filter((p) => p.category === category);
    const list = Array.from(
      new Set(scoped.map((p) => p.sub_category).filter((v): v is string => Boolean(v)))
    ).sort();
    return list.length > 0 ? ['All', ...list] : [];
  }, [products, category]);

  const filtered = useMemo(
    () =>
      products.filter((p) => {
        const matchesCategory = category === 'All' || p.category === category;
        const matchesSubCategory =
          subCategory === 'All' || (p.sub_category ?? '') === subCategory;
        const q = search.trim().toLowerCase();
        const matchesSearch =
          !q ||
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.sub_category ?? '').toLowerCase().includes(q) ||
          (p.unit_label ?? '').toLowerCase().includes(q);
        return matchesCategory && matchesSubCategory && matchesSearch;
      }),
    [products, category, subCategory, search]
  );

  const productGroups = useMemo(() => {
    const SIZE_ORDER = ['xs', 's', 'm', 'l', 'xl', 'xxl', '3xl'];
    const map = new Map<string, { key: string; name: string; category: string; subCategory: string | null; variants: Product[] }>();

    for (const p of filtered) {
      const key = p.unit_label
        ? `${p.name.trim().toLowerCase()}|${p.category.trim().toLowerCase()}|${(p.sub_category ?? '').trim().toLowerCase()}`
        : `single-${p.id}`;
      const existing = map.get(key);
      if (existing) {
        existing.variants.push(p);
      } else {
        map.set(key, {
          key,
          name: p.name,
          category: p.category,
          subCategory: p.sub_category ?? null,
          variants: [p],
        });
      }
    }

    for (const group of map.values()) {
      if (group.variants.length > 1) {
        group.variants.sort((a, b) => {
          const ua = (a.unit_label ?? '').trim().toLowerCase();
          const ub = (b.unit_label ?? '').trim().toLowerCase();
          const ia = SIZE_ORDER.indexOf(ua);
          const ib = SIZE_ORDER.indexOf(ub);
          if (ia !== -1 && ib !== -1) return ia - ib;
          const na = parseFloat(ua);
          const nb = parseFloat(ub);
          if (!isNaN(na) && !isNaN(nb) && na !== nb) return na - nb;
          return ua.localeCompare(ub);
        });
      }
    }

    return Array.from(map.values());
  }, [filtered]);

  const subtotal = cart.reduce((s, l) => s + l.product.price * l.quantity, 0);
  const discountPct = Math.min(Math.max(parseFloat(discount) || 0, 0), 100);
  const discountValue = Math.round(subtotal * (discountPct / 100) * 100) / 100;
  const tax = Math.round((subtotal - discountValue) * (taxRatePct / 100) * 100) / 100;
  const total = Math.round((subtotal - discountValue + tax) * 100) / 100;

  function addToCart(product: Product) {
    setError(null);
    setCart((prev) => {
      const existing = prev.find((l) => l.product.id === product.id);
      if (existing) {
        if (existing.quantity >= product.stock) return prev;
        return prev.map((l) =>
          l.product.id === product.id ? { ...l, quantity: l.quantity + 1 } : l
        );
      }
      if (product.stock <= 0) return prev;
      return [...prev, { product, quantity: 1 }];
    });
  }

  function changeQty(productId: string, delta: number) {
    setCart((prev) =>
      prev
        .map((l) => {
          if (l.product.id !== productId) return l;
          const next = l.quantity + delta;
          if (next > l.product.stock) return l;
          return { ...l, quantity: next };
        })
        .filter((l) => l.quantity > 0)
    );
  }

  function removeLine(productId: string) {
    setCart((prev) => prev.filter((l) => l.product.id !== productId));
  }

  async function handleCheckout() {
    if (cart.length === 0 || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const payload: CheckoutPayload = {
        customerName,
        customerPhone,
        discount: discountValue,
        taxRate: taxRatePct / 100,
        paymentMethod,
      };
      const bill = await checkout(cart, payload);
      setReceipt(bill);
      setCart([]);
      setDiscount('0');
      setCustomerName('');
      setCustomerPhone('');
      setPaymentMethod('Cash');
      onSaleComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  if (receipt) {
    return (
      <div className="flex justify-center py-8">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="bg-emerald-600 p-6 text-center text-white">
            <div className="mx-auto w-14 h-14 rounded-full bg-white/20 flex items-center justify-center mb-3">
              <Check className="w-8 h-8" strokeWidth={3} />
            </div>
            <h2 className="text-xl font-semibold">Sale Complete</h2>
            <p className="text-emerald-100 text-sm mt-1">{receipt.bill_number}</p>
          </div>
          <div className="p-6 space-y-1 text-sm">
            {(shop?.gst_number || shop?.fssai_number) && (
              <>
                <div className="pb-2 space-y-1">
                  {shop?.gst_number && (
                    <div className="flex justify-between text-slate-500">
                      <span>GSTIN</span>
                      <span className="font-mono text-slate-700">{shop.gst_number}</span>
                    </div>
                  )}
                  {shop?.fssai_number && (
                    <div className="flex justify-between text-slate-500">
                      <span>FSSAI</span>
                      <span className="font-mono text-slate-700">{shop.fssai_number}</span>
                    </div>
                  )}
                </div>
                <div className="border-t border-dashed my-2" />
              </>
            )}
            <div className="flex justify-between text-slate-500">
              <span>Date</span>
              <span>{new Date(receipt.created_at).toLocaleString()}</span>
            </div>
            <div className="flex justify-between text-slate-500">
              <span>Customer</span>
              <span>{receipt.customer_name}</span>
            </div>
            {receipt.customer_phone && (
              <div className="flex justify-between text-slate-500">
                <span>Phone</span>
                <span>{receipt.customer_phone}</span>
              </div>
            )}
            <div className="flex justify-between text-slate-500">
              <span>Payment</span>
              <span>{receipt.payment_method}</span>
            </div>
            <div className="border-t border-dashed my-3" />
            {(receipt as { bill_items?: { product_name: string; quantity: number; line_total: number }[] }).bill_items?.map(
              (item, i) => (
                <div key={i} className="flex justify-between">
                  <span>
                    {item.product_name} × {item.quantity}
                  </span>
                  <span>{formatMoney(item.line_total, shop)}</span>
                </div>
              )
            )}
            <div className="border-t border-dashed my-3" />
            <div className="flex justify-between text-slate-500">
              <span>Subtotal</span>
              <span>{formatMoney(receipt.subtotal, shop)}</span>
            </div>
            {receipt.discount > 0 && (
              <div className="flex justify-between text-slate-500">
                <span>Discount</span>
                <span>-{formatMoney(receipt.discount, shop)}</span>
              </div>
            )}
            <div className="flex justify-between text-slate-500">
              <span>Tax ({taxRatePct}%)</span>
              <span>{formatMoney(receipt.tax, shop)}</span>
            </div>
            <div className="flex justify-between text-lg font-semibold text-slate-900 pt-2">
              <span>Total</span>
              <span>{formatMoney(receipt.total, shop)}</span>
            </div>
          </div>
          <div className="p-6 pt-0 flex gap-3">
            <button
              onClick={() =>
                printReceipt({
                  bill: receipt,
                  items: receipt.bill_items ?? [],
                  shop,
                })
              }
              className="flex-1 py-3 rounded-xl bg-emerald-600 text-white font-medium hover:bg-emerald-700 transition-colors inline-flex items-center justify-center gap-2"
            >
              <Printer className="w-4 h-4" /> Print Bill
            </button>
            <button
              onClick={() => setReceipt(null)}
              className="flex-1 py-3 rounded-xl bg-slate-900 text-white font-medium hover:bg-slate-800 transition-colors"
            >
              New Sale
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-6 h-full">
      {/* Product picker */}
      <div className="min-w-0">
        <div className="flex flex-col sm:flex-row gap-3 mb-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name or code..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
            />
          </div>
        </div>
        <div className="flex gap-2 mb-3 overflow-x-auto pb-1">
          {categories.map((c) => (
            <button
              key={c}
              onClick={() => {
                setCategory(c);
                setSubCategory('All');
              }}
              className={`px-4 py-1.5 rounded-full text-sm whitespace-nowrap transition-colors ${category === c
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-400'
                }`}
            >
              {c}
            </button>
          ))}
        </div>

        {subCategories.length > 0 && (
          <div className="flex gap-1.5 mb-4 overflow-x-auto pb-1">
            {subCategories.map((sc) => (
              <button
                key={sc}
                onClick={() => setSubCategory(sc)}
                className={`px-3 py-1 rounded-full text-xs whitespace-nowrap transition-colors ${subCategory === sc
                    ? 'bg-emerald-600 text-white'
                    : 'bg-white border border-slate-200 text-slate-500 hover:border-slate-400'
                  }`}
              >
                {sc}
              </button>
            ))}
          </div>
        )}

        {filtered.length === 0 ? (
          <div className="text-center py-16 text-slate-400">
            <p>
              {products.length === 0
                ? 'No products in your inventory yet. Add products in the Inventory tab to start billing.'
                : 'No products match your search.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
            {productGroups.map((group) => {
              if (group.variants.length === 1) {
                const p = group.variants[0];
                const inCart = cart.find((l) => l.product.id === p.id);
                const out = p.stock <= 0;
                return (
                  <button
                    key={p.id}
                    onClick={() => addToCart(p)}
                    disabled={out}
                    className={`text-left p-4 rounded-2xl border bg-white transition-all ${out
                        ? 'border-slate-200 opacity-50 cursor-not-allowed'
                        : 'border-slate-200 hover:border-slate-900 hover:shadow-md active:scale-[0.98]'
                      } ${inCart ? 'ring-2 ring-emerald-500 border-transparent' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wide">
                        {p.sub_category ? `${p.category} · ${p.sub_category}` : p.category}
                      </span>
                      {inCart && (
                        <span className="w-5 h-5 rounded-full bg-emerald-500 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                          {inCart.quantity}
                        </span>
                      )}
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="font-medium text-sm text-slate-900 leading-snug line-clamp-2">
                        {p.name}
                      </p>
                      {p.unit_label && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-medium shrink-0">
                          {p.unit_label}
                        </span>
                      )}
                    </div>
                    <div className="mt-3 flex items-center justify-between">
                      <span className="font-semibold text-slate-900">
                        {formatMoney(p.price, shop)}
                      </span>
                      <span
                        className={`text-xs ${out
                            ? 'text-red-500 font-medium'
                            : p.stock <= p.low_stock_threshold
                              ? 'text-amber-600 font-medium'
                              : 'text-slate-400'
                          }`}
                      >
                        {out ? 'Out of stock' : `${p.stock} left`}
                      </span>
                    </div>
                  </button>
                );
              }

              const activeId = selectedVariantByGroup[group.key];
              const active =
                group.variants.find((v) => v.id === activeId) ??
                group.variants.find((v) => v.stock > 0) ??
                group.variants[0];
              const totalInCart = group.variants.reduce((sum, v) => {
                const line = cart.find((l) => l.product.id === v.id);
                return sum + (line?.quantity ?? 0);
              }, 0);
              const out = active.stock <= 0;

              return (
                <div
                  key={group.key}
                  className={`p-4 rounded-2xl border bg-white flex flex-col justify-between transition-all ${
                    totalInCart > 0
                      ? 'ring-2 ring-emerald-500 border-transparent'
                      : 'border-slate-200 hover:border-slate-400'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wide">
                        {group.subCategory ? `${group.category} · ${group.subCategory}` : group.category}
                      </span>
                      {totalInCart > 0 && (
                        <span className="w-5 h-5 rounded-full bg-emerald-500 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                          {totalInCart}
                        </span>
                      )}
                    </div>
                    <p className="font-medium text-sm text-slate-900 leading-snug line-clamp-2 mb-2.5">
                      {group.name}
                    </p>
                    <div className="flex flex-wrap gap-1.5 mb-3">
                      {group.variants.map((v) => {
                        const isSelected = v.id === active.id;
                        const vCart = cart.find((l) => l.product.id === v.id)?.quantity ?? 0;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() =>
                              setSelectedVariantByGroup((prev) => ({
                                ...prev,
                                [group.key]: v.id,
                              }))
                            }
                            className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors ${
                              isSelected
                                ? 'bg-slate-900 text-white border-slate-900'
                                : v.stock <= 0
                                  ? 'bg-slate-50 text-slate-300 border-slate-200 line-through'
                                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-400'
                            }`}
                          >
                            {v.unit_label}
                            {vCart > 0 ? ` (${vCart})` : ''}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-sm text-slate-900">
                        {formatMoney(active.price, shop)}
                      </p>
                      <p
                        className={`text-[11px] ${out
                            ? 'text-red-500 font-medium'
                            : active.stock <= active.low_stock_threshold
                              ? 'text-amber-600 font-medium'
                              : 'text-slate-400'
                          }`}
                      >
                        {out ? 'Out of stock' : `${active.stock} left`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => addToCart(active)}
                      disabled={out}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                      + Add
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Cart */}
      <div className="bg-white rounded-2xl border border-slate-200 flex flex-col h-fit lg:sticky lg:top-4 max-h-[calc(100vh-7rem)]">
        <div className="flex items-center gap-2 p-4 border-b border-slate-100">
          <ShoppingCart className="w-5 h-5 text-slate-500" />
          <h2 className="font-semibold text-slate-900">Current Sale</h2>
          {cart.length > 0 && (
            <span className="ml-auto text-sm text-slate-400">
              {cart.reduce((s, l) => s + l.quantity, 0)} items
            </span>
          )}
        </div>

        {cart.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center py-12 text-slate-300">
            <ShoppingCart className="w-12 h-12 mb-3" />
            <p className="text-sm text-slate-400">Tap products to add them</p>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {cart.map((l) => (
              <div key={l.product.id} className="p-4 flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-900 truncate">
                    {l.product.name}
                    {l.product.unit_label ? ` (${l.product.unit_label})` : ''}
                  </p>
                  <p className="text-xs text-slate-400">
                    {formatMoney(l.product.price, shop)} each
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => changeQty(l.product.id, -1)}
                    className="w-7 h-7 rounded-lg border border-slate-200 flex items-center justify-center hover:bg-slate-50"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-7 text-center text-sm font-medium">{l.quantity}</span>
                  <button
                    onClick={() => changeQty(l.product.id, 1)}
                    disabled={l.quantity >= l.product.stock}
                    className="w-7 h-7 rounded-lg border border-slate-200 flex items-center justify-center hover:bg-slate-50 disabled:opacity-30"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span className="text-sm font-semibold w-16 text-right">
                    {formatMoney(l.product.price * l.quantity, shop)}
                  </span>
                  <button
                    onClick={() => removeLine(l.product.id)}
                    className="text-slate-300 hover:text-red-500 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="border-t border-slate-100 p-4 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <input
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Customer name"
              className="px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
            <input
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="Phone (optional)"
              className="px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="relative">
              <input
                value={discount}
                onChange={(e) => {
                  const cleaned = e.target.value.replace(/[^0-9.]/g, '');
                  const num = parseFloat(cleaned);
                  setDiscount(!isNaN(num) && num > 100 ? '100' : cleaned);
                }}
                placeholder="Discount %"
                inputMode="decimal"
                className="w-full pl-3 pr-7 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">
                %
              </span>
            </div>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            >
              <option>Cash</option>
              <option>Card</option>
              <option>UPI</option>
              <option>Other</option>
            </select>
          </div>

          <div className="space-y-1.5 text-sm pt-1">
            <div className="flex justify-between text-slate-500">
              <span>Subtotal</span>
              <span>{formatMoney(subtotal, shop)}</span>
            </div>
            {discountValue > 0 && (
              <div className="flex justify-between text-emerald-600">
                <span>Discount ({discountPct}%)</span>
                <span>-{formatMoney(discountValue, shop)}</span>
              </div>
            )}
            <div className="flex justify-between text-slate-500">
              <span>Tax ({taxRatePct}%)</span>
              <span>{formatMoney(tax, shop)}</span>
            </div>
            <div className="flex justify-between text-lg font-semibold text-slate-900 pt-1">
              <span>Total</span>
              <span>{formatMoney(total, shop)}</span>
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 text-red-600 text-xs">
              <X className="w-4 h-4 shrink-0 mt-0.5" />
              {error}
            </div>
          )}

          <button
            onClick={handleCheckout}
            disabled={cart.length === 0 || submitting}
            className="w-full py-3 rounded-xl bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            {submitting ? 'Processing...' : `Charge ${formatMoney(total, shop)}`}
          </button>
        </div>
      </div>
    </div>
  );
}
