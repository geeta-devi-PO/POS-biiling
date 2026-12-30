import type { Bill, BillItem, CartLine, Product, Shop } from '@/lib/types';
import { generateBillNumber, getBillSeriesPrefix } from '@/lib/utils';

export interface OfflineCheckoutPayload {
  customerName: string;
  customerPhone: string;
  discount: number;
  taxRate: number;
  paymentMethod: string;
  currencySymbol: string;
}

export interface QueuedOfflineBill {
  queueId: string;
  shopId: string;
  localBill: Bill;
  lines: CartLine[];
  payload: OfflineCheckoutPayload;
  createdAt: string;
  attempts: number;
  lastError?: string;
}

export interface QueuedDineInOp {
  opId: string;
  shopId: string;
  kind: 'upsert' | 'close';
  tableLabel: string;
  guestCount?: number;
  customerName?: string;
  customerPhone?: string;
  note?: string;
  items?: CartLine[];
  closeStatus?: 'settled' | 'cancelled';
  updatedAt: string;
}

const LAST_SHOP_KEY = 'bb_last_active_shop_id';

function dineInQueueKey(shopId: string): string {
  return `bb_offline_dine_in_queue_${shopId}`;
}

function shopSettingsQueueKey(shopId: string): string {
  return `bb_offline_shop_settings_${shopId}`;
}

function shopCacheKey(shopId: string): string {
  return `bb_cached_shop_${shopId}`;
}

function productsCacheKey(shopId: string): string {
  return `bb_cached_products_${shopId}`;
}

function billsCacheKey(shopId: string): string {
  return `bb_cached_bills_${shopId}`;
}

function queueKey(shopId: string): string {
  return `bb_offline_bill_queue_${shopId}`;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private mode failures
  }
}

export function isLikelyNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  const msg =
    err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
      ? err.message
      : typeof err === 'string'
        ? err
        : '';
  return /failed to fetch|networkerror|network request failed|load failed|fetch failed|internet|offline|timeout|err_network|err_name_not_resolved|connection/i.test(
    msg
  );
}

export function isUniqueConstraintError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code?: unknown }).code ?? '') : '';
  const msg = 'message' in err ? String((err as { message?: unknown }).message ?? '') : '';
  return code === '23505' || /duplicate key|unique constraint/i.test(msg);
}

export function cacheShop(shop: Shop): void {
  writeJson(shopCacheKey(shop.id), shop);
  try {
    localStorage.setItem(LAST_SHOP_KEY, shop.id);
  } catch {
    // Ignore storage errors
  }
}

export function readCachedShop(shopId?: string | null): Shop | null {
  try {
    const resolvedId = shopId ?? localStorage.getItem(LAST_SHOP_KEY);
    if (!resolvedId) return null;
    return readJson<Shop | null>(shopCacheKey(resolvedId), null);
  } catch {
    return null;
  }
}

export function cacheProducts(shopId: string, products: Product[]): void {
  writeJson(productsCacheKey(shopId), products);
}

export function readCachedProducts(shopId: string): Product[] {
  return readJson<Product[]>(productsCacheKey(shopId), []);
}

export function applyOfflineStockDelta(shopId: string, lines: CartLine[]): void {
  const existing = readCachedProducts(shopId);
  if (existing.length === 0) return;
  const qtyByProduct = new Map<string, number>();
  for (const line of lines) {
    if (!line.product?.id) continue;
    qtyByProduct.set(
      line.product.id,
      (qtyByProduct.get(line.product.id) ?? 0) + line.quantity
    );
  }
  if (qtyByProduct.size === 0) return;
  const updated = existing.map((p) => {
    const dec = qtyByProduct.get(p.id);
    if (!dec) return p;
    return {
      ...p,
      stock: Math.max(0, p.stock - dec),
      updated_at: new Date().toISOString(),
    };
  });
  cacheProducts(shopId, updated);
}

export function cacheBills(shopId: string, bills: Bill[]): void {
  writeJson(billsCacheKey(shopId), bills.slice(0, 500));
}

