import {
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { ORG_SCOPE } from './fullCloudSync';
import { isDarkColor, isValidHexColor } from './lobbyConfigService';

const APPEARANCE_STORAGE_KEY = 'kartustok_app_appearance_v1';
const APPEARANCE_DOC_PATH = 'publicConfig/appearance';

export type AppThemePresetId =
  | 'slate'
  | 'blue'
  | 'indigo'
  | 'emerald'
  | 'teal'
  | 'rose'
  | 'amber'
  | 'violet'
  | 'cyan'
  | 'orange'
  | 'pink'
  | 'stone'
  | 'custom';

export type AppColorMode = 'light' | 'dark';
export type AppSurfaceTheme = 'clean' | 'warm' | 'soft-gray';
export type AppSidebarStyle = 'light' | 'accent' | 'dark';
export type AppHeaderStyle = 'clean' | 'accent' | 'soft';
export type AppFontScale = 'sm' | 'md' | 'lg';
export type AppDensity = 'comfortable' | 'compact';
export type AppCornerStyle = 'default' | 'rounded' | 'sharp';
export type AppFontId =
  | 'dm-sans'
  | 'plus-jakarta'
  | 'inter'
  | 'poppins'
  | 'space-grotesk'
  | 'nunito';

export interface AppAppearanceConfig {
  presetId: AppThemePresetId;
  accentColor: string;
  accentHoverColor: string;
  accentSoftBg: string;
  mode: AppColorMode;
  surfaceTheme: AppSurfaceTheme;
  sidebarStyle: AppSidebarStyle;
  headerStyle: AppHeaderStyle;
  fontScale: AppFontScale;
  fontId: AppFontId;
  density: AppDensity;
  cornerStyle: AppCornerStyle;
  brandTitle: string;
  brandSubtitle: string;
  brandBadgeText: string;
  updatedAt?: string;
}

export interface AppThemePreset {
  id: Exclude<AppThemePresetId, 'custom'>;
  label: string;
  accentColor: string;
  accentHoverColor: string;
  accentSoftBg: string;
}

export const APP_THEME_PRESETS: AppThemePreset[] = [
  {
    id: 'slate',
    label: 'Slate',
    accentColor: '#0f172a',
    accentHoverColor: '#1e293b',
    accentSoftBg: '#f1f5f9',
  },
  {
    id: 'blue',
    label: 'Biru',
    accentColor: '#1d4ed8',
    accentHoverColor: '#1e40af',
    accentSoftBg: '#eff6ff',
  },
  {
    id: 'indigo',
    label: 'Indigo',
    accentColor: '#4338ca',
    accentHoverColor: '#3730a3',
    accentSoftBg: '#eef2ff',
  },
  {
    id: 'emerald',
    label: 'Emerald',
    accentColor: '#047857',
    accentHoverColor: '#065f46',
    accentSoftBg: '#ecfdf5',
  },
  {
    id: 'teal',
    label: 'Teal',
    accentColor: '#0f766e',
    accentHoverColor: '#115e59',
    accentSoftBg: '#f0fdfa',
  },
  {
    id: 'cyan',
    label: 'Sian',
    accentColor: '#0e7490',
    accentHoverColor: '#155e75',
    accentSoftBg: '#ecfeff',
  },
  {
    id: 'rose',
    label: 'Rose',
    accentColor: '#be123c',
    accentHoverColor: '#9f1239',
    accentSoftBg: '#fff1f2',
  },
  {
    id: 'pink',
    label: 'Pink',
    accentColor: '#be185d',
    accentHoverColor: '#9d174d',
    accentSoftBg: '#fdf2f8',
  },
  {
    id: 'orange',
    label: 'Oranye',
    accentColor: '#c2410c',
    accentHoverColor: '#9a3412',
    accentSoftBg: '#fff7ed',
  },
  {
    id: 'amber',
    label: 'Amber',
    accentColor: '#b45309',
    accentHoverColor: '#92400e',
    accentSoftBg: '#fffbeb',
  },
  {
    id: 'violet',
    label: 'Violet',
    accentColor: '#6d28d9',
    accentHoverColor: '#5b21b6',
    accentSoftBg: '#f5f3ff',
  },
  {
    id: 'stone',
    label: 'Krem Batu',
    accentColor: '#44403c',
    accentHoverColor: '#292524',
    accentSoftBg: '#f5f5f4',
  },
];

export const APP_FONT_OPTIONS: Array<{
  id: AppFontId;
  label: string;
  cssFamily: string;
  sample: string;
}> = [
  {
    id: 'dm-sans',
    label: 'DM Sans (Default)',
    cssFamily: "'DM Sans', ui-sans-serif, system-ui, sans-serif",
    sample: 'Bersih & ringan dibaca',
  },
  {
    id: 'plus-jakarta',
    label: 'Plus Jakarta Sans',
    cssFamily: "'Plus Jakarta Sans', ui-sans-serif, system-ui, sans-serif",
    sample: 'Modern & tegas',
  },
  {
    id: 'inter',
    label: 'Inter',
    cssFamily: "'Inter', ui-sans-serif, system-ui, sans-serif",
    sample: 'Netral untuk tabel angka',
  },
  {
    id: 'poppins',
    label: 'Poppins',
    cssFamily: "'Poppins', ui-sans-serif, system-ui, sans-serif",
    sample: 'Bulat & ramah',
  },
  {
    id: 'space-grotesk',
    label: 'Space Grotesk',
    cssFamily: "'Space Grotesk', ui-sans-serif, system-ui, sans-serif",
    sample: 'Kontemporer & unik',
  },
  {
    id: 'nunito',
    label: 'Nunito',
    cssFamily: "'Nunito', ui-sans-serif, system-ui, sans-serif",
    sample: 'Lembut & kasual',
  },
];

export const DEFAULT_APP_APPEARANCE: AppAppearanceConfig = {
  presetId: 'slate',
  accentColor: '#0f172a',
  accentHoverColor: '#1e293b',
  accentSoftBg: '#f1f5f9',
  mode: 'light',
  surfaceTheme: 'clean',
  sidebarStyle: 'light',
  headerStyle: 'clean',
  fontScale: 'md',
  fontId: 'dm-sans',
  density: 'comfortable',
  cornerStyle: 'default',
  brandTitle: 'EventApps',
  brandSubtitle: 'Guardian Indonesia',
  brandBadgeText: '',
};

const VALID_PRESETS = new Set<string>([...APP_THEME_PRESETS.map((p) => p.id), 'custom']);
const VALID_FONTS = new Set<string>(APP_FONT_OPTIONS.map((f) => f.id));
const VALID_SURFACES = new Set<string>(['clean', 'warm', 'soft-gray']);
const VALID_SIDEBARS = new Set<string>(['light', 'accent', 'dark']);
const VALID_HEADERS = new Set<string>(['clean', 'accent', 'soft']);
const VALID_SCALES = new Set<string>(['sm', 'md', 'lg']);

function clampChannel(val: number): number {
  return Math.max(0, Math.min(255, Math.round(val)));
}

export function deriveHoverHex(hex: string): string {
  const safe = isValidHexColor(hex) ? hex : '#0f172a';
  const r = parseInt(safe.slice(1, 3), 16);
  const g = parseInt(safe.slice(3, 5), 16);
  const b = parseInt(safe.slice(5, 7), 16);
  const factor = isDarkColor(safe) ? 0.85 : 0.88;
  const nr = clampChannel(r * factor);
  const ng = clampChannel(g * factor);
  const nb = clampChannel(b * factor);
  return `#${nr.toString(16).padStart(2, '0')}${ng.toString(16).padStart(2, '0')}${nb.toString(16).padStart(2, '0')}`;
}

export function deriveSoftBgHex(hex: string): string {
  const safe = isValidHexColor(hex) ? hex : '#0f172a';
  const r = parseInt(safe.slice(1, 3), 16);
  const g = parseInt(safe.slice(3, 5), 16);
  const b = parseInt(safe.slice(5, 7), 16);
  // Mix 9% accent with 91% white
  const nr = clampChannel(r * 0.09 + 255 * 0.91);
  const ng = clampChannel(g * 0.09 + 255 * 0.91);
  const nb = clampChannel(b * 0.09 + 255 * 0.91);
  return `#${nr.toString(16).padStart(2, '0')}${ng.toString(16).padStart(2, '0')}${nb.toString(16).padStart(2, '0')}`;
}

export function sanitizeAppearanceConfig(
  raw?: Partial<AppAppearanceConfig> | DocumentData | null
): AppAppearanceConfig {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_APP_APPEARANCE };
  const presetRaw = String(raw.presetId || '');
  const presetId: AppThemePresetId = VALID_PRESETS.has(presetRaw)
    ? (presetRaw as AppThemePresetId)
    : 'slate';
  const preset = APP_THEME_PRESETS.find((p) => p.id === presetId) || APP_THEME_PRESETS[0];

  const fontRaw = String(raw.fontId || '');
  const fontId: AppFontId = VALID_FONTS.has(fontRaw)
    ? (fontRaw as AppFontId)
    : DEFAULT_APP_APPEARANCE.fontId;

  const mode: AppColorMode = raw.mode === 'dark' ? 'dark' : 'light';
  const density: AppDensity = raw.density === 'compact' ? 'compact' : 'comfortable';
  const cornerStyle: AppCornerStyle =
    raw.cornerStyle === 'rounded' || raw.cornerStyle === 'sharp' ? raw.cornerStyle : 'default';

  const surfaceRaw = String(raw.surfaceTheme || '');
  const surfaceTheme: AppSurfaceTheme = VALID_SURFACES.has(surfaceRaw)
    ? (surfaceRaw as AppSurfaceTheme)
    : 'clean';

  const sidebarRaw = String(raw.sidebarStyle || '');
  const sidebarStyle: AppSidebarStyle = VALID_SIDEBARS.has(sidebarRaw)
    ? (sidebarRaw as AppSidebarStyle)
    : 'light';

  const headerRaw = String(raw.headerStyle || '');
  const headerStyle: AppHeaderStyle = VALID_HEADERS.has(headerRaw)
    ? (headerRaw as AppHeaderStyle)
    : 'clean';

  const scaleRaw = String(raw.fontScale || '');
  const fontScale: AppFontScale = VALID_SCALES.has(scaleRaw) ? (scaleRaw as AppFontScale) : 'md';

  const accentColor = isValidHexColor(raw.accentColor)
    ? String(raw.accentColor).trim().toLowerCase()
    : preset.accentColor;

  return {
    presetId,
    accentColor,
    accentHoverColor: isValidHexColor(raw.accentHoverColor)
      ? String(raw.accentHoverColor).trim().toLowerCase()
      : presetId === 'custom'
      ? deriveHoverHex(accentColor)
      : preset.accentHoverColor,
    accentSoftBg: isValidHexColor(raw.accentSoftBg)
      ? String(raw.accentSoftBg).trim().toLowerCase()
      : presetId === 'custom'
      ? deriveSoftBgHex(accentColor)
      : preset.accentSoftBg,
    mode,
    surfaceTheme,
    sidebarStyle,
    headerStyle,
    fontScale,
    fontId,
    density,
    cornerStyle,
    brandTitle:
      String(raw.brandTitle ?? DEFAULT_APP_APPEARANCE.brandTitle)
        .trim()
        .slice(0, 32) || DEFAULT_APP_APPEARANCE.brandTitle,
    brandSubtitle:
      String(raw.brandSubtitle ?? DEFAULT_APP_APPEARANCE.brandSubtitle)
        .trim()
        .slice(0, 48) || DEFAULT_APP_APPEARANCE.brandSubtitle,
    brandBadgeText: String(raw.brandBadgeText ?? '').trim().slice(0, 3).toUpperCase(),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt.slice(0, 40) : undefined,
  };
}

