# L01 mounted ford qualification

Open the [Mounted Ford drill](http://127.0.0.1:5173/?mode=command&arena=mounted-ford) and choose **River current**. Select `reed-rider` and preview the move to X 0, Z −10 on foot. Mount the horse, pause, and preview the same move. The horse can take the shelf in still and moderate flow. Strong flow sends it through the western ford. The published still-water scenario remains the [v1 release](https://github.com/liveweird/shieldwall/releases/tag/l01-mounted-ford). The current variants use `l01-mounted-ford-v2`. [Terrain rules](../design/terrain.md#current-and-submerged-footing)

The [Mounted Ford Current preview](https://github.com/liveweird/shieldwall/releases/tag/l01-mounted-ford-current) includes the static web archive, matched replays and qualification evidence.

## Matched crossings

All six traces use seed 91,001 and issue the crossing command at tick 30. The current variants change the velocity over the central shelf. The bed lattice, starting poses and destination match the still-water scenario. Depth is the deepest sampled bed position along the route. Stamina is the horse's condition for mounted arrivals and the rider's condition for foot arrivals.

| Approach | Current | Arrival tick | Westernmost wet X | Max sampled depth | Stamina on arrival |
|---|---|---:|---:|---:|---:|
| Foot | Still | 632 | −7.50 m | 0.46 m | 89.08% |
| Foot | Moderate | 632 | −7.50 m | 0.46 m | 89.08% |
| Foot | Strong | 632 | −7.50 m | 0.46 m | 89.08% |
| Mounted | Still | 440 | 0.00 m | 0.76 m | 81.74% |
| Mounted | Moderate | 443 | 0.00 m | 0.76 m | 81.57% |
| Mounted | Strong | 500 | −7.73 m | 0.38 m | 79.69% |

The focused regressions exercise equal ticks at 1×, 2× and 4×, unsafe footprint overlap, a blocked retreat that resumes once clear, a forced fall and a mixed group that splits before crossing. The CPU route test starts from an already-mounted faction observation. It checks moderate and strong routes and confirms that missing own-horse condition cannot fall back to an infantry route. The drill uses player-issued Mount orders.

Both regenerated still-water traces match the published archives byte for byte. All six ford traces, the M3 terrain and weather fords, the M5 open and barricaded mounted trials and all three M5 combined populations replayed exactly. See `test-results/l01-current/replays.log` and `test-results/l01-current/crossing-metrics.json`.

## Reference Mac browser

Chrome 159.0.8154.113 opened the production preview at 1920 × 1080 with the explicit WebGL preference and again with automatic renderer selection. The River current selector reset the drill into Moderate and Strong flow. The mounted route preview showed costs of 33.3, 33.7 and 33.9 dry-ground equivalent metres. Still and moderate flow each displayed two route points. Strong flow displayed six and the issued move reached the north bank with the rider mounted in both runs. Chrome reported zero page errors. See `test-results/l01-current/native-report.json`, `native-webgl-strong.png` and `native-auto-strong.png` in the same directory.

## Population-cap march

The Linux arm64 tools container on the reference Mac ran a matched 200-warrior march for 1,080 ticks per case. Both cases used the same ruleset, seed and ten formations. The active current was 0.45 m/s across the water. Each case brought all ten formations to their destinations.

| Water | Tick p95 | Tick p99 | First tick | Groups arrived |
|---|---:|---:|---:|---:|
| Still | 4.38 ms | 6.59 ms | 53.95 ms | 10/10 |
| Flowing | 3.82 ms | 5.20 ms | 29.82 ms | 10/10 |

Both cases met the provisional 10 ms p95 and 33.3 ms p99 simulation budgets. The still-water case ran first, so this pair qualifies both cases under the measured load. A separate 640-tick sample while the groups were marching and wading measured 4.72 and 6.33 ms p95 for still and flowing water. See `test-results/l01-current/current-200-complete.json` and `current-200.json` in the same directory.

Repeat the march with `docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/terrainBenchmark.ts current-200`. Record a ford trace with `pnpm --silent exec tsx packages/simulation/src/headless.ts --mounted-ford mounted moderate` in the same tools container. Substitute `foot`, `still` or `strong` to reproduce the other cases.

## Container verification

The full Verify command passed 679 tests across 94 files and built the production bundle. The containerized browser suite passed all 56 tests, including the original ford and the matched current variants. The complete logs are in `test-results/l01-current/verify-final.log` and `test-results/l01-current/browser-final.log`.
