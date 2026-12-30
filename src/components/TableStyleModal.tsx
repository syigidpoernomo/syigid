import React, { useMemo, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  CheckCircle2,
  Cloud,
  Italic,
  Loader2,
  RotateCcw,
  SlidersHorizontal,
  Type,
  X,
} from 'lucide-react';
import {
  DEFAULT_SECTION_STYLE,
  DEFAULT_TABLE_HEADERS,
  TABLE_COLOR_OPTIONS,
  TABLE_FONT_OPTIONS,
  TABLE_HEADER_FIELDS,
  TABLE_HEADER_MAX_LENGTH,
  TABLE_SIZE_OPTIONS,
  buildSectionClasses,
  resolveHeaderLabel,
  type TableAlignKey,
  type TableHeaderKey,
  type TableSectionStyle,
  type TableStyleConfig,
  type TableWeightKey,
} from '../utils/tableStyle';

interface TableStyleModalProps {
  open: boolean;
  config: TableStyleConfig;
  onChange: (next: TableStyleConfig) => void;
  onSave: () => Promise<void>;
  onClose: () => void;
  isSaving?: boolean;
  hasUnsavedChanges?: boolean;
  saveError?: string | null;
  saveSuccessMessage?: string | null;
}

const ALIGN_OPTIONS: ReadonlyArray<{
  key: TableAlignKey;
  label: string;
  icon: React.ReactNode;
}> = [
  { key: 'default', label: 'Bawaan', icon: null },
  { key: 'left', label: 'Kiri', icon: <AlignLeft className="w-3.5 h-3.5" /> },
  { key: 'center', label: 'Tengah', icon: <AlignCenter className="w-3.5 h-3.5" /> },
  { key: 'right', label: 'Kanan', icon: <AlignRight className="w-3.5 h-3.5" /> },
];

const WEIGHT_OPTIONS: ReadonlyArray<{ key: TableWeightKey; label: string }> = [
  { key: 'default', label: 'Bawaan' },
  { key: 'normal', label: 'Normal' },
  { key: 'medium', label: 'Sedang' },
  { key: 'semibold', label: 'Agak Tebal' },
  { key: 'bold', label: 'Tebal' },
];

const HEADER_GROUPS = [
  'Identitas',
  'Alokasi & Masuk',
  'Keluar & Stok',
  'Audit & Aksi',
] as const;

