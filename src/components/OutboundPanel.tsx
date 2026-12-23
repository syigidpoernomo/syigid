import React, { useEffect, useMemo, useState } from 'react';
import {
  PackageMinus,
  AlertTriangle,
  CheckCircle2,
  Truck,
  Search,
  ArrowUpRight,
  FileText,
  ArrowRightLeft,
  Layers,
  X,
  Download,
  ScanBarcode,
} from 'lucide-react';
import type {
  ComputedStockItem,
  CourierShipment,
  DateColumnsConfig,
  OutboundRecord,
  ShipmentDestinationType,
} from '../types/stock';
import type { WarehouseLocation } from '../types/multiStorage';
import { formatIsoToSlot } from '../utils/stockEngine';
import {
  SuratJalanModal,
  buildSuratJalanFromOutbounds,
  type SuratJalanDocumentData,
} from './SuratJalanModal';
import { InputReviewModal, type ReviewPayload } from './InputReviewModal';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { exportOutboundRecapExcel, type RecapRange } from '../utils/opsExport';

interface OutboundPanelProps {
  computedItems: ComputedStockItem[];
  dateConfig: DateColumnsConfig;
  outbounds: OutboundRecord[];
  shipments?: CourierShipment[];
  preselectedItemId?: string | null;
  booths?: WarehouseLocation[];
  isCloudSignedIn?: boolean;
  onRecordOutbound: (payload: {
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
  }) => void;
  onRecordBulkOutbound?: (payload: {
    items: Array<{ itemId: string; qty: number }>;
    dateSlot: string;
    recipient: string;
    notes: string;
    openCourierAfter: boolean;
    destinationStorage?: ShipmentDestinationType;
    bypassToBooth?: boolean;
    targetBoothId?: string;
    targetBoothName?: string;
  }) => OutboundRecord[];
  onDispatchCourier: (outbound: OutboundRecord) => void;
  onOpenStorageEvent?: () => void;
  shippingEnabled?: boolean;
}

