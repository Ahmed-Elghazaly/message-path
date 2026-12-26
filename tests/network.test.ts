import { describe, expect, it } from 'vitest';

import { cablesUsed, longestCable, MinHeap } from '../src/core/network.ts';
import { fibreMs, vacuumMs } from '../src/core/physics.ts';
import { HUBS } from '../src/data/hubs.ts';
import { MEASURED } from '../src/data/measured.ts';
import { hubIndex, realNetwork, toyNetwork } from './helpers.ts';

const OPTS = { includePlanned: false, detour: 1.2 };

describe('MinHeap', () => {
  it('pops in priority order', () => {
    const h = new MinHeap();
    const keys = [5, 3, 9, 1, 7, 2, 8, 2, 0, 6];
    keys.forEach((k, i) => {
      h.push(i, k);
    });
    const out: number[] = [];
    while (h.size) out.push(h.pop()[1]);
    expect(out).toEqual([...keys].sort((a, b) => a - b));
  });
});

describe('routing on a toy network', () => {
  const net = toyNetwork();

  it('scales drawn cable lengths to the official length', () => {
    expect(net.sea[0]?.km).toBeCloseTo(1100, 9);
  });

  it('ignores planned cables unless asked', () => {
    const p = net.shortestPath(0, 3, OPTS);
    expect(p?.steps.map((s) => s.edge.kind)).toEqual(['sea', 'sea', 'land']);
    expect(p?.km).toBeCloseTo(1100 + 1100 + 120, 6);
    expect(p?.ms).toBeCloseTo(fibreMs(2320), 9);
    const q = net.shortestPath(0, 3, { ...OPTS, includePlanned: true });
    expect(q && cablesUsed(q)).toEqual([1]);
  });

  it('applies the detour factor to overland links only', () => {
    const p = net.shortestPath(2, 3, { ...OPTS, detour: 1.5 });
    expect(p?.km).toBeCloseTo(150, 9);
  });

  it('avoids cables on request and reports no route when cut off', () => {
    expect(net.shortestPath(0, 3, { ...OPTS, avoidCables: new Set([0]) })).toBeNull();
  });

  it('finds the longest cable of a path', () => {
    const p = net.shortestPath(0, 3, OPTS);
    expect(p && longestCable(p)).toBe(0);
  });
});

describe('routing on the real snapshot', () => {
  const net = realNetwork();

  it('connects every city to London and to Sydney', () => {
    for (const hub of HUBS) {
      for (const target of ['london', 'sydney']) {
        if (hub.id === target) continue;
        const p = net.shortestPath(hubIndex(net, hub.id), hubIndex(net, target), OPTS);
        expect(p, `${hub.id} to ${target}`).not.toBeNull();
      }
    }
  });

  it('never beats light in a vacuum along the straight line', () => {
    for (const a of ['cairo', 'tokyo', 'sao-paulo', 'johannesburg', 'seattle']) {
      for (const b of ['london', 'singapore', 'auckland', 'miami']) {
        const p = net.shortestPath(hubIndex(net, a), hubIndex(net, b), OPTS);
        if (!p) throw new Error('no path');
        const direct = net.directKm(hubIndex(net, a), hubIndex(net, b));
        expect(p.km).toBeGreaterThanOrEqual(direct);
        expect(p.ms).toBeGreaterThan(vacuumMs(direct) * 1.4);
      }
    }
  });

  it('stays below every real measured ping, and not absurdly far below', () => {
    for (const m of MEASURED) {
      const p = net.shortestPath(hubIndex(net, m.a), hubIndex(net, m.b), OPTS);
      if (!p) throw new Error('no path');
      const rtt = 2 * p.ms;
      expect(rtt, `${m.a}-${m.b}`).toBeLessThan(m.rttMs);
      expect(rtt, `${m.a}-${m.b}`).toBeGreaterThan(m.rttMs * 0.6);
    }
  });

  it('finds the known low-latency London to New York route near 58 to 60 ms round trip', () => {
    const p = net.shortestPath(hubIndex(net, 'london'), hubIndex(net, 'new-york'), OPTS);
    expect(p).not.toBeNull();
    if (!p) return;
    expect(2 * p.ms).toBeGreaterThan(55);
    expect(2 * p.ms).toBeLessThan(62);
    expect(cablesUsed(p).map((c) => net.cables[c]?.name)).toContain('EXA Express');
  });

  it('returns distinct alternatives, each no faster than the first', () => {
    const alts = net.alternatives(hubIndex(net, 'cairo'), hubIndex(net, 'sydney'), OPTS, 3);
    expect(alts.length).toBe(3);
    const sigs = alts.map((p) => cablesUsed(p).join(','));
    expect(new Set(sigs).size).toBe(3);
    for (const p of alts) expect(p.ms).toBeGreaterThanOrEqual((alts[0]?.ms ?? 0) - 1e-9);
  });

  it('only changes cable at landing stations, never at a branching unit', () => {
    const p = net.shortestPath(hubIndex(net, 'frankfurt'), hubIndex(net, 'singapore'), OPTS);
    if (!p) throw new Error('no path');
    for (let i = 1; i < p.steps.length; i++) {
      const a = p.steps[i - 1];
      const b = p.steps[i];
      if (a?.edge.kind === 'sea' && b?.edge.kind === 'sea' && a.edge.cable !== b.edge.cable) {
        expect(net.nodes[a.to]?.kind).not.toBe('branch');
      }
    }
  });
});
