import { describe, expect, it } from 'vitest';

import {
  buildJourney,
  INITIAL_HOP_LIMIT,
  pointAlong,
  positionAt,
  travelledPoints,
} from '../src/core/journey.ts';
import { hubIndex, realNetwork, toyNetwork } from './helpers.ts';

const OPTS = { includePlanned: false, detour: 1.2 };

describe('buildJourney', () => {
  it('merges a cable through a branching unit into one leg', () => {
    const net = toyNetwork();
    const p = net.shortestPath(0, 3, OPTS);
    if (!p) throw new Error('no path');
    const j = buildJourney(net, p);
    expect(j.legs.map((l) => l.kind)).toEqual(['sea', 'land']);
    expect(j.legs[0]?.km).toBeCloseTo(2200, 9);
    expect(j.legs[0]?.points.length).toBe(3);
    expect(j.stops.map((s) => s.node.name)).toEqual(['A', 'C', 'D']);
    expect(j.stops.map((s) => s.hopLimit)).toEqual([
      INITIAL_HOP_LIMIT - 1,
      INITIAL_HOP_LIMIT - 2,
      INITIAL_HOP_LIMIT - 3,
    ]);
  });

  it('keeps times consistent on a real route', () => {
    const net = realNetwork();
    const p = net.shortestPath(hubIndex(net, 'cairo'), hubIndex(net, 'sydney'), OPTS);
    if (!p) throw new Error('no path');
    const j = buildJourney(net, p);
    expect(j.legs.reduce((a, l) => a + l.km, 0)).toBeCloseTo(p.km, 6);
    expect(j.ms).toBeCloseTo(p.ms, 6);
    let t = 0;
    for (const l of j.legs) {
      expect(l.startMs).toBeCloseTo(t, 9);
      expect(l.endMs).toBeGreaterThanOrEqual(l.startMs);
      t = l.endMs;
      expect(l.at[0]).toBe(0);
      expect(l.at[l.at.length - 1]).toBeCloseTo(1, 9);
    }
    expect(j.stops[0]?.node.name).toBe('Cairo');
    expect(j.stops[j.stops.length - 1]?.node.name).toBe('Sydney');
    expect(j.stops.every((s) => s.node.kind !== 'branch')).toBe(true);
    expect(j.vacuumMs).toBeLessThan(j.ms);
  });

  it('places the message along the route', () => {
    const net = toyNetwork();
    const p = net.shortestPath(0, 3, OPTS);
    if (!p) throw new Error('no path');
    const j = buildJourney(net, p);
    expect(positionAt(j, -5).ll).toEqual([0, 0]);
    const end = positionAt(j, j.ms + 5);
    expect(end.ll[0]).toBeCloseTo(21, 6);
    const mid = positionAt(j, (j.legs[0]?.ms ?? 0) / 2);
    expect(mid.leg).toBe(0);
    expect(mid.ll[0]).toBeCloseTo(10, 6);
    const leg = j.legs[0];
    if (!leg) throw new Error('no leg');
    expect(pointAlong(leg, 0)).toEqual([0, 0]);
    expect(pointAlong(leg, 1)).toEqual([20, 0]);
    const tp = travelledPoints(leg, 0.75);
    expect(tp.length).toBe(3);
    expect(tp[2]?.[0]).toBeCloseTo(15, 6);
  });
});
