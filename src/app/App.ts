import { buildJourney, positionAt, type Journey } from '../core/journey.ts';
import { Network, type Path } from '../core/network.ts';
import type { NetworkSnapshot } from '../core/networkData.ts';
import { graphemeCount, planPacket, truncateGraphemes } from '../core/packet.ts';
import { HUBS, type Hub } from '../data/hubs.ts';
import landJson from '../data/land.json';
import { measuredFor } from '../data/measured.ts';
import networkJson from '../data/network.json';
import { Globe, type Pick } from '../render/Globe.ts';
import { byId, clear, h, typed } from '../ui/dom.ts';
import { cableCard, nodeCard, packetView, stopsView, summaryView } from '../ui/panels.ts';
import { ms, times } from './format.ts';
import { playbackSpeeds, type Speed } from './playback.ts';
import { DETOUR_RANGE, MAX_MESSAGE, parseHash, toHash, type AppState } from './state.ts';

const REGIONS: readonly [string, readonly string[]][] = [
  ['Africa', ['EG', 'NG', 'GH', 'SN', 'MA', 'ZA', 'KE', 'TZ', 'DJ', 'AO']],
  [
    'Europe',
    ['GB', 'NL', 'DE', 'FR', 'ES', 'PT', 'IT', 'AT', 'CH', 'SE', 'FI', 'PL', 'GR', 'TR', 'RU', 'IE'],
  ],
  ['Middle East and South Asia', ['AE', 'OM', 'SA', 'IL', 'PK', 'IN', 'LK']],
  ['East and Southeast Asia', ['SG', 'MY', 'ID', 'TH', 'VN', 'PH', 'HK', 'TW', 'KR', 'JP']],
  ['Oceania and the Pacific', ['AU', 'NZ']],
  ['North America', ['US', 'CA', 'MX']],
  ['South America', ['BR', 'AR', 'CL', 'PE', 'CO']],
];

/** Wires the network, the globe and the panels together. */
export class App {
  private readonly net = new Network(networkJson as unknown as NetworkSnapshot);
  private readonly hubs = new Map<string, Hub>(HUBS.map((x) => [x.id, x]));
  private readonly globe: Globe;
  private state: AppState;
  private paths: Path[] = [];
  private journeys: Journey[] = [];
  private journey: Journey | null = null;
  private timeMs = 0;
  private playing = false;
  private speed: Speed = 'normal';
  private lastFrame = 0;
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor() {
    this.globe = new Globe(typed('globe', HTMLCanvasElement), this.net, landJson);
    this.state = parseHash(location.hash, (id) => this.hubs.has(id));
  }

  start(): void {
    this.fillHubSelects();
    this.writeForm();
    this.bindForm();
    this.bindPlayer();
    this.bindCards();
    this.globe.onUserMove = () => {
      this.updateFollowButton();
    };
    this.globe.onPick = (p) => {
      this.showPick(p);
    };
    const onResize = (): void => {
      this.globe.resize();
      this.updateInsets();
    };
    window.addEventListener('resize', onResize);
    // A shared link opened in the same tab only changes the hash.
    window.addEventListener('hashchange', () => {
      if (location.hash === toHash(this.state)) return;
      this.state = parseHash(location.hash, (id) => this.hubs.has(id));
      this.writeForm();
      this.validateEnds();
      this.send(false);
    });
    onResize();
    byId('cable-count').textContent = String(this.net.cables.filter((c) => !c.planned).length);
    this.send(false);
    document.documentElement.dataset.ready = 'true';
    requestAnimationFrame((t) => {
      this.loop(t);
    });
  }

  // -------------------------------------------------------------------------
  // Form
  // -------------------------------------------------------------------------

  private fillHubSelects(): void {
    for (const id of ['from', 'to']) {
      const sel = typed(id, HTMLSelectElement);
      for (const [region, ccs] of REGIONS) {
        const group = h('optgroup', { label: region });
        HUBS.filter((x) => ccs.includes(x.cc))
          .slice()
          .sort((a, b) => a.city.localeCompare(b.city))
          .forEach((x) => {
            group.append(h('option', { value: x.id, text: `${x.city}, ${x.country}` }));
          });
        sel.append(group);
      }
    }
  }

