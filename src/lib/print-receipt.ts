import type { Bill, BillItem, Shop } from '@/lib/types';
import { formatMoney } from '@/lib/shop-context';
import {
  getBillCustomerNote,
  getBillKotTokens,
  parseBillReceiptMeta,
  resolvePosBillConfig,
} from '@/lib/pos-bill-config';
import { classifyBillOrderType, extractBillTableLabel } from '@/lib/dine-in';
import {
  buildKotEscPos,
  buildReceiptEscPos,
  getPairedPrinter,
  sendEscPosToRole,
} from '@/lib/usb-printer';

function scopeSelectors(selectorText: string): string {
  const ROOT_SEL = '#bb-print-sheet .bb-print-doc';
  return selectorText
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((sel) => {
      if (sel === 'html' || sel === 'body') return ROOT_SEL;
      if (sel === '*') return `${ROOT_SEL}, ${ROOT_SEL} *`;
      if (sel.startsWith('body ') || sel.startsWith('html ')) {
        return `${ROOT_SEL} ${sel.slice(sel.indexOf(' ') + 1).trim()}`;
      }
      return `${ROOT_SEL} ${sel}`;
    })
    .join(', ');
}

function splitScopedCss(rawCss: string): { pageCss: string; scopedBodyCss: string } {
  const cleaned = rawCss.replace(/\/\*[\s\S]*?\*\//g, '');
  const pageRules: string[] = [];
  const scopedRules: string[] = [];

  const processBlock = (css: string) => {
    let i = 0;
    const len = css.length;
    while (i < len) {
      const openIdx = css.indexOf('{', i);
      if (openIdx === -1) break;
      const header = css.slice(i, openIdx).trim();

      let depth = 1;
      let j = openIdx + 1;
      while (j < len && depth > 0) {
        if (css[j] === '{') depth += 1;
        else if (css[j] === '}') depth -= 1;
        j += 1;
      }

      const inner = css.slice(openIdx + 1, j - 1);
      i = j;

      if (!header) continue;
      if (/^@page\b/i.test(header)) {
        pageRules.push(`${header} { ${inner} }`);
      } else if (/^@media\b/i.test(header)) {
        if (/print/i.test(header)) {
          processBlock(inner);
        } else {
          scopedRules.push(`${header} { ${splitScopedCss(inner).scopedBodyCss} }`);
        }
      } else if (header.startsWith('@')) {
        scopedRules.push(`${header} { ${inner} }`);
      } else {
        const scopedSel = scopeSelectors(header);
        if (scopedSel) {
          scopedRules.push(`${scopedSel} { ${inner} }`);
        }
      }
    }
  };

  processBlock(cleaned);
  return {
    pageCss: pageRules.join('\n'),
    scopedBodyCss: scopedRules.join('\n'),
  };
}

export function printHtmlInSameTab(html: string): void {
  const SHEET_ID = 'bb-print-sheet';
  const STYLE_ID = 'bb-print-host-style';
  document.getElementById(SHEET_ID)?.remove();
  document.getElementById(STYLE_ID)?.remove();

  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const rawCss = Array.from(parsed.querySelectorAll('style'))
    .map((el) => el.textContent ?? '')
    .join('\n');
  const { pageCss, scopedBodyCss } = splitScopedCss(rawCss);

  const styleEl = document.createElement('style');
  styleEl.id = STYLE_ID;
  styleEl.textContent = `
#${SHEET_ID} {
  display: none !important;
}
${pageCss}
@media print {
  body > *:not(#${SHEET_ID}) {
    display: none !important;
  }
  html, body {
    margin: 0 !important;
    padding: 0 !important;
    background: #fff !important;
    width: auto !important;
    height: auto !important;
    overflow: visible !important;
  }
  #${SHEET_ID} {
    display: block !important;
    width: 100% !important;
    background: #fff !important;
  }
  #${SHEET_ID} .toolbar,
  #${SHEET_ID} .no-print {
    display: none !important;
  }
${scopedBodyCss}
}
`;

  const sheetContainer = document.createElement('div');
  sheetContainer.id = SHEET_ID;
  const docWrapper = document.createElement('div');
  docWrapper.className = 'bb-print-doc';
  docWrapper.innerHTML = parsed.body?.innerHTML ?? html;
  sheetContainer.appendChild(docWrapper);

  document.head.appendChild(styleEl);
  document.body.appendChild(sheetContainer);

  const prevTitle = document.title;
  const nextTitle = parsed.title?.trim();
  if (nextTitle) {
    document.title = nextTitle;
  }

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (nextTitle && document.title === nextTitle) {
      document.title = prevTitle;
    }
    sheetContainer.remove();
    styleEl.remove();
  };

  window.addEventListener(
    'afterprint',
    () => {
      setTimeout(cleanup, 1500);
    },
    { once: true }
  );

  setTimeout(() => {
    window.focus();
    window.print();
  }, 60);

  setTimeout(cleanup, 120_000);
}

const KOT_PREF_KEY = 'bb_pos_print_kot';
const POS_FONT_SIZE_KEY = 'bb_pos_print_font_size';

export type PosFontSize = 10 | 12 | 14 | 16;

export const DEFAULT_POS_FONT_SIZE: PosFontSize = 12;

