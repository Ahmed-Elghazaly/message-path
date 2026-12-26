import { geoArea } from 'd3-geo';
import { describe, expect, it } from 'vitest';

import { LandIndex, pointInRing } from '../src/core/landIndex.ts';
import { parseLengthKm } from '../src/core/parse.ts';
import { ringArea, simplifyLine } from '../src/core/simplify.ts';
import { cableGeometry, landGeometry } from '../src/render/geometry.ts';
import { toyNetwork } from './helpers.ts';

const square = [
  [0, 0],
  [10, 0],
  [10, 10],
  [0, 10],
  [0, 0],
] as [number, number][];
const hole = [
  [4, 4],
  [6, 4],
  [6, 6],
  [4, 6],
  [4, 4],
] as [number, number][];

describe('land tests', () => {
  it('finds points in rings and respects holes', () => {
    expect(pointInRing([5, 5], square)).toBe(true);
    expect(pointInRing([15, 5], square)).toBe(false);
    const idx = new LandIndex([[square, hole]]);
    expect(idx.isLand([2, 2])).toBe(true);
    expect(idx.isLand([5, 5])).toBe(false);
    expect(idx.isLand([20, 20])).toBe(false);
  });
});

describe('simplify', () => {
  it('drops points within the tolerance and keeps the ends', () => {
    const line = [
      [0, 0],
      [1, 0.001],
      [2, 0],
      [3, 1],
    ] as [number, number][];
    expect(simplifyLine(line, 0.01)).toEqual([
      [0, 0],
      [2, 0],
      [3, 1],
    ]);
    expect(simplifyLine(line.slice(0, 2), 1)).toHaveLength(2);
  });

  it('measures ring area with a sign for winding', () => {
    expect(Math.abs(ringArea(square))).toBe(100);
    expect(ringArea(square)).toBe(-ringArea([...square].reverse()));
  });
});

describe('parseLengthKm', () => {
  it('reads the source format', () => {
    expect(parseLengthKm('20,000 km')).toBe(20000);
    expect(parseLengthKm('302 km')).toBe(302);
    expect(parseLengthKm(null)).toBeNull();
    expect(parseLengthKm('n/a')).toBeNull();
    expect(parseLengthKm('0 km')).toBeNull();
  });
});

describe('render geometry', () => {
  it('splits cables into in-service and planned layers', () => {
    const g = cableGeometry(toyNetwork());
    expect(g.active.coordinates).toHaveLength(3);
    expect(g.planned.coordinates).toHaveLength(1);
    expect(g.byCable[1]?.coordinates).toHaveLength(1);
  });

  it('closes rings and fixes winding so land never covers the globe', () => {
    const s = 1e4;
    const ring = [0, 0, 10, 0, 10, 10, 0, 10].map((x) => x * s);
    // The same square wound both ways: one of them would read as "everything but this square".
    const reversed: number[] = [];
    for (let i = ring.length - 2; i >= 0; i -= 2) reversed.push(ring[i] as number, ring[i + 1] as number);
    const f = landGeometry({ coordScale: s, polygons: [[ring], [reversed]] });
    expect(f.geometry.coordinates).toHaveLength(2);
    for (const poly of f.geometry.coordinates) {
      const outer = poly[0] ?? [];
      expect(outer[0]).toEqual(outer[outer.length - 1]);
      expect(geoArea({ type: 'Polygon', coordinates: poly })).toBeLessThan(2 * Math.PI);
    }
  });
});
