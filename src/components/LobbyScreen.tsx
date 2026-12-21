import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Clock,
  Image as ImageIcon,
  Layers,
  Loader2,
  LogOut,
  Palette,
  Pencil,
  RotateCcw,
  ScanBarcode,
  Store,
  Type,
  Upload,
  Warehouse,
  X,
} from 'lucide-react';
import lobbyHeroImg from '../assets/images/lobby_inventory_hero_1797872622715.jpg';
import type { UserProfile } from '../types/multiStorage';
import { GoogleSignInButton } from './GoogleSignInButton';
import {
  compressLobbyImageFile,
  DEFAULT_LOBBY_CONFIG,
  FONT_CSS_MAP,
  hexToRgba,
  isDarkColor,
  isSafeHeroImageUrl,
  isValidHexColor,
  LOBBY_ACCENT_PRESETS,
  LOBBY_FONT_OPTIONS,
  loadCachedLobbyConfig,
  savePublicLobbyConfig,
  subscribePublicLobbyConfig,
  type LobbyConfig,
  type LobbyFontId,
  type LobbyImageFit,
} from '../services/lobbyConfigService';

interface LobbyScreenProps {
  isSignedIn: boolean;
  signingIn: boolean;
  isPendingRole: boolean;
  userProfile: UserProfile | null;
  authError: string | null;
  eventName?: string;
  canEditLobby?: boolean;
  ownerUid?: string;
  ownerEmail?: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onContinueLocal?: () => void;
  startInEditMode?: boolean;
  onBackToApp?: () => void;
}

