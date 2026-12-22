import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  FileText,
  Printer,
  X,
  Copy,
  Check,
  SlidersHorizontal,
  QrCode,
  PackageCheck,
} from 'lucide-react';
import type { CourierShipment, OutboundRecord } from '../types/stock';

export interface SuratJalanLine {
  id: string;
  referenceNo?: string;
  plu: string;
  barcode: string;
  namaBarang: string;
  qty: number;
  note?: string;
}

export interface SuratJalanDocumentData {
  documentNo: string;
  sourceType: 'OUTBOUND' | 'SHIPMENT';
  issuedAt: string;
  dateLabel?: string;
  eventName?: string;
  senderName: string;
  senderAddress?: string;
  recipientName: string;
  recipientAddress?: string;
  resi?: string;
  courierName?: string;
  vehicleLabel?: string;
  distanceKm?: number;
  notes?: string;
  lines: SuratJalanLine[];
}

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDateId(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

function formatTimeId(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatKm(km: number): string {
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(km);
}

function getShipmentDistanceKm(s: CourierShipment): number | undefined {
  if (typeof s.distanceKm === 'number' && Number.isFinite(s.distanceKm) && s.distanceKm >= 0) {
    return s.distanceKm;
  }
  if (
    typeof s.kmStart === 'number' &&
    typeof s.kmEnd === 'number' &&
    s.kmEnd >= s.kmStart
  ) {
    return Number((s.kmEnd - s.kmStart).toFixed(1));
  }
  if (typeof s.distanceMeters === 'number' && s.distanceMeters > 0) {
    return Number((s.distanceMeters / 1000).toFixed(1));
  }
  return undefined;
}

export function buildSuratJalanFromOutbounds(
  records: OutboundRecord[],
  options: {
    eventName?: string;
    linkedShipment?: CourierShipment | null;
  } = {}
): SuratJalanDocumentData {
  const sorted = [...records].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
  const first = sorted[0];
  const shipment = options.linkedShipment || null;

  const baseDocNo = shipment?.resi
    ? shipment.resi.replace(/^TRP-/i, 'SJ-')
    : first?.referenceNo
    ? first.referenceNo.replace(/^OUT-/i, 'SJ-')
    : `SJ-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-001`;

  const uniqueRecipients = Array.from(
    new Set(sorted.map((r) => r.recipient.trim()).filter(Boolean))
  );
  const uniqueDates = Array.from(new Set(sorted.map((r) => r.dateSlot.trim()).filter(Boolean)));
  const combinedNotes = Array.from(
    new Set(sorted.map((r) => r.notes.trim()).filter(Boolean))
  ).join(' · ');

  return {
    documentNo: sorted.length > 1 && !shipment ? `${baseDocNo}-GAB` : baseDocNo,
    sourceType: 'OUTBOUND',
    issuedAt: first?.createdAt || new Date().toISOString(),
    dateLabel: uniqueDates.join(', ') || undefined,
    eventName: options.eventName?.trim() || undefined,
    senderName:
      shipment?.origin.name ||
      (options.eventName?.trim() ? `Gudang ${options.eventName.trim()}` : 'Gudang / Operasional'),
    senderAddress:
      shipment?.origin.address && shipment.origin.address !== shipment.origin.name
        ? shipment.origin.address
        : undefined,
    recipientName: uniqueRecipients.join(', ') || shipment?.destination.name || 'Penerima Barang',
    recipientAddress:
      shipment?.destination.address && shipment.destination.address !== shipment.destination.name
        ? shipment.destination.address
        : undefined,
    resi: shipment?.resi,
    courierName: shipment?.courierName,
    vehicleLabel:
      shipment?.vehicleLabel && shipment.vehicleLabel !== '-' ? shipment.vehicleLabel : undefined,
    distanceKm: shipment ? getShipmentDistanceKm(shipment) : undefined,
    notes: combinedNotes || undefined,
    lines: sorted.map((rec) => ({
      id: rec.id,
      referenceNo: rec.referenceNo,
      plu: rec.plu || '-',
      barcode: rec.barcode || '-',
      namaBarang: rec.namaBarang,
      qty: rec.qty,
      note: rec.notes || '',
    })),
  };
}

export function buildSuratJalanFromShipment(
  shipment: CourierShipment,
  options: {
    eventName?: string;
    outbounds?: OutboundRecord[];
  } = {}
): SuratJalanDocumentData {
  const linkedOutbounds = (options.outbounds || []).filter(
    (o) => shipment.outboundIds.includes(o.id) || o.shipmentId === shipment.id
  );

  const lines: SuratJalanLine[] =
    linkedOutbounds.length > 0
      ? linkedOutbounds.map((o) => ({
          id: o.id,
          referenceNo: o.referenceNo,
          plu: o.plu || '-',
          barcode: o.barcode || '-',
          namaBarang: o.namaBarang,
          qty: o.qty,
          note: o.notes || '',
        }))
      : shipment.itemsSummary.map((item, idx) => ({
          id: `${item.itemId || 'item'}-${idx}`,
          plu: item.plu || '-',
          barcode: '-',
          namaBarang: item.namaBarang,
          qty: item.qty,
          note: '',
        }));

  const uniqueRecipients = Array.from(
    new Set(linkedOutbounds.map((o) => o.recipient.trim()).filter(Boolean))
  );
  const combinedNotes = Array.from(
    new Set(linkedOutbounds.map((o) => o.notes.trim()).filter(Boolean))
  ).join(' · ');

  return {
    documentNo: shipment.resi.replace(/^TRP-/i, 'SJ-'),
    sourceType: 'SHIPMENT',
    issuedAt: shipment.createdAt,
    eventName: options.eventName?.trim() || undefined,
    senderName: shipment.origin.name || 'Gudang Asal',
    senderAddress:
      shipment.origin.address && shipment.origin.address !== shipment.origin.name
        ? shipment.origin.address
        : undefined,
    recipientName: uniqueRecipients.join(', ') || shipment.destination.name || 'Penerima Barang',
    recipientAddress:
      shipment.destination.address ||
      (uniqueRecipients.length > 0 ? shipment.destination.name : undefined),
    resi: shipment.resi,
    courierName: shipment.courierName,
    vehicleLabel: shipment.vehicleLabel && shipment.vehicleLabel !== '-' ? shipment.vehicleLabel : undefined,
    distanceKm: getShipmentDistanceKm(shipment),
    notes: combinedNotes || undefined,
    lines,
  };
}

interface SuratJalanModalProps {
  data: SuratJalanDocumentData | null;
  onClose: () => void;
}

export const SuratJalanModal: React.FC<SuratJalanModalProps> = ({ data, onClose }) => {
  const [showEditFields, setShowEditFields] = useState(false);
  const [docNo, setDocNo] = useState('');
  const [senderName, setSenderName] = useState('');
  const [senderAddress, setSenderAddress] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [recipientAddress, setRecipientAddress] = useState('');
  const [courierName, setCourierName] = useState('');
  const [vehicleLabel, setVehicleLabel] = useState('');
  const [notes, setNotes] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [activeRefFilter, setActiveRefFilter] = useState<string>('ALL');
  const [docNoOverrides, setDocNoOverrides] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!data) {
      setQrDataUrl(null);
      setShowEditFields(false);
      setCopied(false);
      setActiveRefFilter('ALL');
      setDocNoOverrides({});
      return;
    }
    setDocNo(data.documentNo);
    setSenderName(data.senderName);
    setSenderAddress(data.senderAddress || '');
    setRecipientName(data.recipientName);
    setRecipientAddress(data.recipientAddress || '');
    setCourierName(data.courierName || '');
    setVehicleLabel(data.vehicleLabel || '');
    setNotes(data.notes || '');
    setShowEditFields(false);
    setCopied(false);
    setActiveRefFilter('ALL');
    setDocNoOverrides({});
  }, [data]);

  const docGroups = useMemo(() => {
    if (!data) return [];
    const map = new Map<string, SuratJalanLine[]>();
    for (const line of data.lines) {
      const ref = line.referenceNo?.trim() || '';
      if (!ref) continue;
      const arr = map.get(ref);
      if (arr) {
        arr.push(line);
      } else {
        map.set(ref, [line]);
      }
    }
    return Array.from(map.entries()).map(([referenceNo, lines]) => ({
      referenceNo,
      docNo: referenceNo.replace(/^OUT-/i, 'SJ-'),
      lines,
      totalQty: lines.reduce((sum, l) => sum + (Number(l.qty) || 0), 0),
    }));
  }, [data]);

  const hasMultipleDocs = docGroups.length > 1;
  const activeGroup = useMemo(
    () =>
      activeRefFilter === 'ALL'
        ? null
        : docGroups.find((g) => g.referenceNo === activeRefFilter) || null,
    [activeRefFilter, docGroups]
  );

  const visibleLines = useMemo(
    () => (activeGroup ? activeGroup.lines : data?.lines || []),
    [activeGroup, data]
  );

  const qrPayload = data?.resi || docNo || data?.documentNo || '';

  useEffect(() => {
    if (!data || !qrPayload) {
      setQrDataUrl(null);
      return;
    }
    let cancelled = false;
    void QRCode.toDataURL(qrPayload, {
      width: 180,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    }).then((url) => {
      if (!cancelled) setQrDataUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [data, qrPayload]);

  const totalQty = useMemo(
    () => visibleLines.reduce((sum, line) => sum + (Number(line.qty) || 0), 0),
    [visibleLines]
  );

  if (!data) return null;

  const displayDate = formatDateId(data.issuedAt);
  const displayTime = formatTimeId(data.issuedAt);
  const effectiveDocNo = activeGroup
    ? docNoOverrides[activeGroup.referenceNo]?.trim() || activeGroup.docNo
    : docNo.trim() || data.documentNo;
  const effectiveSender = senderName.trim() || data.senderName;
  const effectiveRecipient = recipientName.trim() || data.recipientName;

  const handleCopySummary = async () => {
    const itemLines =
      visibleLines.length > 0
        ? visibleLines
            .map(
              (line, idx) =>
                `${idx + 1}. ${line.namaBarang} (PLU: ${line.plu || '-'}) — ${line.qty} pcs [ ] Cek Fisik`
            )
            .join('\n')
        : '- (Daftar barang diisi manual saat serah terima)';

    const text = [
      `SURAT JALAN: ${effectiveDocNo}`,
      activeGroup ? `Ref Dokumen: ${activeGroup.referenceNo}` : null,
      data.resi ? `No. Resi: ${data.resi}` : null,
      `Tanggal: ${displayDate}${displayTime ? ` ${displayTime}` : ''}`,
      data.eventName ? `Event: ${data.eventName}` : null,
      `Pengirim: ${effectiveSender}`,
      `Penerima: ${effectiveRecipient}`,
      recipientAddress.trim() ? `Alamat Tujuan: ${recipientAddress.trim()}` : null,
      courierName.trim()
        ? `Pengantar: ${courierName.trim()}${vehicleLabel.trim() ? ` (${vehicleLabel.trim()})` : ''}`
        : null,
      '',
      'Daftar Barang (Mohon Cek Fisik Saat Diterima):',
      itemLines,
      `Total: ${visibleLines.length} SKU / ${totalQty} pcs`,
      notes.trim() ? `Catatan: ${notes.trim()}` : null,
    ]
      .filter((line) => line !== null)
      .join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable in restricted context
    }
  };

  const printHtmlDocument = (html: string) => {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (!doc) {
      document.body.removeChild(iframe);
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => {
        if (document.body.contains(iframe)) document.body.removeChild(iframe);
      }, 1500);
    }, 250);
  };

  const buildRowsHtml = (linesToRender: SuratJalanLine[]) =>
    linesToRender.length > 0
      ? linesToRender
          .map((line, idx) => {
              const codeLabel = [
                line.plu && line.plu !== '-' ? `PLU ${line.plu}` : null,
                line.barcode && line.barcode !== '-' ? line.barcode : null,
              ]
                .filter(Boolean)
                .join(' / ');

              return `<tr>
                <td class="c-center">${idx + 1}</td>
                <td class="mono">${escapeHtml(codeLabel || '-')}</td>
                <td>
                  <div class="item-name">${escapeHtml(line.namaBarang)}</div>
                  ${
                    line.referenceNo
                      ? `<div class="item-sub">Ref: ${escapeHtml(line.referenceNo)}</div>`
                      : ''
                  }
                </td>
                <td class="c-right mono strong">${line.qty} pcs</td>
                <td class="c-center"><span class="write-line"></span></td>
                <td class="check-cell">
                  <span class="chk"><span class="box"></span> Sesuai</span>
                  <span class="chk"><span class="box"></span> Kurang/Rusak</span>
                </td>
                <td class="note-cell">${escapeHtml(line.note || '')}</td>
              </tr>`;
            })
            .join('')
        : Array.from({ length: 4 })
            .map(
              (_, idx) => `<tr>
                <td class="c-center">${idx + 1}</td>
                <td class="mono">&nbsp;</td>
                <td style="height:26px;">&nbsp;</td>
                <td class="c-right">&nbsp;</td>
                <td class="c-center"><span class="write-line"></span></td>
                <td class="check-cell">
                  <span class="chk"><span class="box"></span> Sesuai</span>
                  <span class="chk"><span class="box"></span> Kurang/Rusak</span>
                </td>
                <td>&nbsp;</td>
              </tr>`
            )
            .join('');

  const handlePrint = () => {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc) {
      document.body.removeChild(iframe);
      return;
    }

    const rowsHtml = buildRowsHtml(visibleLines);

    const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Surat Jalan ${escapeHtml(effectiveDocNo)}</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    * { box-sizing: border-box; }
    body {
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      color: #0f172a;
      margin: 0;
      padding: 0;
      font-size: 11px;
      line-height: 1.45;
    }
    .sheet {
      width: 100%;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      border-bottom: 2px solid #0f172a;
      padding-bottom: 12px;
      margin-bottom: 14px;
    }
    .title {
      font-size: 20px;
      font-weight: 800;
      letter-spacing: 0.04em;
      margin: 0;
      color: #0f172a;
    }
    .subtitle {
      font-size: 11px;
      color: #475569;
      margin-top: 2px;
    }
    .event-tag {
      display: inline-block;
      margin-top: 6px;
      font-size: 10px;
      font-weight: 600;
      color: #1e3a8a;
      border: 1px solid #bfdbfe;
      background: #eff6ff;
      padding: 2px 8px;
      border-radius: 4px;
    }
    .header-right {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      text-align: right;
    }
    .doc-meta {
      font-size: 11px;
    }
    .doc-no {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 14px;
      font-weight: 700;
      color: #0f172a;
    }
    .qr-box {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 4px;
      text-align: center;
      background: #ffffff;
    }
    .qr-box img {
      width: 68px;
      height: 68px;
      display: block;
    }
    .qr-cap {
      font-family: ui-monospace, monospace;
      font-size: 8px;
      color: #475569;
      margin-top: 2px;
    }
    .info-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      margin-bottom: 14px;
    }
    .info-box {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 10px 12px;
    }
    .info-label {
      font-size: 9px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #64748b;
      margin-bottom: 4px;
    }
    .info-main {
      font-size: 12px;
      font-weight: 700;
      color: #0f172a;
      margin-bottom: 4px;
    }
    .info-row {
      font-size: 10.5px;
      color: #334155;
      margin-top: 2px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 12px;
    }
    th {
      background: #f1f5f9;
      color: #0f172a;
      font-weight: 700;
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.03em;
      border: 1px solid #94a3b8;
      padding: 7px 6px;
      text-align: left;
    }
    td {
      border: 1px solid #cbd5e1;
      padding: 7px 6px;
      vertical-align: top;
      font-size: 10.5px;
    }
    tfoot td {
      background: #f8fafc;
      font-weight: 700;
      border-top: 1.5px solid #64748b;
    }
    .c-center { text-align: center; }
    .c-right { text-align: right; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 10px; }
    .strong { font-weight: 700; }
    .item-name { font-weight: 600; color: #0f172a; }
    .item-sub { font-size: 9.5px; color: #64748b; font-family: ui-monospace, monospace; margin-top: 1px; }
    .write-line {
      display: inline-block;
      width: 44px;
      border-bottom: 1px solid #475569;
      height: 14px;
    }
    .check-cell {
      white-space: nowrap;
      font-size: 9.5px;
      color: #334155;
    }
    .chk {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      margin-right: 6px;
    }
    .box {
      display: inline-block;
      width: 10px;
      height: 10px;
      border: 1px solid #334155;
      border-radius: 1px;
    }
    .note-cell {
      min-width: 90px;
      color: #475569;
      font-size: 10px;
    }
    .verify-box {
      border: 1px dashed #94a3b8;
      background: #f8fafc;
      border-radius: 6px;
      padding: 9px 12px;
      margin-bottom: 18px;
      font-size: 10px;
      color: #334155;
    }
    .verify-title {
      font-weight: 700;
      color: #0f172a;
      margin-bottom: 3px;
    }
    .receiver-lines {
      margin-top: 8px;
    }
    .receiver-line {
      border-bottom: 1px dotted #94a3b8;
      height: 18px;
    }
    .sig-grid {
      display: grid;
      grid-template-columns: 1fr 1fr 1fr;
      gap: 16px;
      margin-top: 10px;
      page-break-inside: avoid;
    }
    .sig-col {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 10px;
      text-align: center;
    }
    .sig-role {
      font-size: 10px;
      font-weight: 700;
      color: #0f172a;
    }
    .sig-sub {
      font-size: 9px;
      color: #64748b;
      margin-top: 1px;
    }
    .sig-space {
      height: 54px;
    }
    .sig-name {
      border-top: 1px solid #64748b;
      padding-top: 4px;
      font-size: 10px;
      font-weight: 600;
      color: #0f172a;
    }
    .sig-date {
      font-size: 9px;
      color: #64748b;
      margin-top: 3px;
    }
    .footer-stamp {
      margin-top: 12px;
      font-size: 9px;
      color: #64748b;
      display: flex;
      justify-content: space-between;
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <h1 class="title">SURAT JALAN</h1>
        <div class="subtitle">Dokumen Serah Terima &amp; Pemeriksaan Fisik Barang</div>
        ${data.eventName ? `<div class="event-tag">Event: ${escapeHtml(data.eventName)}</div>` : ''}
      </div>
      <div class="header-right">
        <div class="doc-meta">
          <div style="font-size:9px;color:#64748b;text-transform:uppercase;font-weight:700;">Nomor Dokumen</div>
          <div class="doc-no">${escapeHtml(effectiveDocNo)}</div>
          <div style="margin-top:4px;color:#334155;">Tanggal: <strong>${escapeHtml(displayDate)}</strong></div>
          ${data.dateLabel ? `<div style="color:#475569;">Slot OUT: ${escapeHtml(data.dateLabel)}</div>` : ''}
          ${data.resi ? `<div style="color:#1e40af;font-family:monospace;margin-top:2px;">Resi: ${escapeHtml(data.resi)}</div>` : ''}
        </div>
        ${
          qrDataUrl
            ? `<div class="qr-box">
                <img src="${qrDataUrl}" alt="QR ${escapeHtml(qrPayload)}" />
                <div class="qr-cap">${data.resi ? 'SCAN RESI' : 'QR DOKUMEN'}</div>
              </div>`
            : ''
        }
      </div>
    </div>

    <div class="info-grid">
      <div class="info-box">
        <div class="info-label">Pengirim / Asal Barang</div>
        <div class="info-main">${escapeHtml(effectiveSender)}</div>
        ${senderAddress.trim() ? `<div class="info-row">${escapeHtml(senderAddress.trim())}</div>` : ''}
        ${
          courierName.trim()
            ? `<div class="info-row"><strong>Transporter / Pengantar:</strong> ${escapeHtml(
                courierName.trim()
              )}${vehicleLabel.trim() ? ` (${escapeHtml(vehicleLabel.trim())})` : ''}</div>`
            : ''
        }
        ${
          data.distanceKm !== undefined
            ? `<div class="info-row"><strong>Estimasi Jarak:</strong> ${escapeHtml(
                formatKm(data.distanceKm)
              )} km</div>`
            : ''
        }
      </div>

      <div class="info-box">
        <div class="info-label">Penerima / Tujuan</div>
        <div class="info-main">${escapeHtml(effectiveRecipient)}</div>
        ${
          recipientAddress.trim()
            ? `<div class="info-row">${escapeHtml(recipientAddress.trim())}</div>`
            : ''
        }
        ${
          notes.trim()
            ? `<div class="info-row"><strong>Catatan:</strong> ${escapeHtml(notes.trim())}</div>`
            : ''
        }
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th class="c-center" style="width:28px;">No</th>
          <th style="width:130px;">PLU / Barcode</th>
          <th>Nama Barang</th>
          <th class="c-right" style="width:72px;">Qty Kirim</th>
          <th class="c-center" style="width:68px;">Qty Fisik</th>
          <th style="width:138px;">Cek Fisik Penerima</th>
          <th style="width:110px;">Keterangan</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
      <tfoot>
        <tr>
          <td colspan="3" class="c-right">TOTAL (${visibleLines.length} SKU)</td>
          <td class="c-right mono">${totalQty} pcs</td>
          <td class="c-center"><span class="write-line"></span></td>
          <td colspan="2" style="font-weight:500;font-size:9.5px;color:#475569;">
            Diisi penerima saat cek fisik barang
          </td>
        </tr>
      </tfoot>
    </table>

    <div class="verify-box">
      <div class="verify-title">Instruksi Pemeriksaan Fisik Penerima</div>
      <div>
        Mohon hitung dan periksa kondisi fisik seluruh barang pada daftar di atas bersama pengantar
        sebelum menandatangani dokumen ini. Beri tanda centang pada kolom <strong>Cek Fisik</strong>
        serta tuliskan jumlah aktual di kolom <strong>Qty Fisik</strong> apabila terdapat selisih
        atau kerusakan.
      </div>
      <div class="receiver-lines">
        <div style="font-size:9.5px;color:#475569;margin-bottom:2px;">Catatan Penerima:</div>
        <div class="receiver-line"></div>
        <div class="receiver-line"></div>
      </div>
    </div>

    <div class="sig-grid">
      <div class="sig-col">
        <div class="sig-role">Disiapkan / Pengirim</div>
        <div class="sig-sub">Admin Gudang / Event</div>
        <div class="sig-space"></div>
        <div class="sig-name">( ${escapeHtml(effectiveSender)} )</div>
        <div class="sig-date">Tgl: ${escapeHtml(displayDate)}</div>
      </div>
      <div class="sig-col">
        <div class="sig-role">Pengantar / Transporter</div>
        <div class="sig-sub">${escapeHtml(vehicleLabel.trim() || 'Kurir / Driver')}</div>
        <div class="sig-space"></div>
        <div class="sig-name">( ${escapeHtml(courierName.trim() || '................................')} )</div>
        <div class="sig-date">Tgl: .... / .... / ........</div>
      </div>
      <div class="sig-col">
        <div class="sig-role">Penerima Barang</div>
        <div class="sig-sub">Sudah dicek fisik &amp; diterima</div>
        <div class="sig-space"></div>
        <div class="sig-name">( ${escapeHtml(effectiveRecipient)} )</div>
        <div class="sig-date">Tgl &amp; Jam: .... / .... / ........</div>
      </div>
    </div>

    <div class="footer-stamp">
      <span>Dicetak: ${escapeHtml(
        new Date().toLocaleString('id-ID', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      )}</span>
      <span>${
        data.resi
          ? `Pindai QR Resi (${escapeHtml(data.resi)}) untuk memperbarui status pengiriman otomatis`
          : `Ref Dokumen: ${escapeHtml(effectiveDocNo)}`
      }</span>
    </div>
  </div>
</body>
</html>`;

    doc.open();
    doc.write(html);
    doc.close();

    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => {
        if (document.body.contains(iframe)) {
          document.body.removeChild(iframe);
        }
      }, 1200);
    }, 180);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/55"
      role="dialog"
      aria-modal="true"
      aria-labelledby="surat-jalan-modal-title"
    >
      <div className="w-full max-w-4xl max-h-[92vh] bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden flex flex-col">
        {/* Top Action Bar */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="surat-jalan-modal-title"
                className="text-sm font-semibold text-slate-900 truncate"
              >
                Dokumen Surat Jalan · <span className="font-mono">{effectiveDocNo}</span>
              </h2>
              <p className="text-[11px] text-slate-500">
                Siap cetak A4 / simpan PDF dilengkapi kolom cek fisik penerima
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowEditFields((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                showEditFields
                  ? 'bg-blue-50 text-blue-800 border-blue-300'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
              title="Ubah sementara teks header dokumen untuk keperluan cetak PDF"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {showEditFields ? 'Tutup Edit' : 'Edit Info'}
            </button>

            <button
              type="button"
              onClick={() => void handleCopySummary()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  Tersalin
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Salin Teks
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              {hasMultipleDocs && !activeGroup ? 'Cetak Gabungan' : 'Cetak / PDF'}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-800 rounded-lg"
              aria-label="Tutup surat jalan"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Document Selector when shipment combines multiple Surat Jalan numbers */}
        {hasMultipleDocs && (
          <div className="px-4 sm:px-5 py-2.5 bg-blue-50/70 border-b border-blue-200 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-blue-900 mr-1">
                Dokumen dalam pengiriman ini:
              </span>
              <button
                type="button"
                onClick={() => setActiveRefFilter('ALL')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap ${
                  activeRefFilter === 'ALL'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                Semua ({data.lines.length} SKU)
              </button>
              {docGroups.map((g) => (
                <button
                  key={g.referenceNo}
                  type="button"
                  onClick={() => setActiveRefFilter(g.referenceNo)}
                  className={`px-2.5 py-1 text-[11px] font-mono font-medium rounded-md border transition-colors whitespace-nowrap ${
                    activeRefFilter === g.referenceNo
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-white text-blue-900 border-blue-200 hover:bg-blue-100/60'
                  }`}
                >
                  {g.referenceNo} ({g.lines.length})
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                const pagesHtml = docGroups
                  .map(
                    (g, gIdx) => `<section style="${
                      gIdx < docGroups.length - 1 ? 'page-break-after:always;break-after:page;' : ''
                    }">
                      <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f172a;padding-bottom:10px;margin-bottom:14px;">
                        <div>
                          <div style="font-size:20px;font-weight:800;letter-spacing:.03em;color:#0f172a;">SURAT JALAN</div>
                          <div style="font-size:11px;color:#475569;">Ref Asal: ${escapeHtml(g.referenceNo)}${
                            data.eventName ? ` · Event: ${escapeHtml(data.eventName)}` : ''
                          }</div>
                        </div>
                        <div style="text-align:right;font-size:11px;">
                          <div style="font-family:monospace;font-size:13px;font-weight:700;">${escapeHtml(
                            docNoOverrides[g.referenceNo]?.trim() || g.docNo
                          )}</div>
                          <div>Tanggal: ${escapeHtml(displayDate)}</div>
                          ${data.resi ? `<div style="font-family:monospace;color:#1d4ed8;">Resi: ${escapeHtml(data.resi)}</div>` : ''}
                        </div>
                      </div>
                      <div style="font-size:11px;margin-bottom:12px;display:flex;justify-content:space-between;gap:16px;">
                        <div><strong>Pengirim:</strong> ${escapeHtml(effectiveSender)}<br/><strong>Pengantar:</strong> ${escapeHtml(
                          courierName.trim() || '-'
                        )}${vehicleLabel.trim() ? ` (${escapeHtml(vehicleLabel.trim())})` : ''}</div>
                        <div style="text-align:right;"><strong>Penerima:</strong> ${escapeHtml(effectiveRecipient)}${
                          recipientAddress.trim() ? `<br/>${escapeHtml(recipientAddress.trim())}` : ''
                        }</div>
                      </div>
                      <table style="width:100%;border-collapse:collapse;font-size:11px;">
                        <thead>
                          <tr style="background:#f1f5f9;">
                            <th style="border:1px solid #cbd5e1;padding:6px;width:28px;">No</th>
                            <th style="border:1px solid #cbd5e1;padding:6px;text-align:left;width:130px;">PLU / Barcode</th>
                            <th style="border:1px solid #cbd5e1;padding:6px;text-align:left;">Nama Barang</th>
                            <th style="border:1px solid #cbd5e1;padding:6px;text-align:right;width:72px;">Qty</th>
                            <th style="border:1px solid #cbd5e1;padding:6px;text-align:center;width:72px;">Fisik</th>
                            <th style="border:1px solid #cbd5e1;padding:6px;text-align:left;width:110px;">Cek</th>
                          </tr>
                        </thead>
                        <tbody>
                          ${g.lines
                            .map(
                              (line, idx) => `<tr>
                                <td style="border:1px solid #cbd5e1;padding:6px;text-align:center;">${idx + 1}</td>
                                <td style="border:1px solid #cbd5e1;padding:6px;font-family:monospace;font-size:10px;">${escapeHtml(
                                  [line.plu && line.plu !== '-' ? `PLU ${line.plu}` : null, line.barcode && line.barcode !== '-' ? line.barcode : null]
                                    .filter(Boolean)
                                    .join(' / ') || '-'
                                )}</td>
                                <td style="border:1px solid #cbd5e1;padding:6px;font-weight:600;">${escapeHtml(line.namaBarang)}</td>
                                <td style="border:1px solid #cbd5e1;padding:6px;text-align:right;font-family:monospace;">${line.qty} pcs</td>
                                <td style="border:1px solid #cbd5e1;padding:6px;"></td>
                                <td style="border:1px solid #cbd5e1;padding:6px;font-size:10px;">☐ Sesuai ☐ Kurang</td>
                              </tr>`
                            )
                            .join('')}
                        </tbody>
                        <tfoot>
                          <tr style="background:#f8fafc;font-weight:700;">
                            <td colspan="3" style="border:1px solid #cbd5e1;padding:6px;text-align:right;">TOTAL (${g.lines.length} SKU)</td>
                            <td style="border:1px solid #cbd5e1;padding:6px;text-align:right;font-family:monospace;">${g.totalQty} pcs</td>
                            <td colspan="2" style="border:1px solid #cbd5e1;padding:6px;font-weight:400;font-size:10px;color:#475569;">Dokumen ${gIdx + 1} dari ${docGroups.length}</td>
                          </tr>
                        </tfoot>
                      </table>
                      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-top:28px;text-align:center;font-size:10.5px;">
                        <div><div>Pengirim</div><div style="height:48px;"></div><div>( ${escapeHtml(effectiveSender)} )</div></div>
                        <div><div>Transporter</div><div style="height:48px;"></div><div>( ${escapeHtml(courierName.trim() || '................')} )</div></div>
                        <div><div>Penerima</div><div style="height:48px;"></div><div>( ${escapeHtml(effectiveRecipient)} )</div></div>
                      </div>
                    </section>`
                  )
                  .join('');

                printHtmlDocument(
                  `<!doctype html><html lang="id"><head><meta charset="utf-8"/><title>Surat Jalan Terpisah (${docGroups.length} Dokumen)</title><style>@page{size:A4 portrait;margin:14mm;}*{box-sizing:border-box;}body{font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#0f172a;margin:0;}</style></head><body>${pagesHtml}</body></html>`
                );
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-blue-900 bg-white border border-blue-300 rounded-md hover:bg-blue-100/70 transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Cetak Semua Terpisah ({docGroups.length})
            </button>
          </div>
        )}

        {/* Optional Quick-Edit Metadata Drawer */}
        {showEditFields && (
          <div className="px-4 sm:px-5 py-3.5 bg-blue-50/40 border-b border-blue-200 space-y-3 text-xs shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] text-blue-950">
                <strong className="font-semibold">Penyesuaian Teks Cetakan:</strong> Perubahan
                langsung tampil di pratinjau &amp; PDF di bawah tanpa mengubah data asli di sistem.
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setDocNo(data.documentNo);
                    setSenderName(data.senderName);
                    setSenderAddress(data.senderAddress || '');
                    setRecipientName(data.recipientName);
                    setRecipientAddress(data.recipientAddress || '');
                    setCourierName(data.courierName || '');
                    setVehicleLabel(data.vehicleLabel || '');
                    setNotes(data.notes || '');
                    setDocNoOverrides({});
                  }}
                  className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => setShowEditFields(false)}
                  className="px-2.5 py-1 text-[11px] font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800"
                >
                  Selesai
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                No. Surat Jalan{activeGroup ? ` (${activeGroup.referenceNo})` : ''}
              </label>
              <input
                type="text"
                value={activeGroup ? docNoOverrides[activeGroup.referenceNo] ?? activeGroup.docNo : docNo}
                onChange={(e) => {
                  if (activeGroup) {
                    const val = e.target.value;
                    setDocNoOverrides((prev) => ({ ...prev, [activeGroup.referenceNo]: val }));
                  } else {
                    setDocNo(e.target.value);
                  }
                }}
                className="w-full px-2.5 py-1.5 font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Pengirim / Gudang Asal
              </label>
              <input
                type="text"
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Penerima / Tujuan
              </label>
              <input
                type="text"
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Alamat Tujuan
              </label>
              <input
                type="text"
                value={recipientAddress}
                onChange={(e) => setRecipientAddress(e.target.value)}
                placeholder="Opsional"
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Pengantar / Driver
              </label>
              <input
                type="text"
                value={courierName}
                onChange={(e) => setCourierName(e.target.value)}
                placeholder="Opsional"
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Kendaraan / Plat
              </label>
              <input
                type="text"
                value={vehicleLabel}
                onChange={(e) => setVehicleLabel(e.target.value)}
                placeholder="Opsional"
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Catatan Tambahan
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Contoh: Packing 2 kardus, harap cek segel"
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
              />
            </div>
            </div>
          </div>
        )}

        {/* Document Paper Preview */}
        <div className="flex-1 overflow-y-auto bg-slate-100 p-4 sm:p-6">
          <div className="max-w-[794px] mx-auto bg-white border border-slate-300 rounded-lg shadow-sm p-5 sm:p-8 space-y-5 text-slate-900">
            {/* Document Header */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b-2 border-slate-900 pb-4">
              <div>
                <h3 className="text-xl sm:text-2xl font-extrabold tracking-wide text-slate-900">
                  SURAT JALAN
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Dokumen Serah Terima &amp; Pemeriksaan Fisik Barang
                </p>
                {data.eventName && (
                  <div className="inline-block mt-2 px-2.5 py-0.5 text-[11px] font-semibold text-blue-900 bg-blue-50 border border-blue-200 rounded">
                    Event: {data.eventName}
                  </div>
                )}
              </div>

              <div className="flex items-start gap-3 sm:text-right">
                <div className="space-y-0.5 text-xs">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Nomor Dokumen
                  </div>
                  <div className="font-mono text-sm font-bold text-slate-900">{effectiveDocNo}</div>
                  <div className="text-slate-600">
                    Tanggal: <span className="font-medium text-slate-900">{displayDate}</span>
                  </div>
                  {data.dateLabel && (
                    <div className="text-[11px] font-mono text-slate-500">
                      Slot OUT: {data.dateLabel}
                    </div>
                  )}
                  {data.resi && (
                    <div className="text-[11px] font-mono font-medium text-blue-700">
                      Resi: {data.resi}
                    </div>
                  )}
                </div>

                {qrDataUrl ? (
                  <div className="border border-slate-200 rounded-md p-1.5 bg-white text-center shrink-0">
                    <img
                      src={qrDataUrl}
                      alt={`QR ${qrPayload}`}
                      className="w-16 h-16 block"
                    />
                    <div className="text-[8px] font-mono text-slate-500 mt-0.5">
                      {data.resi ? 'SCAN RESI' : 'QR DOC'}
                    </div>
                  </div>
                ) : (
                  <div className="w-16 h-16 border border-slate-200 rounded-md bg-slate-50 flex items-center justify-center text-slate-300 shrink-0">
                    <QrCode className="w-6 h-6" />
                  </div>
                )}
              </div>
            </div>

            {/* Sender & Recipient Info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <div className="border border-slate-200 rounded-lg p-3.5 space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Pengirim / Asal Barang
                </div>
                <div className="text-sm font-semibold text-slate-900">{effectiveSender}</div>
                {senderAddress.trim() && (
                  <div className="text-slate-600">{senderAddress.trim()}</div>
                )}
                {courierName.trim() && (
                  <div className="text-slate-700 pt-1">
                    <span className="text-slate-500">Pengantar:</span>{' '}
                    <span className="font-medium">
                      {courierName.trim()}
                      {vehicleLabel.trim() ? ` (${vehicleLabel.trim()})` : ''}
                    </span>
                  </div>
                )}
                {data.distanceKm !== undefined && (
                  <div className="text-slate-600 font-mono text-[11px]">
                    Jarak tempuh: {formatKm(data.distanceKm)} km
                  </div>
                )}
              </div>

              <div className="border border-slate-200 rounded-lg p-3.5 space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Penerima / Tujuan
                </div>
                <div className="text-sm font-semibold text-slate-900">{effectiveRecipient}</div>
                {recipientAddress.trim() && (
                  <div className="text-slate-600">{recipientAddress.trim()}</div>
                )}
                {notes.trim() && (
                  <div className="text-slate-700 pt-1">
                    <span className="text-slate-500">Catatan:</span> {notes.trim()}
                  </div>
                )}
              </div>
            </div>

            {/* Physical Verification Items Table */}
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-800 text-[10px] uppercase tracking-wider">
                    <th className="border border-slate-300 py-2 px-2 text-center w-9">No</th>
                    <th className="border border-slate-300 py-2 px-2.5 text-left">PLU / Barcode</th>
                    <th className="border border-slate-300 py-2 px-2.5 text-left">Nama Barang</th>
                    <th className="border border-slate-300 py-2 px-2.5 text-right whitespace-nowrap">
                      Qty Kirim
                    </th>
                    <th className="border border-slate-300 py-2 px-2.5 text-center whitespace-nowrap">
                      Qty Fisik
                    </th>
                    <th className="border border-slate-300 py-2 px-2.5 text-left whitespace-nowrap">
                      Cek Fisik Penerima
                    </th>
                    <th className="border border-slate-300 py-2 px-2.5 text-left">Keterangan</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleLines.length > 0 ? (
                    visibleLines.map((line, idx) => {
                      const codeLabel = [
                        line.plu && line.plu !== '-' ? `PLU ${line.plu}` : null,
                        line.barcode && line.barcode !== '-' ? line.barcode : null,
                      ]
                        .filter(Boolean)
                        .join(' / ');
                      return (
                        <tr key={line.id} className="align-top">
                          <td className="border border-slate-300 py-2 px-2 text-center text-slate-600">
                            {idx + 1}
                          </td>
                          <td className="border border-slate-300 py-2 px-2.5 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                            {codeLabel || '—'}
                          </td>
                          <td className="border border-slate-300 py-2 px-2.5">
                            <div className="font-medium text-slate-900">{line.namaBarang}</div>
                            {line.referenceNo && (
                              <div className="text-[10px] font-mono text-slate-400">
                                Ref: {line.referenceNo}
                              </div>
                            )}
                          </td>
                          <td className="border border-slate-300 py-2 px-2.5 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                            {line.qty} pcs
                          </td>
                          <td className="border border-slate-300 py-2 px-2.5 text-center">
                            <span className="inline-block w-11 border-b border-slate-400 h-4" />
                          </td>
                          <td className="border border-slate-300 py-2 px-2.5 whitespace-nowrap text-[11px] text-slate-700">
                            <span className="inline-flex items-center gap-1 mr-2.5">
                              <span className="inline-block w-3 h-3 border border-slate-500 rounded-[2px]" />
                              Sesuai
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <span className="inline-block w-3 h-3 border border-slate-500 rounded-[2px]" />
                              Kurang/Rusak
                            </span>
                          </td>
                          <td className="border border-slate-300 py-2 px-2.5 text-[11px] text-slate-600 min-w-[95px]">
                            {line.note || ''}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td
                        colSpan={7}
                        className="border border-slate-300 py-5 px-3 text-center text-slate-500"
                      >
                        Pengiriman ini belum ditautkan dengan daftar SKU barang keluar. Saat dicetak,
                        tabel akan menyediakan 4 baris kosong untuk pengisian manual.
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 font-semibold text-slate-900">
                    <td colSpan={3} className="border border-slate-300 py-2 px-2.5 text-right">
                      TOTAL ({visibleLines.length} SKU)
                    </td>
                    <td className="border border-slate-300 py-2 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                      {totalQty} pcs
                    </td>
                    <td className="border border-slate-300 py-2 px-2.5 text-center">
                      <span className="inline-block w-11 border-b border-slate-400 h-4" />
                    </td>
                    <td
                      colSpan={2}
                      className="border border-slate-300 py-2 px-2.5 text-[10px] font-normal text-slate-500"
                    >
                      Diisi penerima saat cek fisik barang
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Physical Check Instructions */}
            <div className="bg-slate-50 border border-dashed border-slate-300 rounded-lg p-3.5 text-[11px] text-slate-600 space-y-2">
              <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                <PackageCheck className="w-3.5 h-3.5 text-slate-700" />
                Instruksi Pemeriksaan Fisik Penerima
              </div>
              <p>
                Mohon hitung dan periksa kondisi fisik seluruh barang pada daftar di atas bersama
                pengantar sebelum menandatangani surat jalan ini. Beri tanda centang pada kolom{' '}
                <strong className="text-slate-800">Cek Fisik</strong> serta tuliskan jumlah aktual
                pada kolom <strong className="text-slate-800">Qty Fisik</strong> bila ada selisih
                atau kerusakan.
              </p>
              <div className="pt-1 space-y-3">
                <div className="text-[10px] text-slate-500">Catatan Penerima:</div>
                <div className="border-b border-dotted border-slate-400" />
                <div className="border-b border-dotted border-slate-400" />
              </div>
            </div>

            {/* 3-Column Formal Signatures */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-1 text-center text-xs">
              <div className="border border-slate-200 rounded-lg p-3">
                <div className="font-semibold text-slate-900">Disiapkan / Pengirim</div>
                <div className="text-[10px] text-slate-500">Admin Gudang / Event</div>
                <div className="h-14" />
                <div className="border-t border-slate-400 pt-1.5 font-medium text-slate-800 truncate">
                  ( {effectiveSender} )
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">Tgl: {displayDate}</div>
              </div>

              <div className="border border-slate-200 rounded-lg p-3">
                <div className="font-semibold text-slate-900">Pengantar / Transporter</div>
                <div className="text-[10px] text-slate-500">
                  {vehicleLabel.trim() || 'Kurir / Driver'}
                </div>
                <div className="h-14" />
                <div className="border-t border-slate-400 pt-1.5 font-medium text-slate-800 truncate">
                  ( {courierName.trim() || '............................'} )
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">Tgl: .... / .... / ........</div>
              </div>

              <div className="border border-slate-200 rounded-lg p-3">
                <div className="font-semibold text-slate-900">Penerima Barang</div>
                <div className="text-[10px] text-slate-500">Sudah dicek fisik &amp; diterima</div>
                <div className="h-14" />
                <div className="border-t border-slate-400 pt-1.5 font-medium text-slate-800 truncate">
                  ( {effectiveRecipient} )
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  Tgl &amp; Jam: .... / .... / ........
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
