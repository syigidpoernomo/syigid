import React, { useEffect, useMemo, useState } from 'react';
import {
  ShoppingBag,
  Search,
  Download,
  CheckCircle2,
  Trash2,
  Calendar,
  Upload,
} from 'lucide-react';
import type {
  ComputedStockItem,
  DateColumnsConfig,
  PaymentMethod,
  SaleChannel,
  SaleRecord,
} from '../types/stock';
import { formatIsoToSlot } from '../utils/stockEngine';
import { BulkSalesInputCard } from './BulkSalesInputCard';
import { InputReviewModal, type ReviewPayload } from './InputReviewModal';

interface SalesPanelProps {
  computedItems: ComputedStockItem[];
  dateConfig: DateColumnsConfig;
  salesRecords: SaleRecord[];
  onRecordSale: (payload: {
    itemId: string;
    qty: number;
    unitPrice: number;
    customerName: string;
    channel: SaleChannel;
    paymentMethod: PaymentMethod;
    alsoRecordOut: boolean;
    outDateSlot: string;
    notes: string;
  }) => void;
  onRecordBulkSales: (
    entries: Array<{
      itemId: string | null;
      barcode: string;
      plu: string;
      namaBarang: string;
      dateSlot: string;
      qty: number;
    }>,
    autoAddNewSkus?: boolean
  ) => {
    savedCount: number;
    totalQty: number;
    createdSkuCount: number;
    skippedUnmatchedCount: number;
  };
  onDeleteSale: (saleId: string) => void;
}

const CHANNEL_LABELS: Record<SaleChannel, string> = {
  KASIR_TOKO: 'Kasir Toko',
  MARKETPLACE: 'Marketplace',
  WHATSAPP: 'WhatsApp / Direct',
  GROSIR: 'Grosir / B2B',
};

const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  TUNAI: 'Tunai',
  QRIS: 'QRIS',
  TRANSFER: 'Transfer Bank',
  KARTU: 'Kartu Debit/Kredit',
};

function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount || 0);
}

