import type { Product } from '@/lib/types';
import { insertProductsWithFallback } from '@/lib/product-extras';

export interface ImportProductRow {
  id: string;
  selected: boolean;
  name: string;
  sku: string;
  category: string;
  subCategory: string;
  unitLabel: string;
  price: string;
  cost: string;
  marginPct: string;
  stock: string;
  lowStock: string;
  alreadyExists: boolean;
}

export function calcPriceFromMargin(costStr: string, marginStr: string): string {
  const cost = parseFloat(costStr);
  const margin = parseFloat(marginStr);
  if (!Number.isFinite(cost) || cost <= 0) return '';
  const m = Number.isFinite(margin) ? margin : 0;
  return String(Math.round(cost * (1 + m / 100) * 100) / 100);
}

export function calcMarginFromPrice(costStr: string, priceStr: string): string {
  const cost = parseFloat(costStr);
  const price = parseFloat(priceStr);
  if (!Number.isFinite(cost) || cost <= 0 || !Number.isFinite(price) || price < 0) {
    return '';
  }
  return String(Math.round(((price - cost) / cost) * 1000) / 10);
}

export type MutateAction = (action: () => Promise<void>) => Promise<string | null>;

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

export function createBlankImportRow(
  products: Product[],
  currentRows: ImportProductRow[],
  defaultStock: number,
  defaultLowStock: number
): ImportProductRow {
  const usedSkus = new Set([
    ...products.map((p) => p.sku.trim().toUpperCase()),
    ...currentRows.map((r) => r.sku.trim().toUpperCase()),
  ]);
  const category = 'General';
  return {
    id: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    selected: true,
    name: '',
    sku: generateUniqueSku(category, usedSkus),
    category,
    subCategory: '',
    unitLabel: '',
    price: '',
    cost: '0',
    marginPct: '',
    stock: String(Math.max(defaultStock, 0)),
    lowStock: String(Math.max(defaultLowStock, 0)),
    alreadyExists: false,
  };
}

export async function importProductRows(
  rows: ImportProductRow[],
  existingProducts: Product[],
  onMutate: MutateAction,
  shopId?: string | null
): Promise<string | null> {
  const chosen = rows.filter((r) => r.selected);
  if (chosen.length === 0) {
    return 'Select at least one item to import.';
  }

  const existingSkus = new Set(existingProducts.map((p) => p.sku.trim().toUpperCase()));
  const batchSkus = new Set<string>();

  for (const row of chosen) {
    const cleanName = row.name.trim();
    const cleanSku = row.sku.trim();
    const priceNum = parseFloat(row.price);
    if (!cleanName || !cleanSku || isNaN(priceNum) || priceNum < 0) {
      return 'Every selected row needs a name, code, and valid price.';
    }
    const skuKey = cleanSku.toUpperCase();
    if (existingSkus.has(skuKey)) {
      return `Product code "${cleanSku}" already exists in inventory.`;
    }
    if (batchSkus.has(skuKey)) {
      return `Duplicate product code "${cleanSku}" in your import list.`;
    }
    batchSkus.add(skuKey);
  }

  const payload = chosen.map((row) => ({
    name: row.name.trim(),
    sku: row.sku.trim(),
    category: row.category.trim() || 'General',
    sub_category: row.subCategory.trim() || null,
    unit_label: row.unitLabel.trim() || null,
    price: Math.round((parseFloat(row.price) || 0) * 100) / 100,
    cost: Math.round((parseFloat(row.cost) || 0) * 100) / 100,
    stock: Math.max(parseInt(row.stock) || 0, 0),
    low_stock_threshold: Math.max(parseInt(row.lowStock) || 0, 0),
  }));

  return onMutate(async () => {
    await insertProductsWithFallback(payload, shopId);
  });
}

// Excel / CSV parsing ---------------------------------------------------------

