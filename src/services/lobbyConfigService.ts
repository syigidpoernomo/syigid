import { doc, onSnapshot, serverTimestamp, setDoc, type DocumentData, type Unsubscribe } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { ORG_SCOPE } from './fullCloudSync';

export const LOBBY_OWNER_EMAIL = 'syigidpoernomo@gmail.com';
const LOBBY_STORAGE_KEY = 'kartustok_lobby_config_v2';
const LOBBY_DOC_PATH = 'publicConfig/lobby';

export type LobbyAccent =
  | 'slate'
  | 'blue'
  | 'emerald'
  | 'rose'
  | 'indigo'
  | 'violet'
  | 'amber'
  | 'teal'
  | 'cyan'
  | 'orange'
  | 'pink'
  | 'stone';

export type LobbyFontId =
  | 'plus-jakarta'
  | 'dm-sans'
  | 'inter'
  | 'poppins'
  | 'playfair'
  | 'space-grotesk'
  | 'lora'
  | 'montserrat'
  | 'nunito'
  | 'jetbrains-mono';

export type LobbyImageFit = 'cover' | 'contain';

export interface LobbyConfig {
  brandName: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  footerText: string;
  showHeroImage: boolean;
  heroImageUrl: string; // empty string = bundled default hero image
  heroImageFit: LobbyImageFit;
  accent: LobbyAccent;
  accentColor: string;
  pageBgColor: string;
  cardBgColor: string;
  textColor: string;
  mutedTextColor: string;
  headingFont: LobbyFontId;
  bodyFont: LobbyFontId;
  updatedAt?: string;
}

export interface LobbyFontOption {
  id: LobbyFontId;
  label: string;
  category: string;
  cssFamily: string;
}

export const LOBBY_FONT_OPTIONS: LobbyFontOption[] = [
  {
    id: 'plus-jakarta',
    label: 'Plus Jakarta Sans',
    category: 'Modern',
    cssFamily: "'Plus Jakarta Sans', sans-serif",
  },
  {
    id: 'dm-sans',
    label: 'DM Sans',
    category: 'Minimalis',
    cssFamily: "'DM Sans', sans-serif",
  },
  {
    id: 'inter',
    label: 'Inter',
    category: 'Profesional',
    cssFamily: "'Inter', sans-serif",
  },
  {
    id: 'poppins',
    label: 'Poppins',
    category: 'Tegas & Ramah',
    cssFamily: "'Poppins', sans-serif",
  },
  {
    id: 'space-grotesk',
    label: 'Space Grotesk',
    category: 'Kontemporer',
    cssFamily: "'Space Grotesk', sans-serif",
  },
  {
    id: 'montserrat',
    label: 'Montserrat',
    category: 'Geometris',
    cssFamily: "'Montserrat', sans-serif",
  },
  {
    id: 'nunito',
    label: 'Nunito',
    category: 'Lembut',
    cssFamily: "'Nunito', sans-serif",
  },
  {
    id: 'playfair',
    label: 'Playfair Display',
    category: 'Serif Elegan',
    cssFamily: "'Playfair Display', serif",
  },
  {
    id: 'lora',
    label: 'Lora',
    category: 'Serif Hangat',
    cssFamily: "'Lora', serif",
  },
  {
    id: 'jetbrains-mono',
    label: 'JetBrains Mono',
    category: 'Monospace',
    cssFamily: "'JetBrains Mono', monospace",
  },
];

export const FONT_CSS_MAP: Record<LobbyFontId, string> = LOBBY_FONT_OPTIONS.reduce(
  (acc, item) => {
    acc[item.id] = item.cssFamily;
    return acc;
  },
  {} as Record<LobbyFontId, string>
);

export interface LobbyAccentPreset {
  id: LobbyAccent;
  label: string;
  accentColor: string;
  pageBgColor: string;
  cardBgColor: string;
  textColor: string;
  mutedTextColor: string;
}

