import type { Bill, BillItem, Shop } from '@/lib/types';
import { formatMoney } from '@/lib/shop-context';

interface PrintOptions {
  bill: Bill;
  items: BillItem[];
  shop: Shop | null;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function printReceipt({ bill, items, shop }: PrintOptions) {
  const symbol = shop?.currency_symbol ?? '₹';
  const money = (v: number) => formatMoney(v, shop);
  const taxRatePct = shop?.tax_rate ?? 5;

  const rows = items
    .map(
      (item) => `
        <tr>
          <td>${escapeHtml(item.product_name)}<span class="qty">${item.quantity} &times; ${money(item.unit_price)}</span></td>
          <td class="right">${money(item.line_total)}</td>
        </tr>`
    )
    .join('');

  const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${escapeHtml(bill.bill_number)}</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: 'Courier New', monospace;
    width: 80mm;
    margin: 0 auto;
    padding: 6mm 4mm;
    color: #000;
    font-size: 12px;
    line-height: 1.5;
  }
  h1 { font-size: 16px; text-align: center; letter-spacing: 1px; }
  .reg { text-align: center; font-size: 11px; color: #222; margin-top: 2px; }
  .meta, .divider { border-bottom: 1px dashed #000; }
  .meta { padding: 6px 0; margin-bottom: 6px; }
  .divider { margin: 6px 0; }
  .row { display: flex; justify-content: space-between; }
  .muted { font-size: 11px; color: #333; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 3px 0; vertical-align: top; }
  .right { text-align: right; white-space: nowrap; }
  .qty { display: block; font-size: 10px; color: #333; }
  .total td { font-size: 15px; font-weight: bold; padding-top: 6px; }
  .thanks { text-align: center; margin-top: 10px; font-size: 11px; }
  @page { margin: 0; }
  @media print { body { width: 80mm; } }
</style>
</head>
<body>
  <h1>${escapeHtml(shop?.name ?? 'My Shop')}</h1>
  ${shop?.address ? `<p class="reg">${escapeHtml(shop.address)}</p>` : ''}
  ${shop?.phone ? `<p class="reg">Ph: ${escapeHtml(shop.phone)}</p>` : ''}
  ${shop?.gst_number ? `<p class="reg">GSTIN: ${escapeHtml(shop.gst_number)}</p>` : ''}
  ${shop?.fssai_number ? `<p class="reg">FSSAI: ${escapeHtml(shop.fssai_number)}</p>` : ''}
  <p class="thanks">Billing &amp; Inventory</p>
  <div class="meta">
    <div class="row"><span>Bill</span><span>${escapeHtml(bill.bill_number)}</span></div>
    <div class="row"><span>Date</span><span>${new Date(bill.created_at).toLocaleString('en-IN')}</span></div>
    <div class="row"><span>Customer</span><span>${escapeHtml(bill.customer_name)}</span></div>
  </div>
  <table>
    ${rows}
  </table>
  <div class="divider"></div>
  <div class="row muted"><span>Total Price</span><span>${money(bill.subtotal)}</span></div>
  ${
    bill.discount > 0
      ? `<div class="row muted"><span>Discount</span><span>-${money(bill.discount)}</span></div>
         <div class="row muted"><span>Offer Price</span><span>${money(Math.max(bill.subtotal - bill.discount, 0))}</span></div>`
      : ''
  }
  <div class="row muted"><span>Tax (${taxRatePct}%)</span><span>${money(bill.tax)}</span></div>
  <table class="total">
    <tr><td>TOTAL (${escapeHtml(bill.payment_method)})</td><td class="right">${money(bill.total)}</td></tr>
  </table>
  <p class="thanks">Thank you! Visit again!</p>
</body>
</html>`;

  const win = window.open('', '_blank', 'width=420,height=640');
  if (!win) {
    alert('Please allow pop-ups to print bills.');
    return;
  }
  win.document.write(html);
  win.document.close();
  win.focus();
  win.print();
}
