import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getPromoteTerminalCostMillions,
  getStationBuildCostMillions,
  getStationRefundMillions,
  getTotalFleetRenewalCostMillions,
  getVehicleCapacity,
  getVehicleOperatingCostMillions,
  type TransitLine,
} from '../../shared/types';

describe('Pricing & Capacity by Transit Mode', () => {
  it('scales standard station costs realistically per mode', () => {
    const busCost = getStationBuildCostMillions('bus_stop', 'bus');
    const vltCost = getStationBuildCostMillions('standard', 'vlt');
    const brtCost = getStationBuildCostMillions('standard', 'brt');
    const metroCost = getStationBuildCostMillions('standard', 'metro');
    const regionalCost = getStationBuildCostMillions('regional_station', 'intercity');

    assert.equal(busCost, 0.05);
    assert.equal(brtCost, 3.5);
    assert.equal(vltCost, 5.5);
    assert.equal(metroCost, 32);
    assert.equal(regionalCost, 55);
    assert.ok(busCost < brtCost && brtCost < vltCost && vltCost < metroCost && metroCost < regionalCost);
  });

  it('scales Terminal Centralizador cost by reference mode', () => {
    const busTerm = getStationBuildCostMillions('terminal', 'bus');
    const vltTerm = getStationBuildCostMillions('terminal', 'vlt');
    const metroTerm = getStationBuildCostMillions('terminal', 'metro');
    const intercityTerm = getStationBuildCostMillions('terminal', 'intercity');

    assert.equal(busTerm, 6);
    assert.equal(vltTerm, 14);
    assert.equal(metroTerm, 58);
    assert.equal(intercityTerm, 85);
  });

  it('calculates 65% refund from actual buildCostMillions and modal terminal promotion cost', () => {
    assert.equal(getStationRefundMillions('standard', 32), 20.8);
    assert.equal(getPromoteTerminalCostMillions({ kind: 'bus_stop', buildCostMillions: 0.05 }, 'bus'), 6);
    assert.equal(getPromoteTerminalCostMillions({ kind: 'standard', buildCostMillions: 32 }, 'metro'), 42);
  });

  it('scales vehicle capacity and fleet renewal cost by mode and composition', () => {
    const busLine: TransitLine = {
      id: 'l-bus',
      name: 'Bus 1',
      code: 'B1',
      color: '#2563eb',
      mode: 'bus',
      stationIds: ['a', 'b'],
      segments: [{ id: 's1', fromStationId: 'a', toStationId: 'b', elevation: 'street', distanceKm: 2, costMillions: 0.2 }],
      trainsPerDirection: 3,
      busType: 'conventional',
    };
    const metroLine: TransitLine = {
      id: 'l-metro',
      name: 'Metro 1',
      code: 'L1',
      color: '#dc2626',
      mode: 'metro',
      stationIds: ['a', 'b'],
      segments: [{ id: 's2', fromStationId: 'a', toStationId: 'b', elevation: 'underground', distanceKm: 4, costMillions: 200 }],
      trainsPerDirection: 5,
      wagons: 6,
    };

    assert.equal(getVehicleCapacity(busLine), 95);
    assert.equal(getVehicleCapacity(metroLine), 1200);
    assert.ok(getVehicleOperatingCostMillions(busLine) < getVehicleOperatingCostMillions(metroLine));

    const busRenew = getTotalFleetRenewalCostMillions([busLine]);
    const metroRenew = getTotalFleetRenewalCostMillions([metroLine]);
    assert.ok(busRenew < 1.5, `Expected bus fleet renewal < 1.5M, got ${busRenew}`);
    assert.ok(metroRenew > 5, `Expected metro fleet renewal > 5M, got ${metroRenew}`);
  });
});
