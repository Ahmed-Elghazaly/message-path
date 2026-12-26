import type { LonLat } from './geodesy.ts';

/**
 * Point-in-land test over a set of polygons, with a 1-degree grid index so a
 * query only looks at the rings whose bounding box covers the point. Used at
 * build time to decide whether an overland link would cross open sea.
 */
export class LandIndex {
  private readonly rings: {
    ring: LonLat[];
    poly: number;
    hole: boolean;
    bbox: [number, number, number, number];
  }[] = [];
  private readonly grid = new Map<number, number[]>();

  constructor(polygons: readonly (readonly (readonly LonLat[])[])[]) {
    polygons.forEach((poly, pi) => {
      poly.forEach((ring, ri) => {
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const [x, y] of ring) {
          minX = Math.min(minX, x);
          minY = Math.min(minY, y);
          maxX = Math.max(maxX, x);
          maxY = Math.max(maxY, y);
        }
        const idx = this.rings.length;
        this.rings.push({ ring: ring.slice(), poly: pi, hole: ri > 0, bbox: [minX, minY, maxX, maxY] });
        for (let gx = Math.floor(minX); gx <= Math.floor(maxX); gx++) {
          for (let gy = Math.floor(minY); gy <= Math.floor(maxY); gy++) {
            const key = cellKey(gx, gy);
            const list = this.grid.get(key);
            if (list) list.push(idx);
            else this.grid.set(key, [idx]);
          }
        }
      });
    });
  }

  /** True if the point lies on land (inside an outer ring and not in one of its holes). */
  isLand(p: LonLat): boolean {
    const list = this.grid.get(cellKey(Math.floor(p[0]), Math.floor(p[1])));
    if (!list) return false;
    const inside = new Map<number, boolean>();
    for (const idx of list) {
      const r = this.rings[idx];
      if (!r) continue;
      const [minX, minY, maxX, maxY] = r.bbox;
      if (p[0] < minX || p[0] > maxX || p[1] < minY || p[1] > maxY) continue;
      if (!pointInRing(p, r.ring)) continue;
      if (r.hole) inside.set(r.poly, false);
      else if (!inside.has(r.poly)) inside.set(r.poly, true);
    }
    for (const v of inside.values()) if (v) return true;
    return false;
  }
}

function cellKey(gx: number, gy: number): number {
  return (gx + 360) * 1000 + (gy + 180);
}

/** Even-odd ray casting test. */
export function pointInRing(p: LonLat, ring: readonly LonLat[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i] as LonLat;
    const [xj, yj] = ring[j] as LonLat;
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
