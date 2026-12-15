import {
  ELEVATION_SPECS,
  INTERCITY_TIER_SPECS,
  LINE_MODE_SPECS,
  type LineMode,
  type Station,
  type TariffConfig,
  type TransitLine,
} from '../../shared/types';
import { haversineDistanceKm } from './geo';

export interface RouteLeg {
  lineId: string;
  lineCode: string;
  lineName: string;
  lineColor: string;
  mode: LineMode;
  fromStation: Station;
  toStation: Station;
  stopsCount: number;
  distanceKm: number;
  travelMinutes: number;
}

export interface SimulatedRouteResult {
  reachable: boolean;
  legs: RouteLeg[];
  stationPathIds: string[];
  totalMinutes: number;
  carMinutes: number;
  totalDistanceKm: number;
  transfersCount: number;
  totalFareBrl: number;
}

interface GraphEdge {
  toId: string;
  line: TransitLine;
  distanceKm: number;
  minutes: number;
}

function getEdgeSpeedKmh(line: TransitLine, elevation: TransitLine['segments'][number]['elevation']): number {
  if (line.mode === 'intercity') {
    return INTERCITY_TIER_SPECS[line.intercityTier ?? 'high'].speedKmh;
  }
  if (line.mode === 'monorail') return 75;
  if (line.mode === 'brt') return 60;
  if (line.mode === 'trolleybus') return 38;
  return ELEVATION_SPECS[elevation].maxSpeedKmh;
}

function getLineLegFare(
  line: TransitLine,
  distanceKm: number,
  tariff: TariffConfig
): number {
  if (line.mode === 'intercity') {
    const tier = line.intercityTier ?? 'high';
    const spec = INTERCITY_TIER_SPECS[tier];
    const rule = tariff.intercityFares?.[tier] ?? {
      baseBrl: spec.defaultBaseFareBrl,
      perKmBrl: spec.defaultPerKmBrl,
    };
    return rule.baseBrl + distanceKm * rule.perKmBrl;
  }
  return tariff.pricingMode === 'unified'
    ? tariff.unifiedFareBrl
    : tariff.faresByModeBrl[line.mode];
}

/**
 * Finds the fastest transit route between two stations using Dijkstra,
 * respecting unidirectional bus lines and computing transfers + integrated fare.
 */
