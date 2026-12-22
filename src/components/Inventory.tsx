import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Boxes,
  FileSpreadsheet,
  ImagePlus,
  Pencil,
  Plus,
  Search,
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
  const { shop } = useShop();
  const preset = getShopPreset(shop?.shop_type);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [showMenuImport, setShowMenuImport] = useState(false);
  const [showExcelImport, setShowExcelImport] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const categories = useMemo(
    () =>
      Array.from(
        new Set([...preset.categories, ...products.map((p) => p.category)])
      ).sort(),
    [preset.categories, products]
  );

  const subCategories = useMemo(
    () =>
      Array.from(
        new Set([
          ...preset.subCategories,
          ...products.map((p) => p.sub_category).filter((v): v is string => Boolean(v)),
        ])
      ).sort(),
    [preset.subCategories, products]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter(
      (p) =>
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.sub_category ?? '').toLowerCase().includes(q) ||
        (p.unit_label ?? '').toLowerCase().includes(q)
    );
  }, [products, search]);

  const stats = useMemo(() => {
    const lowCount = products.filter((p) => p.stock > 0 && p.stock <= p.low_stock_threshold).length;
    const outCount = products.filter((p) => p.stock === 0).length;
    const stockValue = products.reduce((s, p) => s + p.stock * p.cost, 0);
    return { lowCount, outCount, stockValue };
  }, [products]);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setError(null);
    setShowForm(true);
  }

  function openEdit(p: Product) {
    setEditing(p);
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

  async function handleSave() {
    if (!form.name.trim() || !form.sku.trim() || !form.price) {
      setError('Name, code, and price are required.');
      return;
    }
    setSaving(true);
    setError(null);
    const values = {
      name: form.name.trim(),
      sku: form.sku.trim(),
      category: form.category.trim() || 'General',
      sub_category: form.subCategory.trim() || null,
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

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setShowExcelImport(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 transition-colors"
          >
            <FileSpreadsheet className="w-4 h-4" /> Import Excel
          </button>
          <button
            onClick={() => setShowMenuImport(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 transition-colors"
          >
            <ImagePlus className="w-4 h-4" /> Import Menu / Bill
          </button>
          <button
            onClick={openCreate}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors"
          >
            <Plus className="w-4 h-4" /> Add Product
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-slate-400 text-xs uppercase tracking-wide">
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
                return (
                  <tr key={p.id} className="hover:bg-slate-50/60 transition-colors">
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
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-block px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs">
                          {p.category}
                        </span>
                        {p.sub_category && (
                          <span className="inline-block px-2 py-0.5 rounded-full bg-slate-50 border border-slate-200 text-slate-500 text-[11px]">
                            {p.sub_category}
                          </span>
                        )}
                      </div>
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
                  <td colSpan={6} className="px-5 py-12 text-center text-slate-400">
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
                            <ImagePlus className="w-3.5 h-3.5" /> Import Menu / Bill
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
                <Field label="Product code">
                  <input
                    value={form.sku}
                    onChange={(e) => setForm({ ...form, sku: e.target.value })}
                    placeholder="SKU-001"
                    className={inputCls}
                  />
                </Field>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label={preset.categoryLabel}>
                  <input
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    placeholder={preset.categoryPlaceholder}
                    list="category-list"
                    className={inputCls}
                  />
                  <datalist id="category-list">
                    {categories.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                  {preset.categories.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {preset.categories.slice(0, 6).map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setForm({ ...form, category: c })}
                          className={`px-2 py-0.5 rounded-md text-[11px] border transition-colors ${
                            form.category === c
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
                  <input
                    value={form.subCategory}
                    onChange={(e) => setForm({ ...form, subCategory: e.target.value })}
                    placeholder={preset.subCategoryPlaceholder}
                    list="subcategory-list"
                    className={inputCls}
                  />
                  <datalist id="subcategory-list">
                    {subCategories.map((sc) => (
                      <option key={sc} value={sc} />
                    ))}
                  </datalist>
                  {preset.subCategories.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {preset.subCategories.slice(0, 6).map((sc) => (
                        <button
                          key={sc}
                          type="button"
                          onClick={() => setForm({ ...form, subCategory: sc })}
                          className={`px-2 py-0.5 rounded-md text-[11px] border transition-colors ${
                            form.subCategory === sc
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

              <Field label={preset.unitLabel}>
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
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {preset.units.map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => setForm({ ...form, unitLabel: u })}
                      className={`px-2.5 py-0.5 rounded-md text-[11px] border transition-colors ${
                        form.unitLabel === u
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Selling price">
                  <input
                    value={form.price}
                    onChange={(e) => setForm({ ...form, price: e.target.value.replace(/[^0-9.]/g, '') })}
                    placeholder="0.00"
                    inputMode="decimal"
                    className={inputCls}
                  />
                </Field>
                <Field label="Cost price">
                  <input
                    value={form.cost}
                    onChange={(e) => setForm({ ...form, cost: e.target.value.replace(/[^0-9.]/g, '') })}
                    placeholder="0.00"
                    inputMode="decimal"
                    className={inputCls}
                  />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Stock on hand">
                  <input
                    value={form.stock}
                    onChange={(e) => setForm({ ...form, stock: e.target.value.replace(/[^0-9]/g, '') })}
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
