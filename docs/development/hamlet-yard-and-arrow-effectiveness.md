# Hamlet Yard and arrow effectiveness

## Hamlet Yard

Open Hamlet Yard from the scenario menu and select **Reed wall**. Issue **Take the open approach** or **Go through the yard gate** while paused, then start the clock. Restart the scenario to compare the other approach at the same seed. The two openings are also available as [headless runs](#reproduce-the-checks).

The new layout uses the original Cliff Hamlet terrain and 12v12 roster. The lower yard borrows the central opening and square well from the [hamlet study](../design/reference/environment/layouts/hamlet-fieldstone-24x20m-plan.png) and fits them to the valley. The timber sides are solid at the same height as their cover geometry. Two posts leave a 2.8 m opening. The well uses a flush plank cover so the visible top agrees with the volume that stops a descending arrow.

The full Reed rank arrived via open ground at tick 171 and through the yard at tick 435. The yard route compressed at the gate and reformed inside. All six crossed through the opening, and no warrior entered the footprint of a solid prop. The fixed sight and projectile probes passed through the gap and stopped at solid panels. Both approach traces replayed byte for byte. The original Cliff Hamlet ascent trace also matched the baseline byte for byte.

Three focused browser checks passed across the candidate run and an isolated retry. The combined run passed the yard route and original Cliff Hamlet. The open approach passed on its own after the first run timed out during browser context setup. Both Hamlet Yard camera views are saved under `test-results/overnight-2027-01-01/qualification/`.

The isolated production candidate passed `pnpm verify`, including 1,395 tests across 216 files and the web build. The candidate uses the relevant existing environment art from the start of the session. The [local production preview](http://127.0.0.1:4181/?mode=command&arena=hamlet-yard&renderer=webgl) rendered the yard and accepted the gate order. Its source and static output are stored with the overnight evidence.

## Arrow effectiveness

The qualification samples both factions' observations every tick and reconciles each faction's releases with ammunition spent. It joins releases and outcomes by projectile ID within each faction's view. Draw counts begin when an archer enters draw. The report also identifies draws or aims still active at the cutoff.

| Combined Skirmish seed | Draw starts | Active draw or aim at end | Releases | Shield blocks | Body hits | Misses |
| ---------------------: | ----------: | ------------------------: | -------: | ------------: | --------: | -----: |
|                  13116 |         106 |                         0 |       32 |            19 |         8 |      5 |
|                  13117 |          16 |                         0 |        8 |             3 |         2 |      3 |
|                  13118 |          16 |                         2 |       10 |             3 |         3 |      4 |
|                  13119 |          28 |                         0 |       22 |            11 |         6 |      5 |
|                  Total |         166 |                         2 |       72 |            36 |        19 |     17 |

The four mixed battles accounted for every released arrow. Releases ranged from 30% to 79% of draw starts. Shields stopped half the releases across all seeds, with individual seeds ranging from 30% to 59%. All 19 body hits produced recorded arrow wounds. One warrior with arrow wounds and no other recorded wounds became incapacitated 200 ticks after the first arrow wound in seed `13116`. That interval measures the observed sequence of events.

Eight matched single-shot pairs at 24 m used the same target equipment and release tick. Turning the target to face the archer changed body hits from five to two and shield blocks from zero to five. Three shots intercepted at the front hit the body in their rear-facing pair. The other two missed in their rear-facing pair. The measured coverage and wound cases give L19 a starting point.

The original mixed Skirmish control released 98 arrows. It recorded 43 shield blocks, 40 body hits, 14 misses and one arrow in flight at the cutoff. Use these counts as a measurement control. Combined Skirmish uses a different roster, rules and orders. All 21 traces replayed exactly.

## Reproduce the checks

```bash
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --hamlet-yard open
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --hamlet-yard yard
docker compose run --build --rm -T tools pnpm --silent exec tsx scripts/qualification/arrowEffectiveness.ts
```

The overnight runs saved local traces, results and logs under `test-results/overnight-2027-01-01/hamlet-sim/`, `test-results/overnight-2027-01-01/l18/replicates/` and `test-results/overnight-2027-01-01/qualification/`.
