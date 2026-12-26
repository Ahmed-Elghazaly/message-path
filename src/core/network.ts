import { geodesicKm, type LonLat } from './geodesy.ts';
import type { CableRecord, LandKind, NetworkSnapshot, NodeKind } from './networkData.ts';
import { DEFAULT_OVERLAND_DETOUR, fibreMs } from './physics.ts';

export interface NetNode {
  readonly index: number;
  readonly id: string;
  readonly name: string;
  readonly kind: NodeKind;
  readonly country: string | null;
  readonly ll: LonLat;
}

export interface SeaEdge {
  readonly kind: 'sea';
  readonly index: number;
  readonly from: number;
  readonly to: number;
  readonly cable: number;
  /** Drawn length, km. */
  readonly drawnKm: number;
  /** Drawn length scaled to the cable's official length, km. */
  readonly km: number;
  readonly points: readonly LonLat[];
}

export interface LandEdge {
  readonly kind: 'land';
  readonly index: number;
  readonly from: number;
  readonly to: number;
  readonly landKind: LandKind;
  readonly geodesicKm: number;
}

export type Edge = SeaEdge | LandEdge;

export interface RouteOptions {
  /** Allow cables the source still listed as planned in late 2022. */
  readonly includePlanned: boolean;
  /** Ratio of overland fibre length to straight-line distance. */
  readonly detour: number;
  /** Cables the route must not use (indices). */
  readonly avoidCables?: ReadonlySet<number>;
}

export const DEFAULT_ROUTE_OPTIONS: RouteOptions = { includePlanned: false, detour: DEFAULT_OVERLAND_DETOUR };

/** One step of a found path: the edge taken and the direction it was walked in. */
export interface PathStep {
  readonly edge: Edge;
  readonly from: number;
  readonly to: number;
  /** Fibre length of this step, km. */
  readonly km: number;
}

export interface Path {
  readonly nodes: readonly number[];
  readonly steps: readonly PathStep[];
  readonly km: number;
  /** One-way time for light in fibre along the path, ms. */
  readonly ms: number;
}

/**
 * A tiny tie-breaker per step, in ms, so that between two paths of equal
 * length the one with fewer stops wins. It is far below anything shown
 * (0.1 microseconds per step) and is not part of any reported time.
 */
const STEP_TIE_BREAK_MS = 1e-4;

/** The cable and overland network, ready for routing. */
export class Network {
  readonly nodes: readonly NetNode[];
  readonly cables: readonly CableRecord[];
  readonly sea: readonly SeaEdge[];
  readonly land: readonly LandEdge[];
  readonly meta: NetworkSnapshot['meta'];
  private readonly adj: Edge[][];
  private readonly byId: Map<string, number>;

  constructor(snap: NetworkSnapshot) {
    const s = snap.meta.coordScale;
    this.meta = snap.meta;
    const n = snap.nodes.id.length;
    const nodes: NetNode[] = [];
    for (let i = 0; i < n; i++) {
      nodes.push({
        index: i,
        id: snap.nodes.id[i] as string,
        name: snap.nodes.name[i] as string,
        kind: snap.nodes.kind[i] as NodeKind,
        country: snap.nodes.country[i] ?? null,
        ll: [(snap.nodes.coords[2 * i] as number) / s, (snap.nodes.coords[2 * i + 1] as number) / s],
      });
    }
    this.nodes = nodes;
    this.cables = snap.cables;
    this.byId = new Map(nodes.map((x) => [x.id, x.index]));
    this.adj = nodes.map(() => []);

    const sea: SeaEdge[] = [];
    for (let k = 0; k < snap.sea.from.length; k++) {
      const start = snap.sea.offset[k] as number;
      const end = snap.sea.offset[k + 1] as number;
      const points: LonLat[] = [];
      for (let p = start; p < end; p++) {
        points.push([(snap.sea.coords[2 * p] as number) / s, (snap.sea.coords[2 * p + 1] as number) / s]);
      }
      const cable = snap.sea.cable[k] as number;
      const drawnKm = snap.sea.drawnKm[k] as number;
      const e: SeaEdge = {
        kind: 'sea',
        index: k,
        from: snap.sea.from[k] as number,
        to: snap.sea.to[k] as number,
        cable,
        drawnKm,
        km: drawnKm * (snap.cables[cable] as CableRecord).scale,
        points,
      };
      sea.push(e);
      (this.adj[e.from] as Edge[]).push(e);
      (this.adj[e.to] as Edge[]).push(e);
    }
    this.sea = sea;

    const land: LandEdge[] = [];
    for (let k = 0; k < snap.land.from.length; k++) {
      const e: LandEdge = {
        kind: 'land',
        index: k,
        from: snap.land.from[k] as number,
        to: snap.land.to[k] as number,
        landKind: snap.land.kind[k] as LandKind,
        geodesicKm: snap.land.geodesicKm[k] as number,
      };
      land.push(e);
      (this.adj[e.from] as Edge[]).push(e);
      (this.adj[e.to] as Edge[]).push(e);
    }
    this.land = land;
  }

  node(id: string): NetNode | undefined {
    const i = this.byId.get(id);
    return i === undefined ? undefined : this.nodes[i];
  }

  edgesOf(node: number): readonly Edge[] {
    return this.adj[node] ?? [];
  }

