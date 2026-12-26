/**
 * Real round-trip times between cities, for comparison with the model.
 *
 * Source: WonderNetwork Global Ping Statistics (https://wondernetwork.com/pings),
 * pages read on 20 December 2026. Each value is the lowest average of the
 * 30-ping runs listed on the page for that pair (runs from late November to
 * 20 December 2026). These are measurements between WonderNetwork's servers
 * over whatever route their providers use, so they include equipment,
 * queueing and indirect routing as well as the speed of light.
 */
export interface Measured {
  readonly a: string;
  readonly b: string;
  readonly rttMs: number;
  readonly page: string;
}

export const MEASURED: readonly Measured[] = [
  { a: 'london', b: 'new-york', rttMs: 69.985, page: 'London/New York' },
  { a: 'sydney', b: 'los-angeles', rttMs: 159.485, page: 'Sydney/Los Angeles' },
  { a: 'frankfurt', b: 'singapore', rttMs: 155.242, page: 'Frankfurt/Singapore' },
  { a: 'johannesburg', b: 'london', rttMs: 157.116, page: 'Johannesburg/London' },
  { a: 'tokyo', b: 'los-angeles', rttMs: 99.419, page: 'Tokyo/Los Angeles' },
  { a: 'singapore', b: 'sydney', rttMs: 91.936, page: 'Singapore/Sydney' },
  { a: 'sao-paulo', b: 'miami', rttMs: 106.301, page: 'Sao Paulo/Miami' },
  { a: 'mumbai', b: 'london', rttMs: 126.117, page: 'Mumbai/London' },
];

export function measuredFor(a: string, b: string): Measured | undefined {
  return MEASURED.find((m) => (m.a === a && m.b === b) || (m.a === b && m.b === a));
}
