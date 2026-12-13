import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Truck,
  Search,
  CheckCircle2,
  Trash2,
  X,
  Download,
  Pencil,
  MapPin,
  LocateFixed,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import type {
  CourierShipment,
  OutboundRecord,
  PlacePoint,
  ShipmentStatus,
} from '../types/stock';

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
const DEFAULT_CENTER = { lat: -6.2088, lng: 106.8456 };

interface TransporterPanelProps {
  shipments: CourierShipment[];
  draftOutbound: OutboundRecord | null;
  onClearDraftOutbound: () => void;
  onCreateShipment: (shipment: CourierShipment) => void;
  onUpdateShipment: (id: string, updater: (s: CourierShipment) => CourierShipment) => void;
  onDeleteShipment: (id: string) => void;
}

const STATUS_OPTIONS: Array<{ value: ShipmentStatus; label: string; colorClass: string }> = [
  { value: 'DISIAPKAN', label: 'Disiapkan', colorClass: 'text-slate-700' },
  { value: 'DALAM_PERJALANAN', label: 'Dikirim', colorClass: 'text-blue-700' },
  { value: 'TIBA_TUJUAN', label: 'Tiba di Tujuan', colorClass: 'text-amber-700' },
  { value: 'SELESAI', label: 'Selesai', colorClass: 'text-emerald-700' },
];

function isQuotaError(err: unknown): boolean {
  const msg = String((err as { message?: string; status?: string })?.message || err || '');
  const lower = msg.toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('QuotaExceeded') ||
    lower.includes('quota exceeded')
  );
}

function parseOptionalNumber(raw: string): number | undefined {
  const cleaned = raw.trim().replace(',', '.');
  if (!cleaned) return undefined;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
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

function formatKm(km: number): string {
  return new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 1,
  }).format(km);
}

function formatDuration(millis?: number): string {
  if (!millis || millis <= 0) return '';
  const totalMin = Math.max(1, Math.round(millis / 60000));
  if (totalMin < 60) return `${totalMin} mnt`;
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return mins > 0 ? `${hours}j ${mins}m` : `${hours} jam`;
}

// Quota-efficient on-demand Places API (New) Text Search field (1 request per click, never per keystroke)
// Falls back cleanly to manual text input or map pin selection if Maps quota is reached.
const PlaceSearchField: React.FC<{
  placeholder: string;
  textValue: string;
  onTextChange: (val: string) => void;
  selectedPlace: PlacePoint | null;
  onSelect: (place: PlacePoint) => void;
  onError: (msg: string | null) => void;
  hasMapsKey: boolean;
}> = ({
  placeholder,
  textValue,
  onTextChange,
  selectedPlace,
  onSelect,
  onError,
  hasMapsKey,
}) => {
  const placesLibrary = useMapsLibrary('places');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<PlacePoint[]>([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleSearch = async () => {
    const query = textValue.trim();
    if (!query) return;
    if (!hasMapsKey || !placesLibrary) {
      onError('Layanan pencarian Google Maps belum siap. Anda tetap dapat memilih titik di peta atau mengisi alamat secara manual.');
      return;
    }

    const PlaceClass = (
      placesLibrary as unknown as {
        Place?: {
          searchByText: (req: Record<string, unknown>) => Promise<{
            places?: Array<{
              id?: string;
              displayName?: string;
              formattedAddress?: string;
              location?:
                | { lat: () => number; lng: () => number }
                | { lat: number; lng: number };
            }>;
          }>;
        };
      }
    ).Place;

    if (!PlaceClass?.searchByText) {
      onError('Pencarian Google Maps tidak tersedia. Gunakan "Pilih di Peta" atau isi alamat manual.');
      return;
    }

    setSearching(true);
    onError(null);
    try {
      const response = await PlaceClass.searchByText({
        textQuery: query,
        fields: ['id', 'displayName', 'formattedAddress', 'location'],
        language: 'id',
        region: 'id',
        maxResultCount: 5,
      });

      const mapped: PlacePoint[] = [];
      for (const p of response?.places || []) {
        if (!p.location) continue;
        const lat =
          typeof (p.location as { lat: () => number }).lat === 'function'
            ? (p.location as { lat: () => number }).lat()
            : (p.location as { lat: number }).lat;
        const lng =
          typeof (p.location as { lng: () => number }).lng === 'function'
            ? (p.location as { lng: () => number }).lng()
            : (p.location as { lng: number }).lng;
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        mapped.push({
          placeId: p.id,
          name: p.displayName || p.formattedAddress || query,
          address: p.formattedAddress || p.displayName || query,
          lat,
          lng,
        });
      }

      if (mapped.length === 0) {
        setResults([]);
        setDropdownOpen(false);
        onError('Alamat tidak ditemukan di Google Maps. Coba kata kunci lebih lengkap atau klik "Pilih di Peta".');
        return;
      }

      if (mapped.length === 1) {
        setResults([]);
        setDropdownOpen(false);
        onSelect(mapped[0]);
      } else {
        setResults(mapped);
        setDropdownOpen(true);
      }
    } catch (err) {
      setResults([]);
      setDropdownOpen(false);
      if (isQuotaError(err)) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        onError(
          'Kuota pencarian alamat Google Maps telah tercapai. Gunakan tombol "Pilih di Peta" untuk menandai koordinat atau langsung simpan alamat & KM secara manual.'
        );
      } else {
        onError(
          'Gagal mencari alamat di Google Maps. Anda tetap dapat memilih titik di peta atau mengisi alamat secara manual.'
        );
      }
    } finally {
      setSearching(false);
    }
  };

  return (
    <div ref={wrapperRef} className="relative space-y-1">
      <div className="flex items-stretch gap-1.5">
        <input
          type="text"
          value={textValue}
          onChange={(e) => {
            onTextChange(e.target.value);
            if (dropdownOpen) setDropdownOpen(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && hasMapsKey) {
              e.preventDefault();
              void handleSearch();
            }
          }}
          placeholder={placeholder}
          className="flex-1 min-w-0 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
        />
        {hasMapsKey && (
          <button
            type="button"
            disabled={searching || !textValue.trim()}
            onClick={() => void handleSearch()}
            className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 disabled:opacity-50 transition-colors shrink-0"
            title="Cari koordinat di Google Maps"
          >
            {searching ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Search className="w-3.5 h-3.5" />
            )}
            Cari
          </button>
        )}
      </div>

      {dropdownOpen && results.length > 0 && (
        <div className="absolute z-30 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg divide-y divide-slate-100 max-h-56 overflow-y-auto">
          {results.map((item, idx) => (
            <button
              key={item.placeId || `${item.lat}-${item.lng}-${idx}`}
              type="button"
              onClick={() => {
                onSelect(item);
                setDropdownOpen(false);
                setResults([]);
              }}
              className="w-full text-left px-3 py-2 hover:bg-blue-50/60 transition-colors"
            >
              <div className="text-xs font-medium text-slate-900 truncate">{item.name}</div>
              <div className="text-[11px] text-slate-500 truncate">{item.address}</div>
            </button>
          ))}
        </div>
      )}

      {selectedPlace && (
        <div className="text-[11px] text-emerald-700 flex items-center gap-1 truncate">
          <CheckCircle2 className="w-3 h-3 shrink-0" />
          <span className="truncate" title={selectedPlace.address}>
            Pin peta: {selectedPlace.name} ({selectedPlace.lat.toFixed(4)}, {selectedPlace.lng.toFixed(4)})
          </span>
        </div>
      )}
    </div>
  );
};

