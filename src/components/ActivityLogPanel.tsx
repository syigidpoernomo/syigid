import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Camera,
  Cloud,
  Download,
  History,
  KeyRound,
  PackageCheck,
  PackageMinus,
  Palette,
  Search,
  Settings2,
  Trash2,
  Truck,
} from 'lucide-react';
import type { AuditLogEntry } from '../types/multiStorage';
import type { LocalActivityCategory, LocalActivityEntry } from '../utils/activityLog';

interface ActivityLogPanelProps {
  cloudLogs: AuditLogEntry[];
  localLogs: LocalActivityEntry[];
  isCloudSignedIn: boolean;
  onClearLocalLogs?: () => void;
  cloudError?: string | null;
}

type SourceFilter = 'ALL' | 'CLOUD' | 'LOCAL';

interface UnifiedActivityRow {
  id: string;
  source: 'CLOUD' | 'LOCAL';
  timestamp: string;
  category: string;
  title: string;
  detail: string;
  actorName: string;
  actorRole: string;
  refNo: string;
}

const ACTION_LABEL_MAP: Record<string, string> = {
  STOCK_IN: 'Stok Masuk',
  STOCK_OUT: 'Stok Keluar',
  STOCK_ADJUSTMENT: 'Koreksi Stok',
  TRANSFER_DISPATCH: 'Kirim Transfer',
  TRANSFER_RECEIVE: 'Terima Transfer',
  DISCREPANCY_RESOLVE: 'Selesai Selisih',
  TRANSFER_CANCEL: 'Batal Transfer',
  BOOTH_CHANGE: 'Ubah Booth',
  ROLE_CHANGE: 'Ubah Role',
  EVENT_CHANGE: 'Ubah Event',
  EVENT_CLOSING: 'Tutup Event',
  RESI_DRAFT: 'Draft Resi',
  RETURN_DISPATCH: 'Kirim Retur',
  RETURN_RECEIVE: 'Terima Retur',
  POST_CLOSE_CORRECTION: 'Koreksi Pasca Tutup',
  OUTBOUND: 'Barang Keluar',
  SHIPMENT: 'Pengiriman',
  RECEIPT: 'Penerimaan',
  POD_PHOTO: 'Foto Serah Terima',
  STATUS_PIN: 'Ubah Status (PIN)',
  APPEARANCE: 'Tampilan & Lobby',
  SYSTEM: 'Sistem',
};

function renderCategoryIcon(category: string) {
  switch (category) {
    case 'POD_PHOTO':
      return <Camera className="w-3.5 h-3.5 text-emerald-700" />;
    case 'STATUS_PIN':
      return <KeyRound className="w-3.5 h-3.5 text-amber-700" />;
    case 'SHIPMENT':
    case 'TRANSFER_DISPATCH':
    case 'RETURN_DISPATCH':
      return <Truck className="w-3.5 h-3.5 text-blue-700" />;
    case 'RECEIPT':
    case 'TRANSFER_RECEIVE':
    case 'RETURN_RECEIVE':
      return <PackageCheck className="w-3.5 h-3.5 text-emerald-700" />;
    case 'OUTBOUND':
    case 'STOCK_OUT':
      return <PackageMinus className="w-3.5 h-3.5 text-amber-700" />;
    case 'APPEARANCE':
      return <Palette className="w-3.5 h-3.5 text-indigo-700" />;
    default:
      return <Settings2 className="w-3.5 h-3.5 text-slate-600" />;
  }
}

