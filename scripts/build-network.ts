/**
 * Builds the network snapshot the app ships with.
 *
 *   node scripts/build-network.ts
 *
 * Inputs (all committed under data/source/, see data/source/SOURCES.md):
 * - Open Undersea Cable Map (Steve Song's fork of TeleGeography's map data as
 *   last released under CC BY-NC-SA 3.0, late 2022): cable routes, landing
 *   points and per-cable facts.
 * - Natural Earth 1:50m land polygons (public domain).
 * - The curated hubs and overland corridors in src/data/hubs.ts.
 *
 * Outputs:
 * - src/data/network.json: nodes, cables, cable pieces and overland links.
 * - src/data/land.json: simplified land polygons for drawing.
 * - data/build-report.json: checks and statistics, so data problems are
 *   visible in review instead of hiding in the app.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  geodesicKm,
  haversineKm,
  normalizeLon,
  sampleGreatCircle,
  type LonLat,
} from '../src/core/geodesy.ts';
import { LandIndex } from '../src/core/landIndex.ts';
import { parseLengthKm } from '../src/core/parse.ts';
import type {
  CableRecord,
  LandKind,
  LandSnapshot,
  NetworkSnapshot,
  NodeKind,
} from '../src/core/networkData.ts';
import { ringArea, simplifyLine } from '../src/core/simplify.ts';
import { BACKBONE, EXTRA_ACCESS, HUBS } from '../src/data/hubs.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'data/source');
const SCALE = 1e4;

/** Expected SHA-256 of each input, so a changed source is noticed. */
const INPUTS = {
  'open-undersea-cable-map/cable-geo.json':
    '0cfca621aa2c4eb9e111d3ccb4f26f53462c87f8872df7ee639db3ceeaa000f9',
  'open-undersea-cable-map/landing-point-geo.json':
    'c01d94947316b616f0bfaf6326f4bec424c9d7b5480eeb617a885f6bd4ec8aef',
  'open-undersea-cable-map/cables.json': '7b63a17f32f77bd3eb217591c227791885a3ba77257c918aef63fea5d230b952',
  'natural-earth/ne_50m_land.geojson': 'e874b27a51d146452be360cafb3cc50c86001074a67d534113e6534682f9826b',
} as const;

/** Tuning, all documented in docs/DATA.md. */
const CFG = {
  /** Pieces of one cable whose ends are this close (km) are treated as joined. */
  joinKm: 2,
  /** Leftover gaps in a cable's drawing up to this long (km) are closed. */
  gapKm: 60,
  /** Hubs link to landing stations up to this far away (km) when the line stays over land. */
  accessKm: 800,
  /** At most this many access links per hub, nearest first. */
  accessMax: 15,
  /** Neighbouring landing stations up to this far apart (km) are linked overland. */
  localKm: 150,
  /** An overland link may cross at most this much water (km): rivers, bays, narrow straits. */
  maxWaterKm: 25,
  /**
   * Access links (hub to a landing station) may cross a bit more water, up to
   * this share of their length: a straight line from a city to its coast
   * often cuts across a bay that the real road and fibre go around.
   */
  accessWaterShare: 0.2,
  /** Sample spacing (km) for the over-land test. */
  sampleKm: 5,
  /** Plausible range for official length / drawn length; outside it the scale is not applied. */
  scaleRange: [0.75, 2.0] as const,
  /** Coastline simplification tolerance (degrees) for the drawn map. */
  landTolerance: 0.04,
  /** Rings smaller than this (square degrees) are dropped from the drawn map. */
  minRingArea: 0.02,
};

interface CableGeoFeature {
  properties: { id: string; name: string };
  geometry: { type: 'MultiLineString'; coordinates: [number, number][][] };
}
interface LandingFeature {
  properties: { id: string; name: string; is_tbd: boolean | null };
  geometry: { type: 'Point'; coordinates: [number, number] };
}
interface CableFacts {
  id: string;
  name: string;
  length: string | null;
  landing_points: { id: string; name: string; country: string | null }[];
  owners: string | null;
  suppliers: string | null;
  rfs: string | null;
  rfs_year: number | null;
  is_planned: boolean;
  url: string | null;
}
interface LandFeature {
  geometry: { type: 'Polygon' | 'MultiPolygon'; coordinates: number[][][] | number[][][][] };
}

