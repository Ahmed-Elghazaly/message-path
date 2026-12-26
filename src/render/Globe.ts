import { geoDistance, geoGraticule10, geoOrthographic, geoPath, type GeoPermissibleObjects } from 'd3-geo';

import { sampleGreatCircle, type LonLat } from '../core/geodesy.ts';
import { pointAlong, positionAt, travelledPoints, type Journey } from '../core/journey.ts';
import type { Network } from '../core/network.ts';
import type { LandSnapshot } from '../core/networkData.ts';
import { C_FIBRE_KM_S } from '../core/physics.ts';
import { approach, clampView, fitView, smoothing, type View } from './camera.ts';
import { cableGeometry, landGeometry, type CableLayers } from './geometry.ts';
import { PALETTE } from './palette.ts';

export type Pick = { kind: 'cable'; cable: number } | { kind: 'node'; node: number } | null;

export interface Insets {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const HALF_PI = Math.PI / 2;

/**
 * The interactive globe: an orthographic projection drawn on a 2D canvas with
 * d3-geo. Owns the view and pointer handling; the app tells it what to show.
 */
export class Globe {
  view: View = { lon: 30, lat: 15, zoom: 1 };
  /** When true the view glides after the message. */
  follow = true;
  onUserMove: (() => void) | null = null;
  onPick: ((p: Pick) => void) | null = null;

