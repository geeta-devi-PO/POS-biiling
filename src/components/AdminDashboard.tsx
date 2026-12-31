import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Ban,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileEdit,
  LogOut,
  Monitor,
  PauseCircle,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
  Store,
  TabletSmartphone,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type {
  AdminChangeRequest,
  AdminDpdpRequest,
  AdminShopSummary,
  AppDownload,
  AppDownloadPlatform,
  ChangeRequestStatus,
  DpdpRequestStatus,
  ShopStatus,
} from '@/lib/types';
import {
  DEFAULT_APP_DOWNLOADS,
  PLATFORM_ORDER,
  sanitizeDownloadUrl,
  sortAppDownloads,
} from '@/lib/app-downloads';
import { getShopPreset } from '@/lib/shop-presets';

interface AdminDashboardProps {
  adminEmail: string | null;
  onOpenPos: () => void;
  onSignOut: () => Promise<void>;
}

type AdminTab = 'shops' | 'requests' | 'dpdp' | 'downloads';
type StatusFilter = 'all' | ShopStatus;
type RequestFilter = 'pending' | 'all' | ChangeRequestStatus;
type DpdpFilter = 'open' | 'all' | DpdpRequestStatus;

export default function AdminDashboard({
  adminEmail,
  onOpenPos,
  onSignOut,
}: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('shops');
  const [shops, setShops] = useState<AdminShopSummary[]>([]);
  const [changeRequests, setChangeRequests] = useState<AdminChangeRequest[]>([]);
  const [dpdpRequests, setDpdpRequests] = useState<AdminDpdpRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [requestsError, setRequestsError] = useState<string | null>(null);
  const [dpdpError, setDpdpError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [requestFilter, setRequestFilter] = useState<RequestFilter>('pending');
  const [dpdpFilter, setDpdpFilter] = useState<DpdpFilter>('open');

  const [statusModal, setStatusModal] = useState<{
    shop: AdminShopSummary;
    targetStatus: ShopStatus;
  } | null>(null);
  const [reasonInput, setReasonInput] = useState('');
  const [deleteModal, setDeleteModal] = useState<AdminShopSummary | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [reviewModal, setReviewModal] = useState<{
    req: AdminChangeRequest;
    decision: 'approved' | 'rejected';
  } | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [dpdpModal, setDpdpModal] = useState<{
    req: AdminDpdpRequest;
    status: 'in_review' | 'resolved';
  } | null>(null);
  const [dpdpNote, setDpdpNote] = useState('');
  const [appDownloads, setAppDownloads] = useState<AppDownload[]>(DEFAULT_APP_DOWNLOADS);
  const [downloadsError, setDownloadsError] = useState<string | null>(null);
  const [downloadModal, setDownloadModal] = useState<AppDownload | null>(null);
  const [dlTitle, setDlTitle] = useState('');
  const [dlSubtitle, setDlSubtitle] = useState('');
  const [dlUrl, setDlUrl] = useState('');
  const [dlVersion, setDlVersion] = useState('');
  const [dlFileSize, setDlFileSize] = useState('');
  const [dlNotes, setDlNotes] = useState('');
  const [dlActive, setDlActive] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadShops = useCallback(async () => {
    setLoading(true);
    setError(null);
    setRequestsError(null);
    setDpdpError(null);
    setDownloadsError(null);
    const [shopsRes, reqRes, dpdpRes, dlRes] = await Promise.all([
      supabase.rpc('admin_list_shops'),
      supabase.rpc('admin_list_change_requests'),
      supabase.rpc('admin_list_dpdp_requests'),
      supabase.from('app_downloads').select('*').order('sort_order', { ascending: true }),
    ]);
    if (shopsRes.error) {
      setError(shopsRes.error.message);
    } else {
      setShops((shopsRes.data ?? []) as AdminShopSummary[]);
    }
    if (reqRes.error) {
      setRequestsError(reqRes.error.message);
    } else {
      setChangeRequests((reqRes.data ?? []) as AdminChangeRequest[]);
    }
    if (dpdpRes.error) {
      setDpdpError(dpdpRes.error.message);
    } else {
      setDpdpRequests((dpdpRes.data ?? []) as AdminDpdpRequest[]);
    }
    if (dlRes.error) {
      setDownloadsError(dlRes.error.message);
    } else {
      const existing = (dlRes.data ?? []) as AppDownload[];
      const byPlatform = new Map(existing.map((row) => [row.platform, row]));
      const merged = PLATFORM_ORDER.map(
        (p) => byPlatform.get(p) ?? DEFAULT_APP_DOWNLOADS.find((d) => d.platform === p)!
      );
      setAppDownloads(sortAppDownloads(merged));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadShops();
  }, [loadShops]);

  const pendingRequestsCount = useMemo(
    () => changeRequests.filter((r) => r.status === 'pending').length,
    [changeRequests]
  );

  const openDpdpCount = useMemo(
    () => dpdpRequests.filter((r) => r.status !== 'resolved').length,
    [dpdpRequests]
  );

  const filteredDpdpRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dpdpRequests.filter((r) => {
      const matchesStatus = dpdpFilter === 'all' || r.status === dpdpFilter;
      const matchesQuery =
        !q ||
        r.shop_name.toLowerCase().includes(q) ||
        (r.owner_email ?? '').toLowerCase().includes(q) ||
        r.request_type.toLowerCase().includes(q) ||
        (r.details ?? '').toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [dpdpRequests, dpdpFilter, search]);

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return changeRequests.filter((r) => {
      const matchesStatus = requestFilter === 'all' || r.status === requestFilter;
      const matchesQuery =
        !q ||
        r.shop_name.toLowerCase().includes(q) ||
        (r.owner_email ?? '').toLowerCase().includes(q) ||
        (r.current_phone ?? '').toLowerCase().includes(q) ||
        (r.requested_phone ?? '').toLowerCase().includes(q) ||
        (r.current_address ?? '').toLowerCase().includes(q) ||
        (r.requested_address ?? '').toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [changeRequests, requestFilter, search]);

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

  function openReviewDialog(req: AdminChangeRequest, decision: 'approved' | 'rejected') {
    setReviewModal({ req, decision });
    setReviewNote('');
    setActionError(null);
  }

  async function handleConfirmReview() {
    if (!reviewModal) return;
    setActionBusy(true);
    setActionError(null);
    const { error: rpcErr } = await supabase.rpc('admin_review_change_request', {
      p_request_id: reviewModal.req.id,
      p_decision: reviewModal.decision,
      p_admin_note: reviewNote.trim() || null,
    });
    setActionBusy(false);
    if (rpcErr) {
      setActionError(rpcErr.message);
      return;
    }
    setReviewModal(null);
    setReviewNote('');
    await loadShops();
  }

  function openDpdpDialog(req: AdminDpdpRequest, status: 'in_review' | 'resolved') {
    setDpdpModal({ req, status });
    setDpdpNote(req.admin_response ?? '');
    setActionError(null);
  }

  async function handleConfirmDpdpResolve() {
    if (!dpdpModal) return;
    setActionBusy(true);
    setActionError(null);
    const { error: rpcErr } = await supabase.rpc('admin_resolve_dpdp_request', {
      p_request_id: dpdpModal.req.id,
      p_status: dpdpModal.status,
      p_admin_response: dpdpNote.trim() || null,
    });
    setActionBusy(false);
    if (rpcErr) {
      setActionError(rpcErr.message);
      return;
    }
    setDpdpModal(null);
    setDpdpNote('');
    await loadShops();
  }

  function openDownloadDialog(item: AppDownload) {
    setDownloadModal(item);
    setDlTitle(item.title);
    setDlSubtitle(item.subtitle ?? '');
    setDlUrl(item.download_url ?? '');
    setDlVersion(item.version ?? '');
    setDlFileSize(item.file_size ?? '');
    setDlNotes(item.release_notes ?? '');
    setDlActive(item.is_active);
    setActionError(null);
  }

  async function handleSaveDownload() {
    if (!downloadModal) return;
    const rawUrl = dlUrl.trim();
    const cleanUrl = rawUrl ? sanitizeDownloadUrl(rawUrl) : null;
    if (rawUrl && !cleanUrl) {
      setActionError('Please enter a valid https://, http://, or site-relative (/...) URL.');
      return;
    }
    if (!dlTitle.trim()) {
      setActionError('App title cannot be empty.');
      return;
    }
    setActionBusy(true);
    setActionError(null);
    const { error: upsertErr } = await supabase.from('app_downloads').upsert(
      {
        platform: downloadModal.platform,
        title: dlTitle.trim(),
        subtitle: dlSubtitle.trim() || null,
        download_url: cleanUrl,
        version: dlVersion.trim() || null,
        file_size: dlFileSize.trim() || null,
        release_notes: dlNotes.trim() || null,
        is_active: dlActive,
        sort_order: PLATFORM_ORDER.indexOf(downloadModal.platform) + 1,
      },
      { onConflict: 'platform' }
    );
    setActionBusy(false);
    if (upsertErr) {
      setActionError(upsertErr.message);
      return;
    }
    setDownloadModal(null);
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
          <StatCard label="Pending requests" value={String(pendingRequestsCount)} tone="amber" />
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
          <button
            type="button"
            onClick={() => setActiveTab('shops')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${activeTab === 'shops'
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-400'
              }`}
          >
            <Store className="w-3.5 h-3.5" />
            Onboarded Shops ({stats.total})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('requests')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${activeTab === 'requests'
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-400'
              }`}
          >
            <FileEdit className="w-3.5 h-3.5" />
            Change Requests
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${pendingRequestsCount > 0
                  ? 'bg-amber-400 text-slate-950'
                  : activeTab === 'requests'
                    ? 'bg-slate-700 text-slate-200'
                    : 'bg-slate-100 text-slate-600'
                }`}
            >
              {pendingRequestsCount}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('dpdp')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${activeTab === 'dpdp'
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-400'
              }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            DPDP Requests
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${openDpdpCount > 0
                  ? 'bg-amber-400 text-slate-950'
                  : activeTab === 'dpdp'
                    ? 'bg-slate-700 text-slate-200'
                    : 'bg-slate-100 text-slate-600'
                }`}
            >
              {openDpdpCount}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('downloads')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${activeTab === 'downloads'
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-400'
              }`}
          >
            <Download className="w-3.5 h-3.5" />
            App Downloads ({appDownloads.filter((d) => Boolean(sanitizeDownloadUrl(d.download_url))).length}/3)
          </button>
        </div>

        {activeTab !== 'downloads' && (
        <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                activeTab === 'shops'
                  ? 'Search shop name, owner email, phone, GSTIN...'
                  : activeTab === 'requests'
                    ? 'Search shop name, owner email, phone, address...'
                    : 'Search shop name, owner email, DPDP request type...'
              }
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
          </div>

          {activeTab === 'shops' ? (
            <div className="flex gap-1.5 overflow-x-auto pb-1 md:pb-0">
              {(['all', 'active', 'hold', 'revoked'] as StatusFilter[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-medium capitalize whitespace-nowrap transition-colors ${filter === f
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-400'
                    }`}
                >
                  {f === 'all' ? `All (${stats.total})` : f}
                </button>
              ))}
            </div>
          ) : activeTab === 'requests' ? (
            <div className="flex gap-1.5 overflow-x-auto pb-1 md:pb-0">
              {(['pending', 'approved', 'rejected', 'all'] as RequestFilter[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setRequestFilter(f)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-medium capitalize whitespace-nowrap transition-colors ${requestFilter === f
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-400'
                    }`}
                >
                  {f === 'pending'
                    ? `Pending (${pendingRequestsCount})`
                    : f === 'all'
                      ? `All (${changeRequests.length})`
                      : f}
                </button>
              ))}
            </div>
          ) : (
            <div className="flex gap-1.5 overflow-x-auto pb-1 md:pb-0">
              {(['open', 'in_review', 'resolved', 'all'] as DpdpFilter[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setDpdpFilter(f)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-medium capitalize whitespace-nowrap transition-colors ${dpdpFilter === f
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-400'
                    }`}
                >
                  {f === 'all' ? `All (${dpdpRequests.length})` : f.replace('_', ' ')}
                </button>
              ))}
            </div>
          )}
        </div>
        )}

        {activeTab === 'downloads' && downloadsError && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
            Could not load <code className="font-mono">public.app_downloads</code> ({downloadsError}). Run migration{' '}
            <code className="font-mono">supabase/migrations/20261231010000_app_downloads_table.sql</code> in Supabase SQL Editor first.
          </div>
        )}

        {activeTab === 'shops' && error && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-600 text-sm">
            {error}
          </div>
        )}
        {activeTab === 'requests' && requestsError && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-600 text-sm">
            {requestsError}
          </div>
        )}
        {activeTab === 'dpdp' && dpdpError && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-600 text-sm">
            {dpdpError}
          </div>
        )}

        {activeTab === 'shops' ? (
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
                            <p className="text-[11px] mt-0.5">
                              {shop.terms_accepted ? (
                                <span className="text-emerald-700 font-medium">
                                  T&amp;C v{shop.terms_version || '2026-01'}
                                  {shop.terms_accepted_at
                                    ? ` · ${new Date(shop.terms_accepted_at).toLocaleDateString('en-IN')}`
                                    : ''}
                                </span>
                              ) : (
                                <span className="text-slate-400">T&amp;C consent not recorded</span>
                              )}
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
        ) : activeTab === 'requests' ? (
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-400 text-xs uppercase tracking-wide">
                    <th className="text-left px-5 py-3 font-medium">Shop &amp; Owner</th>
                    <th className="text-left px-5 py-3 font-medium">Requested Changes</th>
                    <th className="text-left px-5 py-3 font-medium">Reason &amp; Status</th>
                    <th className="text-right px-5 py-3 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading && (
                    <tr>
                      <td colSpan={4} className="px-5 py-12 text-center text-slate-400">
                        Loading change requests...
                      </td>
                    </tr>
                  )}
                  {!loading && filteredRequests.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-5 py-12 text-center text-slate-400">
                        No mobile or address change requests match your filter.
                      </td>
                    </tr>
                  )}
                  {!loading &&
                    filteredRequests.map((req) => (
                      <tr key={req.id} className="hover:bg-slate-50/60 align-top">
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-slate-900">{req.shop_name}</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {req.owner_email ?? 'Unknown owner'}
                          </p>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            Requested {new Date(req.created_at).toLocaleString('en-IN')}
                          </p>
                        </td>
                        <td className="px-5 py-3.5 space-y-2">
                          <div>
                            <span className="text-[11px] font-medium text-slate-400 block">
                              Mobile number
                            </span>
                            <div className="flex items-center gap-1.5 text-xs flex-wrap">
                              <span className="text-slate-500">{req.current_phone || 'Not set'}</span>
                              <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                              <span className="font-semibold text-slate-900">
                                {req.requested_phone || 'Unchanged'}
                              </span>
                            </div>
                          </div>
                          <div>
                            <span className="text-[11px] font-medium text-slate-400 block">
                              Address
                            </span>
                            <div className="flex items-start gap-1.5 text-xs flex-wrap">
                              <span className="text-slate-500 max-w-[200px]">
                                {req.current_address || 'Not set'}
                              </span>
                              <ArrowRight className="w-3 h-3 text-slate-400 shrink-0 mt-0.5" />
                              <span className="font-semibold text-slate-900 max-w-[220px]">
                                {req.requested_address || 'Unchanged'}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 space-y-1.5">
                          <RequestStatusBadge status={req.status} />
                          {req.reason && (
                            <p className="text-xs text-slate-600 max-w-xs">{req.reason}</p>
                          )}
                          {req.admin_note && (
                            <p className="text-[11px] text-slate-500 max-w-xs">
                              Admin note: {req.admin_note}
                            </p>
                          )}
                        </td>
                        <td className="px-5 py-3.5">
                          {req.status === 'pending' ? (
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openReviewDialog(req, 'approved')}
                                disabled={actionBusy}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-medium hover:bg-emerald-100 disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => openReviewDialog(req, 'rejected')}
                                disabled={actionBusy}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 text-red-700 border border-red-200 text-xs font-medium hover:bg-red-100 disabled:opacity-50"
                              >
                                <XCircle className="w-3.5 h-3.5" /> Reject
                              </button>
                            </div>
                          ) : (
                            <span className="block text-right text-xs text-slate-400">
                              {req.reviewed_at
                                ? new Date(req.reviewed_at).toLocaleDateString('en-IN')
                                : 'Reviewed'}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : activeTab === 'downloads' ? (
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="font-semibold text-slate-900 text-sm">
                  Website App Download URLs (<code className="font-mono text-xs">public.app_downloads</code>)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configure the Android, Desktop, and iOS download links shown publicly on your website landing page.
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-400 text-xs uppercase tracking-wide">
                    <th className="text-left px-5 py-3 font-medium">Platform</th>
                    <th className="text-left px-5 py-3 font-medium">Version &amp; Size</th>
                    <th className="text-left px-5 py-3 font-medium">Download URL</th>
                    <th className="text-left px-5 py-3 font-medium">Visibility</th>
                    <th className="text-right px-5 py-3 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {appDownloads.map((item) => {
                    const safeUrl = sanitizeDownloadUrl(item.download_url);
                    return (
                      <tr key={item.platform} className="hover:bg-slate-50/60 align-top">
                        <td className="px-5 py-4">
                          <div className="flex items-start gap-3">
                            <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
                              <PlatformIcon platform={item.platform} />
                            </div>
                            <div>
                              <p className="font-semibold text-slate-900">{item.title}</p>
                              <p className="text-xs text-slate-500">{item.subtitle || item.platform}</p>
                              {item.release_notes && (
                                <p className="text-[11px] text-slate-400 mt-1 max-w-xs">
                                  {item.release_notes}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-4 text-xs text-slate-700">
                          <p className="font-semibold text-slate-900">{item.version || '—'}</p>
                          <p className="text-slate-500 mt-0.5">{item.file_size || 'Size not set'}</p>
                        </td>
                        <td className="px-5 py-4 text-xs">
                          {safeUrl ? (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 text-emerald-700 hover:underline break-all max-w-sm"
                            >
                              <span>{safeUrl}</span>
                              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                            </a>
                          ) : (
                            <span className="text-amber-600 font-medium">No download URL set</span>
                          )}
                          <p className="text-[11px] text-slate-400 mt-1">
                            Updated {new Date(item.updated_at).toLocaleDateString('en-IN')}
                          </p>
                        </td>
                        <td className="px-5 py-4">
                          {item.is_active ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-medium">
                              <CheckCircle2 className="w-3 h-3" /> Visible on website
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-xs font-medium">
                              Hidden
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-4 text-right">
                          <button
                            type="button"
                            onClick={() => openDownloadDialog(item)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
                          >
                            <FileEdit className="w-3.5 h-3.5" /> Edit URL
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-400 text-xs uppercase tracking-wide">
                    <th className="text-left px-5 py-3 font-medium">Shop &amp; Owner</th>
                    <th className="text-left px-5 py-3 font-medium">DPDP Right / Type</th>
                    <th className="text-left px-5 py-3 font-medium">Details &amp; Response</th>
                    <th className="text-right px-5 py-3 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading && (
                    <tr>
                      <td colSpan={4} className="px-5 py-12 text-center text-slate-400">
                        Loading DPDP requests...
                      </td>
                    </tr>
                  )}
                  {!loading && filteredDpdpRequests.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-5 py-12 text-center text-slate-400">
                        No DPDP consent withdrawal, erasure, or grievance requests match your filter.
                      </td>
                    </tr>
                  )}
                  {!loading &&
                    filteredDpdpRequests.map((req) => (
                      <tr key={req.id} className="hover:bg-slate-50/60 align-top">
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-slate-900">{req.shop_name}</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {req.owner_email ?? 'Unknown owner'}
                          </p>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            Submitted {new Date(req.created_at).toLocaleString('en-IN')}
                          </p>
                        </td>
                        <td className="px-5 py-3.5 space-y-1.5">
                          <span className="inline-block px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-800 text-xs font-semibold capitalize">
                            {req.request_type}
                          </span>
                          <div>
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-medium capitalize ${
                                req.status === 'resolved'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : req.status === 'in_review'
                                    ? 'bg-sky-50 text-sky-700 border border-sky-200'
                                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                              }`}
                            >
                              {req.status.replace('_', ' ')}
                            </span>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 space-y-1">
                          <p className="text-xs text-slate-700 max-w-sm">
                            {req.details || 'No extra details provided'}
                          </p>
                          {req.admin_response && (
                            <p className="text-[11px] text-emerald-700 max-w-sm">
                              Officer response: {req.admin_response}
                            </p>
                          )}
                        </td>
                        <td className="px-5 py-3.5">
                          {req.status !== 'resolved' ? (
                            <div className="flex items-center justify-end gap-1.5">
                              {req.status === 'open' && (
                                <button
                                  type="button"
                                  onClick={() => openDpdpDialog(req, 'in_review')}
                                  disabled={actionBusy}
                                  className="px-2.5 py-1.5 rounded-lg bg-sky-50 text-sky-700 border border-sky-200 text-xs font-medium hover:bg-sky-100 disabled:opacity-50"
                                >
                                  Mark In Review
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openDpdpDialog(req, 'resolved')}
                                disabled={actionBusy}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-medium hover:bg-emerald-100 disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" /> Resolve
                              </button>
                            </div>
                          ) : (
                            <span className="block text-right text-xs text-slate-400">
                              {req.resolved_at
                                ? new Date(req.resolved_at).toLocaleDateString('en-IN')
                                : 'Resolved'}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {dpdpModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-xl overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <h2 className="font-semibold text-slate-900">
                {dpdpModal.status === 'resolved'
                  ? 'Resolve DPDP Request'
                  : 'Mark DPDP Request In Review'}
              </h2>
              <button
                type="button"
                onClick={() => setDpdpModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-sm text-slate-600">
                Updating <span className="font-semibold capitalize">{dpdpModal.req.request_type}</span>{' '}
                request for <span className="font-semibold text-slate-900">{dpdpModal.req.shop_name}</span>.
              </p>
              <label className="block">
                <span className="block text-xs font-medium text-slate-500 mb-1.5">
                  Officer response (shown to shopkeeper)
                </span>
                <textarea
                  rows={3}
                  value={dpdpNote}
                  onChange={(e) => setDpdpNote(e.target.value)}
                  placeholder="Record resolution or statutory retention note"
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
                  onClick={() => setDpdpModal(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void handleConfirmDpdpResolve()}
                  className="flex-1 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
                >
                  {actionBusy ? 'Saving...' : 'Update Request'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <footer className="border-t border-slate-200 bg-white py-4">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-1 text-xs text-slate-400">
          <span>BB.com Admin Portal</span>
          <span>&copy; 2026 BB.com &mdash; All rights reserved by BB.com since 2026.</span>
        </div>
      </footer>

      {reviewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-xl overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <h2 className="font-semibold text-slate-900">
                {reviewModal.decision === 'approved'
                  ? 'Approve Profile Change Request'
                  : 'Reject Profile Change Request'}
              </h2>
              <button
                type="button"
                onClick={() => setReviewModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-sm text-slate-600">
                {reviewModal.decision === 'approved'
                  ? 'Approve and immediately apply updated contact details for '
                  : 'Reject the requested contact update for '}
                <span className="font-semibold text-slate-900">{reviewModal.req.shop_name}</span>.
              </p>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <div>
                  <span className="text-slate-400 block">Requested mobile</span>
                  <span className="font-semibold text-slate-900">
                    {reviewModal.req.requested_phone || 'Unchanged'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Requested address</span>
                  <span className="font-semibold text-slate-900">
                    {reviewModal.req.requested_address || 'Unchanged'}
                  </span>
                </div>
              </div>
              <label className="block">
                <span className="block text-xs font-medium text-slate-500 mb-1.5">
                  Admin note (optional — shown to shop owner)
                </span>
                <textarea
                  rows={3}
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder={
                    reviewModal.decision === 'approved'
                      ? 'e.g. Verified and approved'
                      : 'e.g. Please provide valid local address details'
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
                  onClick={() => setReviewModal(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void handleConfirmReview()}
                  className={`flex-1 py-2.5 rounded-xl text-white text-sm font-medium disabled:opacity-50 ${reviewModal.decision === 'approved'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-red-600 hover:bg-red-700'
                    }`}
                >
                  {actionBusy
                    ? 'Saving...'
                    : reviewModal.decision === 'approved'
                      ? 'Approve & Apply'
                      : 'Reject Request'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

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
                  className={`flex-1 py-2.5 rounded-xl text-white text-sm font-medium disabled:opacity-50 ${statusModal.targetStatus === 'hold'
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

      {downloadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-xl overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center">
                  <PlatformIcon platform={downloadModal.platform} />
                </div>
                <div>
                  <h2 className="font-semibold text-slate-900 text-sm">
                    Edit {downloadModal.platform.toUpperCase()} Download URL
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Saved in <code className="font-mono">public.app_downloads</code>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDownloadModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 max-h-[80vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="block text-xs font-medium text-slate-500 mb-1">Display Title</span>
                  <input
                    value={dlTitle}
                    onChange={(e) => setDlTitle(e.target.value)}
                    placeholder="Android App"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs font-medium text-slate-500 mb-1">Subtitle / Format</span>
                  <input
                    value={dlSubtitle}
                    onChange={(e) => setDlSubtitle(e.target.value)}
                    placeholder="APK / Play Store"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  />
                </label>
              </div>
              <label className="block">
                <span className="block text-xs font-medium text-slate-500 mb-1">Download URL</span>
                <input
                  type="url"
                  value={dlUrl}
                  onChange={(e) => {
                    setDlUrl(e.target.value);
                    if (actionError) setActionError(null);
                  }}
                  placeholder="https://example.com/downloads/business-buddy.apk"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
                <span className="block text-[11px] text-slate-400 mt-1">
                  Supports <code className="font-mono">https://</code>, <code className="font-mono">http://</code>, or root-relative paths like{' '}
                  <code className="font-mono">/downloads/app.apk</code>. Leave blank to show Coming Soon.
                  {downloadModal.platform === 'desktop' && (
                    <>
                      {' '}
                      When uploading a new Desktop installer URL, bump{' '}
                      <strong>Version</strong> (e.g. <code className="font-mono">v1.0.1</code>) so installed Desktop apps automatically prompt users to update.
                    </>
                  )}
                </span>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="block text-xs font-medium text-slate-500 mb-1">Version</span>
                  <input
                    value={dlVersion}
                    onChange={(e) => setDlVersion(e.target.value)}
                    placeholder="v1.0.0"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs font-medium text-slate-500 mb-1">File Size</span>
                  <input
                    value={dlFileSize}
                    onChange={(e) => setDlFileSize(e.target.value)}
                    placeholder="4.9 MB"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  />
                </label>
              </div>
              <label className="block">
                <span className="block text-xs font-medium text-slate-500 mb-1">Release Notes</span>
                <textarea
                  rows={2}
                  value={dlNotes}
                  onChange={(e) => setDlNotes(e.target.value)}
                  placeholder="Key highlights or system requirements"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </label>
              <label className="flex items-center gap-2.5 pt-1 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={dlActive}
                  onChange={(e) => setDlActive(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span className="text-xs font-medium text-slate-700">
                  Show this platform on the public website download table
                </span>
              </label>
              {actionError && (
                <div className="p-3 rounded-lg bg-red-50 text-red-600 text-xs">
                  {actionError}
                </div>
              )}
              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setDownloadModal(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void handleSaveDownload()}
                  className="flex-1 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
                >
                  {actionBusy ? 'Saving...' : 'Save Download'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function PlatformIcon({ platform }: { platform: AppDownloadPlatform }) {
  if (platform === 'android') return <Smartphone className="w-4 h-4" />;
  if (platform === 'desktop') return <Monitor className="w-4 h-4" />;
  return <TabletSmartphone className="w-4 h-4" />;
}

function RequestStatusBadge({ status }: { status: ChangeRequestStatus }) {
  if (status === 'approved') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-medium">
        <CheckCircle2 className="w-3 h-3" /> Approved
      </span>
    );
  }
  if (status === 'rejected') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200 text-xs font-medium">
        <XCircle className="w-3 h-3" /> Rejected
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-xs font-medium">
      <Clock className="w-3 h-3" /> Pending
    </span>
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

