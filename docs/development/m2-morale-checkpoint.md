# M2 — leadership and morale checkpoint

Date: 2026-12-24. S14 establishes `m2-leadership-morale-v1`.

## Playtest

Open the [morale drill](http://localhost:5173/?mode=command&arena=morale). Both factions have an eight-warrior shieldwall and a four-warrior reserve. The Reed line has an experienced retinue leader and a low-morale warrior already routing. Gold diamonds identify friendly leaders, and the orange and green overhead indicators identify routing and recovering warriors respectively. Inspect character morale, leadership influence and support in the sidebar. The group roster shows leadership, cohesion and how many members will follow orders.

Order the Reed wall to withdraw to X 0, Z 6.5 while keeping its bearing. The router flees independently, and the other members move through the normal checked formation system. Once safe, issue Rally group and let time advance. Recovery is gradual, and the routed warriors remain in the ownership roster. Use Form formation after they recover to close the remaining physical gaps. Active pause and all time rates apply to morale, escape movement and rally. Restart starts a fresh seeded drill.

## Simulation

The ruleset implements persistent morale and character-owned leadership expertise, local leader selection and condition-dependent influence, local threat, injury, casualty and leader-loss shocks, cross-group panic pressure, hysteretic recovery and lawful checked routing. Only steady warriors engage offensively. Shaken warriors retain ordered movement and defence. Routing and recovering warriors keep their command membership while suspending participation in movement plans. Plan ownership, offset geometry and traffic coordination use the consistent current participant roster. The group keeps its revision across morale transitions. Actual casualties and regroup commands retain their existing authority semantics. Rally changes safe recovery conditions. See the [leadership and morale design](../design/leadership-morale.md) for parameters, historical inputs and limitations.

## Reproducible evidence

The [900-tick trace](benchmarks/m2-morale-trace.json) executes the withdrawal at tick 1 and rally at tick 271. Reed-wall-3 begins routing and another warrior becomes susceptible to the contagion of local panic. Both leave ordinary locomotion while retaining the same command group. They return to steady at ticks 585 and 692 respectively. The line's ordered membership returns to eight, with all survivors at their actual positions. The rally order does not close the gaps or reset injuries.

```sh
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --morale > battle-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --replay < battle-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/moraleBenchmark.ts
```

The [200-character comparison](benchmarks/m2-morale-population.json) exercises twenty opposing ten-warrior shieldwalls with active melee, including ten initially routing warriors and individual leaders under the S14 ruleset. One warm-up and three timed 180-tick runs per ruleset measured the S13 baseline mean 0.50 ms, p95 1.39 ms and p99 8.88 ms, and the S14 workload mean 1.90 ms, p95 2.91 ms and p99 10.66 ms. Measurements used the project Node 24.24.0 Linux arm64 container with 18 reported hardware threads. Both recorded two incapacitations. This limited workload checks the tick cost and bounded routing approach. Larger, densely obstructed navigation qualification remains on the backlog.

## Verification

Pure domain tests exercise leader selection, local membership and distance, condition, morale shocks, hysteresis, healthy and exhausted influence, neighbouring panic, safe recovery and hidden contacts. Session tests cover ordinary orders, leadership formation timing, casualty and leader loss, actual routed movement and collision, routing during checked passage, regroup, rally and equal-tick Worker/replay behavior. The browser case exercises selection, pause, independent routing, leader inspection, withdrawal and recovery with the normal Worker and renderer.

Containerized `pnpm verify` passed formatting, lint, dependency policy, contract drift, asset validation, strict type checking, 215 headless tests and production build. Twenty-five new morale tests include direct same-tick wind-up cancellation due to a neighboring casualty and a movement-roster change during an actual friendly gate reservation. All 17 browser tests passed. The leader and routing markers and the close-view morale drill were visually inspected. All 11 recorded battle traces reproduced byte-for-byte, including ten earlier rulesets. Independent review found no substantive code correctness issues, identified the completion-record update, and prompted the targeted reservation and strike-cancellation tests. The production build retains the existing Babylon chunk-size warning.

## Remaining work

S15 introduces an observation-bound commander AI and a complete skirmish outcome. The initial morale drill has authored opponent orders. Directional perception, terrain and environmental threats will refine the known inputs to fear and route choice. Dense multi-group evacuation, detailed panic animation, historical calibration and faction-specific content remain in the development plan.
