# Architecture

The app has two halves that share one set of geometry code:

1. A **data build** (`scripts/build-network.ts`, run in Node) that turns the source data into a compact,
   routable network.
2. A **browser app** that loads that network, routes a message, and animates it on a globe.

```
data/source/ ──► scripts/build-network.ts ──► src/data/network.json ──┐
 (pinned by SHA-256)        │                  src/data/land.json   ──┤
                            └──► data/build-report.json               │
                                                                      ▼
            src/core (pure)  ◄──────────────  src/app/App.ts  ──►  src/render/Globe.ts (canvas)
   geodesy · physics · network · journey · packet         │
                                                          └──►  src/ui/panels.ts (DOM)
```

## `src/core`: pure logic, no DOM

| Module           | Job                                                                                                  |
| ---------------- | ---------------------------------------------------------------------------------------------------- |
| `geodesy.ts`     | Vincenty distances on WGS 84, spherical shortcuts, great-circle interpolation and sampling           |
| `physics.ts`     | Speed of light in vacuum and in fibre, the overland detour default, serialization time               |
| `networkData.ts` | Types for the JSON snapshot                                                                          |
| `network.ts`     | Decodes the snapshot into nodes and edges; Dijkstra with a binary heap; alternative routes           |
| `journey.ts`     | Turns a path into legs (one per cable or overland link) and stops; position of the message at a time |
| `packet.ts`      | Header sizes from the RFCs; UTF-8 and grapheme counting; packet splitting at the 1,500-byte MTU      |
| `landIndex.ts`   | Point-in-land test with a 1° grid index (used by the data build)                                     |
| `simplify.ts`    | Douglas-Peucker, for the drawn coastline only                                                        |
| `parse.ts`       | Reads "1,234 km" lengths from the source                                                             |

Everything in `core` is deterministic and unit-tested, and the data build imports the same modules, so the
build and the app compute distances identically.

## The graph

- **Nodes** are hubs (the 74 cities), landing stations (1,414) and branching units (974). Branching units
  are per cable: two cables crossing on the map do not connect.
- **Sea edges** are pieces of one cable between two nodes, each with its drawn polyline and drawn length.
  At load, each piece's length is multiplied by its cable's scale (official length ÷ drawn length).
- **Land edges** carry a straight-line (geodesic) length; the router multiplies it by the detour factor
  the user chose (default 1.2).

Routing minimises one-way time for light, `km / (c / 1.4682)`, plus a negligible tie-breaker (0.1 µs per
step, never shown) so that between equally fast paths the one with fewer stops wins. Planned cables are
skipped unless the user includes them.

**Alternatives** (`Network.alternatives`): find the fastest path, then forbid the cable that carries the
most kilometres of it and search again, repeating until there are three paths that use different sets of
cables. This is simpler than Yen's k-shortest paths and gives routes that differ in the way people care
about: through other cables.

## The journey

`buildJourney` walks the path's steps and merges consecutive pieces of the same cable (through branching
units) into one **leg**, so "SeaMeWe-4, 2,400 km" appears once rather than as five pieces. Each leg stores
its points and the cumulative fraction of its length at each point, so `positionAt(journey, ms)` finds the
leg by time and then the point along it in O(points).

**Stops** are the path's non-branch nodes. The hop limit (TTL) starts at 64, the Linux, Android and macOS
default, and drops by one per stop.

## The globe (`src/render/Globe.ts`)

- d3-geo `geoOrthographic` with `clipAngle(90)` draws straight to a 2D canvas, with device-pixel-ratio
  scaling up to 2×.
- Layers, back to front: stars, atmosphere glow, ocean, graticule, land, all cables as one path (one
  `stroke()` call), planned cables (dashed, optional), the selected cable, landing stations once zoomed
  in, the straight line (dashed), alternative routes (faint), the route ahead, the route travelled (glow),
  stops, the message with its trail, and city labels.
- Redraws only when something changed: the view, the time, or the selection.
- **Camera:** a view is `{lon, lat, zoom}`. Following the message is an exponential approach towards its
  position with a 450 ms time constant, taking the short way round the antimeridian. "Whole route" fits
  64 points sampled evenly along the journey by time (so by distance, not by drawn vertex).
- **Insets:** the globe is centred in the area the panels leave free, recomputed whenever the panels
  change.
- **Picking:** a click (a pointer up without a drag) looks for a city or landing station within 12 px,
  then for the nearest cable segment within 8 px, using only the visible hemisphere.

## The app (`src/app`)

`App.ts` owns the state (`from`, `to`, message, settings, route) and keeps it in the URL hash
(`state.ts`), so any journey can be shared and a hash change in the same tab re-routes. Playback runs on
`requestAnimationFrame`: each speed is a fixed on-screen duration for the whole trip (30 s, 15 s, 6 s) or
real time, and the clock always shows real milliseconds.

## Security and privacy

The production page sets a Content Security Policy of `default-src 'self'` with no exceptions beyond
`data:` images, and the app makes no network requests: the network, land and every fact are bundled. The
browser tests fail if any request leaves the page's origin. The demo build for sandboxed preview frames
drops the CSP because the host frame sets its own. Cable websites from the data open only when clicked,
with `rel="noopener noreferrer"`.
