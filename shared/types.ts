export type TrackElevation = 'underground' | 'street' | 'elevated';
export type LineMode = 'metro' | 'vlt';

export interface CityPreset {
  id: string;
  name: string;
  state: string;
  center: [number, number];
  zoom: number;
  population: string;
  description: string;
  initialBudgetMillions: number;
}

export interface Station {
  id: string;
  name: string;
  lat: number;
  lng: number;
  createdAt: number;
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
    description: 'Via em superfície integrada à malha urbana. Ideal para VLT e baixo custo.',
  },
  elevated: {
    id: 'elevated',
    label: 'Elevado',
    shortLabel: 'Elevado',
    costPerKmMillions: 95,
    maxSpeedKmh: 68,
    description: 'Viaduto ferroviário elevado. Boa velocidade sem interferência de cruzamentos.',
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
