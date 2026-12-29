# L08 Timber Ford

Open **Scenarios → Timber Ford** in the [command preview](/?mode=command&arena=timber-ford).
Prepare and issue the crossing moves while paused. The east previews report an unreachable
route while a solid timber barrier covers the shallow ford. Start the battle clock. Once Reed
observes the collapse, its pending moves can use the opening without being reissued.

The `l08-terrain-gates-v9` ruleset combines route-aware natural gate traffic with the existing
structure collapse and faction memory. Destruction removes the obstacle from the physical sweep
and visibility worlds first. Knowledge of the opening advances only when the faction observes
it. A topology update replans pending routes and preserves claims with an actual occupying
body. Those groups retain their checked routes while their orders remain current. A replacement
order can stop or resume movement without inheriting an obsolete staged move.

The paired trials use the same terrain, initial fire, formations, and orders. In the durable
control, the barrier remains physical and neither east line can route across it. In the opening
trial, it collapses at tick 134 while the west lead is already in its claimed neck. Reed learns
the opening at tick 134 and the east pair acquires a separate claim at tick 135. The west lines
arrive at ticks 411 and 768 in both runs. The east lines arrive at ticks 590 and 932 in the opening
run. Hill's synchronized observations are identical across the two runs apart from the scenario
and battle identifiers, and its barrier memory remains intact.

The held trial issues Hold to the west lead at tick 131 inside the west neck and replaces the
waiter's move with Hold at tick 156. The west claim remains physically owned through collapse
and ends at tick 395, after the replacement lead order has moved its last body clear. The
canceled waiter remains at its staged position until its new order at tick 551. All four
formations arrive in the held trial, and all three traces replay exactly. The ownership regressions
also hold a lead inside a rectangular obstacle gap and replace its waiter's order with a move
away from the gap. That replacement arrives while the held lead still owns the opening.

```sh
docker compose run --build --rm -T tools pnpm test tests/simulation/openingPassage.test.ts
docker compose run --build --rm -T browser pnpm test:browser tests/browser/timberFord.spec.ts
docker compose run --build --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --timber-ford opening
```

The headless runner also accepts `closed` and `held`.
