export type TrackElevation = 'underground' | 'street' | 'elevated' | 'aerial' | 'waterway';
export type LineMode =
  | 'metro'
  | 'vlt'
  | 'monorail'
  | 'bus'
  | 'brt'
  | 'trolleybus'
  | 'cable_car'
  | 'ferry'
  | 'intercity';
export type StationKind = 'bus_stop' | 'pier' | 'standard' | 'regional_station' | 'terminal';
export type IntercitySpeedTier = 'medium' | 'high' | 'ultra';

export interface IntercityTierSpec {
  id: IntercitySpeedTier;
  label: string;
  speedKmh: number;
  costMultiplier: number;
  operatingCostMultiplier: number;
  defaultBaseFareBrl: number;
  defaultPerKmBrl: number;
}

export const INTERCITY_TIER_SPECS: Record<IntercitySpeedTier, IntercityTierSpec> = {
  medium: {
    id: 'medium',
    label: 'Média Vel. (160 km/h)',
    speedKmh: 160,
    costMultiplier: 0.9,
    operatingCostMultiplier: 0.9,
    defaultBaseFareBrl: 15,
    defaultPerKmBrl: 0.45,
  },
  high: {
    id: 'high',
    label: 'Alta Vel. (300 km/h)',
    speedKmh: 300,
    costMultiplier: 1.35,
    operatingCostMultiplier: 1.3,
    defaultBaseFareBrl: 35,
    defaultPerKmBrl: 0.85,
  },
  ultra: {
    id: 'ultra',
    label: 'Altíssima Vel. (450 km/h)',
    speedKmh: 450,
    costMultiplier: 1.85,
    operatingCostMultiplier: 1.75,
    defaultBaseFareBrl: 55,
    defaultPerKmBrl: 1.2,
  },
};

export interface StationKindSpec {
  id: StationKind;
  label: string;
  costMillions: number;
  refundMillions: number;
  allowedModes: LineMode[];
}

export const STATION_KIND_SPECS: Record<StationKind, StationKindSpec> = {
  bus_stop: {
    id: 'bus_stop',
    label: 'Ponto de Ônibus',
    costMillions: 0.05,
    refundMillions: 0.03,
    allowedModes: ['bus', 'trolleybus'],
  },
  pier: {
    id: 'pier',
    label: 'Atracadouro',
    costMillions: 4,
    refundMillions: 2.5,
    allowedModes: ['ferry'],
  },
  standard: {
    id: 'standard',
    label: 'Estação',
    costMillions: 18,
    refundMillions: 12,
    allowedModes: ['metro', 'vlt', 'monorail', 'brt', 'trolleybus', 'cable_car'],
  },
  regional_station: {
    id: 'regional_station',
    label: 'Estação Regional',
    costMillions: 55,
    refundMillions: 36,
    allowedModes: ['intercity'],
  },
  terminal: {
    id: 'terminal',
    label: 'Terminal Centralizador',
    costMillions: 42,
    refundMillions: 28,
    allowedModes: [
      'metro',
      'vlt',
      'monorail',
      'bus',
      'brt',
      'trolleybus',
      'cable_car',
      'ferry',
      'intercity',
    ],
  },
};

export const STANDARD_STATION_COST_BY_MODE_MILLIONS: Record<LineMode, number> = {
  metro: 32,
  monorail: 16,
  vlt: 5.5,
  brt: 3.5,
  trolleybus: 1.2,
  cable_car: 7.5,
  bus: 0.05,
  ferry: 4,
  intercity: 55,
};

export const TERMINAL_COST_BY_MODE_MILLIONS: Record<LineMode, number> = {
  bus: 6,
  trolleybus: 7.5,
  ferry: 10,
  brt: 12,
  vlt: 14,
  cable_car: 15,
  monorail: 28,
  metro: 58,
  intercity: 85,
};

export function getStationBuildCostMillions(
  kind: StationKind,
  mode?: LineMode
): number {
  if (kind === 'standard' && mode) {
    return STANDARD_STATION_COST_BY_MODE_MILLIONS[mode];
  }
  if (kind === 'terminal' && mode) {
    return TERMINAL_COST_BY_MODE_MILLIONS[mode];
  }
  return STATION_KIND_SPECS[kind].costMillions;
}

