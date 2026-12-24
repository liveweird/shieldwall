# M3 — coordinated terrain traffic checkpoint

Date 2026-12-24. S18a introduces `m3-terrain-traffic-v1`. It extends the terrain ruleset with connected stone openings, reservation handoffs between waiting groups, and bounded staging searches from actual warrior positions.

## Playtest

Open [Stone Gates](http://localhost:5173/?mode=command&arena=terrain-traffic). Queue these four moves while paused and advance at 4×. The two stone openings are offset, and the central basin has muddy footing and sloping terrain. Overlook shows the full exchange. Close inspection follows a single group through either opening.

| Group | Destination X | Destination Z |
| --- | ---: | ---: |
| Reed 0 line | 6 | −15 |
| Reed 1 line | −6 | 15 |
| Reed 2 line | −5 | −19 |
| Reed 3 line | 5 | 19 |

Look for `blocked / occupied` while a group waits. The submitted destination and tracked command remain active. When the current reservation clears, opposing waiting groups arbitrate before either one advances. A yielding group stages by translating its actual footprint into a checked pocket. Both lateral sides and up to three retreat rows are considered. Moving warriors face their direction of travel, align along the single-file path during compression, and recover their ordered slots and any explicit bearing on arrival.

## Behavior and limits

The terrain router adds mouth points at narrow stone openings. Routes through the mouths still check the formation footprint and inspect the same terrain triangles for slope, footing and depth. Reservations include the gates on both participating routes and any gate touched by a staged member's physical sweep. Independent groups can reserve disjoint passage networks. Waiting entries are refreshed when commands change, groups change, reservations end or the bounded replan interval elapses. Existing physical boundaries and collision checks still govern every sweep.

The scheduler arbitrates friendly transits and uses available friendly positions and public terrain. The standard collision checks retain all physical bodies. Staged warriors keep their identity, their original preferred offsets and their actual spacing. Movement that cannot physically clear a corridor remains occupied until conditions change. Automatic discovery of terrain-only bottlenecks, arbitrary interwoven-group recovery and higher-throughput lane sharing remain follow-up navigation work.

## Replay and verification

The [Stone Gates trace](benchmarks/m3-terrain-traffic-trace.json) captures all four executable orders and their resulting formations. Reed's four lines complete at ticks 709, 1360, 2149 and 2931. The single-gate regression reproduces the older two-waiter stall and verifies arrival with the new handoff, without additional player commands. Tests also cover a late order while the gate is occupied, a new destination invalidating a reservation, casualty during staging, automatic occupancy recovery, alternative pockets, hidden-sentry noninterference, exact preferred slots, continuous separation and terrain-adjusted movement limits. Equal-tick replay and active pause pass at 1×, 2× and 4×. The containerized browser test queues all four moves and inspects the final positions through the normal Worker and camera controls. Independent review identified a secondary gate touched by a staged flank that could be missed by a centroid-only reservation. The scheduler now claims the swept member footprints atomically, and a regression exercises a competing reservation at the secondary opening.

```sh
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --terrain-traffic > stone-gates-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --replay < stone-gates-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/terrainTrafficBenchmark.ts
```

The full container quality gate passed with 367 headless tests across 44 files, including schema generation, lint, asset validation, strict type checking and the production build. All 25 browser cases passed, and both gate browser cases passed again after the independent review fix. All 20 saved traces reproduced byte-for-byte on the reviewed code. The verification and browser jobs for the commit also passed on GitHub. [Hosted run](https://github.com/liveweird/shieldwall/actions/runs/51501361237).

## Population cap

The [200-warrior workload](benchmarks/m3-terrain-traffic-benchmark.json) fields 100 warriors per faction. Four formations exchange sides through both gates while 17 background formations travel on clear wings. The wings are outside the traffic groups' arrival space and local threat range. All 21 movement orders completed. Peak simultaneous movement was 18 groups, with at least ten groups moving through tick 452. The minimum sampled center spacing was 0.85 m against the 0.64 m separation threshold. The longest occupied streak was 1,382 ticks (46.1 s), during the serialized exchange.

The isolated full tick measured 2.74 ms p50, 6.03 ms p95, 7.16 ms p99 and 46.69 ms maximum. The p95 fit the provisional 10 ms target. The same workload alongside a browser test run measured 11.93 ms p95, 16.55 ms p99 and 144.18 ms maximum. All 21 movements also finished in that run. The benchmark records 23 route calls, 393 expanded nodes and 810 cached edge hits. S23 retains full-population pacing and reference-hardware qualification.
