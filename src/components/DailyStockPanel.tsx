import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  ClipboardCheck,
  PackageCheck,
  Search,
  ScanBarcode,
  Camera,
  CameraOff,
  CheckCircle2,
  AlertTriangle,
  Download,
  Trash2,
  History,
  RotateCcw,
  Calendar,
  Check,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Undo2,
  ArrowDownToLine,
  X,
} from 'lucide-react';
import type {
  ComputedStockItem,
  DailyOpnameLine,
  DailyOpnameSession,
} from '../types/stock';
import { formatIsoToSlot } from '../utils/stockEngine';
import { InputReviewModal, type ReviewPayload } from './InputReviewModal';

interface DailyStockPanelProps {
  mode?: 'daily' | 'final';
  computedItems: ComputedStockItem[];
  sessions: DailyOpnameSession[];
  sohEnabled?: boolean;
  onSaveSession: (session: DailyOpnameSession, syncToDashboard: boolean) => void;
  onDeleteSession: (sessionId: string) => void;
  onResyncSession: (sessionId: string) => void;
  onNavigateToDashboard: () => void;
}

type CountFilter = 'all' | 'counted' | 'uncounted' | 'variance';

const DAILY_SHIFT_OPTIONS = ['Pagi / Buka', 'Siang', 'Malam / Tutup'] as const;
const FINAL_SHIFT_OPTIONS = ['Penutupan Event', 'Audit Akhir', 'Verifikasi Ulang'] as const;

const BARCODE_FORMATS: Html5QrcodeSupportedFormats[] = [
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.QR_CODE,
];

function sanitizeScannedCode(raw: string): string {
  return raw
    .replace(/[\r\n\t\u0000-\u001F\u007F]/g, '')
    .trim();
}

function normalizeAlnum(value: string): string {
  return value.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
}

function stripLeadingZeros(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (!digits) return '';
  return digits.replace(/^0+/, '') || '0';
}

function matchItemByCode(
  items: ComputedStockItem[],
  rawCode: string
): { item: ComputedStockItem | null; ambiguousCount: number } {
  const cleaned = sanitizeScannedCode(rawCode);
  if (!cleaned) return { item: null, ambiguousCount: 0 };

  const lower = cleaned.toLowerCase();
  const alnum = normalizeAlnum(cleaned);
  const digitsNoZero = stripLeadingZeros(cleaned);
  const isPureNumeric = /^\d+$/.test(cleaned.replace(/[\s-]/g, ''));

  // 1. Exact barcode or PLU match
  const exactCode = items.find(
    (it) =>
      (it.barcode && sanitizeScannedCode(it.barcode).toLowerCase() === lower) ||
      (it.plu && sanitizeScannedCode(it.plu).toLowerCase() === lower)
  );
  if (exactCode) return { item: exactCode, ambiguousCount: 0 };

  // 2. Normalized alphanumeric match (ignoring spaces/hyphens)
  if (alnum.length >= 3) {
    const alnumMatch = items.find(
      (it) =>
        (it.barcode && normalizeAlnum(it.barcode) === alnum) ||
        (it.plu && normalizeAlnum(it.plu) === alnum)
    );
    if (alnumMatch) return { item: alnumMatch, ambiguousCount: 0 };
  }

  // 3. Leading-zero tolerant numeric match (e.g. Excel stripped leading 0 on EAN-13/PLU)
  if (isPureNumeric && digitsNoZero.length >= 4) {
    const numericMatches = items.filter((it) => {
      const bDigits = it.barcode ? stripLeadingZeros(it.barcode) : '';
      const pDigits = it.plu ? stripLeadingZeros(it.plu) : '';
      return (
        (bDigits && bDigits === digitsNoZero) ||
        (pDigits && pDigits === digitsNoZero)
      );
    });
    if (numericMatches.length === 1) {
      return { item: numericMatches[0], ambiguousCount: 0 };
    }
    if (numericMatches.length > 1) {
      return { item: null, ambiguousCount: numericMatches.length };
    }
  }

  // 4. Exact item name match
  const exactName = items.find(
    (it) => it.namaBarang.trim().toLowerCase() === lower
  );
  if (exactName) return { item: exactName, ambiguousCount: 0 };

  // 5. Unique partial match fallback (barcode, PLU, or name)
  if (lower.length >= 3) {
    const partials = items.filter((it) => {
      const hay = `${it.barcode} ${it.plu} ${it.namaBarang}`.toLowerCase();
      return hay.includes(lower);
    });
    if (partials.length === 1) {
      return { item: partials[0], ambiguousCount: 0 };
    }
    if (partials.length > 1) {
      return { item: null, ambiguousCount: partials.length };
    }
  }

  return { item: null, ambiguousCount: 0 };
}

