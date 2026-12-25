import { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  ImagePlus,
  Loader2,
  Maximize2,
  PenLine,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import type { Product } from '@/lib/types';
import { useShop } from '@/lib/shop-context';
import {
  extractTextFromMenuImage,
  parseMenuText,
  type OcrScanMode,
  type ParsedMenuItem,
} from '@/lib/menu-ocr';
import { importProductRows, type MutateAction } from '@/lib/product-import';
import BulkProductReviewTable from '@/components/BulkProductReviewTable';

interface MenuImageImportModalProps {
  products: Product[];
  categories: string[];
  onMutate: MutateAction;
  onClose: () => void;
}

const SCAN_MODES: { id: OcrScanMode; label: string; hint: string }[] = [
  {
    id: 'handwritten_multi',
    label: 'Handwritten (Hindi + Eng)',
    hint: 'Contrast boost + Devanagari & English OCR',
  },
  {
    id: 'handwritten_eng',
    label: 'Handwritten (English)',
    hint: 'Contrast boost + English & digits OCR',
  },
  {
    id: 'printed',
    label: 'Printed Bill / Menu',
    hint: 'Fast crisp printed text OCR',
  },
];

export default function MenuImageImportModal({
  products,
  categories,
  onMutate,
  onClose,
}: MenuImageImportModalProps) {
  const { shop } = useShop();
  const [scanMode, setScanMode] = useState<OcrScanMode>('handwritten_multi');
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const [fileName, setFileName] = useState<string>('');
  const [scanning, setScanning] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [progressLabel, setProgressLabel] = useState('Preparing OCR...');
  const [rawText, setRawText] = useState('');
  const [showRawText, setShowRawText] = useState(false);
  const [items, setItems] = useState<ParsedMenuItem[]>([]);
  const [defaultStock, setDefaultStock] = useState('50');
  const [defaultLowStock, setDefaultLowStock] = useState('5');
  const [defaultMargin, setDefaultMargin] = useState('20');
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

  const selectedCount = useMemo(
    () => items.filter((i) => i.selected).length,
    [items]
  );

    async function runOcr(file: File, mode: OcrScanMode) {
      const seq = ++scanSeqRef.current;
      setError(null);
      setItems([]);
      setRawText('');
      setScanning(true);
      setProgressPct(0);
      setProgressLabel(
        mode === 'printed'
          ? 'Initializing text recognition...'
          : 'Enhancing handwritten bill contrast...'
      );

      try {
        const text = await extractTextFromMenuImage(
          file,
          (pct, status) => {
            if (scanSeqRef.current !== seq) return;
            setProgressPct(pct);
            setProgressLabel(status);
          },
          mode
        );
        if (scanSeqRef.current !== seq) return;
        setRawText(text);
        const stockNum = Math.max(parseInt(defaultStock) || 0, 0);
        const lowNum = Math.max(parseInt(defaultLowStock) || 0, 0);
        const marginNum = parseFloat(defaultMargin) || 0;
        const parsed = parseMenuText(text, products, stockNum, lowNum, marginNum);
        setItems(parsed);
        if (parsed.length === 0) {
          setShowRawText(true);
          setError(
          'Handwritten text could not be auto-structured completely. Review/edit lines on the left (e.g. "4p Cardigan 265 1060") or click "Add row" in the table.'
          );
        }
      } catch (err) {
        if (scanSeqRef.current !== seq) return;
        setShowRawText(true);
        setError(
          err instanceof Error
              ? `Could not read image: ${err.message}`
              : 'Failed to scan image. Please try another photo or enter rows manually.'
        );
      } finally {
        if (scanSeqRef.current === seq) setScanning(false);
      }
    }

    async function processFile(file: File) {
      if (!file.type.startsWith('image/')) {
        setError('Please upload a valid image file (JPG, PNG, or WebP).');
        return;
      }
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setUploadedFile(file);
      setPreviewUrl(URL.createObjectURL(file));
      setFileName(file.name);
      await runOcr(file, scanMode);
    }

    function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
      const file = e.target.files?.[0];
      if (file) void processFile(file);
      e.target.value = '';
    }

    function handleDrop(e: React.DragEvent) {
      e.preventDefault();
      setDragging(false);
      const file = e.dataTransfer.files?.[0];
      if (file) void processFile(file);
    }

    function handleReparse() {
      setError(null);
      const stockNum = Math.max(parseInt(defaultStock) || 0, 0);
      const lowNum = Math.max(parseInt(defaultLowStock) || 0, 0);
      const marginNum = parseFloat(defaultMargin) || 0;
      const parsed = parseMenuText(rawText, products, stockNum, lowNum, marginNum);
      setItems(parsed);
      if (parsed.length === 0) {
        setError('No item lines matched. Use formats like "4p Cardigan 265 1060" or "Plain Dosa 60".');
      }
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
              <h2 className="font-semibold text-slate-900">
                Import Inventory from Handwritten Bill, Supplier Invoice, or Menu
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Upload a photo of a handwritten wholesale bill (Hindi/English), printed invoice, or menu to extract items, quantities, cost rates, and sizes.
              </p>
            </div>
            <button
              type="button"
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
              <div className="p-6 flex-1 overflow-y-auto flex flex-col items-center justify-center gap-5">
                <div className="w-full max-w-xl space-y-2">
                  <p className="text-xs font-medium text-slate-600 flex items-center gap-1.5">
                    <PenLine className="w-3.5 h-3.5 text-emerald-600" />
                    Select bill / document type before uploading
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {SCAN_MODES.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setScanMode(m.id)}
                        className={`p-3 rounded-xl border text-left transition-colors ${scanMode === m.id
                            ? 'border-emerald-600 bg-emerald-50/70 text-slate-900'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                          }`}
                      >
                        <p className="text-xs font-semibold">{m.label}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">{m.hint}</p>
                      </button>
                    ))}
                  </div>
                </div>

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`w-full max-w-xl border-2 border-dashed rounded-2xl p-10 text-center cursor-pointer transition-colors ${dragging
                      ? 'border-slate-900 bg-slate-50'
                      : 'border-slate-200 hover:border-slate-400 hover:bg-slate-50/50'
                    }`}
                >
                  <div className="mx-auto w-14 h-14 rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center mb-4">
                    <ImagePlus className="w-7 h-7" />
                  </div>
                  <p className="font-medium text-slate-900">
                    Drop your handwritten bill or menu photo here, or click to browse
                  </p>
                  <p className="text-xs text-slate-400 mt-1.5">
                    Supports JPG, PNG, and WebP. Pink/yellow paper bills are automatically contrast-enhanced before OCR.
                  </p>
                  <button
                    type="button"
                    className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
                  >
                    <Upload className="w-4 h-4" /> Choose Image
                  </button>
                </div>
              </div>
              ) : (
                <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-5">
                  {/* Left column: Mode switch + Image preview + raw OCR text */}
                  <div className="space-y-3">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 space-y-2">
                      <label className="block">
                        <span className="block text-[11px] font-medium text-slate-500 mb-1">
                          OCR Scan Mode
                        </span>
                        <div className="flex gap-1.5">
                          <select
                            value={scanMode}
                            onChange={(e) => setScanMode(e.target.value as OcrScanMode)}
                            disabled={scanning}
                            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none"
                          >
                            {SCAN_MODES.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.label}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={scanning || !uploadedFile}
                            onClick={() => {
                              if (uploadedFile) void runOcr(uploadedFile, scanMode);
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] font-medium hover:bg-slate-800 disabled:opacity-50 inline-flex items-center gap-1 shrink-0"
                          >
                            <RefreshCw className="w-3 h-3" /> Re-scan
                          </button>
                        </div>
                      </label>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50 overflow-hidden">
                      <div className="relative group">
                        <img
                          src={previewUrl}
                          alt={fileName || 'Uploaded bill'}
                          onClick={() => setZoomed(true)}
                          className="w-full max-h-72 object-contain bg-slate-100 cursor-zoom-in"
                        />
                        <button
                          type="button"
                          onClick={() => setZoomed(true)}
                          title="Zoom bill image"
                          className="absolute bottom-2 right-2 px-2 py-1 rounded-lg bg-slate-900/80 text-white text-[11px] inline-flex items-center gap-1 hover:bg-slate-900"
                        >
                          <Maximize2 className="w-3 h-3" /> Zoom
                        </button>
                      </div>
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
                            <FileText className="w-3.5 h-3.5" /> Extracted / Manual bill lines
                          </span>
                          <span className="text-slate-400">{showRawText ? 'Hide' : 'Edit'}</span>
                        </button>
                        {showRawText && (
                          <div className="p-2.5 space-y-2 bg-white border-t border-slate-200">
                            <p className="text-[11px] text-slate-400">
                              Format per line: <code className="text-slate-600">4p Cardigan 265 1060</code> or{' '}
                              <code className="text-slate-600">6p 30-34 Upper 255</code>
                            </p>
                            <textarea
                              rows={7}
                              value={rawText}
                              onChange={(e) => setRawText(e.target.value)}
                              placeholder="4p Cardigan 265 1060&#10;6p 30-34 Upper 255 1530&#10;3p 42 Harem 130 390"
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
                    loading={scanning}
                    emptyMessage='No items detected yet. Edit or type lines on the left (e.g. "4p Cardigan 265 1060") or click "Add row".'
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

              {zoomed && previewUrl && (
                <div
                  onClick={() => setZoomed(false)}
                  className="fixed inset-0 z-[60] bg-slate-950/85 p-4 flex items-center justify-center"
                >
                  <button
                    type="button"
                    onClick={() => setZoomed(false)}
                    aria-label="Close zoomed bill image"
                    className="absolute top-4 right-4 p-2 rounded-xl bg-white/10 text-white hover:bg-white/20"
                  >
                    <X className="w-5 h-5" />
                  </button>
                  <img
                    src={previewUrl}
                    alt={fileName || 'Zoomed bill'}
                    onClick={(e) => e.stopPropagation()}
                    className="max-w-full max-h-full object-contain rounded-xl shadow-2xl"
                  />
                </div>
              )}
            </div>
          );
}
