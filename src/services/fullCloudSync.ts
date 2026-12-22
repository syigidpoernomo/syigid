import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  BoothReceiptRecord,
  DailyOpnameSession,
  DateColumnsConfig,
  JastiperKeepRecord,
  OutboundRecord,
  SaleRecord,
  StockItem,
} from '../types/stock';
import type { UserProfile } from '../types/multiStorage';

export const ORG_SCOPE = 'kartustok-internal';

export type OpsRecordType =
  | 'OUTBOUND'
  | 'SALE'
  | 'JASTIPER_KEEP'
  | 'DAILY_OPNAME'
  | 'FINAL_OPNAME'
  | 'EVENT_OPNAME'
  | 'BOOTH_OPNAME'
  | 'BOOTH_RECEIPT';

export interface CloudPinConfig {
  enabled: boolean;
  pinHash: string;
  isDefaultPin: boolean;
  updatedAt: string;
  updatedByName?: string;
}

export interface CloudWorkspaceSettings {
  dateConfig: DateColumnsConfig;
  featureSettings: {
    enableRoleMode: boolean;
    enableTransporterMenu: boolean;
    enableSohAndVariance: boolean;
    enableFinalStockMenu: boolean;
  };
  navOrder?: string[];
  pinConfig?: CloudPinConfig;
}

export interface OpsRecordsBundle {
  outbounds: OutboundRecord[];
  salesRecords: SaleRecord[];
  jastiperKeeps: JastiperKeepRecord[];
  dailyOpnames: DailyOpnameSession[];
  finalOpnames: DailyOpnameSession[];
  eventDailyOpnames: DailyOpnameSession[];
  boothDailyOpnames: DailyOpnameSession[];
  boothReceipts: BoothReceiptRecord[];
}

export function toCloudSafeId(raw: string, prefix = 'rec', maxLen = 110): string {
  const safeMax = Math.max(8, Math.min(120, maxLen));
  let cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, safeMax);
  if (cleaned.startsWith('__') && cleaned.endsWith('__')) {
    cleaned = `${prefix}_${cleaned.replace(/^_+|_+$/g, '')}`.slice(0, safeMax);
  }
  if (cleaned.length >= 1) return cleaned;
  return `${prefix}-${Date.now()}`;
}

function stableSerialize(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableSerialize(v)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableSerialize(obj[k])}`).join(',')}}`;
}

function stripUndefinedDeep<T>(input: T): T {
  if (input === null || input === undefined || typeof input !== 'object') {
    return input;
  }
  if (Array.isArray(input)) {
    return input
      .filter((v) => v !== undefined)
      .map((v) => stripUndefinedDeep(v)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (v !== undefined) {
      out[k] = stripUndefinedDeep(v);
    }
  }
  return out as T;
}

function sanitizeNumberMap(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, 115)) {
    const cleanKey = String(k).trim();
    const num = Number(v);
    if (cleanKey && Number.isFinite(num)) {
      result[cleanKey] = num;
    }
  }
  return result;
}

function clampString(val: unknown, maxLen: number, fallback = ''): string {
  const s = typeof val === 'string' ? val : fallback;
  return s.slice(0, maxLen);
}

export function hashStockItem(item: StockItem): string {
  return stableSerialize({
    no: Math.max(0, Number(item.no) || 0),
    barcode: clampString(item.barcode, 80),
    plu: clampString(item.plu, 80),
    namaBarang: clampString(item.namaBarang, 240),
    alokasiDcAwal: Number(item.alokasiDcAwal) || 0,
    alokasiDcTambahan: sanitizeNumberMap(item.alokasiDcTambahan),
    alokasiIbt: sanitizeNumberMap(item.alokasiIbt),
    out: sanitizeNumberMap(item.out),
    sales: typeof item.sales === 'number' && Number.isFinite(item.sales) ? item.sales : null,
    fisik: typeof item.fisik === 'number' && Number.isFinite(item.fisik) ? item.fisik : null,
    fisikByDate: sanitizeNumberMap(item.fisikByDate),
    fisikAkhir:
      typeof item.fisikAkhir === 'number' && Number.isFinite(item.fisikAkhir)
        ? item.fisikAkhir
        : null,
    soh: typeof item.soh === 'number' && Number.isFinite(item.soh) ? item.soh : null,
  });
}

export function hashWorkspaceSettings(settings: CloudWorkspaceSettings): string {
  return stableSerialize(stripUndefinedDeep(settings));
}

export function hashOpsPayload(recordType: OpsRecordType, payload: unknown): string {
  return `${recordType}:${stableSerialize(stripUndefinedDeep(payload))}`;
}

export function isCentralRole(role?: UserProfile['role']): boolean {
  return (
    role === 'SUPER_ADMIN' ||
    role === 'SUPERVISOR_EVENT' ||
    role === 'ADMIN_GUDANG_TOKO' ||
    role === 'STAFF_GUDANG_EVENT'
  );
}

export function isAdminOrSupervisor(role?: UserProfile['role']): boolean {
  return role === 'SUPER_ADMIN' || role === 'SUPERVISOR_EVENT';
}

export function isScopedEventStaffProfile(profile?: UserProfile | null): boolean {
  return Boolean(
    profile &&
      profile.role === 'STAFF_GUDANG_EVENT' &&
      Array.isArray(profile.assignedBoothIds) &&
      profile.assignedBoothIds.filter(Boolean).length > 0
  );
}

// ============================================================================
// 1. Workspace Settings (dateConfig, featureSettings, navOrder)
// ============================================================================

