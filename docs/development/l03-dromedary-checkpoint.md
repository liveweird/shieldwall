# L03 Dromedary Yard checkpoint

Open the [Dromedary Yard](http://127.0.0.1:5173/?mode=command&arena=dromedary). Start the clock and watch the dromedary approach the 2.8 m opening. Select **Wide yard** to restart with a 3.8 m opening and the same waypoints. The animal takes the direct crossing in the wide yard. Move `reed-dromedary-watch` to change the sightline. **Inspect animal** is available while the dromedary is visible.

| Trial | First crossing tick | X at crossing | North waypoint tick | First loop tick |
| --- | ---: | ---: | ---: | ---: |
| Dromedary, narrow, pace | 289 | 10.98 m | 551 | 1,173 |
| Dromedary, wide, pace | 104 | 0 m | 197 | 850 |
| Horse, narrow, trot | 107 | 0 m | 211 | 561 |
| Dromedary, wide, walk | 198 | 0 m | 428 | Beyond tick 1,300 |

The paired pace runs sampled clearance against both walls and completed every waypoint. In the wide yard, the observer lost sight at tick 148 and retained the pose from tick 147 until reacquisition at tick 477. The low-screen test reveals the dromedary's higher body samples while the horse stays hidden. The taller screen hides both profiles. The Worker observes the same gait and contacts as the direct session at equal ticks after pause, 1×, 2× and 4×. [Design](../design/dromedary.md) · [Battle protocol](../architecture/battle-protocol.md#free-animals)

```sh
mkdir -p test-results/l03-dromedary
docker compose run --build --rm -T tools pnpm --silent exec tsx \
  packages/simulation/src/headless.ts --dromedary narrow \
  </dev/null >test-results/l03-dromedary/yard-narrow.json
docker compose run --build --rm -T tools pnpm --silent exec tsx \
  packages/simulation/src/headless.ts --replay \
  <test-results/l03-dromedary/yard-narrow.json \
  >test-results/l03-dromedary/yard-narrow-replayed.json
cmp test-results/l03-dromedary/yard-narrow.json test-results/l03-dromedary/yard-narrow-replayed.json
```

Ten replay comparisons matched byte for byte. They cover both yard variants, the free-animal yard and hazard drills, mounted combat, war dogs, draft transport, the strong-current ford, Quay Fire and the M5 80-actor combined skirmish. Seven earlier command-line fixtures also produced identical fresh exports. See `test-results/l03-dromedary/replays.log` and `test-results/l03-dromedary/yard-qualified.jsonl`.

| Actors | Animals | Dromedaries | Tick p95 | Observation p95 |
| ---: | ---: | ---: | ---: | ---: |
| 24 | 4 | 1 | 1.899 ms | 1.572 ms |
| 80 | 16 | 5 | 4.264 ms | 1.307 ms |
| 200 | 40 | 13 | 9.621 ms | 3.565 ms |

The containerized workload sampled 240 ticks after warm-up. Every animal moved in each workload. See `test-results/l03-dromedary/bench-final.json`.

The focused Playwright case played both layouts, observed the `stand` to `pace` transition, and checked that a last-seen animal loses its inspector entry. The rig test verifies the rendered body envelope and lateral pace. See `test-results/l03-dromedary/refine-browser.log` and `test-results/l03-dromedary/refine-rig-test.log`.

Containerized verification passed 750 tests across 108 files, and all 63 Playwright cases passed. On the reference Mac, Chrome `159.0.8154.113` at 1920 × 1080 showed the refined pace pose and then the remembered contact in both the WebGL and automatic renderer settings. Neither playthrough reported browser errors. See `test-results/l03-dromedary/verify-final.log`, `test-results/l03-dromedary/browser-full.log` and `test-results/l03-dromedary/native-report.json`.
