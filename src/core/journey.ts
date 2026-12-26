import { geodesicKm, interpolateGreatCircle, sampleGreatCircle, type LonLat } from './geodesy.ts';
import type { LandKind } from './networkData.ts';
import type { NetNode, Network, Path } from './network.ts';
import { fibreMs, vacuumMs } from './physics.ts';

/** A stretch of the journey on one cable, or one overland link. */
export interface Leg {
  readonly kind: 'sea' | 'land';
  readonly from: NetNode;
  readonly to: NetNode;
  /** Cable index for sea legs. */
  readonly cable: number | null;
  readonly landKind: LandKind | null;
  /** Fibre length, km. */
  readonly km: number;
  /** Straight-line distance between the leg's ends, km. */
  readonly directKm: number;
  readonly ms: number;
  /** Time the message enters this leg, ms after leaving the first city. */
  readonly startMs: number;
  readonly endMs: number;
  /** Route for drawing and animation. */
  readonly points: readonly LonLat[];
  /** Cumulative fraction of the leg's length at each point (0 to 1). */
  readonly at: readonly number[];
}

/** A place where the message passes through routers: a city or a cable landing station. */
export interface Stop {
  readonly node: NetNode;
  readonly arriveMs: number;
  /**
   * IP hop limit (TTL) after this stop's router has handled the packet,
   * counting one router per stop. Real paths have several routers per city,
   * so a real packet arrives with a lower value.
   */
  readonly hopLimit: number;
}

export interface Journey {
  readonly from: NetNode;
  readonly to: NetNode;
  readonly legs: readonly Leg[];
  readonly stops: readonly Stop[];
  readonly km: number;
  /** One-way time in fibre, ms. */
  readonly ms: number;
  readonly directKm: number;
  /** One-way time for light in vacuum along the straight line, ms. */
  readonly vacuumMs: number;
  readonly cables: readonly number[];
}

/** Initial IP hop limit: 64 is the Linux, Android and macOS default. */
export const INITIAL_HOP_LIMIT = 64;

/**
 * Turns a path into legs and stops. Consecutive pieces of one cable (through
 * branching units, which are passive) become one leg.
 */
export function buildJourney(net: Network, path: Path): Journey {
  const legs: Leg[] = [];
  let t = 0;
  let i = 0;
  const steps = path.steps;
  while (i < steps.length) {
    const s = steps[i];
    if (!s) break;
    const fromNode = net.nodes[s.from] as NetNode;
    if (s.edge.kind === 'sea') {
      const cable = s.edge.cable;
      const pts: LonLat[] = [];
      let km = 0;
      let j = i;
      while (j < steps.length) {
        const sj = steps[j];
        if (sj?.edge.kind !== 'sea' || sj.edge.cable !== cable) break;
        if (j > i && net.nodes[sj.from]?.kind !== 'branch') break;
        const forward = sj.edge.from === sj.from;
        const piece = forward ? sj.edge.points : [...sj.edge.points].reverse();
        for (const p of pts.length ? piece.slice(1) : piece) pts.push(p);
        km += sj.km;
        j++;
      }
      const toNode = net.nodes[(steps[j - 1] as { to: number }).to] as NetNode;
      const ms = fibreMs(km);
      legs.push(makeLeg('sea', fromNode, toNode, cable, null, km, ms, t, pts));
      t += ms;
      i = j;
    } else {
      const toNode = net.nodes[s.to] as NetNode;
      const ms = fibreMs(s.km);
      legs.push(
        makeLeg(
          'land',
          fromNode,
          toNode,
          null,
          s.edge.landKind,
          s.km,
          ms,
          t,
          sampleGreatCircle(fromNode.ll, toNode.ll, 50),
        ),
      );
      t += ms;
      i++;
    }
  }

  const stops: Stop[] = [];
  let hop = INITIAL_HOP_LIMIT;
  const first = net.nodes[path.nodes[0] as number] as NetNode;
  stops.push({ node: first, arriveMs: 0, hopLimit: --hop });
  for (const leg of legs) {
    stops.push({ node: leg.to, arriveMs: leg.endMs, hopLimit: --hop });
  }
  const to = net.nodes[path.nodes[path.nodes.length - 1] as number] as NetNode;

  const directKm = geodesicKm(first.ll, to.ll);
  const cables: number[] = [];
  for (const l of legs) if (l.cable !== null && !cables.includes(l.cable)) cables.push(l.cable);
  return { from: first, to, legs, stops, km: path.km, ms: t, directKm, vacuumMs: vacuumMs(directKm), cables };
}

function makeLeg(
  kind: 'sea' | 'land',
  from: NetNode,
  to: NetNode,
  cable: number | null,
  landKind: LandKind | null,
  km: number,
  ms: number,
  startMs: number,
  points: LonLat[],
): Leg {
  const seg: number[] = [0];
  let total = 0;
  for (let k = 1; k < points.length; k++) {
    total += geodesicKm(points[k - 1] as LonLat, points[k] as LonLat);
    seg.push(total);
  }
  const at = seg.map((d) => (total > 0 ? d / total : 0));
  return {
    kind,
    from,
    to,
    cable,
    landKind,
    km,
    directKm: geodesicKm(from.ll, to.ll),
    ms,
    startMs,
    endMs: startMs + ms,
    points,
    at,
  };
}

/** Where the message is at time `ms` (clamped to the journey). */
export function positionAt(j: Journey, ms: number): { ll: LonLat; leg: number; progress: number } {
  if (j.legs.length === 0) return { ll: j.from.ll, leg: -1, progress: 1 };
  const clamped = Math.max(0, Math.min(j.ms, ms));
  let li = j.legs.findIndex((l) => clamped <= l.endMs);
  if (li < 0) li = j.legs.length - 1;
  const leg = j.legs[li] as Leg;
  const f = leg.ms > 0 ? (clamped - leg.startMs) / leg.ms : 1;
  return { ll: pointAlong(leg, f), leg: li, progress: f };
}

/** Point a fraction `f` of the way along a leg's drawn route. */
export function pointAlong(leg: Leg, f: number): LonLat {
  const pts = leg.points;
  if (pts.length === 1 || f <= 0) return pts[0] as LonLat;
  if (f >= 1) return pts[pts.length - 1] as LonLat;
  let k = 1;
  while (k < leg.at.length - 1 && (leg.at[k] as number) < f) k++;
  const a0 = leg.at[k - 1] as number;
  const a1 = leg.at[k] as number;
  const t = a1 > a0 ? (f - a0) / (a1 - a0) : 0;
  return interpolateGreatCircle(pts[k - 1] as LonLat, pts[k] as LonLat, t);
}

/** The part of a leg's route already travelled at fraction `f`. */
export function travelledPoints(leg: Leg, f: number): LonLat[] {
  const out: LonLat[] = [];
  for (let k = 0; k < leg.points.length; k++) {
    if ((leg.at[k] as number) <= f) out.push(leg.points[k] as LonLat);
    else break;
  }
  out.push(pointAlong(leg, f));
  return out;
}
