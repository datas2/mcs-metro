import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  BarChart3,
  Building2,
  Camera,
  Car,
  CheckCircle2,
  Clock,
  Compass,
  Download,
  FolderOpen,
  Layers,
  Leaf,
  MapPin,
  MousePointer,
  Navigation,
  Pause,
  Play,
  Plus,
  Route,
  Save,
  Search,
  Settings,
  TrainFront,
  Trash2,
  Trophy,
  Undo2,
  Upload,
  Users,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import {
  BUS_VEHICLE_SPECS,
  DEFAULT_OPERATING_SCHEDULES,
  DEFAULT_TARIFF_CONFIG,
  ELEVATION_SPECS,
  INTERCITY_TIER_SPECS,
  LINE_COLORS,
  LINE_MODE_SPECS,
  STATION_KIND_SPECS,
  getMaxFleetPerDirection,
  getVehicleCapacity,
  isModeOperatingNow,
  type BusVehicleType,
  type CityPole,
  type CityPreset,
  type GameNetworkSave,
  type IntercitySpeedTier,
  type LineMode,
  type ModeOperatingSchedule,
  type Station,
  type StationKind,
  type TariffConfig,
  type TrackElevation,
  type TransitLine,
} from '../shared/types';
import { MetroMap, type BaseMapStyle, type MapTool } from './components/MetroMap';
import {
  calculateSegmentCostMillions,
  formatCurrencyMillions,
  haversineDistanceKm,
} from './utils/geo';
import {
  CATCHMENT_RADII,
  estimateStationImpact,
  formatCompactNumber,
  formatRadiusLabel,
  type CatchmentRadiusMeters,
} from './utils/impact';
import { getSegmentPoiCostFactor } from './utils/poiEngine';
import {
  CITY_EVENT_CATALOG,
  evaluateCityGoals,
  type CityEvent,
  type CityEventType,
} from './utils/eventsAndGoals';
import {
  buildGameExportJson,
  buildGeoJsonExport,
  downloadTextFile,
  parseImportedGameJson,
} from './utils/exportImport';
import { findBestTransitRoute } from './utils/pathfinder';
import type { SimulationSnapshot } from './utils/simulation';
import {
  INITIAL_YEAR_MINUTES,
  MINUTES_PER_DAY,
  MONTHS_SHORT,
  WEEKDAYS_FULL,
  WEEKDAYS_SHORT,
  compute24hDemandProfile,
  computeWeeklyDemandProfile,
  getDayOfYearForMonthDay,
  parseYearMinutes,
} from './utils/timeDemand';

const DEFAULT_CITY: CityPreset = {
  id: 'campinas',
  name: 'Campinas',
  state: 'SP',
  center: [-22.9056, -47.0608],
  zoom: 13,
  population: '1,14M hab.',
  populationCount: 1_140_000,
  description:
    'Polo tecnológico e universitário. Ideal para conectar Centro, Barão Geraldo, Taquaral e Viracopos.',
  initialBudgetMillions: 1368,
  profile: {
    carsFleet: '~690 mil automóveis',
    modalSplitCarPct: 54,
    modalSplitTransitPct: 28,
    topography: 'Colinas suaves com vales nos eixos das avenidas',
    mobilityChallenges: [
      'Forte dependência do automóvel nos corredores Norte-Sul e Leste-Oeste',
      'Conexão entre o Centro, Barão Geraldo (Unicamp) e o Aeroporto de Viracopos',
      'Integração dos bairros populosos do Ouro Verde e Campo Grande',
    ],
  },
  poles: [
    {
      id: 'cps-centro',
      name: 'Centro / Terminal Central',
      category: 'centro',
      lat: -22.9056,
      lng: -47.0608,
      populationWeight: 260,
      dailyTripsGenerated: 85000,
      description: 'Núcleo histórico, comércio intenso e principal ponto de integração urbana.',
    },
    {
      id: 'cps-unicamp',
      name: 'Barão Geraldo / Unicamp',
      category: 'universidade',
      lat: -22.8184,
      lng: -47.0647,
      populationWeight: 145,
      dailyTripsGenerated: 62000,
      description: 'Campus universitário, Hospital de Clínicas e polo de alta tecnologia.',
    },
    {
      id: 'cps-ouro-verde',
      name: 'Ouro Verde',
      category: 'terminal',
      lat: -22.9665,
      lng: -47.1292,
      populationWeight: 230,
      dailyTripsGenerated: 68000,
      description: 'Região sudoeste populosa com altíssima demanda por transporte rápido.',
    },
  ],
};

