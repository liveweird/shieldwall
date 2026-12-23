# M2 — first melee duel checkpoint

Date: 2026-12-24. S12 introduces the `m2-melee-v1` ruleset.

## Playtest

Open the [melee duel](http://localhost:5173/?mode=command&arena=duel). The Reed warrior carries a spear and round shield, the Hill warrior a sword and round shield. The initial battle is paused. Select the Reed warrior and choose Close inspection for a close side view. Issue Engage nearby, then resume at 1×, 2× or 4×. Hold position cancels ongoing attack intent. The simulation also accepts normal movement and formation orders.

The combat log shows recent hit, shield-block, miss and obstructed events with participants and contact region when available. Transient red and gold markers show observed contact positions. Attack animation phase and the fallen pose follow observed simulation time. Friendly inspection includes wounds, handling, blood loss and stamina. Restart duel starts a fresh seeded battle. All-visible contacts are used in this training arena.

## Simulation

The new ruleset changes the initial condition, observation and command contracts. Combat follows movement in the fixed tick. Weapon-specific strike phases, stamina cost, reach and facing constrain attacks. A committed aim is tested against current anatomical zones, shield coverage, intervening warriors and height-aware static geometry. Simultaneous impacts resolve before their injuries are applied. Persistent wounds degrade readiness; bleeding and cumulative trauma can incapacitate a warrior. A fallen warrior remains at its position, stops acting and leaves command membership. The surviving group holds and advances its revision, and empty groups disappear. The [melee design](../design/melee.md) documents the parameters, historical inputs and limitations.

## Reproducible evidence

The representative [1,200-tick trace](benchmarks/m2-melee-trace.json) resolves the fight at tick 737 (24.57 seconds of simulated time). The seeded fight records 38 shield blocks, six misses and five connected strikes. The Reed survivor has a cut to the shield arm, ongoing blood loss and reduced readiness. The Hill warrior sustains four leg punctures, becomes incapacitated and leaves its command group. Seed selection produces a repeatable training demonstration with both fighters injured.

```sh
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --duel > battle-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --replay < battle-trace.json
```

## Verification

The domain tests exercise simultaneous contacts, deterministic entity ordering, reach, arc, shield and static geometry, ally obstruction, cancellation, stamina cost, bleeding, incapacity, bounded event history and hidden contact policy. Session integration tests cover the normal command path, localized persistent injuries and casualties, group revision invalidation, previous-rule rejection, hidden observations, replay and matching Worker results at 1×, 2× and 4×. The rendered browser test starts paused, orders engagement, speeds up the battle, observes combat and incapacity, pauses and restarts.

Containerized `pnpm verify` passed formatting, lint, dependency policy, generated contract drift, asset validation, strict type checking, 173 headless tests and production build. Twenty new combat tests include a seeded invariant check with 16 samples. All nine recorded traces reproduce byte-for-byte, including the eight from earlier rulesets. All 15 browser tests passed before the review-driven boundary corrections, and the duel browser test passed again on the final implementation. Visual inspection confirmed the close side view, contact markers and fallen pose. Independent review identified acquisition reach and casualty-induced attack commitment gaps. Both were corrected, covered by regressions and reviewed again. The build retains the existing Babylon chunk-size warning.

## Remaining work

Strike geometry and animation use simplified analytical contact and representative pose clips. Shieldwall-specific protection, attack and disengagement behavior, group cohesion, leadership, AI and battle objectives follow in S13–S15. The initial duel uses stationary engagement and authored opponent intent. Directional visibility, armour and more detailed strike trajectories remain future refinements.
