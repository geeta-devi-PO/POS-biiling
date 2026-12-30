import { supabase } from '@/lib/supabase';
import {
  enqueueOfflineDineInOp,
  isLikelyNetworkError,
  readOfflineDineInQueue,
  writeOfflineDineInQueue,
  type QueuedDineInOp,
} from '@/lib/offline-pos';
import type { Bill, CartLine, DineInOrder, DineInOrderStatus } from '@/lib/types';

export function classifyBillOrderType(
  bill: Pick<Bill, 'customer_name'>
): 'dine-in' | 'pickup' {
  const name = (bill.customer_name ?? '').trim();
  if (
    /\(\s*Dine-In\s*\)/i.test(name) ||
    /\(\s*Table\s+\d+\s*\)/i.test(name) ||
    /^Table\s+\d+\b/i.test(name)
  ) {
    return 'dine-in';
  }
  return 'pickup';
}

export function extractBillTableLabel(customerName?: string | null): string | null {
  if (!customerName) return null;
  const m = customerName.match(/\b(Table\s+\d+)\b/i);
  return m ? m[1] : null;
}

function localStorageKey(shopId: string): string {
  return `pos_dine_in_orders_${shopId}`;
}

function readLocalOrders(shopId: string): DineInOrder[] {
  try {
    const raw = localStorage.getItem(localStorageKey(shopId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return (parsed as DineInOrder[]).filter((o) => o.status === 'open' && o.shop_id === shopId);
  } catch {
    return [];
  }
}

function writeLocalOrders(shopId: string, orders: DineInOrder[]): void {
  try {
    localStorage.setItem(
      localStorageKey(shopId),
      JSON.stringify(orders.filter((o) => o.status === 'open'))
    );
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

function isMissingDineInTableError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    /dine_in_orders|schema cache/i.test(err.message ?? '')
  );
}

export function getDineInTableLabels(count?: number | null): string[] {
  const safe =
    typeof count === 'number' && Number.isFinite(count)
      ? Math.max(1, Math.min(50, Math.round(count)))
      : 8;
  return Array.from({ length: safe }, (_, i) => `Table ${i + 1}`);
}

export async function syncOfflineDineInOps(shopId: string): Promise<{
  syncedCount: number;
  remainingCount: number;
}> {
  const queue = readOfflineDineInQueue(shopId);
  if (queue.length === 0) return { syncedCount: 0, remainingCount: 0 };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { syncedCount: 0, remainingCount: queue.length };
  }

  let syncedCount = 0;
  const remaining: QueuedDineInOp[] = [];

  for (let i = 0; i < queue.length; i += 1) {
    const op = queue[i];
    try {
      if (op.kind === 'close') {
        const { error } = await supabase
          .from('dine_in_orders')
          .update({
            status: op.closeStatus ?? 'settled',
            updated_at: op.updatedAt,
          })
          .eq('shop_id', shopId)
          .eq('table_label', op.tableLabel)
          .eq('status', 'open');
        if (error && !isMissingDineInTableError(error)) throw error;
      } else {
        const { data: existingRow, error: lookupErr } = await supabase
          .from('dine_in_orders')
          .select('id')
          .eq('shop_id', shopId)
          .eq('table_label', op.tableLabel)
          .eq('status', 'open')
          .maybeSingle();
        if (lookupErr && !isMissingDineInTableError(lookupErr)) throw lookupErr;

        if (!isMissingDineInTableError(lookupErr)) {
          if (existingRow?.id) {
            const { error: updErr } = await supabase
              .from('dine_in_orders')
              .update({
                guest_count: op.guestCount ?? 2,
                customer_name: op.customerName ?? '',
                customer_phone: op.customerPhone ?? '',
                note: op.note ?? '',
                items: op.items ?? [],
                updated_at: op.updatedAt,
              })
              .eq('id', existingRow.id);
            if (updErr) throw updErr;
          } else {
            const { error: insErr } = await supabase.from('dine_in_orders').insert({
              shop_id: shopId,
              table_label: op.tableLabel,
              guest_count: op.guestCount ?? 2,
              customer_name: op.customerName ?? '',
              customer_phone: op.customerPhone ?? '',
              note: op.note ?? '',
              items: op.items ?? [],
              status: 'open',
            });
            if (insErr) throw insErr;
          }
        }
      }
      syncedCount += 1;
    } catch (err) {
      remaining.push(op);
      if (isLikelyNetworkError(err)) {
        remaining.push(...queue.slice(i + 1));
        break;
      }
    }
  }

  writeOfflineDineInQueue(shopId, remaining);
  return { syncedCount, remainingCount: remaining.length };
}

export async function loadOpenTableOrders(shopId: string): Promise<DineInOrder[]> {
  const local = readLocalOrders(shopId);
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return local;
  }
  const syncRes = await syncOfflineDineInOps(shopId);
  if (syncRes.remainingCount > 0) {
    return local;
  }

  const { data, error } = await supabase
    .from('dine_in_orders')
    .select('*')
    .eq('shop_id', shopId)
    .eq('status', 'open')
    .order('updated_at', { ascending: false });

  if (error) {
    if (isMissingDineInTableError(error)) return local;
    return local;
  }

  const normalized: DineInOrder[] = ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
    id: String(row.id),
    shop_id: String(row.shop_id),
    table_label: String(row.table_label),
    guest_count: typeof row.guest_count === 'number' ? row.guest_count : 2,
    customer_name: typeof row.customer_name === 'string' ? row.customer_name : '',
    customer_phone: typeof row.customer_phone === 'string' ? row.customer_phone : '',
    note: typeof row.note === 'string' ? row.note : '',
    items: Array.isArray(row.items) ? (row.items as CartLine[]) : [],
    status: (row.status as DineInOrderStatus) ?? 'open',
    created_at: String(row.created_at ?? new Date().toISOString()),
    updated_at: String(row.updated_at ?? new Date().toISOString()),
  }));

  writeLocalOrders(shopId, normalized);
  return normalized;
}