function readInput(rel: keyof typeof INPUTS): unknown {
  const buf = readFileSync(join(SRC, rel));
  const hash = createHash('sha256').update(buf).digest('hex');
  if (hash !== INPUTS[rel]) {
    throw new Error(
      `${rel}: SHA-256 ${hash} does not match the pinned ${INPUTS[rel]}. Update INPUTS if intended.`,
    );
  }
  return JSON.parse(buf.toString('utf8')) as unknown;
}

const round4 = (x: number): number => Math.round(x * 1e4) / 1e4;
const q = (x: number): number => Math.round(x * SCALE);

// ---------------------------------------------------------------------------
// Load
// ---------------------------------------------------------------------------

const cableGeo = (readInput('open-undersea-cable-map/cable-geo.json') as { features: CableGeoFeature[] })
  .features;
const landingGeo = (
  readInput('open-undersea-cable-map/landing-point-geo.json') as { features: LandingFeature[] }
).features;
const facts = readInput('open-undersea-cable-map/cables.json') as CableFacts[];
const landRaw = (readInput('natural-earth/ne_50m_land.geojson') as { features: LandFeature[] }).features;

const landPolys: LonLat[][][] = [];
for (const f of landRaw) {
  const polys =
    f.geometry.type === 'Polygon'
      ? [f.geometry.coordinates as number[][][]]
      : (f.geometry.coordinates as number[][][][]);
  for (const p of polys) landPolys.push(p.map((ring) => ring.map((c) => [c[0], c[1]] as LonLat)));
}
const land = new LandIndex(landPolys);

const landingById = new Map(landingGeo.map((f) => [f.properties.id, f]));
const factsById = new Map(facts.map((c) => [c.id, c]));
const geoById = new Map<string, [number, number][][]>();
for (const f of cableGeo) {
  const list = geoById.get(f.properties.id) ?? [];
  list.push(...f.geometry.coordinates);
  geoById.set(f.properties.id, list);
}

// ---------------------------------------------------------------------------
// Nodes
// ---------------------------------------------------------------------------

const nodeId: string[] = [];
const nodeName: string[] = [];
const nodeKind: NodeKind[] = [];
const nodeCountry: (string | null)[] = [];
const nodeLL: LonLat[] = [];
const nodeIndex = new Map<string, number>();

function addNode(id: string, name: string, kind: NodeKind, ll: LonLat, country: string | null): number {
  const existing = nodeIndex.get(id);
  if (existing !== undefined) return existing;
  const i = nodeId.length;
  nodeId.push(id);
  nodeName.push(name);
  nodeKind.push(kind);
  nodeCountry.push(country);
  nodeLL.push([round4(normalizeLon(ll[0])), round4(ll[1])]);
  nodeIndex.set(id, i);
  return i;
}

for (const h of HUBS) addNode(`hub:${h.id}`, h.city, 'hub', [h.lon, h.lat], h.country);

// ---------------------------------------------------------------------------
// Cables: turn each cable's drawn geometry into a small graph of pieces that
// run between landing stations and branching units.
// ---------------------------------------------------------------------------

const report = {
  inputs: INPUTS,
  cablesInSource: facts.length,
  cablesUsed: 0,
  cablesSkipped: [] as { id: string; reason: string }[],
  landingSnapKm: { max: 0, over5: [] as { cable: string; landing: string; km: number }[] },
  gapsClosed: [] as { cable: string; km: number }[],
  disconnected: [] as { cable: string; landing: string }[],
  scale: { applied: 0, missingLength: [] as string[], outOfRange: [] as { id: string; ratio: number }[] },
  land: {
    access: 0,
    local: 0,
    backbone: 0,
    rejectedBackbone: [] as string[],
    hubsWithoutAccess: [] as string[],
  },
};

