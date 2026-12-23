import {
  DEFAULT_OPERATING_SCHEDULES,
  DEFAULT_TARIFF_CONFIG,
  ELEVATION_SPECS,
  INTERCITY_TIER_SPECS,
  getVehicleCapacity,
  getVehicleOperatingCostMillions,
  isModeOperatingNow,
  type BusVehicleType,
  type CityPreset,
  type IntercitySpeedTier,
  type LineMode,
  type ModeOperatingSchedule,
  type Station,
  type TariffConfig,
  type TrackElevation,
  type TransitLine,
} from '../../shared/types';
import {
  buildSmoothSegmentPoints,
  hasLineGap,
  haversineDistanceKm,
  interpolatePolyline,
} from './geo';
import { computeStationTodMultiplier } from './densityGrid';
import type { CityEvent } from './eventsAndGoals';
import { estimateStationImpact } from './impact';
import {
  computePoiDemandForStation,
  hasPortOrAirportConnection,
} from './poiEngine';
import {
  INITIAL_YEAR_MINUTES,
  getModeSeasonalFactor,
  getTimeDemandMultiplier,
  parseYearMinutes,
  type ParsedClock,
} from './timeDemand';

export interface ActiveTrain {
  id: string;
  lineId: string;
  lineCode: string;
  lineColor: string;
  mode: LineMode;
  direction: 'forward' | 'backward';
  terminusName: string;
  nextStationName: string;
  elevation: TrackElevation;
  isDwelling: boolean;
  isCompact: boolean;
  wagons?: number;
  busType?: BusVehicleType;
  intercityTier?: IntercitySpeedTier;
  passengersOnBoard: number;
  capacity: number;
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
  multimodalBonusPct: number;
  portOrAirportTag: 'airport' | 'port' | null;
  isOperating: boolean;
  hasGap?: boolean;
  externalBoostPct?: number;
  todBoostPct?: number;
  effectiveTrainsPerDirection: number;
  isExpress: boolean;
  revenuePerCycleMillions: number;
  operatingCostPerCycleMillions: number;
}

export interface StationLiveQueue {
  stationId: string;
  waitingCount: number;
  demandLevel: 'low' | 'medium' | 'high' | 'critical';
  integratedModesCount: number;
  isTerminal: boolean;
}

export interface EconomySnapshot {
  revenuePerCycleMillions: number;
  subsidyPerCycleMillions: number;
  operatingCostPerCycleMillions: number;
  maintenancePerCycleMillions: number;
  netPerCycleMillions: number;
  totalDailyRiders: number;
  revenueByModeMillions: Record<LineMode, number>;
  operatingCostByModeMillions: Record<LineMode, number>;
}

export interface NetworkPerformanceMetrics {
  totalActiveRiders: number;
  totalDailyRiders: number;
  activeRidersByMode: Record<LineMode, number>;
  dailyRidersByMode: Record<LineMode, number>;
  avgSpeedKmh: number;
  avgHeadwayMinutes: number;
  avgOccupancyPct: number;
  multimodalIntegrationPct: number;
  satisfactionPct: number;
}

export interface VehicleLoadState {
  passengers: number;
  lastHopKey: string;
}

export interface SimulationSnapshot {
  clock: ParsedClock;
  trains: ActiveTrain[];
  lineStats: Record<string, LineLiveStats>;
  stationQueues: Record<string, StationLiveQueue>;
  nextStationBacklog: Record<string, number>;
  nextVehicleStates: Record<string, VehicleLoadState>;
  economy: EconomySnapshot;
  networkMetrics: NetworkPerformanceMetrics;
}