const COLUMN_ALIASES = {
  name: [
    'productname',
    'itemname',
    'dishname',
    'menuitem',
    'particulars',
    'description',
    'itemsizecolor',
    'item',
    'product',
    'dish',
    'name',
    'title',
  ],
  sku: ['sku', 'productcode', 'itemcode', 'code', 'barcode'],
  category: ['category', 'itemcategory', 'cat', 'group', 'section', 'department'],
  subCategory: ['subcategory', 'subcat', 'subtype', 'subitem'],
  unitLabel: ['size', 'unit', 'unitlabel', 'weight', 'pack', 'packsize', 'measurement', 'variant'],
  price: ['sellingprice', 'saleprice', 'unitprice', 'rate', 'price', 'mrp'],
  cost: ['costprice', 'purchaseprice', 'buyingprice', 'cost', 'cp'],
  stock: ['openingstock', 'stockonhand', 'stock', 'quantity', 'qty', 'pcs', 'units', 'count'],
  lowStock: ['lowstockthreshold', 'lowstockalert', 'lowstock', 'minstock', 'reorderlevel', 'alert'],
} as const;

export const SUMMARY_OR_HEADER_RE =
  /^(totals?|grand\s*total|sub\s*total|gross\s*subtotal|taxable\s*value|net\s*amount|round\s*off|cgst|sgst|igst|utgst|gst|discount|disc|amount\s*in\s*words|terms|authorized\s*signatory|for\s+.+|tax\s*invoice|invoice\s*no\.?|bill\s*no\.?|bill\s*form|bought\s*of|sold\s*to|messrs|qnty\.?|particulars|rate|amount|date|place\s*of\s*supply|customer\s*name|mobile|payment\s*mode|bill\s*to|ship\s*to|description|s\.?no\.?|sl\.?no\.?|कुल\s*जोड़|रकम|दर|संख्या|विवरण|हस्ताक्षर|धन्यवाद|क्रेता|विक्रेता|सर्वश्री)$/i;

const SUBCATEGORY_KEYWORDS: [RegExp, string][] = [
  [/\bt[-\s]?shirt\b|टी[-\s]?शर्ट/i, 'T-Shirt'],
  [/\bpolo\b/i, 'T-Shirt'],
  [/\bjeans\b|जींस|जीन्स/i, 'Jeans'],
  [/\btrousers?\b|ट्राउजर/i, 'Trousers'],
  [/\bpants?\b|पैंट/i, 'Trousers'],
  [/\bshirt\b|शर्ट/i, 'Shirt'],
  [/\bkurti\b|कुर्ती/i, 'Kurti'],
  [/\bkurta\b|कुर्ता/i, 'Kurta'],
  [/\bpalazzo\b|प्लाजो/i, 'Palazzo Set'],
  [/\bsaree\b|साड़ी/i, 'Saree'],
  [/\bhoodie\b|हुडी/i, 'Hoodie'],
  [/\bsweater\b|स्वेटर/i, 'Sweater'],
  [/\bcardigan\b|कार्डिगन|काडिगन/i, 'Cardigan'],
  [/\bjacket\b|जैकेट|जाकिट/i, 'Jacket'],
  [/\bupper\b|अपर/i, 'Upper'],
  [/\bharem\b|हरम|हरेम/i, 'Harem'],
  [/\btop\b|टॉप|टॉप्स/i, 'Tops'],
  [/\bshawl\b|शॉल/i, 'Shawl'],
  [/\bdress\b|ड्रेस/i, 'Dress'],
];