export const DailyStockPanel: React.FC<DailyStockPanelProps> = ({
  mode = 'daily',
  computedItems,
  sessions,
  sohEnabled = false,
  onSaveSession,
  onDeleteSession,
  onResyncSession,
  onNavigateToDashboard,
}) => {
  const isFinalMode = mode === 'final';
  const shiftOptions = isFinalMode ? FINAL_SHIFT_OPTIONS : DAILY_SHIFT_OPTIONS;
  const todayIso = new Date().toISOString().slice(0, 10);

  const [activeSubTab, setActiveSubTab] = useState<'count' | 'history'>('count');
  const [opnameDate, setOpnameDate] = useState(todayIso);
  const [shiftLabel, setShiftLabel] = useState<string>(
    isFinalMode ? FINAL_SHIFT_OPTIONS[0] : DAILY_SHIFT_OPTIONS[2]
  );
  const [countedBy, setCountedBy] = useState('');
  const [sessionNotes, setSessionNotes] = useState('');
  const [syncToDashboard, setSyncToDashboard] = useState(true);

  // Per-item draft physical count, custom SOH baseline, and variance note
  const [fisikMap, setFisikMap] = useState<Record<string, string>>({});
  const [sohOverrideMap, setSohOverrideMap] = useState<Record<string, string>>({});
  const [noteMap, setNoteMap] = useState<Record<string, string>>({});

  // Quick barcode/PLU scan input + camera scanner state
  const [scanInput, setScanInput] = useState('');
  const [scanIncrementMode, setScanIncrementMode] = useState<'increment' | 'focus'>('increment');
  const [scanStepQtyInput, setScanStepQtyInput] = useState<string>('1');
  const scanStepQty = Math.max(1, Math.min(9999, Math.round(Number(scanStepQtyInput) || 1)));
  const [lastHighlightedId, setLastHighlightedId] = useState<string | null>(null);
  const [lastScanUndo, setLastScanUndo] = useState<{
    itemId: string;
    prevRaw: string | undefined;
    namaBarang: string;
  } | null>(null);
  const [scanFeedback, setScanFeedback] = useState<{
    type: 'ok' | 'err';
    message: string;
  } | null>(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Filtering & search
  const [searchQuery, setSearchQuery] = useState('');
  const [countFilter, setCountFilter] = useState<CountFilter>('all');

  // History view state
  const [historySearch, setHistorySearch] = useState('');
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);

  // Notifications & review modal
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reviewPayload, setReviewPayload] = useState<ReviewPayload | null>(null);

  // Refs for stable access, scrolling, focusing, and camera lifecycle
  const scanInputRef = useRef<HTMLInputElement | null>(null);
  const fisikInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const rowRefs = useRef<Record<string, HTMLTableRowElement | null>>({});
  const fisikMapRef = useRef<Record<string, string>>(fisikMap);
  fisikMapRef.current = fisikMap;

  const cameraScannerRef = useRef<Html5Qrcode | null>(null);
  const lastCameraScanRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });
  const scannerRegionId = isFinalMode
    ? 'final-stock-barcode-camera'
    : 'daily-stock-barcode-camera';

  // Reset variance filter automatically if SOH & Selisih is toggled OFF
  useEffect(() => {
    if (!sohEnabled && countFilter === 'variance') {
      setCountFilter('all');
    }
  }, [sohEnabled, countFilter]);

  const getSohValue = useCallback(
    (item: ComputedStockItem): number => {
      const overrideRaw = sohOverrideMap[item.id];
      if (overrideRaw !== undefined && overrideRaw.trim() !== '') {
        return Math.max(0, Math.round(Number(overrideRaw) || 0));
      }
      return item.computedSoh;
    },
    [sohOverrideMap]
  );

  const getFisikValue = useCallback(
    (itemId: string): number | null => {
      const raw = fisikMap[itemId];
      if (raw === undefined || raw.trim() === '') return null;
      const num = Number(raw);
      if (!Number.isFinite(num)) return null;
      return Math.max(0, Math.round(num));
    },
    [fisikMap]
  );

  // Summary statistics for current opname draft
  const summary = useMemo(() => {
    let counted = 0;
    let matched = 0;
    let variance = 0;
    let shortage = 0;
    let surplus = 0;

    for (const item of computedItems) {
      const fisik = getFisikValue(item.id);
      if (fisik === null) continue;
      counted += 1;
      const soh = getSohValue(item);
      const diff = fisik - soh;
      if (diff === 0) {
        matched += 1;
      } else {
        variance += 1;
        if (diff < 0) shortage += Math.abs(diff);
        if (diff > 0) surplus += diff;
      }
    }

    return {
      totalSku: computedItems.length,
      counted,
      matched,
      variance,
      shortage,
      surplus,
      netVariance: surplus - shortage,
    };
  }, [computedItems, getFisikValue, getSohValue]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return computedItems.filter((item) => {
      if (q) {
        const hay = `${item.barcode} ${item.plu} ${item.namaBarang}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      const fisik = getFisikValue(item.id);
      if (countFilter === 'counted' && fisik === null) return false;
      if (countFilter === 'uncounted' && fisik !== null) return false;
      if (sohEnabled && countFilter === 'variance') {
        if (fisik === null) return false;
        const soh = getSohValue(item);
        if (fisik - soh === 0) return false;
      }
      return true;
    });
  }, [computedItems, searchQuery, countFilter, getFisikValue, getSohValue, sohEnabled]);

  const processScannedCode = useCallback(
    (rawCode: string, source: 'keyboard' | 'camera' = 'keyboard') => {
      const code = sanitizeScannedCode(rawCode);
      if (!code) return;

      const { item: matched, ambiguousCount } = matchItemByCode(computedItems, code);

      if (!matched) {
        if (ambiguousCount > 1) {
          setSearchQuery(code);
          setCountFilter('all');
          setLastScanUndo(null);
          setScanFeedback({
            type: 'err',
            message: `Kode "${code}" cocok dengan ${ambiguousCount} barang. Daftar difilter agar Anda dapat memilih baris yang tepat.`,
          });
        } else {
          setLastScanUndo(null);
          setScanFeedback({
            type: 'err',
            message: `Kode "${code}" tidak ditemukan di daftar barang Dashboard.`,
          });
        }
        if (source === 'keyboard') {
          setTimeout(() => {
            scanInputRef.current?.focus();
            scanInputRef.current?.select();
          }, 20);
        }
        return;
      }

      // Compute next count cleanly OUTSIDE setState updater to avoid React StrictMode side-effect bugs
      const currentRaw = fisikMapRef.current[matched.id];
      const currentNum =
        currentRaw !== undefined && currentRaw.trim() !== ''
          ? Math.max(0, Math.round(Number(currentRaw) || 0))
          : 0;
      const safeStep = Math.max(1, Math.round(Number(scanStepQty) || 1));

      // Ensure scanned item will NOT be hidden by active search/filter
      const q = searchQuery.trim().toLowerCase();
      const hiddenBySearch =
        q.length > 0 &&
        !`${matched.barcode} ${matched.plu} ${matched.namaBarang}`.toLowerCase().includes(q);
      const willBeCounted = scanIncrementMode === 'increment' || (currentRaw !== undefined && currentRaw.trim() !== '');
      const hiddenByFilter =
        (countFilter === 'uncounted' && willBeCounted) ||
        (countFilter === 'counted' && !willBeCounted) ||
        countFilter === 'variance';

      if (hiddenBySearch) setSearchQuery('');
      if (hiddenByFilter) setCountFilter('all');

      setLastHighlightedId(matched.id);
      setScanInput('');

      if (scanIncrementMode === 'increment') {
        const nextNum = currentNum + safeStep;
        setFisikMap((prev) => ({ ...prev, [matched.id]: String(nextNum) }));
        setLastScanUndo({
          itemId: matched.id,
          prevRaw: currentRaw,
          namaBarang: matched.namaBarang,
        });
        setScanFeedback({
          type: 'ok',
          message: `${matched.namaBarang} → Hitungan fisik menjadi ${nextNum} pcs (+${safeStep}).`,
        });

        setTimeout(() => {
          rowRefs.current[matched.id]?.scrollIntoView({
            behavior: 'smooth',
            block: 'center',
          });
          if (source === 'keyboard') {
            scanInputRef.current?.focus();
          }
        }, 50);
      } else {
        setLastScanUndo(null);
        setScanFeedback({
          type: 'ok',
          message: `Ditemukan: ${matched.namaBarang}. Ketik jumlah fisik lalu tekan Enter untuk scan berikutnya.`,
        });
        if (source === 'camera') {
          setCameraOpen(false);
        }
        setTimeout(() => {
          rowRefs.current[matched.id]?.scrollIntoView({
            behavior: 'smooth',
            block: 'center',
          });
          fisikInputRefs.current[matched.id]?.focus();
          fisikInputRefs.current[matched.id]?.select();
        }, 60);
      }
    },
    [computedItems, scanIncrementMode, scanStepQty, searchQuery, countFilter]
  );

  // Keep latest scan processor in a ref so the camera never restarts when state updates
  const processScanRef = useRef(processScannedCode);
  processScanRef.current = processScannedCode;

  const stopCameraScanner = useCallback(async () => {
    const instance = cameraScannerRef.current;
    cameraScannerRef.current = null;
    if (instance) {
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
      } catch {
        // ignore stop errors
      }
      try {
        instance.clear();
      } catch {
        // ignore clear errors
      }
    }
    setCameraStarting(false);
  }, []);

  // Start/stop camera cleanly when cameraOpen or sub-tab changes
  useEffect(() => {
    if (!cameraOpen || activeSubTab !== 'count') {
      void stopCameraScanner();
      return;
    }

    let cancelled = false;
    setCameraError(null);
    setCameraStarting(true);

    const timer = setTimeout(() => {
      if (cancelled) return;
      const mountEl = document.getElementById(scannerRegionId);
      if (!mountEl) {
        setCameraStarting(false);
        setCameraError('Area tampilan kamera tidak siap. Coba buka kembali tombol Kamera.');
        return;
      }

      const scanner = new Html5Qrcode(scannerRegionId, {
        formatsToSupport: BARCODE_FORMATS,
        verbose: false,
      });
      cameraScannerRef.current = scanner;

      void scanner
        .start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: { width: 260, height: 140 },
          },
          (decodedText) => {
            if (cancelled) return;
            const cleaned = sanitizeScannedCode(decodedText);
            if (!cleaned) return;
            const now = Date.now();
            if (
              lastCameraScanRef.current.code === cleaned &&
              now - lastCameraScanRef.current.time < 1500
            ) {
              return;
            }
            lastCameraScanRef.current = { code: cleaned, time: now };
            processScanRef.current(cleaned, 'camera');
          },
          () => {
            // ignore per-frame decode misses
          }
        )
        .then(() => {
          if (!cancelled) {
            setCameraStarting(false);
          }
        })
        .catch((err) => {
          if (cancelled) return;
          void stopCameraScanner();
          setCameraOpen(false);
          const msg = err instanceof Error ? err.message : String(err);
          if (
            msg.toLowerCase().includes('permission') ||
            msg.toLowerCase().includes('notallowed')
          ) {
            setCameraError(
              'Izin kamera ditolak browser. Aktifkan izin kamera pada perangkat atau gunakan input scanner USB/manual di atas.'
            );
          } else {
            setCameraError(
              'Kamera tidak dapat diakses pada perangkat ini. Anda tetap dapat menggunakan scanner barcode USB atau ketik kode secara manual.'
            );
          }
        });
    }, 80);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      void stopCameraScanner();
    };
  }, [cameraOpen, activeSubTab, scannerRegionId, stopCameraScanner]);

  const handleQuickScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!scanInput.trim()) return;
    processScannedCode(scanInput, 'keyboard');
  };

  const handleUndoLastScan = () => {
    if (!lastScanUndo) return;
    const { itemId, prevRaw, namaBarang } = lastScanUndo;
    setFisikMap((prev) => {
      const next = { ...prev };
      if (prevRaw === undefined) {
        delete next[itemId];
      } else {
        next[itemId] = prevRaw;
      }
      return next;
    });
    setLastScanUndo(null);
    setScanFeedback({
      type: 'ok',
      message: `Scan terakhir untuk ${namaBarang} dibatalkan.`,
    });
    setTimeout(() => scanInputRef.current?.focus(), 20);
  };

  const handleFillFromLatestFisik = () => {
    let filledCount = 0;
    setFisikMap((prev) => {
      const next = { ...prev };
      for (const item of computedItems) {
        if (next[item.id] === undefined || next[item.id].trim() === '') {
          const sourceVal =
            item.fisikAkhir !== undefined && item.fisikAkhir !== null
              ? item.fisikAkhir
              : item.latestFisik;
          if (sourceVal !== null && sourceVal !== undefined) {
            next[item.id] = String(Math.max(0, Math.round(sourceVal)));
            filledCount += 1;
          }
        }
      }
      return next;
    });
    setErrorMsg(null);
    if (filledCount === 0) {
      setScanFeedback({
        type: 'err',
        message: 'Belum ada data Fisik harian/akhir sebelumnya yang bisa ditarik untuk baris kosong.',
      });
    } else {
      setScanFeedback({
        type: 'ok',
        message: `${filledCount} SKU berhasil ditarik dari data Fisik terakhir.`,
      });
    }
  };

  const handleFillRemainingWithSystem = () => {
    setFisikMap((prev) => {
      const next = { ...prev };
      for (const item of computedItems) {
        if (next[item.id] === undefined || next[item.id].trim() === '') {
          const baseVal = sohEnabled ? getSohValue(item) : item.sisa;
          next[item.id] = String(Math.max(0, Math.round(baseVal)));
        }
      }
      return next;
    });
    setErrorMsg(null);
  };

  const handleResetDraft = () => {
    setFisikMap({});
    setSohOverrideMap({});
    setNoteMap({});
    setScanFeedback(null);
    setLastScanUndo(null);
    setLastHighlightedId(null);
    setErrorMsg(null);
  };

  const handleSaveOpname = () => {
    setErrorMsg(null);
    setSuccessMsg(null);

    const lines: DailyOpnameLine[] = [];
    for (const item of computedItems) {
      const fisik = getFisikValue(item.id);
      if (fisik === null) continue;
      const sohUsed = getSohValue(item);
      lines.push({
        itemId: item.id,
        barcode: item.barcode,
        plu: item.plu,
        namaBarang: item.namaBarang,
        systemSisa: item.sisa,
        sohUsed,
        fisik,
        selisih: fisik - sohUsed,
        note: (noteMap[item.id] || '').trim(),
      });
    }

    if (lines.length === 0) {
      setErrorMsg(
        isFinalMode
          ? 'Isi minimal satu hitungan fisik akhir sebelum menyimpan Stok Akhir.'
          : 'Isi minimal satu hitungan fisik barang sebelum menyimpan Stok Harian.'
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const dateTag = opnameDate.replace(/-/g, '').slice(2);
    const sameDayCount = sessions.filter((s) => s.opnameDate === opnameDate).length;
    const prefix = isFinalMode ? 'AKH' : 'OPN';
    const referenceNo = `${prefix}-${dateTag}-${String(sameDayCount + 1).padStart(3, '0')}`;

    const matchedCount = lines.filter((l) => l.selisih === 0).length;
    const varianceCount = lines.length - matchedCount;
    const totalShortage = lines
      .filter((l) => l.selisih < 0)
      .reduce((acc, l) => acc + Math.abs(l.selisih), 0);
    const totalSurplus = lines
      .filter((l) => l.selisih > 0)
      .reduce((acc, l) => acc + l.selisih, 0);

    const newSession: DailyOpnameSession = {
      id: `${isFinalMode ? 'akh' : 'opn'}-${Date.now()}`,
      referenceNo,
      opnameDate,
      shiftLabel,
      countedBy: countedBy.trim() || 'Petugas Gudang',
      notes: sessionNotes.trim(),
      createdAt: nowIso,
      syncedToDashboard: syncToDashboard,
      totalSkuCounted: lines.length,
      matchedCount,
      varianceCount,
      totalShortage,
      totalSurplus,
      lines,
    };

    const targetColText = isFinalMode
      ? 'kolom Fisik Akhir di Dashboard'
      : `kolom Fisik (${formatIsoToSlot(opnameDate)}) di Dashboard`;
    const menuLabel = isFinalMode ? 'Stok Akhir' : 'Stok Harian';
    const totalFisikUnits = lines.reduce((acc, l) => acc + l.fisik, 0);

    const warnings: string[] = [];
    if (sohEnabled && varianceCount > 0) {
      warnings.push(
        `Terdapat ${varianceCount} SKU dengan selisih (kurang ${totalShortage} pcs / lebih ${totalSurplus} pcs).`
      );
    }

    setReviewPayload({
      title: `Peninjauan ${menuLabel}`,
      question: 'Apakah sudah benar?',
      subtitle: syncToDashboard
        ? `Data ${menuLabel} ini akan disimpan ke riwayat dan memperbarui ${targetColText}.`
        : `Data ${menuLabel} ini akan disimpan ke riwayat (tanpa memperbarui Dashboard).`,
      confirmTone: 'slate',
      confirmLabel: 'Ya, Sudah Benar & Simpan',
      warnings,
      metadata: [
        { label: 'No. Dokumen', value: referenceNo, emphasis: true },
        { label: 'Tanggal & Shift', value: `${opnameDate} · ${shiftLabel}` },
        { label: 'Petugas Hitung', value: newSession.countedBy },
        {
          label: 'Total Dihitung',
          value: `${lines.length} SKU · ${totalFisikUnits.toLocaleString('id-ID')} pcs`,
          emphasis: true,
        },
        ...(sohEnabled
          ? [
              {
                label: 'Kecocokan SOH',
                value: `${matchedCount} cocok · ${varianceCount} selisih`,
              },
            ]
          : []),
        ...(sessionNotes.trim() ? [{ label: 'Catatan', value: sessionNotes.trim() }] : []),
      ],
      items: lines.map((l) => ({
        skuLabel: l.namaBarang,
        codeLabel: [l.barcode, l.plu].filter(Boolean).join(' · ') || undefined,
        qtyLabel: `${l.fisik.toLocaleString('id-ID')} pcs`,
        extraLabel: sohEnabled
          ? l.selisih === 0
            ? 'Cocok'
            : `Selisih ${l.selisih > 0 ? `+${l.selisih}` : l.selisih}`
          : l.note || undefined,
        isWarning: sohEnabled && l.selisih !== 0,
      })),
      onConfirm: () => {
        onSaveSession(newSession, syncToDashboard);
        setSuccessMsg(
          sohEnabled
            ? `${menuLabel} ${referenceNo} (${lines.length} SKU, ${varianceCount} selisih) tersimpan${
                syncToDashboard ? ` dan ${targetColText} telah diperbarui.` : '.'
              }`
            : `${menuLabel} ${referenceNo} (${lines.length} SKU fisik dicatat) tersimpan${
                syncToDashboard ? ` dan ${targetColText} telah diperbarui.` : '.'
              }`
        );
        setFisikMap({});
        setSohOverrideMap({});
        setNoteMap({});
        setSessionNotes('');
        setScanFeedback(null);
        setLastScanUndo(null);
        setLastHighlightedId(null);
        setExpandedSessionId(newSession.id);
        setCameraOpen(false);
        setReviewPayload(null);
      },
    });
  };

  const handleExportSessionCsv = (session: DailyOpnameSession) => {
    const header = [
      'No Dokumen',
      'Tanggal',
      'Shift',
      'Petugas',
      'Barcode',
      'PLU',
      'Nama Barang',
      'Sisa Sistem',
      'SOH Acuan',
      isFinalMode ? 'Fisik Akhir' : 'Fisik',
      'Selisih',
      'Catatan',
    ];
    const rows = session.lines.map((l) => [
      session.referenceNo,
      session.opnameDate,
      `"${session.shiftLabel.replace(/"/g, '""')}"`,
      `"${session.countedBy.replace(/"/g, '""')}"`,
      `"${l.barcode}"`,
      `"${l.plu}"`,
      `"${l.namaBarang.replace(/"/g, '""')}"`,
      l.systemSisa,
      l.sohUsed,
      l.fisik,
      l.selisih,
      `"${(l.note || '').replace(/"/g, '""')}"`,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${isFinalMode ? 'STOK_AKHIR' : 'STOK_HARIAN'}_${session.opnameDate}_${
      session.referenceNo
    }.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredSessions = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter((s) => {
      const hay =
        `${s.referenceNo} ${s.opnameDate} ${s.shiftLabel} ${s.countedBy} ${s.notes}`.toLowerCase();
      if (hay.includes(q)) return true;
      return s.lines.some((l) =>
        `${l.barcode} ${l.plu} ${l.namaBarang}`.toLowerCase().includes(q)
      );
    });
  }, [sessions, historySearch]);

  const HeaderIcon = isFinalMode ? PackageCheck : ClipboardCheck;
  const opnameDateSlot = formatIsoToSlot(opnameDate);

  return (
    <div className="space-y-5">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
          <div className="text-xs font-medium text-slate-500">
            {isFinalMode ? 'SKU Dihitung (Stok Akhir)' : 'SKU Dihitung Hari Ini'}
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5 font-mono tabular-nums">
            <span className="text-2xl font-semibold text-slate-900">{summary.counted}</span>
            <span className="text-xs text-slate-400">/ {summary.totalSku} SKU</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {sessions.length} arsip {isFinalMode ? 'stok akhir' : 'opname'} tersimpan
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Cocok Dengan Sistem</div>
          {sohEnabled ? (
            <>
              <div className="mt-1.5 text-2xl font-semibold text-emerald-700 font-mono tabular-nums">
                {summary.matched}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {isFinalMode ? 'Fisik Akhir sesuai SOH' : 'Fisik sesuai SOH acuan'}
              </div>
            </>
          ) : (
            <>
              <div className="mt-1.5 text-xl font-semibold text-slate-400">Nonaktif</div>
              <div className="mt-1 text-xs text-slate-500">SOH & Selisih aktif pasca-event</div>
            </>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
          <div className="text-xs font-medium text-slate-500">SKU Ada Selisih</div>
          {sohEnabled ? (
            <>
              <div
                className={`mt-1.5 text-2xl font-semibold font-mono tabular-nums ${
                  summary.variance > 0 ? 'text-red-600' : 'text-emerald-700'
                }`}
              >
                {summary.variance}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {summary.variance > 0
                  ? `Kurang ${summary.shortage} · Lebih +${summary.surplus} pcs`
                  : 'Tidak ada selisih tercatat'}
              </div>
            </>
          ) : (
            <>
              <div className="mt-1.5 text-xl font-semibold text-slate-400">—</div>
              <div className="mt-1 text-xs text-slate-500">Dinonaktifkan selama event</div>
            </>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Selisih Bersih (Net)</div>
          {sohEnabled ? (
            <>
              <div
                className={`mt-1.5 text-2xl font-semibold font-mono tabular-nums ${
                  summary.netVariance < 0
                    ? 'text-red-600'
                    : summary.netVariance > 0
                    ? 'text-amber-700'
                    : 'text-slate-900'
                }`}
              >
                {summary.netVariance > 0 ? `+${summary.netVariance}` : summary.netVariance} pcs
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {isFinalMode ? 'Fisik Akhir dikurangi SOH' : 'Fisik dikurangi SOH acuan'}
              </div>
            </>
          ) : (
            <>
              <div className="mt-1.5 text-xl font-semibold text-slate-400">—</div>
              <div className="mt-1 text-xs text-slate-500">Dinonaktifkan selama event</div>
            </>
          )}
        </div>
      </div>

      {/* Feedback Notifications */}
      {errorMsg && (
        <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg(null)} className="text-red-500">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-sm text-emerald-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveSubTab('history')}
              className="px-3 py-1.5 text-xs font-medium text-emerald-900 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-100/50 whitespace-nowrap"
            >
              Lihat Arsip
            </button>
            <button
              type="button"
              onClick={onNavigateToDashboard}
              className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
            >
              Buka Dashboard
            </button>
          </div>
        </div>
      )}

      {/* Main Container */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Header & Sub-tab Switcher */}
        <div className="p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {isFinalMode ? 'Stok Akhir (Penutupan Event)' : 'Stok Harian (Stock Opname)'}
            </h2>
            <p className="text-sm text-slate-600 mt-0.5">
              {isFinalMode
                ? 'Catat hasil hitung fisik akhir setelah event selesai. Data yang disimpan otomatis mengisi kolom Fisik Akhir pada Dashboard.'
                : 'Catat hitungan fisik barang per hari via scan barcode/kamera atau input manual, lalu sinkronkan ke kolom Fisik per tanggal di Dashboard.'}
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start lg:self-auto shrink-0">
            <button
              type="button"
              onClick={() => setActiveSubTab('count')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeSubTab === 'count'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <HeaderIcon className="w-3.5 h-3.5" />
              {isFinalMode ? 'Input Stok Akhir' : 'Input Opname Hari Ini'}
            </button>
            <button
              type="button"
              onClick={() => {
                setCameraOpen(false);
                setActiveSubTab('history');
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeSubTab === 'history'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              {isFinalMode ? `Riwayat Akhir (${sessions.length})` : `Riwayat Harian (${sessions.length})`}
            </button>
          </div>
        </div>

        {activeSubTab === 'count' ? (
          <div>
            {/* Session Info & Quick Scan Controls */}
            <div className="p-5 bg-slate-50/70 border-b border-slate-200 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {isFinalMode ? 'Tanggal Stok Akhir' : 'Tanggal Opname'}
                  </label>
                  <div className="relative">
                    <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="date"
                      value={opnameDate}
                      onChange={(e) => {
                        if (e.target.value) setOpnameDate(e.target.value);
                      }}
                      className="w-full pl-8 pr-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {isFinalMode ? 'Tahap Penutupan' : 'Shift / Sesi'}
                  </label>
                  <select
                    value={shiftLabel}
                    onChange={(e) => setShiftLabel(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  >
                    {shiftOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nama Petugas
                  </label>
                  <input
                    type="text"
                    value={countedBy}
                    onChange={(e) => setCountedBy(e.target.value)}
                    placeholder="Contoh: Rina / Tim Toko"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Catatan Sesi (Opsional)
                  </label>
                  <input
                    type="text"
                    value={sessionNotes}
                    onChange={(e) => setSessionNotes(e.target.value)}
                    placeholder={
                      isFinalMode ? 'Mis. Closing audit akhir event' : 'Mis. Opname tutup toko'
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              {/* Fast Barcode / PLU Scanner Bar + Camera Toggle */}
              <form
                onSubmit={handleQuickScanSubmit}
                className="flex flex-col lg:flex-row lg:items-center gap-2.5 pt-3 border-t border-slate-200"
              >
                <div className="relative flex-1 min-w-0">
                  <ScanBarcode className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={scanInputRef}
                    type="text"
                    value={scanInput}
                    onChange={(e) => setScanInput(e.target.value)}
                    placeholder="Scan USB atau ketik Barcode / PLU lalu tekan Enter..."
                    autoComplete="off"
                    className="w-full pl-9 pr-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setScanIncrementMode('increment')}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        scanIncrementMode === 'increment'
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Scan (+{scanStepQty})
                    </button>
                    <button
                      type="button"
                      onClick={() => setScanIncrementMode('focus')}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        scanIncrementMode === 'focus'
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Fokus Baris
                    </button>
                  </div>

                  {scanIncrementMode === 'increment' && (
                    <div
                      className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg px-2 py-1"
                      title="Jumlah tambahan per 1 kali scan"
                    >
                      <span className="text-[11px] text-slate-500">Qty:</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={scanStepQtyInput}
                        onChange={(e) => setScanStepQtyInput(e.target.value.replace(/[^\d]/g, '').slice(0, 4))}
                        onBlur={() => {
                          if (!scanStepQtyInput.trim() || Number(scanStepQtyInput) < 1) {
                            setScanStepQtyInput('1');
                          }
                        }}
                        aria-label="Jumlah tambah per scan"
                        className="w-12 text-xs font-mono tabular-nums text-right text-slate-900 focus:outline-none"
                      />
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setCameraError(null);
                      setCameraOpen((prev) => !prev);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                      cameraOpen
                        ? 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {cameraOpen ? (
                      <>
                        <CameraOff className="w-3.5 h-3.5" />
                        Tutup Kamera
                      </>
                    ) : (
                      <>
                        <Camera className="w-3.5 h-3.5" />
                        Kamera
                      </>
                    )}
                  </button>

                  <button
                    type="submit"
                    className="px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap"
                  >
                    Terapkan Scan
                  </button>
                </div>
              </form>

              {/* Inline Camera Barcode/QR Scanner Viewport */}
              {cameraOpen && (
                <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 font-medium text-slate-800">
                      <Camera className="w-4 h-4 text-blue-700 shrink-0" />
                      <span>
                        Arahkan kamera ke Barcode / QR barang (jeda otomatis 1,5 detik per kode
                        yang sama)
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCameraOpen(false)}
                      className="text-slate-400 hover:text-slate-700 p-1"
                      aria-label="Tutup kamera"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  {cameraStarting && (
                    <div className="text-xs text-slate-500 py-2">Mengaktifkan kamera perangkat...</div>
                  )}
                  <div
                    id={scannerRegionId}
                    className="w-full max-w-md mx-auto rounded-lg overflow-hidden bg-slate-950 min-h-[200px]"
                  />
                </div>
              )}

              {cameraError && (
                <div className="text-xs px-3 py-2 rounded-lg border bg-amber-50 border-amber-200 text-amber-900 flex items-center justify-between gap-2">
                  <span>{cameraError}</span>
                  <button
                    type="button"
                    onClick={() => setCameraError(null)}
                    className="opacity-60 hover:opacity-100"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {scanFeedback && (
                <div
                  className={`text-xs px-3 py-2 rounded-lg border flex items-center justify-between gap-2 ${
                    scanFeedback.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  <span>{scanFeedback.message}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    {lastScanUndo && scanFeedback.type === 'ok' && (
                      <button
                        type="button"
                        onClick={handleUndoLastScan}
                        className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium bg-white border border-emerald-300 text-emerald-800 rounded hover:bg-emerald-100/60 whitespace-nowrap"
                      >
                        <Undo2 className="w-3 h-3" />
                        Urungkan
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setScanFeedback(null)}
                      className="opacity-60 hover:opacity-100"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Table Toolbar */}
            <div className="p-4 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative w-full sm:w-64">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari barcode, PLU, atau barang..."
                    className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    (sohEnabled
                      ? [
                          ['all', 'Semua'],
                          ['counted', 'Sudah Diisi'],
                          ['uncounted', 'Belum Diisi'],
                          ['variance', 'Ada Selisih'],
                        ]
                      : [
                          ['all', 'Semua'],
                          ['counted', 'Sudah Diisi'],
                          ['uncounted', 'Belum Diisi'],
                        ]) as ReadonlyArray<readonly [CountFilter, string]>
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setCountFilter(key)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        countFilter === key
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isFinalMode && (
                  <button
                    type="button"
                    disabled={computedItems.length === 0}
                    onClick={handleFillFromLatestFisik}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100/70 disabled:opacity-50 whitespace-nowrap"
                    title="Tarik nilai dari kolom Fisik terakhir pada Dashboard ke baris yang masih kosong"
                  >
                    <ArrowDownToLine className="w-3.5 h-3.5" />
                    Tarik Fisik Terakhir
                  </button>
                )}
                <button
                  type="button"
                  disabled={computedItems.length === 0}
                  onClick={handleFillRemainingWithSystem}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                  title="Isi otomatis barang yang belum dihitung sesuai SOH/Sisa sistem"
                >
                  <Check className="w-3.5 h-3.5" />
                  Isi Sisanya Sesuai Sistem
                </button>
                <button
                  type="button"
                  disabled={summary.counted === 0}
                  onClick={handleResetDraft}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset
                </button>
              </div>
            </div>

            {/* Opname Entry Grid */}
            {computedItems.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                <HeaderIcon className="w-8 h-8 text-slate-300 mx-auto" />
                <div className="text-sm font-medium text-slate-800">
                  Belum ada data SKU di Dashboard
                </div>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Tambahkan data barang melalui menu Barang Masuk terlebih dahulu agar daftar produk
                  tersedia untuk {isFinalMode ? 'Stok Akhir' : 'Stock Opname Harian'}.
                </p>
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                Tidak ada barang yang cocok dengan filter atau pencarian Anda.
              </div>
            ) : (
              <div className="overflow-x-auto stock-scroll max-h-[540px] overflow-y-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <tr>
                      <th className="py-2.5 px-3 w-10 text-center">No</th>
                      <th className="py-2.5 px-3 min-w-[130px]">Barcode / PLU</th>
                      <th className="py-2.5 px-3 min-w-[220px]">Nama Barang</th>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap">Sisa Sistem</th>
                      {isFinalMode && (
                        <th className="py-2.5 px-3 text-right whitespace-nowrap">
                          Fisik Terakhir
                        </th>
                      )}
                      <th className="py-2.5 px-3 text-right whitespace-nowrap w-28">SOH Acuan</th>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap w-36 bg-blue-50/60 text-blue-950">
                        {isFinalMode ? 'Hitungan Fisik Akhir' : 'Hitungan Fisik'}
                      </th>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap w-24">Selisih</th>
                      <th className="py-2.5 px-3 min-w-[170px]">Catatan Selisih</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredItems.map((item) => {
                      const soh = getSohValue(item);
                      const fisik = getFisikValue(item.id);
                      const diff = fisik !== null ? fisik - soh : null;
                      const isHighlighted = lastHighlightedId === item.id;

                      return (
                        <tr
                          key={item.id}
                          ref={(el) => {
                            rowRefs.current[item.id] = el;
                          }}
                          className={`transition-colors ${
                            isHighlighted
                              ? 'bg-blue-50/80'
                              : sohEnabled && diff !== null && diff !== 0
                              ? 'bg-red-50/25 hover:bg-red-50/40'
                              : fisik !== null
                              ? 'bg-emerald-50/20 hover:bg-emerald-50/35'
                              : 'hover:bg-slate-50/80'
                          }`}
                        >
                          <td className="py-2 px-3 text-center font-mono tabular-nums text-slate-500">
                            {item.no}
                          </td>
                          <td className="py-2 px-3 font-mono tabular-nums">
                            <div className="text-slate-800">{item.barcode || '—'}</div>
                            {item.plu && (
                              <div className="text-[11px] text-slate-500">PLU {item.plu}</div>
                            )}
                          </td>
                          <td className="py-2 px-3 font-medium text-slate-900">
                            <div className="truncate max-w-[280px]" title={item.namaBarang}>
                              {item.namaBarang}
                            </div>
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                            {item.sisa}
                          </td>
                          {isFinalMode && (
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                              {item.fisikAkhir !== undefined && item.fisikAkhir !== null ? (
                                <span
                                  className="font-semibold text-blue-800"
                                  title="Nilai Fisik Akhir tersimpan di Dashboard"
                                >
                                  {item.fisikAkhir}
                                </span>
                              ) : item.latestFisik !== null ? (
                                <span
                                  title={
                                    item.latestFisikDate
                                      ? `Fisik harian (${item.latestFisikDate})`
                                      : 'Fisik harian terakhir'
                                  }
                                >
                                  {item.latestFisik}
                                </span>
                              ) : (
                                <span className="text-slate-300">—</span>
                              )}
                            </td>
                          )}
                          <td className="py-1.5 px-3 text-right">
                            {sohEnabled ? (
                              <input
                                type="number"
                                min={0}
                                value={
                                  sohOverrideMap[item.id] !== undefined
                                    ? sohOverrideMap[item.id]
                                    : String(soh)
                                }
                                onChange={(e) =>
                                  setSohOverrideMap((prev) => ({
                                    ...prev,
                                    [item.id]: e.target.value,
                                  }))
                                }
                                aria-label={`SOH Acuan ${item.namaBarang}`}
                                className="w-20 px-2 py-1 text-right font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
                              />
                            ) : (
                              <span
                                className="font-mono text-slate-300 select-none"
                                title="SOH dinonaktifkan hingga event berakhir"
                              >
                                —
                              </span>
                            )}
                          </td>
                          <td className="py-1.5 px-3 text-right bg-blue-50/25">
                            <div className="inline-flex items-center gap-1">
                              <input
                                ref={(el) => {
                                  fisikInputRefs.current[item.id] = el;
                                }}
                                type="number"
                                min={0}
                                value={fisikMap[item.id] ?? ''}
                                placeholder="—"
                                onChange={(e) =>
                                  setFisikMap((prev) => ({
                                    ...prev,
                                    [item.id]: e.target.value,
                                  }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    scanInputRef.current?.focus();
                                    scanInputRef.current?.select();
                                  }
                                }}
                                aria-label={`Hitungan Fisik ${item.namaBarang}`}
                                className="w-20 px-2 py-1 text-right font-mono tabular-nums font-semibold bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setFisikMap((prev) => ({
                                    ...prev,
                                    [item.id]: String(
                                      Math.max(0, Math.round(sohEnabled ? soh : item.sisa))
                                    ),
                                  }))
                                }
                                title={
                                  sohEnabled
                                    ? 'Samakan dengan SOH acuan'
                                    : 'Samakan dengan sisa sistem'
                                }
                                className="px-1.5 py-1 text-[11px] font-mono text-slate-500 bg-white border border-slate-200 rounded hover:text-emerald-700 hover:border-emerald-300"
                              >
                                =
                              </button>
                            </div>
                          </td>
                          <td
                            className={`py-2 px-3 text-right font-mono tabular-nums font-semibold ${
                              !sohEnabled || diff === null
                                ? 'text-slate-300'
                                : diff < 0
                                ? 'text-red-600'
                                : diff > 0
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                            }`}
                          >
                            {!sohEnabled || diff === null ? '—' : diff > 0 ? `+${diff}` : diff}
                          </td>
                          <td className="py-1.5 px-3">
                            <input
                              type="text"
                              value={noteMap[item.id] ?? ''}
                              onChange={(e) =>
                                setNoteMap((prev) => ({
                                  ...prev,
                                  [item.id]: e.target.value,
                                }))
                              }
                              placeholder={
                                sohEnabled && diff !== null && diff !== 0
                                  ? 'Tulis alasan selisih...'
                                  : 'Catatan opsional'
                              }
                              className="w-full px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Save Footer Bar */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={syncToDashboard}
                  onChange={(e) => setSyncToDashboard(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-slate-900"
                />
                <span>
                  {isFinalMode ? (
                    <>
                      Otomatis perbarui kolom <strong>Fisik Akhir</strong> di{' '}
                      <strong>Dashboard</strong>
                    </>
                  ) : (
                    <>
                      Otomatis perbarui kolom{' '}
                      <strong>Fisik ({opnameDateSlot || opnameDate})</strong> di{' '}
                      <strong>Dashboard</strong>
                    </>
                  )}
                </span>
              </label>

              <button
                type="button"
                disabled={summary.counted === 0}
                onClick={handleSaveOpname}
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
              >
                <HeaderIcon className="w-4 h-4" />
                {isFinalMode
                  ? `Tinjau Stok Akhir (${summary.counted} SKU)`
                  : `Tinjau Stok Harian (${summary.counted} SKU)`}
              </button>
            </div>
          </div>
        ) : (
          /* TAB 2: Riwayat Stok Harian / Stok Akhir */
          <div>
            <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative w-full sm:w-80">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Cari nomor dokumen, tanggal, petugas, atau barang..."
                  className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600"
                />
              </div>
              <div className="text-xs text-slate-500 font-mono tabular-nums">
                Menampilkan {filteredSessions.length} dari {sessions.length} sesi{' '}
                {isFinalMode ? 'stok akhir' : 'opname'}
              </div>
            </div>

            {filteredSessions.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                <History className="w-8 h-8 text-slate-300 mx-auto" />
                <div className="text-sm font-medium text-slate-800">
                  Belum ada riwayat {isFinalMode ? 'Stok Akhir' : 'Stok Harian'}
                </div>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  {isFinalMode
                    ? 'Simpan perhitungan Stok Akhir Anda agar kolom Fisik Akhir pada Dashboard terisi otomatis dan tercatat rapi.'
                    : 'Simpan opname pertama Anda di tab Input Opname Hari Ini agar riwayat stok harian tercatat rapi per tanggal.'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {filteredSessions.map((session) => {
                  const isExpanded = expandedSessionId === session.id;
                  return (
                    <div key={session.id} className="bg-white">
                      <div className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedSessionId((prev) =>
                              prev === session.id ? null : session.id
                            )
                          }
                          className="flex-1 min-w-0 text-left flex items-start gap-3"
                        >
                          <div className="mt-0.5 text-slate-400 shrink-0">
                            {isExpanded ? (
                              <ChevronUp className="w-4 h-4" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                              <span className="font-mono text-xs font-semibold text-slate-900">
                                {session.referenceNo}
                              </span>
                              <span className="text-xs font-mono text-slate-600">
                                {session.opnameDate}
                              </span>
                              <span className="text-xs text-slate-500">· {session.shiftLabel}</span>
                              <span className="text-xs text-slate-500">· {session.countedBy}</span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs font-mono tabular-nums">
                              <span className="text-slate-700">
                                {session.totalSkuCounted} SKU dihitung
                              </span>
                              {sohEnabled && (
                                <>
                                  <span className="text-emerald-700">
                                    {session.matchedCount} cocok
                                  </span>
                                  <span
                                    className={
                                      session.varianceCount > 0
                                        ? 'text-red-600 font-semibold'
                                        : 'text-slate-500'
                                    }
                                  >
                                    {session.varianceCount} selisih
                                    {session.varianceCount > 0
                                      ? ` (-${session.totalShortage} / +${session.totalSurplus})`
                                      : ''}
                                  </span>
                                </>
                              )}
                              {session.notes && (
                                <span className="font-sans text-slate-500">· {session.notes}</span>
                              )}
                            </div>
                          </div>
                        </button>

                        <div className="flex items-center gap-2 shrink-0 pl-7 lg:pl-0">
                          <button
                            type="button"
                            onClick={() => handleExportSessionCsv(session)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5" />
                            CSV
                          </button>
                          <button
                            type="button"
                            onClick={() => onResyncSession(session.id)}
                            title={
                              isFinalMode
                                ? 'Terapkan ulang angka Fisik Akhir sesi ini ke Dashboard'
                                : 'Terapkan ulang angka Fisik sesi ini ke Dashboard'
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            Sinkron Dashboard
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteSession(session.id)}
                            title={isFinalMode ? 'Hapus arsip stok akhir' : 'Hapus arsip stok harian'}
                            aria-label={`Hapus ${session.referenceNo}`}
                            className="p-1.5 text-slate-400 hover:text-red-600 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="px-4 pb-4">
                          <div className="border border-slate-200 rounded-lg overflow-hidden">
                            <div className="overflow-x-auto stock-scroll">
                              <table className="w-full border-collapse text-left text-xs">
                                <thead>
                                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                                    <th className="py-2 px-3">Barcode / PLU</th>
                                    <th className="py-2 px-3">Nama Barang</th>
                                    <th className="py-2 px-3 text-right">SOH Acuan</th>
                                    <th className="py-2 px-3 text-right">
                                      {isFinalMode ? 'Fisik Akhir' : 'Fisik'}
                                    </th>
                                    <th className="py-2 px-3 text-right">Selisih</th>
                                    <th className="py-2 px-3">Catatan</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200">
                                  {session.lines.map((line) => (
                                    <tr
                                      key={`${session.id}-${line.itemId}`}
                                      className={
                                        sohEnabled && line.selisih !== 0 ? 'bg-red-50/25' : ''
                                      }
                                    >
                                      <td className="py-2 px-3 font-mono text-slate-600 whitespace-nowrap">
                                        {line.barcode || line.plu || '—'}
                                      </td>
                                      <td className="py-2 px-3 font-medium text-slate-900">
                                        {line.namaBarang}
                                      </td>
                                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                                        {sohEnabled ? line.sohUsed : '—'}
                                      </td>
                                      <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                                        {line.fisik}
                                      </td>
                                      <td
                                        className={`py-2 px-3 text-right font-mono tabular-nums font-semibold ${
                                          !sohEnabled
                                            ? 'text-slate-300'
                                            : line.selisih < 0
                                            ? 'text-red-600'
                                            : line.selisih > 0
                                            ? 'text-amber-700'
                                            : 'text-emerald-700'
                                        }`}
                                      >
                                        {!sohEnabled
                                          ? '—'
                                          : line.selisih > 0
                                          ? `+${line.selisih}`
                                          : line.selisih}
                                      </td>
                                      <td className="py-2 px-3 text-slate-600">
                                        {line.note || '—'}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      <InputReviewModal review={reviewPayload} onClose={() => setReviewPayload(null)} />
    </div>
  );
};
