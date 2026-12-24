import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { ORG_SCOPE } from './fullCloudSync';
import type { UserProfile } from '../types/multiStorage';

export const LEGACY_STORE_ID = 'store-toko-1';
export const LEGACY_DEFAULT_CODE = 'TOKO-01';
const ACTIVE_STORE_KEY = 'kartustok_active_store_v1';
const ADMIN_HUB_VIEW_KEY = 'kartustok_admin_hub_open_v1';
const MAX_STATE_JSON_CHARS = 790000;

export type StoreStatus = 'ACTIVE' | 'ARCHIVED';
export type StoreStorageMode = 'legacy' | 'scoped';
export type StoreStateId = 'stock' | 'ops' | 'shipments' | 'meta';
export type JoinRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface StoreWorkspace {
  id: string;
  code: string;
  name: string;
  city: string;
  accentColor: string;
  status: StoreStatus;
  storageMode: StoreStorageMode;
  allowedEmails: string[];
  skuCount: number;
  shipmentCount: number;
  saleCount: number;
  notes: string;
  createdByUid?: string;
  updatedAt?: string;
}

export interface StoreCodeInfo {
  code: string;
  storeId: string;
  name: string;
  status: StoreStatus;
}

export interface StoreJoinRequest {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  storeId: string;
  storeCode: string;
  storeName: string;
  note: string;
  status: JoinRequestStatus;
  createdAt?: string;
}

export const STORE_ACCENT_OPTIONS = [
  '#1d4ed8',
  '#047857',
  '#4338ca',
  '#be123c',
  '#b45309',
  '#0f766e',
  '#6d28d9',
  '#0e7490',
];

export function buildDefaultLegacyStorePlaceholder(): StoreWorkspace {
  return {
    id: LEGACY_STORE_ID,
    code: LEGACY_DEFAULT_CODE,
    name: 'Toko 1',
    city: '',
    accentColor: STORE_ACCENT_OPTIONS[0],
    status: 'ACTIVE',
    storageMode: 'legacy',
    allowedEmails: [],
    skuCount: 0,
    shipmentCount: 0,
    saleCount: 0,
    notes: 'Ruang kerja untuk data yang sudah berjalan sebelumnya (bebas diubah nama & kodenya).',
  };
}

export function normalizeStoreCode(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
}

export function isValidStoreId(id: string): boolean {
  return /^store-[a-z0-9\-]{3,42}$/.test(id);
}

export function isValidStoreCode(code: string): boolean {
  return /^[A-Z0-9\-]{2,24}$/.test(code);
}

export function generateStoreId(name: string): string {
  const slug = String(name || 'toko')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  const rand = Math.random().toString(36).slice(2, 6);
  return `store-${slug || 'toko'}-${rand}`.slice(0, 46);
}

