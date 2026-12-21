import React, { useMemo, useRef, useState } from 'react';
import {
  Upload,
  FileSpreadsheet,
  Download,
  Sparkles,
  Check,
  AlertTriangle,
  CheckCircle2,
  ArrowRight,
  Trash2,
  X,
  RotateCcw,
  Plus,
  ClipboardList,
  Calendar,
} from 'lucide-react';
import type {
  AiParsedEntry,
  ComputedStockItem,
  DateColumnsConfig,
  StockActionType,
  StockItem,
} from '../types/stock';
import {
  computeStockItem,
  exportSimpleTemplateCsv,
  exportSimpleTemplateExcel,
  exportStockToExcel,
  formatIsoToSlot,
  parseSimpleTextLines,
  parseTemplateMatrix,
  readSpreadsheetWorkbook,
  sortStockItemsAlphabetically,
  type ParsedWorkbookSheet,
} from '../utils/stockEngine';
import { InputReviewModal, type ReviewPayload } from './InputReviewModal';

interface CsvExcelInputPanelProps {
  items: StockItem[];
  computedItems: ComputedStockItem[];
  dateConfig: DateColumnsConfig;
  onCommitStructuredImport: (
    incomingItems: StockItem[],
    incomingDateConfig: DateColumnsConfig,
    strategy: 'merge' | 'replace',
    simpleQtyMode?: 'set' | 'add'
  ) => { addedCount: number; updatedCount: number };
  onApplyAiEntries: (entries: AiParsedEntry[]) => void;
  onResetToTemplate: () => Promise<void>;
  onNavigateToSheet: () => void;
  requestAuthority?: (actionLabel: string, onAuthorized: () => void) => void;
}

interface ImportHistoryEntry {
  id: string;
  fileName: string;
  sheetName: string;
  mode: string;
  summary: string;
  timestamp: string;
}

type InboundAllocationSource = 'DC_AWAL' | 'DC_TAMBAHAN' | 'IBT';

const ALLOCATION_SOURCE_OPTIONS: Array<{
  key: InboundAllocationSource;
  label: string;
  shortLabel: string;
}> = [
  { key: 'DC_AWAL', label: 'Alokasi DC Awal', shortLabel: 'DC Awal' },
  { key: 'DC_TAMBAHAN', label: 'Alokasi DC Tambahan', shortLabel: 'DC Tambahan' },
  { key: 'IBT', label: 'Alokasi IBT', shortLabel: 'IBT' },
];

const ACTION_LABELS: Record<StockActionType, string> = {
  DC_AWAL: 'DC Awal',
  DC_TAMBAHAN: 'DC Tambahan',
  IBT: 'Alokasi IBT',
  OUT: 'Barang Keluar (OUT)',
  SALES: 'Sales',
  FISIK: 'Stok Fisik',
  SOH: 'SOH Sistem',
};

