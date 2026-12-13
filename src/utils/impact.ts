import type {
  CityPreset,
  LineMode,
  Station,
  StationImpact,
  StationKind,
  TrackElevation,
} from '../../shared/types';
import { haversineDistanceKm } from './geo';

export type CatchmentRadiusMeters =
  | 100
  | 500
  | 1000
  | 2000
  | 5000
  | 10000
  | 50000
  | 100000;

export const CATCHMENT_RADII: { value: CatchmentRadiusMeters; label: string }[] = [
  { value: 100, label: '100m' },
  { value: 500, label: '500m' },
  { value: 1000, label: '1km' },
  { value: 2000, label: '2km' },
  { value: 5000, label: '5km' },
  { value: 10000, label: '10km' },
  { value: 50000, label: '50km' },
  { value: 100000, label: '100km' },
];

export function formatRadiusLabel(meters: number): string {
  return meters >= 1000 ? `${meters / 1000} km` : `${meters} m`;
}

const MODE_RIDERSHIP_MULT: Record<LineMode, number> = {
  metro: 1.0,
  monorail: 0.88,
  vlt: 0.78,
  brt: 0.74,
  trolleybus: 0.62,
  bus: 0.54,
  cable_car: 0.46,
  ferry: 0.64,
  intercity: 1.15,
};

const MODE_CAR_REPLACEMENT_MULT: Record<LineMode, number> = {
  metro: 1.12,
  monorail: 1.05,
  vlt: 0.96,
  brt: 0.9,
  trolleybus: 0.76,
  cable_car: 0.78,
  ferry: 0.88,
  bus: 0.64,
  intercity: 1.35,
};

const MODE_TIME_BONUS_MIN: Record<LineMode, number> = {
  metro: 6,
  monorail: 4,
  brt: 3,
  cable_car: 3,
  ferry: 4,
  vlt: 1,
  trolleybus: -1,
  bus: -3,
  intercity: 28,
};