export const LOBBY_ACCENT_PRESETS: LobbyAccentPreset[] = [
  {
    id: 'slate',
    label: 'Gelap',
    accentColor: '#0f172a',
    pageBgColor: '#f8fafc',
    cardBgColor: '#ffffff',
    textColor: '#0f172a',
    mutedTextColor: '#475569',
  },
  {
    id: 'blue',
    label: 'Biru',
    accentColor: '#1d4ed8',
    pageBgColor: '#f1f5f9',
    cardBgColor: '#ffffff',
    textColor: '#0f172a',
    mutedTextColor: '#475569',
  },
  {
    id: 'emerald',
    label: 'Hijau',
    accentColor: '#047857',
    pageBgColor: '#f0fdf4',
    cardBgColor: '#ffffff',
    textColor: '#064e3b',
    mutedTextColor: '#475569',
  },
  {
    id: 'rose',
    label: 'Rose',
    accentColor: '#be123c',
    pageBgColor: '#fff1f2',
    cardBgColor: '#ffffff',
    textColor: '#1f2937',
    mutedTextColor: '#52525b',
  },
  {
    id: 'indigo',
    label: 'Indigo',
    accentColor: '#4338ca',
    pageBgColor: '#eef2ff',
    cardBgColor: '#ffffff',
    textColor: '#1e1b4b',
    mutedTextColor: '#475569',
  },
  {
    id: 'violet',
    label: 'Ungu',
    accentColor: '#6d28d9',
    pageBgColor: '#f5f3ff',
    cardBgColor: '#ffffff',
    textColor: '#2e1065',
    mutedTextColor: '#52525b',
  },
  {
    id: 'amber',
    label: 'Amber',
    accentColor: '#b45309',
    pageBgColor: '#fffbeb',
    cardBgColor: '#ffffff',
    textColor: '#292524',
    mutedTextColor: '#57534e',
  },
  {
    id: 'teal',
    label: 'Teal',
    accentColor: '#0f766e',
    pageBgColor: '#f0fdfa',
    cardBgColor: '#ffffff',
    textColor: '#134e4a',
    mutedTextColor: '#475569',
  },
  {
    id: 'cyan',
    label: 'Sian',
    accentColor: '#0e7490',
    pageBgColor: '#ecfeff',
    cardBgColor: '#ffffff',
    textColor: '#164e63',
    mutedTextColor: '#475569',
  },
  {
    id: 'orange',
    label: 'Oranye',
    accentColor: '#c2410c',
    pageBgColor: '#fff7ed',
    cardBgColor: '#ffffff',
    textColor: '#292524',
    mutedTextColor: '#57534e',
  },
  {
    id: 'pink',
    label: 'Pink',
    accentColor: '#be185d',
    pageBgColor: '#fdf2f8',
    cardBgColor: '#ffffff',
    textColor: '#3f1d2e',
    mutedTextColor: '#52525b',
  },
  {
    id: 'stone',
    label: 'Krem Batu',
    accentColor: '#44403c',
    pageBgColor: '#f5f5f4',
    cardBgColor: '#fffdf9',
    textColor: '#1c1917',
    mutedTextColor: '#57534e',
  },
];

export const DEFAULT_LOBBY_CONFIG: LobbyConfig = {
  brandName: 'EventApp',
  eyebrow: 'Ruang Kerja Event',
  title: 'Stok toko, event, dan booth dalam satu tempat.',
  subtitle:
    'Catat pengiriman, konfirmasi terima barang serentak, dan pantau stok tiap booth tanpa tercampur.',
  footerText: 'Manajemen Stok & Distribusi Event',
  showHeroImage: true,
  heroImageUrl: '',
  heroImageFit: 'cover',
  accent: 'slate',
  accentColor: '#0f172a',
  pageBgColor: '#f8fafc',
  cardBgColor: '#ffffff',
  textColor: '#0f172a',
  mutedTextColor: '#475569',
  headingFont: 'plus-jakarta',
  bodyFont: 'dm-sans',
};

const VALID_ACCENTS = new Set<string>(LOBBY_ACCENT_PRESETS.map((p) => p.id));
const VALID_FONTS = new Set<string>(LOBBY_FONT_OPTIONS.map((f) => f.id));
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const MAX_HERO_IMAGE_CHARS = 380000; // ~280KB base64 safely inside 1MB Firestore doc limit

