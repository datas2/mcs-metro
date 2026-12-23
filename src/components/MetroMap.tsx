import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  DEFAULT_OPERATING_SCHEDULES,
  DEFAULT_TARIFF_CONFIG,
  LINE_MODE_SPECS,
  type CityPole,
  type CityPreset,
  type LineMode,
  type MapVisualLayers,
  type ModeOperatingSchedule,
  type Station,
  type StationKind,
  type TariffConfig,
  type TrackElevation,
  type TransitLine,
} from '../../shared/types';
import {
  buildOctilinearWaypoints,
  buildSmoothSegmentPoints,
  calculateSegmentCostMillions,
  polylineDistanceKm,
} from '../utils/geo';
import {
  computeHexDensityGrid,
  getAdaptiveHexEdgeKm,
} from '../utils/densityGrid';
import type { CityEvent } from '../utils/eventsAndGoals';
import {
  getElevationLabel,
  getModeLabel,
  getStationKindLabel,
  type Language,
} from '../utils/i18n';
import { getSegmentPoiCostFactor } from '../utils/poiEngine';
import {
  computeSimulationSnapshot,
  type ActiveTrain,
  type SimulationSnapshot,
  type VehicleLoadState,
} from '../utils/simulation';
import { INITIAL_YEAR_MINUTES, getSimMinutesPerRealSecond, MINUTES_PER_YEAR } from '../utils/timeDemand';

export type MapTool = 'station' | 'connect' | 'select';
export type BaseMapStyle = 'tracestrack' | 'opentopomap' | 'osm' | 'positron';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getStationKindSvg(kind: StationKind): string {
  if (kind === 'bus_stop') {
    return `<svg viewBox="0 0 16 16" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="2.5" width="10" height="9" rx="2"/><path d="M3 7.5h10M5.5 11.5v2M10.5 11.5v2"/><circle cx="5.5" cy="9.5" r="0.7" fill="currentColor"/><circle cx="10.5" cy="9.5" r="0.7" fill="currentColor"/></svg>`;
  }
  if (kind === 'pier') {
    return `<svg viewBox="0 0 16 16" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="3.5" r="1.4"/><path d="M8 5v7.5M5.5 7h5M3.5 10c.7 2 2.4 3 4.5 3s3.8-1 4.5-3"/></svg>`;
  }
  if (kind === 'regional_station') {
    return `<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 11.5V4.8c0-1.4 1.5-2.3 3.5-2.3s3.5.9 3.5 2.3v6.7H4.5z"/><path d="M4.5 8h7M5.5 11.5l-1.5 2M10.5 11.5l1.5 2"/></svg>`;
  }
  if (kind === 'terminal') {
    return `<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5.5h10M10.5 3L13 5.5 10.5 8M13 10.5H3M5.5 8L3 10.5 5.5 13"/></svg>`;
  }
  // standard metro/rail station roundel emblem
  return `<svg viewBox="0 0 16 16" width="9" height="9" fill="none"><circle cx="8" cy="8" r="3" fill="currentColor" opacity="0.85"/></svg>`;
}

function getVehicleSpriteSignature(train: ActiveTrain): string {
  return `${train.mode}:${train.wagons ?? 0}:${train.busType ?? ''}:${train.intercityTier ?? ''}:${train.lineColor}`;
}

function buildVehicleSpriteHtml(train: ActiveTrain): string {
  const color = escapeHtml(train.lineColor);
  const code = escapeHtml(train.lineCode);
  const angle = Math.round(train.bearing - 90);
  let bodySvg = '';

  if (train.mode === 'ferry') {
    bodySvg = `<svg class="veh-svg veh-ferry" viewBox="0 0 36 18" width="32" height="16">
      <path class="veh-wake" d="M2 5 L9 7 M2 13 L9 11 M0 9 L7 9" stroke="#bae6fd" stroke-width="1.4" stroke-linecap="round" fill="none"/>
      <path d="M8 4 L25 4 L34 9 L25 14 L8 14 Z" fill="${color}" stroke="#ffffff" stroke-width="1.6" stroke-linejoin="round"/>
      <rect x="13" y="6" width="9" height="6" rx="1.5" fill="#e0f2fe" opacity="0.9"/>
    </svg>`;
  } else if (train.mode === 'cable_car') {
    bodySvg = `<svg class="veh-svg veh-gondola" viewBox="0 0 22 22" width="20" height="20">
      <line x1="11" y1="1" x2="11" y2="5" stroke="#cbd5e1" stroke-width="1.8"/>
      <rect x="4" y="5" width="14" height="12" rx="3.5" fill="${color}" stroke="#ffffff" stroke-width="1.6"/>
      <rect x="6.5" y="7.5" width="9" height="5" rx="1.2" fill="#e0f2fe" opacity="0.9"/>
    </svg>`;
  } else if (train.mode === 'bus' || train.mode === 'brt' || train.mode === 'trolleybus') {
    const isBi =
      train.mode === 'bus'
        ? train.busType === 'biarticulated'
        : train.mode === 'brt'
          ? (train.wagons ?? 2) >= 2
          : (train.wagons ?? 1) >= 2;
    const isMicro = train.mode === 'bus' && train.busType === 'micro';
    if (isBi) {
      bodySvg = `<svg class="veh-svg veh-bus" viewBox="0 0 42 14" width="38" height="13">
        <rect x="2" y="2" width="11" height="10" rx="2" fill="${color}" stroke="#fff" stroke-width="1.3"/>
        <rect x="13" y="3.5" width="3" height="7" fill="#0f172a"/>
        <rect x="16" y="2" width="10" height="10" rx="1.5" fill="${color}" stroke="#fff" stroke-width="1.3"/>
        <rect x="26" y="3.5" width="3" height="7" fill="#0f172a"/>
        <rect x="29" y="2" width="11" height="10" rx="2.5" fill="${color}" stroke="#fff" stroke-width="1.3"/>
        <rect x="36" y="3.5" width="2.5" height="7" rx="0.8" fill="#fef08a"/>
        ${train.mode === 'trolleybus' ? '<path d="M12 5 L4 2 M12 9 L4 12" stroke="#fde047" stroke-width="1.3" stroke-linecap="round"/>' : ''}
      </svg>`;
    } else if (isMicro) {
      bodySvg = `<svg class="veh-svg veh-bus" viewBox="0 0 22 14" width="20" height="13">
        <rect x="2" y="2.5" width="18" height="9" rx="2.5" fill="${color}" stroke="#fff" stroke-width="1.4"/>
        <rect x="15.5" y="4" width="2.5" height="6" rx="0.7" fill="#fef08a"/>
      </svg>`;
    } else {
      bodySvg = `<svg class="veh-svg veh-bus" viewBox="0 0 28 14" width="26" height="13">
        <rect x="2" y="2" width="24" height="10" rx="2.5" fill="${color}" stroke="#fff" stroke-width="1.4"/>
        <rect x="21" y="3.5" width="3" height="7" rx="0.8" fill="#fef08a"/>
        ${train.mode === 'trolleybus' ? '<path d="M12 5 L3 2 M12 9 L3 12" stroke="#fde047" stroke-width="1.3" stroke-linecap="round"/>' : ''}
      </svg>`;
    }
  } else {
    // Rail modes: metro, vlt, monorail, intercity — render exact wagon count!
    const rawWagons =
      train.wagons ??
      (train.mode === 'metro'
        ? 6
        : train.mode === 'intercity'
          ? 6
          : train.mode === 'monorail'
            ? 4
            : 2);
    const carCount = Math.max(1, Math.min(12, rawWagons));
    const carW = carCount > 8 ? 5.5 : carCount > 5 ? 6.5 : 8;
    const gap = 1.6;
    const noseBonus = train.mode === 'intercity' ? 5 : 2;
    const totalW = 4 + carCount * carW + (carCount - 1) * gap + noseBonus;

    const cars: string[] = [];
    for (let i = 0; i < carCount; i++) {
      const x = 2 + i * (carW + gap);
      const isLead = i === carCount - 1;
      if (isLead && train.mode === 'intercity') {
        cars.push(
          `<path d="M${x} 2 L${x + carW} 2 Q${x + carW + 5} 7 ${x + carW} 12 L${x} 12 Z" fill="${color}" stroke="#fff" stroke-width="1.2"/>`
        );
        cars.push(`<circle cx="${x + carW + 1.5}" cy="7" r="1.2" fill="#fef08a"/>`);
      } else {
        cars.push(
          `<rect x="${x}" y="2" width="${carW}" height="10" rx="${isLead || i === 0 ? 2.2 : 1}" fill="${color}" stroke="#fff" stroke-width="1.2"/>`
        );
        if (isLead) {
          cars.push(
            `<rect x="${x + carW - 2.2}" y="4" width="1.6" height="6" rx="0.5" fill="#fef08a"/>`
          );
        }
      }
      if (train.mode === 'vlt' && i === Math.floor(carCount / 2)) {
        cars.push(
          `<path d="M${x + 1.5} 7 L${x + carW / 2} 4 L${x + carW - 1.5} 7 L${x + carW / 2} 10 Z" fill="none" stroke="#fde047" stroke-width="1"/>`
        );
      }
    }

    const speedStreak =
      train.mode === 'intercity' && train.intercityTier !== 'medium'
        ? `<line x1="0" y1="5" x2="3" y2="5" stroke="#e0f2fe" stroke-width="1.2" class="veh-wake"/><line x1="0" y1="9" x2="3" y2="9" stroke="#e0f2fe" stroke-width="1.2" class="veh-wake"/>`
        : '';

    bodySvg = `<svg class="veh-svg veh-rail" viewBox="0 0 ${totalW} 14" width="${Math.min(72, Math.round(totalW * 1.15))}" height="14">
      ${speedStreak}
      <line x1="3" y1="7" x2="${totalW - 4}" y2="7" stroke="#0f172a" stroke-width="3"/>
      ${cars.join('')}
    </svg>`;
  }

  return `<div class="train-badge veh-wrap ${train.elevation} ${train.isDwelling ? 'dwelling' : ''} ${train.isCompact ? 'compact' : ''}">
    <div class="veh-rotator" style="transform: rotate(${angle}deg)">${bodySvg}</div>
    <span class="veh-code-tag" style="background:${color}">${code}</span>
  </div>`;
}

