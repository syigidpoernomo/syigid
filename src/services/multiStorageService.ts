import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type {
  CourierShipment,
  PlacePoint,
  ShipmentDestinationType,
  ShipmentEventReceipt,
  ShipmentStatus,
  StockItem,
  TrackingLog,
  TransporterTaskType,
} from '../types/stock';
import {
  mergeRoleConfigs,
  normalizeBrandKeywords,
  type AuditLogEntry,
  type BoothSkuConfigMap,
  type CloudWhitewashMeta,
  type InventoryBalance,
  type LocationType,
  type MasterProduct,
  type ReceiptConditionStatus,
  type RoleConfigMap,
  type RoleCustomConfig,
  type TransferDocument,
  type TransferFlowType,
  type TransferLineItem,
  type UserProfile,
  type UserRole,
  type WarehouseLocation,
} from '../types/multiStorage';

export const ORG_SCOPE = 'kartustok-internal' as const;
export const BOOTSTRAP_SUPER_ADMIN_EMAIL = 'syigidpoernomo@gmail.com';
export const DEFAULT_TOKO_ID = 'gudang-toko';
export const DEFAULT_EVENT_WAREHOUSE_ID = 'gudang-event-utama';

function clampString(val: unknown, maxLen: number, fallback = ''): string {
  const raw = typeof val === 'string' ? val.trim() : '';
  const s = raw || fallback;
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

export function toSafeId(raw: string, maxLen = 60): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  const base = cleaned || `id-${Date.now()}`;
  return base.slice(0, maxLen);
}

function timestampToIso(val: unknown): string | undefined {
  if (!val) return undefined;
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null && 'toDate' in val) {
    try {
      return (val as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function mapUserProfile(data: DocumentData): UserProfile {
  const rawStoreId = typeof data.storeId === 'string' ? data.storeId.trim() : '';
  return {
    uid: String(data.uid || ''),
    email: String(data.email || ''),
    displayName: String(data.displayName || 'Staff'),
    role: (data.role as UserRole) || 'PENDING',
    assignedBoothIds: Array.isArray(data.assignedBoothIds) ? data.assignedBoothIds.map(String) : [],
    storeId: rawStoreId || undefined,
    isActive: Boolean(data.isActive),
    orgScope: ORG_SCOPE,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function mapLocation(data: DocumentData): WarehouseLocation {
  return {
    id: String(data.id || ''),
    code: String(data.code || ''),
    name: String(data.name || ''),
    type: (data.type as LocationType) || 'BOOTH',
    address: String(data.address || ''),
    eventId: typeof data.eventId === 'string' ? data.eventId : undefined,
    eventName: typeof data.eventName === 'string' ? data.eventName : undefined,
    isActive: Boolean(data.isActive),
    hasOwnEventStorage:
      typeof data.hasOwnEventStorage === 'boolean' ? data.hasOwnEventStorage : undefined,
    orgScope: ORG_SCOPE,
    createdByUid: String(data.createdByUid || ''),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function mapProduct(data: DocumentData): MasterProduct {
  return {
    id: String(data.id || ''),
    barcode: String(data.barcode || ''),
    plu: String(data.plu || ''),
    namaBarang: String(data.namaBarang || ''),
    unit: String(data.unit || 'pcs'),
    isActive: Boolean(data.isActive),
    orgScope: ORG_SCOPE,
    createdByUid: String(data.createdByUid || ''),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function mapBalance(data: DocumentData): InventoryBalance {
  return {
    id: String(data.id || ''),
    locationId: String(data.locationId || ''),
    locationType: (data.locationType as LocationType) || 'EVENT',
    eventId: typeof data.eventId === 'string' ? data.eventId : undefined,
    eventName: typeof data.eventName === 'string' ? data.eventName : undefined,
    productId: String(data.productId || ''),
    plu: String(data.plu || ''),
    barcode: String(data.barcode || ''),
    namaBarang: String(data.namaBarang || ''),
    physicalQty: Number(data.physicalQty) || 0,
    inTransitQty: Number(data.inTransitQty) || 0,
    orgScope: ORG_SCOPE,
    updatedByUid: String(data.updatedByUid || ''),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function mapTransfer(data: DocumentData): TransferDocument {
  return {
    id: String(data.id || ''),
    docNumber: String(data.docNumber || ''),
    qrPayload: typeof data.qrPayload === 'string' ? data.qrPayload : undefined,
    eventId: typeof data.eventId === 'string' ? data.eventId : undefined,
    eventCode: typeof data.eventCode === 'string' ? data.eventCode : undefined,
    eventName: typeof data.eventName === 'string' ? data.eventName : undefined,
    flowType: (data.flowType as TransferFlowType) || 'EVENT_TO_BOOTH',
    fromLocationId: String(data.fromLocationId || ''),
    fromLocationName: String(data.fromLocationName || ''),
    toLocationId: String(data.toLocationId || ''),
    toLocationName: String(data.toLocationName || ''),
    transferDate: String(data.transferDate || ''),
    senderUid: String(data.senderUid || ''),
    senderName: String(data.senderName || ''),
    receiverUid: String(data.receiverUid || ''),
    receiverName: String(data.receiverName || ''),
    status: data.status || 'IN_TRANSIT',
    items: Array.isArray(data.items) ? (data.items as TransferLineItem[]) : [],
    totalSentQty: Number(data.totalSentQty) || 0,
    totalReceivedQty: Number(data.totalReceivedQty) || 0,
    totalInTransitQty: Number(data.totalInTransitQty) || 0,
    totalDiscrepancyQty: Number(data.totalDiscrepancyQty) || 0,
    isSpecialCorrection:
      typeof data.isSpecialCorrection === 'boolean' ? data.isSpecialCorrection : undefined,
    deliveryMode:
      data.deliveryMode === 'TRANSPORTER' || data.deliveryMode === 'INTERNAL'
        ? data.deliveryMode
        : undefined,
    linkedShipmentId:
      typeof data.linkedShipmentId === 'string' ? data.linkedShipmentId : undefined,
    linkedShipmentResi:
      typeof data.linkedShipmentResi === 'string' ? data.linkedShipmentResi : undefined,
    dispatchProof: data.dispatchProof || {
      suratJalanNo: '',
      notes: '',
      dispatchedAt: '',
    },
    receiptProof: data.receiptProof || undefined,
    discrepancyResolution: data.discrepancyResolution || undefined,
    cancelInfo: data.cancelInfo || undefined,
    orgScope: ORG_SCOPE,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function mapAuditLog(data: DocumentData): AuditLogEntry {
  return {
    id: String(data.id || ''),
    actionType: data.actionType || 'STOCK_ADJUSTMENT',
    eventId: typeof data.eventId === 'string' ? data.eventId : undefined,
    eventName: typeof data.eventName === 'string' ? data.eventName : undefined,
    locationId: String(data.locationId || ''),
    locationName: String(data.locationName || ''),
    productId: String(data.productId || ''),
    productName: String(data.productName || ''),
    referenceDocNumber: String(data.referenceDocNumber || ''),
    deltaPhysical: Number(data.deltaPhysical) || 0,
    deltaInTransit: Number(data.deltaInTransit) || 0,
    afterPhysical: Number(data.afterPhysical) || 0,
    afterInTransit: Number(data.afterInTransit) || 0,
    actorUid: String(data.actorUid || ''),
    actorName: String(data.actorName || ''),
    actorRole: String(data.actorRole || ''),
    reason: String(data.reason || ''),
    orgScope: ORG_SCOPE,
    timestamp: timestampToIso(data.timestamp),
  };
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export function isCentralRole(role: UserRole): boolean {
  return (
    role === 'SUPER_ADMIN' ||
    role === 'ADMIN_GUDANG_TOKO' ||
    role === 'STAFF_GUDANG_EVENT' ||
    role === 'SUPERVISOR_EVENT'
  );
}

function isScopedEventStaff(profile?: UserProfile | null): boolean {
  return Boolean(
    profile &&
      profile.role === 'STAFF_GUDANG_EVENT' &&
      Array.isArray(profile.assignedBoothIds) &&
      profile.assignedBoothIds.filter(Boolean).length > 0
  );
}

/**
 * Ensures authenticated Google user has a valid /users/{uid} document.
 */
export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return mapUserProfile(snap.data());
    }
    const email = clampString(user.email || '', 200);
    const displayName = clampString(
      user.displayName || email.split('@')[0] || 'Petugas',
      120,
      'Petugas'
    );
    const isBootstrapAdmin = email.toLowerCase() === BOOTSTRAP_SUPER_ADMIN_EMAIL;
    const role: UserRole = isBootstrapAdmin ? 'SUPER_ADMIN' : 'PENDING';

    const payload = {
      uid: user.uid,
      email,
      displayName,
      role,
      assignedBoothIds: [] as string[],
      isActive: true,
      orgScope: ORG_SCOPE,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return {
      uid: user.uid,
      email,
      displayName,
      role,
      assignedBoothIds: [],
      isActive: true,
      orgScope: ORG_SCOPE,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeOwnUserProfile(
  uid: string,
  onChange: (profile: UserProfile | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (!snap.exists()) {
        onChange(null);
        return;
      }
      onChange(mapUserProfile(snap.data()));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export interface RoleAndBoothSubscriptionCallbacks {
  onLocations: (locations: WarehouseLocation[]) => void;
  onUsers?: (users: UserProfile[]) => void;
  onError?: (err: Error) => void;
}

/**
 * Lightweight real-time listener for Role Mode (users + locations only) to save Firestore quota.
 */
export function subscribeRoleAndBoothData(
  profile: UserProfile,
  callbacks: RoleAndBoothSubscriptionCallbacks
): Unsubscribe {
  const unsubscribers: Unsubscribe[] = [];

  if (!profile.isActive || profile.role === 'PENDING') {
    callbacks.onLocations([]);
    callbacks.onUsers?.([]);
    return () => {};
  }

  const handleSubError = (error: unknown, path: string) => {
    try {
      handleFirestoreError(error, OperationType.LIST, path);
    } catch (wrapped) {
      callbacks.onError?.(wrapped as Error);
    }
  };

  if (profile.role === 'SUPER_ADMIN' && callbacks.onUsers) {
    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'users'), where('orgScope', '==', ORG_SCOPE), limit(150)),
        (snap) => {
          const list = snap.docs
            .map((d) => mapUserProfile(d.data()))
            .sort((a, b) => {
              if (a.role === 'PENDING' && b.role !== 'PENDING') return -1;
              if (b.role === 'PENDING' && a.role !== 'PENDING') return 1;
              return a.displayName.localeCompare(b.displayName);
            });
          callbacks.onUsers?.(list);
        },
        (err) => handleSubError(err, 'users')
      )
    );
  }

  if (isScopedEventStaff(profile)) {
    const boothIds = profile.assignedBoothIds.filter(Boolean).slice(0, 20);
    const boothChunks = chunkArray(boothIds, 10);
    const locMap = new Map<string, WarehouseLocation>();
    const emitLocations = () => {
      callbacks.onLocations(
        Array.from(locMap.values()).sort((a, b) => a.name.localeCompare(b.name))
      );
    };

    (['TOKO', 'EVENT'] as const).forEach((locType) => {
      unsubscribers.push(
        onSnapshot(
          query(
            collection(db, 'locations'),
            where('orgScope', '==', ORG_SCOPE),
            where('type', '==', locType),
            limit(50)
          ),
          (snap) => {
            for (const [k, v] of locMap.entries()) {
              if (v.type === locType) locMap.delete(k);
            }
            snap.docs.forEach((d) => {
              const loc = mapLocation(d.data());
              locMap.set(loc.id, loc);
            });
            emitLocations();
          },
          (err) => handleSubError(err, 'locations')
        )
      );
    });

    boothChunks.forEach((chunk) => {
      const chunkKeys = new Set<string>();
      unsubscribers.push(
        onSnapshot(
          query(
            collection(db, 'locations'),
            where('orgScope', '==', ORG_SCOPE),
            where('id', 'in', chunk),
            limit(20)
          ),
          (snap) => {
            chunkKeys.forEach((k) => locMap.delete(k));
            chunkKeys.clear();
            snap.docs.forEach((d) => {
              const loc = mapLocation(d.data());
              locMap.set(loc.id, loc);
              chunkKeys.add(loc.id);
            });
            emitLocations();
          },
          (err) => handleSubError(err, 'locations')
        )
      );
    });
  } else if (isCentralRole(profile.role) || profile.role === 'TRANSPORTER') {
    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'locations'), where('orgScope', '==', ORG_SCOPE), limit(200)),
        (snap) => {
          const list = snap.docs
            .map((d) => mapLocation(d.data()))
            .sort((a, b) => a.name.localeCompare(b.name));
          callbacks.onLocations(list);
        },
        (err) => handleSubError(err, 'locations')
      )
    );
  } else if (profile.role === 'STAFF_BOOTH') {
    const boothIds = profile.assignedBoothIds.filter(Boolean).slice(0, 20);
    const boothChunks = chunkArray(boothIds, 10);
    const locMap = new Map<string, WarehouseLocation>();
    const emitLocations = () => {
      callbacks.onLocations(
        Array.from(locMap.values()).sort((a, b) => a.name.localeCompare(b.name))
      );
    };

    if (boothChunks.length === 0) {
      callbacks.onLocations([]);
    } else {
      boothChunks.forEach((chunk) => {
        const chunkKeys = new Set<string>();
        unsubscribers.push(
          onSnapshot(
            query(
              collection(db, 'locations'),
              where('orgScope', '==', ORG_SCOPE),
              where('id', 'in', chunk),
              limit(20)
            ),
            (snap) => {
              chunkKeys.forEach((k) => locMap.delete(k));
              chunkKeys.clear();
              snap.docs.forEach((d) => {
                const loc = mapLocation(d.data());
                locMap.set(loc.id, loc);
                chunkKeys.add(loc.id);
              });
              emitLocations();
            },
            (err) => handleSubError(err, 'locations')
          )
        );
      });
    }
  }

  return () => {
    unsubscribers.forEach((u) => u());
  };
}

export interface MultiStorageSubscriptionCallbacks {
  onLocations: (locations: WarehouseLocation[]) => void;
  onProducts: (products: MasterProduct[]) => void;
  onBalances: (balances: InventoryBalance[]) => void;
  onTransfers: (transfers: TransferDocument[]) => void;
  onAuditLogs: (logs: AuditLogEntry[]) => void;
  onUsers?: (users: UserProfile[]) => void;
  onError?: (err: Error) => void;
}

/**
 * Attaches role-scoped real-time Firestore listeners compliant with firestore.rules.
 */
export function subscribeMultiStorageData(
  profile: UserProfile,
  callbacks: MultiStorageSubscriptionCallbacks
): Unsubscribe {
  const unsubscribers: Unsubscribe[] = [];

  if (!profile.isActive || profile.role === 'PENDING') {
    callbacks.onLocations([]);
    callbacks.onProducts([]);
    callbacks.onBalances([]);
    callbacks.onTransfers([]);
    callbacks.onAuditLogs([]);
    callbacks.onUsers?.([]);
    return () => {};
  }

  const handleSubError = (error: unknown, path: string) => {
    try {
      handleFirestoreError(error, OperationType.LIST, path);
    } catch (wrapped) {
      callbacks.onError?.(wrapped as Error);
    }
  };

  // 1. Products (readable by all active staff)
  unsubscribers.push(
    onSnapshot(
      query(collection(db, 'products'), where('orgScope', '==', ORG_SCOPE), limit(500)),
      (snap) => {
        const list = snap.docs
          .map((d) => mapProduct(d.data()))
          .sort((a, b) => a.namaBarang.localeCompare(b.namaBarang));
        callbacks.onProducts(list);
      },
      (err) => handleSubError(err, 'products')
    )
  );

  // 2. Super Admin user directory
  if (profile.role === 'SUPER_ADMIN' && callbacks.onUsers) {
    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'users'), where('orgScope', '==', ORG_SCOPE), limit(150)),
        (snap) => {
          const list = snap.docs
            .map((d) => mapUserProfile(d.data()))
            .sort((a, b) => {
              if (a.role === 'PENDING' && b.role !== 'PENDING') return -1;
              if (a.role !== 'PENDING' && b.role === 'PENDING') return 1;
              return a.displayName.localeCompare(b.displayName);
            });
          callbacks.onUsers?.(list);
        },
        (err) => handleSubError(err, 'users')
      )
    );
  }

  if (isScopedEventStaff(profile)) {
    const boothIds = profile.assignedBoothIds.filter(Boolean).slice(0, 20);
    const boothChunks = chunkArray(boothIds, 10);

    const locMap = new Map<string, WarehouseLocation>();
    const emitLocations = () => {
      callbacks.onLocations(
        Array.from(locMap.values()).sort((a, b) => a.name.localeCompare(b.name))
      );
    };

    (['TOKO', 'EVENT'] as const).forEach((locType) => {
      unsubscribers.push(
        onSnapshot(
          query(
            collection(db, 'locations'),
            where('orgScope', '==', ORG_SCOPE),
            where('type', '==', locType),
            limit(50)
          ),
          (snap) => {
            for (const [k, v] of locMap.entries()) {
              if (v.type === locType) locMap.delete(k);
            }
            snap.docs.forEach((d) => {
              const loc = mapLocation(d.data());
              locMap.set(loc.id, loc);
            });
            emitLocations();
          },
          (err) => handleSubError(err, 'locations')
        )
      );
    });

    boothChunks.forEach((chunk, idx) => {
      const chunkKeys = new Set<string>();
      unsubscribers.push(
        onSnapshot(
          query(
            collection(db, 'locations'),
            where('orgScope', '==', ORG_SCOPE),
            where('id', 'in', chunk),
            limit(20)
          ),
          (snap) => {
            chunkKeys.forEach((k) => locMap.delete(k));
            chunkKeys.clear();
            snap.docs.forEach((d) => {
              const loc = mapLocation(d.data());
              locMap.set(loc.id, loc);
              chunkKeys.add(loc.id);
            });
            emitLocations();
          },
          (err) => handleSubError(err, `locations-booth-${idx}`)
        )
      );
    });

    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'inventoryBalances'), where('orgScope', '==', ORG_SCOPE), limit(1000)),
        (snap) => {
          callbacks.onBalances(snap.docs.map((d) => mapBalance(d.data())));
        },
        (err) => handleSubError(err, 'inventoryBalances')
      )
    );

    const trfBuckets = new Map<string, TransferDocument[]>();
    const emitTransfers = () => {
      const merged = new Map<string, TransferDocument>();
      trfBuckets.forEach((arr) => arr.forEach((t) => merged.set(t.id, t)));
      callbacks.onTransfers(
        Array.from(merged.values()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
      );
    };

    unsubscribers.push(
      onSnapshot(
        query(
          collection(db, 'transfers'),
          where('orgScope', '==', ORG_SCOPE),
          where('flowType', 'in', ['TOKO_TO_EVENT', 'EVENT_TO_TOKO']),
          limit(150)
        ),
        (snap) => {
          trfBuckets.set(
            'central',
            snap.docs.map((d) => mapTransfer(d.data()))
          );
          emitTransfers();
        },
        (err) => handleSubError(err, 'transfers')
      )
    );

    boothChunks.forEach((chunk, idx) => {
      unsubscribers.push(
        onSnapshot(
          query(
            collection(db, 'transfers'),
            where('orgScope', '==', ORG_SCOPE),
            where('toLocationId', 'in', chunk),
            limit(150)
          ),
          (snap) => {
            trfBuckets.set(
              `in-${idx}`,
              snap.docs.map((d) => mapTransfer(d.data()))
            );
            emitTransfers();
          },
          (err) => handleSubError(err, 'transfers')
        )
      );
      unsubscribers.push(
        onSnapshot(
          query(
            collection(db, 'transfers'),
            where('orgScope', '==', ORG_SCOPE),
            where('fromLocationId', 'in', chunk),
            limit(150)
          ),
          (snap) => {
            trfBuckets.set(
              `out-${idx}`,
              snap.docs.map((d) => mapTransfer(d.data()))
            );
            emitTransfers();
          },
          (err) => handleSubError(err, 'transfers')
        )
      );
    });

    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'auditLogs'), where('orgScope', '==', ORG_SCOPE), limit(120)),
        (snap) => {
          const list = snap.docs
            .map((d) => mapAuditLog(d.data()))
            .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
          callbacks.onAuditLogs(list);
        },
        (err) => handleSubError(err, 'auditLogs')
      )
    );
  } else if (isCentralRole(profile.role)) {
    // Central roles can list all org locations, balances, transfers, and recent audit logs
    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'locations'), where('orgScope', '==', ORG_SCOPE), limit(200)),
        (snap) => {
          const list = snap.docs
            .map((d) => mapLocation(d.data()))
            .sort((a, b) => a.name.localeCompare(b.name));
          callbacks.onLocations(list);
        },
        (err) => handleSubError(err, 'locations')
      )
    );

    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'inventoryBalances'), where('orgScope', '==', ORG_SCOPE), limit(1000)),
        (snap) => {
          callbacks.onBalances(snap.docs.map((d) => mapBalance(d.data())));
        },
        (err) => handleSubError(err, 'inventoryBalances')
      )
    );

    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'transfers'), where('orgScope', '==', ORG_SCOPE), limit(500)),
        (snap) => {
          const list = snap.docs
            .map((d) => mapTransfer(d.data()))
            .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
          callbacks.onTransfers(list);
        },
        (err) => handleSubError(err, 'transfers')
      )
    );

    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'auditLogs'), where('orgScope', '==', ORG_SCOPE), limit(120)),
        (snap) => {
          const list = snap.docs
            .map((d) => mapAuditLog(d.data()))
            .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
          callbacks.onAuditLogs(list);
        },
        (err) => handleSubError(err, 'auditLogs')
      )
    );
  } else if (profile.role === 'STAFF_BOOTH') {
    const boothIds = profile.assignedBoothIds.filter(Boolean).slice(0, 20);
    const boothChunks = chunkArray(boothIds, 10);

    // Locations: EVENT warehouse + assigned booths
    const locMap = new Map<string, WarehouseLocation>();
    const emitLocations = () => {
      callbacks.onLocations(
        Array.from(locMap.values()).sort((a, b) => a.name.localeCompare(b.name))
      );
    };

    unsubscribers.push(
      onSnapshot(
        query(
          collection(db, 'locations'),
          where('orgScope', '==', ORG_SCOPE),
          where('type', '==', 'EVENT'),
          limit(20)
        ),
        (snap) => {
          for (const [k, v] of locMap.entries()) {
            if (v.type === 'EVENT') locMap.delete(k);
          }
          snap.docs.forEach((d) => {
            const loc = mapLocation(d.data());
            locMap.set(loc.id, loc);
          });
          emitLocations();
        },
        (err) => handleSubError(err, 'locations')
      )
    );

    boothChunks.forEach((chunk, idx) => {
      const chunkKeys = new Set<string>();
      unsubscribers.push(
        onSnapshot(
          query(
            collection(db, 'locations'),
            where('orgScope', '==', ORG_SCOPE),
            where('id', 'in', chunk),
            limit(20)
          ),
          (snap) => {
            chunkKeys.forEach((k) => locMap.delete(k));
            chunkKeys.clear();
            snap.docs.forEach((d) => {
              const loc = mapLocation(d.data());
              locMap.set(loc.id, loc);
              chunkKeys.add(loc.id);
            });
            emitLocations();
          },
          (err) => handleSubError(err, `locations-booth-${idx}`)
        )
      );
    });

    // Balances: strictly assigned booths
    if (boothChunks.length === 0) {
      callbacks.onBalances([]);
      callbacks.onTransfers([]);
      callbacks.onAuditLogs([]);
    } else {
      const balChunksData = new Map<number, InventoryBalance[]>();
      const emitBalances = () => {
        const merged = new Map<string, InventoryBalance>();
        balChunksData.forEach((arr) => arr.forEach((b) => merged.set(b.id, b)));
        callbacks.onBalances(Array.from(merged.values()));
      };

      boothChunks.forEach((chunk, idx) => {
        unsubscribers.push(
          onSnapshot(
            query(
              collection(db, 'inventoryBalances'),
              where('orgScope', '==', ORG_SCOPE),
              where('locationId', 'in', chunk),
              limit(300)
            ),
            (snap) => {
              balChunksData.set(
                idx,
                snap.docs.map((d) => mapBalance(d.data()))
              );
              emitBalances();
            },
            (err) => handleSubError(err, 'inventoryBalances')
          )
        );
      });

      // Transfers: incoming (toLocationId in booths) + outgoing returns (fromLocationId in booths)
      const trfChunksData = new Map<string, TransferDocument[]>();
      const emitTransfers = () => {
        const merged = new Map<string, TransferDocument>();
        trfChunksData.forEach((arr) => arr.forEach((t) => merged.set(t.id, t)));
        callbacks.onTransfers(
          Array.from(merged.values()).sort((a, b) =>
            (b.createdAt || '').localeCompare(a.createdAt || '')
          )
        );
      };

      boothChunks.forEach((chunk, idx) => {
        unsubscribers.push(
          onSnapshot(
            query(
              collection(db, 'transfers'),
              where('orgScope', '==', ORG_SCOPE),
              where('toLocationId', 'in', chunk),
              limit(150)
            ),
            (snap) => {
              trfChunksData.set(
                `in-${idx}`,
                snap.docs.map((d) => mapTransfer(d.data()))
              );
              emitTransfers();
            },
            (err) => handleSubError(err, 'transfers')
          )
        );

        unsubscribers.push(
          onSnapshot(
            query(
              collection(db, 'transfers'),
              where('orgScope', '==', ORG_SCOPE),
              where('fromLocationId', 'in', chunk),
              limit(150)
            ),
            (snap) => {
              trfChunksData.set(
                `out-${idx}`,
                snap.docs.map((d) => mapTransfer(d.data()))
              );
              emitTransfers();
            },
            (err) => handleSubError(err, 'transfers')
          )
        );
      });

      // Audit logs for assigned booths
      const logChunksData = new Map<number, AuditLogEntry[]>();
      const emitLogs = () => {
        const merged = new Map<string, AuditLogEntry>();
        logChunksData.forEach((arr) => arr.forEach((l) => merged.set(l.id, l)));
        callbacks.onAuditLogs(
          Array.from(merged.values()).sort((a, b) =>
            (b.timestamp || '').localeCompare(a.timestamp || '')
          )
        );
      };

      boothChunks.forEach((chunk, idx) => {
        unsubscribers.push(
          onSnapshot(
            query(
              collection(db, 'auditLogs'),
              where('orgScope', '==', ORG_SCOPE),
              where('locationId', 'in', chunk),
              limit(80)
            ),
            (snap) => {
              logChunksData.set(
                idx,
                snap.docs.map((d) => mapAuditLog(d.data()))
              );
              emitLogs();
            },
            (err) => handleSubError(err, 'auditLogs')
          )
        );
      });
    }
  }

  return () => {
    unsubscribers.forEach((unsub) => {
      try {
        unsub();
      } catch {
        // ignore unsubscribe cleanup error
      }
    });
  };
}