export const CsvExcelInputPanel: React.FC<CsvExcelInputPanelProps> = ({
  items,
  computedItems,
  dateConfig,
  onCommitStructuredImport,
  onApplyAiEntries,
  onResetToTemplate,
  onNavigateToSheet,
  requestAuthority,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const quickCodeInputRef = useRef<HTMLInputElement>(null);
  const [inputMode, setInputMode] = useState<'file' | 'quick'>('file');
  const [isDragging, setIsDragging] = useState(false);

  // Inbound allocation target (Alokasi DC Awal / Alokasi DC Tambahan / Alokasi IBT)
  const [allocationSource, setAllocationSource] = useState<InboundAllocationSource>('DC_AWAL');
  const [allocationDateIso, setAllocationDateIso] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );

  // Loaded file state
  const [loadedFileName, setLoadedFileName] = useState<string | null>(null);
  const [sheets, setSheets] = useState<ParsedWorkbookSheet[]>([]);
  const [selectedSheetName, setSelectedSheetName] = useState<string>('');
  const [importStrategy, setImportStrategy] = useState<'merge' | 'replace'>('merge');
  const [simpleQtyMode, setSimpleQtyMode] = useState<'add' | 'set'>('add');
  const [detectedFormat, setDetectedFormat] = useState<'simple' | 'template'>('simple');

  // Structured parsed preview state
  const [previewItems, setPreviewItems] = useState<StockItem[]>([]);
  const [previewDateConfig, setPreviewDateConfig] = useState<DateColumnsConfig | null>(null);
  const [selectedRowIds, setSelectedRowIds] = useState<Record<string, boolean>>({});

  // Quick 4-column manual & paste state (Barcode, PLU, Nama Barang, QTY)
  const [quickBarcode, setQuickBarcode] = useState('');
  const [quickPlu, setQuickPlu] = useState('');
  const [quickName, setQuickName] = useState('');
  const [quickQty, setQuickQty] = useState<string>('');
  const [quickQtyMode, setQuickQtyMode] = useState<'add' | 'set'>('add');
  const [bulkStrategy, setBulkStrategy] = useState<'merge' | 'replace'>('merge');
  const [bulkPasteText, setBulkPasteText] = useState('');

  // Optional AI cleaning mode for messy CSV/Excel files
  const [aiMode, setAiMode] = useState<'auto' | 'inbound' | 'outbound' | 'opname'>('auto');
  const [isAiProcessing, setIsAiProcessing] = useState(false);
  const [aiProgressText, setAiProgressText] = useState<string | null>(null);
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [aiEntries, setAiEntries] = useState<AiParsedEntry[]>([]);

  // Feedback & history
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [history, setHistory] = useState<ImportHistoryEntry[]>([]);
  const [reviewPayload, setReviewPayload] = useState<ReviewPayload | null>(null);

  const activeSheet = useMemo(
    () => sheets.find((s) => s.name === selectedSheetName) || sheets[0] || null,
    [sheets, selectedSheetName]
  );

  const catalogMap = useMemo(() => {
    const map: Record<string, ComputedStockItem> = {};
    computedItems.forEach((it) => {
      map[it.id] = it;
    });
    return map;
  }, [computedItems]);

  const findExistingMatch = (item: Pick<StockItem, 'barcode' | 'plu' | 'namaBarang'>) => {
    const code = (item.plu || item.barcode || '').trim();
    if (code) {
      const byCode = computedItems.find((c) => c.plu === code || c.barcode === code);
      if (byCode) return byCode;
    }
    const nameUpper = item.namaBarang.trim().toUpperCase();
    if (nameUpper) {
      return computedItems.find((c) => c.namaBarang.trim().toUpperCase() === nameUpper);
    }
    return undefined;
  };

  // Detect live match while typing Barcode or PLU in quick form
  const quickMatchedItem = useMemo(() => {
    const bc = quickBarcode.trim();
    const plu = quickPlu.trim();
    if (!bc && !plu) return undefined;
    return computedItems.find(
      (c) => (bc && c.barcode === bc) || (plu && c.plu === plu)
    );
  }, [quickBarcode, quickPlu, computedItems]);

  // Live parsed rows from copy-paste 3-column text box (auto-sorted A–Z)
  const bulkParsedItems = useMemo(
    () => sortStockItemsAlphabetically(parseSimpleTextLines(bulkPasteText)),
    [bulkPasteText]
  );

  const loadSheetForPreview = (sheet: ParsedWorkbookSheet) => {
    const parsed = parseTemplateMatrix(sheet.rows);
    const sortedPreview = sortStockItemsAlphabetically(parsed.items);
    setPreviewItems(sortedPreview);
    setPreviewDateConfig(parsed.dateConfig);
    setDetectedFormat(parsed.detectedFormat);
    const nextSel: Record<string, boolean> = {};
    sortedPreview.forEach((it) => {
      nextSel[it.id] = true;
    });
    setSelectedRowIds(nextSel);
    setAiEntries([]);
    setAiSummary(null);
  };

  const processFile = async (file: File) => {
    const ext = file.name.toLowerCase();
    if (!ext.endsWith('.csv') && !ext.endsWith('.xlsx') && !ext.endsWith('.xls')) {
      setErrorMsg('Format file tidak didukung. Pilih file .xlsx, .xls, atau .csv.');
      return;
    }

    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const workbook = await readSpreadsheetWorkbook(file);
      if (workbook.sheets.length === 0) {
        setErrorMsg('File tidak memiliki sheet yang dapat dibaca.');
        return;
      }
      setLoadedFileName(workbook.fileName);
      setSheets(workbook.sheets);
      setSelectedSheetName(workbook.sheets[0].name);
      loadSheetForPreview(workbook.sheets[0]);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membaca file CSV/Excel.');
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processFile(file);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processFile(file);
    }
  };

  const handleSheetChange = (sheetName: string) => {
    setSelectedSheetName(sheetName);
    const target = sheets.find((s) => s.name === sheetName);
    if (target) {
      loadSheetForPreview(target);
    }
  };

  const handleUpdatePreviewItem = (id: string, patch: Partial<StockItem>) => {
    setPreviewItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const handleRemovePreviewItem = (id: string) => {
    setPreviewItems((prev) => prev.filter((it) => it.id !== id));
    setSelectedRowIds((prev) => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
  };

  const selectedPreviewItems = useMemo(
    () => previewItems.filter((it) => selectedRowIds[it.id] !== false),
    [previewItems, selectedRowIds]
  );

  const allocationDateSlot = useMemo(
    () => formatIsoToSlot(allocationDateIso) || dateConfig.dcTambahanDates[0] || '01/01',
    [allocationDateIso, dateConfig.dcTambahanDates]
  );

  const allocationTargetLabel = useMemo(() => {
    if (allocationSource === 'DC_AWAL') {
      return `Alokasi DC Awal`;
    }
    if (allocationSource === 'DC_TAMBAHAN') {
      return `Alokasi DC Tambahan (${allocationDateSlot})`;
    }
    return `Alokasi IBT (${allocationDateSlot})`;
  }, [allocationSource, allocationDateSlot]);

  const mapSimpleItemsToAllocation = (
    rawItems: StockItem[],
    baseDateConfig: DateColumnsConfig
  ): { mappedItems: StockItem[]; mappedDateConfig: DateColumnsConfig } => {
    if (allocationSource === 'DC_AWAL') {
      return {
        mappedItems: rawItems,
        mappedDateConfig: baseDateConfig,
      };
    }

    if (allocationSource === 'DC_TAMBAHAN') {
      const nextDcDates = baseDateConfig.dcTambahanDates.includes(allocationDateSlot)
        ? baseDateConfig.dcTambahanDates
        : [...baseDateConfig.dcTambahanDates, allocationDateSlot];

      return {
        mappedItems: rawItems.map((it) => {
          const qty = Math.max(0, Math.round(Number(it.alokasiDcAwal) || 0));
          return {
            ...it,
            alokasiDcAwal: 0,
            alokasiDcTambahan: qty > 0 ? { [allocationDateSlot]: qty } : {},
            alokasiIbt: {},
          };
        }),
        mappedDateConfig: {
          ...baseDateConfig,
          dcTambahanDates: nextDcDates,
        },
      };
    }

    // allocationSource === 'IBT'
    const nextIbtDates = baseDateConfig.ibtDates.includes(allocationDateSlot)
      ? baseDateConfig.ibtDates
      : [...baseDateConfig.ibtDates, allocationDateSlot];

    return {
      mappedItems: rawItems.map((it) => {
        const qty = Math.max(0, Math.round(Number(it.alokasiDcAwal) || 0));
        return {
          ...it,
          alokasiDcAwal: 0,
          alokasiDcTambahan: {},
          alokasiIbt: qty > 0 ? { [allocationDateSlot]: qty } : {},
        };
      }),
      mappedDateConfig: {
        ...baseDateConfig,
        ibtDates: nextIbtDates,
      },
    };
  };

  const handleCommitStructured = () => {
    if (!previewDateConfig || selectedPreviewItems.length === 0) return;
    const effectiveQtyMode = detectedFormat === 'simple' ? simpleQtyMode : 'set';
    const { mappedItems, mappedDateConfig } =
      detectedFormat === 'simple'
        ? mapSimpleItemsToAllocation(selectedPreviewItems, dateConfig)
        : { mappedItems: selectedPreviewItems, mappedDateConfig: previewDateConfig };

    const executeCommit = () => {
      const { addedCount, updatedCount } = onCommitStructuredImport(
        mappedItems,
        mappedDateConfig,
        importStrategy,
        effectiveQtyMode
      );

      const destText =
        detectedFormat === 'simple' ? ` ke ${allocationTargetLabel}` : '';
      const summary =
        importStrategy === 'replace'
          ? `Mengganti seluruh data Dashboard dengan ${addedCount} barang${destText}.`
          : `${addedCount} barang baru ditambahkan, ${updatedCount} barang diperbarui${destText}.`;

      setSuccessMsg(`Impor "${loadedFileName}" selesai: ${summary}`);
      setHistory((prev) => [
        {
          id: `hist-${Date.now()}`,
          fileName: loadedFileName || 'File Spreadsheet',
          sheetName: selectedSheetName || 'Sheet1',
          mode:
            importStrategy === 'replace'
              ? 'Ganti Semua'
              : detectedFormat === 'simple'
              ? `${allocationTargetLabel} · ${simpleQtyMode === 'add' ? '+QTY' : 'Set QTY'}`
              : 'Gabungkan (Template Penuh)',
          summary,
          timestamp: new Date().toISOString(),
        },
        ...prev,
      ]);
      setLoadedFileName(null);
      setSheets([]);
      setPreviewItems([]);
      setPreviewDateConfig(null);
    };

    const totalUnitCount = selectedPreviewItems.reduce((sum, it) => {
      if (detectedFormat === 'simple') return sum + (Number(it.alokasiDcAwal) || 0);
      return sum + computeStockItem(it, previewDateConfig).totalItem;
    }, 0);

    setReviewPayload({
      title: 'Peninjauan Impor File Barang Masuk',
      question: 'Apakah sudah benar?',
      subtitle:
        importStrategy === 'replace'
          ? 'Seluruh data Dashboard akan diganti dengan baris yang dipilih pada file ini.'
          : `Baris terpilih akan disimpan ke ${detectedFormat === 'simple' ? allocationTargetLabel : 'Dashboard'}.`,
      confirmTone: importStrategy === 'replace' ? 'blue' : 'slate',
      confirmLabel: 'Ya, Sudah Benar & Simpan',
      warnings:
        importStrategy === 'replace'
          ? ['Mode Ganti Semua aktif: data Dashboard lama yang tidak ada di file akan digantikan.']
          : [],
      metadata: [
        { label: 'Nama File', value: `${loadedFileName || 'File'} (${selectedSheetName || 'Sheet1'})` },
        {
          label: 'Tujuan Kolom',
          value:
            importStrategy === 'replace'
              ? 'Ganti Semua Dashboard'
              : detectedFormat === 'simple'
              ? `${allocationTargetLabel} (${simpleQtyMode === 'add' ? '+QTY' : 'Set QTY'})`
              : 'Template Penuh Dashboard',
        },
        { label: 'Jumlah Baris', value: `${selectedPreviewItems.length} barang`, emphasis: true },
        {
          label: detectedFormat === 'simple' ? 'Total QTY Masuk' : 'Total Item Akumulasi',
          value: `${totalUnitCount.toLocaleString('id-ID')} pcs`,
          emphasis: true,
        },
      ],
      items: selectedPreviewItems.map((it) => {
        const qtyVal =
          detectedFormat === 'simple'
            ? it.alokasiDcAwal
            : computeStockItem(it, previewDateConfig).totalItem;
        const existing = findExistingMatch(it);
        return {
          skuLabel: it.namaBarang,
          codeLabel: [it.barcode, it.plu].filter(Boolean).join(' · ') || undefined,
          qtyLabel: `${qtyVal.toLocaleString('id-ID')} pcs`,
          extraLabel: existing ? 'Update SKU' : 'SKU Baru',
        };
      }),
      onConfirm: () => {
        setReviewPayload(null);
        if (importStrategy === 'replace' && requestAuthority) {
          requestAuthority(
            `Ganti seluruh data Dashboard dengan ${selectedPreviewItems.length} barang dari file`,
            executeCommit
          );
          return;
        }
        executeCommit();
      },
    });
  };

  const handleQuickSingleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const barcode = quickBarcode.trim();
    const plu = quickPlu.trim();
    const resolvedName = (quickName.trim() || quickMatchedItem?.namaBarang || '').toUpperCase();
    const parsedQty = Math.max(0, Math.round(Number(quickQty) || 0));

    if (!barcode && !plu && !resolvedName) {
      setErrorMsg('Isi minimal Barcode, PLU, atau Nama Barang.');
      return;
    }
    if (!resolvedName) {
      setErrorMsg('Nama Barang wajib diisi untuk barang baru.');
      return;
    }

    const baseIncoming: StockItem = {
      id: `sku-quick-${Date.now()}`,
      no: items.length + 1,
      barcode,
      plu,
      namaBarang: resolvedName,
      alokasiDcAwal: parsedQty,
      alokasiDcTambahan: {},
      alokasiIbt: {},
      out: {},
      sales: null,
      fisik: null,
      soh: null,
      updatedAt: new Date().toISOString(),
    };

    const { mappedItems, mappedDateConfig } = mapSimpleItemsToAllocation([baseIncoming], dateConfig);

    setReviewPayload({
      title: 'Peninjauan Input Barang Cepat',
      question: 'Apakah sudah benar?',
      subtitle: `Barang ini akan dimasukkan ke ${allocationTargetLabel} pada Dashboard.`,
      confirmTone: 'slate',
      confirmLabel: 'Ya, Sudah Benar & Simpan',
      metadata: [
        { label: 'Nama Barang', value: resolvedName, emphasis: true },
        { label: 'QTY Masuk', value: `${parsedQty.toLocaleString('id-ID')} pcs`, emphasis: true },
        { label: 'Kolom Tujuan', value: allocationTargetLabel },
        {
          label: 'Mode Jika Ada',
          value: quickQtyMode === 'add' ? 'Tambah (+QTY)' : 'Timpa (=QTY)',
        },
        ...(barcode || plu ? [{ label: 'Barcode / PLU', value: [barcode, plu].filter(Boolean).join(' · ') }] : []),
      ],
      items: [
        {
          skuLabel: resolvedName,
          codeLabel: [barcode, plu].filter(Boolean).join(' · ') || undefined,
          qtyLabel: `${parsedQty.toLocaleString('id-ID')} pcs`,
          extraLabel: quickMatchedItem ? `Update (Sisa saat ini ${quickMatchedItem.sisa})` : 'Barang Baru',
        },
      ],
      onConfirm: () => {
        const { addedCount, updatedCount } = onCommitStructuredImport(
          mappedItems,
          mappedDateConfig,
          'merge',
          quickQtyMode
        );

        const actionText =
          addedCount > 0
            ? `Barang baru "${resolvedName}" (QTY ${parsedQty}) ditambahkan ke ${allocationTargetLabel}.`
            : `Barang "${resolvedName}" diperbarui pada ${allocationTargetLabel} (${quickQtyMode === 'add' ? `+${parsedQty}` : `set ${parsedQty}`} QTY).`;

        const codeLabel = [barcode, plu].filter(Boolean).join(' / ');
        setSuccessMsg(actionText);
        setHistory((prev) => [
          {
            id: `hist-${Date.now()}`,
            fileName: codeLabel ? `${codeLabel} · ${resolvedName}` : resolvedName,
            sheetName: 'Input Ringkas',
            mode: `${allocationTargetLabel} · ${
              updatedCount > 0 ? (quickQtyMode === 'add' ? '+QTY' : 'Set QTY') : 'Baru'
            }`,
            summary: `QTY ${parsedQty}`,
            timestamp: new Date().toISOString(),
          },
          ...prev,
        ]);

        setQuickBarcode('');
        setQuickPlu('');
        setQuickName('');
        setQuickQty('');
        setReviewPayload(null);
        quickCodeInputRef.current?.focus();
      },
    });
  };

  const handleCommitBulkPaste = () => {
    if (bulkParsedItems.length === 0) return;
    setErrorMsg(null);
    const { mappedItems, mappedDateConfig } = mapSimpleItemsToAllocation(
      bulkParsedItems,
      dateConfig
    );
    const totalQty = bulkParsedItems.reduce((s, it) => s + (Number(it.alokasiDcAwal) || 0), 0);

    setReviewPayload({
      title: 'Peninjauan Tempel Banyak Barang',
      question: 'Apakah sudah benar?',
      subtitle:
        bulkStrategy === 'replace'
          ? `Seluruh data Dashboard lama akan diganti dengan ${bulkParsedItems.length} barang ini (${allocationTargetLabel}).`
          : `Daftar hasil tempel akan disimpan ke ${allocationTargetLabel} pada Dashboard.`,
      confirmTone: 'blue',
      confirmLabel: 'Ya, Sudah Benar & Simpan',
      warnings:
        bulkStrategy === 'replace'
          ? ['Mode Ganti Semua aktif: seluruh data lama di Dashboard akan dihapus dan diganti daftar ini.']
          : items.length > 0
          ? [`Mode Gabungkan aktif: ${items.length} data lama di Dashboard akan tetap ada.`]
          : [],
      metadata: [
        { label: 'Kolom Tujuan', value: allocationTargetLabel },
        { label: 'Metode', value: bulkStrategy === 'replace' ? 'Ganti Semua' : 'Gabungkan' },
        ...(bulkStrategy === 'merge'
          ? [{ label: 'Mode Jika Ada', value: quickQtyMode === 'add' ? 'Tambah (+QTY)' : 'Timpa (=QTY)' }]
          : []),
        { label: 'Jumlah Baris', value: `${bulkParsedItems.length} barang`, emphasis: true },
        { label: 'Total QTY', value: `${totalQty.toLocaleString('id-ID')} pcs`, emphasis: true },
      ],
      items: bulkParsedItems.map((it) => {
        const existing = findExistingMatch(it);
        return {
          skuLabel: it.namaBarang,
          codeLabel: [it.barcode, it.plu].filter(Boolean).join(' · ') || undefined,
          qtyLabel: `${it.alokasiDcAwal.toLocaleString('id-ID')} pcs`,
          extraLabel:
            bulkStrategy === 'replace'
              ? 'Ganti Semua'
              : existing
              ? `Update (Sisa ${existing.sisa})`
              : 'Barang Baru',
        };
      }),
      onConfirm: () => {
        const executeBulkCommit = () => {
          const { addedCount, updatedCount } = onCommitStructuredImport(
            mappedItems,
            mappedDateConfig,
            bulkStrategy,
            quickQtyMode
          );
          const summary =
            bulkStrategy === 'replace'
              ? `Mengganti seluruh data Dashboard dengan ${addedCount} barang ke ${allocationTargetLabel}.`
              : `${addedCount} barang baru ditambahkan, ${updatedCount} barang diperbarui ke ${allocationTargetLabel}.`;
          setSuccessMsg(`Berhasil menyimpan ${bulkParsedItems.length} baris dari daftar tempel: ${summary}`);
          setHistory((prev) => [
            {
              id: `hist-${Date.now()}`,
              fileName: `Tempel Daftar (${bulkParsedItems.length} baris)`,
              sheetName: 'Input Ringkas',
              mode:
                bulkStrategy === 'replace'
                  ? `Ganti Semua · ${allocationTargetLabel}`
                  : `${allocationTargetLabel} · ${quickQtyMode === 'add' ? '+QTY' : 'Set QTY'}`,
              summary,
              timestamp: new Date().toISOString(),
            },
            ...prev,
          ]);
          setBulkPasteText('');
          setReviewPayload(null);
        };

        if (bulkStrategy === 'replace' && requestAuthority) {
          setReviewPayload(null);
          requestAuthority('Ganti seluruh data Dashboard dengan daftar tempel', executeBulkCommit);
        } else {
          executeBulkCommit();
        }
      },
    });
  };

  const handleAiCleanFromFile = async () => {
    if (!activeSheet) return;
    const nonEmptyRows = activeSheet.rows.filter((row) =>
      row.some((c) => c.trim().length > 0)
    );

    if (nonEmptyRows.length === 0) {
      setErrorMsg('Sheet terpilih kosong dan tidak memiliki baris data untuk dianalisis AI.');
      return;
    }

    const CHUNK_SIZE = 30;
    const firstRow = nonEmptyRows[0] || [];
    const firstRowUpper = firstRow.map((c) => c.trim().toUpperCase()).join(' ');
    const looksLikeHeader =
      /(BARCODE|PLU|NAMA|KODE|SKU|QTY|JUMLAH|STOK|STOCK|ITEM|PRODUK|DC AWAL)/.test(firstRowUpper);
    const headerHint = looksLikeHeader ? firstRow.join(' | ') : '';
    const dataRows = looksLikeHeader && nonEmptyRows.length > 1 ? nonEmptyRows.slice(1) : nonEmptyRows;
    const totalChunks = Math.ceil(dataRows.length / CHUNK_SIZE);

    setIsAiProcessing(true);
    setAiProgressText(null);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const catalogSnapshot = computedItems.map((i) => ({
        id: i.id,
        barcode: i.barcode,
        plu: i.plu,
        namaBarang: i.namaBarang,
        sisa: i.sisa,
        totalItem: i.totalItem,
      }));
      const allExtracted: Array<Omit<AiParsedEntry, 'id' | 'selected'>> = [];

      for (let i = 0; i < dataRows.length; i += CHUNK_SIZE) {
        const chunkIdx = Math.floor(i / CHUNK_SIZE) + 1;
        const chunkRows = dataRows.slice(i, i + CHUNK_SIZE);
        setAiProgressText(
          `Merapikan AI bagian ${chunkIdx}/${totalChunks} (${Math.min(
            i + chunkRows.length,
            dataRows.length
          )}/${dataRows.length} baris)...`
        );
        const csvSnippet = headerHint
          ? [headerHint, ...chunkRows.map((row) => row.join(' | '))].join('\n')
          : chunkRows.map((row) => row.join(' | ')).join('\n');

        const res = await fetch('/api/ai/parse-stock', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            rawText: `File: ${loadedFileName} (Sheet: ${activeSheet.name}, Bagian ${chunkIdx}/${totalChunks})\n${csvSnippet}`,
            mode: aiMode,
            dateConfig,
            existingCatalog: catalogSnapshot,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(
            data.error || `Gagal merapikan bagian ${chunkIdx}/${totalChunks} dengan AI.`
          );
        }

        const chunkEntries: Array<Omit<AiParsedEntry, 'id' | 'selected'>> = Array.isArray(
          data.entries
        )
          ? data.entries
          : [];
        allExtracted.push(...chunkEntries);
      }

      if (allExtracted.length === 0) {
        setErrorMsg('AI tidak menemukan entri barang dan jumlah qty yang valid dari file ini.');
        return;
      }

      setAiSummary(
        `AI mengekstrak ${allExtracted.length} baris dari ${dataRows.length} baris file (${totalChunks} bagian).`
      );
      const sortedAi = [...allExtracted].sort((a, b) =>
        (a.namaBarang || '')
          .trim()
          .localeCompare((b.namaBarang || '').trim(), 'id-ID', {
            sensitivity: 'base',
            numeric: true,
          })
      );
      setAiEntries(
        sortedAi.map((item, idx) => ({
          ...item,
          id: `ai-csv-${Date.now()}-${idx}`,
          selected: true,
        }))
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Terjadi kesalahan saat analisis AI.');
    } finally {
      setIsAiProcessing(false);
      setAiProgressText(null);
    }
  };

  const selectedAiEntries = useMemo(() => aiEntries.filter((e) => e.selected), [aiEntries]);

  const handleCommitAiEntries = () => {
    if (selectedAiEntries.length === 0) return;
    const totalQty = selectedAiEntries.reduce((s, e) => s + (Number(e.qty) || 0), 0);
    setReviewPayload({
      title: 'Peninjauan Hasil Pencocokan File',
      question: 'Apakah sudah benar?',
      subtitle: 'Pastikan seluruh baris hasil ekstraksi di bawah sudah sesuai sebelum diterapkan ke Dashboard.',
      confirmTone: 'slate',
      confirmLabel: 'Ya, Sudah Benar & Terapkan',
      warnings: selectedAiEntries.filter((e) => e.warning).map((e) => `${e.namaBarang}: ${e.warning}`),
      metadata: [
        { label: 'Nama File', value: `${loadedFileName || 'File'} (${selectedSheetName || 'Sheet1'})` },
        { label: 'Entri Dipilih', value: `${selectedAiEntries.length} baris`, emphasis: true },
        { label: 'Total Qty', value: `${totalQty.toLocaleString('id-ID')} pcs`, emphasis: true },
      ],
      items: selectedAiEntries.map((e) => ({
        skuLabel: e.namaBarang,
        codeLabel: [e.barcode, e.plu].filter(Boolean).join(' · ') || undefined,
        qtyLabel: `${e.qty.toLocaleString('id-ID')} pcs`,
        extraLabel: `${ACTION_LABELS[e.actionType]}${e.dateSlot ? ` (${e.dateSlot})` : ''}`,
        isWarning: Boolean(e.warning),
      })),
      onConfirm: () => {
        onApplyAiEntries(selectedAiEntries);
        const summary = `${selectedAiEntries.length} transaksi stok diterapkan via pencocokan AI.`;
        setSuccessMsg(`Berhasil memproses "${loadedFileName}": ${summary}`);
        setHistory((prev) => [
          {
            id: `hist-${Date.now()}`,
            fileName: loadedFileName || 'File Spreadsheet',
            sheetName: selectedSheetName || 'Sheet1',
            mode: 'AI Rapikan',
            summary,
            timestamp: new Date().toISOString(),
          },
          ...prev,
        ]);
        setAiEntries([]);
        setAiSummary(null);
        setLoadedFileName(null);
        setSheets([]);
        setPreviewItems([]);
        setPreviewDateConfig(null);
        setReviewPayload(null);
      },
    });
  };

  const handleLoadBundledTemplate = async () => {
    setErrorMsg(null);
    await onResetToTemplate();
    setSuccessMsg('Template asli TEMPLATE_KARTU_STOCK berhasil dimuat ulang ke Dashboard.');
  };

  return (
    <div className="space-y-6">
      {/* Main Input Container */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Barang Masuk</h2>
            <p className="text-sm text-slate-600 mt-0.5">
              Cukup gunakan 4 kolom ringkas:{' '}
              <span className="font-medium text-slate-900">Barcode</span>,{' '}
              <span className="font-medium text-slate-900">PLU</span>,{' '}
              <span className="font-medium text-slate-900">Nama Barang</span>, dan{' '}
              <span className="font-medium text-slate-900">QTY</span> — lewat file CSV/Excel atau
              input cepat langsung.
            </p>
          </div>

          {/* Interactive Mode Switcher */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0 self-start lg:self-auto">
            <button
              type="button"
              onClick={() => {
                setInputMode('file');
                setErrorMsg(null);
              }}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                inputMode === 'file'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Unggah File CSV/Excel
            </button>
            <button
              type="button"
              onClick={() => {
                setInputMode('quick');
                setErrorMsg(null);
              }}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                inputMode === 'quick'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Input Barang Cepat (4 Kolom)
            </button>
          </div>
        </div>

        {/* Sumber Barang Masuk Selector (Alokasi DC Awal / DC Tambahan / IBT + Tanggal) */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <span className="text-xs font-semibold text-slate-700 whitespace-nowrap">
              Sumber Barang Masuk:
            </span>
            <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg">
              {ALLOCATION_SOURCE_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setAllocationSource(opt.key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    allocationSource === opt.key
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {allocationSource !== 'DC_AWAL' ? (
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto min-w-0">
                <label className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 whitespace-nowrap">
                  <Calendar className="w-3.5 h-3.5 text-slate-500" />
                  Tanggal Masuk:
                </label>
                <input
                  type="date"
                  value={allocationDateIso}
                  onChange={(e) => {
                    if (e.target.value) setAllocationDateIso(e.target.value);
                  }}
                  className="w-full sm:w-auto min-w-0 px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
                <span className="text-xs text-slate-600">
                  → Kolom{' '}
                  <strong className="font-mono text-slate-900">
                    {allocationSource === 'DC_TAMBAHAN' ? 'DC Tambahan' : 'IBT'} {allocationDateSlot}
                  </strong>
                </span>
              </div>
            ) : (
              <span className="text-xs text-slate-600">
                Masuk ke kolom{' '}
                <strong className="text-slate-900">
                  Alokasi DC Awal ({dateConfig.dcAwalDate})
                </strong>{' '}
                di Dashboard
              </span>
            )}
          </div>
        </div>

        {/* MODE 1: File Upload (4-column simple CSV/Excel or Full Template) */}
        {inputMode === 'file' && (
          <div className="space-y-5">
            {/* Template Download Row */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200">
              <div className="text-xs text-slate-500">
                Format CSV ringkas:{' '}
                <span className="font-mono text-slate-700">BARCODE, PLU, NAMA BARANG, QTY</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => exportSimpleTemplateCsv(items, dateConfig)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Template Ringkas .csv
                </button>
                <button
                  type="button"
                  onClick={() => exportSimpleTemplateExcel(items, dateConfig)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Template Ringkas .xlsx
                </button>
                <button
                  type="button"
                  onClick={() => exportStockToExcel(items, dateConfig)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Template Penuh .xlsx
                </button>
                <button
                  type="button"
                  onClick={handleLoadBundledTemplate}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Template Asli
                </button>
              </div>
            </div>

            {/* Drag & Drop Upload Zone */}
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              onChange={handleFileInputChange}
              className="hidden"
            />

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors ${
                isDragging
                  ? 'border-blue-600 bg-blue-50/50'
                  : 'border-slate-300 bg-slate-50/60 hover:bg-slate-100/70 hover:border-slate-400'
              }`}
            >
              <Upload className="w-8 h-8 text-slate-400 mx-auto" />
              <div className="mt-3 text-sm font-semibold text-slate-900">
                {loadedFileName
                  ? `File aktif: ${loadedFileName} (klik untuk ganti file)`
                  : 'Seret & lepas file CSV atau Excel di sini, atau klik untuk memilih file'}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Otomatis membaca CSV/Excel ringkas 4 kolom (Barcode, PLU, Nama Barang, QTY — dengan
                atau tanpa header) maupun format lengkap TEMPLATE_KARTU_STOCK
              </p>
            </div>

            {/* Sheet Selector & Import Options when file is loaded */}
            {loadedFileName && activeSheet && (
              <div className="pt-4 border-t border-slate-200 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-4">
                  {sheets.length > 1 && (
                    <div className="flex items-center gap-2">
                      <label className="text-xs font-medium text-slate-700 whitespace-nowrap">
                        Pilih Tab Sheet:
                      </label>
                      <select
                        value={selectedSheetName}
                        onChange={(e) => handleSheetChange(e.target.value)}
                        className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                      >
                        {sheets.map((s) => (
                          <option key={s.name} value={s.name}>
                            {s.name} ({s.rows.length} baris)
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-slate-700 whitespace-nowrap">
                      Metode:
                    </span>
                    <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setImportStrategy('merge')}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          importStrategy === 'merge'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Gabungkan
                      </button>
                      <button
                        type="button"
                        onClick={() => setImportStrategy('replace')}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          importStrategy === 'replace'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Ganti Semua
                      </button>
                    </div>
                  </div>
                  {items.length > 0 && (
                    <span className="text-[11px] text-slate-500">
                      {importStrategy === 'replace'
                        ? `${items.length} data lama di Dashboard akan diganti seluruhnya.`
                        : `${items.length} data lama di Dashboard tetap disimpan dan digabung.`}
                    </span>
                  )}

                  {detectedFormat === 'simple' && importStrategy === 'merge' && (
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-slate-700 whitespace-nowrap">
                        Jika kode sudah ada:
                      </span>
                      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                        <button
                          type="button"
                          onClick={() => setSimpleQtyMode('add')}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                            simpleQtyMode === 'add'
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Tambah (+QTY)
                        </button>
                        <button
                          type="button"
                          onClick={() => setSimpleQtyMode('set')}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                            simpleQtyMode === 'set'
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Timpa (=QTY)
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Optional AI Smart Normalization for Non-Standard CSV/Excel */}
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={aiMode}
                    onChange={(e) =>
                      setAiMode(e.target.value as 'auto' | 'inbound' | 'outbound' | 'opname')
                    }
                    aria-label="Mode pencocokan AI"
                    className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  >
                    <option value="auto">AI: Deteksi Otomatis</option>
                    <option value="inbound">AI: Fokus Barang Masuk</option>
                    <option value="outbound">AI: Fokus Barang Keluar</option>
                    <option value="opname">AI: Fokus Opname Fisik</option>
                  </select>
                  <button
                    type="button"
                    disabled={isAiProcessing}
                    onClick={handleAiCleanFromFile}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-50 transition-colors whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {isAiProcessing ? aiProgressText || 'Merapikan dengan AI...' : 'Rapikan via AI'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* MODE 2: Quick 3-Column Manual Input & Bulk Copy-Paste */}
        {inputMode === 'quick' && (
          <div className="space-y-6 pt-4 border-t border-slate-200">
            {/* Single-item 3-column rapid entry */}
            <form onSubmit={handleQuickSingleSubmit} className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">Tambah / Update 1 Barang</h3>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500 whitespace-nowrap">
                    Jika kode sudah ada:
                  </span>
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setQuickQtyMode('add')}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        quickQtyMode === 'add'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Tambah (+QTY)
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuickQtyMode('set')}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        quickQtyMode === 'set'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Timpa (=QTY)
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Barcode</label>
                  <input
                    ref={quickCodeInputRef}
                    type="text"
                    value={quickBarcode}
                    onChange={(e) => {
                      const val = e.target.value;
                      setQuickBarcode(val);
                      const found = computedItems.find((c) => c.barcode && c.barcode === val.trim());
                      if (found) {
                        if (!quickPlu.trim() && found.plu) setQuickPlu(found.plu);
                        if (!quickName.trim()) setQuickName(found.namaBarang);
                      }
                    }}
                    placeholder="8801108000341"
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">PLU</label>
                  <input
                    type="text"
                    value={quickPlu}
                    onChange={(e) => {
                      const val = e.target.value;
                      setQuickPlu(val);
                      const found = computedItems.find((c) => c.plu && c.plu === val.trim());
                      if (found) {
                        if (!quickBarcode.trim() && found.barcode) setQuickBarcode(found.barcode);
                        if (!quickName.trim()) setQuickName(found.namaBarang);
                      }
                    }}
                    placeholder="3118003"
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div className="md:col-span-4">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nama Barang
                  </label>
                  <input
                    type="text"
                    value={quickName}
                    onChange={(e) => setQuickName(e.target.value)}
                    placeholder="Mis. AVEENO BABY LOTION 227G"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div className="md:col-span-1">
                  <label className="block text-xs font-medium text-slate-700 mb-1">QTY</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={quickQty}
                    onChange={(e) => setQuickQty(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div className="md:col-span-2">
                  <button
                    type="submit"
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
                    Tinjau
                  </button>
                </div>
              </div>

              {quickMatchedItem && (
                <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-semibold">Ditemukan di Dashboard:</span>
                  <span>{quickMatchedItem.namaBarang}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    DC: {quickMatchedItem.totalAlokasiDc} · IBT: {quickMatchedItem.totalAlokasiIbt} ·
                    Sisa: {quickMatchedItem.sisa}
                  </span>
                </div>
              )}
            </form>

            {/* Bulk Copy-Paste 4-Column Area */}
            <div className="pt-5 border-t border-slate-200 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                    <ClipboardList className="w-4 h-4 text-slate-500" />
                    Tempel Banyak Barang Sekaligus (Copy-Paste)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Tempel langsung dari Excel atau catatan dengan format{' '}
                    <span className="font-mono text-slate-700">
                      Barcode, PLU, Nama Barang, QTY
                    </span>{' '}
                    (satu barang per baris).
                  </p>
                </div>
                <button
                  type="button"
                  disabled={bulkParsedItems.length === 0}
                  onClick={handleCommitBulkPaste}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  <Check className="w-4 h-4" />
                  Tinjau {bulkParsedItems.length > 0 ? `${bulkParsedItems.length} Barang` : 'Daftar'} ke{' '}
                  {allocationSource === 'DC_AWAL'
                    ? 'DC Awal'
                    : allocationSource === 'DC_TAMBAHAN'
                    ? `DC Tambahan (${allocationDateSlot})`
                    : `IBT (${allocationDateSlot})`}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-xs font-medium text-slate-700 whitespace-nowrap">Metode:</span>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setBulkStrategy('merge')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      bulkStrategy === 'merge'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Gabungkan
                  </button>
                  <button
                    type="button"
                    onClick={() => setBulkStrategy('replace')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      bulkStrategy === 'replace'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Ganti Semua
                  </button>
                </div>
                {items.length > 0 && (
                  <span className="text-[11px] text-slate-500">
                    {bulkStrategy === 'replace'
                      ? `${items.length} data lama di Dashboard akan diganti seluruhnya.`
                      : `${items.length} data lama di Dashboard tetap disimpan.`}
                  </span>
                )}
              </div>

              <textarea
                rows={4}
                value={bulkPasteText}
                onChange={(e) => setBulkPasteText(e.target.value)}
                placeholder={`8801108000341, 3118003, AVEENO BABY 2IN1 FOAM WASH 400ML, 15\n8801108000342, 3118004, AVEENO BABY LOTION 227G, 20`}
                className="w-full px-3.5 py-2.5 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600"
              />

              {bulkParsedItems.length > 0 && (
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                        <th className="py-2 px-3 min-w-[130px]">Barcode</th>
                        <th className="py-2 px-3 min-w-[95px]">PLU</th>
                        <th className="py-2 px-3 min-w-[220px]">Nama Barang</th>
                        <th className="py-2 px-3 text-right min-w-[80px]">QTY</th>
                        <th className="py-2 px-3 min-w-[140px]">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {bulkParsedItems.map((it) => {
                        const existing = findExistingMatch(it);
                        return (
                          <tr key={it.id}>
                            <td className="py-2 px-3 font-mono text-slate-700">
                              {it.barcode || '—'}
                            </td>
                            <td className="py-2 px-3 font-mono text-slate-700">
                              {it.plu || '—'}
                            </td>
                            <td className="py-2 px-3 font-medium text-slate-900">
                              {it.namaBarang}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                              {it.alokasiDcAwal}
                            </td>
                            <td className="py-2 px-3 text-slate-600">
                              {existing ? (
                                <span className="text-emerald-700 font-medium">
                                  Update (Sisa: {existing.sisa})
                                </span>
                              ) : (
                                <span className="text-blue-700 font-medium">Barang Baru</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Error & Success Banners */}
      {errorMsg && (
        <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg(null)} className="text-red-500">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-emerald-900">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={onNavigateToSheet}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-emerald-900 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-100/50 transition-colors whitespace-nowrap shrink-0"
          >
            Lihat Dashboard
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* AI Verification Table (shown if user invoked AI cleaning on messy CSV/Excel) */}
      {aiEntries.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Hasil Pencocokan AI dari File CSV/Excel
              </h3>
              {aiSummary && <p className="text-sm text-slate-600 mt-0.5">{aiSummary}</p>}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setAiEntries([]);
                  setAiSummary(null);
                }}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Kembali ke Pratinjau File
              </button>
              <button
                type="button"
                disabled={selectedAiEntries.length === 0}
                onClick={handleCommitAiEntries}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                Tinjau {selectedAiEntries.length} Entri AI
              </button>
            </div>
          </div>

          <div className="overflow-x-auto stock-scroll">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2.5 px-3 w-10 text-center">Pilih</th>
                  <th className="py-2.5 px-3 min-w-[110px]">Status Match</th>
                  <th className="py-2.5 px-3 min-w-[230px]">Barang / Kode</th>
                  <th className="py-2.5 px-3 min-w-[130px]">Kolom Tujuan</th>
                  <th className="py-2.5 px-3 min-w-[105px] whitespace-nowrap">Tanggal</th>
                  <th className="py-2.5 px-3 min-w-[84px] text-right">Qty</th>
                  <th className="py-2.5 px-3 min-w-[190px]">Catatan & Peringatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {aiEntries.map((entry) => {
                  const matched = entry.matchedItemId ? catalogMap[entry.matchedItemId] : undefined;
                  return (
                    <tr key={entry.id} className={!entry.selected ? 'opacity-50' : ''}>
                      <td className="py-2.5 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={entry.selected}
                          onChange={(e) =>
                            setAiEntries((prev) =>
                              prev.map((x) =>
                                x.id === entry.id ? { ...x, selected: e.target.checked } : x
                              )
                            )
                          }
                          className="w-4 h-4 rounded border-slate-300 text-blue-700"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`font-semibold ${
                            entry.isNewItem ? 'text-blue-700' : 'text-emerald-700'
                          }`}
                        >
                          {entry.isNewItem ? 'SKU Baru' : 'Cocok Katalog'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900">{entry.namaBarang}</div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {entry.barcode || '—'} · PLU {entry.plu || '—'}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <select
                          value={entry.actionType}
                          onChange={(e) =>
                            setAiEntries((prev) =>
                              prev.map((x) =>
                                x.id === entry.id
                                  ? { ...x, actionType: e.target.value as StockActionType }
                                  : x
                              )
                            )
                          }
                          className="w-full px-2 py-1 text-xs bg-white border border-slate-200 rounded"
                        >
                          {(Object.keys(ACTION_LABELS) as StockActionType[]).map((k) => (
                            <option key={k} value={k}>
                              {ACTION_LABELS[k]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700">
                        {entry.dateSlot || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <input
                          type="number"
                          min={0}
                          value={entry.qty}
                          onChange={(e) =>
                            setAiEntries((prev) =>
                              prev.map((x) =>
                                x.id === entry.id
                                  ? { ...x, qty: Math.max(0, Math.round(Number(e.target.value) || 0)) }
                                  : x
                              )
                            )
                          }
                          className="w-20 px-2 py-1 text-right font-mono tabular-nums font-semibold bg-white border border-slate-200 rounded"
                        />
                        {matched && (
                          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                            Sisa: {matched.sisa}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        {entry.note && <div className="text-slate-700">{entry.note}</div>}
                        {entry.warning && (
                          <div className="text-red-700 font-medium mt-0.5">{entry.warning}</div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Structured CSV / Excel Preview Table */}
      {inputMode === 'file' && loadedFileName && aiEntries.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Pratinjau Data File ({selectedPreviewItems.length} dari {previewItems.length} baris
                dipilih)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {loadedFileName} · Sheet &ldquo;{selectedSheetName}&rdquo; ·{' '}
                {detectedFormat === 'simple'
                  ? 'Format Ringkas (Barcode, PLU, Nama Barang, QTY)'
                  : 'Format Lengkap TEMPLATE_KARTU_STOCK'}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setLoadedFileName(null);
                  setSheets([]);
                  setPreviewItems([]);
                  setPreviewDateConfig(null);
                }}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={selectedPreviewItems.length === 0}
                onClick={handleCommitStructured}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <Check className="w-4 h-4" />
                {importStrategy === 'replace'
                  ? `Tinjau & Ganti Dashboard (${selectedPreviewItems.length} Barang)`
                  : detectedFormat === 'simple'
                  ? `Tinjau & Simpan ke ${allocationTargetLabel} (${selectedPreviewItems.length} Barang)`
                  : `Tinjau & Simpan ke Dashboard (${selectedPreviewItems.length} Barang)`}
              </button>
            </div>
          </div>

          {previewItems.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <AlertTriangle className="w-7 h-7 text-amber-500 mx-auto" />
              <div className="text-sm font-medium text-slate-800">
                Kolom data (Barcode / PLU / Nama Barang / QTY) belum terdeteksi
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                File ini kemungkinan menggunakan susunan kolom bebas. Klik tombol{' '}
                <strong>Rapikan via AI</strong> di atas agar AI mengekstrak seluruh barang dan qty
                secara otomatis.
              </p>
            </div>
          ) : detectedFormat === 'simple' ? (
            /* Streamlined 4-Column Editable Preview Table (Barcode, PLU, Nama Barang, QTY) */
            <div className="overflow-x-auto stock-scroll">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2.5 px-3 w-10 text-center">Pilih</th>
                    <th className="py-2.5 px-3 min-w-[140px]">Barcode</th>
                    <th className="py-2.5 px-3 min-w-[100px]">PLU</th>
                    <th className="py-2.5 px-3 min-w-[240px]">Nama Barang</th>
                    <th className="py-2.5 px-3 text-right min-w-[96px]">QTY</th>
                    <th className="py-2.5 px-3 min-w-[150px]">Status</th>
                    <th className="py-2.5 px-3 w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {previewItems.map((it) => {
                    const checked = selectedRowIds[it.id] !== false;
                    const existing = findExistingMatch(it);
                    return (
                      <tr key={it.id} className={!checked ? 'opacity-50 bg-slate-50/50' : ''}>
                        <td className="py-2 px-3 text-center">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setSelectedRowIds((prev) => ({
                                ...prev,
                                [it.id]: e.target.checked,
                              }))
                            }
                            className="w-4 h-4 rounded border-slate-300 text-blue-700"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={it.barcode}
                            onChange={(e) =>
                              handleUpdatePreviewItem(it.id, { barcode: e.target.value })
                            }
                            placeholder="Barcode"
                            className="w-full px-2 py-1 font-mono bg-transparent border border-transparent hover:border-slate-200 focus:border-blue-600 focus:bg-white rounded"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={it.plu}
                            onChange={(e) => handleUpdatePreviewItem(it.id, { plu: e.target.value })}
                            placeholder="PLU"
                            className="w-full px-2 py-1 font-mono bg-transparent border border-transparent hover:border-slate-200 focus:border-blue-600 focus:bg-white rounded"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={it.namaBarang}
                            onChange={(e) =>
                              handleUpdatePreviewItem(it.id, { namaBarang: e.target.value })
                            }
                            className="w-full px-2 py-1 font-medium text-slate-900 bg-transparent border border-transparent hover:border-slate-200 focus:border-blue-600 focus:bg-white rounded"
                          />
                        </td>
                        <td className="py-2 px-3 text-right">
                          <input
                            type="number"
                            min={0}
                            value={it.alokasiDcAwal}
                            onChange={(e) =>
                              handleUpdatePreviewItem(it.id, {
                                alokasiDcAwal: Math.max(0, Math.round(Number(e.target.value) || 0)),
                              })
                            }
                            className="w-24 px-2 py-1 text-right font-mono tabular-nums font-semibold bg-transparent border border-transparent hover:border-slate-200 focus:border-blue-600 focus:bg-white rounded"
                          />
                        </td>
                        <td className="py-2 px-3">
                          {existing ? (
                            <span className="text-emerald-700 font-medium">
                              Cocok Katalog · Sisa {existing.sisa}
                            </span>
                          ) : (
                            <span className="text-blue-700 font-medium">Barang Baru</span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemovePreviewItem(it.id)}
                            className="text-slate-400 hover:text-red-600 p-1"
                            aria-label="Hapus baris"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            /* Full TEMPLATE_KARTU_STOCK Preview Table */
            <div className="overflow-x-auto stock-scroll">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2.5 px-3 w-10 text-center">Pilih</th>
                    <th className="py-2.5 px-3 min-w-[130px]">Barcode</th>
                    <th className="py-2.5 px-3 min-w-[90px]">PLU</th>
                    <th className="py-2.5 px-3 min-w-[240px]">Nama Barang</th>
                    <th className="py-2.5 px-3 text-right min-w-[84px]">DC Awal</th>
                    <th className="py-2.5 px-3 text-right min-w-[84px]">Total Item</th>
                    <th className="py-2.5 px-3 text-right min-w-[74px]">Out</th>
                    <th className="py-2.5 px-3 text-right min-w-[74px]">Sisa</th>
                    <th className="py-2.5 px-3 text-right min-w-[74px]">Fisik</th>
                    <th className="py-2.5 px-3 text-right min-w-[74px]">SOH</th>
                    <th className="py-2.5 px-3 text-right min-w-[78px]">Selisih</th>
                    <th className="py-2.5 px-3 w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {previewItems.map((it) => {
                    const comp = computeStockItem(it, previewDateConfig || dateConfig);
                    const checked = selectedRowIds[it.id] !== false;
                    return (
                      <tr key={it.id} className={!checked ? 'opacity-50 bg-slate-50/50' : ''}>
                        <td className="py-2 px-3 text-center">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setSelectedRowIds((prev) => ({
                                ...prev,
                                [it.id]: e.target.checked,
                              }))
                            }
                            className="w-4 h-4 rounded border-slate-300 text-blue-700"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={it.barcode}
                            onChange={(e) =>
                              handleUpdatePreviewItem(it.id, { barcode: e.target.value })
                            }
                            className="w-full px-2 py-1 font-mono bg-transparent border border-transparent hover:border-slate-200 focus:border-blue-600 focus:bg-white rounded"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={it.plu}
                            onChange={(e) => handleUpdatePreviewItem(it.id, { plu: e.target.value })}
                            className="w-full px-2 py-1 font-mono bg-transparent border border-transparent hover:border-slate-200 focus:border-blue-600 focus:bg-white rounded"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={it.namaBarang}
                            onChange={(e) =>
                              handleUpdatePreviewItem(it.id, { namaBarang: e.target.value })
                            }
                            className="w-full px-2 py-1 font-medium text-slate-900 bg-transparent border border-transparent hover:border-slate-200 focus:border-blue-600 focus:bg-white rounded"
                          />
                        </td>
                        <td className="py-2 px-3 text-right">
                          <input
                            type="number"
                            min={0}
                            value={it.alokasiDcAwal}
                            onChange={(e) =>
                              handleUpdatePreviewItem(it.id, {
                                alokasiDcAwal: Math.max(0, Math.round(Number(e.target.value) || 0)),
                              })
                            }
                            className="w-20 px-2 py-1 text-right font-mono tabular-nums bg-transparent border border-transparent hover:border-slate-200 focus:border-blue-600 focus:bg-white rounded"
                          />
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {comp.totalItem}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-amber-800">
                          {comp.totalOut}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-emerald-800">
                          {comp.sisa}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                          {comp.latestFisik ?? '—'}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                          {comp.computedSoh}
                        </td>
                        <td
                          className={`py-2 px-3 text-right font-mono tabular-nums font-semibold ${
                            comp.selisih < 0
                              ? 'text-red-600'
                              : comp.selisih > 0
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          {comp.selisih > 0 ? `+${comp.selisih}` : comp.selisih}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemovePreviewItem(it.id)}
                            className="text-slate-400 hover:text-red-600 p-1"
                            aria-label="Hapus baris"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Import History */}
      {history.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Riwayat Input Sesi Ini</h3>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {history.length} aktivitas
            </span>
          </div>
          <div className="divide-y divide-slate-200 text-xs">
            {history.map((h) => (
              <div
                key={h.id}
                className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="space-y-0.5">
                  <div className="font-medium text-slate-900">
                    {h.fileName}{' '}
                    <span className="text-slate-400 font-normal">· {h.sheetName}</span>
                  </div>
                  <div className="text-slate-600">{h.summary}</div>
                </div>
                <div className="text-slate-500 font-mono tabular-nums whitespace-nowrap">
                  {h.mode} ·{' '}
                  {new Date(h.timestamp).toLocaleTimeString('id-ID', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <InputReviewModal review={reviewPayload} onClose={() => setReviewPayload(null)} />
    </div>
  );
};
