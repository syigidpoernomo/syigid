import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { CheckCircle2, Loader2, Search } from 'lucide-react';
import type { PlacePoint } from '../types/stock';

const DEFAULT_CENTER: [number, number] = [-6.2088, 106.8456];

function createBadgeIcon(label: string, bgColor: string): L.DivIcon {
  const safeLabel = label.replace(/[<>&"']/g, '');
  return L.divIcon({
    className: 'osm-custom-badge-marker',
    html: `<div style="display:inline-flex;align-items:center;justify-content:center;padding:2px 8px;border-radius:6px;background:${bgColor};color:#ffffff;font-size:11px;font-weight:600;line-height:1.35;white-space:nowrap;border:1.5px solid #ffffff;box-shadow:0 2px 6px rgba(15,23,42,0.32);transform:translate(-50%,-100%);">${safeLabel}</div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

function tryParseLatLng(raw: string): { lat: number; lng: number } | null {
  const input = raw.trim();
  if (!input) return null;
  const patterns: RegExp[] = [
    /^(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/,
    /@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/,
    /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/,
    /[?&](?:q|ll|query|center|destination|origin)=(-?\d{1,2}\.\d+)(?:%2C|,|\s+)(-?\d{1,3}\.\d+)/i,
  ];
  for (const re of patterns) {
    const match = input.match(re);
    if (!match) continue;
    const lat = Number(match[1]);
    const lng = Number(match[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      return { lat, lng };
    }
  }
  return null;
}

interface FreeOsmSearchFieldProps {
  placeholder: string;
  textValue: string;
  onTextChange: (value: string) => void;
  selectedPlace: PlacePoint | null;
  onSelect: (place: PlacePoint) => void;
  onError: (msg: string | null) => void;
}

export const FreeOsmSearchField: React.FC<FreeOsmSearchFieldProps> = ({
  placeholder,
  textValue,
  onTextChange,
  selectedPlace,
  onSelect,
  onError,
}) => {
  const [results, setResults] = useState<PlacePoint[]>([]);
  const [searching, setSearching] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const handleSearch = async () => {
    const query = textValue.trim();
    if (!query) return;

    // Allow pasting coordinates or a Google Maps URL directly into the search input
    const parsedCoords = tryParseLatLng(query);
    if (parsedCoords) {
      const coordLabel = `${parsedCoords.lat.toFixed(5)}, ${parsedCoords.lng.toFixed(5)}`;
      onSelect({
        name: `Pin (${coordLabel})`,
        address: coordLabel,
        lat: parsedCoords.lat,
        lng: parsedCoords.lng,
      });
      setResults([]);
      setDropdownOpen(false);
      onError(null);
      return;
    }

    setSearching(true);
    onError(null);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(
        query
      )}&countrycodes=id&limit=5&accept-language=id`;
      const res = await fetch(url, {
        headers: {
          Accept: 'application/json',
        },
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as Array<{
        place_id?: number;
        display_name?: string;
        name?: string;
        lat: string;
        lon: string;
      }>;

      const mapped: PlacePoint[] = [];
      for (const item of data || []) {
        const lat = Number(item.lat);
        const lng = Number(item.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        const shortName =
          item.name?.trim() ||
          item.display_name?.split(',')[0]?.trim() ||
          query;
        mapped.push({
          placeId: item.place_id ? `osm-${item.place_id}` : undefined,
          name: shortName,
          address: item.display_name || shortName,
          lat,
          lng,
        });
      }

      if (mapped.length === 0) {
        setResults([]);
        setDropdownOpen(false);
        onError(
          'Alamat tidak ditemukan di OpenStreetMap. Coba kata kunci lain atau klik tombol "Pilih di Peta".'
        );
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
    } catch {
      setResults([]);
      setDropdownOpen(false);
      onError(
        'Pencarian OpenStreetMap sedang sibuk. Anda tetap bisa klik langsung di peta untuk menentukan pin.'
      );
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
            if (e.key === 'Enter') {
              e.preventDefault();
              void handleSearch();
            }
          }}
          placeholder={placeholder}
          className="flex-1 min-w-0 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
        />
        <button
          type="button"
          disabled={searching || !textValue.trim()}
          onClick={() => void handleSearch()}
          className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 disabled:opacity-50 transition-colors shrink-0"
          title="Cari alamat gratis via OpenStreetMap"
        >
          {searching ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Search className="w-3.5 h-3.5" />
          )}
          Cari
        </button>
      </div>

      {dropdownOpen && results.length > 0 && (
        <div className="absolute z-[1200] left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg divide-y divide-slate-100 max-h-56 overflow-y-auto">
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
            Pin OSM: {selectedPlace.name} ({selectedPlace.lat.toFixed(4)},{' '}
            {selectedPlace.lng.toFixed(4)})
          </span>
        </div>
      )}
    </div>
  );
};

interface FreeOsmMapProps {
  origin: PlacePoint | null;
  destination: PlacePoint | null;
  courierPosition?: { lat: number; lng: number } | null;
  pickMode: 'origin' | 'destination' | null;
  canDragPins?: boolean;
  onPickLocation: (target: 'origin' | 'destination', lat: number, lng: number) => void;
  onComputingChange: (computing: boolean) => void;
  onDistanceComputed: (distanceMeters: number, durationMillis: number) => void;
  onRouteError: (msg: string | null) => void;
}

export const FreeOsmMap: React.FC<FreeOsmMapProps> = ({
  origin,
  destination,
  courierPosition,
  pickMode,
  canDragPins = true,
  onPickLocation,
  onComputingChange,
  onDistanceComputed,
  onRouteError,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const originMarkerRef = useRef<L.Marker | null>(null);
  const destMarkerRef = useRef<L.Marker | null>(null);
  const courierMarkerRef = useRef<L.Marker | null>(null);
  const routeLineRef = useRef<L.Polyline | null>(null);
  const lastRouteKeyRef = useRef<string | null>(null);

  const pickModeRef = useRef(pickMode);
  pickModeRef.current = pickMode;

  const onPickRef = useRef(onPickLocation);
  onPickRef.current = onPickLocation;

  const onComputingRef = useRef(onComputingChange);
  onComputingRef.current = onComputingChange;

  const onDistanceRef = useRef(onDistanceComputed);
  onDistanceRef.current = onDistanceComputed;

  const onErrorRef = useRef(onRouteError);
  onErrorRef.current = onRouteError;

  // Initialize Leaflet map once
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: DEFAULT_CENTER,
      zoom: 11,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (!pickModeRef.current) return;
      onPickRef.current(pickModeRef.current, e.latlng.lat, e.latlng.lng);
    });

    mapRef.current = map;

    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 120);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => map.invalidateSize());
      observer.observe(el);
    }

    return () => {
      window.clearTimeout(resizeTimer);
      observer?.disconnect();
      map.remove();
      mapRef.current = null;
      originMarkerRef.current = null;
      destMarkerRef.current = null;
      courierMarkerRef.current = null;
      routeLineRef.current = null;
    };
  }, []);

  // Update crosshair cursor when in pick mode
  useEffect(() => {
    const container = mapRef.current?.getContainer();
    if (!container) return;
    container.style.cursor = pickMode ? 'crosshair' : '';
  }, [pickMode]);

  // Sync Origin marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!origin) {
      originMarkerRef.current?.remove();
      originMarkerRef.current = null;
      return;
    }

    const pos: [number, number] = [origin.lat, origin.lng];
    if (!originMarkerRef.current) {
      const marker = L.marker(pos, {
        icon: createBadgeIcon('Asal', '#0f172a'),
        draggable: canDragPins,
        title: `Asal: ${origin.name}`,
      }).addTo(map);
      marker.on('dragend', () => {
        const ll = marker.getLatLng();
        onPickRef.current('origin', ll.lat, ll.lng);
      });
      originMarkerRef.current = marker;
    } else {
      originMarkerRef.current.setLatLng(pos);
      originMarkerRef.current.options.title = `Asal: ${origin.name}`;
      if (canDragPins) {
        originMarkerRef.current.dragging?.enable();
      } else {
        originMarkerRef.current.dragging?.disable();
      }
    }
  }, [origin, canDragPins]);

  // Sync Destination marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!destination) {
      destMarkerRef.current?.remove();
      destMarkerRef.current = null;
      return;
    }

    const pos: [number, number] = [destination.lat, destination.lng];
    if (!destMarkerRef.current) {
      const marker = L.marker(pos, {
        icon: createBadgeIcon('Tujuan', '#047857'),
        draggable: canDragPins,
        title: `Tujuan: ${destination.name}`,
      }).addTo(map);
      marker.on('dragend', () => {
        const ll = marker.getLatLng();
        onPickRef.current('destination', ll.lat, ll.lng);
      });
      destMarkerRef.current = marker;
    } else {
      destMarkerRef.current.setLatLng(pos);
      destMarkerRef.current.options.title = `Tujuan: ${destination.name}`;
      if (canDragPins) {
        destMarkerRef.current.dragging?.enable();
      } else {
        destMarkerRef.current.dragging?.disable();
      }
    }
  }, [destination, canDragPins]);

  // Sync Courier GPS marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!courierPosition) {
      courierMarkerRef.current?.remove();
      courierMarkerRef.current = null;
      return;
    }

    const pos: [number, number] = [courierPosition.lat, courierPosition.lng];
    if (!courierMarkerRef.current) {
      courierMarkerRef.current = L.marker(pos, {
        icon: createBadgeIcon('Kurir (GPS)', '#1d4ed8'),
        draggable: false,
      }).addTo(map);
    } else {
      courierMarkerRef.current.setLatLng(pos);
    }
  }, [courierPosition]);

  // Adjust map bounds & fetch driving route from OSRM
  const originLat = origin?.lat ?? null;
  const originLng = origin?.lng ?? null;
  const destLat = destination?.lat ?? null;
  const destLng = destination?.lng ?? null;
  const routeKey =
    originLat !== null && originLng !== null && destLat !== null && destLng !== null
      ? `${originLat.toFixed(5)},${originLng.toFixed(5)}|${destLat.toFixed(5)},${destLng.toFixed(5)}`
      : '';

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!routeKey || originLat === null || originLng === null || destLat === null || destLng === null) {
      routeLineRef.current?.remove();
      routeLineRef.current = null;
      lastRouteKeyRef.current = null;

      if (originLat !== null && originLng !== null) {
        map.setView([originLat, originLng], Math.max(map.getZoom(), 13), { animate: true });
      } else if (destLat !== null && destLng !== null) {
        map.setView([destLat, destLng], Math.max(map.getZoom(), 13), { animate: true });
      }
      return;
    }

    if (lastRouteKeyRef.current === routeKey) return;
    lastRouteKeyRef.current = routeKey;

    const controller = new AbortController();

    const computeOsrmRoute = async () => {
      onComputingRef.current(true);
      onErrorRef.current(null);
      try {
        const url = `https://router.project-osrm.org/route/v1/driving/${originLng},${originLat};${destLng},${destLat}?overview=full&geometries=geojson`;
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as {
          routes?: Array<{
            distance: number;
            duration: number;
            geometry?: { coordinates?: Array<[number, number]> };
          }>;
        };

        const route = json.routes?.[0];
        if (!route) throw new Error('Rute tidak ditemukan');

        const coords: [number, number][] = (route.geometry?.coordinates || []).map(
          ([lng, lat]) => [lat, lng]
        );

        routeLineRef.current?.remove();
        if (coords.length > 1) {
          routeLineRef.current = L.polyline(coords, {
            color: '#1d4ed8',
            weight: 4,
            opacity: 0.85,
          }).addTo(map);
          map.fitBounds(routeLineRef.current.getBounds(), { padding: [36, 36] });
        } else {
          map.fitBounds(
            L.latLngBounds([originLat, originLng], [destLat, destLng]),
            { padding: [36, 36] }
          );
        }

        const distanceMeters = Math.round(route.distance || 0);
        const durationMillis = Math.round((route.duration || 0) * 1000);
        onDistanceRef.current(distanceMeters, durationMillis);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        routeLineRef.current?.remove();
        routeLineRef.current = L.polyline(
          [
            [originLat, originLng],
            [destLat, destLng],
          ],
          {
            color: '#64748b',
            weight: 3,
            dashArray: '6, 6',
            opacity: 0.8,
          }
        ).addTo(map);
        map.fitBounds(
          L.latLngBounds([originLat, originLng], [destLat, destLng]),
          { padding: [36, 36] }
        );
        onErrorRef.current(
          'Server rute jalan gratis sedang sibuk. Pin tetap tersimpan dan jarak KM bisa diisi manual.'
        );
      } finally {
        if (!controller.signal.aborted) {
          onComputingRef.current(false);
        }
      }
    };

    void computeOsrmRoute();

    return () => {
      controller.abort();
    };
  }, [routeKey, originLat, originLng, destLat, destLng]);

  return <div ref={containerRef} className="w-full h-full z-0" />;
};
