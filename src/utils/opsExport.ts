import * as XLSX from 'xlsx';
import type {
  BoothReceiptRecord,
  CourierShipment,
  OutboundRecord,
  SaleRecord,
  TransporterTaskType,
} from '../types/stock';

export type RecapRange = 'DAILY' | 'WEEKLY' | 'ALL';

const TASK_LABEL_MAP: Record<TransporterTaskType, string> = {
  KIRIM_BARANG: 'Kirim Stok (Surat Jalan)',
  KIRIM_NON_STOK: 'Kirim Non-Stok / Lainnya',
  AMBIL_BARANG: 'Ambil Barang',
  ANTAR_ORANG: 'Antar Orang',
};

function isInRange(iso: string, range: RecapRange): boolean {
  if (range === 'ALL') return true;
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return false;
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (range === 'DAILY') {
    return ts >= startOfToday;
  }
  const sevenDaysAgo = startOfToday - 6 * 24 * 60 * 60 * 1000;
  return ts >= sevenDaysAgo;
}

function getRangeTag(range: RecapRange): string {
  const dateStr = new Date().toISOString().slice(0, 10);
  if (range === 'DAILY') return `HARIAN_${dateStr}`;
  if (range === 'WEEKLY') return `MINGGUAN_${dateStr}`;
  return `SEMUA_${dateStr}`;
}

function getShipmentKm(s: CourierShipment): number {
  if (typeof s.distanceKm === 'number' && Number.isFinite(s.distanceKm) && s.distanceKm >= 0) {
    return s.distanceKm;
  }
  if (typeof s.kmStart === 'number' && typeof s.kmEnd === 'number' && s.kmEnd >= s.kmStart) {
    return Number((s.kmEnd - s.kmStart).toFixed(1));
  }
  if (typeof s.distanceMeters === 'number' && s.distanceMeters > 0) {
    return Number((s.distanceMeters / 1000).toFixed(1));
  }
  return 0;
}

export function exportTransporterRecapExcel(shipments: CourierShipment[], range: RecapRange): number {
  const filtered = shipments.filter((s) => isInRange(s.createdAt, range));
  if (filtered.length === 0) return 0;

  interface CourierBucket {
    name: string;
    totalTrips: number;
    totalKm: number;
    kmByTask: Record<TransporterTaskType, number>;
    completedTrips: number;
  }

  const map = new Map<string, CourierBucket>();
  for (const s of filtered) {
    const key = (s.courierName || 'Tanpa Nama').trim() || 'Tanpa Nama';
    const task: TransporterTaskType =
      s.taskType && TASK_LABEL_MAP[s.taskType] ? s.taskType : 'KIRIM_BARANG';
    const km = getShipmentKm(s);
    const existing = map.get(key) || {
      name: key,
      totalTrips: 0,
      totalKm: 0,
      kmByTask: {
        KIRIM_BARANG: 0,
        KIRIM_NON_STOK: 0,
        AMBIL_BARANG: 0,
        ANTAR_ORANG: 0,
      },
      completedTrips: 0,
    };
    existing.totalTrips += 1;
    existing.totalKm = Number((existing.totalKm + km).toFixed(1));
    existing.kmByTask[task] = Number((existing.kmByTask[task] + km).toFixed(1));
    if (s.status === 'SELESAI') existing.completedTrips += 1;
    map.set(key, existing);
  }

  const summaryRows: Array<Array<string | number>> = [
    [
      'TRANSPORTER / KURIR',
      'TOTAL TUGAS',
      'SELESAI',
      'TOTAL KM',
      'KM KIRIM STOK (SJ)',
      'KM KIRIM NON-STOK',
      'KM AMBIL BARANG',
      'KM ANTAR ORANG',
    ],
    ...Array.from(map.values())
      .sort((a, b) => b.totalKm - a.totalKm || a.name.localeCompare(b.name, 'id-ID'))
      .map((b) => [
        b.name,
        b.totalTrips,
        b.completedTrips,
        b.totalKm,
        b.kmByTask.KIRIM_BARANG,
        b.kmByTask.KIRIM_NON_STOK,
        b.kmByTask.AMBIL_BARANG,
        b.kmByTask.ANTAR_ORANG,
      ]),
  ];

  const detailRows: Array<Array<string | number>> = [
    [
      'TANGGAL',
      'NO RESI',
      'TRANSPORTER',
      'KENDARAAN',
      'JENIS TUGAS',
      'KETERANGAN',
      'ASAL',
      'TUJUAN',
      'KM AWAL',
      'KM AKHIR',
      'JARAK (KM)',
      'STATUS',
    ],
    ...filtered.map((s) => {
      const task: TransporterTaskType =
        s.taskType && TASK_LABEL_MAP[s.taskType] ? s.taskType : 'KIRIM_BARANG';
      return [
        new Date(s.createdAt).toLocaleString('id-ID'),
        s.resi,
        s.courierName,
        s.vehicleLabel || '',
        TASK_LABEL_MAP[task],
        s.taskNote || '',
        s.origin?.name || '',
        s.destination?.name || '',
        s.kmStart ?? '',
        s.kmEnd ?? '',
        getShipmentKm(s),
        s.status,
      ];
    }),
  ];

  const wb = XLSX.utils.book_new();
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [
    { wch: 24 },
    { wch: 13 },
    { wch: 10 },
    { wch: 12 },
    { wch: 18 },
    { wch: 18 },
    { wch: 16 },
    { wch: 16 },
  ];
  const wsDetail = XLSX.utils.aoa_to_sheet(detailRows);
  wsDetail['!cols'] = [
    { wch: 20 },
    { wch: 18 },
    { wch: 20 },
    { wch: 16 },
    { wch: 24 },
    { wch: 24 },
    { wch: 22 },
    { wch: 22 },
    { wch: 10 },
    { wch: 10 },
    { wch: 12 },
    { wch: 18 },
  ];

  XLSX.utils.book_append_sheet(wb, wsSummary, 'REKAP KURIR');
  XLSX.utils.book_append_sheet(wb, wsDetail, 'DETAIL PENGIRIMAN');
  XLSX.writeFile(wb, `REKAP_KURIR_${getRangeTag(range)}.xlsx`);
  return filtered.length;
}

