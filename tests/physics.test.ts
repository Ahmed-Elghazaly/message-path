import { describe, expect, it } from 'vitest';

import {
  C_FIBRE_KM_S,
  C_VACUUM_KM_S,
  DEFAULT_OVERLAND_DETOUR,
  FIBRE_GROUP_INDEX,
  fibreMs,
  serializationMs,
  vacuumMs,
} from '../src/core/physics.ts';

describe('physics', () => {
  it('uses the exact SI speed of light and the Corning SMF-28 Ultra group index', () => {
    expect(C_VACUUM_KM_S).toBe(299_792.458);
    expect(FIBRE_GROUP_INDEX).toBe(1.4682);
    expect(C_FIBRE_KM_S).toBeCloseTo(204_190.48, 2);
  });

  it('takes about 4.9 microseconds per kilometre of fibre', () => {
    expect(fibreMs(1)).toBeCloseTo(0.0048974, 6);
    expect(fibreMs(1000)).toBeCloseTo(4.8974, 3);
    expect(vacuumMs(299_792.458)).toBeCloseTo(1000, 9);
  });

  it('clocks bytes onto a link', () => {
    expect(serializationMs(125, 1e9)).toBeCloseTo(0.001, 12);
  });

  it('defaults the overland detour to the 20% median from Bozkurt et al.', () => {
    expect(DEFAULT_OVERLAND_DETOUR).toBe(1.2);
  });
});