export function subscribeWorkspaceSettings(
  profile: UserProfile,
  callbacks: {
    onData: (settings: CloudWorkspaceSettings | null, exists: boolean) => void;
    onError?: (err: Error) => void;
  }
): Unsubscribe {
  if (!profile.isActive || profile.role === 'PENDING') {
    return () => {};
  }
  const path = 'workspaceSettings/default';
  return onSnapshot(
    doc(db, 'workspaceSettings', 'default'),
    (snap) => {
      if (!snap.exists()) {
        callbacks.onData(null, false);
        return;
      }
      const data = snap.data() as DocumentData;
      if (!data.dateConfig || !data.featureSettings) {
        callbacks.onData(null, true);
        return;
      }
      const rawPin = data.pinConfig as Record<string, unknown> | undefined;
      const parsedPin: CloudPinConfig | undefined =
        rawPin &&
        typeof rawPin.enabled === 'boolean' &&
        typeof rawPin.pinHash === 'string' &&
        rawPin.pinHash.length >= 8
          ? {
              enabled: rawPin.enabled,
              pinHash: rawPin.pinHash.slice(0, 128),
              isDefaultPin: Boolean(rawPin.isDefaultPin),
              updatedAt:
                typeof rawPin.updatedAt === 'string' && rawPin.updatedAt.length >= 8
                  ? rawPin.updatedAt.slice(0, 40)
                  : new Date().toISOString(),
              updatedByName:
                typeof rawPin.updatedByName === 'string' && rawPin.updatedByName.trim()
                  ? rawPin.updatedByName.trim().slice(0, 120)
                  : undefined,
            }
          : undefined;

      callbacks.onData(
        {
          dateConfig: data.dateConfig as DateColumnsConfig,
          featureSettings: {
            enableRoleMode: Boolean(data.featureSettings.enableRoleMode),
            enableTransporterMenu: Boolean(data.featureSettings.enableTransporterMenu),
            enableSohAndVariance: Boolean(data.featureSettings.enableSohAndVariance),
            enableFinalStockMenu: Boolean(data.featureSettings.enableFinalStockMenu),
          },
          navOrder: Array.isArray(data.navOrder)
            ? data.navOrder.map(String).filter(Boolean).slice(0, 20)
            : undefined,
          pinConfig: parsedPin,
        },
        true
      );
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        callbacks.onError?.(wrapped as Error);
      }
    }
  );
}

