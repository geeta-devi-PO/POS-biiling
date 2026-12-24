import { useState } from 'react';
import { ShieldCheck, Store } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { ShopType } from '@/lib/types';
import { getShopPreset, SHOP_TYPE_LIST } from '@/lib/shop-presets';

export default function Auth({ onOpenAdmin }: { onOpenAdmin?: () => void }) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [shopType, setShopType] = useState<ShopType>('grocery');
  const [restaurantName, setRestaurantName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const preset = getShopPreset(shopType);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setNotice(null);

    const trimmedEmail = email.trim();
    if (mode === 'signup') {
      const cleanName = restaurantName.trim();
      const cleanPhone = phone.trim();
      const cleanAddress = address.trim();

      if (!cleanName) {
        setError('Shop name is required.');
        return;
      }
      if (!cleanPhone || cleanPhone.replace(/\D/g, '').length < 7) {
        setError('Please enter a valid mobile number.');
        return;
      }
      if (!cleanAddress) {
        setError('Address is required.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }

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
            },
          },
        });
        if (signUpError) throw signUpError;
        if (data.user && data.user.identities && data.user.identities.length === 0) {
          setError('An account with this email already exists. Try signing in instead.');
        } else if (!data.session) {
          setNotice(
            'Account created! Please check your email to confirm your account before signing in.'
          );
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

  function toggleMode() {
    setMode((prev) => (prev === 'signup' ? 'signin' : 'signup'));
    setConfirmPassword('');
    setError(null);
    setNotice(null);
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-slate-900 flex items-center justify-center mb-4">
            <Store className="w-6 h-6 text-white" />
          </div>
          <h1 className="text-2xl font-semibold text-slate-900">ShopKeeper POS</h1>
          <p className="text-sm text-slate-500 mt-1">
            {mode === 'signup'
              ? 'Create your shop account to get started'
              : 'Sign in to your shop'}
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-sm"
        >
          {mode === 'signup' && (
            <>
              <div>
                <span className="block text-xs font-medium text-slate-500 mb-1.5">
                  Shop type
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {SHOP_TYPE_LIST.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setShopType(t.id)}
                      className={`px-3 py-2 rounded-xl border text-xs font-medium text-left transition-colors ${
                        shopType === t.id
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="block">
                <span className="block text-xs font-medium text-slate-500 mb-1.5">
                  {preset.nameLabel}
                </span>
                <input
                  type="text"
                  required
                  value={restaurantName}
                  onChange={(e) => {
                    setRestaurantName(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder={preset.namePlaceholder}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                />
              </label>
            </>
          )}

          <label className="block">
            <span className="block text-xs font-medium text-slate-500 mb-1.5">Email ID</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError(null);
              }}
              placeholder="you@example.com"
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
            />
          </label>

          {mode === 'signup' && (
            <>
              <label className="block">
                <span className="block text-xs font-medium text-slate-500 mb-1.5">
                  Mobile number
                </span>
                <input
                  type="tel"
                  inputMode="tel"
                  required
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="e.g. +91 98765 43210"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                />
              </label>

              <label className="block">
                <span className="block text-xs font-medium text-slate-500 mb-1.5">Address</span>
                <textarea
                  rows={2}
                  required
                  value={address}
                  onChange={(e) => {
                    setAddress(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="Shop no., street, area, city"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                />
              </label>
            </>
          )}

          <label className="block">
            <span className="block text-xs font-medium text-slate-500 mb-1.5">Password</span>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError(null);
              }}
              placeholder="At least 6 characters"
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
            />
          </label>

          {mode === 'signup' && (
            <label className="block">
              <span className="block text-xs font-medium text-slate-500 mb-1.5">
                Re-enter password
              </span>
              <input
                type="password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Re-enter your password"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
              />
            </label>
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

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50 transition-colors"
          >
            {busy
              ? 'Please wait...'
              : mode === 'signup'
                ? 'Create Shop Account'
                : 'Sign In'}
          </button>

          <p className="text-center text-sm text-slate-500">
            {mode === 'signup' ? 'Already have an account?' : 'New here?'}{' '}
            <button
              type="button"
              onClick={toggleMode}
              className="font-medium text-slate-900 hover:underline"
            >
              {mode === 'signup' ? 'Sign in' : 'Create an account'}
            </button>
          </p>
        </form>

        {mode === 'signup' && (
          <p className="text-xs text-slate-400 text-center mt-4">
            Start with your own inventory — add products manually, from Excel, or from a menu photo.
          </p>
        )}

        {onOpenAdmin && (
          <div className="mt-6 text-center">
            <button
              type="button"
              onClick={onOpenAdmin}
              className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-700 transition-colors"
            >
              <ShieldCheck className="w-3.5 h-3.5" /> BB Admin Portal
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