export function readCachedBills(shopId: string): Bill[] {
  return readJson<Bill[]>(billsCacheKey(shopId), []);
}

export function readOfflineBillQueue(shopId?: string | null): QueuedOfflineBill[] {
  if (!shopId) return [];
  const items = readJson<QueuedOfflineBill[]>(queueKey(shopId), []);
  return Array.isArray(items) ? items : [];
}

function writeOfflineBillQueue(shopId: string, queue: QueuedOfflineBill[]): void {
  writeJson(queueKey(shopId), queue);
}

export function mergeWithOfflineBills(
  onlineBills: Bill[],
  shopId?: string | null
): Bill[] {
  if (!shopId) return onlineBills;
  const queued = readOfflineBillQueue(shopId).map((q) => q.localBill);
  if (queued.length === 0) return onlineBills;
  const seenNumbers = new Set(onlineBills.map((b) => b.bill_number));
  const pendingOnly = queued.filter((b) => !seenNumbers.has(b.bill_number));
  return [...pendingOnly, ...onlineBills].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
}

export function formatBillLineName(line: CartLine, currencySymbol: string): string {
  const baseName = line.unitLabel ? `${line.name} (${line.unitLabel})` : line.name;
  const hasOffer = Boolean(line.originalPrice && line.originalPrice > line.price);
  const formattedActual = hasOffer
    ? `${currencySymbol}${line.originalPrice!.toLocaleString('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`
    : '';
  if (hasOffer && line.discountPct && line.discountPct > 0) {
    return `${baseName} (Actual: ${formattedActual}, ${line.discountPct}% off)`;
  }
  if (hasOffer) {
    return `${baseName} (Actual: ${formattedActual})`;
  }
  return baseName;
}

export function buildBillTotals(
  lines: CartLine[],
  payload: OfflineCheckoutPayload
): {
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  items: BillItem[];
} {
  const subtotal = lines.reduce((s, l) => s + l.price * l.quantity, 0);
  const discount = Math.min(payload.discount, subtotal);
  const taxable = subtotal - discount;
  const tax = Math.round(taxable * payload.taxRate * 100) / 100;
  const total = Math.round((taxable + tax) * 100) / 100;
  const items: BillItem[] = lines.map((l) => ({
    product_id: l.product?.id ?? null,
    product_name: formatBillLineName(l, payload.currencySymbol),
    quantity: l.quantity,
    unit_price: l.price,
    line_total: Math.round(l.price * l.quantity * 100) / 100,
  }));
  return { subtotal, discount, tax, total, items };
}

function nextOfflineBillNumber(shopId: string, now: Date): string {
  const prefix = getBillSeriesPrefix(now);
  const cached = readCachedBills(shopId);
  const queued = readOfflineBillQueue(shopId).map((q) => q.localBill);
  let maxSeq = 0;
  for (const row of [...cached, ...queued]) {
    const num = String(row.bill_number ?? '');
    if (!num.startsWith(prefix)) continue;
    const rawSeq = num.slice(prefix.length).replace(/\D.*/, '');
    const parsed = parseInt(rawSeq, 10);
    if (!Number.isNaN(parsed) && parsed > maxSeq) {
      maxSeq = parsed;
    }
  }
  return generateBillNumber(maxSeq, now);
}

export function enqueueOfflineBill(
  shopId: string,
  lines: CartLine[],
  payload: OfflineCheckoutPayload
): Bill {
  const now = new Date();
  const createdAt = now.toISOString();
  const queueId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const { subtotal, discount, tax, total, items } = buildBillTotals(lines, payload);
  const localBillId = `offline-${queueId}`;
  const billNumber = nextOfflineBillNumber(shopId, now);

  const localItems: BillItem[] = items.map((it) => ({
    ...it,
    bill_id: localBillId,
  }));

  const localBill: Bill = {
    id: localBillId,
    shop_id: shopId,
    bill_number: billNumber,
    customer_name: payload.customerName.trim() || 'Walk-in',
    customer_phone: payload.customerPhone.trim() || null,
    subtotal,
    discount,
    tax,
    total,
    payment_method: payload.paymentMethod,
    created_at: createdAt,
    bill_items: localItems,
  };

  const entry: QueuedOfflineBill = {
    queueId,
    shopId,
    localBill,
    lines,
    payload,
    createdAt,
    attempts: 0,
  };

  const queue = readOfflineBillQueue(shopId);
  writeOfflineBillQueue(shopId, [...queue, entry]);

  const cached = readCachedBills(shopId);
  cacheBills(shopId, [localBill, ...cached]);
  applyOfflineStockDelta(shopId, lines);

  return localBill;
}

