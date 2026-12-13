export type TrackElevation = 'underground' | 'street' | 'elevated' | 'aerial';
export type LineMode = 'metro' | 'vlt' | 'monorail' | 'bus' | 'cable_car' | 'intercity';
export type StationKind = 'bus_stop' | 'standard' | 'regional_station' | 'terminal';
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
    costMillions: 2,
    refundMillions: 1.5,
    allowedModes: ['bus'],
  },
  standard: {
    id: 'standard',
    label: 'Estação',
    costMillions: 18,
    refundMillions: 12,
    allowedModes: ['metro', 'vlt', 'monorail', 'cable_car'],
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
    allowedModes: ['metro', 'vlt', 'monorail', 'bus', 'cable_car', 'intercity'],
  },
};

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

export interface CityPreset {
  id: string;
  name: string;
  state: string;
  center: [number, number];
  zoom: number;
  population: string;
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
  | 'bus_terminal';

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
  const c = Math.max(1, Math.min(3, line.wagons ?? 2));
  return Number((base * (c === 1 ? 0.75 : c === 2 ? 1.0 : 1.45)).toFixed(2));
}

export function getMaxFleetPerDirection(line: TransitLine): number {
  const lineKm = line.segments.reduce((acc, s) => acc + s.distanceKm, 0);
  const stationCount = Math.max(2, new Set(line.stationIds).size);
  if (line.mode === 'cable_car') {
    return Math.max(8, Math.min(60, Math.round(6 + lineKm * 6 + stationCount * 2)));
  }
  if (line.mode === 'bus') {
    return Math.max(8, Math.min(60, Math.round(5 + lineKm * 3.5 + stationCount * 2)));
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
    cable_car: 3.8,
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
    costMultiplier: 1.0,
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
    costMultiplier: 0.65,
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
    costMultiplier: 0.74,
    operatingCostPerVehicleMillions: 0.82,
    allowedElevations: ['elevated'],
    description: 'Viga elevada esbelta, rápida implantação e zero conflito viário.',
  },
  bus: {
    id: 'bus',
    label: 'Ônibus / BRT',
    shortLabel: 'Ônibus',
    defaultPrefix: 'B',
    trainCapacity: 160,
    costMultiplier: 0.28,
    operatingCostPerVehicleMillions: 0.25,
    allowedElevations: ['street', 'elevated'],
    description: 'Baixo custo e alta capilaridade para alimentar terminais.',
  },
  cable_car: {
    id: 'cable_car',
    label: 'Teleférico Urbano',
    shortLabel: 'Teleférico',
    defaultPrefix: 'T',
    trainCapacity: 110,
    costMultiplier: 0.45,
    operatingCostPerVehicleMillions: 0.35,
    allowedElevations: ['aerial'],
    description: 'Cabo aéreo ideal para morros, rios e vãos sem trânsito.',
  },
  intercity: {
    id: 'intercity',
    label: 'Trem Regional / TAV',
    shortLabel: 'Regional/TAV',
    defaultPrefix: 'R',
    trainCapacity: 900,
    costMultiplier: 1.15,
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
    description: 'Via em superfície ou corredor exclusivo. Ideal para VLT e Ônibus/BRT.',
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
};

export const LINE_COLORS = [
  '#2563eb', // Azul
  '#dc2626', // Vermelho
  '#16a34a', // Verde
  '#eab308', // Amarelo
  '#9333ea', // Lilás
  '#ea580c', // Laranja
  '#0891b2', // Ciano
  '#db2777', // Rosa
];
