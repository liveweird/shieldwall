# L05 Listening Yard checkpoint

Open the [Listening Yard](http://127.0.0.1:5173/?mode=command&arena=listening-yard). Start the clock in **Quiet**. The storehouse hides the patrol, and a footstep report names a compass direction from the scout. Restart in **Rain** and compare the starting position with an ordinary move to X 0, Z 2. To investigate, go around the west end via X −8, Z 2 and X −8, Z −5. [Detection and fixture design](../design/listening-yard.md)

| Trial | First report tick | Last expiry tick | First visual contact |
| --- | ---: | ---: | ---: |
| Quiet · initial scout position | 19 | 281 | — |
| Rain · initial scout position | — | — | — |
| Rain · closer to the storehouse | 38 | 300 | — |
| Quiet · investigate around the west end | 19 | 281 | 388 |

The patrol's authored move executes at tick 1 through ordinary command scheduling. The first report in the quiet and approaching-rain trials points south. In the investigation the reports expire before the patrol becomes a visual contact. See `test-results/l05-listening/probe-current.jsonl`.

```sh
mkdir -p test-results/l05-listening
docker compose run --build --rm -T tools pnpm --silent exec tsx \
  packages/simulation/src/headless.ts --listening-yard rain approach \
  </dev/null >test-results/l05-listening/rain-approach.json
docker compose run --build --rm -T tools pnpm --silent exec tsx \
  packages/simulation/src/headless.ts --replay \
  <test-results/l05-listening/rain-approach.json \
  >test-results/l05-listening/rain-approach-replayed.json
cmp test-results/l05-listening/rain-approach.json \
  test-results/l05-listening/rain-approach-replayed.json
```

| Warriors | Baseline tick p95 | Footsteps tick p95 | Reports retained at once |
| ---: | ---: | ---: | ---: |
| 24 | 3.383 ms | 3.273 ms | 16 |
| 80 | 5.606 ms | 4.983 ms | 16 |
| 200 | 12.803 ms | 19.851 ms | 16 |

Two marching groups advanced over 240 measured ticks after warm-up in each workload. The observation p95 at 200 warriors was 3.612 ms with footsteps. See `test-results/l05-listening/bench-final.json`.

The focused checks cover blocking, weather and facing, actual accepted movement, expiration, privacy, faction-local sequencing and current replay behavior. Eight command-line traces replayed byte for byte, including four earlier drills. A fresh export of the weather drill also matched. See `test-results/l05-listening/listening-tests-final.log`, `test-results/l05-listening/contract-tests-final.log` and `test-results/l05-listening/replays.log`.

The focused Worker browser case kept the Rain scout stationary through tick 40, then moved the scout closer. It also hid and restored the report while paused without changing the battle tick or enemy contacts. The marker test checks the fixed listener anchor, lack of picking and shadow participation, and clearing the glyph. See `test-results/l05-listening/browser-final.log` and `test-results/l05-listening/unit-ui.log`.

On the reference Mac, Chrome `159.0.8154.113` at 1920 × 1080 showed the Quiet report, the masked Rain starting position and the Rain approach report in both WebGL and automatic renderer settings. Both sessions kept enemy contact counts at zero during these checks and reported no browser errors. See `test-results/l05-listening/native-report.json` and the captures.

Integrated verification passed all 772 tests in 115 files. The combined browser check passed both the sight and Listening Yard cases, including a 390-pixel viewport where the sight controls and reports remain separate. See `test-results/l05-listening/verify-integrated.log` and `test-results/l05-listening/browser-combined.log`.

The rain browser check starts a separate paused attempt before issuing the closer move. The opening patrol can finish its pass while browser actions are queued, so each rain comparison uses its intended command timing. A formation regression run also checks that arenas without acoustic reports skip footstep telemetry. See `test-results/l05-listening/rain-approach-rerun.log` and `test-results/l05-listening/formation-after-gate.log`.
