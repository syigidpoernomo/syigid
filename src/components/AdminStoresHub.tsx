import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArrowRight,
  Building2,
  Check,
  Edit3,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  MapPin,
  Package,
  Palette,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  Store,
  Trash2,
  Truck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  buildDefaultLegacyStorePlaceholder,
  LEGACY_STORE_ID,
  normalizeStoreCode,
  STORE_ACCENT_OPTIONS,
  type StoreJoinRequest,
  type StoreWorkspace,
} from '../services/storeWorkspaceService';
import type {
  RoleConfigMap,
  UserProfile,
  UserRole,
  WarehouseLocation,
} from '../types/multiStorage';
import type { AppAppearanceConfig } from '../services/themeConfigService';
import type { LoginConfig } from '../services/loginConfigService';
import { RoleModePanel } from './RoleModePanel';
import { AppearancePanel } from './AppearancePanel';
import { LoginAppearanceEditor } from './LoginAppearanceEditor';

type AdminHubTab = 'stores' | 'roles' | 'appearance';
type AppearanceSubTab = 'app-lobby' | 'login';

interface AdminStoresHubProps {
  stores: StoreWorkspace[];
  joinRequests: StoreJoinRequest[];
  cloudUsers: UserProfile[];
  userProfile: UserProfile;
  legacyMetrics: { skuCount: number; shipmentCount: number; saleCount: number };
  onEnterStore: (store: StoreWorkspace) => void;
  onSaveStore: (
    store: StoreWorkspace,
    options: { isNew: boolean; previousCode?: string; copySkusFromLegacy?: boolean }
  ) => Promise<void>;
  onDeleteStore: (store: StoreWorkspace) => Promise<void>;
  onApproveJoinRequest: (req: StoreJoinRequest, store: StoreWorkspace) => Promise<void>;
  onRejectJoinRequest: (reqId: string) => Promise<void>;
  onSyncStaffStores?: () => Promise<number>;
  onSignOut: () => void;
  // Admin-centralized Role Mode props
  authReady: boolean;
  signingIn: boolean;
  onSignIn: () => void;
  cloudLocations: WarehouseLocation[];
  roleModeEnabled: boolean;
  onToggleRoleMode: (enabled: boolean) => void;
  roleConfigs: RoleConfigMap;
  onUpdateRoleConfigs: (next: RoleConfigMap) => void;
  onResetRoleConfigs: () => void;
  previewRole: UserRole | null;
  onChangePreviewRole: (role: UserRole | null) => void;
  previewBoothId: string | null;
  onChangePreviewBoothId: (boothId: string | null) => void;
  // Admin-centralized Appearance & Lobby props
  appearanceConfig: AppAppearanceConfig;
  onChangeAppearanceConfig: (next: AppAppearanceConfig) => void;
  onOpenFullLobbyPreview: () => void;
  // Admin-centralized Login Appearance props
  loginConfig: LoginConfig;
  onChangeLoginConfig: (next: LoginConfig) => void;
}

interface StoreFormState {
  id: string;
  isNew: boolean;
  previousCode?: string;
  storageMode: 'legacy' | 'scoped';
  name: string;
  code: string;
  city: string;
  accentColor: string;
  allowedEmailsText: string;
  notes: string;
  copySkusFromLegacy: boolean;
}

