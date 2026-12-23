import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Clock,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  Loader2,
  LogOut,
  Palette,
  Pencil,
  RotateCcw,
  ScanBarcode,
  Sparkles,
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
  DEFAULT_LOBBY_HIGHLIGHTS,
  FONT_CSS_MAP,
  formatConfigError,
  getLobbyButtonRadiusPx,
  getLobbyCornerRadiusPx,
  getLobbyPageBackgroundStyle,
  hexToRgba,
  isDarkColor,
  isSafeHeroImageUrl,
  isValidHexColor,
  LOBBY_ACCENT_PRESETS,
  LOBBY_FONT_OPTIONS,
  LOBBY_STYLE_TEMPLATES,
  loadCachedLobbyConfig,
  normalizeHexInput,
  savePublicLobbyConfig,
  subscribePublicLobbyConfig,
  type LobbyBgStyle,
  type LobbyButtonStyle,
  type LobbyCardStyle,
  type LobbyConfig,
  type LobbyCornerStyle,
  type LobbyFontId,
  type LobbyImageFit,
  type LobbyLayoutStyle,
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

type EditorTab = 'gaya' | 'teks' | 'warna' | 'font' | 'gambar';

const HIGHLIGHT_ICONS = [Warehouse, Store, ScanBarcode];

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
  const [draft, setDraft] = useState<LobbyConfig>(() => loadCachedLobbyConfig());
  const effectiveCanEditLobby = Boolean(canEditLobby && ownerUid);
  const [isEditing, setIsEditing] = useState<boolean>(
    Boolean(effectiveCanEditLobby && startInEditMode)
  );
  const [editorTab, setEditorTab] = useState<EditorTab>('gaya');
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Sync public Lobby config in real time for every visitor (including before login)
  useEffect(() => {
    const unsub = subscribePublicLobbyConfig(
      (remote) => {
        if (remote) {
          setConfig(remote);
          setDraft((prev) => (isEditing ? prev : remote));
        }
      },
      () => {
        // Keep local cache silently if offline or before rules deploy
      }
    );
    return () => unsub();
  }, [isEditing]);

  // Reset image fallback when image URL changes
  const activeConfig = isEditing && effectiveCanEditLobby ? draft : config;
  useEffect(() => {
    setHeroImgFailed(false);
  }, [activeConfig.heroImageUrl]);

  // Ensure editor closes automatically if user loses edit permission
  useEffect(() => {
    if (!effectiveCanEditLobby && isEditing) {
      setIsEditing(false);
    }
  }, [effectiveCanEditLobby, isEditing]);

  useEffect(() => {
    if (!savedNotice) return;
    const t = setTimeout(() => setSavedNotice(null), 3200);
    return () => clearTimeout(t);
  }, [savedNotice]);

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
  const pageHeaderBg = isPageDark ? hexToRgba(safeCardBg, 0.9) : 'rgba(255,255,255,0.94)';
  const pageBorderColor = isPageDark ? 'rgba(255,255,255,0.12)' : '#e2e8f0';
  const iconBgColor = hexToRgba(safeAccent, isPageDark ? 0.26 : 0.12);
  const cornerRadius = getLobbyCornerRadiusPx(activeConfig.cornerStyle);
  const buttonRadius = getLobbyButtonRadiusPx(activeConfig.buttonStyle);
  const pageBgStyle = getLobbyPageBackgroundStyle(activeConfig.bgStyle, safePageBg, safeAccent);

  const cardSurfaceStyle: React.CSSProperties =
    activeConfig.cardStyle === 'glass'
      ? {
          backgroundColor: hexToRgba(safeCardBg, isCardDark ? 0.7 : 0.78),
          borderColor: hexToRgba(isCardDark ? '#ffffff' : safeAccent, 0.18),
          backdropFilter: 'blur(12px)',
          WebkitBackdropFilter: 'blur(12px)',
          boxShadow: isCardDark
            ? '0 16px 38px rgba(0,0,0,0.35)'
            : '0 12px 32px rgba(15,23,42,0.08)',
          borderRadius: cornerRadius,
        }
      : activeConfig.cardStyle === 'elevated'
      ? {
          backgroundColor: safeCardBg,
          borderColor: isCardDark ? 'rgba(255,255,255,0.14)' : '#e2e8f0',
          boxShadow: isCardDark
            ? '0 22px 48px rgba(0,0,0,0.48)'
            : '0 20px 44px rgba(15,23,42,0.12)',
          borderRadius: cornerRadius,
        }
      : activeConfig.cardStyle === 'bordered'
      ? {
          backgroundColor: safeCardBg,
          borderColor: safeAccent,
          borderWidth: 2,
          borderRadius: cornerRadius,
        }
      : {
          backgroundColor: safeCardBg,
          borderColor: isCardDark ? 'rgba(255,255,255,0.14)' : '#e2e8f0',
          borderRadius: cornerRadius,
        };

  const heroTintBg = isCardDark
    ? `linear-gradient(135deg, ${hexToRgba(safeAccent, 0.2)} 0%, transparent 100%)`
    : `linear-gradient(135deg, ${hexToRgba(safeAccent, 0.08)} 0%, transparent 78%)`;

  const heroSrc =
    !heroImgFailed && activeConfig.heroImageUrl && isSafeHeroImageUrl(activeConfig.heroImageUrl)
      ? activeConfig.heroImageUrl
      : lobbyHeroImg;

  const displayHighlights =
    Array.isArray(activeConfig.highlights) && activeConfig.highlights.length > 0
      ? activeConfig.highlights.slice(0, 3)
      : DEFAULT_LOBBY_HIGHLIGHTS;

  const openEditor = () => {
    if (!effectiveCanEditLobby) return;
    setDraft(config);
    setImageUrlInput(
      config.heroImageUrl.startsWith('https://') ? config.heroImageUrl : ''
    );
    setEditorError(null);
    setIsEditing(true);
  };

  const handleSave = async () => {
    if (!effectiveCanEditLobby || !ownerUid) {
      setEditorError('Hanya akun Admin / Super Admin yang dapat menyimpan tampilan Lobby.');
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
        formatConfigError(err, 'Gagal menyimpan tampilan lobby. Periksa koneksi internet Anda.')
      );
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefault = async () => {
    if (!effectiveCanEditLobby || !ownerUid) return;
    setSaving(true);
    setEditorError(null);
    try {
      const saved = await savePublicLobbyConfig(ownerUid, ownerEmail, DEFAULT_LOBBY_CONFIG);
      setConfig(saved);
      setDraft(saved);
      setImageUrlInput('');
      setSavedNotice('Tampilan lobby dikembalikan ke pengaturan default.');
    } catch (err) {
      setEditorError(formatConfigError(err, 'Gagal mereset tampilan lobby.'));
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
      setEditorError(formatConfigError(err, 'Gagal memproses file gambar.'));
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

  const isCentered = activeConfig.layoutStyle === 'centered';
  const isBannerTop = activeConfig.layoutStyle === 'banner-top';
  const isSplitLeft = activeConfig.layoutStyle === 'split-left';
  const showSideGrid = activeConfig.showHeroImage && !isCentered && !isBannerTop;

  const heroCopyBlock = (
    <div
      className={`${
        showSideGrid ? 'md:col-span-7' : ''
      } p-6 sm:p-10 flex flex-col justify-center space-y-6 ${
        isCentered ? 'items-center text-center' : ''
      }`}
      style={{ background: heroTintBg }}
    >
      <div className={`space-y-3 ${isCentered ? 'flex flex-col items-center' : ''}`}>
        <p
          className="text-xs font-semibold tracking-wide uppercase"
          style={{ color: safeAccent }}
        >
          {activeConfig.eyebrow}
        </p>
        <h1
          className={`font-bold tracking-tight leading-[1.18] text-balance ${
            isEditing && effectiveCanEditLobby ? 'text-2xl sm:text-3xl' : 'text-3xl sm:text-4xl'
          }`}
          style={{ fontFamily: headingFontCss, color: safeText }}
        >
          {activeConfig.title}
        </h1>
        <p
          className={`text-sm leading-relaxed ${isCentered ? 'max-w-lg' : 'max-w-md'}`}
          style={{ color: safeMuted }}
        >
          {activeConfig.subtitle}
        </p>
      </div>

      {isPendingRole && userProfile ? (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-3 max-w-md text-slate-900 text-left">
          <div className="flex items-start gap-2.5">
            <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1 min-w-0">
              <h2 className="text-xs font-semibold text-slate-900">
                Akun Menunggu Penetapan Role
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Masuk sebagai <strong>{userProfile.displayName}</strong> (
                <span className="break-all">{userProfile.email}</span>). Hubungi Admin Utama untuk
                mengaktifkan akses Anda.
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
        <div className={`space-y-3 w-full max-w-sm ${isCentered ? 'flex flex-col items-center' : ''}`}>
          <div className="w-full" style={{ borderRadius: buttonRadius, overflow: 'hidden' }}>
            <GoogleSignInButton onClick={onSignIn} disabled={signingIn} />
          </div>

          {authError && (
            <div
              role="alert"
              className="w-full text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 leading-relaxed text-left"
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
                <span>{activeConfig.continueLocalText || 'Lanjut tampilan lokal tanpa login'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );

  const heroImageBlock = activeConfig.showHeroImage ? (
    <div
      className={`${
        showSideGrid
          ? 'md:col-span-5 min-h-[220px] md:min-h-[340px]'
          : isBannerTop
          ? 'w-full h-52 sm:h-64'
          : 'w-full max-h-72 aspect-[16/9]'
      } relative overflow-hidden flex items-center justify-center`}
      style={{ backgroundColor: isCardDark ? '#1e293b' : '#f1f5f9' }}
    >
      <img
        src={heroSrc}
        alt="Ilustrasi halaman utama aplikasi"
        referrerPolicy="no-referrer"
        onError={() => setHeroImgFailed(true)}
        className={`w-full h-full ${
          activeConfig.heroImageFit === 'contain' ? 'object-contain p-3' : 'object-cover'
        }`}
      />
    </div>
  ) : null;

  return (
    <div
      className="min-h-screen flex flex-col transition-colors duration-200"
      style={{
        ...pageBgStyle,
        color: safeText,
        fontFamily: bodyFontCss,
      }}
    >
      {/* Optional Announcement Strip */}
      {activeConfig.announcementText && (
        <div
          className="px-4 py-2 text-center text-xs font-medium"
          style={{ backgroundColor: safeAccent, color: accentBtnText }}
        >
          {activeConfig.announcementText}
        </div>
      )}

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
            {effectiveCanEditLobby && (
              <button
                type="button"
                onClick={isEditing ? () => setIsEditing(false) : openEditor}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border transition-colors whitespace-nowrap"
                style={{
                  backgroundColor: isPageDark ? hexToRgba('#ffffff', 0.08) : '#ffffff',
                  borderColor: pageBorderColor,
                  color: safeText,
                  borderRadius: buttonRadius,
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
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold transition-opacity hover:opacity-90 whitespace-nowrap"
                style={{ backgroundColor: safeAccent, color: accentBtnText, borderRadius: buttonRadius }}
              >
                <ArrowRight className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Kembali ke Aplikasi</span>
                <span className="sm:hidden">Aplikasi</span>
              </button>
            ) : isSignedIn ? (
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold border transition-colors whitespace-nowrap"
                style={{
                  backgroundColor: isPageDark ? hexToRgba('#ffffff', 0.08) : '#ffffff',
                  borderColor: pageBorderColor,
                  color: safeText,
                  borderRadius: buttonRadius,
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
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold disabled:opacity-50 transition-opacity hover:opacity-90 whitespace-nowrap"
                style={{ backgroundColor: safeAccent, color: accentBtnText, borderRadius: buttonRadius }}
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
              isEditing && effectiveCanEditLobby ? 'lg:grid-cols-12' : ''
            }`}
          >
            {/* Lobby Preview Canvas */}
            <div
              className={
                isEditing && effectiveCanEditLobby ? 'lg:col-span-7 xl:col-span-8 space-y-8' : 'space-y-10'
              }
            >
              <div
                className={`border overflow-hidden grid grid-cols-1 ${
                  showSideGrid ? 'md:grid-cols-12' : ''
                }`}
                style={cardSurfaceStyle}
              >
                {isBannerTop ? (
                  <>
                    {heroImageBlock}
                    {heroCopyBlock}
                  </>
                ) : isCentered ? (
                  <>
                    {heroCopyBlock}
                    {heroImageBlock}
                  </>
                ) : isSplitLeft ? (
                  <>
                    {heroImageBlock}
                    {heroCopyBlock}
                  </>
                ) : (
                  <>
                    {heroCopyBlock}
                    {heroImageBlock}
                  </>
                )}
              </div>

              {/* Editable 3-Item Highlights Strip */}
              {activeConfig.showHighlights && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 px-1">
                  {displayHighlights.map((item, idx) => {
                    const Icon = HIGHLIGHT_ICONS[idx % HIGHLIGHT_ICONS.length];
                    return (
                      <div key={idx} className="flex items-start gap-3">
                        <div
                          className="w-9 h-9 flex items-center justify-center shrink-0"
                          style={{
                            backgroundColor: iconBgColor,
                            color: safeAccent,
                            borderRadius: Math.min(12, Math.max(4, cornerRadius - 6)),
                          }}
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
              )}
            </div>

            {/* Admin-Only Live Editor Panel */}
            {isEditing && effectiveCanEditLobby && (
              <aside className="lg:col-span-5 xl:col-span-4 bg-white text-slate-900 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <Sparkles className="w-4 h-4 text-slate-600 shrink-0" />
                    <h2 className="text-sm font-semibold text-slate-900 truncate">
                      Edit Lobby (Admin)
                    </h2>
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
                <div className="grid grid-cols-5 gap-1 bg-slate-100 p-1 rounded-xl text-[10px] font-medium">
                  {(
                    [
                      { id: 'gaya', label: 'Tata Letak', icon: LayoutTemplate },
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
                        className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-0.5 rounded-lg transition-colors ${
                          active
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <TabIcon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate max-w-full">{tab.label}</span>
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

                {/* TAB 1: TATA LETAK & TEMPLATE */}
                {editorTab === 'gaya' && (
                  <div className="space-y-3.5 text-xs">
                    <div className="space-y-1.5">
                      <span className="font-medium text-slate-700 block">Template Cepat 1-Klik</span>
                      <div className="grid grid-cols-1 gap-1.5">
                        {LOBBY_STYLE_TEMPLATES.map((tpl) => (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() => setDraft((p) => ({ ...p, ...tpl.patch }))}
                            className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-left transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 text-[11px]">
                                {tpl.label}
                              </div>
                              <div className="text-[10px] text-slate-500 truncate">
                                {tpl.description}
                              </div>
                            </div>
                            <span
                              className="w-4 h-4 rounded-full shrink-0 border border-black/15"
                              style={{ backgroundColor: tpl.patch.accentColor || '#0f172a' }}
                            />
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5 border-t border-slate-200 pt-3">
                      <span className="font-medium text-slate-700 block">Susunan Hero</span>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(
                          [
                            { id: 'split-right', label: 'Gambar Kanan' },
                            { id: 'split-left', label: 'Gambar Kiri' },
                            { id: 'centered', label: 'Tengah Fokus' },
                            { id: 'banner-top', label: 'Banner Atas' },
                          ] as Array<{ id: LobbyLayoutStyle; label: string }>
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setDraft((p) => ({ ...p, layoutStyle: opt.id }))}
                            className={`py-1.5 px-2 rounded-lg border text-[11px] font-medium ${
                              draft.layoutStyle === opt.id
                                ? 'border-slate-900 bg-slate-100 text-slate-900'
                                : 'border-slate-200 bg-white text-slate-600'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="font-medium text-slate-700 block">Pola Latar Halaman</span>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(
                          [
                            { id: 'solid', label: 'Polos' },
                            { id: 'gradient', label: 'Gradasi' },
                            { id: 'dots', label: 'Pola Titik' },
                            { id: 'grid', label: 'Pola Grid' },
                          ] as Array<{ id: LobbyBgStyle; label: string }>
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setDraft((p) => ({ ...p, bgStyle: opt.id }))}
                            className={`py-1.5 px-2 rounded-lg border text-[11px] font-medium ${
                              draft.bgStyle === opt.id
                                ? 'border-slate-900 bg-slate-100 text-slate-900'
                                : 'border-slate-200 bg-white text-slate-600'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <span className="font-medium text-slate-700 block text-[11px]">Gaya Kartu</span>
                        <select
                          value={draft.cardStyle}
                          onChange={(e) =>
                            setDraft((p) => ({ ...p, cardStyle: e.target.value as LobbyCardStyle }))
                          }
                          className="w-full px-2 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-[11px]"
                        >
                          <option value="solid">Solid</option>
                          <option value="elevated">Bayangan Tebal</option>
                          <option value="glass">Kaca Blur</option>
                          <option value="bordered">Garis Aksen</option>
                        </select>
                      </div>
                      <div className="space-y-1">
                        <span className="font-medium text-slate-700 block text-[11px]">Gaya Tombol</span>
                        <select
                          value={draft.buttonStyle}
                          onChange={(e) =>
                            setDraft((p) => ({ ...p, buttonStyle: e.target.value as LobbyButtonStyle }))
                          }
                          className="w-full px-2 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-[11px]"
                        >
                          <option value="default">Standar</option>
                          <option value="pill">Bulat Penuh</option>
                          <option value="sharp">Kotak Tegas</option>
                        </select>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <span className="font-medium text-slate-700 block text-[11px]">Sudut Kartu</span>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { id: 'sharp', label: 'Tajam' },
                            { id: 'default', label: 'Standar' },
                            { id: 'rounded', label: 'Bulat' },
                          ] as Array<{ id: LobbyCornerStyle; label: string }>
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setDraft((p) => ({ ...p, cornerStyle: opt.id }))}
                            className={`py-1.5 px-2 rounded-lg border text-[11px] font-medium ${
                              draft.cornerStyle === opt.id
                                ? 'border-slate-900 bg-slate-100 text-slate-900'
                                : 'border-slate-200 bg-white text-slate-600'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 2: TEKS */}
                {editorTab === 'teks' && (
                  <div className="space-y-2.5 text-xs max-h-[360px] overflow-y-auto pr-1">
                    <label className="block space-y-1">
                      <span className="font-medium text-slate-700">Bar Pengumuman Atas (Opsional)</span>
                      <input
                        type="text"
                        value={draft.announcementText}
                        onChange={(e) => setDraft((p) => ({ ...p, announcementText: e.target.value }))}
                        maxLength={140}
                        placeholder="Kosongkan jika tidak perlu"
                        className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="font-medium text-slate-700">Nama Aplikasi</span>
                      <input
                        type="text"
                        value={draft.brandName}
                        onChange={(e) => setDraft((p) => ({ ...p, brandName: e.target.value }))}
                        maxLength={40}
                        className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="font-medium text-slate-700">Label Kecil</span>
                      <input
                        type="text"
                        value={draft.eyebrow}
                        onChange={(e) => setDraft((p) => ({ ...p, eyebrow: e.target.value }))}
                        maxLength={50}
                        className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="font-medium text-slate-700">Judul Utama</span>
                      <textarea
                        rows={2}
                        value={draft.title}
                        onChange={(e) => setDraft((p) => ({ ...p, title: e.target.value }))}
                        maxLength={120}
                        className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white resize-none"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="font-medium text-slate-700">Deskripsi Singkat</span>
                      <textarea
                        rows={2}
                        value={draft.subtitle}
                        onChange={(e) => setDraft((p) => ({ ...p, subtitle: e.target.value }))}
                        maxLength={220}
                        className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white resize-none"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="font-medium text-slate-700">Teks Tombol Lanjut Lokal</span>
                      <input
                        type="text"
                        value={draft.continueLocalText}
                        onChange={(e) => setDraft((p) => ({ ...p, continueLocalText: e.target.value }))}
                        maxLength={50}
                        className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="font-medium text-slate-700">Teks Footer</span>
                      <input
                        type="text"
                        value={draft.footerText}
                        onChange={(e) => setDraft((p) => ({ ...p, footerText: e.target.value }))}
                        maxLength={80}
                        className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white"
                      />
                    </label>

                    <div className="border-t border-slate-200 pt-2.5 space-y-2">
                      <label className="flex items-center justify-between cursor-pointer">
                        <span className="font-medium text-slate-700">Tampilkan 3 Poin Keunggulan</span>
                        <input
                          type="checkbox"
                          checked={draft.showHighlights}
                          onChange={(e) =>
                            setDraft((p) => ({ ...p, showHighlights: e.target.checked }))
                          }
                          className="h-4 w-4 rounded border-slate-300"
                        />
                      </label>
                      {draft.showHighlights &&
                        draft.highlights.slice(0, 3).map((hl, idx) => (
                          <div key={idx} className="p-2 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                            <input
                              type="text"
                              maxLength={40}
                              value={hl.title}
                              onChange={(e) =>
                                setDraft((p) => {
                                  const next = [...p.highlights];
                                  next[idx] = { ...next[idx], title: e.target.value };
                                  return { ...p, highlights: next };
                                })
                              }
                              placeholder={`Judul poin ${idx + 1}`}
                              className="w-full px-2 py-1 text-[11px] font-medium bg-white border border-slate-300 rounded"
                            />
                            <input
                              type="text"
                              maxLength={110}
                              value={hl.desc}
                              onChange={(e) =>
                                setDraft((p) => {
                                  const next = [...p.highlights];
                                  next[idx] = { ...next[idx], desc: e.target.value };
                                  return { ...p, highlights: next };
                                })
                              }
                              placeholder={`Deskripsi poin ${idx + 1}`}
                              className="w-full px-2 py-1 text-[11px] bg-white border border-slate-300 rounded"
                            />
                          </div>
                        ))}
                    </div>
                  </div>
                )}

                {/* TAB 3: WARNA */}
                {editorTab === 'warna' && (
                  <div className="space-y-4 text-xs">
                    <div className="space-y-1.5">
                      <span className="font-medium text-slate-700 block">
                        Preset Warna Cepat (12 Tema)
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
                        Warna Kustom (Kode Hex / Picker)
                      </span>
                      {(
                        [
                          { key: 'accentColor', label: 'Aksen & Tombol' },
                          { key: 'pageBgColor', label: 'Latar Halaman' },
                          { key: 'cardBgColor', label: 'Latar Kartu' },
                          { key: 'textColor', label: 'Teks Judul' },
                          { key: 'mutedTextColor', label: 'Teks Isi' },
                        ] as const
                      ).map((field) => {
                        const validColor = isValidHexColor(draft[field.key])
                          ? draft[field.key]
                          : DEFAULT_LOBBY_CONFIG[field.key];
                        return (
                          <div
                            key={field.key}
                            className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5"
                          >
                            <span className="text-[11px] font-medium text-slate-700">
                              {field.label}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                maxLength={7}
                                value={draft[field.key]}
                                onChange={(e) =>
                                  setDraft((p) => ({
                                    ...p,
                                    [field.key]: e.target.value,
                                  }))
                                }
                                onBlur={(e) =>
                                  setDraft((p) => ({
                                    ...p,
                                    [field.key]: normalizeHexInput(
                                      e.target.value,
                                      DEFAULT_LOBBY_CONFIG[field.key]
                                    ),
                                  }))
                                }
                                className="w-[68px] font-mono text-[10px] uppercase px-1.5 py-0.5 bg-white border border-slate-300 rounded text-center"
                              />
                              <input
                                type="color"
                                value={validColor}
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
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* TAB 4: FONT */}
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
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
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

                {/* TAB 5: GAMBAR */}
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
                          !heroImgFailed &&
                          draft.heroImageUrl &&
                          isSafeHeroImageUrl(draft.heroImageUrl)
                            ? draft.heroImageUrl
                            : lobbyHeroImg
                        }
                        alt="Pratinjau gambar lobby"
                        referrerPolicy="no-referrer"
                        onError={() => setHeroImgFailed(true)}
                        className={`w-full h-full ${
                          draft.heroImageFit === 'contain' ? 'object-contain p-2' : 'object-cover'
                        }`}
                      />
                    </div>

                    <div className="space-y-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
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
                          Gambar kustom aktif ({imageSizeKb} KB, siap disinkronkan).
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5 border-t border-slate-200 pt-3">
                      <span className="font-medium text-slate-700 block">
                        Atau Tautan URL Gambar (https://)
                      </span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="url"
                          value={imageUrlInput}
                          onChange={(e) => setImageUrlInput(e.target.value)}
                          placeholder="https://contoh.com/banner.jpg"
                          className="flex-1 min-w-0 px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs"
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
