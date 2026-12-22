import type { Bill, BillItem, Shop } from '@/lib/types';
import { formatMoney } from '@/lib/shop-context';

export function normalizeWhatsAppPhone(raw: string, currencyCode?: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  // Strip single leading zero on 11-digit local mobile numbers (e.g. 09876543210 -> 9876543210)
  const trimmed = digits.length === 11 && digits.startsWith('0') ? digits.slice(1) : digits;
  // Prepend India country code (91) for 10-digit local numbers when shop currency is INR
  if (trimmed.length === 10 && (!currencyCode || currencyCode === 'INR')) {
    return `91${trimmed}`;
  }
  return trimmed;
}

export function buildWhatsAppBillText({
  bill,
  items,
  shop,
}: {
  bill: Bill;
  items: BillItem[];
  shop: Shop | null;
}): string {
  const money = (v: number) => formatMoney(v, shop);
  const taxRatePct = shop?.tax_rate ?? 5;
  const shopName = shop?.name ?? 'My Shop';

  const headerLines = [`*${shopName}*`];
  if (shop?.address) headerLines.push(shop.address);
  if (shop?.phone) headerLines.push(`Ph: ${shop.phone}`);
  if (shop?.gst_number) headerLines.push(`GSTIN: ${shop.gst_number}`);
  if (shop?.fssai_number) headerLines.push(`FSSAI: ${shop.fssai_number}`);

  const metaLines = [
    `*Bill:* ${bill.bill_number}`,
    `*Date:* ${new Date(bill.created_at).toLocaleString('en-IN')}`,
    `*Customer:* ${bill.customer_name}`,
    `*Payment:* ${bill.payment_method}`,
  ];

  const itemLines =
    items.length > 0
      ? items.map(
          (item) => `• ${item.product_name} × ${item.quantity} — ${money(item.line_total)}`
        )
      : ['(No line items)'];

  const totalLines = [`Subtotal: ${money(bill.subtotal)}`];
  if (bill.discount > 0) {
    totalLines.push(`Discount: -${money(bill.discount)}`);
  }
  totalLines.push(`Tax (${taxRatePct}%): ${money(bill.tax)}`);
  totalLines.push(`*TOTAL: ${money(bill.total)}*`);

  const divider = '------------------------';
  return [
    ...headerLines,
    divider,
    ...metaLines,
    divider,
    ...itemLines,
    divider,
    ...totalLines,
    '',
    'Thank you! Visit again!',
  ].join('\n');
}

export function getWhatsAppBillUrl({
  bill,
  items,
  shop,
  phoneOverride,
}: {
  bill: Bill;
  items: BillItem[];
  shop: Shop | null;
  phoneOverride?: string;
}): string {
  const text = buildWhatsAppBillText({ bill, items, shop });
  const rawPhone = phoneOverride ?? bill.customer_phone ?? '';
  const normalized = normalizeWhatsAppPhone(rawPhone, shop?.currency_code);
  const encoded = encodeURIComponent(text);
  return normalized ? `https://wa.me/${normalized}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

