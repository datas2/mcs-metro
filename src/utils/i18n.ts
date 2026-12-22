import {
  BUS_VEHICLE_SPECS,
  ELEVATION_SPECS,
  INTERCITY_TIER_SPECS,
  LINE_MODE_SPECS,
  STATION_KIND_SPECS,
  type BusVehicleType,
  type IntercitySpeedTier,
  type LineMode,
  type StationKind,
  type TrackElevation,
} from '../../shared/types';

export type Language = 'pt' | 'en';

const STORAGE_KEY = 'mcs_metro_lang';

export function detectInitialLanguage(): Language {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'pt' || saved === 'en') return saved;
    if (typeof navigator !== 'undefined' && navigator.language) {
      return navigator.language.toLowerCase().startsWith('pt') ? 'pt' : 'en';
    }
  } catch {
    // Fallback to Portuguese
  }
  return 'pt';
}

export function persistLanguage(lang: Language): void {
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // Ignore storage errors
  }
}

export const MODE_LABELS_EN: Record<LineMode, { short: string; full: string }> = {
  metro: { short: 'Metro', full: 'Heavy Metro' },
  vlt: { short: 'Light Rail', full: 'Light Rail (LRT)' },
  monorail: { short: 'Monorail', full: 'Monorail' },
  bus: { short: 'Bus', full: 'Conventional Bus' },
  brt: { short: 'BRT', full: 'Bus Rapid Transit (BRT)' },
  trolleybus: { short: 'Trolleybus', full: 'Electric Trolleybus' },
  cable_car: { short: 'Cable Car', full: 'Urban Cable Car' },
  ferry: { short: 'Ferry', full: 'Ferry / Waterbus' },
  intercity: { short: 'Regional/HSR', full: 'Regional / High-Speed Rail' },
};

export const ELEVATION_LABELS_EN: Record<TrackElevation, { short: string; full: string }> = {
  underground: { short: 'Underground', full: 'Underground Tunnel' },
  street: { short: 'Street', full: 'Street Level' },
  elevated: { short: 'Elevated', full: 'Elevated Viaduct' },
  aerial: { short: 'Aerial', full: 'Aerial Cable' },
  waterway: { short: 'Waterway', full: 'Waterway' },
};

export const STATION_KIND_LABELS_EN: Record<StationKind, string> = {
  bus_stop: 'Bus Stop',
  pier: 'Ferry Pier',
  standard: 'Station',
  regional_station: 'Regional Station',
  terminal: 'Hub Terminal',
};

export const BUS_TYPE_LABELS_EN: Record<BusVehicleType, { label: string; short: string }> = {
  micro: { label: 'Minibus', short: 'Minibus' },
  conventional: { label: 'Conventional Bus', short: 'Conventional' },
  biarticulated: { label: 'Bi-Articulated Bus', short: 'Bi-Articulated' },
  brt: { label: 'Express BRT', short: 'Express BRT' },
};

export const INTERCITY_TIER_LABELS_EN: Record<IntercitySpeedTier, string> = {
  medium: 'Medium-Speed (160 km/h)',
  high: 'High-Speed (300 km/h)',
  ultra: 'Ultra-High-Speed (450 km/h)',
};

export function getBusTypeLabel(
  lang: Language,
  busType: BusVehicleType,
  variant: 'short' | 'label' = 'label'
): string {
  if (lang === 'en') return BUS_TYPE_LABELS_EN[busType][variant];
  return BUS_VEHICLE_SPECS[busType].label;
}

export function getIntercityTierLabel(
  lang: Language,
  tier: IntercitySpeedTier
): string {
  if (lang === 'en') return INTERCITY_TIER_LABELS_EN[tier];
  return INTERCITY_TIER_SPECS[tier].label;
}

export function getTerrainLabel(lang: Language, terrain: string): string {
  if (lang !== 'en') return terrain;
  const map: Record<string, string> = {
    'Planície / Baixo Relevo': 'Flat / Lowland',
    'Planalto / Ondulado': 'Plateau / Rolling Hills',
    'Serras / Morros': 'Mountainous / Steep Hills',
    'Litoral / Ilhas / Planície': 'Coastal / Islands / Flat',
    'Urbano / Misto': 'Urban / Mixed',
  };
  return map[terrain] ?? terrain;
}

export function getModeLabel(
  lang: Language,
  mode: LineMode,
  variant: 'short' | 'full' = 'short'
): string {
  if (lang === 'en') return MODE_LABELS_EN[mode][variant];
  return variant === 'short'
    ? LINE_MODE_SPECS[mode].shortLabel
    : LINE_MODE_SPECS[mode].label;
}

