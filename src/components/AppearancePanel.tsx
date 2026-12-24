import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Eye,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  Loader2,
  Moon,
  Palette,
  RotateCcw,
  ScanBarcode,
  Store,
  Sun,
  Type,
  Undo2,
  Upload,
  Warehouse,
} from 'lucide-react';
import lobbyHeroImg from '../assets/images/lobby_inventory_hero_1797872622715.jpg';
import {
  APP_FONT_OPTIONS,
  APP_THEME_PRESETS,
  applyAppearanceToDocument,
  DEFAULT_APP_APPEARANCE,
  deriveHoverHex,
  deriveSoftBgHex,
  saveCachedAppearanceConfig,
  savePublicAppearanceConfig,
  type AppAppearanceConfig,
  type AppCornerStyle,
  type AppDensity,
  type AppFontScale,
  type AppHeaderStyle,
  type AppSidebarStyle,
  type AppSurfaceTheme,
} from '../services/themeConfigService';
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

interface AppearancePanelProps {
  appearance: AppAppearanceConfig;
  onChangeAppearance: (next: AppAppearanceConfig) => void;
  canEditGlobal: boolean;
  canEditLobby?: boolean;
  ownerUid?: string;
  ownerEmail?: string | null;
  onOpenFullLobbyPreview: () => void;
}

type MainTab = 'app' | 'lobby';
type LobbySubTab = 'gaya' | 'teks' | 'warna' | 'font' | 'gambar';

const HIGHLIGHT_ICONS = [Warehouse, Store, ScanBarcode];

