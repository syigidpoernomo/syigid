export type TableHeaderKey =
  | 'no'
  | 'barcode'
  | 'plu'
  | 'namaBarang'
  | 'alokasiDcAwal'
  | 'alokasiDcTambahan'
  | 'totalDc'
  | 'alokasiIbt'
  | 'totalIbt'
  | 'totalItem'
  | 'out'
  | 'totalOut'
  | 'sisa'
  | 'sales'
  | 'fisikFull'
  | 'fisik'
  | 'fisikAkhir'
  | 'soh'
  | 'selisih'
  | 'aksi';

export type TableFontKey =
  | 'dm_sans'
  | 'plus_jakarta'
  | 'inter'
  | 'poppins'
  | 'montserrat'
  | 'nunito'
  | 'space_grotesk'
  | 'lora'
  | 'playfair'
  | 'mono';

export type TableSizeKey = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
export type TableAlignKey = 'default' | 'left' | 'center' | 'right';
export type TableWeightKey = 'default' | 'normal' | 'medium' | 'semibold' | 'bold';
export type TableColorKey =
  | 'default'
  | 'slate_950'
  | 'slate_700'
  | 'slate_500'
  | 'blue'
  | 'indigo'
  | 'emerald'
  | 'teal'
  | 'amber'
  | 'rose'
  | 'purple';

export interface TableSectionStyle {
  font: TableFontKey;
  size: TableSizeKey;
  align: TableAlignKey;
  weight: TableWeightKey;
  color: TableColorKey;
  italic: boolean;
  uppercase: boolean;
}

export interface TableStyleConfig {
  headers: Record<TableHeaderKey, string>;
  headerStyle: TableSectionStyle;
  bodyStyle: TableSectionStyle;
}

export const TABLE_STYLE_STORAGE_KEY = 'eventapps_table_style_v1';

export const DEFAULT_TABLE_HEADERS: Record<TableHeaderKey, string> = {
  no: 'No',
  barcode: 'Barcode',
  plu: 'PLU',
  namaBarang: 'Nama Barang',
  alokasiDcAwal: 'Alokasi DC Awal',
  alokasiDcTambahan: 'Alokasi DC Tambahan',
  totalDc: 'Total DC',
  alokasiIbt: 'Alokasi IBT',
  totalIbt: 'Total IBT',
  totalItem: 'Total Item',
  out: 'Out (Barang Keluar)',
  totalOut: 'Total Out',
  sisa: 'Sisa',
  sales: 'Sales',
  fisikFull: 'Fisik (Per Tanggal)',
  fisik: 'Fisik',
  fisikAkhir: 'Fisik Akhir',
  soh: 'SOH',
  selisih: 'Selisih',
  aksi: 'Aksi',
};