interface MapPolylineHandle {
  setMap: (map: unknown) => void;
}

// Routes API (Route.computeRoutes) polyline + distance calculator inside <GoogleMap>
const RouteDistanceLayer: React.FC<{
  origin: PlacePoint | null;
  destination: PlacePoint | null;
  onComputingChange: (computing: boolean) => void;
  onDistanceComputed: (distanceMeters: number, durationMillis: number) => void;
  onRouteError: (msg: string | null) => void;
}> = ({ origin, destination, onComputingChange, onDistanceComputed, onRouteError }) => {
  const map = useMap();
  const routesLibrary = useMapsLibrary('routes');
  const coreLibrary = useMapsLibrary('core');

  const polylinesRef = useRef<MapPolylineHandle[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);

  const onComputingRef = useRef(onComputingChange);
  const onDistanceRef = useRef(onDistanceComputed);
  const onErrorRef = useRef(onRouteError);
  onComputingRef.current = onComputingChange;
  onDistanceRef.current = onDistanceComputed;
  onErrorRef.current = onRouteError;

  const originLat = origin?.lat ?? null;
  const originLng = origin?.lng ?? null;
  const destLat = destination?.lat ?? null;
  const destLng = destination?.lng ?? null;

  const routeKey =
    originLat !== null && originLng !== null && destLat !== null && destLng !== null
      ? `${originLat},${originLng}|${destLat},${destLng}`
      : '';

  useEffect(() => {
    if (!map || !routesLibrary || !coreLibrary) return;

    const clearPolylines = () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };

    if (!routeKey || originLat === null || originLng === null || destLat === null || destLng === null) {
      clearPolylines();
      lastFetchedKeyRef.current = null;
      return;
    }

    if (lastFetchedKeyRef.current === routeKey && polylinesRef.current.length > 0) {
      return;
    }

    let cancelled = false;
    onErrorRef.current(null);
    onComputingRef.current(true);

    const RouteClass = (
      routesLibrary as unknown as {
        Route?: {
          computeRoutes: (req: Record<string, unknown>) => Promise<{
            routes?: Array<{
              path?: Array<{ lat: () => number; lng: () => number } | { lat: number; lng: number }>;
              distanceMeters?: number;
              durationMillis?: number;
              createPolylines?: (opts?: Record<string, unknown>) => MapPolylineHandle[];
            }>;
          }>;
        };
      }
    ).Route;

    if (!RouteClass) {
      onComputingRef.current(false);
      return;
    }

    const compute = async () => {
      try {
        const result = await RouteClass.computeRoutes({
          origin: { lat: originLat, lng: originLng },
          destination: { lat: destLat, lng: destLng },
          travelMode: 'DRIVING',
          fields: ['path', 'distanceMeters', 'durationMillis'],
        });
        if (cancelled) return;
        lastFetchedKeyRef.current = routeKey;
        clearPolylines();

        const route = result?.routes?.[0];
        if (!route) {
          onErrorRef.current('Rute berkendara tidak ditemukan. Anda tetap dapat mengisi KM secara manual.');
          onComputingRef.current(false);
          return;
        }

        const created = route.createPolylines
          ? route.createPolylines({
              polylineOptions: {
                strokeColor: '#1D4ED8',
                strokeWeight: 4,
                strokeOpacity: 0.85,
              },
            })
          : [];
        created.forEach((p) => p.setMap(map));
        polylinesRef.current = created;

        const bounds = new coreLibrary.LatLngBounds();
        bounds.extend({ lat: originLat, lng: originLng });
        bounds.extend({ lat: destLat, lng: destLng });
        (route.path || []).forEach((pt) => {
          if (typeof (pt as { lat: () => number }).lat === 'function') {
            bounds.extend({
              lat: (pt as { lat: () => number }).lat(),
              lng: (pt as { lng: () => number }).lng(),
            });
          } else {
            bounds.extend(pt as { lat: number; lng: number });
          }
        });
        map.fitBounds(bounds, 36);

        onDistanceRef.current(route.distanceMeters || 0, route.durationMillis || 0);
      } catch (err) {
        if (cancelled) return;
        lastFetchedKeyRef.current = routeKey;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onErrorRef.current('Gagal menghitung jarak otomatis dari Google Maps. Anda dapat isi KM secara manual.');
      } finally {
        if (!cancelled) onComputingRef.current(false);
      }
    };

    void compute();

    return () => {
      cancelled = true;
    };
  }, [map, routesLibrary, coreLibrary, routeKey, originLat, originLng, destLat, destLng]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
};

