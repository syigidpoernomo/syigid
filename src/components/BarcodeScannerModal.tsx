import React, { useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { Camera, X, AlertCircle, ScanBarcode } from 'lucide-react';

interface BarcodeScannerModalProps {
  open: boolean;
  title?: string;
  subtitle?: string;
  continuous?: boolean;
  onScan: (decodedText: string) => void;
  onClose: () => void;
}

const SUPPORTED_FORMATS: Html5QrcodeSupportedFormats[] = [
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.QR_CODE,
];

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  open,
  title = 'Pindai Barcode / QR',
  subtitle = 'Arahkan kamera HP ke barcode produk atau label QR.',
  continuous = false,
  onScan,
  onClose,
}) => {
  const reactId = useId().replace(/[:]/g, '');
  const regionId = `barcode-scan-${reactId}`;
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScanRef = useRef<{ code: string; ts: number }>({ code: '', ts: 0 });
  const onScanRef = useRef(onScan);
  const onCloseRef = useRef(onClose);
  const continuousRef = useRef(continuous);
  onScanRef.current = onScan;
  onCloseRef.current = onClose;
  continuousRef.current = continuous;
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [lastDetected, setLastDetected] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    setErrorMsg(null);
    setStarting(true);
    setLastDetected(null);

    const startScanner = async () => {
      try {
        const scanner = new Html5Qrcode(regionId, {
          formatsToSupport: SUPPORTED_FORMATS,
          verbose: false,
        });
        scannerRef.current = scanner;

        await scanner.start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: { width: 250, height: 160 },
          },
          (decodedText) => {
            if (cancelled) return;
            const clean = decodedText.trim();
            if (!clean) return;
            const now = Date.now();
            if (lastScanRef.current.code === clean && now - lastScanRef.current.ts < 1400) {
              return;
            }
            lastScanRef.current = { code: clean, ts: now };
            setLastDetected(clean);
            onScanRef.current(clean);
            if (!continuousRef.current) {
              onCloseRef.current();
            }
          },
          () => {
            // Ignore frame decode misses
          }
        );
        if (!cancelled) setStarting(false);
      } catch (err) {
        if (cancelled) return;
        setStarting(false);
        const msg = err instanceof Error ? err.message : String(err || '');
        if (/permission|denied|notallowed/i.test(msg)) {
          setErrorMsg('Izin kamera ditolak. Izinkan akses kamera di browser lalu coba lagi.');
        } else if (/notfound|no camera/i.test(msg)) {
          setErrorMsg('Kamera tidak ditemukan pada perangkat ini.');
        } else {
          setErrorMsg('Kamera belum dapat dijalankan. Pastikan membuka lewat HTTPS atau perangkat mobile.');
        }
      }
    };

    const timer = window.setTimeout(() => {
      void startScanner();
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      const instance = scannerRef.current;
      scannerRef.current = null;
      if (instance) {
        void instance
          .stop()
          .catch(() => undefined)
          .finally(() => {
            try {
              instance.clear();
            } catch {
              // Already cleared
            }
          });
      }
    };
  }, [open, regionId]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/70"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
              <ScanBarcode className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-slate-900 truncate">{title}</h3>
              <p className="text-[11px] text-slate-500 truncate">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-800 rounded-lg"
            aria-label="Tutup pemindai barcode"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          {errorMsg ? (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          ) : (
            <div className="relative rounded-xl overflow-hidden bg-slate-950 border border-slate-800 min-h-[240px] flex items-center justify-center">
              <div id={regionId} className="w-full" />
              {starting && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white bg-slate-950/80 text-xs">
                  <Camera className="w-6 h-6 opacity-80" />
                  <span>Menyiapkan kamera...</span>
                </div>
              )}
            </div>
          )}

          {lastDetected && (
            <div className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between gap-2">
              <span className="font-medium truncate">
                Terdeteksi: <strong className="font-mono">{lastDetected}</strong>
              </span>
              {continuous && <span className="text-[10px] text-emerald-700 shrink-0">Lanjut scan...</span>}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-slate-500">
              {continuous
                ? 'Mode beruntun: tutup jika selesai.'
                : 'Otomatis menutup setelah terbaca.'}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
