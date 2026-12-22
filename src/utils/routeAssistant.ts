import {
  ELEVATION_SPECS,
  LINE_MODE_SPECS,
  getStationBuildCostMillions,
  type CityPole,
  type CityPreset,
  type LineMode,
  type Station,
  type StationKind,
  type TrackElevation,
  type TransitLine,
} from '../../shared/types';
import { calculateSegmentCostMillions, haversineDistanceKm } from './geo';
import { getElevationLabel, type Language } from './i18n';

export interface SuggestedCorridor {
  id: string;
  title: string;
  mode: LineMode;
  elevation: TrackElevation;
  stationKind: StationKind;
  poles: CityPole[];
  totalDistanceKm: number;
  estimatedCostMillions: number;
  estimatedDailyTrips: number;
  reason: string;
}

/**
 * Analyzes uncovered high-demand CityPoles and proposes an optimal corridor
 * connecting 2 to 4 poles with the best suited transit mode.
 */
export function suggestSmartCorridor(
  city: CityPreset,
  stations: Station[],
  lines: TransitLine[],
  lang: Language = 'pt'
): SuggestedCorridor | null {
  if (city.poles.length < 2) return null;

  const connectedStationIds = new Set<string>();
  for (const line of lines) {
    if (line.segments.length > 0) {
      for (const sid of line.stationIds) connectedStationIds.add(sid);
    }
  }

  const connectedStations = stations.filter((s) => connectedStationIds.has(s.id));

  // Score each pole: higher if high dailyTripsGenerated and NOT yet covered within 1.1km
  const scoredPoles = city.poles.map((pole) => {
    const isCovered = connectedStations.some(
      (s) => haversineDistanceKm(s, pole) <= 1.1
    );
    const score = pole.dailyTripsGenerated * (isCovered ? 0.28 : 1.0);
    return { pole, isCovered, score };
  });

  scoredPoles.sort((a, b) => b.score - a.score);
  const anchor = scoredPoles[0]?.pole;
  if (!anchor) return null;

  // Build nearest-neighbor chain of up to 4 high-value poles
  const chosen: CityPole[] = [anchor];
  const remaining = scoredPoles.slice(1).map((item) => item.pole);

  while (chosen.length < 4 && remaining.length > 0) {
    const last = chosen[chosen.length - 1];
    remaining.sort((a, b) => {
      const distA = haversineDistanceKm(last, a);
      const distB = haversineDistanceKm(last, b);
      const aCovered = connectedStations.some(
        (s) => haversineDistanceKm(s, a) <= 1.1
      );
      const bCovered = connectedStations.some(
        (s) => haversineDistanceKm(s, b) <= 1.1
      );
      const valA = a.dailyTripsGenerated * (aCovered ? 0.45 : 1) / Math.max(0.6, distA);
      const valB = b.dailyTripsGenerated * (bCovered ? 0.45 : 1) / Math.max(0.6, distB);
      return valB - valA;
    });
    const next = remaining.shift();
    if (!next) break;
    chosen.push(next);
  }

  if (chosen.length < 2) return null;

  let totalDistanceKm = 0;
  for (let i = 0; i < chosen.length - 1; i++) {
    totalDistanceKm += haversineDistanceKm(chosen[i], chosen[i + 1]);
  }

  const totalTrips = chosen.reduce((acc, p) => acc + p.dailyTripsGenerated, 0);

  // Choose mode & elevation based on demand & distance
  let mode: LineMode = 'vlt';
  let elevation: TrackElevation = 'street';
  let stationKind: StationKind = 'standard';

  if (totalDistanceKm >= 28) {
    mode = 'intercity';
    elevation = 'elevated';
    stationKind = 'regional_station';
  } else if (totalTrips >= 90_000) {
    mode = 'metro';
    elevation = 'underground';
    stationKind = 'standard';
  } else if (totalTrips >= 45_000) {
    mode = 'brt';
    elevation = 'street';
    stationKind = 'standard';
  } else if (totalDistanceKm <= 6) {
    mode = 'bus';
    elevation = 'street';
    stationKind = 'bus_stop';
  }

  const modeSpec = LINE_MODE_SPECS[mode];
  const stationCost =
    chosen.length * getStationBuildCostMillions(stationKind, mode);
  let trackCost = 0;
  for (let i = 0; i < chosen.length - 1; i++) {
    const segDist = haversineDistanceKm(chosen[i], chosen[i + 1]);
    trackCost += calculateSegmentCostMillions(segDist, elevation, mode);
  }
  const estimatedCostMillions = Number(
    (modeSpec.implementationCostMillions + stationCost + trackCost).toFixed(2)
  );

  const uncoveredCount = chosen.filter(
    (p) => !connectedStations.some((s) => haversineDistanceKm(s, p) <= 1.1)
  ).length;

  return {
    id: `corridor-${Date.now().toString(36)}`,
    title: `${chosen[0].name} ↔ ${chosen[chosen.length - 1].name}`,
    mode,
    elevation,
    stationKind,
    poles: chosen,
    totalDistanceKm: Number(totalDistanceKm.toFixed(1)),
    estimatedCostMillions,
    estimatedDailyTrips: totalTrips,
    reason:
      lang === 'en'
        ? `${uncoveredCount} high-demand hub(s) without direct coverage • ${getElevationLabel('en', elevation, 'short')}`
        : `${uncoveredCount} polo(s) com alta demanda sem cobertura direta • ${ELEVATION_SPECS[elevation].shortLabel}`,
  };
}
