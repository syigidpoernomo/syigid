import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Edit3,
  Eye,
  LayoutGrid,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserCircle2,
  Users,
  AlertTriangle,
  Store,
} from 'lucide-react';
import type { BoothProfile } from '../types/stock';
import {
  DEFAULT_ROLE_CONFIGS,
  ROLE_LABELS,
  mergeRoleConfigs,
  type BoothAccessScope,
  type RoleConfigMap,
  type RolePermissionsConfig,
  type UserProfile,
  type UserRole,
  type WarehouseLocation,
} from '../types/multiStorage';
import {
  bootstrapDefaultWarehouses,
  createBoothLocation,
  createMultipleBooths,
  deleteBoothLocation,
  deleteUserAccount,
  updateLocationDetails,
  updateUserRoleAndBooths,
} from '../services/multiStorageService';
import { GoogleSignInButton } from './GoogleSignInButton';
import { InputReviewModal, type ReviewPayload } from './InputReviewModal';

interface RoleModePanelProps {
  authReady: boolean;
  isSignedIn: boolean;
  signingIn: boolean;
  userProfile: UserProfile | null;
  onSignIn: () => void;
  onSignOut: () => void;
  locations: WarehouseLocation[];
  allBooths?: BoothProfile[];
  allUsers: UserProfile[];
  roleModeEnabled: boolean;
  onToggleRoleMode: (enabled: boolean) => void;
  roleConfigs?: RoleConfigMap;
  onUpdateRoleConfigs?: (next: RoleConfigMap) => void;
  onResetRoleConfigs?: () => void;
  previewRole: UserRole | null;
  onChangePreviewRole: (role: UserRole | null) => void;
  previewBoothId?: string | null;
  onChangePreviewBoothId?: (boothId: string | null) => void;
  eventName: string;
}

type RoleInnerTab = 'team' | 'booth-pics' | 'matrix' | 'booths';

const EDITABLE_ROLE_ORDER: UserRole[] = [
  'ADMIN_GUDANG_TOKO',
  'STAFF_GUDANG_EVENT',
  'STAFF_BOOTH',
  'SUPERVISOR_EVENT',
  'TRANSPORTER',
  'SUPER_ADMIN',
  'PENDING',
];

const MENU_CHECKBOX_ITEMS: Array<{
  key: keyof Omit<
    RolePermissionsConfig,
    | 'storageBooth'
    | 'manageRoles'
    | 'eventSettings'
    | 'confirmEventReceipt'
    | 'confirmBoothReceipt'
    | 'manageBoothSkus'
    | 'whitewashEvent'
  >;
  label: string;
}> = [
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'storageToko', label: 'Storage Toko' },
  { key: 'storageEvent', label: 'Storage Event' },
  { key: 'fileInput', label: 'Barang Masuk' },
  { key: 'dailyStock', label: 'Stok Harian' },
  { key: 'finalStock', label: 'Stok Akhir' },
  { key: 'sales', label: 'Penjualan' },
  { key: 'jastiper', label: 'Jastiper' },
  { key: 'outbound', label: 'Barang Keluar' },
  { key: 'transporter', label: 'Pengiriman' },
  { key: 'activityLog', label: 'Log Aktivitas' },
];

const ACTION_CHECKBOX_ITEMS: Array<{
  key:
    | 'eventSettings'
    | 'confirmEventReceipt'
    | 'confirmBoothReceipt'
    | 'manageBoothSkus'
    | 'whitewashEvent';
  label: string;
}> = [
  { key: 'eventSettings', label: 'Pengaturan Event & Booth' },
  { key: 'confirmEventReceipt', label: 'Terima & Kirim Event' },
  { key: 'confirmBoothReceipt', label: 'Terima Barang Booth' },
  { key: 'manageBoothSkus', label: 'Atur Barang (SKU) Booth' },
  { key: 'whitewashEvent', label: 'Pemutihan Event' },
];

