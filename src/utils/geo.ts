import {
  ELEVATION_SPECS,
  INTERCITY_TIER_SPECS,
  LINE_MODE_SPECS,
  type IntercitySpeedTier,
  type LineMode,
  type TrackElevation,
} from '../../shared/types';

const EARTH_RADIUS_KM = 6371;

export function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function calculateSegmentCostMillions(
  distanceKm: number,
  elevation: TrackElevation,
  mode: LineMode,
  complexityFactor = 1.0,
  intercityTier?: IntercitySpeedTier
): number {
  const basePerKm = ELEVATION_SPECS[elevation].costPerKmMillions;
  const modeMultiplier =
    mode === 'intercity'
      ? LINE_MODE_SPECS[mode].costMultiplier *
        INTERCITY_TIER_SPECS[intercityTier ?? 'high'].costMultiplier
      : LINE_MODE_SPECS[mode].costMultiplier;
  const fixedStationTieIn =
    elevation === 'underground'
      ? 20
      : mode === 'bus'
        ? 0.05
        : mode === 'trolleybus'
          ? 0.4
          : mode === 'ferry'
            ? 0.3
            : mode === 'brt'
              ? 2.5
              : mode === 'cable_car'
                ? 2.0
                : mode === 'intercity'
                  ? 12
                  : 5;
  return Number(
    ((distanceKm * basePerKm * modeMultiplier + fixedStationTieIn) * complexityFactor).toFixed(2)
  );
}

export function interpolateLatLng(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
  t: number
): { lat: number; lng: number } {
  const clamped = Math.max(0, Math.min(1, t));
  return {
    lat: from.lat + (to.lat - from.lat) * clamped,
    lng: from.lng + (to.lng - from.lng) * clamped,
  };
}

export function buildSegmentPoints(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
  waypoints?: Array<[number, number]>
): Array<{ lat: number; lng: number }> {
  if (!waypoints || waypoints.length === 0) return [from, to];
  return [from, ...waypoints.map(([lat, lng]) => ({ lat, lng })), to];
}

/**
 * Smooths sharp interior corners (for manual or octilinear curves with 1..8 waypoints)
 * using isotropic quadratic Bézier fillets. Dense OSM routes (>8 waypoints) pass through verbatim.
 */
export function buildSmoothSegmentPoints(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
  waypoints?: Array<[number, number]>
): Array<{ lat: number; lng: number }> {
  const raw = buildSegmentPoints(from, to, waypoints);
  if (raw.length < 3 || raw.length > 10) return raw;

  const cosLat = Math.cos(toRad((from.lat + to.lat) / 2)) || 1;
  const out: Array<{ lat: number; lng: number }> = [raw[0]];

  for (let i = 1; i < raw.length - 1; i++) {
    const prev = raw[i - 1];
    const curr = raw[i];
    const next = raw[i + 1];

    const v1x = (prev.lng - curr.lng) * cosLat;
    const v1y = prev.lat - curr.lat;
    const v2x = (next.lng - curr.lng) * cosLat;
    const v2y = next.lat - curr.lat;
    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);

    if (l1 < 1e-6 || l2 < 1e-6) {
      out.push(curr);
      continue;
    }

    const fillet = Math.min(l1, l2) * 0.35;
    const p0x = (curr.lng * cosLat) + (v1x / l1) * fillet;
    const p0y = curr.lat + (v1y / l1) * fillet;
    const cx = curr.lng * cosLat;
    const cy = curr.lat;
    const p2x = (curr.lng * cosLat) + (v2x / l2) * fillet;
    const p2y = curr.lat + (v2y / l2) * fillet;

    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const mt = 1 - t;
      const x = mt * mt * p0x + 2 * mt * t * cx + t * t * p2x;
      const y = mt * mt * p0y + 2 * mt * t * cy + t * t * p2y;
      out.push({ lat: y, lng: x / cosLat });
    }
  }

  out.push(raw[raw.length - 1]);
  return out;
}

export function polylineDistanceKm(
  points: Array<{ lat: number; lng: number }>
): number {
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    total += haversineDistanceKm(points[i], points[i + 1]);
  }
  return total;
}

