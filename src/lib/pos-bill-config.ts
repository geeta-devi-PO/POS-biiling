import type { Bill, PosBillConfig, Shop } from '@/lib/types';

export const DEFAULT_POS_BILL_CONFIG: PosBillConfig = {
  cashier_name: 'biller',
  footer_message: 'Thanks For Visiting !!',
  footer_tagline: '#Eat healthy stay healthy#',
  show_address: true,
  show_phone: true,
  show_customer_name: true,
  show_date_time: true,
  show_order_type: true,
  show_cashier: true,
  show_bill_no: true,
  show_token_no: true,
  show_total_qty: true,
  show_tax_discount: true,
  show_customer_notes: true,
  show_gst: true,
  show_fssai: true,
  show_footer_message: true,
};

export function resolvePosBillConfig(
  raw?: Partial<PosBillConfig> | Shop | null
): PosBillConfig {
  const src: Partial<PosBillConfig> | null =
    raw && 'name' in raw
      ? (raw.pos_bill_config ?? null)
      : ((raw as Partial<PosBillConfig> | null) ?? null);

  return {
    cashier_name:
      typeof src?.cashier_name === 'string' && src.cashier_name.trim()
        ? src.cashier_name
        : DEFAULT_POS_BILL_CONFIG.cashier_name,
    footer_message:
      typeof src?.footer_message === 'string'
        ? src.footer_message
        : DEFAULT_POS_BILL_CONFIG.footer_message,
    footer_tagline:
      typeof src?.footer_tagline === 'string'
        ? src.footer_tagline
        : DEFAULT_POS_BILL_CONFIG.footer_tagline,
    show_address: src?.show_address ?? DEFAULT_POS_BILL_CONFIG.show_address,
    show_phone: src?.show_phone ?? DEFAULT_POS_BILL_CONFIG.show_phone,
    show_customer_name: src?.show_customer_name ?? DEFAULT_POS_BILL_CONFIG.show_customer_name,
    show_date_time: src?.show_date_time ?? DEFAULT_POS_BILL_CONFIG.show_date_time,
    show_order_type: src?.show_order_type ?? DEFAULT_POS_BILL_CONFIG.show_order_type,
    show_cashier: src?.show_cashier ?? DEFAULT_POS_BILL_CONFIG.show_cashier,
    show_bill_no: src?.show_bill_no ?? DEFAULT_POS_BILL_CONFIG.show_bill_no,
    show_token_no: src?.show_token_no ?? DEFAULT_POS_BILL_CONFIG.show_token_no,
    show_total_qty: src?.show_total_qty ?? DEFAULT_POS_BILL_CONFIG.show_total_qty,
    show_tax_discount: src?.show_tax_discount ?? DEFAULT_POS_BILL_CONFIG.show_tax_discount,
    show_customer_notes: src?.show_customer_notes ?? DEFAULT_POS_BILL_CONFIG.show_customer_notes,
    show_gst: src?.show_gst ?? DEFAULT_POS_BILL_CONFIG.show_gst,
    show_fssai: src?.show_fssai ?? DEFAULT_POS_BILL_CONFIG.show_fssai,
    show_footer_message: src?.show_footer_message ?? DEFAULT_POS_BILL_CONFIG.show_footer_message,
  };
}

const NOTES_PREFIX = 'pos_bill_customer_note_';
const KOT_SEQ_PREFIX = 'pos_daily_kot_seq_';
const BILL_TOKENS_PREFIX = 'pos_bill_kot_tokens_';

export function allocateNextKotToken(shopId?: string | null): string {
  const now = new Date();
  const ymd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const key = `${KOT_SEQ_PREFIX}${shopId || 'default'}_${ymd}`;
  try {
    const prev = parseInt(localStorage.getItem(key) ?? '0', 10);
    const next = (Number.isFinite(prev) && prev >= 0 ? prev : 0) + 1;
    localStorage.setItem(key, String(next));
    return String(next);
  } catch {
    return String((now.getHours() * 60 + now.getMinutes()) || 1);
  }
}

export function collectCartKotTokens(
  items: Array<{ kotTokens?: string[] }>
): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const item of items) {
    for (const raw of item.kotTokens ?? []) {
      const clean = String(raw).trim();
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        ordered.push(clean);
      }
    }
  }
  return ordered;
}

export function saveBillKotTokens(billNumber: string, tokens: string[]): void {
  const clean = Array.from(
    new Set(tokens.map((t) => String(t).trim()).filter(Boolean))
  );
  if (!billNumber || clean.length === 0) return;
  try {
    localStorage.setItem(`${BILL_TOKENS_PREFIX}${billNumber}`, JSON.stringify(clean));
  } catch {
    // Ignore storage errors
  }
}

export function getBillKotTokens(billNumber?: string | null): string[] {
  if (!billNumber) return [];
  try {
    const raw = localStorage.getItem(`${BILL_TOKENS_PREFIX}${billNumber}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.map((v) => String(v).trim()).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

export function saveBillCustomerNote(billNumber: string, note: string): void {
  const clean = note.trim();
  if (!billNumber || !clean) return;
  try {
    localStorage.setItem(`${NOTES_PREFIX}${billNumber}`, clean);
  } catch {
    // Ignore storage errors
  }
}

export function getBillCustomerNote(billNumber?: string | null): string {
  if (!billNumber) return '';
  try {
    return localStorage.getItem(`${NOTES_PREFIX}${billNumber}`) ?? '';
  } catch {
    return '';
  }
}

export function parseBillReceiptMeta(bill: Pick<Bill, 'bill_number' | 'customer_name' | 'created_at'>) {
  const rawName = (bill.customer_name ?? '').trim();
  const tableMatch = rawName.match(/\bTable\s+(\d+)\b/i);
  const isPickup = /\(\s*Pickup\s*\)|^Pickup$/i.test(rawName);
  const orderTypeLabel = tableMatch
    ? `Dine In: ${tableMatch[1]}`
    : isPickup
      ? 'Pickup'
      : 'Counter';

  const strippedName = rawName
    .replace(/\(\s*Table\s+\d+\s*\)/gi, '')
    .replace(/\(\s*Dine-In\s*\)/gi, '')
    .replace(/\(\s*Pickup\s*\)/gi, '')
    .replace(/^Table\s+\d+\s*$/gi, '')
    .replace(/^Pickup$/gi, '')
    .trim();

  const dt = new Date(bill.created_at);
  const datePart = dt.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
  });
  const timePart = dt.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const parts = (bill.bill_number || '').split('-').filter(Boolean);
  const tail = parts[parts.length - 1] ?? bill.bill_number;
  const numericTail = tail.replace(/^0+(?=\d)/, '');

  return {
    orderTypeLabel,
    displayName: strippedName || 'Walk-in',
    datePart,
    timePart,
    billNoDisplay: numericTail || bill.bill_number,
    tokenNoDisplay: numericTail || tail,
  };
}

