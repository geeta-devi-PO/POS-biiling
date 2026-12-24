export interface ParsedVoiceItem {
  name: string;
  quantity: number;
  price: number;
  offerPrice?: number;
  discountPct?: number;
}

export interface ParsedVoiceCommand {
  items: ParsedVoiceItem[];
  partialItem?: {
    name?: string;
    quantity?: number;
    price?: number;
    offerPrice?: number;
    discountPct?: number;
  };
  customerName?: string;
  customerPhone?: string;
  paymentMethod?: 'Cash' | 'Card' | 'UPI';
  billDiscountPct?: number;
  billOfferPrice?: number;
  action?: 'undo' | 'clear' | 'checkout';
  unmatchedClauses: string[];
}

const WORD_NUMBERS: Record<string, string> = {
  zero: '0',
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  ten: '10',
  eleven: '11',
  twelve: '12',
  thirteen: '13',
  fourteen: '14',
  fifteen: '15',
  sixteen: '16',
  seventeen: '17',
  eighteen: '18',
  nineteen: '19',
  twenty: '20',
};

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function normalizeSpokenText(raw: string): string {
  let text = raw
    .replace(/[₹$]/g, ' ')
    .replace(/\b(?:rupees?|rs\.?|inr|dollars?|usd)\b/gi, ' ')
    .replace(/\b(?:percent|percentage)\b/gi, '%')
    .replace(/\s+%\s*/g, '% ')
    .trim();

  text = text.replace(/\b([a-z]+)\b/gi, (match) => {
    const lower = match.toLowerCase();
    return WORD_NUMBERS[lower] ?? match;
  });

  return text.replace(/\s+/g, ' ').trim();
}

function splitClauses(text: string): string[] {
  // Split on commas, semicolons, "then", or "and"/"plus" when followed by another phrase containing a number or command keyword
  return text
    .split(/\s*(?:,|;|\bthen\b|\band\s+(?=(?:add\b|put\b|customer\b|pay(?:ment)?\b|bill\b|\d+))|\bplus\s+(?=(?:add\b|\d+)))\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);
}

