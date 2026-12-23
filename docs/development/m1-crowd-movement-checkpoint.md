# M1 — dense movement and friendly traffic checkpoint

Date: 2026-12-24. The current tactical sandbox uses `m1-crowd-movement-v1`.

## Playtest

Open the [traffic training arena](http://localhost:5173/?mode=command&arena=traffic). The eight-warrior Reed line starts at (−7, 8) and the four-warrior reserve starts at (−7, −9). While paused, order the line to (−7, −9) and the reserve to (−7, 8). Resume at 4×. The line yields to the closer reserve, moves into a staging pocket, waits, then crosses the gate and reforms in its original assigned slots. Both retain their original movement orders throughout.

The same ruleset powers the existing tactical and chokepoint training arenas. The preview continues to show an estimate based on observed terrain and friendly positions.

## Movement behavior

The earlier ruleset could stall a dense formation when the first warrior could not reach the shared centroid without overlapping a waiting groupmate. The new planner advances the feeder point along the route, and assigns final approach lanes on the corresponding outward side of each member's preferred slot. Tests exercise lines at 0.85 m spacing through openings as narrow as 1.1 m and two sequential offset openings.

The session coordinates opposing friendly transits through recognized narrow rectangular openings. The closer group receives priority, with a stable group ID tiebreaker. The yielding formation must have an available retreat and lateral staging translation. It continues to obey the authoritative speed, static Rapier and relative sweep collision policies. The winner waits during staging. Once it reaches its destination, the yielding group replans its original move from the staged position. Additional friendly approaches wait until both transits finish. The internal reservation reconciles command changes, regrouping and bounded stalled attempts. A blocked warrior can also back out of a wedge and route around nearby occupants when there is room. Enemies and stationary warriors can still physically block movement. See the [battle protocol](../architecture/battle-protocol.md).

## Reproducible evidence

The [1,600-tick traffic trace](benchmarks/m1-crowd-movement-trace.json) reaches the reserve's final slots at tick 532 and the line's final slots at tick 1,241.

```sh
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --traffic > battle-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --replay < battle-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/spatialBenchmark.ts --crowd
```

The unchanged 200 independent-group benchmark under the new ruleset recorded 200 arrivals, 0.75 m minimum final center spacing, 40,000 Rapier casts and 80,000 endpoint checks. After a warm-up run, mean tick time was 2.04 ms, p95 2.54 ms, p99 3.63 ms, and maximum 5.58 ms over 600 measured ticks in the container. This qualifies the clear-lane movement workload against the provisional M1 timing target. The full combat simulation and complex crowd/terrain stress cases remain later benchmarks.

## Verification

Containerized `pnpm verify` passed all formatting, lint, dependency, generated contract, asset, strict type, 129 headless tests and production build checks. The new cases exercise 0.85 m dense formation spacing through 1.1 and 1.8 m openings, successive offset openings, opposed friendly 1/2/4/8-warrior groups through 1.1–3 m gates, stable priority and exact preferred-slot arrival, hold and regroup while yielding, winner replacement, third-group queue completion, enemy and impossible-space blockage, hidden-enemy noninterference, replay and equal ticks at all supported time rates. Movement cases check individual displacement, continuous swept separation and static clearance. All seven recorded rulesets replayed byte-for-byte.

All 13 browser cases passed, including the new exchange drill. Independent review identified a release-lifecycle defect that could cause a third group to oppose the resumed yielding group. The reservation now keeps waiters outside until both transits finish. Bounded retreat recovery also allows the third follower to route around an arrived formation where space permits. The focused traffic, chokepoint and formation browser cases passed again after those fixes. The production build retains the existing Babylon chunk-size warning.

## M1 gate and next work

Generalized navigation across many interacting gates, complex confined assembly, simultaneous interleaved groups and terrain-dependent routing remains tracked in S18a. Independent review reproduced a four-group case in which two additional opposing waiters are released together and subsequently stall. Pair reservation and a third approach are qualified here. The multi-waiter case needs serialized re-arbitration and a regression fixture during S18a. S09 and the M1 command sandbox gate are complete. The initial command sandbox qualifies flat-arena movement, explicit orders, dynamic grouping, active pause and time scaling. The next gameplay milestone introduces equipment, stamina, persistent wounds, melee, morale, leadership and the first AI skirmish.
