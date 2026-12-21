import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Upload,
  FileSpreadsheet,
  Download,
  ClipboardPaste,
  Table2,
  CheckCircle2,
  AlertCircle,
  Trash2,
  X,
  Shuffle,
} from 'lucide-react';
import type { ComputedStockItem, DateColumnsConfig } from '../types/stock';
import {
  exportSalesTemplateCsv,
  exportSalesTemplateExcel,
  formatIsoToSlot,
  parseBulkSalesFile,
  parseBulkSalesText,
  type ParsedBulkSaleRow,
} from '../utils/stockEngine';
import { InputReviewModal, type ReviewPayload } from './InputReviewModal';

interface BulkSalesInputCardProps {
  computedItems: ComputedStockItem[];
  dateConfig: DateColumnsConfig;
  onCommitBulkSales: (
    entries: Array<{
      itemId: string | null;
      barcode: string;
      plu: string;
      namaBarang: string;
      dateSlot: string;
      qty: number;
    }>,
    autoAddNewSkus: boolean
  ) => {
    savedCount: number;
    totalQty: number;
    createdSkuCount: number;
    skippedUnmatchedCount: number;
  };
  onSuccess: (message: string) => void;
}

type BulkMethod = 'upload' | 'paste' | 'grid';

export const BulkSalesInputCard: React.FC<BulkSalesInputCardProps> = ({
  computedItems,
  dateConfig,
  onCommitBulkSales,
  onSuccess,
}) => {
  const todayIso = new Date().toISOString().slice(0, 10);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [method, setMethod] = useState<BulkMethod>('upload');
  const [defaultDateSlot, setDefaultDateSlot] = useState<string>(
    dateConfig.outDates[0] || formatIsoToSlot(todayIso)
  );
  const [customDateIso, setCustomDateIso] = useState<string>(dateConfig.eventStartDate || todayIso);

  // Upload & Paste preview state
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sourceLabel, setSourceLabel] = useState<string>('');
  const [detectedFormat, setDetectedFormat] = useState<'by-date' | 'list'>('list');
  const [skippedZeroCount, setSkippedZeroCount] = useState<number>(0);
  const [previewRows, setPreviewRows] = useState<ParsedBulkSaleRow[]>([]);
  const [autoAddNewSkus, setAutoAddNewSkus] = useState<boolean>(true);

  // Paste state
  const [pasteText, setPasteText] = useState<string>('');

  // Quick Grid state
  const [gridSearch, setGridSearch] = useState<string>('');
  const [gridQtyMap, setGridQtyMap] = useState<Record<string, number>>({});
  const [reviewPayload, setReviewPayload] = useState<ReviewPayload | null>(null);

  useEffect(() => {
    if (
      defaultDateSlot !== '__custom__' &&
      !dateConfig.outDates.includes(defaultDateSlot) &&
      dateConfig.outDates[0]
    ) {
      setDefaultDateSlot(dateConfig.outDates[0]);
    }
  }, [dateConfig.outDates, defaultDateSlot]);

  const resolvedDefaultDate =
    defaultDateSlot === '__custom__'
      ? formatIsoToSlot(customDateIso || todayIso)
      : defaultDateSlot;

  const handleFilePicked = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    setIsParsing(true);
    try {
      const parsed = await parseBulkSalesFile(file, computedItems, resolvedDefaultDate);
      if (parsed.entries.length === 0) {
        setErrorMsg(
          parsed.skippedZeroCount > 0
            ? `File "${file.name}" terbaca, tetapi semua nilai QTY masih 0. Isi kolom QTY (> 0) terlebih dahulu.`
            : `Tidak ada baris penjualan yang terbaca dari "${file.name}". Pastikan format mengikuti template.`
        );
        setPreviewRows([]);
      } else {
        setPreviewRows(parsed.entries);
        setDetectedFormat(parsed.detectedFormat);
        setSkippedZeroCount(parsed.skippedZeroCount);
        setSourceLabel(`${file.name} (${parsed.sheetName})`);
      }
    } catch (err) {
      console.error(err);
      setErrorMsg('Gagal membaca file. Pastikan file berformat .xlsx, .xls, atau .csv yang valid.');
    } finally {
      setIsParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleParsePaste = () => {
    setErrorMsg(null);
    if (!pasteText.trim()) {
      setErrorMsg('Tempelkan minimal satu baris data penjualan terlebih dahulu.');
      return;
    }
    const parsed = parseBulkSalesText(pasteText, computedItems, resolvedDefaultDate);
    if (parsed.entries.length === 0) {
      setErrorMsg(
        'Tidak ada baris dengan QTY > 0 yang terbaca. Contoh format: Barcode, PLU, Nama Barang, QTY'
      );
      setPreviewRows([]);
      return;
    }
    setPreviewRows(parsed.entries);
    setDetectedFormat(parsed.detectedFormat);
    setSkippedZeroCount(parsed.skippedZeroCount);
    setSourceLabel('Data Tempel (Copy-Paste)');
  };

  const handleFillExamplePaste = () => {
    const sampleDate = resolvedDefaultDate;
    if (computedItems.length > 0) {
      const lines = computedItems.slice(0, 3).map((item, idx) => {
        return `${item.barcode}\t${item.plu}\t${item.namaBarang}\t${sampleDate}\t${(idx + 1) * 2}`;
      });
      setPasteText(`BARCODE\tPLU\tNAMA BARANG\tTANGGAL\tQTY\n${lines.join('\n')}`);
    } else {
      setPasteText(
        `BARCODE\tPLU\tNAMA BARANG\tTANGGAL\tQTY\n8801108000341\t3118003\tAVEENO BABY 2IN1 FOAM WASH & SHP 400ML\t${sampleDate}\t5`
      );
    }
    setErrorMsg(null);
  };

  const buildRandomSampleText = (delimiter: '\t' | ',' = '\t'): string => {
    const header = ['BARCODE', 'PLU', 'NAMA BARANG', 'TANGGAL', 'QTY'].join(delimiter);
    const candidateDates =
      dateConfig.outDates.length > 0 ? dateConfig.outDates : [resolvedDefaultDate];
    const fallbackCatalog = [
      {
        barcode: '8801108000341',
        plu: '3118003',
        namaBarang: 'AVEENO BABY 2IN1 FOAM WASH & SHP 400ML',
      },
      {
        barcode: '8999999051212',
        plu: '4120512',
        namaBarang: 'JOHNSONS BABY BATH MILK + RICE 500ML',
      },
      {
        barcode: '8992753102014',
        plu: '5201021',
        namaBarang: 'CETAPHIL GENTLE SKIN CLEANSER 500ML',
      },
      {
        barcode: '8993189270123',
        plu: '6189270',
        namaBarang: 'NIVEA SOFT MOISTURIZING CREAM 200ML',
      },
      {
        barcode: '8991002104456',
        plu: '7102104',
        namaBarang: 'WARDAH UV SHIELD SPF 50 SUNSCREEN 40ML',
      },
    ];
    const pool = computedItems.length > 0 ? [...computedItems] : fallbackCatalog;
    // Shuffle copy
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const rowCount = Math.min(pool.length, Math.max(5, Math.min(12, pool.length)));
    const rows: string[] = [];
    for (let i = 0; i < rowCount; i++) {
      const item = pool[i];
      const slot = candidateDates[Math.floor(Math.random() * candidateDates.length)];
      const qty = Math.floor(Math.random() * 14) + 1; // 1..14 pcs
      const safeName =
        delimiter === ',' && item.namaBarang.includes(',')
          ? `"${item.namaBarang.replace(/"/g, '""')}"`
          : item.namaBarang;
      rows.push([item.barcode || '', item.plu || '', safeName, slot, String(qty)].join(delimiter));
    }
    return `${header}\n${rows.join('\n')}`;
  };

  const handleGenerateRandomSample = () => {
    const sample = buildRandomSampleText('\t');
    setPasteText(sample);
    setErrorMsg(null);
    const parsed = parseBulkSalesText(sample, computedItems, resolvedDefaultDate);
    setPreviewRows(parsed.entries);
    setDetectedFormat(parsed.detectedFormat);
    setSkippedZeroCount(parsed.skippedZeroCount);
    setSourceLabel('Data Acak Uji (Belum Disimpan)');
  };

  const handleDownloadRandomCsv = () => {
    const csv = buildRandomSampleText(',');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `contoh-data-acak-penjualan-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const previewStats = useMemo(() => {
    const selected = previewRows.filter((r) => r.selected && r.qty > 0);
    const totalQty = selected.reduce((sum, r) => sum + r.qty, 0);
    const matchedCount = selected.filter((r) => r.matchedItemId !== null).length;
    const newSkuCount = selected.length - matchedCount;
    return {
      selectedCount: selected.length,
      totalQty,
      matchedCount,
      newSkuCount,
      allSelected: previewRows.length > 0 && previewRows.every((r) => r.selected),
    };
  }, [previewRows]);

  const handleToggleAllPreview = (checked: boolean) => {
    setPreviewRows((prev) => prev.map((r) => ({ ...r, selected: checked })));
  };

  const handleUpdatePreviewRow = (
    id: string,
    patch: Partial<Pick<ParsedBulkSaleRow, 'selected' | 'qty' | 'dateSlot' | 'matchedItemId'>>
  ) => {
    setPreviewRows((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        if ('matchedItemId' in patch) {
          const matched = patch.matchedItemId
            ? computedItems.find((i) => i.id === patch.matchedItemId)
            : undefined;
          return {
            ...row,
            matchedItemId: matched?.id || null,
            matchedName: matched?.namaBarang || null,
            barcode: matched ? matched.barcode : row.barcode,
            plu: matched ? matched.plu : row.plu,
            namaBarang: matched ? matched.namaBarang : row.namaBarang,
          };
        }
        return { ...row, ...patch };
      })
    );
  };

  const handleRemovePreviewRow = (id: string) => {
    setPreviewRows((prev) => prev.filter((r) => r.id !== id));
  };

  const handleCommitPreview = () => {
    const chosen = previewRows.filter((r) => r.selected && r.qty > 0);
    if (chosen.length === 0) return;
    const totalQty = chosen.reduce((s, r) => s + r.qty, 0);
    const newSkuCount = chosen.filter((r) => r.matchedItemId === null).length;

    setReviewPayload({
      title: 'Peninjauan Penjualan Massal / Template',
      question: 'Apakah sudah benar?',
      subtitle:
        'Semua penjualan terpilih akan memperbarui kolom SALES Dashboard dan otomatis menyaring ke Storage Booth sesuai katalog masing-masing Booth.',
      confirmTone: 'slate',
      confirmLabel: 'Ya, Sudah Benar & Simpan Penjualan',
      metadata: [
        { label: 'Sumber Data', value: sourceLabel || 'Template / Salinan Data' },
        { label: 'Jumlah Baris Terpilih', value: `${chosen.length} baris` },
        {
          label: 'Total Qty Terjual',
          value: `${totalQty.toLocaleString('id-ID')} pcs`,
          emphasis: true,
        },
        {
          label: 'SKU Baru',
          value:
            newSkuCount > 0
              ? autoAddNewSkus
                ? `${newSkuCount} SKU akan dibuat otomatis`
                : `${newSkuCount} SKU belum cocok akan dilewati`
              : 'Semua SKU cocok dengan Dashboard',
        },
      ],
      warnings:
        newSkuCount > 0 && !autoAddNewSkus
          ? [`${newSkuCount} baris dengan SKU belum cocok akan dilewati saat disimpan.`]
          : undefined,
      items: chosen.slice(0, 60).map((r) => ({
        skuLabel: r.namaBarang,
        codeLabel: [r.barcode, r.plu ? `PLU ${r.plu}` : ''].filter(Boolean).join(' · '),
        qtyLabel: `${r.qty.toLocaleString('id-ID')} pcs`,
        extraLabel: `${r.dateSlot || resolvedDefaultDate}${r.matchedItemId ? '' : ' (SKU Baru)'}`,
        isWarning: r.matchedItemId === null,
      })),
      onConfirm: () => {
        const result = onCommitBulkSales(
          chosen.map((r) => ({
            itemId: r.matchedItemId,
            barcode: r.barcode,
            plu: r.plu,
            namaBarang: r.namaBarang,
            dateSlot: r.dateSlot || resolvedDefaultDate,
            qty: r.qty,
          })),
          autoAddNewSkus
        );

        setReviewPayload(null);
        if (result.savedCount > 0) {
          const extraParts: string[] = [];
          if (result.createdSkuCount > 0) {
            extraParts.push(`${result.createdSkuCount} SKU baru ditambahkan ke Dashboard`);
          }
          if (result.skippedUnmatchedCount > 0) {
            extraParts.push(`${result.skippedUnmatchedCount} baris belum cocok dilewati`);
          }
          const suffix = extraParts.length > 0 ? ` (${extraParts.join(', ')})` : '';
          onSuccess(
            `Berhasil menyimpan ${result.savedCount} transaksi penjualan massal (${result.totalQty.toLocaleString('id-ID')} pcs)${suffix}.`
          );
          setPreviewRows([]);
          setPasteText('');
          setSourceLabel('');
          setErrorMsg(null);
        } else {
          setErrorMsg(
            'Tidak ada transaksi yang tersimpan. Pastikan produk sudah cocok atau aktifkan tambah SKU baru.'
          );
        }
      },
    });
  };

  // Quick Grid helpers
  const filteredGridItems = useMemo(() => {
    const q = gridSearch.trim().toLowerCase();
    if (!q) return computedItems;
    return computedItems.filter(
      (i) =>
        i.namaBarang.toLowerCase().includes(q) ||
        i.barcode.toLowerCase().includes(q) ||
        i.plu.toLowerCase().includes(q)
    );
  }, [computedItems, gridSearch]);

  const gridSummary = useMemo(() => {
    let filledCount = 0;
    let totalQty = 0;
    for (const [id, q] of Object.entries(gridQtyMap)) {
      if (q > 0 && computedItems.some((i) => i.id === id)) {
        filledCount += 1;
        totalQty += q;
      }
    }
    return { filledCount, totalQty };
  }, [gridQtyMap, computedItems]);

  const handleCommitGrid = () => {
    const entries = computedItems
      .filter((item) => (gridQtyMap[item.id] || 0) > 0)
      .map((item) => ({
        itemId: item.id,
        barcode: item.barcode,
        plu: item.plu,
        namaBarang: item.namaBarang,
        dateSlot: resolvedDefaultDate,
        qty: Math.round(gridQtyMap[item.id] || 0),
      }));

    if (entries.length === 0) return;
    const totalQty = entries.reduce((s, e) => s + e.qty, 0);

    setReviewPayload({
      title: 'Peninjauan Input Penjualan Massal Langsung',
      question: 'Apakah sudah benar?',
      confirmTone: 'slate',
      confirmLabel: 'Ya, Sudah Benar & Simpan',
      metadata: [
        { label: 'Tanggal Penjualan', value: resolvedDefaultDate },
        { label: 'Produk Diisi', value: `${entries.length} SKU` },
        { label: 'Total Qty Terjual', value: `${totalQty.toLocaleString('id-ID')} pcs`, emphasis: true },
      ],
      items: entries.slice(0, 60).map((e) => ({
        skuLabel: e.namaBarang,
        codeLabel: [e.barcode, e.plu ? `PLU ${e.plu}` : ''].filter(Boolean).join(' · '),
        qtyLabel: `${e.qty.toLocaleString('id-ID')} pcs`,
      })),
      onConfirm: () => {
        const result = onCommitBulkSales(entries, false);
        setReviewPayload(null);
        if (result.savedCount > 0) {
          onSuccess(
            `Berhasil menyimpan ${result.savedCount} penjualan pada tanggal ${resolvedDefaultDate} (${result.totalQty.toLocaleString('id-ID')} pcs).`
          );
          setGridQtyMap({});
        }
      },
    });
  };

  const renderDateSelector = (label: string) => (
    <div className="flex flex-wrap items-end gap-2.5">
      <div className="min-w-[190px]">
        <label className="block text-xs font-medium text-slate-700 mb-1.5">{label}</label>
        <select
          value={defaultDateSlot}
          onChange={(e) => setDefaultDateSlot(e.target.value)}
          className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
        >
          {dateConfig.outDates.map((d, idx) => (
            <option key={d} value={d}>
              Hari {idx + 1} · {d}
            </option>
          ))}
          <option value="__custom__">+ Pilih Tanggal Kalender...</option>
        </select>
      </div>
      {defaultDateSlot === '__custom__' && (
        <div className="w-full sm:w-auto sm:min-w-[165px] min-w-0">
          <label className="block text-xs font-medium text-slate-700 mb-1.5">Tanggal Kalender</label>
          <input
            type="date"
            value={customDateIso}
            onChange={(e) => setCustomDateIso(e.target.value)}
            className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
          />
        </div>
      )}
    </div>
  );

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Header & Input Method Switcher */}
      <div className="p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Input Penjualan Massal & Template
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Unggah template CSV/Excel, tempel data dari spreadsheet, atau isi banyak produk sekaligus
            dalam satu waktu.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start lg:self-auto flex-wrap">
          <button
            type="button"
            onClick={() => {
              setMethod('upload');
              setErrorMsg(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              method === 'upload'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            Unggah Template
          </button>
          <button
            type="button"
            onClick={() => {
              setMethod('paste');
              setErrorMsg(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              method === 'paste'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            Tempel Data
          </button>
          <button
            type="button"
            onClick={() => {
              setMethod('grid');
              setErrorMsg(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              method === 'grid'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Table2 className="w-3.5 h-3.5" />
            Isi Massal Langsung
          </button>
        </div>
      </div>

      {/* Method Body */}
      <div className="p-5 space-y-5">
        {errorMsg && (
          <div className="bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 text-xs text-red-800 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {method === 'upload' && (
          <div className="space-y-5">
            {/* Template Downloads Row */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pb-5 border-b border-slate-200">
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-900">
                  1. Template Daftar Penjualan (5 Kolom)
                </div>
                <p className="text-xs text-slate-500">
                  Kolom <span className="font-mono text-slate-700">BARCODE, PLU, NAMA BARANG, TANGGAL, QTY</span>{' '}
                  sudah terisi daftar SKU aktif. Cukup isi angka pada kolom QTY.
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => exportSalesTemplateExcel(computedItems, dateConfig, 'list')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Unduh Excel (.xlsx)
                  </button>
                  <button
                    type="button"
                    onClick={() => exportSalesTemplateCsv(computedItems, dateConfig, 'list')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Unduh CSV
                  </button>
                </div>
              </div>

              <div className="space-y-2 md:border-l md:border-slate-200 md:pl-4">
                <div className="text-xs font-semibold text-slate-900">
                  2. Template Matriks per Tanggal Event ({dateConfig.outDates.length} Tanggal)
                </div>
                <p className="text-xs text-slate-500">
                  Setiap tanggal event menjadi kolom terpisah. Cocok untuk mengisi rekap penjualan
                  beberapa hari sekaligus lalu unggah satu kali.
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => exportSalesTemplateExcel(computedItems, dateConfig, 'by-date')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Unduh Matriks (.xlsx)
                  </button>
                  <button
                    type="button"
                    onClick={() => exportSalesTemplateCsv(computedItems, dateConfig, 'by-date')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Unduh CSV
                  </button>
                </div>
              </div>
            </div>

            {/* Default Date & Upload Dropzone */}
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              {renderDateSelector('Tanggal Default (bila file tanpa kolom tanggal)')}
              <div className="text-xs text-slate-500">
                Baris dengan QTY = 0 dilewati otomatis saat file diunggah.
              </div>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                void handleFilePicked(e.dataTransfer.files?.[0]);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-xl p-7 text-center cursor-pointer transition-colors ${
                isDragging
                  ? 'border-blue-600 bg-blue-50/50'
                  : 'border-slate-300 bg-slate-50/60 hover:border-slate-400 hover:bg-slate-50'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => void handleFilePicked(e.target.files?.[0])}
              />
              <Upload className="w-6 h-6 text-slate-400 mx-auto mb-2" />
              <div className="text-sm font-medium text-slate-900">
                {isParsing
                  ? 'Membaca file template...'
                  : 'Klik untuk pilih file atau seret file CSV / Excel ke sini'}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Mendukung Template Daftar (4–5 kolom) maupun Template Matriks per Tanggal (.xlsx, .xls, .csv)
              </p>
            </div>
          </div>
        )}

        {method === 'paste' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              {renderDateSelector('Tanggal Default (bila baris tanpa kolom tanggal)')}
              <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={handleFillExamplePaste}
                  className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  Isi Contoh Data
                </button>
                <button
                  type="button"
                  onClick={handleGenerateRandomSample}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                  Buat Data Acak Uji
                </button>
                <button
                  type="button"
                  onClick={handleDownloadRandomCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Unduh CSV Acak
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Tempel Baris Penjualan (langsung salin dari Excel, Google Sheets, atau daftar teks)
              </label>
              <textarea
                rows={5}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={`Contoh:\n8801108000341\t3118003\tAVEENO BABY 2IN1 FOAM WASH\t${resolvedDefaultDate}\t4\natau cukup: 3118003, 4`}
                className="w-full px-3.5 py-2.5 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600"
              />
              <div className="mt-1.5 text-xs text-slate-500">
                Pemisah otomatis dikenali: Tab (salinan Excel), koma (,), atau titik koma (;).
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              {pasteText && (
                <button
                  type="button"
                  onClick={() => {
                    setPasteText('');
                    setPreviewRows([]);
                    setErrorMsg(null);
                  }}
                  className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors"
                >
                  Bersihkan
                </button>
              )}
              <button
                type="button"
                onClick={handleParsePaste}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                Proses & Pratinjau Data
              </button>
            </div>
          </div>
        )}

        {method === 'grid' && (
          <div className="space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
              <div className="flex flex-wrap items-end gap-3">
                {renderDateSelector('Tanggal Penjualan')}
                <div className="min-w-[220px]">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Cari Produk
                  </label>
                  <input
                    type="text"
                    value={gridSearch}
                    onChange={(e) => setGridSearch(e.target.value)}
                    placeholder="Barcode, PLU, nama barang..."
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="text-xs text-slate-600 font-mono tabular-nums">
                  {gridSummary.filledCount} produk diisi · Total{' '}
                  <span className="font-semibold text-emerald-700">
                    {gridSummary.totalQty.toLocaleString('id-ID')} pcs
                  </span>
                </div>
                {gridSummary.filledCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setGridQtyMap({})}
                    className="px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                  >
                    Reset Angka
                  </button>
                )}
                <button
                  type="button"
                  disabled={gridSummary.filledCount === 0}
                  onClick={handleCommitGrid}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Tinjau {gridSummary.filledCount > 0 ? `${gridSummary.filledCount} Penjualan` : 'Penjualan Massal'}
                </button>
              </div>
            </div>

            {filteredGridItems.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 border border-slate-200 rounded-lg">
                Tidak ada produk yang cocok dengan pencarian Anda.
              </div>
            ) : (
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="overflow-x-auto max-h-[380px] overflow-y-auto stock-scroll">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                      <tr>
                        <th className="py-2.5 px-3 w-10 text-center">No</th>
                        <th className="py-2.5 px-3 min-w-[125px]">Barcode</th>
                        <th className="py-2.5 px-3 min-w-[85px]">PLU</th>
                        <th className="py-2.5 px-3 min-w-[230px]">Nama Barang</th>
                        <th className="py-2.5 px-3 text-right whitespace-nowrap">Sales Dashboard</th>
                        <th className="py-2.5 px-3 text-right w-32 bg-blue-50/50 text-blue-950">
                          Qty Terjual
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredGridItems.map((item, idx) => {
                        const qtyVal = gridQtyMap[item.id] || 0;
                        return (
                          <tr
                            key={item.id}
                            className={
                              qtyVal > 0 ? 'bg-emerald-50/30' : 'hover:bg-slate-50/80 transition-colors'
                            }
                          >
                            <td className="py-2 px-3 text-center font-mono tabular-nums text-slate-500">
                              {idx + 1}
                            </td>
                            <td className="py-2 px-3 font-mono tabular-nums text-slate-700">
                              {item.barcode || '—'}
                            </td>
                            <td className="py-2 px-3 font-mono tabular-nums text-slate-700">
                              {item.plu || '—'}
                            </td>
                            <td className="py-2 px-3 font-medium text-slate-900">
                              <div className="truncate max-w-[300px]" title={item.namaBarang}>
                                {item.namaBarang}
                              </div>
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                              {item.sales ?? 0} pcs
                            </td>
                            <td className="py-1.5 px-3 text-right bg-blue-50/20">
                              <input
                                type="number"
                                min={0}
                                value={qtyVal === 0 ? '' : qtyVal}
                                placeholder="0"
                                onChange={(e) => {
                                  const raw = Math.max(0, Math.round(Number(e.target.value) || 0));
                                  setGridQtyMap((prev) => {
                                    if (raw <= 0) {
                                      const next = { ...prev };
                                      delete next[item.id];
                                      return next;
                                    }
                                    return { ...prev, [item.id]: raw };
                                  });
                                }}
                                className="w-24 px-2.5 py-1 text-right text-xs font-mono tabular-nums font-semibold bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Editable Preview Table for Uploaded File or Pasted Text */}
        {method !== 'grid' && previewRows.length > 0 && (
          <div className="pt-5 border-t border-slate-200 space-y-3">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="text-sm font-semibold text-slate-900">
                  Pratinjau Penjualan Massal
                </div>
                <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span>{sourceLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Format: {detectedFormat === 'by-date' ? 'Matriks per Tanggal' : 'Daftar Penjualan'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-slate-800 font-medium">
                    {previewStats.selectedCount} baris ({previewStats.totalQty.toLocaleString('id-ID')} pcs)
                  </span>
                  {previewStats.newSkuCount > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-700 font-medium">
                        {previewStats.newSkuCount} SKU belum ada di Dashboard
                      </span>
                    </>
                  )}
                  {skippedZeroCount > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{skippedZeroCount} sel bernilai 0 dilewati</span>
                    </>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setPreviewRows([]);
                  setSourceLabel('');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 self-start md:self-auto"
              >
                <X className="w-3.5 h-3.5" />
                Tutup Pratinjau
              </button>
            </div>

            {previewStats.newSkuCount > 0 && (
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoAddNewSkus}
                  onChange={(e) => setAutoAddNewSkus(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                />
                <span>
                  Tambahkan SKU baru secara otomatis ke Dashboard (atau pilih produk yang cocok di
                  kolom pencocokan)
                </span>
              </label>
            )}

            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="overflow-x-auto max-h-[340px] overflow-y-auto stock-scroll">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <tr>
                      <th className="py-2.5 px-3 w-9 text-center">
                        <input
                          type="checkbox"
                          checked={previewStats.allSelected}
                          onChange={(e) => handleToggleAllPreview(e.target.checked)}
                          aria-label="Pilih semua baris"
                        />
                      </th>
                      <th className="py-2.5 px-3 min-w-[130px]">Barcode / PLU</th>
                      <th className="py-2.5 px-3 min-w-[230px]">Produk & Pencocokan</th>
                      <th className="py-2.5 px-3 min-w-[125px]">Tanggal</th>
                      <th className="py-2.5 px-3 text-right w-28">Qty Terjual</th>
                      <th className="py-2.5 px-2 w-9" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {previewRows.map((row) => (
                      <tr
                        key={row.id}
                        className={row.selected ? 'hover:bg-slate-50/80' : 'opacity-50 bg-slate-50/50'}
                      >
                        <td className="py-2 px-3 text-center">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            onChange={(e) =>
                              handleUpdatePreviewRow(row.id, { selected: e.target.checked })
                            }
                            aria-label={`Pilih ${row.namaBarang}`}
                          />
                        </td>
                        <td className="py-2 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          <div>{row.barcode || '—'}</div>
                          <div className="text-[11px] text-slate-500">PLU {row.plu || '—'}</div>
                        </td>
                        <td className="py-2 px-3">
                          <div className="font-medium text-slate-900 truncate max-w-[280px]">
                            {row.namaBarang}
                          </div>
                          <div className="mt-1 flex items-center gap-2">
                            <span
                              className={`text-[11px] font-medium ${
                                row.matchedItemId ? 'text-emerald-700' : 'text-amber-700'
                              }`}
                            >
                              {row.matchedItemId ? 'Cocok' : 'SKU Baru'}
                            </span>
                            <select
                              value={row.matchedItemId || ''}
                              onChange={(e) =>
                                handleUpdatePreviewRow(row.id, {
                                  matchedItemId: e.target.value || null,
                                })
                              }
                              className="max-w-[210px] px-2 py-0.5 text-[11px] bg-white border border-slate-200 rounded text-slate-700 focus:outline-none focus:border-blue-600"
                            >
                              <option value="">+ Buat SKU baru</option>
                              {computedItems.map((it) => (
                                <option key={it.id} value={it.id}>
                                  [{it.plu || it.barcode || 'SKU'}] {it.namaBarang}
                                </option>
                              ))}
                            </select>
                          </div>
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={row.dateSlot}
                            onChange={(e) =>
                              handleUpdatePreviewRow(row.id, { dateSlot: e.target.value })
                            }
                            className="w-28 px-2 py-1 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded focus:outline-none focus:border-blue-600"
                          />
                        </td>
                        <td className="py-2 px-3 text-right">
                          <input
                            type="number"
                            min={1}
                            value={row.qty}
                            onChange={(e) =>
                              handleUpdatePreviewRow(row.id, {
                                qty: Math.max(1, Math.round(Number(e.target.value) || 0)),
                              })
                            }
                            className="w-20 px-2 py-1 text-right text-xs font-mono tabular-nums font-semibold bg-white border border-slate-200 rounded focus:outline-none focus:border-blue-600"
                          />
                        </td>
                        <td className="py-2 px-2 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemovePreviewRow(row.id)}
                            title="Hapus baris dari pratinjau"
                            aria-label="Hapus baris"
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
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <div className="text-xs text-slate-500">
                Semua transaksi terpilih akan langsung tercatat ke Riwayat Penjualan, Tabel per
                Tanggal, dan kolom SALES pada Kartu Stok.
              </div>
              <button
                type="button"
                disabled={previewStats.selectedCount === 0}
                onClick={handleCommitPreview}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <CheckCircle2 className="w-4 h-4" />
                Tinjau {previewStats.selectedCount} Penjualan (
                {previewStats.totalQty.toLocaleString('id-ID')} pcs)
              </button>
            </div>
          </div>
        )}
      </div>
      <InputReviewModal review={reviewPayload} onClose={() => setReviewPayload(null)} />
    </div>
  );
};