const cables: CableRecord[] = [];
const seaFrom: number[] = [];
const seaTo: number[] = [];
const seaCable: number[] = [];
const seaKm: number[] = [];
const seaOffset: number[] = [0];
const seaCoords: number[] = [];

const vKey = (c: readonly number[]): string => {
  const lon = normalizeLon(c[0] as number);
  return `${Math.round(lon * 1e5)},${Math.round((c[1] as number) * 1e5)}`;
};

const cableIds = [...geoById.keys()].sort();
for (const cid of cableIds) {
  const f = factsById.get(cid);
  const lines = geoById.get(cid) ?? [];
  if (!f) {
    report.cablesSkipped.push({ id: cid, reason: 'no facts file' });
    continue;
  }
  const lps = f.landing_points.filter((p) => landingById.has(p.id));
  if (lps.length < 2) {
    report.cablesSkipped.push({ id: cid, reason: `fewer than two known landing points (${lps.length})` });
    continue;
  }

  // Vertex graph of the drawn route.
  const verts: LonLat[] = [];
  const vIndex = new Map<string, number>();
  const adj: Map<number, number>[] = [];
  const vid = (c: readonly number[]): number => {
    const k = vKey(c);
    let i = vIndex.get(k);
    if (i === undefined) {
      i = verts.length;
      verts.push([normalizeLon(c[0] as number), c[1] as number]);
      vIndex.set(k, i);
      adj.push(new Map());
    }
    return i;
  };
  const link = (a: number, b: number): void => {
    if (a === b) return;
    const d = geodesicKm(verts[a] as LonLat, verts[b] as LonLat);
    (adj[a] as Map<number, number>).set(b, d);
    (adj[b] as Map<number, number>).set(a, d);
  };
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) link(vid(line[i - 1] as number[]), vid(line[i] as number[]));
  }
  // Join pieces whose end points touch another piece (common at branching units and at ±180°).
  for (const line of lines) {
    for (const end of [line[0], line[line.length - 1]]) {
      if (!end) continue;
      const a = vid(end);
      let best = -1;
      let bestD = CFG.joinKm;
      for (let j = 0; j < verts.length; j++) {
        if (j === a || (adj[a] as Map<number, number>).has(j)) continue;
        const d = haversineKm(verts[a] as LonLat, verts[j] as LonLat);
        if (d < bestD) {
          bestD = d;
          best = j;
        }
      }
      if (best >= 0) link(a, best);
    }
  }

  // Close small drawing gaps: join any leftover piece to the rest of the cable
  // at its closest pair of vertices, if that gap is short.
  for (;;) {
    const comp = new Int32Array(verts.length).fill(-1);
    let nComp = 0;
    for (let s0 = 0; s0 < verts.length; s0++) {
      if (comp[s0] !== -1) continue;
      const st = [s0];
      while (st.length) {
        const x = st.pop() as number;
        if (comp[x] !== -1) continue;
        comp[x] = nComp;
        for (const y of (adj[x] as Map<number, number>).keys()) if (comp[y] === -1) st.push(y);
      }
      nComp++;
    }
    if (nComp <= 1) break;
    let best: [number, number, number] | null = null;
    for (let i = 0; i < verts.length; i++) {
      if (comp[i] !== 0) continue;
      for (let j = 0; j < verts.length; j++) {
        if (comp[j] === 0) continue;
        const d = haversineKm(verts[i] as LonLat, verts[j] as LonLat);
        if (!best || d < best[2]) best = [i, j, d];
      }
    }
    if (!best || best[2] > CFG.gapKm) break;
    report.gapsClosed.push({ cable: cid, km: Math.round(best[2] * 10) / 10 });
    link(best[0], best[1]);
  }

  // Snap landing points to the nearest drawn vertex.
  const snapped = new Map<number, number[]>(); // vertex -> landing node indices
  const cableLandings: number[] = [];
  for (const p of lps) {
    const lf = landingById.get(p.id);
    if (!lf) continue;
    const ll: LonLat = [lf.geometry.coordinates[0], lf.geometry.coordinates[1]];
    const ni = addNode(`lp:${p.id}`, lf.properties.name, 'landing', ll, p.country);
    let best = 0;
    let bestD = Infinity;
    verts.forEach((v, j) => {
      const d = haversineKm(v, ll);
      if (d < bestD) {
        bestD = d;
        best = j;
      }
    });
    report.landingSnapKm.max = Math.max(report.landingSnapKm.max, bestD);
    if (bestD > 5)
      report.landingSnapKm.over5.push({ cable: cid, landing: p.id, km: Math.round(bestD * 10) / 10 });
    const list = snapped.get(best) ?? [];
    list.push(ni);
    snapped.set(best, list);
    cableLandings.push(ni);
  }

  // Key vertices: landing snaps, branching units and dead ends.
  const isKey = (i: number): boolean => snapped.has(i) || (adj[i] as Map<number, number>).size !== 2;
  const keyNode = new Map<number, number>();
  const ci = cables.length;
  for (let i = 0; i < verts.length; i++) {
    if (!isKey(i)) continue;
    const lpsHere = snapped.get(i);
    if (
      lpsHere?.length === 1 &&
      haversineKm(verts[i] as LonLat, nodeLL[lpsHere[0] as number] as LonLat) < 0.05
    ) {
      keyNode.set(i, lpsHere[0] as number);
    } else {
      keyNode.set(
        i,
        addNode(`bu:${cid}:${i}`, `Branching unit, ${f.name}`, 'branch', verts[i] as LonLat, null),
      );
    }
  }

  let drawn = 0;
  const pieceStart = seaFrom.length;
  const pushPiece = (from: number, to: number, pts: LonLat[], km: number): void => {
    seaFrom.push(from);
    seaTo.push(to);
    seaCable.push(ci);
    seaKm.push(Math.round(km * 1000) / 1000);
    for (const p of pts) seaCoords.push(q(p[0]), q(p[1]));
    seaOffset.push(seaCoords.length / 2);
    drawn += km;
  };

  // Tails from a key vertex to landing stations that are not exactly on it.
  for (const [v, lpsHere] of snapped) {
    const kn = keyNode.get(v) as number;
    for (const ln of lpsHere) {
      if (ln === kn) continue;
      const a = verts[v] as LonLat;
      const b = nodeLL[ln] as LonLat;
      pushPiece(kn, ln, [a, b], geodesicKm(a, b));
    }
  }

  // Walk chains of degree-2 vertices between key vertices.
  const seen = new Set<string>();
  for (let s = 0; s < verts.length; s++) {
    if (!isKey(s)) continue;
    for (const first of (adj[s] as Map<number, number>).keys()) {
      const ek = s < first ? `${s}-${first}` : `${first}-${s}`;
      if (seen.has(ek)) continue;
      const pts: LonLat[] = [verts[s] as LonLat];
      let prev = s;
      let cur = first;
      let km = (adj[s] as Map<number, number>).get(first) as number;
      seen.add(ek);
      while (!isKey(cur)) {
        pts.push(verts[cur] as LonLat);
        const nexts = [...(adj[cur] as Map<number, number>).keys()].filter((n) => n !== prev);
        const nx = nexts[0];
        if (nx === undefined) break;
        const k2 = cur < nx ? `${cur}-${nx}` : `${nx}-${cur}`;
        seen.add(k2);
        km += (adj[cur] as Map<number, number>).get(nx) as number;
        prev = cur;
        cur = nx;
      }
      pts.push(verts[cur] as LonLat);
      const a = keyNode.get(s);
      const b = keyNode.get(cur);
      if (a === undefined || b === undefined || a === b) continue;
      pushPiece(a, b, pts, km);
    }
  }

  // Check that every landing point of the cable is reachable along it.
  // Every landing should be reachable along the cable from the others. Flag
  // the landings outside the largest connected part of the drawing.
  const reach = new Set<number>();
  let startNode = cableLandings[0] as number;
  const pieceAdj = new Map<number, number[]>();
  for (let k = pieceStart; k < seaFrom.length; k++) {
    const a = seaFrom[k] as number;
    const b = seaTo[k] as number;
    pieceAdj.set(a, [...(pieceAdj.get(a) ?? []), b]);
    pieceAdj.set(b, [...(pieceAdj.get(b) ?? []), a]);
  }
  const flood = (from: number): Set<number> => {
    const out = new Set<number>();
    const stack = [from];
    while (stack.length) {
      const n = stack.pop() as number;
      if (out.has(n)) continue;
      out.add(n);
      for (const m of pieceAdj.get(n) ?? []) stack.push(m);
    }
    return out;
  };
  let bestCount = -1;
  for (const ln of cableLandings) {
    const part = flood(ln);
    const count = cableLandings.filter((x) => part.has(x)).length;
    if (count > bestCount) {
      bestCount = count;
      startNode = ln;
    }
  }
  for (const n of flood(startNode)) reach.add(n);
  for (const ln of cableLandings) {
    if (!reach.has(ln)) report.disconnected.push({ cable: cid, landing: nodeId[ln] as string });
  }

  const official = parseLengthKm(f.length);
  let scale = 1;
  if (official === null) report.scale.missingLength.push(cid);
  else {
    const r = official / drawn;
    if (r >= CFG.scaleRange[0] && r <= CFG.scaleRange[1]) {
      scale = r;
      report.scale.applied++;
    } else report.scale.outOfRange.push({ id: cid, ratio: Math.round(r * 100) / 100 });
  }

  cables.push({
    id: cid,
    name: f.name,
    lengthKm: official,
    drawnKm: Math.round(drawn * 10) / 10,
    scale: Math.round(scale * 10000) / 10000,
    rfsYear: f.rfs_year,
    rfs: f.rfs,
    planned: f.is_planned,
    owners: f.owners,
    suppliers: f.suppliers,
    url: f.url,
    landings: [...new Set(cableLandings)],
  });
  report.cablesUsed++;
}

