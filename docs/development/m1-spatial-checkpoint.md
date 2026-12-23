# M1 — static spatial movement and route preview checkpoint

Date: 2026-12-23. This increment implements the static physics adapter and terrain route preview from S09.

## Playtest

Open the [tactical sandbox](http://localhost:5173/?mode=command) or [chokepoint training arena](http://localhost:5173/?mode=command&arena=chokepoint). Both use `m1-rapier-spatial-v1`. Select the Reed line, enter X −7 and Z −6 in the chokepoint arena and click **Preview route** while paused. The cyan route shows the central corridor through the gate. Amber indicates a formation-width route where the current group footprint fits. An unreachable terrain estimate has an explicit status. Issue the move, advance time and observe compression, traversal and reformation. The route estimate is based on friendly positions and observed static terrain and may differ from actual movement when space becomes occupied.

## Simulation

Both the browser Worker and headless runner initialize Rapier and inject a static spatial factory into the authoritative session. The adapter builds fixed colliders from scenario solids and validates each attempted warrior movement using a continuous 1.8 m capsule cast of radius 0.32 m with overlap checks at the endpoints. The existing conservative planar clearance and simultaneous relative warrior sweeps also apply. The session holds all gameplay time, routes and movement authority. The adapter is immutable during each flat battle and releases its world on disposal. See the [battle protocol](../architecture/battle-protocol.md).

The [1,400-tick trace](benchmarks/m1-rapier-spatial-trace.json) runs the same exercise as the previous formation checkpoint with Rapier enabled. The Reed line forms a column, crosses the gate, reforms, rotates and reaches the final three-file formation at tick 960.

```sh
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --spatial > battle-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --replay < battle-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/spatialBenchmark.ts
```

## Performance

The authoritative benchmark starts two 100-warrior factions with every warrior in an independent group. Both sides advance across parallel 12 m lanes, with a central static wall separating the factions. After one warm-up run, three runs time 200 individual simulation ticks each, including command execution and route planning on the first tick. All 200 groups arrive, minimum final spacing is 0.75 m, and the final run records 40,000 Rapier casts and 80,000 endpoint-overlap checks.

The initial containerized run measured mean 2.41 ms, p50 2.32 ms, p95 3.15 ms, p99 3.89 ms and maximum 6.91 ms. A second run concurrent with other checks measured mean 3.91 ms, p95 5.71 ms and p99 7.76 ms, with identical completion and clearance results. This movement-only fixture fits the provisional tick budget and leaves room for acceleration. Full combat, AI, perception, complex crowd traffic, environment and browser-rendered performance remain separate qualification targets.

## Verification

Containerized `pnpm verify` passed all formatting, lint, dependency, generated contract, asset, strict type, 106 headless tests and production build checks. The new tests cover continuous casts through thin solids, zero-displacement overlap, solid height, short travel beside a long wall at translated coordinates, missing spatial support and initialization errors, swept separation during adaptive crossing, 200 moving warriors, a sixteen-warrior formation in a 200-warrior roster, equal-tick Worker observations at 1×/2×/4×, and preview noninterference from enemy information. All six committed replay fixtures reproduced byte-for-byte.

All 12 browser tests passed. Independent review identified a route drawing artifact during travel and an incorrect initialization error classification. Both were corrected. The focused route and destination browser cases passed again, including selecting away from and back to a group with a pending move. The production build retains the existing Babylon chunk-size warning.

## Remaining work

General head-on crowd negotiation, multiple constrictions, and complex rearrangement in confined space remain open in S09. Terrain elevation, water, environmental costs, hazard-driven collision changes and full battle-scale qualification remain in the backlog. The current arenas use fixed rectangular obstacles and provisional human dimensions and speed.