export function getStationRefundMillions(
  kind: StationKind,
  buildCostMillions?: number
): number {
  if (typeof buildCostMillions === 'number' && buildCostMillions > 0) {
    return Number((buildCostMillions * 0.65).toFixed(2));
  }
  return STATION_KIND_SPECS[kind].refundMillions;
}

export function getPromoteTerminalCostMillions(
  station: Pick<Station, 'kind' | 'buildCostMillions'>,
  mode?: LineMode
): number {
  const targetTerminal = getStationBuildCostMillions('terminal', mode);
  const currentCost =
    station.buildCostMillions ??
    getStationBuildCostMillions(station.kind ?? 'standard', mode);
  return Math.max(4, Number((targetTerminal - currentCost * 0.5).toFixed(1)));
}

export interface CityPole {
  id: string;
  name: string;
  category: 'centro' | 'universidade' | 'hospital' | 'aeroporto' | 'terminal' | 'polo';
  lat: number;
  lng: number;
  populationWeight: number; // Thousands of people anchored around this district/pole
  dailyTripsGenerated: number; // Estimated daily travel demand
  description: string;
}

export interface CityProfile {
  carsFleet: string;
  modalSplitCarPct: number;
  modalSplitTransitPct: number;
  topography: string;
  mobilityChallenges: string[];
}

export const TRANSPORT_INVESTMENT_PER_CAPITA_BRL = 1200;

export function calculateCityBudgetMillions(populationCount: number): number {
  const safePop = Math.max(50_000, populationCount);
  return Math.round((safePop * TRANSPORT_INVESTMENT_PER_CAPITA_BRL) / 1_000_000);
}

export interface CityPreset {
  id: string;
  name: string;
  state: string;
  center: [number, number];
  zoom: number;
  population: string;
  populationCount?: number;
  description: string;
  initialBudgetMillions: number;
  profile: CityProfile;
  poles: CityPole[];
}

export interface StationImpact {
  population5km: number;
  overlapPct: number;
  dailyPassengers: number;
  carsRemovedPerDay: number;
  constructionCo2Tons: number;
  annualCo2SavedTons: number;
  paybackMonths: number;
  avgTimeSavedMin: number;
}

export type PoiCategory =
  | 'market'
  | 'church'
  | 'hospital'
  | 'cemetery'
  | 'shop'
  | 'school'
  | 'theater'
  | 'mall'
  | 'police'
  | 'fire_station'
  | 'recreation'
  | 'park'
  | 'bus_terminal'
  | 'airport'
  | 'port';

export interface StationPoiSummary {
  counts: Partial<Record<PoiCategory, number>>;
  totalPois: number;
  constructionComplexityFactor: number; // 1.0 = normal, >1.0 = dense/sensitive area
}

export interface Station {
  id: string;
  name: string;
  lat: number;
  lng: number;
  kind?: StationKind;
  buildCostMillions?: number;
  createdAt: number;
  impact?: StationImpact;
  poiProfile?: StationPoiSummary;
}

export interface LineSegment {
  id: string;
  fromStationId: string;
  toStationId: string;
  elevation: TrackElevation;
  distanceKm: number;
  costMillions: number;
  waypoints?: Array<[number, number]>;
}

export type BusVehicleType = 'micro' | 'conventional' | 'biarticulated' | 'brt';

export interface BusVehicleSpec {
  id: BusVehicleType;
  label: string;
  capacity: number;
  operatingCostMultiplier: number;
}

export const BUS_VEHICLE_SPECS: Record<BusVehicleType, BusVehicleSpec> = {
  micro: {
    id: 'micro',
    label: 'Micro-ônibus',
    capacity: 45,
    operatingCostMultiplier: 0.55,
  },
  conventional: {
    id: 'conventional',
    label: 'Convencional',
    capacity: 95,
    operatingCostMultiplier: 0.85,
  },
  biarticulated: {
    id: 'biarticulated',
    label: 'Bi-articulado',
    capacity: 220,
    operatingCostMultiplier: 1.35,
  },
  brt: {
    id: 'brt',
    label: 'BRT Expresso',
    capacity: 280,
    operatingCostMultiplier: 1.65,
  },
};

