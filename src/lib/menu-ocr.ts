import type { Product } from '@/lib/types';
import {
  calcPriceFromMargin,
  generateUniqueSku,
  inferItemMetadata,
  SUMMARY_OR_HEADER_RE,
  type ImportProductRow,
} from '@/lib/product-import';

export type ParsedMenuItem = ImportProductRow;
export type OcrScanMode = 'handwritten_multi' | 'handwritten_eng' | 'printed';

const NOISE_PATTERN =
/\b(gst|gstin|cgst|sgst|igst|utgst|fssai|ph|phone|mob|mobile|tel|call|address|road|street|nagar|email|www\.|http|@|thank you|welcome|open|timings|home delivery|parcel|packing|invoice|place of supply|payment mode|amount in words|rupees|authorized signatory|terms &|exchange policy|gross subtotal|taxable value|grand total|round off|bill form|bought of|sold to|messrs|goods once sold|will not be taken back|interest @|e\.?\s*&\s*o\.?\s*e\.?|signature)\b|धन्यवाद|भूल चूक|हस्ताक्षर|विक्रेता|क्रेता|सर्वश्री|क्रमांक|तिथि|कुल जोड़/i;

const TABLE_HEADER_PATTERN =
/(?:\b(s\.?no\.?|sl\.?no\.?|particulars|hsn|sac|qnty|qty|quantity)\b.*\b(qty|quantity|particulars|rate|price|total|amount)\b|संख्या.*विवरण|विवरण.*दर)/i;

const DEVANAGARI_DIGITS = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];

function normalizeDigits(input: string): string {
  return input.replace(/[०-९]/g, (ch) => {
    const idx = DEVANAGARI_DIGITS.indexOf(ch);
    return idx >= 0 ? String(idx) : ch;
  });
}

function hasEnoughLetters(text: string): boolean {
  const letters = text.match(/[a-zA-Z\u0904-\u0939\u0958-\u0961]/g);
  return Boolean(letters && letters.length >= 2);
}

function toTitleCase(input: string): string {
  return input
    .toLowerCase()
    .replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
}