const activeSyncLocks = new Set<string>();

export async function syncOfflineBills(
  shopId: string,
  syncEntry: (entry: QueuedOfflineBill) => Promise<void>
): Promise<{
  syncedCount: number;
  remainingCount: number;
  lastError: string | null;
}> {
  if (activeSyncLocks.has(shopId)) {
    return {
      syncedCount: 0,
      remainingCount: readOfflineBillQueue(shopId).length,
      lastError: null,
    };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      syncedCount: 0,
      remainingCount: readOfflineBillQueue(shopId).length,
      lastError: null,
    };
  }

  activeSyncLocks.add(shopId);
  let syncedCount = 0;
  let lastError: string | null = null;

  try {
    const queue = readOfflineBillQueue(shopId);
    const remaining: QueuedOfflineBill[] = [];

    for (let i = 0; i < queue.length; i += 1) {
      const entry = queue[i];
      try {
        await syncEntry(entry);
        syncedCount += 1;
      } catch (err) {
        const msg =
          err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
            ? err.message
            : 'Sync failed';
        lastError = msg;
        remaining.push({
          ...entry,
          attempts: entry.attempts + 1,
          lastError: msg,
        });
        if (isLikelyNetworkError(err)) {
          // Stop trying the rest until connectivity returns
          remaining.push(...queue.slice(i + 1));
          break;
        }
      }
    }

    writeOfflineBillQueue(shopId, remaining);
    return {
      syncedCount,
      remainingCount: remaining.length,
      lastError,
    };
  } finally {
    activeSyncLocks.delete(shopId);
  }
}

export function readOfflineDineInQueue(shopId?: string | null): QueuedDineInOp[] {
  if (!shopId) return [];
  const items = readJson<QueuedDineInOp[]>(dineInQueueKey(shopId), []);
  return Array.isArray(items) ? items : [];
}

export function writeOfflineDineInQueue(shopId: string, queue: QueuedDineInOp[]): void {
  writeJson(dineInQueueKey(shopId), queue);
}

export function enqueueOfflineDineInOp(
  shopId: string,
  op: Omit<QueuedDineInOp, 'opId' | 'shopId'>
): void {
  const existing = readOfflineDineInQueue(shopId).filter(
    (entry) => entry.tableLabel !== op.tableLabel
  );
  const entry: QueuedDineInOp = {
    ...op,
    shopId,
    opId: `${op.tableLabel}-${Date.now()}`,
  };
  writeOfflineDineInQueue(shopId, [...existing, entry]);
}

export function saveOfflineShopSettingsPatch(
  shopId: string,
  patch: Record<string, unknown>
): void {
  const existing = readJson<Record<string, unknown> | null>(shopSettingsQueueKey(shopId), null);
  writeJson(shopSettingsQueueKey(shopId), { ...(existing ?? {}), ...patch });
}

export function readOfflineShopSettingsPatch(
  shopId?: string | null
): Record<string, unknown> | null {
  if (!shopId) return null;
  return readJson<Record<string, unknown> | null>(shopSettingsQueueKey(shopId), null);
}

export function clearOfflineShopSettingsPatch(shopId: string): void {
  try {
    localStorage.removeItem(shopSettingsQueueKey(shopId));
  } catch {
    // Ignore storage errors
  }
}

export function getTotalPendingOfflineCount(shopId?: string | null): number {
  if (!shopId) return 0;
  return (
    readOfflineBillQueue(shopId).length +
    readOfflineDineInQueue(shopId).length +
    (readOfflineShopSettingsPatch(shopId) ? 1 : 0)
  );
}

