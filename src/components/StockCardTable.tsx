import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  ArrowUp,
  Pencil,
  SlidersHorizontal,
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
import { TableStyleModal } from './TableStyleModal';
import {
  TABLE_ALIGN_CLASS,
  TABLE_BODY_SIZE_CLASS,
  TABLE_HEADER_SIZE_CLASS,
  TABLE_WEIGHT_CLASS,
  getTableColorClass,
  getTableFontClass,
  hasCustomTableStyle,
  loadTableStyleConfig,
  resolveHeaderLabel,
  sanitizeTableStyleConfig,
  saveTableStyleConfig,
  type TableHeaderKey,
  type TableStyleConfig,
} from '../utils/tableStyle';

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
  canCustomizeTable?: boolean;
  tableStyleConfig?: TableStyleConfig;
  onSaveTableStyleConfig?: (next: TableStyleConfig) => Promise<void>;
  onRequestUnlock?: (actionLabel?: string) => void;
}

type FilterMode = 'all' | 'variance' | 'low_stock';

const VIRTUAL_ROW_HEIGHT = 40;
const VIRTUAL_OVERSCAN = 10;

interface EditableNumberCellProps {
  value: number | null | undefined;
  displayZeroAsEmpty?: boolean;
  placeholder?: string;
  isEditing: boolean;
  isEditLocked: boolean;
  ariaLabel: string;
  title?: string;
  textClassName?: string;
  alignClassName?: string;
  fontClassName?: string;
  weightClassName?: string;
  extraClassName?: string;
  focusBgClassName?: string;
  onStartEdit: () => void;
  onCommit: (rawValue: string) => void;
  onCancel: () => void;
}

