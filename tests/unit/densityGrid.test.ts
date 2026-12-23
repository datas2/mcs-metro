import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { CityPreset, Station, TransitLine } from '../../shared/types';
import {
  HEX_EDGE_KM,
  computeHexDensityGrid,
  computeStationTodMultiplier,
  getAdaptiveHexEdgeKm,
  getDensityColor,
} from '../../src/utils/densityGrid';
import { haversineDistanceKm } from '../../src/utils/geo';

const CITY: CityPreset = {
  id: 'campinas-test',
  name: 'Campinas',
  state: 'SP',
  center: [-22.9056, -47.0608],
  zoom: 13,
  population: '1.14M',
  populationCount: 1_140_000,
  description: 'Test city',
  initialBudgetMillions: 300,
  profile: {
    carsFleet: '690k',
    modalSplitCarPct: 58,
    modalSplitTransitPct: 26,
    topography: 'Planalto',
    mobilityChallenges: [],
  },
  poles: [
    {
      id: 'p1',
      name: 'Centro',
      category: 'centro',
      lat: -22.9056,
      lng: -47.0608,
      populationWeight: 35,
      dailyTripsGenerated: 55000,
      description: 'Core',
    },
  ],
};

describe('500m Hexagonal Demographic Density & TOD Growth', () => {
  it('generates 500m-edge hexagons and maps green -> blue -> light red -> dark red', () => {
    const cells = computeHexDensityGrid({
      city: CITY,
      stations: [],
      lines: [],
      simMonthsElapsed: 0,
    });
    assert.ok(cells.length > 100);

    // Check first cell hexagon edge length ≈ 500m (0.5 km)
    const first = cells[0];
    assert.equal(first.vertices.length, 6);
    const edgeKm = haversineDistanceKm(
      { lat: first.vertices[0][0], lng: first.vertices[0][1] },
      { lat: first.vertices[1][0], lng: first.vertices[1][1] }
    );
    assert.ok(Math.abs(edgeKm - HEX_EDGE_KM) < 0.03);

    // Color scale stops
    assert.equal(getDensityColor(0), '#22c55e');
    assert.equal(getDensityColor(1), '#7f1d1d');
    assert.notEqual(getDensityColor(0.32), getDensityColor(0.66));
  });

  it('increases local density and TOD multiplier as lines arrive and months elapse', () => {
    const stations: Station[] = [
      { id: 's1', name: 'Centro', lat: -22.9056, lng: -47.0608, kind: 'terminal', createdAt: 1 },
      { id: 's2', name: 'Bairro', lat: -22.885, lng: -47.045, kind: 'standard', createdAt: 2 },
    ];
    const metroLine: TransitLine = {
      id: 'm1',
      name: 'M1',
      code: 'M1',
      color: '#2563eb',
      mode: 'metro',
      stationIds: ['s1', 's2'],
      segments: [
        {
          id: 'seg1',
          fromStationId: 's1',
          toStationId: 's2',
          elevation: 'underground',
          distanceKm: 2.8,
          costMillions: 180,
        },
      ],
      trainsPerDirection: 6,
    };

    const baselineCells = computeHexDensityGrid({
      city: CITY,
      stations,
      lines: [],
      simMonthsElapsed: 0,
    });
    const todInitialCells = computeHexDensityGrid({
      city: CITY,
      stations,
      lines: [metroLine],
      simMonthsElapsed: 0,
    });
    const todMatureCells = computeHexDensityGrid({
      city: CITY,
      stations,
      lines: [metroLine],
      simMonthsElapsed: 8,
    });

    const nearS2Base = baselineCells.reduce((best, c) =>
      haversineDistanceKm({ lat: c.centerLat, lng: c.centerLng }, stations[1]) <
      haversineDistanceKm({ lat: best.centerLat, lng: best.centerLng }, stations[1])
        ? c
        : best
    );
    const nearS2Initial = todInitialCells.find((c) => c.id === nearS2Base.id)!;
    const nearS2Mature = todMatureCells.find((c) => c.id === nearS2Base.id)!;

    assert.ok(nearS2Initial.densityPerKm2 > nearS2Base.densityPerKm2);
    assert.ok(nearS2Mature.densityPerKm2 > nearS2Initial.densityPerKm2);
    assert.ok(
      computeStationTodMultiplier('s2', [metroLine], 6) >
        computeStationTodMultiplier('s2', [metroLine], 0)
    );
  });

  it('covers up to 100km from city center with adaptive zoom hex resolution', () => {
    const edgeZoom9 = getAdaptiveHexEdgeKm(9);
    assert.ok(edgeZoom9 > 2);
    assert.equal(getAdaptiveHexEdgeKm(13), 0.5);

    const wideCells = computeHexDensityGrid({
      city: CITY,
      stations: [],
      lines: [],
      edgeKm: edgeZoom9,
      maxRadiusKm: 100,
    });
    const maxDist = Math.max(
      ...wideCells.map((c) =>
        haversineDistanceKm(
          { lat: CITY.center[0], lng: CITY.center[1] },
          { lat: c.centerLat, lng: c.centerLng }
        )
      )
    );
    assert.ok(maxDist > 85 && maxDist <= 100.5);
  });
});
