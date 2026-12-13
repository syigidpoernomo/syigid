import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Table2,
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
} from 'lucide-react';
import type {
  AiParsedEntry,
  CourierShipment,
  DateColumnsConfig,
  OutboundRecord,
  PaymentMethod,
  SaleChannel,
  SaleRecord,
  StockItem,
} from './types/stock';
import {
  applyAiEntriesToStock,
  applyEventDateSchedule,
  computeStockItem,
  DEFAULT_DATE_CONFIG,
  INITIAL_TEMPLATE_ITEMS,
  loadBundledTemplateFile,
  mergeStockItems,
} from './utils/stockEngine';
import { StockCardTable } from './components/StockCardTable';
import { CsvExcelInputPanel } from './components/CsvExcelInputPanel';
import { OutboundPanel } from './components/OutboundPanel';
import { SalesPanel } from './components/SalesPanel';
import { TransporterPanel } from './components/TransporterPanel';

type TabKey = 'sheet' | 'file-input' | 'sales' | 'outbound' | 'transporter';

const DEFAULT_NAV_ORDER: TabKey[] = [
  'sheet',
  'file-input',
  'sales',
  'outbound',
  'transporter',
];

const STORAGE_KEYS = {
  items: 'kartustok_items_v1',
  dates: 'kartustok_dates_v1',
  sales: 'kartustok_sales_v1',
  outbounds: 'kartustok_outbounds_v1',
  shipments: 'kartustok_shipments_v1',
  navOrder: 'kartustok_nav_order_v1',
};

