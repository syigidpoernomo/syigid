export type UserRole =
  | 'SUPER_ADMIN'
  | 'ADMIN_GUDANG_TOKO'
  | 'STAFF_GUDANG_EVENT'
  | 'SUPERVISOR_EVENT'
  | 'STAFF_BOOTH'
  | 'TRANSPORTER'
  | 'PENDING';

export type LocationType = 'TOKO' | 'EVENT' | 'BOOTH';

export type TransferFlowType =
  | 'TOKO_TO_EVENT'
  | 'TOKO_TO_BOOTH'
  | 'EVENT_TO_BOOTH'
  | 'BOOTH_TO_EVENT'
  | 'EVENT_TO_TOKO';

export type TransferStatus =
  | 'DRAFT'
  | 'PENDING_DISPATCH'
  | 'IN_TRANSIT'
  | 'PARTIAL_RECEIVED'
  | 'NEEDS_INSPECTION'
  | 'RECEIVED_WITH_DISCREPANCY'
  | 'COMPLETED'
  | 'CANCELLED';

export type ReceiptConditionStatus = 'BAIK' | 'SEBAGIAN' | 'SELISIH' | 'RUSAK_SEBAGIAN';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  assignedBoothIds: string[];
  storeId?: string;
  isActive: boolean;
  orgScope: 'kartustok-internal';
  createdAt?: string;
  updatedAt?: string;
}

