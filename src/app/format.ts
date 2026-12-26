/** Number formatting shared by the panels. */

const nf0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function km(x: number): string {
  return `${nf0.format(Math.round(x))} km`;
}

/** Milliseconds with a precision that suits the size: 0.12 ms, 4.8 ms, 58.5 ms, 143 ms. */
export function ms(x: number): string {
  if (x < 1) return `${nf2.format(x)} ms`;
  if (x < 100) return `${nf1.format(x)} ms`;
  return `${nf0.format(Math.round(x))} ms`;
}

/** Microseconds for tiny durations: 0.43 µs, 71 µs. */
export function us(xMs: number): string {
  const v = xMs * 1000;
  return v < 10 ? `${nf2.format(v)} µs` : `${nf0.format(Math.round(v))} µs`;
}

export function bytes(n: number): string {
  return `${nf0.format(n)} ${n === 1 ? 'byte' : 'bytes'}`;
}

export function count(n: number): string {
  return nf0.format(n);
}

export function percent(ratio: number): string {
  return `${nf0.format(Math.round(ratio * 100))}%`;
}

/** "×1.6" style ratio. */
export function times(ratio: number): string {
  return `${nf1.format(ratio)}×`;
}