const EditableNumberCell: React.FC<EditableNumberCellProps> = React.memo(
  ({
    value,
    displayZeroAsEmpty = false,
    placeholder = '',
    isEditing,
    isEditLocked,
    ariaLabel,
    title,
    textClassName = 'text-slate-800',
    alignClassName = 'text-right',
    fontClassName = 'font-mono',
    weightClassName = '',
    extraClassName = '',
    focusBgClassName = 'focus:bg-blue-50/70',
    onStartEdit,
    onCommit,
    onCancel,
  }) => {
    const initialText =
      value === null || value === undefined || (displayZeroAsEmpty && value === 0)
        ? ''
        : String(value);
    const [draft, setDraft] = useState(initialText);
    const finishedRef = useRef(false);

    useEffect(() => {
      if (isEditing) {
        setDraft(initialText);
        finishedRef.current = false;
      }
    }, [isEditing, initialText]);

    if (isEditing) {
      return (
        <input
          type="number"
          min={0}
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (!finishedRef.current) {
                finishedRef.current = true;
                onCommit(draft);
              }
            } else if (e.key === 'Escape') {
              e.preventDefault();
              finishedRef.current = true;
              onCancel();
            }
          }}
          onBlur={() => {
            if (!finishedRef.current) {
              finishedRef.current = true;
              onCommit(draft);
            }
          }}
          aria-label={ariaLabel}
          className={`w-full h-10 px-2.5 ${alignClassName} ${fontClassName} tabular-nums bg-white ${focusBgClassName} ring-2 ring-inset ring-blue-500 focus:outline-none ${textClassName} ${weightClassName} ${extraClassName}`}
        />
      );
    }

    const hasValue = value !== null && value !== undefined && !(displayZeroAsEmpty && value === 0);
    const formatted = hasValue ? value.toLocaleString('id-ID') : placeholder;

    return (
      <button
        type="button"
        onClick={onStartEdit}
        aria-label={ariaLabel}
        title={title || (isEditLocked ? 'Terkunci PIN · klik untuk membuka' : 'Klik untuk ubah angka')}
        className={`w-full h-10 px-2.5 ${alignClassName} ${fontClassName} tabular-nums whitespace-nowrap bg-transparent hover:bg-blue-50/50 focus:outline-none focus:ring-1 focus:ring-inset focus:ring-blue-400 transition-colors cursor-text ${
          hasValue ? `${textClassName} ${weightClassName}` : 'text-slate-400 font-normal'
        } ${extraClassName} ${isEditLocked ? 'cursor-pointer' : ''}`}
      >
        {formatted}
      </button>
    );
  }
);
EditableNumberCell.displayName = 'EditableNumberCell';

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
  canCustomizeTable = false,
  tableStyleConfig: tableStyleProp,
  onSaveTableStyleConfig,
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
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(560);
  const lastScrollTopRef = useRef(0);
  const scrollRafRef = useRef<number | null>(null);
  const [editingCell, setEditingCell] = useState<{ itemId: string; key: string } | null>(null);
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

  // Table header name & typography customization (synced across all devices via Firestore)
  const [localTableStyle, setLocalTableStyle] = useState<TableStyleConfig>(() =>
    loadTableStyleConfig()
  );
  const savedTableStyle = tableStyleProp ?? localTableStyle;
  const [draftTableStyle, setDraftTableStyle] = useState<TableStyleConfig | null>(null);
  const [showTableStyleModal, setShowTableStyleModal] = useState(false);
  const [isSavingTableStyle, setIsSavingTableStyle] = useState(false);
  const [tableStyleSaveError, setTableStyleSaveError] = useState<string | null>(null);
  const [tableStyleSaveSuccess, setTableStyleSaveSuccess] = useState<string | null>(null);
  const [editingNameItemId, setEditingNameItemId] = useState<string | null>(null);
  const [editingNameDraft, setEditingNameDraft] = useState('');
  const nameEditFinishedRef = useRef(false);

  const tableStyle = showTableStyleModal && draftTableStyle ? draftTableStyle : savedTableStyle;
  const hasUnsavedTableStyle = useMemo(() => {
    if (!showTableStyleModal || !draftTableStyle) return false;
    return JSON.stringify(draftTableStyle) !== JSON.stringify(savedTableStyle);
  }, [showTableStyleModal, draftTableStyle, savedTableStyle]);

  const openTableStyleModal = () => {
    setTableStyleSaveError(null);
    setTableStyleSaveSuccess(null);
    setDraftTableStyle({
      headers: { ...savedTableStyle.headers },
      headerStyle: { ...savedTableStyle.headerStyle },
      bodyStyle: { ...savedTableStyle.bodyStyle },
    });
    setShowTableStyleModal(true);
  };

  const closeTableStyleModal = () => {
    if (isSavingTableStyle) return;
    setShowTableStyleModal(false);
    setDraftTableStyle(null);
    setTableStyleSaveError(null);
    setTableStyleSaveSuccess(null);
  };

  const handleSaveTableStyle = async () => {
    if (!draftTableStyle || !canCustomizeTable) return;
    setIsSavingTableStyle(true);
    setTableStyleSaveError(null);
    setTableStyleSaveSuccess(null);
    try {
      if (onSaveTableStyleConfig) {
        await onSaveTableStyleConfig(draftTableStyle);
      } else {
        saveTableStyleConfig(draftTableStyle);
        setLocalTableStyle(draftTableStyle);
      }
      setDraftTableStyle(sanitizeTableStyleConfig(draftTableStyle));
      setTableStyleSaveSuccess('Pengaturan tabel tersimpan dan langsung berlaku di semua perangkat.');
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      const isPerm = raw.toLowerCase().includes('permission');
      const msg = isPerm
        ? 'Izin penyimpanan cloud belum aktif atau ditolak. Pastikan Anda login dengan akun pemilik (syigidpoernomo@gmail.com) lalu muat ulang halaman dan coba lagi.'
        : raw && !raw.startsWith('{')
          ? raw
          : 'Gagal menyimpan pengaturan tabel ke cloud. Periksa koneksi internet Anda lalu coba lagi.';
      setTableStyleSaveError(msg);
    } finally {
      setIsSavingTableStyle(false);
    }
  };

  useEffect(() => {
    if (!canCustomizeTable && showTableStyleModal) {
      setShowTableStyleModal(false);
      setDraftTableStyle(null);
      setTableStyleSaveError(null);
      setTableStyleSaveSuccess(null);
    }
  }, [canCustomizeTable, showTableStyleModal]);

  const isTableStyleCustom = useMemo(() => hasCustomTableStyle(tableStyle), [tableStyle]);
  const colLabel = (key: TableHeaderKey) => resolveHeaderLabel(tableStyle, key);

  const isHeaderCustomAlign = tableStyle.headerStyle.align !== 'default';
  const isHeaderCustomColor = tableStyle.headerStyle.color !== 'default';
  const isHeaderCustomWeight = tableStyle.headerStyle.weight !== 'default';
  const headerFontClass = getTableFontClass(tableStyle.headerStyle.font);
  const headerSizeClass = TABLE_HEADER_SIZE_CLASS[tableStyle.headerStyle.size];
  const headerAlignOverride = TABLE_ALIGN_CLASS[tableStyle.headerStyle.align];
  const headerColorOverride = getTableColorClass(tableStyle.headerStyle.color);
  const headerWeightOverride = TABLE_WEIGHT_CLASS[tableStyle.headerStyle.weight];
  const headerFlagsClass = [
    tableStyle.headerStyle.italic ? 'italic' : '',
    tableStyle.headerStyle.uppercase ? 'uppercase tracking-wide' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const thCls = (baseAlign: string, baseColor = '', baseWeight = '') =>
    [
      isHeaderCustomAlign ? headerAlignOverride : baseAlign,
      isHeaderCustomColor ? headerColorOverride : baseColor,
      isHeaderCustomWeight ? headerWeightOverride : baseWeight,
      headerFlagsClass,
    ]
      .filter(Boolean)
      .join(' ');

  const isBodyCustomAlign = tableStyle.bodyStyle.align !== 'default';
  const isBodyCustomColor = tableStyle.bodyStyle.color !== 'default';
  const isBodyCustomWeight = tableStyle.bodyStyle.weight !== 'default';
  const isBodyCustomFont = tableStyle.bodyStyle.font !== 'dm_sans';
  const bodyFontClass = getTableFontClass(tableStyle.bodyStyle.font);
  const bodySizeClass = TABLE_BODY_SIZE_CLASS[tableStyle.bodyStyle.size];
  const bodyAlignOverride = TABLE_ALIGN_CLASS[tableStyle.bodyStyle.align];
  const bodyColorOverride = getTableColorClass(tableStyle.bodyStyle.color);
  const bodyWeightOverride = TABLE_WEIGHT_CLASS[tableStyle.bodyStyle.weight];
  const bodyFlagsClass = [
    tableStyle.bodyStyle.italic ? 'italic' : '',
    tableStyle.bodyStyle.uppercase ? 'uppercase tracking-wide' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const tdCls = (
    baseAlign: string,
    baseColor = '',
    baseWeight = '',
    defaultFont = 'font-mono'
  ) =>
    [
      isBodyCustomAlign ? bodyAlignOverride : baseAlign,
      isBodyCustomColor ? bodyColorOverride : baseColor,
      isBodyCustomWeight ? bodyWeightOverride : baseWeight,
      isBodyCustomFont ? bodyFontClass : defaultFont,
      bodyFlagsClass,
    ]
      .filter(Boolean)
      .join(' ');

  const numCellStyleProps = {
    alignClassName: isBodyCustomAlign ? bodyAlignOverride : 'text-right',
    fontClassName: isBodyCustomFont ? bodyFontClass : 'font-mono',
    weightClassName: isBodyCustomWeight ? bodyWeightOverride : '',
    extraClassName: bodyFlagsClass,
  };

  const startEditItemName = (item: StockItem) => {
    if (isEditLocked) {
      onRequestUnlock?.(`Ganti nama barang "${item.namaBarang}"`);
      return;
    }
    nameEditFinishedRef.current = false;
    setEditingNameItemId(item.id);
    setEditingNameDraft(item.namaBarang);
  };

  const commitEditItemName = (item: StockItem, rawValue: string) => {
    const nextName = rawValue.trim().slice(0, 240);
    setEditingNameItemId(null);
    if (!nextName || nextName === item.namaBarang) return;
    onUpdateItem(item.id, (prev) => ({
      ...prev,
      namaBarang: nextName,
      updatedAt: new Date().toISOString(),
    }));
  };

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

  useEffect(() => {
    setScrollTop(0);
    lastScrollTopRef.current = 0;
    setEditingCell(null);
    if (tableScrollRef.current) {
      tableScrollRef.current.scrollTop = 0;
    }
  }, [search, filterMode]);

  const hasVisibleRows = filteredItems.length > 0;

  useEffect(() => {
    if (!hasVisibleRows) return;
    const el = tableScrollRef.current;
    if (!el) return;
    const measure = () => {
      if (el.clientHeight > 0) {
        setViewportHeight(el.clientHeight);
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasVisibleRows]);

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
      }
    };
  }, []);

  const handleTableScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const nextTop = e.currentTarget.scrollTop;
    if (nextTop === lastScrollTopRef.current) return;
    lastScrollTopRef.current = nextTop;
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      setScrollTop(lastScrollTopRef.current);
    });
  };

  const visibleStartIndex = Math.max(
    0,
    Math.floor(scrollTop / VIRTUAL_ROW_HEIGHT) - VIRTUAL_OVERSCAN
  );
  const visibleEndIndex = Math.min(
    filteredItems.length,
    Math.ceil((scrollTop + viewportHeight) / VIRTUAL_ROW_HEIGHT) + VIRTUAL_OVERSCAN
  );
  const topSpacerHeight = visibleStartIndex * VIRTUAL_ROW_HEIGHT;
  const bottomSpacerHeight = Math.max(
    0,
    (filteredItems.length - visibleEndIndex) * VIRTUAL_ROW_HEIGHT
  );

  const visibleItems = useMemo(
    () => filteredItems.slice(visibleStartIndex, visibleEndIndex),
    [filteredItems, visibleStartIndex, visibleEndIndex]
  );

  const totalColumnCount =
    viewMode === 'full'
      ? 14 +
        dateConfig.dcTambahanDates.length +
        dateConfig.ibtDates.length +
        dateConfig.outDates.length +
        fisikDates.length
      : 15;

  const startEditCell = (itemId: string, key: string, lockLabel: string) => {
    if (isEditLocked) {
      onRequestUnlock?.(lockLabel);
      return;
    }
    setEditingCell({ itemId, key });
  };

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
      {/* KPI Summary Strip - clean single-level structural row safe for 6-8 digit totals */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-xl px-4 sm:px-5 py-3.5 sm:py-4 min-w-0 overflow-hidden">
          <div className="text-xs font-medium text-slate-500 truncate">Total SKU Aktif</div>
          <div
            className="mt-1.5 text-lg sm:text-xl xl:text-2xl leading-tight font-semibold text-slate-900 font-mono tabular-nums truncate"
            title={totals.skuCount.toLocaleString('id-ID')}
          >
            {totals.skuCount.toLocaleString('id-ID')}
          </div>
          <div className="mt-1 text-[11px] sm:text-xs text-slate-500 truncate">
            Format Dashboard Stok
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-4 sm:px-5 py-3.5 sm:py-4 min-w-0 overflow-hidden">
          <div className="text-xs font-medium text-slate-500 truncate">Total Item Masuk</div>
          <div
            className="mt-1.5 text-lg sm:text-xl xl:text-2xl leading-tight font-semibold text-slate-900 font-mono tabular-nums truncate"
            title={totals.totalAlokasi.toLocaleString('id-ID')}
          >
            {totals.totalAlokasi.toLocaleString('id-ID')}
          </div>
          <div className="mt-1 text-[11px] sm:text-xs text-slate-500 truncate">
            Akumulasi DC Awal, Tambahan &amp; IBT
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-4 sm:px-5 py-3.5 sm:py-4 min-w-0 overflow-hidden">
          <div className="text-xs font-medium text-slate-500 truncate">Barang Keluar / Sisa</div>
          <div
            className="mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 font-mono tabular-nums min-w-0"
            title={`Keluar: ${totals.totalOut.toLocaleString('id-ID')} · Sisa: ${totals.totalSisa.toLocaleString('id-ID')}`}
          >
            <span className="text-lg sm:text-xl xl:text-2xl leading-tight font-semibold text-slate-900 whitespace-nowrap">
              {totals.totalOut.toLocaleString('id-ID')}
            </span>
            <span className="text-xs text-slate-400">/</span>
            <span className="text-sm sm:text-base xl:text-lg leading-tight font-semibold text-emerald-700 whitespace-nowrap">
              {totals.totalSisa.toLocaleString('id-ID')} sisa
            </span>
          </div>
          <div className="mt-1 text-[11px] sm:text-xs text-slate-500 truncate">
            Dihitung otomatis bebas salah rumus
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-4 sm:px-5 py-3.5 sm:py-4 min-w-0 overflow-hidden">
          <div className="text-xs font-medium text-slate-500 truncate">
            {sohEnabled ? 'SKU Dengan Selisih' : 'SOH & Selisih'}
          </div>
          {sohEnabled ? (
            <>
              <div
                className={`mt-1.5 text-lg sm:text-xl xl:text-2xl leading-tight font-semibold font-mono tabular-nums truncate ${
                  totals.varianceCount > 0 ? 'text-red-600' : 'text-emerald-700'
                }`}
                title={totals.varianceCount.toLocaleString('id-ID')}
              >
                {totals.varianceCount.toLocaleString('id-ID')}
              </div>
              <div className="mt-1 text-[11px] sm:text-xs text-slate-500 truncate">
                {totals.varianceCount > 0
                  ? 'Perlu pengecekan Fisik vs SOH'
                  : 'Fisik sesuai dengan SOH'}
              </div>
            </>
          ) : (
            <>
              <div className="mt-1.5 text-lg sm:text-xl leading-tight font-semibold text-slate-400 truncate">
                Nonaktif
              </div>
              <div className="mt-1 text-[11px] sm:text-xs text-slate-500 truncate">
                Aktifkan di Pengaturan Event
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
            {canCustomizeTable && (
              <button
                type="button"
                onClick={openTableStyleModal}
                title="Ganti nama kolom serta atur font, warna, ukuran, dan perataan huruf tabel"
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  isTableStyleCustom
                    ? 'text-slate-900 bg-slate-100 border-slate-400 hover:bg-slate-200'
                    : 'text-slate-700 bg-white border-slate-300 hover:bg-slate-50'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Atur Tabel
              </button>
            )}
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
                <span className="text-[11px] font-mono tabular-nums text-slate-500 hidden sm:inline mr-1 whitespace-nowrap">
                  {filteredItems.length === computedItems.length
                    ? `${filteredItems.length.toLocaleString('id-ID')} SKU`
                    : `${filteredItems.length.toLocaleString('id-ID')} / ${computedItems.length.toLocaleString('id-ID')} SKU`}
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
              onScroll={handleTableScroll}
              className="overflow-x-auto overflow-y-auto max-h-[68vh] touch-auto overscroll-auto stock-scroll"
            >
              <table className="w-full border-collapse text-left">
                <thead className={`sticky top-0 z-30 bg-slate-50 shadow-[0_1px_0_0_rgba(226,232,240,1)] ${headerFontClass}`}>
                  {/* Group Header Row matching TEMPLATE_KARTU_STOCK */}
                  <tr
                    className={`bg-slate-50 border-b border-slate-200 ${headerSizeClass} ${
                      isHeaderCustomWeight ? headerWeightOverride : 'font-semibold'
                    } ${isHeaderCustomColor ? headerColorOverride : 'text-slate-600'}`}
                  >
                    <th
                      rowSpan={viewMode === 'full' ? 2 : 1}
                      className={`py-2.5 px-3 border-r border-slate-200 sticky left-0 z-40 bg-slate-50 w-14 min-w-[56px] whitespace-nowrap ${thCls('text-center')}`}
                    >
                      {colLabel('no')}
                    </th>
                    <th
                      rowSpan={viewMode === 'full' ? 2 : 1}
                      className={`py-2.5 px-3 border-r border-slate-200 sm:sticky sm:left-[56px] sm:z-40 bg-slate-50 min-w-[140px] whitespace-nowrap sm:shadow-[2px_0_4px_-2px_rgba(15,23,42,0.12)] ${thCls('text-left')}`}
                    >
                      {colLabel('barcode')}
                    </th>
                  <th
                    rowSpan={viewMode === 'full' ? 2 : 1}
                    className={`py-2.5 px-3 border-r border-slate-200 min-w-[96px] whitespace-nowrap ${thCls('text-left')}`}
                  >
                    {colLabel('plu')}
                  </th>
                  <th
                    rowSpan={viewMode === 'full' ? 2 : 1}
                    className={`py-2.5 px-3 border-r border-slate-200 min-w-[240px] ${thCls('text-left')}`}
                  >
                    {colLabel('namaBarang')}
                  </th>

                  {viewMode === 'full' ? (
                    <>
                      <th className={`py-2 px-2.5 border-r border-slate-200 bg-slate-100/70 ${thCls('text-center')}`}>
                        {colLabel('alokasiDcAwal')}
                      </th>
                      <th
                        colSpan={dateConfig.dcTambahanDates.length}
                        className={`py-2 px-2.5 border-r border-slate-200 bg-slate-100/70 ${thCls('text-center')}`}
                      >
                        {colLabel('alokasiDcTambahan')}
                      </th>
                      <th
                        rowSpan={2}
                        className={`py-2.5 px-3 border-r border-slate-200 bg-blue-50/50 min-w-[96px] whitespace-nowrap ${thCls('text-right', 'text-blue-900')}`}
                      >
                        {colLabel('totalDc')}
                      </th>
                      <th
                        colSpan={dateConfig.ibtDates.length}
                        className={`py-2 px-2.5 border-r border-slate-200 bg-slate-100/40 whitespace-nowrap ${thCls('text-center')}`}
                      >
                        {colLabel('alokasiIbt')}
                      </th>
                      <th
                        rowSpan={2}
                        className={`py-2.5 px-3 border-r border-slate-200 bg-blue-50/50 min-w-[96px] whitespace-nowrap ${thCls('text-right', 'text-blue-900')}`}
                      >
                        {colLabel('totalIbt')}
                      </th>
                      <th
                        rowSpan={2}
                        className={`py-2.5 px-3 border-r border-slate-200 bg-slate-100 min-w-[104px] whitespace-nowrap ${thCls('text-right', 'text-slate-900')}`}
                      >
                        {colLabel('totalItem')}
                      </th>
                      <th
                        colSpan={dateConfig.outDates.length}
                        className={`py-2 px-2.5 border-r border-slate-200 bg-amber-50/60 whitespace-nowrap ${thCls('text-center', 'text-amber-900')}`}
                      >
                        {colLabel('out')}
                      </th>
                    </>
                  ) : (
                    <>
                      <th className={`py-2.5 px-3 border-r border-slate-200 min-w-[96px] whitespace-nowrap ${thCls('text-right')}`}>
                        {colLabel('totalDc')}
                      </th>
                      <th className={`py-2.5 px-3 border-r border-slate-200 min-w-[96px] whitespace-nowrap ${thCls('text-right')}`}>
                        {colLabel('totalIbt')}
                      </th>
                      <th className={`py-2.5 px-3 border-r border-slate-200 min-w-[104px] whitespace-nowrap ${thCls('text-right')}`}>
                        {colLabel('totalItem')}
                      </th>
                      <th className={`py-2.5 px-3 border-r border-slate-200 min-w-[96px] whitespace-nowrap ${thCls('text-right')}`}>
                        {colLabel('totalOut')}
                      </th>
                    </>
                  )}

                  <th
                    rowSpan={viewMode === 'full' ? 2 : 1}
                    className={`py-2.5 px-3 border-r border-slate-200 bg-emerald-50/60 min-w-[92px] whitespace-nowrap ${thCls('text-right', 'text-emerald-900')}`}
                    title="Total Stock tersedia (Total Item − Total Out)"
                  >
                    {colLabel('sisa')}
                  </th>
                  <th
                    rowSpan={viewMode === 'full' ? 2 : 1}
                    className={`py-2.5 px-3 border-r border-slate-200 min-w-[96px] whitespace-nowrap ${thCls('text-right')}`}
                  >
                    {colLabel('sales')}
                  </th>
                  {viewMode === 'full' ? (
                    <th
                      colSpan={fisikDates.length}
                      className={`py-2 px-2.5 border-r border-slate-200 bg-sky-50/70 whitespace-nowrap ${thCls('text-center', 'text-sky-900')}`}
                    >
                      {colLabel('fisikFull')}
                    </th>
                  ) : (
                    <th
                      className={`py-2.5 px-3 border-r border-slate-200 min-w-[92px] whitespace-nowrap ${thCls('text-right')}`}
                      title="Hasil cek fisik terbaru dari kolom Fisik per tanggal"
                    >
                      {colLabel('fisik')}
                    </th>
                  )}
                  <th
                    rowSpan={viewMode === 'full' ? 2 : 1}
                    className={`py-2.5 px-3 border-r border-slate-200 min-w-[104px] whitespace-nowrap ${
                      !finalStockEnabled
                        ? thCls('text-right', 'text-slate-400')
                        : `bg-sky-100/60 ${thCls('text-right', 'text-sky-950')}`
                    }`}
                    title={
                      !finalStockEnabled
                        ? 'Fisik Akhir dinonaktifkan hingga event berakhir'
                        : 'Fisik Akhir (diisi dari menu Stok Akhir atau input langsung)'
                    }
                  >
                    {colLabel('fisikAkhir')}
                  </th>
                  <th
                    rowSpan={viewMode === 'full' ? 2 : 1}
                    className={`py-2.5 px-3 border-r border-slate-200 min-w-[96px] whitespace-nowrap ${
                      !sohEnabled
                        ? thCls('text-right', 'text-slate-400')
                        : `bg-indigo-50/50 ${thCls('text-right', 'text-indigo-900')}`
                    }`}
                    title={
                      !sohEnabled
                        ? 'SOH dinonaktifkan hingga event berakhir'
                        : 'SOH otomatis = Total Item (Alokasi Awal + DC Tambahan + IBT) − Sales'
                    }
                  >
                    {colLabel('soh')}
                  </th>
                  <th
                    rowSpan={viewMode === 'full' ? 2 : 1}
                    className={`py-2.5 px-3 border-r border-slate-200 min-w-[96px] whitespace-nowrap ${
                      !sohEnabled ? thCls('text-right', 'text-slate-400') : thCls('text-right')
                    }`}
                    title={
                      !sohEnabled
                        ? 'Selisih dinonaktifkan hingga event berakhir'
                        : 'Selisih = Fisik Akhir − SOH'
                    }
                  >
                    {colLabel('selisih')}
                  </th>
                  <th
                    rowSpan={viewMode === 'full' ? 2 : 1}
                    className={`py-2.5 px-3 min-w-[116px] whitespace-nowrap ${thCls('text-right')}`}
                  >
                    {colLabel('aksi')}
                  </th>
                </tr>

                {/* Sub-header date row for Full View (click any date to change via calendar) */}
                {viewMode === 'full' && (
                  <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-mono text-slate-500">
                    <th className="py-1.5 px-2 border-r border-slate-200 text-right font-medium min-w-[104px] whitespace-nowrap">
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
                        className="py-1.5 px-2 border-r border-slate-200 text-right font-medium min-w-[104px] whitespace-nowrap group/date"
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
                        className="py-1.5 px-2 border-r border-slate-200 text-right font-medium min-w-[104px] whitespace-nowrap group/date"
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
                        className="py-1.5 px-2 border-r border-slate-200 text-right font-medium bg-amber-50/30 min-w-[104px] whitespace-nowrap group/date"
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
                        className="py-1.5 px-2 border-r border-slate-200 text-right font-medium bg-sky-50/40 min-w-[104px] whitespace-nowrap group/date"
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

              <tbody className={`divide-y divide-slate-200 ${bodySizeClass} ${bodyFontClass}`}>
                {topSpacerHeight > 0 && (
                  <tr aria-hidden="true">
                    <td
                      colSpan={totalColumnCount}
                      className="p-0 border-0"
                      style={{ height: topSpacerHeight }}
                    />
                  </tr>
                )}
                {visibleItems.map((item) => (
                  <tr
                    key={item.id}
                    className="h-10 hover:bg-slate-50/90 transition-colors group"
                  >
                    <td className={`h-10 px-3 border-r border-slate-200 sticky left-0 z-10 bg-white group-hover:bg-slate-50 w-14 min-w-[56px] tabular-nums whitespace-nowrap ${tdCls('text-center', 'text-slate-500')}`}>
                      {item.no.toLocaleString('id-ID')}
                    </td>
                    <td className={`h-10 px-3 border-r border-slate-200 sm:sticky sm:left-[56px] sm:z-10 bg-white group-hover:bg-slate-50 min-w-[140px] whitespace-nowrap tabular-nums sm:shadow-[2px_0_4px_-2px_rgba(15,23,42,0.12)] ${tdCls('text-left', 'text-slate-700')}`}>
                      {item.barcode || '—'}
                    </td>
                    <td className={`h-10 px-3 border-r border-slate-200 tabular-nums whitespace-nowrap ${tdCls('text-left', 'text-slate-700')}`}>
                      {item.plu || '—'}
                    </td>
                    <td className={`h-10 px-3 border-r border-slate-200 ${tdCls('text-left', 'text-slate-900', 'font-medium', bodyFontClass)}`}>
                      {editingNameItemId === item.id ? (
                        <input
                          type="text"
                          autoFocus
                          maxLength={240}
                          value={editingNameDraft}
                          onChange={(e) => setEditingNameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              if (!nameEditFinishedRef.current) {
                                nameEditFinishedRef.current = true;
                                commitEditItemName(item, editingNameDraft);
                              }
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              nameEditFinishedRef.current = true;
                              setEditingNameItemId(null);
                            }
                          }}
                          onBlur={() => {
                            if (!nameEditFinishedRef.current) {
                              nameEditFinishedRef.current = true;
                              commitEditItemName(item, editingNameDraft);
                            }
                          }}
                          aria-label={`Edit nama barang ${item.namaBarang}`}
                          className="w-full min-w-[180px] max-w-[260px] h-7 px-2 bg-white text-slate-900 font-medium border border-blue-500 rounded focus:outline-none focus:ring-2 focus:ring-blue-400/40"
                        />
                      ) : (
                        <div className="flex items-center justify-between gap-1.5 max-w-[260px] group/name">
                          <div
                            className="truncate flex-1 cursor-text"
                            title={`${item.namaBarang} (klik ganda atau klik ikon pensil untuk ganti nama)`}
                            onDoubleClick={() => startEditItemName(item)}
                          >
                            {item.namaBarang}
                          </div>
                          <button
                            type="button"
                            onClick={() => startEditItemName(item)}
                            title={isEditLocked ? 'Terkunci PIN · klik untuk membuka' : 'Ganti nama barang'}
                            aria-label={`Ganti nama ${item.namaBarang}`}
                            className="opacity-0 group-hover/name:opacity-100 focus:opacity-100 text-slate-400 hover:text-blue-700 p-0.5 rounded transition-opacity shrink-0"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </td>

                    {viewMode === 'full' ? (
                      <>
                        {/* DC Awal */}
                        <td className="h-10 p-0 border-r border-slate-200">
                          <EditableNumberCell
                            value={item.alokasiDcAwal}
                            displayZeroAsEmpty
                            placeholder="-"
                            isEditing={
                              editingCell?.itemId === item.id &&
                              editingCell?.key === 'alokasiDcAwal'
                            }
                            isEditLocked={isEditLocked}
                            ariaLabel={`DC Awal ${item.namaBarang}`}
                            textClassName={isBodyCustomColor ? bodyColorOverride : 'text-slate-900'}
                            {...numCellStyleProps}
                            onStartEdit={() =>
                              startEditCell(
                                item.id,
                                'alokasiDcAwal',
                                `Ubah DC Awal "${item.namaBarang}"`
                              )
                            }
                            onCommit={(raw) => {
                              updateCellNumber(item.id, 'alokasiDcAwal', raw);
                              setEditingCell(null);
                            }}
                            onCancel={() => setEditingCell(null)}
                          />
                        </td>

                        {/* DC Tambahan dates */}
                        {dateConfig.dcTambahanDates.map((d) => {
                          const cellKey = `dc-${d}`;
                          return (
                            <td
                              key={`${item.id}-${cellKey}`}
                              className="h-10 p-0 border-r border-slate-200"
                            >
                              <EditableNumberCell
                                value={item.alokasiDcTambahan[d] || 0}
                                displayZeroAsEmpty
                                placeholder="-"
                                isEditing={
                                  editingCell?.itemId === item.id &&
                                  editingCell?.key === cellKey
                                }
                                isEditLocked={isEditLocked}
                                ariaLabel={`DC Tambahan ${d} ${item.namaBarang}`}
                                textClassName={isBodyCustomColor ? bodyColorOverride : 'text-slate-800'}
                                {...numCellStyleProps}
                                onStartEdit={() =>
                                  startEditCell(
                                    item.id,
                                    cellKey,
                                    `Ubah DC Tambahan ${d} "${item.namaBarang}"`
                                  )
                                }
                                onCommit={(raw) => {
                                  updateDateCellNumber(item.id, 'alokasiDcTambahan', d, raw);
                                  setEditingCell(null);
                                }}
                                onCancel={() => setEditingCell(null)}
                              />
                            </td>
                          );
                        })}

                        {/* Total DC */}
                        <td className={`h-10 px-3 border-r border-slate-200 tabular-nums bg-blue-50/30 whitespace-nowrap ${tdCls('text-right', 'text-blue-900', 'font-semibold')}`}>
                          {item.totalAlokasiDc.toLocaleString('id-ID')}
                        </td>

                        {/* IBT dates */}
                        {dateConfig.ibtDates.map((d) => {
                          const cellKey = `ibt-${d}`;
                          return (
                            <td
                              key={`${item.id}-${cellKey}`}
                              className="h-10 p-0 border-r border-slate-200"
                            >
                              <EditableNumberCell
                                value={item.alokasiIbt[d] || 0}
                                displayZeroAsEmpty
                                placeholder="-"
                                isEditing={
                                  editingCell?.itemId === item.id &&
                                  editingCell?.key === cellKey
                                }
                                isEditLocked={isEditLocked}
                                ariaLabel={`IBT ${d} ${item.namaBarang}`}
                                textClassName={isBodyCustomColor ? bodyColorOverride : 'text-slate-800'}
                                {...numCellStyleProps}
                                onStartEdit={() =>
                                  startEditCell(
                                    item.id,
                                    cellKey,
                                    `Ubah IBT ${d} "${item.namaBarang}"`
                                  )
                                }
                                onCommit={(raw) => {
                                  updateDateCellNumber(item.id, 'alokasiIbt', d, raw);
                                  setEditingCell(null);
                                }}
                                onCancel={() => setEditingCell(null)}
                              />
                            </td>
                          );
                        })}

                        {/* Total IBT */}
                        <td className={`h-10 px-3 border-r border-slate-200 tabular-nums bg-blue-50/30 whitespace-nowrap ${tdCls('text-right', 'text-blue-900', 'font-semibold')}`}>
                          {item.totalAlokasiIbt.toLocaleString('id-ID')}
                        </td>

                        {/* Total Item */}
                        <td className={`h-10 px-3 border-r border-slate-200 tabular-nums bg-slate-50 whitespace-nowrap ${tdCls('text-right', 'text-slate-900', 'font-semibold')}`}>
                          {item.totalItem.toLocaleString('id-ID')}
                        </td>

                        {/* OUT dates */}
                        {dateConfig.outDates.map((d) => {
                          const cellKey = `out-${d}`;
                          return (
                            <td
                              key={`${item.id}-${cellKey}`}
                              className="h-10 p-0 border-r border-slate-200 bg-amber-50/15"
                            >
                              <EditableNumberCell
                                value={item.out[d] || 0}
                                displayZeroAsEmpty
                                placeholder="-"
                                isEditing={
                                  editingCell?.itemId === item.id &&
                                  editingCell?.key === cellKey
                                }
                                isEditLocked={isEditLocked}
                                ariaLabel={`Out ${d} ${item.namaBarang}`}
                                textClassName={isBodyCustomColor ? bodyColorOverride : 'text-amber-900'}
                                {...numCellStyleProps}
                                focusBgClassName="focus:bg-amber-50"
                                onStartEdit={() =>
                                  startEditCell(
                                    item.id,
                                    cellKey,
                                    `Ubah OUT ${d} "${item.namaBarang}"`
                                  )
                                }
                                onCommit={(raw) => {
                                  updateDateCellNumber(item.id, 'out', d, raw);
                                  setEditingCell(null);
                                }}
                                onCancel={() => setEditingCell(null)}
                              />
                            </td>
                          );
                        })}
                      </>
                    ) : (
                      <>
                        <td className={`h-10 px-3 border-r border-slate-200 tabular-nums whitespace-nowrap ${tdCls('text-right', 'text-slate-700')}`}>
                          {item.totalAlokasiDc.toLocaleString('id-ID')}
                        </td>
                        <td className={`h-10 px-3 border-r border-slate-200 tabular-nums whitespace-nowrap ${tdCls('text-right', 'text-slate-700')}`}>
                          {item.totalAlokasiIbt.toLocaleString('id-ID')}
                        </td>
                        <td className={`h-10 px-3 border-r border-slate-200 tabular-nums whitespace-nowrap ${tdCls('text-right', 'text-slate-900', 'font-semibold')}`}>
                          {item.totalItem.toLocaleString('id-ID')}
                        </td>
                        <td className={`h-10 px-3 border-r border-slate-200 tabular-nums whitespace-nowrap ${tdCls('text-right', 'text-amber-800', 'font-medium')}`}>
                          {item.totalOut.toLocaleString('id-ID')}
                        </td>
                      </>
                    )}

                    {/* SISA */}
                    <td
                      className={`h-10 px-3 border-r border-slate-200 tabular-nums whitespace-nowrap ${
                        item.sisa <= 0
                          ? `bg-red-50/60 ${tdCls('text-right', 'text-red-700', 'font-semibold')}`
                          : item.sisa <= 5
                          ? `bg-amber-50/60 ${tdCls('text-right', 'text-amber-800', 'font-semibold')}`
                          : `bg-emerald-50/40 ${tdCls('text-right', 'text-emerald-800', 'font-semibold')}`
                      }`}
                    >
                      {item.sisa.toLocaleString('id-ID')}
                    </td>

                    {/* SALES */}
                    <td className="h-10 p-0 border-r border-slate-200">
                      <EditableNumberCell
                        value={item.sales}
                        placeholder="-"
                        isEditing={
                          editingCell?.itemId === item.id && editingCell?.key === 'sales'
                        }
                        isEditLocked={isEditLocked}
                        ariaLabel={`Sales ${item.namaBarang}`}
                        textClassName={isBodyCustomColor ? bodyColorOverride : 'text-slate-800'}
                        {...numCellStyleProps}
                        onStartEdit={() =>
                          startEditCell(item.id, 'sales', `Ubah Sales "${item.namaBarang}"`)
                        }
                        onCommit={(raw) => {
                          updateCellNumber(item.id, 'sales', raw);
                          setEditingCell(null);
                        }}
                        onCancel={() => setEditingCell(null)}
                      />
                    </td>

                    {/* FISIK (Per Tanggal di Kolom Penuh, Ringkas menampilkan Fisik Terbaru) */}
                    {viewMode === 'full' ? (
                      fisikDates.map((d, dIdx) => {
                        const rawDateVal = item.fisikByDate?.[d];
                        const hasAnyByDate =
                          item.fisikByDate && Object.keys(item.fisikByDate).length > 0;
                        const cellVal: number | null =
                          typeof rawDateVal === 'number'
                            ? rawDateVal
                            : !hasAnyByDate && dIdx === 0 && item.fisik !== null
                            ? item.fisik
                            : null;
                        const cellKey = `fisik-${d}`;

                        return (
                          <td
                            key={`${item.id}-${cellKey}`}
                            className="h-10 p-0 border-r border-slate-200 bg-sky-50/15"
                          >
                            <EditableNumberCell
                              value={cellVal}
                              placeholder="-"
                              isEditing={
                                editingCell?.itemId === item.id &&
                                editingCell?.key === cellKey
                              }
                              isEditLocked={isEditLocked}
                              ariaLabel={`Fisik ${d} ${item.namaBarang}`}
                              textClassName={isBodyCustomColor ? bodyColorOverride : 'text-slate-800'}
                              {...numCellStyleProps}
                              focusBgClassName="focus:bg-sky-50"
                              onStartEdit={() =>
                                startEditCell(
                                  item.id,
                                  cellKey,
                                  `Ubah Fisik ${d} "${item.namaBarang}"`
                                )
                              }
                              onCommit={(raw) => {
                                updateFisikDateCell(item.id, d, raw);
                                setEditingCell(null);
                              }}
                              onCancel={() => setEditingCell(null)}
                            />
                          </td>
                        );
                      })
                    ) : (
                      <td
                        className={`h-10 px-3 border-r border-slate-200 tabular-nums whitespace-nowrap ${tdCls('text-right', 'text-slate-800')}`}
                        title={
                          item.latestFisikDate
                            ? `Fisik terakhir (${item.latestFisikDate})`
                            : 'Fisik terbaru'
                        }
                      >
                        <div className="leading-tight">
                          {item.latestFisik !== null
                            ? item.latestFisik.toLocaleString('id-ID')
                            : '—'}
                        </div>
                        {item.latestFisikDate && (
                          <div className="text-[10px] text-slate-400 leading-tight">
                            {item.latestFisikDate}
                          </div>
                        )}
                      </td>
                    )}

                    {/* FISIK AKHIR (sebelah kanan Fisik per tanggal) */}
                    {finalStockEnabled ? (
                      <td className="h-10 p-0 border-r border-slate-200 bg-sky-50/35">
                        <EditableNumberCell
                          value={item.fisikAkhir}
                          placeholder="-"
                          isEditing={
                            editingCell?.itemId === item.id && editingCell?.key === 'fisikAkhir'
                          }
                          isEditLocked={isEditLocked}
                          ariaLabel={`Fisik Akhir ${item.namaBarang}`}
                          title={
                            item.fisikAkhir !== undefined && item.fisikAkhir !== null
                              ? `Fisik Akhir: ${item.fisikAkhir.toLocaleString('id-ID')}`
                              : 'Isi angka Fisik Akhir atau simpan dari menu Stok Akhir'
                          }
                          textClassName={isBodyCustomColor ? bodyColorOverride : 'text-sky-950'}
                          alignClassName={numCellStyleProps.alignClassName}
                          fontClassName={numCellStyleProps.fontClassName}
                          weightClassName={isBodyCustomWeight ? bodyWeightOverride : 'font-semibold'}
                          extraClassName={numCellStyleProps.extraClassName}
                          focusBgClassName="focus:bg-sky-100/60"
                          onStartEdit={() =>
                            startEditCell(
                              item.id,
                              'fisikAkhir',
                              `Ubah Fisik Akhir "${item.namaBarang}"`
                            )
                          }
                          onCommit={(raw) => {
                            updateCellNumber(item.id, 'fisikAkhir', raw);
                            setEditingCell(null);
                          }}
                          onCancel={() => setEditingCell(null)}
                        />
                      </td>
                    ) : (
                      <td
                        className={`h-10 px-3 border-r border-slate-200 tabular-nums text-slate-300 bg-slate-50/60 select-none whitespace-nowrap ${
                          isBodyCustomAlign ? bodyAlignOverride : 'text-right'
                        }`}
                        title="Fisik Akhir dinonaktifkan sementara hingga event berakhir"
                      >
                        —
                      </td>
                    )}

                    {/* SOH (Otomatis = Total Item - Sales) */}
                    {sohEnabled ? (
                      <td
                        className={`h-10 px-3 border-r border-slate-200 tabular-nums bg-indigo-50/30 whitespace-nowrap ${tdCls('text-right', 'text-indigo-900', 'font-semibold')}`}
                        title={`SOH = Total Item (${item.totalItem.toLocaleString('id-ID')}) − Sales (${(item.sales ?? 0).toLocaleString('id-ID')})`}
                      >
                        {item.computedSoh.toLocaleString('id-ID')}
                      </td>
                    ) : (
                      <td
                        className={`h-10 px-3 border-r border-slate-200 tabular-nums text-slate-300 bg-slate-50/60 select-none whitespace-nowrap ${
                          isBodyCustomAlign ? bodyAlignOverride : 'text-right'
                        }`}
                        title="SOH dinonaktifkan sementara hingga event berakhir"
                      >
                        —
                      </td>
                    )}

                    {/* SELISIH (Fisik Akhir - SOH) */}
                    {sohEnabled ? (
                      item.effectiveFisikAkhir === null ? (
                        <td
                          className={`h-10 px-3 border-r border-slate-200 tabular-nums whitespace-nowrap ${tdCls('text-right', 'text-slate-400')}`}
                          title="Isi kolom Fisik Akhir atau Fisik per tanggal untuk menghitung selisih"
                        >
                          —
                        </td>
                      ) : (
                        <td
                          className={`h-10 px-3 border-r border-slate-200 tabular-nums whitespace-nowrap ${
                            item.selisih < 0
                              ? tdCls('text-right', 'text-red-600', 'font-semibold')
                              : item.selisih > 0
                              ? tdCls('text-right', 'text-amber-700', 'font-semibold')
                              : tdCls('text-right', 'text-emerald-700', 'font-semibold')
                          }`}
                          title={`Selisih = Fisik Akhir (${item.effectiveFisikAkhir.toLocaleString('id-ID')}) − SOH (${item.computedSoh.toLocaleString('id-ID')})`}
                        >
                          {item.selisih > 0
                            ? `+${item.selisih.toLocaleString('id-ID')}`
                            : item.selisih.toLocaleString('id-ID')}
                        </td>
                      )
                    ) : (
                      <td
                        className={`h-10 px-3 border-r border-slate-200 tabular-nums text-slate-300 bg-slate-50/60 select-none whitespace-nowrap ${
                          isBodyCustomAlign ? bodyAlignOverride : 'text-right'
                        }`}
                        title="Selisih dinonaktifkan sementara hingga event berakhir"
                      >
                        —
                      </td>
                    )}

                    {/* Actions */}
                    <td className="h-10 px-3 text-right whitespace-nowrap">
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
                {bottomSpacerHeight > 0 && (
                  <tr aria-hidden="true">
                    <td
                      colSpan={totalColumnCount}
                      className="p-0 border-0"
                      style={{ height: bottomSpacerHeight }}
                    />
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Slim status bar for continuous virtual scroll */}
          <div className="px-4 py-2.5 bg-slate-50/80 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span className="font-mono tabular-nums">
              Total{' '}
              <strong className="text-slate-900">
                {filteredItems.length.toLocaleString('id-ID')}
              </strong>{' '}
              SKU dalam satu tabel · klik angka untuk edit
            </span>
            {scrollTop > 160 && (
              <button
                type="button"
                onClick={() => {
                  tableScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap"
              >
                <ArrowUp className="w-3.5 h-3.5" />
                Ke Atas
              </button>
            )}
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

      {canCustomizeTable && (
        <TableStyleModal
          open={showTableStyleModal}
          config={draftTableStyle ?? savedTableStyle}
          onChange={(next) => {
            setDraftTableStyle(next);
            setTableStyleSaveSuccess(null);
            setTableStyleSaveError(null);
          }}
          onSave={handleSaveTableStyle}
          onClose={closeTableStyleModal}
          isSaving={isSavingTableStyle}
          hasUnsavedChanges={hasUnsavedTableStyle}
          saveError={tableStyleSaveError}
          saveSuccessMessage={tableStyleSaveSuccess}
        />
      )}

      <InputReviewModal review={reviewPayload} onClose={() => setReviewPayload(null)} />
    </div>
  );
};