export const TableStyleModal: React.FC<TableStyleModalProps> = ({
  open,
  config,
  onChange,
  onSave,
  onClose,
  isSaving = false,
  hasUnsavedChanges = false,
  saveError = null,
  saveSuccessMessage = null,
}) => {
  const [activeTab, setActiveTab] = useState<'headers' | 'typography'>('headers');
  const [targetSection, setTargetSection] = useState<'headerStyle' | 'bodyStyle'>('bodyStyle');

  const headerPreviewClass = useMemo(
    () => buildSectionClasses(config.headerStyle, 'header'),
    [config.headerStyle]
  );
  const bodyPreviewClass = useMemo(
    () => buildSectionClasses(config.bodyStyle, 'body'),
    [config.bodyStyle]
  );

  if (!open) return null;

  const sectionStyle: TableSectionStyle = config[targetSection];

  const updateSection = (patch: Partial<TableSectionStyle>) => {
    onChange({
      ...config,
      [targetSection]: {
        ...config[targetSection],
        ...patch,
      },
    });
  };

  const applySectionToBoth = () => {
    const copied = { ...config[targetSection] };
    onChange({
      ...config,
      headerStyle: copied,
      bodyStyle: { ...copied },
    });
  };

  const updateHeader = (key: TableHeaderKey, value: string) => {
    onChange({
      ...config,
      headers: {
        ...config.headers,
        [key]: value,
      },
    });
  };

  const resetAllHeaders = () => {
    onChange({
      ...config,
      headers: { ...DEFAULT_TABLE_HEADERS },
    });
  };

  const resetCurrentSection = () => {
    onChange({
      ...config,
      [targetSection]: { ...DEFAULT_SECTION_STYLE },
    });
  };

  const resetEverything = () => {
    onChange({
      headers: { ...DEFAULT_TABLE_HEADERS },
      headerStyle: { ...DEFAULT_SECTION_STYLE },
      bodyStyle: { ...DEFAULT_SECTION_STYLE },
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="table-style-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
              <SlidersHorizontal className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3
                id="table-style-modal-title"
                className="text-sm sm:text-base font-semibold text-slate-900 truncate"
              >
                Atur Nama &amp; Tampilan Tabel
              </h3>
              <p className="text-xs text-slate-500 truncate">
                Berlaku langsung untuk semua perangkat · hanya dapat diubah oleh pemilik
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100 transition-colors shrink-0"
            aria-label="Tutup pengaturan tabel"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="px-5 pt-3 border-b border-slate-200 bg-slate-50/70 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('headers')}
            className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'headers'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Nama Kolom
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('typography')}
            className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
              activeTab === 'typography'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Type className="w-3.5 h-3.5" />
            Huruf, Warna &amp; Tata Letak
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {activeTab === 'headers' ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span>
                  Kosongkan kolom jika ingin kembali ke nama bawaan. Untuk mengganti nama produk di dalam baris, klik ikon pensil saat mengarahkan kursor ke nama barang.
                </span>
                <button
                  type="button"
                  onClick={resetAllHeaders}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset Nama
                </button>
              </div>

              <div className="space-y-4">
                {HEADER_GROUPS.map((group) => {
                  const fields = TABLE_HEADER_FIELDS.filter((f) => f.group === group);
                  return (
                    <div key={group} className="space-y-2">
                      <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                        {group}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {fields.map((field) => {
                          const currentValue = config.headers[field.key] ?? '';
                          const isChanged =
                            currentValue.trim() !== '' &&
                            currentValue.trim() !== field.defaultLabel;
                          return (
                            <div key={field.key} className="space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <label
                                  htmlFor={`header-label-${field.key}`}
                                  className="text-[11px] font-medium text-slate-600 truncate"
                                >
                                  Bawaan: {field.defaultLabel}
                                </label>
                                {isChanged && (
                                  <button
                                    type="button"
                                    onClick={() => updateHeader(field.key, field.defaultLabel)}
                                    className="text-[10px] text-blue-700 hover:underline shrink-0"
                                  >
                                    Reset
                                  </button>
                                )}
                              </div>
                              <input
                                id={`header-label-${field.key}`}
                                type="text"
                                maxLength={TABLE_HEADER_MAX_LENGTH}
                                value={currentValue}
                                onChange={(e) => updateHeader(field.key, e.target.value)}
                                placeholder={field.defaultLabel}
                                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <>
              {/* Live Mini Preview */}
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-500">
                  Pratinjau Langsung
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold text-[11px]">
                      <tr>
                        <th className={`py-2 px-3 border-r border-slate-200 ${headerPreviewClass}`}>
                          {resolveHeaderLabel(config, 'namaBarang')}
                        </th>
                        <th className={`py-2 px-3 border-r border-slate-200 ${headerPreviewClass}`}>
                          {resolveHeaderLabel(config, 'alokasiDcAwal')}
                        </th>
                        <th className={`py-2 px-3 ${headerPreviewClass}`}>
                          {resolveHeaderLabel(config, 'sisa')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="text-xs divide-y divide-slate-200 bg-white">
                      <tr>
                        <td className={`py-2 px-3 border-r border-slate-200 font-medium text-slate-900 ${bodyPreviewClass}`}>
                          Contoh Nama Produk
                        </td>
                        <td className={`py-2 px-3 border-r border-slate-200 text-slate-800 ${bodyPreviewClass}`}>
                          120
                        </td>
                        <td className={`py-2 px-3 font-semibold text-emerald-800 bg-emerald-50/40 ${bodyPreviewClass}`}>
                          85
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Section Selector */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setTargetSection('bodyStyle')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      targetSection === 'bodyStyle'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Isi Tabel (Baris)
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetSection('headerStyle')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      targetSection === 'headerStyle'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Header Kolom (Judul)
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={applySectionToBoth}
                    className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 whitespace-nowrap"
                  >
                    Terapkan ke Keduanya
                  </button>
                  <button
                    type="button"
                    onClick={resetCurrentSection}
                    className="px-2.5 py-1 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                  >
                    Reset Bagian
                  </button>
                </div>
              </div>

              {/* 1. Alignment & Text Style */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-slate-700">Tata Letak / Perataan Huruf</div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {ALIGN_OPTIONS.map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => updateSection({ align: opt.key })}
                        className={`px-2 py-2 text-xs font-medium rounded-lg border inline-flex items-center justify-center gap-1 transition-colors ${
                          sectionStyle.align === opt.key
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {opt.icon}
                        <span>{opt.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-slate-700">Gaya Huruf</div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        updateSection({
                          weight: sectionStyle.weight === 'bold' ? 'default' : 'bold',
                        })
                      }
                      className={`px-3 py-2 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 transition-colors ${
                        sectionStyle.weight === 'bold'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <Bold className="w-3.5 h-3.5" />
                      Tebal
                    </button>
                    <button
                      type="button"
                      onClick={() => updateSection({ italic: !sectionStyle.italic })}
                      className={`px-3 py-2 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 transition-colors ${
                        sectionStyle.italic
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <Italic className="w-3.5 h-3.5" />
                      Miring
                    </button>
                    <button
                      type="button"
                      onClick={() => updateSection({ uppercase: !sectionStyle.uppercase })}
                      className={`px-3 py-2 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 transition-colors ${
                        sectionStyle.uppercase
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      AA
                      <span>Kapital</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* 2. Ketebalan & Ukuran */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-slate-700">Ketebalan Huruf</div>
                  <div className="flex flex-wrap gap-1.5">
                    {WEIGHT_OPTIONS.map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => updateSection({ weight: opt.key })}
                        className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                          sectionStyle.weight === opt.key
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-slate-700">Ukuran Huruf</div>
                  <div className="flex flex-wrap gap-1.5">
                    {TABLE_SIZE_OPTIONS.map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => updateSection({ size: opt.key })}
                        className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                          sectionStyle.size === opt.key
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {opt.label}{' '}
                        <span
                          className={`text-[10px] font-mono ${
                            sectionStyle.size === opt.key ? 'text-slate-300' : 'text-slate-400'
                          }`}
                        >
                          {targetSection === 'headerStyle' ? opt.headerPx : opt.bodyPx}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* 3. Jenis Font */}
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-slate-700">Jenis Font</div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {TABLE_FONT_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => updateSection({ font: opt.key })}
                      className={`px-2.5 py-2 text-left rounded-lg border transition-colors ${
                        sectionStyle.font === opt.key
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className={`text-xs font-semibold truncate ${opt.className}`}>
                        {opt.label}
                      </div>
                      <div
                        className={`text-[10px] mt-0.5 ${
                          sectionStyle.font === opt.key ? 'text-slate-300' : 'text-slate-400'
                        }`}
                      >
                        {opt.tag}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* 4. Warna Huruf */}
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-slate-700">Warna Huruf</div>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {TABLE_COLOR_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => updateSection({ color: opt.key })}
                      className={`px-2.5 py-2 rounded-lg border inline-flex items-center gap-2 text-xs font-medium transition-colors ${
                        sectionStyle.color === opt.key
                          ? 'bg-slate-100 border-slate-900 text-slate-900 ring-1 ring-slate-900'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`w-3.5 h-3.5 rounded-full shrink-0 ${opt.swatchClass}`}
                      />
                      <span className="truncate">{opt.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 space-y-2.5">
          {saveError && (
            <div className="px-3 py-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg">
              {saveError}
            </div>
          )}
          {saveSuccessMessage && !saveError && (
            <div className="px-3 py-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg inline-flex items-center gap-1.5 w-full">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{saveSuccessMessage}</span>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={resetEverything}
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 disabled:opacity-50 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Kembalikan Semua Default
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isSaving}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 disabled:opacity-50 transition-colors"
              >
                {hasUnsavedChanges ? 'Batal' : 'Tutup'}
              </button>
              <button
                type="button"
                onClick={() => void onSave()}
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors"
              >
                {isSaving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Cloud className="w-3.5 h-3.5" />
                )}
                {isSaving ? 'Menyimpan...' : 'Simpan ke Semua Perangkat'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