export interface WarehouseLocation {
  id: string;
  code: string;
  name: string;
  type: LocationType;
  address: string;
  eventId?: string;
  eventName?: string;
  isActive: boolean;
  hasOwnEventStorage?: boolean;
  allowedItemIds?: string[];
  orgScope: 'kartustok-internal';
  createdByUid: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface MasterProduct {
  id: string;
  barcode: string;
  plu: string;
  namaBarang: string;
  unit: string;
  isActive: boolean;
  orgScope: 'kartustok-internal';
  createdByUid: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface InventoryBalance {
  id: string;
  locationId: string;
  locationType: LocationType;
  eventId?: string;
  eventName?: string;
  productId: string;
  plu: string;
  barcode: string;
  namaBarang: string;
  physicalQty: number;
  inTransitQty: number;
  orgScope: 'kartustok-internal';
  updatedByUid: string;
  updatedAt?: string;
}

export interface TransferLineItem {
  productId: string;
  barcode: string;
  plu: string;
  namaBarang: string;
  qtySent: number;
  qtyReceived: number;
  qtyDiscrepancy: number;
  note?: string;
}

export interface TransferDispatchProof {
  suratJalanNo: string;
  notes: string;
  dispatchedAt: string;
  courierName?: string;
}

export interface TransferReceiptProof {
  bastNo: string;
  receivedByName: string;
  receiverTitle?: string;
  conditionStatus: ReceiptConditionStatus;
  notes: string;
  receivedAt: string;
  proofUrl?: string;
}

export interface TransferDiscrepancyResolution {
  resolvedByUid: string;
  resolvedByName: string;
  action: 'ADJUST_TO_ACTUAL' | 'RETURN_SHORTAGE_TO_ORIGIN';
  notes: string;
  resolvedAt: string;
}

export interface TransferCancelInfo {
  cancelledByUid: string;
  cancelledByName: string;
  reason: string;
  cancelledAt: string;
}

export interface TransferDocument {
  id: string;
  docNumber: string;
  qrPayload?: string;
  eventId?: string;
  eventCode?: string;
  eventName?: string;
  flowType: TransferFlowType;
  fromLocationId: string;
  fromLocationName: string;
  toLocationId: string;
  toLocationName: string;
  transferDate: string;
  senderUid: string;
  senderName: string;
  receiverUid: string;
  receiverName: string;
  status: TransferStatus;
  items: TransferLineItem[];
  totalSentQty: number;
  totalReceivedQty: number;
  totalInTransitQty: number;
  totalDiscrepancyQty: number;
  isSpecialCorrection?: boolean;
  deliveryMode?: 'INTERNAL' | 'TRANSPORTER';
  linkedShipmentId?: string;
  linkedShipmentResi?: string;
  dispatchProof: TransferDispatchProof;
  receiptProof?: TransferReceiptProof;
  discrepancyResolution?: TransferDiscrepancyResolution;
  cancelInfo?: TransferCancelInfo;
  orgScope: 'kartustok-internal';
  createdAt?: string;
  updatedAt?: string;
}

export interface AuditLogEntry {
  id: string;
  actionType:
    | 'STOCK_IN'
    | 'STOCK_OUT'
    | 'STOCK_ADJUSTMENT'
    | 'TRANSFER_DISPATCH'
    | 'TRANSFER_RECEIVE'
    | 'DISCREPANCY_RESOLVE'
    | 'TRANSFER_CANCEL'
    | 'BOOTH_CHANGE'
    | 'ROLE_CHANGE'
    | 'EVENT_CHANGE'
    | 'EVENT_CLOSING'
    | 'RESI_DRAFT'
    | 'RETURN_DISPATCH'
    | 'RETURN_RECEIVE'
    | 'POST_CLOSE_CORRECTION';
  eventId?: string;
  eventName?: string;
  locationId: string;
  locationName: string;
  productId: string;
  productName: string;
  referenceDocNumber: string;
  deltaPhysical: number;
  deltaInTransit: number;
  afterPhysical: number;
  afterInTransit: number;
  actorUid: string;
  actorName: string;
  actorRole: string;
  reason: string;
  orgScope: 'kartustok-internal';
  timestamp?: string;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: 'Developer',
  ADMIN_GUDANG_TOKO: 'PIC Storage Toko',
  STAFF_GUDANG_EVENT: 'PIC Storage Event',
  SUPERVISOR_EVENT: 'Admin PIC Event',
  STAFF_BOOTH: 'PIC Storage Booth',
  TRANSPORTER: 'Kurir / Transporter',
  PENDING: 'Menunggu Persetujuan',
};

export type BoothAccessScope = 'all' | 'assigned' | 'none';

export interface RolePermissionsConfig {
  dashboard: boolean;
  storageToko: boolean;
  storageEvent: boolean;
  storageBooth: BoothAccessScope;
  fileInput: boolean;
  dailyStock: boolean;
  finalStock: boolean;
  sales: boolean;
  jastiper?: boolean;
  outbound: boolean;
  transporter: boolean;
  eventSettings: boolean;
  confirmEventReceipt: boolean;
  confirmBoothReceipt: boolean;
  manageBoothSkus: boolean;
  whitewashEvent?: boolean;
  activityLog?: boolean;
  manageRoles: boolean;
}

export interface RoleCustomConfig {
  label: string;
  description: string;
  isDeleted?: boolean;
  permissions: RolePermissionsConfig;
}

export type RoleConfigMap = Record<UserRole, RoleCustomConfig>;

export interface CloudWhitewashMeta {
  version: number;
  executedAt: string;
  executedByUid: string;
  executedByName: string;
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
}

export interface BoothSkuRule {
  brandKeywords?: string[];
  allowedItemIds?: string[];
}

export type BoothSkuConfigMap = Record<string, BoothSkuRule>;

export function normalizeBrandKeywords(raw?: string | string[] | null): string[] {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
    ? raw.split(/[,;\n]+/)
    : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of list) {
    const cleaned = String(entry || '').trim().toUpperCase().slice(0, 40);
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    out.push(cleaned);
    if (out.length >= 20) break;
  }
  return out;
}

export function itemMatchesBrandKeywords(
  namaBarang: string,
  keywords?: string[] | null
): boolean {
  const cleanKw = normalizeBrandKeywords(keywords);
  if (cleanKw.length === 0) return false;
  const upperName = (namaBarang || '').trim().toUpperCase();
  return cleanKw.some((kw) => upperName.includes(kw));
}

const GENERIC_BOOTH_NAME_WORDS = new Set([
  'BOOTH',
  'STAND',
  'STALL',
  'COUNTER',
  'STORE',
  'SHOP',
  'TOKO',
  'EVENT',
  'STORAGE',
  'GUDANG',
  'BRAND',
  'POP',
  'UP',
  'POPUP',
  'OFFICIAL',
  'AREA',
  'CABANG',
  'RAK',
  'MEJA',
  'STAGE',
  'HALL',
  'LT',
  'LANTAI',
  'NO',
  'TIM',
  'TEAM',
  'PIC',
  'UNIT',
  'ZONE',
  'ZONA',
  'MAIN',
  'UTAMA',
  'PUSAT',
  'NEW',
  'BARU',
  'TEST',
  'DEMO',
  'ID',
  'INDONESIA',
  'BTH',
  'EV',
  'DAN',
  'AND',
  'THE',
]);

export function inferBoothBrandKeywordsFromName(boothName?: string | null): string[] {
  const cleaned = String(boothName || '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]+/g, ' ')
    .trim();
  if (!cleaned) return [];
  const tokens = cleaned
    .split(/\s+/)
    .filter((tok) => tok.length >= 3 && !/^\d+$/.test(tok) && !GENERIC_BOOTH_NAME_WORDS.has(tok));
  if (tokens.length === 0) return [];
  if (tokens.length === 1) return [tokens[0]];
  // Prefer the full meaningful brand phrase (e.g. "MAKE OVER") so we don't falsely match common words
  return [tokens.join(' ')];
}

export function getEffectiveBoothBrandKeywords(booth: {
  name?: string;
  brandKeywords?: string[] | null;
}): string[] {
  const explicit = normalizeBrandKeywords(booth.brandKeywords);
  if (explicit.length > 0) return explicit;
  return inferBoothBrandKeywordsFromName(booth.name);
}

export interface BoothFilterTarget {
  id: string;
  name?: string;
  brandKeywords?: string[] | null;
  allowedItemIds?: string[] | null;
}

/**
 * Checks whether a single item line belongs to `booth`.
 * Handles combined multi-brand shipments (e.g. Emina + Wardah in one resi) cleanly:
 * - Respects explicit targetBoothId when set on the parent shipment/outbound.
 * - Uses explicit allowedItemIds / brandKeywords when configured.
 * - Falls back to brand keywords inferred from Booth names (e.g. "Booth Emina" -> "EMINA")
 *   so Wardah never leaks into Booth Emina and Emina never leaks into Booth Wardah.
 */
export function lineMatchesBooth(
  booth: BoothFilterTarget,
  allBooths: BoothFilterTarget[],
  line: {
    itemId?: string;
    productId?: string;
    namaBarang?: string;
    barcode?: string;
    plu?: string;
  },
  explicitTargetBoothId?: string | null
): boolean {
  if (explicitTargetBoothId) {
    return explicitTargetBoothId === booth.id;
  }

  const itemId = line.itemId || line.productId || '';
  const nama = (line.namaBarang || '').trim();
  const explicitKw = normalizeBrandKeywords(booth.brandKeywords);
  const hasExplicitIds = Array.isArray(booth.allowedItemIds);
  const allowedSet = hasExplicitIds ? new Set(booth.allowedItemIds || []) : null;

  // 1. Explicit rules configured on this Booth take highest priority
  if (explicitKw.length > 0 || hasExplicitIds) {
    if (explicitKw.length > 0 && nama && itemMatchesBrandKeywords(nama, explicitKw)) {
      return true;
    }
    if (allowedSet && itemId && allowedSet.has(itemId)) {
      // Guard against stale manual allowlists containing another booth's explicit brand
      if (nama && explicitKw.length > 0 && !itemMatchesBrandKeywords(nama, explicitKw)) {
        return false;
      }
      return true;
    }
    return false;
  }

  // 2. Fallback: smart brand matching inferred from Booth name (e.g. "Booth Emina" vs "Booth Wardah")
  const inferredKw = inferBoothBrandKeywordsFromName(booth.name);
  if (inferredKw.length > 0 && nama) {
    if (itemMatchesBrandKeywords(nama, inferredKw)) {
      return true;
    }
    // Check whether this item clearly belongs to another booth's brand keywords
    const matchesOtherBooth = allBooths.some((other) => {
      if (other.id === booth.id) return false;
      const otherKw = getEffectiveBoothBrandKeywords(other);
      return otherKw.length > 0 && itemMatchesBrandKeywords(nama, otherKw);
    });
    if (matchesOtherBooth) {
      return false;
    }
    // If there are multiple booths with distinct inferred brands, keep non-matching items out of the wrong brand booth
    const otherDistinctBrandCount = allBooths.filter((other) => {
      if (other.id === booth.id) return false;
      const otherKw = getEffectiveBoothBrandKeywords(other);
      return otherKw.length > 0;
    }).length;
    if (otherDistinctBrandCount > 0) {
      return false;
    }
  }

  // If this booth has no inferred keywords, exclude items that clearly belong to another booth
  if (inferredKw.length === 0 && nama) {
    const claimedByOther = allBooths.some((other) => {
      if (other.id === booth.id) return false;
      const otherKw = getEffectiveBoothBrandKeywords(other);
      return otherKw.length > 0 && itemMatchesBrandKeywords(nama, otherKw);
    });
    if (claimedByOther) {
      return false;
    }
  }

  return true;
}

export function resolveBoothAllowedItemIds(
  rule: BoothSkuRule | undefined,
  catalog: Array<{ id: string; namaBarang: string }>
): string[] | undefined {
  if (!rule) return undefined;
  const keywords = normalizeBrandKeywords(rule.brandKeywords);
  const hasManualList = Array.isArray(rule.allowedItemIds);

  if (keywords.length === 0 && !hasManualList) {
    return undefined;
  }

  const result = new Set<string>();
  if (hasManualList) {
    for (const id of rule.allowedItemIds || []) {
      if (id) result.add(id);
    }
  }
  if (keywords.length > 0) {
    for (const item of catalog) {
      if (itemMatchesBrandKeywords(item.namaBarang, keywords)) {
        result.add(item.id);
      }
    }
  }
  return Array.from(result);
}

export const DEFAULT_ROLE_CONFIGS: RoleConfigMap = {
  SUPER_ADMIN: {
    label: ROLE_LABELS.SUPER_ADMIN,
    description:
      'Pemantau & pengendali penuh seluruh toko, menu Authorized global, Tampilan, serta ubah/hapus Nama & Kode Toko.',
    isDeleted: false,
    permissions: {
      dashboard: true,
      storageToko: true,
      storageEvent: true,
      storageBooth: 'all',
      fileInput: true,
      dailyStock: true,
      finalStock: true,
      sales: true,
      jastiper: true,
      outbound: true,
      transporter: true,
      eventSettings: true,
      confirmEventReceipt: true,
      confirmBoothReceipt: true,
      manageBoothSkus: true,
      whitewashEvent: true,
      activityLog: true,
      manageRoles: true,
    },
  },
  SUPERVISOR_EVENT: {
    label: ROLE_LABELS.SUPERVISOR_EVENT,
    description:
      'Mengatur operasional dan tim tokonya sendiri (termasuk menyetujui staff baru & membagi role di menu Authorized toko).',
    permissions: {
      dashboard: true,
      storageToko: true,
      storageEvent: true,
      storageBooth: 'all',
      fileInput: true,
      dailyStock: true,
      finalStock: true,
      sales: true,
      jastiper: true,
      outbound: true,
      transporter: true,
      eventSettings: true,
      confirmEventReceipt: true,
      confirmBoothReceipt: true,
      manageBoothSkus: true,
      activityLog: false,
      manageRoles: false,
    },
  },
  ADMIN_GUDANG_TOKO: {
    label: ROLE_LABELS.ADMIN_GUDANG_TOKO,
    description:
      'Mengelola Storage Toko, Barang Masuk/Keluar, Pengiriman, serta mengatur PIC Booth & Kurir di menu Authorized toko.',
    permissions: {
      dashboard: true,
      storageToko: true,
      storageEvent: true,
      storageBooth: 'all',
      fileInput: true,
      dailyStock: true,
      finalStock: true,
      sales: true,
      jastiper: true,
      outbound: true,
      transporter: true,
      eventSettings: false,
      confirmEventReceipt: false,
      confirmBoothReceipt: false,
      manageBoothSkus: true,
      activityLog: false,
      manageRoles: false,
    },
  },
  STAFF_GUDANG_EVENT: {
    label: ROLE_LABELS.STAFF_GUDANG_EVENT,
    description:
      'Mengelola Storage Event, Stok Harian, Penjualan, serta mengatur PIC Booth & Kurir di menu Authorized toko.',
    permissions: {
      dashboard: true,
      storageToko: true,
      storageEvent: true,
      storageBooth: 'all',
      fileInput: true,
      dailyStock: true,
      finalStock: true,
      sales: true,
      jastiper: true,
      outbound: true,
      transporter: true,
      eventSettings: false,
      confirmEventReceipt: true,
      confirmBoothReceipt: true,
      manageBoothSkus: true,
      activityLog: false,
      manageRoles: false,
    },
  },
  STAFF_BOOTH: {
    label: ROLE_LABELS.STAFF_BOOTH,
    description:
      'Akses terisolasi khusus Booth / Brand yang ditugaskan: hanya dapat melihat & mengakses Booth miliknya (Stok Booth, Terima Barang, Stok Harian Booth).',
    permissions: {
      dashboard: false,
      storageToko: false,
      storageEvent: false,
      storageBooth: 'assigned',
      fileInput: false,
      dailyStock: false,
      finalStock: false,
      sales: false,
      jastiper: false,
      outbound: false,
      transporter: false,
      eventSettings: false,
      confirmEventReceipt: false,
      confirmBoothReceipt: true,
      manageBoothSkus: false,
      activityLog: false,
      manageRoles: false,
    },
  },
  TRANSPORTER: {
    label: ROLE_LABELS.TRANSPORTER,
    description:
      'Fokus operasional pengiriman & kurir: memantau surat jalan, update status perjalanan hingga Menunggu Diterima PIC Storage Event.',
    permissions: {
      dashboard: false,
      storageToko: false,
      storageEvent: false,
      storageBooth: 'none',
      fileInput: false,
      dailyStock: false,
      finalStock: false,
      sales: false,
      jastiper: false,
      outbound: false,
      transporter: true,
      eventSettings: false,
      confirmEventReceipt: false,
      confirmBoothReceipt: false,
      manageBoothSkus: false,
      activityLog: false,
      manageRoles: false,
    },
  },
  PENDING: {
    label: ROLE_LABELS.PENDING,
    description: 'Akun baru yang belum ditetapkan perannya oleh Admin. Tidak dapat mengakses data stok.',
    permissions: {
      dashboard: false,
      storageToko: false,
      storageEvent: false,
      storageBooth: 'none',
      fileInput: false,
      dailyStock: false,
      finalStock: false,
      sales: false,
      jastiper: false,
      outbound: false,
      transporter: false,
      eventSettings: false,
      confirmEventReceipt: false,
      confirmBoothReceipt: false,
      manageBoothSkus: false,
      activityLog: false,
      manageRoles: false,
    },
  },
};

export function mergeRoleConfigs(
  saved?: Partial<Record<UserRole, Partial<RoleCustomConfig>>> | null
): RoleConfigMap {
  const result = {} as RoleConfigMap;
  (Object.keys(DEFAULT_ROLE_CONFIGS) as UserRole[]).forEach((role) => {
    const def = DEFAULT_ROLE_CONFIGS[role];
    const custom = saved?.[role];
    const perms = {
      ...def.permissions,
      ...(custom?.permissions || {}),
    };
    if (role === 'SUPER_ADMIN') {
      perms.manageRoles = true;
      perms.activityLog = true;
    } else {
      perms.manageRoles = false;
    }
    if (role === 'PENDING') {
      perms.dashboard = false;
      perms.storageToko = false;
      perms.storageEvent = false;
      perms.storageBooth = 'none';
      perms.fileInput = false;
      perms.dailyStock = false;
      perms.finalStock = false;
      perms.sales = false;
      perms.jastiper = false;
      perms.outbound = false;
      perms.transporter = false;
      perms.eventSettings = false;
      perms.confirmEventReceipt = false;
      perms.confirmBoothReceipt = false;
      perms.manageBoothSkus = false;
      perms.whitewashEvent = false;
      perms.activityLog = false;
    }
    const canBeDeleted = role !== 'SUPER_ADMIN' && role !== 'PENDING';
    result[role] = {
      label: typeof custom?.label === 'string' ? custom.label : def.label,
      description: typeof custom?.description === 'string' ? custom.description : def.description,
      isDeleted: canBeDeleted ? Boolean(custom?.isDeleted) : false,
      permissions: perms,
    };
  });
  return result;
}

export const FLOW_LABELS: Record<TransferFlowType, string> = {
  TOKO_TO_EVENT: 'Storage Toko → Storage Event',
  TOKO_TO_BOOTH: 'Bypass: Storage Toko → Storage Booth',
  EVENT_TO_BOOTH: 'Storage Event → Storage Booth',
  BOOTH_TO_EVENT: 'Retur Storage Booth → Storage Event',
  EVENT_TO_TOKO: 'Retur Storage Event → Storage Toko',
};

export const TRANSFER_STATUS_LABELS: Record<TransferStatus, string> = {
  DRAFT: 'Draft',
  PENDING_DISPATCH: 'Siap Kirim',
  IN_TRANSIT: 'Menunggu Cek Fisik',
  PARTIAL_RECEIVED: 'Diterima Sebagian',
  NEEDS_INSPECTION: 'Perlu Inspeksi',
  RECEIVED_WITH_DISCREPANCY: 'Diterima dgn Selisih',
  COMPLETED: 'Diterima Lengkap',
  CANCELLED: 'Dibatalkan',
};
