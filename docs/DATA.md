# The data pipeline

`npm run data:build` (that is, `node scripts/build-network.ts`) reads the pinned inputs in `data/source/`,
and writes:

- `src/data/network.json` (about 680 KB, 380 KB gzipped inside the bundle): nodes, cables, cable pieces
  and overland links.
- `src/data/land.json` (about 340 KB): simplified land polygons for drawing.
- `data/build-report.json`: everything the build had to decide or fix, for review.

The build is deterministic. `npm run data:check` rebuilds and fails if the output differs from what is
committed, and every input is checked against a pinned SHA-256 before use, so a silently changed source
cannot slip in.

## Inputs

See [`data/source/SOURCES.md`](../data/source/SOURCES.md) for URLs and checksums.

- **Open Undersea Cable Map** (Steve Song): a fork of TeleGeography's Submarine Cable Map data from its
  last Creative Commons release in late 2022. Three files: `cable-geo.json` (527 line features for 521
  cables), `landing-point-geo.json` (1,414 points), and `cables.json`, which is the 521 per-cable files
  (`cable/<id>.json` in the source repository) gathered into one array without changes.
- **Natural Earth 1:50m land** (public domain).
- **`src/data/hubs.ts`**: the 74 cities, their exchanges, 50 overland corridors and 2 hand-made access links.

## Steps

### 1. Cables to pieces

For each cable:

1. Merge all its line strings into one vertex graph. Vertices are matched by coordinate to 1e-5° (about a
   metre), with longitudes normalised so +180° and −180° meet.
2. Join any line end that is within 2 km of another vertex of the same cable (branches drawn as separate
   lines).
3. Close leftover drawing gaps: while the cable is in more than one connected part, join the closest pair
   of vertices between the first part and the rest, if they are within 60 km. 50 gaps were closed this way
   (all listed in the report, the largest 58.6 km).
4. Snap each of the cable's landing points to its nearest vertex. The largest snap is 26.6 km (Djibouti on
   MENA/Gulf Bridge); 22 snaps exceed 5 km and are listed. If the landing point is not on the vertex, a
   short tail piece connects them, so its length counts.
5. Mark key vertices: landing snaps, branching points (degree ≠ 2) and line ends. Walk the chains of
   ordinary vertices between key vertices; each chain becomes one piece with its polyline and its length
   on the ellipsoid.
6. Compare the drawn total with the official length. If official ÷ drawn is between 0.75 and 2.0, store it
   as the cable's scale (453 cables). Otherwise keep the drawing's length (33 cables, listed, mostly short
   domestic systems whose official length counts something else) or note that no length is given (33).

Some cables are drawn in separate parts on purpose (for example the BT Highlands and Islands network, or
SAm-1, whose overland crossing of South America is not drawn). Landings outside a cable's largest part are
listed under `disconnected` (128 in total); routing can still reach them over land or other cables.

Two cables are skipped because only one of their landing points exists in the data.

### 2. Overland links

Overland fibre is not in the source data, so it is modelled:

| Kind       | Rule                                                           | Count |
| ---------- | -------------------------------------------------------------- | ----: |
| `backbone` | Hand-picked corridors between cities (`BACKBONE` in `hubs.ts`) |    50 |
| `access`   | A city to up to 15 landing stations within 800 km, over land   |   543 |
| `local`    | Landing stations within 150 km of each other, over land        | 1,667 |

"Over land" means the straight line crosses at most 25 km of water, tested by sampling every 5 km against
Natural Earth land. City-to-coast links may cross up to 20% of their length in water, because a straight
line from a city often cuts across a bay the road goes round. Two links that still fail (Buenos Aires to
Las Toninas, Bangkok to Sri Racha) are added by hand. New Delhi has no landing station within 800 km and
relies on its corridor to Mumbai.

### 3. Land for drawing

Rings smaller than 0.02 square degrees are dropped and the rest simplified with Douglas-Peucker at 0.04°.
This outline is only drawn; the over-land test uses the full 1:50m polygons.

## The snapshot format

Arrays rather than objects, coordinates as integers in 1e-4 degrees (about 11 m). The TypeScript types
in `src/core/networkData.ts` document every field.

## Updating the data

1. Replace a file in `data/source/`, update its URL and checksum in `SOURCES.md` and in `INPUTS` in the
   build script.
2. `npm run data:build`, then read the diff of `data/build-report.json`.
3. `npm test`: the data tests check the report's limits and the measured-ping comparisons.
