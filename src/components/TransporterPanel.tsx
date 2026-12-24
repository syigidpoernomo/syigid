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
  MapPin,
  LocateFixed,
  AlertTriangle,
  Loader2,
  QrCode,
  Navigation,
  Clock,
  Square,
  FileText,
  Map as MapIcon,
  PackageCheck,
  Play,
  Flag,
  Lock,
  Unlock,
  MessageCircle,
  ExternalLink,
  Link2,
  Camera,
} from 'lucide-react';
import { buildShipmentWhatsAppUrl } from '../utils/shipmentShare';
import { exportTransporterRecapExcel, type RecapRange } from '../utils/opsExport';
import { FreeOsmMap, FreeOsmSearchField } from './FreeOsmMap';
import { ShipmentQrLabelModal, ShipmentQrScannerModal } from './ShipmentQrTools';
import {
  StorageEventReceiptModal,
  type CatalogSkuOption,
} from './StorageEventReceiptModal';
import {
  SuratJalanModal,
  buildSuratJalanFromShipment,
  type SuratJalanDocumentData,
} from './SuratJalanModal';
import { RouteReportModal } from './RouteReportModal';
import { InputReviewModal, type ReviewPayload } from './InputReviewModal';
import { PodPhotoModal } from './PodPhotoModal';
import type {
  BoothProfile,
  CourierShipment,
  OutboundRecord,
  PlacePoint,
  ShipmentDestinationType,
  ShipmentReceiptLine,
  ShipmentStatus,
  TrackingLog,
  TransporterTaskType,
} from '../types/stock';

const TASK_TYPE_OPTIONS: Array<{
  value: TransporterTaskType;
  label: string;
  shortLabel: string;
  badgeClass: string;
  notePlaceholder: string;
}> = [
  {
    value: 'KIRIM_BARANG',
    label: 'Kirim Stok (Surat Jalan)',
    shortLabel: 'Kirim Stok',
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
    notePlaceholder: 'Misal: Kirim stok tambahan ke venue',
  },
  {
    value: 'KIRIM_NON_STOK',
    label: 'Kirim Non-Stok / Lainnya',
    shortLabel: 'Non-Stok',
    badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
    notePlaceholder: 'Misal: Makan siang tim 15 box, kabel roll, banner booth',
  },
  {
    value: 'AMBIL_BARANG',
    label: 'Ambil Barang',
    shortLabel: 'Ambil',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    notePlaceholder: 'Misal: Ambil dus tester / retur dari DC atau toko',
  },
  {
    value: 'ANTAR_ORANG',
    label: 'Antar Orang',
    shortLabel: 'Antar Orang',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    notePlaceholder: 'Misal: Antar Kak Rina & tim booth ke lokasi event',
  },
];

function getTaskTypeMeta(taskType?: TransporterTaskType) {
  return (
    TASK_TYPE_OPTIONS.find((opt) => opt.value === (taskType || 'KIRIM_BARANG')) ||
    TASK_TYPE_OPTIONS[0]
  );
}

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
const DEFAULT_CENTER = { lat: -6.2088, lng: 106.8456 };
const GEOFENCE_DEPARTURE_METERS = 150;
const GEOFENCE_ARRIVAL_METERS = 150;