  private writeForm(): void {
    typed('from', HTMLSelectElement).value = this.state.from;
    typed('to', HTMLSelectElement).value = this.state.to;
    typed('message', HTMLTextAreaElement).value = this.state.message;
    typed('planned', HTMLInputElement).checked = this.state.includePlanned;
    typed('detour', HTMLInputElement).value = String(this.state.detour);
    typed(this.state.ip === 4 ? 'ip4' : 'ip6', HTMLInputElement).checked = true;
    this.updateCounter();
    this.updateDetourLabel();
  }

  private readForm(): void {
    const from = typed('from', HTMLSelectElement).value;
    const to = typed('to', HTMLSelectElement).value;
    this.state = {
      ...this.state,
      from,
      to,
      message: truncateGraphemes(typed('message', HTMLTextAreaElement).value, MAX_MESSAGE),
      includePlanned: typed('planned', HTMLInputElement).checked,
      detour: Math.min(
        DETOUR_RANGE[1],
        Math.max(DETOUR_RANGE[0], Number(typed('detour', HTMLInputElement).value)),
      ),
      ip: typed('ip4', HTMLInputElement).checked ? 4 : 6,
    };
  }

  private bindForm(): void {
    typed('send-form', HTMLFormElement).addEventListener('submit', (e) => {
      e.preventDefault();
      this.readForm();
      this.state.route = 0;
      this.send(true);
    });
    byId('swap').addEventListener('click', () => {
      const f = typed('from', HTMLSelectElement);
      const t = typed('to', HTMLSelectElement);
      [f.value, t.value] = [t.value, f.value];
      this.validateEnds();
    });
    for (const id of ['from', 'to'])
      byId(id).addEventListener('change', () => {
        this.validateEnds();
      });
    byId('message').addEventListener('input', () => {
      this.updateCounter();
    });
    byId('detour').addEventListener('input', () => {
      this.updateDetourLabel();
    });
    // Settings apply at once to the journey on screen.
    for (const id of ['planned', 'detour', 'ip4', 'ip6']) {
      byId(id).addEventListener('change', () => {
        this.readForm();
        this.send(false);
      });
    }
  }

  /** Keeps the journey in the URL so it can be shared. Some sandboxed frames refuse this, which is fine. */
  private writeHash(): void {
    try {
      history.replaceState(null, '', toHash(this.state));
    } catch {
      // The journey still works; it just cannot be shared by link here.
    }
  }

  private validateEnds(): void {
    const same = typed('from', HTMLSelectElement).value === typed('to', HTMLSelectElement).value;
    typed('send', HTMLButtonElement).disabled = same;
    byId('same-city').hidden = !same;
  }

  private updateCounter(): void {
    const n = graphemeCount(typed('message', HTMLTextAreaElement).value);
    byId('counter').textContent = `${n} / ${MAX_MESSAGE}`;
  }

  private updateDetourLabel(): void {
    const v = Number(typed('detour', HTMLInputElement).value);
    byId('detour-value').textContent = `${times(v)} straight line${v === 1.2 ? ' (default)' : ''}`;
  }

  // -------------------------------------------------------------------------
  // Routing
  // -------------------------------------------------------------------------

  private send(userAction: boolean): void {
    const a = this.net.node(`hub:${this.state.from}`);
    const b = this.net.node(`hub:${this.state.to}`);
    this.writeHash();
    if (!a || !b || a.index === b.index) return;
    const opts = { includePlanned: this.state.includePlanned, detour: this.state.detour };
    this.paths = this.net.alternatives(a.index, b.index, opts, 3);
    this.journeys = this.paths.map((p) => buildJourney(this.net, p));
    this.globe.setIncludePlanned(this.state.includePlanned);
    if (this.journeys.length === 0) {
      this.journey = null;
      this.globe.setJourney(null);
      byId('journey').hidden = false;
      clear(byId('journey-body'));
      byId('journey-body').append(
        h('p', {
          class: 'warn',
          text: 'No route connects these two cities in this snapshot. Try including planned cables.',
        }),
      );
      return;
    }
    if (this.state.route >= this.journeys.length) this.state.route = 0;
    this.selectRoute(this.state.route, userAction);
  }

  private selectRoute(i: number, play: boolean): void {
    this.state.route = i;
    this.writeHash();
    const j = this.journeys[i];
    if (!j) return;
    this.journey = j;
    this.globe.setJourney(
      j,
      this.journeys.filter((_, k) => k !== i),
    );
    this.globe.setSelectedCable(null);
    byId('card').hidden = true;
    this.renderJourney();
    this.seek(0);
    this.globe.follow = true;
    this.updateFollowButton();
    this.globe.flyTo({ lon: j.from.ll[0], lat: j.from.ll[1], zoom: 1.6 });
    this.setPlaying(play || !this.reducedMotion);
  }

