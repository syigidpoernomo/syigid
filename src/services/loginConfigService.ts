import { doc, onSnapshot, serverTimestamp, setDoc, type Unsubscribe } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { isValidHexColor, normalizeHexInput } from './lobbyConfigService';

export const LOGIN_CONFIG_STORAGE_KEY = 'kartustok_login_config_v1';
const LOGIN_DOC_PATH = 'publicConfig/login';
const ORG_SCOPE = 'kartustok-internal';

export interface LoginConfig {
  brandName: string;
  heroTitle: string;
  heroSubtitle: string;
  highlight1Title: string;
  highlight1Desc: string;
  highlight2Title: string;
  highlight2Desc: string;
  formTitle: string;
  formSubtitle: string;
  codeLabel: string;
  codePlaceholder: string;
  buttonLabel: string;
  footerNote: string;
  panelBgColor: string;
  pageBgColor: string;
  accentColor: string;
  updatedAt?: string;
}

export const DEFAULT_LOGIN_CONFIG: LoginConfig = {
  brandName: 'Kartu Stok App',
  heroTitle: 'Ruang Kerja Terpisah untuk Setiap Toko',
  heroSubtitle:
    'Masuk dengan akun Google dan Kode Toko Anda. Setiap toko memakai tampilan yang sama persis dengan stok, surat jalan, booth, penjualan, dan pengiriman sendiri.',
  highlight1Title: 'Data Terisolasi Penuh',
  highlight1Desc:
    'Data antar toko terisolasi penuh dan hanya dapat dibuka oleh tim toko terkait atau Admin.',
  highlight2Title: 'Panel Menu Developer',
  highlight2Desc:
    'Developer dapat memantau seluruh toko dan berpindah ruang kerja dari satu Menu terpusat.',
  formTitle: 'Masuk ke Aplikasi',
  formSubtitle:
    'Masukkan Kode Toko Anda (opsional untuk Developer), lalu lanjutkan dengan akun Google.',
  codeLabel: 'Kode Toko (Opsional untuk Developer)',
  codePlaceholder: 'Contoh: TOKO-01 atau BDG-01',
  buttonLabel: 'Masuk dengan Google',
  footerNote:
    'Developer langsung diarahkan ke Menu. Staff baru dengan Kode Toko akan menunggu persetujuan role oleh Admin PIC Event di Lobby.',
  panelBgColor: '#0f172a',
  pageBgColor: '#f8fafc',
  accentColor: '#0f172a',
};

export interface LoginColorPreset {
  id: string;
  label: string;
  panelBgColor: string;
  pageBgColor: string;
  accentColor: string;
}

export const LOGIN_COLOR_PRESETS: LoginColorPreset[] = [
  {
    id: 'slate',
    label: 'Slate Gelap',
    panelBgColor: '#0f172a',
    pageBgColor: '#f8fafc',
    accentColor: '#0f172a',
  },
  {
    id: 'blue',
    label: 'Biru Laut',
    panelBgColor: '#1e3a8a',
    pageBgColor: '#f0f7ff',
    accentColor: '#1d4ed8',
  },
  {
    id: 'emerald',
    label: 'Hijau Zamrud',
    panelBgColor: '#064e3b',
    pageBgColor: '#f0fdf7',
    accentColor: '#047857',
  },
  {
    id: 'indigo',
    label: 'Indigo Malam',
    panelBgColor: '#312e81',
    pageBgColor: '#f5f6ff',
    accentColor: '#4338ca',
  },
  {
    id: 'teal',
    label: 'Teal Modern',
    panelBgColor: '#134e4a',
    pageBgColor: '#f0fdfa',
    accentColor: '#0f766e',
  },
  {
    id: 'stone',
    label: 'Hangat Minimalis',
    panelBgColor: '#292524',
    pageBgColor: '#fafaf9',
    accentColor: '#44403c',
  },
];

function cleanText(val: unknown, fallback: string, maxLen: number): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  return trimmed.slice(0, maxLen) || fallback;
}

function cleanColor(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const normalized = normalizeHexInput(val, fallback);
  return isValidHexColor(normalized) ? normalized : fallback;
}