export function exportOutboundRecapExcel(outbounds: OutboundRecord[], range: RecapRange): number {
  const filtered = outbounds.filter((o) => isInRange(o.createdAt, range));
  if (filtered.length === 0) return 0;

  const docMap = new Map<
    string,
    {
      refNo: string;
      dateSlot: string;
      recipient: string;
      skuCount: number;
      totalQty: number;
      notes: string;
      createdAt: string;
    }
  >();

  for (const o of filtered) {
    const ref = (o.referenceNo || '-').trim();
    const cur = docMap.get(ref);
    if (cur) {
      cur.skuCount += 1;
      cur.totalQty += Number(o.qty) || 0;
    } else {
      docMap.set(ref, {
        refNo: ref,
        dateSlot: o.dateSlot || '',
        recipient: o.recipient || '',
        skuCount: 1,
        totalQty: Number(o.qty) || 0,
        notes: o.notes || '',
        createdAt: o.createdAt,
      });
    }
  }

  const summaryRows: Array<Array<string | number>> = [
    ['NO. DOKUMEN / SJ', 'TANGGAL', 'SLOT OUT', 'PENERIMA', 'JUMLAH SKU', 'TOTAL QTY (PCS)', 'CATATAN'],
    ...Array.from(docMap.values()).map((d) => [
      d.refNo,
      new Date(d.createdAt).toLocaleString('id-ID'),
      d.dateSlot,
      d.recipient,
      d.skuCount,
      d.totalQty,
      d.notes,
    ]),
  ];

  const detailRows: Array<Array<string | number>> = [
    ['NO. DOKUMEN', 'TANGGAL', 'SLOT OUT', 'BARCODE', 'PLU', 'NAMA BARANG', 'QTY', 'PENERIMA', 'CATATAN'],
    ...filtered.map((o) => [
      o.referenceNo,
      new Date(o.createdAt).toLocaleString('id-ID'),
      o.dateSlot,
      o.barcode || '',
      o.plu || '',
      o.namaBarang,
      o.qty,
      o.recipient,
      o.notes || '',
    ]),
  ];

  const wb = XLSX.utils.book_new();
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [
    { wch: 20 },
    { wch: 20 },
    { wch: 12 },
    { wch: 24 },
    { wch: 12 },
    { wch: 16 },
    { wch: 28 },
  ];
  const wsDetail = XLSX.utils.aoa_to_sheet(detailRows);
  wsDetail['!cols'] = [
    { wch: 20 },
    { wch: 20 },
    { wch: 12 },
    { wch: 16 },
    { wch: 12 },
    { wch: 30 },
    { wch: 10 },
    { wch: 22 },
    { wch: 24 },
  ];

  XLSX.utils.book_append_sheet(wb, wsSummary, 'REKAP SURAT JALAN');
  XLSX.utils.book_append_sheet(wb, wsDetail, 'DETAIL SKU KELUAR');
  XLSX.writeFile(wb, `REKAP_BARANG_KELUAR_${getRangeTag(range)}.xlsx`);
  return filtered.length;
}