export interface TransitLine {
  id: string;
  name: string;
  code: string;
  color: string;
  mode: LineMode;
  stationIds: string[];
  segments: LineSegment[];
  trainsPerDirection: number;
  wagons?: number; // 2..8 for metro, 1..4 for vlt, 2..6 for monorail, 4..12 for intercity, 1..3 for cable_car
  busType?: BusVehicleType;
  intercityTier?: IntercitySpeedTier;
  isExpress?: boolean;
  expressStationIds?: string[];
  autoFleetPeak?: boolean;
  isUnidirectional?: boolean;
  fleetAgeCycles?: number;
}

export type GameDifficultyMode = 'relaxed' | 'realistic';
export type BudgetMode = 'realistic' | 'creative';

export interface LoanRecord {
  id: string;
  label: string;
  principalMillions: number;
  remainingMillions: number;
  interestRatePct: number;
  paymentPerCycleMillions: number;
}

export interface MapVisualLayers {
  showDemandHeatmap: boolean;
  showCriticalAlerts: boolean;
  showTransferFlow: boolean;
}

export function getVehicleCapacity(
  line: Pick<TransitLine, 'mode' | 'wagons' | 'busType' | 'intercityTier'>
): number {
  if (line.mode === 'metro') {
    const w = Math.max(2, Math.min(8, line.wagons ?? 6));
    return w * 200; // 400..1600 pax
  }
  if (line.mode === 'vlt') {
    const w = Math.max(1, Math.min(4, line.wagons ?? 2));
    return w * 140; // 140..560 pax
  }
  if (line.mode === 'monorail') {
    const w = Math.max(2, Math.min(6, line.wagons ?? 4));
    return w * 160; // 320..960 pax
  }
  if (line.mode === 'intercity') {
    const w = Math.max(4, Math.min(12, line.wagons ?? 6));
    return w * 150; // 600..1800 pax
  }
  if (line.mode === 'bus') {
    const b = line.busType ?? 'conventional';
    return BUS_VEHICLE_SPECS[b].capacity;
  }
  if (line.mode === 'brt') {
    const w = Math.max(1, Math.min(3, line.wagons ?? 2));
    return w === 1 ? 160 : w === 2 ? 220 : 280;
  }
  if (line.mode === 'trolleybus') {
    const w = Math.max(1, Math.min(2, line.wagons ?? 1));
    return w === 1 ? 95 : 165;
  }
  if (line.mode === 'ferry') {
    const w = Math.max(1, Math.min(3, line.wagons ?? 2));
    return w === 1 ? 180 : w === 2 ? 320 : 550;
  }
  // cable_car: 1 = 8 pax, 2 = 15 pax, 3 = 30 pax
  const c = Math.max(1, Math.min(3, line.wagons ?? 2));
  return c === 1 ? 8 : c === 2 ? 15 : 30;
}

export function getVehicleOperatingCostMillions(
  line: Pick<TransitLine, 'mode' | 'wagons' | 'busType' | 'intercityTier'>
): number {
  const base = LINE_MODE_SPECS[line.mode].operatingCostPerVehicleMillions;
  if (line.mode === 'metro') {
    const w = Math.max(2, Math.min(8, line.wagons ?? 6));
    return Number((base * (0.45 + (w / 6) * 0.55)).toFixed(2));
  }
  if (line.mode === 'vlt') {
    const w = Math.max(1, Math.min(4, line.wagons ?? 2));
    return Number((base * (0.6 + (w / 2) * 0.4)).toFixed(2));
  }
  if (line.mode === 'monorail') {
    const w = Math.max(2, Math.min(6, line.wagons ?? 4));
    return Number((base * (0.55 + (w / 4) * 0.45)).toFixed(2));
  }
  if (line.mode === 'intercity') {
    const w = Math.max(4, Math.min(12, line.wagons ?? 6));
    const tier = INTERCITY_TIER_SPECS[line.intercityTier ?? 'high'];
    return Number((base * tier.operatingCostMultiplier * (0.5 + (w / 6) * 0.5)).toFixed(2));
  }
  if (line.mode === 'bus') {
    const b = line.busType ?? 'conventional';
    return Number((base * BUS_VEHICLE_SPECS[b].operatingCostMultiplier).toFixed(2));
  }
  if (line.mode === 'brt') {
    const w = Math.max(1, Math.min(3, line.wagons ?? 2));
    return Number((base * (w === 1 ? 0.78 : w === 2 ? 1.0 : 1.32)).toFixed(2));
  }
  if (line.mode === 'trolleybus') {
    const w = Math.max(1, Math.min(2, line.wagons ?? 1));
    return Number((base * (w === 1 ? 0.9 : 1.35)).toFixed(2));
  }
  if (line.mode === 'ferry') {
    const w = Math.max(1, Math.min(3, line.wagons ?? 2));
    return Number((base * (w === 1 ? 0.72 : w === 2 ? 1.0 : 1.48)).toFixed(2));
  }
  const c = Math.max(1, Math.min(3, line.wagons ?? 2));
  return Number((base * (c === 1 ? 0.75 : c === 2 ? 1.0 : 1.45)).toFixed(2));
}

