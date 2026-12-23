import type { CityPreset, IntercitySpeedTier, Station, TransitLine } from '../../shared/types';
import { haversineDistanceKm } from './geo';
import type { Language } from './i18n';

export interface HexDensityCell {
  id: string;
  centerLat: number;
  centerLng: number;
  vertices: Array<[number, number]>;
  densityPerKm2: number;
  normalized: number; // 0..1
  todBoostPct: number;
  externalBoostPct: number;
  color: string;
  fillOpacity: number;
}

export const HEX_EDGE_KM = 0.5; // 500m hexagon side length (urban zoom)
export const MAX_DENSITY_RADIUS_KM = 100; // 100 km regional radius from city center

export function getAdaptiveHexEdgeKm(zoom: number): number {
  if (zoom >= 12) return 0.5;
  if (zoom === 11) return 1.1;
  if (zoom === 10) return 2.2;
  return 4.2;
}

const INTERCITY_TIER_DENSITY_WEIGHT: Record<IntercitySpeedTier, number> = {
  medium: 0.18,
  high: 0.3,
  ultra: 0.45,
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Maps normalized density (0..1) smoothly through:
 * Low: Green (#22c55e) -> Medium: Blue (#2563eb) -> High: Light Red (#f87171) -> Very High: Dark Red (#7f1d1d)
 */
export function getDensityColor(normalized: number): string {
  const v = Math.max(0, Math.min(1, normalized));
  const stops: Array<{ pos: number; rgb: [number, number, number] }> = [
    { pos: 0.0, rgb: [34, 197, 94] },   // #22c55e (Green)
    { pos: 0.32, rgb: [37, 99, 235] },  // #2563eb (Blue)
    { pos: 0.66, rgb: [248, 113, 113] }, // #f87171 (Light Red)
    { pos: 1.0, rgb: [127, 29, 29] },   // #7f1d1d (Dark Red)
  ];

  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (v <= b.pos) {
      const localT = (v - a.pos) / Math.max(1e-6, b.pos - a.pos);
      return rgbToHex(
        lerp(a.rgb[0], b.rgb[0], localT),
        lerp(a.rgb[1], b.rgb[1], localT),
        lerp(a.rgb[2], b.rgb[2], localT)
      );
    }
  }
  return '#7f1d1d';
}

/**
 * Computes TOD (Transit-Oriented Development) multiplier for a station based on
 * connected lines/modes and elapsed simulated months.
 */
export function computeStationTodMultiplier(
  stationId: string,
  lines: TransitLine[],
  simMonthsElapsed = 0
): number {
  const connectedLines = lines.filter(
    (l) => l.segments.length > 0 && l.stationIds.includes(stationId)
  );
  if (connectedLines.length === 0) return 1.0;

  let modeWeight = 0;
  const seenModes = new Set<string>();
  for (const l of connectedLines) {
    seenModes.add(l.mode);
    if (l.mode === 'metro' || l.mode === 'intercity') modeWeight += 0.11;
    else if (l.mode === 'monorail' || l.mode === 'brt' || l.mode === 'vlt') modeWeight += 0.08;
    else modeWeight += 0.045;
  }

  const diversityBonus = Math.max(0, seenModes.size - 1) * 0.06;
  const immediateBoost = Math.min(0.45, modeWeight + diversityBonus);
  // Gradual urban densification over simulated months (up to +25% extra after ~10 months)
  const maturityBoost = Math.min(0.25, simMonthsElapsed * 0.025 * Math.min(1.6, 0.7 + connectedLines.length * 0.25));

  return Number((1 + immediateBoost + maturityBoost).toFixed(3));
}

/**
 * Generates a hexagonal grid covering up to 100 km from the city center
 * (500m edge when zoomed in, scaling adaptively when zoomed out to maintain 60fps),
 * reflecting city poles, TOD growth from transit lines, and external rail spillover.
 */
export function computeHexDensityGrid(params: {
  city: CityPreset;
  stations: Station[];
  lines: TransitLine[];
  simMonthsElapsed?: number;
  edgeKm?: number;
  maxRadiusKm?: number;
  bounds?: { south: number; north: number; west: number; east: number };
}): HexDensityCell[] {
  const {
    city,
    stations,
    lines,
    simMonthsElapsed = 0,
    edgeKm = HEX_EDGE_KM,
    maxRadiusKm = MAX_DENSITY_RADIUS_KM,
    bounds,
  } = params;
  const centerLat = city.center[0];
  const centerLng = city.center[1];
  const cosLat = Math.cos((centerLat * Math.PI) / 180) || 1;
  const kmPerDegLat = 111.32;
  const kmPerDegLng = 111.32 * cosLat;

  const r = Math.max(0.4, edgeKm);
  const horizStepKm = Math.sqrt(3) * r;
  const vertStepKm = 1.5 * r;

  // Without explicit bounds (e.g. initial load / unit tests), scan urban core (10.5km) at 500m
  // or full maxRadiusKm if edgeKm is coarse (>= 2km).
  const defaultScanKm = edgeKm >= 2 ? maxRadiusKm : 10.5;

  let minRow = -Math.ceil(defaultScanKm / vertStepKm);
  let maxRow = Math.ceil(defaultScanKm / vertStepKm);
  let minCol = -Math.ceil(defaultScanKm / horizStepKm);
  let maxCol = Math.ceil(defaultScanKm / horizStepKm);

  if (bounds) {
    const minYKm = (bounds.south - centerLat) * kmPerDegLat - vertStepKm * 2;
    const maxYKm = (bounds.north - centerLat) * kmPerDegLat + vertStepKm * 2;
    const minXKm = (bounds.west - centerLng) * kmPerDegLng - horizStepKm * 2;
    const maxXKm = (bounds.east - centerLng) * kmPerDegLng + horizStepKm * 2;
    const maxR = Math.ceil(maxRadiusKm / vertStepKm);
    const maxC = Math.ceil(maxRadiusKm / horizStepKm);
    minRow = Math.max(-maxR, Math.floor(minYKm / vertStepKm));
    maxRow = Math.min(maxR, Math.ceil(maxYKm / vertStepKm));
    minCol = Math.max(-maxC, Math.floor(minXKm / horizStepKm));
    maxCol = Math.min(maxC, Math.ceil(maxXKm / horizStepKm));
  }

  // Cap grid density cleanly if viewport spans very wide area with small edge
  const estCells = Math.max(1, (maxRow - minRow + 1) * (maxCol - minCol + 1));
  const rowColStride = estCells > 1100 ? Math.ceil(Math.sqrt(estCells / 900)) : 1;
  const effectiveEdge = r * rowColStride;
  const effHorizStepKm = Math.sqrt(3) * effectiveEdge;
  const effVertStepKm = 1.5 * effectiveEdge;
  if (rowColStride > 1) {
    const ratio = r / effectiveEdge;
    minRow = Math.floor(minRow * ratio);
    maxRow = Math.ceil(maxRow * ratio);
    minCol = Math.floor(minCol * ratio);
    maxCol = Math.ceil(maxCol * ratio);
  }

  // Precompute station TOD & active line counts
  const activeLines = lines.filter((l) => l.segments.length > 0);
  const stationNodeData = stations.map((st) => {
    const serving = activeLines.filter((l) => l.stationIds.includes(st.id));
    const todMult = computeStationTodMultiplier(st.id, activeLines, simMonthsElapsed);
    const intercityLine = serving.find((l) => l.mode === 'intercity');
    const extWeight = intercityLine
      ? INTERCITY_TIER_DENSITY_WEIGHT[intercityLine.intercityTier ?? 'high']
      : 0;
    return {
      station: st,
      connectedCount: serving.length,
      todBoost: Math.max(0, todMult - 1),
      extWeight,
    };
  });

  const maxPoleTrips = Math.max(1, ...city.poles.map((p) => p.dailyTripsGenerated));
  const cityPop = city.populationCount ?? 1_000_000;
  const baselinePopDensity = Math.max(1200, Math.min(18000, cityPop / 160));

  const cells: HexDensityCell[] = [];

  for (let row = minRow; row <= maxRow; row++) {
    const yKm = row * effVertStepKm;
    const xOffsetKm = (Math.abs(row) % 2) * (effHorizStepKm / 2);

    for (let col = minCol; col <= maxCol; col++) {
      const xKm = col * effHorizStepKm + xOffsetKm;
      const distCenterKm = Math.hypot(xKm, yKm);
      if (distCenterKm > maxRadiusKm) continue;

      const cellLat = centerLat + yKm / kmPerDegLat;
      const cellLng = centerLng + xKm / kmPerDegLng;

      // 1. Base urban radial falloff + soft suburban/regional corridor tail out to 100km
      const coreFalloff = Math.exp(-Math.pow(distCenterKm / 6.8, 2)) * 0.55;
      const regionalTail =
        distCenterKm <= 28
          ? Math.exp(-Math.pow(distCenterKm / 24, 2)) * 0.12
          : Math.exp(-Math.pow(distCenterKm / 75, 2)) * 0.05;
      let poleScore = 0;
      for (const pole of city.poles) {
        const dKm = haversineDistanceKm({ lat: cellLat, lng: cellLng }, pole);
        if (dKm > 6.5) continue;
        const w = (pole.dailyTripsGenerated / maxPoleTrips) * Math.exp(-Math.pow(dKm / 2.2, 2));
        poleScore += w * 0.55;
      }

      // 2. Dynamic TOD densification from connected transit lines & external HSR hubs
      let todScore = 0;
      let extScore = 0;
      for (const item of stationNodeData) {
        if (item.connectedCount === 0) continue;
        const dKm = haversineDistanceKm({ lat: cellLat, lng: cellLng }, item.station);
        if (dKm > Math.max(3.0, effectiveEdge * 1.6)) continue;
        const decay = Math.exp(-Math.pow(dKm / Math.max(1.25, effectiveEdge * 0.8), 2));
        todScore += item.todBoost * decay * 0.72;
        if (item.extWeight > 0) {
          extScore +=
            item.extWeight *
            Math.exp(-Math.pow(dKm / Math.max(1.8, effectiveEdge * 1.1), 2)) *
            0.6;
        }
      }

      const rawIntensity = Math.min(
        1,
        Math.max(
          0.03,
          coreFalloff +
            regionalTail +
            Math.min(0.65, poleScore) +
            Math.min(0.55, todScore) +
            Math.min(0.35, extScore)
        )
      );

      const todBoostPct = Math.round(todScore * 100);
      const externalBoostPct = Math.round(extScore * 100);
      const densityPerKm2 = Math.round(
        baselinePopDensity * (0.14 + rawIntensity * 2.5)
      );

      // Build 6 vertices of pointy-top regular hexagon
      const vertices: Array<[number, number]> = [];
      for (let i = 0; i < 6; i++) {
        const angleRad = ((60 * i - 30) * Math.PI) / 180;
        const vxKm = effectiveEdge * Math.cos(angleRad);
        const vyKm = effectiveEdge * Math.sin(angleRad);
        vertices.push([
          cellLat + vyKm / kmPerDegLat,
          cellLng + vxKm / kmPerDegLng,
        ]);
      }

      cells.push({
        id: `hex-${row}-${col}-${effectiveEdge}`,
        centerLat: cellLat,
        centerLng: cellLng,
        vertices,
        densityPerKm2,
        normalized: rawIntensity,
        todBoostPct,
        externalBoostPct,
        color: getDensityColor(rawIntensity),
        fillOpacity: 0.16 + rawIntensity * 0.28,
      });
    }
  }

  return cells;
}

export function formatDensityLegendLabel(lang: Language): {
  title: string;
  low: string;
  med: string;
  high: string;
  veryHigh: string;
} {
  if (lang === 'en') {
    return {
      title: 'Demographic Density (500m Hex)',
      low: 'Low',
      med: 'Medium',
      high: 'High',
      veryHigh: 'Very High',
    };
  }
  return {
    title: 'Concentração Demográfica (Hex 500m)',
    low: 'Baixa',
    med: 'Média',
    high: 'Alta',
    veryHigh: 'Muito Alta',
  };
}
