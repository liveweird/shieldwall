# M2 — first skirmish checkpoint

Date 2026-12-24. S15 establishes `m2-ai-skirmish-v1` and the complete player-versus-CPU battle loop.

## Playtest

Open the [12v12 skirmish](http://localhost:5173/?mode=command&arena=skirmish) or the [40v40 skirmish](http://localhost:5173/?mode=command&arena=skirmish&size=40). Select and command Reed's shieldwall and reserves while paused. Hill uses its own commander. The initial player formation is ready to hold or engage, and the reserve can reinforce, maneuver or rally. Use Overlook for the field, Focus group for formation inspection and Close inspection for individual combat and equipment. All commands execute on the next advancing tick and remain subject to the same physics, wounds, fatigue, leadership and morale rules for both factions.

Win by reducing Hill's conscious steady warriors to at most a quarter of its starting conscious force for fifteen seconds while keeping Reed above that threshold, or by incapacitating the entire opposing force. Mutual break or incapacity produces a draw. The four-minute time limit also produces a draw when the objective remains unresolved. The result stops at its exact simulation tick. The terrain and character roster remain inspectable and Restart battle launches the same seeded scenario again.

## Tactical opponent

The [AI design](../design/ai.md) describes the hierarchical commander and group utility functions, local target selection, reserve release, actual melee geometry, safe retreat and rally, and commitment rules. The controller consumes only its faction observation and bounded feedback. Its orders follow the same validation, command queue, lifecycle and execution as the player's. Origin-marked AI submissions regenerate during replay. The most recent 128 decisions remain in privileged traces for calibration. The earlier rulesets and traces retain their original semantics.

## Reproducible evidence

Run the seeded 12- and 40-warrior player matches, replay their exported files, and reproduce the multi-seed sample within the standard tools container.

```sh
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --skirmish > battle-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --skirmish-large > large-battle-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --replay < battle-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/skirmishBenchmark.ts
```

The [12v12 trace](benchmarks/m2-ai-skirmish-trace.json) ends with Reed's victory at tick 6808. The [40v40 trace](benchmarks/m2-ai-skirmish-large-trace.json) ends with Reed's victory at tick 4859. Each export retains the objective, both final faction observations, the tick-stamped player and CPU order stream and the recent decision ring.

The [multi-seed sample](benchmarks/m2-ai-skirmish-benchmark.json) uses two ordinary player engagement seeds, one stationary hold seed and a CPU-versus-CPU seed at both sizes. Both factions start with matching equipment, condition and leadership profiles within each size.

| Size | Seed | Reed strategy | Result | Resolution (seconds) | Wounds Reed / Hill | Incapacity Reed / Hill |
| --- | --- | --- | --- | --- | --- | --- |
| 12v12 | 12615 | Engage | Time-limit draw | 240.0 | 0 / 5 | 0 / 1 |
| 12v12 | 12616 | Engage | Reed victory | 226.9 | 12 / 34 | 0 / 7 |
| 12v12 | 12617 | Hold | Hill victory | 236.1 | 22 / 0 | 3 / 0 |
| 12v12 | 12615 | CPU | Reed victory | 27.2 | 12 / 23 | 1 / 4 |
| 40v40 | 12615 | Engage | Reed victory | 162.0 | 42 / 28 | 6 / 1 |
| 40v40 | 12616 | Engage | Reed victory | 121.1 | 27 / 94 | 2 / 16 |
| 40v40 | 12617 | Hold | Hill victory | 183.1 | 57 / 0 | 9 / 0 |
| 40v40 | 12615 | CPU | Mutual-break draw | 59.8 | 27 / 31 | 2 / 3 |

All recorded CPU submissions completed successfully. The sample includes both victory and defeat with ordinary player orders, as well as an unbroken time-limit stalemate and mutual break. In the 40v40 CPU-versus-CPU run, the mutual break leaves 23 Reed and 21 Hill warriors routing with conscious mean stamina approximately 0.52–0.53. The 12v12 passive-holder defeat leaves the attacking Hill survivors at mean stamina 0.36. The quantity and timing of wounds, morale states and movement remain available in the traces.

In the Linux arm64 headless container, the measured per-tick p95 ranged from 0.52–0.88 ms for the 24-warrior matches and 1.35–1.96 ms for the 80-warrior matches. The highest p99 in the sample was 3.28 ms. These measurements include gameplay and AI on the reference development machine. Renderer qualification and larger crowded or obstructed scenarios remain future work. The sample is a starting point for balance and tactical calibration.

## Verification

Verification includes direct utility and objective tests, complete battle win and loss, integration with the normal session, hidden contact pairs, equal-tick Worker operation at 1×/2×/4×, origin and diagnostic replay regeneration, terminal clock and command behavior, and preservation of the historical traces. The browser cases execute both battle sizes using the normal UI, Worker and WebGL renderer through combat, resolution and restart. Containerized `pnpm verify` passed all formatting, lint, dependency policy, contract drift, asset validation, strict type checking, 250 headless tests and production build. The existing Babylon chunk-size build warning remains. All 13 recorded battle traces reproduced byte-for-byte, including the 11 earlier traces. All 19 browser cases passed, including both new matches through actual combat, paused inspection, exact resolution ticks and restart. Visual inspection of the desktop combat and result captures confirmed the opposing formations, leadership indicators and outcome display at both scales. Independent review found no substantive defects in the stable S15 snapshot and independently verified the quality gates, both complete browser scenarios and the seeded outcomes.

## Remaining work

Directional perception, ranged combat, terrain, weather and fire will add tactical options and improve the CPU's information and risk assessment. The upcoming M3 milestones retain the seeded melee battle fixtures. M4 will tune broader scenario distributions, difficulty, coordinated flanking and reserve behavior and qualify the 100-versus-100 target.
