import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_TARIFF_CONFIG, type CityPreset, type Station, type TransitLine } from '../../shared/types';
import { findBestTransitRoute } from '../../src/utils/pathfinder';
import { suggestSmartCorridor } from '../../src/utils/routeAssistant';
import { evaluateCityGoals } from '../../src/utils/eventsAndGoals';
import { buildGameExportJson, buildGeoJsonExport, parseImportedGameJson } from '../../src/utils/exportImport';

const STATIONS: Station[] = [
  { id: 'a', name: 'Estação A', lat: -22.90, lng: -47.06, kind: 'standard', createdAt: 1 },
  { id: 'b', name: 'Estação B', lat: -22.91, lng: -47.06, kind: 'standard', createdAt: 2 },
  { id: 'c', name: 'Estação C', lat: -22.92, lng: -47.06, kind: 'standard', createdAt: 3 },
];

describe('Pathfinder, Route Assistant, Goals & Export/Import', () => {
  it('respects unidirectional vs bidirectional lines in A->B pathfinding', () => {
    const uniVlt: TransitLine = {
      id: 'v1',
      name: 'VLT Circular',
      code: 'V1',
      color: '#16a34a',
      mode: 'vlt',
      isUnidirectional: true,
      stationIds: ['a', 'b', 'c'],
      segments: [
        { id: 's1', fromStationId: 'a', toStationId: 'b', elevation: 'street', distanceKm: 1.1, costMillions: 20 },
        { id: 's2', fromStationId: 'b', toStationId: 'c', elevation: 'street', distanceKm: 1.1, costMillions: 20 },
      ],
      trainsPerDirection: 2,
    };

    const forward = findBestTransitRoute('a', 'c', STATIONS, [uniVlt], DEFAULT_TARIFF_CONFIG);
    const backward = findBestTransitRoute('c', 'a', STATIONS, [uniVlt], DEFAULT_TARIFF_CONFIG);
    assert.equal(forward.reachable, true);
    assert.equal(backward.reachable, false);
  });

  it('suggests smart corridor from uncovered poles and evaluates goals', () => {
    const city: CityPreset = {
      id: 'test',
      name: 'Teste',
      state: 'SP',
      center: [-22.9, -47.06],
      zoom: 13,
      population: '500 mil',
      populationCount: 500_000,
      description: 'Test city',
      initialBudgetMillions: 600,
      profile: {
        carsFleet: '200 mil',
        modalSplitCarPct: 55,
        modalSplitTransitPct: 25,
        topography: 'Plana',
        mobilityChallenges: [],
      },
      poles: [
        { id: 'p1', name: 'Centro', category: 'centro', lat: -22.9, lng: -47.06, populationWeight: 100, dailyTripsGenerated: 50_000, description: '' },
        { id: 'p2', name: 'Aeroporto', category: 'aeroporto', lat: -22.98, lng: -47.12, populationWeight: 60, dailyTripsGenerated: 45_000, description: '' },
      ],
    };

    const suggestion = suggestSmartCorridor(city, [], []);
    assert.ok(suggestion !== null);
    assert.equal(suggestion.poles.length, 2);

    const goals = evaluateCityGoals({
      city,
      stations: STATIONS,
      lines: [],
      carsRemovedPerDay: 30_000,
      coveragePct: 30,
    });
    assert.equal(goals.find((g) => g.id === 'cars-25k')?.completed, true);
    assert.equal(goals.find((g) => g.id === 'coverage-25')?.completed, true);
  });

  it('preserves curved waypoints in GeoJSON and round-trips JSON export/import', () => {
    const city: CityPreset = {
      id: 'campinas',
      name: 'Campinas',
      state: 'SP',
      center: [-22.9, -47.06],
      zoom: 13,
      population: '1,1 mi',
      description: '',
      initialBudgetMillions: 1000,
      profile: { carsFleet: '', modalSplitCarPct: 58, modalSplitTransitPct: 24, topography: '', mobilityChallenges: [] },
      poles: [],
    };
    const line: TransitLine = {
      id: 'l1',
      name: 'Linha 1',
      code: 'L1',
      color: '#2563eb',
      mode: 'bus',
      stationIds: ['a', 'b'],
      segments: [
        {
          id: 's1',
          fromStationId: 'a',
          toStationId: 'b',
          elevation: 'street',
          distanceKm: 1.5,
          costMillions: 0.2,
          waypoints: [[-22.905, -47.055]],
        },
      ],
      trainsPerDirection: 2,
    };

    const geojson = JSON.parse(buildGeoJsonExport('Campinas', STATIONS, [line]));
    const segFeature = geojson.features.find((f: { properties: { featureType: string } }) => f.properties.featureType === 'segment');
    assert.equal(segFeature.geometry.coordinates.length, 3);

    const jsonText = buildGameExportJson({
      saveId: 'save-1',
      city,
      center: city.center,
      zoom: 13,
      budgetMillions: 950,
      stations: STATIONS,
      lines: [line],
      tariffConfig: DEFAULT_TARIFF_CONFIG,
    });
    const parsed = parseImportedGameJson(jsonText);
    assert.equal(parsed.lines[0].segments[0].waypoints?.length, 1);
    assert.equal(parsed.budgetMillions, 950);
  });
});
