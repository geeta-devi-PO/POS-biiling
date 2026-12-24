import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  LogOut,
  PauseCircle,
  RefreshCw,
  Search,
  ShieldCheck,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { AdminShopSummary, ShopStatus } from '@/lib/types';
import { getShopPreset } from '@/lib/shop-presets';

interface AdminDashboardProps {
  adminEmail: string | null;
  onOpenPos: () => void;
  onSignOut: () => Promise<void>;
}

type StatusFilter = 'all' | ShopStatus;

export default function AdminDashboard({
  adminEmail,
  onOpenPos,
  onSignOut,
}: AdminDashboardProps) {
  const [shops, setShops] = useState<AdminShopSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('all');

  const [statusModal, setStatusModal] = useState<{
    shop: AdminShopSummary;
    targetStatus: ShopStatus;
  } | null>(null);
  const [reasonInput, setReasonInput] = useState('');
  const [deleteModal, setDeleteModal] = useState<AdminShopSummary | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadShops = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data, error: rpcErr } = await supabase.rpc('admin_list_shops');
    if (rpcErr) {
      setError(rpcErr.message);
    } else {
      setShops((data ?? []) as AdminShopSummary[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadShops();
  }, [loadShops]);

  const stats = useMemo(() => {
    let active = 0;
    let hold = 0;
    let revoked = 0;
    let totalBills = 0;
    for (const s of shops) {
      if (s.status === 'active') active += 1;
      else if (s.status === 'hold') hold += 1;
      else if (s.status === 'revoked') revoked += 1;
      totalBills += Number(s.bill_count) || 0;
    }
    return {
      total: shops.length,
      active,
      hold,
      revoked,
      totalBills,
    };
  }, [shops]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return shops.filter((s) => {
      const matchesStatus = filter === 'all' || s.status === filter;
      const matchesQuery =
        !q ||
        s.name.toLowerCase().includes(q) ||
        (s.owner_email ?? '').toLowerCase().includes(q) ||
        (s.phone ?? '').toLowerCase().includes(q) ||
        (s.address ?? '').toLowerCase().includes(q) ||
        (s.gst_number ?? '').toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [shops, filter, search]);

  function openStatusDialog(shop: AdminShopSummary, targetStatus: ShopStatus) {
    setStatusModal({ shop, targetStatus });
    setReasonInput(targetStatus === 'active' ? '' : (shop.status_reason ?? ''));
    setActionError(null);
  }

  async function applyStatusChange(
    shop: AdminShopSummary,
    targetStatus: ShopStatus,
    reason: string | null
  ) {
    setActionBusy(true);
    setActionError(null);
    const { error: rpcErr } = await supabase.rpc('admin_set_shop_status', {
      p_shop_id: shop.id,
      p_status: targetStatus,
      p_reason: reason,
    });
    setActionBusy(false);
    if (rpcErr) {
      setActionError(rpcErr.message);
      return;
    }
    setStatusModal(null);
    await loadShops();
  }

  async function handleConfirmDelete() {
    if (!deleteModal) return;
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') {
      setActionError('Type DELETE to confirm permanent account removal.');
      return;
    }
    setActionBusy(true);
    setActionError(null);
    const { error: rpcErr } = await supabase.rpc('admin_delete_shop_account', {
      p_shop_id: deleteModal.id,
    });
    setActionBusy(false);
    if (rpcErr) {
      setActionError(rpcErr.message);
      return;
    }
    setDeleteModal(null);
    setDeleteConfirmText('');
    await loadShops();
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-slate-950 text-white border-b border-slate-800 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-500 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 text-slate-950" />
          </div>
          <div className="min-w-0">
            <h1 className="font-semibold leading-tight truncate">BB.com Admin Dashboard</h1>
            <p className="text-[11px] text-slate-400 truncate">
              {adminEmail ? `Signed in as ${adminEmail}` : 'Onboarded shops control'}
            </p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadShops()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-700 text-xs font-medium text-slate-200 hover:bg-slate-900 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={onOpenPos}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-700 text-xs font-medium text-slate-200 hover:bg-slate-900"
            >
              <Store className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Shop POS</span>
            </button>
            <button
              type="button"
              onClick={() => void onSignOut()}
              title="Sign out"
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-900 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5">
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <StatCard label="Onboarded shops" value={String(stats.total)} tone="slate" />
          <StatCard label="Active" value={String(stats.active)} tone="emerald" />
          <StatCard label="On hold" value={String(stats.hold)} tone="amber" />
          <StatCard label="Revoked" value={String(stats.revoked)} tone="red" />
          <StatCard label="Total bills" value={String(stats.totalBills)} tone="slate" />
        </div>

        <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search shop name, owner email, phone, GSTIN..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-1 md:pb-0">
            {(['all', 'active', 'hold', 'revoked'] as StatusFilter[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium capitalize whitespace-nowrap transition-colors ${
                  filter === f
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-400'
                }`}
              >
                {f === 'all' ? `All (${stats.total})` : f}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-600 text-sm">
            {error}
          </div>
        )}

        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-slate-400 text-xs uppercase tracking-wide">
                  <th className="text-left px-5 py-3 font-medium">Shop</th>
                  <th className="text-left px-5 py-3 font-medium">Owner</th>
                  <th className="text-right px-5 py-3 font-medium">Catalog / Sales</th>
                  <th className="text-left px-5 py-3 font-medium">Status</th>
                  <th className="text-right px-5 py-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading && (
                  <tr>
                    <td colSpan={5} className="px-5 py-12 text-center text-slate-400">
                      Loading onboarded shops...
                    </td>
                  </tr>
                )}
                {!loading && filtered.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-5 py-12 text-center text-slate-400">
                      No shops match your filter.
                    </td>
                  </tr>
                )}
                {!loading &&
                  filtered.map((shop) => {
                    const preset = getShopPreset(shop.shop_type);
                    const revenueText = `${shop.currency_symbol || '₹'}${Number(
                      shop.total_revenue || 0
                    ).toLocaleString('en-IN', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}`;
                    return (
                      <tr key={shop.id} className="hover:bg-slate-50/60 align-top">
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-slate-900">{shop.name}</span>
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-medium">
                              {preset.label}
                            </span>
                          </div>
                          {shop.phone && (
                            <p className="text-xs text-slate-500 mt-0.5">{shop.phone}</p>
                          )}
                          {shop.address && (
                            <p className="text-xs text-slate-400 line-clamp-1 max-w-xs">
                              {shop.address}
                            </p>
                          )}
                          {(shop.gst_number || shop.fssai_number) && (
                            <p className="text-[11px] text-slate-400 font-mono mt-0.5">
                              {shop.gst_number ? `GSTIN: ${shop.gst_number}` : ''}
                              {shop.gst_number && shop.fssai_number ? ' · ' : ''}
                              {shop.fssai_number ? `FSSAI: ${shop.fssai_number}` : ''}
                            </p>
                          )}
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="text-slate-900 text-xs font-medium">
                            {shop.owner_email ?? 'Unknown email'}
                          </p>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            Joined {new Date(shop.created_at).toLocaleDateString('en-IN')}
                          </p>
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <p className="font-medium text-slate-900">{revenueText}</p>
                          <p className="text-xs text-slate-400">
                            {shop.product_count} items · {shop.bill_count} bills
                          </p>
                        </td>
                        <td className="px-5 py-3.5">
                          <StatusBadge status={shop.status} />
                          {shop.status_reason && (
                            <p className="text-[11px] text-slate-500 mt-1 max-w-[180px]">
                              {shop.status_reason}
                            </p>
                          )}
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center justify-end gap-1.5 flex-wrap">
                            {shop.status !== 'active' && (
                              <button
                                type="button"
                                onClick={() => void applyStatusChange(shop, 'active', null)}
                                disabled={actionBusy}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-medium hover:bg-emerald-100 disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" /> Activate
                              </button>
                            )}
                            {shop.status !== 'hold' && (
                              <button
                                type="button"
                                onClick={() => openStatusDialog(shop, 'hold')}
                                disabled={actionBusy}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 text-xs font-medium hover:bg-amber-100 disabled:opacity-50"
                              >
                                <PauseCircle className="w-3.5 h-3.5" /> Hold
                              </button>
                            )}
                            {shop.status !== 'revoked' && (
                              <button
                                type="button"
                                onClick={() => openStatusDialog(shop, 'revoked')}
                                disabled={actionBusy}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 text-red-700 border border-red-200 text-xs font-medium hover:bg-red-100 disabled:opacity-50"
                              >
                                <Ban className="w-3.5 h-3.5" /> Revoke
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteModal(shop);
                                setDeleteConfirmText('');
                                setActionError(null);
                              }}
                              disabled={actionBusy}
                              title="Delete account"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-50"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white py-4">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-1 text-xs text-slate-400">
          <span>BB.com Admin Portal</span>
          <span>&copy; 2026 BB.com &mdash; All rights reserved by BB.com since 2026.</span>
        </div>
      </footer>

      {statusModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-xl overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <h2 className="font-semibold text-slate-900">
                {statusModal.targetStatus === 'hold'
                  ? 'Put Shop On Hold'
                  : 'Revoke Shop Access'}
              </h2>
              <button
                type="button"
                onClick={() => setStatusModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-sm text-slate-600">
                {statusModal.targetStatus === 'hold'
                  ? `Temporarily pause POS access for `
                  : `Immediately revoke POS access for `}
                <span className="font-semibold text-slate-900">{statusModal.shop.name}</span>.
              </p>
              <label className="block">
                <span className="block text-xs font-medium text-slate-500 mb-1.5">
                  Reason (optional — shown to shop owner)
                </span>
                <textarea
                  rows={3}
                  value={reasonInput}
                  onChange={(e) => setReasonInput(e.target.value)}
                  placeholder={
                    statusModal.targetStatus === 'hold'
                      ? 'e.g. Subscription renewal pending'
                      : 'e.g. Account suspended due to policy violation'
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </label>
              {actionError && (
                <div className="p-3 rounded-lg bg-red-50 text-red-600 text-xs">
                  {actionError}
                </div>
              )}
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setStatusModal(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() =>
                    void applyStatusChange(
                      statusModal.shop,
                      statusModal.targetStatus,
                      reasonInput
                    )
                  }
                  className={`flex-1 py-2.5 rounded-xl text-white text-sm font-medium disabled:opacity-50 ${
                    statusModal.targetStatus === 'hold'
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-red-600 hover:bg-red-700'
                  }`}
                >
                  {actionBusy
                    ? 'Updating...'
                    : statusModal.targetStatus === 'hold'
                      ? 'Put On Hold'
                      : 'Revoke Access'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {deleteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-xl overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <h2 className="font-semibold text-red-600">Delete Shop Account</h2>
              <button
                type="button"
                onClick={() => setDeleteModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-sm text-slate-600">
                This will permanently delete{' '}
                <span className="font-semibold text-slate-900">{deleteModal.name}</span> (
                {deleteModal.owner_email ?? 'owner'}), including all{' '}
                {deleteModal.product_count} products, {deleteModal.bill_count} bills, and
                their login credentials. This cannot be undone.
              </p>
              <label className="block">
                <span className="block text-xs font-medium text-slate-500 mb-1.5">
                  Type <span className="font-mono font-semibold text-slate-900">DELETE</span> to confirm
                </span>
                <input
                  value={deleteConfirmText}
                  onChange={(e) => {
                    setDeleteConfirmText(e.target.value);
                    if (actionError) setActionError(null);
                  }}
                  placeholder="DELETE"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-400"
                />
              </label>
              {actionError && (
                <div className="p-3 rounded-lg bg-red-50 text-red-600 text-xs">
                  {actionError}
                </div>
              )}
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setDeleteModal(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void handleConfirmDelete()}
                  className="flex-1 py-2.5 rounded-xl bg-red-600 text-white text-sm font-medium hover:bg-red-700 disabled:opacity-50"
                >
                  {actionBusy ? 'Deleting...' : 'Delete Permanently'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: ShopStatus }) {
  if (status === 'hold') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-xs font-medium">
        <PauseCircle className="w-3 h-3" /> On Hold
      </span>
    );
  }
  if (status === 'revoked') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200 text-xs font-medium">
        <Ban className="w-3 h-3" /> Revoked
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-medium">
      <CheckCircle2 className="w-3 h-3" /> Active
    </span>
  );
}

function StatCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: 'slate' | 'emerald' | 'amber' | 'red';
}) {
  const styles = {
    slate: 'bg-white border-slate-200 text-slate-900',
    emerald: 'bg-emerald-50/60 border-emerald-200 text-emerald-700',
    amber: 'bg-amber-50/60 border-amber-200 text-amber-700',
    red: 'bg-red-50/60 border-red-200 text-red-700',
  } as const;
  return (
    <div className={`rounded-2xl border p-4 ${styles[tone]}`}>
      <p className="text-xs text-slate-500">{label}</p>
      <p className="text-2xl font-semibold mt-1">{value}</p>
    </div>
  );
}

