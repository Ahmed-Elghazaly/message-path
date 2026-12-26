import { readFileSync } from 'node:fs';

import { Network } from '../src/core/network.ts';
import type { NetworkSnapshot } from '../src/core/networkData.ts';

let cached: Network | null = null;

/** The real bundled network, parsed once per test file. */
export function realNetwork(): Network {
  cached ??= new Network(JSON.parse(readFileSync('src/data/network.json', 'utf8')) as NetworkSnapshot);
  return cached;
}

export function hubIndex(net: Network, id: string): number {
  const n = net.node(`hub:${id}`);
  if (!n) throw new Error(`no hub ${id}`);
  return n.index;
}

/**
 * A tiny hand-made network: A --(cable 0, via a branching unit)--> C, with a
 * planned shortcut cable 1 A-C and an overland link C-D.
 *
 *   A(0,0) --- U(10,0) --- C(20,0) ---land--- D(21,0)
 *     \________ cable 1 (planned) ________/
 */
export function toyNetwork(): Network {
  const S = 1e4;
  const snap: NetworkSnapshot = {
    meta: { source: 'test', snapshot: 'test', builtWith: 'test', coordScale: S },
    nodes: {
      id: ['lp:a', 'bu:x:1', 'lp:c', 'hub:d', 'lp:b'],
      name: ['A', 'Branch', 'C', 'D', 'B'],
      kind: ['landing', 'branch', 'landing', 'hub', 'landing'],
      country: ['X', null, 'X', 'X', 'X'],
      coords: [0, 0, 10 * S, 0, 20 * S, 0, 21 * S, 0, 10 * S, 5 * S],
    },
    cables: [
      {
        id: 'x',
        name: 'Cable X',
        lengthKm: 2000,
        drawnKm: 2000,
        scale: 1.1,
        rfsYear: 2010,
        rfs: '2010',
        planned: false,
        owners: 'Owner',
        suppliers: null,
        url: null,
        landings: [0, 2, 4],
      },
      {
        id: 'y',
        name: 'Cable Y',
        lengthKm: 1500,
        drawnKm: 1500,
        scale: 1,
        rfsYear: 2024,
        rfs: '2024',
        planned: true,
        owners: null,
        suppliers: null,
        url: null,
        landings: [0, 2],
      },
    ],
    sea: {
      from: [0, 1, 1, 0],
      to: [1, 2, 4, 2],
      cable: [0, 0, 0, 1],
      drawnKm: [1000, 1000, 600, 1500],
      offset: [0, 2, 4, 6, 8],
      coords: [0, 0, 10 * S, 0, 10 * S, 0, 20 * S, 0, 10 * S, 0, 10 * S, 5 * S, 0, 0, 20 * S, 0],
    },
    land: { from: [2], to: [3], geodesicKm: [100], kind: ['access'] },
  };
  return new Network(snap);
}
