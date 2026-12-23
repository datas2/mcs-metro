import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_OPERATING_SCHEDULES,
  DEFAULT_TARIFF_CONFIG,
  type CityPreset,
  type Station,
  type TransitLine,
} from '../../shared/types';
import { computeSimulationSnapshot } from '../../src/utils/simulation';
import { INITIAL_YEAR_MINUTES } from '../../src/utils/timeDemand';

const TEST_CITY: CityPreset = {
  id: 'serra-negra',
  name: 'Serra Negra',
  state: 'SP',
  center: [-22.612, -46.701],
  zoom: 13,
  population: '30 mil hab.',
  populationCount: 30_000,
  description: 'Estância hidromineral',
  initialBudgetMillions: 36,
  profile: {
    carsFleet: '18 mil veículos',
    modalSplitCarPct: 62,
    modalSplitTransitPct: 18,
    topography: 'Serrana',
    mobilityChallenges: ['Relevo acidentado'],
  },
  poles: [
    {
      id: 'p1',
      name: 'Centro',
      category: 'centro',
      lat: -22.612,
      lng: -46.701,
      populationWeight: 18,
      dailyTripsGenerated: 9000,
      description: 'Centro comercial',
    },
    {
      id: 'p2',
      name: 'Rodoviária',
      category: 'terminal',
      lat: -22.619,
      lng: -46.706,
      populationWeight: 12,
      dailyTripsGenerated: 6000,
      description: 'Terminal rodoviário',
    },
  ],
};

const STATIONS: Station[] = [
  { id: 's1', name: 'Ponto 1', lat: -22.612, lng: -46.701, kind: 'bus_stop', createdAt: 1 },
  { id: 's2', name: 'Ponto 2', lat: -22.616, lng: -46.703, kind: 'bus_stop', createdAt: 2 },
  { id: 's3', name: 'Ponto 3', lat: -22.619, lng: -46.706, kind: 'bus_stop', createdAt: 3 },
];