export const SalesPanel: React.FC<SalesPanelProps> = ({
  computedItems,
  dateConfig,
  salesRecords,
  onRecordSale,
  onRecordBulkSales,
  onDeleteSale,
}) => {
  const todayIso = new Date().toISOString().slice(0, 10);
  const [inputMode, setInputMode] = useState<'single' | 'bulk'>('single');
  const [selectedItemId, setSelectedItemId] = useState<string>(computedItems[0]?.id || '');
  const [qtyInput, setQtyInput] = useState<string>('1');
  const parsedQty = useMemo(() => {
    if (qtyInput.trim() === '') return 0;
    const n = Number(qtyInput);
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.round(n));
  }, [qtyInput]);
  const [outDateSlot, setOutDateSlot] = useState<string>(
    dateConfig.outDates[0] || formatIsoToSlot(todayIso)
  );
  const [customDateIso, setCustomDateIso] = useState<string>(dateConfig.eventStartDate || todayIso);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [viewTab, setViewTab] = useState<'history' | 'by-date' | 'by-sku'>('history');
  const [searchQuery, setSearchQuery] = useState('');
  const [channelFilter, setChannelFilter] = useState<'ALL' | SaleChannel>('ALL');
  const [dateTableFilter, setDateTableFilter] = useState<'all' | 'sold'>('all');
  const [dateTableSearch, setDateTableSearch] = useState('');
  const [reviewPayload, setReviewPayload] = useState<ReviewPayload | null>(null);

  useEffect(() => {
    if (
      outDateSlot !== '__custom__' &&
      !dateConfig.outDates.includes(outDateSlot) &&
      dateConfig.outDates[0]
    ) {
      setOutDateSlot(dateConfig.outDates[0]);
    }
  }, [dateConfig.outDates, outDateSlot]);

  useEffect(() => {
    if (!selectedItemId && computedItems[0]) {
      setSelectedItemId(computedItems[0].id);
    }
  }, [computedItems, selectedItemId]);

  const selectedItem = useMemo(
    () => computedItems.find((i) => i.id === selectedItemId),
    [computedItems, selectedItemId]
  );

  const stats = useMemo(() => {
    const totalQty = salesRecords.reduce((acc, s) => acc + s.qty, 0);
    const txCount = salesRecords.length;
    return { totalQty, txCount };
  }, [salesRecords]);

  const filteredSales = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return salesRecords.filter((s) => {
      if (channelFilter !== 'ALL' && s.channel !== channelFilter) return false;
      if (!q) return true;
      return (
        s.invoiceNo.toLowerCase().includes(q) ||
        s.namaBarang.toLowerCase().includes(q) ||
        s.plu.toLowerCase().includes(q) ||
        s.customerName.toLowerCase().includes(q)
      );
    });
  }, [salesRecords, searchQuery, channelFilter]);

  const skuSummary = useMemo(() => {
    const map: Record<
      string,
      {
        itemId: string;
        plu: string;
        namaBarang: string;
        txCount: number;
        qtySold: number;
        revenue: number;
      }
    > = {};

    for (const sale of salesRecords) {
      if (!map[sale.itemId]) {
        map[sale.itemId] = {
          itemId: sale.itemId,
          plu: sale.plu,
          namaBarang: sale.namaBarang,
          txCount: 0,
          qtySold: 0,
          revenue: 0,
        };
      }
      map[sale.itemId].txCount += 1;
      map[sale.itemId].qtySold += sale.qty;
      map[sale.itemId].revenue += sale.totalAmount;
    }

    return Object.values(map).sort((a, b) => b.revenue - a.revenue || b.qtySold - a.qtySold);
  }, [salesRecords]);

  const getSaleDateSlot = (sale: SaleRecord): string =>
    sale.saleDateSlot || sale.deductedOutDateSlot || formatIsoToSlot(sale.createdAt.slice(0, 10));

  // Ordered unique dates: active event dates first, plus any extra recorded sale dates
  const salesDateColumns = useMemo(() => {
    const ordered: string[] = [...dateConfig.outDates];
    for (const sale of salesRecords) {
      const slot = getSaleDateSlot(sale);
      if (slot && !ordered.includes(slot)) {
        ordered.push(slot);
      }
    }
    return ordered;
  }, [dateConfig.outDates, salesRecords]);

  // Daily summary for "Rekap per Tanggal" tab
  const dailySummary = useMemo(() => {
    const map: Record<
      string,
      {
        dateSlot: string;
        txCount: number;
        qtySold: number;
        skuSet: Set<string>;
      }
    > = {};

    for (const d of salesDateColumns) {
      map[d] = { dateSlot: d, txCount: 0, qtySold: 0, skuSet: new Set() };
    }

    for (const sale of salesRecords) {
      const d = getSaleDateSlot(sale);
      if (!map[d]) {
        map[d] = { dateSlot: d, txCount: 0, qtySold: 0, skuSet: new Set() };
      }
      map[d].txCount += 1;
      map[d].qtySold += sale.qty;
      map[d].skuSet.add(sale.itemId);
    }

    return salesDateColumns.map((d) => ({
      dateSlot: d,
      txCount: map[d]?.txCount || 0,
      skuCount: map[d]?.skuSet.size || 0,
      qtySold: map[d]?.qtySold || 0,
    }));
  }, [salesDateColumns, salesRecords]);

  // Matrix rows: Product x Event Dates for "Tabel Penjualan Berdasarkan Tanggal"
  const salesByDateMatrix = useMemo(() => {
    const perItemDate: Record<string, Record<string, number>> = {};
    const perItemTotal: Record<string, number> = {};
    const extraItemMeta: Record<string, { barcode: string; plu: string; namaBarang: string }> = {};

    for (const sale of salesRecords) {
      const d = getSaleDateSlot(sale);
      if (!perItemDate[sale.itemId]) perItemDate[sale.itemId] = {};
      perItemDate[sale.itemId][d] = (perItemDate[sale.itemId][d] || 0) + sale.qty;
      perItemTotal[sale.itemId] = (perItemTotal[sale.itemId] || 0) + sale.qty;
      if (!extraItemMeta[sale.itemId]) {
        extraItemMeta[sale.itemId] = {
          barcode: sale.barcode,
          plu: sale.plu,
          namaBarang: sale.namaBarang,
        };
      }
    }

    const seenIds = new Set<string>();
    const rows: Array<{
      id: string;
      no: number;
      barcode: string;
      plu: string;
      namaBarang: string;
      byDate: Record<string, number>;
      totalQty: number;
    }> = [];

    computedItems.forEach((item, idx) => {
      seenIds.add(item.id);
      rows.push({
        id: item.id,
        no: idx + 1,
        barcode: item.barcode,
        plu: item.plu,
        namaBarang: item.namaBarang,
        byDate: perItemDate[item.id] || {},
        totalQty: perItemTotal[item.id] || 0,
      });
    });

    // Include any historical sold items that were later deleted from stock card
    Object.entries(extraItemMeta).forEach(([id, meta]) => {
      if (seenIds.has(id)) return;
      rows.push({
        id,
        no: rows.length + 1,
        barcode: meta.barcode,
        plu: meta.plu,
        namaBarang: meta.namaBarang,
        byDate: perItemDate[id] || {},
        totalQty: perItemTotal[id] || 0,
      });
    });

    const q = dateTableSearch.trim().toLowerCase();
    const filtered = rows.filter((row) => {
      if (dateTableFilter === 'sold' && row.totalQty <= 0) return false;
      if (!q) return true;
      return (
        row.namaBarang.toLowerCase().includes(q) ||
        row.barcode.toLowerCase().includes(q) ||
        row.plu.toLowerCase().includes(q)
      );
    });

    const columnTotals: Record<string, number> = {};
    let grandTotalQty = 0;
    for (const d of salesDateColumns) {
      columnTotals[d] = 0;
    }
    for (const row of filtered) {
      grandTotalQty += row.totalQty;
      for (const d of salesDateColumns) {
        columnTotals[d] = (columnTotals[d] || 0) + (row.byDate[d] || 0);
      }
    }

    return { rows: filtered, columnTotals, grandTotalQty };
  }, [computedItems, salesRecords, salesDateColumns, dateTableFilter, dateTableSearch]);

  const handleExportSalesByDateCsv = () => {
    const header = ['NO', 'BARCODE', 'PLU', 'NAMA BARANG', ...salesDateColumns, 'TOTAL TERJUAL'];
    const bodyRows = salesByDateMatrix.rows.map((r, idx) => [
      idx + 1,
      r.barcode,
      r.plu,
      `"${r.namaBarang.replace(/"/g, '""')}"`,
      ...salesDateColumns.map((d) => r.byDate[d] || 0),
      r.totalQty,
    ]);
    const footer = [
      '',
      '',
      '',
      'TOTAL PENJUALAN HARIAN',
      ...salesDateColumns.map((d) => salesByDateMatrix.columnTotals[d] || 0),
      salesByDateMatrix.grandTotalQty,
    ];
    const csv = [header.join(','), ...bodyRows.map((r) => r.join(',')), footer.join(',')].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `PENJUALAN_PER_TANGGAL_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem || parsedQty <= 0) return;

    const finalOutDate =
      outDateSlot === '__custom__' ? formatIsoToSlot(customDateIso || todayIso) : outDateSlot;

    setReviewPayload({
      title: 'Peninjauan Input Penjualan Satuan',
      question: 'Apakah sudah benar?',
      subtitle:
        'Transaksi ini akan memperbarui kolom SALES Dashboard dan otomatis menyaring penjualan ke Booth terkait.',
      confirmTone: 'slate',
      confirmLabel: 'Ya, Sudah Benar & Simpan Penjualan',
      metadata: [
        { label: 'Produk', value: selectedItem.namaBarang },
        { label: 'Tanggal Penjualan', value: finalOutDate },
        {
          label: 'Qty Terjual',
          value: `${parsedQty.toLocaleString('id-ID')} pcs`,
          emphasis: true,
        },
        {
          label: 'Sales Dashboard Kini',
          value: `${(selectedItem.sales ?? 0).toLocaleString('id-ID')} pcs → ${(
            (selectedItem.sales ?? 0) + parsedQty
          ).toLocaleString('id-ID')} pcs`,
        },
      ],
      items: [
        {
          skuLabel: selectedItem.namaBarang,
          codeLabel: [selectedItem.barcode, selectedItem.plu ? `PLU ${selectedItem.plu}` : '']
            .filter(Boolean)
            .join(' · '),
          qtyLabel: `${parsedQty.toLocaleString('id-ID')} pcs`,
          extraLabel: `Tanggal ${finalOutDate}`,
        },
      ],
      onConfirm: () => {
        onRecordSale({
          itemId: selectedItem.id,
          qty: parsedQty,
          unitPrice: 0,
          customerName: 'Pelanggan Umum',
          channel: 'KASIR_TOKO',
          paymentMethod: 'TUNAI',
          alsoRecordOut: false,
          outDateSlot: finalOutDate,
          notes: '',
        });

        if (outDateSlot === '__custom__') {
          setOutDateSlot(finalOutDate);
        }

        setSuccessMsg(
          `Penjualan ${parsedQty} pcs ${selectedItem.namaBarang} tersimpan, memperbarui kolom SALES Dashboard & menyinkronkan Storage Booth.`
        );
        setQtyInput('1');
        setReviewPayload(null);
      },
    });
  };

  const handleExportSalesCsv = () => {
    const header = [
      'NO NOTA',
      'WAKTU',
      'PLU',
      'BARCODE',
      'NAMA BARANG',
      'QTY',
      'HARGA SATUAN',
      'TOTAL',
      'PELANGGAN',
      'KANAL',
      'PEMBAYARAN',
      'CATATAN',
    ];
    const rows = filteredSales.map((s) => [
      s.invoiceNo,
      new Date(s.createdAt).toLocaleString('id-ID'),
      s.plu,
      s.barcode,
      `"${s.namaBarang.replace(/"/g, '""')}"`,
      s.qty,
      s.unitPrice,
      s.totalAmount,
      `"${s.customerName.replace(/"/g, '""')}"`,
      CHANNEL_LABELS[s.channel],
      PAYMENT_LABELS[s.paymentMethod],
      `"${(s.notes || '').replace(/"/g, '""')}"`,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `PENJUALAN_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Total Unit Terjual</div>
          <div className="mt-1.5 text-2xl font-semibold text-emerald-700 font-mono tabular-nums">
            {stats.totalQty.toLocaleString('id-ID')}{' '}
            <span className="text-xs font-sans font-normal text-slate-500">pcs</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">Tersinkron ke Dashboard &amp; Storage Booth</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Jumlah Transaksi</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {stats.txCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">Nota penjualan tercatat</div>
        </div>
      </div>

      {/* Mode Switcher: Single Entry vs Bulk / Template */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setInputMode('single')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              inputMode === 'single'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            Input Satuan
          </button>
          <button
            type="button"
            onClick={() => setInputMode('bulk')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              inputMode === 'bulk'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            Input Massal / Template
          </button>
        </div>

        <div className="text-xs text-slate-500">
          {inputMode === 'single'
            ? 'Catat transaksi satu per satu atau beralih ke Input Massal untuk unggah template CSV/Excel.'
            : 'Unduh template daftar atau matriks tanggal event, lalu unggah, tempel, atau isi massal sekaligus.'}
        </div>
      </div>

      {inputMode === 'bulk' && successMsg && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-xs text-emerald-800 flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successMsg}</span>
          </span>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            className="text-emerald-700 hover:text-emerald-900 font-medium whitespace-nowrap"
          >
            Tutup
          </button>
        </div>
      )}

      {inputMode === 'bulk' ? (
        <BulkSalesInputCard
          computedItems={computedItems}
          dateConfig={dateConfig}
          onCommitBulkSales={onRecordBulkSales}
          onSuccess={(msg) => setSuccessMsg(msg)}
        />
      ) : (
        /* Main Split Workspace */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Record New Sale Form */}
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Catat Penjualan</h2>
            <p className="text-sm text-slate-600 mt-0.5">
              Setiap transaksi otomatis memperbarui kolom <span className="font-mono text-xs text-slate-800">SALES</span>{' '}
              pada Dashboard dan tersaring otomatis di Storage Booth.
            </p>
          </div>

          {successMsg && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5 text-xs text-emerald-800 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          <div className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Pilih Produk
              </label>
              <select
                value={selectedItemId}
                onChange={(e) => setSelectedItemId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              >
                {computedItems.length === 0 && <option value="">Belum ada SKU di Dashboard</option>}
                {computedItems.map((item) => (
                  <option key={item.id} value={item.id}>
                    [{item.plu || item.barcode || 'SKU'}] {item.namaBarang}
                  </option>
                ))}
              </select>
            </div>

            {selectedItem && (
              <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-xs">
                <span className="text-slate-500">Sales Dashboard</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {selectedItem.sales ?? 0} pcs
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Tanggal Penjualan
                </label>
                <select
                  value={outDateSlot}
                  onChange={(e) => setOutDateSlot(e.target.value)}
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
                  Qty Terjual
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
              </div>
            </div>

            {outDateSlot === '__custom__' && (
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
          </div>

          <button
            type="submit"
            disabled={!selectedItem || parsedQty <= 0}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors"
          >
            <ShoppingBag className="w-4 h-4" />
            Tinjau Penjualan
          </button>
        </form>

        {/* Right: Sales History & Per-SKU Summary */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start flex-wrap">
                <button
                  type="button"
                  onClick={() => setViewTab('history')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    viewTab === 'history'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Riwayat ({salesRecords.length})
                </button>
                <button
                  type="button"
                  onClick={() => setViewTab('by-date')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    viewTab === 'by-date'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Rekap Harian ({dailySummary.length})
                </button>
                <button
                  type="button"
                  onClick={() => setViewTab('by-sku')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    viewTab === 'by-sku'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Per Produk ({skuSummary.length})
                </button>
              </div>

              <button
                type="button"
                disabled={filteredSales.length === 0}
                onClick={handleExportSalesCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap self-start sm:self-auto"
              >
                <Download className="w-3.5 h-3.5" />
                Ekspor CSV Penjualan
              </button>
            </div>

            {viewTab === 'history' && (
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nomor nota, nama barang, PLU, atau pembeli..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600"
                  />
                </div>
                <select
                  value={channelFilter}
                  onChange={(e) => setChannelFilter(e.target.value as 'ALL' | SaleChannel)}
                  className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  <option value="ALL">Semua Kanal</option>
                  {(Object.keys(CHANNEL_LABELS) as SaleChannel[]).map((k) => (
                    <option key={k} value={k}>
                      {CHANNEL_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {viewTab === 'history' ? (
            filteredSales.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <ShoppingBag className="w-7 h-7 text-slate-300 mx-auto" />
                <div className="text-sm font-medium text-slate-800">
                  Belum ada transaksi penjualan
                </div>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Catat transaksi pertama melalui formulir di sebelah kiri untuk mulai memantau
                  omzet dan memperbarui kolom SALES pada Dashboard.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto stock-scroll">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                      <th className="py-2.5 px-4">Nota / Waktu</th>
                      <th className="py-2.5 px-4">Produk</th>
                      <th className="py-2.5 px-4 text-right">Qty</th>
                      <th className="py-2.5 px-4 text-right">Total</th>
                      <th className="py-2.5 px-4">Pembeli / Kanal</th>
                      <th className="py-2.5 px-3 w-10" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredSales.map((sale) => (
                      <tr key={sale.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 align-top whitespace-nowrap">
                          <div className="font-mono font-medium text-slate-900">
                            {sale.invoiceNo}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                            Tgl {getSaleDateSlot(sale)} ·{' '}
                            {new Date(sale.createdAt).toLocaleTimeString('id-ID', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        </td>
                        <td className="py-3 px-4 align-top">
                          <div className="font-medium text-slate-900">{sale.namaBarang}</div>
                          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                            PLU {sale.plu || '—'} · {sale.barcode || '—'}
                          </div>
                        </td>
                        <td className="py-3 px-4 align-top text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {sale.qty} pcs
                        </td>
                        <td className="py-3 px-4 align-top text-right font-mono tabular-nums font-semibold text-emerald-700 whitespace-nowrap">
                          {formatRupiah(sale.totalAmount)}
                        </td>
                        <td className="py-3 px-4 align-top">
                          <div className="text-slate-800">{sale.customerName}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {CHANNEL_LABELS[sale.channel]} · {PAYMENT_LABELS[sale.paymentMethod]}
                          </div>
                        </td>
                        <td className="py-3 px-3 align-top text-right">
                          <button
                            type="button"
                            onClick={() => onDeleteSale(sale.id)}
                            title="Batalkan & hapus transaksi penjualan"
                            aria-label={`Hapus nota ${sale.invoiceNo}`}
                            className="text-slate-400 hover:text-red-600 p-1 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : viewTab === 'by-date' ? (
            <div className="overflow-x-auto stock-scroll">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2.5 px-4 whitespace-nowrap">Tanggal Event</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Transaksi</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Jumlah SKU</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Total Qty Terjual</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {dailySummary.map((row, idx) => (
                    <tr key={row.dateSlot} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-mono text-slate-900 font-medium whitespace-nowrap">
                        Hari {idx + 1} · {row.dateSlot}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {row.txCount}x
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {row.skuCount} SKU
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${
                          row.qtySold > 0 ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {row.qtySold} pcs
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : skuSummary.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              Rekap penjualan per produk akan muncul setelah ada transaksi tercatat.
            </div>
          ) : (
            <div className="overflow-x-auto stock-scroll">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2.5 px-4">Produk / PLU</th>
                    <th className="py-2.5 px-4 text-right">Transaksi</th>
                    <th className="py-2.5 px-4 text-right">Qty Terjual</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {skuSummary.map((row) => (
                    <tr key={row.itemId} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{row.namaBarang}</div>
                        <div className="text-[11px] font-mono text-slate-500">
                          PLU {row.plu || '—'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {row.txCount}x
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {row.qtySold} pcs
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
      )}

      {/* Full-Width Sales By Date Matrix Table (Produk x Tanggal Event) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-slate-500" />
              Tabel Penjualan Berdasarkan Tanggal
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {dateConfig.eventName ? `${dateConfig.eventName} · ` : ''}
              Rincian qty terjual per barang di setiap tanggal event ({salesDateColumns.length}{' '}
              tanggal)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={dateTableSearch}
                onChange={(e) => setDateTableSearch(e.target.value)}
                placeholder="Cari barcode, PLU, barang..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setDateTableFilter('all')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  dateTableFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Semua Produk
              </button>
              <button
                type="button"
                onClick={() => setDateTableFilter('sold')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  dateTableFilter === 'sold'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Hanya Terjual
              </button>
            </div>

            <button
              type="button"
              onClick={handleExportSalesByDateCsv}
              disabled={salesByDateMatrix.rows.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Ekspor CSV per Tanggal
            </button>
          </div>
        </div>

        {salesByDateMatrix.rows.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Calendar className="w-7 h-7 text-slate-300 mx-auto" />
            <div className="text-sm font-medium text-slate-800">
              {dateTableFilter === 'sold'
                ? 'Belum ada produk yang terjual pada filter ini'
                : 'Belum ada data barang untuk ditampilkan'}
            </div>
            <p className="text-xs text-slate-500">
              Catat penjualan melalui formulir di atas untuk melihat rincian penjualan harian per
              tanggal.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto stock-scroll">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2.5 px-3 border-r border-slate-200 w-10 text-center sticky left-0 z-10 bg-slate-50">
                    No
                  </th>
                  <th className="py-2.5 px-3 border-r border-slate-200 min-w-[125px]">Barcode</th>
                  <th className="py-2.5 px-3 border-r border-slate-200 min-w-[84px]">PLU</th>
                  <th className="py-2.5 px-3 border-r border-slate-200 min-w-[230px]">
                    Nama Barang
                  </th>
                  {salesDateColumns.map((d, idx) => (
                    <th
                      key={`sales-col-${d}`}
                      className="py-2 px-3 border-r border-slate-200 text-right min-w-[84px] bg-blue-50/40"
                    >
                      <div className="text-[10px] font-normal text-slate-500">Hari {idx + 1}</div>
                      <div className="font-mono text-slate-800">{d}</div>
                    </th>
                  ))}
                  <th className="py-2.5 px-3 text-right min-w-[92px] bg-emerald-50/60 text-emerald-900">
                    Total Terjual
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {salesByDateMatrix.rows.map((row, idx) => (
                  <tr key={row.id} className="hover:bg-slate-50/90 transition-colors">
                    <td className="py-2.5 px-3 border-r border-slate-200 text-center font-mono tabular-nums text-slate-500 sticky left-0 bg-white">
                      {idx + 1}
                    </td>
                    <td className="py-2.5 px-3 border-r border-slate-200 font-mono tabular-nums text-slate-700">
                      {row.barcode || '—'}
                    </td>
                    <td className="py-2.5 px-3 border-r border-slate-200 font-mono tabular-nums text-slate-700">
                      {row.plu || '—'}
                    </td>
                    <td className="py-2.5 px-3 border-r border-slate-200 font-medium text-slate-900">
                      <div className="truncate max-w-[260px]" title={row.namaBarang}>
                        {row.namaBarang}
                      </div>
                    </td>
                    {salesDateColumns.map((d) => {
                      const val = row.byDate[d] || 0;
                      return (
                        <td
                          key={`${row.id}-${d}`}
                          className={`py-2.5 px-3 border-r border-slate-200 text-right font-mono tabular-nums ${
                            val > 0
                              ? 'font-semibold text-emerald-700 bg-emerald-50/25'
                              : 'text-slate-300'
                          }`}
                        >
                          {val > 0 ? val : '—'}
                        </td>
                      );
                    })}
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold bg-emerald-50/40 ${
                        row.totalQty > 0 ? 'text-emerald-800' : 'text-slate-400'
                      }`}
                    >
                      {row.totalQty}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 border-t-2 border-slate-200 font-semibold text-slate-900">
                  <td colSpan={4} className="py-2.5 px-3 border-r border-slate-200 text-right">
                    Total Penjualan Harian
                  </td>
                  {salesDateColumns.map((d) => {
                    const total = salesByDateMatrix.columnTotals[d] || 0;
                    return (
                      <td
                        key={`total-${d}`}
                        className={`py-2.5 px-3 border-r border-slate-200 text-right font-mono tabular-nums ${
                          total > 0 ? 'text-blue-800' : 'text-slate-400'
                        }`}
                      >
                        {total}
                      </td>
                    );
                  })}
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-800 bg-emerald-50/60">
                    {salesByDateMatrix.grandTotalQty}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      <InputReviewModal review={reviewPayload} onClose={() => setReviewPayload(null)} />
    </div>
  );
};
