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
