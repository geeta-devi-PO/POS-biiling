import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  LayoutGrid,
  Package,
  Receipt,
  Settings as SettingsIcon,
  ShoppingBag,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import type { Bill, DineInOrder, Product } from '@/lib/types';
import { formatMoney, useShop } from '@/lib/shop-context';
import { normalizeShopType } from '@/lib/shop-presets';
import {
  classifyBillOrderType,
  getDineInTableLabels,
  loadOpenTableOrders,
} from '@/lib/dine-in';

interface DashboardProps {
  products: Product[];
  bills: Bill[];
  onOpenBilling?: (tableLabel?: string) => void;
  onOpenSettings?: () => void;
}

function formatElapsedTime(iso: string): string {
  const diffMs = Math.max(0, Date.now() - new Date(iso).getTime());
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

export default function Dashboard({
  products,
  bills,
  onOpenBilling,
  onOpenSettings,
}: DashboardProps) {
  const { shop } = useShop();
  const isRestaurant = normalizeShopType(shop?.shop_type) === 'restaurant';
  const dineInEnabled = isRestaurant && Boolean(shop?.dine_in_enabled);
  const tableLabels = useMemo(
    () => getDineInTableLabels(shop?.dine_in_tables),
    [shop?.dine_in_tables]
  );
  const [openTableOrders, setOpenTableOrders] = useState<DineInOrder[]>([]);
  const [billsTab, setBillsTab] = useState<'ongoing' | 'recent'>(() =>
    isRestaurant && shop?.dine_in_enabled ? 'ongoing' : 'recent'
  );

  useEffect(() => {
    if (!isRestaurant || !dineInEnabled) {
      setBillsTab('recent');
    }
  }, [isRestaurant, dineInEnabled]);

  useEffect(() => {
    if (!dineInEnabled || !shop?.id) {
      setOpenTableOrders([]);
      return;
    }
    let cancelled = false;
    void loadOpenTableOrders(shop.id).then((orders) => {
      if (!cancelled) setOpenTableOrders(orders);
    });
    return () => {
      cancelled = true;
    };
  }, [dineInEnabled, shop?.id]);

  const orderByTable = useMemo(() => {
    const map = new Map<string, DineInOrder>();
    for (const order of openTableOrders) {
      map.set(order.table_label, order);
    }
    return map;
  }, [openTableOrders]);

  const stats = useMemo(() => {
    const today = new Date().toDateString();
    const todaysBills = bills.filter(
      (b) => new Date(b.created_at).toDateString() === today
    );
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
      todayCount: todaysBills.length,
      billCount: bills.length,
      topItems,
      lowStock,
      recentBills,
    };
  }, [products, bills]);

  return (
    <div className="space-y-5">
      <div
        className={`grid gap-3 ${isRestaurant ? 'grid-cols-2 lg:grid-cols-4' : 'grid-cols-1 sm:grid-cols-3'
          }`}
      >
        {isRestaurant && (
          <StatCard
            label="Occupied tables"
            value={
              dineInEnabled
                ? `${openTableOrders.length} / ${tableLabels.length}`
                : 'Off'
            }
            sub={dineInEnabled ? `${openTableOrders.length} ongoing` : 'Dine-In disabled'}
            icon={<LayoutGrid className="w-5 h-5" />}
            tone="hero"
          />
        )}
        <StatCard
          label="Orders today"
          value={String(stats.todayCount)}
          sub={`${stats.billCount} total bills`}
          icon={<Receipt className="w-5 h-5" />}
          tone={isRestaurant ? 'emerald' : 'hero'}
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

      {/* Dine-In Tables View & Occupied Tables (Restaurant shops only) */}
      {isRestaurant && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-slate-900 text-emerald-400 flex items-center justify-center">
                <LayoutGrid className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-semibold text-slate-900">Tables View &amp; Occupied Tables</h2>
                <p className="text-xs text-slate-500">
                  {dineInEnabled
                    ? 'Click any table to open it directly in Billing.'
                    : 'Enable Dine-In Table Management in Settings or jump straight to Billing.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {dineInEnabled && (
                <>
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold">
                    Occupied: {openTableOrders.length}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-medium">
                    Vacant: {Math.max(0, tableLabels.length - openTableOrders.length)}
                  </span>
                </>
              )}
              <button
                type="button"
                onClick={() => onOpenBilling?.()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors"
              >
                Open Billing <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {dineInEnabled ? (
            <div className="space-y-4">
              {openTableOrders.length > 0 && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Currently Occupied ({openTableOrders.length})
                    </span>
                    <span className="text-xs text-slate-500">Click to add items or settle</span>
                  </div>
                  <div className="flex flex-wrap gap-2.5">
                    {openTableOrders.map((order) => {
                      const orderTotal = order.items.reduce(
                        (sum, item) => sum + item.price * item.quantity,
                        0
                      );
                      const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
                      return (
                        <button
                          key={order.id}
                          type="button"
                          onClick={() => onOpenBilling?.(order.table_label)}
                          className="text-left px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-slate-950 via-slate-900 to-emerald-950 text-white border border-emerald-500/40 hover:border-emerald-400 shadow-sm transition-all flex items-center gap-3"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold text-white">
                                {order.table_label}
                              </span>
                              <span className="text-[11px] text-emerald-300 font-semibold">
                                {formatMoney(orderTotal, shop)}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-300 flex items-center gap-2 mt-0.5">
                              <span>{order.guest_count} guests</span>
                              <span>·</span>
                              <span>{itemCount} items</span>
                              <span>·</span>
                              <span>{formatElapsedTime(order.created_at)}</span>
                            </div>
                          </div>
                          <ArrowRight className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4">
                  {tableLabels.map((label) => {
                    const order = orderByTable.get(label);
                    const itemCount =
                      order?.items.reduce((s, item) => s + (item.quantity || 0), 0) ?? 0;
                    const orderSubtotal =
                      order?.items.reduce((s, item) => s + item.price * item.quantity, 0) ?? 0;

                    return (
                      <button
                        key={label}
                        type="button"
                        onClick={() => onOpenBilling?.(label)}
                    className={`aspect-square min-h-[150px] text-left rounded-2xl border p-4 transition-all duration-200 flex flex-col justify-between shadow-md hover:shadow-xl hover:-translate-y-0.5 ${order
                          ? 'bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 text-white border-emerald-500/60 hover:border-emerald-400 shadow-slate-900/20'
                          : 'bg-white text-slate-900 border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/20 shadow-slate-200/80'
                          }`}
                      >
                          <div className="flex items-center justify-between gap-2 w-full">
                            <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide ${order
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                                : 'bg-slate-100 text-slate-500'
                                }`}
                            >
                              {order ? 'Occupied' : 'Vacant'}
                            </span>
                            {order && (
                              <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                                <Clock className="w-3 h-3" />
                                {formatElapsedTime(order.created_at)}
                              </span>
                            )}
                          </div>

                          <div className="my-auto py-1">
                            <p className="text-lg font-bold tracking-tight truncate">{label}</p>
                            {order ? (
                              <p className="text-sm font-bold text-emerald-300 mt-0.5">
                                {formatMoney(orderSubtotal, shop)}
                              </p>
                            ) : (
                              <p className="text-xs text-slate-400 mt-0.5">Available</p>
                            )}
                          </div>

                          {order ? (
                              <div className="flex items-center justify-between text-xs text-slate-300 pt-2 border-t border-white/10 w-full">
                                <span className="inline-flex items-center gap-1">
                                  <Users className="w-3.5 h-3.5 text-emerald-400" />
                                  {order.guest_count} guests
                                </span>
                                <span className="text-slate-400">{itemCount} items</span>
                              </div>
                              ) : (
                              <div className="flex items-center justify-between text-xs font-medium text-emerald-700 pt-2 border-t border-slate-100 w-full">
                                <span>Tap to open bill</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </div>
                    )}
                            </button>
                          );
              })}
                        </div>
                      </div>
                    ) : (
                  <div className="rounded-xl bg-slate-50 border border-dashed border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs text-slate-600">
                      Dine-In Table Management is currently off. Turn it on in Settings to view live Vacant and Occupied tables here.
                    </p>
                    <div className="flex items-center gap-2">
                      {onOpenSettings && (
                        <button
                          type="button"
                          onClick={onOpenSettings}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <SettingsIcon className="w-3.5 h-3.5" /> Enable in Settings
                        </button>
                      )}
                    </div>
                  </div>
        )}
                </div>
      )}

                <div className="bg-white rounded-2xl border border-slate-200 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                    {isRestaurant ? (
                      <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200">
                        <button
                          type="button"
                          onClick={() => setBillsTab('ongoing')}
                          className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${billsTab === 'ongoing'
                              ? 'bg-slate-900 text-white shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                          <UtensilsCrossed className="w-3.5 h-3.5" />
                          Ongoing Bills
                          <span
                            className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold ${openTableOrders.length > 0
                                ? 'bg-emerald-500 text-slate-950'
                                : 'bg-slate-200 text-slate-600'
                              }`}
                          >
                            {openTableOrders.length}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setBillsTab('recent')}
                          className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${billsTab === 'recent'
                              ? 'bg-slate-900 text-white shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                          <Receipt className="w-3.5 h-3.5" />
                          Recent Bills
                          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-slate-200 text-slate-700">
                            {stats.recentBills.length}
                          </span>
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <Receipt className="w-4 h-4 text-slate-500" />
                        <h2 className="font-semibold text-slate-900">Recent Bills</h2>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => onOpenBilling?.()}
                      className="text-xs font-medium text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1"
                    >
                      Go to Billing <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {isRestaurant && billsTab === 'ongoing' ? (
                    openTableOrders.length === 0 ? (
                      <div className="py-6 text-center space-y-2">
                        <p className="text-sm text-slate-400">
                          No ongoing dine-in bills right now.
                        </p>
                        <button
                          type="button"
                          onClick={() => onOpenBilling?.()}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors"
                        >
                          Start Order in Billing <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {openTableOrders.map((order) => {
                          const runningTotal = order.items.reduce(
                            (sum, item) => sum + item.price * item.quantity,
                            0
                          );
                          const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
                          const itemPreview = order.items
                            .slice(0, 3)
                            .map((i) => `${i.quantity}× ${i.name}`)
                            .join(', ');
                          return (
                            <button
                              key={order.id}
                              type="button"
                              onClick={() => onOpenBilling?.(order.table_label)}
                              className="w-full text-left flex items-center justify-between gap-4 py-3 px-2 rounded-xl hover:bg-slate-50 transition-colors"
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="px-2 py-0.5 rounded-md bg-slate-900 text-emerald-300 text-xs font-semibold">
                                    {order.table_label}
                                  </span>
                                  <span className="text-sm font-medium text-slate-900 truncate">
                                    {order.customer_name || `${order.guest_count} Guests`}
                                  </span>
                                  <span className="text-xs text-slate-400 inline-flex items-center gap-1">
                                    <Clock className="w-3 h-3" />
                                    {formatElapsedTime(order.created_at)}
                                  </span>
                                </div>
                                <p className="text-xs text-slate-500 mt-1 truncate">
                                  {itemCount} {itemCount === 1 ? 'item' : 'items'}
                                  {itemPreview ? ` · ${itemPreview}` : ''}
                                </p>
                              </div>
                              <div className="flex items-center gap-3 shrink-0">
                                <span className="font-semibold text-slate-900">
                                  {formatMoney(runningTotal, shop)}
                                </span>
                                <span className="text-xs font-medium text-emerald-600 inline-flex items-center gap-1">
                                  Settle <ArrowRight className="w-3.5 h-3.5" />
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )
                  ) : stats.recentBills.length === 0 ? (
                    <p className="text-sm text-slate-400 py-4">No recent completed bills yet.</p>
                  ) : (
                    <div className="divide-y divide-slate-50">
                      {stats.recentBills.map((b) => {
                        const orderType = classifyBillOrderType(b);
                        return (
                          <div key={b.id} className="flex items-center justify-between py-2.5 text-sm gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <p className="font-medium text-slate-900">{b.bill_number}</p>
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${orderType === 'dine-in'
                                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                      : 'bg-slate-100 text-slate-600'
                                    }`}
                                >
                                  {orderType === 'dine-in' ? (
                                    <UtensilsCrossed className="w-2.5 h-2.5" />
                                  ) : (
                                    <ShoppingBag className="w-2.5 h-2.5" />
                                  )}
                                  {orderType === 'dine-in' ? 'Dine-In' : 'Pickup'}
                                </span>
                              </div>
                              <p className="text-xs text-slate-400 truncate">
                                {b.customer_name} · {new Date(b.created_at).toLocaleString('en-IN', {
                                  day: '2-digit',
                                  month: 'short',
                                  hour: 'numeric',
                                  minute: '2-digit',
                                })}
                              </p>
                            </div>
                            <div className="text-right shrink-0">
                              <span className="font-semibold text-slate-900">{formatMoney(b.total, shop)}</span>
                              <p className="text-[11px] text-slate-400">{b.payment_method}</p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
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
                              className={`w-2 h-2 rounded-full ${p.stock === 0 ? 'bg-red-500' : 'bg-amber-500'
                                }`}
                            />
                            <span className="flex-1 text-sm text-slate-700 truncate">{p.name}</span>
                            <span
                              className={`text-sm font-medium ${p.stock === 0 ? 'text-red-500' : 'text-amber-600'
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
