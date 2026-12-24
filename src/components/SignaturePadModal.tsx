import React, { useEffect, useRef, useState } from 'react';
import { Check, Eraser, PenLine, X } from 'lucide-react';

interface SignaturePadModalProps {
  open: boolean;
  title: string;
  signerLabel: string;
  initialSignerName?: string;
  initialDataUrl?: string;
  onSave: (result: { dataUrl: string; signerName: string }) => void;
  onClose: () => void;
}

const LOGICAL_WIDTH = 480;
const LOGICAL_HEIGHT = 180;

export const SignaturePadModal: React.FC<SignaturePadModalProps> = ({
  open,
  title,
  signerLabel,
  initialSignerName = '',
  initialDataUrl = '',
  onSave,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const [hasInk, setHasInk] = useState(false);
  const [signerName, setSignerName] = useState(initialSignerName);

  const resetCanvasToWhite = (ctx: CanvasRenderingContext2D) => {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.restore();
  };

  useEffect(() => {
    if (!open) return;
    setSignerName(initialSignerName);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(LOGICAL_WIDTH * dpr);
    canvas.height = Math.round(LOGICAL_HEIGHT * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    resetCanvasToWhite(ctx);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    let cancelled = false;
    if (initialDataUrl) {
      const img = new Image();
      img.onload = () => {
        if (cancelled) return;
        ctx.drawImage(img, 0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
        setHasInk(true);
      };
      img.src = initialDataUrl;
    } else {
      setHasInk(false);
    }
    return () => {
      cancelled = true;
    };
  }, [open, initialSignerName, initialDataUrl]);

  if (!open) return null;

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = LOGICAL_WIDTH / Math.max(1, rect.width);
    const scaleY = LOGICAL_HEIGHT / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getPoint(e);
    lastPointRef.current = pt;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.beginPath();
    ctx.fillStyle = '#0f172a';
    ctx.arc(pt.x, pt.y, 1.3, 0, Math.PI * 2);
    ctx.fill();
    setHasInk(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx || !lastPointRef.current) return;
    const pt = getPoint(e);
    ctx.beginPath();
    ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    lastPointRef.current = pt;
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
    lastPointRef.current = null;
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    resetCanvasToWhite(ctx);
    setHasInk(false);
  };

  const handleSave = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!hasInk) {
      onSave({ dataUrl: '', signerName: signerName.trim() });
      return;
    }
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = LOGICAL_WIDTH;
    exportCanvas.height = LOGICAL_HEIGHT;
    const eCtx = exportCanvas.getContext('2d');
    if (!eCtx) return;
    eCtx.fillStyle = '#ffffff';
    eCtx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    eCtx.drawImage(canvas, 0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    const dataUrl = exportCanvas.toDataURL('image/png');
    onSave({ dataUrl, signerName: signerName.trim() });
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-5 bg-slate-900/60"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
              <PenLine className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 truncate">{title}</h3>
              <p className="text-[11px] text-slate-500 truncate">
                Goreskan tanda tangan memakai jari di layar HP atau mouse
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-800 rounded-lg"
            aria-label="Tutup papan tanda tangan"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Nama {signerLabel}
            </label>
            <input
              type="text"
              value={signerName}
              onChange={(e) => setSignerName(e.target.value)}
              placeholder={`Tulis nama lengkap ${signerLabel}`}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
            />
          </div>

          <div className="space-y-1.5">
            <div className="relative rounded-xl border-2 border-dashed border-slate-300 bg-white overflow-hidden">
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="w-full h-[180px] block touch-none cursor-crosshair select-none"
              />
              <div className="pointer-events-none absolute inset-x-6 bottom-6 border-b border-slate-300" />
              {!hasInk && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-400">
                  Tanda tangan di sini
                </div>
              )}
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>{hasInk ? 'Tanda tangan siap disimpan.' : 'Kanvas masih kosong.'}</span>
              <button
                type="button"
                onClick={handleClear}
                className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:text-red-700"
              >
                <Eraser className="w-3.5 h-3.5" />
                Ulangi
              </button>
            </div>
          </div>
        </div>

        <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
          >
            <Check className="w-3.5 h-3.5" />
            {hasInk ? 'Simpan Tanda Tangan' : 'Kosongkan & Simpan'}
          </button>
        </div>
      </div>
    </div>
  );
};
