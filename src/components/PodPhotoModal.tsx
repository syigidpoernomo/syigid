import React, { useEffect, useRef, useState } from 'react';
import { Camera, Loader2, Trash2, Upload, X } from 'lucide-react';
import type { CourierShipment } from '../types/stock';
import { compressPodPhotoFile, isSafePodPhotoUrl } from '../utils/podPhoto';

interface PodPhotoModalProps {
  shipment: CourierShipment | null;
  defaultActorName?: string;
  onSave: (
    shipment: CourierShipment,
    pod: { dataUrl: string | null; caption: string; takenAt: string; takenBy: string }
  ) => Promise<void> | void;
  onClose: () => void;
}

export const PodPhotoModal: React.FC<PodPhotoModalProps> = ({
  shipment,
  defaultActorName = '',
  onSave,
  onClose,
}) => {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [takenBy, setTakenBy] = useState(defaultActorName || 'Transporter / PIC');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!shipment) {
      setPreviewUrl(null);
      setCaption('');
      setErrMsg(null);
      return;
    }
    setPreviewUrl(isSafePodPhotoUrl(shipment.podPhotoDataUrl) ? shipment.podPhotoDataUrl || null : null);
    setCaption(shipment.podPhotoCaption || '');
    setTakenBy(shipment.podPhotoTakenBy || defaultActorName || shipment.courierName || 'Petugas');
    setErrMsg(null);
  }, [shipment, defaultActorName]);

  if (!shipment) return null;

  const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrMsg(null);
    setBusy(true);
    try {
      const compressed = await compressPodPhotoFile(file);
      setPreviewUrl(compressed);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Gagal memproses foto.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    setSaving(true);
    try {
      await onSave(shipment, {
        dataUrl: previewUrl,
        caption: caption.trim(),
        takenAt: new Date().toISOString(),
        takenBy: takenBy.trim() || defaultActorName || 'Petugas',
      });
      onClose();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Gagal menyimpan foto bukti.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center p-4 bg-slate-900/65"
      role="dialog"
      aria-modal="true"
      aria-label="Foto Bukti Serah Terima"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-emerald-700 text-white flex items-center justify-center shrink-0">
              <Camera className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-slate-900 truncate">
                Foto Bukti Serah Terima
              </h3>
              <p className="text-[11px] font-mono text-slate-500 truncate">
                {shipment.resi} · {shipment.destination.name}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-800 rounded-lg"
            aria-label="Tutup foto bukti"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs">
          {errMsg && (
            <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-red-800">
              {errMsg}
            </div>
          )}

          {/* Hidden file inputs */}
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => void handleFilePicked(e)}
          />
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => void handleFilePicked(e)}
          />

          {previewUrl ? (
            <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
              <img
                src={previewUrl}
                alt="Bukti serah terima"
                className="w-full max-h-72 object-contain bg-slate-950"
              />
              <button
                type="button"
                onClick={() => setPreviewUrl(null)}
                className="absolute top-2 right-2 inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white bg-red-600/90 hover:bg-red-700 rounded-md"
              >
                <Trash2 className="w-3 h-3" />
                Hapus Foto
              </button>
            </div>
          ) : (
            <div className="border-2 border-dashed border-slate-300 rounded-xl p-6 text-center bg-slate-50 space-y-3">
              {busy ? (
                <div className="flex flex-col items-center gap-2 text-slate-600">
                  <Loader2 className="w-6 h-6 animate-spin text-emerald-700" />
                  <span>Mengompres foto agar cepat tersimpan...</span>
                </div>
              ) : (
                <>
                  <Camera className="w-8 h-8 text-slate-400 mx-auto" />
                  <p className="text-slate-600">
                    Ambil foto paket, segel, atau penerima saat barang diserahkan.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      Buka Kamera
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Pilih Galeri
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {previewUrl && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                <Camera className="w-3.5 h-3.5" />
                Foto Ulang
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                <Upload className="w-3.5 h-3.5" />
                Ganti dari Galeri
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Pengambil Foto
              </label>
              <input
                type="text"
                value={takenBy}
                onChange={(e) => setTakenBy(e.target.value)}
                placeholder="Nama kurir / PIC"
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Keterangan (Opsional)
              </label>
              <input
                type="text"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Mis: 2 dus utuh diterima Budi"
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
              />
            </div>
          </div>
        </div>

        <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={saving || busy}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Simpan Bukti
          </button>
        </div>
      </form>
    </div>
  );
};