const TransporterWorkspace: React.FC<TransporterPanelProps & { hasMapsKey: boolean }> = ({
  shipments,
  draftOutbound,
  onClearDraftOutbound,
  onCreateShipment,
  onUpdateShipment,
  onDeleteShipment,
  hasMapsKey,
}) => {
  const [transporterName, setTransporterName] = useState('');
  const [vehicleLabel, setVehicleLabel] = useState('');
  const [originPlace, setOriginPlace] = useState<PlacePoint | null>(null);
  const [destPlace, setDestPlace] = useState<PlacePoint | null>(null);
  const [originText, setOriginText] = useState('');
  const [destText, setDestText] = useState('');
  const [mapPickMode, setMapPickMode] = useState<'origin' | 'destination' | null>(null);

  const [kmStartInput, setKmStartInput] = useState('');
  const [kmEndInput, setKmEndInput] = useState('');
  const [distanceKmInput, setDistanceKmInput] = useState('');
  const [computedDurationMillis, setComputedDurationMillis] = useState<number | undefined>(undefined);
  const [isComputingRoute, setIsComputingRoute] = useState(false);
  const [locatingOrigin, setLocatingOrigin] = useState(false);

  const [routeError, setRouteError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ShipmentStatus>('ALL');

  // Optional static route preview when clicking a shipment row with coordinates
  const [previewShipmentId, setPreviewShipmentId] = useState<string | null>(null);

  // Inline KM edit state for table rows
  const [editingKmId, setEditingKmId] = useState<string | null>(null);
  const [editKmStart, setEditKmStart] = useState('');
  const [editKmEnd, setEditKmEnd] = useState('');
  const [editDistanceKm, setEditDistanceKm] = useState('');

  useEffect(() => {
    if (draftOutbound && !draftOutbound.shipmentId) {
      setDestText((prev) => prev || draftOutbound.recipient || '');
    }
  }, [draftOutbound]);

  const handleDistanceComputed = useCallback((distanceMeters: number, durationMillis: number) => {
    if (distanceMeters > 0) {
      const km = Number((distanceMeters / 1000).toFixed(1));
      setDistanceKmInput(String(km));
    }
    setComputedDurationMillis(durationMillis || undefined);
  }, []);

  const handleUseCurrentGpsAsOrigin = () => {
    if (!navigator.geolocation) {
      setFormError('Browser tidak mendukung lokasi GPS.');
      return;
    }
    setLocatingOrigin(true);
    setFormError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextPlace: PlacePoint = {
          name: originText.trim() || 'Lokasi Saya Saat Ini',
          address: `${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        setOriginPlace(nextPlace);
        if (!originText.trim()) setOriginText(nextPlace.name);
        setPreviewShipmentId(null);
        setMapPickMode(null);
        setLocatingOrigin(false);
      },
      () => {
        setFormError('Gagal membaca lokasi perangkat. Silakan ketik alamat asal atau klik "Pilih di Peta".');
        setLocatingOrigin(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleFormKmStartChange = (val: string) => {
    setKmStartInput(val);
    setFormError(null);
    const start = parseOptionalNumber(val);
    const end = parseOptionalNumber(kmEndInput);
    if (start !== undefined && end !== undefined && end >= start) {
      setDistanceKmInput(String(Number((end - start).toFixed(1))));
    }
  };

  const handleFormKmEndChange = (val: string) => {
    setKmEndInput(val);
    setFormError(null);
    const start = parseOptionalNumber(kmStartInput);
    const end = parseOptionalNumber(val);
    if (start !== undefined && end !== undefined && end >= start) {
      setDistanceKmInput(String(Number((end - start).toFixed(1))));
    }
  };

  const filteredShipments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return shipments.filter((s) => {
      if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.resi.toLowerCase().includes(q) ||
        s.courierName.toLowerCase().includes(q) ||
        s.vehicleLabel.toLowerCase().includes(q) ||
        s.origin.name.toLowerCase().includes(q) ||
        s.destination.name.toLowerCase().includes(q)
      );
    });
  }, [shipments, searchQuery, statusFilter]);

  const totalDistanceKm = useMemo(() => {
    return filteredShipments.reduce((sum, s) => {
      const km = getShipmentDistanceKm(s);
      return sum + (km ?? 0);
    }, 0);
  }, [filteredShipments]);

  const previewShipment = useMemo(
    () => shipments.find((s) => s.id === previewShipmentId) || null,
    [shipments, previewShipmentId]
  );

  // Decide which route/pins to display in the compact Maps distance preview
  const mapPreviewOrigin =
    originPlace ||
    (previewShipment && previewShipment.origin.lat !== 0 ? previewShipment.origin : null);
  const mapPreviewDest =
    destPlace ||
    (previewShipment && previewShipment.destination.lat !== 0
      ? previewShipment.destination
      : null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!transporterName.trim()) {
      setFormError('Nama transporter wajib diisi.');
      return;
    }

    const finalOrigin: PlacePoint | null = originPlace
      ? {
          ...originPlace,
          name: originText.trim() || originPlace.name,
        }
      : originText.trim()
      ? { name: originText.trim(), address: originText.trim(), lat: 0, lng: 0 }
      : null;

    const finalDest: PlacePoint | null = destPlace
      ? {
          ...destPlace,
          name: destText.trim() || destPlace.name,
        }
      : destText.trim()
      ? { name: destText.trim(), address: destText.trim(), lat: 0, lng: 0 }
      : null;

    if (!finalOrigin || !finalDest) {
      setFormError('Alamat Asal dan Tujuan wajib diisi.');
      return;
    }

    const kmStart = parseOptionalNumber(kmStartInput);
    const kmEnd = parseOptionalNumber(kmEndInput);
    let distanceKm = parseOptionalNumber(distanceKmInput);

    if (kmStart !== undefined && kmEnd !== undefined) {
      if (kmEnd < kmStart) {
        setFormError('KM Akhir harus lebih besar atau sama dengan KM Awal.');
        return;
      }
      if (distanceKm === undefined) {
        distanceKm = Number((kmEnd - kmStart).toFixed(1));
      }
    }

    const nowIso = new Date().toISOString();
    const resi = `TRP-${nowIso.slice(2, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`;

    const newShipment: CourierShipment = {
      id: `ship-${Date.now()}`,
      resi,
      courierName: transporterName.trim(),
      courierPhone: '-',
      vehicleLabel: vehicleLabel.trim() || '-',
      status: 'DISIAPKAN',
      createdAt: nowIso,
      outboundIds: draftOutbound && !draftOutbound.shipmentId ? [draftOutbound.id] : [],
      itemsSummary:
        draftOutbound && !draftOutbound.shipmentId
          ? [
              {
                itemId: draftOutbound.itemId,
                plu: draftOutbound.plu,
                namaBarang: draftOutbound.namaBarang,
                qty: draftOutbound.qty,
              },
            ]
          : [],
      origin: finalOrigin,
      destination: finalDest,
      kmStart,
      kmEnd,
      distanceKm,
      distanceMeters: distanceKm !== undefined ? Math.round(distanceKm * 1000) : undefined,
      durationMillis: computedDurationMillis,
      progressPercent: 0,
      trackingMode: 'IDLE',
      logs: [],
    };

    onCreateShipment(newShipment);
    setSuccessMsg(
      `Pengiriman ${resi} (${newShipment.courierName})${
        distanceKm !== undefined ? ` · ${formatKm(distanceKm)} km` : ''
      } tersimpan.`
    );
    setTransporterName('');
    setVehicleLabel('');
    setOriginPlace(null);
    setDestPlace(null);
    setOriginText('');
    setDestText('');
    setMapPickMode(null);
    setKmStartInput('');
    setKmEndInput('');
    setDistanceKmInput('');
    setComputedDurationMillis(undefined);
    setRouteError(null);
    setFormError(null);
    setPreviewShipmentId(newShipment.id);
    onClearDraftOutbound();
  };

  const handleStatusChange = (shipmentId: string, nextStatus: ShipmentStatus) => {
    onUpdateShipment(shipmentId, (s) => ({
      ...s,
      status: nextStatus,
      progressPercent:
        nextStatus === 'SELESAI' || nextStatus === 'TIBA_TUJUAN'
          ? 100
          : nextStatus === 'DALAM_PERJALANAN'
          ? 50
          : 0,
    }));
  };

  const startEditKm = (s: CourierShipment) => {
    const km = getShipmentDistanceKm(s);
    setEditingKmId(s.id);
    setEditKmStart(s.kmStart !== undefined ? String(s.kmStart) : '');
    setEditKmEnd(s.kmEnd !== undefined ? String(s.kmEnd) : '');
    setEditDistanceKm(km !== undefined ? String(km) : '');
  };

  const saveEditKm = (shipmentId: string) => {
    const kmStart = parseOptionalNumber(editKmStart);
    const kmEnd = parseOptionalNumber(editKmEnd);
    let distanceKm = parseOptionalNumber(editDistanceKm);

    if (kmStart !== undefined && kmEnd !== undefined && kmEnd >= kmStart) {
      distanceKm = Number((kmEnd - kmStart).toFixed(1));
    }

    onUpdateShipment(shipmentId, (s) => ({
      ...s,
      kmStart,
      kmEnd,
      distanceKm,
      distanceMeters: distanceKm !== undefined ? Math.round(distanceKm * 1000) : undefined,
    }));
    setEditingKmId(null);
  };

  const handleExportCsv = () => {
    const header = [
      'NO RESI',
      'TANGGAL',
      'TRANSPORTER',
      'KENDARAAN',
      'ASAL',
      'TUJUAN',
      'KM AWAL',
      'KM AKHIR',
      'JARAK (KM)',
      'STATUS',
    ];
    const rows = filteredShipments.map((s) => {
      const km = getShipmentDistanceKm(s);
      const statusLabel =
        STATUS_OPTIONS.find((opt) => opt.value === s.status)?.label || s.status;
      return [
        s.resi,
        new Date(s.createdAt).toLocaleString('id-ID'),
        `"${s.courierName.replace(/"/g, '""')}"`,
        `"${(s.vehicleLabel || '').replace(/"/g, '""')}"`,
        `"${s.origin.name.replace(/"/g, '""')}"`,
        `"${s.destination.name.replace(/"/g, '""')}"`,
        s.kmStart ?? '',
        s.kmEnd ?? '',
        km ?? '',
        statusLabel,
      ];
    });
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `TRANSPORTER_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Transporter Form with Google Maps Auto-KM */}
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
      >
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Catat Pengiriman</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Ketik alamat lalu klik Cari atau tandai langsung di peta untuk menghitung jarak (km) otomatis.
          </p>
        </div>

        {successMsg && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5 text-xs text-emerald-800 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}

        {(formError || routeError) && (
          <div className="bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>{formError || routeError}</span>
          </div>
        )}

        {draftOutbound && !draftOutbound.shipmentId && (
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-xs text-slate-700 flex items-center justify-between gap-2">
            <span className="truncate">
              Muatan OUT: <strong className="text-slate-900">{draftOutbound.namaBarang}</strong> (
              {draftOutbound.qty} pcs)
            </span>
            <button
              type="button"
              onClick={onClearDraftOutbound}
              className="text-slate-400 hover:text-slate-700 shrink-0"
              aria-label="Hapus tautan muatan"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Nama Transporter / Driver
              </label>
              <input
                type="text"
                required
                value={transporterName}
                onChange={(e) => setTransporterName(e.target.value)}
                placeholder="Contoh: Budi Santoso"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Kendaraan / Plat (Opsional)
              </label>
              <input
                type="text"
                value={vehicleLabel}
                onChange={(e) => setVehicleLabel(e.target.value)}
                placeholder="Blind Van · B 9182 KSA"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          {/* Origin & Destination via on-demand Places Text Search (New) or Map Pin Picker */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="text-xs font-medium text-slate-700">Asal</label>
              {hasMapsKey && (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setMapPickMode((m) => (m === 'origin' ? null : 'origin'))
                    }
                    className={`inline-flex items-center gap-1 text-[11px] font-medium transition-colors ${
                      mapPickMode === 'origin'
                        ? 'text-blue-800 underline'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <MapPin className="w-3 h-3" />
                    {mapPickMode === 'origin' ? 'Klik peta...' : 'Pilih di Peta'}
                  </button>
                  <button
                    type="button"
                    onClick={handleUseCurrentGpsAsOrigin}
                    disabled={locatingOrigin}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:text-blue-900"
                  >
                    <LocateFixed className="w-3 h-3" />
                    {locatingOrigin ? 'Mencari...' : 'Lokasi Saya'}
                  </button>
                </div>
              )}
            </div>
            {hasMapsKey ? (
              <PlaceSearchField
                placeholder="Ketik alamat gudang / asal lalu klik Cari..."
                textValue={originText}
                onTextChange={(val) => {
                  setOriginText(val);
                  if (!val.trim()) setOriginPlace(null);
                  setFormError(null);
                }}
                selectedPlace={originPlace}
                onSelect={(place) => {
                  setOriginPlace(place);
                  setOriginText(place.name);
                  setFormError(null);
                  setPreviewShipmentId(null);
                  setMapPickMode(null);
                }}
                onError={setFormError}
                hasMapsKey={hasMapsKey}
              />
            ) : (
              <input
                type="text"
                required
                value={originText}
                onChange={(e) => setOriginText(e.target.value)}
                placeholder="Gudang Pusat / DC"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
            )}
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="text-xs font-medium text-slate-700">Tujuan</label>
              {hasMapsKey && (
                <button
                  type="button"
                  onClick={() =>
                    setMapPickMode((m) => (m === 'destination' ? null : 'destination'))
                  }
                  className={`inline-flex items-center gap-1 text-[11px] font-medium transition-colors ${
                    mapPickMode === 'destination'
                      ? 'text-emerald-800 underline'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <MapPin className="w-3 h-3" />
                  {mapPickMode === 'destination' ? 'Klik peta...' : 'Pilih di Peta'}
                </button>
              )}
            </div>
            {hasMapsKey ? (
              <PlaceSearchField
                placeholder="Ketik alamat tujuan / event lalu klik Cari..."
                textValue={destText}
                onTextChange={(val) => {
                  setDestText(val);
                  if (!val.trim()) setDestPlace(null);
                  setFormError(null);
                }}
                selectedPlace={destPlace}
                onSelect={(place) => {
                  setDestPlace(place);
                  setDestText(place.name);
                  setFormError(null);
                  setPreviewShipmentId(null);
                  setMapPickMode(null);
                }}
                onError={setFormError}
                hasMapsKey={hasMapsKey}
              />
            ) : (
              <input
                type="text"
                required
                value={destText}
                onChange={(e) => setDestText(e.target.value)}
                placeholder="Booth Event / Cabang"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
            )}
          </div>

          {/* Kilometer Perjalanan (Auto-filled from Maps, editable + optional odometer) */}
          <div className="pt-2 border-t border-slate-200 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-700">Kilometer Perjalanan</span>
              <span className="text-[11px] text-slate-500 flex items-center gap-1">
                {isComputingRoute ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin text-blue-700" />
                    Menghitung jarak Maps...
                  </>
                ) : computedDurationMillis ? (
                  <>Otomatis via Maps · Est. {formatDuration(computedDurationMillis)}</>
                ) : (
                  <>Terisi otomatis dari Maps atau isi manual</>
                )}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Jarak (km)</label>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  value={distanceKmInput}
                  onChange={(e) => setDistanceKmInput(e.target.value)}
                  placeholder="Otomatis"
                  className="w-full px-2.5 py-2 text-xs font-mono tabular-nums font-semibold text-blue-800 bg-blue-50/40 border border-blue-200 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">KM Awal (Ops.)</label>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  value={kmStartInput}
                  onChange={(e) => handleFormKmStartChange(e.target.value)}
                  placeholder="12450"
                  className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">KM Akhir (Ops.)</label>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  value={kmEndInput}
                  onChange={(e) => handleFormKmEndChange(e.target.value)}
                  placeholder="12475"
                  className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>
          </div>
        </div>

        <button
          type="submit"
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
        >
          <Truck className="w-4 h-4" />
          Simpan Pengiriman
        </button>
      </form>

      {/* Right Column: Compact Maps Route Distance Preview + Shipment List */}
      <div className="lg:col-span-7 space-y-5">
        {/* Compact Static Route Distance Map Preview (no live tracking) */}
        {hasMapsKey && (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 font-medium text-slate-800 min-w-0">
                <MapPin className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                {mapPickMode ? (
                  <span className="text-blue-700 font-semibold">
                    Klik titik di peta untuk menentukan lokasi{' '}
                    {mapPickMode === 'origin' ? 'Asal' : 'Tujuan'}
                  </span>
                ) : mapPreviewOrigin && mapPreviewDest ? (
                  <span className="truncate">
                    {mapPreviewOrigin.name} → {mapPreviewDest.name}
                  </span>
                ) : (
                  <span className="text-slate-500">
                    Cari alamat atau klik &quot;Pilih di Peta&quot; untuk melihat rute &amp; kilometer
                  </span>
                )}
              </div>
              {mapPickMode ? (
                <button
                  type="button"
                  onClick={() => setMapPickMode(null)}
                  className="text-[11px] font-medium text-slate-500 hover:text-slate-800"
                >
                  Batal
                </button>
              ) : (
                originPlace &&
                destPlace &&
                distanceKmInput && (
                  <span className="font-mono tabular-nums font-semibold text-blue-700 whitespace-nowrap">
                    {formatKm(Number(distanceKmInput))} km
                    {computedDurationMillis ? ` · ${formatDuration(computedDurationMillis)}` : ''}
                  </span>
                )
              )}
            </div>

            <div className={`relative w-full h-[220px] ${mapPickMode ? 'cursor-crosshair' : ''}`}>
              <GoogleMap
                defaultCenter={DEFAULT_CENTER}
                defaultZoom={11}
                mapId="DEMO_MAP_ID"
                gestureHandling="greedy"
                streetViewControl={false}
                mapTypeControl={false}
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                style={{ width: '100%', height: '100%' }}
                onClick={(e) => {
                  if (!mapPickMode || !e.detail.latLng) return;
                  const { lat, lng } = e.detail.latLng;
                  const coordLabel = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
                  if (mapPickMode === 'origin') {
                    const label = originText.trim() || `Asal (${coordLabel})`;
                    setOriginPlace({ name: label, address: coordLabel, lat, lng });
                    if (!originText.trim()) setOriginText(label);
                  } else {
                    const label = destText.trim() || `Tujuan (${coordLabel})`;
                    setDestPlace({ name: label, address: coordLabel, lat, lng });
                    if (!destText.trim()) setDestText(label);
                  }
                  setPreviewShipmentId(null);
                  setFormError(null);
                  setMapPickMode(null);
                }}
              >
                <RouteDistanceLayer
                  origin={mapPreviewOrigin}
                  destination={mapPreviewDest}
                  onComputingChange={setIsComputingRoute}
                  onDistanceComputed={
                    originPlace && destPlace ? handleDistanceComputed : () => undefined
                  }
                  onRouteError={setRouteError}
                />

                {mapPreviewOrigin && (
                  <AdvancedMarker
                    position={{ lat: mapPreviewOrigin.lat, lng: mapPreviewOrigin.lng }}
                    title={`Asal: ${mapPreviewOrigin.name}`}
                  >
                    <div className="px-2 py-0.5 rounded bg-slate-900 text-white text-[11px] font-semibold shadow border border-white/80 whitespace-nowrap">
                      Asal
                    </div>
                  </AdvancedMarker>
                )}

                {mapPreviewDest && (
                  <AdvancedMarker
                    position={{ lat: mapPreviewDest.lat, lng: mapPreviewDest.lng }}
                    title={`Tujuan: ${mapPreviewDest.name}`}
                  >
                    <div className="px-2 py-0.5 rounded bg-emerald-700 text-white text-[11px] font-semibold shadow border border-white/80 whitespace-nowrap">
                      Tujuan
                    </div>
                  </AdvancedMarker>
                )}
              </GoogleMap>
            </div>
          </div>
        )}

        {/* Shipment List Table */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Daftar Pengiriman</h3>
                <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                  {filteredShipments.length} pengiriman · Total{' '}
                  <span className="font-semibold text-slate-800">
                    {formatKm(totalDistanceKm)} km
                  </span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      { key: 'ALL', label: 'Semua' },
                      { key: 'DISIAPKAN', label: 'Disiapkan' },
                      { key: 'DALAM_PERJALANAN', label: 'Dikirim' },
                      { key: 'SELESAI', label: 'Selesai' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setStatusFilter(tab.key)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        statusFilter === tab.key
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={filteredShipments.length === 0}
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  CSV
                </button>
              </div>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari resi, transporter, asal, atau tujuan..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          {filteredShipments.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Truck className="w-7 h-7 text-slate-300 mx-auto" />
              <div className="text-sm font-medium text-slate-800">
                Belum ada data pengiriman
              </div>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Pilih asal & tujuan di formulir sebelah kiri untuk menghitung kilometer otomatis via
                Google Maps lalu simpan pengiriman.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto stock-scroll">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2.5 px-4">Resi / Tanggal</th>
                    <th className="py-2.5 px-4">Transporter</th>
                    <th className="py-2.5 px-4">Rute</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Jarak (KM)</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-3 w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredShipments.map((s) => {
                    const currentStatus =
                      STATUS_OPTIONS.find((opt) => opt.value === s.status) || STATUS_OPTIONS[0];
                    const km = getShipmentDistanceKm(s);
                    const isEditingKm = editingKmId === s.id;
                    const hasCoords = s.origin.lat !== 0 && s.destination.lat !== 0;

                    return (
                      <tr
                        key={s.id}
                        className={`transition-colors ${
                          previewShipmentId === s.id ? 'bg-blue-50/40' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="py-3 px-4 align-top whitespace-nowrap">
                          <div className="font-mono font-medium text-slate-900">{s.resi}</div>
                          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                            {new Date(s.createdAt).toLocaleDateString('id-ID', {
                              day: '2-digit',
                              month: '2-digit',
                              year: '2-digit',
                            })}{' '}
                            ·{' '}
                            {new Date(s.createdAt).toLocaleTimeString('id-ID', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        </td>
                        <td className="py-3 px-4 align-top">
                          <div className="font-medium text-slate-900">{s.courierName}</div>
                          {s.vehicleLabel && s.vehicleLabel !== '-' && (
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {s.vehicleLabel}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 align-top">
                          <div className="text-slate-800">
                            {s.origin.name} → {s.destination.name}
                          </div>
                          <div className="flex items-center gap-2 mt-0.5">
                            {s.itemsSummary.length > 0 && (
                              <span className="text-[11px] text-slate-500">
                                {s.itemsSummary[0].namaBarang} ({s.itemsSummary[0].qty} pcs)
                              </span>
                            )}
                            {hasMapsKey && hasCoords && (
                              <button
                                type="button"
                                onClick={() => {
                                  setOriginPlace(null);
                                  setDestPlace(null);
                                  setPreviewShipmentId(s.id);
                                }}
                                className="text-[11px] font-medium text-blue-700 hover:underline whitespace-nowrap"
                              >
                                Lihat Rute
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                          {isEditingKm ? (
                            <div className="space-y-1.5 text-left min-w-[155px]">
                              <div className="grid grid-cols-2 gap-1">
                                <input
                                  type="number"
                                  min={0}
                                  step="0.1"
                                  value={editKmStart}
                                  onChange={(e) => {
                                    setEditKmStart(e.target.value);
                                    const st = parseOptionalNumber(e.target.value);
                                    const en = parseOptionalNumber(editKmEnd);
                                    if (st !== undefined && en !== undefined && en >= st) {
                                      setEditDistanceKm(String(Number((en - st).toFixed(1))));
                                    }
                                  }}
                                  placeholder="KM Awal"
                                  className="w-full px-1.5 py-1 text-[11px] font-mono bg-white border border-slate-300 rounded"
                                />
                                <input
                                  type="number"
                                  min={0}
                                  step="0.1"
                                  value={editKmEnd}
                                  onChange={(e) => {
                                    setEditKmEnd(e.target.value);
                                    const st = parseOptionalNumber(editKmStart);
                                    const en = parseOptionalNumber(e.target.value);
                                    if (st !== undefined && en !== undefined && en >= st) {
                                      setEditDistanceKm(String(Number((en - st).toFixed(1))));
                                    }
                                  }}
                                  placeholder="KM Akhir"
                                  className="w-full px-1.5 py-1 text-[11px] font-mono bg-white border border-slate-300 rounded"
                                />
                              </div>
                              <input
                                type="number"
                                min={0}
                                step="0.1"
                                value={editDistanceKm}
                                onChange={(e) => setEditDistanceKm(e.target.value)}
                                placeholder="Total Jarak (km)"
                                className="w-full px-1.5 py-1 text-[11px] font-mono font-semibold bg-white border border-blue-400 rounded"
                              />
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setEditingKmId(null)}
                                  className="text-[11px] text-slate-500 hover:text-slate-800"
                                >
                                  Batal
                                </button>
                                <button
                                  type="button"
                                  onClick={() => saveEditKm(s.id)}
                                  className="px-2 py-0.5 text-[11px] font-medium text-white bg-slate-900 rounded hover:bg-slate-800"
                                >
                                  Simpan
                                </button>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => startEditKm(s)}
                              title="Klik untuk ubah kilometer perjalanan"
                              className="group inline-flex flex-col items-end text-right hover:text-blue-700 transition-colors"
                            >
                              <span className="inline-flex items-center gap-1 font-mono tabular-nums font-semibold text-slate-900 group-hover:text-blue-700">
                                {km !== undefined ? `${formatKm(km)} km` : 'Isi KM'}
                                <Pencil className="w-3 h-3 text-slate-400 group-hover:text-blue-700" />
                              </span>
                              {(s.kmStart !== undefined || s.kmEnd !== undefined) && (
                                <span className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
                                  {s.kmStart !== undefined ? formatKm(s.kmStart) : '—'} →{' '}
                                  {s.kmEnd !== undefined ? formatKm(s.kmEnd) : '—'}
                                </span>
                              )}
                            </button>
                          )}
                        </td>
                        <td className="py-3 px-4 align-top whitespace-nowrap">
                          <select
                            value={s.status}
                            onChange={(e) =>
                              handleStatusChange(s.id, e.target.value as ShipmentStatus)
                            }
                            aria-label={`Ubah status ${s.resi}`}
                            className={`px-2 py-1 text-xs font-medium bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-600 ${currentStatus.colorClass}`}
                          >
                            {STATUS_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value} className="text-slate-900">
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 px-3 align-top text-right">
                          <button
                            type="button"
                            onClick={() => {
                              if (previewShipmentId === s.id) setPreviewShipmentId(null);
                              onDeleteShipment(s.id);
                            }}
                            title="Hapus data pengiriman"
                            aria-label={`Hapus ${s.resi}`}
                            className="text-slate-400 hover:text-red-600 p-1 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const TransporterPanel: React.FC<TransporterPanelProps> = (props) => {
  if (!MAPS_API_KEY) {
    return <TransporterWorkspace {...props} hasMapsKey={false} />;
  }

  return (
    <APIProvider apiKey={MAPS_API_KEY} language="id" region="ID">
      <TransporterWorkspace {...props} hasMapsKey={true} />
    </APIProvider>
  );
};
