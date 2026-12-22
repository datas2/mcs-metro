import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOctilinearWaypoints,
  buildSegmentPoints,
  buildSmoothSegmentPoints,
  findLineGapIndex,
  hasLineGap,
  haversineDistanceKm,
  interpolatePolyline,
  polylineDistanceKm,
  projectPointOntoPolyline,
} from '../../src/utils/geo';

describe('Geospatial & Polyline Utilities', () => {
  it('computes accurate haversine and polyline distances', () => {
    const a = { lat: -22.9056, lng: -47.0608 };
    const b = { lat: -22.8184, lng: -47.0647 };
    const straight = haversineDistanceKm(a, b);
    assert.ok(straight > 9 && straight < 10.5);

    const curvedPts = buildSegmentPoints(a, b, [[-22.86, -47.03]]);
    const curved = polylineDistanceKm(curvedPts);
    assert.ok(curved > straight);
  });

  it('interpolates curved polylines smoothly and tracks segment bearing', () => {
    const pts = [
      { lat: 0, lng: 0 },
      { lat: 0, lng: 1 },
      { lat: 1, lng: 1 },
    ];

    const start = interpolatePolyline(pts, 0);
    assert.ok(Math.abs(start.lat - 0) < 1e-6);
    assert.ok(Math.abs(start.lng - 0) < 1e-6);
    assert.ok(Math.abs(start.bearing - 90) < 2);

    const endQuarter = interpolatePolyline(pts, 0.75);
    assert.ok(endQuarter.lat > 0.3);
    assert.ok(endQuarter.bearing < 10 || endQuarter.bearing > 350);
  });

  it('projects a click onto a curved polyline for automatic station insertion', () => {
    const pts = [
      { lat: -22.90, lng: -47.06 },
      { lat: -22.88, lng: -47.05 },
      { lat: -22.86, lng: -47.06 },
    ];
    const proj = projectPointOntoPolyline({ lat: -22.89, lng: -47.0551 }, pts);
    assert.ok(proj !== null);
    assert.equal(proj.subSegmentIndex, 0);
    assert.ok(proj.distanceKm < 0.05);
  });

  it('builds single-elbow octilinear 45/90 curves smoothed into a rounded bend', () => {
    const a = { lat: -22.90, lng: -47.06 };
    const b = { lat: -22.88, lng: -47.00 };
    const normal = buildOctilinearWaypoints(a, b, false);
    const flipped = buildOctilinearWaypoints(a, b, true);

    assert.equal(normal.length, 1);
    assert.equal(flipped.length, 1);
    assert.notEqual(normal[0][0], flipped[0][0]);

    const smoothed = buildSmoothSegmentPoints(a, b, normal);
    assert.equal(smoothed.length, 7);

    // Pure horizontal should return no extra waypoints
    const horizontal = buildOctilinearWaypoints(
      { lat: -22.90, lng: -47.06 },
      { lat: -22.90, lng: -47.00 }
    );
    assert.equal(horizontal.length, 0);
  });

  it('detects continuity gaps when a middle segment is removed', () => {
    const contiguous = [
      { fromStationId: 'A', toStationId: 'B' },
      { fromStationId: 'B', toStationId: 'C' },
      { fromStationId: 'C', toStationId: 'D' },
    ];
    assert.equal(hasLineGap(contiguous), false);
    assert.equal(findLineGapIndex(contiguous), -1);

    const gapped = [
      { fromStationId: 'A', toStationId: 'B' },
      { fromStationId: 'C', toStationId: 'D' },
    ];
    assert.equal(hasLineGap(gapped), true);
    assert.equal(findLineGapIndex(gapped), 0);
  });
});