export function loadCachedAppearanceConfig(): AppAppearanceConfig {
  try {
    const raw = localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_APP_APPEARANCE };
    return sanitizeAppearanceConfig(JSON.parse(raw) as Partial<AppAppearanceConfig>);
  } catch {
    return { ...DEFAULT_APP_APPEARANCE };
  }
}

export function saveCachedAppearanceConfig(config: AppAppearanceConfig): void {
  try {
    localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage quota errors
  }
}

export function applyAppearanceToDocument(config: AppAppearanceConfig): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const fontOpt =
    APP_FONT_OPTIONS.find((f) => f.id === config.fontId) || APP_FONT_OPTIONS[0];
  const accentTextColor = isDarkColor(config.accentColor) ? '#ffffff' : '#0f172a';

  root.style.setProperty('--app-accent', config.accentColor);
  root.style.setProperty('--app-accent-hover', config.accentHoverColor);
  root.style.setProperty('--app-accent-soft', config.accentSoftBg);
  root.style.setProperty('--app-accent-text', accentTextColor);
  root.style.setProperty('--app-font-sans', fontOpt.cssFamily);
  root.style.setProperty(
    '--app-radius-card',
    config.cornerStyle === 'rounded' ? '18px' : config.cornerStyle === 'sharp' ? '4px' : '12px'
  );
  root.style.setProperty(
    '--app-radius-control',
    config.cornerStyle === 'rounded' ? '12px' : config.cornerStyle === 'sharp' ? '3px' : '8px'
  );
  root.style.setProperty(
    '--app-font-scale',
    config.fontScale === 'sm' ? '14.5px' : config.fontScale === 'lg' ? '17px' : '16px'
  );

  root.dataset.appMode = config.mode;
  root.dataset.appSurface = config.surfaceTheme;
  root.dataset.appSidebar = config.sidebarStyle;
  root.dataset.appHeader = config.headerStyle;
  root.dataset.appFontScale = config.fontScale;
  root.dataset.appDensity = config.density;
  root.dataset.appCorner = config.cornerStyle;
  root.dataset.appPreset = config.presetId;

  const titlePart = (config.brandTitle || '').trim();
  const subPart = (config.brandSubtitle || '').trim();
  if (titlePart && subPart) {
    document.title = `${titlePart} - ${subPart}`;
  } else if (titlePart) {
    document.title = titlePart;
  }
}