// ---------------------------------------------------------------------------
// Overland links
// ---------------------------------------------------------------------------

/** Kilometres of open water a straight overland line would cross. */
function waterKm(a: LonLat, b: LonLat): number {
  const pts = sampleGreatCircle(a, b, CFG.sampleKm);
  const step = haversineKm(a, b) / Math.max(1, pts.length - 1);
  let water = 0;
  // Skip the end points: stations sit on the coast and the 1:50m coastline is approximate.
  for (let i = 1; i < pts.length - 1; i++) if (!land.isLand(pts[i] as LonLat)) water += step;
  return water;
}

const landFrom: number[] = [];
const landTo: number[] = [];
const landKm: number[] = [];
const landKind: LandKind[] = [];
const landSeen = new Set<string>();
function addLand(a: number, b: number, kind: LandKind): void {
  const k = a < b ? `${a}-${b}` : `${b}-${a}`;
  if (a === b || landSeen.has(k)) return;
  landSeen.add(k);
  landFrom.push(a);
  landTo.push(b);
  landKm.push(Math.round(geodesicKm(nodeLL[a] as LonLat, nodeLL[b] as LonLat) * 1000) / 1000);
  landKind.push(kind);
  report.land[kind]++;
}

for (const [ha, hb] of BACKBONE) {
  const a = nodeIndex.get(`hub:${ha}`);
  const b = nodeIndex.get(`hub:${hb}`);
  if (a === undefined || b === undefined) throw new Error(`Backbone link ${ha}-${hb} names an unknown hub`);
  addLand(a, b, 'backbone');
}

