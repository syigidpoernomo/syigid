import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Map as GoogleMap,
  AdvancedMarker,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import {
  X,
  FileDown,
  ImageDown,
  Map as MapIcon,
  Loader2,
  AlertTriangle,
  ExternalLink,
  Truck,
  MapPin,
  Clock,
  CheckCircle2,
  Printer,
  RefreshCw,
  MessageCircle,
  Copy,
  Check,
} from 'lucide-react';
import type { CourierShipment, ShipmentStatus } from '../types/stock';
import {
  buildShipmentWhatsAppMessage,
  buildShipmentWhatsAppUrl,
} from '../utils/shipmentShare';
import { FreeOsmMap } from './FreeOsmMap';

interface RouteReportModalProps {
  shipment: CourierShipment | null;
  eventName?: string;
  hasMapsKey: boolean;
  onClose: () => void;
}

type StaticMapType = 'roadmap' | 'hybrid';

const STATUS_LABEL_MAP: Record<ShipmentStatus, string> = {
  DISIAPKAN: 'Disiapkan',
  DALAM_PERJALANAN: 'Dalam Perjalanan',
  TIBA_TUJUAN: 'Menunggu Diterima PIC',
  SELESAI: 'Selesai',
};

function encodeSignedNumber(num: number): string {
  let sgnNum = num << 1;
  if (num < 0) sgnNum = ~sgnNum;
  let encoded = '';
  while (sgnNum >= 0x20) {
    encoded += String.fromCharCode((0x20 | (sgnNum & 0x1f)) + 63);
    sgnNum >>= 5;
  }
  encoded += String.fromCharCode(sgnNum + 63);
  return encoded;
}

function encodePolyline(points: Array<{ lat: number; lng: number }>): string {
  let prevLat = 0;
  let prevLng = 0;
  let result = '';
  for (const pt of points) {
    const lat = Math.round(pt.lat * 1e5);
    const lng = Math.round(pt.lng * 1e5);
    result += encodeSignedNumber(lat - prevLat);
    result += encodeSignedNumber(lng - prevLng);
    prevLat = lat;
    prevLng = lng;
  }
  return result;
}

function downsamplePath(
  points: Array<{ lat: number; lng: number }>,
  maxPoints = 64
): Array<{ lat: number; lng: number }> {
  if (points.length <= maxPoints) return points;
  const sampled: Array<{ lat: number; lng: number }> = [points[0]];
  const step = (points.length - 1) / (maxPoints - 1);
  for (let i = 1; i < maxPoints - 1; i++) {
    sampled.push(points[Math.round(i * step)]);
  }
  sampled.push(points[points.length - 1]);
  return sampled;
}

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
  if (!millis || millis <= 0) return '—';
  const totalMin = Math.max(1, Math.round(millis / 60000));
  if (totalMin < 60) return `${totalMin} menit`;
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return mins > 0 ? `${hours} jam ${mins} mnt` : `${hours} jam`;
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

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function sanitizeFilename(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'rute';
}

// Conditional child component so useMapsLibrary('routes') is only called inside <APIProvider>
const RoutesPolylineLoader: React.FC<{
  origin: { lat: number; lng: number };
  destination: { lat: number; lng: number };
  onResolved: (encoded: string) => void;
}> = ({ origin, destination, onResolved }) => {
  const routesLibrary = useMapsLibrary('routes');
  const onResolvedRef = useRef(onResolved);
  onResolvedRef.current = onResolved;

  useEffect(() => {
    if (!routesLibrary) return;
    let cancelled = false;

    const RouteClass = (
      routesLibrary as unknown as {
        Route?: {
          computeRoutes: (req: Record<string, unknown>) => Promise<{
            routes?: Array<{
              path?: Array<{ lat: () => number; lng: () => number } | { lat: number; lng: number }>;
            }>;
          }>;
        };
      }
    ).Route;

    if (!RouteClass?.computeRoutes) {
      onResolvedRef.current('');
      return;
    }

    void RouteClass.computeRoutes({
      origin,
      destination,
      travelMode: 'DRIVING',
      fields: ['path'],
    })
      .then((res) => {
        if (cancelled) return;
        const rawPath = res?.routes?.[0]?.path || [];
        const pts: Array<{ lat: number; lng: number }> = [];
        for (const p of rawPath) {
          const lat =
            typeof (p as { lat: () => number }).lat === 'function'
              ? (p as { lat: () => number }).lat()
              : (p as { lat: number }).lat;
          const lng =
            typeof (p as { lng: () => number }).lng === 'function'
              ? (p as { lng: () => number }).lng()
              : (p as { lng: number }).lng;
          if (Number.isFinite(lat) && Number.isFinite(lng)) {
            pts.push({ lat, lng });
          }
        }
        if (pts.length >= 2) {
          onResolvedRef.current(encodePolyline(downsamplePath(pts, 70)));
        } else {
          onResolvedRef.current('');
        }
      })
      .catch(() => {
        if (!cancelled) onResolvedRef.current('');
      });

    return () => {
      cancelled = true;
    };
  }, [routesLibrary, origin.lat, origin.lng, destination.lat, destination.lng]);

  return null;
};

interface InteractivePolylineHandle {
  setMap: (map: unknown) => void;
}