function cleanItemName(raw: string): string {
  return raw
    .replace(/^[✓✔√•·|]+\s*/g, '')
    .replace(/^\d{1,3}[.)]\s*/, '')
    .replace(/[\s.|•·\-–—_:]+$/g, '')
    .replace(/^[\s.|•·\-–—_:]+/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function parseNumberToken(token: string): number | null {
  const cleaned = normalizeDigits(token).replace(/[^0-9.]/g, '');
  if (!cleaned) return null;
  const val = parseFloat(cleaned);
  return Number.isFinite(val) ? val : null;
}

function splitTwoColumnSegments(line: string): string[] {
  // Split menu lines with two items side-by-side (e.g. "Plain Dosa 60    Masala Dosa 90")
  const match = line.match(
    /^([a-zA-Z\u0904-\u0939\u0958-\u0961].+?\d+(?:\.\d{1,2})?\s*(?:\/-)?)\s{3,}([a-zA-Z\u0904-\u0939\u0958-\u0961].+?\d+(?:\.\d{1,2})?\s*(?:\/-)?)$/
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

function tryParseLeftQtyBillRow(trimmed: string): ParsedLineData | null {
  // Matches handwritten/wholesale bills:
  // "4p कार्डिगन 265 1060" / "6p 30-34 अपर 255 1530" / "4p Cotton Kurta 265 1060" / "3n 42 Harem 130"
  const cleanLine = normalizeDigits(trimmed).replace(/^[✓✔√•·|(\s]+/, '').trim();
  const leftQtyMatch = cleanLine.match(
    /^(\d{1,3})\s*(?:p|pc|pcs|n|nos?|प|पीस)?\s+(.+)$/i
  );
  if (!leftQtyMatch) return null;

  const qty = parseInt(leftQtyMatch[1], 10);
  if (!Number.isInteger(qty) || qty < 1 || qty > 5000) return null;

  const rest = leftQtyMatch[2].trim();
  // Do not treat weight-led names like "1 kg Sugar 60" as qty=1 name="kg Sugar"
  if (/^(?:kg|g|gm|grams?|ml|l|ltr|litres?)\b/i.test(rest)) return null;

  // Tail must end with 1 or 2 trailing numbers (Rate [Amount])
  const tailMatch = rest.match(
    /^(.*?\S)\s+((?:(?:₹|Rs\.?|INR)?\s*(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?\s*(?:\/-)?\s+){0,2}(?:₹|Rs\.?|INR)?\s*(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?\s*(?:\/-)?)$/i
  );
  if (!tailMatch) return null;

  const rawName = cleanItemName(tailMatch[1]);
  if (!rawName || !hasEnoughLetters(rawName)) return null;
  if (SUMMARY_OR_HEADER_RE.test(rawName) || NOISE_PATTERN.test(rawName)) return null;

  const nums = tailMatch[2]
    .trim()
    .split(/\s+/)
    .map(parseNumberToken)
    .filter((n): n is number => n !== null && n > 0 && n <= 999999);

  if (nums.length === 0) return null;

  let rate = nums[0];
  if (nums.length >= 2) {
    const candidateRate = nums[nums.length - 2];
    const candidateAmt = nums[nums.length - 1];
    // Validate qty * rate ≈ amount; otherwise trust rate if plausible, or derive from amount / qty
    if (
      candidateRate > 0 &&
      candidateRate <= 99999 &&
      Math.abs(qty * candidateRate - candidateAmt) <= Math.max(5, candidateAmt * 0.15)
    ) {
      rate = candidateRate;
    } else if (candidateRate > 0 && candidateRate <= 99999) {
      rate = candidateRate;
    }
  } else if (nums.length === 1 && qty > 1 && nums[0] > qty * 50 && nums[0] % qty === 0) {
    // Only single total amount scanned (e.g. "4p Cardigan 1060")
    rate = nums[0] / qty;
  }

  if (rate <= 0 || rate > 99999) return null;
  return { name: rawName, price: rate, stock: qty, isInvoiceRow: true };
}

function tryParseInvoiceRow(trimmed: string): ParsedLineData | null {
  // Match lines ending with 2+ numeric columns (e.g. "1 Men's Shirt (L, Navy) 6205 12 1,000.00 ... 11,340.00")
  const normalized = normalizeDigits(trimmed);
  const tailMatch = normalized.match(
    /^(.*?\S)\s+((?:(?:₹|Rs\.?|INR|\$|€|£)?\s*-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?\s*(?:\/-)?\s+){1,}(?:₹|Rs\.?|INR|\$|€|£)?\s*-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?\s*(?:\/-)?)$/i
  );
  if (!tailMatch) return null;

  const rawName = cleanItemName(tailMatch[1]);
  if (!rawName || !hasEnoughLetters(rawName)) return null;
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
  const trimmed = normalizeDigits(segment).trim();
  if (!trimmed || NOISE_PATTERN.test(trimmed) || TABLE_HEADER_PATTERN.test(trimmed)) {
    return null;
  }

  // Reject likely standalone phone numbers (7+ consecutive digits with no spaces)
  if (/\b\d{7,}\b/.test(trimmed.replace(/[-]/g, ''))) return null;

  // First try left-quantity handwritten bill rows (e.g. "4p कार्डिगन 265 1060")
  const leftQtyRow = tryParseLeftQtyBillRow(trimmed);
  if (leftQtyRow) return leftQtyRow;

  // Next try multi-column bill/invoice row extraction
  const invoiceRow = tryParseInvoiceRow(trimmed);
  if (invoiceRow) return invoiceRow;

  // Standard single-price menu item line (supports commas like 1,250.00)
  const priceMatch = trimmed.match(
    /^(.*?)(?:[\s.|•·\-–—:]+|\s)(?:₹|Rs\.?|INR|\$|€|£)?\s*((?:\d{1,3}(?:,\d{3})+|\d{1,5})(?:\.\d{1,2})?)\s*(?:\/-|rs\.?)?$/i
  );
  if (!priceMatch) return null;

  const rawName = cleanItemName(priceMatch[1]);
  const price = parseNumberToken(priceMatch[2]);

  if (!rawName || !hasEnoughLetters(rawName)) return null;
  if (SUMMARY_OR_HEADER_RE.test(rawName) || NOISE_PATTERN.test(rawName)) return null;
  if (price === null || price <= 0 || price > 99999) return null;

  return { name: rawName, price };
}

function looksLikeCategoryHeader(line: string): string | null {
  const trimmed = cleanItemName(normalizeDigits(line));
  if (!trimmed || trimmed.length < 3 || trimmed.length > 36) return null;
  if (NOISE_PATTERN.test(trimmed) || SUMMARY_OR_HEADER_RE.test(trimmed) || TABLE_HEADER_PATTERN.test(trimmed)) {
    return null;
  }
  if (/\d/.test(trimmed)) return null;
  if (!hasEnoughLetters(trimmed)) return null;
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
  const normalizedAll = normalizeDigits(rawText);
  const hasInvoiceDocHints =
  /\b(tax\s*invoice|invoice\s*no|bill\s*form|qnty|particulars|rate|amount|hsn|cgst|sgst|igst|taxable)\b|रकम|दर|संख्या|कुल/i.test(
    normalizedAll
  );

  const lines = normalizedAll
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const items: ParsedMenuItem[] = [];
  let currentCategory = 'General';

  for (const line of lines) {
    if (TABLE_HEADER_PATTERN.test(line) || NOISE_PATTERN.test(line)) continue;

    // Only split 2-column menu lines if the line doesn't look like a numbered invoice row
    const segments = /^\d+[a-zA-Z.]?\s+/.test(line) ? [line] : splitTwoColumnSegments(line);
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

async function preprocessHandwrittenImage(file: File): Promise<Blob | File> {
  if (typeof document === 'undefined') return file;
  try {
    const bitmap =
      typeof createImageBitmap === 'function' ? await createImageBitmap(file) : null;
    if (!bitmap) return file;

    const maxDim = 1800;
    const minDim = 1200;
    const longest = Math.max(bitmap.width, bitmap.height);
    let scale = 1;
    if (longest > maxDim) scale = maxDim / longest;
    else if (longest < minDim) scale = Math.min(2, minDim / longest);

    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      bitmap.close();
      return file;
    }

    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close();

    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;
    const hist = new Uint32Array(256);

    // Weight red higher so pink/red bill gridlines fade while blue/black ink stays dark
    const lumas = new Uint8Array(w * h);
    for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
      const lum = Math.min(
        255,
        Math.round(0.5 * data[i] + 0.35 * data[i + 1] + 0.15 * data[i + 2])
      );
      lumas[p] = lum;
      hist[lum] += 1;
    }

    const total = w * h;
    let acc = 0;
    let low = 0;
    let high = 255;
    for (let v = 0; v < 256; v += 1) {
      acc += hist[v];
      if (low === 0 && acc >= total * 0.03) low = v;
      if (acc >= total * 0.88) {
        high = v;
        break;
      }
    }
    const span = Math.max(high - low, 24);

    for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
      const norm = Math.min(1, Math.max(0, (lumas[p] - low) / span));
      const boosted = Math.round(Math.pow(norm, 1.25) * 255);
      data[i] = boosted;
      data[i + 1] = boosted;
      data[i + 2] = boosted;
    }
    ctx.putImageData(imgData, 0, 0);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png')
    );
    return blob ?? file;
  } catch {
    return file;
  }
}

export async function extractTextFromMenuImage(
  file: File,
  onProgress?: (pct: number, status: string) => void,
  mode: OcrScanMode = 'handwritten_multi'
): Promise<string> {
  const { createWorker } = await import('tesseract.js');
  const lang = mode === 'handwritten_multi' ? 'eng+hin' : 'eng';
  const input =
    mode === 'printed' ? file : await preprocessHandwrittenImage(file);

  const runWithLang = async (targetLang: string) => {
    const worker = await createWorker(targetLang, undefined, {
      logger: (msg) => {
        if (onProgress && typeof msg.progress === 'number') {
          onProgress(Math.round(msg.progress * 100), msg.status || 'Processing');
        }
      },
    });
    try {
      await worker.setParameters({ preserve_interword_spaces: '1' });
      const result = await worker.recognize(input);
      return result.data.text ?? '';
    } finally {
      await worker.terminate();
    }
  };

  try {
    return await runWithLang(lang);
  } catch (err) {
    if (lang !== 'eng') {
      return await runWithLang('eng');
    }
    throw err;
  }
}
