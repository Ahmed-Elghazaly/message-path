# Source data

These files are exact copies of the published sources, committed so the data build is reproducible. The
build checks each one against the SHA-256 below before using it.

| File                                             | Source                                                                                                                         | Retrieved   | SHA-256                                                            |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ | ----------- | ------------------------------------------------------------------ |
| `open-undersea-cable-map/cable-geo.json`         | https://raw.githubusercontent.com/stevesong/open_undersea_cable_map/main/cable/cable-geo.json                                   | 20 Dec 2026 | `0cfca621aa2c4eb9e111d3ccb4f26f53462c87f8872df7ee639db3ceeaa000f9` |
| `open-undersea-cable-map/landing-point-geo.json` | https://raw.githubusercontent.com/stevesong/open_undersea_cable_map/main/landing-point/landing-point-geo.json                   | 20 Dec 2026 | `c01d94947316b616f0bfaf6326f4bec424c9d7b5480eeb617a885f6bd4ec8aef` |
| `open-undersea-cable-map/cables.json`            | The 521 files `cable/<id>.json` from the same repository, one per cable id in `cable-geo.json`, gathered into one JSON array unchanged (sorted by id) | 20 Dec 2026 | `7b63a17f32f77bd3eb217591c227791885a3ba77257c918aef63fea5d230b952` |
| `open-undersea-cable-map/LICENSE`                | https://raw.githubusercontent.com/stevesong/open_undersea_cable_map/main/LICENSE (CC BY-NC-SA 3.0 legal code)                   | 20 Dec 2026 | `c1544c7c86e567001b5b7fb6a1b987a15295993483664d4ae3a76f0ac3b1969a` |
| `natural-earth/ne_50m_land.geojson`              | https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_land.geojson (Natural Earth 5.2.0-pre)    | 20 Dec 2026 | `e874b27a51d146452be360cafb3cc50c86001074a67d534113e6534682f9826b` |

The Open Undersea Cable Map is Steve Song's fork of TeleGeography's Submarine Cable Map data from when it
was last released under a Creative Commons licence, late 2022. Its README says: "This map and underlying
data was originally made available under the Creative Commons License: Attribution-NonCommercial-ShareAlike
3.0 Unported (CC BY-NC-SA 3.0) and is re-published here under the same." TeleGeography's current map at
submarinecablemap.com is a separate, commercial product and is not used here.

Natural Earth: "All versions of Natural Earth raster + vector map data found on this website are in the
public domain."

Prettier is told to leave this folder alone (`.prettierignore`), because reformatting would change the
checksums.
