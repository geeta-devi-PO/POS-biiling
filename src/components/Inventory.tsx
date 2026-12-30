import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Boxes,
  Check,
  FileSpreadsheet,
  FolderPlus,
  ImagePlus,
  Pencil,
  Plus,
  Search,
  Tags,
  Trash2,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Product } from '@/lib/types';
import { formatMoney, useShop } from '@/lib/shop-context';
import { getShopPreset } from '@/lib/shop-presets';
import {
  insertProductsWithFallback,
  updateProductWithFallback,
} from '@/lib/product-extras';
import MenuImageImportModal from '@/components/MenuImageImportModal';
import ExcelImportModal from '@/components/ExcelImportModal';
import RevenuePasswordGate from '@/components/RevenuePasswordGate';

export type MutateFn = (action: () => Promise<void>) => Promise<string | null>;

interface InventoryProps {
  products: Product[];
  onMutate: MutateFn;
}

interface FormState {
  name: string;
  sku: string;
  category: string;
  subCategory: string;
  unitLabel: string;
  price: string;
  cost: string;
  stock: string;
  lowStock: string;
}

interface VariantDraft {
  unitLabel: string;
  sku: string;
  price: string;
  cost: string;
  stock: string;
  priceEdited?: boolean;
  costEdited?: boolean;
  stockEdited?: boolean;
}

function makeVariantSku(baseSku: string, unitLabel: string): string {
  const cleanBase = baseSku.trim() || 'ITEM';
  const suffix = unitLabel
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '');
  return suffix ? `${cleanBase}-${suffix}` : cleanBase;
}

function generateUniqueSku(
  name: string,
  usedSkus: Set<string>,
  unitLabel?: string | null
): string {
  const nameToken =
    name
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '')
      .slice(0, 6) || 'ITEM';
  const unitToken = (unitLabel ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .slice(0, 4);
  const prefix = unitToken ? `${nameToken}-${unitToken}` : nameToken;

  let seq = 101;
  while (seq < 99999) {
    const candidate = `${prefix}-${seq}`;
    if (!usedSkus.has(candidate.toUpperCase())) {
      usedSkus.add(candidate.toUpperCase());
      return candidate;
    }
    seq += 1;
  }
  const fallback = `${prefix}-${Date.now().toString(36).toUpperCase()}`;
  usedSkus.add(fallback.toUpperCase());
  return fallback;
}

interface CustomTaxonomy {
  categories: string[];
  subCategories: string[];
}

function taxonomyStorageKey(shopId: string): string {
  return `pos_inventory_custom_taxonomy_${shopId}`;
}

function readCustomTaxonomy(shopId?: string | null): CustomTaxonomy {
  if (!shopId) return { categories: [], subCategories: [] };
  try {
    const raw = localStorage.getItem(taxonomyStorageKey(shopId));
    if (!raw) return { categories: [], subCategories: [] };
    const parsed = JSON.parse(raw) as Partial<CustomTaxonomy>;
    return {
      categories: Array.isArray(parsed.categories)
        ? parsed.categories.filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        : [],
      subCategories: Array.isArray(parsed.subCategories)
        ? parsed.subCategories.filter(
            (v): v is string => typeof v === 'string' && v.trim().length > 0
          )
        : [],
    };
  } catch {
    return { categories: [], subCategories: [] };
  }
}

