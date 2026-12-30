import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { Bill, CartLine, Product } from '@/lib/types';
import { generateBillNumber, getBillSeriesPrefix } from '@/lib/utils';
import {
  buildBillTotals,
  enqueueOfflineBill,
  isLikelyNetworkError,
  isUniqueConstraintError,
  syncOfflineBills,
  type OfflineCheckoutPayload,
  type QueuedOfflineBill,
} from '@/lib/offline-pos';

export interface CheckoutPayload {
  customerName: string;
  customerPhone: string;
  discount: number;
  taxRate: number;
  paymentMethod: string;
  currencySymbol?: string;
}

export function useProducts() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const { data, error: err } = await supabase
      .from('products')
      .select('*')
      .order('name');
    if (err) {
      setError(err.message);
    } else {
      setProducts((data ?? []) as Product[]);
      setError(null);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { products, loading, error, refresh };
}

async function fetchNextBillNumber(now: Date): Promise<string> {
  const seriesPrefix = getBillSeriesPrefix(now);
  const { data: monthBills, error: listErr } = await supabase
    .from('bills')
    .select('bill_number')
    .like('bill_number', `${seriesPrefix}%`);
  if (listErr) throw listErr;

  let maxSeq = 0;
  for (const row of monthBills ?? []) {
    const numPart = String(row.bill_number ?? '').slice(seriesPrefix.length);
    const parsed = parseInt(numPart, 10);
    if (!Number.isNaN(parsed) && parsed > maxSeq) {
      maxSeq = parsed;
    }
  }
  return generateBillNumber(maxSeq, now);
}

async function insertBillToSupabase(
  lines: CartLine[],
  payload: OfflineCheckoutPayload,
  createdAtDate: Date,
  preferredBillNumber?: string
): Promise<Bill> {
  const { subtotal, discount, tax, total, items } = buildBillTotals(lines, payload);
  let billNumber = preferredBillNumber || (await fetchNextBillNumber(createdAtDate));

  let insertedBill: Record<string, unknown> | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const { data: bill, error: billErr } = await supabase
      .from('bills')
      .insert({
        bill_number: billNumber,
        customer_name: payload.customerName.trim() || 'Walk-in',
        customer_phone: payload.customerPhone.trim() || null,
        subtotal,
        discount,
        tax,
        total,
        payment_method: payload.paymentMethod,
        created_at: createdAtDate.toISOString(),
      })
      .select()
      .single();
    if (!billErr && bill) {
      insertedBill = bill as Record<string, unknown>;
      break;
    }
    if (attempt === 0 && isUniqueConstraintError(billErr)) {
      billNumber = await fetchNextBillNumber(createdAtDate);
      continue;
    }
    throw billErr;
  }

  if (!insertedBill) {
    throw new Error('Could not save bill.');
  }

  const billId = String(insertedBill.id);
  const itemRows = items.map((item) => ({
    ...item,
    bill_id: billId,
  }));

  const { error: itemsErr } = await supabase.from('bill_items').insert(itemRows);
  if (itemsErr) {
    if (itemsErr.code === '23503') {
      // A product referenced offline was deleted remotely; still preserve the billed snapshot
      const detachedRows = itemRows.map((it) => ({ ...it, product_id: null }));
      const { error: retryItemsErr } = await supabase.from('bill_items').insert(detachedRows);
      if (retryItemsErr) throw retryItemsErr;
    } else {
      throw itemsErr;
    }
  }

  for (const l of lines) {
    if (!l.product) continue;
    const { error: rpcErr } = await supabase.rpc('decrease_product_stock', {
      p_product_id: l.product.id,
      p_qty: l.quantity,
    });
    if (rpcErr && rpcErr.code !== '23503' && rpcErr.code !== 'P0002') {
      throw rpcErr;
    }
  }

  return { ...(insertedBill as unknown as Bill), bill_items: itemRows };
}

export async function checkout(
  lines: CartLine[],
  payload: CheckoutPayload,
  shopId?: string | null
): Promise<Bill> {
  const normalizedPayload: OfflineCheckoutPayload = {
    customerName: payload.customerName,
    customerPhone: payload.customerPhone,
    discount: payload.discount,
    taxRate: payload.taxRate,
    paymentMethod: payload.paymentMethod,
    currencySymbol: payload.currencySymbol ?? '₹',
  };

  if (typeof navigator !== 'undefined' && navigator.onLine === false && shopId) {
    return enqueueOfflineBill(shopId, lines, normalizedPayload);
  }

  try {
    return await insertBillToSupabase(lines, normalizedPayload, new Date());
  } catch (err) {
    if (shopId && isLikelyNetworkError(err)) {
      return enqueueOfflineBill(shopId, lines, normalizedPayload);
    }
    throw err;
  }
}

export async function syncQueuedBillsForShop(shopId: string) {
  try {
    await supabase.auth.refreshSession();
  } catch {
    // Proceed cleanly if session is still valid or offline error is caught per entry
  }
  return syncOfflineBills(shopId, async (entry: QueuedOfflineBill) => {
    const createdAtDate = new Date(entry.createdAt);
    await insertBillToSupabase(
      entry.lines,
      entry.payload,
      Number.isNaN(createdAtDate.getTime()) ? new Date() : createdAtDate,
      entry.localBill.bill_number
    );
  });
}
