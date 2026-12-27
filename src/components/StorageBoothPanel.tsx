import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  ArrowDownToLine,
  Boxes,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Download,
  Edit3,
  FileSpreadsheet,
  History,
  Info,
  ListChecks,
  Lock,
  PackageCheck,
  Plus,
  Printer,
  RotateCcw,
  ScanBarcode,
  Search,
  Settings2,
  ShieldCheck,
  ShoppingBag,
  Store,
  Trash2,
  Truck,
  Undo2,
  Warehouse,
  X,
} from 'lucide-react';
import type {
  BoothProfile,
  BoothReceiptRecord,
  BoothReceiptSource,
  ComputedStockItem,
  CourierShipment,
  DailyOpnameLine,
  DailyOpnameSession,
  OutboundRecord,
  SaleRecord,
  ShipmentReceiptLine,
  StockItem,
} from '../types/stock';
import {
  getEffectiveBoothBrandKeywords,
  itemMatchesBrandKeywords,
  lineMatchesBooth,
  normalizeBrandKeywords,
  type MasterProduct,
  type ReceiptConditionStatus,
  type TransferDocument,
} from '../types/multiStorage';
import type { CatalogSkuOption } from './StorageEventReceiptModal';
import { computeBoothStockRows, type BoothSkuRow } from '../utils/boothStock';
import { InputReviewModal, type ReviewPayload } from './InputReviewModal';
import { exportBoothRecapExcel, type RecapRange } from '../utils/opsExport';
import {
  SuratJalanModal,
  buildBeritaAcaraFromBoothReceipt,
  type SuratJalanDocumentData,
} from './SuratJalanModal';
import {
  BoothReceiptCorrectionModal,
  type BoothReceiptCorrectionSubmitPayload,
} from './BoothReceiptCorrectionModal';

interface StorageBoothPanelProps {
  items: StockItem[];
  computedItems: ComputedStockItem[];
  cloudProducts?: MasterProduct[];
  booths: BoothProfile[];
  activeBoothId: string; // 'ALL' or specific booth id
  onSelectBooth: (boothId: string) => void;
  canManageBooths?: boolean;
  canManageBoothSkus?: boolean;
  isBoothRestrictedView?: boolean;
  onUpdateBoothSkus?: (
    boothId: string,
    allowedItemIds: string[] | undefined,
    brandKeywords?: string[]
  ) => void;
  onAddBooth?: (payload: { name: string; code: string; address: string }) => Promise<void> | void;
  onAddMultipleBooths?: (count: number) => Promise<void> | void;
  onUpdateBooth?: (
    booth: BoothProfile,
    updates: {
      name: string;
      code: string;
      address: string;
      isActive: boolean;
      hasOwnEventStorage?: boolean;
    }
  ) => Promise<void> | void;
  onDeleteBooth?: (booth: BoothProfile) => Promise<void> | void;
  canSyncLocalBoothsToCloud?: boolean;
  onSyncLocalBoothsToCloud?: () => Promise<void> | void;
  receipts: BoothReceiptRecord[];
  opnameSessions: DailyOpnameSession[];
  salesRecords?: SaleRecord[];
  pendingOutboundsToBooth: OutboundRecord[];
  pendingBoothShipments: CourierShipment[];
  pendingCloudTransfers: TransferDocument[];
  eventRemainingByItemId?: Record<string, number>;
  defaultPicName?: string;
  canConfirmBoothReceipt?: boolean;
  onRecordDirectBoothReceipt: (payload: {
    boothId: string;
    sourceType: BoothReceiptSource;
    receivedDate: string;
    receivedByName: string;
    referenceNo: string;
    notes: string;
    deductFromToko: boolean;
    items: Array<{ itemId: string; qtyReceived: number; note?: string }>;
  }) => void;
  onConfirmPendingOutboundBooth: (
    outbound: OutboundRecord,
    boothId: string,
    payload: { receivedByName: string; notes: string; qtyReceived: number }
  ) => void;
  onConfirmPendingShipmentBooth: (
    shipment: CourierShipment,
    boothId: string,
    payload: { receivedByName: string; notes: string; items: ShipmentReceiptLine[] }
  ) => void;
  onConfirmCloudTransferBooth: (
    transfer: TransferDocument,
    payload: {
      receivedByName: string;
      notes: string;
      conditionStatus: ReceiptConditionStatus;
      receivedByProductId: Record<string, { qtyReceived: number; note?: string }>;
    }
  ) => Promise<void> | void;
  onDeleteBoothReceipt?: (receiptId: string) => void;
  canCorrectBooth?: boolean;
  outbounds?: OutboundRecord[];
  onCorrectBoothReceipt?: (
    payload: BoothReceiptCorrectionSubmitPayload
  ) => Promise<{ didSyncOriginOut?: boolean } | void> | { didSyncOriginOut?: boolean } | void;
  onSaveBoothOpname: (session: DailyOpnameSession) => void;
  onDeleteBoothOpname: (sessionId: string) => void;
  onOpenDashboard?: () => void;
  onOpenStorageToko?: () => void;
  onOpenStorageEvent?: () => void;
  onOpenSales?: () => void;
}

type BoothSubTab = 'overview' | 'receive' | 'daily-opname' | 'correction';
type BoothFilterMode = 'all' | 'has_stock' | 'from_toko' | 'from_event' | 'in_transit' | 'empty';
type OpnameFilterMode = 'all' | 'has_stock' | 'counted' | 'uncounted';

type ConfirmModalTarget =
  | { kind: 'outbound'; outbound: OutboundRecord }
  | { kind: 'shipment'; shipment: CourierShipment }
  | { kind: 'transfer'; transfer: TransferDocument };

const BOOTH_SHIFT_OPTIONS = ['Pagi / Buka', 'Siang', 'Malam / Tutup'] as const;

const SHORT_MONTHS_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

function formatShortDateLabel(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec((isoDate || '').trim());
  if (!m) return isoDate || '—';
  return `${Number(m[3])} ${SHORT_MONTHS_ID[Number(m[2]) - 1] || m[2]}`;
}

function normKey(v?: string): string {
  return (v || '').trim().toUpperCase();
}