export async function saveWorkspaceSettings(
  profile: UserProfile,
  settings: CloudWorkspaceSettings,
  docExists: boolean,
  onlyDateConfig = false
): Promise<void> {
  if (!profile.isActive || !isCentralRole(profile.role)) return;
  const path = 'workspaceSettings/default';
  const ref = doc(db, 'workspaceSettings', 'default');
  const cleanDates = stripUndefinedDeep(settings.dateConfig);
  const cleanFeatures = {
    enableRoleMode: Boolean(settings.featureSettings.enableRoleMode),
    enableTransporterMenu: Boolean(settings.featureSettings.enableTransporterMenu),
    enableSohAndVariance: Boolean(settings.featureSettings.enableSohAndVariance),
    enableFinalStockMenu: Boolean(settings.featureSettings.enableFinalStockMenu),
  };
  const cleanNav = (settings.navOrder || []).filter(Boolean).slice(0, 20);

  try {
    if (!docExists) {
      if (!isAdminOrSupervisor(profile.role)) return;
      await setDoc(ref, {
        id: 'default',
        dateConfig: cleanDates,
        featureSettings: cleanFeatures,
        navOrder: cleanNav,
        orgScope: ORG_SCOPE,
        updatedByUid: profile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (onlyDateConfig || !isAdminOrSupervisor(profile.role)) {
      await updateDoc(ref, {
        dateConfig: cleanDates,
        updatedByUid: profile.uid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        dateConfig: cleanDates,
        featureSettings: cleanFeatures,
        navOrder: cleanNav,
        updatedByUid: profile.uid,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Save global application PIN lock config to Firestore (SUPER_ADMIN only).
 * Syncs immediately in real-time to all accounts and devices.
 */
export async function saveCloudPinConfig(
  profile: UserProfile,
  pinConfig: CloudPinConfig,
  fallbackWorkspace: Pick<CloudWorkspaceSettings, 'dateConfig' | 'featureSettings' | 'navOrder'>,
  docExists: boolean
): Promise<void> {
  if (!profile.isActive || profile.role !== 'SUPER_ADMIN') {
    throw new Error('Hanya Admin Utama (SUPER_ADMIN) yang dapat mengubah PIN kunci global.');
  }
  const path = 'workspaceSettings/default';
  const ref = doc(db, 'workspaceSettings', 'default');
  const cleanPin: CloudPinConfig = {
    enabled: Boolean(pinConfig.enabled),
    pinHash: String(pinConfig.pinHash).slice(0, 128),
    isDefaultPin: Boolean(pinConfig.isDefaultPin),
    updatedAt:
      typeof pinConfig.updatedAt === 'string' && pinConfig.updatedAt.length >= 8
        ? pinConfig.updatedAt.slice(0, 40)
        : new Date().toISOString(),
    updatedByName: clampString(pinConfig.updatedByName || profile.displayName || 'Admin', 120),
  };

  try {
    if (!docExists) {
      await setDoc(ref, {
        id: 'default',
        dateConfig: stripUndefinedDeep(fallbackWorkspace.dateConfig),
        featureSettings: {
          enableRoleMode: Boolean(fallbackWorkspace.featureSettings.enableRoleMode),
          enableTransporterMenu: Boolean(fallbackWorkspace.featureSettings.enableTransporterMenu),
          enableSohAndVariance: Boolean(fallbackWorkspace.featureSettings.enableSohAndVariance),
          enableFinalStockMenu: Boolean(fallbackWorkspace.featureSettings.enableFinalStockMenu),
        },
        navOrder: (fallbackWorkspace.navOrder || []).filter(Boolean).slice(0, 20),
        pinConfig: cleanPin,
        orgScope: ORG_SCOPE,
        updatedByUid: profile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        pinConfig: cleanPin,
        updatedByUid: profile.uid,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ============================================================================
// 2. Stock Records (Dashboard / Kartu Stok per SKU)
// ============================================================================

function docToStockItem(docId: string, data: DocumentData): StockItem {
  return {
    id: String(docId),
    no: Number(data.no) || 0,
    barcode: String(data.barcode || ''),
    plu: String(data.plu || ''),
    namaBarang: String(data.namaBarang || ''),
    alokasiDcAwal: Number(data.alokasiDcAwal) || 0,
    alokasiDcTambahan: sanitizeNumberMap(data.alokasiDcTambahan),
    alokasiIbt: sanitizeNumberMap(data.alokasiIbt),
    out: sanitizeNumberMap(data.out),
    sales: typeof data.sales === 'number' && Number.isFinite(data.sales) ? data.sales : null,
    fisik: typeof data.fisik === 'number' && Number.isFinite(data.fisik) ? data.fisik : null,
    fisikByDate: sanitizeNumberMap(data.fisikByDate),
    fisikAkhir:
      typeof data.fisikAkhir === 'number' && Number.isFinite(data.fisikAkhir)
        ? data.fisikAkhir
        : null,
    soh: typeof data.soh === 'number' && Number.isFinite(data.soh) ? data.soh : null,
    updatedAt: String(data.itemUpdatedAt || new Date().toISOString()),
  };
}

export function subscribeStockRecords(
  profile: UserProfile,
  callbacks: {
    onData: (items: StockItem[], hashes: Map<string, string>) => void;
    onError?: (err: Error) => void;
  }
): Unsubscribe {
  if (!profile.isActive || profile.role === 'PENDING') {
    return () => {};
  }
  const path = 'stockRecords';
  const q = query(collection(db, path), where('orgScope', '==', ORG_SCOPE), limit(2000));
  return onSnapshot(
    q,
    (snap) => {
      const items: StockItem[] = [];
      const hashes = new Map<string, string>();
      snap.forEach((docSnap) => {
        const item = docToStockItem(docSnap.id, docSnap.data());
        items.push(item);
        hashes.set(docSnap.id, hashStockItem(item));
      });
      callbacks.onData(items, hashes);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        callbacks.onError?.(wrapped as Error);
      }
    }
  );
}

export interface StockMutationEntry {
  before: StockItem | null;
  after: StockItem;
  mode: 'delta' | 'replace';
}

function mergeNumberBucket(
  serverRaw: unknown,
  beforeRaw: unknown,
  afterRaw: unknown,
  mode: 'delta' | 'replace'
): Record<string, number> {
  const serverMap = sanitizeNumberMap(serverRaw);
  const beforeMap = sanitizeNumberMap(beforeRaw);
  const afterMap = sanitizeNumberMap(afterRaw);

  if (mode === 'replace') {
    return afterMap;
  }

  const result: Record<string, number> = { ...serverMap };
  const touchedKeys = new Set<string>([...Object.keys(beforeMap), ...Object.keys(afterMap)]);

  for (const key of touchedKeys) {
    const hadBefore = Object.prototype.hasOwnProperty.call(beforeMap, key);
    const hasAfter = Object.prototype.hasOwnProperty.call(afterMap, key);
    const befVal = hadBefore ? beforeMap[key] : 0;
    const aftVal = hasAfter ? afterMap[key] : 0;

    if (!hadBefore && !hasAfter) continue;
    if (hadBefore === hasAfter && befVal === aftVal) {
      // Untouched locally: preserve server value as-is
      continue;
    }
    if (hadBefore && !hasAfter) {
      delete result[key];
      continue;
    }
    const srvVal = Object.prototype.hasOwnProperty.call(serverMap, key) ? serverMap[key] : 0;
    const delta = aftVal - befVal;
    const merged = Math.max(0, srvVal + delta);
    if (Number.isFinite(merged)) {
      result[key] = merged;
    }
  }

  const entries = Object.entries(result).slice(0, 115);
  const capped: Record<string, number> = {};
  for (const [k, v] of entries) {
    capped[k] = v;
  }
  return capped;
}

function toSafeNullableNumber(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

function buildStockBasePayload(
  profile: UserProfile,
  item: StockItem,
  nextVersion: number
): Record<string, unknown> {
  const rawNo = Number(item.no);
  const rawDcAwal = Number(item.alokasiDcAwal);
  const rawIso = String(item.updatedAt || new Date().toISOString()).trim();
  const safeIso = rawIso.length >= 8 && rawIso.length <= 40 ? rawIso : new Date().toISOString();
  return {
    no: Number.isFinite(rawNo) && rawNo >= 0 ? Math.floor(rawNo) : 0,
    barcode: clampString(item.barcode, 80),
    plu: clampString(item.plu, 80),
    namaBarang: clampString(String(item.namaBarang || '').trim(), 240, 'ITEM') || 'ITEM',
    alokasiDcAwal: Number.isFinite(rawDcAwal) ? Math.max(0, rawDcAwal) : 0,
    alokasiDcTambahan: sanitizeNumberMap(item.alokasiDcTambahan),
    alokasiIbt: sanitizeNumberMap(item.alokasiIbt),
    out: sanitizeNumberMap(item.out),
    sales: toSafeNullableNumber(item.sales),
    fisik: toSafeNullableNumber(item.fisik),
    fisikByDate: sanitizeNumberMap(item.fisikByDate),
    fisikAkhir: toSafeNullableNumber(item.fisikAkhir),
    soh: toSafeNullableNumber(item.soh),
    itemUpdatedAt: safeIso,
    version: Math.max(1, Math.floor(Number(nextVersion) || 1)),
    updatedByName: clampString(String(profile.displayName || '').trim(), 120, 'Staf') || 'Staf',
    updatedByUid: profile.uid,
    updatedAt: serverTimestamp(),
  };
}

function isRetryableFirestoreError(err: unknown): boolean {
  const code = String((err as { code?: unknown })?.code || '').toLowerCase();
  const msg = String((err as { message?: unknown })?.message || '').toLowerCase();
  return (
    code.includes('aborted') ||
    code.includes('unavailable') ||
    code.includes('deadline-exceeded') ||
    code.includes('resource-exhausted') ||
    msg.includes('aborted') ||
    msg.includes('unavailable') ||
    msg.includes('contention')
  );
}

async function commitBatchWithRetry(batchOps: Array<(b: ReturnType<typeof writeBatch>) => void>): Promise<void> {
  if (batchOps.length === 0) return;
  const BATCH_LIMIT = 350;
  for (let i = 0; i < batchOps.length; i += BATCH_LIMIT) {
    const slice = batchOps.slice(i, i + BATCH_LIMIT);
    let lastErr: unknown;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        const batch = writeBatch(db);
        for (const op of slice) op(batch);
        await batch.commit();
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
        if (!isRetryableFirestoreError(err) || attempt === 3) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, attempt * 400));
      }
    }
    if (lastErr) throw lastErr;
  }
}

function mergeItemOntoServerDoc(
  safeId: string,
  srv: DocumentData,
  before: StockItem | null,
  after: StockItem,
  mode: 'delta' | 'replace'
): StockItem {
  if (mode === 'replace' || !before) {
    return {
      ...after,
      id: safeId,
    };
  }

  const mergedDcAwal =
    Number(after.alokasiDcAwal || 0) !== Number(before.alokasiDcAwal || 0)
      ? Math.max(
          0,
          (Number(srv.alokasiDcAwal) || 0) +
            (Number(after.alokasiDcAwal || 0) - Number(before.alokasiDcAwal || 0))
        )
      : Math.max(0, Number(srv.alokasiDcAwal) || 0);

  return {
    id: safeId,
    no:
      Number(after.no) !== Number(before.no)
        ? Math.max(0, Number(after.no) || 0)
        : Math.max(0, Number(srv.no) || 0),
    barcode:
      clampString(after.barcode, 80) !== clampString(before.barcode, 80)
        ? clampString(after.barcode, 80)
        : clampString(srv.barcode, 80),
    plu:
      clampString(after.plu, 80) !== clampString(before.plu, 80)
        ? clampString(after.plu, 80)
        : clampString(srv.plu, 80),
    namaBarang:
      clampString(after.namaBarang, 240) !== clampString(before.namaBarang, 240)
        ? clampString(after.namaBarang, 240, 'ITEM')
        : clampString(srv.namaBarang, 240, 'ITEM'),
    alokasiDcAwal: mergedDcAwal,
    alokasiDcTambahan: mergeNumberBucket(
      srv.alokasiDcTambahan,
      before.alokasiDcTambahan,
      after.alokasiDcTambahan,
      'delta'
    ),
    alokasiIbt: mergeNumberBucket(
      srv.alokasiIbt,
      before.alokasiIbt,
      after.alokasiIbt,
      'delta'
    ),
    out: mergeNumberBucket(srv.out, before.out, after.out, 'delta'),
    sales:
      toSafeNullableNumber(after.sales) !== toSafeNullableNumber(before.sales)
        ? toSafeNullableNumber(after.sales)
        : toSafeNullableNumber(srv.sales),
    fisik:
      toSafeNullableNumber(after.fisik) !== toSafeNullableNumber(before.fisik)
        ? toSafeNullableNumber(after.fisik)
        : toSafeNullableNumber(srv.fisik),
    fisikByDate: mergeNumberBucket(
      srv.fisikByDate,
      before.fisikByDate,
      after.fisikByDate,
      'delta'
    ),
    fisikAkhir:
      toSafeNullableNumber(after.fisikAkhir) !== toSafeNullableNumber(before.fisikAkhir)
        ? toSafeNullableNumber(after.fisikAkhir)
        : toSafeNullableNumber(srv.fisikAkhir),
    soh:
      toSafeNullableNumber(after.soh) !== toSafeNullableNumber(before.soh)
        ? toSafeNullableNumber(after.soh)
        : toSafeNullableNumber(srv.soh),
    updatedAt: clampString(after.updatedAt || new Date().toISOString(), 40),
  };
}

/**
 * Concurrency-safe stock sync:
 * - Uses per-SKU runTransaction for small (<= 10) concurrent delta edits.
 * - Uses atomic writeBatch (up to 350 ops per batch) for bulk imports (e.g. 150+ SKUs),
 *   full replaces, and deletes so all rows succeed together in < 1s without partial commits.
 */
export async function syncStockMutations(
  profile: UserProfile,
  upserts: StockMutationEntry[],
  deletedIds: string[]
): Promise<{ committedHashes: Map<string, string>; deletedSafeIds: string[] }> {
  const committedHashes = new Map<string, string>();
  const deletedSafeIds: string[] = [];
  if (!profile.isActive || !isCentralRole(profile.role)) {
    return { committedHashes, deletedSafeIds };
  }

  const dedupUpserts = new Map<string, StockMutationEntry>();
  for (const entry of upserts) {
    const safeId = toCloudSafeId(entry.after.id, 'sku');
    dedupUpserts.set(safeId, entry);
  }

  const safeDeletes = Array.from(
    new Set(deletedIds.map((id) => toCloudSafeId(id, 'sku')).filter((id) => !dedupUpserts.has(id)))
  );

  const upsertList = Array.from(dedupUpserts.entries());
  if (upsertList.length === 0 && safeDeletes.length === 0) {
    return { committedHashes, deletedSafeIds };
  }

  const useSmallTransactionPath =
    upsertList.length <= 10 &&
    safeDeletes.length === 0 &&
    upsertList.every(([, entry]) => entry.mode === 'delta' && entry.before !== null);

  try {
    if (useSmallTransactionPath) {
      const CONCURRENCY = 5;
      for (let i = 0; i < upsertList.length; i += CONCURRENCY) {
        const chunk = upsertList.slice(i, i + CONCURRENCY);
        await Promise.all(
          chunk.map(async ([safeId, entry]) => {
            const ref = doc(db, 'stockRecords', safeId);
            const mergedItem = await runTransaction(db, async (tx) => {
              const snap = await tx.get(ref);
              if (!snap.exists()) {
                const payload = buildStockBasePayload(profile, entry.after, 1);
                tx.set(ref, {
                  id: safeId,
                  ...payload,
                  orgScope: ORG_SCOPE,
                  createdAt: serverTimestamp(),
                });
                return entry.after;
              }
              const srv = snap.data() as DocumentData;
              const prevVersion = Number.isFinite(Number(srv.version)) ? Number(srv.version) : 0;
              const nextVersion = Math.max(1, prevVersion + 1);
              const merged = mergeItemOntoServerDoc(safeId, srv, entry.before, entry.after, entry.mode);
              tx.update(ref, buildStockBasePayload(profile, merged, nextVersion));
              return merged;
            });
            committedHashes.set(safeId, hashStockItem(mergedItem));
          })
        );
      }
      return { committedHashes, deletedSafeIds };
    }

    // Bulk path: 1 snapshot read + atomic writeBatch chunks (350 docs per commit)
    const existingSnap = await getDocs(
      query(collection(db, 'stockRecords'), where('orgScope', '==', ORG_SCOPE), limit(2000))
    );
    const existingMap = new Map<string, DocumentData>();
    existingSnap.forEach((d) => {
      existingMap.set(d.id, d.data());
    });

    const batchOps: Array<(b: ReturnType<typeof writeBatch>) => void> = [];

    for (const [safeId, entry] of upsertList) {
      const ref = doc(db, 'stockRecords', safeId);
      const srv = existingMap.get(safeId);
      if (!srv) {
        const payload = buildStockBasePayload(profile, entry.after, 1);
        batchOps.push((b) =>
          b.set(ref, {
            id: safeId,
            ...payload,
            orgScope: ORG_SCOPE,
            createdAt: serverTimestamp(),
          })
        );
        committedHashes.set(safeId, hashStockItem(entry.after));
      } else {
        const prevVersion = Number.isFinite(Number(srv.version)) ? Number(srv.version) : 0;
        const nextVersion = Math.max(1, prevVersion + 1);
        const merged = mergeItemOntoServerDoc(safeId, srv, entry.before, entry.after, entry.mode);
        const payload = buildStockBasePayload(profile, merged, nextVersion);
        batchOps.push((b) => b.update(ref, payload));
        committedHashes.set(safeId, hashStockItem(merged));
      }
    }

    for (const delId of safeDeletes) {
      if (existingMap.has(delId)) {
        const ref = doc(db, 'stockRecords', delId);
        batchOps.push((b) => b.delete(ref));
      }
      deletedSafeIds.push(delId);
    }

    await commitBatchWithRetry(batchOps);
    return { committedHashes, deletedSafeIds };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'stockRecords');
  }
}

/**
 * Authoritatively deletes every stockRecords document in this org whose doc ID
 * is not in keepIds. Ensures "Ganti Semua" and event wipe leave zero stale docs
 * even if the local snapshot missed legacy documents from other devices.
 */
export async function purgeOtherStockRecords(
  profile: UserProfile,
  keepIds: Iterable<string>
): Promise<string[]> {
  if (!profile.isActive || !isCentralRole(profile.role)) return [];
  const keepSet = new Set<string>();
  for (const id of keepIds) {
    keepSet.add(id);
    keepSet.add(toCloudSafeId(id, 'sku'));
  }

  const deletedDocIds: string[] = [];
  try {
    const q = query(collection(db, 'stockRecords'), where('orgScope', '==', ORG_SCOPE), limit(2000));
    const snap = await getDocs(q);
    const toDelete: Array<typeof snap.docs[number]> = [];
    snap.forEach((docSnap) => {
      if (!keepSet.has(docSnap.id) && !keepSet.has(toCloudSafeId(docSnap.id, 'sku'))) {
        toDelete.push(docSnap);
      }
    });

    const BATCH_LIMIT = 400;
    for (let i = 0; i < toDelete.length; i += BATCH_LIMIT) {
      const slice = toDelete.slice(i, i + BATCH_LIMIT);
      const batch = writeBatch(db);
      for (const d of slice) {
        batch.delete(d.ref);
        deletedDocIds.push(d.id);
      }
      await batch.commit();
    }
    return deletedDocIds;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'stockRecords');
  }
}

/**
 * Authoritatively resets stock movement fields and/or alokasiDcAwal on all
 * stockRecords documents in this org using batched writes so whitewash persists
 * immediately across reloads and all devices.
 */
export async function resetCloudStockRecords(
  profile: UserProfile,
  options: { resetItemMovements: boolean; zeroDcAwal: boolean }
): Promise<number> {
  if (!profile.isActive || !isCentralRole(profile.role)) return 0;
  if (!options.resetItemMovements && !options.zeroDcAwal) return 0;

  let resetCount = 0;
  try {
    const q = query(collection(db, 'stockRecords'), where('orgScope', '==', ORG_SCOPE), limit(2000));
    const snap = await getDocs(q);
    if (snap.empty) return 0;

    const nowIso = new Date().toISOString();
    const actorName = clampString(profile.displayName, 120, 'Admin');
    const BATCH_LIMIT = 400;

    for (let i = 0; i < snap.docs.length; i += BATCH_LIMIT) {
      const slice = snap.docs.slice(i, i + BATCH_LIMIT);
      const batch = writeBatch(db);
      for (const d of slice) {
        const prev = d.data();
        const prevVersion = Number.isFinite(Number(prev.version)) ? Number(prev.version) : 0;
        const patch: Record<string, unknown> = {
          itemUpdatedAt: clampString(nowIso, 40),
          version: Math.max(1, prevVersion + 1),
          updatedByName: actorName,
          updatedByUid: profile.uid,
          updatedAt: serverTimestamp(),
        };
        if (options.zeroDcAwal) {
          patch.alokasiDcAwal = 0;
        }
        if (options.resetItemMovements) {
          patch.alokasiDcTambahan = {};
          patch.alokasiIbt = {};
          patch.out = {};
          patch.sales = null;
          patch.fisik = null;
          patch.fisikByDate = {};
          patch.fisikAkhir = null;
          patch.soh = null;
        }
        batch.update(d.ref, patch);
        resetCount += 1;
      }
      await batch.commit();
    }
    return resetCount;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'stockRecords');
  }
}

export async function syncStockRecordDiffs(
  profile: UserProfile,
  currentItems: StockItem[],
  knownHashes: Map<string, string>,
  explicitDeletedIds: string[] = []
): Promise<Map<string, string>> {
  const nextHashes = new Map<string, string>(knownHashes);
  if (!profile.isActive || !isCentralRole(profile.role)) return knownHashes;

  const upserts: StockMutationEntry[] = [];
  const activeIds = new Set<string>();
  for (const item of currentItems) {
    const safeId = toCloudSafeId(item.id, 'sku');
    if (activeIds.has(safeId)) continue;
    activeIds.add(safeId);
    const h = hashStockItem(item);
    if (knownHashes.get(safeId) !== h) {
      upserts.push({ before: null, after: item, mode: 'replace' });
    }
  }

  const { committedHashes, deletedSafeIds } = await syncStockMutations(
    profile,
    upserts,
    explicitDeletedIds
  );
  for (const [k, v] of committedHashes.entries()) {
    nextHashes.set(k, v);
  }
  for (const d of deletedSafeIds) {
    nextHashes.delete(d);
  }
  return nextHashes;
}

// ============================================================================
// 3. Unified Operational Records (Outbound, Sales, Jastiper, Opnames, Receipts)
// ============================================================================

export function subscribeOpsRecords(
  profile: UserProfile,
  callbacks: {
    onData: (bundle: OpsRecordsBundle, hashes: Map<string, string>) => void;
    onError?: (err: Error) => void;
  }
): Unsubscribe {
  if (!profile.isActive || profile.role === 'PENDING' || profile.role === 'TRANSPORTER') {
    return () => {};
  }

  const path = 'opsRecords';
  const central = isCentralRole(profile.role);
  const scopedEventStaff = isScopedEventStaffProfile(profile);

  if (scopedEventStaff) {
    const boothIds = Array.from(new Set((profile.assignedBoothIds || []).filter(Boolean))).slice(0, 10);
    const docsByBucket = new Map<string, Array<{ id: string; data: () => DocumentData }>>();
    const emitCombined = () => {
      const merged = new Map<string, { id: string; data: () => DocumentData }>();
      for (const docs of docsByBucket.values()) {
        for (const d of docs) {
          merged.set(d.id, d);
        }
      }
      const { bundle, hashes } = parseOpsSnapshot(Array.from(merged.values()));
      callbacks.onData(bundle, hashes);
    };

    const unsubs: Unsubscribe[] = [];
    const centralQ = query(
      collection(db, path),
      where('orgScope', '==', ORG_SCOPE),
      where('recordType', 'in', [
        'OUTBOUND',
        'SALE',
        'JASTIPER_KEEP',
        'DAILY_OPNAME',
        'FINAL_OPNAME',
        'EVENT_OPNAME',
      ]),
      limit(2000)
    );
    unsubs.push(
      onSnapshot(
        centralQ,
        (snap) => {
          docsByBucket.set('__central__', snap.docs);
          emitCombined();
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, path);
          } catch (wrapped) {
            callbacks.onError?.(wrapped as Error);
          }
        }
      )
    );

    boothIds.forEach((boothId) => {
      const q = query(
        collection(db, path),
        where('orgScope', '==', ORG_SCOPE),
        where('recordType', 'in', ['BOOTH_OPNAME', 'BOOTH_RECEIPT']),
        where('boothId', '==', boothId),
        limit(200)
      );
      unsubs.push(
        onSnapshot(
          q,
          (snap) => {
            docsByBucket.set(`booth:${boothId}`, snap.docs);
            emitCombined();
          },
          (error) => {
            try {
              handleFirestoreError(error, OperationType.LIST, path);
            } catch (wrapped) {
              callbacks.onError?.(wrapped as Error);
            }
          }
        )
      );
    });

    return () => {
      for (const unsub of unsubs) unsub();
    };
  }

  if (!central && profile.role === 'STAFF_BOOTH') {
    const boothIds = Array.from(new Set((profile.assignedBoothIds || []).filter(Boolean))).slice(0, 10);
    if (boothIds.length === 0) {
      callbacks.onData(emptyOpsBundle(), new Map());
      return () => {};
    }
    const perBoothDocs = new Map<string, Array<{ id: string; data: () => DocumentData }>>();
    const unsubs = boothIds.map((boothId) => {
      const q = query(
        collection(db, path),
        where('orgScope', '==', ORG_SCOPE),
        where('recordType', 'in', ['BOOTH_OPNAME', 'BOOTH_RECEIPT']),
        where('boothId', '==', boothId),
        limit(200)
      );
      return onSnapshot(
        q,
        (snap) => {
          perBoothDocs.set(boothId, snap.docs);
          const combined: Array<{ id: string; data: () => DocumentData }> = [];
          for (const docs of perBoothDocs.values()) {
            combined.push(...docs);
          }
          const { bundle, hashes } = parseOpsSnapshot(combined);
          callbacks.onData(bundle, hashes);
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, path);
          } catch (wrapped) {
            callbacks.onError?.(wrapped as Error);
          }
        }
      );
    });
    return () => {
      for (const unsub of unsubs) unsub();
    };
  }

  const q = query(collection(db, path), where('orgScope', '==', ORG_SCOPE), limit(2500));
  return onSnapshot(
    q,
    (snap) => {
      const { bundle, hashes } = parseOpsSnapshot(snap.docs);
      callbacks.onData(bundle, hashes);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        callbacks.onError?.(wrapped as Error);
      }
    }
  );
}

export function emptyOpsBundle(): OpsRecordsBundle {
  return {
    outbounds: [],
    salesRecords: [],
    jastiperKeeps: [],
    dailyOpnames: [],
    finalOpnames: [],
    eventDailyOpnames: [],
    boothDailyOpnames: [],
    boothReceipts: [],
  };
}

function parseOpsSnapshot(
  docs: Array<{ id: string; data: () => DocumentData }>
): { bundle: OpsRecordsBundle; hashes: Map<string, string> } {
  const bundle = emptyOpsBundle();
  const hashes = new Map<string, string>();

  for (const docSnap of docs) {
    const data = docSnap.data();
    const recordType = data.recordType as OpsRecordType;
    const payload = data.payload;
    if (!payload || typeof payload !== 'object') continue;

    hashes.set(docSnap.id, hashOpsPayload(recordType, payload));

    switch (recordType) {
      case 'OUTBOUND':
        bundle.outbounds.push(payload as OutboundRecord);
        break;
      case 'SALE':
        bundle.salesRecords.push(payload as SaleRecord);
        break;
      case 'JASTIPER_KEEP':
        bundle.jastiperKeeps.push(payload as JastiperKeepRecord);
        break;
      case 'DAILY_OPNAME':
        bundle.dailyOpnames.push(payload as DailyOpnameSession);
        break;
      case 'FINAL_OPNAME':
        bundle.finalOpnames.push(payload as DailyOpnameSession);
        break;
      case 'EVENT_OPNAME':
        bundle.eventDailyOpnames.push(payload as DailyOpnameSession);
        break;
      case 'BOOTH_OPNAME':
        bundle.boothDailyOpnames.push(payload as DailyOpnameSession);
        break;
      case 'BOOTH_RECEIPT':
        bundle.boothReceipts.push(payload as BoothReceiptRecord);
        break;
      default:
        break;
    }
  }

  const byCreatedDesc = (a: { createdAt?: string; receivedAt?: string }, b: { createdAt?: string; receivedAt?: string }) =>
    String(b.createdAt || b.receivedAt || '').localeCompare(String(a.createdAt || a.receivedAt || ''));

  bundle.outbounds.sort(byCreatedDesc);
  bundle.salesRecords.sort(byCreatedDesc);
  bundle.jastiperKeeps.sort(byCreatedDesc);
  bundle.dailyOpnames.sort(byCreatedDesc);
  bundle.finalOpnames.sort(byCreatedDesc);
  bundle.eventDailyOpnames.sort(byCreatedDesc);
  bundle.boothDailyOpnames.sort(byCreatedDesc);
  bundle.boothReceipts.sort(byCreatedDesc);

  return { bundle, hashes };
}

interface FlatOpsEntry {
  safeId: string;
  recordType: OpsRecordType;
  boothId?: string;
  recordDate?: string;
  clientCreatedAt: string;
  payload: Record<string, unknown>;
}

function flattenOpsBundle(bundle: OpsRecordsBundle, allowCentral: boolean, allowedBoothIds?: Set<string>): FlatOpsEntry[] {
  const entries: FlatOpsEntry[] = [];
  const pushItem = (
    prefix: string,
    recordType: OpsRecordType,
    raw: Record<string, unknown>,
    boothId?: string,
    recordDate?: string,
    clientCreatedAt?: string
  ) => {
    if (!allowCentral) {
      if (recordType !== 'BOOTH_OPNAME' && recordType !== 'BOOTH_RECEIPT') return;
      if (!boothId || !allowedBoothIds?.has(boothId)) return;
    } else if (allowedBoothIds && (recordType === 'BOOTH_OPNAME' || recordType === 'BOOTH_RECEIPT')) {
      if (!boothId || !allowedBoothIds.has(boothId)) return;
    }
    const rawId = String(raw.id || '');
    if (!rawId) return;
    const safeId = toCloudSafeId(`${prefix}_${rawId}`, prefix, 120);
    entries.push({
      safeId,
      recordType,
      boothId: boothId ? clampString(boothId, 64) : undefined,
      recordDate: recordDate ? clampString(recordDate, 40) : undefined,
      clientCreatedAt: clampString(clientCreatedAt || new Date().toISOString(), 40),
      payload: stripUndefinedDeep(raw),
    });
  };

  for (const o of bundle.outbounds) {
    pushItem('out', 'OUTBOUND', o as unknown as Record<string, unknown>, o.targetBoothId, o.dateSlot, o.createdAt);
  }
  for (const s of bundle.salesRecords) {
    pushItem('sale', 'SALE', s as unknown as Record<string, unknown>, undefined, s.saleDateSlot, s.createdAt);
  }
  for (const k of bundle.jastiperKeeps) {
    pushItem('kjp', 'JASTIPER_KEEP', k as unknown as Record<string, unknown>, undefined, k.dateSlot, k.createdAt);
  }
  for (const d of bundle.dailyOpnames) {
    pushItem('dop', 'DAILY_OPNAME', d as unknown as Record<string, unknown>, d.boothId, d.opnameDate, d.createdAt);
  }
  for (const f of bundle.finalOpnames) {
    pushItem('fop', 'FINAL_OPNAME', f as unknown as Record<string, unknown>, f.boothId, f.opnameDate, f.createdAt);
  }
  for (const e of bundle.eventDailyOpnames) {
    pushItem('eop', 'EVENT_OPNAME', e as unknown as Record<string, unknown>, e.boothId, e.opnameDate, e.createdAt);
  }
  for (const b of bundle.boothDailyOpnames) {
    pushItem('bop', 'BOOTH_OPNAME', b as unknown as Record<string, unknown>, b.boothId, b.opnameDate, b.createdAt);
  }
  for (const r of bundle.boothReceipts) {
    pushItem('brc', 'BOOTH_RECEIPT', r as unknown as Record<string, unknown>, r.boothId, r.receivedDate, r.receivedAt);
  }

  return entries;
}

export async function syncOpsRecordsDiffs(
  profile: UserProfile,
  bundle: OpsRecordsBundle,
  knownHashes: Map<string, string>
): Promise<Map<string, string>> {
  if (!profile.isActive || profile.role === 'PENDING' || profile.role === 'TRANSPORTER') {
    return knownHashes;
  }

  const central = isCentralRole(profile.role);
  const scopedEventStaff = isScopedEventStaffProfile(profile);
  const allowedBoothIds =
    !central || scopedEventStaff
      ? new Set((profile.assignedBoothIds || []).filter(Boolean))
      : undefined;
  const entries = flattenOpsBundle(bundle, central, allowedBoothIds);
  const nextHashes = new Map<string, string>();
  const activeIds = new Set<string>();

  const toUpsert: Array<{ entry: FlatOpsEntry; isNew: boolean }> = [];
  for (const entry of entries) {
    if (activeIds.has(entry.safeId)) continue;
    activeIds.add(entry.safeId);
    const h = hashOpsPayload(entry.recordType, entry.payload);
    nextHashes.set(entry.safeId, h);
    if (knownHashes.get(entry.safeId) !== h) {
      toUpsert.push({ entry, isNew: !knownHashes.has(entry.safeId) });
    }
  }

  const toDelete: string[] = [];
  if (central) {
    for (const prevId of knownHashes.keys()) {
      if (!activeIds.has(prevId)) {
        if (scopedEventStaff && (prevId.startsWith('bop_') || prevId.startsWith('brc_'))) {
          continue;
        }
        toDelete.push(prevId);
      }
    }
  }

  if (toUpsert.length === 0 && toDelete.length === 0) {
    return nextHashes;
  }

  const CHUNK_SIZE = 350;
  const batches: Array<ReturnType<typeof writeBatch>> = [];
  let currentBatch = writeBatch(db);
  let countInBatch = 0;

  const pushOp = (fn: (b: ReturnType<typeof writeBatch>) => void) => {
    if (countInBatch === 0 || countInBatch >= CHUNK_SIZE) {
      currentBatch = writeBatch(db);
      batches.push(currentBatch);
      countInBatch = 0;
    }
    fn(currentBatch);
    countInBatch += 1;
  };

  for (const { entry, isNew } of toUpsert) {
    const ref = doc(db, 'opsRecords', entry.safeId);
    const updateBody: Record<string, unknown> = {
      payload: entry.payload,
      clientCreatedAt: entry.clientCreatedAt,
      updatedByUid: profile.uid,
      updatedAt: serverTimestamp(),
    };
    if (entry.boothId) updateBody.boothId = entry.boothId;
    if (entry.recordDate) updateBody.recordDate = entry.recordDate;

    pushOp((b) => {
      if (isNew) {
        b.set(ref, {
          id: entry.safeId,
          recordType: entry.recordType,
          ...updateBody,
          orgScope: ORG_SCOPE,
          createdByUid: profile.uid,
          createdAt: serverTimestamp(),
        });
      } else {
        b.update(ref, updateBody);
      }
    });
  }

  for (const delId of toDelete) {
    pushOp((b) => b.delete(doc(db, 'opsRecords', delId)));
  }

  try {
    for (const batch of batches) {
      await batch.commit();
    }
    return nextHashes;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'opsRecords');
  }
}