export function getTotalFleetRenewalCostMillions(lines: TransitLine[]): number {
  const total = lines.reduce((acc, l) => {
    if (l.segments.length === 0) return acc;
    const vehicles =
      l.mode === 'bus' || l.isUnidirectional
        ? l.trainsPerDirection
        : l.trainsPerDirection * 2;
    const lineCost = Math.max(0.4, vehicles * getVehicleOperatingCostMillions(l) * 0.8);
    return acc + lineCost;
  }, 0);
  return Number(total.toFixed(1));
}

export function getMaxFleetPerDirection(line: TransitLine): number {
  const lineKm = line.segments.reduce((acc, s) => acc + s.distanceKm, 0);
  const stationCount = Math.max(2, new Set(line.stationIds).size);
  if (line.mode === 'cable_car') {
    return Math.max(8, Math.min(60, Math.round(6 + lineKm * 6 + stationCount * 2)));
  }
  if (line.mode === 'bus' || line.mode === 'trolleybus') {
    return Math.max(8, Math.min(60, Math.round(5 + lineKm * 3.5 + stationCount * 2)));
  }
  if (line.mode === 'brt') {
    return Math.max(8, Math.min(45, Math.round(4 + lineKm * 3.0 + stationCount * 1.8)));
  }
  if (line.mode === 'ferry') {
    return Math.max(4, Math.min(24, Math.round(2 + lineKm * 1.2 + stationCount)));
  }
  if (line.mode === 'vlt' || line.mode === 'monorail') {
    return Math.max(6, Math.min(40, Math.round(4 + lineKm * 2.5 + stationCount * 1.5)));
  }
  if (line.mode === 'intercity') {
    return Math.max(4, Math.min(30, Math.round(2 + lineKm * 0.35 + stationCount)));
  }
  // metro
  return Math.max(6, Math.min(35, Math.round(3 + lineKm * 2.0 + stationCount * 1.4)));
}

export type TariffPricingMode = 'unified' | 'per_mode';

export interface IntercityFareRule {
  baseBrl: number;
  perKmBrl: number;
}

export interface TariffConfig {
  pricingMode: TariffPricingMode;
  unifiedFareBrl: number;
  faresByModeBrl: Record<LineMode, number>;
  intercityFares: Record<IntercitySpeedTier, IntercityFareRule>;
  intercityUrbanIntegration: boolean;
  integrationEnabled: boolean;
  integrationWindowMinutes: number;
  maxFreeIntegrations: number; // 1, 2, 3, or 0 for unlimited within window
}

export const DEFAULT_TARIFF_CONFIG: TariffConfig = {
  pricingMode: 'unified',
  unifiedFareBrl: 5.0,
  faresByModeBrl: {
    metro: 5.2,
    vlt: 4.8,
    monorail: 5.0,
    bus: 4.4,
    brt: 4.8,
    trolleybus: 4.5,
    cable_car: 3.8,
    ferry: 5.5,
    intercity: 25.0,
  },
  intercityFares: {
    medium: { baseBrl: 15, perKmBrl: 0.45 },
    high: { baseBrl: 35, perKmBrl: 0.85 },
    ultra: { baseBrl: 55, perKmBrl: 1.2 },
  },
  intercityUrbanIntegration: true,
  integrationEnabled: true,
  integrationWindowMinutes: 120,
  maxFreeIntegrations: 2,
};

export interface ModeOperatingSchedule {
  is24h: boolean;
  startHour: number; // 0..23
  endHour: number; // 0..23
  activeDays: number[]; // 0 = Seg ... 6 = Dom
}

