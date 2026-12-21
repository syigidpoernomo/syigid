import React, { useMemo, useRef, useState } from 'react';
import {
  Search,
  Upload,
  Download,
  FileSpreadsheet,
  Sparkles,
  Plus,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
  Calendar,
  Info,
  X,
  Lock,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type {
  AiAuditReport,
  ComputedStockItem,
  DateColumnsConfig,
  StockItem,
} from '../types/stock';
import {
  exportStockToCsv,
  exportStockToExcel,
  formatIsoToSlot,
  generateEventDateSlots,
  getEffectiveFisikDates,
  getLatestFisikInfo,
  parseSlotToIso,
  parseUploadedSpreadsheetFile,
} from '../utils/stockEngine';
import { InputReviewModal, type ReviewPayload } from './InputReviewModal';

interface StockCardTableProps {
  items: StockItem[];
  computedItems: ComputedStockItem[];
  dateConfig: DateColumnsConfig;
  onUpdateItem: (id: string, updater: (item: StockItem) => StockItem) => void;
  onDeleteItem: (id: string) => void;
  onAddManualItem: (item: { barcode: string; plu: string; namaBarang: string; alokasiDcAwal: number }) => void;
  onImportData: (items: StockItem[], dateConfig: DateColumnsConfig) => void;
  onResetToTemplate: () => Promise<void>;
  onApplyEventSchedule: (payload: { eventName: string; startIso: string; endIso: string }) => void;
  onAddDateColumn: (
    group: 'dcTambahanDates' | 'ibtDates' | 'outDates' | 'fisikDates' | 'all',
    label: string
  ) => void;
  onRenameDateColumn: (
    group: 'dcAwalDate' | 'dcTambahanDates' | 'ibtDates' | 'outDates' | 'fisikDates',
    oldDate: string,
    newDate: string
  ) => void;
  onRemoveDateColumn: (
    group: 'dcTambahanDates' | 'ibtDates' | 'outDates' | 'fisikDates',
    dateToRemove: string
  ) => void;
  onOpenAiInput: () => void;
  onQuickOutbound: (itemId: string) => void;
  isEditLocked?: boolean;
  sohEnabled?: boolean;
  finalStockEnabled?: boolean;
  onRequestUnlock?: (actionLabel?: string) => void;
}

type FilterMode = 'all' | 'variance' | 'low_stock';

export const StockCardTable: React.FC<StockCardTableProps> = ({
  items,
  computedItems,
  dateConfig,
  onUpdateItem,
  onDeleteItem,
  onAddManualItem,
  onImportData,
  onResetToTemplate,
  onApplyEventSchedule,
  onAddDateColumn,
  onRenameDateColumn,
  onRemoveDateColumn,
  onOpenAiInput,
  onQuickOutbound,
  isEditLocked = false,
  sohEnabled = false,
  finalStockEnabled = false,
  onRequestUnlock,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const todayIso = new Date().toISOString().slice(0, 10);

  const scrollTableBy = (deltaX: number) => {
    tableScrollRef.current?.scrollBy({ left: deltaX, behavior: 'smooth' });
  };

  const scrollTableToRatio = (ratio: number) => {
    const el = tableScrollRef.current;
    if (!el) return;
    const maxLeft = Math.max(0, el.scrollWidth - el.clientWidth);
    el.scrollTo({ left: Math.round(maxLeft * ratio), behavior: 'smooth' });
  };
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [viewMode, setViewMode] = useState<'full' | 'compact'>('full');
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);

  // Event schedule & date column picker state
  const [showDateForm, setShowDateForm] = useState(false);
  const [eventNameInput, setEventNameInput] = useState(dateConfig.eventName || '');
  const [eventStartIso, setEventStartIso] = useState(
    dateConfig.eventStartDate || parseSlotToIso(dateConfig.dcAwalDate) || todayIso
  );
  const [eventEndIso, setEventEndIso] = useState(
    dateConfig.eventEndDate ||
      parseSlotToIso(dateConfig.outDates[dateConfig.outDates.length - 1] || '') ||
      todayIso
  );
  const [newDateGroup, setNewDateGroup] = useState<
    'all' | 'dcTambahanDates' | 'ibtDates' | 'outDates' | 'fisikDates'
  >('all');
  const [newDateIso, setNewDateIso] = useState(todayIso);
  const [editingDateHeader, setEditingDateHeader] = useState<{
    group: 'dcAwalDate' | 'dcTambahanDates' | 'ibtDates' | 'outDates' | 'fisikDates';
    oldDate: string;
  } | null>(null);

  const fisikDates = useMemo(() => getEffectiveFisikDates(dateConfig), [dateConfig]);

  // Add single SKU modal state (ringkas 4 kolom: Barcode, PLU, Nama Barang, QTY)
  const [showAddSku, setShowAddSku] = useState(false);
  const [skuForm, setSkuForm] = useState({ barcode: '', plu: '', namaBarang: '', qty: 0 });

  // AI Audit state
  const [isAuditing, setIsAuditing] = useState(false);
  const [auditReport, setAuditReport] = useState<AiAuditReport | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [reviewPayload, setReviewPayload] = useState<ReviewPayload | null>(null);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return computedItems.filter((item) => {
      if (sohEnabled && filterMode === 'variance' && item.selisih === 0) return false;
      if (filterMode === 'low_stock' && item.sisa > 5) return false;
      if (!q) return true;
      return (
        item.namaBarang.toLowerCase().includes(q) ||
        item.barcode.toLowerCase().includes(q) ||
        item.plu.toLowerCase().includes(q)
      );
    });
  }, [computedItems, search, filterMode, sohEnabled]);

  const totals = useMemo(() => {
    return computedItems.reduce(
      (acc, i) => ({
        skuCount: acc.skuCount + 1,
        totalAlokasi: acc.totalAlokasi + i.totalItem,
        totalOut: acc.totalOut + i.totalOut,
        totalSisa: acc.totalSisa + i.sisa,
        varianceCount: acc.varianceCount + (i.selisih !== 0 ? 1 : 0),
      }),
      { skuCount: 0, totalAlokasi: 0, totalOut: 0, totalSisa: 0, varianceCount: 0 }
    );
  }, [computedItems]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    setImportSuccess(null);
    try {
      const parsed = await parseUploadedSpreadsheetFile(file);
      if (parsed.items.length === 0) {
        setImportError('File tidak berisi baris barang yang valid. Pastikan kolom BARCODE, PLU, atau NAMA BARANG terisi.');
      } else {
        onImportData(parsed.items, parsed.dateConfig);
        setImportSuccess(`Berhasil mengimpor ${parsed.items.length} baris SKU dari "${file.name}".`);
      }
    } catch (err: unknown) {
      setImportError(err instanceof Error ? err.message : 'Gagal membaca file spreadsheet.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRunAudit = async () => {
    setIsAuditing(true);
    setAuditError(null);
    try {
      const res = await fetch('/api/ai/audit-stock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: computedItems }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menjalankan audit AI.');
      }
      setAuditReport({
        headline: data.headline,
        findings: Array.isArray(data.findings) ? data.findings : [],
        generatedAt: new Date().toISOString(),
      });
    } catch (err: unknown) {
      setAuditError(err instanceof Error ? err.message : 'Terjadi kesalahan saat audit AI.');
    } finally {
      setIsAuditing(false);
    }
  };

  const handleCreateSkuSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nama = skuForm.namaBarang.trim().toUpperCase();
    if (!nama) return;
    const barcode = skuForm.barcode.trim();
    const plu = skuForm.plu.trim();
    const qty = Math.max(0, Math.round(Number(skuForm.qty) || 0));

    setReviewPayload({
      title: 'Tambah Barang Baru Dashboard',
      question: 'Apakah sudah benar?',
      subtitle: 'Barang baru ini akan ditambahkan langsung ke tabel Dashboard.',
      confirmTone: 'slate',
      confirmLabel: 'Ya, Sudah Benar & Simpan',
      metadata: [
        { label: 'Nama Barang', value: nama, emphasis: true },
        { label: 'Alokasi DC Awal', value: `${qty.toLocaleString('id-ID')} pcs`, emphasis: true },
        { label: 'Barcode', value: barcode || '—' },
        { label: 'PLU', value: plu || '—' },
      ],
      items: [
        {
          skuLabel: nama,
          codeLabel: [barcode, plu].filter(Boolean).join(' · ') || undefined,
          qtyLabel: `${qty.toLocaleString('id-ID')} pcs`,
          extraLabel: 'SKU Baru Dashboard',
        },
      ],
      onConfirm: () => {
        onAddManualItem({
          barcode,
          plu,
          namaBarang: nama,
          alokasiDcAwal: qty,
        });
        setSkuForm({ barcode: '', plu: '', namaBarang: '', qty: 0 });
        setShowAddSku(false);
        setReviewPayload(null);
      },
    });
  };

  const previewEventDays = useMemo(
    () => generateEventDateSlots(eventStartIso, eventEndIso),
    [eventStartIso, eventEndIso]
  );

  const handleOpenDateForm = () => {
    setEventNameInput(dateConfig.eventName || '');
    setEventStartIso(
      dateConfig.eventStartDate || parseSlotToIso(dateConfig.dcAwalDate) || todayIso
    );
    setEventEndIso(
      dateConfig.eventEndDate ||
        parseSlotToIso(dateConfig.outDates[dateConfig.outDates.length - 1] || '') ||
        todayIso
    );
    setShowDateForm((v) => !v);
  };

  const handleApplyEventSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventStartIso || !eventEndIso) return;
    const days = generateEventDateSlots(eventStartIso, eventEndIso);
    const cleanEventName = eventNameInput.trim();

    setReviewPayload({
      title: 'Peninjauan Jadwal Tanggal Event',
      question: 'Apakah sudah benar?',
      subtitle: 'Kolom tanggal di seluruh tabel Dashboard akan disesuaikan dengan rentang tanggal event ini.',
      confirmTone: 'slate',
      confirmLabel: 'Ya, Sudah Benar & Terapkan',
      metadata: [
        { label: 'Nama Event', value: cleanEventName || 'Event Aktif', emphasis: true },
        { label: 'Rentang Tanggal', value: `${eventStartIso} s/d ${eventEndIso}`, emphasis: true },
        { label: 'Jumlah Hari', value: `${days.length} hari (${days[0]} – ${days[days.length - 1]})` },
      ],
      onConfirm: () => {
        onApplyEventSchedule({
          eventName: cleanEventName,
          startIso: eventStartIso,
          endIso: eventEndIso,
        });
        setImportSuccess(
          `Tanggal event diperbarui${cleanEventName ? ` (${cleanEventName})` : ''}: ${days[0]} – ${days[days.length - 1]} (${days.length} hari).`
        );
        setShowDateForm(false);
        setReviewPayload(null);
      },
    });
  };

  const handleDateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDateIso) return;
    const formatted = formatIsoToSlot(newDateIso);
    const groupLabels: Record<typeof newDateGroup, string> = {
      all: 'Semua Grup (DC+, IBT, OUT, FISIK)',
      dcTambahanDates: 'ALOKASI DC TAMBAHAN',
      ibtDates: 'ALOKASI IBT',
      outDates: 'OUT (Barang Keluar)',
      fisikDates: 'FISIK (Stok Fisik)',
    };

    setReviewPayload({
      title: 'Tambah Kolom Tanggal Dashboard',
      question: 'Apakah sudah benar?',
      subtitle: 'Tanggal baru akan ditambahkan sebagai kolom pada grup tabel terpilih.',
      confirmTone: 'slate',
      confirmLabel: 'Ya, Sudah Benar & Tambah',
      metadata: [
        { label: 'Tanggal Baru', value: `${formatted} (${newDateIso})`, emphasis: true },
        { label: 'Grup Kolom', value: groupLabels[newDateGroup] },
      ],
      onConfirm: () => {
        onAddDateColumn(newDateGroup, formatted);
        setImportSuccess(`Tanggal ${formatted} ditambahkan ke kolom Dashboard.`);
        setReviewPayload(null);
      },
    });
  };

  const activeRangeLabel = useMemo(() => {
    const start = dateConfig.outDates[0] || dateConfig.dcAwalDate;
    const end = dateConfig.outDates[dateConfig.outDates.length - 1] || start;
    if (!start) return 'Belum diatur';
    return start === end ? start : `${start} – ${end}`;
  }, [dateConfig]);

  const updateCellNumber = (
    id: string,
    field: 'alokasiDcAwal' | 'sales' | 'fisik' | 'fisikAkhir' | 'soh',
    rawValue: string
  ) => {
    const trimmed = rawValue.trim();
    onUpdateItem(id, (item) => {
      if (field === 'alokasiDcAwal') {
        const n = Math.max(0, Math.round(Number(trimmed) || 0));
        return { ...item, alokasiDcAwal: n, updatedAt: new Date().toISOString() };
      }
      if (trimmed === '') {
        return { ...item, [field]: null, updatedAt: new Date().toISOString() };
      }
      const n = Math.max(0, Math.round(Number(trimmed) || 0));
      return { ...item, [field]: n, updatedAt: new Date().toISOString() };
    });
  };

  const updateDateCellNumber = (
    id: string,
    bucket: 'alokasiDcTambahan' | 'alokasiIbt' | 'out',
    dateKey: string,
    rawValue: string
  ) => {
    const n = Math.max(0, Math.round(Number(rawValue.trim()) || 0));
    onUpdateItem(id, (item) => {
      const nextBucket = { ...item[bucket] };
      if (n === 0) {
        delete nextBucket[dateKey];
      } else {
        nextBucket[dateKey] = n;
      }
      return { ...item, [bucket]: nextBucket, updatedAt: new Date().toISOString() };
    });
  };

  const updateFisikDateCell = (id: string, dateKey: string, rawValue: string) => {
    const trimmed = rawValue.trim();
    onUpdateItem(id, (item) => {
      const nextFisikByDate = { ...(item.fisikByDate || {}) };
      if (trimmed === '') {
        delete nextFisikByDate[dateKey];
      } else {
        nextFisikByDate[dateKey] = Math.max(0, Math.round(Number(trimmed) || 0));
      }
      const nextCandidate: StockItem = {
        ...item,
        fisikByDate: nextFisikByDate,
        fisik: null,
      };
      const { value: latestVal } = getLatestFisikInfo(nextCandidate, dateConfig);
      return {
        ...item,
        fisikByDate: nextFisikByDate,
        fisik: latestVal,
        updatedAt: new Date().toISOString(),
      };
    });
  };

  return (
    <div className="space-y-5">
      {/* KPI Summary Strip - clean single-level structural row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Total SKU Aktif</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {totals.skuCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Format Dashboard Stok
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Total Item Masuk</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {totals.totalAlokasi.toLocaleString('id-ID')}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Akumulasi DC Awal, Tambahan & IBT
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Barang Keluar / Sisa</div>
          <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
            <span className="text-2xl font-semibold text-slate-900">
              {totals.totalOut.toLocaleString('id-ID')}
            </span>
            <span className="text-xs text-slate-400">/</span>
            <span className="text-lg font-semibold text-emerald-700">
              {totals.totalSisa.toLocaleString('id-ID')} sisa
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Dihitung otomatis bebas salah rumus
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
          <div className="text-xs font-medium text-slate-500">
            {sohEnabled ? 'SKU Dengan Selisih' : 'SOH & Selisih'}
          </div>
          {sohEnabled ? (
            <>
              <div
                className={`mt-1.5 text-2xl font-semibold font-mono tabular-nums ${
                  totals.varianceCount > 0 ? 'text-red-600' : 'text-emerald-700'
                }`}
              >
                {totals.varianceCount}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {totals.varianceCount > 0
                  ? 'Perlu pengecekan Fisik vs SOH'
                  : 'Fisik sesuai dengan SOH'}
              </div>
            </>
          ) : (
            <>
              <div className="mt-1.5 text-xl font-semibold text-slate-400">Nonaktif</div>
              <div className="mt-1 text-xs text-slate-500">
                Aktifkan di Pengaturan Event setelah event berakhir
              </div>
            </>
          )}
        </div>
      </div>

      {/* Notifications */}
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
      {auditError && (
        <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{auditError}</span>
          </div>
          <button type="button" onClick={() => setAuditError(null)} className="text-red-500">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* AI Audit Report Drawer (if requested) */}
      {auditReport && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Hasil Audit Ketelitian AI
              </h3>
              <p className="text-sm text-slate-600 mt-0.5">{auditReport.headline}</p>
            </div>
            <button
              type="button"
              onClick={() => setAuditReport(null)}
              className="text-slate-400 hover:text-slate-600"
              aria-label="Tutup hasil audit"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {auditReport.findings.length === 0 ? (
            <div className="text-sm text-emerald-700 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              <span>Tidak ditemukan anomali signifikan pada kartu stok saat ini.</span>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 border-t border-slate-100">
              {auditReport.findings.map((f, idx) => (
                <div key={idx} className="py-2.5 flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-4 text-sm">
                  <div className="sm:w-44 shrink-0">
                    <span
                      className={`text-xs font-semibold ${
                        f.severity === 'CRITICAL'
                          ? 'text-red-700'
                          : f.severity === 'WARNING'
                          ? 'text-amber-700'
                          : 'text-blue-700'
                      }`}
                    >
                      {f.severity === 'CRITICAL'
                        ? 'Kritis'
                        : f.severity === 'WARNING'
                        ? 'Perlu Cek'
                        : 'Info'}
                    </span>
                    <span className="text-slate-300 mx-1.5">·</span>
                    <span className="font-mono text-xs text-slate-700">{f.skuLabel}</span>
                  </div>
                  <div className="flex-1 text-slate-800">
                    <div>{f.issue}</div>
                    <div className="text-xs text-slate-500 mt-0.5">{f.recommendation}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Sheet Container */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Workspace Toolbar */}
        <div className="p-4 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* Left: Search & Filter Tabs */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari barcode, PLU, atau barang..."
                className="w-full min-h-[44px] sm:min-h-[36px] pl-9 pr-3 py-2 sm:py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                (sohEnabled
                  ? [
                      ['all', 'Semua'],
                      ['variance', 'Ada Selisih'],
                      ['low_stock', 'Stok ≤ 5'],
                    ]
                  : [
                      ['all', 'Semua'],
                      ['low_stock', 'Stok ≤ 5'],
                    ]) as ReadonlyArray<readonly [FilterMode, string]>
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

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setViewMode('full')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  viewMode === 'full'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Kolom Penuh
              </button>
              <button
                type="button"
                onClick={() => setViewMode('compact')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  viewMode === 'compact'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Ringkas
              </button>
            </div>
          </div>

          {/* Right: File & AI Tools */}
          <div className="flex flex-wrap items-center gap-2">
            {isEditLocked && onRequestUnlock && (
              <button
                type="button"
                onClick={() => onRequestUnlock('Buka kunci PIN untuk mengubah atau menghapus data Dashboard')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100 transition-colors whitespace-nowrap shrink-0"
                title="Klik untuk memasukkan PIN agar bisa mengubah/menghapus data"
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
              onClick={() => exportStockToExcel(items, dateConfig)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Ekspor .xlsx
            </button>
            <button
              type="button"
              onClick={() => exportStockToCsv(items, dateConfig)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Ekspor .csv
            </button>
            <button
              type="button"
              onClick={handleOpenDateForm}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                showDateForm
                  ? 'text-blue-800 bg-blue-50 border-blue-300'
                  : 'text-slate-700 bg-white border-slate-300 hover:bg-slate-50'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              Tanggal Event
            </button>
            <button
              type="button"
              onClick={() => setShowAddSku(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              SKU Baru
            </button>
            <button
              type="button"
              onClick={handleRunAudit}
              disabled={isAuditing || items.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {isAuditing ? 'Mengaudit...' : 'Audit AI'}
            </button>
            <button
              type="button"
              onClick={onResetToTemplate}
              title="Muat ulang dari file TEMPLATE_KARTU_STOCK bawaan"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Template Asli
            </button>
          </div>
        </div>

        {/* Active Event Date Strip */}
        <div className="px-4 py-2.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-slate-600">
            <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span className="font-medium text-slate-800">
              {dateConfig.eventName ? dateConfig.eventName : 'Periode Event Aktif'}
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="font-mono tabular-nums text-slate-900 font-medium">
              {activeRangeLabel}
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="font-mono tabular-nums text-slate-500">
              {dateConfig.outDates.length} hari
            </span>
            <span className="hidden md:inline text-slate-400">
              (Klik tanggal di header tabel untuk ubah satuan)
            </span>
          </div>
          <button
            type="button"
            onClick={handleOpenDateForm}
            className="text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap shrink-0"
          >
            {showDateForm ? 'Tutup Pengaturan' : 'Pilih Tanggal Event'}
          </button>
        </div>

        {/* Inline Event Schedule & Calendar Date Picker Panel */}
        {showDateForm && (
          <div className="px-4 py-4 bg-slate-50 border-b border-slate-200 space-y-4 text-xs">
            {/* 1. Set Event Date Range */}
            <form
              onSubmit={handleApplyEventSubmit}
              className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
            >
              <div className="md:col-span-4 min-w-0">
                <label className="block font-medium text-slate-700 mb-1">
                  Nama Event (Opsional)
                </label>
                <input
                  type="text"
                  value={eventNameInput}
                  onChange={(e) => setEventNameInput(e.target.value)}
                  placeholder="Contoh: Bazaar Akhir Tahun / Expo Jakarta"
                  className="w-full min-w-0 px-3 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
              <div className="md:col-span-3 min-w-0">
                <label className="block font-medium text-slate-700 mb-1">
                  Tanggal Mulai Event
                </label>
                <input
                  type="date"
                  required
                  value={eventStartIso}
                  onChange={(e) => {
                    const nextStart = e.target.value;
                    setEventStartIso(nextStart);
                    if (eventEndIso && nextStart > eventEndIso) {
                      setEventEndIso(nextStart);
                    }
                  }}
                  className="w-full min-w-0 px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-mono focus:outline-none focus:border-blue-600"
                />
              </div>
              <div className="md:col-span-3 min-w-0">
                <label className="block font-medium text-slate-700 mb-1">
                  Tanggal Selesai Event
                </label>
                <input
                  type="date"
                  required
                  min={eventStartIso}
                  value={eventEndIso}
                  onChange={(e) => setEventEndIso(e.target.value)}
                  className="w-full min-w-0 px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-mono focus:outline-none focus:border-blue-600"
                />
              </div>
              <div className="md:col-span-2 min-w-0">
                <button
                  type="submit"
                  disabled={previewEventDays.length === 0}
                  className="w-full px-3 py-1.5 bg-slate-900 text-white font-medium rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  Tinjau ({previewEventDays.length} Hari)
                </button>
              </div>
            </form>

            {/* 2. Add 1 Specific Calendar Date */}
            <form
              onSubmit={handleDateSubmit}
              className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3"
            >
              <span className="font-medium text-slate-700">Tambah 1 tanggal tambahan:</span>
              <select
                value={newDateGroup}
                onChange={(e) =>
                  setNewDateGroup(
                    e.target.value as
                      | 'all'
                      | 'dcTambahanDates'
                      | 'ibtDates'
                      | 'outDates'
                      | 'fisikDates'
                  )
                }
                className="w-full sm:w-auto px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg"
              >
                <option value="all">Semua Grup (DC+, IBT, OUT, FISIK)</option>
                <option value="dcTambahanDates">ALOKASI DC TAMBAHAN</option>
                <option value="ibtDates">ALOKASI IBT</option>
                <option value="outDates">OUT (Barang Keluar)</option>
                <option value="fisikDates">FISIK (Stok Fisik)</option>
              </select>
              <input
                type="date"
                required
                value={newDateIso}
                onChange={(e) => setNewDateIso(e.target.value)}
                className="w-full sm:w-auto px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono"
              />
              <div className="flex items-center gap-2 sm:ml-auto">
                <button
                  type="submit"
                  className="flex-1 sm:flex-none px-3 py-1.5 bg-white text-slate-800 border border-slate-300 font-medium rounded-lg hover:bg-slate-100 whitespace-nowrap"
                >
                  Tinjau Tanggal
                </button>
                <button
                  type="button"
                  onClick={() => setShowDateForm(false)}
                  className="px-2.5 py-1.5 text-slate-500 hover:text-slate-900 whitespace-nowrap"
                >
                  Tutup
                </button>
              </div>
            </form>
          </div>
        )}

        {/* High-Density Stock Card Spreadsheet Grid */}
        {filteredItems.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <Info className="w-8 h-8 text-slate-300 mx-auto" />
            <div className="text-sm font-medium text-slate-800">
              {items.length === 0
                ? 'Belum ada data barang di Dashboard'
                : 'Tidak ada SKU yang cocok dengan pencarian atau filter Anda'}
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Unggah file Excel atau CSV melalui menu Barang Masuk untuk mengisi dan mengelola data
              Dashboard Anda dengan cepat.
            </p>
            <div className="pt-2 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={onOpenAiInput}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors"
              >
                Buka Barang Masuk
              </button>
              {items.length > 0 && (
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
          </div>
        ) : (
          <>
            {/* Compact horizontal scroll navigation bar so users can jump between column groups without scrolling to the bottom */}
            <div className="px-4 py-2 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-slate-500 mr-1">Lompat kolom:</span>
                <button
                  type="button"
                  onClick={() => scrollTableToRatio(0)}
                  className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap"
                >
                  Awal
                </button>
                {viewMode === 'full' && (
                  <>
                    <button
                      type="button"
                      onClick={() => scrollTableToRatio(0.28)}
                      className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap"
                    >
                      DC &amp; IBT
                    </button>
                    <button
                      type="button"
                      onClick={() => scrollTableToRatio(0.62)}
                      className="px-2 py-1 text-[11px] font-medium text-amber-900 bg-amber-50/70 border border-amber-200 rounded-md hover:bg-amber-100/70 transition-colors whitespace-nowrap"
                    >
                      OUT &amp; Sisa
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => scrollTableToRatio(1)}
                  className="px-2 py-1 text-[11px] font-medium text-indigo-900 bg-indigo-50/70 border border-indigo-200 rounded-md hover:bg-indigo-100/70 transition-colors whitespace-nowrap"
                >
                  Fisik &amp; SOH
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-mono text-slate-500 hidden sm:inline mr-1">
                  {filteredItems.length} baris
                </span>
                <button
                  type="button"
                  onClick={() => scrollTableBy(-360)}
                  title="Geser kolom ke kiri"
                  aria-label="Geser kolom ke kiri"
                  className="inline-flex items-center gap-0.5 min-h-[36px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 transition-colors"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Kiri
                </button>
                <button
                  type="button"
                  onClick={() => scrollTableBy(360)}
                  title="Geser kolom ke kanan"
                  aria-label="Geser kolom ke kanan"
                  className="inline-flex items-center gap-0.5 min-h-[36px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 transition-colors"
                >
                  Kanan
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="sm:hidden px-3 py-1.5 text-[11px] text-slate-500 bg-slate-50/80 border-b border-slate-200">
              Geser ke kiri/kanan atau atas/bawah dengan satu jari
            </div>

            <div
              ref={tableScrollRef}
              className="overflow-x-auto touch-auto overscroll-auto stock-scroll"
            >
              <table className="w-full border-collapse text-left">
                <thead className="sticky top-0 z-30 bg-slate-50 shadow-[0_1px_0_0_rgba(226,232,240,1)]">
                  {/* Group Header Row matching TEMPLATE_KARTU_STOCK */}
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                    <th
                      rowSpan={viewMode === 'full' ? 2 : 1}
                      className="py-2.5 px-3 border-r border-slate-200 sticky left-0 z-40 bg-slate-50 w-11 min-w-[44px] text-center"
                    >
                      No
                    </th>
                    <th
                      rowSpan={viewMode === 'full' ? 2 : 1}
                      className="py-2.5 px-3 border-r border-slate-200 sm:sticky sm:left-[44px] sm:z-40 bg-slate-50 min-w-[132px] whitespace-nowrap sm:shadow-[2px_0_4px_-2px_rgba(15,23,42,0.12)]"
                    >
                      Barcode
                    </th>
                  <th
                    rowSpan={viewMode === 'full' ? 2 : 1}
                    className="py-2.5 px-3 border-r border-slate-200 min-w-[84px]"
                  >
                    PLU
                  </th>
                  <th
                    rowSpan={viewMode === 'full' ? 2 : 1}
                    className="py-2.5 px-3 border-r border-slate-200 min-w-[260px]"
                  >
                    Nama Barang
                  </th>

                  {viewMode === 'full' ? (
                    <>
                      <th className="py-2 px-2.5 border-r border-slate-200 text-center bg-slate-100/70">
                        Alokasi DC Awal
                      </th>
                      <th
                        colSpan={dateConfig.dcTambahanDates.length}
                        className="py-2 px-2.5 border-r border-slate-200 text-center bg-slate-100/70"
                      >
                        Alokasi DC Tambahan
                      </th>
                      <th
                        rowSpan={2}
                        className="py-2.5 px-3 border-r border-slate-200 text-right bg-blue-50/50 text-blue-900 min-w-[78px]"
                      >
                        Total DC
                      </th>
                      <th
                        colSpan={dateConfig.ibtDates.length}
                        className="py-2 px-2.5 border-r border-slate-200 text-center bg-slate-100/40"
                      >
                        Alokasi IBT
                      </th>
                      <th
                        rowSpan={2}
                        className="py-2.5 px-3 border-r border-slate-200 text-right bg-blue-50/50 text-blue-900 min-w-[78px]"
                      >
                        Total IBT
                      </th>
                      <th
                        rowSpan={2}
                        className="py-2.5 px-3 border-r border-slate-200 text-right bg-slate-100 text-slate-900 min-w-[82px]"
                      >
                        Total Item
                      </th>
                      <th
                        colSpan={dateConfig.outDates.length}
                        className="py-2 px-2.5 border-r border-slate-200 text-center bg-amber-50/60 text-amber-900"
                      >
                        Out (Barang Keluar)
                      </th>
                    </>
                  ) : (
                    <>
                      <th className="py-2.5 px-3 border-r border-slate-200 text-right">Total DC</th>
                      <th className="py-2.5 px-3 border-r border-slate-200 text-right">Total IBT</th>
                      <th className="py-2.5 px-3 border-r border-slate-200 text-right">Total Item</th>
                      <th className="py-2.5 px-3 border-r border-slate-200 text-right">Total Out</th>
                    </>
                  )}

                  <th
                    rowSpan={viewMode === 'full' ? 2 : 1}
                    className="py-2.5 px-3 border-r border-slate-200 text-right bg-emerald-50/60 text-emerald-900 min-w-[72px]"
                    title="Total Stock tersedia (Total Item − Total Out)"
                  >
                    Sisa
                  </th>
                  <th
                    rowSpan={viewMode === 'full' ? 2 : 1}
                    className="py-2.5 px-3 border-r border-slate-200 text-right min-w-[72px]"
                  >
                    Sales
                  </th>
                  {viewMode === 'full' ? (
                    <th
                      colSpan={fisikDates.length}
                      className="py-2 px-2.5 border-r border-slate-200 text-center bg-sky-50/70 text-sky-900"
                    >
                      Fisik (Per Tanggal)
                    </th>
                  ) : (
                    <th
                      className="py-2.5 px-3 border-r border-slate-200 text-right min-w-[82px]"
                      title="Hasil cek fisik terbaru dari kolom Fisik per tanggal"
                    >
                      Fisik
                    </th>
                  )}
                  <th
                    rowSpan={viewMode === 'full' ? 2 : 1}
                    className={`py-2.5 px-3 border-r border-slate-200 text-right min-w-[86px] whitespace-nowrap ${
                      !finalStockEnabled
                        ? 'text-slate-400'
                        : 'bg-sky-100/60 text-sky-950'
                    }`}
                    title={
                      !finalStockEnabled
                        ? 'Fisik Akhir dinonaktifkan hingga event berakhir'
                        : 'Fisik Akhir (diisi dari menu Stok Akhir atau input langsung)'
                    }
                  >
                    Fisik Akhir
                  </th>
                  <th
                    rowSpan={viewMode === 'full' ? 2 : 1}
                    className={`py-2.5 px-3 border-r border-slate-200 text-right min-w-[76px] ${
                      !sohEnabled ? 'text-slate-400' : 'bg-indigo-50/50 text-indigo-900'
                    }`}
                    title={
                      !sohEnabled
                        ? 'SOH dinonaktifkan hingga event berakhir'
                        : 'SOH otomatis = Total Item (Alokasi Awal + DC Tambahan + IBT) − Sales'
                    }
                  >
                    SOH
                  </th>
                  <th
                    rowSpan={viewMode === 'full' ? 2 : 1}
                    className={`py-2.5 px-3 border-r border-slate-200 text-right min-w-[84px] ${
                      !sohEnabled ? 'text-slate-400' : ''
                    }`}
                    title={
                      !sohEnabled
                        ? 'Selisih dinonaktifkan hingga event berakhir'
                        : 'Selisih = Fisik Akhir − SOH'
                    }
                  >
                    Selisih
                  </th>
                  <th
                    rowSpan={viewMode === 'full' ? 2 : 1}
                    className="py-2.5 px-3 text-right min-w-[116px]"
                  >
                    Aksi
                  </th>
                </tr>

                {/* Sub-header date row for Full View (click any date to change via calendar) */}
                {viewMode === 'full' && (
                  <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-mono text-slate-500">
                    <th className="py-1.5 px-2 border-r border-slate-200 text-right font-medium min-w-[96px] whitespace-nowrap">
                      {editingDateHeader?.group === 'dcAwalDate' ? (
                        <input
                          type="date"
                          autoFocus
                          defaultValue={parseSlotToIso(dateConfig.dcAwalDate) || todayIso}
                          onChange={(e) => {
                            if (e.target.value) {
                              onRenameDateColumn(
                                'dcAwalDate',
                                dateConfig.dcAwalDate,
                                formatIsoToSlot(e.target.value)
                              );
                            }
                            setEditingDateHeader(null);
                          }}
                          onBlur={() => setEditingDateHeader(null)}
                          className="w-full min-w-[122px] max-w-[144px] px-1.5 py-0.5 text-[11px] bg-white border border-blue-500 rounded font-mono text-slate-800"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setEditingDateHeader({
                              group: 'dcAwalDate',
                              oldDate: dateConfig.dcAwalDate,
                            })
                          }
                          title="Klik untuk pilih tanggal kalender"
                          className="w-full text-right px-1 py-0.5 rounded hover:bg-blue-50 hover:text-blue-700 transition-colors whitespace-nowrap"
                        >
                          {dateConfig.dcAwalDate}
                        </button>
                      )}
                    </th>
                    {dateConfig.dcTambahanDates.map((d) => (
                      <th
                        key={`dc-${d}`}
                        className="py-1.5 px-2 border-r border-slate-200 text-right font-medium min-w-[96px] whitespace-nowrap group/date"
                      >
                        {editingDateHeader?.group === 'dcTambahanDates' &&
                        editingDateHeader.oldDate === d ? (
                          <input
                            type="date"
                            autoFocus
                            defaultValue={parseSlotToIso(d) || todayIso}
                            onChange={(e) => {
                              if (e.target.value) {
                                onRenameDateColumn(
                                  'dcTambahanDates',
                                  d,
                                  formatIsoToSlot(e.target.value)
                                );
                              }
                              setEditingDateHeader(null);
                            }}
                            onBlur={() => setEditingDateHeader(null)}
                            className="w-full min-w-[122px] max-w-[144px] px-1.5 py-0.5 text-[11px] bg-white border border-blue-500 rounded font-mono text-slate-800"
                          />
                        ) : (
                          <div className="flex items-center justify-end gap-0.5">
                            <button
                              type="button"
                              onClick={() =>
                                setEditingDateHeader({ group: 'dcTambahanDates', oldDate: d })
                              }
                              title="Klik untuk ubah tanggal via kalender"
                              className="px-1 py-0.5 rounded hover:bg-blue-50 hover:text-blue-700 transition-colors whitespace-nowrap"
                            >
                              {d}
                            </button>
                            {dateConfig.dcTambahanDates.length > 1 && (
                              <button
                                type="button"
                                onClick={() => onRemoveDateColumn('dcTambahanDates', d)}
                                title={`Hapus tanggal ${d}`}
                                aria-label={`Hapus kolom tanggal ${d}`}
                                className="opacity-0 group-hover/date:opacity-100 text-slate-400 hover:text-red-600 p-0.5 transition-opacity shrink-0"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        )}
                      </th>
                    ))}
                    {dateConfig.ibtDates.map((d) => (
                      <th
                        key={`ibt-${d}`}
                        className="py-1.5 px-2 border-r border-slate-200 text-right font-medium min-w-[96px] whitespace-nowrap group/date"
                      >
                        {editingDateHeader?.group === 'ibtDates' &&
                        editingDateHeader.oldDate === d ? (
                          <input
                            type="date"
                            autoFocus
                            defaultValue={parseSlotToIso(d) || todayIso}
                            onChange={(e) => {
                              if (e.target.value) {
                                onRenameDateColumn('ibtDates', d, formatIsoToSlot(e.target.value));
                              }
                              setEditingDateHeader(null);
                            }}
                            onBlur={() => setEditingDateHeader(null)}
                            className="w-full min-w-[122px] max-w-[144px] px-1.5 py-0.5 text-[11px] bg-white border border-blue-500 rounded font-mono text-slate-800"
                          />
                        ) : (
                          <div className="flex items-center justify-end gap-0.5">
                            <button
                              type="button"
                              onClick={() =>
                                setEditingDateHeader({ group: 'ibtDates', oldDate: d })
                              }
                              title="Klik untuk ubah tanggal via kalender"
                              className="px-1 py-0.5 rounded hover:bg-blue-50 hover:text-blue-700 transition-colors whitespace-nowrap"
                            >
                              {d}
                            </button>
                            {dateConfig.ibtDates.length > 1 && (
                              <button
                                type="button"
                                onClick={() => onRemoveDateColumn('ibtDates', d)}
                                title={`Hapus tanggal ${d}`}
                                aria-label={`Hapus kolom tanggal ${d}`}
                                className="opacity-0 group-hover/date:opacity-100 text-slate-400 hover:text-red-600 p-0.5 transition-opacity shrink-0"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        )}
                      </th>
                    ))}
                    {dateConfig.outDates.map((d) => (
                      <th
                        key={`out-${d}`}
                        className="py-1.5 px-2 border-r border-slate-200 text-right font-medium bg-amber-50/30 min-w-[96px] whitespace-nowrap group/date"
                      >
                        {editingDateHeader?.group === 'outDates' &&
                        editingDateHeader.oldDate === d ? (
                          <input
                            type="date"
                            autoFocus
                            defaultValue={parseSlotToIso(d) || todayIso}
                            onChange={(e) => {
                              if (e.target.value) {
                                onRenameDateColumn('outDates', d, formatIsoToSlot(e.target.value));
                              }
                              setEditingDateHeader(null);
                            }}
                            onBlur={() => setEditingDateHeader(null)}
                            className="w-full min-w-[122px] max-w-[144px] px-1.5 py-0.5 text-[11px] bg-white border border-blue-500 rounded font-mono text-slate-800"
                          />
                        ) : (
                          <div className="flex items-center justify-end gap-0.5">
                            <button
                              type="button"
                              onClick={() =>
                                setEditingDateHeader({ group: 'outDates', oldDate: d })
                              }
                              title="Klik untuk ubah tanggal via kalender"
                              className="px-1 py-0.5 rounded hover:bg-amber-100/70 hover:text-amber-900 transition-colors whitespace-nowrap"
                            >
                              {d}
                            </button>
                            {dateConfig.outDates.length > 1 && (
                              <button
                                type="button"
                                onClick={() => onRemoveDateColumn('outDates', d)}
                                title={`Hapus tanggal ${d}`}
                                aria-label={`Hapus kolom tanggal ${d}`}
                                className="opacity-0 group-hover/date:opacity-100 text-slate-400 hover:text-red-600 p-0.5 transition-opacity shrink-0"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        )}
                      </th>
                    ))}
                    {fisikDates.map((d) => (
                      <th
                        key={`fisik-${d}`}
                        className="py-1.5 px-2 border-r border-slate-200 text-right font-medium bg-sky-50/40 min-w-[96px] whitespace-nowrap group/date"
                      >
                        {editingDateHeader?.group === 'fisikDates' &&
                        editingDateHeader.oldDate === d ? (
                          <input
                            type="date"
                            autoFocus
                            defaultValue={parseSlotToIso(d) || todayIso}
                            onChange={(e) => {
                              if (e.target.value) {
                                onRenameDateColumn(
                                  'fisikDates',
                                  d,
                                  formatIsoToSlot(e.target.value)
                                );
                              }
                              setEditingDateHeader(null);
                            }}
                            onBlur={() => setEditingDateHeader(null)}
                            className="w-full min-w-[122px] max-w-[144px] px-1.5 py-0.5 text-[11px] bg-white border border-blue-500 rounded font-mono text-slate-800"
                          />
                        ) : (
                          <div className="flex items-center justify-end gap-0.5">
                            <button
                              type="button"
                              onClick={() =>
                                setEditingDateHeader({ group: 'fisikDates', oldDate: d })
                              }
                              title="Klik untuk ubah tanggal Fisik via kalender"
                              className="px-1 py-0.5 rounded hover:bg-sky-100/80 hover:text-sky-900 transition-colors whitespace-nowrap"
                            >
                              {d}
                            </button>
                            {fisikDates.length > 1 && (
                              <button
                                type="button"
                                onClick={() => onRemoveDateColumn('fisikDates', d)}
                                title={`Hapus tanggal Fisik ${d}`}
                                aria-label={`Hapus kolom tanggal Fisik ${d}`}
                                className="opacity-0 group-hover/date:opacity-100 text-slate-400 hover:text-red-600 p-0.5 transition-opacity shrink-0"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        )}
                      </th>
                    ))}
                  </tr>
                )}
              </thead>

              <tbody className="divide-y divide-slate-200 text-xs">
                {filteredItems.map((item) => (
                  <tr
                    key={item.id}
                    className="hover:bg-slate-50/90 transition-colors group"
                  >
                    <td className="py-2 px-3 border-r border-slate-200 sticky left-0 z-10 bg-white group-hover:bg-slate-50 w-11 min-w-[44px] text-center font-mono tabular-nums text-slate-500">
                      {item.no}
                    </td>
                    <td className="py-2 px-3 border-r border-slate-200 sm:sticky sm:left-[44px] sm:z-10 bg-white group-hover:bg-slate-50 min-w-[132px] whitespace-nowrap font-mono tabular-nums text-slate-700 sm:shadow-[2px_0_4px_-2px_rgba(15,23,42,0.12)]">
                      {item.barcode || '—'}
                    </td>
                    <td className="py-2 px-3 border-r border-slate-200 font-mono tabular-nums text-slate-700">
                      {item.plu || '—'}
                    </td>
                    <td className="py-2 px-3 border-r border-slate-200 font-medium text-slate-900">
                      <div className="truncate max-w-[280px]" title={item.namaBarang}>
                        {item.namaBarang}
                      </div>
                    </td>

                    {viewMode === 'full' ? (
                      <>
                        {/* DC Awal */}
                        <td className="p-0 border-r border-slate-200">
                          <input
                            type="number"
                            min={0}
                            readOnly={isEditLocked}
                            value={item.alokasiDcAwal || ''}
                            onClick={() => {
                              if (isEditLocked) onRequestUnlock?.(`Ubah DC Awal "${item.namaBarang}"`);
                            }}
                            onChange={(e) =>
                              updateCellNumber(item.id, 'alokasiDcAwal', e.target.value)
                            }
                            aria-label={`DC Awal ${item.namaBarang}`}
                            className={`w-full h-9 px-2 text-right font-mono tabular-nums bg-transparent focus:bg-blue-50/60 focus:outline-none text-slate-900 ${
                              isEditLocked ? 'cursor-pointer' : ''
                            }`}
                          />
                        </td>

                        {/* DC Tambahan dates */}
                        {dateConfig.dcTambahanDates.map((d) => (
                          <td key={`${item.id}-dc-${d}`} className="p-0 border-r border-slate-200">
                            <input
                              type="number"
                              min={0}
                              readOnly={isEditLocked}
                              value={item.alokasiDcTambahan[d] || ''}
                              onClick={() => {
                                if (isEditLocked)
                                  onRequestUnlock?.(`Ubah DC Tambahan ${d} "${item.namaBarang}"`);
                              }}
                              onChange={(e) =>
                                updateDateCellNumber(item.id, 'alokasiDcTambahan', d, e.target.value)
                              }
                              aria-label={`DC Tambahan ${d} ${item.namaBarang}`}
                              className={`w-full h-9 px-2 text-right font-mono tabular-nums bg-transparent focus:bg-blue-50/60 focus:outline-none text-slate-800 ${
                                isEditLocked ? 'cursor-pointer' : ''
                              }`}
                            />
                          </td>
                        ))}

                        {/* Total DC */}
                        <td className="py-2 px-3 border-r border-slate-200 text-right font-mono tabular-nums font-semibold bg-blue-50/30 text-blue-900">
                          {item.totalAlokasiDc}
                        </td>

                        {/* IBT dates */}
                        {dateConfig.ibtDates.map((d) => (
                          <td key={`${item.id}-ibt-${d}`} className="p-0 border-r border-slate-200">
                            <input
                              type="number"
                              min={0}
                              readOnly={isEditLocked}
                              value={item.alokasiIbt[d] || ''}
                              onClick={() => {
                                if (isEditLocked)
                                  onRequestUnlock?.(`Ubah IBT ${d} "${item.namaBarang}"`);
                              }}
                              onChange={(e) =>
                                updateDateCellNumber(item.id, 'alokasiIbt', d, e.target.value)
                              }
                              aria-label={`IBT ${d} ${item.namaBarang}`}
                              className={`w-full h-9 px-2 text-right font-mono tabular-nums bg-transparent focus:bg-blue-50/60 focus:outline-none text-slate-800 ${
                                isEditLocked ? 'cursor-pointer' : ''
                              }`}
                            />
                          </td>
                        ))}

                        {/* Total IBT */}
                        <td className="py-2 px-3 border-r border-slate-200 text-right font-mono tabular-nums font-semibold bg-blue-50/30 text-blue-900">
                          {item.totalAlokasiIbt}
                        </td>

                        {/* Total Item */}
                        <td className="py-2 px-3 border-r border-slate-200 text-right font-mono tabular-nums font-semibold bg-slate-50 text-slate-900">
                          {item.totalItem}
                        </td>

                        {/* OUT dates */}
                        {dateConfig.outDates.map((d) => (
                          <td
                            key={`${item.id}-out-${d}`}
                            className="p-0 border-r border-slate-200 bg-amber-50/15"
                          >
                            <input
                              type="number"
                              min={0}
                              readOnly={isEditLocked}
                              value={item.out[d] || ''}
                              onClick={() => {
                                if (isEditLocked)
                                  onRequestUnlock?.(`Ubah OUT ${d} "${item.namaBarang}"`);
                              }}
                              onChange={(e) =>
                                updateDateCellNumber(item.id, 'out', d, e.target.value)
                              }
                              aria-label={`Out ${d} ${item.namaBarang}`}
                              className={`w-full h-9 px-2 text-right font-mono tabular-nums bg-transparent focus:bg-amber-50 focus:outline-none text-amber-900 ${
                                isEditLocked ? 'cursor-pointer' : ''
                              }`}
                            />
                          </td>
                        ))}
                      </>
                    ) : (
                      <>
                        <td className="py-2 px-3 border-r border-slate-200 text-right font-mono tabular-nums text-slate-700">
                          {item.totalAlokasiDc}
                        </td>
                        <td className="py-2 px-3 border-r border-slate-200 text-right font-mono tabular-nums text-slate-700">
                          {item.totalAlokasiIbt}
                        </td>
                        <td className="py-2 px-3 border-r border-slate-200 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {item.totalItem}
                        </td>
                        <td className="py-2 px-3 border-r border-slate-200 text-right font-mono tabular-nums text-amber-800 font-medium">
                          {item.totalOut}
                        </td>
                      </>
                    )}

                    {/* SISA */}
                    <td
                      className={`py-2 px-3 border-r border-slate-200 text-right font-mono tabular-nums font-semibold ${
                        item.sisa <= 0
                          ? 'bg-red-50/60 text-red-700'
                          : item.sisa <= 5
                          ? 'bg-amber-50/60 text-amber-800'
                          : 'bg-emerald-50/40 text-emerald-800'
                      }`}
                    >
                      {item.sisa}
                    </td>

                    {/* SALES */}
                    <td className="p-0 border-r border-slate-200">
                      <input
                        type="number"
                        min={0}
                        readOnly={isEditLocked}
                        value={item.sales ?? ''}
                        onClick={() => {
                          if (isEditLocked) onRequestUnlock?.(`Ubah Sales "${item.namaBarang}"`);
                        }}
                        onChange={(e) => updateCellNumber(item.id, 'sales', e.target.value)}
                        aria-label={`Sales ${item.namaBarang}`}
                        className={`w-full h-9 px-2 text-right font-mono tabular-nums bg-transparent focus:bg-blue-50/60 focus:outline-none text-slate-800 ${
                          isEditLocked ? 'cursor-pointer' : ''
                        }`}
                      />
                    </td>

                    {/* FISIK (Per Tanggal di Kolom Penuh, Ringkas menampilkan Fisik Terbaru) */}
                    {viewMode === 'full' ? (
                      fisikDates.map((d, dIdx) => {
                        const rawDateVal = item.fisikByDate?.[d];
                        const hasAnyByDate =
                          item.fisikByDate && Object.keys(item.fisikByDate).length > 0;
                        const cellVal =
                          typeof rawDateVal === 'number'
                            ? rawDateVal
                            : !hasAnyByDate && dIdx === 0 && item.fisik !== null
                            ? item.fisik
                            : '';

                        return (
                          <td
                            key={`${item.id}-fisik-${d}`}
                            className="p-0 border-r border-slate-200 bg-sky-50/15"
                          >
                            <input
                              type="number"
                              min={0}
                              readOnly={isEditLocked}
                              value={cellVal}
                              onClick={() => {
                                if (isEditLocked)
                                  onRequestUnlock?.(`Ubah Fisik ${d} "${item.namaBarang}"`);
                              }}
                              onChange={(e) => updateFisikDateCell(item.id, d, e.target.value)}
                              aria-label={`Fisik ${d} ${item.namaBarang}`}
                              className={`w-full h-9 px-2 text-right font-mono tabular-nums bg-transparent focus:bg-sky-50 focus:outline-none text-slate-800 ${
                                isEditLocked ? 'cursor-pointer' : ''
                              }`}
                            />
                          </td>
                        );
                      })
                    ) : (
                      <td
                        className="py-2 px-3 border-r border-slate-200 text-right font-mono tabular-nums text-slate-800"
                        title={
                          item.latestFisikDate
                            ? `Fisik terakhir (${item.latestFisikDate})`
                            : 'Fisik terbaru'
                        }
                      >
                        <div>{item.latestFisik !== null ? item.latestFisik : '—'}</div>
                        {item.latestFisikDate && (
                          <div className="text-[10px] text-slate-400 leading-tight">
                            {item.latestFisikDate}
                          </div>
                        )}
                      </td>
                    )}

                    {/* FISIK AKHIR (sebelah kanan Fisik per tanggal) */}
                    {finalStockEnabled ? (
                      <td className="p-0 border-r border-slate-200 bg-sky-50/35">
                        <input
                          type="number"
                          min={0}
                          readOnly={isEditLocked}
                          value={item.fisikAkhir ?? ''}
                          placeholder="—"
                          onClick={() => {
                            if (isEditLocked)
                              onRequestUnlock?.(`Ubah Fisik Akhir "${item.namaBarang}"`);
                          }}
                          onChange={(e) => updateCellNumber(item.id, 'fisikAkhir', e.target.value)}
                          aria-label={`Fisik Akhir ${item.namaBarang}`}
                          title={
                            item.fisikAkhir !== undefined && item.fisikAkhir !== null
                              ? `Fisik Akhir: ${item.fisikAkhir}`
                              : 'Isi angka Fisik Akhir atau simpan dari menu Stok Akhir'
                          }
                          className={`w-full h-9 px-2 text-right font-mono tabular-nums font-semibold bg-transparent focus:bg-sky-100/60 focus:outline-none text-sky-950 placeholder:text-slate-400 placeholder:font-normal ${
                            isEditLocked ? 'cursor-pointer' : ''
                          }`}
                        />
                      </td>
                    ) : (
                      <td
                        className="py-2 px-3 border-r border-slate-200 text-right font-mono tabular-nums text-slate-300 bg-slate-50/60 select-none"
                        title="Fisik Akhir dinonaktifkan sementara hingga event berakhir"
                      >
                        —
                      </td>
                    )}

                    {/* SOH (Otomatis = Total Item - Sales) */}
                    {sohEnabled ? (
                      <td
                        className="py-2 px-3 border-r border-slate-200 text-right font-mono tabular-nums font-semibold bg-indigo-50/30 text-indigo-900"
                        title={`SOH = Total Item (${item.totalItem}) − Sales (${item.sales ?? 0})`}
                      >
                        {item.computedSoh}
                      </td>
                    ) : (
                      <td
                        className="py-2 px-3 border-r border-slate-200 text-right font-mono tabular-nums text-slate-300 bg-slate-50/60 select-none"
                        title="SOH dinonaktifkan sementara hingga event berakhir"
                      >
                        —
                      </td>
                    )}

                    {/* SELISIH (Fisik Akhir - SOH) */}
                    {sohEnabled ? (
                      item.effectiveFisikAkhir === null ? (
                        <td
                          className="py-2 px-3 border-r border-slate-200 text-right font-mono tabular-nums text-slate-400"
                          title="Isi kolom Fisik Akhir atau Fisik per tanggal untuk menghitung selisih"
                        >
                          —
                        </td>
                      ) : (
                        <td
                          className={`py-2 px-3 border-r border-slate-200 text-right font-mono tabular-nums font-semibold ${
                            item.selisih < 0
                              ? 'text-red-600'
                              : item.selisih > 0
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                          }`}
                          title={`Selisih = Fisik Akhir (${item.effectiveFisikAkhir}) − SOH (${item.computedSoh})`}
                        >
                          {item.selisih > 0 ? `+${item.selisih}` : item.selisih}
                        </td>
                      )
                    ) : (
                      <td
                        className="py-2 px-3 border-r border-slate-200 text-right font-mono tabular-nums text-slate-300 bg-slate-50/60 select-none"
                        title="Selisih dinonaktifkan sementara hingga event berakhir"
                      >
                        —
                      </td>
                    )}

                    {/* Actions */}
                    <td className="py-2 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onQuickOutbound(item.id)}
                          className="text-xs font-medium text-blue-700 hover:text-blue-900 underline-offset-2 hover:underline"
                        >
                          Keluar
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteItem(item.id)}
                          className="text-slate-400 hover:text-red-600 transition-colors p-1"
                          title="Hapus baris SKU"
                          aria-label={`Hapus ${item.namaBarang}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>

      {/* Add Manual SKU Modal */}
      {showAddSku && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleCreateSkuSubmit}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Tambah Barang Baru</h3>
              <button
                type="button"
                onClick={() => setShowAddSku(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Barcode</label>
                <input
                  type="text"
                  value={skuForm.barcode}
                  onChange={(e) => setSkuForm((s) => ({ ...s, barcode: e.target.value }))}
                  placeholder="8801108000341"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">PLU</label>
                <input
                  type="text"
                  value={skuForm.plu}
                  onChange={(e) => setSkuForm((s) => ({ ...s, plu: e.target.value }))}
                  placeholder="3118003"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Nama Barang *</label>
              <input
                type="text"
                required
                value={skuForm.namaBarang}
                onChange={(e) => setSkuForm((s) => ({ ...s, namaBarang: e.target.value }))}
                placeholder="AVEENO BABY LOTION 227G"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">QTY</label>
              <input
                type="number"
                min={0}
                value={skuForm.qty}
                onChange={(e) =>
                  setSkuForm((s) => ({ ...s, qty: Math.max(0, Math.round(Number(e.target.value) || 0)) }))
                }
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddSku(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800"
              >
                Tinjau SKU
              </button>
            </div>
          </form>
        </div>
      )}

      <InputReviewModal review={reviewPayload} onClose={() => setReviewPayload(null)} />
    </div>
  );
};