interface Hop {
  from: Station;
  to: Station;
  waypoints?: Array<[number, number]>;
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
 * multimodal terminal integration bonuses, station queues, and live economy.
 */
export function computeSimulationSnapshot(
  lines: TransitLine[],
  stations: Station[],
  simTimeSeconds: number,
  city: CityPreset,
  tariffConfig: TariffConfig = DEFAULT_TARIFF_CONFIG,
  yearMinutes: number = INITIAL_YEAR_MINUTES,
  activeEvent: CityEvent | null = null,
  operatingSchedules: Record<LineMode, ModeOperatingSchedule> = DEFAULT_OPERATING_SCHEDULES,
  stationBacklog: Record<string, number> = {},
  vehicleStates: Record<string, VehicleLoadState> = {},
  simMonthsElapsed = 0
): SimulationSnapshot {
  const clock = parseYearMinutes(yearMinutes, city.id);
  const stationsById = new Map<string, Station>();
  for (const s of stations) stationsById.set(s.id, s);

  // Map which lines and modes serve each station
  const stationLinesMap = new Map<string, TransitLine[]>();
  const stationModesMap = new Map<string, Set<LineMode>>();
  for (const line of lines) {
    if (line.segments.length === 0) continue;
    for (const sid of new Set(line.stationIds)) {
      const list = stationLinesMap.get(sid) ?? [];
      list.push(line);
      stationLinesMap.set(sid, list);

      const modes = stationModesMap.get(sid) ?? new Set<LineMode>();
      modes.add(line.mode);
      stationModesMap.set(sid, modes);
    }
  }

  // Precompute active external (regional / high-speed rail) hubs & tiers
  const activeIntercityLines = lines.filter(
    (l) =>
      l.mode === 'intercity' &&
      l.segments.length > 0 &&
      !hasLineGap(l.segments) &&
      isModeOperatingNow(operatingSchedules[l.mode], clock.dayIndex, clock.hour)
  );
  const tierRank = (t?: string) => (t === 'ultra' ? 3 : t === 'high' ? 2 : 1);
  let maxIntercityRank = 0;
  const intercityHubs: Array<{ station: Station; rank: number }> = [];
  const intercityStationRank = new Map<string, number>();

  for (const icLine of activeIntercityLines) {
    const r = tierRank(icLine.intercityTier);
    if (r > maxIntercityRank) maxIntercityRank = r;
    for (const sid of new Set(icLine.stationIds)) {
      const prevR = intercityStationRank.get(sid) ?? 0;
      if (r > prevR) intercityStationRank.set(sid, r);
      const st = stationsById.get(sid);
      if (st) intercityHubs.push({ station: st, rank: r });
    }
  }

  const networkExternalMult =
    maxIntercityRank === 3
      ? 1.12
      : maxIntercityRank === 2
        ? 1.08
        : maxIntercityRank === 1
          ? 1.05
          : 1.0;

  const trains: ActiveTrain[] = [];
  const lineStats: Record<string, LineLiveStats> = {};
  const stationQueues: Record<string, StationLiveQueue> = {};
  const nextStationBacklog: Record<string, number> = {};
  const nextVehicleStates: Record<string, VehicleLoadState> = {};

  const stationVisitIntervals = new Map<string, number>();
  const stationArrivalFactor = new Map<string, number>();
  const stationArrivingCapacity = new Map<string, number>();

  let totalDailyRiders = 0;
  let totalOperatingCostPerCycle = 0;
  let totalMaintenancePerCycle = 0;
  let totalTicketRevenuePerCycle = 0;
  let totalTerminalIntegrationBonus = 0;
  let totalActiveRiders = 0;
  let speedSum = 0;
  let headwaySum = 0;
  let occSum = 0;
  let activeLineCount = 0;
  const activeRidersByMode: Record<LineMode, number> = {
    metro: 0,
    vlt: 0,
    monorail: 0,
    bus: 0,
    brt: 0,
    trolleybus: 0,
    cable_car: 0,
    ferry: 0,
    intercity: 0,
  };
  const dailyRidersByMode: Record<LineMode, number> = {
    metro: 0,
    vlt: 0,
    monorail: 0,
    bus: 0,
    brt: 0,
    trolleybus: 0,
    cable_car: 0,
    ferry: 0,
    intercity: 0,
  };

  const revenueByModeMillions: Record<LineMode, number> = {
    metro: 0,
    vlt: 0,
    monorail: 0,
    bus: 0,
    brt: 0,
    trolleybus: 0,
    cable_car: 0,
    ferry: 0,
    intercity: 0,
  };
  const operatingCostByModeMillions: Record<LineMode, number> = {
    metro: 0,
    vlt: 0,
    monorail: 0,
    bus: 0,
    brt: 0,
    trolleybus: 0,
    cable_car: 0,
    ferry: 0,
    intercity: 0,
  };

  // Integration demand factor based on free transfer rules
  const integrationDemandFactor = tariffConfig.integrationEnabled
    ? 1 +
      Math.min(0.12, tariffConfig.integrationWindowMinutes / 1000) +
      (tariffConfig.maxFreeIntegrations === 0
        ? 0.12
        : Math.min(0.1, tariffConfig.maxFreeIntegrations * 0.035))
    : 0.84;

  for (const line of lines) {
    const lineHasGap = hasLineGap(line.segments);
    if (line.segments.length === 0 || line.stationIds.length < 2 || lineHasGap) {
      lineStats[line.id] = {
        lineId: line.id,
        dailyRiders: 0,
        activeRiders: 0,
        occupancyPct: 0,
        avgTripMinutes: 0,
        headwayMinutes: 0,
        multimodalBonusPct: 0,
        portOrAirportTag: null,
        isOperating: false,
        hasGap: lineHasGap,
        effectiveTrainsPerDirection: line.trainsPerDirection,
        isExpress: Boolean(line.isExpress),
        revenuePerCycleMillions: 0,
        operatingCostPerCycleMillions: 0,
      };
      continue;
    }

    const isOperating = isModeOperatingNow(
      operatingSchedules[line.mode],
      clock.dayIndex,
      clock.hour
    );

    const forwardHops: Hop[] = [];
    const firstStation = stationsById.get(line.stationIds[0]);
    const lastStation = stationsById.get(line.stationIds[line.stationIds.length - 1]);
    if (!firstStation || !lastStation) continue;

    const isCircular =
      line.stationIds.length >= 3 && firstStation.id === lastStation.id;
    const isExpress = Boolean(line.isExpress);
    const expressStops = new Set<string>([
      firstStation.id,
      lastStation.id,
      ...(line.expressStationIds ?? []),
    ]);
    let oneWayRealMinutes = 0;

    for (const seg of line.segments) {
      const from = stationsById.get(seg.fromStationId);
      const to = stationsById.get(seg.toStationId);
      if (!from || !to) continue;

      let speedKmh =
        line.mode === 'intercity'
          ? INTERCITY_TIER_SPECS[line.intercityTier ?? 'high'].speedKmh
          : line.mode === 'monorail'
            ? 75
            : line.mode === 'brt'
              ? 60
              : line.mode === 'trolleybus'
                ? 38
                : ELEVATION_SPECS[seg.elevation].maxSpeedKmh;
      if (isExpress) {
        speedKmh = Math.round(speedKmh * 1.18);
      }
      if (
        activeEvent &&
        seg.elevation === 'street' &&
        (line.mode === 'bus' || line.mode === 'trolleybus')
      ) {
        speedKmh = Math.max(12, Math.round(speedKmh * activeEvent.surfaceSpeedFactor));
      }
      if (
        activeEvent?.id === 'power_outage' &&
        (line.mode === 'metro' ||
          line.mode === 'vlt' ||
          line.mode === 'monorail' ||
          line.mode === 'trolleybus' ||
          line.mode === 'intercity')
      ) {
        speedKmh = Math.max(18, Math.round(speedKmh * 0.8));
      }
      const effectiveKmPerSec = (speedKmh / 3600) * 14;
      const travelTimeSec = Math.max(2.0, seg.distanceKm / effectiveKmPerSec);
      const baseDwell = line.mode === 'metro' ? 1.4 : line.mode === 'bus' ? 0.9 : 1.1;
      const stopsAtTo = !isExpress || expressStops.has(to.id) || to.kind === 'terminal';
      const dwellTimeSec = stopsAtTo ? baseDwell : 0.05;
      const realSegMin = (seg.distanceKm / speedKmh) * 60 + (stopsAtTo ? 0.6 : 0.12);
      oneWayRealMinutes += realSegMin;

      forwardHops.push({
        from,
        to,
        waypoints: seg.waypoints,
        elevation: seg.elevation,
        direction: 'forward',
        terminusName: isCircular
          ? `Circular (${firstStation.name})`
          : lastStation.name,
        travelTimeSec,
        dwellTimeSec,
        totalTimeSec: travelTimeSec + dwellTimeSec,
        realTravelMin: realSegMin,
      });
    }

    if (forwardHops.length === 0) continue;

    const isUnidirectional = line.mode === 'bus' || Boolean(line.isUnidirectional);
    const backwardHops: Hop[] = isUnidirectional
      ? []
      : [...forwardHops].reverse().map((hop) => ({
          from: hop.to,
          to: hop.from,
          waypoints: hop.waypoints ? [...hop.waypoints].reverse() : undefined,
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

    let effectiveTrainsPerDirection = line.trainsPerDirection;
    if (line.autoFleetPeak) {
      const isPeakHour =
        (clock.hour >= 7 && clock.hour <= 9) ||
        (clock.hour >= 17 && clock.hour <= 19);
      const isLateNight = clock.hour >= 0 && clock.hour <= 4;
      if (isPeakHour) {
        effectiveTrainsPerDirection = Math.min(28, Math.ceil(line.trainsPerDirection * 1.35));
      } else if (isLateNight) {
        effectiveTrainsPerDirection = Math.max(1, Math.floor(line.trainsPerDirection * 0.6));
      }
    }

    const totalTrains = isUnidirectional
      ? Math.max(1, effectiveTrainsPerDirection)
      : Math.max(2, effectiveTrainsPerDirection * 2);
    const headwaySec = roundTripDuration / totalTrains;
    const cycleRealMinutes = isUnidirectional ? oneWayRealMinutes : oneWayRealMinutes * 2;
    const headwayMinutes = Math.max(
      1.5,
      Number((cycleRealMinutes / totalTrains).toFixed(1))
    );

    const uniqueStationIds = Array.from(new Set(line.stationIds));
    let totalStationDemand = 0;
    let multimodalBonusPct = 0;
    let portOrAirportTag: 'airport' | 'port' | null = null;
    let portAirportRevenueBonus = 0;
    let todSum = 0;
    let todCount = 0;
    let directIcRank = 0;
    let nearbyIcRank = 0;

    for (const sid of uniqueStationIds) {
      const st = stationsById.get(sid);
      if (!st) continue;
      const imp =
        st.impact ?? estimateStationImpact(st.lat, st.lng, city, [], 'underground');

      const linesHere = stationLinesMap.get(sid)?.length ?? 1;
      const modesHere = stationModesMap.get(sid)?.size ?? 1;
      const isTerminal = st.kind === 'terminal';

      let stationMult = 1;
      if (isTerminal && linesHere >= 2) {
        stationMult += 0.35 + Math.max(0, modesHere - 1) * 0.2;
        multimodalBonusPct += Math.round((stationMult - 1) * 100);
        totalTerminalIntegrationBonus += 0.002;
      } else if (linesHere >= 2) {
        stationMult += 0.15 + Math.max(0, modesHere - 1) * 0.1;
        multimodalBonusPct += Math.round((stationMult - 1) * 100);
      }

      if (line.mode !== 'intercity') {
        const directR = intercityStationRank.get(sid) ?? 0;
        if (directR > directIcRank) directIcRank = directR;
        if (directR === 0 && intercityHubs.length > 0) {
          for (const hub of intercityHubs) {
            if (haversineDistanceKm(st, hub.station) <= 2.5 && hub.rank > nearbyIcRank) {
              nearbyIcRank = hub.rank;
            }
          }
        }
      }

      const hubType = hasPortOrAirportConnection(st, city);
      if (hubType) {
        stationMult += 0.4;
        portAirportRevenueBonus += 0.003;
        if (!portOrAirportTag || hubType === 'airport') {
          portOrAirportTag = hubType;
        }
      }

      const todMult = computeStationTodMultiplier(sid, lines, simMonthsElapsed);
      todSum += todMult;
      todCount += 1;

      const timeMult = getTimeDemandMultiplier(
        clock.dayIndex,
        clock.hour,
        city,
        st,
        clock.monthIndex
      );
      const poiExtra = computePoiDemandForStation(
        st.poiProfile,
        clock.dayIndex,
        clock.hour,
        clock.monthIndex
      );
      totalStationDemand +=
        (imp.dailyPassengers * todMult * timeMult + poiExtra) * stationMult;
    }

    const avgTodBoostPct =
      todCount > 0 ? Math.round((todSum / todCount - 1) * 100) : 0;

    let externalLineMult = 1.0;
    if (line.mode !== 'intercity' && maxIntercityRank > 0) {
      const localBonus =
        directIcRank === 3
          ? 0.5
          : directIcRank === 2
            ? 0.38
            : directIcRank === 1
              ? 0.25
              : nearbyIcRank === 3
                ? 0.25
                : nearbyIcRank === 2
                  ? 0.18
                  : nearbyIcRank === 1
                    ? 0.1
                    : 0;
      externalLineMult = networkExternalMult * (1 + localBonus);
    }
    const externalBoostPct = Math.round((externalLineMult - 1) * 100);

    const lineKm = line.segments.reduce((acc, s) => acc + s.distanceKm, 0);
    let lineFareBrl = 5.0;
    let fareElasticity = 1.0;

    if (line.mode === 'intercity') {
      const tier = line.intercityTier ?? 'high';
      const tierSpec = INTERCITY_TIER_SPECS[tier];
      const rule =
        tariffConfig.intercityFares?.[tier] ?? {
          baseBrl: tierSpec.defaultBaseFareBrl,
          perKmBrl: tierSpec.defaultPerKmBrl,
        };
      const avgTripKm = Math.max(5, lineKm * 0.65);
      lineFareBrl = rule.baseBrl + avgTripKm * rule.perKmBrl;
      const baselineFare =
        tierSpec.defaultBaseFareBrl + avgTripKm * tierSpec.defaultPerKmBrl;
      fareElasticity = Math.max(
        0.55,
        Math.min(1.3, 1 - ((lineFareBrl - baselineFare) / Math.max(10, baselineFare)) * 0.45)
      );
    } else {
      lineFareBrl =
        tariffConfig.pricingMode === 'unified'
          ? tariffConfig.unifiedFareBrl
          : tariffConfig.faresByModeBrl[line.mode];
      fareElasticity = Math.max(
        0.55,
        Math.min(1.3, 1 - (lineFareBrl - 5.0) * 0.065)
      );
    }

    const networkBonus = Math.min(1.5, 0.55 + uniqueStationIds.length * 0.11);
    const modeDemandFactor =
      line.mode === 'metro'
        ? 1.0
        : line.mode === 'intercity'
          ? 1.15
          : line.mode === 'monorail'
            ? 0.88
            : line.mode === 'vlt'
              ? 0.78
              : line.mode === 'brt'
                ? 0.74
                : line.mode === 'ferry'
                  ? 0.64
                  : line.mode === 'trolleybus'
                    ? 0.62
                    : line.mode === 'bus'
                      ? 0.54
                      : 0.45;
    const intercityIntFactor =
      line.mode === 'intercity' && tariffConfig.intercityUrbanIntegration && multimodalBonusPct > 0
        ? 1.12
        : 1.0;

    const eventDemandFactor = activeEvent
      ? line.mode === 'metro' || line.mode === 'vlt' || line.mode === 'monorail'
        ? activeEvent.railBoostMultiplier
        : activeEvent.demandMultiplier
      : 1.0;

    const modeSeasonFactor = getModeSeasonalFactor(
      line.mode,
      clock.monthIndex,
      Boolean(clock.holidayName)
    );

    const trainCapacity = getVehicleCapacity(line);
    const tripsPerDayPerVehicle = Math.max(
      4,
      Math.min(48, Math.round((16 * 60) / Math.max(12, cycleRealMinutes)))
    );
    const maxDailyFleetCapacity = Math.round(
      totalTrains * trainCapacity * tripsPerDayPerVehicle * 1.15
    );

    const rawDailyRiders = Math.round(
      totalStationDemand *
        networkBonus *
        modeDemandFactor *
        modeSeasonFactor *
        fareElasticity *
        (multimodalBonusPct > 0 ? integrationDemandFactor : 1) *
        intercityIntFactor *
        externalLineMult *
        eventDemandFactor
    );
    const dailyRiders = Math.min(maxDailyFleetCapacity, rawDailyRiders);
    totalDailyRiders += dailyRiders;

    // Realistic revenue yield per cycle (1 cycle ≈ 0.6 operational days):
    // actual daily riders * actual ticket price (BRL) * 0.6 / 1,000,000 -> R$ Millions
    const transferDiscount =
      tariffConfig.integrationEnabled && multimodalBonusPct > 0 ? 0.84 : 1.0;
    const lineRevenue = isOperating
      ? (dailyRiders * lineFareBrl * 0.6) / 1_000_000 * transferDiscount +
        portAirportRevenueBonus
      : 0;
    totalTicketRevenuePerCycle += lineRevenue;
    revenueByModeMillions[line.mode] = Number(
      (revenueByModeMillions[line.mode] + lineRevenue).toFixed(4)
    );

    const avgTripMinutes = Math.max(
      2,
      Math.round(oneWayRealMinutes * 0.58 + headwayMinutes * 0.35)
    );

    const isPeakHour =
      (clock.hour >= 7 && clock.hour <= 9) ||
      (clock.hour >= 17 && clock.hour <= 19);
    const isLateNight = clock.hour >= 0 && clock.hour <= 4;
    const hourlyShare = isPeakHour
      ? 0.175
      : isLateNight
        ? 0.015
        : clock.hour >= 10 && clock.hour <= 16
          ? 0.075
          : 0.045;

    const currentHourRiders = dailyRiders * hourlyShare;
    const effectiveBoardedMinutes = Math.max(12, avgTripMinutes + headwayMinutes * 0.45);
    const totalLineCapacity = totalTrains * trainCapacity;
    const activeRiders = isOperating
      ? Math.min(
          Math.round(totalLineCapacity * 1.2),
          Math.max(10, Math.round((currentHourRiders * effectiveBoardedMinutes) / 60))
        )
      : 0;

    const occupancyPct = isOperating
      ? Math.min(120, Math.max(3, Math.round((activeRiders / totalLineCapacity) * 100)))
      : 0;

    const lineOpCost = isOperating
      ? totalTrains * getVehicleOperatingCostMillions(line) * 0.006
      : 0;
    const lineMaintCost = isOperating
      ? totalTrains *
        getVehicleOperatingCostMillions(line) *
        0.0012 *
        (1 + Math.min(10, (line.fleetAgeCycles ?? 0) * 0.04))
      : 0;
    totalOperatingCostPerCycle += lineOpCost;
    totalMaintenancePerCycle += lineMaintCost;
    operatingCostByModeMillions[line.mode] = Number(
      (operatingCostByModeMillions[line.mode] + lineOpCost).toFixed(4)
    );

    totalActiveRiders += activeRiders;
    activeRidersByMode[line.mode] += activeRiders;
    dailyRidersByMode[line.mode] += dailyRiders;
    if (isOperating) {
      activeLineCount += 1;
      speedSum += oneWayRealMinutes > 0 ? (lineKm / oneWayRealMinutes) * 60 : 0;
      headwaySum += headwayMinutes;
      occSum += occupancyPct;
    }

    lineStats[line.id] = {
      lineId: line.id,
      dailyRiders,
      activeRiders,
      occupancyPct,
      avgTripMinutes,
      headwayMinutes,
      multimodalBonusPct: Math.min(120, multimodalBonusPct),
      portOrAirportTag,
      isOperating,
      externalBoostPct,
      todBoostPct: avgTodBoostPct,
      effectiveTrainsPerDirection,
      isExpress,
      revenuePerCycleMillions: Number(lineRevenue.toFixed(4)),
      operatingCostPerCycleMillions: Number(lineOpCost.toFixed(4)),
    };

    if (!isOperating) continue;

    for (let i = 0; i < totalTrains; i++) {
      const phaseOffset = (i / totalTrains) * roundTripDuration;
      const totalElapsed = simTimeSeconds + phaseOffset;
      const tripCycle = Math.floor(totalElapsed / roundTripDuration);
      let t = totalElapsed % roundTripDuration;
      if (t < 0) t += roundTripDuration;

      let chosenHop = roundTripHops[0];
      let chosenHopIndex = 0;
      for (let hIdx = 0; hIdx < roundTripHops.length; hIdx++) {
        const hop = roundTripHops[hIdx];
        if (t <= hop.totalTimeSec) {
          chosenHop = hop;
          chosenHopIndex = hIdx;
          break;
        }
        t -= hop.totalTimeSec;
      }

      const isDwelling = t > chosenHop.travelTimeSec;
      const progress = isDwelling ? 1 : t / chosenHop.travelTimeSec;
      const segPoints = buildSmoothSegmentPoints(
        chosenHop.from,
        chosenHop.to,
        chosenHop.waypoints
      );
      const interpolated = interpolatePolyline(segPoints, progress);
      const pos = { lat: interpolated.lat, lng: interpolated.lng };
      const bearing = interpolated.bearing;

      const sid = chosenHop.to.id;
      const prevMin = stationVisitIntervals.get(sid) ?? 1;
      const cycleProgress = isDwelling ? 0.05 : Math.min(1, progress);
      stationVisitIntervals.set(sid, Math.min(prevMin, 1 - cycleProgress * 0.85));
      stationArrivalFactor.set(
        sid,
        Math.max(stationArrivalFactor.get(sid) ?? 0, headwaySec)
      );
      if (isDwelling || progress > 0.82) {
        const relief = trainCapacity * (isDwelling ? 0.5 : 0.25);
        stationArrivingCapacity.set(
          sid,
          (stationArrivingCapacity.get(sid) ?? 0) + relief
        );
      }

      // Physical per-vehicle passenger state: locked while traveling A -> B,
      // only updates when arriving/departing at a station (new hopKey).
      const trainId = `${line.id}-train-${i + 1}`;
      const hopKey = `${chosenHopIndex}:${tripCycle}`;
      const prevState = vehicleStates[trainId];
      const perVehicleAvg = totalTrains > 0 ? activeRiders / totalTrains : 0;
      const maxCrushCap = Math.round(trainCapacity * 1.2);
      const hopSeed = Math.sin((i + 1) * 1.7 + chosenHopIndex * 2.3 + tripCycle * 0.9);

      let passengersOnBoard: number;
      if (!prevState) {
        passengersOnBoard =
          activeRiders > 0
            ? Math.max(1, Math.min(maxCrushCap, Math.round(perVehicleAvg * (0.9 + 0.2 * hopSeed))))
            : 0;
      } else if (prevState.lastHopKey !== hopKey) {
        const isTerminus =
          !isCircular &&
          (chosenHopIndex === 0 || chosenHopIndex === forwardHops.length);
        const alightFrac = isTerminus ? 0.72 : 0.28 + 0.14 * Math.abs(hopSeed);
        const afterAlight = Math.max(0, Math.round(prevState.passengers * (1 - alightFrac)));
        const targetBoard = Math.max(
          4,
          Math.round(perVehicleAvg * (0.35 + 0.25 * Math.abs(hopSeed)))
        );
        passengersOnBoard =
          activeRiders > 0
            ? Math.max(1, Math.min(maxCrushCap, afterAlight + targetBoard))
            : 0;
      } else {
        passengersOnBoard = prevState.passengers;
      }

      nextVehicleStates[trainId] = {
        passengers: passengersOnBoard,
        lastHopKey: hopKey,
      };

      trains.push({
        id: trainId,
        lineId: line.id,
        lineCode: line.code,
        lineColor: line.color,
        mode: line.mode,
        direction: chosenHop.direction,
        terminusName: chosenHop.terminusName,
        nextStationName: chosenHop.to.name,
        elevation: chosenHop.elevation,
        isDwelling,
        isCompact: totalTrains > 12,
        wagons: line.wagons,
        busType: line.busType,
        intercityTier: line.intercityTier,
        passengersOnBoard,
        capacity: trainCapacity,
        lat: pos.lat,
        lng: pos.lng,
        bearing,
      });
    }
  }

  for (const st of stations) {
    const linesHere = stationLinesMap.get(st.id)?.length ?? 0;
    const modesHere = stationModesMap.get(st.id)?.size ?? 0;
    const isTerminal = st.kind === 'terminal';

    if (linesHere === 0) {
      stationQueues[st.id] = {
        stationId: st.id,
        waitingCount: 0,
        demandLevel: 'low',
        integratedModesCount: 0,
        isTerminal,
      };
      continue;
    }

    const servingLines = stationLinesMap.get(st.id) ?? [];
    const anyOperatingAtStation = servingLines.some(
      (l) => lineStats[l.id]?.isOperating
    );
    if (!anyOperatingAtStation) {
      stationQueues[st.id] = {
        stationId: st.id,
        waitingCount: 0,
        demandLevel: 'low',
        integratedModesCount: modesHere,
        isTerminal,
      };
      continue;
    }

    const imp =
      st.impact ?? estimateStationImpact(st.lat, st.lng, city, [], 'underground');
    const timeMult = getTimeDemandMultiplier(
      clock.dayIndex,
      clock.hour,
      city,
      st,
      clock.monthIndex
    );
    const poiExtra = computePoiDemandForStation(
      st.poiProfile,
      clock.dayIndex,
      clock.hour,
      clock.monthIndex
    );
    const paxPerMinute = ((imp.dailyPassengers * timeMult + poiExtra) * 0.14) / 60;
    const densityFactor = 0.75 + Math.min(2.2, imp.population5km / 160_000);
    const transferMult =
      1 + Math.max(0, linesHere - 1) * 0.45 + Math.max(0, modesHere - 1) * 0.4;
    const avgWaitMin = Math.max(
      1.8,
      Math.min(16, ((stationArrivalFactor.get(st.id) ?? 6) / 6) * 3.8)
    );
    const jitter = 0.86 + 0.28 * Math.sin(simTimeSeconds * 0.7 + st.lat * 100);

    const rawWaiting =
      paxPerMinute * avgWaitMin * densityFactor * transferMult * jitter;
    const prevBacklog = stationBacklog[st.id] ?? 0;
    const arrivingCap = stationArrivingCapacity.get(st.id) ?? 0;
    const boardingRelief = Math.min(
      (rawWaiting + prevBacklog) * 0.5,
      arrivingCap * 0.45
    );
    const waitingCount = Math.max(
      0,
      Math.round(rawWaiting + prevBacklog - boardingRelief)
    );

    const kind = st.kind ?? 'standard';
    const hasHeavyRail =
      stationModesMap.get(st.id)?.has('metro') ||
      stationModesMap.get(st.id)?.has('monorail');
    const thresholds =
      kind === 'bus_stop'
        ? { critical: 38, high: 24, medium: 12 }
        : kind === 'pier'
          ? { critical: 120, high: 75, medium: 35 }
          : kind === 'regional_station'
            ? { critical: 280, high: 160, medium: 75 }
            : kind === 'terminal'
              ? { critical: 420, high: 260, medium: 120 }
              : hasHeavyRail
                ? { critical: 220, high: 130, medium: 60 }
                : { critical: 95, high: 55, medium: 25 };

    // Carryover spillover: when serving lines are near/over capacity (>= 90%), unboarded riders accumulate;
    // when lines have spare capacity (< 85%), backlog drains gradually.
    const maxLineOcc = servingLines.reduce(
      (max, l) => Math.max(max, lineStats[l.id]?.occupancyPct ?? 0),
      0
    );
    let updatedBacklog = prevBacklog;
    if (maxLineOcc >= 90) {
      const overflowRate = Math.min(0.45, (maxLineOcc - 85) / 100);
      updatedBacklog = Math.min(
        Math.round(thresholds.critical * 1.4),
        Math.round(prevBacklog + rawWaiting * overflowRate)
      );
    } else if (prevBacklog > 0) {
      const drainAmount = Math.max(2, Math.round(prevBacklog * 0.28 + boardingRelief * 0.25));
      updatedBacklog = Math.max(0, prevBacklog - drainAmount);
    }
    if (updatedBacklog > 0) {
      nextStationBacklog[st.id] = updatedBacklog;
    }

    const isOvercrowdedTerminal =
      isTerminal && maxLineOcc >= 105 && waitingCount >= 180;

    const demandLevel: StationLiveQueue['demandLevel'] =
      waitingCount >= thresholds.critical || isOvercrowdedTerminal
        ? 'critical'
        : waitingCount >= thresholds.high
          ? 'high'
          : waitingCount >= thresholds.medium
            ? 'medium'
            : 'low';

    stationQueues[st.id] = {
      stationId: st.id,
      waitingCount,
      demandLevel,
      integratedModesCount: modesHere,
      isTerminal,
    };
  }

  const avgSpeedKmh = activeLineCount > 0 ? Math.round(speedSum / activeLineCount) : 0;
  const avgHeadwayMinutes =
    activeLineCount > 0 ? Number((headwaySum / activeLineCount).toFixed(1)) : 0;
  const avgOccupancyPct = activeLineCount > 0 ? Math.round(occSum / activeLineCount) : 0;

  // Popular Satisfaction Index (0-100%): 0% when no lines are operating yet
  let satisfactionPct = 0;
  if (activeLineCount > 0) {
    let satisfactionScore = 58 + Math.min(18, activeLineCount * 4);
    if (avgOccupancyPct > 85) {
      satisfactionScore -= (avgOccupancyPct - 85) * 0.65;
    }
    if (avgHeadwayMinutes <= 6) satisfactionScore += 8;
    else if (avgHeadwayMinutes > 14) {
      satisfactionScore -= Math.min(18, (avgHeadwayMinutes - 14) * 1.5);
    }
    const refFare =
      tariffConfig.pricingMode === 'unified'
        ? tariffConfig.unifiedFareBrl
        : tariffConfig.faresByModeBrl.metro;
    if (refFare <= 5.5) satisfactionScore += 4;
    else satisfactionScore -= Math.min(15, (refFare - 5.5) * 2.5);
    if (tariffConfig.integrationEnabled) satisfactionScore += 5;
    if (activeEvent?.severity === 'crisis') satisfactionScore -= 6;
    satisfactionPct = Math.max(15, Math.min(100, Math.round(satisfactionScore)));
  }

  // Municipal subsidy proportional to ticket revenue (10%–20%) when satisfaction >= 68%
  const subsidyPerCycleMillions =
    activeLineCount > 0 && satisfactionPct >= 68
      ? Number(
          (totalTicketRevenuePerCycle * ((satisfactionPct - 60) / 200)).toFixed(4)
        )
      : 0;

  if (activeEvent?.id === 'track_works' && activeLineCount > 0) {
    totalMaintenancePerCycle += 0.005;
  }

  // Economy calculation per simulation cycle
  const revenuePerCycleMillions = Number(
    (
      totalTicketRevenuePerCycle +
      (tariffConfig.integrationEnabled ? totalTerminalIntegrationBonus : 0)
    ).toFixed(4)
  );
  const operatingCostPerCycleMillions = Number(totalOperatingCostPerCycle.toFixed(4));
  const maintenancePerCycleMillions = Number(totalMaintenancePerCycle.toFixed(4));
  const netPerCycleMillions = Number(
    (
      revenuePerCycleMillions +
      subsidyPerCycleMillions -
      operatingCostPerCycleMillions -
      maintenancePerCycleMillions
    ).toFixed(4)
  );

  const connectedStations = stations.filter((s) => (stationLinesMap.get(s.id)?.length ?? 0) > 0);
  const integratedStations = connectedStations.filter(
    (s) => (stationLinesMap.get(s.id)?.length ?? 0) >= 2 || s.kind === 'terminal'
  );
  const multimodalIntegrationPct =
    connectedStations.length > 0
      ? Math.round((integratedStations.length / connectedStations.length) * 100)
      : 0;

  return {
    clock,
    trains,
    lineStats,
    stationQueues,
    nextStationBacklog,
    nextVehicleStates,
    economy: {
      revenuePerCycleMillions,
      subsidyPerCycleMillions,
      operatingCostPerCycleMillions,
      maintenancePerCycleMillions,
      netPerCycleMillions,
      totalDailyRiders,
      revenueByModeMillions,
      operatingCostByModeMillions,
    },
    networkMetrics: {
      totalActiveRiders,
      totalDailyRiders,
      activeRidersByMode,
      dailyRidersByMode,
      avgSpeedKmh,
      avgHeadwayMinutes,
      avgOccupancyPct,
      multimodalIntegrationPct,
      satisfactionPct,
    },
  };
}
