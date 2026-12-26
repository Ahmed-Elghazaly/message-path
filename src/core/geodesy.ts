/**
 * Distances and paths on the Earth.
 *
 * Lengths of cable segments and overland links are measured on the WGS 84
 * ellipsoid with Vincenty's inverse formula, which is accurate to well under a
 * millimetre for the distances used here. Interpolation for drawing uses the
 * sphere, which is all a map needs.
 */

export type LonLat = readonly [lon: number, lat: number];

/** WGS 84 semi-major axis in kilometres. */
export const WGS84_A = 6378.137;
/** WGS 84 flattening. */
export const WGS84_F = 1 / 298.257223563;
/** Mean Earth radius (IUGG) in kilometres, used for spherical shortcuts. */
export const MEAN_RADIUS_KM = 6371.0088;

const RAD = Math.PI / 180;

/** Great-circle distance on the mean sphere, in kilometres. */
export function haversineKm(a: LonLat, b: LonLat): number {
  const p1 = a[1] * RAD;
  const p2 = b[1] * RAD;
  const dp = p2 - p1;
  const dl = (b[0] - a[0]) * RAD;
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * MEAN_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Geodesic distance on the WGS 84 ellipsoid (Vincenty 1975, inverse problem),
 * in kilometres. Falls back to the spherical distance scaled to the ellipsoid
 * in the rare nearly-antipodal cases where the iteration does not converge.
 */
export function geodesicKm(a: LonLat, b: LonLat): number {
  if (a[0] === b[0] && a[1] === b[1]) return 0;
  const f = WGS84_F;
  const aAxis = WGS84_A;
  const bAxis = aAxis * (1 - f);
  const L = normalizeLonDelta(b[0] - a[0]) * RAD;
  const U1 = Math.atan((1 - f) * Math.tan(a[1] * RAD));
  const U2 = Math.atan((1 - f) * Math.tan(b[1] * RAD));
  const sinU1 = Math.sin(U1);
  const cosU1 = Math.cos(U1);
  const sinU2 = Math.sin(U2);
  const cosU2 = Math.cos(U2);

  let lambda = L;
  for (let i = 0; i < 200; i++) {
    const sinLambda = Math.sin(lambda);
    const cosLambda = Math.cos(lambda);
    const sinSigma = Math.sqrt((cosU2 * sinLambda) ** 2 + (cosU1 * sinU2 - sinU1 * cosU2 * cosLambda) ** 2);
    if (sinSigma === 0) return 0;
    const cosSigma = sinU1 * sinU2 + cosU1 * cosU2 * cosLambda;
    const sigma = Math.atan2(sinSigma, cosSigma);
    const sinAlpha = (cosU1 * cosU2 * sinLambda) / sinSigma;
    const cosSqAlpha = 1 - sinAlpha * sinAlpha;
    const cos2SigmaM = cosSqAlpha === 0 ? 0 : cosSigma - (2 * sinU1 * sinU2) / cosSqAlpha;
    const C = (f / 16) * cosSqAlpha * (4 + f * (4 - 3 * cosSqAlpha));
    const prev = lambda;
    lambda =
      L +
      (1 - C) *
        f *
        sinAlpha *
        (sigma + C * sinSigma * (cos2SigmaM + C * cosSigma * (-1 + 2 * cos2SigmaM * cos2SigmaM)));
    if (Math.abs(lambda - prev) < 1e-12) {
      const uSq = (cosSqAlpha * (aAxis * aAxis - bAxis * bAxis)) / (bAxis * bAxis);
      const A = 1 + (uSq / 16384) * (4096 + uSq * (-768 + uSq * (320 - 175 * uSq)));
      const B = (uSq / 1024) * (256 + uSq * (-128 + uSq * (74 - 47 * uSq)));
      const deltaSigma =
        B *
        sinSigma *
        (cos2SigmaM +
          (B / 4) *
            (cosSigma * (-1 + 2 * cos2SigmaM * cos2SigmaM) -
              (B / 6) * cos2SigmaM * (-3 + 4 * sinSigma * sinSigma) * (-3 + 4 * cos2SigmaM * cos2SigmaM)));
      return bAxis * A * (sigma - deltaSigma);
    }
  }
  return haversineKm(a, b);
}

/** Length of a polyline along the ellipsoid, in kilometres. */
export function polylineKm(points: readonly LonLat[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += geodesicKm(points[i - 1] as LonLat, points[i] as LonLat);
  }
  return total;
}

/** Wraps a longitude difference into [-180, 180). */
export function normalizeLonDelta(d: number): number {
  return ((((d + 180) % 360) + 360) % 360) - 180;
}

/** Wraps a longitude into [-180, 180). */
export function normalizeLon(lon: number): number {
  return normalizeLonDelta(lon);
}

function toVec(p: LonLat): [number, number, number] {
  const lon = p[0] * RAD;
  const lat = p[1] * RAD;
  return [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
}

function fromVec(v: readonly [number, number, number]): LonLat {
  const [x, y, z] = v;
  return [Math.atan2(y, x) / RAD, Math.atan2(z, Math.hypot(x, y)) / RAD];
}

/** Point a fraction `t` of the way along the great circle from `a` to `b`. */
export function interpolateGreatCircle(a: LonLat, b: LonLat, t: number): LonLat {
  if (a[0] === b[0] && a[1] === b[1]) return [a[0], a[1]];
  const va = toVec(a);
  const vb = toVec(b);
  const dot = va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2];
  const cross = Math.hypot(
    va[1] * vb[2] - va[2] * vb[1],
    va[2] * vb[0] - va[0] * vb[2],
    va[0] * vb[1] - va[1] * vb[0],
  );
  // atan2 of the cross and dot products stays accurate for tiny angles, where acos does not.
  const omega = Math.atan2(cross, dot);
  if (omega < 1e-12) return [a[0], a[1]];
  const s = Math.sin(omega);
  const k1 = Math.sin((1 - t) * omega) / s;
  const k2 = Math.sin(t * omega) / s;
  return fromVec([k1 * va[0] + k2 * vb[0], k1 * va[1] + k2 * vb[1], k1 * va[2] + k2 * vb[2]]);
}

/**
 * Samples the great circle from `a` to `b` so that consecutive points are at
 * most `stepKm` apart. Includes both end points.
 */
export function sampleGreatCircle(a: LonLat, b: LonLat, stepKm: number): LonLat[] {
  const d = haversineKm(a, b);
  const n = Math.max(1, Math.ceil(d / stepKm));
  const out: LonLat[] = [];
  for (let i = 0; i <= n; i++) out.push(interpolateGreatCircle(a, b, i / n));
  return out;
}
