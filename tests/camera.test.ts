import { describe, expect, it } from 'vitest';

import { approach, clampView, fitView, smoothing, ZOOM_RANGE } from '../src/render/camera.ts';

describe('camera', () => {
  it('clamps latitude and zoom and wraps longitude', () => {
    expect(clampView({ lon: 200, lat: 95, zoom: 100 })).toEqual({ lon: -160, lat: 80, zoom: ZOOM_RANGE[1] });
  });

  it('approaches the short way round the antimeridian', () => {
    const v = approach({ lon: 170, lat: 0, zoom: 1 }, { lon: -170, lat: 0, zoom: 1 }, 0.5);
    expect(v.lon).toBeCloseTo(-180, 9);
  });

  it('interpolates zoom geometrically', () => {
    expect(approach({ lon: 0, lat: 0, zoom: 1 }, { lon: 0, lat: 0, zoom: 4 }, 0.5).zoom).toBeCloseTo(2, 9);
  });

  it('turns a time constant into a smoothing factor', () => {
    expect(smoothing(0, 100)).toBe(0);
    expect(smoothing(100, 100)).toBeCloseTo(1 - Math.exp(-1), 9);
  });

  it('fits a set of points', () => {
    const v = fitView([
      [-10, 0],
      [10, 0],
    ]);
    expect(v.lon).toBeCloseTo(0, 6);
    expect(v.lat).toBeCloseTo(0, 6);
    expect(v.zoom).toBeGreaterThan(3);
    expect(fitView([]).zoom).toBe(1);
    expect(fitView([[0, 0]]).zoom).toBe(6);
    // Points on opposite sides of the Earth need the whole globe.
    expect(
      fitView([
        [0, 0],
        [90, 0],
        [180, 0],
        [-90, 0],
      ]).zoom,
    ).toBeLessThan(1);
  });
});