export const TABLE_HEADER_FIELDS: ReadonlyArray<{
  key: TableHeaderKey;
  group: 'Identitas' | 'Alokasi & Masuk' | 'Keluar & Stok' | 'Audit & Aksi';
  defaultLabel: string;
}> = [
  { key: 'no', group: 'Identitas', defaultLabel: DEFAULT_TABLE_HEADERS.no },
  { key: 'barcode', group: 'Identitas', defaultLabel: DEFAULT_TABLE_HEADERS.barcode },
  { key: 'plu', group: 'Identitas', defaultLabel: DEFAULT_TABLE_HEADERS.plu },
  { key: 'namaBarang', group: 'Identitas', defaultLabel: DEFAULT_TABLE_HEADERS.namaBarang },
  { key: 'alokasiDcAwal', group: 'Alokasi & Masuk', defaultLabel: DEFAULT_TABLE_HEADERS.alokasiDcAwal },
  { key: 'alokasiDcTambahan', group: 'Alokasi & Masuk', defaultLabel: DEFAULT_TABLE_HEADERS.alokasiDcTambahan },
  { key: 'totalDc', group: 'Alokasi & Masuk', defaultLabel: DEFAULT_TABLE_HEADERS.totalDc },
  { key: 'alokasiIbt', group: 'Alokasi & Masuk', defaultLabel: DEFAULT_TABLE_HEADERS.alokasiIbt },
  { key: 'totalIbt', group: 'Alokasi & Masuk', defaultLabel: DEFAULT_TABLE_HEADERS.totalIbt },
  { key: 'totalItem', group: 'Alokasi & Masuk', defaultLabel: DEFAULT_TABLE_HEADERS.totalItem },
  { key: 'out', group: 'Keluar & Stok', defaultLabel: DEFAULT_TABLE_HEADERS.out },
  { key: 'totalOut', group: 'Keluar & Stok', defaultLabel: DEFAULT_TABLE_HEADERS.totalOut },
  { key: 'sisa', group: 'Keluar & Stok', defaultLabel: DEFAULT_TABLE_HEADERS.sisa },
  { key: 'sales', group: 'Keluar & Stok', defaultLabel: DEFAULT_TABLE_HEADERS.sales },
  { key: 'fisikFull', group: 'Audit & Aksi', defaultLabel: DEFAULT_TABLE_HEADERS.fisikFull },
  { key: 'fisik', group: 'Audit & Aksi', defaultLabel: DEFAULT_TABLE_HEADERS.fisik },
  { key: 'fisikAkhir', group: 'Audit & Aksi', defaultLabel: DEFAULT_TABLE_HEADERS.fisikAkhir },
  { key: 'soh', group: 'Audit & Aksi', defaultLabel: DEFAULT_TABLE_HEADERS.soh },
  { key: 'selisih', group: 'Audit & Aksi', defaultLabel: DEFAULT_TABLE_HEADERS.selisih },
  { key: 'aksi', group: 'Audit & Aksi', defaultLabel: DEFAULT_TABLE_HEADERS.aksi },
];

export const DEFAULT_SECTION_STYLE: TableSectionStyle = {
  font: 'dm_sans',
  size: 'sm',
  align: 'default',
  weight: 'default',
  color: 'default',
  italic: false,
  uppercase: false,
};

export const DEFAULT_TABLE_STYLE_CONFIG: TableStyleConfig = {
  headers: { ...DEFAULT_TABLE_HEADERS },
  headerStyle: { ...DEFAULT_SECTION_STYLE },
  bodyStyle: { ...DEFAULT_SECTION_STYLE },
};

export const TABLE_FONT_OPTIONS: ReadonlyArray<{
  key: TableFontKey;
  label: string;
  className: string;
  tag: string;
}> = [
  { key: 'dm_sans', label: 'DM Sans', className: "font-['DM_Sans',sans-serif]", tag: 'Bawaan' },
  { key: 'plus_jakarta', label: 'Plus Jakarta Sans', className: "font-['Plus_Jakarta_Sans',sans-serif]", tag: 'Modern' },
  { key: 'inter', label: 'Inter', className: "font-['Inter',sans-serif]", tag: 'Rapi' },
  { key: 'poppins', label: 'Poppins', className: "font-['Poppins',sans-serif]", tag: 'Bulat' },
  { key: 'montserrat', label: 'Montserrat', className: "font-['Montserrat',sans-serif]", tag: 'Tegas' },
  { key: 'nunito', label: 'Nunito', className: "font-['Nunito',sans-serif]", tag: 'Lembut' },
  { key: 'space_grotesk', label: 'Space Grotesk', className: "font-['Space_Grotesk',sans-serif]", tag: 'Geometris' },
  { key: 'lora', label: 'Lora', className: "font-['Lora',serif]", tag: 'Serif' },
  { key: 'playfair', label: 'Playfair Display', className: "font-['Playfair_Display',serif]", tag: 'Klasik' },
  { key: 'mono', label: 'JetBrains Mono', className: "font-['JetBrains_Mono',monospace]", tag: 'Mono' },
];

export const TABLE_HEADER_SIZE_CLASS: Record<TableSizeKey, string> = {
  xs: 'text-[10px]',
  sm: 'text-[11px]',
  md: 'text-xs',
  lg: 'text-[13px]',
  xl: 'text-sm',
};

