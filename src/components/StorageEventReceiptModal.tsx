import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  X,
  PackageCheck,
  Truck,
  MapPin,
  AlertTriangle,
  Plus,
  Trash2,
  ScanBarcode,
} from 'lucide-react';
import type { CourierShipment, ShipmentReceiptLine } from '../types/stock';
import { InputReviewModal, type ReviewPayload } from './InputReviewModal';
import { BarcodeScannerModal } from './BarcodeScannerModal';

export interface CatalogSkuOption {
  id: string;
  barcode: string;
  plu: string;
  namaBarang: string;
}

interface StorageEventReceiptModalProps {
  shipment: CourierShipment | null;
  catalogItems: CatalogSkuOption[];
  defaultPicName?: string;
  onConfirm: (
    shipment: CourierShipment,
    payload: {
      receivedByName: string;
      notes: string;
      items: ShipmentReceiptLine[];
    }
  ) => void;
  onClose: () => void;
}

export const StorageEventReceiptModal: React.FC<StorageEventReceiptModalProps> = ({
  shipment,
  catalogItems,
  defaultPicName = '',
  onConfirm,
  onClose,
}) => {
  const [receivedByName, setReceivedByName] = useState(defaultPicName || 'PIC Storage Event');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<ShipmentReceiptLine[]>([]);
  const [pickSkuId, setPickSkuId] = useState('');
  const [pickQtyInput, setPickQtyInput] = useState<string>('1');
  const [qtyDrafts, setQtyDrafts] = useState<string[]>([]);
  const [reviewPayload, setReviewPayload] = useState<ReviewPayload | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanMsg, setScanMsg] = useState<string | null>(null);

  const catalogById = useMemo(() => {
    const map = new Map<string, CatalogSkuOption>();
    for (const c of catalogItems) {
      map.set(c.id, c);
    }
    return map;
  }, [catalogItems]);

  useEffect(() => {
    if (!shipment) {
      setLines([]);
      setQtyDrafts([]);
      setNotes('');
      return;
    }
    setReceivedByName(defaultPicName.trim() || 'PIC Storage Event');
    setNotes('');
    setPickSkuId(catalogItems[0]?.id || '');
    setPickQtyInput('1');

    const initial: ShipmentReceiptLine[] = (shipment.itemsSummary || []).map((item) => {
      const matched =
        catalogById.get(item.itemId) ||
        catalogItems.find(
          (c) =>
            (item.plu && c.plu === item.plu) ||
            c.namaBarang.toUpperCase() === item.namaBarang.toUpperCase()
        );
      return {
        itemId: matched?.id || item.itemId,
        barcode: matched?.barcode || '',
        plu: item.plu || matched?.plu || '',
        namaBarang: item.namaBarang || matched?.namaBarang || 'ITEM',
        qtySent: Math.max(0, Math.round(item.qty)),
        qtyReceived: Math.max(0, Math.round(item.qty)),
      };
    });
    setLines(initial);
    setQtyDrafts(initial.map((l) => String(l.qtyReceived)));
  }, [shipment, defaultPicName, catalogById, catalogItems]);

  if (!shipment) return null;

  const isDirectTokoHandoff =
    shipment.vehicleLabel === 'Tanpa Menu Pengiriman' || shipment.id.startsWith('direct-out-');
  const totalSent = lines.reduce((sum, l) => sum + l.qtySent, 0);
  const totalReceived = lines.reduce((sum, l) => sum + l.qtyReceived, 0);
  const hasDiscrepancy = lines.some((l) => l.qtyReceived !== l.qtySent);

  const handleBarcodeScanned = (rawCode: string) => {
    const code = rawCode.trim().toLowerCase();
    if (!code) return;
    const existingIdx = lines.findIndex(
      (l) =>
        (l.barcode || '').trim().toLowerCase() === code ||
        (l.plu || '').trim().toLowerCase() === code
    );
    if (existingIdx >= 0) {
      const nextVal = lines[existingIdx].qtyReceived + 1;
      setLines((prev) =>
        prev.map((l, idx) => (idx === existingIdx ? { ...l, qtyReceived: nextVal } : l))
      );
      setQtyDrafts((prev) => prev.map((v, idx) => (idx === existingIdx ? String(nextVal) : v)));
      setScanMsg(`+1 pcs diterima: ${lines[existingIdx].namaBarang} (kini ${nextVal} pcs)`);
      window.setTimeout(() => setScanMsg(null), 3000);
      return;
    }
    const matchedCatalog = catalogItems.find(
      (c) =>
        (c.barcode || '').trim().toLowerCase() === code ||
        (c.plu || '').trim().toLowerCase() === code
    );
    if (!matchedCatalog) {
      setScanMsg(`Barcode "${rawCode}" tidak ditemukan di katalog.`);
      window.setTimeout(() => setScanMsg(null), 3500);
      return;
    }
    const newLine: ShipmentReceiptLine = {
      itemId: matchedCatalog.id,
      barcode: matchedCatalog.barcode || '',
      plu: matchedCatalog.plu || '',
      namaBarang: matchedCatalog.namaBarang,
      qtySent: 0,
      qtyReceived: 1,
    };
    setLines((prev) => [...prev, newLine]);
    setQtyDrafts((prev) => [...prev, '1']);
    setScanMsg(`Ditambahkan +1 pcs: ${matchedCatalog.namaBarang}`);
    window.setTimeout(() => setScanMsg(null), 3000);
  };

  const handleQtyChange = (idx: number, raw: string) => {
    const cleaned = raw.replace(/[^\d]/g, '');
    setQtyDrafts((prev) => prev.map((v, i) => (i === idx ? cleaned : v)));
    const val = cleaned === '' ? 0 : Math.max(0, Math.round(Number(cleaned) || 0));
    setLines((prev) =>
      prev.map((line, i) => (i === idx ? { ...line, qtyReceived: val } : line))
    );
  };

  const handleAddLine = () => {
    const sku = catalogById.get(pickSkuId);
    const parsedPickQty = pickQtyInput.trim() === '' ? 0 : Math.max(0, Math.round(Number(pickQtyInput) || 0));
    if (!sku || parsedPickQty <= 0) return;
    const existingIdx = lines.findIndex((l) => l.itemId === sku.id);
    if (existingIdx >= 0) {
      const nextVal = lines[existingIdx].qtyReceived + parsedPickQty;
      setLines((prev) =>
        prev.map((l, idx) => (idx === existingIdx ? { ...l, qtyReceived: nextVal } : l))
      );
      setQtyDrafts((prev) =>
        prev.map((v, idx) => (idx === existingIdx ? String(nextVal) : v))
      );
    } else {
      setLines((prev) => [
        ...prev,
        {
          itemId: sku.id,
          barcode: sku.barcode,
          plu: sku.plu,
          namaBarang: sku.namaBarang,
          qtySent: 0,
          qtyReceived: parsedPickQty,
        },
      ]);
      setQtyDrafts((prev) => [...prev, String(parsedPickQty)]);
    }
    setPickQtyInput('1');
  };

  const handleRemoveLine = (idx: number) => {
    setLines((prev) => prev.filter((_, i) => i !== idx));
    setQtyDrafts((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!receivedByName.trim()) return;
    setReviewPayload({
      title: 'Peninjauan Penerimaan Barang Storage Event',
      question: 'Apakah sudah benar?',
      subtitle: 'Stok Storage Event akan bertambah sesuai Qty Diterima dan pengiriman akan diselesaikan.',
      confirmTone: 'emerald',
      confirmLabel: 'Ya, Sudah Benar & Masukkan Stok Event',
      metadata: [
        { label: 'Referensi / Resi', value: shipment.resi },
        { label: 'Rute', value: `${shipment.origin.name} → ${shipment.destination.name}` },
        { label: 'PIC Storage Event', value: receivedByName.trim() },
        {
          label: 'Total Diterima',
          value: `${lines.length} SKU · ${totalReceived.toLocaleString('id-ID')} pcs`,
          emphasis: true,
        },
      ],
      warnings: hasDiscrepancy
        ? ['Terdapat selisih antara jumlah dikirim dan jumlah diterima.']
        : undefined,
      items: lines.map((l) => ({
        skuLabel: l.namaBarang,
        codeLabel: [l.barcode, l.plu ? `PLU ${l.plu}` : ''].filter(Boolean).join(' · '),
        qtyLabel: `${l.qtyReceived.toLocaleString('id-ID')} pcs`,
        extraLabel:
          l.qtySent > 0 && l.qtyReceived !== l.qtySent
            ? `Dikirim ${l.qtySent} pcs (Selisih ${l.qtyReceived - l.qtySent > 0 ? `+${l.qtyReceived - l.qtySent}` : l.qtyReceived - l.qtySent})`
            : l.qtySent > 0
            ? 'Sesuai surat jalan'
            : 'Tambahan manual',
        isWarning: l.qtySent > 0 && l.qtyReceived !== l.qtySent,
      })),
      onConfirm: () => {
        setReviewPayload(null);
        onConfirm(shipment, {
          receivedByName: receivedByName.trim(),
          notes: notes.trim(),
          items: lines,
        });
      },
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="storage-event-receipt-title"
    >
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-emerald-700 text-white flex items-center justify-center shrink-0">
              <PackageCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="storage-event-receipt-title"
                className="text-sm font-semibold text-slate-900 truncate"
              >
                Konfirmasi Terima Barang — PIC Storage Event
              </h2>
              <p className="text-xs text-slate-500 font-mono truncate">
                {isDirectTokoHandoff
                  ? `${shipment.resi} · Serah Terima Langsung Storage Toko`
                  : `Resi ${shipment.resi} · ${shipment.courierName}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-800 rounded-lg"
            aria-label="Tutup modal konfirmasi terima"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {/* Shipment Summary Strip */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="flex items-start gap-2">
              <MapPin className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-[11px] text-slate-500">Rute Pengiriman</div>
                <div className="font-medium text-slate-900">
                  {shipment.origin.name} → {shipment.destination.name}
                </div>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <Truck className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-[11px] text-slate-500">
                  {isDirectTokoHandoff ? 'Sumber Pengeluaran & Status' : 'Transporter & Status Saat Ini'}
                </div>
                <div className="font-medium text-slate-900">
                  {isDirectTokoHandoff ? 'Langsung Storage Toko' : shipment.courierName} ·{' '}
                  <span className="text-amber-700 font-semibold">
                    {shipment.status === 'TIBA_TUJUAN'
                      ? 'Menunggu Diterima PIC'
                      : shipment.status === 'DALAM_PERJALANAN'
                      ? 'Sedang Dikirim'
                      : 'Disiapkan'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* PIC Name */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nama PIC Storage Event Penerima
              </label>
              <input
                type="text"
                required
                value={receivedByName}
                onChange={(e) => setReceivedByName(e.target.value)}
                placeholder="Nama petugas penerima di Storage Event"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Catatan Penerimaan (Opsional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Contoh: Kondisi segel utuh / jumlah sesuai"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
              />
            </div>
          </div>

          {/* Item Receipt Table */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-800">
                Rincian Barang Masuk ke Storage Event
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-emerald-900 bg-white border border-emerald-300 rounded-md hover:bg-emerald-50"
                >
                  <ScanBarcode className="w-3.5 h-3.5" />
                  Scan Barcode
                </button>
                <span className="font-mono tabular-nums text-slate-600">
                  Total Diterima: <strong className="text-emerald-700">{totalReceived} pcs</strong>
                  {totalSent > 0 ? ` / ${totalSent} dikirim` : ''}
                </span>
              </div>
            </div>
            {scanMsg && (
              <div className="px-3.5 py-1.5 bg-emerald-50 border-b border-emerald-200 text-[11px] font-medium text-emerald-900">
                {scanMsg}
              </div>
            )}

            {lines.length === 0 ? (
              <div className="p-4 text-xs text-slate-500 text-center">
                Resi ini belum melampirkan daftar SKU dari Barang Keluar. Tambahkan SKU yang diterima di bawah ini agar stok Storage Event bertambah.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50/70 border-b border-slate-200 text-slate-500">
                      <th className="py-2 px-3">Barcode / PLU</th>
                      <th className="py-2 px-3">Nama Barang</th>
                      <th className="py-2 px-3 text-right">Dikirim</th>
                      <th className="py-2 px-3 text-right w-32">Qty Diterima</th>
                      <th className="py-2 px-2 w-9"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {lines.map((line, idx) => {
                      const diff = line.qtyReceived - line.qtySent;
                      return (
                        <tr key={`${line.itemId}-${idx}`} className="hover:bg-slate-50/60">
                          <td className="py-2 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                            <div>{line.barcode || '—'}</div>
                            {line.plu && <div className="text-slate-400">PLU {line.plu}</div>}
                          </td>
                          <td className="py-2 px-3 font-medium text-slate-900">
                            {line.namaBarang}
                            {line.qtySent > 0 && diff !== 0 && (
                              <div className="text-[11px] font-medium text-amber-700 mt-0.5">
                                Selisih: {diff > 0 ? `+${diff}` : diff} pcs
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                            {line.qtySent > 0 ? line.qtySent : '—'}
                          </td>
                          <td className="py-2 px-3 text-right">
                            <input
                              type="text"
                              inputMode="numeric"
                              value={qtyDrafts[idx] ?? String(line.qtyReceived)}
                              onChange={(e) => handleQtyChange(idx, e.target.value)}
                              aria-label={`Qty diterima ${line.namaBarang}`}
                              className="w-24 px-2 py-1 text-right font-mono font-semibold bg-emerald-50/60 border border-emerald-300 rounded focus:bg-white focus:outline-none focus:border-emerald-700"
                            />
                          </td>
                          <td className="py-2 px-2 text-right">
                            {line.qtySent === 0 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveLine(idx)}
                                className="text-slate-400 hover:text-red-600 p-1"
                                aria-label={`Hapus ${line.namaBarang}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Quick Add SKU row (useful when shipment has empty itemsSummary or extra item) */}
            {catalogItems.length > 0 && (
              <div className="p-3 bg-slate-50/70 border-t border-slate-200 flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={pickSkuId}
                  onChange={(e) => setPickSkuId(e.target.value)}
                  className="flex-1 min-w-[180px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg"
                >
                  {catalogItems.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.namaBarang} ({c.plu || c.barcode || 'SKU'})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  inputMode="numeric"
                  value={pickQtyInput}
                  onChange={(e) => setPickQtyInput(e.target.value.replace(/[^\d]/g, ''))}
                  placeholder="Qty"
                  className="w-20 px-2.5 py-1.5 font-mono text-right bg-white border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  onClick={handleAddLine}
                  className="inline-flex items-center gap-1 px-3 py-1.5 font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah Barang
                </button>
              </div>
            )}
          </div>

          {hasDiscrepancy && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                Terdapat perbedaan antara jumlah dikirim dan jumlah diterima. Hanya{' '}
                <strong>Qty Diterima</strong> yang akan masuk ke stok Storage Event.
              </span>
            </div>
          )}

          {/* Outcome Info */}
          <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5 text-xs text-emerald-900 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <span>
              {isDirectTokoHandoff ? (
                <>
                  Setelah dikonfirmasi, penerimaan barang dari <strong>Storage Toko</strong> selesai
                  tercatat dan stok <strong>Storage Event</strong> langsung bertambah{' '}
                  <strong>+{totalReceived} pcs</strong>.
                </>
              ) : (
                <>
                  Setelah dikonfirmasi, status pengiriman Transporter otomatis berubah menjadi{' '}
                  <strong>Selesai (100%)</strong> dan stok <strong>Storage Event</strong> langsung
                  bertambah <strong>+{totalReceived} pcs</strong>.
                </>
              )}
            </span>
          </div>

          {/* Actions */}
          <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors"
            >
              <PackageCheck className="w-4 h-4" />
              Tinjau Penerimaan &amp; Masukkan Stok Event
            </button>
          </div>
        </form>
      </div>
      <InputReviewModal review={reviewPayload} onClose={() => setReviewPayload(null)} />
      <BarcodeScannerModal
        open={scannerOpen}
        title="Scan Verifikasi Barang Masuk"
        subtitle="Setiap scan menambah +1 pcs qty diterima."
        continuous
        onScan={handleBarcodeScanned}
        onClose={() => setScannerOpen(false)}
      />
    </div>
  );
};
