import { normalizeLonDelta, type LonLat } from '../core/geodesy.ts';

/** Where the globe is looking: the point at the centre of the view and the zoom. */
export interface View {
  lon: number;
  lat: number;
  zoom: number;
}

export const ZOOM_RANGE = [0.8, 12] as const;
export const LAT_LIMIT = 80;

export function clampView(v: View): View {
  return {
    lon: normalizeLonDelta(v.lon),
    lat: Math.max(-LAT_LIMIT, Math.min(LAT_LIMIT, v.lat)),
    zoom: Math.max(ZOOM_RANGE[0], Math.min(ZOOM_RANGE[1], v.zoom)),
  };
}

/**
 * Moves `v` a fraction `k` (0..1) of the way towards `target`, taking the
 * short way round in longitude.
 */
export function approach(v: View, target: View, k: number): View {
  return clampView({
    lon: v.lon + normalizeLonDelta(target.lon - v.lon) * k,
    lat: v.lat + (target.lat - v.lat) * k,
    zoom: v.zoom * Math.pow(target.zoom / v.zoom, k),
  });
}

/** Smoothing factor for an exponential approach with time constant `tauMs` over `dtMs`. */
export function smoothing(dtMs: number, tauMs: number): number {
  return 1 - Math.exp(-Math.max(0, dtMs) / Math.max(1, tauMs));
}

/** View that fits a set of points: centred on their mean direction, zoomed so they fit. */
export function fitView(points: readonly LonLat[]): View {
  if (points.length === 0) return { lon: 0, lat: 20, zoom: 1 };
  let x = 0;
  let y = 0;
  let z = 0;
  const R = Math.PI / 180;
  for (const [lon, lat] of points) {
    x += Math.cos(lat * R) * Math.cos(lon * R);
    y += Math.cos(lat * R) * Math.sin(lon * R);
    z += Math.sin(lat * R);
  }
  const n = Math.hypot(x, y, z) || 1;
  const c: LonLat = [Math.atan2(y, x) / R, Math.asin(z / n) / R];
  // Largest angular distance from the centre decides the zoom.
  let maxAng = 0;
  for (const p of points) {
    const cosd =
      Math.sin(c[1] * R) * Math.sin(p[1] * R) +
      Math.cos(c[1] * R) * Math.cos(p[1] * R) * Math.cos((p[0] - c[0]) * R);
    maxAng = Math.max(maxAng, Math.acos(Math.max(-1, Math.min(1, cosd))));
  }
  // On an orthographic globe a point at angle a from the centre sits sin(a) radii out.
  const reach = maxAng >= Math.PI / 2 ? 1 : Math.sin(maxAng);
  const zoom = reach < 0.05 ? 6 : Math.min(6, Math.max(0.9, 0.85 / reach));
  return clampView({ lon: c[0], lat: c[1], zoom });
}