export function estimateStationImpact(
  lat: number,
  lng: number,
  city: CityPreset,
  existingStations: Station[],
  elevation: TrackElevation = 'underground',
  radiusMeters: CatchmentRadiusMeters = 1000,
  mode: LineMode = 'metro',
  stationKind: StationKind = 'standard',
  allCities: CityPreset[] = []
): StationImpact {
  const radiusKm = radiusMeters / 1000;
  // Softened scaling so 100m..5km urban and 10km..100km regional both stay realistic
  const areaRatio =
    radiusKm <= 5
      ? Math.pow(radiusKm / 5, 1.35)
      : 1 + Math.pow((radiusKm - 5) / 25, 0.78) * 1.65;

  // Gather poles from current city + neighboring cities when using regional radii (>= 10 km)
  const polesPool =
    radiusKm >= 10 && allCities.length > 0
      ? allCities.flatMap((c) => c.poles)
      : city.poles;

  let polePopulation = 0;
  let poleTripAttraction = 0;

  const sigma = Math.max(0.45, radiusKm * 0.72);
  for (const pole of polesPool) {
    const d = haversineDistanceKm({ lat, lng }, pole);
    if (d <= Math.max(1.2, radiusKm * 1.45)) {
      const weight = Math.exp(-(d * d) / (2 * sigma * sigma));
      polePopulation += pole.populationWeight * 1000 * weight * Math.min(2.8, areaRatio);
      poleTripAttraction +=
        pole.dailyTripsGenerated * weight * Math.min(0.42, 0.08 + areaRatio * 0.16);
    }
  }

  const distFromCenter = haversineDistanceKm(
    { lat, lng },
    { lat: city.center[0], lng: city.center[1] }
  );
  const urbanBackground = Math.max(
    450,
    95000 * Math.min(2.6, areaRatio) * Math.exp(-(distFromCenter * distFromCenter) / (2 * Math.max(10, radiusKm) * Math.max(10, radiusKm)))
  );

  const population5km = Math.max(300, Math.round(polePopulation + urbanBackground));

  // 2. Overlap with existing stations based on configured catchment radius
  let minStationDistKm = Infinity;
  for (const st of existingStations) {
    const d = haversineDistanceKm({ lat, lng }, st);
    if (d < minStationDistKm) minStationDistKm = d;
  }

  const overlapDiameterKm = Math.max(0.2, radiusKm * 1.6);
  const overlapPct =
    minStationDistKm === Infinity
      ? 0
      : Math.min(
          95,
          Math.max(0, Math.round((1 - minStationDistKm / overlapDiameterKm) * 100))
        );

  const effectiveFactor = 1 - (overlapPct * 0.65) / 100;

  // 3. Daily passengers & cars removed from streets (adjusted by mode & station kind)
  const kindMult =
    stationKind === 'terminal'
      ? 1.25
      : stationKind === 'regional_station'
        ? 1.18
        : stationKind === 'pier'
          ? 0.92
          : stationKind === 'bus_stop'
            ? 0.75
            : 1.0;
  const rawPassengers =
    (population5km * 0.058 + poleTripAttraction * 0.35) *
    MODE_RIDERSHIP_MULT[mode] *
    kindMult;
  const dailyPassengers = Math.max(140, Math.round(rawPassengers * effectiveFactor));

  const carShare = (city.profile?.modalSplitCarPct ?? 45) / 100;
  const carsRemovedPerDay = Math.max(
    35,
    Math.round(
      ((dailyPassengers * carShare * 0.72) / 1.25) *
        MODE_CAR_REPLACEMENT_MULT[mode]
    )
  );

  // 4. Construction CO2 (tCO2e) vs Annual CO2 Saved (tCO2e/year)
  let constructionCo2Tons: number;
  if (stationKind === 'bus_stop') {
    constructionCo2Tons = mode === 'trolleybus' ? 95 : 45;
  } else if (stationKind === 'pier' || mode === 'ferry') {
    constructionCo2Tons = 380;
  } else if (stationKind === 'regional_station' || mode === 'intercity') {
    constructionCo2Tons = elevation === 'underground' ? 6200 : 4100;
  } else {
    const baseByModeAndElev =
      mode === 'cable_car'
        ? 540
        : mode === 'bus'
          ? 240
          : mode === 'trolleybus'
            ? 320
            : mode === 'brt'
              ? 620
              : mode === 'monorail'
                ? 1480
                : mode === 'vlt'
                  ? elevation === 'underground'
                    ? 2400
                    : elevation === 'elevated'
                      ? 1550
                      : 680
                  : elevation === 'underground'
                    ? 3800
                    : elevation === 'elevated'
                      ? 2350
                      : 1450;

    constructionCo2Tons = Math.round(
      baseByModeAndElev * (stationKind === 'terminal' ? 1.55 : 1.0)
    );
  }

  // Trolleybus & rail are zero-tailpipe; buses & ferries have operational fuel offset
  const co2PerCarYear =
    mode === 'intercity'
      ? 2.15
      : mode === 'bus' || mode === 'brt'
        ? 0.66
        : mode === 'ferry'
          ? 0.72
          : mode === 'trolleybus'
            ? 0.92
            : 0.85;
  const annualCo2SavedTons = Math.max(
    30,
    Math.round(carsRemovedPerDay * co2PerCarYear)
  );

  const paybackMonths = Math.max(
    1,
    Math.round((constructionCo2Tons / annualCo2SavedTons) * 12)
  );

  // 5. Average time saved vs car (minutes per trip)
  const congestionBonus = Math.round(
    carShare * 12 + Math.min(10, poleTripAttraction / 18000)
  );
  const avgTimeSavedMin = Math.max(
    3,
    Math.min(75, 6 + congestionBonus + MODE_TIME_BONUS_MIN[mode])
  );

  return {
    population5km,
    overlapPct,
    dailyPassengers,
    carsRemovedPerDay,
    constructionCo2Tons,
    annualCo2SavedTons,
    paybackMonths,
    avgTimeSavedMin,
  };
}

export function formatCompactNumber(n: number): string {
  if (n >= 1_000_000) {
    return `${(n / 1_000_000).toFixed(2).replace('.', ',')}M`;
  }
  if (n >= 1_000) {
    return `${(n / 1_000).toFixed(1).replace('.', ',')} mil`;
  }
  return n.toLocaleString('pt-BR');
}
