import { truncateGraphemes, type IpVersion } from '../core/packet.ts';
import { DEFAULT_OVERLAND_DETOUR } from '../core/physics.ts';

/** Everything needed to reproduce a view, kept in the URL hash so a journey can be shared. */
export interface AppState {
  from: string;
  to: string;
  message: string;
  includePlanned: boolean;
  detour: number;
  ip: IpVersion;
  route: number;
}

export const DEFAULT_STATE: AppState = {
  from: 'cairo',
  to: 'sydney',
  message: 'Hello from the other side of the world!',
  includePlanned: false,
  detour: DEFAULT_OVERLAND_DETOUR,
  ip: 6,
  route: 0,
};

export const MAX_MESSAGE = 500;
export const DETOUR_RANGE = [1, 2] as const;

export function parseHash(hash: string, validHub: (id: string) => boolean): AppState {
  const s: AppState = { ...DEFAULT_STATE };
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const from = params.get('from');
  const to = params.get('to');
  if (from && validHub(from)) s.from = from;
  if (to && validHub(to) && to !== s.from) s.to = to;
  if (s.to === s.from) s.to = DEFAULT_STATE.from === s.from ? DEFAULT_STATE.to : DEFAULT_STATE.from;
  const msg = params.get('msg');
  if (msg !== null) s.message = truncateGraphemes(msg, MAX_MESSAGE);
  s.includePlanned = params.get('planned') === '1';
  const d = Number(params.get('detour'));
  if (params.has('detour') && Number.isFinite(d)) {
    s.detour = Math.min(DETOUR_RANGE[1], Math.max(DETOUR_RANGE[0], d));
  }
  s.ip = params.get('ip') === '4' ? 4 : 6;
  const r = Number(params.get('route'));
  s.route = Number.isInteger(r) && r >= 0 && r < 3 ? r : 0;
  return s;
}

export function toHash(s: AppState): string {
  const p = new URLSearchParams();
  p.set('from', s.from);
  p.set('to', s.to);
  if (s.message !== DEFAULT_STATE.message) p.set('msg', s.message);
  if (s.includePlanned) p.set('planned', '1');
  if (s.detour !== DEFAULT_OVERLAND_DETOUR) p.set('detour', String(s.detour));
  if (s.ip !== 6) p.set('ip', String(s.ip));
  if (s.route !== 0) p.set('route', String(s.route));
  return `#${p.toString()}`;
}
