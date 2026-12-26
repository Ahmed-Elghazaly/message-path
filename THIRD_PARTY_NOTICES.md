# Third-party notices

The code in this repository is MIT-licensed (see [LICENSE](LICENSE)). It bundles the following library and
data, each under its own terms.

## Library (shipped in the app bundle)

| Package                                | Version | Licence | Used for                                             |
| -------------------------------------- | ------- | ------- | ---------------------------------------------------- |
| [d3-geo](https://github.com/d3/d3-geo) | 3.1.2   | ISC     | Orthographic projection, clipping, drawing to canvas |

d3-geo is © 2010-2026 Mike Bostock, ISC licence: "Permission to use, copy, modify, and/or distribute this
software for any purpose with or without fee is hereby granted, provided that the above copyright notice
and this permission notice appear in all copies." Its own notices for code derived from other projects are
in its package.

## Data

### Submarine cables (`data/source/open-undersea-cable-map/`, `src/data/network.json`)

Cable routes, landing points, lengths, owners, suppliers, service dates and websites are from the
**TeleGeography Submarine Cable Map** (https://www.submarinecablemap.com), © TeleGeography, as last
released under the **Creative Commons Attribution-NonCommercial-ShareAlike 3.0 Unported** licence
(https://creativecommons.org/licenses/by-nc-sa/3.0/) in late 2022, obtained from Steve Song's **Open
Undersea Cable Map** (https://github.com/stevesong/open_undersea_cable_map).

`src/data/network.json` is an adaptation of that data (merged, snapped to landing points, scaled to
official lengths, combined with modelled overland links; see docs/DATA.md). Under the ShareAlike terms it
is licensed under CC BY-NC-SA 3.0 as well. **Neither the data nor a build of the app that includes it may
be used commercially.** The full licence text is in `data/source/open-undersea-cable-map/LICENSE`.

### Land and cities (`src/data/land.json`, `src/data/hubs.ts`)

Made with **Natural Earth** (https://www.naturalearthdata.com): 1:50m land and 1:10m populated places,
public domain.

### Facts cited, not copied

- Internet exchange names per city: checked against the **Internet Society Pulse IXP Tracker**
  (https://pulse.internetsociety.org/en/ixp-tracker/), 20 December 2026.
- Round-trip times for eight city pairs: **WonderNetwork Global Ping Statistics**
  (https://wondernetwork.com/pings), 20 December 2026.
- Fibre group index 1.4682 at 1550 nm: **Corning SMF-28 Ultra Optical Fiber Product Information, PI-1424**,
  February 2024.
- Overland fibre about 20% longer than the straight line: Bozkurt, Aqeel, Bhattacherjee, Chandrasekaran,
  Godfrey, Laughlin, Maggs and Singla, **"Dissecting Latency in the Internet's Fiber Infrastructure"**,
  arXiv:1811.10737, 2018.
- EXA Express (Hibernia Express) latency of under 58.95 ms between Equinix LD4 and NY4: Hibernia Networks,
  announced September 2015, reported by Submarine Networks (submarinenetworks.com).