function normalizeHeader(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function findColumnIndex(
  headers: string[],
  aliases: readonly string[],
  excludeIndices: Set<number> = new Set()
): number {
  for (const alias of aliases) {
    const idx = headers.findIndex(
      (h, i) => !excludeIndices.has(i) && normalizeHeader(h) === alias
    );
    if (idx !== -1) return idx;
  }
  for (const alias of aliases) {
    const idx = headers.findIndex((h, i) => {
      if (excludeIndices.has(i)) return false;
      const norm = normalizeHeader(h);
      if (!norm) return false;
      // Avoid matching total/taxable/gst/disc columns as price/rate
      if (aliases === COLUMN_ALIASES.price && /total|tax|gst|disc|amount/.test(norm)) {
        return false;
      }
      return norm.includes(alias);
    });
    if (idx !== -1) return idx;
  }
  return -1;
}

function parseNumericCell(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string') {
    const cleaned = value.replace(/[^0-9.-]/g, '');
    if (!cleaned || cleaned === '-' || cleaned === '.') return null;
    const num = parseFloat(cleaned);
    return Number.isFinite(num) ? num : null;
  }
  return null;
}

function findHeaderRowIndex(matrix: unknown[][]): number {
  const limit = Math.min(matrix.length, 40);
  let bestIdx = 0;
  let bestScore = -1;

  for (let r = 0; r < limit; r += 1) {
    const row = matrix[r] ?? [];
    const cells = row.map((c) => String(c ?? '').trim());
    const nonEmptyCount = cells.filter(Boolean).length;
    if (nonEmptyCount < 2) continue;

    const nameIdx = findColumnIndex(cells, COLUMN_ALIASES.name);
    const priceIdx = findColumnIndex(cells, COLUMN_ALIASES.price);
    const stockIdx = findColumnIndex(cells, COLUMN_ALIASES.stock);

    let score = 0;
    if (nameIdx !== -1) score += 3;
    if (priceIdx !== -1) score += 3;
    if (stockIdx !== -1) score += 2;

    for (const c of cells) {
      const norm = normalizeHeader(c);
      if (/^(sno|slno|srno|hsn|sac|sku|code|category|size|total|taxable|gst|disc)/.test(norm)) {
        score += 1;
      }
    }

    if (score > bestScore && (nameIdx !== -1 || priceIdx !== -1)) {
      bestScore = score;
      bestIdx = r;
    }
  }

  return bestIdx;
}

