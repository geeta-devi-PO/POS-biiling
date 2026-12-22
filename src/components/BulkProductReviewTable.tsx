import { useMemo } from 'react';
import { CheckSquare, Plus, Square, Trash2 } from 'lucide-react';
import type { Product } from '@/lib/types';
import { createBlankImportRow, type ImportProductRow } from '@/lib/product-import';

interface BulkProductReviewTableProps {
  items: ImportProductRow[];
  setItems: React.Dispatch<React.SetStateAction<ImportProductRow[]>>;
  products: Product[];
  categories: string[];
  defaultStock: string;
  setDefaultStock: (val: string) => void;
  defaultLowStock: string;
  setDefaultLowStock: (val: string) => void;
  loading?: boolean;
  emptyMessage?: string;
}

export default function BulkProductReviewTable({
  items,
  setItems,
  products,
  categories,
  defaultStock,
  setDefaultStock,
  defaultLowStock,
  setDefaultLowStock,
  loading = false,
  emptyMessage = 'No items listed yet. Click "Add row" to enter items manually.',
}: BulkProductReviewTableProps) {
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

  function updateItem(id: string, patch: Partial<ImportProductRow>) {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }

  function removeItem(id: string) {
    setItems((prev) => prev.filter((it) => it.id !== id));
  }

  function addManualRow() {
    const stockNum = Math.max(parseInt(defaultStock) || 0, 0);
    const lowNum = Math.max(parseInt(defaultLowStock) || 0, 0);
    setItems((prev) => [
      ...prev,
      createBlankImportRow(products, prev, stockNum, lowNum),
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

  return (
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
              <th className="text-left p-2.5 font-medium min-w-[140px]">Item name</th>
              <th className="text-left p-2.5 font-medium w-24">Code</th>
              <th className="text-left p-2.5 font-medium min-w-[100px]">Category</th>
              <th className="text-left p-2.5 font-medium min-w-[100px]">Sub-cat</th>
              <th className="text-left p-2.5 font-medium w-24">Size / Qty</th>
              <th className="text-right p-2.5 font-medium w-20">Price</th>
              <th className="text-right p-2.5 font-medium w-20">Cost</th>
              <th className="text-right p-2.5 font-medium w-16">Stock</th>
              <th className="p-2.5 w-8" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((item) => (
              <tr
                key={item.id}
                className={item.selected ? 'bg-white' : 'bg-slate-50/60 opacity-60'}
              >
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
                    value={item.subCategory}
                    onChange={(e) => updateItem(item.id, { subCategory: e.target.value })}
                    placeholder="Optional"
                    className={cellInputCls}
                  />
                </td>
                <td className="p-2">
                  <input
                    value={item.unitLabel}
                    onChange={(e) => updateItem(item.id, { unitLabel: e.target.value })}
                    placeholder="1 kg / M"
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
            {!loading && items.length === 0 && (
              <tr>
                <td colSpan={10} className="p-8 text-center text-slate-400">
                  {emptyMessage}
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
  );
}

const cellInputCls =
  'w-full px-2 py-1.5 rounded-md border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400';

