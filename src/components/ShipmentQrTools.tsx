import React, { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Html5Qrcode } from 'html5-qrcode';
import {
  QrCode,
  Camera,
  CameraOff,
  Search,
  X,
  Download,
  Printer,
  CheckCircle2,
  AlertTriangle,
  Truck,
  MapPin,
  RotateCcw,
  Zap,
  Clock,
  FileText,
} from 'lucide-react';
import type { CourierShipment, ShipmentStatus } from '../types/stock';

const STATUS_OPTIONS: Array<{ value: ShipmentStatus; label: string; activeClass: string }> = [
  {
    value: 'DISIAPKAN',
    label: 'Disiapkan',
    activeClass: 'bg-slate-900 text-white border-slate-900',
  },
  {
    value: 'DALAM_PERJALANAN',
    label: 'Dikirim',
    activeClass: 'bg-blue-700 text-white border-blue-700',
  },
  {
    value: 'TIBA_TUJUAN',
    label: 'Menunggu PIC',
    activeClass: 'bg-amber-600 text-white border-amber-600',
  },
  {
    value: 'SELESAI',
    label: 'Selesai',
    activeClass: 'bg-emerald-700 text-white border-emerald-700',
  },
];

const STATUS_LABEL_MAP: Record<ShipmentStatus, string> = {
  DISIAPKAN: 'Disiapkan',
  DALAM_PERJALANAN: 'Dikirim',
  TIBA_TUJUAN: 'Menunggu Diterima PIC',
  SELESAI: 'Selesai',
};

function getNextAutoStatus(
  current: ShipmentStatus,
  shipment: CourierShipment,
  canConfirmEventReceipt: boolean
): { nextStatus: ShipmentStatus; reason: string } | null {
  if (current === 'DISIAPKAN') {
    return {
      nextStatus: 'DALAM_PERJALANAN',
      reason: 'Scan QR otomatis: paket diserahkan & mulai dikirim',
    };
  }
  if (current === 'DALAM_PERJALANAN') {
    const destLabel =
      shipment.destinationStorage === 'STORAGE_BOOTH'
        ? 'PIC Storage Booth'
        : 'PIC Storage Event';
    return {
      nextStatus: 'TIBA_TUJUAN',
      reason: `Scan QR otomatis: barang tiba di tujuan · Menunggu diterima ${destLabel}`,
    };
  }
  if (current === 'TIBA_TUJUAN') {
    if (shipment.destinationStorage !== 'STORAGE_BOOTH' && !canConfirmEventReceipt) {
      return null;
    }
    return null;
  }
  return null;
}

function formatKm(km: number): string {
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(km);
}

function getShipmentKm(s: CourierShipment): number | undefined {
  if (typeof s.distanceKm === 'number' && Number.isFinite(s.distanceKm) && s.distanceKm >= 0) {
    return s.distanceKm;
  }
  if (typeof s.kmStart === 'number' && typeof s.kmEnd === 'number' && s.kmEnd >= s.kmStart) {
    return Number((s.kmEnd - s.kmStart).toFixed(1));
  }
  if (typeof s.distanceMeters === 'number' && s.distanceMeters > 0) {
    return Number((s.distanceMeters / 1000).toFixed(1));
  }
  return undefined;
}

/**
 * Extract normalized shipment resi/id from raw QR code text
 * Supports plain resi ("TRP-..."), JSON ({"resi":"TRP-..."}), or URL (?resi=TRP-...)
 */
function extractResiFromScan(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    if (trimmed.startsWith('{')) {
      const parsed = JSON.parse(trimmed) as { resi?: string; id?: string };
      if (parsed.resi) return String(parsed.resi).trim();
      if (parsed.id) return String(parsed.id).trim();
    }
  } catch {
    // ignore JSON parse failure
  }
  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const url = new URL(trimmed);
      const param = url.searchParams.get('resi') || url.searchParams.get('id');
      if (param) return param.trim();
    }
  } catch {
    // ignore URL parse failure
  }
  return trimmed;
}

interface ShipmentQrScannerModalProps {
  isOpen: boolean;
  shipments: CourierShipment[];
  canConfirmEventReceipt?: boolean;
  canConfirmBoothReceipt?: boolean;
  onClose: () => void;
  onAutoAdvanceStatus: (shipmentId: string, nextStatus: ShipmentStatus, reason: string) => void;
  onOpenConfirmEventReceipt?: (shipment: CourierShipment) => void;
  onPreviewRoute?: (shipmentId: string) => void;
  onOpenSuratJalan?: (shipment: CourierShipment) => void;
}

