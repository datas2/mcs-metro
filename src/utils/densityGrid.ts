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

export const HEX_EDGE_KM = 0.5; // 500m hexagon side length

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
 * Generates a 500m-edge hexagonal grid covering the city urban core (~11 km)
 * plus surrounding areas around distant/regional stations, with dynamic density
 * reflecting city poles, TOD growth from transit lines, and external rail spillover.
 */
export function computeHexDensityGrid(params: {
  city: CityPreset;
  stations: Station[];
  lines: TransitLine[];
  simMonthsElapsed?: number;
}): HexDensityCell[] {
  const { city, stations, lines, simMonthsElapsed = 0 } = params;
  const centerLat = city.center[0];
  const centerLng = city.center[1];
  const cosLat = Math.cos((centerLat * Math.PI) / 180) || 1;
  const kmPerDegLat = 111.32;
  const kmPerDegLng = 111.32 * cosLat;

  const r = HEX_EDGE_KM; // 0.5 km edge = circumradius
  const horizStepKm = Math.sqrt(3) * r;
  const vertStepKm = 1.5 * r;

  const urbanRadiusKm = 10.5;
  const distantStations = stations.filter(
    (s) => haversineDistanceKm({ lat: centerLat, lng: centerLng }, s) > urbanRadiusKm - 1.5
  );

  // Bounding scan covering urban core and distant stations (clamped to avoid huge grids)
  let maxKm = urbanRadiusKm;
  for (const st of distantStations) {
    const d = haversineDistanceKm({ lat: centerLat, lng: centerLng }, st);
    if (d <= 36) {
      maxKm = Math.max(maxKm, d + 3.0);
    }
  }

  const maxRows = Math.ceil(maxKm / vertStepKm);
  const maxCols = Math.ceil(maxKm / horizStepKm);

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

  for (let row = -maxRows; row <= maxRows; row++) {
    const yKm = row * vertStepKm;
    const xOffsetKm = (Math.abs(row) % 2) * (horizStepKm / 2);

    for (let col = -maxCols; col <= maxCols; col++) {
      const xKm = col * horizStepKm + xOffsetKm;
      const distCenterKm = Math.hypot(xKm, yKm);

      const cellLat = centerLat + yKm / kmPerDegLat;
      const cellLng = centerLng + xKm / kmPerDegLng;

      const nearDistantStation =
        distCenterKm > urbanRadiusKm &&
        distantStations.some(
          (st) => haversineDistanceKm({ lat: cellLat, lng: cellLng }, st) <= 2.6
        );

      if (distCenterKm > urbanRadiusKm && !nearDistantStation) continue;

      // 1. Base urban radial falloff + pole attraction
      const radialFactor = Math.exp(-Math.pow(distCenterKm / 6.2, 2)) * 0.55;
      let poleScore = 0;
      for (const pole of city.poles) {
        const dKm = haversineDistanceKm({ lat: cellLat, lng: cellLng }, pole);
        if (dKm > 5.5) continue;
        const w = (pole.dailyTripsGenerated / maxPoleTrips) * Math.exp(-Math.pow(dKm / 2.2, 2));
        poleScore += w * 0.55;
      }

      // 2. Dynamic TOD densification from connected transit lines & external HSR hubs
      let todScore = 0;
      let extScore = 0;
      for (const item of stationNodeData) {
        if (item.connectedCount === 0) continue;
        const dKm = haversineDistanceKm({ lat: cellLat, lng: cellLng }, item.station);
        if (dKm > 2.6) continue;
        const decay = Math.exp(-Math.pow(dKm / 1.15, 2));
        todScore += item.todBoost * decay * 0.72;
        if (item.extWeight > 0) {
          extScore += item.extWeight * Math.exp(-Math.pow(dKm / 1.6, 2)) * 0.6;
        }
      }

      const rawIntensity = Math.min(
        1,
        Math.max(0.04, radialFactor + Math.min(0.65, poleScore) + Math.min(0.55, todScore) + Math.min(0.35, extScore))
      );

      const todBoostPct = Math.round(todScore * 100);
      const externalBoostPct = Math.round(extScore * 100);
      const densityPerKm2 = Math.round(
        baselinePopDensity * (0.28 + rawIntensity * 2.4)
      );

      // Build 6 vertices of pointy-top regular hexagon (500m edge)
      const vertices: Array<[number, number]> = [];
      for (let i = 0; i < 6; i++) {
        const angleRad = ((60 * i - 30) * Math.PI) / 180;
        const vxKm = r * Math.cos(angleRad);
        const vyKm = r * Math.sin(angleRad);
        vertices.push([
          cellLat + vyKm / kmPerDegLat,
          cellLng + vxKm / kmPerDegLng,
        ]);
      }

      cells.push({
        id: `hex-${row}-${col}`,
        centerLat: cellLat,
        centerLng: cellLng,
        vertices,
        densityPerKm2,
        normalized: rawIntensity,
        todBoostPct,
        externalBoostPct,
        color: getDensityColor(rawIntensity),
        fillOpacity: 0.18 + rawIntensity * 0.28,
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