/**
 * Authoritatively deletes opsRecords documents matching the given record types
 * using batched writes so Event Whitewash never leaves stale sales, outbounds,
 * opnames, or receipts behind in Firestore.
 */
export async function purgeOpsRecordsByTypes(
  profile: UserProfile,
  recordTypes: OpsRecordType[]
): Promise<string[]> {
  if (!profile.isActive || !isCentralRole(profile.role) || recordTypes.length === 0) return [];
  const typeSet = new Set<OpsRecordType>(recordTypes);
  const deletedDocIds: string[] = [];

  try {
    const BATCH_LIMIT = 400;
    while (true) {
      const q = query(collection(db, 'opsRecords'), where('orgScope', '==', ORG_SCOPE), limit(1000));
      const snap = await getDocs(q);
      const toDelete = snap.docs.filter((d) => typeSet.has(d.data().recordType as OpsRecordType));
      if (toDelete.length === 0) break;

      for (let i = 0; i < toDelete.length; i += BATCH_LIMIT) {
        const slice = toDelete.slice(i, i + BATCH_LIMIT);
        const batch = writeBatch(db);
        for (const d of slice) {
          batch.delete(d.ref);
          deletedDocIds.push(d.id);
        }
        await batch.commit();
      }
      if (snap.docs.length < 1000) break;
    }
    return deletedDocIds;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'opsRecords');
  }
}