export function getStoredActiveStoreId(): string | null {
  try {
    const raw = localStorage.getItem(ACTIVE_STORE_KEY);
    if (!raw) return null;
    return isValidStoreId(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function setStoredActiveStoreId(storeId: string | null): void {
  try {
    if (!storeId) {
      localStorage.removeItem(ACTIVE_STORE_KEY);
      return;
    }
    if (isValidStoreId(storeId)) {
      localStorage.setItem(ACTIVE_STORE_KEY, storeId);
    }
  } catch {
    // ignore storage quota errors
  }
}

export function getStoredAdminHubPreference(): boolean {
  try {
    return localStorage.getItem(ADMIN_HUB_VIEW_KEY) !== '0';
  } catch {
    return true;
  }
}

export function setStoredAdminHubPreference(openHub: boolean): void {
  try {
    localStorage.setItem(ADMIN_HUB_VIEW_KEY, openHub ? '1' : '0');
  } catch {
    // ignore
  }
}

/**
 * Returns localStorage key scoped to the given store.
 * For the existing dataset (`storageMode === 'legacy'`), returns the exact legacy key untouched.
 */
export function getStoreScopedStorageKey(
  baseKey: string,
  storeId: string,
  storageMode: StoreStorageMode
): string {
  if (storageMode === 'legacy' || storeId === LEGACY_STORE_ID) {
    return baseKey;
  }
  return `kartustok_store__${storeId}__${baseKey}`;
}

function sanitizeEmailList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(
      raw
        .map((e) => String(e || '').trim().toLowerCase())
        .filter((e) => e.length >= 3 && e.length <= 120 && e.includes('@'))
    )
  ).slice(0, 60);
}

function sanitizeStoreDoc(id: string, data: DocumentData): StoreWorkspace {
  return {
    id,
    code: normalizeStoreCode(data.code || LEGACY_DEFAULT_CODE) || LEGACY_DEFAULT_CODE,
    name: String(data.name || 'Toko').trim().slice(0, 80),
    city: String(data.city || '').trim().slice(0, 80),
    accentColor:
      typeof data.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(data.accentColor)
        ? data.accentColor
        : STORE_ACCENT_OPTIONS[0],
    status: data.status === 'ARCHIVED' ? 'ARCHIVED' : 'ACTIVE',
    storageMode: data.storageMode === 'legacy' ? 'legacy' : 'scoped',
    allowedEmails: sanitizeEmailList(data.allowedEmails),
    skuCount: typeof data.skuCount === 'number' && data.skuCount >= 0 ? Math.round(data.skuCount) : 0,
    shipmentCount:
      typeof data.shipmentCount === 'number' && data.shipmentCount >= 0
        ? Math.round(data.shipmentCount)
        : 0,
    saleCount:
      typeof data.saleCount === 'number' && data.saleCount >= 0 ? Math.round(data.saleCount) : 0,
    notes: String(data.notes || '').trim().slice(0, 300),
    createdByUid: typeof data.createdByUid === 'string' ? data.createdByUid : undefined,
    updatedAt: typeof data.clientUpdatedAt === 'string' ? data.clientUpdatedAt : undefined,
  };
}

export function subscribeStores(
  userProfile: UserProfile,
  onData: (stores: StoreWorkspace[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const isAdmin = userProfile.role === 'SUPER_ADMIN';
  const emailLower = String(userProfile.email || '').trim().toLowerCase();

  const q = isAdmin
    ? query(collection(db, 'stores'), where('orgScope', '==', ORG_SCOPE))
    : query(
        collection(db, 'stores'),
        where('orgScope', '==', ORG_SCOPE),
        where('allowedEmails', 'array-contains', emailLower)
      );

  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => sanitizeStoreDoc(d.id, d.data()))
        .sort((a, b) => {
          if (a.status !== b.status) return a.status === 'ACTIVE' ? -1 : 1;
          return a.name.localeCompare(b.name, 'id');
        });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'stores');
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export async function lookupStoreByCode(rawCode: string): Promise<StoreCodeInfo | null> {
  const code = normalizeStoreCode(rawCode);
  if (!isValidStoreCode(code)) return null;
  try {
    const snap = await getDoc(doc(db, 'storeCodes', code));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      code: normalizeStoreCode(d.code || code),
      storeId: String(d.storeId || ''),
      name: String(d.name || 'Toko').trim(),
      status: d.status === 'ARCHIVED' ? 'ARCHIVED' : 'ACTIVE',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `storeCodes/${code}`);
    throw error;
  }
}

export async function saveStoreWorkspace(
  actor: UserProfile,
  store: StoreWorkspace,
  options: { isNew: boolean; previousCode?: string }
): Promise<StoreWorkspace> {
  const safeId = isValidStoreId(store.id) ? store.id : generateStoreId(store.name);
  const cleanCode = normalizeStoreCode(store.code);
  if (!isValidStoreCode(cleanCode)) {
    throw new Error('Kode Toko minimal 2 karakter (hanya huruf, angka, dan tanda hubung).');
  }
  const cleanName = String(store.name || '').trim().slice(0, 80);
  if (!cleanName) {
    throw new Error('Nama Toko wajib diisi.');
  }

  // Ensure code is unique across stores
  const codeRef = doc(db, 'storeCodes', cleanCode);
  let existingCodeSnap;
  try {
    existingCodeSnap = await getDoc(codeRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `storeCodes/${cleanCode}`);
    throw error;
  }
  if (existingCodeSnap.exists()) {
    const holderId = String(existingCodeSnap.data().storeId || '');
    if (holderId && holderId !== safeId) {
      throw new Error(`Kode Toko "${cleanCode}" sudah dipakai toko lain. Gunakan kode lain.`);
    }
  }

  const nowIso = new Date().toISOString();
  const allowedEmails = sanitizeEmailList(store.allowedEmails);
  const payload = {
    id: safeId,
    code: cleanCode,
    name: cleanName,
    city: String(store.city || '').trim().slice(0, 80),
    accentColor: /^#[0-9a-fA-F]{6}$/.test(store.accentColor)
      ? store.accentColor
      : STORE_ACCENT_OPTIONS[0],
    status: (store.status === 'ARCHIVED' ? 'ARCHIVED' : 'ACTIVE') as StoreStatus,
    storageMode: (store.storageMode === 'legacy' ? 'legacy' : 'scoped') as StoreStorageMode,
    allowedEmails,
    skuCount: Math.max(0, Math.round(store.skuCount || 0)),
    shipmentCount: Math.max(0, Math.round(store.shipmentCount || 0)),
    saleCount: Math.max(0, Math.round(store.saleCount || 0)),
    notes: String(store.notes || '').trim().slice(0, 300),
    orgScope: ORG_SCOPE,
    createdByUid: options.isNew ? actor.uid : store.createdByUid || actor.uid,
    updatedByUid: actor.uid,
    clientUpdatedAt: nowIso,
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'stores', safeId), payload);
    batch.set(codeRef, {
      code: cleanCode,
      storeId: safeId,
      name: cleanName,
      status: payload.status,
      orgScope: ORG_SCOPE,
      updatedByUid: actor.uid,
      clientUpdatedAt: nowIso,
      updatedAt: serverTimestamp(),
    });
    const prevCodeClean = options.previousCode ? normalizeStoreCode(options.previousCode) : '';
    if (prevCodeClean && prevCodeClean !== cleanCode && isValidStoreCode(prevCodeClean)) {
      batch.delete(doc(db, 'storeCodes', prevCodeClean));
    }
    await batch.commit();

    return {
      ...store,
      id: safeId,
      code: cleanCode,
      name: cleanName,
      city: payload.city,
      accentColor: payload.accentColor,
      status: payload.status,
      storageMode: payload.storageMode,
      allowedEmails,
      skuCount: payload.skuCount,
      shipmentCount: payload.shipmentCount,
      saleCount: payload.saleCount,
      notes: payload.notes,
      createdByUid: payload.createdByUid,
      updatedAt: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `stores/${safeId}`);
    throw error;
  }
}

