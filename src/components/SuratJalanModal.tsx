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
  PenLine,
} from 'lucide-react';
import type {
  BoothReceiptRecord,
  CourierShipment,
  HandoverSignatures,
  OutboundRecord,
} from '../types/stock';
import { SignaturePadModal } from './SignaturePadModal';

export type HandoverDocKind = 'SURAT_JALAN' | 'BERITA_ACARA';

export interface SuratJalanLine {
  id: string;
  referenceNo?: string;
  plu: string;
  barcode: string;
  namaBarang: string;
  qty: number;
  receivedQty?: number;
  note?: string;
}

export interface SuratJalanDocumentData {
  documentNo: string;
  docKind?: HandoverDocKind;
  sourceType: 'OUTBOUND' | 'SHIPMENT' | 'BOOTH_RECEIPT';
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
  podPhotoDataUrl?: string;
  podPhotoCaption?: string;
  podPhotoTakenAt?: string;
  podPhotoTakenBy?: string;
  signatures?: HandoverSignatures;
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
    documentNo: baseDocNo,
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
    podPhotoDataUrl: shipment.podPhotoDataUrl,
    podPhotoCaption: shipment.podPhotoCaption,
    podPhotoTakenAt: shipment.podPhotoTakenAt,
    podPhotoTakenBy: shipment.podPhotoTakenBy,
    signatures: shipment.signatures,
  };
}

export function buildBeritaAcaraFromBoothReceipt(
  receipt: BoothReceiptRecord,
  options: {
    eventName?: string;
    linkedShipment?: CourierShipment | null;
    boothName?: string;
  } = {}
): SuratJalanDocumentData {
  const shipment = options.linkedShipment || null;
  const boothLabel = options.boothName || receipt.boothName || 'Booth';
  const cleanRef = (receipt.referenceNo || receipt.id).trim();
  return {
    documentNo: cleanRef.replace(/^(OUT|TRP)-/i, 'BA-'),
    docKind: 'BERITA_ACARA',
    sourceType: 'BOOTH_RECEIPT',
    issuedAt: receipt.receivedAt || receipt.receivedDate,
    dateLabel: receipt.receivedDate,
    eventName: options.eventName?.trim() || undefined,
    senderName: receipt.sourceName || 'Storage Asal',
    recipientName: receipt.receivedByName || `PIC ${boothLabel}`,
    recipientAddress: boothLabel,
    resi: shipment?.resi,
    courierName: shipment?.courierName,
    vehicleLabel:
      shipment?.vehicleLabel && shipment.vehicleLabel !== '-' ? shipment.vehicleLabel : undefined,
    distanceKm: shipment ? getShipmentDistanceKm(shipment) : undefined,
    notes: receipt.notes || undefined,
    lines: receipt.items.map((l, idx) => ({
      id: `${l.itemId || 'item'}-${idx}`,
      referenceNo: receipt.referenceNo,
      plu: l.plu || '-',
      barcode: l.barcode || '-',
      namaBarang: l.namaBarang,
      qty: l.qtySent > 0 ? l.qtySent : l.qtyReceived,
      receivedQty: l.qtyReceived,
      note: l.note || '',
    })),
    podPhotoDataUrl: shipment?.podPhotoDataUrl,
    podPhotoCaption: shipment?.podPhotoCaption,
    podPhotoTakenAt: shipment?.podPhotoTakenAt,
    podPhotoTakenBy: shipment?.podPhotoTakenBy,
    signatures: receipt.signatures || shipment?.signatures,
  };
}

type HandoverSignatureRole = 'sender' | 'courier' | 'recipient';

function getSignatureStorageKey(data: SuratJalanDocumentData): string {
  const ref = (data.resi || data.documentNo || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '_');
  return `kartustok_handover_sig_v1_${data.sourceType}_${ref}`;
}

function loadStoredSignatures(data: SuratJalanDocumentData): HandoverSignatures {
  const fromDoc = data.signatures || {};
  try {
    const raw = window.localStorage.getItem(getSignatureStorageKey(data));
    if (!raw) return fromDoc;
    const parsed = JSON.parse(raw) as HandoverSignatures;
    return {
      sender: parsed.sender || fromDoc.sender,
      courier: parsed.courier || fromDoc.courier,
      recipient: parsed.recipient || fromDoc.recipient,
    };
  } catch {
    return fromDoc;
  }
}

function persistStoredSignatures(data: SuratJalanDocumentData, next: HandoverSignatures): void {
  try {
    window.localStorage.setItem(getSignatureStorageKey(data), JSON.stringify(next));
  } catch {
    // Ignore quota errors on restricted storage
  }
}