export function inferItemMetadata(name: string): {
  category: string;
  subCategory: string;
  unitLabel: string;
} {
  let category = '';
  if (/\b(women'?s?|ladies)\b/i.test(name)) category = 'Ladies';
  else if (/\b(men'?s?|gents)\b/i.test(name)) category = 'Gents';
  else if (/\b(kids?'?|children|boys?|girls?)\b/i.test(name)) category = 'Children';

  let subCategory = '';
  for (const [pattern, label] of SUBCATEGORY_KEYWORDS) {
    if (pattern.test(name)) {
      subCategory = label;
      break;
    }
  }

  let unitLabel = '';
  const parenMatch = name.match(/\(([^)]+)\)/);
  if (parenMatch) {
    const firstPart = parenMatch[1].split(',')[0]?.trim() ?? '';
    if (
      /^(xs|s|m|l|xl|xxl|3xl|free\s*size|\d{2}|\d{1,2}-\d{1,2}\s*y|\d+(?:\.\d+)?\s*(?:kg|g|gm|ml|l|pc|pcs|pack))$/i.test(
        firstPart
      )
    ) {
      unitLabel = firstPart;
    }
  }
  if (!unitLabel) {
    const weightMatch = name.match(/\b(\d+(?:\.\d+)?\s*(?:kg|g|gm|ml|l))\b/i);
    if (weightMatch) unitLabel = weightMatch[1];
  }
  if (!unitLabel) {
    const garmentSizeMatch = name.match(
      /\b((?:xs|xxl|3xl|xl|s|m|l)(?:-\d{1,2})?|\d{2}-\d{2}|\d{2}-0|28|30|32|34|36|38|40|42|44)\b/i
    );
    if (garmentSizeMatch) unitLabel = garmentSizeMatch[1].toUpperCase();
  }

  return { category, subCategory, unitLabel };
}

export interface ParsedWorkbook {
  sheetNames: string[];
  parseSheet: (
    sheetName: string,
    defaultStock: number,
    defaultLowStock: number,
    defaultMarginPct?: number
  ) => { rows: ImportProductRow[]; detectedAsBill: boolean };
}

export async function parseExcelWorkbook(
  file: File,
  existingProducts: Product[]
): Promise<ParsedWorkbook> {
  const XLSX = await import('xlsx');
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });

  const parseSheet = (
    sheetName: string,
    defaultStock: number,
    defaultLowStock: number,
    defaultMarginPct = 0
  ): { rows: ImportProductRow[]; detectedAsBill: boolean } => {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) return { rows: [], detectedAsBill: false };

    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
    });
    if (matrix.length === 0) return { rows: [], detectedAsBill: false };

    const headerRowIndex = findHeaderRowIndex(matrix);
    const headers = (matrix[headerRowIndex] ?? []).map((c) => String(c ?? '').trim());
    const dataRows = matrix.slice(headerRowIndex + 1);
    if (dataRows.length === 0) return { rows: [], detectedAsBill: false };

    const usedCols = new Set<number>();
    let nameIdx = findColumnIndex(headers, COLUMN_ALIASES.name);
    if (nameIdx === -1) {
      const sampleRow = dataRows.find((r) => r.some((c) => String(c ?? '').trim().length > 0)) ?? [];
      nameIdx = sampleRow.findIndex(
        (c) => typeof c === 'string' && c.trim().length > 1 && parseNumericCell(c) === null
      );
    }
    if (nameIdx !== -1) usedCols.add(nameIdx);

    const skuIdx = findColumnIndex(headers, COLUMN_ALIASES.sku, usedCols);
    if (skuIdx !== -1) usedCols.add(skuIdx);
    const categoryIdx = findColumnIndex(headers, COLUMN_ALIASES.category, usedCols);
    if (categoryIdx !== -1) usedCols.add(categoryIdx);
    const subCategoryIdx = findColumnIndex(headers, COLUMN_ALIASES.subCategory, usedCols);
    if (subCategoryIdx !== -1) usedCols.add(subCategoryIdx);
    const unitLabelIdx = findColumnIndex(headers, COLUMN_ALIASES.unitLabel, usedCols);
    if (unitLabelIdx !== -1) usedCols.add(unitLabelIdx);

    let priceIdx = findColumnIndex(headers, COLUMN_ALIASES.price, usedCols);
    if (priceIdx === -1) {
      const sampleRow = dataRows[0] ?? [];
      priceIdx = sampleRow.findIndex(
        (c, i) => !usedCols.has(i) && parseNumericCell(c) !== null
      );
    }
    if (priceIdx !== -1) usedCols.add(priceIdx);

    const costIdx = findColumnIndex(headers, COLUMN_ALIASES.cost, usedCols);
    if (costIdx !== -1) usedCols.add(costIdx);
    const stockIdx = findColumnIndex(headers, COLUMN_ALIASES.stock, usedCols);
    if (stockIdx !== -1) usedCols.add(stockIdx);
    const lowStockIdx = findColumnIndex(headers, COLUMN_ALIASES.lowStock, usedCols);
    if (lowStockIdx !== -1) usedCols.add(lowStockIdx);

    const detectPortionLabel = (header: string): string | null => {
      if (/\bhalf\b/i.test(header)) return 'Half';
      if (/\bfull\b/i.test(header)) return 'Full';
      if (/\bquarter\b|\bqtr\b/i.test(header)) return 'Quarter';
      if (/\bsmall\b/i.test(header)) return 'Small';
      if (/\bmedium\b|\bmed\b/i.test(header)) return 'Medium';
      if (/\blarge\b/i.test(header)) return 'Large';
      if (/\bregular\b|\breg\b/i.test(header)) return 'Regular';
      if (/\bfamily\b/i.test(header)) return 'Family';
      return null;
    };

    const isPriceHeader = (header: string): boolean => {
      const norm = normalizeHeader(header);
      if (!norm || /total|tax|gst|disc|amount/.test(norm)) return false;
      return (
        COLUMN_ALIASES.price.some((alias) => norm === alias || norm.includes(alias)) ||
        /[₹$€£]/.test(header)
      );
    };

    const priceCols: Array<{ idx: number; portionLabel: string | null }> = [];
    const seenPriceCols = new Set<number>();

    if (priceIdx !== -1) {
      priceCols.push({
        idx: priceIdx,
        portionLabel: detectPortionLabel(headers[priceIdx] ?? ''),
      });
      seenPriceCols.add(priceIdx);
    }

    for (let c = 0; c < headers.length; c += 1) {
      if (usedCols.has(c) || seenPriceCols.has(c)) continue;
      const h = headers[c] ?? '';
      const portion = detectPortionLabel(h);
      if (isPriceHeader(h) || (portion && dataRows.some((r) => parseNumericCell(r[c]) !== null))) {
        priceCols.push({ idx: c, portionLabel: portion });
        seenPriceCols.add(c);
        usedCols.add(c);
      }
    }

    priceCols.sort((a, b) => a.idx - b.idx);

    // Treat single-rate supplier invoices/bills as Cost Price when no dedicated Cost column exists
    const hasInvoiceHeaderCols = headers.some((h) =>
      /^(hsn|sac|taxable|cgst|sgst|igst|gst|disc)/i.test(normalizeHeader(h))
    );
    const priceHeaderNorm = priceIdx !== -1 ? normalizeHeader(headers[priceIdx] ?? '') : '';
    const detectedAsBill =
      costIdx === -1 &&
      priceCols.length <= 1 &&
      (headerRowIndex > 0 || hasInvoiceHeaderCols || priceHeaderNorm.includes('rate'));

    const usedSkus = new Set(existingProducts.map((p) => p.sku.trim().toUpperCase()));
    const existingNames = new Set(existingProducts.map((p) => p.name.trim().toLowerCase()));

    const rows: ImportProductRow[] = [];

    for (let idx = 0; idx < dataRows.length; idx += 1) {
      const record = dataRows[idx] ?? [];
      const name = nameIdx !== -1 ? String(record[nameIdx] ?? '').trim() : '';
      if (!name) continue;
      if (SUMMARY_OR_HEADER_RE.test(name)) continue;

      const filledPrices = priceCols
        .map((col) => ({
          col,
          rate: parseNumericCell(record[col.idx]),
        }))
        .filter((entry): entry is { col: { idx: number; portionLabel: string | null }; rate: number } =>
          entry.rate !== null && entry.rate >= 0
        );

      // Skip totals/summary rows in invoices that lack any valid price when price columns exist
      if (priceCols.length > 0 && filledPrices.length === 0) continue;

      const inferred = inferItemMetadata(name);
      const category =
        (categoryIdx !== -1 ? String(record[categoryIdx] ?? '').trim() : '') ||
        inferred.category ||
        'General';
      const subCategory =
        (subCategoryIdx !== -1 ? String(record[subCategoryIdx] ?? '').trim() : '') ||
        inferred.subCategory;
      const baseUnitLabel =
        (unitLabelIdx !== -1 ? String(record[unitLabelIdx] ?? '').trim() : '') ||
        inferred.unitLabel;

      const rawSku = skuIdx !== -1 ? String(record[skuIdx] ?? '').trim() : '';
      const parsedCost = costIdx !== -1 ? parseNumericCell(record[costIdx]) : null;
      const parsedStock = stockIdx !== -1 ? parseNumericCell(record[stockIdx]) : null;
      const parsedLowStock = lowStockIdx !== -1 ? parseNumericCell(record[lowStockIdx]) : null;
      const alreadyExists = existingNames.has(name.toLowerCase());

      const variantsToEmit =
        filledPrices.length > 0
          ? filledPrices
          : [{ col: { idx: -1, portionLabel: null }, rate: 0 }];

      variantsToEmit.forEach((variant, variantIdx) => {
        const parsedRate = variant.rate;
        let sku = '';
        if (rawSku) {
          const suffix =
            variantsToEmit.length > 1
              ? `-${(variant.col.portionLabel || String(variantIdx + 1)).toUpperCase().replace(/[^A-Z0-9]/g, '')}`
              : '';
          let candidate = `${rawSku}${suffix}`;
          if (usedSkus.has(candidate.toUpperCase())) {
            candidate = generateUniqueSku(category, usedSkus);
          } else {
            usedSkus.add(candidate.toUpperCase());
          }
          sku = candidate;
        } else {
          sku = generateUniqueSku(category, usedSkus);
        }

        let unitLabel = baseUnitLabel;
        if (variantsToEmit.length > 1 && variant.col.portionLabel) {
          unitLabel = baseUnitLabel
            ? `${baseUnitLabel} · ${variant.col.portionLabel}`
            : variant.col.portionLabel;
        } else if (
          variantsToEmit.length === 1 &&
          priceCols.length > 1 &&
          !unitLabel &&
          variant.col.portionLabel &&
          !/^full$/i.test(variant.col.portionLabel)
        ) {
          unitLabel = variant.col.portionLabel;
        }

          let costStr = '0';
          let priceStr = '0';
          let marginStr = '';

          if(detectedAsBill) {
            costStr = parsedRate >= 0 ? String(parsedRate) : '0';
            marginStr = String(defaultMarginPct);
            priceStr = calcPriceFromMargin(costStr, marginStr) || costStr;
          } else {
            priceStr = parsedRate >= 0 ? String(parsedRate) : '0';
            costStr = parsedCost !== null && parsedCost >= 0 ? String(parsedCost) : '0';
            marginStr = calcMarginFromPrice(costStr, priceStr);
          }

        rows.push({
            id: `xlsx-${idx}-${variantIdx}-${Math.random().toString(36).slice(2, 7)}`,
            selected: !alreadyExists,
            name,
            sku,
            category,
            subCategory,
            unitLabel,
            price: priceStr,
            cost: costStr,
            marginPct: marginStr,
            stock:
              parsedStock !== null && parsedStock >= 0
                ? String(Math.round(parsedStock))
                : String(Math.max(defaultStock, 0)),
            lowStock:
              parsedLowStock !== null && parsedLowStock >= 0
                ? String(Math.round(parsedLowStock))
                : String(Math.max(defaultLowStock, 0)),
            alreadyExists,
          });
        });
      }

    return { rows, detectedAsBill };
    };

    return {
      sheetNames: workbook.SheetNames,
      parseSheet,
    };
  }

  export async function downloadSampleExcelTemplate(): Promise<void> {
    const XLSX = await import('xlsx');
    const sampleRows = [
      {
        'Product Name': 'Basmati Rice',
        Code: 'GRA-001',
        Category: 'Grains & Rice',
        'Sub-category': 'Packaged',
        'Size / Unit': '10 kg',
        Price: 950,
        Cost: 820,
        Stock: 25,
        'Low Stock Alert': 5,
      },
      {
        'Product Name': 'Cotton Polo T-Shirt',
        Code: 'GEN-001',
        Category: 'Gents',
        'Sub-category': 'T-Shirt',
        'Size / Unit': 'XL',
        Price: 600,
        Cost: 420,
        Stock: 16,
        'Low Stock Alert': 5,
      },
      {
        'Product Name': 'Stretchable Denim Jeans',
        Code: 'LAD-001',
        Category: 'Ladies',
        'Sub-category': 'Jeans',
        'Size / Unit': '32',
        Price: 1400,
        Cost: 980,
        Stock: 10,
        'Low Stock Alert': 4,
      },
    ];
    const sheet = XLSX.utils.json_to_sheet(sampleRows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, 'Inventory');
    XLSX.writeFile(workbook, 'inventory-import-template.xlsx');
  }
