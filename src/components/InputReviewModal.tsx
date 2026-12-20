import React, { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Eye, X } from 'lucide-react';

export interface ReviewMetaField {
  label: string;
  value: string;
  emphasis?: boolean;
}

export interface ReviewLineItem {
  skuLabel: string;
  codeLabel?: string;
  qtyLabel: string;
  extraLabel?: string;
  isWarning?: boolean;
}

export interface ReviewPayload {
  title: string;
  subtitle?: string;
  question?: string;
  metadata?: ReviewMetaField[];
  items?: ReviewLineItem[];
  warnings?: string[];
  confirmLabel?: string;
  cancelLabel?: string;
  confirmTone?: 'slate' | 'emerald' | 'blue' | 'red';
  onConfirm: () => void | Promise<void>;
}

interface InputReviewModalProps {
  review: ReviewPayload | null;
  isSubmitting?: boolean;
  onClose: () => void;
}

export const InputReviewModal: React.FC<InputReviewModalProps> = ({
  review,
  isSubmitting = false,
  onClose,
}) => {
  useEffect(() => {
    if (!review) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [review, isSubmitting, onClose]);

  if (!review) return null;

  const confirmBtnClass =
    review.confirmTone === 'emerald'
      ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
      : review.confirmTone === 'blue'
      ? 'bg-blue-700 hover:bg-blue-800 text-white'
      : review.confirmTone === 'red'
      ? 'bg-red-700 hover:bg-red-800 text-white'
      : 'bg-slate-900 hover:bg-slate-800 text-white';

  const items = review.items || [];
  const metadata = review.metadata || [];
  const warnings = (review.warnings || []).filter(Boolean);

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-900/55 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="input-review-question"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) {
          onClose();
        }
      }}
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 bg-slate-50">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
              <Eye className="w-3.5 h-3.5 text-blue-700 shrink-0" />
              <span className="truncate">{review.title}</span>
            </div>
            <h3
              id="input-review-question"
              className="mt-1 text-lg font-semibold text-slate-900 tracking-tight"
            >
              {review.question || 'Apakah sudah benar?'}
            </h3>
            {review.subtitle && (
              <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">{review.subtitle}</p>
            )}
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Tutup peninjauan"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg disabled:opacity-40 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 overflow-y-auto space-y-4">
          {warnings.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3.5 space-y-1.5 text-xs text-amber-900">
              {warnings.map((w, idx) => (
                <div key={idx} className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {metadata.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2.5 bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs">
              {metadata.map((field, idx) => (
                <div key={`${field.label}-${idx}`} className="min-w-0">
                  <div className="text-[11px] text-slate-500">{field.label}</div>
                  <div
                    className={`mt-0.5 break-words ${
                      field.emphasis
                        ? 'font-mono tabular-nums font-semibold text-slate-900 text-sm'
                        : 'font-medium text-slate-800'
                    }`}
                  >
                    {field.value || '—'}
                  </div>
                </div>
              ))}
            </div>
          )}

          {items.length > 0 && (
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800">Rincian Data yang Akan Disimpan</span>
                <span className="font-mono tabular-nums text-slate-500">{items.length} baris</span>
              </div>
              <div className="max-h-60 overflow-y-auto stock-scroll">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50/70 border-b border-slate-200 text-slate-500">
                      <th className="py-2 px-3 w-10 text-center">No</th>
                      <th className="py-2 px-3">Barang / Item</th>
                      <th className="py-2 px-3 text-right whitespace-nowrap">Jumlah / Nilai</th>
                      {items.some((it) => it.extraLabel) && (
                        <th className="py-2 px-3">Keterangan</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {items.map((item, idx) => (
                      <tr
                        key={`${item.skuLabel}-${idx}`}
                        className={item.isWarning ? 'bg-amber-50/50' : ''}
                      >
                        <td className="py-2 px-3 text-center font-mono tabular-nums text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-3">
                          <div className="font-medium text-slate-900">{item.skuLabel}</div>
                          {item.codeLabel && (
                            <div className="text-[11px] font-mono text-slate-500">
                              {item.codeLabel}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {item.qtyLabel}
                        </td>
                        {items.some((it) => it.extraLabel) && (
                          <td
                            className={`py-2 px-3 ${
                              item.isWarning ? 'text-amber-800 font-medium' : 'text-slate-600'
                            }`}
                          >
                            {item.extraLabel || '—'}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            {review.cancelLabel || 'Periksa Kembali / Ubah'}
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => void review.onConfirm()}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 ${confirmBtnClass}`}
          >
            <CheckCircle2 className="w-4 h-4" />
            {isSubmitting
              ? 'Menyimpan...'
              : review.confirmLabel || 'Ya, Sudah Benar & Simpan'}
          </button>
        </div>
      </div>
    </div>
  );
};
