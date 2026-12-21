import * as XLSX from 'xlsx';
import type {
  AiParsedEntry,
  ComputedStockItem,
  DateColumnsConfig,
  OutboundRecord,
  StockItem,
} from '../types/stock';

export const DEFAULT_DATE_CONFIG: DateColumnsConfig = {
  eventName: '',
  eventStartDate: '2026-06-28',
  eventEndDate: '2026-07-04',
  dcAwalDate: '28/06/26',
  dcTambahanDates: ['30/06/26', '01/07/26', '02/07/26', '03/07/26', '04/07/26'],
  ibtDates: ['28/06/26', '01/07/26', '02/07/26', '03/07/26', '04/07/26', '05/07/26'],
  outDates: ['01/07/25', '02/07/25', '03/07/25', '04/07/25', '05/07/25'],
  fisikDates: ['01/07/25', '02/07/25', '03/07/25', '04/07/25', '05/07/25'],
};

export function getEffectiveFisikDates(dateConfig: DateColumnsConfig): string[] {
  if (dateConfig.fisikDates && dateConfig.fisikDates.length > 0) {
    return dateConfig.fisikDates;
  }
  if (dateConfig.outDates && dateConfig.outDates.length > 0) {
    return dateConfig.outDates;
  }
  return DEFAULT_DATE_CONFIG.fisikDates || ['01/07/25'];
}

export function getLatestFisikInfo(
  item: StockItem,
  dateConfig: DateColumnsConfig
): { value: number | null; dateSlot: string | null } {
  const byDate = item.fisikByDate;
  if (byDate) {
    const orderedDates = getEffectiveFisikDates(dateConfig);
    for (let i = orderedDates.length - 1; i >= 0; i--) {
      const d = orderedDates[i];
      const v = byDate[d];
      if (typeof v === 'number' && Number.isFinite(v)) {
        return { value: v, dateSlot: d };
      }
    }
    const extraEntries = Object.entries(byDate).filter(
      ([, v]) => typeof v === 'number' && Number.isFinite(v)
    );
    if (extraEntries.length > 0) {
      const [lastDate, lastVal] = extraEntries[extraEntries.length - 1];
      return { value: lastVal, dateSlot: lastDate };
    }
  }
  return { value: item.fisik ?? null, dateSlot: null };
}

/** Converts 'YYYY-MM-DD' to 'DD/MM/YY' */
export function formatIsoToSlot(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!m) return isoDate.trim();
  const [, yyyy, mm, dd] = m;
  return `${dd}/${mm}/${yyyy.slice(-2)}`;
}

/** Converts 'DD/MM/YY' or 'DD/MM/YYYY' to 'YYYY-MM-DD' (or '' if not parseable) */
export function parseSlotToIso(slot: string): string {
  const cleaned = slot.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) return cleaned;
  const m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/.exec(cleaned);
  if (!m) return '';
  const dd = m[1].padStart(2, '0');
  const mm = m[2].padStart(2, '0');
  const rawY = m[3];
  const yyyy = rawY.length === 2 ? `20${rawY}` : rawY;
  return `${yyyy}-${mm}-${dd}`;
}

