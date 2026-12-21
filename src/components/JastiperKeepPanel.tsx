import React, { useMemo, useState } from 'react';
import {
  BookmarkCheck,
  Search,
  X,
  CheckCircle2,
  RotateCcw,
  ShoppingBag,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  CalendarClock,
  Filter,
  User,
  Phone,
  FileText,
  Trash2,
} from 'lucide-react';
import type {
  ComputedStockItem,
  DateColumnsConfig,
  JastiperKeepRecord,
  JastiperKeepStatus,
  PaymentMethod,
  SaleChannel,
} from '../types/stock';
import { formatIsoToSlot } from '../utils/stockEngine';
import { InputReviewModal, type ReviewPayload } from './InputReviewModal';

interface JastiperKeepPanelProps {
  computedItems: ComputedStockItem[];
  dateConfig: DateColumnsConfig;
  keeps: JastiperKeepRecord[];
  onCreateKeep: (payload: {
    jastiperName: string;
    contact: string;
    dateSlot: string;
    dueDate?: string;
    notes: string;
    lines: Array<{ itemId: string; qty: number }>;
  }) => JastiperKeepRecord | null;
  onConvertKeepToSale: (payload: {
    keepId: string;
    channel: SaleChannel;
    paymentMethod: PaymentMethod;
    unitPrice?: number;
    saleNotes?: string;
  }) => { invoiceCount: number; totalQty: number } | null;
  onCancelKeep: (keepId: string, reason?: string) => boolean;
  onDeleteKeep?: (keepId: string) => void;
  onOpenSales?: () => void;
}

const CHANNEL_LABELS: Record<SaleChannel, string> = {
  GROSIR: 'Jastiper / Grosir',
  WHATSAPP: 'WhatsApp / Order',
  KASIR_TOKO: 'Kasir Toko / Booth',
  MARKETPLACE: 'Marketplace',
};

const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  TRANSFER: 'Transfer',
  QRIS: 'QRIS',
  TUNAI: 'Tunai',
  KARTU: 'Kartu / EDC',
};

