import {
  ELEVATION_SPECS,
  type CityPreset,
  type Station,
  type TrackElevation,
  type TransitLine,
} from '../../shared/types';
import { bearingDegrees, interpolateLatLng } from './geo';
import { estimateStationImpact } from './impact';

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

export interface LineLiveStats {
  lineId: string;
  dailyRiders: number;
  activeRiders: number;
  occupancyPct: number;
  avgTripMinutes: number;
  headwayMinutes: number;
}

export interface StationLiveQueue {
  stationId: string;
  waitingCount: number;
  demandLevel: 'low' | 'medium' | 'high' | 'critical';
}

export interface SimulationSnapshot {
  trains: ActiveTrain[];
  lineStats: Record<string, LineLiveStats>;
  stationQueues: Record<string, StationLiveQueue>;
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
  realTravelMin: number;
}

/**
 * Computes all active trains, per-line ridership/occupancy/avg-trip-time,
 * and real-time waiting passenger queues at each station.
 */
export function computeSimulationSnapshot(
  lines: TransitLine[],
  stations: Station[],
  simTimeSeconds: number,
  city: CityPreset
): SimulationSnapshot {
  const stationsById = new Map<string, Station>();
  for (const s of stations) stationsById.set(s.id, s);

  const trains: ActiveTrain[] = [];
  const lineStats: Record<string, LineLiveStats> = {};
  const stationQueues: Record<string, StationLiveQueue> = {};

  // Track last time a train visited each station (in simTimeSeconds) to drive realistic queue build-up & boarding
  const stationVisitIntervals = new Map<string, number>();
  const stationArrivalFactor = new Map<string, number>();

  for (const line of lines) {
    if (line.segments.length === 0 || line.stationIds.length < 2) {
      lineStats[line.id] = {
        lineId: line.id,
        dailyRiders: 0,
        activeRiders: 0,
        occupancyPct: 0,
        avgTripMinutes: 0,
        headwayMinutes: 0,
      };
      continue;
    }

    const forwardHops: Hop[] = [];
    const firstStation = stationsById.get(line.stationIds[0]);
    const lastStation = stationsById.get(line.stationIds[line.stationIds.length - 1]);
    if (!firstStation || !lastStation) continue;

    let oneWayRealMinutes = 0;

    for (const seg of line.segments) {
      const from = stationsById.get(seg.fromStationId);
      const to = stationsById.get(seg.toStationId);
      if (!from || !to) continue;

      const speedKmh = ELEVATION_SPECS[seg.elevation].maxSpeedKmh;
      const effectiveKmPerSec = (speedKmh / 3600) * 14;
      const travelTimeSec = Math.max(2.2, seg.distanceKm / effectiveKmPerSec);
      const dwellTimeSec = line.mode === 'metro' ? 1.4 : 1.1;
      const realSegMin = (seg.distanceKm / speedKmh) * 60 + 0.6; // travel + dwell
      oneWayRealMinutes += realSegMin;

      forwardHops.push({
        from,
        to,
        elevation: seg.elevation,
        direction: 'forward',
        terminusName: lastStation.name,
        travelTimeSec,
        dwellTimeSec,
        totalTimeSec: travelTimeSec + dwellTimeSec,
        realTravelMin: realSegMin,
      });
    }

    if (forwardHops.length === 0) continue;

    const backwardHops: Hop[] = [...forwardHops].reverse().map((hop) => ({
      from: hop.to,
      to: hop.from,
      elevation: hop.elevation,
      direction: 'backward',
      terminusName: firstStation.name,
      travelTimeSec: hop.travelTimeSec,
      dwellTimeSec: hop.dwellTimeSec,
      totalTimeSec: hop.totalTimeSec,
      realTravelMin: hop.realTravelMin,
    }));

    const roundTripHops = [...forwardHops, ...backwardHops];
    const roundTripDuration = roundTripHops.reduce((acc, h) => acc + h.totalTimeSec, 0);
    if (roundTripDuration <= 0) continue;

    const totalTrains = Math.max(2, line.trainsPerDirection * 2);
    const headwaySec = roundTripDuration / totalTrains;
    const headwayMinutes = Math.max(
      1.5,
      Number(((oneWayRealMinutes * 2) / totalTrains).toFixed(1))
    );

    // Compute line demand from its unique stations
    const uniqueStationIds = Array.from(new Set(line.stationIds));
    let totalStationDemand = 0;
    for (const sid of uniqueStationIds) {
      const st = stationsById.get(sid);
      if (!st) continue;
      const imp =
        st.impact ?? estimateStationImpact(st.lat, st.lng, city, [], 'underground');
      totalStationDemand += imp.dailyPassengers;
    }

    // Network effect: longer lines with more stations attract higher share
    const networkBonus = Math.min(1.45, 0.55 + uniqueStationIds.length * 0.11);
    const dailyRiders = Math.round(totalStationDemand * networkBonus);

    // Average user trip is ~58% of the one-way line length + half headway wait
    const avgTripMinutes = Math.max(
      2,
      Math.round(oneWayRealMinutes * 0.58 + headwayMinutes * 0.35)
    );

    // Peak-hour simultaneous riders on the line (~11% of daily riders in peak hour,
    // scaled by trip duration / 60 min)
    const peakHourRiders = dailyRiders * 0.115;
    const wave = 1 + 0.14 * Math.sin(simTimeSeconds * 0.25);
    const activeRiders = Math.max(
      40,
      Math.round(((peakHourRiders * avgTripMinutes) / 60) * wave)
    );

    // Capacity per train: Metro ~1200 pax, VLT ~420 pax
    const trainCapacity = line.mode === 'metro' ? 1200 : 420;
    const totalLineCapacity = totalTrains * trainCapacity;
    const occupancyPct = Math.min(
      135,
      Math.max(4, Math.round((activeRiders / totalLineCapacity) * 100))
    );

    lineStats[line.id] = {
      lineId: line.id,
      dailyRiders,
      activeRiders,
      occupancyPct,
      avgTripMinutes,
      headwayMinutes,
    };

    // Advance trains and track station arrivals
    for (let i = 0; i < totalTrains; i++) {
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

      // Update station queue cycle based on train proximity to destination station
      const sid = chosenHop.to.id;
      const prevMin = stationVisitIntervals.get(sid) ?? 1;
      // 0 when dwelling at station, ramps up to ~1 right before next train arrives
      const cycleProgress = isDwelling ? 0.05 : Math.min(1, progress);
      stationVisitIntervals.set(sid, Math.min(prevMin, 1 - cycleProgress * 0.85));
      stationArrivalFactor.set(
        sid,
        Math.max(stationArrivalFactor.get(sid) ?? 0, headwaySec)
      );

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

  // Compute waiting passengers at each connected station
  for (const st of stations) {
    const isConnected = lines.some((l) => l.stationIds.includes(st.id));
    if (!isConnected) {
      stationQueues[st.id] = {
        stationId: st.id,
        waitingCount: 0,
        demandLevel: 'low',
      };
      continue;
    }

    const imp =
      st.impact ?? estimateStationImpact(st.lat, st.lng, city, [], 'underground');
    // Peak arrivals per minute at this station
    const paxPerMinute = (imp.dailyPassengers * 0.11) / 60;
    const headwayFactor = Math.min(2.5, (stationArrivalFactor.get(st.id) ?? 6) / 6);
    const cyclePhase = stationVisitIntervals.get(st.id) ?? 0.5;
    const jitter = 0.88 + 0.24 * Math.sin(simTimeSeconds * 0.7 + st.lat * 100);

    const waitingCount = Math.max(
      4,
      Math.round(paxPerMinute * 2.2 * headwayFactor * (0.25 + cyclePhase) * jitter)
    );

    const demandLevel: StationLiveQueue['demandLevel'] =
      waitingCount >= 180
        ? 'critical'
        : waitingCount >= 100
          ? 'high'
          : waitingCount >= 45
            ? 'medium'
            : 'low';

    stationQueues[st.id] = {
      stationId: st.id,
      waitingCount,
      demandLevel,
    };
  }

  return { trains, lineStats, stationQueues };
}