/** Generates inclusive DD/MM/YY date slots between startIso and endIso (max 31 days). */
export function generateEventDateSlots(startIso: string, endIso: string): string[] {
  const start = new Date(`${startIso}T00:00:00`);
  const end = new Date(`${endIso}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return [];
  const from = start <= end ? start : end;
  const to = start <= end ? end : start;

  const slots: string[] = [];
  const cursor = new Date(from.getTime());
  let guard = 0;
  while (cursor <= to && guard < 31) {
    const dd = String(cursor.getDate()).padStart(2, '0');
    const mm = String(cursor.getMonth() + 1).padStart(2, '0');
    const yy = String(cursor.getFullYear()).slice(-2);
    slots.push(`${dd}/${mm}/${yy}`);
    cursor.setDate(cursor.getDate() + 1);
    guard += 1;
  }
  return slots;
}

function remapBucketToNewDates(
  bucket: Record<string, number>,
  oldDates: string[],
  newDates: string[]
): Record<string, number> {
  if (newDates.length === 0) return {};
  const next: Record<string, number> = {};
  const consumed = new Set<string>();

  // 1. Preserve values whose exact date key still exists in the new schedule
  for (const d of newDates) {
    if (bucket[d]) {
      next[d] = (next[d] || 0) + bucket[d];
      consumed.add(d);
    }
  }

  // 2. Map remaining old slot values positionally so existing numbers stay visible
  oldDates.forEach((oldDate, idx) => {
    const val = bucket[oldDate];
    if (!val || consumed.has(oldDate)) return;
    const targetDate = newDates[Math.min(idx, newDates.length - 1)];
    next[targetDate] = (next[targetDate] || 0) + val;
    consumed.add(oldDate);
  });

  // 3. Any extra keys not in oldDates fall onto the first event day
  for (const [k, val] of Object.entries(bucket)) {
    if (!val || consumed.has(k)) continue;
    const targetDate = newDates[0];
    next[targetDate] = (next[targetDate] || 0) + val;
  }

  return next;
}

function remapFisikBucketToNewDates(
  bucket: Record<string, number> | undefined,
  oldDates: string[],
  newDates: string[]
): Record<string, number> {
  if (!bucket || newDates.length === 0) return {};
  const next: Record<string, number> = {};
  const consumed = new Set<string>();

  for (const d of newDates) {
    if (typeof bucket[d] === 'number' && Number.isFinite(bucket[d])) {
      next[d] = bucket[d];
      consumed.add(d);
    }
  }

  oldDates.forEach((oldDate, idx) => {
    const val = bucket[oldDate];
    if (typeof val !== 'number' || !Number.isFinite(val) || consumed.has(oldDate)) return;
    const targetDate = newDates[Math.min(idx, newDates.length - 1)];
    if (next[targetDate] === undefined) {
      next[targetDate] = val;
    }
    consumed.add(oldDate);
  });

  for (const [k, val] of Object.entries(bucket)) {
    if (typeof val !== 'number' || !Number.isFinite(val) || consumed.has(k)) continue;
    const targetDate = newDates[0];
    if (next[targetDate] === undefined) {
      next[targetDate] = val;
    }
  }

  return next;
}

export function applyEventDateSchedule(
  currentItems: StockItem[],
  currentConfig: DateColumnsConfig,
  payload: { eventName: string; startIso: string; endIso: string }
): {
  nextItems: StockItem[];
  nextDateConfig: DateColumnsConfig;
} {
  const slots = generateEventDateSlots(payload.startIso, payload.endIso);
  if (slots.length === 0) {
    return { nextItems: currentItems, nextDateConfig: currentConfig };
  }

  const oldFisikDates = getEffectiveFisikDates(currentConfig);
  const nextDateConfig: DateColumnsConfig = {
    eventName: payload.eventName.trim(),
    eventStartDate: payload.startIso <= payload.endIso ? payload.startIso : payload.endIso,
    eventEndDate: payload.startIso <= payload.endIso ? payload.endIso : payload.startIso,
    dcAwalDate: slots[0],
    dcTambahanDates: [...slots],
    ibtDates: [...slots],
    outDates: [...slots],
    fisikDates: [...slots],
  };

  const nowIso = new Date().toISOString();
  const nextItems = currentItems.map((item) => ({
    ...item,
    alokasiDcTambahan: remapBucketToNewDates(
      item.alokasiDcTambahan,
      currentConfig.dcTambahanDates,
      nextDateConfig.dcTambahanDates
    ),
    alokasiIbt: remapBucketToNewDates(
      item.alokasiIbt,
      currentConfig.ibtDates,
      nextDateConfig.ibtDates
    ),
    out: remapBucketToNewDates(item.out, currentConfig.outDates, nextDateConfig.outDates),
    fisikByDate: remapFisikBucketToNewDates(
      item.fisikByDate,
      oldFisikDates,
      nextDateConfig.fisikDates || slots
    ),
    updatedAt: nowIso,
  }));

  return { nextItems, nextDateConfig };
}

export const INITIAL_TEMPLATE_ITEMS: StockItem[] = [
  {
    id: 'sku-3118003',
    no: 1,
    barcode: '8801108000341',
    plu: '3118003',
    namaBarang: 'AVEENO BABY 2IN1 FOAM WASH & SHP 400ML',
    alokasiDcAwal: 10,
    alokasiDcTambahan: {},
    alokasiIbt: {},
    out: { '01/07/25': 5 },
    sales: null,
    fisik: null,
    fisikByDate: {},
    soh: 10,
    updatedAt: new Date().toISOString(),
  },
];

export function computeStockItem(item: StockItem, dateConfig: DateColumnsConfig): ComputedStockItem {
  const sumDcTambahan = dateConfig.dcTambahanDates.reduce(
    (acc, d) => acc + (Number(item.alokasiDcTambahan[d]) || 0),
    0
  );
  // Also include any dates stored on the item that might not yet be in dateConfig
  const extraDc = Object.entries(item.alokasiDcTambahan).reduce(
    (acc, [d, v]) => (dateConfig.dcTambahanDates.includes(d) ? acc : acc + (Number(v) || 0)),
    0
  );
  const totalAlokasiDc = (Number(item.alokasiDcAwal) || 0) + sumDcTambahan + extraDc;

  const totalAlokasiIbt = Object.values(item.alokasiIbt).reduce(
    (acc, v) => acc + (Number(v) || 0),
    0
  );
  const totalItem = totalAlokasiDc + totalAlokasiIbt;
  const totalOut = Object.values(item.out).reduce((acc, v) => acc + (Number(v) || 0), 0);
  const sisa = totalItem - totalOut;
  // SOH = Total Item (Alokasi Awal + Alokasi DC Tambahan + Alokasi IBT) dikurangi Sales
  const computedSoh = totalItem - (Number(item.sales) || 0);
  const { value: latestFisik, dateSlot: latestFisikDate } = getLatestFisikInfo(item, dateConfig);
  const effectiveFisikAkhir =
    item.fisikAkhir !== undefined && item.fisikAkhir !== null ? item.fisikAkhir : latestFisik;
  const selisih = effectiveFisikAkhir === null ? 0 : effectiveFisikAkhir - computedSoh;

  return {
    ...item,
    totalAlokasiDc,
    totalAlokasiIbt,
    totalItem,
    totalOut,
    sisa,
    computedSoh,
    latestFisik,
    latestFisikDate,
    effectiveFisikAkhir,
    selisih,
  };
}

function parseLocalizedNumber(raw: string): number | null {
  const s = raw.trim().replace(/\s+/g, '');
  if (!s) return null;
  // Indonesian thousands separator e.g. 1.500 or 12.000.000
  if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) {
    const n = Number(s.replace(/\./g, ''));
    return Number.isFinite(n) ? n : null;
  }
  // English thousands separator e.g. 1,500 or 12,000,000
  if (/^-?\d{1,3}(,\d{3})+$/.test(s)) {
    const n = Number(s.replace(/,/g, ''));
    return Number.isFinite(n) ? n : null;
  }
  // Mixed Indonesian e.g. 1.500,50
  if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(s)) {
    const n = Number(s.replace(/\./g, '').replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  }
  const cleaned = s.replace(/[^\d.-]/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function toNumberOrZero(val: unknown): number {
  if (val === null || val === undefined || val === '') return 0;
  const n = parseLocalizedNumber(String(val));
  return n !== null ? n : 0;
}

function toNullableNumber(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  return parseLocalizedNumber(String(val));
}

function colIndexToLetter(index: number): string {
  let col = '';
  let n = index + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    col = String.fromCharCode(65 + rem) + col;
    n = Math.floor((n - 1) / 26);
  }
  return col;
}

export function splitItemCode(rawCode: string): { barcode: string; plu: string } {
  const code = rawCode.trim();
  if (!code) return { barcode: '', plu: '' };
  // Long numeric strings (>= 10 digits) are standard EAN/UPC barcodes; shorter/alphanumeric codes map to PLU
  if (/^\d{10,}$/.test(code)) {
    return { barcode: code, plu: '' };
  }
  return { barcode: '', plu: code };
}

export function getItemCode(item: Pick<StockItem, 'barcode' | 'plu'>): string {
  return item.plu || item.barcode || '';
}

function isNumericCell(val: string): boolean {
  const s = val.trim();
  if (!s) return false;
  return /^-?\d+([.,]\d+)?$/.test(s.replace(/\s+/g, ''));
}

function matchesHeaderAlias(cellUpper: string, aliases: string[]): boolean {
  return aliases.some((alias) => cellUpper === alias || cellUpper.includes(alias));
}

/**
 * Parses a 2D cell matrix from TEMPLATE_KARTU_STOCK or simplified 3-column CSV/Excel
 * (Kode Barang, Nama Barang, QTY), with or without header rows.
 */
export function parseTemplateMatrix(rows: unknown[][]): {
  items: StockItem[];
  dateConfig: DateColumnsConfig;
  detectedFormat: 'template' | 'simple';
} {
  const matrix = rows
    .map((r) => (Array.isArray(r) ? Array.from(r, (c) => String(c ?? '').trim()) : []))
    .filter((r) => r.some((c) => c.length > 0));

  if (matrix.length === 0) {
    return { items: [], dateConfig: { ...DEFAULT_DATE_CONFIG }, detectedFormat: 'simple' };
  }

  const CODE_ALIASES = ['KODE BARANG', 'KD BARANG', 'KODE', 'SKU', 'ITEM CODE', 'PRODUCT CODE', 'BARCODE', 'PLU', 'ID BARANG'];
  const NAME_ALIASES = ['NAMA BARANG', 'NAMA PRODUK', 'NAMA ITEM', 'NAMA', 'BARANG', 'PRODUK', 'ITEM', 'DESKRIPSI', 'DESCRIPTION'];
  const QTY_ALIASES = ['QTY', 'QUANTITY', 'JUMLAH', 'JML', 'STOK', 'STOCK', 'UNIT', 'PCS'];

  // Locate header row containing standard or simplified column names
  const foundHeaderIdx = matrix.findIndex((row) => {
    const uppers = row.map((c) => (c ?? '').toUpperCase());
    const hasNameOrCode = uppers.some(
      (u) => matchesHeaderAlias(u, CODE_ALIASES) || matchesHeaderAlias(u, NAME_ALIASES)
    );
    const hasQtyOrTemplate = uppers.some(
      (u) =>
        matchesHeaderAlias(u, QTY_ALIASES) ||
        u.includes('DC AWAL') ||
        u.includes('TOTAL ALOKASI') ||
        u === 'OUT' ||
        u === 'BARCODE' ||
        u === 'PLU' ||
        u === 'NAMA BARANG'
    );
    return hasNameOrCode && hasQtyOrTemplate;
  });

  const hasExplicitHeader = foundHeaderIdx >= 0;
  const headerRowIdx = hasExplicitHeader ? foundHeaderIdx : 0;
  const headerRow = Array.from(matrix[headerRowIdx] || [], (c) => (c ?? '').toUpperCase());
  const dateRow = matrix[headerRowIdx + 1] || [];

  const idxNo = headerRow.findIndex((h) => h === 'NO' || h === 'NO.');
  const idxBarcode = headerRow.findIndex((h) => h.includes('BARCODE'));
  const idxPlu = headerRow.findIndex((h) => h === 'PLU');
  const idxCode = headerRow.findIndex(
    (h) =>
      h === 'KODE BARANG' ||
      h === 'KD BARANG' ||
      h === 'KODE' ||
      h === 'SKU' ||
      h === 'ITEM CODE' ||
      h === 'PRODUCT CODE' ||
      h === 'ID BARANG'
  );
  const idxNama = headerRow.findIndex((h) => matchesHeaderAlias(h, NAME_ALIASES));
  const idxDcAwal = headerRow.findIndex((h) => h.includes('DC AWAL'));
  const idxDcTambahanStart = headerRow.findIndex((h) => h.includes('DC TAMBAHAN'));
  const idxTotalDc = headerRow.findIndex((h) => h.includes('TOTAL ALOKASI DC'));
  const idxIbtStart = headerRow.findIndex(
    (h) => h === 'ALOKASI IBT' || (h.includes('IBT') && !h.includes('TOTAL'))
  );
  const idxTotalIbt = headerRow.findIndex((h) => h.includes('TOTAL ALOKASI IBT'));
  const idxOutStart = headerRow.findIndex((h) => h === 'OUT');
  const idxSisa = headerRow.findIndex((h) => h === 'SISA');
  const idxSales = headerRow.findIndex((h) => h === 'SALES');
  const idxFisikAkhir = headerRow.findIndex((h) => h === 'FISIK AKHIR');
  const idxFisik = headerRow.findIndex((h) => h === 'FISIK');
  const idxSoh = headerRow.findIndex((h) => h === 'SOH');

  const isTemplateFormat = hasExplicitHeader && (idxDcAwal >= 0 || idxTotalDc >= 0 || idxOutStart >= 0);

  if (!isTemplateFormat) {
    // Simplified format: Kode Barang, Nama Barang, QTY (supports explicit headers OR headerless 3-col CSV)
    const idxQty = hasExplicitHeader
      ? headerRow.findIndex((h) => matchesHeaderAlias(h, QTY_ALIASES))
      : -1;

    const startRow = hasExplicitHeader ? headerRowIdx + 1 : 0;
    const items: StockItem[] = [];
    const usedIds = new Set<string>();

    for (let r = startRow; r < matrix.length; r++) {
      const row = matrix[r];
      if (!row || row.every((c) => !c)) continue;

      let barcode = '';
      let plu = '';
      let nama = '';
      let qty = 0;

      if (hasExplicitHeader) {
        if (idxBarcode >= 0) barcode = row[idxBarcode] || '';
        if (idxPlu >= 0) plu = row[idxPlu] || '';
        if (!barcode && !plu && idxCode >= 0) {
          const split = splitItemCode(row[idxCode] || '');
          barcode = split.barcode;
          plu = split.plu;
        }
        nama = idxNama >= 0 ? row[idxNama] || '' : '';
        qty = idxQty >= 0 ? Math.max(0, Math.round(toNumberOrZero(row[idxQty]))) : 0;
      } else {
        // Trim only trailing empty columns so rows with empty PLU/barcode keep their real column positions
        let endIdx = row.length - 1;
        while (endIdx >= 0 && !row[endIdx]) endIdx -= 1;
        const trimmedLen = endIdx + 1;

        if (trimmedLen >= 5 && isNumericCell(row[0] || '') && isNumericCell(row[4] || '')) {
          barcode = row[1] || '';
          plu = row[2] || '';
          nama = row[3] || '';
          qty = Math.max(0, Math.round(toNumberOrZero(row[4])));
        } else if (trimmedLen >= 4 && isNumericCell(row[3] || '')) {
          barcode = row[0] || '';
          plu = row[1] || '';
          nama = row[2] || '';
          qty = Math.max(0, Math.round(toNumberOrZero(row[3])));
        } else if (trimmedLen === 3 && isNumericCell(row[2] || '')) {
          const split = splitItemCode(row[0] || '');
          barcode = split.barcode;
          plu = split.plu;
          nama = row[1] || '';
          qty = Math.max(0, Math.round(toNumberOrZero(row[2])));
        } else if (trimmedLen === 2 && isNumericCell(row[1] || '')) {
          nama = row[0] || '';
          qty = Math.max(0, Math.round(toNumberOrZero(row[1])));
        } else if (trimmedLen >= 2 && isNumericCell(row[trimmedLen - 1] || '')) {
          // Graceful fallback when columns have extra/optional empty spacing
          qty = Math.max(0, Math.round(toNumberOrZero(row[trimmedLen - 1])));
          const leading = row.slice(0, trimmedLen - 1).filter((c) => c.length > 0);
          if (leading.length >= 2) {
            nama = leading[leading.length - 1];
            const split = splitItemCode(leading[0]);
            barcode = split.barcode || (leading.length >= 3 ? leading[0] : '');
            plu = split.plu || (leading.length >= 3 ? leading[1] : '');
          } else if (leading.length === 1) {
            nama = leading[0];
          } else {
            continue;
          }
        } else {
          continue;
        }
      }

      if (!nama && !barcode && !plu) continue;
      const rawKey = (plu || barcode || nama || `row-${items.length + 1}`)
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 80);
      const baseId = `sku-${rawKey || items.length + 1}`;
      let safeParsedId = baseId;
      let dupSuffix = 2;
      while (usedIds.has(safeParsedId)) {
        safeParsedId = `${baseId}-${dupSuffix}`;
        dupSuffix += 1;
      }
      usedIds.add(safeParsedId);
      items.push({
        id: safeParsedId,
        no: items.length + 1,
        barcode: barcode.slice(0, 80),
        plu: plu.slice(0, 80),
        namaBarang: (nama || `ITEM ${items.length + 1}`).toUpperCase().slice(0, 240),
        alokasiDcAwal: qty,
        alokasiDcTambahan: {},
        alokasiIbt: {},
        out: {},
        sales: null,
        fisik: null,
        soh: null,
        updatedAt: new Date().toISOString(),
      });
    }
    return { items, dateConfig: { ...DEFAULT_DATE_CONFIG }, detectedFormat: 'simple' };
  }

  // Extract date headers for TEMPLATE_KARTU_STOCK
  const dcAwalDate = (idxDcAwal >= 0 && dateRow[idxDcAwal]) || DEFAULT_DATE_CONFIG.dcAwalDate;

  const dcTambahanCols: Array<{ col: number; label: string }> = [];
  if (idxDcTambahanStart >= 0 && idxTotalDc > idxDcTambahanStart) {
    for (let c = idxDcTambahanStart; c < idxTotalDc; c++) {
      dcTambahanCols.push({
        col: c,
        label: dateRow[c] || `DC+${c - idxDcTambahanStart + 1}`,
      });
    }
  }

  const ibtCols: Array<{ col: number; label: string }> = [];
  if (idxIbtStart >= 0 && idxTotalIbt > idxIbtStart) {
    for (let c = idxIbtStart; c < idxTotalIbt; c++) {
      ibtCols.push({
        col: c,
        label: dateRow[c] || `IBT-${c - idxIbtStart + 1}`,
      });
    }
  }

  const outCols: Array<{ col: number; label: string }> = [];
  if (idxOutStart >= 0 && idxSisa > idxOutStart) {
    for (let c = idxOutStart; c < idxSisa; c++) {
      outCols.push({
        col: c,
        label: dateRow[c] || `OUT-${c - idxOutStart + 1}`,
      });
    }
  }

  const fisikCols: Array<{ col: number; label: string }> = [];
  const fisikBoundary = idxFisikAkhir > idxFisik ? idxFisikAkhir : idxSoh;
  if (idxFisik >= 0 && fisikBoundary > idxFisik) {
    for (let c = idxFisik; c < fisikBoundary; c++) {
      const label = dateRow[c] || '';
      if (label || c === idxFisik) {
        fisikCols.push({
          col: c,
          label: label || (outCols[0]?.label || DEFAULT_DATE_CONFIG.outDates[0]),
        });
      }
    }
  }

  const parsedOutDates =
    outCols.length > 0 ? outCols.map((c) => c.label) : [...DEFAULT_DATE_CONFIG.outDates];

  const dateConfig: DateColumnsConfig = {
    dcAwalDate,
    dcTambahanDates:
      dcTambahanCols.length > 0 ? dcTambahanCols.map((c) => c.label) : [...DEFAULT_DATE_CONFIG.dcTambahanDates],
    ibtDates: ibtCols.length > 0 ? ibtCols.map((c) => c.label) : [...DEFAULT_DATE_CONFIG.ibtDates],
    outDates: parsedOutDates,
    fisikDates:
      fisikCols.length > 1
        ? fisikCols.map((c) => c.label)
        : [...parsedOutDates],
  };

  const items: StockItem[] = [];
  const usedTemplateIds = new Set<string>();
  for (let r = headerRowIdx + 2; r < matrix.length; r++) {
    const row = matrix[r];
    if (!row || row.every((c) => !c)) continue;

    const barcode = idxBarcode >= 0 ? row[idxBarcode] || '' : '';
    const plu = idxPlu >= 0 ? row[idxPlu] || '' : '';
    const namaBarang = idxNama >= 0 ? row[idxNama] || '' : '';
    if (!namaBarang && !barcode && !plu) continue;

    const alokasiDcTambahan: Record<string, number> = {};
    for (const col of dcTambahanCols) {
      const val = toNumberOrZero(row[col.col]);
      if (val !== 0) alokasiDcTambahan[col.label] = val;
    }

    const alokasiIbt: Record<string, number> = {};
    for (const col of ibtCols) {
      const val = toNumberOrZero(row[col.col]);
      if (val !== 0) alokasiIbt[col.label] = val;
    }

    const out: Record<string, number> = {};
    for (const col of outCols) {
      const val = toNumberOrZero(row[col.col]);
      if (val !== 0) out[col.label] = val;
    }

    const fisikByDate: Record<string, number> = {};
    let latestFisikParsed: number | null = null;
    if (fisikCols.length > 1) {
      for (const col of fisikCols) {
        const val = toNullableNumber(row[col.col]);
        if (val !== null) {
          fisikByDate[col.label] = val;
          latestFisikParsed = val;
        }
      }
    } else if (idxFisik >= 0) {
      latestFisikParsed = toNullableNumber(row[idxFisik]);
      if (latestFisikParsed !== null && dateConfig.fisikDates?.[0]) {
        fisikByDate[dateConfig.fisikDates[0]] = latestFisikParsed;
      }
    }

    const parsedNo = idxNo >= 0 ? toNumberOrZero(row[idxNo]) : 0;

    const rawKey = (plu || barcode || namaBarang || `row-${items.length + 1}`)
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 80);
    const baseId = `sku-${rawKey || items.length + 1}`;
    let safeParsedId = baseId;
    let dupSuffix = 2;
    while (usedTemplateIds.has(safeParsedId)) {
      safeParsedId = `${baseId}-${dupSuffix}`;
      dupSuffix += 1;
    }
    usedTemplateIds.add(safeParsedId);

    items.push({
      id: safeParsedId,
      no: parsedNo > 0 ? parsedNo : items.length + 1,
      barcode: barcode.slice(0, 80),
      plu: plu.slice(0, 80),
      namaBarang: namaBarang.slice(0, 240),
      alokasiDcAwal: idxDcAwal >= 0 ? Math.max(0, toNumberOrZero(row[idxDcAwal])) : 0,
      alokasiDcTambahan,
      alokasiIbt,
      out,
      sales: idxSales >= 0 ? toNullableNumber(row[idxSales]) : null,
      fisik: latestFisikParsed,
      fisikByDate,
      fisikAkhir: idxFisikAkhir >= 0 ? toNullableNumber(row[idxFisikAkhir]) : null,
      soh: idxSoh >= 0 ? toNullableNumber(row[idxSoh]) : null,
      updatedAt: new Date().toISOString(),
    });
  }

  return { items, dateConfig, detectedFormat: 'template' };
}

/**
 * Builds the exact 2D matrix matching TEMPLATE_KARTU_STOCK for Google Sheets or Excel export.
 */
export function buildTemplateMatrix(
  items: StockItem[],
  dateConfig: DateColumnsConfig,
  withFormulas = false
): (string | number)[][] {
  const dcTambCount = Math.max(1, dateConfig.dcTambahanDates.length);
  const ibtCount = Math.max(1, dateConfig.ibtDates.length);
  const outCount = Math.max(1, dateConfig.outDates.length);
  const fisikDates = getEffectiveFisikDates(dateConfig);
  const fisikCount = Math.max(1, fisikDates.length);

  // Column indices
  const colDcAwal = 4;
  const colDcTambStart = 5;
  const colDcTambEnd = colDcTambStart + dcTambCount - 1;
  const colTotalDc = colDcTambEnd + 1;
  const colIbtStart = colTotalDc + 1;
  const colIbtEnd = colIbtStart + ibtCount - 1;
  const colTotalIbt = colIbtEnd + 1;
  const colTotalItem = colTotalIbt + 1;
  const colOutStart = colTotalItem + 1;
  const colOutEnd = colOutStart + outCount - 1;
  const colSisa = colOutEnd + 1;
  const colSales = colSisa + 1;
  const colFisikStart = colSales + 1;
  const colFisikEnd = colFisikStart + fisikCount - 1;
  const colFisikAkhir = colFisikEnd + 1;
  const colSoh = colFisikAkhir + 1;
  const colSelisih = colSoh + 1;

  const totalCols = colSelisih + 1;

  const row1: (string | number)[] = Array(totalCols).fill('');
  row1[0] = 'NO';
  row1[1] = 'BARCODE';
  row1[2] = 'PLU';
  row1[3] = 'NAMA BARANG';
  row1[colDcAwal] = 'ALOKASI DC AWAL';
  row1[colDcTambStart] = 'ALOKASI DC TAMBAHAN';
  row1[colTotalDc] = 'TOTAL ALOKASI DC';
  row1[colIbtStart] = 'ALOKASI IBT';
  row1[colTotalIbt] = 'TOTAL ALOKASI IBT';
  row1[colTotalItem] = 'TOTAL ITEM';
  row1[colOutStart] = 'OUT';
  row1[colSisa] = 'SISA';
  row1[colSales] = 'SALES';
  row1[colFisikStart] = 'FISIK';
  row1[colFisikAkhir] = 'FISIK AKHIR';
  row1[colSoh] = 'SOH';
  row1[colSelisih] = 'SELISIH';

  const row2: (string | number)[] = Array(totalCols).fill('');
  row2[colDcAwal] = dateConfig.dcAwalDate;
  dateConfig.dcTambahanDates.forEach((d, idx) => {
    row2[colDcTambStart + idx] = d;
  });
  dateConfig.ibtDates.forEach((d, idx) => {
    row2[colIbtStart + idx] = d;
  });
  dateConfig.outDates.forEach((d, idx) => {
    row2[colOutStart + idx] = d;
  });
  fisikDates.forEach((d, idx) => {
    row2[colFisikStart + idx] = d;
  });

  const row3: (string | number)[] = Array(totalCols).fill('');

  const dataRows: (string | number)[][] = items.map((item, i) => {
    const computed = computeStockItem(item, dateConfig);
    const excelRow = i + 4; // 1-indexed spreadsheet row
    const r: (string | number)[] = Array(totalCols).fill('');
    r[0] = i + 1;
    r[1] = item.barcode;
    r[2] = item.plu;
    r[3] = item.namaBarang;
    r[colDcAwal] = item.alokasiDcAwal || '';

    dateConfig.dcTambahanDates.forEach((d, idx) => {
      const v = item.alokasiDcTambahan[d];
      r[colDcTambStart + idx] = v ? v : '';
    });

    if (withFormulas) {
      r[colTotalDc] = `=SUM(${colIndexToLetter(colDcAwal)}${excelRow}:${colIndexToLetter(colDcTambEnd)}${excelRow})`;
    } else {
      r[colTotalDc] = computed.totalAlokasiDc;
    }

    dateConfig.ibtDates.forEach((d, idx) => {
      const v = item.alokasiIbt[d];
      r[colIbtStart + idx] = v ? v : '';
    });

    if (withFormulas) {
      r[colTotalIbt] = `=SUM(${colIndexToLetter(colIbtStart)}${excelRow}:${colIndexToLetter(colIbtEnd)}${excelRow})`;
      r[colTotalItem] = `=${colIndexToLetter(colTotalDc)}${excelRow}+${colIndexToLetter(colTotalIbt)}${excelRow}`;
    } else {
      r[colTotalIbt] = computed.totalAlokasiIbt;
      r[colTotalItem] = computed.totalItem;
    }

    dateConfig.outDates.forEach((d, idx) => {
      const v = item.out[d];
      r[colOutStart + idx] = v ? v : '';
    });

    if (withFormulas) {
      r[colSisa] = `=${colIndexToLetter(colTotalItem)}${excelRow}-SUM(${colIndexToLetter(colOutStart)}${excelRow}:${colIndexToLetter(colOutEnd)}${excelRow})`;
    } else {
      r[colSisa] = computed.sisa;
    }

    r[colSales] = item.sales !== null ? item.sales : '';

    fisikDates.forEach((d, idx) => {
      const v = item.fisikByDate?.[d];
      if (typeof v === 'number' && Number.isFinite(v)) {
        r[colFisikStart + idx] = v;
      } else if (idx === 0 && !item.fisikByDate && item.fisik !== null) {
        r[colFisikStart + idx] = item.fisik;
      } else {
        r[colFisikStart + idx] = '';
      }
    });

    r[colFisikAkhir] =
      computed.effectiveFisikAkhir !== null ? computed.effectiveFisikAkhir : '';

    if (withFormulas) {
      r[colSoh] = `=${colIndexToLetter(colTotalItem)}${excelRow}-${colIndexToLetter(colSales)}${excelRow}`;
      r[colSelisih] = `=${colIndexToLetter(colFisikAkhir)}${excelRow}-${colIndexToLetter(colSoh)}${excelRow}`;
    } else {
      r[colSoh] = computed.computedSoh;
      r[colSelisih] = computed.selisih;
    }

    return r;
  });

  return [row1, row2, row3, ...dataRows];
}

export interface ParsedWorkbookSheet {
  name: string;
  rows: string[][];
}

export async function readSpreadsheetWorkbook(file: File): Promise<{
  fileName: string;
  sheets: ParsedWorkbookSheet[];
}> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheets: ParsedWorkbookSheet[] = workbook.SheetNames.map((name) => {
    const sheet = workbook.Sheets[name];
    const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      raw: false,
      defval: '',
    });
    const rows = rawRows.map((r) =>
      Array.isArray(r) ? Array.from(r, (c) => String(c ?? '').trim()) : []
    );
    return { name, rows };
  });
  return { fileName: file.name, sheets };
}

/**
 * Sorts stock items alphabetically (A -> Z, natural numeric order) by namaBarang
 * (falling back to barcode/plu) and re-numbers `no` sequentially from 1.
 */
export function sortStockItemsAlphabetically(items: StockItem[]): StockItem[] {
  const sorted = [...items].sort((a, b) => {
    const nameA = (a.namaBarang || '').trim();
    const nameB = (b.namaBarang || '').trim();
    const cmp = nameA.localeCompare(nameB, 'id-ID', { sensitivity: 'base', numeric: true });
    if (cmp !== 0) return cmp;
    const codeA = (a.barcode || a.plu || '').trim();
    const codeB = (b.barcode || b.plu || '').trim();
    return codeA.localeCompare(codeB, 'id-ID', { sensitivity: 'base', numeric: true });
  });
  return sorted.map((it, idx) => ({ ...it, no: idx + 1 }));
}

export function mergeStockItems(
  currentItems: StockItem[],
  currentDateConfig: DateColumnsConfig,
  incomingItems: StockItem[],
  incomingDateConfig: DateColumnsConfig,
  strategy: 'merge' | 'replace',
  simpleQtyMode: 'set' | 'add' = 'set'
): {
  nextItems: StockItem[];
  nextDateConfig: DateColumnsConfig;
  addedCount: number;
  updatedCount: number;
} {
  if (strategy === 'replace') {
    const numbered = sortStockItemsAlphabetically(incomingItems);
    return {
      nextItems: numbered,
      nextDateConfig: incomingDateConfig,
      addedCount: numbered.length,
      updatedCount: 0,
    };
  }

  const nextDateConfig: DateColumnsConfig = {
    ...currentDateConfig,
    dcAwalDate: currentDateConfig.dcAwalDate || incomingDateConfig.dcAwalDate,
    dcTambahanDates: Array.from(
      new Set([...currentDateConfig.dcTambahanDates, ...incomingDateConfig.dcTambahanDates])
    ),
    ibtDates: Array.from(new Set([...currentDateConfig.ibtDates, ...incomingDateConfig.ibtDates])),
    outDates: Array.from(new Set([...currentDateConfig.outDates, ...incomingDateConfig.outDates])),
    fisikDates: Array.from(
      new Set([
        ...getEffectiveFisikDates(currentDateConfig),
        ...getEffectiveFisikDates(incomingDateConfig),
      ])
    ),
  };

  const nextItems: StockItem[] = currentItems.map((item) => ({
    ...item,
    alokasiDcTambahan: { ...item.alokasiDcTambahan },
    alokasiIbt: { ...item.alokasiIbt },
    out: { ...item.out },
    fisikByDate: { ...(item.fisikByDate || {}) },
  }));

  const usedIds = new Set(nextItems.map((it) => it.id));
  let addedCount = 0;
  let updatedCount = 0;
  const nowIso = new Date().toISOString();

  for (const incoming of incomingItems) {
    let idx = -1;
    const incomingCode = incoming.barcode || incoming.plu;
    if (incoming.barcode) {
      idx = nextItems.findIndex(
        (i) => (i.barcode && i.barcode === incoming.barcode) || (i.plu && i.plu === incoming.barcode)
      );
    }
    if (idx < 0 && incoming.plu) {
      idx = nextItems.findIndex(
        (i) => (i.plu && i.plu === incoming.plu) || (i.barcode && i.barcode === incoming.plu)
      );
    }
    if (idx < 0 && incoming.namaBarang) {
      const targetName = incoming.namaBarang.trim().toUpperCase();
      idx = nextItems.findIndex((i) => i.namaBarang.trim().toUpperCase() === targetName);
    }

    if (idx < 0) {
      const cleanCode = (incomingCode || '')
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 80);
      const baseId = cleanCode ? `sku-${cleanCode}` : `sku-${Date.now()}-${nextItems.length + 1}`;
      let safeNewId = baseId;
      let suffix = 2;
      while (usedIds.has(safeNewId)) {
        safeNewId = `${baseId}-${suffix}`;
        suffix += 1;
      }
      usedIds.add(safeNewId);
      nextItems.push({
        ...incoming,
        id: safeNewId,
        no: nextItems.length + 1,
        barcode: (incoming.barcode || '').slice(0, 80),
        plu: (incoming.plu || '').slice(0, 80),
        namaBarang: (incoming.namaBarang || 'ITEM').slice(0, 240),
        updatedAt: nowIso,
      });
      addedCount += 1;
    } else {
      const existing = nextItems[idx];
      if (!existing.barcode && incoming.barcode) existing.barcode = incoming.barcode;
      if (!existing.plu && incoming.plu) existing.plu = incoming.plu;
      if (incoming.alokasiDcAwal > 0) {
        existing.alokasiDcAwal =
          simpleQtyMode === 'add'
            ? existing.alokasiDcAwal + incoming.alokasiDcAwal
            : incoming.alokasiDcAwal;
      }
      for (const [d, v] of Object.entries(incoming.alokasiDcTambahan)) {
        if (v) {
          existing.alokasiDcTambahan[d] =
            simpleQtyMode === 'add' ? (existing.alokasiDcTambahan[d] || 0) + v : v;
        }
      }
      for (const [d, v] of Object.entries(incoming.alokasiIbt)) {
        if (v) {
          existing.alokasiIbt[d] =
            simpleQtyMode === 'add' ? (existing.alokasiIbt[d] || 0) + v : v;
        }
      }
      for (const [d, v] of Object.entries(incoming.out)) {
        if (v) existing.out[d] = (existing.out[d] || 0) + v;
      }
      if (incoming.sales !== null) existing.sales = incoming.sales;
      if (incoming.fisik !== null) existing.fisik = incoming.fisik;
      if (incoming.fisikByDate) {
        existing.fisikByDate = { ...(existing.fisikByDate || {}), ...incoming.fisikByDate };
      }
      if (incoming.fisikAkhir !== undefined && incoming.fisikAkhir !== null) {
        existing.fisikAkhir = incoming.fisikAkhir;
      }
      if (incoming.soh !== null) existing.soh = incoming.soh;
      existing.updatedAt = nowIso;
      updatedCount += 1;
    }
  }

  const sortedItems = sortStockItemsAlphabetically(nextItems);

  return { nextItems: sortedItems, nextDateConfig, addedCount, updatedCount };
}

/**
 * Parses pasted 3-column text lines (Kode Barang, Nama Barang, QTY) separated by comma, semicolon, tab, or pipe.
 */
export function parseSimpleTextLines(rawText: string): StockItem[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) return [];

  const rows: string[][] = lines.map((line) => {
    if (line.includes('\t')) return line.split('\t').map((c) => c.trim());
    if (line.includes(';')) return line.split(';').map((c) => c.trim());
    if (line.includes('|')) return line.split('|').map((c) => c.trim());
    return line.split(',').map((c) => c.trim());
  });

  return parseTemplateMatrix(rows).items;
}

export async function parseUploadedSpreadsheetFile(file: File): Promise<{
  items: StockItem[];
  dateConfig: DateColumnsConfig;
}> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: false,
    defval: '',
  });
  return parseTemplateMatrix(rows);
}

export async function loadBundledTemplateFile(): Promise<{
  items: StockItem[];
  dateConfig: DateColumnsConfig;
}> {
  const res = await fetch('/assets/aistudio/TEMPLATE_KARTU_STOCK_b4dfed38');
  if (!res.ok) {
    return {
      items: INITIAL_TEMPLATE_ITEMS,
      dateConfig: DEFAULT_DATE_CONFIG,
    };
  }
  const csvText = await res.text();
  const workbook = XLSX.read(csvText, { type: 'string' });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: false,
    defval: '',
  });
  const parsed = parseTemplateMatrix(rows);
  if (parsed.items.length === 0) {
    return {
      items: INITIAL_TEMPLATE_ITEMS,
      dateConfig: DEFAULT_DATE_CONFIG,
    };
  }
  return parsed;
}

export function exportStockToExcel(items: StockItem[], dateConfig: DateColumnsConfig) {
  const matrix = buildTemplateMatrix(items, dateConfig, false);
  const ws = XLSX.utils.aoa_to_sheet(matrix);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Kartu Stock');
  XLSX.writeFile(wb, `KARTU_STOCK_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportStockToCsv(items: StockItem[], dateConfig: DateColumnsConfig) {
  const matrix = buildTemplateMatrix(items, dateConfig, false);
  const ws = XLSX.utils.aoa_to_sheet(matrix);
  const csv = XLSX.utils.sheet_to_csv(ws);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `KARTU_STOCK_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function buildSimpleMatrix(items: StockItem[], dateConfig: DateColumnsConfig): (string | number)[][] {
  const header: (string | number)[] = ['BARCODE', 'PLU', 'NAMA BARANG', 'QTY'];
  if (items.length === 0) {
    return [
      header,
      ['8801108000341', '3118003', 'AVEENO BABY 2IN1 FOAM WASH & SHP 400ML', 10],
      ['8801108000342', '3118004', 'AVEENO BABY DAILY MOISTURE LOTION 227G', 15],
    ];
  }
  const rows = items.map((it) => {
    const computed = computeStockItem(it, dateConfig);
    return [it.barcode, it.plu, it.namaBarang, computed.sisa];
  });
  return [header, ...rows];
}

export function exportSimpleTemplateCsv(items: StockItem[], dateConfig: DateColumnsConfig) {
  const matrix = buildSimpleMatrix(items, dateConfig);
  const ws = XLSX.utils.aoa_to_sheet(matrix);
  const csv = XLSX.utils.sheet_to_csv(ws);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `TEMPLATE_RINGKAS_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportSimpleTemplateExcel(items: StockItem[], dateConfig: DateColumnsConfig) {
  const matrix = buildSimpleMatrix(items, dateConfig);
  const ws = XLSX.utils.aoa_to_sheet(matrix);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Input Ringkas');
  XLSX.writeFile(wb, `TEMPLATE_RINGKAS_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export interface ParsedBulkSaleRow {
  id: string;
  barcode: string;
  plu: string;
  namaBarang: string;
  dateSlot: string;
  qty: number;
  matchedItemId: string | null;
  matchedName: string | null;
  selected: boolean;
}

/**
 * Normalizes various date strings ('YYYY-MM-DD', 'DD/MM/YYYY', 'DD/MM/YY', 'Hari 1 · 01/07/25')
 * into canonical 'DD/MM/YY' slot format. Returns null if not a recognizable date.
 */
export function extractDateSlotFromText(raw: string): string | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;

  // Match 'YYYY-MM-DD' or 'YYYY/MM/DD'
  const isoMatch = /(\d{4})[/-](\d{1,2})[/-](\d{1,2})/.exec(cleaned);
  if (isoMatch) {
    const yy = isoMatch[1].slice(-2);
    const mm = isoMatch[2].padStart(2, '0');
    const dd = isoMatch[3].padStart(2, '0');
    return `${dd}/${mm}/${yy}`;
  }

  // Match 'DD/MM/YY', 'DD/MM/YYYY', 'DD-MM-YY', 'DD-MM-YYYY' (also works inside 'Hari 1 · 01/07/25')
  const dmyMatch = /(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/.exec(cleaned);
  if (dmyMatch) {
    const dd = dmyMatch[1].padStart(2, '0');
    const mm = dmyMatch[2].padStart(2, '0');
    const yy = dmyMatch[3].length === 4 ? dmyMatch[3].slice(-2) : dmyMatch[3].padStart(2, '0');
    return `${dd}/${mm}/${yy}`;
  }

  return null;
}

function matchStockItem(
  items: StockItem[],
  barcode: string,
  plu: string,
  namaBarang: string
): StockItem | undefined {
  const b = barcode.trim();
  const p = plu.trim();
  const n = namaBarang.trim().toUpperCase();

  if (b) {
    const exactB = items.find((i) => (i.barcode && i.barcode === b) || (i.plu && i.plu === b));
    if (exactB) return exactB;
  }
  if (p) {
    const exactP = items.find((i) => (i.plu && i.plu === p) || (i.barcode && i.barcode === p));
    if (exactP) return exactP;
  }
  if (n) {
    const exactN = items.find((i) => i.namaBarang.trim().toUpperCase() === n);
    if (exactN) return exactN;
  }
  return undefined;
}

function buildSalesTemplateMatrix(
  items: StockItem[],
  dateConfig: DateColumnsConfig,
  mode: 'list' | 'by-date'
): (string | number)[][] {
  const defaultDate = dateConfig.outDates[0] || formatIsoToSlot(new Date().toISOString().slice(0, 10));
  const sampleItems =
    items.length > 0
      ? items
      : [
          {
            barcode: '8801108000341',
            plu: '3118003',
            namaBarang: 'AVEENO BABY 2IN1 FOAM WASH & SHP 400ML',
          },
          {
            barcode: '8801108000342',
            plu: '3118004',
            namaBarang: 'AVEENO BABY DAILY MOISTURE LOTION 227G',
          },
        ];

  if (mode === 'by-date') {
    const dates = dateConfig.outDates.length > 0 ? dateConfig.outDates : [defaultDate];
    const header: (string | number)[] = ['BARCODE', 'PLU', 'NAMA BARANG', ...dates];
    const rows = sampleItems.map((it) => [
      it.barcode,
      it.plu,
      it.namaBarang,
      ...dates.map(() => 0),
    ]);
    return [header, ...rows];
  }

  const header: (string | number)[] = ['BARCODE', 'PLU', 'NAMA BARANG', 'TANGGAL', 'QTY'];
  const rows = sampleItems.map((it) => [it.barcode, it.plu, it.namaBarang, defaultDate, 0]);
  return [header, ...rows];
}

export function exportSalesTemplateExcel(
  items: StockItem[],
  dateConfig: DateColumnsConfig,
  mode: 'list' | 'by-date'
) {
  const matrix = buildSalesTemplateMatrix(items, dateConfig, mode);
  const ws = XLSX.utils.aoa_to_sheet(matrix);
  const wb = XLSX.utils.book_new();
  const sheetName = mode === 'by-date' ? 'Penjualan Per Tanggal' : 'Template Penjualan';
  const filePrefix = mode === 'by-date' ? 'TEMPLATE_PENJUALAN_TANGGAL' : 'TEMPLATE_PENJUALAN';
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  XLSX.writeFile(wb, `${filePrefix}_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportSalesTemplateCsv(
  items: StockItem[],
  dateConfig: DateColumnsConfig,
  mode: 'list' | 'by-date'
) {
  const matrix = buildSalesTemplateMatrix(items, dateConfig, mode);
  const ws = XLSX.utils.aoa_to_sheet(matrix);
  const csv = XLSX.utils.sheet_to_csv(ws);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const filePrefix = mode === 'by-date' ? 'TEMPLATE_PENJUALAN_TANGGAL' : 'TEMPLATE_PENJUALAN';
  a.href = url;
  a.download = `${filePrefix}_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Parses a 2D spreadsheet matrix or pasted lines into bulk sales rows.
 * Supports:
 * 1) Per-date matrix: [BARCODE, PLU, NAMA BARANG, 01/07/25, 02/07/25, ...]
 * 2) Tabular list with header: [BARCODE, PLU, NAMA BARANG, (TANGGAL), QTY]
 * 3) Headerless quick paste: 2, 3, 4, or 5 columns
 */
export function parseBulkSalesMatrix(
  rawRows: unknown[][],
  items: StockItem[],
  defaultDateSlot: string
): {
  entries: ParsedBulkSaleRow[];
  detectedFormat: 'by-date' | 'list';
  skippedZeroCount: number;
} {
  const matrix = rawRows
    .map((r) => (Array.isArray(r) ? Array.from(r, (c) => String(c ?? '').trim()) : []))
    .filter((r) => r.some((c) => c.length > 0));

  if (matrix.length === 0) {
    return { entries: [], detectedFormat: 'list', skippedZeroCount: 0 };
  }

  const CODE_ALIASES = ['KODE BARANG', 'KD BARANG', 'KODE', 'SKU', 'BARCODE', 'PLU'];
  const NAME_ALIASES = ['NAMA BARANG', 'NAMA PRODUK', 'NAMA ITEM', 'NAMA', 'BARANG', 'PRODUK', 'ITEM'];
  const QTY_ALIASES = ['QTY', 'QTY TERJUAL', 'TERJUAL', 'SALES', 'PENJUALAN', 'JUMLAH', 'JML', 'PCS', 'UNIT'];
  const DATE_ALIASES = ['TANGGAL', 'TGL', 'DATE', 'TANGGAL PENJUALAN', 'TANGGAL EVENT', 'HARI'];

  const foundHeaderIdx = matrix.findIndex((row) => {
    const uppers = row.map((c) => c.toUpperCase());
    const hasIdentity = uppers.some(
      (u) => matchesHeaderAlias(u, CODE_ALIASES) || matchesHeaderAlias(u, NAME_ALIASES)
    );
    const hasQtyOrDate = uppers.some(
      (u) =>
        matchesHeaderAlias(u, QTY_ALIASES) ||
        matchesHeaderAlias(u, DATE_ALIASES) ||
        extractDateSlotFromText(u) !== null
    );
    return hasIdentity && hasQtyOrDate;
  });

  const hasHeader = foundHeaderIdx >= 0;
  const headerRow = hasHeader ? matrix[foundHeaderIdx] : [];
  const headerUpper = headerRow.map((c) => c.toUpperCase());

  // Check if header contains explicit date columns (Per-Date Matrix template)
  const dateColumnIndices: Array<{ col: number; slot: string }> = [];
  if (hasHeader) {
    headerRow.forEach((cell, colIdx) => {
      const upper = cell.toUpperCase();
      if (upper.includes('TOTAL')) return;
      const slot = extractDateSlotFromText(cell);
      if (slot) {
        dateColumnIndices.push({ col: colIdx, slot });
      }
    });
  }

  const idxBarcode = hasHeader ? headerUpper.findIndex((h) => h.includes('BARCODE')) : -1;
  const idxPlu = hasHeader ? headerUpper.findIndex((h) => h === 'PLU') : -1;
  const idxCode = hasHeader
    ? headerUpper.findIndex(
        (h) => h === 'KODE BARANG' || h === 'KD BARANG' || h === 'KODE' || h === 'SKU'
      )
    : -1;
  const idxNama = hasHeader ? headerUpper.findIndex((h) => matchesHeaderAlias(h, NAME_ALIASES)) : -1;
  const idxDate = hasHeader
    ? headerUpper.findIndex((h) => matchesHeaderAlias(h, DATE_ALIASES) && !extractDateSlotFromText(h))
    : -1;
  const idxQty = hasHeader
    ? headerUpper.findIndex((h) => matchesHeaderAlias(h, QTY_ALIASES) && !h.includes('TOTAL TERJUAL'))
    : -1;

  const entries: ParsedBulkSaleRow[] = [];
  let skippedZeroCount = 0;
  const stamp = Date.now();

  // Mode 1: Matrix by Date
  if (dateColumnIndices.length > 0) {
    for (let r = foundHeaderIdx + 1; r < matrix.length; r++) {
      const row = matrix[r];
      const joinedUpper = row.join(' ').toUpperCase();
      if (joinedUpper.includes('TOTAL PENJUALAN')) continue;

      let barcode = idxBarcode >= 0 ? row[idxBarcode] || '' : '';
      let plu = idxPlu >= 0 ? row[idxPlu] || '' : '';
      if (!barcode && !plu && idxCode >= 0) {
        const split = splitItemCode(row[idxCode] || '');
        barcode = split.barcode;
        plu = split.plu;
      }
      const namaBarang = idxNama >= 0 ? row[idxNama] || '' : '';
      if (!barcode && !plu && !namaBarang) continue;

      const matched = matchStockItem(items, barcode, plu, namaBarang);

      for (const dc of dateColumnIndices) {
        const qty = Math.max(0, Math.round(toNumberOrZero(row[dc.col])));
        if (qty <= 0) {
          skippedZeroCount += 1;
          continue;
        }
        entries.push({
          id: `bsale-${stamp}-${r}-${dc.col}`,
          barcode: matched?.barcode || barcode,
          plu: matched?.plu || plu,
          namaBarang: matched?.namaBarang || namaBarang.toUpperCase() || `ITEM ${entries.length + 1}`,
          dateSlot: dc.slot,
          qty,
          matchedItemId: matched?.id || null,
          matchedName: matched?.namaBarang || null,
          selected: true,
        });
      }
    }
    return { entries, detectedFormat: 'by-date', skippedZeroCount };
  }

  // Mode 2: Tabular List or Headerless Copy-Paste
  const startRow = hasHeader ? foundHeaderIdx + 1 : 0;
  for (let r = startRow; r < matrix.length; r++) {
    const row = matrix[r];
    if (!row || row.every((c) => !c)) continue;
    const joinedUpper = row.join(' ').toUpperCase();
    if (joinedUpper.includes('TOTAL PENJUALAN')) continue;

    let barcode = '';
    let plu = '';
    let namaBarang = '';
    let dateSlot = defaultDateSlot;
    let qty = 0;

    if (hasHeader) {
      if (idxBarcode >= 0) barcode = row[idxBarcode] || '';
      if (idxPlu >= 0) plu = row[idxPlu] || '';
      if (!barcode && !plu && idxCode >= 0) {
        const split = splitItemCode(row[idxCode] || '');
        barcode = split.barcode;
        plu = split.plu;
      }
      if (idxNama >= 0) namaBarang = row[idxNama] || '';
      if (idxDate >= 0 && row[idxDate]) {
        const parsedDate = extractDateSlotFromText(row[idxDate]);
        if (parsedDate) dateSlot = parsedDate;
      }
      qty = idxQty >= 0 ? Math.max(0, Math.round(toNumberOrZero(row[idxQty]))) : 0;
    } else {
      const cols = row.filter((c) => c.length > 0);
      if (cols.length >= 5 && isNumericCell(row[4] || '')) {
        barcode = row[0] || '';
        plu = row[1] || '';
        namaBarang = row[2] || '';
        dateSlot = extractDateSlotFromText(row[3] || '') || defaultDateSlot;
        qty = Math.max(0, Math.round(toNumberOrZero(row[4])));
      } else if (cols.length === 4 && isNumericCell(row[3] || '')) {
        const maybeDate = extractDateSlotFromText(row[2] || '');
        if (maybeDate) {
          const split = splitItemCode(row[0] || '');
          barcode = split.barcode;
          plu = split.plu;
          namaBarang = row[1] || '';
          dateSlot = maybeDate;
        } else {
          barcode = row[0] || '';
          plu = row[1] || '';
          namaBarang = row[2] || '';
        }
        qty = Math.max(0, Math.round(toNumberOrZero(row[3])));
      } else if (cols.length === 3 && isNumericCell(row[2] || '')) {
        const maybeDate = extractDateSlotFromText(row[1] || '');
        const split = splitItemCode(row[0] || '');
        barcode = split.barcode;
        plu = split.plu;
        if (maybeDate) {
          dateSlot = maybeDate;
        } else {
          namaBarang = row[1] || '';
        }
        qty = Math.max(0, Math.round(toNumberOrZero(row[2])));
      } else if (cols.length === 2 && isNumericCell(row[1] || '')) {
        const first = row[0] || '';
        const matchedFirst = matchStockItem(items, first, first, first);
        if (matchedFirst) {
          barcode = matchedFirst.barcode;
          plu = matchedFirst.plu;
          namaBarang = matchedFirst.namaBarang;
        } else if (/^\d+$/.test(first)) {
          const split = splitItemCode(first);
          barcode = split.barcode;
          plu = split.plu;
        } else {
          namaBarang = first;
        }
        qty = Math.max(0, Math.round(toNumberOrZero(row[1])));
      } else {
        continue;
      }
    }

    if (!barcode && !plu && !namaBarang) continue;
    if (qty <= 0) {
      skippedZeroCount += 1;
      continue;
    }

    const matched = matchStockItem(items, barcode, plu, namaBarang);
    entries.push({
      id: `bsale-${stamp}-${r}`,
      barcode: matched?.barcode || barcode,
      plu: matched?.plu || plu,
      namaBarang: matched?.namaBarang || namaBarang.toUpperCase() || `ITEM ${entries.length + 1}`,
      dateSlot,
      qty,
      matchedItemId: matched?.id || null,
      matchedName: matched?.namaBarang || null,
      selected: true,
    });
  }

  return { entries, detectedFormat: 'list', skippedZeroCount };
}

export async function parseBulkSalesFile(
  file: File,
  items: StockItem[],
  defaultDateSlot: string
): Promise<{
  entries: ParsedBulkSaleRow[];
  detectedFormat: 'by-date' | 'list';
  skippedZeroCount: number;
  sheetName: string;
}> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: false,
    defval: '',
  });
  const parsed = parseBulkSalesMatrix(rows, items, defaultDateSlot);
  return { ...parsed, sheetName };
}

export function parseBulkSalesText(
  rawText: string,
  items: StockItem[],
  defaultDateSlot: string
): {
  entries: ParsedBulkSaleRow[];
  detectedFormat: 'by-date' | 'list';
  skippedZeroCount: number;
} {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) {
    return { entries: [], detectedFormat: 'list', skippedZeroCount: 0 };
  }
  const rows: string[][] = lines.map((line) => {
    if (line.includes('\t')) return line.split('\t').map((c) => c.trim());
    if (line.includes(';')) return line.split(';').map((c) => c.trim());
    if (line.includes('|')) return line.split('|').map((c) => c.trim());
    return line.split(',').map((c) => c.trim());
  });
  return parseBulkSalesMatrix(rows, items, defaultDateSlot);
}

export function applyAiEntriesToStock(
  currentItems: StockItem[],
  currentDateConfig: DateColumnsConfig,
  entries: AiParsedEntry[]
): {
  nextItems: StockItem[];
  nextDateConfig: DateColumnsConfig;
  newOutbounds: OutboundRecord[];
} {
  const nextDateConfig: DateColumnsConfig = {
    ...currentDateConfig,
    dcAwalDate: currentDateConfig.dcAwalDate,
    dcTambahanDates: [...currentDateConfig.dcTambahanDates],
    ibtDates: [...currentDateConfig.ibtDates],
    outDates: [...currentDateConfig.outDates],
    fisikDates: [...getEffectiveFisikDates(currentDateConfig)],
  };

  const nextItems: StockItem[] = currentItems.map((item) => ({
    ...item,
    alokasiDcTambahan: { ...item.alokasiDcTambahan },
    alokasiIbt: { ...item.alokasiIbt },
    out: { ...item.out },
    fisikByDate: { ...(item.fisikByDate || {}) },
  }));

  const newOutbounds: OutboundRecord[] = [];
  const nowIso = new Date().toISOString();

  for (const entry of entries) {
    if (!entry.selected) continue;

    let targetIndex = -1;
    if (entry.matchedItemId) {
      targetIndex = nextItems.findIndex((i) => i.id === entry.matchedItemId);
    }
    if (targetIndex < 0 && entry.barcode) {
      targetIndex = nextItems.findIndex((i) => i.barcode && i.barcode === entry.barcode);
    }
    if (targetIndex < 0 && entry.plu) {
      targetIndex = nextItems.findIndex((i) => i.plu && i.plu === entry.plu);
    }
    if (targetIndex < 0 && !entry.isNewItem && entry.namaBarang) {
      const normalized = entry.namaBarang.trim().toUpperCase();
      targetIndex = nextItems.findIndex((i) => i.namaBarang.trim().toUpperCase() === normalized);
    }

    if (targetIndex < 0) {
      const created: StockItem = {
        id: `sku-${entry.plu || entry.barcode || Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        no: nextItems.length + 1,
        barcode: entry.barcode.trim(),
        plu: entry.plu.trim(),
        namaBarang: entry.namaBarang.trim().toUpperCase(),
        alokasiDcAwal: 0,
        alokasiDcTambahan: {},
        alokasiIbt: {},
        out: {},
        sales: null,
        fisik: null,
        soh: null,
        updatedAt: nowIso,
      };
      nextItems.push(created);
      targetIndex = nextItems.length - 1;
    }

    const item = nextItems[targetIndex];
    const qty = Math.max(0, Math.round(Number(entry.qty) || 0));
    item.updatedAt = nowIso;

    switch (entry.actionType) {
      case 'DC_AWAL': {
        item.alokasiDcAwal = entry.modeValue === 'ADD' ? item.alokasiDcAwal + qty : qty;
        break;
      }
      case 'DC_TAMBAHAN': {
        const slot = entry.dateSlot.trim() || nextDateConfig.dcTambahanDates[0] || '30/06/26';
        if (!nextDateConfig.dcTambahanDates.includes(slot)) {
          nextDateConfig.dcTambahanDates.push(slot);
        }
        const prev = item.alokasiDcTambahan[slot] || 0;
        item.alokasiDcTambahan[slot] = entry.modeValue === 'ADD' ? prev + qty : qty;
        break;
      }
      case 'IBT': {
        const slot = entry.dateSlot.trim() || nextDateConfig.ibtDates[0] || '28/06/26';
        if (!nextDateConfig.ibtDates.includes(slot)) {
          nextDateConfig.ibtDates.push(slot);
        }
        const prev = item.alokasiIbt[slot] || 0;
        item.alokasiIbt[slot] = entry.modeValue === 'ADD' ? prev + qty : qty;
        break;
      }
      case 'OUT': {
        const slot = entry.dateSlot.trim() || nextDateConfig.outDates[0] || '01/07/25';
        if (!nextDateConfig.outDates.includes(slot)) {
          nextDateConfig.outDates.push(slot);
        }
        const prev = item.out[slot] || 0;
        item.out[slot] = entry.modeValue === 'ADD' ? prev + qty : qty;
        if (qty > 0) {
          newOutbounds.push({
            id: `out-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            referenceNo: `OUT-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`,
            createdAt: nowIso,
            dateSlot: slot,
            itemId: item.id,
            barcode: item.barcode,
            plu: item.plu,
            namaBarang: item.namaBarang,
            qty,
            recipient: entry.note || 'Input Otomatis AI',
            notes: entry.note || 'Diekstrak otomatis dari data mentah via AI',
          });
        }
        break;
      }
      case 'SALES': {
        const prev = item.sales ?? 0;
        item.sales = entry.modeValue === 'ADD' ? prev + qty : qty;
        break;
      }
      case 'FISIK': {
        const fisikDates = nextDateConfig.fisikDates || getEffectiveFisikDates(nextDateConfig);
        const slot = entry.dateSlot.trim() || fisikDates[0] || '01/07/25';
        if (!fisikDates.includes(slot)) {
          fisikDates.push(slot);
        }
        nextDateConfig.fisikDates = fisikDates;
        item.fisikByDate = { ...(item.fisikByDate || {}), [slot]: qty };
        item.fisik = qty;
        break;
      }
      case 'SOH': {
        item.soh = qty;
        break;
      }
    }
  }

  const sortedItems = sortStockItemsAlphabetically(nextItems);

  return { nextItems: sortedItems, nextDateConfig, newOutbounds };
}