function writeCustomTaxonomy(shopId: string | undefined | null, value: CustomTaxonomy): void {
  if (!shopId) return;
  try {
    localStorage.setItem(taxonomyStorageKey(shopId), JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

const EMPTY_FORM: FormState = {
  name: '',
  sku: '',
  category: '',
  subCategory: '',
  unitLabel: '',
  price: '',
  cost: '',
  stock: '',
  lowStock: '5',
};

export default function Inventory({ products, onMutate }: InventoryProps) {
  return (
    <RevenuePasswordGate
      title="Inventory Protected"
      description="Enter your password to view inventory stock, cost prices, and manage products."
    >
      <InventoryContent products={products} onMutate={onMutate} />
    </RevenuePasswordGate>
  );
}

function InventoryContent({ products, onMutate }: InventoryProps) {
  const { shop } = useShop();
  const preset = getShopPreset(shop?.shop_type);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [customTaxonomy, setCustomTaxonomy] = useState<CustomTaxonomy>(() =>
    readCustomTaxonomy(shop?.id)
  );
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [newSubCategoryInput, setNewSubCategoryInput] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkCategory, setBulkCategory] = useState('');
  const [bulkCustomCategory, setBulkCustomCategory] = useState('');
  const [bulkSubCategory, setBulkSubCategory] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [inlineCatProductId, setInlineCatProductId] = useState<string | null>(null);
  const [inlineCategory, setInlineCategory] = useState('');
  const [inlineSubCategory, setInlineSubCategory] = useState('');
  const [inlineSaving, setInlineSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [showMenuImport, setShowMenuImport] = useState(false);
  const [showExcelImport, setShowExcelImport] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [multiVariant, setMultiVariant] = useState(false);
  const [variants, setVariants] = useState<VariantDraft[]>([]);
  const [customVariantUnit, setCustomVariantUnit] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setCustomTaxonomy(readCustomTaxonomy(shop?.id));
  }, [shop?.id]);

  function saveCustomCategory(catName: string) {
    const clean = catName.trim();
    if (!clean) return;
    setCustomTaxonomy((prev) => {
      if (prev.categories.some((c) => c.toLowerCase() === clean.toLowerCase())) return prev;
      const next = { ...prev, categories: [...prev.categories, clean] };
      writeCustomTaxonomy(shop?.id, next);
      return next;
    });
  }

  function saveCustomSubCategory(subName: string) {
    const clean = subName.trim();
    if (!clean) return;
    setCustomTaxonomy((prev) => {
      if (prev.subCategories.some((s) => s.toLowerCase() === clean.toLowerCase())) return prev;
      const next = { ...prev, subCategories: [...prev.subCategories, clean] };
      writeCustomTaxonomy(shop?.id, next);
      return next;
    });
  }

  function removeCustomCategory(catName: string) {
    setCustomTaxonomy((prev) => {
      const next = {
        ...prev,
        categories: prev.categories.filter((c) => c !== catName),
      };
      writeCustomTaxonomy(shop?.id, next);
      return next;
    });
  }

  function removeCustomSubCategory(subName: string) {
    setCustomTaxonomy((prev) => {
      const next = {
        ...prev,
        subCategories: prev.subCategories.filter((s) => s !== subName),
      };
      writeCustomTaxonomy(shop?.id, next);
      return next;
    });
  }

  const categories = useMemo(
    () =>
      Array.from(
        new Set([
          ...preset.categories,
          ...customTaxonomy.categories,
          ...products.map((p) => p.category),
        ])
      ).sort(),
    [preset.categories, customTaxonomy.categories, products]
  );

  const subCategories = useMemo(
    () =>
      Array.from(
        new Set([
          ...preset.subCategories,
          ...customTaxonomy.subCategories,
          ...products.map((p) => p.sub_category).filter((v): v is string => Boolean(v)),
        ])
      ).sort(),
    [preset.subCategories, customTaxonomy.subCategories, products]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
      return (
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.sub_category ?? '').toLowerCase().includes(q) ||
        (p.unit_label ?? '').toLowerCase().includes(q)
      );
    });
  }, [products, search, categoryFilter]);

  const stats = useMemo(() => {
    const lowCount = products.filter((p) => p.stock > 0 && p.stock <= p.low_stock_threshold).length;
    const outCount = products.filter((p) => p.stock === 0).length;
    const stockValue = products.reduce((s, p) => s + p.stock * p.cost, 0);
    return { lowCount, outCount, stockValue };
  }, [products]);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setMultiVariant(false);
    setVariants([]);
    setCustomVariantUnit('');
    setError(null);
    setShowForm(true);
  }

  function openEdit(p: Product) {
    setEditing(p);
    setMultiVariant(false);
    setVariants([]);
    setCustomVariantUnit('');
    setForm({
      name: p.name,
      sku: p.sku,
      category: p.category,
      subCategory: p.sub_category ?? '',
      unitLabel: p.unit_label ?? '',
      price: String(p.price),
      cost: String(p.cost),
      stock: String(p.stock),
      lowStock: String(p.low_stock_threshold),
    });
    setError(null);
    setShowForm(true);
  }

  function toggleVariantSize(sizeLabel: string) {
    setVariants((prev) => {
      const exists = prev.some((v) => v.unitLabel.toLowerCase() === sizeLabel.toLowerCase());
      if (exists) {
        return prev.filter((v) => v.unitLabel.toLowerCase() !== sizeLabel.toLowerCase());
      }
      return [
        ...prev,
        {
          unitLabel: sizeLabel,
          sku: form.sku.trim() ? makeVariantSku(form.sku, sizeLabel) : '',
          price: form.price,
          cost: form.cost,
          stock: form.stock,
        },
      ];
    });
  }

  function addCustomVariantSize() {
    const clean = customVariantUnit.trim();
    if (!clean) return;
    setVariants((prev) => {
      if (prev.some((v) => v.unitLabel.toLowerCase() === clean.toLowerCase())) return prev;
      return [
        ...prev,
        {
          unitLabel: clean,
          sku: form.sku.trim() ? makeVariantSku(form.sku, clean) : '',
          price: form.price,
          cost: form.cost,
          stock: form.stock,
        },
      ];
    });
    setCustomVariantUnit('');
  }

  function updateVariantField(
    index: number,
    patch: Partial<VariantDraft>
  ) {
    setVariants((prev) => prev.map((v, i) => (i === index ? { ...v, ...patch } : v)));
  }

  function toggleMultiMode() {
    const next = !multiVariant;
    setMultiVariant(next);
    if (next && variants.length === 0 && form.unitLabel.trim()) {
      const label = form.unitLabel.trim();
      setVariants([
        {
          unitLabel: label,
          sku: form.sku.trim() ? makeVariantSku(form.sku, label) : '',
          price: form.price,
          cost: form.cost,
          stock: form.stock,
        },
      ]);
    }
  }

  async function handleSave() {
    const finalCategory = form.category.trim() || 'General';
    const finalSubCategory = form.subCategory.trim() || null;
    if (form.category.trim()) saveCustomCategory(finalCategory);
    if (finalSubCategory) saveCustomSubCategory(finalSubCategory);

    if (!editing && multiVariant) {
      if (!form.name.trim()) {
        setError('Product name is required.');
        return;
      }
      if (variants.length === 0) {
        setError('Select at least one size / unit to create.');
        return;
      }
      const existingSkus = new Set(products.map((p) => p.sku.trim().toUpperCase()));
      const seen = new Set<string>();
      const resolvedSkus: string[] = [];
      for (const v of variants) {
        if (!v.price) {
          setError(`Selling price is required for ${v.unitLabel}.`);
          return;
        }
        const manualSku = v.sku.trim();
        let finalSku = manualSku;
        if (!finalSku) {
          const pool = new Set([...existingSkus, ...seen]);
          finalSku = generateUniqueSku(form.name, pool, v.unitLabel);
        } else {
          const key = finalSku.toUpperCase();
          if (existingSkus.has(key)) {
            setError(`Product code "${finalSku}" already exists.`);
            return;
          }
          if (seen.has(key)) {
            setError(`Duplicate product code "${finalSku}".`);
            return;
          }
        }
        seen.add(finalSku.toUpperCase());
        resolvedSkus.push(finalSku);
      }

      setSaving(true);
      setError(null);
      const rows = variants.map((v, idx) => ({
        name: form.name.trim(),
        sku: resolvedSkus[idx],
        category: finalCategory,
        sub_category: finalSubCategory,
        unit_label: v.unitLabel.trim() || null,
        price: parseFloat(v.price) || 0,
        cost: parseFloat(v.cost) || 0,
        stock: Math.max(parseInt(v.stock) || 0, 0),
        low_stock_threshold: Math.max(parseInt(form.lowStock) || 0, 0),
      }));
      const err = await onMutate(async () => {
        await insertProductsWithFallback(rows, shop?.id);
      });
      setSaving(false);
      if (err) {
        setError(err);
        return;
      }
      setShowForm(false);
      return;
    }

    if (!form.name.trim() || !form.price) {
      setError('Product name and selling price are required.');
      return;
    }
    const existingSkus = new Set(
      products
        .filter((p) => !editing || p.id !== editing.id)
        .map((p) => p.sku.trim().toUpperCase())
    );
    const resolvedSku = form.sku.trim()
      ? form.sku.trim()
      : generateUniqueSku(form.name, existingSkus, form.unitLabel);

    setSaving(true);
    setError(null);
    const values = {
      name: form.name.trim(),
      sku: resolvedSku,
      category: finalCategory,
      sub_category: finalSubCategory,
      unit_label: form.unitLabel.trim() || null,
      price: parseFloat(form.price) || 0,
      cost: parseFloat(form.cost) || 0,
      stock: Math.max(parseInt(form.stock) || 0, 0),
      low_stock_threshold: Math.max(parseInt(form.lowStock) || 0, 0),
    };
    const err = await onMutate(async () => {
      if (editing) {
        await updateProductWithFallback(editing.id, values, shop?.id);
      } else {
        await insertProductsWithFallback([values], shop?.id);
      }
    });
    setSaving(false);
    if (err) {
      setError(err);
      return;
    }
    setShowForm(false);
  }

  function toggleRowSelection(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const allVisibleSelected =
    filtered.length > 0 && filtered.every((p) => selectedIds.has(p.id));

  function toggleSelectAllVisible() {
    if (allVisibleSelected) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const p of filtered) next.delete(p.id);
        return next;
      });
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const p of filtered) next.add(p.id);
        return next;
      });
    }
  }

  function startInlineCategoryEdit(p: Product) {
    setInlineCatProductId(p.id);
    setInlineCategory(p.category);
    setInlineSubCategory(p.sub_category ?? '');
  }

  async function saveInlineCategory(p: Product) {
    const cleanCat = inlineCategory.trim() || 'General';
    const cleanSub = inlineSubCategory.trim() || null;
    saveCustomCategory(cleanCat);
    if (cleanSub) saveCustomSubCategory(cleanSub);
    setInlineSaving(true);
    await onMutate(async () => {
      await updateProductWithFallback(
        p.id,
        {
          name: p.name,
          sku: p.sku,
          category: cleanCat,
          sub_category: cleanSub,
          unit_label: p.unit_label ?? null,
          price: p.price,
          cost: p.cost,
          stock: p.stock,
          low_stock_threshold: p.low_stock_threshold,
        },
        shop?.id
      );
    });
    setInlineSaving(false);
    setInlineCatProductId(null);
  }

  async function handleBulkCategoryUpdate() {
    const rawCat =
      bulkCategory === '__custom__' ? bulkCustomCategory.trim() : bulkCategory.trim();
    if (!rawCat || selectedIds.size === 0 || bulkBusy) return;
    const cleanSub = bulkSubCategory.trim();
    saveCustomCategory(rawCat);
    if (cleanSub) saveCustomSubCategory(cleanSub);

    const targets = products.filter((p) => selectedIds.has(p.id));
    setBulkBusy(true);
    await onMutate(async () => {
      for (const p of targets) {
        await updateProductWithFallback(
          p.id,
          {
            name: p.name,
            sku: p.sku,
            category: rawCat,
            sub_category: cleanSub ? cleanSub : (p.sub_category ?? null),
            unit_label: p.unit_label ?? null,
            price: p.price,
            cost: p.cost,
            stock: p.stock,
            low_stock_threshold: p.low_stock_threshold,
          },
          shop?.id
        );
      }
    });
    setBulkBusy(false);
    setSelectedIds(new Set());
    setBulkCategory('');
    setBulkCustomCategory('');
    setBulkSubCategory('');
  }

  async function adjustStock(p: Product, delta: number) {
    const next = p.stock + delta;
    if (next < 0) return;
    await onMutate(async () => {
      const { error: e } = await supabase
        .from('products')
        .update({ stock: next })
        .eq('id', p.id);
      if (e) throw e;
    });
  }

  async function handleDelete(p: Product) {
    if (!confirm(`Delete "${p.name}"? This cannot be undone.`)) return;
    await onMutate(async () => {
      const { error: e } = await supabase.from('products').delete().eq('id', p.id);
      if (e) throw e;
    });
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Products" value={String(products.length)} icon={<Boxes className="w-5 h-5" />} tone="slate" />
        <StatCard label="Stock value" value={formatMoney(stats.stockValue, shop)} icon={<Boxes className="w-5 h-5" />} tone="emerald" />
        <StatCard label="Low stock" value={String(stats.lowCount)} icon={<AlertTriangle className="w-5 h-5" />} tone="amber" />
        <StatCard label="Out of stock" value={String(stats.outCount)} icon={<AlertTriangle className="w-5 h-5" />} tone="red" />
      </div>

      <div className="flex flex-col lg:flex-row gap-3">
        <div className="flex flex-1 gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
            />
          </div>
          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 focus:outline-none"
          >
            <option value="All">All Categories ({products.length})</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowCategoryModal(true)}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 transition-colors"
          >
            <FolderPlus className="w-4 h-4 text-emerald-600" /> Categories
          </button>
          <button
            onClick={() => setShowExcelImport(true)}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 transition-colors"
          >
            <FileSpreadsheet className="w-4 h-4" /> Import Excel
          </button>
          <button
            onClick={() => setShowMenuImport(true)}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 transition-colors"
          >
            <ImagePlus className="w-4 h-4" /> Import Photo
          </button>
          <button
            onClick={openCreate}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors"
          >
            <Plus className="w-4 h-4" /> Add Product
          </button>
        </div>
      </div>

      {selectedIds.size > 0 && (
        <div className="bg-slate-900 text-white rounded-2xl p-3.5 flex flex-wrap items-center gap-3 shadow-sm">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold">
              {selectedIds.size} selected
            </span>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="text-xs text-slate-300 hover:text-white underline"
            >
              Clear
            </button>
          </div>

          <div className="flex flex-1 flex-wrap items-center gap-2">
            <select
              aria-label="Bulk target category"
              value={bulkCategory}
              onChange={(e) => setBulkCategory(e.target.value)}
              className="px-3 py-1.5 rounded-lg bg-white text-slate-900 text-xs font-medium focus:outline-none"
            >
              <option value="">Choose new category...</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
              <option value="__custom__">+ Type new category...</option>
            </select>

            {bulkCategory === '__custom__' && (
              <input
                value={bulkCustomCategory}
                onChange={(e) => setBulkCustomCategory(e.target.value)}
                placeholder="New category name"
                className="px-3 py-1.5 rounded-lg bg-white text-slate-900 text-xs focus:outline-none w-40"
              />
            )}

            <input
              value={bulkSubCategory}
              onChange={(e) => setBulkSubCategory(e.target.value)}
              list="subcategory-list"
              placeholder="Sub-category (optional)"
              className="px-3 py-1.5 rounded-lg bg-white text-slate-900 text-xs focus:outline-none w-44"
            />

            <button
              type="button"
              disabled={
                bulkBusy ||
                !bulkCategory ||
                (bulkCategory === '__custom__' && !bulkCustomCategory.trim())
              }
              onClick={() => void handleBulkCategoryUpdate()}
              className="px-4 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:bg-emerald-400 disabled:opacity-40 transition-colors inline-flex items-center gap-1.5"
            >
              <Tags className="w-3.5 h-3.5" />
              {bulkBusy ? 'Updating...' : 'Apply Category'}
            </button>
          </div>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-slate-400 text-xs uppercase tracking-wide">
                <th className="w-10 px-4 py-3 text-center">
                  <input
                    type="checkbox"
                    aria-label="Select all visible products"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAllVisible}
                    className="h-4 w-4 rounded border-slate-300 accent-emerald-600 cursor-pointer"
                  />
                </th>
                <th className="text-left px-5 py-3 font-medium">Product</th>
                <th className="text-left px-5 py-3 font-medium">Category</th>
                <th className="text-right px-5 py-3 font-medium">Price</th>
                <th className="text-right px-5 py-3 font-medium hidden md:table-cell">Cost</th>
                <th className="text-center px-5 py-3 font-medium">Stock</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {filtered.map((p) => {
                const low = p.stock <= p.low_stock_threshold;
                const isSelected = selectedIds.has(p.id);
                const isInlineCat = inlineCatProductId === p.id;
                return (
                  <tr
                    key={p.id}
                    className={`transition-colors ${
                      isSelected ? 'bg-emerald-50/40' : 'hover:bg-slate-50/60'
                    }`}
                  >
                    <td className="px-4 py-3 text-center">
                      <input
                        type="checkbox"
                        aria-label={`Select ${p.name}`}
                        checked={isSelected}
                        onChange={() => toggleRowSelection(p.id)}
                        className="h-4 w-4 rounded border-slate-300 accent-emerald-600 cursor-pointer"
                      />
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-medium text-slate-900">{p.name}</p>
                        {p.unit_label && (
                          <span className="inline-block px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[11px] font-medium">
                            {p.unit_label}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-400">{p.sku}</p>
                    </td>
                    <td className="px-5 py-3">
                      {isInlineCat ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <input
                            value={inlineCategory}
                            onChange={(e) => setInlineCategory(e.target.value)}
                            list="category-list"
                            placeholder="Category"
                            className="w-28 px-2 py-1 rounded-md border border-slate-300 text-xs focus:outline-none focus:border-emerald-500"
                          />
                          <input
                            value={inlineSubCategory}
                            onChange={(e) => setInlineSubCategory(e.target.value)}
                            list="subcategory-list"
                            placeholder="Sub-category"
                            className="w-28 px-2 py-1 rounded-md border border-slate-300 text-xs focus:outline-none focus:border-emerald-500"
                          />
                          <button
                            type="button"
                            disabled={inlineSaving}
                            onClick={() => void saveInlineCategory(p)}
                            className="p-1 rounded-md bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40"
                            title="Save category"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setInlineCatProductId(null)}
                            className="p-1 rounded-md border border-slate-200 text-slate-500 hover:bg-slate-100"
                            title="Cancel"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5 group">
                          <span className="inline-block px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs">
                            {p.category}
                          </span>
                          {p.sub_category && (
                            <span className="inline-block px-2 py-0.5 rounded-full bg-slate-50 border border-slate-200 text-slate-500 text-[11px]">
                              {p.sub_category}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => startInlineCategoryEdit(p)}
                            className="p-1 rounded-md text-slate-300 group-hover:text-slate-600 hover:bg-slate-100 transition-colors"
                            title="Change category"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right font-medium text-slate-900">
                      {formatMoney(p.price, shop)}
                    </td>
                    <td className="px-5 py-3 text-right text-slate-400 hidden md:table-cell">
                      {formatMoney(p.cost, shop)}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          onClick={() => adjustStock(p, -1)}
                          disabled={p.stock === 0}
                          className="w-6 h-6 rounded-md border border-slate-200 flex items-center justify-center hover:bg-slate-100 disabled:opacity-30"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        <span
                          className={`w-12 text-center font-medium ${p.stock === 0
                            ? 'text-red-500'
                            : low
                              ? 'text-amber-600'
                              : 'text-slate-900'
                            }`}
                        >
                          {p.stock}
                        </span>
                        <button
                          onClick={() => adjustStock(p, 1)}
                          className="w-6 h-6 rounded-md border border-slate-200 flex items-center justify-center hover:bg-slate-100"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => openEdit(p)}
                          className="p-2 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(p)}
                          className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-slate-400">
                    {products.length === 0 ? (
                      <div className="space-y-3">
                        <p className="text-sm font-medium text-slate-700">
                          Your inventory is empty
                        </p>
                        <p className="text-xs text-slate-400">
                          Add products manually, import from Excel/CSV, or upload a menu photo.
                        </p>
                        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                          <button
                            onClick={() => setShowExcelImport(true)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50"
                          >
                            <FileSpreadsheet className="w-3.5 h-3.5" /> Import Excel
                          </button>
                          <button
                            onClick={() => setShowMenuImport(true)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50"
                          >
                            <ImagePlus className="w-3.5 h-3.5" /> Import Handwritten / Bill Photo
                          </button>
                          <button
                            onClick={openCreate}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
                          >
                            <Plus className="w-3.5 h-3.5" /> Add Product
                          </button>
                        </div>
                      </div>
                    ) : (
                      'No products found.'
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <div>
                <h2 className="font-semibold text-slate-900">
                  {editing ? 'Edit Product' : 'Add Product'}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">{preset.label}</p>
              </div>
              <button
                onClick={() => setShowForm(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <Field label="Product name">
                    <input
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      placeholder={
                        preset.id === 'garments'
                          ? 'e.g. Cotton Polo T-Shirt'
                          : preset.id === 'grocery'
                            ? 'e.g. Basmati Rice'
                            : 'e.g. Item name'
                      }
                      className={inputCls}
                    />
                  </Field>
                </div>
                <Field label="Product code (optional)">
                  <input
                    value={form.sku}
                    onChange={(e) => setForm({ ...form, sku: e.target.value })}
                    placeholder="Auto-generated if blank"
                    className={inputCls}
                  />
                </Field>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label={preset.categoryLabel}>
                  <div className="flex gap-1.5">
                    <input
                      value={form.category}
                      onChange={(e) => setForm({ ...form, category: e.target.value })}
                      placeholder={`Type or pick ${preset.categoryLabel.toLowerCase()}`}
                      list="category-list"
                      className={inputCls}
                    />
                    {form.category.trim() &&
                      !categories.some(
                        (c) => c.toLowerCase() === form.category.trim().toLowerCase()
                      ) && (
                        <button
                          type="button"
                          onClick={() => saveCustomCategory(form.category)}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 shrink-0"
                          title="Save as custom category"
                        >
                          Save
                        </button>
                      )}
                  </div>
                  <datalist id="category-list">
                    {categories.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                  {categories.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {categories.slice(0, 10).map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setForm({ ...form, category: c })}
                          className={`px-2 py-0.5 rounded-md text-[11px] border transition-colors ${form.category === c
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-400'
                            }`}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  )}
                </Field>

                <Field label={preset.subCategoryLabel}>
                  <div className="flex gap-1.5">
                    <input
                      value={form.subCategory}
                      onChange={(e) => setForm({ ...form, subCategory: e.target.value })}
                      placeholder={`Type or pick ${preset.subCategoryLabel.toLowerCase()}`}
                      list="subcategory-list"
                      className={inputCls}
                    />
                    {form.subCategory.trim() &&
                      !subCategories.some(
                        (sc) => sc.toLowerCase() === form.subCategory.trim().toLowerCase()
                      ) && (
                        <button
                          type="button"
                          onClick={() => saveCustomSubCategory(form.subCategory)}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 shrink-0"
                          title="Save as custom sub-category"
                        >
                          Save
                        </button>
                      )}
                  </div>
                  <datalist id="subcategory-list">
                    {subCategories.map((sc) => (
                      <option key={sc} value={sc} />
                    ))}
                  </datalist>
                  {subCategories.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {subCategories.slice(0, 10).map((sc) => (
                        <button
                          key={sc}
                          type="button"
                          onClick={() => setForm({ ...form, subCategory: sc })}
                          className={`px-2 py-0.5 rounded-md text-[11px] border transition-colors ${form.subCategory === sc
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-400'
                            }`}
                        >
                          {sc}
                        </button>
                      ))}
                    </div>
                  )}
                </Field>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="block text-xs font-medium text-slate-500">
                    {preset.unitLabel}
                  </span>
                  {!editing && (
                    <button
                      type="button"
                      onClick={toggleMultiMode}
                      className={`text-[11px] font-medium px-2 py-0.5 rounded-md border transition-colors ${multiVariant
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-400'
                        }`}
                    >
                      {multiVariant ? 'Multi-size ON (pick multiple)' : '+ Add multiple sizes'}
                    </button>
                  )}
                </div>

                {!multiVariant ? (
                  <>
                    <input
                      value={form.unitLabel}
                      onChange={(e) => setForm({ ...form, unitLabel: e.target.value })}
                      placeholder={preset.unitPlaceholder}
                      list="unit-list"
                      className={inputCls}
                    />
                    <datalist id="unit-list">
                      {preset.units.map((u) => (
                        <option key={u} value={u} />
                      ))}
                    </datalist>
                    <div className="flex flex-wrap gap-1.5">
                      {preset.units.map((u) => (
                        <button
                          key={u}
                          type="button"
                          onClick={() => setForm({ ...form, unitLabel: u })}
                          className={`px-2.5 py-0.5 rounded-md text-[11px] border transition-colors ${form.unitLabel === u
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-400'
                            }`}
                        >
                          {u}
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="space-y-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/70">
                    <div className="flex flex-wrap gap-1.5">
                      {preset.units.map((u) => {
                        const active = variants.some(
                          (v) => v.unitLabel.toLowerCase() === u.toLowerCase()
                        );
                        return (
                          <button
                            key={u}
                            type="button"
                            onClick={() => toggleVariantSize(u)}
                            className={`px-2.5 py-0.5 rounded-md text-[11px] border transition-colors ${active
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                              }`}
                          >
                            {u}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex gap-2">
                      <input
                        value={customVariantUnit}
                        onChange={(e) => setCustomVariantUnit(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addCustomVariantSize();
                          }
                        }}
                        placeholder="Custom size/unit (e.g. 42 or 2.5 kg)"
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={addCustomVariantSize}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
                      >
                        Add
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <Field label={multiVariant ? 'Default selling price' : 'Selling price'}>
                  <input
                    value={form.price}
                    onChange={(e) => {
                      const val = e.target.value.replace(/[^0-9.]/g, '');
                      setForm({ ...form, price: val });
                      if (multiVariant) {
                        setVariants((prev) =>
                          prev.map((v) => (!v.priceEdited ? { ...v, price: val } : v))
                        );
                      }
                    }}
                    placeholder="0.00"
                    inputMode="decimal"
                    className={inputCls}
                  />
                </Field>
                <Field label={multiVariant ? 'Default cost price' : 'Cost price'}>
                  <input
                    value={form.cost}
                    onChange={(e) => {
                      const val = e.target.value.replace(/[^0-9.]/g, '');
                      setForm({ ...form, cost: val });
                      if (multiVariant) {
                        setVariants((prev) =>
                          prev.map((v) => (!v.costEdited ? { ...v, cost: val } : v))
                        );
                      }
                    }}
                    placeholder="0.00"
                    inputMode="decimal"
                    className={inputCls}
                  />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label={multiVariant ? 'Default stock each' : 'Stock on hand'}>
                  <input
                    value={form.stock}
                    onChange={(e) => {
                      const val = e.target.value.replace(/[^0-9]/g, '');
                      setForm({ ...form, stock: val });
                      if (multiVariant) {
                        setVariants((prev) =>
                          prev.map((v) => (!v.stockEdited ? { ...v, stock: val } : v))
                        );
                      }
                    }}
                    placeholder="0"
                    inputMode="numeric"
                    className={inputCls}
                  />
                </Field>
                <Field label="Low stock alert at">
                  <input
                    value={form.lowStock}
                    onChange={(e) => setForm({ ...form, lowStock: e.target.value.replace(/[^0-9]/g, '') })}
                    placeholder="5"
                    inputMode="numeric"
                    className={inputCls}
                  />
                </Field>
              </div>

              {!editing && multiVariant && variants.length > 0 && (
                <div className="rounded-xl border border-slate-200 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-100 text-slate-400">
                        <th className="text-left p-2 font-medium">Size / Unit</th>
                        <th className="text-left p-2 font-medium">Code</th>
                        <th className="text-right p-2 font-medium">Price</th>
                        <th className="text-right p-2 font-medium">Cost</th>
                        <th className="text-right p-2 font-medium">Stock</th>
                        <th className="p-2 w-6" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {variants.map((v, idx) => (
                        <tr key={v.unitLabel}>
                          <td className="p-2 font-medium text-slate-900 whitespace-nowrap">
                            {v.unitLabel}
                          </td>
                          <td className="p-1.5">
                            <input
                              value={v.sku}
                              onChange={(e) => updateVariantField(idx, { sku: e.target.value })}
                              placeholder="Auto"
                              className="w-24 px-2 py-1 rounded border border-slate-200 font-mono text-xs"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              value={v.price}
                              onChange={(e) =>
                                updateVariantField(idx, {
                                  price: e.target.value.replace(/[^0-9.]/g, ''),
                                  priceEdited: true,
                                })
                              }
                              inputMode="decimal"
                              placeholder="0"
                              className="w-16 px-2 py-1 rounded border border-slate-200 text-right text-xs"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              value={v.cost}
                              onChange={(e) =>
                                updateVariantField(idx, {
                                  cost: e.target.value.replace(/[^0-9.]/g, ''),
                                  costEdited: true,
                                })
                              }
                              inputMode="decimal"
                              placeholder="0"
                              className="w-16 px-2 py-1 rounded border border-slate-200 text-right text-xs"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              value={v.stock}
                              onChange={(e) =>
                                updateVariantField(idx, {
                                  stock: e.target.value.replace(/[^0-9]/g, ''),
                                  stockEdited: true,
                                })
                              }
                              inputMode="numeric"
                              placeholder="0"
                              className="w-14 px-2 py-1 rounded border border-slate-200 text-right text-xs"
                            />
                          </td>
                          <td className="p-1.5 text-center">
                            <button
                              type="button"
                              onClick={() => toggleVariantSize(v.unitLabel)}
                              className="text-slate-400 hover:text-red-500"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {error && (
                <div className="p-3 rounded-lg bg-red-50 text-red-600 text-xs">{error}</div>
              )}
              <div className="flex gap-3 pt-1">
                <button
                  onClick={() => setShowForm(false)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="flex-1 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Product'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {showCategoryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-slate-900 text-emerald-400 flex items-center justify-center">
                  <FolderPlus className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="font-semibold text-slate-900">Manage Categories</h2>
                  <p className="text-xs text-slate-400">
                    Create custom categories &amp; sub-categories for your inventory
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCategoryModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5 overflow-y-auto text-sm">
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-600">
                  Create New Category
                </label>
                <div className="flex gap-2">
                  <input
                    value={newCategoryInput}
                    onChange={(e) => setNewCategoryInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && newCategoryInput.trim()) {
                        e.preventDefault();
                        saveCustomCategory(newCategoryInput);
                        setNewCategoryInput('');
                      }
                    }}
                    placeholder={`e.g. ${preset.categoryPlaceholder.replace(/^e\.g\.\s*/i, '')}`}
                    className={inputCls}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newCategoryInput.trim()) return;
                      saveCustomCategory(newCategoryInput);
                      setNewCategoryInput('');
                    }}
                    className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 shrink-0"
                  >
                    Add
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {categories.map((cat) => {
                    const isCustom = customTaxonomy.categories.includes(cat);
                    return (
                      <span
                        key={cat}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs ${
                          isCustom
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 font-medium'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {cat}
                        {isCustom && (
                          <button
                            type="button"
                            onClick={() => removeCustomCategory(cat)}
                            className="text-emerald-600 hover:text-red-600"
                            title="Remove custom category"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </span>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-slate-100">
                <label className="block text-xs font-medium text-slate-600">
                  Create New Sub-Category
                </label>
                <div className="flex gap-2">
                  <input
                    value={newSubCategoryInput}
                    onChange={(e) => setNewSubCategoryInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && newSubCategoryInput.trim()) {
                        e.preventDefault();
                        saveCustomSubCategory(newSubCategoryInput);
                        setNewSubCategoryInput('');
                      }
                    }}
                    placeholder={`e.g. ${preset.subCategoryPlaceholder.replace(/^e\.g\.\s*/i, '')}`}
                    className={inputCls}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newSubCategoryInput.trim()) return;
                      saveCustomSubCategory(newSubCategoryInput);
                      setNewSubCategoryInput('');
                    }}
                    className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 shrink-0"
                  >
                    Add
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {subCategories.map((sc) => {
                    const isCustom = customTaxonomy.subCategories.includes(sc);
                    return (
                      <span
                        key={sc}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs ${
                          isCustom
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 font-medium'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {sc}
                        {isCustom && (
                          <button
                            type="button"
                            onClick={() => removeCustomSubCategory(sc)}
                            className="text-emerald-600 hover:text-red-600"
                            title="Remove custom sub-category"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setShowCategoryModal(false)}
                className="px-5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
      {showMenuImport && (
        <MenuImageImportModal
          products={products}
          categories={categories}
          onMutate={onMutate}
          onClose={() => setShowMenuImport(false)}
        />
      )}
      {showExcelImport && (
        <ExcelImportModal
          products={products}
          categories={categories}
          onMutate={onMutate}
          onClose={() => setShowExcelImport(false)}
        />
      )}
    </div>
  );
}

const inputCls =
  'w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-slate-500 mb-1.5">{label}</span>
      {children}
    </label>
  );
}

function StatCard({
  label,
  value,
  icon,
  tone,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  tone: 'slate' | 'emerald' | 'amber' | 'red';
}) {
  const tones = {
    slate: 'bg-slate-100 text-slate-600',
    emerald: 'bg-emerald-100 text-emerald-600',
    amber: 'bg-amber-100 text-amber-600',
    red: 'bg-red-100 text-red-600',
  } as const;
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3">
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${tones[tone]}`}>
        {icon}
      </div>
      <div>
        <p className="text-xs text-slate-400">{label}</p>
        <p className="font-semibold text-slate-900">{value}</p>
      </div>
    </div>
  );
}
