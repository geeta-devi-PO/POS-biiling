import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Globe,
  ImagePlus,
  IndianRupee,
  Lock,
  LogIn,
  Mail,
  MapPin,
  Monitor,
  Phone,
  Printer,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Store,
  TabletSmartphone,
  TrendingDown,
  Users,
  UtensilsCrossed,
  WifiOff,
  X,
} from 'lucide-react';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { isDesktopApp } from '@/lib/usb-printer';
import type {
  AppDownload,
  AppDownloadPlatform,
  PublicPlatformStats,
  ShopType,
} from '@/lib/types';
import {
  DEFAULT_APP_DOWNLOADS,
  sanitizeDownloadUrl,
  sortAppDownloads,
} from '@/lib/app-downloads';
import { getShopPreset, SHOP_TYPE_LIST } from '@/lib/shop-presets';
import LegalDialog, { type LegalTab } from '@/components/LegalDialog';
import { PRIVACY_VERSION, TERMS_VERSION } from '@/lib/terms';

const SHOP_TYPE_META: Record<ShopType, { icon: ReactNode; hint: string }> = {
  grocery: { icon: <ShoppingBag className="w-4 h-4" />, hint: 'kg / L / packs' },
  garments: { icon: <Shirt className="w-4 h-4" />, hint: 'S–XXL & 28–40 sizes' },
  restaurant: { icon: <UtensilsCrossed className="w-4 h-4" />, hint: 'Menu & KOT' },
  general: { icon: <Store className="w-4 h-4" />, hint: 'Flexible SKUs' },
};

const GLOBAL_CURRENCIES = ['₹ INR', '$ USD', '€ EUR', '£ GBP', 'د.إ AED', 'S$ SGD'];
const MARKET_ANNUAL_LICENSE_SAVINGS = 18000;
const MARKET_ADDON_ANNUAL_SAVINGS = 7500;
const MARKET_TOTAL_RECURRING_SAVINGS =
  MARKET_ANNUAL_LICENSE_SAVINGS + MARKET_ADDON_ANNUAL_SAVINGS;

const MARKET_SAVINGS_ROWS = [
  {
    feature: 'Cloud POS, Billing & Inventory License',
    market: '₹1,500 / mo (₹18,000 / yr)',
    buddy: '₹0 / yr',
    savings: 'Save ₹18,000 / yr',
  },
  {
    feature: '80mm Thermal POS, KOT & GST Tax Invoices',
    market: '₹3,500 / yr paid module',
    buddy: 'Included (₹0)',
    savings: 'Save ₹3,500 / yr',
  },
  {
    feature: 'Handwritten Bill OCR, Excel & Voice Billing',
    market: '₹4,000 / yr or unavailable',
    buddy: 'Included (₹0)',
    savings: 'Save ₹4,000 / yr',
  },
  {
    feature: 'Offline Billing, Thermal Print & Auto Cloud Sync',
    market: 'Extra desktop-only plan',
    buddy: 'Included (₹0)',
    savings: 'Zero lost sales',
  },
  {
    feature: 'Proprietary POS Hardware Lock-in',
    market: '₹18,000+ dedicated terminal',
    buddy: 'Any Android, iOS or Desktop',
    savings: 'Save ₹18,000+ upfront',
  },
];

const CAPABILITIES = [
  {
    icon: <ShoppingCart className="w-5 h-5" />,
    title: 'Fast Counter & Custom Billing',
    desc: 'Grouped size pickers, percentage discounts, and custom offer pricing with instant 80mm thermal receipts.',
  },
  {
    icon: <FileSpreadsheet className="w-5 h-5" />,
    title: 'Excel & Bill Photo Import',
    desc: 'Upload supplier invoices, spreadsheets, or menu photos to extract items, stock, and profit-margin pricing.',
  },
  {
    icon: <Globe className="w-5 h-5" />,
    title: 'Multi-Currency & Tax Ready',
    desc: 'Operate in INR, USD, EUR, GBP, AED, or SGD with configurable tax rates, GSTIN, and FSSAI details.',
  },
  {
    icon: <BarChart3 className="w-5 h-5" />,
    title: 'Real-Time Analytics & Reports',
    desc: 'Track 14-day revenue trends, top-selling products, cash vs digital splits, and printable day-close reports.',
  },
];

const VERTICALS = [
  {
    id: 'grocery' as ShopType,
    icon: <ShoppingBag className="w-5 h-5" />,
    title: 'Grocery & Supermarkets',
    points: 'Pack & weight units (250 g, 1 kg, 10 kg), low-stock alerts, rapid barcode search.',
  },
  {
    id: 'garments' as ShopType,
    icon: <Shirt className="w-5 h-5" />,
    title: 'Garments & Apparel',
    points: 'Ladies, Gents & Children categories, sub-categories, and S–XXL / 28–40 size matrices.',
  },
  {
    id: 'restaurant' as ShopType,
    icon: <UtensilsCrossed className="w-5 h-5" />,
    title: 'Restaurants & Cafes',
    points: 'Portion sizing, menu photo import, fast counter billing, and FSSAI/GST receipt headers.',
  },
  {
    id: 'general' as ShopType,
    icon: <Store className="w-5 h-5" />,
    title: 'General Retail',
    points: 'Flexible SKUs, custom item billing with offer discounts, and daily register closing.',
  },
];