function getBrandKey(name: string): string {
  const first = name.trim().split(/\s+/)[0] || '';
  return first.toUpperCase();
}

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDateOnly(isoDate?: string): string {
  if (!isoDate) return '—';
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

function isOverdue(dueDate?: string): boolean {
  if (!dueDate) return false;
  const today = new Date().toISOString().slice(0, 10);
  return dueDate < today;
}

export const JastiperKeepPanel: React.FC<JastiperKeepPanelProps> = ({
  computedItems,
  dateConfig,
  keeps,
  onCreateKeep,
  onConvertKeepToSale,
  onCancelKeep,
  onDeleteKeep,
  onOpenSales,
}) => {
  const todayIso = new Date().toISOString().slice(0, 10);

  // Create form state
  const [jastiperName, setJastiperName] = useState('');
  const [contact, setContact] = useState('');
  const [dateSlot, setDateSlot] = useState<string>(
    dateConfig.outDates[0] || formatIsoToSlot(todayIso)
  );
  const [customDateIso, setCustomDateIso] = useState(dateConfig.eventStartDate || todayIso);
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');

  // Multi-SKU picker state
  const [skuSearch, setSkuSearch] = useState('');
  const [brandFilter, setBrandFilter] = useState('ALL');
  const [onlyAvailable, setOnlyAvailable] = useState(true);
  const [onlySelected, setOnlySelected] = useState(false);
  const [selectedQtyMap, setSelectedQtyMap] = useState<Record<string, number>>({});
  const [allowOverdraw, setAllowOverdraw] = useState(false);

  // History filter state
  const [statusFilter, setStatusFilter] = useState<'ALL' | JastiperKeepStatus>('ALL');
  const [historySearch, setHistorySearch] = useState('');
  const [expandedKeepId, setExpandedKeepId] = useState<string | null>(null);

  // Convert to sale modal state
  const [convertingKeep, setConvertingKeep] = useState<JastiperKeepRecord | null>(null);
  const [saleChannel, setSaleChannel] = useState<SaleChannel>('GROSIR');
  const [salePayment, setSalePayment] = useState<PaymentMethod>('TRANSFER');
  const [saleUnitPrice, setSaleUnitPrice] = useState<string>('');
  const [saleNotes, setSaleNotes] = useState<string>('');

  // Feedback & Review modal
  const [feedback, setFeedback] = useState<{
    tone: 'emerald' | 'amber' | 'slate';
    message: string;
  } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [reviewPayload, setReviewPayload] = useState<ReviewPayload | null>(null);

  const resolvedDateSlot =
    dateSlot === '__custom__' ? formatIsoToSlot(customDateIso || todayIso) : dateSlot;

  const brandOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of computedItems) {
      const brand = getBrandKey(item.namaBarang);
      if (brand) counts.set(brand, (counts.get(brand) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([brand, count]) => ({ brand, count }));
  }, [computedItems]);

  const filteredItems = useMemo(() => {
    const q = skuSearch.trim().toLowerCase();
    return computedItems.filter((item) => {
      if (brandFilter !== 'ALL' && getBrandKey(item.namaBarang) !== brandFilter) return false;
      if (onlyAvailable && item.sisa <= 0 && !(selectedQtyMap[item.id] > 0)) return false;
      if (onlySelected && !(selectedQtyMap[item.id] > 0)) return false;
      if (!q) return true;
      return (
        item.namaBarang.toLowerCase().includes(q) ||
        item.barcode.toLowerCase().includes(q) ||
        item.plu.toLowerCase().includes(q)
      );
    });
  }, [computedItems, skuSearch, brandFilter, onlyAvailable, onlySelected, selectedQtyMap]);

  const selectedEntries = useMemo(() => {
    return Object.entries(selectedQtyMap)
      .filter(([, qty]) => qty > 0)
      .map(([itemId, qty]) => {
        const item = computedItems.find((i) => i.id === itemId);
        return item ? { item, qty } : null;
      })
      .filter((e): e is { item: ComputedStockItem; qty: number } => e !== null);
  }, [selectedQtyMap, computedItems]);

  const selectedTotalQty = useMemo(
    () => selectedEntries.reduce((sum, e) => sum + e.qty, 0),
    [selectedEntries]
  );

  const overdrawnEntries = useMemo(
    () => selectedEntries.filter((e) => e.qty > e.item.sisa),
    [selectedEntries]
  );

  const kpi = useMemo(() => {
    const active = keeps.filter((k) => k.status === 'ACTIVE');
    const sold = keeps.filter((k) => k.status === 'SOLD');
    const cancelled = keeps.filter((k) => k.status === 'CANCELLED');
    const overdueCount = active.filter((k) => isOverdue(k.dueDate)).length;
    return {
      activeCount: active.length,
      activeQty: active.reduce((s, k) => s + k.totalQty, 0),
      overdueCount,
      soldCount: sold.length,
      soldQty: sold.reduce((s, k) => s + k.totalQty, 0),
      cancelledCount: cancelled.length,
      cancelledQty: cancelled.reduce((s, k) => s + k.totalQty, 0),
    };
  }, [keeps]);

  const filteredKeeps = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return keeps.filter((k) => {
      if (statusFilter !== 'ALL' && k.status !== statusFilter) return false;
      if (!q) return true;
      return (
        k.jastiperName.toLowerCase().includes(q) ||
        k.referenceNo.toLowerCase().includes(q) ||
        k.contact.toLowerCase().includes(q) ||
        k.notes.toLowerCase().includes(q) ||
        k.items.some(
          (it) =>
            it.namaBarang.toLowerCase().includes(q) ||
            it.barcode.toLowerCase().includes(q) ||
            it.plu.toLowerCase().includes(q)
        )
      );
    });
  }, [keeps, statusFilter, historySearch]);

  const toggleItemSelection = (item: ComputedStockItem, checked: boolean) => {
    setSelectedQtyMap((prev) => {
      const next = { ...prev };
      if (checked) {
        next[item.id] = prev[item.id] > 0 ? prev[item.id] : Math.max(1, Math.min(1, item.sisa || 1));
      } else {
        delete next[item.id];
      }
      return next;
    });
  };

  const setItemQty = (itemId: string, rawVal: string) => {
    const parsed = Math.max(0, Math.floor(Number(rawVal) || 0));
    setSelectedQtyMap((prev) => {
      const next = { ...prev };
      if (parsed <= 0) {
        delete next[itemId];
      } else {
        next[itemId] = parsed;
      }
      return next;
    });
  };

  const handleSelectAllFiltered = () => {
    setSelectedQtyMap((prev) => {
      const next = { ...prev };
      for (const item of filteredItems) {
        if (!next[item.id] && item.sisa > 0) {
          next[item.id] = 1;
        }
      }
      return next;
    });
  };

  const handleClearSelection = () => {
    setSelectedQtyMap({});
    setAllowOverdraw(false);
  };

  const handleOpenCreateReview = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFeedback(null);

    if (!jastiperName.trim()) {
      setFormError('Nama jastiper wajib diisi.');
      return;
    }
    if (selectedEntries.length === 0) {
      setFormError('Pilih minimal 1 barang untuk di-keep.');
      return;
    }
    if (overdrawnEntries.length > 0 && !allowOverdraw) {
      setFormError(
        `Ada ${overdrawnEntries.length} barang yang jumlah keep-nya melebihi Sisa. Kurangi qty atau centang izin override.`
      );
      return;
    }

    const warnings: string[] = [
      'Qty barang yang di-keep akan langsung mengurangi kolom OUT/Sisa di Dashboard agar tidak terjual ke pembeli lain.',
      'Kolom Sales dan SOH belum berubah sampai Anda menekan "Jadikan Penjualan".',
    ];
    if (overdrawnEntries.length > 0) {
      warnings.push(
        `Override aktif: ${overdrawnEntries.length} barang melebihi Sisa saat ini.`
      );
    }

    setReviewPayload({
      title: 'Konfirmasi Keep Jastiper',
      question: `Simpan keep untuk ${jastiperName.trim()}?`,
      subtitle: `${selectedEntries.length} SKU · Total ${selectedTotalQty.toLocaleString('id-ID')} pcs akan diamankan dari stok tersedia.`,
      metadata: [
        { label: 'Nama Jastiper', value: jastiperName.trim(), emphasis: true },
        { label: 'Kontak / WA', value: contact.trim() || '—' },
        { label: 'Tanggal Hold (OUT)', value: resolvedDateSlot },
        { label: 'Batas Keep', value: dueDate ? formatDateOnly(dueDate) : 'Tidak dibatasi' },
        { label: 'Catatan', value: notes.trim() || '—' },
      ],
      items: selectedEntries.map(({ item, qty }) => ({
        skuLabel: item.namaBarang,
        codeLabel: `BC: ${item.barcode || '—'} · PLU: ${item.plu || '—'}`,
        qtyLabel: `${qty.toLocaleString('id-ID')} pcs`,
        extraLabel:
          qty > item.sisa
            ? `Melebihi Sisa (${item.sisa})`
            : `Sisa: ${item.sisa} → ${item.sisa - qty}`,
        isWarning: qty > item.sisa,
      })),
      warnings,
      confirmLabel: 'Simpan ke Jastiper',
      confirmTone: 'blue',
      onConfirm: () => {
        const created = onCreateKeep({
          jastiperName: jastiperName.trim(),
          contact: contact.trim(),
          dateSlot: resolvedDateSlot,
          dueDate: dueDate || undefined,
          notes: notes.trim(),
          lines: selectedEntries.map(({ item, qty }) => ({ itemId: item.id, qty })),
        });
        setReviewPayload(null);
        if (created) {
          setJastiperName('');
          setContact('');
          setDueDate('');
          setNotes('');
          setSelectedQtyMap({});
          setAllowOverdraw(false);
          setOnlySelected(false);
          setExpandedKeepId(created.id);
          setFeedback({
            tone: 'emerald',
            message: `Keep ${created.referenceNo} untuk ${created.jastiperName} (${created.totalQty} pcs) berhasil disimpan. Sisa sudah diamankan, Sales & SOH belum berubah.`,
          });
        }
      },
    });
  };

  const handleOpenConvertModal = (keep: JastiperKeepRecord) => {
    setConvertingKeep(keep);
    setSaleChannel('GROSIR');
    setSalePayment('TRANSFER');
    setSaleUnitPrice('');
    setSaleNotes(`Realisasi Keep ${keep.referenceNo}`);
  };

  const handleConfirmConvertSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!convertingKeep) return;
    const target = convertingKeep;
    const parsedPrice = Math.max(0, Number(saleUnitPrice) || 0);
    setConvertingKeep(null);

    setReviewPayload({
      title: 'Konfirmasi Realisasi Penjualan',
      question: `Jadikan keep ${target.jastiperName} sebagai penjualan?`,
      subtitle:
        'Kolom OUT tidak dipotong dua kali karena stok sudah diamankan saat keep dibuat.',
      metadata: [
        { label: 'No. Keep', value: target.referenceNo },
        { label: 'Jastiper', value: target.jastiperName, emphasis: true },
        { label: 'Kanal', value: CHANNEL_LABELS[saleChannel] },
        { label: 'Pembayaran', value: PAYMENT_LABELS[salePayment] },
        {
          label: 'Harga Satuan',
          value: parsedPrice > 0 ? `Rp ${parsedPrice.toLocaleString('id-ID')}` : 'Belum diisi (Rp 0)',
        },
        {
          label: 'Total Nilai',
          value:
            parsedPrice > 0
              ? `Rp ${(parsedPrice * target.totalQty).toLocaleString('id-ID')}`
              : '—',
          emphasis: parsedPrice > 0,
        },
      ],
      items: target.items.map((line) => ({
        skuLabel: line.namaBarang,
        codeLabel: `BC: ${line.barcode || '—'} · PLU: ${line.plu || '—'}`,
        qtyLabel: `${line.qty.toLocaleString('id-ID')} pcs`,
        extraLabel: 'Masuk Sales · SOH berkurang',
      })),
      warnings: [
        'Tindakan ini menambahkan catatan ke menu Penjualan dan mengurangi SOH Dashboard tanpa menambah OUT lagi.',
      ],
      confirmLabel: 'Jadikan Penjualan',
      confirmTone: 'emerald',
      onConfirm: () => {
        const result = onConvertKeepToSale({
          keepId: target.id,
          channel: saleChannel,
          paymentMethod: salePayment,
          unitPrice: parsedPrice,
          saleNotes: saleNotes.trim(),
        });
        setReviewPayload(null);
        if (result) {
          setFeedback({
            tone: 'emerald',
            message: `Keep ${target.referenceNo} berhasil dijadikan penjualan (${result.totalQty} pcs, ${result.invoiceCount} baris SKU). OUT tidak terpotong ganda.`,
          });
        }
      },
    });
  };

  const handleRequestCancelKeep = (keep: JastiperKeepRecord) => {
    setReviewPayload({
      title: 'Batalkan Keep & Kembalikan Stok',
      question: `Batalkan keep ${keep.jastiperName}?`,
      subtitle: `Stok sebanyak ${keep.totalQty.toLocaleString('id-ID')} pcs akan dikembalikan ke kolom Sisa (OUT tanggal ${keep.dateSlot} dikurangi).`,
      metadata: [
        { label: 'No. Keep', value: keep.referenceNo },
        { label: 'Jastiper', value: keep.jastiperName, emphasis: true },
        { label: 'Tanggal Hold (OUT)', value: keep.dateSlot },
        { label: 'Jumlah Kembali', value: `${keep.totalQty.toLocaleString('id-ID')} pcs`, emphasis: true },
      ],
      items: keep.items.map((line) => ({
        skuLabel: line.namaBarang,
        codeLabel: `BC: ${line.barcode || '—'} · PLU: ${line.plu || '—'}`,
        qtyLabel: `+${line.qty.toLocaleString('id-ID')} pcs`,
        extraLabel: 'Kembali ke Sisa',
      })),
      warnings: [
        'OUT pada slot tanggal keep akan dikurangi sesuai qty di atas sehingga barang kembali tersedia untuk dijual.',
      ],
      confirmLabel: 'Ya, Batal & Kembalikan Stok',
      confirmTone: 'red',
      onConfirm: () => {
        const ok = onCancelKeep(keep.id, 'Dibatalkan manual oleh admin');
        setReviewPayload(null);
        if (ok) {
          setFeedback({
            tone: 'amber',
            message: `Keep ${keep.referenceNo} dibatalkan. Stok ${keep.totalQty} pcs telah dikembalikan ke Sisa.`,
          });
        }
      },
    });
  };

  const renderStatusBadge = (keep: JastiperKeepRecord) => {
    if (keep.status === 'ACTIVE') {
      const overdue = isOverdue(keep.dueDate);
      return overdue ? (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold bg-amber-100 text-amber-900 border border-amber-300 rounded">
          <AlertTriangle className="w-3 h-3" />
          Lewat Batas Keep
        </span>
      ) : (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold bg-blue-50 text-blue-800 border border-blue-200 rounded">
          <CalendarClock className="w-3 h-3" />
          Keep Aktif
        </span>
      );
    }
    if (keep.status === 'SOLD') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 rounded">
          <CheckCircle2 className="w-3 h-3" />
          Sudah Terjual
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 rounded">
        <RotateCcw className="w-3 h-3" />
        Dibatalkan / Kembali
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
            Jastiper
          </h1>
          <p className="text-sm text-slate-600 mt-1 max-w-2xl">
            Amankan stok pesanan jastiper yang belum pasti dibayar. Saat disimpan,{' '}
            <span className="font-medium text-slate-800">Sisa</span> langsung berkurang agar tidak
            terjual ganda, sementara <span className="font-medium text-slate-800">Sales &amp; SOH</span>{' '}
            tetap utuh hingga dikonfirmasi terjual atau dibatalkan.
          </p>
        </div>
        {onOpenSales && (
          <button
            type="button"
            onClick={onOpenSales}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors self-start md:self-auto"
          >
            <ShoppingBag className="w-4 h-4 text-slate-500" />
            Lihat Menu Penjualan
          </button>
        )}
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-start justify-between gap-3 px-4 py-3 rounded-lg border text-xs ${
            feedback.tone === 'emerald'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : feedback.tone === 'amber'
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-slate-50 border-slate-200 text-slate-800'
          }`}
        >
          <div className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-0.5 opacity-60 hover:opacity-100"
            aria-label="Tutup pesan"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Keep Aktif (Belum Bayar)</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold font-mono tabular-nums text-blue-700">
              {kpi.activeQty.toLocaleString('id-ID')}
            </span>
            <span className="text-xs text-slate-500">
              pcs · {kpi.activeCount} transaksi
            </span>
          </div>
          {kpi.overdueCount > 0 && (
            <div className="mt-1.5 text-[11px] font-medium text-amber-700">
              {kpi.overdueCount} keep melewati batas tanggal
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Sudah Jadi Penjualan</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold font-mono tabular-nums text-emerald-700">
              {kpi.soldQty.toLocaleString('id-ID')}
            </span>
            <span className="text-xs text-slate-500">
              pcs · {kpi.soldCount} transaksi
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Dibatalkan / Kembali ke Stok</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold font-mono tabular-nums text-slate-700">
              {kpi.cancelledQty.toLocaleString('id-ID')}
            </span>
            <span className="text-xs text-slate-500">
              pcs · {kpi.cancelledCount} transaksi
            </span>
          </div>
        </div>
      </div>

      {/* Main Split Grid: Create Form (Left) + Ledger (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Create Keep Form */}
        <form
          onSubmit={handleOpenCreateReview}
          className="xl:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BookmarkCheck className="w-4 h-4 text-blue-700" />
              <h2 className="text-sm font-semibold text-slate-900">Catat Keep / Booking Baru</h2>
            </div>
            {selectedEntries.length > 0 && (
              <span className="text-xs font-mono tabular-nums font-semibold text-blue-800 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                {selectedEntries.length} SKU · {selectedTotalQty.toLocaleString('id-ID')} pcs
              </span>
            )}
          </div>

          <div className="p-5 space-y-4">
            {/* Jastiper metadata */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-1">
                  <User className="w-3.5 h-3.5 text-slate-400" />
                  Nama Jastiper <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={jastiperName}
                  onChange={(e) => setJastiperName(e.target.value)}
                  placeholder="Misal: Kak Rina Jastip"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-1">
                  <Phone className="w-3.5 h-3.5 text-slate-400" />
                  No. WA / Kontak (opsional)
                </label>
                <input
                  type="text"
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  placeholder="Misal: 0812-xxxx-xxxx"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Tanggal Hold (masuk kolom OUT)
                </label>
                <select
                  value={dateSlot}
                  onChange={(e) => setDateSlot(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  {dateConfig.outDates.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                  <option value="__custom__">+ Pilih Tanggal Lain...</option>
                </select>
                {dateSlot === '__custom__' && (
                  <input
                    type="date"
                    value={customDateIso}
                    onChange={(e) => setCustomDateIso(e.target.value)}
                    className="mt-1.5 w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Batas Keep / Follow-up (opsional)
                </label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-1">
                <FileText className="w-3.5 h-3.5 text-slate-400" />
                Catatan (opsional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Misal: Ambil sore hari / tunggu konfirmasi buyer luar kota"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            {/* Multi-SKU Selector */}
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="p-3 bg-slate-50 border-b border-slate-200 space-y-2.5">
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={skuSearch}
                      onChange={(e) => setSkuSearch(e.target.value)}
                      placeholder="Cari nama barang, barcode, PLU..."
                      className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                    />
                    {skuSearch && (
                      <button
                        type="button"
                        onClick={() => setSkuSearch('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                        aria-label="Hapus pencarian"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <select
                    value={brandFilter}
                    onChange={(e) => setBrandFilter(e.target.value)}
                    className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 sm:w-44"
                  >
                    <option value="ALL">Semua Brand ({computedItems.length})</option>
                    {brandOptions.map((opt) => (
                      <option key={opt.brand} value={opt.brand}>
                        {opt.brand} ({opt.count})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700">
                      <input
                        type="checkbox"
                        checked={onlyAvailable}
                        onChange={(e) => setOnlyAvailable(e.target.checked)}
                        className="rounded border-slate-300 text-blue-600"
                      />
                      Sisa &gt; 0
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700">
                      <input
                        type="checkbox"
                        checked={onlySelected}
                        onChange={(e) => setOnlySelected(e.target.checked)}
                        className="rounded border-slate-300 text-blue-600"
                      />
                      Dipilih ({selectedEntries.length})
                    </label>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSelectAllFiltered}
                      className="text-blue-700 hover:underline font-medium"
                    >
                      Centang Tampil
                    </button>
                    {selectedEntries.length > 0 && (
                      <button
                        type="button"
                        onClick={handleClearSelection}
                        className="text-slate-500 hover:text-slate-800"
                      >
                        Kosongkan
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="max-h-72 overflow-y-auto stock-scroll">
                {filteredItems.length === 0 ? (
                  <div className="py-8 px-4 text-center text-xs text-slate-500">
                    Tidak ada barang yang cocok dengan filter saat ini.
                  </div>
                ) : (
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="sticky top-0 bg-white border-b border-slate-200 z-10 text-[11px] text-slate-500">
                      <tr>
                        <th className="py-2 px-2.5 w-9 text-center">Pilih</th>
                        <th className="py-2 px-2.5">Barang</th>
                        <th className="py-2 px-2.5 text-right whitespace-nowrap">Sisa</th>
                        <th className="py-2 px-2.5 text-right w-24">Qty Keep</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredItems.map((item) => {
                        const qty = selectedQtyMap[item.id] || 0;
                        const checked = qty > 0;
                        const over = checked && qty > item.sisa;
                        return (
                          <tr
                            key={item.id}
                            className={
                              over
                                ? 'bg-amber-50/70'
                                : checked
                                ? 'bg-blue-50/40'
                                : 'hover:bg-slate-50/70'
                            }
                          >
                            <td className="py-2 px-2.5 text-center">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => toggleItemSelection(item, e.target.checked)}
                                className="rounded border-slate-300 text-blue-600 cursor-pointer"
                              />
                            </td>
                            <td className="py-2 px-2.5">
                              <div className="font-medium text-slate-900 leading-snug">
                                {item.namaBarang}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500">
                                {item.barcode || '—'} · {item.plu || '—'}
                              </div>
                            </td>
                            <td
                              className={`py-2 px-2.5 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                                item.sisa <= 0 ? 'text-red-600' : 'text-slate-700'
                              }`}
                            >
                              {item.sisa.toLocaleString('id-ID')}
                            </td>
                            <td className="py-2 px-2.5 text-right">
                              <input
                                type="number"
                                min={0}
                                value={qty > 0 ? qty : ''}
                                placeholder="0"
                                onChange={(e) => setItemQty(item.id, e.target.value)}
                                className={`w-20 px-2 py-1 text-right font-mono tabular-nums text-xs border rounded focus:outline-none ${
                                  over
                                    ? 'border-amber-500 bg-amber-50 text-amber-900'
                                    : checked
                                    ? 'border-blue-500 bg-white text-slate-900'
                                    : 'border-slate-300 bg-white text-slate-800'
                                }`}
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>

            {overdrawnEntries.length > 0 && (
              <label className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowOverdraw}
                  onChange={(e) => setAllowOverdraw(e.target.checked)}
                  className="mt-0.5 rounded border-amber-400 text-amber-600"
                />
                <span>
                  Izinkan override: <strong>{overdrawnEntries.length} SKU</strong> memiliki qty keep
                  lebih besar dari Sisa saat ini.
                </span>
              </label>
            )}

            {formError && (
              <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <div className="text-xs text-slate-600">
                {selectedEntries.length > 0 ? (
                  <>
                    Total dipilih:{' '}
                    <span className="font-mono font-semibold text-slate-900">
                      {selectedTotalQty.toLocaleString('id-ID')} pcs
                    </span>{' '}
                    ({selectedEntries.length} SKU)
                  </>
                ) : (
                  'Centang barang dan isi qty untuk di-keep.'
                )}
              </div>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <BookmarkCheck className="w-4 h-4" />
                Simpan ke Jastiper
              </button>
            </div>
          </div>
        </form>

        {/* Keep Ledger / Daftar Booking */}
        <div className="xl:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Filter className="w-4 h-4 text-slate-500" />
                <h2 className="text-sm font-semibold text-slate-900">Daftar Keep &amp; Booking</h2>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {filteredKeeps.length} dari {keeps.length}
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'ALL', label: `Semua (${keeps.length})` },
                  { id: 'ACTIVE', label: `Keep Aktif (${kpi.activeCount})` },
                  { id: 'SOLD', label: `Terjual (${kpi.soldCount})` },
                  { id: 'CANCELLED', label: `Dibatalkan (${kpi.cancelledCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors ${
                    statusFilter === tab.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Cari nama jastiper, kode keep, atau barang..."
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
              {historySearch && (
                <button
                  type="button"
                  onClick={() => setHistorySearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  aria-label="Hapus pencarian riwayat"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="divide-y divide-slate-200 max-h-[640px] overflow-y-auto stock-scroll">
            {filteredKeeps.length === 0 ? (
              <div className="py-14 px-6 text-center">
                <BookmarkCheck className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <div className="text-sm font-medium text-slate-700">
                  {keeps.length === 0
                    ? 'Belum ada keep / booking jastiper'
                    : 'Tidak ada data yang cocok dengan filter'}
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  {keeps.length === 0
                    ? 'Gunakan formulir di sebelah kiri untuk mengamankan stok jastiper tanpa langsung masuk Penjualan.'
                    : 'Coba ubah tab status atau kata kunci pencarian.'}
                </p>
              </div>
            ) : (
              filteredKeeps.map((keep) => {
                const isExpanded = expandedKeepId === keep.id;
                return (
                  <div key={keep.id} className="p-4 space-y-3 hover:bg-slate-50/40">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900">
                            {keep.jastiperName}
                          </span>
                          {renderStatusBadge(keep)}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                          <span className="font-mono">{keep.referenceNo}</span>
                          <span>Hold OUT: {keep.dateSlot}</span>
                          {keep.dueDate && <span>Batas: {formatDateOnly(keep.dueDate)}</span>}
                          {keep.contact && <span>WA: {keep.contact}</span>}
                        </div>
                        {keep.notes && (
                          <div className="mt-1 text-xs text-slate-600 italic">{keep.notes}</div>
                        )}
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-base font-semibold font-mono tabular-nums text-slate-900">
                          {keep.totalQty.toLocaleString('id-ID')} pcs
                        </div>
                        <div className="text-[11px] text-slate-500">{keep.items.length} SKU</div>
                      </div>
                    </div>

                    {/* Action / Toggle Row */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setExpandedKeepId(isExpanded ? null : keep.id)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                      >
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                        {isExpanded ? 'Sembunyikan Rincian' : 'Lihat Rincian Barang'}
                      </button>

                      <div className="flex flex-wrap items-center gap-2">
                        {keep.status === 'ACTIVE' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleRequestCancelKeep(keep)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Batal &amp; Kembalikan
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenConvertModal(keep)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
                            >
                              <ShoppingBag className="w-3.5 h-3.5" />
                              Jadikan Penjualan
                            </button>
                          </>
                        )}
                        {keep.status !== 'ACTIVE' && onDeleteKeep && (
                          <button
                            type="button"
                            onClick={() => {
                              setReviewPayload({
                                title: 'Hapus Riwayat Keep',
                                question: `Hapus catatan riwayat ${keep.referenceNo}?`,
                                subtitle:
                                  'Ini hanya menghapus arsip riwayat keep ini, tidak mengubah angka stok atau penjualan.',
                                confirmLabel: 'Hapus Riwayat',
                                confirmTone: 'red',
                                onConfirm: () => {
                                  onDeleteKeep(keep.id);
                                  setReviewPayload(null);
                                },
                              });
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-500 hover:text-red-700 rounded"
                          >
                            <Trash2 className="w-3 h-3" />
                            Hapus Arsip
                          </button>
                        )}
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
                        <table className="w-full border-collapse text-left text-xs">
                          <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                            <tr>
                              <th className="py-1.5 px-3">Barang</th>
                              <th className="py-1.5 px-3">Kode</th>
                              <th className="py-1.5 px-3 text-right">Qty</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {keep.items.map((line) => (
                              <tr key={`${keep.id}-${line.itemId}`}>
                                <td className="py-1.5 px-3 font-medium text-slate-800">
                                  {line.namaBarang}
                                </td>
                                <td className="py-1.5 px-3 font-mono text-[11px] text-slate-500">
                                  {line.plu || line.barcode || '—'}
                                </td>
                                <td className="py-1.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                                  {line.qty.toLocaleString('id-ID')}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        <div className="px-3 py-2 bg-slate-50/70 border-t border-slate-200 text-[11px] text-slate-500 flex flex-wrap justify-between gap-2">
                          <span>Dibuat: {formatDateTime(keep.createdAt)}</span>
                          {keep.resolvedAt && (
                            <span>
                              {keep.status === 'SOLD' ? 'Terjual' : 'Dibatalkan'}:{' '}
                              {formatDateTime(keep.resolvedAt)}
                              {keep.resolvedChannel ? ` · ${CHANNEL_LABELS[keep.resolvedChannel]}` : ''}
                              {keep.resolvedPaymentMethod
                                ? ` · ${PAYMENT_LABELS[keep.resolvedPaymentMethod]}`
                                : ''}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Convert to Sale Modal */}
      {convertingKeep && (
        <div
          className="fixed inset-0 z-[65] bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setConvertingKeep(null);
          }}
        >
          <form
            onSubmit={handleConfirmConvertSubmit}
            className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-emerald-700">Realisasi Penjualan</div>
                <h3 className="text-base font-semibold text-slate-900 mt-0.5">
                  {convertingKeep.jastiperName}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {convertingKeep.referenceNo} · {convertingKeep.items.length} SKU ·{' '}
                  {convertingKeep.totalQty.toLocaleString('id-ID')} pcs
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConvertingKeep(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900">
                Stok sudah diamankan di OUT ({convertingKeep.dateSlot}). Melanjutkan akan mencatat
                Penjualan &amp; mengurangi SOH <strong>tanpa</strong> memotong OUT lagi.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Kanal Penjualan</label>
                  <select
                    value={saleChannel}
                    onChange={(e) => setSaleChannel(e.target.value as SaleChannel)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  >
                    <option value="GROSIR">Jastiper / Grosir</option>
                    <option value="WHATSAPP">WhatsApp / Order</option>
                    <option value="KASIR_TOKO">Kasir Toko / Booth</option>
                    <option value="MARKETPLACE">Marketplace</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Metode Bayar</label>
                  <select
                    value={salePayment}
                    onChange={(e) => setSalePayment(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  >
                    <option value="TRANSFER">Transfer</option>
                    <option value="QRIS">QRIS</option>
                    <option value="TUNAI">Tunai</option>
                    <option value="KARTU">Kartu / EDC</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Harga Satuan Rata-rata (opsional, Rp)
                </label>
                <input
                  type="number"
                  min={0}
                  value={saleUnitPrice}
                  onChange={(e) => setSaleUnitPrice(e.target.value)}
                  placeholder="Kosongkan bila tidak perlu nominal"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-mono focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Catatan Penjualan</label>
                <input
                  type="text"
                  value={saleNotes}
                  onChange={(e) => setSaleNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConvertingKeep(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                Lanjut Konfirmasi
              </button>
            </div>
          </form>
        </div>
      )}

      <InputReviewModal review={reviewPayload} onClose={() => setReviewPayload(null)} />
    </div>
  );
};