export function sanitizeLoginConfig(raw?: Partial<LoginConfig> | null): LoginConfig {
  const src = raw || {};
  return {
    brandName: cleanText(src.brandName, DEFAULT_LOGIN_CONFIG.brandName, 40),
    heroTitle: cleanText(src.heroTitle, DEFAULT_LOGIN_CONFIG.heroTitle, 90),
    heroSubtitle: cleanText(src.heroSubtitle, DEFAULT_LOGIN_CONFIG.heroSubtitle, 280),
    highlight1Title: cleanText(src.highlight1Title, DEFAULT_LOGIN_CONFIG.highlight1Title, 60),
    highlight1Desc: cleanText(src.highlight1Desc, DEFAULT_LOGIN_CONFIG.highlight1Desc, 180),
    highlight2Title: cleanText(src.highlight2Title, DEFAULT_LOGIN_CONFIG.highlight2Title, 60),
    highlight2Desc: cleanText(src.highlight2Desc, DEFAULT_LOGIN_CONFIG.highlight2Desc, 180),
    formTitle: cleanText(src.formTitle, DEFAULT_LOGIN_CONFIG.formTitle, 60),
    formSubtitle: cleanText(src.formSubtitle, DEFAULT_LOGIN_CONFIG.formSubtitle, 200),
    codeLabel: cleanText(src.codeLabel, DEFAULT_LOGIN_CONFIG.codeLabel, 60),
    codePlaceholder: cleanText(src.codePlaceholder, DEFAULT_LOGIN_CONFIG.codePlaceholder, 60),
    buttonLabel: cleanText(src.buttonLabel, DEFAULT_LOGIN_CONFIG.buttonLabel, 40),
    footerNote: cleanText(src.footerNote, DEFAULT_LOGIN_CONFIG.footerNote, 240),
    panelBgColor: cleanColor(src.panelBgColor, DEFAULT_LOGIN_CONFIG.panelBgColor),
    pageBgColor: cleanColor(src.pageBgColor, DEFAULT_LOGIN_CONFIG.pageBgColor),
    accentColor: cleanColor(src.accentColor, DEFAULT_LOGIN_CONFIG.accentColor),
    updatedAt: typeof src.updatedAt === 'string' ? src.updatedAt.slice(0, 40) : undefined,
  };
}

export function loadCachedLoginConfig(): LoginConfig {
  try {
    const raw = localStorage.getItem(LOGIN_CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_LOGIN_CONFIG };
    return sanitizeLoginConfig(JSON.parse(raw) as Partial<LoginConfig>);
  } catch {
    return { ...DEFAULT_LOGIN_CONFIG };
  }
}

export function saveCachedLoginConfig(config: LoginConfig): void {
  try {
    localStorage.setItem(LOGIN_CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage quota errors
  }
}

export function subscribePublicLoginConfig(
  onData: (config: LoginConfig | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'publicConfig', 'login'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const clean = sanitizeLoginConfig(snap.data() as Partial<LoginConfig>);
      saveCachedLoginConfig(clean);
      onData(clean);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, LOGIN_DOC_PATH);
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export async function savePublicLoginConfig(
  ownerUid: string,
  config: LoginConfig
): Promise<LoginConfig> {
  if (!ownerUid) {
    throw new Error('Silakan login dengan akun Admin / Super Admin untuk menyimpan tampilan login.');
  }
  const clean = sanitizeLoginConfig(config);
  const nowIso = new Date().toISOString();
  try {
    await setDoc(doc(db, 'publicConfig', 'login'), {
      id: 'login',
      brandName: clean.brandName,
      heroTitle: clean.heroTitle,
      heroSubtitle: clean.heroSubtitle,
      highlight1Title: clean.highlight1Title,
      highlight1Desc: clean.highlight1Desc,
      highlight2Title: clean.highlight2Title,
      highlight2Desc: clean.highlight2Desc,
      formTitle: clean.formTitle,
      formSubtitle: clean.formSubtitle,
      codeLabel: clean.codeLabel,
      codePlaceholder: clean.codePlaceholder,
      buttonLabel: clean.buttonLabel,
      footerNote: clean.footerNote,
      panelBgColor: clean.panelBgColor,
      pageBgColor: clean.pageBgColor,
      accentColor: clean.accentColor,
      orgScope: ORG_SCOPE,
      updatedByUid: ownerUid,
      clientUpdatedAt: nowIso,
      updatedAt: serverTimestamp(),
    });
    const saved = { ...clean, updatedAt: nowIso };
    saveCachedLoginConfig(saved);
    return saved;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, LOGIN_DOC_PATH);
    throw error;
  }
}
