import { describe, expect, it } from 'vitest';

import {
  geodesicKm,
  haversineKm,
  interpolateGreatCircle,
  normalizeLon,
  polylineKm,
  sampleGreatCircle,
} from '../src/core/geodesy.ts';

const dms = (d: number, m: number, s: number): number => d + m / 60 + s / 3600;

describe('geodesicKm (Vincenty on WGS 84)', () => {
  it("reproduces Vincenty's 1975 Flinders Peak to Buninyong example to the millimetre", () => {
    const flinders = [dms(144, 25, 29.5244), -dms(37, 57, 3.7203)] as const;
    const buninyong = [dms(143, 55, 35.3839), -dms(37, 39, 10.1561)] as const;
    expect(geodesicKm(flinders, buninyong)).toBeCloseTo(54.972271, 6);
  });

  it('gives a quarter meridian of 10,001.966 km', () => {
    // Pole to equator along a meridian on WGS 84.
    expect(geodesicKm([0, 0], [0, 90])).toBeCloseTo(10001.966, 2);
  });

  it('gives an equatorial quarter of 10,018.754 km', () => {
    expect(geodesicKm([0, 0], [90, 0])).toBeCloseTo(10018.754, 2);
  });

  it('is zero for identical points and symmetric', () => {
    expect(geodesicKm([12, 34], [12, 34])).toBe(0);
    const a = [31.25, 30.05] as const;
    const b = [151.18, -33.92] as const;
    expect(geodesicKm(a, b)).toBeCloseTo(geodesicKm(b, a), 9);
  });

  it('handles the antimeridian the short way', () => {
    expect(geodesicKm([179.5, 0], [-179.5, 0])).toBeCloseTo(111.32, 1);
  });

  it('falls back to the sphere for nearly antipodal points without failing', () => {
    const d = geodesicKm([0, 0], [179.9, 0.1]);
    expect(d).toBeGreaterThan(19_900);
    expect(d).toBeLessThan(20_100);
  });
});

describe('haversineKm', () => {
  it('agrees with the ellipsoid to within half a percent', () => {
    const pairs: [number, number, number, number][] = [
      [-0.1187, 51.5019, -73.982, 40.7519],
      [31.248, 30.0519, 151.1832, -33.9181],
      [139.7495, 35.687, -118.1819, 33.9919],
    ];
    for (const [a, b, c, d] of pairs) {
      const h = haversineKm([a, b], [c, d]);
      const g = geodesicKm([a, b], [c, d]);
      expect(Math.abs(h - g) / g).toBeLessThan(0.005);
    }
  });
});

describe('helpers', () => {
  it('normalises longitudes into [-180, 180)', () => {
    expect(normalizeLon(190)).toBe(-170);
    expect(normalizeLon(-190)).toBe(170);
    expect(normalizeLon(180)).toBe(-180);
    expect(normalizeLon(45)).toBe(45);
  });

  it('interpolates along the great circle', () => {
    const [lon, lat] = interpolateGreatCircle([0, 0], [90, 0], 0.5);
    expect(lon).toBeCloseTo(45, 9);
    expect(lat).toBeCloseTo(0, 9);
    expect(interpolateGreatCircle([10, 10], [10, 10], 0.3)).toEqual([10, 10]);
  });

  it('samples a great circle with bounded spacing and both ends', () => {
    const pts = sampleGreatCircle([0, 0], [10, 0], 100);
    expect(pts[0]).toEqual([0, 0]);
    expect(pts[pts.length - 1]?.[0]).toBeCloseTo(10, 9);
    for (let i = 1; i < pts.length; i++) {
      expect(haversineKm(pts[i - 1] as [number, number], pts[i] as [number, number])).toBeLessThanOrEqual(
        100.001,
      );
    }
  });

  it('sums polyline lengths', () => {
    expect(
      polylineKm([
        [0, 0],
        [1, 0],
        [2, 0],
      ]),
    ).toBeCloseTo(geodesicKm([0, 0], [2, 0]), 6);
    expect(polylineKm([[0, 0]])).toBe(0);
  });
});