/**
 * Initializes default Storage Toko, Gudang Event, and sample Booths (explicit admin action).
 */
export async function bootstrapDefaultWarehouses(
  profile: UserProfile,
  initialBoothCount = 3
): Promise<void> {
  const path = 'locations';
  try {
    const batch = writeBatch(db);
    const defaults: Array<{
      id: string;
      code: string;
      name: string;
      type: LocationType;
      address: string;
    }> = [
      {
        id: DEFAULT_TOKO_ID,
        code: 'TOKO',
        name: 'Storage Toko',
        type: 'TOKO',
        address: 'Storage Suplai Toko',
      },
      {
        id: DEFAULT_EVENT_WAREHOUSE_ID,
        code: 'STG-EVT',
        name: 'Storage Event',
        type: 'EVENT',
        address: 'Storage Transit Area Event',
      },
    ];

    const safeCount = Math.min(Math.max(1, initialBoothCount), 15);
    for (let i = 1; i <= safeCount; i++) {
      const num = String(i).padStart(2, '0');
      defaults.push({
        id: `booth-${num}`,
        code: `BTH-${num}`,
        name: `Booth ${num}`,
        type: 'BOOTH',
        address: `Area Booth ${num}`,
      });
    }

    for (const loc of defaults) {
      const ref = doc(db, 'locations', loc.id);
      const existing = await getDoc(ref);
      if (existing.exists()) continue;
      batch.set(ref, {
        id: loc.id,
        code: loc.code,
        name: loc.name,
        type: loc.type,
        address: loc.address,
        isActive: true,
        orgScope: ORG_SCOPE,
        createdByUid: profile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createBoothLocation(
  profile: UserProfile,
  payload: { name: string; code: string; address: string }
): Promise<string> {
  const cleanName = clampString(payload.name, 120);
  const cleanCode = clampString(payload.code, 32) || `BTH-${Date.now().toString().slice(-4)}`;
  const cleanAddress = clampString(payload.address, 240);
  const id = toSafeId(`booth-${cleanCode.toLowerCase()}-${Date.now().toString(36).slice(-4)}`, 60);
  const path = `locations/${id}`;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'locations', id), {
      id,
      code: cleanCode,
      name: cleanName || cleanCode,
      type: 'BOOTH',
      address: cleanAddress,
      isActive: true,
      orgScope: ORG_SCOPE,
      createdByUid: profile.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const logId = toSafeId(`log-booth-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, 100);
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      actionType: 'BOOTH_CHANGE',
      locationId: id,
      locationName: cleanName || cleanCode,
      productId: '',
      productName: '',
      referenceDocNumber: cleanCode,
      deltaPhysical: 0,
      deltaInTransit: 0,
      afterPhysical: 0,
      afterInTransit: 0,
      actorUid: profile.uid,
      actorName: clampString(profile.displayName, 120, 'Admin'),
      actorRole: profile.role,
      reason: clampString(`Tambah Booth baru: ${cleanName || cleanCode}`, 400),
      orgScope: ORG_SCOPE,
      timestamp: serverTimestamp(),
    });

    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createMultipleBooths(
  profile: UserProfile,
  existingBoothsCount: number,
  countToAdd: number
): Promise<number> {
  const safeAdd = Math.min(Math.max(1, countToAdd), 20);
  const path = 'locations';
  try {
    const batch = writeBatch(db);
    for (let i = 1; i <= safeAdd; i++) {
      const seq = existingBoothsCount + i;
      const num = String(seq).padStart(2, '0');
      const id = toSafeId(`booth-${num}-${Date.now().toString(36).slice(-3)}${i}`, 60);
      batch.set(doc(db, 'locations', id), {
        id,
        code: `BTH-${num}`,
        name: `Booth ${num}`,
        type: 'BOOTH',
        address: `Area Event · Booth ${num}`,
        isActive: true,
        orgScope: ORG_SCOPE,
        createdByUid: profile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return safeAdd;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateLocationDetails(
  profile: UserProfile,
  location: WarehouseLocation,
  updates: {
    name: string;
    code: string;
    address: string;
    isActive: boolean;
    hasOwnEventStorage?: boolean;
  }
): Promise<void> {
  const path = `locations/${location.id}`;
  const cleanName = clampString(updates.name, 120, location.name);
  const cleanCode = clampString(updates.code, 32, location.code);
  const cleanAddress = clampString(updates.address, 240);

  try {
    const batch = writeBatch(db);
    const updateBody: Record<string, unknown> = {
      name: cleanName,
      code: cleanCode,
      address: cleanAddress,
      isActive: updates.isActive,
      updatedAt: serverTimestamp(),
    };
    if (typeof updates.hasOwnEventStorage === 'boolean') {
      updateBody.hasOwnEventStorage = updates.hasOwnEventStorage;
    }
    batch.update(doc(db, 'locations', location.id), updateBody);

    const logId = toSafeId(`log-loc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, 100);
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      actionType: 'BOOTH_CHANGE',
      locationId: location.id,
      locationName: cleanName,
      productId: '',
      productName: '',
      referenceDocNumber: cleanCode,
      deltaPhysical: 0,
      deltaInTransit: 0,
      afterPhysical: 0,
      afterInTransit: 0,
      actorUid: profile.uid,
      actorName: clampString(profile.displayName, 120, 'Admin'),
      actorRole: profile.role,
      reason: clampString(
        `Ubah lokasi "${location.name}" → "${cleanName}" (${updates.isActive ? 'Aktif' : 'Nonaktif'})`,
        400
      ),
      orgScope: ORG_SCOPE,
      timestamp: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Creates or updates a Booth location using an explicit ID so even starter/local booths
 * (e.g., booth-01) get promoted to Firestore seamlessly when renamed or edited by Admin/Supervisor.
 */
export async function upsertBoothLocation(
  profile: UserProfile,
  payload: {
    id: string;
    name: string;
    code: string;
    address: string;
    isActive: boolean;
    hasOwnEventStorage?: boolean;
  }
): Promise<string> {
  const safeId = toSafeId(payload.id || `booth-${Date.now().toString(36)}`, 60);
  const cleanName = clampString(payload.name, 120, safeId);
  const cleanCode = clampString(payload.code, 32, 'BTH-01');
  const cleanAddress = clampString(payload.address, 240);
  const path = `locations/${safeId}`;
  const locRef = doc(db, 'locations', safeId);

  try {
    const existingSnap = await getDoc(locRef);
    const batch = writeBatch(db);

    if (existingSnap.exists()) {
      const updateBody: Record<string, unknown> = {
        name: cleanName,
        code: cleanCode,
        address: cleanAddress,
        isActive: payload.isActive,
        updatedAt: serverTimestamp(),
      };
      if (typeof payload.hasOwnEventStorage === 'boolean') {
        updateBody.hasOwnEventStorage = payload.hasOwnEventStorage;
      }
      batch.update(locRef, updateBody);
    } else {
      const createBody: Record<string, unknown> = {
        id: safeId,
        code: cleanCode,
        name: cleanName,
        type: 'BOOTH',
        address: cleanAddress,
        isActive: payload.isActive,
        orgScope: ORG_SCOPE,
        createdByUid: profile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (typeof payload.hasOwnEventStorage === 'boolean') {
        createBody.hasOwnEventStorage = payload.hasOwnEventStorage;
      }
      batch.set(locRef, createBody);
    }

    const logId = toSafeId(`log-loc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, 100);
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      actionType: 'BOOTH_CHANGE',
      locationId: safeId,
      locationName: cleanName,
      productId: '',
      productName: '',
      referenceDocNumber: cleanCode,
      deltaPhysical: 0,
      deltaInTransit: 0,
      afterPhysical: 0,
      afterInTransit: 0,
      actorUid: profile.uid,
      actorName: clampString(profile.displayName, 120, 'Admin'),
      actorRole: profile.role,
      reason: clampString(
        `${existingSnap.exists() ? 'Ubah' : 'Sinkronkan'} Booth "${cleanName}" (${payload.isActive ? 'Aktif' : 'Nonaktif'})`,
        400
      ),
      orgScope: ORG_SCOPE,
      timestamp: serverTimestamp(),
    });

    await batch.commit();
    return safeId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncLocalBoothsToCloud(
  profile: UserProfile,
  booths: Array<{
    id: string;
    name: string;
    code: string;
    address: string;
    isActive: boolean;
    hasOwnEventStorage?: boolean;
  }>
): Promise<number> {
  if (booths.length === 0) return 0;
  let synced = 0;
  for (const b of booths.slice(0, 30)) {
    await upsertBoothLocation(profile, b);
    synced += 1;
  }
  return synced;
}

export async function deleteBoothLocation(
  profile: UserProfile,
  location: WarehouseLocation
): Promise<void> {
  if (location.type !== 'BOOTH') {
    throw new Error('Hanya lokasi bertipe Booth yang dapat dihapus.');
  }
  const path = `locations/${location.id}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'locations', location.id));

    const logId = toSafeId(`log-del-bth-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, 100);
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      actionType: 'BOOTH_CHANGE',
      locationId: location.id,
      locationName: clampString(location.name, 120, 'Booth'),
      productId: '',
      productName: '',
      referenceDocNumber: clampString(location.code, 64, 'BOOTH'),
      deltaPhysical: 0,
      deltaInTransit: 0,
      afterPhysical: 0,
      afterInTransit: 0,
      actorUid: profile.uid,
      actorName: clampString(profile.displayName, 120, 'Admin'),
      actorRole: profile.role,
      reason: clampString(`Hapus Booth "${location.name}" (${location.code})`, 400),
      orgScope: ORG_SCOPE,
      timestamp: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncDashboardSkusToCloud(
  profile: UserProfile,
  dashboardItems: StockItem[],
  seedLocation: WarehouseLocation | null = null
): Promise<{ syncedProducts: number; seededBalances: number }> {
  const path = 'products';
  try {
    const chunks = chunkArray(dashboardItems, 120);
    let syncedProducts = 0;
    let seededBalances = 0;

    for (const chunk of chunks) {
      const batch = writeBatch(db);
      for (const item of chunk) {
        const productId = toSafeId(item.plu || item.barcode || item.id, 90);
        const namaBarang = clampString(item.namaBarang, 200, 'ITEM');
        const barcode = clampString(item.barcode, 64);
        const plu = clampString(item.plu, 64);

        const prodRef = doc(db, 'products', productId);
        const prodSnap = await getDoc(prodRef);
        if (!prodSnap.exists()) {
          batch.set(prodRef, {
            id: productId,
            barcode,
            plu,
            namaBarang,
            unit: 'pcs',
            isActive: true,
            orgScope: ORG_SCOPE,
            createdByUid: profile.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          syncedProducts += 1;
        } else if (
          prodSnap.data().isActive === false &&
          (profile.role === 'SUPER_ADMIN' || profile.role === 'ADMIN_GUDANG_TOKO')
        ) {
          batch.update(prodRef, {
            barcode,
            plu,
            namaBarang,
            isActive: true,
            updatedAt: serverTimestamp(),
          });
          syncedProducts += 1;
        }

        if (seedLocation && item.alokasiDcAwal > 0) {
          const balId = toSafeId(`${seedLocation.id}__${productId}`, 120);
          const balRef = doc(db, 'inventoryBalances', balId);
          const balSnap = await getDoc(balRef);
          if (!balSnap.exists()) {
            batch.set(balRef, {
              id: balId,
              locationId: seedLocation.id,
              locationType: seedLocation.type,
              productId,
              plu,
              barcode,
              namaBarang,
              physicalQty: Math.max(0, Math.round(item.alokasiDcAwal)),
              inTransitQty: 0,
              orgScope: ORG_SCOPE,
              updatedByUid: profile.uid,
              updatedAt: serverTimestamp(),
            });
            seededBalances += 1;
          }
        }
      }
      await batch.commit();
    }

    return { syncedProducts, seededBalances };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adjustLocationStock(
  profile: UserProfile,
  payload: {
    location: WarehouseLocation;
    product: MasterProduct;
    deltaQty: number;
    reason: string;
  }
): Promise<void> {
  const balId = toSafeId(`${payload.location.id}__${payload.product.id}`, 120);
  const path = `inventoryBalances/${balId}`;
  const cleanDelta = Math.round(payload.deltaQty);
  if (cleanDelta === 0) return;

  try {
    await runTransaction(db, async (tx) => {
      const balRef = doc(db, 'inventoryBalances', balId);
      const snap = await tx.get(balRef);
      const prevPhysical = snap.exists() ? Number(snap.data().physicalQty) || 0 : 0;
      const prevInTransit = snap.exists() ? Number(snap.data().inTransitQty) || 0 : 0;
      const nextPhysical = Math.max(0, prevPhysical + cleanDelta);

      if (snap.exists()) {
        tx.update(balRef, {
          plu: clampString(payload.product.plu, 64),
          barcode: clampString(payload.product.barcode, 64),
          namaBarang: clampString(payload.product.namaBarang, 200, 'ITEM'),
          physicalQty: nextPhysical,
          inTransitQty: prevInTransit,
          updatedByUid: profile.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(balRef, {
          id: balId,
          locationId: payload.location.id,
          locationType: payload.location.type,
          productId: payload.product.id,
          plu: clampString(payload.product.plu, 64),
          barcode: clampString(payload.product.barcode, 64),
          namaBarang: clampString(payload.product.namaBarang, 200, 'ITEM'),
          physicalQty: nextPhysical,
          inTransitQty: 0,
          orgScope: ORG_SCOPE,
          updatedByUid: profile.uid,
          updatedAt: serverTimestamp(),
        });
      }

      const logId = toSafeId(`log-adj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, 100);
      tx.set(doc(db, 'auditLogs', logId), {
        id: logId,
        actionType: cleanDelta > 0 ? 'STOCK_IN' : 'STOCK_ADJUSTMENT',
        locationId: payload.location.id,
        locationName: clampString(payload.location.name, 120, payload.location.id),
        productId: payload.product.id,
        productName: clampString(payload.product.namaBarang, 200, 'ITEM'),
        referenceDocNumber: `ADJ-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}`,
        deltaPhysical: nextPhysical - prevPhysical,
        deltaInTransit: 0,
        afterPhysical: nextPhysical,
        afterInTransit: prevInTransit,
        actorUid: profile.uid,
        actorName: clampString(profile.displayName, 120, 'Petugas'),
        actorRole: profile.role,
        reason: clampString(payload.reason || 'Penyesuaian stok lokasi', 400),
        orgScope: ORG_SCOPE,
        timestamp: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Step 1: Atomic Dispatch (Origin physicalQty -= qty, Destination inTransitQty += qty).
 * Destination physicalQty does NOT increase until receiving PIC confirms physical check!
 */
export async function dispatchTransfer(
  profile: UserProfile,
  payload: {
    idOverride?: string;
    docNumberOverride?: string;
    flowType: TransferFlowType;
    fromLocation: WarehouseLocation;
    toLocation: WarehouseLocation;
    items: Array<{ product: MasterProduct; qtySent: number; note?: string }>;
    courierName?: string;
    senderNameOverride?: string;
    transferDateOverride?: string;
    notes?: string;
    deliveryMode?: 'INTERNAL' | 'TRANSPORTER';
    linkedShipmentId?: string;
    linkedShipmentResi?: string;
  }
): Promise<TransferDocument> {
  const validItems = payload.items
    .filter((i) => Math.round(i.qtySent) > 0)
    .slice(0, 150);
  if (validItems.length === 0) {
    throw new Error('Pilih minimal 1 barang dengan jumlah kirim > 0.');
  }

  const nowIso = new Date().toISOString();
  const dateTag = nowIso.slice(2, 10).replace(/-/g, '');
  const randSuffix = Math.floor(1000 + Math.random() * 9000);
  const prefix =
    payload.flowType === 'TOKO_TO_EVENT'
      ? 'TRF-TK'
      : payload.flowType === 'TOKO_TO_BOOTH'
      ? 'BYP-BT'
      : payload.flowType === 'EVENT_TO_BOOTH'
      ? 'TRF-EV'
      : 'RET-BT';
  const docNumber = clampString(
    payload.docNumberOverride || `${prefix}-${dateTag}-${randSuffix}`,
    64,
    `${prefix}-${dateTag}-${randSuffix}`
  );
  const suratJalanNo = `SJ-${dateTag}-${randSuffix}`;
  const transferId = toSafeId(payload.idOverride || `trf-${Date.now()}-${randSuffix}`, 100);
  const path = `transfers/${transferId}`;

  const lineItems: TransferLineItem[] = validItems.map((entry) => ({
    productId: entry.product.id,
    barcode: clampString(entry.product.barcode, 64),
    plu: clampString(entry.product.plu, 64),
    namaBarang: clampString(entry.product.namaBarang, 200, 'ITEM'),
    qtySent: Math.round(entry.qtySent),
    qtyReceived: 0,
    qtyDiscrepancy: 0,
    note: entry.note ? clampString(entry.note, 200) : undefined,
  }));

  const totalSentQty = lineItems.reduce((acc, l) => acc + l.qtySent, 0);

  try {
    await runTransaction(db, async (tx) => {
      // Read all involved origin & destination balances first (Firestore transaction requirement)
      const balancePairs = await Promise.all(
        validItems.map(async (entry) => {
          const fromBalId = toSafeId(`${payload.fromLocation.id}__${entry.product.id}`, 120);
          const toBalId = toSafeId(`${payload.toLocation.id}__${entry.product.id}`, 120);
          const fromRef = doc(db, 'inventoryBalances', fromBalId);
          const toRef = doc(db, 'inventoryBalances', toBalId);
          const [fromSnap, toSnap] = await Promise.all([tx.get(fromRef), tx.get(toRef)]);
          return { entry, fromBalId, toBalId, fromRef, toRef, fromSnap, toSnap };
        })
      );

      for (const pair of balancePairs) {
        const qty = Math.round(pair.entry.qtySent);
        const prevFromPhys = pair.fromSnap.exists()
          ? Number(pair.fromSnap.data().physicalQty) || 0
          : 0;
        const prevFromTransit = pair.fromSnap.exists()
          ? Number(pair.fromSnap.data().inTransitQty) || 0
          : 0;

        if (prevFromPhys < qty) {
          throw new Error(
            `Stok fisik "${pair.entry.product.namaBarang}" di ${payload.fromLocation.name} hanya ${prevFromPhys} pcs (diminta ${qty} pcs).`
          );
        }

        const nextFromPhys = prevFromPhys - qty;
        if (pair.fromSnap.exists()) {
          tx.update(pair.fromRef, {
            physicalQty: nextFromPhys,
            inTransitQty: prevFromTransit,
            updatedByUid: profile.uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(pair.fromRef, {
            id: pair.fromBalId,
            locationId: payload.fromLocation.id,
            locationType: payload.fromLocation.type,
            productId: pair.entry.product.id,
            plu: clampString(pair.entry.product.plu, 64),
            barcode: clampString(pair.entry.product.barcode, 64),
            namaBarang: clampString(pair.entry.product.namaBarang, 200, 'ITEM'),
            physicalQty: nextFromPhys,
            inTransitQty: 0,
            orgScope: ORG_SCOPE,
            updatedByUid: profile.uid,
            updatedAt: serverTimestamp(),
          });
        }

        const prevToPhys = pair.toSnap.exists() ? Number(pair.toSnap.data().physicalQty) || 0 : 0;
        const prevToTransit = pair.toSnap.exists()
          ? Number(pair.toSnap.data().inTransitQty) || 0
          : 0;
        const nextToTransit = prevToTransit + qty;

        if (pair.toSnap.exists()) {
          tx.update(pair.toRef, {
            physicalQty: prevToPhys,
            inTransitQty: nextToTransit,
            updatedByUid: profile.uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(pair.toRef, {
            id: pair.toBalId,
            locationId: payload.toLocation.id,
            locationType: payload.toLocation.type,
            productId: pair.entry.product.id,
            plu: clampString(pair.entry.product.plu, 64),
            barcode: clampString(pair.entry.product.barcode, 64),
            namaBarang: clampString(pair.entry.product.namaBarang, 200, 'ITEM'),
            physicalQty: 0,
            inTransitQty: nextToTransit,
            orgScope: ORG_SCOPE,
            updatedByUid: profile.uid,
            updatedAt: serverTimestamp(),
          });
        }
      }

      const dispatchProof: Record<string, string> = {
        suratJalanNo,
        notes: clampString(payload.notes || '', 400),
        dispatchedAt: nowIso,
      };
      const cleanCourier = clampString(payload.courierName || '', 120);
      if (cleanCourier) {
        dispatchProof.courierName = cleanCourier;
      }

      const trfDocPayload: Record<string, unknown> = {
        id: transferId,
        docNumber,
        qrPayload: docNumber,
        flowType: payload.flowType,
        fromLocationId: payload.fromLocation.id,
        fromLocationName: clampString(payload.fromLocation.name, 120, payload.fromLocation.id),
        toLocationId: payload.toLocation.id,
        toLocationName: clampString(payload.toLocation.name, 120, payload.toLocation.id),
        transferDate: clampString(payload.transferDateOverride || nowIso.slice(0, 10), 40, nowIso.slice(0, 10)),
        senderUid: profile.uid,
        senderName: clampString(payload.senderNameOverride || profile.displayName, 120, 'Petugas'),
        receiverUid: '',
        receiverName: '',
        status: 'IN_TRANSIT',
        items: lineItems.map((l) => {
          const cleanLine: Record<string, unknown> = {
            productId: l.productId,
            barcode: l.barcode,
            plu: l.plu,
            namaBarang: l.namaBarang,
            qtySent: l.qtySent,
            qtyReceived: l.qtyReceived,
            qtyDiscrepancy: l.qtyDiscrepancy,
          };
          if (l.note) cleanLine.note = l.note;
          return cleanLine;
        }),
        totalSentQty,
        totalReceivedQty: 0,
        totalInTransitQty: totalSentQty,
        totalDiscrepancyQty: 0,
        dispatchProof,
        orgScope: ORG_SCOPE,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (payload.deliveryMode) {
        trfDocPayload.deliveryMode = payload.deliveryMode;
      }
      if (payload.linkedShipmentId) {
        trfDocPayload.linkedShipmentId = clampString(payload.linkedShipmentId, 128);
      }
      if (payload.linkedShipmentResi) {
        trfDocPayload.linkedShipmentResi = clampString(payload.linkedShipmentResi, 64);
      }

      tx.set(doc(db, 'transfers', transferId), trfDocPayload);

      const isReturn =
        payload.flowType === 'BOOTH_TO_EVENT' || payload.flowType === 'EVENT_TO_TOKO';
      const logId = toSafeId(`log-dsp-${Date.now()}-${randSuffix}`, 100);
      tx.set(doc(db, 'auditLogs', logId), {
        id: logId,
        actionType: isReturn ? 'RETURN_DISPATCH' : 'TRANSFER_DISPATCH',
        locationId: payload.fromLocation.id,
        locationName: clampString(payload.fromLocation.name, 120, payload.fromLocation.id),
        productId: lineItems[0].productId,
        productName: clampString(
          lineItems.length > 1
            ? `${lineItems[0].namaBarang} (+${lineItems.length - 1} SKU)`
            : lineItems[0].namaBarang,
          200
        ),
        referenceDocNumber: docNumber,
        deltaPhysical: -totalSentQty,
        deltaInTransit: totalSentQty,
        afterPhysical: 0,
        afterInTransit: totalSentQty,
        actorUid: profile.uid,
        actorName: clampString(profile.displayName, 120, 'Petugas'),
        actorRole: profile.role,
        reason: clampString(
          `Kirim ${totalSentQty} pcs (${lineItems.length} SKU) dari ${payload.fromLocation.name} ke ${payload.toLocation.name}`,
          400
        ),
        orgScope: ORG_SCOPE,
        timestamp: serverTimestamp(),
      });
    });

    return {
      id: transferId,
      docNumber,
      qrPayload: docNumber,
      flowType: payload.flowType,
      fromLocationId: payload.fromLocation.id,
      fromLocationName: payload.fromLocation.name,
      toLocationId: payload.toLocation.id,
      toLocationName: payload.toLocation.name,
      transferDate: payload.transferDateOverride || nowIso.slice(0, 10),
      senderUid: profile.uid,
      senderName: payload.senderNameOverride || profile.displayName,
      receiverUid: '',
      receiverName: '',
      status: 'IN_TRANSIT',
      items: lineItems,
      totalSentQty,
      totalReceivedQty: 0,
      totalInTransitQty: totalSentQty,
      totalDiscrepancyQty: 0,
      deliveryMode: payload.deliveryMode,
      linkedShipmentId: payload.linkedShipmentId,
      linkedShipmentResi: payload.linkedShipmentResi,
      dispatchProof: {
        suratJalanNo,
        notes: payload.notes || '',
        dispatchedAt: nowIso,
        courierName: payload.courierName || undefined,
      },
      orgScope: ORG_SCOPE,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Stok fisik')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Step 2: PIC Booth / Receiver physically checks goods and confirms receipt.
 * Destination inTransitQty clears, and destination physicalQty increases ONLY by actual qtyReceived!
 */
export async function confirmReceiveTransfer(
  profile: UserProfile,
  payload: {
    transfer: TransferDocument;
    receivedByProductId: Record<string, { qtyReceived: number; note?: string }>;
    conditionStatus: ReceiptConditionStatus;
    notes: string;
  }
): Promise<void> {
  const { transfer } = payload;
  const path = `transfers/${transfer.id}`;
  const nowIso = new Date().toISOString();
  const bastNo = `BAST-${nowIso.slice(2, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`;

  try {
    await runTransaction(db, async (tx) => {
      const trfRef = doc(db, 'transfers', transfer.id);
      const trfSnap = await tx.get(trfRef);
      if (!trfSnap.exists()) {
        throw new Error('Dokumen pengiriman tidak ditemukan.');
      }
      const liveData = trfSnap.data();
      const liveStatus = String(liveData.status || '');
      if (liveStatus !== 'IN_TRANSIT' && liveStatus !== 'PARTIAL_RECEIVED') {
        throw new Error('Pengiriman ini sudah dikonfirmasi atau dibatalkan sebelumnya.');
      }

      const sourceItems: TransferLineItem[] =
        Array.isArray(liveData.items) && liveData.items.length > 0
          ? (liveData.items as TransferLineItem[])
          : transfer.items;

      const updatedItems: TransferLineItem[] = sourceItems.map((line) => {
        const input = payload.receivedByProductId[line.productId];
        const qtySent = Math.max(1, Math.round(Number(line.qtySent) || 1));
        const qtyRec = Math.max(0, Math.round(input ? input.qtyReceived : qtySent));
        const discrepancy = qtyRec - qtySent;
        return {
          productId: String(line.productId || ''),
          barcode: clampString(line.barcode, 64),
          plu: clampString(line.plu, 64),
          namaBarang: clampString(line.namaBarang, 200, 'ITEM'),
          qtySent,
          qtyReceived: qtyRec,
          qtyDiscrepancy: discrepancy,
          note: clampString(input?.note || line.note || '', 200),
        };
      });

      const totalReceivedQty = updatedItems.reduce((acc, l) => acc + l.qtyReceived, 0);
      const totalDiscrepancyQty = updatedItems.reduce((acc, l) => acc + l.qtyDiscrepancy, 0);
      const hasAnyDiscrepancy =
        updatedItems.some((l) => l.qtyDiscrepancy !== 0) ||
        payload.conditionStatus === 'SELISIH' ||
        payload.conditionStatus === 'RUSAK_SEBAGIAN';
      const nextStatus = hasAnyDiscrepancy ? 'RECEIVED_WITH_DISCREPANCY' : 'COMPLETED';

      const toLocationId = String(liveData.toLocationId || transfer.toLocationId);
      const toLocationName = clampString(
        liveData.toLocationName || transfer.toLocationName,
        120,
        toLocationId
      );
      const liveFlow = (liveData.flowType as TransferFlowType) || transfer.flowType;
      const liveDocNumber = clampString(liveData.docNumber || transfer.docNumber, 64, transfer.id);
      const liveTotalSent = Math.max(
        1,
        Math.round(Number(liveData.totalSentQty) || transfer.totalSentQty || 1)
      );

      // Check destination location exists + read all destination balances before writes
      const destLocSnap = await tx.get(doc(db, 'locations', toLocationId));
      const destBalances = await Promise.all(
        updatedItems.map(async (line, idx) => {
          const prevLineReceived = Math.max(0, Math.round(Number(sourceItems[idx]?.qtyReceived) || 0));
          const balId = toSafeId(`${toLocationId}__${line.productId}`, 120);
          const balRef = doc(db, 'inventoryBalances', balId);
          const balSnap = await tx.get(balRef);
          return { line, prevLineReceived, balId, balRef, balSnap };
        })
      );

      const destType: LocationType =
        (destLocSnap.exists() ? (destLocSnap.data().type as LocationType) : undefined) ||
        (liveFlow === 'EVENT_TO_BOOTH' || liveFlow === 'TOKO_TO_BOOTH'
          ? 'BOOTH'
          : liveFlow === 'EVENT_TO_TOKO'
          ? 'TOKO'
          : 'EVENT');

      for (const item of destBalances) {
        const prevPhys = item.balSnap.exists() ? Number(item.balSnap.data().physicalQty) || 0 : 0;
        const prevTransit = item.balSnap.exists()
          ? Number(item.balSnap.data().inTransitQty) || 0
          : 0;
        const deltaPhys = Math.max(0, item.line.qtyReceived - item.prevLineReceived);
        const transitToClear = Math.max(0, item.line.qtySent - item.prevLineReceived);
        const nextPhys = Math.max(0, prevPhys + deltaPhys);
        const nextTransit = Math.max(0, prevTransit - transitToClear);

        if (item.balSnap.exists()) {
          tx.update(item.balRef, {
            physicalQty: nextPhys,
            inTransitQty: nextTransit,
            updatedByUid: profile.uid,
            updatedAt: serverTimestamp(),
          });
        } else if (destLocSnap.exists()) {
          tx.set(item.balRef, {
            id: item.balId,
            locationId: toLocationId,
            locationType: destType,
            productId: item.line.productId,
            plu: clampString(item.line.plu, 64),
            barcode: clampString(item.line.barcode, 64),
            namaBarang: clampString(item.line.namaBarang, 200, 'ITEM'),
            physicalQty: nextPhys,
            inTransitQty: nextTransit,
            orgScope: ORG_SCOPE,
            updatedByUid: profile.uid,
            updatedAt: serverTimestamp(),
          });
        }
      }

      const receiverDisplayName = clampString(profile.displayName, 120, 'PIC Penerima');
      tx.update(trfRef, {
        status: nextStatus,
        items: updatedItems,
        receiverUid: profile.uid,
        receiverName: receiverDisplayName,
        totalReceivedQty,
        totalInTransitQty: 0,
        totalDiscrepancyQty,
        receiptProof: {
          bastNo,
          receivedByName: receiverDisplayName,
          conditionStatus: payload.conditionStatus,
          notes: clampString(payload.notes || '', 400),
          receivedAt: nowIso,
        },
        updatedAt: serverTimestamp(),
      });

      const isReturn = liveFlow === 'BOOTH_TO_EVENT' || liveFlow === 'EVENT_TO_TOKO';
      const logId = toSafeId(`log-rec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, 100);
      tx.set(doc(db, 'auditLogs', logId), {
        id: logId,
        actionType: isReturn ? 'RETURN_RECEIVE' : 'TRANSFER_RECEIVE',
        locationId: toLocationId,
        locationName: toLocationName,
        productId: updatedItems[0].productId,
        productName: clampString(
          updatedItems.length > 1
            ? `${updatedItems[0].namaBarang} (+${updatedItems.length - 1} SKU)`
            : updatedItems[0].namaBarang,
          200,
          'ITEM'
        ),
        referenceDocNumber: liveDocNumber,
        deltaPhysical: totalReceivedQty,
        deltaInTransit: -liveTotalSent,
        afterPhysical: totalReceivedQty,
        afterInTransit: 0,
        actorUid: profile.uid,
        actorName: receiverDisplayName,
        actorRole: profile.role,
        reason: clampString(
          hasAnyDiscrepancy
            ? `Cek fisik ${liveDocNumber}: diterima ${totalReceivedQty}/${liveTotalSent} pcs (selisih ${totalDiscrepancyQty})`
            : `Cek fisik ${liveDocNumber}: diterima lengkap ${totalReceivedQty} pcs`,
          400,
          'Konfirmasi penerimaan barang'
        ),
        orgScope: ORG_SCOPE,
        timestamp: serverTimestamp(),
      });
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.startsWith('Pengiriman ini') || error.message.startsWith('Dokumen pengiriman'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function resolveTransferDiscrepancy(
  profile: UserProfile,
  payload: {
    transfer: TransferDocument;
    action: 'ADJUST_TO_ACTUAL' | 'RETURN_SHORTAGE_TO_ORIGIN';
    notes: string;
  }
): Promise<void> {
  const { transfer } = payload;
  const path = `transfers/${transfer.id}`;
  const nowIso = new Date().toISOString();

  try {
    await runTransaction(db, async (tx) => {
      const trfRef = doc(db, 'transfers', transfer.id);
      const trfSnap = await tx.get(trfRef);
      if (!trfSnap.exists()) throw new Error('Dokumen tidak ditemukan.');

      if (payload.action === 'RETURN_SHORTAGE_TO_ORIGIN') {
        const shortageLines = transfer.items.filter((l) => l.qtyDiscrepancy < 0);
        const originBalances = await Promise.all(
          shortageLines.map(async (line) => {
            const balId = toSafeId(`${transfer.fromLocationId}__${line.productId}`, 120);
            const balRef = doc(db, 'inventoryBalances', balId);
            const balSnap = await tx.get(balRef);
            return { line, balRef, balSnap };
          })
        );

        for (const entry of originBalances) {
          if (!entry.balSnap.exists()) continue;
          const shortageQty = Math.abs(entry.line.qtyDiscrepancy);
          const prevPhys = Number(entry.balSnap.data().physicalQty) || 0;
          tx.update(entry.balRef, {
            physicalQty: prevPhys + shortageQty,
            updatedByUid: profile.uid,
            updatedAt: serverTimestamp(),
          });
        }
      }

      tx.update(trfRef, {
        status: 'COMPLETED',
        items: transfer.items,
        totalInTransitQty: 0,
        discrepancyResolution: {
          resolvedByUid: profile.uid,
          resolvedByName: clampString(profile.displayName, 120, 'Supervisor'),
          action: payload.action,
          notes: clampString(payload.notes || 'Diselesaikan oleh Supervisor/Admin', 400),
          resolvedAt: nowIso,
        },
        updatedAt: serverTimestamp(),
      });

      const logId = toSafeId(`log-res-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, 100);
      tx.set(doc(db, 'auditLogs', logId), {
        id: logId,
        actionType: 'DISCREPANCY_RESOLVE',
        locationId: transfer.toLocationId,
        locationName: clampString(transfer.toLocationName, 120, transfer.toLocationId),
        productId: transfer.items[0]?.productId || '',
        productName: clampString(transfer.items[0]?.namaBarang || '', 200),
        referenceDocNumber: transfer.docNumber,
        deltaPhysical: 0,
        deltaInTransit: 0,
        afterPhysical: transfer.totalReceivedQty,
        afterInTransit: 0,
        actorUid: profile.uid,
        actorName: clampString(profile.displayName, 120, 'Supervisor'),
        actorRole: profile.role,
        reason: clampString(
          `Resolusi selisih ${transfer.docNumber} (${payload.action}): ${payload.notes || 'Selesai'}`,
          400
        ),
        orgScope: ORG_SCOPE,
        timestamp: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function cancelTransfer(
  profile: UserProfile,
  payload: { transfer: TransferDocument; reason: string }
): Promise<void> {
  const { transfer } = payload;
  const path = `transfers/${transfer.id}`;
  const nowIso = new Date().toISOString();

  try {
    await runTransaction(db, async (tx) => {
      const trfRef = doc(db, 'transfers', transfer.id);
      const trfSnap = await tx.get(trfRef);
      if (!trfSnap.exists()) throw new Error('Dokumen tidak ditemukan.');
      const liveStatus = trfSnap.data().status as string;
      if (liveStatus === 'COMPLETED' || liveStatus === 'CANCELLED') {
        throw new Error('Dokumen sudah selesai atau dibatalkan.');
      }

      if (liveStatus === 'IN_TRANSIT') {
        const pairs = await Promise.all(
          transfer.items.map(async (line) => {
            const fromRef = doc(
              db,
              'inventoryBalances',
              toSafeId(`${transfer.fromLocationId}__${line.productId}`, 120)
            );
            const toRef = doc(
              db,
              'inventoryBalances',
              toSafeId(`${transfer.toLocationId}__${line.productId}`, 120)
            );
            const [fromSnap, toSnap] = await Promise.all([tx.get(fromRef), tx.get(toRef)]);
            return { line, fromRef, toRef, fromSnap, toSnap };
          })
        );

        for (const p of pairs) {
          if (p.fromSnap.exists()) {
            const prevPhys = Number(p.fromSnap.data().physicalQty) || 0;
            tx.update(p.fromRef, {
              physicalQty: prevPhys + p.line.qtySent,
              updatedByUid: profile.uid,
              updatedAt: serverTimestamp(),
            });
          }
          if (p.toSnap.exists()) {
            const prevTransit = Number(p.toSnap.data().inTransitQty) || 0;
            tx.update(p.toRef, {
              inTransitQty: Math.max(0, prevTransit - p.line.qtySent),
              updatedByUid: profile.uid,
              updatedAt: serverTimestamp(),
            });
          }
        }
      }

      tx.update(trfRef, {
        status: 'CANCELLED',
        items: transfer.items,
        totalInTransitQty: 0,
        cancelInfo: {
          cancelledByUid: profile.uid,
          cancelledByName: clampString(profile.displayName, 120, 'Admin'),
          reason: clampString(payload.reason || 'Dibatalkan oleh admin/supervisor', 400),
          cancelledAt: nowIso,
        },
        updatedAt: serverTimestamp(),
      });

      const logId = toSafeId(`log-can-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, 100);
      tx.set(doc(db, 'auditLogs', logId), {
        id: logId,
        actionType: 'TRANSFER_CANCEL',
        locationId: transfer.fromLocationId,
        locationName: clampString(transfer.fromLocationName, 120, transfer.fromLocationId),
        productId: transfer.items[0]?.productId || '',
        productName: clampString(transfer.items[0]?.namaBarang || '', 200),
        referenceDocNumber: transfer.docNumber,
        deltaPhysical: transfer.totalSentQty,
        deltaInTransit: -transfer.totalSentQty,
        afterPhysical: 0,
        afterInTransit: 0,
        actorUid: profile.uid,
        actorName: clampString(profile.displayName, 120, 'Admin'),
        actorRole: profile.role,
        reason: clampString(
          `Batal transfer ${transfer.docNumber}: ${payload.reason || 'Dibatalkan'}`,
          400
        ),
        orgScope: ORG_SCOPE,
        timestamp: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserRoleAndBooths(
  adminProfile: UserProfile,
  targetUser: UserProfile,
  updates: {
    role: UserRole;
    assignedBoothIds: string[];
    isActive: boolean;
    displayName: string;
  }
): Promise<void> {
  const path = `users/${targetUser.uid}`;
  const cleanBooths =
    updates.role === 'STAFF_BOOTH' || updates.role === 'STAFF_GUDANG_EVENT'
      ? Array.from(new Set(updates.assignedBoothIds.filter(Boolean))).slice(0, 20)
      : [];
  const cleanName = clampString(updates.displayName, 120, targetUser.displayName);

  try {
    await updateDoc(doc(db, 'users', targetUser.uid), {
      role: updates.role,
      assignedBoothIds: cleanBooths,
      isActive: updates.isActive,
      displayName: cleanName,
      updatedAt: serverTimestamp(),
    });

    const scopeLabel =
      updates.role === 'STAFF_GUDANG_EVENT'
        ? cleanBooths.length > 0
          ? `terkunci ${cleanBooths.length} booth`
          : 'semua booth bebas'
        : `${cleanBooths.length} booth`;

    const logId = toSafeId(`log-role-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, 100);
    await setDoc(doc(db, 'auditLogs', logId), {
      id: logId,
      actionType: 'ROLE_CHANGE',
      locationId: DEFAULT_EVENT_WAREHOUSE_ID,
      locationName: 'Manajemen Akses Tim',
      productId: '',
      productName: '',
      referenceDocNumber: targetUser.uid.slice(0, 12),
      deltaPhysical: 0,
      deltaInTransit: 0,
      afterPhysical: 0,
      afterInTransit: 0,
      actorUid: adminProfile.uid,
      actorName: clampString(adminProfile.displayName, 120, 'Admin'),
      actorRole: adminProfile.role,
      reason: clampString(
        `Role ${cleanName} (${targetUser.email}): ${targetUser.role} → ${updates.role} (${scopeLabel})`,
        400
      ),
      orgScope: ORG_SCOPE,
      timestamp: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteUserAccount(
  adminProfile: UserProfile,
  targetUser: UserProfile
): Promise<void> {
  if (adminProfile.role !== 'SUPER_ADMIN') {
    throw new Error('Hanya Developer yang dapat menghapus akun tim.');
  }
  if (targetUser.uid === adminProfile.uid) {
    throw new Error('Tidak dapat menghapus akun Anda sendiri.');
  }
  if (targetUser.role === 'SUPER_ADMIN') {
    throw new Error('Akun Developer tidak dapat dihapus langsung.');
  }

  const path = `users/${targetUser.uid}`;
  try {
    await deleteDoc(doc(db, 'users', targetUser.uid));

    const logId = toSafeId(`log-userdel-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, 100);
    await setDoc(doc(db, 'auditLogs', logId), {
      id: logId,
      actionType: 'ROLE_CHANGE',
      locationId: DEFAULT_EVENT_WAREHOUSE_ID,
      locationName: 'Manajemen Akses Tim',
      productId: '',
      productName: '',
      referenceDocNumber: targetUser.uid.slice(0, 12),
      deltaPhysical: 0,
      deltaInTransit: 0,
      afterPhysical: 0,
      afterInTransit: 0,
      actorUid: adminProfile.uid,
      actorName: clampString(adminProfile.displayName, 120, 'Admin'),
      actorRole: adminProfile.role,
      reason: clampString(
        `Akun ${targetUser.displayName} (${targetUser.email}, role ${targetUser.role}) dihapus dari daftar tim`,
        400
      ),
      orgScope: ORG_SCOPE,
      timestamp: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Direct bypass dispatch from Storage Toko -> Storage Booth (skipping Storage Event)
 * triggered from Barang Keluar. Ensures product and Toko balance exist before atomic dispatch.
 */
export async function dispatchBypassTokoToBooth(
  profile: UserProfile,
  payload: {
    tokoLocation: WarehouseLocation;
    targetBooth: WarehouseLocation;
    stockItem: {
      id: string;
      barcode: string;
      plu: string;
      namaBarang: string;
      sisaAvailableBeforeOut: number;
    };
    qty: number;
    notes?: string;
  }
): Promise<TransferDocument> {
  const cleanQty = Math.max(1, Math.round(payload.qty));
  const productId = toSafeId(payload.stockItem.plu || payload.stockItem.barcode || payload.stockItem.id, 90);
  const namaBarang = clampString(payload.stockItem.namaBarang, 200, 'ITEM');
  const barcode = clampString(payload.stockItem.barcode, 64);
  const plu = clampString(payload.stockItem.plu, 64);

  // 0. Ensure origin Storage Toko location exists in /locations (rules require it)
  const tokoLocPath = `locations/${payload.tokoLocation.id}`;
  const tokoLocRef = doc(db, 'locations', payload.tokoLocation.id);
  let tokoLocSnap;
  try {
    tokoLocSnap = await getDoc(tokoLocRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, tokoLocPath);
  }
  if (!tokoLocSnap.exists()) {
    if (profile.role === 'SUPER_ADMIN') {
      try {
        await setDoc(tokoLocRef, {
          id: payload.tokoLocation.id,
          code: clampString(payload.tokoLocation.code, 32, 'TOKO'),
          name: clampString(payload.tokoLocation.name, 120, 'Storage Toko'),
          type: 'TOKO',
          address: clampString(payload.tokoLocation.address, 240, 'Storage Suplai Toko'),
          isActive: true,
          orgScope: ORG_SCOPE,
          createdByUid: profile.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, tokoLocPath);
      }
    } else {
      throw new Error(
        `Lokasi asal "${payload.tokoLocation.name}" (${payload.tokoLocation.id}) belum terdaftar di database cloud. Minta PIC Event / Admin untuk menginisialisasi lokasi gudang.`
      );
    }
  }

  // 1. Ensure product exists in /products
  const prodPath = `products/${productId}`;
  const prodRef = doc(db, 'products', productId);
  let prodSnap;
  try {
    prodSnap = await getDoc(prodRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, prodPath);
  }
  if (!prodSnap.exists()) {
    try {
      await setDoc(prodRef, {
        id: productId,
        barcode,
        plu,
        namaBarang,
        unit: 'pcs',
        isActive: true,
        orgScope: ORG_SCOPE,
        createdByUid: profile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, prodPath);
    }
  }

  // 2. Ensure Storage Toko has enough physical balance (seed from Dashboard stock if needed)
  const tokoBalId = toSafeId(`${payload.tokoLocation.id}__${productId}`, 120);
  const tokoBalPath = `inventoryBalances/${tokoBalId}`;
  const tokoBalRef = doc(db, 'inventoryBalances', tokoBalId);
  let tokoBalSnap;
  try {
    tokoBalSnap = await getDoc(tokoBalRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, tokoBalPath);
  }
  const currentTokoPhys = tokoBalSnap.exists() ? Number(tokoBalSnap.data().physicalQty) || 0 : 0;
  if (currentTokoPhys < cleanQty) {
    const rawAvail = Number(payload.stockItem.sisaAvailableBeforeOut);
    const safeAvail = Number.isFinite(rawAvail) ? rawAvail : cleanQty;
    const seededPhys = Math.max(cleanQty, Math.round(safeAvail));
    if (tokoBalSnap.exists()) {
      try {
        await updateDoc(tokoBalRef, {
          physicalQty: seededPhys,
          updatedByUid: profile.uid,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, tokoBalPath);
      }
    } else {
      try {
        await setDoc(tokoBalRef, {
          id: tokoBalId,
          locationId: payload.tokoLocation.id,
          locationType: payload.tokoLocation.type,
          productId,
          plu,
          barcode,
          namaBarang,
          physicalQty: seededPhys,
          inTransitQty: 0,
          orgScope: ORG_SCOPE,
          updatedByUid: profile.uid,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, tokoBalPath);
      }
    }
  }

  const product: MasterProduct = {
    id: productId,
    barcode,
    plu,
    namaBarang,
    unit: 'pcs',
    isActive: true,
    orgScope: ORG_SCOPE,
    createdByUid: profile.uid,
  };

  // 3. Atomic TOKO_TO_BOOTH dispatch (Toko physicalQty -= qty, Booth inTransitQty += qty)
  return dispatchTransfer(profile, {
    flowType: 'TOKO_TO_BOOTH',
    fromLocation: payload.tokoLocation,
    toLocation: payload.targetBooth,
    items: [{ product, qtySent: cleanQty }],
    notes: clampString(
      payload.notes
        ? `[Bypass Storage Toko → Booth] ${payload.notes}`
        : 'Bypass langsung dari Storage Toko ke Storage Booth (tanpa Storage Event)',
      400
    ),
  });
}

/**
 * Batched bulk bypass dispatch from Storage Toko -> Storage Booth.
 * Pre-seeds missing products & Toko balances using writeBatch, then creates
 * consolidated TOKO_TO_BOOTH transfer documents (max 100 SKUs per transaction)
 * instead of 1 separate transfer per SKU.
 */
export async function dispatchBulkBypassTokoToBooth(
  profile: UserProfile,
  payload: {
    tokoLocation: WarehouseLocation;
    targetBooth: WarehouseLocation;
    lines: Array<{
      recordId: string;
      stockItem: {
        id: string;
        barcode: string;
        plu: string;
        namaBarang: string;
        sisaAvailableBeforeOut: number;
      };
      qty: number;
    }>;
    notes?: string;
  }
): Promise<{
  transfers: TransferDocument[];
  docNumberByRecordId: Record<string, string>;
}> {
  const cleanLines = payload.lines
    .map((l) => ({ ...l, qty: Math.max(0, Math.round(l.qty)) }))
    .filter((l) => l.qty > 0);
  if (cleanLines.length === 0) {
    return { transfers: [], docNumberByRecordId: {} };
  }

  // Group quantities by productId so duplicate lines aggregate cleanly
  const aggregatedByProduct = new Map<
    string,
    {
      productId: string;
      barcode: string;
      plu: string;
      namaBarang: string;
      totalQty: number;
      seededBeforeOut: number;
      recordIds: string[];
    }
  >();
  for (const line of cleanLines) {
    const productId = toSafeId(
      line.stockItem.plu || line.stockItem.barcode || line.stockItem.id,
      90
    );
    const prev = aggregatedByProduct.get(productId);
    if (prev) {
      prev.totalQty += line.qty;
      prev.seededBeforeOut = Math.max(
        prev.seededBeforeOut,
        Math.round(line.stockItem.sisaAvailableBeforeOut || line.qty)
      );
      prev.recordIds.push(line.recordId);
    } else {
      const rawBefore = Number(line.stockItem.sisaAvailableBeforeOut);
      const safeBefore = Number.isFinite(rawBefore) ? rawBefore : line.qty;
      aggregatedByProduct.set(productId, {
        productId,
        barcode: clampString(line.stockItem.barcode, 64),
        plu: clampString(line.stockItem.plu, 64),
        namaBarang: clampString(line.stockItem.namaBarang, 200, 'ITEM'),
        totalQty: line.qty,
        seededBeforeOut: Math.max(line.qty, Math.round(safeBefore)),
        recordIds: [line.recordId],
      });
    }
  }

  const uniqueEntries = Array.from(aggregatedByProduct.values());

  // 0. Ensure origin Storage Toko location exists in /locations
  const tokoLocPath = `locations/${payload.tokoLocation.id}`;
  const tokoLocRef = doc(db, 'locations', payload.tokoLocation.id);
  let tokoLocSnap;
  try {
    tokoLocSnap = await getDoc(tokoLocRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, tokoLocPath);
  }
  if (!tokoLocSnap.exists()) {
    if (profile.role === 'SUPER_ADMIN') {
      try {
        await setDoc(tokoLocRef, {
          id: payload.tokoLocation.id,
          code: clampString(payload.tokoLocation.code, 32, 'TOKO'),
          name: clampString(payload.tokoLocation.name, 120, 'Storage Toko'),
          type: 'TOKO',
          address: clampString(payload.tokoLocation.address, 240, 'Storage Suplai Toko'),
          isActive: true,
          orgScope: ORG_SCOPE,
          createdByUid: profile.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, tokoLocPath);
      }
    } else {
      throw new Error(
        `Lokasi asal "${payload.tokoLocation.name}" (${payload.tokoLocation.id}) belum terdaftar di database cloud. Minta PIC Event / Admin untuk menginisialisasi lokasi gudang.`
      );
    }
  }

  // 1. Pre-check existing products & Toko balances in parallel batches
  const prodExistence = new Map<string, boolean>();
  const tokoBalMap = new Map<string, { exists: boolean; phys: number }>();

  for (const readChunk of chunkArray(uniqueEntries, 30)) {
    await Promise.all(
      readChunk.map(async (entry) => {
        const prodRef = doc(db, 'products', entry.productId);
        const tokoBalId = toSafeId(`${payload.tokoLocation.id}__${entry.productId}`, 120);
        const tokoBalRef = doc(db, 'inventoryBalances', tokoBalId);
        const [prodSnap, tokoSnap] = await Promise.all([
          getDoc(prodRef).catch((err) => handleFirestoreError(err, OperationType.GET, `products/${entry.productId}`)),
          getDoc(tokoBalRef).catch((err) => handleFirestoreError(err, OperationType.GET, `inventoryBalances/${tokoBalId}`)),
        ]);
        prodExistence.set(entry.productId, prodSnap.exists());
        tokoBalMap.set(entry.productId, {
          exists: tokoSnap.exists(),
          phys: tokoSnap.exists() ? Number(tokoSnap.data().physicalQty) || 0 : 0,
        });
      })
    );
  }

  // 2. Batch-write any missing products & insufficient Toko balances (<= 350 ops per batch)
  const batchOps: Array<(b: ReturnType<typeof writeBatch>) => void> = [];
  for (const entry of uniqueEntries) {
    if (!prodExistence.get(entry.productId)) {
      const prodRef = doc(db, 'products', entry.productId);
      batchOps.push((b) =>
        b.set(prodRef, {
          id: entry.productId,
          barcode: entry.barcode,
          plu: entry.plu,
          namaBarang: entry.namaBarang,
          unit: 'pcs',
          isActive: true,
          orgScope: ORG_SCOPE,
          createdByUid: profile.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }

    const balInfo = tokoBalMap.get(entry.productId);
    const currentPhys = balInfo?.phys ?? 0;
    if (!balInfo?.exists || currentPhys < entry.totalQty) {
      const tokoBalId = toSafeId(`${payload.tokoLocation.id}__${entry.productId}`, 120);
      const tokoBalRef = doc(db, 'inventoryBalances', tokoBalId);
      const seededPhys = Math.max(entry.totalQty, entry.seededBeforeOut);
      if (balInfo?.exists) {
        batchOps.push((b) =>
          b.update(tokoBalRef, {
            physicalQty: seededPhys,
            updatedByUid: profile.uid,
            updatedAt: serverTimestamp(),
          })
        );
      } else {
        batchOps.push((b) =>
          b.set(tokoBalRef, {
            id: tokoBalId,
            locationId: payload.tokoLocation.id,
            locationType: payload.tokoLocation.type,
            productId: entry.productId,
            plu: entry.plu,
            barcode: entry.barcode,
            namaBarang: entry.namaBarang,
            physicalQty: seededPhys,
            inTransitQty: 0,
            orgScope: ORG_SCOPE,
            updatedByUid: profile.uid,
            updatedAt: serverTimestamp(),
          })
        );
      }
    }
  }

  for (const opChunk of chunkArray(batchOps, 350)) {
    const batch = writeBatch(db);
    for (const apply of opChunk) apply(batch);
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `products+inventoryBalances/${payload.tokoLocation.id}`);
    }
  }

  // 3. Dispatch consolidated TOKO_TO_BOOTH transfer documents (100 SKUs per transaction)
  const transfers: TransferDocument[] = [];
  const docNumberByRecordId: Record<string, string> = {};
  const chunks = chunkArray(uniqueEntries, 100);
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const partLabel = chunks.length > 1 ? ` (Bagian ${i + 1}/${chunks.length})` : '';
    const trf = await dispatchTransfer(profile, {
      flowType: 'TOKO_TO_BOOTH',
      fromLocation: payload.tokoLocation,
      toLocation: payload.targetBooth,
      items: chunk.map((entry) => ({
        product: {
          id: entry.productId,
          barcode: entry.barcode,
          plu: entry.plu,
          namaBarang: entry.namaBarang,
          unit: 'pcs',
          isActive: true,
          orgScope: ORG_SCOPE,
          createdByUid: profile.uid,
        },
        qtySent: entry.totalQty,
      })),
      notes: clampString(
        payload.notes
          ? `[Bypass Storage Toko → Booth]${partLabel} ${payload.notes}`
          : `Bypass langsung dari Storage Toko ke Storage Booth (tanpa Storage Event)${partLabel}`,
        400
      ),
    });
    transfers.push(trf);
    for (const entry of chunk) {
      for (const recId of entry.recordIds) {
        docNumberByRecordId[recId] = trf.docNumber;
      }
    }
  }

  return { transfers, docNumberByRecordId };
}

/**
 * Multi-item dispatch from Storage Event -> Storage Booth (EVENT_TO_BOOTH).
 * Ensures products & Event inventory balances reflect Event remaining stock before atomic transfer.
 */
export async function dispatchEventToBoothTransfer(
  profile: UserProfile,
  payload: {
    idOverride?: string;
    docNumberOverride?: string;
    eventLocation: WarehouseLocation;
    targetBooth: WarehouseLocation;
    items: Array<{
      itemId: string;
      barcode: string;
      plu: string;
      namaBarang: string;
      qtySent: number;
      eventAvailableBeforeSend: number;
      note?: string;
    }>;
    senderName?: string;
    transferDate?: string;
    courierName?: string;
    notes?: string;
    deliveryMode?: 'INTERNAL' | 'TRANSPORTER';
    linkedShipmentId?: string;
    linkedShipmentResi?: string;
  }
): Promise<TransferDocument> {
  const validLines = payload.items
    .filter((i) => Math.round(i.qtySent) > 0)
    .slice(0, 150);
  if (validLines.length === 0) {
    throw new Error('Pilih minimal 1 barang dengan jumlah kirim > 0.');
  }

  // Ensure Storage Event location exists in /locations
  const eventLocPath = `locations/${payload.eventLocation.id}`;
  const eventLocRef = doc(db, 'locations', payload.eventLocation.id);
  let eventLocSnap;
  try {
    eventLocSnap = await getDoc(eventLocRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, eventLocPath);
  }
  if (!eventLocSnap.exists()) {
    try {
      await setDoc(eventLocRef, {
        id: payload.eventLocation.id,
        code: clampString(payload.eventLocation.code, 32, 'GDG-EVENT'),
        name: clampString(payload.eventLocation.name, 120, 'Storage Event'),
        type: 'EVENT',
        address: clampString(payload.eventLocation.address, 240, 'Lokasi Storage Event'),
        isActive: true,
        orgScope: ORG_SCOPE,
        createdByUid: profile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, eventLocPath);
    }
  }

  const dispatchItems: Array<{ product: MasterProduct; qtySent: number; note?: string }> = [];

  for (const line of validLines) {
    const cleanQty = Math.max(1, Math.round(line.qtySent));
    const productId = toSafeId(line.plu || line.barcode || line.itemId, 90);
    const namaBarang = clampString(line.namaBarang, 200, 'ITEM');
    const barcode = clampString(line.barcode, 64);
    const plu = clampString(line.plu, 64);

    // 1. Ensure product exists in /products
    const prodPath = `products/${productId}`;
    const prodRef = doc(db, 'products', productId);
    let prodSnap;
    try {
      prodSnap = await getDoc(prodRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, prodPath);
    }
    if (!prodSnap.exists()) {
      try {
        await setDoc(prodRef, {
          id: productId,
          barcode,
          plu,
          namaBarang,
          unit: 'pcs',
          isActive: true,
          orgScope: ORG_SCOPE,
          createdByUid: profile.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, prodPath);
      }
    }

    // 2. Ensure Storage Event balance reflects computed Event stock before atomic deduction
    const eventBalId = toSafeId(`${payload.eventLocation.id}__${productId}`, 120);
    const eventBalPath = `inventoryBalances/${eventBalId}`;
    const eventBalRef = doc(db, 'inventoryBalances', eventBalId);
    let eventBalSnap;
    try {
      eventBalSnap = await getDoc(eventBalRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, eventBalPath);
    }
    const prevEventPhys = eventBalSnap.exists() ? Number(eventBalSnap.data().physicalQty) || 0 : 0;
    if (prevEventPhys < cleanQty) {
      const rawAvail = Number(line.eventAvailableBeforeSend);
      const safeAvail = Number.isFinite(rawAvail) ? rawAvail : cleanQty;
      const seededPhys = Math.max(cleanQty, Math.round(safeAvail));
      if (eventBalSnap.exists()) {
        try {
          await updateDoc(eventBalRef, {
            physicalQty: seededPhys,
            updatedByUid: profile.uid,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, eventBalPath);
        }
      } else {
        try {
          await setDoc(eventBalRef, {
            id: eventBalId,
            locationId: payload.eventLocation.id,
            locationType: 'EVENT',
            productId,
            plu,
            barcode,
            namaBarang,
            physicalQty: seededPhys,
            inTransitQty: 0,
            orgScope: ORG_SCOPE,
            updatedByUid: profile.uid,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, eventBalPath);
        }
      }
    }

    dispatchItems.push({
      product: {
        id: productId,
        barcode,
        plu,
        namaBarang,
        unit: 'pcs',
        isActive: true,
        orgScope: ORG_SCOPE,
        createdByUid: profile.uid,
      },
      qtySent: cleanQty,
      note: line.note,
    });
  }

  return dispatchTransfer(profile, {
    idOverride: payload.idOverride,
    docNumberOverride: payload.docNumberOverride,
    flowType: 'EVENT_TO_BOOTH',
    fromLocation: payload.eventLocation,
    toLocation: payload.targetBooth,
    items: dispatchItems,
    courierName: payload.courierName,
    senderNameOverride: payload.senderName,
    transferDateOverride: payload.transferDate,
    notes: clampString(
      payload.notes || `Pengiriman Storage Event ke ${payload.targetBooth.name}`,
      400
    ),
    deliveryMode: payload.deliveryMode,
    linkedShipmentId: payload.linkedShipmentId,
    linkedShipmentResi: payload.linkedShipmentResi,
  });
}

function sanitizePlacePoint(pt: PlacePoint): Record<string, unknown> {
  const out: Record<string, unknown> = {
    name: clampString(pt.name, 160, 'Lokasi'),
    address: clampString(pt.address, 300),
    lat: Number.isFinite(pt.lat) ? pt.lat : 0,
    lng: Number.isFinite(pt.lng) ? pt.lng : 0,
  };
  if (pt.placeId && pt.placeId.trim()) {
    out.placeId = clampString(pt.placeId, 160);
  }
  return out;
}

function sanitizeLogs(logs: TrackingLog[]): Array<{
  id: string;
  timestamp: string;
  message: string;
  status: ShipmentStatus;
}> {
  return (logs || []).slice(0, 50).map((l, idx) => ({
    id: clampString(l.id, 100, `log-${idx}`),
    timestamp: clampString(l.timestamp, 40, new Date().toISOString()),
    message: clampString(l.message, 400, 'Update'),
    status: l.status || 'DISIAPKAN',
  }));
}

function mapCourierShipment(data: DocumentData): CourierShipment {
  return {
    id: String(data.id || ''),
    resi: String(data.resi || ''),
    courierName: String(data.courierName || ''),
    courierPhone: String(data.courierPhone || '-'),
    vehicleLabel: String(data.vehicleLabel || '-'),
    status: (data.status as ShipmentStatus) || 'DISIAPKAN',
    taskType:
      data.taskType === 'KIRIM_BARANG' ||
      data.taskType === 'KIRIM_NON_STOK' ||
      data.taskType === 'AMBIL_BARANG' ||
      data.taskType === 'ANTAR_ORANG'
        ? (data.taskType as TransporterTaskType)
        : undefined,
    taskNote: typeof data.taskNote === 'string' && data.taskNote ? data.taskNote : undefined,
    sourceStorage:
      data.sourceStorage === 'STORAGE_EVENT' || data.sourceStorage === 'STORAGE_TOKO'
        ? data.sourceStorage
        : undefined,
    destinationStorage: (data.destinationStorage as ShipmentDestinationType) || 'STORAGE_EVENT',
    targetBoothId: typeof data.targetBoothId === 'string' ? data.targetBoothId : undefined,
    targetBoothName: typeof data.targetBoothName === 'string' ? data.targetBoothName : undefined,
    linkedEventTransferId:
      typeof data.linkedEventTransferId === 'string' ? data.linkedEventTransferId : undefined,
    createdAt: timestampToIso(data.createdAt) || new Date().toISOString(),
    outboundIds: Array.isArray(data.outboundIds) ? data.outboundIds.map(String) : [],
    itemsSummary: Array.isArray(data.itemsSummary)
      ? data.itemsSummary.map((item: DocumentData) => ({
          itemId: String(item.itemId || ''),
          plu: String(item.plu || ''),
          namaBarang: String(item.namaBarang || 'ITEM'),
          qty: Number(item.qty) || 0,
        }))
      : [],
    origin: {
      placeId: data.origin?.placeId ? String(data.origin.placeId) : undefined,
      name: String(data.origin?.name || ''),
      address: String(data.origin?.address || ''),
      lat: Number(data.origin?.lat) || 0,
      lng: Number(data.origin?.lng) || 0,
    },
    destination: {
      placeId: data.destination?.placeId ? String(data.destination.placeId) : undefined,
      name: String(data.destination?.name || ''),
      address: String(data.destination?.address || ''),
      lat: Number(data.destination?.lat) || 0,
      lng: Number(data.destination?.lng) || 0,
    },
    kmStart: typeof data.kmStart === 'number' ? data.kmStart : undefined,
    kmEnd: typeof data.kmEnd === 'number' ? data.kmEnd : undefined,
    distanceKm: typeof data.distanceKm === 'number' ? data.distanceKm : undefined,
    distanceMeters: typeof data.distanceMeters === 'number' ? data.distanceMeters : undefined,
    durationMillis: typeof data.durationMillis === 'number' ? data.durationMillis : undefined,
    currentPosition:
      data.currentPosition &&
      typeof data.currentPosition.lat === 'number' &&
      typeof data.currentPosition.lng === 'number'
        ? { lat: data.currentPosition.lat, lng: data.currentPosition.lng }
        : undefined,
    progressPercent: Number(data.progressPercent) || 0,
    trackingMode: (data.trackingMode as CourierShipment['trackingMode']) || 'IDLE',
    logs: Array.isArray(data.logs)
      ? data.logs.map((l: DocumentData) => ({
          id: String(l.id || ''),
          timestamp: String(l.timestamp || ''),
          message: String(l.message || ''),
          status: (l.status as ShipmentStatus) || 'DISIAPKAN',
        }))
      : [],
    eventReceipt: data.eventReceipt
      ? {
          receivedByUid: data.eventReceipt.receivedByUid
            ? String(data.eventReceipt.receivedByUid)
            : undefined,
          receivedByName: String(data.eventReceipt.receivedByName || ''),
          receivedByRole: String(data.eventReceipt.receivedByRole || ''),
          receivedAt: String(data.eventReceipt.receivedAt || ''),
          notes: data.eventReceipt.notes ? String(data.eventReceipt.notes) : undefined,
          hasDiscrepancy: Boolean(data.eventReceipt.hasDiscrepancy),
          items: Array.isArray(data.eventReceipt.items)
            ? data.eventReceipt.items.map((it: DocumentData) => ({
                itemId: String(it.itemId || ''),
                barcode: it.barcode ? String(it.barcode) : undefined,
                plu: String(it.plu || ''),
                namaBarang: String(it.namaBarang || ''),
                qtySent: Number(it.qtySent) || 0,
                qtyReceived: Number(it.qtyReceived) || 0,
              }))
            : [],
          totalReceivedQty: Number(data.eventReceipt.totalReceivedQty) || 0,
        }
      : undefined,
    eventStockCredited: Boolean(data.eventStockCredited),
    podPhotoDataUrl: typeof data.podPhotoDataUrl === 'string' && data.podPhotoDataUrl ? data.podPhotoDataUrl : undefined,
    podPhotoCaption: typeof data.podPhotoCaption === 'string' && data.podPhotoCaption ? data.podPhotoCaption : undefined,
    podPhotoTakenAt: typeof data.podPhotoTakenAt === 'string' && data.podPhotoTakenAt ? data.podPhotoTakenAt : undefined,
    podPhotoTakenBy: typeof data.podPhotoTakenBy === 'string' && data.podPhotoTakenBy ? data.podPhotoTakenBy : undefined,
  };
}

export function subscribeCourierShipments(
  profile: UserProfile,
  callbacks: {
    onShipments: (shipments: CourierShipment[]) => void;
    onError?: (err: Error) => void;
  }
): Unsubscribe {
  if (!profile.isActive || profile.role === 'PENDING') {
    callbacks.onShipments([]);
    return () => {};
  }
  return onSnapshot(
    query(collection(db, 'courierShipments'), where('orgScope', '==', ORG_SCOPE), limit(400)),
    (snap) => {
      const list = snap.docs
        .map((d) => mapCourierShipment(d.data()))
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      callbacks.onShipments(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'courierShipments');
      } catch (wrapped) {
        callbacks.onError?.(wrapped as Error);
      }
    }
  );
}

export function subscribeMasterProducts(
  profile: UserProfile,
  callbacks: {
    onProducts: (products: MasterProduct[]) => void;
    onError?: (err: Error) => void;
  }
): Unsubscribe {
  if (!profile.isActive || profile.role === 'PENDING') {
    callbacks.onProducts([]);
    return () => {};
  }
  return onSnapshot(
    query(collection(db, 'products'), where('orgScope', '==', ORG_SCOPE), limit(500)),
    (snap) => {
      const list = snap.docs
        .map((d) => mapProduct(d.data()))
        .sort((a, b) => a.namaBarang.localeCompare(b.namaBarang));
      callbacks.onProducts(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'products');
      } catch (wrapped) {
        callbacks.onError?.(wrapped as Error);
      }
    }
  );
}

export async function createCloudCourierShipment(
  profile: UserProfile,
  shipment: CourierShipment
): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('AUTH_REQUIRED');
  }
  const actorUid = auth.currentUser.uid || profile.uid;
  const safeId = toSafeId(shipment.id, 100);
  const path = `courierShipments/${safeId}`;
  try {
    const payload: Record<string, unknown> = {
      id: safeId,
      resi: clampString(shipment.resi, 64, `TRP-${Date.now()}`),
      courierName: clampString(shipment.courierName, 120, 'Transporter'),
      courierPhone: clampString(shipment.courierPhone || '-', 40, '-'),
      vehicleLabel: clampString(shipment.vehicleLabel || '-', 120, '-'),
      status:
        shipment.status === 'DALAM_PERJALANAN' ? 'DALAM_PERJALANAN' : 'DISIAPKAN',
      destinationStorage: shipment.destinationStorage || 'STORAGE_EVENT',
      outboundIds: (shipment.outboundIds || []).slice(0, 500).map((id) => clampString(id, 128)),
      itemsSummary: (shipment.itemsSummary || [])
        .filter((i) => Number.isFinite(i.qty) && i.qty > 0)
        .slice(0, 500)
        .map((i) => ({
          itemId: clampString(i.itemId, 128, 'item'),
          plu: clampString(i.plu, 64),
          namaBarang: clampString(i.namaBarang, 200, 'ITEM'),
          qty: Math.max(1, Math.round(i.qty)),
        })),
      origin: sanitizePlacePoint(shipment.origin),
      destination: sanitizePlacePoint(shipment.destination),
      progressPercent: Math.min(
        100,
        Math.max(
          0,
          Math.round(Number.isFinite(shipment.progressPercent) ? shipment.progressPercent : 0)
        )
      ),
      trackingMode: shipment.trackingMode || 'IDLE',
      logs: sanitizeLogs(shipment.logs),
      eventStockCredited: false,
      createdByUid: actorUid,
      orgScope: ORG_SCOPE,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (shipment.taskType) {
      payload.taskType = shipment.taskType;
    }
    if (shipment.taskNote && shipment.taskNote.trim()) {
      payload.taskNote = clampString(shipment.taskNote.trim(), 240);
    }
    if (shipment.sourceStorage) {
      payload.sourceStorage = shipment.sourceStorage;
    }
    if (shipment.targetBoothId) {
      payload.targetBoothId = clampString(shipment.targetBoothId, 64);
    }
    if (shipment.targetBoothName) {
      payload.targetBoothName = clampString(shipment.targetBoothName, 120);
    }
    if (shipment.linkedEventTransferId) {
      payload.linkedEventTransferId = clampString(shipment.linkedEventTransferId, 128);
    }
    if (
      typeof shipment.kmStart === 'number' &&
      Number.isFinite(shipment.kmStart) &&
      shipment.kmStart >= 0
    ) {
      payload.kmStart = shipment.kmStart;
    }
    if (
      typeof shipment.kmEnd === 'number' &&
      Number.isFinite(shipment.kmEnd) &&
      shipment.kmEnd >= 0
    ) {
      payload.kmEnd = shipment.kmEnd;
    }
    if (
      typeof shipment.distanceKm === 'number' &&
      Number.isFinite(shipment.distanceKm) &&
      shipment.distanceKm >= 0
    ) {
      payload.distanceKm = shipment.distanceKm;
    }
    if (
      typeof shipment.distanceMeters === 'number' &&
      Number.isFinite(shipment.distanceMeters) &&
      shipment.distanceMeters >= 0
    ) {
      payload.distanceMeters = Math.round(shipment.distanceMeters);
    }
    if (
      typeof shipment.durationMillis === 'number' &&
      Number.isFinite(shipment.durationMillis) &&
      shipment.durationMillis >= 0
    ) {
      payload.durationMillis = Math.round(shipment.durationMillis);
    }

    await setDoc(doc(db, 'courierShipments', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCloudCourierShipmentProgress(
  shipment: CourierShipment
): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('AUTH_REQUIRED');
  }
  const safeId = toSafeId(shipment.id, 100);
  const path = `courierShipments/${safeId}`;
  const safeStatus: ShipmentStatus =
    shipment.status === 'SELESAI' ? 'TIBA_TUJUAN' : shipment.status;
  try {
    const ref = doc(db, 'courierShipments', safeId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;

    const patch: Record<string, unknown> = {
      status: safeStatus,
      progressPercent: Math.min(
        90,
        Math.max(
          0,
          Math.round(Number.isFinite(shipment.progressPercent) ? shipment.progressPercent : 0)
        )
      ),
      trackingMode: shipment.trackingMode || 'IDLE',
      logs: sanitizeLogs(shipment.logs),
      updatedAt: serverTimestamp(),
    };

    if (
      shipment.currentPosition &&
      Number.isFinite(shipment.currentPosition.lat) &&
      Number.isFinite(shipment.currentPosition.lng)
    ) {
      patch.currentPosition = {
        lat: shipment.currentPosition.lat,
        lng: shipment.currentPosition.lng,
      };
    }
    if (
      typeof shipment.kmStart === 'number' &&
      Number.isFinite(shipment.kmStart) &&
      shipment.kmStart >= 0
    ) {
      patch.kmStart = shipment.kmStart;
    }
    if (
      typeof shipment.kmEnd === 'number' &&
      Number.isFinite(shipment.kmEnd) &&
      shipment.kmEnd >= 0
    ) {
      patch.kmEnd = shipment.kmEnd;
    }
    if (
      typeof shipment.distanceKm === 'number' &&
      Number.isFinite(shipment.distanceKm) &&
      shipment.distanceKm >= 0
    ) {
      patch.distanceKm = shipment.distanceKm;
    }
    if (
      typeof shipment.distanceMeters === 'number' &&
      Number.isFinite(shipment.distanceMeters) &&
      shipment.distanceMeters >= 0
    ) {
      patch.distanceMeters = Math.round(shipment.distanceMeters);
    }

    await updateDoc(ref, patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCloudCourierShipmentKm(
  shipment: CourierShipment
): Promise<void> {
  const safeId = toSafeId(shipment.id, 100);
  const path = `courierShipments/${safeId}`;
  try {
    const ref = doc(db, 'courierShipments', safeId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;

    const patch: Record<string, unknown> = {
      kmStart:
        typeof shipment.kmStart === 'number' && Number.isFinite(shipment.kmStart) && shipment.kmStart >= 0
          ? shipment.kmStart
          : deleteField(),
      kmEnd:
        typeof shipment.kmEnd === 'number' && Number.isFinite(shipment.kmEnd) && shipment.kmEnd >= 0
          ? shipment.kmEnd
          : deleteField(),
      distanceKm:
        typeof shipment.distanceKm === 'number' && Number.isFinite(shipment.distanceKm) && shipment.distanceKm >= 0
          ? shipment.distanceKm
          : deleteField(),
      distanceMeters:
        typeof shipment.distanceMeters === 'number' &&
        Number.isFinite(shipment.distanceMeters) &&
        shipment.distanceMeters >= 0
          ? shipment.distanceMeters
          : deleteField(),
      updatedAt: serverTimestamp(),
    };

    await updateDoc(ref, patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createAndArriveDirectTokoShipment(
  profile: UserProfile,
  shipment: CourierShipment
): Promise<void> {
  await createCloudCourierShipment(profile, {
    ...shipment,
    status: 'DALAM_PERJALANAN',
    progressPercent: 50,
    eventStockCredited: false,
    eventReceipt: undefined,
  });
  await updateCloudCourierShipmentProgress({
    ...shipment,
    status: 'TIBA_TUJUAN',
    progressPercent: 90,
  });
}

export async function confirmCloudShipmentEventReceipt(
  profile: UserProfile,
  shipment: CourierShipment,
  receipt: ShipmentEventReceipt,
  nextLogs: TrackingLog[]
): Promise<void> {
  const safeId = toSafeId(shipment.id, 100);
  const path = `courierShipments/${safeId}`;
  const actorUid = auth.currentUser?.uid || profile.uid;

  try {
    const ref = doc(db, 'courierShipments', safeId);
    let snap;
    try {
      snap = await getDocFromServer(ref);
    } catch {
      snap = await getDoc(ref);
    }
    if (!snap.exists()) return;

    const existingData = snap.data();
    if (existingData?.status === 'SELESAI' && existingData?.eventStockCredited === true) {
      return;
    }

    const receiptItems = (receipt.items || []).slice(0, 500).map((it) => ({
      itemId: clampString(it.itemId, 128, 'item'),
      barcode: clampString(it.barcode || '', 64),
      plu: clampString(it.plu, 64),
      namaBarang: clampString(it.namaBarang, 200, 'ITEM'),
      qtySent: Math.max(0, Math.round(Number(it.qtySent) || 0)),
      qtyReceived: Math.max(0, Math.round(Number(it.qtyReceived) || 0)),
    }));

    const sanitizedReceipt = {
      receivedByUid: actorUid,
      receivedByName: clampString(receipt.receivedByName, 120, profile.displayName || 'PIC Event'),
      receivedByRole: clampString(receipt.receivedByRole, 40, profile.role || 'PIC_EVENT'),
      receivedAt: clampString(receipt.receivedAt, 40, new Date().toISOString()),
      notes: clampString(receipt.notes || '', 400),
      hasDiscrepancy: Boolean(receipt.hasDiscrepancy),
      items: receiptItems,
      totalReceivedQty: Math.max(0, Math.round(Number(receipt.totalReceivedQty) || 0)),
    };

    const sanitizedLogs = sanitizeLogs(nextLogs);

    await updateDoc(ref, {
      status: 'SELESAI',
      progressPercent: 100,
      trackingMode: 'IDLE',
      eventReceipt: sanitizedReceipt,
      eventStockCredited: true,
      logs: sanitizedLogs,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function confirmNewDirectOutboundCloudReceipt(
  profile: UserProfile,
  shipment: CourierShipment,
  receipt: ShipmentEventReceipt,
  nextLogs: TrackingLog[]
): Promise<void> {
  await createCloudCourierShipment(profile, {
    ...shipment,
    status: 'DALAM_PERJALANAN',
    progressPercent: 50,
    eventStockCredited: false,
    eventReceipt: undefined,
  });
  await confirmCloudShipmentEventReceipt(profile, shipment, receipt, nextLogs);
}

export async function updateCloudCourierShipmentPodPhoto(
  shipmentId: string,
  pod: {
    dataUrl: string | null;
    caption?: string;
    takenAt?: string;
    takenBy?: string;
  }
): Promise<void> {
  if (!auth.currentUser) throw new Error('AUTH_REQUIRED');
  const safeId = toSafeId(shipmentId, 100);
  const path = `courierShipments/${safeId}`;
  try {
    const ref = doc(db, 'courierShipments', safeId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    await updateDoc(ref, {
      podPhotoDataUrl: pod.dataUrl ? pod.dataUrl : deleteField(),
      podPhotoCaption: pod.dataUrl && pod.caption ? clampString(pod.caption, 200) : deleteField(),
      podPhotoTakenAt: pod.dataUrl ? clampString(pod.takenAt || new Date().toISOString(), 64) : deleteField(),
      podPhotoTakenBy: pod.dataUrl && pod.takenBy ? clampString(pod.takenBy, 120) : deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeRecentAuditLogs(
  profile: UserProfile,
  callbacks: {
    onLogs: (logs: AuditLogEntry[]) => void;
    onError?: (err: Error) => void;
  }
): Unsubscribe {
  if (!profile.isActive || profile.role !== 'SUPER_ADMIN') {
    callbacks.onLogs([]);
    return () => {};
  }
  return onSnapshot(
    query(collection(db, 'auditLogs'), where('orgScope', '==', ORG_SCOPE), limit(150)),
    (snap) => {
      const list = snap.docs
        .map((d) => mapAuditLog(d.data()))
        .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
      callbacks.onLogs(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'auditLogs');
      } catch (wrapped) {
        callbacks.onError?.(wrapped as Error);
      }
    }
  );
}

export async function deleteCloudCourierShipment(shipmentId: string): Promise<void> {
  const safeId = toSafeId(shipmentId, 100);
  const path = `courierShipments/${safeId}`;
  try {
    const ref = doc(db, 'courierShipments', safeId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    await deleteDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeBoothTransfers(
  profile: UserProfile,
  callbacks: {
    onTransfers: (transfers: TransferDocument[]) => void;
    onError?: (err: Error) => void;
  }
): Unsubscribe {
  if (!profile.isActive || profile.role === 'PENDING') {
    callbacks.onTransfers([]);
    return () => {};
  }

  const handleSubError = (error: unknown, path: string) => {
    try {
      handleFirestoreError(error, OperationType.LIST, path);
    } catch (wrapped) {
      callbacks.onError?.(wrapped as Error);
    }
  };

  if (isScopedEventStaff(profile)) {
    const boothIds = profile.assignedBoothIds.filter(Boolean).slice(0, 20);
    const boothChunks = chunkArray(boothIds, 10);
    const unsubs: Unsubscribe[] = [];
    const bucketMap = new Map<string, TransferDocument[]>();
    const emit = () => {
      const merged = new Map<string, TransferDocument>();
      bucketMap.forEach((arr) => arr.forEach((t) => merged.set(t.id, t)));
      callbacks.onTransfers(
        Array.from(merged.values()).sort((a, b) =>
          (b.createdAt || '').localeCompare(a.createdAt || '')
        )
      );
    };

    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'transfers'),
          where('orgScope', '==', ORG_SCOPE),
          where('flowType', 'in', ['TOKO_TO_EVENT', 'EVENT_TO_TOKO']),
          limit(150)
        ),
        (snap) => {
          bucketMap.set(
            'central',
            snap.docs.map((d) => mapTransfer(d.data()))
          );
          emit();
        },
        (err) => handleSubError(err, 'transfers')
      )
    );

    boothChunks.forEach((chunk, idx) => {
      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'transfers'),
            where('orgScope', '==', ORG_SCOPE),
            where('toLocationId', 'in', chunk),
            limit(150)
          ),
          (snap) => {
            bucketMap.set(
              `in-${idx}`,
              snap.docs.map((d) => mapTransfer(d.data()))
            );
            emit();
          },
          (err) => handleSubError(err, 'transfers')
        )
      );
      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'transfers'),
            where('orgScope', '==', ORG_SCOPE),
            where('fromLocationId', 'in', chunk),
            limit(150)
          ),
          (snap) => {
            bucketMap.set(
              `out-${idx}`,
              snap.docs.map((d) => mapTransfer(d.data()))
            );
            emit();
          },
          (err) => handleSubError(err, 'transfers')
        )
      );
    });

    return () => {
      unsubs.forEach((u) => {
        try {
          u();
        } catch {
          // ignore
        }
      });
    };
  }

  if (isCentralRole(profile.role)) {
    return onSnapshot(
      query(collection(db, 'transfers'), where('orgScope', '==', ORG_SCOPE), limit(500)),
      (snap) => {
        const list = snap.docs
          .map((d) => mapTransfer(d.data()))
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        callbacks.onTransfers(list);
      },
      (err) => handleSubError(err, 'transfers')
    );
  }

  if (profile.role === 'STAFF_BOOTH') {
    const boothIds = profile.assignedBoothIds.filter(Boolean).slice(0, 20);
    const boothChunks = chunkArray(boothIds, 10);
    if (boothChunks.length === 0) {
      callbacks.onTransfers([]);
      return () => {};
    }
    const unsubs: Unsubscribe[] = [];
    const chunkMap = new Map<number, TransferDocument[]>();
    const emit = () => {
      const merged = new Map<string, TransferDocument>();
      chunkMap.forEach((arr) => arr.forEach((t) => merged.set(t.id, t)));
      callbacks.onTransfers(
        Array.from(merged.values()).sort((a, b) =>
          (b.createdAt || '').localeCompare(a.createdAt || '')
        )
      );
    };

    boothChunks.forEach((chunk, idx) => {
      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'transfers'),
            where('orgScope', '==', ORG_SCOPE),
            where('toLocationId', 'in', chunk),
            limit(150)
          ),
          (snap) => {
            chunkMap.set(
              idx,
              snap.docs.map((d) => mapTransfer(d.data()))
            );
            emit();
          },
          (err) => handleSubError(err, 'transfers')
        )
      );
    });

    return () => {
      unsubs.forEach((u) => {
        try {
          u();
        } catch {
          // ignore
        }
      });
    };
  }

  callbacks.onTransfers([]);
  return () => {};
}

function parseCloudWhitewashMeta(raw: unknown): CloudWhitewashMeta | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const version = Number(obj.version);
  const executedAt = typeof obj.executedAt === 'string' ? obj.executedAt : '';
  const executedByUid = typeof obj.executedByUid === 'string' ? obj.executedByUid : '';
  const executedByName = typeof obj.executedByName === 'string' ? obj.executedByName : '';
  if (!Number.isFinite(version) || version < 1 || !executedAt || !executedByUid) {
    return null;
  }
  const meta: CloudWhitewashMeta = {
    version,
    executedAt,
    executedByUid,
    executedByName: executedByName || 'Admin',
    deleteAllSkus: Boolean(obj.deleteAllSkus),
    resetItemMovements: Boolean(obj.resetItemMovements),
    zeroDcAwal: Boolean(obj.zeroDcAwal),
    clearSales: Boolean(obj.clearSales),
    clearOutbounds: Boolean(obj.clearOutbounds),
    clearShipments: Boolean(obj.clearShipments),
    clearDailyAndFinalOpnames: Boolean(obj.clearDailyAndFinalOpnames),
    clearEventAndBoothTransfers: Boolean(obj.clearEventAndBoothTransfers),
    clearBoothsAndSkuMap: Boolean(obj.clearBoothsAndSkuMap),
    applyNewEventSchedule: Boolean(obj.applyNewEventSchedule),
  };
  if (typeof obj.newEventName === 'string' && obj.newEventName.trim()) {
    meta.newEventName = obj.newEventName.trim();
  }
  if (typeof obj.newStartIso === 'string' && obj.newStartIso.trim()) {
    meta.newStartIso = obj.newStartIso.trim();
  }
  if (typeof obj.newEndIso === 'string' && obj.newEndIso.trim()) {
    meta.newEndIso = obj.newEndIso.trim();
  }
  return meta;
}

function parseBoothSkuConfig(raw: unknown): BoothSkuConfigMap | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const out: BoothSkuConfigMap = {};
  const entries = Object.entries(obj).slice(0, 100);
  for (const [boothId, val] of entries) {
    if (!boothId || !val || typeof val !== 'object') continue;
    const ruleObj = val as Record<string, unknown>;
    const brandKeywords = normalizeBrandKeywords(
      Array.isArray(ruleObj.brandKeywords) ? (ruleObj.brandKeywords as string[]) : undefined
    );
    const hasManual = Array.isArray(ruleObj.allowedItemIds);
    const allowedItemIds = hasManual
      ? Array.from(
          new Set(
            (ruleObj.allowedItemIds as unknown[])
              .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
              .map((x) => x.trim().slice(0, 128))
          )
        ).slice(0, 500)
      : undefined;
    if (brandKeywords.length > 0 || allowedItemIds !== undefined) {
      out[boothId] = {
        ...(brandKeywords.length > 0 ? { brandKeywords } : {}),
        ...(allowedItemIds !== undefined ? { allowedItemIds } : {}),
      };
    }
  }
  return out;
}

export function subscribeRoleConfigs(
  profile: UserProfile,
  callbacks: {
    onConfigs: (configs: RoleConfigMap) => void;
    onWhitewashMeta?: (meta: CloudWhitewashMeta) => void;
    onBoothSkuConfig?: (config: BoothSkuConfigMap) => void;
    onError?: (err: Error) => void;
  }
): Unsubscribe {
  if (!profile.isActive || profile.role === 'PENDING') {
    return () => {};
  }

  const ref = doc(db, 'roleSettings', 'default');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as Record<string, unknown>;
      const rawRoles =
        data.roles && typeof data.roles === 'object'
          ? (data.roles as Partial<Record<UserRole, Partial<RoleCustomConfig>>>)
          : {};
      callbacks.onConfigs(mergeRoleConfigs(rawRoles));
      const meta = parseCloudWhitewashMeta(data.whitewashMeta);
      if (meta) {
        callbacks.onWhitewashMeta?.(meta);
      }
      if ('boothSkuConfig' in data) {
        const skuCfg = parseBoothSkuConfig(data.boothSkuConfig);
        if (skuCfg) {
          callbacks.onBoothSkuConfig?.(skuCfg);
        }
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, 'roleSettings/default');
      } catch (wrapped) {
        callbacks.onError?.(wrapped as Error);
      }
    }
  );
}

export async function saveCloudBoothSkuConfig(
  adminProfile: UserProfile,
  currentConfigs: RoleConfigMap,
  rawConfig: BoothSkuConfigMap
): Promise<void> {
  if (adminProfile.role !== 'SUPER_ADMIN') return;
  const path = 'roleSettings/default';
  const ref = doc(db, 'roleSettings', 'default');
  const sanitized = parseBoothSkuConfig(rawConfig) || {};
  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        id: 'default',
        roles: mergeRoleConfigs(currentConfigs),
        boothSkuConfig: sanitized,
        orgScope: ORG_SCOPE,
        updatedByUid: adminProfile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        boothSkuConfig: sanitized,
        updatedByUid: adminProfile.uid,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveCloudRoleConfigs(
  adminProfile: UserProfile,
  configs: RoleConfigMap
): Promise<void> {
  if (adminProfile.role !== 'SUPER_ADMIN') return;
  const path = 'roleSettings/default';
  const ref = doc(db, 'roleSettings', 'default');
  const normalized = mergeRoleConfigs(configs);
  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        id: 'default',
        roles: normalized,
        orgScope: ORG_SCOPE,
        updatedByUid: adminProfile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        roles: normalized,
        updatedByUid: adminProfile.uid,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveCloudWhitewashMeta(
  adminProfile: UserProfile,
  currentConfigs: RoleConfigMap,
  meta: Omit<CloudWhitewashMeta, 'executedByUid' | 'executedByName'>
): Promise<CloudWhitewashMeta> {
  if (adminProfile.role !== 'SUPER_ADMIN') {
    throw new Error('Hanya Developer yang dapat menyinkronkan Pemutihan Event ke cloud.');
  }
  const path = 'roleSettings/default';
  const ref = doc(db, 'roleSettings', 'default');
  const cleanMeta: CloudWhitewashMeta = {
    version: Math.max(1, Math.floor(meta.version)),
    executedAt: clampString(meta.executedAt, 40, new Date().toISOString()),
    executedByUid: adminProfile.uid,
    executedByName: clampString(adminProfile.displayName, 120, 'Admin'),
    deleteAllSkus: Boolean(meta.deleteAllSkus),
    resetItemMovements: Boolean(meta.resetItemMovements),
    zeroDcAwal: Boolean(meta.zeroDcAwal),
    clearSales: Boolean(meta.clearSales),
    clearOutbounds: Boolean(meta.clearOutbounds),
    clearShipments: Boolean(meta.clearShipments),
    clearDailyAndFinalOpnames: Boolean(meta.clearDailyAndFinalOpnames),
    clearEventAndBoothTransfers: Boolean(meta.clearEventAndBoothTransfers),
    clearBoothsAndSkuMap: Boolean(meta.clearBoothsAndSkuMap),
    applyNewEventSchedule: Boolean(meta.applyNewEventSchedule),
  };
  const cleanName = clampString(meta.newEventName, 140);
  const cleanStart = clampString(meta.newStartIso, 32);
  const cleanEnd = clampString(meta.newEndIso, 32);
  if (cleanName) cleanMeta.newEventName = cleanName;
  if (cleanStart) cleanMeta.newStartIso = cleanStart;
  if (cleanEnd) cleanMeta.newEndIso = cleanEnd;

  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        id: 'default',
        roles: mergeRoleConfigs(currentConfigs),
        whitewashMeta: cleanMeta,
        orgScope: ORG_SCOPE,
        updatedByUid: adminProfile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        whitewashMeta: cleanMeta,
        updatedByUid: adminProfile.uid,
        updatedAt: serverTimestamp(),
      });
    }
    return cleanMeta;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
    return cleanMeta;
  }
}

export async function setCloudProductActive(
  profile: UserProfile,
  productId: string,
  isActive: boolean
): Promise<void> {
  if (profile.role !== 'SUPER_ADMIN' && profile.role !== 'ADMIN_GUDANG_TOKO') return;
  const safeId = toSafeId(productId, 90);
  if (!safeId) return;
  const path = `products/${safeId}`;
  const ref = doc(db, 'products', safeId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    if (Boolean(snap.data().isActive) === isActive) return;
    await updateDoc(ref, {
      isActive,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function whitewashCloudEventData(
  adminProfile: UserProfile,
  options: {
    clearShipments: boolean;
    clearEventAndBoothTransfers: boolean;
    zeroTokoBalances: boolean;
    clearBooths: boolean;
    deactivateAllProducts?: boolean;
    newEventName?: string;
  }
): Promise<{
  deletedShipments: number;
  cancelledTransfers: number;
  zeroedBalances: number;
  deletedBooths: number;
  deactivatedProducts: number;
}> {
  if (adminProfile.role !== 'SUPER_ADMIN') {
    throw new Error('Hanya Developer yang dapat memutihkan data cloud event.');
  }

  let deletedShipments = 0;
  let cancelledTransfers = 0;
  let zeroedBalances = 0;
  let deletedBooths = 0;
  let deactivatedProducts = 0;

  if (options.clearShipments) {
    while (true) {
      const snap = await getDocs(
        query(collection(db, 'courierShipments'), where('orgScope', '==', ORG_SCOPE), limit(400))
      );
      if (snap.empty) break;
      const batch = writeBatch(db);
      for (const d of snap.docs) {
        batch.delete(d.ref);
        deletedShipments += 1;
      }
      await batch.commit();
      if (snap.docs.length < 400) break;
    }
  }

  if (options.clearEventAndBoothTransfers) {
    const transferSnap = await getDocs(
      query(collection(db, 'transfers'), where('orgScope', '==', ORG_SCOPE), limit(500))
    );
    for (const d of transferSnap.docs) {
      const tr = mapTransfer(d.data());
      if (tr.status !== 'COMPLETED' && tr.status !== 'CANCELLED') {
        await cancelTransfer(adminProfile, {
          transfer: tr,
          reason: 'Pemutihan Event oleh Admin',
        });
        cancelledTransfers += 1;
      }
    }
  }

  if (options.clearEventAndBoothTransfers || options.zeroTokoBalances) {
    const balSnap = await getDocs(
      query(collection(db, 'inventoryBalances'), where('orgScope', '==', ORG_SCOPE), limit(1000))
    );
    const toZero = balSnap.docs.filter((d) => {
      const data = d.data();
      const locType = data.locationType as LocationType | undefined;
      const shouldZero =
        (options.clearEventAndBoothTransfers && (locType === 'EVENT' || locType === 'BOOTH')) ||
        (options.zeroTokoBalances && locType === 'TOKO');
      return (
        shouldZero &&
        ((Number(data.physicalQty) || 0) !== 0 || (Number(data.inTransitQty) || 0) !== 0)
      );
    });
    for (const chunk of chunkArray(toZero, 400)) {
      const batch = writeBatch(db);
      for (const d of chunk) {
        batch.update(d.ref, {
          physicalQty: 0,
          inTransitQty: 0,
          updatedByUid: adminProfile.uid,
          updatedAt: serverTimestamp(),
        });
        zeroedBalances += 1;
      }
      await batch.commit();
    }
  }

  if (options.clearBooths) {
    const locSnap = await getDocs(
      query(collection(db, 'locations'), where('orgScope', '==', ORG_SCOPE), limit(500))
    );
    const boothDocs = locSnap.docs.filter((d) => d.data().type === 'BOOTH');
    for (const chunk of chunkArray(boothDocs, 400)) {
      const batch = writeBatch(db);
      for (const d of chunk) {
        batch.delete(d.ref);
        deletedBooths += 1;
      }
      await batch.commit();
    }
  }

  if (options.deactivateAllProducts) {
    const prodSnap = await getDocs(
      query(collection(db, 'products'), where('orgScope', '==', ORG_SCOPE), limit(500))
    );
    const activeDocs = prodSnap.docs.filter((d) => d.data().isActive !== false);
    const chunks = chunkArray(activeDocs, 300);
    for (const chunk of chunks) {
      const batch = writeBatch(db);
      for (const d of chunk) {
        batch.update(d.ref, {
          isActive: false,
          updatedAt: serverTimestamp(),
        });
        deactivatedProducts += 1;
      }
      await batch.commit();
    }
  }

  const logId = toSafeId(`log-whitewash-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, 100);
  await setDoc(doc(db, 'auditLogs', logId), {
    id: logId,
    actionType: 'EVENT_CLOSING',
    locationId: DEFAULT_EVENT_WAREHOUSE_ID,
    locationName: 'Pemutihan Event',
    productId: '',
    productName: '',
    referenceDocNumber: `WHITEWASH-${new Date().toISOString().slice(0, 10)}`,
    deltaPhysical: 0,
    deltaInTransit: 0,
    afterPhysical: 0,
    afterInTransit: 0,
    actorUid: adminProfile.uid,
    actorName: clampString(adminProfile.displayName, 120, 'Admin'),
    actorRole: adminProfile.role,
    reason: clampString(
      `Pemutihan Event${options.newEventName ? ` -> ${options.newEventName}` : ''}: ${deletedShipments} resi, ${cancelledTransfers} transfer, ${zeroedBalances} saldo, ${deletedBooths} booth, ${deactivatedProducts} katalog produk dinonaktifkan`,
      400
    ),
    orgScope: ORG_SCOPE,
    timestamp: serverTimestamp(),
  });

  return {
    deletedShipments,
    cancelledTransfers,
    zeroedBalances,
    deletedBooths,
    deactivatedProducts,
  };
}

/**
 * Append-only audit log for Booth receipt quantity corrections.
 * Restricted strictly to SUPER_ADMIN, SUPERVISOR_EVENT, and ADMIN_GUDANG_TOKO by Firestore rules.
 */
export async function recordBoothCorrectionAuditLog(
  profile: UserProfile,
  payload: {
    boothId: string;
    boothName: string;
    referenceNo: string;
    productId: string;
    productName: string;
    deltaQty: number;
    afterQty: number;
    reason: string;
  }
): Promise<void> {
  const logId = toSafeId(`log-bcor-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, 100);
  const path = `auditLogs/${logId}`;
  try {
    await setDoc(doc(db, 'auditLogs', logId), {
      id: logId,
      actionType: 'POST_CLOSE_CORRECTION',
      locationId: toSafeId(payload.boothId || DEFAULT_EVENT_WAREHOUSE_ID, 64),
      locationName: clampString(payload.boothName, 120, 'Storage Booth'),
      productId: clampString(payload.productId, 128),
      productName: clampString(payload.productName, 200),
      referenceDocNumber: clampString(payload.referenceNo, 64),
      deltaPhysical: Math.round(payload.deltaQty),
      deltaInTransit: 0,
      afterPhysical: Math.max(0, Math.round(payload.afterQty)),
      afterInTransit: 0,
      actorUid: profile.uid,
      actorName: clampString(profile.displayName, 120, 'Petugas'),
      actorRole: profile.role,
      reason: clampString(payload.reason, 400, 'Koreksi qty penerimaan Booth'),
      orgScope: ORG_SCOPE,
      timestamp: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}