interface MetroMapProps {
  lang?: Language;
  center: [number, number];
  zoom: number;
  cityKey: string;
  currentCity: CityPreset;
  baseMapStyle: BaseMapStyle;
  tracestrackKey: string;
  tool: MapTool;
  catchmentRadiusMeters?: number;
  activeElevation: TrackElevation;
  activeLine: TransitLine | null;
  stations: Station[];
  lines: TransitLine[];
  cityPoles?: CityPole[];
  focusTarget?: { lat: number; lng: number; label: string; key: number } | null;
  connectFromStationId: string | null;
  selectedStationId: string | null;
  simSpeed: number;
  simMonthsElapsed?: number;
  tariffConfig?: TariffConfig;
  operatingSchedules?: Record<LineMode, ModeOperatingSchedule>;
  showStationLabels?: boolean;
  jumpToYearMinutes?: { value: number; key: number } | null;
  activeEvent?: CityEvent | null;
  highlightedRouteStationIds?: string[];
  pendingWaypoints?: Array<[number, number]>;
  defaultOctilinear?: boolean;
  selectedSegment?: { lineId: string; segmentId: string } | null;
  mapLayers?: MapVisualLayers;
  onMapClickAddStation: (lat: number, lng: number) => void;
  onMapAddWaypoint?: (lat: number, lng: number) => void;
  onSelectSegment?: (lineId: string, segmentId: string) => void;
  onUpdateSegmentWaypoints?: (
    lineId: string,
    segmentId: string,
    waypoints: Array<[number, number]>
  ) => void;
  onMoveStation?: (stationId: string, lat: number, lng: number) => void;
  onMapHoverLatLng?: (coords: { lat: number; lng: number } | null) => void;
  onStationClick: (stationId: string) => void;
  onViewChange?: (center: [number, number], zoom: number) => void;
  onTileError?: (style: BaseMapStyle) => void;
  onLiveStatsUpdate?: (snapshot: SimulationSnapshot) => void;
}