export async function updateStoreSummaryMetrics(
  actorUid: string,
  storeId: string,
  metrics: { skuCount: number; shipmentCount: number; saleCount: number }
): Promise<void> {
  if (!isValidStoreId(storeId)) return;
  try {
    await updateDoc(doc(db, 'stores', storeId), {
      skuCount: Math.max(0, Math.round(metrics.skuCount)),
      shipmentCount: Math.max(0, Math.round(metrics.shipmentCount)),
      saleCount: Math.max(0, Math.round(metrics.saleCount)),
      updatedByUid: actorUid,
      clientUpdatedAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-critical summary counter update; ignore silently
  }
}

export async function deleteStoreWorkspace(store: StoreWorkspace): Promise<void> {
  if (store.storageMode === 'legacy') {
    throw new Error('Toko dengan data bawaan sebelumnya tidak bisa dihapus dari sini demi keamanan data.');
  }
  const stateIds: StoreStateId[] = ['stock', 'ops', 'shipments', 'meta'];
  for (const sid of stateIds) {
    try {
      await deleteDoc(doc(db, 'stores', store.id, 'state', sid));
    } catch {
      // ignore missing doc
    }
  }
  const batch = writeBatch(db);
  batch.delete(doc(db, 'stores', store.id));
  if (isValidStoreCode(store.code)) {
    batch.delete(doc(db, 'storeCodes', store.code));
  }
  await batch.commit();
}

export function subscribeStoreStateDoc<T>(
  storeId: string,
  stateId: StoreStateId,
  onData: (payload: T | null, version: number, rawHash: string) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'stores', storeId, 'state', stateId),
    (snap) => {
      if (!snap.exists()) {
        onData(null, 0, '');
        return;
      }
      const d = snap.data();
      const rawJson = typeof d.payloadJson === 'string' ? d.payloadJson : '';
      const version = typeof d.version === 'number' ? d.version : 1;
      if (!rawJson) {
        onData(null, version, '');
        return;
      }
      try {
        onData(JSON.parse(rawJson) as T, version, rawJson);
      } catch {
        onData(null, version, '');
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, `stores/${storeId}/state/${stateId}`);
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export async function saveStoreStateDoc<T>(
  actorUid: string,
  storeId: string,
  stateId: StoreStateId,
  payload: T,
  nextVersion: number
): Promise<string> {
  if (!isValidStoreId(storeId)) {
    throw new Error('ID toko tidak valid.');
  }
  const serialized = JSON.stringify(payload);
  if (serialized.length > MAX_STATE_JSON_CHARS) {
    throw new Error(
      `Data ${stateId} pada toko ini melebihi batas ukuran cloud (~780 KB). Arsipkan atau bersihkan riwayat lama terlebih dahulu.`
    );
  }
  const nowIso = new Date().toISOString();
  try {
    await setDoc(doc(db, 'stores', storeId, 'state', stateId), {
      storeId,
      stateId,
      payloadJson: serialized,
      version: Math.max(1, Math.round(nextVersion)),
      orgScope: ORG_SCOPE,
      updatedByUid: actorUid,
      clientUpdatedAt: nowIso,
      updatedAt: serverTimestamp(),
    });
    return serialized;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `stores/${storeId}/state/${stateId}`);
    throw error;
  }
}

export function subscribeJoinRequests(
  userProfile: UserProfile,
  onData: (list: StoreJoinRequest[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const isAdmin = userProfile.role === 'SUPER_ADMIN';
  const q = isAdmin
    ? query(collection(db, 'storeJoinRequests'), where('orgScope', '==', ORG_SCOPE))
    : query(
        collection(db, 'storeJoinRequests'),
        where('orgScope', '==', ORG_SCOPE),
        where('uid', '==', userProfile.uid)
      );

  return onSnapshot(
    q,
    (snap) => {
      const list: StoreJoinRequest[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            uid: String(data.uid || ''),
            email: String(data.email || ''),
            displayName: String(data.displayName || 'Anggota Tim'),
            storeId: String(data.storeId || ''),
            storeCode: String(data.storeCode || ''),
            storeName: String(data.storeName || ''),
            note: String(data.note || ''),
            status:
              data.status === 'APPROVED' || data.status === 'REJECTED'
                ? (data.status as JoinRequestStatus)
                : 'PENDING',
          };
        })
        .sort((a, b) => (a.status === b.status ? 0 : a.status === 'PENDING' ? -1 : 1));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'storeJoinRequests');
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export function subscribeStoreJoinRequestsForStore(
  storeId: string,
  onData: (list: StoreJoinRequest[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'storeJoinRequests'),
    where('orgScope', '==', ORG_SCOPE),
    where('storeId', '==', storeId)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: StoreJoinRequest[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            uid: String(data.uid || ''),
            email: String(data.email || ''),
            displayName: String(data.displayName || 'Anggota Tim'),
            storeId: String(data.storeId || ''),
            storeCode: String(data.storeCode || ''),
            storeName: String(data.storeName || ''),
            note: String(data.note || ''),
            status:
              data.status === 'APPROVED' || data.status === 'REJECTED'
                ? (data.status as JoinRequestStatus)
                : 'PENDING',
          };
        })
        .sort((a, b) => (a.status === b.status ? 0 : a.status === 'PENDING' ? -1 : 1));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'storeJoinRequests');
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export function subscribeTeamUsersForStore(
  storeId: string,
  onData: (users: UserProfile[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!isValidStoreId(storeId)) {
    onData([]);
    return () => {};
  }
  const q = query(
    collection(db, 'users'),
    where('orgScope', '==', ORG_SCOPE),
    where('storeId', '==', storeId),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: UserProfile[] = snap.docs.map((d) => {
        const data = d.data();
        const rawStoreId = typeof data.storeId === 'string' ? data.storeId.trim() : '';
        return {
          uid: String(data.uid || d.id),
          email: String(data.email || ''),
          displayName: String(data.displayName || 'Petugas'),
          role: (data.role || 'PENDING') as UserProfile['role'],
          assignedBoothIds: Array.isArray(data.assignedBoothIds)
            ? data.assignedBoothIds.map((id) => String(id)).filter(Boolean)
            : [],
          storeId: rawStoreId || undefined,
          isActive: data.isActive !== false,
          orgScope: ORG_SCOPE,
        };
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'users');
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export async function updateStoreMemberAuthorization(
  targetUid: string,
  role: UserProfile['role'],
  assignedBoothIds: string[],
  storeId: string,
  isActive = true
): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    const cleanBooths =
      role === 'STAFF_BOOTH'
        ? Array.from(new Set(assignedBoothIds.filter(Boolean))).slice(0, 20)
        : [];
    const payload: Record<string, unknown> = {
      role,
      assignedBoothIds: cleanBooths,
      isActive,
      updatedAt: serverTimestamp(),
    };
    if (isValidStoreId(storeId)) {
      payload.storeId = storeId;
    }
    await updateDoc(doc(db, 'users', targetUid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
    throw error;
  }
}

export async function syncStoreMembersStoreId(
  store: StoreWorkspace,
  allUsers: UserProfile[],
  allStores: StoreWorkspace[] = []
): Promise<number> {
  if (!isValidStoreId(store.id)) return 0;
  const emailSet = new Set(store.allowedEmails.map((e) => e.trim().toLowerCase()));
  const storeAllowedMap = new Map<string, Set<string>>();
  allStores.forEach((s) => {
    storeAllowedMap.set(
      s.id,
      new Set(s.allowedEmails.map((e) => e.trim().toLowerCase()))
    );
  });

  const targets = allUsers.filter((u) => {
    if (u.role === 'SUPER_ADMIN') return false;
    const emailLower = (u.email || '').trim().toLowerCase();
    if (!emailSet.has(emailLower)) return false;
    if (u.storeId === store.id) return false;
    if (!u.storeId) return true;
    const prevStoreEmails = storeAllowedMap.get(u.storeId);
    return !prevStoreEmails || !prevStoreEmails.has(emailLower);
  });

  if (targets.length === 0) return 0;
  const batch = writeBatch(db);
  targets.slice(0, 400).forEach((u) => {
    batch.update(doc(db, 'users', u.uid), {
      storeId: store.id,
      updatedAt: serverTimestamp(),
    });
  });
  await batch.commit();
  return Math.min(targets.length, 400);
}

export async function syncUsersStoreIdsForStores(
  stores: StoreWorkspace[],
  allUsers: UserProfile[]
): Promise<number> {
  const emailToStoreId = new Map<string, string>();
  const storeAllowedMap = new Map<string, Set<string>>();
  stores.forEach((s) => {
    if (!isValidStoreId(s.id)) return;
    const set = new Set<string>();
    s.allowedEmails.forEach((raw) => {
      const e = raw.trim().toLowerCase();
      if (!e) return;
      set.add(e);
      if (!emailToStoreId.has(e)) {
        emailToStoreId.set(e, s.id);
      }
    });
    storeAllowedMap.set(s.id, set);
  });

  const updates: Array<{ uid: string; storeId: string }> = [];
  allUsers.forEach((u) => {
    if (u.role === 'SUPER_ADMIN') return;
    const emailLower = (u.email || '').trim().toLowerCase();
    if (!emailLower) return;
    if (u.storeId && storeAllowedMap.get(u.storeId)?.has(emailLower)) return;
    const matchedStoreId = emailToStoreId.get(emailLower);
    if (matchedStoreId && matchedStoreId !== u.storeId) {
      updates.push({ uid: u.uid, storeId: matchedStoreId });
    }
  });

  if (updates.length === 0) return 0;
  const batch = writeBatch(db);
  updates.slice(0, 400).forEach((item) => {
    batch.update(doc(db, 'users', item.uid), {
      storeId: item.storeId,
      updatedAt: serverTimestamp(),
    });
  });
  await batch.commit();
  return Math.min(updates.length, 400);
}

export async function submitStoreJoinRequest(
  user: { uid: string; email: string; displayName: string },
  storeInfo: StoreCodeInfo,
  note: string
): Promise<void> {
  const emailLower = String(user.email || '').trim().toLowerCase();
  const safeReqId = `req-${user.uid.slice(0, 12)}-${storeInfo.storeId.slice(0, 18)}`;
  try {
    await setDoc(doc(db, 'storeJoinRequests', safeReqId), {
      id: safeReqId,
      uid: user.uid,
      email: emailLower,
      displayName: String(user.displayName || emailLower.split('@')[0] || 'Staf Toko').slice(0, 120),
      storeId: storeInfo.storeId,
      storeCode: storeInfo.code,
      storeName: storeInfo.name.slice(0, 80),
      note: String(note || '').trim().slice(0, 200),
      status: 'PENDING',
      orgScope: ORG_SCOPE,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `storeJoinRequests/${safeReqId}`);
    throw error;
  }
}

export async function approveStoreJoinRequest(
  actor: UserProfile,
  req: StoreJoinRequest,
  targetStore: StoreWorkspace,
  assignedRole: UserProfile['role'] = 'STAFF_BOOTH',
  assignedBoothIds: string[] = []
): Promise<void> {
  const emailLower = req.email.trim().toLowerCase();
  const nextEmails = sanitizeEmailList([...targetStore.allowedEmails, emailLower]);
  const nowIso = new Date().toISOString();
  const safeRole = assignedRole === 'SUPER_ADMIN' ? 'SUPERVISOR_EVENT' : assignedRole;
  const cleanBooths =
    safeRole === 'STAFF_BOOTH'
      ? Array.from(new Set(assignedBoothIds.filter(Boolean))).slice(0, 20)
      : [];

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'stores', targetStore.id), {
      allowedEmails: nextEmails,
      updatedByUid: actor.uid,
      clientUpdatedAt: nowIso,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'storeJoinRequests', req.id), {
      status: 'APPROVED',
      updatedAt: serverTimestamp(),
    });
    const targetUserRef = doc(db, 'users', req.uid);
    const targetUserSnap = await getDoc(targetUserRef);
    if (
      targetUserSnap.exists() &&
      targetUserSnap.id !== actor.uid &&
      targetUserSnap.data().role !== 'SUPER_ADMIN'
    ) {
      batch.update(targetUserRef, {
        role: safeRole,
        assignedBoothIds: cleanBooths,
        storeId: targetStore.id,
        isActive: true,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `storeJoinRequests/${req.id}`);
    throw error;
  }
}

export async function rejectStoreJoinRequest(reqId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'storeJoinRequests', reqId), {
      status: 'REJECTED',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `storeJoinRequests/${reqId}`);
    throw error;
  }
}
