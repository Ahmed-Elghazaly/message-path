import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import type { LandSnapshot, NetworkSnapshot } from '../src/core/networkData.ts';
import { BACKBONE, EXTRA_ACCESS, HUBS } from '../src/data/hubs.ts';
import { MEASURED } from '../src/data/measured.ts';

const snap = JSON.parse(readFileSync('src/data/network.json', 'utf8')) as NetworkSnapshot;
const land = JSON.parse(readFileSync('src/data/land.json', 'utf8')) as LandSnapshot;
const report = JSON.parse(readFileSync('data/build-report.json', 'utf8')) as {
  cablesSkipped: unknown[];
  landingSnapKm: { max: number };
  scale: { applied: number };
  land: { hubsWithoutAccess: string[] };
};

describe('curated data', () => {
  it('has unique hubs with sane coordinates and named exchanges', () => {
    const ids = new Set(HUBS.map((x) => x.id));
    expect(ids.size).toBe(HUBS.length);
    for (const x of HUBS) {
      expect(Math.abs(x.lat)).toBeLessThan(90);
      expect(Math.abs(x.lon)).toBeLessThanOrEqual(180);
      expect(x.cc).toMatch(/^[A-Z]{2}$/);
      if (x.id !== 'honolulu') expect(x.ixps.length).toBeGreaterThan(0);
    }
  });

  it('only links hubs that exist, once each', () => {
    const ids = new Set(HUBS.map((x) => x.id));
    const seen = new Set<string>();
    for (const [a, b] of BACKBONE) {
      expect(ids.has(a) && ids.has(b)).toBe(true);
      const k = [a, b].sort().join('|');
      expect(seen.has(k)).toBe(false);
      seen.add(k);
    }
    for (const [h] of EXTRA_ACCESS) expect(ids.has(h)).toBe(true);
    for (const m of MEASURED) expect(ids.has(m.a) && ids.has(m.b)).toBe(true);
  });
});

describe('built network snapshot', () => {
  it('has consistent arrays', () => {
    const n = snap.nodes.id.length;
    expect(snap.nodes.name).toHaveLength(n);
    expect(snap.nodes.kind).toHaveLength(n);
    expect(snap.nodes.coords).toHaveLength(2 * n);
    const k = snap.sea.from.length;
    expect(snap.sea.to).toHaveLength(k);
    expect(snap.sea.offset).toHaveLength(k + 1);
    expect(snap.sea.offset[k]).toBe(snap.sea.coords.length / 2);
    for (let i = 0; i < k; i++) {
      expect((snap.sea.offset[i + 1] as number) - (snap.sea.offset[i] as number)).toBeGreaterThanOrEqual(2);
      expect(snap.sea.from[i]).toBeLessThan(n);
      expect(snap.sea.to[i]).toBeLessThan(n);
    }
    for (const c of snap.cables) for (const l of c.landings) expect(snap.nodes.kind[l]).toBe('landing');
  });

  it('keeps every coordinate on the globe', () => {
    const s = snap.meta.coordScale;
    for (let i = 0; i < snap.nodes.coords.length; i += 2) {
      expect(Math.abs((snap.nodes.coords[i] as number) / s)).toBeLessThanOrEqual(180);
      expect(Math.abs((snap.nodes.coords[i + 1] as number) / s)).toBeLessThanOrEqual(90);
    }
  });

  it('scales cables only within the plausible range', () => {
    for (const c of snap.cables) {
      expect(c.scale).toBeGreaterThanOrEqual(0.75);
      expect(c.scale).toBeLessThanOrEqual(2);
      if (c.scale !== 1) expect(c.lengthKm).not.toBeNull();
    }
    expect(report.scale.applied).toBeGreaterThan(400);
  });

  it('snaps every landing station to its cable within 30 km', () => {
    expect(report.landingSnapKm.max).toBeLessThan(30);
    expect(report.cablesSkipped.length).toBeLessThanOrEqual(2);
  });

  it('links every hub to the coast except Delhi, which has a backbone link', () => {
    expect(report.land.hubsWithoutAccess).toEqual(['hub:delhi']);
  });

  it('ships a land outline', () => {
    expect(land.polygons.length).toBeGreaterThan(500);
  });
});