export const AppearancePanel: React.FC<AppearancePanelProps> = ({
  appearance,
  onChangeAppearance,
  canEditGlobal,
  canEditLobby = false,
  ownerUid,
  ownerEmail,
  onOpenFullLobbyPreview,
}) => {
  const [mainTab, setMainTab] = useState<MainTab>('app');

  useEffect(() => {
    if (!canEditLobby && mainTab === 'lobby') {
      setMainTab('app');
    }
  }, [canEditLobby, mainTab]);

  // --- App Theme State (fixed: no circular useEffect loop or stuck unsaved state) ---
  const [appDraft, setAppDraft] = useState<AppAppearanceConfig>(appearance);
  const [isAppDirty, setIsAppDirty] = useState(false);
  const [savingApp, setSavingApp] = useState(false);
  const [appNotice, setAppNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const committedAppearanceRef = useRef<AppAppearanceConfig>(appearance);
  const isAppDirtyRef = useRef(false);

  useEffect(() => {
    committedAppearanceRef.current = appearance;
    if (!isAppDirtyRef.current) {
      setAppDraft(appearance);
    }
  }, [appearance]);

  // Preview CSS variables directly on document while editing; revert cleanly on unmount if unsaved
  useEffect(() => {
    applyAppearanceToDocument(appDraft);
  }, [appDraft]);

  useEffect(() => {
    return () => {
      if (isAppDirtyRef.current) {
        applyAppearanceToDocument(committedAppearanceRef.current);
      }
    };
  }, []);

  const updateAppDraft = (
    updater: (prev: AppAppearanceConfig) => AppAppearanceConfig
  ) => {
    setAppNotice(null);
    isAppDirtyRef.current = true;
    setIsAppDirty(true);
    setAppDraft(updater);
  };

  const handleDiscardAppDraft = () => {
    isAppDirtyRef.current = false;
    setIsAppDirty(false);
    setAppDraft(committedAppearanceRef.current);
    applyAppearanceToDocument(committedAppearanceRef.current);
    setAppNotice({ type: 'ok', text: 'Perubahan yang belum disimpan telah dibatalkan.' });
  };

  // --- Lobby Editor State ---
  const [lobbyCommitted, setLobbyCommitted] = useState<LobbyConfig>(() => loadCachedLobbyConfig());
  const [lobbyDraft, setLobbyDraft] = useState<LobbyConfig>(() => loadCachedLobbyConfig());
  const [isLobbyDirty, setIsLobbyDirty] = useState(false);
  const isLobbyDirtyRef = useRef(false);
  const [lobbySubTab, setLobbySubTab] = useState<LobbySubTab>('gaya');
  const [savingLobby, setSavingLobby] = useState(false);
  const [uploadingLobbyImg, setUploadingLobbyImg] = useState(false);
  const [lobbyUrlInput, setLobbyUrlInput] = useState('');
  const [lobbyImgFailed, setLobbyImgFailed] = useState(false);
  const [lobbyNotice, setLobbyNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const lobbyFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const unsub = subscribePublicLobbyConfig(
      (remote) => {
        if (remote) {
          setLobbyCommitted(remote);
          if (!isLobbyDirtyRef.current) {
            setLobbyDraft(remote);
            setLobbyUrlInput(
              remote.heroImageUrl.startsWith('https://') ? remote.heroImageUrl : ''
            );
          }
        }
      },
      () => {
        // Keep local cache if offline
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    setLobbyImgFailed(false);
  }, [lobbyDraft.heroImageUrl]);

  const updateLobbyDraft = (updater: (prev: LobbyConfig) => LobbyConfig) => {
    setLobbyNotice(null);
    isLobbyDirtyRef.current = true;
    setIsLobbyDirty(true);
    setLobbyDraft(updater);
  };

  const handleDiscardLobbyDraft = () => {
    isLobbyDirtyRef.current = false;
    setIsLobbyDirty(false);
    setLobbyDraft(lobbyCommitted);
    setLobbyUrlInput(
      lobbyCommitted.heroImageUrl.startsWith('https://') ? lobbyCommitted.heroImageUrl : ''
    );
    setLobbyNotice({ type: 'ok', text: 'Perubahan Lobby yang belum disimpan dibatalkan.' });
  };

  const handleSaveAppLocal = () => {
    const cleanHex = isValidHexColor(appDraft.accentColor)
      ? appDraft.accentColor.toLowerCase()
      : DEFAULT_APP_APPEARANCE.accentColor;
    const normalized: AppAppearanceConfig = {
      ...appDraft,
      accentColor: cleanHex,
      accentHoverColor: isValidHexColor(appDraft.accentHoverColor)
        ? appDraft.accentHoverColor.toLowerCase()
        : deriveHoverHex(cleanHex),
      accentSoftBg: isValidHexColor(appDraft.accentSoftBg)
        ? appDraft.accentSoftBg.toLowerCase()
        : deriveSoftBgHex(cleanHex),
    };
    saveCachedAppearanceConfig(normalized);
    committedAppearanceRef.current = normalized;
    isAppDirtyRef.current = false;
    setIsAppDirty(false);
    setAppDraft(normalized);
    onChangeAppearance(normalized);
    setAppNotice({
      type: 'ok',
      text: 'Tampilan aplikasi disimpan di perangkat ini.',
    });
  };

  const handleSaveAppGlobal = async () => {
    setAppNotice(null);
    if (!canEditGlobal || !ownerUid) {
      handleSaveAppLocal();
      return;
    }
    const cleanHex = isValidHexColor(appDraft.accentColor)
      ? appDraft.accentColor.toLowerCase()
      : DEFAULT_APP_APPEARANCE.accentColor;
    const normalized: AppAppearanceConfig = {
      ...appDraft,
      accentColor: cleanHex,
      accentHoverColor: deriveHoverHex(cleanHex),
      accentSoftBg: deriveSoftBgHex(cleanHex),
    };
    setSavingApp(true);
    try {
      const saved = await savePublicAppearanceConfig(ownerUid, ownerEmail, normalized);
      committedAppearanceRef.current = saved;
      isAppDirtyRef.current = false;
      setIsAppDirty(false);
      setAppDraft(saved);
      onChangeAppearance(saved);
      setAppNotice({
        type: 'ok',
        text: 'Tema aplikasi berhasil disimpan ke cloud dan diterapkan ke semua perangkat.',
      });
    } catch (err) {
      saveCachedAppearanceConfig(normalized);
      committedAppearanceRef.current = normalized;
      isAppDirtyRef.current = false;
      setIsAppDirty(false);
      setAppDraft(normalized);
      onChangeAppearance(normalized);
      setAppNotice({
        type: 'err',
        text: `${formatConfigError(
          err,
          'Gagal menyimpan tema global ke cloud.'
        )} (Tetap aktif di perangkat ini.)`,
      });
    } finally {
      setSavingApp(false);
    }
  };

  const handleResetApp = async () => {
    const reset = { ...DEFAULT_APP_APPEARANCE };
    setAppDraft(reset);
    saveCachedAppearanceConfig(reset);
    committedAppearanceRef.current = reset;
    isAppDirtyRef.current = false;
    setIsAppDirty(false);
    onChangeAppearance(reset);
    if (canEditGlobal && ownerUid) {
      setSavingApp(true);
      try {
        await savePublicAppearanceConfig(ownerUid, ownerEmail, reset);
        setAppNotice({
          type: 'ok',
          text: 'Tampilan aplikasi dikembalikan ke default di semua perangkat.',
        });
      } catch (err) {
        setAppNotice({
          type: 'err',
          text: `${formatConfigError(err, 'Gagal mereset di cloud.')} (Sudah direset lokal.)`,
        });
      } finally {
        setSavingApp(false);
      }
    } else {
      setAppNotice({ type: 'ok', text: 'Tampilan aplikasi dikembalikan ke default.' });
    }
  };

  const handleUploadLobbyImage = async (file: File) => {
    setLobbyNotice(null);
    setUploadingLobbyImg(true);
    try {
      const dataUrl = await compressLobbyImageFile(file);
      updateLobbyDraft((prev) => ({ ...prev, heroImageUrl: dataUrl, showHeroImage: true }));
      setLobbyUrlInput('');
      setLobbyNotice({ type: 'ok', text: 'Gambar siap digunakan. Klik Simpan untuk menerapkan.' });
    } catch (err) {
      setLobbyNotice({
        type: 'err',
        text: formatConfigError(err, 'Gagal memproses gambar.'),
      });
    } finally {
      setUploadingLobbyImg(false);
      if (lobbyFileRef.current) lobbyFileRef.current.value = '';
    }
  };

  const handleApplyLobbyUrl = () => {
    const trimmed = lobbyUrlInput.trim();
    if (!trimmed) {
      updateLobbyDraft((prev) => ({ ...prev, heroImageUrl: '' }));
      return;
    }
    if (!/^https:\/\//i.test(trimmed) || !isSafeHeroImageUrl(trimmed)) {
      setLobbyNotice({ type: 'err', text: 'Gunakan URL gambar https:// yang valid.' });
      return;
    }
    updateLobbyDraft((prev) => ({ ...prev, heroImageUrl: trimmed, showHeroImage: true }));
  };

  const handleSaveLobby = async () => {
    setLobbyNotice(null);
    if (!canEditGlobal || !ownerUid) {
      setLobbyNotice({
        type: 'err',
        text: 'Silakan login dengan akun Admin / Super Admin untuk menyimpan Tampilan Lobby.',
      });
      return;
    }
    setSavingLobby(true);
    try {
      const saved = await savePublicLobbyConfig(ownerUid, ownerEmail, lobbyDraft);
      setLobbyCommitted(saved);
      setLobbyDraft(saved);
      isLobbyDirtyRef.current = false;
      setIsLobbyDirty(false);
      setLobbyNotice({
        type: 'ok',
        text: 'Tampilan Lobby berhasil disimpan & disinkronkan ke semua perangkat.',
      });
    } catch (err) {
      setLobbyNotice({
        type: 'err',
        text: formatConfigError(err, 'Gagal menyimpan tampilan Lobby ke cloud.'),
      });
    } finally {
      setSavingLobby(false);
    }
  };

  const handleResetLobby = async () => {
    const reset = {
      ...DEFAULT_LOBBY_CONFIG,
      highlights: DEFAULT_LOBBY_HIGHLIGHTS.map((h) => ({ ...h })),
    };
    setLobbyDraft(reset);
    setLobbyUrlInput('');
    if (canEditGlobal && ownerUid) {
      setSavingLobby(true);
      try {
        const saved = await savePublicLobbyConfig(ownerUid, ownerEmail, reset);
        setLobbyCommitted(saved);
        setLobbyDraft(saved);
        isLobbyDirtyRef.current = false;
        setIsLobbyDirty(false);
        setLobbyNotice({ type: 'ok', text: 'Tampilan Lobby dikembalikan ke default.' });
      } catch (err) {
        setLobbyNotice({
          type: 'err',
          text: formatConfigError(err, 'Gagal mereset tampilan Lobby di cloud.'),
        });
      } finally {
        setSavingLobby(false);
      }
    }
  };

  // --- Computed Lobby Preview Styles ---
  const previewAccent = isValidHexColor(lobbyDraft.accentColor)
    ? lobbyDraft.accentColor
    : '#0f172a';
  const previewBg = isValidHexColor(lobbyDraft.pageBgColor)
    ? lobbyDraft.pageBgColor
    : '#f8fafc';
  const previewCard = isValidHexColor(lobbyDraft.cardBgColor)
    ? lobbyDraft.cardBgColor
    : '#ffffff';
  const previewText = isValidHexColor(lobbyDraft.textColor)
    ? lobbyDraft.textColor
    : '#0f172a';
  const previewMuted = isValidHexColor(lobbyDraft.mutedTextColor)
    ? lobbyDraft.mutedTextColor
    : '#475569';
  const previewBtnText = isDarkColor(previewAccent) ? '#ffffff' : '#0f172a';
  const previewCardDark = isDarkColor(previewCard);
  const previewPageDark = isDarkColor(previewBg);
  const previewCorner = getLobbyCornerRadiusPx(lobbyDraft.cornerStyle);
  const previewBtnRadius = getLobbyButtonRadiusPx(lobbyDraft.buttonStyle);
  const previewBgStyle = getLobbyPageBackgroundStyle(lobbyDraft.bgStyle, previewBg, previewAccent);
  const activeHeroSrc =
    !lobbyImgFailed && lobbyDraft.heroImageUrl && isSafeHeroImageUrl(lobbyDraft.heroImageUrl)
      ? lobbyDraft.heroImageUrl
      : lobbyHeroImg;

  const previewCardStyle: React.CSSProperties =
    lobbyDraft.cardStyle === 'glass'
      ? {
          backgroundColor: hexToRgba(previewCard, previewCardDark ? 0.72 : 0.8),
          borderColor: hexToRgba(previewCardDark ? '#ffffff' : previewAccent, 0.2),
          backdropFilter: 'blur(8px)',
          borderRadius: Math.max(6, previewCorner - 4),
        }
      : lobbyDraft.cardStyle === 'elevated'
      ? {
          backgroundColor: previewCard,
          borderColor: previewCardDark ? 'rgba(255,255,255,0.12)' : '#e2e8f0',
          boxShadow: '0 14px 30px rgba(15,23,42,0.16)',
          borderRadius: Math.max(6, previewCorner - 4),
        }
      : lobbyDraft.cardStyle === 'bordered'
      ? {
          backgroundColor: previewCard,
          borderColor: previewAccent,
          borderWidth: 2,
          borderRadius: Math.max(6, previewCorner - 4),
        }
      : {
          backgroundColor: previewCard,
          borderColor: previewCardDark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.09)',
          borderRadius: Math.max(6, previewCorner - 4),
        };

  const appAccentPreview = isValidHexColor(appDraft.accentColor)
    ? appDraft.accentColor
    : '#0f172a';
  const appAccentTextPreview = isDarkColor(appAccentPreview) ? '#ffffff' : '#0f172a';
  const previewSurfaceBg =
    appDraft.mode === 'dark'
      ? '#0b1120'
      : appDraft.surfaceTheme === 'warm'
      ? '#f6f3ed'
      : appDraft.surfaceTheme === 'soft-gray'
      ? '#eef1f5'
      : '#f8fafc';
  const previewSidebarBg =
    appDraft.sidebarStyle === 'accent'
      ? appAccentPreview
      : appDraft.sidebarStyle === 'dark' || appDraft.mode === 'dark'
      ? '#0f172a'
      : '#ffffff';
  const previewSidebarText =
    appDraft.sidebarStyle === 'accent'
      ? appAccentTextPreview
      : appDraft.sidebarStyle === 'dark' || appDraft.mode === 'dark'
      ? '#e2e8f0'
      : '#334155';
  const previewHeaderBg =
    appDraft.headerStyle === 'accent'
      ? appAccentPreview
      : appDraft.headerStyle === 'soft'
      ? deriveSoftBgHex(appAccentPreview)
      : appDraft.mode === 'dark'
      ? '#0f172a'
      : '#ffffff';
  const previewHeaderText =
    appDraft.headerStyle === 'accent'
      ? appAccentTextPreview
      : appDraft.mode === 'dark'
      ? '#f1f5f9'
      : '#0f172a';

  if (!canEditGlobal || !canEditLobby || !ownerUid) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 text-center space-y-2">
        <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
          <Palette className="w-5 h-5" />
        </div>
        <h2 className="text-sm font-bold text-slate-900">Akses Khusus Admin</h2>
        <p className="text-xs text-slate-500 max-w-sm mx-auto">
          Menu Tampilan &amp; Lobby hanya dapat diakses dan diubah oleh akun Admin / Super Admin aktif.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header + Main Tab Switcher */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl app-accent-active flex items-center justify-center shrink-0">
            <Palette className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Tampilan &amp; Lobby</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Atur tema warna, nuansa sidebar/header, font, tata letak, serta halaman Lobby secara variatif.
            </p>
          </div>
        </div>

        <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl text-xs font-semibold shrink-0">
          <button
            type="button"
            onClick={() => setMainTab('app')}
            className={`px-3.5 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
              mainTab === 'app'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Tampilan Aplikasi
            {isAppDirty && <span className="ml-1.5 inline-block w-1.5 h-1.5 rounded-full bg-amber-500" />}
          </button>
          {canEditLobby && (
            <button
              type="button"
              onClick={() => setMainTab('lobby')}
              className={`px-3.5 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                mainTab === 'lobby'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tampilan Lobby
              {isLobbyDirty && <span className="ml-1.5 inline-block w-1.5 h-1.5 rounded-full bg-amber-500" />}
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: TAMPILAN APLIKASI */}
      {mainTab === 'app' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-5">
            {appNotice && (
              <div
                className={`px-3.5 py-2.5 rounded-lg border text-xs flex items-center gap-2 ${
                  appNotice.type === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                <Check className="w-4 h-4 shrink-0" />
                <span>{appNotice.text}</span>
              </div>
            )}

            {/* 1. Preset Warna + Custom Hex */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900">
                  Warna Aksen Aplikasi (12 Preset + Kustom)
                </span>
                <label className="inline-flex items-center gap-2 text-[11px] font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1">
                  <span>Kustom:</span>
                  <input
                    type="text"
                    maxLength={7}
                    value={appDraft.accentColor}
                    onChange={(e) =>
                      updateAppDraft((p) => ({
                        ...p,
                        presetId: 'custom',
                        accentColor: e.target.value,
                      }))
                    }
                    onBlur={(e) => {
                      const hex = normalizeHexInput(e.target.value, '#0f172a');
                      updateAppDraft((p) => ({
                        ...p,
                        presetId: 'custom',
                        accentColor: hex,
                        accentHoverColor: deriveHoverHex(hex),
                        accentSoftBg: deriveSoftBgHex(hex),
                      }));
                    }}
                    className="w-[66px] font-mono text-[10px] uppercase bg-white border border-slate-300 rounded px-1 py-0.5 text-center"
                  />
                  <input
                    type="color"
                    value={appAccentPreview}
                    onChange={(e) => {
                      const hex = e.target.value;
                      updateAppDraft((p) => ({
                        ...p,
                        presetId: 'custom',
                        accentColor: hex,
                        accentHoverColor: deriveHoverHex(hex),
                        accentSoftBg: deriveSoftBgHex(hex),
                      }));
                    }}
                    aria-label="Pilih warna aksen kustom"
                    className="w-6 h-5 border-0 bg-transparent cursor-pointer p-0"
                  />
                </label>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {APP_THEME_PRESETS.map((preset) => {
                  const active = appDraft.presetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        updateAppDraft((p) => ({
                          ...p,
                          presetId: preset.id,
                          accentColor: preset.accentColor,
                          accentHoverColor: preset.accentHoverColor,
                          accentSoftBg: preset.accentSoftBg,
                        }))
                      }
                      className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-left text-xs font-medium transition-all ${
                        active
                          ? 'border-slate-900 bg-slate-100 text-slate-900 ring-1 ring-slate-900/20'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className="w-4 h-4 rounded-full shrink-0 border border-black/10 flex items-center justify-center"
                        style={{ backgroundColor: preset.accentColor }}
                      >
                        {active && <Check className="w-2.5 h-2.5 text-white" />}
                      </span>
                      <span className="truncate">{preset.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Mode & Nuansa Latar */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-slate-200 pt-4">
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-900">Mode Warna</div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => updateAppDraft((p) => ({ ...p, mode: 'light' }))}
                    className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium ${
                      appDraft.mode === 'light'
                        ? 'border-slate-900 bg-slate-100 text-slate-900'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5 text-amber-500" />
                    Terang
                  </button>
                  <button
                    type="button"
                    onClick={() => updateAppDraft((p) => ({ ...p, mode: 'dark' }))}
                    className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium ${
                      appDraft.mode === 'dark'
                        ? 'border-slate-900 bg-slate-100 text-slate-900'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    <Moon className="w-3.5 h-3.5 text-indigo-500" />
                    Gelap
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-900">Nuansa Latar (Mode Terang)</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'clean', label: 'Bersih' },
                      { id: 'warm', label: 'Krem' },
                      { id: 'soft-gray', label: 'Abu Halus' },
                    ] as Array<{ id: AppSurfaceTheme; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={appDraft.mode === 'dark'}
                      onClick={() => updateAppDraft((p) => ({ ...p, surfaceTheme: opt.id }))}
                      className={`px-2 py-2 rounded-lg border text-xs font-medium disabled:opacity-45 ${
                        appDraft.surfaceTheme === opt.id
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

            {/* 3. Gaya Sidebar & Header */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-slate-200 pt-4">
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-900">Gaya Sidebar</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'light', label: 'Terang' },
                      { id: 'dark', label: 'Gelap' },
                      { id: 'accent', label: 'Aksen' },
                    ] as Array<{ id: AppSidebarStyle; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateAppDraft((p) => ({ ...p, sidebarStyle: opt.id }))}
                      className={`px-2 py-2 rounded-lg border text-xs font-medium ${
                        appDraft.sidebarStyle === opt.id
                          ? 'border-slate-900 bg-slate-100 text-slate-900'
                          : 'border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-900">Gaya Header Atas</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'clean', label: 'Bersih' },
                      { id: 'soft', label: 'Lembut' },
                      { id: 'accent', label: 'Aksen' },
                    ] as Array<{ id: AppHeaderStyle; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateAppDraft((p) => ({ ...p, headerStyle: opt.id }))}
                      className={`px-2 py-2 rounded-lg border text-xs font-medium ${
                        appDraft.headerStyle === opt.id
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

            {/* 4. Font & Ukuran Teks */}
            <div className="space-y-3 border-t border-slate-200 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900">Font Aplikasi</span>
                <div className="inline-flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg text-[11px]">
                  {(
                    [
                      { id: 'sm', label: 'Ringkas' },
                      { id: 'md', label: 'Normal' },
                      { id: 'lg', label: 'Besar' },
                    ] as Array<{ id: AppFontScale; label: string }>
                  ).map((sc) => (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => updateAppDraft((p) => ({ ...p, fontScale: sc.id }))}
                      className={`px-2 py-1 rounded-md font-medium ${
                        appDraft.fontScale === sc.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      {sc.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {APP_FONT_OPTIONS.map((font) => {
                  const active = appDraft.fontId === font.id;
                  return (
                    <button
                      key={font.id}
                      type="button"
                      onClick={() => updateAppDraft((p) => ({ ...p, fontId: font.id }))}
                      className={`px-3 py-2 rounded-lg border text-left transition-colors ${
                        active
                          ? 'border-slate-900 bg-slate-100 text-slate-900'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-xs font-semibold" style={{ fontFamily: font.cssFamily }}>
                        {font.label}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{font.sample}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 5. Kerapatan & Gaya Sudut */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-slate-200 pt-4">
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-900">Kerapatan Tabel</div>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'comfortable', label: 'Nyaman' },
                      { id: 'compact', label: 'Kompak' },
                    ] as Array<{ id: AppDensity; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateAppDraft((p) => ({ ...p, density: opt.id }))}
                      className={`px-3 py-2 rounded-lg border text-xs font-medium transition-colors ${
                        appDraft.density === opt.id
                          ? 'border-slate-900 bg-slate-100 text-slate-900'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-900">Gaya Sudut</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'sharp', label: 'Tajam' },
                      { id: 'default', label: 'Standar' },
                      { id: 'rounded', label: 'Bulat' },
                    ] as Array<{ id: AppCornerStyle; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateAppDraft((p) => ({ ...p, cornerStyle: opt.id }))}
                      className={`px-2 py-2 rounded-lg border text-xs font-medium transition-colors ${
                        appDraft.cornerStyle === opt.id
                          ? 'border-slate-900 bg-slate-100 text-slate-900'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* 6. Brand Header & Monogram Badge */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 border-t border-slate-200 pt-4">
              <label className="block space-y-1 text-xs sm:col-span-2">
                <span className="font-semibold text-slate-700">Inisial</span>
                <input
                  type="text"
                  maxLength={3}
                  placeholder="EV"
                  value={appDraft.brandBadgeText}
                  onChange={(e) =>
                    updateAppDraft((p) => ({
                      ...p,
                      brandBadgeText: e.target.value.toUpperCase().slice(0, 3),
                    }))
                  }
                  className="w-full px-2 py-2 bg-slate-50 border border-slate-300 rounded-lg text-center font-bold uppercase"
                />
              </label>
              <label className="block space-y-1 text-xs sm:col-span-5">
                <span className="font-semibold text-slate-700">Nama Aplikasi di Header</span>
                <input
                  type="text"
                  maxLength={32}
                  value={appDraft.brandTitle}
                  onChange={(e) => updateAppDraft((p) => ({ ...p, brandTitle: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
                />
              </label>
              <label className="block space-y-1 text-xs sm:col-span-5">
                <span className="font-semibold text-slate-700">Subjudul Singkat</span>
                <input
                  type="text"
                  maxLength={48}
                  value={appDraft.brandSubtitle}
                  onChange={(e) => updateAppDraft((p) => ({ ...p, brandSubtitle: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
                />
              </label>
            </div>
          </div>

          {/* Live Preview & Actions */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900">Pratinjau Langsung</span>
                {isAppDirty && (
                  <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                    Belum disimpan
                  </span>
                )}
              </div>
              <div
                className="border border-slate-200 overflow-hidden flex min-h-[180px]"
                style={{
                  backgroundColor: previewSurfaceBg,
                  borderRadius:
                    appDraft.cornerStyle === 'rounded'
                      ? 18
                      : appDraft.cornerStyle === 'sharp'
                      ? 4
                      : 12,
                }}
              >
                {/* Mini Sidebar */}
                <div
                  className="w-24 shrink-0 p-2.5 border-r flex flex-col gap-1.5 text-[10px]"
                  style={{
                    backgroundColor: previewSidebarBg,
                    color: previewSidebarText,
                    borderColor:
                      appDraft.sidebarStyle === 'accent' ||
                      appDraft.sidebarStyle === 'dark' ||
                      appDraft.mode === 'dark'
                        ? 'rgba(255,255,255,0.12)'
                        : '#e2e8f0',
                  }}
                >
                  <div className="flex items-center gap-1.5 pb-1.5 border-b border-current/10">
                    {appDraft.brandBadgeText && (
                      <span
                        className="px-1 py-0.5 rounded text-[9px] font-bold shrink-0"
                        style={{
                          backgroundColor:
                            appDraft.sidebarStyle === 'accent'
                              ? 'rgba(255,255,255,0.22)'
                              : appAccentPreview,
                          color:
                            appDraft.sidebarStyle === 'accent'
                              ? appAccentTextPreview
                              : appAccentTextPreview,
                        }}
                      >
                        {appDraft.brandBadgeText}
                      </span>
                    )}
                    <span className="font-bold truncate">{appDraft.brandTitle || 'EventApps'}</span>
                  </div>
                  <div
                    className="px-2 py-1 rounded font-semibold"
                    style={{
                      backgroundColor:
                        appDraft.sidebarStyle === 'accent'
                          ? 'rgba(255,255,255,0.2)'
                          : appAccentPreview,
                      color:
                        appDraft.sidebarStyle === 'accent'
                          ? appAccentTextPreview
                          : appAccentTextPreview,
                    }}
                  >
                    Dashboard
                  </div>
                  <div className="px-2 py-1 opacity-75">Keluar</div>
                  <div className="px-2 py-1 opacity-75">Kurir</div>
                </div>

                {/* Mini Main */}
                <div className="flex-1 min-w-0 flex flex-col">
                  <div
                    className="px-3 py-2 border-b flex items-center justify-between text-[10px]"
                    style={{
                      backgroundColor: previewHeaderBg,
                      color: previewHeaderText,
                      borderColor:
                        appDraft.headerStyle === 'accent' || appDraft.mode === 'dark'
                          ? 'rgba(255,255,255,0.12)'
                          : '#e2e8f0',
                    }}
                  >
                    <span className="font-semibold truncate">
                      {appDraft.brandSubtitle || 'Guardian Indonesia'}
                    </span>
                    <span
                      className="px-2 py-0.5 rounded text-[9px] font-semibold"
                      style={{ backgroundColor: appAccentPreview, color: appAccentTextPreview }}
                    >
                      Aktif
                    </span>
                  </div>
                  <div
                    className="p-3 space-y-2 text-[10px] flex-1"
                    style={{ color: appDraft.mode === 'dark' ? '#f1f5f9' : '#0f172a' }}
                  >
                    <div
                      className="p-2 rounded border flex items-center justify-between"
                      style={{
                        backgroundColor: appDraft.mode === 'dark' ? '#111827' : '#ffffff',
                        borderColor: appDraft.mode === 'dark' ? '#1f2937' : '#e2e8f0',
                      }}
                    >
                      <span>Total SKU Aktif</span>
                      <span className="font-mono font-bold">142 SKU</span>
                    </div>
                    <div className="flex gap-1.5">
                      <span
                        className="flex-1 text-center py-1 rounded font-semibold"
                        style={{ backgroundColor: appAccentPreview, color: appAccentTextPreview }}
                      >
                        Tombol Utama
                      </span>
                      <span
                        className="px-2.5 py-1 rounded font-medium border"
                        style={{ borderColor: appDraft.mode === 'dark' ? '#334155' : '#cbd5e1' }}
                      >
                        Batal
                      </span>
                    </div>
                  </div>
                </div>
              </div>
              <p className="text-[11px] text-slate-500">
                Jika Anda keluar dari menu ini tanpa menyimpan, pratinjau otomatis kembali ke pengaturan tersimpan.
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
              {canEditGlobal ? (
                <button
                  type="button"
                  disabled={savingApp}
                  onClick={() => void handleSaveAppGlobal()}
                  className="w-full py-2.5 px-4 text-xs font-semibold rounded-lg app-accent-active hover:opacity-90 disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-opacity"
                >
                  {savingApp ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Menyimpan ke Cloud...
                    </>
                  ) : (
                    'Simpan & Terapkan ke Semua Perangkat'
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSaveAppLocal}
                  className="w-full py-2.5 px-4 text-xs font-semibold rounded-lg app-accent-active hover:opacity-90 inline-flex items-center justify-center gap-2 transition-opacity"
                >
                  Simpan di Perangkat Ini
                </button>
              )}

              {isAppDirty && (
                <button
                  type="button"
                  onClick={handleDiscardAppDraft}
                  className="w-full py-2 px-4 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 inline-flex items-center justify-center gap-1.5"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  Batalkan Perubahan
                </button>
              )}

              <button
                type="button"
                disabled={savingApp}
                onClick={() => void handleResetApp()}
                className="w-full py-2 px-4 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset ke Default
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: TAMPILAN LOBBY */}
      {mainTab === 'lobby' && canEditLobby && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Lobby Live Mini Preview */}
          <div className="lg:col-span-7 space-y-3">
            <div
              className="rounded-2xl border border-slate-200 overflow-hidden shadow-xs p-4 sm:p-5 space-y-3"
              style={{
                ...previewBgStyle,
                color: previewText,
                fontFamily: FONT_CSS_MAP[lobbyDraft.bodyFont],
              }}
            >
              {lobbyDraft.announcementText && (
                <div
                  className="text-[10px] font-medium text-center py-1 px-2 rounded-md"
                  style={{ backgroundColor: previewAccent, color: previewBtnText }}
                >
                  {lobbyDraft.announcementText}
                </div>
              )}

              <div
                className="flex items-center justify-between gap-2 pb-2.5 border-b"
                style={{ borderColor: previewPageDark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.1)' }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold shrink-0"
                    style={{ backgroundColor: previewAccent, color: previewBtnText }}
                  >
                    {(lobbyDraft.brandName || 'E').slice(0, 1).toUpperCase()}
                  </span>
                  <span
                    className="text-sm font-bold truncate"
                    style={{ fontFamily: FONT_CSS_MAP[lobbyDraft.headingFont] }}
                  >
                    {lobbyDraft.brandName}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onOpenFullLobbyPreview}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-lg border border-black/15 bg-white/90 text-slate-800 hover:bg-white transition-colors shrink-0"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Buka Layar Penuh
                </button>
              </div>

              <div
                className={`border overflow-hidden grid grid-cols-1 ${
                  lobbyDraft.showHeroImage &&
                  (lobbyDraft.layoutStyle === 'split-right' || lobbyDraft.layoutStyle === 'split-left')
                    ? 'sm:grid-cols-12'
                    : ''
                }`}
                style={previewCardStyle}
              >
                {(() => {
                  const copyEl = (
                    <div
                      className={`${
                        lobbyDraft.showHeroImage &&
                        (lobbyDraft.layoutStyle === 'split-right' ||
                          lobbyDraft.layoutStyle === 'split-left')
                          ? 'sm:col-span-7'
                          : ''
                      } p-4 sm:p-5 space-y-2.5 flex flex-col justify-center ${
                        lobbyDraft.layoutStyle === 'centered' ? 'items-center text-center' : ''
                      }`}
                    >
                      <div
                        className="text-[10px] font-semibold uppercase tracking-wider"
                        style={{ color: previewAccent }}
                      >
                        {lobbyDraft.eyebrow}
                      </div>
                      <h3
                        className="text-lg sm:text-xl font-bold leading-tight"
                        style={{ fontFamily: FONT_CSS_MAP[lobbyDraft.headingFont] }}
                      >
                        {lobbyDraft.title}
                      </h3>
                      <p className="text-[11px] leading-relaxed" style={{ color: previewMuted }}>
                        {lobbyDraft.subtitle}
                      </p>
                      <div className="pt-1 flex flex-wrap items-center gap-2 text-[10px]">
                        <span
                          className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold"
                          style={{
                            backgroundColor: previewAccent,
                            color: previewBtnText,
                            borderRadius: previewBtnRadius,
                          }}
                        >
                          Masuk dengan Google
                        </span>
                        <span style={{ color: previewMuted }}>{lobbyDraft.continueLocalText}</span>
                      </div>
                    </div>
                  );

                  const imgEl = lobbyDraft.showHeroImage ? (
                    <div
                      className={`${
                        lobbyDraft.layoutStyle === 'split-right' ||
                        lobbyDraft.layoutStyle === 'split-left'
                          ? 'sm:col-span-5 min-h-[140px]'
                          : 'w-full h-36'
                      } overflow-hidden bg-slate-100`}
                    >
                      <img
                        src={activeHeroSrc}
                        alt="Pratinjau gambar lobby"
                        referrerPolicy="no-referrer"
                        onError={() => setLobbyImgFailed(true)}
                        className={`w-full h-full ${
                          lobbyDraft.heroImageFit === 'contain' ? 'object-contain p-2' : 'object-cover'
                        }`}
                      />
                    </div>
                  ) : null;

                  if (lobbyDraft.layoutStyle === 'banner-top' || lobbyDraft.layoutStyle === 'split-left') {
                    return (
                      <>
                        {imgEl}
                        {copyEl}
                      </>
                    );
                  }
                  return (
                    <>
                      {copyEl}
                      {imgEl}
                    </>
                  );
                })()}
              </div>

              {lobbyDraft.showHighlights && (
                <div className="grid grid-cols-3 gap-2 pt-1">
                  {lobbyDraft.highlights.slice(0, 3).map((hl, idx) => {
                    const Icon = HIGHLIGHT_ICONS[idx % HIGHLIGHT_ICONS.length];
                    return (
                      <div key={idx} className="flex items-start gap-1.5 text-[10px]">
                        <span
                          className="w-5 h-5 rounded flex items-center justify-center shrink-0"
                          style={{ backgroundColor: hexToRgba(previewAccent, 0.14), color: previewAccent }}
                        >
                          <Icon className="w-3 h-3" />
                        </span>
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{hl.title}</div>
                          <div className="truncate opacity-75">{hl.desc}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="text-[10px] text-center opacity-70 pt-1">{lobbyDraft.footerText}</div>
            </div>
          </div>

          {/* Lobby Editor Controls */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
            {!canEditGlobal ? (
              <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3.5 leading-relaxed">
                Pengeditan <strong>Tampilan Lobby</strong> hanya dapat disimpan oleh akun{' '}
                <strong>Admin / Super Admin / Pemilik</strong> yang sudah login. Anda tetap dapat
                melihat pratinjau di samping.
              </div>
            ) : (
              <>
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
                    const active = lobbySubTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setLobbySubTab(tab.id)}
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

                {lobbyNotice && (
                  <div
                    className={`px-3 py-2 rounded-lg border text-[11px] ${
                      lobbyNotice.type === 'ok'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-red-50 border-red-200 text-red-800'
                    }`}
                  >
                    {lobbyNotice.text}
                  </div>
                )}

                {lobbySubTab === 'gaya' && (
                  <div className="space-y-3 text-xs">
                    <div className="space-y-1.5">
                      <span className="font-medium text-slate-700 block">Template Cepat 1-Klik</span>
                      <div className="grid grid-cols-1 gap-1.5">
                        {LOBBY_STYLE_TEMPLATES.map((tpl) => (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() => updateLobbyDraft((p) => ({ ...p, ...tpl.patch }))}
                            className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-left transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 text-[11px]">{tpl.label}</div>
                              <div className="text-[10px] text-slate-500 truncate">{tpl.description}</div>
                            </div>
                            <span
                              className="w-4 h-4 rounded-full shrink-0 border border-black/15"
                              style={{ backgroundColor: tpl.patch.accentColor || '#0f172a' }}
                            />
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 border-t border-slate-200 pt-3">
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
                          onClick={() => updateLobbyDraft((p) => ({ ...p, layoutStyle: opt.id }))}
                          className={`py-1.5 px-2 rounded-lg border text-[11px] font-medium ${
                            lobbyDraft.layoutStyle === opt.id
                              ? 'border-slate-900 bg-slate-100 text-slate-900'
                              : 'border-slate-200 bg-white text-slate-600'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { id: 'solid', label: 'Latar Polos' },
                          { id: 'gradient', label: 'Latar Gradasi' },
                          { id: 'dots', label: 'Pola Titik' },
                          { id: 'grid', label: 'Pola Grid' },
                        ] as Array<{ id: LobbyBgStyle; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateLobbyDraft((p) => ({ ...p, bgStyle: opt.id }))}
                          className={`py-1.5 px-2 rounded-lg border text-[11px] font-medium ${
                            lobbyDraft.bgStyle === opt.id
                              ? 'border-slate-900 bg-slate-100 text-slate-900'
                              : 'border-slate-200 bg-white text-slate-600'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={lobbyDraft.cardStyle}
                        onChange={(e) =>
                          updateLobbyDraft((p) => ({
                            ...p,
                            cardStyle: e.target.value as LobbyCardStyle,
                          }))
                        }
                        className="w-full px-2 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-[11px]"
                      >
                        <option value="solid">Kartu Solid</option>
                        <option value="elevated">Kartu Bayangan</option>
                        <option value="glass">Kartu Kaca Blur</option>
                        <option value="bordered">Kartu Garis Aksen</option>
                      </select>
                      <select
                        value={lobbyDraft.buttonStyle}
                        onChange={(e) =>
                          updateLobbyDraft((p) => ({
                            ...p,
                            buttonStyle: e.target.value as LobbyButtonStyle,
                          }))
                        }
                        className="w-full px-2 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-[11px]"
                      >
                        <option value="default">Tombol Standar</option>
                        <option value="pill">Tombol Bulat</option>
                        <option value="sharp">Tombol Kotak</option>
                      </select>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'sharp', label: 'Sudut Tajam' },
                          { id: 'default', label: 'Standar' },
                          { id: 'rounded', label: 'Bulat' },
                        ] as Array<{ id: LobbyCornerStyle; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateLobbyDraft((p) => ({ ...p, cornerStyle: opt.id }))}
                          className={`py-1.5 px-2 rounded-lg border text-[11px] font-medium ${
                            lobbyDraft.cornerStyle === opt.id
                              ? 'border-slate-900 bg-slate-100 text-slate-900'
                              : 'border-slate-200 bg-white text-slate-600'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {lobbySubTab === 'teks' && (
                  <div className="space-y-2.5 text-xs max-h-[360px] overflow-y-auto pr-1">
                    <label className="block space-y-1">
                      <span className="font-medium text-slate-700">Bar Pengumuman Atas (Opsional)</span>
                      <input
                        type="text"
                        maxLength={140}
                        placeholder="Kosongkan jika tidak perlu"
                        value={lobbyDraft.announcementText}
                        onChange={(e) =>
                          updateLobbyDraft((p) => ({ ...p, announcementText: e.target.value }))
                        }
                        className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="font-medium text-slate-700">Nama Aplikasi</span>
                      <input
                        type="text"
                        maxLength={40}
                        value={lobbyDraft.brandName}
                        onChange={(e) =>
                          updateLobbyDraft((p) => ({ ...p, brandName: e.target.value }))
                        }
                        className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="font-medium text-slate-700">Label Kecil</span>
                      <input
                        type="text"
                        maxLength={50}
                        value={lobbyDraft.eyebrow}
                        onChange={(e) =>
                          updateLobbyDraft((p) => ({ ...p, eyebrow: e.target.value }))
                        }
                        className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="font-medium text-slate-700">Judul Utama</span>
                      <textarea
                        rows={2}
                        maxLength={120}
                        value={lobbyDraft.title}
                        onChange={(e) => updateLobbyDraft((p) => ({ ...p, title: e.target.value }))}
                        className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg resize-none"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="font-medium text-slate-700">Deskripsi Singkat</span>
                      <textarea
                        rows={2}
                        maxLength={220}
                        value={lobbyDraft.subtitle}
                        onChange={(e) =>
                          updateLobbyDraft((p) => ({ ...p, subtitle: e.target.value }))
                        }
                        className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg resize-none"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="font-medium text-slate-700">Teks Tombol Lanjut Lokal</span>
                      <input
                        type="text"
                        maxLength={50}
                        value={lobbyDraft.continueLocalText}
                        onChange={(e) =>
                          updateLobbyDraft((p) => ({ ...p, continueLocalText: e.target.value }))
                        }
                        className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="font-medium text-slate-700">Teks Footer</span>
                      <input
                        type="text"
                        maxLength={80}
                        value={lobbyDraft.footerText}
                        onChange={(e) =>
                          updateLobbyDraft((p) => ({ ...p, footerText: e.target.value }))
                        }
                        className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg"
                      />
                    </label>
                    <div className="border-t border-slate-200 pt-2.5 space-y-2">
                      <label className="flex items-center justify-between cursor-pointer">
                        <span className="font-medium text-slate-700">Tampilkan 3 Poin Keunggulan</span>
                        <input
                          type="checkbox"
                          checked={lobbyDraft.showHighlights}
                          onChange={(e) =>
                            updateLobbyDraft((p) => ({ ...p, showHighlights: e.target.checked }))
                          }
                          className="h-4 w-4 rounded border-slate-300"
                        />
                      </label>
                      {lobbyDraft.showHighlights &&
                        lobbyDraft.highlights.slice(0, 3).map((hl, idx) => (
                          <div key={idx} className="p-2 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                            <input
                              type="text"
                              maxLength={40}
                              value={hl.title}
                              onChange={(e) =>
                                updateLobbyDraft((p) => {
                                  const next = [...p.highlights];
                                  next[idx] = { ...next[idx], title: e.target.value };
                                  return { ...p, highlights: next };
                                })
                              }
                              className="w-full px-2 py-1 text-[11px] font-medium bg-white border border-slate-300 rounded"
                            />
                            <input
                              type="text"
                              maxLength={110}
                              value={hl.desc}
                              onChange={(e) =>
                                updateLobbyDraft((p) => {
                                  const next = [...p.highlights];
                                  next[idx] = { ...next[idx], desc: e.target.value };
                                  return { ...p, highlights: next };
                                })
                              }
                              className="w-full px-2 py-1 text-[11px] bg-white border border-slate-300 rounded"
                            />
                          </div>
                        ))}
                    </div>
                  </div>
                )}

                {lobbySubTab === 'warna' && (
                  <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-3 gap-1.5">
                      {LOBBY_ACCENT_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() =>
                            updateLobbyDraft((p) => ({
                              ...p,
                              accent: preset.id,
                              accentColor: preset.accentColor,
                              pageBgColor: preset.pageBgColor,
                              cardBgColor: preset.cardBgColor,
                              textColor: preset.textColor,
                              mutedTextColor: preset.mutedTextColor,
                            }))
                          }
                          className={`flex items-center gap-1.5 py-1.5 px-2 rounded-lg border text-[11px] font-medium ${
                            lobbyDraft.accent === preset.id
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
                      ))}
                    </div>
                    <div className="space-y-2 pt-2 border-t border-slate-200">
                      {(
                        [
                          { key: 'accentColor', label: 'Aksen & Tombol' },
                          { key: 'pageBgColor', label: 'Latar Halaman' },
                          { key: 'cardBgColor', label: 'Latar Kartu' },
                          { key: 'textColor', label: 'Teks Utama' },
                          { key: 'mutedTextColor', label: 'Teks Isi' },
                        ] as const
                      ).map((item) => {
                        const safeHex = isValidHexColor(lobbyDraft[item.key])
                          ? lobbyDraft[item.key]
                          : DEFAULT_LOBBY_CONFIG[item.key];
                        return (
                          <div
                            key={item.key}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-slate-50 rounded-lg border border-slate-200"
                          >
                            <span className="text-[11px] text-slate-700">{item.label}</span>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                maxLength={7}
                                value={lobbyDraft[item.key]}
                                onChange={(e) =>
                                  updateLobbyDraft((p) => ({ ...p, [item.key]: e.target.value }))
                                }
                                onBlur={(e) =>
                                  updateLobbyDraft((p) => ({
                                    ...p,
                                    [item.key]: normalizeHexInput(
                                      e.target.value,
                                      DEFAULT_LOBBY_CONFIG[item.key]
                                    ),
                                  }))
                                }
                                className="w-[66px] font-mono text-[10px] uppercase bg-white border border-slate-300 rounded px-1 py-0.5 text-center"
                              />
                              <input
                                type="color"
                                value={safeHex}
                                onChange={(e) =>
                                  updateLobbyDraft((p) => ({ ...p, [item.key]: e.target.value }))
                                }
                                className="w-7 h-6 rounded border border-slate-300 cursor-pointer bg-transparent p-0"
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {lobbySubTab === 'font' && (
                  <div className="space-y-3 text-xs">
                    <label className="block space-y-1">
                      <span className="font-medium text-slate-700">Font Judul</span>
                      <select
                        value={lobbyDraft.headingFont}
                        onChange={(e) =>
                          updateLobbyDraft((p) => ({
                            ...p,
                            headingFont: e.target.value as LobbyFontId,
                          }))
                        }
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
                      >
                        {LOBBY_FONT_OPTIONS.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.label} ({f.category})
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block space-y-1">
                      <span className="font-medium text-slate-700">Font Isi</span>
                      <select
                        value={lobbyDraft.bodyFont}
                        onChange={(e) =>
                          updateLobbyDraft((p) => ({
                            ...p,
                            bodyFont: e.target.value as LobbyFontId,
                          }))
                        }
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
                      >
                        {LOBBY_FONT_OPTIONS.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.label} ({f.category})
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                )}

                {lobbySubTab === 'gambar' && (
                  <div className="space-y-3 text-xs">
                    <label className="inline-flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={lobbyDraft.showHeroImage}
                        onChange={(e) =>
                          updateLobbyDraft((p) => ({ ...p, showHeroImage: e.target.checked }))
                        }
                        className="rounded border-slate-300 text-blue-700"
                      />
                      Tampilkan gambar hero di Lobby
                    </label>
                    <input
                      ref={lobbyFileRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleUploadLobbyImage(file);
                      }}
                    />
                    <button
                      type="button"
                      disabled={uploadingLobbyImg}
                      onClick={() => lobbyFileRef.current?.click()}
                      className="w-full py-2 px-3 bg-slate-50 border border-dashed border-slate-300 rounded-lg hover:bg-slate-100 inline-flex items-center justify-center gap-1.5 font-medium text-slate-700"
                    >
                      {uploadingLobbyImg ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      {uploadingLobbyImg ? 'Mengompres...' : 'Unggah Gambar dari Perangkat'}
                    </button>
                    <div className="flex gap-1.5">
                      <input
                        type="url"
                        value={lobbyUrlInput}
                        onChange={(e) => setLobbyUrlInput(e.target.value)}
                        placeholder="https://contoh.com/banner.jpg"
                        className="flex-1 min-w-0 px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={handleApplyLobbyUrl}
                        className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-medium text-slate-700 hover:bg-slate-100"
                      >
                        Pakai
                      </button>
                    </div>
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
                          onClick={() => updateLobbyDraft((p) => ({ ...p, heroImageFit: opt.id }))}
                          className={`py-1.5 px-2 rounded-lg border text-[11px] font-medium ${
                            lobbyDraft.heroImageFit === opt.id
                              ? 'border-slate-900 bg-slate-100 text-slate-900'
                              : 'border-slate-200 bg-white text-slate-600'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    {lobbyDraft.heroImageUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          updateLobbyDraft((p) => ({ ...p, heroImageUrl: '' }));
                          setLobbyUrlInput('');
                        }}
                        className="w-full py-1.5 text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100"
                      >
                        Pakai Gambar Bawaan
                      </button>
                    )}
                  </div>
                )}

                <div className="pt-3 border-t border-slate-200 space-y-2">
                  <button
                    type="button"
                    disabled={savingLobby || uploadingLobbyImg}
                    onClick={() => void handleSaveLobby()}
                    className="w-full py-2.5 text-xs font-semibold rounded-lg app-accent-active hover:opacity-90 disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                  >
                    {savingLobby ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Menyimpan ke Cloud...
                      </>
                    ) : (
                      'Simpan & Terapkan Lobby ke Semua Perangkat'
                    )}
                  </button>
                  {isLobbyDirty && (
                    <button
                      type="button"
                      onClick={handleDiscardLobbyDraft}
                      className="w-full py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 inline-flex items-center justify-center gap-1.5"
                    >
                      <Undo2 className="w-3.5 h-3.5" />
                      Batalkan Perubahan
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={savingLobby}
                    onClick={() => void handleResetLobby()}
                    className="w-full py-1.5 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 inline-flex items-center justify-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset Lobby ke Default
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
