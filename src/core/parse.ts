/** Parses a length such as "1,234 km" into 1234. Returns null for anything else. */
export function parseLengthKm(s: string | null): number | null {
  if (!s) return null;
  const m = /^([\d,.]+)\s*km$/i.exec(s.trim());
  if (!m?.[1]) return null;
  const n = Number(m[1].replace(/,/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
}