const InteractiveRoutePolylineLayer: React.FC<{
  origin: { lat: number; lng: number };
  destination: { lat: number; lng: number };
}> = ({ origin, destination }) => {
  const map = useMap();
  const routesLibrary = useMapsLibrary('routes');
  const coreLibrary = useMapsLibrary('core');
  const polylinesRef = useRef<InteractivePolylineHandle[]>([]);

  useEffect(() => {
    if (!map || !routesLibrary || !coreLibrary) return;
    let cancelled = false;

    const clearPolylines = () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };

    const bounds = new coreLibrary.LatLngBounds();
    bounds.extend(origin);
    bounds.extend(destination);
    map.fitBounds(bounds, 44);

    const RouteClass = (
      routesLibrary as unknown as {
        Route?: {
          computeRoutes: (req: Record<string, unknown>) => Promise<{
            routes?: Array<{
              path?: Array<{ lat: () => number; lng: () => number } | { lat: number; lng: number }>;
              createPolylines?: (opts?: Record<string, unknown>) => InteractivePolylineHandle[];
            }>;
          }>;
        };
      }
    ).Route;

    if (!RouteClass?.computeRoutes) return;

    void RouteClass.computeRoutes({
      origin,
      destination,
      travelMode: 'DRIVING',
      fields: ['path'],
    })
      .then((res) => {
        if (cancelled) return;
        clearPolylines();
        const route = res?.routes?.[0];
        if (!route) return;
        const created = route.createPolylines
          ? route.createPolylines({
              polylineOptions: {
                strokeColor: '#1D4ED8',
                strokeWeight: 4,
                strokeOpacity: 0.9,
              },
            })
          : [];
        created.forEach((p) => p.setMap(map));
        polylinesRef.current = created;

        const routeBounds = new coreLibrary.LatLngBounds();
        routeBounds.extend(origin);
        routeBounds.extend(destination);
        (route.path || []).forEach((pt) => {
          if (typeof (pt as { lat: () => number }).lat === 'function') {
            routeBounds.extend({
              lat: (pt as { lat: () => number }).lat(),
              lng: (pt as { lng: () => number }).lng(),
            });
          } else {
            routeBounds.extend(pt as { lat: number; lng: number });
          }
        });
        map.fitBounds(routeBounds, 44);
      })
      .catch(() => {
        // Leave markers + bounds fit cleanly on screen
      });

    return () => {
      cancelled = true;
      clearPolylines();
    };
  }, [map, routesLibrary, coreLibrary, origin.lat, origin.lng, destination.lat, destination.lng]);

  return null;
};

