/**
 * Physical constants and the latency model.
 *
 * Everything here is either an exact definition or comes from a cited
 * measurement; anything that is an assumption is named as one.
 */

/** Speed of light in vacuum, km/s. Exact by definition of the metre (SI, 1983). */
export const C_VACUUM_KM_S = 299_792.458;

/**
 * Effective group index of standard single-mode fibre at 1550 nm.
 * Source: Corning SMF-28 Ultra product information sheet PI-1424 (Feb 2024):
 * 1.4676 at 1310 nm and 1.4682 at 1550 nm. Light pulses travel at c / n_g.
 * Submarine fibres (pure-silica-core, large-area types) have group indices
 * within about half a percent of this.
 */
export const FIBRE_GROUP_INDEX = 1.4682;

/** Speed of a light pulse in fibre, km/s (about 204,190 km/s). */
export const C_FIBRE_KM_S = C_VACUUM_KM_S / FIBRE_GROUP_INDEX;

/**
 * Default ratio of real overland fibre length to straight-line distance.
 * Source: Bozkurt et al., "Dissecting Latency in the Internet's Fiber
 * Infrastructure" (arXiv:1811.10737, 2018): US long-haul conduits are about
 * 20% longer than the line of sight in the median. This is an assumption
 * for every overland link in the model and can be changed in the app.
 */
export const DEFAULT_OVERLAND_DETOUR = 1.2;

/** One-way time in milliseconds for light to cross `km` of fibre. */
export function fibreMs(km: number): number {
  return (km / C_FIBRE_KM_S) * 1000;
}

/** One-way time in milliseconds for light to cross `km` in vacuum. */
export function vacuumMs(km: number): number {
  return (km / C_VACUUM_KM_S) * 1000;
}

/** Time to clock `bytes` onto a link of `bitsPerSecond`, in milliseconds. */
export function serializationMs(bytes: number, bitsPerSecond: number): number {
  return ((bytes * 8) / bitsPerSecond) * 1000;
}
