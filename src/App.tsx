import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Upload,
  PackageMinus,
  ShoppingBag,
  Truck,
  Menu,
  X,
  ChevronUp,
  ChevronDown,
  ArrowUpDown,
  RotateCcw,
  Save,
  Check,
  Lock,
  Unlock,
  ShieldCheck,
  ClipboardCheck,
  PackageCheck,
  Users,
  Eye,
  LogIn,
  LogOut,
  UserCircle2,
  Store,
  Boxes,
  Warehouse,
  Eraser,
  BookmarkCheck,
  AlertTriangle,
  Palette,
  History,
} from 'lucide-react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from './firebase';
import type {
  AiParsedEntry,
  BoothProfile,
  BoothReceiptRecord,
  BoothReceiptSource,
  CourierShipment,
  DailyOpnameSession,
  DateColumnsConfig,
  EventArchiveEntry,
  OutboundRecord,
  PaymentMethod,
  SaleChannel,
  SaleRecord,
  ShipmentDestinationType,
  ShipmentEventReceipt,
  ShipmentReceiptLine,
  ComputedStockItem,
  JastiperKeepLine,
  JastiperKeepRecord,
  StockItem,
  TrackingLog,
} from './types/stock';
import {
  applyAiEntriesToStock,
  applyEventDateSchedule,
  computeStockItem,
  DEFAULT_DATE_CONFIG,
  formatIsoToSlot,
  getEffectiveFisikDates,
  getLatestFisikInfo,
  loadBundledTemplateFile,
  mergeStockItems,
  sortStockItemsAlphabetically,
} from './utils/stockEngine';
const StockCardTable = React.lazy(() =>
  import('./components/StockCardTable').then((m) => ({ default: m.StockCardTable }))
);
const CsvExcelInputPanel = React.lazy(() =>
  import('./components/CsvExcelInputPanel').then((m) => ({ default: m.CsvExcelInputPanel }))
);
const OutboundPanel = React.lazy(() =>
  import('./components/OutboundPanel').then((m) => ({ default: m.OutboundPanel }))
);
const SalesPanel = React.lazy(() =>
  import('./components/SalesPanel').then((m) => ({ default: m.SalesPanel }))
);
const TransporterPanel = React.lazy(() =>
  import('./components/TransporterPanel').then((m) => ({ default: m.TransporterPanel }))
);
const DailyStockPanel = React.lazy(() =>
  import('./components/DailyStockPanel').then((m) => ({ default: m.DailyStockPanel }))
);
const RoleModePanel = React.lazy(() =>
  import('./components/RoleModePanel').then((m) => ({ default: m.RoleModePanel }))
);
const StorageTokoPanel = React.lazy(() =>
  import('./components/StorageTokoPanel').then((m) => ({ default: m.StorageTokoPanel }))
);
const StorageEventPanel = React.lazy(() =>
  import('./components/StorageEventPanel').then((m) => ({ default: m.StorageEventPanel }))
);
const StorageBoothPanel = React.lazy(() =>
  import('./components/StorageBoothPanel').then((m) => ({ default: m.StorageBoothPanel }))
);
const JastiperKeepPanel = React.lazy(() =>
  import('./components/JastiperKeepPanel').then((m) => ({ default: m.JastiperKeepPanel }))
);
import { LobbyScreen } from './components/LobbyScreen';
import { StoreLoginScreen } from './components/StoreLoginScreen';
const AdminStoresHub = React.lazy(() =>
  import('./components/AdminStoresHub').then((m) => ({ default: m.AdminStoresHub }))
);
const StoreAuthorizedPanel = React.lazy(() =>
  import('./components/StoreAuthorizedPanel').then((m) => ({ default: m.StoreAuthorizedPanel }))
);
import {
  approveStoreJoinRequest,
  buildDefaultLegacyStorePlaceholder,
  deleteStoreWorkspace,
  getStoredActiveStoreId,
  getStoredAdminHubPreference,
  getStoreScopedStorageKey,
  LEGACY_STORE_ID,
  rejectStoreJoinRequest,
  saveStoreStateDoc,
  saveStoreWorkspace,
  setStoredActiveStoreId,
  setStoredAdminHubPreference,
  subscribeJoinRequests,
  subscribeStoreJoinRequestsForStore,
  subscribeStores,
  subscribeStoreStateDoc,
  subscribeTeamUsersForStore,
  syncStoreMembersStoreId,
  syncUsersStoreIdsForStores,
  updateStoreSummaryMetrics,
  type StoreJoinRequest,
  type StoreWorkspace,
} from './services/storeWorkspaceService';
const ActivityLogPanel = React.lazy(() =>
  import('./components/ActivityLogPanel').then((m) => ({ default: m.ActivityLogPanel }))
);
import {
  appendLocalActivityLog,
  clearLocalActivityLogs,
  loadLocalActivityLogs,
  type LocalActivityEntry,
} from './utils/activityLog';
import { isLobbyOwnerEmail } from './services/lobbyConfigService';
import {
  loadCachedLoginConfig,
  subscribePublicLoginConfig,
  type LoginConfig,
} from './services/loginConfigService';
import {
  applyAppearanceToDocument,
  loadCachedAppearanceConfig,
  subscribePublicAppearanceConfig,
  type AppAppearanceConfig,
} from './services/themeConfigService';
import {
  savePublicTableStyleConfig,
  subscribePublicTableStyleConfig,
} from './services/tableStyleService';
import { loadTableStyleConfig, type TableStyleConfig } from './utils/tableStyle';
import type { EventWhitewashOptions } from './components/EventWhitewashPanel';
const EventWhitewashPanel = React.lazy(() =>
  import('./components/EventWhitewashPanel').then((m) => ({ default: m.EventWhitewashPanel }))
);
import {
  PinAuthorityModal,
  loadPinConfig,
  savePinConfig,
  type PinAuthorityConfig,
} from './components/PinAuthorityModal';
import {
  DEFAULT_ROLE_CONFIGS,
  ROLE_LABELS,
  mergeRoleConfigs,
  normalizeBrandKeywords,
  resolveBoothAllowedItemIds,
  type AuditLogEntry,
  type BoothSkuConfigMap,
  type MasterProduct,
  type CloudWhitewashMeta,
  type ReceiptConditionStatus,
  type RoleConfigMap,
  type RoleCustomConfig,
  type RolePermissionsConfig,
  type TransferDocument,
  type UserProfile,
  type UserRole,
  type WarehouseLocation,
} from './types/multiStorage';
import {
  DEFAULT_EVENT_WAREHOUSE_ID,
  DEFAULT_TOKO_ID,
  cancelTransfer,
  confirmCloudShipmentEventReceipt,
  confirmNewDirectOutboundCloudReceipt,
  confirmReceiveTransfer,
  createAndArriveDirectTokoShipment,
  createBoothLocation,
  createCloudCourierShipment,
  createMultipleBooths,
  deleteBoothLocation,
  deleteCloudCourierShipment,
  dispatchBulkBypassTokoToBooth,
  dispatchBypassTokoToBooth,
  dispatchEventToBoothTransfer,
  ensureUserProfile,
  saveCloudBoothSkuConfig,
  saveCloudRoleConfigs,
  saveCloudWhitewashMeta,
  setCloudProductActive,
  subscribeBoothTransfers,
  subscribeCourierShipments,
  subscribeMasterProducts,
  subscribeOwnUserProfile,
  subscribeRoleAndBoothData,
  subscribeRoleConfigs,
  syncDashboardSkusToCloud,
  syncLocalBoothsToCloud,
  toSafeId,
  updateCloudCourierShipmentKm,
  updateCloudCourierShipmentPodPhoto,
  updateCloudCourierShipmentProgress,
  subscribeRecentAuditLogs,
  updateLocationDetails,
  upsertBoothLocation,
  recordBoothCorrectionAuditLog,
  whitewashCloudEventData,
} from './services/multiStorageService';
import type { BoothReceiptCorrectionSubmitPayload } from './components/BoothReceiptCorrectionModal';
import {
  hashOpsPayload,
  hashStockItem,
  hashWorkspaceSettings,
  isAdminOrSupervisor,
  isCentralRole,
  purgeOpsRecordsByTypes,
  purgeOtherStockRecords,
  resetCloudStockRecords,
  saveCloudPinConfig,
  saveWorkspaceSettings,
  subscribeOpsRecords,
  subscribeStockRecords,
  subscribeWorkspaceSettings,
  syncOpsRecordsDiffs,
  syncStockMutations,
  toCloudSafeId,
  type OpsRecordType,
  type StockMutationEntry,
} from './services/fullCloudSync';

type TabKey =
  | 'sheet'
  | 'storage-toko'
  | 'storage-event'
  | 'storage-booth'
  | 'file-input'
  | 'daily-stock'
  | 'final-stock'
  | 'sales'
  | 'jastiper-keep'
  | 'outbound'
  | 'transporter'
  | 'whitewash-event'
  | 'activity-log'
  | 'appearance'
  | 'role-mode';

const DEFAULT_NAV_ORDER: TabKey[] = [
  'sheet',
  'storage-toko',
  'storage-event',
  'storage-booth',
  'file-input',
  'daily-stock',
  'final-stock',
  'sales',
  'jastiper-keep',
  'outbound',
  'transporter',
  'whitewash-event',
  'activity-log',
  'appearance',
  'role-mode',
];

const LEGACY_STARTER_BOOTH_IDS = new Set(['booth-01', 'booth-02', 'booth-03']);

const STORAGE_KEYS = {
  items: 'kartustok_items_v1',
  dates: 'kartustok_dates_v1',
  sales: 'kartustok_sales_v1',
  jastiperKeeps: 'kartustok_jastiper_keeps_v1',
  outbounds: 'kartustok_outbounds_v1',
  shipments: 'kartustok_shipments_v1',
  dailyOpnames: 'kartustok_daily_opnames_v1',
  finalOpnames: 'kartustok_final_opnames_v1',
  eventDailyOpnames: 'kartustok_event_daily_opnames_v1',
  booths: 'kartustok_booths_v1',
  boothSkuMap: 'kartustok_booth_sku_map_v1',
  boothBrandKeywordsMap: 'kartustok_booth_brand_keywords_v1',
  boothReceipts: 'kartustok_booth_receipts_v1',
  boothDailyOpnames: 'kartustok_booth_daily_opnames_v1',
  eventBoothTransfers: 'kartustok_event_booth_transfers_v1',
  navOrder: 'kartustok_nav_order_v3',
  featureSettings: 'kartustok_feature_settings_v1',
  roleConfigs: 'kartustok_role_configs_v1',
  whitewashCutoff: 'kartustok_whitewash_cutoff_v1',
  whitewashVersion: 'kartustok_whitewash_version_v1',
  eventArchives: 'kartustok_event_archives_v1',
  showEventSettings: 'kartustok_show_event_settings_v1',
};

interface EventFeatureSettings {
  enableRoleMode: boolean;
  enableTransporterMenu: boolean;
  enableSohAndVariance: boolean;
  enableFinalStockMenu: boolean;
}

const DEFAULT_FEATURE_SETTINGS: EventFeatureSettings = {
  enableRoleMode: true,
  enableTransporterMenu: true,
  enableSohAndVariance: false,
  enableFinalStockMenu: false,
};

const SHIPMENT_STATUS_RANK: Record<CourierShipment['status'], number> = {
  DISIAPKAN: 0,
  DALAM_PERJALANAN: 1,
  TIBA_TUJUAN: 2,
  SELESAI: 3,
};

function parseRawCloudError(err: unknown): {
  rawMessage: string;
  emailVerified?: boolean | null;
  path?: string | null;
  operationType?: string | null;
} {
  const msg = err instanceof Error ? err.message : String(err || '');
  if (msg.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(msg) as {
        error?: unknown;
        path?: string | null;
        operationType?: string | null;
        authInfo?: { emailVerified?: boolean | null };
      };
      return {
        rawMessage: typeof parsed.error === 'string' ? parsed.error : msg,
        emailVerified: parsed.authInfo?.emailVerified,
        path: parsed.path || null,
        operationType: parsed.operationType || null,
      };
    } catch {
      return { rawMessage: msg };
    }
  }
  return { rawMessage: msg };
}

function isTransientCloudError(err: unknown): boolean {
  const { rawMessage } = parseRawCloudError(err);
  const lower = rawMessage.toLowerCase();
  return (
    lower.includes('unavailable') ||
    lower.includes('offline') ||
    lower.includes('network') ||
    lower.includes('timeout') ||
    lower.includes('deadline-exceeded') ||
    lower.includes('failed to fetch')
  );
}

function formatCloudErrorMessage(err: unknown, userRole?: string | null): string {
  const { rawMessage, emailVerified, path, operationType } = parseRawCloudError(err);
  const lower = rawMessage.toLowerCase();

  if (lower.includes('auth_required') || lower.includes('unauthenticated')) {
    return 'Sesi login belum aktif di perangkat ini. Silakan keluar lalu masuk kembali dengan akun Google Anda.';
  }
  if (lower.includes('permission') || lower.includes('insufficient')) {
    if (emailVerified === false) {
      return 'Email akun belum terverifikasi. Masuk kembali menggunakan akun Google yang terverifikasi.';
    }
    const diagParts: string[] = [];
    if (userRole) diagParts.push(`Role: ${userRole}`);
    if (operationType || path) {
      diagParts.push(`Aksi: ${[operationType, path].filter(Boolean).join(' ')}`);
    }
    const diagSuffix = diagParts.length > 0 ? ` [${diagParts.join(' · ')}]` : '';
    return `Akun ini belum memiliki izin menyimpan data tersebut. Pastikan akun aktif, role sesuai (Transporter / Admin Gudang / Event / Supervisor), atau muat ulang halaman.${diagSuffix}`;
  }
  if (
    lower.includes('offline') ||
    lower.includes('unavailable') ||
    lower.includes('network') ||
    lower.includes('failed to fetch') ||
    lower.includes('failed to get document')
  ) {
    return 'Koneksi internet ke server cloud sedang terputus. Periksa jaringan lalu coba lagi.';
  }
  if (lower.includes('resource-exhausted') || lower.includes('quota')) {
    return 'Kuota akses database cloud sedang penuh. Tunggu beberapa saat lalu coba lagi.';
  }
  if (lower.includes('deadline-exceeded') || lower.includes('timeout')) {
    return 'Waktu koneksi ke cloud habis. Silakan coba lagi beberapa saat.';
  }
  if (
    lower.includes('invalid-argument') ||
    lower.includes('exceeds the maximum') ||
    lower.includes('too large')
  ) {
    return 'Data pengiriman melebihi batas atau format tidak valid. Kurangi jumlah item per resi lalu coba lagi.';
  }
  return rawMessage.trim() && !rawMessage.trim().startsWith('{')
    ? rawMessage.trim()
    : 'Gagal terhubung ke database cloud. Periksa koneksi lalu coba lagi.';
}

function sanitizeNavOrder(raw: unknown): TabKey[] {
  if (!Array.isArray(raw)) return [...DEFAULT_NAV_ORDER];
  const valid = raw.filter((k): k is TabKey =>
    DEFAULT_NAV_ORDER.includes(k as TabKey)
  );
  const unique = Array.from(new Set(valid));
  for (const key of DEFAULT_NAV_ORDER) {
    if (!unique.includes(key)) {
      if (key === 'storage-toko') {
        const sheetIdx = unique.indexOf('sheet');
        if (sheetIdx >= 0) {
          unique.splice(sheetIdx + 1, 0, key);
          continue;
        }
      }
      if (key === 'storage-event') {
        const tokoIdx = unique.indexOf('storage-toko');
        const sheetIdx = unique.indexOf('sheet');
        const anchor = tokoIdx >= 0 ? tokoIdx : sheetIdx;
        if (anchor >= 0) {
          unique.splice(anchor + 1, 0, key);
          continue;
        }
      }
      if (key === 'storage-booth') {
        const eventIdx = unique.indexOf('storage-event');
        const tokoIdx = unique.indexOf('storage-toko');
        const anchor = eventIdx >= 0 ? eventIdx : tokoIdx;
        if (anchor >= 0) {
          unique.splice(anchor + 1, 0, key);
          continue;
        }
      }
      if (key === 'jastiper-keep') {
        const salesIdx = unique.indexOf('sales');
        const outIdx = unique.indexOf('outbound');
        const anchor = salesIdx >= 0 ? salesIdx : outIdx;
        if (anchor >= 0) {
          unique.splice(anchor + 1, 0, key);
          continue;
        }
      }
      unique.push(key);
    }
  }
  return unique;
}

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

interface AppStoreCoreProps {
  activeStore: StoreWorkspace;
  storeDocExists: boolean;
  accessibleStores: StoreWorkspace[];
  isAdminAccount: boolean;
  pendingJoinCount: number;
  authReady: boolean;
  firebaseUser: User | null;
  userProfile: UserProfile | null;
  signingIn: boolean;
  authError: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onOpenAdminHub: () => void;
  onSwitchStore: (store: StoreWorkspace) => void;
  onOpenStorePicker: () => void;
  onLegacyMetricsChange: (metrics: {
    skuCount: number;
    shipmentCount: number;
    saleCount: number;
  }) => void;
  appearanceConfig: AppAppearanceConfig;
  tableStyleConfig: TableStyleConfig;
  onSaveTableStyleConfig: (next: TableStyleConfig) => Promise<void>;
  roleConfigs: RoleConfigMap;
  onSyncRoleConfigs: (next: RoleConfigMap) => void;
  previewRole: UserRole | null;
  onChangePreviewRole: (role: UserRole | null) => void;
  previewBoothId: string | null;
  onChangePreviewBoothId: (boothId: string | null) => void;
  roleModeEnabled: boolean;
}

