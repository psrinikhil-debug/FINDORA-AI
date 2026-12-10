import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Compass,
  Crosshair,
  FileSearch,
  Filter,
  Loader2,
  MapPin,
  Navigation,
  Search,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  ITEM_CATEGORIES,
  formatTimestamp,
  type FoundReport,
  type LostReport,
  type MatchRecord,
} from '../types/findora.ts';
import { ProtectedImage } from './ProtectedImage.tsx';

export type MapPinKind = 'lost' | 'found' | 'match' | 'recovered';

interface MapItemRecord {
  id: string;
  reportCode: string;
  itemName: string;
  category: string;
  locationName: string;
  latitude?: number | null;
  longitude?: number | null;
  incidentAt: string;
  status: string;
  photoUrl?: string;
  description: string;
  primaryColor?: string;
  isDemo: boolean;
  sourceType: 'lost' | 'found';
  pinKind: MapPinKind;
  relatedMatchId?: string;
}

interface IndianLocationOption {
  id: string;
  name: string;
  region: string;
  latitude: number;
  longitude: number;
  zoom: number;
  kind: 'city' | 'locality';
  source: 'curated' | 'osm';
}

interface DetectiveMapViewProps {
  lostReports: LostReport[];
  foundReports: FoundReport[];
  matches: MatchRecord[];
  compact?: boolean;
  onOpenDossier: (target: { reportId: string; sourceType: 'lost' | 'found'; matchId?: string }) => void;
}

const PIN_COLORS: Record<MapPinKind, { fill: string; ring: string; glow: string; label: string }> = {
  lost: {
    fill: '#EF233C',
    ring: 'rgba(239,35,60,0.35)',
    glow: 'rgba(239,35,60,0.75)',
    label: 'Lost Item',
  },
  found: {
    fill: '#06B6D4',
    ring: 'rgba(6,182,212,0.35)',
    glow: 'rgba(6,182,212,0.75)',
    label: 'Found Item',
  },
  match: {
    fill: '#FACC15',
    ring: 'rgba(250,204,21,0.38)',
    glow: 'rgba(250,204,21,0.78)',
    label: 'Potential Match',
  },
  recovered: {
    fill: '#22C55E',
    ring: 'rgba(34,197,94,0.35)',
    glow: 'rgba(34,197,94,0.75)',
    label: 'Recovered Item',
  },
};

// Default center: Hyderabad, Telangana, India; zoom 5 frames India clearly
const HYDERABAD_CENTER: [number, number] = [17.3850, 78.4867];
const DEFAULT_INDIA_ZOOM = 5;
const WORLD_NO_REPEAT_BOUNDS: L.LatLngBoundsExpression = [
  [-85, -180],
  [85, 180],
];

