import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, Edit3, ShieldCheck, X } from 'lucide-react';
import type { BoothReceiptLine, BoothReceiptRecord, OutboundRecord } from '../types/stock';

export interface BoothReceiptCorrectionSubmitPayload {
  receiptId: string;
  updatedQtyByIndex: Record<number, number>;
  reason: string;
  syncOriginOut: boolean;
}

interface BoothReceiptCorrectionModalProps {
  receipt: BoothReceiptRecord | null;
  boothDisplayName: string;
  matchedOutbounds: OutboundRecord[];
  isSubmitting?: boolean;
  onClose: () => void;
  onSubmit: (payload: BoothReceiptCorrectionSubmitPayload) => Promise<void> | void;
}

function findMatchingOutboundForLine(
  line: BoothReceiptLine,
  outbounds: OutboundRecord[]
): OutboundRecord | undefined {
  const norm = (v?: string) => (v || '').trim().toUpperCase();
  return outbounds.find((o) => {
    if (line.itemId && o.itemId === line.itemId) return true;
    if (norm(line.plu) && norm(o.plu) === norm(line.plu)) return true;
    if (norm(line.barcode) && norm(o.barcode) === norm(line.barcode)) return true;
    return false;
  });
}

export const BoothReceiptCorrectionModal: React.FC<BoothReceiptCorrectionModalProps> = ({
  receipt,
  boothDisplayName,
  matchedOutbounds,
  isSubmitting = false,
  onClose,
  onSubmit,
}) => {
  const [qtyInputs, setQtyInputs] = useState<Record<number, string>>({});
  const [reason, setReason] = useState('');
  const [syncOriginOut, setSyncOriginOut] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const hasOriginOutboundMatch =
    Boolean(receipt && receipt.sourceType === 'STORAGE_TOKO' && matchedOutbounds.length > 0);

  useEffect(() => {
    if (!receipt) return;
    const initial: Record<number, string> = {};
    (receipt.items || []).forEach((line, idx) => {
      initial[idx] = String(Math.max(0, Math.round(Number(line.qtyReceived) || 0)));
    });
    setQtyInputs(initial);
    setReason('');
    setSyncOriginOut(receipt.sourceType === 'STORAGE_TOKO' && matchedOutbounds.length > 0);
    setErrorMsg(null);
  }, [receipt, matchedOutbounds.length]);

  const summary = useMemo(() => {
    if (!receipt) {
      return {
        beforeTotal: 0,
        afterTotal: 0,
        deltaTotal: 0,
        changedCount: 0,
        hasInvalidInput: false,
        parsedMap: {} as Record<number, number>,
      };
    }
    let beforeTotal = 0;
    let afterTotal = 0;
    let changedCount = 0;
    let hasInvalidInput = false;
    const parsedMap: Record<number, number> = {};

    (receipt.items || []).forEach((line, idx) => {
      const before = Math.max(0, Math.round(Number(line.qtyReceived) || 0));
      const raw = (qtyInputs[idx] ?? String(before)).trim();
      const parsedNum = Number(raw);
      const isValid = raw !== '' && Number.isFinite(parsedNum) && parsedNum >= 0;
      if (!isValid) hasInvalidInput = true;
      const after = isValid ? Math.round(parsedNum) : before;
      parsedMap[idx] = after;
      beforeTotal += before;
      afterTotal += after;
      if (after !== before) changedCount += 1;
    });

    return {
      beforeTotal,
      afterTotal,
      deltaTotal: afterTotal - beforeTotal,
      changedCount,
      hasInvalidInput,
      parsedMap,
    };
  }, [receipt, qtyInputs]);

  if (!receipt) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (summary.hasInvalidInput) {
      setErrorMsg('Pastikan semua kolom qty diisi angka valid (minimal 0), tidak boleh kosong.');
      return;
    }
    if (summary.changedCount === 0) {
      setErrorMsg('Belum ada angka qty yang diubah.');
      return;
    }
    if (!reason.trim() || reason.trim().length < 3) {
      setErrorMsg('Isi alasan koreksi terlebih dahulu (minimal 3 karakter).');
      return;
    }
    setErrorMsg(null);
    try {
      await onSubmit({
        receiptId: receipt.id,
        updatedQtyByIndex: summary.parsedMap,
        reason: reason.trim(),
        syncOriginOut: hasOriginOutboundMatch && syncOriginOut,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan koreksi.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/55"
      role="dialog"
      aria-modal="true"
      aria-labelledby="booth-correction-title"
    >
      <form
        onSubmit={handleSave}
        className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 bg-amber-50/70">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="p-2 rounded-lg bg-amber-100 text-amber-800 shrink-0">
              <Edit3 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 id="booth-correction-title" className="text-sm font-bold text-slate-900">
                Koreksi Qty Penerimaan Booth
              </h3>
              <p className="text-xs text-slate-600 mt-0.5 break-words">
                <span className="font-mono font-semibold text-slate-900">{receipt.referenceNo}</span>
                {' · '}
                {receipt.sourceName} → {boothDisplayName} ({receipt.receivedDate})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-amber-100/70 shrink-0"
            aria-label="Tutup modal koreksi"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
            <ShieldCheck className="w-4 h-4 shrink-0 text-amber-700" />
            <span>
              Akses terbatas: hanya <strong>Developer</strong>, <strong>Admin PIC Event</strong>,
              dan <strong>PIC Storage Toko</strong>. Setiap koreksi dicatat otomatis ke riwayat.
            </span>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-900">
              <AlertTriangle className="w-4 h-4 shrink-0 text-red-600 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Line items */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="bg-slate-50 px-3.5 py-2 border-b border-slate-200 grid grid-cols-12 text-[11px] font-semibold text-slate-600">
              <div className="col-span-6 sm:col-span-7">Barang</div>
              <div className="col-span-2 text-center">Lama</div>
              <div className="col-span-4 sm:col-span-3 text-right">Qty Benar</div>
            </div>
            <div className="divide-y divide-slate-200">
              {(receipt.items || []).map((line, idx) => {
                const before = Math.max(0, Math.round(Number(line.qtyReceived) || 0));
                const after = summary.parsedMap[idx] ?? before;
                const delta = after - before;
                const matchedOut = findMatchingOutboundForLine(line, matchedOutbounds);
                return (
                  <div
                    key={`${line.itemId || line.plu || idx}-${idx}`}
                    className={`px-3.5 py-3 grid grid-cols-12 items-center gap-2 text-xs ${
                      delta !== 0 ? 'bg-amber-50/40' : 'bg-white'
                    }`}
                  >
                    <div className="col-span-6 sm:col-span-7 min-w-0">
                      <div className="font-medium text-slate-900 break-words">
                        {line.namaBarang}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {[line.plu ? `PLU ${line.plu}` : '', line.barcode || '']
                          .filter(Boolean)
                          .join(' · ') || '—'}
                      </div>
                      {matchedOut && (
                        <div className="text-[10px] text-blue-700 mt-0.5">
                          OUT Toko terkait: {matchedOut.qty} pcs ({matchedOut.dateSlot})
                        </div>
                      )}
                    </div>
                    <div className="col-span-2 text-center font-mono text-slate-600">
                      {before} pcs
                    </div>
                    <div className="col-span-4 sm:col-span-3 flex flex-col items-end gap-1">
                      <input
                        type="number"
                        min={0}
                        step={1}
                        inputMode="numeric"
                        value={qtyInputs[idx] ?? String(before)}
                        onChange={(e) => {
                          setQtyInputs((prev) => ({ ...prev, [idx]: e.target.value }));
                          if (errorMsg) setErrorMsg(null);
                        }}
                        className={`w-24 px-2.5 py-1.5 text-right font-mono text-xs border rounded-lg focus:outline-none focus:ring-2 ${
                          delta !== 0
                            ? 'border-amber-400 bg-white focus:ring-amber-300 font-bold text-slate-900'
                            : 'border-slate-300 bg-white focus:ring-slate-300 text-slate-800'
                        }`}
                      />
                      <span
                        className={`text-[10px] font-mono font-semibold ${
                          delta === 0
                            ? 'text-slate-400'
                            : delta > 0
                            ? 'text-emerald-700'
                            : 'text-red-700'
                        }`}
                      >
                        {delta === 0 ? 'Tetap' : `${delta > 0 ? '+' : ''}${delta} pcs`}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Sync option with Storage Toko / Dashboard OUT */}
          {hasOriginOutboundMatch && (
            <label className="flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-3 text-xs text-blue-950 cursor-pointer">
              <input
                type="checkbox"
                checked={syncOriginOut}
                onChange={(e) => setSyncOriginOut(e.target.checked)}
                className="mt-0.5 rounded border-blue-400 text-blue-700 focus:ring-blue-500"
              />
              <span className="space-y-0.5">
                <span className="font-semibold block">
                  Sekaligus sesuaikan angka Barang Keluar (OUT) di Dashboard / Storage Toko
                </span>
                <span className="text-[11px] text-blue-900/80 block">
                  Cocok untuk salah ketik kirim (mis. fisik 35 tapi terpencet 36) agar sisa stok
                  Toko dan stok Booth tetap sama-sama akurat.
                </span>
              </span>
            </label>
          )}

          {/* Required reason */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-800">
              Alasan Koreksi <span className="text-red-600">*</span>
            </label>
            <textarea
              rows={2}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="Contoh: Salah pencet qty kirim 36 pcs, fisik sebenarnya 35 pcs"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-300 focus:border-amber-400"
              maxLength={350}
            />
          </div>

          {/* Summary bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 border border-slate-200 px-4 py-2.5 text-xs">
            <div className="text-slate-600">
              Total diterima:{' '}
              <span className="font-mono font-semibold text-slate-900">
                {summary.beforeTotal} pcs
              </span>
              {' → '}
              <span className="font-mono font-bold text-slate-900">{summary.afterTotal} pcs</span>
            </div>
            <div
              className={`font-mono font-bold ${
                summary.deltaTotal === 0
                  ? 'text-slate-500'
                  : summary.deltaTotal > 0
                  ? 'text-emerald-700'
                  : 'text-red-700'
              }`}
            >
              Selisih: {summary.deltaTotal > 0 ? '+' : ''}
              {summary.deltaTotal} pcs ({summary.changedCount} SKU diubah)
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
          >
            <Check className="w-3.5 h-3.5" />
            {isSubmitting ? 'Menyimpan...' : 'Simpan Koreksi'}
          </button>
        </div>
      </form>
    </div>
  );
};