export const POS_FONT_SIZE_OPTIONS: { value: PosFontSize; label: string }[] = [
  { value: 10, label: 'Compact (10px)' },
  { value: 12, label: 'Standard (12px)' },
  { value: 14, label: 'Large (14px)' },
  { value: 16, label: 'Extra Large (16px)' },
];

  export function normalizePosFontSize(size?: number | null): PosFontSize {
    if (size === 10 || size === 12 || size === 14 || size === 16) return size;
    return DEFAULT_POS_FONT_SIZE;
  }

  export function getPosFontSize(shop?: Shop | null): PosFontSize {
    if (shop?.pos_font_size !== undefined && shop?.pos_font_size !== null) {
      return normalizePosFontSize(shop.pos_font_size);
    }
    try {
      const raw = Number(window.localStorage.getItem(POS_FONT_SIZE_KEY));
      if (raw === 10 || raw === 12 || raw === 14 || raw === 16) return raw;
      return DEFAULT_POS_FONT_SIZE;
    } catch {
      return DEFAULT_POS_FONT_SIZE;
    }
  }

  export function setPosFontSize(size: PosFontSize): void {
    try {
      window.localStorage.setItem(POS_FONT_SIZE_KEY, String(size));
    } catch {
      // Ignore storage errors
    }
  }

  export function isKotEnabled(): boolean {
    try {
      const raw = window.localStorage.getItem(KOT_PREF_KEY);
      if (raw === null) return true; // Enabled by default
      return raw === 'true';
    } catch {
      return true;
    }
  }

  export function setKotEnabled(enabled: boolean): void {
    try {
      window.localStorage.setItem(KOT_PREF_KEY, enabled ? 'true' : 'false');
    } catch {
      // Ignore storage errors
    }
  }

  function getKotToken(billNumber: string): string {
    const parts = (billNumber || '').split('-').filter(Boolean);
    const tail = parts[parts.length - 1] ?? billNumber;
    return tail || '001';
  }

  interface PrintOptions {
    bill: Bill;
    items: BillItem[];
    shop: Shop | null;
    includeKot?: boolean;
    kotNote?: string;
    kotItems?: { product_name: string; quantity: number }[];
    kotTokens?: string[];
    kotTokenNo?: string;
    customerNotes?: string;
    fontSize?: PosFontSize;
    duplicate?: boolean;
  }

  export interface KotPrintOptions {
    bill?: Bill;
    customerName?: string;
    items: Pick<BillItem, 'product_name' | 'quantity'>[];
    shop: Shop | null;
    kotNote?: string;
    tokenNo?: string;
    orderMode?: 'dine-in' | 'pickup' | 'counter';
    tableLabel?: string | null;
    fontSize?: PosFontSize;
  }

  function resolveKotMetadata({
    bill,
    customerName,
    kotNote,
    tokenNo,
    orderMode,
    tableLabel,
  }: Pick<
    KotPrintOptions,
    'bill' | 'customerName' | 'kotNote' | 'tokenNo' | 'orderMode' | 'tableLabel'
  >) {
    const now = bill ? new Date(bill.created_at) : new Date();
    const dateStr = now.toLocaleDateString('en-GB');
    const timeStr = now.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    const billRef =
      bill?.bill_number ??
      `KOT-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
    const token =
      (tokenNo && tokenNo.trim()) ||
      (bill ? getKotToken(bill.bill_number) : billRef.replace(/^KOT-/, ''));
    const kotRefLabel = tokenNo?.trim() ? `KOT #${token}` : billRef;

    const rawCustomer = (customerName ?? bill?.customer_name ?? '').trim();
    const resolvedTable =
      (tableLabel && tableLabel.trim()) || extractBillTableLabel(rawCustomer) || '';
    const inferredMode: 'dine-in' | 'pickup' | 'counter' =
      orderMode ??
      (resolvedTable
        ? 'dine-in'
        : bill
          ? classifyBillOrderType(bill)
          : /\(\s*Pickup\s*\)|^Pickup$/i.test(rawCustomer)
            ? 'pickup'
            : 'counter');
    const modeLabel =
      inferredMode === 'dine-in'
        ? 'DINE IN'
        : inferredMode === 'pickup'
          ? 'PICKUP'
          : 'COUNTER';

    const cleanCustomer = rawCustomer
      .replace(/\(\s*Table\s+\d+\s*\)/gi, '')
      .replace(/\(\s*Dine-In\s*\)/gi, '')
      .replace(/\(\s*Pickup\s*\)/gi, '')
      .replace(/^Table\s+\d+\s*$/gi, '')
      .replace(/^(Pickup|Walk-in)$/gi, '')
      .trim();

    const rawNote = (kotNote || '').trim();
    const noteClean =
      rawNote && rawNote.toLowerCase() !== resolvedTable.toLowerCase() ? rawNote : '';

    return {
      dateTimeText: `${dateStr} ${timeStr}`,
      billRef,
      token,
      kotRefLabel,
      resolvedTable,
      inferredMode,
      modeLabel,
      cleanCustomer,
      noteClean,
    };
  }

  function renderKotSectionHtml({
    bill,
    customerName,
    items,
    kotNote,
    tokenNo,
    orderMode,
    tableLabel,
    withCutHeader,
  }: KotPrintOptions & { withCutHeader: boolean }): string {
    const k = resolveKotMetadata({
      bill,
      customerName,
      kotNote,
      tokenNo,
      orderMode,
      tableLabel,
    });

    const kotRows = items
      .map(
        (item, idx) => `
        <tr class="kot-item-row">
          <td class="kot-sl">${idx + 1}</td>
          <td class="kot-name">${escapeHtml(item.product_name)}</td>
          <td class="kot-qty">${item.quantity}</td>
        </tr>`
      )
      .join('');

    return `
    ${withCutHeader
        ? `<div class="kot-cut-line"><span>&#9986; - - - CUT HERE - KOT - - - &#9986;</span></div>`
        : ''
      }
    <section class="kot-section${withCutHeader ? ' kot-page-break' : ''}">
      <div class="kot-title">KOT</div>
      <div class="kot-top-row">
        <span>${escapeHtml(k.kotRefLabel)}</span>
        <span>${escapeHtml(k.dateTimeText)}</span>
      </div>
      <div class="kot-solid-line"></div>
      <div class="kot-meta">
        <div class="kot-meta-row">
          <span class="kot-meta-lbl">Order Type :</span>
          <span class="kot-mode-bold">${escapeHtml(k.modeLabel)}</span>
        </div>
        ${k.cleanCustomer
          ? `<div class="kot-meta-row"><span class="kot-meta-lbl">Customer :</span><span>${escapeHtml(k.cleanCustomer)}</span></div>`
          : ''
        }
        ${k.resolvedTable
          ? `<div class="kot-meta-row"><span class="kot-meta-lbl">Table No. :</span><span>${escapeHtml(k.resolvedTable)}</span></div>`
          : ''
        }
        ${k.noteClean
          ? `<div class="kot-meta-row"><span class="kot-meta-lbl kot-note-bold">Note :</span><span class="kot-note-bold">${escapeHtml(k.noteClean)}</span></div>`
          : ''
        }
      </div>
      <div class="kot-solid-line"></div>
      <table class="kot-table">
        <thead>
          <tr>
            <th class="kot-sl-h">Sl.No</th>
            <th class="kot-name-h">Item Name</th>
            <th class="kot-qty-h">Qty.</th>
          </tr>
        </thead>
        <tbody>
          ${kotRows}
        </tbody>
      </table>
      <div class="kot-solid-line"></div>
      <div class="kot-total-items">Total Items : &nbsp; ${items.length}</div>
      <div class="kot-dash-end"></div>
    </section>
  `;
  }

  export function printKot({
    bill,
    customerName,
    items,
    shop,
    kotNote,
    tokenNo,
    orderMode,
    tableLabel,
    fontSize,
  }: KotPrintOptions) {
    const baseFont = fontSize ?? getPosFontSize(shop);
    const k = resolveKotMetadata({
      bill,
      customerName,
      kotNote,
      tokenNo,
      orderMode,
      tableLabel,
    });
    const targetRole = k.inferredMode === 'dine-in' ? 'kitchen' : 'reception';
    const targetTag = targetRole === 'kitchen' ? 'KITCHEN' : 'RECEPTION';

    const kotHtml = renderKotSectionHtml({
      bill,
      customerName,
      items,
      shop,
      kotNote,
      tokenNo: k.token,
      orderMode: k.inferredMode,
      tableLabel: k.resolvedTable,
      withCutHeader: false,
    });

    const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>KOT-${escapeHtml(k.token)} [${targetTag}] (${escapeHtml(k.billRef)})</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: Arial, Helvetica, sans-serif;
    width: 80mm;
    margin: 0 auto;
    padding: 5mm 4mm;
    color: #000;
    font-size: ${baseFont}px;
    line-height: 1.45;
  }
  .kot-section { width: 100%; }
  .kot-title {
    text-align: center;
    font-size: ${baseFont + 5}px;
    font-weight: 800;
    letter-spacing: 1px;
    margin-bottom: 4px;
  }
  .kot-top-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 6px;
    font-size: ${Math.max(baseFont - 1, 9)}px;
    margin-bottom: 4px;
  }
  .kot-solid-line { border-top: 1px solid #000; margin: 4px 0; }
  .kot-meta { padding: 2px 0; font-size: ${baseFont}px; }
  .kot-meta-row { display: flex; align-items: baseline; gap: 6px; padding: 1.5px 0; }
  .kot-meta-lbl { min-width: 78px; flex-shrink: 0; }
  .kot-mode-bold { font-weight: 800; letter-spacing: 0.4px; }
  .kot-note-bold { font-weight: 700; word-break: break-word; }
  .kot-table { width: 100%; border-collapse: collapse; font-size: ${baseFont}px; }
  .kot-table th {
    font-weight: normal;
    padding: 2px 0 4px;
    border-bottom: 1px solid #000;
  }
  .kot-sl-h { text-align: center; width: 38px; }
  .kot-name-h { text-align: left; padding-left: 6px; }
  .kot-qty-h { text-align: center; width: 38px; }
  .kot-item-row td { padding: 2.5px 0; vertical-align: top; }
  .kot-sl { text-align: center; width: 38px; }
  .kot-name { padding-left: 6px; word-break: break-word; }
  .kot-qty { text-align: center; width: 38px; }
  .kot-total-items {
    text-align: right;
    font-size: ${baseFont + 1}px;
    font-weight: bold;
    padding: 3px 4px;
  }
  .kot-dash-end { border-top: 1px dashed #000; margin-top: 2px; }
  @page { margin: 0; }
  @media print {
    body { width: 80mm; }
  }
</style>
</head>
<body>
  ${kotHtml}
</body>
</html>`;

    const paired = getPairedPrinter(targetRole, shop?.id);
    if (!paired) {
      printHtmlInSameTab(html);
      return;
    }

    const escPosBytes = buildKotEscPos({
      kotRef: k.kotRefLabel,
      dateTimeText: k.dateTimeText,
      modeLabel: k.modeLabel,
      cleanCustomer: k.cleanCustomer,
      tableLabel: k.resolvedTable,
      noteClean: k.noteClean,
      items: items.map((it) => ({ product_name: it.product_name, quantity: it.quantity })),
    });

    void sendEscPosToRole(targetRole, escPosBytes, shop?.id).then((res) => {
      if (!res.ok) {
        printHtmlInSameTab(html);
      }
    });
  }