export function subscribePublicAppearanceConfig(
  onData: (config: AppAppearanceConfig | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'publicConfig', 'appearance'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const clean = sanitizeAppearanceConfig(snap.data());
      saveCachedAppearanceConfig(clean);
      onData(clean);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, APPEARANCE_DOC_PATH);
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export async function savePublicAppearanceConfig(
  ownerUid: string,
  _ownerEmail: string | null | undefined,
  config: AppAppearanceConfig
): Promise<AppAppearanceConfig> {
  if (!ownerUid) {
    throw new Error('Silakan login dengan akun Admin / Super Admin untuk menyimpan tema global.');
  }
  const clean = sanitizeAppearanceConfig(config);
  const nowIso = new Date().toISOString();
  try {
    await setDoc(doc(db, 'publicConfig', 'appearance'), {
      id: 'appearance',
      presetId: clean.presetId,
      accentColor: clean.accentColor,
      accentHoverColor: clean.accentHoverColor,
      accentSoftBg: clean.accentSoftBg,
      mode: clean.mode,
      surfaceTheme: clean.surfaceTheme,
      sidebarStyle: clean.sidebarStyle,
      headerStyle: clean.headerStyle,
      fontScale: clean.fontScale,
      fontId: clean.fontId,
      density: clean.density,
      cornerStyle: clean.cornerStyle,
      brandTitle: clean.brandTitle,
      brandSubtitle: clean.brandSubtitle,
      brandBadgeText: clean.brandBadgeText,
      orgScope: ORG_SCOPE,
      updatedByUid: ownerUid,
      clientUpdatedAt: nowIso,
      updatedAt: serverTimestamp(),
    });
    const saved = { ...clean, updatedAt: nowIso };
    saveCachedAppearanceConfig(saved);
    return saved;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, APPEARANCE_DOC_PATH);
    throw error;
  }
}
