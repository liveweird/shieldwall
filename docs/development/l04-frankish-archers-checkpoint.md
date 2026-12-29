# L04 Frankish Estate Archers checkpoint

Open [Frankish Estate Archers](http://127.0.0.1:5173/?mode=command&arena=frankish-archers). Send Reed wall to X −6, Z 3 and Reed archers to X −1.5, Z 12. Send the archers a **Shoot visible targets** order once they reach the flank. **Hill CPU doctrine** restarts with a fresh deployment using the selected behavior. The match has three archers and 36 arrows on each side. [Roster evidence and provisional choices](../design/frankish-estate.md#frankish-estate-archers)

The headless runs use identical starting state, seeds, and four Reed orders. For all three seeds, Hill's bow-support wall called Hold at tick 91 while nearby archers had a clear observed shot. It resumed moving at tick 151. Under the shared CPU, Hill's wall issued Move at tick 91 and continued its advance. All four Reed orders executed in every run.

| Seed | Hill doctrine | Outcome | Resolution tick | CPU orders | Arrows spent, Reed / Hill |
| ---: | --- | --- | ---: | ---: | ---: |
| 84,001 | Shared CPU | Reed victory | 2,686 | 36 | 24 / 1 |
| 84,001 | Bow support | Reed victory | 4,582 | 52 | 36 / 2 |
| 84,002 | Shared CPU | Reed victory | 2,656 | 38 | 27 / 1 |
| 84,002 | Bow support | Time-limit draw | 4,800 | 45 | 36 / 16 |
| 84,003 | Shared CPU | Reed victory | 2,722 | 38 | 25 / 1 |
| 84,003 | Bow support | Reed victory | 2,930 | 36 | 34 / 2 |

The comparison establishes a change in orders and battle progression for this opening. Bow support's benefit depends on sight, friendly lanes and how the player moves. The match results are specific to these seeds and player orders.

```sh
mkdir -p test-results/l04-archers
docker compose build tools >test-results/l04-archers/build.log 2>&1
docker compose run --rm -T tools pnpm --silent exec tsx \
  packages/simulation/src/headless.ts --frankish-archers bow-support 84002 \
  </dev/null >test-results/l04-archers/bow-support-84002.json
```

`test-results/l04-archers/paired-west.jsonl` holds all six traces. `test-results/l04-archers/replays-final.log` records exact replay comparisons for all six and the v1 trace captured at `60d7099` before the work. Both doctrine settings use the same screened archery rules for spotting, targeting and friendly obstructions. [Battle protocol](../architecture/battle-protocol.md#frankish-estate)

The focused contract and simulation run passed 12 tests in three files. It checks the matched inputs, the executed Hill Hold and release, and the behavior when archers are moving, rallying, blocked or out of arrows. See `test-results/l04-archers/focused-final.log`.

Containerized verification passed all 1,188 tests across 189 files and built the production bundle. Four browser tests passed across the two estate matches and shared archery exercises. The new Worker test verified the Frankish art and bow, the three quivers, a player Shoot order and restarting with the shared doctrine. See `test-results/l04-archers/verify.log` and `test-results/l04-archers/browser-final.log`.