export interface SaveTableOrderInput {
  shopId: string;
  tableLabel: string;
  guestCount: number;
  customerName: string;
  customerPhone: string;
  note: string;
  items: CartLine[];
}

export async function saveTableOrder(input: SaveTableOrderInput): Promise<{
  order: DineInOrder;
  error: string | null;
}> {
  const now = new Date().toISOString();
  const safeGuests = Math.max(1, Math.min(99, Math.round(input.guestCount || 2)));
  const cleanCustomer = input.customerName.trim();
  const cleanPhone = input.customerPhone.trim();
  const cleanNote = input.note.trim();

  const existingLocal = readLocalOrders(input.shopId).find(
    (o) => o.table_label === input.tableLabel
  );

  const fallbackOrder: DineInOrder = {
    id: existingLocal?.id ?? `local-${input.tableLabel}-${Date.now()}`,
    shop_id: input.shopId,
    table_label: input.tableLabel,
    guest_count: safeGuests,
    customer_name: cleanCustomer,
    customer_phone: cleanPhone,
    note: cleanNote,
    items: input.items,
    status: 'open',
    created_at: existingLocal?.created_at ?? now,
    updated_at: now,
  };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const next = [
      fallbackOrder,
      ...readLocalOrders(input.shopId).filter((o) => o.table_label !== input.tableLabel),
    ];
    writeLocalOrders(input.shopId, next);
    enqueueOfflineDineInOp(input.shopId, {
      kind: 'upsert',
      tableLabel: input.tableLabel,
      guestCount: safeGuests,
      customerName: cleanCustomer,
      customerPhone: cleanPhone,
      note: cleanNote,
      items: input.items,
      updatedAt: now,
    });
    return { order: fallbackOrder, error: null };
  }

  const { data: existingRow, error: lookupErr } = await supabase
    .from('dine_in_orders')
    .select('id, created_at')
    .eq('shop_id', input.shopId)
    .eq('table_label', input.tableLabel)
    .eq('status', 'open')
    .maybeSingle();

  if (lookupErr) {
    if (isMissingDineInTableError(lookupErr) || isLikelyNetworkError(lookupErr)) {
      const next = [
        fallbackOrder,
        ...readLocalOrders(input.shopId).filter((o) => o.table_label !== input.tableLabel),
      ];
      writeLocalOrders(input.shopId, next);
      if (isLikelyNetworkError(lookupErr)) {
        enqueueOfflineDineInOp(input.shopId, {
          kind: 'upsert',
          tableLabel: input.tableLabel,
          guestCount: safeGuests,
          customerName: cleanCustomer,
          customerPhone: cleanPhone,
          note: cleanNote,
          items: input.items,
          updatedAt: now,
        });
      }
      return { order: fallbackOrder, error: null };
    }
    return { order: fallbackOrder, error: lookupErr.message };
  }

  let savedRow: Record<string, unknown> | null = null;
  if (existingRow?.id) {
    const { data, error: updErr } = await supabase
      .from('dine_in_orders')
      .update({
        guest_count: safeGuests,
        customer_name: cleanCustomer,
        customer_phone: cleanPhone,
        note: cleanNote,
        items: input.items,
        updated_at: now,
      })
      .eq('id', existingRow.id)
      .select()
      .single();
    if (updErr) {
      if (isLikelyNetworkError(updErr)) {
        const next = [
          fallbackOrder,
          ...readLocalOrders(input.shopId).filter((o) => o.table_label !== input.tableLabel),
        ];
        writeLocalOrders(input.shopId, next);
        enqueueOfflineDineInOp(input.shopId, {
          kind: 'upsert',
          tableLabel: input.tableLabel,
          guestCount: safeGuests,
          customerName: cleanCustomer,
          customerPhone: cleanPhone,
          note: cleanNote,
          items: input.items,
          updatedAt: now,
        });
        return { order: fallbackOrder, error: null };
      }
      return { order: fallbackOrder, error: updErr.message };
    }
    savedRow = data as Record<string, unknown>;
  } else {
    const { data, error: insErr } = await supabase
      .from('dine_in_orders')
      .insert({
        shop_id: input.shopId,
        table_label: input.tableLabel,
        guest_count: safeGuests,
        customer_name: cleanCustomer,
        customer_phone: cleanPhone,
        note: cleanNote,
        items: input.items,
        status: 'open',
      })
      .select()
      .single();
    if (insErr) {
      if (isLikelyNetworkError(insErr)) {
        const next = [
          fallbackOrder,
          ...readLocalOrders(input.shopId).filter((o) => o.table_label !== input.tableLabel),
        ];
        writeLocalOrders(input.shopId, next);
        enqueueOfflineDineInOp(input.shopId, {
          kind: 'upsert',
          tableLabel: input.tableLabel,
          guestCount: safeGuests,
          customerName: cleanCustomer,
          customerPhone: cleanPhone,
          note: cleanNote,
          items: input.items,
          updatedAt: now,
        });
        return { order: fallbackOrder, error: null };
      }
      return { order: fallbackOrder, error: insErr.message };
    }
    savedRow = data as Record<string, unknown>;
  }

  const saved: DineInOrder = {
    id: String(savedRow.id),
    shop_id: String(savedRow.shop_id),
    table_label: String(savedRow.table_label),
    guest_count: typeof savedRow.guest_count === 'number' ? savedRow.guest_count : safeGuests,
    customer_name: typeof savedRow.customer_name === 'string' ? savedRow.customer_name : cleanCustomer,
    customer_phone:
      typeof savedRow.customer_phone === 'string' ? savedRow.customer_phone : cleanPhone,
    note: typeof savedRow.note === 'string' ? savedRow.note : cleanNote,
    items: Array.isArray(savedRow.items) ? (savedRow.items as CartLine[]) : input.items,
    status: 'open',
    created_at: String(savedRow.created_at ?? now),
    updated_at: String(savedRow.updated_at ?? now),
  };

  const next = [
    saved,
    ...readLocalOrders(input.shopId).filter((o) => o.table_label !== input.tableLabel),
  ];
  writeLocalOrders(input.shopId, next);
  return { order: saved, error: null };
}

export async function closeTableOrder(
  shopId: string,
  tableLabel: string,
  status: 'settled' | 'cancelled'
): Promise<string | null> {
  const remaining = readLocalOrders(shopId).filter((o) => o.table_label !== tableLabel);
  writeLocalOrders(shopId, remaining);

  const now = new Date().toISOString();
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    enqueueOfflineDineInOp(shopId, {
      kind: 'close',
      tableLabel,
      closeStatus: status,
      updatedAt: now,
    });
    return null;
  }

  const { error } = await supabase
    .from('dine_in_orders')
    .update({ status, updated_at: now })
    .eq('shop_id', shopId)
    .eq('table_label', tableLabel)
    .eq('status', 'open');

  if (error) {
    if (isLikelyNetworkError(error)) {
      enqueueOfflineDineInOp(shopId, {
        kind: 'close',
        tableLabel,
        closeStatus: status,
        updatedAt: now,
      });
      return null;
    }
    if (!isMissingDineInTableError(error)) {
      return error.message;
    }
  }
  return null;
}

