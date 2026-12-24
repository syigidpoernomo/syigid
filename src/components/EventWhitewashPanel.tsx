import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Download,
  Eraser,
  Loader2,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  BoothProfile,
  BoothReceiptRecord,
  CourierShipment,
  DailyOpnameSession,
  DateColumnsConfig,
  EventArchiveEntry,
  OutboundRecord,
  SaleRecord,
  StockItem,
} from '../types/stock';
import type { TransferDocument } from '../types/multiStorage';
import { InputReviewModal, type ReviewPayload } from './InputReviewModal';

export interface EventWhitewashOptions {
  resetItemMovements: boolean;
  zeroDcAwal: boolean;
  deleteAllSkus: boolean;
  clearSales: boolean;
  clearOutbounds: boolean;
  clearShipments: boolean;
  clearDailyAndFinalOpnames: boolean;
  clearEventAndBoothTransfers: boolean;
  clearBoothsAndSkuMap: boolean;
  applyNewEventSchedule: boolean;
  newEventName: string;
  newStartIso: string;
  newEndIso: string;
  archiveEventSummary: boolean;
}

interface EventWhitewashPanelProps {
  dateConfig: DateColumnsConfig;
  items: StockItem[];
  salesRecords: SaleRecord[];
  outbounds: OutboundRecord[];
  shipments: CourierShipment[];
  dailyOpnames: DailyOpnameSession[];
  finalOpnames: DailyOpnameSession[];
  eventDailyOpnames: DailyOpnameSession[];
  boothDailyOpnames: DailyOpnameSession[];
  boothReceipts: BoothReceiptRecord[];
  eventBoothTransfers: TransferDocument[];
  booths: BoothProfile[];
  archivedEvents?: EventArchiveEntry[];
  onDeleteArchivedEvent?: (id: string) => void;
  onExecuteWhitewash: (
    options: EventWhitewashOptions
  ) => Promise<{ summary: string }> | { summary: string };
}

const DEFAULT_OPTIONS: EventWhitewashOptions = {
  resetItemMovements: true,
  zeroDcAwal: false,
  deleteAllSkus: false,
  clearSales: true,
  clearOutbounds: true,
  clearShipments: true,
  clearDailyAndFinalOpnames: true,
  clearEventAndBoothTransfers: true,
  clearBoothsAndSkuMap: false,
  applyNewEventSchedule: false,
  newEventName: '',
  newStartIso: '',
  newEndIso: '',
  archiveEventSummary: true,
};