function AppStoreCore({
  activeStore,
  storeDocExists,
  accessibleStores,
  isAdminAccount,
  pendingJoinCount,
  authReady,
  firebaseUser,
  userProfile,
  signingIn,
  authError,
  onSignIn,
  onSignOut,
  onOpenAdminHub,
  onSwitchStore,
  onOpenStorePicker,
  onLegacyMetricsChange,
  appearanceConfig,
  tableStyleConfig,
  onSaveTableStyleConfig,
  roleConfigs,
  onSyncRoleConfigs,
  previewRole,
  onChangePreviewRole: setPreviewRole,
  previewBoothId,
  onChangePreviewBoothId: setPreviewBoothId,
  roleModeEnabled,
}: AppStoreCoreProps) {
  const isLegacyStore = activeStore.storageMode === 'legacy';
  const wsKey = useCallback(
    (baseKey: string) =>
      getStoreScopedStorageKey(baseKey, activeStore.id, activeStore.storageMode),
    [activeStore.id, activeStore.storageMode]
  );

  const [activeTab, setActiveTab] = useState<TabKey>('sheet');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Permanent Navigation Order + Draft Reorder State
  const [navOrder, setNavOrder] = useState<TabKey[]>(() =>
    sanitizeNavOrder(readStorage<TabKey[]>(wsKey(STORAGE_KEYS.navOrder), DEFAULT_NAV_ORDER))
  );
  const [draftNavOrder, setDraftNavOrder] = useState<TabKey[]>(() =>
    sanitizeNavOrder(readStorage<TabKey[]>(wsKey(STORAGE_KEYS.navOrder), DEFAULT_NAV_ORDER))
  );
  const [isReorderingNav, setIsReorderingNav] = useState(false);
  const [draggingTab, setDraggingTab] = useState<TabKey | null>(null);
  const [navSavedNotice, setNavSavedNotice] = useState<string | null>(null);
  const [showEventSettings, setShowEventSettings] = useState<boolean>(() =>
    readStorage<boolean>(wsKey(STORAGE_KEYS.showEventSettings), true)
  );

  // Event Feature Settings (Optional Menu Pengiriman & SOH/Selisih inactive until post-event)
  const [featureSettings, setFeatureSettings] = useState<EventFeatureSettings>(() => {
    const saved = readStorage<Partial<EventFeatureSettings>>(
      wsKey(STORAGE_KEYS.featureSettings),
      DEFAULT_FEATURE_SETTINGS
    );
    return {
      enableRoleMode:
        typeof saved.enableRoleMode === 'boolean'
          ? saved.enableRoleMode
          : DEFAULT_FEATURE_SETTINGS.enableRoleMode,
      enableTransporterMenu:
        typeof saved.enableTransporterMenu === 'boolean'
          ? saved.enableTransporterMenu
          : DEFAULT_FEATURE_SETTINGS.enableTransporterMenu,
      enableSohAndVariance:
        typeof saved.enableSohAndVariance === 'boolean'
          ? saved.enableSohAndVariance
          : DEFAULT_FEATURE_SETTINGS.enableSohAndVariance,
      enableFinalStockMenu:
        typeof saved.enableFinalStockMenu === 'boolean'
          ? saved.enableFinalStockMenu
          : DEFAULT_FEATURE_SETTINGS.enableFinalStockMenu,
    };
  });

  const [whitewashCutoffIso, setWhitewashCutoffIso] = useState<string>(() =>
    readStorage<string>(wsKey(STORAGE_KEYS.whitewashCutoff), '')
  );
  const [whitewashVersion, setWhitewashVersion] = useState<number>(() =>
    readStorage<number>(wsKey(STORAGE_KEYS.whitewashVersion), 0)
  );
  const [eventArchives, setEventArchives] = useState<EventArchiveEntry[]>(() =>
    readStorage<EventArchiveEntry[]>(wsKey(STORAGE_KEYS.eventArchives), [])
  );
  const [whitewashSyncNotice, setWhitewashSyncNotice] = useState<string | null>(null);
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);
  const whitewashCutoffIsoRef = React.useRef<string>(whitewashCutoffIso);
  const appliedWhitewashVersionRef = React.useRef<number>(whitewashVersion);

  const [localActivityLogs, setLocalActivityLogs] = useState<LocalActivityEntry[]>(() =>
    loadLocalActivityLogs()
  );
  const [cloudAuditLogs, setCloudAuditLogs] = useState<AuditLogEntry[]>([]);
  const [cloudAuditError, setCloudAuditError] = useState<string | null>(null);

  useEffect(() => {
    if (activeTab !== 'activity-log' || !isLegacyStore) {
      setCloudAuditLogs([]);
      setCloudAuditError(null);
      return;
    }
    const isAdminViewer =
      isLobbyOwnerEmail(firebaseUser?.email) || userProfile?.role === 'SUPER_ADMIN';
    if (!firebaseUser || !userProfile || !userProfile.isActive || !isAdminViewer) {
      setCloudAuditLogs([]);
      setCloudAuditError(null);
      return;
    }
    setCloudAuditError(null);
    const unsub = subscribeRecentAuditLogs(userProfile, {
      onLogs: (logs) => setCloudAuditLogs(logs),
      onError: (err) => setCloudAuditError(err.message || 'Gagal memuat Cloud Audit.'),
    });
    return () => unsub();
  }, [activeTab, firebaseUser, userProfile, isLegacyStore]);
  const [cloudLocations, setCloudLocations] = useState<WarehouseLocation[]>([]);
  const [cloudUsers, setCloudUsers] = useState<UserProfile[]>([]);
  const [storeJoinRequests, setStoreJoinRequests] = useState<StoreJoinRequest[]>([]);
  const [storeTeamUsers, setStoreTeamUsers] = useState<UserProfile[]>([]);
  const [cloudProducts, setCloudProducts] = useState<MasterProduct[]>([]);
  const [cloudTransfers, setCloudTransfers] = useState<TransferDocument[]>([]);
  const prevCloudShipmentIdsRef = React.useRef<Set<string>>(new Set());

  // PIN Authority / Security Lock State (1 shared global PIN controlled by SUPER_ADMIN via Firestore)
  const [pinConfig, setPinConfig] = useState<PinAuthorityConfig>(() => loadPinConfig());
  const [isAuthorityUnlocked, setIsAuthorityUnlocked] = useState(false);
  const [isSavingPinConfig, setIsSavingPinConfig] = useState(false);
  const [pinSaveError, setPinSaveError] = useState<string | null>(null);
  const [pinModal, setPinModal] = useState<{
    open: boolean;
    mode: 'verify' | 'settings';
    actionDescription?: string;
    singleActionOnly?: boolean;
    pendingAction?: () => void;
  }>({
    open: false,
    mode: 'verify',
  });

  const isEditLocked = pinConfig.enabled && !isAuthorityUnlocked;

  const requestAuthority = useCallback(
    (actionDescription: string, onAuthorized: () => void) => {
      if (!pinConfig.enabled || isAuthorityUnlocked) {
        onAuthorized();
        return;
      }
      setPinModal({
        open: true,
        mode: 'verify',
        actionDescription,
        singleActionOnly: false,
        pendingAction: onAuthorized,
      });
    },
    [pinConfig.enabled, isAuthorityUnlocked]
  );

  // Strict single-action PIN prompt (e.g. KM edit in Menu Pengiriman): always requires PIN
  // even when session lock is unlocked or global PIN toggle is off, and never unlocks Dashboard session.
  const requestStrictPinAuthority = useCallback(
    (actionDescription: string, onAuthorized: () => void) => {
      setPinModal({
        open: true,
        mode: 'verify',
        actionDescription,
        singleActionOnly: true,
        pendingAction: onAuthorized,
      });
    },
    []
  );

  const openUnlockPrompt = useCallback(
    (actionDescription = 'Buka kunci otorisasi untuk mengubah atau menghapus data') => {
      if (!pinConfig.enabled) return;
      setPinModal({
        open: true,
        mode: 'verify',
        actionDescription,
        singleActionOnly: false,
        pendingAction: undefined,
      });
    },
    [pinConfig.enabled]
  );

  const openPinSettings = useCallback(() => {
    setPinSaveError(null);
    setPinModal({
      open: true,
      mode: 'settings',
      actionDescription: undefined,
      singleActionOnly: false,
      pendingAction: undefined,
    });
  }, []);

  const handlePinVerified = useCallback((keepUnlockedForSession: boolean) => {
    if (keepUnlockedForSession) {
      setIsAuthorityUnlocked(true);
    }
    setPinModal((prev) => {
      const actionToRun = prev.pendingAction;
      if (actionToRun) {
        setTimeout(() => {
          actionToRun();
        }, 0);
      }
      return { open: false, mode: 'verify', singleActionOnly: false };
    });
  }, []);

  const wsSnapshotForPinRef = React.useRef<{
    dateConfig: DateColumnsConfig;
    featureSettings: {
      enableRoleMode: boolean;
      enableTransporterMenu: boolean;
      enableSohAndVariance: boolean;
      enableFinalStockMenu: boolean;
    };
    navOrder: TabKey[];
  } | null>(null);

  const handleUpdatePinConfig = useCallback(
    async (next: PinAuthorityConfig) => {
      setPinSaveError(null);
      if (!userProfile || userProfile.role !== 'SUPER_ADMIN') {
        const msg = 'Hanya Developer yang dapat mengubah PIN kunci global.';
        setPinSaveError(msg);
        throw new Error(msg);
      }
      const enriched: PinAuthorityConfig = {
        ...next,
        updatedByName: userProfile.displayName || userProfile.email || 'Admin',
      };
      setIsSavingPinConfig(true);
      try {
        const fallbackWs = wsSnapshotForPinRef.current || {
          dateConfig: DEFAULT_DATE_CONFIG,
          featureSettings: {
            enableRoleMode: true,
            enableTransporterMenu: true,
            enableSohAndVariance: true,
            enableFinalStockMenu: true,
          },
          navOrder: DEFAULT_NAV_ORDER,
        };
        if (isLegacyStore) {
          await saveCloudPinConfig(userProfile, enriched, fallbackWs, cloudWsExistsRef.current);
          cloudWsExistsRef.current = true;
        }
        setPinConfig(enriched);
        savePinConfig(enriched);
      } catch (err) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Gagal menyimpan PIN global ke cloud.';
        setPinSaveError(msg);
        throw new Error(msg);
      } finally {
        setIsSavingPinConfig(false);
      }
    },
    [userProfile, isLegacyStore]
  );

  // Stock Card State
  const [items, setItems] = useState<StockItem[]>(() =>
    sortStockItemsAlphabetically(readStorage<StockItem[]>(wsKey(STORAGE_KEYS.items), []))
  );
  const [dateConfig, setDateConfig] = useState<DateColumnsConfig>(() => {
    const stored = readStorage<DateColumnsConfig>(wsKey(STORAGE_KEYS.dates), DEFAULT_DATE_CONFIG);
    return {
      ...stored,
      fisikDates: getEffectiveFisikDates(stored),
    };
  });
  const [outbounds, setOutbounds] = useState<OutboundRecord[]>(() =>
    readStorage<OutboundRecord[]>(wsKey(STORAGE_KEYS.outbounds), [])
  );
  const [salesRecords, setSalesRecords] = useState<SaleRecord[]>(() =>
    readStorage<SaleRecord[]>(wsKey(STORAGE_KEYS.sales), [])
  );
  const [jastiperKeeps, setJastiperKeeps] = useState<JastiperKeepRecord[]>(() =>
    readStorage<JastiperKeepRecord[]>(wsKey(STORAGE_KEYS.jastiperKeeps), [])
  );
  const [shipments, setShipments] = useState<CourierShipment[]>(() =>
    readStorage<CourierShipment[]>(wsKey(STORAGE_KEYS.shipments), [])
  );
  const shipmentsRef = React.useRef(shipments);
  shipmentsRef.current = shipments;
  const [dailyOpnames, setDailyOpnames] = useState<DailyOpnameSession[]>(() =>
    readStorage<DailyOpnameSession[]>(wsKey(STORAGE_KEYS.dailyOpnames), [])
  );
  const [finalOpnames, setFinalOpnames] = useState<DailyOpnameSession[]>(() =>
    readStorage<DailyOpnameSession[]>(wsKey(STORAGE_KEYS.finalOpnames), [])
  );
  const [eventDailyOpnames, setEventDailyOpnames] = useState<DailyOpnameSession[]>(() =>
    readStorage<DailyOpnameSession[]>(wsKey(STORAGE_KEYS.eventDailyOpnames), [])
  );
  const [localBooths, setLocalBooths] = useState<BoothProfile[]>(() => {
    const saved = readStorage<BoothProfile[]>(wsKey(STORAGE_KEYS.booths), []);
    return Array.isArray(saved) ? saved : [];
  });
  const [boothSkuMap, setBoothSkuMap] = useState<Record<string, string[]>>(() =>
    readStorage<Record<string, string[]>>(wsKey(STORAGE_KEYS.boothSkuMap), {})
  );
  const [boothBrandKeywordsMap, setBoothBrandKeywordsMap] = useState<Record<string, string[]>>(
    () => readStorage<Record<string, string[]>>(wsKey(STORAGE_KEYS.boothBrandKeywordsMap), {})
  );
  const [selectedBoothId, setSelectedBoothId] = useState<string>('ALL');
  const [boothReceipts, setBoothReceipts] = useState<BoothReceiptRecord[]>(() =>
    readStorage<BoothReceiptRecord[]>(wsKey(STORAGE_KEYS.boothReceipts), [])
  );
  const [boothDailyOpnames, setBoothDailyOpnames] = useState<DailyOpnameSession[]>(() =>
    readStorage<DailyOpnameSession[]>(wsKey(STORAGE_KEYS.boothDailyOpnames), [])
  );
  const [localEventBoothTransfers, setLocalEventBoothTransfers] = useState<TransferDocument[]>(() =>
    readStorage<TransferDocument[]>(wsKey(STORAGE_KEYS.eventBoothTransfers), [])
  );

  // Cross-tab quick links
  const [outboundPreselectId, setOutboundPreselectId] = useState<string | null>(null);
  const [draftCourierOutbound, setDraftCourierOutbound] = useState<OutboundRecord | null>(null);

  // Google Maps Demo Key Quota State
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  // Real-time Full Cloud Sync refs (prevent echo loops & accidental overwrites)
  const cloudWsLoadedRef = React.useRef(false);
  const cloudWsExistsRef = React.useRef(false);
  const cloudWsHashRef = React.useRef<string>('');
  const cloudWsDateHashRef = React.useRef<string>('');
  const cloudStockLoadedRef = React.useRef(false);
  const cloudStockHasDataRef = React.useRef(false);
  const cloudStockHashesRef = React.useRef<Map<string, string>>(new Map());
  const cloudOpsLoadedRef = React.useRef(false);
  const cloudOpsHashesRef = React.useRef<Map<string, string>>(new Map());
  const userMutatedStockRef = React.useRef(false);
  const loadedFromBundledTemplateRef = React.useRef(false);
  const pendingStockPushRef = React.useRef(false);
  const activeStockPushCountRef = React.useRef(0);
  const pendingStockDeletesRef = React.useRef<Set<string>>(new Set());
  const pendingStockReplaceRef = React.useRef(false);
  const pendingFullReplaceKeepIdsRef = React.useRef<Set<string> | null>(null);
  const stockSyncFailedRef = React.useRef(false);
  const isWhitewashingStockRef = React.useRef(false);
  const isWhitewashingOpsRef = React.useRef(false);
  const isApplyingRemoteStockRef = React.useRef(false);
  const prevItemsSnapshotRef = React.useRef<Map<string, StockItem>>(new Map());
  const itemsLatestRef = React.useRef<StockItem[]>(items);
  itemsLatestRef.current = items;
  const userProfileRef = React.useRef<UserProfile | null>(userProfile);
  userProfileRef.current = userProfile;

  const queueDeletesForReplace = useCallback((nextItems: StockItem[]) => {
    const nextSafeIds = new Set(nextItems.map((it) => toCloudSafeId(it.id, 'sku')));
    const nextRawIds = new Set(nextItems.map((it) => it.id));
    pendingFullReplaceKeepIdsRef.current = new Set([...nextSafeIds, ...nextRawIds]);
    for (const existing of itemsLatestRef.current) {
      const safeExisting = toCloudSafeId(existing.id, 'sku');
      if (!nextSafeIds.has(safeExisting) && !nextRawIds.has(existing.id)) {
        pendingStockDeletesRef.current.add(safeExisting);
      }
    }
    for (const cloudDocId of cloudStockHashesRef.current.keys()) {
      const safeCloudId = toCloudSafeId(cloudDocId, 'sku');
      if (!nextSafeIds.has(safeCloudId) && !nextRawIds.has(cloudDocId)) {
        pendingStockDeletesRef.current.add(cloudDocId);
      }
    }
  }, []);
  const [cloudLocationsLoaded, setCloudLocationsLoaded] = useState(false);
  const [wsCloudReady, setWsCloudReady] = useState(false);
  const [stockCloudReady, setStockCloudReady] = useState(false);
  const [opsCloudReady, setOpsCloudReady] = useState(false);
  const [cloudSyncWarning, setCloudSyncWarning] = useState<string | null>(null);
  const [isSyncingCatalog, setIsSyncingCatalog] = useState(false);

  const navOrderRef = React.useRef(navOrder);
  navOrderRef.current = navOrder;

  // Bundled template CSV is strictly opt-in via the "Muat Ulang Template" button (never auto-seeded into live cloud data)

  // Persist operational data in store-scoped localStorage
  useEffect(() => {
    try {
      localStorage.setItem(wsKey(STORAGE_KEYS.items), JSON.stringify(items));
    } catch {
      // ignore quota errors
    }
  }, [items, wsKey]);

  useEffect(() => {
    try {
      localStorage.setItem(wsKey(STORAGE_KEYS.dates), JSON.stringify(dateConfig));
    } catch {
      // ignore
    }
  }, [dateConfig, wsKey]);

  useEffect(() => {
    try {
      localStorage.setItem(wsKey(STORAGE_KEYS.outbounds), JSON.stringify(outbounds));
    } catch {
      // ignore
    }
  }, [outbounds, wsKey]);

  useEffect(() => {
    try {
      localStorage.setItem(wsKey(STORAGE_KEYS.sales), JSON.stringify(salesRecords));
    } catch {
      // ignore
    }
  }, [salesRecords, wsKey]);

  useEffect(() => {
    try {
      localStorage.setItem(wsKey(STORAGE_KEYS.jastiperKeeps), JSON.stringify(jastiperKeeps));
    } catch {
      // ignore
    }
  }, [jastiperKeeps, wsKey]);

  useEffect(() => {
    try {
      localStorage.setItem(wsKey(STORAGE_KEYS.shipments), JSON.stringify(shipments));
    } catch {
      // ignore
    }
  }, [shipments, wsKey]);

  useEffect(() => {
    try {
      localStorage.setItem(wsKey(STORAGE_KEYS.dailyOpnames), JSON.stringify(dailyOpnames));
    } catch {
      // ignore
    }
  }, [dailyOpnames, wsKey]);

  useEffect(() => {
    try {
      localStorage.setItem(wsKey(STORAGE_KEYS.finalOpnames), JSON.stringify(finalOpnames));
    } catch {
      // ignore
    }
  }, [finalOpnames, wsKey]);

  useEffect(() => {
    try {
      localStorage.setItem(
        wsKey(STORAGE_KEYS.eventDailyOpnames),
        JSON.stringify(eventDailyOpnames)
      );
    } catch {
      // ignore
    }
  }, [eventDailyOpnames, wsKey]);

  useEffect(() => {
    try {
      localStorage.setItem(wsKey(STORAGE_KEYS.booths), JSON.stringify(localBooths));
    } catch {
      // ignore
    }
  }, [localBooths, wsKey]);

  useEffect(() => {
    try {
      localStorage.setItem(wsKey(STORAGE_KEYS.boothSkuMap), JSON.stringify(boothSkuMap));
    } catch {
      // ignore
    }
  }, [boothSkuMap, wsKey]);

  useEffect(() => {
    try {
      localStorage.setItem(
        wsKey(STORAGE_KEYS.boothBrandKeywordsMap),
        JSON.stringify(boothBrandKeywordsMap)
      );
    } catch {
      // ignore
    }
  }, [boothBrandKeywordsMap, wsKey]);

  useEffect(() => {
    try {
      localStorage.setItem(wsKey(STORAGE_KEYS.boothReceipts), JSON.stringify(boothReceipts));
    } catch {
      // ignore
    }
  }, [boothReceipts, wsKey]);

  useEffect(() => {
    try {
      localStorage.setItem(
        wsKey(STORAGE_KEYS.boothDailyOpnames),
        JSON.stringify(boothDailyOpnames)
      );
    } catch {
      // ignore
    }
  }, [boothDailyOpnames, wsKey]);

  useEffect(() => {
    try {
      localStorage.setItem(
        wsKey(STORAGE_KEYS.eventBoothTransfers),
        JSON.stringify(localEventBoothTransfers)
      );
    } catch {
      // ignore
    }
  }, [localEventBoothTransfers, wsKey]);

  useEffect(() => {
    try {
      localStorage.setItem(wsKey(STORAGE_KEYS.featureSettings), JSON.stringify(featureSettings));
    } catch {
      // ignore
    }
  }, [featureSettings, wsKey]);

  useEffect(() => {
    try {
      localStorage.setItem(wsKey(STORAGE_KEYS.roleConfigs), JSON.stringify(roleConfigs));
    } catch {
      // ignore
    }
  }, [roleConfigs, wsKey]);

  useEffect(() => {
    whitewashCutoffIsoRef.current = whitewashCutoffIso;
    try {
      localStorage.setItem(
        wsKey(STORAGE_KEYS.whitewashCutoff),
        JSON.stringify(whitewashCutoffIso)
      );
    } catch {
      // ignore
    }
  }, [whitewashCutoffIso, wsKey]);

  useEffect(() => {
    appliedWhitewashVersionRef.current = whitewashVersion;
    try {
      localStorage.setItem(
        wsKey(STORAGE_KEYS.whitewashVersion),
        JSON.stringify(whitewashVersion)
      );
    } catch {
      // ignore
    }
  }, [whitewashVersion, wsKey]);

  useEffect(() => {
    try {
      localStorage.setItem(wsKey(STORAGE_KEYS.eventArchives), JSON.stringify(eventArchives));
    } catch {
      // ignore
    }
  }, [eventArchives, wsKey]);

  // Keep Admin Hub metrics updated accurately
  useEffect(() => {
    if (isLegacyStore) {
      onLegacyMetricsChange({
        skuCount: items.length,
        shipmentCount: shipments.length,
        saleCount: salesRecords.length,
      });
    }
    if (!storeDocExists || !userProfile || !userProfile.isActive || userProfile.role === 'PENDING') {
      return;
    }
    const nextSku = items.length;
    const nextShip = shipments.length;
    const nextSale = salesRecords.length;
    if (
      nextSku === activeStore.skuCount &&
      nextShip === activeStore.shipmentCount &&
      nextSale === activeStore.saleCount
    ) {
      return;
    }
    const timer = setTimeout(() => {
      void updateStoreSummaryMetrics(userProfile.uid, activeStore.id, {
        skuCount: nextSku,
        shipmentCount: nextShip,
        saleCount: nextSale,
      });
    }, 2000);
    return () => clearTimeout(timer);
  }, [
    isLegacyStore,
    storeDocExists,
    activeStore.id,
    activeStore.skuCount,
    activeStore.shipmentCount,
    activeStore.saleCount,
    items.length,
    shipments.length,
    salesRecords.length,
    userProfile,
    onLegacyMetricsChange,
  ]);

  const itemsRef = React.useRef<StockItem[]>(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const dateConfigRef = React.useRef<DateColumnsConfig>(dateConfig);
  useEffect(() => {
    dateConfigRef.current = dateConfig;
  }, [dateConfig]);

  const applyWhitewashLocally = useCallback(
    (
      opts: {
        deleteAllSkus: boolean;
        resetItemMovements: boolean;
        zeroDcAwal: boolean;
        clearSales: boolean;
        clearOutbounds: boolean;
        clearShipments: boolean;
        clearDailyAndFinalOpnames: boolean;
        clearEventAndBoothTransfers: boolean;
        clearBoothsAndSkuMap: boolean;
        applyNewEventSchedule: boolean;
        newEventName?: string;
        newStartIso?: string;
        newEndIso?: string;
      },
      executedAtIso: string,
      execOpts?: { skipStockPush?: boolean }
    ) => {
      const shouldPushStock =
        !execOpts?.skipStockPush && isCentralRole(userProfileRef.current?.role);

      if (opts.deleteAllSkus) {
        if (shouldPushStock) {
          queueDeletesForReplace([]);
          loadedFromBundledTemplateRef.current = false;
          pendingStockReplaceRef.current = true;
          userMutatedStockRef.current = true;
          pendingStockPushRef.current = true;
        }
        setItems([]);
      } else if (opts.resetItemMovements || opts.zeroDcAwal) {
        if (shouldPushStock) {
          loadedFromBundledTemplateRef.current = false;
          pendingStockReplaceRef.current = true;
          userMutatedStockRef.current = true;
          pendingStockPushRef.current = true;
        }
        setItems((prev) =>
          prev.map((it) => ({
            ...it,
            alokasiDcAwal: opts.zeroDcAwal ? 0 : it.alokasiDcAwal,
            alokasiDcTambahan: opts.resetItemMovements ? {} : it.alokasiDcTambahan,
            alokasiIbt: opts.resetItemMovements ? {} : it.alokasiIbt,
            out: opts.resetItemMovements ? {} : it.out,
            sales: opts.resetItemMovements ? null : it.sales,
            fisik: opts.resetItemMovements ? null : it.fisik,
            fisikByDate: opts.resetItemMovements ? {} : it.fisikByDate,
            fisikAkhir: opts.resetItemMovements ? null : it.fisikAkhir,
            soh: opts.resetItemMovements ? null : it.soh,
            updatedAt: executedAtIso,
          }))
        );
      }

      if (opts.clearSales) setSalesRecords([]);
      if (opts.clearOutbounds) setOutbounds([]);
      if (opts.clearSales && opts.clearOutbounds) setJastiperKeeps([]);
      if (opts.clearShipments) {
        setShipments([]);
        setDraftCourierOutbound(null);
        prevCloudShipmentIdsRef.current = new Set();
      }
      if (opts.clearDailyAndFinalOpnames) {
        setDailyOpnames([]);
        setFinalOpnames([]);
        setEventDailyOpnames([]);
        setBoothDailyOpnames([]);
      }
      if (opts.clearEventAndBoothTransfers || opts.clearShipments) {
        whitewashCutoffIsoRef.current = executedAtIso;
        setWhitewashCutoffIso(executedAtIso);
      }
      if (opts.clearEventAndBoothTransfers) {
        setBoothReceipts([]);
        setLocalEventBoothTransfers([]);
      }
      if (opts.clearBoothsAndSkuMap) {
        setLocalBooths([]);
        setBoothSkuMap({});
        setBoothBrandKeywordsMap({});
        setSelectedBoothId('ALL');
      }
      if (opts.applyNewEventSchedule) {
        const currentDates = dateConfigRef.current;
        const cleanName =
          (opts.newEventName || '').trim() || currentDates.eventName || 'Event Baru';
        if (opts.newStartIso && opts.newEndIso) {
          const applied = applyEventDateSchedule(
            opts.deleteAllSkus ? [] : itemsRef.current,
            currentDates,
            {
              eventName: cleanName,
              startIso: opts.newStartIso,
              endIso: opts.newEndIso,
            }
          );
          setDateConfig(applied.nextDateConfig);
        } else {
          setDateConfig((prev) => ({
            ...prev,
            eventName: cleanName,
          }));
        }
      }
    },
    [queueDeletesForReplace]
  );

  useEffect(() => {
    try {
      localStorage.setItem(
        wsKey(STORAGE_KEYS.showEventSettings),
        JSON.stringify(showEventSettings)
      );
    } catch {
      // ignore
    }
  }, [showEventSettings, wsKey]);

  // Isolated Cloud Sync for scoped stores (/stores/{storeId}/state/{stock|ops|shipments|meta})
  const scopedStockReadyRef = React.useRef(false);
  const scopedOpsReadyRef = React.useRef(false);
  const scopedShipmentsReadyRef = React.useRef(false);
  const scopedMetaReadyRef = React.useRef(false);
  const scopedStockHashRef = React.useRef('');
  const scopedOpsHashRef = React.useRef('');
  const scopedShipmentsHashRef = React.useRef('');
  const scopedMetaHashRef = React.useRef('');
  const scopedStockVerRef = React.useRef(0);
  const scopedOpsVerRef = React.useRef(0);
  const scopedShipmentsVerRef = React.useRef(0);
  const scopedMetaVerRef = React.useRef(0);
  const [scopedReadyTick, setScopedReadyTick] = useState(0);

  useEffect(() => {
    if (isLegacyStore || !authReady || !userProfile || !userProfile.isActive || userProfile.role === 'PENDING') {
      return;
    }
    const sid = activeStore.id;
    const unsubStock = subscribeStoreStateDoc<{ items: StockItem[] }>(
      sid,
      'stock',
      (data, ver, rawHash) => {
        scopedStockReadyRef.current = true;
        scopedStockVerRef.current = ver;
        scopedStockHashRef.current = rawHash;
        if (data && Array.isArray(data.items)) {
          setItems(sortStockItemsAlphabetically(data.items));
        }
        setScopedReadyTick((t) => t + 1);
      },
      () => {
        scopedStockReadyRef.current = true;
      }
    );
    const unsubOps = subscribeStoreStateDoc<{
      outbounds?: OutboundRecord[];
      salesRecords?: SaleRecord[];
      jastiperKeeps?: JastiperKeepRecord[];
      dailyOpnames?: DailyOpnameSession[];
      finalOpnames?: DailyOpnameSession[];
      eventDailyOpnames?: DailyOpnameSession[];
      localBooths?: BoothProfile[];
      boothSkuMap?: Record<string, string[]>;
      boothBrandKeywordsMap?: Record<string, string[]>;
      boothReceipts?: BoothReceiptRecord[];
      boothDailyOpnames?: DailyOpnameSession[];
      localEventBoothTransfers?: TransferDocument[];
    }>(
      sid,
      'ops',
      (data, ver, rawHash) => {
        scopedOpsReadyRef.current = true;
        scopedOpsVerRef.current = ver;
        scopedOpsHashRef.current = rawHash;
        if (data) {
          if (Array.isArray(data.outbounds)) setOutbounds(data.outbounds);
          if (Array.isArray(data.salesRecords)) setSalesRecords(data.salesRecords);
          if (Array.isArray(data.jastiperKeeps)) setJastiperKeeps(data.jastiperKeeps);
          if (Array.isArray(data.dailyOpnames)) setDailyOpnames(data.dailyOpnames);
          if (Array.isArray(data.finalOpnames)) setFinalOpnames(data.finalOpnames);
          if (Array.isArray(data.eventDailyOpnames)) setEventDailyOpnames(data.eventDailyOpnames);
          if (Array.isArray(data.localBooths)) setLocalBooths(data.localBooths);
          if (data.boothSkuMap && typeof data.boothSkuMap === 'object') {
            setBoothSkuMap(data.boothSkuMap);
          }
          if (data.boothBrandKeywordsMap && typeof data.boothBrandKeywordsMap === 'object') {
            setBoothBrandKeywordsMap(data.boothBrandKeywordsMap);
          }
          if (Array.isArray(data.boothReceipts)) setBoothReceipts(data.boothReceipts);
          if (Array.isArray(data.boothDailyOpnames)) setBoothDailyOpnames(data.boothDailyOpnames);
          if (Array.isArray(data.localEventBoothTransfers)) {
            setLocalEventBoothTransfers(data.localEventBoothTransfers);
          }
        }
        setScopedReadyTick((t) => t + 1);
      },
      () => {
        scopedOpsReadyRef.current = true;
      }
    );
    const unsubShips = subscribeStoreStateDoc<{ shipments: CourierShipment[] }>(
      sid,
      'shipments',
      (data, ver, rawHash) => {
        scopedShipmentsReadyRef.current = true;
        scopedShipmentsVerRef.current = ver;
        scopedShipmentsHashRef.current = rawHash;
        if (data && Array.isArray(data.shipments)) {
          setShipments(data.shipments);
        }
        setScopedReadyTick((t) => t + 1);
      },
      () => {
        scopedShipmentsReadyRef.current = true;
      }
    );
    const unsubMeta = subscribeStoreStateDoc<{
      dateConfig?: DateColumnsConfig;
      featureSettings?: EventFeatureSettings;
      navOrder?: TabKey[];
      pinConfig?: PinAuthorityConfig;
      whitewashCutoffIso?: string;
      whitewashVersion?: number;
      eventArchives?: EventArchiveEntry[];
    }>(
      sid,
      'meta',
      (data, ver, rawHash) => {
        scopedMetaReadyRef.current = true;
        scopedMetaVerRef.current = ver;
        scopedMetaHashRef.current = rawHash;
        if (data) {
          if (data.dateConfig) {
            setDateConfig({
              ...data.dateConfig,
              fisikDates: getEffectiveFisikDates(data.dateConfig),
            });
          }
          if (data.featureSettings) {
            setFeatureSettings((prev) => ({ ...prev, ...data.featureSettings }));
          }
          if (Array.isArray(data.navOrder) && data.navOrder.length > 0) {
            const clean = sanitizeNavOrder(data.navOrder);
            setNavOrder(clean);
            setDraftNavOrder(clean);
          }
          if (data.pinConfig) {
            setPinConfig(data.pinConfig);
          }
          if (typeof data.whitewashCutoffIso === 'string') {
            setWhitewashCutoffIso(data.whitewashCutoffIso);
          }
          if (typeof data.whitewashVersion === 'number') {
            setWhitewashVersion(data.whitewashVersion);
          }
          if (Array.isArray(data.eventArchives)) {
            setEventArchives(data.eventArchives.slice(0, 30));
          }
        }
        setScopedReadyTick((t) => t + 1);
      },
      () => {
        scopedMetaReadyRef.current = true;
      }
    );
    return () => {
      scopedStockReadyRef.current = false;
      scopedOpsReadyRef.current = false;
      scopedShipmentsReadyRef.current = false;
      scopedMetaReadyRef.current = false;
      unsubStock();
      unsubOps();
      unsubShips();
      unsubMeta();
    };
  }, [isLegacyStore, authReady, activeStore.id, userProfile?.uid, userProfile?.isActive, userProfile?.role]);

  // Scoped store debounced pushes
  useEffect(() => {
    if (
      isLegacyStore ||
      !scopedStockReadyRef.current ||
      !userProfile ||
      !userProfile.isActive ||
      userProfile.role === 'PENDING'
    ) {
      return;
    }
    const payload = { items };
    const serialized = JSON.stringify(payload);
    if (serialized === scopedStockHashRef.current) return;
    if (!scopedStockHashRef.current && items.length === 0) return;
    const timer = setTimeout(() => {
      void saveStoreStateDoc(
        userProfile.uid,
        activeStore.id,
        'stock',
        payload,
        scopedStockVerRef.current + 1
      )
        .then((savedHash) => {
          scopedStockHashRef.current = savedHash;
          scopedStockVerRef.current += 1;
          setCloudSyncWarning(null);
        })
        .catch((err) => {
          setCloudSyncWarning(err instanceof Error ? err.message : 'Gagal menyimpan stok toko ke cloud.');
        });
    }, 650);
    return () => clearTimeout(timer);
  }, [isLegacyStore, activeStore.id, userProfile, items, scopedReadyTick]);

  useEffect(() => {
    if (
      isLegacyStore ||
      !scopedOpsReadyRef.current ||
      !userProfile ||
      !userProfile.isActive ||
      userProfile.role === 'PENDING'
    ) {
      return;
    }
    const payload = {
      outbounds,
      salesRecords,
      jastiperKeeps,
      dailyOpnames,
      finalOpnames,
      eventDailyOpnames,
      localBooths,
      boothSkuMap,
      boothBrandKeywordsMap,
      boothReceipts,
      boothDailyOpnames,
      localEventBoothTransfers,
    };
    const serialized = JSON.stringify(payload);
    if (serialized === scopedOpsHashRef.current) return;
    const hasAnyOps =
      outbounds.length +
        salesRecords.length +
        jastiperKeeps.length +
        dailyOpnames.length +
        finalOpnames.length +
        eventDailyOpnames.length +
        localBooths.length +
        boothReceipts.length +
        boothDailyOpnames.length +
        localEventBoothTransfers.length >
      0;
    if (!scopedOpsHashRef.current && !hasAnyOps) return;
    const timer = setTimeout(() => {
      void saveStoreStateDoc(
        userProfile.uid,
        activeStore.id,
        'ops',
        payload,
        scopedOpsVerRef.current + 1
      )
        .then((savedHash) => {
          scopedOpsHashRef.current = savedHash;
          scopedOpsVerRef.current += 1;
          setCloudSyncWarning(null);
        })
        .catch((err) => {
          setCloudSyncWarning(err instanceof Error ? err.message : 'Gagal menyimpan transaksi toko ke cloud.');
        });
    }, 800);
    return () => clearTimeout(timer);
  }, [
    isLegacyStore,
    activeStore.id,
    userProfile,
    outbounds,
    salesRecords,
    jastiperKeeps,
    dailyOpnames,
    finalOpnames,
    eventDailyOpnames,
    localBooths,
    boothSkuMap,
    boothBrandKeywordsMap,
    boothReceipts,
    boothDailyOpnames,
    localEventBoothTransfers,
    scopedReadyTick,
  ]);

  useEffect(() => {
    if (
      isLegacyStore ||
      !scopedShipmentsReadyRef.current ||
      !userProfile ||
      !userProfile.isActive ||
      userProfile.role === 'PENDING'
    ) {
      return;
    }
    const payload = { shipments };
    const serialized = JSON.stringify(payload);
    if (serialized === scopedShipmentsHashRef.current) return;
    if (!scopedShipmentsHashRef.current && shipments.length === 0) return;
    const timer = setTimeout(() => {
      void saveStoreStateDoc(
        userProfile.uid,
        activeStore.id,
        'shipments',
        payload,
        scopedShipmentsVerRef.current + 1
      )
        .then((savedHash) => {
          scopedShipmentsHashRef.current = savedHash;
          scopedShipmentsVerRef.current += 1;
          setCloudSyncWarning(null);
        })
        .catch((err) => {
          setCloudSyncWarning(err instanceof Error ? err.message : 'Gagal menyimpan pengiriman toko ke cloud.');
        });
    }, 750);
    return () => clearTimeout(timer);
  }, [isLegacyStore, activeStore.id, userProfile, shipments, scopedReadyTick]);

  useEffect(() => {
    if (
      isLegacyStore ||
      !scopedMetaReadyRef.current ||
      !userProfile ||
      !userProfile.isActive ||
      userProfile.role === 'PENDING'
    ) {
      return;
    }
    const payload = {
      dateConfig,
      featureSettings,
      navOrder,
      pinConfig,
      whitewashCutoffIso,
      whitewashVersion,
      eventArchives,
    };
    const serialized = JSON.stringify(payload);
    if (serialized === scopedMetaHashRef.current) return;
    const timer = setTimeout(() => {
      void saveStoreStateDoc(
        userProfile.uid,
        activeStore.id,
        'meta',
        payload,
        scopedMetaVerRef.current + 1
      )
        .then((savedHash) => {
          scopedMetaHashRef.current = savedHash;
          scopedMetaVerRef.current += 1;
        })
        .catch((err) => {
          console.error('Scoped meta save error:', err);
        });
    }, 850);
    return () => clearTimeout(timer);
  }, [
    isLegacyStore,
    activeStore.id,
    userProfile,
    dateConfig,
    featureSettings,
    navOrder,
    pinConfig,
    whitewashCutoffIso,
    whitewashVersion,
    eventArchives,
    scopedReadyTick,
  ]);

  // Subscribe to lightweight role-scoped real-time Users & Booth Locations + Courier Shipments & Master Products (Legacy store only)
  const profileUid = userProfile?.uid || '';
  const profileRole = userProfile?.role || 'PENDING';
  const profileActive = Boolean(userProfile?.isActive);
  const profileBoothKey = (userProfile?.assignedBoothIds || []).join(',');

  useEffect(() => {
    if (!isLegacyStore || !authReady || !userProfile || !profileActive || profileRole === 'PENDING') {
      return;
    }
    const unsubRole = subscribeRoleAndBoothData(userProfile, {
      onLocations: (locs) => {
        setCloudLocations(locs);
        setCloudLocationsLoaded(true);
        if (!locs.some((l) => l.type === 'BOOTH')) {
          setLocalBooths((prev) => {
            const next = prev.filter(
              (b) => b.source !== 'cloud' && !LEGACY_STARTER_BOOTH_IDS.has(b.id)
            );
            return next.length === prev.length ? prev : next;
          });
        }
      },
      onUsers: setCloudUsers,
      onError: (err) => {
        console.error('Role Mode live sync error:', err);
      },
    });
    const unsubProducts = subscribeMasterProducts(userProfile, {
      onProducts: setCloudProducts,
      onError: (err) => {
        console.error('Cloud products sync error:', err);
      },
    });
    const unsubShipments = subscribeCourierShipments(userProfile, {
      onShipments: (remoteList) => {
        const nextCloudIds = new Set(remoteList.map((s) => s.id));
        const prevCloudIds = prevCloudShipmentIdsRef.current;
        const cutoff = whitewashCutoffIsoRef.current;
        setShipments((localList) => {
          const remoteMap = new Map(remoteList.map((r) => [r.id, r]));
          const preservedLocal = localList.filter(
            (l) =>
              !remoteMap.has(l.id) &&
              !prevCloudIds.has(l.id) &&
              (!cutoff || (l.createdAt || '') > cutoff)
          );
          return [...remoteList, ...preservedLocal].sort((a, b) =>
            (b.createdAt || '').localeCompare(a.createdAt || '')
          );
        });
        prevCloudShipmentIdsRef.current = nextCloudIds;
      },
      onError: (err) => {
        console.error('Cloud shipments sync error:', err);
      },
    });
    const unsubTransfers = subscribeBoothTransfers(userProfile, {
      onTransfers: setCloudTransfers,
      onError: (err) => {
        console.error('Cloud booth transfers sync error:', err);
      },
    });
    const unsubRoleConfigs = subscribeRoleConfigs(userProfile, {
      onConfigs: (remoteConfigs) => {
        onSyncRoleConfigs(mergeRoleConfigs(remoteConfigs));
      },
      onWhitewashMeta: (meta: CloudWhitewashMeta) => {
        if (meta.version <= appliedWhitewashVersionRef.current) return;
        appliedWhitewashVersionRef.current = meta.version;
        setWhitewashVersion(meta.version);
        applyWhitewashLocally(meta, meta.executedAt, { skipStockPush: true });
        setWhitewashSyncNotice(
          `Sinkronisasi Pemutihan Event diterima dari ${meta.executedByName || 'Admin'}${
            meta.newEventName ? ` (Event baru: ${meta.newEventName})` : ''
          }. Data perangkat ini telah diperbarui.`
        );
      },
      onBoothSkuConfig: (remoteCfg: BoothSkuConfigMap) => {
        const nextManual: Record<string, string[]> = {};
        const nextKeywords: Record<string, string[]> = {};
        for (const [bId, rule] of Object.entries(remoteCfg)) {
          if (Array.isArray(rule.allowedItemIds)) {
            nextManual[bId] = rule.allowedItemIds;
          }
          const kws = normalizeBrandKeywords(rule.brandKeywords);
          if (kws.length > 0) {
            nextKeywords[bId] = kws;
          }
        }
        setBoothSkuMap(nextManual);
        setBoothBrandKeywordsMap(nextKeywords);
      },
      onError: (err) => {
        console.error('Cloud role configs sync error:', err);
      },
    });
    const unsubWs = subscribeWorkspaceSettings(userProfile, {
      onData: (remote, exists) => {
        cloudWsLoadedRef.current = true;
        cloudWsExistsRef.current = exists;
        if (remote) {
          const normalizedDates: DateColumnsConfig = {
            ...remote.dateConfig,
            fisikDates: getEffectiveFisikDates(remote.dateConfig),
          };
          const normalizedFeatures = {
            enableRoleMode: Boolean(remote.featureSettings.enableRoleMode),
            enableTransporterMenu: Boolean(remote.featureSettings.enableTransporterMenu),
            enableSohAndVariance: Boolean(remote.featureSettings.enableSohAndVariance),
            enableFinalStockMenu: Boolean(remote.featureSettings.enableFinalStockMenu),
          };
          const normalizedNav = remote.navOrder
            ? sanitizeNavOrder(remote.navOrder)
            : navOrderRef.current;

          cloudWsHashRef.current = hashWorkspaceSettings({
            dateConfig: normalizedDates,
            featureSettings: normalizedFeatures,
            navOrder: normalizedNav,
          });
          cloudWsDateHashRef.current = hashWorkspaceSettings({
            dateConfig: normalizedDates,
            featureSettings: {
              enableRoleMode: false,
              enableTransporterMenu: false,
              enableSohAndVariance: false,
              enableFinalStockMenu: false,
            },
          });

          setDateConfig(normalizedDates);
          setFeatureSettings(normalizedFeatures);
          if (remote.navOrder && remote.navOrder.length > 0) {
            setNavOrder(normalizedNav);
            setDraftNavOrder(normalizedNav);
          }
          if (remote.pinConfig) {
            const syncedPin: PinAuthorityConfig = {
              enabled: Boolean(remote.pinConfig.enabled),
              pinHash: remote.pinConfig.pinHash,
              isDefaultPin: Boolean(remote.pinConfig.isDefaultPin),
              updatedAt: remote.pinConfig.updatedAt,
              updatedByName: remote.pinConfig.updatedByName,
            };
            setPinConfig(syncedPin);
            savePinConfig(syncedPin);
          }
        } else {
          cloudWsHashRef.current = '';
          cloudWsDateHashRef.current = '';
        }
        setWsCloudReady(true);
      },
      onError: (err) => {
        console.error('Cloud workspaceSettings sync error:', err);
      },
    });

    const unsubStock = subscribeStockRecords(userProfile, {
      onData: (remoteItems, remoteHashes) => {
        const wasLoaded = cloudStockLoadedRef.current;
        cloudStockLoadedRef.current = true;
        cloudStockHasDataRef.current = remoteItems.length > 0;
        cloudStockHashesRef.current = remoteHashes;

        const remoteSorted = sortStockItemsAlphabetically(remoteItems);
        if (remoteSorted.length > 0) {
          loadedFromBundledTemplateRef.current = false;
        }
        if (pendingStockReplaceRef.current || isWhitewashingStockRef.current || stockSyncFailedRef.current) {
          // While a full replace, whitewash, or failed sync retry is pending, never overwrite local rows with partial remote snapshots
          setStockCloudReady(true);
          return;
        }
        if (pendingStockPushRef.current || activeStockPushCountRef.current > 0) {
          // Smart merge: keep new remote SKUs from other staff while preserving our uncommitted local SKU edits
          const prevSnap = prevItemsSnapshotRef.current;
          const deletedSet = new Set(
            Array.from(pendingStockDeletesRef.current).map((id) => toCloudSafeId(id, 'sku'))
          );
          const mergedMap = new Map<string, StockItem>();
          for (const rem of remoteSorted) {
            if (!deletedSet.has(toCloudSafeId(rem.id, 'sku'))) {
              mergedMap.set(rem.id, rem);
            }
          }
          for (const loc of itemsLatestRef.current) {
            const before = prevSnap.get(loc.id);
            if (!before || hashStockItem(before) !== hashStockItem(loc)) {
              mergedMap.set(loc.id, loc);
            }
          }
          const mergedList = sortStockItemsAlphabetically(Array.from(mergedMap.values()));
          isApplyingRemoteStockRef.current = true;
          setItems(mergedList);
          setStockCloudReady(true);
          return;
        }

        const nextSnap = new Map<string, StockItem>();
        for (const it of remoteSorted) {
          nextSnap.set(it.id, it);
        }
        prevItemsSnapshotRef.current = nextSnap;
        // Always mirror the authoritative cloud state (including empty cloud) so stale localStorage rows never reappear
        if (!userMutatedStockRef.current || remoteSorted.length > 0 || wasLoaded) {
          isApplyingRemoteStockRef.current = true;
          setItems(remoteSorted);
        }
        setStockCloudReady(true);
      },
      onError: (err) => {
        console.error('Cloud stockRecords sync error:', err);
        setCloudSyncWarning('Gagal memuat data Dashboard dari cloud. Periksa koneksi atau hak akses role Anda.');
      },
    });

    const unsubOps = subscribeOpsRecords(userProfile, {
      onData: (bundle, remoteHashes) => {
        cloudOpsLoadedRef.current = true;
        if (isWhitewashingOpsRef.current) {
          setOpsCloudReady(true);
          return;
        }
        cloudOpsHashesRef.current = remoteHashes;
        const central = isCentralRole(userProfile.role);
        // Always mirror authoritative cloud state (including empty cloud) so stale localStorage ops never reappear or re-upload
        if (central) {
          setOutbounds(bundle.outbounds);
          setSalesRecords(bundle.salesRecords);
          setJastiperKeeps(bundle.jastiperKeeps);
          setDailyOpnames(bundle.dailyOpnames);
          setFinalOpnames(bundle.finalOpnames);
          setEventDailyOpnames(bundle.eventDailyOpnames);
        }
        setBoothDailyOpnames(bundle.boothDailyOpnames);
        setBoothReceipts(bundle.boothReceipts);
        setOpsCloudReady(true);
      },
      onError: (err) => {
        console.error('Cloud opsRecords sync error:', err);
      },
    });

    return () => {
      cloudWsLoadedRef.current = false;
      cloudStockLoadedRef.current = false;
      cloudOpsLoadedRef.current = false;
      setWsCloudReady(false);
      setStockCloudReady(false);
      setOpsCloudReady(false);
      unsubRole();
      unsubProducts();
      unsubShipments();
      unsubTransfers();
      unsubRoleConfigs();
      unsubWs();
      unsubStock();
      unsubOps();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLegacyStore, authReady, profileUid, profileRole, profileActive, profileBoothKey]);

  // Keep latest workspace snapshot ref for instant cloud PIN saves
  useEffect(() => {
    wsSnapshotForPinRef.current = { dateConfig, featureSettings, navOrder };
  }, [dateConfig, featureSettings, navOrder]);

  // Push local workspaceSettings changes to Firestore (echo-loop safe, debounced)
  useEffect(() => {
    if (!isLegacyStore || !authReady || !userProfile || !userProfile.isActive || !cloudWsLoadedRef.current) return;
    if (!isCentralRole(userProfile.role)) return;

    const fullPayload = { dateConfig, featureSettings, navOrder };
    const nextHash = hashWorkspaceSettings(fullPayload);
    const nextDateHash = hashWorkspaceSettings({
      dateConfig,
      featureSettings: {
        enableRoleMode: false,
        enableTransporterMenu: false,
        enableSohAndVariance: false,
        enableFinalStockMenu: false,
      },
    });

    if (cloudWsExistsRef.current && nextHash === cloudWsHashRef.current) return;
    if (!cloudWsExistsRef.current && !isAdminOrSupervisor(userProfile.role)) return;

    const onlyDate =
      cloudWsExistsRef.current &&
      !isAdminOrSupervisor(userProfile.role) &&
      nextDateHash !== cloudWsDateHashRef.current;

    if (!isAdminOrSupervisor(userProfile.role) && !onlyDate) return;

    const timer = setTimeout(() => {
      void saveWorkspaceSettings(userProfile, fullPayload, cloudWsExistsRef.current, onlyDate)
        .then(() => {
          cloudWsExistsRef.current = true;
          cloudWsHashRef.current = nextHash;
          cloudWsDateHashRef.current = nextDateHash;
        })
        .catch((err) => {
          console.error('Cloud workspaceSettings write error:', err);
        });
    }, 650);
    return () => clearTimeout(timer);
  }, [authReady, userProfile, dateConfig, featureSettings, navOrder, wsCloudReady]);

  // Push local stockRecords changes via concurrency-safe per-SKU transactions (never overwrites other staff)
  useEffect(() => {
    if (isApplyingRemoteStockRef.current) {
      isApplyingRemoteStockRef.current = false;
      return;
    }
    if (!isLegacyStore || !authReady || !userProfile || !userProfile.isActive || !stockCloudReady) return;
    if (isWhitewashingStockRef.current) return;
    if (!isCentralRole(userProfile.role)) {
      pendingStockPushRef.current = false;
      userMutatedStockRef.current = false;
      pendingStockDeletesRef.current.clear();
      pendingStockReplaceRef.current = false;
      return;
    }
    // Never auto-push unedited bundled template rows to Firestore (even for Super Admin)
    if (loadedFromBundledTemplateRef.current && !userMutatedStockRef.current) {
      return;
    }
    if (userMutatedStockRef.current) {
      loadedFromBundledTemplateRef.current = false;
    }
    // Never auto-push unmutated localStorage items into an empty cloud on mount (even for Super Admin)
    if (!userMutatedStockRef.current && cloudStockHashesRef.current.size === 0) {
      return;
    }

    const prevSnap = prevItemsSnapshotRef.current;
    const mode: 'delta' | 'replace' = pendingStockReplaceRef.current ? 'replace' : 'delta';
    const upserts: StockMutationEntry[] = [];

    for (const item of items) {
      const safeId = toCloudSafeId(item.id, 'sku');
      const before = prevSnap.get(item.id) || null;
      if (!before) {
        if (cloudStockHashesRef.current.get(safeId) !== hashStockItem(item)) {
          upserts.push({ before: null, after: item, mode });
        }
      } else if (hashStockItem(before) !== hashStockItem(item)) {
        upserts.push({ before, after: item, mode });
      }
    }

    const deletedIds = Array.from(pendingStockDeletesRef.current);
    const keepIdsForFullPurge = pendingFullReplaceKeepIdsRef.current;
    if (upserts.length === 0 && deletedIds.length === 0 && !keepIdsForFullPurge) {
      if (activeStockPushCountRef.current === 0) {
        pendingStockPushRef.current = false;
        userMutatedStockRef.current = false;
        pendingStockReplaceRef.current = false;
      }
      return;
    }

    pendingStockPushRef.current = true;
    const delayMs = userMutatedStockRef.current ? 180 : 350;
    const timer = setTimeout(() => {
      activeStockPushCountRef.current += 1;
      const runPush = async () => {
        const res = await syncStockMutations(userProfile, upserts, deletedIds);
        let purgedIds: string[] = [];
        if (keepIdsForFullPurge) {
          purgedIds = await purgeOtherStockRecords(userProfile, keepIdsForFullPurge);
        }
        return {
          committedHashes: res.committedHashes,
          deletedSafeIds: [...res.deletedSafeIds, ...purgedIds],
        };
      };
      void runPush()
        .then(({ committedHashes, deletedSafeIds }) => {
          const nextHashes = new Map(cloudStockHashesRef.current);
          const nextSnap = new Map(prevItemsSnapshotRef.current);
          for (const entry of upserts) {
            nextSnap.set(entry.after.id, entry.after);
          }
          for (const [k, v] of committedHashes.entries()) {
            nextHashes.set(k, v);
          }
          for (const delId of deletedIds) {
            const safeDel = toCloudSafeId(delId, 'sku');
            pendingStockDeletesRef.current.delete(delId);
            pendingStockDeletesRef.current.delete(safeDel);
            nextSnap.delete(delId);
            nextSnap.delete(safeDel);
          }
          for (const ds of deletedSafeIds) {
            nextHashes.delete(ds);
            nextSnap.delete(ds);
          }
          if (keepIdsForFullPurge && pendingFullReplaceKeepIdsRef.current === keepIdsForFullPurge) {
            pendingFullReplaceKeepIdsRef.current = null;
          }
          cloudStockHashesRef.current = nextHashes;
          prevItemsSnapshotRef.current = nextSnap;
          if (nextHashes.size > 0) cloudStockHasDataRef.current = true;
          else cloudStockHasDataRef.current = false;
          if (activeStockPushCountRef.current <= 1) {
            userMutatedStockRef.current = false;
            pendingStockReplaceRef.current = false;
            stockSyncFailedRef.current = false;
          }
          setCloudSyncWarning(null);
        })
        .catch((err) => {
          console.error('Cloud stockRecords batch sync error:', err);
          stockSyncFailedRef.current = true;
          setCloudSyncWarning(
            `Sebagian atau seluruh perubahan stok (${upserts.length} SKU) belum tersinkron ke cloud. Data lokal Anda tetap aman—klik "Sinkron Ulang" setelah koneksi stabil.`
          );
        })
        .finally(() => {
          activeStockPushCountRef.current = Math.max(0, activeStockPushCountRef.current - 1);
          pendingStockPushRef.current =
            activeStockPushCountRef.current > 0 || stockSyncFailedRef.current;
        });
    }, delayMs);
    return () => clearTimeout(timer);
  }, [authReady, userProfile, items, stockCloudReady]);

  // Push local opsRecords diffs to Firestore (echo-loop safe, debounced)
  useEffect(() => {
    if (!isLegacyStore || !authReady || !userProfile || !userProfile.isActive || !cloudOpsLoadedRef.current) return;
    if (isWhitewashingOpsRef.current) return;
    if (userProfile.role === 'PENDING' || userProfile.role === 'TRANSPORTER') return;

    const bundle = {
      outbounds,
      salesRecords,
      jastiperKeeps,
      dailyOpnames,
      finalOpnames,
      eventDailyOpnames,
      boothDailyOpnames,
      boothReceipts,
    };

    const central = isCentralRole(userProfile.role);
    const localTotal = central
      ? outbounds.length +
        salesRecords.length +
        jastiperKeeps.length +
        dailyOpnames.length +
        finalOpnames.length +
        eventDailyOpnames.length +
        boothDailyOpnames.length +
        boothReceipts.length
      : boothDailyOpnames.length + boothReceipts.length;

    if (cloudOpsHashesRef.current.size === 0 && localTotal === 0) return;

    // Quick diff check before scheduling batch write
    const checkHash = (prefix: string, type: Parameters<typeof hashOpsPayload>[0], list: Array<{ id: string }>) => {
      for (const rec of list) {
        const sid = toCloudSafeId(`${prefix}_${rec.id}`, prefix, 120);
        if (cloudOpsHashesRef.current.get(sid) !== hashOpsPayload(type, rec)) return true;
      }
      return false;
    };
    let hasDiff = false;
    if (central) {
      hasDiff =
        checkHash('out', 'OUTBOUND', outbounds) ||
        checkHash('sale', 'SALE', salesRecords) ||
        checkHash('kjp', 'JASTIPER_KEEP', jastiperKeeps) ||
        checkHash('dop', 'DAILY_OPNAME', dailyOpnames) ||
        checkHash('fop', 'FINAL_OPNAME', finalOpnames) ||
        checkHash('eop', 'EVENT_OPNAME', eventDailyOpnames) ||
        checkHash('bop', 'BOOTH_OPNAME', boothDailyOpnames) ||
        checkHash('brc', 'BOOTH_RECEIPT', boothReceipts);
      if (!hasDiff && cloudOpsHashesRef.current.size !== localTotal) {
        hasDiff = true;
      }
    } else {
      const allowedBooths = new Set((userProfile.assignedBoothIds || []).filter(Boolean));
      hasDiff =
        checkHash(
          'bop',
          'BOOTH_OPNAME',
          boothDailyOpnames.filter((d) => d.boothId && allowedBooths.has(d.boothId))
        ) ||
        checkHash(
          'brc',
          'BOOTH_RECEIPT',
          boothReceipts.filter((r) => r.boothId && allowedBooths.has(r.boothId))
        );
    }

    if (!hasDiff) return;

    const timer = setTimeout(() => {
      void syncOpsRecordsDiffs(userProfile, bundle, cloudOpsHashesRef.current)
        .then((nextHashes) => {
          if (nextHashes) {
            cloudOpsHashesRef.current = nextHashes;
          }
        })
        .catch((err) => {
          console.error('Cloud opsRecords write error:', err);
        });
    }, 750);
    return () => clearTimeout(timer);
  }, [
    authReady,
    userProfile,
    outbounds,
    salesRecords,
    jastiperKeeps,
    dailyOpnames,
    finalOpnames,
    eventDailyOpnames,
    boothDailyOpnames,
    boothReceipts,
    opsCloudReady,
    isLegacyStore,
  ]);

  // Sync missing Storage Toko SKUs to cloud /products (only missing IDs, debounced, admin/toko/supervisor only)
  const cloudProductsLoadedRef = React.useRef(false);
  useEffect(() => {
    if (cloudProducts.length > 0) cloudProductsLoadedRef.current = true;
  }, [cloudProducts]);

  useEffect(() => {
    if (
      !isLegacyStore ||
      !authReady ||
      !userProfile ||
      !userProfile.isActive ||
      !['SUPER_ADMIN', 'SUPERVISOR_EVENT', 'ADMIN_GUDANG_TOKO'].includes(userProfile.role) ||
      items.length === 0 ||
      (loadedFromBundledTemplateRef.current && !userMutatedStockRef.current)
    ) {
      return;
    }
    const activeCloudIds = new Set(
      cloudProducts.filter((p) => p.isActive !== false).map((p) => p.id)
    );
    const missing = items.filter((item) => {
      const pid = toSafeId(item.plu || item.barcode || item.id, 90);
      return !activeCloudIds.has(pid);
    });
    if (missing.length === 0) return;

    const timer = setTimeout(() => {
      void syncDashboardSkusToCloud(userProfile, missing, null).catch((err) => {
        console.error('SKU catalog sync warning:', err);
      });
    }, 1400);
    return () => clearTimeout(timer);
  }, [isLegacyStore, authReady, userProfile, items, cloudProducts]);

  const handleGoogleSignIn = useCallback(async () => {
    onSignIn();
  }, [onSignIn]);

  const handleGoogleSignOut = useCallback(async () => {
    setPreviewRole(null);
    setPreviewBoothId(null);
    setActiveTab('sheet');
    onSignOut();
  }, [onSignOut]);

  const canPreviewRoles = Boolean(
    roleModeEnabled && (!userProfile || userProfile.role === 'SUPER_ADMIN')
  );
  const activePreviewRole = canPreviewRoles ? previewRole : null;
  const effectiveRole: UserRole | null = userProfile
    ? activePreviewRole || userProfile.role
    : activePreviewRole;

  const isRealOrLocalAdmin = !userProfile || userProfile.role === 'SUPER_ADMIN';
  const isVerifiedAdminForAppearance = Boolean(
    firebaseUser &&
      (isLobbyOwnerEmail(firebaseUser.email) ||
        (userProfile?.isActive === true && userProfile?.role === 'SUPER_ADMIN')) &&
      (!activePreviewRole || activePreviewRole === 'SUPER_ADMIN')
  );
  const canAccessRoleMode = Boolean(
    isRealOrLocalAdmin && (!activePreviewRole || activePreviewRole === 'SUPER_ADMIN')
  );

  const roleLabels = useMemo<Record<UserRole, string>>(() => {
    const labels = { ...ROLE_LABELS };
    (Object.keys(roleConfigs) as UserRole[]).forEach((r) => {
      if (roleConfigs[r]?.label?.trim()) {
        labels[r] = roleConfigs[r].label.trim();
      }
    });
    return labels;
  }, [roleConfigs]);

  const activeRolePerms = useMemo<RolePermissionsConfig | null>(() => {
    if (!roleModeEnabled) return null;
    if (!effectiveRole) return null;
    if (userProfile && !userProfile.isActive) return roleConfigs.PENDING.permissions;
    if (roleConfigs[effectiveRole]?.isDeleted) return roleConfigs.PENDING.permissions;
    return roleConfigs[effectiveRole]?.permissions || null;
  }, [roleModeEnabled, effectiveRole, userProfile, roleConfigs]);

  const isPendingRole = Boolean(
    roleModeEnabled &&
      userProfile &&
      (!userProfile.isActive ||
        userProfile.role === 'PENDING' ||
        roleConfigs[userProfile.role]?.isDeleted)
  );
  const isBoothOnlyRole = Boolean(
    roleModeEnabled &&
      activeRolePerms &&
      activeRolePerms.storageBooth === 'assigned' &&
      (!userProfile || userProfile.isActive)
  );
  const isScopedEventRole = Boolean(
    roleModeEnabled &&
      !activePreviewRole &&
      userProfile &&
      userProfile.isActive &&
      userProfile.role === 'STAFF_GUDANG_EVENT' &&
      Array.isArray(userProfile.assignedBoothIds) &&
      userProfile.assignedBoothIds.filter(Boolean).length > 0
  );
  const isTransporterOnlyRole = Boolean(
    roleModeEnabled &&
      activeRolePerms &&
      activeRolePerms.transporter &&
      !activeRolePerms.dashboard &&
      !activeRolePerms.storageToko &&
      !activeRolePerms.storageEvent &&
      activeRolePerms.storageBooth === 'none' &&
      (!userProfile || userProfile.isActive)
  );
  const canManageEventSettings = !activeRolePerms || activeRolePerms.eventSettings;
  const canConfirmEventReceipt = !activeRolePerms || activeRolePerms.confirmEventReceipt;
  const canConfirmBoothReceipt = !activeRolePerms || activeRolePerms.confirmBoothReceipt;
  const canManageBoothSkus = !activeRolePerms || activeRolePerms.manageBoothSkus;

  const canCorrectBooth = Boolean(
    firebaseUser &&
      userProfile &&
      userProfile.isActive &&
      (userProfile.role === 'SUPER_ADMIN' ||
        userProfile.role === 'SUPERVISOR_EVENT' ||
        userProfile.role === 'ADMIN_GUDANG_TOKO') &&
      (effectiveRole === 'SUPER_ADMIN' ||
        effectiveRole === 'SUPERVISOR_EVENT' ||
        effectiveRole === 'ADMIN_GUDANG_TOKO')
  );

  const canAccessStoreAuthorized = Boolean(
    firebaseUser &&
      userProfile &&
      userProfile.isActive &&
      userProfile.role === 'SUPERVISOR_EVENT'
  );

  // Subscribe pending join requests & team users strictly locked to this store's storeId
  useEffect(() => {
    if (!canAccessStoreAuthorized || !activeStore.id) {
      setStoreJoinRequests([]);
      setStoreTeamUsers([]);
      return;
    }
    const unsubReqs = subscribeStoreJoinRequestsForStore(
      activeStore.id,
      setStoreJoinRequests,
      () => {}
    );
    const lockedStoreId = userProfile?.storeId;
    if (!lockedStoreId || lockedStoreId !== activeStore.id) {
      setStoreTeamUsers([]);
      return () => {
        unsubReqs();
      };
    }
    const unsubTeam = subscribeTeamUsersForStore(lockedStoreId, setStoreTeamUsers, () => {});
    return () => {
      unsubReqs();
      unsubTeam();
    };
  }, [canAccessStoreAuthorized, activeStore.id, userProfile?.storeId]);

  const isTabAllowedByRole = useCallback(
    (key: TabKey): boolean => {
      // Tampilan (Tema/Lobby/Login) is strictly centralized in Panel Developer
      if (key === 'appearance') return false;
      // Store-level Authorized menu is strictly restricted to Admin PIC Event
      if (key === 'role-mode') return canAccessStoreAuthorized;
      if (isPendingRole) return false;
      if (
        key === 'transporter' &&
        !featureSettings.enableTransporterMenu &&
        effectiveRole !== 'TRANSPORTER'
      ) {
        return false;
      }
      if (key === 'final-stock' && !featureSettings.enableFinalStockMenu) {
        return false;
      }
      if (key === 'whitewash-event') {
        if (!activeRolePerms) return isRealOrLocalAdmin;
        return Boolean(activeRolePerms.whitewashEvent);
      }
      if (key === 'activity-log') {
        if (!activeRolePerms) return isRealOrLocalAdmin;
        return Boolean(activeRolePerms.activityLog);
      }
      if (!activeRolePerms) return true;
      switch (key) {
        case 'sheet':
          return activeRolePerms.dashboard;
        case 'storage-toko':
          return activeRolePerms.storageToko;
        case 'storage-event':
          return activeRolePerms.storageEvent;
        case 'storage-booth':
          return activeRolePerms.storageBooth !== 'none';
        case 'file-input':
          return activeRolePerms.fileInput;
        case 'daily-stock':
          return activeRolePerms.dailyStock;
        case 'final-stock':
          return activeRolePerms.finalStock;
        case 'sales':
          return activeRolePerms.sales;
        case 'jastiper-keep':
          return Boolean(activeRolePerms.jastiper);
        case 'outbound':
          return activeRolePerms.outbound;
        case 'transporter':
          return activeRolePerms.transporter;
        default:
          return false;
      }
    },
    [
      isPendingRole,
      featureSettings.enableTransporterMenu,
      featureSettings.enableFinalStockMenu,
      effectiveRole,
      isRealOrLocalAdmin,
      activeRolePerms,
      canAccessStoreAuthorized,
    ]
  );

  // Auto-focus Pending or guard current activeTab based on role permissions & feature settings
  useEffect(() => {
    if (isPendingRole) {
      if (activeTab !== 'role-mode') setActiveTab('role-mode');
      return;
    }
    if (!isTabAllowedByRole(activeTab)) {
      const firstAllowed = navOrder.find((k) => k !== 'role-mode' && k !== 'appearance' && isTabAllowedByRole(k));
      setActiveTab(firstAllowed || 'sheet');
    }
  }, [
    isPendingRole,
    activeTab,
    isTabAllowedByRole,
    navOrder,
  ]);

  useEffect(() => {
    if (!navSavedNotice) return;
    const timer = setTimeout(() => setNavSavedNotice(null), 3500);
    return () => clearTimeout(timer);
  }, [navSavedNotice]);

  useEffect(() => {
    if (!canAccessRoleMode && isReorderingNav) {
      setIsReorderingNav(false);
      setDraftNavOrder([...navOrder]);
    }
  }, [canAccessRoleMode, isReorderingNav, navOrder]);

  // Navigation Reorder + Permanent Save handlers
  const startReorderingNav = useCallback(() => {
    if (!canAccessRoleMode) return;
    setDraftNavOrder([...navOrder]);
    setIsReorderingNav(true);
    setNavSavedNotice(null);
  }, [canAccessRoleMode, navOrder]);

  const cancelReorderingNav = useCallback(() => {
    setDraftNavOrder([...navOrder]);
    setIsReorderingNav(false);
  }, [navOrder]);

  const moveNavItem = useCallback(
    (key: TabKey, direction: 'up' | 'down') => {
      if (!canAccessRoleMode) return;
      if (!isReorderingNav) {
        setIsReorderingNav(true);
      }
      setDraftNavOrder((prev) => {
        const base = isReorderingNav ? prev : [...navOrder];
        const idx = base.indexOf(key);
        if (idx < 0) return base;
        const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (targetIdx < 0 || targetIdx >= base.length) return base;
        const next = [...base];
        const temp = next[targetIdx];
        next[targetIdx] = next[idx];
        next[idx] = temp;
        return next;
      });
    },
    [canAccessRoleMode, isReorderingNav, navOrder]
  );

  const reorderNavByDrag = useCallback(
    (fromKey: TabKey, toKey: TabKey) => {
      if (!canAccessRoleMode || fromKey === toKey) return;
      if (!isReorderingNav) {
        setIsReorderingNav(true);
      }
      setDraftNavOrder((prev) => {
        const base = isReorderingNav ? prev : [...navOrder];
        const fromIdx = base.indexOf(fromKey);
        const toIdx = base.indexOf(toKey);
        if (fromIdx < 0 || toIdx < 0) return base;
        const next = [...base];
        const [moved] = next.splice(fromIdx, 1);
        next.splice(toIdx, 0, moved);
        return next;
      });
    },
    [canAccessRoleMode, isReorderingNav, navOrder]
  );

  const resetDraftNavOrder = useCallback(() => {
    setDraftNavOrder([...DEFAULT_NAV_ORDER]);
  }, []);

  const saveNavOrderPermanently = useCallback(() => {
    const cleanOrder = sanitizeNavOrder(draftNavOrder);
    setNavOrder(cleanOrder);
    setDraftNavOrder(cleanOrder);
    try {
      localStorage.setItem(wsKey(STORAGE_KEYS.navOrder), JSON.stringify(cleanOrder));
    } catch {
      // ignore quota errors
    }
    setIsReorderingNav(false);
    setNavSavedNotice('Urutan menu tersimpan permanen');
  }, [draftNavOrder, wsKey]);

  // Listen to Google Maps Demo Key quota exceeded event
  useEffect(() => {
    const handleQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuota);
  }, []);

  const computedItems = useMemo(
    () => items.map((item) => computeStockItem(item, dateConfig)),
    [items, dateConfig]
  );

  const handleUpdateItem = useCallback(
    (id: string, updater: (item: StockItem) => StockItem) => {
      const target = items.find((it) => it.id === id);
      const label = target ? `Ubah data stok "${target.namaBarang}"` : 'Ubah data stok barang';
      requestAuthority(label, () => {
        userMutatedStockRef.current = true;
        pendingStockPushRef.current = true;
        setItems((prev) => prev.map((it) => (it.id === id ? updater(it) : it)));
      });
    },
    [items, requestAuthority]
  );

  const handleDeleteItem = useCallback(
    (id: string) => {
      const target = items.find((it) => it.id === id);
      const label = target
        ? `Hapus SKU "${target.namaBarang}" dari Dashboard`
        : 'Hapus baris SKU dari Dashboard';
      requestAuthority(label, () => {
        pendingStockDeletesRef.current.add(toCloudSafeId(id, 'sku'));
        loadedFromBundledTemplateRef.current = false;
        userMutatedStockRef.current = true;
        pendingStockPushRef.current = true;
        setItems((prev) =>
          prev
            .filter((it) => it.id !== id)
            .map((it, idx) => ({
              ...it,
              no: idx + 1,
            }))
        );
        if (
          isLegacyStore &&
          target &&
          userProfile &&
          (userProfile.role === 'SUPER_ADMIN' || userProfile.role === 'ADMIN_GUDANG_TOKO')
        ) {
          const pid = toSafeId(target.plu || target.barcode || target.id, 90);
          void setCloudProductActive(userProfile, pid, false).catch((err) => {
            console.error('Failed deactivating cloud product:', err);
          });
        }
      });
    },
    [items, requestAuthority, userProfile, isLegacyStore]
  );

  const handleAddManualItem = useCallback(
    (payload: { barcode: string; plu: string; namaBarang: string; alokasiDcAwal: number }) => {
      loadedFromBundledTemplateRef.current = false;
      userMutatedStockRef.current = true;
      pendingStockPushRef.current = true;
      setItems((prev) =>
        sortStockItemsAlphabetically([
          ...prev,
          {
            id: `sku-${payload.plu || payload.barcode || Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            no: prev.length + 1,
            barcode: payload.barcode,
            plu: payload.plu,
            namaBarang: payload.namaBarang,
            alokasiDcAwal: payload.alokasiDcAwal,
            alokasiDcTambahan: {},
            alokasiIbt: {},
            out: {},
            sales: null,
            fisik: null,
            soh: null,
            updatedAt: new Date().toISOString(),
          },
        ])
      );
    },
    []
  );

  const handleImportData = useCallback(
    (nextItems: StockItem[], nextDateConfig: DateColumnsConfig) => {
      requestAuthority('Ganti seluruh data Dashboard dengan file impor', () => {
        queueDeletesForReplace(nextItems);
        loadedFromBundledTemplateRef.current = false;
        pendingStockReplaceRef.current = true;
        userMutatedStockRef.current = true;
        pendingStockPushRef.current = true;
        setItems(sortStockItemsAlphabetically(nextItems));
        setDateConfig(nextDateConfig);
      });
    },
    [requestAuthority, queueDeletesForReplace]
  );

  const handleCommitStructuredImport = useCallback(
    (
      incomingItems: StockItem[],
      incomingDateConfig: DateColumnsConfig,
      strategy: 'merge' | 'replace',
      simpleQtyMode: 'set' | 'add' = 'set'
    ) => {
      const replacingUneditedTemplate =
        !cloudStockHasDataRef.current &&
        loadedFromBundledTemplateRef.current &&
        !userMutatedStockRef.current;
      const effectiveStrategy: 'merge' | 'replace' = replacingUneditedTemplate
        ? 'replace'
        : strategy;
      const result = mergeStockItems(
        replacingUneditedTemplate ? [] : items,
        dateConfig,
        incomingItems,
        incomingDateConfig,
        effectiveStrategy,
        simpleQtyMode
      );
      if (effectiveStrategy === 'replace') {
        queueDeletesForReplace(result.nextItems);
        pendingStockReplaceRef.current = true;
      } else if (simpleQtyMode === 'set') {
        pendingStockReplaceRef.current = true;
      }
      loadedFromBundledTemplateRef.current = false;
      userMutatedStockRef.current = true;
      pendingStockPushRef.current = true;
      setItems(result.nextItems);
      setDateConfig(result.nextDateConfig);
      return { addedCount: result.addedCount, updatedCount: result.updatedCount };
    },
    [items, dateConfig, queueDeletesForReplace]
  );

  const handleResetToTemplate = useCallback(async () => {
    await new Promise<void>((resolve) => {
      requestAuthority('Muat ulang Dashboard ke data template awal', () => {
        void loadBundledTemplateFile().then((parsed) => {
          queueDeletesForReplace(parsed.items);
          loadedFromBundledTemplateRef.current = false;
          pendingStockReplaceRef.current = true;
          userMutatedStockRef.current = true;
          pendingStockPushRef.current = true;
          setItems(sortStockItemsAlphabetically(parsed.items));
          setDateConfig(parsed.dateConfig);
          resolve();
        });
      });
    });
  }, [requestAuthority, queueDeletesForReplace]);

  const handleApplyEventSchedule = useCallback(
    (payload: { eventName: string; startIso: string; endIso: string }) => {
      requestAuthority('Ubah jadwal tanggal kolom pada Dashboard', () => {
        const { nextItems, nextDateConfig } = applyEventDateSchedule(items, dateConfig, payload);
        pendingStockReplaceRef.current = true;
        userMutatedStockRef.current = true;
        pendingStockPushRef.current = true;
        setItems(nextItems);
        setDateConfig(nextDateConfig);
      });
    },
    [items, dateConfig, requestAuthority]
  );

  const handleAddDateColumn = useCallback(
    (
      group: 'dcTambahanDates' | 'ibtDates' | 'outDates' | 'fisikDates' | 'all',
      label: string
    ) => {
      setDateConfig((prev) => {
        const currentFisik = getEffectiveFisikDates(prev);
        if (group === 'all') {
          return {
            ...prev,
            dcTambahanDates: prev.dcTambahanDates.includes(label)
              ? prev.dcTambahanDates
              : [...prev.dcTambahanDates, label],
            ibtDates: prev.ibtDates.includes(label) ? prev.ibtDates : [...prev.ibtDates, label],
            outDates: prev.outDates.includes(label) ? prev.outDates : [...prev.outDates, label],
            fisikDates: currentFisik.includes(label) ? currentFisik : [...currentFisik, label],
          };
        }
        if (group === 'fisikDates') {
          if (currentFisik.includes(label)) return prev;
          return { ...prev, fisikDates: [...currentFisik, label] };
        }
        if (prev[group].includes(label)) return prev;
        return {
          ...prev,
          [group]: [...prev[group], label],
        };
      });
    },
    []
  );

  const handleRenameDateColumn = useCallback(
    (
      group: 'dcAwalDate' | 'dcTambahanDates' | 'ibtDates' | 'outDates' | 'fisikDates',
      oldDate: string,
      newDate: string
    ) => {
      const cleaned = newDate.trim();
      if (!cleaned || cleaned === oldDate) return;

      requestAuthority(`Ubah kolom tanggal ${oldDate} menjadi ${cleaned}`, () => {
        if (group === 'dcAwalDate') {
          setDateConfig((prev) => ({ ...prev, dcAwalDate: cleaned }));
          return;
        }

        if (group === 'fisikDates') {
          setDateConfig((prev) => {
            const list = getEffectiveFisikDates(prev);
            if (list.includes(cleaned)) return prev;
            return {
              ...prev,
              fisikDates: list.map((d) => (d === oldDate ? cleaned : d)),
            };
          });

          pendingStockReplaceRef.current = true;
          userMutatedStockRef.current = true;
          pendingStockPushRef.current = true;
          setItems((prev) =>
            prev.map((item) => {
              if (!item.fisikByDate || item.fisikByDate[oldDate] === undefined) return item;
              const nextFisik = { ...item.fisikByDate };
              const movedVal = nextFisik[oldDate];
              delete nextFisik[oldDate];
              nextFisik[cleaned] = movedVal;
              return {
                ...item,
                fisikByDate: nextFisik,
                updatedAt: new Date().toISOString(),
              };
            })
          );
          return;
        }

        setDateConfig((prev) => {
          const list = prev[group];
          if (list.includes(cleaned)) return prev;
          return {
            ...prev,
            [group]: list.map((d) => (d === oldDate ? cleaned : d)),
          };
        });

        const bucketKey =
          group === 'dcTambahanDates'
            ? 'alokasiDcTambahan'
            : group === 'ibtDates'
            ? 'alokasiIbt'
            : 'out';

        pendingStockReplaceRef.current = true;
        userMutatedStockRef.current = true;
        pendingStockPushRef.current = true;
        setItems((prev) =>
          prev.map((item) => {
            const oldVal = item[bucketKey][oldDate];
            if (oldVal === undefined) return item;
            const nextBucket = { ...item[bucketKey] };
            delete nextBucket[oldDate];
            nextBucket[cleaned] = (nextBucket[cleaned] || 0) + oldVal;
            return {
              ...item,
              [bucketKey]: nextBucket,
              updatedAt: new Date().toISOString(),
            };
          })
        );
      });
    },
    [requestAuthority]
  );

  const handleRemoveDateColumn = useCallback(
    (
      group: 'dcTambahanDates' | 'ibtDates' | 'outDates' | 'fisikDates',
      dateToRemove: string
    ) => {
      requestAuthority(`Hapus kolom tanggal ${dateToRemove} dari Dashboard`, () => {
        if (group === 'fisikDates') {
          let nextFisikDatesSnapshot: string[] = [];
          setDateConfig((prev) => {
            const list = getEffectiveFisikDates(prev);
            if (list.length <= 1) {
              nextFisikDatesSnapshot = list;
              return prev;
            }
            nextFisikDatesSnapshot = list.filter((d) => d !== dateToRemove);
            return {
              ...prev,
              fisikDates: nextFisikDatesSnapshot,
            };
          });

          pendingStockReplaceRef.current = true;
          userMutatedStockRef.current = true;
          pendingStockPushRef.current = true;
          setItems((prev) =>
            prev.map((item) => {
              if (!item.fisikByDate || item.fisikByDate[dateToRemove] === undefined) return item;
              const nextFisik = { ...item.fisikByDate };
              delete nextFisik[dateToRemove];
              const { value: latestVal } = getLatestFisikInfo(
                { ...item, fisikByDate: nextFisik, fisik: null },
                { ...dateConfig, fisikDates: nextFisikDatesSnapshot }
              );
              return {
                ...item,
                fisikByDate: nextFisik,
                fisik: latestVal,
                updatedAt: new Date().toISOString(),
              };
            })
          );
          return;
        }

        setDateConfig((prev) => {
          if (prev[group].length <= 1) return prev;
          return {
            ...prev,
            [group]: prev[group].filter((d) => d !== dateToRemove),
          };
        });

        const bucketKey =
          group === 'dcTambahanDates'
            ? 'alokasiDcTambahan'
            : group === 'ibtDates'
            ? 'alokasiIbt'
            : 'out';

        pendingStockReplaceRef.current = true;
        userMutatedStockRef.current = true;
        pendingStockPushRef.current = true;
        setItems((prev) =>
          prev.map((item) => {
            if (item[bucketKey][dateToRemove] === undefined) return item;
            const nextBucket = { ...item[bucketKey] };
            delete nextBucket[dateToRemove];
            return {
              ...item,
              [bucketKey]: nextBucket,
              updatedAt: new Date().toISOString(),
            };
          })
        );
      });
    },
    [requestAuthority, dateConfig]
  );

  const handleApplyAiEntries = useCallback(
    (entries: AiParsedEntry[]) => {
      const { nextItems, nextDateConfig, newOutbounds } = applyAiEntriesToStock(
        items,
        dateConfig,
        entries
      );
      userMutatedStockRef.current = true;
      pendingStockPushRef.current = true;
      setItems(nextItems);
      setDateConfig(nextDateConfig);
      if (newOutbounds.length > 0) {
        setOutbounds((prev) => [...newOutbounds, ...prev]);
      }
    },
    [items, dateConfig]
  );

  const handleRecordOutbound = useCallback(
    (payload: {
      itemId: string;
      dateSlot: string;
      qty: number;
      recipient: string;
      notes: string;
      openCourierAfter: boolean;
      destinationStorage?: ShipmentDestinationType;
      bypassToBooth?: boolean;
      targetBoothId?: string;
      targetBoothName?: string;
    }) => {
      const target = items.find((i) => i.id === payload.itemId);
      if (!target) return;

      const computedTarget = computedItems.find((i) => i.id === payload.itemId);
      const nowTs = Date.now();
      const nowIso = new Date(nowTs).toISOString();
      const recordId = `out-${nowTs}`;
      const effectiveDestinationStorage: ShipmentDestinationType | undefined = payload.bypassToBooth
        ? undefined
        : payload.destinationStorage || 'STORAGE_EVENT';

      let directShipment: CourierShipment | null = null;
      if (
        !featureSettings.enableTransporterMenu &&
        !payload.bypassToBooth &&
        effectiveDestinationStorage === 'STORAGE_EVENT'
      ) {
        const directId = `direct-out-${nowTs}-${Math.random().toString(36).slice(2, 5)}`;
        const directResi = `TKO-${nowIso.slice(2, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`;
        directShipment = {
          id: directId,
          resi: directResi,
          courierName: 'Storage Toko (Langsung)',
          courierPhone: '-',
          vehicleLabel: 'Tanpa Menu Pengiriman',
          destinationStorage: 'STORAGE_EVENT',
          status: 'TIBA_TUJUAN',
          progressPercent: 90,
          trackingMode: 'IDLE',
          origin: {
            name: 'Storage Toko',
            address: 'Penyerahan langsung tanpa Menu Pengiriman',
            lat: 0,
            lng: 0,
          },
          destination: {
            name: payload.recipient || 'Storage Event',
            address: 'Menunggu konfirmasi penerimaan PIC Storage Event',
            lat: 0,
            lng: 0,
          },
          itemsSummary: [
            {
              itemId: target.id,
              plu: target.plu,
              namaBarang: target.namaBarang,
              qty: payload.qty,
            },
          ],
          outboundIds: [recordId],
          logs: [
            {
              id: `log-arr-${nowTs}`,
              timestamp: nowIso,
              status: 'TIBA_TUJUAN',
              message: `Barang siap diterima di Storage Event (tanpa Menu Pengiriman) · ${target.namaBarang} (${payload.qty} pcs)`,
            },
            {
              id: `log-out-${nowTs}`,
              timestamp: nowIso,
              status: 'DALAM_PERJALANAN',
              message: `Dikeluarkan dari Storage Toko menuju ${payload.recipient || 'Storage Event'}`,
            },
          ],
          createdAt: nowIso,
        };
      }

      const newRecord: OutboundRecord = {
        id: recordId,
        referenceNo: `OUT-${nowIso.slice(2, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`,
        createdAt: nowIso,
        dateSlot: payload.dateSlot,
        itemId: target.id,
        barcode: target.barcode,
        plu: target.plu,
        namaBarang: target.namaBarang,
        qty: payload.qty,
        recipient: payload.recipient,
        notes: payload.notes,
        destinationStorage: effectiveDestinationStorage,
        shipmentId: directShipment?.id,
        bypassToBooth: payload.bypassToBooth,
        targetBoothId: payload.targetBoothId,
        targetBoothName: payload.targetBoothName,
      };

      setDateConfig((prev) =>
        prev.outDates.includes(payload.dateSlot)
          ? prev
          : { ...prev, outDates: [...prev.outDates, payload.dateSlot] }
      );

      setItems((prev) =>
        prev.map((item) => {
          if (item.id !== payload.itemId) return item;
          const prevQty = item.out[payload.dateSlot] || 0;
          return {
            ...item,
            out: { ...item.out, [payload.dateSlot]: prevQty + payload.qty },
            updatedAt: nowIso,
          };
        })
      );

      setOutbounds((prev) => [newRecord, ...prev]);

      if (directShipment) {
        setShipments((prev) => [directShipment!, ...prev]);
        if (isLegacyStore && userProfile && userProfile.isActive && userProfile.role !== 'PENDING') {
          void createAndArriveDirectTokoShipment(userProfile, directShipment).catch((err) => {
            console.error('Cloud direct handoff shipment sync error:', err);
            setCloudSyncError(
              `Pengiriman langsung ke Storage Event belum tersinkron ke cloud (${formatCloudErrorMessage(err, userProfile.role)}).`
            );
          });
        }
      }

      // If Bypass Storage Toko -> Storage Booth is enabled and cloud session + booth exist, dispatch live!
      if (
        isLegacyStore &&
        payload.bypassToBooth &&
        payload.targetBoothId &&
        userProfile &&
        userProfile.isActive &&
        userProfile.role !== 'PENDING'
      ) {
        const tokoLoc: WarehouseLocation = cloudLocations.find((l) => l.type === 'TOKO') || {
          id: DEFAULT_TOKO_ID,
          code: 'GDG-TOKO',
          name: 'Storage Toko',
          type: 'TOKO',
          address: 'Gudang Storage Toko',
          isActive: true,
          orgScope: 'kartustok-internal',
          createdByUid: userProfile.uid,
        };
        const targetBooth = cloudLocations.find((l) => l.id === payload.targetBoothId);
        if (targetBooth) {
          void dispatchBypassTokoToBooth(userProfile, {
            tokoLocation: tokoLoc,
            targetBooth,
            stockItem: {
              id: target.id,
              barcode: target.barcode,
              plu: target.plu,
              namaBarang: target.namaBarang,
              sisaAvailableBeforeOut: computedTarget ? computedTarget.sisa : payload.qty,
            },
            qty: payload.qty,
            notes: payload.notes,
          })
            .then((transferDoc) => {
              setOutbounds((prev) =>
                prev.map((rec) =>
                  rec.id === recordId
                    ? { ...rec, transferDocNumber: transferDoc.docNumber }
                    : rec
                )
              );
              setCloudSyncError(null);
            })
            .catch((err) => {
              console.error('Bypass transfer sync warning:', err);
              setCloudSyncError(
                `Bypass ke ${targetBooth.name} gagal tersinkron ke cloud (${formatCloudErrorMessage(err, userProfile.role)}).`
              );
            });
        } else {
          setCloudSyncError(
            `Lokasi booth tujuan (${payload.targetBoothName || payload.targetBoothId}) tidak ditemukan di cloud. Coba muat ulang halaman.`
          );
        }
      }

      if (payload.openCourierAfter && featureSettings.enableTransporterMenu) {
        setDraftCourierOutbound(newRecord);
        setActiveTab('transporter');
      }
    },
    [items, computedItems, featureSettings.enableTransporterMenu, userProfile, cloudLocations, isLegacyStore]
  );

  const handleRecordBulkOutbound = useCallback(
    (payload: {
      items: Array<{ itemId: string; qty: number }>;
      dateSlot: string;
      recipient: string;
      notes: string;
      openCourierAfter: boolean;
      destinationStorage?: ShipmentDestinationType;
      bypassToBooth?: boolean;
      targetBoothId?: string;
      targetBoothName?: string;
    }): OutboundRecord[] => {
      if (!payload.items.length) return [];
      const nowTs = Date.now();
      const nowIso = new Date(nowTs).toISOString();
      const dateCode = nowIso.slice(2, 10).replace(/-/g, '');
      const batchSuffix = Math.floor(100 + Math.random() * 900);
      const effectiveDestinationStorage: ShipmentDestinationType | undefined = payload.bypassToBooth
        ? undefined
        : payload.destinationStorage || 'STORAGE_EVENT';

      const validLines: Array<{
        target: StockItem;
        computedBefore: ComputedStockItem | undefined;
        qty: number;
        recordId: string;
        refNo: string;
      }> = [];

      const batchRefNo = `OUT-${dateCode}-${batchSuffix}`;
      payload.items.forEach((line, idx) => {
        const target = items.find((i) => i.id === line.itemId);
        const cleanQty = Math.max(0, Math.round(Number(line.qty) || 0));
        if (!target || cleanQty <= 0) return;
        validLines.push({
          target,
          computedBefore: computedItems.find((i) => i.id === line.itemId),
          qty: cleanQty,
          recordId: `out-${nowTs}-${idx}`,
          refNo: batchRefNo,
        });
      });

      if (validLines.length === 0) return [];

      // Create consolidated direct handoff shipment(s) to Storage Event when Transporter menu is disabled.
      // Automatically chunks at 400 SKUs per shipment document so large batches never get truncated.
      const SHIPMENT_CHUNK_SIZE = 400;
      const directShipments: CourierShipment[] = [];
      const shipmentIdByRecordId = new Map<string, string>();
      if (
        !featureSettings.enableTransporterMenu &&
        !payload.bypassToBooth &&
        effectiveDestinationStorage === 'STORAGE_EVENT'
      ) {
        const chunkCount = Math.ceil(validLines.length / SHIPMENT_CHUNK_SIZE);
        for (let c = 0; c < chunkCount; c++) {
          const chunk = validLines.slice(
            c * SHIPMENT_CHUNK_SIZE,
            (c + 1) * SHIPMENT_CHUNK_SIZE
          );
          const partSuffix = chunkCount > 1 ? `-P${c + 1}` : '';
          const directId = `direct-out-${nowTs}-${c}-${Math.random().toString(36).slice(2, 5)}`;
          const directResi = `TKO-${dateCode}-${batchSuffix}${partSuffix}`;
          const totalQty = chunk.reduce((sum, l) => sum + l.qty, 0);
          const partLabel = chunkCount > 1 ? ` (Bagian ${c + 1}/${chunkCount})` : '';
          directShipments.push({
            id: directId,
            resi: directResi,
            courierName: 'Storage Toko (Langsung)',
            courierPhone: '-',
            vehicleLabel: 'Tanpa Menu Pengiriman',
            destinationStorage: 'STORAGE_EVENT',
            status: 'TIBA_TUJUAN',
            progressPercent: 90,
            trackingMode: 'IDLE',
            origin: {
              name: 'Storage Toko',
              address: 'Penyerahan langsung tanpa Menu Pengiriman',
              lat: 0,
              lng: 0,
            },
            destination: {
              name: payload.recipient || 'Storage Event',
              address: 'Menunggu konfirmasi penerimaan PIC Storage Event',
              lat: 0,
              lng: 0,
            },
            itemsSummary: chunk.map((l) => ({
              itemId: l.target.id,
              plu: l.target.plu,
              namaBarang: l.target.namaBarang,
              qty: l.qty,
            })),
            outboundIds: chunk.map((l) => l.recordId),
            logs: [
              {
                id: `log-arr-${nowTs}-${c}`,
                timestamp: nowIso,
                status: 'TIBA_TUJUAN',
                message: `Barang siap diterima di Storage Event (tanpa Menu Pengiriman)${partLabel} · ${chunk.length} SKU (${totalQty} pcs)`,
              },
              {
                id: `log-out-${nowTs}-${c}`,
                timestamp: nowIso,
                status: 'DALAM_PERJALANAN',
                message: `Dikeluarkan sekaligus dari Storage Toko menuju ${payload.recipient || 'Storage Event'}${partLabel}`,
              },
            ],
            createdAt: nowIso,
          });
          for (const l of chunk) {
            shipmentIdByRecordId.set(l.recordId, directId);
          }
        }
      }

      const newRecords: OutboundRecord[] = validLines.map((l) => ({
        id: l.recordId,
        referenceNo: l.refNo,
        createdAt: nowIso,
        dateSlot: payload.dateSlot,
        itemId: l.target.id,
        barcode: l.target.barcode,
        plu: l.target.plu,
        namaBarang: l.target.namaBarang,
        qty: l.qty,
        recipient: payload.recipient,
        notes: payload.notes,
        destinationStorage: effectiveDestinationStorage,
        shipmentId: shipmentIdByRecordId.get(l.recordId),
        bypassToBooth: payload.bypassToBooth,
        targetBoothId: payload.targetBoothId,
        targetBoothName: payload.targetBoothName,
      }));

      const qtyByItemId = new Map<string, number>();
      for (const l of validLines) {
        qtyByItemId.set(l.target.id, (qtyByItemId.get(l.target.id) || 0) + l.qty);
      }

      setDateConfig((prev) =>
        prev.outDates.includes(payload.dateSlot)
          ? prev
          : { ...prev, outDates: [...prev.outDates, payload.dateSlot] }
      );

      setItems((prev) =>
        prev.map((item) => {
          const addQty = qtyByItemId.get(item.id);
          if (!addQty) return item;
          const prevQty = item.out[payload.dateSlot] || 0;
          return {
            ...item,
            out: { ...item.out, [payload.dateSlot]: prevQty + addQty },
            updatedAt: nowIso,
          };
        })
      );

      setOutbounds((prev) => [...newRecords, ...prev]);

      if (directShipments.length > 0) {
        setShipments((prev) => [...directShipments, ...prev]);
        if (isLegacyStore && userProfile && userProfile.isActive && userProfile.role !== 'PENDING') {
          void (async () => {
            try {
              for (const sh of directShipments) {
                await createAndArriveDirectTokoShipment(userProfile, sh);
              }
              setCloudSyncError(null);
            } catch (err) {
              console.error('Cloud direct handoff shipment sync error:', err);
              setCloudSyncError(
                `Pengiriman massal ke Storage Event belum tersinkron penuh ke cloud (${formatCloudErrorMessage(err, userProfile.role)}).`
              );
            }
          })();
        }
      }

      if (
        isLegacyStore &&
        payload.bypassToBooth &&
        payload.targetBoothId &&
        userProfile &&
        userProfile.isActive &&
        userProfile.role !== 'PENDING'
      ) {
        const tokoLoc: WarehouseLocation = cloudLocations.find((l) => l.type === 'TOKO') || {
          id: DEFAULT_TOKO_ID,
          code: 'GDG-TOKO',
          name: 'Storage Toko',
          type: 'TOKO',
          address: 'Gudang Storage Toko',
          isActive: true,
          orgScope: 'kartustok-internal',
          createdByUid: userProfile.uid,
        };
        const targetBooth = cloudLocations.find((l) => l.id === payload.targetBoothId);
        if (targetBooth) {
          void dispatchBulkBypassTokoToBooth(userProfile, {
            tokoLocation: tokoLoc,
            targetBooth,
            lines: validLines.map((l) => ({
              recordId: l.recordId,
              stockItem: {
                id: l.target.id,
                barcode: l.target.barcode,
                plu: l.target.plu,
                namaBarang: l.target.namaBarang,
                sisaAvailableBeforeOut: l.computedBefore ? l.computedBefore.sisa : l.qty,
              },
              qty: l.qty,
            })),
            notes: payload.notes,
          })
            .then(({ docNumberByRecordId }) => {
              setOutbounds((prev) =>
                prev.map((rec) => {
                  const docNo = docNumberByRecordId[rec.id];
                  return docNo ? { ...rec, transferDocNumber: docNo } : rec;
                })
              );
              setCloudSyncError(null);
            })
            .catch((err) => {
              console.error('Bulk bypass transfer sync warning:', err);
              setCloudSyncError(
                `Pengiriman massal ke ${targetBooth.name} gagal tersinkron ke cloud (${formatCloudErrorMessage(err, userProfile.role)}).`
              );
            });
        } else {
          setCloudSyncError(
            `Lokasi booth tujuan (${payload.targetBoothName || payload.targetBoothId}) tidak ditemukan di cloud. Coba muat ulang halaman.`
          );
        }
      }

      if (payload.openCourierAfter && featureSettings.enableTransporterMenu && newRecords[0]) {
        setDraftCourierOutbound(newRecords[0]);
        setActiveTab('transporter');
      }

      return newRecords;
    },
    [items, computedItems, featureSettings.enableTransporterMenu, userProfile, cloudLocations, isLegacyStore]
  );

  const handleCreateShipment = useCallback(
    (shipment: CourierShipment) => {
      const MAX_SHIPMENT_ITEMS = 400;
      const totalItems = Math.max(shipment.outboundIds.length, shipment.itemsSummary.length);
      const chunks: CourierShipment[] = [];

      if (totalItems <= MAX_SHIPMENT_ITEMS) {
        chunks.push(shipment);
      } else {
        const chunkCount = Math.ceil(totalItems / MAX_SHIPMENT_ITEMS);
        for (let i = 0; i < chunkCount; i++) {
          const start = i * MAX_SHIPMENT_ITEMS;
          const end = start + MAX_SHIPMENT_ITEMS;
          const partOutIds = shipment.outboundIds.slice(start, end);
          const partSummary = shipment.itemsSummary.slice(start, end);
          const partQty = partSummary.reduce((sum, it) => sum + (it.qty || 0), 0);
          chunks.push({
            ...shipment,
            id: `${shipment.id}-p${i + 1}`,
            resi: `${shipment.resi}-P${i + 1}`,
            outboundIds: partOutIds,
            itemsSummary: partSummary,
            logs: [
              {
                id: `log-chunk-${Date.now()}-${i}`,
                timestamp: shipment.createdAt || new Date().toISOString(),
                status: shipment.status,
                message: `Bagian ${i + 1}/${chunkCount} dari resi ${shipment.resi} · ${partSummary.length} baris (${partQty} pcs)`,
              },
              ...(shipment.logs || []),
            ],
          });
        }
      }

      setShipments((prev) => [...chunks, ...prev]);

      const outboundToShipmentId = new Map<string, string>();
      for (const ch of chunks) {
        for (const oid of ch.outboundIds) {
          outboundToShipmentId.set(oid, ch.id);
        }
      }
      if (outboundToShipmentId.size > 0) {
        setOutbounds((prev) =>
          prev.map((o) => {
            const matchedId = outboundToShipmentId.get(o.id);
            return matchedId ? { ...o, shipmentId: matchedId } : o;
          })
        );
      }

      if (!isLegacyStore) {
        return;
      }

      if (!auth.currentUser) {
        setCloudSyncError(
          `Data pengiriman ${shipment.resi} belum tersimpan ke cloud (Sesi login belum aktif di perangkat ini. Silakan keluar lalu masuk kembali dengan akun Google Anda).`
        );
        return;
      }

      if (!userProfile || !userProfile.isActive || userProfile.role === 'PENDING') {
        setCloudSyncError(
          `Data pengiriman ${shipment.resi} belum tersimpan ke cloud (Akun belum aktif atau masih menunggu persetujuan Admin).`
        );
        return;
      }

      void (async () => {
        try {
          for (const ch of chunks) {
            try {
              await createCloudCourierShipment(userProfile, ch);
            } catch (firstErr) {
              if (isTransientCloudError(firstErr)) {
                await new Promise((resolve) => setTimeout(resolve, 1200));
                await createCloudCourierShipment(userProfile, ch);
              } else {
                throw firstErr;
              }
            }
          }
          setCloudSyncError(null);
        } catch (err) {
          console.error('Cloud create shipment error:', err);
          setCloudSyncError(
            `Data pengiriman ${shipment.resi} belum tersimpan lengkap ke cloud (${formatCloudErrorMessage(err, userProfile?.role)}).`
          );
        }
      })();
    },
    [userProfile, isLegacyStore]
  );

  // Manual updates (e.g. KM) are strictly prevented from changing shipment status or logs
  // and require strict single-action PIN verification unless already verified via onRequestKmPin.
  const handleUpdateShipment = useCallback(
    (
      id: string,
      updater: (s: CourierShipment) => CourierShipment,
      options?: { pinAlreadyVerified?: boolean }
    ) => {
      const applyUpdate = () => {
        const current = shipmentsRef.current.find((s) => s.id === id);
        if (!current) return;
        const nextRaw = updater(current);
        const safeUpdated: CourierShipment = {
          ...nextRaw,
          status: current.status,
          progressPercent: current.progressPercent,
          logs: current.logs,
        };
        setShipments((prev) => prev.map((s) => (s.id === id ? safeUpdated : s)));
        if (isLegacyStore && userProfile && userProfile.isActive && userProfile.role !== 'PENDING') {
          void updateCloudCourierShipmentKm(safeUpdated).catch((err) => {
            console.error('Cloud update shipment KM error:', err);
          });
        }
      };

      if (options?.pinAlreadyVerified) {
        applyUpdate();
        return;
      }

      const target = shipmentsRef.current.find((s) => s.id === id);
      const label = target
        ? `Ubah jarak KM pengiriman ${target.resi}`
        : 'Ubah jarak KM pengiriman';
      requestStrictPinAuthority(label, applyUpdate);
    },
    [requestStrictPinAuthority, userProfile, isLegacyStore]
  );

  // Automatic status transitions (QR Scan, Auto GPS) advance strictly forward up to TIBA_TUJUAN (Menunggu Diterima PIC).
  // Deliberate manual override (kendala) may move between DISIAPKAN / DALAM_PERJALANAN / TIBA_TUJUAN.
  // SELESAI can ONLY be reached through PIC Storage Event/Booth confirmation.
  const handleAutoAdvanceShipment = useCallback(
    (
      id: string,
      updater: (s: CourierShipment) => CourierShipment,
      options?: { allowManualOverride?: boolean }
    ) => {
      const current = shipmentsRef.current.find((s) => s.id === id);
      if (!current) return;
      const next = updater(current);
      const currentRank = SHIPMENT_STATUS_RANK[current.status] ?? 0;
      const nextRank = SHIPMENT_STATUS_RANK[next.status] ?? 0;
      let sanitized: CourierShipment =
        !options?.allowManualOverride && nextRank < currentRank
          ? { ...next, status: current.status, progressPercent: current.progressPercent }
          : next;
      if (sanitized.status === 'SELESAI' && current.status !== 'SELESAI') {
        sanitized = {
          ...sanitized,
          status: 'TIBA_TUJUAN',
          progressPercent: 90,
        };
      }
      setShipments((prev) => prev.map((s) => (s.id === id ? sanitized : s)));
      if (options?.allowManualOverride) {
        setLocalActivityLogs(
          appendLocalActivityLog({
            category: 'STATUS_PIN',
            title: `Status diubah manual (PIN): ${current.status} → ${sanitized.status}`,
            detail: sanitized.logs?.[0]?.message || sanitized.destination.name,
            actorName: userProfile?.displayName || sanitized.courierName || 'Petugas',
            actorRole: userProfile?.role || effectiveRole || 'TRANSPORTER',
            refNo: sanitized.resi,
          })
        );
      }
      if (isLegacyStore && userProfile && userProfile.isActive && userProfile.role !== 'PENDING') {
        void updateCloudCourierShipmentProgress(sanitized).catch((err) => {
          console.error('Cloud advance shipment error:', err);
          if (options?.allowManualOverride) {
            setCloudSyncError(
              `Perubahan status manual ${sanitized.resi} belum tersimpan ke cloud (${formatCloudErrorMessage(err, userProfile?.role)}).`
            );
          }
        });
      }
    },
    [userProfile, effectiveRole, isLegacyStore]
  );

  const handleConfirmShipmentEventReceipt = useCallback(
    (
      shipment: CourierShipment,
      payload: {
        receivedByName: string;
        notes: string;
        items: ShipmentReceiptLine[];
      }
    ) => {
      if (!canConfirmEventReceipt) return;
      const nowIso = new Date().toISOString();
      const sanitizedItems: ShipmentReceiptLine[] = (payload.items || []).map((it) => ({
        ...it,
        qtySent: Math.max(0, Math.round(it.qtySent)),
        qtyReceived: Math.max(0, Math.round(it.qtyReceived)),
      }));
      const totalReceivedQty = sanitizedItems.reduce((sum, it) => sum + it.qtyReceived, 0);
      const hasDiscrepancy = sanitizedItems.some((it) => it.qtyReceived !== it.qtySent);

      const receipt: ShipmentEventReceipt = {
        receivedByUid: userProfile?.uid,
        receivedByName: payload.receivedByName.trim() || 'PIC Storage Event',
        receivedByRole: effectiveRole || 'PIC_EVENT',
        receivedAt: nowIso,
        notes: payload.notes.trim() || undefined,
        hasDiscrepancy,
        items: sanitizedItems,
        totalReceivedQty,
      };

      const receiptLog: TrackingLog = {
        id: `log-rcpt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        timestamp: nowIso,
        status: 'SELESAI',
        message: `Diterima PIC Storage Event (${receipt.receivedByName}) · +${totalReceivedQty} pcs masuk stok Storage Event`,
      };

      const nextLogs = [receiptLog, ...(shipment.logs || [])];
      setLocalActivityLogs(
        appendLocalActivityLog({
          category: 'RECEIPT',
          title: `Penerimaan Event dikonfirmasi (${totalReceivedQty} pcs)`,
          detail: `${shipment.destination.name}${hasDiscrepancy ? ' · Ada selisih qty fisik' : ''}`,
          actorName: receipt.receivedByName,
          actorRole: receipt.receivedByRole,
          refNo: shipment.resi,
        })
      );
      const completedShipment: CourierShipment = {
        ...shipment,
        status: 'SELESAI',
        progressPercent: 100,
        trackingMode: 'IDLE',
        eventReceipt: receipt,
        eventStockCredited: true,
        logs: nextLogs,
      };

      setShipments((prev) =>
        prev.map((s) => (s.id === shipment.id ? completedShipment : s))
      );

      if (isLegacyStore && userProfile && userProfile.isActive && userProfile.role !== 'PENDING') {
        void confirmCloudShipmentEventReceipt(userProfile, shipment, receipt, nextLogs).catch(
          (err) => {
            console.error('Cloud confirm receipt error:', err);
          }
        );
      }
    },
    [canConfirmEventReceipt, userProfile, effectiveRole, isLegacyStore]
  );

  const handleConfirmDirectOutboundReceipt = useCallback(
    (
      outboundIds: string[],
      syntheticShipment: CourierShipment,
      payload: {
        receivedByName: string;
        notes: string;
        items: ShipmentReceiptLine[];
      }
    ) => {
      if (!canConfirmEventReceipt) return;
      const nowIso = new Date().toISOString();
      const sanitizedItems: ShipmentReceiptLine[] = (payload.items || []).map((it) => ({
        ...it,
        qtySent: Math.max(0, Math.round(it.qtySent)),
        qtyReceived: Math.max(0, Math.round(it.qtyReceived)),
      }));
      const totalReceivedQty = sanitizedItems.reduce((sum, it) => sum + it.qtyReceived, 0);
      const hasDiscrepancy = sanitizedItems.some((it) => it.qtyReceived !== it.qtySent);

      const receipt: ShipmentEventReceipt = {
        receivedByUid: userProfile?.uid,
        receivedByName: payload.receivedByName.trim() || 'PIC Storage Event',
        receivedByRole: effectiveRole || 'PIC_EVENT',
        receivedAt: nowIso,
        notes: payload.notes.trim() || undefined,
        hasDiscrepancy,
        items: sanitizedItems,
        totalReceivedQty,
      };

      const receiptLog: TrackingLog = {
        id: `log-rcpt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        timestamp: nowIso,
        status: 'SELESAI',
        message: `Diterima PIC Storage Event (${receipt.receivedByName}) dari Storage Toko · +${totalReceivedQty} pcs masuk stok Storage Event`,
      };

      const nextLogs = [receiptLog, ...(syntheticShipment.logs || [])];
      const completedShipment: CourierShipment = {
        ...syntheticShipment,
        status: 'SELESAI',
        progressPercent: 100,
        trackingMode: 'IDLE',
        destinationStorage: 'STORAGE_EVENT',
        eventReceipt: receipt,
        eventStockCredited: true,
        logs: nextLogs,
      };

      const idSet = new Set(outboundIds);
      const qtyByItem = new Map<string, number>();
      for (const line of sanitizedItems) {
        if (line.itemId) {
          qtyByItem.set(line.itemId, (qtyByItem.get(line.itemId) || 0) + line.qtyReceived);
        }
      }

      setShipments((prev) => [
        completedShipment,
        ...prev.filter((s) => s.id !== completedShipment.id),
      ]);

      setOutbounds((prev) =>
        prev.map((o) => {
          if (!idSet.has(o.id)) return o;
          return {
            ...o,
            shipmentId: completedShipment.id,
            destinationStorage: o.destinationStorage || 'STORAGE_EVENT',
            eventReceivedAt: nowIso,
            eventReceivedByName: receipt.receivedByName,
            eventReceivedQty: qtyByItem.get(o.itemId) ?? o.qty,
          };
        })
      );

      if (isLegacyStore && userProfile && userProfile.isActive && userProfile.role !== 'PENDING') {
        void confirmNewDirectOutboundCloudReceipt(
          userProfile,
          completedShipment,
          receipt,
          nextLogs
        ).catch((err) => {
          console.error('Cloud confirm direct outbound receipt error:', err);
        });
      }
    },
    [canConfirmEventReceipt, userProfile, effectiveRole, isLegacyStore]
  );

  const handleDeleteShipment = useCallback(
    (id: string) => {
      const target = shipmentsRef.current.find((s) => s.id === id);
      const label = target
        ? `Hapus data pengiriman ${target.resi}`
        : 'Hapus data pengiriman';
      requestAuthority(label, () => {
        setShipments((prev) => prev.filter((s) => s.id !== id));
        setOutbounds((prev) =>
          prev.map((o) => (o.shipmentId === id ? { ...o, shipmentId: undefined } : o))
        );
        if (isLegacyStore && userProfile && userProfile.isActive && userProfile.role !== 'PENDING') {
          void deleteCloudCourierShipment(id).catch((err) => {
            console.error('Cloud delete shipment error:', err);
          });
        }
      });
    },
    [requestAuthority, userProfile, isLegacyStore]
  );

  const handleRecordSale = useCallback(
    (payload: {
      itemId: string;
      qty: number;
      unitPrice: number;
      customerName: string;
      channel: SaleChannel;
      paymentMethod: PaymentMethod;
      alsoRecordOut: boolean;
      outDateSlot: string;
      notes: string;
    }) => {
      const target = items.find((i) => i.id === payload.itemId);
      if (!target) return;

      const nowIso = new Date().toISOString();
      const newSale: SaleRecord = {
        id: `sale-${Date.now()}`,
        invoiceNo: `SLS-${nowIso.slice(2, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`,
        createdAt: nowIso,
        saleDateSlot: payload.outDateSlot,
        itemId: target.id,
        barcode: target.barcode,
        plu: target.plu,
        namaBarang: target.namaBarang,
        qty: payload.qty,
        unitPrice: payload.unitPrice,
        totalAmount: payload.qty * payload.unitPrice,
        customerName: payload.customerName,
        channel: payload.channel,
        paymentMethod: payload.paymentMethod,
        deductedOutDateSlot: payload.alsoRecordOut ? payload.outDateSlot : undefined,
        notes: payload.notes,
      };

      setSalesRecords((prev) => [newSale, ...prev]);

      if (payload.alsoRecordOut && payload.outDateSlot) {
        setDateConfig((prev) =>
          prev.outDates.includes(payload.outDateSlot)
            ? prev
            : { ...prev, outDates: [...prev.outDates, payload.outDateSlot] }
        );
      }

      setItems((prev) =>
        prev.map((item) => {
          if (item.id !== payload.itemId) return item;
          const nextSales = (item.sales ?? 0) + payload.qty;
          const nextOut = payload.alsoRecordOut
            ? {
                ...item.out,
                [payload.outDateSlot]: (item.out[payload.outDateSlot] || 0) + payload.qty,
              }
            : item.out;
          return {
            ...item,
            sales: nextSales,
            out: nextOut,
            updatedAt: nowIso,
          };
        })
      );

      if (payload.alsoRecordOut) {
        setOutbounds((prev) => [
          {
            id: `out-${Date.now()}-sale`,
            referenceNo: newSale.invoiceNo,
            createdAt: nowIso,
            dateSlot: payload.outDateSlot,
            itemId: target.id,
            barcode: target.barcode,
            plu: target.plu,
            namaBarang: target.namaBarang,
            qty: payload.qty,
            recipient: payload.customerName,
            notes: `Penjualan (${payload.notes || newSale.invoiceNo})`,
          },
          ...prev,
        ]);
      }
    },
    [items]
  );

  const handleCreateJastiperKeep = useCallback(
    (payload: {
      jastiperName: string;
      contact: string;
      dateSlot: string;
      dueDate?: string;
      notes: string;
      lines: Array<{ itemId: string; qty: number }>;
    }): JastiperKeepRecord | null => {
      const validLines: JastiperKeepLine[] = payload.lines
        .map((line) => {
          const target = items.find((i) => i.id === line.itemId);
          const cleanQty = Math.max(0, Math.floor(Number(line.qty) || 0));
          if (!target || cleanQty <= 0) return null;
          return {
            itemId: target.id,
            barcode: target.barcode,
            plu: target.plu,
            namaBarang: target.namaBarang,
            qty: cleanQty,
          };
        })
        .filter((l): l is JastiperKeepLine => l !== null);

      if (validLines.length === 0) return null;

      const nowIso = new Date().toISOString();
      const stamp = Date.now();
      const dateTag = nowIso.slice(2, 10).replace(/-/g, '');
      const referenceNo = `KJP-${dateTag}-${Math.floor(100 + Math.random() * 900)}`;
      const totalQty = validLines.reduce((sum, l) => sum + l.qty, 0);
      const slot = payload.dateSlot.trim() || dateConfig.outDates[0] || formatIsoToSlot(nowIso.slice(0, 10));

      const qtyByItemId = new Map<string, number>();
      validLines.forEach((l) => qtyByItemId.set(l.itemId, (qtyByItemId.get(l.itemId) || 0) + l.qty));

      const newOutbounds: OutboundRecord[] = validLines.map((line, idx) => ({
        id: `out-${stamp}-kjp-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        referenceNo,
        createdAt: nowIso,
        dateSlot: slot,
        itemId: line.itemId,
        barcode: line.barcode,
        plu: line.plu,
        namaBarang: line.namaBarang,
        qty: line.qty,
        recipient: `Keep: ${payload.jastiperName.trim()}`,
        notes: payload.notes.trim()
          ? `Jastiper (${referenceNo}) - ${payload.notes.trim()}`
          : `Jastiper (${referenceNo})`,
      }));

      const newKeep: JastiperKeepRecord = {
        id: `kjp-${stamp}-${Math.random().toString(36).slice(2, 6)}`,
        referenceNo,
        jastiperName: payload.jastiperName.trim(),
        contact: payload.contact.trim(),
        dateSlot: slot,
        dueDate: payload.dueDate || undefined,
        notes: payload.notes.trim(),
        status: 'ACTIVE',
        items: validLines,
        totalQty,
        createdAt: nowIso,
        linkedOutboundIds: newOutbounds.map((o) => o.id),
      };

      setDateConfig((prev) =>
        prev.outDates.includes(slot) ? prev : { ...prev, outDates: [...prev.outDates, slot] }
      );
      setItems((prev) =>
        prev.map((item) => {
          const addQty = qtyByItemId.get(item.id);
          if (!addQty) return item;
          return {
            ...item,
            out: {
              ...item.out,
              [slot]: (item.out[slot] || 0) + addQty,
            },
            updatedAt: nowIso,
          };
        })
      );
      setOutbounds((prev) => [...newOutbounds, ...prev]);
      setJastiperKeeps((prev) => [newKeep, ...prev]);
      return newKeep;
    },
    [items, dateConfig.outDates]
  );

  const handleConvertJastiperKeepToSale = useCallback(
    (payload: {
      keepId: string;
      channel: SaleChannel;
      paymentMethod: PaymentMethod;
      unitPrice?: number;
      saleNotes?: string;
    }): { invoiceCount: number; totalQty: number } | null => {
      const keep = jastiperKeeps.find((k) => k.id === payload.keepId && k.status === 'ACTIVE');
      if (!keep) return null;

      const nowIso = new Date().toISOString();
      const stamp = Date.now();
      const dateTag = nowIso.slice(2, 10).replace(/-/g, '');
      const unitPrice = Math.max(0, Number(payload.unitPrice) || 0);
      const qtyByItemId = new Map<string, number>();

      const newSales: SaleRecord[] = keep.items.map((line, idx) => {
        qtyByItemId.set(line.itemId, (qtyByItemId.get(line.itemId) || 0) + line.qty);
        return {
          id: `sale-${stamp}-kjp-${idx}-${Math.random().toString(36).slice(2, 5)}`,
          invoiceNo: `SLS-${dateTag}-K${String(idx + 1).padStart(2, '0')}-${Math.floor(10 + Math.random() * 89)}`,
          createdAt: nowIso,
          saleDateSlot: keep.dateSlot,
          itemId: line.itemId,
          barcode: line.barcode,
          plu: line.plu,
          namaBarang: line.namaBarang,
          qty: line.qty,
          unitPrice,
          totalAmount: line.qty * unitPrice,
          customerName: keep.jastiperName,
          channel: payload.channel,
          paymentMethod: payload.paymentMethod,
          deductedOutDateSlot: keep.dateSlot,
          notes: payload.saleNotes?.trim() || `Realisasi Keep ${keep.referenceNo}`,
        };
      });

      setSalesRecords((prev) => [...newSales, ...prev]);
      // Only increment Sales — do NOT touch item.out because OUT was already deducted when Keep was created
      setItems((prev) =>
        prev.map((item) => {
          const soldQty = qtyByItemId.get(item.id);
          if (!soldQty) return item;
          return {
            ...item,
            sales: (item.sales ?? 0) + soldQty,
            updatedAt: nowIso,
          };
        })
      );
      setJastiperKeeps((prev) =>
        prev.map((k) =>
          k.id !== keep.id
            ? k
            : {
                ...k,
                status: 'SOLD',
                resolvedAt: nowIso,
                resolvedChannel: payload.channel,
                resolvedPaymentMethod: payload.paymentMethod,
                resolvedUnitPrice: unitPrice > 0 ? unitPrice : undefined,
                resolvedTotalAmount: unitPrice > 0 ? unitPrice * keep.totalQty : undefined,
                linkedSaleInvoiceNos: newSales.map((s) => s.invoiceNo),
              }
        )
      );

      return { invoiceCount: newSales.length, totalQty: keep.totalQty };
    },
    [jastiperKeeps]
  );

  const handleCancelJastiperKeep = useCallback(
    (keepId: string, reason?: string): boolean => {
      const keep = jastiperKeeps.find((k) => k.id === keepId && k.status === 'ACTIVE');
      if (!keep) return false;

      const nowIso = new Date().toISOString();
      const qtyByItemId = new Map<string, number>();
      keep.items.forEach((l) => qtyByItemId.set(l.itemId, (qtyByItemId.get(l.itemId) || 0) + l.qty));
      const linkedOutIds = new Set(keep.linkedOutboundIds || []);

      setItems((prev) =>
        prev.map((item) => {
          const restoreQty = qtyByItemId.get(item.id);
          if (!restoreQty) return item;
          const nextSlotVal = Math.max(0, (item.out[keep.dateSlot] || 0) - restoreQty);
          const nextOut = { ...item.out };
          if (nextSlotVal === 0) {
            delete nextOut[keep.dateSlot];
          } else {
            nextOut[keep.dateSlot] = nextSlotVal;
          }
          return {
            ...item,
            out: nextOut,
            updatedAt: nowIso,
          };
        })
      );

      if (linkedOutIds.size > 0) {
        setOutbounds((prev) => prev.filter((o) => !linkedOutIds.has(o.id)));
      }

      setJastiperKeeps((prev) =>
        prev.map((k) =>
          k.id !== keep.id
            ? k
            : {
                ...k,
                status: 'CANCELLED',
                resolvedAt: nowIso,
                cancelReason: reason?.trim() || 'Dibatalkan manual',
              }
        )
      );
      return true;
    },
    [jastiperKeeps]
  );

  const handleDeleteJastiperKeep = useCallback((keepId: string) => {
    setJastiperKeeps((prev) => prev.filter((k) => !(k.id === keepId && k.status !== 'ACTIVE')));
  }, []);

  const handleRecordBulkSales = useCallback(
    (
      entries: Array<{
        itemId: string | null;
        barcode: string;
        plu: string;
        namaBarang: string;
        dateSlot: string;
        qty: number;
      }>,
      autoAddNewSkus = true
    ): {
      savedCount: number;
      totalQty: number;
      createdSkuCount: number;
      skippedUnmatchedCount: number;
    } => {
      const nowIso = new Date().toISOString();
      const dateTag = nowIso.slice(2, 10).replace(/-/g, '');
      const stamp = Date.now();

      const nextItems: StockItem[] = items.map((it) => ({ ...it }));
      const newSales: SaleRecord[] = [];
      const newDateSlots = new Set<string>();
      const createdKeyToId = new Map<string, string>();
      let createdSkuCount = 0;
      let skippedUnmatchedCount = 0;
      let totalQty = 0;

      entries.forEach((entry, idx) => {
        const cleanQty = Math.max(0, Math.round(Number(entry.qty) || 0));
        if (cleanQty <= 0) return;

        let target = entry.itemId ? nextItems.find((i) => i.id === entry.itemId) : undefined;
        if (!target && entry.barcode) {
          target = nextItems.find(
            (i) => (i.barcode && i.barcode === entry.barcode) || (i.plu && i.plu === entry.barcode)
          );
        }
        if (!target && entry.plu) {
          target = nextItems.find(
            (i) => (i.plu && i.plu === entry.plu) || (i.barcode && i.barcode === entry.plu)
          );
        }
        if (!target && entry.namaBarang) {
          const upperName = entry.namaBarang.trim().toUpperCase();
          target = nextItems.find((i) => i.namaBarang.trim().toUpperCase() === upperName);
        }

        if (!target) {
          if (!autoAddNewSkus) {
            skippedUnmatchedCount += 1;
            return;
          }
          const dedupeKey = `${entry.barcode.trim()}|${entry.plu.trim()}|${entry.namaBarang.trim().toUpperCase()}`;
          const existingCreatedId = createdKeyToId.get(dedupeKey);
          if (existingCreatedId) {
            target = nextItems.find((i) => i.id === existingCreatedId);
          } else {
            const newId = `sku-${entry.plu || entry.barcode || stamp}-${idx}-${Math.random().toString(36).slice(2, 5)}`;
            const createdItem: StockItem = {
              id: newId,
              no: nextItems.length + 1,
              barcode: entry.barcode.trim(),
              plu: entry.plu.trim(),
              namaBarang: (entry.namaBarang.trim() || `ITEM ${nextItems.length + 1}`).toUpperCase(),
              alokasiDcAwal: 0,
              alokasiDcTambahan: {},
              alokasiIbt: {},
              out: {},
              sales: 0,
              fisik: null,
              soh: null,
              updatedAt: nowIso,
            };
            nextItems.push(createdItem);
            createdKeyToId.set(dedupeKey, newId);
            target = createdItem;
            createdSkuCount += 1;
          }
        }

        if (!target) return;

        target.sales = (target.sales ?? 0) + cleanQty;
        target.updatedAt = nowIso;

        const cleanDateSlot = entry.dateSlot.trim() || dateConfig.outDates[0] || '';
        if (cleanDateSlot) {
          newDateSlots.add(cleanDateSlot);
        }

        totalQty += cleanQty;
        newSales.push({
          id: `sale-${stamp}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
          invoiceNo: `SLS-${dateTag}-${String(idx + 1).padStart(3, '0')}`,
          createdAt: nowIso,
          saleDateSlot: cleanDateSlot,
          itemId: target.id,
          barcode: target.barcode,
          plu: target.plu,
          namaBarang: target.namaBarang,
          qty: cleanQty,
          unitPrice: 0,
          totalAmount: 0,
          customerName: 'Input Massal',
          channel: 'KASIR_TOKO',
          paymentMethod: 'TUNAI',
          notes: 'Input massal / template',
        });
      });

      if (newSales.length > 0) {
        setItems(nextItems);
        setSalesRecords((prev) => [...newSales.reverse(), ...prev]);
        if (newDateSlots.size > 0) {
          setDateConfig((prev) => {
            const extras = Array.from(newDateSlots).filter((d) => !prev.outDates.includes(d));
            if (extras.length === 0) return prev;
            return { ...prev, outDates: [...prev.outDates, ...extras] };
          });
        }
      }

      return {
        savedCount: newSales.length,
        totalQty,
        createdSkuCount,
        skippedUnmatchedCount,
      };
    },
    [items, dateConfig.outDates]
  );

  const handleDeleteSale = useCallback(
    (saleId: string) => {
      const target = salesRecords.find((s) => s.id === saleId);
      const label = target
        ? `Hapus riwayat penjualan ${target.invoiceNo} (${target.namaBarang})`
        : 'Hapus riwayat penjualan';
      requestAuthority(label, () => {
        setSalesRecords((prev) => prev.filter((s) => s.id !== saleId));
        if (!target) return;

        const nowIso = new Date().toISOString();
        setItems((prev) =>
          prev.map((item) => {
            if (item.id !== target.itemId) return item;
            const nextSales = Math.max(0, (item.sales ?? 0) - target.qty);
            let nextOut = item.out;
            if (target.deductedOutDateSlot) {
              const slot = target.deductedOutDateSlot;
              const remaining = Math.max(0, (item.out[slot] || 0) - target.qty);
              nextOut = { ...item.out };
              if (remaining === 0) {
                delete nextOut[slot];
              } else {
                nextOut[slot] = remaining;
              }
            }
            return {
              ...item,
              sales: nextSales,
              out: nextOut,
              updatedAt: nowIso,
            };
          })
        );
      });
    },
    [salesRecords, requestAuthority]
  );

  const handleSaveDailyOpname = useCallback(
    (session: DailyOpnameSession, syncToDashboard: boolean) => {
      setDailyOpnames((prev) => [session, ...prev]);
      if (syncToDashboard && session.lines.length > 0) {
        const lineByItemId = new Map(session.lines.map((l) => [l.itemId, l]));
        const nowIso = new Date().toISOString();
        const opnameSlot = formatIsoToSlot(session.opnameDate);

        if (opnameSlot) {
          setDateConfig((prev) => {
            const currentFisik = getEffectiveFisikDates(prev);
            if (currentFisik.includes(opnameSlot)) return prev;
            return { ...prev, fisikDates: [...currentFisik, opnameSlot] };
          });
        }

        setItems((prev) =>
          prev.map((item) => {
            const line = lineByItemId.get(item.id);
            if (!line) return item;
            const nextFisikByDate = opnameSlot
              ? { ...(item.fisikByDate || {}), [opnameSlot]: line.fisik }
              : item.fisikByDate;
            return {
              ...item,
              fisik: line.fisik,
              fisikByDate: nextFisikByDate,
              updatedAt: nowIso,
            };
          })
        );
      }
    },
    []
  );

  const handleDeleteDailyOpname = useCallback(
    (sessionId: string) => {
      const target = dailyOpnames.find((s) => s.id === sessionId);
      const label = target
        ? `Hapus arsip Stok Harian ${target.referenceNo} (${target.opnameDate})`
        : 'Hapus arsip Stok Harian';
      requestAuthority(label, () => {
        setDailyOpnames((prev) => prev.filter((s) => s.id !== sessionId));
      });
    },
    [dailyOpnames, requestAuthority]
  );

  const handleResyncDailyOpname = useCallback(
    (sessionId: string) => {
      const target = dailyOpnames.find((s) => s.id === sessionId);
      if (!target) return;
      const opnameSlot = formatIsoToSlot(target.opnameDate);
      requestAuthority(
        `Terapkan angka Fisik (${opnameSlot}) dari ${target.referenceNo} ke Dashboard`,
        () => {
          const lineByItemId = new Map(target.lines.map((l) => [l.itemId, l]));
          const nowIso = new Date().toISOString();

          if (opnameSlot) {
            setDateConfig((prev) => {
              const currentFisik = getEffectiveFisikDates(prev);
              if (currentFisik.includes(opnameSlot)) return prev;
              return { ...prev, fisikDates: [...currentFisik, opnameSlot] };
            });
          }

          setItems((prev) =>
            prev.map((item) => {
              const line = lineByItemId.get(item.id);
              if (!line) return item;
              const nextFisikByDate = opnameSlot
                ? { ...(item.fisikByDate || {}), [opnameSlot]: line.fisik }
                : item.fisikByDate;
              return {
                ...item,
                fisik: line.fisik,
                fisikByDate: nextFisikByDate,
                updatedAt: nowIso,
              };
            })
          );
          setDailyOpnames((prev) =>
            prev.map((s) => (s.id === sessionId ? { ...s, syncedToDashboard: true } : s))
          );
        }
      );
    },
    [dailyOpnames, requestAuthority]
  );

  const handleSaveFinalOpname = useCallback(
    (session: DailyOpnameSession, syncToDashboard: boolean) => {
      setFinalOpnames((prev) => [session, ...prev]);
      if (syncToDashboard && session.lines.length > 0) {
        const lineByItemId = new Map(session.lines.map((l) => [l.itemId, l]));
        const nowIso = new Date().toISOString();

        setItems((prev) =>
          prev.map((item) => {
            const line = lineByItemId.get(item.id);
            if (!line) return item;
            return {
              ...item,
              fisikAkhir: line.fisik,
              updatedAt: nowIso,
            };
          })
        );
      }
    },
    []
  );

  const handleDeleteFinalOpname = useCallback(
    (sessionId: string) => {
      const target = finalOpnames.find((s) => s.id === sessionId);
      const label = target
        ? `Hapus arsip Stok Akhir ${target.referenceNo} (${target.opnameDate})`
        : 'Hapus arsip Stok Akhir';
      requestAuthority(label, () => {
        setFinalOpnames((prev) => prev.filter((s) => s.id !== sessionId));
      });
    },
    [finalOpnames, requestAuthority]
  );

  const handleResyncFinalOpname = useCallback(
    (sessionId: string) => {
      const target = finalOpnames.find((s) => s.id === sessionId);
      if (!target) return;
      requestAuthority(
        `Terapkan angka Fisik Akhir dari ${target.referenceNo} ke Dashboard`,
        () => {
          const lineByItemId = new Map(target.lines.map((l) => [l.itemId, l]));
          const nowIso = new Date().toISOString();

          setItems((prev) =>
            prev.map((item) => {
              const line = lineByItemId.get(item.id);
              if (!line) return item;
              return {
                ...item,
                fisikAkhir: line.fisik,
                updatedAt: nowIso,
              };
            })
          );
          setFinalOpnames((prev) =>
            prev.map((s) => (s.id === sessionId ? { ...s, syncedToDashboard: true } : s))
          );
        }
      );
    },
    [finalOpnames, requestAuthority]
  );

  const handleSaveEventDailyOpname = useCallback((session: DailyOpnameSession) => {
    setEventDailyOpnames((prev) => [session, ...prev]);
  }, []);

  const handleDeleteEventDailyOpname = useCallback(
    (sessionId: string) => {
      const target = eventDailyOpnames.find((s) => s.id === sessionId);
      const label = target
        ? `Hapus arsip Stok Harian Storage Event ${target.referenceNo} (${target.opnameDate})`
        : 'Hapus arsip Stok Harian Storage Event';
      requestAuthority(label, () => {
        setEventDailyOpnames((prev) => prev.filter((s) => s.id !== sessionId));
      });
    },
    [eventDailyOpnames, requestAuthority]
  );

  // Unified Multiple Booth list: merges Firestore Booth locations (when signed in) with localBooths
  const canUseCloudBoothAdmin = Boolean(
    isLegacyStore &&
      firebaseUser &&
      userProfile &&
      userProfile.isActive &&
      (userProfile.role === 'SUPER_ADMIN' || userProfile.role === 'SUPERVISOR_EVENT')
  );

  const activeCatalogForBoothRules = useMemo(
    () =>
      items.length > 0
        ? items.map((i) => ({ id: i.id, namaBarang: i.namaBarang || '' }))
        : cloudProducts
            .filter((p) => p.isActive !== false)
            .map((p) => ({ id: p.id, namaBarang: p.namaBarang || '' })),
    [items, cloudProducts]
  );

  const allMergedBooths = useMemo<BoothProfile[]>(() => {
    const applyRules = (b: BoothProfile): BoothProfile => {
      const brandKeywords = normalizeBrandKeywords(boothBrandKeywordsMap[b.id]);
      const manualIds = Array.isArray(boothSkuMap[b.id])
        ? boothSkuMap[b.id]
        : b.allowedItemIds;
      const effectiveAllowed = resolveBoothAllowedItemIds(
        {
          ...(brandKeywords.length > 0 ? { brandKeywords } : {}),
          ...(Array.isArray(manualIds) ? { allowedItemIds: manualIds } : {}),
        },
        activeCatalogForBoothRules
      );
      return {
        ...b,
        brandKeywords: brandKeywords.length > 0 ? brandKeywords : undefined,
        allowedItemIds: effectiveAllowed,
      };
    };

    const cloudBooths: BoothProfile[] = cloudLocations
      .filter((l) => l.type === 'BOOTH')
      .map((l) =>
        applyRules({
          id: l.id,
          code: l.code,
          name: l.name,
          address: l.address,
          isActive: l.isActive,
          hasOwnEventStorage: l.hasOwnEventStorage,
          createdAt: l.createdAt || '',
          source: 'cloud' as const,
        })
      );

    let merged: BoothProfile[];
    if (cloudLocationsLoaded) {
      // Treat Firestore as the single source of truth once loaded (including 0 booths)
      merged = cloudBooths;
    } else if (cloudBooths.length > 0) {
      merged = [
        ...cloudBooths,
        ...localBooths
          .filter((b) => !cloudBooths.some((c) => c.id === b.id) && b.source !== 'cloud')
          .map(applyRules),
      ];
    } else {
      merged = localBooths.map(applyRules);
    }

    return merged.sort((a, b) =>
      a.code.localeCompare(b.code, 'id-ID', { numeric: true })
    );
  }, [cloudLocations, cloudLocationsLoaded, localBooths, boothSkuMap, boothBrandKeywordsMap, activeCatalogForBoothRules]);

  const activePreviewBoothId =
    activePreviewRole === 'STAFF_BOOTH'
      ? previewBoothId && allMergedBooths.some((b) => b.id === previewBoothId)
        ? previewBoothId
        : allMergedBooths[0]?.id || null
      : null;

  const boothScopeIdsForPic = useMemo<string[] | null>(() => {
    if (isBoothOnlyRole) {
      if (activePreviewRole === 'STAFF_BOOTH') {
        return activePreviewBoothId ? [activePreviewBoothId] : [];
      }
      return userProfile?.assignedBoothIds || [];
    }
    if (isScopedEventRole) {
      return (userProfile?.assignedBoothIds || []).filter(Boolean);
    }
    return null;
  }, [isBoothOnlyRole, isScopedEventRole, activePreviewRole, activePreviewBoothId, userProfile]);

  const unifiedBooths = useMemo<BoothProfile[]>(() => {
    if (boothScopeIdsForPic !== null) {
      const allowed = new Set(boothScopeIdsForPic);
      return allMergedBooths.filter((b) => allowed.has(b.id));
    }
    return allMergedBooths;
  }, [allMergedBooths, boothScopeIdsForPic]);

  // Keep selectedBoothId locked strictly within the PIC Booth's or scoped Event PIC's assigned Booth(s)
  useEffect(() => {
    if (!isBoothOnlyRole && !isScopedEventRole) return;
    if (unifiedBooths.length === 0) {
      if (selectedBoothId !== 'ALL') setSelectedBoothId('ALL');
      return;
    }
    if (unifiedBooths.length === 1) {
      if (selectedBoothId !== unifiedBooths[0].id) {
        setSelectedBoothId(unifiedBooths[0].id);
      }
      return;
    }
    if (selectedBoothId !== 'ALL' && !unifiedBooths.some((b) => b.id === selectedBoothId)) {
      setSelectedBoothId(unifiedBooths[0].id);
    }
  }, [isBoothOnlyRole, isScopedEventRole, unifiedBooths, selectedBoothId]);

  const handleUpdateBoothSkus = useCallback(
    (boothId: string, allowedItemIds: string[] | undefined, brandKeywords?: string[]) => {
      const cleanKw = normalizeBrandKeywords(brandKeywords);
      const nextManualMap = { ...boothSkuMap };
      if (allowedItemIds === undefined) {
        delete nextManualMap[boothId];
      } else {
        nextManualMap[boothId] = allowedItemIds;
      }
      const nextKwMap = { ...boothBrandKeywordsMap };
      if (cleanKw.length === 0) {
        delete nextKwMap[boothId];
      } else {
        nextKwMap[boothId] = cleanKw;
      }
      setBoothSkuMap(nextManualMap);
      setBoothBrandKeywordsMap(nextKwMap);

      if (isLegacyStore && userProfile?.role === 'SUPER_ADMIN') {
        const combinedCfg: BoothSkuConfigMap = {};
        const allIds = new Set([...Object.keys(nextManualMap), ...Object.keys(nextKwMap)]);
        for (const id of allIds) {
          const kws = nextKwMap[id];
          const manual = nextManualMap[id];
          if ((kws && kws.length > 0) || Array.isArray(manual)) {
            combinedCfg[id] = {
              ...(kws && kws.length > 0 ? { brandKeywords: kws } : {}),
              ...(Array.isArray(manual) ? { allowedItemIds: manual } : {}),
            };
          }
        }
        void saveCloudBoothSkuConfig(userProfile, roleConfigs, combinedCfg).catch((err) => {
          console.error('Booth SKU cloud sync warning:', err);
        });
      }
    },
    [boothSkuMap, boothBrandKeywordsMap, userProfile, roleConfigs, isLegacyStore]
  );

  const boothsForOutbound = useMemo<WarehouseLocation[]>(
    () =>
      (isScopedEventRole ? unifiedBooths : allMergedBooths)
        .filter((b) => b.isActive)
        .map((b) => ({
          id: b.id,
          code: b.code,
          name: b.name,
          type: 'BOOTH' as const,
          address: b.address,
          isActive: b.isActive,
          allowedItemIds: b.allowedItemIds,
          orgScope: 'kartustok-internal',
          createdByUid: userProfile?.uid || 'local',
        })),
    [allMergedBooths, unifiedBooths, isScopedEventRole, userProfile?.uid]
  );

  // Unified Storage Event -> Storage Booth Transfers (Cloud authoritative + local fallback)
  const unifiedEventBoothTransfers = useMemo<TransferDocument[]>(() => {
    const cloudEventTransfers = cloudTransfers.filter(
      (t) =>
        t.flowType === 'EVENT_TO_BOOTH' &&
        (!whitewashCutoffIso || (t.createdAt || '') >= whitewashCutoffIso)
    );
    const cloudIds = new Set(cloudEventTransfers.map((t) => t.id));
    const localOnly = localEventBoothTransfers.filter((t) => !cloudIds.has(t.id));
    return [...cloudEventTransfers, ...localOnly].sort((a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );
  }, [cloudTransfers, localEventBoothTransfers, whitewashCutoffIso]);

  // Event remaining qty per itemId for StorageBoothPanel reference stock display
  const eventRemainingByItemId = useMemo<Record<string, number>>(() => {
    const catalogIds = items.map((i) => ({
      id: i.id,
      plu: (i.plu || '').trim().toUpperCase(),
      barcode: (i.barcode || '').trim().toUpperCase(),
      name: (i.namaBarang || '').trim().toUpperCase(),
    }));
    const resolveId = (line: {
      itemId?: string;
      plu?: string;
      barcode?: string;
      namaBarang?: string;
    }) => {
      if (line.itemId && items.some((i) => i.id === line.itemId)) return line.itemId;
      const p = (line.plu || '').trim().toUpperCase();
      const b = (line.barcode || '').trim().toUpperCase();
      const n = (line.namaBarang || '').trim().toUpperCase();
      const match = catalogIds.find(
        (c) => (p && c.plu === p) || (b && c.barcode === b) || (n && c.name === n)
      );
      return match?.id;
    };

    const sortedOp = [...eventDailyOpnames].sort((a, b) => {
      const d = (b.opnameDate || '').localeCompare(a.opnameDate || '');
      return d !== 0 ? d : (b.createdAt || '').localeCompare(a.createdAt || '');
    });
    const latestOp = new Map<string, { fisik: number; createdAt: string }>();
    for (const s of sortedOp) {
      for (const l of s.lines || []) {
        const id = resolveId(l);
        if (!id || latestOp.has(id)) continue;
        latestOp.set(id, {
          fisik: Math.max(0, Math.round(Number(l.fisik) || 0)),
          createdAt: s.createdAt,
        });
      }
    }

    const totalRec = new Map<string, number>();
    const postRec = new Map<string, number>();
    for (const sh of shipments) {
      if (
        (sh.destinationStorage || 'STORAGE_EVENT') !== 'STORAGE_EVENT' ||
        sh.status !== 'SELESAI' ||
        !sh.eventStockCredited ||
        !sh.eventReceipt
      ) {
        continue;
      }
      for (const l of sh.eventReceipt.items || []) {
        const id = resolveId(l);
        if (!id) continue;
        const qty = Math.max(0, Math.round(Number(l.qtyReceived) || 0));
        totalRec.set(id, (totalRec.get(id) || 0) + qty);
        const op = latestOp.get(id);
        if (op && sh.eventReceipt.receivedAt > op.createdAt) {
          postRec.set(id, (postRec.get(id) || 0) + qty);
        }
      }
    }

    const totalDist = new Map<string, number>();
    const postDist = new Map<string, number>();
    for (const br of boothReceipts) {
      if (br.sourceType !== 'STORAGE_EVENT') continue;
      const deductionTs = br.dispatchedAt || br.receivedAt;
      for (const l of br.items || []) {
        const id = resolveId(l);
        if (!id) continue;
        const qty = Math.max(0, Math.round(Number(l.qtyReceived) || 0));
        totalDist.set(id, (totalDist.get(id) || 0) + qty);
        const op = latestOp.get(id);
        if (op && deductionTs > op.createdAt) {
          postDist.set(id, (postDist.get(id) || 0) + qty);
        }
      }
    }

    // Reserve IN_TRANSIT Event -> Booth dispatches to prevent double-dispatch before Booth confirmation
    for (const trf of unifiedEventBoothTransfers) {
      if (
        trf.flowType !== 'EVENT_TO_BOOTH' ||
        (trf.status !== 'IN_TRANSIT' && trf.status !== 'PARTIAL_RECEIVED')
      ) {
        continue;
      }
      const dispatchTs = trf.dispatchProof?.dispatchedAt || trf.createdAt || '';
      for (const l of trf.items || []) {
        const remaining = Math.max(
          0,
          Math.round((Number(l.qtySent) || 0) - (Number(l.qtyReceived) || 0))
        );
        if (remaining <= 0) continue;
        const id = resolveId({
          itemId: l.productId,
          barcode: l.barcode,
          plu: l.plu,
          namaBarang: l.namaBarang,
        });
        if (!id) continue;
        totalDist.set(id, (totalDist.get(id) || 0) + remaining);
        const op = latestOp.get(id);
        if (op && dispatchTs > op.createdAt) {
          postDist.set(id, (postDist.get(id) || 0) + remaining);
        }
      }
    }

    const res: Record<string, number> = {};
    for (const it of items) {
      const op = latestOp.get(it.id);
      if (op) {
        res[it.id] = Math.max(
          0,
          op.fisik + (postRec.get(it.id) || 0) - (postDist.get(it.id) || 0)
        );
      } else {
        res[it.id] = Math.max(0, (totalRec.get(it.id) || 0) - (totalDist.get(it.id) || 0));
      }
    }
    return res;
  }, [items, shipments, eventDailyOpnames, boothReceipts, unifiedEventBoothTransfers]);

  // Pending Booth queues (Bypass Outbound, Courier Shipments to Booth, Cloud & Event Transfers)
  const pendingOutboundsToBooth = useMemo(() => {
    const confirmedOutIds = new Set(
      boothReceipts.map((r) => r.linkedOutboundId).filter((v): v is string => Boolean(v))
    );
    const confirmedDocNos = new Set(
      boothReceipts
        .map((r) => (r.referenceNo || '').trim().toUpperCase())
        .filter(Boolean)
    );
    return outbounds.filter((o) => {
      if (!o.bypassToBooth) return false;
      if (confirmedOutIds.has(o.id)) return false;
      if (
        o.transferDocNumber &&
        confirmedDocNos.has(o.transferDocNumber.trim().toUpperCase())
      ) {
        return false;
      }
      return true;
    });
  }, [outbounds, boothReceipts]);

  const pendingCloudTransfersToBooth = useMemo(() => {
    const tokoTransfers = cloudTransfers.filter(
      (t) =>
        t.flowType === 'TOKO_TO_BOOTH' &&
        (t.status === 'IN_TRANSIT' || t.status === 'PARTIAL_RECEIVED')
    );
    const eventTransfers = unifiedEventBoothTransfers.filter(
      (t) => t.status === 'IN_TRANSIT' || t.status === 'PARTIAL_RECEIVED'
    );
    return [...eventTransfers, ...tokoTransfers];
  }, [cloudTransfers, unifiedEventBoothTransfers]);

  const pendingBoothShipments = useMemo(() => {
    const confirmedShipIds = new Set(
      boothReceipts.map((r) => r.linkedShipmentId).filter((v): v is string => Boolean(v))
    );
    const activeEventTransferIds = new Set(
      pendingCloudTransfersToBooth
        .filter((t) => t.flowType === 'EVENT_TO_BOOTH')
        .map((t) => t.id)
    );
    return shipments.filter(
      (s) =>
        s.destinationStorage === 'STORAGE_BOOTH' &&
        s.status !== 'SELESAI' &&
        !confirmedShipIds.has(s.id) &&
        !(s.linkedEventTransferId && activeEventTransferIds.has(s.linkedEventTransferId))
    );
  }, [shipments, boothReceipts, pendingCloudTransfersToBooth]);

  // Booth Management Handlers (Cloud when SUPER_ADMIN/SUPERVISOR_EVENT, local fallback otherwise)
  const handleAddBooth = useCallback(
    async (payload: { name: string; code: string; address: string }) => {
      if (canUseCloudBoothAdmin && userProfile) {
        await createBoothLocation(userProfile, payload);
        return;
      }
      const id = `booth-loc-${Date.now().toString(36)}`;
      setLocalBooths((prev) => [
        ...prev,
        {
          id,
          code: payload.code,
          name: payload.name,
          address: payload.address,
          isActive: true,
          createdAt: new Date().toISOString(),
          source: 'local',
        },
      ]);
    },
    [canUseCloudBoothAdmin, userProfile]
  );

  const handleAddMultipleBooths = useCallback(
    async (count: number) => {
      if (canUseCloudBoothAdmin && userProfile) {
        await createMultipleBooths(userProfile, unifiedBooths.length, count);
        return;
      }
      const now = new Date().toISOString();
      const baseIdx = unifiedBooths.length;
      const added: BoothProfile[] = [];
      for (let i = 1; i <= count; i++) {
        const num = String(baseIdx + i).padStart(2, '0');
        added.push({
          id: `booth-loc-${num}-${Date.now().toString(36)}-${i}`,
          code: `BTH-${num}`,
          name: `Booth ${num}`,
          address: `Area Event · Booth ${num}`,
          isActive: true,
          createdAt: now,
          source: 'local',
        });
      }
      setLocalBooths((prev) => [...prev, ...added]);
    },
    [canUseCloudBoothAdmin, userProfile, unifiedBooths.length]
  );

  const handleUpdateBooth = useCallback(
    async (
      booth: BoothProfile,
      updates: {
        name: string;
        code: string;
        address: string;
        isActive: boolean;
        hasOwnEventStorage?: boolean;
      }
    ) => {
      if (canUseCloudBoothAdmin && userProfile) {
        if (booth.source === 'cloud') {
          await updateLocationDetails(
            userProfile,
            {
              id: booth.id,
              code: booth.code,
              name: booth.name,
              type: 'BOOTH',
              address: booth.address,
              isActive: booth.isActive,
              hasOwnEventStorage: booth.hasOwnEventStorage,
              orgScope: 'kartustok-internal',
              createdByUid: userProfile.uid,
            },
            updates
          );
        } else {
          // Promote local/starter booth straight to Firestore so renamed booths sync uniformly to every device
          await upsertBoothLocation(userProfile, {
            id: booth.id,
            name: updates.name,
            code: updates.code,
            address: updates.address,
            isActive: updates.isActive,
            hasOwnEventStorage: updates.hasOwnEventStorage,
          });
        }
        setLocalBooths((prev) =>
          prev.map((b) =>
            b.id === booth.id
              ? {
                  ...b,
                  name: updates.name,
                  code: updates.code,
                  address: updates.address,
                  isActive: updates.isActive,
                  hasOwnEventStorage:
                    typeof updates.hasOwnEventStorage === 'boolean'
                      ? updates.hasOwnEventStorage
                      : b.hasOwnEventStorage,
                  source: 'cloud',
                }
              : b
          )
        );
        return;
      }
      setLocalBooths((prev) =>
        prev.map((b) =>
          b.id === booth.id
            ? {
                ...b,
                name: updates.name,
                code: updates.code,
                address: updates.address,
                isActive: updates.isActive,
                hasOwnEventStorage:
                  typeof updates.hasOwnEventStorage === 'boolean'
                    ? updates.hasOwnEventStorage
                    : b.hasOwnEventStorage,
              }
            : b
        )
      );
    },
    [canUseCloudBoothAdmin, userProfile]
  );

  const hasCloudBooths = useMemo(
    () => cloudLocations.some((l) => l.type === 'BOOTH'),
    [cloudLocations]
  );

  const handleSyncBoothsToCloud = useCallback(async () => {
    if (!canUseCloudBoothAdmin || !userProfile) return;
    await syncLocalBoothsToCloud(
      userProfile,
      localBooths.map((b) => ({
        id: b.id,
        name: b.name,
        code: b.code,
        address: b.address,
        isActive: b.isActive,
        hasOwnEventStorage: b.hasOwnEventStorage,
      }))
    );
  }, [canUseCloudBoothAdmin, userProfile, localBooths]);

  const handleSyncFromCloudCatalog = useCallback(async () => {
    if (!userProfile || !isCentralRole(userProfile.role)) return;
    const activeProducts = cloudProducts.filter((p) => p.isActive !== false);
    if (activeProducts.length === 0) return;
    setIsSyncingCatalog(true);
    try {
      const nowIso = new Date().toISOString();
      const restored: StockItem[] = activeProducts.map((p, idx) => ({
        id: p.id,
        no: idx + 1,
        barcode: p.barcode || '',
        plu: p.plu || '',
        namaBarang: p.namaBarang || 'ITEM',
        alokasiDcAwal: 0,
        alokasiDcTambahan: {},
        alokasiIbt: {},
        out: {},
        sales: null,
        fisik: null,
        soh: null,
        updatedAt: nowIso,
      }));
      const sorted = sortStockItemsAlphabetically(restored).map((it, idx) => ({
        ...it,
        no: idx + 1,
      }));
      loadedFromBundledTemplateRef.current = false;
      userMutatedStockRef.current = true;
      pendingStockPushRef.current = true;
      setItems(sorted);
      setCloudSyncWarning(null);
    } finally {
      setIsSyncingCatalog(false);
    }
  }, [userProfile, cloudProducts]);

  const handleDeleteBooth = useCallback(
    async (booth: BoothProfile) => {
      if (canUseCloudBoothAdmin && userProfile && booth.source === 'cloud') {
        await deleteBoothLocation(userProfile, {
          id: booth.id,
          code: booth.code,
          name: booth.name,
          type: 'BOOTH',
          address: booth.address,
          isActive: booth.isActive,
          orgScope: 'kartustok-internal',
          createdByUid: userProfile.uid,
        });
      }
      setLocalBooths((prev) => prev.filter((b) => b.id !== booth.id));
      if (selectedBoothId === booth.id) {
        setSelectedBoothId('ALL');
      }
    },
    [canUseCloudBoothAdmin, userProfile, selectedBoothId]
  );

  // Storage Booth Receive Handlers
  const handleRecordDirectBoothReceipt = useCallback(
    (payload: {
      boothId: string;
      sourceType: BoothReceiptSource;
      receivedDate: string;
      receivedByName: string;
      referenceNo: string;
      notes: string;
      deductFromToko: boolean;
      items: Array<{ itemId: string; qtyReceived: number; note?: string }>;
    }) => {
      const booth = unifiedBooths.find((b) => b.id === payload.boothId);
      const nowTs = Date.now();
      const nowIso = new Date(nowTs).toISOString();
      const dateTag = (payload.receivedDate || nowIso.slice(0, 10)).replace(/-/g, '').slice(2);
      const prefix = payload.sourceType === 'STORAGE_TOKO' ? 'BTH-TK' : 'BTH-EV';
      const refNo =
        payload.referenceNo.trim() ||
        `${prefix}-${dateTag}-${Math.floor(100 + Math.random() * 900)}`;

      const itemById = new Map(items.map((it) => [it.id, it]));
      const lines = payload.items
        .map((line) => {
          const item = itemById.get(line.itemId);
          const cp = !item ? cloudProducts.find((p) => p.id === line.itemId) : undefined;
          const qty = Math.max(0, Math.round(line.qtyReceived));
          if (qty <= 0) return null;
          return {
            itemId: line.itemId,
            barcode: item?.barcode || cp?.barcode || '',
            plu: item?.plu || cp?.plu || '',
            namaBarang: item?.namaBarang || cp?.namaBarang || 'ITEM',
            qtySent: qty,
            qtyReceived: qty,
            note: line.note,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      if (lines.length === 0) return;

      const totalReceivedQty = lines.reduce((s, l) => s + l.qtyReceived, 0);
      const newReceipt: BoothReceiptRecord = {
        id: `brcp-${nowTs}`,
        referenceNo: refNo,
        boothId: payload.boothId,
        boothName: booth?.name || payload.boothId,
        sourceType: payload.sourceType,
        sourceName: payload.sourceType === 'STORAGE_TOKO' ? 'Storage Toko' : 'Storage Event',
        receivedDate: payload.receivedDate || nowIso.slice(0, 10),
        receivedAt: nowIso,
        receivedByName: payload.receivedByName.trim() || 'PIC Booth',
        notes: payload.notes.trim() || undefined,
        deductedFromOrigin:
          payload.sourceType === 'STORAGE_TOKO' ? payload.deductFromToko : true,
        items: lines,
        totalReceivedQty,
      };

      // If receiving directly from Storage Toko with deductFromToko checked, also log Barang Keluar (OUT)
      if (payload.sourceType === 'STORAGE_TOKO' && payload.deductFromToko) {
        const outDateSlot = formatIsoToSlot(payload.receivedDate || nowIso.slice(0, 10));
        if (outDateSlot) {
          setDateConfig((prev) =>
            prev.outDates.includes(outDateSlot)
              ? prev
              : { ...prev, outDates: [...prev.outDates, outDateSlot] }
          );
          const qtyByItem = new Map(lines.map((l) => [l.itemId, l.qtyReceived]));
          setItems((prev) =>
            prev.map((it) => {
              const q = qtyByItem.get(it.id);
              if (!q) return it;
              return {
                ...it,
                out: { ...it.out, [outDateSlot]: (it.out[outDateSlot] || 0) + q },
                updatedAt: nowIso,
              };
            })
          );
          const outRecords: OutboundRecord[] = lines.map((l, i) => ({
            id: `out-bth-${nowTs}-${i}`,
            referenceNo: refNo,
            createdAt: nowIso,
            dateSlot: outDateSlot,
            itemId: l.itemId,
            barcode: l.barcode,
            plu: l.plu,
            namaBarang: l.namaBarang,
            qty: l.qtyReceived,
            recipient: booth?.name || 'Storage Booth',
            notes: `Terima langsung Storage Booth (${newReceipt.receivedByName})`,
            bypassToBooth: true,
            targetBoothId: payload.boothId,
            targetBoothName: booth?.name || payload.boothId,
          }));
          setOutbounds((prev) => [...outRecords, ...prev]);
          if (outRecords.length === 1) {
            newReceipt.linkedOutboundId = outRecords[0].id;
          }
        }
      }

      setBoothReceipts((prev) => [newReceipt, ...prev]);
    },
    [unifiedBooths, items, cloudProducts]
  );

  const handleConfirmPendingOutboundBooth = useCallback(
    (
      outbound: OutboundRecord,
      boothId: string,
      payload: { receivedByName: string; notes: string; qtyReceived: number }
    ) => {
      const booth = unifiedBooths.find((b) => b.id === boothId);
      const nowIso = new Date().toISOString();
      const qty = Math.max(0, Math.round(payload.qtyReceived));
      const newReceipt: BoothReceiptRecord = {
        id: `brcp-out-${outbound.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        referenceNo: outbound.referenceNo,
        boothId,
        boothName: booth?.name || outbound.targetBoothName || boothId,
        sourceType: 'STORAGE_TOKO',
        sourceName: 'Storage Toko (Bypass)',
        receivedDate: nowIso.slice(0, 10),
        receivedAt: nowIso,
        receivedByName: payload.receivedByName.trim() || 'PIC Booth',
        notes: payload.notes.trim() || undefined,
        linkedOutboundId: outbound.id,
        deductedFromOrigin: true,
        items: [
          {
            itemId: outbound.itemId,
            barcode: outbound.barcode,
            plu: outbound.plu,
            namaBarang: outbound.namaBarang,
            qtySent: outbound.qty,
            qtyReceived: qty,
          },
        ],
        totalReceivedQty: qty,
      };
      setBoothReceipts((prev) => [newReceipt, ...prev]);
    },
    [unifiedBooths]
  );

  // Storage Event -> Storage Booth Dispatch & Cancel Handlers
  const handleDispatchEventToBooth = useCallback(
    async (payload: {
      targetBoothId: string;
      deliveryMode: 'INTERNAL' | 'TRANSPORTER';
      senderName: string;
      transferDate: string;
      courierName?: string;
      vehicleLabel?: string;
      notes: string;
      items: Array<{
        itemId: string;
        barcode: string;
        plu: string;
        namaBarang: string;
        qtySent: number;
        note?: string;
      }>;
    }) => {
      const targetBoothProfile = unifiedBooths.find(
        (b) => b.id === payload.targetBoothId && b.isActive
      );
      if (!targetBoothProfile) {
        throw new Error('Pilih Booth tujuan yang aktif terlebih dahulu.');
      }

      const cleanLines = payload.items
        .map((it) => ({
          ...it,
          qtySent: Math.max(0, Math.round(it.qtySent)),
          available: eventRemainingByItemId[it.itemId] ?? 0,
        }))
        .filter((it) => it.qtySent > 0);

      if (cleanLines.length === 0) {
        throw new Error('Pilih minimal 1 barang dengan jumlah kirim > 0.');
      }

      for (const line of cleanLines) {
        if (line.qtySent > line.available) {
          throw new Error(
            `Stok tersedia "${line.namaBarang}" di Storage Event hanya ${line.available} pcs (diminta ${line.qtySent} pcs).`
          );
        }
      }

      const nowTs = Date.now();
      const nowIso = new Date(nowTs).toISOString();
      const transferDate = payload.transferDate || nowIso.slice(0, 10);
      const dateTag = transferDate.replace(/-/g, '').slice(2);
      const rand4 = Math.floor(1000 + Math.random() * 9000);
      const rand3 = Math.floor(100 + Math.random() * 900);
      const transferId = toSafeId(`trf-ev-${nowTs}-${rand4}`, 100);
      const docNumber = `TRF-EV-${dateTag}-${rand4}`;
      const suratJalanNo = `SJ-${dateTag}-${rand4}`;
      const senderName = payload.senderName.trim() || userProfile?.displayName || 'PIC Event';

      const useTransporter = payload.deliveryMode === 'TRANSPORTER';
      const shipmentId = useTransporter ? toSafeId(`ship-ev-${nowTs}-${rand4}`, 100) : undefined;
      const shipmentResi = useTransporter ? `TRP-${dateTag}-${rand3}` : undefined;
      const totalSentQty = cleanLines.reduce((s, l) => s + l.qtySent, 0);

      const newTransferDoc: TransferDocument = {
        id: transferId,
        docNumber,
        qrPayload: docNumber,
        flowType: 'EVENT_TO_BOOTH',
        fromLocationId:
          cloudLocations.find((l) => l.type === 'EVENT')?.id || DEFAULT_EVENT_WAREHOUSE_ID,
        fromLocationName:
          cloudLocations.find((l) => l.type === 'EVENT')?.name || 'Storage Event',
        toLocationId: targetBoothProfile.id,
        toLocationName: targetBoothProfile.name,
        transferDate,
        senderUid: userProfile?.uid || 'local',
        senderName,
        receiverUid: '',
        receiverName: '',
        status: 'IN_TRANSIT',
        items: cleanLines.map((l) => ({
          productId: toSafeId(l.plu || l.barcode || l.itemId, 90),
          barcode: l.barcode,
          plu: l.plu,
          namaBarang: l.namaBarang,
          qtySent: l.qtySent,
          qtyReceived: 0,
          qtyDiscrepancy: 0,
          note: l.note,
        })),
        totalSentQty,
        totalReceivedQty: 0,
        totalInTransitQty: totalSentQty,
        totalDiscrepancyQty: 0,
        deliveryMode: payload.deliveryMode,
        linkedShipmentId: shipmentId,
        linkedShipmentResi: shipmentResi,
        dispatchProof: {
          suratJalanNo,
          notes: payload.notes.trim(),
          dispatchedAt: nowIso,
          courierName: payload.courierName?.trim() || undefined,
        },
        orgScope: 'kartustok-internal',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      let linkedShipment: CourierShipment | null = null;
      if (useTransporter && shipmentId && shipmentResi) {
        linkedShipment = {
          id: shipmentId,
          resi: shipmentResi,
          courierName: payload.courierName?.trim() || 'Transporter Event',
          courierPhone: '-',
          vehicleLabel: payload.vehicleLabel?.trim() || 'Armada Event',
          status: 'DISIAPKAN',
          sourceStorage: 'STORAGE_EVENT',
          destinationStorage: 'STORAGE_BOOTH',
          targetBoothId: targetBoothProfile.id,
          targetBoothName: targetBoothProfile.name,
          linkedEventTransferId: transferId,
          createdAt: nowIso,
          outboundIds: [],
          itemsSummary: cleanLines.map((l) => ({
            itemId: l.itemId,
            plu: l.plu,
            namaBarang: l.namaBarang,
            qty: l.qtySent,
          })),
          origin: {
            name: 'Storage Event',
            address: 'Gudang Storage Event',
            lat: 0,
            lng: 0,
          },
          destination: {
            name: targetBoothProfile.name,
            address: targetBoothProfile.address || 'Area Event',
            lat: 0,
            lng: 0,
          },
          distanceKm: 0,
          progressPercent: 10,
          trackingMode: 'IDLE',
          eventStockCredited: false,
          logs: [
            {
              id: `log-dsp-${nowTs}`,
              timestamp: nowIso,
              status: 'DISIAPKAN',
              message: `Dikirim dari Storage Event menuju ${targetBoothProfile.name} (${docNumber}) · ${totalSentQty} pcs${
                payload.notes.trim() ? ` · ${payload.notes.trim()}` : ''
              }`,
            },
          ],
        };
      }

      setLocalEventBoothTransfers((prev) => [newTransferDoc, ...prev]);
      if (linkedShipment) {
        setShipments((prev) => [linkedShipment!, ...prev]);
      }

      if (isLegacyStore && userProfile && userProfile.isActive && userProfile.role !== 'PENDING') {
        if (linkedShipment) {
          await createCloudCourierShipment(userProfile, linkedShipment).catch((err) => {
            console.error('Cloud create event->booth shipment error:', err);
          });
        }
        const cloudBoothLoc = cloudLocations.find(
          (l) => l.type === 'BOOTH' && l.id === targetBoothProfile.id
        );
        if (cloudBoothLoc) {
          const eventLocation: WarehouseLocation = cloudLocations.find(
            (l) => l.type === 'EVENT'
          ) || {
            id: DEFAULT_EVENT_WAREHOUSE_ID,
            code: 'GDG-EVENT',
            name: 'Storage Event',
            type: 'EVENT',
            address: 'Gudang Storage Event',
            isActive: true,
            orgScope: 'kartustok-internal',
            createdByUid: userProfile.uid,
          };
          const mappedItems = cleanLines.map((l) => ({
            itemId: l.itemId,
            barcode: l.barcode,
            plu: l.plu,
            namaBarang: l.namaBarang,
            qtySent: l.qtySent,
            eventAvailableBeforeSend: l.available,
            note: l.note,
          }));
          const EVENT_TRANSFER_CHUNK = 100;
          if (mappedItems.length <= EVENT_TRANSFER_CHUNK) {
            const createdCloud = await dispatchEventToBoothTransfer(userProfile, {
              idOverride: transferId,
              docNumberOverride: docNumber,
              eventLocation,
              targetBooth: cloudBoothLoc,
              items: mappedItems,
              senderName,
              transferDate,
              courierName: payload.courierName?.trim(),
              notes: payload.notes.trim(),
              deliveryMode: payload.deliveryMode,
              linkedShipmentId: shipmentId,
              linkedShipmentResi: shipmentResi,
            });
            setLocalEventBoothTransfers((prev) =>
              prev.map((t) => (t.id === transferId ? createdCloud : t))
            );
          } else {
            const createdDocs: TransferDocument[] = [];
            const chunkTotal = Math.ceil(mappedItems.length / EVENT_TRANSFER_CHUNK);
            for (let i = 0; i < chunkTotal; i++) {
              const part = mappedItems.slice(
                i * EVENT_TRANSFER_CHUNK,
                (i + 1) * EVENT_TRANSFER_CHUNK
              );
              const partDoc = await dispatchEventToBoothTransfer(userProfile, {
                idOverride: i === 0 ? transferId : `${transferId}-p${i + 1}`,
                docNumberOverride: i === 0 ? docNumber : `${docNumber}-P${i + 1}`,
                eventLocation,
                targetBooth: cloudBoothLoc,
                items: part,
                senderName,
                transferDate,
                courierName: payload.courierName?.trim(),
                notes: `${payload.notes.trim()}${
                  payload.notes.trim() ? ' ' : ''
                }(Bagian ${i + 1}/${chunkTotal})`,
                deliveryMode: payload.deliveryMode,
                linkedShipmentId: shipmentId,
                linkedShipmentResi: shipmentResi,
              });
              createdDocs.push(partDoc);
            }
            setLocalEventBoothTransfers((prev) => [
              ...createdDocs,
              ...prev.filter((t) => t.id !== transferId),
            ]);
          }
        }
      }
    },
    [unifiedBooths, eventRemainingByItemId, userProfile, cloudLocations, isLegacyStore]
  );

  const handleCancelEventToBoothTransfer = useCallback(
    async (transfer: TransferDocument, reason: string) => {
      const nowIso = new Date().toISOString();
      const cleanReason = reason.trim() || 'Dibatalkan oleh PIC Storage Event';

      if (
        isLegacyStore &&
        userProfile &&
        userProfile.isActive &&
        userProfile.role !== 'PENDING' &&
        cloudTransfers.some((t) => t.id === transfer.id)
      ) {
        await cancelTransfer(userProfile, { transfer, reason: cleanReason });
      }

      setLocalEventBoothTransfers((prev) =>
        prev.map((t) =>
          t.id === transfer.id
            ? {
                ...t,
                status: 'CANCELLED',
                totalInTransitQty: 0,
                cancelInfo: {
                  cancelledByUid: userProfile?.uid || 'local',
                  cancelledByName: userProfile?.displayName || 'PIC Event',
                  reason: cleanReason,
                  cancelledAt: nowIso,
                },
                updatedAt: nowIso,
              }
            : t
        )
      );

      if (transfer.linkedShipmentId) {
        const linkedShId = transfer.linkedShipmentId;
        setShipments((prev) =>
          prev.filter((s) => !(s.id === linkedShId && s.status !== 'SELESAI'))
        );
        if (isLegacyStore && userProfile && userProfile.isActive && userProfile.role !== 'PENDING') {
          void deleteCloudCourierShipment(linkedShId).catch((err) => {
            console.error('Cloud cancel linked booth shipment error:', err);
          });
        }
      }
    },
    [userProfile, cloudTransfers, isLegacyStore]
  );

  const handleConfirmPendingShipmentBooth = useCallback(
    (
      shipment: CourierShipment,
      boothId: string,
      payload: { receivedByName: string; notes: string; items: ShipmentReceiptLine[] }
    ) => {
      const booth = unifiedBooths.find((b) => b.id === boothId);
      const nowIso = new Date().toISOString();
      const sanitizedItems = payload.items.map((l) => ({
        ...l,
        qtySent: Math.max(0, Math.round(l.qtySent)),
        qtyReceived: Math.max(0, Math.round(l.qtyReceived)),
      }));
      const totalReceivedQty = sanitizedItems.reduce((s, l) => s + l.qtyReceived, 0);
      const hasDiscrepancy = sanitizedItems.some((l) => l.qtyReceived !== l.qtySent);

      const receipt: ShipmentEventReceipt = {
        receivedByUid: userProfile?.uid,
        receivedByName: payload.receivedByName.trim() || 'PIC Booth',
        receivedByRole: effectiveRole || 'STAFF_BOOTH',
        receivedAt: nowIso,
        notes: payload.notes.trim() || undefined,
        hasDiscrepancy,
        items: sanitizedItems,
        totalReceivedQty,
      };

      const logEntry: TrackingLog = {
        id: `log-bth-${shipment.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: nowIso,
        status: 'SELESAI',
        message: `Diterima ${booth?.name || 'Storage Booth'} (${receipt.receivedByName}) · +${totalReceivedQty} pcs`,
      };
      const nextLogs = [logEntry, ...(shipment.logs || [])];
      const completedShipment: CourierShipment = {
        ...shipment,
        status: 'SELESAI',
        progressPercent: 100,
        trackingMode: 'IDLE',
        eventReceipt: receipt,
        eventStockCredited: true,
        logs: nextLogs,
      };

      setShipments((prev) =>
        prev.map((s) => (s.id === shipment.id ? completedShipment : s))
      );

      if (isLegacyStore && userProfile && userProfile.isActive && userProfile.role !== 'PENDING') {
        void confirmCloudShipmentEventReceipt(userProfile, shipment, receipt, nextLogs).catch(
          (err) => console.error('Cloud confirm booth shipment error:', err)
        );
      }

      const linkedTrf = shipment.linkedEventTransferId
        ? unifiedEventBoothTransfers.find((t) => t.id === shipment.linkedEventTransferId)
        : undefined;

      if (
        linkedTrf &&
        (linkedTrf.status === 'IN_TRANSIT' || linkedTrf.status === 'PARTIAL_RECEIVED')
      ) {
        const recByProd: Record<string, { qtyReceived: number; note?: string }> = {};
        for (const trfLine of linkedTrf.items || []) {
          const matchLine =
            sanitizedItems.find((sl) => sl.itemId === trfLine.productId) ||
            sanitizedItems.find(
              (sl) =>
                (trfLine.plu && sl.plu && sl.plu.trim().toUpperCase() === trfLine.plu.trim().toUpperCase()) ||
                (trfLine.namaBarang &&
                  sl.namaBarang.trim().toUpperCase() === trfLine.namaBarang.trim().toUpperCase())
            );
          recByProd[trfLine.productId] = {
            qtyReceived: matchLine ? matchLine.qtyReceived : trfLine.qtySent,
          };
        }

        if (
          isLegacyStore &&
          userProfile &&
          userProfile.isActive &&
          userProfile.role !== 'PENDING' &&
          cloudTransfers.some((t) => t.id === linkedTrf.id)
        ) {
          void confirmReceiveTransfer(userProfile, {
            transfer: linkedTrf,
            receivedByProductId: recByProd,
            conditionStatus: hasDiscrepancy ? 'SELISIH' : 'BAIK',
            notes: payload.notes.trim(),
          }).catch((err) => console.error('Cloud confirm linked event->booth transfer error:', err));
        }

        setLocalEventBoothTransfers((prev) =>
          prev.map((t) => {
            if (t.id !== linkedTrf.id) return t;
            const nextItems = t.items.map((tl) => {
              const q = recByProd[tl.productId]?.qtyReceived ?? tl.qtySent;
              return { ...tl, qtyReceived: q, qtyDiscrepancy: q - tl.qtySent };
            });
            return {
              ...t,
              status: hasDiscrepancy ? 'RECEIVED_WITH_DISCREPANCY' : 'COMPLETED',
              receiverUid: userProfile?.uid || 'local',
              receiverName: receipt.receivedByName,
              items: nextItems,
              totalReceivedQty,
              totalInTransitQty: 0,
              totalDiscrepancyQty: nextItems.reduce((s, l) => s + l.qtyDiscrepancy, 0),
              receiptProof: {
                bastNo: shipment.resi,
                receivedByName: receipt.receivedByName,
                conditionStatus: hasDiscrepancy ? 'SELISIH' : 'BAIK',
                notes: payload.notes.trim(),
                receivedAt: nowIso,
              },
              updatedAt: nowIso,
            };
          })
        );
      }

      const isFromEvent = shipment.sourceStorage === 'STORAGE_EVENT';
      const boothRec: BoothReceiptRecord = {
        id: `brcp-sh-${shipment.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        referenceNo: shipment.resi,
        boothId,
        boothName: booth?.name || shipment.destination.name || boothId,
        sourceType: isFromEvent ? 'STORAGE_EVENT' : 'STORAGE_TOKO',
        sourceName: isFromEvent ? 'Storage Event (Transporter)' : `Pengiriman ${shipment.origin.name}`,
        receivedDate: nowIso.slice(0, 10),
        receivedAt: nowIso,
        dispatchedAt: linkedTrf?.dispatchProof?.dispatchedAt || shipment.createdAt,
        receivedByName: receipt.receivedByName,
        notes: receipt.notes,
        linkedShipmentId: shipment.id,
        linkedTransferId: linkedTrf?.id,
        deductedFromOrigin: true,
        items: sanitizedItems.map((l) => ({
          itemId: l.itemId,
          barcode: l.barcode || '',
          plu: l.plu,
          namaBarang: l.namaBarang,
          qtySent: l.qtySent,
          qtyReceived: l.qtyReceived,
        })),
        totalReceivedQty,
      };
      setBoothReceipts((prev) => [boothRec, ...prev]);
    },
    [
      unifiedBooths,
      userProfile,
      effectiveRole,
      unifiedEventBoothTransfers,
      cloudTransfers,
      isLegacyStore,
    ]
  );

  const handleConfirmCloudTransferBooth = useCallback(
    async (
      transfer: TransferDocument,
      payload: {
        receivedByName: string;
        notes: string;
        conditionStatus: ReceiptConditionStatus;
        receivedByProductId: Record<string, { qtyReceived: number; note?: string }>;
      }
    ) => {
      const nowIso = new Date().toISOString();
      const isCloudTransfer = Boolean(
        isLegacyStore && userProfile && cloudTransfers.some((t) => t.id === transfer.id)
      );

      if (isCloudTransfer && userProfile) {
        await confirmReceiveTransfer(userProfile, {
          transfer,
          receivedByProductId: payload.receivedByProductId,
          conditionStatus: payload.conditionStatus,
          notes: payload.notes,
        });
      }

      const receiverDisplay =
        payload.receivedByName.trim() || userProfile?.displayName || 'PIC Booth';

      const updatedTrfItems = transfer.items.map((l) => {
        const entry = payload.receivedByProductId[l.productId];
        const q = Math.max(0, Math.round(entry?.qtyReceived ?? l.qtySent));
        return {
          ...l,
          qtyReceived: q,
          qtyDiscrepancy: q - l.qtySent,
          note: entry?.note || l.note,
        };
      });
      const totalRecQty = updatedTrfItems.reduce((s, l) => s + l.qtyReceived, 0);
      const totalDiscQty = updatedTrfItems.reduce((s, l) => s + l.qtyDiscrepancy, 0);
      const hasAnyDiscrepancy =
        updatedTrfItems.some((l) => l.qtyDiscrepancy !== 0) ||
        payload.conditionStatus !== 'BAIK';

      setLocalEventBoothTransfers((prev) =>
        prev.map((t) =>
          t.id === transfer.id
            ? {
                ...t,
                status: hasAnyDiscrepancy ? 'RECEIVED_WITH_DISCREPANCY' : 'COMPLETED',
                receiverUid: userProfile?.uid || 'local',
                receiverName: receiverDisplay,
                items: updatedTrfItems,
                totalReceivedQty: totalRecQty,
                totalInTransitQty: 0,
                totalDiscrepancyQty: totalDiscQty,
                receiptProof: {
                  bastNo: `BAST-${nowIso.slice(2, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`,
                  receivedByName: receiverDisplay,
                  conditionStatus: payload.conditionStatus,
                  notes: payload.notes.trim(),
                  receivedAt: nowIso,
                },
                updatedAt: nowIso,
              }
            : t
        )
      );

      const resolveCatalogItemId = (line: TransferDocument['items'][number]) => {
        const p = (line.plu || '').trim().toUpperCase();
        const b = (line.barcode || '').trim().toUpperCase();
        const n = (line.namaBarang || '').trim().toUpperCase();
        const match = items.find(
          (it) =>
            it.id === line.productId ||
            (p && (it.plu || '').trim().toUpperCase() === p) ||
            (b && (it.barcode || '').trim().toUpperCase() === b) ||
            (n && (it.namaBarang || '').trim().toUpperCase() === n)
        );
        return match?.id || line.productId;
      };

      const recLines = updatedTrfItems.map((l) => ({
        itemId: resolveCatalogItemId(l),
        barcode: l.barcode,
        plu: l.plu,
        namaBarang: l.namaBarang,
        qtySent: l.qtySent,
        qtyReceived: l.qtyReceived,
        note: l.note,
      }));

      if (transfer.linkedShipmentId) {
        const linkedSh = shipmentsRef.current.find((s) => s.id === transfer.linkedShipmentId);
        if (linkedSh && linkedSh.status !== 'SELESAI') {
          const shItems: ShipmentReceiptLine[] = recLines.map((rl) => ({
            itemId: rl.itemId,
            barcode: rl.barcode,
            plu: rl.plu,
            namaBarang: rl.namaBarang,
            qtySent: rl.qtySent,
            qtyReceived: rl.qtyReceived,
          }));
          const receipt: ShipmentEventReceipt = {
            receivedByUid: userProfile?.uid,
            receivedByName: receiverDisplay,
            receivedByRole: effectiveRole || 'STAFF_BOOTH',
            receivedAt: nowIso,
            notes: payload.notes.trim() || undefined,
            hasDiscrepancy: hasAnyDiscrepancy,
            items: shItems,
            totalReceivedQty: totalRecQty,
          };
          const logEntry: TrackingLog = {
            id: `log-bth-${Date.now()}`,
            timestamp: nowIso,
            status: 'SELESAI',
            message: `Diterima ${transfer.toLocationName} (${receiverDisplay}) · +${totalRecQty} pcs`,
          };
          const nextLogs = [logEntry, ...(linkedSh.logs || [])];
          setShipments((prev) =>
            prev.map((s) =>
              s.id === linkedSh.id
                ? {
                    ...s,
                    status: 'SELESAI',
                    progressPercent: 100,
                    trackingMode: 'IDLE',
                    eventReceipt: receipt,
                    eventStockCredited: true,
                    logs: nextLogs,
                  }
                : s
            )
          );
          if (isLegacyStore && userProfile && userProfile.isActive && userProfile.role !== 'PENDING') {
            void confirmCloudShipmentEventReceipt(userProfile, linkedSh, receipt, nextLogs).catch(
              (err) => console.error('Cloud confirm linked shipment error:', err)
            );
          }
        }
      }

      const boothRec: BoothReceiptRecord = {
        id: `brcp-trf-${transfer.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        referenceNo: transfer.docNumber,
        boothId: transfer.toLocationId,
        boothName: transfer.toLocationName,
        sourceType: transfer.flowType === 'EVENT_TO_BOOTH' ? 'STORAGE_EVENT' : 'STORAGE_TOKO',
        sourceName: transfer.fromLocationName,
        receivedDate: nowIso.slice(0, 10),
        receivedAt: nowIso,
        dispatchedAt: transfer.dispatchProof?.dispatchedAt || transfer.createdAt,
        receivedByName: receiverDisplay,
        notes: payload.notes.trim() || undefined,
        linkedTransferId: transfer.id,
        linkedShipmentId: transfer.linkedShipmentId,
        deductedFromOrigin: true,
        items: recLines,
        totalReceivedQty: totalRecQty,
      };
      setBoothReceipts((prev) => [boothRec, ...prev]);
    },
    [userProfile, cloudTransfers, items, effectiveRole, isLegacyStore]
  );

  const handleDeleteBoothReceipt = useCallback(
    (receiptId: string) => {
      const target = boothReceipts.find((r) => r.id === receiptId);
      const label = target
        ? `Hapus catatan penerimaan Booth ${target.referenceNo} (${target.boothName})`
        : 'Hapus catatan penerimaan Booth';
      requestAuthority(label, () => {
        setBoothReceipts((prev) => prev.filter((r) => r.id !== receiptId));
      });
    },
    [boothReceipts, requestAuthority]
  );

  const handleCorrectBoothReceipt = useCallback(
    async (payload: BoothReceiptCorrectionSubmitPayload) => {
      if (
        !canCorrectBooth ||
        !userProfile ||
        !userProfile.isActive ||
        !(
          userProfile.role === 'SUPER_ADMIN' ||
          userProfile.role === 'SUPERVISOR_EVENT' ||
          userProfile.role === 'ADMIN_GUDANG_TOKO'
        )
      ) {
        throw new Error(
          'Akses ditolak. Koreksi Booth hanya dapat dilakukan oleh Developer, Admin PIC Event, atau PIC Storage Toko.'
        );
      }

      const target = boothReceipts.find((r) => r.id === payload.receiptId);
      if (!target) {
        throw new Error('Data penerimaan Booth tidak ditemukan.');
      }

      const cleanReason = payload.reason.trim();
      if (cleanReason.length < 3) {
        throw new Error('Isi alasan koreksi minimal 3 karakter.');
      }

      const nowIso = new Date().toISOString();
      const actorName = userProfile.displayName || 'Petugas';
      const actorRoleLabel = ROLE_LABELS[userProfile.role] || userProfile.role;

      const updatedItems = (target.items || []).map((line, idx) => {
        const before = Math.max(0, Math.round(Number(line.qtyReceived) || 0));
        const nextVal = payload.updatedQtyByIndex[idx];
        const after =
          typeof nextVal === 'number' && Number.isFinite(nextVal)
            ? Math.max(0, Math.round(nextVal))
            : before;
        return { ...line, qtyReceived: after };
      });

      const changes: Array<{
        itemId: string;
        namaBarang: string;
        plu: string;
        barcode: string;
        beforeQty: number;
        afterQty: number;
        delta: number;
      }> = [];

      (target.items || []).forEach((line, idx) => {
        const before = Math.max(0, Math.round(Number(line.qtyReceived) || 0));
        const after = updatedItems[idx].qtyReceived;
        if (after !== before) {
          changes.push({
            itemId: line.itemId,
            namaBarang: line.namaBarang,
            plu: line.plu,
            barcode: line.barcode,
            beforeQty: before,
            afterQty: after,
            delta: after - before,
          });
        }
      });

      if (changes.length === 0) {
        throw new Error('Belum ada perubahan qty untuk disimpan.');
      }

      const beforeTotalQty = (target.items || []).reduce(
        (sum, l) => sum + Math.max(0, Math.round(Number(l.qtyReceived) || 0)),
        0
      );
      const afterTotalQty = updatedItems.reduce((sum, l) => sum + l.qtyReceived, 0);

      // Optionally sync linked Barang Keluar (OUT) & Dashboard stock OUT totals
      let didSyncOriginOut = false;
      if (payload.syncOriginOut && target.sourceType === 'STORAGE_TOKO') {
        const norm = (v?: string) => (v || '').trim().toUpperCase();
        const linkedOutbounds = outbounds.filter((o) => {
          if (target.linkedOutboundId && o.id === target.linkedOutboundId) return true;
          if (
            target.referenceNo &&
            (o.referenceNo === target.referenceNo || o.transferDocNumber === target.referenceNo)
          ) {
            return true;
          }
          return false;
        });

        const outboundDeltaMap = new Map<string, number>();
        const itemSlotDeltaMap = new Map<string, Map<string, number>>();

        for (const ch of changes) {
          const matchedOut = linkedOutbounds.find((o) => {
            if (ch.itemId && o.itemId === ch.itemId) return true;
            if (norm(ch.plu) && norm(o.plu) === norm(ch.plu)) return true;
            if (norm(ch.barcode) && norm(o.barcode) === norm(ch.barcode)) return true;
            return false;
          });
          if (!matchedOut || !matchedOut.dateSlot) continue;
          didSyncOriginOut = true;
          outboundDeltaMap.set(
            matchedOut.id,
            (outboundDeltaMap.get(matchedOut.id) || 0) + ch.delta
          );
          const slotMap = itemSlotDeltaMap.get(matchedOut.itemId) || new Map<string, number>();
          slotMap.set(
            matchedOut.dateSlot,
            (slotMap.get(matchedOut.dateSlot) || 0) + ch.delta
          );
          itemSlotDeltaMap.set(matchedOut.itemId, slotMap);
        }

        if (didSyncOriginOut) {
          setOutbounds((prev) =>
            prev.map((o) => {
              const delta = outboundDeltaMap.get(o.id);
              if (delta === undefined) return o;
              const nextQty = Math.max(0, Math.round((Number(o.qty) || 0) + delta));
              const corrNote = `[Koreksi ${o.qty}→${nextQty} pcs: ${cleanReason}]`;
              return {
                ...o,
                qty: nextQty,
                notes: o.notes ? `${o.notes} ${corrNote}` : corrNote,
              };
            })
          );

          userMutatedStockRef.current = true;
          pendingStockPushRef.current = true;
          setItems((prev) =>
            prev.map((it) => {
              const slotMap = itemSlotDeltaMap.get(it.id);
              if (!slotMap) return it;
              const nextOut = { ...it.out };
              slotMap.forEach((delta, slot) => {
                const cur = Number(nextOut[slot]) || 0;
                nextOut[slot] = Math.max(0, Math.round(cur + delta));
              });
              return { ...it, out: nextOut, updatedAt: nowIso };
            })
          );
        }
      }

      const historyEntry = {
        id: `bcor-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        correctedAt: nowIso,
        correctedByName: actorName,
        correctedByRole: actorRoleLabel,
        reason: cleanReason,
        beforeTotalQty,
        afterTotalQty,
        syncedOriginOut: didSyncOriginOut || undefined,
        changes: changes.map((c) => ({
          itemId: c.itemId,
          namaBarang: c.namaBarang,
          beforeQty: c.beforeQty,
          afterQty: c.afterQty,
        })),
      };

      setBoothReceipts((prev) =>
        prev.map((r) =>
          r.id === target.id
            ? {
                ...r,
                items: updatedItems,
                totalReceivedQty: afterTotalQty,
                lastCorrectedAt: nowIso,
                correctionHistory: [historyEntry, ...(r.correctionHistory || [])].slice(0, 20),
              }
            : r
        )
      );

      setLocalActivityLogs(
        appendLocalActivityLog({
          category: 'RECEIPT',
          title: `Koreksi Booth ${target.referenceNo} (${beforeTotalQty} → ${afterTotalQty} pcs)`,
          detail: `${target.boothName} · ${changes
            .map((c) => `${c.namaBarang}: ${c.beforeQty}→${c.afterQty}`)
            .join(', ')}${didSyncOriginOut ? ' · OUT Toko ikut disesuaikan' : ''} · Alasan: ${cleanReason}`,
          actorName,
          actorRole: actorRoleLabel,
          refNo: target.referenceNo,
        })
      );

      if (isLegacyStore) {
        void recordBoothCorrectionAuditLog(userProfile, {
          boothId: target.boothId,
          boothName: target.boothName,
          referenceNo: target.referenceNo,
          productId: changes[0].itemId || changes[0].plu || '',
          productName:
            changes.length > 1
              ? `${changes[0].namaBarang} (+${changes.length - 1} SKU)`
              : changes[0].namaBarang,
          deltaQty: afterTotalQty - beforeTotalQty,
          afterQty: afterTotalQty,
          reason: `[Koreksi Booth] ${cleanReason}${didSyncOriginOut ? ' (OUT Toko disesuaikan)' : ''}`,
        }).catch((err) => {
          console.error('Cloud booth correction audit log error:', err);
          setCloudSyncError(
            `Koreksi tersimpan lokal, namun log audit cloud gagal (${formatCloudErrorMessage(err, userProfile.role)}).`
          );
        });
      }

      return { didSyncOriginOut };
    },
    [canCorrectBooth, userProfile, boothReceipts, outbounds, isLegacyStore]
  );

  const handleSaveBoothOpname = useCallback((session: DailyOpnameSession) => {
    setBoothDailyOpnames((prev) => [session, ...prev]);
  }, []);

  const handleDeleteBoothOpname = useCallback(
    (sessionId: string) => {
      const target = boothDailyOpnames.find((s) => s.id === sessionId);
      const label = target
        ? `Hapus arsip Stok Harian Booth ${target.referenceNo} (${target.opnameDate})`
        : 'Hapus arsip Stok Harian Booth';
      requestAuthority(label, () => {
        setBoothDailyOpnames((prev) => prev.filter((s) => s.id !== sessionId));
      });
    },
    [boothDailyOpnames, requestAuthority]
  );

  const scopedBoothAllowedIdSet = useMemo(
    () => (boothScopeIdsForPic !== null ? new Set(boothScopeIdsForPic) : null),
    [boothScopeIdsForPic]
  );

  const visibleBoothReceipts = useMemo(() => {
    if (!scopedBoothAllowedIdSet) return boothReceipts;
    return boothReceipts.filter((r) => scopedBoothAllowedIdSet.has(r.boothId));
  }, [boothReceipts, scopedBoothAllowedIdSet]);

  const visibleBoothOpnames = useMemo(() => {
    if (!scopedBoothAllowedIdSet) return boothDailyOpnames;
    return boothDailyOpnames.filter((s) => Boolean(s.boothId && scopedBoothAllowedIdSet.has(s.boothId)));
  }, [boothDailyOpnames, scopedBoothAllowedIdSet]);

  const visiblePendingOutboundsToBooth = useMemo(() => {
    if (!scopedBoothAllowedIdSet) return pendingOutboundsToBooth;
    return pendingOutboundsToBooth.filter(
      (o) => Boolean(o.targetBoothId && scopedBoothAllowedIdSet.has(o.targetBoothId))
    );
  }, [pendingOutboundsToBooth, scopedBoothAllowedIdSet]);

  const visiblePendingBoothShipments = useMemo(() => {
    if (!scopedBoothAllowedIdSet) return pendingBoothShipments;
    return pendingBoothShipments.filter(
      (s) => Boolean(s.targetBoothId && scopedBoothAllowedIdSet.has(s.targetBoothId))
    );
  }, [pendingBoothShipments, scopedBoothAllowedIdSet]);

  const visiblePendingCloudTransfersToBooth = useMemo(() => {
    if (!scopedBoothAllowedIdSet) return pendingCloudTransfersToBooth;
    return pendingCloudTransfersToBooth.filter((t) => scopedBoothAllowedIdSet.has(t.toLocationId));
  }, [pendingCloudTransfersToBooth, scopedBoothAllowedIdSet]);

  const visibleEventBoothTransfers = useMemo(() => {
    if (!scopedBoothAllowedIdSet) return unifiedEventBoothTransfers;
    return unifiedEventBoothTransfers.filter((t) => scopedBoothAllowedIdSet.has(t.toLocationId));
  }, [unifiedEventBoothTransfers, scopedBoothAllowedIdSet]);

  const visibleEventDailyOpnames = useMemo(() => {
    if (!scopedBoothAllowedIdSet) return eventDailyOpnames;
    return eventDailyOpnames.filter((s) => !s.boothId || scopedBoothAllowedIdSet.has(s.boothId));
  }, [eventDailyOpnames, scopedBoothAllowedIdSet]);

  const waitingBoothReceiptCount =
    visiblePendingOutboundsToBooth.length +
    visiblePendingBoothShipments.length +
    visiblePendingCloudTransfersToBooth.length;

  const pendingUsersBadge = useMemo(() => {
    if (userProfile?.role !== 'SUPER_ADMIN') return undefined;
    const count = cloudUsers.filter((u) => u.role === 'PENDING' || !u.isActive).length;
    return count > 0 ? `${count}` : undefined;
  }, [cloudUsers, userProfile?.role]);

  const waitingEventReceiptCount = useMemo(() => {
    const shipmentWaitingCount = shipments.filter(
      (s) =>
        (s.destinationStorage || 'STORAGE_EVENT') === 'STORAGE_EVENT' &&
        s.status === 'TIBA_TUJUAN'
    ).length;

    const linkedOutboundIds = new Set<string>();
    const shipmentIds = new Set<string>();
    for (const s of shipments) {
      shipmentIds.add(s.id);
      for (const oid of s.outboundIds || []) {
        linkedOutboundIds.add(oid);
      }
    }

    const pendingDirectCount = outbounds.filter(
      (o) =>
        !o.bypassToBooth &&
        !o.eventReceivedAt &&
        (!o.shipmentId || !shipmentIds.has(o.shipmentId)) &&
        !linkedOutboundIds.has(o.id) &&
        (o.destinationStorage || 'STORAGE_EVENT') === 'STORAGE_EVENT' &&
        !o.referenceNo.startsWith('SLS-')
    ).length;

    return shipmentWaitingCount + pendingDirectCount;
  }, [shipments, outbounds]);

  const catalogItemsForReceipt = useMemo(() => {
    const out = items.map((it) => ({
      id: it.id,
      barcode: it.barcode || '',
      plu: it.plu || '',
      namaBarang: it.namaBarang || '',
    }));
    const seen = new Set(out.map((i) => i.id));
    for (const p of cloudProducts) {
      if (!seen.has(p.id)) {
        out.push({
          id: p.id,
          barcode: p.barcode || '',
          plu: p.plu || '',
          namaBarang: p.namaBarang || '',
        });
      }
    }
    return out;
  }, [items, cloudProducts]);

  const navItemsByKey: Record<
    TabKey,
    {
      key: TabKey;
      label: string;
      icon: React.FC<{ className?: string }>;
      meta?: string;
    }
  > = {
    sheet: { key: 'sheet', label: 'Dashboard', icon: LayoutDashboard, meta: `${items.length}` },
    'storage-toko': {
      key: 'storage-toko',
      label: 'Storage Toko',
      icon: Store,
      meta: `${items.length}`,
    },
    'storage-event': {
      key: 'storage-event',
      label: 'Storage Event',
      icon: Boxes,
      meta: waitingEventReceiptCount > 0 ? `${waitingEventReceiptCount} tiba` : undefined,
    },
    'storage-booth': {
      key: 'storage-booth',
      label: 'Storage Booth',
      icon: Warehouse,
      meta:
        waitingBoothReceiptCount > 0
          ? `${waitingBoothReceiptCount} tiba`
          : `${unifiedBooths.length} booth`,
    },
    'file-input': { key: 'file-input', label: 'Barang Masuk', icon: Upload },
    'daily-stock': {
      key: 'daily-stock',
      label: 'Stok Harian',
      icon: ClipboardCheck,
      meta: dailyOpnames.length > 0 ? `${dailyOpnames.length}` : undefined,
    },
    'final-stock': {
      key: 'final-stock',
      label: 'Stok Akhir',
      icon: PackageCheck,
      meta: finalOpnames.length > 0 ? `${finalOpnames.length}` : undefined,
    },
    sales: {
      key: 'sales',
      label: 'Penjualan',
      icon: ShoppingBag,
      meta: salesRecords.length > 0 ? `${salesRecords.length}` : undefined,
    },
    'jastiper-keep': {
      key: 'jastiper-keep',
      label: 'Jastiper',
      icon: BookmarkCheck,
      meta: (() => {
        const activeCount = jastiperKeeps.filter((k) => k.status === 'ACTIVE').length;
        return activeCount > 0 ? `${activeCount} keep` : undefined;
      })(),
    },
    outbound: {
      key: 'outbound',
      label: 'Barang Keluar',
      icon: PackageMinus,
      meta: outbounds.length > 0 ? `${outbounds.length}` : undefined,
    },
    transporter: {
      key: 'transporter',
      label: 'Pengiriman',
      icon: Truck,
      meta: shipments.length > 0 ? `${shipments.length}` : undefined,
    },
    'whitewash-event': {
      key: 'whitewash-event',
      label: 'Pemutihan Event',
      icon: Eraser,
    },
    'activity-log': {
      key: 'activity-log',
      label: 'Log Aktivitas',
      icon: History,
    },
    appearance: {
      key: 'appearance',
      label: 'Tampilan & Lobby',
      icon: Palette,
    },
    'role-mode': {
      key: 'role-mode',
      label: 'Authorized',
      icon: Users,
      meta:
        storeJoinRequests.filter((r) => r.status === 'PENDING').length > 0
          ? String(storeJoinRequests.filter((r) => r.status === 'PENDING').length)
          : undefined,
    },
  };

  const displayedNavOrder = (isReorderingNav ? draftNavOrder : navOrder).filter((key) =>
    isTabAllowedByRole(key)
  );
  const navItems = displayedNavOrder.map((key) => navItemsByKey[key]);
  const isCustomDraftOrder = draftNavOrder.some((k, idx) => k !== DEFAULT_NAV_ORDER[idx]);
  const hasUnsavedNavChanges =
    isReorderingNav && draftNavOrder.some((k, idx) => k !== navOrder[idx]);

  const activeBreadcrumb: Record<TabKey, string> = {
    sheet: 'Dashboard',
    'storage-toko': 'Storage Toko',
    'storage-event': 'Storage Event',
    'storage-booth': 'Storage Booth',
    'file-input': 'Barang Masuk',
    'daily-stock': 'Stok Harian',
    'final-stock': 'Stok Akhir',
    sales: 'Penjualan',
    'jastiper-keep': 'Jastiper',
    outbound: 'Barang Keluar (OUT)',
    transporter: 'Pengiriman',
    'whitewash-event': 'Pemutihan Event',
    'activity-log': 'Log Aktivitas',
    appearance: 'Tampilan',
    'role-mode': 'Authorized',
  };

  const renderAuthorityFooter = (onActionDone?: () => void) => (
    <div className="border-t border-slate-200 bg-slate-50/70 divide-y divide-slate-200">
      {/* Real-Time Account & Role Status */}
      <div className="p-3 space-y-2">
        {firebaseUser && userProfile ? (
          <div className="space-y-1.5">
            <div className="flex items-start justify-between gap-2 px-1">
              <div className="flex items-start gap-2 min-w-0">
                <UserCircle2 className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-slate-900 truncate">
                    {userProfile.displayName}
                  </div>
                  <div className="text-[10px] font-medium text-blue-700 truncate">
                    {roleLabels[userProfile.role]}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onActionDone?.();
                  void handleGoogleSignOut();
                }}
                title="Keluar akun Google"
                className="p-1 text-slate-400 hover:text-red-600 transition-colors shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-1.5">
            <button
              type="button"
              disabled={signingIn}
              onClick={() => {
                onActionDone?.();
                void handleGoogleSignIn();
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-blue-800 bg-white border border-blue-200 rounded-lg hover:bg-blue-50 transition-colors disabled:opacity-50"
            >
              <LogIn className="w-3.5 h-3.5" />
              {signingIn ? 'Masuk...' : 'Login Tim Real-Time'}
            </button>
            {authError && <div className="text-[10px] text-red-600 px-1">{authError}</div>}
          </div>
        )}
      </div>

      {/* Event Module Settings (Admin / Supervisor Only) */}
      {canManageEventSettings && (
        <div className="p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 px-1">
            <span className="text-[11px] font-semibold text-slate-600">Pengaturan Event</span>
            <button
              type="button"
              role="switch"
              aria-checked={showEventSettings}
              aria-label={
                showEventSettings
                  ? 'Sembunyikan Pengaturan Event'
                  : 'Tampilkan Pengaturan Event'
              }
              title={
                showEventSettings
                  ? 'Sembunyikan Pengaturan Event'
                  : 'Tampilkan Pengaturan Event'
              }
              onClick={() => setShowEventSettings((prev) => !prev)}
              className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-slate-400 focus:ring-offset-1 ${
                showEventSettings ? 'bg-slate-900' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-3 w-3 transform rounded-full bg-white shadow-sm transition-transform ${
                  showEventSettings ? 'translate-x-3.5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>
          {showEventSettings && (
            <div className="space-y-1.5 pt-0.5">
              <label className="flex items-center justify-between gap-2 px-1.5 py-1 rounded-md hover:bg-slate-100/80 cursor-pointer select-none">
                <span className="text-[11px] font-medium text-slate-700">Menu Pengiriman</span>
                <input
                  type="checkbox"
                  checked={featureSettings.enableTransporterMenu}
                  onChange={(e) =>
                    setFeatureSettings((prev) => ({
                      ...prev,
                      enableTransporterMenu: e.target.checked,
                    }))
                  }
                  className="w-3.5 h-3.5 rounded border-slate-300 text-slate-900"
                />
              </label>
              <label className="flex items-center justify-between gap-2 px-1.5 py-1 rounded-md hover:bg-slate-100/80 cursor-pointer select-none">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-700">Stok & Fisik Akhir</div>
                  <div className="text-[10px] text-slate-400 leading-tight">
                    {featureSettings.enableFinalStockMenu
                      ? 'Aktif (pasca-event)'
                      : 'Nonaktif saat event'}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={featureSettings.enableFinalStockMenu}
                  onChange={(e) =>
                    setFeatureSettings((prev) => ({
                      ...prev,
                      enableFinalStockMenu: e.target.checked,
                    }))
                  }
                  className="w-3.5 h-3.5 rounded border-slate-300 text-slate-900 shrink-0"
                />
              </label>
              <label className="flex items-center justify-between gap-2 px-1.5 py-1 rounded-md hover:bg-slate-100/80 cursor-pointer select-none">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-700">SOH & Selisih</div>
                  <div className="text-[10px] text-slate-400 leading-tight">
                    {featureSettings.enableSohAndVariance
                      ? 'Aktif (pasca-event)'
                      : 'Nonaktif saat event'}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={featureSettings.enableSohAndVariance}
                  onChange={(e) =>
                    setFeatureSettings((prev) => ({
                      ...prev,
                      enableSohAndVariance: e.target.checked,
                    }))
                  }
                  className="w-3.5 h-3.5 rounded border-slate-300 text-slate-900 shrink-0"
                />
              </label>
            </div>
          )}
        </div>
      )}

      {/* PIN Authority Controls (hidden for Booth/Pending roles) */}
      {canManageEventSettings && (
      <div className="p-3 space-y-2">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-1.5 min-w-0">
            {!pinConfig.enabled ? (
              <ShieldCheck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            ) : isAuthorityUnlocked ? (
              <Unlock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            ) : (
              <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            )}
            <span className="text-[11px] font-medium text-slate-700 truncate">
              {!pinConfig.enabled
                ? 'PIN Nonaktif'
                : isAuthorityUnlocked
                ? 'Akses Ubah Terbuka'
                : 'Mode Terkunci PIN'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {pinConfig.enabled ? (
            isAuthorityUnlocked ? (
              <button
                type="button"
                onClick={() => {
                  setIsAuthorityUnlocked(false);
                  onActionDone?.();
                }}
                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 bg-white border border-amber-300 rounded-lg hover:bg-amber-50 transition-colors whitespace-nowrap"
              >
                <Lock className="w-3 h-3" />
                Kunci
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onActionDone?.();
                  openUnlockPrompt();
                }}
                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap"
              >
                <Unlock className="w-3 h-3" />
                Buka PIN
              </button>
            )
          ) : (
            <button
              type="button"
              onClick={() => {
                onActionDone?.();
                openPinSettings();
              }}
              className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-blue-700 bg-white border border-blue-200 rounded-lg hover:bg-blue-50 transition-colors whitespace-nowrap"
            >
              <ShieldCheck className="w-3 h-3" />
              Aktifkan
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onActionDone?.();
              openPinSettings();
            }}
            className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap"
          >
            Atur PIN
          </button>
        </div>
      </div>
      )}
    </div>
  );

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col items-center justify-center gap-3 px-4">
        <div
          className="text-xl font-bold tracking-tight text-slate-900"
          style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
        >
          {appearanceConfig.brandTitle || 'EventApps'}
        </div>
        <div className="w-5 h-5 border-2 border-slate-300 border-t-slate-900 rounded-full animate-spin" />
        <p className="text-xs text-slate-500">Menyiapkan ruang kerja...</p>
      </div>
    );
  }

  return (
    <div className="app-shell-root min-h-screen bg-slate-50 text-slate-900 flex flex-col overflow-x-clip">
      {/* Required Google Maps Platform Demo Key Quota Warning Banner */}
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      <div className="flex-1 flex min-w-0">
        {/* Desktop Sidebar Navigation (256px) */}
        <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-white border-r border-slate-200">
          <div className="h-16 px-6 flex items-center gap-2.5 border-b border-slate-200">
            {appearanceConfig.brandBadgeText && (
              <span className="w-8 h-8 rounded-lg app-accent-active flex items-center justify-center text-xs font-bold shrink-0">
                {appearanceConfig.brandBadgeText}
              </span>
            )}
            <div className="min-w-0 flex flex-col justify-center">
              <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap leading-tight truncate">
                {appearanceConfig.brandTitle || 'EventApps'}
              </span>
              {appearanceConfig.brandSubtitle && (
                <span className="text-[10px] text-slate-500 truncate leading-tight">
                  {appearanceConfig.brandSubtitle}
                </span>
              )}
            </div>
          </div>

          <nav className="flex-1 px-3 py-3 space-y-1 overflow-y-auto">
            <div className="flex items-center justify-between px-2 pb-1.5 text-[11px]">
              <span className="font-medium text-slate-400">Navigasi</span>
              {canAccessRoleMode && (
                !isReorderingNav ? (
                  <button
                    type="button"
                    onClick={startReorderingNav}
                    className="inline-flex items-center gap-1 font-medium text-slate-500 hover:text-slate-900 transition-colors whitespace-nowrap"
                  >
                    <ArrowUpDown className="w-3 h-3" />
                    Atur Urutan
                  </button>
                ) : (
                  <span className="font-medium text-blue-700 whitespace-nowrap">
                    {hasUnsavedNavChanges ? 'Belum disimpan' : 'Mode Atur'}
                  </span>
                )
              )}
            </div>

            {canAccessRoleMode && isReorderingNav && (
              <div className="mb-2 p-2 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                <p className="text-[11px] text-slate-600 leading-snug">
                  Geser atau tekan panah, lalu klik <strong>Simpan</strong> agar urutan tersimpan
                  permanen.
                </p>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={saveNavOrderPermanently}
                    className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    <Save className="w-3 h-3" />
                    Simpan
                  </button>
                  <button
                    type="button"
                    onClick={cancelReorderingNav}
                    className="px-2 py-1.5 text-[11px] font-medium text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-100 whitespace-nowrap"
                  >
                    Batal
                  </button>
                  {isCustomDraftOrder && (
                    <button
                      type="button"
                      onClick={resetDraftNavOrder}
                      title="Kembalikan urutan awal"
                      className="p-1.5 text-slate-500 bg-white border border-slate-300 rounded-md hover:text-slate-900"
                    >
                      <RotateCcw className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {canAccessRoleMode && navSavedNotice && !isReorderingNav && (
              <div className="mb-2 px-2.5 py-1.5 bg-emerald-50 border border-emerald-200 rounded-lg text-[11px] text-emerald-800 flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>{navSavedNotice}</span>
              </div>
            )}

            {navItems.map((item, idx) => {
              const Icon = item.icon;
              const active = activeTab === item.key;
              const isFirst = idx === 0;
              const isLast = idx === navItems.length - 1;
              return (
                <div
                  key={item.key}
                  draggable={canAccessRoleMode}
                  onDragStart={() => {
                    if (!canAccessRoleMode) return;
                    if (!isReorderingNav) {
                      setDraftNavOrder([...navOrder]);
                      setIsReorderingNav(true);
                    }
                    setDraggingTab(item.key);
                  }}
                  onDragOver={(e) => {
                    if (canAccessRoleMode) e.preventDefault();
                  }}
                  onDrop={() => {
                    if (!canAccessRoleMode) return;
                    if (draggingTab) reorderNavByDrag(draggingTab, item.key);
                    setDraggingTab(null);
                  }}
                  onDragEnd={() => setDraggingTab(null)}
                  className={`group flex items-center gap-1 rounded-lg transition-colors ${
                    draggingTab === item.key ? 'opacity-50' : ''
                  } ${
                    active
                      ? 'app-accent-active text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveTab(item.key)}
                    className="flex-1 min-w-0 flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm font-medium whitespace-nowrap text-left"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {!isReorderingNav && item.meta && (
                      <span
                        className={`text-xs font-mono tabular-nums ${
                          canAccessRoleMode ? 'group-hover:hidden ' : ''
                        }${active ? 'text-slate-300' : 'text-slate-400'}`}
                      >
                        {item.meta}
                      </span>
                    )}
                  </button>

                  {canAccessRoleMode && (
                    <div
                      className={`items-center gap-0.5 pr-1.5 shrink-0 ${
                        isReorderingNav ? 'flex' : 'hidden group-hover:flex'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={isFirst}
                        onClick={(e) => {
                          e.stopPropagation();
                          moveNavItem(item.key, 'up');
                        }}
                        title="Pindah ke atas"
                        aria-label={`Pindah ${item.label} ke atas`}
                        className={`p-1 rounded transition-colors disabled:opacity-25 ${
                          active
                            ? 'text-slate-200 hover:bg-slate-800 hover:text-white'
                            : 'text-slate-400 hover:bg-slate-200 hover:text-slate-900'
                        }`}
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={isLast}
                        onClick={(e) => {
                          e.stopPropagation();
                          moveNavItem(item.key, 'down');
                        }}
                        title="Pindah ke bawah"
                        aria-label={`Pindah ${item.label} ke bawah`}
                        className={`p-1 rounded transition-colors disabled:opacity-25 ${
                          active
                            ? 'text-slate-200 hover:bg-slate-800 hover:text-white'
                            : 'text-slate-400 hover:bg-slate-200 hover:text-slate-900'
                        }`}
                      >
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          {/* PIN Authority Sidebar Footer */}
          {renderAuthorityFooter()}
        </aside>

        {/* Mobile Slide-Over Navigation */}
        {mobileNavOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-slate-900/40"
              onClick={() => setMobileNavOpen(false)}
            />
            <div className="relative w-72 max-w-[85vw] bg-white h-full flex flex-col border-r border-slate-200 z-10">
              <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
                <span className="text-lg font-bold tracking-tight text-slate-900 truncate">
                  {appearanceConfig.brandTitle || 'EventApps'}
                </span>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  className="p-1.5 text-slate-500 hover:text-slate-800"
                  aria-label="Tutup menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
                <div className="flex items-center justify-between px-2 pb-1.5 text-[11px]">
                  <span className="font-medium text-slate-400">Navigasi</span>
                  {canAccessRoleMode && (
                    !isReorderingNav ? (
                      <button
                        type="button"
                        onClick={startReorderingNav}
                        className="inline-flex items-center gap-1 font-medium text-slate-500"
                      >
                        <ArrowUpDown className="w-3 h-3" />
                        Atur Urutan
                      </button>
                    ) : (
                      <span className="font-medium text-blue-700">
                        {hasUnsavedNavChanges ? 'Belum disimpan' : 'Mode Atur'}
                      </span>
                    )
                  )}
                </div>

                {canAccessRoleMode && isReorderingNav && (
                  <div className="mb-2 p-2 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={saveNavOrderPermanently}
                        className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-white bg-slate-900 rounded-md"
                      >
                        <Save className="w-3 h-3" />
                        Simpan Permanen
                      </button>
                      <button
                        type="button"
                        onClick={cancelReorderingNav}
                        className="px-2 py-1.5 text-[11px] font-medium text-slate-600 bg-white border border-slate-300 rounded-md"
                      >
                        Batal
                      </button>
                      {isCustomDraftOrder && (
                        <button
                          type="button"
                          onClick={resetDraftNavOrder}
                          aria-label="Reset urutan awal"
                          className="p-1.5 text-slate-500 bg-white border border-slate-300 rounded-md"
                        >
                          <RotateCcw className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {canAccessRoleMode && navSavedNotice && !isReorderingNav && (
                  <div className="mb-2 px-2.5 py-1.5 bg-emerald-50 border border-emerald-200 rounded-lg text-[11px] text-emerald-800 flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>{navSavedNotice}</span>
                  </div>
                )}

                {navItems.map((item, idx) => {
                  const Icon = item.icon;
                  const active = activeTab === item.key;
                  const isFirst = idx === 0;
                  const isLast = idx === navItems.length - 1;
                  return (
                    <div
                      key={item.key}
                      className={`flex items-center gap-1 rounded-lg transition-colors ${
                        active
                          ? 'app-accent-active text-white'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab(item.key);
                          setMobileNavOpen(false);
                        }}
                        className="flex-1 min-w-0 flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm font-medium text-left"
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon className="w-4 h-4 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {!isReorderingNav && item.meta && (
                          <span className="text-xs font-mono tabular-nums opacity-75">
                            {item.meta}
                          </span>
                        )}
                      </button>

                      {canAccessRoleMode && isReorderingNav && (
                        <div className="flex items-center gap-0.5 pr-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={isFirst}
                            onClick={() => moveNavItem(item.key, 'up')}
                            aria-label={`Pindah ${item.label} ke atas`}
                            className={`p-1.5 rounded disabled:opacity-25 ${
                              active
                                ? 'text-white hover:bg-slate-800'
                                : 'text-slate-500 hover:bg-slate-200'
                            }`}
                          >
                            <ChevronUp className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={isLast}
                            onClick={() => moveNavItem(item.key, 'down')}
                            aria-label={`Pindah ${item.label} ke bawah`}
                            className={`p-1.5 rounded disabled:opacity-25 ${
                              active
                                ? 'text-white hover:bg-slate-800'
                                : 'text-slate-500 hover:bg-slate-200'
                            }`}
                          >
                            <ChevronDown className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </nav>

              {renderAuthorityFooter(() => setMobileNavOpen(false))}
            </div>
          </div>
        )}

        {/* Main Workspace Area */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Clean Top Bar Contract: Breadcrumb on left, 1 primary action on right */}
          <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-6 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900"
                aria-label="Buka navigasi"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="flex items-center gap-2 text-sm min-w-0">
                <span className="text-slate-400 hidden sm:inline whitespace-nowrap">
                  Operasional Gudang
                </span>
                <span className="text-slate-300 hidden sm:inline">/</span>
                <h1 className="font-semibold text-slate-900 truncate">
                  {activeBreadcrumb[activeTab]}
                </h1>
              </div>
            </div>

            <div className="shrink-0">
              {isPendingRole ? null : isTransporterOnlyRole ? (
                <button
                  type="button"
                  onClick={() => setActiveTab('transporter')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <Truck className="w-3.5 h-3.5" />
                  Pengiriman
                </button>
              ) : isBoothOnlyRole ? (
                <button
                  type="button"
                  onClick={() => setActiveTab('storage-booth')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <Store className="w-3.5 h-3.5" />
                  {unifiedBooths.length === 1 ? unifiedBooths[0].name : 'Storage Booth'}
                </button>
              ) : activeTab === 'file-input' && isTabAllowedByRole('sheet') ? (
                <button
                  type="button"
                  onClick={() => setActiveTab('sheet')}
                  className="px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  Lihat Dashboard
                </button>
              ) : isTabAllowedByRole('file-input') ? (
                <button
                  type="button"
                  onClick={() => setActiveTab('file-input')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Barang Masuk
                </button>
              ) : null}
            </div>
          </header>

          {/* Admin Live Role Preview Banner */}
          {activePreviewRole && (
            <div className="bg-blue-700 text-white px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <Eye className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  Mode Pratinjau Role aktif: <strong>{roleLabels[activePreviewRole]}</strong>
                  {activePreviewRole === 'STAFF_BOOTH' && activePreviewBoothId && (
                    <>
                      {' '}
                      · Booth:{' '}
                      <strong>
                        {allMergedBooths.find((b) => b.id === activePreviewBoothId)?.name ||
                          activePreviewBoothId}
                      </strong>
                    </>
                  )}
                </span>
                {activePreviewRole === 'STAFF_BOOTH' && allMergedBooths.length > 1 && (
                  <select
                    value={activePreviewBoothId || ''}
                    onChange={(e) => setPreviewBoothId(e.target.value || null)}
                    aria-label="Ganti Booth Pratinjau"
                    className="px-2 py-1 text-[11px] bg-blue-800 text-white border border-blue-500 rounded-md focus:outline-none"
                  >
                    {allMergedBooths.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.code})
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setPreviewRole(null);
                  setPreviewBoothId(null);
                }}
                className="px-2.5 py-1 text-[11px] font-semibold bg-white text-blue-800 rounded-md hover:bg-blue-50 shrink-0 whitespace-nowrap"
              >
                Kembali ke Admin
              </button>
            </div>
          )}

          {/* Main Scrollable Content */}
          <main className="flex-1 min-w-0 p-3 sm:p-6 lg:p-8 pb-28 lg:pb-10 max-w-[1600px] w-full mx-auto">
            {/* Active Store Context Bar (equal stores, no primary label) */}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-sm">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: activeStore.accentColor }}
                />
                <div className="min-w-0 flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-semibold text-slate-900 truncate">
                    {activeStore.name}
                  </span>
                  <span className="text-[11px] font-mono font-semibold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                    {activeStore.code}
                  </span>
                  {activeStore.city && (
                    <span className="text-xs text-slate-500 truncate">{activeStore.city}</span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {isAdminAccount && accessibleStores.length > 1 && (
                  <select
                    aria-label="Pindah cepat ke toko lain"
                    value={activeStore.id}
                    onChange={(e) => {
                      const next = accessibleStores.find((s) => s.id === e.target.value);
                      if (next && next.id !== activeStore.id) onSwitchStore(next);
                    }}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {accessibleStores.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.code})
                      </option>
                    ))}
                  </select>
                )}
                {isAdminAccount && (
                  <button
                    type="button"
                    onClick={onOpenAdminHub}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors"
                  >
                    <Store className="w-3.5 h-3.5" />
                    <span>Menu</span>
                    {pendingJoinCount > 0 && (
                      <span className="ml-0.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold text-white bg-amber-600 rounded">
                        {pendingJoinCount}
                      </span>
                    )}
                  </button>
                )}
              </div>
            </div>
            {cloudSyncWarning && (
              <div
                role="alert"
                className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                  <span>{cloudSyncWarning}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {stockSyncFailedRef.current && userProfile && (
                    <button
                      type="button"
                      onClick={() => {
                        stockSyncFailedRef.current = false;
                        pendingStockReplaceRef.current = true;
                        userMutatedStockRef.current = true;
                        pendingStockPushRef.current = true;
                        setCloudSyncWarning(null);
                        setItems((prev) => [...prev]);
                      }}
                      className="px-2.5 py-1 rounded-md bg-amber-900 text-white font-semibold hover:bg-amber-800 transition-colors"
                    >
                      Sinkron Ulang
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setCloudSyncWarning(null)}
                    className="shrink-0 font-semibold text-amber-800 hover:text-amber-950"
                  >
                    Tutup
                  </button>
                </div>
              </div>
            )}
            {whitewashSyncNotice && (
              <div className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900">
                <div className="flex items-center gap-2">
                  <Eraser className="w-4 h-4 shrink-0 text-blue-600" />
                  <span>{whitewashSyncNotice}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setWhitewashSyncNotice(null)}
                  className="shrink-0 font-semibold text-blue-700 hover:text-blue-900"
                >
                  Tutup
                </button>
              </div>
            )}
            {cloudSyncError && (
              <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
                  <span className="break-words min-w-0">{cloudSyncError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setCloudSyncError(null)}
                  className="shrink-0 font-semibold text-red-700 hover:text-red-900"
                >
                  Tutup
                </button>
              </div>
            )}
            {activeTab === 'sheet' &&
              stockCloudReady &&
              isCentralRole(userProfile?.role) &&
              items.length === 0 &&
              cloudProducts.some((p) => p.isActive !== false) && (
                <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                    <span>
                      Ditemukan{' '}
                      <strong>
                        {cloudProducts.filter((p) => p.isActive !== false).length} barang
                      </strong>{' '}
                      di katalog Storage Event/Booth yang belum tampil di Dashboard. Tarik sekarang agar tampil seragam di semua perangkat.
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={isSyncingCatalog}
                    onClick={() => void handleSyncFromCloudCatalog()}
                    className="shrink-0 min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 disabled:opacity-60 rounded-lg transition-colors"
                  >
                    {isSyncingCatalog ? 'Menarik...' : 'Tarik ke Dashboard'}
                  </button>
                </div>
              )}
            <React.Suspense
              fallback={
                <div className="min-h-[260px] flex flex-col items-center justify-center gap-2.5 text-slate-500">
                  <div className="w-5 h-5 border-2 border-slate-300 border-t-slate-900 rounded-full animate-spin" />
                  <p className="text-xs">Memuat panel...</p>
                </div>
              }
            >
            {activeTab === 'sheet' && isTabAllowedByRole('sheet') && (
              <StockCardTable
                items={items}
                computedItems={computedItems}
                dateConfig={dateConfig}
                isEditLocked={isEditLocked}
                sohEnabled={featureSettings.enableSohAndVariance}
                finalStockEnabled={featureSettings.enableFinalStockMenu}
                canCustomizeTable={Boolean(firebaseUser && isLobbyOwnerEmail(firebaseUser.email))}
                tableStyleConfig={tableStyleConfig}
                onSaveTableStyleConfig={onSaveTableStyleConfig}
                onRequestUnlock={openUnlockPrompt}
                onUpdateItem={handleUpdateItem}
                onDeleteItem={handleDeleteItem}
                onAddManualItem={handleAddManualItem}
                onImportData={handleImportData}
                onResetToTemplate={handleResetToTemplate}
                onApplyEventSchedule={handleApplyEventSchedule}
                onAddDateColumn={handleAddDateColumn}
                onRenameDateColumn={handleRenameDateColumn}
                onRemoveDateColumn={handleRemoveDateColumn}
                onOpenAiInput={() => setActiveTab('file-input')}
                onQuickOutbound={(itemId) => {
                  setOutboundPreselectId(itemId);
                  setActiveTab('outbound');
                }}
              />
            )}

            {activeTab === 'storage-toko' && isTabAllowedByRole('storage-toko') && (
              <StorageTokoPanel
                items={items}
                computedItems={computedItems}
                dateConfig={dateConfig}
                isEditLocked={isEditLocked}
                onRequestUnlock={openUnlockPrompt}
                onUpdateItem={handleUpdateItem}
                onAddManualItem={handleAddManualItem}
                onImportData={handleImportData}
                onOpenDashboard={
                  isTabAllowedByRole('sheet') ? () => setActiveTab('sheet') : undefined
                }
              />
            )}

            {activeTab === 'storage-event' && isTabAllowedByRole('storage-event') && (
              <StorageEventPanel
                items={items}
                cloudProducts={cloudProducts}
                shipments={shipments}
                outbounds={outbounds}
                opnameSessions={visibleEventDailyOpnames}
                boothReceipts={visibleBoothReceipts}
                booths={unifiedBooths}
                eventToBoothTransfers={visibleEventBoothTransfers}
                shippingEnabled={featureSettings.enableTransporterMenu}
                canConfirmEventReceipt={canConfirmEventReceipt}
                canSendToBooth={canConfirmEventReceipt}
                isBoothScoped={isScopedEventRole}
                defaultPicName={userProfile?.displayName || ''}
                onConfirmEventReceipt={handleConfirmShipmentEventReceipt}
                onConfirmDirectOutboundReceipt={handleConfirmDirectOutboundReceipt}
                onDispatchEventToBooth={handleDispatchEventToBooth}
                onCancelEventToBoothTransfer={handleCancelEventToBoothTransfer}
                onSaveOpnameSession={handleSaveEventDailyOpname}
                onDeleteOpnameSession={handleDeleteEventDailyOpname}
                onOpenStorageToko={
                  isTabAllowedByRole('storage-toko')
                    ? () => setActiveTab('storage-toko')
                    : undefined
                }
                onOpenStorageBooth={
                  isTabAllowedByRole('storage-booth')
                    ? (boothId?: string) => {
                        if (boothId) setSelectedBoothId(boothId);
                        setActiveTab('storage-booth');
                      }
                    : undefined
                }
                onOpenTransporter={
                  isTabAllowedByRole('transporter')
                    ? () => setActiveTab('transporter')
                    : undefined
                }
                onOpenOutbound={
                  isTabAllowedByRole('outbound')
                    ? () => setActiveTab('outbound')
                    : undefined
                }
              />
            )}

            {activeTab === 'storage-booth' && isTabAllowedByRole('storage-booth') && (
              <StorageBoothPanel
                items={items}
                computedItems={computedItems}
                cloudProducts={cloudProducts}
                booths={unifiedBooths}
                activeBoothId={selectedBoothId}
                onSelectBooth={setSelectedBoothId}
                canManageBooths={canManageEventSettings}
                canManageBoothSkus={canManageBoothSkus}
                isBoothRestrictedView={isBoothOnlyRole || isScopedEventRole}
                onAddBooth={handleAddBooth}
                onAddMultipleBooths={handleAddMultipleBooths}
                onUpdateBooth={handleUpdateBooth}
                onUpdateBoothSkus={handleUpdateBoothSkus}
                onDeleteBooth={handleDeleteBooth}
                canSyncLocalBoothsToCloud={canUseCloudBoothAdmin && !hasCloudBooths && localBooths.length > 0}
                onSyncLocalBoothsToCloud={handleSyncBoothsToCloud}
                receipts={visibleBoothReceipts}
                opnameSessions={visibleBoothOpnames}
                salesRecords={salesRecords}
                pendingOutboundsToBooth={visiblePendingOutboundsToBooth}
                pendingBoothShipments={visiblePendingBoothShipments}
                pendingCloudTransfers={visiblePendingCloudTransfersToBooth}
                eventRemainingByItemId={eventRemainingByItemId}
                defaultPicName={userProfile?.displayName || ''}
                canConfirmBoothReceipt={canConfirmBoothReceipt}
                onRecordDirectBoothReceipt={handleRecordDirectBoothReceipt}
                onConfirmPendingOutboundBooth={handleConfirmPendingOutboundBooth}
                onConfirmPendingShipmentBooth={handleConfirmPendingShipmentBooth}
                onConfirmCloudTransferBooth={handleConfirmCloudTransferBooth}
                onDeleteBoothReceipt={handleDeleteBoothReceipt}
                canCorrectBooth={canCorrectBooth}
                outbounds={outbounds}
                onCorrectBoothReceipt={handleCorrectBoothReceipt}
                onSaveBoothOpname={handleSaveBoothOpname}
                onDeleteBoothOpname={handleDeleteBoothOpname}
                onOpenDashboard={
                  isTabAllowedByRole('sheet')
                    ? () => setActiveTab('sheet')
                    : undefined
                }
                onOpenStorageToko={
                  isTabAllowedByRole('storage-toko')
                    ? () => setActiveTab('storage-toko')
                    : undefined
                }
                onOpenStorageEvent={
                  isTabAllowedByRole('storage-event')
                    ? () => setActiveTab('storage-event')
                    : undefined
                }
                onOpenSales={
                  isTabAllowedByRole('sales')
                    ? () => setActiveTab('sales')
                    : undefined
                }
              />
            )}

            {activeTab === 'role-mode' && canAccessStoreAuthorized && userProfile && (
              <StoreAuthorizedPanel
                activeStore={activeStore}
                currentUser={userProfile}
                allUsers={storeTeamUsers}
                joinRequests={storeJoinRequests}
                allBooths={allMergedBooths}
                roleLabels={roleLabels}
                storeDocExists={storeDocExists}
              />
            )}

            {isPendingRole && (
              <RoleModePanel
                authReady={authReady}
                isSignedIn={Boolean(firebaseUser)}
                signingIn={signingIn}
                userProfile={userProfile}
                onSignIn={() => void handleGoogleSignIn()}
                onSignOut={() => void handleGoogleSignOut()}
                locations={cloudLocations}
                allBooths={allMergedBooths}
                allUsers={cloudUsers}
                roleModeEnabled={featureSettings.enableRoleMode}
                onToggleRoleMode={() => {}}
                roleConfigs={roleConfigs}
                previewRole={null}
                onChangePreviewRole={() => {}}
                eventName={dateConfig.eventName || 'Event Aktif'}
              />
            )}

            {activeTab === 'file-input' && isTabAllowedByRole('file-input') && (
              <CsvExcelInputPanel
                items={items}
                computedItems={computedItems}
                dateConfig={dateConfig}
                requestAuthority={requestAuthority}
                onCommitStructuredImport={handleCommitStructuredImport}
                onApplyAiEntries={handleApplyAiEntries}
                onResetToTemplate={handleResetToTemplate}
                onNavigateToSheet={() => setActiveTab('sheet')}
              />
            )}

            {activeTab === 'daily-stock' && isTabAllowedByRole('daily-stock') && (
              <DailyStockPanel
                key="daily-stock"
                mode="daily"
                computedItems={computedItems}
                sessions={dailyOpnames}
                sohEnabled={featureSettings.enableSohAndVariance}
                onSaveSession={handleSaveDailyOpname}
                onDeleteSession={handleDeleteDailyOpname}
                onResyncSession={handleResyncDailyOpname}
                onNavigateToDashboard={() => setActiveTab('sheet')}
              />
            )}

            {activeTab === 'final-stock' &&
              featureSettings.enableFinalStockMenu &&
              isTabAllowedByRole('final-stock') && (
                <DailyStockPanel
                  key="final-stock"
                  mode="final"
                  computedItems={computedItems}
                  sessions={finalOpnames}
                  sohEnabled={featureSettings.enableSohAndVariance}
                  onSaveSession={handleSaveFinalOpname}
                  onDeleteSession={handleDeleteFinalOpname}
                  onResyncSession={handleResyncFinalOpname}
                  onNavigateToDashboard={() => setActiveTab('sheet')}
                />
              )}

            {activeTab === 'sales' && isTabAllowedByRole('sales') && (
              <SalesPanel
                computedItems={computedItems}
                dateConfig={dateConfig}
                salesRecords={salesRecords}
                onRecordSale={handleRecordSale}
                onRecordBulkSales={handleRecordBulkSales}
                onDeleteSale={handleDeleteSale}
              />
            )}

            {activeTab === 'jastiper-keep' && isTabAllowedByRole('jastiper-keep') && (
              <JastiperKeepPanel
                computedItems={computedItems}
                dateConfig={dateConfig}
                keeps={jastiperKeeps}
                onCreateKeep={handleCreateJastiperKeep}
                onConvertKeepToSale={handleConvertJastiperKeepToSale}
                onCancelKeep={handleCancelJastiperKeep}
                onDeleteKeep={handleDeleteJastiperKeep}
                onOpenSales={
                  isTabAllowedByRole('sales') ? () => setActiveTab('sales') : undefined
                }
              />
            )}

            {activeTab === 'outbound' && isTabAllowedByRole('outbound') && (
              <OutboundPanel
                computedItems={computedItems}
                dateConfig={dateConfig}
                outbounds={outbounds}
                shipments={shipments}
                booths={boothsForOutbound}
                isCloudSignedIn={Boolean(
                  firebaseUser && userProfile && userProfile.isActive && userProfile.role !== 'PENDING',
                )}
                preselectedItemId={outboundPreselectId}
                shippingEnabled={featureSettings.enableTransporterMenu}
                onRecordOutbound={handleRecordOutbound}
                onRecordBulkOutbound={handleRecordBulkOutbound}
                onDispatchCourier={(outbound) => {
                  if (!featureSettings.enableTransporterMenu) return;
                  setDraftCourierOutbound(outbound);
                  setActiveTab('transporter');
                }}
                onOpenStorageEvent={
                  isTabAllowedByRole('storage-event')
                    ? () => setActiveTab('storage-event')
                    : undefined
                }
              />
            )}

            {activeTab === 'transporter' && isTabAllowedByRole('transporter') && (
                <TransporterPanel
                  shipments={shipments}
                  outbounds={outbounds}
                  booths={unifiedBooths}
                  eventName={dateConfig.eventName}
                  draftOutbound={draftCourierOutbound}
                  canConfirmEventReceipt={canConfirmEventReceipt}
                  canConfirmBoothReceipt={canConfirmBoothReceipt}
                  defaultPicName={userProfile?.displayName || ''}
                  catalogItems={catalogItemsForReceipt}
                  onClearDraftOutbound={() => setDraftCourierOutbound(null)}
                  onCreateShipment={handleCreateShipment}
                  onUpdateShipment={handleUpdateShipment}
                  onAutoAdvanceShipment={handleAutoAdvanceShipment}
                  onRequestKmPin={requestStrictPinAuthority}
                  onOpenPinSettings={canManageEventSettings ? openPinSettings : undefined}
                  onConfirmEventReceipt={handleConfirmShipmentEventReceipt}
                  onConfirmBoothReceipt={handleConfirmPendingShipmentBooth}
                  onDeleteShipment={handleDeleteShipment}
                  onSavePodPhoto={async (sh, pod) => {
                    setShipments((prev) =>
                      prev.map((item) =>
                        item.id === sh.id
                          ? {
                              ...item,
                              podPhotoDataUrl: pod.dataUrl || undefined,
                              podPhotoCaption: pod.dataUrl ? pod.caption : undefined,
                              podPhotoTakenAt: pod.dataUrl ? pod.takenAt : undefined,
                              podPhotoTakenBy: pod.dataUrl ? pod.takenBy : undefined,
                            }
                          : item
                      )
                    );
                    if (isLegacyStore && userProfile && userProfile.isActive && userProfile.role !== 'PENDING') {
                      await updateCloudCourierShipmentPodPhoto(sh.id, pod);
                    }
                    setLocalActivityLogs(
                      appendLocalActivityLog({
                        category: 'POD_PHOTO',
                        title: pod.dataUrl
                          ? `Foto bukti serah terima disimpan (${sh.resi})`
                          : `Foto bukti serah terima dihapus (${sh.resi})`,
                        detail: pod.caption || sh.destination.name,
                        actorName: pod.takenBy || userProfile?.displayName || 'Petugas',
                        actorRole: userProfile?.role || effectiveRole || 'ADMIN',
                        refNo: sh.resi,
                      })
                    );
                  }}
                />
              )}

            {activeTab === 'whitewash-event' && isTabAllowedByRole('whitewash-event') && (
              <EventWhitewashPanel
                dateConfig={dateConfig}
                items={items}
                salesRecords={salesRecords}
                outbounds={outbounds}
                shipments={shipments}
                dailyOpnames={dailyOpnames}
                finalOpnames={finalOpnames}
                eventDailyOpnames={eventDailyOpnames}
                boothDailyOpnames={boothDailyOpnames}
                boothReceipts={boothReceipts}
                eventBoothTransfers={unifiedEventBoothTransfers}
                booths={unifiedBooths}
                archivedEvents={eventArchives}
                onDeleteArchivedEvent={(id) =>
                  setEventArchives((prev) => prev.filter((ev) => ev.id !== id))
                }
                onExecuteWhitewash={async (opts: EventWhitewashOptions) => {
                  const nowIso = new Date().toISOString();
                  const nextVersion = Date.now();
                  if (opts.archiveEventSummary) {
                    const archiveEntry: EventArchiveEntry = {
                      id: `arch-${nextVersion}`,
                      eventName: dateConfig.eventName || activeStore.name || 'Event',
                      periodLabel:
                        (dateConfig.fisikDates || []).length > 0
                          ? `${(dateConfig.fisikDates || [])[0]} — ${
                              (dateConfig.fisikDates || [])[(dateConfig.fisikDates || []).length - 1]
                            }`
                          : '',
                      archivedAt: nowIso,
                      totalSkus: items.length,
                      totalSalesRecords: salesRecords.length,
                      totalSalesQty: salesRecords.reduce((s, r) => s + (Number(r.qty) || 0), 0),
                      totalSalesAmount: salesRecords.reduce(
                        (s, r) => s + (Number(r.totalAmount) || 0),
                        0
                      ),
                      totalOutbounds: outbounds.length,
                      totalOutboundQty: outbounds.reduce((s, o) => s + (Number(o.qty) || 0), 0),
                      totalShipments: shipments.length,
                      totalBooths: unifiedBooths.length,
                      totalOpnames:
                        dailyOpnames.length +
                        finalOpnames.length +
                        eventDailyOpnames.length +
                        boothDailyOpnames.length,
                      totalBoothReceipts: boothReceipts.length,
                    };
                    setEventArchives((prev) => [archiveEntry, ...prev].slice(0, 30));
                  }
                  const touchesStock =
                    opts.deleteAllSkus || opts.resetItemMovements || opts.zeroDcAwal;
                  const opsTypesToPurge: OpsRecordType[] = [];
                  if (opts.clearSales) opsTypesToPurge.push('SALE');
                  if (opts.clearOutbounds) opsTypesToPurge.push('OUTBOUND');
                  if (opts.clearSales && opts.clearOutbounds) {
                    opsTypesToPurge.push('JASTIPER_KEEP');
                  }
                  if (opts.clearDailyAndFinalOpnames) {
                    opsTypesToPurge.push(
                      'DAILY_OPNAME',
                      'FINAL_OPNAME',
                      'EVENT_OPNAME',
                      'BOOTH_OPNAME'
                    );
                  }
                  if (opts.clearEventAndBoothTransfers) {
                    opsTypesToPurge.push('BOOTH_RECEIPT');
                  }

                  // Mark version locally before writing cloud meta so the echo snapshot doesn't show a remote notice
                  appliedWhitewashVersionRef.current = nextVersion;
                  setWhitewashVersion(nextVersion);

                  if (touchesStock) {
                    isWhitewashingStockRef.current = true;
                    pendingStockReplaceRef.current = true;
                  }
                  if (opsTypesToPurge.length > 0) {
                    isWhitewashingOpsRef.current = true;
                  }

                  try {
                    applyWhitewashLocally(opts, nowIso, { skipStockPush: true });

                    const noteParts: string[] = [];
                    const canCentralWipe = Boolean(
                      isLegacyStore &&
                        userProfile &&
                        userProfile.isActive &&
                        isCentralRole(userProfile.role)
                    );

                    if (canCentralWipe && userProfile) {
                      if (opts.deleteAllSkus) {
                        const deletedStockIds = await purgeOtherStockRecords(userProfile, []);
                        cloudStockHashesRef.current = new Map();
                        prevItemsSnapshotRef.current = new Map();
                        cloudStockHasDataRef.current = false;
                        pendingStockDeletesRef.current.clear();
                        pendingFullReplaceKeepIdsRef.current = null;
                        noteParts.push(`${deletedStockIds.length} SKU Dashboard dihapus`);
                      } else if (opts.resetItemMovements || opts.zeroDcAwal) {
                        const resetCount = await resetCloudStockRecords(userProfile, {
                          resetItemMovements: opts.resetItemMovements,
                          zeroDcAwal: opts.zeroDcAwal,
                        });
                        const nextSnap = new Map<string, StockItem>();
                        const nextHashes = new Map<string, string>();
                        for (const it of itemsLatestRef.current) {
                          nextSnap.set(it.id, it);
                          nextHashes.set(toCloudSafeId(it.id, 'sku'), hashStockItem(it));
                        }
                        prevItemsSnapshotRef.current = nextSnap;
                        cloudStockHashesRef.current = nextHashes;
                        noteParts.push(`${resetCount} SKU dinolkan`);
                      }

                      if (opsTypesToPurge.length > 0) {
                        const deletedOpsIds = await purgeOpsRecordsByTypes(
                          userProfile,
                          opsTypesToPurge
                        );
                        if (deletedOpsIds.length > 0) {
                          const nextOpsHashes = new Map(cloudOpsHashesRef.current);
                          for (const delId of deletedOpsIds) {
                            nextOpsHashes.delete(delId);
                          }
                          cloudOpsHashesRef.current = nextOpsHashes;
                        }
                        noteParts.push(`${deletedOpsIds.length} catatan transaksi dihapus`);
                      }
                    }

                    let cloudNote = '';
                    if (isLegacyStore && userProfile?.role === 'SUPER_ADMIN') {
                      const cloudRes = await whitewashCloudEventData(userProfile, {
                        clearShipments: opts.clearShipments,
                        clearEventAndBoothTransfers: opts.clearEventAndBoothTransfers,
                        zeroTokoBalances: opts.zeroDcAwal || opts.deleteAllSkus,
                        clearBooths: opts.clearBoothsAndSkuMap,
                        deactivateAllProducts: opts.deleteAllSkus,
                        newEventName: opts.applyNewEventSchedule
                          ? opts.newEventName.trim()
                          : undefined,
                      });
                      await saveCloudWhitewashMeta(userProfile, roleConfigs, {
                        version: nextVersion,
                        executedAt: nowIso,
                        deleteAllSkus: opts.deleteAllSkus,
                        resetItemMovements: opts.resetItemMovements,
                        zeroDcAwal: opts.zeroDcAwal,
                        clearSales: opts.clearSales,
                        clearOutbounds: opts.clearOutbounds,
                        clearShipments: opts.clearShipments,
                        clearDailyAndFinalOpnames: opts.clearDailyAndFinalOpnames,
                        clearEventAndBoothTransfers: opts.clearEventAndBoothTransfers,
                        clearBoothsAndSkuMap: opts.clearBoothsAndSkuMap,
                        applyNewEventSchedule: opts.applyNewEventSchedule,
                        newEventName: opts.applyNewEventSchedule
                          ? opts.newEventName.trim()
                          : undefined,
                        newStartIso: opts.applyNewEventSchedule ? opts.newStartIso : undefined,
                        newEndIso: opts.applyNewEventSchedule ? opts.newEndIso : undefined,
                      });
                      if (opts.clearBoothsAndSkuMap) {
                        await saveCloudBoothSkuConfig(userProfile, roleConfigs, {});
                        setLocalBooths([]);
                      }
                      if (cloudRes.deletedShipments > 0) {
                        noteParts.push(`${cloudRes.deletedShipments} resi`);
                      }
                      if (cloudRes.cancelledTransfers > 0) {
                        noteParts.push(`${cloudRes.cancelledTransfers} transfer dibatalkan`);
                      }
                      if (cloudRes.zeroedBalances > 0) {
                        noteParts.push(`${cloudRes.zeroedBalances} saldo dinolkan`);
                      }
                      if (cloudRes.deletedBooths > 0) {
                        noteParts.push(`${cloudRes.deletedBooths} booth dihapus`);
                      }
                      if (cloudRes.deactivatedProducts > 0) {
                        noteParts.push(`${cloudRes.deactivatedProducts} katalog SKU dibersihkan`);
                      }
                      cloudNote = ` (Cloud & lintas perangkat tersinkron: ${
                        noteParts.length > 0 ? noteParts.join(', ') : 'sudah bersih'
                      })`;
                    } else if (canCentralWipe) {
                      cloudNote = ` (Data stok & transaksi cloud dibersihkan: ${
                        noteParts.length > 0 ? noteParts.join(', ') : 'sudah bersih'
                      }. Login sebagai Developer untuk ikut memutihkan resi/saldo/booth lintas perangkat.)`;
                    } else {
                      cloudNote =
                        ' (Catatan: Login sebagai Developer diperlukan agar pemutihan tersinkron otomatis ke perangkat lain)';
                    }

                    return {
                      summary: `Pemutihan Event berhasil dijalankan.${
                        opts.archiveEventSummary ? ' Ringkasan event tersimpan ke arsip riwayat.' : ''
                      }${cloudNote} Aplikasi siap digunakan untuk event baru!`,
                    };
                  } finally {
                    isWhitewashingStockRef.current = false;
                    isWhitewashingOpsRef.current = false;
                    pendingStockReplaceRef.current = false;
                    userMutatedStockRef.current = false;
                    pendingStockPushRef.current = false;
                  }
                }}
              />
            )}
            {activeTab === 'activity-log' && isTabAllowedByRole('activity-log') && (
              <ActivityLogPanel
                cloudLogs={cloudAuditLogs}
                localLogs={localActivityLogs}
                isCloudSignedIn={Boolean(
                  firebaseUser && userProfile && userProfile.isActive && userProfile.role !== 'PENDING'
                )}
                cloudError={cloudAuditError}
                onClearLocalLogs={() => {
                  clearLocalActivityLogs();
                  setLocalActivityLogs([]);
                }}
              />
            )}
            </React.Suspense>
          </main>

          {/* Mobile One-Thumb Quick Navigation Bar */}
          {!isPendingRole && (
            <nav
              aria-label="Navigasi cepat mobile"
              className="mobile-bottom-nav lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-slate-200 shadow-[0_-2px_10px_rgba(15,23,42,0.06)] px-1 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))]"
            >
              <div className="grid grid-flow-col auto-cols-fr gap-1 max-w-md mx-auto">
                {(
                  [
                    { key: 'sheet' as TabKey, label: 'Dashboard', icon: LayoutDashboard },
                    { key: 'file-input' as TabKey, label: 'Masuk', icon: Upload },
                    { key: 'storage-event' as TabKey, label: 'Event', icon: Boxes },
                    { key: 'storage-booth' as TabKey, label: 'Booth', icon: Store },
                    { key: 'transporter' as TabKey, label: 'Kurir', icon: Truck },
                    { key: 'outbound' as TabKey, label: 'Keluar', icon: PackageMinus },
                  ]
                    .filter((item) => isTabAllowedByRole(item.key))
                    .slice(0, 4)
                ).map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setActiveTab(item.key)}
                      className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
                        active
                          ? 'app-accent-active text-white'
                          : 'text-slate-600 hover:bg-slate-100 active:bg-slate-200'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate max-w-full">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </nav>
          )}
        </div>
      </div>

      {/* PIN Authority Verification & Settings Modal */}
      <PinAuthorityModal
        isOpen={pinModal.open}
        mode={pinModal.mode}
        config={pinConfig}
        isUnlocked={isAuthorityUnlocked}
        canManagePin={userProfile?.role === 'SUPER_ADMIN'}
        isSavingConfig={isSavingPinConfig}
        configError={pinSaveError}
        singleActionOnly={pinModal.singleActionOnly}
        actionDescription={pinModal.actionDescription}
        onClose={() => {
          setPinSaveError(null);
          setPinModal({ open: false, mode: 'verify', singleActionOnly: false });
        }}
        onVerified={handlePinVerified}
        onUpdateConfig={handleUpdatePinConfig}
        onLockSession={() => setIsAuthorityUnlocked(false)}
      />
    </div>
  );
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [stores, setStores] = useState<StoreWorkspace[]>([]);
  const [storesLoaded, setStoresLoaded] = useState(false);
  const [joinRequests, setJoinRequests] = useState<StoreJoinRequest[]>([]);
  const [cloudUsersForHub, setCloudUsersForHub] = useState<UserProfile[]>([]);
  const [cloudLocationsForHub, setCloudLocationsForHub] = useState<WarehouseLocation[]>([]);

  // Global App Appearance, Login Appearance, Lobby Editor & Role Mode state (managed inside Admin Panel)
  const [appearanceConfig, setAppearanceConfig] = useState<AppAppearanceConfig>(() =>
    loadCachedAppearanceConfig()
  );
  const [tableStyleConfig, setTableStyleConfig] = useState<TableStyleConfig>(() =>
    loadTableStyleConfig()
  );
  const [loginConfig, setLoginConfig] = useState<LoginConfig>(() => loadCachedLoginConfig());
  const [adminLobbyEditorOpen, setAdminLobbyEditorOpen] = useState(false);
  const [roleConfigs, setRoleConfigs] = useState<RoleConfigMap>(() =>
    mergeRoleConfigs(
      readStorage<Partial<Record<UserRole, Partial<RoleCustomConfig>>>>(
        STORAGE_KEYS.roleConfigs,
        {}
      )
    )
  );
  const [globalRoleModeEnabled, setGlobalRoleModeEnabled] = useState<boolean>(() => {
    const saved = readStorage<Partial<EventFeatureSettings>>(
      STORAGE_KEYS.featureSettings,
      DEFAULT_FEATURE_SETTINGS
    );
    return typeof saved.enableRoleMode === 'boolean'
      ? saved.enableRoleMode
      : DEFAULT_FEATURE_SETTINGS.enableRoleMode;
  });
  const [previewRole, setPreviewRole] = useState<UserRole | null>(null);
  const [previewBoothId, setPreviewBoothId] = useState<string | null>(null);
  const roleSyncTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    applyAppearanceToDocument(appearanceConfig);
  }, [appearanceConfig]);

  useEffect(() => {
    const unsubAppearance = subscribePublicAppearanceConfig(
      (remote) => {
        if (remote) setAppearanceConfig(remote);
      },
      () => {
        // keep cached appearance
      }
    );
    const unsubLogin = subscribePublicLoginConfig(
      (remote) => {
        if (remote) setLoginConfig(remote);
      },
      () => {
        // keep cached login config
      }
    );
    return () => {
      unsubAppearance();
      unsubLogin();
    };
  }, []);

  useEffect(() => {
    if (!firebaseUser?.uid) return;
    const unsubTableStyle = subscribePublicTableStyleConfig(
      (remote) => {
        if (remote) setTableStyleConfig(remote);
      },
      () => {
        // keep cached table style
      }
    );
    return () => {
      unsubTableStyle();
    };
  }, [firebaseUser?.uid]);

  const handleSaveTableStyleConfig = useCallback(
    async (next: TableStyleConfig) => {
      if (!firebaseUser?.uid || !isLobbyOwnerEmail(firebaseUser.email)) {
        throw new Error('Hanya pemilik akun yang dapat menyimpan pengaturan tabel.');
      }
      const saved = await savePublicTableStyleConfig(firebaseUser.uid, next);
      setTableStyleConfig(saved);
    },
    [firebaseUser]
  );

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.roleConfigs, JSON.stringify(roleConfigs));
    } catch {
      // ignore storage errors
    }
  }, [roleConfigs]);

  const [activeStoreId, setActiveStoreId] = useState<string | null>(() =>
    getStoredActiveStoreId()
  );
  const [adminHubOpen, setAdminHubOpen] = useState<boolean>(() =>
    getStoredAdminHubPreference()
  );
  const [staffPickerOpen, setStaffPickerOpen] = useState(false);
  const [pendingStoreCodeHint, setPendingStoreCodeHint] = useState('');
  const [legacyMetrics, setLegacyMetrics] = useState<{
    skuCount: number;
    shipmentCount: number;
    saleCount: number;
  }>(() => ({
    skuCount: readStorage<StockItem[]>(STORAGE_KEYS.items, []).length,
    shipmentCount: readStorage<CourierShipment[]>(STORAGE_KEYS.shipments, []).length,
    saleCount: readStorage<SaleRecord[]>(STORAGE_KEYS.sales, []).length,
  }));

  const isAdminAccount = Boolean(
    firebaseUser &&
      (isLobbyOwnerEmail(firebaseUser.email) ||
        (userProfile?.isActive === true && userProfile?.role === 'SUPER_ADMIN'))
  );

  const prevAuthUidRef = React.useRef<string | null>(null);

  // Real-time Firebase Auth & Own User Profile listener
  useEffect(() => {
    let unsubProfile: (() => void) | null = null;
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      const nextUid = user?.uid || null;
      if (prevAuthUidRef.current !== null && prevAuthUidRef.current !== nextUid) {
        setActiveStoreId(null);
        setStoredActiveStoreId(null);
        setStaffPickerOpen(false);
        setAdminLobbyEditorOpen(false);
      }
      prevAuthUidRef.current = nextUid;
      setFirebaseUser(user);
      setAuthReady(true);
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }
      if (!user) {
        setUserProfile(null);
        setStores([]);
        setStoresLoaded(false);
        setJoinRequests([]);
        setCloudUsersForHub([]);
        setCloudLocationsForHub([]);
        setActiveStoreId(null);
        setStoredActiveStoreId(null);
        setAdminLobbyEditorOpen(false);
        setStaffPickerOpen(false);
        return;
      }
      void ensureUserProfile(user)
        .then((initialProfile) => {
          setUserProfile(initialProfile);
          unsubProfile = subscribeOwnUserProfile(user.uid, (liveProfile) => {
            if (liveProfile) setUserProfile(liveProfile);
          });
        })
        .catch((err) => {
          console.error('Failed ensuring user profile:', err);
          setAuthError('Gagal memuat profil pengguna dari server real-time.');
        });
    });
    return () => {
      unsubAuth();
      if (unsubProfile) unsubProfile();
    };
  }, []);

  // Subscribe to stores, roleConfigs & join requests according to role (zero permission-denied for PENDING users)
  useEffect(() => {
    if (!authReady || !firebaseUser || !userProfile) {
      return;
    }
    const unsubJoin = subscribeJoinRequests(userProfile, setJoinRequests, (err) => {
      console.error('Join requests sync error:', err);
    });

    const canListStores =
      isAdminAccount || (userProfile.isActive === true && userProfile.role !== 'PENDING');
    let unsubStores: (() => void) | null = null;
    if (canListStores) {
      unsubStores = subscribeStores(
        userProfile,
        (list) => {
          setStores(list);
          setStoresLoaded(true);
        },
        (err) => {
          console.error('Stores sync error:', err);
          setStoresLoaded(true);
        }
      );
    } else {
      setStores([]);
      setStoresLoaded(true);
    }

    let unsubUsers: (() => void) | null = null;
    let unsubRoleCfg: (() => void) | null = null;
    if (userProfile.isActive && userProfile.role !== 'PENDING') {
      unsubRoleCfg = subscribeRoleConfigs(userProfile, {
        onConfigs: (remote) => setRoleConfigs(mergeRoleConfigs(remote)),
        onError: () => {},
      });
    }
    if (isAdminAccount && userProfile.isActive) {
      unsubUsers = subscribeRoleAndBoothData(userProfile, {
        onLocations: setCloudLocationsForHub,
        onUsers: setCloudUsersForHub,
      });
    }

    return () => {
      unsubJoin();
      if (unsubStores) unsubStores();
      if (unsubUsers) unsubUsers();
      if (unsubRoleCfg) unsubRoleCfg();
    };
  }, [authReady, firebaseUser, userProfile, isAdminAccount]);

  const handleToggleGlobalRoleMode = useCallback((enabled: boolean) => {
    setGlobalRoleModeEnabled(enabled);
    if (!enabled) {
      setPreviewRole(null);
      setPreviewBoothId(null);
    }
    try {
      const saved = readStorage<Partial<EventFeatureSettings>>(
        STORAGE_KEYS.featureSettings,
        DEFAULT_FEATURE_SETTINGS
      );
      localStorage.setItem(
        STORAGE_KEYS.featureSettings,
        JSON.stringify({ ...DEFAULT_FEATURE_SETTINGS, ...saved, enableRoleMode: enabled })
      );
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const handleUpdateRoleConfigs = useCallback(
    (next: RoleConfigMap) => {
      const normalized = mergeRoleConfigs(next);
      setRoleConfigs(normalized);
      if (userProfile?.role === 'SUPER_ADMIN') {
        if (roleSyncTimerRef.current) clearTimeout(roleSyncTimerRef.current);
        roleSyncTimerRef.current = setTimeout(() => {
          void saveCloudRoleConfigs(userProfile, normalized).catch((err) => {
            console.error('Role configs cloud save warning:', err);
          });
        }, 350);
      }
    },
    [userProfile]
  );

  const handleResetRoleConfigs = useCallback(() => {
    setRoleConfigs(DEFAULT_ROLE_CONFIGS);
    if (userProfile?.role === 'SUPER_ADMIN') {
      if (roleSyncTimerRef.current) clearTimeout(roleSyncTimerRef.current);
      void saveCloudRoleConfigs(userProfile, DEFAULT_ROLE_CONFIGS).catch((err) => {
        console.error('Role configs cloud reset warning:', err);
      });
    }
  }, [userProfile]);

  const handleGoogleSignIn = useCallback(async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const msg = err instanceof Error ? err.message : String(err);
      if (code === 'auth/popup-closed-by-user' || msg.includes('popup-closed-by-user')) return;
      if (code === 'auth/cancelled-popup-request' || msg.includes('cancelled-popup-request')) return;
      if (code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'domain-anda';
        setAuthError(
          `Domain "${host}" belum diizinkan di Firebase Authentication. Tambahkan domain ini di Firebase Console → Authentication → Settings → Authorized domains.`
        );
      } else if (code === 'auth/popup-blocked' || msg.includes('popup-blocked')) {
        setAuthError('Popup login Google diblokir oleh browser. Izinkan popup untuk situs ini lalu coba lagi.');
      } else if (code === 'auth/network-request-failed' || msg.includes('network-request-failed')) {
        setAuthError('Koneksi jaringan bermasalah saat menghubungi Google. Periksa internet lalu coba lagi.');
      } else {
        setAuthError(
          `Login Google gagal${code ? ` (${code})` : ''}. Coba klik lagi atau periksa Authorized domains di Firebase Console.`
        );
      }
    } finally {
      setSigningIn(false);
    }
  }, []);

  const handleGoogleSignOut = useCallback(async () => {
    try {
      await signOut(auth);
      setActiveStoreId(null);
      setStoredActiveStoreId(null);
      setStaffPickerOpen(false);
    } catch (err) {
      console.error('Sign out error:', err);
    }
  }, []);

  const mergedAdminStores = useMemo<StoreWorkspace[]>(() => {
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

  const accessibleStores = useMemo<StoreWorkspace[]>(() => {
    if (isAdminAccount) return mergedAdminStores;
    return stores.filter((s) => s.status === 'ACTIVE');
  }, [isAdminAccount, mergedAdminStores, stores]);

  const activeAccessibleStores = useMemo(
    () => accessibleStores.filter((s) => s.status === 'ACTIVE'),
    [accessibleStores]
  );

  // Require explicit store selection or matching Store Code before entering a store workspace
  const resolvedActiveStore = useMemo<StoreWorkspace | null>(() => {
    if (staffPickerOpen) return null;
    if (activeStoreId) {
      const exact = accessibleStores.find((s) => s.id === activeStoreId);
      if (exact) return exact;
    }
    return null;
  }, [activeStoreId, accessibleStores, staffPickerOpen]);

  // Auto-enter store matched by pendingStoreCodeHint right after login
  useEffect(() => {
    if (!firebaseUser || !storesLoaded || !pendingStoreCodeHint.trim()) return;
    const targetCode = pendingStoreCodeHint.trim().toUpperCase();
    const matched = activeAccessibleStores.find((s) => s.code === targetCode);
    if (matched) {
      setActiveStoreId(matched.id);
      setStoredActiveStoreId(matched.id);
      setAdminHubOpen(false);
      setStoredAdminHubPreference(false);
      setStaffPickerOpen(false);
      setPendingStoreCodeHint('');
    }
  }, [firebaseUser, storesLoaded, pendingStoreCodeHint, activeAccessibleStores]);

  const pendingJoinCount = useMemo(
    () => joinRequests.filter((r) => r.status === 'PENDING').length,
    [joinRequests]
  );

  const handleEnterStore = useCallback((store: StoreWorkspace) => {
    setActiveStoreId(store.id);
    setStoredActiveStoreId(store.id);
    setAdminHubOpen(false);
    setStoredAdminHubPreference(false);
    setStaffPickerOpen(false);
  }, []);

  const handleOpenAdminHub = useCallback(() => {
    setAdminHubOpen(true);
    setStoredAdminHubPreference(true);
  }, []);

  const handleSaveStore = useCallback(
    async (
      store: StoreWorkspace,
      options: { isNew: boolean; previousCode?: string; copySkusFromLegacy?: boolean }
    ) => {
      if (!userProfile) throw new Error('Silakan login terlebih dahulu.');
      const saved = await saveStoreWorkspace(userProfile, store, {
        isNew: options.isNew,
        previousCode: options.previousCode,
      });

      if (options.isNew && saved.storageMode === 'scoped') {
        const nowIso = new Date().toISOString();
        if (options.copySkusFromLegacy) {
          const legacyItems = readStorage<StockItem[]>(STORAGE_KEYS.items, []);
          const zeroed: StockItem[] = legacyItems.map((it, idx) => ({
            id: it.id,
            no: idx + 1,
            barcode: it.barcode || '',
            plu: it.plu || '',
            namaBarang: it.namaBarang || 'ITEM',
            alokasiDcAwal: 0,
            alokasiDcTambahan: {},
            alokasiIbt: {},
            out: {},
            sales: null,
            fisik: null,
            fisikByDate: {},
            fisikAkhir: null,
            soh: null,
            updatedAt: nowIso,
          }));
          if (zeroed.length > 0) {
            await saveStoreStateDoc(userProfile.uid, saved.id, 'stock', { items: zeroed }, 1);
          }
        }
        await saveStoreStateDoc(
          userProfile.uid,
          saved.id,
          'meta',
          {
            dateConfig: { ...DEFAULT_DATE_CONFIG, eventName: saved.name },
            featureSettings: DEFAULT_FEATURE_SETTINGS,
            navOrder: DEFAULT_NAV_ORDER,
          },
          1
        );
      }

      try {
        await syncStoreMembersStoreId(saved, cloudUsersForHub, mergedAdminStores);
      } catch {
        // Non-blocking sync; Developer can also trigger manually via Sinkronkan Toko Staf
      }
    },
    [userProfile, cloudUsersForHub, mergedAdminStores]
  );

  const handleDeleteStore = useCallback(async (store: StoreWorkspace) => {
    await deleteStoreWorkspace(store);
    setActiveStoreId((prev) => {
      if (prev === store.id) {
        setStoredActiveStoreId(null);
        return null;
      }
      return prev;
    });
  }, []);

  const handleApproveJoinRequest = useCallback(
    async (req: StoreJoinRequest, targetStore: StoreWorkspace) => {
      if (!userProfile) return;
      // Ensure legacy placeholder is persisted first before updating its allowedEmails
      const existsInCloud = stores.some((s) => s.id === targetStore.id);
      if (!existsInCloud) {
        await saveStoreWorkspace(userProfile, targetStore, { isNew: true });
      }
      await approveStoreJoinRequest(userProfile, req, targetStore);
    },
    [userProfile, stores]
  );

  const handleRejectJoinRequest = useCallback(async (reqId: string) => {
    await rejectStoreJoinRequest(reqId);
  }, []);

  const handleSyncStaffStores = useCallback(async (): Promise<number> => {
    return syncUsersStoreIdsForStores(mergedAdminStores, cloudUsersForHub);
  }, [mergedAdminStores, cloudUsersForHub]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col items-center justify-center gap-3 px-4">
        <div
          className="text-xl font-bold tracking-tight text-slate-900"
          style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
        >
          Kartu Stok App
        </div>
        <div className="w-5 h-5 border-2 border-slate-300 border-t-slate-900 rounded-full animate-spin" />
        <p className="text-xs text-slate-500">Menyiapkan ruang kerja...</p>
      </div>
    );
  }

  if (!firebaseUser || !userProfile) {
    return (
      <StoreLoginScreen
        isSignedIn={false}
        signingIn={signingIn}
        authError={authError}
        userProfile={null}
        assignedStores={[]}
        myJoinRequests={[]}
        pendingStoreCodeHint={pendingStoreCodeHint}
        onChangeStoreCodeHint={setPendingStoreCodeHint}
        onSignIn={() => void handleGoogleSignIn()}
        onSignOut={() => void handleGoogleSignOut()}
        onEnterStore={handleEnterStore}
        loginConfig={loginConfig}
      />
    );
  }

  if (isAdminAccount && adminLobbyEditorOpen) {
    return (
      <LobbyScreen
        isSignedIn={true}
        signingIn={signingIn}
        isPendingRole={false}
        userProfile={userProfile}
        authError={authError}
        eventName={appearanceConfig.brandTitle || 'Kartu Stok App'}
        canEditLobby={true}
        ownerUid={firebaseUser.uid}
        ownerEmail={firebaseUser.email}
        onSignIn={() => void handleGoogleSignIn()}
        onSignOut={() => void handleGoogleSignOut()}
        startInEditMode={true}
        onBackToApp={() => setAdminLobbyEditorOpen(false)}
      />
    );
  }

  if (isAdminAccount && (adminHubOpen || !resolvedActiveStore)) {
    return (
      <React.Suspense
        fallback={
          <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col items-center justify-center gap-3 px-4">
            <div className="w-5 h-5 border-2 border-slate-300 border-t-slate-900 rounded-full animate-spin" />
            <p className="text-xs text-slate-500">Memuat panel Developer...</p>
          </div>
        }
      >
      <AdminStoresHub
        stores={stores}
        joinRequests={joinRequests}
        cloudUsers={cloudUsersForHub}
        userProfile={userProfile}
        legacyMetrics={legacyMetrics}
        onEnterStore={handleEnterStore}
        onSaveStore={handleSaveStore}
        onDeleteStore={handleDeleteStore}
        onApproveJoinRequest={handleApproveJoinRequest}
        onRejectJoinRequest={handleRejectJoinRequest}
        onSyncStaffStores={handleSyncStaffStores}
        onSignOut={() => void handleGoogleSignOut()}
        authReady={authReady}
        signingIn={signingIn}
        onSignIn={() => void handleGoogleSignIn()}
        cloudLocations={cloudLocationsForHub}
        roleModeEnabled={globalRoleModeEnabled}
        onToggleRoleMode={handleToggleGlobalRoleMode}
        roleConfigs={roleConfigs}
        onUpdateRoleConfigs={handleUpdateRoleConfigs}
        onResetRoleConfigs={handleResetRoleConfigs}
        previewRole={previewRole}
        onChangePreviewRole={(nextRole) => {
          setPreviewRole(nextRole);
          if (nextRole !== 'STAFF_BOOTH') {
            setPreviewBoothId(null);
          }
        }}
        previewBoothId={previewBoothId}
        onChangePreviewBoothId={(bId) => {
          setPreviewRole('STAFF_BOOTH');
          setPreviewBoothId(bId);
        }}
        appearanceConfig={appearanceConfig}
        onChangeAppearanceConfig={setAppearanceConfig}
        onOpenFullLobbyPreview={() => setAdminLobbyEditorOpen(true)}
        loginConfig={loginConfig}
        onChangeLoginConfig={setLoginConfig}
      />
      </React.Suspense>
    );
  }

  if (!isAdminAccount && (!storesLoaded || staffPickerOpen || !resolvedActiveStore)) {
    if (!storesLoaded) {
      return (
        <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col items-center justify-center gap-3 px-4">
          <div className="w-5 h-5 border-2 border-slate-300 border-t-slate-900 rounded-full animate-spin" />
          <p className="text-xs text-slate-500">Memuat daftar toko yang diizinkan...</p>
        </div>
      );
    }
    return (
      <StoreLoginScreen
        isSignedIn={true}
        signingIn={signingIn}
        authError={authError}
        userProfile={userProfile}
        assignedStores={accessibleStores}
        myJoinRequests={joinRequests}
        pendingStoreCodeHint={pendingStoreCodeHint}
        onChangeStoreCodeHint={setPendingStoreCodeHint}
        onSignIn={() => void handleGoogleSignIn()}
        onSignOut={() => void handleGoogleSignOut()}
        onEnterStore={handleEnterStore}
        isAdmin={false}
        loginConfig={loginConfig}
      />
    );
  }

  const finalStore = resolvedActiveStore!;
  const storeDocExists = stores.some((s) => s.id === finalStore.id);

  return (
    <AppStoreCore
      key={finalStore.id}
      activeStore={finalStore}
      storeDocExists={storeDocExists}
      accessibleStores={activeAccessibleStores}
      isAdminAccount={isAdminAccount}
      pendingJoinCount={pendingJoinCount}
      authReady={authReady}
      firebaseUser={firebaseUser}
      userProfile={userProfile}
      signingIn={signingIn}
      authError={authError}
      onSignIn={() => void handleGoogleSignIn()}
      onSignOut={() => void handleGoogleSignOut()}
      onOpenAdminHub={handleOpenAdminHub}
      onSwitchStore={handleEnterStore}
      onOpenStorePicker={() => setStaffPickerOpen(true)}
      onLegacyMetricsChange={setLegacyMetrics}
      appearanceConfig={appearanceConfig}
      tableStyleConfig={tableStyleConfig}
      onSaveTableStyleConfig={handleSaveTableStyleConfig}
      roleConfigs={roleConfigs}
      onSyncRoleConfigs={setRoleConfigs}
      previewRole={previewRole}
      onChangePreviewRole={setPreviewRole}
      previewBoothId={previewBoothId}
      onChangePreviewBoothId={setPreviewBoothId}
      roleModeEnabled={globalRoleModeEnabled}
    />
  );
}