type EditorTab = 'teks' | 'warna' | 'font' | 'gambar';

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
  canEditLobby = false,
  ownerUid,
  ownerEmail,
  onSignIn,
  onSignOut,
  onContinueLocal,
  startInEditMode = false,
  onBackToApp,
}) => {
  const [config, setConfig] = useState<LobbyConfig>(() => loadCachedLobbyConfig());
  const [draft, setDraft] = useState<LobbyConfig>(config);
  const [isEditing, setIsEditing] = useState<boolean>(Boolean(canEditLobby && startInEditMode));
  const [editorTab, setEditorTab] = useState<EditorTab>('teks');
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [editorError, setEditorError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Sync public Lobby config in real time for every visitor (including before login)
  useEffect(() => {
    const unsub = subscribePublicLobbyConfig(
      (remote) => {
        if (remote) {
          setConfig(remote);
        }
      },
      () => {
        // Keep local cache silently if offline or before rules deploy
      }
    );
    return () => unsub();
  }, []);

  // Ensure editor closes automatically if user loses owner permission
  useEffect(() => {
    if (!canEditLobby && isEditing) {
      setIsEditing(false);
    }
  }, [canEditLobby, isEditing]);

  useEffect(() => {
    if (!savedNotice) return;
    const t = setTimeout(() => setSavedNotice(null), 3200);
    return () => clearTimeout(t);
  }, [savedNotice]);

  const activeConfig = isEditing && canEditLobby ? draft : config;

  const headingFontCss = FONT_CSS_MAP[activeConfig.headingFont] || FONT_CSS_MAP['plus-jakarta'];
  const bodyFontCss = FONT_CSS_MAP[activeConfig.bodyFont] || FONT_CSS_MAP['dm-sans'];
  const safeAccent = isValidHexColor(activeConfig.accentColor)
    ? activeConfig.accentColor
    : DEFAULT_LOBBY_CONFIG.accentColor;
  const safePageBg = isValidHexColor(activeConfig.pageBgColor)
    ? activeConfig.pageBgColor
    : DEFAULT_LOBBY_CONFIG.pageBgColor;
  const safeCardBg = isValidHexColor(activeConfig.cardBgColor)
    ? activeConfig.cardBgColor
    : DEFAULT_LOBBY_CONFIG.cardBgColor;
  const safeText = isValidHexColor(activeConfig.textColor)
    ? activeConfig.textColor
    : DEFAULT_LOBBY_CONFIG.textColor;
  const safeMuted = isValidHexColor(activeConfig.mutedTextColor)
    ? activeConfig.mutedTextColor
    : DEFAULT_LOBBY_CONFIG.mutedTextColor;

  const accentBtnText = isDarkColor(safeAccent) ? '#ffffff' : '#0f172a';
  const isCardDark = isDarkColor(safeCardBg);
  const isPageDark = isDarkColor(safePageBg);
  const cardBorderColor = isCardDark ? 'rgba(255,255,255,0.14)' : '#e2e8f0';
  const pageHeaderBg = isPageDark ? hexToRgba(safeCardBg, 0.92) : 'rgba(255,255,255,0.95)';
  const pageBorderColor = isPageDark ? 'rgba(255,255,255,0.12)' : '#e2e8f0';
  const heroTintBg = isCardDark
    ? `linear-gradient(135deg, ${hexToRgba(safeAccent, 0.22)} 0%, ${safeCardBg} 100%)`
    : `linear-gradient(135deg, ${hexToRgba(safeAccent, 0.08)} 0%, ${safeCardBg} 78%)`;
  const iconBgColor = hexToRgba(safeAccent, isPageDark ? 0.26 : 0.12);
  const heroSrc =
    activeConfig.heroImageUrl && isSafeHeroImageUrl(activeConfig.heroImageUrl)
      ? activeConfig.heroImageUrl
      : lobbyHeroImg;

  const openEditor = () => {
    if (!canEditLobby) return;
    setDraft(config);
    setImageUrlInput(
      config.heroImageUrl.startsWith('https://') ? config.heroImageUrl : ''
    );
    setEditorError(null);
    setIsEditing(true);
  };

  const handleSave = async () => {
    if (!canEditLobby || !ownerUid) {
      setEditorError('Hanya pemilik aplikasi yang dapat menyimpan tampilan Lobby.');
      return;
    }
    setSaving(true);
    setEditorError(null);
    try {
      const saved = await savePublicLobbyConfig(ownerUid, ownerEmail, draft);
      setConfig(saved);
      setDraft(saved);
      setIsEditing(false);
      setSavedNotice('Tampilan lobby tersimpan & aktif di semua perangkat.');
    } catch (err) {
      setEditorError(
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan tampilan lobby. Periksa koneksi internet Anda.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefault = async () => {
    if (!canEditLobby || !ownerUid) return;
    setSaving(true);
    setEditorError(null);
    try {
      const saved = await savePublicLobbyConfig(ownerUid, ownerEmail, DEFAULT_LOBBY_CONFIG);
      setConfig(saved);
      setDraft(saved);
      setImageUrlInput('');
      setSavedNotice('Tampilan lobby dikembalikan ke pengaturan default.');
    } catch (err) {
      setEditorError(
        err instanceof Error ? err.message : 'Gagal mereset tampilan lobby.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingImage(true);
    setEditorError(null);
    try {
      const compressed = await compressLobbyImageFile(file);
      setDraft((p) => ({ ...p, heroImageUrl: compressed, showHeroImage: true }));
      setImageUrlInput('');
    } catch (err) {
      setEditorError(
        err instanceof Error ? err.message : 'Gagal memproses file gambar.'
      );
    } finally {
      setUploadingImage(false);
    }
  };

  const handleApplyImageUrl = () => {
    const trimmed = imageUrlInput.trim();
    if (!trimmed) {
      setDraft((p) => ({ ...p, heroImageUrl: '' }));
      setEditorError(null);
      return;
    }
    if (!/^https:\/\//i.test(trimmed) || trimmed.length > 1500) {
      setEditorError('URL gambar harus diawali https:// dan valid.');
      return;
    }
    setEditorError(null);
    setDraft((p) => ({ ...p, heroImageUrl: trimmed, showHeroImage: true }));
  };

  const isCustomUploadedImage = draft.heroImageUrl.startsWith('data:image/');
  const imageSizeKb = isCustomUploadedImage
    ? Math.round((draft.heroImageUrl.length * 0.75) / 1024)
    : 0;

  return (
    <div
      className="min-h-screen flex flex-col transition-colors duration-200"
      style={{
        backgroundColor: safePageBg,
        color: safeText,
        fontFamily: bodyFontCss,
      }}
    >
      {/* Compact Top Bar */}
      <header
        className="sticky top-0 z-20 backdrop-blur border-b"
        style={{ backgroundColor: pageHeaderBg, borderColor: pageBorderColor }}
      >
        <div className="max-w-5xl mx-auto h-16 px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="text-lg font-bold tracking-tight whitespace-nowrap shrink-0"
              style={{ fontFamily: headingFontCss, color: safeText }}
            >
              {activeConfig.brandName}
            </span>
            {eventName && (
              <span
                className="hidden sm:inline text-xs truncate max-w-[220px]"
                style={{ color: safeMuted }}
              >
                / {eventName}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canEditLobby && (
              <button
                type="button"
                onClick={isEditing ? () => setIsEditing(false) : openEditor}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap"
                style={{
                  backgroundColor: isPageDark ? hexToRgba('#ffffff', 0.08) : '#ffffff',
                  borderColor: pageBorderColor,
                  color: safeText,
                }}
              >
                {isEditing ? (
                  <>
                    <X className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Tutup Edit</span>
                    <span className="sm:hidden">Tutup</span>
                  </>
                ) : (
                  <>
                    <Pencil className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Edit Tampilan</span>
                    <span className="sm:hidden">Edit</span>
                  </>
                )}
              </button>
            )}
            {onBackToApp ? (
              <button
                type="button"
                onClick={onBackToApp}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-opacity hover:opacity-90 whitespace-nowrap"
                style={{ backgroundColor: safeAccent, color: accentBtnText }}
              >
                <ArrowRight className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Kembali ke Aplikasi</span>
                <span className="sm:hidden">Aplikasi</span>
              </button>
            ) : isSignedIn ? (
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap"
                style={{
                  backgroundColor: isPageDark ? hexToRgba('#ffffff', 0.08) : '#ffffff',
                  borderColor: pageBorderColor,
                  color: safeText,
                }}
              >
                <LogOut className="w-3.5 h-3.5" />
                Keluar
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                disabled={signingIn}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-lg disabled:opacity-50 transition-opacity hover:opacity-90 whitespace-nowrap"
                style={{ backgroundColor: safeAccent, color: accentBtnText }}
              >
                {signingIn ? 'Memuat...' : 'Masuk Google'}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Save Feedback */}
      {savedNotice && (
        <div className="max-w-5xl w-full mx-auto px-4 sm:px-6 pt-3">
          <div className="px-3.5 py-2 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg inline-flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            <span>{savedNotice}</span>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 flex flex-col justify-center">
        <div className="max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12">
          <div
            className={`grid grid-cols-1 gap-8 items-start ${
              isEditing && canEditLobby ? 'lg:grid-cols-12' : ''
            }`}
          >
            {/* Lobby Preview Canvas */}
            <div className={isEditing && canEditLobby ? 'lg:col-span-7 xl:col-span-8 space-y-8' : 'space-y-10'}>
              <div
                className={`border rounded-2xl overflow-hidden grid grid-cols-1 shadow-xs ${
                  activeConfig.showHeroImage ? 'md:grid-cols-12' : ''
                }`}
                style={{ backgroundColor: safeCardBg, borderColor: cardBorderColor }}
              >
                {/* Left Copy & Action */}
                <div
                  className={`${
                    activeConfig.showHeroImage ? 'md:col-span-7' : ''
                  } p-6 sm:p-10 flex flex-col justify-center space-y-6`}
                  style={{ background: heroTintBg }}
                >
                  <div className="space-y-3">
                    <p
                      className="text-xs font-semibold tracking-wide uppercase"
                      style={{ color: safeAccent }}
                    >
                      {activeConfig.eyebrow}
                    </p>
                    <h1
                      className={`font-bold tracking-tight leading-[1.18] text-balance ${
                        isEditing && canEditLobby ? 'text-2xl sm:text-3xl' : 'text-3xl sm:text-4xl'
                      }`}
                      style={{ fontFamily: headingFontCss, color: safeText }}
                    >
                      {activeConfig.title}
                    </h1>
                    <p
                      className="text-sm leading-relaxed max-w-md"
                      style={{ color: safeMuted }}
                    >
                      {activeConfig.subtitle}
                    </p>
                  </div>

                  {isPendingRole && userProfile ? (
                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-3 max-w-md text-slate-900">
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
                            className="inline-flex items-center gap-1.5 text-xs font-medium hover:underline transition-colors"
                            style={{ color: safeMuted }}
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
                  <div
                    className="md:col-span-5 min-h-[220px] md:min-h-[340px] relative overflow-hidden flex items-center justify-center"
                    style={{ backgroundColor: isCardDark ? '#1e293b' : '#f1f5f9' }}
                  >
                    <img
                      src={heroSrc}
                      alt="Ilustrasi halaman utama aplikasi"
                      referrerPolicy="no-referrer"
                      className={`w-full h-full ${
                        activeConfig.heroImageFit === 'contain' ? 'object-contain p-3' : 'object-cover'
                      }`}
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
                        className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
                        style={{ backgroundColor: iconBgColor, color: safeAccent }}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="space-y-0.5 min-w-0">
                        <h3
                          className="text-sm font-semibold"
                          style={{ fontFamily: headingFontCss, color: safeText }}
                        >
                          {item.title}
                        </h3>
                        <p className="text-xs leading-relaxed" style={{ color: safeMuted }}>
                          {item.desc}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Owner-Only Live Editor Panel */}
            {isEditing && canEditLobby && (
              <aside className="lg:col-span-5 xl:col-span-4 bg-white text-slate-900 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <Layers className="w-4 h-4 text-slate-600 shrink-0" />
                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold text-slate-900 truncate">
                        Edit Lobby (Khusus Pemilik)
                      </h2>
                    </div>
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

                {/* Editor Category Tabs */}
                <div className="grid grid-cols-4 gap-1 bg-slate-100 p-1 rounded-xl text-[11px] font-medium">
                  {(
                    [
                      { id: 'teks', label: 'Teks', icon: Layers },
                      { id: 'warna', label: 'Warna', icon: Palette },
                      { id: 'font', label: 'Font', icon: Type },
                      { id: 'gambar', label: 'Gambar', icon: ImageIcon },
                    ] as const
                  ).map((tab) => {
                    const TabIcon = tab.icon;
                    const active = editorTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setEditorTab(tab.id)}
                        className={`flex flex-col sm:flex-row items-center justify-center gap-1 py-1.5 px-1 rounded-lg transition-colors ${
                          active
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <TabIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                {editorError && (
                  <div
                    role="alert"
                    className="text-[11px] text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2 leading-relaxed"
                  >
                    {editorError}
                  </div>
                )}

                {/* TAB 1: TEKS */}
                {editorTab === 'teks' && (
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
                  </div>
                )}

                {/* TAB 2: WARNA */}
                {editorTab === 'warna' && (
                  <div className="space-y-4 text-xs">
                    <div className="space-y-1.5">
                      <span className="font-medium text-slate-700 block">
                        Preset Tema Cepat (12 Warna)
                      </span>
                      <div className="grid grid-cols-3 gap-1.5">
                        {LOBBY_ACCENT_PRESETS.map((preset) => {
                          const active = draft.accent === preset.id;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() =>
                                setDraft((p) => ({
                                  ...p,
                                  accent: preset.id,
                                  accentColor: preset.accentColor,
                                  pageBgColor: preset.pageBgColor,
                                  cardBgColor: preset.cardBgColor,
                                  textColor: preset.textColor,
                                  mutedTextColor: preset.mutedTextColor,
                                }))
                              }
                              className={`flex items-center gap-1.5 py-1.5 px-2 rounded-lg border text-[11px] font-medium transition-colors text-left ${
                                active
                                  ? 'border-slate-900 bg-slate-100 text-slate-900'
                                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              <span
                                className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/10"
                                style={{ backgroundColor: preset.accentColor }}
                              />
                              <span className="truncate">{preset.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-2 border-t border-slate-200 pt-3">
                      <span className="font-medium text-slate-700 block">
                        Atur Warna Bebas (Custom)
                      </span>
                      {(
                        [
                          { key: 'accentColor', label: 'Aksen & Tombol' },
                          { key: 'pageBgColor', label: 'Latar Halaman' },
                          { key: 'cardBgColor', label: 'Latar Kartu Utama' },
                          { key: 'textColor', label: 'Teks Judul' },
                          { key: 'mutedTextColor', label: 'Teks Isi / Deskripsi' },
                        ] as const
                      ).map((field) => (
                        <div
                          key={field.key}
                          className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5"
                        >
                          <span className="text-[11px] font-medium text-slate-700">
                            {field.label}
                          </span>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[10px] text-slate-500 uppercase">
                              {draft[field.key]}
                            </span>
                            <input
                              type="color"
                              value={
                                isValidHexColor(draft[field.key])
                                  ? draft[field.key]
                                  : DEFAULT_LOBBY_CONFIG[field.key]
                              }
                              onChange={(e) =>
                                setDraft((p) => ({
                                  ...p,
                                  [field.key]: e.target.value,
                                }))
                              }
                              aria-label={field.label}
                              className="w-7 h-6 rounded border border-slate-300 cursor-pointer bg-transparent p-0"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* TAB 3: FONT */}
                {editorTab === 'font' && (
                  <div className="space-y-4 text-xs">
                    <div className="space-y-1.5">
                      <span className="font-medium text-slate-700 block">Font Judul Utama</span>
                      <div className="grid grid-cols-1 gap-1.5 max-h-[210px] overflow-y-auto pr-1">
                        {LOBBY_FONT_OPTIONS.map((font) => {
                          const active = draft.headingFont === font.id;
                          return (
                            <button
                              key={font.id}
                              type="button"
                              onClick={() =>
                                setDraft((p) => ({ ...p, headingFont: font.id as LobbyFontId }))
                              }
                              className={`flex items-center justify-between px-3 py-2 rounded-lg border text-left transition-colors ${
                                active
                                  ? 'border-slate-900 bg-slate-100 text-slate-900'
                                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <span
                                className="text-sm font-semibold truncate"
                                style={{ fontFamily: font.cssFamily }}
                              >
                                {font.label}
                              </span>
                              <span className="text-[10px] text-slate-500 shrink-0 ml-2">
                                {font.category}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <label className="block space-y-1 border-t border-slate-200 pt-3">
                      <span className="font-medium text-slate-700">Font Teks Isi</span>
                      <select
                        value={draft.bodyFont}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, bodyFont: e.target.value as LobbyFontId }))
                        }
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs focus:outline-none focus:bg-white focus:ring-2 focus:ring-slate-900/15"
                      >
                        {LOBBY_FONT_OPTIONS.map((font) => (
                          <option key={font.id} value={font.id}>
                            {font.label} ({font.category})
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                )}

                {/* TAB 4: GAMBAR */}
                {editorTab === 'gambar' && (
                  <div className="space-y-3.5 text-xs">
                    <label className="flex items-center justify-between cursor-pointer select-none bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                      <span className="font-medium text-slate-700">Tampilkan Gambar Utama</span>
                      <input
                        type="checkbox"
                        checked={draft.showHeroImage}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, showHeroImage: e.target.checked }))
                        }
                        className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                      />
                    </label>

                    <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-100 h-28 flex items-center justify-center">
                      <img
                        src={
                          draft.heroImageUrl && isSafeHeroImageUrl(draft.heroImageUrl)
                            ? draft.heroImageUrl
                            : lobbyHeroImg
                        }
                        alt="Pratinjau gambar lobby"
                        className={`w-full h-full ${
                          draft.heroImageFit === 'contain' ? 'object-contain p-2' : 'object-cover'
                        }`}
                      />
                    </div>

                    <div className="space-y-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleUploadFile(e)}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={uploadingImage}
                        onClick={() => fileInputRef.current?.click()}
                        className="w-full py-2 px-3 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors"
                      >
                        {uploadingImage ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Mengompres gambar...
                          </>
                        ) : (
                          <>
                            <Upload className="w-3.5 h-3.5" />
                            Unggah Gambar dari Perangkat
                          </>
                        )}
                      </button>
                      {isCustomUploadedImage && (
                        <p className="text-[11px] text-emerald-700 font-medium">
                          Gambar kustom aktif ({imageSizeKb} KB, siap disinkronkan ke cloud).
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5 border-t border-slate-200 pt-3">
                      <span className="font-medium text-slate-700 block">
                        Atau Gunakan Tautan URL Gambar (https://)
                      </span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="url"
                          value={imageUrlInput}
                          onChange={(e) => setImageUrlInput(e.target.value)}
                          placeholder="https://contoh.com/banner.jpg"
                          className="flex-1 min-w-0 px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs focus:outline-none focus:bg-white focus:ring-2 focus:ring-slate-900/15"
                        />
                        <button
                          type="button"
                          onClick={handleApplyImageUrl}
                          className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-100 shrink-0"
                        >
                          Pakai
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="font-medium text-slate-700 block">Penyesuaian Gambar</span>
                      <div className="grid grid-cols-2 gap-2">
                        {(
                          [
                            { id: 'cover', label: 'Penuh (Cover)' },
                            { id: 'contain', label: 'Utuh (Logo/Banner)' },
                          ] as Array<{ id: LobbyImageFit; label: string }>
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setDraft((p) => ({ ...p, heroImageFit: opt.id }))}
                            className={`py-1.5 px-2 rounded-lg border text-[11px] font-medium transition-colors ${
                              draft.heroImageFit === opt.id
                                ? 'border-slate-900 bg-slate-100 text-slate-900'
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {draft.heroImageUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setDraft((p) => ({ ...p, heroImageUrl: '' }));
                          setImageUrlInput('');
                        }}
                        className="w-full py-1.5 text-[11px] font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100"
                      >
                        Pakai Gambar Bawaan
                      </button>
                    )}
                  </div>
                )}

                <div className="pt-3 border-t border-slate-200 space-y-2">
                  <button
                    type="button"
                    disabled={saving || uploadingImage}
                    onClick={() => void handleSave()}
                    className="w-full py-2 text-xs font-semibold rounded-lg transition-opacity hover:opacity-90 disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                    style={{ backgroundColor: safeAccent, color: accentBtnText }}
                  >
                    {saving ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Menyimpan ke Cloud...
                      </>
                    ) : (
                      'Simpan & Terapkan ke Semua Perangkat'
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleResetDefault()}
                    className="w-full py-1.5 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset ke Default
                  </button>
                  <p className="text-[11px] text-slate-500 leading-snug pt-1">
                    Hanya akun pemilik ({ownerEmail || 'pemilik'}) yang dapat mengubah Lobby.
                    Hasil tersimpan otomatis untuk semua pengguna.
                  </p>
                </div>
              </aside>
            )}
          </div>
        </div>
      </main>

      <footer
        className="border-t"
        style={{ backgroundColor: pageHeaderBg, borderColor: pageBorderColor }}
      >
        <div
          className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-2 text-xs"
          style={{ color: safeMuted }}
        >
          <span>{activeConfig.brandName}</span>
          <span>
            &copy; {new Date().getFullYear()} {activeConfig.footerText}
          </span>
        </div>
      </footer>
    </div>
  );
};
