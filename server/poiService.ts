import fs from 'node:fs/promises';
import path from 'node:path';
import type { PoiCategory, StationPoiSummary } from '../shared/types.js';

const memoryCache = new Map<string, StationPoiSummary>();

function gridKey(lat: number, lng: number): string {
  return `${lat.toFixed(2)}_${lng.toFixed(2)}`;
}

function classifyOsmTags(tags: Record<string, string>): PoiCategory | null {
  const amenity = tags.amenity ?? '';
  const shop = tags.shop ?? '';
  const leisure = tags.leisure ?? '';
  const landuse = tags.landuse ?? '';

  if (amenity === 'marketplace' || ['supermarket', 'convenience', 'greengrocer', 'bakery'].includes(shop)) {
    return 'market';
  }
  if (amenity === 'place_of_worship') return 'church';
  if (amenity === 'hospital' || amenity === 'clinic') return 'hospital';
  if (landuse === 'cemetery' || amenity === 'grave_yard') return 'cemetery';
  if (shop === 'mall' || shop === 'department_store') return 'mall';
  if (shop) return 'shop';
  if (['school', 'kindergarten', 'university', 'college'].includes(amenity)) {
    return 'school';
  }
  if (['theatre', 'cinema', 'arts_centre'].includes(amenity)) return 'theater';
  if (amenity === 'police') return 'police';
  if (amenity === 'fire_station') return 'fire_station';
  if (
    landuse === 'recreation_ground' ||
    ['sports_centre', 'stadium', 'fitness_centre'].includes(leisure)
  ) {
    return 'recreation';
  }
  if (leisure === 'park' || leisure === 'garden') return 'park';
  if (amenity === 'bus_station') return 'bus_terminal';
  if (tags.aeroway === 'aerodrome' || tags.aeroway === 'terminal') return 'airport';
  if (
    amenity === 'ferry_terminal' ||
    tags.harbour === 'yes' ||
    landuse === 'port' ||
    tags.industrial === 'port'
  ) {
    return 'port';
  }
  return null;
}

function computeComplexityFactor(counts: Partial<Record<PoiCategory, number>>): number {
  const malls = counts.mall ?? 0;
  const shops = counts.shop ?? 0;
  const hospitals = counts.hospital ?? 0;
  const cemeteries = counts.cemetery ?? 0;
  const parks = counts.park ?? 0;

  const raw =
    1.0 +
    Math.min(0.12, malls * 0.03) +
    Math.min(0.1, shops * 0.004) +
    Math.min(0.06, hospitals * 0.025) +
    Math.min(0.06, cemeteries * 0.03) -
    Math.min(0.03, parks * 0.005);

  return Number(Math.max(0.95, Math.min(1.32, raw)).toFixed(3));
}

export async function fetchStationPoiSummary(
  lat: number,
  lng: number,
  cacheDir: string
): Promise<StationPoiSummary> {
  const key = gridKey(lat, lng);
  const memHit = memoryCache.get(key);
  if (memHit) return memHit;

  const cacheFile = path.join(cacheDir, `poi_${key}.json`);
  try {
    const raw = await fs.readFile(cacheFile, 'utf-8');
    const parsed = JSON.parse(raw) as StationPoiSummary;
    memoryCache.set(key, parsed);
    return parsed;
  } catch {
    // Cache miss — fetch from Overpass
  }

  const counts: Partial<Record<PoiCategory, number>> = {};
  let totalPois = 0;

  try {
    const query = `
      [out:json][timeout:4];
      (
        nwr["amenity"~"marketplace|place_of_worship|hospital|clinic|grave_yard|school|kindergarten|university|college|theatre|cinema|arts_centre|police|fire_station|bus_station|ferry_terminal"](around:1500,${lat},${lng});
        nwr["aeroway"~"aerodrome|terminal"](around:2500,${lat},${lng});
        nwr["harbour"="yes"](around:2000,${lat},${lng});
        nwr["shop"](around:1200,${lat},${lng});
        nwr["leisure"~"park|garden|sports_centre|stadium|fitness_centre"](around:1500,${lat},${lng});
        nwr["landuse"~"cemetery|recreation_ground|port"](around:1500,${lat},${lng});
      );
      out center 180;
    `;

    const resp = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `data=${encodeURIComponent(query)}`,
      signal: AbortSignal.timeout(4500),
    });

    if (resp.ok) {
      const data = (await resp.json()) as {
        elements?: Array<{ tags?: Record<string, string> }>;
      };
      for (const el of data.elements ?? []) {
        if (!el.tags) continue;
        const cat = classifyOsmTags(el.tags);
        if (!cat) continue;
        counts[cat] = (counts[cat] ?? 0) + 1;
        totalPois += 1;
      }
    }
  } catch {
    // Silent fallback when offline or Overpass rate-limited
  }

  const summary: StationPoiSummary = {
    counts,
    totalPois,
    constructionComplexityFactor: computeComplexityFactor(counts),
  };

  memoryCache.set(key, summary);
  try {
    await fs.mkdir(cacheDir, { recursive: true });
    await fs.writeFile(cacheFile, JSON.stringify(summary), 'utf-8');
  } catch {
    // Ignore disk cache write errors
  }

  return summary;
}