export const ShipmentQrScannerModal: React.FC<ShipmentQrScannerModalProps> = ({
  isOpen,
  shipments,
  canConfirmEventReceipt = true,
  canConfirmBoothReceipt = false,
  onClose,
  onAutoAdvanceStatus,
  onOpenConfirmEventReceipt,
  onPreviewRoute,
  onOpenSuratJalan,
}) => {
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [autoAdvanceFeedback, setAutoAdvanceFeedback] = useState<string | null>(null);
  const [matchedShipmentId, setMatchedShipmentId] = useState<string | null>(null);
  const [notFoundMsg, setNotFoundMsg] = useState<string | null>(null);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const scannerRegionId = 'shipment-qr-reader-region';

  const matchedShipment = matchedShipmentId
    ? shipments.find((s) => s.id === matchedShipmentId) || null
    : null;

  const stopCamera = useCallback(async () => {
    const instance = scannerRef.current;
    scannerRef.current = null;
    if (instance) {
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
      } catch {
        // ignore stop errors
      }
      try {
        instance.clear();
      } catch {
        // ignore clear errors
      }
    }
    setCameraActive(false);
  }, []);

  const lookupShipment = useCallback(
    (rawText: string) => {
      const normalized = extractResiFromScan(rawText);
      if (!normalized) return;
      const needle = normalized.toUpperCase();
      const found = shipments.find(
        (s) =>
          s.resi.trim().toUpperCase() === needle ||
          s.id.trim().toUpperCase() === needle
      );
      if (found) {
        setMatchedShipmentId(found.id);
        setNotFoundMsg(null);
        setAutoAdvanceFeedback(null);

        const transition = getNextAutoStatus(found.status, found, canConfirmEventReceipt);
        if (transition) {
          onAutoAdvanceStatus(found.id, transition.nextStatus, transition.reason);
          setAutoAdvanceFeedback(
            `Status otomatis diperbarui: ${STATUS_LABEL_MAP[found.status]} → ${
              STATUS_LABEL_MAP[transition.nextStatus]
            }`
          );
        } else if (found.status === 'TIBA_TUJUAN') {
          const isBoothDest = found.destinationStorage === 'STORAGE_BOOTH';
          const canConfirmThis = isBoothDest ? canConfirmBoothReceipt : canConfirmEventReceipt;
          setAutoAdvanceFeedback(
            canConfirmThis
              ? `Barang siap dicek & dikonfirmasi masuk oleh ${
                  isBoothDest ? 'PIC Booth' : 'PIC Storage Event'
                }.`
              : `Barang tiba di tujuan — status menunggu konfirmasi diterima oleh ${
                  isBoothDest ? 'PIC Storage Booth' : 'PIC Storage Event'
                }.`
          );
        } else {
          setAutoAdvanceFeedback('Pengiriman ini sudah berstatus Selesai & diterima PIC.');
        }
      } else {
        setMatchedShipmentId(null);
        setAutoAdvanceFeedback(null);
        setNotFoundMsg(`Resi "${normalized}" tidak ditemukan pada daftar pengiriman.`);
      }
    },
    [shipments, onAutoAdvanceStatus, canConfirmEventReceipt, canConfirmBoothReceipt]
  );

  const startCamera = useCallback(async () => {
    setCameraError(null);
    setNotFoundMsg(null);
    await stopCamera();

    try {
      const html5Qr = new Html5Qrcode(scannerRegionId);
      scannerRef.current = html5Qr;
      setCameraActive(true);

      await html5Qr.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          lookupShipment(decodedText);
          void stopCamera();
        },
        () => {
          // ignore per-frame scan misses
        }
      );
    } catch (err) {
      await stopCamera();
      const message = err instanceof Error ? err.message : String(err);
      if (message.toLowerCase().includes('permission') || message.toLowerCase().includes('notallowed')) {
        setCameraError(
          'Izin kamera ditolak browser. Aktifkan izin kamera atau gunakan pencarian resi manual di bawah.'
        );
      } else {
        setCameraError(
          'Kamera tidak tersedia pada perangkat ini. Anda tetap dapat memasukkan nomor resi atau menggunakan scanner barcode USB di bawah.'
        );
      }
    }
  }, [lookupShipment, stopCamera]);

  useEffect(() => {
    if (!isOpen) {
      void stopCamera();
      return;
    }
    setManualCode('');
    setAutoAdvanceFeedback(null);
    setMatchedShipmentId(null);
    setNotFoundMsg(null);
    setCameraError(null);
    return () => {
      void stopCamera();
    };
  }, [isOpen, stopCamera]);

  if (!isOpen) return null;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    lookupShipment(manualCode);
    setManualCode('');
  };

  const km = matchedShipment ? getShipmentKm(matchedShipment) : undefined;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-scanner-modal-title"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-700 text-white flex items-center justify-center shrink-0">
              <QrCode className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 id="qr-scanner-modal-title" className="text-sm font-semibold text-slate-900">
                Scan QR Pengiriman
              </h2>
              <p className="text-xs text-slate-500">
                Pindai QR resi untuk memajukan status secara otomatis atau cek detail
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              void stopCamera();
              onClose();
            }}
            className="p-1.5 text-slate-400 hover:text-slate-800 rounded-lg"
            aria-label="Tutup scanner QR"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Automatic Progression Info Bar */}
          <div className="flex items-start gap-2.5 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl">
            <Zap className="w-4 h-4 mt-0.5 text-blue-700 shrink-0" />
            <div>
              <div className="text-xs font-semibold text-slate-900">
                Status Pengiriman Berjalan Otomatis
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Disiapkan → Dikirim → Menunggu Diterima PIC Storage Event → Selesai (setelah dikonfirmasi PIC)
              </div>
            </div>
          </div>

          {/* Camera Region */}
          <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-950">
            <div
              id={scannerRegionId}
              className={`w-full ${cameraActive ? 'min-h-[240px]' : 'h-0 overflow-hidden'}`}
            />
            {!cameraActive && (
              <div className="p-5 text-center bg-slate-50 space-y-2.5">
                <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center mx-auto text-slate-700">
                  <Camera className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-slate-900">
                    Kamera Pemindai QR Code
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Arahkan kamera ke label QR Resi pengiriman (format TRP-...)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void startCamera()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors"
                >
                  <Camera className="w-3.5 h-3.5" />
                  Aktifkan Kamera Scan QR
                </button>
              </div>
            )}
            {cameraActive && (
              <div className="px-3.5 py-2.5 bg-slate-900 flex items-center justify-between gap-2 text-xs text-slate-200">
                <span>Arahkan QR Resi ke kotak kamera...</span>
                <button
                  type="button"
                  onClick={() => void stopCamera()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-slate-700 rounded-md hover:bg-slate-600"
                >
                  <CameraOff className="w-3.5 h-3.5" />
                  Matikan
                </button>
              </div>
            )}
          </div>

          {cameraError && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>{cameraError}</span>
            </div>
          )}

          {/* Manual Resi / Barcode Scanner Input */}
          <form onSubmit={handleManualSubmit} className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              Atau Input / Scan Resi Manual (USB Scanner)
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  placeholder="Contoh: TRP-261214-001"
                  className="w-full pl-8 pr-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>
              <button
                type="submit"
                className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                Scan & Lanjut
              </button>
            </div>
          </form>

          {/* Not Found State */}
          {notFoundMsg && (
            <div className="bg-red-50 border border-red-200 rounded-lg px-3.5 py-3 text-xs text-red-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                <span>{notFoundMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setNotFoundMsg(null);
                  void startCamera();
                }}
                className="inline-flex items-center gap-1 font-medium text-red-900 hover:underline whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3 h-3" />
                Scan Ulang
              </button>
            </div>
          )}

          {/* Matched Shipment Result Card */}
          {matchedShipment && (
            <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50/60">
              <div className="px-4 py-3 bg-emerald-50 border-b border-emerald-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-emerald-950 font-mono truncate">
                      {matchedShipment.resi}
                    </div>
                    <div className="text-[11px] text-emerald-800 font-medium">
                      {autoAdvanceFeedback || 'Data pengiriman ditemukan'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMatchedShipmentId(null);
                    setAutoAdvanceFeedback(null);
                    void startCamera();
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-emerald-900 bg-white border border-emerald-300 rounded-md hover:bg-emerald-100/50 whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  Scan Lain
                </button>
              </div>

              <div className="p-4 space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="text-[11px] text-slate-500">Transporter</div>
                    <div className="font-semibold text-slate-900 mt-0.5 flex items-center gap-1.5">
                      <Truck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{matchedShipment.courierName}</span>
                    </div>
                    {matchedShipment.vehicleLabel && matchedShipment.vehicleLabel !== '-' && (
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {matchedShipment.vehicleLabel}
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Jarak Tempuh</div>
                    <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                      {km !== undefined ? `${formatKm(km)} km` : 'Belum diisi'}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                      {new Date(matchedShipment.createdAt).toLocaleString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-1.5">
                  <div className="text-[11px] text-slate-500 flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-slate-400" />
                    Rute Pengiriman
                  </div>
                  <div className="font-medium text-slate-900">
                    {matchedShipment.origin.name} → {matchedShipment.destination.name}
                  </div>
                  {matchedShipment.itemsSummary.length > 0 && (
                    <div className="pt-1.5 border-t border-slate-100 text-[11px] text-slate-600">
                      Muatan:{' '}
                      {matchedShipment.itemsSummary
                        .map((i) => `${i.namaBarang} (${i.qty} pcs)`)
                        .join(', ')}
                    </div>
                  )}
                </div>

                {/* Automatic Read-Only Status Progress */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-600">
                    Progres Status Otomatis
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {STATUS_OPTIONS.map((opt, idx) => {
                      const currentIdx = STATUS_OPTIONS.findIndex(
                        (item) => item.value === matchedShipment.status
                      );
                      const isCurrent = idx === currentIdx;
                      const isPassed = idx < currentIdx;
                      return (
                        <div
                          key={opt.value}
                          className={`px-2.5 py-2 text-[11px] font-medium rounded-lg border text-center whitespace-nowrap ${
                            isCurrent
                              ? opt.activeClass
                              : isPassed
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-white text-slate-400 border-slate-200'
                          }`}
                        >
                          {opt.label}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Timestamped Status Log */}
                {matchedShipment.logs && matchedShipment.logs.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-1.5">
                    <div className="text-[11px] font-medium text-slate-600 flex items-center gap-1">
                      <Clock className="w-3 h-3 text-slate-400" />
                      Riwayat Perubahan Status
                    </div>
                    <div className="space-y-1 max-h-28 overflow-y-auto">
                      {matchedShipment.logs.map((log) => (
                        <div
                          key={log.id}
                          className="flex items-start justify-between gap-2 text-[11px]"
                        >
                          <span className="text-slate-700">{log.message}</span>
                          <span className="font-mono tabular-nums text-slate-400 whitespace-nowrap shrink-0">
                            {new Date(log.timestamp).toLocaleTimeString('id-ID', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {(onOpenSuratJalan ||
                  (onOpenConfirmEventReceipt &&
                    matchedShipment.status !== 'SELESAI' &&
                    (matchedShipment.destinationStorage === 'STORAGE_BOOTH'
                      ? canConfirmBoothReceipt
                      : canConfirmEventReceipt)) ||
                  (onPreviewRoute &&
                    matchedShipment.origin.lat !== 0 &&
                    matchedShipment.destination.lat !== 0)) && (
                  <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {onOpenConfirmEventReceipt &&
                        matchedShipment.status !== 'SELESAI' &&
                        (matchedShipment.destinationStorage === 'STORAGE_BOOTH'
                          ? canConfirmBoothReceipt
                          : canConfirmEventReceipt) && (
                          <button
                            type="button"
                            onClick={() => {
                              onOpenConfirmEventReceipt(matchedShipment);
                              void stopCamera();
                              onClose();
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {matchedShipment.destinationStorage === 'STORAGE_BOOTH'
                              ? 'Terima Barang (PIC Booth)'
                              : 'Terima Barang (PIC Event)'}
                          </button>
                        )}
                      {onOpenSuratJalan && (
                        <button
                          type="button"
                          onClick={() => {
                            onOpenSuratJalan(matchedShipment);
                            void stopCamera();
                            onClose();
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                        >
                          <FileText className="w-3.5 h-3.5 text-slate-600" />
                          Buka Surat Jalan
                        </button>
                      )}
                    </div>
                    {onPreviewRoute &&
                      matchedShipment.origin.lat !== 0 &&
                      matchedShipment.destination.lat !== 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            onPreviewRoute(matchedShipment.id);
                            void stopCamera();
                            onClose();
                          }}
                          className="text-xs font-medium text-blue-700 hover:underline"
                        >
                          Lihat Rute di Peta →
                        </button>
                      )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface ShipmentQrLabelModalProps {
  shipment: CourierShipment | null;
  onClose: () => void;
}

export const ShipmentQrLabelModal: React.FC<ShipmentQrLabelModalProps> = ({
  shipment,
  onClose,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!shipment) {
      setQrDataUrl(null);
      return;
    }
    let cancelled = false;
    void QRCode.toDataURL(shipment.resi, {
      width: 260,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    }).then((url) => {
      if (!cancelled) setQrDataUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [shipment]);

  if (!shipment) return null;

  const km = getShipmentKm(shipment);

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `QR-${shipment.resi}.png`;
    link.click();
  };

  const handlePrintLabel = () => {
    if (!qrDataUrl) return;
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc) {
      document.body.removeChild(iframe);
      return;
    }

    const escapeHtml = (value: string) =>
      value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    const safeResi = escapeHtml(shipment.resi || '');
    const safeCourier = escapeHtml(shipment.courierName || '');
    const safeVehicle =
      shipment.vehicleLabel && shipment.vehicleLabel !== '-'
        ? ` (${escapeHtml(shipment.vehicleLabel)})`
        : '';
    const safeOrigin = escapeHtml(shipment.origin.name || '');
    const safeDest = escapeHtml(shipment.destination.name || '');
    const safeQrSrc = qrDataUrl.startsWith('data:image/') ? qrDataUrl : '';

    const itemsHtml =
      shipment.itemsSummary.length > 0
        ? shipment.itemsSummary
            .map(
              (i) =>
                `<li>${escapeHtml(i.namaBarang || '')} — <strong>${Math.max(0, Math.round(Number(i.qty) || 0))} pcs</strong></li>`
            )
            .join('')
        : '<li>Muatan umum</li>';

    doc.open();
    doc.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Label QR ${safeResi}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 24px; }
    .card { border: 1.5px solid #0f172a; border-radius: 10px; padding: 20px; max-width: 420px; }
    .head { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #cbd5e1; padding-bottom: 12px; margin-bottom: 14px; }
    .resi { font-family: monospace; font-size: 18px; font-weight: 700; }
    .qr-wrap { text-align: center; margin: 14px 0; }
    .qr-wrap img { width: 190px; height: 190px; }
    .meta { font-size: 12px; line-height: 1.55; }
    .meta strong { color: #0f172a; }
    ul { margin: 6px 0 0 18px; padding: 0; font-size: 12px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="head">
      <div>
        <div style="font-size:11px;color:#64748b;">RESI PENGIRIMAN</div>
        <div class="resi">${safeResi}</div>
      </div>
      <div style="font-size:11px;font-family:monospace;color:#475569;">${new Date(
        shipment.createdAt
      ).toLocaleDateString('id-ID')}</div>
    </div>
    <div class="qr-wrap">
      ${safeQrSrc ? `<img src="${safeQrSrc}" alt="QR ${safeResi}" />` : ''}
    </div>
    <div class="meta">
      <div><strong>Transporter:</strong> ${safeCourier}${safeVehicle}</div>
      <div><strong>Asal:</strong> ${safeOrigin}</div>
      <div><strong>Tujuan:</strong> ${safeDest}</div>
      ${km !== undefined ? `<div><strong>Jarak:</strong> ${escapeHtml(formatKm(km))} km</div>` : ''}
      <div style="margin-top:8px;"><strong>Muatan:</strong></div>
      <ul>${itemsHtml}</ul>
    </div>
  </div>
</body>
</html>`);
    doc.close();

    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => {
        if (document.body.contains(iframe)) {
          document.body.removeChild(iframe);
        }
      }, 1000);
    }, 150);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-label-modal-title"
    >
      <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xl">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 id="qr-label-modal-title" className="text-sm font-semibold text-slate-900">
              QR Code Resi Pengiriman
            </h2>
            <p className="text-xs font-mono text-slate-500">{shipment.resi}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-800 rounded-lg"
            aria-label="Tutup QR Resi"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex flex-col items-center justify-center p-4 bg-slate-50 border border-slate-200 rounded-xl">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`QR Code ${shipment.resi}`}
                className="w-48 h-48 rounded-lg bg-white p-1.5 border border-slate-200"
              />
            ) : (
              <div className="w-48 h-48 rounded-lg bg-slate-100 animate-pulse" />
            )}
            <div className="mt-2.5 font-mono text-sm font-semibold text-slate-900">
              {shipment.resi}
            </div>
            <div className="text-[11px] text-slate-500 text-center mt-0.5">
              {shipment.origin.name} → {shipment.destination.name}
            </div>
          </div>

          <div className="text-xs space-y-1 text-slate-600">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Transporter</span>
              <span className="font-medium text-slate-900 text-right">{shipment.courierName}</span>
            </div>
            {km !== undefined && (
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Jarak</span>
                <span className="font-mono tabular-nums font-medium text-slate-900">
                  {formatKm(km)} km
                </span>
              </div>
            )}
            {shipment.itemsSummary.length > 0 && (
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Muatan</span>
                <span className="font-medium text-slate-900 text-right truncate max-w-[200px]">
                  {shipment.itemsSummary[0].namaBarang} ({shipment.itemsSummary[0].qty} pcs)
                </span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={!qrDataUrl}
              onClick={handleDownloadQr}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              Unduh PNG
            </button>
            <button
              type="button"
              disabled={!qrDataUrl}
              onClick={handlePrintLabel}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5" />
              Cetak Label
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