describe('Simulation Snapshot & Economy Realism', () => {
  it('starts at 0% satisfaction when no lines are operating', () => {
    const snap = computeSimulationSnapshot(
      [],
      STATIONS,
      10,
      TEST_CITY,
      DEFAULT_TARIFF_CONFIG,
      INITIAL_YEAR_MINUTES,
      null,
      DEFAULT_OPERATING_SCHEDULES
    );
    assert.equal(snap.networkMetrics.satisfactionPct, 0);
    assert.equal(snap.economy.netPerCycleMillions, 0);
  });

  it('keeps 3 buses in a small town at realistic thousands-per-cycle revenue (not millions)', () => {
    const busLine: TransitLine = {
      id: 'b1',
      name: 'Circular Centro',
      code: 'B1',
      color: '#2563eb',
      mode: 'bus',
      stationIds: ['s1', 's2', 's3', 's1'],
      segments: [
        { id: 'g1', fromStationId: 's1', toStationId: 's2', elevation: 'street', distanceKm: 0.5, costMillions: 0.01 },
        { id: 'g2', fromStationId: 's2', toStationId: 's3', elevation: 'street', distanceKm: 0.5, costMillions: 0.01 },
        { id: 'g3', fromStationId: 's3', toStationId: 's1', elevation: 'street', distanceKm: 0.9, costMillions: 0.02 },
      ],
      trainsPerDirection: 3,
      busType: 'conventional',
    };

    const snap = computeSimulationSnapshot(
      [busLine],
      STATIONS,
      15,
      TEST_CITY,
      DEFAULT_TARIFF_CONFIG,
      INITIAL_YEAR_MINUTES,
      null,
      DEFAULT_OPERATING_SCHEDULES
    );

    assert.equal(snap.trains.length, 3);
    assert.ok(snap.economy.netPerCycleMillions < 0.1, `Expected < 0.1M/cycle, got ${snap.economy.netPerCycleMillions}`);
    assert.ok(snap.economy.subsidyPerCycleMillions < 0.05);
    for (const train of snap.trains) {
      assert.ok(train.passengersOnBoard >= 1 && train.passengersOnBoard <= Math.round(train.capacity * 1.2));
    }

    // Passengers on board must remain locked while traveling between A and B,
    // even if clock.hour jumps from 08:00 peak to 14:00 off-peak mid-hop.
    const snapLater = computeSimulationSnapshot(
      [busLine],
      STATIONS,
      15.5,
      TEST_CITY,
      DEFAULT_TARIFF_CONFIG,
      60 * 1440 + 14 * 60,
      null,
      DEFAULT_OPERATING_SCHEDULES,
      snap.nextStationBacklog,
      snap.nextVehicleStates
    );
    assert.equal(snapLater.trains[0].nextStationName, snap.trains[0].nextStationName);
    assert.equal(snapLater.trains[0].passengersOnBoard, snap.trains[0].passengersOnBoard);
  });

  it('supports unidirectional circular VLT and Auto-Fleet Peak scaling', () => {
    const vltStations: Station[] = [
      { id: 'v1', name: 'V1', lat: -22.90, lng: -47.06, kind: 'standard', createdAt: 1 },
      { id: 'v2', name: 'V2', lat: -22.91, lng: -47.06, kind: 'standard', createdAt: 2 },
      { id: 'v3', name: 'V3', lat: -22.91, lng: -47.05, kind: 'standard', createdAt: 3 },
    ];
    const vltLine: TransitLine = {
      id: 'vlt1',
      name: 'VLT Circular',
      code: 'V1',
      color: '#16a34a',
      mode: 'vlt',
      isUnidirectional: true,
      autoFleetPeak: true,
      isExpress: true,
      expressStationIds: ['v1', 'v3'],
      stationIds: ['v1', 'v2', 'v3', 'v1'],
      segments: [
        { id: 'vs1', fromStationId: 'v1', toStationId: 'v2', elevation: 'street', distanceKm: 1.1, costMillions: 20 },
        { id: 'vs2', fromStationId: 'v2', toStationId: 'v3', elevation: 'street', distanceKm: 1.1, costMillions: 20 },
        { id: 'vs3', fromStationId: 'v3', toStationId: 'v1', elevation: 'street', distanceKm: 1.5, costMillions: 28 },
      ],
      trainsPerDirection: 4,
      wagons: 2,
    };

    // Peak hour (08:00) -> 4 * 1.35 = 6 trains (unidirectional, NOT 12)
    const peakSnap = computeSimulationSnapshot(
      [vltLine],
      vltStations,
      10,
      TEST_CITY,
      DEFAULT_TARIFF_CONFIG,
      60 * 1440 + 8 * 60,
      null,
      DEFAULT_OPERATING_SCHEDULES
    );
    assert.equal(peakSnap.trains.length, 6);
    assert.equal(peakSnap.lineStats['vlt1'].isExpress, true);
    assert.ok(peakSnap.trains.every((t) => t.direction === 'forward'));
    assert.ok(peakSnap.trains[0].terminusName.startsWith('Circular'));
  });

  it('models larger queues at multimodal hubs and differentiates criticality by station kind', () => {
    const hubStations: Station[] = [
      { id: 'h1', name: 'Terminal Central', lat: -22.612, lng: -46.701, kind: 'terminal', createdAt: 1 },
      { id: 'h2', name: 'Ponto Bairro', lat: -22.619, lng: -46.706, kind: 'bus_stop', createdAt: 2 },
      { id: 'h3', name: 'Estação VLT', lat: -22.625, lng: -46.710, kind: 'standard', createdAt: 3 },
    ];
    const busLine: TransitLine = {
      id: 'lb',
      name: 'Bus',
      code: 'B1',
      color: '#2563eb',
      mode: 'bus',
      stationIds: ['h1', 'h2'],
      segments: [{ id: 'sb', fromStationId: 'h1', toStationId: 'h2', elevation: 'street', distanceKm: 1.0, costMillions: 0.05 }],
      trainsPerDirection: 2,
    };
    const vltLine: TransitLine = {
      id: 'lv',
      name: 'VLT',
      code: 'V1',
      color: '#16a34a',
      mode: 'vlt',
      stationIds: ['h1', 'h3'],
      segments: [{ id: 'sv', fromStationId: 'h1', toStationId: 'h3', elevation: 'street', distanceKm: 1.8, costMillions: 20 }],
      trainsPerDirection: 2,
    };
    const snap = computeSimulationSnapshot(
      [busLine, vltLine],
      hubStations,
      10,
      TEST_CITY,
      DEFAULT_TARIFF_CONFIG,
      60 * 1440 + 8 * 60,
      null,
      DEFAULT_OPERATING_SCHEDULES
    );

    const termQueue = snap.stationQueues['h1'];
    const stopQueue = snap.stationQueues['h2'];
    assert.equal(termQueue.integratedModesCount, 2);
    assert.ok(termQueue.waitingCount > stopQueue.waitingCount);

    // Passing existing station backlog increases queue and drains when lines have spare capacity
    const withBacklog = computeSimulationSnapshot(
      [busLine, vltLine],
      hubStations,
      10,
      TEST_CITY,
      DEFAULT_TARIFF_CONFIG,
      60 * 1440 + 8 * 60,
      null,
      DEFAULT_OPERATING_SCHEDULES,
      { h1: 120 }
    );
    assert.ok(withBacklog.stationQueues['h1'].waitingCount > termQueue.waitingCount);
  });

  it('boosts urban line demand when an external regional/HSR line connects or is nearby', () => {
    const netStations: Station[] = [
      { id: 't1', name: 'Terminal Regional', lat: -22.612, lng: -46.701, kind: 'terminal', createdAt: 1 },
      { id: 'u1', name: 'Bairro A', lat: -22.618, lng: -46.708, kind: 'standard', createdAt: 2 },
      { id: 'u2', name: 'Bairro B', lat: -22.625, lng: -46.715, kind: 'standard', createdAt: 3 },
      { id: 'r_far', name: 'Cidade Vizinha', lat: -22.85, lng: -47.05, kind: 'regional_station', createdAt: 4 },
    ];
    const connectedMetro: TransitLine = {
      id: 'm_conn',
      name: 'Metrô Conectado',
      code: 'M1',
      color: '#2563eb',
      mode: 'metro',
      stationIds: ['t1', 'u1'],
      segments: [{ id: 'sm1', fromStationId: 't1', toStationId: 'u1', elevation: 'underground', distanceKm: 1.0, costMillions: 80 }],
      trainsPerDirection: 6,
    };
    const nearbyBus: TransitLine = {
      id: 'b_near',
      name: 'Ônibus Próximo',
      code: 'B2',
      color: '#f59e0b',
      mode: 'bus',
      stationIds: ['u1', 'u2'],
      segments: [{ id: 'sb2', fromStationId: 'u1', toStationId: 'u2', elevation: 'street', distanceKm: 1.1, costMillions: 0.2 }],
      trainsPerDirection: 5,
    };
    const hsrLine: TransitLine = {
      id: 'ic_tav',
      name: 'TAV Express',
      code: 'TAV1',
      color: '#a855f7',
      mode: 'intercity',
      intercityTier: 'ultra',
      stationIds: ['t1', 'r_far'],
      segments: [{ id: 'sic1', fromStationId: 't1', toStationId: 'r_far', elevation: 'elevated', distanceKm: 44, costMillions: 1200 }],
      trainsPerDirection: 4,
    };

    const withoutHsr = computeSimulationSnapshot(
      [connectedMetro, nearbyBus],
      netStations,
      10,
      TEST_CITY,
      DEFAULT_TARIFF_CONFIG,
      60 * 1440 + 8 * 60
    );
    const withHsr = computeSimulationSnapshot(
      [connectedMetro, nearbyBus, hsrLine],
      netStations,
      10,
      TEST_CITY,
      DEFAULT_TARIFF_CONFIG,
      60 * 1440 + 8 * 60
    );

    assert.ok(
      withHsr.lineStats['m_conn'].dailyRiders > withoutHsr.lineStats['m_conn'].dailyRiders
    );
    assert.ok(
      withHsr.lineStats['b_near'].dailyRiders > withoutHsr.lineStats['b_near'].dailyRiders
    );
    assert.ok(
      (withHsr.lineStats['m_conn'].externalBoostPct ?? 0) >
        (withHsr.lineStats['b_near'].externalBoostPct ?? 0)
    );
    const hsrTrain = withHsr.trains.find((t) => t.lineId === 'ic_tav');
    assert.equal(hsrTrain?.intercityTier, 'ultra');
  });
});
