import { geoArea } from 'd3-geo';
import type { Feature, MultiLineString, MultiPolygon, Position } from 'geojson';

import type { Network } from '../core/network.ts';
import type { LandSnapshot } from '../core/networkData.ts';

export interface CableLayers {
  /** Every cable in service in the snapshot, as one geometry for a single stroke. */
  readonly active: MultiLineString;
  /** Cables listed as planned in the snapshot. */
  readonly planned: MultiLineString;
  readonly byCable: readonly MultiLineString[];
}

export function cableGeometry(net: Network): CableLayers {
  const active: Position[][] = [];
  const planned: Position[][] = [];
  const byCable: Position[][][] = net.cables.map(() => []);
  for (const e of net.sea) {
    const line = e.points.map((p) => [p[0], p[1]]);
    const c = net.cables[e.cable];
    if (!c) continue;
    (c.planned ? planned : active).push(line);
    (byCable[e.cable] as Position[][]).push(line);
  }
  return {
    active: { type: 'MultiLineString', coordinates: active },
    planned: { type: 'MultiLineString', coordinates: planned },
    byCable: byCable.map((coordinates) => ({ type: 'MultiLineString', coordinates })),
  };
}

/**
 * Land as one MultiPolygon feature. d3-geo treats a ring's winding as which
 * side is inside, so any polygon that would cover more than half the globe is
 * flipped (that only happens when a ring is wound the other way).
 */
export function landGeometry(snap: LandSnapshot): Feature<MultiPolygon> {
  const s = snap.coordScale;
  const polys: Position[][][] = [];
  for (const poly of snap.polygons) {
    let rings: Position[][] = poly.map((flat) => {
      const ring: Position[] = [];
      for (let i = 0; i < flat.length; i += 2)
        ring.push([(flat[i] as number) / s, (flat[i + 1] as number) / s]);
      const first = ring[0];
      const last = ring[ring.length - 1];
      if (first && last && (first[0] !== last[0] || first[1] !== last[1]))
        ring.push([first[0] as number, first[1] as number]);
      return ring;
    });
    if (geoArea({ type: 'Polygon', coordinates: rings }) > 2 * Math.PI)
      rings = rings.map((r) => [...r].reverse());
    polys.push(rings);
  }
  return { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: polys } };
}
