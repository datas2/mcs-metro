import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Building2,
  Car,
  Compass,
  FolderOpen,
  Layers,
  Leaf,
  MapPin,
  MousePointer,
  Pause,
  Play,
  Plus,
  Route,
  Save,
  Search,
  Settings,
  TrainFront,
  Trash2,
  Undo2,
  Users,
  X,
} from 'lucide-react';
import {
  ELEVATION_SPECS,
  LINE_COLORS,
  LINE_MODE_SPECS,
  type CityPole,
  type CityPreset,
  type GameNetworkSave,
  type LineMode,
  type Station,
  type StationKind,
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
import type { SimulationSnapshot } from './utils/simulation';

const DEFAULT_CITY: CityPreset = {
  id: 'campinas',
  name: 'Campinas',
  state: 'SP',
  center: [-22.9056, -47.0608],
  zoom: 13,
  population: '1,14M hab.',
  description:
    'Polo tecnológico e universitário. Ideal para conectar Centro, Barão Geraldo, Taquaral e Viracopos.',
  initialBudgetMillions: 2800,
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

  const totalActiveTrains = useMemo(
    () =>
      lines.reduce(
        (acc, line) =>
          line.segments.length > 0 ? acc + line.trainsPerDirection * 2 : acc,
        0
      ),
    [lines]
  );

  const hoverImpact = useMemo(() => {
    if (tool !== 'station' || !hoverCoords) return null;
    return estimateStationImpact(
      hoverCoords.lat,
      hoverCoords.lng,
      currentCity,
      stations,
      activeElevation,
      catchmentRadiusMeters
    );
  }, [tool, hoverCoords, currentCity, stations, activeElevation, catchmentRadiusMeters]);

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
      const isTerminal = newStationKind === 'terminal';
      const stationCost = isTerminal ? 42 : 18;
      if (budgetMillions < stationCost) {
        showToast(
          `Orçamento insuficiente para construir ${isTerminal ? 'Terminal Centralizador' : 'nova estação'} (R$ ${stationCost},0 mi).`
        );
        return;
      }

      const impact = estimateStationImpact(
        lat,
        lng,
        currentCity,
        stations,
        activeElevation,
        catchmentRadiusMeters
      );

      const nextNum = stations.length + 1;
      const newStation: Station = {
        id: createId('st'),
        name: isTerminal ? `Terminal ${nextNum}` : `Estação ${nextNum}`,
        lat,
        lng,
        kind: newStationKind,
        createdAt: Date.now(),
        impact,
      };

      setStations((prev) => [...prev, newStation]);
      setBudgetMillions((prev) => Number((prev - stationCost).toFixed(1)));
      setSelectedStationId(newStation.id);
      showToast(
        `${newStation.name} criada (-R$ ${stationCost} mi • ${formatCompactNumber(impact.carsRemovedPerDay)} carros/dia fora das ruas)`
      );
    },
    [
      budgetMillions,
      stations,
      newStationKind,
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

      // Check if this segment already exists on this line
      const alreadyConnected = targetLine.segments.some(
        (seg) =>
          (seg.fromStationId === fromId && seg.toStationId === toId) ||
          (seg.fromStationId === toId && seg.toStationId === fromId)
      );
      if (alreadyConnected) {
        showToast('Essas estações já estão conectadas nesta linha.');
        setConnectFromStationId(toId);
        return;
      }

      const distanceKm = haversineDistanceKm(fromStation, toStation);
      const costMillions = calculateSegmentCostMillions(
        distanceKm,
        elevation,
        targetLine.mode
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
        } else if (toId === lastId) {
          updatedStationIds.push(fromId);
          segFrom = toId;
          segTo = fromId;
        } else {
          // Branch / extension from last station
          updatedStationIds.push(toId);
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
          const nextSegments =
            segFrom === toId && fromId === updatedStationIds[1]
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
      setConnectFromStationId(toId);
      showToast(
        `${targetLine.code}: ${fromStation.name} ⇄ ${toStation.name} (${ELEVATION_SPECS[elevation].shortLabel}, ${distanceKm.toFixed(2)} km)`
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
    setBudgetMillions((prev) => Number((prev + 12).toFixed(1)));
  };

  const handleCreateLine = (e: React.FormEvent) => {
    e.preventDefault();
    const spec = LINE_MODE_SPECS[newLineMode];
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
    };
    setLines((prev) => [...prev, created]);
    setActiveLineId(created.id);
    setActiveElevation(spec.allowedElevations[0]);
    setShowNewLineModal(false);
    setTool('connect');

    const nextIdx = lines.length + 1;
    setNewLineName(`Linha ${nextIdx + 1}`);
    setNewLineCode(`${spec.defaultPrefix}${nextIdx + 1}`);
    setNewLineColor(LINE_COLORS[nextIdx % LINE_COLORS.length]);
    showToast(`${created.code} (${spec.shortLabel}) criada! Clique nas estações para conectar.`);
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
    showToast('Último trecho desfeito (reembolso de 80%).');
  };

  const handleDeleteLine = (lineId: string) => {
    const line = lines.find((l) => l.id === lineId);
    if (!line) return;
    const refund = line.segments.reduce((acc, s) => acc + s.costMillions * 0.8, 0);
    setLines((prev) => prev.filter((l) => l.id !== lineId));
    if (activeLineId === lineId) setActiveLineId(null);
    setBudgetMillions((prev) => Number((prev + refund).toFixed(1)));
    showToast(`${line.code} removida.`);
  };

  const handleAdjustTrains = (lineId: string, delta: number) => {
    setLines((prev) =>
      prev.map((l) => {
        if (l.id !== lineId) return l;
        const next = Math.max(1, Math.min(6, l.trainsPerDirection + delta));
        return { ...l, trainsPerDirection: next };
      })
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

      {/* Top HUD Bar */}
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
        </div>

        <div className="hud-stats">
          <div className="stat-pill">
            <span className="stat-label">Orçamento</span>
            <span className="stat-val accent">{formatCurrencyMillions(budgetMillions)}</span>
          </div>
          <div className="stat-pill">
            <span className="stat-label">Estações</span>
            <span className="stat-val">{stations.length}</span>
          </div>
          <div className="stat-pill">
            <span className="stat-label">Extensão</span>
            <span className="stat-val">{totalKm.toFixed(1)} km</span>
          </div>
          <div className="stat-pill">
            <span className="stat-label">Trens (⇄)</span>
            <span className="stat-val">{totalActiveTrains}</span>
          </div>
          <div className="stat-pill" title="Estimativa de carros retirados das ruas por dia">
            <span className="stat-label">Carros Retirados</span>
            <span className="stat-val accent-blue">
              -{formatCompactNumber(networkImpact.carsRemoved)}/dia
            </span>
          </div>
          <div
            className="stat-pill"
            title={`CO₂ evitado/ano: ${networkImpact.annualCo2Saved.toLocaleString('pt-BR')} t • Obra: ${networkImpact.constructionCo2.toLocaleString('pt-BR')} t`}
          >
            <span className="stat-label">CO₂ Evitado</span>
            <span className="stat-val accent">
              -{formatCompactNumber(networkImpact.annualCo2Saved)} t/ano
            </span>
          </div>
          {liveStats && liveStats.economy.totalDailyRiders > 0 && (
            <div
              className="stat-pill"
              title={`Receita: +R$ ${liveStats.economy.revenuePerCycleMillions} mi | Operação: -R$ ${liveStats.economy.operatingCostPerCycleMillions} mi por ciclo`}
            >
              <span className="stat-label">Saldo / Ciclo</span>
              <span
                className={`stat-val ${liveStats.economy.netPerCycleMillions >= 0 ? 'accent' : 'amber'}`}
              >
                {liveStats.economy.netPerCycleMillions >= 0 ? '+' : ''}
                R$ {liveStats.economy.netPerCycleMillions.toFixed(1).replace('.', ',')} mi
              </span>
            </div>
          )}
        </div>

        <div className="hud-actions">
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
        </div>
      </header>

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
            <div className="mode-toggle">
              <button
                className={`mode-btn ${newStationKind === 'standard' ? 'active' : ''}`}
                onClick={() => setNewStationKind('standard')}
              >
                Estação (R$ 18 mi)
              </button>
              <button
                className={`mode-btn ${newStationKind === 'terminal' ? 'active' : ''}`}
                onClick={() => setNewStationKind('terminal')}
              >
                Terminal (R$ 42 mi)
              </button>
            </div>

            <div className="panel-header-row">
              <span className="panel-title">Raio de Análise</span>
            </div>
            <div className="radius-selector-row">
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
              {formatRadiusLabel(catchmentRadiusMeters)} e clique para criar (R$ 18,0 mi).
            </div>

            {hoverImpact ? (
              <div className="impact-preview-card">
                <div className="impact-card-head">
                  <span>Prévia ({formatRadiusLabel(catchmentRadiusMeters)})</span>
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

      {/* Right Floating Panel: Lines & Bi-directional Train Fleet */}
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
                          {LINE_MODE_SPECS[line.mode].shortLabel} • {lineKm.toFixed(1)} km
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
                        <span>{firstSt.name}</span>
                        <ArrowLeftRight size={12} />
                        <span>{lastSt.name}</span>
                        <span className="station-count">
                          ({line.stationIds.length} est.)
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
                              <span>
                                <strong>{lStat.activeRiders.toLocaleString('pt-BR')}</strong>{' '}
                                usando agora ({formatCompactNumber(lStat.dailyRiders)}/dia)
                              </span>
                              <span className={`occ-tag ${occClass}`}>
                                {lStat.occupancyPct}% uso
                              </span>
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

                  <div className="fleet-row">
                    <span className="fleet-label">
                      Frota bi-direcional: <strong>{line.trainsPerDirection * 2} trens</strong>{' '}
                      ({line.trainsPerDirection}/sentido)
                    </span>
                    <div className="fleet-controls">
                      <button
                        className="btn btn-xs btn-ghost"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleAdjustTrains(line.id, -1);
                        }}
                      >
                        -
                      </button>
                      <button
                        className="btn btn-xs btn-ghost"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleAdjustTrains(line.id, 1);
                        }}
                      >
                        +
                      </button>
                    </div>
                  </div>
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

      {/* Toast Notification */}
      {toast && <div className="toast-banner">{toast}</div>}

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
                        }}
                      >
                        <strong>{spec.shortLabel}</strong>
                        <span className="mode-cap">{spec.trainCapacity} pax</span>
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
                  Criar Linha Bi-direcional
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

      {/* Modal: Saved Maps */}
      {showSavesModal && (
        <div className="modal-backdrop" onClick={() => setShowSavesModal(false)}>
          <div className="modal-card modal-sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Mapas Salvos</h2>
              <button
                className="btn-icon-only"
                onClick={() => setShowSavesModal(false)}
              >
                <X size={18} />
              </button>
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