export function exportBoothRecapExcel(params: {
  booths: Array<{ id: string; name: string }>;
  boothReceipts: BoothReceiptRecord[];
  salesRecords: SaleRecord[];
  range: RecapRange;
}): number {
  const { booths, boothReceipts, salesRecords, range } = params;
  const filteredReceipts = boothReceipts.filter((r) => isInRange(r.receivedAt, range));
  const filteredSales = salesRecords.filter((s) => isInRange(s.createdAt, range));
  if (filteredReceipts.length === 0 && filteredSales.length === 0 && booths.length === 0) return 0;

  const boothMap = new Map<
    string,
    {
      boothName: string;
      receiptCount: number;
      qtyReceived: number;
      salesCount: number;
      qtySold: number;
      revenue: number;
    }
  >();

  for (const b of booths) {
    boothMap.set(b.id, {
      boothName: b.name,
      receiptCount: 0,
      qtyReceived: 0,
      salesCount: 0,
      qtySold: 0,
      revenue: 0,
    });
  }

  for (const r of filteredReceipts) {
    const cur = boothMap.get(r.boothId) || {
      boothName: r.boothName || r.boothId,
      receiptCount: 0,
      qtyReceived: 0,
      salesCount: 0,
      qtySold: 0,
      revenue: 0,
    };
    cur.receiptCount += 1;
    cur.qtyReceived += r.items.reduce((sum, it) => sum + (Number(it.qtyReceived) || 0), 0);
    boothMap.set(r.boothId, cur);
  }

  for (const s of filteredSales) {
    const key = `__channel_${s.channel || 'UMUM'}`;
    const cur = boothMap.get(key) || {
      boothName: `Penjualan (${s.channel || 'Umum'})`,
      receiptCount: 0,
      qtyReceived: 0,
      salesCount: 0,
      qtySold: 0,
      revenue: 0,
    };
    cur.salesCount += 1;
    cur.qtySold += Number(s.qty) || 0;
    cur.revenue += Number(s.totalAmount) || 0;
    boothMap.set(key, cur);
  }

  const summaryRows: Array<Array<string | number>> = [
    ['BOOTH / LOKASI', 'PENERIMAAN (DOK)', 'QTY DITERIMA', 'TRANSAKSI JUAL', 'QTY TERJUAL', 'OMZET (RP)'],
    ...Array.from(boothMap.values()).map((b) => [
      b.boothName,
      b.receiptCount,
      b.qtyReceived,
      b.salesCount,
      b.qtySold,
      b.revenue,
    ]),
  ];

  const receiptDetailRows: Array<Array<string | number>> = [
    ['TANGGAL TERIMA', 'BOOTH', 'NO REF', 'SUMBER', 'PENERIMA', 'TOTAL QTY'],
    ...filteredReceipts.map((r) => [
      new Date(r.receivedAt).toLocaleString('id-ID'),
      r.boothName,
      r.referenceNo,
      r.sourceType,
      r.receivedByName,
      r.items.reduce((sum, it) => sum + (Number(it.qtyReceived) || 0), 0),
    ]),
  ];

  const wb = XLSX.utils.book_new();
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 26 }, { wch: 16 }, { wch: 14 }, { wch: 15 }, { wch: 14 }, { wch: 16 }];
  const wsReceipt = XLSX.utils.aoa_to_sheet(receiptDetailRows);
  wsReceipt['!cols'] = [{ wch: 20 }, { wch: 22 }, { wch: 18 }, { wch: 16 }, { wch: 18 }, { wch: 12 }];

  XLSX.utils.book_append_sheet(wb, wsSummary, 'REKAP PER BOOTH');
  XLSX.utils.book_append_sheet(wb, wsReceipt, 'PENERIMAAN BOOTH');
  XLSX.writeFile(wb, `REKAP_BOOTH_${getRangeTag(range)}.xlsx`);
  return Math.max(filteredReceipts.length + filteredSales.length, booths.length);
}
