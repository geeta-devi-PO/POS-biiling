import { supabase } from '@/lib/supabase';
import type { Product } from '@/lib/types';

export interface ProductInput {
  name: string;
  sku: string;
  category: string;
  sub_category: string | null;
  unit_label: string | null;
  price: number;
  cost: number;
  stock: number;
  low_stock_threshold: number;
}

interface LocalProductExtra {
  sub_category: string | null;
  unit_label: string | null;
}

function storageKey(shopId?: string | null): string {
  return `pos_product_extras_${shopId || 'default'}`;
}

export function readLocalProductExtras(
  shopId?: string | null
): Record<string, LocalProductExtra> {
  try {
    const raw = localStorage.getItem(storageKey(shopId));
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, LocalProductExtra>;
  } catch {
    return {};
  }
}

export function writeLocalProductExtras(
  shopId: string | null | undefined,
  rows: { sku: string; sub_category: string | null; unit_label: string | null }[]
) {
  try {
    const current = readLocalProductExtras(shopId);
    for (const row of rows) {
      current[row.sku.trim().toUpperCase()] = {
        sub_category: row.sub_category,
        unit_label: row.unit_label,
      };
    }
    localStorage.setItem(storageKey(shopId), JSON.stringify(current));
  } catch {
    // Ignore storage quota errors
  }
}

export function mergeProductExtras(
  rows: Product[],
  shopId?: string | null
): Product[] {
  if (rows.length === 0) return rows;
  const first = rows[0] as unknown as Record<string, unknown>;
  if ('sub_category' in first && 'unit_label' in first) {
    return rows;
  }
  const extras = readLocalProductExtras(shopId);
  return rows.map((p) => {
    const ex = extras[p.sku.trim().toUpperCase()];
    return {
      ...p,
      sub_category: 'sub_category' in p ? p.sub_category : (ex?.sub_category ?? null),
      unit_label: 'unit_label' in p ? p.unit_label : (ex?.unit_label ?? null),
    };
  });
}

function isMissingVariantColumnError(err: { code?: string; message?: string }): boolean {
  return (
    err.code === 'PGRST204' ||
    /sub_category|unit_label/i.test(err.message ?? '')
  );
}

function stripVariants(row: ProductInput) {
  return {
    name: row.name,
    sku: row.sku,
    category: row.category,
    price: row.price,
    cost: row.cost,
    stock: row.stock,
    low_stock_threshold: row.low_stock_threshold,
  };
}

export async function insertProductsWithFallback(
  rows: ProductInput[],
  shopId?: string | null
): Promise<void> {
  const { error } = await supabase.from('products').insert(rows);
  if (!error) return;
  if (!isMissingVariantColumnError(error)) throw error;

  const { error: coreErr } = await supabase
    .from('products')
    .insert(rows.map(stripVariants));
  if (coreErr) throw coreErr;

  writeLocalProductExtras(shopId, rows);
}

export async function updateProductWithFallback(
  productId: string,
  row: ProductInput,
  shopId?: string | null
): Promise<void> {
  const { error } = await supabase
    .from('products')
    .update(row)
    .eq('id', productId);
  if (!error) return;
  if (!isMissingVariantColumnError(error)) throw error;

  const { error: coreErr } = await supabase
    .from('products')
    .update(stripVariants(row))
    .eq('id', productId);
  if (coreErr) throw coreErr;

  writeLocalProductExtras(shopId, [row]);
}