export const DEFAULT_OPERATING_SCHEDULES: Record<LineMode, ModeOperatingSchedule> = {
  metro: { is24h: false, startHour: 5, endHour: 0, activeDays: [0, 1, 2, 3, 4, 5, 6] },
  vlt: { is24h: false, startHour: 5, endHour: 23, activeDays: [0, 1, 2, 3, 4, 5, 6] },
  monorail: { is24h: false, startHour: 5, endHour: 0, activeDays: [0, 1, 2, 3, 4, 5, 6] },
  bus: { is24h: true, startHour: 0, endHour: 23, activeDays: [0, 1, 2, 3, 4, 5, 6] },
  brt: { is24h: false, startHour: 5, endHour: 23, activeDays: [0, 1, 2, 3, 4, 5, 6] },
  trolleybus: { is24h: false, startHour: 5, endHour: 23, activeDays: [0, 1, 2, 3, 4, 5, 6] },
  cable_car: { is24h: false, startHour: 7, endHour: 21, activeDays: [0, 1, 2, 3, 4, 5, 6] },
  ferry: { is24h: false, startHour: 6, endHour: 22, activeDays: [0, 1, 2, 3, 4, 5, 6] },
  intercity: { is24h: false, startHour: 5, endHour: 23, activeDays: [0, 1, 2, 3, 4, 5, 6] },
};

export function isModeOperatingNow(
  schedule: ModeOperatingSchedule | undefined,
  dayIndex: number,
  hour: number
): boolean {
  if (!schedule) return true;
  if (!schedule.activeDays.includes(dayIndex)) return false;
  if (schedule.is24h) return true;
  const s = ((schedule.startHour % 24) + 24) % 24;
  const e = ((schedule.endHour % 24) + 24) % 24;
  if (s === e) return true;
  if (s < e) {
    return hour >= s && hour < e;
  }
  // Overnight schedule (e.g. 22h -> 05h or 05h -> 00h)
  return hour >= s || hour < e;
}

export interface GameNetworkSave {
  id: string;
  name: string;
  cityId: string;
  cityName: string;
  center: [number, number];
  zoom: number;
  budgetMillions: number;
  stations: Station[];
  lines: TransitLine[];
  tariffConfig?: TariffConfig;
  operatingSchedules?: Record<LineMode, ModeOperatingSchedule>;
  updatedAt: string;
}

export interface ElevationSpec {
  id: TrackElevation;
  label: string;
  shortLabel: string;
  costPerKmMillions: number;
  maxSpeedKmh: number;
  description: string;
}

export interface LineModeSpec {
  id: LineMode;
  label: string;
  shortLabel: string;
  defaultPrefix: string;
  trainCapacity: number;
  implementationCostMillions: number;
  costMultiplier: number;
  operatingCostPerVehicleMillions: number;
  allowedElevations: TrackElevation[];
  description: string;
}