  /** True if the cable is usable under the options. */
  cableAllowed(cable: number, opts: RouteOptions): boolean {
    const c = this.cables[cable];
    if (!c) return false;
    if (!opts.includePlanned && c.planned) return false;
    return !opts.avoidCables?.has(cable);
  }

  /** Fibre length of an edge under the options, km. */
  edgeKm(e: Edge, opts: RouteOptions): number {
    return e.kind === 'sea' ? e.km : e.geodesicKm * opts.detour;
  }

  /**
   * Fastest path for light in fibre between two nodes (Dijkstra with a binary
   * heap). Returns null if the nodes are not connected under the options.
   */
  shortestPath(from: number, to: number, opts: RouteOptions = DEFAULT_ROUTE_OPTIONS): Path | null {
    const n = this.nodes.length;
    const dist = new Float64Array(n).fill(Infinity);
    const prevEdge: (Edge | null)[] = new Array<Edge | null>(n).fill(null);
    const prevNode = new Int32Array(n).fill(-1);
    const heap = new MinHeap();
    dist[from] = 0;
    heap.push(from, 0);
    while (heap.size > 0) {
      const [u, du] = heap.pop();
      if (du > (dist[u] as number)) continue;
      if (u === to) break;
      for (const e of this.adj[u] ?? []) {
        if (e.kind === 'sea' && !this.cableAllowed(e.cable, opts)) continue;
        const v = e.from === u ? e.to : e.from;
        const w = fibreMs(this.edgeKm(e, opts)) + STEP_TIE_BREAK_MS;
        const nd = du + w;
        if (nd < (dist[v] as number)) {
          dist[v] = nd;
          prevEdge[v] = e;
          prevNode[v] = u;
          heap.push(v, nd);
        }
      }
    }
    if (!Number.isFinite(dist[to])) return null;
    const steps: PathStep[] = [];
    const nodes: number[] = [to];
    let cur = to;
    while (cur !== from) {
      const e = prevEdge[cur] as Edge;
      const p = prevNode[cur] as number;
      steps.push({ edge: e, from: p, to: cur, km: this.edgeKm(e, opts) });
      nodes.push(p);
      cur = p;
    }
    steps.reverse();
    nodes.reverse();
    const km = steps.reduce((a, s) => a + s.km, 0);
    return { nodes, steps, km, ms: fibreMs(km) };
  }

  /**
   * Up to `count` different routes: the fastest, then the fastest that avoids
   * the longest cable of each route found so far. Routes that use exactly the
   * same cables as an earlier one are dropped.
   */
  alternatives(from: number, to: number, opts: RouteOptions, count = 3): Path[] {
    const out: Path[] = [];
    const signatures = new Set<string>();
    const avoid = new Set<number>(opts.avoidCables ?? []);
    for (let attempt = 0; attempt < count * 3 && out.length < count; attempt++) {
      const p = this.shortestPath(from, to, { ...opts, avoidCables: avoid });
      if (!p) break;
      const used = cablesUsed(p);
      const sig = used.join(',');
      if (!signatures.has(sig)) {
        signatures.add(sig);
        out.push(p);
      }
      const longest = longestCable(p);
      if (longest === null) break;
      avoid.add(longest);
    }
    return out;
  }

  /** Straight-line (geodesic) distance between two nodes, km. */
  directKm(a: number, b: number): number {
    return geodesicKm((this.nodes[a] as NetNode).ll, (this.nodes[b] as NetNode).ll);
  }
}

/** Cable indices used by a path, in order of first use. */
export function cablesUsed(p: Path): number[] {
  const out: number[] = [];
  for (const s of p.steps) if (s.edge.kind === 'sea' && !out.includes(s.edge.cable)) out.push(s.edge.cable);
  return out;
}

/** The cable that carries the most kilometres of a path. */
export function longestCable(p: Path): number | null {
  const km = new Map<number, number>();
  for (const s of p.steps)
    if (s.edge.kind === 'sea') km.set(s.edge.cable, (km.get(s.edge.cable) ?? 0) + s.km);
  let best: number | null = null;
  let bestKm = -1;
  for (const [c, k] of km) {
    if (k > bestKm) {
      bestKm = k;
      best = c;
    }
  }
  return best;
}

/** Binary min-heap of (node, priority) pairs. */
export class MinHeap {
  private readonly ids: number[] = [];
  private readonly keys: number[] = [];

  get size(): number {
    return this.ids.length;
  }

  push(id: number, key: number): void {
    this.ids.push(id);
    this.keys.push(key);
    let i = this.ids.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if ((this.keys[p] as number) <= key) break;
      this.swap(i, p);
      i = p;
    }
  }

  pop(): [number, number] {
    const id = this.ids[0] as number;
    const key = this.keys[0] as number;
    const lastId = this.ids.pop() as number;
    const lastKey = this.keys.pop() as number;
    if (this.ids.length > 0) {
      this.ids[0] = lastId;
      this.keys[0] = lastKey;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < this.ids.length && (this.keys[l] as number) < (this.keys[m] as number)) m = l;
        if (r < this.ids.length && (this.keys[r] as number) < (this.keys[m] as number)) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return [id, key];
  }

  private swap(a: number, b: number): void {
    const ti = this.ids[a] as number;
    this.ids[a] = this.ids[b] as number;
    this.ids[b] = ti;
    const tk = this.keys[a] as number;
    this.keys[a] = this.keys[b] as number;
    this.keys[b] = tk;
  }
}
