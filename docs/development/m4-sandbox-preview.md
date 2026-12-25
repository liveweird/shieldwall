# Shieldwall sandbox preview

The preview includes Open Meadow, Reedwater Ford and Timber Gate, custom scenario import and export, the Norse-inspired infantry roster, and single-player skirmishes against the Hill commander. The battlefield supports active pause, adjustable battle speed, formation orders and regrouping, and zoom from the whole field to a single warrior. The first playthrough can use the default 12-versus-12 roster.

## Play in a browser

Start the production container from the repository root with an existing Compose installation.

```sh
docker compose --profile preview up --build -d preview
```

Open the [scenario builder on port 4173](http://localhost:4173/?mode=setup) and choose **Play battle**. Select a Reed group, issue orders while paused, then choose **1×**. Scroll to zoom, drag to orbit and use **Close inspection** on a selected warrior. **Reduced effects** keeps observed terrain, fog and fire visible with less motion. Import [Moonlit Ford](benchmarks/m4-moonlit-ford-setup.json) for a small custom matchup or [Meadow at full strength](benchmarks/m4-full-field-setup.json) for the qualification fixture.

## Repeat the scale checks

Run the headless and browser workloads separately to avoid contention. Headless checks use six fixed-seed arena and weather variants, all at 100 versus 100. A case must reach the end of the battle and reproduce its exact replay. The browser check imports the same meadow fixture, uses the ordinary scenario and order controls, measures frame intervals and achieved tick rates, and restarts the match three times after its outcome. Its WebGL rendering uses Chromium's software backend.

The headless report breaks out one simulation tick and one Reed observation. Its throughput includes both. The browser report tracks visible-page frame intervals, achieved rates and the page's JavaScript heap after collection. Worker and GPU memory, physical display refresh rates, and cross-platform performance require separate measurements.

The regular test command caps Vitest at two workers. Long deterministic simulations share the container's CPU budget, and the functional cases assert in-game ticks. The standalone workloads supply the wall-clock performance measurements.

The first full-strength meadow run caught a travel angle that rounded to one full turn and fell outside the replay schema. The engine now emits zero for that bearing. The meadow case and all 28 earlier recordings replay exactly with the correction.

```sh
docker compose build tools
docker compose run --rm -T tools node --expose-gc --import tsx \
  scripts/qualification/headless.ts > headless-qualification.json
docker compose build browser
docker run --rm --init --shm-size=1g \
  --network "container:$(docker compose --profile preview ps -q preview)" shieldwall-browser \
  pnpm exec tsx \
  scripts/qualification/browser.ts > browser-qualification.json
```

Add `--case meadow` to measure a single headless case. To collect its replay, bind an output directory so the trace survives the disposable container.

```sh
mkdir -p test-results/qualification
docker compose run --build --rm -T \
  -v "$PWD/test-results/qualification:/reports" tools \
  pnpm exec tsx scripts/qualification/headless.ts --case meadow --trace-dir /reports
```

See the [scenario builder checkpoint](m4-sandbox-checkpoint.md) for running a saved setup through the ordinary replay CLI.

## Full-strength results

All six 100-versus-100 battles reached an outcome and replayed exactly from their serialized traces. The open Meadow draw resolved by mutual break. The others reached the two-minute game-time limit. Measurements ran in the Linux arm64 tools container with Node 24.24.0. [Raw headless results](benchmarks/m4-full-field-headless.json).

| Arena and conditions | Final tick | Ticks per wall-clock second | Engine tick p95 |
| --- | ---: | ---: | ---: |
| Open Meadow, daylight | 2,371 | 49.9 | 35.6 ms |
| Open Meadow, fog | 3,600 | 37.3 | 57.7 ms |
| Reedwater Ford, daylight | 3,600 | 55.9 | 48.7 ms |
| Reedwater Ford, moonlight | 3,600 | 62.5 | 26.4 ms |
| Timber Gate, daylight | 3,600 | 57.4 | 27.5 ms |
| Timber Gate, heavy rain | 3,600 | 31.1 | 92.6 ms |

All cases averaged above 30 ticks per second. One averaged at least 60, and all exceeded the provisional 10 ms p95 target. These measurements establish deterministic full battles and identify where performance work remains.

GitHub verified the game code in `7438cfd` with 440 headless tests, 38 automated browser tests and the production-container smoke test. The rebuilt production preview also passed a 12-versus-12 play check covering accepted and executed orders, 2×, active pause, close inspection and restart. [GitHub Actions run](https://github.com/liveweird/shieldwall/actions/runs/51549330251).

The software WebGL run loaded the 200-warrior production scene and executed all three opening orders. Its 1× overview sample rendered about 0.4 frames per second on a 1,244 × 892 canvas. Close inspection moved the camera, but the selected warrior stayed at low detail through the 30-second check. The runner preserved the partial report and stopped before the acceleration and restart samples. The release evidence archive includes that report and the six exact headless traces.

## Qualification follow-up

At full strength, 24 other figures could be closer to the camera than the inspected warrior, even with the camera centered on that warrior. Close inspection now gives the selected warrior priority within the usual distance thresholds. A browser regression imports the full-strength Meadow, checks that the detail budget fills, and selects another warrior at the same camera position and paused battle tick. The baseline renderer fails at the initial selected warrior, which stays at low detail.

A Linux arm64 Meadow CPU profile attributed 19.4% of samples to `structuredClone`, with visual-contact snapshot creation accounting for 12.9% of inclusive samples. The simulation now clones the contact payloads together and freezes each contact before publishing it. The internal frame can share a frozen value when two inputs share that value. Faction observations receive detached copies. Both runs use the same Node 24.24.0 tools image and workloads, with the second run reversing the order of the variants. Each variant finished and replayed exactly with byte-identical exported traces.

| Full-strength case and run | Ticks per second before → after | Tick p95 before → after | Tick p99 before → after |
| --- | ---: | ---: | ---: |
| Meadow, daylight, first | 138.8 → 149.3 | 14.66 → 12.89 ms | 35.26 → 37.66 ms |
| Meadow, daylight, repeat | 128.0 → 148.4 | 16.10 → 13.02 ms | 34.11 → 36.48 ms |
| Timber Gate, heavy rain, first | 139.4 → 148.4 | 18.74 → 17.40 ms | 56.20 → 53.26 ms |
| Timber Gate, heavy rain, repeat | 147.7 → 148.5 | 17.28 → 17.19 ms | 50.67 → 50.73 ms |

Throughput includes publishing one Reed observation per tick. Meadow throughput improved 8–16%, with lower p95 and higher p99 in both runs. The rainy Gate repeat was effectively flat. Both cases still exceed the provisional 10 ms p95 budget.

All six traces from the published preview replayed byte for byte with the updated simulation. Container verification passed all 440 headless tests, and the four focused browser checks passed, including dense paused reselection and fog of war.

## Open qualification items

Spatial audio, the Mac and Windows reference GPU runs, and performance at full strength remain open in [S22 and S23](../../tasks/todo.md). Reference hardware testing still needs to measure close-combat frame pacing, sustained acceleration and rendered restarts. The preview is a playable checkpoint while those release gates stay open.
