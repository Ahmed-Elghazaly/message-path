import { describe, expect, it } from 'vitest';

import { DEFAULT_STATE, MAX_MESSAGE, parseHash, toHash } from '../src/app/state.ts';

const valid = (id: string): boolean => ['cairo', 'sydney', 'london', 'tokyo'].includes(id);

describe('URL state', () => {
  it('round-trips a full state', () => {
    const s = {
      from: 'london',
      to: 'tokyo',
      message: 'Hi there & bye',
      includePlanned: true,
      detour: 1.5,
      ip: 4 as const,
      route: 2,
    };
    expect(parseHash(toHash(s), valid)).toEqual(s);
  });

  it('writes only what differs from the defaults', () => {
    expect(toHash(DEFAULT_STATE)).toBe('#from=cairo&to=sydney');
  });

  it('falls back to defaults for unknown or invalid values', () => {
    const s = parseHash('#from=atlantis&to=cairo&detour=9&ip=5&route=7', valid);
    expect(s.from).toBe('cairo');
    expect(s.to).toBe('sydney');
    expect(s.detour).toBe(2);
    expect(s.ip).toBe(6);
    expect(s.route).toBe(0);
  });

  it('never routes a city to itself', () => {
    const s = parseHash('#from=sydney&to=sydney', valid);
    expect(s.from).toBe('sydney');
    expect(s.to).not.toBe('sydney');
  });

  it('limits the message length', () => {
    const s = parseHash(`#msg=${'a'.repeat(MAX_MESSAGE + 50)}`, valid);
    expect(s.message.length).toBe(MAX_MESSAGE);
  });
});
