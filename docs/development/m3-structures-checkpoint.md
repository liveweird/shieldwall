# M3 — Timber Gate checkpoint

S19b introduces the `m3-structures-v1` ruleset. Fire can damage and destroy timber cover. Its collision, sight and movement geometry change together, and each faction updates its map when its warriors see the cleared ground. The [structures design](../design/structures.md) documents the model.

## Playtest

Open the [dry Timber Gate](http://localhost:5173/?mode=command&arena=structures&structures=dry). Select Reed crossing and preview a move to X −0.5, Z −9. The original route goes around the stone line. Start the battle and watch the timber ignite. Pause when the gate falls, then preview the same destination. Once Reed has confirmed the open ground, the new route can pass through the gap. A preview at X −0.5, Z 0 is initially blocked and becomes available once the opening is known.

The [wet Timber Gate](http://localhost:5173/?mode=command&arena=structures&structures=wet) keeps the same positions and equipment in heavy rain. The fuel remains damp and the original detours remain necessary. On either version, select Reed cover and issue **Shoot visible targets** to support the crossing. Inspect the troops before moving them into a contested section.

## Recordings

| Skirmish | Reference outcome |
| --- | --- |
| [Dry](benchmarks/m3-structures-trace.json) | The gate collapses and both factions observe it. One Reed warrior sustains a burn. Reed and Hill record 16 and 13 puncture wounds. The battle reaches the time limit at tick 3600. |
| [Wet](benchmarks/m3-structures-wet-trace.json) | The gate remains intact and no warriors sustain burns. Reed and Hill record 13 and 10 puncture wounds. The battle reaches the same time limit. |

The dry run executed 148 ordinary CPU orders and the wet run executed 31. The fixed-tick result follows the same sequence in a headless run, at equal Worker ticks and during a recording replay.

```sh
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --structures > structures-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --structures-wet > structures-wet-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --replay < structures-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/terrainBenchmark.ts structures-200
```

## Topology and population tests

The direct-crossing test starts a route with its destination inside the solid gate. The original route reports no path. After collapse and visual confirmation, the same command moves the formation to its requested destination. A paired test points Reed away from the gate while Hill sees the opening. The hidden collapse preserves Reed's observation, preview, decision and command outcomes. A separate widening test releases the four groups already using a narrow gate. They complete the original orders by tick 1199, within their movement budgets and without overlapping sweeps.

All 27 milestone recordings re-export byte for byte. The dry gate run exposed a JSON replay difference when a CPU destination rounded to negative zero. Coordinates that round to zero now use the same representation as their JSON encoding. The seed exercises that case through a serialized replay regression.

The [200-warrior workload](benchmarks/m3-structures-benchmark.json) reached 170 visible arrows. The gate collapsed at tick 182, with a 0.30 ms Rapier world build within an 11.12 ms overall tick. Both factions eventually confirmed the opening. Across all 420 ticks, the median was 5.39 ms, p95 was 12.58 ms and p99 was 17.76 ms. The result remains above the provisional 10 ms p95 target. S23 carries the full-battle performance checks forward.

Container verification passed with 421 tests across 52 files, including schema generation, strict TypeScript, lint, asset validation and the production build. Both dedicated browser cases passed, covering the intact, burning and destroyed presentations, paused route previews, shadows, picking and the wet comparison.

Independent review found a mismatch between the timber model and the camera collision box. The visible boards now occupy the actual known obstacle dimensions and provide camera collision directly. Both dedicated cases passed again with a regression assertion for the visible world's solid bounds before and after the collapse.
