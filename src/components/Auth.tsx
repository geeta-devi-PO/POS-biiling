import { useState } from 'react';
import { Store } from 'lucide-react';
import { supabase } from '@/lib/supabase';

export default function Auth() {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    const trimmedEmail = email.trim();
    try {
      if (mode === 'signup') {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
        });
        if (signUpError) throw signUpError;
        if (data.user && data.user.identities && data.user.identities.length === 0) {
          setError('An account with this email already exists. Try signing in instead.');
        } else if (!data.session) {
          setNotice(
            'Account created! Please check your email to confirm your account before signing in.'
          );
        }
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (signInError) throw signInError;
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

  function toggleMode() {
    setMode((prev) => (prev === 'signup' ? 'signin' : 'signup'));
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
          <label className="block">
            <span className="block text-xs font-medium text-slate-500 mb-1.5">Email</span>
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
            New accounts start with a "Bai Behen Dosa" shop and a full dosa menu
            ready to sell — rename it anytime in Settings.
          </p>
        )}
      </div>
    </div>
  );
}
