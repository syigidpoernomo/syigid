import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Search,
  Download,
  FileSpreadsheet,
  Upload,
  Plus,
  LayoutDashboard,
  AlertTriangle,
  CheckCircle2,
  X,
  Lock,
  Info,
  Store,
} from 'lucide-react';
import type { ComputedStockItem, DateColumnsConfig, StockItem } from '../types/stock';
import { formatIsoToSlot, parseUploadedSpreadsheetFile } from '../utils/stockEngine';
import { InputReviewModal, type ReviewPayload } from './InputReviewModal';

interface StorageTokoPanelProps {
  items: StockItem[];
  computedItems: ComputedStockItem[];
  dateConfig: DateColumnsConfig;
  isEditLocked?: boolean;
  onRequestUnlock?: (actionLabel?: string) => void;
  onUpdateItem: (id: string, updater: (item: StockItem) => StockItem) => void;
  onAddManualItem: (item: {
    barcode: string;
    plu: string;
    namaBarang: string;
    alokasiDcAwal: number;
  }) => void;
  onImportData: (items: StockItem[], dateConfig: DateColumnsConfig) => void;
  onOpenDashboard?: () => void;
}

type FilterMode = 'all' | 'low_stock' | 'empty';

export const StorageTokoPanel: React.FC<StorageTokoPanelProps> = ({
  items,
  computedItems,
  dateConfig,
  isEditLocked = false,
  onRequestUnlock,
  onUpdateItem,
  onAddManualItem,
  onImportData,
  onOpenDashboard,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [nameFilter, setNameFilter] = useState<string>('ALL');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const [reviewPayload, setReviewPayload] = useState<ReviewPayload | null>(null);

  // Quick Add SKU modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [newSku, setNewSku] = useState({
    barcode: '',
    plu: '',
    namaBarang: '',
    sisaBarang: 0,
  });

  // Inline local draft for Sisa Barang while typing so typing doesn't jump mid-keystroke
  const [editingSisa, setEditingSisa] = useState<Record<string, string>>({});

  // Build unique brand / first-word options from Nama Barang for quick name filtering
  const namePrefixOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of computedItems) {
      const firstWord = (item.namaBarang || '')
        .trim()
        .split(/\s+/)[0]
        ?.replace(/[^a-zA-Z0-9&-]/g, '')
        .toUpperCase();
      if (firstWord && firstWord.length >= 2) {
        counts.set(firstWord, (counts.get(firstWord) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => a[0].localeCompare(b[0], 'id-ID', { sensitivity: 'base', numeric: true }));
  }, [computedItems]);

  const hasActiveFilter = search.trim() !== '' || nameFilter !== 'ALL' || filterMode !== 'all';

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const prefixUpper = nameFilter !== 'ALL' ? nameFilter.toUpperCase() : '';
    return computedItems.filter((item) => {
      if (filterMode === 'low_stock' && (item.sisa > 5 || item.sisa <= 0)) return false;
      if (filterMode === 'empty' && item.sisa > 0) return false;
      if (prefixUpper) {
        const nameUpper = (item.namaBarang || '').trim().toUpperCase();
        const firstWord = nameUpper.split(/\s+/)[0]?.replace(/[^a-zA-Z0-9&-]/g, '') || '';
        if (firstWord !== prefixUpper && !nameUpper.startsWith(prefixUpper)) return false;
      }
      if (!q) return true;
      return (
        item.namaBarang.toLowerCase().includes(q) ||
        item.barcode.toLowerCase().includes(q) ||
        item.plu.toLowerCase().includes(q)
      );
    });
  }, [computedItems, search, nameFilter, filterMode]);

  const stats = useMemo(() => {
    return computedItems.reduce(
      (acc, i) => ({
        skuCount: acc.skuCount + 1,
        totalSisa: acc.totalSisa + i.sisa,
        lowStockCount: acc.lowStockCount + (i.sisa > 0 && i.sisa <= 5 ? 1 : 0),
        emptyCount: acc.emptyCount + (i.sisa <= 0 ? 1 : 0),
      }),
      { skuCount: 0, totalSisa: 0, lowStockCount: 0, emptyCount: 0 }
    );
  }, [computedItems]);

  const filteredTotalSisa = useMemo(
    () => filteredItems.reduce((sum, i) => sum + i.sisa, 0),
    [filteredItems]
  );

  const handleUpdateTextField = (
    id: string,
    field: 'barcode' | 'plu' | 'namaBarang',
    value: string
  ) => {
    onUpdateItem(id, (item) => ({
      ...item,
      [field]: value,
      updatedAt: new Date().toISOString(),
    }));
  };

  const commitSisaAdjustment = (computed: ComputedStockItem, rawValue: string) => {
    setEditingSisa((prev) => {
      const next = { ...prev };
      delete next[computed.id];
      return next;
    });

    const trimmed = rawValue.trim();
    if (trimmed === '') return;
    const targetSisa = Math.max(0, Math.round(Number(trimmed)));
    if (!Number.isFinite(targetSisa) || targetSisa === computed.sisa) return;

    const delta = targetSisa - computed.sisa;
    const todaySlot =
      dateConfig.outDates[dateConfig.outDates.length - 1] ||
      formatIsoToSlot(new Date().toISOString().slice(0, 10));

    onUpdateItem(computed.id, (item) => {
      const currentDcAwal = Number(item.alokasiDcAwal) || 0;
      if (currentDcAwal + delta >= 0) {
        return {
          ...item,
          alokasiDcAwal: currentDcAwal + delta,
          updatedAt: new Date().toISOString(),
        };
      }
      // If reduction exceeds alokasiDcAwal (stock came from DC Tambahan / IBT), zero DC Awal & record remainder in today's OUT
      const remainderOut = Math.abs(currentDcAwal + delta);
      return {
        ...item,
        alokasiDcAwal: 0,
        out: {
          ...item.out,
          [todaySlot]: (Number(item.out[todaySlot]) || 0) + remainderOut,
        },
        updatedAt: new Date().toISOString(),
      };
    });
  };

  const handleExportExcel = () => {
    const rows: Array<Array<string | number>> = [
      ['NOMOR', 'BARCODE', 'PLU', 'NAMA BARANG', 'SISA BARANG'],
      ...filteredItems.map((item, idx) => [
        idx + 1,
        item.barcode || '',
        item.plu || '',
        item.namaBarang || '',
        item.sisa,
      ]),
      ['', '', '', 'TOTAL', filteredTotalSisa],
    ];

    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [{ wch: 8 }, { wch: 20 }, { wch: 16 }, { wch: 36 }, { wch: 16 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'STORAGE TOKO');
    const dateStamp = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `STORAGE_TOKO_${dateStamp}.xlsx`);
  };

  const handleExportCsv = () => {
    const esc = (v: string | number) => {
      const s = String(v ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [
      ['NOMOR', 'BARCODE', 'PLU', 'NAMA BARANG', 'SISA BARANG'].join(','),
      ...filteredItems.map((item, idx) =>
        [idx + 1, esc(item.barcode), esc(item.plu), esc(item.namaBarang), item.sisa].join(',')
      ),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `STORAGE_TOKO_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    setImportSuccess(null);
    try {
      const parsed = await parseUploadedSpreadsheetFile(file);
      if (parsed.items.length === 0) {
        setImportError(
          'File tidak berisi baris barang yang valid. Pastikan kolom BARCODE, PLU, atau NAMA BARANG terisi.'
        );
      } else {
        onImportData(parsed.items, parsed.dateConfig);
        setImportSuccess(
          `Berhasil mengimpor ${parsed.items.length} baris dari "${file.name}" dan disinkronkan ke Dashboard.`
        );
      }
    } catch (err: unknown) {
      setImportError(err instanceof Error ? err.message : 'Gagal membaca file spreadsheet.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCreateSku = (e: React.FormEvent) => {
    e.preventDefault();
    const barcode = newSku.barcode.trim();
    const plu = newSku.plu.trim();
    const nama = (newSku.namaBarang.trim() || plu || barcode).toUpperCase();
    const qty = Math.max(0, Math.round(Number(newSku.sisaBarang) || 0));
    if (!nama) return;

    setReviewPayload({
      title: 'Tambah Barang Storage Toko',
      question: 'Apakah sudah benar?',
      subtitle: 'Barang baru ini akan ditambahkan ke Storage Toko dan langsung tersinkron ke Dashboard.',
      confirmTone: 'slate',
      confirmLabel: 'Ya, Sudah Benar & Simpan',
      metadata: [
        { label: 'Nama Barang', value: nama, emphasis: true },
        { label: 'Sisa Barang Awal', value: `${qty.toLocaleString('id-ID')} pcs`, emphasis: true },
        { label: 'Barcode', value: barcode || '—' },
        { label: 'PLU', value: plu || '—' },
      ],
      items: [
        {
          skuLabel: nama,
          codeLabel: [barcode, plu].filter(Boolean).join(' · ') || undefined,
          qtyLabel: `${qty.toLocaleString('id-ID')} pcs`,
          extraLabel: 'Sinkron ke Dashboard',
        },
      ],
      onConfirm: () => {
        onAddManualItem({
          barcode,
          plu,
          namaBarang: nama,
          alokasiDcAwal: qty,
        });
        setNewSku({ barcode: '', plu: '', namaBarang: '', sisaBarang: 0 });
        setShowAddModal(false);
        setImportSuccess('Barang baru ditambahkan dan langsung tersinkron ke Dashboard.');
        setReviewPayload(null);
      },
    });
  };

  return (
    <div className="space-y-5">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Total SKU Storage Toko</span>
            <Store className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {stats.skuCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">Sinkron otomatis dengan Dashboard</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Total Sisa Barang</div>
          <div className="mt-1.5 text-2xl font-semibold text-emerald-700 font-mono tabular-nums">
            {stats.totalSisa.toLocaleString('id-ID')}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Mengikuti kalkulasi Sisa di Excel Dashboard
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Stok Menipis / Habis</div>
          <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
            <span className="text-2xl font-semibold text-amber-700">{stats.lowStockCount}</span>
            <span className="text-xs text-slate-400">≤5 pcs</span>
            <span className="text-slate-300">·</span>
            <span className="text-lg font-semibold text-red-600">{stats.emptyCount}</span>
            <span className="text-xs text-slate-400">habis</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">Pemantauan stok gudang toko real-time</div>
        </div>
      </div>

      {/* Notices */}
      {importError && (
        <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{importError}</span>
          </div>
          <button type="button" onClick={() => setImportError(null)} className="text-red-500">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {importSuccess && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-sm text-emerald-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{importSuccess}</span>
          </div>
          <button type="button" onClick={() => setImportSuccess(null)} className="text-emerald-600">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Excel-style Table Container */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Toolbar */}
        <div className="p-4 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter nama barang, barcode, PLU..."
                aria-label="Filter berdasarkan nama barang, barcode, atau PLU"
                className="w-full pl-9 pr-8 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  title="Hapus pencarian"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {namePrefixOptions.length > 0 && (
              <select
                value={nameFilter}
                onChange={(e) => setNameFilter(e.target.value)}
                aria-label="Filter berdasarkan merek atau awalan nama barang"
                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600"
              >
                <option value="ALL">Semua Nama ({computedItems.length})</option>
                {namePrefixOptions.map(([prefix, count]) => (
                  <option key={prefix} value={prefix}>
                    {prefix} ({count})
                  </option>
                ))}
              </select>
            )}

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  ['all', 'Semua'],
                  ['low_stock', 'Stok ≤ 5'],
                  ['empty', 'Habis (0)'],
                ] as ReadonlyArray<readonly [FilterMode, string]>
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

            {hasActiveFilter && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setNameFilter('ALL');
                  setFilterMode('all');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <X className="w-3 h-3" />
                Reset
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isEditLocked && onRequestUnlock && (
              <button
                type="button"
                onClick={() =>
                  onRequestUnlock('Buka kunci PIN untuk mengubah data Storage Toko & Dashboard')
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100 transition-colors whitespace-nowrap shrink-0"
              >
                <Lock className="w-3.5 h-3.5 text-amber-700" />
                Terkunci PIN · Buka
              </button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              Impor Excel/CSV
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={filteredItems.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Ekspor .xlsx
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredItems.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Ekspor .csv
            </button>
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              SKU Baru
            </button>
            {onOpenDashboard && (
              <button
                type="button"
                onClick={onOpenDashboard}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0"
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                Lihat Dashboard
              </button>
            )}
          </div>
        </div>

        {/* Sync Info Strip */}
        <div className="px-4 py-2 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span>
            Data Excel <strong>Storage Toko</strong> terhubung langsung dengan{' '}
            <strong>Dashboard</strong> — perubahan pada Barcode, PLU, Nama Barang, atau Sisa Barang
            otomatis tersinkron dua arah.
          </span>
          <span className="font-mono tabular-nums text-slate-500">
            Menampilkan {filteredItems.length} dari {items.length} SKU
          </span>
        </div>

        {/* 5-Column Excel Grid: Nomor | Barcode | PLU | Nama Barang | Sisa Barang */}
        {filteredItems.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <Info className="w-8 h-8 text-slate-300 mx-auto" />
            <div className="text-sm font-medium text-slate-800">
              {items.length === 0
                ? 'Belum ada data barang di Storage Toko'
                : 'Tidak ada barang yang cocok dengan pencarian atau filter'}
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Data pada Storage Toko otomatis mengikuti Excel di menu Dashboard. Tambahkan SKU baru
              atau impor file Excel/CSV untuk mulai mengisi.
            </p>
            <div className="pt-2 flex items-center justify-center gap-2">
              {items.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setNameFilter('ALL');
                    setFilterMode('all');
                  }}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Reset Filter
                </button>
              )}
              {onOpenDashboard && (
                <button
                  type="button"
                  onClick={onOpenDashboard}
                  className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800"
                >
                  Buka Dashboard
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto touch-auto overscroll-auto stock-scroll">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                  <th className="py-2.5 px-3 border-r border-slate-200 w-16 text-center bg-slate-100/70">
                    Nomor
                  </th>
                  <th className="py-2.5 px-4 border-r border-slate-200 min-w-[200px]">
                    Barcode
                  </th>
                  <th className="py-2.5 px-4 border-r border-slate-200 min-w-[160px]">
                    PLU
                  </th>
                  <th className="py-2.5 px-4 border-r border-slate-200 min-w-[240px]">
                    Nama Barang
                  </th>
                  <th className="py-2.5 px-4 text-right bg-emerald-50/70 text-emerald-900 min-w-[160px]">
                    Sisa Barang
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredItems.map((item, idx) => {
                  const sisaDraft = editingSisa[item.id];
                  const displayedSisa = sisaDraft !== undefined ? sisaDraft : String(item.sisa);
                  const isLow = item.sisa > 0 && item.sisa <= 5;
                  const isZero = item.sisa <= 0;

                  return (
                    <tr
                      key={item.id}
                      title={item.namaBarang ? `${item.namaBarang} (Sisa: ${item.sisa})` : undefined}
                      className="hover:bg-blue-50/30 transition-colors"
                    >
                      {/* 1. Nomor */}
                      <td className="py-2 px-3 border-r border-slate-200 text-center font-mono text-xs text-slate-500 bg-slate-50/40 tabular-nums">
                        {idx + 1}
                      </td>

                      {/* 2. Barcode */}
                      <td className="p-0 border-r border-slate-200">
                        <input
                          type="text"
                          value={item.barcode}
                          onChange={(e) => handleUpdateTextField(item.id, 'barcode', e.target.value)}
                          placeholder="—"
                          aria-label={`Barcode baris ${idx + 1}`}
                          className="w-full px-4 py-2 text-sm font-mono text-slate-900 bg-transparent focus:bg-white focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-600"
                        />
                      </td>

                      {/* 3. PLU */}
                      <td className="p-0 border-r border-slate-200">
                        <input
                          type="text"
                          value={item.plu}
                          onChange={(e) => handleUpdateTextField(item.id, 'plu', e.target.value)}
                          placeholder="—"
                          aria-label={`PLU baris ${idx + 1}`}
                          className="w-full px-4 py-2 text-sm font-mono text-slate-800 bg-transparent focus:bg-white focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-600"
                        />
                      </td>

                      {/* 4. Nama Barang */}
                      <td className="p-0 border-r border-slate-200">
                        <input
                          type="text"
                          value={item.namaBarang}
                          onChange={(e) =>
                            handleUpdateTextField(item.id, 'namaBarang', e.target.value)
                          }
                          placeholder="—"
                          aria-label={`Nama Barang baris ${idx + 1}`}
                          className="w-full px-4 py-2 text-sm text-slate-900 bg-transparent focus:bg-white focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-600"
                        />
                      </td>

                      {/* 5. Sisa Barang */}
                      <td
                        className={`p-0 text-right ${
                          isZero
                            ? 'bg-red-50/40'
                            : isLow
                            ? 'bg-amber-50/40'
                            : 'bg-emerald-50/30'
                        }`}
                      >
                        <input
                          type="number"
                          min={0}
                          value={displayedSisa}
                          onChange={(e) =>
                            setEditingSisa((prev) => ({
                              ...prev,
                              [item.id]: e.target.value,
                            }))
                          }
                          onBlur={(e) => commitSisaAdjustment(item, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              (e.target as HTMLInputElement).blur();
                            } else if (e.key === 'Escape') {
                              setEditingSisa((prev) => {
                                const next = { ...prev };
                                delete next[item.id];
                                return next;
                              });
                            }
                          }}
                          aria-label={`Sisa Barang baris ${idx + 1}`}
                          className={`w-full px-4 py-2 text-right text-sm font-mono font-semibold tabular-nums bg-transparent focus:bg-white focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-600 ${
                            isZero
                              ? 'text-red-700'
                              : isLow
                              ? 'text-amber-800'
                              : 'text-emerald-800'
                          }`}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100/80 border-t-2 border-slate-300 text-xs font-semibold text-slate-800">
                  <td colSpan={4} className="py-2.5 px-4 border-r border-slate-200 text-right">
                    TOTAL SISA BARANG ({filteredItems.length} SKU)
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-sm text-emerald-900 bg-emerald-50/70">
                    {filteredTotalSisa.toLocaleString('id-ID')}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* Add SKU Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Tambah Barang ke Storage Toko
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Otomatis masuk ke tabel Excel Dashboard
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-slate-700 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateSku} className="p-5 space-y-3.5 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Barcode</label>
                  <input
                    type="text"
                    value={newSku.barcode}
                    onChange={(e) => setNewSku((s) => ({ ...s, barcode: e.target.value }))}
                    placeholder="89927..."
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">PLU</label>
                  <input
                    type="text"
                    value={newSku.plu}
                    onChange={(e) => setNewSku((s) => ({ ...s, plu: e.target.value }))}
                    placeholder="100234"
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Barang (untuk catatan Dashboard)
                </label>
                <input
                  type="text"
                  value={newSku.namaBarang}
                  onChange={(e) => setNewSku((s) => ({ ...s, namaBarang: e.target.value }))}
                  placeholder="Contoh: BUKU TULIS A5"
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Sisa Barang Awal
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={newSku.sisaBarang}
                  onChange={(e) =>
                    setNewSku((s) => ({ ...s, sisaBarang: Math.max(0, Number(e.target.value) || 0) }))
                  }
                  className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600"
                />
              </div>
              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800"
                >
                  Tinjau & Sinkronkan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <InputReviewModal review={reviewPayload} onClose={() => setReviewPayload(null)} />
    </div>
  );
};