for (const [h, l] of EXTRA_ACCESS) {
  const a = nodeIndex.get(`hub:${h}`);
  const b = nodeIndex.get(`lp:${l}`);
  if (a === undefined || b === undefined)
    throw new Error(`Extra access link ${h}-${l} names an unknown node`);
  addLand(a, b, 'access');
}

const landingNodes = nodeKind.flatMap((k, i) => (k === 'landing' ? [i] : []));
for (const hub of HUBS) {
  const hn = nodeIndex.get(`hub:${hub.id}`) as number;
  const near = landingNodes
    .map((ln) => ({ ln, d: haversineKm(nodeLL[hn] as LonLat, nodeLL[ln] as LonLat) }))
    .filter((x) => x.d <= CFG.accessKm)
    .sort((x, y) => x.d - y.d);
  let added = 0;
  for (const { ln } of near) {
    if (added >= CFG.accessMax) break;
    const d = haversineKm(nodeLL[hn] as LonLat, nodeLL[ln] as LonLat);
    const allowed = Math.max(CFG.maxWaterKm, CFG.accessWaterShare * d);
    if (waterKm(nodeLL[hn] as LonLat, nodeLL[ln] as LonLat) > allowed) continue;
    addLand(hn, ln, 'access');
    added++;
  }
  if (added === 0 && !EXTRA_ACCESS.some(([h]) => `hub:${h}` === nodeId[hn]))
    report.land.hubsWithoutAccess.push(nodeId[hn] as string);
}

