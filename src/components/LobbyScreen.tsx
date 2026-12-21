import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Layers,
  LogOut,
  Pencil,
  RotateCcw,
  ScanBarcode,
  Store,
  Warehouse,
  X,
  Check,
} from 'lucide-react';
import lobbyHeroImg from '../assets/images/lobby_inventory_hero_1797872622715.jpg';
import type { UserProfile } from '../types/multiStorage';
import { GoogleSignInButton } from './GoogleSignInButton';

export type LobbyAccent = 'slate' | 'blue' | 'emerald' | 'rose';

export interface LobbyConfig {
  brandName: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  footerText: string;
  showHeroImage: boolean;
  accent: LobbyAccent;
}

const LOBBY_STORAGE_KEY = 'kartustok_lobby_config_v1';

const DEFAULT_LOBBY_CONFIG: LobbyConfig = {
  brandName: 'EventApp',
  eyebrow: 'Ruang Kerja Event',
  title: 'Stok toko, event, dan booth dalam satu tempat.',
  subtitle:
    'Catat pengiriman, konfirmasi terima barang serentak, dan pantau stok tiap booth tanpa tercampur.',
  footerText: 'Manajemen Stok & Distribusi Event',
  showHeroImage: true,
  accent: 'slate',
};

const ACCENT_STYLES: Record<
  LobbyAccent,
  {
    label: string;
    swatch: string;
    button: string;
    eyebrow: string;
    iconBg: string;
    softBg: string;
  }
> = {
  slate: {
    label: 'Gelap',
    swatch: 'bg-slate-900',
    button: 'bg-slate-900 hover:bg-slate-800 text-white',
    eyebrow: 'text-slate-600',
    iconBg: 'bg-slate-100 text-slate-800',
    softBg: 'from-slate-100 via-slate-50 to-white',
  },
  blue: {
    label: 'Biru',
    swatch: 'bg-blue-700',
    button: 'bg-blue-700 hover:bg-blue-800 text-white',
    eyebrow: 'text-blue-700',
    iconBg: 'bg-blue-50 text-blue-700',
    softBg: 'from-blue-50 via-slate-50 to-white',
  },
  emerald: {
    label: 'Hijau',
    swatch: 'bg-emerald-700',
    button: 'bg-emerald-700 hover:bg-emerald-800 text-white',
    eyebrow: 'text-emerald-700',
    iconBg: 'bg-emerald-50 text-emerald-700',
    softBg: 'from-emerald-50 via-slate-50 to-white',
  },
  rose: {
    label: 'Rose',
    swatch: 'bg-rose-700',
    button: 'bg-rose-700 hover:bg-rose-800 text-white',
    eyebrow: 'text-rose-700',
    iconBg: 'bg-rose-50 text-rose-700',
    softBg: 'from-rose-50 via-slate-50 to-white',
  },
};

function loadLobbyConfig(): LobbyConfig {
  try {
    const raw = localStorage.getItem(LOBBY_STORAGE_KEY);
    if (!raw) return DEFAULT_LOBBY_CONFIG;
    const parsed = JSON.parse(raw) as Partial<LobbyConfig>;
    const accent: LobbyAccent =
      parsed.accent === 'blue' ||
      parsed.accent === 'emerald' ||
      parsed.accent === 'rose' ||
      parsed.accent === 'slate'
        ? parsed.accent
        : 'slate';
    return {
      brandName: (parsed.brandName ?? DEFAULT_LOBBY_CONFIG.brandName).toString().slice(0, 40),
      eyebrow: (parsed.eyebrow ?? DEFAULT_LOBBY_CONFIG.eyebrow).toString().slice(0, 50),
      title: (parsed.title ?? DEFAULT_LOBBY_CONFIG.title).toString().slice(0, 120),
      subtitle: (parsed.subtitle ?? DEFAULT_LOBBY_CONFIG.subtitle).toString().slice(0, 220),
      footerText: (parsed.footerText ?? DEFAULT_LOBBY_CONFIG.footerText).toString().slice(0, 80),
      showHeroImage:
        typeof parsed.showHeroImage === 'boolean'
          ? parsed.showHeroImage
          : DEFAULT_LOBBY_CONFIG.showHeroImage,
      accent,
    };
  } catch {
    return DEFAULT_LOBBY_CONFIG;
  }
}