function formatSignedStamp(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

interface SuratJalanModalProps {
  data: SuratJalanDocumentData | null;
  onClose: () => void;
  onSaveSignatures?: (next: HandoverSignatures) => void;
}

export const SuratJalanModal: React.FC<SuratJalanModalProps> = ({
  data,
  onClose,
  onSaveSignatures,
}) => {
  const [showEditFields, setShowEditFields] = useState(false);
  const [docKind, setDocKind] = useState<HandoverDocKind>('SURAT_JALAN');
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
  const [mergeDuplicates, setMergeDuplicates] = useState<boolean>(true);
  const [itemsPerPage, setItemsPerPage] = useState<'AUTO' | 10 | 15 | 20>(10);
  const [paperLayout, setPaperLayout] = useState<
    'a4-portrait' | 'a4-landscape' | 'a5-landscape' | 'thermal-58' | 'thermal-80'
  >('a4-portrait');
  const [compactPrint, setCompactPrint] = useState<boolean>(true);
  const [showLegacySplit, setShowLegacySplit] = useState<boolean>(false);
  const [signatures, setSignatures] = useState<HandoverSignatures>({});
  const [activeSignSlot, setActiveSignSlot] = useState<HandoverSignatureRole | null>(null);

  const isBeritaAcara = docKind === 'BERITA_ACARA';
  const headingTitle = isBeritaAcara ? 'BERITA ACARA SERAH TERIMA' : 'SURAT JALAN';
  const shortDocLabel = isBeritaAcara ? 'Berita Acara' : 'Surat Jalan';

  useEffect(() => {
    if (!data) {
      setQrDataUrl(null);
      setShowEditFields(false);
      setCopied(false);
      setActiveRefFilter('ALL');
      setDocNoOverrides({});
      setSignatures({});
      setActiveSignSlot(null);
      return;
    }
    setDocKind(data.docKind || 'SURAT_JALAN');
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
    setShowLegacySplit(false);
    setSignatures(loadStoredSignatures(data));
    setActiveSignSlot(null);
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

  const consolidateLines = (sourceLines: SuratJalanLine[]): SuratJalanLine[] => {
    if (!mergeDuplicates) return sourceLines;
    const map = new Map<string, SuratJalanLine>();
    for (const line of sourceLines) {
      const key = `${(line.plu || '').trim().toLowerCase()}|${(line.barcode || '').trim().toLowerCase()}|${line.namaBarang.trim().toLowerCase()}`;
      const existing = map.get(key);
      if (existing) {
        existing.qty += Number(line.qty) || 0;
        if (line.referenceNo && !existing.referenceNo?.includes(line.referenceNo)) {
          existing.referenceNo = existing.referenceNo
            ? `${existing.referenceNo}, ${line.referenceNo}`
            : line.referenceNo;
        }
        if (line.note && !existing.note?.includes(line.note)) {
          existing.note = existing.note ? `${existing.note}; ${line.note}` : line.note;
        }
      } else {
        map.set(key, { ...line, qty: Number(line.qty) || 0 });
      }
    }
    return Array.from(map.values());
  };

  const visibleLines = useMemo(
    () => consolidateLines(activeGroup ? activeGroup.lines : data?.lines || []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeGroup, data, mergeDuplicates]
  );

  const isThermalLayout = paperLayout === 'thermal-58' || paperLayout === 'thermal-80';

  const estimatedPageCount = useMemo(() => {
    if (isThermalLayout) return 1;
    if (visibleLines.length === 0) return 1;
    if (itemsPerPage === 'AUTO') {
      const perSheet = paperLayout === 'a5-landscape' ? (compactPrint ? 12 : 8) : compactPrint ? 24 : 16;
      return Math.max(1, Math.ceil(visibleLines.length / perSheet));
    }
    return Math.max(1, Math.ceil(visibleLines.length / itemsPerPage));
  }, [visibleLines.length, itemsPerPage, paperLayout, compactPrint, isThermalLayout]);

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

  const buildRowsHtml = (linesToRender: SuratJalanLine[], startIndex = 0) =>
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
                <td class="c-center">${startIndex + idx + 1}</td>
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
                <td class="c-center mono">${
                  line.receivedQty !== undefined
                    ? `<strong>${line.receivedQty} pcs</strong>`
                    : '<span class="write-line"></span>'
                }</td>
                <td class="check-cell">
                  <span class="chk"><span class="box"></span> Sesuai</span>
                  <span class="chk"><span class="box"></span> Krg/Rsk</span>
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
                <td style="height:22px;">&nbsp;</td>
                <td class="c-right">&nbsp;</td>
                <td class="c-center"><span class="write-line"></span></td>
                <td class="check-cell">
                  <span class="chk"><span class="box"></span> Sesuai</span>
                  <span class="chk"><span class="box"></span> Krg/Rsk</span>
                </td>
                <td>&nbsp;</td>
              </tr>`
            )
            .join('');

  const pageSizeCss =
    paperLayout === 'a4-landscape'
      ? 'A4 landscape'
      : paperLayout === 'a5-landscape'
      ? 'A5 landscape'
      : paperLayout === 'thermal-58'
      ? '58mm auto'
      : paperLayout === 'thermal-80'
      ? '80mm auto'
      : 'A4 portrait';

  const buildThermalDocumentHtml = (
    docTitle: string,
    sections: Array<{
      docNoLabel: string;
      refLabel?: string;
      lines: SuratJalanLine[];
      includeQr: boolean;
    }>
  ) => {
    const is58 = paperLayout === 'thermal-58';
    const widthMm = is58 ? '54mm' : '74mm';
    const bodyFont = is58 ? '9.5px' : '10.5px';
    const qrSize = is58 ? '96px' : '116px';

    const receipts = sections.map((sec) => {
      const secTotalQty = sec.lines.reduce((sum, l) => sum + (Number(l.qty) || 0), 0);
      const itemsHtml =
        sec.lines.length > 0
          ? sec.lines
              .map(
                (line, idx) => `<div class="item">
                  <div class="item-top">
                    <span>${idx + 1}. ${escapeHtml(line.namaBarang)}</span>
                    <strong>${line.qty} pcs</strong>
                  </div>
                  <div class="item-sub">${escapeHtml(
                    [line.plu && line.plu !== '-' ? `PLU ${line.plu}` : '', line.barcode && line.barcode !== '-' ? line.barcode : '']
                      .filter(Boolean)
                      .join(' · ') || '-'
                  )}</div>
                </div>`
              )
              .join('')
          : '<div class="muted">(Daftar barang diisi manual)</div>';

      return `<section class="receipt page-break">
        <div class="center">
          <div class="brand">${escapeHtml(headingTitle)}</div>
          ${data.eventName ? `<div class="sub">${escapeHtml(data.eventName)}</div>` : ''}
          <div class="doc-no">${escapeHtml(sec.docNoLabel)}</div>
          <div class="sub">${escapeHtml(displayDate)}${displayTime ? ` ${escapeHtml(displayTime)}` : ''}</div>
          ${data.resi ? `<div class="sub">Resi: ${escapeHtml(data.resi)}</div>` : ''}
        </div>
        <div class="dash"></div>
        <div class="meta">
          <div><span>Asal:</span> ${escapeHtml(effectiveSender)}</div>
          <div><span>Tujuan:</span> ${escapeHtml(effectiveRecipient)}</div>
          ${recipientAddress.trim() ? `<div class="sub">${escapeHtml(recipientAddress.trim())}</div>` : ''}
          ${courierName.trim() ? `<div><span>Kurir:</span> ${escapeHtml(courierName.trim())}${vehicleLabel.trim() ? ` (${escapeHtml(vehicleLabel.trim())})` : ''}</div>` : ''}
          ${notes.trim() ? `<div><span>Ket:</span> ${escapeHtml(notes.trim())}</div>` : ''}
        </div>
        <div class="dash"></div>
        ${itemsHtml}
        <div class="dash"></div>
        <div class="total-row">
          <span>TOTAL (${sec.lines.length} SKU)</span>
          <strong>${secTotalQty} pcs</strong>
        </div>
        ${
          sec.includeQr && qrDataUrl
            ? `<div class="center qr-wrap"><img src="${qrDataUrl}" alt="QR" /><div class="sub">${escapeHtml(qrPayload)}</div></div>`
            : ''
        }
        <div class="sig">
          <div>
            Pengirim<br />
            ${
              signatures.sender?.dataUrl
                ? `<img src="${signatures.sender.dataUrl}" alt="TTD Pengirim" style="max-height:28px;max-width:95%;object-fit:contain;margin:2px auto;display:block;" />`
                : '<br /><br />'
            }
            (${escapeHtml(signatures.sender?.signerName || '...............')})
          </div>
          <div>
            Penerima<br />
            ${
              signatures.recipient?.dataUrl
                ? `<img src="${signatures.recipient.dataUrl}" alt="TTD Penerima" style="max-height:28px;max-width:95%;object-fit:contain;margin:2px auto;display:block;" />`
                : '<br /><br />'
            }
            (${escapeHtml(signatures.recipient?.signerName || '...............')})
          </div>
        </div>
        <div class="center muted stamp">Cek fisik sebelum tanda tangan</div>
      </section>`;
    });

    return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(docTitle)}</title>
  <style>
    @page { size: ${pageSizeCss}; margin: 2mm; }
    * { box-sizing: border-box; }
    body {
      font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace;
      font-size: ${bodyFont};
      line-height: 1.3;
      color: #000;
      margin: 0;
      padding: 0;
    }
    .receipt { width: ${widthMm}; margin: 0 auto; padding: 2mm 0; }
    .page-break { page-break-after: always; break-after: page; }
    .page-break:last-child { page-break-after: auto; break-after: auto; }
    .center { text-align: center; }
    .brand { font-size: 13px; font-weight: 800; letter-spacing: 0.06em; }
    .doc-no { font-weight: 700; margin-top: 2px; }
    .sub { font-size: 8.5px; color: #222; }
    .muted { font-size: 8.5px; color: #333; }
    .dash { border-top: 1px dashed #000; margin: 4px 0; }
    .meta div { margin-bottom: 1.5px; }
    .meta span { font-weight: 700; }
    .item { margin-bottom: 3.5px; }
    .item-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 6px; }
    .item-top strong { white-space: nowrap; }
    .item-sub { font-size: 8px; color: #333; }
    .total-row { display: flex; justify-content: space-between; font-size: 11px; font-weight: 800; }
    .qr-wrap { margin-top: 6px; }
    .qr-wrap img { width: ${qrSize}; height: ${qrSize}; display: inline-block; }
    .sig { display: flex; justify-content: space-between; text-align: center; margin-top: 8px; font-size: 8.5px; }
    .stamp { margin-top: 6px; }
  </style>
</head>
<body>${receipts.join('')}</body>
</html>`;
  };

  const paginateLines = (linesArr: SuratJalanLine[]): SuratJalanLine[][] => {
    if (linesArr.length === 0) return [[]];
    if (itemsPerPage === 'AUTO') return [linesArr];
    const chunks: SuratJalanLine[][] = [];
    for (let i = 0; i < linesArr.length; i += itemsPerPage) {
      chunks.push(linesArr.slice(i, i + itemsPerPage));
    }
    return chunks;
  };

  const buildPrintDocumentHtml = (
    docTitle: string,
    sections: Array<{
      docNoLabel: string;
      refLabel?: string;
      lines: SuratJalanLine[];
      includeQr: boolean;
    }>
  ) => {
    const pad = compactPrint ? '3.5px 5px' : '7px 6px';
    const marginMm = compactPrint ? '8mm' : '14mm';
    const fontSize = compactPrint ? '9.5px' : '11px';

    const renderedPages: string[] = [];
    sections.forEach((sec) => {
      const pages = paginateLines(sec.lines);
      const secTotalQty = sec.lines.reduce((sum, l) => sum + (Number(l.qty) || 0), 0);
      let runningIdx = 0;

      pages.forEach((pageLines, pIdx) => {
        const isFirst = pIdx === 0;
        const isLast = pIdx === pages.length - 1;
        const rowsHtml = buildRowsHtml(pageLines, runningIdx);
        runningIdx += pageLines.length;

        renderedPages.push(`<section class="sheet page-break">
          <div class="header${compactPrint ? ' compact' : ''}">
            <div>
              <h1 class="title">${escapeHtml(headingTitle)}</h1>
              <div class="subtitle">${
                isBeritaAcara ? 'Bukti Resmi Serah Terima Barang' : 'Serah Terima &amp; Cek Fisik'
              }${
                sec.refLabel ? ` · Ref: ${escapeHtml(sec.refLabel)}` : ''
              }${data.eventName ? ` · ${escapeHtml(data.eventName)}` : ''}</div>
            </div>
            <div class="header-right">
              <div class="doc-meta">
                <div class="doc-no">${escapeHtml(sec.docNoLabel)}</div>
                <div>Tgl: <strong>${escapeHtml(displayDate)}</strong> · Hal <strong>${pIdx + 1}/${pages.length}</strong></div>
                ${data.resi ? `<div style="color:#1e40af;font-family:monospace;">Resi: ${escapeHtml(data.resi)}</div>` : ''}
              </div>
              ${
                sec.includeQr && isFirst && qrDataUrl
                  ? `<div class="qr-box"><img src="${qrDataUrl}" alt="QR" /><div class="qr-cap">${data.resi ? 'RESI' : 'DOK'}</div></div>`
                  : ''
              }
            </div>
          </div>

          ${
            isFirst
              ? `<div class="info-grid${compactPrint ? ' compact' : ''}">
                  <div class="info-box">
                    <div class="info-label">Pengirim / Asal</div>
                    <div class="info-main">${escapeHtml(effectiveSender)}</div>
                    ${courierName.trim() ? `<div class="info-row">Kurir: <strong>${escapeHtml(courierName.trim())}</strong>${vehicleLabel.trim() ? ` (${escapeHtml(vehicleLabel.trim())})` : ''}</div>` : ''}
                    ${data.distanceKm !== undefined ? `<div class="info-row">Jarak: ${escapeHtml(formatKm(data.distanceKm))} km</div>` : ''}
                  </div>
                  <div class="info-box">
                    <div class="info-label">Penerima / Tujuan</div>
                    <div class="info-main">${escapeHtml(effectiveRecipient)}</div>
                    ${recipientAddress.trim() ? `<div class="info-row">${escapeHtml(recipientAddress.trim())}</div>` : ''}
                    ${notes.trim() ? `<div class="info-row">Catatan: ${escapeHtml(notes.trim())}</div>` : ''}
                  </div>
                </div>`
              : ''
          }

          <table>
            <thead>
              <tr>
                <th class="c-center" style="width:24px;">No</th>
                <th style="width:120px;">PLU / Barcode</th>
                <th>Nama Barang</th>
                <th class="c-right" style="width:62px;">Qty</th>
                <th class="c-center" style="width:58px;">Fisik</th>
                <th style="width:122px;">Cek Penerima</th>
                <th style="width:92px;">Ket.</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
            ${
              isLast
                ? `<tfoot>
                    <tr>
                      <td colspan="3" class="c-right">TOTAL (${sec.lines.length} SKU${mergeDuplicates ? ' tergabung' : ''})</td>
                      <td class="c-right mono">${secTotalQty} pcs</td>
                      <td class="c-center"><span class="write-line"></span></td>
                      <td colspan="2" style="font-weight:500;font-size:8.5px;color:#475569;">Diisi saat cek fisik</td>
                    </tr>
                  </tfoot>`
                : ''
            }
          </table>

          ${
            isLast
              ? `${
                  compactPrint
                    ? ''
                    : `<div class="verify-box">
                        <div class="verify-title">Instruksi Pemeriksaan Fisik Penerima</div>
                        <div>Hitung dan periksa kondisi seluruh barang bersama pengantar sebelum tanda tangan.</div>
                      </div>`
                }
                ${
                  data.podPhotoDataUrl
                    ? `<div style="margin:6px 0;padding:6px;border:1px solid #cbd5e1;border-radius:4px;display:flex;align-items:center;gap:10px;page-break-inside:avoid;">
                        <img src="${escapeHtml(data.podPhotoDataUrl)}" alt="Bukti Serah Terima" style="width:92px;height:68px;object-fit:cover;border-radius:3px;border:1px solid #cbd5e1;" />
                        <div style="font-size:8.5px;color:#334155;">
                          <div style="font-weight:700;color:#0f172a;">Foto Bukti Serah Terima (POD)</div>
                          ${data.podPhotoCaption ? `<div>${escapeHtml(data.podPhotoCaption)}</div>` : ''}
                          ${data.podPhotoTakenBy ? `<div>Oleh: ${escapeHtml(data.podPhotoTakenBy)}</div>` : ''}
                        </div>
                      </div>`
                    : ''
                }
                <div class="sig-grid${compactPrint ? ' compact' : ''}">
                  <div class="sig-col">
                    <div class="sig-role">Pengirim</div>
                    <div class="sig-space">${
                      signatures.sender?.dataUrl
                        ? `<img src="${signatures.sender.dataUrl}" alt="TTD Pengirim" style="max-height:${compactPrint ? '28px' : '44px'};max-width:100%;object-fit:contain;margin:0 auto;display:block;" />`
                        : ''
                    }</div>
                    <div class="sig-name">( ${escapeHtml(signatures.sender?.signerName || effectiveSender)} )</div>
                    ${
                      signatures.sender?.signedAt
                        ? `<div style="font-size:7.5px;color:#475569;margin-top:2px;">TTD digital · ${escapeHtml(formatSignedStamp(signatures.sender.signedAt))}</div>`
                        : ''
                    }
                  </div>
                  <div class="sig-col">
                    <div class="sig-role">Kurir / Transporter</div>
                    <div class="sig-space">${
                      signatures.courier?.dataUrl
                        ? `<img src="${signatures.courier.dataUrl}" alt="TTD Kurir" style="max-height:${compactPrint ? '28px' : '44px'};max-width:100%;object-fit:contain;margin:0 auto;display:block;" />`
                        : ''
                    }</div>
                    <div class="sig-name">( ${escapeHtml(signatures.courier?.signerName || courierName.trim() || '................')} )</div>
                    ${
                      signatures.courier?.signedAt
                        ? `<div style="font-size:7.5px;color:#475569;margin-top:2px;">TTD digital · ${escapeHtml(formatSignedStamp(signatures.courier.signedAt))}</div>`
                        : ''
                    }
                  </div>
                  <div class="sig-col">
                    <div class="sig-role">Penerima / PIC Booth</div>
                    <div class="sig-space">${
                      signatures.recipient?.dataUrl
                        ? `<img src="${signatures.recipient.dataUrl}" alt="TTD Penerima" style="max-height:${compactPrint ? '28px' : '44px'};max-width:100%;object-fit:contain;margin:0 auto;display:block;" />`
                        : ''
                    }</div>
                    <div class="sig-name">( ${escapeHtml(signatures.recipient?.signerName || effectiveRecipient)} )</div>
                    ${
                      signatures.recipient?.signedAt
                        ? `<div style="font-size:7.5px;color:#475569;margin-top:2px;">TTD digital · ${escapeHtml(formatSignedStamp(signatures.recipient.signedAt))}</div>`
                        : ''
                    }
                  </div>
                </div>`
              : `<div style="font-size:8.5px;color:#64748b;text-align:right;">Bersambung ke halaman ${pIdx + 2} / ${pages.length} →</div>`
          }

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
            <span>${escapeHtml(sec.docNoLabel)} · Hal ${pIdx + 1}/${pages.length}</span>
          </div>
        </section>`);
      });
    });

    return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(docTitle)}</title>
  <style>
    @page { size: ${pageSizeCss}; margin: ${marginMm}; }
    * { box-sizing: border-box; }
    body {
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      color: #0f172a;
      margin: 0;
      padding: 0;
      font-size: ${fontSize};
      line-height: ${compactPrint ? '1.28' : '1.42'};
    }
    .sheet { width: 100%; }
    .page-break { page-break-after: always; break-after: page; }
    .page-break:last-child { page-break-after: auto; break-after: auto; }
    .header {
      display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;
      border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 10px;
    }
    .header.compact { padding-bottom: 5px; margin-bottom: 7px; }
    .title { font-size: ${compactPrint ? '15px' : '19px'}; font-weight: 800; letter-spacing: 0.04em; margin: 0; }
    .subtitle { font-size: ${compactPrint ? '9px' : '10.5px'}; color: #475569; margin-top: 1px; }
    .header-right { display: flex; align-items: flex-start; gap: 8px; text-align: right; }
    .doc-meta { font-size: ${compactPrint ? '9px' : '10.5px'}; }
    .doc-no { font-family: ui-monospace, monospace; font-size: ${compactPrint ? '12px' : '14px'}; font-weight: 700; }
    .qr-box { border: 1px solid #cbd5e1; border-radius: 4px; padding: 2px; text-align: center; background: #fff; }
    .qr-box img { width: ${compactPrint ? '42px' : '62px'}; height: ${compactPrint ? '42px' : '62px'}; display: block; }
    .qr-cap { font-family: monospace; font-size: 7px; color: #475569; }
    .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 10px; }
    .info-grid.compact { margin-bottom: 7px; gap: 6px; }
    .info-box { border: 1px solid #cbd5e1; border-radius: 4px; padding: ${compactPrint ? '5px 8px' : '8px 10px'}; }
    .info-label { font-size: 8px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: #64748b; }
    .info-main { font-size: ${compactPrint ? '10.5px' : '12px'}; font-weight: 700; }
    .info-row { font-size: ${compactPrint ? '9px' : '10px'}; color: #334155; }
    table { width: 100%; border-collapse: collapse; margin-bottom: ${compactPrint ? '6px' : '12px'}; }
    thead { display: table-header-group; }
    tr { page-break-inside: avoid; }
    th {
      background: #f1f5f9; color: #0f172a; font-weight: 700; font-size: ${compactPrint ? '8.5px' : '9.5px'};
      text-transform: uppercase; border: 1px solid #94a3b8; padding: ${pad}; text-align: left;
    }
    td { border: 1px solid #cbd5e1; padding: ${pad}; vertical-align: top; font-size: ${compactPrint ? '9px' : '10px'}; }
    tfoot td { background: #f8fafc; font-weight: 700; border-top: 1.5px solid #64748b; }
    .c-center { text-align: center; }
    .c-right { text-align: right; }
    .mono { font-family: ui-monospace, monospace; font-size: ${compactPrint ? '8.5px' : '9.5px'}; }
    .strong { font-weight: 700; }
    .item-name { font-weight: 600; color: #0f172a; }
    .item-sub { font-size: 8px; color: #64748b; font-family: monospace; }
    .write-line { display: inline-block; width: 38px; border-bottom: 1px solid #475569; height: 11px; }
    .check-cell { white-space: nowrap; font-size: ${compactPrint ? '8px' : '9px'}; color: #334155; }
    .chk { display: inline-flex; align-items: center; gap: 2px; margin-right: 4px; }
    .box { display: inline-block; width: 8px; height: 8px; border: 1px solid #334155; border-radius: 1px; }
    .note-cell { color: #475569; font-size: 8.5px; }
    .verify-box { border: 1px dashed #94a3b8; background: #f8fafc; border-radius: 4px; padding: 7px 10px; margin-bottom: 10px; font-size: 9.5px; }
    .verify-title { font-weight: 700; margin-bottom: 2px; }
    .sig-grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px; margin-top: 8px; page-break-inside: avoid; }
    .sig-grid.compact { gap: 8px; margin-top: 6px; }
    .sig-col { border: 1px solid #cbd5e1; border-radius: 4px; padding: ${compactPrint ? '5px' : '8px'}; text-align: center; }
    .sig-role { font-size: 9px; font-weight: 700; }
    .sig-space { height: ${compactPrint ? '30px' : '48px'}; }
    .sig-name { border-top: 1px solid #64748b; padding-top: 3px; font-size: 9px; font-weight: 600; }
    .footer-stamp { margin-top: ${compactPrint ? '5px' : '10px'}; font-size: 8px; color: #64748b; display: flex; justify-content: space-between; }
  </style>
</head>
<body>${renderedPages.join('')}</body>
</html>`;
  };

  const handlePrint = () => {
    const sections = [
      {
        docNoLabel: effectiveDocNo,
        refLabel: activeGroup?.referenceNo,
        lines: visibleLines,
        includeQr: true,
      },
    ];
    const html = isThermalLayout
      ? buildThermalDocumentHtml(`${shortDocLabel} ${effectiveDocNo}`, sections)
      : buildPrintDocumentHtml(`${shortDocLabel} ${effectiveDocNo}`, sections);
    printHtmlDocument(html);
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
                {shortDocLabel} · <span className="font-mono">{effectiveDocNo}</span>
              </h2>
              <p className="text-[11px] text-slate-500">
                Bisa ditandatangani langsung di layar HP tanpa cetak kertas, atau simpan PDF / cetak A4
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setDocKind('SURAT_JALAN')}
                className={`px-2.5 py-1 rounded-md transition-colors ${
                  docKind === 'SURAT_JALAN'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Surat Jalan
              </button>
              <button
                type="button"
                onClick={() => setDocKind('BERITA_ACARA')}
                className={`px-2.5 py-1 rounded-md transition-colors ${
                  docKind === 'BERITA_ACARA'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Berita Acara
              </button>
            </div>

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
              {isThermalLayout
                ? `Cetak Thermal ${paperLayout === 'thermal-58' ? '58mm' : '80mm'}`
                : 'Cetak / PDF (1 Dok)'}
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

        {/* Legacy multi-ref notice — defaults to 1 unified Surat Jalan */}
        {hasMultipleDocs && (
          <div className="px-4 sm:px-5 py-2 bg-blue-50/60 border-b border-blue-200 space-y-2 text-xs shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-blue-950">
                <strong className="font-semibold">1 Nomor Surat Jalan aktif</strong> · Menggabungkan{' '}
                {data.lines.length} SKU dari {docGroups.length} kode referensi lama ke{' '}
                <span className="font-mono font-semibold">{effectiveDocNo}</span>.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowLegacySplit((v) => !v)}
                  className="text-[11px] font-medium text-blue-800 hover:underline whitespace-nowrap"
                >
                  {showLegacySplit ? 'Sembunyikan Opsi Pisah' : `Opsi Pisah (${docGroups.length})`}
                </button>
              </div>
            </div>
            {showLegacySplit && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-blue-200/70">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActiveRefFilter('ALL')}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap ${
                      activeRefFilter === 'ALL'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    1 Dokumen Gabungan ({data.lines.length} SKU)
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
                    const sections = docGroups.map((g) => ({
                      docNoLabel: docNoOverrides[g.referenceNo]?.trim() || g.docNo,
                      refLabel: g.referenceNo,
                      lines: consolidateLines(g.lines),
                      includeQr: true,
                    }));
                    const html = isThermalLayout
                      ? buildThermalDocumentHtml(
                          `Surat Jalan Terpisah (${docGroups.length} Dokumen)`,
                          sections
                        )
                      : buildPrintDocumentHtml(
                          `Surat Jalan Terpisah (${docGroups.length} Dokumen)`,
                          sections
                        );
                    printHtmlDocument(html);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-blue-900 bg-white border border-blue-300 rounded-md hover:bg-blue-100/70 transition-colors whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Cetak Terpisah ({docGroups.length})
                </button>
              </div>
            )}
          </div>
        )}

        {/* Paper-saving print options bar */}
        <div className="px-4 sm:px-5 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={mergeDuplicates}
                onChange={(e) => setMergeDuplicates(e.target.checked)}
                className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              Gabung SKU/PLU sama
            </label>

            {!isThermalLayout && (
              <>
                <label className="inline-flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={compactPrint}
                    onChange={(e) => setCompactPrint(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  Hemat kertas (padat)
                </label>

                <label className="inline-flex items-center gap-1.5 text-slate-600">
                  <span>Per hal:</span>
                  <select
                    value={itemsPerPage}
                    onChange={(e) => {
                      const val = e.target.value;
                      setItemsPerPage(val === 'AUTO' ? 'AUTO' : (Number(val) as 10 | 15 | 20));
                    }}
                    className="px-2 py-0.5 bg-white border border-slate-300 rounded text-[11px] font-medium text-slate-800 focus:outline-none focus:border-blue-600"
                  >
                    <option value={10}>10 SKU / hal</option>
                    <option value={15}>15 SKU / hal</option>
                    <option value={20}>20 SKU / hal</option>
                    <option value="AUTO">Otomatis padat</option>
                  </select>
                </label>
              </>
            )}

            <label className="inline-flex items-center gap-1.5 text-slate-600">
              <span>Kertas:</span>
              <select
                value={paperLayout}
                onChange={(e) =>
                  setPaperLayout(
                    e.target.value as
                      | 'a4-portrait'
                      | 'a4-landscape'
                      | 'a5-landscape'
                      | 'thermal-58'
                      | 'thermal-80'
                  )
                }
                className="px-2 py-0.5 bg-white border border-slate-300 rounded text-[11px] font-medium text-slate-800 focus:outline-none focus:border-blue-600"
              >
                <option value="a4-portrait">A4 Tegak</option>
                <option value="a4-landscape">A4 Mendatar</option>
                <option value="a5-landscape">A5 (½ A4)</option>
                <option value="thermal-58">Thermal 58mm</option>
                <option value="thermal-80">Thermal 80mm</option>
              </select>
            </label>
          </div>

          <span className="font-mono text-slate-600 whitespace-nowrap">
            {visibleLines.length} SKU ·{' '}
            {isThermalLayout
              ? `1 struk (${paperLayout === 'thermal-58' ? '58mm' : '80mm'})`
              : `Est. ${estimatedPageCount} hal`}
          </span>
        </div>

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
          <div
            className={`mx-auto bg-white border border-slate-300 rounded-lg shadow-sm space-y-5 text-slate-900 transition-all ${
              paperLayout === 'thermal-58'
                ? 'max-w-[290px] p-4 font-mono text-[11px]'
                : paperLayout === 'thermal-80'
                ? 'max-w-[360px] p-4 font-mono text-xs'
                : 'max-w-[794px] p-5 sm:p-8'
            }`}
          >
            {/* Document Header */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b-2 border-slate-900 pb-4">
              <div>
                <h3 className="text-xl sm:text-2xl font-extrabold tracking-wide text-slate-900">
                  {headingTitle}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isBeritaAcara
                    ? 'Bukti Resmi Serah Terima & Pemeriksaan Fisik Barang'
                    : 'Dokumen Serah Terima & Pemeriksaan Fisik Barang'}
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
                          <td className="border border-slate-300 py-2 px-2.5 text-center font-mono">
                            {line.receivedQty !== undefined ? (
                              <strong className="text-emerald-800">{line.receivedQty} pcs</strong>
                            ) : (
                              <span className="inline-block w-11 border-b border-slate-400 h-4" />
                            )}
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

            {/* 3-Column Formal Signatures (Interactive Digital Signing) */}
            {(() => {
              const signedCount = [
                signatures.sender?.dataUrl,
                signatures.courier?.dataUrl,
                signatures.recipient?.dataUrl,
              ].filter(Boolean).length;
              const slots: Array<{
                role: HandoverSignatureRole;
                title: string;
                subtitle: string;
                fallbackName: string;
                emptyDate: string;
              }> = [
                {
                  role: 'sender',
                  title: 'Disiapkan / Pengirim',
                  subtitle: 'Admin Gudang / Event',
                  fallbackName: effectiveSender,
                  emptyDate: `Tgl: ${displayDate}`,
                },
                {
                  role: 'courier',
                  title: 'Pengantar / Transporter',
                  subtitle: vehicleLabel.trim() || 'Kurir / Driver',
                  fallbackName: courierName.trim() || '............................',
                  emptyDate: 'Tgl: .... / .... / ........',
                },
                {
                  role: 'recipient',
                  title: 'Penerima Barang',
                  subtitle: 'Sudah dicek fisik & diterima',
                  fallbackName: effectiveRecipient,
                  emptyDate: 'Tgl & Jam: .... / .... / ........',
                },
              ];

              return (
                <div className="space-y-2 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-slate-800 inline-flex items-center gap-1.5">
                      <PenLine className="w-3.5 h-3.5 text-slate-600" />
                      Tanda Tangan Digital ({signedCount}/3 terisi)
                    </span>
                    <span className="text-slate-500">
                      Ketuk kotak di bawah untuk tanda tangan langsung di layar HP
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 text-center text-xs">
                    {slots.map((slot) => {
                      const saved = signatures[slot.role];
                      const hasSig = Boolean(saved?.dataUrl);
                      return (
                        <div
                          key={slot.role}
                          className={`border rounded-lg p-3 flex flex-col justify-between transition-colors ${
                            hasSig
                              ? 'border-emerald-300 bg-emerald-50/30'
                              : 'border-slate-200 bg-white'
                          }`}
                        >
                          <div>
                            <div className="font-semibold text-slate-900">{slot.title}</div>
                            <div className="text-[10px] text-slate-500">{slot.subtitle}</div>
                          </div>

                          <button
                            type="button"
                            onClick={() => setActiveSignSlot(slot.role)}
                            className="my-2 h-16 w-full rounded-md border border-dashed border-slate-300 hover:border-slate-500 bg-white flex items-center justify-center px-2 transition-colors"
                          >
                            {hasSig ? (
                              <img
                                src={saved?.dataUrl}
                                alt={`Tanda tangan ${slot.title}`}
                                className="max-h-14 max-w-full object-contain"
                              />
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                                <PenLine className="w-3.5 h-3.5" />
                                Ketuk untuk TTD
                              </span>
                            )}
                          </button>

                          <div>
                            <div className="border-t border-slate-400 pt-1.5 font-medium text-slate-800 truncate">
                              ( {saved?.signerName || slot.fallbackName} )
                            </div>
                            <div className="text-[10px] text-slate-500 mt-0.5 truncate">
                              {hasSig && saved?.signedAt
                                ? `TTD · ${formatSignedStamp(saved.signedAt)}`
                                : slot.emptyDate}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {data.podPhotoDataUrl && (
              <div className="border border-slate-200 rounded-lg p-3 bg-slate-50 flex flex-col sm:flex-row items-start sm:items-center gap-3">
                <img
                  src={data.podPhotoDataUrl}
                  alt="Foto bukti serah terima"
                  className="w-28 h-20 object-cover rounded-md border border-slate-300 bg-white shrink-0"
                />
                <div className="text-[11px] text-slate-700 space-y-0.5 min-w-0">
                  <div className="font-semibold text-slate-900">Foto Bukti Serah Terima (POD)</div>
                  {data.podPhotoCaption && <div>{data.podPhotoCaption}</div>}
                  <div className="text-slate-500 font-mono text-[10px]">
                    {[
                      data.podPhotoTakenBy ? `Oleh: ${data.podPhotoTakenBy}` : '',
                      data.podPhotoTakenAt ? formatDateId(data.podPhotoTakenAt) : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {activeSignSlot && (() => {
        const meta: Record<
          HandoverSignatureRole,
          { title: string; label: string; defaultName: string }
        > = {
          sender: {
            title: 'Tanda Tangan Pengirim',
            label: 'Pengirim',
            defaultName: effectiveSender,
          },
          courier: {
            title: 'Tanda Tangan Kurir / Transporter',
            label: 'Kurir / Transporter',
            defaultName: courierName.trim(),
          },
          recipient: {
            title: 'Tanda Tangan Penerima / PIC Booth',
            label: 'Penerima / PIC Booth',
            defaultName: effectiveRecipient,
          },
        };
        const current = meta[activeSignSlot];
        const existing = signatures[activeSignSlot];
        return (
          <SignaturePadModal
            open={true}
            title={current.title}
            signerLabel={current.label}
            initialSignerName={existing?.signerName || current.defaultName}
            initialDataUrl={existing?.dataUrl || ''}
            onClose={() => setActiveSignSlot(null)}
            onSave={({ dataUrl, signerName: savedName }) => {
              const next: HandoverSignatures = { ...signatures };
              if (dataUrl) {
                next[activeSignSlot] = {
                  dataUrl,
                  signerName: savedName || current.defaultName || undefined,
                  signedAt: new Date().toISOString(),
                };
              } else {
                delete next[activeSignSlot];
              }
              setSignatures(next);
              persistStoredSignatures(data, next);
              onSaveSignatures?.(next);
              setActiveSignSlot(null);
            }}
          />
        );
      })()}
    </div>
  );
};