  private readonly ctx: CanvasRenderingContext2D;
  private readonly proj = geoOrthographic().clipAngle(90).precision(0.4);
  private readonly path;
  private readonly land: GeoPermissibleObjects;
  private layers: CableLayers;
  private journey: Journey | null = null;
  private alternatives: Journey[] = [];
  private timeMs = 0;
  private selectedCable: number | null = null;
  private includePlanned = false;
  private target: View | null = null;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private insets: Insets = { left: 0, right: 0, top: 0, bottom: 0 };
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private dragStart: { x: number; y: number; view: View; moved: boolean } | null = null;
  private pinchStart: { dist: number; zoom: number } | null = null;
  private readonly stars: [number, number, number][] = [];
  private readonly reducedMotion: boolean;
  private dirty = true;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly net: Network,
    landSnap: LandSnapshot,
  ) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');
    this.ctx = ctx;
    this.path = geoPath(this.proj, ctx);
    this.land = landGeometry(landSnap);
    this.layers = cableGeometry(net);
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // A fixed, seeded star field so screenshots are reproducible.
    let seed = 7;
    const rnd = (): number => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 260; i++) this.stars.push([rnd(), rnd(), rnd()]);
    this.bindInput();
  }

  setInsets(insets: Insets): void {
    this.insets = insets;
    this.dirty = true;
  }

  setIncludePlanned(v: boolean): void {
    this.includePlanned = v;
    this.dirty = true;
  }

  setJourney(j: Journey | null, alternatives: Journey[] = []): void {
    this.journey = j;
    this.alternatives = alternatives;
    this.dirty = true;
  }

  setTime(ms: number): void {
    this.timeMs = ms;
    this.dirty = true;
  }

  setSelectedCable(c: number | null): void {
    this.selectedCable = c;
    this.dirty = true;
  }

  /** Glide to show the whole journey. */
  showWhole(): void {
    const j = this.journey;
    if (!j) return;
    // Sample evenly by travel time (so by distance) rather than by drawn vertex,
    // which bunch up along coasts.
    const pts: LonLat[] = [];
    for (let k = 0; k <= 64; k++) pts.push(positionAt(j, (j.ms * k) / 64).ll);
    this.flyTo(fitView(pts));
  }

  /** Glide to a point, keeping the zoom unless one is given. */
  flyTo(v: Partial<View> & { lon: number; lat: number }): void {
    this.target = clampView({ zoom: this.view.zoom, ...v });
    if (this.reducedMotion) {
      this.view = this.target;
      this.target = null;
    }
    this.dirty = true;
  }

  zoomBy(f: number): void {
    const base = this.target ?? this.view;
    this.target = clampView({ ...base, zoom: base.zoom * f });
    this.dirty = true;
  }

  resize(): void {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.width = r.width;
    this.height = r.height;
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
    this.dirty = true;
  }

  /** Advances camera motion and redraws if anything changed. */
  frame(dtMs: number): void {
    if (this.follow && this.journey && !this.dragStart && !this.reducedMotion) {
      const p = positionAt(this.journey, this.timeMs).ll;
      const k = smoothing(dtMs, 450);
      this.view = approach(this.view, { lon: p[0], lat: p[1], zoom: this.target?.zoom ?? this.view.zoom }, k);
      if (this.target) {
        this.view = { ...this.view, zoom: approach(this.view, this.target, smoothing(dtMs, 300)).zoom };
        if (Math.abs(this.view.zoom - this.target.zoom) < 0.002) this.target = null;
      }
      this.dirty = true;
    } else if (this.target) {
      this.view = approach(this.view, this.target, smoothing(dtMs, 260));
      const done =
        Math.abs(this.view.zoom - this.target.zoom) < 0.002 &&
        Math.abs(this.view.lat - this.target.lat) < 0.01 &&
        Math.abs(((this.view.lon - this.target.lon + 540) % 360) - 180) < 0.01;
      if (done) {
        this.view = this.target;
        this.target = null;
      }
      this.dirty = true;
    }
    if (this.dirty) this.draw();
    this.dirty = false;
  }

  // -------------------------------------------------------------------------
  // Drawing
  // -------------------------------------------------------------------------

  private radius(): number {
    const w = this.width - this.insets.left - this.insets.right;
    const h = this.height - this.insets.top - this.insets.bottom;
    return Math.max(60, Math.min(w, h) * 0.44) * this.view.zoom;
  }

  private centre(): [number, number] {
    const w = this.width - this.insets.left - this.insets.right;
    const h = this.height - this.insets.top - this.insets.bottom;
    return [this.insets.left + w / 2, this.insets.top + h / 2];
  }

  private visible(p: LonLat): boolean {
    return geoDistance(p as [number, number], [this.view.lon, this.view.lat]) < HALF_PI - 0.01;
  }

  private draw(): void {
    const { ctx } = this;
    const r = this.radius();
    const [cx, cy] = this.centre();
    this.proj.rotate([-this.view.lon, -this.view.lat]).scale(r).translate([cx, cy]);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);

    // Stars
    ctx.fillStyle = PALETTE.star;
    for (const [sx, sy, sb] of this.stars) {
      const x = sx * this.width;
      const y = sy * this.height;
      if (Math.hypot(x - cx, y - cy) < r + 2) continue;
      ctx.globalAlpha = 0.25 + sb * 0.55;
      ctx.fillRect(x, y, sb > 0.85 ? 1.6 : 1, sb > 0.85 ? 1.6 : 1);
    }
    ctx.globalAlpha = 1;

    // Atmosphere and ocean
    const glow = ctx.createRadialGradient(cx, cy, r * 0.92, cx, cy, r * 1.12);
    glow.addColorStop(0, PALETTE.atmosphere);
    glow.addColorStop(1, 'rgba(60,130,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.12, 0, Math.PI * 2);
    ctx.fill();
    const ocean = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
    ocean.addColorStop(0, PALETTE.oceanLight);
    ocean.addColorStop(1, PALETTE.oceanDark);
    ctx.fillStyle = ocean;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // Graticule
    ctx.beginPath();
    this.path(geoGraticule10());
    ctx.strokeStyle = PALETTE.graticule;
    ctx.lineWidth = 0.6;
    ctx.stroke();

    // Land
    ctx.beginPath();
    this.path(this.land);
    ctx.fillStyle = PALETTE.land;
    ctx.fill();
    ctx.strokeStyle = PALETTE.coast;
    ctx.lineWidth = 0.6;
    ctx.stroke();

    const hasRoute = this.journey !== null;
    const lw = Math.min(2.2, 0.7 + this.view.zoom * 0.15);

    // All cables
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (this.includePlanned) {
      ctx.beginPath();
      this.path(this.layers.planned);
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = hasRoute ? PALETTE.plannedDim : PALETTE.planned;
      ctx.lineWidth = lw;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.beginPath();
    this.path(this.layers.active);
    ctx.strokeStyle = hasRoute ? PALETTE.cableDim : PALETTE.cable;
    ctx.lineWidth = lw;
    ctx.stroke();

    if (this.selectedCable !== null) {
      const g = this.layers.byCable[this.selectedCable];
      if (g) {
        ctx.beginPath();
        this.path(g);
        ctx.strokeStyle = PALETTE.selected;
        ctx.lineWidth = lw + 1.6;
        ctx.shadowColor = PALETTE.selected;
        ctx.shadowBlur = 10;
        ctx.stroke();
        ctx.shadowBlur = 0;
      }
    }

    // Landing stations once zoomed in
    if (this.view.zoom >= 2.2) {
      ctx.fillStyle = PALETTE.landing;
      for (const n of this.net.nodes) {
        if (n.kind !== 'landing' || !this.visible(n.ll)) continue;
        const p = this.proj(n.ll as [number, number]);
        if (!p) continue;
        ctx.beginPath();
        ctx.arc(p[0], p[1], 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (this.journey) this.drawJourney(this.journey, lw);
    this.drawHubs();
  }

  private drawJourney(j: Journey, lw: number): void {
    const { ctx } = this;
    // Straight line for comparison
    ctx.beginPath();
    this.path({
      type: 'LineString',
      coordinates: sampleGreatCircle(j.from.ll, j.to.ll, 200) as [number, number][],
    });
    ctx.setLineDash([2, 6]);
    ctx.strokeStyle = PALETTE.straight;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.setLineDash([]);

    // Other routes, faint
    for (const alt of this.alternatives) {
      ctx.beginPath();
      for (const l of alt.legs)
        this.path({ type: 'LineString', coordinates: l.points as [number, number][] });
      ctx.strokeStyle = PALETTE.alternative;
      ctx.lineWidth = lw;
      ctx.stroke();
    }

    // Whole route, then the travelled part on top
    ctx.beginPath();
    for (const l of j.legs) this.path({ type: 'LineString', coordinates: l.points as [number, number][] });
    ctx.strokeStyle = PALETTE.routeAhead;
    ctx.lineWidth = lw + 0.8;
    ctx.stroke();

    const pos = positionAt(j, this.timeMs);
    ctx.beginPath();
    j.legs.forEach((l, i) => {
      if (i < pos.leg) this.path({ type: 'LineString', coordinates: l.points as [number, number][] });
      else if (i === pos.leg) {
        this.path({
          type: 'LineString',
          coordinates: travelledPoints(l, pos.progress) as [number, number][],
        });
      }
    });
    ctx.strokeStyle = PALETTE.route;
    ctx.lineWidth = lw + 1.4;
    ctx.shadowColor = PALETTE.route;
    ctx.shadowBlur = 12;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Stops
    for (const s of j.stops) {
      if (!this.visible(s.node.ll)) continue;
      const p = this.proj(s.node.ll as [number, number]);
      if (!p) continue;
      const reached = this.timeMs >= s.arriveMs;
      ctx.beginPath();
      ctx.arc(p[0], p[1], s.node.kind === 'hub' ? 4 : 3, 0, Math.PI * 2);
      ctx.fillStyle = reached ? PALETTE.route : PALETTE.stopAhead;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = PALETTE.oceanDark;
      ctx.stroke();
    }

    // The message itself, with a short trail
    const leg = j.legs[pos.leg];
    if (leg && this.visible(pos.ll)) {
      const p = this.proj(pos.ll as [number, number]);
      if (p) {
        const trail = 6;
        for (let k = trail; k >= 1; k--) {
          // Each trail dot is 0.1 ms of travel behind the last (about 20 km of fibre).
          const f = Math.max(0, pos.progress - (k * 0.1 * C_FIBRE_KM_S) / 1000 / Math.max(1, leg.km));
          const q = this.proj(pointAlong(leg, f) as [number, number]);
          if (!q) continue;
          ctx.beginPath();
          ctx.arc(q[0], q[1], 2.2 + (trail - k) * 0.35, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255, 214, 120, ${0.08 + (trail - k) * 0.05})`;
          ctx.fill();
        }
        const halo = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], 18);
        halo.addColorStop(0, 'rgba(255, 236, 180, 0.95)');
        halo.addColorStop(0.35, 'rgba(255, 190, 80, 0.45)');
        halo.addColorStop(1, 'rgba(255, 160, 40, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(p[0], p[1], 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(p[0], p[1], 3.4, 0, Math.PI * 2);
        ctx.fillStyle = '#fffaf0';
        ctx.fill();
      }
    }
  }

  private drawHubs(): void {
    const { ctx } = this;
    const j = this.journey;
    ctx.font = '600 12px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.textBaseline = 'middle';
    for (const n of this.net.nodes) {
      if (n.kind !== 'hub' || !this.visible(n.ll)) continue;
      const p = this.proj(n.ll as [number, number]);
      if (!p) continue;
      const isEnd = j !== null && (n.index === j.from.index || n.index === j.to.index);
      ctx.beginPath();
      ctx.arc(p[0], p[1], isEnd ? 5 : 2.6, 0, Math.PI * 2);
      ctx.fillStyle = isEnd ? PALETTE.route : PALETTE.hub;
      ctx.fill();
      if (isEnd || this.view.zoom >= 1.7) {
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(4, 10, 24, 0.85)';
        ctx.strokeText(n.name, p[0] + 7, p[1]);
        ctx.fillStyle = isEnd ? PALETTE.label : PALETTE.labelMuted;
        ctx.fillText(n.name, p[0] + 7, p[1]);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Picking
  // -------------------------------------------------------------------------

  /** The cable or place under a screen point, if any. */
  pick(x: number, y: number): Pick {
    let bestNode = -1;
    let bestNodeD = 12;
    for (const n of this.net.nodes) {
      if (n.kind === 'branch' || !this.visible(n.ll)) continue;
      if (n.kind === 'landing' && this.view.zoom < 2.2) continue;
      const p = this.proj(n.ll as [number, number]);
      if (!p) continue;
      const d = Math.hypot(p[0] - x, p[1] - y);
      if (d < bestNodeD) {
        bestNodeD = d;
        bestNode = n.index;
      }
    }
    if (bestNode >= 0) return { kind: 'node', node: bestNode };

    let bestCable = -1;
    let bestD = 8;
    for (const e of this.net.sea) {
      if (!this.includePlanned && this.net.cables[e.cable]?.planned) continue;
      let prev: [number, number] | null = null;
      for (const ll of e.points) {
        if (!this.visible(ll)) {
          prev = null;
          continue;
        }
        const p = this.proj(ll as [number, number]);
        if (!p) {
          prev = null;
          continue;
        }
        if (prev) {
          const d = segDist(x, y, prev, p);
          if (d < bestD) {
            bestD = d;
            bestCable = e.cable;
          }
        }
        prev = p;
      }
    }
    return bestCable >= 0 ? { kind: 'cable', cable: bestCable } : null;
  }

  // -------------------------------------------------------------------------
  // Input
  // -------------------------------------------------------------------------

  private bindInput(): void {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 1) {
        this.dragStart = { x: e.clientX, y: e.clientY, view: { ...this.view }, moved: false };
      } else if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
        this.pinchStart = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: this.view.zoom };
        this.dragStart = null;
      }
    });
    c.addEventListener('pointermove', (e) => {
      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pinchStart && this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        this.view = clampView({ ...this.view, zoom: this.pinchStart.zoom * (d / this.pinchStart.dist) });
        this.target = null;
        this.userMoved();
        return;
      }
      const s = this.dragStart;
      if (!s) return;
      const dx = e.clientX - s.x;
      const dy = e.clientY - s.y;
      if (!s.moved && Math.hypot(dx, dy) < 4) return;
      s.moved = true;
      const degPerPx = 57.3 / this.radius();
      this.view = clampView({
        lon: s.view.lon - dx * degPerPx,
        lat: s.view.lat + dy * degPerPx,
        zoom: this.view.zoom,
      });
      this.target = null;
      this.userMoved();
    });
    const end = (e: PointerEvent): void => {
      const s = this.dragStart;
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinchStart = null;
      if (s && !s.moved && e.type === 'pointerup') {
        const r = c.getBoundingClientRect();
        this.onPick?.(this.pick(e.clientX - r.left, e.clientY - r.top));
      }
      if (this.pointers.size === 0) this.dragStart = null;
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const base = this.target ?? this.view;
        this.target = clampView({ ...base, zoom: base.zoom * Math.exp(-e.deltaY * 0.0015) });
        this.dirty = true;
      },
      { passive: false },
    );
    c.addEventListener('keydown', (e) => {
      const step = 8 / this.view.zoom;
      const base = this.target ?? this.view;
      let v: View | null = null;
      if (e.key === 'ArrowLeft') v = { ...base, lon: base.lon - step };
      else if (e.key === 'ArrowRight') v = { ...base, lon: base.lon + step };
      else if (e.key === 'ArrowUp') v = { ...base, lat: base.lat + step };
      else if (e.key === 'ArrowDown') v = { ...base, lat: base.lat - step };
      else if (e.key === '+' || e.key === '=') v = { ...base, zoom: base.zoom * 1.25 };
      else if (e.key === '-' || e.key === '_') v = { ...base, zoom: base.zoom / 1.25 };
      if (!v) return;
      e.preventDefault();
      this.target = clampView(v);
      this.userMoved();
    });
  }

  private userMoved(): void {
    this.dirty = true;
    if (this.follow) {
      this.follow = false;
      this.onUserMove?.();
    }
  }
}

function segDist(x: number, y: number, a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((x - a[0]) * dx + (y - a[1]) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(a[0] + t * dx - x, a[1] + t * dy - y);
}