export const EventWhitewashPanel: React.FC<EventWhitewashPanelProps> = ({
  dateConfig,
  items,
  salesRecords,
  outbounds,
  shipments,
  dailyOpnames,
  finalOpnames,
  eventDailyOpnames,
  boothDailyOpnames,
  boothReceipts,
  eventBoothTransfers,
  booths,
  archivedEvents = [],
  onDeleteArchivedEvent,
  onExecuteWhitewash,
}) => {
  const [options, setOptions] = useState<EventWhitewashOptions>(() => ({
    ...DEFAULT_OPTIONS,
    newEventName: dateConfig.eventName || 'Event Baru',
  }));
  const [confirmKeyword, setConfirmKeyword] = useState('');
  const [busy, setBusy] = useState(false);
  const [backupDownloaded, setBackupDownloaded] = useState(false);
  const [resultBanner, setResultBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [reviewPayload, setReviewPayload] = useState<ReviewPayload | null>(null);

  const totalOpnameCount =
    dailyOpnames.length +
    finalOpnames.length +
    eventDailyOpnames.length +
    boothDailyOpnames.length;
  const totalTransferCount = boothReceipts.length + eventBoothTransfers.length;

  const selectedActionLabels: string[] = [];
  if (options.deleteAllSkus) {
    selectedActionLabels.push(`Hapus semua ${items.length} SKU di Dashboard & Storage Toko`);
  } else {
    if (options.resetItemMovements) {
      selectedActionLabels.push('Nol-kan tambahan DC, IBT, OUT, Sales, & Fisik pada Dashboard');
    }
    if (options.zeroDcAwal) {
      selectedActionLabels.push('Nol-kan Stok Awal DC pada semua SKU');
    }
  }
  if (options.clearSales) selectedActionLabels.push(`Hapus ${salesRecords.length} data Penjualan`);
  if (options.clearOutbounds) {
    selectedActionLabels.push(`Hapus ${outbounds.length} data Barang Keluar`);
  }
  if (options.clearShipments) {
    selectedActionLabels.push(`Hapus ${shipments.length} data Pengiriman / Resi`);
  }
  if (options.clearDailyAndFinalOpnames) {
    selectedActionLabels.push(`Hapus ${totalOpnameCount} sesi Stok Harian & Stok Akhir`);
  }
  if (options.clearEventAndBoothTransfers) {
    selectedActionLabels.push(
      `Hapus ${totalTransferCount} riwayat terima/transfer Event & Booth + nol-kan saldo cloud`
    );
  }
  if (options.clearBoothsAndSkuMap) {
    selectedActionLabels.push(`Hapus ${booths.length} daftar Booth & mapping SKU per Booth`);
  }
  if (options.applyNewEventSchedule && options.newEventName.trim()) {
    selectedActionLabels.push(`Ganti nama event baru: "${options.newEventName.trim()}"`);
  }
  if (options.archiveEventSummary) {
    selectedActionLabels.push('Simpan ringkasan angka akhir ke arsip riwayat event');
  }

  const handleDownloadArchiveExcel = () => {
    if (archivedEvents.length === 0) return;
    const wb = XLSX.utils.book_new();
    const rows = archivedEvents.map((ev, idx) => ({
      No: idx + 1,
      NamaEvent: ev.eventName,
      Periode: ev.periodLabel,
      Diarsipkan: ev.archivedAt.slice(0, 10),
      TotalSKU: ev.totalSkus,
      TotalTransaksiSales: ev.totalSalesRecords,
      QtyTerjual: ev.totalSalesQty,
      OmzetRp: ev.totalSalesAmount,
      TotalBarangKeluar: ev.totalOutbounds,
      QtyKeluar: ev.totalOutboundQty,
      TotalPengiriman: ev.totalShipments,
      JumlahBooth: ev.totalBooths,
      SesiOpname: ev.totalOpnames,
      PenerimaanBooth: ev.totalBoothReceipts,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Arsip_Event');
    XLSX.writeFile(wb, `arsip-riwayat-event-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const handleDownloadBackup = () => {
    const wb = XLSX.utils.book_new();
    const skuRows = items.map((it) => ({
      No: it.no,
      Barcode: it.barcode,
      PLU: it.plu,
      NamaBarang: it.namaBarang,
      AlokasiDcAwal: it.alokasiDcAwal,
      TotalSales: it.sales ?? 0,
      FisikTerakhir: it.fisik ?? 0,
      SohTerakhir: it.soh ?? 0,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(skuRows), 'Dashboard_SKU');

    const salesRows = salesRecords.map((s) => ({
      NoInvoice: s.invoiceNo,
      Tanggal: s.saleDateSlot || '-',
      Waktu: s.createdAt,
      Pelanggan: s.customerName || '-',
      Barcode: s.barcode,
      PLU: s.plu,
      NamaBarang: s.namaBarang,
      Qty: s.qty,
      Harga: s.unitPrice,
      Total: s.totalAmount,
      Metode: s.paymentMethod,
      Kanal: s.channel,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(salesRows), 'Penjualan');

    const outboundRows = outbounds.map((o) => ({
      Tanggal: o.dateSlot,
      NoRef: o.referenceNo,
      Penerima: o.recipient || '-',
      Catatan: o.notes,
      Barcode: o.barcode,
      PLU: o.plu,
      NamaBarang: o.namaBarang,
      Qty: o.qty,
      Tujuan: o.destinationStorage || '-',
      BoothTujuan: o.targetBoothName || '-',
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(outboundRows), 'Barang_Keluar');

    const shipRows = shipments.map((sh) => ({
      Resi: sh.resi,
      Kurir: sh.courierName,
      Status: sh.status,
      Asal: sh.origin.name,
      Tujuan: sh.destination.name,
      BoothTujuan: sh.targetBoothName || '-',
      Dibuat: sh.createdAt,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(shipRows), 'Pengiriman');

    if (booths.length > 0) {
      const boothRows = booths.map((b) => ({
        ID: b.id,
        NamaBooth: b.name,
        Kode: b.code || '-',
        Alamat: b.address || '-',
        Status: b.isActive ? 'Aktif' : 'Nonaktif',
        JumlahSKU: Array.isArray(b.allowedItemIds) ? b.allowedItemIds.length : 0,
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(boothRows), 'Daftar_Booth');
    }

    const safeEventSlug = (dateConfig.eventName || 'event')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 32);
    XLSX.writeFile(
      wb,
      `backup-${safeEventSlug}-${new Date().toISOString().slice(0, 10)}.xlsx`
    );
    setBackupDownloaded(true);
  };

  const applyPresetEventBaru = () => {
    setOptions((prev) => ({
      ...DEFAULT_OPTIONS,
      applyNewEventSchedule: prev.applyNewEventSchedule,
      newEventName: prev.newEventName,
      newStartIso: prev.newStartIso,
      newEndIso: prev.newEndIso,
    }));
  };

  const applyPresetTotal = () => {
    setOptions((prev) => ({
      ...prev,
      resetItemMovements: true,
      zeroDcAwal: true,
      deleteAllSkus: true,
      clearSales: true,
      clearOutbounds: true,
      clearShipments: true,
      clearDailyAndFinalOpnames: true,
      clearEventAndBoothTransfers: true,
      clearBoothsAndSkuMap: true,
    }));
  };

  const canTrigger =
    !busy &&
    selectedActionLabels.length > 0 &&
    confirmKeyword.trim().toUpperCase() === 'PUTIHKAN';

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-red-50 text-red-700 border border-red-200 flex items-center justify-center shrink-0">
            <Eraser className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900">Pemutihan Event</h2>
            <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
              Bersihkan data transaksi event yang sudah selesai untuk memulai event baru dalam kondisi
              bersih. Anda dapat memilih bagian mana yang ingin diputihkan serta mengunduh backup
              Excel terlebih dahulu.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleDownloadBackup}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          Unduh Backup Excel Event Ini
        </button>
      </div>

      {resultBanner && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            resultBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {resultBanner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{resultBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setResultBanner(null)}
            className="text-[11px] underline opacity-80 hover:opacity-100"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Current Event Data Snapshot */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Event Aktif</div>
          <div className="text-sm font-bold text-slate-900 truncate mt-0.5">
            {dateConfig.eventName || 'Event Aktif'}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] font-medium text-slate-500">SKU Dashboard / Toko</div>
          <div className="text-lg font-bold tabular-nums text-slate-900 mt-0.5">
            {items.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Penjualan</div>
          <div className="text-lg font-bold tabular-nums text-slate-900 mt-0.5">
            {salesRecords.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Keluar &amp; Resi</div>
          <div className="text-lg font-bold tabular-nums text-slate-900 mt-0.5">
            {outbounds.length + shipments.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Stok Harian &amp; Akhir</div>
          <div className="text-lg font-bold tabular-nums text-slate-900 mt-0.5">
            {totalOpnameCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Transfer &amp; Booth</div>
          <div className="text-lg font-bold tabular-nums text-slate-900 mt-0.5">
            {totalTransferCount} / {booths.length}
          </div>
        </div>
      </div>

      {/* Main Whitewash Configuration */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Pilih Data yang Ingin Diputihkan
              </h3>
              <p className="text-xs text-slate-500">
                Gunakan preset cepat atau centang secara manual sesuai kebutuhan.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={applyPresetEventBaru}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Preset: Mulai Event Baru
              </button>
              <button
                type="button"
                onClick={applyPresetTotal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-800 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Preset: Putih-kan Total
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label
              className={`flex items-start gap-2.5 p-3 rounded-xl border text-xs cursor-pointer ${
                options.resetItemMovements && !options.deleteAllSkus
                  ? 'bg-blue-50/70 border-blue-300 text-slate-900'
                  : 'bg-white border-slate-200 text-slate-700'
              }`}
            >
              <input
                type="checkbox"
                disabled={options.deleteAllSkus}
                checked={options.resetItemMovements || options.deleteAllSkus}
                onChange={(e) =>
                  setOptions((p) => ({ ...p, resetItemMovements: e.target.checked }))
                }
                className="w-4 h-4 mt-0.5 rounded border-slate-300 text-blue-700"
              />
              <div>
                <div className="font-semibold">Reset Pergerakan Stok Dashboard</div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Bersihkan Tambahan DC, IBT, OUT, Penjualan, dan Fisik pada tiap SKU (katalog SKU
                  tetap aman).
                </div>
              </div>
            </label>

            <label
              className={`flex items-start gap-2.5 p-3 rounded-xl border text-xs cursor-pointer ${
                options.zeroDcAwal || options.deleteAllSkus
                  ? 'bg-blue-50/70 border-blue-300 text-slate-900'
                  : 'bg-white border-slate-200 text-slate-700'
              }`}
            >
              <input
                type="checkbox"
                disabled={options.deleteAllSkus}
                checked={options.zeroDcAwal || options.deleteAllSkus}
                onChange={(e) => setOptions((p) => ({ ...p, zeroDcAwal: e.target.checked }))}
                className="w-4 h-4 mt-0.5 rounded border-slate-300 text-blue-700"
              />
              <div>
                <div className="font-semibold">Nol-kan Stok Awal DC</div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Set Alokasi DC Awal menjadi 0 agar siap diisi ulang dari Excel event berikutnya.
                </div>
              </div>
            </label>

            <label
              className={`flex items-start gap-2.5 p-3 rounded-xl border text-xs cursor-pointer ${
                options.clearSales
                  ? 'bg-blue-50/70 border-blue-300 text-slate-900'
                  : 'bg-white border-slate-200 text-slate-700'
              }`}
            >
              <input
                type="checkbox"
                checked={options.clearSales}
                onChange={(e) => setOptions((p) => ({ ...p, clearSales: e.target.checked }))}
                className="w-4 h-4 mt-0.5 rounded border-slate-300 text-blue-700"
              />
              <div>
                <div className="font-semibold">Hapus Data Penjualan ({salesRecords.length})</div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Kosongkan semua transaksi penjualan Dashboard &amp; Booth.
                </div>
              </div>
            </label>

            <label
              className={`flex items-start gap-2.5 p-3 rounded-xl border text-xs cursor-pointer ${
                options.clearOutbounds
                  ? 'bg-blue-50/70 border-blue-300 text-slate-900'
                  : 'bg-white border-slate-200 text-slate-700'
              }`}
            >
              <input
                type="checkbox"
                checked={options.clearOutbounds}
                onChange={(e) => setOptions((p) => ({ ...p, clearOutbounds: e.target.checked }))}
                className="w-4 h-4 mt-0.5 rounded border-slate-300 text-blue-700"
              />
              <div>
                <div className="font-semibold">Hapus Barang Keluar ({outbounds.length})</div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Kosongkan seluruh riwayat barang keluar &amp; bypass ke Booth.
                </div>
              </div>
            </label>

            <label
              className={`flex items-start gap-2.5 p-3 rounded-xl border text-xs cursor-pointer ${
                options.clearShipments
                  ? 'bg-blue-50/70 border-blue-300 text-slate-900'
                  : 'bg-white border-slate-200 text-slate-700'
              }`}
            >
              <input
                type="checkbox"
                checked={options.clearShipments}
                onChange={(e) => setOptions((p) => ({ ...p, clearShipments: e.target.checked }))}
                className="w-4 h-4 mt-0.5 rounded border-slate-300 text-blue-700"
              />
              <div>
                <div className="font-semibold">
                  Hapus Pengiriman &amp; Resi ({shipments.length})
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Hapus surat jalan &amp; resi Transporter lokal maupun di server cloud.
                </div>
              </div>
            </label>

            <label
              className={`flex items-start gap-2.5 p-3 rounded-xl border text-xs cursor-pointer ${
                options.clearDailyAndFinalOpnames
                  ? 'bg-blue-50/70 border-blue-300 text-slate-900'
                  : 'bg-white border-slate-200 text-slate-700'
              }`}
            >
              <input
                type="checkbox"
                checked={options.clearDailyAndFinalOpnames}
                onChange={(e) =>
                  setOptions((p) => ({ ...p, clearDailyAndFinalOpnames: e.target.checked }))
                }
                className="w-4 h-4 mt-0.5 rounded border-slate-300 text-blue-700"
              />
              <div>
                <div className="font-semibold">
                  Hapus Stok Harian &amp; Akhir ({totalOpnameCount})
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Bersihkan catatan opname harian Dashboard, Event, Booth, dan Stok Akhir.
                </div>
              </div>
            </label>

            <label
              className={`flex items-start gap-2.5 p-3 rounded-xl border text-xs cursor-pointer ${
                options.clearEventAndBoothTransfers
                  ? 'bg-blue-50/70 border-blue-300 text-slate-900'
                  : 'bg-white border-slate-200 text-slate-700'
              }`}
            >
              <input
                type="checkbox"
                checked={options.clearEventAndBoothTransfers}
                onChange={(e) =>
                  setOptions((p) => ({ ...p, clearEventAndBoothTransfers: e.target.checked }))
                }
                className="w-4 h-4 mt-0.5 rounded border-slate-300 text-blue-700"
              />
              <div>
                <div className="font-semibold">
                  Hapus Penerimaan &amp; Transfer Event/Booth ({totalTransferCount})
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Bersihkan kiriman Event → Booth, antrean terima Booth, &amp; nol-kan saldo Event
                  di cloud.
                </div>
              </div>
            </label>

            <label
              className={`flex items-start gap-2.5 p-3 rounded-xl border text-xs cursor-pointer ${
                options.clearBoothsAndSkuMap
                  ? 'bg-red-50/70 border-red-300 text-red-950'
                  : 'bg-white border-slate-200 text-slate-700'
              }`}
            >
              <input
                type="checkbox"
                checked={options.clearBoothsAndSkuMap}
                onChange={(e) =>
                  setOptions((p) => ({ ...p, clearBoothsAndSkuMap: e.target.checked }))
                }
                className="w-4 h-4 mt-0.5 rounded border-slate-300 text-red-700"
              />
              <div>
                <div className="font-semibold">
                  Hapus Daftar Booth &amp; Mapping SKU ({booths.length})
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Reset daftar Booth dan pengaturan barang khusus per Booth.
                </div>
              </div>
            </label>

            <label
              className={`sm:col-span-2 flex items-start gap-2.5 p-3 rounded-xl border text-xs cursor-pointer ${
                options.deleteAllSkus
                  ? 'bg-red-50/80 border-red-300 text-red-950'
                  : 'bg-white border-slate-200 text-slate-700'
              }`}
            >
              <input
                type="checkbox"
                checked={options.deleteAllSkus}
                onChange={(e) =>
                  setOptions((p) => ({ ...p, deleteAllSkus: e.target.checked }))
                }
                className="w-4 h-4 mt-0.5 rounded border-slate-300 text-red-700"
              />
              <div>
                <div className="font-semibold">
                  Hapus Semua Katalog SKU Dashboard &amp; Storage Toko ({items.length} SKU)
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Centang hanya jika Anda ingin mengosongkan daftar barang total (misalnya ganti
                  brand/katalog dari nol).
                </div>
              </div>
            </label>
          </div>

          {/* Optional New Event Name & Schedule */}
          <div className="pt-3 border-t border-slate-100 space-y-3">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-900 cursor-pointer">
              <input
                type="checkbox"
                checked={options.applyNewEventSchedule}
                onChange={(e) =>
                  setOptions((p) => ({ ...p, applyNewEventSchedule: e.target.checked }))
                }
                className="w-4 h-4 rounded border-slate-300 text-blue-700"
              />
              Sekalian atur Nama Event &amp; Jadwal Tanggal Baru
            </label>

            {options.applyNewEventSchedule && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-slate-50 border border-slate-200 rounded-xl p-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Nama Event Baru
                  </label>
                  <input
                    type="text"
                    value={options.newEventName}
                    onChange={(e) =>
                      setOptions((p) => ({ ...p, newEventName: e.target.value }))
                    }
                    placeholder="Contoh: Jakarta Fair 2026"
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Tanggal Mulai (Opsional)
                  </label>
                  <input
                    type="date"
                    value={options.newStartIso}
                    onChange={(e) =>
                      setOptions((p) => ({ ...p, newStartIso: e.target.value }))
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Tanggal Selesai (Opsional)
                  </label>
                  <input
                    type="date"
                    value={options.newEndIso}
                    onChange={(e) =>
                      setOptions((p) => ({ ...p, newEndIso: e.target.value }))
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Execution Safety Card */}
        <div className="bg-white border border-red-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-red-800">
              <ShieldAlert className="w-5 h-5 shrink-0" />
              <h3 className="text-sm font-bold">Konfirmasi Pemutihan Event</h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Tindakan ini akan membersihkan data yang Anda centang di sebelah kiri. Pengaturan
              Authorized dan daftar akun Google tim tetap dipertahankan.
            </p>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-700">
                Ringkasan ({selectedActionLabels.length} tindakan dipilih):
              </div>
              {selectedActionLabels.length === 0 ? (
                <div className="text-xs text-slate-400">Belum ada opsi yang dicentang.</div>
              ) : (
                <ul className="space-y-1 text-[11px] text-slate-700 list-disc pl-4">
                  {selectedActionLabels.map((lbl, idx) => (
                    <li key={idx}>{lbl}</li>
                  ))}
                </ul>
              )}
            </div>

            <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer text-[11px] text-slate-700 hover:bg-slate-100/70">
              <input
                type="checkbox"
                checked={options.archiveEventSummary}
                onChange={(e) =>
                  setOptions((prev) => ({
                    ...prev,
                    archiveEventSummary: e.target.checked,
                  }))
                }
                className="mt-0.5 rounded border-slate-300 text-slate-900"
              />
              <span>
                <strong className="text-slate-900 block">
                  Arsipkan ringkasan angka akhir otomatis
                </strong>
                Menyimpan total SKU, penjualan, omzet, pengiriman &amp; booth ke riwayat internal
                agar tren antar event mudah dibandingkan.
              </span>
            </label>

            <div
              className={`rounded-xl border px-3 py-2.5 text-[11px] flex items-start gap-2 ${
                backupDownloaded
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              {backupDownloaded ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              )}
              <span>
                {backupDownloaded
                  ? 'Cadangan Excel event ini sudah diunduh. Pastikan file tersimpan aman sebelum memutihkan data.'
                  : 'Disarankan mengunduh cadangan Excel terlebih dahulu agar arsip data event tidak hilang saat dibersihkan.'}
              </span>
            </div>

            <div className="space-y-1.5 pt-1">
              <label className="block text-xs font-semibold text-slate-800">
                Ketik <span className="font-mono text-red-700">PUTIHKAN</span> untuk mengaktifkan
                tombol:
              </label>
              <input
                type="text"
                value={confirmKeyword}
                onChange={(e) => setConfirmKeyword(e.target.value)}
                placeholder="Ketik PUTIHKAN"
                className="w-full px-3 py-2 text-xs font-mono uppercase bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-red-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={handleDownloadBackup}
              className={`w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold rounded-lg border transition-colors ${
                backupDownloaded
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                  : 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
              }`}
            >
              {backupDownloaded ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <Download className="w-4 h-4 shrink-0" />
              )}
              {backupDownloaded ? 'Backup Sudah Diunduh' : 'Unduh Backup Excel'}
            </button>

            <button
              type="button"
              disabled={!canTrigger}
              onClick={() => {
                setReviewPayload({
                  title: 'Konfirmasi Pemutihan Event',
                  question: 'Apakah sudah benar?',
                  subtitle: backupDownloaded
                    ? 'Cadangan Excel sudah diunduh. Data yang dicentang akan dibersihkan sekarang.'
                    : 'Anda belum mengunduh backup Excel pada sesi ini. Pastikan arsip sudah aman sebelum melanjutkan.',
                  confirmTone: 'red',
                  confirmLabel: 'Ya, Sudah Benar & Putihkan Event',
                  metadata: [
                    {
                      label: 'Event Saat Ini',
                      value: dateConfig.eventName || 'Event Aktif',
                      emphasis: true,
                    },
                    {
                      label: 'Jumlah Tindakan',
                      value: `${selectedActionLabels.length} pembersihan`,
                    },
                    {
                      label: 'Status Backup Excel',
                      value: backupDownloaded ? 'Sudah diunduh' : 'Belum diunduh',
                    },
                  ],
                  items: selectedActionLabels.map((lbl, idx) => ({
                    skuLabel: lbl,
                    codeLabel: `#${idx + 1}`,
                    qtyLabel: 'Bersihkan',
                  })),
                  onConfirm: async () => {
                    setReviewPayload(null);
                    setBusy(true);
                    setResultBanner(null);
                    try {
                      const res = await onExecuteWhitewash(options);
                      setConfirmKeyword('');
                      setBackupDownloaded(false);
                      setResultBanner({
                        type: 'success',
                        text: res.summary,
                      });
                    } catch (err) {
                      setResultBanner({
                        type: 'error',
                        text:
                          err instanceof Error
                            ? err.message
                            : 'Gagal memutihkan sebagian data event.',
                      });
                    } finally {
                      setBusy(false);
                    }
                  },
                });
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-red-700 rounded-lg hover:bg-red-800 disabled:opacity-40 transition-colors"
            >
              {busy ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Memutihkan...
                </>
              ) : (
                <>
                  <Eraser className="w-4 h-4 shrink-0" />
                  Tinjau &amp; Putihkan Event
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Automatic Event History Archive Comparison */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Archive className="w-4 h-4 text-slate-600" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Riwayat Arsip Event ({archivedEvents.length})
              </h3>
              <p className="text-[11px] text-slate-500">
                Ringkasan angka akhir event yang tersimpan otomatis saat Pemutihan Event dijalankan
              </p>
            </div>
          </div>
          {archivedEvents.length > 0 && (
            <button
              type="button"
              onClick={handleDownloadArchiveExcel}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 shrink-0 self-start sm:self-auto"
            >
              <Download className="w-3.5 h-3.5" />
              Unduh Excel Arsip
            </button>
          )}
        </div>

        {archivedEvents.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            Belum ada event yang diarsipkan. Saat Anda menjalankan Pemutihan Event dengan opsi{' '}
            <strong>Arsipkan ringkasan angka akhir otomatis</strong> dicentang, perbandingan angka
            antar event akan muncul di sini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 text-[11px] font-semibold text-slate-600 border-b border-slate-200">
                  <th className="py-2.5 px-4">Nama Event</th>
                  <th className="py-2.5 px-3">Diarsipkan</th>
                  <th className="py-2.5 px-3 text-right">SKU</th>
                  <th className="py-2.5 px-3 text-right">Qty Terjual</th>
                  <th className="py-2.5 px-3 text-right">Omzet (Rp)</th>
                  <th className="py-2.5 px-3 text-right">Keluar</th>
                  <th className="py-2.5 px-3 text-right">Pengiriman</th>
                  <th className="py-2.5 px-3 text-right">Booth</th>
                  {onDeleteArchivedEvent && <th className="py-2.5 px-3 text-center w-12">Hapus</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {archivedEvents.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-slate-900">{ev.eventName}</div>
                      {ev.periodLabel && (
                        <div className="text-[10px] text-slate-500">{ev.periodLabel}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">
                      {new Date(ev.archivedAt).toLocaleDateString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                      {ev.totalSkus}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-emerald-800">
                      {ev.totalSalesQty.toLocaleString('id-ID')}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      Rp {ev.totalSalesAmount.toLocaleString('id-ID')}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {ev.totalOutboundQty.toLocaleString('id-ID')}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {ev.totalShipments}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {ev.totalBooths}
                    </td>
                    {onDeleteArchivedEvent && (
                      <td className="py-2.5 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => onDeleteArchivedEvent(ev.id)}
                          className="p-1 text-slate-400 hover:text-red-600 rounded"
                          title="Hapus arsip event ini"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <InputReviewModal
        review={reviewPayload}
        isSubmitting={busy}
        onClose={() => {
          if (!busy) setReviewPayload(null);
        }}
      />
    </div>
  );
};
