import {
  ELEVATION_SPECS,
  type Station,
  type TrackElevation,
  type TransitLine,
} from '../../shared/types';
import { bearingDegrees, interpolateLatLng } from './geo';

export interface ActiveTrain {
  id: string;
  lineId: string;
  lineCode: string;
  lineColor: string;
  mode: TransitLine['mode'];
  direction: 'forward' | 'backward';
  terminusName: string;
  nextStationName: string;
  elevation: TrackElevation;
  isDwelling: boolean;
  lat: number;
  lng: number;
  bearing: number;
}

interface Hop {
  from: Station;
  to: Station;
  elevation: TrackElevation;
  direction: 'forward' | 'backward';
  terminusName: string;
  travelTimeSec: number;
  dwellTimeSec: number;
  totalTimeSec: number;
}

/**
 * Computes all active trains along all lines at a given simulation clock (in seconds).
 * Every line is strictly bi-directional: trains are spaced evenly along the full
 * round-trip (forward + backward), so both directions always operate simultaneously.
 */
export function computeActiveTrains(
  lines: TransitLine[],
  stationsById: Map<string, Station>,
  simTimeSeconds: number
): ActiveTrain[] {
  const trains: ActiveTrain[] = [];

  for (const line of lines) {
    if (line.segments.length === 0 || line.stationIds.length < 2) continue;

    const forwardHops: Hop[] = [];
    const firstStation = stationsById.get(line.stationIds[0]);
    const lastStation = stationsById.get(line.stationIds[line.stationIds.length - 1]);
    if (!firstStation || !lastStation) continue;

    for (const seg of line.segments) {
      const from = stationsById.get(seg.fromStationId);
      const to = stationsById.get(seg.toStationId);
      if (!from || !to) continue;

      const speedKmh = ELEVATION_SPECS[seg.elevation].maxSpeedKmh;
      // Scale real-world km/h to an engaging simulation pace (approx 12x real time at 1x)
      const effectiveKmPerSec = (speedKmh / 3600) * 14;
      const travelTimeSec = Math.max(2.2, seg.distanceKm / effectiveKmPerSec);
      const dwellTimeSec = line.mode === 'metro' ? 1.4 : 1.1;

      forwardHops.push({
        from,
        to,
        elevation: seg.elevation,
        direction: 'forward',
        terminusName: lastStation.name,
        travelTimeSec,
        dwellTimeSec,
        totalTimeSec: travelTimeSec + dwellTimeSec,
      });
    }

    if (forwardHops.length === 0) continue;

    // Build reverse hops for the return trip (bi-directional)
    const backwardHops: Hop[] = [...forwardHops].reverse().map((hop) => ({
      from: hop.to,
      to: hop.from,
      elevation: hop.elevation,
      direction: 'backward',
      terminusName: firstStation.name,
      travelTimeSec: hop.travelTimeSec,
      dwellTimeSec: hop.dwellTimeSec,
      totalTimeSec: hop.totalTimeSec,
    }));

    const roundTripHops = [...forwardHops, ...backwardHops];
    const roundTripDuration = roundTripHops.reduce((acc, h) => acc + h.totalTimeSec, 0);
    if (roundTripDuration <= 0) continue;

    const totalTrains = Math.max(2, line.trainsPerDirection * 2);

    for (let i = 0; i < totalTrains; i++) {
      // Evenly stagger trains around the round-trip loop so both directions are populated
      const phaseOffset = (i / totalTrains) * roundTripDuration;
      let t = (simTimeSeconds + phaseOffset) % roundTripDuration;
      if (t < 0) t += roundTripDuration;

      let chosenHop = roundTripHops[0];
      for (const hop of roundTripHops) {
        if (t <= hop.totalTimeSec) {
          chosenHop = hop;
          break;
        }
        t -= hop.totalTimeSec;
      }

      const isDwelling = t > chosenHop.travelTimeSec;
      const progress = isDwelling ? 1 : t / chosenHop.travelTimeSec;
      const pos = interpolateLatLng(chosenHop.from, chosenHop.to, progress);
      const bearing = bearingDegrees(chosenHop.from, chosenHop.to);

      trains.push({
        id: `${line.id}-train-${i + 1}`,
        lineId: line.id,
        lineCode: line.code,
        lineColor: line.color,
        mode: line.mode,
        direction: chosenHop.direction,
        terminusName: chosenHop.terminusName,
        nextStationName: chosenHop.to.name,
        elevation: chosenHop.elevation,
        isDwelling,
        lat: pos.lat,
        lng: pos.lng,
        bearing,
      });
    }
  }

  return trains;
}