export function getElevationLabel(
  lang: Language,
  elevation: TrackElevation,
  variant: 'short' | 'full' = 'short'
): string {
  if (lang === 'en') return ELEVATION_LABELS_EN[elevation][variant];
  return variant === 'short'
    ? ELEVATION_SPECS[elevation].shortLabel
    : ELEVATION_SPECS[elevation].label;
}

export function getStationKindLabel(lang: Language, kind: StationKind): string {
  if (lang === 'en') return STATION_KIND_LABELS_EN[kind];
  return STATION_KIND_SPECS[kind].label;
}

const DICTIONARY = {
  pt: {
    city: 'Cidade',
    network: 'Rede',
    finance: 'Financeiro',
    file: 'Arquivo',
    map: 'Mapa',
    build: 'Construção',
    lines: 'Linhas',
    toolCreate: 'Criar (1)',
    toolConnect: 'Ligar (2)',
    toolEdit: 'Editar (3)',
    pointType: 'Tipo de Ponto',
    refMode: 'Modal de Referência (Prévia)',
    analysisRadius: 'Raio de Análise',
    suggestCorridor: 'Sugerir Traçado Inteligente',
    buildCorridor: 'Construir Traçado',
    dismiss: 'Dispensar',
    newLine: 'Nova Linha',
    noLinesYet: 'Crie uma linha para começar a conectar estações.',
    createFirstLine: 'Criar Primeira Linha',
    autoFleetPeak: 'Auto-Frota Pico',
    express: 'Expresso',
    exitPhotoMode: 'Sair do Modo Foto (H / Esc)',
    photoModeTitle: 'Modo Foto: ocultar painéis (Atalho: H)',
    undoTitle: 'Desfazer (Ctrl+Z)',
    redoTitle: 'Refazer (Ctrl+Y)',
    resumeTitle: 'Retomar partida salva?',
    resumeDesc: 'Encontramos um mapa salvo no banco de dados deste navegador. Deseja continuar de onde parou?',
    resumeMatch: 'Retomar Partida',
    startFresh: 'Iniciar Novo Mapa',
    savePromptTitle: 'Mapa salvo no navegador!',
    savePromptDesc: 'Seus dados foram gravados no IndexedDB deste navegador. Deseja também baixar uma cópia em arquivo (.json)?',
    downloadJson: 'Baixar .json',
    notNow: 'Agora não',
    cycleUnit: 'mi/ciclo',
    collapse: 'Recolher',
    expand: 'Expandir',
  },
  en: {
    city: 'City',
    network: 'Network',
    finance: 'Finance',
    file: 'File',
    map: 'Map',
    build: 'Build',
    lines: 'Lines',
    toolCreate: 'Create (1)',
    toolConnect: 'Connect (2)',
    toolEdit: 'Edit (3)',
    pointType: 'Stop / Station Type',
    refMode: 'Reference Mode (Preview)',
    analysisRadius: 'Analysis Radius',
    suggestCorridor: 'Suggest Smart Corridor',
    buildCorridor: 'Build Corridor',
    dismiss: 'Dismiss',
    newLine: 'New Line',
    noLinesYet: 'Create a line to start connecting stations.',
    createFirstLine: 'Create First Line',
    autoFleetPeak: 'Auto-Fleet Peak',
    express: 'Express',
    exitPhotoMode: 'Exit Photo Mode (H / Esc)',
    photoModeTitle: 'Photo Mode: hide panels (Shortcut: H)',
    undoTitle: 'Undo (Ctrl+Z)',
    redoTitle: 'Redo (Ctrl+Y)',
    resumeTitle: 'Resume saved match?',
    resumeDesc: 'We found a saved network in this browser’s database. Would you like to continue where you left off?',
    resumeMatch: 'Resume Match',
    startFresh: 'Start New Map',
    savePromptTitle: 'Map saved in browser!',
    savePromptDesc: 'Your progress has been saved to IndexedDB. Would you also like to download a backup (.json)?',
    downloadJson: 'Download .json',
    notNow: 'Not now',
    cycleUnit: 'M/cycle',
    collapse: 'Collapse',
    expand: 'Expand',
  },
} as const;

export type I18nKey = keyof typeof DICTIONARY.pt;

export function t(lang: Language, key: I18nKey): string {
  return DICTIONARY[lang][key];
}