const CURATED_INDIAN_LOCATIONS: IndianLocationOption[] = [
  // Hyderabad & Telangana localities
  { id: 'in-hyd', name: 'Hyderabad', region: 'Telangana, India', latitude: 17.3850, longitude: 78.4867, zoom: 12, kind: 'city', source: 'curated' },
  { id: 'in-hyd-hitec', name: 'HITEC City', region: 'Hyderabad, Telangana', latitude: 17.4435, longitude: 78.3772, zoom: 14, kind: 'locality', source: 'curated' },
  { id: 'in-hyd-gachi', name: 'Gachibowli', region: 'Hyderabad, Telangana', latitude: 17.4401, longitude: 78.3489, zoom: 14, kind: 'locality', source: 'curated' },
  { id: 'in-hyd-madhapur', name: 'Madhapur', region: 'Hyderabad, Telangana', latitude: 17.4483, longitude: 78.3915, zoom: 14, kind: 'locality', source: 'curated' },
  { id: 'in-hyd-banjara', name: 'Banjara Hills', region: 'Hyderabad, Telangana', latitude: 17.4156, longitude: 78.4347, zoom: 14, kind: 'locality', source: 'curated' },
  { id: 'in-hyd-jubilee', name: 'Jubilee Hills', region: 'Hyderabad, Telangana', latitude: 17.4326, longitude: 78.4071, zoom: 14, kind: 'locality', source: 'curated' },
  { id: 'in-hyd-sec', name: 'Secunderabad', region: 'Telangana, India', latitude: 17.4399, longitude: 78.4983, zoom: 13, kind: 'locality', source: 'curated' },
  { id: 'in-hyd-kondapur', name: 'Kondapur', region: 'Hyderabad, Telangana', latitude: 17.4600, longitude: 78.3649, zoom: 14, kind: 'locality', source: 'curated' },
  { id: 'in-hyd-kukatpally', name: 'Kukatpally', region: 'Hyderabad, Telangana', latitude: 17.4948, longitude: 78.3996, zoom: 14, kind: 'locality', source: 'curated' },
  { id: 'in-hyd-begumpet', name: 'Begumpet', region: 'Hyderabad, Telangana', latitude: 17.4447, longitude: 78.4664, zoom: 14, kind: 'locality', source: 'curated' },
  { id: 'in-hyd-ameerpet', name: 'Ameerpet', region: 'Hyderabad, Telangana', latitude: 17.4375, longitude: 78.4483, zoom: 14, kind: 'locality', source: 'curated' },
  { id: 'in-hyd-charminar', name: 'Charminar', region: 'Old City, Hyderabad', latitude: 17.3616, longitude: 78.4747, zoom: 15, kind: 'locality', source: 'curated' },
  { id: 'in-hyd-ou', name: 'Osmania University', region: 'Tarnaka, Hyderabad', latitude: 17.4135, longitude: 78.5287, zoom: 15, kind: 'locality', source: 'curated' },
  { id: 'in-hyd-iiit', name: 'IIIT Hyderabad', region: 'Gachibowli, Hyderabad', latitude: 17.4455, longitude: 78.3489, zoom: 15, kind: 'locality', source: 'curated' },
  { id: 'in-hyd-shamshabad', name: 'Shamshabad (RGIA Airport)', region: 'Hyderabad, Telangana', latitude: 17.2403, longitude: 78.4294, zoom: 13, kind: 'locality', source: 'curated' },
  { id: 'in-hyd-uppal', name: 'Uppal', region: 'Hyderabad, Telangana', latitude: 17.4058, longitude: 78.5591, zoom: 14, kind: 'locality', source: 'curated' },
  { id: 'in-hyd-miyapur', name: 'Miyapur', region: 'Hyderabad, Telangana', latitude: 17.4968, longitude: 78.3614, zoom: 14, kind: 'locality', source: 'curated' },
  { id: 'in-ts-warangal', name: 'Warangal', region: 'Telangana, India', latitude: 17.9689, longitude: 79.5941, zoom: 12, kind: 'city', source: 'curated' },
  { id: 'in-ap-vizag', name: 'Visakhapatnam', region: 'Andhra Pradesh, India', latitude: 17.6868, longitude: 83.2185, zoom: 12, kind: 'city', source: 'curated' },
  { id: 'in-ap-vijayawada', name: 'Vijayawada', region: 'Andhra Pradesh, India', latitude: 16.5062, longitude: 80.6480, zoom: 12, kind: 'city', source: 'curated' },
  // Major Indian metros & popular localities
  { id: 'in-blr', name: 'Bengaluru', region: 'Karnataka, India', latitude: 12.9716, longitude: 77.5946, zoom: 12, kind: 'city', source: 'curated' },
  { id: 'in-blr-koramangala', name: 'Koramangala', region: 'Bengaluru, Karnataka', latitude: 12.9352, longitude: 77.6245, zoom: 14, kind: 'locality', source: 'curated' },
  { id: 'in-blr-indiranagar', name: 'Indiranagar', region: 'Bengaluru, Karnataka', latitude: 12.9784, longitude: 77.6408, zoom: 14, kind: 'locality', source: 'curated' },
  { id: 'in-blr-whitefield', name: 'Whitefield', region: 'Bengaluru, Karnataka', latitude: 12.9698, longitude: 77.7500, zoom: 14, kind: 'locality', source: 'curated' },
  { id: 'in-bom', name: 'Mumbai', region: 'Maharashtra, India', latitude: 19.0760, longitude: 72.8777, zoom: 12, kind: 'city', source: 'curated' },
  { id: 'in-bom-bandra', name: 'Bandra', region: 'Mumbai, Maharashtra', latitude: 19.0596, longitude: 72.8295, zoom: 14, kind: 'locality', source: 'curated' },
  { id: 'in-bom-andheri', name: 'Andheri', region: 'Mumbai, Maharashtra', latitude: 19.1136, longitude: 72.8697, zoom: 14, kind: 'locality', source: 'curated' },
  { id: 'in-bom-powai', name: 'Powai', region: 'Mumbai, Maharashtra', latitude: 19.1176, longitude: 72.9060, zoom: 14, kind: 'locality', source: 'curated' },
  { id: 'in-pnq', name: 'Pune', region: 'Maharashtra, India', latitude: 18.5204, longitude: 73.8567, zoom: 12, kind: 'city', source: 'curated' },
  { id: 'in-pnq-hinjewadi', name: 'Hinjewadi', region: 'Pune, Maharashtra', latitude: 18.5913, longitude: 73.7389, zoom: 14, kind: 'locality', source: 'curated' },
  { id: 'in-del', name: 'New Delhi', region: 'Delhi NCR, India', latitude: 28.6139, longitude: 77.2090, zoom: 12, kind: 'city', source: 'curated' },
  { id: 'in-del-cp', name: 'Connaught Place', region: 'New Delhi, Delhi', latitude: 28.6315, longitude: 77.2167, zoom: 15, kind: 'locality', source: 'curated' },
  { id: 'in-del-gurugram', name: 'Gurugram', region: 'Haryana, NCR', latitude: 28.4595, longitude: 77.0266, zoom: 12, kind: 'city', source: 'curated' },
  { id: 'in-del-noida', name: 'Noida', region: 'Uttar Pradesh, NCR', latitude: 28.5355, longitude: 77.3910, zoom: 12, kind: 'city', source: 'curated' },
  { id: 'in-maa', name: 'Chennai', region: 'Tamil Nadu, India', latitude: 13.0827, longitude: 80.2707, zoom: 12, kind: 'city', source: 'curated' },
  { id: 'in-maa-tnagar', name: 'T. Nagar', region: 'Chennai, Tamil Nadu', latitude: 13.0418, longitude: 80.2341, zoom: 14, kind: 'locality', source: 'curated' },
  { id: 'in-maa-adyar', name: 'Adyar', region: 'Chennai, Tamil Nadu', latitude: 13.0012, longitude: 80.2565, zoom: 14, kind: 'locality', source: 'curated' },
  { id: 'in-ccu', name: 'Kolkata', region: 'West Bengal, India', latitude: 22.5726, longitude: 88.3639, zoom: 12, kind: 'city', source: 'curated' },
  { id: 'in-ccu-saltlake', name: 'Salt Lake City', region: 'Kolkata, West Bengal', latitude: 22.5867, longitude: 88.4171, zoom: 14, kind: 'locality', source: 'curated' },
  { id: 'in-amd', name: 'Ahmedabad', region: 'Gujarat, India', latitude: 23.0225, longitude: 72.5714, zoom: 12, kind: 'city', source: 'curated' },
  { id: 'in-jai', name: 'Jaipur', region: 'Rajasthan, India', latitude: 26.9124, longitude: 75.7873, zoom: 12, kind: 'city', source: 'curated' },
  { id: 'in-cok', name: 'Kochi', region: 'Kerala, India', latitude: 9.9312, longitude: 76.2673, zoom: 12, kind: 'city', source: 'curated' },
  { id: 'in-ixc', name: 'Chandigarh', region: 'Chandigarh, India', latitude: 30.7333, longitude: 76.7794, zoom: 12, kind: 'city', source: 'curated' },
  { id: 'in-lko', name: 'Lucknow', region: 'Uttar Pradesh, India', latitude: 26.8467, longitude: 80.9462, zoom: 12, kind: 'city', source: 'curated' },
  { id: 'in-idr', name: 'Indore', region: 'Madhya Pradesh, India', latitude: 22.7196, longitude: 75.8577, zoom: 12, kind: 'city', source: 'curated' },
  { id: 'in-nag', name: 'Nagpur', region: 'Maharashtra, India', latitude: 21.1458, longitude: 79.0882, zoom: 12, kind: 'city', source: 'curated' },
  { id: 'in-pat', name: 'Patna', region: 'Bihar, India', latitude: 25.5941, longitude: 85.1376, zoom: 12, kind: 'city', source: 'curated' },
  { id: 'in-bbi', name: 'Bhubaneswar', region: 'Odisha, India', latitude: 20.2961, longitude: 85.8245, zoom: 12, kind: 'city', source: 'curated' },
  { id: 'in-gau', name: 'Guwahati', region: 'Assam, India', latitude: 26.1445, longitude: 91.7362, zoom: 12, kind: 'city', source: 'curated' },
  { id: 'in-goi', name: 'Panaji', region: 'Goa, India', latitude: 15.4909, longitude: 73.8278, zoom: 13, kind: 'city', source: 'curated' },
];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const DetectiveMapView: React.FC<DetectiveMapViewProps> = ({
  lostReports,
  foundReports,
  matches,
  compact = false,
  onOpenDossier,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markerLayerRef = useRef<L.LayerGroup | null>(null);
  const focusLayerRef = useRef<L.LayerGroup | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  // Indian city / locality navigation search state
  const [indiaSearchText, setIndiaSearchText] = useState('');
  const [remoteLocations, setRemoteLocations] = useState<IndianLocationOption[]>([]);
  const [isSearchingLocations, setIsSearchingLocations] = useState(false);
  const [showLocationSuggestions, setShowLocationSuggestions] = useState(false);
  const [focusedLocation, setFocusedLocation] = useState<IndianLocationOption | null>(null);

  // Existing item & report filter state
  const [locationQuery, setLocationQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState<'all' | MapPinKind>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [zoomLevel, setZoomLevel] = useState(DEFAULT_INDIA_ZOOM);
  const [selectedItem, setSelectedItem] = useState<MapItemRecord | null>(null);

  const matchedReportIds = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of matches) {
      if (m.status !== 'rejected' && m.status !== 'recovered') {
        map.set(m.lostReportId, m.id);
        map.set(m.foundReportId, m.id);
      }
    }
    return map;
  }, [matches]);

  const allItems = useMemo<MapItemRecord[]>(() => {
    const classify = (status: string, id: string, base: 'lost' | 'found'): MapPinKind => {
      if (status === 'recovered') return 'recovered';
      if (status === 'potential_match' || matchedReportIds.has(id)) return 'match';
      return base;
    };

    const lostMapped: MapItemRecord[] = lostReports.map((r) => ({
      id: r.id,
      reportCode: r.reportCode,
      itemName: r.itemName,
      category: r.category,
      locationName: r.locationName,
      latitude: r.latitude,
      longitude: r.longitude,
      incidentAt: r.incidentAt,
      status: r.status,
      photoUrl: r.photoUrl,
      description: r.description,
      primaryColor: r.primaryColor,
      isDemo: r.isDemo,
      sourceType: 'lost',
      pinKind: classify(r.status, r.id, 'lost'),
      relatedMatchId: matchedReportIds.get(r.id),
    }));

    const foundMapped: MapItemRecord[] = foundReports.map((r) => ({
      id: r.id,
      reportCode: r.reportCode,
      itemName: r.itemName,
      category: r.category,
      locationName: r.locationName,
      latitude: r.latitude,
      longitude: r.longitude,
      incidentAt: r.incidentAt,
      status: r.status,
      photoUrl: r.photoUrl,
      description: r.description,
      primaryColor: r.primaryColor,
      isDemo: r.isDemo,
      sourceType: 'found',
      pinKind: classify(r.status, r.id, 'found'),
      relatedMatchId: matchedReportIds.get(r.id),
    }));

    return [...lostMapped, ...foundMapped];
  }, [lostReports, foundReports, matchedReportIds]);

  const filteredItems = useMemo(() => {
    return allItems.filter((item) => {
      if (categoryFilter !== 'All' && item.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && item.pinKind !== statusFilter) return false;
      if (
        locationQuery.trim() &&
        !`${item.locationName} ${item.itemName} ${item.reportCode}`
          .toLowerCase()
          .includes(locationQuery.trim().toLowerCase())
      ) {
        return false;
      }
      if (dateFrom) {
        const dt = new Date(item.incidentAt);
        const from = new Date(dateFrom);
        if (!Number.isNaN(dt.getTime()) && !Number.isNaN(from.getTime()) && dt < from) {
          return false;
        }
      }
      return true;
    });
  }, [allItems, categoryFilter, statusFilter, locationQuery, dateFrom]);

  const mappableItems = useMemo(
    () => filteredItems.filter((i) => typeof i.latitude === 'number' && typeof i.longitude === 'number'),
    [filteredItems],
  );

  const unmappedItems = useMemo(
    () => filteredItems.filter((i) => typeof i.latitude !== 'number' || typeof i.longitude !== 'number'),
    [filteredItems],
  );

  // Instant curated matches for Indian cities & localities
  const curatedMatches = useMemo(() => {
    const q = indiaSearchText.trim().toLowerCase();
    if (!q) {
      return CURATED_INDIAN_LOCATIONS.slice(0, 8);
    }
    return CURATED_INDIAN_LOCATIONS.filter(
      (loc) => loc.name.toLowerCase().includes(q) || loc.region.toLowerCase().includes(q),
    ).slice(0, 8);
  }, [indiaSearchText]);

  // Combine curated Indian locations with live OpenStreetMap Nominatim (India-scoped) results
  const locationSuggestions = useMemo(() => {
    const merged: IndianLocationOption[] = [...curatedMatches];
    for (const remote of remoteLocations) {
      const duplicate = merged.some(
        (m) =>
          m.name.toLowerCase() === remote.name.toLowerCase() &&
          Math.abs(m.latitude - remote.latitude) < 0.08 &&
          Math.abs(m.longitude - remote.longitude) < 0.08,
      );
      if (!duplicate) {
        merged.push(remote);
      }
    }
    return merged.slice(0, 8);
  }, [curatedMatches, remoteLocations]);

  // Live debounced OpenStreetMap Nominatim search scoped strictly to India (countrycodes=in)
  useEffect(() => {
    const q = indiaSearchText.trim();
    if (q.length < 3) {
      setRemoteLocations([]);
      setIsSearchingLocations(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsSearchingLocations(true);
      try {
        const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&countrycodes=in&limit=6&q=${encodeURIComponent(q)}`;
        const response = await fetch(url, {
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        if (!response.ok) {
          setRemoteLocations([]);
          return;
        }
        const data = (await response.json()) as Array<{
          place_id: number;
          lat: string;
          lon: string;
          name?: string;
          display_name: string;
          type?: string;
          addresstype?: string;
          address?: {
            suburb?: string;
            neighbourhood?: string;
            city?: string;
            town?: string;
            village?: string;
            state_district?: string;
            state?: string;
          };
        }>;

        const mapped: IndianLocationOption[] = data
          .map((entry): IndianLocationOption | null => {
            const lat = Number.parseFloat(entry.lat);
            const lon = Number.parseFloat(entry.lon);
            if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
            const primaryName =
              entry.name ||
              entry.address?.suburb ||
              entry.address?.neighbourhood ||
              entry.address?.city ||
              entry.address?.town ||
              entry.display_name.split(',')[0].trim();
            const regionParts = [
              entry.address?.city || entry.address?.town || entry.address?.state_district,
              entry.address?.state || 'India',
            ].filter((p, idx, arr) => Boolean(p) && p !== primaryName && arr.indexOf(p) === idx);
            const isLocality =
              entry.addresstype === 'suburb' ||
              entry.addresstype === 'neighbourhood' ||
              entry.addresstype === 'quarter' ||
              entry.addresstype === 'village' ||
              entry.type === 'suburb' ||
              entry.type === 'neighbourhood';
            return {
              id: `osm-${entry.place_id}`,
              name: primaryName,
              region: regionParts.length > 0 ? regionParts.join(', ') : 'India',
              latitude: lat,
              longitude: lon,
              zoom: isLocality ? 14 : 12,
              kind: isLocality ? 'locality' : 'city',
              source: 'osm',
            };
          })
          .filter((item): item is IndianLocationOption => item !== null);

        setRemoteLocations(mapped);
      } catch {
        // Silently fall back to curated Indian locations when offline or aborted
        if (!controller.signal.aborted) {
          setRemoteLocations([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearchingLocations(false);
        }
      }
    }, 350);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [indiaSearchText]);

  // Close suggestion menu when clicking outside
  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(event.target as Node)) {
        setShowLocationSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  // Initialize interactive Leaflet + OpenStreetMap map centered on Hyderabad, Telangana at India zoom
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: HYDERABAD_CENTER,
      zoom: DEFAULT_INDIA_ZOOM,
      minZoom: 4,
      maxZoom: 19,
      worldCopyJump: false,
      maxBounds: WORLD_NO_REPEAT_BOUNDS,
      maxBoundsViscosity: 1.0,
      zoomControl: false,
      attributionControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      noWrap: true,
      bounds: WORLD_NO_REPEAT_BOUNDS,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
      className: 'findora-dark-tiles',
    }).addTo(map);

    markerLayerRef.current = L.layerGroup().addTo(map);
    focusLayerRef.current = L.layerGroup().addTo(map);

    map.on('zoomend', () => {
      setZoomLevel(map.getZoom());
    });

    mapInstanceRef.current = map;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      markerLayerRef.current = null;
      focusLayerRef.current = null;
    };
  }, []);

  // Render glowing item markers with zoom-aware spatial clustering (never invents coordinates)
  useEffect(() => {
    const map = mapInstanceRef.current;
    const layer = markerLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    if (mappableItems.length === 0) return;

    const shouldCluster = zoomLevel <= 15;
    const cellSize =
      zoomLevel <= 5
        ? 2.2
        : zoomLevel <= 7
          ? 0.9
          : zoomLevel <= 10
            ? 0.22
            : zoomLevel <= 12
              ? 0.045
              : zoomLevel === 13
                ? 0.009
                : zoomLevel === 14
                  ? 0.0035
                  : 0.0012;

    const createGlowingPinIcon = (kind: MapPinKind) => {
      const color = PIN_COLORS[kind];
      return L.divIcon({
        className: 'findora-marker-wrapper',
        html: `<div style="width:18px;height:18px;border-radius:9999px;background:${color.fill};border:2px solid #050814;box-shadow:0 0 0 5px ${color.ring},0 0 14px ${color.glow};cursor:pointer;"></div>`,
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });
    };

    if (!shouldCluster) {
      for (const item of mappableItems) {
        const marker = L.marker([item.latitude as number, item.longitude as number], {
          icon: createGlowingPinIcon(item.pinKind),
        });
        marker.on('click', () => setSelectedItem(item));
        marker.addTo(layer);
      }
      return;
    }

    const clusters = new Map<string, MapItemRecord[]>();
    for (const item of mappableItems) {
      const gx = Math.floor((item.latitude as number) / cellSize);
      const gy = Math.floor((item.longitude as number) / cellSize);
      const key = `${gx}:${gy}`;
      if (!clusters.has(key)) clusters.set(key, []);
      clusters.get(key)!.push(item);
    }

    clusters.forEach((group) => {
      if (group.length === 1) {
        const item = group[0];
        const marker = L.marker([item.latitude as number, item.longitude as number], {
          icon: createGlowingPinIcon(item.pinKind),
        });
        marker.on('click', () => setSelectedItem(item));
        marker.addTo(layer);
      } else {
        const avgLat = group.reduce((s, i) => s + (i.latitude as number), 0) / group.length;
        const avgLng = group.reduce((s, i) => s + (i.longitude as number), 0) / group.length;
        const hasMatch = group.some((g) => g.pinKind === 'match');
        const hasLost = group.some((g) => g.pinKind === 'lost');
        const accent = hasMatch ? '#FACC15' : hasLost ? '#EF233C' : '#22D3EE';
        const ring = hasMatch
          ? 'rgba(250,204,21,0.26)'
          : hasLost
            ? 'rgba(239,35,60,0.24)'
            : 'rgba(34,211,238,0.24)';
        const icon = L.divIcon({
          className: 'findora-cluster-wrapper',
          html: `<div style="width:34px;height:34px;border-radius:9999px;background:#0a1228;color:#f8fafc;border:2px solid ${accent};display:flex;align-items:center;justify-content:center;font-family:'JetBrains Mono',monospace;font-size:12px;font-weight:700;box-shadow:0 0 0 6px ${ring},0 0 14px ${ring};cursor:pointer;">${group.length}</div>`,
          iconSize: [34, 34],
          iconAnchor: [17, 17],
        });
        const marker = L.marker([avgLat, avgLng], { icon });
        marker.on('click', () => {
          map.setView([avgLat, avgLng], Math.min(18, map.getZoom() + 3), { animate: true });
          setSelectedItem(group[0]);
        });
        marker.addTo(layer);
      }
    });
  }, [mappableItems, zoomLevel]);

  // Render glowing focus marker whenever a user selects an Indian city or locality
  useEffect(() => {
    const layer = focusLayerRef.current;
    if (!layer) return;

    layer.clearLayers();
    if (!focusedLocation) return;

    const focusIcon = L.divIcon({
      className: 'findora-focus-location-marker',
      html: `<div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;">
        <span style="position:absolute;inset:0;border-radius:9999px;border:2px solid #38bdf8;background:rgba(56,189,248,0.16);box-shadow:0 0 18px rgba(56,189,248,0.75);"></span>
        <span style="width:10px;height:10px;border-radius:9999px;background:#f8fafc;border:2px solid #0284c7;box-shadow:0 0 8px #38bdf8;"></span>
      </div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 14],
    });

    const marker = L.marker([focusedLocation.latitude, focusedLocation.longitude], {
      icon: focusIcon,
      zIndexOffset: 900,
    });

    marker.bindPopup(
      `<div style="min-width:170px;font-size:12px;line-height:1.45;">
        <div style="font-weight:600;color:#f8fafc;">${escapeHtml(focusedLocation.name)}</div>
        <div style="color:#94a3b8;font-size:11px;margin-top:2px;">${escapeHtml(focusedLocation.region)}</div>
        <div style="color:#38bdf8;font-family:'JetBrains Mono',monospace;font-size:11px;margin-top:4px;">${focusedLocation.latitude.toFixed(4)}, ${focusedLocation.longitude.toFixed(4)}</div>
      </div>`,
      { closeButton: true, offset: [0, -10] },
    );

    marker.addTo(layer);
    marker.openPopup();
  }, [focusedLocation]);

  const handleSelectIndianLocation = (location: IndianLocationOption) => {
    setFocusedLocation(location);
    setIndiaSearchText(`${location.name}, ${location.region}`);
    setShowLocationSuggestions(false);

    const map = mapInstanceRef.current;
    if (map) {
      map.flyTo([location.latitude, location.longitude], location.zoom, {
        duration: 0.9,
      });
    }
  };

  const handleLocationSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (locationSuggestions.length > 0) {
      handleSelectIndianLocation(locationSuggestions[0]);
    }
  };

  const handleResetToIndia = () => {
    setFocusedLocation(null);
    setIndiaSearchText('');
    setShowLocationSuggestions(false);
    const map = mapInstanceRef.current;
    if (map) {
      map.flyTo(HYDERABAD_CENTER, DEFAULT_INDIA_ZOOM, { duration: 0.85 });
    }
  };

  const handleRecenter = () => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (mappableItems.length > 0) {
      const bounds = L.latLngBounds(
        mappableItems.map((i) => [i.latitude as number, i.longitude as number] as [number, number]),
      );
      map.fitBounds(bounds.pad(0.25), { maxZoom: 15 });
    } else {
      map.flyTo(HYDERABAD_CENTER, DEFAULT_INDIA_ZOOM, { duration: 0.85 });
    }
  };

  return (
    <div className="space-y-5">
      {!compact && (
        <div className="findora-panel rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-4 space-y-1">
            <label htmlFor="map-search" className="text-xs text-slate-400">
              Filter Reports by Item or Code
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
              <input
                id="map-search"
                type="text"
                value={locationQuery}
                onChange={(e) => setLocationQuery(e.target.value)}
                placeholder="Filter by item, landmark, or report code..."
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white placeholder:text-slate-500"
              />
            </div>
          </div>

          <div className="md:col-span-3 space-y-1">
            <label htmlFor="map-category" className="text-xs text-slate-400">
              Category
            </label>
            <select
              id="map-category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white"
            >
              <option value="All">All Categories</option>
              {ITEM_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3 space-y-1">
            <label htmlFor="map-status" className="text-xs text-slate-400">
              Marker Type
            </label>
            <select
              id="map-status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | MapPinKind)}
              className="w-full px-3 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white"
            >
              <option value="all">All Markers</option>
              <option value="lost">Lost (Red)</option>
              <option value="found">Found (Cyan)</option>
              <option value="match">Potential Match (Yellow)</option>
              <option value="recovered">Recovered (Green)</option>
            </select>
          </div>

          <div className="md:col-span-2 space-y-1">
            <label htmlFor="map-date" className="text-xs text-slate-400">
              Reported Since
            </label>
            <input
              id="map-date"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white"
            />
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Main Interactive Leaflet + OpenStreetMap Viewport */}
        <div className="xl:col-span-8 findora-panel rounded-xl overflow-hidden flex flex-col">
          {/* Indian Cities & Localities Search Bar */}
          <div className="relative z-20 px-4 py-3 border-b border-slate-800/80 bg-[#070d1f]/80 flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div ref={searchBoxRef} className="relative flex-1">
              <form onSubmit={handleLocationSearchSubmit} className="relative">
                <Navigation className="w-4 h-4 text-cyan-400 absolute left-3 top-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={indiaSearchText}
                  onFocus={() => setShowLocationSuggestions(true)}
                  onChange={(e) => {
                    setIndiaSearchText(e.target.value);
                    setShowLocationSuggestions(true);
                  }}
                  placeholder="Search Indian city or locality (e.g., Hyderabad, HITEC City, Bengaluru, Bandra)..."
                  aria-label="Search Indian cities and localities"
                  className="w-full pl-9 pr-16 py-2 rounded-lg bg-[#050a18] border border-slate-700/80 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/70"
                />
                <div className="absolute right-2 top-1.5 flex items-center gap-1">
                  {isSearchingLocations && (
                    <Loader2 className="w-4 h-4 text-cyan-400 animate-spin" aria-hidden="true" />
                  )}
                  {indiaSearchText && (
                    <button
                      type="button"
                      onClick={() => {
                        setIndiaSearchText('');
                        setRemoteLocations([]);
                        setFocusedLocation(null);
                      }}
                      aria-label="Clear location search"
                      className="p-1 rounded text-slate-400 hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </form>

              {showLocationSuggestions && (
                <div className="absolute left-0 right-0 mt-1.5 rounded-lg bg-[#091024] border border-slate-700/90 shadow-2xl z-[1200] overflow-hidden">
                  <div className="px-3 py-1.5 border-b border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
                    <span>India Locations &amp; Localities</span>
                    <span className="font-mono-tabular text-cyan-400/90">Default: Hyderabad, TS</span>
                  </div>
                  {locationSuggestions.length === 0 ? (
                    <div className="px-3 py-3 text-xs text-slate-400">
                      {isSearchingLocations
                        ? 'Searching Indian locations via OpenStreetMap...'
                        : 'No matching Indian city or locality found. Try Hyderabad, Gachibowli, Mumbai, or Delhi.'}
                    </div>
                  ) : (
                    <ul className="max-h-60 overflow-y-auto divide-y divide-slate-800/70">
                      {locationSuggestions.map((loc) => (
                        <li key={loc.id}>
                          <button
                            type="button"
                            onClick={() => handleSelectIndianLocation(loc)}
                            className="w-full px-3 py-2 text-left hover:bg-slate-800/70 transition-colors flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-white truncate">{loc.name}</p>
                              <p className="text-[11px] text-slate-400 truncate">{loc.region}</p>
                            </div>
                            <span className="text-[11px] font-mono-tabular text-cyan-400/90 shrink-0">
                              {loc.latitude.toFixed(2)}, {loc.longitude.toFixed(2)}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {focusedLocation && (
              <div className="flex items-center gap-2 text-xs text-cyan-300 bg-cyan-950/40 border border-cyan-500/30 rounded-lg px-2.5 py-1.5 shrink-0">
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate max-w-[180px] font-medium">{focusedLocation.name}</span>
                <span className="font-mono-tabular text-[11px] text-slate-300 hidden md:inline">
                  {focusedLocation.latitude.toFixed(3)}, {focusedLocation.longitude.toFixed(3)}
                </span>
              </div>
            )}
          </div>

          {/* Marker Legend & Map Controls */}
          <div className="px-4 py-3 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
              {(Object.keys(PIN_COLORS) as MapPinKind[]).map((kind) => (
                <span key={kind} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span
                    className="w-2.5 h-2.5 rounded-full inline-block"
                    style={{
                      backgroundColor: PIN_COLORS[kind].fill,
                      boxShadow: `0 0 8px ${PIN_COLORS[kind].glow}`,
                    }}
                    aria-hidden="true"
                  />
                  <span>{PIN_COLORS[kind].label}</span>
                </span>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => mapInstanceRef.current?.zoomIn()}
                aria-label="Zoom in map"
                className="p-1.5 rounded-md bg-slate-900 border border-slate-700/80 text-slate-300 hover:text-cyan-300"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => mapInstanceRef.current?.zoomOut()}
                aria-label="Zoom out map"
                className="p-1.5 rounded-md bg-slate-900 border border-slate-700/80 text-slate-300 hover:text-cyan-300"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleResetToIndia}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-900 border border-slate-700/80 text-xs text-slate-300 hover:text-cyan-300 whitespace-nowrap"
              >
                <Compass className="w-3.5 h-3.5" />
                India View
              </button>
              <button
                type="button"
                onClick={handleRecenter}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-900 border border-slate-700/80 text-xs text-slate-300 hover:text-cyan-300 whitespace-nowrap"
              >
                <Crosshair className="w-3.5 h-3.5" />
                Fit Pins
              </button>
            </div>
          </div>

          <div
            ref={mapContainerRef}
            className={`relative z-0 ${compact ? 'h-[360px] w-full' : 'h-[520px] w-full'}`}
            aria-label="Interactive FINDORA AI India Lost and Found Detective Map centered on Hyderabad, Telangana"
          />

          <div className="px-4 py-2.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span className="font-mono-tabular">
              {mappableItems.length} pinned on map · {unmappedItems.length} without coordinates
            </span>
            <span>
              India (Hyderabad, Telangana default) · OpenStreetMap · Click any pin or cluster to inspect dossier
            </span>
          </div>
        </div>

        {/* Side Item Inspector & Unmapped Reports List */}
        <div className="xl:col-span-4 flex flex-col gap-5">
          <div className="findora-panel rounded-xl p-5 flex-1 flex flex-col justify-between space-y-4">
            {selectedItem ? (
              <>
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-mono-tabular text-cyan-400">
                        {selectedItem.reportCode} · {selectedItem.sourceType.toUpperCase()}
                        {selectedItem.isDemo ? ' · DEMO' : ''}
                      </p>
                      <h3 className="text-lg font-semibold text-white mt-0.5">{selectedItem.itemName}</h3>
                    </div>
                    <span
                      className="text-xs font-medium whitespace-nowrap"
                      style={{ color: PIN_COLORS[selectedItem.pinKind].fill }}
                    >
                      {PIN_COLORS[selectedItem.pinKind].label}
                    </span>
                  </div>

                  <ProtectedImage
                    src={selectedItem.photoUrl}
                    alt={selectedItem.itemName}
                    className="w-full h-40 object-cover rounded-lg border border-slate-800"
                  />

                  <div className="text-xs text-slate-400 flex flex-wrap items-center gap-2">
                    <span>{selectedItem.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedItem.locationName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">{formatTimestamp(selectedItem.incidentAt)}</span>
                  </div>

                  <p className="text-sm text-slate-300 leading-relaxed line-clamp-4">
                    {selectedItem.description}
                  </p>

                  {typeof selectedItem.latitude === 'number' && typeof selectedItem.longitude === 'number' && (
                    <p className="text-xs font-mono-tabular text-slate-500">
                      Coordinates: {selectedItem.latitude.toFixed(5)}, {selectedItem.longitude.toFixed(5)}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onOpenDossier({
                      reportId: selectedItem.id,
                      sourceType: selectedItem.sourceType,
                      matchId: selectedItem.relatedMatchId,
                    })
                  }
                  className="w-full py-2.5 px-4 rounded-lg bg-cyan-500 text-slate-950 font-semibold text-sm hover:bg-cyan-400 transition-colors flex items-center justify-center gap-2"
                >
                  <FileSearch className="w-4 h-4" />
                  Open Evidence Dossier
                </button>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-8 px-4 space-y-2.5">
                <MapPin className="w-7 h-7 text-cyan-400" />
                <h3 className="text-sm font-semibold text-white">Select a Map Marker</h3>
                <p className="text-xs text-slate-400 max-w-xs leading-relaxed">
                  Search any Indian city or locality above, or click a red, cyan, yellow, or green marker to inspect item traits and open its evidence dossier.
                </p>
              </div>
            )}
          </div>

          {/* Accessible list for reports without coordinates (never invent coordinates!) */}
          <div className="findora-panel rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                <Filter className="w-3.5 h-3.5 text-slate-400" />
                Reports Without Coordinates ({unmappedItems.length})
              </h4>
            </div>
            {unmappedItems.length === 0 ? (
              <p className="text-xs text-slate-500">
                All currently filtered reports have verified coordinates. Reports submitted without coordinates appear here automatically.
              </p>
            ) : (
              <ul className="divide-y divide-slate-800/80 max-h-44 overflow-y-auto">
                {unmappedItems.map((item) => (
                  <li key={item.id} className="py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-200 truncate">{item.itemName}</p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {item.reportCode} · {item.locationName}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedItem(item)}
                      className="text-xs text-cyan-400 hover:text-cyan-300 whitespace-nowrap shrink-0"
                    >
                      Inspect
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
