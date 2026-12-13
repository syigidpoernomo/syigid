import React, { useEffect, useMemo, useState } from 'react';
import {
  PackageMinus,
  AlertTriangle,
  CheckCircle2,
  Truck,
  Search,
  ArrowUpRight,
} from 'lucide-react';
import type { ComputedStockItem, DateColumnsConfig, OutboundRecord } from '../types/stock';
import { formatIsoToSlot } from '../utils/stockEngine';

interface OutboundPanelProps {
  computedItems: ComputedStockItem[];
  dateConfig: DateColumnsConfig;
  outbounds: OutboundRecord[];
  preselectedItemId?: string | null;
  onRecordOutbound: (payload: {
    itemId: string;
    dateSlot: string;
    qty: number;
    recipient: string;
    notes: string;
    openCourierAfter: boolean;
  }) => void;
  onDispatchCourier: (outbound: OutboundRecord) => void;
}

export const OutboundPanel: React.FC<OutboundPanelProps> = ({
  computedItems,
  dateConfig,
  outbounds,
  preselectedItemId,
  onRecordOutbound,
  onDispatchCourier,
}) => {
  const [selectedItemId, setSelectedItemId] = useState<string>(
    preselectedItemId || computedItems[0]?.id || ''
  );
  const todayIso = new Date().toISOString().slice(0, 10);
  const [dateSlot, setDateSlot] = useState<string>(dateConfig.outDates[0] || formatIsoToSlot(todayIso));
  const [customDateIso, setCustomDateIso] = useState<string>(dateConfig.eventStartDate || todayIso);
  const [qty, setQty] = useState<number>(1);
  const [recipient, setRecipient] = useState('');
  const [notes, setNotes] = useState('');
  const [openCourierAfter, setOpenCourierAfter] = useState(false);
  const [allowOverdraw, setAllowOverdraw] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [historyQuery, setHistoryQuery] = useState('');

  useEffect(() => {
    if (dateSlot !== '__custom__' && !dateConfig.outDates.includes(dateSlot) && dateConfig.outDates[0]) {
      setDateSlot(dateConfig.outDates[0]);
    }
  }, [dateConfig.outDates, dateSlot]);

  useEffect(() => {
    if (preselectedItemId) {
      setSelectedItemId(preselectedItemId);
    } else if (!selectedItemId && computedItems[0]) {
      setSelectedItemId(computedItems[0].id);
    }
  }, [preselectedItemId, computedItems, selectedItemId]);

  const selectedItem = useMemo(
    () => computedItems.find((i) => i.id === selectedItemId),
    [computedItems, selectedItemId]
  );

  const isOverdrawing = Boolean(selectedItem && qty > selectedItem.sisa);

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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem || qty <= 0) return;
    if (isOverdrawing && !allowOverdraw) return;

    const finalDate =
      dateSlot === '__custom__'
        ? formatIsoToSlot(customDateIso || todayIso)
        : dateSlot;
    onRecordOutbound({
      itemId: selectedItem.id,
      dateSlot: finalDate,
      qty: Math.round(qty),
      recipient: recipient.trim() || 'Pengeluaran Gudang',
      notes: notes.trim(),
      openCourierAfter,
    });

    setSuccessMsg(
      `Tercatat ${qty} pcs keluar untuk ${selectedItem.namaBarang} (tanggal ${finalDate}).`
    );
    if (dateSlot === '__custom__') {
      setDateSlot(finalDate);
    }
    setQty(1);
    setNotes('');
    setAllowOverdraw(false);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Fast Outbound Recording Form */}
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
      >
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Catat Barang Keluar (OUT)</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Otomatis menambah kolom OUT pada Kartu Stok, memotong sisa stok, dan menyiapkan surat
            jalan kurir.
          </p>
        </div>

        {successMsg && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5 text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        <div className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Pilih Barang (PLU / Barcode / Nama)
            </label>
            <select
              value={selectedItemId}
              onChange={(e) => {
                setSelectedItemId(e.target.value);
                setAllowOverdraw(false);
              }}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            >
              {computedItems.length === 0 && <option value="">Belum ada SKU di kartu stok</option>}
              {computedItems.map((item) => (
                <option key={item.id} value={item.id}>
                  [{item.plu || item.barcode || 'SKU'}] {item.namaBarang} — Sisa: {item.sisa}
                </option>
              ))}
            </select>
          </div>

          {selectedItem && (
            <div className="grid grid-cols-3 gap-2 bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs">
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
          )}

          <div className="grid grid-cols-2 gap-3">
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
                type="number"
                min={1}
                required
                value={qty}
                onChange={(e) => setQty(Math.max(1, Math.round(Number(e.target.value) || 0)))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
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
                  Peringatan stok: Qty keluar ({qty}) melebihi sisa stok saat ini (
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

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Penerima / Toko Tujuan
            </label>
            <input
              type="text"
              required
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              placeholder="Contoh: Cabang Sudirman / Outlet Bekasi"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>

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

          <label className="flex items-center gap-2.5 text-xs text-slate-700 pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={openCourierAfter}
              onChange={(e) => setOpenCourierAfter(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
            />
            <span>Setelah disimpan, langsung buat data pengiriman</span>
          </label>
        </div>

        <button
          type="submit"
          disabled={!selectedItem || qty <= 0 || (isOverdrawing && !allowOverdraw)}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors"
        >
          <PackageMinus className="w-4 h-4" />
          Catat Barang Keluar
        </button>
      </form>

      {/* Right: Outbound History Ledger */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Riwayat Barang Keluar</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {outbounds.length} transaksi tercatat · Pilih baris untuk diteruskan ke menu Pengiriman
            </p>
          </div>
          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={historyQuery}
              onChange={(e) => setHistoryQuery(e.target.value)}
              placeholder="Cari referensi / penerima..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600"
            />
          </div>
        </div>

        {filteredOutbounds.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <PackageMinus className="w-7 h-7 text-slate-300 mx-auto" />
            <div className="text-sm font-medium text-slate-800">
              Belum ada riwayat barang keluar
            </div>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              Catat pengeluaran barang di formulir sebelah kiri atau unggah file melalui menu
              Input File CSV/Excel.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto stock-scroll">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2.5 px-4">Ref / Slot Tgl</th>
                  <th className="py-2.5 px-4">Barang</th>
                  <th className="py-2.5 px-4 text-right">Qty</th>
                  <th className="py-2.5 px-4">Penerima</th>
                  <th className="py-2.5 px-4 text-right">Pengiriman</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredOutbounds.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 align-top whitespace-nowrap">
                      <div className="font-mono font-medium text-slate-900">{rec.referenceNo}</div>
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                        OUT {rec.dateSlot}
                      </div>
                    </td>
                    <td className="py-3 px-4 align-top">
                      <div className="font-medium text-slate-900">{rec.namaBarang}</div>
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                        PLU {rec.plu || '—'} · {rec.barcode || '—'}
                      </div>
                    </td>
                    <td className="py-3 px-4 align-top text-right font-mono tabular-nums font-semibold text-amber-800 whitespace-nowrap">
                      -{rec.qty} pcs
                    </td>
                    <td className="py-3 px-4 align-top">
                      <div className="text-slate-800">{rec.recipient}</div>
                      {rec.notes && (
                        <div className="text-[11px] text-slate-500 mt-0.5 truncate max-w-[180px]">
                          {rec.notes}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                      {rec.shipmentId ? (
                        <button
                          type="button"
                          onClick={() => onDispatchCourier(rec)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-900"
                        >
                          Lihat Pengiriman
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onDispatchCourier(rec)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 transition-colors"
                        >
                          <Truck className="w-3.5 h-3.5" />
                          Buat Pengiriman
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
