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
  stock: string;
  lowStock: string;
  alreadyExists: boolean;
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
  name: ['name', 'productname', 'item', 'itemname', 'dish', 'dishname', 'menuitem', 'title', 'product'],
  sku: ['sku', 'code', 'productcode', 'itemcode', 'barcode'],
  category: ['category', 'cat', 'group', 'section', 'type', 'department'],
  subCategory: ['subcategory', 'subcat', 'subtype', 'subitem'],
  unitLabel: ['size', 'unit', 'unitlabel', 'weight', 'pack', 'packsize', 'measurement', 'variant'],
  price: ['price', 'sellingprice', 'saleprice', 'rate', 'mrp', 'amount', 'unitprice'],
  cost: ['cost', 'costprice', 'purchaseprice', 'buyingprice', 'cp'],
  stock: ['stock', 'qty', 'quantity', 'openingstock', 'stockonhand', 'inventory', 'count'],
  lowStock: ['lowstock', 'lowstockthreshold', 'lowstockalert', 'minstock', 'reorderlevel', 'alert'],
} as const;

function normalizeHeader(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function findColumnKey(
  headers: string[],
  aliases: readonly string[]
): string | null {
  for (const alias of aliases) {
    const hit = headers.find((h) => normalizeHeader(h) === alias);
    if (hit) return hit;
  }
  for (const alias of aliases) {
    const hit = headers.find((h) => normalizeHeader(h).includes(alias));
    if (hit) return hit;
  }
  return null;
}

function parseNumericCell(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string') {
    const cleaned = value.replace(/[^0-9.-]/g, '');
    if (!cleaned) return null;
    const num = parseFloat(cleaned);
    return Number.isFinite(num) ? num : null;
  }
  return null;
}

export interface ParsedWorkbook {
  sheetNames: string[];
  parseSheet: (
    sheetName: string,
    defaultStock: number,
    defaultLowStock: number
  ) => ImportProductRow[];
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
    defaultLowStock: number
  ): ImportProductRow[] => {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) return [];

    const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
      defval: '',
    });
    if (rawRows.length === 0) return [];

    const headers = Object.keys(rawRows[0]);
    const nameKey =
      findColumnKey(headers, COLUMN_ALIASES.name) ??
      headers.find((h) => typeof rawRows[0][h] === 'string') ??
      null;
    const skuKey = findColumnKey(headers, COLUMN_ALIASES.sku);
    const categoryKey = findColumnKey(headers, COLUMN_ALIASES.category);
    const subCategoryKey = findColumnKey(headers, COLUMN_ALIASES.subCategory);
    const unitLabelKey = findColumnKey(headers, COLUMN_ALIASES.unitLabel);
    const priceKey =
      findColumnKey(headers, COLUMN_ALIASES.price) ??
      headers.find((h) => h !== nameKey && parseNumericCell(rawRows[0][h]) !== null) ??
      null;
    const costKey = findColumnKey(headers, COLUMN_ALIASES.cost);
    const stockKey = findColumnKey(headers, COLUMN_ALIASES.stock);
    const lowStockKey = findColumnKey(headers, COLUMN_ALIASES.lowStock);

    const usedSkus = new Set(existingProducts.map((p) => p.sku.trim().toUpperCase()));
    const existingNames = new Set(existingProducts.map((p) => p.name.trim().toLowerCase()));

    const rows: ImportProductRow[] = [];

    for (let idx = 0; idx < rawRows.length; idx += 1) {
      const record = rawRows[idx];
      const name = nameKey ? String(record[nameKey] ?? '').trim() : '';
      if (!name) continue;

      const category =
        (categoryKey ? String(record[categoryKey] ?? '').trim() : '') || 'General';
      const subCategory = subCategoryKey
        ? String(record[subCategoryKey] ?? '').trim()
        : '';
      const unitLabel = unitLabelKey
        ? String(record[unitLabelKey] ?? '').trim()
        : '';

      const rawSku = skuKey ? String(record[skuKey] ?? '').trim() : '';
      let sku = rawSku;
      if (!sku) {
        sku = generateUniqueSku(category, usedSkus);
      } else {
        usedSkus.add(sku.toUpperCase());
      }

      const parsedPrice = priceKey ? parseNumericCell(record[priceKey]) : null;
      const parsedCost = costKey ? parseNumericCell(record[costKey]) : null;
      const parsedStock = stockKey ? parseNumericCell(record[stockKey]) : null;
      const parsedLowStock = lowStockKey ? parseNumericCell(record[lowStockKey]) : null;

      const alreadyExists = existingNames.has(name.toLowerCase());

      rows.push({
        id: `xlsx-${idx}-${Math.random().toString(36).slice(2, 7)}`,
        selected: !alreadyExists,
        name,
        sku,
        category,
        subCategory,
        unitLabel,
        price: parsedPrice !== null && parsedPrice >= 0 ? String(parsedPrice) : '0',
        cost: parsedCost !== null && parsedCost >= 0 ? String(parsedCost) : '0',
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
    }

    return rows;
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
      'Product Name': 'Masala Dosa',
      Code: 'DOS-101',
      Category: 'Dosas',
      Price: 90,
      Cost: 32,
      Stock: 50,
      'Low Stock Alert': 10,
    },
    {
      'Product Name': 'Filter Coffee',
      Code: 'BEV-101',
      Category: 'Beverages',
      Price: 30,
      Cost: 9,
      Stock: 100,
      'Low Stock Alert': 20,
    },
    {
      'Product Name': 'Paneer Tikka',
      Code: 'STR-101',
      Category: 'Starters',
      Price: 180,
      Cost: 75,
      Stock: 30,
      'Low Stock Alert': 5,
    },
  ];
  const sheet = XLSX.utils.json_to_sheet(sampleRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'Inventory');
  XLSX.writeFile(workbook, 'inventory-import-template.xlsx');
}