export const LINE_MODE_SPECS: Record<LineMode, LineModeSpec> = {
  metro: {
    id: 'metro',
    label: 'Metrô Pesado',
    shortLabel: 'Metrô',
    defaultPrefix: 'L',
    trainCapacity: 1200,
    implementationCostMillions: 45,
    costMultiplier: 0.85,
    operatingCostPerVehicleMillions: 1.4,
    allowedElevations: ['underground', 'elevated', 'street'],
    description: 'Alta capacidade e velocidade para eixos estruturais.',
  },
  vlt: {
    id: 'vlt',
    label: 'VLT (Veículo Leve)',
    shortLabel: 'VLT',
    defaultPrefix: 'V',
    trainCapacity: 420,
    implementationCostMillions: 14,
    costMultiplier: 0.52,
    operatingCostPerVehicleMillions: 0.65,
    allowedElevations: ['street', 'elevated', 'underground'],
    description: 'Trilhos urbanos ágeis integrados à cidade.',
  },
  monorail: {
    id: 'monorail',
    label: 'Monotrilho',
    shortLabel: 'Monotrilho',
    defaultPrefix: 'M',
    trainCapacity: 640,
    implementationCostMillions: 20,
    costMultiplier: 0.56,
    operatingCostPerVehicleMillions: 0.82,
    allowedElevations: ['elevated'],
    description: 'Viga elevada esbelta, rápida implantação e zero conflito viário.',
  },
  bus: {
    id: 'bus',
    label: 'Ônibus Convencional',
    shortLabel: 'Ônibus',
    defaultPrefix: 'B',
    trainCapacity: 95,
    implementationCostMillions: 0.25,
    costMultiplier: 0.007,
    operatingCostPerVehicleMillions: 0.22,
    allowedElevations: ['street', 'elevated'],
    description: 'Sentido único, baixo custo e alta capilaridade nos bairros.',
  },
  brt: {
    id: 'brt',
    label: 'BRT (Corredor Exclusivo)',
    shortLabel: 'BRT',
    defaultPrefix: 'E',
    trainCapacity: 240,
    implementationCostMillions: 8,
    costMultiplier: 0.28,
    operatingCostPerVehicleMillions: 0.42,
    allowedElevations: ['street', 'elevated'],
    description: 'Bi-direcional em canaleta exclusiva com embarque rápido (60 km/h).',
  },
  trolleybus: {
    id: 'trolleybus',
    label: 'Trólebus (Elétrico)',
    shortLabel: 'Trólebus',
    defaultPrefix: 'EL',
    trainCapacity: 115,
    implementationCostMillions: 2.5,
    costMultiplier: 0.09,
    operatingCostPerVehicleMillions: 0.26,
    allowedElevations: ['street'],
    description: 'Ônibus elétrico com catenária aérea e zero CO₂ operacional.',
  },
  cable_car: {
    id: 'cable_car',
    label: 'Teleférico Urbano',
    shortLabel: 'Teleférico',
    defaultPrefix: 'T',
    trainCapacity: 110,
    implementationCostMillions: 6,
    costMultiplier: 0.35,
    operatingCostPerVehicleMillions: 0.12,
    allowedElevations: ['aerial'],
    description: 'Cabo aéreo ideal para morros, rios e vãos sem trânsito.',
  },
  ferry: {
    id: 'ferry',
    label: 'Balsa / Barca / Ferry',
    shortLabel: 'Balsa',
    defaultPrefix: 'H',
    trainCapacity: 320,
    implementationCostMillions: 3.5,
    costMultiplier: 0.06,
    operatingCostPerVehicleMillions: 0.45,
    allowedElevations: ['waterway'],
    description: 'Transporte aquaviário em rios, lagos e oceanos via atracadouros.',
  },
  intercity: {
    id: 'intercity',
    label: 'Trem Regional / TAV',
    shortLabel: 'Regional/TAV',
    defaultPrefix: 'R',
    trainCapacity: 900,
    implementationCostMillions: 75,
    costMultiplier: 0.85,
    operatingCostPerVehicleMillions: 2.1,
    allowedElevations: ['elevated', 'underground', 'street'],
    description: 'Trens de média, alta ou altíssima velocidade conectando cidades.',
  },
};

export const ELEVATION_SPECS: Record<TrackElevation, ElevationSpec> = {
  underground: {
    id: 'underground',
    label: 'Subterrâneo',
    shortLabel: 'Subterrâneo',
    costPerKmMillions: 180,
    maxSpeedKmh: 82,
    description: 'Túnel escavado (tatuzão). Maior velocidade e zero conflito viário, custo elevado.',
  },
  street: {
    id: 'street',
    label: 'Nível da Rua',
    shortLabel: 'Superfície',
    costPerKmMillions: 45,
    maxSpeedKmh: 42,
    description: 'Via em superfície ou corredor exclusivo.',
  },
  elevated: {
    id: 'elevated',
    label: 'Elevado',
    shortLabel: 'Elevado',
    costPerKmMillions: 95,
    maxSpeedKmh: 68,
    description: 'Viaduto elevado. Boa velocidade sem interferência de cruzamentos.',
  },
  aerial: {
    id: 'aerial',
    label: 'Cabo Aéreo',
    shortLabel: 'Aéreo',
    costPerKmMillions: 52,
    maxSpeedKmh: 34,
    description: 'Cabos suspensos com torres. Supera morros, rios e áreas densas.',
  },
  waterway: {
    id: 'waterway',
    label: 'Hidrovia (Água)',
    shortLabel: 'Hidrovia',
    costPerKmMillions: 14,
    maxSpeedKmh: 38,
    description: 'Rota aquaviária em rios, lagos e oceanos ligando atracadouros.',
  },
};

export const LINE_COLORS = [
  '#2563eb', // Blue
  '#dc2626', // Red
  '#16a34a', // Green
  '#eab308', // Yellow
  '#9333ea', // Purple
  '#ea580c', // Orange
  '#0891b2', // Cyan
  '#db2777', // Pink
];
