import type {
  CityPreset,
  GameNetworkSave,
  LineMode,
  ModeOperatingSchedule,
  Station,
  TariffConfig,
  TransitLine,
} from '../../shared/types';

export interface FullGameExportFile extends GameNetworkSave {
  version: number;
  cityPreset?: CityPreset;
  yearMinutes?: number;
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function buildGameExportJson(params: {
  saveId: string;
  city: CityPreset;
  center: [number, number];
  zoom: number;
  budgetMillions: number;
  stations: Station[];
  lines: TransitLine[];
  tariffConfig: TariffConfig;
  operatingSchedules?: Record<LineMode, ModeOperatingSchedule>;
  yearMinutes?: number;
}): string {
  const payload: FullGameExportFile = {
    version: 1,
    id: params.saveId,
    name: `${params.city.name} (${params.lines.length} linhas, ${params.stations.length} est.)`,
    cityId: params.city.id,
    cityName: params.city.name,
    cityPreset: params.city,
    center: params.center,
    zoom: params.zoom,
    budgetMillions: params.budgetMillions,
    stations: params.stations,
    lines: params.lines,
    tariffConfig: params.tariffConfig,
    operatingSchedules: params.operatingSchedules,
    yearMinutes: params.yearMinutes,
    updatedAt: new Date().toISOString(),
  };
  return JSON.stringify(payload, null, 2);
}

export function parseImportedGameJson(rawText: string): FullGameExportFile {
  const parsed = JSON.parse(rawText) as Partial<FullGameExportFile>;
  if (
    !parsed ||
    !parsed.cityId ||
    !parsed.cityName ||
    !Array.isArray(parsed.stations) ||
    !Array.isArray(parsed.lines)
  ) {
    throw new Error('Invalid file: not a compatible MCS Metro map.');
  }
  return {
    version: parsed.version ?? 1,
    id: parsed.id || `import-${Date.now().toString(36)}`,
    name: parsed.name || `${parsed.cityName} (Importado)`,
    cityId: parsed.cityId,
    cityName: parsed.cityName,
    cityPreset: parsed.cityPreset,
    center: parsed.center ?? [-22.9056, -47.0608],
    zoom: parsed.zoom ?? 13,
    budgetMillions: Number(parsed.budgetMillions ?? 1000),
    stations: parsed.stations,
    lines: parsed.lines,
    tariffConfig: parsed.tariffConfig,
    operatingSchedules: parsed.operatingSchedules,
    yearMinutes: parsed.yearMinutes,
    updatedAt: parsed.updatedAt || new Date().toISOString(),
  };
}

export function buildGeoJsonExport(
  cityName: string,
  stations: Station[],
  lines: TransitLine[]
): string {
  const stationsById = new Map<string, Station>();
  for (const s of stations) stationsById.set(s.id, s);

  const features: Array<Record<string, unknown>> = [];

  for (const st of stations) {
    features.push({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [st.lng, st.lat],
      },
      properties: {
        featureType: 'station',
        id: st.id,
        name: st.name,
        kind: st.kind ?? 'standard',
        city: cityName,
      },
    });
  }

  for (const line of lines) {
    for (const seg of line.segments) {
      const from = stationsById.get(seg.fromStationId);
      const to = stationsById.get(seg.toStationId);
      if (!from || !to) continue;
      features.push({
        type: 'Feature',
        geometry: {
          type: 'LineString',
          coordinates: [
            [from.lng, from.lat],
            ...(seg.waypoints ?? []).map(([lat, lng]) => [lng, lat]),
            [to.lng, to.lat],
          ],
        },
        properties: {
          featureType: 'segment',
          lineId: line.id,
          lineCode: line.code,
          lineName: line.name,
          mode: line.mode,
          color: line.color,
          elevation: seg.elevation,
          distanceKm: Number(seg.distanceKm.toFixed(3)),
          fromStation: from.name,
          toStation: to.name,
        },
      });
    }
  }

  return JSON.stringify(
    {
      type: 'FeatureCollection',
      name: `MCS Metro - ${cityName}`,
      features,
    },
    null,
    2
  );
}