export const TABLE_BODY_SIZE_CLASS: Record<TableSizeKey, string> = {
  xs: 'text-[11px]',
  sm: 'text-xs',
  md: 'text-[13px]',
  lg: 'text-sm',
  xl: 'text-[15px]',
};

export const TABLE_SIZE_OPTIONS: ReadonlyArray<{
  key: TableSizeKey;
  label: string;
  headerPx: string;
  bodyPx: string;
}> = [
  { key: 'xs', label: 'Sangat Kecil', headerPx: '10px', bodyPx: '11px' },
  { key: 'sm', label: 'Normal', headerPx: '11px', bodyPx: '12px' },
  { key: 'md', label: 'Sedang', headerPx: '12px', bodyPx: '13px' },
  { key: 'lg', label: 'Besar', headerPx: '13px', bodyPx: '14px' },
  { key: 'xl', label: 'Ekstra Besar', headerPx: '14px', bodyPx: '15px' },
];

export const TABLE_ALIGN_CLASS: Record<TableAlignKey, string> = {
  default: '',
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
};

export const TABLE_WEIGHT_CLASS: Record<TableWeightKey, string> = {
  default: '',
  normal: 'font-normal',
  medium: 'font-medium',
  semibold: 'font-semibold',
  bold: 'font-bold',
};

export const TABLE_COLOR_OPTIONS: ReadonlyArray<{
  key: TableColorKey;
  label: string;
  textClass: string;
  swatchClass: string;
}> = [
  { key: 'default', label: 'Bawaan', textClass: '', swatchClass: 'bg-gradient-to-br from-slate-700 via-blue-600 to-emerald-600' },
  { key: 'slate_950', label: 'Hitam', textClass: 'text-slate-950', swatchClass: 'bg-slate-950' },
  { key: 'slate_700', label: 'Abu Tua', textClass: 'text-slate-700', swatchClass: 'bg-slate-700' },
  { key: 'slate_500', label: 'Abu', textClass: 'text-slate-500', swatchClass: 'bg-slate-500' },
  { key: 'blue', label: 'Biru', textClass: 'text-blue-700', swatchClass: 'bg-blue-700' },
  { key: 'indigo', label: 'Dongker', textClass: 'text-indigo-800', swatchClass: 'bg-indigo-800' },
  { key: 'emerald', label: 'Hijau', textClass: 'text-emerald-700', swatchClass: 'bg-emerald-700' },
  { key: 'teal', label: 'Teal', textClass: 'text-teal-700', swatchClass: 'bg-teal-700' },
  { key: 'amber', label: 'Oranye', textClass: 'text-amber-700', swatchClass: 'bg-amber-700' },
  { key: 'rose', label: 'Merah', textClass: 'text-rose-700', swatchClass: 'bg-rose-700' },
  { key: 'purple', label: 'Ungu', textClass: 'text-purple-700', swatchClass: 'bg-purple-700' },
];

export function getTableFontClass(font: TableFontKey): string {
  return (
    TABLE_FONT_OPTIONS.find((opt) => opt.key === font)?.className ||
    TABLE_FONT_OPTIONS[0].className
  );
}

export function getTableColorClass(color: TableColorKey): string {
  return TABLE_COLOR_OPTIONS.find((opt) => opt.key === color)?.textClass || '';
}

export function buildSectionClasses(
  style: TableSectionStyle,
  section: 'header' | 'body'
): string {
  const parts = [
    getTableFontClass(style.font),
    section === 'header' ? TABLE_HEADER_SIZE_CLASS[style.size] : TABLE_BODY_SIZE_CLASS[style.size],
    TABLE_ALIGN_CLASS[style.align],
    TABLE_WEIGHT_CLASS[style.weight],
    getTableColorClass(style.color),
    style.italic ? 'italic' : '',
    style.uppercase ? 'uppercase tracking-wide' : '',
  ];
  return parts.filter(Boolean).join(' ');
}

export function resolveHeaderLabel(
  config: TableStyleConfig,
  key: TableHeaderKey
): string {
  const custom = config.headers[key]?.trim();
  return custom ? custom : DEFAULT_TABLE_HEADERS[key];
}

