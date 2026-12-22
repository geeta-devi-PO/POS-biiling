import type { Product } from '@/lib/types';
import {
  calcPriceFromMargin,
  generateUniqueSku,
  inferItemMetadata,
  SUMMARY_OR_HEADER_RE,
  type ImportProductRow,
} from '@/lib/product-import';

export type ParsedMenuItem = ImportProductRow;

const NOISE_PATTERN =
  /\b(gst|gstin|cgst|sgst|igst|utgst|fssai|ph|phone|mob|mobile|tel|call|address|road|street|nagar|email|www\.|http|@|thank you|welcome|open|timings|home delivery|parcel|packing|invoice|place of supply|payment mode|amount in words|rupees|authorized signatory|terms &|exchange policy|gross subtotal|taxable value|grand total|round off)\b/i;

const TABLE_HEADER_PATTERN =
  /\b(s\.?no\.?|sl\.?no\.?|particulars|hsn|sac)\b.*\b(qty|quantity|rate|price|total|amount)\b/i;

function toTitleCase(input: string): string {
  return input
    .toLowerCase()
    .replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
}

function cleanItemName(raw: string): string {
  return raw
    .replace(/^\d{1,3}[.)]\s*/, '')
    .replace(/^\d{1,2}\s+(?=[A-Za-z])/, '')
    .replace(/[\s.|•·\-–—_:]+$/g, '')
    .replace(/^[\s.|•·\-–—_:]+/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function parseNumberToken(token: string): number | null {
  const cleaned = token.replace(/[^0-9.]/g, '');
  if (!cleaned) return null;
  const val = parseFloat(cleaned);
  return Number.isFinite(val) ? val : null;
}

function splitTwoColumnSegments(line: string): string[] {
  // Split menu lines with two items side-by-side (e.g. "Plain Dosa 60    Masala Dosa 90")
  const match = line.match(
    /^([A-Za-z].+?\d+(?:\.\d{1,2})?\s*(?:\/-)?)\s{3,}([A-Za-z].+?\d+(?:\.\d{1,2})?\s*(?:\/-)?)$/
  );
  if (match) return [match[1], match[2]];
  return [line];
}

interface ParsedLineData {
  name: string;
  price: number;
  stock?: number;
  isInvoiceRow?: boolean;
}

function tryParseInvoiceRow(trimmed: string): ParsedLineData | null {
  // Match lines ending with 2+ numeric columns (e.g. "1 Men's Shirt (L, Navy) 6205 12 1,000.00 ... 11,340.00")
  const tailMatch = trimmed.match(
    /^(.*?\S)\s+((?:(?:₹|Rs\.?|INR|\$|€|£)?\s*-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?\s*(?:\/-)?\s+){1,}(?:₹|Rs\.?|INR|\$|€|£)?\s*-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?\s*(?:\/-)?)$/i
  );
  if (!tailMatch) return null;

  const rawName = cleanItemName(tailMatch[1]);
  if (!rawName || rawName.length < 2 || !/[a-zA-Z]{2,}/.test(rawName)) return null;
  if (SUMMARY_OR_HEADER_RE.test(rawName) || NOISE_PATTERN.test(rawName)) return null;

  const tokens = tailMatch[2].trim().split(/\s+/);
  if (tokens.length < 2) return null;

  // Drop leading 4-8 digit HSN/SAC code if followed by >= 2 numeric columns
  let startIdx = 0;
  if (
    tokens.length >= 3 &&
    /^\d{4,8}$/.test(tokens[0]) &&
    !/[.,]/.test(tokens[0])
  ) {
    startIdx = 1;
  }

  const nums = tokens
    .slice(startIdx)
    .map(parseNumberToken)
    .filter((n): n is number => n !== null && n >= 0);

  if (nums.length < 2) return null;

  const lastNum = nums[nums.length - 1];

  // Pattern A: Qty (int), Rate, [...Disc/Tax/Total]
  if (nums.length >= 3) {
    const first = nums[0];
    const second = nums[1];
    if (
      Number.isInteger(first) &&
      first >= 1 &&
      first <= 5000 &&
      second > 0 &&
      second <= 99999
    ) {
      const approx = first * second;
      if (lastNum === 0 || (lastNum >= approx * 0.4 && lastNum <= approx * 2.5)) {
        return { name: rawName, price: second, stock: first, isInvoiceRow: true };
      }
    }
    // Pattern B: Rate, Qty (int), [...Total]
    if (
      Number.isInteger(second) &&
      second >= 1 &&
      second <= 5000 &&
      first > 0 &&
      first <= 99999
    ) {
      const approx = first * second;
      if (lastNum === 0 || (lastNum >= approx * 0.4 && lastNum <= approx * 2.5)) {
        return { name: rawName, price: first, stock: second, isInvoiceRow: true };
      }
    }
  }

  // Pattern C: 2 numbers -> [Qty, Total] or [Rate, Total]
  if (nums.length === 2) {
    const [a, b] = nums;
    if (Number.isInteger(a) && a >= 1 && a <= 100 && b > a && b % a === 0) {
      return { name: rawName, price: b / a, stock: a, isInvoiceRow: true };
    }
    if (a > 0 && a <= 99999) {
      return { name: rawName, price: a, isInvoiceRow: true };
    }
  }

  // Fallback: pick first positive reasonable rate
  const fallbackRate = nums.find((n) => n > 0 && n <= 99999);
  if (fallbackRate) {
    return { name: rawName, price: fallbackRate, isInvoiceRow: true };
  }
  return null;
}

function tryParseItemSegment(segment: string): ParsedLineData | null {
  const trimmed = segment.trim();
  if (!trimmed || NOISE_PATTERN.test(trimmed) || TABLE_HEADER_PATTERN.test(trimmed)) {
    return null;
  }

  // Reject likely standalone phone numbers (7+ consecutive digits with no spaces)
  if (/\b\d{7,}\b/.test(trimmed.replace(/[-]/g, ''))) return null;

  // First try multi-column bill/invoice row extraction
  const invoiceRow = tryParseInvoiceRow(trimmed);
  if (invoiceRow) return invoiceRow;

  // Standard single-price menu item line (supports commas like 1,250.00)
  const priceMatch = trimmed.match(
    /^(.*?)(?:[\s.|•·\-–—:]+|\s)(?:₹|Rs\.?|INR|\$|€|£)?\s*((?:\d{1,3}(?:,\d{3})+|\d{1,5})(?:\.\d{1,2})?)\s*(?:\/-|rs\.?)?$/i
  );
  if (!priceMatch) return null;

  const rawName = cleanItemName(priceMatch[1]);
  const price = parseNumberToken(priceMatch[2]);

  if (!rawName || rawName.length < 2 || !/[a-zA-Z]{2,}/.test(rawName)) return null;
  if (SUMMARY_OR_HEADER_RE.test(rawName) || NOISE_PATTERN.test(rawName)) return null;
  if (price === null || price <= 0 || price > 99999) return null;

  return { name: rawName, price };
}

function looksLikeCategoryHeader(line: string): string | null {
  const trimmed = cleanItemName(line);
  if (!trimmed || trimmed.length < 3 || trimmed.length > 36) return null;
  if (NOISE_PATTERN.test(trimmed) || SUMMARY_OR_HEADER_RE.test(trimmed) || TABLE_HEADER_PATTERN.test(trimmed)) {
    return null;
  }
  if (/\d/.test(trimmed)) return null;
  if (!/[a-zA-Z]{3,}/.test(trimmed)) return null;
  if (/[!?]/.test(trimmed) || trimmed.split(/\s+/).length > 4) return null;
  return toTitleCase(trimmed);
}

export function parseMenuText(
  rawText: string,
  existingProducts: Product[],
  defaultStock = 50,
  defaultLowStock = 5,
  defaultMarginPct = 0
): ParsedMenuItem[] {
  const usedSkus = new Set(existingProducts.map((p) => p.sku.toUpperCase()));
  const existingNames = new Set(existingProducts.map((p) => p.name.trim().toLowerCase()));
  const hasInvoiceDocHints =
    /\b(tax\s*invoice|invoice\s*no|hsn|cgst|sgst|igst|taxable)\b/i.test(rawText);

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const items: ParsedMenuItem[] = [];
  let currentCategory = 'General';

  for (const line of lines) {
    if (TABLE_HEADER_PATTERN.test(line) || NOISE_PATTERN.test(line)) continue;

    // Only split 2-column menu lines if the line doesn't look like a numbered invoice row
    const segments = /^\d+[.)]?\s+/.test(line) ? [line] : splitTwoColumnSegments(line);
    let parsedAny = false;

    for (const seg of segments) {
      const parsed = tryParseItemSegment(seg);
      if (parsed) {
        parsedAny = true;
        const inferred = inferItemMetadata(parsed.name);
        const category =
          currentCategory !== 'General'
            ? currentCategory
            : inferred.category || 'General';
        const alreadyExists = existingNames.has(parsed.name.toLowerCase());
        const treatAsCost = Boolean(parsed.isInvoiceRow || hasInvoiceDocHints);
        const costStr = treatAsCost ? String(parsed.price) : '0';
        const marginStr = treatAsCost ? String(defaultMarginPct) : '';
        const priceStr = treatAsCost
          ? calcPriceFromMargin(costStr, marginStr) || costStr
          : String(parsed.price);
        items.push({
          id: `${items.length}-${Math.random().toString(36).slice(2, 8)}`,
          selected: !alreadyExists,
          name: parsed.name,
          sku: generateUniqueSku(category, usedSkus),
          category,
          subCategory: inferred.subCategory,
          unitLabel: inferred.unitLabel,
          price: priceStr,
          cost: costStr,
          marginPct: marginStr,
          stock: String(parsed.stock ?? defaultStock),
          lowStock: String(defaultLowStock),
          alreadyExists,
        });
      }
    }

    if (!parsedAny) {
      const header = looksLikeCategoryHeader(line);
      if (header) {
        currentCategory = header;
      }
    }
  }

  return items;
}

export async function extractTextFromMenuImage(
  file: File,
  onProgress?: (pct: number, status: string) => void
): Promise<string> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng', undefined, {
    logger: (msg) => {
      if (onProgress && typeof msg.progress === 'number') {
        onProgress(Math.round(msg.progress * 100), msg.status || 'Processing');
      }
    },
  });

  try {
    await worker.setParameters({ preserve_interword_spaces: '1' });
    const result = await worker.recognize(file);
    return result.data.text ?? '';
  } finally {
    await worker.terminate();
  }
}
