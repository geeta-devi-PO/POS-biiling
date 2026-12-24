import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { Bill, CartLine, Product } from '@/lib/types';
import { generateBillNumber, getBillSeriesPrefix } from '@/lib/utils';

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

export async function checkout(
  lines: CartLine[],
  payload: CheckoutPayload
): Promise<Bill> {
  const subtotal = lines.reduce(
    (s, l) => s + l.price * l.quantity,
    0
  );
  const discount = Math.min(payload.discount, subtotal);
  const taxable = subtotal - discount;
  const tax = Math.round(taxable * payload.taxRate * 100) / 100;
  const total = Math.round((taxable + tax) * 100) / 100;

  const now = new Date();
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

  const { data: bill, error: billErr } = await supabase
    .from('bills')
    .insert({
      bill_number: generateBillNumber(maxSeq, now),
      customer_name: payload.customerName.trim() || 'Walk-in',
      customer_phone: payload.customerPhone.trim() || null,
      subtotal,
      discount,
      tax,
      total,
      payment_method: payload.paymentMethod,
    })
    .select()
    .single();
  if (billErr) throw billErr;

  const symbol = payload.currencySymbol ?? '₹';
  const items = lines.map((l) => {
    const baseName = l.unitLabel ? `${l.name} (${l.unitLabel})` : l.name;
    const hasOffer = Boolean(l.originalPrice && l.originalPrice > l.price);
    const formattedActual = hasOffer
      ? `${symbol}${l.originalPrice!.toLocaleString('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`
      : '';
    const productName =
      hasOffer && l.discountPct && l.discountPct > 0
        ? `${baseName} (Actual: ${formattedActual}, ${l.discountPct}% off)`
        : hasOffer
          ? `${baseName} (Actual: ${formattedActual})`
          : baseName;
    return {
      bill_id: bill.id,
      product_id: l.product?.id ?? null,
      product_name: productName,
      quantity: l.quantity,
      unit_price: l.price,
      line_total: Math.round(l.price * l.quantity * 100) / 100,
    };
  });

  const { error: itemsErr } = await supabase.from('bill_items').insert(items);
  if (itemsErr) throw itemsErr;

  for (const l of lines) {
    if (!l.product) continue;
    const { error: rpcErr } = await supabase.rpc('decrease_product_stock', {
      p_product_id: l.product.id,
      p_qty: l.quantity,
    });
    if (rpcErr) throw rpcErr;
  }

  return { ...(bill as Bill), bill_items: items };
}
