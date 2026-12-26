import { describe, expect, it } from 'vitest';

import { graphemeCount, planPacket, truncateGraphemes, utf8Length } from '../src/core/packet.ts';

describe('planPacket', () => {
  it('builds a short IPv6 message from the standard header sizes', () => {
    const p = planPacket('hello', 6);
    expect(p.textBytes).toBe(5);
    expect(p.layers.map((l) => l.bytes)).toEqual([5, 22, 20, 40]);
    expect(p.ipPacketBytes).toBe(87);
    // 87-byte packet + 18 Ethernet header/FCS + 20 preamble and gap.
    expect(p.wireBytes).toBe(125);
    expect(p.packets).toBe(1);
  });

  it('uses the 20-byte IPv4 header and pads to the Ethernet minimum', () => {
    const p = planPacket('', 4);
    expect(p.ipPacketBytes).toBe(20 + 20 + 22);
    expect(p.wireBytes).toBe(62 + 38);
    const tiny = planPacket('a', 4);
    expect(tiny.wireBytes).toBe(63 + 38);
  });

  it('splits text that does not fit in a 1,500-byte packet', () => {
    // IPv6: 1500 - 40 - 20 - 22 = 1418 bytes of text per packet.
    expect(planPacket('x'.repeat(1418), 6).packets).toBe(1);
    expect(planPacket('x'.repeat(1419), 6).packets).toBe(2);
    expect(planPacket('x'.repeat(1419), 6).ipPacketBytes).toBe(1500);
  });
});

describe('text measurement', () => {
  it('counts UTF-8 bytes', () => {
    expect(utf8Length('é')).toBe(2);
    expect(utf8Length('مرحبا')).toBe(10);
    expect(utf8Length('👋🏽')).toBe(8);
  });

  it('counts what people see as characters', () => {
    expect(graphemeCount('👋🏽')).toBe(1);
    expect(graphemeCount('👨‍👩‍👧')).toBe(1);
    expect(graphemeCount('héllo')).toBe(5);
  });

  it('truncates without splitting a character', () => {
    expect(truncateGraphemes('ab👋🏽cd', 3)).toBe('ab👋🏽');
    expect(truncateGraphemes('abc', 5)).toBe('abc');
  });
});
