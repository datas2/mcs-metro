import type { LineMode } from '../../shared/types';

export const STREET_ROUTABLE_MODES: ReadonlySet<LineMode> = new Set([
  'bus',
  'brt',
  'trolleybus',
  'vlt',
]);

/**
 * Fetches simplified street-following waypoints between two coordinates via OSRM.
 * Returns an empty array on offline/timeout/error so callers fall back to straight lines.
 */
export async function fetchStreetRouteWaypoints(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number }
): Promise<Array<[number, number]>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=simplified&geometries=geojson`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      routes?: Array<{ geometry?: { coordinates?: Array<[number, number]> } }>;
    };
    const coords = data.routes?.[0]?.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length <= 2) return [];
    // OSRM returns [lng, lat]; drop endpoints and convert to [lat, lng]
    return coords.slice(1, -1).map(([lng, lat]) => [lat, lng]);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}
