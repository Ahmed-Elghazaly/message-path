# Accuracy: what is real, what is modelled, and how big the errors are

## The physics (exact or measured)

- **Speed of light in vacuum:** 299,792.458 km/s, exact by the SI definition of the metre.
- **Speed of light in fibre:** a pulse travels at c ÷ n_g, where n_g is the fibre's group index. Corning
  SMF-28 Ultra, the most common standard single-mode fibre, has n_g = 1.4682 at 1550 nm (product
  information sheet PI-1424, February 2024). That gives 204,190 km/s, or 4.897 µs per km. Submarine
  cables often use other fibres (pure silica core, large effective area) whose group index is slightly
  lower; the difference is around half a percent or less, about 0.5 ms on a 100 ms route.
- **Distances:** Vincenty's inverse formula on the WGS 84 ellipsoid, tested against Vincenty's own 1975
  example (Flinders Peak to Buninyong, 54,972.271 m) to the millimetre.

## The cables (real, approximately drawn)

TeleGeography draws cable routes for legibility, not as surveyed paths. The build scales each cable's
drawn pieces so the cable adds up to its official system length. That keeps the total right but spreads
any error evenly along the cable: a segment that is drawn too straight in one place and too curved in
another averages out. Official lengths include the slack laid on the sea floor, which real latency also
includes.

The cable data is a snapshot from late 2022:

- Cables listed as planned then (63 of 519) are left out of routing unless you include them. Several are
  in service now; the snapshot cannot say which.
- Cables built since late 2022 are missing entirely.
- A few cables in the data may have been retired since.

## Overland links (modelled)

There is no open, global map of terrestrial fibre. Each overland link is therefore modelled as the
straight line times a detour factor, 1.2 by default, because US long-haul fibre conduits run about 20%
longer than the line of sight in the median (Bozkurt et al., "Dissecting Latency in the Internet's Fiber
Infrastructure", 2018, using the InterTubes map). Outside the US the factor could be higher; you can raise
it to 2.0 in Settings to see how sensitive a route is.

Most routes spend only a few hundred kilometres overland at each end, a few milliseconds. Routes that rely
on a long corridor (Perth to Sydney, Buenos Aires to Santiago, New Delhi to Mumbai) carry more of this
uncertainty.

## The route (a best case)

The router picks the path with the least time for light. Real traffic is routed by BGP according to which
networks have agreements with each other, often through a hub that is not on the shortest path (for
example, traffic between two African cities sometimes goes through Europe). Real pings also include the
access networks at both ends, routers, and queues. So the model is a floor, and the measured ping should
be above it.

This is checked for eight city pairs with measured pings from WonderNetwork (see the README table). The
model is below every measurement; the measurements are 4% (Tokyo to Los Angeles) to 42% (Sydney to Los
Angeles) above it. The tests fail if the model ever goes above a measurement, or below 60% of it.

## Cities and exchanges

Each city is placed at its centre from Natural Earth (Ashburn and Fujairah by hand). Data centres are
usually a few to a few tens of kilometres out of town, which is tens to hundreds of microseconds. The
exchange names were checked against the Internet Society Pulse IXP Tracker on 20 December 2026; a message
does not have to pass through the exchange named, since networks also connect privately.

## The packet

Header sizes are fixed by the standards: IPv4 20 bytes (RFC 791, no options), IPv6 40 (RFC 8200), TCP 20
(RFC 9293, no options; real stacks often add 12 bytes of timestamps), TLS 1.3 record overhead 22 bytes
with AES-GCM (RFC 8446), Ethernet 18 bytes of header and checksum plus 20 of preamble and gap (IEEE
802.3). A real HTTPS message would add HTTP framing too; the app shows the transport layers only.

## What was not verified

- Behaviour in Safari and Firefox, and on real phones (tested in headless Chromium at desktop and phone
  sizes).
- The current status of individual cables after late 2022.
- The live page inside Claude's preview frame (the demo build is designed for it but the frame itself could
  not be opened from the build environment).