interface LobbyScreenProps {
  isSignedIn: boolean;
  signingIn: boolean;
  isPendingRole: boolean;
  userProfile: UserProfile | null;
  authError: string | null;
  eventName?: string;
  onSignIn: () => void;
  onSignOut: () => void;
  onContinueLocal?: () => void;
  startInEditMode?: boolean;
  onBackToApp?: () => void;
}

const HIGHLIGHTS = [
  {
    icon: Warehouse,
    title: 'Storage Toko',
    desc: 'Stok utama, barang keluar, dan surat jalan.',
  },
  {
    icon: Store,
    title: 'Event & Booth Terpisah',
    desc: 'Otomatis memisahkan barang sesuai booth dan brand.',
  },
  {
    icon: ScanBarcode,
    title: 'Barcode & Serentak',
    desc: 'Cari cepat dan konfirmasi banyak dokumen sekaligus.',
  },
];

export const LobbyScreen: React.FC<LobbyScreenProps> = ({
  isSignedIn,
  signingIn,
  isPendingRole,
  userProfile,
  authError,
  eventName,
  onSignIn,
  onSignOut,
  onContinueLocal,
  startInEditMode = false,
  onBackToApp,
}) => {
  const [config, setConfig] = useState<LobbyConfig>(() => loadLobbyConfig());
  const [draft, setDraft] = useState<LobbyConfig>(config);
  const [isEditing, setIsEditing] = useState<boolean>(startInEditMode);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (!savedNotice) return;
    const t = setTimeout(() => setSavedNotice(false), 2500);
    return () => clearTimeout(t);
  }, [savedNotice]);

  const activeConfig = isEditing ? draft : config;
  const accent = ACCENT_STYLES[activeConfig.accent] || ACCENT_STYLES.slate;

  const openEditor = () => {
    setDraft(config);
    setIsEditing(true);
  };

  const handleSave = () => {
    const cleaned: LobbyConfig = {
      brandName: draft.brandName.trim() || DEFAULT_LOBBY_CONFIG.brandName,
      eyebrow: draft.eyebrow.trim() || DEFAULT_LOBBY_CONFIG.eyebrow,
      title: draft.title.trim() || DEFAULT_LOBBY_CONFIG.title,
      subtitle: draft.subtitle.trim() || DEFAULT_LOBBY_CONFIG.subtitle,
      footerText: draft.footerText.trim() || DEFAULT_LOBBY_CONFIG.footerText,
      showHeroImage: draft.showHeroImage,
      accent: draft.accent,
    };
    setConfig(cleaned);
    setDraft(cleaned);
    try {
      localStorage.setItem(LOBBY_STORAGE_KEY, JSON.stringify(cleaned));
    } catch {
      // ignore storage quota errors
    }
    setIsEditing(false);
    setSavedNotice(true);
  };

  const handleResetDefault = () => {
    setDraft(DEFAULT_LOBBY_CONFIG);
    setConfig(DEFAULT_LOBBY_CONFIG);
    try {
      localStorage.removeItem(LOBBY_STORAGE_KEY);
    } catch {
      // ignore
    }
    setSavedNotice(true);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Compact Top Bar */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-5xl mx-auto h-16 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
              style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
            >
              {activeConfig.brandName}
            </span>
            {eventName && (
              <span className="hidden sm:inline text-xs text-slate-400 truncate max-w-[220px]">
                / {eventName}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={isEditing ? () => setIsEditing(false) : openEditor}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              {isEditing ? (
                <>
                  <X className="w-3.5 h-3.5" />
                  Tutup Edit
                </>
              ) : (
                <>
                  <Pencil className="w-3.5 h-3.5" />
                  Edit Tampilan
                </>
              )}
            </button>
            {onBackToApp ? (
              <button
                type="button"
                onClick={onBackToApp}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${accent.button}`}
              >
                <ArrowRight className="w-3.5 h-3.5" />
                Kembali ke Aplikasi
              </button>
            ) : isSignedIn ? (
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                Keluar
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                disabled={signingIn}
                className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-lg disabled:opacity-50 transition-colors whitespace-nowrap ${accent.button}`}
              >
                {signingIn ? 'Memuat...' : 'Masuk Google'}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Subtle Save Feedback */}
      {savedNotice && (
        <div className="max-w-5xl w-full mx-auto px-4 sm:px-6 pt-3">
          <div className="px-3.5 py-2 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg inline-flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5 text-emerald-700" />
            Tampilan lobby tersimpan di perangkat ini.
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 flex flex-col justify-center">
        <div className="max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12">
          <div
            className={`grid grid-cols-1 gap-8 items-start ${
              isEditing ? 'lg:grid-cols-12' : ''
            }`}
          >
            {/* Lobby Preview Canvas */}
            <div className={isEditing ? 'lg:col-span-8 space-y-8' : 'space-y-10'}>
              <div
                className={`bg-white border border-slate-200 rounded-2xl overflow-hidden grid grid-cols-1 ${
                  activeConfig.showHeroImage ? 'md:grid-cols-12' : ''
                }`}
              >
                {/* Left Copy & Action */}
                <div
                  className={`${
                    activeConfig.showHeroImage ? 'md:col-span-7' : ''
                  } p-7 sm:p-10 flex flex-col justify-center space-y-6 bg-gradient-to-br ${accent.softBg}`}
                >
                  <div className="space-y-3">
                    <p className={`text-xs font-semibold tracking-wide uppercase ${accent.eyebrow}`}>
                      {activeConfig.eyebrow}
                    </p>
                    <h1
                      className={`font-bold tracking-tight text-slate-900 leading-[1.18] text-balance ${
                        isEditing ? 'text-2xl sm:text-3xl' : 'text-3xl sm:text-4xl'
                      }`}
                      style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
                    >
                      {activeConfig.title}
                    </h1>
                    <p className="text-sm text-slate-600 leading-relaxed max-w-md">
                      {activeConfig.subtitle}
                    </p>
                  </div>

                  {isPendingRole && userProfile ? (
                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-3 max-w-md">
                      <div className="flex items-start gap-2.5">
                        <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                        <div className="space-y-1 min-w-0">
                          <h2 className="text-xs font-semibold text-slate-900">
                            Akun Menunggu Penetapan Role
                          </h2>
                          <p className="text-xs text-slate-600 leading-relaxed">
                            Masuk sebagai <strong>{userProfile.displayName}</strong> (
                            <span className="break-all">{userProfile.email}</span>). Hubungi Admin
                            Utama untuk mengaktifkan akses Anda.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={onSignOut}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-amber-300 rounded-lg hover:bg-amber-100/60 transition-colors"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        Ganti Akun Google
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3 max-w-sm">
                      <GoogleSignInButton onClick={onSignIn} disabled={signingIn} />

                      {authError && (
                        <div
                          role="alert"
                          className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 leading-relaxed"
                        >
                          {authError}
                        </div>
                      )}

                      {onContinueLocal && (
                        <div>
                          <button
                            type="button"
                            onClick={onContinueLocal}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors"
                          >
                            <span>Lanjut tampilan lokal tanpa login</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Right Image */}
                {activeConfig.showHeroImage && (
                  <div className="md:col-span-5 min-h-[220px] md:min-h-[340px] bg-slate-100 relative overflow-hidden">
                    <img
                      src={lobbyHeroImg}
                      alt="Ilustrasi area kerja dan pemindaian stok barang event"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
              </div>

              {/* Clean 3-Item Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 px-1">
                {HIGHLIGHTS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.title} className="flex items-start gap-3">
                      <div
                        className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${accent.iconBg}`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="space-y-0.5 min-w-0">
                        <h3 className="text-sm font-semibold text-slate-900">{item.title}</h3>
                        <p className="text-xs text-slate-600 leading-relaxed">{item.desc}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Direct Live Editor Panel */}
            {isEditing && (
              <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-slate-600" />
                    <h2 className="text-sm font-semibold text-slate-900">Edit Langsung Lobby</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsEditing(false)}
                    className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
                    aria-label="Tutup editor"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-3 text-xs">
                  <label className="block space-y-1">
                    <span className="font-medium text-slate-700">Nama Aplikasi</span>
                    <input
                      type="text"
                      value={draft.brandName}
                      onChange={(e) => setDraft((p) => ({ ...p, brandName: e.target.value }))}
                      maxLength={40}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-slate-900/15"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="font-medium text-slate-700">Label Kecil</span>
                    <input
                      type="text"
                      value={draft.eyebrow}
                      onChange={(e) => setDraft((p) => ({ ...p, eyebrow: e.target.value }))}
                      maxLength={50}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-slate-900/15"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="font-medium text-slate-700">Judul Utama</span>
                    <textarea
                      rows={2}
                      value={draft.title}
                      onChange={(e) => setDraft((p) => ({ ...p, title: e.target.value }))}
                      maxLength={120}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-slate-900/15 resize-none"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="font-medium text-slate-700">Deskripsi Singkat</span>
                    <textarea
                      rows={3}
                      value={draft.subtitle}
                      onChange={(e) => setDraft((p) => ({ ...p, subtitle: e.target.value }))}
                      maxLength={220}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-slate-900/15 resize-none"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="font-medium text-slate-700">Teks Footer</span>
                    <input
                      type="text"
                      value={draft.footerText}
                      onChange={(e) => setDraft((p) => ({ ...p, footerText: e.target.value }))}
                      maxLength={80}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-slate-900/15"
                    />
                  </label>

                  <div className="space-y-1.5">
                    <span className="font-medium text-slate-700 block">Warna Aksen</span>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {(Object.keys(ACCENT_STYLES) as LobbyAccent[]).map((key) => {
                        const opt = ACCENT_STYLES[key];
                        const active = draft.accent === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setDraft((p) => ({ ...p, accent: key }))}
                            className={`flex flex-col items-center gap-1 py-2 px-1 rounded-lg border text-[11px] font-medium transition-colors ${
                              active
                                ? 'border-slate-900 bg-slate-100 text-slate-900'
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            <span className={`w-4 h-4 rounded-full ${opt.swatch}`} />
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <label className="flex items-center justify-between pt-1 cursor-pointer select-none">
                    <span className="font-medium text-slate-700">Tampilkan Foto Ilustrasi</span>
                    <input
                      type="checkbox"
                      checked={draft.showHeroImage}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, showHeroImage: e.target.checked }))
                      }
                      className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                    />
                  </label>
                </div>

                <div className="pt-3 border-t border-slate-200 space-y-2">
                  <button
                    type="button"
                    onClick={handleSave}
                    className={`w-full py-2 text-xs font-semibold rounded-lg transition-colors ${accent.button}`}
                  >
                    Simpan Tampilan
                  </button>
                  <button
                    type="button"
                    onClick={handleResetDefault}
                    className="w-full py-1.5 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset ke Default
                  </button>
                  <p className="text-[11px] text-slate-500 leading-snug pt-1">
                    Perubahan langsung terlihat saat Anda mengetik dan disimpan di perangkat ini.
                  </p>
                </div>
              </aside>
            )}
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>{activeConfig.brandName}</span>
          <span>
            &copy; {new Date().getFullYear()} {activeConfig.footerText}
          </span>
        </div>
      </footer>
    </div>
  );
};