function sanitizeNavOrder(raw: unknown): TabKey[] {
  if (!Array.isArray(raw)) return [...DEFAULT_NAV_ORDER];
  const valid = raw.filter((k): k is TabKey =>
    DEFAULT_NAV_ORDER.includes(k as TabKey)
  );
  const unique = Array.from(new Set(valid));
  for (const key of DEFAULT_NAV_ORDER) {
    if (!unique.includes(key)) unique.push(key);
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

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('sheet');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [navOrder, setNavOrder] = useState<TabKey[]>(() =>
    sanitizeNavOrder(readStorage<TabKey[]>(STORAGE_KEYS.navOrder, DEFAULT_NAV_ORDER))
  );
  const [isReorderingNav, setIsReorderingNav] = useState(false);
  const [draggingTab, setDraggingTab] = useState<TabKey | null>(null);

  // Stock Card State
  const [items, setItems] = useState<StockItem[]>(() =>
    readStorage<StockItem[]>(STORAGE_KEYS.items, INITIAL_TEMPLATE_ITEMS)
  );
  const [dateConfig, setDateConfig] = useState<DateColumnsConfig>(() =>
    readStorage<DateColumnsConfig>(STORAGE_KEYS.dates, DEFAULT_DATE_CONFIG)
  );
  const [outbounds, setOutbounds] = useState<OutboundRecord[]>(() =>
    readStorage<OutboundRecord[]>(STORAGE_KEYS.outbounds, [])
  );
  const [salesRecords, setSalesRecords] = useState<SaleRecord[]>(() =>
    readStorage<SaleRecord[]>(STORAGE_KEYS.sales, [])
  );
  const [shipments, setShipments] = useState<CourierShipment[]>(() =>
    readStorage<CourierShipment[]>(STORAGE_KEYS.shipments, [])
  );

  // Cross-tab quick links
  const [outboundPreselectId, setOutboundPreselectId] = useState<string | null>(null);
  const [draftCourierOutbound, setDraftCourierOutbound] = useState<OutboundRecord | null>(null);

  // Google Maps Demo Key Quota State
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  // Load bundled TEMPLATE_KARTU_STOCK CSV on initial visit if storage was empty
  useEffect(() => {
    const hasSaved = localStorage.getItem(STORAGE_KEYS.items);
    if (!hasSaved) {
      void loadBundledTemplateFile().then((parsed) => {
        setItems(parsed.items);
        setDateConfig(parsed.dateConfig);
      });
    }
  }, []);

  // Persist operational data in localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.items, JSON.stringify(items));
    } catch {
      // ignore quota errors
    }
  }, [items]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.dates, JSON.stringify(dateConfig));
    } catch {
      // ignore
    }
  }, [dateConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.outbounds, JSON.stringify(outbounds));
    } catch {
      // ignore
    }
  }, [outbounds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.sales, JSON.stringify(salesRecords));
    } catch {
      // ignore
    }
  }, [salesRecords]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.shipments, JSON.stringify(shipments));
    } catch {
      // ignore
    }
  }, [shipments]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.navOrder, JSON.stringify(navOrder));
    } catch {
      // ignore
    }
  }, [navOrder]);

  const moveNavItem = useCallback((key: TabKey, direction: 'up' | 'down') => {
    setNavOrder((prev) => {
      const idx = prev.indexOf(key);
      if (idx < 0) return prev;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
  }, []);

  const reorderNavByDrag = useCallback((fromKey: TabKey, toKey: TabKey) => {
    if (fromKey === toKey) return;
    setNavOrder((prev) => {
      const fromIdx = prev.indexOf(fromKey);
      const toIdx = prev.indexOf(toKey);
      if (fromIdx < 0 || toIdx < 0) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  }, []);

  const resetNavOrder = useCallback(() => {
    setNavOrder([...DEFAULT_NAV_ORDER]);
  }, []);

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

  const handleUpdateItem = useCallback((id: string, updater: (item: StockItem) => StockItem) => {
    setItems((prev) => prev.map((it) => (it.id === id ? updater(it) : it)));
  }, []);

  const handleDeleteItem = useCallback((id: string) => {
    setItems((prev) =>
      prev
        .filter((it) => it.id !== id)
        .map((it, idx) => ({
          ...it,
          no: idx + 1,
        }))
    );
  }, []);

  const handleAddManualItem = useCallback(
    (payload: { barcode: string; plu: string; namaBarang: string; alokasiDcAwal: number }) => {
      setItems((prev) => [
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
      ]);
    },
    []
  );

  const handleImportData = useCallback(
    (nextItems: StockItem[], nextDateConfig: DateColumnsConfig) => {
      setItems(nextItems);
      setDateConfig(nextDateConfig);
    },
    []
  );

  const handleCommitStructuredImport = useCallback(
    (
      incomingItems: StockItem[],
      incomingDateConfig: DateColumnsConfig,
      strategy: 'merge' | 'replace',
      simpleQtyMode: 'set' | 'add' = 'set'
    ) => {
      const result = mergeStockItems(
        items,
        dateConfig,
        incomingItems,
        incomingDateConfig,
        strategy,
        simpleQtyMode
      );
      setItems(result.nextItems);
      setDateConfig(result.nextDateConfig);
      return { addedCount: result.addedCount, updatedCount: result.updatedCount };
    },
    [items, dateConfig]
  );

  const handleResetToTemplate = useCallback(async () => {
    const parsed = await loadBundledTemplateFile();
    setItems(parsed.items);
    setDateConfig(parsed.dateConfig);
  }, []);

  const handleApplyEventSchedule = useCallback(
    (payload: { eventName: string; startIso: string; endIso: string }) => {
      const { nextItems, nextDateConfig } = applyEventDateSchedule(items, dateConfig, payload);
      setItems(nextItems);
      setDateConfig(nextDateConfig);
    },
    [items, dateConfig]
  );

  const handleAddDateColumn = useCallback(
    (group: 'dcTambahanDates' | 'ibtDates' | 'outDates' | 'all', label: string) => {
      setDateConfig((prev) => {
        if (group === 'all') {
          return {
            ...prev,
            dcTambahanDates: prev.dcTambahanDates.includes(label)
              ? prev.dcTambahanDates
              : [...prev.dcTambahanDates, label],
            ibtDates: prev.ibtDates.includes(label) ? prev.ibtDates : [...prev.ibtDates, label],
            outDates: prev.outDates.includes(label) ? prev.outDates : [...prev.outDates, label],
          };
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
      group: 'dcAwalDate' | 'dcTambahanDates' | 'ibtDates' | 'outDates',
      oldDate: string,
      newDate: string
    ) => {
      const cleaned = newDate.trim();
      if (!cleaned || cleaned === oldDate) return;

      if (group === 'dcAwalDate') {
        setDateConfig((prev) => ({ ...prev, dcAwalDate: cleaned }));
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
    },
    []
  );

  const handleRemoveDateColumn = useCallback(
    (group: 'dcTambahanDates' | 'ibtDates' | 'outDates', dateToRemove: string) => {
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
    },
    []
  );

  const handleApplyAiEntries = useCallback(
    (entries: AiParsedEntry[]) => {
      const { nextItems, nextDateConfig, newOutbounds } = applyAiEntriesToStock(
        items,
        dateConfig,
        entries
      );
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
    }) => {
      const target = items.find((i) => i.id === payload.itemId);
      if (!target) return;

      const nowIso = new Date().toISOString();
      const newRecord: OutboundRecord = {
        id: `out-${Date.now()}`,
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

      if (payload.openCourierAfter) {
        setDraftCourierOutbound(newRecord);
        setActiveTab('transporter');
      }
    },
    [items]
  );

  const handleCreateShipment = useCallback((shipment: CourierShipment) => {
    setShipments((prev) => [shipment, ...prev]);
    if (shipment.outboundIds.length > 0) {
      setOutbounds((prev) =>
        prev.map((o) =>
          shipment.outboundIds.includes(o.id) ? { ...o, shipmentId: shipment.id } : o
        )
      );
    }
  }, []);

  const handleUpdateShipment = useCallback(
    (id: string, updater: (s: CourierShipment) => CourierShipment) => {
      setShipments((prev) => prev.map((s) => (s.id === id ? updater(s) : s)));
    },
    []
  );

  const handleDeleteShipment = useCallback((id: string) => {
    setShipments((prev) => prev.filter((s) => s.id !== id));
    setOutbounds((prev) =>
      prev.map((o) => (o.shipmentId === id ? { ...o, shipmentId: undefined } : o))
    );
  }, []);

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
    },
    [salesRecords]
  );

  const navItemsByKey: Record<
    TabKey,
    {
      key: TabKey;
      label: string;
      icon: React.FC<{ className?: string }>;
      meta?: string;
    }
  > = {
    sheet: { key: 'sheet', label: 'Kartu Stok', icon: Table2, meta: `${items.length}` },
    'file-input': { key: 'file-input', label: 'Input File CSV/Excel', icon: Upload },
    sales: {
      key: 'sales',
      label: 'Penjualan',
      icon: ShoppingBag,
      meta: salesRecords.length > 0 ? `${salesRecords.length}` : undefined,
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
  };

  const navItems = navOrder.map((key) => navItemsByKey[key]);
  const isCustomNavOrder = navOrder.some((k, idx) => k !== DEFAULT_NAV_ORDER[idx]);

  const activeBreadcrumb: Record<TabKey, string> = {
    sheet: 'Kartu Stok Utama',
    'file-input': 'Input File CSV/Excel',
    sales: 'Penjualan',
    outbound: 'Barang Keluar (OUT)',
    transporter: 'Pengiriman',
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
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

      <div className="flex-1 flex min-h-0">
        {/* Desktop Sidebar Navigation (256px) */}
        <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-white border-r border-slate-200">
          <div className="h-16 px-6 flex items-center border-b border-slate-200">
            <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
              KartuStok AI
            </span>
          </div>

          <nav className="flex-1 px-3 py-3 space-y-1">
            <div className="flex items-center justify-between px-2 pb-1.5 text-[11px]">
              <span className="font-medium text-slate-400">Navigasi</span>
              <div className="flex items-center gap-2">
                {isReorderingNav && isCustomNavOrder && (
                  <button
                    type="button"
                    onClick={resetNavOrder}
                    className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 transition-colors"
                    title="Kembalikan urutan awal"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsReorderingNav((v) => !v)}
                  className={`inline-flex items-center gap-1 font-medium transition-colors whitespace-nowrap ${
                    isReorderingNav
                      ? 'text-blue-700 hover:text-blue-900'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <ArrowUpDown className="w-3 h-3" />
                  {isReorderingNav ? 'Selesai' : 'Urutkan'}
                </button>
              </div>
            </div>

            {navItems.map((item, idx) => {
              const Icon = item.icon;
              const active = activeTab === item.key;
              const isFirst = idx === 0;
              const isLast = idx === navItems.length - 1;
              return (
                <div
                  key={item.key}
                  draggable
                  onDragStart={() => setDraggingTab(item.key)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (draggingTab) reorderNavByDrag(draggingTab, item.key);
                    setDraggingTab(null);
                  }}
                  onDragEnd={() => setDraggingTab(null)}
                  className={`group flex items-center gap-1 rounded-lg transition-colors ${
                    draggingTab === item.key ? 'opacity-50' : ''
                  } ${
                    active
                      ? 'bg-slate-900 text-white'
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
                        className={`text-xs font-mono tabular-nums group-hover:hidden ${
                          active ? 'text-slate-300' : 'text-slate-400'
                        }`}
                      >
                        {item.meta}
                      </span>
                    )}
                  </button>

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
                </div>
              );
            })}
          </nav>

          {/* Quiet workspace summary footer */}
          <div className="p-4 border-t border-slate-200 text-xs text-slate-500 space-y-1">
            <div className="font-medium text-slate-700 truncate">Mode Penyimpanan Lokal</div>
            <div>Data tersimpan otomatis di browser</div>
          </div>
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
                <span className="text-lg font-bold tracking-tight text-slate-900">
                  KartuStok AI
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
              <nav className="flex-1 p-3 space-y-1">
                <div className="flex items-center justify-between px-2 pb-1.5 text-[11px]">
                  <span className="font-medium text-slate-400">Navigasi</span>
                  <div className="flex items-center gap-2">
                    {isReorderingNav && isCustomNavOrder && (
                      <button
                        type="button"
                        onClick={resetNavOrder}
                        className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Reset
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setIsReorderingNav((v) => !v)}
                      className={`inline-flex items-center gap-1 font-medium ${
                        isReorderingNav ? 'text-blue-700' : 'text-slate-500'
                      }`}
                    >
                      <ArrowUpDown className="w-3 h-3" />
                      {isReorderingNav ? 'Selesai' : 'Urutkan'}
                    </button>
                  </div>
                </div>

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
                          ? 'bg-slate-900 text-white'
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

                      {isReorderingNav && (
                        <div className="flex items-center gap-0.5 pr-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={isFirst}
                            onClick={() => moveNavItem(item.key, 'up')}
                            aria-label={`Pindah ${item.label} ke atas`}
                            className={`p-1.5 rounded disabled:opacity-25 ${
                              active ? 'text-white hover:bg-slate-800' : 'text-slate-500 hover:bg-slate-200'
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
                              active ? 'text-white hover:bg-slate-800' : 'text-slate-500 hover:bg-slate-200'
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
              {activeTab === 'file-input' ? (
                <button
                  type="button"
                  onClick={() => setActiveTab('sheet')}
                  className="px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  Lihat Kartu Stok
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveTab('file-input')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Input CSV / Excel
                </button>
              )}
            </div>
          </header>

          {/* Main Scrollable Content */}
          <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto">
            {activeTab === 'sheet' && (
              <StockCardTable
                items={items}
                computedItems={computedItems}
                dateConfig={dateConfig}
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

            {activeTab === 'file-input' && (
              <CsvExcelInputPanel
                items={items}
                computedItems={computedItems}
                dateConfig={dateConfig}
                onCommitStructuredImport={handleCommitStructuredImport}
                onApplyAiEntries={handleApplyAiEntries}
                onResetToTemplate={handleResetToTemplate}
                onNavigateToSheet={() => setActiveTab('sheet')}
              />
            )}

            {activeTab === 'sales' && (
              <SalesPanel
                computedItems={computedItems}
                dateConfig={dateConfig}
                salesRecords={salesRecords}
                onRecordSale={handleRecordSale}
                onRecordBulkSales={handleRecordBulkSales}
                onDeleteSale={handleDeleteSale}
              />
            )}

            {activeTab === 'outbound' && (
              <OutboundPanel
                computedItems={computedItems}
                dateConfig={dateConfig}
                outbounds={outbounds}
                preselectedItemId={outboundPreselectId}
                onRecordOutbound={handleRecordOutbound}
                onDispatchCourier={(outbound) => {
                  setDraftCourierOutbound(outbound);
                  setActiveTab('transporter');
                }}
              />
            )}

            {activeTab === 'transporter' && (
              <TransporterPanel
                shipments={shipments}
                draftOutbound={draftCourierOutbound}
                onClearDraftOutbound={() => setDraftCourierOutbound(null)}
                onCreateShipment={handleCreateShipment}
                onUpdateShipment={handleUpdateShipment}
                onDeleteShipment={handleDeleteShipment}
              />
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
