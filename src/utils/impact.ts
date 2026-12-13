import type {
  CityPreset,
  Station,
  StationImpact,
  TrackElevation,
} from '../../shared/types';
import { haversineDistanceKm } from './geo';

export type CatchmentRadiusMeters = 100 | 500 | 1000 | 2000 | 5000;

export const CATCHMENT_RADII: { value: CatchmentRadiusMeters; label: string }[] = [
  { value: 100, label: '100m' },
  { value: 500, label: '500m' },
  { value: 1000, label: '1km' },
  { value: 2000, label: '2km' },
  { value: 5000, label: '5km' },
];

export function formatRadiusLabel(meters: number): string {
  return meters >= 1000 ? `${meters / 1000} km` : `${meters} m`;
}

export function estimateStationImpact(
  lat: number,
  lng: number,
  city: CityPreset,
  existingStations: Station[],
  elevation: TrackElevation = 'underground',
  radiusMeters: CatchmentRadiusMeters = 1000
): StationImpact {
  const radiusKm = radiusMeters / 1000;
  // Area scaling relative to 5 km reference circle, softened slightly so 100m-500m stay readable
  const areaRatio = Math.pow(radiusKm / 5, 1.35);

  // 1. Estimate population within configured radius using city poles + urban core falloff
  let polePopulation = 0;
  let poleTripAttraction = 0;

  const sigma = Math.max(0.45, radiusKm * 0.72);
  for (const pole of city.poles) {
    const d = haversineDistanceKm({ lat, lng }, pole);
    if (d <= Math.max(1.2, radiusKm * 1.7)) {
      const weight = Math.exp(-(d * d) / (2 * sigma * sigma));
      polePopulation += pole.populationWeight * 1000 * weight * areaRatio;
      poleTripAttraction += pole.dailyTripsGenerated * weight * Math.min(0.32, 0.08 + areaRatio * 0.2);
    }
  }

  const distFromCenter = haversineDistanceKm(
    { lat, lng },
    { lat: city.center[0], lng: city.center[1] }
  );
  const urbanBackground = Math.max(
    450,
    95000 * areaRatio * Math.exp(-(distFromCenter * distFromCenter) / (2 * 10 * 10))
  );

  const population5km = Math.max(300, Math.round(polePopulation + urbanBackground));

  // 2. Overlap with existing stations based on configured catchment radius (2 * radiusKm)
  let minStationDistKm = Infinity;
  for (const st of existingStations) {
    const d = haversineDistanceKm({ lat, lng }, st);
    if (d < minStationDistKm) minStationDistKm = d;
  }

  const overlapDiameterKm = Math.max(0.2, radiusKm * 1.6);
  const overlapPct =
    minStationDistKm === Infinity
      ? 0
      : Math.min(95, Math.max(0, Math.round((1 - minStationDistKm / overlapDiameterKm) * 100)));

  const effectiveFactor = 1 - (overlapPct * 0.65) / 100;

  // 3. Daily passengers & cars removed from streets
  const rawPassengers = population5km * 0.068 + poleTripAttraction * 0.35;
  const dailyPassengers = Math.max(250, Math.round(rawPassengers * effectiveFactor));

  const carShare = (city.profile?.modalSplitCarPct ?? 45) / 100;
  const carsRemovedPerDay = Math.max(
    60,
    Math.round((dailyPassengers * carShare * 0.72) / 1.25)
  );

  // 4. Construction CO2 (tCO2e) vs Annual CO2 Saved (tCO2e/year)
  const constructionCo2Tons =
    elevation === 'underground' ? 3800 : elevation === 'elevated' ? 2350 : 1450;

  // ~8.5 km avg car trip * 2 (round trip) * 0.175 kg CO2/km * 270 days/yr ≈ 0.80 tCO2/car/yr
  const annualCo2SavedTons = Math.max(250, Math.round(carsRemovedPerDay * 0.8));

  const paybackMonths = Math.max(
    4,
    Math.round((constructionCo2Tons / annualCo2SavedTons) * 12)
  );

  // 5. Average time saved vs car (minutes per trip)
  const congestionBonus = Math.round((carShare * 14) + Math.min(8, poleTripAttraction / 18000));
  const avgTimeSavedMin = Math.max(7, Math.min(26, 7 + congestionBonus));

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