export function MetroMap({
  lang = 'pt',
  center,
  zoom,
  cityKey,
  currentCity,
  baseMapStyle,
  tracestrackKey,
  tool,
  catchmentRadiusMeters = 1000,
  activeElevation,
  activeLine,
  stations,
  lines,
  cityPoles = [],
  focusTarget = null,
  connectFromStationId,
  selectedStationId,
  simSpeed,
  simMonthsElapsed = 0,
  tariffConfig = DEFAULT_TARIFF_CONFIG,
  operatingSchedules = DEFAULT_OPERATING_SCHEDULES,
  showStationLabels = false,
  jumpToYearMinutes = null,
  activeEvent = null,
  highlightedRouteStationIds = [],
  pendingWaypoints = [],
  defaultOctilinear = true,
  selectedSegment = null,
  mapLayers = {
    showDemandHeatmap: false,
    showCriticalAlerts: true,
    showTransferFlow: true,
  },
  onMapClickAddStation,
  onMapAddWaypoint,
  onSelectSegment,
  onUpdateSegmentWaypoints,
  onMoveStation,
  onMapHoverLatLng,
  onStationClick,
  onViewChange,
  onTileError,
  onLiveStatsUpdate,
}: MetroMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const heatmapLayerRef = useRef<L.LayerGroup | null>(null);
  const hexCanvasRendererRef = useRef<L.Canvas | null>(null);
  const tracksHitRendererRef = useRef<L.SVG | null>(null);
  const polesLayerRef = useRef<L.LayerGroup | null>(null);
  const hoverCircleRef = useRef<L.Circle | null>(null);
  const tracksLayerRef = useRef<L.LayerGroup | null>(null);
  const previewLayerRef = useRef<L.LayerGroup | null>(null);
  const stationsLayerRef = useRef<L.LayerGroup | null>(null);
  const stationMarkersRef = useRef<Map<string, L.Marker>>(new Map());
  const alertMarkersRef = useRef<Map<string, L.Marker>>(new Map());
  const alertsLayerRef = useRef<L.LayerGroup | null>(null);
  const trainsLayerRef = useRef<L.LayerGroup | null>(null);
  const trainMarkersRef = useRef<Map<string, L.Marker>>(new Map());
  const trainSpriteSigRef = useRef<Map<string, string>>(new Map());
  const [viewportRev, setViewportRev] = useState(0);
  const yearMinutesRef = useRef<number>(INITIAL_YEAR_MINUTES);
  const stationBacklogRef = useRef<Record<string, number>>({});
  const vehicleStatesRef = useRef<Record<string, VehicleLoadState>>({});

  useEffect(() => {
    if (jumpToYearMinutes) {
      yearMinutesRef.current =
        ((jumpToYearMinutes.value % MINUTES_PER_YEAR) + MINUTES_PER_YEAR) %
        MINUTES_PER_YEAR;
    }
  }, [jumpToYearMinutes]);

  // Latest props in refs for event handlers & animation loop
  const propsRef = useRef({
    lang,
    currentCity,
    tool,
    catchmentRadiusMeters,
    activeElevation,
    activeLine,
    stations,
    lines,
    connectFromStationId,
    selectedStationId,
    simSpeed,
    simMonthsElapsed,
    tariffConfig,
    operatingSchedules,
    showStationLabels,
    activeEvent,
    mapLayers,
    onMapClickAddStation,
    onMapAddWaypoint,
    onSelectSegment,
    onUpdateSegmentWaypoints,
    onMoveStation,
    onMapHoverLatLng,
    onStationClick,
    onViewChange,
    onTileError,
    onLiveStatsUpdate,
  });
  propsRef.current = {
    lang,
    currentCity,
    tool,
    catchmentRadiusMeters,
    activeElevation,
    activeLine,
    stations,
    lines,
    connectFromStationId,
    selectedStationId,
    simSpeed,
    simMonthsElapsed,
    tariffConfig,
    operatingSchedules,
    showStationLabels,
    activeEvent,
    mapLayers,
    onMapClickAddStation,
    onMapAddWaypoint,
    onSelectSegment,
    onUpdateSegmentWaypoints,
    onMoveStation,
    onMapHoverLatLng,
    onStationClick,
    onViewChange,
    onTileError,
    onLiveStatsUpdate,
  };

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center,
      zoom,
      zoomControl: false,
      preferCanvas: true,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    const hitPane = map.createPane('tracksHitPane');
    hitPane.style.zIndex = '430';
    tracksHitRendererRef.current = L.svg({ pane: 'tracksHitPane' });

    heatmapLayerRef.current = L.layerGroup().addTo(map);
    hexCanvasRendererRef.current = L.canvas({ padding: 0.5 });
    polesLayerRef.current = L.layerGroup().addTo(map);
    tracksLayerRef.current = L.layerGroup().addTo(map);
    previewLayerRef.current = L.layerGroup().addTo(map);
    alertsLayerRef.current = L.layerGroup().addTo(map);
    stationsLayerRef.current = L.layerGroup().addTo(map);
    trainsLayerRef.current = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (propsRef.current.tool === 'station') {
        propsRef.current.onMapClickAddStation(e.latlng.lat, e.latlng.lng);
      } else if (
        propsRef.current.tool === 'connect' &&
        propsRef.current.connectFromStationId &&
        propsRef.current.onMapAddWaypoint
      ) {
        propsRef.current.onMapAddWaypoint(e.latlng.lat, e.latlng.lng);
      }
    });

    map.on('mousemove', (e: L.LeafletMouseEvent) => {
      if (propsRef.current.tool !== 'station') {
        if (hoverCircleRef.current) {
          map.removeLayer(hoverCircleRef.current);
          hoverCircleRef.current = null;
        }
        return;
      }

      if (!hoverCircleRef.current) {
        hoverCircleRef.current = L.circle(e.latlng, {
          radius: propsRef.current.catchmentRadiusMeters,
          color: '#38bdf8',
          weight: 1.5,
          dashArray: '6, 6',
          fillColor: '#38bdf8',
          fillOpacity: 0.08,
          interactive: false,
        }).addTo(map);
      } else {
        hoverCircleRef.current.setLatLng(e.latlng);
      }
      propsRef.current.onMapHoverLatLng?.({ lat: e.latlng.lat, lng: e.latlng.lng });
    });

    map.on('mouseout', () => {
      if (hoverCircleRef.current) {
        map.removeLayer(hoverCircleRef.current);
        hoverCircleRef.current = null;
      }
      propsRef.current.onMapHoverLatLng?.(null);
    });

    map.on('moveend', () => {
      const c = map.getCenter();
      setViewportRev((v) => v + 1);
      propsRef.current.onViewChange?.([c.lat, c.lng], map.getZoom());
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-center map when switching cities or loading a save
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setView(center, zoom, { animate: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cityKey]);

  // Update cursor style based on active tool & clear hover circle when leaving station tool
  useEffect(() => {
    const container = containerRef.current;
    if (container) {
      container.style.cursor =
        tool === 'station' ? 'crosshair' : tool === 'connect' ? 'pointer' : 'grab';
    }
    if (tool !== 'station') {
      if (hoverCircleRef.current && mapRef.current) {
        mapRef.current.removeLayer(hoverCircleRef.current);
        hoverCircleRef.current = null;
      }
      propsRef.current.onMapHoverLatLng?.(null);
    }
  }, [tool]);

  // Update hover circle radius dynamically when user changes catchment radius
  useEffect(() => {
    if (hoverCircleRef.current) {
      hoverCircleRef.current.setRadius(catchmentRadiusMeters);
    }
  }, [catchmentRadiusMeters]);

  // Render subtle urban poles (POIs) on the map
  useEffect(() => {
    const polesLayer = polesLayerRef.current;
    if (!polesLayer) return;
    polesLayer.clearLayers();

    for (const pole of cityPoles) {
      const icon = L.divIcon({
        className: 'pole-div-icon',
        html: `<div class="pole-marker"><span>★</span></div>`,
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });
      const marker = L.marker([pole.lat, pole.lng], {
        icon,
        zIndexOffset: 150,
        interactive: true,
      });
      marker.bindTooltip(
        `<strong>${pole.name}</strong><br/>${pole.description}<br/><em>~${pole.dailyTripsGenerated.toLocaleString(lang === 'en' ? 'en-US' : 'pt-BR')} ${lang === 'en' ? 'trips/day' : 'viagens/dia'}</em>`,
        { direction: 'top' }
      );
      marker.addTo(polesLayer);
    }
  }, [cityPoles, lang]);

  // Focus map on a selected pole from the City Dossier
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusTarget) return;
    map.flyTo([focusTarget.lat, focusTarget.lng], 14, { duration: 0.8 });
  }, [focusTarget]);

  // Switch tile layer (Tracestrack Topo + fallbacks)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }

    let url = '';
    let attribution = '';
    let maxZoom = 19;

    if (baseMapStyle === 'tracestrack') {
      const keyParam = tracestrackKey.trim()
        ? `?key=${encodeURIComponent(tracestrackKey.trim())}`
        : '';
      url = `https://tile.tracestrack.com/topo__/{z}/{x}/{y}.png${keyParam}`;
      attribution =
        'Map data &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> | Tiles &copy; <a href="https://www.tracestrack.com/">Tracestrack Topo</a>';
      maxZoom = 18;
    } else if (baseMapStyle === 'opentopomap') {
      url = 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png';
      attribution =
        'Map data &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> | &copy; <a href="https://opentopomap.org">OpenTopoMap</a>';
      maxZoom = 17;
    } else if (baseMapStyle === 'positron') {
      url = 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png';
      attribution =
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>';
      maxZoom = 19;
    } else {
      url = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
      attribution =
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
      maxZoom = 19;
    }

    let errorCount = 0;
    const layer = L.tileLayer(url, {
      attribution,
      maxZoom,
    });

    layer.on('tileerror', () => {
      errorCount += 1;
      if (errorCount === 4) {
        propsRef.current.onTileError?.(baseMapStyle);
      }
    });

    layer.addTo(map);
    tileLayerRef.current = layer;
  }, [baseMapStyle, tracestrackKey]);

  // Render tracks & stations
  useEffect(() => {
    const tracksLayer = tracksLayerRef.current;
    const stationsLayer = stationsLayerRef.current;
    const previewLayer = previewLayerRef.current;
    if (!tracksLayer || !stationsLayer || !previewLayer) return;

    tracksLayer.clearLayers();
    stationsLayer.clearLayers();
    stationMarkersRef.current.clear();
    previewLayer.clearLayers();

    const stationsById = new Map<string, Station>();
    for (const s of stations) stationsById.set(s.id, s);

    // Count how many lines & modes serve each station (to highlight hubs & terminals)
    const stationLineColors = new Map<string, string[]>();
    const stationModes = new Map<string, Set<LineMode>>();
    for (const line of lines) {
      for (const sid of new Set(line.stationIds)) {
        const list = stationLineColors.get(sid) ?? [];
        list.push(line.color);
        stationLineColors.set(sid, list);

        const modes = stationModes.get(sid) ?? new Set<LineMode>();
        modes.add(line.mode);
        stationModes.set(sid, modes);
      }
    }

    // Track rendered segment polylines per station for live slide updates during drag
    type SegmentPolyBinding = {
      polys: L.Polyline[];
      fromId: string;
      toId: string;
      waypoints: Array<[number, number]>;
      perpLat: number;
      perpLng: number;
    };
    const segmentBindingsByStation = new Map<string, SegmentPolyBinding[]>();
    const segmentBindingsBySegId = new Map<string, SegmentPolyBinding>();

    // Draw all line segments
    for (const line of lines) {
      const isBus = line.mode === 'bus' || Boolean(line.isUnidirectional);
      const arrowSym = isBus ? '→' : '⇄';
      for (const seg of line.segments) {
        const from = stationsById.get(seg.fromStationId);
        const to = stationsById.get(seg.toStationId);
        if (!from || !to) continue;

        let fromLat = from.lat;
        let fromLng = from.lng;
        let toLat = to.lat;
        let toLng = to.lng;

        let perpLat = 0;
        let perpLng = 0;

        // If unidirectional bus uses the same street in opposite directions, offset lanes slightly
        if (isBus) {
          const hasOpposite = line.segments.some(
            (other) =>
              other.fromStationId === seg.toStationId &&
              other.toStationId === seg.fromStationId
          );
          if (hasOpposite) {
            const dLat = to.lat - from.lat;
            const dLng = to.lng - from.lng;
            const len = Math.hypot(dLat, dLng) || 1;
            const offset = 0.00016;
            perpLat = (-dLng / len) * offset;
            perpLng = (dLat / len) * offset;
            fromLat += perpLat;
            fromLng += perpLng;
            toLat += perpLat;
            toLng += perpLng;
          }
        }

        const shiftedWps = (seg.waypoints ?? []).map(
          ([wLat, wLng]) => [wLat + perpLat, wLng + perpLng] as [number, number]
        );
        const latlngs: L.LatLngExpression[] = buildSmoothSegmentPoints(
          { lat: fromLat, lng: fromLng },
          { lat: toLat, lng: toLng },
          shiftedWps
        ).map((p) => [p.lat, p.lng] as [number, number]);

        let interactiveLine: L.Polyline | null = null;
        const segPolys: L.Polyline[] = [];

        // Visual differentiation by elevation
        if (seg.elevation === 'elevated') {
          // Viaduct shadow/structure underneath
          segPolys.push(
            L.polyline(latlngs, {
              color: '#0f172a',
              weight: 10,
              opacity: 0.45,
              lineCap: 'round',
            }).addTo(tracksLayer)
          );

          segPolys.push(
            L.polyline(latlngs, {
              color: '#e2e8f0',
              weight: 7,
              opacity: 0.8,
              lineCap: 'round',
            }).addTo(tracksLayer)
          );

          const topLine = L.polyline(latlngs, {
            color: line.color,
            weight: 4.5,
            opacity: 0.95,
            lineCap: 'round',
          }).addTo(tracksLayer);
          segPolys.push(topLine);

          topLine.bindTooltip(
            `<strong>${escapeHtml(line.code)} — ${escapeHtml(line.name)}</strong><br/>${escapeHtml(from.name)} ${arrowSym} ${escapeHtml(to.name)}<br/>${escapeHtml(getElevationLabel(lang, 'elevated', 'short'))} • ${seg.distanceKm.toFixed(2)} km`,
            { sticky: true }
          );
          interactiveLine = topLine;
        } else if (seg.elevation === 'underground') {
          // Tunnel casing + dashed colored line
          segPolys.push(
            L.polyline(latlngs, {
              color: '#0f172a',
              weight: 7,
              opacity: 0.28,
              lineCap: 'round',
            }).addTo(tracksLayer)
          );

          const tunnelLine = L.polyline(latlngs, {
            color: line.color,
            weight: 5,
            opacity: 0.9,
            dashArray: '10, 7',
            lineCap: 'butt',
          }).addTo(tracksLayer);
          segPolys.push(tunnelLine);

          tunnelLine.bindTooltip(
            `<strong>${escapeHtml(line.code)} — ${escapeHtml(line.name)}</strong><br/>${escapeHtml(from.name)} ⇄ ${escapeHtml(to.name)}<br/>${escapeHtml(getElevationLabel(lang, 'underground', 'short'))} • ${seg.distanceKm.toFixed(2)} km`,
            { sticky: true }
          );
          interactiveLine = tunnelLine;
        } else if (seg.elevation === 'aerial') {
          // Cable car: taut cable + periodic dashed highlight
          segPolys.push(
            L.polyline(latlngs, {
              color: '#0f172a',
              weight: 5,
              opacity: 0.45,
              lineCap: 'round',
            }).addTo(tracksLayer)
          );

          const cableLine = L.polyline(latlngs, {
            color: line.color,
            weight: 3,
            opacity: 0.95,
            dashArray: '4, 6',
            lineCap: 'round',
          }).addTo(tracksLayer);
          segPolys.push(cableLine);

          cableLine.bindTooltip(
            `<strong>${escapeHtml(line.code)} — ${escapeHtml(line.name)}</strong><br/>${escapeHtml(from.name)} ⇄ ${escapeHtml(to.name)}<br/>${escapeHtml(getElevationLabel(lang, 'aerial', 'full'))} • ${seg.distanceKm.toFixed(2)} km`,
            { sticky: true }
          );
          interactiveLine = cableLine;
        } else if (seg.elevation === 'waterway') {
          // Waterway / Ferry: deep aqua wake + dashed maritime route
          segPolys.push(
            L.polyline(latlngs, {
              color: '#0e7490',
              weight: 7,
              opacity: 0.35,
              lineCap: 'round',
            }).addTo(tracksLayer)
          );

          const ferryLine = L.polyline(latlngs, {
            color: line.color,
            weight: 4,
            opacity: 0.95,
            dashArray: '8, 8',
            lineCap: 'round',
          }).addTo(tracksLayer);
          segPolys.push(ferryLine);

          ferryLine.bindTooltip(
            `<strong>${escapeHtml(line.code)} — ${escapeHtml(line.name)}</strong><br/>${escapeHtml(from.name)} ⇄ ${escapeHtml(to.name)}<br/>${lang === 'en' ? 'Waterway (Ferry)' : 'Hidrovia (Balsa/Barca)'} • ${seg.distanceKm.toFixed(2)} km`,
            { sticky: true }
          );
          interactiveLine = ferryLine;
        } else {
          // Street level
          segPolys.push(
            L.polyline(latlngs, {
              color: '#ffffff',
              weight: 7,
              opacity: 0.75,
              lineCap: 'round',
            }).addTo(tracksLayer)
          );

          const streetLine = L.polyline(latlngs, {
            color: line.color,
            weight: 4.5,
            opacity: 0.95,
            lineCap: 'round',
          }).addTo(tracksLayer);
          segPolys.push(streetLine);

          streetLine.bindTooltip(
            `<strong>${escapeHtml(line.code)} — ${escapeHtml(line.name)}</strong><br/>${escapeHtml(from.name)} ${arrowSym} ${escapeHtml(to.name)}<br/>${escapeHtml(getElevationLabel(lang, 'street', 'full'))}${isBus ? (lang === 'en' ? ' (One-Way)' : ' (Sentido Único)') : ''} • ${seg.distanceKm.toFixed(2)} km`,
            { sticky: true }
          );
          interactiveLine = streetLine;
        }

        const segBinding: SegmentPolyBinding = {
          polys: segPolys,
          fromId: seg.fromStationId,
          toId: seg.toStationId,
          waypoints: seg.waypoints ?? [],
          perpLat,
          perpLng,
        };

        // Wide transparent SVG hit target above canvas layers so clicking any segment is effortless
        const hitLine = L.polyline(latlngs, {
          renderer: tracksHitRendererRef.current ?? undefined,
          pane: 'tracksHitPane',
          color: line.color,
          weight: 18,
          opacity: 0.001,
          lineCap: 'round',
          interactive: true,
        }).addTo(tracksLayer);
        segPolys.push(hitLine);

        const tooltipHtml = interactiveLine?.getTooltip()?.getContent();
        if (tooltipHtml) {
          hitLine.bindTooltip(tooltipHtml, { sticky: true });
        }

        const handleSegClick = (e: L.LeafletMouseEvent) => {
          const curTool = propsRef.current.tool;
          const canSelect =
            curTool === 'select' ||
            (curTool === 'connect' && !propsRef.current.connectFromStationId);
          if (canSelect && propsRef.current.onSelectSegment) {
            L.DomEvent.stopPropagation(e);
            propsRef.current.onSelectSegment(line.id, seg.id);
          }
        };

        hitLine.on('click', handleSegClick);
        if (interactiveLine) {
          interactiveLine.on('click', handleSegClick);
        }

        const fromBindings = segmentBindingsByStation.get(seg.fromStationId) ?? [];
        fromBindings.push(segBinding);
        segmentBindingsByStation.set(seg.fromStationId, fromBindings);
        const toBindings = segmentBindingsByStation.get(seg.toStationId) ?? [];
        toBindings.push(segBinding);
        segmentBindingsByStation.set(seg.toStationId, toBindings);
        segmentBindingsBySegId.set(seg.id, segBinding);
      }
    }

    // Draw stations
    const connectOrigin = connectFromStationId
      ? stationsById.get(connectFromStationId) ?? null
      : null;

    for (const station of stations) {
      const colors = stationLineColors.get(station.id) ?? [];
      const modes = Array.from(stationModes.get(station.id) ?? []);
      const isHub = colors.length > 1;
      const isTerminal = station.kind === 'terminal';
      const isBusStop = station.kind === 'bus_stop';
      const isPier = station.kind === 'pier';
      const isRegional = station.kind === 'regional_station';
      const isOrigin = station.id === connectFromStationId;
      const isSelected = station.id === selectedStationId;

      const ringColor = isOrigin
        ? '#f59e0b'
        : isSelected
          ? '#38bdf8'
          : colors[0] ??
            (isBusStop
              ? '#64748b'
              : isPier
                ? '#06b6d4'
                : isRegional
                  ? '#a855f7'
                  : '#334155');

      const modesTag =
        modes.length > 0
          ? modes
              .map((m) => LINE_MODE_SPECS[m].defaultPrefix)
              .join('+')
          : '';

      const iconHtml = `
        <div class="station-pin ${isHub ? 'is-hub' : ''} ${isTerminal ? 'is-terminal' : ''} ${isBusStop ? 'is-bus-stop' : ''} ${isPier ? 'is-pier' : ''} ${isRegional ? 'is-regional-station' : ''} ${isOrigin ? 'is-origin' : ''} ${isSelected ? 'is-selected' : ''}" style="--ring-color: ${ringColor}">
          <span class="station-dot">${getStationKindSvg(station.kind ?? 'standard')}</span>
          ${showStationLabels ? `<span class="station-queue-badge" style="display:none">0</span><span class="station-label">${isTerminal ? '⇄ ' : ''}${escapeHtml(station.name)}${modesTag ? ` · ${escapeHtml(modesTag)}` : ''}</span>` : ''}
        </div>
      `;

      const isStationDraggable =
        tool === 'select' || tool === 'connect' || tool === 'station';

      const marker = L.marker([station.lat, station.lng], {
        icon: L.divIcon({
          className: 'station-div-icon',
          html: iconHtml,
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        }),
        draggable: isStationDraggable,
        zIndexOffset: isOrigin || isSelected ? 600 : 300,
      });

      if (isStationDraggable) {
        marker.on('dragstart', () => {
          previewLayer.clearLayers();
        });

        marker.on('drag', () => {
          const pos = marker.getLatLng();
          const bindings = segmentBindingsByStation.get(station.id);
          if (!bindings) return;
          for (const b of bindings) {
            const fromSt = stationsById.get(b.fromId);
            const toSt = stationsById.get(b.toId);
            if (!fromSt || !toSt) continue;
            const fromCoord =
              b.fromId === station.id
                ? { lat: pos.lat + b.perpLat, lng: pos.lng + b.perpLng }
                : { lat: fromSt.lat + b.perpLat, lng: fromSt.lng + b.perpLng };
            const toCoord =
              b.toId === station.id
                ? { lat: pos.lat + b.perpLat, lng: pos.lng + b.perpLng }
                : { lat: toSt.lat + b.perpLat, lng: toSt.lng + b.perpLng };
            const nextLatLngs: L.LatLngExpression[] = buildSmoothSegmentPoints(
              fromCoord,
              toCoord,
              b.waypoints.map(
                ([wLat, wLng]) => [wLat + b.perpLat, wLng + b.perpLng] as [number, number]
              )
            ).map((p) => [p.lat, p.lng] as [number, number]);
            for (const poly of b.polys) {
              poly.setLatLngs(nextLatLngs);
            }
          }
        });

        marker.on('dragend', () => {
          const pos = marker.getLatLng();
          propsRef.current.onMoveStation?.(station.id, pos.lat, pos.lng);
        });
      }

      const kindLabel = getStationKindLabel(lang, station.kind ?? 'standard');
      marker.bindTooltip(
        `<strong>${escapeHtml(station.name)}</strong><br/>${escapeHtml(kindLabel)}${modesTag ? ` (${escapeHtml(modesTag)})` : ''}`,
        { direction: 'top', offset: [0, -10] }
      );

      marker.on('click', (e: L.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(e);
        propsRef.current.onStationClick(station.id);
      });

      // Preview connection line on hover when in connect mode
      if (tool === 'connect' && connectOrigin && connectOrigin.id !== station.id) {
        marker.on('mouseover', () => {
          previewLayer.clearLayers();
          const mode = propsRef.current.activeLine?.mode ?? 'metro';
          const hoverWps =
            pendingWaypoints.length > 0
              ? pendingWaypoints
              : defaultOctilinear
                ? buildOctilinearWaypoints(connectOrigin, station)
                : [];
          const previewPoints = buildSmoothSegmentPoints(connectOrigin, station, hoverWps);
          const dist = Math.max(0.05, polylineDistanceKm(previewPoints));
          const costFactor = getSegmentPoiCostFactor(connectOrigin, station, activeElevation);
          const cost = calculateSegmentCostMillions(
            dist,
            activeElevation,
            mode,
            costFactor,
            propsRef.current.activeLine?.intercityTier
          );
          const elevLabelText = getElevationLabel(lang, activeElevation, 'full');

          const preview = L.polyline(
            previewPoints.map((p) => [p.lat, p.lng] as [number, number]),
            {
              color: propsRef.current.activeLine?.color ?? '#f59e0b',
              weight: 4,
              dashArray: activeElevation === 'underground' ? '8, 6' : '4, 6',
              opacity: 0.85,
            }
          ).addTo(previewLayer);

          preview
            .bindTooltip(
              `<strong>${connectOrigin.name} ⇄ ${station.name}</strong><br/>${elevLabelText} • ${dist.toFixed(2)} km • R$ ${cost.toFixed(1)} mi`,
              { permanent: true, direction: 'top', className: 'preview-tooltip' }
            )
            .openTooltip();
        });

        marker.on('mouseout', () => {
          previewLayer.clearLayers();
        });
      }

      marker.addTo(stationsLayer);
      stationMarkersRef.current.set(station.id, marker);
    }

    // Highlight simulated A -> B route if provided
    if (highlightedRouteStationIds.length >= 2) {
      const routeLatLngs: L.LatLngExpression[] = [];
      for (const sid of highlightedRouteStationIds) {
        const st = stationsById.get(sid);
        if (st) routeLatLngs.push([st.lat, st.lng]);
      }
      if (routeLatLngs.length >= 2) {
        L.polyline(routeLatLngs, {
          color: '#34d399',
          weight: 9,
          opacity: 0.55,
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(previewLayer);
      }
    }

    // Preview pending manual curve waypoints when connecting stations
    if (tool === 'connect' && connectFromStationId && pendingWaypoints.length > 0) {
      const origin = stationsById.get(connectFromStationId);
      if (origin) {
        const pts: L.LatLngExpression[] = [
          [origin.lat, origin.lng],
          ...pendingWaypoints,
        ];
        L.polyline(pts, {
          color: '#38bdf8',
          weight: 3,
          dashArray: '6, 6',
          opacity: 0.9,
        }).addTo(previewLayer);

        for (const wp of pendingWaypoints) {
          L.circleMarker(wp, {
            radius: 4.5,
            color: '#0f172a',
            weight: 1.5,
            fillColor: '#38bdf8',
            fillOpacity: 1,
            interactive: false,
          }).addTo(previewLayer);
        }
      }
    }
    // Interactive segment curve editing handles in Select/Edit mode
    if (tool === 'select' && selectedSegment) {
      const selLine = lines.find((l) => l.id === selectedSegment.lineId);
      const selSeg = selLine?.segments.find((s) => s.id === selectedSegment.segmentId);
      const fromSt = selSeg ? stationsById.get(selSeg.fromStationId) : undefined;
      const toSt = selSeg ? stationsById.get(selSeg.toStationId) : undefined;
      if (selLine && selSeg && fromSt && toSt) {
        const wps: Array<[number, number]> = selSeg.waypoints ? [...selSeg.waypoints] : [];
        const fullPts: Array<[number, number]> = [
          [fromSt.lat, fromSt.lng],
          ...wps,
          [toSt.lat, toSt.lng],
        ];
        const selBinding = segmentBindingsBySegId.get(selSeg.id);

        const highlightLine = L.polyline(
          buildSmoothSegmentPoints(fromSt, toSt, wps).map(
            (p) => [p.lat, p.lng] as [number, number]
          ),
          {
            color: '#38bdf8',
            weight: 10,
            opacity: 0.4,
            lineCap: 'round',
          }
        ).addTo(previewLayer);

        const updateLiveSegmentGeometry = (liveWps: Array<[number, number]>) => {
          const smoothHighlight = buildSmoothSegmentPoints(fromSt, toSt, liveWps).map(
            (p) => [p.lat, p.lng] as [number, number]
          );
          highlightLine.setLatLngs(smoothHighlight);
          if (selBinding) {
            const pLat = selBinding.perpLat;
            const pLng = selBinding.perpLng;
            const smoothTrack = buildSmoothSegmentPoints(
              { lat: fromSt.lat + pLat, lng: fromSt.lng + pLng },
              { lat: toSt.lat + pLat, lng: toSt.lng + pLng },
              liveWps.map(([wLat, wLng]) => [wLat + pLat, wLng + pLng] as [number, number])
            ).map((p) => [p.lat, p.lng] as [number, number]);
            for (const poly of selBinding.polys) {
              poly.setLatLngs(smoothTrack);
            }
          }
        };

        // Draggable handles on existing waypoints (dblclick or right-click removes)
        wps.forEach((wp, idx) => {
          const handleIcon = L.divIcon({
            className: 'waypoint-handle-icon',
            html: '<div class="waypoint-handle"></div>',
            iconSize: [16, 16],
            iconAnchor: [8, 8],
          });
          const m = L.marker(wp, {
            icon: handleIcon,
            draggable: true,
            zIndexOffset: 950,
          }).addTo(previewLayer);

          m.bindTooltip(
            lang === 'en'
              ? 'Drag closer to either station to adjust curve • Double-click removes'
              : 'Arraste para aproximar/afastar das estações • Duplo clique remove',
            {
              direction: 'top',
              offset: [0, -8],
            }
          );

          m.on('drag', () => {
            const pos = m.getLatLng();
            const liveWps = wps.map((p, i) =>
              i === idx ? ([pos.lat, pos.lng] as [number, number]) : p
            );
            updateLiveSegmentGeometry(liveWps);
          });

          m.on('dragend', () => {
            const pos = m.getLatLng();
            const nextWps = [...wps];
            nextWps[idx] = [pos.lat, pos.lng];
            propsRef.current.onUpdateSegmentWaypoints?.(selLine.id, selSeg.id, nextWps);
          });

          const removeWp = (ev: L.LeafletMouseEvent) => {
            L.DomEvent.stopPropagation(ev);
            const nextWps = wps.filter((_, i) => i !== idx);
            propsRef.current.onUpdateSegmentWaypoints?.(selLine.id, selSeg.id, nextWps);
          };
          m.on('dblclick', removeWp);
          m.on('contextmenu', removeWp);
        });

        // "+" midpoint handles (click or drag out directly to pull a new curve)
        for (let i = 0; i < fullPts.length - 1; i++) {
          const midLat = (fullPts[i][0] + fullPts[i + 1][0]) / 2;
          const midLng = (fullPts[i][1] + fullPts[i + 1][1]) / 2;
          const addIcon = L.divIcon({
            className: 'waypoint-handle-icon',
            html: '<div class="waypoint-add-handle">+</div>',
            iconSize: [16, 16],
            iconAnchor: [8, 8],
          });
          const addMarker = L.marker([midLat, midLng], {
            icon: addIcon,
            draggable: true,
            zIndexOffset: 920,
          }).addTo(previewLayer);
          addMarker.bindTooltip(
            lang === 'en'
              ? 'Click or drag to bend the track'
              : 'Clique ou arraste para curvar o trecho',
            {
              direction: 'top',
              offset: [0, -8],
            }
          );
          addMarker.on('drag', () => {
            const pos = addMarker.getLatLng();
            const liveWps = [...wps];
            liveWps.splice(i, 0, [pos.lat, pos.lng]);
            updateLiveSegmentGeometry(liveWps);
          });
          addMarker.on('dragend', () => {
            const pos = addMarker.getLatLng();
            const nextWps = [...wps];
            nextWps.splice(i, 0, [pos.lat, pos.lng]);
            propsRef.current.onUpdateSegmentWaypoints?.(selLine.id, selSeg.id, nextWps);
          });
          addMarker.on('click', (ev: L.LeafletMouseEvent) => {
            L.DomEvent.stopPropagation(ev);
            const nextWps = [...wps];
            nextWps.splice(i, 0, [midLat, midLng]);
            propsRef.current.onUpdateSegmentWaypoints?.(selLine.id, selSeg.id, nextWps);
          });
        }
      }
    }
  }, [
    stations,
    lines,
    connectFromStationId,
    selectedStationId,
    selectedSegment,
    tool,
    activeElevation,
    highlightedRouteStationIds,
    pendingWaypoints,
    defaultOctilinear,
    showStationLabels,
    lang,
  ]);

  // Render hexagonal demographic density layer up to 100km from city center
  useEffect(() => {
    const heatmapLayer = heatmapLayerRef.current;
    const map = mapRef.current;
    if (!heatmapLayer) return;
    heatmapLayer.clearLayers();

    if (!mapLayers.showDemandHeatmap) return;

    const curZoom = map ? map.getZoom() : 13;
    const mapBounds = map ? map.getBounds() : undefined;
    const cells = computeHexDensityGrid({
      city: currentCity,
      stations,
      lines,
      simMonthsElapsed,
      edgeKm: getAdaptiveHexEdgeKm(curZoom),
      maxRadiusKm: 100,
      bounds: mapBounds
        ? {
            south: mapBounds.getSouth(),
            north: mapBounds.getNorth(),
            west: mapBounds.getWest(),
            east: mapBounds.getEast(),
          }
        : undefined,
    });
    const renderer = hexCanvasRendererRef.current ?? undefined;
    const isEn = lang === 'en';

    for (const cell of cells) {
      const poly = L.polygon(cell.vertices, {
        renderer,
        stroke: true,
        color: cell.color,
        weight: 0.8,
        opacity: 0.34,
        fillColor: cell.color,
        fillOpacity: cell.fillOpacity,
        interactive: true,
      });

      const todLine =
        cell.todBoostPct > 0
          ? `<br/>${isEn ? 'Transit TOD boost' : 'Adensamento TOD'}: <strong>+${cell.todBoostPct}%</strong>`
          : '';
      const extLine =
        cell.externalBoostPct > 0
          ? `<br/>${isEn ? 'Regional/HSR boost' : 'Impulso Regional/TAV'}: <strong>+${cell.externalBoostPct}%</strong>`
          : '';
      poly.bindTooltip(
        `<strong>~${cell.densityPerKm2.toLocaleString(isEn ? 'en-US' : 'pt-BR')} ${isEn ? 'pop/km²' : 'hab/km²'}</strong>${todLine}${extLine}`,
        { sticky: true }
      );

      poly.on('click', (e: L.LeafletMouseEvent) => {
        if (propsRef.current.tool === 'station') {
          L.DomEvent.stopPropagation(e);
          propsRef.current.onMapClickAddStation(e.latlng.lat, e.latlng.lng);
        } else if (
          propsRef.current.tool === 'connect' &&
          propsRef.current.connectFromStationId &&
          propsRef.current.onMapAddWaypoint
        ) {
          L.DomEvent.stopPropagation(e);
          propsRef.current.onMapAddWaypoint(e.latlng.lat, e.latlng.lng);
        }
      });

      poly.addTo(heatmapLayer);
    }
  }, [mapLayers.showDemandHeatmap, currentCity, stations, lines, simMonthsElapsed, viewportRev, lang]);

  // Smooth bi-directional train animation loop + real-time station queues & line stats
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let lastHudSyncTs = 0;
    let simTimeSec = 0;

    const tick = (now: number) => {
      const dtSec = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;

      const {
        currentCity: curCity,
        lines: curLines,
        stations: curStations,
        simSpeed: curSpeed,
        simMonthsElapsed: curSimMonths,
        tariffConfig: curTariff,
        operatingSchedules: curSchedules,
        showStationLabels: curShowLabels,
        activeEvent: curEvent,
        mapLayers: curMapLayers,
        onLiveStatsUpdate: emitStats,
      } = propsRef.current;

      if (curSpeed > 0) {
        simTimeSec += dtSec * curSpeed;
        const simMinPerSec = getSimMinutesPerRealSecond(curSpeed);
        yearMinutesRef.current =
          (yearMinutesRef.current + dtSec * simMinPerSec) % MINUTES_PER_YEAR;
      }

      const snapshot = computeSimulationSnapshot(
        curLines,
        curStations,
        simTimeSec,
        curCity,
        curTariff,
        yearMinutesRef.current,
        curEvent,
        curSchedules,
        stationBacklogRef.current,
        vehicleStatesRef.current,
        curSimMonths
      );
      if (curSpeed > 0) {
        stationBacklogRef.current = snapshot.nextStationBacklog;
        vehicleStatesRef.current = snapshot.nextVehicleStates;
      }

      // Update waiting passenger badges & hover tooltip on station pins
      const stationsById = new Map<string, Station>();
      for (const s of curStations) stationsById.set(s.id, s);

      for (const [stationId, marker] of stationMarkersRef.current.entries()) {
        const queue = snapshot.stationQueues[stationId];
        const st = stationsById.get(stationId);
        if (st) {
          const curLang = propsRef.current.lang;
          const kindLabel = getStationKindLabel(curLang, st.kind ?? 'standard');
          const waitText =
            queue && queue.waitingCount > 0
              ? curLang === 'en'
                ? `<br/>${queue.waitingCount} waiting to board`
                : `<br/>${queue.waitingCount} esperando embarque`
              : '';
          marker.setTooltipContent(`<strong>${escapeHtml(st.name)}</strong><br/>${escapeHtml(kindLabel)}${waitText}`);
        }

        const el = marker.getElement();
        if (!el) continue;
        const pin = el.querySelector('.station-pin') as HTMLElement | null;
        if (!pin) continue;

        if (!queue || queue.waitingCount === 0) {
          pin.classList.remove('queue-high', 'queue-critical');
        } else {
          pin.classList.toggle('queue-high', queue.demandLevel === 'high');
          pin.classList.toggle('queue-critical', queue.demandLevel === 'critical');
        }

        if (curShowLabels) {
          const badge = el.querySelector('.station-queue-badge') as HTMLElement | null;
          if (badge) {
            if (!queue || queue.waitingCount === 0) {
              badge.style.display = 'none';
            } else {
              badge.style.display = 'inline-flex';
              badge.textContent = `${queue.waitingCount}`;
              badge.className = `station-queue-badge level-${queue.demandLevel}`;
            }
          }
        }
      }

      if (emitStats && now - lastHudSyncTs >= 650) {
        lastHudSyncTs = now;
        emitStats(snapshot);
      }

      // Render critical crowding alerts (>85% / critical queue) & multimodal transfer flow rings
      const alertsLayer = alertsLayerRef.current;
      if (alertsLayer) {
        const desiredRings = new Map<string, { lat: number; lng: number; kind: 'critical' | 'transfer' }>();
        for (const st of curStations) {
          const queue = snapshot.stationQueues[st.id];
          if (!queue) continue;
          if (curMapLayers.showCriticalAlerts && queue.demandLevel === 'critical') {
            desiredRings.set(st.id, { lat: st.lat, lng: st.lng, kind: 'critical' });
          } else if (
            curMapLayers.showTransferFlow &&
            curSpeed > 0 &&
            (queue.integratedModesCount >= 2 || (queue.isTerminal && queue.waitingCount > 0))
          ) {
            desiredRings.set(st.id, { lat: st.lat, lng: st.lng, kind: 'transfer' });
          }
        }

        for (const [sid, marker] of alertMarkersRef.current.entries()) {
          if (!desiredRings.has(sid)) {
            alertsLayer.removeLayer(marker);
            alertMarkersRef.current.delete(sid);
          }
        }

        for (const [sid, info] of desiredRings.entries()) {
          const existing = alertMarkersRef.current.get(sid);
          const cls =
            info.kind === 'critical' ? 'map-critical-ring' : 'map-transfer-ring';
          if (!existing) {
            const icon = L.divIcon({
              className: 'map-ring-icon',
              html: `<div class="${cls}"></div>`,
              iconSize: [38, 38],
              iconAnchor: [19, 19],
            });
            const m = L.marker([info.lat, info.lng], {
              icon,
              interactive: false,
              zIndexOffset: 400,
            }).addTo(alertsLayer);
            alertMarkersRef.current.set(sid, m);
          } else {
            const el = existing.getElement();
            const ring = el?.firstElementChild as HTMLElement | null;
            if (ring && ring.className !== cls) {
              ring.className = cls;
            }
          }
        }
      }

      const trainsLayer = trainsLayerRef.current;
      if (trainsLayer) {
        const activeTrains = snapshot.trains;
        const activeIds = new Set(activeTrains.map((t) => t.id));

        // Remove stale train markers
        for (const [id, marker] of trainMarkersRef.current.entries()) {
          if (!activeIds.has(id)) {
            trainsLayer.removeLayer(marker);
            trainMarkersRef.current.delete(id);
            trainSpriteSigRef.current.delete(id);
          }
        }

        // Update or create train markers with distinct 2D mode sprites
        for (const train of activeTrains) {
          let marker = trainMarkersRef.current.get(train.id);
          const dirArrow = train.direction === 'forward' ? '▸' : '◂';
          const sig = getVehicleSpriteSignature(train);

          if (!marker) {
            const icon = L.divIcon({
              className: 'train-div-icon',
              html: buildVehicleSpriteHtml(train),
              iconSize: [52, 24],
              iconAnchor: [26, 12],
            });

            marker = L.marker([train.lat, train.lng], {
              icon,
              zIndexOffset: 900,
              interactive: true,
            });
            marker.bindTooltip('', { direction: 'top', offset: [0, -10] });
            marker.bindPopup('', { offset: [0, -10] });
            marker.addTo(trainsLayer);
            trainMarkersRef.current.set(train.id, marker);
            trainSpriteSigRef.current.set(train.id, sig);
          } else {
            marker.setLatLng([train.lat, train.lng]);
            if (trainSpriteSigRef.current.get(train.id) !== sig) {
              marker.setIcon(
                L.divIcon({
                  className: 'train-div-icon',
                  html: buildVehicleSpriteHtml(train),
                  iconSize: [52, 24],
                  iconAnchor: [26, 12],
                })
              );
              trainSpriteSigRef.current.set(train.id, sig);
            }
            const el = marker.getElement();
            if (el) {
              const badge = el.querySelector('.train-badge') as HTMLElement | null;
              const rot = el.querySelector('.veh-rotator') as HTMLElement | null;
              if (badge) {
                badge.className = `train-badge veh-wrap ${train.elevation} ${train.isDwelling ? 'dwelling' : ''} ${train.isCompact ? 'compact' : ''}`;
              }
              if (rot) {
                rot.style.transform = `rotate(${Math.round(train.bearing - 90)}deg)`;
              }
            }
          }

          const curLang = propsRef.current.lang;
          const elevLabel = getElevationLabel(curLang, train.elevation, 'full');
          const modeLabel = getModeLabel(curLang, train.mode, 'short');
          const status = train.isDwelling
            ? curLang === 'en'
              ? `Boarding at ${train.nextStationName}`
              : `Embarque em ${train.nextStationName}`
            : curLang === 'en'
              ? `Next: ${train.nextStationName}`
              : `Próx: ${train.nextStationName}`;
          const occPct = Math.round(
            (train.passengersOnBoard / Math.max(1, train.capacity)) * 100
          );
          const paxWord = curLang === 'en' ? 'Passengers' : 'Passageiros';
          const dirWord = curLang === 'en' ? 'Bound for' : 'Sentido';
          const infoHtml = `<strong>${escapeHtml(train.lineCode)} (${escapeHtml(modeLabel)}) ${dirArrow}</strong><br/>${paxWord}: <strong>${train.passengersOnBoard} / ${train.capacity}</strong> (${occPct}%)<br/>${dirWord}: ${escapeHtml(train.terminusName)}<br/>${escapeHtml(status)} • ${escapeHtml(elevLabel)}`;
          marker.setTooltipContent(infoHtml);
          marker.setPopupContent(infoHtml);
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return <div ref={containerRef} className="metro-map-container" />;
}
