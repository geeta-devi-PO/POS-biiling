import { useEffect, useState } from 'react';
import { useShop } from '@/lib/shop-context';
import type { ShopType } from '@/lib/types';
import { normalizeShopType, SHOP_TYPE_LIST } from '@/lib/shop-presets';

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
  const [name, setName] = useState(shop?.name ?? '');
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
    setName(shop.name);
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
    if (!name.trim()) {
      setError('Shop name is required.');
      return;
    }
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
      name: name.trim(),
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

  return (
    <div className="max-w-lg space-y-5">
      <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
        <div>
          <h2 className="font-semibold text-slate-900">Shop details</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Shown across the app and on receipts.
          </p>
        </div>

        <label className="block">
          <span className="block text-xs font-medium text-slate-500 mb-1.5">Shop type</span>
          <select
            value={shopType}
            onChange={(e) => setShopType(normalizeShopType(e.target.value))}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10"
          >
            {SHOP_TYPE_LIST.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="block text-xs font-medium text-slate-500 mb-1.5">Shop / Business name</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
          />
        </label>

        <label className="block">
          <span className="block text-xs font-medium text-slate-500 mb-1.5">Mobile number</span>
          <input
            type="tel"
            inputMode="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="e.g. +91 98765 43210"
            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
          />
        </label>

        <label className="block">
          <span className="block text-xs font-medium text-slate-500 mb-1.5">Address</span>
          <textarea
            rows={2}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Shop no., street, area, city"
            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
          />
        </label>

        <label className="block">
          <span className="block text-xs font-medium text-slate-500 mb-1.5">Currency</span>
          <select
            value={currencyCode}
            onChange={(e) => pickCurrency(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10"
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
            Currency symbol (custom)
          </span>
          <input
            value={currencySymbol}
            onChange={(e) => setCurrencySymbol(e.target.value)}
            maxLength={4}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10"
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
            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10"
          />
        </label>

        <div className="pt-2 border-t border-slate-100 space-y-4">
          <div>
            <h3 className="text-sm font-medium text-slate-900">Tax &amp; license details</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Printed on customer bills and receipts when filled in.
            </p>
          </div>

          <label className="block">
            <span className="block text-xs font-medium text-slate-500 mb-1.5">
              GST Number (GSTIN)
            </span>
            <input
              value={gstNumber}
              onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
              placeholder="e.g. 29ABCDE1234F1Z5"
              maxLength={20}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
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
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
            />
          </label>
        </div>

        {error && <div className="p-3 rounded-lg bg-red-50 text-red-600 text-xs">{error}</div>}
        {message && (
          <div className="p-3 rounded-lg bg-emerald-50 text-emerald-600 text-xs">{message}</div>
        )}

        <button
          onClick={handleSave}
          disabled={saving}
          className="w-full py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50 transition-colors"
        >
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </div>
    </div>
  );
}
