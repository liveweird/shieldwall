# L02 Contested Crossing

[Contested Crossing](http://127.0.0.1:5173/?mode=command&arena=ferry-contested) puts a shore fight at the reinforcement landing. Stage the supply shuttle in the south and the relief operator on the north bank. Recover the crew after an underway failure or choose **Intact crossing** for the direct crossing. The reinforcement group can fight again after landing. The supply crate stays aboard the disabled hull.

## Matched trials

Both runs use seed `92006`. The two crews board at tick 122 and the shuttle loads the crate at tick 162.

| Trial | Shuttle crossing | Alongside | Crew transferred | Relief docked | Crew ashore | Skirmish result |
|---|---:|---:|---:|---:|---:|---|
| Intact | Arrived 246 | | | | 282 | Reed victory by sustained break at 2967 |
| Disabled | Cancelled 209 | 249 | 281 | 319 | 352 | Reed victory by sustained break at 2918 |

The rescue put the crew ashore 70 ticks later than the intact crossing. Reed had six conscious warriors at loss, with three steady ashore. That shore count held through the alongside transfer and the return to berth, then rose to five on the landing tick. The intact crew's landing also raised the count from three to five. Hill had four steady warriors at both landings and zero at each result. Crossing loss produced one `ferry-unavailable` cancellation and kept the crate aboard the wreck. See `test-results/l02-contested-crossing/steady-force.log`.

## Reproduce the CPU trials

```sh
mkdir -p test-results/l02-contested-crossing
docker compose run --build --rm -T tools pnpm --silent exec tsx \
  packages/simulation/src/headless.ts --ferry-contested disabled \
  > test-results/l02-contested-crossing/disabled.json
docker compose run --rm -T tools pnpm --silent exec tsx \
  packages/simulation/src/headless.ts --replay \
  < test-results/l02-contested-crossing/disabled.json \
  > test-results/l02-contested-crossing/disabled-replay.json
cmp test-results/l02-contested-crossing/disabled.json \
  test-results/l02-contested-crossing/disabled-replay.json
```

Pass `intact` in place of `disabled` to record the matched direct crossing. The scenario assigns Reed's transport groups to the CPU in both headless runs. The browser gives those groups and the north-bank defenders to the player.

## Verification

The two matched trials and 13 archived ferry and skirmish traces replayed byte for byte. The session tests compare 1× and 4× at matched ticks before loss, while stranded, during transfer and after landing. They also exercise the exact rescue deadline, observed and last-seen blockers, insufficient seats, operator authority loss, an occupied shore clearing, and a battle ending while disembarkation waits. All 16 focused contract and simulation tests passed. See `test-results/l02-contested-crossing/replays.log` and `final-focused.log`.

The real Worker browser test completes the player rescue, moves the crew inland, and switches to the intact trial. It verifies the wreck keeps the supply crate and the skirmish clock remains active during transfer. See `test-results/l02-contested-crossing/browser-focused-final.log`.

The container verification pipeline passed formatting, lint, dependency and schema checks, asset validation, strict typecheck, 916 headless tests in 145 files, and the production build. See `test-results/l02-contested-crossing/verify-final.log`.

The two browser regression shards passed all 85 checks. The focused real Worker case above ran again after the final shore-melee change. See `test-results/l02-contested-crossing/browser-shard-1.log` and `browser-shard-2.log`.

[Contested crossing design](../design/ferry-contested-crossing.md) · [Battle protocol](../architecture/battle-protocol.md#ferry-shuttle)