export interface GstInvoiceOptions {
    bill: Bill;
    items: BillItem[];
    shop: Shop | null;
    supplyType: 'intra' | 'inter';
    buyerName: string;
    buyerGstin: string;
    buyerPhone: string;
    buyerAddress: string;
    placeOfSupply: string;
    hsnCode: string;
    auditNote: string;
  }

  function escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function round2(n: number): number {
    return Math.round((n + Number.EPSILON) * 100) / 100;
  }

  const ONES = [
    '',
    'One',
    'Two',
    'Three',
    'Four',
    'Five',
    'Six',
    'Seven',
    'Eight',
    'Nine',
    'Ten',
    'Eleven',
    'Twelve',
    'Thirteen',
    'Fourteen',
    'Fifteen',
    'Sixteen',
    'Seventeen',
    'Eighteen',
    'Nineteen',
  ];
  const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function twoDigitsToWords(n: number): string {
    if (n < 20) return ONES[n] ?? '';
    const t = TENS[Math.floor(n / 10)] ?? '';
    const o = ONES[n % 10] ?? '';
    return o ? `${t} ${o}` : t;
  }

  function threeDigitsToWords(n: number): string {
    const h = Math.floor(n / 100);
    const rem = n % 100;
    const parts: string[] = [];
    if (h > 0) parts.push(`${ONES[h]} Hundred`);
    if (rem > 0) parts.push(twoDigitsToWords(rem));
    return parts.join(' ');
  }

  function indianIntToWords(num: number): string {
    if (num <= 0) return 'Zero';
    const crore = Math.floor(num / 10000000);
    const lakh = Math.floor((num % 10000000) / 100000);
    const thousand = Math.floor((num % 100000) / 1000);
    const rest = num % 1000;
    const parts: string[] = [];
    if (crore > 0) parts.push(`${indianIntToWords(crore)} Crore`);
    if (lakh > 0) parts.push(`${twoDigitsToWords(lakh)} Lakh`);
    if (thousand > 0) parts.push(`${twoDigitsToWords(thousand)} Thousand`);
    if (rest > 0) parts.push(threeDigitsToWords(rest));
    return parts.join(' ').trim();
  }

  function formatAmountInWords(amount: number, currencyCode: string): string {
    const clean = round2(Math.max(amount, 0));
    const whole = Math.floor(clean);
    const fraction = Math.round((clean - whole) * 100);
    const code = (currencyCode || 'INR').toUpperCase();
    const unitName = code === 'INR' ? 'Rupees' : code;
    const subUnit = code === 'INR' ? 'Paise' : 'Cents';
    const wholeWords = indianIntToWords(whole);
    if (fraction > 0) {
      return `${unitName} ${wholeWords} and ${twoDigitsToWords(fraction)} ${subUnit} Only`;
    }
    return `${unitName} ${wholeWords} Only`;
  }

  export function printReceipt({
    bill,
    items,
    shop,
    includeKot,
    kotNote,
    kotItems,
    kotTokens,
    kotTokenNo,
    customerNotes,
    fontSize,
    duplicate,
  }: PrintOptions) {
    const baseFont = fontSize ?? getPosFontSize(shop);
    const cfg = resolvePosBillConfig(shop);
    const meta = parseBillReceiptMeta(bill);
    const resolvedTokens =
      kotTokens && kotTokens.length > 0 ? kotTokens : getBillKotTokens(bill.bill_number);
    const tokenDisplayText =
      resolvedTokens.length > 0 ? resolvedTokens.join(', ') : meta.tokenNoDisplay;
    const resolvedNotes = (
      customerNotes ??
      getBillCustomerNote(bill.bill_number) ??
      kotNote ??
      ''
    ).trim();
    const money = (v: number) => formatMoney(v, shop);
    const numFmt = (v: number) => v.toFixed(2);
    const taxRatePct = shop?.tax_rate ?? 5;
    const kotList = kotItems ?? items;
    const isDineIn = classifyBillOrderType(bill) === 'dine-in';
    const shouldIncludeKot = (includeKot ?? Boolean(shop?.kot_enabled)) && kotList.length > 0;
    const receptionPaired = getPairedPrinter('reception', shop?.id);
    const kitchenPaired = getPairedPrinter('kitchen', shop?.id);
    const attachKotToBill =
      shouldIncludeKot && (!isDineIn || (!kitchenPaired && !receptionPaired));
    const totalQty = items.reduce((sum, item) => sum + item.quantity, 0);

    const rows = items
      .map(
        (item) => `
        <tr>
          <td class="col-item">${escapeHtml(item.product_name)}</td>
          <td class="col-qty right">${item.quantity}</td>
          <td class="col-price right">${numFmt(item.unit_price)}</td>
          <td class="col-amt right">${numFmt(item.line_total)}</td>
        </tr>`
      )
      .join('');

    const kotSection = attachKotToBill
      ? renderKotSectionHtml({
          bill,
          customerName: bill.customer_name,
          items: kotList,
          shop,
          kotNote: resolvedNotes || kotNote,
          tokenNo: kotTokenNo ?? resolvedTokens[resolvedTokens.length - 1],
          withCutHeader: true,
        })
      : '';

    const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${escapeHtml(bill.bill_number)} [RECEPTION]${attachKotToBill ? ' + KOT' : ''}</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: Arial, Helvetica, sans-serif;
    width: 80mm;
    margin: 0 auto;
    padding: 5mm 4mm;
    color: #000;
    font-size: ${baseFont}px;
    line-height: 1.4;
  }
  h1 { font-size: ${baseFont + 3}px; font-weight: bold; text-align: center; }
  .reg { text-align: center; font-size: ${Math.max(baseFont - 1, 9)}px; font-weight: bold; margin-top: 1px; }
  .solid-line { border-top: 1px solid #000; margin: 5px 0; }
  .name-row { font-size: ${baseFont}px; padding: 2px 0; }
  .meta-grid {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 8px;
    font-size: ${Math.max(baseFont - 1, 9)}px;
  }
  .meta-col { flex: 1; }
  .meta-col-right { flex: 1; }
  .bold { font-weight: bold; }
  .row { display: flex; justify-content: space-between; gap: 6px; }
  .muted { font-size: ${Math.max(baseFont - 1, 9)}px; }
  table.items-table { width: 100%; border-collapse: collapse; font-size: ${Math.max(baseFont - 1, 9)}px; }
  table.items-table th {
    text-align: left;
    font-weight: normal;
    padding: 2px 0 4px;
    border-bottom: 1px solid #000;
  }
  table.items-table th.right,
  table.items-table td.right { text-align: right; white-space: nowrap; }
  table.items-table td { padding: 3px 0; vertical-align: top; }
  .col-item { padding-right: 4px; word-break: break-word; }
  .col-qty { width: 28px; padding-left: 2px; }
  .col-price { width: 48px; padding-left: 4px; }
  .col-amt { width: 52px; padding-left: 4px; }
  .subtotal-line {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: ${baseFont}px;
    padding: 2px 0;
  }
  .grand-total {
    text-align: center;
    font-size: ${baseFont + 3}px;
    font-weight: bold;
    padding: 4px 0;
    letter-spacing: 0.2px;
  }
  .notes-box { font-size: ${Math.max(baseFont - 1, 9)}px; padding: 2px 0; word-break: break-word; }
  .footer-block { text-align: center; margin-top: 4px; }
  .footer-fssai { font-size: ${baseFont}px; font-weight: bold; letter-spacing: 0.3px; }
  .footer-gst { font-size: ${Math.max(baseFont - 1, 9)}px; font-weight: bold; margin-bottom: 2px; }
  .footer-msg { font-size: ${baseFont}px; font-weight: bold; margin-top: 3px; }
  .footer-tag { font-size: ${baseFont}px; font-weight: bold; margin-top: 1px; }
  .thanks { text-align: center; margin-top: 8px; font-size: ${Math.max(baseFont - 1, 9)}px; }
  .meta, .divider { border-bottom: 1px dashed #000; }
  .meta { padding: 6px 0; margin-bottom: 6px; }
  .divider { margin: 6px 0; }
  .kot-cut-line {
    text-align: center;
    font-size: ${Math.max(baseFont - 2, 8)}px;
    letter-spacing: 0.4px;
    color: #333;
    border-top: 1px dashed #000;
    margin: 16px 0 12px;
    padding-top: 8px;
  }
  .kot-section { margin-top: 4px; width: 100%; }
  .kot-title {
    text-align: center;
    font-size: ${baseFont + 5}px;
    font-weight: 800;
    letter-spacing: 1px;
    margin-bottom: 4px;
  }
  .kot-top-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 6px;
    font-size: ${Math.max(baseFont - 1, 9)}px;
    margin-bottom: 4px;
  }
  .kot-solid-line { border-top: 1px solid #000; margin: 4px 0; }
  .kot-meta { padding: 2px 0; font-size: ${baseFont}px; }
  .kot-meta-row { display: flex; align-items: baseline; gap: 6px; padding: 1.5px 0; }
  .kot-meta-lbl { min-width: 78px; flex-shrink: 0; }
  .kot-mode-bold { font-weight: 800; letter-spacing: 0.4px; }
  .kot-note-bold { font-weight: 700; word-break: break-word; }
  .kot-table { width: 100%; border-collapse: collapse; font-size: ${baseFont}px; }
  .kot-table th {
    font-weight: normal;
    padding: 2px 0 4px;
    border-bottom: 1px solid #000;
  }
  .kot-sl-h { text-align: center; width: 38px; }
  .kot-name-h { text-align: left; padding-left: 6px; }
  .kot-qty-h { text-align: center; width: 38px; }
  .kot-item-row td { padding: 2.5px 0; vertical-align: top; }
  .kot-sl { text-align: center; width: 38px; }
  .kot-name { padding-left: 6px; word-break: break-word; }
  .kot-qty { text-align: center; width: 38px; }
  .kot-total-items {
    text-align: right;
    font-size: ${baseFont + 1}px;
    font-weight: bold;
    padding: 3px 4px;
  }
  .kot-dash-end { border-top: 1px dashed #000; margin-top: 2px; }
  .dup-banner {
    border: 1px dashed #000;
    text-align: center;
    font-size: ${baseFont}px;
    font-weight: bold;
    letter-spacing: 1.5px;
    padding: 3px 4px;
    margin: 5px 0 3px;
  }
  @page { margin: 0; }
  @media print {
    body { width: 80mm; }
    .kot-cut-line { display: none; }
    .kot-page-break { page-break-before: always; break-before: page; padding-top: 6mm; }
    .kot-banner { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }
</style>
</head>
<body>
  <h1>${escapeHtml(shop?.name ?? 'My Shop')}</h1>
  ${cfg.show_address && shop?.address ? `<p class="reg">${escapeHtml(shop.address)}</p>` : ''}
  ${cfg.show_phone && shop?.phone ? `<p class="reg">Mob :${escapeHtml(shop.phone)}</p>` : ''}
  ${duplicate ? '<div class="dup-banner">DUPLICATE BILL</div>' : ''}
  ${cfg.show_customer_name
        ? `<div class="solid-line"></div>
           <div class="name-row">Name: ${meta.displayName !== 'Walk-in' ? escapeHtml(meta.displayName) : ''}</div>`
        : ''
      }
  <div class="solid-line"></div>
  <div class="meta-grid">
    <div class="meta-col">
      ${cfg.show_date_time ? `<div>Date: ${escapeHtml(meta.datePart)}<br />${escapeHtml(meta.timePart)}</div>` : ''}
      ${cfg.show_cashier && cfg.cashier_name.trim() ? `<div>Cashier: ${escapeHtml(cfg.cashier_name)}</div>` : ''}
      ${cfg.show_token_no ? `<div class="bold">Token No.: ${escapeHtml(tokenDisplayText)}</div>` : ''}
    </div>
    <div class="meta-col-right">
      ${cfg.show_order_type ? `<div class="bold">${escapeHtml(meta.orderTypeLabel)}</div>` : ''}
      ${cfg.show_bill_no ? `<div>Bill No.: ${escapeHtml(meta.billNoDisplay)}</div>` : ''}
    </div>
  </div>
  <div class="solid-line"></div>
  <table class="items-table">
    <thead>
      <tr>
        <th class="col-item">Item</th>
        <th class="col-qty right">Qty.</th>
        <th class="col-price right">Price</th>
        <th class="col-amt right">Amount</th>
      </tr>
    </thead>
    <tbody>
      ${rows}
    </tbody>
  </table>
  <div class="solid-line"></div>
  <div class="subtotal-line">
    <span>${cfg.show_total_qty ? `Total Qty: ${totalQty}` : ''}</span>
    <span>Sub Total&nbsp;&nbsp;${numFmt(bill.subtotal)}</span>
  </div>
  ${cfg.show_tax_discount && bill.discount > 0
        ? `<div class="row muted"><span>Discount</span><span>-${money(bill.discount)}</span></div>`
        : ''
      }
  ${cfg.show_tax_discount && bill.tax > 0
        ? `<div class="row muted"><span>Tax (${taxRatePct}%)</span><span>${money(bill.tax)}</span></div>`
        : ''
      }
  <div class="solid-line"></div>
  <div class="grand-total">Grand Total&nbsp;&nbsp;${money(bill.total)}</div>
  <div class="solid-line"></div>
  ${cfg.show_customer_notes && resolvedNotes
        ? `<div class="notes-box"><span class="bold">Customer Notes:</span> ${escapeHtml(resolvedNotes)}</div><div class="solid-line"></div>`
        : ''
      }
  <div class="footer-block">
    ${cfg.show_gst && shop?.gst_number ? `<div class="footer-gst">GSTIN: ${escapeHtml(shop.gst_number)}</div>` : ''}
    ${cfg.show_fssai && shop?.fssai_number ? `<div class="footer-fssai">FSSAI NO ${escapeHtml(shop.fssai_number)}</div>` : ''}
    ${cfg.show_footer_message && cfg.footer_message.trim()
        ? `<div class="footer-msg">${escapeHtml(cfg.footer_message)}</div>`
        : ''
      }
    ${cfg.show_footer_message && cfg.footer_tagline.trim()
        ? `<div class="footer-tag">${escapeHtml(cfg.footer_tagline)}</div>`
        : ''
      }
  </div>
  ${kotSection}
</body>
</html>`;

  const kotTokenFinal = kotTokenNo ?? resolvedTokens[resolvedTokens.length - 1];

  // For Dine-In: route KOT separately to Kitchen printer when at least one USB printer avoids iframe collision
  if (isDineIn && shouldIncludeKot && (kitchenPaired || receptionPaired)) {
    printKot({
      bill,
      customerName: bill.customer_name,
      items: kotList,
      shop,
      kotNote: resolvedNotes || kotNote,
      tokenNo: kotTokenFinal,
      orderMode: 'dine-in',
    });
  }

  if (!receptionPaired) {
    printHtmlInSameTab(html);
    return;
  }

  const billBytes = buildReceiptEscPos({
    shop,
    cfg,
    bill,
    items,
    displayName: meta.displayName,
    datePart: meta.datePart,
    timePart: meta.timePart,
    orderTypeLabel: meta.orderTypeLabel,
    billNoDisplay: meta.billNoDisplay,
    tokenDisplayText,
    resolvedNotes,
    duplicate,
  });

  void (async () => {
    const res = await sendEscPosToRole('reception', billBytes, shop?.id);
    if (!res.ok) {
      printHtmlInSameTab(html);
      return;
    }
    // Pickup/Counter: print KOT right after the Bill on the same Reception POS printer
    if (attachKotToBill) {
      const k = resolveKotMetadata({
        bill,
        customerName: bill.customer_name,
        kotNote: resolvedNotes || kotNote,
        tokenNo: kotTokenFinal,
      });
      const kotBytes = buildKotEscPos({
        kotRef: k.kotRefLabel,
        dateTimeText: k.dateTimeText,
        modeLabel: k.modeLabel,
        cleanCustomer: k.cleanCustomer,
        tableLabel: k.resolvedTable,
        noteClean: k.noteClean,
        items: kotList.map((it) => ({ product_name: it.product_name, quantity: it.quantity })),
      });
      await sendEscPosToRole('reception', kotBytes, shop?.id);
    }
  })();
}

export function printGstInvoice({
    bill,
    items,
    shop,
    supplyType,
    buyerName,
    buyerGstin,
    buyerPhone,
    buyerAddress,
    placeOfSupply,
    hsnCode,
    auditNote,
  }: GstInvoiceOptions) {
    const money = (v: number) => formatMoney(v, shop);
    const grossSubtotal = round2(bill.subtotal);
    const discountAmt = round2(Math.max(bill.discount, 0));
    const taxableTotal = round2(Math.max(grossSubtotal - discountAmt, 0));
    const taxTotal = round2(Math.max(bill.tax, 0));
    const grandTotal = round2(bill.total);
    const roundOff = round2(grandTotal - round2(taxableTotal + taxTotal));
    const effectiveTaxRate =
      taxableTotal > 0 && taxTotal > 0 ? round2((taxTotal / taxableTotal) * 100) : 0;
    const halfRate = round2(effectiveTaxRate / 2);

    const cgstTotal = supplyType === 'intra' ? round2(taxTotal / 2) : 0;
    const sgstTotal = supplyType === 'intra' ? round2(taxTotal - cgstTotal) : 0;
    const igstTotal = supplyType === 'inter' ? taxTotal : 0;

    const normalizedItems: BillItem[] =
      items.length > 0
        ? items
        : [
          {
            product_id: null,
            product_name: `Consolidated Sale (${bill.bill_number})`,
            quantity: 1,
            unit_price: grossSubtotal,
            line_total: grossSubtotal,
          },
        ];

    const rawItemsSum = normalizedItems.reduce((sum, it) => sum + Number(it.line_total || 0), 0);
    let allocatedGross = 0;
    let allocatedTaxable = 0;
    let allocatedTax = 0;

    const lineRowsHtml = normalizedItems
      .map((item, idx) => {
        const isLast = idx === normalizedItems.length - 1;
        const share =
          rawItemsSum > 0 ? Number(item.line_total || 0) / rawItemsSum : 1 / normalizedItems.length;
        const lineGross = isLast
          ? round2(grossSubtotal - allocatedGross)
          : round2(grossSubtotal * share);
        const lineTaxable = isLast
          ? round2(taxableTotal - allocatedTaxable)
          : round2(taxableTotal * share);
        const lineTax = isLast ? round2(taxTotal - allocatedTax) : round2(taxTotal * share);
        const lineDiscount = round2(Math.max(lineGross - lineTaxable, 0));
        allocatedGross = round2(allocatedGross + lineGross);
        allocatedTaxable = round2(allocatedTaxable + lineTaxable);
        allocatedTax = round2(allocatedTax + lineTax);

        const lineCgst = supplyType === 'intra' ? round2(lineTax / 2) : 0;
        const lineSgst = supplyType === 'intra' ? round2(lineTax - lineCgst) : 0;
        const lineIgst = supplyType === 'inter' ? lineTax : 0;
        const lineTotal = round2(lineTaxable + lineTax);

        const taxCells =
          supplyType === 'intra'
            ? `<td class="num">${money(lineCgst)}<span class="sub-rate">${halfRate}%</span></td>
             <td class="num">${money(lineSgst)}<span class="sub-rate">${halfRate}%</span></td>`
            : `<td class="num">${money(lineIgst)}<span class="sub-rate">${effectiveTaxRate}%</span></td>`;

        return `
        <tr>
          <td class="center">${idx + 1}</td>
          <td><strong>${escapeHtml(item.product_name)}</strong></td>
          <td class="center mono">${escapeHtml(hsnCode.trim() || '—')}</td>
          <td class="num">${item.quantity}</td>
          <td class="num">${money(item.unit_price)}</td>
          <td class="num">${lineDiscount > 0 ? `-${money(lineDiscount)}` : '—'}</td>
          <td class="num">${money(lineTaxable)}</td>
          ${taxCells}
          <td class="num strong">${money(lineTotal)}</td>
        </tr>`;
      })
      .join('');

    const taxHeaders =
      supplyType === 'intra'
        ? `<th class="num">CGST</th><th class="num">SGST</th>`
        : `<th class="num">IGST</th>`;

    const taxBreakdownSummary =
      supplyType === 'intra'
        ? `<tr>
          <td class="mono">${escapeHtml(hsnCode.trim() || 'All Items')}</td>
          <td class="num">${money(taxableTotal)}</td>
          <td class="num">${halfRate}%</td>
          <td class="num">${money(cgstTotal)}</td>
          <td class="num">${halfRate}%</td>
          <td class="num">${money(sgstTotal)}</td>
          <td class="num strong">${money(taxTotal)}</td>
        </tr>`
        : `<tr>
          <td class="mono">${escapeHtml(hsnCode.trim() || 'All Items')}</td>
          <td class="num">${money(taxableTotal)}</td>
          <td class="num">${effectiveTaxRate}%</td>
          <td class="num">${money(igstTotal)}</td>
          <td class="num strong">${money(taxTotal)}</td>
        </tr>`;

    const taxSlabTableHead =
      supplyType === 'intra'
        ? `<tr>
          <th>HSN / SAC</th>
          <th class="num">Taxable Value</th>
          <th class="num">CGST Rate</th>
          <th class="num">CGST Amount</th>
          <th class="num">SGST Rate</th>
          <th class="num">SGST Amount</th>
          <th class="num">Total Tax</th>
        </tr>`
        : `<tr>
          <th>HSN / SAC</th>
          <th class="num">Taxable Value</th>
          <th class="num">IGST Rate</th>
          <th class="num">IGST Amount</th>
          <th class="num">Total Tax</th>
        </tr>`;

    const amountWords = formatAmountInWords(grandTotal, shop?.currency_code ?? 'INR');
    const invoiceDate = new Date(bill.created_at).toLocaleString('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });

    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>GST Tax Invoice - ${escapeHtml(bill.bill_number)}</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif;
    color: #0f172a;
    background: #f1f5f9;
    padding: 20px;
    font-size: 12px;
    line-height: 1.45;
  }
  .toolbar {
    max-width: 210mm;
    margin: 0 auto 14px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    background: #0f172a;
    color: #fff;
    padding: 10px 16px;
    border-radius: 10px;
  }
  .toolbar-actions { display: flex; gap: 8px; }
  .btn {
    border: 0;
    border-radius: 8px;
    padding: 8px 14px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .btn-primary { background: #10b981; color: #022c22; }
  .btn-secondary { background: #334155; color: #f8fafc; }
  .sheet {
    max-width: 210mm;
    margin: 0 auto;
    background: #fff;
    border: 1.5px solid #0f172a;
    padding: 12mm;
  }
  .header-band {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    border-bottom: 2px solid #0f172a;
    padding-bottom: 10px;
    margin-bottom: 10px;
  }
  .doc-title {
    font-size: 20px;
    font-weight: 800;
    letter-spacing: 0.06em;
    color: #0f172a;
  }
  .doc-sub {
    font-size: 10px;
    color: #475569;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    margin-top: 2px;
  }
  .audit-badge {
    border: 1px solid #0f172a;
    padding: 4px 10px;
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }
  .grid-2 {
    display: grid;
    grid-template-columns: 1fr 1fr;
    border: 1px solid #cbd5e1;
    margin-bottom: 10px;
  }
  .box {
    padding: 10px 12px;
  }
  .box + .box {
    border-left: 1px solid #cbd5e1;
  }
  .box-label {
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: #475569;
    margin-bottom: 4px;
  }
  .shop-name { font-size: 15px; font-weight: 700; margin-bottom: 3px; }
  .kv { display: flex; justify-content: space-between; gap: 10px; margin-bottom: 3px; }
  .kv span:first-child { color: #475569; }
  .kv span:last-child { font-weight: 600; text-align: right; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  table {
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 10px;
  }
  th, td {
    border: 1px solid #cbd5e1;
    padding: 6px 7px;
    vertical-align: top;
  }
  th {
    background: #f8fafc;
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: #334155;
    text-align: left;
  }
  .center { text-align: center; }
  .num { text-align: right; white-space: nowrap; }
  .strong { font-weight: 700; }
  .sub-rate { display: block; font-size: 9px; color: #64748b; }
  .summary-wrap {
    display: grid;
    grid-template-columns: 1.25fr 0.95fr;
    gap: 10px;
    margin-bottom: 10px;
  }
  .words-box {
    border: 1px solid #cbd5e1;
    padding: 9px 11px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 8px;
  }
  .totals-table { margin-bottom: 0; }
  .totals-table td { padding: 5px 8px; }
  .grand-row td {
    background: #0f172a;
    color: #fff;
    font-size: 13px;
    font-weight: 700;
  }
  .footer-grid {
    display: grid;
    grid-template-columns: 1.3fr 0.7fr;
    border: 1px solid #cbd5e1;
    margin-top: 8px;
  }
  .sign-box {
    border-left: 1px solid #cbd5e1;
    padding: 10px 12px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    min-height: 78px;
    text-align: right;
  }
  .copyright {
    text-align: center;
    font-size: 10px;
    color: #64748b;
    margin-top: 10px;
  }
  @page { size: A4; margin: 10mm; }
  @media print {
    body { background: #fff; padding: 0; }
    .toolbar { display: none !important; }
    .sheet { border: 1.5px solid #0f172a; max-width: none; width: 100%; }
  }
</style>
</head>
<body>
  <div class="toolbar no-print">
    <div>
      <strong>GST Tax Invoice (CA Audit Ready)</strong>
      <span style="margin-left:10px;font-size:11px;color:#94a3b8;">${escapeHtml(bill.bill_number)}</span>
    </div>
    <div class="toolbar-actions">
      <button type="button" class="btn btn-primary" onclick="window.print()">Print / Save PDF</button>
      <button type="button" class="btn btn-secondary" onclick="window.close()">Close</button>
    </div>
  </div>

  <div class="sheet">
    <div class="header-band">
      <div>
        <div class="doc-title">TAX INVOICE</div>
        <div class="doc-sub">Original for Recipient &middot; CA / GST Audit Copy</div>
      </div>
      <div class="audit-badge">
        ${supplyType === 'intra' ? 'Intra-State (CGST + SGST)' : 'Inter-State (IGST)'}
      </div>
    </div>

    <div class="grid-2">
      <div class="box">
        <div class="box-label">Supplier Details</div>
        <div class="shop-name">${escapeHtml(shop?.name ?? 'My Shop')}</div>
        ${shop?.address ? `<p>${escapeHtml(shop.address)}</p>` : ''}
        ${shop?.phone ? `<p>Mobile: ${escapeHtml(shop.phone)}</p>` : ''}
        <p style="margin-top:4px;"><strong>GSTIN:</strong> <span class="mono">${escapeHtml(shop?.gst_number || 'Not Provided (Update in Settings)')}</span></p>
        ${shop?.fssai_number ? `<p><strong>FSSAI:</strong> <span class="mono">${escapeHtml(shop.fssai_number)}</span></p>` : ''}
      </div>
      <div class="box">
        <div class="box-label">Invoice &amp; Audit Metadata</div>
        <div class="kv"><span>Invoice No.</span><span class="mono">${escapeHtml(bill.bill_number)}</span></div>
        <div class="kv"><span>Invoice Date</span><span>${escapeHtml(invoiceDate)}</span></div>
        <div class="kv"><span>Payment Mode</span><span>${escapeHtml(bill.payment_method)}</span></div>
        <div class="kv"><span>Supply Type</span><span>${supplyType === 'intra' ? 'Intra-State' : 'Inter-State'}</span></div>
        ${placeOfSupply.trim() ? `<div class="kv"><span>Place of Supply</span><span>${escapeHtml(placeOfSupply.trim())}</span></div>` : ''}
      </div>
    </div>

    <div class="grid-2">
      <div class="box">
        <div class="box-label">Billed To / Buyer Details</div>
        <div class="shop-name" style="font-size:13px;">${escapeHtml(buyerName.trim() || bill.customer_name || 'Walk-in Customer')}</div>
        ${buyerAddress.trim() ? `<p>${escapeHtml(buyerAddress.trim())}</p>` : ''}
        ${buyerPhone.trim() ? `<p>Mobile: ${escapeHtml(buyerPhone.trim())}</p>` : ''}
        <p style="margin-top:3px;"><strong>Buyer GSTIN:</strong> <span class="mono">${escapeHtml(buyerGstin.trim() || 'Unregistered / B2C')}</span></p>
      </div>
      <div class="box">
        <div class="box-label">Audit Reference / Notes</div>
        <p>${escapeHtml(auditNote.trim() || 'Generated from recorded POS bill totals for CA and GST compliance audit.')}</p>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th class="center" style="width:34px;">Sr.</th>
          <th>Item Description</th>
          <th class="center" style="width:76px;">HSN/SAC</th>
          <th class="num" style="width:48px;">Qty</th>
          <th class="num">Rate</th>
          <th class="num">Discount</th>
          <th class="num">Taxable Amt</th>
          ${taxHeaders}
          <th class="num">Total</th>
        </tr>
      </thead>
      <tbody>
        ${lineRowsHtml}
      </tbody>
    </table>

    <div class="summary-wrap">
      <div class="words-box">
        <div>
          <div class="box-label">Total Invoice Value (In Words)</div>
          <p class="strong">${escapeHtml(amountWords)}</p>
        </div>
        <div>
          <div class="box-label">Tax Summary (Rate-Wise Reconciliation)</div>
          <table style="margin-bottom:0;">
            <thead>${taxSlabTableHead}</thead>
            <tbody>${taxBreakdownSummary}</tbody>
          </table>
        </div>
      </div>

      <table class="totals-table">
        <tbody>
          <tr><td>Gross Amount</td><td class="num">${money(grossSubtotal)}</td></tr>
          ${discountAmt > 0 ? `<tr><td>Less: Discount</td><td class="num">-${money(discountAmt)}</td></tr>` : ''}
          <tr><td class="strong">Taxable Value</td><td class="num strong">${money(taxableTotal)}</td></tr>
          ${supplyType === 'intra'
        ? `<tr><td>CGST @ ${halfRate}%</td><td class="num">${money(cgstTotal)}</td></tr>
                 <tr><td>SGST @ ${halfRate}%</td><td class="num">${money(sgstTotal)}</td></tr>`
        : `<tr><td>IGST @ ${effectiveTaxRate}%</td><td class="num">${money(igstTotal)}</td></tr>`
      }
          ${Math.abs(roundOff) >= 0.01 ? `<tr><td>Round Off</td><td class="num">${roundOff > 0 ? '+' : ''}${money(roundOff)}</td></tr>` : ''}
          <tr class="grand-row"><td>Total Invoice Value</td><td class="num">${money(grandTotal)}</td></tr>
        </tbody>
      </table>
    </div>

    <div class="footer-grid">
      <div class="box">
        <div class="box-label">Declaration</div>
        <p style="font-size:11px;color:#334155;">
          We declare that this invoice shows the actual price of the goods/services described and that all particulars are true and correct as per books of account.
        </p>
      </div>
      <div class="sign-box">
        <span style="font-size:11px;font-weight:600;">For ${escapeHtml(shop?.name ?? 'My Shop')}</span>
        <span style="font-size:11px;color:#475569;border-top:1px solid #cbd5e1;padding-top:4px;">Authorised Signatory</span>
      </div>
    </div>

    <p class="copyright">
      Generated via Business Buddy POS &middot; All rights reserved by BB.com since 2026.
    </p>
  </div>
</body>
</html>`;

  printHtmlInSameTab(html);
}

export function printA4Bill({ bill, items, shop }: PrintOptions) {
    const money = (v: number) => formatMoney(v, shop);
    const grossSubtotal = round2(bill.subtotal);
    const discountAmt = round2(Math.max(bill.discount, 0));
    const offerTotal = round2(Math.max(grossSubtotal - discountAmt, 0));
    const taxTotal = round2(Math.max(bill.tax, 0));
    const grandTotal = round2(bill.total);
    const effectiveTaxRate =
      offerTotal > 0 && taxTotal > 0
        ? round2((taxTotal / offerTotal) * 100)
        : shop?.tax_rate ?? 5;
    const amountWords = formatAmountInWords(grandTotal, shop?.currency_code ?? 'INR');
    const billDate = new Date(bill.created_at).toLocaleString('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });

    const normalizedItems: BillItem[] =
      items.length > 0
        ? items
        : [
          {
            product_id: null,
            product_name: `Bill Items (${bill.bill_number})`,
            quantity: 1,
            unit_price: grossSubtotal,
            line_total: grossSubtotal,
          },
        ];

    const rowsHtml = normalizedItems
      .map(
        (item, idx) => `
        <tr>
          <td class="center">${idx + 1}</td>
          <td><strong>${escapeHtml(item.product_name)}</strong></td>
          <td class="num">${item.quantity}</td>
          <td class="num">${money(item.unit_price)}</td>
          <td class="num strong">${money(item.line_total)}</td>
        </tr>`
      )
      .join('');

    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>A4 Bill - ${escapeHtml(bill.bill_number)}</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif;
    color: #0f172a;
    background: #f1f5f9;
    padding: 20px;
    font-size: 12px;
    line-height: 1.5;
  }
  .toolbar {
    max-width: 210mm;
    margin: 0 auto 14px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    background: #0f172a;
    color: #fff;
    padding: 10px 16px;
    border-radius: 10px;
  }
  .toolbar-actions { display: flex; gap: 8px; }
  .btn {
    border: 0;
    border-radius: 8px;
    padding: 8px 14px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .btn-primary { background: #10b981; color: #022c22; }
  .btn-secondary { background: #334155; color: #f8fafc; }
  .sheet {
    max-width: 210mm;
    margin: 0 auto;
    background: #fff;
    border: 1.5px solid #0f172a;
    padding: 14mm;
  }
  .header-band {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    border-bottom: 2px solid #0f172a;
    padding-bottom: 12px;
    margin-bottom: 12px;
  }
  .shop-title { font-size: 20px; font-weight: 800; color: #0f172a; }
  .doc-badge {
    border: 1px solid #0f172a;
    padding: 4px 12px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .grid-2 {
    display: grid;
    grid-template-columns: 1fr 1fr;
    border: 1px solid #cbd5e1;
    margin-bottom: 12px;
  }
  .box { padding: 10px 12px; }
  .box + .box { border-left: 1px solid #cbd5e1; }
  .box-label {
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: #475569;
    margin-bottom: 4px;
  }
  .kv { display: flex; justify-content: space-between; gap: 10px; margin-bottom: 3px; }
  .kv span:first-child { color: #475569; }
  .kv span:last-child { font-weight: 600; text-align: right; }
  table {
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 12px;
  }
  th, td {
    border: 1px solid #cbd5e1;
    padding: 7px 9px;
    vertical-align: top;
  }
  th {
    background: #f8fafc;
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: #334155;
    text-align: left;
  }
  .center { text-align: center; }
  .num { text-align: right; white-space: nowrap; }
  .strong { font-weight: 700; }
  .summary-grid {
    display: grid;
    grid-template-columns: 1.2fr 0.8fr;
    gap: 12px;
    margin-bottom: 14px;
  }
  .words-box {
    border: 1px solid #cbd5e1;
    padding: 10px 12px;
  }
  .totals-table { margin-bottom: 0; }
  .grand-row td {
    background: #0f172a;
    color: #fff;
    font-size: 13px;
    font-weight: 700;
  }
  .footer-sign {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    border-top: 1px solid #cbd5e1;
    padding-top: 14px;
    margin-top: 10px;
  }
  .sign-line {
    min-width: 180px;
    text-align: right;
    font-size: 11px;
  }
  .copyright {
    text-align: center;
    font-size: 10px;
    color: #64748b;
    margin-top: 14px;
  }
  @page { size: A4; margin: 10mm; }
  @media print {
    body { background: #fff; padding: 0; }
    .toolbar { display: none !important; }
    .sheet { border: 1.5px solid #0f172a; max-width: none; width: 100%; }
  }
</style>
</head>
<body>
  <div class="toolbar no-print">
    <div>
      <strong>A4 Bill / Invoice</strong>
      <span style="margin-left:10px;font-size:11px;color:#94a3b8;">${escapeHtml(bill.bill_number)}</span>
    </div>
    <div class="toolbar-actions">
      <button type="button" class="btn btn-primary" onclick="window.print()">Print / Save PDF</button>
      <button type="button" class="btn btn-secondary" onclick="window.close()">Close</button>
    </div>
  </div>

  <div class="sheet">
    <div class="header-band">
      <div>
        <div class="shop-title">${escapeHtml(shop?.name ?? 'My Shop')}</div>
        ${shop?.address ? `<p>${escapeHtml(shop.address)}</p>` : ''}
        ${shop?.phone ? `<p>Mobile: ${escapeHtml(shop.phone)}</p>` : ''}
        ${shop?.gst_number ? `<p><strong>GSTIN:</strong> <span class="mono">${escapeHtml(shop.gst_number)}</span></p>` : ''}
        ${shop?.fssai_number ? `<p><strong>FSSAI:</strong> <span class="mono">${escapeHtml(shop.fssai_number)}</span></p>` : ''}
      </div>
      <div class="doc-badge">RETAIL BILL / INVOICE</div>
    </div>

    <div class="grid-2">
      <div class="box">
        <div class="box-label">Customer Details</div>
        <p class="strong">${escapeHtml(bill.customer_name || 'Walk-in Customer')}</p>
        ${bill.customer_phone ? `<p>Mobile: ${escapeHtml(bill.customer_phone)}</p>` : ''}
      </div>
      <div class="box">
        <div class="box-label">Bill Details</div>
        <div class="kv"><span>Bill No.</span><span class="mono">${escapeHtml(bill.bill_number)}</span></div>
        <div class="kv"><span>Date &amp; Time</span><span>${escapeHtml(billDate)}</span></div>
        <div class="kv"><span>Payment Mode</span><span>${escapeHtml(bill.payment_method)}</span></div>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th class="center" style="width:42px;">Sr.</th>
          <th>Item Description</th>
          <th class="num" style="width:72px;">Qty</th>
          <th class="num" style="width:110px;">Unit Rate</th>
          <th class="num" style="width:120px;">Line Total</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>

    <div class="summary-grid">
      <div class="words-box">
        <div class="box-label">Amount in Words</div>
        <p class="strong">${escapeHtml(amountWords)}</p>
      </div>
      <table class="totals-table">
        <tbody>
          <tr><td>Total Price</td><td class="num">${money(grossSubtotal)}</td></tr>
          ${discountAmt > 0
        ? `<tr><td>Discount</td><td class="num">-${money(discountAmt)}</td></tr>
                 <tr><td>Offer Price</td><td class="num">${money(offerTotal)}</td></tr>`
        : ''
      }
          <tr><td>Tax (${effectiveTaxRate}%)</td><td class="num">${money(taxTotal)}</td></tr>
          <tr class="grand-row"><td>GRAND TOTAL</td><td class="num">${money(grandTotal)}</td></tr>
        </tbody>
      </table>
    </div>

    <div class="footer-sign">
      <div style="font-size:11px;color:#475569;">
        <p class="strong" style="color:#0f172a;">Thank you! Visit again!</p>
        <p>Please check items &amp; bill amount before leaving the counter.</p>
      </div>
      <div class="sign-line">
        <p class="strong" style="margin-bottom:28px;">For ${escapeHtml(shop?.name ?? 'My Shop')}</p>
        <p style="border-top:1px solid #cbd5e1;padding-top:4px;color:#475569;">Authorised Signatory</p>
      </div>
    </div>

    <p class="copyright">
      Business Buddy POS &middot; All rights reserved by BB.com since 2026.
    </p>
  </div>
</body>
</html>`;

  printHtmlInSameTab(html);
}