function formatDateTimeId(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso || '—';
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ActivityLogPanel: React.FC<ActivityLogPanelProps> = ({
  cloudLogs,
  localLogs,
  isCloudSignedIn,
  onClearLocalLogs,
  cloudError,
}) => {
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [queryText, setQueryText] = useState('');

  const unifiedRows = useMemo<UnifiedActivityRow[]>(() => {
    const cloudMapped: UnifiedActivityRow[] = cloudLogs.map((l) => {
      const qtyInfo =
        l.deltaPhysical !== 0
          ? ` (${l.deltaPhysical > 0 ? `+${l.deltaPhysical}` : l.deltaPhysical} pcs)`
          : '';
      return {
        id: `cloud-${l.id}`,
        source: 'CLOUD',
        timestamp: l.timestamp || '',
        category: l.actionType,
        title: `${ACTION_LABEL_MAP[l.actionType] || l.actionType}${
          l.productName ? ` · ${l.productName}` : ''
        }${qtyInfo}`,
        detail: [l.locationName, l.reason].filter(Boolean).join(' — '),
        actorName: l.actorName || 'User',
        actorRole: l.actorRole || '-',
        refNo: l.referenceDocNumber || '',
      };
    });

    const localMapped: UnifiedActivityRow[] = localLogs.map((l) => ({
      id: `local-${l.id}`,
      source: 'LOCAL',
      timestamp: l.timestamp,
      category: l.category,
      title: l.title,
      detail: l.detail,
      actorName: l.actorName || 'Operasional',
      actorRole: l.actorRole || '-',
      refNo: l.refNo || '',
    }));

    return [...cloudMapped, ...localMapped].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }, [cloudLogs, localLogs]);

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    for (const r of unifiedRows) set.add(r.category);
    return Array.from(set).sort();
  }, [unifiedRows]);

  const filteredRows = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return unifiedRows.filter((row) => {
      if (sourceFilter !== 'ALL' && row.source !== sourceFilter) return false;
      if (categoryFilter !== 'ALL' && row.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        row.title.toLowerCase().includes(q) ||
        row.detail.toLowerCase().includes(q) ||
        row.actorName.toLowerCase().includes(q) ||
        row.refNo.toLowerCase().includes(q)
      );
    });
  }, [unifiedRows, sourceFilter, categoryFilter, queryText]);

  const handleExportExcel = () => {
    if (filteredRows.length === 0) return;
    const rows: Array<Array<string>> = [
      ['WAKTU', 'SUMBER', 'KATEGORI', 'JUDUL AKTIVITAS', 'RINCIAN', 'NO. REF', 'PELAKU', 'PERAN'],
      ...filteredRows.map((r) => [
        formatDateTimeId(r.timestamp),
        r.source === 'CLOUD' ? 'Cloud Audit' : 'Aktivitas App',
        ACTION_LABEL_MAP[r.category] || r.category,
        r.title,
        r.detail,
        r.refNo,
        r.actorName,
        r.actorRole,
      ]),
    ];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [
      { wch: 20 },
      { wch: 14 },
      { wch: 18 },
      { wch: 32 },
      { wch: 36 },
      { wch: 18 },
      { wch: 20 },
      { wch: 18 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'LOG AKTIVITAS');
    XLSX.writeFile(wb, `LOG_AKTIVITAS_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Log Aktivitas &amp; Audit</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Rekam jejak perubahan stok, pengiriman, foto bukti serah terima, ubah status dengan PIN,
                dan pengaturan tampilan.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onClearLocalLogs && localLogs.length > 0 && (
              <button
                type="button"
                onClick={onClearLocalLogs}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Bersihkan Log Lokal
              </button>
            )}
            <button
              type="button"
              disabled={filteredRows.length === 0}
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-300 rounded-lg hover:bg-emerald-100 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              Ekspor Excel
            </button>
          </div>
        </div>

        {cloudError && (
          <div className="px-3.5 py-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
            Catatan Cloud Audit sementara belum termuat: {cloudError}
          </div>
        )}

        {/* Filter bar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-0.5 bg-slate-100 rounded-lg">
              {(
                [
                  ['ALL', `Semua (${unifiedRows.length})`],
                  ['CLOUD', `Cloud (${cloudLogs.length})`],
                  ['LOCAL', `Perangkat (${localLogs.length})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSourceFilter(key)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    sourceFilter === key
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as LocalActivityCategory | string)}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            >
              <option value="ALL">Semua Kategori</option>
              {availableCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {ACTION_LABEL_MAP[cat] || cat}
                </option>
              ))}
            </select>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Cari aktivitas, no. ref, atau pelaku..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600"
            />
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredRows.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <History className="w-7 h-7 text-slate-300 mx-auto" />
            <div className="text-sm font-medium text-slate-800">Belum ada log aktivitas</div>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              {isCloudSignedIn
                ? 'Setiap mutasi stok, pengiriman, foto bukti serah terima, dan perubahan penting akan otomatis tercatat di sini.'
                : 'Aktivitas operasional di perangkat ini akan otomatis tercatat di sini. Masuk dengan akun Google untuk melihat Cloud Audit lintas perangkat.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2.5 px-4 whitespace-nowrap">Waktu</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Kategori</th>
                  <th className="py-2.5 px-3">Aktivitas &amp; Rincian</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">No. Ref</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Pelaku</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70 align-top">
                    <td className="py-2.5 px-4 whitespace-nowrap font-mono text-[11px] text-slate-600">
                      <div>{formatDateTimeId(row.timestamp)}</div>
                      <div className="mt-0.5 inline-flex items-center gap-1 text-[10px] text-slate-400">
                        {row.source === 'CLOUD' ? (
                          <>
                            <Cloud className="w-3 h-3 text-blue-500" />
                            Cloud Audit
                          </>
                        ) : (
                          'Perangkat'
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-[11px] font-medium text-slate-800">
                        {renderCategoryIcon(row.category)}
                        {ACTION_LABEL_MAP[row.category] || row.category}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-900">{row.title}</div>
                      {row.detail && (
                        <div className="text-[11px] text-slate-500 mt-0.5">{row.detail}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px] text-slate-700">
                      {row.refNo || '—'}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <div className="font-medium text-slate-800">{row.actorName}</div>
                      <div className="text-[10px] text-slate-500">{row.actorRole}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
