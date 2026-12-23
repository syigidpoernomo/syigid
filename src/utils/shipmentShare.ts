import type { CourierShipment, ShipmentStatus } from '../types/stock';

const STATUS_LABEL_MAP: Record<ShipmentStatus, string> = {
  DISIAPKAN: 'Disiapkan',
  DALAM_PERJALANAN: 'Dalam Perjalanan',
  TIBA_TUJUAN: 'Menunggu Diterima PIC',
  SELESAI: 'Selesai',
};

const TASK_LABEL_MAP: Record<string, string> = {
  KIRIM_BARANG: 'Kirim Stok (Surat Jalan)',
  KIRIM_NON_STOK: 'Kirim Non-Stok / Lainnya',
  AMBIL_BARANG: 'Ambil Barang',
  ANTAR_ORANG: 'Antar Orang',
};

function getDistanceKm(s: CourierShipment): number | undefined {
  if (typeof s.distanceKm === 'number' && Number.isFinite(s.distanceKm) && s.distanceKm >= 0) {
    return s.distanceKm;
  }
  if (typeof s.kmStart === 'number' && typeof s.kmEnd === 'number' && s.kmEnd >= s.kmStart) {
    return Number((s.kmEnd - s.kmStart).toFixed(1));
  }
  if (typeof s.distanceMeters === 'number' && s.distanceMeters > 0) {
    return Number((s.distanceMeters / 1000).toFixed(1));
  }
  return undefined;
}

function formatDuration(millis?: number): string {
  if (!millis || millis <= 0) return '';
  const totalMin = Math.max(1, Math.round(millis / 60000));
  if (totalMin < 60) return `${totalMin} menit`;
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return mins > 0 ? `${hours} jam ${mins} menit` : `${hours} jam`;
}

function formatDateTimeId(iso: string): string {
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function formatKmId(km: number): string {
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(km);
}

export function buildGoogleMapsRouteUrl(s: CourierShipment): string {
  const hasCoords =
    Number.isFinite(s.origin.lat) &&
    Number.isFinite(s.origin.lng) &&
    Number.isFinite(s.destination.lat) &&
    Number.isFinite(s.destination.lng) &&
    (s.origin.lat !== 0 || s.origin.lng !== 0) &&
    (s.destination.lat !== 0 || s.destination.lng !== 0);

  const originParam = hasCoords
    ? `${s.origin.lat.toFixed(6)},${s.origin.lng.toFixed(6)}`
    : s.origin.address || s.origin.name;
  const destParam = hasCoords
    ? `${s.destination.lat.toFixed(6)},${s.destination.lng.toFixed(6)}`
    : s.destination.address || s.destination.name;

  const params = new URLSearchParams({
    api: '1',
    origin: originParam,
    destination: destParam,
    travelmode: 'driving',
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function buildShipmentWhatsAppMessage(
  s: CourierShipment,
  eventName?: string
): string {
  const taskKey = s.taskType || 'KIRIM_BARANG';
  const taskLabel = TASK_LABEL_MAP[taskKey] || 'Kirim Barang';
  const statusLabel = STATUS_LABEL_MAP[s.status] || s.status;
  const distKm = getDistanceKm(s);
  const durationStr = formatDuration(s.durationMillis);
  const totalQty = (s.itemsSummary || []).reduce((sum, i) => sum + (i.qty || 0), 0);
  const hasCoords =
    s.origin.lat !== 0 &&
    s.origin.lng !== 0 &&
    s.destination.lat !== 0 &&
    s.destination.lng !== 0;

  const lines: string[] = [];
  lines.push(`*BUKTI PERJALANAN TRANSPORTER*`);
  if (eventName && eventName.trim()) {
    lines.push(`Event: ${eventName.trim()}`);
  }
  lines.push(`No. Resi: *${s.resi}*`);
  lines.push(`Jenis Tugas: ${taskLabel}`);
  lines.push(`Status: *${statusLabel}*`);
  lines.push(`Tanggal: ${formatDateTimeId(s.createdAt)}`);
  lines.push('');
  lines.push(
    `Transporter: *${s.courierName || '-'}*${
      s.vehicleLabel && s.vehicleLabel !== '-' ? ` (${s.vehicleLabel})` : ''
    }`
  );
  if (s.taskNote && s.taskNote.trim()) {
    lines.push(
      `${taskKey === 'ANTAR_ORANG' ? 'Penumpang / Keperluan' : 'Keterangan'}: ${s.taskNote.trim()}`
    );
  }
  lines.push('');
  lines.push(`*Rute Perjalanan*`);
  lines.push(`• Asal (A): ${s.origin.name}`);
  if (s.origin.address && s.origin.address !== s.origin.name) {
    lines.push(`  ${s.origin.address}`);
  }
  lines.push(`• Tujuan (B): ${s.destination.name}`);
  if (s.destination.address && s.destination.address !== s.destination.name) {
    lines.push(`  ${s.destination.address}`);
  }
  if (hasCoords) {
    lines.push(
      `• GPS: (${s.origin.lat.toFixed(5)}, ${s.origin.lng.toFixed(5)}) → (${s.destination.lat.toFixed(5)}, ${s.destination.lng.toFixed(5)})`
    );
  }

  lines.push('');
  if (distKm !== undefined) {
    lines.push(`Jarak Tempuh: *${formatKmId(distKm)} km*`);
  }
  if (s.kmStart !== undefined || s.kmEnd !== undefined) {
    lines.push(
      `Odometer: ${s.kmStart !== undefined ? formatKmId(s.kmStart) : '—'} km → ${
        s.kmEnd !== undefined ? formatKmId(s.kmEnd) : '—'
      } km`
    );
  }
  if (durationStr) {
    lines.push(`Estimasi Durasi: ${durationStr}`);
  }

  if (s.itemsSummary && s.itemsSummary.length > 0) {
    lines.push('');
    lines.push(`*Muatan Barang (${totalQty.toLocaleString('id-ID')} pcs)*`);
    const maxItems = 20;
    s.itemsSummary.slice(0, maxItems).forEach((item, idx) => {
      lines.push(`${idx + 1}. ${item.namaBarang} — *${item.qty.toLocaleString('id-ID')} pcs*`);
    });
    if (s.itemsSummary.length > maxItems) {
      lines.push(`...dan ${s.itemsSummary.length - maxItems} barang lainnya.`);
    }
  }

  if (s.status === 'SELESAI' && s.eventReceipt) {
    lines.push('');
    lines.push(`*Konfirmasi Penerima*`);
    lines.push(`Diterima oleh: ${s.eventReceipt.receivedByName}`);
    lines.push(`Total diterima: ${s.eventReceipt.totalReceivedQty.toLocaleString('id-ID')} pcs`);
    lines.push(`Waktu: ${formatDateTimeId(s.eventReceipt.receivedAt)}`);
    if (s.eventReceipt.notes) {
      lines.push(`Catatan: ${s.eventReceipt.notes}`);
    }
  }

  const mapsUrl = buildGoogleMapsRouteUrl(s);
  if (mapsUrl) {
    lines.push('');
    lines.push(`Link Rute Google Maps:\n${mapsUrl}`);
  }

  return lines.join('\n');
}

export function buildShipmentWhatsAppUrl(
  s: CourierShipment,
  eventName?: string
): string {
  const message = buildShipmentWhatsAppMessage(s, eventName);
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}
