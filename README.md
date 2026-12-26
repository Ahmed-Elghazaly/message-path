# Path of a message

**[Open the live site](https://ahmed-elghazaly.github.io/message-path/)**

Pick two cities, type a message and send it. A 3D globe follows that one message stop by stop: across town
to the coast, into a real undersea cable, through landing stations and branching units, and out the other
side of the world. Every stretch is timed by the speed of light in glass, so you can see exactly where the
milliseconds go, and compare the result with real measured pings.

It runs entirely in the browser: no server, no API keys, no tracking, and no network requests at all. The
cable network ships with the app.

| Following the message (Cairo to Sydney) | The whole route, with the straight line for comparison |
| --------------------------------------- | ------------------------------------------------------ |
| ![](docs/images/hero.jpg)               | ![](docs/images/whole-route.jpg)                       |

| Real facts for every cable      | What actually travels: the packet, byte by byte | On a phone                 |
| ------------------------------- | ----------------------------------------------- | -------------------------- |
| ![](docs/images/cable-card.jpg) | ![](docs/images/packet.jpg)                     | ![](docs/images/phone.jpg) |

_Screenshots are real renders of the production build in headless Chromium (`scripts/screenshots.mjs`)._

---

## Contents

- [What it does](#what-it-does)
- [How it works, in one minute](#how-it-works-in-one-minute)
- [How accurate is it?](#how-accurate-is-it)
- [Quick start](#quick-start)
- [Project scripts](#project-scripts)
- [Project layout](#project-layout)
- [Tech stack and why](#tech-stack-and-why)
- [Data sources and licences](#data-sources-and-licences)
- [Testing](#testing)
- [Design decisions](#design-decisions)
- [Known limits](#known-limits)
- [Deploying](#deploying)
- [Licence and credits](#licence-and-credits)

---

## What it does

- **Send a message between 74 cities** on every continent, each one a metro area with a major internet
  exchange (DE-CIX Frankfurt, LINX, CAIX in Cairo, NAPAfrica, SGIX, JPNAP, IX.br and more).
- **Watch it travel** on a globe you can drag and zoom, slowed down so a tenth of a second lasts 15 seconds
  (or 6, or 30, or real time, if you can blink fast enough). The camera follows the message; turn that off
  to look around.
- **Stop by stop:** every city, landing station and cable on the way, with the arrival time at each stop,
  the fibre length and the time for each stretch. Click any stretch to jump there.
- **Three routes through different cables,** found by taking the fastest route, then the fastest that
  avoids its main cable, and so on.
- **The numbers that matter:** one-way and round-trip time, fibre length against the straight line, the
  absolute physical limit (light in a vacuum along the straight line), and for eight city pairs the real
  measured ping.
- **What actually travels:** your text in UTF-8, wrapped in TLS 1.3, TCP and IPv6 (or IPv4) with the exact
  header sizes from the standards, the hop limit that stops packets looping forever, and how long the
  frame takes to put on a 100 Gb/s link (about a hundredth of a microsecond: the distance is the delay).
- **Click any cable** on the globe or in the list for its length, owners, builder, service date and landing
  stations. Click a city to send from or to it. Zoom in to see the 1,414 landing stations.
- **Settings:** include the cables that were still planned in late 2022, change how much longer overland
  fibre is than the straight line, switch between IPv6 and IPv4.
- **Shareable:** the journey lives in the URL (`#from=london&to=new-york`).
- **Accessible:** everything on the globe is also in the stop-by-stop list; keyboard controls for the
  globe (arrows, `+`, `−`) and playback (space); respects reduced motion.

## How it works, in one minute

1. **The cable network.** At build time, `scripts/build-network.ts` turns the drawn routes of 519 cable
   systems into a graph. Each cable's lines are joined into one network of pieces running between landing
   stations and branching units (the passive splitters on the sea floor), and every landing station is
   snapped onto its cable (all within 27 km, most within metres). Drawn routes are approximate, so each
   cable's drawn length is scaled to its official system length.
2. **Overland links.** The data has no terrestrial fibre, so the build adds three kinds of modelled links:
   a city to landing stations within 800 km, neighbouring landing stations within 150 km, and 50
   hand-picked national corridors between cities. A link is only added if the straight line stays over
   land (sampled every 5 km against Natural Earth coastlines, allowing for rivers and narrow straits).
3. **Routing.** Dijkstra's algorithm finds the path with the least time for light. Messages can change
   cable only at a landing station, never at a branching unit.
4. **Timing.** Time = fibre length ÷ (c ÷ 1.4682). Overland links count as straight line × 1.2.
5. **Drawing.** An orthographic globe drawn on a 2D canvas with d3-geo, redrawn only when something moves.

The details are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/DATA.md](docs/DATA.md).

## How accurate is it?

What the app shows is the **fastest path light could take through the cables that exist**. Real traffic is
routed by business agreements between networks, waits in queues and passes many routers, so a real ping is
always slower. A good model should therefore come out **below every real measurement, but not far below**.
It does:

| Cities                | Light in vacuum, straight line | Model, light in fibre | Measured ping | Measured ÷ model | Fastest cables found                    |
| --------------------- | -----------------------------: | --------------------: | ------------: | ---------------: | --------------------------------------- |
| London – New York     |                        37.2 ms |               58.5 ms |       70.0 ms |             1.20 | EXA Express                             |
| Tokyo – Los Angeles   |                        59.0 ms |               95.3 ms |       99.4 ms |             1.04 | JUPITER                                 |
| Singapore – Sydney    |                        42.0 ms |               84.0 ms |       91.9 ms |             1.09 | Matrix, INDIGO-West                     |
| Johannesburg – London |                        60.3 ms |              142.0 ms |      157.1 ms |             1.11 | SAT-3/WASC, MainOne, ACE and others     |
| Frankfurt – Singapore |                        68.5 ms |              133.3 ms |      155.2 ms |             1.16 | SeaMeWe-3, SeaMeWe-4, IMEWE, BBG        |
| São Paulo – Miami     |                        43.7 ms |               90.7 ms |      106.3 ms |             1.17 | Americas-II                             |
| Mumbai – London       |                        48.0 ms |               98.4 ms |      126.1 ms |             1.28 | IMEWE, SeaMeWe-4, TE North, Circe South |
| Sydney – Los Angeles  |                        80.5 ms |              112.5 ms |      159.5 ms |             1.42 | Southern Cross NEXT                     |

All times are round trips. Measured pings are the lowest average of the 30-ping runs WonderNetwork listed
for each pair (late November to 20 December 2026). The London to New York route the model picks, EXA
Express (built as Hibernia Express for low-latency trading), was reported at under 58.95 ms between the
Equinix LD4 (Slough) and NY4 (Secaucus) data centres when it opened in 2015; at that distance the figure can
only be a round trip, and the model's 58.5 ms for the city centres is right beside it.
The unit tests check every pair on this table, so a data or code change that breaks physics fails CI.

The constants:

| Quantity                   | Value                    | Source                                                            |
| -------------------------- | ------------------------ | ----------------------------------------------------------------- |
| Speed of light in vacuum   | 299,792.458 km/s (exact) | SI definition of the metre                                        |
| Group index of fibre       | 1.4682 at 1550 nm        | Corning SMF-28 Ultra product information sheet PI-1424 (Feb 2024) |
| Speed of light in fibre    | 204,190 km/s             | c ÷ 1.4682, about 4.9 µs per kilometre                            |
| Overland fibre vs straight | ×1.2 (adjustable)        | Bozkurt et al. 2018, median for US long-haul conduits             |
| Distances                  | WGS 84 ellipsoid         | Vincenty's formula, tested against his 1975 worked example        |

What is modelled rather than measured, and how much it could matter, is written up in
[docs/ACCURACY.md](docs/ACCURACY.md). In short: the route is a best case, overland legs are estimates, and
the data is a late-2022 snapshot.

## Quick start

Requirements: Node.js 20.19 or newer (22 LTS recommended) and npm.

```bash
npm install
npm run dev        # http://localhost:5173
```

## Project scripts

| Command              | What it does                                                                                |
| -------------------- | ------------------------------------------------------------------------------------------- |
| `npm run dev`        | Dev server with hot reload                                                                  |
| `npm run build`      | Type-check and build the production site into `dist/`                                       |
| `npm run build:demo` | Build for a sandboxed preview frame into `dist-demo/` (no CSP of its own, no maps)          |
| `npm run preview`    | Serve the production build                                                                  |
| `npm test`           | Unit tests (Vitest)                                                                         |
| `npm run coverage`   | Unit tests with a coverage report                                                           |
| `npm run test:e2e`   | Browser tests (Playwright) against the production build, desktop and phone sizes            |
| `npm run check`      | Everything CI checks: types, lint, formatting and unit tests                                |
| `npm run data:build` | Rebuild `src/data/network.json`, `src/data/land.json` and `data/build-report.json`          |
| `npm run data:check` | Rebuild the data and fail if it differs from what is committed (the build is deterministic) |

## Project layout

```
data/source/            Pinned copies of the source data, with SOURCES.md (checksums and URLs)
data/build-report.json  What the data build found: gaps closed, snaps, scale factors, skipped cables
scripts/
  build-network.ts      Source data -> routable network and drawable land (runs in Node, no build step)
  screenshots.mjs       Renders the README screenshots
src/
  core/                 Pure logic, no DOM: geodesy, physics, routing, journey, packet, land tests
  data/                 Curated hubs and corridors, measured pings, and the built snapshot (JSON)
  render/               The globe (canvas + d3-geo), camera maths, colours, geometry
  ui/                   DOM helpers and the panels (summary, stops, packet, cards)
  app/                  Wiring, URL state, playback speeds, number formats
tests/                  Unit tests (Vitest), including checks on the real data
e2e/                    Browser tests (Playwright)
docs/                   Architecture, data pipeline, accuracy notes, screenshots
```

## Tech stack and why

- **TypeScript, strict**, with `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`: graph code is
  all array indices, and the compiler catches the off-by-one reads.
- **Vite** for the dev server and build; the network JSON is bundled with `json.stringify` so the browser
  parses it with the fast `JSON.parse` path.
- **No UI framework.** A handful of panels rebuilt on each route change; a framework would be most of the
  bundle.
- **d3-geo** for the orthographic projection, great-circle clipping at the horizon and drawing to canvas.
  Canvas 2D rather than WebGL: about 30,000 points a frame is easy for 2D, and it works on every device
  and in headless test browsers.
- **Node's built-in TypeScript support** runs the data build straight from `scripts/build-network.ts`, which
  shares its geodesy code with the app, so the build and the browser can never disagree on a distance.
- **Vitest** and **Playwright**, **ESLint** (typescript-eslint strict and stylistic, type-checked) and
  **Prettier**.

## Data sources and licences

| Data                                       | Source                                                                                                                                                           | Licence         |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| Cable routes, landing points, cable facts  | TeleGeography Submarine Cable Map, last CC release (late 2022), via Steve Song's [Open Undersea Cable Map](https://github.com/stevesong/open_undersea_cable_map) | CC BY-NC-SA 3.0 |
| Land outlines (drawing and over-land test) | [Natural Earth](https://www.naturalearthdata.com/) 1:50m land, v5.2                                                                                              | Public domain   |
| City coordinates                           | Natural Earth 1:10m populated places (two towns placed by hand, marked in the code)                                                                              | Public domain   |
| Internet exchange names                    | Checked against the [Internet Society Pulse IXP Tracker](https://pulse.internetsociety.org/en/ixp-tracker/), 20 Dec 2026                                         | Facts, cited    |
| Measured pings                             | [WonderNetwork Global Ping Statistics](https://wondernetwork.com/pings), read 20 Dec 2026                                                                        | Facts, cited    |
| Fibre group index                          | Corning SMF-28 Ultra product information sheet PI-1424                                                                                                           | Fact, cited     |
| Overland detour factor                     | Bozkurt et al., "Dissecting Latency in the Internet's Fiber Infrastructure", arXiv:1811.10737                                                                    | Fact, cited     |

**The cable data is licensed for non-commercial use only** (CC BY-NC-SA 3.0), and so are the files derived
from it (`src/data/network.json` and builds that include it). The code is MIT. Full notices are in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Testing

- **63 unit tests** cover 99% of the lines in `src/core`, `src/app` (except wiring) and `src/render/camera`
  and `geometry`. Highlights: Vincenty's own worked example to the millimetre, WGS 84 quarter-meridian and
  equator lengths, the packet sizes against the RFCs, emoji and non-Latin text measured as people see it,
  and routing checks on the real data: every city reaches London and Sydney, no route ever beats light in
  a vacuum, and every modelled time stays below the measured ping for its pair.
- **10 browser tests**, each run at desktop and phone size (20 runs), drive the production build: the
  opening journey, the measured comparison, sending from the form, switching routes, cable cards,
  settings, playing to delivery at real speed, dragging, zooming and keys, the explainer, and layout. They
  also fail on any console error or any request leaving the page's own origin.
- `npm run data:check` rebuilds the network and fails if anything changed, because the build is
  deterministic and its inputs are pinned by SHA-256.

```bash
npm run check
CHROMIUM_PATH=/path/to/chromium npm run test:e2e   # or let Playwright download its own
```

## Design decisions

- **Show the best case, and say so.** The app could invent a "realistic" route, but there is no public
  data on how a given network routes traffic. The fastest path through real cables is a well-defined,
  checkable answer, and comparing it with measured pings is more instructive than a guess.
- **Scale drawn cables to their official length.** TeleGeography draws routes for legibility. Scaling each
  cable's pieces by official length ÷ drawn length keeps the geography of the drawing and the length of the
  real system. Where the two disagree wildly (33 cables, mostly short domestic ones), the drawing is used
  as is and the build report lists them.
- **Change cable only at landing stations.** Branching units are passive optics; a packet cannot leave one
  cable for another on the sea floor.
- **Label everything modelled.** Every overland leg says "modelled" in the list, and the explainer splits
  what is real from what is estimated.
- **Bundle the data.** Works offline, in sandboxed frames and on slow networks, and makes no requests that
  could track anyone.
- **Keep the build honest.** Inputs are pinned by checksum, the build writes a report of everything it had
  to fix, and tests read that report.

## Known limits

- **Late-2022 data.** Cables finished since then (2Africa, Equiano and others shown as planned) are only
  used if you include planned cables, and retired or cut cables may still appear. TeleGeography's current
  data is commercial.
- **Overland fibre is estimated.** Real terrestrial routes follow roads and railways and are not public in
  most of the world. Long overland corridors are a hand-picked list; anything else inland is not modelled,
  so for example Europe to Asia overland through Russia is never chosen.
- **One router per stop.** Real paths have several routers per city; queueing adds delay under load.
- **Cities are city centres.** Data centres are usually in the suburbs, a few kilometres (tens of
  microseconds) away.
- **Not verified:** real phones and Safari or Firefox (tested only in Chromium), and the live page inside
  Claude's viewer.

## Deploying

Any static host works; the build uses relative paths. The included GitHub Actions workflow
(`.github/workflows/pages.yml`) deploys `dist/` to GitHub Pages on every push to `main`. If Pages
is not on yet, pick the `gh-pages` branch as its source in the repository settings.

## Licence and credits

Code: MIT, see [LICENSE](LICENSE). Cable data © TeleGeography, CC BY-NC-SA 3.0, via the Open Undersea Cable
Map by Steve Song. Map data: Made with Natural Earth.
