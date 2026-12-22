import type { Product } from '@/lib/types';

export interface ParsedMenuItem {
  id: string;
  selected: boolean;
  name: string;
  sku: string;
  category: string;
  price: string;
  cost: string;
  stock: string;
  lowStock: string;
  alreadyExists: boolean;
}

const NOISE_PATTERN =
  /\b(gst|gstin|fssai|ph|phone|mob|mobile|tel|call|address|road|street|nagar|email|www\.|http|@|thank you|welcome|open|timings|home delivery|parcel|packing)\b/i;

function toTitleCase(input: string): string {
  return input
    .toLowerCase()
    .replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
}

function categoryPrefix(category: string): string {
  const letters = category.replace(/[^a-zA-Z]/g, '').toUpperCase();
  if (letters.length >= 3) return letters.slice(0, 3);
  if (letters.length > 0) return letters.padEnd(3, 'X');
  return 'MNU';
}

export function generateUniqueSku(category: string, usedSkus: Set<string>): string {
  const prefix = categoryPrefix(category);
  let num = 1;
  while (num < 10000) {
    const candidate = `${prefix}-${String(num).padStart(3, '0')}`;
    if (!usedSkus.has(candidate.toUpperCase())) {
      usedSkus.add(candidate.toUpperCase());
      return candidate;
    }
    num += 1;
  }
  const fallback = `${prefix}-${Date.now().toString().slice(-4)}`;
  usedSkus.add(fallback.toUpperCase());
  return fallback;
}

function cleanItemName(raw: string): string {
  return raw
    .replace(/^\d+[.)]\s*/, '')
    .replace(/[\s.|•·\-–—_:]+$/g, '')
    .replace(/^[\s.|•·\-–—_:]+/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function splitTwoColumnSegments(line: string): string[] {
  // Split lines with two menu items side-by-side (e.g. "Plain Dosa 60    Masala Dosa 90")
  const match = line.match(
    /^(.+?\d+(?:\.\d{1,2})?\s*(?:\/-)?)\s{3,}([A-Za-z].+?\d+(?:\.\d{1,2})?\s*(?:\/-)?)$/
  );
  if (match) return [match[1], match[2]];
  return [line];
}

function tryParseItemSegment(segment: string): { name: string; price: number } | null {
  const trimmed = segment.trim();
  if (!trimmed || NOISE_PATTERN.test(trimmed)) return null;

  // Reject likely phone numbers (7+ consecutive digits)
  if (/\d{7,}/.test(trimmed.replace(/[\s-]/g, ''))) return null;

  const priceMatch = trimmed.match(
    /^(.*?)(?:[\s.|•·\-–—:]+|\s)(?:₹|Rs\.?|INR|\$|€|£)?\s*(\d{1,5}(?:\.\d{1,2})?)\s*(?:\/-|rs\.?)?$/i
  );
  if (!priceMatch) return null;

  const rawName = cleanItemName(priceMatch[1]);
  const price = parseFloat(priceMatch[2]);

  if (!rawName || rawName.length < 2 || !/[a-zA-Z]{2,}/.test(rawName)) return null;
  if (isNaN(price) || price <= 0 || price > 99999) return null;

  return { name: rawName, price };
}

function looksLikeCategoryHeader(line: string): string | null {
  const trimmed = cleanItemName(line);
  if (!trimmed || trimmed.length < 3 || trimmed.length > 36) return null;
  if (NOISE_PATTERN.test(trimmed)) return null;
  if (/\d/.test(trimmed)) return null;
  if (!/[a-zA-Z]{3,}/.test(trimmed)) return null;
  // Headings typically have at most 4 words and no sentence punctuation
  if (/[!?]/.test(trimmed) || trimmed.split(/\s+/).length > 4) return null;
  return toTitleCase(trimmed);
}

export function parseMenuText(
  rawText: string,
  existingProducts: Product[],
  defaultStock = 50,
  defaultLowStock = 5
): ParsedMenuItem[] {
  const usedSkus = new Set(existingProducts.map((p) => p.sku.toUpperCase()));
  const existingNames = new Set(existingProducts.map((p) => p.name.trim().toLowerCase()));

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const items: ParsedMenuItem[] = [];
  let currentCategory = 'General';

  for (const line of lines) {
    const segments = splitTwoColumnSegments(line);
    let parsedAny = false;

    for (const seg of segments) {
      const parsed = tryParseItemSegment(seg);
      if (parsed) {
        parsedAny = true;
        const alreadyExists = existingNames.has(parsed.name.toLowerCase());
        items.push({
          id: `${items.length}-${Math.random().toString(36).slice(2, 8)}`,
          selected: !alreadyExists,
          name: parsed.name,
          sku: generateUniqueSku(currentCategory, usedSkus),
          category: currentCategory,
          price: String(parsed.price),
          cost: '0',
          stock: String(defaultStock),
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
    const result = await worker.recognize(file);
    return result.data.text ?? '';
  } finally {
    await worker.terminate();
  }
}

