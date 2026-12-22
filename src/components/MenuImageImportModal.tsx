import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckSquare,
  FileText,
  ImagePlus,
  Loader2,
  Plus,
  RefreshCw,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Product } from '@/lib/types';
import {
  extractTextFromMenuImage,
  generateUniqueSku,
  parseMenuText,
  type ParsedMenuItem,
} from '@/lib/menu-ocr';
import type { MutateFn } from '@/components/Inventory';

interface MenuImageImportModalProps {
  products: Product[];
  categories: string[];
  onMutate: MutateFn;
  onClose: () => void;
}

export default function MenuImageImportModal({
  products,
  categories,
  onMutate,
  onClose,
}: MenuImageImportModalProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [scanning, setScanning] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [progressLabel, setProgressLabel] = useState('Preparing OCR...');
  const [rawText, setRawText] = useState('');
  const [showRawText, setShowRawText] = useState(false);
  const [items, setItems] = useState<ParsedMenuItem[]>([]);
  const [defaultStock, setDefaultStock] = useState('50');
  const [defaultLowStock, setDefaultLowStock] = useState('5');
  const [dragging, setDragging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scanSeqRef = useRef(0);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const allCategories = useMemo(() => {
    const set = new Set(categories);
    for (const item of items) {
      if (item.category.trim()) set.add(item.category.trim());
    }
    return Array.from(set).sort();
  }, [categories, items]);

  const selectedCount = useMemo(
    () => items.filter((i) => i.selected).length,
    [items]
  );

  const allSelected = items.length > 0 && selectedCount === items.length;

  async function processFile(file: File) {
    if (!file.type.startsWith('image/')) {
      setError('Please upload a valid image file (JPG, PNG, or WebP).');
      return;
    }
    const seq = ++scanSeqRef.current;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(file));
    setFileName(file.name);
    setError(null);
    setItems([]);
    setRawText('');
    setScanning(true);
    setProgressPct(0);
    setProgressLabel('Initializing text recognition...');

    try {
      const text = await extractTextFromMenuImage(file, (pct, status) => {
        if (scanSeqRef.current !== seq) return;
        setProgressPct(pct);
        setProgressLabel(status);
      });
      if (scanSeqRef.current !== seq) return;
      setRawText(text);
      const stockNum = Math.max(parseInt(defaultStock) || 0, 0);
      const lowNum = Math.max(parseInt(defaultLowStock) || 0, 0);
      const parsed = parseMenuText(text, products, stockNum, lowNum);
      setItems(parsed);
      if (parsed.length === 0) {
        setShowRawText(true);
        setError(
          'No menu items with prices were detected automatically. You can edit the extracted text or add rows manually.'
        );
      }
    } catch (err) {
      if (scanSeqRef.current !== seq) return;
      setError(
        err instanceof Error
          ? `Could not read menu image: ${err.message}`
          : 'Failed to scan menu image. Please try another photo.'
      );
    } finally {
      if (scanSeqRef.current === seq) setScanning(false);
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) processFile(file);
    e.target.value = '';
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  }

  function handleReparse() {
    setError(null);
    const stockNum = Math.max(parseInt(defaultStock) || 0, 0);
    const lowNum = Math.max(parseInt(defaultLowStock) || 0, 0);
    const parsed = parseMenuText(rawText, products, stockNum, lowNum);
    setItems(parsed);
    if (parsed.length === 0) {
      setError('No "Item Name  Price" lines found in the text.');
    }
  }

  function updateItem(id: string, patch: Partial<ParsedMenuItem>) {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }

  function removeItem(id: string) {
    setItems((prev) => prev.filter((it) => it.id !== id));
  }

  function addManualRow() {
    const usedSkus = new Set([
      ...products.map((p) => p.sku.toUpperCase()),
      ...items.map((i) => i.sku.trim().toUpperCase()),
    ]);
    const category = 'General';
    setItems((prev) => [
      ...prev,
      {
        id: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        selected: true,
        name: '',
        sku: generateUniqueSku(category, usedSkus),
        category,
        price: '',
        cost: '0',
        stock: String(Math.max(parseInt(defaultStock) || 0, 0)),
        lowStock: String(Math.max(parseInt(defaultLowStock) || 0, 0)),
        alreadyExists: false,
      },
    ]);
  }

  function toggleSelectAll() {
    const next = !allSelected;
    setItems((prev) => prev.map((it) => ({ ...it, selected: next })));
  }

  function applyDefaultStock() {
    const stockVal = String(Math.max(parseInt(defaultStock) || 0, 0));
    const lowVal = String(Math.max(parseInt(defaultLowStock) || 0, 0));
    setItems((prev) =>
      prev.map((it) => ({ ...it, stock: stockVal, lowStock: lowVal }))
    );
  }

  async function handleImport() {
    const chosen = items.filter((i) => i.selected);
    if (chosen.length === 0) {
      setError('Select at least one item to import.');
      return;
    }

    const existingSkus = new Set(products.map((p) => p.sku.trim().toUpperCase()));
    const batchSkus = new Set<string>();

    for (const row of chosen) {
      const cleanName = row.name.trim();
      const cleanSku = row.sku.trim();
      const priceNum = parseFloat(row.price);
      if (!cleanName || !cleanSku || isNaN(priceNum) || priceNum < 0) {
        setError('Every selected row needs a name, code, and valid price.');
        return;
      }
      const skuKey = cleanSku.toUpperCase();
      if (existingSkus.has(skuKey)) {
        setError(`Product code "${cleanSku}" already exists in inventory.`);
        return;
      }
      if (batchSkus.has(skuKey)) {
        setError(`Duplicate product code "${cleanSku}" in your import list.`);
        return;
      }
      batchSkus.add(skuKey);
    }

    setSaving(true);
    setError(null);
    const payload = chosen.map((row) => ({
      name: row.name.trim(),
      sku: row.sku.trim(),
      category: row.category.trim() || 'General',
      price: Math.round((parseFloat(row.price) || 0) * 100) / 100,
      cost: Math.round((parseFloat(row.cost) || 0) * 100) / 100,
      stock: Math.max(parseInt(row.stock) || 0, 0),
      low_stock_threshold: Math.max(parseInt(row.lowStock) || 0, 0),
    }));

    const err = await onMutate(async () => {
      const { error: insertErr } = await supabase.from('products').insert(payload);
      if (insertErr) throw insertErr;
    });

    setSaving(false);
    if (err) {
      setError(err);
      return;
    }
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/50">
      <div className="w-full max-w-5xl max-h-[92vh] bg-white rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div>
            <h2 className="font-semibold text-slate-900">Import Inventory from Menu Image</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Upload a photo of your menu to extract dishes, categories, and prices.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="hidden"
        />

        {!previewUrl ? (
          <div className="p-6 flex-1 overflow-y-auto flex items-center justify-center">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`w-full max-w-xl border-2 border-dashed rounded-2xl p-10 text-center cursor-pointer transition-colors ${
                dragging
                  ? 'border-slate-900 bg-slate-50'
                  : 'border-slate-200 hover:border-slate-400 hover:bg-slate-50/50'
              }`}
            >
              <div className="mx-auto w-14 h-14 rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center mb-4">
                <ImagePlus className="w-7 h-7" />
              </div>
              <p className="font-medium text-slate-900">
                Drop your menu photo here, or click to browse
              </p>
              <p className="text-xs text-slate-400 mt-1.5">
                Supports JPG, PNG, and WebP. Clear, straight-on photos give the best results.
              </p>
              <button
                type="button"
                className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
              >
                <Upload className="w-4 h-4" /> Choose Menu Image
              </button>
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-5">
            {/* Left column: Image preview + raw OCR text */}
            <div className="space-y-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 overflow-hidden">
                <img
                  src={previewUrl}
                  alt={fileName || 'Uploaded menu'}
                  className="w-full max-h-72 object-contain bg-slate-100"
                />
                <div className="p-2.5 border-t border-slate-200 bg-white flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-500 truncate">{fileName}</span>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={scanning}
                    className="text-xs font-medium text-slate-900 hover:underline whitespace-nowrap disabled:opacity-50"
                  >
                    Change image
                  </button>
                </div>
              </div>

              {scanning && (
                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span className="capitalize">{progressLabel}</span>
                    <span className="ml-auto">{progressPct}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className="h-full bg-slate-900 transition-all duration-200"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>
              )}

              {!scanning && (
                <div className="rounded-xl border border-slate-200 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowRawText((v) => !v)}
                    className="w-full px-3 py-2.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 flex items-center justify-between"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5" /> Extracted menu text
                    </span>
                    <span className="text-slate-400">{showRawText ? 'Hide' : 'Edit'}</span>
                  </button>
                  {showRawText && (
                    <div className="p-2.5 space-y-2 bg-white border-t border-slate-200">
                      <textarea
                        rows={7}
                        value={rawText}
                        onChange={(e) => setRawText(e.target.value)}
                        placeholder="Dosas&#10;Plain Dosa 60&#10;Masala Dosa 90"
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                      />
                      <button
                        type="button"
                        onClick={handleReparse}
                        className="w-full py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center justify-center gap-1.5"
                      >
                        <RefreshCw className="w-3.5 h-3.5" /> Re-parse text
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right column: Review & edit extracted items */}
            <div className="space-y-3 min-w-0">
              <div className="flex flex-wrap items-center gap-2 justify-between bg-slate-50 p-3 rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={toggleSelectAll}
                  disabled={items.length === 0}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 disabled:opacity-40"
                >
                  {allSelected ? (
                    <CheckSquare className="w-4 h-4 text-slate-900" />
                  ) : (
                    <Square className="w-4 h-4 text-slate-400" />
                  )}
                  Select all ({selectedCount}/{items.length})
                </button>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <label className="inline-flex items-center gap-1.5 text-slate-500">
                    <span>Stock</span>
                    <input
                      value={defaultStock}
                      onChange={(e) => setDefaultStock(e.target.value.replace(/[^0-9]/g, ''))}
                      inputMode="numeric"
                      className="w-14 px-2 py-1 rounded-md border border-slate-200 bg-white text-slate-900 text-xs"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-slate-500">
                    <span>Alert</span>
                    <input
                      value={defaultLowStock}
                      onChange={(e) => setDefaultLowStock(e.target.value.replace(/[^0-9]/g, ''))}
                      inputMode="numeric"
                      className="w-12 px-2 py-1 rounded-md border border-slate-200 bg-white text-slate-900 text-xs"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={applyDefaultStock}
                    disabled={items.length === 0}
                    className="px-2.5 py-1 rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                  >
                    Apply to all
                  </button>
                  <button
                    type="button"
                    onClick={addManualRow}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-900 text-white hover:bg-slate-800"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add row
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50 text-slate-400 uppercase tracking-wide">
                      <th className="p-2.5 w-8" />
                      <th className="text-left p-2.5 font-medium min-w-[150px]">Item name</th>
                      <th className="text-left p-2.5 font-medium w-24">Code</th>
                      <th className="text-left p-2.5 font-medium min-w-[110px]">Category</th>
                      <th className="text-right p-2.5 font-medium w-20">Price</th>
                      <th className="text-right p-2.5 font-medium w-20">Cost</th>
                      <th className="text-right p-2.5 font-medium w-16">Stock</th>
                      <th className="p-2.5 w-8" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {items.map((item) => (
                      <tr key={item.id} className={item.selected ? 'bg-white' : 'bg-slate-50/60 opacity-60'}>
                        <td className="p-2 text-center">
                          <input
                            type="checkbox"
                            checked={item.selected}
                            onChange={(e) => updateItem(item.id, { selected: e.target.checked })}
                            className="rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            value={item.name}
                            onChange={(e) => updateItem(item.id, { name: e.target.value })}
                            placeholder="Item name"
                            className={cellInputCls}
                          />
                          {item.alreadyExists && (
                            <span className="inline-block mt-0.5 text-[10px] text-amber-600">
                              Similar item already in inventory
                            </span>
                          )}
                        </td>
                        <td className="p-2">
                          <input
                            value={item.sku}
                            onChange={(e) => updateItem(item.id, { sku: e.target.value })}
                            placeholder="MNU-001"
                            className={`${cellInputCls} font-mono`}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            value={item.category}
                            onChange={(e) => updateItem(item.id, { category: e.target.value })}
                            list="import-category-list"
                            placeholder="General"
                            className={cellInputCls}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            value={item.price}
                            onChange={(e) =>
                              updateItem(item.id, {
                                price: e.target.value.replace(/[^0-9.]/g, ''),
                              })
                            }
                            inputMode="decimal"
                            placeholder="0"
                            className={`${cellInputCls} text-right`}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            value={item.cost}
                            onChange={(e) =>
                              updateItem(item.id, {
                                cost: e.target.value.replace(/[^0-9.]/g, ''),
                              })
                            }
                            inputMode="decimal"
                            placeholder="0"
                            className={`${cellInputCls} text-right`}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            value={item.stock}
                            onChange={(e) =>
                              updateItem(item.id, {
                                stock: e.target.value.replace(/[^0-9]/g, ''),
                              })
                            }
                            inputMode="numeric"
                            placeholder="0"
                            className={`${cellInputCls} text-right`}
                          />
                        </td>
                        <td className="p-2 text-center">
                          <button
                            type="button"
                            onClick={() => removeItem(item.id)}
                            className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                    {!scanning && items.length === 0 && (
                      <tr>
                        <td colSpan={8} className="p-8 text-center text-slate-400">
                          No items listed yet. Edit extracted text on the left or click &ldquo;Add row&rdquo;.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
                <datalist id="import-category-list">
                  {allCategories.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
            </div>
          </div>
        )}

        <div className="border-t border-slate-100 px-5 py-4 space-y-3 bg-white">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-600 text-xs">
              {error}
            </div>
          )}
          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleImport}
              disabled={scanning || saving || selectedCount === 0}
              className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-40 transition-colors"
            >
              {saving
                ? 'Importing...'
                : `Add ${selectedCount} ${selectedCount === 1 ? 'Product' : 'Products'} to Inventory`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const cellInputCls =
  'w-full px-2 py-1.5 rounded-md border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400';

