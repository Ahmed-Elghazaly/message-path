import { bytes, count, km, ms, times, us } from '../app/format.ts';
import type { Journey, Leg } from '../core/journey.ts';
import { INITIAL_HOP_LIMIT } from '../core/journey.ts';
import type { NetNode, Network } from '../core/network.ts';
import type { CableRecord } from '../core/networkData.ts';
import type { PacketPlan } from '../core/packet.ts';
import { serializationMs } from '../core/physics.ts';
import type { Hub } from '../data/hubs.ts';
import type { Measured } from '../data/measured.ts';
import { h } from './dom.ts';

/** Snapshot year: cables are "in service" relative to the late-2022 data. */
export const SNAPSHOT_YEAR = 2022;

export function fact(label: string, value: string, hint?: string): HTMLElement {
  return h(
    'div',
    { class: 'fact' },
    h('dt', { text: label }),
    h('dd', { text: value }),
    hint ? h('small', { text: hint }) : null,
  );
}

export function summaryView(j: Journey, measured: Measured | undefined, detour: number): HTMLElement {
  const rtt = j.ms * 2;
  const facts = h(
    'dl',
    { class: 'facts' },
    fact('Fibre path', km(j.km)),
    fact('Straight line', km(j.directKm)),
    fact('Light in vacuum, straight line', ms(j.vacuumMs), 'one way, the physical limit'),
    fact('Path is longer by', times(j.km / Math.max(1, j.directKm)), 'than the straight line'),
    fact('Stops with routers', count(j.stops.length)),
    fact('Undersea cables', count(j.cables.length)),
  );
  const measuredEl = measured
    ? h(
        'p',
        { class: 'measured', 'data-testid': 'measured' },
        h('strong', { text: `Real ping: ${ms(measured.rttMs)} round trip. ` }),
        `Lowest average WonderNetwork measured between its ${measured.page.replace('/', ' and ')} servers (late Nov to 20 Dec 2026). The model's ${ms(rtt)} is the time for light alone; the rest is equipment, queues and less direct routes.`,
      )
    : h(
        'p',
        { class: 'measured muted' },
        'Real pings are higher than this: they add the home and mobile networks at each end, routers, queues, and routes that are less direct than the fastest one.',
      );
  return h(
    'div',
    { class: 'summary' },
    h('p', { class: 'eyebrow', text: `${j.from.name} to ${j.to.name}` }),
    h(
      'p',
      { class: 'big' },
      h('span', { class: 'big-num', 'data-testid': 'one-way', text: ms(j.ms) }),
      h('span', { class: 'big-label', text: 'one way, light in fibre' }),
    ),
    h('p', { class: 'rtt', text: `Round trip ${ms(rtt)}` }),
    facts,
    measuredEl,
    h('p', {
      class: 'muted small',
      text: `Overland stretches are modelled as ${times(detour)} the straight line. Cable lengths are the drawn routes scaled to each system's official length.`,
    }),
  );
}