function isValidLatLng(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

function parseLatLngFromText(raw: string): { lat: number; lng: number } | null {
  const input = raw.trim();
  if (!input) return null;

  const patterns: RegExp[] = [
    // Direct pair: -6.2088, 106.8456 or -6.2088 106.8456
    /^(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/,
    // Google Maps @lat,lng
    /@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/,
    // Google Maps !3dlat!4dlng
    /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/,
    // Query params: q=, ll=, query=, center=, destination=, origin=
    /[?&](?:q|ll|query|center|destination|origin)=(-?\d{1,2}\.\d+)(?:%2C|,|\s+)(-?\d{1,3}\.\d+)/i,
    // Fallback loose decimal pair anywhere in pasted text
    /(-?\d{1,2}\.\d{3,})\s*[,;]\s*(-?\d{1,3}\.\d{3,})/,
  ];

  for (const re of patterns) {
    const match = input.match(re);
    if (!match) continue;
    const lat = Number(match[1]);
    const lng = Number(match[2]);
    if (isValidLatLng(lat, lng)) {
      return { lat, lng };
    }
  }
  return null;
}

function buildGoogleMapsPinUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
}

function buildGoogleMapsRouteLink(origin: PlacePoint, dest: PlacePoint): string {
  return `https://www.google.com/maps/dir/?api=1&origin=${origin.lat},${origin.lng}&destination=${dest.lat},${dest.lng}&travelmode=driving`;
}

interface TransporterPanelProps {
  shipments: CourierShipment[];
  outbounds?: OutboundRecord[];
  booths?: BoothProfile[];
  eventName?: string;
  draftOutbound: OutboundRecord | null;
  canConfirmEventReceipt?: boolean;
  canConfirmBoothReceipt?: boolean;
  defaultPicName?: string;
  catalogItems?: CatalogSkuOption[];
  onClearDraftOutbound: () => void;
  onCreateShipment: (shipment: CourierShipment) => void;
  onUpdateShipment: (
    id: string,
    updater: (s: CourierShipment) => CourierShipment,
    options?: { pinAlreadyVerified?: boolean }
  ) => void;
  onAutoAdvanceShipment?: (
    id: string,
    updater: (s: CourierShipment) => CourierShipment,
    options?: { allowManualOverride?: boolean }
  ) => void;
  onRequestKmPin?: (actionDescription: string, onAuthorized: () => void) => void;
  onOpenPinSettings?: () => void;
  onConfirmEventReceipt?: (
    shipment: CourierShipment,
    payload: {
      receivedByName: string;
      notes: string;
      items: ShipmentReceiptLine[];
    }
  ) => void;
  onConfirmBoothReceipt?: (
    shipment: CourierShipment,
    boothId: string,
    payload: {
      receivedByName: string;
      notes: string;
      items: ShipmentReceiptLine[];
    }
  ) => void;
  onDeleteShipment: (id: string) => void;
  onSavePodPhoto?: (
    shipment: CourierShipment,
    pod: { dataUrl: string | null; caption: string; takenAt: string; takenBy: string }
  ) => Promise<void> | void;
}

const STATUS_OPTIONS: Array<{ value: ShipmentStatus; label: string; colorClass: string }> = [
  { value: 'DISIAPKAN', label: 'Disiapkan', colorClass: 'text-slate-700' },
  { value: 'DALAM_PERJALANAN', label: 'Dikirim', colorClass: 'text-blue-700' },
  { value: 'TIBA_TUJUAN', label: 'Menunggu Diterima PIC', colorClass: 'text-amber-700' },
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

function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatDistanceMeters(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

function buildStatusProgress(status: ShipmentStatus): number {
  if (status === 'SELESAI' || status === 'TIBA_TUJUAN') return 100;
  if (status === 'DALAM_PERJALANAN') return 50;
  return 0;
}

function getStatusLabel(status: ShipmentStatus): string {
  return STATUS_OPTIONS.find((opt) => opt.value === status)?.label || status;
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
  outbounds = [],
  booths = [],
  eventName,
  draftOutbound,
  canConfirmEventReceipt = true,
  canConfirmBoothReceipt = false,
  defaultPicName = '',
  catalogItems = [],
  onClearDraftOutbound,
  onCreateShipment,
  onUpdateShipment,
  onAutoAdvanceShipment,
  onRequestKmPin,
  onOpenPinSettings,
  onConfirmEventReceipt,
  onConfirmBoothReceipt,
  onDeleteShipment,
  onSavePodPhoto,
  hasMapsKey,
}) => {
  const [transporterName, setTransporterName] = useState('');
  const [vehicleLabel, setVehicleLabel] = useState('');
  const [taskType, setTaskType] = useState<TransporterTaskType>('KIRIM_BARANG');
  const [taskNote, setTaskNote] = useState('');
  const [destinationStorage, setDestinationStorage] =
    useState<ShipmentDestinationType>('STORAGE_EVENT');
  const [sourceStorage, setSourceStorage] = useState<'STORAGE_TOKO' | 'STORAGE_EVENT'>('STORAGE_TOKO');
  const activeBooths = useMemo(() => booths.filter((b) => b.isActive), [booths]);
  const [targetBoothId, setTargetBoothId] = useState('');
  const [originPlace, setOriginPlace] = useState<PlacePoint | null>(null);
  const [destPlace, setDestPlace] = useState<PlacePoint | null>(null);
  const [originText, setOriginText] = useState('');
  const [destText, setDestText] = useState('');
  const [mapPickMode, setMapPickMode] = useState<'origin' | 'destination' | null>(null);

  const [kmStartInput, setKmStartInput] = useState('');
  const [kmEndInput, setKmEndInput] = useState('');
  const [distanceKmInput, setDistanceKmInput] = useState('');
  const [formKmUnlocked, setFormKmUnlocked] = useState(false);
  const [computedDurationMillis, setComputedDurationMillis] = useState<number | undefined>(undefined);
  const [isComputingRoute, setIsComputingRoute] = useState(false);
  const [locatingOrigin, setLocatingOrigin] = useState(false);
  const [locatingDest, setLocatingDest] = useState(false);
  const [mapsAuthFailed, setMapsAuthFailed] = useState(false);
  const [originCoordInput, setOriginCoordInput] = useState('');
  const [destCoordInput, setDestCoordInput] = useState('');
  const [showOriginPinInput, setShowOriginPinInput] = useState(false);
  const [showDestPinInput, setShowDestPinInput] = useState(false);
  const [mapProvider, setMapProvider] = useState<'google' | 'osm'>(() => {
    try {
      const saved = window.localStorage.getItem('kartustok-map-provider');
      return saved === 'osm' ? 'osm' : 'google';
    } catch {
      return 'google';
    }
  });
  const canUseInteractiveMap = hasMapsKey && !mapsAuthFailed;
  const activeMapProvider: 'google' | 'osm' = canUseInteractiveMap ? mapProvider : 'osm';

  const handleSelectMapProvider = (next: 'google' | 'osm') => {
    setMapProvider(next);
    setMapPickMode(null);
    setRouteError(null);
    try {
      window.localStorage.setItem('kartustok-map-provider', next);
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    if (!hasMapsKey) return;
    const win = window as Window & { gm_authFailure?: () => void };
    const prevHandler = win.gm_authFailure;
    win.gm_authFailure = () => {
      setMapsAuthFailed(true);
      if (typeof prevHandler === 'function') prevHandler();
    };
    return () => {
      win.gm_authFailure = prevHandler;
    };
  }, [hasMapsKey]);

  const [routeError, setRouteError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ShipmentStatus>('ALL');
  const [taskFilter, setTaskFilter] = useState<'ALL' | TransporterTaskType>('ALL');

  // Optional static route preview when clicking a shipment row with coordinates
  const [previewShipmentId, setPreviewShipmentId] = useState<string | null>(null);

  // Inline KM edit state for table rows (PIN-verified)
  const [editingKmId, setEditingKmId] = useState<string | null>(null);
  const [editKmStart, setEditKmStart] = useState('');
  const [editKmEnd, setEditKmEnd] = useState('');
  const [editDistanceKm, setEditDistanceKm] = useState('');
  const verifiedKmEditIdRef = useRef<string | null>(null);

  // QR Scanner, QR Label, Surat Jalan & PIC Storage Event Receipt Modal state
  const [qrScannerOpen, setQrScannerOpen] = useState(false);
  const [qrLabelShipment, setQrLabelShipment] = useState<CourierShipment | null>(null);
  const [lastCreatedShipment, setLastCreatedShipment] = useState<CourierShipment | null>(null);
  const [recapRange, setRecapRange] = useState<RecapRange>('DAILY');
  const [suratJalanDoc, setSuratJalanDoc] = useState<SuratJalanDocumentData | null>(null);
  const [routeReportShipment, setRouteReportShipment] = useState<CourierShipment | null>(null);
  const [podPhotoShipment, setPodPhotoShipment] = useState<CourierShipment | null>(null);
  const [receiptTargetShipment, setReceiptTargetShipment] = useState<CourierShipment | null>(null);
  const [attachedOutboundIds, setAttachedOutboundIds] = useState<string[]>([]);
  const [showOutboundPicker, setShowOutboundPicker] = useState(false);
  const [reviewPayload, setReviewPayload] = useState<ReviewPayload | null>(null);

  // Expandable status timeline logs per shipment
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);

  // Deliberate manual status override modal (only for issues/kendala with GPS/QR)
  const [manualStatusTarget, setManualStatusTarget] = useState<CourierShipment | null>(null);
  const [manualStatusValue, setManualStatusValue] = useState<ShipmentStatus>('DALAM_PERJALANAN');
  const [manualStatusReason, setManualStatusReason] = useState('');
  const [manualStatusError, setManualStatusError] = useState<string | null>(null);

  // Live GPS Geofencing Auto-Status state
  const [activeGpsShipmentId, setActiveGpsShipmentId] = useState<string | null>(null);
  const [gpsMetrics, setGpsMetrics] = useState<{
    distOriginM: number;
    distDestM: number;
    updatedAt: string;
  } | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);
  const gpsWatchIdRef = useRef<number | null>(null);
  const shipmentsRef = useRef(shipments);
  shipmentsRef.current = shipments;

  const applyAutoShipmentUpdate = onAutoAdvanceShipment || onUpdateShipment;

  const unlinkedOutbounds = useMemo(
    () => outbounds.filter((o) => !o.shipmentId),
    [outbounds]
  );

  useEffect(() => {
    const validIds = new Set(unlinkedOutbounds.map((o) => o.id));
    setAttachedOutboundIds((prev) => prev.filter((id) => validIds.has(id)));
  }, [unlinkedOutbounds]);

  useEffect(() => {
    if (draftOutbound && !draftOutbound.shipmentId) {
      setDestText((prev) => prev || draftOutbound.recipient || '');
      setDestinationStorage(draftOutbound.bypassToBooth ? 'STORAGE_BOOTH' : 'STORAGE_EVENT');
      setAttachedOutboundIds((prev) =>
        prev.includes(draftOutbound.id) ? prev : [draftOutbound.id, ...prev]
      );
    }
  }, [draftOutbound]);

  const selectedOutboundsForShipment = useMemo(() => {
    const picked = new Map<string, OutboundRecord>();
    if (draftOutbound && !draftOutbound.shipmentId) {
      picked.set(draftOutbound.id, draftOutbound);
    }
    for (const o of unlinkedOutbounds) {
      if (attachedOutboundIds.includes(o.id)) {
        picked.set(o.id, o);
      }
    }
    return Array.from(picked.values());
  }, [draftOutbound, unlinkedOutbounds, attachedOutboundIds]);

  const outboundDocGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        referenceNo: string;
        items: OutboundRecord[];
        recipients: string[];
        totalQty: number;
      }
    >();
    for (const o of unlinkedOutbounds) {
      const key = o.referenceNo?.trim() || 'TANPA-REF';
      const existing = map.get(key);
      if (existing) {
        existing.items.push(o);
        existing.totalQty += Number(o.qty) || 0;
        if (o.recipient?.trim() && !existing.recipients.includes(o.recipient.trim())) {
          existing.recipients.push(o.recipient.trim());
        }
      } else {
        map.set(key, {
          referenceNo: key,
          items: [o],
          recipients: o.recipient?.trim() ? [o.recipient.trim()] : [],
          totalQty: Number(o.qty) || 0,
        });
      }
    }
    return Array.from(map.values());
  }, [unlinkedOutbounds]);

  const selectedDocGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        referenceNo: string;
        items: OutboundRecord[];
        recipients: string[];
        totalQty: number;
      }
    >();
    for (const o of selectedOutboundsForShipment) {
      const key = o.referenceNo?.trim() || 'TANPA-REF';
      const existing = map.get(key);
      if (existing) {
        existing.items.push(o);
        existing.totalQty += Number(o.qty) || 0;
        if (o.recipient?.trim() && !existing.recipients.includes(o.recipient.trim())) {
          existing.recipients.push(o.recipient.trim());
        }
      } else {
        map.set(key, {
          referenceNo: key,
          items: [o],
          recipients: o.recipient?.trim() ? [o.recipient.trim()] : [],
          totalQty: Number(o.qty) || 0,
        });
      }
    }
    return Array.from(map.values());
  }, [selectedOutboundsForShipment]);

  const allUnlinkedSelected =
    unlinkedOutbounds.length > 0 &&
    unlinkedOutbounds.every((o) => selectedOutboundsForShipment.some((sel) => sel.id === o.id));

  const handleToggleSelectAllOutbounds = () => {
    if (allUnlinkedSelected) {
      setAttachedOutboundIds([]);
      if (draftOutbound) onClearDraftOutbound();
      return;
    }
    const allIds = unlinkedOutbounds.map((o) => o.id);
    setAttachedOutboundIds(allIds);
    if (!destText.trim()) {
      const uniqueRecipients = Array.from(
        new Set(unlinkedOutbounds.map((o) => o.recipient?.trim()).filter(Boolean))
      );
      if (uniqueRecipients.length === 1) {
        setDestText(uniqueRecipients[0]);
      } else if (uniqueRecipients.length > 1) {
        setDestText(uniqueRecipients.join(', '));
      }
    }
  };

  const handleToggleDocGroup = (groupItems: OutboundRecord[]) => {
    const groupIds = groupItems.map((it) => it.id);
    const groupIdSet = new Set(groupIds);
    const isAllChecked = groupIds.every((id) =>
      selectedOutboundsForShipment.some((sel) => sel.id === id)
    );
    if (isAllChecked) {
      setAttachedOutboundIds((prev) => prev.filter((id) => !groupIdSet.has(id)));
      if (draftOutbound && groupIdSet.has(draftOutbound.id)) onClearDraftOutbound();
    } else {
      setAttachedOutboundIds((prev) => {
        const next = new Set(prev);
        groupIds.forEach((id) => next.add(id));
        return Array.from(next);
      });
      if (!destText.trim()) {
        const firstRecipient = groupItems.find((it) => it.recipient?.trim())?.recipient?.trim();
        if (firstRecipient) setDestText(firstRecipient);
      }
    }
  };

  const openSuratJalanForShipment = useCallback(
    (shipment: CourierShipment, kind: 'SURAT_JALAN' | 'BERITA_ACARA' = 'SURAT_JALAN') => {
      const built = buildSuratJalanFromShipment(shipment, {
        eventName,
        outbounds,
      });
      setSuratJalanDoc({
        ...built,
        docKind: kind,
        documentNo:
          kind === 'BERITA_ACARA'
            ? built.documentNo.replace(/^SJ-/i, 'BA-')
            : built.documentNo,
      });
    },
    [eventName, outbounds]
  );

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
          address: `${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        setOriginPlace(nextPlace);
        if (!originText.trim()) setOriginText(nextPlace.name);
        setOriginCoordInput(`${nextPlace.lat.toFixed(5)}, ${nextPlace.lng.toFixed(5)}`);
        setShowOriginPinInput(false);
        setPreviewShipmentId(null);
        setMapPickMode(null);
        setLocatingOrigin(false);
      },
      () => {
        setFormError('Gagal membaca lokasi perangkat. Izinkan akses lokasi atau tempel koordinat / link Google Maps.');
        setLocatingOrigin(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleUseCurrentGpsAsDestination = () => {
    if (!navigator.geolocation) {
      setFormError('Browser tidak mendukung lokasi GPS.');
      return;
    }
    setLocatingDest(true);
    setFormError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextPlace: PlacePoint = {
          name: destText.trim() || 'Lokasi Tujuan (GPS)',
          address: `${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        setDestPlace(nextPlace);
        if (!destText.trim()) setDestText(nextPlace.name);
        setDestCoordInput(`${nextPlace.lat.toFixed(5)}, ${nextPlace.lng.toFixed(5)}`);
        setShowDestPinInput(false);
        setPreviewShipmentId(null);
        setMapPickMode(null);
        setLocatingDest(false);
      },
      () => {
        setFormError('Gagal membaca lokasi perangkat. Izinkan akses lokasi atau tempel koordinat / link Google Maps.');
        setLocatingDest(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleApplyManualPin = (target: 'origin' | 'destination') => {
    const raw = target === 'origin' ? originCoordInput : destCoordInput;
    const parsed = parseLatLngFromText(raw);
    if (!parsed) {
      setFormError(
        'Format pin tidak dikenali. Tempel koordinat seperti "-6.2088, 106.8456" atau link lengkap dari Google Maps.'
      );
      return;
    }
    const coordLabel = `${parsed.lat.toFixed(5)}, ${parsed.lng.toFixed(5)}`;
    if (target === 'origin') {
      const label = originText.trim() || `Pin Asal (${coordLabel})`;
      setOriginPlace({ name: label, address: coordLabel, lat: parsed.lat, lng: parsed.lng });
      if (!originText.trim()) setOriginText(label);
      setOriginCoordInput(coordLabel);
      setShowOriginPinInput(false);
    } else {
      const label = destText.trim() || `Pin Tujuan (${coordLabel})`;
      setDestPlace({ name: label, address: coordLabel, lat: parsed.lat, lng: parsed.lng });
      if (!destText.trim()) setDestText(label);
      setDestCoordInput(coordLabel);
      setShowDestPinInput(false);
    }
    setPreviewShipmentId(null);
    setFormError(null);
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
      const sTask = s.taskType || 'KIRIM_BARANG';
      if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
      if (taskFilter !== 'ALL' && sTask !== taskFilter) return false;
      if (!q) return true;
      return (
        s.resi.toLowerCase().includes(q) ||
        s.courierName.toLowerCase().includes(q) ||
        s.vehicleLabel.toLowerCase().includes(q) ||
        (s.taskNote || '').toLowerCase().includes(q) ||
        getTaskTypeMeta(s.taskType).label.toLowerCase().includes(q) ||
        s.origin.name.toLowerCase().includes(q) ||
        s.destination.name.toLowerCase().includes(q)
      );
    });
  }, [shipments, searchQuery, statusFilter, taskFilter]);

  const totalDistanceKm = useMemo(() => {
    return filteredShipments.reduce((sum, s) => {
      const km = getShipmentDistanceKm(s);
      return sum + (km ?? 0);
    }, 0);
  }, [filteredShipments]);

  const kmByTaskType = useMemo(() => {
    const summary: Record<TransporterTaskType, { count: number; km: number }> = {
      KIRIM_BARANG: { count: 0, km: 0 },
      KIRIM_NON_STOK: { count: 0, km: 0 },
      AMBIL_BARANG: { count: 0, km: 0 },
      ANTAR_ORANG: { count: 0, km: 0 },
    };
    for (const s of shipments) {
      const t: TransporterTaskType = s.taskType || 'KIRIM_BARANG';
      if (summary[t]) {
        summary[t].count += 1;
        summary[t].km += getShipmentDistanceKm(s) ?? 0;
      }
    }
    return summary;
  }, [shipments]);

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

    if (taskType === 'KIRIM_BARANG' && selectedOutboundsForShipment.length === 0) {
      setFormError(
        'Untuk tugas Kirim Stok (Surat Jalan), wajib melampirkan minimal 1 barang keluar dari Menu Barang Keluar. Gunakan Kirim Non-Stok / Lainnya untuk makanan, perlengkapan, atau dokumen tanpa surat jalan.'
      );
      return;
    }

    if (taskType === 'KIRIM_NON_STOK' && !taskNote.trim()) {
      setFormError(
        'Isi keterangan barang yang dikirim (mis. konsumsi tim, kabel roll, perlengkapan booth) untuk tugas Kirim Non-Stok / Lainnya.'
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const resi = `TRP-${nowIso.slice(2, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`;
    const matchedBooth =
      destinationStorage === 'STORAGE_BOOTH'
        ? activeBooths.find((b) => b.id === targetBoothId)
        : undefined;

    const newShipment: CourierShipment = {
      id: `ship-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      resi,
      courierName: transporterName.trim(),
      courierPhone: '-',
      vehicleLabel: vehicleLabel.trim() || '-',
      status: 'DISIAPKAN',
      taskType,
      taskNote: taskNote.trim() || undefined,
      sourceStorage,
      destinationStorage,
      targetBoothId: matchedBooth?.id,
      targetBoothName: matchedBooth?.name,
      createdAt: nowIso,
      outboundIds: selectedOutboundsForShipment.map((o) => o.id),
      itemsSummary: selectedOutboundsForShipment.map((o) => ({
        itemId: o.itemId,
        plu: o.plu,
        namaBarang: o.namaBarang,
        qty: o.qty,
      })),
      origin: finalOrigin,
      destination: finalDest,
      kmStart,
      kmEnd,
      distanceKm,
      distanceMeters: distanceKm !== undefined ? Math.round(distanceKm * 1000) : undefined,
      durationMillis: computedDurationMillis,
      progressPercent: 0,
      trackingMode: 'IDLE',
      eventStockCredited: false,
      logs: [
        {
          id: `log-init-${Date.now()}`,
          timestamp: nowIso,
          status: 'DISIAPKAN',
          message: 'Resi dibuat · Paket sedang disiapkan',
        },
      ],
    };

    const warnings: string[] = [];
    if (destinationStorage === 'STORAGE_BOOTH' && !matchedBooth) {
      warnings.push('Booth tujuan spesifik belum dipilih. Pengiriman akan ditujukan ke Booth aktif default.');
    }

    const storageLabel = (code: 'STORAGE_TOKO' | ShipmentDestinationType) =>
      code === 'STORAGE_TOKO'
        ? 'Storage Toko'
        : code === 'STORAGE_EVENT'
        ? 'Storage Event'
        : code === 'STORAGE_BOOTH'
        ? matchedBooth
          ? `Storage Booth (${matchedBooth.name})`
          : 'Storage Booth'
        : 'Tujuan Lainnya';

    const totalAttachedQty = (newShipment.itemsSummary || []).reduce((s, it) => s + it.qty, 0);

    setReviewPayload({
      title: 'Peninjauan Pengiriman Transporter',
      question: 'Apakah sudah benar?',
      subtitle: 'Periksa kembali rute, nama transporter, muatan barang, dan estimasi kilometer sebelum resi dibuat.',
      confirmTone: 'slate',
      confirmLabel: 'Ya, Sudah Benar & Buat Resi',
      warnings,
      metadata: [
        { label: 'Jenis Tugas', value: getTaskTypeMeta(taskType).label },
        { label: 'Transporter / Kendaraan', value: `${newShipment.courierName} · ${newShipment.vehicleLabel}`, emphasis: true },
        ...(newShipment.taskNote ? [{ label: 'Keterangan / Penumpang', value: newShipment.taskNote }] : []),
        ...(taskType === 'KIRIM_BARANG'
          ? [{ label: 'Rute Storage', value: `${storageLabel(sourceStorage)} → ${storageLabel(destinationStorage)}` }]
          : []),
        { label: 'Asal', value: finalOrigin.name },
        { label: 'Tujuan', value: finalDest.name },
        {
          label: 'Muatan Barang',
          value:
            newShipment.itemsSummary && newShipment.itemsSummary.length > 0
              ? `${selectedDocGroups.length} dokumen · ${newShipment.itemsSummary.length} baris · ${totalAttachedQty.toLocaleString('id-ID')} pcs`
              : 'Tanpa lampiran barang keluar',
        },
        ...(selectedDocGroups.length > 0
          ? [
              {
                label: 'Surat Jalan Terlampir',
                value: selectedDocGroups.map((g) => g.referenceNo).join(', '),
              },
            ]
          : []),
        {
          label: 'Jarak Tempuh',
          value: distanceKm !== undefined ? `${formatKm(distanceKm)} km` : 'Belum dihitung',
          emphasis: distanceKm !== undefined,
        },
      ],
      items: selectedOutboundsForShipment.map((it) => ({
        skuLabel: it.namaBarang,
        codeLabel: [it.referenceNo, it.plu ? `PLU ${it.plu}` : ''].filter(Boolean).join(' · '),
        qtyLabel: `${it.qty.toLocaleString('id-ID')} pcs`,
        extraLabel: it.recipient || 'Ikut kiriman',
      })),
      onConfirm: () => {
        onCreateShipment(newShipment);
        setLastCreatedShipment(newShipment);
        setSuccessMsg(
          `Pengiriman ${resi} (${newShipment.courierName})${
            distanceKm !== undefined ? ` · ${formatKm(distanceKm)} km` : ''
          } tersimpan.`
        );
        setTransporterName('');
        setVehicleLabel('');
        setTaskType('KIRIM_BARANG');
        setTaskNote('');
        setSourceStorage('STORAGE_TOKO');
        setDestinationStorage('STORAGE_EVENT');
        setTargetBoothId('');
        setOriginPlace(null);
        setDestPlace(null);
        setOriginText('');
        setDestText('');
        setOriginCoordInput('');
        setDestCoordInput('');
        setShowOriginPinInput(false);
        setShowDestPinInput(false);
        setMapPickMode(null);
        setKmStartInput('');
        setKmEndInput('');
        setDistanceKmInput('');
        setFormKmUnlocked(false);
        setComputedDurationMillis(undefined);
        setRouteError(null);
        setFormError(null);
        setAttachedOutboundIds([]);
        setShowOutboundPicker(false);
        setPreviewShipmentId(newShipment.id);
        onClearDraftOutbound();
        setReviewPayload(null);
      },
    });
  };

  const handleAutoAdvanceStatus = useCallback(
    (
      shipmentId: string,
      nextStatus: ShipmentStatus,
      reason: string,
      options?: { allowManualOverride?: boolean }
    ) => {
      const nowIso = new Date().toISOString();
      applyAutoShipmentUpdate(
        shipmentId,
        (s) => {
          if (s.status === nextStatus) return s;
          const nextLog: TrackingLog = {
            id: `log-auto-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            timestamp: nowIso,
            status: nextStatus,
            message: reason,
          };
          return {
            ...s,
            status: nextStatus,
            progressPercent: buildStatusProgress(nextStatus),
            logs: [nextLog, ...(s.logs || [])],
          };
        },
        options
      );
    },
    [applyAutoShipmentUpdate]
  );

  const openManualStatusModal = useCallback(
    (shipment: CourierShipment) => {
      const openModal = () => {
        const suggestedNext: ShipmentStatus =
          shipment.status === 'DISIAPKAN'
            ? 'DALAM_PERJALANAN'
            : shipment.status === 'DALAM_PERJALANAN'
            ? 'TIBA_TUJUAN'
            : 'DALAM_PERJALANAN';
        setManualStatusTarget(shipment);
        setManualStatusValue(suggestedNext);
        setManualStatusReason('');
        setManualStatusError(null);
      };

      if (onRequestKmPin) {
        onRequestKmPin(`Ubah status manual pengiriman ${shipment.resi}`, openModal);
      } else {
        openModal();
      }
    },
    [onRequestKmPin]
  );

  const handleConfirmManualStatusOverride = useCallback(() => {
    if (!manualStatusTarget) return;
    if (manualStatusValue === 'SELESAI') {
      setManualStatusError(
        'Status Selesai hanya bisa dikonfirmasi melalui penerimaan fisik oleh PIC tujuan.'
      );
      return;
    }
    const cleanReason = manualStatusReason.trim();
    if (!cleanReason) {
      setManualStatusError('Pilih atau tulis alasan kendala sebelum mengubah status.');
      return;
    }
    if (manualStatusValue === manualStatusTarget.status) {
      setManualStatusError('Pilih status yang berbeda dari status saat ini.');
      return;
    }

    handleAutoAdvanceStatus(
      manualStatusTarget.id,
      manualStatusValue,
      `[Manual · Kendala] ${cleanReason}`,
      { allowManualOverride: true }
    );
    setSuccessMsg(
      `Status ${manualStatusTarget.resi} diubah manual menjadi ${getStatusLabel(
        manualStatusValue
      )} (${cleanReason}).`
    );
    setManualStatusTarget(null);
    setManualStatusReason('');
    setManualStatusError(null);
  }, [manualStatusTarget, manualStatusValue, manualStatusReason, handleAutoAdvanceStatus]);

  const stopLiveGpsTracking = useCallback(() => {
    if (gpsWatchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      gpsWatchIdRef.current = null;
    }
    if (activeGpsShipmentId) {
      applyAutoShipmentUpdate(activeGpsShipmentId, (s) => ({
        ...s,
        trackingMode: 'IDLE',
      }));
    }
    setActiveGpsShipmentId(null);
    setGpsMetrics(null);
  }, [activeGpsShipmentId, applyAutoShipmentUpdate]);

  const startLiveGpsTracking = useCallback(
    (shipmentId: string) => {
      setGpsError(null);
      setGpsNotice(null);

      if (!navigator.geolocation) {
        setGpsError('Browser tidak mendukung pelacakan GPS otomatis.');
        return;
      }

      if (gpsWatchIdRef.current !== null) {
        navigator.geolocation.clearWatch(gpsWatchIdRef.current);
        gpsWatchIdRef.current = null;
      }

      setActiveGpsShipmentId(shipmentId);
      setOriginPlace(null);
      setDestPlace(null);
      setPreviewShipmentId(shipmentId);

      const watchId = navigator.geolocation.watchPosition(
        (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          const nowIso = new Date().toISOString();
          const target = shipmentsRef.current.find((item) => item.id === shipmentId);
          if (!target) {
            navigator.geolocation.clearWatch(watchId);
            gpsWatchIdRef.current = null;
            setActiveGpsShipmentId(null);
            return;
          }

          const distOriginM =
            target.origin.lat !== 0
              ? haversineDistanceMeters(lat, lng, target.origin.lat, target.origin.lng)
              : 0;
          const distDestM =
            target.destination.lat !== 0
              ? haversineDistanceMeters(lat, lng, target.destination.lat, target.destination.lng)
              : Number.POSITIVE_INFINITY;

          setGpsMetrics({
            distOriginM,
            distDestM: Number.isFinite(distDestM) ? distDestM : 0,
            updatedAt: nowIso,
          });
          setGpsError(null);

          let autoNextStatus: ShipmentStatus | null = null;
          let autoLogMsg = '';

          if (
            target.destination.lat !== 0 &&
            distDestM <= GEOFENCE_ARRIVAL_METERS &&
            (target.status === 'DISIAPKAN' || target.status === 'DALAM_PERJALANAN')
          ) {
            autoNextStatus = 'TIBA_TUJUAN';
            autoLogMsg = `GPS otomatis: kurir tiba di radius tujuan (${formatDistanceMeters(distDestM)})`;
          } else if (
            target.origin.lat !== 0 &&
            distOriginM > GEOFENCE_DEPARTURE_METERS &&
            target.status === 'DISIAPKAN'
          ) {
            autoNextStatus = 'DALAM_PERJALANAN';
            autoLogMsg = `GPS otomatis: kurir meninggalkan titik asal (${formatDistanceMeters(distOriginM)})`;
          }

          applyAutoShipmentUpdate(shipmentId, (s) => {
            const nextStatus = autoNextStatus || s.status;
            const nextLogs =
              autoNextStatus && autoNextStatus !== s.status
                ? [
                    {
                      id: `log-gps-${Date.now()}`,
                      timestamp: nowIso,
                      status: autoNextStatus,
                      message: autoLogMsg,
                    },
                    ...(s.logs || []),
                  ]
                : s.logs || [];

            return {
              ...s,
              status: nextStatus,
              progressPercent: buildStatusProgress(nextStatus),
              trackingMode: 'LIVE_GPS',
              currentPosition: { lat, lng },
              logs: nextLogs,
            };
          });

          if (autoNextStatus) {
            setGpsNotice(
              `${target.resi}: status otomatis berubah menjadi ${getStatusLabel(autoNextStatus)}.`
            );
          }
        },
        (err) => {
          setGpsError(
            err.code === err.PERMISSION_DENIED
              ? 'Izin lokasi GPS ditolak browser. Aktifkan izin lokasi untuk status otomatis berbasis GPS.'
              : 'Sinyal GPS belum terbaca. Pastikan GPS perangkat aktif.'
          );
        },
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
      );

      gpsWatchIdRef.current = watchId;
    },
    [applyAutoShipmentUpdate]
  );

  useEffect(() => {
    return () => {
      if (gpsWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      }
    };
  }, []);

  const startEditKm = (s: CourierShipment) => {
    const openEditor = () => {
      verifiedKmEditIdRef.current = s.id;
      const km = getShipmentDistanceKm(s);
      setEditingKmId(s.id);
      setEditKmStart(s.kmStart !== undefined ? String(s.kmStart) : '');
      setEditKmEnd(s.kmEnd !== undefined ? String(s.kmEnd) : '');
      setEditDistanceKm(km !== undefined ? String(km) : '');
    };

    if (onRequestKmPin) {
      onRequestKmPin(`Ubah jarak kilometer pengiriman ${s.resi}`, openEditor);
    } else {
      openEditor();
    }
  };

  const saveEditKm = (shipmentId: string) => {
    const kmStart = parseOptionalNumber(editKmStart);
    const kmEnd = parseOptionalNumber(editKmEnd);
    let distanceKm = parseOptionalNumber(editDistanceKm);

    if (kmStart !== undefined && kmEnd !== undefined && kmEnd >= kmStart) {
      distanceKm = Number((kmEnd - kmStart).toFixed(1));
    }

    const pinAlreadyVerified = verifiedKmEditIdRef.current === shipmentId;
    onUpdateShipment(
      shipmentId,
      (s) => ({
        ...s,
        kmStart,
        kmEnd,
        distanceKm,
        distanceMeters: distanceKm !== undefined ? Math.round(distanceKm * 1000) : undefined,
      }),
      { pinAlreadyVerified }
    );
    verifiedKmEditIdRef.current = null;
    setEditingKmId(null);
  };

  const handleExportCsv = () => {
    const header = [
      'NO RESI',
      'TANGGAL',
      'TRANSPORTER',
      'KENDARAAN',
      'JENIS TUGAS',
      'KETERANGAN TUGAS',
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
        `"${getTaskTypeMeta(s.taskType).label}"`,
        `"${(s.taskNote || '').replace(/"/g, '""')}"`,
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
          <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5 text-xs text-emerald-800 space-y-2">
            <div className="flex items-start gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
            {lastCreatedShipment && (
              <div className="flex flex-wrap items-center gap-1.5 pl-6">
                <button
                  type="button"
                  onClick={() => openSuratJalanForShipment(lastCreatedShipment)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-emerald-950 bg-white border border-emerald-300 rounded-md hover:bg-emerald-100/60 whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Surat Jalan
                </button>
                <button
                  type="button"
                  onClick={() => setRouteReportShipment(lastCreatedShipment)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-blue-900 bg-white border border-blue-300 rounded-md hover:bg-blue-50 whitespace-nowrap"
                >
                  <MapIcon className="w-3.5 h-3.5" />
                  Peta / PDF
                </button>
                <button
                  type="button"
                  onClick={() => setQrLabelShipment(lastCreatedShipment)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-emerald-900 bg-white border border-emerald-300 rounded-md hover:bg-emerald-100/60 whitespace-nowrap"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  QR Resi
                </button>
              </div>
            )}
          </div>
        )}

        {(formError || routeError) && (
          <div className="bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>{formError || routeError}</span>
          </div>
        )}

        {taskType === 'KIRIM_BARANG' && selectedOutboundsForShipment.length === 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              {unlinkedOutbounds.length === 0 ? (
                <>
                  Tugas <strong>Kirim Stok (Surat Jalan)</strong> wajib memakai data barang keluar.
                  Untuk makanan, perlengkapan, atau dokumen tanpa surat jalan, ubah Jenis Tugas ke{' '}
                  <strong>Kirim Non-Stok / Lainnya</strong>.
                </>
              ) : (
                <>
                  Tugas <strong>Kirim Stok (Surat Jalan)</strong> wajib melampirkan minimal 1
                  barang keluar. Klik <strong>Pilih Semua</strong> atau centang surat jalan di
                  bawah, atau ubah ke <strong>Kirim Non-Stok / Lainnya</strong> jika bukan stok.
                </>
              )}
            </span>
          </div>
        )}

        {(selectedOutboundsForShipment.length > 0 || unlinkedOutbounds.length > 0) && (
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-xs text-slate-700 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-slate-800">
                Muatan Surat Jalan
                {taskType !== 'KIRIM_BARANG' ? ' (Opsional)' : ''}:{' '}
                {selectedOutboundsForShipment.length > 0
                  ? `${selectedDocGroups.length} dokumen · ${selectedOutboundsForShipment.length} item terlampir`
                  : 'Belum ada item terlampir'}
              </span>
              {unlinkedOutbounds.length > 0 && (
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleToggleSelectAllOutbounds}
                    className={`px-2 py-0.5 text-[11px] font-medium rounded border transition-colors whitespace-nowrap ${
                      allUnlinkedSelected
                        ? 'text-slate-700 bg-white border-slate-300 hover:bg-slate-100'
                        : 'text-white bg-blue-700 border-blue-700 hover:bg-blue-800'
                    }`}
                  >
                    {allUnlinkedSelected
                      ? 'Lepas Semua'
                      : `Pilih Semua (${unlinkedOutbounds.length})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowOutboundPicker((v) => !v)}
                    className="text-[11px] font-medium text-blue-700 hover:underline whitespace-nowrap"
                  >
                    {showOutboundPicker ? 'Selesai' : 'Rincian'}
                  </button>
                </div>
              )}
            </div>

            {selectedDocGroups.length > 0 && !showOutboundPicker && (
              <div className="space-y-1 max-h-40 overflow-y-auto">
                {selectedDocGroups.map((group) => (
                  <div
                    key={group.referenceNo}
                    className="flex items-center justify-between gap-2 text-[11px] bg-white border border-slate-200 rounded px-2.5 py-1.5"
                  >
                    <span className="min-w-0 truncate">
                      <strong className="font-mono text-slate-900">{group.referenceNo}</strong> ·{' '}
                      <span className="text-slate-700">
                        {group.items.length} SKU ({group.totalQty.toLocaleString('id-ID')} pcs)
                      </span>
                      {group.recipients.length > 0 && (
                        <span className="text-slate-500">
                          {' '}
                          · {group.recipients.join(', ')}
                        </span>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggleDocGroup(group.items)}
                      className="text-slate-400 hover:text-red-600 shrink-0"
                      title={`Lepas dokumen ${group.referenceNo}`}
                      aria-label={`Lepas dokumen ${group.referenceNo}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {showOutboundPicker && outboundDocGroups.length > 0 && (
              <div className="max-h-56 overflow-y-auto space-y-2 pt-2 border-t border-slate-200">
                {outboundDocGroups.map((group) => {
                  const groupAllChecked = group.items.every((it) =>
                    selectedOutboundsForShipment.some((sel) => sel.id === it.id)
                  );
                  const groupSomeChecked = group.items.some((it) =>
                    selectedOutboundsForShipment.some((sel) => sel.id === it.id)
                  );
                  return (
                    <div
                      key={group.referenceNo}
                      className="bg-white border border-slate-200 rounded-md overflow-hidden"
                    >
                      <label className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-slate-100/80 border-b border-slate-200 cursor-pointer text-[11px]">
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={groupAllChecked}
                            ref={(el) => {
                              if (el) el.indeterminate = groupSomeChecked && !groupAllChecked;
                            }}
                            onChange={() => handleToggleDocGroup(group.items)}
                            className="rounded border-slate-300 text-blue-700 focus:ring-blue-600 shrink-0"
                          />
                          <span className="font-mono font-semibold text-slate-900 truncate">
                            {group.referenceNo}
                          </span>
                          {group.recipients.length > 0 && (
                            <span className="text-slate-500 truncate">
                              · {group.recipients.join(', ')}
                            </span>
                          )}
                        </span>
                        <span className="font-mono tabular-nums text-[10px] text-slate-600 whitespace-nowrap shrink-0">
                          {group.items.length} SKU · {group.totalQty.toLocaleString('id-ID')} pcs
                        </span>
                      </label>
                      <div className="divide-y divide-slate-100">
                        {group.items.map((o) => {
                          const checked = selectedOutboundsForShipment.some(
                            (sel) => sel.id === o.id
                          );
                          return (
                            <label
                              key={o.id}
                              className="flex items-start gap-2 px-2.5 py-1.5 hover:bg-slate-50 cursor-pointer text-[11px]"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => {
                                  if (checked) {
                                    setAttachedOutboundIds((prev) =>
                                      prev.filter((id) => id !== o.id)
                                    );
                                    if (draftOutbound?.id === o.id) onClearDraftOutbound();
                                  } else {
                                    setAttachedOutboundIds((prev) => [...prev, o.id]);
                                    setFormError(null);
                                    if (!destText.trim() && o.recipient) {
                                      setDestText(o.recipient);
                                    }
                                  }
                                }}
                                className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                              />
                              <span className="min-w-0 flex-1 flex items-center justify-between gap-2">
                                <span className="font-medium text-slate-800 truncate">
                                  {o.namaBarang}
                                </span>
                                <span className="font-mono tabular-nums text-slate-600 whitespace-nowrap shrink-0">
                                  {o.qty.toLocaleString('id-ID')} pcs
                                </span>
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Jenis Tugas
              </label>
              <select
                value={taskType}
                onChange={(e) => {
                  const nextTask = e.target.value as TransporterTaskType;
                  setTaskType(nextTask);
                  setFormError(null);
                  if (
                    nextTask === 'KIRIM_NON_STOK' ||
                    nextTask === 'ANTAR_ORANG' ||
                    nextTask === 'AMBIL_BARANG'
                  ) {
                    setDestinationStorage('LAINNYA');
                  } else if (destinationStorage === 'LAINNYA') {
                    setDestinationStorage('STORAGE_EVENT');
                  }
                }}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              >
                {TASK_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {taskType === 'ANTAR_ORANG'
                  ? 'Nama Penumpang / Keperluan'
                  : taskType === 'KIRIM_NON_STOK'
                  ? 'Keterangan Barang Non-Stok (Wajib)'
                  : 'Keterangan Tugas (Opsional)'}
              </label>
              <input
                type="text"
                maxLength={240}
                value={taskNote}
                onChange={(e) => {
                  setTaskNote(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder={getTaskTypeMeta(taskType).notePlaceholder}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          {taskType === 'KIRIM_BARANG' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Asal Storage Pengirim
                </label>
                <select
                  value={sourceStorage}
                  onChange={(e) => {
                    const nextSrc = e.target.value as 'STORAGE_TOKO' | 'STORAGE_EVENT';
                    setSourceStorage(nextSrc);
                    if (nextSrc === 'STORAGE_EVENT') {
                      setDestinationStorage('STORAGE_BOOTH');
                      if (!originText.trim()) setOriginText('Storage Event');
                    }
                  }}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  <option value="STORAGE_TOKO">Storage Toko (Gudang Pusat)</option>
                  <option value="STORAGE_EVENT">Storage Event</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Tujuan Storage Penerima
                </label>
                <select
                  value={destinationStorage}
                  onChange={(e) =>
                    setDestinationStorage(e.target.value as ShipmentDestinationType)
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  <option value="STORAGE_EVENT">
                    Storage Event (Menunggu PIC Event)
                  </option>
                  <option value="STORAGE_BOOTH">
                    Storage Booth (Menunggu PIC Booth)
                  </option>
                  <option value="LAINNYA">Tujuan Lainnya</option>
                </select>
              </div>
            </div>
          )}

          {taskType === 'KIRIM_BARANG' && destinationStorage === 'STORAGE_BOOTH' && activeBooths.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Pilih Booth Tujuan Spesifik
              </label>
              <select
                value={targetBoothId}
                onChange={(e) => {
                  const bId = e.target.value;
                  setTargetBoothId(bId);
                  const found = activeBooths.find((b) => b.id === bId);
                  if (found) {
                    setDestText(`${found.name}${found.address ? ` (${found.address})` : ''}`);
                  }
                }}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              >
                <option value="">-- Pilih Booth Tujuan --</option>
                {activeBooths.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Origin & Destination via active map provider (Google Maps or Free OpenStreetMap) */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-medium text-slate-700">Asal</label>
              <div className="flex flex-wrap items-center gap-3">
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
            </div>
            {activeMapProvider === 'google' ? (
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
                  setOriginCoordInput(`${place.lat.toFixed(5)}, ${place.lng.toFixed(5)}`);
                  setFormError(null);
                  setPreviewShipmentId(null);
                  setMapPickMode(null);
                }}
                onError={setFormError}
                hasMapsKey={canUseInteractiveMap}
              />
            ) : (
              <>
                <FreeOsmSearchField
                  placeholder="Ketik alamat asal / tempel koordinat lalu klik Cari..."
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
                    setOriginCoordInput(`${place.lat.toFixed(5)}, ${place.lng.toFixed(5)}`);
                    setFormError(null);
                    setPreviewShipmentId(null);
                    setMapPickMode(null);
                  }}
                  onError={setFormError}
                />
                {originPlace && (
                  <div className="flex items-center justify-end gap-3 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setShowOriginPinInput((v) => !v)}
                      className="text-slate-500 hover:text-slate-800 inline-flex items-center gap-1"
                    >
                      <Link2 className="w-3 h-3" />
                      {showOriginPinInput ? 'Tutup Edit Koordinat' : 'Edit Koordinat'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOriginPlace(null);
                        setOriginCoordInput('');
                      }}
                      className="text-slate-400 hover:text-red-600"
                    >
                      Hapus Pin
                    </button>
                  </div>
                )}
                {showOriginPinInput && (
                  <div className="flex flex-col sm:flex-row gap-1.5 p-2 bg-slate-50 border border-slate-200 rounded-lg">
                    <input
                      type="text"
                      value={originCoordInput}
                      onChange={(e) => setOriginCoordInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleApplyManualPin('origin');
                        }
                      }}
                      placeholder="Contoh: -6.2088, 106.8456 atau link peta"
                      className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => handleApplyManualPin('origin')}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      Pasang Pin
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-medium text-slate-700">Tujuan</label>
              <div className="flex flex-wrap items-center gap-3">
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
                <button
                  type="button"
                  onClick={handleUseCurrentGpsAsDestination}
                  disabled={locatingDest}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:text-emerald-900"
                >
                  <LocateFixed className="w-3 h-3" />
                  {locatingDest ? 'Mencari...' : 'Lokasi Saya'}
                </button>
              </div>
            </div>
            {activeMapProvider === 'google' ? (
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
                  setDestCoordInput(`${place.lat.toFixed(5)}, ${place.lng.toFixed(5)}`);
                  setFormError(null);
                  setPreviewShipmentId(null);
                  setMapPickMode(null);
                }}
                onError={setFormError}
                hasMapsKey={canUseInteractiveMap}
              />
            ) : (
              <>
                <FreeOsmSearchField
                  placeholder="Ketik alamat tujuan / tempel koordinat lalu klik Cari..."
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
                    setDestCoordInput(`${place.lat.toFixed(5)}, ${place.lng.toFixed(5)}`);
                    setFormError(null);
                    setPreviewShipmentId(null);
                    setMapPickMode(null);
                  }}
                  onError={setFormError}
                />
                {destPlace && (
                  <div className="flex items-center justify-end gap-3 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setShowDestPinInput((v) => !v)}
                      className="text-slate-500 hover:text-slate-800 inline-flex items-center gap-1"
                    >
                      <Link2 className="w-3 h-3" />
                      {showDestPinInput ? 'Tutup Edit Koordinat' : 'Edit Koordinat'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDestPlace(null);
                        setDestCoordInput('');
                      }}
                      className="text-slate-400 hover:text-red-600"
                    >
                      Hapus Pin
                    </button>
                  </div>
                )}
                {showDestPinInput && (
                  <div className="flex flex-col sm:flex-row gap-1.5 p-2 bg-slate-50 border border-slate-200 rounded-lg">
                    <input
                      type="text"
                      value={destCoordInput}
                      onChange={(e) => setDestCoordInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleApplyManualPin('destination');
                        }
                      }}
                      placeholder="Contoh: -6.2250, 106.8000 atau link peta"
                      className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => handleApplyManualPin('destination')}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 whitespace-nowrap shrink-0"
                    >
                      Pasang Pin
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Kilometer Perjalanan (Auto-filled from Maps, PIN-locked for manual edits) */}
          <div className="pt-2 border-t border-slate-200 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-medium text-slate-700">Kilometer Perjalanan</span>
                {isComputingRoute && (
                  <span className="text-[11px] text-blue-700 inline-flex items-center gap-1">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Maps...
                  </span>
                )}
                {!isComputingRoute && computedDurationMillis && (
                  <span className="text-[11px] text-slate-500">
                    · Est. {formatDuration(computedDurationMillis)}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                {!formKmUnlocked ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (onRequestKmPin) {
                        onRequestKmPin(
                          'Buka kunci edit Jarak KM pada formulir pengiriman baru',
                          () => setFormKmUnlocked(true)
                        );
                      } else {
                        setFormKmUnlocked(true);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-amber-900 bg-amber-50 border border-amber-300 rounded-md hover:bg-amber-100 transition-colors"
                  >
                    <Lock className="w-3 h-3" />
                    Ubah KM (PIN)
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setFormKmUnlocked(false)}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-300 rounded-md hover:bg-emerald-100 transition-colors"
                  >
                    <Unlock className="w-3 h-3" />
                    Kunci KM
                  </button>
                )}
                {onOpenPinSettings && (
                  <button
                    type="button"
                    onClick={onOpenPinSettings}
                    className="text-[11px] font-medium text-slate-500 hover:text-slate-900 underline"
                  >
                    Atur PIN
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Jarak (km)</label>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  readOnly={!formKmUnlocked}
                  value={distanceKmInput}
                  onChange={(e) => {
                    if (!formKmUnlocked) return;
                    setDistanceKmInput(e.target.value);
                  }}
                  placeholder="Otomatis"
                  className={`w-full px-2.5 py-2 text-xs font-mono tabular-nums font-semibold rounded-lg focus:outline-none ${
                    formKmUnlocked
                      ? 'text-blue-800 bg-white border border-blue-400 focus:border-blue-600'
                      : 'text-slate-700 bg-slate-100 border border-slate-200 cursor-not-allowed'
                  }`}
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">KM Awal (Ops.)</label>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  readOnly={!formKmUnlocked}
                  value={kmStartInput}
                  onChange={(e) => {
                    if (!formKmUnlocked) return;
                    handleFormKmStartChange(e.target.value);
                  }}
                  placeholder="12450"
                  className={`w-full px-2.5 py-2 text-xs font-mono tabular-nums rounded-lg focus:outline-none ${
                    formKmUnlocked
                      ? 'bg-white border border-slate-300 focus:border-blue-600'
                      : 'text-slate-600 bg-slate-100 border border-slate-200 cursor-not-allowed'
                  }`}
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">KM Akhir (Ops.)</label>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  readOnly={!formKmUnlocked}
                  value={kmEndInput}
                  onChange={(e) => {
                    if (!formKmUnlocked) return;
                    handleFormKmEndChange(e.target.value);
                  }}
                  placeholder="12475"
                  className={`w-full px-2.5 py-2 text-xs font-mono tabular-nums rounded-lg focus:outline-none ${
                    formKmUnlocked
                      ? 'bg-white border border-slate-300 focus:border-blue-600'
                      : 'text-slate-600 bg-slate-100 border border-slate-200 cursor-not-allowed'
                  }`}
                />
              </div>
            </div>
            {!formKmUnlocked && (
              <p className="text-[11px] text-slate-500">
                Jarak KM terisi otomatis dari peta dan terkunci. Klik{' '}
                <strong>Ubah KM (PIN)</strong> untuk mengubah manual.
              </p>
            )}
          </div>
        </div>

        <button
          type="submit"
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
        >
          <Truck className="w-4 h-4" />
          Tinjau Pengiriman
        </button>
      </form>

      {/* Right Column: Compact Maps Route Distance Preview + Shipment List */}
      <div className="lg:col-span-7 space-y-5">
        {/* Interactive Route & Pin Map Card (Google Maps or standalone OpenStreetMap with zero API key) */}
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

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {canUseInteractiveMap && !mapPickMode && (
                <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-md border border-slate-200">
                  <button
                    type="button"
                    onClick={() => handleSelectMapProvider('google')}
                    className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                      activeMapProvider === 'google'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Google Maps
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectMapProvider('osm')}
                    className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                      activeMapProvider === 'osm'
                        ? 'bg-emerald-700 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    OpenStreetMap
                  </button>
                </div>
              )}

              {mapPickMode ? (
                <button
                  type="button"
                  onClick={() => setMapPickMode(null)}
                  className="text-[11px] font-medium text-slate-500 hover:text-slate-800"
                >
                  Batal
                </button>
              ) : (
                <>
                  {originPlace && destPlace && distanceKmInput && (
                    <span className="font-mono tabular-nums font-semibold text-blue-700 whitespace-nowrap">
                      {formatKm(Number(distanceKmInput))} km
                      {computedDurationMillis ? ` · ${formatDuration(computedDurationMillis)}` : ''}
                    </span>
                  )}
                  {!originPlace && !destPlace && previewShipment && (
                    <button
                      type="button"
                      onClick={() => setRouteReportShipment(previewShipment)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 transition-colors whitespace-nowrap"
                    >
                      <MapIcon className="w-3 h-3" />
                      Ekspor Peta / PDF
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          {activeMapProvider === 'google' ? (
            <div className={`relative w-full h-[240px] sm:h-[260px] ${mapPickMode ? 'cursor-crosshair' : ''}`}>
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

                {previewShipment?.currentPosition && (
                  <AdvancedMarker
                    position={previewShipment.currentPosition}
                    title={`Posisi GPS Kurir (${previewShipment.resi})`}
                  >
                    <div className="px-2 py-0.5 rounded bg-blue-700 text-white text-[11px] font-semibold shadow border border-white whitespace-nowrap">
                      Kurir (GPS)
                    </div>
                  </AdvancedMarker>
                )}
              </GoogleMap>
            </div>
          ) : (
            <>
              <div className="relative w-full h-[260px] sm:h-[290px]">
                <FreeOsmMap
                  origin={mapPreviewOrigin}
                  destination={mapPreviewDest}
                  courierPosition={previewShipment?.currentPosition || null}
                  pickMode={mapPickMode}
                  canDragPins={!previewShipment || Boolean(originPlace || destPlace)}
                  onPickLocation={(target, lat, lng) => {
                    const coordLabel = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
                    if (target === 'origin') {
                      const label = originText.trim() || `Asal (${coordLabel})`;
                      setOriginPlace({ name: label, address: coordLabel, lat, lng });
                      if (!originText.trim()) setOriginText(label);
                      setOriginCoordInput(coordLabel);
                    } else {
                      const label = destText.trim() || `Tujuan (${coordLabel})`;
                      setDestPlace({ name: label, address: coordLabel, lat, lng });
                      if (!destText.trim()) setDestText(label);
                      setDestCoordInput(coordLabel);
                    }
                    setPreviewShipmentId(null);
                    setFormError(null);
                    setMapPickMode(null);
                  }}
                  onComputingChange={setIsComputingRoute}
                  onDistanceComputed={
                    originPlace && destPlace ? handleDistanceComputed : () => undefined
                  }
                  onRouteError={setRouteError}
                />
              </div>

              {originPlace && destPlace && (
                <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-end text-[11px]">
                  <a
                    href={buildGoogleMapsRouteLink(originPlace, destPlace)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline whitespace-nowrap"
                  >
                    Buka Navigasi Rute
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </>
          )}
        </div>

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
                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      { key: 'ALL', label: 'Semua' },
                      { key: 'DISIAPKAN', label: 'Disiapkan' },
                      { key: 'DALAM_PERJALANAN', label: 'Dikirim' },
                      { key: 'TIBA_TUJUAN', label: 'Menunggu PIC' },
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
                  onClick={() => setQrScannerOpen(true)}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[42px] sm:min-h-[34px] px-4 sm:px-3 py-2 sm:py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap"
                >
                  <QrCode className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                  Scan QR
                </button>

                <button
                  type="button"
                  disabled={filteredShipments.length === 0}
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  CSV
                </button>

                <div className="inline-flex items-center gap-1">
                  <select
                    value={recapRange}
                    onChange={(e) => setRecapRange(e.target.value as RecapRange)}
                    className="px-2 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                    title="Rentang waktu rekap Excel kurir"
                  >
                    <option value="DAILY">Hari Ini</option>
                    <option value="WEEKLY">7 Hari</option>
                    <option value="ALL">Semua</option>
                  </select>
                  <button
                    type="button"
                    disabled={shipments.length === 0}
                    onClick={() => {
                      const n = exportTransporterRecapExcel(shipments, recapRange);
                      if (n === 0) {
                        setFormError('Belum ada data pengiriman pada rentang waktu ini.');
                      } else {
                        setFormError(null);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-300 rounded-lg hover:bg-emerald-100 disabled:opacity-50 transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Rekap Kurir
                  </button>
                </div>
              </div>
            </div>

            {/* KM Recap Strip per Jenis Tugas */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {TASK_TYPE_OPTIONS.map((opt) => {
                const stat = kmByTaskType[opt.value];
                const active = taskFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() =>
                      setTaskFilter((prev) => (prev === opt.value ? 'ALL' : opt.value))
                    }
                    className={`text-left px-3 py-2 rounded-lg border transition-colors ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50/70 text-slate-800 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className={active ? 'text-slate-200 font-medium' : 'text-slate-500 font-medium'}>
                        {opt.label}
                      </span>
                      <span className={`font-mono tabular-nums ${active ? 'text-slate-300' : 'text-slate-400'}`}>
                        {stat.count}x
                      </span>
                    </div>
                    <div className="mt-0.5 text-sm font-semibold font-mono tabular-nums">
                      {formatKm(stat.km)} km
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari resi, transporter, penumpang, keterangan, asal, atau tujuan..."
                  className="w-full min-h-[42px] sm:min-h-[34px] pl-9 sm:pl-8 pr-3 py-2 sm:py-1.5 text-sm sm:text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600"
                />
              </div>
              <select
                value={taskFilter}
                onChange={(e) => setTaskFilter(e.target.value as 'ALL' | TransporterTaskType)}
                className="min-h-[42px] sm:min-h-[34px] px-3 sm:px-2.5 py-2 sm:py-1.5 text-sm sm:text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600 sm:w-44"
              >
                <option value="ALL">Semua Jenis Tugas</option>
                {TASK_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Active Live GPS Geofencing Banner */}
            {activeGpsShipmentId && (() => {
              const tracked = shipments.find((item) => item.id === activeGpsShipmentId);
              if (!tracked) return null;
              return (
                <div className="bg-blue-50 border border-blue-200 rounded-lg px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-semibold text-blue-950 flex items-center gap-1.5">
                      <Navigation className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                      <span>
                        Lacak GPS Otomatis Aktif · <span className="font-mono">{tracked.resi}</span> (
                        {getStatusLabel(tracked.status)})
                      </span>
                    </div>
                    <div className="text-[11px] text-blue-800 font-mono tabular-nums">
                      {gpsMetrics
                        ? `Dari Asal: ${formatDistanceMeters(gpsMetrics.distOriginM)} · Ke Tujuan: ${formatDistanceMeters(gpsMetrics.distDestM)}`
                        : 'Membaca posisi GPS perangkat...'}
                      {' · '}Auto: &gt;150m Asal → Dikirim, ≤150m Tujuan → Tiba
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={stopLiveGpsTracking}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-blue-900 bg-white border border-blue-300 rounded-md hover:bg-blue-100 whitespace-nowrap shrink-0 self-start sm:self-auto"
                  >
                    <Square className="w-3 h-3" />
                    Hentikan GPS
                  </button>
                </div>
              );
            })()}

            {gpsNotice && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2 text-xs text-emerald-900 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>{gpsNotice}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setGpsNotice(null)}
                  className="text-emerald-600 hover:text-emerald-900"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {gpsError && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2 text-xs text-amber-900 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>{gpsError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setGpsError(null)}
                  className="text-amber-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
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
            <>
              <div className="sm:hidden px-3 py-1.5 text-[11px] text-slate-500 bg-slate-50 border-b border-slate-200">
                Geser tabel ke kiri/kanan untuk melihat semua kolom
              </div>
              <div className="overflow-x-auto touch-auto overscroll-auto stock-scroll">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2.5 px-4">Resi / Tanggal</th>
                    <th className="py-2.5 px-4">Transporter</th>
                    <th className="py-2.5 px-4">Rute</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Jarak (KM)</th>
                    <th
                      className="py-2.5 px-4 whitespace-nowrap"
                      title="Status berubah otomatis via Auto GPS / Scan QR. Gunakan Ubah Manual hanya jika ada kendala."
                    >
                      Status (Otomatis)
                    </th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Dokumen / Aksi</th>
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
                          <div className="mt-1">
                            <span
                              className={`inline-flex items-center px-1.5 py-0.5 text-[10px] font-semibold rounded border ${
                                getTaskTypeMeta(s.taskType).badgeClass
                              }`}
                            >
                              {getTaskTypeMeta(s.taskType).label}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4 align-top">
                          <div className="text-slate-800">
                            {s.origin.name} → {s.destination.name}
                          </div>
                          {s.taskNote && (
                            <div className="text-[11px] text-slate-600 mt-0.5">{s.taskNote}</div>
                          )}
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-0.5">
                            {s.itemsSummary.length > 0 && (
                              <span className="text-[11px] text-slate-500">
                                {s.itemsSummary[0].namaBarang} ({s.itemsSummary[0].qty} pcs)
                                {s.itemsSummary.length > 1
                                  ? ` +${s.itemsSummary.length - 1} lainnya`
                                  : ''}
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
                            {hasCoords && s.status !== 'SELESAI' && (
                              <button
                                type="button"
                                onClick={() =>
                                  activeGpsShipmentId === s.id
                                    ? stopLiveGpsTracking()
                                    : startLiveGpsTracking(s.id)
                                }
                                className={`inline-flex items-center gap-1 text-[11px] font-medium whitespace-nowrap ${
                                  activeGpsShipmentId === s.id
                                    ? 'text-red-600 hover:underline'
                                    : 'text-emerald-700 hover:underline'
                                }`}
                              >
                                <Navigation className="w-3 h-3" />
                                {activeGpsShipmentId === s.id ? 'Stop GPS' : 'Auto GPS'}
                              </button>
                            )}
                            {s.logs && s.logs.length > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedLogId((prev) => (prev === s.id ? null : s.id))
                                }
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-900 whitespace-nowrap"
                              >
                                <Clock className="w-3 h-3" />
                                Log ({s.logs.length})
                              </button>
                            )}
                          </div>
                          {expandedLogId === s.id && s.logs && s.logs.length > 0 && (
                            <div className="mt-2 p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                              {s.logs.map((log) => (
                                <div
                                  key={log.id}
                                  className="flex items-start justify-between gap-2 text-[11px]"
                                >
                                  <span className="text-slate-700">{log.message}</span>
                                  <span className="font-mono tabular-nums text-slate-400 whitespace-nowrap shrink-0">
                                    {new Date(log.timestamp).toLocaleTimeString('id-ID', {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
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
                                  onClick={() => {
                                    verifiedKmEditIdRef.current = null;
                                    setEditingKmId(null);
                                  }}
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
                              title="Klik untuk ubah kilometer perjalanan (memerlukan verifikasi PIN)"
                              className="group inline-flex flex-col items-end text-right hover:text-blue-700 transition-colors"
                            >
                              <span className="inline-flex items-center gap-1 font-mono tabular-nums font-semibold text-slate-900 group-hover:text-blue-700">
                                {km !== undefined ? `${formatKm(km)} km` : 'Isi KM'}
                                <Lock className="w-3 h-3 text-amber-600 group-hover:text-blue-700" />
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
                          <div className={`text-xs font-semibold ${currentStatus.colorClass}`}>
                            {currentStatus.label}
                          </div>
                          {s.status === 'SELESAI' && s.eventReceipt ? (
                            <div className="text-[11px] text-emerald-700 mt-0.5">
                              Diterima: {s.eventReceipt.receivedByName} (+
                              {s.eventReceipt.totalReceivedQty} pcs)
                            </div>
                          ) : s.status === 'TIBA_TUJUAN' && !canConfirmEventReceipt ? (
                            <div className="text-[11px] text-amber-700 mt-0.5">
                              Menunggu PIC Storage Event
                            </div>
                          ) : (
                            <div className="text-[10px] text-slate-400 mt-0.5 font-mono">
                              {s.status === 'SELESAI'
                                ? 'Tuntas diterima'
                                : activeGpsShipmentId === s.id
                                ? 'Auto GPS aktif'
                                : s.taskType === 'ANTAR_ORANG'
                                ? 'Tugas: Antar Orang'
                                : s.taskType === 'AMBIL_BARANG'
                                ? 'Tugas: Ambil Barang'
                                : s.taskType === 'KIRIM_NON_STOK'
                                ? 'Tugas: Non-Stok / Lainnya'
                                : s.destinationStorage === 'STORAGE_BOOTH'
                                ? `${s.sourceStorage === 'STORAGE_EVENT' ? 'Event → ' : 'Toko → '}${
                                    (s.targetBoothId &&
                                      booths.find((b) => b.id === s.targetBoothId)?.name) ||
                                    s.targetBoothName ||
                                    'Booth'
                                  }`
                                : s.destinationStorage === 'LAINNYA'
                                ? 'Tujuan Lainnya'
                                : 'Tujuan: Storage Event'}
                            </div>
                          )}

                          {/* Automatic by default; deliberate manual override only when GPS/QR has an issue */}
                          <div className="mt-1.5 flex flex-wrap items-center gap-1">
                            {s.status !== 'SELESAI' && (
                              <button
                                type="button"
                                onClick={() => openManualStatusModal(s)}
                                title="Ubah status manual jika terjadi kendala GPS atau QR (memerlukan PIN)"
                                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-slate-600 bg-white border border-slate-300 rounded hover:border-amber-400 hover:bg-amber-50 hover:text-amber-900 transition-colors"
                              >
                                <Lock className="w-2.5 h-2.5 text-amber-600" />
                                Ubah Manual (PIN)
                              </button>
                            )}
                            {canConfirmEventReceipt &&
                              onConfirmEventReceipt &&
                              s.status !== 'SELESAI' &&
                              s.destinationStorage === 'STORAGE_EVENT' && (
                                <button
                                  type="button"
                                  onClick={() => setReceiptTargetShipment(s)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-white bg-emerald-700 rounded hover:bg-emerald-800"
                                >
                                  <PackageCheck className="w-3 h-3" />
                                  Terima PIC
                                </button>
                              )}
                            {canConfirmBoothReceipt &&
                              onConfirmBoothReceipt &&
                              s.status !== 'SELESAI' &&
                              s.destinationStorage === 'STORAGE_BOOTH' && (
                                <button
                                  type="button"
                                  onClick={() => setReceiptTargetShipment(s)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-white bg-emerald-700 rounded hover:bg-emerald-800"
                                >
                                  <PackageCheck className="w-3 h-3" />
                                  Terima Booth
                                </button>
                              )}
                          </div>
                        </td>
                        <td className="py-3 px-3 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <a
                              href={buildShipmentWhatsAppUrl(s, eventName)}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={`Bagikan bukti perjalanan ${s.resi} ke WhatsApp`}
                              aria-label={`Bagikan ke WhatsApp ${s.resi}`}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100 hover:text-emerald-900 transition-colors"
                            >
                              <MessageCircle className="w-3 h-3" />
                              WA
                            </a>
                            <button
                              type="button"
                              onClick={() => setRouteReportShipment(s)}
                              title={`Cetak / Simpan PDF & Gambar Peta Rute ${s.resi}`}
                              aria-label={`Peta dan PDF Rute ${s.resi}`}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 bg-blue-50/70 border border-blue-200 rounded hover:bg-blue-100 hover:text-blue-900 transition-colors"
                            >
                              <MapIcon className="w-3 h-3" />
                              Peta / PDF
                            </button>
                            <button
                              type="button"
                              onClick={() => openSuratJalanForShipment(s, 'SURAT_JALAN')}
                              title={`Buka & cetak Surat Jalan ${s.resi}`}
                              aria-label={`Surat Jalan ${s.resi}`}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-100 hover:text-slate-900 transition-colors"
                            >
                              <FileText className="w-3 h-3" />
                              SJ
                            </button>
                            <button
                              type="button"
                              onClick={() => openSuratJalanForShipment(s, 'BERITA_ACARA')}
                              title={`Buka Berita Acara ${s.resi} untuk tanda tangan digital di layar HP atau cetak PDF`}
                              aria-label={`Berita Acara ${s.resi}`}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-indigo-800 bg-indigo-50 border border-indigo-200 rounded hover:bg-indigo-100 hover:text-indigo-900 transition-colors"
                            >
                              <FileText className="w-3 h-3" />
                              BA
                            </button>
                            <button
                              type="button"
                              onClick={() => setPodPhotoShipment(s)}
                              title={
                                s.podPhotoDataUrl
                                  ? `Lihat / ganti foto bukti serah terima ${s.resi}`
                                  : `Unggah foto bukti serah terima ${s.resi}`
                              }
                              aria-label={`Foto bukti serah terima ${s.resi}`}
                              className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border transition-colors ${
                                s.podPhotoDataUrl
                                  ? 'text-emerald-800 bg-emerald-50 border-emerald-300 hover:bg-emerald-100'
                                  : 'text-slate-700 bg-white border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              <Camera className="w-3 h-3" />
                              {s.podPhotoDataUrl ? 'Foto ✓' : 'Foto'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setQrLabelShipment(s)}
                              title={`Tampilkan QR Code ${s.resi}`}
                              aria-label={`QR Code ${s.resi}`}
                              className="text-slate-500 hover:text-blue-700 p-1 transition-colors"
                            >
                              <QrCode className="w-3.5 h-3.5" />
                            </button>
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
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            </>
          )}
        </div>
      </div>

      {/* QR Code Scanner Modal */}
      <ShipmentQrScannerModal
        isOpen={qrScannerOpen}
        shipments={shipments}
        canConfirmEventReceipt={canConfirmEventReceipt}
        canConfirmBoothReceipt={canConfirmBoothReceipt}
        onClose={() => setQrScannerOpen(false)}
        onAutoAdvanceStatus={handleAutoAdvanceStatus}
        onOpenConfirmEventReceipt={
          (canConfirmEventReceipt && onConfirmEventReceipt) ||
          (canConfirmBoothReceipt && onConfirmBoothReceipt)
            ? (sh) => setReceiptTargetShipment(sh)
            : undefined
        }
        onOpenSuratJalan={openSuratJalanForShipment}
        onPreviewRoute={
          hasMapsKey
            ? (shipmentId) => {
                setOriginPlace(null);
                setDestPlace(null);
                setPreviewShipmentId(shipmentId);
              }
            : undefined
        }
      />

      {/* QR Code Resi Label Modal */}
      <ShipmentQrLabelModal
        shipment={qrLabelShipment}
        onClose={() => setQrLabelShipment(null)}
      />

      {/* Surat Jalan Preview & Print Modal */}
      <SuratJalanModal data={suratJalanDoc} onClose={() => setSuratJalanDoc(null)} />

      {/* Google Maps Journey Route PDF & Image Export Modal */}
      <RouteReportModal
        shipment={routeReportShipment}
        eventName={eventName}
        hasMapsKey={hasMapsKey}
        onClose={() => setRouteReportShipment(null)}
      />

      {/* Proof of Delivery (POD) Photo Modal */}
      <PodPhotoModal
        shipment={podPhotoShipment}
        defaultActorName={defaultPicName}
        onSave={async (sh, pod) => {
          if (onSavePodPhoto) {
            await onSavePodPhoto(sh, pod);
          } else {
            onUpdateShipment(sh.id, (prev) => ({
              ...prev,
              podPhotoDataUrl: pod.dataUrl || undefined,
              podPhotoCaption: pod.dataUrl ? pod.caption : undefined,
              podPhotoTakenAt: pod.dataUrl ? pod.takenAt : undefined,
              podPhotoTakenBy: pod.dataUrl ? pod.takenBy : undefined,
            }));
          }
          setSuccessMsg(
            pod.dataUrl
              ? `Foto bukti serah terima ${sh.resi} berhasil disimpan.`
              : `Foto bukti serah terima ${sh.resi} dihapus.`
          );
        }}
        onClose={() => setPodPhotoShipment(null)}
      />

      {/* PIC Storage Event / Booth Physical Receipt Verification Modal */}
      <StorageEventReceiptModal
        shipment={receiptTargetShipment}
        catalogItems={catalogItems}
        defaultPicName={defaultPicName}
        onConfirm={(sh, payload) => {
          if (sh.destinationStorage === 'STORAGE_BOOTH' && onConfirmBoothReceipt) {
            const resolvedBoothId = sh.targetBoothId || activeBooths[0]?.id || booths[0]?.id || '';
            onConfirmBoothReceipt(sh, resolvedBoothId, payload);
            setSuccessMsg(
              `Penerimaan Booth ${sh.resi} dikonfirmasi oleh ${payload.receivedByName} — stok Booth bertambah.`
            );
          } else {
            onConfirmEventReceipt?.(sh, payload);
            setSuccessMsg(
              `Penerimaan ${sh.resi} dikonfirmasi oleh ${payload.receivedByName} — status kini Selesai dan stok Storage Event bertambah.`
            );
          }
          setReceiptTargetShipment(null);
        }}
        onClose={() => setReceiptTargetShipment(null)}
      />

      <InputReviewModal review={reviewPayload} onClose={() => setReviewPayload(null)} />

      {/* Manual Status Override Modal (only for GPS/QR issues) */}
      {manualStatusTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Ubah Status Pengiriman Manual"
        >
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Ubah Status Manual (Kendala)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 font-mono">
                  {manualStatusTarget.resi} · Saat ini: {getStatusLabel(manualStatusTarget.status)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManualStatusTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-800 rounded"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="px-3 py-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900 leading-relaxed">
                PIN telah diverifikasi. Status utama tetap berjalan otomatis lewat{' '}
                <strong>Auto GPS</strong> atau <strong>Scan QR</strong> — gunakan opsi ini hanya
                jika terjadi kendala di lapangan. Perubahan akan tercatat di riwayat log pengiriman.
              </div>

              <div className="space-y-1.5">
                <label className="block font-semibold text-slate-700">Pilih Status Baru</label>
                <div className="grid grid-cols-1 gap-1.5">
                  {(
                    [
                      {
                        value: 'DISIAPKAN',
                        label: 'Disiapkan',
                        desc: 'Barang masih di titik asal / belum berangkat',
                      },
                      {
                        value: 'DALAM_PERJALANAN',
                        label: 'Dalam Perjalanan',
                        desc: 'Kurir sedang menuju lokasi tujuan',
                      },
                      {
                        value: 'TIBA_TUJUAN',
                        label: 'Menunggu Diterima PIC',
                        desc: 'Barang sudah tiba, menunggu konfirmasi fisik PIC',
                      },
                    ] as Array<{ value: ShipmentStatus; label: string; desc: string }>
                  ).map((opt) => {
                    const isCurrent = manualStatusTarget.status === opt.value;
                    const isSelected = manualStatusValue === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        disabled={isCurrent}
                        onClick={() => {
                          setManualStatusValue(opt.value);
                          setManualStatusError(null);
                        }}
                        className={`text-left px-3 py-2 rounded-lg border transition-colors ${
                          isCurrent
                            ? 'bg-slate-50 border-slate-200 text-slate-400 cursor-not-allowed'
                            : isSelected
                            ? 'bg-blue-50 border-blue-600 text-blue-950'
                            : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
                        }`}
                      >
                        <div className="font-semibold flex items-center justify-between">
                          <span>{opt.label}</span>
                          {isCurrent && (
                            <span className="text-[10px] font-normal text-slate-400">
                              Status saat ini
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] opacity-80 mt-0.5">{opt.desc}</div>
                      </button>
                    );
                  })}
                </div>
                <p className="text-[10px] text-slate-500">
                  Status <strong>Selesai</strong> tetap dikunci dan hanya bisa diaktifkan oleh PIC
                  tujuan saat penerimaan fisik barang.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block font-semibold text-slate-700">
                  Alasan Kendala <span className="text-red-600">*</span>
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    'Sinyal GPS / Internet bermasalah',
                    'QR Code rusak / tidak terbaca',
                    'Salah status sebelumnya',
                    'Perangkat kurir terkendala',
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setManualStatusReason(preset);
                        setManualStatusError(null);
                      }}
                      className={`px-2 py-1 text-[11px] rounded-md border transition-colors ${
                        manualStatusReason === preset
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={manualStatusReason}
                  onChange={(e) => {
                    setManualStatusReason(e.target.value);
                    setManualStatusError(null);
                  }}
                  placeholder="Atau tulis alasan kendala secara singkat..."
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              {manualStatusError && (
                <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-[11px] text-red-700">
                  {manualStatusError}
                </div>
              )}
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setManualStatusTarget(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmManualStatusOverride}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
              >
                Konfirmasi Ubah Status
              </button>
            </div>
          </div>
        </div>
      )}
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
