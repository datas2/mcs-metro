import type {
  CityPreset,
  Station,
  StationImpact,
  TrackElevation,
} from '../../shared/types';
import { haversineDistanceKm } from './geo';

export function estimateStationImpact(
  lat: number,
  lng: number,
  city: CityPreset,
  existingStations: Station[],
  elevation: TrackElevation = 'underground'
): StationImpact {
  // 1. Estimate population within 5 km radius using city poles + urban core falloff
  let polePopulation = 0;
  let poleTripAttraction = 0;

  for (const pole of city.poles) {
    const d = haversineDistanceKm({ lat, lng }, pole);
    if (d <= 8.5) {
      const weight = Math.exp(-(d * d) / (2 * 3.4 * 3.4));
      polePopulation += pole.populationWeight * 1000 * weight;
      poleTripAttraction += pole.dailyTripsGenerated * weight * 0.22;
    }
  }

  const distFromCenter = haversineDistanceKm(
    { lat, lng },
    { lat: city.center[0], lng: city.center[1] }
  );
  const urbanBackground = Math.max(
    12000,
    95000 * Math.exp(-(distFromCenter * distFromCenter) / (2 * 10 * 10))
  );

  const population5km = Math.round(polePopulation + urbanBackground);

  // 2. Overlap with existing stations (5 km catchment radius)
  let minStationDistKm = Infinity;
  for (const st of existingStations) {
    const d = haversineDistanceKm({ lat, lng }, st);
    if (d < minStationDistKm) minStationDistKm = d;
  }

  const overlapPct =
    minStationDistKm === Infinity
      ? 0
      : Math.min(95, Math.max(0, Math.round((1 - minStationDistKm / 7.5) * 100)));

  const effectiveFactor = 1 - (overlapPct * 0.65) / 100;

  // 3. Daily passengers & cars removed from streets
  const rawPassengers = population5km * 0.055 + poleTripAttraction * 0.35;
  const dailyPassengers = Math.max(1800, Math.round(rawPassengers * effectiveFactor));

  const carShare = (city.profile?.modalSplitCarPct ?? 45) / 100;
  // Average car occupancy ~1.25; ~75% of car-switchers represent 1 avoided round-trip vehicle
  const carsRemovedPerDay = Math.max(
    350,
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
