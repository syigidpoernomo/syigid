import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import QRCode from 'qrcode';
import {
  Ban,
  Boxes,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Download,
  FileSpreadsheet,
  History,
  Info,
  PackageCheck,
  Printer,
  QrCode,
  RotateCcw,
  ScanBarcode,
  Search,
  Send,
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
  CourierShipment,
  DailyOpnameLine,
  DailyOpnameSession,
  OutboundRecord,
  ShipmentReceiptLine,
  StockItem,
} from '../types/stock';
import {
  getEffectiveBoothBrandKeywords,
  lineMatchesBooth,
  type MasterProduct,
  type TransferDocument,
} from '../types/multiStorage';
import {
  StorageEventReceiptModal,
  type CatalogSkuOption,
} from './StorageEventReceiptModal';
import { InputReviewModal, type ReviewPayload } from './InputReviewModal';

interface StorageEventPanelProps {
  items: StockItem[];
  cloudProducts?: MasterProduct[];
  shipments: CourierShipment[];
  outbounds?: OutboundRecord[];
  opnameSessions?: DailyOpnameSession[];
  boothReceipts?: BoothReceiptRecord[];
  booths?: BoothProfile[];
  eventToBoothTransfers?: TransferDocument[];
  shippingEnabled?: boolean;
  canConfirmEventReceipt?: boolean;
  canSendToBooth?: boolean;
  isBoothScoped?: boolean;
  defaultPicName?: string;
  onConfirmEventReceipt: (
    shipment: CourierShipment,
    payload: {
      receivedByName: string;
      notes: string;
      items: ShipmentReceiptLine[];
    }
  ) => void;
  onConfirmDirectOutboundReceipt?: (
    outboundIds: string[],
    shipment: CourierShipment,
    payload: {
      receivedByName: string;
      notes: string;
      items: ShipmentReceiptLine[];
    }
  ) => void;
  onDispatchEventToBooth?: (payload: {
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
  }) => Promise<void> | void;
  onCancelEventToBoothTransfer?: (
    transfer: TransferDocument,
    reason: string
  ) => Promise<void> | void;
  onSaveOpnameSession?: (session: DailyOpnameSession) => void;
  onDeleteOpnameSession?: (sessionId: string) => void;
  onOpenStorageToko?: () => void;
  onOpenStorageBooth?: (boothId?: string) => void;
  onOpenTransporter?: () => void;
  onOpenOutbound?: () => void;
}

type EventSubTab = 'overview' | 'send-to-booth' | 'daily-opname' | 'history';
type EventFilterMode = 'all' | 'has_stock' | 'in_transit' | 'empty';
type OpnameFilterMode = 'all' | 'has_stock' | 'counted' | 'uncounted';
type SendTransferFilter = 'ALL' | 'IN_TRANSIT' | 'COMPLETED' | 'CANCELLED';

interface EventSkuRow extends CatalogSkuOption {
  inTransitQty: number;
  inTransitToBoothQty: number;
  receivedQty: number;
  distributedToBoothQty: number;
  sisaQty: number;
  usedQty: number;
  lastReceivedAt?: string;
  lastReceivedBy?: string;
  lastOpnameDate?: string;
  lastOpnameBy?: string;
  lastOpnameFisik?: number;
}

const EVENT_SHIFT_OPTIONS = ['Pagi / Buka', 'Siang', 'Malam / Tutup'] as const;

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
  const day = Number(m[3]);
  const monthIdx = Number(m[2]) - 1;
  return `${day} ${SHORT_MONTHS_ID[monthIdx] || m[2]}`;
}

function normKey(v?: string): string {
  return (v || '').trim().toUpperCase();
}

