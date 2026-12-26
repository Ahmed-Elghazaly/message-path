/**
 * The compact network snapshot that `scripts/build-network.ts` writes to
 * `src/data/network.json` and the app loads at start-up.
 *
 * Coordinates are stored as integers in units of 1e-4 degrees (about 11 m)
 * to keep the file small. Node and cable references are array indices.
 */

export type NodeKind = 'hub' | 'landing' | 'branch';
/** Overland link kinds: a curated hub-to-hub corridor, a hub to a landing station, or nearby stations. */
export type LandKind = 'backbone' | 'access' | 'local';

export interface CableRecord {
  readonly id: string;
  readonly name: string;
  /** Official system length from the source, km, or null when not given. */
  readonly lengthKm: number | null;
  /** Length of the drawn route in the source geometry, km. */
  readonly drawnKm: number;
  /**
   * Factor applied to drawn segment lengths so the cable adds up to its
   * official length (1 when the official length is missing or implausible).
   */
  readonly scale: number;
  readonly rfsYear: number | null;
  readonly rfs: string | null;
  /** True if the source listed it as planned (not yet in service) in late 2022. */
  readonly planned: boolean;
  readonly owners: string | null;
  readonly suppliers: string | null;
  readonly url: string | null;
  /** Indices of the landing-station nodes this cable connects. */
  readonly landings: readonly number[];
}

export interface NetworkSnapshot {
  readonly meta: {
    readonly source: string;
    readonly snapshot: string;
    readonly builtWith: string;
    readonly coordScale: number;
  };
  readonly nodes: {
    readonly id: readonly string[];
    readonly name: readonly string[];
    readonly kind: readonly NodeKind[];
    readonly country: readonly (string | null)[];
    /** Flat [lon, lat, lon, lat, ...] in 1e-4 degrees. */
    readonly coords: readonly number[];
  };
  readonly cables: readonly CableRecord[];
  readonly sea: {
    readonly from: readonly number[];
    readonly to: readonly number[];
    readonly cable: readonly number[];
    /** Drawn length of this piece, km (multiply by the cable's scale). */
    readonly drawnKm: readonly number[];
    /** Offsets into `coords` (in points); piece i uses points [offset[i], offset[i+1]). */
    readonly offset: readonly number[];
    readonly coords: readonly number[];
  };
  readonly land: {
    readonly from: readonly number[];
    readonly to: readonly number[];
    /** Straight-line (geodesic) distance, km; the app multiplies it by the detour factor. */
    readonly geodesicKm: readonly number[];
    readonly kind: readonly LandKind[];
  };
}

export interface LandSnapshot {
  readonly coordScale: number;
  /** Each polygon is a list of rings; each ring is a flat [lon, lat, ...] list in 1e-4 degrees. */
  readonly polygons: readonly (readonly (readonly number[])[])[];
}