export const OutboundPanel: React.FC<OutboundPanelProps> = ({
  computedItems,
  dateConfig,
  outbounds,
  shipments = [],
  preselectedItemId,
  booths = [],
  isCloudSignedIn = false,
  onRecordOutbound,
  onRecordBulkOutbound,
  onDispatchCourier,
  onOpenStorageEvent,
  shippingEnabled = true,
}) => {
  const [entryMode, setEntryMode] = useState<'single' | 'bulk'>('bulk');
  const [selectedItemId, setSelectedItemId] = useState<string>(
    preselectedItemId || computedItems[0]?.id || ''
  );
  const todayIso = new Date().toISOString().slice(0, 10);
  const [dateSlot, setDateSlot] = useState<string>(
    dateConfig.outDates[0] || formatIsoToSlot(todayIso)
  );
  const [customDateIso, setCustomDateIso] = useState<string>(
    dateConfig.eventStartDate || todayIso
  );
  const [qtyInput, setQtyInput] = useState<string>('1');
  const parsedQty = useMemo(() => {
    if (qtyInput.trim() === '') return 0;
    const n = Number(qtyInput);
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.round(n));
  }, [qtyInput]);

  // Bulk multi-item state
  const [bulkSearch, setBulkSearch] = useState('');
  const [bulkBrandFilter, setBulkBrandFilter] = useState<string>('ALL');
  const [bulkOnlyAvailable, setBulkOnlyAvailable] = useState(true);
  const [bulkOnlySelected, setBulkOnlySelected] = useState(false);
  const [bulkQtyMap, setBulkQtyMap] = useState<Record<string, string>>({});
  const [singleSearch, setSingleSearch] = useState('');
  const [lastBatchRecords, setLastBatchRecords] = useState<OutboundRecord[]>([]);

  const [recipient, setRecipient] = useState('');
  const [destinationStorage, setDestinationStorage] = useState<'STORAGE_EVENT' | 'LAINNYA'>('STORAGE_EVENT');
  const [bypassToBooth, setBypassToBooth] = useState(false);
  const [targetBoothId, setTargetBoothId] = useState<string>(booths[0]?.id || '__manual__');
  const [manualBoothName, setManualBoothName] = useState('');
  const [notes, setNotes] = useState('');
  const [openCourierAfter, setOpenCourierAfter] = useState(false);
  const [allowOverdraw, setAllowOverdraw] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [historyQuery, setHistoryQuery] = useState('');
  const [selectedOutboundIds, setSelectedOutboundIds] = useState<string[]>([]);
  const [suratJalanDoc, setSuratJalanDoc] = useState<SuratJalanDocumentData | null>(null);
  const [reviewPayload, setReviewPayload] = useState<ReviewPayload | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanToast, setScanToast] = useState<string | null>(null);
  const [exportRange, setExportRange] = useState<RecapRange>('DAILY');

  useEffect(() => {
    if (booths.length > 0 && (targetBoothId === '__manual__' || !booths.some((b) => b.id === targetBoothId))) {
      setTargetBoothId(booths[0].id);
    }
  }, [booths, targetBoothId]);

  useEffect(() => {
    if (
      dateSlot !== '__custom__' &&
      !dateConfig.outDates.includes(dateSlot) &&
      dateConfig.outDates[0]
    ) {
      setDateSlot(dateConfig.outDates[0]);
    }
  }, [dateConfig.outDates, dateSlot]);

  useEffect(() => {
    if (preselectedItemId) {
      setSelectedItemId(preselectedItemId);
      setEntryMode('single');
    } else if (!selectedItemId && computedItems[0]) {
      setSelectedItemId(computedItems[0].id);
    }
  }, [preselectedItemId, computedItems, selectedItemId]);

  // Keep selected IDs in sync with existing outbounds
  useEffect(() => {
    const validIds = new Set(outbounds.map((o) => o.id));
    setSelectedOutboundIds((prev) => prev.filter((id) => validIds.has(id)));
  }, [outbounds]);

  const selectedItem = useMemo(
    () => computedItems.find((i) => i.id === selectedItemId),
    [computedItems, selectedItemId]
  );

  const singleFilteredItems = useMemo(() => {
    const q = singleSearch.trim().toLowerCase();
    if (!q) return computedItems;
    return computedItems.filter(
      (item) =>
        item.namaBarang.toLowerCase().includes(q) ||
        item.barcode.toLowerCase().includes(q) ||
        item.plu.toLowerCase().includes(q)
    );
  }, [computedItems, singleSearch]);

  const selectedBypassBooth = useMemo(
    () =>
      bypassToBooth && targetBoothId !== '__manual__'
        ? booths.find((b) => b.id === targetBoothId) || null
        : null,
    [bypassToBooth, targetBoothId, booths]
  );

  const bypassItemOutsideBoothCatalog = Boolean(
    selectedBypassBooth?.allowedItemIds &&
      selectedItem &&
      !selectedBypassBooth.allowedItemIds.includes(selectedItem.id)
  );

  // Brand prefix options for quick bulk filtering
  const bulkBrandOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const it of computedItems) {
      const firstWord = (it.namaBarang || '')
        .trim()
        .split(/\s+/)[0]
        ?.replace(/[^a-zA-Z0-9&-]/g, '')
        .toUpperCase();
      if (firstWord && firstWord.length >= 2) {
        counts.set(firstWord, (counts.get(firstWord) || 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort((a, b) =>
      a[0].localeCompare(b[0], 'id-ID', { sensitivity: 'base', numeric: true })
    );
  }, [computedItems]);

  const bulkFilteredItems = useMemo(() => {
    const q = bulkSearch.trim().toLowerCase();
    const prefix = bulkBrandFilter !== 'ALL' ? bulkBrandFilter.toUpperCase() : '';
    return computedItems.filter((item) => {
      const qtyDraft = Math.max(0, Math.round(Number(bulkQtyMap[item.id] || 0) || 0));
      if (bulkOnlySelected && qtyDraft <= 0) return false;
      if (bulkOnlyAvailable && item.sisa <= 0 && qtyDraft <= 0) return false;
      if (prefix) {
        const nameUpper = (item.namaBarang || '').trim().toUpperCase();
        const firstWord = nameUpper.split(/\s+/)[0]?.replace(/[^a-zA-Z0-9&-]/g, '') || '';
        if (firstWord !== prefix && !nameUpper.startsWith(prefix)) return false;
      }
      if (!q) return true;
      return (
        item.namaBarang.toLowerCase().includes(q) ||
        item.plu.toLowerCase().includes(q) ||
        item.barcode.toLowerCase().includes(q)
      );
    });
  }, [computedItems, bulkSearch, bulkBrandFilter, bulkOnlyAvailable, bulkOnlySelected, bulkQtyMap]);

  const bulkSelection = useMemo(() => {
    const lines: Array<{ item: ComputedStockItem; qty: number; isOver: boolean; outsideBooth: boolean }> = [];
    let totalQty = 0;
    let overCount = 0;
    let outsideBoothCount = 0;
    for (const item of computedItems) {
      const raw = bulkQtyMap[item.id];
      const qty = raw !== undefined && raw.trim() !== '' ? Math.max(0, Math.round(Number(raw) || 0)) : 0;
      if (qty <= 0) continue;
      const isOver = qty > item.sisa;
      const outsideBooth = Boolean(
        selectedBypassBooth?.allowedItemIds && !selectedBypassBooth.allowedItemIds.includes(item.id)
      );
      lines.push({ item, qty, isOver, outsideBooth });
      totalQty += qty;
      if (isOver) overCount += 1;
      if (outsideBooth) outsideBoothCount += 1;
    }
    return { lines, totalQty, overCount, outsideBoothCount };
  }, [computedItems, bulkQtyMap, selectedBypassBooth]);

  const isBulkOverdrawing = bulkSelection.overCount > 0;
  const isOverdrawing = Boolean(selectedItem && parsedQty > selectedItem.sisa);

  const toggleBulkItem = (item: ComputedStockItem) => {
    setBulkQtyMap((prev) => {
      const current = Math.max(0, Math.round(Number(prev[item.id] || 0) || 0));
      if (current > 0) {
        const next = { ...prev };
        delete next[item.id];
        return next;
      }
      const defaultQty = item.sisa > 0 ? 1 : 1;
      return { ...prev, [item.id]: String(defaultQty) };
    });
  };

  const handleBulkSelectAllVisible = () => {
    setBulkQtyMap((prev) => {
      const next = { ...prev };
      for (const item of bulkFilteredItems) {
        const cur = Math.max(0, Math.round(Number(next[item.id] || 0) || 0));
        if (cur <= 0 && (!bulkOnlyAvailable || item.sisa > 0)) {
          next[item.id] = '1';
        }
      }
      return next;
    });
  };

  const handleBulkFillAllSisaVisible = () => {
    setBulkQtyMap((prev) => {
      const next = { ...prev };
      for (const item of bulkFilteredItems) {
        if (item.sisa > 0) {
          next[item.id] = String(item.sisa);
        }
      }
      return next;
    });
  };

  const filteredOutbounds = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    if (!q) return outbounds;
    return outbounds.filter(
      (o) =>
        o.namaBarang.toLowerCase().includes(q) ||
        o.plu.toLowerCase().includes(q) ||
        o.barcode.toLowerCase().includes(q) ||
        o.recipient.toLowerCase().includes(q) ||
        o.referenceNo.toLowerCase().includes(q)
    );
  }, [outbounds, historyQuery]);

  const outboundsByRef = useMemo(() => {
    const map = new Map<string, OutboundRecord[]>();
    for (const o of outbounds) {
      const ref = (o.referenceNo || '').trim();
      if (!ref) continue;
      const arr = map.get(ref);
      if (arr) {
        arr.push(o);
      } else {
        map.set(ref, [o]);
      }
    }
    return map;
  }, [outbounds]);

  const handleBarcodeScanned = (rawCode: string) => {
    const code = rawCode.trim().toLowerCase();
    if (!code) return;
    const match = computedItems.find(
      (item) =>
        (item.barcode || '').trim().toLowerCase() === code ||
        (item.plu || '').trim().toLowerCase() === code
    );
    if (!match) {
      setScanToast(`Kode "${rawCode}" tidak ditemukan di daftar barang.`);
      window.setTimeout(() => setScanToast(null), 3500);
      return;
    }
    if (entryMode === 'bulk') {
      setBulkQtyMap((prev) => {
        const cur = Math.max(0, Math.round(Number(prev[match.id] || 0) || 0));
        return { ...prev, [match.id]: String(cur + 1) };
      });
      setScanToast(`+1 pcs ditambahkan: ${match.namaBarang}`);
    } else {
      setSelectedItemId(match.id);
      setScanToast(`Barang dipilih: ${match.namaBarang}`);
    }
    window.setTimeout(() => setScanToast(null), 3000);
  };

  const shipmentById = useMemo(() => {
    const map = new Map<string, CourierShipment>();
    for (const s of shipments) {
      map.set(s.id, s);
    }
    return map;
  }, [shipments]);

  const openSuratJalanForRecords = (records: OutboundRecord[]) => {
    if (records.length === 0) return;
    const shipmentIds = Array.from(
      new Set(records.map((r) => r.shipmentId).filter((id): id is string => Boolean(id)))
    );
    const linkedShipment =
      shipmentIds.length === 1 ? shipmentById.get(shipmentIds[0]) || null : null;

    setSuratJalanDoc(
      buildSuratJalanFromOutbounds(records, {
        eventName: dateConfig.eventName,
        linkedShipment,
      })
    );
  };

  const toggleSelectOutbound = (id: string) => {
    setSelectedOutboundIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const allVisibleSelected =
    filteredOutbounds.length > 0 &&
    filteredOutbounds.every((rec) => selectedOutboundIds.includes(rec.id));

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      const visibleSet = new Set(filteredOutbounds.map((r) => r.id));
      setSelectedOutboundIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      const merged = new Set([...selectedOutboundIds, ...filteredOutbounds.map((r) => r.id)]);
      setSelectedOutboundIds(Array.from(merged));
    }
  };

  const handleOpenCombinedSuratJalan = () => {
    const picked = outbounds.filter((o) => selectedOutboundIds.includes(o.id));
    openSuratJalanForRecords(picked);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const finalDate =
      dateSlot === '__custom__' ? formatIsoToSlot(customDateIso || todayIso) : dateSlot;

    const selectedBoothObj =
      bypassToBooth && targetBoothId !== '__manual__'
        ? booths.find((b) => b.id === targetBoothId)
        : undefined;
    const resolvedBoothName = selectedBoothObj
      ? selectedBoothObj.name
      : manualBoothName.trim() || 'Storage Booth';
    const finalRecipient = bypassToBooth
      ? resolvedBoothName
      : destinationStorage === 'STORAGE_EVENT'
      ? recipient.trim() || 'Storage Event'
      : recipient.trim() || 'Pengeluaran Gudang';
    const resolvedDestination: ShipmentDestinationType = bypassToBooth
      ? 'STORAGE_BOOTH'
      : destinationStorage;

    // Bulk multi-item mode
    if (entryMode === 'bulk') {
      if (bulkSelection.lines.length === 0) return;
      if (isBulkOverdrawing && !allowOverdraw) return;

      const warnings: string[] = [];
      if (bulkSelection.overCount > 0) {
        warnings.push(
          `Ada ${bulkSelection.overCount} barang dengan qty keluar melebihi sisa stok tersedia.`
        );
      }
      if (bulkSelection.outsideBoothCount > 0) {
        warnings.push(
          `Ada ${bulkSelection.outsideBoothCount} barang yang belum terdaftar di katalog/merek khusus ${resolvedBoothName}.`
        );
      }

      setReviewPayload({
        title: 'Peninjauan Barang Keluar Sekaligus (OUT)',
        question: 'Apakah sudah benar?',
        subtitle: `Pengeluaran ${bulkSelection.lines.length} SKU sekaligus akan menambah kolom OUT Dashboard dan memotong sisa stok Storage Toko.`,
        confirmTone: bypassToBooth ? 'blue' : 'slate',
        confirmLabel: `Ya, Simpan ${bulkSelection.lines.length} Barang Keluar`,
        metadata: [
          { label: 'Jumlah SKU', value: `${bulkSelection.lines.length} SKU`, emphasis: true },
          {
            label: 'Total Qty Keluar',
            value: `${bulkSelection.totalQty.toLocaleString('id-ID')} pcs`,
            emphasis: true,
          },
          { label: 'Tanggal Event (OUT)', value: finalDate },
          { label: 'Tujuan / Penerima', value: finalRecipient },
          { label: 'Catatan', value: notes.trim() || '—' },
        ],
        warnings: warnings.length > 0 ? warnings : undefined,
        items: bulkSelection.lines.map(({ item, qty, isOver, outsideBooth }) => ({
          skuLabel: item.namaBarang,
          codeLabel: [item.barcode, item.plu ? `PLU ${item.plu}` : ''].filter(Boolean).join(' · '),
          qtyLabel: `${qty.toLocaleString('id-ID')} pcs`,
          extraLabel: [
            `Sisa kini: ${item.sisa}`,
            outsideBooth ? `Bukan katalog ${resolvedBoothName}` : '',
          ]
            .filter(Boolean)
            .join(' · '),
          isWarning: isOver || outsideBooth,
        })),
        onConfirm: () => {
          const payloadItems = bulkSelection.lines.map((l) => ({
            itemId: l.item.id,
            qty: l.qty,
          }));
          let createdRecords: OutboundRecord[] = [];
          if (onRecordBulkOutbound) {
            createdRecords = onRecordBulkOutbound({
              items: payloadItems,
              dateSlot: finalDate,
              recipient: finalRecipient,
              notes: notes.trim(),
              openCourierAfter,
              destinationStorage: resolvedDestination,
              bypassToBooth,
              targetBoothId: selectedBoothObj?.id,
              targetBoothName: bypassToBooth ? resolvedBoothName : undefined,
            });
          } else {
            for (const line of payloadItems) {
              onRecordOutbound({
                itemId: line.itemId,
                dateSlot: finalDate,
                qty: line.qty,
                recipient: finalRecipient,
                notes: notes.trim(),
                openCourierAfter: false,
                destinationStorage: resolvedDestination,
                bypassToBooth,
                targetBoothId: selectedBoothObj?.id,
                targetBoothName: bypassToBooth ? resolvedBoothName : undefined,
              });
            }
          }

          setLastBatchRecords(createdRecords);
          setSuccessMsg(
            bypassToBooth
              ? `Bypass sekaligus tercatat: ${bulkSelection.lines.length} SKU (${bulkSelection.totalQty.toLocaleString('id-ID')} pcs) langsung ke ${resolvedBoothName} (${finalDate}).`
              : !shippingEnabled && destinationStorage === 'STORAGE_EVENT'
              ? `Tercatat ${bulkSelection.lines.length} SKU (${bulkSelection.totalQty.toLocaleString('id-ID')} pcs) keluar sekaligus ke Storage Event (${finalDate}).`
              : `Tercatat ${bulkSelection.lines.length} SKU (${bulkSelection.totalQty.toLocaleString('id-ID')} pcs) keluar sekaligus (${finalDate}).`
          );
          if (dateSlot === '__custom__') {
            setDateSlot(finalDate);
          }
          setBulkQtyMap({});
          setBulkOnlySelected(false);
          setNotes('');
          setAllowOverdraw(false);
          setReviewPayload(null);
        },
      });
      return;
    }

    if (!selectedItem || parsedQty <= 0) return;
    if (isOverdrawing && !allowOverdraw) return;



    const warnings: string[] = [];
    if (isOverdrawing) {
      warnings.push(
        `Qty keluar (${parsedQty} pcs) melebihi sisa stok tersedia (${selectedItem.sisa} pcs).`
      );
    }
    if (bypassItemOutsideBoothCatalog) {
      warnings.push(
        `Barang "${selectedItem.namaBarang}" belum terdaftar di katalog SKU khusus ${resolvedBoothName}.`
      );
    }

    setReviewPayload({
      title: 'Peninjauan Barang Keluar (OUT)',
      question: 'Apakah sudah benar?',
      subtitle: 'Pengeluaran ini akan menambah kolom OUT Dashboard dan memotong sisa stok Storage Toko.',
      confirmTone: bypassToBooth ? 'blue' : 'slate',
      confirmLabel: 'Ya, Sudah Benar & Simpan OUT',
      metadata: [
        { label: 'Barang', value: selectedItem.namaBarang },
        { label: 'Tanggal Event (OUT)', value: finalDate },
        { label: 'Tujuan / Penerima', value: finalRecipient },
        {
          label: 'Qty Keluar',
          value: `${parsedQty.toLocaleString('id-ID')} pcs (Sisa kini: ${selectedItem.sisa} pcs)`,
          emphasis: true,
        },
        { label: 'Catatan', value: notes.trim() || '—' },
      ],
      warnings: warnings.length > 0 ? warnings : undefined,
      items: [
        {
          skuLabel: selectedItem.namaBarang,
          codeLabel: [selectedItem.barcode, selectedItem.plu ? `PLU ${selectedItem.plu}` : '']
            .filter(Boolean)
            .join(' · '),
          qtyLabel: `${parsedQty.toLocaleString('id-ID')} pcs`,
          extraLabel: bypassToBooth
            ? `Bypass langsung → ${resolvedBoothName}`
            : destinationStorage === 'STORAGE_EVENT'
            ? 'Ke Storage Event'
            : finalRecipient,
          isWarning: warnings.length > 0,
        },
      ],
      onConfirm: () => {
        onRecordOutbound({
          itemId: selectedItem.id,
          dateSlot: finalDate,
          qty: parsedQty,
          recipient: finalRecipient,
          notes: notes.trim(),
          openCourierAfter,
          destinationStorage: resolvedDestination,
          bypassToBooth,
          targetBoothId: selectedBoothObj?.id,
          targetBoothName: bypassToBooth ? resolvedBoothName : undefined,
        });

        setLastBatchRecords([]);
        setSuccessMsg(
          bypassToBooth
            ? `Bypass tercatat: ${parsedQty} pcs ${selectedItem.namaBarang} langsung dari Storage Toko → ${resolvedBoothName} (${finalDate}).`
            : !shippingEnabled && destinationStorage === 'STORAGE_EVENT'
            ? `Tercatat ${parsedQty} pcs keluar ke Storage Event (${finalDate}). Menunggu konfirmasi penerimaan di menu Storage Event.`
            : `Tercatat ${parsedQty} pcs keluar untuk ${selectedItem.namaBarang} (tanggal ${finalDate}).`
        );
        if (dateSlot === '__custom__') {
          setDateSlot(finalDate);
        }
        setQtyInput('1');
        setNotes('');
        setAllowOverdraw(false);
        setReviewPayload(null);
      },
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Fast Outbound Recording Form */}
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
      >
        <div className="space-y-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Catat Barang Keluar (OUT)</h2>
            <p className="text-sm text-slate-600 mt-0.5">
              Otomatis menambah kolom OUT pada Dashboard, memotong sisa stok, dan menyiapkan dokumen
              surat jalan gabungan.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setEntryMode('bulk');
                setAllowOverdraw(false);
              }}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                entryMode === 'bulk'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Sekaligus (Banyak SKU)
            </button>
            <button
              type="button"
              onClick={() => {
                setEntryMode('single');
                setAllowOverdraw(false);
              }}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                entryMode === 'single'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <PackageMinus className="w-3.5 h-3.5" />
              Satuan (1 SKU)
            </button>
          </div>
        </div>

        {successMsg && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5 text-xs text-emerald-800 space-y-2">
            <div className="flex items-start gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 pl-6">
              {(lastBatchRecords.length > 0 ? lastBatchRecords : outbounds[0] ? [outbounds[0]] : []).length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    openSuratJalanForRecords(
                      lastBatchRecords.length > 0 ? lastBatchRecords : [outbounds[0]]
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-emerald-900 bg-white border border-emerald-300 rounded-md hover:bg-emerald-100/60 whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5" />
                  {lastBatchRecords.length > 1
                    ? `Surat Jalan (${lastBatchRecords.length} SKU)`
                    : 'Surat Jalan'}
                </button>
              )}
              {!shippingEnabled && onOpenStorageEvent && (lastBatchRecords[0] || outbounds[0])?.destinationStorage === 'STORAGE_EVENT' && (
                <button
                  type="button"
                  onClick={onOpenStorageEvent}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-blue-800 bg-white border border-blue-300 rounded-md hover:bg-blue-50 whitespace-nowrap"
                >
                  Konfirmasi di Storage Event
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        <div className="space-y-3.5">
          {entryMode === 'bulk' ? (
            <div className="space-y-2.5">
              {/* Filter bar for multi-item selection */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[160px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={bulkSearch}
                    onChange={(e) => setBulkSearch(e.target.value)}
                    placeholder="Cari nama barang / Barcode / PLU..."
                    className="w-full pl-8 pr-7 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600"
                  />
                  {bulkSearch && (
                    <button
                      type="button"
                      onClick={() => setBulkSearch('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
                {bulkBrandOptions.length > 0 && (
                  <select
                    value={bulkBrandFilter}
                    onChange={(e) => setBulkBrandFilter(e.target.value)}
                    className="px-2 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600"
                  >
                    <option value="ALL">Semua Merek</option>
                    {bulkBrandOptions.map(([prefix, count]) => (
                      <option key={prefix} value={prefix}>
                        {prefix} ({count})
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors shrink-0"
                  title="Scan barcode lewat kamera HP untuk menambah barang keluar"
                >
                  <ScanBarcode className="w-3.5 h-3.5 text-blue-700" />
                  Scan
                </button>
              </div>
              {scanToast && (
                <div className="px-3 py-1.5 rounded-lg bg-blue-50 border border-blue-200 text-[11px] font-medium text-blue-900">
                  {scanToast}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-2.5 text-slate-600">
                  <label className="inline-flex items-center gap-1 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={bulkOnlyAvailable}
                      onChange={(e) => setBulkOnlyAvailable(e.target.checked)}
                      className="rounded border-slate-300 text-slate-900"
                    />
                    Sisa &gt; 0
                  </label>
                  <label className="inline-flex items-center gap-1 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={bulkOnlySelected}
                      onChange={(e) => setBulkOnlySelected(e.target.checked)}
                      className="rounded border-slate-300 text-blue-700"
                    />
                    Dipilih ({bulkSelection.lines.length})
                  </label>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleBulkSelectAllVisible}
                    className="font-medium text-blue-700 hover:underline"
                  >
                    Centang Semua
                  </button>
                  <button
                    type="button"
                    onClick={handleBulkFillAllSisaVisible}
                    className="font-medium text-emerald-700 hover:underline"
                  >
                    Isi Sisa
                  </button>
                  {bulkSelection.lines.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setBulkQtyMap({});
                        setBulkOnlySelected(false);
                      }}
                      className="font-medium text-slate-500 hover:text-red-600"
                    >
                      Kosongkan
                    </button>
                  )}
                </div>
              </div>

              {/* Scrollable checklist table */}
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="max-h-72 overflow-y-auto divide-y divide-slate-200">
                  {bulkFilteredItems.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">
                      Tidak ada barang yang cocok dengan filter.
                    </div>
                  ) : (
                    bulkFilteredItems.map((item) => {
                      const rawVal = bulkQtyMap[item.id] ?? '';
                      const numVal = rawVal.trim() !== '' ? Math.max(0, Math.round(Number(rawVal) || 0)) : 0;
                      const isChecked = numVal > 0;
                      const isOver = isChecked && numVal > item.sisa;
                      const outsideBooth = Boolean(
                        selectedBypassBooth?.allowedItemIds &&
                          !selectedBypassBooth.allowedItemIds.includes(item.id)
                      );
                      return (
                        <div
                          key={item.id}
                          className={`px-3 py-2 flex items-center justify-between gap-2.5 text-xs transition-colors ${
                            isOver
                              ? 'bg-red-50/60'
                              : isChecked
                              ? 'bg-blue-50/50'
                              : 'hover:bg-slate-50'
                          }`}
                        >
                          <label className="flex items-start gap-2 min-w-0 flex-1 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleBulkItem(item)}
                              className="w-3.5 h-3.5 mt-0.5 rounded border-slate-300 text-blue-700 shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="font-medium text-slate-900 leading-snug break-words">
                                {item.namaBarang}
                              </div>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono text-slate-600 mt-0.5">
                                <span>
                                  Barcode:{' '}
                                  <strong className="text-slate-900 font-semibold">
                                    {item.barcode || '—'}
                                  </strong>
                                </span>
                                <span aria-hidden="true" className="text-slate-300">
                                  ·
                                </span>
                                <span>PLU: {item.plu || '—'}</span>
                                <span
                                  className={`font-semibold ${
                                    item.sisa <= 0 ? 'text-red-600' : 'text-emerald-700'
                                  }`}
                                >
                                  · Sisa: {item.sisa}
                                </span>
                                {bypassToBooth && outsideBooth && isChecked && (
                                  <span className="text-amber-800 font-sans font-medium">
                                    · Beda merek Booth
                                  </span>
                                )}
                              </div>
                            </div>
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            placeholder="0"
                            value={rawVal}
                            onChange={(e) => {
                              const cleaned = e.target.value.replace(/[^\d]/g, '');
                              setBulkQtyMap((prev) => {
                                if (!cleaned || Number(cleaned) === 0) {
                                  const next = { ...prev };
                                  delete next[item.id];
                                  return next;
                                }
                                return { ...prev, [item.id]: cleaned };
                              });
                            }}
                            aria-label={`Qty keluar ${item.namaBarang}`}
                            className={`w-16 px-2 py-1 text-right text-xs font-mono font-semibold tabular-nums rounded-md border focus:outline-none focus:ring-1 ${
                              isOver
                                ? 'bg-red-50 border-red-400 text-red-900 focus:ring-red-500'
                                : isChecked
                                ? 'bg-white border-blue-400 text-blue-950 focus:ring-blue-600'
                                : 'bg-white border-slate-200 text-slate-700 focus:ring-slate-400'
                            }`}
                          />
                        </div>
                      );
                    })
                  )}
                </div>
                <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs">
                  <span className="text-slate-600">
                    Dipilih: <strong className="text-slate-900">{bulkSelection.lines.length} SKU</strong>
                  </span>
                  <span className="font-mono font-semibold text-amber-800 tabular-nums">
                    Total Keluar: {bulkSelection.totalQty.toLocaleString('id-ID')} pcs
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Tanggal Event (OUT)
                </label>
                <select
                  value={dateSlot}
                  onChange={(e) => setDateSlot(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  {dateConfig.outDates.map((d, idx) => (
                    <option key={d} value={d}>
                      Hari {idx + 1} · {d}
                    </option>
                  ))}
                  <option value="__custom__">+ Pilih Tanggal Kalender...</option>
                </select>
              </div>

              {dateSlot === '__custom__' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Pilih Tanggal Event (Kalender)
                  </label>
                  <input
                    type="date"
                    required
                    value={customDateIso}
                    onChange={(e) => setCustomDateIso(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
              )}

              {isBulkOverdrawing && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-xs text-red-800 space-y-2">
                  <div className="flex items-start gap-2 font-medium">
                    <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span>
                      Peringatan stok: {bulkSelection.overCount} barang memiliki qty keluar melebihi sisa stok saat ini.
                    </span>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer text-red-900">
                    <input
                      type="checkbox"
                      checked={allowOverdraw}
                      onChange={(e) => setAllowOverdraw(e.target.checked)}
                      className="rounded border-red-300 text-red-600 focus:ring-red-500"
                    />
                    <span>Saya sudah memverifikasi fisik dan tetap lanjutkan pengeluaran ini</span>
                  </label>
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-700">
                  Pilih Barang (Barcode / PLU / Nama)
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={singleSearch}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSingleSearch(val);
                      const cleaned = val.trim().toLowerCase();
                      if (cleaned) {
                        const exact = computedItems.find(
                          (it) =>
                            it.barcode.toLowerCase() === cleaned ||
                            it.plu.toLowerCase() === cleaned
                        );
                        if (exact) {
                          setSelectedItemId(exact.id);
                          setAllowOverdraw(false);
                        }
                      }
                    }}
                    placeholder="Scan / cari Barcode, PLU, atau nama barang..."
                    className="w-full pl-8 pr-7 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600"
                  />
                  {singleSearch && (
                    <button
                      type="button"
                      onClick={() => setSingleSearch('')}
                      aria-label="Hapus pencarian"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
                <select
                  value={selectedItemId}
                  onChange={(e) => {
                    setSelectedItemId(e.target.value);
                    setAllowOverdraw(false);
                  }}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  {singleFilteredItems.length === 0 && (
                    <option value="">Tidak ada barang yang cocok</option>
                  )}
                  {singleFilteredItems.map((item) => (
                    <option key={item.id} value={item.id}>
                      [{item.barcode || '—'}
                      {item.plu ? ` · PLU ${item.plu}` : ''}] {item.namaBarang} — Sisa: {item.sisa}
                    </option>
                  ))}
                </select>
              </div>

              {selectedItem && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-2.5">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pb-2 border-b border-slate-200 font-mono text-[11px] text-slate-600">
                    <span>
                      Barcode:{' '}
                      <strong className="text-slate-900 font-semibold">
                        {selectedItem.barcode || '—'}
                      </strong>
                    </span>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span>
                      PLU:{' '}
                      <strong className="text-slate-900 font-semibold">
                        {selectedItem.plu || '—'}
                      </strong>
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                  <div>
                    <div className="text-slate-500">Total Masuk</div>
                    <div className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                      {selectedItem.totalItem} pcs
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Sudah Keluar</div>
                    <div className="font-mono font-semibold text-amber-800 tabular-nums mt-0.5">
                      {selectedItem.totalOut} pcs
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Sisa Tersedia</div>
                    <div
                      className={`font-mono font-semibold tabular-nums mt-0.5 ${
                        selectedItem.sisa <= 0 ? 'text-red-600' : 'text-emerald-700'
                      }`}
                    >
                      {selectedItem.sisa} pcs
                    </div>
                  </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Tanggal Event (OUT)
                  </label>
                  <select
                    value={dateSlot}
                    onChange={(e) => setDateSlot(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  >
                    {dateConfig.outDates.map((d, idx) => (
                      <option key={d} value={d}>
                        Hari {idx + 1} · {d}
                      </option>
                    ))}
                    <option value="__custom__">+ Pilih Tanggal Kalender...</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Jumlah Keluar (Qty)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    placeholder="Masukkan qty"
                    value={qtyInput}
                    onChange={(e) => setQtyInput(e.target.value.replace(/[^\d]/g, ''))}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                  {(qtyInput.trim() === '' || parsedQty <= 0) && (
                    <p className="mt-1 text-[11px] text-amber-700">Isi jumlah minimal 1 pcs.</p>
                  )}
                </div>
              </div>

              {dateSlot === '__custom__' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Pilih Tanggal Event (Kalender)
                  </label>
                  <input
                    type="date"
                    required
                    value={customDateIso}
                    onChange={(e) => setCustomDateIso(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
              )}

              {isOverdrawing && selectedItem && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-xs text-red-800 space-y-2">
                  <div className="flex items-start gap-2 font-medium">
                    <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span>
                      Peringatan stok: Qty keluar ({parsedQty}) melebihi sisa stok saat ini (
                      {selectedItem.sisa} pcs).
                    </span>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer text-red-900">
                    <input
                      type="checkbox"
                      checked={allowOverdraw}
                      onChange={(e) => setAllowOverdraw(e.target.checked)}
                      className="rounded border-red-300 text-red-600 focus:ring-red-500"
                    />
                    <span>Saya sudah memverifikasi fisik dan tetap lanjutkan pengeluaran ini</span>
                  </label>
                </div>
              )}
            </>
          )}

          {/* Bypass Option: Storage Toko -> Storage Booth directly (skipping Storage Event) */}
          <div
            className={`rounded-lg border p-3 space-y-2.5 transition-colors ${
              bypassToBooth
                ? 'bg-blue-50/70 border-blue-300'
                : 'bg-slate-50 border-slate-200'
            }`}
          >
            <label className="flex items-start justify-between gap-3 cursor-pointer select-none">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  <ArrowRightLeft className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                  Bypass: Storage Toko → Storage Booth
                </div>
                <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                  Aktifkan jika tidak ada Storage Event — barang langsung dikirim dari Storage Toko
                  ke Storage Booth tujuan.
                </p>
              </div>
              <input
                type="checkbox"
                checked={bypassToBooth}
                onChange={(e) => setBypassToBooth(e.target.checked)}
                className="w-4 h-4 mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600 shrink-0"
              />
            </label>

            {bypassToBooth && (
              <div className="space-y-2 pt-1 border-t border-blue-200/70">
                <div>
                  <label className="block text-[11px] font-medium text-blue-950 mb-1">
                    Pilih Storage Booth Tujuan
                  </label>
                  <select
                    value={targetBoothId}
                    onChange={(e) => setTargetBoothId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-blue-300 rounded-lg focus:outline-none focus:border-blue-600"
                  >
                    {booths.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.code})
                      </option>
                    ))}
                    <option value="__manual__">+ Ketik Nama Storage Booth Manual...</option>
                  </select>
                </div>

                {targetBoothId === '__manual__' && (
                  <input
                    type="text"
                    required
                    value={manualBoothName}
                    onChange={(e) => setManualBoothName(e.target.value)}
                    placeholder="Contoh: Booth 01 - Pintu Utama"
                    className="w-full px-3 py-2 text-xs bg-white border border-blue-300 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                )}

                <div className="text-[11px] text-blue-800 space-y-1">
                  <div>
                    {isCloudSignedIn && targetBoothId !== '__manual__'
                      ? 'Tersinkron real-time: langsung masuk daftar Cek Fisik di HP PIC Storage Booth.'
                      : 'Tercatat sebagai bypass Storage Toko → Storage Booth lengkap dengan Surat Jalan.'}
                  </div>
                  {selectedBypassBooth?.allowedItemIds && (
                    <div
                      className={
                        bypassItemOutsideBoothCatalog
                          ? 'text-amber-800 font-medium'
                          : 'text-emerald-800'
                      }
                    >
                      {bypassItemOutsideBoothCatalog
                        ? `Catatan: "${selectedItem?.namaBarang}" belum masuk katalog SKU khusus ${selectedBypassBooth.name} (${selectedBypassBooth.allowedItemIds.length} SKU).`
                        : `Katalog ${selectedBypassBooth.name}: ${selectedBypassBooth.allowedItemIds.length} SKU khusus (barang cocok).`}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {!bypassToBooth && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Tujuan Pengeluaran
                </label>
                <select
                  value={destinationStorage}
                  onChange={(e) =>
                    setDestinationStorage(e.target.value as 'STORAGE_EVENT' | 'LAINNYA')
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  <option value="STORAGE_EVENT">
                    Storage Event (Konfirmasi terima di PIC Storage Event)
                  </option>
                  <option value="LAINNYA">Tujuan Lainnya / Cabang / Non-Event</option>
                </select>
                {!shippingEnabled && destinationStorage === 'STORAGE_EVENT' && (
                  <p className="mt-1.5 text-[11px] text-blue-800 bg-blue-50 border border-blue-200 rounded-md px-2.5 py-1.5">
                    Menu Pengiriman sedang nonaktif: barang keluar langsung masuk daftar{' '}
                    <strong>Konfirmasi Penerimaan Barang</strong> di menu Storage Event agar stok
                    Storage Event bertambah.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  {destinationStorage === 'STORAGE_EVENT'
                    ? 'Detail Penerima / Keterangan Tujuan (Opsional)'
                    : 'Penerima / Toko Tujuan'}
                </label>
                <input
                  type="text"
                  required={destinationStorage === 'LAINNYA'}
                  value={recipient}
                  onChange={(e) => setRecipient(e.target.value)}
                  placeholder={
                    destinationStorage === 'STORAGE_EVENT'
                      ? 'Default: Storage Event'
                      : 'Contoh: Cabang Sudirman / Customer'
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Catatan / No. Referensi (Opsional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: Packing kardus #2, prioritas siang"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>

          {shippingEnabled && (
            <label className="flex items-center gap-2.5 text-xs text-slate-700 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={openCourierAfter}
                onChange={(e) => setOpenCourierAfter(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span>Setelah disimpan, langsung buat data pengiriman</span>
            </label>
          )}
        </div>

        <button
          type="submit"
          disabled={
            entryMode === 'bulk'
              ? bulkSelection.lines.length === 0 || (isBulkOverdrawing && !allowOverdraw)
              : !selectedItem || parsedQty <= 0 || (isOverdrawing && !allowOverdraw)
          }
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors"
        >
          <PackageMinus className="w-4 h-4" />
          {entryMode === 'bulk'
            ? bulkSelection.lines.length > 0
              ? `Tinjau ${bulkSelection.lines.length} Barang Keluar (${bulkSelection.totalQty.toLocaleString('id-ID')} pcs)`
              : 'Pilih Barang untuk Dikeluarkan'
            : 'Tinjau Pengeluaran (OUT)'}
        </button>
      </form>
      <InputReviewModal review={reviewPayload} onClose={() => setReviewPayload(null)} />

      {/* Right: Outbound History Ledger */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Riwayat Barang Keluar</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {outbounds.length} transaksi tercatat · Cetak Surat Jalan per baris atau centang
                beberapa item untuk Surat Jalan gabungan
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-52">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={historyQuery}
                  onChange={(e) => setHistoryQuery(e.target.value)}
                  placeholder="Cari barang / PLU / ref..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600"
                />
              </div>
              <div className="inline-flex items-center gap-1">
                <select
                  value={exportRange}
                  onChange={(e) => setExportRange(e.target.value as RecapRange)}
                  className="px-2 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  <option value="DAILY">Hari Ini</option>
                  <option value="WEEKLY">7 Hari</option>
                  <option value="ALL">Semua</option>
                </select>
                <button
                  type="button"
                  disabled={outbounds.length === 0}
                  onClick={() => {
                    const count = exportOutboundRecapExcel(outbounds, exportRange);
                    if (count === 0) {
                      setScanToast('Belum ada data barang keluar pada rentang waktu ini.');
                      window.setTimeout(() => setScanToast(null), 3000);
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Rekap Excel
                </button>
              </div>
            </div>
          </div>

          {selectedOutboundIds.length > 0 && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-blue-950 font-medium">
                {selectedOutboundIds.length} transaksi barang keluar dipilih
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedOutboundIds([])}
                  className="text-blue-800 hover:underline font-medium"
                >
                  Batal Pilih
                </button>
                <button
                  type="button"
                  onClick={handleOpenCombinedSuratJalan}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Surat Jalan Gabungan ({selectedOutboundIds.length})
                </button>
              </div>
            </div>
          )}
        </div>

        {filteredOutbounds.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <PackageMinus className="w-7 h-7 text-slate-300 mx-auto" />
            <div className="text-sm font-medium text-slate-800">
              Belum ada riwayat barang keluar
            </div>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              Catat pengeluaran barang di formulir sebelah kiri atau unggah file melalui menu
              Barang Masuk.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto stock-scroll">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2.5 pl-4 pr-2 w-8">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleSelectAllVisible}
                      aria-label="Pilih semua barang keluar"
                      className="w-3.5 h-3.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                    />
                  </th>
                  <th className="py-2.5 px-3">Ref / Slot Tgl</th>
                  <th className="py-2.5 px-3">Barang</th>
                  <th className="py-2.5 px-3 text-right">Qty</th>
                  <th className="py-2.5 px-3">Penerima</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Dokumen &amp; Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredOutbounds.map((rec) => {
                  const isChecked = selectedOutboundIds.includes(rec.id);
                  return (
                    <tr
                      key={rec.id}
                      className={`transition-colors ${
                        isChecked ? 'bg-blue-50/40' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="py-3 pl-4 pr-2 align-top">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleSelectOutbound(rec.id)}
                          aria-label={`Pilih ${rec.referenceNo}`}
                          className="w-3.5 h-3.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600 mt-0.5"
                        />
                      </td>
                      <td className="py-3 px-3 align-top whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-medium text-slate-900">
                            {rec.referenceNo}
                          </span>
                          {(outboundsByRef.get(rec.referenceNo)?.length || 1) > 1 && (
                            <span className="px-1.5 py-0.5 text-[10px] font-medium bg-blue-50 text-blue-800 border border-blue-200 rounded">
                              {outboundsByRef.get(rec.referenceNo)?.length} SKU
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                          OUT {rec.dateSlot}
                        </div>
                      </td>
                      <td className="py-3 px-3 align-top">
                        <div className="font-medium text-slate-900">{rec.namaBarang}</div>
                        <div className="text-[11px] font-mono text-slate-600 mt-0.5">
                          Barcode: <strong className="font-semibold text-slate-800">{rec.barcode || '—'}</strong> · PLU: {rec.plu || '—'}
                        </div>
                      </td>
                      <td className="py-3 px-3 align-top text-right font-mono tabular-nums font-semibold text-amber-800 whitespace-nowrap">
                        -{rec.qty} pcs
                      </td>
                      <td className="py-3 px-3 align-top">
                        <div className="text-slate-800 font-medium">{rec.recipient}</div>
                        {rec.bypassToBooth && (
                          <div className="mt-0.5 inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium bg-blue-50 text-blue-800 border border-blue-200 rounded">
                            Bypass Toko → Booth
                            {rec.transferDocNumber ? ` · ${rec.transferDocNumber}` : ''}
                          </div>
                        )}
                        {rec.notes && (
                          <div className="text-[11px] text-slate-500 mt-0.5 truncate max-w-[180px]">
                            {rec.notes}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              const sameRef = outboundsByRef.get(rec.referenceNo);
                              openSuratJalanForRecords(sameRef && sameRef.length > 0 ? sameRef : [rec]);
                            }}
                            title={`Buka & cetak 1 Surat Jalan ${rec.referenceNo}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-100 transition-colors"
                          >
                            <FileText className="w-3.5 h-3.5 text-slate-600" />
                            Surat Jalan
                          </button>

                          {shippingEnabled &&
                            (rec.shipmentId ? (
                              <button
                                type="button"
                                onClick={() => onDispatchCourier(rec)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-emerald-700 hover:text-emerald-900"
                              >
                                Pengiriman
                                <ArrowUpRight className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onDispatchCourier(rec)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 transition-colors"
                              >
                                <Truck className="w-3.5 h-3.5" />
                                Kirim
                              </button>
                            ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Surat Jalan Preview & Print Modal */}
      <SuratJalanModal data={suratJalanDoc} onClose={() => setSuratJalanDoc(null)} />
      <BarcodeScannerModal
        open={scannerOpen}
        title="Scan Barcode Barang Keluar"
        subtitle={
          entryMode === 'bulk'
            ? 'Scan beruntun untuk menambah +1 pcs tiap barang.'
            : 'Scan untuk memilih barang satuan.'
        }
        continuous={entryMode === 'bulk'}
        onScan={handleBarcodeScanned}
        onClose={() => setScannerOpen(false)}
      />
    </div>
  );
};
