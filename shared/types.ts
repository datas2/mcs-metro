export type TrackElevation = 'underground' | 'street' | 'elevated' | 'aerial';
export type LineMode = 'metro' | 'vlt' | 'bus' | 'cable_car';
export type StationKind = 'standard' | 'terminal';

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

export interface TransitLine {
  id: string;
  name: string;
  code: string;
  color: string;
  mode: LineMode;
  stationIds: string[];
  segments: LineSegment[];
  trainsPerDirection: number;
}

export type TariffPricingMode = 'unified' | 'per_mode';

export interface TariffConfig {
  pricingMode: TariffPricingMode;
  unifiedFareBrl: number;
  faresByModeBrl: Record<LineMode, number>;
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
    bus: 4.4,
    cable_car: 3.8,
  },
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