  private renderJourney(): void {
    const j = this.journey;
    if (!j) return;
    byId('journey').hidden = false;
    byId('player').hidden = false;
    const body = byId('journey-body');
    clear(body);
    body.append(summaryView(j, measuredFor(this.state.from, this.state.to), this.state.detour));

    if (this.journeys.length > 1) {
      const tabs = h('div', { class: 'routes', role: 'radiogroup', 'aria-label': 'Routes' });
      this.journeys.forEach((alt, k) => {
        const names = alt.cables
          .map((c) => this.net.cables[c]?.name ?? '')
          .slice(0, 2)
          .join(', ');
        const btn = h(
          'button',
          {
            type: 'button',
            role: 'radio',
            'aria-checked': k === this.state.route ? 'true' : 'false',
            class: 'route-tab',
          },
          h('b', { text: k === 0 ? 'Fastest' : `Option ${k + 1}` }),
          h('span', { text: ms(alt.ms) }),
          h('small', { text: names }),
        );
        btn.addEventListener('click', () => {
          this.selectRoute(k, true);
        });
        tabs.append(btn);
      });
      body.append(h('h2', { class: 'section', text: 'Routes through different cables' }), tabs);
    }

    body.append(
      h('h2', { class: 'section', text: 'Stop by stop' }),
      stopsView(
        this.net,
        j,
        this.hubs,
        (t) => {
          this.seek(t);
          this.globe.follow = true;
          this.updateFollowButton();
        },
        (c) => {
          this.showCable(c);
        },
      ),
      h('h2', { class: 'section', text: 'What actually travels' }),
      packetView(planPacket(this.state.message, this.state.ip), j),
    );
    this.updateInsets();
    const time = typed('time', HTMLInputElement);
    time.max = String(j.ms);
    time.step = 'any';
  }

  // -------------------------------------------------------------------------
  // Playback
  // -------------------------------------------------------------------------

  private bindPlayer(): void {
    byId('play').addEventListener('click', () => {
      if (!this.journey) return;
      if (!this.playing && this.timeMs >= this.journey.ms) this.seek(0);
      this.setPlaying(!this.playing);
    });
    byId('time').addEventListener('input', (e) => {
      this.setPlaying(false);
      this.seek(Number((e.target as HTMLInputElement).value));
    });
    typed('speed', HTMLSelectElement).addEventListener('change', (e) => {
      this.speed = (e.target as HTMLSelectElement).value as Speed;
      this.updateClock();
    });
    byId('follow').addEventListener('click', () => {
      this.globe.follow = !this.globe.follow;
      this.updateFollowButton();
    });
    byId('fit').addEventListener('click', () => {
      this.globe.follow = false;
      this.updateFollowButton();
      this.globe.showWhole();
    });
    byId('zoom-in').addEventListener('click', () => {
      this.globe.zoomBy(1.4);
    });
    byId('zoom-out').addEventListener('click', () => {
      this.globe.zoomBy(1 / 1.4);
    });
    window.addEventListener('keydown', (e) => {
      if (e.key !== ' ' || (e.target as HTMLElement).closest('input, textarea, select, button')) return;
      e.preventDefault();
      byId('play').click();
    });
  }

  private setPlaying(p: boolean): void {
    this.playing = p && this.journey !== null;
    const btn = typed('play', HTMLButtonElement);
    btn.setAttribute('aria-label', this.playing ? 'Pause' : 'Play');
    btn.dataset.state = this.playing ? 'playing' : 'paused';
  }

  private seek(t: number): void {
    const j = this.journey;
    if (!j) return;
    this.timeMs = Math.max(0, Math.min(j.ms, t));
    this.globe.setTime(this.timeMs);
    typed('time', HTMLInputElement).value = String(this.timeMs);
    this.updateClock();
    this.highlightStop();
  }

