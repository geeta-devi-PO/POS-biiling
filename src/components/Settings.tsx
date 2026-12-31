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
  Monitor,
  Printer,
  Receipt,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  Store,
  Trash2,
  Usb,
  Wifi,
  XCircle,
} from 'lucide-react';
import { formatMoney, useShop } from '@/lib/shop-context';
import { supabase } from '@/lib/supabase';
import type { DpdpRequest, DpdpRequestType, PosBillConfig, ShopChangeRequest } from '@/lib/types';
import { getShopPreset, normalizeShopType } from '@/lib/shop-presets';
import LegalDialog, { type LegalTab } from '@/components/LegalDialog';
import { GRIEVANCE_CONTACT, PRIVACY_VERSION, TERMS_VERSION } from '@/lib/terms';
import {
  getPosFontSize,
  POS_FONT_SIZE_OPTIONS,
  setPosFontSize,
  type PosFontSize,
} from '@/lib/print-receipt';
import { resolvePosBillConfig } from '@/lib/pos-bill-config';
import {
  buildTestEscPos,
  DEFAULT_WIFI_BRIDGE_URL,
  downloadWifiPrintBridgeScript,
  getPairedPrinters,
  isDesktopApp,
  isNativeMobileApp,
  isWebSerialSupported,
  isWebUsbSupported,
  pairSerialPrinter,
  pairUsbPrinter,
  saveWifiPrinter,
  sendEscPosToRole,
  unpairPrinter,
  type PairedPrinterInfo,
  type PrinterRole,
  type WifiPrintMode,
} from '@/lib/usb-printer';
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
  const {
    shop,
    updateShop,
    desktopUpdate,
    desktopUpdateBusy,
    desktopUpdateProgress,
    desktopUpdateMessage,
    checkDesktopUpdateNow,
    installDesktopUpdateNow,
  } = useShop();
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
  const [billConfig, setBillConfig] = useState<PosBillConfig>(() =>
    resolvePosBillConfig(shop)
  );
  const [pairedPrinters, setPairedPrinters] = useState<
    Partial<Record<PrinterRole, PairedPrinterInfo>>
  >(() => getPairedPrinters(shop?.id));
  const [printerBusy, setPrinterBusy] = useState<PrinterRole | null>(null);
  const [printerMsg, setPrinterMsg] = useState<string | null>(null);
  const [printerErr, setPrinterErr] = useState<string | null>(null);
  const [wifiFormRole, setWifiFormRole] = useState<PrinterRole | null>(null);
  const [wifiIp, setWifiIp] = useState('192.168.1.50');
  const [wifiPort, setWifiPort] = useState('9100');
  const [wifiMode, setWifiMode] = useState<WifiPrintMode>('relay');
  const [wifiBridgeUrl, setWifiBridgeUrl] = useState(DEFAULT_WIFI_BRIDGE_URL);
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

  async function handlePairPrinter(role: PrinterRole, transport: 'usb' | 'serial') {
    setPrinterBusy(role);
    setPrinterMsg(null);
    setPrinterErr(null);
    const res =
      transport === 'usb'
        ? await pairUsbPrinter(role, shop?.id)
        : await pairSerialPrinter(role, shop?.id);
    setPrinterBusy(null);
    setPairedPrinters(getPairedPrinters(shop?.id));
    if (res.error) {
      setPrinterErr(res.error);
      return;
    }
    setPrinterMsg(
      `Paired ${res.info?.name ?? 'printer'} as ${role === 'kitchen' ? 'Kitchen POS' : 'Reception POS'}.`
    );
  }

  async function handleTestPrinter(role: PrinterRole) {
    setPrinterBusy(role);
    setPrinterMsg(null);
    setPrinterErr(null);
    const res = await sendEscPosToRole(
      role,
      buildTestEscPos(role, shop?.name),
      shop?.id
    );
    setPrinterBusy(null);
    if (!res.ok) {
      setPrinterErr(res.reason ?? 'Could not print test slip.');
      return;
    }
    setPrinterMsg(
      `Sent test slip directly to ${role === 'kitchen' ? 'Kitchen POS' : 'Reception POS'}!`
    );
  }

  function handleUnpairPrinter(role: PrinterRole) {
    unpairPrinter(role, shop?.id);
    setPairedPrinters(getPairedPrinters(shop?.id));
    setPrinterErr(null);
    setPrinterMsg(
      `Disconnected ${role === 'kitchen' ? 'Kitchen POS' : 'Reception POS'} printer.`
    );
  }

  function openWifiConfig(role: PrinterRole) {
    const existing = pairedPrinters[role];
    setWifiFormRole(role);
    setWifiIp(
      existing?.transport === 'wifi' && existing.ip
        ? existing.ip
        : role === 'kitchen'
          ? '192.168.1.51'
          : '192.168.1.50'
    );
    setWifiPort(
      existing?.transport === 'wifi' && existing.port ? String(existing.port) : '9100'
    );
    setWifiMode(existing?.wifiMode ?? 'relay');
    setWifiBridgeUrl(existing?.bridgeUrl || DEFAULT_WIFI_BRIDGE_URL);
    setPrinterErr(null);
    setPrinterMsg(null);
  }

  function handleSaveWifiPrinter() {
    if (!wifiFormRole) return;
    setPrinterErr(null);
    setPrinterMsg(null);
    const res = saveWifiPrinter({
      role: wifiFormRole,
      shopId: shop?.id,
      ip: wifiIp,
      port: parseInt(wifiPort, 10),
      wifiMode,
      bridgeUrl: wifiBridgeUrl,
    });
    if (res.error) {
      setPrinterErr(res.error);
      return;
    }
    setPairedPrinters(getPairedPrinters(shop?.id));
    setWifiFormRole(null);
    setPrinterMsg(
      `Saved Wi-Fi printer ${res.info?.name ?? ''} as ${
        wifiFormRole === 'kitchen' ? 'Kitchen POS' : 'Reception POS'
      }.`
    );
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
    setBillConfig(resolvePosBillConfig(shop));
    setPairedPrinters(getPairedPrinters(shop.id));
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
      pos_bill_config: billConfig,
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

            {/* POS Bill Fields & Custom Messages */}
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3.5">
              <div>
                <h4 className="text-xs font-semibold text-slate-900">
                  Customize POS Bill Fields &amp; Footer Message
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Control every field printed on your 80mm POS receipt and customize footer messages.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="block text-[11px] font-medium text-slate-600 mb-1">
                    Cashier Name on Bill
                  </span>
                  <input
                    value={billConfig.cashier_name}
                    onChange={(e) =>
                      setBillConfig((prev) => ({ ...prev, cashier_name: e.target.value }))
                    }
                    placeholder="biller"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-emerald-500"
                  />
                </label>
                <label className="block">
                  <span className="block text-[11px] font-medium text-slate-600 mb-1">
                    Footer Greeting Message
                  </span>
                  <input
                    value={billConfig.footer_message}
                    onChange={(e) =>
                      setBillConfig((prev) => ({ ...prev, footer_message: e.target.value }))
                    }
                    placeholder="Thanks For Visiting !!"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-emerald-500"
                  />
                </label>
              </div>

              <label className="block">
                <span className="block text-[11px] font-medium text-slate-600 mb-1">
                  Below Footer Tagline / Message
                </span>
                <input
                  value={billConfig.footer_tagline}
                  onChange={(e) =>
                    setBillConfig((prev) => ({ ...prev, footer_tagline: e.target.value }))
                  }
                  placeholder="#Eat healthy stay healthy#"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-emerald-500"
                />
              </label>

              <div>
                <p className="text-[11px] font-medium text-slate-600 mb-2">
                  Show / Hide Receipt Fields
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {(
                    [
                      { key: 'show_address', label: 'Address' },
                      { key: 'show_phone', label: 'Mobile (Mob :)' },
                      { key: 'show_customer_name', label: 'Name Row' },
                      { key: 'show_date_time', label: 'Date & Time' },
                      { key: 'show_order_type', label: 'Dine In / Pickup' },
                      { key: 'show_cashier', label: 'Cashier' },
                      { key: 'show_bill_no', label: 'Bill No.' },
                      { key: 'show_token_no', label: 'Token No.' },
                      { key: 'show_total_qty', label: 'Total Qty' },
                      { key: 'show_tax_discount', label: 'Tax & Discount' },
                      { key: 'show_customer_notes', label: 'Customer Notes' },
                      { key: 'show_gst', label: 'GSTIN' },
                      { key: 'show_fssai', label: 'FSSAI NO' },
                      { key: 'show_footer_message', label: 'Footer Messages' },
                    ] as const
                  ).map((item) => (
                    <label
                      key={item.key}
                      className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs text-slate-700 cursor-pointer hover:border-slate-300"
                    >
                      <input
                        type="checkbox"
                        checked={billConfig[item.key]}
                        onChange={(e) =>
                          setBillConfig((prev) => ({
                            ...prev,
                            [item.key]: e.target.checked,
                          }))
                        }
                        className="h-3.5 w-3.5 rounded accent-emerald-600 shrink-0"
                      />
                      <span className="truncate">{item.label}</span>
                    </label>
                  ))}
                </div>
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

          {/* Card 3B: Dual USB / Wi-Fi POS Printers (Reception & Kitchen Routing) */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-slate-900 text-emerald-400 flex items-center justify-center">
                  <Usb className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-semibold text-slate-900 text-sm">
                    Dual POS Printers — USB &amp; Wi-Fi (Kitchen &amp; Reception)
                  </h3>
                  <p className="text-xs text-slate-400">
                    Dine-In sends KOT to Kitchen POS &amp; Bill to Reception POS. Pickup prints both at Reception POS.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={downloadWifiPrintBridgeScript}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 shrink-0"
                title="Download zero-dependency local relay for TCP 9100 Wi-Fi thermal printers"
              >
                <Download className="w-3.5 h-3.5 text-emerald-600" /> Wi-Fi Relay Script
              </button>
            </div>

            {printerErr && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-600 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{printerErr}</span>
              </div>
            )}
            {printerMsg && (
              <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{printerMsg}</span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(
                [
                  {
                    role: 'reception' as const,
                    title: 'Reception POS Printer',
                    subtitle: 'Prints Dine-In Bills, Pickup Bills & Pickup KOT',
                  },
                  {
                    role: 'kitchen' as const,
                    title: 'Kitchen POS Printer',
                    subtitle: 'Prints Dine-In KOT tickets automatically',
                  },
                ]
              ).map((slot) => {
                const info = pairedPrinters[slot.role];
                const isBusy = printerBusy === slot.role;
                const isEditingWifi = wifiFormRole === slot.role;
                return (
                  <div
                    key={slot.role}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-semibold text-slate-900">{slot.title}</h4>
                        <p className="text-[11px] text-slate-500 mt-0.5">{slot.subtitle}</p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                          info
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {info
                          ? info.transport === 'wifi'
                            ? 'Wi-Fi Ready'
                            : `Paired (${info.transport.toUpperCase()})`
                          : 'Not Paired'}
                      </span>
                    </div>

                    {info ? (
                      <div className="rounded-lg bg-white border border-slate-200 px-3 py-2 text-xs">
                        <p className="font-medium text-slate-900 truncate">{info.name}</p>
                        {info.transport === 'wifi' ? (
                          <p className="text-[11px] text-slate-400 font-mono truncate">
                            {info.wifiMode === 'http'
                              ? `HTTP: ${info.bridgeUrl || `http://${info.ip}:${info.port}`}`
                              : isNativeMobileApp()
                                ? `Direct Native TCP ${info.ip}:${info.port ?? 9100}`
                                : `TCP ${info.ip}:${info.port ?? 9100} via ${info.bridgeUrl || DEFAULT_WIFI_BRIDGE_URL}`}
                          </p>
                        ) : info.vendorId !== undefined ? (
                          <p className="text-[11px] text-slate-400 font-mono">
                            VID {info.vendorId.toString(16).padStart(4, '0')} · PID{' '}
                            {(info.productId ?? 0).toString(16).padStart(4, '0')}
                          </p>
                        ) : null}
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-500">
                        Connect via USB, COM Serial, or Wi-Fi LAN IP (unpaired falls back to browser print dialog).
                      </p>
                    )}

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isBusy || !isWebUsbSupported()}
                        onClick={() => void handlePairPrinter(slot.role, 'usb')}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-1.5"
                      >
                        <Usb className="w-3.5 h-3.5" />
                        {isBusy ? 'Connecting...' : 'USB'}
                      </button>
                      {isWebSerialSupported() && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handlePairPrinter(slot.role, 'serial')}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-100 disabled:opacity-40"
                        >
                          Serial
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          isEditingWifi ? setWifiFormRole(null) : openWifiConfig(slot.role)
                        }
                        className={`px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 ${
                          isEditingWifi
                            ? 'border-emerald-500 bg-emerald-50 text-emerald-800'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <Wifi className="w-3.5 h-3.5" /> Wi-Fi
                      </button>
                      {info && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleTestPrinter(slot.role)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 disabled:opacity-40 inline-flex items-center gap-1.5"
                          >
                            <Printer className="w-3.5 h-3.5" /> Test
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleUnpairPrinter(slot.role)}
                            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-red-600 hover:border-red-200"
                            title="Disconnect printer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>

                    {isEditingWifi && (
                      <div className="pt-3 border-t border-slate-200 space-y-2.5 text-xs">
                        <div className="grid grid-cols-[1fr_84px] gap-2">
                          <label className="block">
                            <span className="block text-[11px] font-medium text-slate-600 mb-1">
                              Printer Wi-Fi IP Address
                            </span>
                            <input
                              value={wifiIp}
                              onChange={(e) => setWifiIp(e.target.value)}
                              placeholder={slot.role === 'kitchen' ? '192.168.1.51' : '192.168.1.50'}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono text-xs focus:outline-none focus:border-emerald-500"
                            />
                          </label>
                          <label className="block">
                            <span className="block text-[11px] font-medium text-slate-600 mb-1">
                              Port
                            </span>
                            <input
                              value={wifiPort}
                              onChange={(e) => setWifiPort(e.target.value.replace(/[^0-9]/g, ''))}
                              placeholder="9100"
                              inputMode="numeric"
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono text-xs focus:outline-none focus:border-emerald-500"
                            />
                          </label>
                        </div>

                        <label className="block">
                          <span className="block text-[11px] font-medium text-slate-600 mb-1">
                            Wi-Fi Print Mode
                          </span>
                          <select
                            value={wifiMode}
                            onChange={(e) => setWifiMode(e.target.value as WifiPrintMode)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none"
                          >
                            <option value="relay">
                              {isNativeMobileApp()
                                ? 'Direct LAN TCP 9100 (Native App)'
                                : 'Raw TCP 9100 via Local Relay (Recommended)'}
                            </option>
                            <option value="http">Direct HTTP / ePOS Endpoint</option>
                          </select>
                        </label>

                        {(wifiMode === 'http' || !isNativeMobileApp()) && (
                          <label className="block">
                            <span className="block text-[11px] font-medium text-slate-600 mb-1">
                              {wifiMode === 'http' ? 'Printer HTTP URL' : 'Local Relay URL'}
                            </span>
                            <input
                              value={wifiBridgeUrl}
                              onChange={(e) => setWifiBridgeUrl(e.target.value)}
                              placeholder={
                                wifiMode === 'http'
                                  ? `http://${wifiIp || '192.168.1.50'}/print`
                                  : DEFAULT_WIFI_BRIDGE_URL
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono text-[11px] focus:outline-none focus:border-emerald-500"
                            />
                          </label>
                        )}

                        <div className="flex justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setWifiFormRole(null)}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={handleSaveWifiPrinter}
                            className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
                          >
                            Save Wi-Fi
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <p className="text-[11px] text-slate-500 leading-relaxed">
              {isNativeMobileApp() ? (
                <>
                  <strong>Native Android / iOS App:</strong> Configure your Reception &amp; Kitchen Wi-Fi printer IP &amp; port (default <code className="px-1 py-0.5 rounded bg-slate-100 text-slate-800">9100</code>) above to print directly over LAN TCP with no relay required. Unpaired printers use your phone/tablet&apos;s system print dialog.
                </>
              ) : isDesktopApp() ? (
                <>
                  <strong>Business Buddy Desktop App:</strong> Reception &amp; Kitchen Wi-Fi/LAN printers connect directly over TCP port <code className="px-1 py-0.5 rounded bg-slate-100 text-slate-800">9100</code> built-in—no external relay script required. Unpaired printers use your OS printer dialog.
                </>
              ) : (
                <>
                  <strong>USB / Serial:</strong> Chrome or Edge can print silently over WebUSB or Virtual COM port.{' '}
                  <strong>Wi-Fi (LAN Port 9100):</strong> Because web browsers cannot open raw TCP 9100 sockets directly from HTTPS, click <strong>Wi-Fi Relay Script</strong> above and run{' '}
                  <code className="px-1 py-0.5 rounded bg-slate-100 text-slate-800">node bb-wifi-print-relay.cjs</code>{' '}
                  on your POS laptop (or use Direct HTTP if your printer has ePOS/HTTP print enabled). Unreachable printers fall back to the browser print dialog.
                </>
              )}
            </p>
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
                className="w-full max-w-[300px] bg-white rounded-lg border border-slate-200 p-4 font-sans text-slate-900 shadow-sm space-y-1.5 leading-snug"
              >
                <div className="text-center space-y-0.5">
                  <p
                    style={{ fontSize: `${posFontSize + 2}px` }}
                    className="font-bold"
                  >
                    {shopName || 'My Shop'}
                  </p>
                  {billConfig.show_address && address.trim() && (
                    <p style={{ fontSize: `${Math.max(posFontSize - 1, 9)}px` }} className="font-bold text-slate-900">
                      {address.trim()}
                    </p>
                  )}
                  {billConfig.show_phone && phone.trim() && (
                    <p style={{ fontSize: `${Math.max(posFontSize - 1, 9)}px` }} className="font-bold text-slate-900">
                      Mob :{phone.trim()}
                    </p>
                  )}
                </div>

                {billConfig.show_customer_name && (
                  <div className="border-t border-slate-900 pt-1 text-[11px]">
                    Name: Walk-in
                  </div>
                )}

                <div
                  style={{ fontSize: `${Math.max(posFontSize - 1, 9)}px` }}
                  className="border-t border-b border-slate-900 py-1.5 grid grid-cols-2 gap-2"
                >
                  <div>
                    {billConfig.show_date_time && (
                      <p>
                        Date: 30/12/26
                        <br />
                        15:59
                      </p>
                    )}
                    {billConfig.show_cashier && billConfig.cashier_name.trim() && (
                      <p>Cashier: {billConfig.cashier_name}</p>
                    )}
                    {billConfig.show_token_no && (
                      <p className="font-bold">Token No.: 10</p>
                    )}
                  </div>
                  <div>
                    {billConfig.show_order_type && (
                      <p className="font-bold">
                        {dineInEnabled ? 'Dine In: 6' : 'Pickup'}
                      </p>
                    )}
                    {billConfig.show_bill_no && (
                      <p>Bill No.: {generateBillNumber(0).split('-').pop()}</p>
                    )}
                  </div>
                </div>

                <div style={{ fontSize: `${Math.max(posFontSize - 1, 9)}px` }}>
                  <div className="grid grid-cols-[1fr_28px_46px_50px] border-b border-slate-900 pb-1">
                    <span>Item</span>
                    <span className="text-right">Qty.</span>
                    <span className="text-right">Price</span>
                    <span className="text-right">Amount</span>
                  </div>
                  <div className="grid grid-cols-[1fr_28px_46px_50px] py-1.5">
                    <span className="pr-1">Sample Item</span>
                    <span className="text-right">1</span>
                    <span className="text-right">{sampleSubtotal.toFixed(2)}</span>
                    <span className="text-right">{sampleSubtotal.toFixed(2)}</span>
                  </div>
                </div>

                <div
                  style={{ fontSize: `${Math.max(posFontSize - 1, 9)}px` }}
                  className="border-t border-slate-900 pt-1 space-y-0.5"
                >
                  <div className="flex justify-between">
                    <span>{billConfig.show_total_qty ? 'Total Qty: 1' : ''}</span>
                    <span>Sub Total {sampleSubtotal.toFixed(2)}</span>
                  </div>
                  {billConfig.show_tax_discount && previewRate > 0 && (
                    <div className="flex justify-between text-slate-600">
                      <span>Tax ({previewRate}%)</span>
                      <span>{formatMoney(sampleTax, previewShop)}</span>
                    </div>
                  )}
                </div>

                <div className="border-t border-b border-slate-900 py-1.5 text-center font-bold">
                  Grand Total &nbsp;{formatMoney(sampleTotal, previewShop)}
                </div>

                {billConfig.show_customer_notes && (
                  <div
                    style={{ fontSize: `${Math.max(posFontSize - 1, 9)}px` }}
                    className="border-b border-slate-900 pb-1"
                  >
                    <span className="font-bold">Customer Notes:</span> Less spicy
                  </div>
                )}

                <div className="text-center space-y-0.5 pt-0.5">
                  {billConfig.show_gst && gstNumber.trim() && (
                    <p style={{ fontSize: `${Math.max(posFontSize - 1, 9)}px` }} className="font-bold">
                      GSTIN: {gstNumber.trim()}
                    </p>
                  )}
                  {billConfig.show_fssai && fssaiNumber.trim() && (
                    <p style={{ fontSize: `${posFontSize}px` }} className="font-bold">
                      FSSAI NO {fssaiNumber.trim()}
                    </p>
                  )}
                  {billConfig.show_footer_message && billConfig.footer_message.trim() && (
                    <p style={{ fontSize: `${posFontSize}px` }} className="font-bold">
                      {billConfig.footer_message}
                    </p>
                  )}
                  {billConfig.show_footer_message && billConfig.footer_tagline.trim() && (
                    <p style={{ fontSize: `${posFontSize}px` }} className="font-bold">
                      {billConfig.footer_tagline}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {isDesktopApp() && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
                    <Monitor className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-slate-900 text-sm">
                      Desktop App Updates
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Installed version:{' '}
                      <span className="font-mono font-semibold text-slate-700">
                        v{window.businessBuddyDesktop?.appVersion ?? '1.0.0'}
                      </span>
                    </p>
                  </div>
                </div>
                {desktopUpdate?.status === 'update-available' ? (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
                    {desktopUpdate.latestVersion || 'Update ready'}
                  </span>
                ) : desktopUpdate?.status === 'up-to-date' ? (
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-medium">
                    Up to date
                  </span>
                ) : null}
              </div>

              {desktopUpdate?.remote?.release_notes && (
                <p className="text-xs text-slate-600 leading-relaxed">
                  {desktopUpdate.remote.release_notes}
                </p>
              )}

              {desktopUpdateProgress !== null && (
                <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 transition-all duration-150"
                    style={{ width: `${desktopUpdateProgress}%` }}
                  />
                </div>
              )}

              {desktopUpdateMessage && (
                <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                  {desktopUpdateMessage}
                </p>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={desktopUpdateBusy}
                  onClick={() => void checkDesktopUpdateNow()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${desktopUpdateBusy ? 'animate-spin' : ''}`} />
                  Check for Updates
                </button>
                {desktopUpdate?.downloadUrl && (
                  <button
                    type="button"
                    disabled={desktopUpdateBusy}
                    onClick={() => void installDesktopUpdateNow()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {desktopUpdate.status === 'update-available'
                      ? `Update to ${desktopUpdate.latestVersion || 'Latest'}`
                      : 'Re-download Latest'}
                  </button>
                )}
              </div>
            </div>
          )}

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