export function interpolatePolyline(
  points: Array<{ lat: number; lng: number }>,
  t: number
): { lat: number; lng: number; bearing: number } {
  if (points.length === 0) return { lat: 0, lng: 0, bearing: 0 };
  if (points.length === 1) return { ...points[0], bearing: 0 };
  if (points.length === 2) {
    const pos = interpolateLatLng(points[0], points[1], t);
    return { ...pos, bearing: bearingDegrees(points[0], points[1]) };
  }

  const clamped = Math.max(0, Math.min(1, t));
  const segLengths: number[] = [];
  let totalLen = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const len = Math.max(0.0001, haversineDistanceKm(points[i], points[i + 1]));
    segLengths.push(len);
    totalLen += len;
  }

  let targetDist = clamped * totalLen;
  for (let i = 0; i < segLengths.length; i++) {
    if (targetDist <= segLengths[i] || i === segLengths.length - 1) {
      const localT = segLengths[i] > 0 ? targetDist / segLengths[i] : 0;
      const pos = interpolateLatLng(points[i], points[i + 1], localT);
      return { ...pos, bearing: bearingDegrees(points[i], points[i + 1]) };
    }
    targetDist -= segLengths[i];
  }

  const lastIdx = points.length - 1;
  return {
    ...points[lastIdx],
    bearing: bearingDegrees(points[lastIdx - 1], points[lastIdx]),
  };
}

export function bearingDegrees(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number }
): number {
  const lat1 = toRad(from.lat);
  const lat2 = toRad(to.lat);
  const dLng = toRad(to.lng - from.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function projectPointOntoPolyline(
  target: { lat: number; lng: number },
  points: Array<{ lat: number; lng: number }>
): {
  lat: number;
  lng: number;
  distanceKm: number;
  subSegmentIndex: number;
} | null {
  if (points.length < 2) return null;
  const cosLat = Math.cos(toRad(target.lat)) || 1;
  let bestDistKm = Infinity;
  let bestLat = target.lat;
  let bestLng = target.lng;
  let bestIdx = 0;

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const ax = a.lng * cosLat;
    const ay = a.lat;
    const bx = b.lng * cosLat;
    const by = b.lat;
    const px = target.lng * cosLat;
    const py = target.lat;

    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    const t =
      lenSq > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq)) : 0;

    const projLat = a.lat + (b.lat - a.lat) * t;
    const projLng = a.lng + (b.lng - a.lng) * t;
    const dKm = haversineDistanceKm(target, { lat: projLat, lng: projLng });
    if (dKm < bestDistKm) {
      bestDistKm = dKm;
      bestLat = projLat;
      bestLng = projLng;
      bestIdx = i;
    }
  }

  return {
    lat: bestLat,
    lng: bestLng,
    distanceKm: bestDistKm,
    subSegmentIndex: bestIdx,
  };
}

export function formatCurrencyMillions(millions: number): string {
  if (Math.abs(millions) >= 1000) {
    return `R$ ${(millions / 1000).toFixed(2).replace('.', ',')} bi`;
  }
  if (Math.abs(millions) > 0 && Math.abs(millions) < 1) {
    return `R$ ${Math.round(millions * 1000).toLocaleString('pt-BR')} mil`;
  }
  return `R$ ${millions.toFixed(1).replace('.', ',')} mi`;
}

/**
 * Computes the single central octilinear (45° / 90° transit-diagram style) elbow waypoint
 * between two coordinates. Corners are smoothed on render/interpolation via buildSmoothSegmentPoints,
 * allowing users to drag this single center handle closer to either station.
 * Returns [] if the segment is already nearly horizontal, vertical, or 45° diagonal.
 */
export function buildOctilinearWaypoints(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
  flip = false
): Array<[number, number]> {
  const cosLat = Math.cos(toRad((from.lat + to.lat) / 2)) || 1;
  const dx = (to.lng - from.lng) * cosLat;
  const dy = to.lat - from.lat;
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  const maxD = Math.max(adx, ady);

  if (maxD < 1e-6) return [];
  if (
    adx < 0.05 * ady ||
    ady < 0.05 * adx ||
    Math.abs(adx - ady) < 0.05 * maxD
  ) {
    return [];
  }

  const sx = dx >= 0 ? 1 : -1;
  const sy = dy >= 0 ? 1 : -1;

  let ex: number;
  let ey: number;
  if (adx > ady) {
    const straight = adx - ady;
    if (!flip) {
      ex = sx * straight;
      ey = 0;
    } else {
      ex = sx * ady;
      ey = sy * ady;
    }
  } else {
    const straight = ady - adx;
    if (!flip) {
      ex = 0;
      ey = sy * straight;
    } else {
      ex = sx * adx;
      ey = sy * adx;
    }
  }

  const round6 = (n: number) => Math.round(n * 1_000_000) / 1_000_000;
  return [[round6(from.lat + ey), round6(from.lng + ex / cosLat)]];
}

/**
 * Returns the index of the first continuity break between consecutive segments, or -1 if contiguous.
 */
export function findLineGapIndex(
  segments: Array<{ fromStationId: string; toStationId: string }>
): number {
  for (let i = 0; i < segments.length - 1; i++) {
    if (segments[i].toStationId !== segments[i + 1].fromStationId) {
      return i;
    }
  }
  return -1;
}

export function hasLineGap(
  segments: Array<{ fromStationId: string; toStationId: string }>
): boolean {
  return findLineGapIndex(segments) !== -1;
}