  private updateClock(): void {
    const j = this.journey;
    if (!j) return;
    const sp = playbackSpeeds(j.ms)[this.speed];
    const done = this.timeMs >= j.ms;
    byId('clock').textContent = done ? `Delivered after ${ms(j.ms)}` : `${ms(this.timeMs)} of ${ms(j.ms)}`;
    byId('slowdown').textContent = sp.label;
    const pos = positionAt(j, this.timeMs);
    const leg = j.legs[pos.leg];
    const where =
      done || !leg
        ? `Arrived in ${j.to.name}`
        : leg.kind === 'sea' && leg.cable !== null
          ? `Under the sea on ${this.net.cables[leg.cable]?.name ?? ''}`
          : `Overland towards ${leg.to.name}`;
    byId('where').textContent = where;
  }

  private highlightStop(): void {
    const list = document.getElementById('stops');
    if (!list) return;
    let current: HTMLElement | null = null;
    for (const li of Array.from(list.children) as HTMLElement[]) {
      const at = Number(li.dataset.ms);
      li.classList.toggle('passed', at <= this.timeMs);
      if (at <= this.timeMs) current = li;
    }
    for (const li of Array.from(list.children)) li.classList.toggle('current', li === current);
  }

  private updateFollowButton(): void {
    const b = byId('follow');
    b.setAttribute('aria-pressed', this.globe.follow ? 'true' : 'false');
  }

  private loop(t: number): void {
    const dt = this.lastFrame ? Math.min(100, t - this.lastFrame) : 16;
    this.lastFrame = t;
    const j = this.journey;
    if (this.playing && j) {
      const sp = playbackSpeeds(j.ms)[this.speed];
      this.seek(this.timeMs + dt / sp.screenPerReal);
      if (this.timeMs >= j.ms) {
        this.setPlaying(false);
        this.updateClock();
      }
    }
    this.globe.frame(dt);
    requestAnimationFrame((n) => {
      this.loop(n);
    });
  }

  // -------------------------------------------------------------------------
  // Cards
  // -------------------------------------------------------------------------

  private bindCards(): void {
    byId('card-close').addEventListener('click', () => {
      byId('card').hidden = true;
      this.globe.setSelectedCable(null);
    });
    byId('card-body').addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('button');
      if (!btn) return;
      if (btn.dataset.cable !== undefined) this.showCable(Number(btn.dataset.cable));
      const hub = btn.dataset.hub;
      if (hub && btn.dataset.use) {
        const which = btn.dataset.use === 'from' ? 'from' : 'to';
        const sel = typed(which, HTMLSelectElement);
        const other = typed(which === 'from' ? 'to' : 'from', HTMLSelectElement);
        // Picking the city at the other end swaps the two ends.
        if (other.value === hub) other.value = sel.value;
        sel.value = hub;
        this.validateEnds();
        byId('card').hidden = true;
        if (!typed('send', HTMLButtonElement).disabled) typed('send-form', HTMLFormElement).requestSubmit();
      }
    });
    byId('about-btn').addEventListener('click', () => {
      typed('about', HTMLDialogElement).showModal();
    });
    byId('about-close').addEventListener('click', () => {
      typed('about', HTMLDialogElement).close();
    });
  }

  private showCable(c: number): void {
    const onRoute = this.journey?.legs.filter((l) => l.cable === c) ?? [];
    this.globe.setSelectedCable(c);
    const body = byId('card-body');
    clear(body);
    body.append(cableCard(this.net, c, onRoute));
    byId('card').hidden = false;
  }

  private showPick(p: Pick): void {
    if (!p) return;
    if (p.kind === 'cable') {
      this.showCable(p.cable);
      return;
    }
    const node = this.net.nodes[p.node];
    if (!node) return;
    this.globe.setSelectedCable(null);
    const body = byId('card-body');
    clear(body);
    body.append(nodeCard(this.net, node, this.hubs.get(node.id.replace(/^hub:/, ''))));
    byId('card').hidden = false;
  }

  /** Keeps the globe centred in the space the panels leave free. */
  private updateInsets(): void {
    const wide = window.innerWidth >= 960;
    const plan = byId('plan').getBoundingClientRect();
    const journey = byId('journey');
    const jr = journey.hidden ? null : journey.getBoundingClientRect();
    const player = byId('player').getBoundingClientRect();
    if (wide) {
      this.globe.setInsets({
        left: plan.right,
        right: jr ? window.innerWidth - jr.left : 0,
        top: 0,
        bottom: player.height + 16,
      });
    } else {
      this.globe.setInsets({ left: 0, right: 0, top: 0, bottom: 0 });
    }
  }
}
