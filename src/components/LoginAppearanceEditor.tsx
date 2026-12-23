import React, { useEffect, useRef, useState } from 'react';
import {
  Building2,
  Check,
  KeyRound,
  Loader2,
  Palette,
  RotateCcw,
  Save,
  ShieldCheck,
  Store,
  Type,
  Undo2,
} from 'lucide-react';
import { formatConfigError, isDarkColor } from '../services/lobbyConfigService';
import {
  DEFAULT_LOGIN_CONFIG,
  LOGIN_COLOR_PRESETS,
  sanitizeLoginConfig,
  savePublicLoginConfig,
  type LoginConfig,
} from '../services/loginConfigService';

interface LoginAppearanceEditorProps {
  loginConfig: LoginConfig;
  onChangeLoginConfig: (next: LoginConfig) => void;
  ownerUid?: string;
}

export const LoginAppearanceEditor: React.FC<LoginAppearanceEditorProps> = ({
  loginConfig,
  onChangeLoginConfig,
  ownerUid,
}) => {
  const [draft, setDraft] = useState<LoginConfig>(loginConfig);
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const isDirtyRef = useRef(false);

  useEffect(() => {
    if (!isDirtyRef.current) {
      setDraft(loginConfig);
    }
  }, [loginConfig]);

  const updateField = <K extends keyof LoginConfig>(key: K, value: LoginConfig[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    isDirtyRef.current = true;
    setIsDirty(true);
    setNotice(null);
  };

  const applyPreset = (preset: (typeof LOGIN_COLOR_PRESETS)[number]) => {
    setDraft((prev) => ({
      ...prev,
      panelBgColor: preset.panelBgColor,
      pageBgColor: preset.pageBgColor,
      accentColor: preset.accentColor,
    }));
    isDirtyRef.current = true;
    setIsDirty(true);
    setNotice(null);
  };

  const handleResetDefault = () => {
    setDraft({ ...DEFAULT_LOGIN_CONFIG });
    isDirtyRef.current = true;
    setIsDirty(true);
    setNotice(null);
  };

  const handleDiscard = () => {
    setDraft(loginConfig);
    isDirtyRef.current = false;
    setIsDirty(false);
    setNotice(null);
  };

  const handleSave = async () => {
    if (!ownerUid) {
      setNotice({ type: 'err', text: 'Silakan login sebagai Admin untuk menyimpan tampilan login.' });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const clean = sanitizeLoginConfig(draft);
      const saved = await savePublicLoginConfig(ownerUid, clean);
      isDirtyRef.current = false;
      setIsDirty(false);
      setDraft(saved);
      onChangeLoginConfig(saved);
      setNotice({
        type: 'ok',
        text: 'Tampilan halaman login berhasil disimpan dan langsung berlaku untuk semua perangkat.',
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: formatConfigError(err, 'Gagal menyimpan tampilan halaman login.'),
      });
    } finally {
      setSaving(false);
    }
  };

  const panelIsDark = isDarkColor(draft.panelBgColor);
  const accentIsDark = isDarkColor(draft.accentColor);

  return (
    <div className="space-y-5">
      {/* Header Action Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">Edit Tampilan Halaman Login</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Ubah teks, label tombol, dan warna halaman login yang dilihat semua pengguna sebelum masuk.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isDirty && (
            <button
              type="button"
              onClick={handleDiscard}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              <Undo2 className="w-3.5 h-3.5" />
              Batal
            </button>
          )}
          <button
            type="button"
            onClick={handleResetDefault}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Default
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            Simpan Tampilan Login
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs flex items-center gap-2 ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {notice.type === 'ok' && <Check className="w-4 h-4 shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Form Controls */}
        <div className="xl:col-span-6 space-y-4">
          {/* Color Theme Card */}
          <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Palette className="w-4 h-4 text-slate-500" />
              Palet Warna Halaman Login
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {LOGIN_COLOR_PRESETS.map((preset) => {
                const active =
                  draft.panelBgColor.toLowerCase() === preset.panelBgColor.toLowerCase() &&
                  draft.pageBgColor.toLowerCase() === preset.pageBgColor.toLowerCase();
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className={`flex items-center gap-2 p-2.5 rounded-lg border text-left text-xs font-medium transition-colors ${
                      active
                        ? 'border-slate-900 bg-slate-50 text-slate-900'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className="w-5 h-5 rounded-md border border-black/10 shrink-0"
                      style={{ backgroundColor: preset.panelBgColor }}
                    />
                    <span className="truncate">{preset.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 text-xs">
              <label className="space-y-1.5">
                <span className="font-semibold text-slate-700">Panel Kiri</span>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={draft.panelBgColor}
                    onChange={(e) => updateField('panelBgColor', e.target.value)}
                    className="w-9 h-9 rounded-lg border border-slate-200 cursor-pointer bg-white p-0.5 shrink-0"
                  />
                  <input
                    type="text"
                    maxLength={7}
                    value={draft.panelBgColor}
                    onChange={(e) => updateField('panelBgColor', e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg font-mono text-[11px]"
                  />
                </div>
              </label>

              <label className="space-y-1.5">
                <span className="font-semibold text-slate-700">Latar Halaman</span>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={draft.pageBgColor}
                    onChange={(e) => updateField('pageBgColor', e.target.value)}
                    className="w-9 h-9 rounded-lg border border-slate-200 cursor-pointer bg-white p-0.5 shrink-0"
                  />
                  <input
                    type="text"
                    maxLength={7}
                    value={draft.pageBgColor}
                    onChange={(e) => updateField('pageBgColor', e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg font-mono text-[11px]"
                  />
                </div>
              </label>

              <label className="space-y-1.5">
                <span className="font-semibold text-slate-700">Warna Aksen</span>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={draft.accentColor}
                    onChange={(e) => updateField('accentColor', e.target.value)}
                    className="w-9 h-9 rounded-lg border border-slate-200 cursor-pointer bg-white p-0.5 shrink-0"
                  />
                  <input
                    type="text"
                    maxLength={7}
                    value={draft.accentColor}
                    onChange={(e) => updateField('accentColor', e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg font-mono text-[11px]"
                  />
                </div>
              </label>
            </div>
          </section>

          {/* Left Identity Texts */}
          <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3 text-xs">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Type className="w-4 h-4 text-slate-500" />
              Teks Panel Identitas (Kiri)
            </div>

            <label className="block space-y-1">
              <span className="font-semibold text-slate-700">Nama Brand / Aplikasi</span>
              <input
                type="text"
                maxLength={40}
                value={draft.brandName}
                onChange={(e) => updateField('brandName', e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </label>

            <label className="block space-y-1">
              <span className="font-semibold text-slate-700">Judul Utama</span>
              <input
                type="text"
                maxLength={90}
                value={draft.heroTitle}
                onChange={(e) => updateField('heroTitle', e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </label>

            <label className="block space-y-1">
              <span className="font-semibold text-slate-700">Deskripsi Singkat</span>
              <textarea
                rows={3}
                maxLength={280}
                value={draft.heroSubtitle}
                onChange={(e) => updateField('heroSubtitle', e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg resize-none"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
              <div className="space-y-1.5">
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">Poin Keunggulan 1</span>
                  <input
                    type="text"
                    maxLength={60}
                    value={draft.highlight1Title}
                    onChange={(e) => updateField('highlight1Title', e.target.value)}
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-lg"
                  />
                </label>
                <textarea
                  rows={2}
                  maxLength={180}
                  value={draft.highlight1Desc}
                  onChange={(e) => updateField('highlight1Desc', e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-200 rounded-lg resize-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700">Poin Keunggulan 2</span>
                  <input
                    type="text"
                    maxLength={60}
                    value={draft.highlight2Title}
                    onChange={(e) => updateField('highlight2Title', e.target.value)}
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-lg"
                  />
                </label>
                <textarea
                  rows={2}
                  maxLength={180}
                  value={draft.highlight2Desc}
                  onChange={(e) => updateField('highlight2Desc', e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-200 rounded-lg resize-none"
                />
              </div>
            </div>
          </section>

          {/* Right Form Texts */}
          <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3 text-xs">
            <div className="text-sm font-bold text-slate-900">Teks Formulir Login (Kanan)</div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="font-semibold text-slate-700">Judul Form</span>
                <input
                  type="text"
                  maxLength={60}
                  value={draft.formTitle}
                  onChange={(e) => updateField('formTitle', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-semibold text-slate-700">Label Tombol Login</span>
                <input
                  type="text"
                  maxLength={40}
                  value={draft.buttonLabel}
                  onChange={(e) => updateField('buttonLabel', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="font-semibold text-slate-700">Petunjuk Form</span>
              <textarea
                rows={2}
                maxLength={200}
                value={draft.formSubtitle}
                onChange={(e) => updateField('formSubtitle', e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg resize-none"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="font-semibold text-slate-700">Label Kode Toko</span>
                <input
                  type="text"
                  maxLength={60}
                  value={draft.codeLabel}
                  onChange={(e) => updateField('codeLabel', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-semibold text-slate-700">Placeholder Kode Toko</span>
                <input
                  type="text"
                  maxLength={60}
                  value={draft.codePlaceholder}
                  onChange={(e) => updateField('codePlaceholder', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="font-semibold text-slate-700">Catatan Bawah</span>
              <textarea
                rows={2}
                maxLength={240}
                value={draft.footerNote}
                onChange={(e) => updateField('footerNote', e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg resize-none"
              />
            </label>
          </section>
        </div>

        {/* Right: Live Preview */}
        <div className="xl:col-span-6 xl:sticky xl:top-24 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600 px-1">
            <span>Pratinjau Langsung</span>
            {isDirty && <span className="text-amber-700">Ada perubahan belum disimpan</span>}
          </div>

          <div
            className="rounded-2xl border border-slate-200 p-4 sm:p-6 transition-colors"
            style={{ backgroundColor: draft.pageBgColor }}
          >
            <div className="grid grid-cols-1 md:grid-cols-12 bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
              <div
                className={`md:col-span-5 p-5 flex flex-col justify-between gap-6 transition-colors ${
                  panelIsDark ? 'text-white' : 'text-slate-900'
                }`}
                style={{ backgroundColor: draft.panelBgColor }}
              >
                <div className="space-y-4">
                  <div className="inline-flex items-center gap-2">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center border ${
                        panelIsDark
                          ? 'bg-white/10 border-white/15'
                          : 'bg-slate-900/5 border-slate-900/10'
                      }`}
                    >
                      <Store className="w-4 h-4" />
                    </div>
                    <span className="text-xs font-bold tracking-tight truncate">
                      {draft.brandName || DEFAULT_LOGIN_CONFIG.brandName}
                    </span>
                  </div>

                  <div className="space-y-2">
                    <div className="text-lg font-bold tracking-tight leading-snug">
                      {draft.heroTitle || DEFAULT_LOGIN_CONFIG.heroTitle}
                    </div>
                    <p
                      className={`text-[11px] leading-relaxed ${
                        panelIsDark ? 'text-white/75' : 'text-slate-700'
                      }`}
                    >
                      {draft.heroSubtitle || DEFAULT_LOGIN_CONFIG.heroSubtitle}
                    </p>
                  </div>
                </div>

                <div
                  className={`space-y-2.5 pt-3 border-t text-[10px] ${
                    panelIsDark ? 'border-white/10 text-white/80' : 'border-slate-900/10 text-slate-700'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold">{draft.highlight1Title}</div>
                      <div className="opacity-85">{draft.highlight1Desc}</div>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <Building2 className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold">{draft.highlight2Title}</div>
                      <div className="opacity-85">{draft.highlight2Desc}</div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="md:col-span-7 p-5 flex flex-col justify-center space-y-4">
                <div>
                  <div className="text-sm font-bold text-slate-900">{draft.formTitle}</div>
                  <p className="text-[11px] text-slate-500 mt-0.5">{draft.formSubtitle}</p>
                </div>

                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-slate-700">{draft.codeLabel}</div>
                  <div className="relative">
                    <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <div className="w-full pl-8 pr-3 py-2 text-[11px] text-slate-400 bg-slate-50 border border-slate-300 rounded-lg truncate">
                      {draft.codePlaceholder}
                    </div>
                  </div>
                </div>

                <div
                  className={`w-full py-2.5 px-3 rounded-lg text-center text-xs font-semibold ${
                    accentIsDark ? 'text-white' : 'text-slate-900'
                  }`}
                  style={{ backgroundColor: draft.accentColor }}
                >
                  {draft.buttonLabel}
                </div>

                <p className="text-[10px] text-slate-400 leading-relaxed">{draft.footerNote}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