export const StorageBoothPanel: React.FC<StorageBoothPanelProps> = ({
  items,
  computedItems,
  cloudProducts = [],
  booths,
  activeBoothId,
  onSelectBooth,
  canManageBooths = true,
  canManageBoothSkus = true,
  isBoothRestrictedView = false,
  onUpdateBoothSkus,
  onAddBooth,
  onAddMultipleBooths,
  onUpdateBooth,
  onDeleteBooth,
  canSyncLocalBoothsToCloud = false,
  onSyncLocalBoothsToCloud,
  receipts,
  opnameSessions,
  salesRecords = [],
  pendingOutboundsToBooth,
  pendingBoothShipments,
  pendingCloudTransfers,
  eventRemainingByItemId = {},
  defaultPicName = '',
  canConfirmBoothReceipt = true,
  onRecordDirectBoothReceipt,
  onConfirmPendingOutboundBooth,
  onConfirmPendingShipmentBooth,
  onConfirmCloudTransferBooth,
  onDeleteBoothReceipt,
  canCorrectBooth = false,
  outbounds = [],
  onCorrectBoothReceipt,
  onSaveBoothOpname,
  onDeleteBoothOpname,
  onOpenDashboard,
  onOpenStorageToko,
  onOpenStorageEvent,
  onOpenSales,
}) => {
  const todayIso = new Date().toISOString().slice(0, 10);
  const boothNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of booths) {
      map.set(b.id, b.name);
    }
    return map;
  }, [booths]);
  const resolveBoothName = (boothId?: string | null, fallback?: string) =>
    (boothId && boothNameById.get(boothId)) || fallback || 'Booth';

  const [subTab, setSubTab] = useState<BoothSubTab>('overview');
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<BoothFilterMode>('all');
  const [showManageBooths, setShowManageBooths] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busyBoothAction, setBusyBoothAction] = useState(false);
  const [baDoc, setBaDoc] = useState<SuratJalanDocumentData | null>(null);
  const [correctionTargetReceipt, setCorrectionTargetReceipt] = useState<BoothReceiptRecord | null>(null);
  const [correctionSearch, setCorrectionSearch] = useState('');
  const [correctionSubmitting, setCorrectionSubmitting] = useState(false);

  useEffect(() => {
    if (!canCorrectBooth && subTab === 'correction') {
      setSubTab('overview');
    }
    if (!canCorrectBooth && correctionTargetReceipt) {
      setCorrectionTargetReceipt(null);
    }
  }, [canCorrectBooth, subTab, correctionTargetReceipt]);

  // Booth CRUD form state
  const [newBoothName, setNewBoothName] = useState('');
  const [newBoothCode, setNewBoothCode] = useState('');
  const [newBoothAddress, setNewBoothAddress] = useState('');
  const [editingBoothId, setEditingBoothId] = useState<string | null>(null);
  const [editBoothForm, setEditBoothForm] = useState({
    name: '',
    code: '',
    address: '',
    isActive: true,
    hasOwnEventStorage: false,
  });
  const [confirmDeleteBoothId, setConfirmDeleteBoothId] = useState<string | null>(null);

  // Active target booth for single-booth actions (receive form & opname)
  const activeBooths = useMemo(() => booths.filter((b) => b.isActive), [booths]);
  const selectedBoothObj = useMemo(
    () => (activeBoothId === 'ALL' ? null : booths.find((b) => b.id === activeBoothId) || null),
    [activeBoothId, booths]
  );

  // Direct receive form state
  const [receiveBoothId, setReceiveBoothId] = useState<string>(() => {
    if (activeBoothId !== 'ALL' && booths.some((b) => b.id === activeBoothId)) {
      return activeBoothId;
    }
    return activeBooths[0]?.id || booths[0]?.id || '';
  });
  const [receiveSource, setReceiveSource] = useState<BoothReceiptSource>('STORAGE_EVENT');
  const [receiveDate, setReceiveDate] = useState<string>(todayIso);
  const [receivePic, setReceivePic] = useState<string>(defaultPicName || '');
  const [receiveRefNo, setReceiveRefNo] = useState<string>('');
  const [receiveNotes, setReceiveNotes] = useState<string>('');
  const [deductFromToko, setDeductFromToko] = useState<boolean>(true);
  const [receiveQtyMap, setReceiveQtyMap] = useState<Record<string, string>>({});
  const [receiveNoteMap, setReceiveNoteMap] = useState<Record<string, string>>({});
  const [receiveSearch, setReceiveSearch] = useState('');
  const [receiveOnlySelected, setReceiveOnlySelected] = useState(false);
  const [receiveShowAllCatalog, setReceiveShowAllCatalog] = useState(false);
  const [receiveScanInput, setReceiveScanInput] = useState('');

  // Global Input Review Modal ("Apakah sudah benar?")
  const [reviewPayload, setReviewPayload] = useState<ReviewPayload | null>(null);

  // Per-Booth SKU Assignment Modal state
  const [configSkusBoothId, setConfigSkusBoothId] = useState<string | null>(null);
  const [skuModalSelectedIds, setSkuModalSelectedIds] = useState<Set<string> | null>(null);
  const [skuModalBrandKeywordsRaw, setSkuModalBrandKeywordsRaw] = useState('');
  const [skuModalSearch, setSkuModalSearch] = useState('');
  const [skuModalCopyBoothId, setSkuModalCopyBoothId] = useState('');

  // Pending Queue Confirm Modal state
  const [confirmTarget, setConfirmTarget] = useState<ConfirmModalTarget | null>(null);
  const [modalBoothId, setModalBoothId] = useState<string>('');
  const [modalPicName, setModalPicName] = useState<string>(defaultPicName || '');
  const [modalNotes, setModalNotes] = useState<string>('');
  const [modalCondition, setModalCondition] = useState<ReceiptConditionStatus>('BAIK');
  const [modalQtyByKey, setModalQtyByKey] = useState<Record<string, string>>({});
  const [modalNoteByKey, setModalNoteByKey] = useState<Record<string, string>>({});
  const [modalSubmitting, setModalSubmitting] = useState(false);
  const [pendingSourceFilter, setPendingSourceFilter] = useState<'ALL' | BoothReceiptSource>('ALL');
  const [selectedPendingKeys, setSelectedPendingKeys] = useState<Set<string>>(() => new Set());
  const [bulkPicName, setBulkPicName] = useState<string>(defaultPicName || '');
  const [bulkTargetBoothId, setBulkTargetBoothId] = useState<string>('');

  // Daily Opname state (per Booth)
  const [opnameBoothId, setOpnameBoothId] = useState<string>(() => {
    if (activeBoothId !== 'ALL' && booths.some((b) => b.id === activeBoothId)) {
      return activeBoothId;
    }
    return activeBooths[0]?.id || booths[0]?.id || '';
  });
  const [opnameDate, setOpnameDate] = useState<string>(todayIso);
  const [opnameShift, setOpnameShift] = useState<string>(BOOTH_SHIFT_OPTIONS[2]);
  const [opnamePic, setOpnamePic] = useState<string>(defaultPicName || '');
  const [opnameNotes, setOpnameNotes] = useState<string>('');
  const [fisikMap, setFisikMap] = useState<Record<string, string>>({});
  const [noteMap, setNoteMap] = useState<Record<string, string>>({});
  const [opnameSearch, setOpnameSearch] = useState('');
  const [opnameFilter, setOpnameFilter] = useState<OpnameFilterMode>('all');
  const [scanInput, setScanInput] = useState('');
  const [scanStepInput, setScanStepInput] = useState('1');
  const [scanFeedback, setScanFeedback] = useState<{ type: 'ok' | 'err'; message: string } | null>(
    null
  );
  const [lastScanUndo, setLastScanUndo] = useState<{
    itemId: string;
    prevRaw: string | undefined;
  } | null>(null);
  const [lastHighlightedId, setLastHighlightedId] = useState<string | null>(null);
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);
  const [receiptHistoryFilter, setReceiptHistoryFilter] = useState<'ALL' | BoothReceiptSource>('ALL');

  const scanInputRef = useRef<HTMLInputElement | null>(null);
  const rowRefs = useRef<Record<string, HTMLTableRowElement | null>>({});

  useEffect(() => {
    if (defaultPicName) {
      if (!receivePic) setReceivePic(defaultPicName);
      if (!opnamePic) setOpnamePic(defaultPicName);
      if (!modalPicName) setModalPicName(defaultPicName);
    }
  }, [defaultPicName, receivePic, opnamePic, modalPicName]);

  useEffect(() => {
    if (activeBoothId !== 'ALL' && booths.some((b) => b.id === activeBoothId)) {
      setReceiveBoothId(activeBoothId);
      setOpnameBoothId(activeBoothId);
    } else if (!booths.some((b) => b.id === receiveBoothId)) {
      const fallback = activeBooths[0]?.id || booths[0]?.id || '';
      setReceiveBoothId(fallback);
      setOpnameBoothId(fallback);
    }
  }, [activeBoothId, booths, activeBooths, receiveBoothId]);

  // Strictly mirror active Dashboard SKUs when present; fall back only to active cloud products on fresh devices with empty local Dashboard
  const catalogOptions = useMemo<CatalogSkuOption[]>(() => {
    const sourceList: CatalogSkuOption[] =
      items.length > 0
        ? items.map((it) => ({
            id: it.id,
            barcode: it.barcode || '',
            plu: it.plu || '',
            namaBarang: it.namaBarang || '',
          }))
        : cloudProducts
            .filter((p) => p.isActive !== false)
            .map((p) => ({
              id: p.id,
              barcode: p.barcode || '',
              plu: p.plu || '',
              namaBarang: p.namaBarang || '',
            }));

    return sourceList.sort((a, b) =>
      (a.namaBarang || '')
        .trim()
        .localeCompare((b.namaBarang || '').trim(), 'id-ID', {
          sensitivity: 'base',
          numeric: true,
        })
    );
  }, [items, cloudProducts]);

  const tokoAvailableByItemId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const ci of computedItems) {
      map[ci.id] = ci.sisa;
    }
    return map;
  }, [computedItems]);

  const dashboardSalesByItemId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const ci of computedItems) {
      map[ci.id] = Math.max(0, Math.round(ci.sales ?? 0));
    }
    return map;
  }, [computedItems]);

  // Compute Stock per Booth using shared helper (filtering Dashboard SALES strictly to SKUs in Booth)
  const computeBoothRows = (scopeBoothId: string, includeAllCatalogRows = false): BoothSkuRow[] =>
    computeBoothStockRows({
      scopeBoothId,
      booths,
      catalogOptions,
      receipts,
      opnameSessions,
      dashboardSalesByItemId,
      salesRecords,
      pendingOutboundsToBooth,
      pendingBoothShipments,
      pendingCloudTransfers,
      tokoAvailableByItemId,
      eventRemainingByItemId,
      includeAllCatalogRows,
    });

  const skuRows = useMemo(
    () => computeBoothRows(activeBoothId),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      activeBoothId,
      booths,
      catalogOptions,
      receipts,
      opnameSessions,
      dashboardSalesByItemId,
      salesRecords,
      pendingOutboundsToBooth,
      pendingBoothShipments,
      pendingCloudTransfers,
      tokoAvailableByItemId,
      eventRemainingByItemId,
    ]
  );

  // Per-booth totals for switcher strip
  const stockQtyByBoothId = useMemo(() => {
    const result: Record<string, number> = {};
    for (const b of booths) {
      const bRows = computeBoothRows(b.id);
      result[b.id] = bRows.reduce((s, r) => s + r.sisaQty, 0);
    }
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    booths,
    catalogOptions,
    receipts,
    opnameSessions,
    dashboardSalesByItemId,
    salesRecords,
    pendingOutboundsToBooth,
    pendingBoothShipments,
    pendingCloudTransfers,
  ]);

  const allowedBoothIds = useMemo(() => new Set(booths.map((b) => b.id)), [booths]);

  // Filter incoming queues by activeBoothId AND allowedBoothIds + smart brand/Booth isolation
  const scopedPendingOutbounds = useMemo(() => {
    return pendingOutboundsToBooth.filter((o) => {
      if (activeBoothId !== 'ALL') {
        if (!selectedBoothObj) return !o.targetBoothId || o.targetBoothId === activeBoothId;
        return lineMatchesBooth(selectedBoothObj, booths, o, o.targetBoothId || null);
      }
      return !o.targetBoothId || allowedBoothIds.has(o.targetBoothId);
    });
  }, [pendingOutboundsToBooth, activeBoothId, selectedBoothObj, booths, allowedBoothIds]);

  const scopedPendingShipments = useMemo(() => {
    return pendingBoothShipments.filter((s) => {
      if (activeBoothId !== 'ALL') {
        if (s.targetBoothId) return s.targetBoothId === activeBoothId;
        if (!selectedBoothObj) return true;
        const summary = s.itemsSummary || [];
        if (summary.length === 0) return true;
        return summary.some((it) => lineMatchesBooth(selectedBoothObj, booths, it, null));
      }
      return !s.targetBoothId || allowedBoothIds.has(s.targetBoothId);
    });
  }, [pendingBoothShipments, activeBoothId, selectedBoothObj, booths, allowedBoothIds]);

  const scopedPendingTransfers = useMemo(() => {
    return pendingCloudTransfers.filter((t) => {
      if (activeBoothId !== 'ALL') return t.toLocationId === activeBoothId;
      return allowedBoothIds.has(t.toLocationId);
    });
  }, [pendingCloudTransfers, activeBoothId, allowedBoothIds]);

  const pendingEventTransfers = useMemo(
    () => scopedPendingTransfers.filter((t) => t.flowType === 'EVENT_TO_BOOTH'),
    [scopedPendingTransfers]
  );
  const pendingTokoTransfers = useMemo(
    () => scopedPendingTransfers.filter((t) => t.flowType !== 'EVENT_TO_BOOTH'),
    [scopedPendingTransfers]
  );
  const pendingEventShipments = useMemo(
    () => scopedPendingShipments.filter((s) => s.sourceStorage === 'STORAGE_EVENT'),
    [scopedPendingShipments]
  );
  const pendingTokoShipments = useMemo(
    () => scopedPendingShipments.filter((s) => s.sourceStorage !== 'STORAGE_EVENT'),
    [scopedPendingShipments]
  );

  const eventPendingCount = pendingEventTransfers.length + pendingEventShipments.length;
  const tokoPendingCount =
    pendingTokoTransfers.length + pendingTokoShipments.length + scopedPendingOutbounds.length;
  const totalPendingCount = eventPendingCount + tokoPendingCount;

  const visiblePendingKeys = useMemo(() => {
    const keys: string[] = [];
    if (pendingSourceFilter !== 'STORAGE_TOKO') {
      for (const t of pendingEventTransfers) keys.push(`trf:${t.id}`);
      for (const s of pendingEventShipments) keys.push(`shp:${s.id}`);
    }
    if (pendingSourceFilter !== 'STORAGE_EVENT') {
      for (const t of pendingTokoTransfers) keys.push(`trf:${t.id}`);
      for (const s of pendingTokoShipments) keys.push(`shp:${s.id}`);
      for (const o of scopedPendingOutbounds) keys.push(`out:${o.id}`);
    }
    return keys;
  }, [
    pendingSourceFilter,
    pendingEventTransfers,
    pendingEventShipments,
    pendingTokoTransfers,
    pendingTokoShipments,
    scopedPendingOutbounds,
  ]);

  const allPendingKeys = useMemo(() => {
    const keys: string[] = [];
    for (const t of pendingEventTransfers) keys.push(`trf:${t.id}`);
    for (const s of pendingEventShipments) keys.push(`shp:${s.id}`);
    for (const t of pendingTokoTransfers) keys.push(`trf:${t.id}`);
    for (const s of pendingTokoShipments) keys.push(`shp:${s.id}`);
    for (const o of scopedPendingOutbounds) keys.push(`out:${o.id}`);
    return keys;
  }, [
    pendingEventTransfers,
    pendingEventShipments,
    pendingTokoTransfers,
    pendingTokoShipments,
    scopedPendingOutbounds,
  ]);

  // Prune stale selected keys automatically when documents are confirmed or removed
  useEffect(() => {
    setSelectedPendingKeys((prev) => {
      if (prev.size === 0) return prev;
      const valid = new Set(allPendingKeys);
      let changed = false;
      const next = new Set<string>();
      for (const k of prev) {
        if (valid.has(k)) next.add(k);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [allPendingKeys]);

  const selectedVisibleKeys = useMemo(
    () => allPendingKeys.filter((k) => selectedPendingKeys.has(k)),
    [allPendingKeys, selectedPendingKeys]
  );

  const togglePendingKey = (key: string) => {
    setSelectedPendingKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleAllPendingKeys = () => {
    if (selectedVisibleKeys.length === allPendingKeys.length && allPendingKeys.length > 0) {
      setSelectedPendingKeys(new Set());
    } else {
      setSelectedPendingKeys(new Set(allPendingKeys));
    }
  };

  const getFilteredShipmentLines = (sh: CourierShipment) => {
    if (!selectedBoothObj || sh.targetBoothId) return sh.itemsSummary || [];
    return (sh.itemsSummary || []).filter((it) =>
      lineMatchesBooth(selectedBoothObj, booths, it, null)
    );
  };

  const handleBulkConfirmBoothDocs = () => {
    if (selectedVisibleKeys.length === 0) return;
    const keySet = new Set(selectedVisibleKeys);
    const chosenEventTransfers = pendingEventTransfers.filter((t) => keySet.has(`trf:${t.id}`));
    const chosenTokoTransfers = pendingTokoTransfers.filter((t) => keySet.has(`trf:${t.id}`));
    const chosenTransfers = [...chosenEventTransfers, ...chosenTokoTransfers];
    const chosenShipments = [...pendingEventShipments, ...pendingTokoShipments].filter((s) =>
      keySet.has(`shp:${s.id}`)
    );
    const chosenOutbounds = scopedPendingOutbounds.filter((o) => keySet.has(`out:${o.id}`));
    const fallbackBoothId =
      activeBoothId !== 'ALL'
        ? activeBoothId
        : bulkTargetBoothId || activeBooths[0]?.id || booths[0]?.id || '';
    const picName = bulkPicName.trim() || defaultPicName.trim() || 'PIC Booth';

    if (
      !fallbackBoothId &&
      (chosenShipments.some((s) => !s.targetBoothId) ||
        chosenOutbounds.some((o) => !o.targetBoothId))
    ) {
      setBannerMsg({
        type: 'err',
        text: 'Pilih Booth tujuan terlebih dahulu sebelum konfirmasi serentak.',
      });
      return;
    }

    const docItems: Array<{
      skuLabel: string;
      codeLabel?: string;
      qtyLabel: string;
      extraLabel?: string;
    }> = [];

    for (const trf of chosenTransfers) {
      const total = (trf.items || []).reduce(
        (sum, l) => sum + Math.max(0, Math.round((l.qtySent || 0) - (l.qtyReceived || 0))),
        0
      );
      docItems.push({
        skuLabel: `Transfer ${trf.docNumber}`,
        codeLabel: resolveBoothName(trf.toLocationId, trf.toLocationName),
        qtyLabel: `${total.toLocaleString('id-ID')} pcs`,
        extraLabel: `${(trf.items || []).length} SKU · dokumen terpisah`,
      });
    }
    for (const sh of chosenShipments) {
      const lines = getFilteredShipmentLines(sh);
      const total = lines.reduce((sum, l) => sum + Math.max(0, Math.round(l.qty || 0)), 0);
      docItems.push({
        skuLabel: `Resi ${sh.resi}`,
        codeLabel: resolveBoothName(sh.targetBoothId || fallbackBoothId, sh.destination.name),
        qtyLabel: `${total.toLocaleString('id-ID')} pcs`,
        extraLabel: `${lines.length} SKU · dokumen terpisah`,
      });
    }
    for (const rec of chosenOutbounds) {
      docItems.push({
        skuLabel: `Bypass ${rec.referenceNo} · ${rec.namaBarang}`,
        codeLabel: resolveBoothName(
          rec.targetBoothId || fallbackBoothId,
          rec.targetBoothName || rec.recipient || 'Booth'
        ),
        qtyLabel: `${Math.max(0, Math.round(rec.qty)).toLocaleString('id-ID')} pcs`,
        extraLabel: 'Dokumen terpisah',
      });
    }

    setReviewPayload({
      title: 'Konfirmasi Serentak Barang Masuk Booth',
      question: `Konfirmasi terima ${selectedVisibleKeys.length} dokumen sekaligus?`,
      subtitle:
        'Setiap dokumen tetap disimpan terpisah sesuai nomor resi/transfer/referensi aslinya.',
      confirmTone: 'emerald',
      confirmLabel: `Ya, Konfirmasi ${selectedVisibleKeys.length} Dokumen`,
      metadata: [
        { label: 'PIC Booth', value: picName },
        { label: 'Jumlah Dokumen', value: `${selectedVisibleKeys.length} dokumen` },
        { label: 'Mode', value: 'Serentak (masing-masing dokumen terpisah)' },
      ],
      items: docItems,
      onConfirm: async () => {
        setModalSubmitting(true);
        const failedLabels: string[] = [];
        let okCount = 0;
        const confirmedKeys = new Set<string>();

        try {
          for (const trf of chosenTransfers) {
            try {
              const recMap: Record<string, { qtyReceived: number; note?: string }> = {};
              for (const l of trf.items || []) {
                const rem = Math.max(0, Math.round((l.qtySent || 0) - (l.qtyReceived || 0)));
                recMap[l.productId] = { qtyReceived: rem > 0 ? rem : Math.max(0, Math.round(l.qtySent || 0)) };
              }
              await onConfirmCloudTransferBooth(trf, {
                receivedByName: picName,
                notes: 'Konfirmasi serentak (sesuai dokumen transfer)',
                conditionStatus: 'BAIK',
                receivedByProductId: recMap,
              });
              confirmedKeys.add(`trf:${trf.id}`);
              okCount += 1;
            } catch (err) {
              console.error('Bulk confirm transfer failed:', trf.docNumber, err);
              failedLabels.push(trf.docNumber);
            }
          }

          for (const sh of chosenShipments) {
            try {
              const targetId = sh.targetBoothId || fallbackBoothId;
              const targetBoothObj = booths.find((b) => b.id === targetId);
              const lines: ShipmentReceiptLine[] = (sh.itemsSummary || [])
                .filter(
                  (l) =>
                    !targetBoothObj ||
                    Boolean(sh.targetBoothId) ||
                    lineMatchesBooth(targetBoothObj, booths, l, null)
                )
                .map((l) => ({
                  itemId: l.itemId,
                  barcode: '',
                  plu: l.plu,
                  namaBarang: l.namaBarang,
                  qtySent: Math.max(0, Math.round(l.qty || 0)),
                  qtyReceived: Math.max(0, Math.round(l.qty || 0)),
                }));
              if (lines.length === 0) {
                failedLabels.push(`${sh.resi} (tidak ada item sesuai Booth)`);
                continue;
              }
              onConfirmPendingShipmentBooth(sh, targetId, {
                receivedByName: picName,
                notes: 'Konfirmasi serentak (sesuai resi)',
                items: lines,
              });
              confirmedKeys.add(`shp:${sh.id}`);
              okCount += 1;
            } catch (err) {
              console.error('Bulk confirm shipment failed:', sh.resi, err);
              failedLabels.push(sh.resi);
            }
          }

          for (const rec of chosenOutbounds) {
            try {
              const targetId = rec.targetBoothId || fallbackBoothId;
              onConfirmPendingOutboundBooth(rec, targetId, {
                receivedByName: picName,
                notes: 'Konfirmasi serentak (sesuai dokumen Storage Toko)',
                qtyReceived: Math.max(0, Math.round(rec.qty)),
              });
              confirmedKeys.add(`out:${rec.id}`);
              okCount += 1;
            } catch (err) {
              console.error('Bulk confirm outbound failed:', rec.referenceNo, err);
              failedLabels.push(rec.referenceNo);
            }
          }

          setSelectedPendingKeys((prev) => {
            const next = new Set(prev);
            for (const k of confirmedKeys) next.delete(k);
            return next;
          });
          setReviewPayload(null);

          if (failedLabels.length > 0) {
            setBannerMsg({
              type: 'err',
              text: `${okCount} dokumen berhasil dikonfirmasi, ${failedLabels.length} gagal/dilewati: ${failedLabels.join(', ')}.`,
            });
          } else {
            setBannerMsg({
              type: 'ok',
              text: `${okCount} dokumen berhasil dikonfirmasi serentak oleh ${picName}. Masing-masing dokumen tetap tersimpan terpisah.`,
            });
          }
        } finally {
          setModalSubmitting(false);
        }
      },
    });
  };

  const stats = useMemo(() => {
    const totalTokoIn = skuRows.reduce((s, r) => s + r.receivedTokoQty, 0);
    const totalEventIn = skuRows.reduce((s, r) => s + r.receivedEventQty, 0);
    const totalSold = skuRows.reduce((s, r) => s + r.soldQty, 0);
    const totalSisa = skuRows.reduce((s, r) => s + r.sisaQty, 0);
    const totalTransit = skuRows.reduce((s, r) => s + r.inTransitQty, 0);
    const stockedSkus = skuRows.filter((r) => r.sisaQty > 0).length;
    return {
      skuCount: skuRows.length,
      stockedSkus,
      totalTokoIn,
      totalEventIn,
      totalSold,
      totalSisa,
      totalTransit,
    };
  }, [skuRows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return skuRows.filter((row) => {
      if (filterMode === 'has_stock' && row.sisaQty <= 0) return false;
      if (filterMode === 'from_toko' && row.receivedTokoQty <= 0) return false;
      if (filterMode === 'from_event' && row.receivedEventQty <= 0) return false;
      if (filterMode === 'in_transit' && row.inTransitQty <= 0) return false;
      if (filterMode === 'empty' && row.sisaQty > 0) return false;
      if (!q) return true;
      return (
        row.barcode.toLowerCase().includes(q) ||
        row.plu.toLowerCase().includes(q) ||
        row.namaBarang.toLowerCase().includes(q)
      );
    });
  }, [skuRows, search, filterMode]);

  const filteredTotals = useMemo(
    () =>
      filteredRows.reduce(
        (acc, r) => ({
          inTransit: acc.inTransit + r.inTransitQty,
          fromToko: acc.fromToko + r.receivedTokoQty,
          fromEvent: acc.fromEvent + r.receivedEventQty,
          sold: acc.sold + r.soldQty,
          opnameVariance: acc.opnameVariance + r.opnameVarianceQty,
          used: acc.used + r.usedQty,
          sisa: acc.sisa + r.sisaQty,
        }),
        { inTransit: 0, fromToko: 0, fromEvent: 0, sold: 0, opnameVariance: 0, used: 0, sisa: 0 }
      ),
    [filteredRows]
  );

  // Scoped receipts history
  const scopedReceipts = useMemo(() => {
    return receipts
      .filter((r) => (activeBoothId === 'ALL' ? true : r.boothId === activeBoothId))
      .filter((r) =>
        receiptHistoryFilter === 'ALL' ? true : r.sourceType === receiptHistoryFilter
      )
      .sort((a, b) => (b.receivedAt || '').localeCompare(a.receivedAt || ''));
  }, [receipts, activeBoothId, receiptHistoryFilter]);

  const correctionReceipts = useMemo(() => {
    const q = correctionSearch.trim().toLowerCase();
    return receipts
      .filter((r) => (activeBoothId === 'ALL' ? true : r.boothId === activeBoothId))
      .filter((r) => {
        if (!q) return true;
        const bName = resolveBoothName(r.boothId, r.boothName).toLowerCase();
        if (r.referenceNo.toLowerCase().includes(q)) return true;
        if (bName.includes(q)) return true;
        if ((r.sourceName || '').toLowerCase().includes(q)) return true;
        if ((r.receivedByName || '').toLowerCase().includes(q)) return true;
        return (r.items || []).some(
          (l) =>
            (l.namaBarang || '').toLowerCase().includes(q) ||
            (l.plu || '').toLowerCase().includes(q) ||
            (l.barcode || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.receivedAt || '').localeCompare(a.receivedAt || ''));
  }, [receipts, activeBoothId, correctionSearch, boothNameById]);

  const correctionHistoryEntries = useMemo(() => {
    const rows: Array<{
      receipt: BoothReceiptRecord;
      entry: NonNullable<BoothReceiptRecord['correctionHistory']>[number];
    }> = [];
    for (const r of receipts) {
      if (activeBoothId !== 'ALL' && r.boothId !== activeBoothId) continue;
      for (const entry of r.correctionHistory || []) {
        rows.push({ receipt: r, entry });
      }
    }
    return rows.sort((a, b) =>
      (b.entry.correctedAt || '').localeCompare(a.entry.correctedAt || '')
    );
  }, [receipts, activeBoothId]);

  const getMatchedOutboundsForReceipt = (rec: BoothReceiptRecord | null): OutboundRecord[] => {
    if (!rec || rec.sourceType !== 'STORAGE_TOKO') return [];
    return outbounds.filter((o) => {
      if (rec.linkedOutboundId && o.id === rec.linkedOutboundId) return true;
      if (rec.referenceNo && (o.referenceNo === rec.referenceNo || o.transferDocNumber === rec.referenceNo)) {
        return true;
      }
      return false;
    });
  };

  const selectedReceiveBooth = useMemo(
    () => booths.find((b) => b.id === receiveBoothId) || null,
    [booths, receiveBoothId]
  );

  const receiveBaseRows = useMemo(
    () => computeBoothRows(receiveBoothId || activeBoothId, receiveShowAllCatalog),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      receiveBoothId,
      activeBoothId,
      receiveShowAllCatalog,
      booths,
      catalogOptions,
      receipts,
      opnameSessions,
      dashboardSalesByItemId,
      salesRecords,
      pendingOutboundsToBooth,
      pendingBoothShipments,
      pendingCloudTransfers,
      tokoAvailableByItemId,
      eventRemainingByItemId,
    ]
  );

  // Receive form items
  const receiveCatalogRows = useMemo(() => {
    const q = receiveSearch.trim().toLowerCase();
    return receiveBaseRows.filter((row) => {
      const draftQty = Math.max(0, Math.round(Number(receiveQtyMap[row.id] || 0) || 0));
      if (receiveOnlySelected && draftQty <= 0) return false;
      if (!q) return true;
      return (
        row.barcode.toLowerCase().includes(q) ||
        row.plu.toLowerCase().includes(q) ||
        row.namaBarang.toLowerCase().includes(q)
      );
    });
  }, [receiveBaseRows, receiveSearch, receiveOnlySelected, receiveQtyMap]);

  const receiveDraftSummary = useMemo(() => {
    let skuCount = 0;
    let totalQty = 0;
    for (const row of receiveBaseRows) {
      const qty = Math.max(0, Math.round(Number(receiveQtyMap[row.id] || 0) || 0));
      if (qty > 0) {
        skuCount += 1;
        totalQty += qty;
      }
    }
    return { skuCount, totalQty };
  }, [receiveBaseRows, receiveQtyMap]);

  const handleReceiveScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = receiveScanInput.trim().toLowerCase();
    if (!q) return;
    const match =
      receiveBaseRows.find(
        (r) => r.barcode.trim().toLowerCase() === q || r.plu.trim().toLowerCase() === q
      ) ||
      receiveBaseRows.find(
        (r) =>
          r.barcode.toLowerCase().includes(q) ||
          r.plu.toLowerCase().includes(q) ||
          r.namaBarang.toLowerCase().includes(q)
      );
    if (!match) {
      setBannerMsg({
        type: 'err',
        text: `SKU "${receiveScanInput.trim()}" tidak ditemukan di daftar SKU Booth ini.`,
      });
      return;
    }
    const prev = Math.max(0, Math.round(Number(receiveQtyMap[match.id] || 0) || 0));
    setReceiveQtyMap((m) => ({ ...m, [match.id]: String(prev + 1) }));
    setReceiveScanInput('');
    setReceiveSearch('');
    setBannerMsg({
      type: 'ok',
      text: `+1 pcs ${match.namaBarang} ditambahkan ke daftar penerimaan Booth.`,
    });
  };

  const handleSubmitDirectReceive = (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiveBoothId) {
      setBannerMsg({ type: 'err', text: 'Pilih Booth tujuan terlebih dahulu.' });
      return;
    }
    const selectedRows = receiveBaseRows
      .map((r) => ({
        row: r,
        qtyReceived: Math.max(0, Math.round(Number(receiveQtyMap[r.id] || 0) || 0)),
        note: (receiveNoteMap[r.id] || '').trim() || undefined,
      }))
      .filter((l) => l.qtyReceived > 0);

    if (selectedRows.length === 0) {
      setBannerMsg({
        type: 'err',
        text: 'Masukkan jumlah qty terima (> 0) minimal pada 1 barang.',
      });
      return;
    }

    const lines = selectedRows.map((l) => ({
      itemId: l.row.id,
      qtyReceived: l.qtyReceived,
      note: l.note,
    }));
    const boothObj = booths.find((b) => b.id === receiveBoothId);
    const sumQty = lines.reduce((s, l) => s + l.qtyReceived, 0);
    const picDisplay = receivePic.trim() || defaultPicName || 'PIC Booth';
    const sourceLabel = receiveSource === 'STORAGE_TOKO' ? 'Storage Toko' : 'Storage Event';

    const allowedSet = boothObj?.allowedItemIds ? new Set(boothObj.allowedItemIds) : null;
    const mismatchedRows = allowedSet
      ? selectedRows.filter((l) => !allowedSet.has(l.row.id))
      : [];

    if (mismatchedRows.length > 0 && boothObj) {
      setBannerMsg({
        type: 'err',
        text: `Ditolak: ${mismatchedRows
          .map((m) => m.row.namaBarang)
          .slice(0, 3)
          .join(', ')}${
          mismatchedRows.length > 3 ? ` (+${mismatchedRows.length - 3} lainnya)` : ''
        } bukan barang milik ${boothObj.name}. Periksa Booth tujuan atau perbarui "Atur Barang Booth".`,
      });
      return;
    }

    setReviewPayload({
      title: 'Peninjauan Penerimaan Barang Booth',
      question: 'Apakah sudah benar?',
      subtitle: 'Periksa kembali asal barang, Booth tujuan, dan rincian qty sebelum masuk ke stok Booth.',
      confirmTone: 'emerald',
      confirmLabel: 'Ya, Sudah Benar & Simpan',
      metadata: [
        { label: 'Sumber Barang', value: sourceLabel },
        { label: 'Booth Tujuan', value: boothObj ? `${boothObj.name} (${boothObj.code})` : receiveBoothId },
        { label: 'Tanggal Terima', value: receiveDate || todayIso },
        { label: 'PIC Penerima', value: picDisplay },
        { label: 'No. Referensi / SJ', value: receiveRefNo.trim() || 'Otomatis' },
        { label: 'Total Masuk', value: `${lines.length} SKU · ${sumQty.toLocaleString('id-ID')} pcs`, emphasis: true },
      ],
      warnings:
        receiveSource === 'STORAGE_TOKO' && deductFromToko
          ? ['Pengeluaran Barang Keluar (OUT) juga akan otomatis dicatat pada Dashboard & Storage Toko.']
          : undefined,
      items: selectedRows.map((l) => ({
        skuLabel: l.row.namaBarang,
        codeLabel: [l.row.barcode, l.row.plu ? `PLU ${l.row.plu}` : ''].filter(Boolean).join(' · '),
        qtyLabel: `+${l.qtyReceived.toLocaleString('id-ID')} pcs`,
        extraLabel: l.note,
      })),
      onConfirm: () => {
        onRecordDirectBoothReceipt({
          boothId: receiveBoothId,
          sourceType: receiveSource,
          receivedDate: receiveDate || todayIso,
          receivedByName: picDisplay,
          referenceNo: receiveRefNo.trim(),
          notes: receiveNotes.trim(),
          deductFromToko: receiveSource === 'STORAGE_TOKO' ? deductFromToko : false,
          items: lines,
        });

        setReceiveQtyMap({});
        setReceiveNoteMap({});
        setReceiveRefNo('');
        setReceiveNotes('');
        setReceiveOnlySelected(false);
        setReviewPayload(null);
        setSubTab('overview');
        setBannerMsg({
          type: 'ok',
          text: `Penerimaan dari ${sourceLabel} ke ${boothObj?.name || 'Booth'} (+${sumQty} pcs, ${lines.length} SKU) berhasil dicatat.`,
        });
      },
    });
  };

  // Opname rows & date columns for selected opnameBoothId
  const opnameBoothRows = useMemo(
    () => (opnameBoothId ? computeBoothRows(opnameBoothId) : skuRows),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [opnameBoothId, booths, catalogOptions, receipts, opnameSessions, dashboardSalesByItemId, salesRecords]
  );

  const boothOpnameHistory = useMemo(() => {
    return opnameSessions
      .filter((s) =>
        activeBoothId === 'ALL'
          ? !opnameBoothId || s.boothId === opnameBoothId
          : s.boothId === activeBoothId
      )
      .sort((a, b) => {
        const d = (b.opnameDate || '').localeCompare(a.opnameDate || '');
        if (d !== 0) return d;
        return (b.createdAt || '').localeCompare(a.createdAt || '');
      });
  }, [opnameSessions, activeBoothId, opnameBoothId]);

  const opnameDates = useMemo(() => {
    const set = new Set<string>();
    for (const s of boothOpnameHistory) {
      if (s.opnameDate) set.add(s.opnameDate);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [boothOpnameHistory]);

  const pastOpnameDates = useMemo(
    () => opnameDates.filter((d) => d !== opnameDate),
    [opnameDates, opnameDate]
  );

  const fisikByDateMap = useMemo(() => {
    const map = new Map<string, Record<string, number>>();
    for (const s of boothOpnameHistory) {
      for (const l of s.lines || []) {
        const key = l.itemId;
        const perRow = map.get(key) || {};
        if (perRow[s.opnameDate] === undefined) {
          perRow[s.opnameDate] = Math.max(0, Math.round(Number(l.fisik) || 0));
          map.set(key, perRow);
        }
      }
    }
    return map;
  }, [boothOpnameHistory]);

  const getDraftFisik = (rowId: string): number | null => {
    const raw = fisikMap[rowId];
    if (raw === undefined || raw.trim() === '') return null;
    const n = Number(raw);
    if (!Number.isFinite(n)) return null;
    return Math.max(0, Math.round(n));
  };

  const opnameSummary = useMemo(() => {
    let counted = 0;
    let totalFisik = 0;
    let totalVariance = 0;
    for (const r of opnameBoothRows) {
      const f = getDraftFisik(r.id);
      if (f === null) continue;
      counted += 1;
      totalFisik += f;
      totalVariance += f - r.sisaQty;
    }
    return { counted, totalFisik, totalVariance };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opnameBoothRows, fisikMap]);

  const opnameFilteredRows = useMemo(() => {
    const q = opnameSearch.trim().toLowerCase();
    return opnameBoothRows.filter((r) => {
      const isCounted = getDraftFisik(r.id) !== null;
      if (opnameFilter === 'has_stock' && r.sisaQty <= 0 && r.totalReceivedQty <= 0) return false;
      if (opnameFilter === 'counted' && !isCounted) return false;
      if (opnameFilter === 'uncounted' && isCounted) return false;
      if (!q) return true;
      return (
        r.barcode.toLowerCase().includes(q) ||
        r.plu.toLowerCase().includes(q) ||
        r.namaBarang.toLowerCase().includes(q)
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opnameBoothRows, opnameSearch, opnameFilter, fisikMap]);

  const handleOpnameScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = scanInput.trim().toLowerCase();
    if (!cleaned) return;
    const matched =
      opnameBoothRows.find(
        (r) => r.barcode.trim().toLowerCase() === cleaned || r.plu.trim().toLowerCase() === cleaned
      ) ||
      opnameBoothRows.find(
        (r) =>
          r.barcode.toLowerCase().includes(cleaned) ||
          r.plu.toLowerCase().includes(cleaned) ||
          r.namaBarang.toLowerCase().includes(cleaned)
      );
    if (!matched) {
      setScanFeedback({
        type: 'err',
        message: `Kode "${scanInput.trim()}" tidak ditemukan di daftar SKU.`,
      });
      return;
    }
    const prevRaw = fisikMap[matched.id];
    const step = Math.max(1, Math.round(Number(scanStepInput) || 1));
    const currentNum =
      prevRaw !== undefined && prevRaw.trim() !== '' ? Math.max(0, Math.round(Number(prevRaw) || 0)) : 0;
    const nextNum = currentNum + step;
    setFisikMap((p) => ({ ...p, [matched.id]: String(nextNum) }));
    setLastScanUndo({ itemId: matched.id, prevRaw });
    setLastHighlightedId(matched.id);
    setScanInput('');
    setScanFeedback({
      type: 'ok',
      message: `+${step} pcs → ${matched.namaBarang} (Sisa Fisik: ${nextNum} pcs)`,
    });
    setTimeout(() => {
      rowRefs.current[matched.id]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      scanInputRef.current?.focus();
    }, 40);
  };

  const handleSaveOpnameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!opnameBoothId) {
      setBannerMsg({ type: 'err', text: 'Pilih Booth terlebih dahulu untuk menyimpan Stok Harian.' });
      return;
    }
    const boothObj = booths.find((b) => b.id === opnameBoothId);
    const lines: DailyOpnameLine[] = [];
    for (const row of opnameBoothRows) {
      const fisik = getDraftFisik(row.id);
      if (fisik === null) continue;
      lines.push({
        itemId: row.id,
        barcode: row.barcode,
        plu: row.plu,
        namaBarang: row.namaBarang,
        systemSisa: row.sisaQty,
        sohUsed: row.totalReceivedQty,
        dashboardSalesBaseline: row.dashboardSales,
        fisik,
        selisih: fisik - row.sisaQty,
        note: (noteMap[row.id] || '').trim(),
      });
    }
    if (lines.length === 0) {
      setBannerMsg({
        type: 'err',
        text: 'Isi minimal 1 barang pada kolom Sisa Fisik sebelum menyimpan.',
      });
      return;
    }
    const nowIso = new Date().toISOString();
    const matchedCount = lines.filter((l) => l.selisih === 0).length;
    const totalFisikCount = lines.reduce((s, l) => s + l.fisik, 0);
    const totalVarianceCount = lines.reduce((s, l) => s + l.selisih, 0);
    const session: DailyOpnameSession = {
      id: `bth-opn-${Date.now()}`,
      referenceNo: `BTH-OPN-${opnameDate.replace(/-/g, '').slice(2)}-${Math.floor(100 + Math.random() * 900)}`,
      opnameDate,
      shiftLabel: opnameShift,
      countedBy: opnamePic.trim() || defaultPicName || 'PIC Booth',
      notes: opnameNotes.trim(),
      createdAt: nowIso,
      syncedToDashboard: false,
      totalSkuCounted: lines.length,
      matchedCount,
      varianceCount: lines.length - matchedCount,
      totalShortage: lines.reduce((s, l) => (l.selisih < 0 ? s + Math.abs(l.selisih) : s), 0),
      totalSurplus: lines.reduce((s, l) => (l.selisih > 0 ? s + l.selisih : s), 0),
      boothId: opnameBoothId,
      boothName: boothObj?.name || opnameBoothId,
      lines,
    };

    setReviewPayload({
      title: 'Peninjauan Stok Harian Booth',
      question: 'Apakah sudah benar?',
      subtitle: 'Pastikan angka sisa fisik hasil hitung sudah sesuai sebelum disimpan ke riwayat Stok Harian Booth.',
      confirmTone: 'emerald',
      confirmLabel: 'Ya, Sudah Benar & Simpan',
      metadata: [
        { label: 'Booth', value: session.boothName || opnameBoothId },
        { label: 'Tanggal & Shift', value: `${session.opnameDate} · ${session.shiftLabel}` },
        { label: 'PIC Hitung', value: session.countedBy },
        {
          label: 'Total Fisik / Selisih',
          value: `${lines.length} SKU · ${totalFisikCount.toLocaleString('id-ID')} pcs (Selisih ${
            totalVarianceCount > 0 ? `+${totalVarianceCount}` : totalVarianceCount
          })`,
          emphasis: true,
        },
      ],
      items: lines.map((l) => ({
        skuLabel: l.namaBarang,
        codeLabel: [l.barcode, l.plu ? `PLU ${l.plu}` : ''].filter(Boolean).join(' · '),
        qtyLabel: `${l.fisik.toLocaleString('id-ID')} pcs`,
        extraLabel:
          l.selisih === 0
            ? 'Sesuai sistem'
            : `Sistem ${l.systemSisa} · Selisih ${l.selisih > 0 ? `+${l.selisih}` : l.selisih}`,
        isWarning: l.selisih !== 0,
      })),
      onConfirm: () => {
        onSaveBoothOpname(session);
        setFisikMap({});
        setNoteMap({});
        setOpnameNotes('');
        setLastHighlightedId(null);
        setLastScanUndo(null);
        setScanFeedback(null);
        setReviewPayload(null);
        setBannerMsg({
          type: 'ok',
          text: `Stok Harian ${session.boothName} (${session.opnameDate} · ${lines.length} SKU) tersimpan.`,
        });
      },
    });
  };

  // Export Booth Excel
  const [boothRecapRange, setBoothRecapRange] = useState<RecapRange>('DAILY');

  const handleExportBoothExcel = () => {
    const scopeLabel = selectedBoothObj ? selectedBoothObj.name : 'SEMUA BOOTH';
    const rows: Array<Array<string | number>> = [
      [
        'NOMOR',
        'BOOTH',
        'BARCODE',
        'PLU',
        'NAMA BARANG',
        'DALAM PERJALANAN',
        'MASUK DARI TOKO',
        'MASUK DARI EVENT',
        'TERJUAL',
        'SELISIH OPNAME',
        'SISA STOK BOOTH',
      ],
      ...filteredRows.map((row, idx) => [
        idx + 1,
        scopeLabel,
        row.barcode || '',
        row.plu || '',
        row.namaBarang || '',
        row.inTransitQty,
        row.receivedTokoQty,
        row.receivedEventQty,
        row.soldQty,
        row.opnameVarianceQty,
        row.sisaQty,
      ]),
      [
        '',
        '',
        '',
        '',
        'TOTAL',
        filteredTotals.inTransit,
        filteredTotals.fromToko,
        filteredTotals.fromEvent,
        filteredTotals.sold,
        filteredTotals.opnameVariance,
        filteredTotals.sisa,
      ],
    ];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [
      { wch: 8 },
      { wch: 18 },
      { wch: 18 },
      { wch: 14 },
      { wch: 34 },
      { wch: 16 },
      { wch: 16 },
      { wch: 16 },
      { wch: 14 },
      { wch: 16 },
      { wch: 16 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'STORAGE BOOTH');
    XLSX.writeFile(wb, `STORAGE_BOOTH_${scopeLabel.replace(/\s+/g, '_')}_${todayIso}.xlsx`);
  };

  const handleExportBoothOpnameExcel = () => {
    const boothName = booths.find((b) => b.id === opnameBoothId)?.name || 'BOOTH';
    const rows: Array<Array<string | number>> = [
      [
        'NO',
        'BOOTH',
        'TANGGAL',
        'BARCODE',
        'PLU',
        'NAMA BARANG',
        ...pastOpnameDates.map((d) => `CEK ${d}`),
        'STOK SISTEM',
        `SISA FISIK (${opnameDate})`,
        'SELISIH',
        'CATATAN',
      ],
      ...opnameBoothRows.map((row, idx) => {
        const draftNum = getDraftFisik(row.id);
        const dateVals = fisikByDateMap.get(row.id) || {};
        const effectiveFisik =
          draftNum !== null
            ? draftNum
            : dateVals[opnameDate] !== undefined
            ? dateVals[opnameDate]
            : '';
        const diff = typeof effectiveFisik === 'number' ? effectiveFisik - row.sisaQty : '';
        return [
          idx + 1,
          boothName,
          opnameDate,
          row.barcode || '',
          row.plu || '',
          row.namaBarang || '',
          ...pastOpnameDates.map((d) => (dateVals[d] !== undefined ? dateVals[d] : '')),
          row.sisaQty,
          effectiveFisik,
          diff,
          (noteMap[row.id] || '').trim(),
        ];
      }),
    ];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'STOK HARIAN BOOTH');
    XLSX.writeFile(
      wb,
      `LAPORAN_HARIAN_${boothName.replace(/\s+/g, '_')}_${opnameDate}.xlsx`
    );
  };

  const openConfirmModal = (target: ConfirmModalTarget) => {
    setConfirmTarget(target);
    setModalPicName(defaultPicName || '');
    setModalNotes('');
    setModalNoteByKey({});
    setModalCondition('BAIK');

    if (target.kind === 'outbound') {
      const preBooth =
        target.outbound.targetBoothId &&
        booths.some((b) => b.id === target.outbound.targetBoothId)
          ? target.outbound.targetBoothId
          : activeBoothId !== 'ALL'
          ? activeBoothId
          : activeBooths[0]?.id || booths[0]?.id || '';
      setModalBoothId(preBooth);
      setModalQtyByKey({ [target.outbound.id]: String(target.outbound.qty) });
    } else if (target.kind === 'shipment') {
      const preBooth =
        target.shipment.targetBoothId &&
        booths.some((b) => b.id === target.shipment.targetBoothId)
          ? target.shipment.targetBoothId
          : activeBoothId !== 'ALL'
          ? activeBoothId
          : activeBooths[0]?.id || booths[0]?.id || '';
      setModalBoothId(preBooth);
      const qMap: Record<string, string> = {};
      for (const l of target.shipment.itemsSummary || []) {
        qMap[l.itemId] = String(l.qty);
      }
      setModalQtyByKey(qMap);
    } else {
      setModalBoothId(target.transfer.toLocationId);
      const qMap: Record<string, string> = {};
      for (const l of target.transfer.items || []) {
        qMap[l.productId] = String(Math.max(0, l.qtySent - l.qtyReceived));
      }
      setModalQtyByKey(qMap);
    }
  };

  const openSkuConfigModal = (booth: BoothProfile) => {
    setConfigSkusBoothId(booth.id);
    const hasBrandKw = Boolean(booth.brandKeywords && booth.brandKeywords.length > 0);
    setSkuModalBrandKeywordsRaw(hasBrandKw ? (booth.brandKeywords || []).join(', ') : '');
    setSkuModalSelectedIds(
      hasBrandKw
        ? null
        : booth.allowedItemIds
        ? new Set(booth.allowedItemIds)
        : null
    );
    setSkuModalSearch('');
    const otherBooth = booths.find((b) => b.id !== booth.id && b.allowedItemIds);
    setSkuModalCopyBoothId(otherBooth?.id || '');
  };

  const configSkuBoothObj = useMemo(
    () => (configSkusBoothId ? booths.find((b) => b.id === configSkusBoothId) || null : null),
    [configSkusBoothId, booths]
  );

  const configSkuAllRows = useMemo(
    () => (configSkusBoothId ? computeBoothRows(configSkusBoothId, true) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [configSkusBoothId, booths, catalogOptions, receipts, opnameSessions, dashboardSalesByItemId, salesRecords]
  );

  const configSkuFilteredRows = useMemo(() => {
    const q = skuModalSearch.trim().toLowerCase();
    if (!q) return configSkuAllRows;
    return configSkuAllRows.filter(
      (r) =>
        r.namaBarang.toLowerCase().includes(q) ||
        r.plu.toLowerCase().includes(q) ||
        r.barcode.toLowerCase().includes(q)
    );
  }, [configSkuAllRows, skuModalSearch]);

  const handleConfirmPendingModalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmTarget || !modalBoothId) return;

    const targetBooth = booths.find((b) => b.id === modalBoothId);
    const picName = modalPicName.trim() || defaultPicName || 'PIC Booth';
    const refLabel =
      confirmTarget.kind === 'outbound'
        ? `Bypass Toko ${confirmTarget.outbound.referenceNo}`
        : confirmTarget.kind === 'shipment'
        ? `Resi ${confirmTarget.shipment.resi}`
        : `Transfer ${confirmTarget.transfer.docNumber}`;

    const reviewItems =
      confirmTarget.kind === 'outbound'
        ? [
            {
              skuLabel: confirmTarget.outbound.namaBarang,
              codeLabel: confirmTarget.outbound.plu || confirmTarget.outbound.barcode || '',
              qtyLabel: `${Math.max(
                0,
                Math.round(Number(modalQtyByKey[confirmTarget.outbound.id] ?? confirmTarget.outbound.qty) || 0)
              )} pcs`,
              extraLabel: `Dikirim ${confirmTarget.outbound.qty} pcs`,
            },
          ]
        : confirmTarget.kind === 'shipment'
        ? (confirmTarget.shipment.itemsSummary || []).map((l) => {
            const rec = Math.max(0, Math.round(Number(modalQtyByKey[l.itemId] ?? l.qty) || 0));
            return {
              skuLabel: l.namaBarang,
              codeLabel: l.plu ? `PLU ${l.plu}` : '',
              qtyLabel: `${rec} pcs`,
              extraLabel: rec !== l.qty ? `Kirim ${l.qty} pcs (Selisih)` : `Sesuai (${l.qty} pcs)`,
              isWarning: rec !== l.qty,
            };
          })
        : (confirmTarget.transfer.items || []).map((l) => {
            const rec = Math.max(0, Math.round(Number(modalQtyByKey[l.productId] ?? l.qtySent) || 0));
            return {
              skuLabel: l.namaBarang,
              codeLabel: l.plu ? `PLU ${l.plu}` : l.barcode || '',
              qtyLabel: `${rec} pcs`,
              extraLabel: rec !== l.qtySent ? `Kirim ${l.qtySent} pcs (Selisih)` : `Sesuai (${l.qtySent} pcs)`,
              isWarning: rec !== l.qtySent,
            };
          });

    const pendingMismatchNames: string[] = [];
    if (targetBooth?.allowedItemIds) {
      const allowedSet = new Set(targetBooth.allowedItemIds);
      const allowedNames = new Set(
        catalogOptions
          .filter((c) => allowedSet.has(c.id))
          .map((c) => normKey(c.namaBarang))
      );
      for (const rItem of reviewItems) {
        if (
          targetBooth.brandKeywords?.length
            ? !itemMatchesBrandKeywords(rItem.skuLabel, targetBooth.brandKeywords) &&
              !allowedNames.has(normKey(rItem.skuLabel))
            : !allowedNames.has(normKey(rItem.skuLabel))
        ) {
          pendingMismatchNames.push(rItem.skuLabel);
        }
      }
    }

    setReviewPayload({
      title: 'Peninjauan Konfirmasi Penerimaan Booth',
      question: 'Apakah sudah benar?',
      subtitle: 'Stok Booth penerima akan langsung bertambah sesuai Qty Diterima di bawah ini.',
      confirmTone: pendingMismatchNames.length > 0 ? 'blue' : 'emerald',
      confirmLabel: 'Ya, Sudah Benar & Terima',
      warnings:
        pendingMismatchNames.length > 0
          ? [
              `Perhatian: ${pendingMismatchNames.length} barang tidak terdaftar di katalog ${
                targetBooth?.name || 'Booth ini'
              } (${pendingMismatchNames.slice(0, 3).join(', ')}${
                pendingMismatchNames.length > 3 ? '...' : ''
              }). Pastikan tidak salah Booth!`,
            ]
          : undefined,
      metadata: [
        { label: 'Dokumen / Referensi', value: refLabel },
        { label: 'Booth Penerima', value: targetBooth?.name || modalBoothId },
        { label: 'PIC Penerima', value: picName },
        { label: 'Catatan', value: modalNotes.trim() || '—' },
      ],
      items: reviewItems,
      onConfirm: async () => {
        setModalSubmitting(true);
        try {
          if (confirmTarget.kind === 'outbound') {
            const qty = Math.max(
              0,
              Math.round(Number(modalQtyByKey[confirmTarget.outbound.id] ?? confirmTarget.outbound.qty) || 0)
            );
            onConfirmPendingOutboundBooth(confirmTarget.outbound, modalBoothId, {
              receivedByName: picName,
              notes: modalNotes.trim(),
              qtyReceived: qty,
            });
            setBannerMsg({
              type: 'ok',
              text: `Bypass ${confirmTarget.outbound.referenceNo} (+${qty} pcs) dikonfirmasi masuk ke Booth.`,
            });
          } else if (confirmTarget.kind === 'shipment') {
            const lines: ShipmentReceiptLine[] = (confirmTarget.shipment.itemsSummary || []).map(
              (l) => ({
                itemId: l.itemId,
                barcode: '',
                plu: l.plu,
                namaBarang: l.namaBarang,
                qtySent: l.qty,
                qtyReceived: Math.max(
                  0,
                  Math.round(Number(modalQtyByKey[l.itemId] ?? l.qty) || 0)
                ),
              })
            );
            onConfirmPendingShipmentBooth(confirmTarget.shipment, modalBoothId, {
              receivedByName: picName,
              notes: modalNotes.trim(),
              items: lines,
            });
            const total = lines.reduce((s, l) => s + l.qtyReceived, 0);
            setBannerMsg({
              type: 'ok',
              text: `Resi ${confirmTarget.shipment.resi} (+${total} pcs) dikonfirmasi masuk ke Storage Booth.`,
            });
          } else {
            const recMap: Record<string, { qtyReceived: number; note?: string }> = {};
            let anyDiff = false;
            for (const l of confirmTarget.transfer.items || []) {
              const recQty = Math.max(
                0,
                Math.round(Number(modalQtyByKey[l.productId] ?? l.qtySent) || 0)
              );
              if (recQty !== l.qtySent) anyDiff = true;
              recMap[l.productId] = {
                qtyReceived: recQty,
                note: (modalNoteByKey[l.productId] || '').trim() || undefined,
              };
            }
            const effectiveCondition: ReceiptConditionStatus =
              modalCondition === 'BAIK' && anyDiff ? 'SELISIH' : modalCondition;
            await onConfirmCloudTransferBooth(confirmTarget.transfer, {
              receivedByName: picName,
              notes: modalNotes.trim(),
              conditionStatus: effectiveCondition,
              receivedByProductId: recMap,
            });
            setBannerMsg({
              type: 'ok',
              text: `Transfer ${confirmTarget.transfer.docNumber} dikonfirmasi masuk ke ${confirmTarget.transfer.toLocationName}.`,
            });
          }
          setConfirmTarget(null);
          setReviewPayload(null);
        } catch (err) {
          setBannerMsg({
            type: 'err',
            text: err instanceof Error ? err.message : 'Gagal mengonfirmasi penerimaan barang.',
          });
          setReviewPayload(null);
        } finally {
          setModalSubmitting(false);
        }
      },
    });
  };

  if (isBoothRestrictedView && booths.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3 max-w-xl mx-auto">
        <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
          <Lock className="w-5 h-5" />
        </div>
        <h2 className="text-base font-semibold text-slate-900">
          Belum Ada Booth Ditugaskan untuk Akun PIC Anda
        </h2>
        <p className="text-xs text-slate-600 leading-relaxed">
          Mode PIC Booth (Per Brand) membatasi akses hanya ke Booth atau Brand yang telah
          ditugaskan. Hubungi Admin PIC Event atau Developer untuk menugaskan Booth Anda di menu{' '}
          <strong>Authorized → PIC per Booth / Brand</strong>.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Multiple Booth Selector Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Warehouse className="w-4 h-4 text-slate-700" />
              {isBoothRestrictedView
                ? `Booth Tugas Anda (${booths.length} Booth)`
                : `Lokasi Booth Aktif (${booths.length} Booth Terdaftar)`}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isBoothRestrictedView
                ? 'Tampilan terkunci khusus untuk Booth / Brand tugas Anda agar data antar Booth terisolasi.'
                : 'Pilih satu Booth untuk memantau stok, mengatur daftar SKU per Booth, atau lihat gabungan semua Booth.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            {canManageBoothSkus && onUpdateBoothSkus && (selectedBoothObj || booths.length === 1) && (
              <button
                type="button"
                onClick={() => {
                  const target = selectedBoothObj || booths[0];
                  if (target) openSkuConfigModal(target);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-blue-200 bg-blue-50 text-blue-900 hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0"
              >
                <ListChecks className="w-3.5 h-3.5" />
                Atur Barang Booth (
                {(selectedBoothObj || booths[0])?.allowedItemIds
                  ? `${(selectedBoothObj || booths[0]).allowedItemIds?.length} SKU`
                  : 'Semua SKU'}
                )
              </button>
            )}
            {canManageBooths && (
              <button
                type="button"
                onClick={() => setShowManageBooths((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  showManageBooths
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <Settings2 className="w-3.5 h-3.5" />
                Kelola Multiple Booth ({booths.length})
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {booths.length > 1 && (!isBoothRestrictedView || booths.length > 1) && (
            <button
              type="button"
              onClick={() => onSelectBooth('ALL')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                activeBoothId === 'ALL'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              Semua Booth ({booths.length})
            </button>
          )}
          {booths.map((booth) => {
            const active = activeBoothId === booth.id;
            const totalBoothStock = stockQtyByBoothId[booth.id] ?? 0;
            return (
              <button
                key={booth.id}
                type="button"
                onClick={() => onSelectBooth(booth.id)}
                className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900'
                    : booth.isActive
                    ? 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    : 'bg-slate-100 text-slate-400 border-slate-200'
                }`}
              >
                <span>{booth.name}</span>
                <span
                  className={`font-mono tabular-nums text-[11px] ${
                    active ? 'text-slate-300' : 'text-slate-400'
                  }`}
                >
                  {totalBoothStock.toLocaleString('id-ID')} pcs
                </span>
              </button>
            );
          })}
        </div>

        {/* Multiple Booth Manager Drawer */}
        {showManageBooths && canManageBooths && (
          <div className="pt-3 border-t border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-800">
                Tambah Booth Baru atau Buat Sekaligus
              </div>
              {onAddMultipleBooths && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {[3, 5, 10].map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      disabled={busyBoothAction}
                      onClick={async () => {
                        setBusyBoothAction(true);
                        try {
                          await onAddMultipleBooths(cnt);
                          setBannerMsg({
                            type: 'ok',
                            text: `${cnt} Booth baru berhasil ditambahkan.`,
                          });
                        } catch (err) {
                          setBannerMsg({
                            type: 'err',
                            text: err instanceof Error ? err.message : 'Gagal menambah Booth.',
                          });
                        } finally {
                          setBusyBoothAction(false);
                        }
                      }}
                      className="px-2.5 py-1 text-xs font-medium text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-50 whitespace-nowrap"
                    >
                      +{cnt} Booth Sekaligus
                    </button>
                  ))}
                </div>
              )}
              {canSyncLocalBoothsToCloud && onSyncLocalBoothsToCloud && (
                <button
                  type="button"
                  disabled={busyBoothAction}
                  onClick={async () => {
                    setBusyBoothAction(true);
                    try {
                      await onSyncLocalBoothsToCloud();
                      setBannerMsg({
                        type: 'ok',
                        text: 'Semua nama Booth berhasil diselaraskan ke cloud untuk seluruh perangkat.',
                      });
                    } catch (err) {
                      setBannerMsg({
                        type: 'err',
                        text: err instanceof Error ? err.message : 'Gagal menyelaraskan Booth ke cloud.',
                      });
                    } finally {
                      setBusyBoothAction(false);
                    }
                  }}
                  className="px-3 py-1.5 min-h-[38px] text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap"
                >
                  Selaraskan Booth ke Cloud
                </button>
              )}
            </div>

            {onAddBooth && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newBoothName.trim()) return;
                  const code =
                    newBoothCode.trim() ||
                    `BTH-${String(booths.length + 1).padStart(2, '0')}`;
                  const address = newBoothAddress.trim() || `Area ${newBoothName.trim()}`;
                  const boothNameClean = newBoothName.trim();
                  setReviewPayload({
                    title: 'Peninjauan Tambah Booth Baru',
                    question: 'Apakah sudah benar?',
                    confirmLabel: 'Ya, Tambah Booth',
                    metadata: [
                      { label: 'Nama Booth', value: boothNameClean },
                      { label: 'Kode Booth', value: code },
                      { label: 'Area / Zona', value: address },
                    ],
                    onConfirm: async () => {
                      setBusyBoothAction(true);
                      try {
                        await onAddBooth({ name: boothNameClean, code, address });
                        setBannerMsg({
                          type: 'ok',
                          text: `Booth "${boothNameClean}" berhasil ditambahkan.`,
                        });
                        setNewBoothName('');
                        setNewBoothCode('');
                        setNewBoothAddress('');
                        setReviewPayload(null);
                      } catch (err) {
                        setBannerMsg({
                          type: 'err',
                          text: err instanceof Error ? err.message : 'Gagal menambah Booth.',
                        });
                        setReviewPayload(null);
                      } finally {
                        setBusyBoothAction(false);
                      }
                    },
                  });
                }}
                className="grid grid-cols-1 sm:grid-cols-4 gap-2"
              >
                <input
                  type="text"
                  required
                  value={newBoothName}
                  onChange={(e) => setNewBoothName(e.target.value)}
                  placeholder="Nama Booth (mis. Booth A - Lobby)"
                  className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  value={newBoothCode}
                  onChange={(e) => setNewBoothCode(e.target.value)}
                  placeholder={`Kode (mis. BTH-${String(booths.length + 1).padStart(2, '0')})`}
                  className="px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  value={newBoothAddress}
                  onChange={(e) => setNewBoothAddress(e.target.value)}
                  placeholder="Area / Zona (opsional)"
                  className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={busyBoothAction}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah Booth
                </button>
              </form>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {booths.map((booth) => {
                const isEditing = editingBoothId === booth.id;
                return (
                  <div
                    key={booth.id}
                    className={`border rounded-lg p-3 space-y-2 ${
                      booth.isActive
                        ? 'bg-slate-50/70 border-slate-200'
                        : 'bg-slate-100/70 border-slate-200 opacity-75'
                    }`}
                  >
                    {isEditing && onUpdateBooth ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          setReviewPayload({
                            title: 'Peninjauan Perubahan Profil Booth',
                            question: 'Apakah sudah benar?',
                            confirmLabel: 'Ya, Simpan Perubahan',
                            metadata: [
                              { label: 'Nama Booth', value: editBoothForm.name },
                              { label: 'Kode', value: editBoothForm.code },
                              { label: 'Area / Zona', value: editBoothForm.address || '—' },
                              { label: 'Status', value: editBoothForm.isActive ? 'Aktif' : 'Nonaktif' },
                              {
                                label: 'Storage Event',
                                value: editBoothForm.hasOwnEventStorage
                                  ? 'Mandiri (Punya sendiri)'
                                  : 'Gabungan',
                              },
                            ],
                            onConfirm: async () => {
                              setBusyBoothAction(true);
                              try {
                                await onUpdateBooth(booth, editBoothForm);
                                setEditingBoothId(null);
                                setReviewPayload(null);
                                setBannerMsg({
                                  type: 'ok',
                                  text: `Booth "${editBoothForm.name}" diperbarui.`,
                                });
                              } catch (err) {
                                setBannerMsg({
                                  type: 'err',
                                  text: err instanceof Error ? err.message : 'Gagal mengubah Booth.',
                                });
                                setReviewPayload(null);
                              } finally {
                                setBusyBoothAction(false);
                              }
                            },
                          });
                        }}
                        className="space-y-2"
                      >
                        <input
                          type="text"
                          required
                          value={editBoothForm.name}
                          onChange={(e) =>
                            setEditBoothForm((p) => ({ ...p, name: e.target.value }))
                          }
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded font-medium"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            required
                            value={editBoothForm.code}
                            onChange={(e) =>
                              setEditBoothForm((p) => ({ ...p, code: e.target.value }))
                            }
                            className="px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded"
                          />
                          <label className="flex items-center gap-1.5 text-xs text-slate-700">
                            <input
                              type="checkbox"
                              checked={editBoothForm.isActive}
                              onChange={(e) =>
                                setEditBoothForm((p) => ({ ...p, isActive: e.target.checked }))
                              }
                            />
                            Aktif
                          </label>
                        </div>
                        <input
                          type="text"
                          value={editBoothForm.address}
                          onChange={(e) =>
                            setEditBoothForm((p) => ({ ...p, address: e.target.value }))
                          }
                          placeholder="Area / Zona"
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded"
                        />
                        <label className="flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editBoothForm.hasOwnEventStorage}
                            onChange={(e) =>
                              setEditBoothForm((p) => ({
                                ...p,
                                hasOwnEventStorage: e.target.checked,
                              }))
                            }
                          />
                          <span>Punya Storage Event sendiri</span>
                        </label>
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingBoothId(null)}
                            className="px-2.5 py-1 text-xs text-slate-600 bg-white border border-slate-300 rounded"
                          >
                            Batal
                          </button>
                          <button
                            type="submit"
                            disabled={busyBoothAction}
                            className="px-2.5 py-1 text-xs font-medium text-white bg-slate-900 rounded"
                          >
                            Simpan
                          </button>
                        </div>
                      </form>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 truncate">
                              {booth.name}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500">
                              {booth.code} · {booth.isActive ? 'Aktif' : 'Nonaktif'}
                            </div>
                          </div>
                          <span className="text-xs font-mono font-semibold text-slate-800 shrink-0">
                            {(stockQtyByBoothId[booth.id] ?? 0).toLocaleString('id-ID')} pcs
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-1.5 py-0.5 text-[10px] font-medium rounded border ${
                              booth.hasOwnEventStorage
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-slate-50 text-slate-500 border-slate-200'
                            }`}
                          >
                            {booth.hasOwnEventStorage ? 'Event Mandiri' : 'Event Gabungan'}
                          </span>
                        </div>
                        {booth.address && (
                          <div className="text-[11px] text-slate-500 truncate">{booth.address}</div>
                        )}
                        {confirmDeleteBoothId === booth.id && onDeleteBooth ? (
                          <div className="pt-2 border-t border-red-200 flex items-center justify-between gap-2">
                            <span className="text-[11px] text-red-700 font-medium">
                              Hapus permanen?
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteBoothId(null)}
                                className="px-2 py-1 text-[11px] bg-white border border-slate-300 rounded"
                              >
                                Batal
                              </button>
                              <button
                                type="button"
                                disabled={busyBoothAction}
                                onClick={async () => {
                                  setBusyBoothAction(true);
                                  try {
                                    await onDeleteBooth(booth);
                                    setConfirmDeleteBoothId(null);
                                  } finally {
                                    setBusyBoothAction(false);
                                  }
                                }}
                                className="px-2 py-1 text-[11px] text-white bg-red-600 rounded"
                              >
                                Hapus
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
                            <div className="flex items-center gap-1.5">
                              {onUpdateBooth && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingBoothId(booth.id);
                                    setEditBoothForm({
                                      name: booth.name,
                                      code: booth.code,
                                      address: booth.address,
                                      isActive: booth.isActive,
                                      hasOwnEventStorage: Boolean(booth.hasOwnEventStorage),
                                    });
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-100"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  Edit
                                </button>
                              )}
                              {canManageBoothSkus && onUpdateBoothSkus && (
                                <button
                                  type="button"
                                  onClick={() => openSkuConfigModal(booth)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-blue-800 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100"
                                >
                                  <ListChecks className="w-3 h-3" />
                                  {booth.brandKeywords?.length
                                    ? `Brand: ${booth.brandKeywords[0]} (${booth.allowedItemIds?.length ?? 0} SKU)`
                                    : booth.allowedItemIds
                                    ? `${booth.allowedItemIds.length} SKU`
                                    : 'Atur SKU'}
                                </button>
                              )}
                            </div>
                            {onDeleteBooth && (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteBoothId(booth.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-red-700 bg-white border border-red-200 rounded hover:bg-red-50"
                              >
                                <Trash2 className="w-3 h-3" />
                                Hapus
                              </button>
                            )}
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

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">
              {selectedBoothObj?.allowedItemIds
                ? 'SKU Khusus Booth Ini'
                : 'Total SKU di Booth'}
            </span>
            <Boxes className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {stats.skuCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {selectedBoothObj && getEffectiveBoothBrandKeywords(selectedBoothObj).length > 0
              ? `Auto-filter: ${getEffectiveBoothBrandKeywords(selectedBoothObj).join(', ')}`
              : `${stats.stockedSkus} SKU memiliki stok di Booth`}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Booth Terpilih</span>
            <Warehouse className="w-4 h-4 text-slate-600" />
          </div>
          <div className="mt-1.5 text-lg font-semibold text-slate-900 truncate">
            {selectedBoothObj ? selectedBoothObj.name : `Semua Booth (${booths.length})`}
          </div>
          <div className="mt-1 text-xs text-slate-500 truncate">
            {selectedBoothObj
              ? `${selectedBoothObj.code} · ${selectedBoothObj.address || 'Area Booth'}`
              : `${activeBooths.length} booth aktif beroperasi`}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Menunggu Diterima Booth</span>
            <PackageCheck className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
            <span className="text-2xl font-semibold text-amber-700">{totalPendingCount}</span>
            <span className="text-xs text-slate-500">kiriman ({stats.totalTransit} pcs)</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Bypass Toko / Pengiriman / Transfer aktif
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Sisa Stok Booth</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-1.5 text-2xl font-semibold text-emerald-700 font-mono tabular-nums">
            {stats.totalSisa.toLocaleString('id-ID')}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            Masuk {(stats.totalTokoIn + stats.totalEventIn).toLocaleString('id-ID')} · Terjual{' '}
            {stats.totalSold.toLocaleString('id-ID')} pcs
          </div>
        </div>
      </div>

      {/* Sub-navigation Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setSubTab('overview')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'overview'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Boxes className="w-3.5 h-3.5" />
            Stok &amp; Penerimaan ({totalPendingCount > 0 ? `${totalPendingCount} tiba` : stats.skuCount})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('receive')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'receive'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ArrowDownToLine className="w-3.5 h-3.5" />
            Terima Barang (Toko / Event)
          </button>
          <button
            type="button"
            onClick={() => setSubTab('daily-opname')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'daily-opname'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            Stok Harian &amp; Riwayat ({boothOpnameHistory.length})
          </button>
          {canCorrectBooth && onCorrectBoothReceipt && (
            <button
              type="button"
              onClick={() => setSubTab('correction')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                subTab === 'correction'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'text-amber-900 hover:bg-amber-100/80'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5" />
              Koreksi ({correctionHistoryEntries.length})
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {onOpenSales && (
            <button
              type="button"
              onClick={onOpenSales}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="w-3.5 h-3.5 text-emerald-700" />
              Upload / Input Penjualan
            </button>
          )}
          {subTab !== 'receive' && (
            <button
              type="button"
              onClick={() => setSubTab('receive')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowDownToLine className="w-3.5 h-3.5" />
              Catat Terima Barang Booth
            </button>
          )}
        </div>
      </div>

      {bannerMsg && (
        <div
          className={`rounded-xl px-4 py-3 text-xs font-medium border flex items-center justify-between gap-3 ${
            bannerMsg.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{bannerMsg.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBannerMsg(null)}
            className="opacity-70 hover:opacity-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* TAB 1: STOK & PENERIMAAN QUEUE */}
      {subTab === 'overview' && (
        <>
          {/* Incoming Queue for Booth */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Truck className="w-4 h-4 text-blue-700" />
                  Antrean Penerimaan Barang ke Booth
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Kiriman dari <strong>Storage Event</strong> dan <strong>Storage Toko</strong>{' '}
                  muncul otomatis. PIC Booth cukup cek jumlah fisik dan klik Konfirmasi Terima.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {allPendingKeys.length > 0 && canConfirmBoothReceipt && (
                  <button
                    type="button"
                    onClick={toggleAllPendingKeys}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {selectedVisibleKeys.length === allPendingKeys.length
                      ? 'Batal Pilih'
                      : `Pilih Semua (${allPendingKeys.length})`}
                  </button>
                )}
                {selectedVisibleKeys.length > 0 && canConfirmBoothReceipt && (
                  <button
                    type="button"
                    onClick={handleBulkConfirmBoothDocs}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap"
                  >
                    <PackageCheck className="w-3.5 h-3.5" />
                    Konfirmasi Serentak ({selectedVisibleKeys.length})
                  </button>
                )}
                {totalPendingCount > 0 && (
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    {(
                      [
                        ['ALL', `Semua (${totalPendingCount})`],
                        ['STORAGE_EVENT', `Dari Event (${eventPendingCount})`],
                        ['STORAGE_TOKO', `Dari Toko (${tokoPendingCount})`],
                      ] as const
                    ).map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setPendingSourceFilter(k)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          pendingSourceFilter === k
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                )}
                {onOpenStorageToko && (
                  <button
                    type="button"
                    onClick={onOpenStorageToko}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap"
                  >
                    Storage Toko
                  </button>
                )}
                {onOpenStorageEvent && (
                  <button
                    type="button"
                    onClick={onOpenStorageEvent}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap"
                  >
                    Storage Event
                  </button>
                )}
              </div>
            </div>

            {totalPendingCount === 0 ? (
              <div className="px-5 py-6 text-xs text-slate-500 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <span>
                  Tidak ada kiriman pending menuju{' '}
                  <strong>{selectedBoothObj ? selectedBoothObj.name : 'Booth'}</strong> saat ini.
                  Anda dapat langsung mencatat penerimaan dari Storage Toko atau Storage Event.
                </span>
                <button
                  type="button"
                  onClick={() => setSubTab('receive')}
                  className="text-xs font-semibold text-blue-700 hover:underline self-start sm:self-auto"
                >
                  Catat Penerimaan Barang (Toko / Event) →
                </button>
              </div>
            ) : (
              <>
                {selectedVisibleKeys.length > 0 && canConfirmBoothReceipt && (
                  <div className="px-4 py-2.5 bg-emerald-50 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2.5 text-emerald-950">
                      <span className="font-semibold">
                        {selectedVisibleKeys.length} dokumen dipilih
                      </span>
                      <label className="inline-flex items-center gap-1.5">
                        <span className="text-emerald-800">PIC Booth:</span>
                        <input
                          type="text"
                          value={bulkPicName}
                          onChange={(e) => setBulkPicName(e.target.value)}
                          placeholder="Nama PIC Booth"
                          className="w-36 px-2 py-1 text-xs bg-white border border-emerald-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                        />
                      </label>
                      {activeBoothId === 'ALL' && booths.length > 0 && (
                        <label className="inline-flex items-center gap-1.5">
                          <span className="text-emerald-800">Booth Default:</span>
                          <select
                            value={bulkTargetBoothId || activeBooths[0]?.id || booths[0]?.id || ''}
                            onChange={(e) => setBulkTargetBoothId(e.target.value)}
                            className="px-2 py-1 text-xs bg-white border border-emerald-300 rounded-md focus:outline-none"
                          >
                            {booths.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      <span className="text-[11px] text-emerald-800">
                        (Tiap dokumen tetap terpisah)
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleBulkConfirmBoothDocs}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap"
                    >
                      <PackageCheck className="w-3.5 h-3.5" />
                      Konfirmasi Serentak ({selectedVisibleKeys.length})
                    </button>
                  </div>
                )}
                <div className="divide-y divide-slate-200">
                {pendingSourceFilter !== 'STORAGE_TOKO' &&
                  pendingEventTransfers.map((trf) => {
                    const key = `trf:${trf.id}`;
                    const checked = selectedPendingKeys.has(key);
                    return (
                    <div
                      key={trf.id}
                      className={`p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 ${
                        checked ? 'bg-emerald-50/75' : 'bg-emerald-50/35'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        {canConfirmBoothReceipt && (
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => togglePendingKey(key)}
                            aria-label={`Pilih transfer ${trf.docNumber}`}
                            className="mt-1 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600 shrink-0 cursor-pointer"
                          />
                        )}
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono font-bold text-slate-900">
                              {trf.docNumber}
                            </span>
                            <span className="text-emerald-800 font-semibold">
                              Kiriman Masuk dari Storage Event
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="text-slate-600">
                              {trf.fromLocationName} → <strong>{resolveBoothName(trf.toLocationId, trf.toLocationName)}</strong>
                            </span>
                            {trf.linkedShipmentResi && (
                              <>
                                <span className="text-slate-400">·</span>
                                <span className="font-mono text-blue-800 font-medium">
                                  Resi {trf.linkedShipmentResi}
                                </span>
                              </>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Tgl <span className="font-mono">{trf.transferDate}</span> · PIC Event:{' '}
                            <strong className="text-slate-700">{trf.senderName}</strong>
                            {trf.dispatchProof?.courierName
                              ? ` · Kurir: ${trf.dispatchProof.courierName}`
                              : ' · Mode Internal Event'}
                            {trf.dispatchProof?.notes ? ` · "${trf.dispatchProof.notes}"` : ''}
                          </div>
                          <div className="text-xs text-slate-700">
                            {trf.items
                              .map((it) => `${it.namaBarang} (${it.qtySent} pcs)`)
                              .join(' · ')}
                          </div>
                        </div>
                      </div>
                      {canConfirmBoothReceipt && (
                        <button
                          type="button"
                          onClick={() => openConfirmModal({ kind: 'transfer', transfer: trf })}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap shrink-0 self-start md:self-center"
                        >
                          <PackageCheck className="w-4 h-4" />
                          Konfirmasi Terima
                        </button>
                      )}
                    </div>
                    );
                  })}

                {pendingSourceFilter !== 'STORAGE_TOKO' &&
                  pendingEventShipments.map((sh) => {
                    const key = `shp:${sh.id}`;
                    const checked = selectedPendingKeys.has(key);
                    const lines = getFilteredShipmentLines(sh);
                    const isMixed = Boolean(
                      selectedBoothObj &&
                        !sh.targetBoothId &&
                        lines.length < (sh.itemsSummary || []).length
                    );
                    return (
                    <div
                      key={sh.id}
                      className={`p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 ${
                        checked ? 'bg-emerald-50/75' : 'bg-emerald-50/35'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        {canConfirmBoothReceipt && (
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => togglePendingKey(key)}
                            aria-label={`Pilih resi ${sh.resi}`}
                            className="mt-1 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600 shrink-0 cursor-pointer"
                          />
                        )}
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono font-bold text-slate-900">{sh.resi}</span>
                            <span className="text-emerald-800 font-semibold">
                              Kiriman Masuk dari Storage Event (Transporter)
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="text-slate-600">
                              {sh.origin.name} → <strong>{resolveBoothName(sh.targetBoothId, sh.destination.name)}</strong>
                            </span>
                            {isMixed && (
                              <span className="text-[11px] text-emerald-800 font-medium">
                                · Dokumen gabungan ({lines.length}/{(sh.itemsSummary || []).length} item {selectedBoothObj?.name})
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-600">
                            {lines
                              .map((it) => `${it.namaBarang} (${it.qty} pcs)`)
                              .join(' · ')}
                          </div>
                        </div>
                      </div>
                      {canConfirmBoothReceipt && (
                        <button
                          type="button"
                          onClick={() => openConfirmModal({ kind: 'shipment', shipment: sh })}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap shrink-0 self-start md:self-center"
                        >
                          <PackageCheck className="w-4 h-4" />
                          Konfirmasi Terima
                        </button>
                      )}
                    </div>
                    );
                  })}

                {pendingSourceFilter !== 'STORAGE_EVENT' &&
                  pendingTokoTransfers.map((trf) => {
                    const key = `trf:${trf.id}`;
                    const checked = selectedPendingKeys.has(key);
                    return (
                    <div
                      key={trf.id}
                      className={`p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 ${
                        checked ? 'bg-emerald-50/70' : 'bg-amber-50/40'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        {canConfirmBoothReceipt && (
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => togglePendingKey(key)}
                            aria-label={`Pilih transfer ${trf.docNumber}`}
                            className="mt-1 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600 shrink-0 cursor-pointer"
                          />
                        )}
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono font-bold text-slate-900">
                              {trf.docNumber}
                            </span>
                            <span className="text-amber-900 font-medium">
                              Bypass Storage Toko
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="text-slate-600">
                              {trf.fromLocationName} → <strong>{resolveBoothName(trf.toLocationId, trf.toLocationName)}</strong>
                            </span>
                          </div>
                          <div className="text-xs text-slate-600">
                            {trf.items
                              .map((it) => `${it.namaBarang} (${it.qtySent} pcs)`)
                              .join(' · ')}
                          </div>
                        </div>
                      </div>
                      {canConfirmBoothReceipt && (
                        <button
                          type="button"
                          onClick={() => openConfirmModal({ kind: 'transfer', transfer: trf })}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap shrink-0 self-start md:self-center"
                        >
                          <PackageCheck className="w-4 h-4" />
                          Terima di Booth
                        </button>
                      )}
                    </div>
                    );
                  })}

                {pendingSourceFilter !== 'STORAGE_EVENT' &&
                  pendingTokoShipments.map((sh) => {
                    const key = `shp:${sh.id}`;
                    const checked = selectedPendingKeys.has(key);
                    const lines = getFilteredShipmentLines(sh);
                    const isMixed = Boolean(
                      selectedBoothObj &&
                        !sh.targetBoothId &&
                        lines.length < (sh.itemsSummary || []).length
                    );
                    return (
                    <div
                      key={sh.id}
                      className={`p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 ${
                        checked ? 'bg-emerald-50/70' : 'bg-amber-50/40'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        {canConfirmBoothReceipt && (
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => togglePendingKey(key)}
                            aria-label={`Pilih resi ${sh.resi}`}
                            className="mt-1 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600 shrink-0 cursor-pointer"
                          />
                        )}
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono font-bold text-slate-900">{sh.resi}</span>
                            <span className="text-blue-800 font-medium">
                              {sh.status === 'TIBA_TUJUAN'
                                ? 'Tiba di Tujuan (Toko → Booth)'
                                : sh.status === 'DALAM_PERJALANAN'
                                ? 'Dalam Perjalanan (Toko → Booth)'
                                : 'Disiapkan (Toko → Booth)'}
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="text-slate-600">
                              {sh.origin.name} → <strong>{resolveBoothName(sh.targetBoothId, sh.destination.name)}</strong>
                            </span>
                            {isMixed && (
                              <span className="text-[11px] text-emerald-800 font-medium">
                                · Dokumen gabungan ({lines.length}/{(sh.itemsSummary || []).length} item {selectedBoothObj?.name})
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-600">
                            {lines
                              .map((it) => `${it.namaBarang} (${it.qty} pcs)`)
                              .join(' · ')}
                          </div>
                        </div>
                      </div>
                      {canConfirmBoothReceipt && (
                        <button
                          type="button"
                          onClick={() => openConfirmModal({ kind: 'shipment', shipment: sh })}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap shrink-0 self-start md:self-center"
                        >
                          <PackageCheck className="w-4 h-4" />
                          Terima Barang (PIC Booth)
                        </button>
                      )}
                    </div>
                    );
                  })}

                {pendingSourceFilter !== 'STORAGE_EVENT' &&
                  scopedPendingOutbounds.map((rec) => {
                    const key = `out:${rec.id}`;
                    const checked = selectedPendingKeys.has(key);
                    return (
                    <div
                      key={rec.id}
                      className={`p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 ${
                        checked ? 'bg-emerald-50/70' : 'bg-amber-50/40'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        {canConfirmBoothReceipt && (
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => togglePendingKey(key)}
                            aria-label={`Pilih bypass ${rec.referenceNo}`}
                            className="mt-1 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600 shrink-0 cursor-pointer"
                          />
                        )}
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono font-bold text-slate-900">
                              {rec.referenceNo}
                            </span>
                            <span className="text-amber-900 font-medium">Bypass Storage Toko</span>
                            <span className="text-slate-400">·</span>
                            <span className="text-slate-600">
                              OUT {rec.dateSlot} ·{' '}
                              <strong>{resolveBoothName(rec.targetBoothId, rec.targetBoothName || rec.recipient || 'Booth')}</strong>
                            </span>
                          </div>
                          <div className="text-xs text-slate-700">
                            {rec.namaBarang} · <strong className="font-mono">{rec.qty} pcs</strong>
                            {rec.notes ? ` · "${rec.notes}"` : ''}
                          </div>
                        </div>
                      </div>
                      {canConfirmBoothReceipt && (
                        <button
                          type="button"
                          onClick={() => openConfirmModal({ kind: 'outbound', outbound: rec })}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap shrink-0 self-start md:self-center"
                        >
                          <PackageCheck className="w-4 h-4" />
                          Terima di Booth
                        </button>
                      )}
                    </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Main Synced SKU Stock Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative w-full sm:w-64">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Cari barcode, PLU, atau barang..."
                    className="w-full pl-9 pr-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      ['all', 'Semua SKU'],
                      ['has_stock', 'Ada Stok (>0)'],
                      ['from_toko', 'Dari Toko'],
                      ['from_event', 'Dari Event'],
                      ['in_transit', 'Dalam Perjalanan'],
                    ] as ReadonlyArray<readonly [BoothFilterMode, string]>
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setFilterMode(key)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        filterMode === key
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1">
                  <select
                    value={boothRecapRange}
                    onChange={(e) => setBoothRecapRange(e.target.value as RecapRange)}
                    className="px-2 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                    title="Rentang waktu rekap Excel per booth"
                  >
                    <option value="DAILY">Hari Ini</option>
                    <option value="WEEKLY">7 Hari</option>
                    <option value="ALL">Semua</option>
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      exportBoothRecapExcel({
                        booths,
                        boothReceipts: receipts,
                        salesRecords,
                        range: boothRecapRange,
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-300 rounded-lg hover:bg-emerald-100 whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Rekap Booth
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleExportBoothExcel}
                  disabled={filteredRows.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Ekspor .xlsx
                </button>
                {onOpenDashboard && (
                  <button
                    type="button"
                    onClick={onOpenDashboard}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 whitespace-nowrap shrink-0"
                  >
                    <Store className="w-3.5 h-3.5" />
                    Lihat Dashboard
                  </button>
                )}
              </div>
            </div>

            <div className="px-4 py-2 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span>
                Tabel memakai template yang sama dan hanya menampilkan barang yang{' '}
                <strong>dikirim / diterima</strong> di Booth ini ({stats.skuCount} SKU). Penerimaan
                dari <strong>Storage Toko</strong> / <strong>Storage Event</strong> menambah stok,
                dan penjualan atau <strong>Stok Harian</strong> mengurangi sisa stok Booth.
              </span>
              <span className="font-mono tabular-nums text-slate-500">
                Menampilkan {filteredRows.length} dari {skuRows.length} SKU
              </span>
            </div>

            {filteredRows.length === 0 ? (
              <div className="p-12 text-center space-y-3">
                <Info className="w-8 h-8 text-slate-300 mx-auto" />
                <div className="text-sm font-medium text-slate-800">
                  {skuRows.length === 0
                    ? 'Belum ada barang yang dikirim ke Storage Booth'
                    : 'Tidak ada SKU yang cocok dengan pencarian atau filter'}
                </div>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  {skuRows.length === 0
                    ? 'Storage Booth tidak lagi menyinkronkan semua SKU dari Dashboard / Storage Toko. Barang akan otomatis muncul di template ini begitu ada pengiriman dari Storage Toko atau Storage Event.'
                    : 'Ubah kata kunci pencarian atau pilih filter lain untuk menampilkan barang.'}
                </p>
              </div>
            ) : (
              <>
                <div className="sm:hidden px-3 py-1.5 text-[11px] text-slate-500 bg-slate-50 border-b border-slate-200">
                  Geser tabel ke kiri/kanan untuk melihat semua kolom
                </div>
                <div className="overflow-x-auto touch-auto overscroll-auto stock-scroll">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                      <th className="py-2.5 px-3 border-r border-slate-200 w-14 text-center">No</th>
                      <th className="py-2.5 px-4 border-r border-slate-200 min-w-[140px]">Barcode</th>
                      <th className="py-2.5 px-4 border-r border-slate-200 min-w-[110px]">PLU</th>
                      <th className="py-2.5 px-4 border-r border-slate-200 min-w-[200px]">
                        Nama Barang
                      </th>
                      <th className="py-2.5 px-4 border-r border-slate-200 text-right bg-blue-50/40 text-blue-900 min-w-[120px]">
                        Dalam Perjalanan
                      </th>
                      <th className="py-2.5 px-4 border-r border-slate-200 text-right min-w-[110px]">
                        Dari Toko
                      </th>
                      <th className="py-2.5 px-4 border-r border-slate-200 text-right min-w-[110px]">
                        Dari Event
                      </th>
                      <th className="py-2.5 px-4 border-r border-slate-200 text-right bg-slate-100/70 text-slate-800 min-w-[105px]">
                        Terjual
                      </th>
                      <th className="py-2.5 px-4 border-r border-slate-200 text-right bg-amber-50/40 text-amber-900 min-w-[120px]">
                        Selisih Opname
                      </th>
                      <th className="py-2.5 px-4 text-right bg-emerald-50/70 text-emerald-900 min-w-[140px]">
                        Sisa Stok Booth
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {filteredRows.map((row, idx) => (
                      <tr key={row.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-2.5 px-3 border-r border-slate-200 text-center font-mono text-xs text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-4 border-r border-slate-200 font-mono text-slate-800 whitespace-nowrap">
                          {row.barcode || '—'}
                        </td>
                        <td className="py-2.5 px-4 border-r border-slate-200 font-mono text-slate-700 whitespace-nowrap">
                          {row.plu || '—'}
                        </td>
                        <td className="py-2.5 px-4 border-r border-slate-200 font-medium text-slate-900">
                          <div>{row.namaBarang}</div>
                          {row.lastOpnameDate && (
                            <div className="text-[11px] font-normal text-slate-400">
                              Opname {row.lastOpnameDate} · {row.lastOpnameBy || 'PIC'}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-4 border-r border-slate-200 text-right font-mono tabular-nums bg-blue-50/20">
                          {row.inTransitQty > 0 ? (
                            <span className="font-semibold text-blue-700">
                              +{row.inTransitQty.toLocaleString('id-ID')}
                            </span>
                          ) : (
                            <span className="text-slate-300">0</span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 border-r border-slate-200 text-right font-mono tabular-nums text-slate-700">
                          {row.receivedTokoQty.toLocaleString('id-ID')}
                        </td>
                        <td className="py-2.5 px-4 border-r border-slate-200 text-right font-mono tabular-nums text-slate-700">
                          {row.receivedEventQty.toLocaleString('id-ID')}
                        </td>
                        <td className="py-2.5 px-4 border-r border-slate-200 text-right font-mono tabular-nums">
                          {row.soldQty > 0 ? (
                            <span className="font-semibold text-slate-900">
                              -{row.soldQty.toLocaleString('id-ID')}
                            </span>
                          ) : (
                            <span className="text-slate-300">0</span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 border-r border-slate-200 text-right font-mono tabular-nums text-amber-800">
                          {row.opnameVarianceQty > 0
                            ? `-${row.opnameVarianceQty.toLocaleString('id-ID')}`
                            : '0'}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-mono font-semibold tabular-nums ${
                            row.sisaQty > 0
                              ? 'text-emerald-800 bg-emerald-50/30'
                              : 'text-slate-400 bg-slate-50/30'
                          }`}
                        >
                          {row.sisaQty.toLocaleString('id-ID')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100/80 border-t-2 border-slate-300 text-xs font-semibold text-slate-800">
                      <td colSpan={4} className="py-2.5 px-4 border-r border-slate-200 text-right">
                        TOTAL ({filteredRows.length} SKU)
                      </td>
                      <td className="py-2.5 px-4 border-r border-slate-200 text-right font-mono tabular-nums text-sm text-blue-800">
                        {filteredTotals.inTransit.toLocaleString('id-ID')}
                      </td>
                      <td className="py-2.5 px-4 border-r border-slate-200 text-right font-mono tabular-nums text-sm">
                        {filteredTotals.fromToko.toLocaleString('id-ID')}
                      </td>
                      <td className="py-2.5 px-4 border-r border-slate-200 text-right font-mono tabular-nums text-sm">
                        {filteredTotals.fromEvent.toLocaleString('id-ID')}
                      </td>
                      <td className="py-2.5 px-4 border-r border-slate-200 text-right font-mono tabular-nums text-sm text-slate-900">
                        {filteredTotals.sold.toLocaleString('id-ID')}
                      </td>
                      <td className="py-2.5 px-4 border-r border-slate-200 text-right font-mono tabular-nums text-sm text-amber-800">
                        {filteredTotals.opnameVariance.toLocaleString('id-ID')}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-sm text-emerald-900 bg-emerald-50/70">
                        {filteredTotals.sisa.toLocaleString('id-ID')}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              </>
            )}
          </div>
        </>
      )}

      {/* TAB 2: TERIMA BARANG DARI STORAGE TOKO ATAUPUN STORAGE EVENT */}
      {subTab === 'receive' && (
        <div className="space-y-5">
          <form onSubmit={handleSubmitDirectReceive} className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    Penerimaan Barang Storage Booth
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Catat barang masuk ke Booth yang dipilih baik dari{' '}
                    <strong>Storage Toko</strong> maupun <strong>Storage Event</strong>.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setReceiveQtyMap({});
                    setReceiveNoteMap({});
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 self-start sm:self-auto"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Qty
                </button>
              </div>

              {/* Source Switcher: Storage Toko vs Storage Event */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setReceiveSource('STORAGE_TOKO')}
                  className={`p-3.5 rounded-xl border text-left transition-colors ${
                    receiveSource === 'STORAGE_TOKO'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50/70 text-slate-800 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold flex items-center gap-1.5">
                      <Store className="w-4 h-4" />
                      Terima dari Storage Toko
                    </span>
                    <span
                      className={`text-[11px] font-mono ${
                        receiveSource === 'STORAGE_TOKO' ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      Suplai Langsung / Bypass
                    </span>
                  </div>
                  <p
                    className={`text-[11px] mt-1 ${
                      receiveSource === 'STORAGE_TOKO' ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    Barang dikirim langsung dari Storage Toko ke Booth (opsional catat Barang Keluar
                    otomatis di Dashboard).
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setReceiveSource('STORAGE_EVENT')}
                  className={`p-3.5 rounded-xl border text-left transition-colors ${
                    receiveSource === 'STORAGE_EVENT'
                      ? 'bg-emerald-800 text-white border-emerald-800'
                      : 'bg-slate-50/70 text-slate-800 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold flex items-center gap-1.5">
                      <Boxes className="w-4 h-4" />
                      Terima dari Storage Event
                    </span>
                    <span
                      className={`text-[11px] font-mono ${
                        receiveSource === 'STORAGE_EVENT' ? 'text-emerald-200' : 'text-slate-500'
                      }`}
                    >
                      Distribusi Harian Event
                    </span>
                  </div>
                  <p
                    className={`text-[11px] mt-1 ${
                      receiveSource === 'STORAGE_EVENT' ? 'text-emerald-100' : 'text-slate-500'
                    }`}
                  >
                    Barang diambil atau dikirim dari stok Storage Event menuju Booth dan otomatis
                    mengurangi sisa stok Storage Event.
                  </p>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Booth Tujuan
                  </label>
                  <select
                    required
                    value={receiveBoothId}
                    onChange={(e) => setReceiveBoothId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  >
                    {booths.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Tanggal Terima
                  </label>
                  <input
                    type="date"
                    required
                    value={receiveDate}
                    onChange={(e) => setReceiveDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nama PIC Penerima
                  </label>
                  <input
                    type="text"
                    required
                    value={receivePic}
                    onChange={(e) => setReceivePic(e.target.value)}
                    placeholder="Nama PIC Booth"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    No. Referensi / SJ (Opsional)
                  </label>
                  <input
                    type="text"
                    value={receiveRefNo}
                    onChange={(e) => setReceiveRefNo(e.target.value)}
                    placeholder="Otomatis jika kosong"
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Catatan (Opsional)
                  </label>
                  <input
                    type="text"
                    value={receiveNotes}
                    onChange={(e) => setReceiveNotes(e.target.value)}
                    placeholder="Keterangan penerimaan"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>
              </div>

              {receiveSource === 'STORAGE_TOKO' && (
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={deductFromToko}
                    onChange={(e) => setDeductFromToko(e.target.checked)}
                    className="rounded border-slate-300 text-slate-900"
                  />
                  <span>
                    Catat otomatis sebagai <strong>Barang Keluar (OUT)</strong> di Storage Toko
                    &amp; Dashboard
                  </span>
                </label>
              )}
            </div>

            {/* SKU Grid for Receive */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="p-4 border-b border-slate-200 bg-slate-50/60 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5">
                    <div className="relative w-64">
                      <ScanBarcode className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={receiveScanInput}
                        onChange={(e) => setReceiveScanInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleReceiveScanSubmit(e);
                          }
                        }}
                        placeholder="Scan barcode / PLU (+1 qty)..."
                        className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleReceiveScanSubmit}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
                    >
                      +1 Scan
                    </button>
                  </div>

                  <div className="relative w-56">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={receiveSearch}
                      onChange={(e) => setReceiveSearch(e.target.value)}
                      placeholder="Filter nama / PLU..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {selectedReceiveBooth?.allowedItemIds && (
                    <label className="inline-flex items-center gap-1.5 text-xs text-blue-900 bg-blue-50 border border-blue-200 rounded-lg px-2.5 py-1 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={receiveShowAllCatalog}
                        onChange={(e) => setReceiveShowAllCatalog(e.target.checked)}
                        className="rounded border-blue-300 text-blue-800"
                      />
                      Tampilkan semua SKU Dashboard ({catalogOptions.length})
                    </label>
                  )}
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={receiveOnlySelected}
                      onChange={(e) => setReceiveOnlySelected(e.target.checked)}
                      className="rounded border-slate-300 text-slate-900"
                    />
                    Tampilkan yang diisi saja ({receiveDraftSummary.skuCount} SKU)
                  </label>
                </div>
              </div>

              <div className="overflow-x-auto max-h-[460px] stock-scroll">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <tr>
                      <th className="py-2.5 px-3 border-r border-slate-200 w-12 text-center">No</th>
                      <th className="py-2.5 px-3 border-r border-slate-200 min-w-[140px]">
                        Barcode / PLU
                      </th>
                      <th className="py-2.5 px-3 border-r border-slate-200 min-w-[200px]">
                        Nama Barang
                      </th>
                      <th className="py-2.5 px-3 border-r border-slate-200 text-right min-w-[120px]">
                        {receiveSource === 'STORAGE_TOKO' ? 'Stok Toko' : 'Stok Event'}
                      </th>
                      <th className="py-2.5 px-3 border-r border-slate-200 text-right min-w-[110px]">
                        Stok Booth Kini
                      </th>
                      <th className="py-2.5 px-3 border-r border-slate-200 text-right bg-emerald-50/70 text-emerald-900 min-w-[130px]">
                        Qty Diterima
                      </th>
                      <th className="py-2.5 px-3 min-w-[160px]">Catatan Item</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {receiveCatalogRows.map((row, idx) => {
                      const sourceStock =
                        receiveSource === 'STORAGE_TOKO' ? row.tokoAvailable : row.eventAvailable;
                      const draftVal = receiveQtyMap[row.id] ?? '';
                      return (
                        <tr key={row.id} className="hover:bg-slate-50/70">
                          <td className="py-2 px-3 border-r border-slate-200 text-center font-mono text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="py-2 px-3 border-r border-slate-200 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                            <div>{row.barcode || '—'}</div>
                            {row.plu && <div className="text-slate-400">PLU {row.plu}</div>}
                          </td>
                          <td className="py-2 px-3 border-r border-slate-200 font-medium text-slate-900">
                            {row.namaBarang}
                          </td>
                          <td className="py-2 px-3 border-r border-slate-200 text-right font-mono tabular-nums text-slate-600">
                            {sourceStock.toLocaleString('id-ID')}
                          </td>
                          <td className="py-2 px-3 border-r border-slate-200 text-right font-mono tabular-nums text-slate-700">
                            {row.sisaQty.toLocaleString('id-ID')}
                          </td>
                          <td className="py-2 px-3 border-r border-slate-200 text-right bg-emerald-50/20">
                            <input
                              type="text"
                              inputMode="numeric"
                              value={draftVal}
                              onChange={(e) => {
                                const cleaned = e.target.value.replace(/[^\d]/g, '');
                                setReceiveQtyMap((p) => ({ ...p, [row.id]: cleaned }));
                              }}
                              placeholder="0"
                              className="w-24 px-2 py-1 text-right font-mono font-semibold bg-white border border-slate-300 rounded focus:outline-none focus:border-emerald-700"
                            />
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="text"
                              value={receiveNoteMap[row.id] || ''}
                              onChange={(e) =>
                                setReceiveNoteMap((p) => ({ ...p, [row.id]: e.target.value }))
                              }
                              placeholder="Opsional"
                              className="w-full px-2 py-1 text-xs bg-white border border-slate-200 rounded"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-slate-600">
                  Sumber:{' '}
                  <strong>
                    {receiveSource === 'STORAGE_TOKO' ? 'Storage Toko' : 'Storage Event'}
                  </strong>{' '}
                  · Tujuan:{' '}
                  <strong>
                    {booths.find((b) => b.id === receiveBoothId)?.name || 'Pilih Booth'}
                  </strong>{' '}
                  · Dipilih:{' '}
                  <strong className="text-emerald-800">
                    {receiveDraftSummary.skuCount} SKU ({receiveDraftSummary.totalQty} pcs)
                  </strong>
                </div>
                <button
                  type="submit"
                  disabled={receiveDraftSummary.totalQty === 0 || !receiveBoothId}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap"
                >
                  <Check className="w-4 h-4" />
                  Tinjau Penerimaan ke Booth
                </button>
              </div>
            </div>
          </form>

          {/* Receipt Ledger History */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Clock className="w-4 h-4 text-slate-500" />
                Riwayat Penerimaan Barang Booth ({scopedReceipts.length})
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto">
                {(
                  [
                    ['ALL', 'Semua Sumber'],
                    ['STORAGE_TOKO', 'Dari Toko'],
                    ['STORAGE_EVENT', 'Dari Event'],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setReceiptHistoryFilter(k)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md ${
                      receiptHistoryFilter === k
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {scopedReceipts.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Belum ada riwayat penerimaan barang untuk filter ini.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {scopedReceipts.slice(0, 30).map((rec) => (
                  <div
                    key={rec.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-slate-900">
                          {rec.referenceNo}
                        </span>
                        <span className="font-mono text-slate-500">{rec.receivedDate}</span>
                        <span className="text-slate-400">·</span>
                        <span
                          className={`font-semibold ${
                            rec.sourceType === 'STORAGE_EVENT'
                              ? 'text-emerald-800'
                              : 'text-blue-800'
                          }`}
                        >
                          {rec.sourceName} → {resolveBoothName(rec.boothId, rec.boothName)}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono font-semibold text-emerald-700">
                          +{rec.totalReceivedQty} pcs
                        </span>
                        <span className="text-slate-500">PIC: {rec.receivedByName}</span>
                      </div>
                      <div className="text-slate-600">
                        {rec.items
                          .map((l) => `${l.namaBarang} (${l.qtyReceived} pcs)`)
                          .join(' · ')}
                        {rec.notes ? ` · "${rec.notes}"` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 self-start sm:self-center shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          const linkedShip = rec.linkedShipmentId
                            ? pendingBoothShipments.find((sh) => sh.id === rec.linkedShipmentId) ||
                              null
                            : null;
                          setBaDoc(
                            buildBeritaAcaraFromBoothReceipt(rec, {
                              linkedShipment: linkedShip,
                              boothName: resolveBoothName(rec.boothId, rec.boothName),
                            })
                          );
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100"
                        title="Buka Berita Acara untuk tanda tangan digital di layar HP atau cetak PDF"
                      >
                        <Printer className="w-3 h-3" />
                        BA / TTD Digital
                      </button>
                      {canCorrectBooth && onCorrectBoothReceipt && (
                        <button
                          type="button"
                          onClick={() => setCorrectionTargetReceipt(rec)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100"
                          title="Koreksi qty penerimaan Booth (hanya Developer, Admin PIC Event & PIC Storage Toko)"
                        >
                          <Edit3 className="w-3 h-3" />
                          Koreksi
                        </button>
                      )}
                      {onDeleteBoothReceipt && (
                        <button
                          type="button"
                          onClick={() => onDeleteBoothReceipt(rec.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg"
                          title="Hapus catatan penerimaan"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: STOK HARIAN & RIWAYAT PER BOOTH */}
      {subTab === 'daily-opname' && (
        <div className="space-y-5">
          <form onSubmit={handleSaveOpnameSubmit} className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    Pengecekan Stok Harian Booth
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Catat sisa fisik harian per Booth lengkap dengan kolom tanggal dan ekspor laporan.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExportBoothOpnameExcel}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 whitespace-nowrap"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Laporan Harian (.xlsx)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFisikMap({});
                      setNoteMap({});
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Kosongkan
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Booth</label>
                  <select
                    required
                    value={opnameBoothId}
                    onChange={(e) => setOpnameBoothId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    {booths.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Tanggal</label>
                  <input
                    type="date"
                    required
                    value={opnameDate}
                    onChange={(e) => setOpnameDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Shift</label>
                  <select
                    value={opnameShift}
                    onChange={(e) => setOpnameShift(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    {BOOTH_SHIFT_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Nama PIC</label>
                  <input
                    type="text"
                    required
                    value={opnamePic}
                    onChange={(e) => setOpnamePic(e.target.value)}
                    placeholder="Petugas hitung"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Catatan Sesi
                  </label>
                  <input
                    type="text"
                    value={opnameNotes}
                    onChange={(e) => setOpnameNotes(e.target.value)}
                    placeholder="Opsional"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="p-4 border-b border-slate-200 bg-slate-50/50 space-y-2.5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
                    <div className="relative flex-1 min-w-[200px] sm:flex-none sm:w-64">
                      <ScanBarcode className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        ref={scanInputRef}
                        type="text"
                        value={scanInput}
                        onChange={(e) => setScanInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleOpnameScanSubmit(e);
                          }
                        }}
                        placeholder="Scan barcode / PLU..."
                        className="w-full min-h-[44px] sm:min-h-[36px] pl-9 pr-3 py-2 sm:py-1.5 text-sm sm:text-xs bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg px-2.5 min-h-[44px] sm:min-h-[36px]">
                      <span className="text-[11px] text-slate-500">Qty:</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={scanStepInput}
                        onChange={(e) =>
                          setScanStepInput(e.target.value.replace(/[^\d]/g, '').slice(0, 4))
                        }
                        className="w-10 text-sm sm:text-xs font-mono text-right focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleOpnameScanSubmit}
                      className="min-h-[44px] sm:min-h-[36px] px-4 sm:px-3 py-2 sm:py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg active:scale-[0.98]"
                    >
                      Scan (+{Math.max(1, Math.round(Number(scanStepInput) || 1))})
                    </button>
                    {lastScanUndo && (
                      <button
                        type="button"
                        onClick={() => {
                          setFisikMap((p) => {
                            const next = { ...p };
                            if (lastScanUndo.prevRaw === undefined) {
                              delete next[lastScanUndo.itemId];
                            } else {
                              next[lastScanUndo.itemId] = lastScanUndo.prevRaw;
                            }
                            return next;
                          });
                          setLastScanUndo(null);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg"
                      >
                        <Undo2 className="w-3.5 h-3.5" />
                        Undo
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative w-52">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={opnameSearch}
                        onChange={(e) => setOpnameSearch(e.target.value)}
                        placeholder="Filter SKU..."
                        className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                      {(
                        [
                          ['all', 'Semua'],
                          ['has_stock', 'Ada Stok'],
                          ['counted', `Diisi (${opnameSummary.counted})`],
                          ['uncounted', 'Belum'],
                        ] as ReadonlyArray<readonly [OpnameFilterMode, string]>
                      ).map(([k, lbl]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setOpnameFilter(k)}
                          className={`px-2 py-1 text-xs font-medium rounded ${
                            opnameFilter === k ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {scanFeedback && (
                  <div
                    className={`px-3 py-1.5 text-xs rounded border ${
                      scanFeedback.type === 'ok'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-red-50 border-red-200 text-red-800'
                    }`}
                  >
                    {scanFeedback.message}
                  </div>
                )}
              </div>

              <div className="overflow-x-auto stock-scroll">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                      <th className="py-2.5 px-3 border-r border-slate-200 w-12 text-center">No</th>
                      <th className="py-2.5 px-3 border-r border-slate-200 min-w-[105px] whitespace-nowrap">
                        Tanggal
                      </th>
                      <th className="py-2.5 px-3 border-r border-slate-200 min-w-[140px]">
                        Barcode / PLU
                      </th>
                      <th className="py-2.5 px-3 border-r border-slate-200 min-w-[200px]">
                        Nama Barang
                      </th>
                      {pastOpnameDates.map((d) => (
                        <th
                          key={d}
                          className="py-2.5 px-3 border-r border-slate-200 text-right bg-slate-100/50 min-w-[90px] whitespace-nowrap"
                        >
                          {formatShortDateLabel(d)}
                        </th>
                      ))}
                      <th className="py-2.5 px-3 border-r border-slate-200 text-right min-w-[100px]">
                        Stok Sistem
                      </th>
                      <th className="py-2.5 px-3 border-r border-slate-200 text-right bg-emerald-50/70 text-emerald-900 min-w-[130px] whitespace-nowrap">
                        Sisa Fisik ({formatShortDateLabel(opnameDate)})
                      </th>
                      <th className="py-2.5 px-3 border-r border-slate-200 text-right min-w-[90px]">
                        Selisih
                      </th>
                      <th className="py-2.5 px-3 min-w-[150px]">Catatan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {opnameFilteredRows.map((row, idx) => {
                      const draftNum = getDraftFisik(row.id);
                      const diff = draftNum !== null ? draftNum - row.sisaQty : null;
                      const dateVals = fisikByDateMap.get(row.id) || {};
                      return (
                        <tr
                          key={row.id}
                          ref={(el) => {
                            rowRefs.current[row.id] = el;
                          }}
                          className={
                            lastHighlightedId === row.id ? 'bg-emerald-50/70' : 'hover:bg-slate-50/80'
                          }
                        >
                          <td className="py-2 px-3 border-r border-slate-200 text-center font-mono text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="py-2 px-3 border-r border-slate-200 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                            {opnameDate}
                          </td>
                          <td className="py-2 px-3 border-r border-slate-200 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                            <div>{row.barcode || '—'}</div>
                            {row.plu && <div className="text-slate-400">PLU {row.plu}</div>}
                          </td>
                          <td className="py-2 px-3 border-r border-slate-200 font-medium text-slate-900">
                            {row.namaBarang}
                          </td>
                          {pastOpnameDates.map((d) => (
                            <td
                              key={d}
                              className="py-2 px-3 border-r border-slate-200 text-right font-mono tabular-nums text-slate-600"
                            >
                              {dateVals[d] !== undefined ? dateVals[d].toLocaleString('id-ID') : '—'}
                            </td>
                          ))}
                          <td className="py-2 px-3 border-r border-slate-200 text-right font-mono tabular-nums font-semibold">
                            {row.sisaQty}
                          </td>
                          <td className="py-2 px-3 border-r border-slate-200 text-right bg-emerald-50/20">
                            <input
                              type="text"
                              inputMode="numeric"
                              value={fisikMap[row.id] ?? ''}
                              onChange={(e) => {
                                const cleaned = e.target.value.replace(/[^\d]/g, '');
                                setFisikMap((p) => ({ ...p, [row.id]: cleaned }));
                              }}
                              placeholder="Isi sisa"
                              className="w-24 px-2 py-1 text-right font-mono font-semibold bg-white border border-emerald-300 rounded"
                            />
                          </td>
                          <td className="py-2 px-3 border-r border-slate-200 text-right font-mono tabular-nums font-semibold">
                            {diff === null ? (
                              <span className="text-slate-300">—</span>
                            ) : diff === 0 ? (
                              <span className="text-emerald-700">0</span>
                            ) : diff < 0 ? (
                              <span className="text-amber-800">{diff}</span>
                            ) : (
                              <span className="text-blue-700">+{diff}</span>
                            )}
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="text"
                              value={noteMap[row.id] || ''}
                              onChange={(e) =>
                                setNoteMap((p) => ({ ...p, [row.id]: e.target.value }))
                              }
                              placeholder="Catatan"
                              className="w-full px-2 py-1 text-xs bg-white border border-slate-200 rounded"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-slate-600">
                  Terisi: <strong>{opnameSummary.counted} SKU</strong> · Total Sisa Fisik:{' '}
                  <strong className="text-emerald-800">
                    {opnameSummary.totalFisik.toLocaleString('id-ID')} pcs
                  </strong>
                </div>
                <button
                  type="submit"
                  disabled={opnameSummary.counted === 0}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap"
                >
                  <Check className="w-4 h-4" />
                  Tinjau Stok Harian Booth
                </button>
              </div>
            </div>
          </form>

          {/* Saved Opname Sessions */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2 text-sm font-semibold text-slate-900">
              <History className="w-4 h-4 text-slate-500" />
              Riwayat Stok Harian Booth ({boothOpnameHistory.length})
            </div>
            {boothOpnameHistory.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Belum ada riwayat pengecekan stok harian Booth.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {boothOpnameHistory.map((s) => {
                  const isExp = expandedSessionId === s.id;
                  return (
                    <div key={s.id} className="p-4 space-y-2.5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-slate-900">
                              {s.referenceNo}
                            </span>
                            <span className="font-mono text-emerald-800 font-semibold">
                              {s.opnameDate}
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="font-semibold text-slate-800">
                              {resolveBoothName(s.boothId, s.boothName || 'Booth')}
                            </span>
                            <span className="text-slate-500">
                              · {s.shiftLabel} · PIC {s.countedBy}
                            </span>
                          </div>
                          <div className="text-slate-500">
                            {s.totalSkuCounted} SKU · Total Fisik:{' '}
                            <strong className="text-slate-800">
                              {s.lines.reduce((acc, l) => acc + l.fisik, 0).toLocaleString('id-ID')}{' '}
                              pcs
                            </strong>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setExpandedSessionId(isExp ? null : s.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
                          >
                            {isExp ? 'Tutup' : 'Rincian'}
                            {isExp ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteBoothOpname(s.id)}
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      {isExp && (
                        <div className="overflow-x-auto border border-slate-200 rounded-lg">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                                <th className="py-2 px-3 whitespace-nowrap">Tanggal</th>
                                <th className="py-2 px-3 whitespace-nowrap">Barcode / PLU</th>
                                <th className="py-2 px-3">Nama Barang</th>
                                <th className="py-2 px-3 text-right">Sistem</th>
                                <th className="py-2 px-3 text-right">Fisik</th>
                                <th className="py-2 px-3 text-right">Selisih</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {s.lines.map((l) => (
                                <tr key={l.itemId}>
                                  <td className="py-2 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                                    {s.opnameDate}
                                  </td>
                                  <td className="py-2 px-3 font-mono text-[11px] text-slate-600">
                                    {l.barcode || l.plu || '—'}
                                  </td>
                                  <td className="py-2 px-3 font-medium text-slate-900">
                                    {l.namaBarang}
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono">{l.systemSisa}</td>
                                  <td className="py-2 px-3 text-right font-mono font-semibold text-emerald-800">
                                    {l.fisik}
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono">
                                    {l.selisih > 0 ? `+${l.selisih}` : l.selisih}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Confirmation Modal for Pending Queue Item */}
      {confirmTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Konfirmasi Penerimaan Barang Booth
                </h3>
                <p className="text-xs text-slate-500">
                  {confirmTarget.kind === 'outbound'
                    ? `Bypass Toko ${confirmTarget.outbound.referenceNo}`
                    : confirmTarget.kind === 'shipment'
                    ? `Resi ${confirmTarget.shipment.resi}`
                    : `Transfer ${confirmTarget.transfer.docNumber}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmPendingModalSubmit} className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Booth Penerima
                  </label>
                  <select
                    disabled={confirmTarget.kind === 'transfer'}
                    value={modalBoothId}
                    onChange={(e) => setModalBoothId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
                  >
                    {booths.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nama PIC Penerima
                  </label>
                  <input
                    type="text"
                    required
                    value={modalPicName}
                    onChange={(e) => setModalPicName(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {confirmTarget.kind === 'transfer' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Kondisi Barang
                  </label>
                  <select
                    value={modalCondition}
                    onChange={(e) => setModalCondition(e.target.value as ReceiptConditionStatus)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="BAIK">Baik &amp; Sesuai</option>
                    <option value="SELISIH">Ada Selisih Qty</option>
                    <option value="RUSAK_SEBAGIAN">Rusak Sebagian</option>
                  </select>
                </div>
              )}

              <div className="border border-slate-200 rounded-lg overflow-hidden max-h-60 overflow-y-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2 px-3">Nama Barang</th>
                      <th className="py-2 px-3 text-right">Kirim</th>
                      <th className="py-2 px-3 text-right">Diterima</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {confirmTarget.kind === 'outbound' && (
                      <tr>
                        <td className="py-2 px-3 font-medium text-slate-900">
                          {confirmTarget.outbound.namaBarang}
                        </td>
                        <td className="py-2 px-3 text-right font-mono">
                          {confirmTarget.outbound.qty}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <input
                            type="text"
                            inputMode="numeric"
                            value={modalQtyByKey[confirmTarget.outbound.id] ?? ''}
                            onChange={(e) =>
                              setModalQtyByKey({
                                [confirmTarget.outbound.id]: e.target.value.replace(/[^\d]/g, ''),
                              })
                            }
                            className="w-20 px-2 py-1 text-right font-mono border border-slate-300 rounded"
                          />
                        </td>
                      </tr>
                    )}
                    {confirmTarget.kind === 'shipment' &&
                      confirmTarget.shipment.itemsSummary.map((l) => (
                        <tr key={l.itemId}>
                          <td className="py-2 px-3 font-medium text-slate-900">{l.namaBarang}</td>
                          <td className="py-2 px-3 text-right font-mono">{l.qty}</td>
                          <td className="py-2 px-3 text-right">
                            <input
                              type="text"
                              inputMode="numeric"
                              value={modalQtyByKey[l.itemId] ?? ''}
                              onChange={(e) =>
                                setModalQtyByKey((p) => ({
                                  ...p,
                                  [l.itemId]: e.target.value.replace(/[^\d]/g, ''),
                                }))
                              }
                              className="w-20 px-2 py-1 text-right font-mono border border-slate-300 rounded"
                            />
                          </td>
                        </tr>
                      ))}
                    {confirmTarget.kind === 'transfer' &&
                      confirmTarget.transfer.items.map((l) => (
                        <tr key={l.productId}>
                          <td className="py-2 px-3">
                            <div className="font-medium text-slate-900">{l.namaBarang}</div>
                            <input
                              type="text"
                              value={modalNoteByKey[l.productId] || ''}
                              onChange={(e) =>
                                setModalNoteByKey((p) => ({
                                  ...p,
                                  [l.productId]: e.target.value,
                                }))
                              }
                              placeholder="Catatan fisik / selisih (opsional)"
                              className="mt-1 w-full px-2 py-0.5 text-[11px] bg-slate-50 border border-slate-200 rounded"
                            />
                          </td>
                          <td className="py-2 px-3 text-right font-mono">{l.qtySent}</td>
                          <td className="py-2 px-3 text-right">
                            <input
                              type="text"
                              inputMode="numeric"
                              value={modalQtyByKey[l.productId] ?? ''}
                              onChange={(e) =>
                                setModalQtyByKey((p) => ({
                                  ...p,
                                  [l.productId]: e.target.value.replace(/[^\d]/g, ''),
                                }))
                              }
                              className="w-20 px-2 py-1 text-right font-mono border border-slate-300 rounded"
                            />
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Catatan Penerimaan (Opsional)
                </label>
                <input
                  type="text"
                  value={modalNotes}
                  onChange={(e) => setModalNotes(e.target.value)}
                  placeholder="Misal: diterima lengkap"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmTarget(null)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={modalSubmitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  {modalSubmitting ? 'Menyimpan...' : 'Tinjau Konfirmasi Terima Booth'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Per-Booth SKU / Product Catalog Configuration Modal */}
      {configSkuBoothObj && onUpdateBoothSkus && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfigSkusBoothId(null);
          }}
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 bg-slate-50">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <ListChecks className="w-4 h-4 text-blue-700" />
                  Atur Barang / SKU untuk {configSkuBoothObj.name}
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Pilih barang khusus yang dijual/tersedia di Booth ini. Penjualan dari Dashboard
                  akan otomatis tersaring ke Booth yang menjual SKU tersebut.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfigSkusBoothId(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 border-b border-slate-200 space-y-3 bg-white">
              {/* Auto-Filter Brand Keyword (Cross-Device Cloud Synced) */}
              {(() => {
                const parsedKw = normalizeBrandKeywords(skuModalBrandKeywordsRaw);
                const kwMatchedCount =
                  parsedKw.length > 0
                    ? configSkuAllRows.filter((r) =>
                        itemMatchesBrandKeywords(r.namaBarang, parsedKw)
                      ).length
                    : 0;
                return (
                  <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-blue-950">
                        Auto-Filter Brand (Otomatis Pisah per Nama Barang)
                      </label>
                      {parsedKw.length > 0 && (
                        <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-100 border border-emerald-200 rounded-md px-2 py-0.5">
                          Cocok {kwMatchedCount} SKU di Dashboard
                        </span>
                      )}
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={skuModalBrandKeywordsRaw}
                        onChange={(e) => setSkuModalBrandKeywordsRaw(e.target.value)}
                        placeholder="Contoh: AVEENO  (atau beberapa brand pisah koma: AVEENO, CETAPHIL)"
                        className="flex-1 px-3 py-1.5 text-xs bg-white border border-blue-200 rounded-lg focus:outline-none focus:border-blue-600"
                      />
                      {parsedKw.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const matchedIds = configSkuAllRows
                              .filter((r) => itemMatchesBrandKeywords(r.namaBarang, parsedKw))
                              .map((r) => r.id);
                            setSkuModalSelectedIds(new Set(matchedIds));
                          }}
                          className="px-2.5 py-1.5 text-xs font-medium text-blue-900 bg-white border border-blue-300 rounded-lg hover:bg-blue-100 whitespace-nowrap shrink-0"
                        >
                          Centang Cocok ({kwMatchedCount})
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-blue-900/80 leading-relaxed">
                      Jika kata kunci diisi, barang baru di Dashboard yang namanya mengandung kata
                      tersebut otomatis masuk ke <strong>{configSkuBoothObj.name}</strong> dan
                      tersembunyi dari Booth lain. Pengaturan tersinkron otomatis ke HP PIC.
                    </p>
                  </div>
                );
              })()}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={skuModalSearch}
                    onChange={(e) => setSkuModalSearch(e.target.value)}
                    placeholder="Cari nama barang / PLU / barcode..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setSkuModalSelectedIds(new Set(configSkuAllRows.map((r) => r.id)))
                    }
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100"
                  >
                    Pilih Semua
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSkuModalSelectedIds(
                        new Set(
                          configSkuAllRows
                            .filter((r) => r.sisaQty > 0 || r.totalReceivedQty > 0)
                            .map((r) => r.id)
                        )
                      )
                    }
                    className="px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
                  >
                    Hanya yang Ada Stok
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSkuModalBrandKeywordsRaw('');
                      setSkuModalSelectedIds(null);
                    }}
                    className="px-2.5 py-1.5 text-xs font-medium text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
                  >
                    Reset: Semua SKU Dashboard
                  </button>
                </div>
              </div>

              {booths.some((b) => b.id !== configSkuBoothObj.id && b.allowedItemIds) && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-slate-500">Salin daftar SKU dari Booth lain:</span>
                  <select
                    value={skuModalCopyBoothId}
                    onChange={(e) => setSkuModalCopyBoothId(e.target.value)}
                    className="px-2.5 py-1 bg-white border border-slate-300 rounded-lg text-xs"
                  >
                    {booths
                      .filter((b) => b.id !== configSkuBoothObj.id && b.allowedItemIds)
                      .map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} ({b.allowedItemIds?.length || 0} SKU)
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      const src = booths.find((b) => b.id === skuModalCopyBoothId);
                      if (src?.allowedItemIds) {
                        setSkuModalSelectedIds(new Set(src.allowedItemIds));
                      }
                    }}
                    className="px-2.5 py-1 font-medium text-slate-800 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200"
                  >
                    Terapkan Salinan
                  </button>
                </div>
              )}

              <div className="text-xs text-slate-600">
                Mode aktif:{' '}
                {(() => {
                  const parsedKw = normalizeBrandKeywords(skuModalBrandKeywordsRaw);
                  if (parsedKw.length > 0 && skuModalSelectedIds === null) {
                    const cnt = configSkuAllRows.filter((r) =>
                      itemMatchesBrandKeywords(r.namaBarang, parsedKw)
                    ).length;
                    return (
                      <strong className="text-emerald-800">
                        Otomatis Brand [{parsedKw.join(', ')}] ({cnt} SKU cocok saat ini)
                      </strong>
                    );
                  }
                  if (parsedKw.length > 0 && skuModalSelectedIds !== null) {
                    return (
                      <strong className="text-emerald-800">
                        Gabungan Brand [{parsedKw.join(', ')}] + {skuModalSelectedIds.size} SKU
                        dicentang
                      </strong>
                    );
                  }
                  if (skuModalSelectedIds === null) {
                    return (
                      <strong className="text-blue-800">
                        Semua SKU Dashboard ({configSkuAllRows.length} SKU ikut otomatis)
                      </strong>
                    );
                  }
                  return (
                    <strong className="text-emerald-800">
                      Katalog Khusus ({skuModalSelectedIds.size} dari {configSkuAllRows.length} SKU
                      dipilih)
                    </strong>
                  );
                })()}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto stock-scroll divide-y divide-slate-200">
              {configSkuFilteredRows.map((row) => {
                const parsedKw = normalizeBrandKeywords(skuModalBrandKeywordsRaw);
                const matchesKw = itemMatchesBrandKeywords(row.namaBarang, parsedKw);
                const isChecked =
                  skuModalSelectedIds === null
                    ? parsedKw.length > 0
                      ? matchesKw
                      : true
                    : skuModalSelectedIds.has(row.id) || matchesKw;
                return (
                  <label
                    key={row.id}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs hover:bg-slate-50 cursor-pointer select-none"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => {
                          const baseSet =
                            skuModalSelectedIds === null
                              ? new Set(
                                  (parsedKw.length > 0
                                    ? configSkuAllRows.filter((r) =>
                                        itemMatchesBrandKeywords(r.namaBarang, parsedKw)
                                      )
                                    : configSkuAllRows
                                  ).map((r) => r.id)
                                )
                              : new Set(skuModalSelectedIds);
                          if (e.target.checked) {
                            baseSet.add(row.id);
                          } else {
                            baseSet.delete(row.id);
                          }
                          setSkuModalSelectedIds(baseSet);
                        }}
                        className="w-4 h-4 rounded border-slate-300 text-slate-900"
                      />
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 truncate flex items-center gap-2">
                          <span className="truncate">{row.namaBarang}</span>
                          {matchesKw && (
                            <span className="shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200">
                              Cocok Brand
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {row.barcode || '—'} {row.plu ? `· PLU ${row.plu}` : ''}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`font-mono tabular-nums text-[11px] shrink-0 ${
                        row.sisaQty > 0 ? 'text-emerald-700 font-semibold' : 'text-slate-400'
                      }`}
                    >
                      Stok Booth: {row.sisaQty} pcs
                    </span>
                  </label>
                );
              })}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setConfigSkusBoothId(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  const cleanKw = normalizeBrandKeywords(skuModalBrandKeywordsRaw);
                  const chosenIds =
                    skuModalSelectedIds === null ? undefined : Array.from(skuModalSelectedIds);
                  const effectiveRows =
                    chosenIds === undefined && cleanKw.length === 0
                      ? []
                      : configSkuAllRows.filter(
                          (r) =>
                            (chosenIds ? skuModalSelectedIds?.has(r.id) : false) ||
                            itemMatchesBrandKeywords(r.namaBarang, cleanKw)
                        );
                  setReviewPayload({
                    title: 'Peninjauan Pengaturan Barang Booth',
                    question: 'Apakah sudah benar?',
                    subtitle:
                      'Template Booth dan HP PIC akan langsung tersinkron otomatis sehingga hanya barang ini yang muncul.',
                    confirmTone: 'slate',
                    confirmLabel: 'Ya, Sudah Benar & Terapkan',
                    metadata: [
                      {
                        label: 'Booth / Brand',
                        value: `${configSkuBoothObj.name} (${configSkuBoothObj.code})`,
                      },
                      {
                        label: 'Auto-Filter Brand',
                        value: cleanKw.length > 0 ? cleanKw.join(', ') : 'Tidak ada',
                      },
                      {
                        label: 'Mode Katalog',
                        value:
                          chosenIds === undefined && cleanKw.length === 0
                            ? `Semua SKU Dashboard (${configSkuAllRows.length})`
                            : `${effectiveRows.length} SKU Khusus${
                                cleanKw.length > 0 && chosenIds === undefined
                                  ? ' (Otomatis Brand)'
                                  : ''
                              }`,
                        emphasis: true,
                      },
                    ],
                    warnings:
                      (chosenIds !== undefined || cleanKw.length > 0) && effectiveRows.length === 0
                        ? ['Belum ada SKU yang cocok atau dicentang untuk Booth ini.']
                        : undefined,
                    items: effectiveRows.slice(0, 50).map((r) => ({
                      skuLabel: r.namaBarang,
                      codeLabel: [r.barcode, r.plu ? `PLU ${r.plu}` : ''].filter(Boolean).join(' · '),
                      qtyLabel: `${r.sisaQty} pcs`,
                    })),
                    onConfirm: () => {
                      onUpdateBoothSkus(
                        configSkuBoothObj.id,
                        chosenIds,
                        cleanKw.length > 0 ? cleanKw : undefined
                      );
                      setReviewPayload(null);
                      setConfigSkusBoothId(null);
                      setBannerMsg({
                        type: 'ok',
                        text:
                          chosenIds === undefined && cleanKw.length === 0
                            ? `Katalog ${configSkuBoothObj.name} direset mengikuti semua SKU Dashboard.`
                            : `Katalog ${configSkuBoothObj.name} diatur & disinkronkan (${effectiveRows.length} SKU${
                                cleanKw.length > 0 ? ` · Brand: ${cleanKw.join(', ')}` : ''
                              }).`,
                      });
                    },
                  });
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
              >
                <Check className="w-3.5 h-3.5" />
                Tinjau & Sinkronkan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: KOREKSI BOOTH (Khusus Developer, Admin PIC Event & PIC Storage Toko) */}
      {subTab === 'correction' && canCorrectBooth && onCorrectBoothReceipt && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-amber-50/60">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-amber-700" />
                  <h3 className="text-sm font-bold text-slate-900">
                    Koreksi Penerimaan Barang Booth
                  </h3>
                </div>
                <p className="text-xs text-slate-600">
                  Perbaiki kesalahan input qty penerimaan Booth (mis. kirim 35 namun terpencet 36)
                  sekaligus menyesuaikan angka Barang Keluar (OUT) Toko bila terhubung. Hanya dapat
                  diakses oleh <strong>Developer</strong>, <strong>Admin PIC Event</strong>, dan{' '}
                  <strong>PIC Storage Toko</strong>.
                </p>
              </div>
              <div className="relative w-full sm:w-72 shrink-0">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={correctionSearch}
                  onChange={(e) => setCorrectionSearch(e.target.value)}
                  placeholder="Cari ref, booth, nama barang, PLU..."
                  className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-300"
                />
              </div>
            </div>

            {correctionReceipts.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Belum ada catatan penerimaan Booth yang cocok untuk dikoreksi.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {correctionReceipts.slice(0, 40).map((rec) => {
                  const matchedOut = getMatchedOutboundsForReceipt(rec);
                  return (
                    <div
                      key={rec.id}
                      className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs hover:bg-slate-50/70"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-slate-900">
                            {rec.referenceNo}
                          </span>
                          <span className="font-mono text-slate-500">{rec.receivedDate}</span>
                          <span className="text-slate-400">·</span>
                          <span
                            className={`font-semibold ${
                              rec.sourceType === 'STORAGE_EVENT'
                                ? 'text-emerald-800'
                                : 'text-blue-800'
                            }`}
                          >
                            {rec.sourceName} → {resolveBoothName(rec.boothId, rec.boothName)}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-mono font-semibold text-emerald-700">
                            +{rec.totalReceivedQty} pcs
                          </span>
                          {rec.lastCorrectedAt && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-semibold">
                              Pernah dikoreksi
                            </span>
                          )}
                          {matchedOut.length > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 text-[10px] font-medium">
                              Terhubung OUT Toko
                            </span>
                          )}
                        </div>
                        <div className="text-slate-600 break-words">
                          {rec.items
                            .map((l) => `${l.namaBarang} (${l.qtyReceived} pcs)`)
                            .join(' · ')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCorrectionTargetReceipt(rec)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-950 bg-amber-100 border border-amber-300 rounded-lg hover:bg-amber-200 self-start sm:self-center shrink-0"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Koreksi Qty
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Correction Audit History */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2 bg-slate-50">
              <History className="w-4 h-4 text-slate-600" />
              <h4 className="text-xs font-bold text-slate-900">
                Riwayat Koreksi Booth ({correctionHistoryEntries.length})
              </h4>
            </div>
            {correctionHistoryEntries.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Belum ada riwayat koreksi qty pada Booth.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {correctionHistoryEntries.slice(0, 40).map(({ receipt, entry }) => {
                  const delta = entry.afterTotalQty - entry.beforeTotalQty;
                  return (
                    <div key={entry.id} className="px-5 py-3 text-xs space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-slate-900">
                          {receipt.referenceNo}
                        </span>
                        <span className="text-slate-500">
                          {resolveBoothName(receipt.boothId, receipt.boothName)}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono font-semibold text-slate-800">
                          {entry.beforeTotalQty} → {entry.afterTotalQty} pcs
                        </span>
                        <span
                          className={`font-mono font-bold ${
                            delta > 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          ({delta > 0 ? '+' : ''}
                          {delta} pcs)
                        </span>
                        {entry.syncedOriginOut && (
                          <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 text-[10px] font-medium">
                            OUT Toko disesuaikan
                          </span>
                        )}
                      </div>
                      <div className="text-slate-700">
                        {entry.changes
                          .map((c) => `${c.namaBarang}: ${c.beforeQty} → ${c.afterQty} pcs`)
                          .join(' · ')}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Alasan: <span className="text-slate-700 font-medium">{entry.reason}</span>
                        {' · '}
                        Oleh <span className="font-medium text-slate-700">{entry.correctedByName}</span>
                        {' '}({entry.correctedByRole}) ·{' '}
                        {new Date(entry.correctedAt).toLocaleString('id-ID')}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      <InputReviewModal
        review={reviewPayload}
        isSubmitting={modalSubmitting || busyBoothAction}
        onClose={() => setReviewPayload(null)}
      />

      <BoothReceiptCorrectionModal
        receipt={canCorrectBooth ? correctionTargetReceipt : null}
        boothDisplayName={
          correctionTargetReceipt
            ? resolveBoothName(correctionTargetReceipt.boothId, correctionTargetReceipt.boothName)
            : ''
        }
        matchedOutbounds={getMatchedOutboundsForReceipt(correctionTargetReceipt)}
        isSubmitting={correctionSubmitting}
        onClose={() => setCorrectionTargetReceipt(null)}
        onSubmit={async (payload) => {
          if (!onCorrectBoothReceipt) return;
          setCorrectionSubmitting(true);
          try {
            const result = await onCorrectBoothReceipt(payload);
            const actuallySyncedOut = Boolean(result && result.didSyncOriginOut);
            setCorrectionTargetReceipt(null);
            setBannerMsg({
              type: 'ok',
              text: actuallySyncedOut
                ? 'Koreksi qty Booth & penyesuaian OUT Dashboard/Toko berhasil disimpan.'
                : payload.syncOriginOut
                ? 'Koreksi qty Booth berhasil disimpan (tidak ada baris OUT Toko yang cocok untuk disesuaikan otomatis).'
                : 'Koreksi qty penerimaan Booth berhasil disimpan & tercatat di riwayat.',
            });
          } finally {
            setCorrectionSubmitting(false);
          }
        }}
      />

      <SuratJalanModal data={baDoc} onClose={() => setBaDoc(null)} />
    </div>
  );
};