export function findBestTransitRoute(
  fromStationId: string,
  toStationId: string,
  stations: Station[],
  lines: TransitLine[],
  tariff: TariffConfig
): SimulatedRouteResult {
  const stationsById = new Map<string, Station>();
  for (const s of stations) stationsById.set(s.id, s);

  const origin = stationsById.get(fromStationId);
  const dest = stationsById.get(toStationId);
  if (!origin || !dest || fromStationId === toStationId) {
    return {
      reachable: false,
      legs: [],
      stationPathIds: [],
      totalMinutes: 0,
      carMinutes: 0,
      totalDistanceKm: 0,
      transfersCount: 0,
      totalFareBrl: 0,
    };
  }

  // Build directed graph (unidirectional for bus, bidirectional for all other modes)
  const adj = new Map<string, GraphEdge[]>();
  const pushEdge = (fromId: string, edge: GraphEdge) => {
    const list = adj.get(fromId) ?? [];
    list.push(edge);
    adj.set(fromId, list);
  };

  for (const line of lines) {
    for (const seg of line.segments) {
      const speedKmh = getEdgeSpeedKmh(line, seg.elevation);
      const minutes = (seg.distanceKm / speedKmh) * 60 + 0.6;
      pushEdge(seg.fromStationId, {
        toId: seg.toStationId,
        line,
        distanceKm: seg.distanceKm,
        minutes,
      });
      if (line.mode !== 'bus' && !line.isUnidirectional) {
        pushEdge(seg.toStationId, {
          toId: seg.fromStationId,
          line,
          distanceKm: seg.distanceKm,
          minutes,
        });
      }
    }
  }

  // State key: `${stationId}::${lineId}` to penalize transfers realistically (+4.5 min)
  const dist = new Map<string, number>();
  const prev = new Map<
    string,
    { prevKey: string | null; stationId: string; edge: GraphEdge | null }
  >();
  const queue: Array<{ key: string; stationId: string; lineId: string | null; cost: number }> = [];

  const startKey = `${fromStationId}::__start__`;
  dist.set(startKey, 0);
  prev.set(startKey, { prevKey: null, stationId: fromStationId, edge: null });
  queue.push({ key: startKey, stationId: fromStationId, lineId: null, cost: 0 });

  let bestEndKey: string | null = null;
  let bestEndCost = Infinity;

  while (queue.length > 0) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift()!;
    if (cur.cost > (dist.get(cur.key) ?? Infinity)) continue;

    if (cur.stationId === toStationId) {
      if (cur.cost < bestEndCost) {
        bestEndCost = cur.cost;
        bestEndKey = cur.key;
      }
      continue;
    }

    for (const edge of adj.get(cur.stationId) ?? []) {
      const isTransfer = cur.lineId !== null && cur.lineId !== edge.line.id;
      const transferPenalty = isTransfer ? 4.5 : cur.lineId === null ? 2.0 : 0;
      const nextCost = cur.cost + edge.minutes + transferPenalty;
      const nextKey = `${edge.toId}::${edge.line.id}`;
      if (nextCost < (dist.get(nextKey) ?? Infinity)) {
        dist.set(nextKey, nextCost);
        prev.set(nextKey, { prevKey: cur.key, stationId: edge.toId, edge });
        queue.push({
          key: nextKey,
          stationId: edge.toId,
          lineId: edge.line.id,
          cost: nextCost,
        });
      }
    }
  }

  const directKm = haversineDistanceKm(origin, dest);
  const carMinutes = Math.max(4, Math.round((directKm / 26) * 60 + 5));

  if (!bestEndKey) {
    return {
      reachable: false,
      legs: [],
      stationPathIds: [],
      totalMinutes: 0,
      carMinutes,
      totalDistanceKm: 0,
      transfersCount: 0,
      totalFareBrl: 0,
    };
  }

  // Reconstruct edges
  const edges: Array<{ fromId: string; toId: string; edge: GraphEdge }> = [];
  let traceKey: string | null = bestEndKey;
  while (traceKey) {
    const node = prev.get(traceKey);
    if (!node || !node.prevKey || !node.edge) break;
    const prevNode = prev.get(node.prevKey);
    if (prevNode) {
      edges.unshift({
        fromId: prevNode.stationId,
        toId: node.stationId,
        edge: node.edge,
      });
    }
    traceKey = node.prevKey;
  }

  // Group consecutive edges on the same line into RouteLegs
  const legs: RouteLeg[] = [];
  const stationPathIds: string[] = [fromStationId];
  let totalDistanceKm = 0;

  for (const item of edges) {
    stationPathIds.push(item.toId);
    totalDistanceKm += item.edge.distanceKm;
    const lastLeg = legs[legs.length - 1];
    const toSt = stationsById.get(item.toId)!;
    const fromSt = stationsById.get(item.fromId)!;

    if (lastLeg && lastLeg.lineId === item.edge.line.id) {
      lastLeg.toStation = toSt;
      lastLeg.stopsCount += 1;
      lastLeg.distanceKm += item.edge.distanceKm;
      lastLeg.travelMinutes += item.edge.minutes;
    } else {
      legs.push({
        lineId: item.edge.line.id,
        lineCode: item.edge.line.code,
        lineName: item.edge.line.name,
        lineColor: item.edge.line.color,
        mode: item.edge.line.mode,
        fromStation: fromSt,
        toStation: toSt,
        stopsCount: 1,
        distanceKm: item.edge.distanceKm,
        travelMinutes: item.edge.minutes + (legs.length === 0 ? 2.0 : 4.5),
      });
    }
  }

  const transfersCount = Math.max(0, legs.length - 1);

  // Calculate integrated fare using TariffConfig
  let totalFareBrl = 0;
  let freeRemaining = tariff.integrationEnabled
    ? tariff.maxFreeIntegrations === 0
      ? 99
      : tariff.maxFreeIntegrations
    : 0;
  let elapsedIntMin = 0;

  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i];
    const legFare = getLineLegFare(
      lines.find((l) => l.id === leg.lineId)!,
      leg.distanceKm,
      tariff
    );
    if (i === 0) {
      totalFareBrl += legFare;
    } else {
      const canIntegrate =
        tariff.integrationEnabled &&
        freeRemaining > 0 &&
        elapsedIntMin <= tariff.integrationWindowMinutes &&
        (leg.mode !== 'intercity' || tariff.intercityUrbanIntegration);

      if (canIntegrate) {
        freeRemaining -= 1;
        // If upgrading to a more expensive mode, pay difference; otherwise free!
        const firstFare = getLineLegFare(
          lines.find((l) => l.id === legs[0].lineId)!,
          legs[0].distanceKm,
          tariff
        );
        if (legFare > firstFare) {
          totalFareBrl += legFare - firstFare;
        }
      } else {
        totalFareBrl += legFare;
      }
    }
    elapsedIntMin += leg.travelMinutes;
  }

  // Silence unused import warning if any
  void LINE_MODE_SPECS;

  return {
    reachable: true,
    legs,
    stationPathIds,
    totalMinutes: Math.max(2, Math.round(bestEndCost)),
    carMinutes,
    totalDistanceKm: Number(totalDistanceKm.toFixed(2)),
    transfersCount,
    totalFareBrl: Number(totalFareBrl.toFixed(2)),
  };
}