function sanitizeSectionStyle(raw: unknown): TableSectionStyle {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SECTION_STYLE };
  const s = raw as Record<string, unknown>;
  const validFonts = new Set(TABLE_FONT_OPTIONS.map((o) => o.key));
  const validSizes = new Set<TableSizeKey>(['xs', 'sm', 'md', 'lg', 'xl']);
  const validAligns = new Set<TableAlignKey>(['default', 'left', 'center', 'right']);
  const validWeights = new Set<TableWeightKey>(['default', 'normal', 'medium', 'semibold', 'bold']);
  const validColors = new Set(TABLE_COLOR_OPTIONS.map((o) => o.key));

  return {
    font: validFonts.has(s.font as TableFontKey)
      ? (s.font as TableFontKey)
      : DEFAULT_SECTION_STYLE.font,
    size: validSizes.has(s.size as TableSizeKey)
      ? (s.size as TableSizeKey)
      : DEFAULT_SECTION_STYLE.size,
    align: validAligns.has(s.align as TableAlignKey)
      ? (s.align as TableAlignKey)
      : DEFAULT_SECTION_STYLE.align,
    weight: validWeights.has(s.weight as TableWeightKey)
      ? (s.weight as TableWeightKey)
      : DEFAULT_SECTION_STYLE.weight,
    color: validColors.has(s.color as TableColorKey)
      ? (s.color as TableColorKey)
      : DEFAULT_SECTION_STYLE.color,
    italic: Boolean(s.italic),
    uppercase: Boolean(s.uppercase),
  };
}

export const TABLE_HEADER_MAX_LENGTH = 60;

export function sanitizeTableStyleConfig(raw: unknown): TableStyleConfig {
  const headers: Record<TableHeaderKey, string> = { ...DEFAULT_TABLE_HEADERS };
  if (!raw || typeof raw !== 'object') {
    return {
      headers,
      headerStyle: { ...DEFAULT_SECTION_STYLE },
      bodyStyle: { ...DEFAULT_SECTION_STYLE },
    };
  }
  const parsed = raw as Partial<TableStyleConfig>;
  if (parsed.headers && typeof parsed.headers === 'object') {
    const rawHeaders = parsed.headers as Record<string, unknown>;
    for (const field of TABLE_HEADER_FIELDS) {
      const v = rawHeaders[field.key];
      if (typeof v === 'string') {
        const trimmed = v.trim().slice(0, TABLE_HEADER_MAX_LENGTH);
        if (trimmed) {
          headers[field.key] = trimmed;
        }
      }
    }
  }
  return {
    headers,
    headerStyle: sanitizeSectionStyle(parsed.headerStyle),
    bodyStyle: sanitizeSectionStyle(parsed.bodyStyle),
  };
}

export function loadTableStyleConfig(): TableStyleConfig {
  try {
    const raw = window.localStorage.getItem(TABLE_STYLE_STORAGE_KEY);
    if (!raw) return sanitizeTableStyleConfig(null);
    return sanitizeTableStyleConfig(JSON.parse(raw));
  } catch {
    return sanitizeTableStyleConfig(null);
  }
}

export function saveTableStyleConfig(config: TableStyleConfig): void {
  try {
    window.localStorage.setItem(
      TABLE_STYLE_STORAGE_KEY,
      JSON.stringify(sanitizeTableStyleConfig(config))
    );
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function hasCustomTableStyle(config: TableStyleConfig): boolean {
  const headerChanged = TABLE_HEADER_FIELDS.some(
    (f) => (config.headers[f.key]?.trim() || f.defaultLabel) !== f.defaultLabel
  );
  if (headerChanged) return true;
  const keys = Object.keys(DEFAULT_SECTION_STYLE) as Array<keyof TableSectionStyle>;
  return keys.some(
    (k) =>
      config.headerStyle[k] !== DEFAULT_SECTION_STYLE[k] ||
      config.bodyStyle[k] !== DEFAULT_SECTION_STYLE[k]
  );
}