export const RoleModePanel: React.FC<RoleModePanelProps> = ({
  authReady,
  isSignedIn,
  signingIn,
  userProfile,
  onSignIn,
  onSignOut,
  locations,
  allBooths = [],
  allUsers,
  roleModeEnabled,
  onToggleRoleMode,
  roleConfigs = DEFAULT_ROLE_CONFIGS,
  onUpdateRoleConfigs,
  onResetRoleConfigs,
  previewRole,
  onChangePreviewRole,
  previewBoothId,
  onChangePreviewBoothId,
  eventName,
}) => {
  const [innerTab, setInnerTab] = useState<RoleInnerTab>('matrix');
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [reviewPayload, setReviewPayload] = useState<ReviewPayload | null>(null);
  const [assignPickByBoothId, setAssignPickByBoothId] = useState<Record<string, string>>({});
  const [lastSavedRoleKey, setLastSavedRoleKey] = useState<UserRole | null>(null);
  const [draftRoleConfigs, setDraftRoleConfigs] = useState<RoleConfigMap>(() =>
    mergeRoleConfigs(roleConfigs)
  );

  React.useEffect(() => {
    setDraftRoleConfigs(mergeRoleConfigs(roleConfigs));
  }, [roleConfigs]);

  const commitRoleConfigUpdate = (
    roleKey: UserRole,
    updater: (prev: RoleConfigMap[UserRole]) => RoleConfigMap[UserRole]
  ) => {
    const nextDraft: RoleConfigMap = {
      ...draftRoleConfigs,
      [roleKey]: updater(draftRoleConfigs[roleKey]),
    };
    const normalized = mergeRoleConfigs(nextDraft);
    setDraftRoleConfigs(normalized);
    onUpdateRoleConfigs?.(normalized);
    setLastSavedRoleKey(roleKey);
  };

  const roleLabels = useMemo<Record<UserRole, string>>(() => {
    const map = { ...ROLE_LABELS };
    EDITABLE_ROLE_ORDER.forEach((r) => {
      if (roleConfigs[r]?.label?.trim()) {
        map[r] = roleConfigs[r].label.trim();
      }
    });
    return map;
  }, [roleConfigs]);

  // User Role Draft State
  const [roleDrafts, setRoleDrafts] = useState<
    Record<
      string,
      { role: UserRole; assignedBoothIds: string[]; isActive: boolean; displayName: string }
    >
  >({});
  const [eventLockExpandedByUid, setEventLockExpandedByUid] = useState<Record<string, boolean>>({});

  // Booth Management State
  const [newBoothName, setNewBoothName] = useState('');
  const [newBoothCode, setNewBoothCode] = useState('');
  const [newBoothAddress, setNewBoothAddress] = useState('');
  const [editingLocId, setEditingLocId] = useState<string | null>(null);
  const [confirmDeleteBoothId, setConfirmDeleteBoothId] = useState<string | null>(null);
  const [editLocForm, setEditLocForm] = useState({
    name: '',
    code: '',
    address: '',
    isActive: true,
    hasOwnEventStorage: false,
  });

  const isAdmin = userProfile?.role === 'SUPER_ADMIN';
  const isSupervisor = userProfile?.role === 'SUPERVISOR_EVENT';
  const canManageBooths = isAdmin || isSupervisor;
  const canToggleGlobalRoleMode = !userProfile || isAdmin;
  const canEditRoleDefinitions = !userProfile || isAdmin;
  const canUsePreviewSwitcher = (!userProfile || isAdmin) && roleModeEnabled;

  const boothLocations = useMemo(
    () =>
      locations
        .filter((l) => l.type === 'BOOTH')
        .sort((a, b) => a.code.localeCompare(b.code, 'id-ID', { numeric: true })),
    [locations]
  );

  const activeBooths = useMemo(
    () => boothLocations.filter((b) => b.isActive),
    [boothLocations]
  );

  const unifiedActiveBooths = useMemo<BoothProfile[]>(() => {
    if (allBooths.length > 0) {
      return allBooths.filter((b) => b.isActive);
    }
    return activeBooths.map((l) => ({
      id: l.id,
      code: l.code,
      name: l.name,
      address: l.address,
      isActive: l.isActive,
      createdAt: l.createdAt || '',
      source: 'cloud' as const,
      allowedItemIds: l.allowedItemIds,
    }));
  }, [allBooths, activeBooths]);

  const sortedUsers = useMemo(() => {
    return [...allUsers].sort((a, b) => {
      if (a.role === 'PENDING' && b.role !== 'PENDING') return -1;
      if (b.role === 'PENDING' && a.role !== 'PENDING') return 1;
      return a.displayName.localeCompare(b.displayName, 'id-ID');
    });
  }, [allUsers]);

  const pendingCount = useMemo(
    () => allUsers.filter((u) => u.role === 'PENDING' || !u.isActive).length,
    [allUsers]
  );

  const runAction = async (label: string, fn: () => Promise<void>, successText: string) => {
    setBanner(null);
    setBusyMsg(label);
    try {
      await fn();
      setBanner({ type: 'success', text: successText });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Terjadi kesalahan saat menyimpan ke server.';
      setBanner({ type: 'error', text: msg });
    } finally {
      setBusyMsg(null);
    }
  };

  if (!authReady) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 flex flex-col items-center justify-center gap-3 text-slate-500">
        <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
        <span className="text-sm font-medium">Menyiapkan koneksi Authorized...</span>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & Main Role Mode Switch */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">Pengaturan Authorized</h2>
                <p className="text-xs text-slate-500">
                  Atur hak akses tim secara real-time untuk event <strong>{eventName}</strong>.
                </p>
              </div>
            </div>
          </div>

          {canToggleGlobalRoleMode && (
            <div className="flex items-center justify-between sm:justify-end gap-3 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl shrink-0">
              <div className="text-left sm:text-right">
                <div className="text-xs font-semibold text-slate-900">
                  Status Pembatasan Authorized
                </div>
                <div className="text-[11px] text-slate-500">
                  {roleModeEnabled
                    ? 'Aktif — menu menyesuaikan peran tiap akun'
                    : 'Nonaktif — semua menu terbuka bebas'}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={roleModeEnabled}
                onClick={() => onToggleRoleMode(!roleModeEnabled)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                  roleModeEnabled ? 'bg-blue-700' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                    roleModeEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          )}
        </div>

        {/* Active Account Card */}
        {!isSignedIn || !userProfile ? (
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-slate-900">
                Masuk dengan Google untuk Sinkronisasi Role Tim
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed max-w-xl">
                Login agar peran akun Anda terdeteksi otomatis dari HP maupun laptop. Admin dapat
                menetapkan peran setiap staf (Admin, Supervisor, PIC Event, atau PIC Booth) secara
                real-time.
              </p>
            </div>
            <div className="shrink-0">
              <GoogleSignInButton onClick={onSignIn} disabled={signingIn} />
            </div>
          </div>
        ) : !userProfile.isActive || userProfile.role === 'PENDING' ? (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-amber-950">
                  Akun Menunggu Penetapan Role oleh Admin
                </h3>
                <p className="text-xs text-amber-900/90 leading-relaxed">
                  Anda masuk sebagai <strong>{userProfile.displayName}</strong> ({userProfile.email}
                  ). Minta <strong>Admin PIC Event</strong> atau <strong>Developer</strong> membuka
                  menu <strong>Authorized</strong> untuk mengaktifkan role Anda. Akses akan otomatis
                  terbuka begitu disimpan.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-amber-900 bg-white border border-amber-300 rounded-lg hover:bg-amber-100 shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Keluar
            </button>
          </div>
        ) : (
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-blue-100 text-blue-800 flex items-center justify-center shrink-0">
                <UserCircle2 className="w-5 h-5" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900 truncate">
                    {userProfile.displayName}
                  </span>
                  <span className="px-2 py-0.5 text-[11px] font-semibold bg-blue-100 text-blue-800 border border-blue-200 rounded">
                    {roleLabels[userProfile.role]}
                  </span>
                </div>
                <div className="text-xs text-slate-500 truncate">{userProfile.email}</div>
                <div className="text-[11px] text-slate-600">
                  {roleConfigs[userProfile.role]?.description}
                </div>
                {userProfile.role === 'STAFF_BOOTH' && (
                  <div className="text-[11px] text-blue-800 pt-0.5">
                    Booth ditugaskan:{' '}
                    <strong>
                      {userProfile.assignedBoothIds.length > 0
                        ? userProfile.assignedBoothIds
                            .map((id) => locations.find((l) => l.id === id)?.name || id)
                            .join(', ')
                        : 'Belum ditentukan Admin'}
                    </strong>
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Keluar Akun
            </button>
          </div>
        )}

        {/* Admin Live Role Preview Switcher */}
        {canUsePreviewSwitcher && (
          <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Eye className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-semibold text-blue-950">
                  Pratinjau / Simulasi Authorized &amp; PIC Booth (Per Brand)
                </div>
                <div className="text-[11px] text-blue-900/80">
                  Lihat aplikasi persis seperti yang dilihat PIC Booth tertentu (hanya melihat
                  Booth &amp; Brand miliknya sendiri) atau staf gudang lain.
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <select
                value={previewRole || ''}
                onChange={(e) =>
                  onChangePreviewRole(e.target.value ? (e.target.value as UserRole) : null)
                }
                className="px-2.5 py-1.5 text-xs bg-white border border-blue-300 rounded-lg text-slate-800 font-medium"
              >
                <option value="">Mode Penuh (Admin / Utama)</option>
                {!draftRoleConfigs.STAFF_BOOTH?.isDeleted && (
                  <option value="STAFF_BOOTH">
                    Pratinjau: {roleLabels.STAFF_BOOTH} (Per Booth)
                  </option>
                )}
                {!draftRoleConfigs.SUPERVISOR_EVENT?.isDeleted && (
                  <option value="SUPERVISOR_EVENT">
                    Pratinjau: {roleLabels.SUPERVISOR_EVENT}
                  </option>
                )}
                {!draftRoleConfigs.ADMIN_GUDANG_TOKO?.isDeleted && (
                  <option value="ADMIN_GUDANG_TOKO">
                    Pratinjau: {roleLabels.ADMIN_GUDANG_TOKO}
                  </option>
                )}
                {!draftRoleConfigs.STAFF_GUDANG_EVENT?.isDeleted && (
                  <option value="STAFF_GUDANG_EVENT">
                    Pratinjau: {roleLabels.STAFF_GUDANG_EVENT}
                  </option>
                )}
                {!draftRoleConfigs.TRANSPORTER?.isDeleted && (
                  <option value="TRANSPORTER">Pratinjau: {roleLabels.TRANSPORTER}</option>
                )}
              </select>
              {previewRole === 'STAFF_BOOTH' && unifiedActiveBooths.length > 0 && onChangePreviewBoothId && (
                <select
                  value={previewBoothId || unifiedActiveBooths[0].id}
                  onChange={(e) => onChangePreviewBoothId(e.target.value || null)}
                  aria-label="Pilih Booth untuk Role PIC"
                  className="px-2.5 py-1.5 text-xs bg-white border border-emerald-400 rounded-lg text-emerald-950 font-semibold"
                >
                  {unifiedActiveBooths.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              )}
              {previewRole && (
                <button
                  type="button"
                  onClick={() => {
                    onChangePreviewRole(null);
                    onChangePreviewBoothId?.(null);
                  }}
                  className="px-2.5 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap"
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Status Banner */}
      {(busyMsg || banner) && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            busyMsg
              ? 'bg-blue-50 border-blue-200 text-blue-900'
              : banner?.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {busyMsg ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : banner?.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{busyMsg || banner?.text}</span>
          </div>
          {banner && !busyMsg && (
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-[11px] underline opacity-80 hover:opacity-100"
            >
              Tutup
            </button>
          )}
        </div>
      )}

      {/* Workspace Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="border-b border-slate-200 px-4 pt-3 flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => setInnerTab('matrix')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors ${
              innerTab === 'matrix'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            Ceklis Hak Menu &amp; Role
          </button>

          <button
            type="button"
            onClick={() => setInnerTab('team')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors ${
              innerTab === 'team'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Tim &amp; Penetapan Role
            {isAdmin && pendingCount > 0 && (
              <span className="ml-1 px-1.5 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-800 rounded">
                {pendingCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setInnerTab('booth-pics')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors ${
              innerTab === 'booth-pics'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Store className="w-3.5 h-3.5" />
            PIC per Booth ({unifiedActiveBooths.length})
          </button>

          {isSignedIn && userProfile && canManageBooths && (
            <button
              type="button"
              onClick={() => setInnerTab('booths')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors ${
                innerTab === 'booths'
                  ? 'border-slate-900 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Daftar Booth ({boothLocations.length})
            </button>
          )}
        </div>

        {/* TAB 0: PIC PER BOOTH / PER BRAND ISOLATION */}
        {innerTab === 'booth-pics' && (
          <div className="p-4 sm:p-5 space-y-4">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Authorized Khusus PIC Booth (Per Brand)
                </h3>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                  Setiap PIC Booth hanya dapat melihat dan mengakses Booth miliknya sendiri
                  (termasuk daftar barang/SKU khusus Booth tersebut, penerimaan barang, dan stok
                  hariannya). Dashboard, Storage Toko, Storage Event, serta Booth lain otomatis
                  tersembunyi.
                </p>
              </div>
              {previewRole === 'STAFF_BOOTH' && (
                <button
                  type="button"
                  onClick={() => {
                    onChangePreviewRole(null);
                    onChangePreviewBoothId?.(null);
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  Keluar dari Pratinjau Booth
                </button>
              )}
            </div>

            {unifiedActiveBooths.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
                Belum ada Booth aktif yang tersedia untuk role Anda.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {unifiedActiveBooths.map((booth) => {
                  const assignedStaff = allUsers.filter(
                    (u) =>
                      u.isActive &&
                      u.role === 'STAFF_BOOTH' &&
                      u.assignedBoothIds.includes(booth.id)
                  );
                  const assignableUsers = allUsers.filter(
                    (u) =>
                      u.uid !== userProfile?.uid &&
                      !(u.role === 'STAFF_BOOTH' && u.assignedBoothIds.includes(booth.id))
                  );
                  const pickedUid = assignPickByBoothId[booth.id] || assignableUsers[0]?.uid || '';
                  const isPreviewingThis =
                    previewRole === 'STAFF_BOOTH' && previewBoothId === booth.id;

                  return (
                    <div
                      key={booth.id}
                      className={`border rounded-xl p-4 space-y-3 ${
                        isPreviewingThis
                          ? 'bg-blue-50/40 border-blue-400'
                          : 'bg-white border-slate-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 truncate">
                            {booth.name}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {booth.code} ·{' '}
                            {Array.isArray(booth.allowedItemIds)
                              ? `${booth.allowedItemIds.length} SKU Khusus`
                              : 'Semua SKU Dashboard'}
                          </div>
                        </div>
                        {canUsePreviewSwitcher && onChangePreviewBoothId && (
                          <button
                            type="button"
                            onClick={() =>
                              isPreviewingThis
                                ? (onChangePreviewRole(null), onChangePreviewBoothId(null))
                                : onChangePreviewBoothId(booth.id)
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg whitespace-nowrap shrink-0 ${
                              isPreviewingThis
                                ? 'bg-blue-700 text-white'
                                : 'bg-slate-900 text-white hover:bg-slate-800'
                            }`}
                          >
                            <Eye className="w-3 h-3" />
                            {isPreviewingThis ? 'Sedang Aktif' : 'Buka Mode PIC'}
                          </button>
                        )}
                      </div>

                      {booth.address && (
                        <div className="text-xs text-slate-500 truncate">{booth.address}</div>
                      )}

                      <div className="pt-2 border-t border-slate-100 space-y-2">
                        <div className="text-[11px] font-semibold text-slate-700">
                          PIC Ditugaskan ({assignedStaff.length})
                        </div>
                        {assignedStaff.length === 0 ? (
                          <div className="text-[11px] text-slate-400">
                            Belum ada akun Google PIC untuk Booth ini.
                          </div>
                        ) : (
                          <div className="space-y-1">
                            {assignedStaff.map((staff) => (
                              <div
                                key={staff.uid}
                                className="flex items-center justify-between gap-2 text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5"
                              >
                                <div className="min-w-0">
                                  <div className="font-medium text-slate-900 truncate">
                                    {staff.displayName}
                                  </div>
                                  <div className="text-[10px] text-slate-500 truncate">
                                    {staff.email}
                                  </div>
                                </div>
                                {isAdmin && userProfile && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setReviewPayload({
                                        title: 'Lepas Akses PIC Booth',
                                        subtitle: `Cabut akses ${staff.displayName} dari ${booth.name}`,
                                        metadata: [
                                          { label: 'Nama Staf', value: staff.displayName },
                                          { label: 'Booth', value: `${booth.name} (${booth.code})` },
                                        ],
                                        confirmLabel: 'Ya, Sudah Benar & Lepas',
                                        onConfirm: async () => {
                                          setReviewPayload(null);
                                          await runAction(
                                            `Melepas ${staff.displayName} dari ${booth.name}...`,
                                            async () => {
                                              await updateUserRoleAndBooths(userProfile, staff, {
                                                role: 'STAFF_BOOTH',
                                                assignedBoothIds: staff.assignedBoothIds.filter(
                                                  (id) => id !== booth.id
                                                ),
                                                isActive: staff.isActive,
                                                displayName: staff.displayName,
                                              });
                                            },
                                            `${staff.displayName} dilepas dari ${booth.name}.`
                                          );
                                        },
                                      })
                                    }
                                    className="text-[11px] text-red-700 hover:underline shrink-0"
                                  >
                                    Lepas
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        {isAdmin && userProfile && assignableUsers.length > 0 && (
                          <div className="flex items-center gap-1.5 pt-1">
                            <select
                              value={pickedUid}
                              onChange={(e) =>
                                setAssignPickByBoothId((p) => ({
                                  ...p,
                                  [booth.id]: e.target.value,
                                }))
                              }
                              className="flex-1 min-w-0 px-2 py-1.5 text-[11px] bg-white border border-slate-300 rounded-lg"
                            >
                              {assignableUsers.map((u) => (
                                <option key={u.uid} value={u.uid}>
                                  {u.displayName} ({roleLabels[u.role]})
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={!pickedUid || !!busyMsg}
                              onClick={() => {
                                const targetUser = allUsers.find((u) => u.uid === pickedUid);
                                if (!targetUser) return;
                                const nextBooths = Array.from(
                                  new Set([...targetUser.assignedBoothIds, booth.id])
                                );
                                setReviewPayload({
                                  title: 'Tugaskan PIC Booth (Per Brand)',
                                  subtitle:
                                    'PIC yang ditugaskan hanya akan bisa melihat dan mengelola Booth miliknya saja.',
                                  metadata: [
                                    { label: 'Nama Staf', value: targetUser.displayName },
                                    { label: 'Email', value: targetUser.email },
                                    { label: 'Role Baru', value: roleLabels.STAFF_BOOTH },
                                    {
                                      label: 'Booth Ditugaskan',
                                      value: nextBooths
                                        .map(
                                          (id) =>
                                            unifiedActiveBooths.find((b) => b.id === id)?.name ||
                                            id
                                        )
                                        .join(', '),
                                    },
                                  ],
                                  confirmTone: 'emerald',
                                  confirmLabel: 'Ya, Sudah Benar & Tugaskan',
                                  onConfirm: async () => {
                                    setReviewPayload(null);
                                    await runAction(
                                      `Menugaskan ${targetUser.displayName} ke ${booth.name}...`,
                                      async () => {
                                        await updateUserRoleAndBooths(userProfile, targetUser, {
                                          role: 'STAFF_BOOTH',
                                          assignedBoothIds: nextBooths,
                                          isActive: true,
                                          displayName: targetUser.displayName,
                                        });
                                      },
                                      `${targetUser.displayName} ditugaskan sebagai PIC ${booth.name}!`
                                    );
                                  },
                                });
                              }}
                              className="px-2.5 py-1.5 text-[11px] font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
                            >
                              Tugaskan
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 1: TEAM & ROLE MANAGEMENT */}
        {innerTab === 'team' && (
          <div>
            {!isSignedIn || !userProfile ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Silakan masuk dengan akun Google di atas untuk melihat dan mengatur daftar anggota
                tim.
              </div>
            ) : !isAdmin ? (
              <div className="p-6 space-y-3">
                <div className="text-sm font-semibold text-slate-900">
                  Akses Pengaturan Tim Khusus Admin
                </div>
                <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
                  Akun Anda saat ini terdaftar sebagai{' '}
                  <strong>{roleLabels[userProfile.role]}</strong>. Penambahan, perubahan role, atau
                  penonaktifan anggota tim hanya dapat dilakukan oleh akun{' '}
                  <strong>{roleLabels.SUPER_ADMIN}</strong>.
                </p>
              </div>
            ) : sortedUsers.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Belum ada anggota tim lain yang login. Bagikan link aplikasi agar staf dapat login
                dengan Google, lalu akun mereka otomatis muncul di daftar ini.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                <div className="p-4 bg-slate-50/70 text-xs text-slate-600">
                  Setiap staf yang login dari HP menggunakan Google otomatis muncul di sini. Anda
                  dapat mengubah <strong>Nama Tampilan</strong>, memilih <strong>Role</strong>,
                  mengatur status <strong>Aktif</strong>, mencentang <strong>Booth</strong>{' '}
                  (khusus PIC Booth), mencabut role, atau menghapus akun yang sudah tidak terpakai
                  via tombol <strong>Hapus Akun</strong>.
                </div>

                {sortedUsers.map((u) => {
                  const draft = roleDrafts[u.uid] || {
                    role: u.role,
                    assignedBoothIds: u.assignedBoothIds,
                    isActive: u.isActive,
                    displayName: u.displayName,
                  };
                  const isSelf = u.uid === userProfile.uid;

                  return (
                    <div key={u.uid} className="p-4 space-y-3">
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={draft.displayName}
                              onChange={(e) =>
                                setRoleDrafts((prev) => ({
                                  ...prev,
                                  [u.uid]: { ...draft, displayName: e.target.value },
                                }))
                              }
                              aria-label={`Nama tampilan ${u.email}`}
                              placeholder="Nama staf..."
                              className="px-2.5 py-1 text-sm font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 w-full sm:w-64"
                            />
                            {isSelf && (
                              <span className="px-2 py-0.5 text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 rounded">
                                Anda
                              </span>
                            )}
                            {u.role === 'PENDING' && (
                              <span className="px-2 py-0.5 text-[10px] font-semibold bg-amber-100 text-amber-800 border border-amber-300 rounded">
                                Menunggu Persetujuan
                              </span>
                            )}
                            {!u.isActive && (
                              <span className="px-2 py-0.5 text-[10px] font-semibold bg-red-50 text-red-700 border border-red-200 rounded">
                                Nonaktif
                              </span>
                            )}
                            {u.role === 'STAFF_GUDANG_EVENT' && (
                              <span
                                className={`px-2 py-0.5 text-[10px] font-semibold rounded border ${
                                  u.assignedBoothIds.length > 0
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : 'bg-slate-100 text-slate-700 border-slate-200'
                                }`}
                              >
                                {u.assignedBoothIds.length > 0
                                  ? `Terkunci: ${u.assignedBoothIds.length} Booth`
                                  : 'Semua Booth (Bebas)'}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500">{u.email}</div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <select
                            disabled={isSelf}
                            value={draft.role}
                            onChange={(e) =>
                              setRoleDrafts((prev) => ({
                                ...prev,
                                [u.uid]: { ...draft, role: e.target.value as UserRole },
                              }))
                            }
                            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
                          >
                            {(Object.keys(roleLabels) as UserRole[])
                              .filter((r) => !draftRoleConfigs[r]?.isDeleted || r === draft.role)
                              .map((r) => (
                                <option key={r} value={r}>
                                  {roleLabels[r]}
                                </option>
                              ))}
                          </select>

                          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer select-none">
                            <input
                              type="checkbox"
                              disabled={isSelf}
                              checked={draft.isActive}
                              onChange={(e) =>
                                setRoleDrafts((prev) => ({
                                  ...prev,
                                  [u.uid]: { ...draft, isActive: e.target.checked },
                                }))
                              }
                            />
                            Aktif
                          </label>

                          {!isSelf && u.role !== 'PENDING' && (
                            <button
                              type="button"
                              disabled={!!busyMsg}
                              onClick={() => {
                                setReviewPayload({
                                  title: 'Hapus Role Staf',
                                  question: 'Apakah sudah benar?',
                                  subtitle: `Cabut role ${roleLabels[u.role]} dari ${u.displayName} (${u.email}) dan kembalikan ke Menunggu Persetujuan.`,
                                  confirmTone: 'red',
                                  confirmLabel: 'Ya, Hapus Role Staf',
                                  onConfirm: async () => {
                                    setReviewPayload(null);
                                    await runAction(
                                      `Menghapus role ${u.displayName}...`,
                                      async () => {
                                        await updateUserRoleAndBooths(userProfile, u, {
                                          role: 'PENDING',
                                          assignedBoothIds: [],
                                          isActive: true,
                                          displayName: u.displayName,
                                        });
                                        setRoleDrafts((prev) => {
                                          const next = { ...prev };
                                          delete next[u.uid];
                                          return next;
                                        });
                                      },
                                      `Role ${u.displayName} dihapus.`
                                    );
                                  },
                                });
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-40 whitespace-nowrap"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Hapus Role
                            </button>
                          )}

                          {!isSelf && u.role !== 'SUPER_ADMIN' && (
                            <button
                              type="button"
                              disabled={!!busyMsg}
                              onClick={() => {
                                setReviewPayload({
                                  title: 'Hapus Akun dari Daftar Tim',
                                  question: 'Yakin ingin menghapus akun ini?',
                                  subtitle: `Akun ${u.displayName} (${u.email}) akan dihapus permanen dari daftar Authorized. Jika pemilik akun Google ini login lagi nanti, statusnya akan kembali menjadi Menunggu Persetujuan.`,
                                  metadata: [
                                    { label: 'Nama Tampilan', value: u.displayName, emphasis: true },
                                    { label: 'Email', value: u.email },
                                    { label: 'Role Saat Ini', value: roleLabels[u.role] },
                                  ],
                                  confirmTone: 'red',
                                  confirmLabel: 'Ya, Hapus Akun',
                                  onConfirm: async () => {
                                    setReviewPayload(null);
                                    await runAction(
                                      `Menghapus akun ${u.displayName}...`,
                                      async () => {
                                        await deleteUserAccount(userProfile, u);
                                        setRoleDrafts((prev) => {
                                          const next = { ...prev };
                                          delete next[u.uid];
                                          return next;
                                        });
                                      },
                                      `Akun ${u.displayName} berhasil dihapus dari daftar tim.`
                                    );
                                  },
                                });
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-red-700 border border-red-700 rounded-lg hover:bg-red-800 disabled:opacity-40 whitespace-nowrap"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Hapus Akun
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={!!busyMsg || !draft.displayName.trim()}
                            onClick={() => {
                              const cleanName = draft.displayName.trim() || u.displayName;
                              const assignedNames =
                                draft.role === 'STAFF_BOOTH'
                                  ? draft.assignedBoothIds.length > 0
                                    ? draft.assignedBoothIds
                                        .map((id) => activeBooths.find((b) => b.id === id)?.name || id)
                                        .join(', ')
                                    : 'Belum ada Booth dipilih'
                                  : draft.role === 'STAFF_GUDANG_EVENT'
                                  ? draft.assignedBoothIds.length > 0
                                    ? `Terkunci: ${draft.assignedBoothIds
                                        .map((id) => activeBooths.find((b) => b.id === id)?.name || id)
                                        .join(', ')}`
                                    : 'Semua Booth (Bebas / Gabungan)'
                                  : 'Semua Booth (sesuai role)';
                              setReviewPayload({
                                title: 'Simpan Nama & Hak Akses Staf',
                                subtitle: `Periksa perubahan nama dan penetapan role untuk ${u.email} sebelum disimpan.`,
                                metadata: [
                                  { label: 'Nama Tampilan', value: cleanName, emphasis: true },
                                  { label: 'Email', value: u.email },
                                  { label: 'Role', value: roleLabels[draft.role], emphasis: true },
                                  { label: 'Status Akun', value: draft.isActive ? 'Aktif' : 'Nonaktif' },
                                  ...(draft.role === 'STAFF_BOOTH'
                                    ? [{ label: 'Booth Ditugaskan', value: assignedNames }]
                                    : draft.role === 'STAFF_GUDANG_EVENT'
                                    ? [{ label: 'Mode Akses Booth', value: assignedNames, emphasis: true }]
                                    : []),
                                ],
                                confirmLabel: 'Ya, Sudah Benar & Simpan Akses',
                                onConfirm: async () => {
                                  setReviewPayload(null);
                                  await runAction(
                                    'Menyimpan data & role staf...',
                                    async () => {
                                      await updateUserRoleAndBooths(userProfile, u, {
                                        ...draft,
                                        displayName: cleanName,
                                      });
                                    },
                                    `Data & role ${cleanName} berhasil diperbarui!`
                                  );
                                },
                              });
                            }}
                            className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
                          >
                            Tinjau &amp; Simpan
                          </button>
                        </div>
                      </div>
                      {!draft.displayName.trim() && (
                        <div className="text-[11px] text-red-600">
                          Isi nama tampilan terlebih dahulu sebelum menyimpan perubahan.
                        </div>
                      )}

                      {draft.role === 'STAFF_GUDANG_EVENT' && (() => {
                        const isLockedMode =
                          draft.assignedBoothIds.length > 0 || Boolean(eventLockExpandedByUid[u.uid]);
                        return (
                          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2.5">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <div>
                                <div className="text-[11px] font-semibold text-slate-800">
                                  Mode Akses Booth untuk {roleLabels.STAFF_GUDANG_EVENT}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  Pilih bebas jika akun ini membantu Booth yang tidak punya Storage Event sendiri, atau kunci ke Booth tertentu.
                                </div>
                              </div>
                              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 shrink-0 self-start sm:self-auto">
                                <button
                                  type="button"
                                  disabled={isSelf}
                                  onClick={() => {
                                    setEventLockExpandedByUid((prev) => ({
                                      ...prev,
                                      [u.uid]: false,
                                    }));
                                    setRoleDrafts((prev) => ({
                                      ...prev,
                                      [u.uid]: { ...draft, assignedBoothIds: [] },
                                    }));
                                  }}
                                  className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                                    !isLockedMode
                                      ? 'bg-slate-900 text-white'
                                      : 'text-slate-600 hover:bg-slate-100'
                                  }`}
                                >
                                  Semua Booth (Bebas)
                                </button>
                                <button
                                  type="button"
                                  disabled={isSelf}
                                  onClick={() => {
                                    setEventLockExpandedByUid((prev) => ({
                                      ...prev,
                                      [u.uid]: true,
                                    }));
                                  }}
                                  className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                                    isLockedMode
                                      ? 'bg-emerald-700 text-white'
                                      : 'text-slate-600 hover:bg-slate-100'
                                  }`}
                                >
                                  Terkunci per Booth
                                </button>
                              </div>
                            </div>

                            {isLockedMode && (
                              <div className="space-y-2 pt-1 border-t border-slate-200">
                                {activeBooths.length === 0 ? (
                                  <div className="text-xs text-slate-500">
                                    Belum ada Booth aktif. Tambahkan Booth melalui tab{' '}
                                    <button
                                      type="button"
                                      onClick={() => setInnerTab('booths')}
                                      className="text-blue-700 font-semibold underline"
                                    >
                                      Daftar Booth
                                    </button>
                                    .
                                  </div>
                                ) : (
                                  <>
                                    <div className="flex flex-wrap gap-2">
                                      {activeBooths.map((b) => {
                                        const checked = draft.assignedBoothIds.includes(b.id);
                                        return (
                                          <label
                                            key={b.id}
                                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg border cursor-pointer ${
                                              checked
                                                ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-medium'
                                                : 'bg-white border-slate-200 text-slate-600'
                                            }`}
                                          >
                                            <input
                                              type="checkbox"
                                              checked={checked}
                                              onChange={(e) => {
                                                const nextBooths = e.target.checked
                                                  ? [...draft.assignedBoothIds, b.id]
                                                  : draft.assignedBoothIds.filter((id) => id !== b.id);
                                                setRoleDrafts((prev) => ({
                                                  ...prev,
                                                  [u.uid]: { ...draft, assignedBoothIds: nextBooths },
                                                }));
                                              }}
                                            />
                                            <span>{b.name}</span>
                                            <span
                                              className={`text-[10px] px-1.5 py-0.5 rounded ${
                                                b.hasOwnEventStorage
                                                  ? 'bg-emerald-100 text-emerald-800'
                                                  : 'bg-slate-100 text-slate-500'
                                              }`}
                                            >
                                              {b.hasOwnEventStorage ? 'Mandiri' : 'Gabungan'}
                                            </span>
                                          </label>
                                        );
                                      })}
                                    </div>
                                    {draft.assignedBoothIds.length === 0 && (
                                      <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
                                        Centang minimal 1 Booth. Jika disimpan tanpa centang, akun otomatis kembali ke mode <strong>Semua Booth (Bebas)</strong>.
                                      </div>
                                    )}
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {draft.role === 'STAFF_BOOTH' && (
                        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
                          <div className="text-[11px] font-medium text-slate-700">
                            Booth yang ditugaskan untuk PIC ini:
                          </div>
                          {activeBooths.length === 0 ? (
                            <div className="text-xs text-slate-500">
                              Belum ada Booth aktif. Tambahkan Booth melalui tab{' '}
                              <button
                                type="button"
                                onClick={() => setInnerTab('booths')}
                                className="text-blue-700 font-semibold underline"
                              >
                                Daftar Booth
                              </button>
                              .
                            </div>
                          ) : (
                            <div className="flex flex-wrap gap-2">
                              {activeBooths.map((b) => {
                                const checked = draft.assignedBoothIds.includes(b.id);
                                return (
                                  <label
                                    key={b.id}
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg border cursor-pointer ${
                                      checked
                                        ? 'bg-blue-50 border-blue-300 text-blue-900 font-medium'
                                        : 'bg-white border-slate-200 text-slate-600'
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={(e) => {
                                        const nextBooths = e.target.checked
                                          ? [...draft.assignedBoothIds, b.id]
                                          : draft.assignedBoothIds.filter((id) => id !== b.id);
                                        setRoleDrafts((prev) => ({
                                          ...prev,
                                          [u.uid]: { ...draft, assignedBoothIds: nextBooths },
                                        }));
                                      }}
                                    />
                                    {b.name}
                                  </label>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: DIRECT MENU CHECKLIST PER ROLE (TINGGAL CEKLIS) */}
        {innerTab === 'matrix' && (
          <div className="p-4 sm:p-5 space-y-4">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Ceklis Menu &amp; Nama Role (Langsung Aktif)
                </h3>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                  Tinggal centang menu apa saja yang boleh dibuka tiap role. Contoh: klik{' '}
                  <strong>Kosongkan</strong> di kartu <strong>PIC Storage Toko</strong> lalu
                  centang hanya <strong>Storage Toko</strong> — perubahan langsung tersimpan otomatis.
                </p>
              </div>
              {canEditRoleDefinitions && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Tersimpan otomatis saat diceklis
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setReviewPayload({
                        title: 'Reset Ceklis & Nama Role ke Bawaan Awal',
                        question: 'Apakah sudah benar?',
                        subtitle:
                          'Seluruh ceklis menu dan nama role akan dikembalikan ke pengaturan default.',
                        confirmLabel: 'Ya, Reset ke Default',
                        onConfirm: () => {
                          onResetRoleConfigs?.();
                          setDraftRoleConfigs(mergeRoleConfigs(DEFAULT_ROLE_CONFIGS));
                          setLastSavedRoleKey(null);
                          setBanner({
                            type: 'success',
                            text: 'Ceklis dan nama role dikembalikan ke pengaturan awal.',
                          });
                          setReviewPayload(null);
                        },
                      });
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 whitespace-nowrap"
                  >
                    Reset Default
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {EDITABLE_ROLE_ORDER.filter(
                (r) => r !== 'PENDING' && !draftRoleConfigs[r]?.isDeleted
              ).map((roleKey) => {
                const cfg = draftRoleConfigs[roleKey];
                const isSuperAdminRow = roleKey === 'SUPER_ADMIN';
                const boothChecked = cfg.permissions.storageBooth !== 'none';
                const activeMenuCount =
                  MENU_CHECKBOX_ITEMS.filter((m) => cfg.permissions[m.key]).length +
                  (boothChecked ? 1 : 0);
                const assignedUsersWithRole = allUsers.filter(
                  (u) => u.role === roleKey && u.uid !== userProfile?.uid
                );

                return (
                  <div
                    key={roleKey}
                    className={`border rounded-xl p-4 space-y-3.5 transition-colors ${
                      lastSavedRoleKey === roleKey
                        ? 'border-blue-300 bg-blue-50/15'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    {/* Role Header: Editable Name + Quick Checklist Helpers */}
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 pb-3 border-b border-slate-100">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            disabled={!canEditRoleDefinitions}
                            value={cfg.label}
                            onChange={(e) => {
                              const val = e.target.value;
                              commitRoleConfigUpdate(roleKey, (prev) => ({
                                ...prev,
                                label: val,
                              }));
                            }}
                            onBlur={(e) => {
                              if (!e.target.value.trim()) {
                                commitRoleConfigUpdate(roleKey, (prev) => ({
                                  ...prev,
                                  label: ROLE_LABELS[roleKey],
                                }));
                              }
                            }}
                            aria-label={`Nama role ${roleKey}`}
                            placeholder="Ketik nama role..."
                            className="flex-1 min-w-0 px-2.5 py-1 text-sm font-bold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600 disabled:bg-slate-100"
                          />
                          <span className="px-2 py-0.5 text-[11px] font-semibold tabular-nums bg-slate-100 text-slate-700 rounded whitespace-nowrap shrink-0">
                            {activeMenuCount} / 10 menu
                          </span>
                        </div>
                        <input
                          type="text"
                          disabled={!canEditRoleDefinitions}
                          value={cfg.description}
                          onChange={(e) => {
                            const val = e.target.value;
                            commitRoleConfigUpdate(roleKey, (prev) => ({
                              ...prev,
                              description: val,
                            }));
                          }}
                          aria-label={`Keterangan role ${roleKey}`}
                          placeholder="Deskripsi singkat peran (opsional)..."
                          className="w-full px-2.5 py-1 text-[11px] text-slate-600 bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-600 disabled:opacity-75"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {canEditRoleDefinitions && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                commitRoleConfigUpdate(roleKey, (prev) => ({
                                  ...prev,
                                  permissions: {
                                    ...prev.permissions,
                                    dashboard: false,
                                    storageToko: false,
                                    storageEvent: false,
                                    storageBooth: isSuperAdminRow ? 'all' : 'none',
                                    fileInput: false,
                                    dailyStock: false,
                                    finalStock: false,
                                    sales: false,
                                    jastiper: false,
                                    outbound: false,
                                    transporter: false,
                                  },
                                }))
                              }
                              className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                            >
                              Kosongkan
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                commitRoleConfigUpdate(roleKey, (prev) => ({
                                  ...prev,
                                  permissions: {
                                    ...prev.permissions,
                                    dashboard: true,
                                    storageToko: true,
                                    storageEvent: true,
                                    storageBooth:
                                      prev.permissions.storageBooth !== 'none'
                                        ? prev.permissions.storageBooth
                                        : roleKey === 'STAFF_BOOTH'
                                        ? 'assigned'
                                        : 'all',
                                    fileInput: true,
                                    dailyStock: true,
                                    finalStock: true,
                                    sales: true,
                                    jastiper: true,
                                    outbound: true,
                                    transporter: true,
                                  },
                                }))
                              }
                              className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                            >
                              Pilih Semua
                            </button>
                            {!isSuperAdminRow && (
                              <button
                                type="button"
                                onClick={() => {
                                  const roleLabel = cfg.label.trim() || ROLE_LABELS[roleKey];
                                  setReviewPayload({
                                    title: `Hapus Role "${roleLabel}"`,
                                    question: 'Apakah sudah benar?',
                                    subtitle:
                                      assignedUsersWithRole.length > 0
                                        ? `Ada ${assignedUsersWithRole.length} akun staf yang memakai role ini; mereka otomatis dikembalikan ke status Menunggu Persetujuan.`
                                        : 'Role ini akan dihapus dari daftar Authorized dan pilihan peran tim (dapat dipulihkan kapan saja).',
                                    confirmTone: 'red',
                                    confirmLabel: 'Ya, Sudah Benar & Hapus Role',
                                    metadata: [
                                      { label: 'Role Dihapus', value: roleLabel, emphasis: true },
                                      {
                                        label: 'Akun Staf Terdampak',
                                        value: `${assignedUsersWithRole.length} akun`,
                                      },
                                    ],
                                    onConfirm: async () => {
                                      setReviewPayload(null);
                                      commitRoleConfigUpdate(roleKey, (prev) => ({
                                        ...prev,
                                        isDeleted: true,
                                      }));
                                      if (previewRole === roleKey) {
                                        onChangePreviewRole(null);
                                      }
                                      if (userProfile && assignedUsersWithRole.length > 0) {
                                        await runAction(
                                          `Menghapus role ${roleLabel} dan melepas ${assignedUsersWithRole.length} akun staf...`,
                                          async () => {
                                            await Promise.all(
                                              assignedUsersWithRole.map((staff) =>
                                                updateUserRoleAndBooths(userProfile, staff, {
                                                  role: 'PENDING',
                                                  assignedBoothIds: [],
                                                  isActive: staff.isActive,
                                                  displayName: staff.displayName,
                                                })
                                              )
                                            );
                                          },
                                          `Role "${roleLabel}" berhasil dihapus.`
                                        );
                                      } else {
                                        setBanner({
                                          type: 'success',
                                          text: `Role "${roleLabel}" berhasil dihapus.`,
                                        });
                                      }
                                    },
                                  });
                                }}
                                title="Hapus role ini"
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 whitespace-nowrap"
                              >
                                <Trash2 className="w-3 h-3" />
                                Hapus
                              </button>
                            )}
                          </>
                        )}
                        {canUsePreviewSwitcher && !isSuperAdminRow && (
                          <button
                            type="button"
                            onClick={() =>
                              previewRole === roleKey
                                ? onChangePreviewRole(null)
                                : onChangePreviewRole(roleKey)
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg whitespace-nowrap ${
                              previewRole === roleKey
                                ? 'bg-blue-700 text-white'
                                : 'bg-slate-900 text-white hover:bg-slate-800'
                            }`}
                          >
                            <Eye className="w-3 h-3" />
                            {previewRole === roleKey ? 'Sedang Diuji' : 'Uji Tampilan'}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Section 1: Menu Checkboxes */}
                    <div className="space-y-2">
                      <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        Menu yang Bisa Diakses
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {MENU_CHECKBOX_ITEMS.map((item) => {
                          const checked = Boolean(cfg.permissions[item.key]);
                          return (
                            <label
                              key={`${roleKey}-${item.key}`}
                              className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-xs cursor-pointer select-none transition-colors ${
                                checked
                                  ? 'bg-blue-50 border-blue-300 text-blue-950 font-semibold'
                                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              <input
                                type="checkbox"
                                disabled={!canEditRoleDefinitions}
                                checked={checked}
                                onChange={(e) => {
                                  const nextVal = e.target.checked;
                                  commitRoleConfigUpdate(roleKey, (prev) => ({
                                    ...prev,
                                    permissions: {
                                      ...prev.permissions,
                                      [item.key]: nextVal,
                                    },
                                  }));
                                }}
                                className="w-4 h-4 rounded border-slate-300 text-blue-700 cursor-pointer shrink-0"
                              />
                              <span className="truncate">{item.label}</span>
                            </label>
                          );
                        })}

                        {/* Storage Booth Checkbox + Compact Scope Selector */}
                        <div
                          className={`rounded-lg border px-2.5 py-2 text-xs transition-colors ${
                            boothChecked
                              ? 'bg-blue-50 border-blue-300 text-blue-950'
                              : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <label className="flex items-center gap-2 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              disabled={!canEditRoleDefinitions || isSuperAdminRow}
                              checked={boothChecked}
                              onChange={(e) => {
                                const nextScope: BoothAccessScope = e.target.checked
                                  ? roleKey === 'STAFF_BOOTH'
                                    ? 'assigned'
                                    : 'all'
                                  : 'none';
                                commitRoleConfigUpdate(roleKey, (prev) => ({
                                  ...prev,
                                  permissions: {
                                    ...prev.permissions,
                                    storageBooth: nextScope,
                                  },
                                }));
                              }}
                              className="w-4 h-4 rounded border-slate-300 text-blue-700 cursor-pointer shrink-0"
                            />
                            <span className={boothChecked ? 'font-semibold truncate' : 'truncate'}>
                              Storage Booth
                            </span>
                          </label>
                          {boothChecked && !isSuperAdminRow && (
                            <div className="mt-1.5 pl-6">
                              <select
                                disabled={!canEditRoleDefinitions}
                                value={cfg.permissions.storageBooth}
                                onChange={(e) => {
                                  const nextScope = e.target.value as BoothAccessScope;
                                  commitRoleConfigUpdate(roleKey, (prev) => ({
                                    ...prev,
                                    permissions: {
                                      ...prev.permissions,
                                      storageBooth: nextScope,
                                    },
                                  }));
                                }}
                                aria-label={`Cakupan Booth untuk ${cfg.label}`}
                                className="w-full px-1.5 py-0.5 text-[11px] font-medium bg-white border border-blue-200 rounded text-slate-800"
                              >
                                <option value="assigned">Hanya Booth Sendiri</option>
                                <option value="all">Semua Booth</option>
                              </select>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Section 2: Action Rights Checkboxes */}
                    <div className="pt-2 border-t border-slate-100 space-y-2">
                      <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        Hak Tindakan Khusus
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {ACTION_CHECKBOX_ITEMS.map((act) => {
                          const checked = Boolean(cfg.permissions[act.key]);
                          return (
                            <label
                              key={`${roleKey}-${act.key}`}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] cursor-pointer select-none transition-colors ${
                                checked
                                  ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-semibold'
                                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                              }`}
                            >
                              <input
                                type="checkbox"
                                disabled={!canEditRoleDefinitions}
                                checked={checked}
                                onChange={(e) => {
                                  const nextVal = e.target.checked;
                                  commitRoleConfigUpdate(roleKey, (prev) => ({
                                    ...prev,
                                    permissions: {
                                      ...prev.permissions,
                                      [act.key]: nextVal,
                                    },
                                  }));
                                }}
                                className="w-3.5 h-3.5 rounded border-slate-300 text-emerald-700 cursor-pointer"
                              />
                              <span>{act.label}</span>
                            </label>
                          );
                        })}
                        {isSuperAdminRow && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-100 text-[11px] font-semibold text-slate-700">
                            <Check className="w-3.5 h-3.5 text-emerald-700" />
                            Authorized (Selalu Aktif)
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {EDITABLE_ROLE_ORDER.some(
              (r) => r !== 'PENDING' && r !== 'SUPER_ADMIN' && draftRoleConfigs[r]?.isDeleted
            ) && (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-slate-600">
                  <strong>Role yang Dihapus:</strong> Klik pulihkan jika ingin mengaktifkan role
                  kembali.
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {EDITABLE_ROLE_ORDER.filter(
                    (r) => r !== 'PENDING' && r !== 'SUPER_ADMIN' && draftRoleConfigs[r]?.isDeleted
                  ).map((delKey) => (
                    <button
                      key={`restore-${delKey}`}
                      type="button"
                      onClick={() => {
                        commitRoleConfigUpdate(delKey, (prev) => ({
                          ...prev,
                          isDeleted: false,
                        }));
                        setBanner({
                          type: 'success',
                          text: `Role "${
                            draftRoleConfigs[delKey]?.label?.trim() || ROLE_LABELS[delKey]
                          }" dipulihkan.`,
                        });
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-blue-800 bg-white border border-blue-200 rounded-lg hover:bg-blue-50"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Pulihkan {draftRoleConfigs[delKey]?.label?.trim() || ROLE_LABELS[delKey]}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: BOOTH LIST (FOR PIC ASSIGNMENT & BYPASS OUTBOUND) */}
        {innerTab === 'booths' && isSignedIn && userProfile && canManageBooths && (
          <div className="p-4 sm:p-5 space-y-5">
            {locations.length === 0 && (
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-blue-900">
                  Belum ada data lokasi Booth di server cloud. Klik tombol di kanan untuk membuat
                  lokasi awal otomatis.
                </div>
                <button
                  type="button"
                  disabled={!!busyMsg}
                  onClick={() =>
                    void runAction(
                      'Menyiapkan lokasi awal...',
                      async () => {
                        await bootstrapDefaultWarehouses(userProfile);
                      },
                      'Lokasi default berhasil dibuat!'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 shrink-0 disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Inisialisasi Booth Default
                </button>
              </div>
            )}

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Daftar Booth untuk PIC & Bypass Barang Keluar
                  </h3>
                  <p className="text-xs text-slate-500">
                    Tambah atau ubah nama Booth kapan saja. Daftar ini dipakai saat menugaskan PIC
                    Booth dan memilih tujuan Bypass di Barang Keluar.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!!busyMsg}
                    onClick={() =>
                      void runAction(
                        'Menambahkan 5 Booth...',
                        async () => {
                          await createMultipleBooths(userProfile, boothLocations.length, 5);
                        },
                        '5 Booth baru berhasil ditambahkan!'
                      )
                    }
                    className="px-3 py-1.5 text-xs font-medium text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-50"
                  >
                    +5 Booth Cepat
                  </button>
                  <button
                    type="button"
                    disabled={!!busyMsg}
                    onClick={() =>
                      void runAction(
                        'Menambahkan 10 Booth...',
                        async () => {
                          await createMultipleBooths(userProfile, boothLocations.length, 10);
                        },
                        '10 Booth baru berhasil ditambahkan!'
                      )
                    }
                    className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50"
                  >
                    +10 Booth Sekaligus
                  </button>
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newBoothName.trim()) return;
                  const cleanName = newBoothName.trim();
                  const cleanCode =
                    newBoothCode.trim() || `BTH-${String(boothLocations.length + 1).padStart(2, '0')}`;
                  setReviewPayload({
                    title: 'Tambah Booth Baru',
                    metadata: [
                      { label: 'Nama Booth / Brand', value: cleanName, emphasis: true },
                      { label: 'Kode Booth', value: cleanCode },
                      { label: 'Area / Lokasi', value: newBoothAddress.trim() || '—' },
                    ],
                    confirmLabel: 'Ya, Sudah Benar & Tambah Booth',
                    onConfirm: async () => {
                      setReviewPayload(null);
                      await runAction(
                        'Menambahkan Booth...',
                        async () => {
                          await createBoothLocation(userProfile, {
                            name: cleanName,
                            code: cleanCode,
                            address: newBoothAddress,
                          });
                          setNewBoothName('');
                          setNewBoothCode('');
                          setNewBoothAddress('');
                        },
                        `Booth "${cleanName}" berhasil ditambahkan!`
                      );
                    },
                  });
                }}
                className="grid grid-cols-1 sm:grid-cols-4 gap-2.5"
              >
                <input
                  type="text"
                  required
                  value={newBoothName}
                  onChange={(e) => setNewBoothName(e.target.value)}
                  placeholder="Nama Booth (mis. Booth A - Brand A)"
                  className="sm:col-span-2 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  value={newBoothCode}
                  onChange={(e) => setNewBoothCode(e.target.value)}
                  placeholder={`Kode (opsional, mis. BTH-${String(boothLocations.length + 1).padStart(2, '0')})`}
                  className="px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={!!busyMsg}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tinjau &amp; Tambah
                </button>
              </form>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {boothLocations.map((booth) => {
                const isEditing = editingLocId === booth.id;
                return (
                  <div
                    key={booth.id}
                    className={`border rounded-xl p-4 space-y-2.5 ${
                      booth.isActive
                        ? 'bg-white border-slate-200'
                        : 'bg-slate-50 border-slate-200 opacity-75'
                    }`}
                  >
                    {isEditing ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void runAction(
                            'Menyimpan nama Booth...',
                            async () => {
                              await updateLocationDetails(userProfile, booth, editLocForm);
                              setEditingLocId(null);
                            },
                            `Nama Booth berhasil diubah menjadi "${editLocForm.name}".`
                          );
                        }}
                        className="space-y-2"
                      >
                        <input
                          type="text"
                          required
                          value={editLocForm.name}
                          onChange={(e) =>
                            setEditLocForm((prev) => ({ ...prev, name: e.target.value }))
                          }
                          placeholder="Nama Booth"
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg font-medium"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            required
                            value={editLocForm.code}
                            onChange={(e) =>
                              setEditLocForm((prev) => ({ ...prev, code: e.target.value }))
                            }
                            placeholder="Kode"
                            className="px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                          />
                          <label className="flex items-center gap-1.5 text-xs text-slate-700 px-2">
                            <input
                              type="checkbox"
                              checked={editLocForm.isActive}
                              onChange={(e) =>
                                setEditLocForm((prev) => ({ ...prev, isActive: e.target.checked }))
                              }
                            />
                            Aktif
                          </label>
                        </div>
                        <input
                          type="text"
                          value={editLocForm.address}
                          onChange={(e) =>
                            setEditLocForm((prev) => ({ ...prev, address: e.target.value }))
                          }
                          placeholder="Area / Zona Booth"
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                        />
                        <label className="flex items-start gap-2 text-[11px] text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            className="mt-0.5"
                            checked={editLocForm.hasOwnEventStorage}
                            onChange={(e) =>
                              setEditLocForm((prev) => ({
                                ...prev,
                                hasOwnEventStorage: e.target.checked,
                              }))
                            }
                          />
                          <span>
                            <strong>Punya Storage Event sendiri</strong> (hapus centang jika ikut Storage Event gabungan)
                          </span>
                        </label>
                        <div className="flex justify-end gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => setEditingLocId(null)}
                            className="px-2.5 py-1 text-xs text-slate-600 bg-white border border-slate-300 rounded-lg"
                          >
                            Batal
                          </button>
                          <button
                            type="submit"
                            disabled={!!busyMsg}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-slate-900 rounded-lg"
                          >
                            <Check className="w-3 h-3" />
                            Simpan
                          </button>
                        </div>
                      </form>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-900 truncate">
                              {booth.name}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500">{booth.code}</div>
                          </div>
                          <span
                            className={`px-2 py-0.5 text-[10px] font-medium rounded border shrink-0 ${
                              booth.isActive
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-slate-100 text-slate-500 border-slate-200'
                            }`}
                          >
                            {booth.isActive ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 text-[10px] font-medium rounded border ${
                              booth.hasOwnEventStorage
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-slate-50 text-slate-600 border-slate-200'
                            }`}
                          >
                            {booth.hasOwnEventStorage
                              ? 'Storage Event Mandiri'
                              : 'Storage Event Gabungan'}
                          </span>
                        </div>
                        {booth.address && (
                          <div className="text-xs text-slate-500 truncate">{booth.address}</div>
                        )}
                        {confirmDeleteBoothId === booth.id ? (
                          <div className="pt-2 border-t border-red-100 bg-red-50/70 -mx-4 -mb-4 px-4 py-3 rounded-b-xl space-y-2">
                            <div className="text-[11px] font-medium text-red-900">
                              Hapus <strong>{booth.name}</strong> secara permanen?
                            </div>
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                disabled={!!busyMsg}
                                onClick={() => setConfirmDeleteBoothId(null)}
                                className="px-2.5 py-1 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                              >
                                Batal
                              </button>
                              <button
                                type="button"
                                disabled={!!busyMsg}
                                onClick={() =>
                                  void runAction(
                                    `Menghapus ${booth.name}...`,
                                    async () => {
                                      await deleteBoothLocation(userProfile, booth);
                                      setConfirmDeleteBoothId(null);
                                    },
                                    `Booth "${booth.name}" berhasil dihapus.`
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50"
                              >
                                <Trash2 className="w-3 h-3" />
                                Ya, Hapus
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="pt-1 flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteBoothId(null);
                                setEditingLocId(booth.id);
                                setEditLocForm({
                                  name: booth.name,
                                  code: booth.code,
                                  address: booth.address,
                                  isActive: booth.isActive,
                                  hasOwnEventStorage: Boolean(booth.hasOwnEventStorage),
                                });
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                            >
                              <Edit3 className="w-3 h-3" />
                              Ubah Nama / Info
                            </button>
                            <button
                              type="button"
                              disabled={!!busyMsg}
                              onClick={() => {
                                setEditingLocId(null);
                                setConfirmDeleteBoothId(booth.id);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg disabled:opacity-50"
                            >
                              <Trash2 className="w-3 h-3" />
                              Hapus
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <InputReviewModal
        review={reviewPayload}
        isSubmitting={Boolean(busyMsg)}
        onClose={() => setReviewPayload(null)}
      />
    </div>
  );
};
