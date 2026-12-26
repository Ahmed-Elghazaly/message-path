/**
 * Playback speeds. A trip across the world takes a tenth of a second, so the
 * animation is slowed down; each speed is defined by how long the whole trip
 * takes on screen, and "real" plays it in real time.
 */
export type Speed = 'slow' | 'normal' | 'fast' | 'real';

export interface SpeedInfo {
  /** Screen milliseconds per real millisecond. */
  readonly screenPerReal: number;
  readonly label: string;
}

const SCREEN_SECONDS: Record<Exclude<Speed, 'real'>, number> = { slow: 30, normal: 15, fast: 6 };

export function playbackSpeeds(journeyMs: number): Record<Speed, SpeedInfo> {
  const out = {} as Record<Speed, SpeedInfo>;
  for (const k of Object.keys(SCREEN_SECONDS) as (keyof typeof SCREEN_SECONDS)[]) {
    const factor = (SCREEN_SECONDS[k] * 1000) / Math.max(0.001, journeyMs);
    out[k] = { screenPerReal: factor, label: `Slowed down ${formatFactor(factor)} times` };
  }
  out.real = { screenPerReal: 1, label: 'Real speed: blink and you miss it' };
  return out;
}

export function formatFactor(f: number): string {
  // Round to 2 significant figures so the number reads as an approximation.
  const digits = Math.max(0, Math.floor(Math.log10(f)) - 1);
  const r = Math.round(f / 10 ** digits) * 10 ** digits;
  return new Intl.NumberFormat('en-US').format(r);
}