export const StorageEventPanel: React.FC<StorageEventPanelProps> = ({
  items,
  cloudProducts = [],
  shipments,
  outbounds = [],
  opnameSessions = [],
  boothReceipts = [],
  booths = [],
  eventToBoothTransfers = [],
  shippingEnabled = true,
  canConfirmEventReceipt = true,
  canSendToBooth = true,
  isBoothScoped = false,
  defaultPicName = '',
  onConfirmEventReceipt,
  onConfirmDirectOutboundReceipt,
  onDispatchEventToBooth,
  onCancelEventToBoothTransfer,
  onSaveOpnameSession,
  onDeleteOpnameSession,
  onOpenStorageToko,
  onOpenStorageBooth,
  onOpenTransporter,
  onOpenOutbound,
}) => {
  const todayIso = new Date().toISOString().slice(0, 10);
  const [showHistoryDateCols, setShowHistoryDateCols] = useState(true);

  const [activeSubTab, setActiveSubTab] = useState<EventSubTab>('overview');
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<EventFilterMode>('all');
  const [receiptTargetShipment, setReceiptTargetShipment] = useState<CourierShipment | null>(null);
  const [pendingDirectOutboundIdsTarget, setPendingDirectOutboundIdsTarget] = useState<
    string[] | null
  >(null);
  const [showReceiptHistory, setShowReceiptHistory] = useState(false);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [selectedEventDocKeys, setSelectedEventDocKeys] = useState<Set<string>>(() => new Set());
  const [bulkEventPicName, setBulkEventPicName] = useState<string>(defaultPicName || '');

  // Send to Booth ("Kirim ke Booth") & per-Booth Storage Event scoping (Opsi 2)
  const activeBooths = useMemo(() => booths.filter((b) => b.isActive), [booths]);
  const [activeEventBoothId, setActiveEventBoothId] = useState<string>('ALL');
  const [sendTargetBoothId, setSendTargetBoothId] = useState<string>(() => activeBooths[0]?.id || '');
  const [sendDeliveryMode, setSendDeliveryMode] = useState<'INTERNAL' | 'TRANSPORTER'>('INTERNAL');
  const [sendPicName, setSendPicName] = useState(defaultPicName || '');
  const [sendDate, setSendDate] = useState(todayIso);
  const [sendCourierName, setSendCourierName] = useState('');
  const [sendVehicleLabel, setSendVehicleLabel] = useState('');
  const [sendNotes, setSendNotes] = useState('');
  const [sendQtyMap, setSendQtyMap] = useState<Record<string, string>>({});
  const [sendItemNoteMap, setSendItemNoteMap] = useState<Record<string, string>>({});
  const [sendSearch, setSendSearch] = useState('');
  const [sendOnlyAvailable, setSendOnlyAvailable] = useState(true);
  const [sendOnlySelected, setSendOnlySelected] = useState(false);
  const [sendScanInput, setSendScanInput] = useState('');
  const [sendScanFeedback, setSendScanFeedback] = useState<{
    type: 'ok' | 'err';
    message: string;
  } | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sendSubmitting, setSendSubmitting] = useState(false);
  const [sendTransferFilter, setSendTransferFilter] = useState<SendTransferFilter>('ALL');
  const [cancelTargetTransferId, setCancelTargetTransferId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancellingTransferId, setCancellingTransferId] = useState<string | null>(null);
  const [proofTransfer, setProofTransfer] = useState<TransferDocument | null>(null);
  const [proofQrDataUrl, setProofQrDataUrl] = useState<string>('');
  const [sendFilterByBoothCatalog, setSendFilterByBoothCatalog] = useState<boolean>(true);
  const [reviewPayload, setReviewPayload] = useState<ReviewPayload | null>(null);

  // Storage Event Daily Stock Opname Draft State
  const [opnameDate, setOpnameDate] = useState(todayIso);
  const [shiftLabel, setShiftLabel] = useState<string>(EVENT_SHIFT_OPTIONS[2]);
  const [countedBy, setCountedBy] = useState(defaultPicName || '');
  const [sessionNotes, setSessionNotes] = useState('');
  const [fisikMap, setFisikMap] = useState<Record<string, string>>({});
  const [noteMap, setNoteMap] = useState<Record<string, string>>({});
  const [opnameSearch, setOpnameSearch] = useState('');
  const [opnameFilter, setOpnameFilter] = useState<OpnameFilterMode>('all');
  const [scanInput, setScanInput] = useState('');
  const [scanMode, setScanMode] = useState<'increment' | 'focus'>('increment');
  const [scanStepInput, setScanStepInput] = useState('1');
  const [lastHighlightedId, setLastHighlightedId] = useState<string | null>(null);
  const [lastScanUndo, setLastScanUndo] = useState<{
    itemId: string;
    prevRaw: string | undefined;
    namaBarang: string;
  } | null>(null);
  const [scanFeedback, setScanFeedback] = useState<{ type: 'ok' | 'err'; message: string } | null>(
    null
  );
  const [opnameError, setOpnameError] = useState<string | null>(null);
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);
  const [historySearch, setHistorySearch] = useState('');

  const scanInputRef = useRef<HTMLInputElement | null>(null);
  const sendScanInputRef = useRef<HTMLInputElement | null>(null);
  const fisikInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const rowRefs = useRef<Record<string, HTMLTableRowElement | null>>({});

  useEffect(() => {
    if (!countedBy && defaultPicName) {
      setCountedBy(defaultPicName);
    }
    if (!sendPicName && defaultPicName) {
      setSendPicName(defaultPicName);
    }
  }, [defaultPicName, countedBy, sendPicName]);

  useEffect(() => {
    if (isBoothScoped && activeBooths.length === 1) {
      if (activeEventBoothId !== activeBooths[0].id) {
        setActiveEventBoothId(activeBooths[0].id);
      }
      return;
    }
    if (activeEventBoothId !== 'ALL' && !activeBooths.some((b) => b.id === activeEventBoothId)) {
      setActiveEventBoothId(isBoothScoped && activeBooths.length > 0 ? activeBooths[0].id : 'ALL');
    }
  }, [activeBooths, activeEventBoothId, isBoothScoped]);

  const scopedBoothIdSet = useMemo(
    () => (isBoothScoped ? new Set(activeBooths.map((b) => b.id)) : null),
    [isBoothScoped, activeBooths]
  );

  const selectedEventBooth = useMemo(
    () =>
      activeEventBoothId !== 'ALL'
        ? activeBooths.find((b) => b.id === activeEventBoothId) || null
        : null,
    [activeBooths, activeEventBoothId]
  );

  const activeEventBoothAllowedSet = useMemo(
    () => (selectedEventBooth?.allowedItemIds ? new Set(selectedEventBooth.allowedItemIds) : null),
    [selectedEventBooth]
  );

  useEffect(() => {
    if (selectedEventBooth) {
      setSendTargetBoothId(selectedEventBooth.id);
    } else if (activeBooths.length > 0 && !activeBooths.some((b) => b.id === sendTargetBoothId)) {
      setSendTargetBoothId(activeBooths[0].id);
    }
  }, [activeBooths, sendTargetBoothId, selectedEventBooth]);

  useEffect(() => {
    if (!shippingEnabled && sendDeliveryMode === 'TRANSPORTER') {
      setSendDeliveryMode('INTERNAL');
    }
  }, [shippingEnabled, sendDeliveryMode]);

  useEffect(() => {
    if (!proofTransfer) {
      setProofQrDataUrl('');
      return;
    }
    const payload = proofTransfer.linkedShipmentResi || proofTransfer.docNumber;
    let cancelled = false;
    void QRCode.toDataURL(payload, { width: 220, margin: 1 })
      .then((url) => {
        if (!cancelled) setProofQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setProofQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [proofTransfer]);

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

  const scopedCatalogOptions = useMemo<CatalogSkuOption[]>(() => {
    if (!activeEventBoothAllowedSet) return catalogOptions;
    return catalogOptions.filter((c) => activeEventBoothAllowedSet.has(c.id));
  }, [catalogOptions, activeEventBoothAllowedSet]);

  // Filter shipments destined for Storage Event (and scoped to activeEventBooth using smart brand/Booth isolation)
  const eventShipments = useMemo(() => {
    const base = shipments.filter((s) => {
      if ((s.destinationStorage || 'STORAGE_EVENT') !== 'STORAGE_EVENT') return false;
      if (scopedBoothIdSet && s.targetBoothId && !scopedBoothIdSet.has(s.targetBoothId)) {
        return false;
      }
      return true;
    });
    if (!selectedEventBooth) return base;
    return base.filter((s) => {
      if (s.targetBoothId) return s.targetBoothId === selectedEventBooth.id;
      const summary = s.itemsSummary || [];
      if (summary.length > 0) {
        return summary.some((it) => lineMatchesBooth(selectedEventBooth, activeBooths, it, null));
      }
      const receiptItems = s.eventReceipt?.items || [];
      if (receiptItems.length > 0) {
        return receiptItems.some((it) =>
          lineMatchesBooth(selectedEventBooth, activeBooths, it, null)
        );
      }
      const boothNameLower = selectedEventBooth.name.trim().toLowerCase();
      const destLower = (s.destination?.name || '').toLowerCase();
      return Boolean(boothNameLower && destLower.includes(boothNameLower));
    });
  }, [shipments, selectedEventBooth, activeBooths, scopedBoothIdSet]);

  // Direct Storage Toko -> Storage Event outbounds that don't have a linked shipment yet
  // (e.g. recorded without Transporter or while Menu Pengiriman is turned off)
  const pendingDirectOutbounds = useMemo(() => {
    const linkedOutboundIds = new Set<string>();
    for (const s of shipments) {
      for (const oid of s.outboundIds || []) {
        linkedOutboundIds.add(oid);
      }
    }
    const base = outbounds.filter((o) => {
      if (
        o.shipmentId ||
        linkedOutboundIds.has(o.id) ||
        o.bypassToBooth ||
        o.eventReceivedAt ||
        o.referenceNo.startsWith('SLS-') ||
        o.destinationStorage === 'LAINNYA'
      ) {
        return false;
      }
      if (scopedBoothIdSet && o.targetBoothId && !scopedBoothIdSet.has(o.targetBoothId)) {
        return false;
      }
      return true;
    });
    if (!selectedEventBooth) return base;
    return base.filter((o) => {
      if (o.targetBoothId) return o.targetBoothId === selectedEventBooth.id;
      return lineMatchesBooth(selectedEventBooth, activeBooths, o, null);
    });
  }, [outbounds, shipments, selectedEventBooth, activeBooths, scopedBoothIdSet]);

  const openReceiptForDirectOutbounds = (records: OutboundRecord[]) => {
    if (records.length === 0) return;
    const nowIso = records[0]?.createdAt || new Date().toISOString();
    const resiLabel =
      records.length === 1
        ? records[0].referenceNo
        : `TOKO-${nowIso.slice(2, 10).replace(/-/g, '')}-${records.length}ITEM`;

    // Aggregate same itemId into clean summary lines
    const grouped = new Map<
      string,
      { itemId: string; plu: string; namaBarang: string; qty: number }
    >();
    for (const r of records) {
      const prev = grouped.get(r.itemId);
      if (prev) {
        prev.qty += Math.max(0, Math.round(r.qty));
      } else {
        grouped.set(r.itemId, {
          itemId: r.itemId,
          plu: r.plu || '',
          namaBarang: r.namaBarang,
          qty: Math.max(0, Math.round(r.qty)),
        });
      }
    }

    const syntheticShipment: CourierShipment = {
      id: `direct-out-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      resi: resiLabel,
      courierName: 'Storage Toko (Langsung)',
      courierPhone: '-',
      vehicleLabel: 'Tanpa Menu Pengiriman',
      status: 'TIBA_TUJUAN',
      destinationStorage: 'STORAGE_EVENT',
      createdAt: nowIso,
      outboundIds: records.map((r) => r.id),
      itemsSummary: Array.from(grouped.values()),
      origin: { name: 'Storage Toko', address: 'Gudang Storage Toko', lat: 0, lng: 0 },
      destination: {
        name: selectedEventBooth
          ? `Storage Event · ${selectedEventBooth.name}`
          : records.length === 1
          ? records[0].recipient || 'Storage Event'
          : 'Storage Event',
        address: selectedEventBooth
          ? `Gudang Storage Event untuk ${selectedEventBooth.name}`
          : 'Gudang Storage Event',
        lat: 0,
        lng: 0,
      },
      progressPercent: 90,
      trackingMode: 'IDLE',
      eventStockCredited: false,
      logs: [
        {
          id: `log-direct-${Date.now()}`,
          timestamp: nowIso,
          status: 'TIBA_TUJUAN',
          message: `Barang keluar dari Storage Toko (${records.length} transaksi) menunggu konfirmasi diterima PIC Storage Event`,
        },
      ],
    };

    setPendingDirectOutboundIdsTarget(records.map((r) => r.id));
    setReceiptTargetShipment(syntheticShipment);
  };

  // Incoming queue: TIBA_TUJUAN (Menunggu Diterima PIC) prioritized at top, then DALAM_PERJALANAN, then DISIAPKAN
  const incomingShipments = useMemo(() => {
    const rank: Record<CourierShipment['status'], number> = {
      TIBA_TUJUAN: 0,
      DALAM_PERJALANAN: 1,
      DISIAPKAN: 2,
      SELESAI: 3,
    };
    return eventShipments
      .filter((s) => s.status !== 'SELESAI')
      .sort((a, b) => {
        const diff = (rank[a.status] ?? 9) - (rank[b.status] ?? 9);
        if (diff !== 0) return diff;
        return (b.createdAt || '').localeCompare(a.createdAt || '');
      });
  }, [eventShipments]);

  const completedReceipts = useMemo(() => {
    return eventShipments
      .filter((s) => s.status === 'SELESAI' && s.eventStockCredited && s.eventReceipt)
      .sort((a, b) =>
        (b.eventReceipt?.receivedAt || b.createdAt).localeCompare(
          a.eventReceipt?.receivedAt || a.createdAt
        )
      );
  }, [eventShipments]);

  // Sort Storage Event daily opname sessions newest-first (scoped by Booth when selected)
  const sortedOpnames = useMemo(() => {
    const base = selectedEventBooth
      ? opnameSessions.filter((s) => s.boothId === selectedEventBooth.id)
      : scopedBoothIdSet
      ? opnameSessions.filter((s) => !s.boothId || scopedBoothIdSet.has(s.boothId))
      : opnameSessions;
    return [...base].sort((a, b) => {
      const dateDiff = (b.opnameDate || '').localeCompare(a.opnameDate || '');
      if (dateDiff !== 0) return dateDiff;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
  }, [opnameSessions, selectedEventBooth, scopedBoothIdSet]);

  // Receipts distributed from Storage Event into Storage Booth (scoped by Booth when selected)
  const eventToBoothReceipts = useMemo(
    () =>
      boothReceipts.filter(
        (r) =>
          r.sourceType === 'STORAGE_EVENT' &&
          (!selectedEventBooth
            ? !scopedBoothIdSet || scopedBoothIdSet.has(r.boothId)
            : r.boothId === selectedEventBooth.id)
      ),
    [boothReceipts, selectedEventBooth, scopedBoothIdSet]
  );

  // Event -> Booth transfers scoped to the selected Booth when filtering Storage Event per Booth
  const scopedEventToBoothTransfers = useMemo(
    () =>
      selectedEventBooth
        ? eventToBoothTransfers.filter((t) => t.toLocationId === selectedEventBooth.id)
        : scopedBoothIdSet
        ? eventToBoothTransfers.filter((t) => scopedBoothIdSet.has(t.toLocationId))
        : eventToBoothTransfers,
    [eventToBoothTransfers, selectedEventBooth, scopedBoothIdSet]
  );

  // Distinct opname dates sorted ascending (oldest -> newest) for multi-date daily report columns
  const opnameDates = useMemo(() => {
    const set = new Set<string>();
    for (const s of sortedOpnames) {
      if (s.opnameDate) set.add(s.opnameDate);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [sortedOpnames]);

  const pastOpnameDates = useMemo(
    () => opnameDates.filter((d) => d !== opnameDate),
    [opnameDates, opnameDate]
  );

  // Build lookup indexes & compute Storage Event stock + per-date opname lookup:
  // - receivedQty: cumulative confirmed receipts from Storage Toko / Transporter
  // - distributedToBoothQty: cumulative confirmed receipts handed over from Storage Event to Booth
  // - inTransitToBoothQty: qty currently dispatched to Booths waiting Booth confirmation (locked so it can't be double-sent)
  // - sisaQty: available stock in Storage Event
  // - usedQty: max(0, receivedQty - sisaQty)
  const { skuRows, fisikByDateByRowId } = useMemo(() => {
    const rows: EventSkuRow[] = [];

    const catalogById = new Map<string, CatalogSkuOption>();
    const catalogByPlu = new Map<string, CatalogSkuOption>();
    const catalogByBarcode = new Map<string, CatalogSkuOption>();
    const catalogByName = new Map<string, CatalogSkuOption>();
    for (const c of scopedCatalogOptions) {
      catalogById.set(c.id, c);
      if (normKey(c.plu)) catalogByPlu.set(normKey(c.plu), c);
      if (normKey(c.barcode)) catalogByBarcode.set(normKey(c.barcode), c);
      if (normKey(c.namaBarang)) catalogByName.set(normKey(c.namaBarang), c);
    }

    const byId = new Map<string, EventSkuRow>();
    const byPlu = new Map<string, EventSkuRow>();
    const byBarcode = new Map<string, EventSkuRow>();
    const byName = new Map<string, EventSkuRow>();

    const registerRow = (r: EventSkuRow) => {
      byId.set(r.id, r);
      if (normKey(r.plu)) byPlu.set(normKey(r.plu), r);
      if (normKey(r.barcode)) byBarcode.set(normKey(r.barcode), r);
      if (normKey(r.namaBarang)) byName.set(normKey(r.namaBarang), r);
    };

    const resolveOrCreateRow = (
      line: {
        itemId?: string;
        barcode?: string;
        plu?: string;
        namaBarang?: string;
      },
      allowCreate = true
    ): EventSkuRow | undefined => {
      if (line.itemId && byId.has(line.itemId)) return byId.get(line.itemId);
      if (normKey(line.plu) && byPlu.has(normKey(line.plu))) return byPlu.get(normKey(line.plu));
      if (normKey(line.barcode) && byBarcode.has(normKey(line.barcode))) {
        return byBarcode.get(normKey(line.barcode));
      }
      if (normKey(line.namaBarang) && byName.has(normKey(line.namaBarang))) {
        return byName.get(normKey(line.namaBarang));
      }
      if (!allowCreate) return undefined;

      const catalogMatch =
        (line.itemId && catalogById.get(line.itemId)) ||
        (normKey(line.plu) ? catalogByPlu.get(normKey(line.plu)) : undefined) ||
        (normKey(line.barcode) ? catalogByBarcode.get(normKey(line.barcode)) : undefined) ||
        (normKey(line.namaBarang) ? catalogByName.get(normKey(line.namaBarang)) : undefined);

      // Strict per-Booth brand isolation so mixed shipments/receipts never leak Wardah into Emina or vice versa
      if (selectedEventBooth) {
        const effectiveName = catalogMatch?.namaBarang || line.namaBarang || '';
        const effectiveId = catalogMatch?.id || line.itemId || '';
        if (
          !lineMatchesBooth(
            selectedEventBooth,
            activeBooths,
            {
              itemId: effectiveId,
              namaBarang: effectiveName,
              barcode: catalogMatch?.barcode || line.barcode,
              plu: catalogMatch?.plu || line.plu,
            },
            null
          )
        ) {
          return undefined;
        }
      }

      const rowId =
        catalogMatch?.id ||
        line.itemId ||
        (normKey(line.plu) ? `plu-${normKey(line.plu)}` : '') ||
        (normKey(line.barcode) ? `bc-${normKey(line.barcode)}` : '') ||
        (normKey(line.namaBarang) ? `nm-${normKey(line.namaBarang)}` : '');
      if (!rowId) return undefined;

      const newRow: EventSkuRow = {
        id: rowId,
        barcode: catalogMatch?.barcode || line.barcode || '',
        plu: catalogMatch?.plu || line.plu || '',
        namaBarang: catalogMatch?.namaBarang || line.namaBarang || 'Item Tanpa Nama',
        inTransitQty: 0,
        inTransitToBoothQty: 0,
        receivedQty: 0,
        distributedToBoothQty: 0,
        sisaQty: 0,
        usedQty: 0,
      };
      rows.push(newRow);
      registerRow(newRow);
      return newRow;
    };

    const latestOpnameByRowId = new Map<
      string,
      {
        fisik: number;
        createdAt: string;
        opnameDate: string;
        countedBy: string;
      }
    >();
    const dateMap = new Map<string, Record<string, number>>();

    for (const session of sortedOpnames) {
      for (const line of session.lines || []) {
        const target = resolveOrCreateRow(line, true);
        if (!target) continue;
        const fisikVal = Math.max(0, Math.round(Number(line.fisik) || 0));
        if (!latestOpnameByRowId.has(target.id)) {
          latestOpnameByRowId.set(target.id, {
            fisik: fisikVal,
            createdAt: session.createdAt,
            opnameDate: session.opnameDate,
            countedBy: session.countedBy,
          });
        }
        if (session.opnameDate) {
          const perRow = dateMap.get(target.id) || {};
          if (perRow[session.opnameDate] === undefined) {
            perRow[session.opnameDate] = fisikVal;
            dateMap.set(target.id, perRow);
          }
        }
      }
    }

    const postOpnameReceipts = new Map<string, number>();
    const postOpnameDistributed = new Map<string, number>();
    const postOpnameTransitToBooth = new Map<string, number>();

    // 1. Incoming in-transit qty from non-SELESAI Storage Event shipments & pending direct Storage Toko outbounds
    for (const s of incomingShipments) {
      for (const item of s.itemsSummary || []) {
        const qty = Math.max(0, Math.round(Number(item.qty) || 0));
        if (qty <= 0) continue;
        const target = resolveOrCreateRow(item, true);
        if (target) {
          target.inTransitQty += qty;
        }
      }
    }
    if (!shippingEnabled || pendingDirectOutbounds.length > 0) {
      for (const o of pendingDirectOutbounds) {
        const qty = Math.max(0, Math.round(Number(o.qty) || 0));
        if (qty <= 0) continue;
        const target = resolveOrCreateRow(o, true);
        if (target) {
          target.inTransitQty += qty;
        }
      }
    }

    // 2. Confirmed received qty from SELESAI Storage Event receipts
    for (const s of completedReceipts) {
      const receipt = s.eventReceipt;
      if (!receipt) continue;
      for (const line of receipt.items || []) {
        const qty = Math.max(0, Math.round(Number(line.qtyReceived) || 0));
        if (qty <= 0) continue;
        const target = resolveOrCreateRow(line, true);
        if (target) {
          target.receivedQty += qty;
          if (!target.lastReceivedAt || receipt.receivedAt > target.lastReceivedAt) {
            target.lastReceivedAt = receipt.receivedAt;
            target.lastReceivedBy = receipt.receivedByName;
          }
          const latestOp = latestOpnameByRowId.get(target.id);
          if (latestOp && receipt.receivedAt > latestOp.createdAt) {
            postOpnameReceipts.set(
              target.id,
              (postOpnameReceipts.get(target.id) || 0) + qty
            );
          }
        }
      }
    }

    // 2b. Deduct goods received by Booths directly or via transfer from Storage Event
    for (const br of eventToBoothReceipts) {
      const deductionTs = br.dispatchedAt || br.receivedAt;
      for (const line of br.items || []) {
        const qty = Math.max(0, Math.round(Number(line.qtyReceived) || 0));
        if (qty <= 0) continue;
        const target = resolveOrCreateRow(line, true);
        if (target) {
          target.distributedToBoothQty += qty;
          const latestOp = latestOpnameByRowId.get(target.id);
          if (latestOp && deductionTs > latestOp.createdAt) {
            postOpnameDistributed.set(
              target.id,
              (postOpnameDistributed.get(target.id) || 0) + qty
            );
          }
        }
      }
    }

    // 2c. Reserve IN_TRANSIT Event -> Booth dispatches to prevent double-sending before Booth confirmation
    for (const trf of scopedEventToBoothTransfers) {
      if (
        trf.flowType !== 'EVENT_TO_BOOTH' ||
        (trf.status !== 'IN_TRANSIT' && trf.status !== 'PARTIAL_RECEIVED')
      ) {
        continue;
      }
      const dispatchTs = trf.dispatchProof?.dispatchedAt || trf.createdAt || '';
      for (const line of trf.items || []) {
        const remaining = Math.max(
          0,
          Math.round((Number(line.qtySent) || 0) - (Number(line.qtyReceived) || 0))
        );
        if (remaining <= 0) continue;
        const target = resolveOrCreateRow(
          {
            itemId: line.productId,
            barcode: line.barcode,
            plu: line.plu,
            namaBarang: line.namaBarang,
          },
          true
        );
        if (target) {
          target.inTransitToBoothQty += remaining;
          const latestOp = latestOpnameByRowId.get(target.id);
          if (latestOp && dispatchTs > latestOp.createdAt) {
            postOpnameTransitToBooth.set(
              target.id,
              (postOpnameTransitToBooth.get(target.id) || 0) + remaining
            );
          }
        }
      }
    }

    // 3. Finalize sisaQty and usedQty per row
    for (const row of rows) {
      const latestOp = latestOpnameByRowId.get(row.id);
      if (latestOp) {
        const after = postOpnameReceipts.get(row.id) || 0;
        const distAfter = postOpnameDistributed.get(row.id) || 0;
        const transitAfter = postOpnameTransitToBooth.get(row.id) || 0;
        row.sisaQty = Math.max(0, latestOp.fisik + after - distAfter - transitAfter);
        row.usedQty = Math.max(0, row.receivedQty - row.sisaQty);
        row.lastOpnameDate = latestOp.opnameDate;
        row.lastOpnameBy = latestOp.countedBy;
        row.lastOpnameFisik = latestOp.fisik;
      } else {
        row.sisaQty = Math.max(
          0,
          row.receivedQty - row.distributedToBoothQty - row.inTransitToBoothQty
        );
        row.usedQty = Math.max(0, row.receivedQty - row.sisaQty);
      }
    }

    rows.sort((a, b) =>
      (a.namaBarang || '')
        .trim()
        .localeCompare((b.namaBarang || '').trim(), 'id-ID', {
          sensitivity: 'base',
          numeric: true,
        })
    );

    return { skuRows: rows, fisikByDateByRowId: dateMap };
  }, [
    scopedCatalogOptions,
    selectedEventBooth,
    activeBooths,
    incomingShipments,
    pendingDirectOutbounds,
    shippingEnabled,
    completedReceipts,
    eventToBoothReceipts,
    scopedEventToBoothTransfers,
    sortedOpnames,
  ]);

  const allPendingEventDocKeys = useMemo(() => {
    const keys: string[] = [];
    for (const s of incomingShipments) keys.push(`shp:${s.id}`);
    for (const o of pendingDirectOutbounds) keys.push(`out:${o.id}`);
    return keys;
  }, [incomingShipments, pendingDirectOutbounds]);

  useEffect(() => {
    setSelectedEventDocKeys((prev) => {
      if (prev.size === 0) return prev;
      const valid = new Set(allPendingEventDocKeys);
      let changed = false;
      const next = new Set<string>();
      for (const k of prev) {
        if (valid.has(k)) next.add(k);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [allPendingEventDocKeys]);

  const selectedEventShipments = useMemo(
    () => incomingShipments.filter((s) => selectedEventDocKeys.has(`shp:${s.id}`)),
    [incomingShipments, selectedEventDocKeys]
  );

  const selectedEventDirectOutbounds = useMemo(
    () => pendingDirectOutbounds.filter((o) => selectedEventDocKeys.has(`out:${o.id}`)),
    [pendingDirectOutbounds, selectedEventDocKeys]
  );

  const selectedEventDocCount =
    selectedEventShipments.length + selectedEventDirectOutbounds.length;

  const toggleEventDocSelection = (key: string) => {
    setSelectedEventDocKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleAllEventDocs = () => {
    if (selectedEventDocCount === allPendingEventDocKeys.length && allPendingEventDocKeys.length > 0) {
      setSelectedEventDocKeys(new Set());
    } else {
      setSelectedEventDocKeys(new Set(allPendingEventDocKeys));
    }
  };

  const buildDirectSyntheticShipment = (rec: OutboundRecord): CourierShipment => {
    const nowIso = rec.createdAt || new Date().toISOString();
    return {
      id: `direct-out-${rec.id}-${Date.now()}`,
      resi: rec.referenceNo,
      courierName: 'Storage Toko (Langsung)',
      courierPhone: '-',
      vehicleLabel: 'Tanpa Menu Pengiriman',
      status: 'TIBA_TUJUAN',
      destinationStorage: 'STORAGE_EVENT',
      targetBoothId: rec.targetBoothId,
      createdAt: nowIso,
      outboundIds: [rec.id],
      itemsSummary: [
        {
          itemId: rec.itemId,
          plu: rec.plu || '',
          namaBarang: rec.namaBarang,
          qty: Math.max(0, Math.round(rec.qty)),
        },
      ],
      origin: { name: 'Storage Toko', address: 'Gudang Storage Toko', lat: 0, lng: 0 },
      destination: {
        name: selectedEventBooth
          ? `Storage Event · ${selectedEventBooth.name}`
          : rec.recipient || 'Storage Event',
        address: selectedEventBooth
          ? `Gudang Storage Event untuk ${selectedEventBooth.name}`
          : 'Gudang Storage Event',
        lat: 0,
        lng: 0,
      },
      progressPercent: 90,
      trackingMode: 'IDLE',
      eventStockCredited: false,
      logs: [
        {
          id: `log-direct-${rec.id}-${Date.now()}`,
          timestamp: nowIso,
          status: 'TIBA_TUJUAN',
          message: `Barang keluar dari Storage Toko (${rec.referenceNo}) menunggu konfirmasi diterima PIC Storage Event`,
        },
      ],
    };
  };

  const handleBulkConfirmEventDocs = () => {
    if (selectedEventDocCount === 0) return;
    const picName = bulkEventPicName.trim() || defaultPicName.trim() || 'PIC Storage Event';
    const docItems: Array<{
      skuLabel: string;
      codeLabel?: string;
      qtyLabel: string;
      extraLabel?: string;
    }> = [];

    for (const s of selectedEventShipments) {
      const totalPcs = (s.itemsSummary || []).reduce((sum, it) => sum + Math.max(0, Math.round(it.qty || 0)), 0);
      docItems.push({
        skuLabel: `Resi ${s.resi}`,
        codeLabel: s.destination?.name || 'Storage Event',
        qtyLabel: `${totalPcs.toLocaleString('id-ID')} pcs`,
        extraLabel: `${(s.itemsSummary || []).length} SKU · dokumen terpisah`,
      });
    }
    for (const rec of selectedEventDirectOutbounds) {
      docItems.push({
        skuLabel: `Ref ${rec.referenceNo} · ${rec.namaBarang}`,
        codeLabel: rec.barcode || rec.plu || '',
        qtyLabel: `${Math.max(0, Math.round(rec.qty)).toLocaleString('id-ID')} pcs`,
        extraLabel: 'Langsung Storage Toko · dokumen terpisah',
      });
    }

    setReviewPayload({
      title: 'Konfirmasi Serentak Barang Masuk',
      question: `Konfirmasi terima ${selectedEventDocCount} dokumen sekaligus?`,
      subtitle:
        'Setiap dokumen tetap disimpan terpisah sesuai nomor resi/referensi aslinya dengan jumlah sesuai surat jalan.',
      confirmTone: 'emerald',
      confirmLabel: `Ya, Konfirmasi ${selectedEventDocCount} Dokumen`,
      metadata: [
        { label: 'PIC Penerima', value: picName },
        { label: 'Jumlah Dokumen', value: `${selectedEventDocCount} dokumen` },
        {
          label: 'Mode',
          value: 'Serentak (masing-masing dokumen terpisah)',
        },
      ],
      items: docItems,
      onConfirm: () => {
        for (const s of selectedEventShipments) {
          const lines: ShipmentReceiptLine[] = (s.itemsSummary || []).map((it) => ({
            itemId: it.itemId,
            barcode: '',
            plu: it.plu || '',
            namaBarang: it.namaBarang,
            qtySent: Math.max(0, Math.round(it.qty || 0)),
            qtyReceived: Math.max(0, Math.round(it.qty || 0)),
          }));
          onConfirmEventReceipt(s, {
            receivedByName: picName,
            notes: 'Konfirmasi serentak (sesuai surat jalan)',
            items: lines,
          });
        }

        if (onConfirmDirectOutboundReceipt) {
          for (const rec of selectedEventDirectOutbounds) {
            const synthetic = buildDirectSyntheticShipment(rec);
            onConfirmDirectOutboundReceipt([rec.id], synthetic, {
              receivedByName: picName,
              notes: 'Konfirmasi serentak (sesuai dokumen Storage Toko)',
              items: [
                {
                  itemId: rec.itemId,
                  barcode: rec.barcode || '',
                  plu: rec.plu || '',
                  namaBarang: rec.namaBarang,
                  qtySent: Math.max(0, Math.round(rec.qty)),
                  qtyReceived: Math.max(0, Math.round(rec.qty)),
                },
              ],
            });
          }
        }

        const confirmedCount = selectedEventDocCount;
        setSelectedEventDocKeys(new Set());
        setReviewPayload(null);
        setBannerSuccess(
          `${confirmedCount} dokumen berhasil dikonfirmasi serentak oleh ${picName}. Masing-masing dokumen tetap tersimpan terpisah.`
        );
      },
    });
  };

  const activeEventToBoothTransfers = useMemo(
    () =>
      scopedEventToBoothTransfers.filter(
        (t) =>
          t.flowType === 'EVENT_TO_BOOTH' &&
          (t.status === 'IN_TRANSIT' || t.status === 'PARTIAL_RECEIVED')
      ),
    [scopedEventToBoothTransfers]
  );

  const filteredEventToBoothTransfers = useMemo(() => {
    const list = scopedEventToBoothTransfers
      .filter((t) => t.flowType === 'EVENT_TO_BOOTH')
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    if (sendTransferFilter === 'ALL') return list;
    if (sendTransferFilter === 'IN_TRANSIT') {
      return list.filter((t) => t.status === 'IN_TRANSIT' || t.status === 'PARTIAL_RECEIVED');
    }
    if (sendTransferFilter === 'COMPLETED') {
      return list.filter(
        (t) => t.status === 'COMPLETED' || t.status === 'RECEIVED_WITH_DISCREPANCY'
      );
    }
    return list.filter((t) => t.status === 'CANCELLED');
  }, [scopedEventToBoothTransfers, sendTransferFilter]);

  const sendTargetBoothObj = useMemo(
    () => activeBooths.find((b) => b.id === sendTargetBoothId) || null,
    [activeBooths, sendTargetBoothId]
  );

  const sendBoothAllowedSet = useMemo(
    () => (sendTargetBoothObj?.allowedItemIds ? new Set(sendTargetBoothObj.allowedItemIds) : null),
    [sendTargetBoothObj]
  );

  const sendFilteredRows = useMemo(() => {
    const q = sendSearch.trim().toLowerCase();
    return skuRows.filter((row) => {
      const qtyDraft = Math.max(0, Math.round(Number(sendQtyMap[row.id] || 0) || 0));
      if (sendFilterByBoothCatalog && sendBoothAllowedSet && !sendBoothAllowedSet.has(row.id) && qtyDraft <= 0) {
        return false;
      }
      if (sendOnlySelected && qtyDraft <= 0) return false;
      if (sendOnlyAvailable && row.sisaQty <= 0 && qtyDraft <= 0) return false;
      if (!q) return true;
      return (
        row.barcode.toLowerCase().includes(q) ||
        row.plu.toLowerCase().includes(q) ||
        row.namaBarang.toLowerCase().includes(q)
      );
    });
  }, [
    skuRows,
    sendSearch,
    sendOnlyAvailable,
    sendOnlySelected,
    sendQtyMap,
    sendFilterByBoothCatalog,
    sendBoothAllowedSet,
  ]);

  const sendDraftSummary = useMemo(() => {
    let skuCount = 0;
    let totalQty = 0;
    let hasOverLimit = false;
    for (const row of skuRows) {
      const qty = Math.max(0, Math.round(Number(sendQtyMap[row.id] || 0) || 0));
      if (qty > 0) {
        skuCount += 1;
        totalQty += qty;
        if (qty > row.sisaQty) hasOverLimit = true;
      }
    }
    return { skuCount, totalQty, hasOverLimit };
  }, [skuRows, sendQtyMap]);

  const handleSendScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = sendScanInput.trim().toLowerCase();
    if (!cleaned) return;
    const matched =
      skuRows.find(
        (r) =>
          (r.barcode && r.barcode.trim().toLowerCase() === cleaned) ||
          (r.plu && r.plu.trim().toLowerCase() === cleaned)
      ) ||
      skuRows.find(
        (r) =>
          r.barcode.toLowerCase().includes(cleaned) ||
          r.plu.toLowerCase().includes(cleaned) ||
          r.namaBarang.toLowerCase().includes(cleaned)
      );
    if (!matched) {
      setSendScanFeedback({
        type: 'err',
        message: `Kode "${sendScanInput.trim()}" tidak ditemukan di daftar SKU Storage Event.`,
      });
      return;
    }
    const prev = Math.max(0, Math.round(Number(sendQtyMap[matched.id] || 0) || 0));
    if (matched.sisaQty <= 0 || prev >= matched.sisaQty) {
      setSendScanFeedback({
        type: 'err',
        message: `Sisa stok "${matched.namaBarang}" di Storage Event hanya ${matched.sisaQty} pcs (tidak bisa melebihi stok tersedia).`,
      });
      setSendScanInput('');
      return;
    }
    const nextQty = prev + 1;
    setSendQtyMap((p) => ({ ...p, [matched.id]: String(nextQty) }));
    setSendScanInput('');
    setSendSearch('');
    setSendScanFeedback({
      type: 'ok',
      message: `+1 pcs ${matched.namaBarang} (Total kirim: ${nextQty} / ${matched.sisaQty} pcs tersedia).`,
    });
    setTimeout(() => sendScanInputRef.current?.focus(), 20);
  };

  const handleSubmitSendToBooth = (e: React.FormEvent) => {
    e.preventDefault();
    setSendError(null);
    if (!onDispatchEventToBooth) return;
    if (!sendTargetBoothId) {
      setSendError('Pilih Booth tujuan terlebih dahulu.');
      return;
    }
    if (sendDeliveryMode === 'TRANSPORTER' && !sendCourierName.trim()) {
      setSendError('Isi Nama Transporter / Driver jika mengirim lewat mode Transporter.');
      return;
    }
    const selectedLines: Array<{
      itemId: string;
      barcode: string;
      plu: string;
      namaBarang: string;
      qtySent: number;
      note?: string;
    }> = [];
    for (const row of skuRows) {
      const qty = Math.max(0, Math.round(Number(sendQtyMap[row.id] || 0) || 0));
      if (qty <= 0) continue;
      if (qty > row.sisaQty) {
        setSendError(
          `Jumlah kirim "${row.namaBarang}" (${qty} pcs) melebihi Sisa Stok Event (${row.sisaQty} pcs).`
        );
        return;
      }
      selectedLines.push({
        itemId: row.id,
        barcode: row.barcode,
        plu: row.plu,
        namaBarang: row.namaBarang,
        qtySent: qty,
        note: (sendItemNoteMap[row.id] || '').trim() || undefined,
      });
    }
    if (selectedLines.length === 0) {
      setSendError('Masukkan Qty Kirim (> 0) minimal pada 1 barang.');
      return;
    }

    const targetBooth = activeBooths.find((b) => b.id === sendTargetBoothId);
    const totalSent = selectedLines.reduce((s, l) => s + l.qtySent, 0);
    const senderDisplay = sendPicName.trim() || defaultPicName || 'PIC Storage Event';
    const outsideCatalogCount = sendBoothAllowedSet
      ? selectedLines.filter((l) => !sendBoothAllowedSet.has(l.itemId)).length
      : 0;

    setReviewPayload({
      title: 'Peninjauan Kirim Barang ke Storage Booth',
      question: 'Apakah sudah benar?',
      subtitle:
        'Stok Storage Event akan dikunci sebagai Dalam Perjalanan (In-Transit) hingga dikonfirmasi oleh PIC Booth tujuan.',
      confirmTone: sendDeliveryMode === 'TRANSPORTER' ? 'blue' : 'slate',
      confirmLabel: 'Ya, Sudah Benar & Kirim ke Booth',
      metadata: [
        {
          label: 'Booth Tujuan',
          value: targetBooth ? `${targetBooth.name} (${targetBooth.code})` : sendTargetBoothId,
        },
        {
          label: 'Mode Pengiriman',
          value:
            sendDeliveryMode === 'TRANSPORTER'
              ? `Transporter (${sendCourierName.trim()})`
              : 'Internal Event',
        },
        { label: 'PIC Pengirim', value: senderDisplay },
        { label: 'Tanggal Kirim', value: sendDate || todayIso },
        {
          label: 'Total Kirim',
          value: `${selectedLines.length} SKU · ${totalSent.toLocaleString('id-ID')} pcs`,
          emphasis: true,
        },
        { label: 'Catatan', value: sendNotes.trim() || '—' },
      ],
      warnings:
        outsideCatalogCount > 0
          ? [`Ada ${outsideCatalogCount} barang yang tidak termasuk daftar SKU standar Booth tujuan.`]
          : undefined,
      items: selectedLines.map((l) => ({
        skuLabel: l.namaBarang,
        codeLabel: [l.barcode, l.plu ? `PLU ${l.plu}` : ''].filter(Boolean).join(' · '),
        qtyLabel: `${l.qtySent.toLocaleString('id-ID')} pcs`,
        extraLabel: l.note,
      })),
      onConfirm: async () => {
        setSendSubmitting(true);
        try {
          await onDispatchEventToBooth({
            targetBoothId: sendTargetBoothId,
            deliveryMode: sendDeliveryMode,
            senderName: senderDisplay,
            transferDate: sendDate || todayIso,
            courierName: sendDeliveryMode === 'TRANSPORTER' ? sendCourierName.trim() : undefined,
            vehicleLabel: sendDeliveryMode === 'TRANSPORTER' ? sendVehicleLabel.trim() : undefined,
            notes: sendNotes.trim(),
            items: selectedLines,
          });
          setSendQtyMap({});
          setSendItemNoteMap({});
          setSendNotes('');
          setSendCourierName('');
          setSendVehicleLabel('');
          setSendOnlySelected(false);
          setSendScanFeedback(null);
          setReviewPayload(null);
          setBannerSuccess(
            `Pengiriman ke ${targetBooth?.name || 'Booth'} (${selectedLines.length} SKU · ${totalSent} pcs) tercatat sebagai Dalam Perjalanan. Stok Storage Event otomatis dikunci sampai Booth konfirmasi terima.`
          );
        } catch (err) {
          setSendError(
            err instanceof Error ? err.message : 'Gagal mengirim barang ke Booth. Coba ulangi.'
          );
          setReviewPayload(null);
        } finally {
          setSendSubmitting(false);
        }
      },
    });
  };

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return skuRows.filter((row) => {
      if (filterMode === 'has_stock' && row.sisaQty <= 0) return false;
      if (filterMode === 'in_transit' && row.inTransitQty <= 0 && row.inTransitToBoothQty <= 0) {
        return false;
      }
      if (filterMode === 'empty' && row.sisaQty > 0) return false;
      if (!q) return true;
      return (
        row.barcode.toLowerCase().includes(q) ||
        row.plu.toLowerCase().includes(q) ||
        row.namaBarang.toLowerCase().includes(q)
      );
    });
  }, [skuRows, search, filterMode]);

  const stats = useMemo(() => {
    const waitingPicCount =
      incomingShipments.filter((s) => s.status === 'TIBA_TUJUAN').length +
      pendingDirectOutbounds.length;
    const totalInTransit = skuRows.reduce((sum, r) => sum + r.inTransitQty, 0);
    const totalInTransitToBooth = skuRows.reduce((sum, r) => sum + r.inTransitToBoothQty, 0);
    const totalReceivedStock = skuRows.reduce((sum, r) => sum + r.receivedQty, 0);
    const totalRemainingStock = skuRows.reduce((sum, r) => sum + r.sisaQty, 0);
    const stockedSkuCount = skuRows.filter((r) => r.sisaQty > 0).length;
    return {
      skuCount: skuRows.length,
      waitingPicCount,
      incomingShipmentCount: incomingShipments.length + pendingDirectOutbounds.length,
      totalInTransit,
      totalInTransitToBooth,
      totalReceivedStock,
      totalRemainingStock,
      stockedSkuCount,
      latestOpnameDate: sortedOpnames[0]?.opnameDate,
    };
  }, [skuRows, incomingShipments, pendingDirectOutbounds.length, sortedOpnames]);

  const filteredTotals = useMemo(
    () =>
      filteredRows.reduce(
        (acc, r) => ({
          inTransit: acc.inTransit + r.inTransitQty,
          inTransitBooth: acc.inTransitBooth + r.inTransitToBoothQty,
          received: acc.received + r.receivedQty,
          used: acc.used + r.usedQty,
          sisa: acc.sisa + r.sisaQty,
        }),
        { inTransit: 0, inTransitBooth: 0, received: 0, used: 0, sisa: 0 }
      ),
    [filteredRows]
  );

  // Opname draft helpers
  const getDraftFisik = (rowId: string): number | null => {
    const raw = fisikMap[rowId];
    if (raw === undefined || raw.trim() === '') return null;
    const num = Number(raw);
    if (!Number.isFinite(num)) return null;
    return Math.max(0, Math.round(num));
  };

  const opnameSummary = useMemo(() => {
    let counted = 0;
    let totalFisik = 0;
    let totalVariance = 0;
    for (const r of skuRows) {
      const f = getDraftFisik(r.id);
      if (f === null) continue;
      counted += 1;
      totalFisik += f;
      totalVariance += f - r.sisaQty;
    }
    return { counted, totalFisik, totalVariance };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skuRows, fisikMap]);

  const opnameFilteredRows = useMemo(() => {
    const q = opnameSearch.trim().toLowerCase();
    return skuRows.filter((row) => {
      const isCounted = getDraftFisik(row.id) !== null;
      if (opnameFilter === 'has_stock' && row.receivedQty <= 0 && row.sisaQty <= 0) return false;
      if (opnameFilter === 'counted' && !isCounted) return false;
      if (opnameFilter === 'uncounted' && isCounted) return false;
      if (!q) return true;
      return (
        row.barcode.toLowerCase().includes(q) ||
        row.plu.toLowerCase().includes(q) ||
        row.namaBarang.toLowerCase().includes(q)
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skuRows, opnameSearch, opnameFilter, fisikMap]);

  const handleScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = scanInput.trim();
    if (!cleaned) return;
    const lower = cleaned.toLowerCase();
    const matched =
      skuRows.find(
        (r) =>
          (r.barcode && r.barcode.trim().toLowerCase() === lower) ||
          (r.plu && r.plu.trim().toLowerCase() === lower)
      ) ||
      skuRows.find(
        (r) =>
          r.namaBarang.trim().toLowerCase() === lower ||
          r.barcode.toLowerCase().includes(lower) ||
          r.plu.toLowerCase().includes(lower) ||
          r.namaBarang.toLowerCase().includes(lower)
      );

    if (!matched) {
      setScanFeedback({
        type: 'err',
        message: `Kode "${cleaned}" tidak ditemukan di daftar SKU Storage Event.`,
      });
      return;
    }

    const prevRaw = fisikMap[matched.id];
    const step = Math.max(1, Math.round(Number(scanStepInput) || 1));
    setOpnameSearch('');
    setOpnameFilter('all');
    setScanInput('');
    setLastHighlightedId(matched.id);

    if (scanMode === 'increment') {
      const currentNum =
        prevRaw !== undefined && prevRaw.trim() !== ''
          ? Math.max(0, Math.round(Number(prevRaw) || 0))
          : 0;
      const nextNum = currentNum + step;
      setFisikMap((prev) => ({ ...prev, [matched.id]: String(nextNum) }));
      setLastScanUndo({ itemId: matched.id, prevRaw, namaBarang: matched.namaBarang });
      setScanFeedback({
        type: 'ok',
        message: `+${step} pcs → ${matched.namaBarang} (Sisa Fisik: ${nextNum} pcs)`,
      });
      setTimeout(() => {
        rowRefs.current[matched.id]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        scanInputRef.current?.focus();
      }, 40);
    } else {
      setScanFeedback({
        type: 'ok',
        message: `Fokus ke ${matched.namaBarang} — ketik jumlah sisa fisik.`,
      });
      setTimeout(() => {
        rowRefs.current[matched.id]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        fisikInputRefs.current[matched.id]?.focus();
        fisikInputRefs.current[matched.id]?.select();
      }, 40);
    }
  };

  const handlePrefillStockedFromSystem = () => {
    const next: Record<string, string> = { ...fisikMap };
    let filled = 0;
    for (const row of skuRows) {
      if (row.sisaQty > 0 || row.receivedQty > 0) {
        if (next[row.id] === undefined || next[row.id].trim() === '') {
          next[row.id] = String(row.sisaQty);
          filled += 1;
        }
      }
    }
    setFisikMap(next);
    if (filled > 0) {
      setOpnameError(null);
      setBannerSuccess(`${filled} SKU yang memiliki stok diisi otomatis mengikuti Stok Sistem Event. Sesuaikan angka fisik yang berubah sebelum menyimpan.`);
    }
  };

  const handleSaveOpname = (e: React.FormEvent) => {
    e.preventDefault();
    setOpnameError(null);
    if (!onSaveOpnameSession) return;

    const lines: DailyOpnameLine[] = [];
    for (const row of skuRows) {
      const fisik = getDraftFisik(row.id);
      if (fisik === null) continue;
      const selisih = fisik - row.sisaQty;
      lines.push({
        itemId: row.id,
        barcode: row.barcode,
        plu: row.plu,
        namaBarang: row.namaBarang,
        systemSisa: row.sisaQty,
        sohUsed: row.receivedQty,
        fisik,
        selisih,
        note: (noteMap[row.id] || '').trim(),
      });
    }

    if (lines.length === 0) {
      setOpnameError('Isi minimal 1 barang pada kolom Sisa Fisik sebelum menyimpan Stok Harian Storage Event.');
      return;
    }

    const nowIso = new Date().toISOString();
    const matchedCount = lines.filter((l) => l.selisih === 0).length;
    const varianceCount = lines.length - matchedCount;
    const totalShortage = lines.reduce((sum, l) => (l.selisih < 0 ? sum + Math.abs(l.selisih) : sum), 0);
    const totalSurplus = lines.reduce((sum, l) => (l.selisih > 0 ? sum + l.selisih : sum), 0);

    const session: DailyOpnameSession = {
      id: `evn-opn-${Date.now()}`,
      referenceNo: `EVN-OPN-${opnameDate.replace(/-/g, '').slice(2)}-${Math.floor(100 + Math.random() * 900)}`,
      opnameDate,
      shiftLabel,
      countedBy: countedBy.trim() || defaultPicName || 'PIC Storage Event',
      notes: sessionNotes.trim(),
      createdAt: nowIso,
      syncedToDashboard: false,
      totalSkuCounted: lines.length,
      matchedCount,
      varianceCount,
      totalShortage,
      totalSurplus,
      boothId: selectedEventBooth?.id,
      boothName: selectedEventBooth?.name,
      lines,
    };

    const totalFisikCount = lines.reduce((s, l) => s + l.fisik, 0);
    const totalVarianceCount = lines.reduce((s, l) => s + l.selisih, 0);

    setReviewPayload({
      title: selectedEventBooth
        ? `Peninjauan Stok Harian Storage Event · ${selectedEventBooth.name}`
        : 'Peninjauan Stok Harian Storage Event',
      question: 'Apakah sudah benar?',
      subtitle: selectedEventBooth
        ? `Sisa stok fisik akan memperbarui Storage Event khusus ${selectedEventBooth.name}.`
        : 'Sisa stok fisik yang Anda isi akan disimpan dan memperbarui Sisa Stok Storage Event.',
      confirmTone: 'emerald',
      confirmLabel: 'Ya, Sudah Benar & Simpan',
      metadata: [
        { label: 'Referensi', value: session.referenceNo },
        ...(selectedEventBooth
          ? [{ label: 'Storage Event Booth', value: `${selectedEventBooth.name} (${selectedEventBooth.code})` }]
          : []),
        { label: 'Tanggal & Shift', value: `${session.opnameDate} · ${session.shiftLabel}` },
        { label: 'PIC Storage Event', value: session.countedBy },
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
        onSaveOpnameSession(session);
        setFisikMap({});
        setNoteMap({});
        setSessionNotes('');
        setLastHighlightedId(null);
        setLastScanUndo(null);
        setScanFeedback(null);
        setReviewPayload(null);
        setActiveSubTab('overview');
        setBannerSuccess(
          `Stok Harian Storage Event (${session.referenceNo} · ${lines.length} SKU) tersimpan. Sisa Stok Storage Event diperbarui.`
        );
      },
    });
  };

  const handleExportExcel = () => {
    const activeDates = showHistoryDateCols ? opnameDates : [];
    const headerRow: Array<string | number> = [
      'NOMOR',
      'TANGGAL CEK TERAKHIR',
      'BARCODE',
      'PLU',
      'NAMA BARANG',
      'DALAM PERJALANAN',
      'TOTAL DITERIMA',
      'TERPAKAI / KE BOOTH',
      ...activeDates.map((d) => `CEK ${d}`),
      'SISA STOK EVENT',
    ];
    const rows: Array<Array<string | number>> = [
      headerRow,
      ...filteredRows.map((row, idx) => {
        const dateVals = fisikByDateByRowId.get(row.id) || {};
        return [
          idx + 1,
          row.lastOpnameDate || (row.lastReceivedAt ? row.lastReceivedAt.slice(0, 10) : '-'),
          row.barcode || '',
          row.plu || '',
          row.namaBarang || '',
          row.inTransitQty,
          row.receivedQty,
          row.usedQty,
          ...activeDates.map((d) => (dateVals[d] !== undefined ? dateVals[d] : '')),
          row.sisaQty,
        ];
      }),
      [
        '',
        '',
        '',
        '',
        'TOTAL',
        filteredTotals.inTransit,
        filteredTotals.received,
        filteredTotals.used,
        ...activeDates.map(() => ''),
        filteredTotals.sisa,
      ],
    ];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [
      { wch: 8 },
      { wch: 20 },
      { wch: 20 },
      { wch: 16 },
      { wch: 36 },
      { wch: 18 },
      { wch: 16 },
      { wch: 18 },
      ...activeDates.map(() => ({ wch: 14 })),
      { wch: 18 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'STORAGE EVENT');
    XLSX.writeFile(wb, `STORAGE_EVENT_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const handleExportCsv = () => {
    const activeDates = showHistoryDateCols ? opnameDates : [];
    const esc = (v: string | number) => {
      const s = String(v ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [
      [
        'NOMOR',
        'TANGGAL CEK TERAKHIR',
        'BARCODE',
        'PLU',
        'NAMA BARANG',
        'DALAM PERJALANAN',
        'TOTAL DITERIMA',
        'TERPAKAI / KE BOOTH',
        ...activeDates.map((d) => `CEK ${d}`),
        'SISA STOK EVENT',
      ].join(','),
      ...filteredRows.map((row, idx) => {
        const dateVals = fisikByDateByRowId.get(row.id) || {};
        return [
          idx + 1,
          esc(row.lastOpnameDate || (row.lastReceivedAt ? row.lastReceivedAt.slice(0, 10) : '-')),
          esc(row.barcode),
          esc(row.plu),
          esc(row.namaBarang),
          row.inTransitQty,
          row.receivedQty,
          row.usedQty,
          ...activeDates.map((d) => (dateVals[d] !== undefined ? dateVals[d] : '')),
          row.sisaQty,
        ].join(',');
      }),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `STORAGE_EVENT_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportDailyReportExcel = () => {
    const pastDates = pastOpnameDates;
    const sheet1Rows: Array<Array<string | number>> = [
      [
        'NO',
        'TANGGAL CEK',
        'BARCODE',
        'PLU',
        'NAMA BARANG',
        'TOTAL DITERIMA',
        'TERPAKAI / KE BOOTH',
        ...pastDates.map((d) => `TGL ${d}`),
        'STOK SISTEM EVENT',
        `SISA FISIK (${opnameDate})`,
        'SELISIH',
        'CATATAN',
      ],
      ...skuRows.map((row, idx) => {
        const draftNum = getDraftFisik(row.id);
        const dateVals = fisikByDateByRowId.get(row.id) || {};
        const effectiveFisik =
          draftNum !== null
            ? draftNum
            : dateVals[opnameDate] !== undefined
            ? dateVals[opnameDate]
            : '';
        const diff =
          typeof effectiveFisik === 'number' ? effectiveFisik - row.sisaQty : '';
        return [
          idx + 1,
          opnameDate,
          row.barcode || '',
          row.plu || '',
          row.namaBarang || '',
          row.receivedQty,
          row.usedQty,
          ...pastDates.map((d) => (dateVals[d] !== undefined ? dateVals[d] : '')),
          row.sisaQty,
          effectiveFisik,
          diff,
          (noteMap[row.id] || '').trim(),
        ];
      }),
    ];

    const logRows: Array<Array<string | number>> = [
      [
        'TANGGAL',
        'NO REFERENSI',
        'SHIFT',
        'PIC EVENT',
        'BARCODE',
        'PLU',
        'NAMA BARANG',
        'TOTAL DITERIMA',
        'STOK SISTEM',
        'SISA FISIK',
        'SELISIH',
        'CATATAN',
      ],
    ];

    for (const row of skuRows) {
      const draftNum = getDraftFisik(row.id);
      if (draftNum !== null) {
        logRows.push([
          opnameDate,
          'DRAFT-AKTIF',
          shiftLabel,
          countedBy.trim() || defaultPicName || 'PIC Storage Event',
          row.barcode || '',
          row.plu || '',
          row.namaBarang || '',
          row.receivedQty,
          row.sisaQty,
          draftNum,
          draftNum - row.sisaQty,
          (noteMap[row.id] || '').trim(),
        ]);
      }
    }

    for (const s of sortedOpnames) {
      for (const l of s.lines) {
        logRows.push([
          s.opnameDate,
          s.referenceNo,
          s.shiftLabel,
          s.countedBy,
          l.barcode || '',
          l.plu || '',
          l.namaBarang || '',
          l.sohUsed,
          l.systemSisa,
          l.fisik,
          l.selisih,
          l.note || '',
        ]);
      }
    }

    const wb = XLSX.utils.book_new();
    const ws1 = XLSX.utils.aoa_to_sheet(sheet1Rows);
    ws1['!cols'] = [
      { wch: 6 },
      { wch: 13 },
      { wch: 18 },
      { wch: 14 },
      { wch: 34 },
      { wch: 14 },
      { wch: 16 },
      ...pastDates.map(() => ({ wch: 13 })),
      { wch: 16 },
      { wch: 18 },
      { wch: 11 },
      { wch: 24 },
    ];
    XLSX.utils.book_append_sheet(wb, ws1, 'STOK HARIAN EVENT');

    const ws2 = XLSX.utils.aoa_to_sheet(logRows);
    ws2['!cols'] = [
      { wch: 13 },
      { wch: 20 },
      { wch: 16 },
      { wch: 20 },
      { wch: 18 },
      { wch: 14 },
      { wch: 34 },
      { wch: 14 },
      { wch: 13 },
      { wch: 13 },
      { wch: 11 },
      { wch: 24 },
    ];
    XLSX.utils.book_append_sheet(wb, ws2, 'LOG PER TANGGAL');

    const boothSlug = selectedEventBooth
      ? `_${selectedEventBooth.code.replace(/[^a-zA-Z0-9_-]/g, '')}`
      : '';
    XLSX.writeFile(wb, `LAPORAN_HARIAN_STORAGE_EVENT${boothSlug}_${opnameDate}.xlsx`);
  };

  const handleExportDailyReportCsv = () => {
    const esc = (v: string | number) => {
      const s = String(v ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const pastDates = pastOpnameDates;
    const header = [
      'NO',
      'TANGGAL',
      'SHIFT',
      'PIC EVENT',
      'BARCODE',
      'PLU',
      'NAMA BARANG',
      'TOTAL DITERIMA',
      'TERPAKAI / KE BOOTH',
      ...pastDates.map((d) => `TGL ${d}`),
      'STOK SISTEM',
      `SISA FISIK (${opnameDate})`,
      'SELISIH',
      'CATATAN',
    ].join(',');
    const pic = countedBy.trim() || defaultPicName || 'PIC Storage Event';
    const lines = opnameFilteredRows.map((row, idx) => {
      const draftNum = getDraftFisik(row.id);
      const dateVals = fisikByDateByRowId.get(row.id) || {};
      const effectiveFisik =
        draftNum !== null
          ? draftNum
          : dateVals[opnameDate] !== undefined
          ? dateVals[opnameDate]
          : '';
      const diff = typeof effectiveFisik === 'number' ? effectiveFisik - row.sisaQty : '';
      return [
        idx + 1,
        esc(opnameDate),
        esc(shiftLabel),
        esc(pic),
        esc(row.barcode),
        esc(row.plu),
        esc(row.namaBarang),
        row.receivedQty,
        row.usedQty,
        ...pastDates.map((d) => (dateVals[d] !== undefined ? dateVals[d] : '')),
        row.sisaQty,
        effectiveFisik,
        diff,
        esc((noteMap[row.id] || '').trim()),
      ].join(',');
    });
    const blob = new Blob(['\uFEFF' + [header, ...lines].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `STOK_HARIAN_EVENT_${opnameDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportSessionCsv = (session: DailyOpnameSession) => {
    const esc = (v: string | number) => {
      const s = String(v ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = [
      'NO',
      'TANGGAL',
      'SHIFT',
      'PIC EVENT',
      'BARCODE',
      'PLU',
      'NAMA BARANG',
      'TOTAL DITERIMA',
      'STOK SISTEM EVENT',
      'SISA FISIK EVENT',
      'SELISIH',
      'CATATAN',
    ];
    const rows = session.lines.map((l, idx) =>
      [
        idx + 1,
        esc(session.opnameDate),
        esc(session.shiftLabel),
        esc(session.countedBy),
        esc(l.barcode),
        esc(l.plu),
        esc(l.namaBarang),
        l.sohUsed,
        l.systemSisa,
        l.fisik,
        l.selisih,
        esc(l.note),
      ].join(',')
    );
    const blob = new Blob(['\uFEFF' + [header.join(','), ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${session.referenceNo}_${session.opnameDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return sortedOpnames;
    return sortedOpnames.filter(
      (s) =>
        s.referenceNo.toLowerCase().includes(q) ||
        s.opnameDate.toLowerCase().includes(q) ||
        s.countedBy.toLowerCase().includes(q) ||
        s.shiftLabel.toLowerCase().includes(q)
    );
  }, [sortedOpnames, historySearch]);

  return (
    <div className="space-y-5">
      {/* Per-Booth Storage Event Selector (Opsi 2 - Tetap 2 Menu Terpisah) */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Warehouse className="w-4 h-4 text-emerald-700" />
                Storage Event per Booth
              </h1>
              <span
                className={`px-2 py-0.5 text-[10px] font-semibold rounded border ${
                  isBoothScoped
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                {isBoothScoped
                  ? `Terkunci · ${activeBooths.length} Booth Tugas`
                  : 'Akses: Semua Booth (Gabungan)'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {isBoothScoped
                ? 'Akun ini dikunci hanya untuk Booth yang ditugaskan oleh Admin.'
                : 'Pilih Booth untuk melihat dan mengelola stok cadangan Storage Event khusus Booth tersebut secara terpisah.'}
            </p>
          </div>
          {selectedEventBooth && onOpenStorageBooth && (
            <button
              type="button"
              onClick={() => onOpenStorageBooth(selectedEventBooth.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap self-start sm:self-auto"
            >
              <Store className="w-3.5 h-3.5" />
              Buka Storage Booth {selectedEventBooth.name}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(!isBoothScoped || activeBooths.length > 1) && (
            <button
              type="button"
              onClick={() => setActiveEventBoothId('ALL')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                activeEventBoothId === 'ALL'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {isBoothScoped ? 'Semua Booth Tugas' : 'Semua Booth (Gabungan)'}
            </button>
          )}
          {activeBooths.map((booth) => {
            const isSelected = activeEventBoothId === booth.id;
            return (
              <button
                key={booth.id}
                type="button"
                onClick={() => setActiveEventBoothId(booth.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                  isSelected
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-emerald-50 hover:border-emerald-300'
                }`}
              >
                <span>{booth.name}</span>
                {booth.hasOwnEventStorage !== undefined && (
                  <span
                    className={`px-1.5 py-0.5 text-[10px] rounded ${
                      isSelected
                        ? 'bg-emerald-800 text-emerald-100'
                        : booth.hasOwnEventStorage
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {booth.hasOwnEventStorage ? 'Mandiri' : 'Gabungan'}
                  </span>
                )}
                {booth.brandKeywords && booth.brandKeywords.length > 0 && (
                  <span
                    className={`px-1.5 py-0.5 text-[10px] font-mono rounded ${
                      isSelected
                        ? 'bg-emerald-800 text-emerald-100'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {booth.brandKeywords.join(', ')}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {selectedEventBooth && (() => {
          const effectiveKeywords = getEffectiveBoothBrandKeywords(selectedEventBooth);
          const isAutoInferred =
            (!selectedEventBooth.brandKeywords || selectedEventBooth.brandKeywords.length === 0) &&
            !selectedEventBooth.allowedItemIds &&
            effectiveKeywords.length > 0;
          return (
            <div className="text-[11px] text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2">
              <span>
                Sedang menampilkan <strong>Storage Event · {selectedEventBooth.name}</strong>
                {selectedEventBooth.brandKeywords && selectedEventBooth.brandKeywords.length > 0
                  ? ` · Filter Brand: ${selectedEventBooth.brandKeywords.join(', ')}`
                  : selectedEventBooth.allowedItemIds
                  ? ` · Katalog: ${selectedEventBooth.allowedItemIds.length} SKU`
                  : isAutoInferred
                  ? ` · Auto-Filter Nama Booth: ${effectiveKeywords.join(', ')}`
                  : ' · Semua SKU (belum diatur filter Brand/SKU)'}
              </span>
              <span className="font-mono text-emerald-800">
                {skuRows.length} SKU ditampilkan
              </span>
            </div>
          );
        })()}
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">
              {selectedEventBooth ? `SKU Event · ${selectedEventBooth.name}` : 'Total SKU di Event'}
            </span>
            <Boxes className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {stats.skuCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {stats.stockedSkuCount} SKU memiliki sisa stok event
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Menunggu Diterima PIC</span>
            <PackageCheck className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
            <span className="text-2xl font-semibold text-amber-700">{stats.waitingPicCount}</span>
            <span className="text-xs text-slate-500">resi tiba</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {stats.incomingShipmentCount} pengiriman aktif ke Event
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Stok Dalam Perjalanan</span>
            <Truck className="w-4 h-4 text-blue-600" />
          </div>
          <div className="mt-1.5 text-2xl font-semibold text-blue-700 font-mono tabular-nums">
            {stats.totalInTransit.toLocaleString('id-ID')}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Belum masuk stok hingga PIC konfirmasi
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">
              {selectedEventBooth
                ? `Sisa Event · ${selectedEventBooth.name}`
                : 'Sisa Stok Storage Event'}
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-1.5 text-2xl font-semibold text-emerald-700 font-mono tabular-nums">
            {stats.totalRemainingStock.toLocaleString('id-ID')}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Diterima {stats.totalReceivedStock.toLocaleString('id-ID')} pcs ·{' '}
            {stats.latestOpnameDate
              ? `Opname tgl ${stats.latestOpnameDate}`
              : `${completedReceipts.length} penerimaan selesai`}
          </div>
        </div>
      </div>

      {/* Sub-navigation Switcher inside Storage Event */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setActiveSubTab('overview')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeSubTab === 'overview'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Boxes className="w-3.5 h-3.5" />
            Stok &amp; Penerimaan
          </button>
          {canSendToBooth && (
            <button
              type="button"
              onClick={() => setActiveSubTab('send-to-booth')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeSubTab === 'send-to-booth'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Send className="w-3.5 h-3.5" />
              Kirim ke Booth
              {activeEventToBoothTransfers.length > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-mono bg-blue-100 text-blue-800 rounded">
                  {activeEventToBoothTransfers.length}
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveSubTab('daily-opname')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeSubTab === 'daily-opname'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            Stok Harian Storage Event
            {opnameSummary.counted > 0 && (
              <span className="px-1.5 py-0.5 text-[10px] font-mono bg-emerald-100 text-emerald-800 rounded">
                {opnameSummary.counted}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('history')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeSubTab === 'history'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Riwayat Stok Harian ({sortedOpnames.length})
          </button>
        </div>

        {activeSubTab === 'overview' && (
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            {canSendToBooth && (
              <button
                type="button"
                onClick={() => setActiveSubTab('send-to-booth')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                Kirim ke Booth
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveSubTab('daily-opname')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap"
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              Input Stok Harian Event
            </button>
          </div>
        )}
      </div>

      {bannerSuccess && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-sm text-emerald-900 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{bannerSuccess}</span>
          </div>
          <button
            type="button"
            onClick={() => setBannerSuccess(null)}
            className="text-emerald-700 hover:text-emerald-950"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {activeSubTab === 'overview' && (
        <>
          {/* Incoming Transporter & Direct Storage Toko Queue for PIC Storage Event */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  {shippingEnabled ? (
                    <Truck className="w-4 h-4 text-blue-700" />
                  ) : (
                    <Store className="w-4 h-4 text-blue-700" />
                  )}
                  {shippingEnabled
                    ? 'Penerimaan Barang dari Transporter & Storage Toko'
                    : 'Penerimaan Barang dari Storage Toko (Tanpa Pengiriman)'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {shippingEnabled
                    ? 'Stok Storage Event bertambah otomatis setelah PIC Storage Event mengonfirmasi barang yang tiba dari Storage Toko via Transporter.'
                    : 'Menu Pengiriman sedang nonaktif. Konfirmasi penerimaan barang keluar dari Storage Toko di sini agar stok Storage Event bertambah.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {allPendingEventDocKeys.length > 0 && canConfirmEventReceipt && (
                  <button
                    type="button"
                    onClick={toggleAllEventDocs}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {selectedEventDocCount === allPendingEventDocKeys.length
                      ? 'Batal Pilih'
                      : `Pilih Semua (${allPendingEventDocKeys.length})`}
                  </button>
                )}
                {selectedEventDocCount > 0 && canConfirmEventReceipt && (
                  <button
                    type="button"
                    onClick={handleBulkConfirmEventDocs}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap"
                  >
                    <PackageCheck className="w-3.5 h-3.5" />
                    Konfirmasi Serentak ({selectedEventDocCount})
                  </button>
                )}
                {completedReceipts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowReceiptHistory((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap"
                  >
                    <Clock className="w-3.5 h-3.5 text-slate-500" />
                    Riwayat Diterima ({completedReceipts.length})
                    {showReceiptHistory ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
                {!shippingEnabled && onOpenOutbound && (
                  <button
                    type="button"
                    onClick={onOpenOutbound}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 whitespace-nowrap"
                  >
                    Catat Barang Keluar
                  </button>
                )}
                {onOpenTransporter && (
                  <button
                    type="button"
                    onClick={onOpenTransporter}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 whitespace-nowrap"
                  >
                    Buka Pengiriman
                  </button>
                )}
              </div>
            </div>

            {incomingShipments.length === 0 && pendingDirectOutbounds.length === 0 ? (
              <div className="px-5 py-6 text-xs text-slate-500 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <span>
                  {shippingEnabled
                    ? 'Belum ada pengiriman dari Storage Toko menuju Storage Event yang menunggu diterima saat ini.'
                    : 'Belum ada pengeluaran barang dari Storage Toko ke Storage Event yang menunggu konfirmasi diterima saat ini.'}
                </span>
                <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
                  {onOpenOutbound && (
                    <button
                      type="button"
                      onClick={onOpenOutbound}
                      className="text-xs font-semibold text-blue-700 hover:underline"
                    >
                      Catat Barang Keluar Storage Toko →
                    </button>
                  )}
                  {onOpenTransporter && (
                    <button
                      type="button"
                      onClick={onOpenTransporter}
                      className="text-xs font-semibold text-blue-700 hover:underline"
                    >
                      Buat Pengiriman Transporter →
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <>
                {selectedEventDocCount > 0 && canConfirmEventReceipt && (
                  <div className="px-4 py-2.5 bg-emerald-50 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2 text-emerald-950">
                      <span className="font-semibold">
                        {selectedEventDocCount} dokumen dipilih
                      </span>
                      <span className="text-emerald-700">·</span>
                      <label className="inline-flex items-center gap-1.5">
                        <span className="text-emerald-800">PIC Penerima:</span>
                        <input
                          type="text"
                          value={bulkEventPicName}
                          onChange={(e) => setBulkEventPicName(e.target.value)}
                          placeholder="Nama PIC Event"
                          className="w-40 px-2 py-1 text-xs bg-white border border-emerald-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                        />
                      </label>
                      <span className="text-[11px] text-emerald-800">
                        (Tiap dokumen tetap terpisah sesuai resi/referensi aslinya)
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleBulkConfirmEventDocs}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap"
                    >
                      <PackageCheck className="w-3.5 h-3.5" />
                      Konfirmasi Serentak ({selectedEventDocCount})
                    </button>
                  </div>
                )}
                <div className="divide-y divide-slate-200">
                {incomingShipments.map((s) => {
                  const isWaitingPic = s.status === 'TIBA_TUJUAN';
                  const isInTransit = s.status === 'DALAM_PERJALANAN';
                  const isDirectToko = s.vehicleLabel === 'Tanpa Menu Pengiriman';
                  const docKey = `shp:${s.id}`;
                  const isChecked = selectedEventDocKeys.has(docKey);
                  const visibleItems = selectedEventBooth && !s.targetBoothId
                    ? (s.itemsSummary || []).filter((it) =>
                        lineMatchesBooth(selectedEventBooth, activeBooths, it, null)
                      )
                    : s.itemsSummary || [];
                  const isFilteredMixed =
                    selectedEventBooth &&
                    !s.targetBoothId &&
                    visibleItems.length < (s.itemsSummary || []).length;
                  const totalSent = visibleItems.reduce(
                    (sum, it) => sum + (it.qty || 0),
                    0
                  );
                  return (
                    <div
                      key={s.id}
                      className={`p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 ${
                        isChecked
                          ? 'bg-emerald-50/60'
                          : isWaitingPic
                          ? 'bg-amber-50/40'
                          : ''
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        {canConfirmEventReceipt && (
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleEventDocSelection(docKey)}
                            aria-label={`Pilih resi ${s.resi}`}
                            className="mt-1 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600 shrink-0 cursor-pointer"
                          />
                        )}
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold text-slate-900">
                              {s.resi}
                            </span>
                            <span
                              className={`px-2 py-0.5 text-[11px] font-semibold rounded border ${
                                isWaitingPic
                                  ? 'bg-amber-100 text-amber-900 border-amber-300'
                                  : isInTransit
                                  ? 'bg-blue-50 text-blue-800 border-blue-200'
                                  : 'bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                            >
                              {isWaitingPic
                                ? isDirectToko
                                  ? 'Dari Storage Toko · Menunggu Diterima PIC'
                                  : 'Menunggu Diterima PIC Storage Event'
                                : isInTransit
                                ? 'Sedang Dikirim Transporter'
                                : 'Disiapkan'}
                            </span>
                            <span className="text-xs text-slate-600">
                              {isDirectToko ? (
                                <strong className="text-slate-900">Serah Terima Langsung (Tanpa Pengiriman)</strong>
                              ) : (
                                <>
                                  Transporter: <strong className="text-slate-900">{s.courierName}</strong>
                                  {s.vehicleLabel && s.vehicleLabel !== '-' ? ` (${s.vehicleLabel})` : ''}
                                </>
                              )}
                            </span>
                          </div>

                          <div className="text-xs text-slate-700">
                            {s.origin.name} → <strong>{s.destination.name}</strong>
                            {totalSent > 0 && (
                              <span className="ml-2 font-mono text-slate-500">
                                ({totalSent} pcs muatan)
                              </span>
                            )}
                            {isFilteredMixed && (
                              <span className="ml-2 text-[11px] text-emerald-800 font-medium">
                                · Dokumen gabungan ({visibleItems.length} dari {(s.itemsSummary || []).length} item untuk {selectedEventBooth?.name})
                              </span>
                            )}
                          </div>

                          {visibleItems.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-0.5">
                              {visibleItems.map((item, idx) => (
                                <span
                                  key={`${item.itemId}-${idx}`}
                                  className="px-2 py-0.5 text-[11px] bg-white border border-slate-200 rounded text-slate-700"
                                >
                                  {item.namaBarang} · <strong>{item.qty} pcs</strong>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="shrink-0 flex items-center gap-2 self-start md:self-center">
                        {canConfirmEventReceipt ? (
                          <button
                            type="button"
                            onClick={() => {
                              setPendingDirectOutboundIdsTarget(null);
                              setReceiptTargetShipment(s);
                            }}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                              isWaitingPic
                                ? 'text-white bg-emerald-700 hover:bg-emerald-800 shadow-xs'
                                : 'text-emerald-900 bg-emerald-50 border border-emerald-300 hover:bg-emerald-100'
                            }`}
                          >
                            <PackageCheck className="w-4 h-4" />
                            Terima Barang (PIC)
                          </button>
                        ) : (
                          <span className="px-3 py-1.5 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg">
                            Menunggu Konfirmasi PIC Event
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}

                {pendingDirectOutbounds.map((rec) => {
                  const docKey = `out:${rec.id}`;
                  const isChecked = selectedEventDocKeys.has(docKey);
                  return (
                  <div
                    key={rec.id}
                    className={`p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 ${
                      isChecked ? 'bg-emerald-50/60' : 'bg-amber-50/40'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      {canConfirmEventReceipt && (
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleEventDocSelection(docKey)}
                          aria-label={`Pilih referensi ${rec.referenceNo}`}
                          className="mt-1 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600 shrink-0 cursor-pointer"
                        />
                      )}
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-slate-900">
                            {rec.referenceNo}
                          </span>
                          <span className="px-2 py-0.5 text-[11px] font-semibold rounded border bg-amber-100 text-amber-900 border-amber-300">
                            Dari Storage Toko · Menunggu Diterima PIC
                          </span>
                          <span className="text-xs text-slate-600">
                            OUT {rec.dateSlot} ·{' '}
                            <strong className="text-slate-900">Tanpa Menu Pengiriman</strong>
                          </span>
                        </div>

                        <div className="text-xs text-slate-700">
                          Storage Toko → <strong>{rec.recipient || 'Storage Event'}</strong>
                          {rec.notes ? ` · "${rec.notes}"` : ''}
                        </div>

                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          <span className="px-2 py-0.5 text-[11px] bg-white border border-slate-200 rounded text-slate-700">
                            {rec.namaBarang} · <strong>{rec.qty} pcs</strong>
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 flex items-center gap-2 self-start md:self-center">
                      {canConfirmEventReceipt ? (
                        <button
                          type="button"
                          onClick={() => openReceiptForDirectOutbounds([rec])}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 shadow-xs rounded-lg transition-colors whitespace-nowrap"
                        >
                          <PackageCheck className="w-4 h-4" />
                          Terima Barang (PIC)
                        </button>
                      ) : (
                        <span className="px-3 py-1.5 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg">
                          Menunggu Konfirmasi PIC Event
                        </span>
                      )}
                    </div>
                  </div>
                  );
                })}
                </div>
              </>
            )}

            {showReceiptHistory && completedReceipts.length > 0 && (
              <div className="border-t border-slate-200 bg-slate-50/70 divide-y divide-slate-200">
                <div className="px-5 py-2 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  Riwayat Penerimaan Storage Event (Selesai)
                </div>
                {completedReceipts.slice(0, 15).map((s) => (
                  <div
                    key={s.id}
                    className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-slate-900">{s.resi}</span>
                        <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-emerald-100 text-emerald-800 rounded">
                          Selesai (+{s.eventReceipt?.totalReceivedQty || 0} pcs)
                        </span>
                        <span className="text-slate-600">
                          PIC: <strong>{s.eventReceipt?.receivedByName}</strong>
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {s.origin.name} → {s.destination.name} ·{' '}
                        {s.vehicleLabel === 'Tanpa Menu Pengiriman'
                          ? 'Langsung Storage Toko'
                          : `Transporter: ${s.courierName}`}
                        {s.eventReceipt?.notes ? ` · "${s.eventReceipt.notes}"` : ''}
                      </div>
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 shrink-0">
                      {s.eventReceipt?.receivedAt
                        ? new Date(s.eventReceipt.receivedAt).toLocaleString('id-ID', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : ''}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Main Storage Event SKU Table (Same SKUs as Storage Toko) */}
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
                      ['has_stock', 'Ada Sisa (>0)'],
                      ['in_transit', 'Dalam Perjalanan'],
                      ['empty', 'Kosong (0)'],
                    ] as ReadonlyArray<readonly [EventFilterMode, string]>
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
                {opnameDates.length > 0 && (
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer select-none whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={showHistoryDateCols}
                      onChange={(e) => setShowHistoryDateCols(e.target.checked)}
                      className="rounded border-slate-300 text-emerald-700"
                    />
                    Kolom Tanggal ({opnameDates.length})
                  </label>
                )}
                <button
                  type="button"
                  onClick={handleExportDailyReportExcel}
                  disabled={skuRows.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Laporan Harian (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={handleExportExcel}
                  disabled={filteredRows.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Ekspor .xlsx
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  disabled={filteredRows.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Ekspor .csv
                </button>
                {onOpenStorageToko && (
                  <button
                    type="button"
                    onClick={onOpenStorageToko}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Store className="w-3.5 h-3.5" />
                    Lihat Storage Toko
                  </button>
                )}
              </div>
            </div>

            {/* Sync Info Strip */}
            <div className="px-4 py-2 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span>
                Tabel memakai template yang sama dan hanya menampilkan barang yang{' '}
                <strong>dikirim / diterima dari Storage Toko</strong>.{' '}
                <strong>Total Diterima</strong> terisi dari konfirmasi penerimaan, dan{' '}
                <strong>Sisa Stok Event</strong> diperbarui dari menu{' '}
                <button
                  type="button"
                  onClick={() => setActiveSubTab('daily-opname')}
                  className="font-semibold text-emerald-700 hover:underline"
                >
                  Stok Harian Storage Event
                </button>{' '}
                (+ penerimaan baru &amp; dikurangi distribusi ke Booth).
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
                    ? 'Belum ada barang yang dikirim ke Storage Event'
                    : 'Tidak ada SKU yang cocok dengan pencarian atau filter'}
                </div>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  {skuRows.length === 0
                    ? 'Storage Event tidak lagi menyinkronkan semua SKU dari Dashboard / Storage Toko. Barang akan otomatis muncul di template ini begitu ada pengiriman dari Storage Toko atau hasil opname Storage Event.'
                    : 'Ubah kata kunci pencarian atau pilih filter lain untuk menampilkan barang.'}
                </p>
                {skuRows.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setFilterMode('all');
                    }}
                    className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                  >
                    Reset Filter
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto touch-auto overscroll-auto stock-scroll">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                      <th className="py-2.5 px-3 border-r border-slate-200 w-16 text-center bg-slate-100/70">
                        Nomor
                      </th>
                      <th className="py-2.5 px-3 border-r border-slate-200 min-w-[115px] whitespace-nowrap">
                        Tanggal Cek
                      </th>
                      <th className="py-2.5 px-4 border-r border-slate-200 min-w-[150px]">
                        Barcode
                      </th>
                      <th className="py-2.5 px-4 border-r border-slate-200 min-w-[120px]">PLU</th>
                      <th className="py-2.5 px-4 border-r border-slate-200 min-w-[210px]">
                        Nama Barang
                      </th>
                      <th className="py-2.5 px-4 border-r border-slate-200 text-right bg-blue-50/50 text-blue-900 min-w-[130px]">
                        Dalam Perjalanan
                      </th>
                      <th className="py-2.5 px-4 border-r border-slate-200 text-right bg-slate-100/60 text-slate-800 min-w-[130px]">
                        Total Diterima
                      </th>
                      <th className="py-2.5 px-4 border-r border-slate-200 text-right bg-amber-50/40 text-amber-900 min-w-[155px]">
                        Ke Booth / Terpakai
                      </th>
                      {showHistoryDateCols &&
                        opnameDates.map((d) => (
                          <th
                            key={d}
                            className="py-2.5 px-3 border-r border-slate-200 text-right bg-slate-50 text-slate-700 min-w-[96px] whitespace-nowrap"
                            title={`Sisa Fisik tercatat tanggal ${d}`}
                          >
                            {formatShortDateLabel(d)}
                          </th>
                        ))}
                      <th className="py-2.5 px-4 text-right bg-emerald-50/70 text-emerald-900 min-w-[150px]">
                        Sisa Stok Event
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {filteredRows.map((row, idx) => {
                      const dateVals = fisikByDateByRowId.get(row.id) || {};
                      const checkDate =
                        row.lastOpnameDate ||
                        (row.lastReceivedAt ? row.lastReceivedAt.slice(0, 10) : '—');
                      return (
                        <tr
                          key={row.id}
                          title={
                            row.lastOpnameDate
                              ? `Opname terakhir ${row.lastOpnameDate} oleh ${row.lastOpnameBy || 'PIC'}: ${row.lastOpnameFisik} pcs`
                              : row.lastReceivedAt
                              ? `Terakhir diterima ${new Date(row.lastReceivedAt).toLocaleString('id-ID')} oleh ${row.lastReceivedBy || 'PIC'}`
                              : undefined
                          }
                          className="hover:bg-slate-50/80 transition-colors"
                        >
                          <td className="py-2.5 px-3 border-r border-slate-200 text-center font-mono text-xs text-slate-500 bg-slate-50/40 tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-3 border-r border-slate-200 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                            {checkDate}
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
                            {row.receivedQty.toLocaleString('id-ID')}
                          </td>
                          <td className="py-2.5 px-4 border-r border-slate-200 text-right font-mono tabular-nums">
                            {row.usedQty !== 0 ? (
                              <span
                                className={`font-medium ${
                                  row.usedQty > 0 ? 'text-amber-800' : 'text-blue-700'
                                }`}
                              >
                                {row.usedQty > 0 ? `-${row.usedQty}` : `+${Math.abs(row.usedQty)}`}
                              </span>
                            ) : (
                              <span className="text-slate-300">0</span>
                            )}
                            {row.inTransitToBoothQty > 0 && (
                              <div className="text-[11px] text-blue-700 font-normal">
                                {row.inTransitToBoothQty} otw Booth
                              </div>
                            )}
                          </td>
                          {showHistoryDateCols &&
                            opnameDates.map((d) => (
                              <td
                                key={d}
                                className="py-2.5 px-3 border-r border-slate-200 text-right font-mono text-xs tabular-nums text-slate-600"
                              >
                                {dateVals[d] !== undefined ? (
                                  dateVals[d].toLocaleString('id-ID')
                                ) : (
                                  <span className="text-slate-300">—</span>
                                )}
                              </td>
                            ))}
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
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100/80 border-t-2 border-slate-300 text-xs font-semibold text-slate-800">
                      <td colSpan={5} className="py-2.5 px-4 border-r border-slate-200 text-right">
                        TOTAL ({filteredRows.length} SKU)
                      </td>
                      <td className="py-2.5 px-4 border-r border-slate-200 text-right font-mono tabular-nums text-sm text-blue-800 bg-blue-50/60">
                        {filteredTotals.inTransit.toLocaleString('id-ID')}
                      </td>
                      <td className="py-2.5 px-4 border-r border-slate-200 text-right font-mono tabular-nums text-sm text-slate-900">
                        {filteredTotals.received.toLocaleString('id-ID')}
                      </td>
                      <td className="py-2.5 px-4 border-r border-slate-200 text-right font-mono tabular-nums text-sm text-amber-800 bg-amber-50/40">
                        <div>{filteredTotals.used.toLocaleString('id-ID')}</div>
                        {filteredTotals.inTransitBooth > 0 && (
                          <div className="text-[11px] font-normal text-blue-700">
                            ({filteredTotals.inTransitBooth.toLocaleString('id-ID')} otw Booth)
                          </div>
                        )}
                      </td>
                      {showHistoryDateCols &&
                        opnameDates.map((d) => (
                          <td
                            key={d}
                            className="py-2.5 px-3 border-r border-slate-200 text-right font-mono text-xs text-slate-500"
                          >
                            —
                          </td>
                        ))}
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-sm text-emerald-900 bg-emerald-50/70">
                        {filteredTotals.sisa.toLocaleString('id-ID')}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {activeSubTab === 'send-to-booth' && canSendToBooth && (
        <div className="space-y-5">
          <form onSubmit={handleSubmitSendToBooth} className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                    <Send className="w-4 h-4 text-slate-800" />
                    Kirim Barang ke Storage Booth
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Pilih Booth tujuan dan jumlah kirim. Stok Storage Event langsung dikunci
                    sebagai <strong>Dalam Perjalanan</strong> agar tidak terkirim ganda hingga PIC
                    Booth mengonfirmasi penerimaan.
                  </p>
                </div>
                <div className="flex items-center gap-2 self-start sm:self-auto">
                  {onOpenStorageBooth && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenStorageBooth(selectedEventBooth?.id || sendTargetBoothId || undefined)
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap"
                    >
                      <Warehouse className="w-3.5 h-3.5" />
                      Buka Storage Booth
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSendQtyMap({});
                      setSendItemNoteMap({});
                      setSendScanFeedback(null);
                      setSendError(null);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset Qty
                  </button>
                </div>
              </div>

              {sendError && (
                <div className="bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 text-xs text-red-800">
                  {sendError}
                </div>
              )}

              {/* Mode Selection: Internal Event vs Transporter */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setSendDeliveryMode('INTERNAL')}
                  className={`p-3.5 rounded-xl border text-left transition-colors ${
                    sendDeliveryMode === 'INTERNAL'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50/70 text-slate-800 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold flex items-center gap-1.5">
                      <Boxes className="w-4 h-4" />
                      Mode Internal Event (Tanpa Kurir)
                    </span>
                    <span
                      className={`text-[11px] font-mono ${
                        sendDeliveryMode === 'INTERNAL' ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      TRF-EV · Langsung
                    </span>
                  </div>
                  <p
                    className={`text-[11px] mt-1 ${
                      sendDeliveryMode === 'INTERNAL' ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    Transfer langsung Storage Event ke Booth lengkap dengan nomor referensi cetak &amp;
                    QR bukti serah-terima.
                  </p>
                </button>

                <button
                  type="button"
                  disabled={!shippingEnabled}
                  onClick={() => shippingEnabled && setSendDeliveryMode('TRANSPORTER')}
                  className={`p-3.5 rounded-xl border text-left transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                    sendDeliveryMode === 'TRANSPORTER'
                      ? 'bg-blue-800 text-white border-blue-800'
                      : 'bg-slate-50/70 text-slate-800 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold flex items-center gap-1.5">
                      <Truck className="w-4 h-4" />
                      Mode Transporter &amp; Resi QR
                    </span>
                    <span
                      className={`text-[11px] font-mono ${
                        sendDeliveryMode === 'TRANSPORTER' ? 'text-blue-200' : 'text-slate-500'
                      }`}
                    >
                      {shippingEnabled ? 'TRP · Tracking & QR' : 'Pengiriman Nonaktif'}
                    </span>
                  </div>
                  <p
                    className={`text-[11px] mt-1 ${
                      sendDeliveryMode === 'TRANSPORTER' ? 'text-blue-100' : 'text-slate-500'
                    }`}
                  >
                    {shippingEnabled
                      ? 'Buat transfer sekaligus resi Pengiriman/Surat Jalan asal Storage Event menuju Booth tujuan.'
                      : 'Aktifkan Menu Pengiriman di pengaturan Event untuk menggunakan kurir Transporter.'}
                  </p>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Booth Tujuan (Aktif)
                  </label>
                  <select
                    required
                    value={sendTargetBoothId}
                    onChange={(e) => setSendTargetBoothId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  >
                    {activeBooths.length === 0 ? (
                      <option value="">Belum ada Booth aktif</option>
                    ) : (
                      activeBooths.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} ({b.code})
                        </option>
                      ))
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    PIC Pengirim Storage Event
                  </label>
                  <input
                    type="text"
                    required
                    value={sendPicName}
                    onChange={(e) => setSendPicName(e.target.value)}
                    placeholder="Nama PIC Event"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Tanggal Pengiriman
                  </label>
                  <input
                    type="date"
                    required
                    value={sendDate}
                    onChange={(e) => setSendDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Catatan Serah-Terima (Opsional)
                  </label>
                  <input
                    type="text"
                    value={sendNotes}
                    onChange={(e) => setSendNotes(e.target.value)}
                    placeholder="Misal: Kloter pagi buka booth"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>
              </div>

              {sendDeliveryMode === 'TRANSPORTER' && shippingEnabled && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Nama Transporter / Runner Event
                    </label>
                    <input
                      type="text"
                      required
                      value={sendCourierName}
                      onChange={(e) => setSendCourierName(e.target.value)}
                      placeholder="Contoh: Tim Runner / Budi"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Kendaraan / Troli / Plat (Opsional)
                    </label>
                    <input
                      type="text"
                      value={sendVehicleLabel}
                      onChange={(e) => setSendVehicleLabel(e.target.value)}
                      placeholder="Contoh: Troli Event / Blind Van"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Item selection & scan validation table */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="p-4 border-b border-slate-200 bg-slate-50/60 space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
                  <div className="flex-1 flex items-center gap-2">
                    <div className="relative flex-1">
                      <ScanBarcode className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        ref={sendScanInputRef}
                        type="text"
                        value={sendScanInput}
                        onChange={(e) => setSendScanInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSendScanSubmit(e);
                          }
                        }}
                        placeholder="Scan Barcode / ketik PLU lalu Enter (+1 pcs tervalidasi stok)..."
                        className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleSendScanSubmit}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
                    >
                      Scan (+1)
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative w-full sm:w-56">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={sendSearch}
                        onChange={(e) => setSendSearch(e.target.value)}
                        placeholder="Cari nama / PLU / barcode..."
                        className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
                      />
                    </div>
                    {sendBoothAllowedSet && (
                      <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-blue-900 bg-blue-50 border border-blue-200 rounded-lg cursor-pointer select-none whitespace-nowrap">
                        <input
                          type="checkbox"
                          checked={sendFilterByBoothCatalog}
                          onChange={(e) => setSendFilterByBoothCatalog(e.target.checked)}
                          className="rounded border-blue-300 text-blue-800"
                        />
                        Hanya SKU Booth ({sendBoothAllowedSet.size})
                      </label>
                    )}
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer select-none whitespace-nowrap">
                      <input
                        type="checkbox"
                        checked={sendOnlyAvailable}
                        onChange={(e) => setSendOnlyAvailable(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      Stok Event &gt; 0
                    </label>
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer select-none whitespace-nowrap">
                      <input
                        type="checkbox"
                        checked={sendOnlySelected}
                        onChange={(e) => setSendOnlySelected(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      Dipilih ({sendDraftSummary.skuCount})
                    </label>
                  </div>
                </div>

                {sendScanFeedback && (
                  <div
                    className={`px-3 py-2 rounded-lg text-xs border ${
                      sendScanFeedback.type === 'ok'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-red-50 border-red-200 text-red-800'
                    }`}
                  >
                    {sendScanFeedback.message}
                  </div>
                )}
              </div>

              {sendFilteredRows.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <Info className="w-7 h-7 text-slate-300 mx-auto" />
                  <div className="text-sm font-medium text-slate-800">
                    Tidak ada SKU yang memiliki Sisa Stok Event sesuai filter saat ini
                  </div>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Konfirmasi penerimaan barang dari Storage Toko terlebih dahulu di tab Stok &amp;
                    Penerimaan agar stok Storage Event tersedia untuk dikirim ke Booth.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto touch-auto overscroll-auto stock-scroll">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                        <th className="py-2.5 px-3 border-r border-slate-200 w-12 text-center">No</th>
                        <th className="py-2.5 px-3 border-r border-slate-200 min-w-[140px]">
                          Barcode / PLU
                        </th>
                        <th className="py-2.5 px-3 border-r border-slate-200 min-w-[200px]">
                          Nama Barang
                        </th>
                        <th className="py-2.5 px-3 border-r border-slate-200 text-right bg-emerald-50/50 text-emerald-900 min-w-[125px]">
                          Stok Event Tersedia
                        </th>
                        <th className="py-2.5 px-3 border-r border-slate-200 text-right bg-blue-50/40 text-blue-900 min-w-[165px]">
                          Qty Kirim ke Booth
                        </th>
                        <th className="py-2.5 px-3 min-w-[170px]">Catatan Item</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {sendFilteredRows.map((row, idx) => {
                        const rawVal = sendQtyMap[row.id] ?? '';
                        const numericVal = Math.max(0, Math.round(Number(rawVal || 0) || 0));
                        const overLimit = numericVal > row.sisaQty;
                        return (
                          <tr
                            key={row.id}
                            className={
                              overLimit
                                ? 'bg-red-50/60'
                                : numericVal > 0
                                ? 'bg-blue-50/30'
                                : 'hover:bg-slate-50/80'
                            }
                          >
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
                            <td className="py-2 px-3 border-r border-slate-200 text-right font-mono tabular-nums bg-emerald-50/20">
                              <span
                                className={`font-semibold ${
                                  row.sisaQty > 0 ? 'text-emerald-800' : 'text-slate-400'
                                }`}
                              >
                                {row.sisaQty.toLocaleString('id-ID')} pcs
                              </span>
                              {row.inTransitToBoothQty > 0 && (
                                <div className="text-[10px] text-blue-700">
                                  {row.inTransitToBoothQty} dlm perjalanan
                                </div>
                              )}
                            </td>
                            <td className="py-2 px-3 border-r border-slate-200 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  disabled={row.sisaQty <= 0 && numericVal === 0}
                                  value={rawVal}
                                  onChange={(e) => {
                                    const cleaned = e.target.value.replace(/[^\d]/g, '');
                                    if (!cleaned) {
                                      setSendQtyMap((p) => {
                                        const next = { ...p };
                                        delete next[row.id];
                                        return next;
                                      });
                                      return;
                                    }
                                    const n = Math.min(row.sisaQty, Math.max(0, Number(cleaned)));
                                    setSendQtyMap((p) => ({ ...p, [row.id]: String(n) }));
                                  }}
                                  placeholder="0"
                                  className={`w-20 px-2 py-1 text-right font-mono font-semibold bg-white border rounded focus:outline-none ${
                                    overLimit
                                      ? 'border-red-500 text-red-700'
                                      : 'border-slate-300 focus:border-slate-900'
                                  }`}
                                />
                                {row.sisaQty > 0 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSendQtyMap((p) => ({
                                        ...p,
                                        [row.id]: String(row.sisaQty),
                                      }))
                                    }
                                    className="px-2 py-1 text-[10px] font-semibold text-slate-700 bg-slate-100 border border-slate-200 rounded hover:bg-slate-200"
                                  >
                                    Max
                                  </button>
                                )}
                              </div>
                            </td>
                            <td className="py-2 px-3">
                              <input
                                type="text"
                                value={sendItemNoteMap[row.id] || ''}
                                onChange={(e) =>
                                  setSendItemNoteMap((p) => ({
                                    ...p,
                                    [row.id]: e.target.value,
                                  }))
                                }
                                placeholder="Keterangan (opsional)"
                                className="w-full px-2 py-1 text-xs bg-white border border-slate-200 rounded focus:outline-none focus:border-slate-900"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-slate-600">
                  Dipilih: <strong className="text-slate-900">{sendDraftSummary.skuCount} SKU</strong> ·
                  Total Kirim:{' '}
                  <strong className="text-blue-800 font-mono">
                    {sendDraftSummary.totalQty.toLocaleString('id-ID')} pcs
                  </strong>{' '}
                  · Tujuan:{' '}
                  <strong className="text-slate-900">
                    {activeBooths.find((b) => b.id === sendTargetBoothId)?.name || '—'}
                  </strong>
                </div>
                <button
                  type="submit"
                  disabled={
                    sendSubmitting ||
                    sendDraftSummary.skuCount === 0 ||
                    sendDraftSummary.hasOverLimit ||
                    !sendTargetBoothId
                  }
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <Send className="w-4 h-4" />
                  {sendSubmitting ? 'Mengirim ke Booth...' : 'Tinjau Pengiriman ke Booth'}
                </button>
              </div>
            </div>
          </form>

          {/* Daftar Pengiriman Event -> Booth (In-Transit Tracking, QR/Proof, & Cancellation) */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Daftar Pengiriman Event → Booth ({filteredEventToBoothTransfers.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Kiriman berstatus <strong>Dalam Perjalanan</strong> mengunci stok Event hingga
                  dikonfirmasi Booth atau dibatalkan.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto">
                {(
                  [
                    ['ALL', 'Semua'],
                    ['IN_TRANSIT', `Dalam Perjalanan (${activeEventToBoothTransfers.length})`],
                    ['COMPLETED', 'Diterima Booth'],
                    ['CANCELLED', 'Dibatalkan'],
                  ] as ReadonlyArray<readonly [SendTransferFilter, string]>
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setSendTransferFilter(k)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      sendTransferFilter === k
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {filteredEventToBoothTransfers.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Belum ada riwayat pengiriman barang dari Storage Event ke Booth pada filter ini.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {filteredEventToBoothTransfers.map((trf) => {
                  const isInTransit =
                    trf.status === 'IN_TRANSIT' || trf.status === 'PARTIAL_RECEIVED';
                  const isCancelled = trf.status === 'CANCELLED';
                  const isCompleted =
                    trf.status === 'COMPLETED' || trf.status === 'RECEIVED_WITH_DISCREPANCY';
                  const isCancellingThis = cancelTargetTransferId === trf.id;

                  return (
                    <div
                      key={trf.id}
                      className={`p-4 space-y-2.5 ${isInTransit ? 'bg-blue-50/30' : ''}`}
                    >
                      <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono font-bold text-slate-900">
                              {trf.docNumber}
                            </span>
                            <span className="text-slate-400">·</span>
                            <span
                              className={`font-semibold ${
                                isInTransit
                                  ? 'text-blue-800'
                                  : isCancelled
                                  ? 'text-red-700'
                                  : 'text-emerald-700'
                              }`}
                            >
                              {isInTransit
                                ? 'Dalam Perjalanan (Stok Terkunci)'
                                : isCancelled
                                ? 'Dibatalkan (Stok Kembali ke Event)'
                                : trf.status === 'RECEIVED_WITH_DISCREPANCY'
                                ? 'Diterima Booth (Ada Selisih)'
                                : 'Diterima Booth Lengkap'}
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="text-slate-600">
                              {trf.deliveryMode === 'TRANSPORTER'
                                ? `Via Transporter${
                                    trf.linkedShipmentResi ? ` (${trf.linkedShipmentResi})` : ''
                                  }`
                                : 'Internal Event (Tanpa Kurir)'}
                            </span>
                          </div>

                          <div className="text-xs text-slate-700">
                            {trf.fromLocationName} →{' '}
                            <strong>
                              {booths.find((b) => b.id === trf.toLocationId)?.name ||
                                trf.toLocationName}
                            </strong>{' '}
                            · Tgl <span className="font-mono">{trf.transferDate}</span> · PIC Kirim:{' '}
                            <strong>{trf.senderName}</strong>
                            {trf.dispatchProof?.notes ? ` · "${trf.dispatchProof.notes}"` : ''}
                          </div>

                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {trf.items.map((line, idx) => (
                              <span
                                key={`${line.productId}-${idx}`}
                                className="px-2 py-0.5 text-[11px] bg-white border border-slate-200 rounded text-slate-700 font-mono"
                              >
                                {line.namaBarang} · <strong>{line.qtySent} pcs</strong>
                                {isCompleted && line.qtyReceived !== line.qtySent
                                  ? ` (terima ${line.qtyReceived})`
                                  : ''}
                              </span>
                            ))}
                          </div>

                          {isCompleted && trf.receiptProof && (
                            <div className="text-[11px] text-emerald-700">
                              Diterima oleh <strong>{trf.receiptProof.receivedByName}</strong> (
                              {trf.receiptProof.bastNo})
                              {trf.receiptProof.notes ? ` · "${trf.receiptProof.notes}"` : ''}
                            </div>
                          )}

                          {isCancelled && trf.cancelInfo && (
                            <div className="text-[11px] text-red-700">
                              Dibatalkan oleh {trf.cancelInfo.cancelledByName}: &ldquo;
                              {trf.cancelInfo.reason}&rdquo;
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setProofTransfer(trf)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            Bukti / QR
                          </button>
                          {isInTransit && onCancelEventToBoothTransfer && (
                            <button
                              type="button"
                              onClick={() => {
                                setCancelTargetTransferId(isCancellingThis ? null : trf.id);
                                setCancelReason('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 whitespace-nowrap"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              Batalkan Kiriman
                            </button>
                          )}
                        </div>
                      </div>

                      {isCancellingThis && onCancelEventToBoothTransfer && (
                        <div className="pt-2.5 border-t border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                          <input
                            type="text"
                            value={cancelReason}
                            onChange={(e) => setCancelReason(e.target.value)}
                            placeholder="Alasan pembatalan (stok otomatis kembali ke Storage Event)..."
                            className="flex-1 px-3 py-1.5 text-xs bg-white border border-red-300 rounded-lg focus:outline-none focus:border-red-600"
                          />
                          <div className="flex items-center gap-1.5 justify-end">
                            <button
                              type="button"
                              onClick={() => setCancelTargetTransferId(null)}
                              className="px-2.5 py-1.5 text-xs text-slate-600 bg-white border border-slate-300 rounded-lg"
                            >
                              Tutup
                            </button>
                            <button
                              type="button"
                              disabled={cancellingTransferId === trf.id}
                              onClick={async () => {
                                setCancellingTransferId(trf.id);
                                try {
                                  await onCancelEventToBoothTransfer(
                                    trf,
                                    cancelReason.trim() || 'Dibatalkan PIC Storage Event'
                                  );
                                  setCancelTargetTransferId(null);
                                  setCancelReason('');
                                  setBannerSuccess(
                                    `Pengiriman ${trf.docNumber} dibatalkan. Stok otomatis dikembalikan ke Sisa Stok Event.`
                                  );
                                } finally {
                                  setCancellingTransferId(null);
                                }
                              }}
                              className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50"
                            >
                              {cancellingTransferId === trf.id
                                ? 'Membatalkan...'
                                : 'Konfirmasi Batal & Kembalikan Stok'}
                            </button>
                          </div>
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

      {activeSubTab === 'daily-opname' && (
        <form onSubmit={handleSaveOpname} className="space-y-4">
          {/* Opname Session Header */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Input Stok Harian Storage Event
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Hitung sisa fisik barang yang masih tersedia di Storage Event hari ini (setelah
                  pengiriman dari Toko &amp; distribusi ke Booth), lalu simpan untuk memperbarui{' '}
                  <strong>Sisa Stok Event</strong>.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={handleExportDailyReportExcel}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Laporan Harian (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={handleExportDailyReportCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Ekspor (.csv)
                </button>
                <button
                  type="button"
                  onClick={handlePrefillStockedFromSystem}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap"
                >
                  Isi Sisa = Stok Sistem
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFisikMap({});
                    setNoteMap({});
                    setScanFeedback(null);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Kosongkan
                </button>
              </div>
            </div>

            {opnameError && (
              <div className="bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 text-xs text-red-800">
                {opnameError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Tanggal Stok Harian
                </label>
                <input
                  type="date"
                  required
                  value={opnameDate}
                  onChange={(e) => setOpnameDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Shift / Waktu Hitung
                </label>
                <select
                  value={shiftLabel}
                  onChange={(e) => setShiftLabel(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                >
                  {EVENT_SHIFT_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nama PIC Storage Event
                </label>
                <input
                  type="text"
                  required
                  value={countedBy}
                  onChange={(e) => setCountedBy(e.target.value)}
                  placeholder="Nama petugas hitung"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Catatan Sesi (Opsional)
                </label>
                <input
                  type="text"
                  value={sessionNotes}
                  onChange={(e) => setSessionNotes(e.target.value)}
                  placeholder="Misal: Tutup hari ke-1"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>
            </div>
          </div>

          {/* Scan & Filter Bar */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 space-y-3 bg-slate-50/50">
              <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
                <div className="flex-1 flex items-center gap-2">
                  <div className="relative flex-1">
                    <ScanBarcode className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      ref={scanInputRef}
                      type="text"
                      value={scanInput}
                      onChange={(e) => setScanInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleScanSubmit(e);
                        }
                      }}
                      placeholder="Scan Barcode / ketik PLU lalu tekan Enter..."
                      className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleScanSubmit}
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
                  >
                    Cari / Scan
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setScanMode('increment')}
                      className={`px-2.5 py-1 text-xs font-medium rounded ${
                        scanMode === 'increment'
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Scan (+{Math.max(1, Math.round(Number(scanStepInput) || 1))})
                    </button>
                    <button
                      type="button"
                      onClick={() => setScanMode('focus')}
                      className={`px-2.5 py-1 text-xs font-medium rounded ${
                        scanMode === 'focus'
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Fokus Baris
                    </button>
                  </div>

                  {scanMode === 'increment' && (
                    <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg px-2 py-1">
                      <span className="text-[11px] text-slate-500">Qty:</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={scanStepInput}
                        onChange={(e) =>
                          setScanStepInput(e.target.value.replace(/[^\d]/g, '').slice(0, 4))
                        }
                        onBlur={() => {
                          if (!scanStepInput.trim() || Number(scanStepInput) < 1) {
                            setScanStepInput('1');
                          }
                        }}
                        className="w-10 text-xs font-mono text-right text-slate-900 focus:outline-none"
                      />
                    </div>
                  )}

                  {lastScanUndo && (
                    <button
                      type="button"
                      onClick={() => {
                        setFisikMap((prev) => {
                          const copy = { ...prev };
                          if (lastScanUndo.prevRaw === undefined) {
                            delete copy[lastScanUndo.itemId];
                          } else {
                            copy[lastScanUndo.itemId] = lastScanUndo.prevRaw;
                          }
                          return copy;
                        });
                        setLastScanUndo(null);
                        setScanFeedback(null);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100"
                    >
                      <Undo2 className="w-3.5 h-3.5" />
                      Undo
                    </button>
                  )}
                </div>
              </div>

              {scanFeedback && (
                <div
                  className={`px-3 py-2 rounded-lg text-xs border ${
                    scanFeedback.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-red-50 border-red-200 text-red-800'
                  }`}
                >
                  {scanFeedback.message}
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative w-full sm:w-64">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={opnameSearch}
                      onChange={(e) => setOpnameSearch(e.target.value)}
                      placeholder="Filter nama / PLU / barcode..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-700"
                    />
                  </div>
                  {pastOpnameDates.length > 0 && (
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer select-none whitespace-nowrap">
                      <input
                        type="checkbox"
                        checked={showHistoryDateCols}
                        onChange={(e) => setShowHistoryDateCols(e.target.checked)}
                        className="rounded border-slate-300 text-emerald-700"
                      />
                      Kolom Riwayat Tanggal ({pastOpnameDates.length})
                    </label>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      ['all', 'Semua SKU'],
                      ['has_stock', 'Ada Stok Event (>0)'],
                      ['counted', `Sudah Diisi (${opnameSummary.counted})`],
                      ['uncounted', 'Belum Diisi'],
                    ] as ReadonlyArray<readonly [OpnameFilterMode, string]>
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setOpnameFilter(key)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        opnameFilter === key
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto touch-auto overscroll-auto stock-scroll">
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
                    <th className="py-2.5 px-3 border-r border-slate-200 text-right min-w-[95px]">
                      Diterima
                    </th>
                    {showHistoryDateCols &&
                      pastOpnameDates.map((d) => (
                        <th
                          key={d}
                          className="py-2.5 px-3 border-r border-slate-200 text-right bg-slate-100/50 text-slate-600 min-w-[92px] whitespace-nowrap"
                          title={`Stok fisik tercatat tanggal ${d}`}
                        >
                          {formatShortDateLabel(d)}
                        </th>
                      ))}
                    <th className="py-2.5 px-3 border-r border-slate-200 text-right bg-slate-100/70 min-w-[105px]">
                      Stok Sistem
                    </th>
                    <th className="py-2.5 px-3 border-r border-slate-200 text-right bg-emerald-50/70 text-emerald-900 min-w-[135px] whitespace-nowrap">
                      Sisa Fisik ({formatShortDateLabel(opnameDate)})
                    </th>
                    <th className="py-2.5 px-3 border-r border-slate-200 text-right min-w-[95px]">
                      Selisih
                    </th>
                    <th className="py-2.5 px-3 min-w-[160px]">Catatan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {opnameFilteredRows.map((row, idx) => {
                    const draftRaw = fisikMap[row.id] ?? '';
                    const draftNum = getDraftFisik(row.id);
                    const diff = draftNum !== null ? draftNum - row.sisaQty : null;
                    const highlighted = lastHighlightedId === row.id;
                    const dateVals = fisikByDateByRowId.get(row.id) || {};
                    return (
                      <tr
                        key={row.id}
                        ref={(el) => {
                          rowRefs.current[row.id] = el;
                        }}
                        className={`transition-colors ${
                          highlighted ? 'bg-emerald-50/70' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="py-2 px-3 border-r border-slate-200 text-center font-mono text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-3 border-r border-slate-200 font-mono text-[11px] text-slate-700 whitespace-nowrap tabular-nums">
                          {opnameDate}
                        </td>
                        <td className="py-2 px-3 border-r border-slate-200 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                          <div>{row.barcode || '—'}</div>
                          {row.plu && <div className="text-slate-400">PLU {row.plu}</div>}
                        </td>
                        <td className="py-2 px-3 border-r border-slate-200 font-medium text-slate-900">
                          {row.namaBarang}
                        </td>
                        <td className="py-2 px-3 border-r border-slate-200 text-right font-mono tabular-nums text-slate-600">
                          {row.receivedQty}
                        </td>
                        {showHistoryDateCols &&
                          pastOpnameDates.map((d) => (
                            <td
                              key={d}
                              className="py-2 px-3 border-r border-slate-200 text-right font-mono tabular-nums text-slate-600 bg-slate-50/40"
                            >
                              {dateVals[d] !== undefined ? (
                                dateVals[d].toLocaleString('id-ID')
                              ) : (
                                <span className="text-slate-300">—</span>
                              )}
                            </td>
                          ))}
                        <td className="py-2 px-3 border-r border-slate-200 text-right font-mono tabular-nums font-semibold text-slate-900 bg-slate-50/60">
                          {row.sisaQty}
                        </td>
                        <td className="py-2 px-3 border-r border-slate-200 text-right bg-emerald-50/20">
                          <input
                            ref={(el) => {
                              fisikInputRefs.current[row.id] = el;
                            }}
                            type="text"
                            inputMode="numeric"
                            value={draftRaw}
                            onChange={(e) => {
                              const cleaned = e.target.value.replace(/[^\d]/g, '');
                              setFisikMap((prev) => ({ ...prev, [row.id]: cleaned }));
                            }}
                            placeholder="Isi sisa"
                            className="w-24 px-2 py-1 text-right font-mono font-semibold bg-white border border-emerald-300 rounded focus:outline-none focus:border-emerald-700"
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
                              setNoteMap((prev) => ({ ...prev, [row.id]: e.target.value }))
                            }
                            placeholder="Misal: kirim ke Booth 1"
                            className="w-full px-2 py-1 text-xs bg-white border border-slate-200 rounded focus:outline-none focus:border-emerald-700"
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
                Terisi: <strong className="text-slate-900">{opnameSummary.counted} SKU</strong> ·
                Total Sisa Fisik:{' '}
                <strong className="text-emerald-800">
                  {opnameSummary.totalFisik.toLocaleString('id-ID')} pcs
                </strong>{' '}
                · Selisih/Terpakai:{' '}
                <strong className="text-amber-800">
                  {opnameSummary.totalVariance > 0
                    ? `+${opnameSummary.totalVariance}`
                    : opnameSummary.totalVariance}{' '}
                  pcs
                </strong>
              </div>
              <button
                type="submit"
                disabled={opnameSummary.counted === 0}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <Check className="w-4 h-4" />
                Tinjau Stok Harian Storage Event
              </button>
            </div>
          </div>
        </form>
      )}

      {activeSubTab === 'history' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Riwayat Stok Harian Storage Event
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Arsip perhitungan fisik harian dan sisa stok Storage Event per tanggal.
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Cari ref, tanggal, PIC..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-emerald-700"
              />
            </div>
          </div>

          {filteredHistory.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Calendar className="w-7 h-7 text-slate-300 mx-auto" />
              <div className="text-sm font-medium text-slate-800">
                Belum ada riwayat Stok Harian Storage Event
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Buka tab <strong>Stok Harian Storage Event</strong> untuk mencatat sisa fisik barang
                yang tersedia di Storage Event hari ini.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {filteredHistory.map((session) => {
                const isExpanded = expandedSessionId === session.id;
                const totalFisikSession = session.lines.reduce((s, l) => s + l.fisik, 0);
                return (
                  <div key={session.id} className="p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-slate-900">
                            {session.referenceNo}
                          </span>
                          <span className="px-2 py-0.5 text-[11px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200 rounded">
                            {session.opnameDate} · {session.shiftLabel}
                          </span>
                          <span className="text-xs text-slate-600">
                            PIC: <strong>{session.countedBy}</strong>
                          </span>
                        </div>
                        <div className="text-xs text-slate-500">
                          {session.totalSkuCounted} SKU dihitung · Total Sisa Fisik:{' '}
                          <strong className="text-slate-900">
                            {totalFisikSession.toLocaleString('id-ID')} pcs
                          </strong>
                          {session.totalShortage > 0 && (
                            <span className="ml-2 text-amber-800">
                              · Keluar/Kurang: -{session.totalShortage} pcs
                            </span>
                          )}
                          {session.notes && ` · "${session.notes}"`}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleExportSessionCsv(session)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                        >
                          <Download className="w-3.5 h-3.5" />
                          CSV
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedSessionId(isExpanded ? null : session.id)
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
                        >
                          {isExpanded ? 'Tutup' : 'Rincian'}
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                        {onDeleteOpnameSession && (
                          <button
                            type="button"
                            onClick={() => onDeleteOpnameSession(session.id)}
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg"
                            aria-label={`Hapus ${session.referenceNo}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="overflow-x-auto border border-slate-200 rounded-lg">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                              <th className="py-2 px-3 whitespace-nowrap">Tanggal</th>
                              <th className="py-2 px-3">Barcode / PLU</th>
                              <th className="py-2 px-3">Nama Barang</th>
                              <th className="py-2 px-3 text-right">Sistem</th>
                              <th className="py-2 px-3 text-right">Fisik Tersisa</th>
                              <th className="py-2 px-3 text-right">Selisih</th>
                              <th className="py-2 px-3">Catatan</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {session.lines.map((line) => (
                              <tr key={line.itemId}>
                                <td className="py-2 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                                  {session.opnameDate}
                                </td>
                                <td className="py-2 px-3 font-mono text-[11px] text-slate-600">
                                  {line.barcode || line.plu || '—'}
                                </td>
                                <td className="py-2 px-3 font-medium text-slate-900">
                                  {line.namaBarang}
                                </td>
                                <td className="py-2 px-3 text-right font-mono">{line.systemSisa}</td>
                                <td className="py-2 px-3 text-right font-mono font-semibold text-emerald-800">
                                  {line.fisik}
                                </td>
                                <td className="py-2 px-3 text-right font-mono">
                                  {line.selisih > 0 ? `+${line.selisih}` : line.selisih}
                                </td>
                                <td className="py-2 px-3 text-slate-500">{line.note || '—'}</td>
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
      )}

      {/* Bukti Transfer / QR Modal (Event -> Booth) */}
      {proofTransfer && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Bukti Transfer Event → Booth
                </h3>
                <p className="text-xs font-mono text-slate-500">{proofTransfer.docNumber}</p>
              </div>
              <button
                type="button"
                onClick={() => setProofTransfer(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="flex flex-col sm:flex-row items-center gap-4 bg-slate-50 border border-slate-200 rounded-xl p-4">
                {proofQrDataUrl && (
                  <img
                    src={proofQrDataUrl}
                    alt={`QR ${proofTransfer.linkedShipmentResi || proofTransfer.docNumber}`}
                    className="w-28 h-28 rounded-lg border border-slate-200 bg-white p-1 shrink-0"
                  />
                )}
                <div className="space-y-1 text-xs min-w-0">
                  <div className="font-mono font-bold text-slate-900">
                    Ref: {proofTransfer.docNumber}
                  </div>
                  {proofTransfer.linkedShipmentResi && (
                    <div className="font-mono font-semibold text-blue-800">
                      Resi Transporter: {proofTransfer.linkedShipmentResi}
                    </div>
                  )}
                  <div className="text-slate-700">
                    Asal: <strong>{proofTransfer.fromLocationName}</strong>
                  </div>
                  <div className="text-slate-700">
                    Tujuan:{' '}
                    <strong>
                      {booths.find((b) => b.id === proofTransfer.toLocationId)?.name ||
                        proofTransfer.toLocationName}
                    </strong>
                  </div>
                  <div className="text-slate-600">
                    Tgl: <span className="font-mono">{proofTransfer.transferDate}</span> · PIC Kirim:{' '}
                    <strong>{proofTransfer.senderName}</strong>
                  </div>
                  {proofTransfer.dispatchProof?.suratJalanNo && (
                    <div className="text-slate-500 font-mono">
                      SJ: {proofTransfer.dispatchProof.suratJalanNo}
                    </div>
                  )}
                </div>
              </div>

              <div className="border border-slate-200 rounded-lg overflow-hidden max-h-56 overflow-y-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2 px-3">Barang</th>
                      <th className="py-2 px-3 text-right">Qty Kirim</th>
                      <th className="py-2 px-3 text-right">Diterima</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {proofTransfer.items.map((l, idx) => (
                      <tr key={`${l.productId}-${idx}`}>
                        <td className="py-2 px-3">
                          <div className="font-medium text-slate-900">{l.namaBarang}</div>
                          <div className="text-[11px] font-mono text-slate-400">
                            {l.barcode || l.plu || '—'}
                          </div>
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-semibold">
                          {l.qtySent} pcs
                        </td>
                        <td className="py-2 px-3 text-right font-mono">
                          {proofTransfer.status === 'IN_TRANSIT'
                            ? 'Pending Booth'
                            : `${l.qtyReceived} pcs`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Cetak Bukti
                </button>
                <button
                  type="button"
                  onClick={() => setProofTransfer(null)}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PIC Storage Event Receipt Modal */}
      <StorageEventReceiptModal
        shipment={receiptTargetShipment}
        catalogItems={catalogOptions}
        defaultPicName={defaultPicName}
        onConfirm={(sh, payload) => {
          if (pendingDirectOutboundIdsTarget && pendingDirectOutboundIdsTarget.length > 0) {
            onConfirmDirectOutboundReceipt?.(pendingDirectOutboundIdsTarget, sh, payload);
            setBannerSuccess(
              `Penerimaan barang dari Storage Toko (${sh.resi}) dikonfirmasi oleh ${payload.receivedByName}. Stok Storage Event bertambah.`
            );
          } else {
            onConfirmEventReceipt(sh, payload);
            setBannerSuccess(
              `Resi ${sh.resi} berhasil diterima oleh ${payload.receivedByName}. Status pengiriman selesai dan stok Storage Event bertambah.`
            );
          }
          setReceiptTargetShipment(null);
          setPendingDirectOutboundIdsTarget(null);
        }}
        onClose={() => {
          setReceiptTargetShipment(null);
          setPendingDirectOutboundIdsTarget(null);
        }}
      />

      <InputReviewModal
        review={reviewPayload}
        isSubmitting={sendSubmitting}
        onClose={() => setReviewPayload(null)}
      />
    </div>
  );
};