for (let i = 0; i < landingNodes.length; i++) {
  for (let j = i + 1; j < landingNodes.length; j++) {
    const a = landingNodes[i] as number;
    const b = landingNodes[j] as number;
    const d = haversineKm(nodeLL[a] as LonLat, nodeLL[b] as LonLat);
    if (d > CFG.localKm) continue;
    if (waterKm(nodeLL[a] as LonLat, nodeLL[b] as LonLat) > CFG.maxWaterKm) continue;
    addLand(a, b, 'local');
  }
}

// ---------------------------------------------------------------------------
// Drawn land
// ---------------------------------------------------------------------------

const drawnPolys: number[][][] = [];
for (const poly of landPolys) {
  const rings: number[][] = [];
  poly.forEach((ring, ri) => {
    if (Math.abs(ringArea(ring)) < CFG.minRingArea) return;
    if (ri > 0 && rings.length === 0) return;
    const simple = simplifyLine(ring, CFG.landTolerance);
    if (simple.length < 4) return;
    rings.push(simple.flatMap((p) => [q(p[0]), q(p[1])]));
  });
  if (rings.length) drawnPolys.push(rings);
}

// ---------------------------------------------------------------------------
// Write
// ---------------------------------------------------------------------------

const snapshot: NetworkSnapshot = {
  meta: {
    source:
      'Open Undersea Cable Map (github.com/stevesong/open_undersea_cable_map), from TeleGeography Submarine Cable Map data, CC BY-NC-SA 3.0',
    snapshot: 'late 2022 (the last release of the data under a Creative Commons licence)',
    builtWith: 'scripts/build-network.ts',
    coordScale: SCALE,
  },
  nodes: {
    id: nodeId,
    name: nodeName,
    kind: nodeKind,
    country: nodeCountry,
    coords: nodeLL.flatMap((p) => [q(p[0]), q(p[1])]),
  },
  cables,
  sea: { from: seaFrom, to: seaTo, cable: seaCable, drawnKm: seaKm, offset: seaOffset, coords: seaCoords },
  land: { from: landFrom, to: landTo, geodesicKm: landKm, kind: landKind },
};
const landOut: LandSnapshot = { coordScale: SCALE, polygons: drawnPolys };

writeFileSync(join(ROOT, 'src/data/network.json'), JSON.stringify(snapshot));
writeFileSync(join(ROOT, 'src/data/land.json'), JSON.stringify(landOut));
writeFileSync(join(ROOT, 'data/build-report.json'), `${JSON.stringify(report, null, 2)}\n`);

console.info(
  `nodes ${nodeId.length}, cables ${cables.length}, cable pieces ${seaFrom.length}, overland links ${landFrom.length}, land polygons ${drawnPolys.length}`,
);
console.info(
  `skipped ${report.cablesSkipped.length}, disconnected landings ${report.disconnected.length}, max snap ${report.landingSnapKm.max.toFixed(1)} km, scale applied ${report.scale.applied}`,
);