export const AdminStoresHub: React.FC<AdminStoresHubProps> = ({
  stores,
  joinRequests,
  cloudUsers,
  userProfile,
  legacyMetrics,
  onEnterStore,
  onSaveStore,
  onDeleteStore,
  onApproveJoinRequest,
  onRejectJoinRequest,
  onSyncStaffStores,
  onSignOut,
  authReady,
  signingIn,
  onSignIn,
  cloudLocations,
  roleModeEnabled,
  onToggleRoleMode,
  roleConfigs,
  onUpdateRoleConfigs,
  onResetRoleConfigs,
  previewRole,
  onChangePreviewRole,
  previewBoothId,
  onChangePreviewBoothId,
  appearanceConfig,
  onChangeAppearanceConfig,
  onOpenFullLobbyPreview,
  loginConfig,
  onChangeLoginConfig,
}) => {
  const [activeTab, setActiveTab] = useState<AdminHubTab>('stores');
  const [appearanceSubTab, setAppearanceSubTab] = useState<AppearanceSubTab>('app-lobby');
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<'ACTIVE' | 'ARCHIVED' | 'ALL'>('ACTIVE');
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<StoreFormState | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [processingReqId, setProcessingReqId] = useState<string | null>(null);
  const [syncingStaffStores, setSyncingStaffStores] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const pendingUsersCount = useMemo(
    () => cloudUsers.filter((u) => u.role === 'PENDING').length,
    [cloudUsers]
  );

  // Ensure the existing dataset always appears equally as "Toko 1" (or whatever Admin renames it to)
  const mergedStores = useMemo<StoreWorkspace[]>(() => {
    const hasLegacy = stores.some((s) => s.storageMode === 'legacy' || s.id === LEGACY_STORE_ID);
    const list = hasLegacy ? [...stores] : [buildDefaultLegacyStorePlaceholder(), ...stores];
    return list.map((s) =>
      s.storageMode === 'legacy'
        ? {
            ...s,
            skuCount: legacyMetrics.skuCount || s.skuCount,
            shipmentCount: legacyMetrics.shipmentCount || s.shipmentCount,
            saleCount: legacyMetrics.saleCount || s.saleCount,
          }
        : s
    );
  }, [stores, legacyMetrics]);

  const filteredStores = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mergedStores
      .filter((s) => (filterStatus === 'ALL' ? true : s.status === filterStatus))
      .filter((s) => {
        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          s.code.toLowerCase().includes(q) ||
          s.city.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'ACTIVE' ? -1 : 1;
        return a.name.localeCompare(b.name, 'id');
      });
  }, [mergedStores, search, filterStatus]);

  const pendingRequests = useMemo(
    () => joinRequests.filter((r) => r.status === 'PENDING'),
    [joinRequests]
  );

  const knownTeamEmails = useMemo(
    () =>
      Array.from(
        new Set(
          cloudUsers
            .filter((u) => u.email && u.role !== 'SUPER_ADMIN')
            .map((u) => u.email.trim().toLowerCase())
        )
      ),
    [cloudUsers]
  );

  const totals = useMemo(() => {
    const activeList = mergedStores.filter((s) => s.status === 'ACTIVE');
    return {
      activeStores: activeList.length,
      totalSkus: activeList.reduce((acc, s) => acc + s.skuCount, 0),
      totalShipments: activeList.reduce((acc, s) => acc + s.shipmentCount, 0),
      totalSales: activeList.reduce((acc, s) => acc + s.saleCount, 0),
    };
  }, [mergedStores]);

  const openCreate = () => {
    setFeedback(null);
    setForm({
      id: '',
      isNew: true,
      storageMode: 'scoped',
      name: '',
      code: '',
      city: '',
      accentColor: STORE_ACCENT_OPTIONS[mergedStores.length % STORE_ACCENT_OPTIONS.length],
      allowedEmailsText: '',
      notes: '',
      copySkusFromLegacy: legacyMetrics.skuCount > 0,
    });
    setFormOpen(true);
  };

  const openEdit = (st: StoreWorkspace) => {
    setFeedback(null);
    const existsInCloud = stores.some((x) => x.id === st.id);
    setForm({
      id: st.id,
      isNew: !existsInCloud,
      previousCode: existsInCloud ? st.code : undefined,
      storageMode: st.storageMode,
      name: st.name,
      code: st.code,
      city: st.city,
      accentColor: st.accentColor,
      allowedEmailsText: st.allowedEmails.join(', '),
      notes: st.notes,
      copySkusFromLegacy: false,
    });
    setFormOpen(true);
  };

  const toggleEmailChip = (email: string) => {
    if (!form) return;
    const clean = email.trim().toLowerCase();
    const list = form.allowedEmailsText
      .split(/[,\n;]+/)
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    const next = list.includes(clean) ? list.filter((e) => e !== clean) : [...list, clean];
    setForm({ ...form, allowedEmailsText: next.join(', ') });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setFeedback(null);

    const cleanCode = normalizeStoreCode(form.code);
    if (!form.name.trim() || cleanCode.length < 2) {
      setFeedback({
        type: 'err',
        text: 'Nama Toko dan Kode Toko (minimal 2 karakter) wajib diisi.',
      });
      return;
    }

    const allowedEmails = Array.from(
      new Set(
        form.allowedEmailsText
          .split(/[,\n;]+/)
          .map((item) => item.trim().toLowerCase())
          .filter((item) => item.includes('@'))
      )
    );

    setSubmitting(true);
    try {
      await onSaveStore(
        {
          id: form.id,
          name: form.name.trim(),
          code: cleanCode,
          city: form.city.trim(),
          accentColor: form.accentColor,
          status: 'ACTIVE',
          storageMode: form.storageMode,
          allowedEmails,
          skuCount: form.storageMode === 'legacy' ? legacyMetrics.skuCount : 0,
          shipmentCount: form.storageMode === 'legacy' ? legacyMetrics.shipmentCount : 0,
          saleCount: form.storageMode === 'legacy' ? legacyMetrics.saleCount : 0,
          notes: form.notes.trim(),
        },
        {
          isNew: form.isNew,
          previousCode: form.previousCode,
          copySkusFromLegacy: form.isNew && form.storageMode === 'scoped' && form.copySkusFromLegacy,
        }
      );
      setFormOpen(false);
      setForm(null);
      setFeedback({
        type: 'ok',
        text: `Toko "${form.name.trim()}" (${cleanCode}) berhasil disimpan.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error && !err.message.trim().startsWith('{')
            ? err.message
            : 'Gagal menyimpan data toko.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleArchive = async (st: StoreWorkspace) => {
    setFeedback(null);
    const existsInCloud = stores.some((x) => x.id === st.id);
    try {
      await onSaveStore(
        {
          ...st,
          status: st.status === 'ACTIVE' ? 'ARCHIVED' : 'ACTIVE',
        },
        { isNew: !existsInCloud, previousCode: existsInCloud ? st.code : undefined }
      );
      setFeedback({
        type: 'ok',
        text:
          st.status === 'ACTIVE'
            ? `Toko "${st.name}" dipindahkan ke arsip.`
            : `Toko "${st.name}" diaktifkan kembali.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error && !err.message.trim().startsWith('{')
            ? err.message
            : 'Gagal memperbarui status toko.',
      });
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                Menu
              </h1>
              <p className="text-[11px] text-slate-500 truncate">
                Panel Developer · {userProfile.displayName} ({userProfile.email})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeTab === 'stores' && (
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800"
              >
                <Plus className="w-4 h-4" />
                <span className="hidden sm:inline">Tambah Toko</span>
                <span className="sm:hidden">Toko</span>
              </button>
            )}
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </div>

        {/* Admin Panel Tab Navigation */}
        <div className="border-t border-slate-100 bg-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center gap-1 overflow-x-auto no-scrollbar">
            {(
              [
                {
                  id: 'stores' as AdminHubTab,
                  label: 'Menu',
                  icon: Building2,
                  badge: pendingRequests.length,
                },
                {
                  id: 'roles' as AdminHubTab,
                  label: 'Authorized',
                  icon: ShieldCheck,
                  badge: pendingUsersCount,
                },
                {
                  id: 'appearance' as AdminHubTab,
                  label: 'Tampilan',
                  icon: Palette,
                  badge: 0,
                },
              ]
            ).map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative inline-flex items-center gap-1.5 px-3.5 py-3 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors ${
                    isActive
                      ? 'border-slate-900 text-slate-900'
                      : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{tab.label}</span>
                  {tab.badge > 0 && (
                    <span className="ml-0.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold bg-amber-500 text-white tabular-nums">
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {activeTab === 'roles' && (
          <RoleModePanel
            authReady={authReady}
            isSignedIn={true}
            signingIn={signingIn}
            userProfile={userProfile}
            onSignIn={onSignIn}
            onSignOut={onSignOut}
            locations={cloudLocations}
            allBooths={[]}
            allUsers={cloudUsers}
            roleModeEnabled={roleModeEnabled}
            onToggleRoleMode={onToggleRoleMode}
            roleConfigs={roleConfigs}
            onUpdateRoleConfigs={onUpdateRoleConfigs}
            onResetRoleConfigs={onResetRoleConfigs}
            previewRole={previewRole}
            onChangePreviewRole={onChangePreviewRole}
            previewBoothId={previewBoothId}
            onChangePreviewBoothId={onChangePreviewBoothId}
            eventName="Panel Developer (Semua Toko)"
          />
        )}

        {activeTab === 'appearance' && (
          <div className="space-y-4">
            <div className="inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl">
              <button
                type="button"
                onClick={() => setAppearanceSubTab('app-lobby')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
                  appearanceSubTab === 'app-lobby'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Palette className="w-3.5 h-3.5" />
                Tema Aplikasi &amp; Lobby
              </button>
              <button
                type="button"
                onClick={() => setAppearanceSubTab('login')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
                  appearanceSubTab === 'login'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <LogIn className="w-3.5 h-3.5" />
                Halaman Login
              </button>
            </div>

            {appearanceSubTab === 'app-lobby' ? (
              <AppearancePanel
                appearance={appearanceConfig}
                onChangeAppearance={onChangeAppearanceConfig}
                canEditGlobal={true}
                canEditLobby={true}
                ownerUid={userProfile.uid}
                ownerEmail={userProfile.email}
                onOpenFullLobbyPreview={onOpenFullLobbyPreview}
              />
            ) : (
              <LoginAppearanceEditor
                loginConfig={loginConfig}
                onChangeLoginConfig={onChangeLoginConfig}
                ownerUid={userProfile.uid}
              />
            )}
          </div>
        )}

        {activeTab === 'stores' && (
          <>
        {/* Global Overview Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">
              <Store className="w-4 h-4 text-slate-400" />
              Toko Aktif
            </div>
            <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
              {totals.activeStores}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">
              <Package className="w-4 h-4 text-slate-400" />
              Total SKU Tercatat
            </div>
            <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
              {totals.totalSkus}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">
              <Truck className="w-4 h-4 text-slate-400" />
              Total Pengiriman
            </div>
            <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
              {totals.totalShipments}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">
              <ShoppingBag className="w-4 h-4 text-slate-400" />
              Transaksi Penjualan
            </div>
            <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
              {totals.totalSales}
            </div>
          </div>
        </div>

        {/* Store ID Isolation Sync Prompt (for legacy staff profiles missing storeId) */}
        {(() => {
          if (!onSyncStaffStores) return null;
          const storeAllowedMap = new Map<string, Set<string>>();
          const knownEmailSet = new Set<string>();
          mergedStores.forEach((s) => {
            const set = new Set<string>();
            s.allowedEmails.forEach((raw) => {
              const e = raw.trim().toLowerCase();
              if (!e) return;
              set.add(e);
              knownEmailSet.add(e);
            });
            storeAllowedMap.set(s.id, set);
          });
          const unsyncedCount = cloudUsers.filter((u) => {
            if (u.role === 'SUPER_ADMIN') return false;
            const e = (u.email || '').trim().toLowerCase();
            if (!knownEmailSet.has(e)) return false;
            if (!u.storeId) return true;
            return !storeAllowedMap.get(u.storeId)?.has(e);
          }).length;
          if (unsyncedCount === 0) return null;
          return (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="text-amber-950">
                <strong>Penguncian Toko Database:</strong> Ada{' '}
                <strong>{unsyncedCount} akun staf</strong> yang profilnya belum terkunci ke ID
                toko masing-masing. Klik sinkron untuk mengaktifkan isolasi database penuh.
              </div>
              <button
                type="button"
                disabled={syncingStaffStores}
                onClick={async () => {
                  setSyncingStaffStores(true);
                  setFeedback(null);
                  try {
                    const count = await onSyncStaffStores();
                    setFeedback({
                      type: 'ok',
                      text: `${count} profil staf berhasil dikunci ke toko masing-masing di database.`,
                    });
                  } catch (err) {
                    setFeedback({
                      type: 'err',
                      text:
                        err instanceof Error && !err.message.trim().startsWith('{')
                          ? err.message
                          : 'Gagal menyinkronkan penguncian toko staf.',
                    });
                  } finally {
                    setSyncingStaffStores(false);
                  }
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-700 text-white font-semibold hover:bg-amber-800 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {syncingStaffStores ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5" />
                )}
                Sinkronkan Toko Staf ({unsyncedCount})
              </button>
            </div>
          );
        })()}

        {/* Feedback Banner */}
        {feedback && (
          <div
            className={`px-4 py-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
              feedback.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            <div className="flex items-center gap-2">
              {feedback.type === 'ok' ? (
                <Check className="w-4 h-4 shrink-0" />
              ) : (
                <X className="w-4 h-4 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="font-semibold hover:underline shrink-0"
            >
              Tutup
            </button>
          </div>
        )}

        {/* Pending Join Requests */}
        {pendingRequests.length > 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-amber-950">
              <UserCheck className="w-4 h-4 text-amber-700" />
              Permintaan Akses Kode Toko ({pendingRequests.length})
            </div>
            <div className="space-y-2">
              {pendingRequests.map((req) => {
                const targetStore = mergedStores.find((s) => s.id === req.storeId);
                const busy = processingReqId === req.id;
                return (
                  <div
                    key={req.id}
                    className="bg-white border border-amber-200 rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="font-bold text-slate-900">
                        {req.displayName}{' '}
                        <span className="font-normal text-slate-500">({req.email})</span>
                      </div>
                      <div className="text-slate-600">
                        Meminta masuk ke <strong>{req.storeName}</strong> ({req.storeCode})
                        {req.note ? ` · "${req.note}"` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busy || !targetStore}
                        onClick={async () => {
                          if (!targetStore) return;
                          setProcessingReqId(req.id);
                          try {
                            await onApproveJoinRequest(req, targetStore);
                            setFeedback({
                              type: 'ok',
                              text: `${req.email} disetujui masuk ke ${targetStore.name}.`,
                            });
                          } finally {
                            setProcessingReqId(null);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-semibold hover:bg-emerald-800 disabled:opacity-50"
                      >
                        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                        Setujui
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setProcessingReqId(req.id);
                          try {
                            await onRejectJoinRequest(req.id);
                          } finally {
                            setProcessingReqId(null);
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 font-medium hover:bg-slate-50 disabled:opacity-50"
                      >
                        Tolak
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Create / Edit Store Form */}
        {formOpen && form && (
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="bg-white border border-slate-300 rounded-2xl p-5 space-y-4 shadow-sm"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-sm font-bold text-slate-900">
                {form.isNew ? 'Tambah Toko Baru' : `Edit Toko: ${form.name}`}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false);
                  setForm(null);
                }}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-semibold text-slate-700">Nama Toko *</span>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={form.name}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    setForm((p) =>
                      p
                        ? {
                            ...p,
                            name: nextName,
                            code:
                              p.isNew && !p.previousCode && p.code === ''
                                ? ''
                                : p.code,
                          }
                        : p
                    );
                  }}
                  placeholder="Mis. Toko Bandung"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-slate-700">Kode Toko (Login Tim) *</span>
                <input
                  type="text"
                  required
                  maxLength={24}
                  value={form.code}
                  onChange={(e) =>
                    setForm((p) => (p ? { ...p, code: e.target.value.toUpperCase() } : p))
                  }
                  placeholder="Mis. BDG-01"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg uppercase font-semibold tracking-wide"
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold text-slate-700">Kota / Lokasi</span>
                <input
                  type="text"
                  maxLength={80}
                  value={form.city}
                  onChange={(e) => setForm((p) => (p ? { ...p, city: e.target.value } : p))}
                  placeholder="Mis. Bandung"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
                />
              </label>

              <div className="space-y-1">
                <span className="font-semibold text-slate-700 block">Warna Penanda</span>
                <div className="flex items-center gap-1.5 pt-1.5">
                  {STORE_ACCENT_OPTIONS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setForm((p) => (p ? { ...p, accentColor: hex } : p))}
                      className={`w-6 h-6 rounded-full border transition-transform ${
                        form.accentColor === hex
                          ? 'scale-110 ring-2 ring-slate-900 ring-offset-1 border-white'
                          : 'border-black/15'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <label className="block space-y-1">
                <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" />
                  Email Tim Toko (pisahkan dengan koma — bisa langsung masuk pakai Kode Toko)
                </span>
                <textarea
                  rows={2}
                  value={form.allowedEmailsText}
                  onChange={(e) =>
                    setForm((p) => (p ? { ...p, allowedEmailsText: e.target.value } : p))
                  }
                  placeholder="staf.bandung@gmail.com, gudang.bandung@gmail.com"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg resize-none"
                />
              </label>
              {knownTeamEmails.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {knownTeamEmails.map((em) => {
                    const selected = form.allowedEmailsText
                      .toLowerCase()
                      .split(/[,\n;]+/)
                      .map((x) => x.trim())
                      .includes(em);
                    return (
                      <button
                        key={em}
                        type="button"
                        onClick={() => toggleEmailChip(em)}
                        className={`px-2.5 py-0.5 text-[11px] rounded-full border transition-colors ${
                          selected
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {selected ? '✓ ' : '+ '}
                        {em}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-slate-700">Catatan (Opsional)</span>
              <input
                type="text"
                maxLength={300}
                value={form.notes}
                onChange={(e) => setForm((p) => (p ? { ...p, notes: e.target.value } : p))}
                placeholder="PIC toko, kontak, atau catatan operasional"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
              />
            </label>

            {form.isNew && form.storageMode === 'scoped' && legacyMetrics.skuCount > 0 && (
              <label className="flex items-start gap-2.5 bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.copySkusFromLegacy}
                  onChange={(e) =>
                    setForm((p) => (p ? { ...p, copySkusFromLegacy: e.target.checked } : p))
                  }
                  className="mt-0.5 rounded border-slate-300"
                />
                <span>
                  <strong>Salin daftar SKU/Produk yang ada ({legacyMetrics.skuCount} SKU)</strong>
                  <span className="block text-slate-500 mt-0.5">
                    Hanya nama, barcode, dan PLU yang disalin. Semua stok dan transaksi toko baru mulai dari 0.
                  </span>
                </span>
              </label>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false);
                  setForm(null);
                }}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {form.isNew ? 'Simpan Toko' : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
        )}

        {/* Filter & Search Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama toko, kode toko, atau kota..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
          </div>
          <div className="flex items-center gap-1.5 bg-white border border-slate-200 p-1 rounded-xl self-start">
            {(['ACTIVE', 'ARCHIVED', 'ALL'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setFilterStatus(status)}
                className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors ${
                  filterStatus === status
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {status === 'ACTIVE' ? 'Aktif' : status === 'ARCHIVED' ? 'Arsip' : 'Semua'}
              </button>
            ))}
          </div>
        </div>

        {/* Equal Store Cards Grid */}
        {filteredStores.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-xs text-slate-500">
            Tidak ada toko yang cocok dengan pencarian atau filter saat ini.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredStores.map((st) => (
              <div
                key={st.id}
                className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col hover:border-slate-300 transition-colors"
              >
                <div className="h-1.5 w-full" style={{ backgroundColor: st.accentColor }} />
                <div className="p-5 flex-1 flex flex-col gap-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <h3 className="text-base font-bold text-slate-900 truncate">{st.name}</h3>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                          <KeyRound className="w-3.5 h-3.5 text-slate-400" />
                          {st.code}
                        </span>
                        {st.city && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-slate-400" />
                            {st.city}
                          </span>
                        )}
                      </div>
                    </div>
                    {st.status === 'ARCHIVED' && (
                      <span className="px-2 py-0.5 text-[10px] font-semibold bg-slate-100 text-slate-600 rounded-md shrink-0">
                        Arsip
                      </span>
                    )}
                  </div>

                  {/* Quick store stats */}
                  <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 rounded-xl p-2.5 border border-slate-100">
                    <div>
                      <div className="text-sm font-bold text-slate-900 tabular-nums">
                        {st.skuCount}
                      </div>
                      <div className="text-[10px] text-slate-500">SKU</div>
                    </div>
                    <div className="border-x border-slate-200">
                      <div className="text-sm font-bold text-slate-900 tabular-nums">
                        {st.shipmentCount}
                      </div>
                      <div className="text-[10px] text-slate-500">Kirim</div>
                    </div>
                    <div>
                      <div className="text-sm font-bold text-slate-900 tabular-nums">
                        {st.saleCount}
                      </div>
                      <div className="text-[10px] text-slate-500">Jual</div>
                    </div>
                  </div>

                  {st.notes && (
                    <p className="text-[11px] text-slate-500 line-clamp-2">{st.notes}</p>
                  )}

                  <div className="mt-auto space-y-3 pt-2 border-t border-slate-100">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>
                        Tim toko:{' '}
                        <strong className="text-slate-700">
                          {st.allowedEmails.length > 0
                            ? `${st.allowedEmails.length} email`
                            : 'Belum diatur'}
                        </strong>
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onEnterStore(st)}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold rounded-xl text-white hover:opacity-95 transition-opacity"
                      style={{ backgroundColor: st.accentColor }}
                    >
                      Masuk ke Toko
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>

                    <div className="flex items-center justify-end gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => openEdit(st)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
                      >
                        <Edit3 className="w-3 h-3" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleArchive(st)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
                      >
                        <Archive className="w-3 h-3" />
                        {st.status === 'ACTIVE' ? 'Arsip' : 'Aktifkan'}
                      </button>
                      {st.storageMode === 'scoped' &&
                        (confirmDeleteId === st.id ? (
                          <button
                            type="button"
                            onClick={async () => {
                              await onDeleteStore(st);
                              setConfirmDeleteId(null);
                              setFeedback({
                                type: 'ok',
                                text: `Toko "${st.name}" telah dihapus.`,
                              });
                            }}
                            className="px-2.5 py-1 rounded-lg bg-red-600 text-white font-semibold"
                          >
                            Yakin Hapus
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(st.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-200 text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="w-3 h-3" />
                            Hapus
                          </button>
                        ))}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
          </>
        )}
      </main>
    </div>
  );
};
