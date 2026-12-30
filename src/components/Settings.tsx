import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  FileCheck2,
  FileText,
  Globe,
  Lock,
  Receipt,
  Save,
  Send,
  ShieldCheck,
  Store,
  XCircle,
} from 'lucide-react';
import { formatMoney, useShop } from '@/lib/shop-context';
import { supabase } from '@/lib/supabase';
import type { DpdpRequest, DpdpRequestType, ShopChangeRequest } from '@/lib/types';
import { getShopPreset, normalizeShopType } from '@/lib/shop-presets';
import LegalDialog, { type LegalTab } from '@/components/LegalDialog';
import { GRIEVANCE_CONTACT, PRIVACY_VERSION, TERMS_VERSION } from '@/lib/terms';
import {
  getPosFontSize,
  POS_FONT_SIZE_OPTIONS,
  setPosFontSize,
  type PosFontSize,
} from '@/lib/print-receipt';
import { generateBillNumber } from '@/lib/utils';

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
  const shopType = normalizeShopType(shop?.shop_type);
  const phone = shop?.phone ?? '';
  const address = shop?.address ?? '';
  const [currencyCode, setCurrencyCode] = useState(shop?.currency_code ?? 'INR');
  const [currencySymbol, setCurrencySymbol] = useState(shop?.currency_symbol ?? '₹');
  const [taxRate, setTaxRate] = useState(String(shop?.tax_rate ?? 5));
  const [gstNumber, setGstNumber] = useState(shop?.gst_number ?? '');
  const [fssaiNumber, setFssaiNumber] = useState(shop?.fssai_number ?? '');
  const [kotEnabled, setKotEnabled] = useState(Boolean(shop?.kot_enabled));
  const [dineInEnabled, setDineInEnabled] = useState(Boolean(shop?.dine_in_enabled));
  const [dineInTables, setDineInTables] = useState(String(shop?.dine_in_tables ?? 8));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [latestRequest, setLatestRequest] = useState<ShopChangeRequest | null>(null);
  const [showRequestForm, setShowRequestForm] = useState(false);
  const [reqPhone, setReqPhone] = useState('');
  const [reqAddress, setReqAddress] = useState('');
  const [reqReason, setReqReason] = useState('');
  const [reqBusy, setReqBusy] = useState(false);
  const [reqError, setReqError] = useState<string | null>(null);
  const [reqMessage, setReqMessage] = useState<string | null>(null);
  const [legalDialog, setLegalDialog] = useState<{ open: boolean; tab: LegalTab }>({
    open: false,
    tab: 'privacy',
  });
  const [latestDpdp, setLatestDpdp] = useState<DpdpRequest | null>(null);
  const [showDpdpForm, setShowDpdpForm] = useState(false);
  const [dpdpType, setDpdpType] = useState<DpdpRequestType>('withdrawal');
  const [dpdpDetails, setDpdpDetails] = useState('');
  const [dpdpBusy, setDpdpBusy] = useState(false);
  const [dpdpError, setDpdpError] = useState<string | null>(null);
  const [dpdpMessage, setDpdpMessage] = useState<string | null>(null);
  const [posFontSize, setPosFontSizeState] = useState<PosFontSize>(() => getPosFontSize(shop));

  function handlePosFontChange(size: PosFontSize) {
    setPosFontSizeState(size);
    setPosFontSize(size);
  }

  const loadLatestRequest = useCallback(async () => {
    if (!shop?.id) return;
    const [changeRes, dpdpRes] = await Promise.all([
      supabase
        .from('shop_change_requests')
        .select('*')
        .eq('shop_id', shop.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('dpdp_requests')
        .select('*')
        .eq('shop_id', shop.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    if (!changeRes.error) {
      setLatestRequest((changeRes.data as ShopChangeRequest | null) ?? null);
    }
    if (!dpdpRes.error) {
      setLatestDpdp((dpdpRes.data as DpdpRequest | null) ?? null);
    }
  }, [shop?.id]);

  async function handleSubmitDpdpRequest() {
    if (!shop) return;
    setDpdpBusy(true);
    setDpdpError(null);
    setDpdpMessage(null);
    const { error: insertErr } = await supabase.from('dpdp_requests').insert({
      shop_id: shop.id,
      owner_id: shop.owner_id,
      request_type: dpdpType,
      details: dpdpDetails.trim() || null,
    });
    setDpdpBusy(false);
    if (insertErr) {
      setDpdpError(insertErr.message);
      return;
    }
    setShowDpdpForm(false);
    setDpdpDetails('');
    setDpdpMessage('DPDP request submitted to BB.com Data Protection & Grievance Officer.');
    await loadLatestRequest();
  }

  function handleExportDataSummary() {
    if (!shop) return;
    const summary = {
      exported_at: new Date().toISOString(),
      compliance_framework: 'India DPDP Act, 2023 & DPDP Rules, 2025',
      shop_profile: {
        id: shop.id,
        name: shop.name,
        shop_type: shop.shop_type,
        phone: shop.phone ?? null,
        address: shop.address ?? null,
        gst_number: shop.gst_number ?? null,
        fssai_number: shop.fssai_number ?? null,
        currency_code: shop.currency_code,
        tax_rate: shop.tax_rate,
        status: shop.status ?? 'active',
        created_at: shop.created_at,
      },
      consent_record: {
        terms_accepted: Boolean(shop.terms_accepted),
        terms_version: shop.terms_version ?? TERMS_VERSION,
        privacy_version: shop.privacy_version ?? PRIVACY_VERSION,
        terms_accepted_at: shop.terms_accepted_at ?? null,
      },
      grievance_officer: GRIEVANCE_CONTACT,
    };
    const blob = new Blob([JSON.stringify(summary, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `dpdp-data-summary-${shop.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'shop'}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  useEffect(() => {
    if (!shop) return;
    setCurrencyCode(shop.currency_code);
    setCurrencySymbol(shop.currency_symbol);
    setTaxRate(String(shop.tax_rate));
    setGstNumber(shop.gst_number ?? '');
    setFssaiNumber(shop.fssai_number ?? '');
    setKotEnabled(Boolean(shop.kot_enabled));
    setDineInEnabled(Boolean(shop.dine_in_enabled));
    setDineInTables(String(shop.dine_in_tables ?? 8));
    setPosFontSizeState(getPosFontSize(shop));
    void loadLatestRequest();
  }, [shop, loadLatestRequest]);

  function openRequestForm() {
    setReqPhone(phone);
    setReqAddress(address);
    setReqReason('');
    setReqError(null);
    setReqMessage(null);
    setShowRequestForm(true);
  }

  async function handleSubmitChangeRequest() {
    if (!shop) return;
    const cleanPhone = reqPhone.trim();
    const cleanAddress = reqAddress.trim();
    if (!cleanPhone && !cleanAddress) {
      setReqError('Please enter a mobile number or address.');
      return;
    }
    if (cleanPhone === phone.trim() && cleanAddress === address.trim()) {
      setReqError('Enter a new mobile number or address different from your current details.');
      return;
    }

    setReqBusy(true);
    setReqError(null);
    setReqMessage(null);
    const { error: insertErr } = await supabase.from('shop_change_requests').insert({
      shop_id: shop.id,
      owner_id: shop.owner_id,
      requested_phone: cleanPhone || null,
      requested_address: cleanAddress || null,
      reason: reqReason.trim() || null,
    });
    setReqBusy(false);

    if (insertErr) {
      setReqError(insertErr.message);
      return;
    }

    setShowRequestForm(false);
    setReqMessage('Change request submitted to BB Admin for approval.');
    await loadLatestRequest();
  }

  async function handleWithdrawRequest() {
    if (!latestRequest || latestRequest.status !== 'pending') return;
    setReqBusy(true);
    setReqError(null);
    setReqMessage(null);
    const { error: delErr } = await supabase
      .from('shop_change_requests')
      .delete()
      .eq('id', latestRequest.id);
    setReqBusy(false);
    if (delErr) {
      setReqError(delErr.message);
      return;
    }
    setReqMessage('Pending change request withdrawn.');
    await loadLatestRequest();
  }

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
    const parsedTables = parseInt(dineInTables, 10);
    if (dineInEnabled && (isNaN(parsedTables) || parsedTables < 1 || parsedTables > 50)) {
      setError('Number of Dine-In tables must be between 1 and 50.');
      return;
    }
    const safeTables =
      !isNaN(parsedTables) && parsedTables >= 1 && parsedTables <= 50 ? parsedTables : 8;
    setSaving(true);
    setError(null);
    setMessage(null);
    const cleanGst = gstNumber.trim().toUpperCase();
    const cleanFssai = fssaiNumber.trim();
    setPosFontSize(posFontSize);
    const err = await updateShop({
      currency_code: currencyCode,
      currency_symbol: currencySymbol.trim() || '₹',
      tax_rate: rate,
      gst_number: cleanGst || null,
      fssai_number: cleanFssai || null,
      kot_enabled: kotEnabled,
      pos_font_size: posFontSize,
      dine_in_enabled: dineInEnabled,
      dine_in_tables: safeTables,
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
                <span className="flex items-center gap-1.5 text-xs font-medium text-slate-500 mb-1.5">
                  Shop type <Lock className="w-3 h-3 text-slate-400" />
                </span>
                <input
                  value={activePreset.label}
                  readOnly
                  disabled
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-500 text-sm cursor-not-allowed"
                />
                <span className="block text-[11px] text-slate-400 mt-1">
                  Locked after account creation.
                </span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="flex items-center gap-1.5 text-xs font-medium text-slate-500 mb-1.5">
                  Mobile number <Lock className="w-3 h-3 text-slate-400" />
                </span>
                <input
                  type="tel"
                  value={phone || 'Not set'}
                  readOnly
                  disabled
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-500 text-sm cursor-not-allowed"
                />
              </label>

              <label className="block">
                <span className="flex items-center gap-1.5 text-xs font-medium text-slate-500 mb-1.5">
                  Address <Lock className="w-3 h-3 text-slate-400" />
                </span>
                <textarea
                  rows={2}
                  value={address || 'Not set'}
                  readOnly
                  disabled
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-500 text-sm resize-none cursor-not-allowed"
                />
              </label>
            </div>

            <div className="pt-2 border-t border-slate-100 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-500">
                  Mobile number and address updates require <span className="font-medium text-slate-700">BB Admin approval</span>.
                </p>
                {latestRequest?.status !== 'pending' && !showRequestForm && (
                  <button
                    type="button"
                    onClick={openRequestForm}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors"
                  >
                    <Send className="w-3.5 h-3.5 text-emerald-400" />
                    Request Mobile / Address Change
                  </button>
                )}
              </div>

              {reqError && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-600 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{reqError}</span>
                </div>
              )}
              {reqMessage && (
                <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{reqMessage}</span>
                </div>
              )}

              {latestRequest && latestRequest.status === 'pending' && (
                <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                      <Clock className="w-3.5 h-3.5" /> Change request pending admin approval
                    </span>
                    <button
                      type="button"
                      disabled={reqBusy}
                      onClick={() => void handleWithdrawRequest()}
                      className="px-2.5 py-1 rounded-lg border border-amber-300 bg-white text-[11px] font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                    >
                      {reqBusy ? 'Withdrawing...' : 'Withdraw'}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700">
                    <div>
                      <span className="text-[11px] text-slate-400 block">Requested mobile</span>
                      <span className="font-medium">{latestRequest.requested_phone || 'Unchanged'}</span>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-400 block">Requested address</span>
                      <span className="font-medium">{latestRequest.requested_address || 'Unchanged'}</span>
                    </div>
                  </div>
                  {latestRequest.reason && (
                    <p className="text-[11px] text-slate-600">Reason: {latestRequest.reason}</p>
                  )}
                </div>
              )}

              {latestRequest && latestRequest.status === 'approved' && !showRequestForm && (
                <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                  <div>
                    <p className="font-medium">
                      Last change request approved on{' '}
                      {new Date(latestRequest.reviewed_at || latestRequest.created_at).toLocaleDateString('en-IN')}
                    </p>
                    {latestRequest.admin_note && (
                      <p className="text-emerald-700 mt-0.5">Admin note: {latestRequest.admin_note}</p>
                    )}
                  </div>
                </div>
              )}

              {latestRequest && latestRequest.status === 'rejected' && !showRequestForm && (
                <div className="p-3 rounded-xl bg-red-50/70 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                  <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                  <div>
                    <p className="font-medium">
                      Previous change request was rejected on{' '}
                      {new Date(latestRequest.reviewed_at || latestRequest.created_at).toLocaleDateString('en-IN')}
                    </p>
                    {latestRequest.admin_note && (
                      <p className="text-red-600 mt-0.5">Admin note: {latestRequest.admin_note}</p>
                    )}
                  </div>
                </div>
              )}

              {showRequestForm && latestRequest?.status !== 'pending' && (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold text-slate-900">
                      Submit Mobile / Address Change Request
                    </h4>
                    <button
                      type="button"
                      onClick={() => {
                        setShowRequestForm(false);
                        setReqError(null);
                      }}
                      className="text-xs text-slate-500 hover:text-slate-800"
                    >
                      Cancel
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block">
                      <span className="block text-[11px] font-medium text-slate-500 mb-1">
                        New mobile number
                      </span>
                      <input
                        type="tel"
                        inputMode="tel"
                        value={reqPhone}
                        onChange={(e) => setReqPhone(e.target.value)}
                        placeholder="e.g. +91 98765 43210"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                      />
                    </label>
                    <label className="block">
                      <span className="block text-[11px] font-medium text-slate-500 mb-1">
                        New address
                      </span>
                      <textarea
                        rows={2}
                        value={reqAddress}
                        onChange={(e) => setReqAddress(e.target.value)}
                        placeholder="New shop address"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm resize-none focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                      />
                    </label>
                  </div>
                  <label className="block">
                    <span className="block text-[11px] font-medium text-slate-500 mb-1">
                      Reason for update (optional)
                    </span>
                    <input
                      value={reqReason}
                      onChange={(e) => setReqReason(e.target.value)}
                      placeholder="e.g. Shifted to new store location / updated business phone"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                    />
                  </label>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowRequestForm(false);
                        setReqError(null);
                      }}
                      className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:bg-slate-100"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={reqBusy}
                      onClick={() => void handleSubmitChangeRequest()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {reqBusy ? 'Submitting...' : 'Submit for Admin Approval'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-slate-600">
                <FileText className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                {shop?.terms_accepted ? (
                  <span>
                    Terms &amp; Conditions accepted (
                    <span className="font-medium text-slate-900">
                      v{shop.terms_version || TERMS_VERSION}
                    </span>
                    {shop.terms_accepted_at
                      ? ` · ${new Date(shop.terms_accepted_at).toLocaleDateString('en-IN')}`
                      : ''}
                    )
                  </span>
                ) : (
                  <span>Terms &amp; Conditions (v{TERMS_VERSION})</span>
                )}
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setLegalDialog({ open: true, tab: 'privacy' })}
                  className="font-medium text-emerald-700 hover:text-emerald-800 underline underline-offset-2"
                >
                  Privacy Policy (DPDP)
                </button>
                <button
                  type="button"
                  onClick={() => setLegalDialog({ open: true, tab: 'terms' })}
                  className="font-medium text-emerald-700 hover:text-emerald-800 underline underline-offset-2"
                >
                  Terms &amp; Conditions
                </button>
              </div>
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

            <label className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer hover:border-slate-300 transition-colors">
              <input
                type="checkbox"
                checked={kotEnabled}
                onChange={(e) => setKotEnabled(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-emerald-600 shrink-0"
              />
              <div>
                <span className="block text-xs font-semibold text-slate-900">
                  Enable KOT (Kitchen Order Ticket)
                </span>
                <span className="block text-[11px] text-slate-500 mt-0.5">
                  Shows a Print KOT button and table/order note inside Billing for kitchen preparation tickets.
                </span>
              </div>
            </label>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={dineInEnabled}
                  onChange={(e) => setDineInEnabled(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-emerald-600 shrink-0"
                />
                <div>
                  <span className="block text-xs font-semibold text-slate-900">
                    Enable Dine-In Table Management
                  </span>
                  <span className="block text-[11px] text-slate-500 mt-0.5">
                    Adds a Dine-In Tables view in Billing to manage vacant/occupied tables, hold running orders, print KOT per table, and settle bills on checkout.
                  </span>
                </div>
              </label>
              {dineInEnabled && (
                <div className="pl-7 flex items-center justify-between gap-3 pt-1 border-t border-slate-200/70">
                  <div>
                    <span className="block text-xs font-medium text-slate-800">
                      Number of Tables
                    </span>
                    <span className="block text-[11px] text-slate-500">
                      Creates Table 1 through Table {dineInTables || '8'} (1–50)
                    </span>
                  </div>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={dineInTables}
                    onChange={(e) => setDineInTables(e.target.value)}
                    className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-sm text-center font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  />
                </div>
              )}
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900">
                  POS Bill Font Size
                </span>
                <span className="text-[11px] text-slate-500">Default: Standard (12px)</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {POS_FONT_SIZE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handlePosFontChange(opt.value)}
                    className={`px-2.5 py-2 rounded-lg border text-xs font-medium transition-colors ${posFontSize === opt.value
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400'
                      }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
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

          {/* Card 4: DPDP Act 2023 & Rules 2025 Compliance */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-sm">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-semibold text-slate-900 text-sm">
                    Privacy, Consent &amp; DPDP Rights
                  </h3>
                  <p className="text-xs text-slate-400">
                    India&apos;s DPDP Act, 2023 &amp; DPDP Rules, 2025 transparency, consent &amp; grievance controls.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleExportDataSummary}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 shrink-0"
              >
                <Download className="w-3.5 h-3.5" /> Export JSON
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <p className="font-semibold text-slate-900">Purpose Limitation &amp; Security</p>
                <p className="text-slate-500 leading-relaxed">
                  Data is used strictly for POS operations &amp; statutory billing, protected via
                  TLS, encrypted storage, and shop-isolated Row-Level Security (Rule 6).
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <p className="font-semibold text-slate-900">{GRIEVANCE_CONTACT.role}</p>
                <p className="font-mono text-slate-700">{GRIEVANCE_CONTACT.email}</p>
                <p className="text-[11px] text-slate-500">{GRIEVANCE_CONTACT.acknowledgement}.</p>
              </div>
            </div>

            {dpdpError && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-600 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{dpdpError}</span>
              </div>
            )}
            {dpdpMessage && (
              <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{dpdpMessage}</span>
              </div>
            )}

            {latestDpdp && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 capitalize">
                    Latest DPDP Request: {latestDpdp.request_type}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[11px] font-medium capitalize text-slate-700">
                    {latestDpdp.status.replace('_', ' ')}
                  </span>
                </div>
                {latestDpdp.details && <p className="text-slate-600">{latestDpdp.details}</p>}
                {latestDpdp.admin_response && (
                  <p className="text-emerald-700 font-medium">
                    Officer response: {latestDpdp.admin_response}
                  </p>
                )}
              </div>
            )}

            {!showDpdpForm ? (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() => setLegalDialog({ open: true, tab: 'privacy' })}
                    className="font-medium text-emerald-700 hover:text-emerald-800 underline underline-offset-2"
                  >
                    Read DPDP Privacy Notice
                  </button>
                  <button
                    type="button"
                    onClick={() => setLegalDialog({ open: true, tab: 'terms' })}
                    className="font-medium text-slate-600 hover:text-slate-900 underline underline-offset-2"
                  >
                    Read Terms
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowDpdpForm(true);
                    setDpdpError(null);
                    setDpdpMessage(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <Send className="w-3.5 h-3.5 text-emerald-600" />
                  Withdraw Consent / Erasure / Grievance
                </button>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-slate-900">
                    Submit DPDP Data Principal Request
                  </h4>
                  <button
                    type="button"
                    onClick={() => setShowDpdpForm(false)}
                    className="text-xs text-slate-500 hover:text-slate-800"
                  >
                    Cancel
                  </button>
                </div>
                <label className="block">
                  <span className="block text-[11px] font-medium text-slate-500 mb-1">
                    Request type
                  </span>
                  <select
                    value={dpdpType}
                    onChange={(e) => setDpdpType(e.target.value as DpdpRequestType)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  >
                    <option value="withdrawal">Withdraw Consent (Section 6(4))</option>
                    <option value="erasure">Request Data Erasure (Section 12)</option>
                    <option value="grievance">Privacy Grievance (Section 13)</option>
                    <option value="access">Full Data Processing Summary (Section 11)</option>
                  </select>
                </label>
                <label className="block">
                  <span className="block text-[11px] font-medium text-slate-500 mb-1">
                    Details (optional)
                  </span>
                  <textarea
                    rows={2}
                    value={dpdpDetails}
                    onChange={(e) => setDpdpDetails(e.target.value)}
                    placeholder="Describe your consent withdrawal, erasure, or grievance request"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm resize-none focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  />
                </label>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowDpdpForm(false)}
                    className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:bg-slate-100"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={dpdpBusy}
                    onClick={() => void handleSubmitDpdpRequest()}
                    className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50"
                  >
                    {dpdpBusy ? 'Submitting...' : 'Submit DPDP Request'}
                  </button>
                </div>
              </div>
            )}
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
                <span className="text-[11px] text-slate-400">
                  80mm · {POS_FONT_SIZE_OPTIONS.find((o) => o.value === posFontSize)?.label ?? 'Standard (12px)'}
                </span>
            </div>

            <div className="rounded-xl bg-slate-100 p-4 flex justify-center">
              <div
                style={{ fontSize: `${posFontSize}px` }}
                className="w-full max-w-[280px] bg-white rounded-lg border border-slate-200 p-4 font-mono text-slate-800 shadow-sm space-y-2 leading-snug"
              >
                <div className="text-center space-y-0.5">
                  <p
                    style={{ fontSize: `${posFontSize + 3}px` }}
                    className="font-bold tracking-wide uppercase"
                  >
                    {shopName || 'My Shop'}
                  </p>
                  {address.trim() && (
                    <p style={{ fontSize: `${Math.max(posFontSize - 1, 9)}px` }} className="text-slate-600">
                      {address.trim()}
                    </p>
                  )}
                  {phone.trim() && (
                    <p style={{ fontSize: `${Math.max(posFontSize - 1, 9)}px` }} className="text-slate-600">
                      Ph: {phone.trim()}
                    </p>
                  )}
                  {gstNumber.trim() && (
                    <p style={{ fontSize: `${Math.max(posFontSize - 1, 9)}px` }} className="text-slate-700">
                      GSTIN: {gstNumber.trim()}
                    </p>
                  )}
                  {fssaiNumber.trim() && (
                    <p style={{ fontSize: `${Math.max(posFontSize - 1, 9)}px` }} className="text-slate-700">
                      FSSAI: {fssaiNumber.trim()}
                    </p>
                  )}
                  <p style={{ fontSize: `${Math.max(posFontSize - 1, 9)}px` }} className="text-slate-400 pt-1">
                    Billing &amp; Inventory
                  </p>
                </div>

                <div
                  style={{ fontSize: `${Math.max(posFontSize - 1, 9)}px` }}
                  className="border-t border-b border-dashed border-slate-300 py-1.5 space-y-0.5"
                >
                  <div className="flex justify-between">
                    <span>Bill</span>
                    <span>{generateBillNumber(0)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Customer</span>
                    <span>Walk-in</span>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between">
                    <span>Sample Item &times; 1</span>
                    <span>{formatMoney(sampleSubtotal, previewShop)}</span>
                  </div>
                </div>

                <div
                  style={{ fontSize: `${Math.max(posFontSize - 1, 9)}px` }}
                  className="border-t border-dashed border-slate-300 pt-1.5 space-y-0.5"
                >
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

      <LegalDialog
        open={legalDialog.open}
        initialTab={legalDialog.tab}
        onClose={() => setLegalDialog((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
}
