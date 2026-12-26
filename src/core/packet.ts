/**
 * What a short message turns into on the wire. Header sizes are fixed by the
 * protocol standards cited next to each one; the choices (TLS 1.3 with
 * AES-GCM, TCP without options, Ethernet framing) are named in the UI.
 */

export type IpVersion = 4 | 6;

export interface Layer {
  readonly name: string;
  readonly bytes: number;
  readonly note: string;
  readonly ref: string;
}

export interface PacketPlan {
  readonly textBytes: number;
  readonly characters: number;
  readonly layers: readonly Layer[];
  /** Bytes in one IP packet (IP header through payload) for a single-packet message. */
  readonly ipPacketBytes: number;
  /** Bytes on an Ethernet wire, including preamble and inter-frame gap. */
  readonly wireBytes: number;
  readonly packets: number;
  readonly ipVersion: IpVersion;
}

/** IPv4 header without options (RFC 791). */
export const IPV4_HEADER = 20;
/** IPv6 fixed header (RFC 8200). */
export const IPV6_HEADER = 40;
/** TCP header without options (RFC 9293). */
export const TCP_HEADER = 20;
/** TLS 1.3 record header (RFC 8446 section 5.1). */
export const TLS_RECORD_HEADER = 5;
/** TLS 1.3 inner content type byte (RFC 8446 section 5.2). */
export const TLS_CONTENT_TYPE = 1;
/** AES-GCM authentication tag (RFC 5116 / RFC 8446). */
export const AEAD_TAG = 16;
/** Ethernet II header (14) plus frame check sequence (4), IEEE 802.3. */
export const ETHERNET_FRAME = 18;
/** Preamble and start delimiter (8) plus minimum inter-frame gap (12), IEEE 802.3. */
export const ETHERNET_WIRE_EXTRA = 20;
/** Minimum Ethernet payload; shorter packets are padded (IEEE 802.3). */
export const ETHERNET_MIN_PAYLOAD = 46;
/** Standard Ethernet MTU. */
export const MTU = 1500;

/** User-perceived characters (grapheme clusters), so an emoji with a skin tone counts as one. */
export function graphemeCount(text: string): number {
  return graphemes(text).length;
}

/** Cuts text to at most `max` user-perceived characters without splitting one. */
export function truncateGraphemes(text: string, max: number): string {
  const g = graphemes(text);
  return g.length <= max ? text : g.slice(0, max).join('');
}

function graphemes(text: string): string[] {
  const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  return Array.from(seg.segment(text), (s) => s.segment);
}

export function utf8Length(text: string): number {
  return new TextEncoder().encode(text).length;
}

export function planPacket(text: string, ipVersion: IpVersion = 6): PacketPlan {
  const textBytes = utf8Length(text);
  const ip = ipVersion === 6 ? IPV6_HEADER : IPV4_HEADER;
  const tlsOverhead = TLS_RECORD_HEADER + TLS_CONTENT_TYPE + AEAD_TAG;
  const maxSegment = MTU - ip - TCP_HEADER;
  const maxText = maxSegment - tlsOverhead;
  const packets = Math.max(1, Math.ceil(textBytes / maxText));
  const firstText = Math.min(textBytes, maxText);
  const ipPacketBytes = ip + TCP_HEADER + tlsOverhead + firstText;
  const wireBytes = Math.max(ipPacketBytes, ETHERNET_MIN_PAYLOAD) + ETHERNET_FRAME + ETHERNET_WIRE_EXTRA;
  const layers: Layer[] = [
    { name: 'Your text', bytes: firstText, note: 'UTF-8 encoded', ref: 'RFC 3629' },
    {
      name: 'Encryption (TLS 1.3)',
      bytes: tlsOverhead,
      note: '5-byte record header, 1-byte type, 16-byte AES-GCM tag',
      ref: 'RFC 8446',
    },
    { name: 'TCP', bytes: TCP_HEADER, note: 'ports, sequence numbers, checksum', ref: 'RFC 9293' },
    {
      name: ipVersion === 6 ? 'IPv6' : 'IPv4',
      bytes: ip,
      note: 'source and destination addresses, hop limit',
      ref: ipVersion === 6 ? 'RFC 8200' : 'RFC 791',
    },
  ];
  return {
    textBytes,
    characters: graphemeCount(text),
    layers,
    ipPacketBytes,
    wireBytes,
    packets,
    ipVersion,
  };
}