export const RouteReportModal: React.FC<RouteReportModalProps> = ({
  shipment,
  eventName,
  hasMapsKey,
  onClose,
}) => {
  const [mapType, setMapType] = useState<StaticMapType>('roadmap');
  const [mapsAuthFailed, setMapsAuthFailed] = useState(false);
  const [mapProvider, setMapProvider] = useState<'google' | 'osm'>(() =>
    hasMapsKey ? 'google' : 'osm'
  );
  const [encodedPolyline, setEncodedPolyline] = useState<string>('');
  const [polylineReady, setPolylineReady] = useState(false);

  const [mapDataUrl, setMapDataUrl] = useState<string | null>(null);
  const [mapLoading, setMapLoading] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [mapErrorCode, setMapErrorCode] = useState<string | null>(null);
  const [mapActivationUrl, setMapActivationUrl] = useState<string | null>(null);

  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);
  const [copiedProof, setCopiedProof] = useState(false);

  useEffect(() => {
    const onQuotaOrAuthFailure = () => setMapsAuthFailed(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaOrAuthFailure);
    const win = window as Window & { gm_authFailure?: () => void };
    const prev = win.gm_authFailure;
    win.gm_authFailure = () => {
      setMapsAuthFailed(true);
      if (typeof prev === 'function') prev();
    };
    return () => {
      window.removeEventListener('gmp-quota-exceeded', onQuotaOrAuthFailure);
      win.gm_authFailure = prev;
    };
  }, []);

  const canUseGoogleMaps = hasMapsKey && !mapsAuthFailed;
  const activeMapProvider: 'google' | 'osm' = canUseGoogleMaps ? mapProvider : 'osm';

  const printFrameRef = useRef<HTMLIFrameElement | null>(null);

  const hasCoords = Boolean(
    shipment &&
      Number.isFinite(shipment.origin.lat) &&
      Number.isFinite(shipment.origin.lng) &&
      Number.isFinite(shipment.destination.lat) &&
      Number.isFinite(shipment.destination.lng) &&
      (shipment.origin.lat !== 0 || shipment.origin.lng !== 0) &&
      (shipment.destination.lat !== 0 || shipment.destination.lng !== 0)
  );

  const googleMapsDirectionsUrl = useMemo(() => {
    if (!shipment) return '';
    const originParam = hasCoords
      ? `${shipment.origin.lat.toFixed(6)},${shipment.origin.lng.toFixed(6)}`
      : shipment.origin.address || shipment.origin.name;
    const destParam = hasCoords
      ? `${shipment.destination.lat.toFixed(6)},${shipment.destination.lng.toFixed(6)}`
      : shipment.destination.address || shipment.destination.name;
    const params = new URLSearchParams({
      api: '1',
      origin: originParam,
      destination: destParam,
      travelmode: 'driving',
    });
    return `https://www.google.com/maps/dir/?${params.toString()}`;
  }, [shipment, hasCoords]);

  // 1. Generate QR Code pointing directly to Google Maps route
  useEffect(() => {
    if (!shipment || !googleMapsDirectionsUrl) {
      setQrDataUrl(null);
      return;
    }
    let cancelled = false;
    void QRCode.toDataURL(googleMapsDirectionsUrl, {
      width: 240,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [shipment, googleMapsDirectionsUrl]);

  // 2. Reset polyline readiness when shipment changes (resolved via <RoutesPolylineLoader> when Google Maps key is active)
  useEffect(() => {
    setEncodedPolyline('');
    if (!shipment || !hasCoords || !canUseGoogleMaps) {
      setPolylineReady(true);
      return;
    }
    setPolylineReady(false);
  }, [shipment?.id, hasCoords, canUseGoogleMaps]);

  const handlePolylineResolved = useCallback((encoded: string) => {
    setEncodedPolyline(encoded);
    setPolylineReady(true);
  }, []);

  // 3. Fetch live Google Maps Static API PNG via server proxy (only when Google Maps is active)
  const fetchStaticMap = useCallback(async (forceRefresh = false) => {
    if (!shipment || !hasCoords || !canUseGoogleMaps) {
      setMapDataUrl(null);
      setMapError(null);
      setMapErrorCode(null);
      setMapActivationUrl(null);
      setMapLoading(false);
      return;
    }
    setMapLoading(true);
    setMapError(null);
    setMapErrorCode(null);
    setMapActivationUrl(null);

    try {
      const resp = await fetch('/api/maps/static-route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          originLat: shipment.origin.lat,
          originLng: shipment.origin.lng,
          destLat: shipment.destination.lat,
          destLng: shipment.destination.lng,
          currentLat: shipment.currentPosition?.lat,
          currentLng: shipment.currentPosition?.lng,
          encodedPolyline,
          maptype: mapType,
          forceRefresh,
        }),
      });

      const contentType = resp.headers.get('content-type') || '';
      if (!resp.ok || !contentType.startsWith('image/')) {
        const errBody = (await resp.json().catch(() => ({}))) as {
          available?: boolean;
          error?: string;
          errorCode?: string;
          activationUrl?: string;
          quotaExceeded?: boolean;
        };
        if (resp.status === 429 || errBody.quotaExceeded) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setMapDataUrl(null);
        setMapErrorCode(errBody.errorCode || null);
        setMapActivationUrl(errBody.activationUrl || null);
        setMapError(errBody.error || null);
        return;
      }

      const blob = await resp.blob();
      const dataUrl = await blobToDataUrl(blob);
      setMapDataUrl(dataUrl);
    } catch {
      setMapDataUrl(null);
      setMapErrorCode(null);
      setMapActivationUrl(null);
      setMapError(null);
    } finally {
      setMapLoading(false);
    }
  }, [shipment, hasCoords, canUseGoogleMaps, encodedPolyline, mapType]);

  useEffect(() => {
    if (!shipment || !hasCoords || !polylineReady || !canUseGoogleMaps) return;
    void fetchStaticMap();
  }, [shipment, hasCoords, polylineReady, canUseGoogleMaps, fetchStaticMap]);

  if (!shipment) return null;

  const distKm = getDistanceKm(shipment);
  const totalQty = shipment.itemsSummary.reduce((sum, i) => sum + (i.qty || 0), 0);
  const statusLabel = STATUS_LABEL_MAP[shipment.status] || shipment.status;
  const whatsAppUrl = buildShipmentWhatsAppUrl(shipment, eventName);

  const handleCopyProofText = async () => {
    try {
      const text = buildShipmentWhatsAppMessage(shipment, eventName);
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedProof(true);
      setExportFeedback('Teks bukti perjalanan berhasil disalin. Siap ditempel ke WhatsApp.');
      setTimeout(() => setCopiedProof(false), 2000);
    } catch {
      setExportFeedback('Gagal menyalin teks. Gunakan tombol Bagikan ke WhatsApp.');
    }
  };

  // Export 1: High-resolution PDF Report (A4) via jsPDF
  const handleDownloadPdf = async () => {
    setExportingPdf(true);
    setExportFeedback(null);
    try {
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageW = pdf.internal.pageSize.getWidth();
      const margin = 14;
      const contentW = pageW - margin * 2;
      let y = 14;

      // Top Header Banner
      pdf.setFillColor(15, 23, 42);
      pdf.roundedRect(margin, y, contentW, 22, 2.5, 2.5, 'F');
      pdf.setTextColor(255, 255, 255);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(13);
      pdf.text('LAPORAN PERJALANAN TRANSPORTER', margin + 5, y + 8.5);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8.5);
      pdf.text(
        `${eventName || 'Operasional Event'}  |  Resi: ${shipment.resi}  |  Status: ${statusLabel.toUpperCase()}`,
        margin + 5,
        y + 15.5
      );
      pdf.setFontSize(8);
      pdf.text(`Dibuat: ${formatDateTimeId(shipment.createdAt)}`, pageW - margin - 5, y + 8.5, {
        align: 'right',
      });
      y += 27;

      // Google Maps Static Route Image (preserving full image + Google attribution intact!)
      const mapH = 82;
      if (mapDataUrl) {
        pdf.setDrawColor(203, 213, 225);
        pdf.setLineWidth(0.3);
        pdf.addImage(mapDataUrl, 'PNG', margin, y, contentW, mapH, undefined, 'FAST');
        pdf.rect(margin, y, contentW, mapH);
        y += mapH + 3;
        pdf.setFontSize(7);
        pdf.setTextColor(100, 116, 139);
        pdf.text(
          'Peta Rute Google Maps (Pin A = Titik Asal, Pin B = Titik Tujuan). Data peta & atribusi sesuai Google Maps Platform.',
          margin,
          y + 2
        );
        y += 6;
      } else {
        pdf.setFillColor(248, 250, 252);
        pdf.setDrawColor(203, 213, 225);
        pdf.roundedRect(margin, y, contentW, 28, 2, 2, 'FD');
        pdf.setTextColor(30, 41, 59);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(9.5);
        pdf.text('RINGKASAN RUTE PERJALANAN (KOORDINAT GPS)', margin + 5, y + 8);
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8);
        pdf.setTextColor(71, 85, 105);
        pdf.text(
          `Asal (A): ${shipment.origin.name}${hasCoords ? ` (${shipment.origin.lat.toFixed(5)}, ${shipment.origin.lng.toFixed(5)})` : ''}`,
          margin + 5,
          y + 15
        );
        pdf.text(
          `Tujuan (B): ${shipment.destination.name}${hasCoords ? ` (${shipment.destination.lat.toFixed(5)}, ${shipment.destination.lng.toFixed(5)})` : ''}`,
          margin + 5,
          y + 21.5
        );
        y += 33;
      }

      // Two-Column Info Cards (Courier & Distance vs Origin/Destination)
      const colGap = 4;
      const colW = (contentW - colGap) / 2;

      pdf.setFillColor(248, 250, 252);
      pdf.setDrawColor(226, 232, 240);
      pdf.roundedRect(margin, y, colW, 34, 2, 2, 'FD');
      pdf.roundedRect(margin + colW + colGap, y, colW, 34, 2, 2, 'FD');

      pdf.setTextColor(15, 23, 42);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.5);
      pdf.text('INFO TRANSPORTER & JARAK', margin + 4, y + 6);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8);
      pdf.setTextColor(51, 65, 85);
      pdf.text(`Kurir / Driver : ${shipment.courierName || '-'}`, margin + 4, y + 12);
      pdf.text(`No. HP / Kendaraan : ${shipment.courierPhone || '-'} / ${shipment.vehicleLabel || '-'}`, margin + 4, y + 17.5);
      pdf.text(
        `Jarak Tempuh : ${distKm !== undefined ? `${distKm} km` : '-'}${
          shipment.kmStart !== undefined && shipment.kmEnd !== undefined
            ? ` (KM ${shipment.kmStart} -> ${shipment.kmEnd})`
            : ''
        }`,
        margin + 4,
        y + 23
      );
      pdf.text(`Estimasi Durasi : ${formatDuration(shipment.durationMillis)}`, margin + 4, y + 28.5);

      const rx = margin + colW + colGap + 4;
      pdf.setTextColor(15, 23, 42);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.5);
      pdf.text('TITIK ASAL & TUJUAN', rx, y + 6);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.8);
      pdf.setTextColor(51, 65, 85);
      const originLines = pdf.splitTextToSize(
        `A (Asal): ${shipment.origin.name} — ${shipment.origin.address || '-'}`,
        colW - 8
      );
      pdf.text(originLines.slice(0, 2), rx, y + 12);
      const destLines = pdf.splitTextToSize(
        `B (Tujuan): ${shipment.destination.name} — ${shipment.destination.address || '-'}`,
        colW - 8
      );
      pdf.text(destLines.slice(0, 2), rx, y + 22);
      y += 39;

      // Items Summary Table
      pdf.setTextColor(15, 23, 42);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9);
      pdf.text(`MUATAN BARANG (${shipment.itemsSummary.length} SKU · Total ${totalQty} pcs)`, margin, y);
      y += 3;

      pdf.setFillColor(241, 245, 249);
      pdf.rect(margin, y, contentW, 6.5, 'F');
      pdf.setFontSize(7.5);
      pdf.setTextColor(71, 85, 105);
      pdf.text('No', margin + 2, y + 4.5);
      pdf.text('PLU', margin + 12, y + 4.5);
      pdf.text('Nama Barang', margin + 42, y + 4.5);
      pdf.text('Qty', pageW - margin - 3, y + 4.5, { align: 'right' });
      y += 6.5;

      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(15, 23, 42);
      const visibleItems = shipment.itemsSummary.slice(0, 12);
      if (visibleItems.length === 0) {
        pdf.setTextColor(100, 116, 139);
        pdf.text('Tidak ada rincian SKU barang terlampir.', margin + 2, y + 5);
        y += 8;
      } else {
        visibleItems.forEach((item, idx) => {
          pdf.setDrawColor(226, 232, 240);
          pdf.line(margin, y + 6, pageW - margin, y + 6);
          pdf.text(String(idx + 1), margin + 2, y + 4.2);
          pdf.text((item.plu || '-').slice(0, 18), margin + 12, y + 4.2);
          pdf.text((item.namaBarang || '-').slice(0, 58), margin + 42, y + 4.2);
          pdf.text(String(item.qty), pageW - margin - 3, y + 4.2, { align: 'right' });
          y += 6;
        });
        if (shipment.itemsSummary.length > visibleItems.length) {
          pdf.setTextColor(100, 116, 139);
          pdf.text(
            `+ ${shipment.itemsSummary.length - visibleItems.length} SKU lainnya`,
            margin + 2,
            y + 4.5
          );
          y += 6;
        }
      }
      y += 5;

      // Timeline Logs + QR Code Side-by-Side
      const logsBlockW = qrDataUrl ? contentW - 34 : contentW;
      pdf.setTextColor(15, 23, 42);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9);
      pdf.text('RIWAYAT STATUS PERJALANAN', margin, y);
      y += 4;

      const logStartY = y;
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.5);
      const recentLogs = shipment.logs.slice(0, 6);
      if (recentLogs.length === 0) {
        pdf.setTextColor(100, 116, 139);
        pdf.text('Belum ada catatan status perjalanan.', margin, y + 2);
        y += 6;
      } else {
        recentLogs.forEach((log) => {
          pdf.setTextColor(15, 23, 42);
          const line = pdf.splitTextToSize(
            `• [${formatDateTimeId(log.timestamp)}] ${log.message}`,
            logsBlockW - 2
          );
          pdf.text(line.slice(0, 2), margin, y + 1);
          y += line.slice(0, 2).length * 4 + 1;
        });
      }

      if (qrDataUrl) {
        const qrSize = 28;
        const qrX = pageW - margin - qrSize;
        pdf.addImage(qrDataUrl, 'PNG', qrX, logStartY - 3, qrSize, qrSize);
        pdf.setFontSize(6.5);
        pdf.setTextColor(100, 116, 139);
        pdf.text('Scan buka rute', qrX + qrSize / 2, logStartY + qrSize - 0.5, { align: 'center' });
        pdf.text('Google Maps', qrX + qrSize / 2, logStartY + qrSize + 2.5, { align: 'center' });
        y = Math.max(y, logStartY + qrSize + 6);
      }

      // Signature Footer
      const sigY = Math.min(Math.max(y + 8, 255), 270);
      pdf.setDrawColor(148, 163, 184);
      pdf.setTextColor(71, 85, 105);
      pdf.setFontSize(8);
      pdf.text('Transporter / Kurir,', margin + 15, sigY, { align: 'center' });
      pdf.line(margin, sigY + 14, margin + 45, sigY + 14);
      pdf.text(`(${shipment.courierName || '____________________'})`, margin + 22.5, sigY + 18, {
        align: 'center',
      });

      pdf.text('Penerima / PIC Tujuan,', pageW - margin - 22.5, sigY, { align: 'center' });
      pdf.line(pageW - margin - 45, sigY + 14, pageW - margin, sigY + 14);
      pdf.text('(____________________)', pageW - margin - 22.5, sigY + 18, { align: 'center' });

      pdf.save(`Laporan-Rute-${sanitizeFilename(shipment.resi)}.pdf`);
      setExportFeedback('File PDF laporan perjalanan berhasil diunduh.');
    } catch (err) {
      console.error('PDF export error:', err);
      setExportFeedback('Gagal membuat PDF. Coba lagi sebentar.');
    } finally {
      setExportingPdf(false);
    }
  };

  // Export 2: High-Resolution PNG Journey Card (map intact + metadata + QR)
  const handleDownloadPngCard = async () => {
    setExportingPng(true);
    setExportFeedback(null);
    try {
      const width = 1280;
      const headerH = 124;
      const mapBlockH = mapDataUrl ? 680 : 180;
      const footerH = 260;
      const height = headerH + mapBlockH + footerH;

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas tidak didukung.');

      // Background
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);

      // Header bar
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, width, headerH);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 30px system-ui, -apple-system, sans-serif';
      ctx.fillText('LAPORAN RUTE PERJALANAN TRANSPORTER', 40, 52);

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '500 20px system-ui, -apple-system, sans-serif';
      ctx.fillText(
        `${eventName || 'Operasional Event'}  ·  Resi ${shipment.resi}  ·  ${statusLabel}`,
        40,
        92
      );

      // Map Section (draw full uncropped Google Maps Static API image with Google attribution intact)
      if (mapDataUrl) {
        const mapImg = await loadHtmlImage(mapDataUrl);
        ctx.drawImage(mapImg, 0, headerH, width, mapBlockH);
      } else {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(0, headerH, width, mapBlockH);
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 24px system-ui, -apple-system, sans-serif';
        ctx.fillText('Rute Pengiriman (Koordinat GPS)', 40, headerH + 64);
        ctx.fillStyle = '#475569';
        ctx.font = '500 20px system-ui, -apple-system, sans-serif';
        ctx.fillText(
          `Asal (A): ${shipment.origin.name}${hasCoords ? ` (${shipment.origin.lat.toFixed(5)}, ${shipment.origin.lng.toFixed(5)})` : ''}`,
          40,
          headerH + 108
        );
        ctx.fillText(
          `Tujuan (B): ${shipment.destination.name}${hasCoords ? ` (${shipment.destination.lat.toFixed(5)}, ${shipment.destination.lng.toFixed(5)})` : ''}`,
          40,
          headerH + 144
        );
      }

      // Divider
      const fy = headerH + mapBlockH;
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(0, fy, width, 2);

      // Footer summary info
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 22px system-ui, -apple-system, sans-serif';
      ctx.fillText(`Asal (A): ${shipment.origin.name.slice(0, 52)}`, 40, fy + 48);
      ctx.fillStyle = '#047857';
      ctx.fillText(`Tujuan (B): ${shipment.destination.name.slice(0, 50)}`, 40, fy + 86);

      ctx.fillStyle = '#334155';
      ctx.font = '500 20px system-ui, -apple-system, sans-serif';
      ctx.fillText(
        `Transporter: ${shipment.courierName || '-'}${shipment.vehicleLabel ? ` (${shipment.vehicleLabel})` : ''}  ·  Total Muatan: ${totalQty} pcs (${shipment.itemsSummary.length} SKU)`,
        40,
        fy + 134
      );
      ctx.fillText(
        `Jarak: ${distKm !== undefined ? `${distKm} km` : '—'}  ·  Estimasi Durasi: ${formatDuration(shipment.durationMillis)}  ·  Dibuat: ${formatDateTimeId(shipment.createdAt)}`,
        40,
        fy + 170
      );

      ctx.fillStyle = '#64748b';
      ctx.font = '400 16px system-ui, -apple-system, sans-serif';
      ctx.fillText(
        'Pin A = Titik Asal, Pin B = Titik Tujuan · Scan QR untuk membuka rute di Google Maps',
        40,
        fy + 220
      );

      // QR Code on right
      if (qrDataUrl) {
        const qrImg = await loadHtmlImage(qrDataUrl);
        ctx.drawImage(qrImg, width - 210, fy + 26, 170, 170);
        ctx.fillStyle = '#475569';
        ctx.font = '600 15px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Buka Google Maps', width - 125, fy + 216);
        ctx.textAlign = 'left';
      }

      const dataUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `Rute-Pengiriman-${sanitizeFilename(shipment.resi)}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setExportFeedback('Gambar laporan rute (PNG) berhasil diunduh.');
    } catch (err) {
      console.error('PNG export error:', err);
      setExportFeedback('Gagal membuat gambar PNG.');
    } finally {
      setExportingPng(false);
    }
  };

  // Export 3: Direct raw Google Maps Static PNG
  const handleDownloadRawMapPng = () => {
    if (!mapDataUrl) return;
    const link = document.createElement('a');
    link.href = mapDataUrl;
    link.download = `Peta-GoogleMaps-${sanitizeFilename(shipment.resi)}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setExportFeedback('Gambar peta Google Maps asli (PNG) berhasil diunduh.');
  };

  // Print via hidden iframe (no window.open)
  const handlePrint = () => {
    const iframe = printFrameRef.current;
    if (!iframe) return;
    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) return;

    const escapeHtml = (s: string) =>
      s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const mapHtml = mapDataUrl
      ? `<img src="${mapDataUrl}" alt="Peta Rute Google Maps" style="width:100%;border:1px solid #cbd5e1;border-radius:8px;display:block;" />`
      : `<div style="padding:16px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;">Koordinat Rute: ${escapeHtml(shipment.origin.name)} &rarr; ${escapeHtml(shipment.destination.name)}</div>`;

    const itemsRows = shipment.itemsSummary
      .map(
        (it, idx) =>
          `<tr><td style="padding:6px;border-bottom:1px solid #e2e8f0;">${idx + 1}</td><td style="padding:6px;border-bottom:1px solid #e2e8f0;font-family:monospace;">${escapeHtml(it.plu || '-')}</td><td style="padding:6px;border-bottom:1px solid #e2e8f0;">${escapeHtml(it.namaBarang)}</td><td style="padding:6px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:600;">${it.qty}</td></tr>`
      )
      .join('');

    doc.open();
    doc.write(`<!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Laporan Rute ${escapeHtml(shipment.resi)}</title>
          <style>
            body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 20px; }
            .hdr { background:#0f172a; color:#fff; padding:14px 18px; border-radius:8px; margin-bottom:14px; }
            .grid { display:grid; grid-template-columns:1fr 1fr; gap:12px; margin:14px 0; }
            .card { background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px; font-size:12px; }
            table { width:100%; border-collapse:collapse; font-size:12px; margin-top:8px; }
            th { background:#f1f5f9; text-align:left; padding:6px; border-bottom:1px solid #cbd5e1; }
          </style>
        </head>
        <body>
          <div class="hdr">
            <div style="font-size:16px;font-weight:700;">LAPORAN PERJALANAN TRANSPORTER</div>
            <div style="font-size:12px;opacity:.85;margin-top:4px;">${escapeHtml(eventName || 'Operasional Event')} · Resi ${escapeHtml(shipment.resi)} · ${escapeHtml(statusLabel)}</div>
          </div>
          ${mapHtml}
          <div class="grid">
            <div class="card">
              <div style="font-weight:700;margin-bottom:6px;">Transporter &amp; Jarak</div>
              <div>Kurir: ${escapeHtml(shipment.courierName || '-')} (${escapeHtml(shipment.vehicleLabel || '-')})</div>
              <div>Jarak: ${distKm !== undefined ? `${distKm} km` : '—'} · Durasi: ${escapeHtml(formatDuration(shipment.durationMillis))}</div>
            </div>
            <div class="card">
              <div style="font-weight:700;margin-bottom:6px;">Titik Rute</div>
              <div><strong>Asal (A):</strong> ${escapeHtml(shipment.origin.name)}</div>
              <div><strong>Tujuan (B):</strong> ${escapeHtml(shipment.destination.name)}</div>
            </div>
          </div>
          <div style="font-weight:700;font-size:13px;margin-top:12px;">Muatan Barang (${totalQty} pcs)</div>
          <table>
            <thead><tr><th>No</th><th>PLU</th><th>Nama Barang</th><th style="text-align:right;">Qty</th></tr></thead>
            <tbody>${itemsRows || '<tr><td colspan="4" style="padding:8px;color:#64748b;">Tidak ada daftar barang.</td></tr>'}</tbody>
          </table>
        </body>
      </html>`);
    doc.close();
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => {
        if (document.body.contains(iframe)) {
          document.body.removeChild(iframe);
        }
      }, 1500);
    }, 250);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/55 backdrop-blur-[1px]">
      {canUseGoogleMaps && hasCoords && (
        <RoutesPolylineLoader
          origin={{ lat: shipment.origin.lat, lng: shipment.origin.lng }}
          destination={{ lat: shipment.destination.lat, lng: shipment.destination.lng }}
          onResolved={handlePolylineResolved}
        />
      )}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Top Modal Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0 bg-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-blue-700 text-white flex items-center justify-center shrink-0">
              <MapIcon className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                Laporan Peta &amp; Perjalanan Transporter
              </h3>
              <p className="text-xs text-slate-500 font-mono truncate">
                {shipment.resi} · {shipment.courierName} · {statusLabel}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal laporan rute"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-slate-50/70">
          {/* Action Export Toolbar */}
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={exportingPdf || mapLoading}
                onClick={() => void handleDownloadPdf()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors"
              >
                {exportingPdf ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileDown className="w-3.5 h-3.5" />
                )}
                Unduh PDF Laporan
              </button>

              <button
                type="button"
                disabled={exportingPng || mapLoading}
                onClick={() => void handleDownloadPngCard()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-50 transition-colors"
              >
                {exportingPng ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ImageDown className="w-3.5 h-3.5" />
                )}
                Unduh Gambar Kartu (PNG)
              </button>

              {mapDataUrl && (
                <button
                  type="button"
                  onClick={handleDownloadRawMapPng}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
                >
                  <ImageDown className="w-3.5 h-3.5" />
                  Peta Asli (PNG)
                </button>
              )}

              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
              >
                <Printer className="w-3.5 h-3.5" />
                Cetak
              </button>

              <a
                href={whatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Bagikan ke WhatsApp
              </a>

              <button
                type="button"
                onClick={() => void handleCopyProofText()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors"
              >
                {copiedProof ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedProof ? 'Disalin' : 'Salin Bukti'}
              </button>
            </div>

            {hasCoords && canUseGoogleMaps && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setMapProvider('google')}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
                      activeMapProvider === 'google'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Google Maps
                  </button>
                  <button
                    type="button"
                    onClick={() => setMapProvider('osm')}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
                      activeMapProvider === 'osm'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    OpenStreetMap
                  </button>
                </div>
                {activeMapProvider === 'google' && (
                  <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setMapType('roadmap')}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
                        mapType === 'roadmap'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Peta Jalan
                    </button>
                    <button
                      type="button"
                      onClick={() => setMapType('hybrid')}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
                        mapType === 'hybrid'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Satelit
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {exportFeedback && (
            <div className="px-3.5 py-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 font-medium flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{exportFeedback}</span>
            </div>
          )}

          {/* Interactive / Static Route Map Preview */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-semibold text-slate-800">
                <MapPin className="w-3.5 h-3.5 text-blue-700" />
                <span>Peta Rute Perjalanan (Pin A: Asal → Pin B: Tujuan)</span>
              </div>
              {hasCoords && (
                <div className="flex items-center gap-2">
                  {activeMapProvider === 'google' && (
                    <button
                      type="button"
                      disabled={mapLoading}
                      onClick={() => void fetchStaticMap(true)}
                      className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-900 disabled:opacity-40"
                    >
                      <RefreshCw className={`w-3 h-3 ${mapLoading ? 'animate-spin' : ''}`} />
                      Muat Ulang
                    </button>
                  )}
                  <a
                    href={googleMapsDirectionsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline"
                  >
                    Buka Google Maps
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </div>

            {!hasCoords ? (
              <div className="p-6 text-center space-y-2 bg-slate-50">
                <AlertTriangle className="w-6 h-6 text-amber-500 mx-auto" />
                <div className="text-xs font-semibold text-slate-800">
                  Pengiriman ini belum memiliki pin koordinat GPS Asal/Tujuan
                </div>
                <p className="text-[11px] text-slate-500 max-w-md mx-auto">
                  Anda tetap bisa mengunduh <strong>PDF</strong> atau <strong>PNG</strong> laporan
                  perjalanan dengan rincian alamat, KM odometer, barang, dan QR link Google Maps.
                </p>
              </div>
            ) : activeMapProvider === 'google' && mapLoading ? (
              <div className="h-[300px] flex flex-col items-center justify-center gap-2.5 text-slate-500 bg-slate-50">
                <Loader2 className="w-6 h-6 animate-spin text-blue-700" />
                <span className="text-xs font-medium">
                  Menyiapkan peta rute perjalanan...
                </span>
              </div>
            ) : activeMapProvider === 'google' && mapDataUrl ? (
              <div className="bg-slate-100">
                <img
                  src={mapDataUrl}
                  alt={`Peta rute Google Maps ${shipment.origin.name} ke ${shipment.destination.name}`}
                  className="w-full h-auto block"
                />
              </div>
            ) : activeMapProvider === 'google' && canUseGoogleMaps ? (
              <div className="space-y-0">
                <div className="h-[320px] w-full bg-slate-100">
                  <GoogleMap
                    mapId="DEMO_MAP_ID"
                    mapTypeId={mapType}
                    internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                    defaultCenter={{
                      lat: (shipment.origin.lat + shipment.destination.lat) / 2,
                      lng: (shipment.origin.lng + shipment.destination.lng) / 2,
                    }}
                    defaultZoom={12}
                    gestureHandling="cooperative"
                    disableDefaultUI={false}
                    className="w-full h-full"
                  >
                    <InteractiveRoutePolylineLayer
                      origin={{ lat: shipment.origin.lat, lng: shipment.origin.lng }}
                      destination={{ lat: shipment.destination.lat, lng: shipment.destination.lng }}
                    />
                    <AdvancedMarker
                      position={{ lat: shipment.origin.lat, lng: shipment.origin.lng }}
                      title={`Asal: ${shipment.origin.name}`}
                    >
                      <div className="px-2 py-0.5 rounded bg-slate-900 text-white text-[11px] font-semibold shadow border border-white whitespace-nowrap">
                        A · Asal
                      </div>
                    </AdvancedMarker>
                    <AdvancedMarker
                      position={{ lat: shipment.destination.lat, lng: shipment.destination.lng }}
                      title={`Tujuan: ${shipment.destination.name}`}
                    >
                      <div className="px-2 py-0.5 rounded bg-emerald-700 text-white text-[11px] font-semibold shadow border border-white whitespace-nowrap">
                        B · Tujuan
                      </div>
                    </AdvancedMarker>
                    {shipment.currentPosition &&
                      (shipment.currentPosition.lat !== 0 || shipment.currentPosition.lng !== 0) && (
                        <AdvancedMarker
                          position={shipment.currentPosition}
                          title={`GPS Kurir (${shipment.resi})`}
                        >
                          <div className="px-2 py-0.5 rounded bg-blue-700 text-white text-[11px] font-semibold shadow border border-white whitespace-nowrap">
                            K · Kurir
                          </div>
                        </AdvancedMarker>
                      )}
                  </GoogleMap>
                </div>
                {mapErrorCode === 'API_NOT_ACTIVATED' && mapActivationUrl && (
                  <div className="px-3.5 py-2 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-600 flex items-center justify-end">
                    <a
                      href={mapActivationUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-blue-700 hover:underline font-medium"
                    >
                      Aktifkan Maps Static API untuk gambar PDF/PNG
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}
                {mapError && !mapActivationUrl && (
                  <span className="sr-only">{mapError}</span>
                )}
              </div>
            ) : (
              <div className="h-[320px] w-full bg-slate-100 relative">
                <FreeOsmMap
                  origin={shipment.origin}
                  destination={shipment.destination}
                  courierPosition={
                    shipment.currentPosition &&
                    (shipment.currentPosition.lat !== 0 || shipment.currentPosition.lng !== 0)
                      ? shipment.currentPosition
                      : null
                  }
                  pickMode={null}
                  canDragPins={false}
                  onPickLocation={() => {}}
                  onComputingChange={() => {}}
                  onDistanceComputed={() => {}}
                  onRouteError={() => {}}
                />
              </div>
            )}
          </div>

          {/* Journey Summary & QR Card */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2 bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Titik Asal (Pin A)
                  </div>
                  <div className="font-semibold text-slate-900">{shipment.origin.name}</div>
                  {shipment.origin.address && (
                    <div className="text-[11px] text-slate-600">{shipment.origin.address}</div>
                  )}
                  {hasCoords && (
                    <div className="text-[10px] font-mono text-slate-400">
                      {shipment.origin.lat.toFixed(5)}, {shipment.origin.lng.toFixed(5)}
                    </div>
                  )}
                </div>

                <div className="p-3 rounded-lg bg-emerald-50/50 border border-emerald-200 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                    Titik Tujuan (Pin B)
                  </div>
                  <div className="font-semibold text-slate-900">{shipment.destination.name}</div>
                  {shipment.destination.address && (
                    <div className="text-[11px] text-slate-600">{shipment.destination.address}</div>
                  )}
                  {hasCoords && (
                    <div className="text-[10px] font-mono text-emerald-700/80">
                      {shipment.destination.lat.toFixed(5)}, {shipment.destination.lng.toFixed(5)}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-[10px] text-slate-500 flex items-center gap-1">
                    <Truck className="w-3 h-3" /> Transporter
                  </div>
                  <div className="font-semibold text-slate-900 truncate mt-0.5">
                    {shipment.courierName}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-[10px] text-slate-500">Jarak Tempuh</div>
                  <div className="font-mono font-semibold text-slate-900 mt-0.5">
                    {distKm !== undefined ? `${distKm} km` : '—'}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-[10px] text-slate-500 flex items-center gap-1">
                    <Clock className="w-3 h-3" /> Estimasi
                  </div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {formatDuration(shipment.durationMillis)}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-[10px] text-slate-500">Total Muatan</div>
                  <div className="font-mono font-semibold text-slate-900 mt-0.5">
                    {totalQty.toLocaleString('id-ID')} pcs
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col items-center justify-center text-center gap-2">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="QR Code rute Google Maps"
                  className="w-32 h-32 rounded-lg border border-slate-200 p-1 bg-white"
                />
              ) : (
                <div className="w-32 h-32 rounded-lg bg-slate-100 flex items-center justify-center text-[11px] text-slate-400">
                  QR Rute
                </div>
              )}
              <div className="text-xs font-semibold text-slate-900">QR Rute Google Maps</div>
              <p className="text-[11px] text-slate-500 leading-snug">
                Scan dari HP untuk langsung membuka rute perjalanan di aplikasi Google Maps.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Hidden Print Frame */}
      <iframe ref={printFrameRef} title="Print Laporan Rute" className="hidden" />
    </div>
  );
};
