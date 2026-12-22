import { useMemo, useRef, useState } from 'react';
import { Download, FileSpreadsheet, Loader2, Upload, X } from 'lucide-react';
import type { Product } from '@/lib/types';
import { useShop } from '@/lib/shop-context';
import {
  downloadSampleExcelTemplate,
  importProductRows,
  parseExcelWorkbook,
  type ImportProductRow,
  type MutateAction,
  type ParsedWorkbook,
} from '@/lib/product-import';
import BulkProductReviewTable from '@/components/BulkProductReviewTable';

interface ExcelImportModalProps {
  products: Product[];
  categories: string[];
  onMutate: MutateAction;
  onClose: () => void;
}

const ACCEPTED_EXT_RE = /\.(xlsx|xls|csv)$/i;

export default function ExcelImportModal({
  products,
  categories,
  onMutate,
  onClose,
}: ExcelImportModalProps) {
  const { shop } = useShop();
  const [fileName, setFileName] = useState<string>('');
  const [workbook, setWorkbook] = useState<ParsedWorkbook | null>(null);
  const [activeSheet, setActiveSheet] = useState<string>('');
  const [items, setItems] = useState<ImportProductRow[]>([]);
  const [defaultStock, setDefaultStock] = useState('50');
  const [defaultLowStock, setDefaultLowStock] = useState('5');
  const [defaultMargin, setDefaultMargin] = useState('20');
  const [loading, setLoading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const selectedCount = useMemo(
    () => items.filter((i) => i.selected).length,
    [items]
  );

  async function processFile(file: File) {
    if (!ACCEPTED_EXT_RE.test(file.name)) {
      setError('Please upload a valid Excel or CSV file (.xlsx, .xls, or .csv).');
      return;
    }
    setLoading(true);
    setError(null);
    setFileName(file.name);
    try {
      const parsedWb = await parseExcelWorkbook(file, products);
      if (parsedWb.sheetNames.length === 0) {
        setError('This spreadsheet has no sheets.');
        setWorkbook(null);
        setItems([]);
        return;
      }
      const firstSheet = parsedWb.sheetNames[0];
      const stockNum = Math.max(parseInt(defaultStock) || 0, 0);
      const lowNum = Math.max(parseInt(defaultLowStock) || 0, 0);
      const marginNum = parseFloat(defaultMargin) || 0;
      const { rows } = parsedWb.parseSheet(firstSheet, stockNum, lowNum, marginNum);
      setWorkbook(parsedWb);
      setActiveSheet(firstSheet);
      setItems(rows);
      if (rows.length === 0) {
        setError(
          'No product rows found in this sheet. Ensure it has a Product Name / Item column.'
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? `Could not read spreadsheet: ${err.message}`
          : 'Failed to read spreadsheet. Please check the file format.'
      );
      setWorkbook(null);
      setItems([]);
    } finally {
      setLoading(false);
    }
  }

  function handleSheetChange(sheetName: string) {
    if (!workbook) return;
    setActiveSheet(sheetName);
    setError(null);
    const stockNum = Math.max(parseInt(defaultStock) || 0, 0);
    const lowNum = Math.max(parseInt(defaultLowStock) || 0, 0);
    const marginNum = parseFloat(defaultMargin) || 0;
    const { rows } = workbook.parseSheet(sheetName, stockNum, lowNum, marginNum);
    setItems(rows);
    if (rows.length === 0) {
      setError('No product rows found in this sheet.');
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

  async function handleImport() {
    setSaving(true);
    setError(null);
    const err = await importProductRows(items, products, onMutate, shop?.id);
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
            <h2 className="font-semibold text-slate-900">Import Inventory from Excel / CSV</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Upload an inventory sheet or supplier bill (.xlsx, .xls, .csv) — automatically extracts items, rate, quantity, and sizes while skipping invoice headers and tax totals.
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
          accept=".xlsx,.xls,.csv"
          onChange={handleFileChange}
          className="hidden"
        />

        {!workbook && !loading ? (
          <div className="p-6 flex-1 overflow-y-auto flex flex-col items-center justify-center gap-4">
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
              <div className="mx-auto w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center mb-4">
                <FileSpreadsheet className="w-7 h-7" />
              </div>
              <p className="font-medium text-slate-900">
                Drop your Excel or CSV file here, or click to browse
              </p>
              <p className="text-xs text-slate-400 mt-1.5">
                Supports .xlsx, .xls, and .csv. Missing product codes are generated automatically.
              </p>
              <button
                type="button"
                className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
              >
                <Upload className="w-4 h-4" /> Choose Spreadsheet
              </button>
            </div>

            <button
              type="button"
              onClick={() => void downloadSampleExcelTemplate()}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 underline-offset-2 hover:underline"
            >
              <Download className="w-3.5 h-3.5" /> Download sample Excel template (.xlsx)
            </button>
          </div>
        ) : loading ? (
          <div className="flex-1 flex items-center justify-center p-12 text-slate-500 text-sm gap-2">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>Reading {fileName}...</span>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 px-4 py-2.5 rounded-xl border border-slate-200">
              <div className="flex items-center gap-2.5 min-w-0">
                <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="text-xs font-medium text-slate-900 truncate">{fileName}</span>
                {workbook && workbook.sheetNames.length > 1 && (
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-500 ml-2">
                    <span>Sheet:</span>
                    <select
                      value={activeSheet}
                      onChange={(e) => handleSheetChange(e.target.value)}
                      className="px-2 py-1 rounded-md border border-slate-200 bg-white text-slate-900 text-xs"
                    >
                      {workbook.sheetNames.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => void downloadSampleExcelTemplate()}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900"
                >
                  <Download className="w-3.5 h-3.5" /> Sample
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="text-xs font-medium text-slate-900 hover:underline"
                >
                  Change file
                </button>
              </div>
            </div>

            <BulkProductReviewTable
              items={items}
              setItems={setItems}
              products={products}
              categories={categories}
              defaultStock={defaultStock}
              setDefaultStock={setDefaultStock}
              defaultLowStock={defaultLowStock}
              setDefaultLowStock={setDefaultLowStock}
              defaultMargin={defaultMargin}
              setDefaultMargin={setDefaultMargin}
              emptyMessage='No rows found in this sheet. Click "Add row" or choose another file.'
            />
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
              disabled={loading || saving || selectedCount === 0}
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