function cleanItemName(raw: string): string {
  return raw
    .replace(/^(?:add|create|put|enter|new|item|custom)\s+/gi, '')
    .replace(/\b(?:each|only|per unit|per piece|per item|nos?|pieces?|pcs)\b/gi, ' ')
    .replace(/[-–:|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseSingleItemClause(clause: string): {
  item?: ParsedVoiceItem;
  partial?: ParsedVoiceCommand['partialItem'];
} {
  let work = normalizeSpokenText(clause);
  work = work.replace(/^(?:add|create|put|enter|bill)\s+/i, '').trim();
  if (!work) return {};

  let discountPct: number | undefined;
  let offerPrice: number | undefined;
  let price: number | undefined;
  let quantity: number | undefined;

  // 1. Discount percentage e.g. "10% off", "discount 15%", "10 % discount"
  const pctMatch =
    work.match(/(\d+(?:\.\d+)?)\s*%\s*(?:off|discount)?/i) ??
    work.match(/(?:discount|off)\s*(?:of\s*)?(\d+(?:\.\d+)?)\s*%/i);
  if (pctMatch) {
    const val = parseFloat(pctMatch[1]);
    if (Number.isFinite(val) && val >= 0 && val <= 100) {
      discountPct = round2(val);
    }
    work = work.replace(pctMatch[0], ' ').replace(/\s+/g, ' ').trim();
  }

  // 2. Explicit offer price e.g. "offer price 450", "offer 450"
  const offerMatch = work.match(/\boffer\s*(?:price)?\s*(?:is|of|at)?\s*(\d+(?:\.\d+)?)/i);
  if (offerMatch) {
    const val = parseFloat(offerMatch[1]);
    if (Number.isFinite(val) && val >= 0) {
      offerPrice = round2(val);
    }
    work = work.replace(offerMatch[0], ' ').replace(/\s+/g, ' ').trim();
  }

  // 3. Explicit quantity e.g. "qty 2", "quantity 3", or leading "2 shirts" (unless "2 kg ...")
  const qtyTagMatch = work.match(/\b(?:qty|quantity)\s*(?:is|of|:)?\s*(\d+)\b/i);
  if (qtyTagMatch) {
    const q = parseInt(qtyTagMatch[1], 10);
    if (q > 0) quantity = q;
    work = work.replace(qtyTagMatch[0], ' ').replace(/\s+/g, ' ').trim();
  } else {
    const leadingQtyMatch = work.match(/^(\d+)\s+(?!kg\b|g\b|gm\b|grams?\b|ml\b|l\b|ltr\b|litres?\b|size\b)(?:x\s+|nos?\s+|pieces?\s+|pcs\s+|units?\s+)?(.+)$/i);
    if (leadingQtyMatch) {
      const q = parseInt(leadingQtyMatch[1], 10);
      if (q > 0 && q <= 9999) {
        quantity = q;
        work = leadingQtyMatch[2].trim();
      }
    }
  }

  // 4. Explicit price e.g. "price 500", "at 500", "@ 500", "rate 500", "for 500"
  const explicitPriceMatch = work.match(
    /(?:\b(?:price|rate|mrp|cost|for|at)\b|@)\s*(?:is|of|:)?\s*(\d+(?:\.\d+)?)\b/i
  );
  if (explicitPriceMatch) {
    const val = parseFloat(explicitPriceMatch[1]);
    if (Number.isFinite(val) && val > 0) {
      price = round2(val);
    }
    work = work.replace(explicitPriceMatch[0], ' ').replace(/\s+/g, ' ').trim();
  } else {
    // Fallback: trailing number at the end e.g. "Cotton Kurta 500"
    const trailingPriceMatch = work.match(/^(.+?)\s+(\d+(?:\.\d+)?)$/);
    if (trailingPriceMatch) {
      const val = parseFloat(trailingPriceMatch[2]);
      if (Number.isFinite(val) && val > 0) {
        price = round2(val);
        work = trailingPriceMatch[1].trim();
      }
    }
  }

  const name = cleanItemName(work);
  const finalQty = quantity ?? 1;

  if (!name || price === undefined || price <= 0) {
    if (name || price !== undefined || quantity !== undefined || discountPct !== undefined || offerPrice !== undefined) {
      return {
        partial: {
          name: name || undefined,
          quantity: quantity,
          price,
          offerPrice,
          discountPct,
        },
      };
    }
    return {};
  }

  let finalOffer = offerPrice;
  let finalDiscount = discountPct;

  if (finalOffer !== undefined) {
    if (finalOffer > price) finalOffer = price;
    finalDiscount = price > finalOffer ? round2(((price - finalOffer) / price) * 100) : 0;
  } else if (finalDiscount !== undefined && finalDiscount > 0) {
    finalOffer = round2(price * (1 - finalDiscount / 100));
  }

  return {
    item: {
      name,
      quantity: finalQty,
      price,
      offerPrice: finalOffer,
      discountPct: finalDiscount,
    },
  };
}

export function parseVoiceBillCommand(transcript: string): ParsedVoiceCommand {
  const result: ParsedVoiceCommand = {
    items: [],
    unmatchedClauses: [],
  };

  const normalized = normalizeSpokenText(transcript);
  if (!normalized) return result;

  const clauses = splitClauses(normalized);

  for (const rawClause of clauses) {
    const clause = rawClause.trim();
    if (!clause) continue;

    // Action commands
    if (/^(?:undo|remove last(?:\s+item)?|delete last(?:\s+item)?)$/i.test(clause)) {
      result.action = 'undo';
      continue;
    }
    if (/^(?:clear(?:\s+all|\s+cart|\s+bill)?|reset bill)$/i.test(clause)) {
      result.action = 'clear';
      continue;
    }
    if (/^(?:generate bill|complete sale|checkout|make bill|finish bill|save bill)$/i.test(clause)) {
      result.action = 'checkout';
      continue;
    }

    // Payment method
    const payMatch = clause.match(/\b(?:pay(?:ment)?(?:\s+(?:mode|method|by|via|with))?)\s*(cash|card|upi)\b/i)
      ?? clause.match(/^(cash|card|upi)(?:\s+payment)?$/i);
    if (payMatch) {
      const m = payMatch[1].toLowerCase();
      result.paymentMethod = m === 'upi' ? 'UPI' : m === 'card' ? 'Card' : 'Cash';
      continue;
    }

    // Customer details
    const custMatch = clause.match(
      /^customer\s+(?:name\s+)?(.+?)(?:\s+(?:mobile|phone|number)\s+(\+?\d[\d\s-]{5,}))?$/i
    );
    if (custMatch) {
      const namePart = custMatch[1].replace(/\b(?:mobile|phone|number)\b.*$/i, '').trim();
      if (namePart) result.customerName = namePart;
      if (custMatch[2]) result.customerPhone = custMatch[2].replace(/\s+/g, '');
      continue;
    }
    const phoneOnlyMatch = clause.match(/^(?:customer\s+)?(?:mobile|phone|number)\s*(?:is|:)?\s*(\+?\d[\d\s-]{5,})$/i);
    if (phoneOnlyMatch) {
      result.customerPhone = phoneOnlyMatch[1].replace(/\s+/g, '');
      continue;
    }

    // Bill-level discount / offer
    const billDiscMatch = clause.match(/^(?:bill|total|overall)\s+discount\s*(?:of|is)?\s*(\d+(?:\.\d+)?)\s*%?$/i);
    if (billDiscMatch) {
      const val = parseFloat(billDiscMatch[1]);
      if (Number.isFinite(val) && val >= 0 && val <= 100) {
        result.billDiscountPct = round2(val);
      }
      continue;
    }
    const billOfferMatch = clause.match(/^(?:bill|total|overall)\s+offer\s*(?:price)?\s*(?:of|is)?\s*(\d+(?:\.\d+)?)$/i);
    if (billOfferMatch) {
      const val = parseFloat(billOfferMatch[1]);
      if (Number.isFinite(val) && val >= 0) {
        result.billOfferPrice = round2(val);
      }
      continue;
    }

    // Item clause
    const parsed = parseSingleItemClause(clause);
    if (parsed.item) {
      result.items.push(parsed.item);
    } else if (parsed.partial) {
      result.partialItem = parsed.partial;
    } else {
      result.unmatchedClauses.push(clause);
    }
  }

  return result;
}

