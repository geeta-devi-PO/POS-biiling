import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  FileCheck2,
  Globe,
  Lock,
  Receipt,
  Save,
  Store,
} from 'lucide-react';
import { formatMoney, useShop } from '@/lib/shop-context';
import type { ShopType } from '@/lib/types';
import { getShopPreset, normalizeShopType, SHOP_TYPE_LIST } from '@/lib/shop-presets';

const CURRENCY_PRESETS: { code: string; symbol: string; label: string }[] = [
  { code: 'INR', symbol: '₹', label: 'Indian Rupee' },
  { code: 'USD', symbol: '$', label: 'US Dollar' },
  { code: 'EUR', symbol: '€', label: 'Euro' },
  { code: 'GBP', symbol: '£', label: 'British Pound' },
  { code: 'AED', symbol: 'د.إ', label: 'UAE Dirham' },
  { code: 'SGD', symbol: 'S$', label: 'Singapore Dollar' },
];

export default function Settings() {
  const { shop, updateShop } = useShop();
  const shopName = shop?.name ?? '';
  const [shopType, setShopType] = useState<ShopType>(normalizeShopType(shop?.shop_type));
  const [phone, setPhone] = useState(shop?.phone ?? '');
  const [address, setAddress] = useState(shop?.address ?? '');
  const [currencyCode, setCurrencyCode] = useState(shop?.currency_code ?? 'INR');
  const [currencySymbol, setCurrencySymbol] = useState(shop?.currency_symbol ?? '₹');
  const [taxRate, setTaxRate] = useState(String(shop?.tax_rate ?? 5));
  const [gstNumber, setGstNumber] = useState(shop?.gst_number ?? '');
  const [fssaiNumber, setFssaiNumber] = useState(shop?.fssai_number ?? '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!shop) return;
    setShopType(normalizeShopType(shop.shop_type));
    setPhone(shop.phone ?? '');
    setAddress(shop.address ?? '');
    setCurrencyCode(shop.currency_code);
    setCurrencySymbol(shop.currency_symbol);
    setTaxRate(String(shop.tax_rate));
    setGstNumber(shop.gst_number ?? '');
    setFssaiNumber(shop.fssai_number ?? '');
  }, [shop]);

  function pickCurrency(code: string) {
    const preset = CURRENCY_PRESETS.find((c) => c.code === code);
    setCurrencyCode(code);
    if (preset) setCurrencySymbol(preset.symbol);
  }

  async function handleSave() {
    const rate = parseFloat(taxRate);
    if (isNaN(rate) || rate < 0 || rate > 100) {
      setError('Tax rate must be between 0 and 100.');
      return;
    }
    setSaving(true);
    setError(null);
    setMessage(null);
    const cleanGst = gstNumber.trim().toUpperCase();
    const cleanFssai = fssaiNumber.trim();
    const err = await updateShop({
      name: shopName,
      shop_type: shopType,
      phone: phone.trim() || null,
      address: address.trim() || null,
      currency_code: currencyCode,
      currency_symbol: currencySymbol.trim() || '₹',
      tax_rate: rate,
      gst_number: cleanGst || null,
      fssai_number: cleanFssai || null,
    });
    setSaving(false);
    if (err) setError(err);
    else setMessage('Settings saved.');
  }

  const activePreset = getShopPreset(shopType);
  const previewSymbol = currencySymbol.trim() || '₹';
  const previewRate = parseFloat(taxRate) || 0;
  const previewShop = shop
    ? {
        ...shop,
        currency_symbol: previewSymbol,
        currency_code: currencyCode,
        tax_rate: previewRate,
      }
    : null;
  const sampleSubtotal = 1000;
  const sampleTax = Math.round(sampleSubtotal * (previewRate / 100) * 100) / 100;
  const sampleTotal = sampleSubtotal + sampleTax;

  return (
    <div className="space-y-6">
      {/* Executive Header Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-slate-950 via-slate-900 to-emerald-950 text-white p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-slate-800 shadow-sm">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-emerald-500 text-slate-950 flex items-center justify-center shrink-0 shadow-lg shadow-emerald-500/20">
            <Store className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-semibold leading-tight truncate">
              {shopName || 'Shop Profile & Settings'}
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Manage your storefront profile, currency, tax rate, and invoice compliance IDs.
            </p>
            <div className="flex flex-wrap gap-2 mt-2.5">
              <span className="px-2.5 py-0.5 rounded-full bg-white/10 border border-white/10 text-[11px] font-medium text-emerald-300">
                {activePreset.label}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-white/10 border border-white/10 text-[11px] font-medium text-slate-200">
                {previewSymbol} {currencyCode}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-white/10 border border-white/10 text-[11px] font-medium text-slate-200">
                Tax {previewRate}%
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 text-slate-950 text-sm font-semibold hover:bg-emerald-400 disabled:opacity-50 transition-colors shrink-0"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-600 text-xs">
          {error}
        </div>
      )}
      {message && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {/* Main 2-column full-width layout */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_0.95fr] gap-6 items-start">
        {/* Left: Configuration Cards */}
        <div className="space-y-5">
          {/* Card 1: Shop Profile */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-sm">
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
                <Store className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-semibold text-slate-900 text-sm">Business Profile</h3>
                <p className="text-xs text-slate-400">
                  Identity, storefront type, and contact details printed on bills.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="flex items-center gap-1.5 text-xs font-medium text-slate-500 mb-1.5">
                  Shop / Business name <Lock className="w-3 h-3 text-slate-400" />
                </span>
                <input
                  value={shopName}
                  readOnly
                  disabled
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-500 text-sm cursor-not-allowed"
                />
                <span className="block text-[11px] text-slate-400 mt-1">
                  Locked after account creation.
                </span>
              </label>

              <label className="block">
                <span className="block text-xs font-medium text-slate-500 mb-1.5">
                  Shop type
                </span>
                <select
                  value={shopType}
                  onChange={(e) => setShopType(normalizeShopType(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                >
                  {SHOP_TYPE_LIST.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="block text-xs font-medium text-slate-500 mb-1.5">
                  Mobile number
                </span>
                <input
                  type="tel"
                  inputMode="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="e.g. +91 98765 43210"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
              </label>

              <label className="block">
                <span className="block text-xs font-medium text-slate-500 mb-1.5">
                  Address
                </span>
                <textarea
                  rows={2}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Shop no., street, area, city"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
              </label>
            </div>
          </div>

          {/* Card 2: Currency & Tax */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-sm">
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <Globe className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-semibold text-slate-900 text-sm">Currency &amp; Tax</h3>
                <p className="text-xs text-slate-400">
                  Controls pricing display and tax calculations across Billing and Reports.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="block">
                <span className="block text-xs font-medium text-slate-500 mb-1.5">
                  Currency
                </span>
                <select
                  value={currencyCode}
                  onChange={(e) => pickCurrency(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                >
                  {CURRENCY_PRESETS.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.symbol} — {c.label} ({c.code})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="block text-xs font-medium text-slate-500 mb-1.5">
                  Symbol (custom)
                </span>
                <input
                  value={currencySymbol}
                  onChange={(e) => setCurrencySymbol(e.target.value)}
                  maxLength={4}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
              </label>

              <label className="block">
                <span className="block text-xs font-medium text-slate-500 mb-1.5">
                  Tax rate (%)
                </span>
                <input
                  value={taxRate}
                  onChange={(e) => setTaxRate(e.target.value.replace(/[^0-9.]/g, ''))}
                  inputMode="decimal"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
              </label>
            </div>
          </div>

          {/* Card 3: Tax & License Details */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-sm">
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
                <FileCheck2 className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-semibold text-slate-900 text-sm">
                  Tax &amp; License Registrations
                </h3>
                <p className="text-xs text-slate-400">
                  Printed on customer invoices and 80mm thermal receipts when filled in.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="block text-xs font-medium text-slate-500 mb-1.5">
                  GST Number (GSTIN)
                </span>
                <input
                  value={gstNumber}
                  onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
                  placeholder="e.g. 29ABCDE1234F1Z5"
                  maxLength={20}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
              </label>

              <label className="block">
                <span className="block text-xs font-medium text-slate-500 mb-1.5">
                  FSSAI Number
                </span>
                <input
                  value={fssaiNumber}
                  onChange={(e) => setFssaiNumber(e.target.value)}
                  placeholder="e.g. 11223344556677"
                  maxLength={20}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
              </label>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="px-6 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50 transition-colors inline-flex items-center gap-2"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Saving...' : 'Save Settings'}
              </button>
            </div>
          </div>
        </div>

        {/* Right: Live Receipt Preview & Active Business Type Presets */}
        <div className="space-y-5 lg:sticky lg:top-24">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Receipt className="w-4 h-4 text-emerald-600" />
                <h3 className="font-semibold text-slate-900 text-sm">Live Receipt Preview</h3>
              </div>
              <span className="text-[11px] text-slate-400">80mm thermal format</span>
            </div>

            <div className="rounded-xl bg-slate-100 p-4 flex justify-center">
              <div className="w-full max-w-[280px] bg-white rounded-lg border border-slate-200 p-4 font-mono text-[11px] text-slate-800 shadow-sm space-y-2">
                <div className="text-center space-y-0.5">
                  <p className="text-sm font-bold tracking-wide uppercase">
                    {shopName || 'My Shop'}
                  </p>
                  {address.trim() && (
                    <p className="text-[10px] text-slate-600">{address.trim()}</p>
                  )}
                  {phone.trim() && (
                    <p className="text-[10px] text-slate-600">Ph: {phone.trim()}</p>
                  )}
                  {gstNumber.trim() && (
                    <p className="text-[10px] text-slate-700">GSTIN: {gstNumber.trim()}</p>
                  )}
                  {fssaiNumber.trim() && (
                    <p className="text-[10px] text-slate-700">FSSAI: {fssaiNumber.trim()}</p>
                  )}
                  <p className="text-[10px] text-slate-400 pt-1">Billing &amp; Inventory</p>
                </div>

                <div className="border-t border-b border-dashed border-slate-300 py-1.5 space-y-0.5 text-[10px]">
                  <div className="flex justify-between">
                    <span>Bill</span>
                    <span>INV-000001</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Customer</span>
                    <span>Walk-in</span>
                  </div>
                </div>

                <div className="space-y-1 text-[10px]">
                  <div className="flex justify-between">
                    <span>Sample Item &times; 1</span>
                    <span>{formatMoney(sampleSubtotal, previewShop)}</span>
                  </div>
                </div>

                <div className="border-t border-dashed border-slate-300 pt-1.5 space-y-0.5 text-[10px]">
                  <div className="flex justify-between text-slate-500">
                    <span>Total Price</span>
                    <span>{formatMoney(sampleSubtotal, previewShop)}</span>
                  </div>
                  <div className="flex justify-between text-slate-500">
                    <span>Tax ({previewRate}%)</span>
                    <span>{formatMoney(sampleTax, previewShop)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-xs text-slate-900 pt-1">
                    <span>TOTAL (Cash)</span>
                    <span>{formatMoney(sampleTotal, previewShop)}</span>
                  </div>
                </div>

                <p className="text-center text-[10px] text-slate-400 pt-1">
                  Thank you! Visit again!
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-sm">
            <div>
              <h3 className="font-semibold text-slate-900 text-sm">
                Active Mode: {activePreset.label}
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Quick-pick categories and 1-unit sizes enabled in Inventory &amp; Billing.
              </p>
            </div>

            <div>
              <p className="text-[11px] font-medium text-slate-500 mb-1.5">
                {activePreset.categoryLabel} presets
              </p>
              <div className="flex flex-wrap gap-1.5">
                {activePreset.categories.map((c) => (
                  <span
                    key={c}
                    className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px]"
                  >
                    {c}
                  </span>
                ))}
              </div>
            </div>

            <div>
              <p className="text-[11px] font-medium text-slate-500 mb-1.5">
                {activePreset.unitLabel} presets
              </p>
              <div className="flex flex-wrap gap-1.5">
                {activePreset.units.map((u) => (
                  <span
                    key={u}
                    className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px]"
                  >
                    {u}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
