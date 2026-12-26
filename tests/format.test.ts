import { describe, expect, it } from 'vitest';

import { bytes, count, km, ms, percent, times, us } from '../src/app/format.ts';
import { formatFactor, playbackSpeeds } from '../src/app/playback.ts';

describe('format', () => {
  it('formats with precision that suits the size', () => {
    expect(ms(0.123)).toBe('0.12 ms');
    expect(ms(4.84)).toBe('4.8 ms');
    expect(ms(58.46)).toBe('58.5 ms');
    expect(ms(170.8)).toBe('171 ms');
    expect(us(0.00001)).toBe('0.01 µs');
    expect(us(0.071)).toBe('71 µs');
    expect(km(17441.4)).toBe('17,441 km');
    expect(bytes(1)).toBe('1 byte');
    expect(bytes(1500)).toBe('1,500 bytes');
    expect(count(12345)).toBe('12,345');
    expect(percent(0.205)).toBe('21%');
    expect(times(1.234)).toBe('1.2×');
  });
});

describe('playback speeds', () => {
  it('fits the whole trip into a fixed screen time', () => {
    const s = playbackSpeeds(100);
    expect(s.normal.screenPerReal).toBeCloseTo(150, 9);
    expect(s.slow.screenPerReal).toBeCloseTo(300, 9);
    expect(s.real.screenPerReal).toBe(1);
    expect(s.normal.label).toBe('Slowed down 150 times');
  });

  it('rounds the slow-down to two significant figures', () => {
    expect(formatFactor(512.3)).toBe('510');
    expect(formatFactor(1834)).toBe('1,800');
    expect(formatFactor(42)).toBe('42');
  });
});