export function isLobbyOwnerEmail(email?: string | null): boolean {
  return String(email || '').trim().toLowerCase() === LOBBY_OWNER_EMAIL;
}

export function isValidHexColor(val: unknown): val is string {
  return typeof val === 'string' && HEX_COLOR_RE.test(val.trim());
}

export function isSafeHeroImageUrl(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed) return true;
  if (trimmed.length > MAX_HERO_IMAGE_CHARS) return false;
  if (/^https:\/\//i.test(trimmed)) return trimmed.length <= 1500;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) return true;
  return false;
}

export function hexToRgba(hex: string, alpha: number): string {
  const safeHex = isValidHexColor(hex) ? hex : '#0f172a';
  const r = parseInt(safeHex.slice(1, 3), 16);
  const g = parseInt(safeHex.slice(3, 5), 16);
  const b = parseInt(safeHex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${Math.min(1, Math.max(0, alpha))})`;
}

export function isDarkColor(hex: string): boolean {
  const safeHex = isValidHexColor(hex) ? hex : '#ffffff';
  const r = parseInt(safeHex.slice(1, 3), 16);
  const g = parseInt(safeHex.slice(3, 5), 16);
  const b = parseInt(safeHex.slice(5, 7), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.52;
}

export function sanitizeLobbyConfig(raw?: Partial<LobbyConfig> | DocumentData | null): LobbyConfig {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_LOBBY_CONFIG };
  const accentRaw = String(raw.accent || '');
  const accent: LobbyAccent = VALID_ACCENTS.has(accentRaw) ? (accentRaw as LobbyAccent) : 'slate';
  const preset = LOBBY_ACCENT_PRESETS.find((p) => p.id === accent) || LOBBY_ACCENT_PRESETS[0];

  const headingRaw = String(raw.headingFont || '');
  const headingFont: LobbyFontId = VALID_FONTS.has(headingRaw)
    ? (headingRaw as LobbyFontId)
    : DEFAULT_LOBBY_CONFIG.headingFont;

  const bodyRaw = String(raw.bodyFont || '');
  const bodyFont: LobbyFontId = VALID_FONTS.has(bodyRaw)
    ? (bodyRaw as LobbyFontId)
    : DEFAULT_LOBBY_CONFIG.bodyFont;

  const heroFit: LobbyImageFit = raw.heroImageFit === 'contain' ? 'contain' : 'cover';
  const heroUrl = isSafeHeroImageUrl(raw.heroImageUrl) ? String(raw.heroImageUrl).trim() : '';

  return {
    brandName: String(raw.brandName ?? DEFAULT_LOBBY_CONFIG.brandName).trim().slice(0, 40) || DEFAULT_LOBBY_CONFIG.brandName,
    eyebrow: String(raw.eyebrow ?? DEFAULT_LOBBY_CONFIG.eyebrow).trim().slice(0, 50) || DEFAULT_LOBBY_CONFIG.eyebrow,
    title: String(raw.title ?? DEFAULT_LOBBY_CONFIG.title).trim().slice(0, 120) || DEFAULT_LOBBY_CONFIG.title,
    subtitle: String(raw.subtitle ?? DEFAULT_LOBBY_CONFIG.subtitle).trim().slice(0, 220) || DEFAULT_LOBBY_CONFIG.subtitle,
    footerText: String(raw.footerText ?? DEFAULT_LOBBY_CONFIG.footerText).trim().slice(0, 80) || DEFAULT_LOBBY_CONFIG.footerText,
    showHeroImage:
      typeof raw.showHeroImage === 'boolean' ? raw.showHeroImage : DEFAULT_LOBBY_CONFIG.showHeroImage,
    heroImageUrl: heroUrl,
    heroImageFit: heroFit,
    accent,
    accentColor: isValidHexColor(raw.accentColor) ? String(raw.accentColor).trim() : preset.accentColor,
    pageBgColor: isValidHexColor(raw.pageBgColor) ? String(raw.pageBgColor).trim() : preset.pageBgColor,
    cardBgColor: isValidHexColor(raw.cardBgColor) ? String(raw.cardBgColor).trim() : preset.cardBgColor,
    textColor: isValidHexColor(raw.textColor) ? String(raw.textColor).trim() : preset.textColor,
    mutedTextColor: isValidHexColor(raw.mutedTextColor)
      ? String(raw.mutedTextColor).trim()
      : preset.mutedTextColor,
    headingFont,
    bodyFont,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt.slice(0, 40) : undefined,
  };
}

export function loadCachedLobbyConfig(): LobbyConfig {
  try {
    const raw = localStorage.getItem(LOBBY_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_LOBBY_CONFIG };
    return sanitizeLobbyConfig(JSON.parse(raw) as Partial<LobbyConfig>);
  } catch {
    return { ...DEFAULT_LOBBY_CONFIG };
  }
}

export function saveCachedLobbyConfig(config: LobbyConfig): void {
  try {
    localStorage.setItem(LOBBY_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore localStorage quota errors when hero image is large
  }
}

export function subscribePublicLobbyConfig(
  onData: (config: LobbyConfig | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'publicConfig', 'lobby'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const clean = sanitizeLobbyConfig(snap.data());
      saveCachedLobbyConfig(clean);
      onData(clean);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, LOBBY_DOC_PATH);
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export async function savePublicLobbyConfig(
  ownerUid: string,
  ownerEmail: string | null | undefined,
  config: LobbyConfig
): Promise<LobbyConfig> {
  if (!isLobbyOwnerEmail(ownerEmail)) {
    throw new Error('Hanya pemilik aplikasi yang dapat mengubah tampilan Lobby.');
  }
  const clean = sanitizeLobbyConfig(config);
  const nowIso = new Date().toISOString();
  try {
    await setDoc(doc(db, 'publicConfig', 'lobby'), {
      id: 'lobby',
      brandName: clean.brandName,
      eyebrow: clean.eyebrow,
      title: clean.title,
      subtitle: clean.subtitle,
      footerText: clean.footerText,
      showHeroImage: clean.showHeroImage,
      heroImageUrl: clean.heroImageUrl,
      heroImageFit: clean.heroImageFit,
      accent: clean.accent,
      accentColor: clean.accentColor,
      pageBgColor: clean.pageBgColor,
      cardBgColor: clean.cardBgColor,
      textColor: clean.textColor,
      mutedTextColor: clean.mutedTextColor,
      headingFont: clean.headingFont,
      bodyFont: clean.bodyFont,
      orgScope: ORG_SCOPE,
      updatedByUid: ownerUid,
      clientUpdatedAt: nowIso,
      updatedAt: serverTimestamp(),
    });
    const saved = { ...clean, updatedAt: nowIso };
    saveCachedLobbyConfig(saved);
    return saved;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, LOBBY_DOC_PATH);
    throw error;
  }
}

/**
 * Compresses a user-selected image file into a Firestore-safe base64 JPEG/WebP data URL.
 * Targets <= ~220KB so the publicConfig/lobby document stays fast to load on all devices.
 */
export async function compressLobbyImageFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Pilih file gambar (JPG, PNG, atau WebP).');
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error('Ukuran file maksimal 12 MB.');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('File gambar tidak dapat dimuat.'));
    el.src = dataUrl;
  });

  const maxSides = [1000, 820, 640];
  const qualities = [0.8, 0.7, 0.58];
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Browser tidak mendukung pemrosesan gambar.');

  for (const maxSide of maxSides) {
    const ratio = Math.min(1, maxSide / Math.max(img.width, img.height));
    const targetW = Math.max(1, Math.round(img.width * ratio));
    const targetH = Math.max(1, Math.round(img.height * ratio));
    canvas.width = targetW;
    canvas.height = targetH;
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    for (const q of qualities) {
      const encoded = canvas.toDataURL('image/jpeg', q);
      if (encoded.length <= MAX_HERO_IMAGE_CHARS) {
        return encoded;
      }
    }
  }

  throw new Error('Gambar terlalu besar setelah dikompres. Gunakan gambar dengan resolusi lebih kecil.');
}