function createId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export default function App() {
  const [cities, setCities] = useState<CityPreset[]>([DEFAULT_CITY]);
  const [currentCity, setCurrentCity] = useState<CityPreset>(DEFAULT_CITY);
  const [mapCenter, setMapCenter] = useState<[number, number]>(DEFAULT_CITY.center);
  const [mapZoom, setMapZoom] = useState<number>(DEFAULT_CITY.zoom);
  const [cityKey, setCityKey] = useState<string>('campinas-init');

  const [saveId, setSaveId] = useState<string>(() => createId('save'));
  const [budgetMillions, setBudgetMillions] = useState<number>(
    DEFAULT_CITY.initialBudgetMillions
  );
  const [stations, setStations] = useState<Station[]>([]);
  const [lines, setLines] = useState<TransitLine[]>([]);

  // Tools & active state
  const [tool, setTool] = useState<MapTool>('station');
  const [newStationKind, setNewStationKind] = useState<StationKind>('standard');
  const [previewMode, setPreviewMode] = useState<LineMode>('metro');
  const [catchmentRadiusMeters, setCatchmentRadiusMeters] =
    useState<CatchmentRadiusMeters>(1000);
  const [activeElevation, setActiveElevation] = useState<TrackElevation>('underground');
  const [activeLineId, setActiveLineId] = useState<string | null>(null);
  const [connectFromStationId, setConnectFromStationId] = useState<string | null>(null);
  const [selectedStationId, setSelectedStationId] = useState<string | null>(null);
  const [simSpeed, setSimSpeed] = useState<number>(1);

  // Map tiles (OpenStreetMap Standard as default)
  const [baseMapStyle, setBaseMapStyle] = useState<BaseMapStyle>('osm');
  const [tracestrackKey, setTracestrackKey] = useState<string>(
    () =>
      localStorage.getItem('mcs_metro_tracestrack_key') ??
      import.meta.env.VITE_TRACESTRACK_KEY ??
      ''
  );
  const [tileWarning, setTileWarning] = useState<string | null>(null);

  // Modals & notifications
  const [showNewMapModal, setShowNewMapModal] = useState<boolean>(false);
  const [showCityDossierModal, setShowCityDossierModal] = useState<boolean>(false);
  const [showFinanceModal, setShowFinanceModal] = useState<boolean>(false);
  const [showTimeModal, setShowTimeModal] = useState<boolean>(false);
  const [timeTab, setTimeTab] = useState<'charts' | 'schedules'>('charts');
  const [operatingSchedules, setOperatingSchedules] = useState<
    Record<LineMode, ModeOperatingSchedule>
  >(() => ({ ...DEFAULT_OPERATING_SCHEDULES }));
  const [showStationLabels, setShowStationLabels] = useState<boolean>(false);
  const [showMetricsModal, setShowMetricsModal] = useState<boolean>(false);
  const [showRouteModal, setShowRouteModal] = useState<boolean>(false);
  const [showEventsModal, setShowEventsModal] = useState<boolean>(false);
  const [showGoalsModal, setShowGoalsModal] = useState<boolean>(false);
  const [photoMode, setPhotoMode] = useState<boolean>(false);
  const [activeEvent, setActiveEvent] = useState<CityEvent | null>(null);
  const [routeOriginId, setRouteOriginId] = useState<string>('');
  const [routeDestId, setRouteDestId] = useState<string>('');
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [metricsTab, setMetricsTab] = useState<'overview' | 'modes' | 'environment'>(
    'overview'
  );
  const [connectionHistory, setConnectionHistory] = useState<
    Array<{ lineId: string; segmentId: string }>
  >([]);
  const [jumpToYearMinutes, setJumpToYearMinutes] = useState<{
    value: number;
    key: number;
  } | null>(null);
  const [tariffConfig, setTariffConfig] = useState<TariffConfig>(() => ({
    ...DEFAULT_TARIFF_CONFIG,
  }));
  const [dossierTab, setDossierTab] = useState<'profile' | 'poles'>('profile');
  const [showSavesModal, setShowSavesModal] = useState<boolean>(false);
  const [showMapSettings, setShowMapSettings] = useState<boolean>(false);
  const [showNewLineModal, setShowNewLineModal] = useState<boolean>(false);
  const [savedMaps, setSavedMaps] = useState<GameNetworkSave[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [hoverCoords, setHoverCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [liveStats, setLiveStats] = useState<SimulationSnapshot | null>(null);
  const [focusTarget, setFocusTarget] = useState<{
    lat: number;
    lng: number;
    label: string;
    key: number;
  } | null>(null);

  // New line form state
  const [newLineName, setNewLineName] = useState('Linha 1 - Azul');
  const [newLineCode, setNewLineCode] = useState('L1');
  const [newLineMode, setNewLineMode] = useState<LineMode>('metro');
  const [newLineColor, setNewLineColor] = useState(LINE_COLORS[0]);
  const [newLineWagons, setNewLineWagons] = useState<number>(6);
  const [newLineBusType, setNewLineBusType] = useState<BusVehicleType>('conventional');
  const [newLineIntercityTier, setNewLineIntercityTier] =
    useState<IntercitySpeedTier>('high');

  // Station rename input
  const [renameValue, setRenameValue] = useState('');

  // Custom city search (Nominatim + Overpass)
  const [citySearchQuery, setCitySearchQuery] = useState('');
  const [citySearchResults, setCitySearchResults] = useState<
    Array<{
      id: string;
      name: string;
      state: string;
      displayName: string;
      lat: number;
      lng: number;
      populationCount?: number;
    }>
  >([]);
  const [isSearchingCity, setIsSearchingCity] = useState(false);
  const [isBuildingCustomCity, setIsBuildingCustomCity] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3400);
    return () => clearTimeout(timer);
  }, [toast]);

  // Fetch cities from Node.js backend
  useEffect(() => {
    fetch('/api/cities')
      .then((res) => res.json())
      .then((data: { cities?: CityPreset[] }) => {
        if (data.cities && data.cities.length > 0) {
          setCities(data.cities);
          const match = data.cities.find((c) => c.id === currentCity.id);
          if (match) setCurrentCity(match);
        }
      })
      .catch(() => {
        // Keep fallback DEFAULT_CITY if offline
      });
  }, []);

  const activeLine = useMemo(
    () => lines.find((l) => l.id === activeLineId) ?? null,
    [lines, activeLineId]
  );

  // Ensure activeElevation is always valid for activeLine's mode
  useEffect(() => {
    if (!activeLine) return;
    const allowed = LINE_MODE_SPECS[activeLine.mode].allowedElevations;
    if (!allowed.includes(activeElevation)) {
      setActiveElevation(allowed[0]);
    }
  }, [activeLine, activeElevation]);

  // Living economy cycle: apply net ticket revenue - fleet operating cost every 12s
  useEffect(() => {
    if (simSpeed === 0 || !liveStats) return;
    const hasActiveLines = lines.some((l) => l.segments.length > 0);
    if (!hasActiveLines) return;

    const intervalMs = Math.max(3000, Math.round(12000 / simSpeed));
    const timer = setInterval(() => {
      setBudgetMillions((prev) =>
        Number(Math.max(0, prev + liveStats.economy.netPerCycleMillions).toFixed(1))
      );
    }, intervalMs);

    return () => clearInterval(timer);
  }, [simSpeed, liveStats, lines]);

  const selectedStation = useMemo(
    () => stations.find((s) => s.id === selectedStationId) ?? null,
    [stations, selectedStationId]
  );

  useEffect(() => {
    if (selectedStation) {
      setRenameValue(selectedStation.name);
    }
  }, [selectedStation]);

  const totalKm = useMemo(
    () =>
      lines.reduce(
        (acc, line) => acc + line.segments.reduce((sAcc, seg) => sAcc + seg.distanceKm, 0),
        0
      ),
    [lines]
  );

  const currentClock = useMemo(
    () => liveStats?.clock ?? parseYearMinutes(INITIAL_YEAR_MINUTES),
    [liveStats]
  );

  const fleetByMode = useMemo(() => {
    const counts: Record<LineMode, number> = {
      metro: 0,
      vlt: 0,
      monorail: 0,
      bus: 0,
      brt: 0,
      trolleybus: 0,
      cable_car: 0,
      ferry: 0,
      intercity: 0,
    };
    for (const line of lines) {
      if (line.segments.length === 0) continue;
      if (
        !isModeOperatingNow(
          operatingSchedules[line.mode],
          currentClock.dayIndex,
          currentClock.hour
        )
      ) {
        continue;
      }
      const qty =
        line.mode === 'bus' ? line.trainsPerDirection : line.trainsPerDirection * 2;
      counts[line.mode] += qty;
    }
    return counts;
  }, [lines, operatingSchedules, currentClock.dayIndex, currentClock.hour]);

  const totalFleetCount = useMemo(
    () =>
      fleetByMode.metro +
      fleetByMode.vlt +
      fleetByMode.monorail +
      fleetByMode.bus +
      fleetByMode.brt +
      fleetByMode.trolleybus +
      fleetByMode.cable_car +
      fleetByMode.ferry +
      fleetByMode.intercity,
    [fleetByMode]
  );

  const kmByMode = useMemo(() => {
    const map: Record<LineMode, number> = {
      metro: 0,
      vlt: 0,
      monorail: 0,
      bus: 0,
      brt: 0,
      trolleybus: 0,
      cable_car: 0,
      ferry: 0,
      intercity: 0,
    };
    for (const line of lines) {
      const sum = line.segments.reduce((a, s) => a + s.distanceKm, 0);
      map[line.mode] += sum;
    }
    return map;
  }, [lines]);

  const stationsBreakdown = useMemo(() => {
    const byKind = {
      bus_stop: 0,
      pier: 0,
      standard: 0,
      regional_station: 0,
      terminal: 0,
    };
    const byMode: Record<LineMode, Set<string>> = {
      metro: new Set(),
      vlt: new Set(),
      monorail: new Set(),
      bus: new Set(),
      brt: new Set(),
      trolleybus: new Set(),
      cable_car: new Set(),
      ferry: new Set(),
      intercity: new Set(),
    };
    for (const st of stations) {
      byKind[st.kind ?? 'standard'] += 1;
    }
    for (const line of lines) {
      if (line.segments.length === 0) continue;
      for (const sid of line.stationIds) {
        byMode[line.mode].add(sid);
      }
    }
    return {
      byKind,
      byMode: {
        metro: byMode.metro.size,
        vlt: byMode.vlt.size,
        monorail: byMode.monorail.size,
        bus: byMode.bus.size,
        brt: byMode.brt.size,
        trolleybus: byMode.trolleybus.size,
        cable_car: byMode.cable_car.size,
        ferry: byMode.ferry.size,
        intercity: byMode.intercity.size,
      },
    };
  }, [stations, lines]);

  const impactByMode = useMemo(() => {
    const cars: Record<LineMode, number> = {
      metro: 0,
      vlt: 0,
      monorail: 0,
      bus: 0,
      brt: 0,
      trolleybus: 0,
      cable_car: 0,
      ferry: 0,
      intercity: 0,
    };
    const co2Saved: Record<LineMode, number> = {
      metro: 0,
      vlt: 0,
      monorail: 0,
      bus: 0,
      brt: 0,
      trolleybus: 0,
      cable_car: 0,
      ferry: 0,
      intercity: 0,
    };
    const co2Cost: Record<LineMode, number> = {
      metro: 0,
      vlt: 0,
      monorail: 0,
      bus: 0,
      brt: 0,
      trolleybus: 0,
      cable_car: 0,
      ferry: 0,
      intercity: 0,
    };
    const stationModes = new Map<string, LineMode[]>();

    for (const line of lines) {
      if (line.segments.length === 0) continue;
      for (const sid of new Set(line.stationIds)) {
        const arr = stationModes.get(sid) ?? [];
        arr.push(line.mode);
        stationModes.set(sid, arr);
      }
    }

    for (const st of stations) {
      const imp =
        st.impact ??
        estimateStationImpact(st.lat, st.lng, currentCity, [], 'underground');
      const modes = stationModes.get(st.id);
      const targetModes: LineMode[] =
        modes && modes.length > 0
          ? Array.from(new Set(modes))
          : [
              st.kind === 'bus_stop'
                ? 'bus'
                : st.kind === 'pier'
                  ? 'ferry'
                  : st.kind === 'regional_station'
                    ? 'intercity'
                    : 'metro',
            ];
      const share = 1 / targetModes.length;
      for (const m of targetModes) {
        cars[m] += Math.round(imp.carsRemovedPerDay * share);
        co2Saved[m] += Math.round(imp.annualCo2SavedTons * share);
        co2Cost[m] += Math.round(imp.constructionCo2Tons * share);
      }
    }
    return { cars, co2Saved, co2Cost };
  }, [stations, lines, currentCity]);

  const effectivePreviewMode: LineMode =
    newStationKind === 'bus_stop'
      ? 'bus'
      : newStationKind === 'pier'
        ? 'ferry'
        : newStationKind === 'regional_station'
          ? 'intercity'
          : previewMode;

  const hoverImpact = useMemo(() => {
    if (tool !== 'station' || !hoverCoords) return null;
    return estimateStationImpact(
      hoverCoords.lat,
      hoverCoords.lng,
      currentCity,
      stations,
      effectivePreviewMode === 'bus' || effectivePreviewMode === 'trolleybus'
        ? 'street'
        : effectivePreviewMode === 'cable_car'
          ? 'aerial'
          : effectivePreviewMode === 'ferry'
            ? 'waterway'
            : effectivePreviewMode === 'monorail'
              ? 'elevated'
              : activeElevation,
      catchmentRadiusMeters,
      effectivePreviewMode,
      newStationKind,
      cities
    );
  }, [
    tool,
    hoverCoords,
    currentCity,
    stations,
    activeElevation,
    catchmentRadiusMeters,
    effectivePreviewMode,
    newStationKind,
    cities,
  ]);

  const networkImpact = useMemo(() => {
    return stations.reduce(
      (acc, st) => {
        const imp =
          st.impact ??
          estimateStationImpact(st.lat, st.lng, currentCity, [], 'underground');
        acc.carsRemoved += imp.carsRemovedPerDay;
        acc.annualCo2Saved += imp.annualCo2SavedTons;
        acc.constructionCo2 += imp.constructionCo2Tons;
        return acc;
      },
      { carsRemoved: 0, annualCo2Saved: 0, constructionCo2: 0 }
    );
  }, [stations, currentCity]);

  const curve24h = useMemo(
    () =>
      compute24hDemandProfile(
        currentClock.dayIndex,
        currentCity,
        stations,
        currentClock.monthIndex
      ),
    [currentClock.dayIndex, currentClock.monthIndex, currentCity, stations]
  );

  const curveWeekly = useMemo(
    () => computeWeeklyDemandProfile(currentCity, stations, currentClock.monthIndex),
    [currentCity, stations, currentClock.monthIndex]
  );

  const populationCoveragePct = useMemo(() => {
    const cityPop = currentCity.populationCount ?? 1_000_000;
    const totalServed = stations.reduce((acc, st) => {
      const imp =
        st.impact ??
        estimateStationImpact(st.lat, st.lng, currentCity, [], 'underground');
      const overlapDiscount = 1 - (imp.overlapPct * 0.7) / 100;
      return acc + imp.population5km * overlapDiscount;
    }, 0);
    return Math.min(100, Math.round((totalServed / Math.max(100_000, cityPop)) * 100));
  }, [stations, currentCity]);

  const handleJumpClock = (
    dayIndex: number,
    hour: number,
    minute = 0,
    monthIndex = currentClock.monthIndex
  ) => {
    // Find a dayOfYear in the target month matching the desired dayIndex (Seg..Dom)
    const baseDoy = getDayOfYearForMonthDay(monthIndex, 1);
    const firstDayIdx = (baseDoy + 3) % 7;
    const offset = (dayIndex - firstDayIdx + 7) % 7;
    const targetDoy = baseDoy + offset;
    setJumpToYearMinutes({
      value: targetDoy * MINUTES_PER_DAY + hour * 60 + minute,
      key: Date.now(),
    });
  };

  const busiestStations = useMemo(() => {
    if (!liveStats) return [];
    return stations
      .map((st) => ({
        station: st,
        queue: liveStats.stationQueues[st.id],
      }))
      .filter((item) => item.queue && item.queue.waitingCount > 0)
      .sort((a, b) => (b.queue?.waitingCount ?? 0) - (a.queue?.waitingCount ?? 0))
      .slice(0, 3);
  }, [liveStats, stations]);

  const handleStartNewCity = (city: CityPreset) => {
    setCurrentCity(city);
    setMapCenter(city.center);
    setMapZoom(city.zoom);
    setCityKey(`${city.id}-${Date.now()}`);
    setSaveId(createId('save'));
    setBudgetMillions(city.initialBudgetMillions);
    setStations([]);
    setLines([]);
    setActiveLineId(null);
    setConnectFromStationId(null);
    setSelectedStationId(null);
    setTool('station');
    setShowNewMapModal(false);
    showToast(`Novo mapa iniciado em ${city.name} (${city.state})!`);
  };

  const handleFocusPole = (pole: CityPole) => {
    setFocusTarget({
      lat: pole.lat,
      lng: pole.lng,
      label: pole.name,
      key: Date.now(),
    });
    setShowCityDossierModal(false);
    setTool('station');
    showToast(`Focando em ${pole.name}. Clique no mapa para posicionar a estação!`);
  };

  const handleAddStation = useCallback(
    (lat: number, lng: number) => {
      const kindSpec = STATION_KIND_SPECS[newStationKind];
      const stationCost = kindSpec.costMillions;
      if (budgetMillions < stationCost) {
        showToast(
          `Orçamento insuficiente para construir ${kindSpec.label} (${formatCurrencyMillions(stationCost)}).`
        );
        return;
      }

      const elevForImpact: TrackElevation =
        effectivePreviewMode === 'bus' || effectivePreviewMode === 'trolleybus'
          ? 'street'
          : effectivePreviewMode === 'cable_car'
            ? 'aerial'
            : effectivePreviewMode === 'ferry'
              ? 'waterway'
              : effectivePreviewMode === 'monorail'
                ? 'elevated'
                : activeElevation;

      const impact = estimateStationImpact(
        lat,
        lng,
        currentCity,
        stations,
        elevForImpact,
        catchmentRadiusMeters,
        effectivePreviewMode,
        newStationKind,
        cities
      );

      const nextNum = stations.length + 1;
      const defaultName =
        newStationKind === 'terminal'
          ? `Terminal ${nextNum}`
          : newStationKind === 'regional_station'
            ? `Est. Regional ${nextNum}`
            : newStationKind === 'pier'
              ? `Atracadouro ${nextNum}`
              : newStationKind === 'bus_stop'
                ? `Ponto ${nextNum}`
                : `Estação ${nextNum}`;

      const newStation: Station = {
        id: createId('st'),
        name: defaultName,
        lat,
        lng,
        kind: newStationKind,
        createdAt: Date.now(),
        impact,
      };

      setStations((prev) => [...prev, newStation]);
      setBudgetMillions((prev) => Number((prev - stationCost).toFixed(2)));
      setSelectedStationId(newStation.id);
      showToast(
        `${newStation.name} criado (-${formatCurrencyMillions(stationCost)} • ${formatCompactNumber(impact.carsRemovedPerDay)} carros/dia fora das ruas)`
      );

      // Silently enrich station with real-world OSM POIs in the background
      fetch('/api/pois/station', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lat, lng }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { poiProfile?: Station['poiProfile'] } | null) => {
          if (!data?.poiProfile) return;
          setStations((prev) =>
            prev.map((s) =>
              s.id === newStation.id ? { ...s, poiProfile: data.poiProfile } : s
            )
          );
        })
        .catch(() => {
          // Silent fallback
        });
    },
    [
      budgetMillions,
      stations,
      newStationKind,
      effectivePreviewMode,
      currentCity,
      activeElevation,
      catchmentRadiusMeters,
      showToast,
    ]
  );

  const handlePromoteToTerminal = (stationId: string) => {
    const upgradeCost = 25;
    if (budgetMillions < upgradeCost) {
      showToast(`Orçamento insuficiente para promover a Terminal (R$ ${upgradeCost} mi).`);
      return;
    }
    setStations((prev) =>
      prev.map((s) =>
        s.id === stationId
          ? {
              ...s,
              kind: 'terminal',
              name: s.name.startsWith('Terminal') ? s.name : `Terminal ${s.name}`,
            }
          : s
      )
    );
    setBudgetMillions((prev) => Number((prev - upgradeCost).toFixed(1)));
    showToast('Estação promovida a Terminal Centralizador (-R$ 25 mi)!');
  };

  const handleSearchCity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (citySearchQuery.trim().length < 2) return;
    setIsSearchingCity(true);
    try {
      const res = await fetch(
        `/api/cities/search?q=${encodeURIComponent(citySearchQuery.trim())}`
      );
      const data = (await res.json()) as {
        results?: typeof citySearchResults;
        error?: string;
      };
      if (!res.ok) {
        showToast(data.error ?? 'Erro ao buscar cidade.');
        setCitySearchResults([]);
      } else {
        setCitySearchResults(data.results ?? []);
      }
    } catch {
      showToast('Falha de rede ao buscar cidade.');
    } finally {
      setIsSearchingCity(false);
    }
  };

  const handleSelectCustomCity = async (result: {
    name: string;
    state: string;
    lat: number;
    lng: number;
    populationCount?: number;
  }) => {
    setIsBuildingCustomCity(true);
    try {
      const res = await fetch('/api/cities/custom', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(result),
      });
      const data = (await res.json()) as { city?: CityPreset };
      if (data.city) {
        handleStartNewCity(data.city);
        setCitySearchResults([]);
        setCitySearchQuery('');
      }
    } catch {
      showToast('Erro ao carregar dados da cidade no OpenStreetMap.');
    } finally {
      setIsBuildingCustomCity(false);
    }
  };

  const ensureLineExistsOrOpenModal = useCallback((): TransitLine | null => {
    if (activeLine) return activeLine;
    if (lines.length > 0) {
      setActiveLineId(lines[0].id);
      return lines[0];
    }
    // Auto-create Line 1 if none exists yet so the flow is frictionless
    const autoLine: TransitLine = {
      id: createId('line'),
      name: 'Linha 1 - Azul',
      code: 'L1',
      color: LINE_COLORS[0],
      mode: 'metro',
      stationIds: [],
      segments: [],
      trainsPerDirection: 1,
      wagons: newLineMode === 'bus' ? undefined : newLineWagons,
      busType: newLineMode === 'bus' ? newLineBusType : undefined,
      intercityTier: newLineMode === 'intercity' ? newLineIntercityTier : undefined,
    };
    setLines([autoLine]);
    setActiveLineId(autoLine.id);
    return autoLine;
  }, [activeLine, lines]);

  const connectStations = useCallback(
    (fromId: string, toId: string, elevation: TrackElevation) => {
      if (fromId === toId) return;

      const fromStation = stations.find((s) => s.id === fromId);
      const toStation = stations.find((s) => s.id === toId);
      if (!fromStation || !toStation) return;

      const targetLine = ensureLineExistsOrOpenModal();
      if (!targetLine) return;

      // Enforce compatibility between StationKind and LineMode
      const fromKind = fromStation.kind ?? 'standard';
      const toKind = toStation.kind ?? 'standard';
      if (
        !STATION_KIND_SPECS[fromKind].allowedModes.includes(targetLine.mode) ||
        !STATION_KIND_SPECS[toKind].allowedModes.includes(targetLine.mode)
      ) {
        const badStation = !STATION_KIND_SPECS[fromKind].allowedModes.includes(
          targetLine.mode
        )
          ? fromStation
          : toStation;
        const badKind = badStation.kind ?? 'standard';
        showToast(
          badKind === 'bus_stop'
            ? `${badStation.name} é um Ponto de Ônibus (exclusivo para Ônibus/BRT).`
            : badKind === 'regional_station'
              ? `${badStation.name} é uma Estação Regional (exclusiva para Trem Regional/TAV).`
              : `${badStation.name} não aceita ${LINE_MODE_SPECS[targetLine.mode].shortLabel}. Use o ponto compatível ou Terminal Centralizador.`
        );
        return;
      }

      // For unidirectional bus lines, allow opposite direction (B -> A) on the same street!
      const alreadyConnected = targetLine.segments.some((seg) =>
        targetLine.mode === 'bus'
          ? seg.fromStationId === fromId && seg.toStationId === toId
          : (seg.fromStationId === fromId && seg.toStationId === toId) ||
            (seg.fromStationId === toId && seg.toStationId === fromId)
      );
      if (alreadyConnected) {
        showToast('Essas estações já estão conectadas nesta linha.');
        setConnectFromStationId(toId);
        return;
      }

      const distanceKm = haversineDistanceKm(fromStation, toStation);
      const poiCostFactor = getSegmentPoiCostFactor(fromStation, toStation, elevation);
      const costMillions = calculateSegmentCostMillions(
        distanceKm,
        elevation,
        targetLine.mode,
        poiCostFactor,
        targetLine.intercityTier
      );

      if (budgetMillions < costMillions) {
        showToast(
          `Orçamento insuficiente: trecho custa ${formatCurrencyMillions(costMillions)}.`
        );
        return;
      }

      // Maintain ordered stationIds along the line
      let updatedStationIds = [...targetLine.stationIds];
      let segFrom = fromId;
      let segTo = toId;
      let prependSegment = false;

      if (targetLine.mode === 'bus') {
        // Bus lines are strictly unidirectional: A -> B -> C -> ... -> F -> A (if circular)
        if (updatedStationIds.length === 0) {
          updatedStationIds = [fromId, toId];
        } else {
          const firstId = updatedStationIds[0];
          const lastId = updatedStationIds[updatedStationIds.length - 1];
          const isAlreadyClosed =
            updatedStationIds.length >= 3 && firstId === lastId;

          if (isAlreadyClosed) {
            showToast(
              'Esta linha circular de ônibus já está fechada. Desfaça o último trecho para editar.'
            );
            return;
          }

          if (fromId !== lastId) {
            const lastSt = stations.find((s) => s.id === lastId);
            showToast(
              `Linha de ônibus segue sentido único a partir de ${lastSt?.name ?? 'última parada'}.`
            );
            setConnectFromStationId(lastId);
            return;
          }

          // Strictly append: segFrom = lastId, segTo = toId (even if toId === firstId to close loop)
          updatedStationIds.push(toId);
        }
      } else {
        if (updatedStationIds.length === 0) {
          updatedStationIds = [fromId, toId];
        } else {
          const lastId = updatedStationIds[updatedStationIds.length - 1];
          const firstId = updatedStationIds[0];
          if (fromId === lastId) {
            updatedStationIds.push(toId);
          } else if (fromId === firstId) {
            updatedStationIds.unshift(toId);
            segFrom = toId;
            segTo = fromId;
            prependSegment = true;
          } else if (toId === lastId) {
            updatedStationIds.push(fromId);
            segFrom = toId;
            segTo = fromId;
          } else {
            // Branch / extension from last station
            updatedStationIds.push(toId);
          }
        }
      }

      const newSegment = {
        id: createId('seg'),
        fromStationId: segFrom,
        toStationId: segTo,
        elevation,
        distanceKm,
        costMillions,
      };

      setLines((prev) =>
        prev.map((l) => {
          if (l.id !== targetLine.id) return l;
          const nextSegments = prependSegment
            ? [newSegment, ...l.segments]
            : [...l.segments, newSegment];
          return {
            ...l,
            stationIds: updatedStationIds,
            segments: nextSegments,
          };
        })
      );

      setBudgetMillions((prev) => Number((prev - costMillions).toFixed(1)));
      setConnectionHistory((prev) => [
        ...prev,
        { lineId: targetLine.id, segmentId: newSegment.id },
      ]);
      // Recompute connected stations' impact using the actual line mode & elevation
      setStations((prev) =>
        prev.map((s) => {
          if (s.id !== fromId && s.id !== toId) return s;
          return {
            ...s,
            impact: estimateStationImpact(
              s.lat,
              s.lng,
              currentCity,
              prev.filter((o) => o.id !== s.id),
              elevation,
              catchmentRadiusMeters,
              targetLine.mode,
              s.kind ?? 'standard',
              cities
            ),
          };
        })
      );
      const closedLoopNow =
        targetLine.mode === 'bus' &&
        updatedStationIds.length >= 3 &&
        updatedStationIds[0] === updatedStationIds[updatedStationIds.length - 1];
      setConnectFromStationId(closedLoopNow ? null : toId);
      showToast(
        closedLoopNow
          ? `${targetLine.code}: Circuito circular fechado em ${toStation.name}!`
          : `${targetLine.code}: ${fromStation.name} ${targetLine.mode === 'bus' ? '→' : '⇄'} ${toStation.name} (${ELEVATION_SPECS[elevation].shortLabel}, ${distanceKm.toFixed(2)} km)`
      );
    },
    [stations, ensureLineExistsOrOpenModal, budgetMillions, showToast]
  );

  const handleStationClick = useCallback(
    (stationId: string) => {
      if (tool === 'connect') {
        if (!connectFromStationId) {
          setConnectFromStationId(stationId);
          const st = stations.find((s) => s.id === stationId);
          if (st) showToast(`Origem selecionada: ${st.name}. Clique na estação de destino.`);
        } else if (connectFromStationId === stationId) {
          setConnectFromStationId(null);
        } else {
          connectStations(connectFromStationId, stationId, activeElevation);
        }
      } else {
        setSelectedStationId(stationId);
      }
    },
    [tool, connectFromStationId, stations, connectStations, activeElevation, showToast]
  );

  const handleRenameStation = () => {
    if (!selectedStationId || !renameValue.trim()) return;
    setStations((prev) =>
      prev.map((s) => (s.id === selectedStationId ? { ...s, name: renameValue.trim() } : s))
    );
    showToast('Nome da estação atualizado.');
  };

  const handleDeleteStation = (stationId: string) => {
    const usedInLine = lines.some((l) => l.stationIds.includes(stationId));
    if (usedInLine) {
      showToast('Remova os trechos ligados a esta estação antes de excluí-la.');
      return;
    }
    setStations((prev) => prev.filter((s) => s.id !== stationId));
    if (selectedStationId === stationId) setSelectedStationId(null);
    if (connectFromStationId === stationId) setConnectFromStationId(null);
    const st = stations.find((s) => s.id === stationId);
    const refund = STATION_KIND_SPECS[st?.kind ?? 'standard'].refundMillions;
    setBudgetMillions((prev) => Number((prev + refund).toFixed(1)));
  };

  const handleCreateLine = (e: React.FormEvent) => {
    e.preventDefault();
    const spec = LINE_MODE_SPECS[newLineMode];
    const setupCost = spec.implementationCostMillions;
    if (budgetMillions < setupCost) {
      showToast(
        `Orçamento insuficiente para implementar ${spec.shortLabel} (${formatCurrencyMillions(setupCost)}).`
      );
      return;
    }

    const created: TransitLine = {
      id: createId('line'),
      name: newLineName.trim() || `${spec.shortLabel} ${lines.length + 1}`,
      code:
        newLineCode.trim().toUpperCase() ||
        `${spec.defaultPrefix}${lines.length + 1}`,
      color: newLineColor,
      mode: newLineMode,
      stationIds: [],
      segments: [],
      trainsPerDirection: 1,
      wagons: newLineMode === 'bus' ? undefined : newLineWagons,
      busType: newLineMode === 'bus' ? newLineBusType : undefined,
      intercityTier: newLineMode === 'intercity' ? newLineIntercityTier : undefined,
    };
    setLines((prev) => [...prev, created]);
    setBudgetMillions((prev) => Number((prev - setupCost).toFixed(2)));
    setActiveLineId(created.id);
    setActiveElevation(spec.allowedElevations[0]);
    setShowNewLineModal(false);
    setTool('connect');

    const nextIdx = lines.length + 1;
    setNewLineName(`Linha ${nextIdx + 1}`);
    setNewLineCode(`${spec.defaultPrefix}${nextIdx + 1}`);
    setNewLineColor(LINE_COLORS[nextIdx % LINE_COLORS.length]);
    showToast(
      `${created.code} (${spec.shortLabel}) criada (-${formatCurrencyMillions(setupCost)} implantação)!`
    );
  };

  const handleUndoLastSegment = (lineId: string) => {
    const line = lines.find((l) => l.id === lineId);
    if (!line || line.segments.length === 0) return;
    const removed = line.segments[line.segments.length - 1];
    const remainingSegs = line.segments.slice(0, -1);

    const nextStationIds =
      remainingSegs.length === 0
        ? []
        : [remainingSegs[0].fromStationId, ...remainingSegs.map((s) => s.toStationId)];

    setLines((prev) =>
      prev.map((l) =>
        l.id === lineId
          ? { ...l, segments: remainingSegs, stationIds: nextStationIds }
          : l
      )
    );
    setBudgetMillions((prev) => Number((prev + removed.costMillions * 0.8).toFixed(1)));
    setConnectionHistory((prev) =>
      prev.filter((item) => item.segmentId !== removed.id)
    );
    showToast('Último trecho desfeito (reembolso de 80%).');
  };

  const handleGlobalUndoConnection = useCallback(() => {
    if (connectionHistory.length > 0) {
      const last = connectionHistory[connectionHistory.length - 1];
      const line = lines.find((l) => l.id === last.lineId);
      if (line && line.segments.some((s) => s.id === last.segmentId)) {
        const segIdx = line.segments.findIndex((s) => s.id === last.segmentId);
        const removed = line.segments[segIdx];
        const remainingSegs = line.segments.filter((s) => s.id !== last.segmentId);
        const nextStationIds =
          remainingSegs.length === 0
            ? []
            : [remainingSegs[0].fromStationId, ...remainingSegs.map((s) => s.toStationId)];

        setLines((prev) =>
          prev.map((l) =>
            l.id === line.id
              ? { ...l, segments: remainingSegs, stationIds: nextStationIds }
              : l
          )
        );
        setConnectionHistory((prev) => prev.slice(0, -1));
        setBudgetMillions((prev) =>
          Number((prev + removed.costMillions * 0.8).toFixed(1))
        );
        setConnectFromStationId(
          nextStationIds.length > 0
            ? nextStationIds[nextStationIds.length - 1]
            : null
        );
        showToast(
          `Conexão desfeita em ${line.code} (Ctrl+Z • reembolso de 80%).`
        );
        return;
      }
    }

    // Fallback: undo last segment of activeLine if history stack is empty (e.g., loaded save)
    if (activeLine && activeLine.segments.length > 0) {
      handleUndoLastSegment(activeLine.id);
    }
  }, [connectionHistory, lines, activeLine, showToast]);

  const simulatedRoute = useMemo(() => {
    if (!showRouteModal || !routeOriginId || !routeDestId) return null;
    return findBestTransitRoute(
      routeOriginId,
      routeDestId,
      stations,
      lines,
      tariffConfig
    );
  }, [showRouteModal, routeOriginId, routeDestId, stations, lines, tariffConfig]);

  const cityGoals = useMemo(
    () =>
      evaluateCityGoals({
        city: currentCity,
        stations,
        lines,
        carsRemovedPerDay: networkImpact.carsRemoved,
        coveragePct: populationCoveragePct,
      }),
    [currentCity, stations, lines, networkImpact.carsRemoved, populationCoveragePct]
  );

  const completedGoalsCount = useMemo(
    () => cityGoals.filter((g) => g.completed).length,
    [cityGoals]
  );

  // Automatic periodic city events (every ~70s when running & lines exist)
  useEffect(() => {
    if (simSpeed === 0 || lines.every((l) => l.segments.length === 0)) return;
    const timer = setInterval(() => {
      setActiveEvent((prev) => {
        if (prev) return null; // Clear current event after a cycle
        const keys = Object.keys(CITY_EVENT_CATALOG) as CityEventType[];
        const picked = CITY_EVENT_CATALOG[keys[Math.floor(Math.random() * keys.length)]];
        showToast(`Evento na cidade: ${picked.title}!`);
        return picked;
      });
    }, Math.max(20000, Math.round(70000 / simSpeed)));
    return () => clearInterval(timer);
  }, [simSpeed, lines, showToast]);

  // Keyboard shortcuts: Ctrl+Z (undo connection), H (photo mode), Escape (exit photo mode)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (inInput) return;
        e.preventDefault();
        handleGlobalUndoConnection();
      } else if (!inInput && e.key.toLowerCase() === 'h') {
        setPhotoMode((p) => !p);
      } else if (e.key === 'Escape' && photoMode) {
        setPhotoMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleGlobalUndoConnection, photoMode]);

  const handleDeleteLine = (lineId: string) => {
    const line = lines.find((l) => l.id === lineId);
    if (!line) return;

    const remainingLines = lines.filter((l) => l.id !== lineId);
    const usedByOtherLines = new Set<string>();
    for (const other of remainingLines) {
      for (const sid of other.stationIds) usedByOtherLines.add(sid);
    }

    const stationsToDelete = new Set(
      line.stationIds.filter((sid) => !usedByOtherLines.has(sid))
    );

    const segmentRefund = line.segments.reduce(
      (acc, s) => acc + s.costMillions * 0.8,
      0
    );
    const stationRefund = stationsToDelete.size * 12;

    setLines(remainingLines);
    if (stationsToDelete.size > 0) {
      setStations((prev) => prev.filter((s) => !stationsToDelete.has(s.id)));
      if (selectedStationId && stationsToDelete.has(selectedStationId)) {
        setSelectedStationId(null);
      }
      if (connectFromStationId && stationsToDelete.has(connectFromStationId)) {
        setConnectFromStationId(null);
      }
    }
    if (activeLineId === lineId) setActiveLineId(null);
    setBudgetMillions((prev) =>
      Number((prev + segmentRefund + stationRefund).toFixed(1))
    );
    showToast(
      `${line.code} e ${stationsToDelete.size} estação(ões) exclusivas removidas.`
    );
  };

  const handleAdjustTrains = (lineId: string, delta: number) => {
    setLines((prev) =>
      prev.map((l) => {
        if (l.id !== lineId) return l;
        const maxPerDir = getMaxFleetPerDirection(l);
        const next = Math.max(1, Math.min(maxPerDir, l.trainsPerDirection + delta));
        return { ...l, trainsPerDirection: next };
      })
    );
  };

  const handleUpdateLineComposition = (
    lineId: string,
    patch: {
      wagons?: number;
      busType?: BusVehicleType;
      intercityTier?: IntercitySpeedTier;
    }
  ) => {
    setLines((prev) =>
      prev.map((l) => (l.id === lineId ? { ...l, ...patch } : l))
    );
  };

  const handleSaveNetwork = async () => {
    const payload: GameNetworkSave = {
      id: saveId,
      name: `${currentCity.name} (${lines.length} linhas, ${stations.length} est.)`,
      cityId: currentCity.id,
      cityName: currentCity.name,
      center: mapCenter,
      zoom: mapZoom,
      budgetMillions,
      stations,
      lines,
      tariffConfig,
      operatingSchedules,
      updatedAt: new Date().toISOString(),
    };

    try {
      const res = await fetch('/api/saves', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error('Save failed');
      showToast('Mapa salvo no servidor Node.js!');
    } catch {
      showToast('Erro ao salvar no servidor.');
    }
  };

  const handleOpenSaves = async () => {
    try {
      const res = await fetch('/api/saves');
      const data = (await res.json()) as { saves?: GameNetworkSave[] };
      setSavedMaps(data.saves ?? []);
      setShowSavesModal(true);
    } catch {
      showToast('Não foi possível carregar os mapas salvos.');
    }
  };

  const handleExportGameJson = () => {
    const content = buildGameExportJson({
      saveId,
      city: currentCity,
      center: mapCenter,
      zoom: mapZoom,
      budgetMillions,
      stations,
      lines,
      tariffConfig,
      operatingSchedules,
    });
    const slug = currentCity.id.replace(/[^a-z0-9-_]/gi, '-');
    downloadTextFile(`${slug}.mcsmetro.json`, content, 'application/json');
    showToast('Jogo exportado em .mcsmetro.json!');
  };

  const handleExportGeoJson = () => {
    const content = buildGeoJsonExport(currentCity.name, stations, lines);
    const slug = currentCity.id.replace(/[^a-z0-9-_]/gi, '-');
    downloadTextFile(`${slug}.geojson`, content, 'application/geo+json');
    showToast('Mapa exportado em GeoJSON!');
  };

  const handleImportGameFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const imported = parseImportedGameJson(text);
      const preset =
        imported.cityPreset ??
        cities.find((c) => c.id === imported.cityId) ??
        DEFAULT_CITY;
      setCurrentCity(preset);
      setSaveId(imported.id);
      setMapCenter(imported.center);
      setMapZoom(imported.zoom);
      setCityKey(`${imported.id}-${Date.now()}`);
      setBudgetMillions(imported.budgetMillions);
      setStations(imported.stations);
      setLines(imported.lines);
      setTariffConfig(imported.tariffConfig ?? { ...DEFAULT_TARIFF_CONFIG });
      setOperatingSchedules(
        imported.operatingSchedules ?? { ...DEFAULT_OPERATING_SCHEDULES }
      );
      setActiveLineId(imported.lines[0]?.id ?? null);
      setConnectFromStationId(null);
      setSelectedStationId(null);
      setShowSavesModal(false);
      showToast(`Arquivo "${file.name}" importado com sucesso!`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Erro ao importar arquivo JSON.'
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleLoadSave = (save: GameNetworkSave) => {
    const preset = cities.find((c) => c.id === save.cityId) ?? DEFAULT_CITY;
    setCurrentCity(preset);
    setSaveId(save.id);
    setMapCenter(save.center);
    setMapZoom(save.zoom);
    setCityKey(`${save.id}-${Date.now()}`);
    setBudgetMillions(save.budgetMillions);
    setStations(save.stations);
    setLines(save.lines);
    setTariffConfig(save.tariffConfig ?? { ...DEFAULT_TARIFF_CONFIG });
    setOperatingSchedules(
      save.operatingSchedules ?? { ...DEFAULT_OPERATING_SCHEDULES }
    );
    setActiveLineId(save.lines[0]?.id ?? null);
    setConnectFromStationId(null);
    setSelectedStationId(null);
    setShowSavesModal(false);
    showToast(`Mapa "${save.name}" carregado!`);
  };

  const handleDeleteSave = async (id: string) => {
    try {
      await fetch(`/api/saves/${id}`, { method: 'DELETE' });
      setSavedMaps((prev) => prev.filter((s) => s.id !== id));
    } catch {
      showToast('Erro ao remover mapa.');
    }
  };

  const handleTileError = useCallback(
    (style: BaseMapStyle) => {
      if (style === 'tracestrack' && !tracestrackKey.trim()) {
        setTileWarning(
          'Tracestrack Topo exige uma API key gratuita em alguns acessos. Você pode inserir sua key nas Configurações do Mapa ou usar OpenTopoMap.'
        );
      }
    },
    [tracestrackKey]
  );

  const handleSaveTracestrackKey = (key: string) => {
    setTracestrackKey(key);
    localStorage.setItem('mcs_metro_tracestrack_key', key);
    setTileWarning(null);
    setBaseMapStyle('tracestrack');
    setShowMapSettings(false);
    showToast('Chave Tracestrack Topo salva!');
  };

  return (
    <div className="app-shell">
      {/* Full-bleed interactive OpenStreetMap */}
      <MetroMap
        center={mapCenter}
        zoom={mapZoom}
        cityKey={cityKey}
        currentCity={currentCity}
        baseMapStyle={baseMapStyle}
        tracestrackKey={tracestrackKey}
        tool={tool}
        catchmentRadiusMeters={catchmentRadiusMeters}
        activeElevation={activeElevation}
        activeLine={activeLine}
        stations={stations}
        lines={lines}
        cityPoles={currentCity.poles}
        focusTarget={focusTarget}
        connectFromStationId={connectFromStationId}
        selectedStationId={selectedStationId}
        simSpeed={simSpeed}
        tariffConfig={tariffConfig}
        operatingSchedules={operatingSchedules}
        showStationLabels={showStationLabels}
        jumpToYearMinutes={jumpToYearMinutes}
        activeEvent={activeEvent}
        highlightedRouteStationIds={
          simulatedRoute?.reachable ? simulatedRoute.stationPathIds : []
        }
        onMapClickAddStation={handleAddStation}
        onMapHoverLatLng={setHoverCoords}
        onStationClick={handleStationClick}
        onViewChange={(c, z) => {
          setMapCenter(c);
          setMapZoom(z);
        }}
        onTileError={handleTileError}
        onLiveStatsUpdate={setLiveStats}
      />

      {photoMode && (
        <button
          className="photo-mode-exit-pill"
          onClick={() => setPhotoMode(false)}
          title="Voltar para os painéis (H ou Esc)"
        >
          <Camera size={14} />
          Sair do Modo Foto (H / Esc)
        </button>
      )}

      {/* Top HUD Bar */}
      {!photoMode && (
      <header className="top-hud">
        <div className="hud-brand">
          <div className="brand-icon">
            <TrainFront size={18} />
          </div>
          <div>
            <div className="brand-title">MCS Metro</div>
            <div className="brand-sub">
              {currentCity.name}, {currentCity.state}
            </div>
          </div>
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => setShowNewMapModal(true)}
            title="Escolher outra cidade ou novo mapa"
          >
            <Building2 size={14} />
            Novo Mapa
          </button>
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => setShowCityDossierModal(true)}
            title="Conhecer perfil urbano e polos da cidade"
          >
            <Compass size={14} />
            Cidade
          </button>
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => setShowMetricsModal(true)}
            title="Painel completo de métricas da cidade e por modal"
          >
            <BarChart3 size={14} />
            Métricas
          </button>
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => setShowFinanceModal(true)}
            title="Central financeira, tarifas e integrações"
          >
            <Wallet size={14} />
            Financeiro
          </button>
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => {
              if (!routeOriginId && stations.length >= 1) setRouteOriginId(stations[0].id);
              if (!routeDestId && stations.length >= 2) setRouteDestId(stations[1].id);
              setShowRouteModal(true);
            }}
            title="Simular trajeto A → B na rede"
          >
            <Navigation size={14} />
            Trajeto
          </button>
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => setShowGoalsModal(true)}
            title="Metas e conquistas da cidade"
          >
            <Trophy size={14} />
            Metas ({completedGoalsCount}/{cityGoals.length})
          </button>
          <button
            className={`btn btn-sm ${activeEvent ? 'btn-event-active' : 'btn-ghost'}`}
            onClick={() => setShowEventsModal(true)}
            title="Eventos especiais na cidade"
          >
            <Zap size={14} />
            {activeEvent ? activeEvent.title : 'Eventos'}
          </button>
        </div>

        <div className="hud-stats">
          <button
            className="stat-pill is-clickable"
            onClick={() => setShowFinanceModal(true)}
            title="Abrir Central Financeira"
          >
            <span className="stat-label">Orçamento</span>
            <span className="stat-val accent">{formatCurrencyMillions(budgetMillions)}</span>
          </button>
          {liveStats && liveStats.economy.totalDailyRiders > 0 && (
            <button
              className="stat-pill is-clickable"
              onClick={() => setShowMetricsModal(true)}
              title="Abrir painel de Métricas"
            >
              <span className="stat-label">Saldo / Ciclo</span>
              <span
                className={`stat-val ${liveStats.economy.netPerCycleMillions >= 0 ? 'accent' : 'amber'}`}
              >
                {liveStats.economy.netPerCycleMillions >= 0 ? '+' : ''}
                R$ {liveStats.economy.netPerCycleMillions.toFixed(1).replace('.', ',')} mi
              </span>
            </button>
          )}
        </div>

        <div className="hud-actions">
          <button
            className="clock-pill"
            onClick={() => setShowTimeModal(true)}
            title="Abrir calendário e gráficos de fluxo horário/semanal"
          >
            <Clock size={14} />
            <div className="clock-text">
              <strong>
                {currentClock.formattedDate} • {currentClock.dayShort}{' '}
                {currentClock.formattedTime}
              </strong>
              <span>
                {currentClock.periodLabel} • {currentClock.seasonLabel}
              </span>
            </div>
          </button>

          <div className="speed-group" title="Velocidade da simulação">
            <button
              className={`speed-btn ${simSpeed === 0 ? 'active' : ''}`}
              onClick={() => setSimSpeed(0)}
              title="Pausar"
            >
              <Pause size={13} />
            </button>
            {[1, 2, 4].map((spd) => (
              <button
                key={spd}
                className={`speed-btn ${simSpeed === spd ? 'active' : ''}`}
                onClick={() => setSimSpeed(spd)}
              >
                {spd === 1 ? <Play size={12} /> : null}
                {spd}x
              </button>
            ))}
          </div>

          <button className="btn btn-ghost btn-sm" onClick={handleSaveNetwork}>
            <Save size={14} />
            Salvar
          </button>
          <button className="btn btn-ghost btn-sm" onClick={handleOpenSaves}>
            <FolderOpen size={14} />
            Abrir
          </button>
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => setShowMapSettings(true)}
            title="Camada do mapa e Tracestrack Topo"
          >
            <Layers size={14} />
            Mapa
          </button>
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => setPhotoMode(true)}
            title="Modo Foto: ocultar painéis (Atalho: H)"
          >
            <Camera size={14} />
          </button>
        </div>
      </header>
      )}

      {/* Tile warning banner if Tracestrack needs API key */}
      {tileWarning && (
        <div className="tile-warning-banner">
          <span>{tileWarning}</span>
          <div className="tile-warning-actions">
            <button
              className="btn btn-primary btn-xs"
              onClick={() => setShowMapSettings(true)}
            >
              Inserir API Key
            </button>
            <button
              className="btn btn-ghost btn-xs"
              onClick={() => {
                setBaseMapStyle('opentopomap');
                setTileWarning(null);
              }}
            >
              Usar OpenTopoMap
            </button>
            <button
              className="btn-icon-only"
              onClick={() => setTileWarning(null)}
              aria-label="Fechar aviso"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Left Floating Panel: Construction Tools */}
      {!photoMode && (
      <aside className="left-panel">
        <div className="panel-section">
          <div className="panel-title">Ferramenta</div>
          <div className="tool-grid">
            <button
              className={`tool-btn ${tool === 'station' ? 'active' : ''}`}
              onClick={() => {
                setTool('station');
                setConnectFromStationId(null);
              }}
            >
              <MapPin size={16} />
              <span>Criar Estação</span>
            </button>
            <button
              className={`tool-btn ${tool === 'connect' ? 'active' : ''}`}
              onClick={() => {
                setTool('connect');
                ensureLineExistsOrOpenModal();
              }}
            >
              <Route size={16} />
              <span>Conectar</span>
            </button>
            <button
              className={`tool-btn ${tool === 'select' ? 'active' : ''}`}
              onClick={() => {
                setTool('select');
                setConnectFromStationId(null);
              }}
            >
              <MousePointer size={16} />
              <span>Editar</span>
            </button>
          </div>
        </div>

        {tool === 'station' && (
          <div className="panel-section">
            <div className="panel-header-row">
              <span className="panel-title">Tipo de Ponto</span>
            </div>
            <div className="point-kind-grid-4">
              <button
                className={`mode-btn ${newStationKind === 'bus_stop' ? 'active' : ''}`}
                onClick={() => {
                  setNewStationKind('bus_stop');
                  if (catchmentRadiusMeters > 5000) setCatchmentRadiusMeters(1000);
                }}
                title="Exclusivo para Ônibus e Trólebus"
              >
                <strong>Ponto Ônibus</strong>
                <span className="mode-cap">R$ 50 mil</span>
              </button>
              <button
                className={`mode-btn ${newStationKind === 'pier' ? 'active' : ''}`}
                onClick={() => {
                  setNewStationKind('pier');
                  if (catchmentRadiusMeters > 5000) setCatchmentRadiusMeters(1000);
                }}
                title="Exclusivo para Balsas / Barcas / Ferrys (rios, lagos, oceanos)"
              >
                <strong>Atracadouro</strong>
                <span className="mode-cap">R$ 4 mi</span>
              </button>
              <button
                className={`mode-btn ${newStationKind === 'standard' ? 'active' : ''}`}
                onClick={() => {
                  setNewStationKind('standard');
                  if (catchmentRadiusMeters > 5000) setCatchmentRadiusMeters(1000);
                }}
                title="Para Metrô, VLT, Monotrilho, BRT, Trólebus e Teleférico"
              >
                <strong>Estação</strong>
                <span className="mode-cap">R$ 18 mi</span>
              </button>
              <button
                className={`mode-btn ${newStationKind === 'regional_station' ? 'active' : ''}`}
                onClick={() => {
                  setNewStationKind('regional_station');
                  setPreviewMode('intercity');
                  setCatchmentRadiusMeters(50000);
                }}
                title="Para Trens Regionais e TAV entre cidades"
              >
                <strong>Est. Regional</strong>
                <span className="mode-cap">R$ 55 mi</span>
              </button>
              <button
                className={`mode-btn span-2 ${newStationKind === 'terminal' ? 'active' : ''}`}
                onClick={() => setNewStationKind('terminal')}
                title="Integra todos os modais (urbanos, hidroviários e regionais)"
              >
                <strong>Terminal Centralizador</strong>
                <span className="mode-cap">R$ 42 mi</span>
              </button>
            </div>

            {newStationKind !== 'bus_stop' &&
              newStationKind !== 'pier' &&
              newStationKind !== 'regional_station' && (
              <>
                <div className="panel-header-row">
                  <span className="panel-title">Modal de Referência (Prévia)</span>
                </div>
                <div className="preview-mode-grid">
                  {(Object.keys(LINE_MODE_SPECS) as LineMode[]).map((m) => (
                    <button
                      key={m}
                      className={`radius-btn ${effectivePreviewMode === m ? 'active' : ''}`}
                      onClick={() => {
                        setPreviewMode(m);
                        if (m === 'intercity' && catchmentRadiusMeters < 10000) {
                          setCatchmentRadiusMeters(50000);
                        }
                      }}
                    >
                      {LINE_MODE_SPECS[m].shortLabel}
                    </button>
                  ))}
                </div>
              </>
            )}

            <div className="panel-header-row">
              <span className="panel-title">Raio de Análise</span>
            </div>
            <div className="radius-selector-grid">
              {CATCHMENT_RADII.map((r) => (
                <button
                  key={r.value}
                  className={`radius-btn ${catchmentRadiusMeters === r.value ? 'active' : ''}`}
                  onClick={() => setCatchmentRadiusMeters(r.value)}
                >
                  {r.label}
                </button>
              ))}
            </div>

            <div className="hint-box">
              Passe o mouse no mapa de <strong>{currentCity.name}</strong> para ver o raio de{' '}
              {formatRadiusLabel(catchmentRadiusMeters)} e clique para criar{' '}
              <strong>{STATION_KIND_SPECS[newStationKind].label}</strong> (
              {formatCurrencyMillions(STATION_KIND_SPECS[newStationKind].costMillions)}).
            </div>

            {hoverImpact ? (
              <div className="impact-preview-card">
                <div className="impact-card-head">
                  <span>
                    Prévia • {LINE_MODE_SPECS[effectivePreviewMode].shortLabel} (
                    {formatRadiusLabel(catchmentRadiusMeters)})
                  </span>
                  {hoverImpact.overlapPct > 35 && (
                    <span className="overlap-warn">
                      {hoverImpact.overlapPct}% sobreposição
                    </span>
                  )}
                </div>

                <div className="impact-grid">
                  <div className="impact-metric">
                    <span className="impact-label">
                      <Users size={11} /> População ({formatRadiusLabel(catchmentRadiusMeters)})
                    </span>
                    <strong className="impact-value">
                      {formatCompactNumber(hoverImpact.population5km)}
                    </strong>
                  </div>
                  <div className="impact-metric">
                    <span className="impact-label">Demanda estimada</span>
                    <strong className="impact-value">
                      {formatCompactNumber(hoverImpact.dailyPassengers)}/dia
                    </strong>
                  </div>
                  <div className="impact-metric">
                    <span className="impact-label">
                      <Car size={11} /> Carros fora das ruas
                    </span>
                    <strong className="impact-value green">
                      -{formatCompactNumber(hoverImpact.carsRemovedPerDay)}/dia
                    </strong>
                  </div>
                  <div className="impact-metric">
                    <span className="impact-label">Tempo economizado</span>
                    <strong className="impact-value">
                      ~{hoverImpact.avgTimeSavedMin} min/viagem
                    </strong>
                  </div>
                  <div className="impact-metric">
                    <span className="impact-label">
                      <Leaf size={11} /> Custo CO₂ (obra)
                    </span>
                    <strong className="impact-value amber">
                      +{hoverImpact.constructionCo2Tons.toLocaleString('pt-BR')} t
                    </strong>
                  </div>
                  <div className="impact-metric">
                    <span className="impact-label">Payback ambiental</span>
                    <strong className="impact-value green">
                      {hoverImpact.paybackMonths >= 12
                        ? `${(hoverImpact.paybackMonths / 12).toFixed(1).replace('.', ',')} anos`
                        : `${hoverImpact.paybackMonths} meses`}
                    </strong>
                  </div>
                </div>
                <div className="impact-footer">
                  Economia líquida após payback:{' '}
                  <strong>
                    -{hoverImpact.annualCo2SavedTons.toLocaleString('pt-BR')} tCO₂/ano
                  </strong>
                  {hoverImpact.overlapPct > 0 && hoverImpact.overlapPct <= 35
                    ? ` • Sobreposição: ${hoverImpact.overlapPct}%`
                    : ''}
                </div>
              </div>
            ) : (
              <div className="impact-placeholder">
                Mova o cursor sobre o mapa para calcular população, carros retirados e CO₂.
              </div>
            )}
          </div>
        )}

        {tool === 'connect' && (
          <>
            <div className="panel-section">
              <div className="panel-header-row">
                <span className="panel-title">Linha Ativa</span>
                <button
                  className="btn btn-xs btn-primary"
                  onClick={() => setShowNewLineModal(true)}
                >
                  <Plus size={12} /> Nova Linha
                </button>
              </div>
              {lines.length === 0 ? (
                <div className="hint-box">Crie uma linha para começar a conectar.</div>
              ) : (
                <div className="line-selector-list">
                  {lines.map((line) => (
                    <button
                      key={line.id}
                      className={`line-chip ${activeLine?.id === line.id ? 'active' : ''}`}
                      onClick={() => setActiveLineId(line.id)}
                    >
                      <span
                        className="line-swatch"
                        style={{ backgroundColor: line.color }}
                      />
                      <span className="line-chip-code">{line.code}</span>
                      <span className="line-chip-mode">{line.mode.toUpperCase()}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="panel-section">
              <div className="panel-title">Como Conectar (Nível da Via)</div>
              <div className="elevation-list">
                {(activeLine
                  ? LINE_MODE_SPECS[activeLine.mode].allowedElevations
                  : (Object.keys(ELEVATION_SPECS) as TrackElevation[])
                ).map((elevKey) => {
                  const spec = ELEVATION_SPECS[elevKey];
                  return (
                    <button
                      key={elevKey}
                      className={`elevation-btn ${activeElevation === elevKey ? 'active' : ''}`}
                      onClick={() => setActiveElevation(elevKey)}
                    >
                      <div className="elev-row">
                        <span className={`elev-preview ${elevKey}`} />
                        <strong>{spec.label}</strong>
                        <span className="elev-speed">{spec.maxSpeedKmh} km/h</span>
                      </div>
                      <div className="elev-meta">
                        R$ {spec.costPerKmMillions} mi/km • {spec.shortLabel}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="panel-section hint-box">
              {connectFromStationId ? (
                <>
                  Origem:{' '}
                  <strong>
                    {stations.find((s) => s.id === connectFromStationId)?.name}
                  </strong>
                  . Clique na próxima estação no mapa para conectar!
                  <button
                    className="btn btn-xs btn-ghost mt-2"
                    onClick={() => setConnectFromStationId(null)}
                  >
                    Cancelar seleção
                  </button>
                </>
              ) : (
                'Clique em uma estação de origem no mapa e depois na estação de destino.'
              )}
            </div>
          </>
        )}

        {tool === 'select' && selectedStation && (
          <div className="panel-section">
            <div className="panel-title">
              {selectedStation.kind === 'terminal'
                ? 'Terminal Centralizador'
                : 'Estação Selecionada'}
            </div>
            <div className="station-edit-box">
              <input
                type="text"
                className="text-input"
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleRenameStation();
                }}
              />
              <div className="edit-actions">
                <button className="btn btn-xs btn-primary" onClick={handleRenameStation}>
                  Renomear
                </button>
                <button
                  className="btn btn-xs btn-danger"
                  onClick={() => handleDeleteStation(selectedStation.id)}
                >
                  <Trash2 size={12} /> Excluir
                </button>
              </div>
              {selectedStation.kind !== 'terminal' && (
                <button
                  className="btn btn-xs btn-ghost"
                  onClick={() => handlePromoteToTerminal(selectedStation.id)}
                >
                  Promover para Terminal Centralizador (-R$ 25 mi)
                </button>
              )}
            </div>
          </div>
        )}
      </aside>
      )}

      {/* Right Floating Panel: Lines & Bi-directional Train Fleet */}
      {!photoMode && (
      <aside className="right-panel">
        <div className="panel-header-row">
          <span className="panel-title">
            Linhas &amp; Operação <ArrowLeftRight size={13} className="inline-icon" />
          </span>
          <button
            className="btn btn-xs btn-primary"
            onClick={() => setShowNewLineModal(true)}
          >
            <Plus size={12} /> Linha
          </button>
        </div>

        {lines.length === 0 ? (
          <div className="empty-lines">
            <p>Nenhuma linha criada ainda.</p>
            <p className="muted">
              1. Crie estações clicando no mapa.
              <br />
              2. Use <strong>Conectar</strong> e escolha{' '}
              <em>Subterrâneo</em>, <em>Nível da Rua</em> ou <em>Elevado</em>.
              <br />
              3. Os trens circulam automaticamente nos dois sentidos!
            </p>
          </div>
        ) : (
          <div className="lines-list">
            {lines.map((line) => {
              const lineKm = line.segments.reduce((a, s) => a + s.distanceKm, 0);
              const firstSt = stations.find((s) => s.id === line.stationIds[0]);
              const lastSt = stations.find(
                (s) => s.id === line.stationIds[line.stationIds.length - 1]
              );

              return (
                <div
                  key={line.id}
                  className={`line-card ${activeLine?.id === line.id ? 'active' : ''}`}
                  onClick={() => setActiveLineId(line.id)}
                >
                  <div className="line-card-top">
                    <div className="line-card-id">
                      <span
                        className="line-badge"
                        style={{ backgroundColor: line.color }}
                      >
                        {line.code}
                      </span>
                      <div>
                        <div className="line-card-name">{line.name}</div>
                        <div className="line-card-sub">
                          {LINE_MODE_SPECS[line.mode].shortLabel}
                          {line.mode === 'intercity'
                            ? ` (${INTERCITY_TIER_SPECS[line.intercityTier ?? 'high'].speedKmh} km/h)`
                            : ''}{' '}
                          • {lineKm.toFixed(1)} km
                        </div>
                      </div>
                    </div>
                    <div className="line-card-btns">
                      {line.segments.length > 0 && (
                        <button
                          className="btn-icon-only"
                          title="Desfazer último trecho"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleUndoLastSegment(line.id);
                          }}
                        >
                          <Undo2 size={14} />
                        </button>
                      )}
                      <button
                        className="btn-icon-only danger"
                        title="Excluir linha"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteLine(line.id);
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  {firstSt && lastSt ? (
                    <>
                      <div className="line-route-summary">
                        {line.mode === 'bus' &&
                        line.stationIds.length >= 3 &&
                        firstSt.id === lastSt.id ? (
                          <span>↻ Circular ({firstSt.name})</span>
                        ) : (
                          <>
                            <span>{firstSt.name}</span>
                            {line.mode === 'bus' ? (
                              <ArrowRight size={12} />
                            ) : (
                              <ArrowLeftRight size={12} />
                            )}
                            <span>{lastSt.name}</span>
                          </>
                        )}
                        <span className="station-count">
                          ({new Set(line.stationIds).size} est.)
                        </span>
                      </div>

                      {(() => {
                        const lStat = liveStats?.lineStats[line.id];
                        if (!lStat) return null;
                        const occClass =
                          lStat.occupancyPct >= 85
                            ? 'critical'
                            : lStat.occupancyPct >= 65
                              ? 'high'
                              : 'normal';
                        return (
                          <div className="line-telemetry">
                            <div className="telemetry-row">
                              {!lStat.isOperating ? (
                                <span className="occ-tag high">
                                  Fora de operação ({operatingSchedules[line.mode].startHour}h–
                                  {operatingSchedules[line.mode].endHour}h)
                                </span>
                              ) : (
                                <>
                                  <span>
                                    <strong>
                                      {lStat.activeRiders.toLocaleString('pt-BR')}
                                    </strong>{' '}
                                    usando agora ({formatCompactNumber(lStat.dailyRiders)}
                                    /dia)
                                  </span>
                                  <span className={`occ-tag ${occClass}`}>
                                    {lStat.occupancyPct}% uso
                                  </span>
                                </>
                              )}
                            </div>
                            <div className="occ-bar">
                              <div
                                className={`occ-bar-fill ${occClass}`}
                                style={{
                                  width: `${Math.min(100, lStat.occupancyPct)}%`,
                                }}
                              />
                            </div>
                            <div className="telemetry-sub">
                              Tempo médio: <strong>~{lStat.avgTripMinutes} min</strong> •
                              Intervalo: {lStat.headwayMinutes} min
                              {lStat.multimodalBonusPct > 0
                                ? ` • +${lStat.multimodalBonusPct}% integração`
                                : ''}
                              {lStat.portOrAirportTag === 'airport'
                                ? ' • ✈ Aeroporto'
                                : lStat.portOrAirportTag === 'port'
                                  ? ' • ⚓ Porto'
                                  : ''}
                            </div>
                          </div>
                        );
                      })()}
                    </>
                  ) : (
                    <div className="line-route-summary muted">
                      Sem trechos — conecte estações no mapa
                    </div>
                  )}

                  <div className="line-composition-row">
                    {line.mode === 'bus' ? (
                      <select
                        className="comp-select"
                        value={line.busType ?? 'conventional'}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          handleUpdateLineComposition(line.id, {
                            busType: e.target.value as BusVehicleType,
                          })
                        }
                      >
                        {(Object.keys(BUS_VEHICLE_SPECS) as BusVehicleType[])
                          .filter((bt) => bt !== 'brt')
                          .map((bt) => (
                            <option key={bt} value={bt}>
                              {BUS_VEHICLE_SPECS[bt].label} ({BUS_VEHICLE_SPECS[bt].capacity}{' '}
                              pax)
                            </option>
                          ))}
                      </select>
                    ) : line.mode === 'brt' ? (
                      <select
                        className="comp-select"
                        value={line.wagons ?? 2}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          handleUpdateLineComposition(line.id, {
                            wagons: Number(e.target.value),
                          })
                        }
                      >
                        <option value={1}>Articulado BRT (160 pax)</option>
                        <option value={2}>Bi-articulado BRT (220 pax)</option>
                        <option value={3}>Super BRT (280 pax)</option>
                      </select>
                    ) : line.mode === 'trolleybus' ? (
                      <select
                        className="comp-select"
                        value={line.wagons ?? 1}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          handleUpdateLineComposition(line.id, {
                            wagons: Number(e.target.value),
                          })
                        }
                      >
                        <option value={1}>Trólebus Padrão (95 pax)</option>
                        <option value={2}>Trólebus Articulado (165 pax)</option>
                      </select>
                    ) : line.mode === 'ferry' ? (
                      <select
                        className="comp-select"
                        value={line.wagons ?? 2}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          handleUpdateLineComposition(line.id, {
                            wagons: Number(e.target.value),
                          })
                        }
                      >
                        <option value={1}>Lancha Rápida (180 pax)</option>
                        <option value={2}>Barca Urbana (320 pax)</option>
                        <option value={3}>Ferry Grande Porte (550 pax)</option>
                      </select>
                    ) : line.mode === 'cable_car' ? (
                      <select
                        className="comp-select"
                        value={line.wagons ?? 2}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          handleUpdateLineComposition(line.id, {
                            wagons: Number(e.target.value),
                          })
                        }
                      >
                        <option value={1}>Cabine 8 pax</option>
                        <option value={2}>Cabine 15 pax</option>
                        <option value={3}>Cabine Dupla 30 pax</option>
                      </select>
                    ) : line.mode === 'intercity' ? (
                      <div className="intercity-comp-col" onClick={(e) => e.stopPropagation()}>
                        <select
                          className="comp-select"
                          value={line.intercityTier ?? 'high'}
                          onChange={(e) =>
                            handleUpdateLineComposition(line.id, {
                              intercityTier: e.target.value as IntercitySpeedTier,
                            })
                          }
                        >
                          {(Object.keys(INTERCITY_TIER_SPECS) as IntercitySpeedTier[]).map(
                            (tk) => (
                              <option key={tk} value={tk}>
                                {INTERCITY_TIER_SPECS[tk].label}
                              </option>
                            )
                          )}
                        </select>
                        <div className="wagon-stepper">
                          <span>
                            {line.wagons ?? 6} carros •{' '}
                            <strong>{getVehicleCapacity(line).toLocaleString('pt-BR')}</strong>{' '}
                            pax
                          </span>
                          <div className="fleet-controls">
                            <button
                              className="btn btn-xs btn-ghost"
                              onClick={() =>
                                handleUpdateLineComposition(line.id, {
                                  wagons: Math.max(4, (line.wagons ?? 6) - 1),
                                })
                              }
                            >
                              -
                            </button>
                            <button
                              className="btn btn-xs btn-ghost"
                              onClick={() =>
                                handleUpdateLineComposition(line.id, {
                                  wagons: Math.min(12, (line.wagons ?? 6) + 1),
                                })
                              }
                            >
                              +
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="wagon-stepper" onClick={(e) => e.stopPropagation()}>
                        <span>
                          {line.wagons ??
                            (line.mode === 'metro'
                              ? 6
                              : line.mode === 'monorail'
                                ? 4
                                : 2)}{' '}
                          vagões •{' '}
                          <strong>{getVehicleCapacity(line).toLocaleString('pt-BR')}</strong>{' '}
                          pax
                        </span>
                        <div className="fleet-controls">
                          <button
                            className="btn btn-xs btn-ghost"
                            onClick={() =>
                              handleUpdateLineComposition(line.id, {
                                wagons: Math.max(
                                  line.mode === 'vlt' ? 1 : 2,
                                  (line.wagons ??
                                    (line.mode === 'metro'
                                      ? 6
                                      : line.mode === 'monorail'
                                        ? 4
                                        : 2)) - 1
                                ),
                              })
                            }
                          >
                            -
                          </button>
                          <button
                            className="btn btn-xs btn-ghost"
                            onClick={() =>
                              handleUpdateLineComposition(line.id, {
                                wagons: Math.min(
                                  line.mode === 'metro'
                                    ? 8
                                    : line.mode === 'monorail'
                                      ? 6
                                      : 4,
                                  (line.wagons ??
                                    (line.mode === 'metro'
                                      ? 6
                                      : line.mode === 'monorail'
                                        ? 4
                                        : 2)) + 1
                                ),
                              })
                            }
                          >
                            +
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {(() => {
                    const maxPerDir = getMaxFleetPerDirection(line);
                    return (
                      <div className="fleet-row">
                        <span className="fleet-label">
                          {line.mode === 'bus' ? (
                            <>
                              Frota: <strong>{line.trainsPerDirection}/{maxPerDir}</strong>{' '}
                              ônibus
                            </>
                          ) : (
                            <>
                              Frota:{' '}
                              <strong>
                                {line.trainsPerDirection * 2}/{maxPerDir * 2}
                              </strong>{' '}
                              ({line.trainsPerDirection}/sent.)
                            </>
                          )}
                        </span>
                        <div className="fleet-controls">
                          <button
                            className="btn btn-xs btn-ghost"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleAdjustTrains(line.id, -5);
                            }}
                          >
                            -5
                          </button>
                          <button
                            className="btn btn-xs btn-ghost"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleAdjustTrains(line.id, -1);
                            }}
                          >
                            -1
                          </button>
                          <button
                            className="btn btn-xs btn-ghost"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleAdjustTrains(line.id, 1);
                            }}
                          >
                            +1
                          </button>
                          <button
                            className="btn btn-xs btn-ghost"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleAdjustTrains(line.id, 5);
                            }}
                          >
                            +5
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              );
            })}
          </div>
        )}

        {busiestStations.length > 0 && (
          <div className="busiest-section">
            <div className="panel-title">Maior Fila de Embarque (Agora)</div>
            <div className="busiest-list">
              {busiestStations.map(({ station, queue }) => (
                <button
                  key={station.id}
                  className={`busiest-item level-${queue?.demandLevel ?? 'low'}`}
                  onClick={() => {
                    setFocusTarget({
                      lat: station.lat,
                      lng: station.lng,
                      label: station.name,
                      key: Date.now(),
                    });
                    setSelectedStationId(station.id);
                  }}
                >
                  <span className="busiest-name">{station.name}</span>
                  <span className="busiest-count">
                    {queue?.waitingCount ?? 0} esperando
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </aside>
      )}

      {/* Toast Notification */}
      {toast && <div className="toast-banner">{toast}</div>}

      {/* Modal: City Metrics (Painel Completo de Métricas) */}
      {showMetricsModal && (
        <div
          className="modal-backdrop"
          onClick={() => setShowMetricsModal(false)}
        >
          <div className="modal-card modal-wide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2>
                  <BarChart3 size={16} className="inline-icon" /> Métricas da Rede —{' '}
                  {currentCity.name}, {currentCity.state}
                </h2>
                <span className="muted">
                  {currentClock.formattedDate} • {currentClock.dayFull},{' '}
                  {currentClock.formattedTime} ({currentClock.periodLabel})
                </span>
              </div>
              <button
                className="btn-icon-only"
                onClick={() => setShowMetricsModal(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="dossier-tabs">
              <button
                className={`dossier-tab ${metricsTab === 'overview' ? 'active' : ''}`}
                onClick={() => setMetricsTab('overview')}
              >
                Visão Geral
              </button>
              <button
                className={`dossier-tab ${metricsTab === 'modes' ? 'active' : ''}`}
                onClick={() => setMetricsTab('modes')}
              >
                Por Modal
              </button>
              <button
                className={`dossier-tab ${metricsTab === 'environment' ? 'active' : ''}`}
                onClick={() => setMetricsTab('environment')}
              >
                Impacto Ambiental
              </button>
            </div>

            {metricsTab === 'overview' && (
              <div className="metrics-overview">
                <div className="metrics-kpi-grid">
                  <div className="dossier-stat-box">
                    <span className="stat-label">Estações / Pontos</span>
                    <strong>{stations.length}</strong>
                    <span className="muted">
                      {stationsBreakdown.byKind.bus_stop} pts ônibus •{' '}
                      {stationsBreakdown.byKind.standard} est. •{' '}
                      {stationsBreakdown.byKind.terminal} term.
                    </span>
                  </div>
                  <div className="dossier-stat-box">
                    <span className="stat-label">Extensão Total</span>
                    <strong>{totalKm.toFixed(1)} km</strong>
                    <span className="muted">{lines.length} linha(s) cadastrada(s)</span>
                  </div>
                  <div className="dossier-stat-box">
                    <span className="stat-label">Frota Ativa</span>
                    <strong>{totalFleetCount} veículos</strong>
                    <span className="muted">Em operação simultânea</span>
                  </div>
                  <div className="dossier-stat-box">
                    <span className="stat-label">Passageiros (Agora / Dia)</span>
                    <strong>
                      {formatCompactNumber(
                        liveStats?.networkMetrics.totalActiveRiders ?? 0
                      )}{' '}
                      /{' '}
                      {formatCompactNumber(
                        liveStats?.networkMetrics.totalDailyRiders ?? 0
                      )}
                    </strong>
                    <span className="muted">Demanda no horário atual</span>
                  </div>
                  <div className="dossier-stat-box">
                    <span className="stat-label">Velocidade Média</span>
                    <strong>
                      {liveStats?.networkMetrics.avgSpeedKmh ?? 0} km/h
                    </strong>
                    <span className="muted">
                      Intervalo médio: {liveStats?.networkMetrics.avgHeadwayMinutes ?? 0}{' '}
                      min
                    </span>
                  </div>
                  <div className="dossier-stat-box">
                    <span className="stat-label">Ocupação Média</span>
                    <strong>
                      {liveStats?.networkMetrics.avgOccupancyPct ?? 0}%
                    </strong>
                    <span className="muted">Capacidade utilizada da frota</span>
                  </div>
                  <div className="dossier-stat-box">
                    <span className="stat-label">Cobertura Populacional</span>
                    <strong>{populationCoveragePct}%</strong>
                    <span className="muted">Da população de {currentCity.name}</span>
                  </div>
                  <div className="dossier-stat-box">
                    <span className="stat-label">Integração Multimodal</span>
                    <strong>
                      {liveStats?.networkMetrics.multimodalIntegrationPct ?? 0}%
                    </strong>
                    <span className="muted">Pontos integrados / terminais</span>
                  </div>
                </div>
              </div>
            )}

            {metricsTab === 'modes' && (
              <div className="metrics-table-wrap">
                <table className="metrics-table">
                  <thead>
                    <tr>
                      <th>Modal</th>
                      <th>Pontos</th>
                      <th>Extensão</th>
                      <th>Frota</th>
                      <th>Pax / Dia</th>
                      <th>Carros / Dia</th>
                      <th>CO₂ / Ano</th>
                      <th>Saldo / Ciclo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(Object.keys(LINE_MODE_SPECS) as LineMode[]).map((m) => {
                      const rev = liveStats?.economy.revenueByModeMillions[m] ?? 0;
                      const cost =
                        liveStats?.economy.operatingCostByModeMillions[m] ?? 0;
                      const net = rev - cost;
                      const paxDay =
                        liveStats?.networkMetrics.dailyRidersByMode[m] ?? 0;
                      return (
                        <tr key={m}>
                          <td>
                            <strong>{LINE_MODE_SPECS[m].shortLabel}</strong>
                          </td>
                          <td>{stationsBreakdown.byMode[m]}</td>
                          <td>{kmByMode[m].toFixed(1)} km</td>
                          <td>{fleetByMode[m]}</td>
                          <td>{formatCompactNumber(paxDay)}</td>
                          <td>-{formatCompactNumber(impactByMode.cars[m])}</td>
                          <td>-{formatCompactNumber(impactByMode.co2Saved[m])} t</td>
                          <td className={net >= 0 ? 'pos' : 'neg'}>
                            {net >= 0 ? '+' : ''}
                            {formatCurrencyMillions(net)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {metricsTab === 'environment' && (
              <div className="metrics-kpi-grid">
                <div className="dossier-stat-box">
                  <span className="stat-label">Carros Fora das Ruas</span>
                  <strong className="accent">
                    -{formatCompactNumber(networkImpact.carsRemoved)}/dia
                  </strong>
                  <span className="muted">Veículos individuais substituídos</span>
                </div>
                <div className="dossier-stat-box">
                  <span className="stat-label">CO₂ Evitado / Ano</span>
                  <strong className="accent">
                    -{formatCompactNumber(networkImpact.annualCo2Saved)} t/ano
                  </strong>
                  <span className="muted">Redução líquida anual de emissões</span>
                </div>
                <div className="dossier-stat-box">
                  <span className="stat-label">Custo CO₂ (Obras)</span>
                  <strong className="amber">
                    +{formatCompactNumber(networkImpact.constructionCo2)} t
                  </strong>
                  <span className="muted">Emissão incorporada na construção</span>
                </div>
                <div className="dossier-stat-box">
                  <span className="stat-label">Payback Ambiental da Rede</span>
                  <strong>
                    {networkImpact.annualCo2Saved > 0
                      ? `${Math.max(1, Math.round((networkImpact.constructionCo2 / networkImpact.annualCo2Saved) * 12))} meses`
                      : '—'}
                  </strong>
                  <span className="muted">Tempo até compensar as obras</span>
                </div>
                <div className="dossier-stat-box">
                  <span className="stat-label">Combustível Economizado</span>
                  <strong className="accent">
                    {formatCompactNumber(Math.round(networkImpact.carsRemoved * 3.8))} L/dia
                  </strong>
                  <span className="muted">Estimativa média (~3,8 L/carro/dia)</span>
                </div>
                <div className="dossier-stat-box">
                  <span className="stat-label">Árvores Equivalentes</span>
                  <strong className="accent">
                    {formatCompactNumber(networkImpact.annualCo2Saved * 45)} árvores
                  </strong>
                  <span className="muted">Capacidade anual de absorção</span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Time & Demand Flow (24h, Weekly & Operating Schedules) */}
      {showTimeModal && (
        <div className="modal-backdrop" onClick={() => setShowTimeModal(false)}>
          <div className="modal-card modal-wide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2>
                  <Clock size={16} className="inline-icon" /> {currentClock.formattedDate}{' '}
                  • {currentClock.dayFull}, {currentClock.formattedTime}
                </h2>
                <span className="muted">
                  Período: <strong>{currentClock.periodLabel}</strong> •{' '}
                  <strong>{currentClock.seasonLabel}</strong>
                </span>
              </div>
              <button
                className="btn-icon-only"
                onClick={() => setShowTimeModal(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="dossier-tabs">
              <button
                className={`dossier-tab ${timeTab === 'charts' ? 'active' : ''}`}
                onClick={() => setTimeTab('charts')}
              >
                Gráficos &amp; Horário
              </button>
              <button
                className={`dossier-tab ${timeTab === 'schedules' ? 'active' : ''}`}
                onClick={() => setTimeTab('schedules')}
              >
                Funcionamento por Modal
              </button>
            </div>

            {timeTab === 'charts' ? (
              <>
                <div className="time-presets-row">
              <button
                className="btn btn-xs btn-ghost"
                onClick={() => handleJumpClock(0, 8, 0)}
              >
                Pico Manhã (Seg 08h)
              </button>
              <button
                className="btn btn-xs btn-ghost"
                onClick={() => handleJumpClock(2, 12, 30)}
              >
                Almoço (Qua 12h30)
              </button>
              <button
                className="btn btn-xs btn-ghost"
                onClick={() => handleJumpClock(4, 18, 0)}
              >
                Pico Tarde (Sex 18h)
              </button>
              <button
                className="btn btn-xs btn-ghost"
                onClick={() => handleJumpClock(1, 2, 0)}
              >
                Madrugada (02h)
              </button>
              <button
                className="btn btn-xs btn-ghost"
                onClick={() => handleJumpClock(5, 14, 0)}
              >
                Sábado (14h)
              </button>
              <button
                className="btn btn-xs btn-ghost"
                onClick={() => handleJumpClock(6, 11, 0)}
              >
                Domingo (11h)
              </button>
            </div>

            <div className="time-manual-row">
              <label className="form-label">
                Mês
                <select
                  className="text-input"
                  value={currentClock.monthIndex}
                  onChange={(e) =>
                    handleJumpClock(
                      currentClock.dayIndex,
                      currentClock.hour,
                      0,
                      Number(e.target.value)
                    )
                  }
                >
                  {MONTHS_SHORT.map((m, idx) => (
                    <option key={m} value={idx}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>
              <label className="form-label flex-1">
                Dia da Semana
                <select
                  className="text-input"
                  value={currentClock.dayIndex}
                  onChange={(e) =>
                    handleJumpClock(Number(e.target.value), currentClock.hour, 0)
                  }
                >
                  {WEEKDAYS_FULL.map((name, idx) => (
                    <option key={name} value={idx}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="form-label flex-1">
                Hora ({String(currentClock.hour).padStart(2, '0')}h)
                <input
                  type="range"
                  min={0}
                  max={23}
                  value={currentClock.hour}
                  onChange={(e) =>
                    handleJumpClock(currentClock.dayIndex, Number(e.target.value), 0)
                  }
                />
              </label>
            </div>

            <div className="chart-box">
              <div className="panel-title">
                Curva de Demanda 24h ({currentClock.dayFull})
              </div>
              <div className="bars-24h">
                {curve24h.map((pt) => {
                  const heightPct = Math.min(100, Math.round((pt.factor / 1.65) * 100));
                  const isCurrent = pt.hour === currentClock.hour;
                  const isPeak = pt.factor >= 1.2;
                  return (
                    <button
                      key={pt.hour}
                      type="button"
                      className={`bar-col ${isCurrent ? 'current' : ''} ${isPeak ? 'peak' : ''}`}
                      onClick={() => handleJumpClock(currentClock.dayIndex, pt.hour, 0)}
                      title={`${pt.label}: ${Math.round(pt.factor * 100)}% da demanda base`}
                    >
                      <div className="bar-track">
                        <div
                          className="bar-fill"
                          style={{ height: `${Math.max(4, heightPct)}%` }}
                        />
                      </div>
                      <span className="bar-xlabel">
                        {pt.hour % 3 === 0 ? pt.hour : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="chart-box">
              <div className="panel-title">Volume Comparativo na Semana (Seg–Dom)</div>
              <div className="bars-weekly">
                {curveWeekly.map((d) => {
                  const isCurrent = d.dayIndex === currentClock.dayIndex;
                  return (
                    <button
                      key={d.dayIndex}
                      type="button"
                      className={`week-bar-col ${isCurrent ? 'current' : ''}`}
                      onClick={() =>
                        handleJumpClock(d.dayIndex, currentClock.hour, 0)
                      }
                    >
                      <div className="bar-track">
                        <div
                          className="bar-fill"
                          style={{ height: `${d.relativePct}%` }}
                        />
                      </div>
                      <span className="week-label">{d.dayShort}</span>
                      <span className="week-pct">{d.relativePct}%</span>
                    </button>
                  );
                })}
              </div>
            </div>
              </>
            ) : (
              <div className="schedules-list">
                {(Object.keys(LINE_MODE_SPECS) as LineMode[]).map((modeKey) => {
                  const sched = operatingSchedules[modeKey];
                  const isOpenNow = isModeOperatingNow(
                    sched,
                    currentClock.dayIndex,
                    currentClock.hour
                  );
                  return (
                    <div key={modeKey} className="schedule-card">
                      <div className="schedule-head">
                        <div>
                          <strong>{LINE_MODE_SPECS[modeKey].shortLabel}</strong>
                          <span
                            className={`schedule-status ${isOpenNow ? 'open' : 'closed'}`}
                          >
                            {isOpenNow ? 'Em operação agora' : 'Fechado agora'}
                          </span>
                        </div>
                        <label className="toggle-inline">
                          <input
                            type="checkbox"
                            checked={sched.is24h}
                            onChange={(e) =>
                              setOperatingSchedules((prev) => ({
                                ...prev,
                                [modeKey]: { ...prev[modeKey], is24h: e.target.checked },
                              }))
                            }
                          />
                          <span>24 horas</span>
                        </label>
                      </div>

                      <div className="schedule-controls">
                        <div className="day-chips">
                          {WEEKDAYS_SHORT.map((dLabel, dIdx) => {
                            const active = sched.activeDays.includes(dIdx);
                            return (
                              <button
                                key={dLabel}
                                type="button"
                                className={`day-chip ${active ? 'active' : ''}`}
                                onClick={() =>
                                  setOperatingSchedules((prev) => {
                                    const cur = prev[modeKey].activeDays;
                                    const nextDays = active
                                      ? cur.filter((x) => x !== dIdx)
                                      : [...cur, dIdx].sort((a, b) => a - b);
                                    return {
                                      ...prev,
                                      [modeKey]: {
                                        ...prev[modeKey],
                                        activeDays: nextDays,
                                      },
                                    };
                                  })
                                }
                              >
                                {dLabel}
                              </button>
                            );
                          })}
                        </div>

                        {!sched.is24h && (
                          <div className="schedule-hours">
                            <label className="hour-label">
                              Início
                              <select
                                className="comp-select"
                                value={sched.startHour}
                                onChange={(e) =>
                                  setOperatingSchedules((prev) => ({
                                    ...prev,
                                    [modeKey]: {
                                      ...prev[modeKey],
                                      startHour: Number(e.target.value),
                                    },
                                  }))
                                }
                              >
                                {Array.from({ length: 24 }, (_, h) => (
                                  <option key={h} value={h}>
                                    {String(h).padStart(2, '0')}:00
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="hour-label">
                              Fim
                              <select
                                className="comp-select"
                                value={sched.endHour}
                                onChange={(e) =>
                                  setOperatingSchedules((prev) => ({
                                    ...prev,
                                    [modeKey]: {
                                      ...prev[modeKey],
                                      endHour: Number(e.target.value),
                                    },
                                  }))
                                }
                              >
                                {Array.from({ length: 24 }, (_, h) => (
                                  <option key={h} value={h}>
                                    {String(h).padStart(2, '0')}:00
                                  </option>
                                ))}
                              </select>
                            </label>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Finance & Tariff Center */}
      {showFinanceModal && (
        <div
          className="modal-backdrop"
          onClick={() => setShowFinanceModal(false)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2>
                  <Wallet size={16} className="inline-icon" /> Central Financeira &amp;
                  Tarifas
                </h2>
                <span className="muted">
                  Gerencie tarifas, integrações gratuitas e acompanhe o fluxo de caixa da
                  rede.
                </span>
              </div>
              <button
                className="btn-icon-only"
                onClick={() => setShowFinanceModal(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="finance-kpis">
              <div className="dossier-stat-box">
                <span className="stat-label">Orçamento Atual</span>
                <strong className="accent">
                  {formatCurrencyMillions(budgetMillions)}
                </strong>
              </div>
              <div className="dossier-stat-box">
                <span className="stat-label">Receita / Ciclo</span>
                <strong className="accent">
                  +R${' '}
                  {(liveStats?.economy.revenuePerCycleMillions ?? 0)
                    .toFixed(2)
                    .replace('.', ',')}{' '}
                  mi
                </strong>
              </div>
              <div className="dossier-stat-box">
                <span className="stat-label">Custo Frota / Ciclo</span>
                <strong className="amber">
                  -R${' '}
                  {(liveStats?.economy.operatingCostPerCycleMillions ?? 0)
                    .toFixed(2)
                    .replace('.', ',')}{' '}
                  mi
                </strong>
              </div>
              <div className="dossier-stat-box">
                <span className="stat-label">Saldo Líquido / Ciclo</span>
                <strong
                  className={
                    (liveStats?.economy.netPerCycleMillions ?? 0) >= 0
                      ? 'accent'
                      : 'amber'
                  }
                >
                  {(liveStats?.economy.netPerCycleMillions ?? 0) >= 0 ? '+' : ''}
                  R${' '}
                  {(liveStats?.economy.netPerCycleMillions ?? 0)
                    .toFixed(2)
                    .replace('.', ',')}{' '}
                  mi
                </strong>
              </div>
            </div>

            {liveStats && liveStats.economy.totalDailyRiders > 0 && (
              <div className="finance-mode-breakdown">
                {(Object.keys(LINE_MODE_SPECS) as LineMode[]).map((m) => (
                  <div key={m} className="finance-mode-chip">
                    <span>{LINE_MODE_SPECS[m].shortLabel}</span>
                    <strong>
                      +R${' '}
                      {liveStats.economy.revenueByModeMillions[m]
                        .toFixed(2)
                        .replace('.', ',')}{' '}
                      mi
                    </strong>
                  </div>
                ))}
              </div>
            )}

            <div className="finance-section">
              <div className="panel-title">Modelo Tarifário</div>
              <div className="mode-toggle">
                <button
                  type="button"
                  className={`mode-btn ${tariffConfig.pricingMode === 'unified' ? 'active' : ''}`}
                  onClick={() =>
                    setTariffConfig((prev) => ({ ...prev, pricingMode: 'unified' }))
                  }
                >
                  Tarifa Única (Todos os Modais)
                </button>
                <button
                  type="button"
                  className={`mode-btn ${tariffConfig.pricingMode === 'per_mode' ? 'active' : ''}`}
                  onClick={() =>
                    setTariffConfig((prev) => ({ ...prev, pricingMode: 'per_mode' }))
                  }
                >
                  Tarifa Diferente por Modal
                </button>
              </div>

              {tariffConfig.pricingMode === 'unified' ? (
                <div className="fare-control-row">
                  <label className="form-label flex-1">
                    Valor da Tarifa Única: R${' '}
                    {tariffConfig.unifiedFareBrl.toFixed(2).replace('.', ',')}
                    <input
                      type="range"
                      min={2}
                      max={12}
                      step={0.25}
                      value={tariffConfig.unifiedFareBrl}
                      onChange={(e) =>
                        setTariffConfig((prev) => ({
                          ...prev,
                          unifiedFareBrl: Number(e.target.value),
                        }))
                      }
                    />
                  </label>
                </div>
              ) : (
                <div className="fare-grid">
                  {(Object.keys(LINE_MODE_SPECS) as LineMode[])
                    .filter((m) => m !== 'intercity')
                    .map((modeKey) => (
                      <label key={modeKey} className="form-label">
                        {LINE_MODE_SPECS[modeKey].shortLabel} (R$)
                        <input
                          type="number"
                          className="text-input"
                          min={1}
                          max={20}
                          step={0.1}
                          value={tariffConfig.faresByModeBrl[modeKey]}
                          onChange={(e) => {
                            const val = Math.max(1, Number(e.target.value) || 1);
                            setTariffConfig((prev) => ({
                              ...prev,
                              faresByModeBrl: {
                                ...prev.faresByModeBrl,
                                [modeKey]: val,
                              },
                            }));
                          }}
                        />
                      </label>
                    ))}
                </div>
              )}
            </div>

            <div className="finance-section">
              <div className="panel-header-row">
                <span className="panel-title">
                  Tarifas Intermunicipais (Base + R$/km)
                </span>
                <label className="toggle-inline">
                  <input
                    type="checkbox"
                    checked={tariffConfig.intercityUrbanIntegration}
                    onChange={(e) =>
                      setTariffConfig((prev) => ({
                        ...prev,
                        intercityUrbanIntegration: e.target.checked,
                      }))
                    }
                  />
                  <span>Integrar com rede urbana nos Terminais</span>
                </label>
              </div>
              <div className="intercity-fare-grid">
                {(Object.keys(INTERCITY_TIER_SPECS) as IntercitySpeedTier[]).map(
                  (tierKey) => {
                    const spec = INTERCITY_TIER_SPECS[tierKey];
                    const rule = tariffConfig.intercityFares[tierKey];
                    return (
                      <div key={tierKey} className="intercity-fare-card">
                        <strong>{spec.label}</strong>
                        <div className="form-row">
                          <label className="form-label flex-1">
                            Base (R$)
                            <input
                              type="number"
                              className="text-input"
                              min={5}
                              max={200}
                              step={1}
                              value={rule.baseBrl}
                              onChange={(e) => {
                                const val = Math.max(1, Number(e.target.value) || 1);
                                setTariffConfig((prev) => ({
                                  ...prev,
                                  intercityFares: {
                                    ...prev.intercityFares,
                                    [tierKey]: { ...rule, baseBrl: val },
                                  },
                                }));
                              }}
                            />
                          </label>
                          <label className="form-label flex-1">
                            Por km (R$)
                            <input
                              type="number"
                              className="text-input"
                              min={0.1}
                              max={5}
                              step={0.05}
                              value={rule.perKmBrl}
                              onChange={(e) => {
                                const val = Math.max(0.05, Number(e.target.value) || 0.1);
                                setTariffConfig((prev) => ({
                                  ...prev,
                                  intercityFares: {
                                    ...prev.intercityFares,
                                    [tierKey]: { ...rule, perKmBrl: val },
                                  },
                                }));
                              }}
                            />
                          </label>
                        </div>
                      </div>
                    );
                  }
                )}
              </div>
            </div>

            <div className="finance-section">
              <div className="panel-header-row">
                <span className="panel-title">Regras de Integração</span>
                <label className="toggle-inline">
                  <input
                    type="checkbox"
                    checked={tariffConfig.integrationEnabled}
                    onChange={(e) =>
                      setTariffConfig((prev) => ({
                        ...prev,
                        integrationEnabled: e.target.checked,
                      }))
                    }
                  />
                  <span>Aceitar integrações gratuitas</span>
                </label>
              </div>

              {tariffConfig.integrationEnabled ? (
                <div className="integration-rules-grid">
                  <label className="form-label">
                    Tempo de integração gratuita
                    <select
                      className="text-input"
                      value={tariffConfig.integrationWindowMinutes}
                      onChange={(e) =>
                        setTariffConfig((prev) => ({
                          ...prev,
                          integrationWindowMinutes: Number(e.target.value),
                        }))
                      }
                    >
                      <option value={60}>60 minutos (1h)</option>
                      <option value={90}>90 minutos (1h30)</option>
                      <option value={120}>120 minutos (2h)</option>
                      <option value={180}>180 minutos (3h)</option>
                    </select>
                  </label>

                  <label className="form-label">
                    Número de integrações por viagem
                    <select
                      className="text-input"
                      value={tariffConfig.maxFreeIntegrations}
                      onChange={(e) =>
                        setTariffConfig((prev) => ({
                          ...prev,
                          maxFreeIntegrations: Number(e.target.value),
                        }))
                      }
                    >
                      <option value={1}>Até 1 integração gratuita</option>
                      <option value={2}>Até 2 integrações gratuitas</option>
                      <option value={3}>Até 3 integrações gratuitas</option>
                      <option value={0}>Ilimitadas dentro do tempo</option>
                    </select>
                  </label>
                </div>
              ) : (
                <p className="muted">
                  Integração desativada: passageiros pagam nova tarifa a cada troca de
                  linha (maior receita unitária, menor demanda multimodal).
                </p>
              )}
            </div>

            <div className="modal-footer">
              <button
                className="btn btn-primary"
                onClick={() => {
                  setShowFinanceModal(false);
                  showToast('Política tarifária atualizada!');
                }}
              >
                Aplicar Regras Financeiras
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: City Dossier (Conhecer a Cidade) */}
      {showCityDossierModal && (
        <div
          className="modal-backdrop"
          onClick={() => setShowCityDossierModal(false)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2>
                  <Compass size={16} className="inline-icon" /> Dossiê de{' '}
                  {currentCity.name}, {currentCity.state}
                </h2>
                <span className="muted">
                  {currentCity.population} • {currentCity.description}
                </span>
              </div>
              <button
                className="btn-icon-only"
                onClick={() => setShowCityDossierModal(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="dossier-tabs">
              <button
                className={`dossier-tab ${dossierTab === 'profile' ? 'active' : ''}`}
                onClick={() => setDossierTab('profile')}
              >
                Perfil Urbano &amp; Mobilidade
              </button>
              <button
                className={`dossier-tab ${dossierTab === 'poles' ? 'active' : ''}`}
                onClick={() => setDossierTab('poles')}
              >
                Polos Geradores ({currentCity.poles.length})
              </button>
            </div>

            {dossierTab === 'profile' ? (
              <div className="dossier-profile">
                <div className="dossier-stats-row">
                  <div className="dossier-stat-box">
                    <span className="stat-label">Frota Estimada</span>
                    <strong>{currentCity.profile.carsFleet}</strong>
                  </div>
                  <div className="dossier-stat-box">
                    <span className="stat-label">Topografia</span>
                    <strong>{currentCity.profile.topography}</strong>
                  </div>
                </div>

                <div className="modal-split-box">
                  <div className="modal-split-head">
                    <span>Divisão Modal Atual</span>
                    <span className="muted">
                      Carro {currentCity.profile.modalSplitCarPct}% • Transporte Público{' '}
                      {currentCity.profile.modalSplitTransitPct}%
                    </span>
                  </div>
                  <div className="modal-split-bar">
                    <div
                      className="split-car"
                      style={{ width: `${currentCity.profile.modalSplitCarPct}%` }}
                      title={`Automóvel: ${currentCity.profile.modalSplitCarPct}%`}
                    />
                    <div
                      className="split-transit"
                      style={{ width: `${currentCity.profile.modalSplitTransitPct}%` }}
                      title={`Transporte Público: ${currentCity.profile.modalSplitTransitPct}%`}
                    />
                  </div>
                </div>

                <div className="challenges-box">
                  <div className="panel-title">Principais Desafios</div>
                  <ul>
                    {currentCity.profile.mobilityChallenges.map((ch, idx) => (
                      <li key={idx}>{ch}</li>
                    ))}
                  </ul>
                </div>
              </div>
            ) : (
              <div className="poles-list">
                {currentCity.poles.map((pole) => (
                  <button
                    key={pole.id}
                    className="pole-card"
                    onClick={() => handleFocusPole(pole)}
                  >
                    <div className="pole-card-head">
                      <strong>{pole.name}</strong>
                      <span className="pole-cat">{pole.category.toUpperCase()}</span>
                    </div>
                    <p className="pole-desc">{pole.description}</p>
                    <div className="pole-meta">
                      <span>
                        ~{pole.dailyTripsGenerated.toLocaleString('pt-BR')} viagens/dia
                      </span>
                      <span className="pole-cta">Focar no mapa →</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: New Map / City Selection */}
      {showNewMapModal && (
        <div className="modal-backdrop" onClick={() => setShowNewMapModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Escolha a Cidade (Novo Mapa)</h2>
              <button
                className="btn-icon-only"
                onClick={() => setShowNewMapModal(false)}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSearchCity} className="city-search-row">
              <input
                type="text"
                className="text-input"
                placeholder="Buscar qualquer cidade no OpenStreetMap (ex: Sorocaba, Tóquio, Lisboa)..."
                value={citySearchQuery}
                onChange={(e) => setCitySearchQuery(e.target.value)}
              />
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={isSearchingCity || isBuildingCustomCity}
              >
                <Search size={14} />
                {isSearchingCity ? 'Buscando...' : 'Buscar'}
              </button>
            </form>

            {citySearchResults.length > 0 && (
              <div className="city-search-results">
                {citySearchResults.map((res) => (
                  <button
                    key={res.id}
                    type="button"
                    className="city-search-item"
                    disabled={isBuildingCustomCity}
                    onClick={() => handleSelectCustomCity(res)}
                  >
                    <strong>
                      {res.name}, {res.state}
                    </strong>
                    <span className="muted">{res.displayName}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="city-grid">
              {cities.map((city) => (
                <button
                  key={city.id}
                  className={`city-card ${currentCity.id === city.id ? 'current' : ''}`}
                  onClick={() => handleStartNewCity(city)}
                >
                  <div className="city-card-head">
                    <strong>
                      {city.name}, {city.state}
                    </strong>
                    <span className="city-pop">{city.population}</span>
                  </div>
                  <p className="city-desc">{city.description}</p>
                  <div className="city-budget">
                    Verba inicial: {formatCurrencyMillions(city.initialBudgetMillions)}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modal: New Transit Line */}
      {showNewLineModal && (
        <div className="modal-backdrop" onClick={() => setShowNewLineModal(false)}>
          <div className="modal-card modal-sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Nova Linha de Transporte</h2>
              <button
                className="btn-icon-only"
                onClick={() => setShowNewLineModal(false)}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreateLine} className="modal-form">
              <label className="form-label">
                Modal
                <div className="mode-grid-4">
                  {(Object.keys(LINE_MODE_SPECS) as LineMode[]).map((modeKey) => {
                    const spec = LINE_MODE_SPECS[modeKey];
                    return (
                      <button
                        key={modeKey}
                        type="button"
                        className={`mode-btn ${newLineMode === modeKey ? 'active' : ''}`}
                        onClick={() => {
                          setNewLineMode(modeKey);
                          setNewLineCode(`${spec.defaultPrefix}${lines.length + 1}`);
                          setNewLineName(`${spec.shortLabel} ${lines.length + 1}`);
                          if (modeKey === 'metro') setNewLineWagons(6);
                          else if (modeKey === 'monorail') setNewLineWagons(4);
                          else if (modeKey === 'intercity') setNewLineWagons(6);
                          else if (modeKey === 'vlt' || modeKey === 'brt' || modeKey === 'ferry' || modeKey === 'cable_car') setNewLineWagons(2);
                          else if (modeKey === 'trolleybus') setNewLineWagons(1);
                        }}
                      >
                        <strong>{spec.shortLabel}</strong>
                        <span className="mode-cap">
                          {spec.trainCapacity} pax • Impl:{' '}
                          {formatCurrencyMillions(spec.implementationCostMillions)}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <span className="muted">{LINE_MODE_SPECS[newLineMode].description}</span>
              </label>

              <div className="form-row">
                <label className="form-label">
                  Código
                  <input
                    className="text-input"
                    value={newLineCode}
                    maxLength={5}
                    onChange={(e) => setNewLineCode(e.target.value)}
                    required
                  />
                </label>
                <label className="form-label flex-1">
                  Nome da Linha
                  <input
                    className="text-input"
                    value={newLineName}
                    onChange={(e) => setNewLineName(e.target.value)}
                    required
                  />
                </label>
              </div>

              {newLineMode === 'intercity' && (
                <label className="form-label">
                  Categoria de Velocidade
                  <div className="mode-toggle">
                    {(Object.keys(INTERCITY_TIER_SPECS) as IntercitySpeedTier[]).map(
                      (tk) => (
                        <button
                          key={tk}
                          type="button"
                          className={`mode-btn ${newLineIntercityTier === tk ? 'active' : ''}`}
                          onClick={() => setNewLineIntercityTier(tk)}
                        >
                          {INTERCITY_TIER_SPECS[tk].label}
                        </button>
                      )
                    )}
                  </div>
                </label>
              )}

              <label className="form-label">
                {newLineMode === 'bus'
                  ? 'Tipo de Ônibus'
                  : newLineMode === 'brt'
                    ? 'Veículo BRT'
                    : newLineMode === 'trolleybus'
                      ? 'Tipo de Trólebus'
                      : newLineMode === 'ferry'
                        ? 'Embarcação'
                        : newLineMode === 'cable_car'
                          ? 'Capacidade da Cabine'
                          : `Quantidade de Vagões (${newLineWagons} • ${getVehicleCapacity({ mode: newLineMode, wagons: newLineWagons, busType: newLineBusType, intercityTier: newLineIntercityTier }).toLocaleString('pt-BR')} pax)`}
                {newLineMode === 'bus' ? (
                  <div className="mode-grid-4">
                    {(Object.keys(BUS_VEHICLE_SPECS) as BusVehicleType[])
                      .filter((bt) => bt !== 'brt')
                      .map((bt) => {
                        const bSpec = BUS_VEHICLE_SPECS[bt];
                        return (
                          <button
                            key={bt}
                            type="button"
                            className={`mode-btn ${newLineBusType === bt ? 'active' : ''}`}
                            onClick={() => setNewLineBusType(bt)}
                          >
                            <strong>{bSpec.label}</strong>
                            <span className="mode-cap">{bSpec.capacity} pax</span>
                          </button>
                        );
                      })}
                  </div>
                ) : newLineMode === 'brt' ? (
                  <div className="mode-toggle">
                    {[
                      { v: 1, label: 'Articulado 160' },
                      { v: 2, label: 'Bi-art. 220' },
                      { v: 3, label: 'Super 280' },
                    ].map((opt) => (
                      <button
                        key={opt.v}
                        type="button"
                        className={`mode-btn ${newLineWagons === opt.v ? 'active' : ''}`}
                        onClick={() => setNewLineWagons(opt.v)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                ) : newLineMode === 'trolleybus' ? (
                  <div className="mode-toggle">
                    {[
                      { v: 1, label: 'Padrão 95 pax' },
                      { v: 2, label: 'Articulado 165 pax' },
                    ].map((opt) => (
                      <button
                        key={opt.v}
                        type="button"
                        className={`mode-btn ${newLineWagons === opt.v ? 'active' : ''}`}
                        onClick={() => setNewLineWagons(opt.v)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                ) : newLineMode === 'ferry' ? (
                  <div className="mode-toggle">
                    {[
                      { v: 1, label: 'Lancha 180' },
                      { v: 2, label: 'Barca 320' },
                      { v: 3, label: 'Ferry 550' },
                    ].map((opt) => (
                      <button
                        key={opt.v}
                        type="button"
                        className={`mode-btn ${newLineWagons === opt.v ? 'active' : ''}`}
                        onClick={() => setNewLineWagons(opt.v)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                ) : newLineMode === 'cable_car' ? (
                  <div className="mode-toggle">
                    {[
                      { v: 1, label: '8 pax' },
                      { v: 2, label: '15 pax' },
                      { v: 3, label: 'Dupla 30 pax' },
                    ].map((opt) => (
                      <button
                        key={opt.v}
                        type="button"
                        className={`mode-btn ${newLineWagons === opt.v ? 'active' : ''}`}
                        onClick={() => setNewLineWagons(opt.v)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                ) : (
                  <input
                    type="range"
                    min={
                      newLineMode === 'intercity'
                        ? 4
                        : newLineMode === 'vlt'
                          ? 1
                          : 2
                    }
                    max={
                      newLineMode === 'intercity'
                        ? 12
                        : newLineMode === 'metro'
                          ? 8
                          : newLineMode === 'monorail'
                            ? 6
                            : 4
                    }
                    step={1}
                    value={newLineWagons}
                    onChange={(e) => setNewLineWagons(Number(e.target.value))}
                  />
                )}
              </label>

              <label className="form-label">
                Cor da Linha
                <div className="color-picker-row">
                  {LINE_COLORS.map((c) => (
                    <button
                      type="button"
                      key={c}
                      className={`color-dot ${newLineColor === c ? 'selected' : ''}`}
                      style={{ backgroundColor: c }}
                      onClick={() => setNewLineColor(c)}
                    />
                  ))}
                </div>
              </label>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setShowNewLineModal(false)}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary">
                  {newLineMode === 'bus'
                    ? `Criar Linha (-${formatCurrencyMillions(LINE_MODE_SPECS[newLineMode].implementationCostMillions)})`
                    : `Criar Linha Bi-direcional (-${formatCurrencyMillions(LINE_MODE_SPECS[newLineMode].implementationCostMillions)})`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Map Layer & Tracestrack Topo Settings */}
      {showMapSettings && (
        <div className="modal-backdrop" onClick={() => setShowMapSettings(false)}>
          <div className="modal-card modal-sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>
                <Settings size={16} className="inline-icon" /> Camada do Mapa
              </h2>
              <button
                className="btn-icon-only"
                onClick={() => setShowMapSettings(false)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-form">
              <div className="layer-options">
                {(
                  [
                    {
                      id: 'tracestrack',
                      name: 'Tracestrack Topo (OpenStreetMap)',
                      desc: 'Mapa topográfico detalhado com curvas de nível.',
                    },
                    {
                      id: 'opentopomap',
                      name: 'OpenTopoMap',
                      desc: 'Alternativa topográfica aberta baseada em OSM.',
                    },
                    {
                      id: 'osm',
                      name: 'OpenStreetMap Padrão',
                      desc: 'Mapa urbano clássico com ruas e bairros.',
                    },
                    {
                      id: 'positron',
                      name: 'Carto Claro (Planejamento)',
                      desc: 'Fundo limpo para destacar as linhas de metrô e VLT.',
                    },
                  ] as const
                ).map((layer) => (
                  <button
                    key={layer.id}
                    className={`layer-option ${baseMapStyle === layer.id ? 'active' : ''}`}
                    onClick={() => setBaseMapStyle(layer.id)}
                  >
                    <strong>{layer.name}</strong>
                    <span>{layer.desc}</span>
                  </button>
                ))}
              </div>

              <label className="toggle-inline">
                <input
                  type="checkbox"
                  checked={showStationLabels}
                  onChange={(e) => setShowStationLabels(e.target.checked)}
                />
                <span>Exibir nomes e filas fixos nos pontos do mapa</span>
              </label>

              <label className="form-label">
                Tracestrack API Key (opcional)
                <input
                  type="text"
                  className="text-input"
                  placeholder="Cole sua key do console.tracestrack.com"
                  value={tracestrackKey}
                  onChange={(e) => setTracestrackKey(e.target.value)}
                />
              </label>

              <div className="modal-footer">
                <button
                  className="btn btn-primary"
                  onClick={() => handleSaveTracestrackKey(tracestrackKey)}
                >
                  Aplicar Camada
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Route Planner A -> B */}
      {showRouteModal && (
        <div className="modal-backdrop" onClick={() => setShowRouteModal(false)}>
          <div className="modal-card modal-sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>
                <Navigation size={16} className="inline-icon" /> Simular Trajeto A → B
              </h2>
              <button
                className="btn-icon-only"
                onClick={() => setShowRouteModal(false)}
              >
                <X size={18} />
              </button>
            </div>

            {stations.length < 2 ? (
              <p className="muted">
                Crie e conecte pelo menos 2 estações para simular um trajeto.
              </p>
            ) : (
              <div className="modal-form">
                <div className="form-row">
                  <label className="form-label flex-1">
                    Origem (A)
                    <select
                      className="text-input"
                      value={routeOriginId}
                      onChange={(e) => setRouteOriginId(e.target.value)}
                    >
                      <option value="">Selecione...</option>
                      {stations.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="form-label flex-1">
                    Destino (B)
                    <select
                      className="text-input"
                      value={routeDestId}
                      onChange={(e) => setRouteDestId(e.target.value)}
                    >
                      <option value="">Selecione...</option>
                      {stations.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {simulatedRoute && (
                  <div className="route-result-box">
                    {!simulatedRoute.reachable ? (
                      <p className="muted">
                        Não há conexão na rede entre esses dois pontos (lembre-se que
                        linhas de ônibus comuns são sentido único).
                      </p>
                    ) : (
                      <>
                        <div className="route-kpis">
                          <div>
                            <span className="stat-label">Tempo na Rede</span>
                            <strong className="accent">
                              {simulatedRoute.totalMinutes} min
                            </strong>
                            <span className="muted">
                              vs {simulatedRoute.carMinutes} min de carro
                            </span>
                          </div>
                          <div>
                            <span className="stat-label">Tarifa Integrada</span>
                            <strong>
                              R$ {simulatedRoute.totalFareBrl.toFixed(2).replace('.', ',')}
                            </strong>
                            <span className="muted">
                              {simulatedRoute.transfersCount} baldeação(ões)
                            </span>
                          </div>
                          <div>
                            <span className="stat-label">Distância</span>
                            <strong>{simulatedRoute.totalDistanceKm} km</strong>
                          </div>
                        </div>
                        <div className="route-legs-list">
                          {simulatedRoute.legs.map((leg, idx) => (
                            <div key={idx} className="route-leg-item">
                              <span
                                className="line-badge"
                                style={{ backgroundColor: leg.lineColor }}
                              >
                                {leg.lineCode}
                              </span>
                              <div className="route-leg-text">
                                <strong>
                                  {leg.fromStation.name} → {leg.toStation.name}
                                </strong>
                                <span className="muted">
                                  {LINE_MODE_SPECS[leg.mode].shortLabel} •{' '}
                                  {leg.stopsCount} parada(s) • ~
                                  {Math.round(leg.travelMinutes)} min
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: City Special Events */}
      {showEventsModal && (
        <div className="modal-backdrop" onClick={() => setShowEventsModal(false)}>
          <div className="modal-card modal-sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>
                <Zap size={16} className="inline-icon" /> Eventos Especiais na Cidade
              </h2>
              <button
                className="btn-icon-only"
                onClick={() => setShowEventsModal(false)}
              >
                <X size={18} />
              </button>
            </div>
            <p className="muted">
              Eventos ocorrem automaticamente de tempos em tempos, mas você também pode
              ativar um agora para testar sua rede:
            </p>
            <div className="events-list">
              {(Object.keys(CITY_EVENT_CATALOG) as CityEventType[]).map((evKey) => {
                const ev = CITY_EVENT_CATALOG[evKey];
                const isActive = activeEvent?.id === ev.id;
                return (
                  <button
                    key={ev.id}
                    className={`pole-card ${isActive ? 'event-selected' : ''}`}
                    onClick={() => {
                      setActiveEvent(isActive ? null : ev);
                      showToast(
                        isActive
                          ? `Evento "${ev.title}" encerrado.`
                          : `Evento "${ev.title}" ativado!`
                      );
                    }}
                  >
                    <div className="pole-card-head">
                      <strong>{ev.title}</strong>
                      <span className="pole-cat">
                        {isActive ? 'ATIVO' : 'ATIVAR'}
                      </span>
                    </div>
                    <p className="pole-desc">{ev.description}</p>
                  </button>
                );
              })}
            </div>
            {activeEvent && (
              <div className="modal-footer">
                <button
                  className="btn btn-danger btn-sm"
                  onClick={() => setActiveEvent(null)}
                >
                  Encerrar Evento Atual
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: City Goals & Achievements */}
      {showGoalsModal && (
        <div className="modal-backdrop" onClick={() => setShowGoalsModal(false)}>
          <div className="modal-card modal-sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>
                <Trophy size={16} className="inline-icon" /> Metas de {currentCity.name} (
                {completedGoalsCount}/{cityGoals.length})
              </h2>
              <button
                className="btn-icon-only"
                onClick={() => setShowGoalsModal(false)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="goals-list">
              {cityGoals.map((g) => (
                <div
                  key={g.id}
                  className={`goal-card ${g.completed ? 'completed' : ''}`}
                >
                  <div className="goal-head">
                    <strong>
                      {g.completed ? (
                        <CheckCircle2 size={14} className="inline-icon goal-done-icon" />
                      ) : null}{' '}
                      {g.title}
                    </strong>
                    <span className="goal-status">{g.currentText}</span>
                  </div>
                  <p className="muted">{g.description}</p>
                  <div className="occ-bar">
                    <div
                      className={`occ-bar-fill ${g.completed ? 'normal' : 'high'}`}
                      style={{ width: `${g.progressPct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Saved Maps & Export/Import */}
      {showSavesModal && (
        <div className="modal-backdrop" onClick={() => setShowSavesModal(false)}>
          <div className="modal-card modal-sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Mapas Salvos &amp; Exportação</h2>
              <button
                className="btn-icon-only"
                onClick={() => setShowSavesModal(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="export-import-row">
              <button
                className="btn btn-xs btn-primary"
                onClick={handleExportGameJson}
              >
                <Download size={12} /> Exportar Jogo (.json)
              </button>
              <button
                className="btn btn-xs btn-ghost"
                onClick={handleExportGeoJson}
              >
                <Download size={12} /> GeoJSON
              </button>
              <button
                className="btn btn-xs btn-ghost"
                onClick={() => importInputRef.current?.click()}
              >
                <Upload size={12} /> Importar (.json)
              </button>
              <input
                ref={importInputRef}
                type="file"
                accept=".json,.mcsmetro.json"
                style={{ display: 'none' }}
                onChange={handleImportGameFile}
              />
            </div>
            {savedMaps.length === 0 ? (
              <p className="muted">
                Nenhum mapa salvo ainda. Clique em <strong>Salvar</strong> no topo para
                gravar sua rede atual.
              </p>
            ) : (
              <div className="saves-list">
                {savedMaps.map((s) => (
                  <div key={s.id} className="save-item">
                    <div>
                      <strong>{s.name}</strong>
                      <div className="muted">
                        {s.cityName} • {new Date(s.updatedAt).toLocaleString('pt-BR')}
                      </div>
                    </div>
                    <div className="save-item-actions">
                      <button
                        className="btn btn-xs btn-primary"
                        onClick={() => handleLoadSave(s)}
                      >
                        Carregar
                      </button>
                      <button
                        className="btn btn-xs btn-danger"
                        onClick={() => handleDeleteSave(s.id)}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
