import { useEffect, useState } from 'react';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';

interface AdminAuthProps {
  onSuccess: () => void;
  onBackToPos: () => void;
  initialError?: string | null;
}

export default function AdminAuth({
  onSuccess,
  onBackToPos,
  initialError = null,
}: AdminAuthProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  useEffect(() => {
    if (initialError) setError(initialError);
  }, [initialError]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);

    try {
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInErr) throw signInErr;

      const { data: isAdmin, error: rpcErr } = await supabase.rpc('is_current_user_admin');
      if (rpcErr) {
        await supabase.auth.signOut();
        throw new Error(
          `Admin check failed: ${rpcErr.message}. Ensure the admin migration SQL has been run in Supabase.`
        );
      }

      if (!isAdmin) {
        await supabase.auth.signOut();
        setError('Access denied. This account does not have BB.com Admin permissions.');
        return;
      }

      onSuccess();
    } catch (err) {
      const msg =
        err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
          ? err.message
          : 'Could not sign in to Admin Portal.';
      setError(msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col justify-between p-4">
      <div className="flex-1 flex items-center justify-center">
        <div className="w-full max-w-sm">
          <div className="text-center mb-8">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-emerald-500 flex items-center justify-center mb-4">
              <ShieldCheck className="w-6 h-6 text-slate-950" />
            </div>
            <h1 className="text-2xl font-semibold text-white">BB.com Admin Portal</h1>
            <p className="text-sm text-slate-400 mt-1">
              Sign in with an authorized BB admin account
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            className="bg-slate-900 rounded-2xl border border-slate-800 p-6 space-y-4 shadow-xl"
          >
            <label className="block">
              <span className="block text-xs font-medium text-slate-400 mb-1.5">
                Admin Email
              </span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="admin@bb.com"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-700 bg-slate-950 text-white text-sm placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
              />
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-slate-400 mb-1.5">
                Password
              </span>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Enter password"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-700 bg-slate-950 text-white text-sm placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
              />
            </label>

            {error && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-red-950/60 border border-red-800/60 text-red-300 text-xs"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-emerald-500 text-slate-950 text-sm font-semibold hover:bg-emerald-400 disabled:opacity-50 transition-colors"
            >
              {busy ? 'Verifying...' : 'Sign In to Admin Dashboard'}
            </button>
          </form>

          <div className="mt-5 text-center">
            <button
              type="button"
              onClick={onBackToPos}
              className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Shop POS Login
            </button>
          </div>
        </div>
      </div>

      <footer className="text-center text-xs text-slate-600 py-3">
        &copy; 2026 BB.com &mdash; All rights reserved by BB.com since 2026.
      </footer>
    </div>
  );
}
