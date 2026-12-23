import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  BarChart3,
  Camera,
  Car,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Download,
  Globe,
  HelpCircle,
  Layers,
  Leaf,
  MapPin,
  MousePointer,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Route,
  Sparkles,
  TrainFront,
  Trash2,
  Undo2,
  Users,
  Volume2,
  VolumeX,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import type { CityHubTab } from './components/modals/CityHubModal';
import type { FinanceHubTab } from './components/modals/FinanceHubModal';
import type { NetworkHubTab } from './components/modals/NetworkHubModal';

const CityHubModal = lazy(() => import('./components/modals/CityHubModal'));
const NetworkHubModal = lazy(() => import('./components/modals/NetworkHubModal'));
const FinanceHubModal = lazy(() => import('./components/modals/FinanceHubModal'));
const TutorialModal = lazy(() => import('./components/modals/TutorialModal'));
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
  getPromoteTerminalCostMillions,
  getStationBuildCostMillions,
  getStationRefundMillions,
  getTotalFleetRenewalCostMillions,
  getVehicleCapacity,
  isModeOperatingNow,
  type BudgetMode,
  type BusVehicleType,
  type CityPole,
  type CityPreset,
  type GameDifficultyMode,
  type GameNetworkSave,
  type IntercitySpeedTier,
  type LineMode,
  type LineSegment,
  type LoanRecord,
  type MapVisualLayers,
  type ModeOperatingSchedule,
  type Station,
  type StationKind,
  type TariffConfig,
  type TrackElevation,
  type TransitLine,
} from '../shared/types';
import { MetroMap, type BaseMapStyle, type MapTool } from './components/MetroMap';
import { formatDensityLegendLabel } from './utils/densityGrid';
import {
  buildOctilinearWaypoints,
  buildSegmentPoints,
  buildSmoothSegmentPoints,
  calculateSegmentCostMillions,
  findLineGapIndex,
  formatCurrencyMillions,
  hasLineGap,
  haversineDistanceKm,
  polylineDistanceKm,
  projectPointOntoPolyline,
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
  getLocalizedEventText,
  type CityEvent,
  type CityEventType,
} from './utils/eventsAndGoals';
import {
  buildGameExportJson,
  buildGeoJsonExport,
  downloadTextFile,
  parseImportedGameJson,
} from './utils/exportImport';
import {
  cacheCustomCityInDb,
  clearAutosaveFromDb,
  deleteSavedGameFromDb,
  getCachedCustomCitiesFromDb,
  listSavedGamesFromDb,
  loadAutosaveFromDb,
  loadUndoHistoryFromDb,
  saveAutosaveToDb,
  saveGameToDb,
  saveUndoHistoryToDb,
  type AutosaveRecord,
} from './utils/browserDb';
import {
  detectInitialLanguage,
  getBusTypeLabel,
  getElevationLabel,
  getIntercityTierLabel,
  getModeLabel,
  getStationKindLabel,
  persistLanguage,
  t,
  type Language,
} from './utils/i18n';
import {
  STREET_ROUTABLE_MODES,
  fetchStreetRouteWaypoints,
} from './utils/routing';
import {
  isSoundEnabled,
  persistSoundEnabled,
  playConnectSound,
  playCrisisSound,
  playStationSound,
  playUndoSound,
} from './utils/sound';
import { findBestTransitRoute } from './utils/pathfinder';
import {
  suggestSmartCorridor,
  type SuggestedCorridor,
} from './utils/routeAssistant';
import type { SimulationSnapshot } from './utils/simulation';
import {
  INITIAL_YEAR_MINUTES,
  MINUTES_PER_DAY,
  MONTHS_SHORT,
  MONTHS_SHORT_EN,
  WEEKDAYS_FULL,
  WEEKDAYS_FULL_EN,
  WEEKDAYS_SHORT,
  WEEKDAYS_SHORT_EN,
  compute24hDemandProfile,
  computeWeeklyDemandProfile,
  getDayOfYearForMonthDay,
  getMonthShort,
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

interface HistorySnapshot {
  label: string;
  stations: Station[];
  lines: TransitLine[];
  budgetMillions: number;
  activeLineId: string | null;
  connectFromStationId: string | null;
}

const MAX_HISTORY_STEPS = 50;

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
  const [selectedSegment, setSelectedSegment] = useState<{
    lineId: string;
    segmentId: string;
  } | null>(null);
  const [routingShapeMode, setRoutingShapeMode] = useState<'octilinear' | 'straight'>(
    'octilinear'
  );
  const [simSpeed, setSimSpeed] = useState<number>(1);
  const [simMonthsElapsed, setSimMonthsElapsed] = useState<number>(0);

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
  const [showCityHub, setShowCityHub] = useState<boolean>(false);
  const [cityTab, setCityTab] = useState<CityHubTab>('profile');
  const [showNetworkHub, setShowNetworkHub] = useState<boolean>(false);
  const [networkTab, setNetworkTab] = useState<NetworkHubTab>('overview');
  const [showFinanceModal, setShowFinanceModal] = useState<boolean>(false);
  const [financeTab, setFinanceTab] = useState<FinanceHubTab>('overview');
  const [showTimeModal, setShowTimeModal] = useState<boolean>(false);
  const [timeTab, setTimeTab] = useState<'charts' | 'schedules'>('charts');
  const [operatingSchedules, setOperatingSchedules] = useState<
    Record<LineMode, ModeOperatingSchedule>
  >(() => ({ ...DEFAULT_OPERATING_SCHEDULES }));
  const [showStationLabels, setShowStationLabels] = useState<boolean>(false);
  const [leftCollapsed, setLeftCollapsed] = useState<boolean>(false);
  const [rightCollapsed, setRightCollapsed] = useState<boolean>(false);
  const [photoMode, setPhotoMode] = useState<boolean>(false);
  const [lang, setLang] = useState<Language>(() => detectInitialLanguage());
  const [resumeCandidate, setResumeCandidate] = useState<AutosaveRecord | null>(null);
  const [showSaveDownloadPrompt, setShowSaveDownloadPrompt] = useState<boolean>(false);
  const [showResetConfirm, setShowResetConfirm] = useState<boolean>(false);
  const [showBackupReminder, setShowBackupReminder] = useState<boolean>(false);
  const lastBackupAtRef = useRef<number>((() => {
    try {
      const saved = Number(localStorage.getItem('mcs_metro_last_backup_at'));
      return Number.isFinite(saved) && saved > 0 ? saved : Date.now();
    } catch {
      return Date.now();
    }
  })());
  const [followStreets, setFollowStreets] = useState<boolean>(true);
  const [pendingWaypoints, setPendingWaypoints] = useState<Array<[number, number]>>([]);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => isSoundEnabled());
  const [showTutorial, setShowTutorial] = useState<boolean>(false);
  const [difficultyMode, setDifficultyMode] = useState<GameDifficultyMode>('realistic');
  const [budgetMode, setBudgetMode] = useState<BudgetMode>(() => {
    try {
      const saved = localStorage.getItem('mcs_metro_budget_mode');
      return saved === 'creative' ? 'creative' : 'realistic';
    } catch {
      return 'realistic';
    }
  });
  const budgetModeRef = useRef<BudgetMode>(budgetMode);
  budgetModeRef.current = budgetMode;
  const [loans, setLoans] = useState<LoanRecord[]>([]);
  const [mapLayers, setMapLayers] = useState<MapVisualLayers>({
    showDemandHeatmap: false,
    showCriticalAlerts: true,
    showTransferFlow: true,
  });
  const [suggestedCorridor, setSuggestedCorridor] = useState<SuggestedCorridor | null>(null);
  const [activeEvent, setActiveEvent] = useState<CityEvent | null>(null);
  const [routeOriginId, setRouteOriginId] = useState<string>('');
  const [routeDestId, setRouteDestId] = useState<string>('');
  const [undoStack, setUndoStack] = useState<HistorySnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<HistorySnapshot[]>([]);
  const [jumpToYearMinutes, setJumpToYearMinutes] = useState<{
    value: number;
    key: number;
  } | null>(null);
  const [tariffConfig, setTariffConfig] = useState<TariffConfig>(() => ({
    ...DEFAULT_TARIFF_CONFIG,
  }));
  const [showNewLineModal, setShowNewLineModal] = useState<boolean>(false);
  const [savedMaps, setSavedMaps] = useState<GameNetworkSave[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [hoverCoords, setHoverCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [liveStats, setLiveStats] = useState<SimulationSnapshot | null>(null);
  const liveStatsRef = useRef<SimulationSnapshot | null>(null);
  liveStatsRef.current = liveStats;
  const loansRef = useRef<LoanRecord[]>(loans);
  loansRef.current = loans;
  const [cashflowHistory, setCashflowHistory] = useState<
    Array<{
      id: string;
      timeLabel: string;
      netMillions: number;
      revenueMillions: number;
      costMillions: number;
    }>
  >([]);
  const lastMonthIndexRef = useRef<number | null>(null);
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
  // Line rename inputs
  const [editingLineId, setEditingLineId] = useState<string | null>(null);
  const [editLineName, setEditLineName] = useState('');
  const [editLineCode, setEditLineCode] = useState('');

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

  const pushUndoSnapshot = useCallback(
    (label: string) => {
      const snapshot: HistorySnapshot = {
        label,
        stations,
        lines,
        budgetMillions,
        activeLineId,
        connectFromStationId,
      };
      setUndoStack((prev) => [...prev.slice(-(MAX_HISTORY_STEPS - 1)), snapshot]);
      setRedoStack([]);
    },
    [stations, lines, budgetMillions, activeLineId, connectFromStationId]
  );

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3400);
    return () => clearTimeout(timer);
  }, [toast]);

  // Fetch cities from Node.js backend + merge cached custom cities & check IndexedDB autosave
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

    getCachedCustomCitiesFromDb().then((cachedCities) => {
      if (cachedCities.length > 0) {
        setCities((prev) => {
          const existingIds = new Set(prev.map((c) => c.id));
          const extra = cachedCities.filter((c) => !existingIds.has(c.id));
          return extra.length > 0 ? [...prev, ...extra] : prev;
        });
      }
    });

    (async () => {
      const savedList = await listSavedGamesFromDb();
      setSavedMaps(savedList);
      const autosave = await loadAutosaveFromDb();
      if (autosave && (autosave.stations.length > 0 || autosave.lines.length > 0)) {
        setResumeCandidate(autosave);
      } else if (
        savedList.length > 0 &&
        (savedList[0].stations.length > 0 || savedList[0].lines.length > 0)
      ) {
        setResumeCandidate(savedList[0]);
      } else if (localStorage.getItem('mcs_metro_tutorial_seen') !== 'true') {
        setShowTutorial(true);
      }
    })();
  }, []);

  // Continuous debounced autosave to IndexedDB
  useEffect(() => {
    if (resumeCandidate) return;
    if (stations.length === 0 && lines.length === 0) return;

    const timer = setTimeout(() => {
      saveAutosaveToDb({
        city: currentCity,
        center: mapCenter,
        zoom: mapZoom,
        budgetMillions,
        stations,
        lines,
        tariffConfig,
        operatingSchedules,
      }).catch(() => undefined);
    }, 1500);

    return () => clearTimeout(timer);
  }, [
    resumeCandidate,
    currentCity,
    mapCenter,
    mapZoom,
    budgetMillions,
    stations,
    lines,
    tariffConfig,
    operatingSchedules,
  ]);

  // Persist Undo/Redo action history to IndexedDB
  useEffect(() => {
    if (resumeCandidate) return;
    saveUndoHistoryToDb(undoStack, redoStack).catch(() => undefined);
  }, [resumeCandidate, undoStack, redoStack]);

  // Smart non-intrusive local backup reminder every 15 minutes when player has built a network
  useEffect(() => {
    const BACKUP_INTERVAL_MS = 15 * 60 * 1000;
    const timer = setInterval(() => {
      if (photoMode || showBackupReminder) return;
      const hasSignificantNetwork =
        stations.length >= 5 || lines.some((l) => l.segments.length >= 2);
      if (!hasSignificantNetwork) return;
      if (Date.now() - lastBackupAtRef.current >= BACKUP_INTERVAL_MS) {
        setShowBackupReminder(true);
      }
    }, 60_000);
    return () => clearInterval(timer);
  }, [photoMode, showBackupReminder, stations.length, lines]);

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

  const hasActiveLines = useMemo(
    () => lines.some((l) => l.segments.length > 0),
    [lines]
  );

  // Living economy cycle: apply net ticket revenue + subsidy - op/maintenance - loans every 12s
  useEffect(() => {
    if (simSpeed === 0 || !hasActiveLines) return;

    const intervalMs = Math.max(3000, Math.round(12000 / simSpeed));
    const timer = setInterval(() => {
      const snap = liveStatsRef.current;
      if (!snap) return;

      const curLoans = loansRef.current;
      let loanPayment = 0;
      if (curLoans.length > 0) {
        const updatedLoans = curLoans
          .map((loan) => {
            const pay = Math.min(loan.remainingMillions, loan.paymentPerCycleMillions);
            loanPayment += pay;
            return {
              ...loan,
              remainingMillions: Number((loan.remainingMillions - pay).toFixed(2)),
            };
          })
          .filter((loan) => loan.remainingMillions > 0.05);
        setLoans(updatedLoans);
      }

      const netApplied = Number(
        (snap.economy.netPerCycleMillions - loanPayment).toFixed(2)
      );

      setBudgetMillions((prev) =>
        Number(
          (budgetModeRef.current === 'creative'
            ? prev + netApplied
            : Math.max(0, prev + netApplied)
          ).toFixed(3)
        )
      );

      setCashflowHistory((prev) => [
        {
          id: `cf-${Date.now()}`,
          timeLabel: `${snap.clock.dayShort} ${snap.clock.formattedTime}`,
          netMillions: netApplied,
          revenueMillions: Number(
            (snap.economy.revenuePerCycleMillions + snap.economy.subsidyPerCycleMillions).toFixed(2)
          ),
          costMillions: Number(
            (
              snap.economy.operatingCostPerCycleMillions +
              snap.economy.maintenancePerCycleMillions +
              loanPayment
            ).toFixed(2)
          ),
        },
        ...prev.slice(0, 5),
      ]);

      setLines((prevLines) =>
        prevLines.map((l) =>
          l.segments.length > 0
            ? { ...l, fleetAgeCycles: (l.fleetAgeCycles ?? 0) + 1 }
            : l
        )
      );
    }, intervalMs);

    return () => clearInterval(timer);
  }, [simSpeed, hasActiveLines]);

  // Monthly settlement & performance bonus when simulated calendar month turns over
  useEffect(() => {
    if (!liveStats || !hasActiveLines) return;
    const curMonth = liveStats.clock.monthIndex;
    const prevMonth = lastMonthIndexRef.current;
    if (prevMonth === null) {
      lastMonthIndexRef.current = curMonth;
      return;
    }
    if (curMonth !== prevMonth) {
      lastMonthIndexRef.current = curMonth;
      const expectedNext = (prevMonth + 1) % 12;
      if (curMonth === expectedNext) {
        setSimMonthsElapsed((m) => m + 1);
        const monthlyBonus = Number(
          Math.max(
            0,
            liveStats.economy.netPerCycleMillions * 4 +
              liveStats.economy.subsidyPerCycleMillions * 2
          ).toFixed(1)
        );
        if (monthlyBonus > 0) {
          setBudgetMillions((prev) => Number((prev + monthlyBonus).toFixed(1)));
          setCashflowHistory((prev) => [
            {
              id: `month-${Date.now()}`,
              timeLabel:
                lang === 'en'
                  ? `Month Close (${getMonthShort(prevMonth, 'en')})`
                  : `Fechamento (${MONTHS_SHORT[prevMonth]})`,
              netMillions: monthlyBonus,
              revenueMillions: monthlyBonus,
              costMillions: 0,
            },
            ...prev.slice(0, 5),
          ]);
          showToast(
            lang === 'en'
              ? `Month close (${getMonthShort(prevMonth, 'en')}): +R$ ${monthlyBonus.toFixed(1)}M bonus!`
              : `Fechamento de ${MONTHS_SHORT[prevMonth]}: +R$ ${monthlyBonus.toFixed(1).replace('.', ',')} mi no orçamento!`
          );
        }
      }
    }
  }, [liveStats, hasActiveLines, lang, showToast]);

  // Dynamic Crises & Events in Realistic mode
  useEffect(() => {
    if (difficultyMode !== 'realistic' || simSpeed === 0) return;
    const hasActiveLines = lines.some((l) => l.segments.length > 0);
    if (!hasActiveLines || activeEvent) return;

    const triggerMs = Math.max(18000, Math.round(52000 / simSpeed));
    const timer = setTimeout(() => {
      const keys = Object.keys(CITY_EVENT_CATALOG) as CityEventType[];
      const pick = keys[Math.floor(Math.random() * keys.length)];
      const base = CITY_EVENT_CATALOG[pick];
      const targetStation =
        stations.length > 0 ? stations[Math.floor(Math.random() * stations.length)] : null;
      const targetPole =
        currentCity.poles.length > 0
          ? currentCity.poles[Math.floor(Math.random() * currentCity.poles.length)]
          : null;
      const targetLat = targetStation?.lat ?? targetPole?.lat ?? currentCity.center[0];
      const targetLng = targetStation?.lng ?? targetPole?.lng ?? currentCity.center[1];
      const targetLabel = targetStation?.name ?? targetPole?.name ?? currentCity.name;

      setActiveEvent({
        ...base,
        targetLat,
        targetLng,
        targetLabel,
      });
      const evText = getLocalizedEventText(base, lang);
      playCrisisSound(soundEnabled);
      showToast(
        `${
          base.severity === 'crisis'
            ? lang === 'en'
              ? '⚠️ Crisis'
              : '⚠️ Crise'
            : lang === 'en'
              ? '⚡ Event'
              : '⚡ Evento'
        }: ${evText.title} (${targetLabel})`
      );
    }, triggerMs);

    return () => clearTimeout(timer);
  }, [difficultyMode, simSpeed, lines, activeEvent, stations, currentCity]);

  // Auto-expire active event
  useEffect(() => {
    if (!activeEvent || simSpeed === 0) return;
    const durMs = Math.max(8000, Math.round((activeEvent.durationSec * 1000) / simSpeed));
    const timer = setTimeout(() => {
      setActiveEvent(null);
    }, durMs);
    return () => clearTimeout(timer);
  }, [activeEvent, simSpeed]);

  const selectedStation = useMemo(
    () => stations.find((s) => s.id === selectedStationId) ?? null,
    [stations, selectedStationId]
  );

  useEffect(() => {
    if (selectedStation) {
      setRenameValue(selectedStation.name);
    }
  }, [selectedStation]);

  const totalNetworkBuildCostMillions = useMemo(
    () =>
      Number(
        (
          stations.reduce((acc, s) => acc + (s.buildCostMillions ?? 18), 0) +
          lines.reduce(
            (acc, l) =>
              acc +
              (l.segments.length > 0
                ? LINE_MODE_SPECS[l.mode].implementationCostMillions
                : 0) +
              l.segments.reduce((sAcc, seg) => sAcc + seg.costMillions, 0),
            0
          )
        ).toFixed(1)
      ),
    [stations, lines]
  );

  const totalKm = useMemo(
    () =>
      lines.reduce(
        (acc, line) => acc + line.segments.reduce((sAcc, seg) => sAcc + seg.distanceKm, 0),
        0
      ),
    [lines]
  );

  const currentClock = useMemo(() => {
    const base = liveStats?.clock;
    if (!base) return parseYearMinutes(INITIAL_YEAR_MINUTES, currentCity.id, lang);
    return parseYearMinutes(
      base.dayOfYear * MINUTES_PER_DAY + base.hour * 60 + base.minute,
      currentCity.id,
      lang
    );
  }, [liveStats, currentCity.id, lang]);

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
        line.mode === 'bus' || line.isUnidirectional
          ? line.trainsPerDirection
          : line.trainsPerDirection * 2;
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
    () => computeWeeklyDemandProfile(currentCity, stations, currentClock.monthIndex, lang),
    [currentCity, stations, currentClock.monthIndex, lang]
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
    lastMonthIndexRef.current = monthIndex;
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
    setUndoStack([]);
    setRedoStack([]);
    clearAutosaveFromDb();
    if (city.id.startsWith('osm-')) {
      cacheCustomCityInDb(city);
    }
    setActiveLineId(null);
    setSimMonthsElapsed(0);
    setConnectFromStationId(null);
    setSelectedStationId(null);
    setTool('station');
    setShowCityHub(false);
    showToast(`Novo mapa iniciado em ${city.name} (${city.state})!`);
  };

  const handleResetMatch = () => {
    setStations([]);
    setLines([]);
    setBudgetMillions(currentCity.initialBudgetMillions);
    setLoans([]);
    setCashflowHistory([]);
    setActiveEvent(null);
    setUndoStack([]);
    setRedoStack([]);
    setSelectedStationId(null);
    setSelectedSegment(null);
    setConnectFromStationId(null);
    setPendingWaypoints([]);
    setActiveLineId(null);
    setSimMonthsElapsed(0);
    lastMonthIndexRef.current = null;
    setJumpToYearMinutes({ value: INITIAL_YEAR_MINUTES, key: Date.now() });
    clearAutosaveFromDb();
    setShowResetConfirm(false);
    showToast(
      lang === 'en'
        ? `Match reset in ${currentCity.name}!`
        : `Partida reiniciada em ${currentCity.name}!`
    );
  };

  const handleFocusPole = (pole: CityPole) => {
    setFocusTarget({
      lat: pole.lat,
      lng: pole.lng,
      label: pole.name,
      key: Date.now(),
    });
    setShowCityHub(false);
    setTool('station');
    showToast(`Focando em ${pole.name}. Clique no mapa para posicionar a estação!`);
  };

  const handleAddStation = useCallback(
    (lat: number, lng: number) => {
      const kindSpec = STATION_KIND_SPECS[newStationKind];
      const stationCost = getStationBuildCostMillions(
        newStationKind,
        effectivePreviewMode
      );
      if (budgetMode === 'realistic' && budgetMillions < stationCost) {
        showToast(
          `Orçamento insuficiente para construir ${kindSpec.label} (${formatCurrencyMillions(stationCost)}).`
        );
        return;
      }

      pushUndoSnapshot(`Criação de ${kindSpec.label}`);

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

      const hitThresholdKm = Math.max(0.035, 0.06 * Math.pow(2, 13 - mapZoom));
      const stationsById = new Map(stations.map((s) => [s.id, s]));
      let snapLat = lat;
      let snapLng = lng;
      let bestSnapDist = Infinity;

      const lineHits = new Map<
        string,
        { segId: string; subSegmentIndex: number; lat: number; lng: number }
      >();

      for (const line of lines) {
        if (!kindSpec.allowedModes.includes(line.mode)) continue;
        let lineBest:
          | { segId: string; subSegmentIndex: number; lat: number; lng: number; d: number }
          | null = null;
        for (const seg of line.segments) {
          const fromSt = stationsById.get(seg.fromStationId);
          const toSt = stationsById.get(seg.toStationId);
          if (!fromSt || !toSt) continue;
          const pts = buildSegmentPoints(fromSt, toSt, seg.waypoints);
          const proj = projectPointOntoPolyline({ lat, lng }, pts);
          if (proj && proj.distanceKm <= hitThresholdKm) {
            if (!lineBest || proj.distanceKm < lineBest.d) {
              lineBest = {
                segId: seg.id,
                subSegmentIndex: proj.subSegmentIndex,
                lat: proj.lat,
                lng: proj.lng,
                d: proj.distanceKm,
              };
            }
          }
        }
        if (lineBest) {
          lineHits.set(line.id, lineBest);
          if (lineBest.d < bestSnapDist) {
            bestSnapDist = lineBest.d;
            snapLat = lineBest.lat;
            snapLng = lineBest.lng;
          }
        }
      }

      const impact = estimateStationImpact(
        snapLat,
        snapLng,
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
        lat: snapLat,
        lng: snapLng,
        kind: newStationKind,
        buildCostMillions: stationCost,
        createdAt: Date.now(),
        impact,
      };

      setStations((prev) => [...prev, newStation]);
      if (lineHits.size > 0) {
        setLines((prevLines) =>
          prevLines.map((line) => {
            const hit = lineHits.get(line.id);
            if (!hit) return line;
            const segIdx = line.segments.findIndex((s) => s.id === hit.segId);
            if (segIdx === -1) return line;
            const seg = line.segments[segIdx];
            const fromSt = stationsById.get(seg.fromStationId);
            const toSt = stationsById.get(seg.toStationId);
            if (!fromSt || !toSt) return line;

            const pts = buildSegmentPoints(fromSt, toSt, seg.waypoints);
            const leftWaypoints = pts
              .slice(1, hit.subSegmentIndex + 1)
              .map((p) => [p.lat, p.lng] as [number, number]);
            const rightWaypoints = pts
              .slice(hit.subSegmentIndex + 1, -1)
              .map((p) => [p.lat, p.lng] as [number, number]);

            const distA = Math.max(
              0.03,
              polylineDistanceKm(buildSegmentPoints(fromSt, newStation, leftWaypoints))
            );
            const distB = Math.max(
              0.03,
              polylineDistanceKm(buildSegmentPoints(newStation, toSt, rightWaypoints))
            );
            const totalDist = Math.max(0.06, distA + distB);

            const segA: LineSegment = {
              id: createId('seg'),
              fromStationId: seg.fromStationId,
              toStationId: newStation.id,
              elevation: seg.elevation,
              distanceKm: distA,
              costMillions: Number((seg.costMillions * (distA / totalDist)).toFixed(2)),
              waypoints: leftWaypoints.length > 0 ? leftWaypoints : undefined,
            };
            const segB: LineSegment = {
              id: createId('seg'),
              fromStationId: newStation.id,
              toStationId: seg.toStationId,
              elevation: seg.elevation,
              distanceKm: distB,
              costMillions: Number((seg.costMillions * (distB / totalDist)).toFixed(2)),
              waypoints: rightWaypoints.length > 0 ? rightWaypoints : undefined,
            };

            const nextSegments = [
              ...line.segments.slice(0, segIdx),
              segA,
              segB,
              ...line.segments.slice(segIdx + 1),
            ];
            const nextStationIds = [
              nextSegments[0].fromStationId,
              ...nextSegments.map((s) => s.toStationId),
            ];
            return {
              ...line,
              segments: nextSegments,
              stationIds: nextStationIds,
            };
          })
        );
      }

      setBudgetMillions((prev) => Number((prev - stationCost).toFixed(2)));
      setSelectedStationId(newStation.id);
      playStationSound(soundEnabled);
      showToast(
        lineHits.size > 0
          ? lang === 'en'
            ? `${newStation.name} inserted & integrated into ${lineHits.size} line(s)!`
            : `${newStation.name} inserida e integrada em ${lineHits.size} linha(s)!`
          : `${newStation.name} criado (-${formatCurrencyMillions(stationCost)} • ${formatCompactNumber(impact.carsRemovedPerDay)} carros/dia fora das ruas)`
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
      budgetMode,
      stations,
      lines,
      mapZoom,
      newStationKind,
      effectivePreviewMode,
      currentCity,
      activeElevation,
      catchmentRadiusMeters,
      cities,
      soundEnabled,
      lang,
      pushUndoSnapshot,
      showToast,
    ]
  );

  const handleChangeStationKind = (stationId: string, nextKind: StationKind) => {
    const st = stations.find((s) => s.id === stationId);
    if (!st || (st.kind ?? 'standard') === nextKind) return;

    const connectedLines = lines.filter(
      (l) => l.segments.length > 0 && l.stationIds.includes(stationId)
    );
    const allowedSet = new Set(STATION_KIND_SPECS[nextKind].allowedModes);
    const incompatibleLine = connectedLines.find((l) => !allowedSet.has(l.mode));
    if (incompatibleLine) {
      showToast(
        lang === 'en'
          ? `Connected line ${incompatibleLine.code} (${getModeLabel(lang, incompatibleLine.mode)}) is incompatible with ${getStationKindLabel(lang, nextKind)}. Use Station or Hub Terminal.`
          : `A linha conectada ${incompatibleLine.code} (${getModeLabel(lang, incompatibleLine.mode)}) é incompatível com ${getStationKindLabel(lang, nextKind)}.`
      );
      return;
    }

    const refMode = connectedLines[0]?.mode ?? effectivePreviewMode;
    const prevCost =
      st.buildCostMillions ??
      getStationBuildCostMillions(st.kind ?? 'standard', refMode);
    const nextTotalCost =
      nextKind === 'terminal'
        ? Number((prevCost + getPromoteTerminalCostMillions(st, refMode)).toFixed(2))
        : getStationBuildCostMillions(nextKind, refMode);

    const diff = Number((nextTotalCost - prevCost).toFixed(2));
    if (diff > 0 && budgetMode === 'realistic' && budgetMillions < diff) {
      showToast(
        lang === 'en'
          ? `Insufficient budget to convert (${formatCurrencyMillions(diff)}).`
          : `Orçamento insuficiente para converter (${formatCurrencyMillions(diff)}).`
      );
      return;
    }

    pushUndoSnapshot(
      lang === 'en'
        ? `Change ${st.name} to ${getStationKindLabel('en', nextKind)}`
        : `Alterar ${st.name} para ${getStationKindLabel('pt', nextKind)}`
    );

    const budgetDelta = diff >= 0 ? -diff : Math.abs(diff) * 0.65;
    const nextName =
      nextKind === 'terminal' && !st.name.startsWith('Terminal')
        ? `Terminal ${st.name}`
        : st.name;

    const updatedStation: Station = {
      ...st,
      kind: nextKind,
      name: nextName,
      buildCostMillions: nextTotalCost,
      impact: estimateStationImpact(
        st.lat,
        st.lng,
        currentCity,
        stations.filter((o) => o.id !== stationId),
        activeElevation,
        catchmentRadiusMeters,
        refMode,
        nextKind,
        cities
      ),
    };

    setStations((prev) =>
      prev.map((s) => (s.id === stationId ? updatedStation : s))
    );
    setBudgetMillions((prev) => Number((prev + budgetDelta).toFixed(1)));
    showToast(
      lang === 'en'
        ? `${updatedStation.name} converted to ${getStationKindLabel('en', nextKind)}${diff > 0 ? ` (-${formatCurrencyMillions(diff)})` : diff < 0 ? ` (+${formatCurrencyMillions(budgetDelta)} refund)` : ''}!`
        : `${updatedStation.name} alterado para ${getStationKindLabel('pt', nextKind)}${diff > 0 ? ` (-${formatCurrencyMillions(diff)})` : diff < 0 ? ` (+${formatCurrencyMillions(budgetDelta)} reembolso)` : ''}!`
    );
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
    async (fromId: string, toId: string, elevation: TrackElevation) => {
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

      const isUnidirectionalLine =
        targetLine.mode === 'bus' || Boolean(targetLine.isUnidirectional);

      // For unidirectional lines (bus or circular VLT/rail), allow opposite direction (B -> A)!
      const alreadyConnected = targetLine.segments.some((seg) =>
        isUnidirectionalLine
          ? seg.fromStationId === fromId && seg.toStationId === toId
          : (seg.fromStationId === fromId && seg.toStationId === toId) ||
            (seg.fromStationId === toId && seg.toStationId === fromId)
      );
      if (alreadyConnected) {
        showToast('Essas estações já estão conectadas nesta linha.');
        setConnectFromStationId(toId);
        return;
      }

      // Maintain ordered stationIds along the line (or splice an open gap!)
      let updatedStationIds = [...targetLine.stationIds];
      let segFrom = fromId;
      let segTo = toId;
      let prependSegment = false;
      let spliceAtIndex: number | null = null;

      const gapIdx = findLineGapIndex(targetLine.segments);
      if (gapIdx !== -1) {
        const gapStartId = targetLine.segments[gapIdx].toStationId;
        const gapEndId = targetLine.segments[gapIdx + 1].fromStationId;
        const matchesForward = fromId === gapStartId && toId === gapEndId;
        const matchesReverse =
          !isUnidirectionalLine && fromId === gapEndId && toId === gapStartId;
        if (matchesForward || matchesReverse) {
          spliceAtIndex = gapIdx + 1;
          segFrom = gapStartId;
          segTo = gapEndId;
        }
      }

      if (spliceAtIndex === null) {
        if (isUnidirectionalLine) {
          // Unidirectional lines: strictly A -> B -> C -> ... -> F -> A (if circular)
          if (updatedStationIds.length === 0) {
            updatedStationIds = [fromId, toId];
          } else {
            const firstId = updatedStationIds[0];
            const lastId = updatedStationIds[updatedStationIds.length - 1];
            const isAlreadyClosed =
              updatedStationIds.length >= 3 && firstId === lastId;

            if (isAlreadyClosed) {
              showToast(
                lang === 'en'
                  ? 'This circular line is already closed. Undo or delete a segment to edit.'
                  : 'Esta linha circular já está fechada. Desfaça ou exclua um trecho para editar.'
              );
              return;
            }

            if (fromId !== lastId) {
              const lastSt = stations.find((s) => s.id === lastId);
              showToast(
                lang === 'en'
                  ? `Unidirectional line continues from ${lastSt?.name ?? 'last stop'}.`
                  : `Linha em sentido único segue a partir de ${lastSt?.name ?? 'última parada'}.`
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
      }

      const segFromStation = segFrom === fromId ? fromStation : toStation;
      const segToStation = segTo === toId ? toStation : fromStation;
      let segmentWaypoints: Array<[number, number]> = [];
      if (pendingWaypoints.length > 0) {
        segmentWaypoints =
          segFrom === fromId ? [...pendingWaypoints] : [...pendingWaypoints].reverse();
      } else if (
        followStreets &&
        elevation === 'street' &&
        STREET_ROUTABLE_MODES.has(targetLine.mode)
      ) {
        segmentWaypoints = await fetchStreetRouteWaypoints(segFromStation, segToStation);
        if (segmentWaypoints.length === 0 && routingShapeMode === 'octilinear') {
          segmentWaypoints = buildOctilinearWaypoints(segFromStation, segToStation);
        }
      } else if (routingShapeMode === 'octilinear') {
        segmentWaypoints = buildOctilinearWaypoints(segFromStation, segToStation);
      }

      const distanceKm = Math.max(
        0.05,
        polylineDistanceKm(
          buildSmoothSegmentPoints(segFromStation, segToStation, segmentWaypoints)
        )
      );
      const poiCostFactor = getSegmentPoiCostFactor(fromStation, toStation, elevation);
      const costMillions = calculateSegmentCostMillions(
        distanceKm,
        elevation,
        targetLine.mode,
        poiCostFactor,
        targetLine.intercityTier
      );

      if (budgetMode === 'realistic' && budgetMillions < costMillions) {
        showToast(
          lang === 'en'
            ? `Insufficient budget: segment costs ${formatCurrencyMillions(costMillions)}.`
            : `Orçamento insuficiente: trecho custa ${formatCurrencyMillions(costMillions)}.`
        );
        return;
      }

      const newSegment = {
        id: createId('seg'),
        fromStationId: segFrom,
        toStationId: segTo,
        elevation,
        distanceKm,
        costMillions,
        waypoints: segmentWaypoints.length > 0 ? segmentWaypoints : undefined,
      };

      pushUndoSnapshot(
        lang === 'en' ? `Connect on ${targetLine.code}` : `Conexão em ${targetLine.code}`
      );
      setLines((prev) =>
        prev.map((l) => {
          if (l.id !== targetLine.id) return l;
          let nextSegments: LineSegment[];
          if (spliceAtIndex !== null) {
            nextSegments = [...l.segments];
            nextSegments.splice(spliceAtIndex, 0, newSegment);
          } else if (prependSegment) {
            nextSegments = [newSegment, ...l.segments];
          } else {
            nextSegments = [...l.segments, newSegment];
          }
          const finalStationIds =
            spliceAtIndex !== null && !hasLineGap(nextSegments)
              ? [
                  nextSegments[0].fromStationId,
                  ...nextSegments.map((s) => s.toStationId),
                ]
              : updatedStationIds;
          return {
            ...l,
            stationIds: finalStationIds,
            segments: nextSegments,
          };
        })
      );

      setBudgetMillions((prev) => Number((prev - costMillions).toFixed(1)));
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
        spliceAtIndex === null &&
        isUnidirectionalLine &&
        updatedStationIds.length >= 3 &&
        updatedStationIds[0] === updatedStationIds[updatedStationIds.length - 1];
      setConnectFromStationId(
        spliceAtIndex !== null || closedLoopNow ? null : toId
      );
      setPendingWaypoints([]);
      playConnectSound(soundEnabled);
      showToast(
        spliceAtIndex !== null
          ? lang === 'en'
            ? `${targetLine.code}: gap reconnected (${ELEVATION_SPECS[elevation].shortLabel}, ${distanceKm.toFixed(2)} km)!`
            : `${targetLine.code}: lacuna reconectada (${ELEVATION_SPECS[elevation].shortLabel}, ${distanceKm.toFixed(2)} km)!`
          : closedLoopNow
            ? lang === 'en'
              ? `${targetLine.code}: Circular loop closed at ${toStation.name}!`
              : `${targetLine.code}: Circuito circular fechado em ${toStation.name}!`
            : `${targetLine.code}: ${fromStation.name} ${isUnidirectionalLine ? '→' : '⇄'} ${toStation.name} (${ELEVATION_SPECS[elevation].shortLabel}, ${distanceKm.toFixed(2)} km)`
      );
    },
    [
      stations,
      ensureLineExistsOrOpenModal,
      budgetMillions,
      budgetMode,
      showToast,
      pendingWaypoints,
      followStreets,
      routingShapeMode,
      soundEnabled,
      lang,
      currentCity,
      catchmentRadiusMeters,
      cities,
      pushUndoSnapshot,
    ]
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
        setTool('select');
        setLeftCollapsed(false);
        setSelectedSegment(null);
        setSelectedStationId(stationId);
      }
    },
    [tool, connectFromStationId, stations, connectStations, activeElevation, showToast]
  );

  const handleUpdateSegmentWaypoints = useCallback(
    (lineId: string, segmentId: string, nextWaypoints: Array<[number, number]>) => {
      const targetLine = lines.find((l) => l.id === lineId);
      const targetSeg = targetLine?.segments.find((s) => s.id === segmentId);
      if (!targetLine || !targetSeg) return;

      const fromSt = stations.find((s) => s.id === targetSeg.fromStationId);
      const toSt = stations.find((s) => s.id === targetSeg.toStationId);
      if (!fromSt || !toSt) return;

      pushUndoSnapshot(`Edição de traçado em ${targetLine.code}`);
      const nextDistKm = Math.max(
        0.03,
        polylineDistanceKm(buildSmoothSegmentPoints(fromSt, toSt, nextWaypoints))
      );

      setLines((prev) =>
        prev.map((l) =>
          l.id === lineId
            ? {
                ...l,
                segments: l.segments.map((s) =>
                  s.id === segmentId
                    ? {
                        ...s,
                        distanceKm: nextDistKm,
                        waypoints: nextWaypoints.length > 0 ? nextWaypoints : undefined,
                      }
                    : s
                ),
              }
            : l
        )
      );
    },
    [lines, stations, pushUndoSnapshot]
  );

  const handleRerouteSegmentOsm = async (lineId: string, segmentId: string) => {
    const targetLine = lines.find((l) => l.id === lineId);
    const targetSeg = targetLine?.segments.find((s) => s.id === segmentId);
    if (!targetLine || !targetSeg) return;
    const fromSt = stations.find((s) => s.id === targetSeg.fromStationId);
    const toSt = stations.find((s) => s.id === targetSeg.toStationId);
    if (!fromSt || !toSt) return;

    const wps = await fetchStreetRouteWaypoints(fromSt, toSt);
    if (wps.length === 0) {
      showToast(
        lang === 'en'
          ? 'Could not fetch street route (kept current path).'
          : 'Não foi possível obter rota pelas ruas (mantido traçado atual).'
      );
      return;
    }
    handleUpdateSegmentWaypoints(lineId, segmentId, wps);
    showToast(
      lang === 'en'
        ? 'Segment re-routed along OSM streets!'
        : 'Trecho re-roteado pelas ruas (OSM)!'
    );
  };

  const handleApplyOctilinearToSegment = (
    lineId: string,
    segmentId: string,
    flipMode: 'default' | 'toggle' = 'default'
  ) => {
    const targetLine = lines.find((l) => l.id === lineId);
    const targetSeg = targetLine?.segments.find((s) => s.id === segmentId);
    if (!targetLine || !targetSeg) return;
    const fromSt = stations.find((s) => s.id === targetSeg.fromStationId);
    const toSt = stations.find((s) => s.id === targetSeg.toStationId);
    if (!fromSt || !toSt) return;

    const baseWps = buildOctilinearWaypoints(fromSt, toSt, false);
    const flippedWps = buildOctilinearWaypoints(fromSt, toSt, true);
    if (baseWps.length === 0) {
      handleUpdateSegmentWaypoints(lineId, segmentId, []);
      showToast(
        lang === 'en'
          ? 'Stations are already aligned on a 45°/90° axis.'
          : 'Estações já estão alinhadas em eixo 45°/90°.'
      );
      return;
    }

    let useFlip = false;
    if (flipMode === 'toggle') {
      const curWps = targetSeg.waypoints ?? [];
      if (curWps.length > 0) {
        const curMid = curWps[Math.floor(curWps.length / 2)];
        const baseMid = baseWps[Math.floor(baseWps.length / 2)];
        const flipMid = flippedWps[Math.floor(flippedWps.length / 2)];
        const dBase = Math.hypot(curMid[0] - baseMid[0], curMid[1] - baseMid[1]);
        const dFlip = Math.hypot(curMid[0] - flipMid[0], curMid[1] - flipMid[1]);
        useFlip = dBase <= dFlip;
      } else {
        useFlip = true;
      }
    }

    handleUpdateSegmentWaypoints(lineId, segmentId, useFlip ? flippedWps : baseWps);
    showToast(
      lang === 'en'
        ? 'Applied 45°/90° transit curve!'
        : 'Curva 45°/90° aplicada ao trecho!'
    );
  };

  const handleUpdateSegmentElevation = (
    lineId: string,
    segmentId: string,
    nextElevation: TrackElevation
  ) => {
    const targetLine = lines.find((l) => l.id === lineId);
    const targetSeg = targetLine?.segments.find((s) => s.id === segmentId);
    if (!targetLine || !targetSeg || targetSeg.elevation === nextElevation) return;
    if (!LINE_MODE_SPECS[targetLine.mode].allowedElevations.includes(nextElevation)) {
      return;
    }
    const fromSt = stations.find((s) => s.id === targetSeg.fromStationId);
    const toSt = stations.find((s) => s.id === targetSeg.toStationId);
    if (!fromSt || !toSt) return;

    const poiCostFactor = getSegmentPoiCostFactor(fromSt, toSt, nextElevation);
    const nextCost = calculateSegmentCostMillions(
      targetSeg.distanceKm,
      nextElevation,
      targetLine.mode,
      poiCostFactor,
      targetLine.intercityTier
    );
    const delta = Number((nextCost - targetSeg.costMillions).toFixed(2));
    if (delta > 0 && budgetMode === 'realistic' && budgetMillions < delta) {
      showToast(
        lang === 'en'
          ? `Insufficient budget for upgrade (+${formatCurrencyMillions(delta)}).`
          : `Orçamento insuficiente para alterar nível (+${formatCurrencyMillions(delta)}).`
      );
      return;
    }

    pushUndoSnapshot(
      lang === 'en'
        ? `Change track level on ${targetLine.code}`
        : `Alterar nível da via em ${targetLine.code}`
    );
    setLines((prev) =>
      prev.map((l) =>
        l.id === lineId
          ? {
              ...l,
              segments: l.segments.map((s) =>
                s.id === segmentId
                  ? { ...s, elevation: nextElevation, costMillions: nextCost }
                  : s
              ),
            }
          : l
      )
    );
    setBudgetMillions((prev) =>
      Number((delta >= 0 ? prev - delta : prev + Math.abs(delta) * 0.8).toFixed(1))
    );
    showToast(
      lang === 'en'
        ? `Track level changed to ${getElevationLabel(lang, nextElevation, 'full')}.`
        : `Nível alterado para ${getElevationLabel(lang, nextElevation, 'full')}.`
    );
  };

  const handleDeleteSegment = (lineId: string, segmentId: string) => {
    const targetLine = lines.find((l) => l.id === lineId);
    if (!targetLine) return;
    const segIdx = targetLine.segments.findIndex((s) => s.id === segmentId);
    if (segIdx === -1) return;
    const removed = targetLine.segments[segIdx];
    const fromSt = stations.find((s) => s.id === removed.fromStationId);
    const toSt = stations.find((s) => s.id === removed.toStationId);

    pushUndoSnapshot(
      lang === 'en'
        ? `Delete segment on ${targetLine.code}`
        : `Excluir trecho em ${targetLine.code}`
    );

    const remainingSegs = targetLine.segments.filter((s) => s.id !== segmentId);
    const openedGap = hasLineGap(remainingSegs);

    const nextStationIds =
      remainingSegs.length === 0
        ? []
        : !openedGap
          ? [
              remainingSegs[0].fromStationId,
              ...remainingSegs.map((s) => s.toStationId),
            ]
          : targetLine.stationIds;

    setLines((prev) =>
      prev.map((l) =>
        l.id === lineId
          ? { ...l, segments: remainingSegs, stationIds: nextStationIds }
          : l
      )
    );
    setBudgetMillions((prev) =>
      Number((prev + removed.costMillions * 0.8).toFixed(1))
    );
    setSelectedSegment((cur) =>
      cur?.lineId === lineId && cur.segmentId === segmentId ? null : cur
    );
    playUndoSound(soundEnabled);

    if (openedGap) {
      showToast(
        lang === 'en'
          ? `Segment removed (80% refund). Reconnect ${fromSt?.name ?? 'A'} → ${toSt?.name ?? 'B'} in Connect (2) to resume service.`
          : `Trecho excluído (reembolso 80%). Reconecte ${fromSt?.name ?? 'A'} → ${toSt?.name ?? 'B'} em Ligar (2) para retomar.`
      );
    } else {
      showToast(
        lang === 'en'
          ? 'Segment deleted (80% refund).'
          : 'Trecho excluído (reembolso de 80%).'
      );
    }
  };

  const handleMoveStation = useCallback(
    (stationId: string, lat: number, lng: number) => {
      const target = stations.find((s) => s.id === stationId);
      if (!target) return;

      pushUndoSnapshot(`Mover ${target.name}`);
      const movedStation: Station = {
        ...target,
        lat,
        lng,
        impact: estimateStationImpact(
          lat,
          lng,
          currentCity,
          stations.filter((s) => s.id !== stationId),
          activeElevation,
          catchmentRadiusMeters,
          effectivePreviewMode,
          target.kind ?? 'standard',
          cities
        ),
      };

      const nextStationsMap = new Map(stations.map((s) => [s.id, s]));
      nextStationsMap.set(stationId, movedStation);

      setStations((prev) =>
        prev.map((s) => (s.id === stationId ? movedStation : s))
      );

      setLines((prevLines) =>
        prevLines.map((line) => {
          if (!line.stationIds.includes(stationId)) return line;
          return {
            ...line,
            segments: line.segments.map((seg) => {
              if (seg.fromStationId !== stationId && seg.toStationId !== stationId) {
                return seg;
              }
              const fromSt = nextStationsMap.get(seg.fromStationId);
              const toSt = nextStationsMap.get(seg.toStationId);
              if (!fromSt || !toSt) return seg;
              return {
                ...seg,
                distanceKm: Math.max(
                  0.03,
                  polylineDistanceKm(buildSmoothSegmentPoints(fromSt, toSt, seg.waypoints))
                ),
              };
            }),
          };
        })
      );
      setSelectedStationId(stationId);
      showToast(
        lang === 'en'
          ? `${target.name} moved!`
          : `${target.name} reposicionada!`
      );
    },
    [
      stations,
      currentCity,
      activeElevation,
      catchmentRadiusMeters,
      effectivePreviewMode,
      cities,
      lang,
      pushUndoSnapshot,
      showToast,
    ]
  );

  const handleRenameStation = () => {
    const nextName = renameValue.trim();
    if (!selectedStationId || !nextName) return;
    const current = stations.find((s) => s.id === selectedStationId);
    if (!current || current.name === nextName) return;
    pushUndoSnapshot(
      lang === 'en' ? `Rename ${current.name}` : `Renomear ${current.name}`
    );
    setStations((prev) =>
      prev.map((s) => (s.id === selectedStationId ? { ...s, name: nextName } : s))
    );
    showToast(
      lang === 'en' ? 'Station/stop name updated.' : 'Nome da estação/ponto atualizado.'
    );
  };

  const handleStartEditLine = (line: TransitLine) => {
    if (editingLineId === line.id) {
      setEditingLineId(null);
      return;
    }
    setEditingLineId(line.id);
    setEditLineName(line.name);
    setEditLineCode(line.code);
  };

  const handleRenameLine = (lineId: string) => {
    const nextName = editLineName.trim();
    const nextCode = editLineCode.trim().toUpperCase();
    if (!nextName) return;
    const current = lines.find((l) => l.id === lineId);
    if (!current) return;
    const resolvedCode = nextCode || current.code;
    if (current.name === nextName && current.code === resolvedCode) {
      setEditingLineId(null);
      return;
    }
    pushUndoSnapshot(
      lang === 'en' ? `Rename line ${current.name}` : `Renomear linha ${current.name}`
    );
    setLines((prev) =>
      prev.map((l) =>
        l.id === lineId ? { ...l, name: nextName, code: resolvedCode } : l
      )
    );
    setEditingLineId(null);
    showToast(
      lang === 'en' ? 'Line updated.' : 'Nome/código da linha atualizado.'
    );
  };

  const handleDeleteStation = (stationId: string) => {
    const st = stations.find((s) => s.id === stationId);
    if (!st) return;

    pushUndoSnapshot(`Exclusão de ${st.name}`);

    const stationsMap = new Map(stations.map((s) => [s.id, s]));
    let bridgedCount = 0;

    setLines((prevLines) =>
      prevLines.map((line) => {
        if (!line.stationIds.includes(stationId)) return line;

        const wasCircular =
          line.stationIds.length >= 3 &&
          line.stationIds[0] === line.stationIds[line.stationIds.length - 1];

        let nextStationIds = line.stationIds.filter((id) => id !== stationId);
        // Deduplicate consecutive identical IDs if any
        nextStationIds = nextStationIds.filter(
          (id, idx) => idx === 0 || id !== nextStationIds[idx - 1]
        );

        if (wasCircular && nextStationIds.length >= 3) {
          if (nextStationIds[0] !== nextStationIds[nextStationIds.length - 1]) {
            nextStationIds.push(nextStationIds[0]);
          }
        }

        if (nextStationIds.length < 2) {
          return {
            ...line,
            stationIds: [],
            segments: [],
            expressStationIds: (line.expressStationIds ?? []).filter(
              (id) => id !== stationId
            ),
          };
        }

        const fallbackElev =
          line.segments.find(
            (s) => s.fromStationId === stationId || s.toStationId === stationId
          )?.elevation ?? LINE_MODE_SPECS[line.mode].allowedElevations[0];

        const nextSegments: LineSegment[] = [];
        for (let i = 0; i < nextStationIds.length - 1; i++) {
          const u = nextStationIds[i];
          const v = nextStationIds[i + 1];
          const existing = line.segments.find(
            (seg) =>
              (seg.fromStationId === u && seg.toStationId === v) ||
              (!line.isUnidirectional &&
                line.mode !== 'bus' &&
                seg.fromStationId === v &&
                seg.toStationId === u)
          );
          if (existing) {
            nextSegments.push(existing);
          } else {
            const fromSt = stationsMap.get(u);
            const toSt = stationsMap.get(v);
            if (fromSt && toSt) {
              const distKm = Math.max(0.05, haversineDistanceKm(fromSt, toSt));
              nextSegments.push({
                id: createId('seg'),
                fromStationId: u,
                toStationId: v,
                elevation: fallbackElev,
                distanceKm: distKm,
                costMillions: calculateSegmentCostMillions(
                  distKm,
                  fallbackElev,
                  line.mode,
                  getSegmentPoiCostFactor(fromSt, toSt, fallbackElev),
                  line.intercityTier
                ),
              });
              bridgedCount += 1;
            }
          }
        }

        return {
          ...line,
          stationIds: nextStationIds,
          segments: nextSegments,
          expressStationIds: (line.expressStationIds ?? []).filter(
            (id) => id !== stationId
          ),
        };
      })
    );

    setStations((prev) => prev.filter((s) => s.id !== stationId));
    if (selectedStationId === stationId) setSelectedStationId(null);
    if (connectFromStationId === stationId) setConnectFromStationId(null);

    const refund = getStationRefundMillions(
      st.kind ?? 'standard',
      st.buildCostMillions
    );
    setBudgetMillions((prev) => Number((prev + refund).toFixed(1)));
    playUndoSound(soundEnabled);
    showToast(
      bridgedCount > 0
        ? lang === 'en'
          ? `${st.name} removed — adjacent stops reconnected automatically.`
          : `${st.name} removida — estações vizinhas reconectadas automaticamente.`
        : lang === 'en'
          ? `${st.name} removed (+${formatCurrencyMillions(refund)}).`
          : `${st.name} removida (+${formatCurrencyMillions(refund)}).`
    );
  };

  const handleCreateLine = (e: React.FormEvent) => {
    e.preventDefault();
    const spec = LINE_MODE_SPECS[newLineMode];
    const setupCost = spec.implementationCostMillions;
    if (budgetMode === 'realistic' && budgetMillions < setupCost) {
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
    pushUndoSnapshot(`Criação da linha ${created.code}`);
    setLines((prev) => [...prev, created]);
    setBudgetMillions((prev) => Number((prev - setupCost).toFixed(2)));
    setActiveLineId(created.id);
    setConnectFromStationId(null);
    setPendingWaypoints([]);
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
    pushUndoSnapshot(`Remoção de trecho em ${line.code}`);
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
    showToast('Último trecho desfeito (reembolso de 80%).');
  };

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) {
      showToast('Nada para desfazer.');
      return;
    }
    const target = undoStack[undoStack.length - 1];
    const currentSnapshot: HistorySnapshot = {
      label: target.label,
      stations,
      lines,
      budgetMillions,
      activeLineId,
      connectFromStationId,
    };
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev.slice(-(MAX_HISTORY_STEPS - 1)), currentSnapshot]);
    setStations(target.stations);
    setLines(target.lines);
    setBudgetMillions(target.budgetMillions);
    setActiveLineId(target.activeLineId);
    setConnectFromStationId(target.connectFromStationId);
    setSelectedStationId(null);
    playUndoSound(soundEnabled);
    showToast(`Desfeito: ${target.label} (Ctrl+Z • 100% restaurado).`);
  }, [
    undoStack,
    stations,
    lines,
    budgetMillions,
    activeLineId,
    connectFromStationId,
    showToast,
  ]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) {
      showToast('Nada para refazer.');
      return;
    }
    const target = redoStack[redoStack.length - 1];
    const currentSnapshot: HistorySnapshot = {
      label: target.label,
      stations,
      lines,
      budgetMillions,
      activeLineId,
      connectFromStationId,
    };
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev.slice(-(MAX_HISTORY_STEPS - 1)), currentSnapshot]);
    setStations(target.stations);
    setLines(target.lines);
    setBudgetMillions(target.budgetMillions);
    setActiveLineId(target.activeLineId);
    setConnectFromStationId(target.connectFromStationId);
    setSelectedStationId(null);
    showToast(`Refeito: ${target.label} (Ctrl+Y).`);
  }, [
    redoStack,
    stations,
    lines,
    budgetMillions,
    activeLineId,
    connectFromStationId,
    showToast,
  ]);

  const simulatedRoute = useMemo(() => {
    if (!showNetworkHub || networkTab !== 'route' || !routeOriginId || !routeDestId) {
      return null;
    }
    return findBestTransitRoute(
      routeOriginId,
      routeDestId,
      stations,
      lines,
      tariffConfig
    );
  }, [showNetworkHub, networkTab, routeOriginId, routeDestId, stations, lines, tariffConfig]);

  const cityGoals = useMemo(
    () =>
      evaluateCityGoals({
        city: currentCity,
        stations,
        lines,
        carsRemovedPerDay: networkImpact.carsRemoved,
        coveragePct: populationCoveragePct,
        lang,
      }),
    [currentCity, stations, lines, networkImpact.carsRemoved, populationCoveragePct, lang]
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
        const evText = getLocalizedEventText(picked, lang);
        showToast(
          lang === 'en'
            ? `City event: ${evText.title}!`
            : `Evento na cidade: ${evText.title}!`
        );
        return picked;
      });
    }, Math.max(20000, Math.round(70000 / simSpeed)));
    return () => clearInterval(timer);
  }, [simSpeed, lines, lang, showToast]);

  // Keyboard shortcuts: Ctrl+Z (undo), 1/2/3 (tools), Space (pause/play), H (photo mode), Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (inInput) return;
        e.preventDefault();
        handleUndo();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))
      ) {
        if (inInput) return;
        e.preventDefault();
        handleRedo();
      } else if (!inInput && e.key === '1') {
        setTool('station');
        setConnectFromStationId(null);
      } else if (!inInput && e.key === '2') {
        setTool('connect');
        ensureLineExistsOrOpenModal();
      } else if (!inInput && e.key === '3') {
        setTool('select');
        setConnectFromStationId(null);
      } else if (!inInput && e.code === 'Space') {
        e.preventDefault();
        setSimSpeed((s) => (s === 0 ? 1 : 0));
      } else if (!inInput && e.key.toLowerCase() === 'h') {
        setPhotoMode((p) => !p);
      } else if (e.key === 'Escape' && photoMode) {
        setPhotoMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, photoMode, ensureLineExistsOrOpenModal]);

  const handleDeleteLine = (lineId: string) => {
    const line = lines.find((l) => l.id === lineId);
    if (!line) return;
    pushUndoSnapshot(`Exclusão da linha ${line.code}`);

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

  const handleToggleExpress = (lineId: string) => {
    setLines((prev) =>
      prev.map((l) => {
        if (l.id !== lineId) return l;
        const nextExpress = !l.isExpress;
        const defaultStops =
          l.expressStationIds && l.expressStationIds.length > 0
            ? l.expressStationIds
            : l.stationIds.length >= 2
              ? [l.stationIds[0], l.stationIds[l.stationIds.length - 1]]
              : [];
        return { ...l, isExpress: nextExpress, expressStationIds: defaultStops };
      })
    );
  };

  const handleToggleExpressStop = (lineId: string, stationId: string) => {
    setLines((prev) =>
      prev.map((l) => {
        if (l.id !== lineId) return l;
        const current = new Set(l.expressStationIds ?? []);
        if (current.has(stationId)) current.delete(stationId);
        else current.add(stationId);
        return { ...l, expressStationIds: Array.from(current) };
      })
    );
  };

  const handleToggleAutoFleet = (lineId: string) => {
    setLines((prev) =>
      prev.map((l) =>
        l.id === lineId ? { ...l, autoFleetPeak: !l.autoFleetPeak } : l
      )
    );
  };

  const handleToggleUnidirectional = (lineId: string) => {
    setLines((prev) =>
      prev.map((l) =>
        l.id === lineId ? { ...l, isUnidirectional: !l.isUnidirectional } : l
      )
    );
  };

  const handleTakeLoan = (
    principalMillions: number,
    interestRatePct: number,
    label: string
  ) => {
    if (loans.length >= 3) {
      showToast('Limite de 3 empréstimos ativos simultâneos atingido.');
      return;
    }
    const totalDue = Number((principalMillions * (1 + interestRatePct / 100)).toFixed(1));
    const paymentPerCycle = Number((totalDue / 25).toFixed(2));
    const newLoan: LoanRecord = {
      id: `loan-${Date.now().toString(36)}`,
      label,
      principalMillions,
      remainingMillions: totalDue,
      interestRatePct,
      paymentPerCycleMillions: paymentPerCycle,
    };
    setLoans((prev) => [...prev, newLoan]);
    setBudgetMillions((prev) => Number((prev + principalMillions).toFixed(1)));
    showToast(`Empréstimo de R$ ${principalMillions} mi creditado!`);
  };

  const handleRepayLoan = (loanId: string) => {
    const target = loans.find((l) => l.id === loanId);
    if (!target) return;
    if (budgetMode === 'realistic' && budgetMillions < target.remainingMillions) {
      showToast('Orçamento insuficiente para quitar este empréstimo.');
      return;
    }
    setBudgetMillions((prev) =>
      Number((prev - target.remainingMillions).toFixed(1))
    );
    setLoans((prev) => prev.filter((l) => l.id !== loanId));
    showToast(`${target.label} quitado!`);
  };

  const handleRenewFleet = () => {
    const activeLines = lines.filter((l) => l.segments.length > 0);
    if (activeLines.length === 0) {
      showToast('Nenhuma linha ativa para renovar frota.');
      return;
    }
    const renewCost = getTotalFleetRenewalCostMillions(lines);
    if (budgetMode === 'realistic' && budgetMillions < renewCost) {
      showToast(
        `Orçamento insuficiente (precisa de ${formatCurrencyMillions(renewCost)} para renovar a frota).`
      );
      return;
    }
    setBudgetMillions((prev) => Number((prev - renewCost).toFixed(1)));
    setLines((prev) => prev.map((l) => ({ ...l, fleetAgeCycles: 0 })));
    showToast(
      `Frota renovada (-${formatCurrencyMillions(renewCost)})! Manutenção reduzida.`
    );
  };

  const handleSuggestCorridor = () => {
    const suggestion = suggestSmartCorridor(currentCity, stations, lines, lang);
    if (!suggestion) {
      showToast(
        lang === 'en'
          ? 'Not enough hubs to suggest a corridor.'
          : 'Não há polos suficientes para sugerir um traçado.'
      );
      return;
    }
    setSuggestedCorridor(suggestion);
    const firstPole = suggestion.poles[0];
    if (firstPole) {
      setFocusTarget({
        lat: firstPole.lat,
        lng: firstPole.lng,
        label: suggestion.title,
        key: Date.now(),
      });
    }
  };

  const handleApplySuggestedCorridor = (corridor: SuggestedCorridor) => {
    if (budgetMode === 'realistic' && budgetMillions < corridor.estimatedCostMillions) {
      showToast(
        `Orçamento insuficiente (precisa de ${formatCurrencyMillions(corridor.estimatedCostMillions)}).`
      );
      return;
    }

    const createdStations: Station[] = [];
    const lineStationIds: string[] = [];
    const existingList = [...stations];

    for (const pole of corridor.poles) {
      const nearby = existingList.find(
        (s) => haversineDistanceKm(s, pole) <= 0.65
      );
      if (nearby) {
        lineStationIds.push(nearby.id);
      } else {
        const st: Station = {
          id: `st-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          name: pole.name,
          lat: pole.lat,
          lng: pole.lng,
          kind: corridor.stationKind,
          createdAt: Date.now(),
          impact: estimateStationImpact(
            pole.lat,
            pole.lng,
            currentCity,
            existingList,
            corridor.elevation,
            catchmentRadiusMeters,
            corridor.mode,
            corridor.stationKind
          ),
        };
        createdStations.push(st);
        existingList.push(st);
        lineStationIds.push(st.id);
      }
    }

    const segments: LineSegment[] = [];
    for (let i = 0; i < lineStationIds.length - 1; i++) {
      const fromSt = existingList.find((s) => s.id === lineStationIds[i]);
      const toSt = existingList.find((s) => s.id === lineStationIds[i + 1]);
      if (!fromSt || !toSt) continue;
      const distKm = Math.max(
        0.2,
        haversineDistanceKm(fromSt, toSt)
      );
      segments.push({
        id: `seg-${Date.now().toString(36)}-${i}`,
        fromStationId: fromSt.id,
        toStationId: toSt.id,
        elevation: corridor.elevation,
        distanceKm: distKm,
        costMillions: calculateSegmentCostMillions(
          distKm,
          corridor.elevation,
          corridor.mode
        ),
      });
    }

    const modeSpec = LINE_MODE_SPECS[corridor.mode];
    const nextIdx = lines.length + 1;
    const newLine: TransitLine = {
      id: `line-${Date.now().toString(36)}`,
      name: `${modeSpec.shortLabel} ${corridor.title}`,
      code: `${modeSpec.defaultPrefix}${nextIdx}`,
      color: LINE_COLORS[(nextIdx - 1) % LINE_COLORS.length],
      mode: corridor.mode,
      stationIds: lineStationIds,
      segments,
      trainsPerDirection: 2,
      autoFleetPeak: true,
    };

    pushUndoSnapshot(`Traçado sugerido (${corridor.title})`);
    setBudgetMillions((prev) =>
      Number((prev - corridor.estimatedCostMillions).toFixed(1))
    );
    if (createdStations.length > 0) {
      setStations((prev) => [...prev, ...createdStations]);
    }
    setLines((prev) => [...prev, newLine]);
    setActiveLineId(newLine.id);
    setSuggestedCorridor(null);
    showToast(`Traçado "${newLine.name}" construído com sucesso!`);
  };

  const handleSaveNetwork = async () => {
    const payload: GameNetworkSave = {
      id: saveId,
      name: `${currentCity.name} (${lines.length} ${lang === 'en' ? 'lines' : 'linhas'}, ${stations.length} ${lang === 'en' ? 'st.' : 'est.'})`,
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
      await saveGameToDb(payload);
      await saveAutosaveToDb({
        city: currentCity,
        center: mapCenter,
        zoom: mapZoom,
        budgetMillions,
        stations,
        lines,
        tariffConfig,
        operatingSchedules,
      });
      const updatedSaves = await listSavedGamesFromDb();
      setSavedMaps(updatedSaves);
      setShowSaveDownloadPrompt(true);
      showToast(
        lang === 'en'
          ? 'Map saved to browser database!'
          : 'Mapa salvo no banco do navegador!'
      );
    } catch {
      showToast(
        lang === 'en' ? 'Failed to save to browser DB.' : 'Erro ao salvar no navegador.'
      );
    }
  };

  const handleOpenCityHub = async (tab: CityHubTab = 'profile') => {
    setCityTab(tab);
    setShowCityHub(true);
    if (tab === 'files') {
      const localSaves = await listSavedGamesFromDb();
      setSavedMaps(localSaves);
    }
  };

  const handleResumeMatch = async () => {
    if (!resumeCandidate) return;
    const preset =
      resumeCandidate.cityPreset ??
      cities.find((c) => c.id === resumeCandidate.cityId) ??
      DEFAULT_CITY;
    setCurrentCity(preset);
    setMapCenter(resumeCandidate.center);
    setMapZoom(resumeCandidate.zoom);
    setCityKey(`${preset.id}-${Date.now()}`);
    setBudgetMillions(resumeCandidate.budgetMillions);
    setStations(resumeCandidate.stations);
    setLines(resumeCandidate.lines);
    setTariffConfig(resumeCandidate.tariffConfig ?? { ...DEFAULT_TARIFF_CONFIG });
    setOperatingSchedules(
      resumeCandidate.operatingSchedules ?? { ...DEFAULT_OPERATING_SCHEDULES }
    );
    setActiveLineId(resumeCandidate.lines[0]?.id ?? null);
    setConnectFromStationId(null);
    setSelectedStationId(null);
    const savedHistory = await loadUndoHistoryFromDb();
    if (savedHistory) {
      setUndoStack(savedHistory.undoStack as HistorySnapshot[]);
      setRedoStack(savedHistory.redoStack as HistorySnapshot[]);
    }
    setResumeCandidate(null);
    showToast(
      lang === 'en'
        ? `Resumed match in ${preset.name}!`
        : `Partida retomada em ${preset.name}!`
    );
  };

  const handleDeclineResume = async () => {
    setResumeCandidate(null);
    await clearAutosaveFromDb();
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
    lastBackupAtRef.current = Date.now();
    try {
      localStorage.setItem('mcs_metro_last_backup_at', String(lastBackupAtRef.current));
    } catch {
      // Ignore storage errors
    }
    setShowBackupReminder(false);
    showToast(
      lang === 'en'
        ? 'Backup exported as .mcsmetro.json!'
        : 'Backup exportado em .mcsmetro.json!'
    );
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
      setUndoStack([]);
      setRedoStack([]);
      setShowCityHub(false);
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
    setUndoStack([]);
    setRedoStack([]);
    clearAutosaveFromDb();
    setShowCityHub(false);
    showToast(`Mapa "${save.name}" carregado!`);
  };

  const handleDeleteSave = async (id: string) => {
    try {
      await deleteSavedGameFromDb(id);
      setSavedMaps((prev) => prev.filter((s) => s.id !== id));
    } catch {
      showToast(lang === 'en' ? 'Failed to delete map.' : 'Erro ao remover mapa.');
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
    setShowCityHub(false);
    showToast('Chave Tracestrack Topo salva!');
  };

  return (
    <div className="app-shell">
      {/* Full-bleed interactive OpenStreetMap */}
      <MetroMap
        lang={lang}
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
        simMonthsElapsed={simMonthsElapsed}
        tariffConfig={tariffConfig}
        operatingSchedules={operatingSchedules}
        showStationLabels={showStationLabels}
        jumpToYearMinutes={jumpToYearMinutes}
        activeEvent={activeEvent}
        mapLayers={mapLayers}
        pendingWaypoints={pendingWaypoints}
        defaultOctilinear={routingShapeMode === 'octilinear'}
        selectedSegment={selectedSegment}
        highlightedRouteStationIds={
          simulatedRoute?.reachable ? simulatedRoute.stationPathIds : []
        }
        onMapClickAddStation={handleAddStation}
        onMapAddWaypoint={(lat, lng) =>
          setPendingWaypoints((prev) => [...prev, [lat, lng]])
        }
        onSelectSegment={(lineId, segmentId) => {
          setTool('select');
          setLeftCollapsed(false);
          setSelectedSegment({ lineId, segmentId });
          setSelectedStationId(null);
        }}
        onUpdateSegmentWaypoints={handleUpdateSegmentWaypoints}
        onMoveStation={handleMoveStation}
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
          title={
            lang === 'en'
              ? 'Return to panels (H or Esc)'
              : 'Voltar para os painéis (H ou Esc)'
          }
        >
          <Camera size={14} />
          {t(lang, 'exitPhotoMode')}
        </button>
      )}

      {/* Top HUD Bar (5 clean groups) */}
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

          {/* 1. Cidade / City */}
          <button
            className={`btn btn-sm ${activeEvent ? 'btn-event-active' : 'btn-ghost'}`}
            onClick={() => handleOpenCityHub('profile')}
            title={
              lang === 'en'
                ? 'Urban Profile, Hubs, Goals, Events, File & Map Layers'
                : 'Perfil Urbano, Polos, Metas, Eventos, Arquivo e Camadas do Mapa'
            }
          >
            {activeEvent ? <Zap size={14} /> : <Compass size={14} />}
            {t(lang, 'city')}
            <span className="hud-mini-badge">
              {liveStats?.networkMetrics.satisfactionPct ?? 0}% • {completedGoalsCount}/{cityGoals.length}
            </span>
          </button>

          {activeEvent && (() => {
            const evText = getLocalizedEventText(activeEvent, lang);
            return (
              <button
                className={`crisis-banner ${activeEvent.severity === 'crisis' ? '' : 'warning'}`}
                onClick={() => {
                  if (activeEvent.targetLat !== undefined && activeEvent.targetLng !== undefined) {
                    setFocusTarget({
                      lat: activeEvent.targetLat,
                      lng: activeEvent.targetLng,
                      label: activeEvent.targetLabel ?? evText.title,
                      key: Date.now(),
                    });
                  } else {
                    setCityTab('events');
                    setShowCityHub(true);
                  }
                }}
                title={`${evText.description} — ${lang === 'en' ? 'Click to focus on map' : 'Clique para focar no mapa'}`}
              >
                <AlertTriangle size={13} />
                <span>{evText.title}</span>
              </button>
            );
          })()}

          {/* 2. Rede / Network */}
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => setShowNetworkHub(true)}
            title={
              lang === 'en'
                ? 'Network Metrics, By Mode, Environment & A → B Route Simulator'
                : 'Métricas da Rede, Por Modal, Ambiental e Simular Trajeto A → B'
            }
          >
            <BarChart3 size={14} />
            {t(lang, 'network')}
          </button>
        </div>

        {/* 3. Financeiro (Orçamento + Saldo/Ciclo + Tarifas) */}
        <div className="hud-stats">
          <button
            className="stat-pill is-clickable finance-pill"
            onClick={() => setShowFinanceModal(true)}
            title={
              lang === 'en'
                ? 'Finance Hub: Budget, Fares & Free Transfers'
                : 'Central Financeira: Orçamento, Tarifas e Integrações'
            }
          >
            <Wallet size={14} className="finance-pill-icon" />
            <div className="finance-pill-values">
              <span
                className={`stat-val ${budgetMode === 'creative' ? 'accent' : budgetMillions < 0 ? 'amber' : 'accent'}`}
              >
                {budgetMode === 'creative'
                  ? formatCurrencyMillions(totalNetworkBuildCostMillions)
                  : formatCurrencyMillions(budgetMillions)}
              </span>
              {liveStats && liveStats.economy.totalDailyRiders > 0 ? (
                <span
                  className={`finance-sub ${liveStats.economy.netPerCycleMillions >= 0 ? 'pos' : 'neg'}`}
                >
                  {liveStats.economy.netPerCycleMillions >= 0 ? '+' : ''}
                  {formatCurrencyMillions(liveStats.economy.netPerCycleMillions)}/
                  {lang === 'en' ? 'cycle' : 'ciclo'}
                  {budgetMode === 'creative'
                    ? lang === 'en'
                      ? ' • Network ∞'
                      : ' • Malha ∞'
                    : ''}
                </span>
              ) : (
                <span className="finance-sub">
                  {budgetMode === 'creative'
                    ? lang === 'en'
                      ? 'Network Cost (∞)'
                      : 'Custo Malha (∞)'
                    : t(lang, 'finance')}
                </span>
              )}
            </div>
          </button>
        </div>

        {/* 4. Relógio & Velocidade + 5. Arquivo, Mapa, Foto */}
        <div className="hud-actions">
          <button
            className="clock-pill"
            onClick={() => setShowTimeModal(true)}
            title={
              lang === 'en'
                ? 'Calendar, Demand Curves & Mode Operating Hours'
                : 'Calendário, Gráficos de Fluxo e Horários por Modal'
            }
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

          <div
            className="speed-group"
            title={
              lang === 'en'
                ? 'Simulation speed (Shortcut: Space)'
                : 'Velocidade da simulação (Atalho: Espaço)'
            }
          >
            <button
              className={`speed-btn ${simSpeed === 0 ? 'active' : ''}`}
              onClick={() => setSimSpeed(0)}
              title={lang === 'en' ? 'Pause (Space)' : 'Pausar (Espaço)'}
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
            <button
              className="speed-btn"
              onClick={() => setShowResetConfirm(true)}
              title={lang === 'en' ? 'Reset match' : 'Resetar partida'}
            >
              <RotateCcw size={13} />
            </button>
          </div>

          <button
            className="btn btn-ghost btn-sm"
            onClick={() => {
              const next: Language = lang === 'pt' ? 'en' : 'pt';
              setLang(next);
              persistLanguage(next);
            }}
            title={lang === 'pt' ? 'Switch to English' : 'Mudar para Português'}
          >
            <Globe size={14} />
            {lang.toUpperCase()}
          </button>
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => {
              const next = !soundEnabled;
              setSoundEnabled(next);
              persistSoundEnabled(next);
            }}
            title={
              lang === 'en'
                ? soundEnabled
                  ? 'Mute sound effects'
                  : 'Enable sound effects'
                : soundEnabled
                  ? 'Silenciar efeitos sonoros'
                  : 'Ativar efeitos sonoros'
            }
          >
            {soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
          </button>
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => setShowTutorial(true)}
            title={lang === 'en' ? 'Quick Tutorial' : 'Tutorial Rápido'}
          >
            <HelpCircle size={14} />
          </button>
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => setPhotoMode(true)}
            title={t(lang, 'photoModeTitle')}
          >
            <Camera size={14} />
          </button>
          <a
            href="https://www.buymeacoffee.com/augsmachado"
            target="_blank"
            rel="noopener noreferrer"
            className="bmc-hud-link"
            title={
              lang === 'en'
                ? 'Support the project: Buy me a pizza!'
                : 'Apoie o projeto: Buy me a pizza!'
            }
          >
            <img
              src="https://img.buymeacoffee.com/button-api/?text=Buy me a pizza&emoji=🍕&slug=augsmachado&button_colour=FFDD00&font_colour=000000&font_family=Cookie&outline_colour=000000&coffee_colour=ffffff"
              alt="Buy me a pizza"
              className="bmc-hud-img"
            />
          </a>
        </div>
      </header>
      )}

      {/* Non-intrusive local backup reminder (every 15m of active building) */}
      {!photoMode && showBackupReminder && (
        <div className="tile-warning-banner">
          <span>
            {lang === 'en'
              ? 'Saves live in your browser (IndexedDB). Download a local .json backup to keep your network safe!'
              : 'Seus mapas ficam no navegador (IndexedDB). Baixe um backup .json no seu computador para não perder seu progresso!'}
          </span>
          <div className="tile-warning-actions">
            <button
              className="btn btn-primary btn-xs"
              onClick={handleExportGameJson}
            >
              <Download size={12} /> {lang === 'en' ? 'Download Backup' : 'Baixar Backup (.json)'}
            </button>
            <button
              className="btn btn-ghost btn-xs"
              onClick={() => {
                lastBackupAtRef.current = Date.now();
                setShowBackupReminder(false);
              }}
            >
              {lang === 'en' ? 'Remind later' : 'Lembrar depois'}
            </button>
          </div>
        </div>
      )}

      {/* Tile warning banner if Tracestrack needs API key */}
      {tileWarning && (
        <div className="tile-warning-banner">
          <span>{tileWarning}</span>
          <div className="tile-warning-actions">
            <button
              className="btn btn-primary btn-xs"
              onClick={() => handleOpenCityHub('map')}
            >
              {lang === 'en' ? 'Enter API Key' : 'Inserir API Key'}
            </button>
            <button
              className="btn btn-ghost btn-xs"
              onClick={() => {
                setBaseMapStyle('opentopomap');
                setTileWarning(null);
              }}
            >
              {lang === 'en' ? 'Use OpenTopoMap' : 'Usar OpenTopoMap'}
            </button>
            <button
              className="btn-icon-only"
              onClick={() => setTileWarning(null)}
              aria-label={lang === 'en' ? 'Close notice' : 'Fechar aviso'}
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Left Floating Panel: Construction Tools */}
      {!photoMode && (
      <aside className={`left-panel ${leftCollapsed ? 'is-collapsed' : ''}`}>
        <div className="panel-section">
          <div className="panel-header-row">
            <span className="panel-title">{t(lang, 'build')}</span>
            <button
              className="btn-icon-only"
              onClick={() => setLeftCollapsed((c) => !c)}
              title={leftCollapsed ? t(lang, 'expand') : t(lang, 'collapse')}
            >
              {leftCollapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
            </button>
          </div>
          {!leftCollapsed && (
          <div className="tool-grid">
            <button
              className={`tool-btn ${tool === 'station' ? 'active' : ''}`}
              title={lang === 'en' ? 'Shortcut: key 1' : 'Atalho: tecla 1'}
              onClick={() => {
                setTool('station');
                setConnectFromStationId(null);
              }}
            >
              <MapPin size={16} />
              <span>{t(lang, 'toolCreate')}</span>
            </button>
            <button
              className={`tool-btn ${tool === 'connect' ? 'active' : ''}`}
              title={lang === 'en' ? 'Shortcut: key 2' : 'Atalho: tecla 2'}
              onClick={() => {
                setTool('connect');
                ensureLineExistsOrOpenModal();
              }}
            >
              <Route size={16} />
              <span>{t(lang, 'toolConnect')}</span>
            </button>
            <button
              className={`tool-btn ${tool === 'select' ? 'active' : ''}`}
              title={lang === 'en' ? 'Shortcut: key 3' : 'Atalho: tecla 3'}
              onClick={() => {
                setTool('select');
                setConnectFromStationId(null);
              }}
            >
              <MousePointer size={16} />
              <span>{t(lang, 'toolEdit')}</span>
            </button>
          </div>
          )}

          {!leftCollapsed && (
            <>
              <button
                className="btn btn-xs btn-ghost"
                style={{ marginTop: 8, width: '100%' }}
                onClick={handleSuggestCorridor}
                title={
                  lang === 'en'
                    ? 'Analyzes uncovered high-demand hubs and suggests a new line'
                    : 'Analisa os polos geradores sem cobertura e sugere uma nova linha'
                }
              >
                <Sparkles size={13} /> {t(lang, 'suggestCorridor')}
              </button>

              {suggestedCorridor && (
                <div className="corridor-suggestion-card">
                  <strong>
                    {getModeLabel(lang, suggestedCorridor.mode)}: {suggestedCorridor.title}
                  </strong>
                  <span>
                    {suggestedCorridor.poles.length} {lang === 'en' ? 'stops' : 'paradas'} • {suggestedCorridor.totalDistanceKm} km •{' '}
                    {formatCurrencyMillions(suggestedCorridor.estimatedCostMillions)}
                  </span>
                  <span>{suggestedCorridor.reason}</span>
                  <div className="inline-actions">
                    <button
                      className="btn btn-xs btn-primary"
                      onClick={() => handleApplySuggestedCorridor(suggestedCorridor)}
                    >
                      {t(lang, 'buildCorridor')}
                    </button>
                    <button
                      className="btn btn-xs btn-ghost"
                      onClick={() => setSuggestedCorridor(null)}
                    >
                      {t(lang, 'dismiss')}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {!leftCollapsed && tool === 'station' && (
          <div className="panel-section">
            <div className="panel-header-row">
              <span className="panel-title">{t(lang, 'pointType')}</span>
            </div>
            <div className="point-kind-grid-4">
              <button
                className={`mode-btn ${newStationKind === 'bus_stop' ? 'active' : ''}`}
                onClick={() => {
                  setNewStationKind('bus_stop');
                  if (catchmentRadiusMeters > 5000) setCatchmentRadiusMeters(1000);
                }}
                title={
                  lang === 'en'
                    ? 'Exclusive for Bus and Trolleybus'
                    : 'Exclusivo para Ônibus e Trólebus'
                }
              >
                <strong>{lang === 'en' ? 'Bus Stop' : 'Ponto Ônibus'}</strong>
                <span className="mode-cap">{lang === 'en' ? 'R$ 50k' : 'R$ 50 mil'}</span>
              </button>
              <button
                className={`mode-btn ${newStationKind === 'pier' ? 'active' : ''}`}
                onClick={() => {
                  setNewStationKind('pier');
                  if (catchmentRadiusMeters > 5000) setCatchmentRadiusMeters(1000);
                }}
                title={
                  lang === 'en'
                    ? 'Exclusive for Ferries / Waterbuses (rivers, lakes, oceans)'
                    : 'Exclusivo para Balsas / Barcas / Ferrys (rios, lagos, oceanos)'
                }
              >
                <strong>{lang === 'en' ? 'Ferry Pier' : 'Atracadouro'}</strong>
                <span className="mode-cap">{lang === 'en' ? 'R$ 4M' : 'R$ 4 mi'}</span>
              </button>
              <button
                className={`mode-btn ${newStationKind === 'standard' ? 'active' : ''}`}
                onClick={() => {
                  setNewStationKind('standard');
                  if (catchmentRadiusMeters > 5000) setCatchmentRadiusMeters(1000);
                }}
                title={
                  lang === 'en'
                    ? 'For Metro, Light Rail, Monorail, BRT, Trolleybus, and Cable Car'
                    : 'Para Metrô, VLT, Monotrilho, BRT, Trólebus e Teleférico'
                }
              >
                <strong>{lang === 'en' ? 'Station' : 'Estação'}</strong>
                <span className="mode-cap">
                  {formatCurrencyMillions(
                    getStationBuildCostMillions('standard', effectivePreviewMode)
                  )}
                </span>
              </button>
              <button
                className={`mode-btn ${newStationKind === 'regional_station' ? 'active' : ''}`}
                onClick={() => {
                  setNewStationKind('regional_station');
                  setPreviewMode('intercity');
                  setCatchmentRadiusMeters(50000);
                }}
                title={
                  lang === 'en'
                    ? 'For Regional and High-Speed intercity trains'
                    : 'Para Trens Regionais e TAV entre cidades'
                }
              >
                <strong>{lang === 'en' ? 'Regional Stn' : 'Est. Regional'}</strong>
                <span className="mode-cap">{lang === 'en' ? 'R$ 55M' : 'R$ 55 mi'}</span>
              </button>
              <button
                className={`mode-btn span-2 ${newStationKind === 'terminal' ? 'active' : ''}`}
                onClick={() => setNewStationKind('terminal')}
                title={
                  lang === 'en'
                    ? 'Integrates all transit modes (urban, ferry, and regional)'
                    : 'Integra todos os modais (urbanos, hidroviários e regionais)'
                }
              >
                <strong>{lang === 'en' ? 'Hub Terminal' : 'Terminal Centralizador'}</strong>
                <span className="mode-cap">
                  {formatCurrencyMillions(
                    getStationBuildCostMillions('terminal', effectivePreviewMode)
                  )}
                </span>
              </button>
            </div>

            {newStationKind !== 'bus_stop' &&
              newStationKind !== 'pier' &&
              newStationKind !== 'regional_station' && (
              <>
                <div className="panel-header-row">
                  <span className="panel-title">{t(lang, 'refMode')}</span>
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
                      {getModeLabel(lang, m, 'short')}
                    </button>
                  ))}
                </div>
              </>
            )}

            <div className="panel-header-row">
              <span className="panel-title">{t(lang, 'analysisRadius')}</span>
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
              {lang === 'en' ? (
                <>
                  Hover over <strong>{currentCity.name}</strong> to preview the{' '}
                  {formatRadiusLabel(catchmentRadiusMeters)} radius and click to build{' '}
                  <strong>{getStationKindLabel(lang, newStationKind)}</strong> (
                  {formatCurrencyMillions(
                    getStationBuildCostMillions(newStationKind, effectivePreviewMode)
                  )}).
                </>
              ) : (
                <>
                  Passe o mouse no mapa de <strong>{currentCity.name}</strong> para ver o raio de{' '}
                  {formatRadiusLabel(catchmentRadiusMeters)} e clique para criar{' '}
                  <strong>{getStationKindLabel(lang, newStationKind)}</strong> (
                  {formatCurrencyMillions(
                    getStationBuildCostMillions(newStationKind, effectivePreviewMode)
                  )}).
                </>
              )}
            </div>

            {hoverImpact ? (
              <div className="impact-preview-card">
                <div className="impact-card-head">
                  <span>
                    {lang === 'en' ? 'Preview' : 'Prévia'} •{' '}
                    {getModeLabel(lang, effectivePreviewMode, 'short')} (
                    {formatRadiusLabel(catchmentRadiusMeters)})
                  </span>
                  {hoverImpact.overlapPct > 35 && (
                    <span className="overlap-warn">
                      {hoverImpact.overlapPct}%{' '}
                      {lang === 'en' ? 'overlap' : 'sobreposição'}
                    </span>
                  )}
                </div>

                <div className="impact-grid">
                  <div className="impact-metric">
                    <span className="impact-label">
                      <Users size={11} /> {lang === 'en' ? 'Population' : 'População'} (
                      {formatRadiusLabel(catchmentRadiusMeters)})
                    </span>
                    <strong className="impact-value">
                      {formatCompactNumber(hoverImpact.population5km)}
                    </strong>
                  </div>
                  <div className="impact-metric">
                    <span className="impact-label">
                      {lang === 'en' ? 'Est. demand' : 'Demanda estimada'}
                    </span>
                    <strong className="impact-value">
                      {formatCompactNumber(hoverImpact.dailyPassengers)}/
                      {lang === 'en' ? 'day' : 'dia'}
                    </strong>
                  </div>
                  <div className="impact-metric">
                    <span className="impact-label">
                      <Car size={11} /> {lang === 'en' ? 'Cars removed' : 'Carros fora das ruas'}
                    </span>
                    <strong className="impact-value green">
                      -{formatCompactNumber(hoverImpact.carsRemovedPerDay)}/
                      {lang === 'en' ? 'day' : 'dia'}
                    </strong>
                  </div>
                  <div className="impact-metric">
                    <span className="impact-label">
                      {lang === 'en' ? 'Time saved' : 'Tempo economizado'}
                    </span>
                    <strong className="impact-value">
                      ~{hoverImpact.avgTimeSavedMin}{' '}
                      {lang === 'en' ? 'min/trip' : 'min/viagem'}
                    </strong>
                  </div>
                  <div className="impact-metric">
                    <span className="impact-label">
                      <Leaf size={11} />{' '}
                      {lang === 'en' ? 'CO₂ cost (build)' : 'Custo CO₂ (obra)'}
                    </span>
                    <strong className="impact-value amber">
                      +{hoverImpact.constructionCo2Tons.toLocaleString(lang === 'en' ? 'en-US' : 'pt-BR')} t
                    </strong>
                  </div>
                  <div className="impact-metric">
                    <span className="impact-label">
                      {lang === 'en' ? 'Carbon payback' : 'Payback ambiental'}
                    </span>
                    <strong className="impact-value green">
                      {hoverImpact.paybackMonths >= 12
                        ? `${(hoverImpact.paybackMonths / 12).toFixed(1)} ${lang === 'en' ? 'yrs' : 'anos'}`
                        : `${hoverImpact.paybackMonths} ${lang === 'en' ? 'mo' : 'meses'}`}
                    </strong>
                  </div>
                </div>
                <div className="impact-footer">
                  {lang === 'en'
                    ? 'Net savings after payback:'
                    : 'Economia líquida após payback:'}{' '}
                  <strong>
                    -{hoverImpact.annualCo2SavedTons.toLocaleString(lang === 'en' ? 'en-US' : 'pt-BR')}{' '}
                    {lang === 'en' ? 'tCO₂/yr' : 'tCO₂/ano'}
                  </strong>
                  {hoverImpact.overlapPct > 0 && hoverImpact.overlapPct <= 35
                    ? ` • ${lang === 'en' ? 'Overlap:' : 'Sobreposição:'} ${hoverImpact.overlapPct}%`
                    : ''}
                </div>
              </div>
            ) : (
              <div className="impact-placeholder">
                {lang === 'en'
                  ? 'Move cursor over the map to estimate population, cars removed, and CO₂.'
                  : 'Mova o cursor sobre o mapa para calcular população, carros retirados e CO₂.'}
              </div>
            )}
          </div>
        )}

        {!leftCollapsed && tool === 'connect' && (
          <>
            <div className="panel-section">
              <div className="panel-header-row">
                <span className="panel-title">
                  {lang === 'en' ? 'Active Line' : 'Linha Ativa'}
                </span>
                <button
                  className="btn btn-xs btn-primary"
                  onClick={() => setShowNewLineModal(true)}
                >
                  <Plus size={12} /> {t(lang, 'newLine')}
                </button>
              </div>
              {lines.length === 0 ? (
                <div className="hint-box">{t(lang, 'noLinesYet')}</div>
              ) : (
                <div className="line-selector-list">
                  {lines.map((line) => (
                    <button
                      key={line.id}
                      className={`line-chip ${activeLine?.id === line.id ? 'active' : ''}`}
                      onClick={() => {
                        setActiveLineId(line.id);
                        setConnectFromStationId(null);
                        setPendingWaypoints([]);
                      }}
                    >
                      <span
                        className="line-swatch"
                        style={{ backgroundColor: line.color }}
                      />
                      <span className="line-chip-code">{line.code}</span>
                      <span className="line-chip-mode">
                        {getModeLabel(lang, line.mode, 'short').toUpperCase()}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="panel-section">
              <div className="panel-title">
                {lang === 'en'
                  ? 'Track Level & Routing'
                  : 'Como Conectar (Nível da Via)'}
              </div>
              <div className="mode-toggle" style={{ marginBottom: 8 }}>
                <button
                  type="button"
                  className={`mode-btn ${routingShapeMode === 'octilinear' ? 'active' : ''}`}
                  onClick={() => setRoutingShapeMode('octilinear')}
                >
                  {lang === 'en' ? '45°/90° Curves' : 'Curvas 45°/90°'}
                </button>
                <button
                  type="button"
                  className={`mode-btn ${routingShapeMode === 'straight' ? 'active' : ''}`}
                  onClick={() => setRoutingShapeMode('straight')}
                >
                  {lang === 'en' ? 'Straight Line' : 'Linha Reta'}
                </button>
              </div>
              <label className="toggle-inline" style={{ marginBottom: 8 }}>
                <input
                  type="checkbox"
                  checked={followStreets}
                  onChange={(e) => setFollowStreets(e.target.checked)}
                />
                <span>
                  {lang === 'en'
                    ? 'Follow streets (OSM) on surface'
                    : 'Seguir ruas (OSM) na superfície'}
                </span>
              </label>
              {connectFromStationId && (
                <div className="hint-box" style={{ marginBottom: 8 }}>
                  {lang === 'en'
                    ? 'Click empty map spots to add curve waypoints, or click destination station.'
                    : 'Clique em pontos vazios do mapa para curvar o traçado, ou clique na estação destino.'}
                  {pendingWaypoints.length > 0 && (
                    <button
                      className="btn btn-xs btn-ghost"
                      style={{ marginTop: 6, width: '100%' }}
                      onClick={() => setPendingWaypoints([])}
                    >
                      {lang === 'en'
                        ? `Clear ${pendingWaypoints.length} curve point(s)`
                        : `Limpar ${pendingWaypoints.length} ponto(s) de curva`}
                    </button>
                  )}
                </div>
              )}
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
                        <strong>{getElevationLabel(lang, elevKey, 'full')}</strong>
                        <span className="elev-speed">{spec.maxSpeedKmh} km/h</span>
                      </div>
                      <div className="elev-meta">
                        R$ {spec.costPerKmMillions} {lang === 'en' ? 'M/km' : 'mi/km'} •{' '}
                        {getElevationLabel(lang, elevKey, 'short')}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="panel-section hint-box">
              {connectFromStationId ? (
                <>
                  {lang === 'en' ? 'Origin:' : 'Origem:'}{' '}
                  <strong>
                    {stations.find((s) => s.id === connectFromStationId)?.name}
                  </strong>
                  .{' '}
                  {lang === 'en'
                    ? 'Click the next station on the map to connect!'
                    : 'Clique na próxima estação no mapa para conectar!'}
                  <button
                    className="btn btn-xs btn-ghost mt-2"
                    onClick={() => setConnectFromStationId(null)}
                  >
                    {lang === 'en' ? 'Cancel selection' : 'Cancelar seleção'}
                  </button>
                </>
              ) : lang === 'en' ? (
                'Click an origin station on the map, then click the destination station.'
              ) : (
                'Clique em uma estação de origem no mapa e depois na estação de destino.'
              )}
            </div>
          </>
        )}

        {!leftCollapsed && tool === 'select' && selectedSegment && (() => {
          const selLine = lines.find((l) => l.id === selectedSegment.lineId);
          const selSeg = selLine?.segments.find((s) => s.id === selectedSegment.segmentId);
          const fromSt = selSeg ? stations.find((s) => s.id === selSeg.fromStationId) : null;
          const toSt = selSeg ? stations.find((s) => s.id === selSeg.toStationId) : null;
          if (!selLine || !selSeg || !fromSt || !toSt) return null;
          return (
            <div className="panel-section">
              <div className="panel-title">
                {lang === 'en' ? 'Edit Segment Path' : 'Editar Traçado do Trecho'}
              </div>
              <div className="station-edit-box">
                <strong style={{ fontSize: 12 }}>
                  {selLine.code}: {fromSt.name} → {toSt.name}
                </strong>
                <span className="muted" style={{ fontSize: 11 }}>
                  {selSeg.distanceKm.toFixed(2)} km •{' '}
                  {(selSeg.waypoints?.length ?? 0)}{' '}
                  {lang === 'en' ? 'curve point(s)' : 'ponto(s) de curva'}
                </span>
                <span className="muted" style={{ fontSize: 11 }}>
                  {lang === 'en'
                    ? 'Drag blue points, click + to add, double/right-click to remove.'
                    : 'Arraste os pontos azuis, clique em + para adicionar ou duplo-clique para remover.'}
                </span>
                <div className="edit-actions">
                  <button
                    className="btn btn-xs btn-ghost"
                    onClick={() =>
                      handleApplyOctilinearToSegment(selLine.id, selSeg.id, 'default')
                    }
                  >
                    {lang === 'en' ? '45°/90° Curve' : 'Curva 45°/90°'}
                  </button>
                  <button
                    className="btn btn-xs btn-ghost"
                    onClick={() =>
                      handleApplyOctilinearToSegment(selLine.id, selSeg.id, 'toggle')
                    }
                  >
                    {lang === 'en' ? 'Flip Elbow' : 'Inverter Dobra'}
                  </button>
                </div>
                <div className="edit-actions">
                  <button
                    className="btn btn-xs btn-ghost"
                    onClick={() => handleUpdateSegmentWaypoints(selLine.id, selSeg.id, [])}
                  >
                    {lang === 'en' ? 'Straighten' : 'Deixar Reto'}
                  </button>
                  <button
                    className="btn btn-xs btn-primary"
                    onClick={() => handleRerouteSegmentOsm(selLine.id, selSeg.id)}
                  >
                    {lang === 'en' ? 'Re-route OSM' : 'Re-rotear OSM'}
                  </button>
                </div>
                <div style={{ marginTop: 4 }}>
                  <span className="muted" style={{ fontSize: 11, display: 'block', marginBottom: 4 }}>
                    {lang === 'en' ? 'Track Level:' : 'Nível da Via:'}
                  </span>
                  <div className="edit-actions" style={{ flexWrap: 'wrap' }}>
                    {LINE_MODE_SPECS[selLine.mode].allowedElevations.map((elevOpt) => (
                      <button
                        key={elevOpt}
                        className={`btn btn-xs ${selSeg.elevation === elevOpt ? 'btn-primary' : 'btn-ghost'}`}
                        onClick={() =>
                          handleUpdateSegmentElevation(selLine.id, selSeg.id, elevOpt)
                        }
                      >
                        {getElevationLabel(lang, elevOpt, 'short')}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="edit-actions" style={{ marginTop: 4 }}>
                  <button
                    className="btn btn-xs btn-danger"
                    onClick={() => handleDeleteSegment(selLine.id, selSeg.id)}
                  >
                    <Trash2 size={12} />{' '}
                    {lang === 'en' ? 'Delete Segment' : 'Excluir Trecho'}
                  </button>
                  <button
                    className="btn btn-xs btn-ghost"
                    onClick={() => setSelectedSegment(null)}
                  >
                    {lang === 'en' ? 'Done' : 'Concluir'}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        {!leftCollapsed && tool === 'select' && selectedStation && (
          <div className="panel-section">
            <div className="panel-title">
              {selectedStation.kind === 'terminal'
                ? lang === 'en'
                  ? 'Hub Terminal'
                  : 'Terminal Centralizador'
                : lang === 'en'
                  ? 'Selected Station / Stop'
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
                  {lang === 'en' ? 'Rename' : 'Renomear'}
                </button>
                <button
                  className="btn btn-xs btn-danger"
                  onClick={() => handleDeleteStation(selectedStation.id)}
                >
                  <Trash2 size={12} /> {lang === 'en' ? 'Delete' : 'Excluir'}
                </button>
              </div>
              <div>
                <span
                  className="muted"
                  style={{ fontSize: 11, display: 'block', marginBottom: 4 }}
                >
                  {lang === 'en' ? 'Station / Stop Type:' : 'Tipo de Estação / Ponto:'}
                </span>
                <div className="point-kind-grid-4">
                  {(
                    [
                      { kind: 'bus_stop' as StationKind, pt: 'Ponto Ônibus', en: 'Bus Stop' },
                      { kind: 'pier' as StationKind, pt: 'Atracadouro', en: 'Ferry Pier' },
                      { kind: 'standard' as StationKind, pt: 'Estação', en: 'Station' },
                      { kind: 'regional_station' as StationKind, pt: 'Est. Regional', en: 'Regional Stn' },
                      { kind: 'terminal' as StationKind, pt: 'Terminal Centralizador', en: 'Hub Terminal', span2: true },
                    ] as const
                  ).map((opt) => {
                    const curKind = selectedStation.kind ?? 'standard';
                    const refMode =
                      lines.find((l) => l.stationIds.includes(selectedStation.id))
                        ?.mode ?? effectivePreviewMode;
                    const costLabel =
                      opt.kind === 'terminal' && curKind !== 'terminal'
                        ? `+${formatCurrencyMillions(getPromoteTerminalCostMillions(selectedStation, refMode))}`
                        : formatCurrencyMillions(
                            getStationBuildCostMillions(opt.kind, refMode)
                          );
                    return (
                      <button
                        key={opt.kind}
                        className={`mode-btn ${'span2' in opt && opt.span2 ? 'span-2' : ''} ${curKind === opt.kind ? 'active' : ''}`}
                        onClick={() =>
                          handleChangeStationKind(selectedStation.id, opt.kind)
                        }
                      >
                        <strong>{lang === 'en' ? opt.en : opt.pt}</strong>
                        <span className="mode-cap">{costLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </aside>
      )}

      {/* Right Floating Panel: Lines & Bi-directional Train Fleet */}
      {!photoMode && (
      <aside className={`right-panel ${rightCollapsed ? 'is-collapsed' : ''}`}>
        <div className="panel-header-row">
          <span className="panel-title">
            {t(lang, 'lines')} ({lines.length}){' '}
            <ArrowLeftRight size={13} className="inline-icon" />
          </span>
          <div className="fleet-controls">
            {!rightCollapsed && (
              <button
                className="btn btn-xs btn-primary"
                onClick={() => setShowNewLineModal(true)}
              >
                <Plus size={12} /> {lang === 'en' ? 'Line' : 'Linha'}
              </button>
            )}
            <button
              className="btn-icon-only"
              onClick={() => setRightCollapsed((c) => !c)}
              title={rightCollapsed ? t(lang, 'expand') : t(lang, 'collapse')}
            >
              {rightCollapsed ? <ChevronLeft size={15} /> : <ChevronRight size={15} />}
            </button>
          </div>
        </div>

        {!rightCollapsed && (lines.length === 0 ? (
          <div className="empty-lines">
            <p>{lang === 'en' ? 'No lines created yet.' : 'Nenhuma linha criada ainda.'}</p>
            <p className="muted">
              {lang === 'en' ? (
                <>
                  1. Create stations by clicking on the map.
                  <br />
                  2. Use <strong>Connect</strong> and choose{' '}
                  <em>Underground</em>, <em>Street</em>, or <em>Elevated</em>.
                  <br />
                  3. Vehicles automatically run in both directions!
                </>
              ) : (
                <>
                  1. Crie estações clicando no mapa.
                  <br />
                  2. Use <strong>Conectar</strong> e escolha{' '}
                  <em>Subterrâneo</em>, <em>Nível da Rua</em> ou <em>Elevado</em>.
                  <br />
                  3. Os trens circulam automaticamente nos dois sentidos!
                </>
              )}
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
                  onClick={() => {
                        setActiveLineId(line.id);
                        setConnectFromStationId(null);
                        setPendingWaypoints([]);
                      }}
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
                          {getModeLabel(lang, line.mode, 'short')}
                          {line.mode === 'intercity'
                            ? ` (${INTERCITY_TIER_SPECS[line.intercityTier ?? 'high'].speedKmh} km/h)`
                            : ''}{' '}
                          • {lineKm.toFixed(1)} km
                        </div>
                      </div>
                    </div>
                    <div className="line-card-btns">
                      <button
                        className="btn-icon-only"
                        title={
                          lang === 'en'
                            ? 'Edit line name and code'
                            : 'Editar nome e código da linha'
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          handleStartEditLine(line);
                        }}
                      >
                        <Pencil size={14} />
                      </button>
                      {line.segments.length > 0 && (
                        <button
                          className="btn-icon-only"
                          title={
                            lang === 'en'
                              ? 'Undo last segment'
                              : 'Desfazer último trecho'
                          }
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
                        title={lang === 'en' ? 'Delete line' : 'Excluir linha'}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteLine(line.id);
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  {editingLineId === line.id && (
                    <div
                      className="station-edit-box"
                      style={{ marginBottom: 8 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div style={{ display: 'flex', gap: 6 }}>
                        <input
                          type="text"
                          className="text-input"
                          style={{ width: 68, textTransform: 'uppercase' }}
                          maxLength={6}
                          value={editLineCode}
                          placeholder={lang === 'en' ? 'Code' : 'Cód.'}
                          onChange={(e) => setEditLineCode(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleRenameLine(line.id);
                            if (e.key === 'Escape') setEditingLineId(null);
                          }}
                        />
                        <input
                          type="text"
                          className="text-input"
                          style={{ flex: 1 }}
                          value={editLineName}
                          placeholder={
                            lang === 'en' ? 'Line name' : 'Nome da linha'
                          }
                          onChange={(e) => setEditLineName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleRenameLine(line.id);
                            if (e.key === 'Escape') setEditingLineId(null);
                          }}
                          autoFocus
                        />
                      </div>
                      <div className="edit-actions">
                        <button
                          className="btn btn-xs btn-primary"
                          onClick={() => handleRenameLine(line.id)}
                        >
                          {lang === 'en' ? 'Save' : 'Salvar'}
                        </button>
                        <button
                          className="btn btn-xs"
                          onClick={() => setEditingLineId(null)}
                        >
                          {lang === 'en' ? 'Cancel' : 'Cancelar'}
                        </button>
                      </div>
                    </div>
                  )}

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
                          ({new Set(line.stationIds).size} {lang === 'en' ? 'stn.' : 'est.'})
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
                              {lStat.hasGap ? (
                                <span className="occ-tag critical">
                                  {lang === 'en'
                                    ? 'Open gap — reconnect in Connect (2)'
                                    : 'Trecho aberto — reconecte em Ligar (2)'}
                                </span>
                              ) : !lStat.isOperating ? (
                                <span className="occ-tag high">
                                  {lang === 'en' ? 'Out of service' : 'Fora de operação'} (
                                  {operatingSchedules[line.mode].startHour}h–
                                  {operatingSchedules[line.mode].endHour}h)
                                </span>
                              ) : (
                                <>
                                  <span>
                                    <strong>
                                      {lStat.activeRiders.toLocaleString(
                                        lang === 'en' ? 'en-US' : 'pt-BR'
                                      )}
                                    </strong>{' '}
                                    {lang === 'en' ? 'riding now' : 'usando agora'} (
                                    {formatCompactNumber(lStat.dailyRiders)}/
                                    {lang === 'en' ? 'day' : 'dia'})
                                  </span>
                                  <span className={`occ-tag ${occClass}`}>
                                    {lStat.occupancyPct}% {lang === 'en' ? 'load' : 'uso'}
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
                              {lang === 'en' ? 'Avg trip:' : 'Tempo médio:'}{' '}
                              <strong>~{lStat.avgTripMinutes} min</strong> •{' '}
                              {lang === 'en' ? 'Headway:' : 'Intervalo:'} {lStat.headwayMinutes}{' '}
                              min
                              {lStat.multimodalBonusPct > 0
                                ? ` • +${lStat.multimodalBonusPct}% ${lang === 'en' ? 'transfer boost' : 'integração'}`
                                : ''}
                              {(lStat.externalBoostPct ?? 0) > 0
                                ? ` • +${lStat.externalBoostPct}% ${lang === 'en' ? 'Regional/HSR' : 'Regional/TAV'}`
                                : ''}
                              {(lStat.todBoostPct ?? 0) > 0
                                ? ` • +${lStat.todBoostPct}% TOD`
                                : ''}
                              {lStat.portOrAirportTag === 'airport'
                                ? lang === 'en'
                                  ? ' • ✈ Airport'
                                  : ' • ✈ Aeroporto'
                                : lStat.portOrAirportTag === 'port'
                                  ? lang === 'en'
                                    ? ' • ⚓ Port'
                                    : ' • ⚓ Porto'
                                  : ''}
                            </div>
                            {(() => {
                              const lineNet = Number(
                                (
                                  lStat.revenuePerCycleMillions -
                                  lStat.operatingCostPerCycleMillions
                                ).toFixed(4)
                              );
                              return (
                                <div className="telemetry-sub" style={{ marginTop: 2 }}>
                                  {lang === 'en' ? 'Op. cost:' : 'Custo op:'}{' '}
                                  <span className="amber">
                                    -{formatCurrencyMillions(lStat.operatingCostPerCycleMillions)}
                                  </span>{' '}
                                  • {lineNet >= 0 ? (lang === 'en' ? 'Profit:' : 'Lucro:') : (lang === 'en' ? 'Loss:' : 'Prejuízo:')}{' '}
                                  <strong className={lineNet >= 0 ? 'accent' : 'amber'}>
                                    {lineNet >= 0 ? '+' : ''}
                                    {formatCurrencyMillions(lineNet)}/{lang === 'en' ? 'cycle' : 'ciclo'}
                                  </strong>
                                </div>
                              );
                            })()}
                          </div>
                        );
                      })()}
                    </>
                  ) : (
                    <div className="line-route-summary muted">
                      {lang === 'en'
                        ? 'No segments — connect stations on the map'
                        : 'Sem trechos — conecte estações no mapa'}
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
                              {getBusTypeLabel(lang, bt, 'label')} (
                              {BUS_VEHICLE_SPECS[bt].capacity} pax)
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
                        <option value={1}>
                          {lang === 'en' ? 'Articulated BRT (160 pax)' : 'Articulado BRT (160 pax)'}
                        </option>
                        <option value={2}>
                          {lang === 'en' ? 'Bi-Articulated BRT (220 pax)' : 'Bi-articulado BRT (220 pax)'}
                        </option>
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
                        <option value={1}>
                          {lang === 'en' ? 'Standard Trolleybus (95 pax)' : 'Trólebus Padrão (95 pax)'}
                        </option>
                        <option value={2}>
                          {lang === 'en' ? 'Articulated Trolleybus (165 pax)' : 'Trólebus Articulado (165 pax)'}
                        </option>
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
                        <option value={1}>
                          {lang === 'en' ? 'Fast Boat (180 pax)' : 'Lancha Rápida (180 pax)'}
                        </option>
                        <option value={2}>
                          {lang === 'en' ? 'Urban Waterbus (320 pax)' : 'Barca Urbana (320 pax)'}
                        </option>
                        <option value={3}>
                          {lang === 'en' ? 'Large Ferry (550 pax)' : 'Ferry Grande Porte (550 pax)'}
                        </option>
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
                        <option value={1}>
                          {lang === 'en' ? 'Cabin 8 pax' : 'Cabine 8 pax'}
                        </option>
                        <option value={2}>
                          {lang === 'en' ? 'Cabin 15 pax' : 'Cabine 15 pax'}
                        </option>
                        <option value={3}>
                          {lang === 'en' ? 'Double Cabin 30 pax' : 'Cabine Dupla 30 pax'}
                        </option>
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
                                {getIntercityTierLabel(lang, tk)}
                              </option>
                            )
                          )}
                        </select>
                        <div className="wagon-stepper">
                          <span>
                            {line.wagons ?? 6} {lang === 'en' ? 'cars' : 'carros'} •{' '}
                            <strong>
                              {getVehicleCapacity(line).toLocaleString(
                                lang === 'en' ? 'en-US' : 'pt-BR'
                              )}
                            </strong>{' '}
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
                          {lang === 'en' ? 'cars' : 'vagões'} •{' '}
                          <strong>
                            {getVehicleCapacity(line).toLocaleString(
                              lang === 'en' ? 'en-US' : 'pt-BR'
                            )}
                          </strong>{' '}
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
                          {line.mode === 'bus' || line.isUnidirectional ? (
                            <>
                              {lang === 'en' ? 'Fleet:' : 'Frota:'}{' '}
                              <strong>{line.trainsPerDirection}/{maxPerDir}</strong>{' '}
                              {line.mode === 'bus'
                                ? lang === 'en'
                                  ? 'buses'
                                  : 'ônibus'
                                : lang === 'en'
                                  ? 'veh.'
                                  : 'veíc.'}
                            </>
                          ) : (
                            <>
                              {lang === 'en' ? 'Fleet:' : 'Frota:'}{' '}
                              <strong>
                                {line.trainsPerDirection * 2}/{maxPerDir * 2}
                              </strong>{' '}
                              ({line.trainsPerDirection}/{lang === 'en' ? 'dir.' : 'sent.'})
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

                  <div
                    className="inline-actions"
                    style={{ marginTop: 6 }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      className={`btn btn-xs ${line.autoFleetPeak ? 'btn-primary' : 'btn-ghost'}`}
                      onClick={() => handleToggleAutoFleet(line.id)}
                      title={
                        lang === 'en'
                          ? 'Automatically boosts fleet during peak hours and scales down late at night'
                          : 'Reforça a frota automaticamente nos horários de pico e reduz na madrugada'
                      }
                    >
                      {t(lang, 'autoFleetPeak')} {line.autoFleetPeak ? '✓' : ''}
                    </button>
                    {line.mode !== 'bus' && (
                      <button
                        className={`btn btn-xs ${line.isUnidirectional ? 'btn-primary' : 'btn-ghost'}`}
                        onClick={() => handleToggleUnidirectional(line.id)}
                        title={
                          lang === 'en'
                            ? 'One-way / Circular loop (A → B → C → A)'
                            : 'Sentido único / Linha circular (A → B → C → A)'
                        }
                      >
                        {lang === 'en' ? 'One-Way' : 'Sentido Único'}{' '}
                        {line.isUnidirectional ? '✓' : ''}
                      </button>
                    )}
                    {line.stationIds.length >= 3 && (
                      <button
                        className={`btn btn-xs ${line.isExpress ? 'btn-primary' : 'btn-ghost'}`}
                        onClick={() => handleToggleExpress(line.id)}
                        title={
                          lang === 'en'
                            ? 'Skips intermediate stations not marked as Express Stop'
                            : 'Pula estações intermediárias não marcadas como Parada Expressa'
                        }
                      >
                        {t(lang, 'express')} {line.isExpress ? '✓' : ''}
                      </button>
                    )}
                  </div>

                  {line.isExpress && line.stationIds.length >= 3 && (
                    <div
                      className="express-stop-grid"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {Array.from(new Set(line.stationIds)).map((sid, idx, arr) => {
                        const st = stations.find((s) => s.id === sid);
                        if (!st) return null;
                        const isEndpoint = idx === 0 || idx === arr.length - 1;
                        const isStop =
                          isEndpoint ||
                          st.kind === 'terminal' ||
                          (line.expressStationIds ?? []).includes(sid);
                        return (
                          <button
                            key={sid}
                            className={`express-stop-chip ${isStop ? 'is-express' : ''}`}
                            disabled={isEndpoint}
                            onClick={() => handleToggleExpressStop(line.id, sid)}
                            title={
                              isEndpoint
                                ? lang === 'en'
                                  ? 'Line terminus (mandatory stop)'
                                  : 'Terminal da linha (parada obrigatória)'
                                : lang === 'en'
                                  ? 'Click to toggle express stop'
                                  : 'Clique para alternar parada expressa'
                            }
                          >
                            {st.name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ))}

        {!rightCollapsed && busiestStations.length > 0 && (
          <div className="busiest-section">
            <div className="panel-title">
              {lang === 'en'
                ? 'Longest Boarding Queues (Now)'
                : 'Maior Fila de Embarque (Agora)'}
            </div>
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
                    {queue?.waitingCount ?? 0} {lang === 'en' ? 'waiting' : 'esperando'}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </aside>
      )}

      {/* Floating Quick Toggle + Legend for 500m Hexagonal Density Layer */}
      {!photoMode && (() => {
        const legend = formatDensityLegendLabel(lang);
        return (
          <div className="density-float-bar">
            <button
              type="button"
              className={`density-toggle-btn ${mapLayers.showDemandHeatmap ? 'active' : ''}`}
              onClick={() =>
                setMapLayers((prev) => ({
                  ...prev,
                  showDemandHeatmap: !prev.showDemandHeatmap,
                }))
              }
              title={
                lang === 'en'
                  ? 'Toggle 500m hexagonal demographic density layer'
                  : 'Ligar/desligar camada de concentração demográfica (Hexágonos 500 m)'
              }
            >
              <Layers size={14} />
              <span>{legend.title}</span>
            </button>

            {mapLayers.showDemandHeatmap && (
              <div className="density-legend-card">
                <div className="density-gradient-bar" />
                <div className="density-legend-labels">
                  <span>{legend.low}</span>
                  <span>{legend.med}</span>
                  <span>{legend.high}</span>
                  <span>{legend.veryHigh}</span>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* Toast Notification */}
      {toast && <div className="toast-banner">{toast}</div>}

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
                  {lang === 'en' ? 'Period:' : 'Período:'}{' '}
                  <strong>{currentClock.periodLabel}</strong> •{' '}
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
                {lang === 'en' ? 'Charts & Clock' : 'Gráficos & Horário'}
              </button>
              <button
                className={`dossier-tab ${timeTab === 'schedules' ? 'active' : ''}`}
                onClick={() => setTimeTab('schedules')}
              >
                {lang === 'en' ? 'Operating Hours by Mode' : 'Funcionamento por Modal'}
              </button>
            </div>

            {timeTab === 'charts' ? (
              <>
                <div className="time-presets-row">
              <button
                className="btn btn-xs btn-ghost"
                onClick={() => handleJumpClock(0, 8, 0)}
              >
                {lang === 'en' ? 'Morning Peak (Mon 08:00)' : 'Pico Manhã (Seg 08h)'}
              </button>
              <button
                className="btn btn-xs btn-ghost"
                onClick={() => handleJumpClock(2, 12, 30)}
              >
                {lang === 'en' ? 'Lunch (Wed 12:30)' : 'Almoço (Qua 12h30)'}
              </button>
              <button
                className="btn btn-xs btn-ghost"
                onClick={() => handleJumpClock(4, 18, 0)}
              >
                {lang === 'en' ? 'Evening Peak (Fri 18:00)' : 'Pico Tarde (Sex 18h)'}
              </button>
              <button
                className="btn btn-xs btn-ghost"
                onClick={() => handleJumpClock(1, 2, 0)}
              >
                {lang === 'en' ? 'Late Night (02:00)' : 'Madrugada (02h)'}
              </button>
              <button
                className="btn btn-xs btn-ghost"
                onClick={() => handleJumpClock(5, 14, 0)}
              >
                {lang === 'en' ? 'Saturday (14:00)' : 'Sábado (14h)'}
              </button>
              <button
                className="btn btn-xs btn-ghost"
                onClick={() => handleJumpClock(6, 11, 0)}
              >
                {lang === 'en' ? 'Sunday (11:00)' : 'Domingo (11h)'}
              </button>
            </div>

            <div className="time-manual-row">
              <label className="form-label">
                {lang === 'en' ? 'Month' : 'Mês'}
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
                  {(lang === 'en' ? MONTHS_SHORT_EN : MONTHS_SHORT).map((m, idx) => (
                    <option key={m} value={idx}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>
              <label className="form-label flex-1">
                {lang === 'en' ? 'Day of Week' : 'Dia da Semana'}
                <select
                  className="text-input"
                  value={currentClock.dayIndex}
                  onChange={(e) =>
                    handleJumpClock(Number(e.target.value), currentClock.hour, 0)
                  }
                >
                  {(lang === 'en' ? WEEKDAYS_FULL_EN : WEEKDAYS_FULL).map((name, idx) => (
                    <option key={name} value={idx}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="form-label flex-1">
                {lang === 'en' ? 'Hour' : 'Hora'} (
                {String(currentClock.hour).padStart(2, '0')}h)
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
                {lang === 'en'
                  ? `24h Demand Curve (${currentClock.dayFull})`
                  : `Curva de Demanda 24h (${currentClock.dayFull})`}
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
                      title={
                        lang === 'en'
                          ? `${pt.label}: ${Math.round(pt.factor * 100)}% of baseline demand`
                          : `${pt.label}: ${Math.round(pt.factor * 100)}% da demanda base`
                      }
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
              <div className="panel-title">
                {lang === 'en'
                  ? 'Weekly Demand Comparison (Mon–Sun)'
                  : 'Volume Comparativo na Semana (Seg–Dom)'}
              </div>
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
                  const hasActiveModeLines = lines.some(
                    (l) => l.mode === modeKey && l.segments.length > 0
                  );
                  const isOpenNow =
                    hasActiveModeLines &&
                    isModeOperatingNow(
                      sched,
                      currentClock.dayIndex,
                      currentClock.hour
                    );
                  return (
                    <div key={modeKey} className="schedule-card">
                      <div className="schedule-head">
                        <div>
                          <strong>{getModeLabel(lang, modeKey)}</strong>
                          <span
                            className={`schedule-status ${isOpenNow ? 'open' : 'closed'}`}
                          >
                            {!hasActiveModeLines
                              ? lang === 'en'
                                ? 'Not built (Closed)'
                                : 'Sem linhas (Fechado)'
                              : isOpenNow
                                ? lang === 'en'
                                  ? 'Operating now'
                                  : 'Em operação agora'
                                : lang === 'en'
                                  ? 'Closed now'
                                  : 'Fechado agora'}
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
                          <span>{lang === 'en' ? '24 hours' : '24 horas'}</span>
                        </label>
                      </div>

                      <div className="schedule-controls">
                        <div className="day-chips">
                          {(lang === 'en' ? WEEKDAYS_SHORT_EN : WEEKDAYS_SHORT).map(
                            (dLabel, dIdx) => {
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
                            }
                          )}
                        </div>

                        {!sched.is24h && (
                          <div className="schedule-hours">
                            <label className="hour-label">
                              {lang === 'en' ? 'Start' : 'Início'}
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
                              {lang === 'en' ? 'End' : 'Fim'}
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

      {/* Modal: New Transit Line */}
      {showNewLineModal && (
        <div className="modal-backdrop" onClick={() => setShowNewLineModal(false)}>
          <div className="modal-card modal-sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{lang === 'en' ? 'New Transit Line' : 'Nova Linha de Transporte'}</h2>
              <button
                className="btn-icon-only"
                onClick={() => setShowNewLineModal(false)}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreateLine} className="modal-form">
              <label className="form-label">
                {lang === 'en' ? 'Mode' : 'Modal'}
                <div className="mode-grid-4">
                  {(Object.keys(LINE_MODE_SPECS) as LineMode[]).map((modeKey) => {
                    const spec = LINE_MODE_SPECS[modeKey];
                    const shortLabel = getModeLabel(lang, modeKey, 'short');
                    return (
                      <button
                        key={modeKey}
                        type="button"
                        className={`mode-btn ${newLineMode === modeKey ? 'active' : ''}`}
                        onClick={() => {
                          setNewLineMode(modeKey);
                          setNewLineCode(`${spec.defaultPrefix}${lines.length + 1}`);
                          setNewLineName(`${shortLabel} ${lines.length + 1}`);
                          if (modeKey === 'metro') setNewLineWagons(6);
                          else if (modeKey === 'monorail') setNewLineWagons(4);
                          else if (modeKey === 'intercity') setNewLineWagons(6);
                          else if (modeKey === 'vlt' || modeKey === 'brt' || modeKey === 'ferry' || modeKey === 'cable_car') setNewLineWagons(2);
                          else if (modeKey === 'trolleybus') setNewLineWagons(1);
                        }}
                      >
                        <strong>{shortLabel}</strong>
                        <span className="mode-cap">
                          {spec.trainCapacity} pax • {lang === 'en' ? 'Setup:' : 'Impl:'}{' '}
                          {formatCurrencyMillions(spec.implementationCostMillions)}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {lang === 'pt' && (
                  <span className="muted">{LINE_MODE_SPECS[newLineMode].description}</span>
                )}
              </label>

              <div className="form-row">
                <label className="form-label">
                  {lang === 'en' ? 'Code' : 'Código'}
                  <input
                    className="text-input"
                    value={newLineCode}
                    maxLength={5}
                    onChange={(e) => setNewLineCode(e.target.value)}
                    required
                  />
                </label>
                <label className="form-label flex-1">
                  {lang === 'en' ? 'Line Name' : 'Nome da Linha'}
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
                  {lang === 'en' ? 'Speed Tier' : 'Categoria de Velocidade'}
                  <div className="mode-toggle">
                    {(Object.keys(INTERCITY_TIER_SPECS) as IntercitySpeedTier[]).map(
                      (tk) => (
                        <button
                          key={tk}
                          type="button"
                          className={`mode-btn ${newLineIntercityTier === tk ? 'active' : ''}`}
                          onClick={() => setNewLineIntercityTier(tk)}
                        >
                          {getIntercityTierLabel(lang, tk)}
                        </button>
                      )
                    )}
                  </div>
                </label>
              )}

              <label className="form-label">
                {newLineMode === 'bus'
                  ? lang === 'en'
                    ? 'Bus Type'
                    : 'Tipo de Ônibus'
                  : newLineMode === 'brt'
                    ? lang === 'en'
                      ? 'BRT Vehicle'
                      : 'Veículo BRT'
                    : newLineMode === 'trolleybus'
                      ? lang === 'en'
                        ? 'Trolleybus Type'
                        : 'Tipo de Trólebus'
                      : newLineMode === 'ferry'
                        ? lang === 'en'
                          ? 'Vessel Type'
                          : 'Embarcação'
                        : newLineMode === 'cable_car'
                          ? lang === 'en'
                            ? 'Cabin Capacity'
                            : 'Capacidade da Cabine'
                          : lang === 'en'
                            ? `Car Count (${newLineWagons} • ${getVehicleCapacity({ mode: newLineMode, wagons: newLineWagons, busType: newLineBusType, intercityTier: newLineIntercityTier }).toLocaleString('en-US')} pax)`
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
                            <strong>{getBusTypeLabel(lang, bt, 'short')}</strong>
                            <span className="mode-cap">{bSpec.capacity} pax</span>
                          </button>
                        );
                      })}
                  </div>
                ) : newLineMode === 'brt' ? (
                  <div className="mode-toggle">
                    {[
                      { v: 1, label: lang === 'en' ? 'Articulated 160' : 'Articulado 160' },
                      { v: 2, label: lang === 'en' ? 'Bi-Art. 220' : 'Bi-art. 220' },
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
                      { v: 1, label: lang === 'en' ? 'Standard 95 pax' : 'Padrão 95 pax' },
                      { v: 2, label: lang === 'en' ? 'Articulated 165 pax' : 'Articulado 165 pax' },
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
                      { v: 1, label: lang === 'en' ? 'Fast Boat 180' : 'Lancha 180' },
                      { v: 2, label: lang === 'en' ? 'Waterbus 320' : 'Barca 320' },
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
                      { v: 3, label: lang === 'en' ? 'Double 30 pax' : 'Dupla 30 pax' },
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
                {lang === 'en' ? 'Line Color' : 'Cor da Linha'}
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
                  {lang === 'en' ? 'Cancel' : 'Cancelar'}
                </button>
                <button type="submit" className="btn btn-primary">
                  {newLineMode === 'bus'
                    ? `${lang === 'en' ? 'Create Line' : 'Criar Linha'} (-${formatCurrencyMillions(LINE_MODE_SPECS[newLineMode].implementationCostMillions)})`
                    : `${lang === 'en' ? 'Create Two-Way Line' : 'Criar Linha Bi-direcional'} (-${formatCurrencyMillions(LINE_MODE_SPECS[newLineMode].implementationCostMillions)})`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showResetConfirm && (
        <div
          className="modal-backdrop"
          onClick={() => setShowResetConfirm(false)}
        >
          <div className="modal-card modal-sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>
                <RotateCcw size={16} className="inline-icon" />{' '}
                {lang === 'en' ? 'Reset current match?' : 'Resetar partida atual?'}
              </h2>
              <button
                className="btn-icon-only"
                onClick={() => setShowResetConfirm(false)}
              >
                <X size={18} />
              </button>
            </div>
            <p className="muted">
              {lang === 'en'
                ? `This will clear all stations, lines, loans, and reset ${currentCity.name}'s budget to ${formatCurrencyMillions(currentCity.initialBudgetMillions)}.`
                : `Isso removerá todas as estações, linhas, empréstimos e restaurará o orçamento inicial de ${currentCity.name} (${formatCurrencyMillions(currentCity.initialBudgetMillions)}).`}
            </p>
            <div className="modal-footer">
              <button
                className="btn btn-ghost"
                onClick={() => setShowResetConfirm(false)}
              >
                {lang === 'en' ? 'Cancel' : 'Cancelar'}
              </button>
              <button className="btn btn-danger" onClick={handleResetMatch}>
                <RotateCcw size={14} /> {lang === 'en' ? 'Reset Match' : 'Resetar Partida'}
              </button>
            </div>
          </div>
        </div>
      )}

      {resumeCandidate && (
        <div className="modal-backdrop">
          <div className="modal-card modal-sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>
                <Compass size={16} className="inline-icon" /> {t(lang, 'resumeTitle')}
              </h2>
            </div>
            <p className="muted">{t(lang, 'resumeDesc')}</p>
            <div className="dossier-stat-box">
              <strong>{resumeCandidate.cityName}</strong>
              <span className="muted">
                {resumeCandidate.lines.length} {lang === 'en' ? 'lines' : 'linhas'} •{' '}
                {resumeCandidate.stations.length} {lang === 'en' ? 'stations' : 'estações'}
              </span>
            </div>
            <div className="modal-footer">
              <button className="btn btn-ghost" onClick={handleDeclineResume}>
                {t(lang, 'startFresh')}
              </button>
              <button className="btn btn-primary" onClick={handleResumeMatch}>
                {t(lang, 'resumeMatch')}
              </button>
            </div>
          </div>
        </div>
      )}

      {showSaveDownloadPrompt && (
        <div
          className="modal-backdrop"
          onClick={() => setShowSaveDownloadPrompt(false)}
        >
          <div className="modal-card modal-sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>
                <Download size={16} className="inline-icon" /> {t(lang, 'savePromptTitle')}
              </h2>
              <button
                className="btn-icon-only"
                onClick={() => setShowSaveDownloadPrompt(false)}
              >
                <X size={18} />
              </button>
            </div>
            <p className="muted">{t(lang, 'savePromptDesc')}</p>
            <div className="modal-footer">
              <button
                className="btn btn-ghost"
                onClick={() => setShowSaveDownloadPrompt(false)}
              >
                {t(lang, 'notNow')}
              </button>
              <button
                className="btn btn-primary"
                onClick={() => {
                  handleExportGameJson();
                  setShowSaveDownloadPrompt(false);
                }}
              >
                <Download size={14} /> {t(lang, 'downloadJson')}
              </button>
            </div>
          </div>
        </div>
      )}

      <Suspense fallback={null}>
        {showCityHub && (
          <CityHubModal
            lang={lang}
            city={currentCity}
            cities={cities}
            activeTab={cityTab}
            onTabChange={(t) => handleOpenCityHub(t)}
            goals={cityGoals}
            satisfactionPct={liveStats?.networkMetrics.satisfactionPct ?? 0}
            difficultyMode={difficultyMode}
            onChangeDifficultyMode={(mode) => {
              setDifficultyMode(mode);
              showToast(
                mode === 'realistic'
                  ? lang === 'en'
                    ? 'Realistic Mode enabled: dynamic crises & weather.'
                    : 'Modo Realista ativado: crises e clima dinâmicos.'
                  : lang === 'en'
                    ? 'Free/Relaxed Mode enabled: automatic crises disabled.'
                    : 'Modo Livre/Relaxado ativado: sem crises automáticas.'
              );
            }}
            activeEvent={activeEvent}
            onToggleEvent={(ev) => {
              setActiveEvent(ev);
              if (ev) {
                const evText = getLocalizedEventText(ev, lang);
                showToast(
                  lang === 'en'
                    ? `Event "${evText.title}" activated!`
                    : `Evento "${evText.title}" ativado!`
                );
              } else {
                showToast(lang === 'en' ? 'Event ended.' : 'Evento encerrado.');
              }
            }}
            onFocusPole={handleFocusPole}
            savedMaps={savedMaps}
            citySearchQuery={citySearchQuery}
            onCitySearchQueryChange={setCitySearchQuery}
            citySearchResults={citySearchResults}
            isSearchingCity={isSearchingCity}
            isBuildingCustomCity={isBuildingCustomCity}
            onSearchCity={handleSearchCity}
            onSelectCustomCity={handleSelectCustomCity}
            onStartNewCity={handleStartNewCity}
            onSaveNetwork={handleSaveNetwork}
            onLoadSave={handleLoadSave}
            onDeleteSave={handleDeleteSave}
            onExportJson={handleExportGameJson}
            onExportGeoJson={handleExportGeoJson}
            onImportFile={handleImportGameFile}
            baseMapStyle={baseMapStyle}
            onChangeBaseMapStyle={setBaseMapStyle}
            showStationLabels={showStationLabels}
            onChangeShowStationLabels={setShowStationLabels}
            mapLayers={mapLayers}
            onChangeMapLayers={setMapLayers}
            tracestrackKey={tracestrackKey}
            onChangeTracestrackKey={setTracestrackKey}
            onSaveTracestrackKey={handleSaveTracestrackKey}
            onClose={() => setShowCityHub(false)}
          />
        )}

        {showNetworkHub && (
          <NetworkHubModal
            lang={lang}
            city={currentCity}
            clock={currentClock}
            activeTab={networkTab}
            onTabChange={(t) => {
              if (t === "route") {
                if (!routeOriginId && stations.length >= 1) setRouteOriginId(stations[0].id);
                if (!routeDestId && stations.length >= 2) setRouteDestId(stations[1].id);
              }
              setNetworkTab(t);
            }}
            stations={stations}
            linesCount={lines.length}
            totalKm={totalKm}
            totalFleetCount={totalFleetCount}
            populationCoveragePct={populationCoveragePct}
            liveStats={liveStats}
            stationsBreakdown={stationsBreakdown}
            kmByMode={kmByMode}
            fleetByMode={fleetByMode}
            impactByMode={impactByMode}
            networkImpact={networkImpact}
            routeOriginId={routeOriginId}
            routeDestId={routeDestId}
            onRouteOriginChange={setRouteOriginId}
            onRouteDestChange={setRouteDestId}
            simulatedRoute={simulatedRoute}
            onClose={() => setShowNetworkHub(false)}
          />
        )}

        {showFinanceModal && (
          <FinanceHubModal
            lang={lang}
            activeTab={financeTab}
            onTabChange={setFinanceTab}
            budgetMillions={budgetMillions}
            budgetMode={budgetMode}
            onChangeBudgetMode={(mode) => {
              setBudgetMode(mode);
              try {
                localStorage.setItem('mcs_metro_budget_mode', mode);
              } catch {
                // Ignore storage errors
              }
              showToast(
                mode === 'creative'
                  ? lang === 'en'
                    ? 'Creative Mode: unlimited spending (negative budget allowed).'
                    : 'Modo Criativo ativado: obras sem limite (saldo pode ficar negativo).'
                  : lang === 'en'
                    ? 'Realistic Budget Mode enabled.'
                    : 'Modo de Orçamento Realista ativado.'
              );
            }}
            liveStats={liveStats}
            lines={lines}
            stations={stations}
            tariffConfig={tariffConfig}
            onChangeTariffConfig={setTariffConfig}
            loans={loans}
            onTakeLoan={handleTakeLoan}
            onRepayLoan={handleRepayLoan}
            onRenewFleet={handleRenewFleet}
            cashflowHistory={cashflowHistory}
            onApplyAndClose={() => {
              setShowFinanceModal(false);
              showToast(
                lang === 'en'
                  ? 'Financial policy updated!'
                  : 'Política tarifária atualizada!'
              );
            }}
            onClose={() => setShowFinanceModal(false)}
          />
        )}

        {showTutorial && (
          <TutorialModal
            lang={lang}
            onClose={() => {
              setShowTutorial(false);
              try {
                localStorage.setItem('mcs_metro_tutorial_seen', 'true');
              } catch {
                // Ignore storage errors
              }
            }}
          />
        )}
      </Suspense>
    </div>
  );
}
