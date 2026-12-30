import { type FormEvent, type ReactNode, useState } from 'react';
import { Check, Eye, EyeOff, KeyRound, Lock, ShieldCheck, Unlock } from 'lucide-react';
import { useShop } from '@/lib/shop-context';
import {
  hasCustomRevenuePasscode,
  setCustomRevenuePasscode,
  verifyRevenuePassword,
} from '@/lib/revenue-lock';

interface RevenuePasswordGateProps {
  title: string;
  description: string;
  children: ReactNode;
}

export default function RevenuePasswordGate({
  title,
  description,
  children,
}: RevenuePasswordGateProps) {
  const { shop, userEmail, revenueUnlocked, setRevenueUnlocked } = useShop();
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showPinForm, setShowPinForm] = useState(false);
  const [newPin, setNewPin] = useState('');
  const [pinSavedMsg, setPinSavedMsg] = useState<string | null>(null);
  const [hasCustomPin, setHasCustomPin] = useState(() =>
    hasCustomRevenuePasscode(shop?.id)
  );

  async function handleUnlock(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (checking) return;
    setChecking(true);
    setError(null);
    const res = await verifyRevenuePassword({
      password,
      userEmail,
      shopId: shop?.id,
    });
    setChecking(false);
    if (!res.ok) {
      setError(res.error ?? 'Incorrect password.');
      return;
    }
    setPassword('');
    setRevenueUnlocked(true);
  }

  async function handleSaveCustomPin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!shop?.id) return;
    const clean = newPin.trim();
    if (clean.length > 0 && clean.length < 4) {
      setError('Passcode must be at least 4 characters (or leave blank to clear).');
      return;
    }
    await setCustomRevenuePasscode(shop.id, clean || null);
    setHasCustomPin(Boolean(clean));
    setNewPin('');
    setShowPinForm(false);
    setError(null);
    setPinSavedMsg(
      clean
        ? 'Custom Sales & Reports passcode saved.'
        : 'Custom passcode cleared. Using account password only.'
    );
  }

  if (!revenueUnlocked) {
    return (
      <div className="flex justify-center py-8">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-lg overflow-hidden">
          <div className="bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 p-6 text-white text-center">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 flex items-center justify-center mb-3">
              <Lock className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-semibold">{title}</h2>
            <p className="text-xs text-slate-300 mt-1">{description}</p>
          </div>

          <form onSubmit={handleUnlock} className="p-6 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                {hasCustomPin
                  ? 'Owner Account Password or Custom Passcode'
                  : 'Business Buddy Account Password'}
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError(null);
                  }}
                  placeholder="Enter password to unlock"
                  autoComplete="current-password"
                  required
                  className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {userEmail && (
                <p className="text-[11px] text-slate-400 mt-1.5">
                  Signed in as {userEmail}
                </p>
              )}
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={checking || !password}
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-40 transition-colors inline-flex items-center justify-center gap-2"
            >
              <Unlock className="w-4 h-4" />
              {checking ? 'Verifying...' : 'Unlock Protected View'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-slate-900 text-white rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 text-xs">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="text-slate-200">
            <strong className="text-white">Owner Access Unlocked</strong> · Protected views (Inventory, Sales &amp; Reports) visible for this session
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShowPinForm((v) => !v);
              setPinSavedMsg(null);
              setError(null);
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-xs text-slate-200 transition-colors"
          >
            <KeyRound className="w-3.5 h-3.5 text-emerald-300" />
            {hasCustomPin ? 'Change Passcode' : 'Set Passcode'}
          </button>
          <button
            type="button"
            onClick={() => {
              setShowPinForm(false);
              setPinSavedMsg(null);
              setRevenueUnlocked(false);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:bg-emerald-400 transition-colors"
          >
            <Lock className="w-3.5 h-3.5" /> Lock Now
          </button>
        </div>
      </div>

      {pinSavedMsg && (
        <div className="px-4 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-600 shrink-0" />
          {pinSavedMsg}
        </div>
      )}

      {showPinForm && (
        <form
          onSubmit={handleSaveCustomPin}
          className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-end gap-3"
        >
          <div className="flex-1 min-w-[200px]">
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Custom Sales &amp; Reports Passcode (optional, min 4 chars)
            </label>
            <input
              type="password"
              value={newPin}
              onChange={(e) => {
                setNewPin(e.target.value);
                setError(null);
              }}
              placeholder="Leave blank to clear custom passcode"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
            >
              Save Passcode
            </button>
            <button
              type="button"
              onClick={() => setShowPinForm(false)}
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
          {error && <p className="w-full text-xs text-red-600">{error}</p>}
        </form>
      )}

      {children}
    </div>
  );
}