export function packetView(plan: PacketPlan, journey: Journey): HTMLElement {
  const total = plan.layers.reduce((a, l) => a + l.bytes, 0);
  const bar = h('div', {
    class: 'layer-bar',
    role: 'img',
    'aria-label': 'How the packet is built, by bytes',
  });
  const legend = h('ul', { class: 'layer-legend' });
  plan.layers.forEach((l, i) => {
    const seg = h('span', { class: `layer l${i}`, title: `${l.name}: ${bytes(l.bytes)}` });
    seg.style.flexGrow = String(Math.max(l.bytes, total * 0.03));
    bar.append(seg);
    legend.append(
      h(
        'li',
        {},
        h('span', { class: `swatch l${i}` }),
        h('b', { text: l.name }),
        ` ${bytes(l.bytes)} · ${l.note} (${l.ref})`,
      ),
    );
  });
  const routerHops = journey.stops.length;
  const sendMs = serializationMs(plan.wireBytes, 100e9);
  const envelope = plan.ipPacketBytes / Math.max(1, plan.layers[0]?.bytes ?? 1);
  const lines: (string | HTMLElement)[] = [
    `Your ${count(plan.characters)}-character message is ${bytes(plan.textBytes)} of UTF-8 text. `,
    plan.packets === 1
      ? `Wrapped for the trip it becomes one ${count(plan.ipPacketBytes)}-byte IPv${plan.ipVersion} packet, ${times(envelope)} the size of the text. `
      : `It is too long for one packet, so it is split into ${count(plan.packets)} packets of up to 1,500 bytes; the first is ${bytes(plan.ipPacketBytes)}. `,
  ];
  return h(
    'div',
    { class: 'packet' },
    h('p', {}, ...lines),
    bar,
    legend,
    h('p', {
      class: 'small',
      text: `Hop limit starts at ${INITIAL_HOP_LIMIT} and each router lowers it by one, so the packet can never loop forever. This model passes ${count(routerHops)} router stops; real paths have several routers per city, so a real packet arrives with less left.`,
    }),
    h('p', {
      class: 'small muted',
      text: `Clocking the ${count(plan.wireBytes)}-byte Ethernet frame onto a 100 Gb/s link takes ${us(sendMs)}. Almost all of the delay is the distance itself.`,
    }),
  );
}

function legTitle(net: Network, leg: Leg): string {
  if (leg.kind === 'sea' && leg.cable !== null) return (net.cables[leg.cable] as CableRecord).name;
  if (leg.landKind === 'backbone') return 'Overland backbone (modelled)';
  if (leg.landKind === 'access') return 'Overland fibre to the coast (modelled)';
  return 'Overland link between landing stations (modelled)';
}

function stopLabel(n: NetNode, hubs: ReadonlyMap<string, Hub>): string {
  if (n.kind === 'hub') {
    const hub = hubs.get(n.id.slice(4));
    const ix = hub?.ixps.length ? hub.ixps.slice(0, 2).join(', ') : 'carrier hotels and data centres';
    return `${n.name}, ${hub?.country ?? ''}: ${ix}`;
  }
  return `${n.name}: cable landing station`;
}

/**
 * The hop-by-hop list. Each stop and each leg is a button so it can be
 * reached by keyboard; `onSeek` jumps the animation there.
 */
export function stopsView(
  net: Network,
  j: Journey,
  hubs: ReadonlyMap<string, Hub>,
  onSeek: (msAt: number) => void,
  onCable: (cable: number) => void,
): HTMLOListElement {
  const ol = h('ol', { class: 'stops', id: 'stops' });
  j.stops.forEach((s, i) => {
    ol.append(
      h(
        'li',
        { class: `stop kind-${s.node.kind}`, 'data-ms': s.arriveMs },
        h(
          'button',
          { type: 'button', class: 'stop-btn', 'data-seek': s.arriveMs },
          h('span', { class: 'time', text: ms(s.arriveMs) }),
          h('span', { class: 'what', text: stopLabel(s.node, hubs) }),
        ),
      ),
    );
    const leg = j.legs[i];
    if (!leg) return;
    const c = leg.cable !== null ? (net.cables[leg.cable] as CableRecord) : null;
    const detail =
      leg.kind === 'sea'
        ? `${km(leg.km)} undersea · ${ms(leg.ms)}${c?.rfsYear ? ` · in service since ${c.rfsYear}` : ''}${c?.planned ? ' · planned in 2022' : ''}`
        : `${km(leg.km)} (${km(leg.directKm)} straight) · ${ms(leg.ms)}`;
    ol.append(
      h(
        'li',
        { class: `leg kind-${leg.kind}`, 'data-ms': leg.startMs },
        h(
          'button',
          {
            type: 'button',
            class: 'leg-btn',
            'data-seek': leg.startMs,
            'data-cable': leg.cable ?? undefined,
          },
          h('span', { class: 'leg-title', text: legTitle(net, leg) }),
          h('span', { class: 'leg-detail', text: detail }),
        ),
      ),
    );
  });
  ol.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('button');
    if (!btn) return;
    const seek = Number(btn.dataset.seek);
    if (Number.isFinite(seek)) onSeek(seek);
    if (btn.dataset.cable !== undefined) onCable(Number(btn.dataset.cable));
  });
  return ol;
}