export default function Auth({ onOpenAdmin }: { onOpenAdmin?: () => void }) {
  const [mode, setMode] = useState<'signin' | 'signup'>(() =>
    typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('mode') === 'signup'
      ? 'signup'
      : 'signin'
  );
  const [signupStep, setSignupStep] = useState<1 | 2>(1);
  const [shopType, setShopType] = useState<ShopType>('grocery');
  const [restaurantName, setRestaurantName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [legalDialog, setLegalDialog] = useState<{ open: boolean; tab: LegalTab }>({
    open: false,
    tab: 'privacy',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rememberDesktop, setRememberDesktop] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [downloads, setDownloads] = useState<AppDownload[]>(DEFAULT_APP_DOWNLOADS);
  const [platformStats, setPlatformStats] = useState<PublicPlatformStats | null>(null);
  const isDesktop = isDesktopApp();
  const [authModalOpen, setAuthModalOpen] = useState(() =>
    typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('mode') === 'signup'
  );
  const [previewImage, setPreviewImage] = useState<{
    src: string;
    alt: string;
    title: string;
  } | null>(null);
  const authDialogRef = useRef<HTMLDialogElement | null>(null);
  const previewDialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const el = previewDialogRef.current;
    if (!el) return;
    if (previewImage && !el.open) {
      el.showModal();
    } else if (!previewImage && el.open) {
      el.close();
    }
  }, [previewImage]);

  useEffect(() => {
    const el = authDialogRef.current;
    if (!el) return;
    if (authModalOpen && !el.open) {
      el.showModal();
    } else if (!authModalOpen && el.open) {
      el.close();
    }
  }, [authModalOpen]);

  useEffect(() => {
    if (!isSupabaseConfigured || isDesktop) return;
    let active = true;
    Promise.all([
      supabase
        .from('app_downloads')
        .select('id, platform, title, subtitle, download_url, version, file_size, release_notes, is_active, sort_order, updated_at')
        .eq('is_active', true)
        .order('sort_order', { ascending: true }),
      supabase.rpc('get_public_platform_stats'),
    ]).then(([dlRes, statsRes]) => {
      if (!active) return;
      if (dlRes.error) {
        console.warn('Could not load app_downloads:', dlRes.error.message);
      } else if (dlRes.data) {
        setDownloads(sortAppDownloads(dlRes.data as AppDownload[]));
      }

      if (statsRes.error) {
        console.warn('Could not load public platform stats:', statsRes.error.message);
      } else if (statsRes.data && Array.isArray(statsRes.data) && statsRes.data.length > 0) {
        const row = statsRes.data[0] as {
          total_clients?: number | string;
          bills_per_day?: number | string;
          total_bills?: number | string;
        };
        setPlatformStats({
          total_clients: Number(row.total_clients) || 0,
          bills_per_day: Number(row.bills_per_day) || 0,
          total_bills: Number(row.total_bills) || 0,
        });
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const totalClientsCount = platformStats?.total_clients ?? null;
  const billsPerDayCount = platformStats?.bills_per_day ?? null;
  const communitySavingsYear =
    totalClientsCount && totalClientsCount > 0
      ? totalClientsCount * MARKET_TOTAL_RECURRING_SAVINGS
      : MARKET_TOTAL_RECURRING_SAVINGS;

  const formId = useId();
  const preset = getShopPreset(shopType);

  function validateStepOne(): string | null {
    if (!restaurantName.trim()) return 'Please enter your shop or business name.';
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      return 'Please enter a valid email address.';
    }
    const digits = phone.trim().replace(/\D/g, '');
    if (digits.length < 7) return 'Please enter a valid mobile number (at least 7 digits).';
    if (!address.trim()) return 'Please enter your shop address.';
    return null;
  }

  function handleNextStep() {
    const stepErr = validateStepOne();
    if (stepErr) {
      setError(stepErr);
      return;
    }
    setError(null);
    setSignupStep(2);
  }

  const passwordScore = (() => {
    if (!password) return 0;
    let pts = 0;
    if (password.length >= 6) pts += 1;
    if (password.length >= 8 && /[0-9]/.test(password)) pts += 1;
    if (/[A-Z]/.test(password) || /[^a-zA-Z0-9]/.test(password)) pts += 1;
    return pts;
  })();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setNotice(null);

    if (mode === 'signup' && signupStep === 1) {
      handleNextStep();
      return;
    }

    const trimmedEmail = email.trim();
    if (mode === 'signup') {
      const stepErr = validateStepOne();
      if (stepErr) {
        setSignupStep(1);
        setError(stepErr);
        return;
      }
      const cleanName = restaurantName.trim();
      const cleanPhone = phone.trim();
      const cleanAddress = address.trim();

      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      if (!acceptedTerms) {
        setError(
          'Please review the Privacy Policy (DPDP Notice) and accept the Terms & Conditions to register.'
        );
        return;
      }

      const acceptedAt = new Date().toISOString();
      setBusy(true);
      try {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            data: {
              shop_name: cleanName,
              shop_type: shopType,
              phone: cleanPhone,
              address: cleanAddress,
              terms_accepted: true,
              terms_version: TERMS_VERSION,
              privacy_version: PRIVACY_VERSION,
              terms_accepted_at: acceptedAt,
              consent_details: {
                framework: 'India DPDP Act 2023 & DPDP Rules 2025',
                terms_version: TERMS_VERSION,
                privacy_version: PRIVACY_VERSION,
                dpdp_notice_acknowledged: true,
                purpose_limitation_acknowledged: true,
                accepted_at: acceptedAt,
                source: 'web_registration',
                shop_name: cleanName,
                shop_type: shopType,
                phone: cleanPhone,
                user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : null,
              },
            },
          },
        });
        if (signUpError) throw signUpError;
        if (data.user && data.user.identities && data.user.identities.length === 0) {
          setError('An account with this email already exists. Try signing in instead.');
        } else {
          if (isDesktop && rememberDesktop && data.session) {
            await window.businessBuddyDesktop?.saveCredentials?.({
              email: trimmedEmail,
              password,
            });
          }
          if (!data.session) {
            setNotice(
              'Account created! Please check your email to confirm your account before signing in.'
            );
          }
        }
      } catch (err) {
        const msg =
          err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
            ? err.message
            : 'Could not create your account. Please check your details and try again.';
        setError(msg);
      } finally {
        setBusy(false);
      }
      return;
    }

    setBusy(true);
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });
      if (signInError) throw signInError;
      if (isDesktop) {
        if (rememberDesktop) {
          await window.businessBuddyDesktop?.saveCredentials?.({
            email: trimmedEmail,
            password,
          });
        } else {
          await window.businessBuddyDesktop?.clearCredentials?.();
        }
      }
      const renderAuthCard = (showCloseButton: boolean) => (
    <div id={formId} className="bg-white text-slate-900 rounded-2xl border border-slate-200/80 shadow-2xl shadow-black/30 overflow-hidden max-h-[90vh] flex flex-col">
      {/* Mode Tabs + Optional Close */}
      <div className="flex items-center gap-2 p-1.5 bg-slate-100 border-b border-slate-200">
        <div className="grid grid-cols-2 flex-1 gap-1">
          <button
            type="button"
            onClick={() => switchMode('signin')}
            className={`py-2.5 rounded-xl text-xs font-semibold transition-all ${mode === 'signin'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-500 hover:text-slate-900'
              }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => switchMode('signup')}
            className={`py-2.5 rounded-xl text-xs font-semibold transition-all inline-flex items-center justify-center gap-1.5 ${mode === 'signup'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-500 hover:text-slate-900'
              }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
            Create Account
          </button>
        </div>
        {showCloseButton && (
          <button
            type="button"
            onClick={() => setAuthModalOpen(false)}
            aria-label="Close sign in dialog"
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-white transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {mode === 'signup'
                ? signupStep === 1
                  ? 'Set up your storefront'
                  : 'Secure your account'
                : 'Welcome back'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {mode === 'signup'
                ? signupStep === 1
                  ? 'Step 1 of 2 — Business category & contact info'
                  : 'Step 2 of 2 — Create password & review DPDP consent'
                : 'Sign in to access your counter, stock, and reports'}
            </p>
          </div>
          {mode === 'signup' && (
            <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold shrink-0">
              Free setup
            </span>
          )}
        </div>

        {mode === 'signup' && (
          <nav aria-label="Registration steps" className="grid grid-cols-2 gap-2">
            <button
              type="button"
              aria-current={signupStep === 1 ? 'step' : undefined}
              onClick={() => {
                setSignupStep(1);
                setError(null);
              }}
              className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-left transition-colors ${signupStep === 1
                ? 'border-emerald-500 bg-emerald-50/70 text-emerald-950'
                : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300'
                }`}
            >
              <span
                className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${signupStep === 1
                  ? 'bg-emerald-600 text-white'
                  : 'bg-emerald-100 text-emerald-700'
                  }`}
              >
                {signupStep === 2 ? '✓' : '1'}
              </span>
              <span className="text-[11px] font-semibold truncate">Shop Details</span>
            </button>

            <button
              type="button"
              aria-current={signupStep === 2 ? 'step' : undefined}
              onClick={() => {
                if (signupStep === 1) handleNextStep();
              }}
              className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-left transition-colors ${signupStep === 2
                ? 'border-emerald-500 bg-emerald-50/70 text-emerald-950'
                : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300'
                }`}
            >
              <span
                className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${signupStep === 2
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-200 text-slate-600'
                  }`}
              >
                2
              </span>
              <span className="text-[11px] font-semibold truncate">Password &amp; Consent</span>
            </button>
          </nav>
        )}

        {mode === 'signup' && signupStep === 1 && (
          <>
            <div>
              <span className="block text-xs font-medium text-slate-600 mb-1.5">
                Choose your business type
              </span>
              <div className="grid grid-cols-2 gap-2">
                {SHOP_TYPE_LIST.map((t) => {
                  const meta = SHOP_TYPE_META[t.id];
                  const active = shopType === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setShopType(t.id)}
                      className={`p-2.5 rounded-xl border text-left transition-all flex items-start gap-2.5 ${active
                        ? 'border-emerald-600 bg-slate-900 text-white shadow-sm'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50/60'
                        }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${active
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-slate-100 text-slate-600'
                          }`}
                      >
                        {meta.icon}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold leading-tight truncate">
                          {t.label}
                        </span>
                        <span
                          className={`block text-[10px] mt-0.5 truncate ${active ? 'text-emerald-300' : 'text-slate-400'
                            }`}
                        >
                          {meta.hint}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label
                htmlFor="shop-name"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                {preset.nameLabel}
              </label>
              <div className="relative">
                <Store className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="shop-name"
                  name="organization"
                  type="text"
                  autoComplete="organization"
                  enterKeyHint="next"
                  required
                  value={restaurantName}
                  onChange={(e) => {
                    setRestaurantName(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder={preset.namePlaceholder}
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Email ID
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-email"
                    name="email"
                    type="email"
                    autoComplete="username"
                    spellCheck={false}
                    enterKeyHint="next"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="you@company.com"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="auth-phone"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Mobile number
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-phone"
                    name="tel"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    enterKeyHint="next"
                    required
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="+91 98765 43210"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  />
                </div>
              </div>
            </div>

            <div>
              <label
                htmlFor="auth-address"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Shop Address
              </label>
              <div className="relative">
                <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                <textarea
                  id="auth-address"
                  name="street-address"
                  rows={2}
                  autoComplete="street-address"
                  enterKeyHint="next"
                  required
                  value={address}
                  onChange={(e) => {
                    setAddress(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="Shop no., street, city, state"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
              </div>
            </div>
          </>
        )}

        {mode === 'signin' && (
          <div>
            <label
              htmlFor="auth-email"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Email ID
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="auth-email"
                name="email"
                type="email"
                autoComplete="username"
                spellCheck={false}
                enterKeyHint="next"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="you@company.com"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
            </div>
          </div>
        )}

        {(mode === 'signin' || signupStep === 2) && (
          <>
            {mode === 'signup' && (
              <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 truncate">
                    {restaurantName.trim()}{' '}
                    <span className="font-normal text-slate-500">· {preset.label}</span>
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {email.trim()} · {phone.trim()}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSignupStep(1);
                    setError(null);
                  }}
                  className="inline-flex items-center gap-1 text-emerald-700 font-semibold hover:text-emerald-800 shrink-0"
                >
                  <ArrowLeft className="w-3 h-3" /> Edit
                </button>
              </div>
            )}

            <div>
              <label
                htmlFor="auth-password"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  enterKeyHint={mode === 'signup' ? 'next' : 'done'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="At least 6 characters"
                  className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
              {mode === 'signup' && password.length > 0 && (
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="flex-1 grid grid-cols-3 gap-1 h-1">
                    {[1, 2, 3].map((lvl) => (
                      <span
                        key={lvl}
                        className={`rounded-full transition-colors ${passwordScore >= lvl
                          ? passwordScore === 3
                            ? 'bg-emerald-500'
                            : passwordScore === 2
                              ? 'bg-amber-400'
                              : 'bg-red-400'
                          : 'bg-slate-200'
                          }`}
                      />
                    ))}
                  </div>
                  <span className="text-[10px] font-medium text-slate-500">
                    {passwordScore === 3
                      ? 'Strong'
                      : passwordScore === 2
                        ? 'Fair'
                        : 'Too short / basic'}
                  </span>
                </div>
              )}
            </div>

            {renderDesktopRememberOption()}
          </>
        )}

        {mode === 'signup' && signupStep === 2 && (
          <>
            <div>
              <label
                htmlFor="auth-confirm-password"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Re-enter password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-confirm-password"
                  name="confirm-password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  enterKeyHint="done"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="Re-enter your password"
                  className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((v) => !v)}
                  aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
              {confirmPassword.length > 0 && (
                <p
                  className={`text-[11px] mt-1 font-medium ${password === confirmPassword ? 'text-emerald-600' : 'text-red-500'
                    }`}
                >
                  {password === confirmPassword
                    ? '✓ Passwords match'
                    : 'Passwords do not match yet'}
                </p>
              )}
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-slate-700">
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="w-3 h-3 text-emerald-600" />
                  DPDP Act &amp; Rules 2025 Notice
                </span>
                <span className="text-slate-400">v{PRIVACY_VERSION}</span>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                We collect your shop profile strictly for POS tenant setup, invoicing, and
                verification—never sold or repurposed. Withdrawable anytime in Settings.
              </p>
              <div className="flex items-start gap-2.5 pt-1">
                <input
                  id="auth-accept-terms"
                  name="accept_terms"
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => {
                    setAcceptedTerms(e.target.checked);
                    if (error) setError(null);
                  }}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-emerald-600 shrink-0 cursor-pointer"
                />
                <label
                  htmlFor="auth-accept-terms"
                  className="text-xs text-slate-600 leading-relaxed cursor-pointer"
                >
                  I confirm I am 18+ and consent to the{' '}
                  <button
                    type="button"
                    onClick={() => openLegal('privacy')}
                    className="font-semibold text-emerald-700 underline underline-offset-2 hover:text-emerald-800"
                  >
                    Privacy Policy &amp; DPDP Notice
                  </button>{' '}
                  and agree to the{' '}
                  <button
                    type="button"
                    onClick={() => openLegal('terms')}
                    className="font-semibold text-emerald-700 underline underline-offset-2 hover:text-emerald-800"
                  >
                    Terms &amp; Conditions
                  </button>
                  .
                </label>
              </div>
            </div>
          </>
        )}

        {error && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-600 text-xs"
          >
            {error}
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs"
          >
            {notice}
          </div>
        )}

        {mode === 'signup' && signupStep === 1 ? (
          <button
            type="button"
            onClick={handleNextStep}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-slate-900 to-emerald-950 text-white text-sm font-semibold hover:from-slate-800 hover:to-emerald-900 transition-all inline-flex items-center justify-center gap-2 shadow-sm"
          >
            <span>Continue to Security</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        ) : (
          <div className={mode === 'signup' ? 'flex gap-2.5' : ''}>
            {mode === 'signup' && (
              <button
                type="button"
                onClick={() => {
                  setSignupStep(1);
                  setError(null);
                }}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5"
              >
                <ArrowLeft className="w-4 h-4" /> Back
              </button>
            )}
            <button
              type="submit"
              disabled={busy}
              className="flex-1 w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-700 text-white text-sm font-semibold hover:from-emerald-700 hover:to-emerald-800 disabled:opacity-50 transition-all inline-flex items-center justify-center gap-2 shadow-sm"
            >
              <span>
                {busy
                  ? 'Please wait...'
                  : mode === 'signup'
                    ? 'Launch My Shop Account'
                    : 'Sign In'}
              </span>
              {!busy && <ArrowRight className="w-4 h-4" />}
            </button>
          </div>
        )}

        <p className="text-center text-[11px] text-slate-500 pt-1">
          {mode === 'signin' ? (
            <>
              New to Business Buddy?{' '}
              <button
                type="button"
                onClick={() => switchMode('signup')}
                className="font-semibold text-emerald-700 hover:text-emerald-800 hover:underline"
              >
                Create a shop account
              </button>
            </>
          ) : (
            <>
              Already registered?{' '}
              <button
                type="button"
                onClick={() => switchMode('signin')}
                className="font-semibold text-emerald-700 hover:text-emerald-800 hover:underline"
              >
                Sign in instead
              </button>
            </>
          )}
        </p>
      </form>
    </div>
  );

  if (isDesktop) {
        if (rememberDesktop) {
          await window.businessBuddyDesktop?.saveCredentials?.({
            email: trimmedEmail,
            password,
          });
        } else {
          await window.businessBuddyDesktop?.clearCredentials?.();
        }
      }
    } catch (err) {
      const msg =
        err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
          ? err.message
          : 'Could not sign you in. Please check your details and try again.';
      setError(msg);
    } finally {
      setBusy(false);
    }
  }

  function switchMode(next: 'signin' | 'signup') {
    setMode(next);
    setSignupStep(1);
    setConfirmPassword('');
    setAcceptedTerms(false);
    setShowPassword(false);
    setShowConfirmPassword(false);
    setError(null);
    setNotice(null);
  }

  function openAuthModal(nextMode: 'signin' | 'signup') {
    switchMode(nextMode);
    setAuthModalOpen(true);
  }

  function openLegal(tab: LegalTab) {
    setLegalDialog({ open: true, tab });
  }

  function selectVertical(type: ShopType) {
    setShopType(type);
    openAuthModal('signup');
  }

  const renderDesktopRememberOption = () =>
    isDesktop && mode === 'signin' ? (
      <label className="flex items-center gap-2.5 text-xs text-slate-600 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={rememberDesktop}
          onChange={(e) => setRememberDesktop(e.target.checked)}
          className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
        />
        <span>Keep me signed in on this computer</span>
      </label>
    ) : null;

  const renderAuthCard = (showCloseButton: boolean) => (
    <div id={formId} className="bg-white text-slate-900 rounded-2xl border border-slate-200/80 shadow-2xl shadow-black/30 overflow-hidden max-h-[90vh] flex flex-col">
      {/* Mode Tabs + Optional Close */}
      <div className="flex items-center gap-2 p-1.5 bg-slate-100 border-b border-slate-200">
        <div className="grid grid-cols-2 flex-1 gap-1">
          <button
            type="button"
            onClick={() => switchMode('signin')}
            className={`py-2.5 rounded-xl text-xs font-semibold transition-all ${mode === 'signin'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-500 hover:text-slate-900'
              }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => switchMode('signup')}
            className={`py-2.5 rounded-xl text-xs font-semibold transition-all inline-flex items-center justify-center gap-1.5 ${mode === 'signup'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-500 hover:text-slate-900'
              }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
            Create Account
          </button>
        </div>
        {showCloseButton && (
          <button
            type="button"
            onClick={() => setAuthModalOpen(false)}
            aria-label="Close sign in dialog"
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-white transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {mode === 'signup'
                ? signupStep === 1
                  ? 'Set up your storefront'
                  : 'Secure your account'
                : 'Welcome back'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {mode === 'signup'
                ? signupStep === 1
                  ? 'Step 1 of 2 — Business category & contact info'
                  : 'Step 2 of 2 — Create password & review DPDP consent'
                : 'Sign in to access your counter, stock, and reports'}
            </p>
          </div>
          {mode === 'signup' && (
            <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold shrink-0">
              Free setup
            </span>
          )}
        </div>

        {mode === 'signup' && (
          <nav aria-label="Registration steps" className="grid grid-cols-2 gap-2">
            <button
              type="button"
              aria-current={signupStep === 1 ? 'step' : undefined}
              onClick={() => {
                setSignupStep(1);
                setError(null);
              }}
              className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-left transition-colors ${signupStep === 1
                ? 'border-emerald-500 bg-emerald-50/70 text-emerald-950'
                : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300'
                }`}
            >
              <span
                className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${signupStep === 1
                  ? 'bg-emerald-600 text-white'
                  : 'bg-emerald-100 text-emerald-700'
                  }`}
              >
                {signupStep === 2 ? '✓' : '1'}
              </span>
              <span className="text-[11px] font-semibold truncate">Shop Details</span>
            </button>

            <button
              type="button"
              aria-current={signupStep === 2 ? 'step' : undefined}
              onClick={() => {
                if (signupStep === 1) handleNextStep();
              }}
              className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-left transition-colors ${signupStep === 2
                ? 'border-emerald-500 bg-emerald-50/70 text-emerald-950'
                : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300'
                }`}
            >
              <span
                className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${signupStep === 2
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-200 text-slate-600'
                  }`}
              >
                2
              </span>
              <span className="text-[11px] font-semibold truncate">Password &amp; Consent</span>
            </button>
          </nav>
        )}

        {mode === 'signup' && signupStep === 1 && (
          <>
            <div>
              <span className="block text-xs font-medium text-slate-600 mb-1.5">
                Choose your business type
              </span>
              <div className="grid grid-cols-2 gap-2">
                {SHOP_TYPE_LIST.map((t) => {
                  const meta = SHOP_TYPE_META[t.id];
                  const active = shopType === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setShopType(t.id)}
                      className={`p-2.5 rounded-xl border text-left transition-all flex items-start gap-2.5 ${active
                        ? 'border-emerald-600 bg-slate-900 text-white shadow-sm'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50/60'
                        }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${active
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-slate-100 text-slate-600'
                          }`}
                      >
                        {meta.icon}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold leading-tight truncate">
                          {t.label}
                        </span>
                        <span
                          className={`block text-[10px] mt-0.5 truncate ${active ? 'text-emerald-300' : 'text-slate-400'
                            }`}
                        >
                          {meta.hint}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label
                htmlFor="shop-name"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                {preset.nameLabel}
              </label>
              <div className="relative">
                <Store className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="shop-name"
                  name="organization"
                  type="text"
                  autoComplete="organization"
                  enterKeyHint="next"
                  required
                  value={restaurantName}
                  onChange={(e) => {
                    setRestaurantName(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder={preset.namePlaceholder}
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Email ID
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-email"
                    name="email"
                    type="email"
                    autoComplete="username"
                    spellCheck={false}
                    enterKeyHint="next"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="you@company.com"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="auth-phone"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Mobile number
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-phone"
                    name="tel"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    enterKeyHint="next"
                    required
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="+91 98765 43210"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  />
                </div>
              </div>
            </div>

            <div>
              <label
                htmlFor="auth-address"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Shop Address
              </label>
              <div className="relative">
                <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                <textarea
                  id="auth-address"
                  name="street-address"
                  rows={2}
                  autoComplete="street-address"
                  enterKeyHint="next"
                  required
                  value={address}
                  onChange={(e) => {
                    setAddress(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="Shop no., street, city, state"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
              </div>
            </div>
          </>
        )}

        {mode === 'signin' && (
          <div>
            <label
              htmlFor="auth-email"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Email ID
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="auth-email"
                name="email"
                type="email"
                autoComplete="username"
                spellCheck={false}
                enterKeyHint="next"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="you@company.com"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
            </div>
          </div>
        )}

        {(mode === 'signin' || signupStep === 2) && (
          <>
            {mode === 'signup' && (
              <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 truncate">
                    {restaurantName.trim()}{' '}
                    <span className="font-normal text-slate-500">· {preset.label}</span>
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {email.trim()} · {phone.trim()}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSignupStep(1);
                    setError(null);
                  }}
                  className="inline-flex items-center gap-1 text-emerald-700 font-semibold hover:text-emerald-800 shrink-0"
                >
                  <ArrowLeft className="w-3 h-3" /> Edit
                </button>
              </div>
            )}

            <div>
              <label
                htmlFor="auth-password"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  enterKeyHint={mode === 'signup' ? 'next' : 'done'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="At least 6 characters"
                  className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
              {mode === 'signup' && password.length > 0 && (
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="flex-1 grid grid-cols-3 gap-1 h-1">
                    {[1, 2, 3].map((lvl) => (
                      <span
                        key={lvl}
                        className={`rounded-full transition-colors ${passwordScore >= lvl
                          ? passwordScore === 3
                            ? 'bg-emerald-500'
                            : passwordScore === 2
                              ? 'bg-amber-400'
                              : 'bg-red-400'
                          : 'bg-slate-200'
                          }`}
                      />
                    ))}
                  </div>
                  <span className="text-[10px] font-medium text-slate-500">
                    {passwordScore === 3
                      ? 'Strong'
                      : passwordScore === 2
                        ? 'Fair'
                        : 'Too short / basic'}
                  </span>
                </div>
              )}
            </div>

            {renderDesktopRememberOption()}
          </>
        )}

        {mode === 'signup' && signupStep === 2 && (
          <>
            <div>
              <label
                htmlFor="auth-confirm-password"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Re-enter password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-confirm-password"
                  name="confirm-password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  enterKeyHint="done"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="Re-enter your password"
                  className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((v) => !v)}
                  aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
              {confirmPassword.length > 0 && (
                <p
                  className={`text-[11px] mt-1 font-medium ${password === confirmPassword ? 'text-emerald-600' : 'text-red-500'
                    }`}
                >
                  {password === confirmPassword
                    ? '✓ Passwords match'
                    : 'Passwords do not match yet'}
                </p>
              )}
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-slate-700">
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="w-3 h-3 text-emerald-600" />
                  DPDP Act &amp; Rules 2025 Notice
                </span>
                <span className="text-slate-400">v{PRIVACY_VERSION}</span>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                We collect your shop profile strictly for POS tenant setup, invoicing, and
                verification—never sold or repurposed. Withdrawable anytime in Settings.
              </p>
              <div className="flex items-start gap-2.5 pt-1">
                <input
                  id="auth-accept-terms"
                  name="accept_terms"
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => {
                    setAcceptedTerms(e.target.checked);
                    if (error) setError(null);
                  }}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-emerald-600 shrink-0 cursor-pointer"
                />
                <label
                  htmlFor="auth-accept-terms"
                  className="text-xs text-slate-600 leading-relaxed cursor-pointer"
                >
                  I confirm I am 18+ and consent to the{' '}
                  <button
                    type="button"
                    onClick={() => openLegal('privacy')}
                    className="font-semibold text-emerald-700 underline underline-offset-2 hover:text-emerald-800"
                  >
                    Privacy Policy &amp; DPDP Notice
                  </button>{' '}
                  and agree to the{' '}
                  <button
                    type="button"
                    onClick={() => openLegal('terms')}
                    className="font-semibold text-emerald-700 underline underline-offset-2 hover:text-emerald-800"
                  >
                    Terms &amp; Conditions
                  </button>
                  .
                </label>
              </div>
            </div>
          </>
        )}

        {error && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-600 text-xs"
          >
            {error}
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs"
          >
            {notice}
          </div>
        )}

        {mode === 'signup' && signupStep === 1 ? (
          <button
            type="button"
            onClick={handleNextStep}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-slate-900 to-emerald-950 text-white text-sm font-semibold hover:from-slate-800 hover:to-emerald-900 transition-all inline-flex items-center justify-center gap-2 shadow-sm"
          >
            <span>Continue to Security</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        ) : (
          <div className={mode === 'signup' ? 'flex gap-2.5' : ''}>
            {mode === 'signup' && (
              <button
                type="button"
                onClick={() => {
                  setSignupStep(1);
                  setError(null);
                }}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5"
              >
                <ArrowLeft className="w-4 h-4" /> Back
              </button>
            )}
            <button
              type="submit"
              disabled={busy}
              className="flex-1 w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-700 text-white text-sm font-semibold hover:from-emerald-700 hover:to-emerald-800 disabled:opacity-50 transition-all inline-flex items-center justify-center gap-2 shadow-sm"
            >
              <span>
                {busy
                  ? 'Please wait...'
                  : mode === 'signup'
                    ? 'Launch My Shop Account'
                    : 'Sign In'}
              </span>
              {!busy && <ArrowRight className="w-4 h-4" />}
            </button>
          </div>
        )}

        <p className="text-center text-[11px] text-slate-500 pt-1">
          {mode === 'signin' ? (
            <>
              New to Business Buddy?{' '}
              <button
                type="button"
                onClick={() => switchMode('signup')}
                className="font-semibold text-emerald-700 hover:text-emerald-800 hover:underline"
              >
                Create a shop account
              </button>
            </>
          ) : (
            <>
              Already registered?{' '}
              <button
                type="button"
                onClick={() => switchMode('signin')}
                className="font-semibold text-emerald-700 hover:text-emerald-800 hover:underline"
              >
                Sign in instead
              </button>
            </>
          )}
        </p>
      </form>
    </div>
  );

  if (isDesktop) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 text-white flex flex-col justify-between p-4 sm:p-6">
        <div className="flex-1 flex flex-col items-center justify-center">
          <div className="w-full max-w-md space-y-5">
            <div className="flex items-center justify-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-500 flex items-center justify-center shadow-lg shadow-emerald-500/25">
                <Store className="w-6 h-6 text-slate-950" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-lg font-semibold tracking-tight text-white">
                    Business Buddy
                  </h1>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/10 text-emerald-300 font-medium">
                    Desktop POS
                  </span>
                </div>
                <p className="text-xs text-slate-300">
                  Sign in once — stays signed in every time you open the app
                </p>
              </div>
            </div>

            {renderAuthCard(false)}
          </div>
        </div>

        <footer className="max-w-7xl w-full mx-auto pt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
          <span>&copy; 2026 BB.com &mdash; All rights reserved by BB.com since 2026.</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => openLegal('privacy')}
              className="hover:text-white transition-colors"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => openLegal('terms')}
              className="hover:text-white transition-colors"
            >
              Terms &amp; Conditions
            </button>
            {onOpenAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="inline-flex items-center gap-1 hover:text-white transition-colors"
              >
                <ShieldCheck className="w-3.5 h-3.5" /> Admin Portal
              </button>
            )}
          </div>
        </footer>

        <LegalDialog
          open={legalDialog.open}
          initialTab={legalDialog.tab}
          showAcceptButton={mode === 'signup'}
          onClose={() => setLegalDialog((prev) => ({ ...prev, open: false }))}
          onAcceptAll={() => {
            setAcceptedTerms(true);
            if (error) setError(null);
          }}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Global Navigation + Animated Hero Banner */}
      <div className="relative overflow-hidden bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 text-white">
        {/* Animated Aurora Orbs & Subtle Architectural Grid */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <div
            className="animate-bb-aurora absolute -top-24 -left-16 w-[420px] h-[420px] rounded-full opacity-30 blur-3xl"
            style={{ background: 'radial-gradient(circle, rgba(16,185,129,0.55), transparent 70%)' }}
          />
          <div
            className="animate-bb-aurora-reverse absolute -top-12 right-0 w-[380px] h-[380px] rounded-full opacity-25 blur-3xl"
            style={{ background: 'radial-gradient(circle, rgba(56,189,248,0.48), transparent 70%)' }}
          />
          <div
            className="animate-bb-aurora absolute bottom-0 left-1/3 w-[340px] h-[340px] rounded-full opacity-20 blur-3xl"
            style={{ background: 'radial-gradient(circle, rgba(52,211,153,0.4), transparent 70%)' }}
          />
          <div
            className="absolute inset-0 opacity-[0.06]"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(255,255,255,0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.45) 1px, transparent 1px)',
              backgroundSize: '44px 44px',
            }}
          />
        </div>

        <header className="relative z-10 border-b border-white/10 backdrop-blur-sm">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-500 flex items-center justify-center shadow-lg shadow-emerald-500/20">
                <Store className="w-5 h-5 text-slate-950" />
              </div>
              <div>
                <span className="font-semibold tracking-tight text-white">Business Buddy</span>
                <span className="hidden sm:inline-block ml-2 text-[11px] px-2 py-0.5 rounded-full bg-white/10 text-emerald-300 font-medium">
                  by BB.com
                </span>
              </div>
            </div>

            <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6 text-xs font-medium text-slate-300">
              <a href="#savings" className="hover:text-white transition-colors">
                Savings &amp; Reach
              </a>
              <a href="#capabilities" className="hover:text-white transition-colors">
                Capabilities
              </a>
              <a href="#industries" className="hover:text-white transition-colors">
                Industries
              </a>
              <a href="#downloads" className="inline-flex items-center gap-1 hover:text-white transition-colors">
                <Download className="w-3.5 h-3.5 text-emerald-400" />
                Downloads
              </a>
              <a href="#faq" className="hover:text-white transition-colors">
                FAQ
              </a>
              {onOpenAdmin && (
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white transition-colors"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> Admin Portal
                </button>
              )}
            </nav>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openAuthModal('signin')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-semibold text-slate-950 transition-colors shadow-sm"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign In
              </button>
              <button
                type="button"
                onClick={() => openAuthModal('signup')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-medium text-white transition-colors"
              >
                Create Account
              </button>
            </div>
          </div>
        </header>

        <section className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_440px] gap-10 lg:gap-12 items-center">
            {/* Left Animated Banner Copy & Live Aggregate Stats */}
            <div className="space-y-6">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-medium backdrop-blur-sm">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
                </span>
                <Globe className="w-3.5 h-3.5" />
                <span>Global Cloud POS &amp; Inventory Platform</span>
              </div>

              <h1 className="text-3xl sm:text-5xl lg:text-[54px] font-semibold tracking-tight leading-[1.08] text-white">
                Cloud{' '}
                <span className="animate-bb-shimmer text-transparent bg-clip-text bg-gradient-to-r from-emerald-300 via-teal-200 to-sky-300">
                  POS, Billing &amp; Inventory
                </span>{' '}
                for modern commerce.
              </h1>

              <p className="text-base sm:text-lg text-slate-300 max-w-2xl leading-relaxed">
                Power retail POS counters, supermarkets, garment stores, and restaurants from one
                cloud workspace—with fast GST billing, offline receipt &amp; KOT printing, automatic
                cloud sync, voice custom bills, and handwritten bill OCR.
              </p>

              {/* Supported Currencies Strip */}
              <div className="flex flex-wrap items-center gap-2">
                {GLOBAL_CURRENCIES.map((cur) => (
                  <span
                    key={cur}
                    className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 hover:border-emerald-400/40 hover:bg-white/10 text-xs font-medium text-slate-200 transition-colors"
                  >
                    {cur}
                  </span>
                ))}
              </div>

              {/* Live Aggregate Platform Stats Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-2xl">
                <div className="rounded-2xl bg-emerald-500/10 border border-emerald-400/25 hover:border-emerald-400/50 px-4 py-3.5 backdrop-blur-md transition-all hover:-translate-y-0.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-300">
                    <Users className="w-3.5 h-3.5" />
                    <span>Total Clients Till Now</span>
                  </div>
                  <p className="text-xl sm:text-2xl font-semibold text-white mt-1 tabular-nums">
                    {totalClientsCount !== null ? totalClientsCount.toLocaleString('en-IN') : '—'}
                  </p>
                  <p className="text-[11px] text-slate-300/80 mt-0.5">
                    Active storefronts onboarded
                  </p>
                </div>
                <div className="rounded-2xl bg-sky-500/10 border border-sky-400/25 hover:border-sky-400/50 px-4 py-3.5 backdrop-blur-md transition-all hover:-translate-y-0.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-sky-300">
                    <Printer className="w-3.5 h-3.5" />
                    <span>Total Bills Printed / Day</span>
                  </div>
                  <p className="text-xl sm:text-2xl font-semibold text-white mt-1 tabular-nums">
                    {billsPerDayCount !== null ? billsPerDayCount.toLocaleString('en-IN') : '—'}
                  </p>
                  <p className="text-[11px] text-slate-300/80 mt-0.5">
                    Platform-wide daily aggregate
                  </p>
                </div>
                <div className="rounded-2xl bg-amber-500/10 border border-amber-400/25 hover:border-amber-400/50 px-4 py-3.5 backdrop-blur-md transition-all hover:-translate-y-0.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-amber-300">
                    <TrendingDown className="w-3.5 h-3.5" />
                    <span>Save Over Market Apps</span>
                  </div>
                  <p className="text-xl sm:text-2xl font-semibold text-white mt-1 tabular-nums">
                    ₹{MARKET_TOTAL_RECURRING_SAVINGS.toLocaleString('en-IN')}+/yr
                  </p>
                  <p className="text-[11px] text-slate-300/80 mt-0.5">
                    Per shop vs paid POS plans
                  </p>
                </div>
              </div>

              {/* Showcase Command Preview Cards */}
              <div className="hidden sm:grid grid-cols-3 gap-3 max-w-2xl">
                <div className="rounded-2xl bg-white/5 border border-white/10 hover:border-white/20 p-4 backdrop-blur-sm transition-colors">
                  <div className="flex items-center gap-2 text-emerald-300 text-xs font-medium mb-1.5">
                    <Receipt className="w-4 h-4" /> Smart Billing
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Catalog + Custom Bills with Offer Price &amp; % Discount sync.
                  </p>
                </div>
                <div className="rounded-2xl bg-white/5 border border-white/10 hover:border-white/20 p-4 backdrop-blur-sm transition-colors">
                  <div className="flex items-center gap-2 text-sky-300 text-xs font-medium mb-1.5">
                    <ImagePlus className="w-4 h-4" /> Instant Import
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Extract inventory from supplier bills, Excel sheets, or menus.
                  </p>
                </div>
                <div className="rounded-2xl bg-white/5 border border-white/10 hover:border-white/20 p-4 backdrop-blur-sm transition-colors">
                  <div className="flex items-center gap-2 text-amber-300 text-xs font-medium mb-1.5">
                    <Printer className="w-4 h-4" /> Compliance Ready
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    80mm receipts with GSTIN, FSSAI, tax rates, and day-close logs.
                  </p>
                </div>
              </div>

              <div className="hidden sm:flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" /> Works offline &amp; auto-syncs DB
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" /> Isolated per-shop tenant
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" /> Works on desktop &amp; mobile
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" /> Zero hardware lock-in
                </span>
              </div>
            </div>

            {/* Right Column: Cool Animated Live POS & Dual-Printer Showcase Card */}
            <div className="relative mx-auto w-full max-w-md lg:max-w-none">
              {/* Outer Ambient Glow */}
              <div
                aria-hidden="true"
                className="absolute -inset-4 rounded-3xl bg-gradient-to-tr from-emerald-500/20 via-sky-500/15 to-amber-500/15 blur-2xl opacity-80"
              />

              {/* Main Levitating Terminal Showcase Card */}
              <div className="animate-bb-float relative rounded-3xl border border-white/15 bg-slate-900/80 backdrop-blur-xl shadow-2xl shadow-black/50 overflow-hidden">
                {/* Animated Laser / Receipt Scan Line */}
                <div
                  aria-hidden="true"
                  className="animate-bb-scan pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-transparent via-emerald-400/15 to-transparent"
                />

                {/* Card Header */}
                <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 bg-white/[0.03]">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center">
                      <Receipt className="w-4 h-4 text-emerald-300" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-white">Live Counter Preview</p>
                      <p className="text-[11px] text-slate-400">USB &amp; Wi-Fi 80mm POS Sync</p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-[10px] font-semibold text-emerald-300">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    LIVE
                  </span>
                </div>

                {/* Simulated Live Ticket Items */}
                <div className="p-5 space-y-3.5">
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className="rounded-xl bg-white/5 border border-white/10 px-3 py-2 flex items-center justify-between">
                      <span className="text-slate-400">Kitchen POS</span>
                      <span className="text-emerald-300 font-semibold">KOT Token #14</span>
                    </div>
                    <div className="rounded-xl bg-white/5 border border-white/10 px-3 py-2 flex items-center justify-between">
                      <span className="text-slate-400">Desk POS</span>
                      <span className="text-sky-300 font-semibold">80mm Ready</span>
                    </div>
                  </div>

                  <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-3.5 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between text-[11px] text-slate-400 pb-1.5 border-b border-white/10">
                      <span>SAMPLE COUNTER TICKET</span>
                      <span className="font-mono text-emerald-300">DINE IN · TABLE 4</span>
                    </div>
                    <div className="flex items-center justify-between text-slate-200">
                      <span>Masala Dosa &times; 2</span>
                      <span className="font-mono">₹180.00</span>
                    </div>
                    <div className="flex items-center justify-between text-slate-200">
                      <span>Cotton Kurta (L) &times; 1</span>
                      <span className="font-mono">₹799.00</span>
                    </div>
                    <div className="flex items-center justify-between text-slate-200">
                      <span>Basmati Rice (5 kg) &times; 1</span>
                      <span className="font-mono">₹460.00</span>
                    </div>
                    <div className="pt-2 border-t border-white/10 flex items-center justify-between">
                      <span className="text-slate-400 font-medium">GST + Offer Applied</span>
                      <span className="text-base font-semibold text-emerald-300 font-mono">
                        ₹1,439.00
                      </span>
                    </div>
                  </div>

                  {/* Animated Feature Chips */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/25 text-[11px] font-medium text-emerald-200">
                      <RefreshCw className="w-3 h-3" /> Offline + Auto DB Sync
                    </span>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-400/25 text-[11px] font-medium text-sky-200">
                      <ImagePlus className="w-3 h-3" /> Handwritten OCR
                    </span>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-400/25 text-[11px] font-medium text-amber-200">
                      <ShieldCheck className="w-3 h-3" /> CA Audit GST
                    </span>
                  </div>
                </div>
              </div>

              {/* Secondary Floating Accent Badge */}
              <div className="animate-bb-float-delayed hidden sm:flex items-center gap-2.5 mt-3 ml-auto w-fit px-4 py-2 rounded-2xl bg-slate-900/90 border border-emerald-400/30 shadow-xl backdrop-blur-md">
                <div className="w-7 h-7 rounded-lg bg-emerald-500/20 text-emerald-300 flex items-center justify-center">
                  <IndianRupee className="w-4 h-4" />
                </div>
                <div className="text-[11px]">
                  <p className="font-semibold text-white">Zero Software Fees</p>
                  <p className="text-slate-400">Save ₹{MARKET_TOTAL_RECURRING_SAVINGS.toLocaleString('en-IN')}+ / yr per outlet</p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Auth Modal Dialog (opened via Sign In / Create Account buttons) */}
      <dialog
        ref={authDialogRef}
        onClose={() => setAuthModalOpen(false)}
        aria-label={mode === 'signup' ? 'Create Shop Account' : 'Sign In'}
        {...({ closedby: 'any' } as Record<string, string>)}
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl backdrop:bg-slate-950/70 backdrop:backdrop-blur-xs"
      >
        {renderAuthCard(true)}
      </dialog>

      {/* Platform Metrics & Market Cost Savings Section */}
      < section id="savings" className="max-w-7xl mx-auto w-full px-4 sm:px-6 pt-12 sm:pt-16" >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-600">
              Verified Platform Scale &amp; Savings
            </p>
            <h2 className="text-2xl sm:text-3xl font-semibold text-slate-900 mt-1">
              Built to save you ₹{MARKET_TOTAL_RECURRING_SAVINGS.toLocaleString('en-IN')}+ every year
            </h2>
          </div>
          <p className="text-xs text-slate-500 max-w-md">
            Live aggregate volume across all Business Buddy storefronts (no individual store metrics disclosed) alongside real cost savings over traditional market POS software.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 flex items-start gap-4">
            <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Total Clients Till Now</p>
              <p className="text-2xl sm:text-3xl font-semibold text-slate-900 mt-0.5 tabular-nums">
                {totalClientsCount !== null ? totalClientsCount.toLocaleString('en-IN') : '—'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Total retail, garment, grocery &amp; restaurant businesses onboarded
              </p>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 flex items-start gap-4">
            <div className="w-11 h-11 rounded-xl bg-sky-50 text-sky-700 border border-sky-200 flex items-center justify-center shrink-0">
              <Printer className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Total Bills Printed / Day</p>
              <p className="text-2xl sm:text-3xl font-semibold text-slate-900 mt-0.5 tabular-nums">
                {billsPerDayCount !== null ? billsPerDayCount.toLocaleString('en-IN') : '—'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Combined daily bills printed across all clients (platform aggregate)
              </p>
            </div>
          </div>

          <div className="bg-gradient-to-br from-slate-900 to-emerald-950 text-white rounded-2xl border border-slate-800 p-5 flex items-start gap-4">
            <div className="w-11 h-11 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 flex items-center justify-center shrink-0">
              <IndianRupee className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-emerald-300">
                {totalClientsCount && totalClientsCount > 1
                  ? 'Total Annual Savings Unlocked'
                  : 'Annual Savings Per Business'}
              </p>
              <p className="text-2xl sm:text-3xl font-semibold text-white mt-0.5 tabular-nums">
                ₹{communitySavingsYear.toLocaleString('en-IN')}+
              </p>
              <p className="text-xs text-slate-300 mt-1">
                {totalClientsCount && totalClientsCount > 1
                  ? `₹${MARKET_TOTAL_RECURRING_SAVINGS.toLocaleString('en-IN')}/yr saved per store across ${totalClientsCount.toLocaleString('en-IN')} clients`
                  : 'Saved every year vs paid POS subscriptions & add-ons'}
              </p>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
          <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="font-semibold text-slate-900 text-sm">
                Why businesses save ₹43,500+ in Year 1 over other POS apps in the market
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Compare typical legacy POS charges (software + KOT/GST modules + hardware lock-in) against Business Buddy.
              </p>
            </div>
            <span className="inline-flex items-center px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold shrink-0">
              Save ₹{MARKET_TOTAL_RECURRING_SAVINGS.toLocaleString('en-IN')}/yr recurring
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 text-xs uppercase tracking-wide">
                  <th className="text-left px-5 py-3 font-semibold">Cost Component</th>
                  <th className="text-left px-5 py-3 font-semibold">Other Market POS Apps</th>
                  <th className="text-left px-5 py-3 font-semibold">Business Buddy</th>
                  <th className="text-right px-5 py-3 font-semibold">Your Savings</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {MARKET_SAVINGS_ROWS.map((row) => (
                  <tr key={row.feature} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3.5 font-medium text-slate-900 text-xs sm:text-sm">
                      {row.feature}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-500">{row.market}</td>
                    <td className="px-5 py-3.5 text-xs font-semibold text-emerald-700">
                      {row.buddy}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold">
                        {row.savings}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section >

      {/* Visual Platform Showcase (2 Featured Banners) */}
      <section id="showcase" className="max-w-7xl mx-auto w-full px-4 sm:px-6 pt-12 sm:pt-16">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-600">
              Platform In Action
            </p>
            <h2 className="text-2xl sm:text-3xl font-semibold text-slate-900 mt-1">
              Designed for real Indian &amp; global counters
            </h2>
          </div>
          <p className="text-xs text-slate-500 max-w-md">
            From daily retail sales dashboards and stock alerts to automatic supplier bill extraction and 80mm thermal receipts—click any visual to zoom.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <button
            type="button"
            onClick={() =>
              setPreviewImage({
                src: '/images/business-buddy-platform-overview.jpg',
                alt: 'Business Buddy all-in-one billing, smart inventory, AI insights, multi-device access, and 80mm thermal printing overview',
                title: 'All-in-One POS, Inventory & Receipt Printing Suite',
              })
            }
            className="text-left group bg-white rounded-2xl border border-slate-200 p-3 shadow-sm hover:shadow-xl hover:border-emerald-300 transition-all duration-300 hover:-translate-y-1"
          >
            <div className="overflow-hidden rounded-xl bg-slate-100">
              <img
                src="/images/business-buddy-platform-overview.jpg"
                alt="Business Buddy all-in-one billing, smart inventory, AI insights, multi-device access, and 80mm thermal printing overview"
                width={1536}
                height={1024}
                loading="lazy"
                decoding="async"
                className="w-full h-auto aspect-[3/2] object-cover group-hover:scale-[1.02] transition-transform duration-500"
              />
            </div>
            <div className="px-2 pt-3 pb-1 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  All-in-One Counter, Inventory &amp; 80mm Thermal Printing
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Low-stock alerts, multi-device sync, and real-time business insights across laptop, tablet &amp; phone.
                </p>
              </div>
              <span className="shrink-0 text-xs font-medium text-emerald-700 group-hover:underline">
                View full
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              setPreviewImage({
                src: '/images/business-buddy-workflow-suite.jpg',
                alt: 'Business Buddy real-time growth dashboard, supplier bill auto-stock extraction, and multi-industry retail workflows',
                title: 'Real-Time Analytics & Automated Stock Updates',
              })
            }
            className="text-left group bg-white rounded-2xl border border-slate-200 p-3 shadow-sm hover:shadow-xl hover:border-emerald-300 transition-all duration-300 hover:-translate-y-1"
          >
            <div className="overflow-hidden rounded-xl bg-slate-100">
              <img
                src="/images/business-buddy-workflow-suite.jpg"
                alt="Business Buddy real-time growth dashboard, supplier bill auto-stock extraction, and multi-industry retail workflows"
                width={1536}
                height={1024}
                loading="lazy"
                decoding="async"
                className="w-full h-auto aspect-[3/2] object-cover group-hover:scale-[1.02] transition-transform duration-500"
              />
            </div>
            <div className="px-2 pt-3 pb-1 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Real-Time Sales Growth &amp; Supplier Bill Stock Extraction
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Upload supplier invoices to update catalog quantities automatically across Grocery, Restaurant &amp; Garment shops.
                </p>
              </div>
              <span className="shrink-0 text-xs font-medium text-emerald-700 group-hover:underline">
                View full
              </span>
            </div>
          </button>
        </div>
      </section>

      {/* Capabilities Section */}
      < section id="capabilities" className="max-w-7xl mx-auto w-full px-4 sm:px-6 py-12 sm:py-16" >
        <div className="max-w-2xl mb-8">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-600">
            Built for Global Commerce
          </p>
          <h2 className="text-2xl sm:text-3xl font-semibold text-slate-900 mt-1">
            Everything your storefront needs from day one
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {CAPABILITIES.map((cap) => (
            <div
              key={cap.title}
              className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 hover:border-slate-300 hover:shadow-sm transition-all"
            >
              <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center">
                {cap.icon}
              </div>
              <h3 className="font-semibold text-slate-900 text-sm">{cap.title}</h3>
              <p className="text-xs text-slate-500 leading-relaxed">{cap.desc}</p>
            </div>
          ))}
        </div>

        {/* Zero-Downtime Offline Billing & Auto-Sync Highlight Banner */}
        <div className="mt-6 rounded-2xl bg-gradient-to-r from-slate-950 via-slate-900 to-emerald-950 text-white border border-slate-800 p-6 sm:p-8 shadow-lg">
          <div className="grid grid-cols-1 lg:grid-cols-[1.1fr_1.4fr] gap-6 items-center">
            <div className="space-y-2.5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300 text-[11px] font-semibold">
                <WifiOff className="w-3.5 h-3.5" />
                <span>Zero-Downtime Counter Guarantee</span>
              </div>
              <h3 className="text-xl sm:text-2xl font-semibold leading-snug">
                Internet gone? Keep billing &amp; printing with zero impact on sales.
              </h3>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                Your catalog, prices, and stock stay cached locally. Even during full Wi-Fi or ISP outages, keep generating bills, printing 80mm USB/LAN receipts, and settling Dine-In tables—everything syncs automatically to your cloud database the moment internet returns.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl bg-white/5 border border-white/10 p-4 space-y-1.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-300 flex items-center justify-center">
                  <Printer className="w-4 h-4" />
                </div>
                <p className="text-xs font-semibold text-white">Offline Bill &amp; KOT Print</p>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Checkout and print instantly via USB, Wi-Fi LAN, or browser without waiting on internet.
                </p>
              </div>
              <div className="rounded-xl bg-white/5 border border-white/10 p-4 space-y-1.5">
                <div className="w-8 h-8 rounded-lg bg-sky-500/20 text-sky-300 flex items-center justify-center">
                  <ShoppingBag className="w-4 h-4" />
                </div>
                <p className="text-xs font-semibold text-white">Local Stock &amp; Tables</p>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Inventory counts, duplicate Order History bills, and Dine-In tables keep working offline.
                </p>
              </div>
              <div className="rounded-xl bg-white/5 border border-white/10 p-4 space-y-1.5">
                <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-300 flex items-center justify-center">
                  <RefreshCw className="w-4 h-4" />
                </div>
                <p className="text-xs font-semibold text-white">Automatic DB Sync</p>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Queued bills, stock deductions, and table updates sync automatically when back online.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section >

      {/* Industries Section */}
      < section
        id="industries"
        className="bg-white border-y border-slate-200 py-12 sm:py-16"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-600">
                Tailored Workflows
              </p>
              <h2 className="text-2xl sm:text-3xl font-semibold text-slate-900 mt-1">
                Adapts to your business category
              </h2>
            </div>
            <p className="text-xs text-slate-500 max-w-md">
              Select your business type on signup to unlock custom units, size matrices, and
              category presets automatically.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {VERTICALS.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => selectVertical(v.id)}
                className="text-left rounded-2xl border border-slate-200 bg-slate-50/70 p-5 hover:bg-white hover:border-slate-900 hover:shadow-md transition-all group"
              >
                <div className="flex items-center justify-between mb-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center group-hover:bg-slate-900 group-hover:text-white group-hover:border-slate-900 transition-colors">
                    {v.icon}
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-slate-900 transition-colors" />
                </div>
                <h3 className="font-semibold text-slate-900 text-sm">{v.title}</h3>
                <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">{v.points}</p>
              </button>
            ))}
          </div>
        </div>
      </section >

      {/* App Downloads Section (populated from public.app_downloads table) */}
      < section id="downloads" className="max-w-7xl mx-auto w-full px-4 sm:px-6 pt-12 sm:pt-16" >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-600">
              Multi-Platform Apps
            </p>
            <h2 className="text-2xl sm:text-3xl font-semibold text-slate-900 mt-1">
              Download Business Buddy for Android, Desktop &amp; iOS
            </h2>
          </div>
          <p className="text-xs text-slate-500 max-w-md">
            Install the native app on your phone, tablet, or counter computer for thermal printing and fast offline-ready workflows.
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 text-xs uppercase tracking-wide">
                  <th className="text-left px-5 py-3.5 font-semibold">Platform</th>
                  <th className="text-left px-5 py-3.5 font-semibold">Version &amp; Size</th>
                  <th className="text-left px-5 py-3.5 font-semibold">Highlights</th>
                  <th className="text-right px-5 py-3.5 font-semibold">Download</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {downloads.map((item) => {
                  const safeUrl = sanitizeDownloadUrl(item.download_url);
                  return (
                    <tr key={item.platform} className="hover:bg-slate-50/60 transition-colors">
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
                            <DownloadPlatformIcon platform={item.platform} />
                          </div>
                          <div>
                            <p className="font-semibold text-slate-900">{item.title}</p>
                            <p className="text-xs text-slate-500">
                              {item.subtitle || item.platform.toUpperCase()}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-4 text-xs text-slate-600 whitespace-nowrap">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 font-semibold">
                          {item.version || 'Latest'}
                        </span>
                        {item.file_size && (
                          <span className="ml-2 text-slate-500">{item.file_size}</span>
                        )}
                      </td>
                      <td className="px-5 py-4 text-xs text-slate-600 max-w-md">
                        {item.release_notes || 'Official Business Buddy POS installer.'}
                      </td>
                      <td className="px-5 py-4 text-right whitespace-nowrap">
                        {safeUrl ? (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors shadow-sm"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Download</span>
                            <ExternalLink className="w-3 h-3 opacity-80" />
                          </a>
                        ) : (
                          <span className="inline-flex items-center px-3 py-1.5 rounded-xl bg-slate-100 text-slate-500 text-xs font-medium">
                            Coming Soon
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section >

      {/* FAQ Section (matches JSON-LD FAQPage schema for rich search snippets) */}
      < section id="faq" className="max-w-7xl mx-auto w-full px-4 sm:px-6 py-12 sm:py-16" >
        <div className="max-w-2xl mb-8">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-600">
            Frequently Asked Questions
          </p>
          <h2 className="text-2xl sm:text-3xl font-semibold text-slate-900 mt-1">
            Answers for retail, garment, grocery &amp; restaurant owners
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <article className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2">
            <h3 className="font-semibold text-slate-900 text-sm">
              Can Business Buddy print POS receipts, KOT, and GST bills?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Yes. Billing supports instant same-tab 80mm POS thermal receipts and optional KOT
              tickets enabled in Settings, while Sales generates A4 bills and CA-audit GST Tax
              Invoices with CGST+SGST or IGST, HSN/SAC codes, buyer GSTIN, and amount in words.
            </p>
          </article>

          <article className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2">
            <h3 className="font-semibold text-slate-900 text-sm">
              Can I import inventory from handwritten bills, menu photos, or Excel sheets?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Yes. Upload handwritten supplier bills (Hindi and English), printed invoices, menu
              photos, or Excel sheets to extract items, quantities, sizes, and cost prices with
              profit-margin selling price calculation.
            </p>
          </article>

          <article className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2">
            <h3 className="font-semibold text-slate-900 text-sm">
              Does Business Buddy support voice commands for custom billing?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Yes. Voice Bill lets you speak item names, quantities, prices, offer prices,
              percentage discounts, customer numbers, and payment methods straight into a custom bill.
            </p>
          </article>

          <article className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2">
            <h3 className="font-semibold text-slate-900 text-sm">
              Which store types and currencies are supported?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Business Buddy supports Grocery &amp; Supermarkets, Garments &amp; Apparel (Ladies,
              Gents, Children with S–XXL or waist sizes), Restaurants &amp; Cafes, and General
              Retail across INR, USD, EUR, GBP, AED, and SGD.
            </p>
          </article>

          <article className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2 md:col-span-2">
            <h3 className="font-semibold text-slate-900 text-sm">
              What happens if my internet disconnects during rush hours?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Sales continue without interruption. Business Buddy caches your shop, catalog, and
              prices locally so you can keep creating bills, running Dine-In KOTs, and printing 80mm
              USB/LAN receipts offline. All queued bills, stock updates, and table orders
              automatically sync to your cloud database as soon as your connection returns.
            </p>
          </article>
        </div>
      </section >

      {/* Footer */}
      < footer className="mt-auto bg-slate-950 text-slate-400" >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-slate-300">
            <Store className="w-4 h-4 text-emerald-400" />
            <span className="font-medium">Business Buddy</span>
            <span className="text-slate-600">&middot;</span>
            <span>&copy; 2026 BB.com &mdash; All rights reserved by BB.com since 2026.</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <a href="#downloads" className="text-slate-400 hover:text-white transition-colors">
              Download Apps
            </a>
            <a href="/pos-software" className="text-slate-400 hover:text-white transition-colors">
              POS Software
            </a>
            <a href="/billing-software" className="text-slate-400 hover:text-white transition-colors">
              Billing Software
            </a>
            <a href="/inventory-management" className="text-slate-400 hover:text-white transition-colors">
              Inventory
            </a>
            <button
              type="button"
              onClick={() => openLegal('privacy')}
              className="inline-flex items-center gap-1.5 text-slate-400 hover:text-white transition-colors"
            >
              <Lock className="w-3.5 h-3.5" /> Privacy Policy (DPDP)
            </button>
            <button
              type="button"
              onClick={() => openLegal('terms')}
              className="inline-flex items-center gap-1.5 text-slate-400 hover:text-white transition-colors"
            >
              <FileText className="w-3.5 h-3.5" /> Terms &amp; Conditions
            </button>
            {onOpenAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="inline-flex items-center gap-1.5 text-slate-400 hover:text-white transition-colors"
              >
                <ShieldCheck className="w-3.5 h-3.5" /> BB Admin Portal
              </button>
            )}
          </div>
        </div>
      </footer >

      <LegalDialog
        open={legalDialog.open}
        initialTab={legalDialog.tab}
        showAcceptButton={mode === 'signup'}
        onClose={() => setLegalDialog((prev) => ({ ...prev, open: false }))}
        onAcceptAll={() => {
          setAcceptedTerms(true);
          if (error) setError(null);
        }}
      />

      <dialog
        ref={previewDialogRef}
        onClose={() => setPreviewImage(null)}
        aria-label={previewImage?.title ?? 'Showcase preview'}
        {...({ closedby: 'any' } as Record<string, string>)}
        className="w-full max-w-5xl rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl backdrop:bg-slate-950/75 backdrop:backdrop-blur-xs"
      >
        {previewImage && (
          <div className="flex flex-col">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
              <h3 className="text-sm font-semibold text-slate-900">{previewImage.title}</h3>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                aria-label="Close image preview"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 bg-slate-50">
              <img
                src={previewImage.src}
                alt={previewImage.alt}
                width={1536}
                height={1024}
                className="w-full h-auto rounded-xl object-contain max-h-[80vh]"
              />
            </div>
          </div>
        )}
      </dialog>
    </div >
  );
}

function DownloadPlatformIcon({ platform }: { platform: AppDownloadPlatform }) {
  if (platform === 'android') return <Smartphone className="w-5 h-5" />;
  if (platform === 'desktop') return <Monitor className="w-5 h-5" />;
  return <TabletSmartphone className="w-5 h-5" />;
}