export function cableCard(net: Network, cable: number, onRoute: Leg[]): HTMLElement {
  const c = net.cables[cable] as CableRecord;
  const status = c.planned
    ? `Planned in late 2022${c.rfs ? `, expected ${c.rfs}` : ''}. It may be in service by now; the snapshot cannot say.`
    : `In service since ${c.rfs ?? 'an unknown date'} (as of late 2022).`;
  const landings = c.landings.map((i) => net.nodes[i]?.name ?? '').filter(Boolean);
  const routeKm = onRoute.reduce((a, l) => a + l.km, 0);
  const lengthText =
    c.lengthKm !== null
      ? `${km(c.lengthKm)} official; ${km(c.drawnKm)} as drawn on the map${c.scale !== 1 ? `, so drawn lengths are scaled by ${c.scale.toFixed(3)}` : ', which is too far off to scale, so drawn lengths are used'}`
      : `${km(c.drawnKm)} as drawn (no official length in the data)`;
  return h(
    'div',
    {},
    h('h2', { id: 'card-title', text: c.name }),
    h('p', { class: 'small', text: status }),
    h(
      'dl',
      { class: 'facts one' },
      fact('Length', lengthText),
      routeKm > 0
        ? fact('On this route', `${km(routeKm)}, ${ms(onRoute.reduce((a, l) => a + l.ms, 0))}`)
        : null,
      fact('Owners', c.owners ?? 'Not listed'),
      fact('Built by', c.suppliers ?? 'Not listed'),
      fact(
        `Landing stations (${count(landings.length)})`,
        landings.slice(0, 12).join(' · ') + (landings.length > 12 ? ' …' : ''),
      ),
    ),
    c.url && /^https?:\/\//.test(c.url)
      ? h(
          'p',
          { class: 'small' },
          h('a', { href: c.url, target: '_blank', rel: 'noopener noreferrer', text: 'Operator website' }),
        )
      : null,
    h('p', {
      class: 'small muted',
      text: 'Data: TeleGeography Submarine Cable Map, late 2022 release (CC BY-NC-SA 3.0).',
    }),
  );
}

export function nodeCard(net: Network, node: NetNode, hub: Hub | undefined): HTMLElement {
  if (node.kind === 'hub') {
    return h(
      'div',
      {},
      h('h2', { id: 'card-title', text: `${node.name}, ${hub?.country ?? ''}` }),
      h('p', {
        class: 'small',
        text: hub?.ixps.length
          ? `Internet exchanges here include ${hub.ixps.join(', ')}. Networks connect to each other at exchanges like these and in private links in the same buildings.`
          : 'No public internet exchange is listed here in the reference used; networks meet in its carrier hotels and data centres.',
      }),
      hub?.coordNote ? h('p', { class: 'small muted', text: hub.coordNote }) : null,
      h(
        'div',
        { class: 'card-actions' },
        h('button', {
          type: 'button',
          class: 'btn',
          'data-use': 'from',
          'data-hub': hub?.id ?? '',
          text: 'Send from here',
        }),
        h('button', {
          type: 'button',
          class: 'btn',
          'data-use': 'to',
          'data-hub': hub?.id ?? '',
          text: 'Send here',
        }),
      ),
    );
  }
  const cables = net.cables.map((c, i) => ({ c, i })).filter(({ c }) => c.landings.includes(node.index));
  return h(
    'div',
    {},
    h('h2', { id: 'card-title', text: node.name }),
    h('p', {
      class: 'small',
      text: `Cable landing station. ${count(cables.length)} cable${cables.length === 1 ? '' : 's'} come ashore here:`,
    }),
    h(
      'ul',
      { class: 'cable-list' },
      ...cables.map(({ c, i }) =>
        h(
          'li',
          {},
          h('button', {
            type: 'button',
            class: 'linkish',
            'data-cable': i,
            text: `${c.name}${c.planned ? ' (planned in 2022)' : ''}`,
          }),
        ),
      ),
    ),
  );
}
