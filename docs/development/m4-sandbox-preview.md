# Shieldwall sandbox release and preview history

The sandbox includes Open Meadow, Reedwater Ford and Timber Gate, custom scenario import and export, the Norse-inspired infantry roster, and single-player skirmishes against the Hill commander. The battlefield supports active pause, adjustable battle speed, formation orders and regrouping, and zoom from the whole field to a single warrior. The first playthrough can use the default 12-versus-12 roster.

The first sandbox release ships the approved combat audio revision on `686b96b`. Hosted Verify and Browser smoke passed, the extracted archive passed 13 browser checks, and all six 100-versus-100 Linux arm64 replays matched Preview 20 byte for byte. The running production archive matched all 87 static files and the scenario builder entry. Both downloaded archives matched the published SHA-256 manifest. The Mac performance baseline comes from the Preview 20 reference repeat below. [Shieldwall Sandbox](https://github.com/liveweird/shieldwall/releases/tag/m4-sandbox) · [Hosted verification](https://github.com/liveweird/shieldwall/actions/runs/52107499708).

Sandbox Preview 20 reduces faction sight work and allows the Worker to recover after a failed ready response. Hosted Verify and Browser smoke passed on `711b5ee`, the extracted archive passed 12 browser checks, and all six full-strength Linux arm64 replays matched Preview 19 byte for byte. Native Mac Chrome completed 24 battles across both renderers with matching terminal observations and retired 60 Workers. Eleven of 12 sustained 4× frame p95 samples met the 33.3 ms target. Both downloaded archives matched the published SHA-256 manifest. [Sandbox Preview 20](https://github.com/liveweird/shieldwall/releases/tag/m4-sandbox-preview-20) · [Qualification results](benchmarks/m4-preview-20-qualification.json).

Sandbox Preview 19 reduces observation copying and reuses observer directions during sight checks. Hosted checks passed on `b3ac1e2`, the extracted archive passed 12 browser checks, and all six full-strength Linux arm64 replays matched their published traces. Native Mac Chrome completed eight rainy Gate battles with matching terminal observations and retired 20 Workers. [Sandbox Preview 19](https://github.com/liveweird/shieldwall/releases/tag/m4-sandbox-preview-19).

Sandbox Preview 18 corrects leader cloak visibility and reduces draw submissions in dense battles. Hosted checks passed on `095da54`. The extracted archive passed ten browser checks and matched all 87 files from the native test build. Native Chrome completed four rainy Gate battles with matching final observations and retired ten Workers. [Sandbox Preview 18](https://github.com/liveweird/shieldwall/releases/tag/m4-sandbox-preview-18).

Sandbox Preview 17 softens Barricade Trial's ground colors and scrub and reduces route search work through scalar terrain costing and reuse across consecutive AI decisions. Hosted checks passed on `e2aa84e`, the extracted archive passed eight browser checks, and all six published full-strength traces replayed byte for byte. Native Chrome completed four rainy Gate battles with matching final observations and retired ten Workers. [Sandbox Preview 17](https://github.com/liveweird/shieldwall/releases/tag/m4-sandbox-preview-17).

Sandbox Preview 16 adds the matched open and barricaded infantry approaches and includes the streamed terrain sweep optimization. Hosted Verify and Browser smoke passed on `3384852`. All eight extracted-archive browser checks, eight Barricade Trial replays and six archived full-strength replays passed. The two downloaded archives matched the published SHA-256 manifest. [Sandbox Preview 16](https://github.com/liveweird/shieldwall/releases/tag/m4-sandbox-preview-16) · [Drill checkpoint](m4-barricade-trial-checkpoint.md).

Sandbox Preview 15 adds Cliff Hamlet, a skirmish between a lower hamlet and a hilltop tower, and updates the Norse warrior kit. [Sandbox Preview 15](https://github.com/liveweird/shieldwall/releases/tag/m4-sandbox-preview-15) · [Cliff Hamlet checkpoint](m4-cliff-hamlet-checkpoint.md).

Sandbox Preview 13 adds Ridge and Fence, a small skirmish with intact, wounded and depleted shieldwall openings. The depleted opening preserves the braced survivors around a genuine vacancy. The same seeded control and crest-advance trials give different battle outcomes. The release includes the four exact drill replays and camera captures. [Sandbox Preview 13](https://github.com/liveweird/shieldwall/releases/tag/m4-sandbox-preview-13) · [Drill checkpoint](m4-ridge-fence-checkpoint.md).

Sandbox Preview 12 reduces screened archery targeting work by reusing each contact's distance during sorting. The archer-heavy qualification recorded about 20% fewer V8 allocated bytes, and all six current traces matched Preview 11 byte for byte. Hosted checks passed on `aeac265`. [Sandbox Preview 12](https://github.com/liveweird/shieldwall/releases/tag/m4-sandbox-preview-12).

Sandbox Preview 11 gives Timber Gate archers individual firing-lane checks and lets the Hill CPU issue Shoot when at least one archer can fire. The formation qualification compared four full-strength openings and replayed all eight matches exactly. Hosted checks passed on `b283e27` and the extracted archive passed all five smoke tests. [Sandbox Preview 11](https://github.com/liveweird/shieldwall/releases/tag/m4-sandbox-preview-11).

Sandbox Preview 10 ships destination preflight for new Reedwater Ford CPU orders. The measured daylight battle went from eight rejected Hill orders to zero. The revised daylight and moonlit traces matched between Linux arm64 and emulated x86-64, and all six archived Preview 9 traces replayed byte for byte. GitHub checks passed on `ba8dfcc`, and all three published asset digests matched the local files. [Sandbox Preview 10](https://github.com/liveweird/shieldwall/releases/tag/m4-sandbox-preview-10).

Sandbox Preview 9 ships the formation route cutoff. It includes all six exact Preview 8 replays and eight native Mac battles across daylight Ford and rainy Gate on both renderers. The sustained 4× repeats measured 25.1–25.5 ms frame p95 on the M5 Max, and all 20 simulation Workers retired. [Sandbox Preview 9](https://github.com/liveweird/shieldwall/releases/tag/m4-sandbox-preview-9).

Sandbox Preview 8 adds WebGPU spear batching and reduces terrain routing and morale work. The release includes the six exact replays, native Mac results from both renderers, and the smoke-tested static web archive. GitHub checks passed on `25c0dc9`, and the three published asset digests matched the local files. [Sandbox Preview 8](https://github.com/liveweird/shieldwall/releases/tag/m4-sandbox-preview-8).

Sandbox Preview 7 adds WebGPU shield batching and constant-height terrain sweeps. It ships the six exact full-strength replays, native rendering and recovery evidence, and a checksum-verified web bundle. [Sandbox Preview 7](https://github.com/liveweird/shieldwall/releases/tag/m4-sandbox-preview-7).

Sandbox Preview 6 reduces terrain routing, sight snapshot and morale work. It includes the container-built web archive, all six full-strength replays, paired timing evidence and an opt-in tick profiler for the headless qualifier. [Sandbox Preview 6](https://github.com/liveweird/shieldwall/releases/tag/m4-sandbox-preview-6).

Sandbox Preview 5 reuses the directional-light fit when sampling the shadow map. It ships the production web archive, six exact full-strength replays, and evidence from 20 full-battle soak runs and the rainy Gate shadow comparison. [Sandbox Preview 5](https://github.com/liveweird/shieldwall/releases/tag/m4-sandbox-preview-5).

Sandbox Preview 4 includes simpler distant shadows, the batched distant warriors, and the full-strength rainy Gate checks. It ships the production web archive, six exact full-strength replays, performance evidence and SHA-256 checksums. [Sandbox Preview 4](https://github.com/liveweird/shieldwall/releases/tag/m4-sandbox-preview-4).

Sandbox Preview 3 introduced opt-in spatial foley and includes four listening excerpts. [Sandbox Preview 3](https://github.com/liveweird/shieldwall/releases/tag/m4-sandbox-preview-3).

## Play in a browser

Start the production container from the repository root with an existing Compose installation.

```sh
docker compose --profile preview up --build -d preview
```

Open the [scenario builder on port 4173](http://localhost:4173/?mode=setup) and choose **Play battle**. Select a Reed group, issue orders while paused, then choose **1×**. Scroll to zoom, drag to orbit and use **Close inspection** on a selected warrior. **Reduced effects** keeps observed terrain, fog and fire visible with less motion. The [WebGL 2 builder](http://localhost:4173/?mode=setup&renderer=webgl) selects the backend used in the faster Mac run below. Import [Moonlit Ford](benchmarks/m4-moonlit-ford-setup.json) for a small custom matchup or [Meadow at full strength](benchmarks/m4-full-field-setup.json) for the qualification fixture.

**Simpler distant shadows** is a per-battle setting for crowded overviews. It uses body shadows on low-detail warriors and keeps full shadows on close figures. Battles start with full shadow detail.

### Play a downloaded archive

Extract the static web archive into `shieldwall-web`. From its parent directory, serve the contents with the same pinned nginx image used by the production build.

```sh
docker run --rm --init -p 127.0.0.1:4174:8080 --mount "type=bind,source=$PWD/shieldwall-web,target=/usr/share/nginx/html,readonly" nginx/nginx-unprivileged:1.31.9-alpine@sha256:60214a103e6f38e953ff957f34b1f2e97a9db801ab2df3821da955d0fe6cadd6
```

Open the [scenario builder on port 4174](http://localhost:4174/?mode=setup). The standalone container check verified the builder page, simulation Worker and warrior asset from the extracted archive.

## Rebuild a release archive

Run the archive qualifier from a checkout with the target commit available locally. Use a new output directory.

```sh
bash scripts/qualification/package-static-web.sh m4-sandbox-preview-13 \
  "$PWD/test-results/preview-13-rebuild"
```

The script builds the archive from the selected commit and compares the static production files with a fresh container build. It normalizes the archive with the commit timestamp, checks its SHA-256 digest, and exercises the command, builder and warrior art tests against the extracted archive. The output includes source and tooling provenance, logs and any browser artifacts. A failed run keeps its evidence and an `INCOMPLETE` marker.

The Mac container run reproduced Preview 7's published web archive byte for byte. Preview 12 used the same helper and passed all five tests against the extracted archive. Its static files matched the bundle tested on the native Mac and the files served by the production container. [Preview 12 checksums](https://github.com/liveweird/shieldwall/releases/download/m4-sandbox-preview-12/SHA256SUMS).

Preview 13 passed the five archive smoke tests and two additional Ridge and Fence tests against the extracted bundle. Its static files matched the local production preview. Both downloaded archives and the checksum manifest matched the tested files. [Preview 13 checksums](https://github.com/liveweird/shieldwall/releases/download/m4-sandbox-preview-13/SHA256SUMS).

## Repeat the scale checks

Run the headless and browser workloads separately to avoid contention. Both use the same six fixed-seed arena and weather variants, all at 100 versus 100. The headless check requires a complete battle and exact replay. The browser check imports the chosen fixture, uses the ordinary scenario and order controls, measures frame intervals and achieved tick rates, and restarts the match three times after its outcome. The default driver launches Chromium with software WebGL 2.

The headless report breaks out one simulation tick and one Reed observation. Its throughput includes both. The browser report tracks visible-page frame intervals, achieved rates and the page's JavaScript heap after collection. It can also collect Worker heap with the option below. GPU memory, physical display refresh rates and cross-platform performance require separate measurements.

On macOS, use the native Chrome launcher from the repository root. Start the production preview first and build the browser driver image before the timed run. Pass the address as seen by Chrome and choose a new output directory under an existing parent.

```sh
docker compose --profile test build browser
SHIELDWALL_QUALIFICATION_CASE=gate-wet \
  SHIELDWALL_QUALIFICATION_RENDERER=auto \
  SHIELDWALL_QUALIFICATION_FULL_BATTLE_RUNS=2 \
  SHIELDWALL_QUALIFICATION_SOAK_FRAME_TIMING=1 \
  bash scripts/qualification/qualify-native-chrome.sh http://127.0.0.1:4173 \
    "$PWD/test-results/native-rainy-gate-webgpu"
```

The launcher uses the host's existing Chrome in a temporary profile with an ephemeral DevTools port. It resolves the prebuilt driver image to an ID, records that ID in `driver-image.txt` and mounts the port file read-only. Keep the Chrome window visible during timing. The output also contains `report.json`, separate driver and Chrome logs, and an `INCOMPLETE` marker if the run or Chrome teardown fails. Use a second output directory and omit `SHIELDWALL_QUALIFICATION_RENDERER` to test WebGL 2. Run the renderers sequentially.

The pinned-image launcher completed two rainy Gate battles on native WebGPU from the Preview 18 archive, matched the published terminal observations and retired five Workers. Container exercises verified the incomplete marker and exit status for a missing image, a browser startup failure, a driver failure and a stalled browser shutdown. [Launcher repeat](benchmarks/m4-preview-18-archive-mac-repeat.json).

To configure the DevTools connection directly, start the host's Chrome with a dedicated temporary user data directory and `--remote-debugging-port=0`. Set `SHIELDWALL_CHROME_PORT_FILE` to the resulting profile's `DevToolsActivePort` path. The driver reads the port and browser WebSocket path through the read-only mount and resolves the Docker host's IPv4 address. It imports a file payload into its own browser context and closes that context at the end.

```sh
docker run --rm --init --shm-size=1g \
  --mount "type=bind,source=$SHIELDWALL_CHROME_PORT_FILE,target=/run/shieldwall-cdp,readonly" \
  --env SHIELDWALL_QUALIFICATION_CDP_PORT_FILE=/run/shieldwall-cdp \
  --env SHIELDWALL_QUALIFICATION_BASE_URL=http://127.0.0.1:4173 \
  --env SHIELDWALL_QUALIFICATION_CASE \
  --env SHIELDWALL_QUALIFICATION_RENDERER \
  --env SHIELDWALL_QUALIFICATION_RENDER_DIAGNOSTICS \
  --env SHIELDWALL_QUALIFICATION_DEVICE_SCALE_FACTOR \
  --env SHIELDWALL_QUALIFICATION_WORKER_MEMORY \
  --env SHIELDWALL_QUALIFICATION_FULL_BATTLE_RUNS \
  --env SHIELDWALL_QUALIFICATION_SOAK_FRAME_TIMING \
  shieldwall-browser pnpm exec tsx scripts/qualification/browser.ts > gpu-qualification.json
```

Use the preview URL as seen by Chrome. The example uses OrbStack on the reference Mac, where `host.docker.internal` reaches Chrome's loopback DevTools port. For other network layouts, the qualifier accepts a reachable DevTools endpoint through `SHIELDWALL_QUALIFICATION_CDP_URL`.

Set `SHIELDWALL_QUALIFICATION_CASE` to `meadow`, `meadow-fog`, `ford`, `ford-night`, `gate` or `gate-wet`. An unset value runs Meadow. The driver requires each fixture's expected opening contacts, final tick and draw reason. The paused camera checks verify contact counts in foggy Meadow, moonlit Ford and rainy Gate from overview and close inspection. Rainy Gate also checks its visible rain.

Set `SHIELDWALL_QUALIFICATION_DISTANT_SHADOWS=simpler` to qualify the existing **Simpler distant shadows** option. The driver selects it before every measured battle, checks that ordinary restarts restore full detail, and records the selected mode in `distantShadowDetail`. An unset value or `full` exercises the default shadow detail.

Set `SHIELDWALL_QUALIFICATION_DEVICE_SCALE_FACTOR=2` to measure a higher-resolution battle canvas in the same CSS viewport. With that option the graphics report includes the browser's actual device pixel ratio alongside the canvas dimensions.

Set `SHIELDWALL_QUALIFICATION_WORKER_MEMORY=1` to also measure the simulation Worker. The option uses the port file or an explicit WebSocket CDP endpoint. It collects JavaScript heap figures after garbage collection at load, finish and each restart, outside the performance windows. The qualifier checks that each replacement and closing its browser context retire the corresponding Worker target.

Set `SHIELDWALL_QUALIFICATION_FULL_BATTLE_RUNS` to an integer from 2 through 50 for a repeated-battle soak. This uses the same Chrome tab and Worker-memory checks. The first run measures the normal camera and speed sequence. The remaining battles run at 4×, then the qualifier checks three paused restarts. Each completed battle records the page and Worker heaps, the elapsed time, the outcome and a final faction observation digest. The digests exclude per-session battle and command IDs. An unset value or 1 runs the ordinary qualifier.

Set `SHIELDWALL_QUALIFICATION_SOAK_FRAME_TIMING=1` during a soak to record frame p95, frame p99 and achieved speed over each repeat. A repeat measures the interval from the first frame reporting a 4× request through the first frame showing the finished battle. The `finish.continuous4x` record includes the observed tick bounds. Keep the test tab visible and let the requested speed stay at 4× throughout a repeat.

Set `SHIELDWALL_QUALIFICATION_PROFILE=chrome-trace` for a light Chrome trace of the ordinary 4× sample or `page-cpu` for a V8 page CPU profile. Both use a native Chrome DevTools connection. When profiling is enabled, the launcher mounts the new output directory so the driver writes the artifact alongside `report.json`. The report records the requested mode and names the artifact after a successful capture. The trace marks the beginning and end of the measured frame window. Deadlines cover the frame capture, DevTools commands, trace stream and profiler cleanup. Use the profiled run for attribution and a separate ordinary run for the frame budget.

Both profiling modes completed native WebGPU battles from the Preview 19 archive using the same pinned driver image. Rainy Gate drew at tick 3,600 in both runs and eight Workers retired. The Chrome trace contained one 4.50-second marked window, and the page CPU profile contained 6.72 seconds of elapsed capture. Container tests cover a lost profiler reply, a stalled trace read and close, and stalled frame capture.

The regular test command caps Vitest at two workers. Long deterministic simulations share the container's CPU budget, and the functional cases assert in-game ticks. The standalone workloads supply the wall-clock performance measurements.

The six-case native WebGPU run used the Preview 7 bundle on the M5 Max. Meadow, daylight Ford, dry Gate and rainy Gate opened with 100, 96, 100 and 100 visible enemies respectively. Foggy Meadow and moonlit Ford opened with zero. All six finished with their expected draw, reached approximately 4× during the maximum-rate window and passed three restarts. An additional moonlit Ford battle matched its final observation digest and reported outcome. Chrome retired all 25 simulation Workers across these runs.

| Fixture | Overview 1× frame p95 | Close 1× frame p95 | Overview 4× frame p95 |
| ------- | --------------------: | -----------------: | --------------------: |
| Meadow | 33.4 ms | 41.7 ms | 50.0 ms |
| Foggy Meadow | 17.0 ms | 25.1 ms | 33.4 ms |
| Daylight Ford | 42.0 ms | 33.4 ms | 50.1 ms |
| Moonlit Ford | 16.8 ms | 25.0 ms | 25.1 ms |
| Dry Gate | 42.8 ms | 35.0 ms | 41.7 ms |
| Rainy Gate | 41.7 ms | 42.0 ms | 33.5 ms |

[Mac six-case browser report](benchmarks/m4-mac-six-case-browser.json).

The shared qualifier passed 500 containerized headless tests, including the six opening contact checks, and reproduced all six published replay files byte for byte.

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

To match a CPU profile to individual ticks, collect the profile and tick samples in the same process. Profiling adds overhead, so run this separately from performance comparisons.

```sh
docker compose run --build --rm -T \
  -v "$PWD/test-results/qualification:/reports" tools \
  node --cpu-prof --cpu-prof-dir=/reports --cpu-prof-name=gate-wet.cpuprofile \
  --expose-gc --import tsx scripts/qualification/headless.ts \
  --case gate-wet --thread-cpu --tick-samples-dir /reports
```

The `gate-wet-tick-samples.json` sidecar has a version, fixture identifier, tick frequency and one row per completed simulation tick. Each row has the tick number and monotonic `startMicros` and `endMicros` in the same time base as the CPU profile in the tools container. These windows exclude observation, trace export and replay. With `--thread-cpu`, each row also includes `threadCpuMicroseconds` for ranking busy ticks. The standard qualification report keeps the same fields.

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

### Full-strength CPU matchups

Run the AI matrix separately from timing work. It uses ordinary command ingress, the full sandbox roster and Rapier. Each arena pair keeps its seed, conditions and roster fixed. The second setup either lets both factions use the CPU policy or leaves Reed without player orders. The report includes executed, rejected, cancelled and pending orders by faction and order kind, the terminal force state and exact replay verification.

```sh
docker compose run --build --rm -T tools pnpm exec tsx scripts/qualification/aiMatrix.ts
```

Use `--case gate-cpu` to repeat one matchup.

| Arena | Strategy | Seed | Final tick | Outcome | Executed CPU orders |
| --- | --- | ---: | ---: | --- | ---: |
| Meadow | Player opening | 724601 | 2371 | Mutual break | 53 |
| Meadow | CPU versus CPU | 724601 | 3600 | Time limit | 223 |
| Ford | Player opening | 724613 | 3600 | Time limit | 27 |
| Ford | Reed without orders | 724613 | 3600 | Time limit | 2 |
| Gate | Player opening | 724631 | 3600 | Time limit | 28 |
| Gate | CPU versus CPU | 724631 | 2099 | Hill victory | 85 |

All six traces in this baseline replayed exactly. CPU archers retained their full allowance of 600 arrows per faction in all six matchups. The Ford player-opening case rejected eight Hill move submissions as `impassable-terrain`. The matrix was recorded before the ruleset updates below. [CPU matchup report](benchmarks/m4-sandbox-ai-matrix.json).

An instrumented repeat preserved the outcomes and exact replay for all three player openings. In 303 Hill bow group decisions, a later friendly obstruction vetoed the group after an earlier archer's candidate lane had cleared the CPU check. All eight Ford rejections came from the Hill axemen. Each planned endpoint passed with offsets from current positions and blocked one slot in the intended formation. [AI diagnosis](benchmarks/m4-sandbox-ai-diagnostics.json).

### Ford destination preflight

New Reedwater Ford sandbox battles use `m3-weather-v2`. The CPU checks where its intended formation can stand before it plans a fresh advance or reconnaissance route. The check shares move ingress geometry and uses only the group's owned slots and public terrain. The route still accounts for the warriors' current positions. [Battle protocol](../architecture/battle-protocol.md#formation-destination-preflight).

In the daylight matrix matchup at seed 724613, the first changed command was at tick 851. Hill changed from an impassable move to an executed formation order. The revised battle had 45 executed CPU orders and zero rejections, compared with 27 executions and eight rejections in weather v1. Both battles reached the time limit and replayed exactly. All six published legacy traces still replayed byte for byte from their recorded scenarios. [Ford comparison](benchmarks/m4-ford-destination-preflight.json).

At qualification seed 724601, the new daylight and moonlit Ford fixtures both reached a draw at tick 3,600. They recorded 9.28 and 5.41 ms tick p95. All 514 headless tests and four focused browser tests passed. Native Chrome completed both fixtures twice on each renderer and retired all 20 Workers. Both renderers matched the final observation within each fixture. The moonlit observation also matched Node. The daylight Node and Chrome digests differ, as they did in the previous two previews. [Ford rollout evidence](benchmarks/m4-ford-destination-preflight.json).

Both revised Ford traces matched byte for byte between Linux arm64 and emulated x86-64. The x86-64 container also reproduced its six earlier recorded traces. The separate daylight Node and Chrome comparison found 99 final numeric differences, all within about 6.4 × 10⁻¹⁴. The outcome and all nonnumeric fields matched. [Linux architecture comparison](benchmarks/m4-ford-rollout-linux-amd64.json) · [Daylight Chrome comparison](benchmarks/m4-ford-browser-runtime.json).

### Timber Gate screened archery

New Timber Gate sandbox battles use `m3-structures-v3`. Each archer checks that their own firing lane is clear before drawing and again at release. The CPU can order Shoot when one archer has a clear lane. Players use the same group Shoot order and lane checks. Arrows in flight still collide with warriors, shields and terrain. [Battle protocol](../architecture/battle-protocol.md#screened-archery).

The full-strength formation matrix issued ordinary form orders at tick zero and confirmed arrival before starting the attack at tick 180. The wide opening used 12 files of Reed bowmen. The deep opening used four files of bowmen and eight files of spearmen. Each pair kept the weather, seed, roster and orders fixed. [Formation data](benchmarks/m4-screened-archery-formations.json).

| Opening | Weather | Hill arrows before → after | Friendly body hits before → after | Tick p95 with v3 |
| --- | --- | ---: | ---: | ---: |
| Wide | Daylight | 0 → 229 | 55 → 0 | 8.05 ms |
| Deep | Daylight | 0 → 236 | 35 → 0 | 8.54 ms |
| Wide | Heavy rain | 0 → 175 | 34 → 0 | 8.86 ms |
| Deep | Heavy rain | 0 → 148 | 60 → 0 | 7.69 ms |

All eight battles drew at tick 3,600 and replayed exactly with zero rejected CPU orders. Two screened cases recorded one friendly shield block each. Tick timing measures the complete battles, including changes in tactics and projectile flight after the opening.

In the ordinary full-strength builder qualification, Hill released 163 arrows in daylight and 204 in heavy rain. Both Gate battles reached a draw at tick 3,600. The four current Meadow and Ford traces matched the published Preview 10 traces byte for byte, and all six archived Preview 10 scenarios replayed to their original bytes. Container verification passed 524 headless tests and six focused browser checks.

Native Chrome completed two battles per condition and renderer. Each fixture matched its final observation across all four runs. Chrome retired all 20 Workers. At 1244 × 892, sustained 4× frame p95 measured 25.4–26.2 ms on WebGL 2 and 33.4 ms on WebGPU. The WebGPU results exceeded the provisional 33.3 ms target by 0.1 ms in both conditions. [Preview 11 qualification archive](https://github.com/liveweird/shieldwall/releases/download/m4-sandbox-preview-11/shieldwall-sandbox-preview-11-evidence.tar.gz).

The daylight Gate trace matched byte for byte across Linux arm64 and emulated x86-64. The rainy traces matched in commands, AI decisions and outcomes. Eleven numbers differed by at most 2.5 × 10⁻¹⁴. Node and Chrome matched outcomes and all nonnumeric fields for both fixtures.

### Screened archery target selection cost

Each target search calculates a contact's distance once and reuses it when sorting. The selector still ranks by observation time, distance and entity identifier. It checks personal sight and known static obstructions in that order. The focused tests cover range boundaries, distance ties, sight checks and empty contact slots.

The paired runs alternated which session advanced first on each tick to reduce the effect of host load. The archer-heavy match used 75 bowmen, 20 spearmen and five axemen per faction. Each pair reproduced the same trace byte for byte. The host was busier in the final series, so the timings compare the implementations within each pair. The full-field reference budgets remain open. [Target selection qualification](benchmarks/m4-screened-target-distance.json).

| Timber Gate workload | Wall tick p95 before → after | Wall tick p99 before → after |
| --- | ---: | ---: |
| Daylight | 16.73 → 16.04 ms | 28.64 → 26.40 ms |
| Heavy rain | 15.93 → 15.33 ms | 29.70 → 28.57 ms |
| Archer-heavy daylight | 18.76 → 15.34 ms | 34.95 → 26.10 ms |

V8 recorded about 20% fewer allocated bytes in both archer-heavy pairs with verbose GC tracing. The traced collection pauses varied substantially across runs. A separate observer run without verbose tracing recorded 512 → 360 ms and 1,551 → 465 ms of total collection pauses in the two opposite-order comparisons. Every observed battle reproduced the same trace. The six current fixtures matched Preview 11 byte for byte, and both archived Timber Gate v1 fixtures replayed exactly. Container verification passed 530 headless tests.

Eight native Mac battles matched the Preview 11 final observations and retired all 20 Workers. Sustained 4× frame p95 measured 25.7–26.2 ms on WebGL 2 and 33.4 ms on WebGPU at 1244 × 892. Both Linux x86-64 Timber Gate traces matched their Preview 11 equivalents byte for byte. [Preview 12 evidence archive](https://github.com/liveweird/shieldwall/releases/download/m4-sandbox-preview-12/shieldwall-sandbox-preview-12-evidence.tar.gz).

### Formation route search work

Two full-strength Preview 12 probes counted work in successful CPU formation routes. Both completed at tick 3,600 and matched the release traces byte for byte. Over 99% of CPU lattice expansions came from successful advances in each fixture. There were no identical routes within an AI decision, so the follow-up measured work inside the searches.

| Work during AI route search | Rainy Timber Gate | Daylight Reedwater Ford |
| --- | ---: | ---: |
| Lattice nodes expanded | 116,399 | 47,734 |
| Exact edge costs reused | 213,271 | 111,213 |
| Member sweeps evaluated | 1,539,485 | 1,016,611 |
| Frontier entries with estimates strictly above a queued destination | 15,895 | 15,811 |

The queue-cutoff candidate leaves accepted costs and predecessors in place and omits entries whose estimates strictly exceed the queued destination. A directed-cost regression confirmed that equal estimates still permit a node to expand before the destination. Both paired traces stayed exact. The rainy Gate thread CPU p95 fell from 18.79 to 18.08 ms. Ford rose from 22.82 to 23.07 ms at p95 and from 33.71 to 35.01 ms at p99. The host was busy during both pairs. A separate heuristic distance cache also produced mixed results.

An instrumented comparison estimated that trying the previous most expensive member first could skip 7,759 and 17,377 more AI search sweeps before counting work the new order could add. A smoothing budget could skip 3,379 and 1,644 AI smoothing sweeps. These are small opportunities relative to the member sweeps already performed during search.

A separate candidate reused the same temporary sweep points within a route. It cut allocation by 3.9% in Ford and 5.3–5.5% in rainy Gate over 384,000 calls per sample. Both comparison orders took more thread CPU time on the recorded sweep inputs. The battle comparisons lowered thread CPU p99 in all four pairs on a heavily loaded host. Wall-clock p99 rose in three pairs, including both Ford runs. All eight battle exports from these comparisons matched the published traces byte for byte.

| Fixture and initial tick order | Thread CPU p99 before → after | Wall-clock p99 before → after |
| --- | ---: | ---: |
| Rainy Gate, control first | 44.05 → 40.93 ms | 150.54 → 145.01 ms |
| Rainy Gate, candidate first | 28.76 → 28.18 ms | 77.13 → 78.55 ms |
| Daylight Ford, control first | 37.59 → 31.22 ms | 62.05 → 67.28 ms |
| Daylight Ford, candidate first | 40.61 → 37.28 ms | 91.06 → 97.25 ms |

The lower-load repeat sampled a one-minute host load of 7.79–12.54 over 22 readings. Both maps changed direction with the initial tick order. Thread CPU p99 followed the same direction as wall-clock p99 in each pair. The candidate stayed isolated because the wall-clock gain did not repeat. All eight exports again matched Preview 12 byte for byte.

| Fixture and initial tick order | Thread CPU p99 before → after | Wall-clock p99 before → after |
| --- | ---: | ---: |
| Rainy Gate, control first | 16.34 → 15.87 ms | 17.12 → 16.38 ms |
| Rainy Gate, candidate first | 23.83 → 24.69 ms | 25.89 → 26.08 ms |
| Daylight Ford, control first | 22.57 → 22.22 ms | 23.86 → 23.49 ms |
| Daylight Ford, candidate first | 19.09 → 19.73 ms | 19.73 → 20.85 ms |

A scalar travel-cost prototype skipped the fatigue calculations that route planning discards. It matched all 8,003 recorded and boundary sweeps per fixture. Six controlled pairs measured mixed thread CPU timings, so it remains experimental. [Route work counters and measurements](benchmarks/m4-route-search-work.json).

### Preview 12 tick budget repeat

The six published 100-versus-100 fixtures each ran in a single timed session and replayed byte for byte. One-minute host load ranged from 9.33 to 40.19 across the matrix. Every fixture exceeded the provisional 10 ms p95 budget under both clocks. All thread CPU p99 values were below 33.3 ms. Under wall time, both Meadow conditions and daylight Ford exceeded that p99 target. The changing host load leaves reference acceptance open.

| Fixture | Wall p95 | Wall p99 | Thread CPU p95 | Thread CPU p99 |
| --- | ---: | ---: | ---: | ---: |
| Daylight Open Meadow | 51.95 ms | 81.30 ms | 17.17 ms | 24.79 ms |
| Foggy Open Meadow | 54.45 ms | 90.99 ms | 18.03 ms | 27.61 ms |
| Daylight Reedwater Ford | 21.91 ms | 37.65 ms | 20.69 ms | 30.55 ms |
| Moonlit Reedwater Ford | 17.84 ms | 25.44 ms | 15.00 ms | 18.84 ms |
| Daylight Timber Gate | 15.83 ms | 31.23 ms | 15.38 ms | 29.51 ms |
| Rainy Timber Gate | 20.10 ms | 30.48 ms | 18.97 ms | 28.00 ms |

AI updates are scheduled every ten ticks. They coincided with 35 of the 36 highest thread CPU ticks in daylight Timber Gate, 34 in daylight Ford and rainy Gate, and 32 in foggy Meadow.

A separate V8 profile aligned samples to the 36 highest thread CPU ticks after tick 30. Both daylight fixtures replayed byte for byte. The AI formation-route stack appeared in 44.0% of those samples at Timber Gate and 39.2% at Ford. Observation appeared in 5.1% and 6.2%. Terrain sweep inspection had the highest self sample count in both fixtures, which makes the sweep kernel the next profiling target. Inclusive shares overlap. [Tick budget, cadence and profile evidence](benchmarks/m4-route-search-work.json).

A geometry probe counted about 1.28 million AI search sweeps at daylight Gate and 1.02 million at daylight Ford. Only 0.44% and 0.75% stayed strictly inside one terrain triangle with the probe's margin. Endpoints fell in neighboring cells on one grid axis in 32.5% and 26.2% of those sweeps. Both complete traces matched Preview 12 byte for byte. Use the neighboring-cell cases when testing whether a simpler segment split saves time. [Sweep geometry counts](benchmarks/m4-route-search-work.json).

A single-crossing prototype placed the grid fraction in order before applying the existing diagonal checks. Rainy Gate tick CPU p95 moved from 21.07 to 21.46 ms and from 21.26 to 22.32 ms in the reverse pair during shared host activity. Gate and Ford matched their control traces byte-for-byte. The shortcut remains isolated given the measured slowdown. [Grid crossing trial](benchmarks/m4-grid-crossing-ordering-trial.json).

Sweep inspection now samples adjacent breakpoint elevations in order during cost accumulation. It keeps the same grid and diagonal fractions and avoids building a second array of ground points. Callers that need the full polyline still receive it. Median thread CPU fell from 1.00 to 0.83 µs per sampled rainy Gate sweep and from 1.40 to 1.14 µs per sampled Ford sweep. All 4,096 sampled sweeps per case matched exactly.

The standalone Gate timing pairs varied with host activity. Alternating the control and candidate on every tick in the same process gave a closer comparison. Excluding the first 150 ticks, rainy Gate tick CPU p95 moved from 19.70 to 18.51 ms and Ford moved from 12.43 to 11.64 ms. Both reached tick 3,600 with identical full traces. The separate standalone Gate and Ford runs also reproduced their control traces byte-for-byte. The provisional 10 ms p95 budget remains open for both cases. [Sweep point qualification](benchmarks/m4-streamed-sweep-points-qualification.json).

Reusing three route-search arrays reduced paired tick CPU p95 by 0.7% at rainy Gate and 2.7% at daylight Ford. Both traces matched. The route workspace reuse stays isolated given the modest gains.

Route costing now requests only the scalar travel cost from the shared sweep kernel. The scalar mode can reject forbidden terrain immediately and skip calculating effort and aggregate speed. The detailed inspection used for movement and diagnostics retains all its fields.

Two prototype pairs per fixture reduced tick CPU p95 every time. The final candidate distinguishes impassable terrain from a traversable sweep whose numeric cost overflows. This preserves the route cutoff's handling of incomplete edge costs. The final paired runs lowered p95 from 13.98 to 13.00 ms at rainy Gate and from 13.00 to 12.00 ms at daylight Ford, with exact full traces. The corresponding p99 values moved from 24.04 to 21.21 ms and from 19.31 to 17.51 ms. Both fixtures still exceeded the provisional 10 ms p95 budget. The integrated version passed 565 tests and replayed all six published Preview 12 traces byte for byte. [Route workspace and scalar sweep measurements](benchmarks/m4-scalar-sweep-cost-qualification.json).

Native Chrome ran the integrated rainy Gate battle to tick 3,600 on each renderer and passed three restart checks per renderer. The 1244 × 892 canvas held 4× across the sampled overview window. Frame p95 measured 41.7 ms on WebGL 2 and 50.0 ms on WebGPU, above the provisional 33.3 ms target. [Mac timing samples](benchmarks/m4-scalar-sweep-cost-qualification.json).

A follow-up probe found one exact repeat between AI planning and command installation across 650 installation searches. Of the 1,651 AI searches across rainy Gate and daylight Ford, 1,042 repeated the previous decision's exact inputs. The repeated calls expanded 134,786 of 164,133 AI search nodes and returned identical routes. Both battle traces matched Preview 12 byte for byte. [Adjacent AI decision probe](benchmarks/m4-ai-route-reuse-qualification.json).

Each CPU commander can reuse exact routes from its own preceding decision when the faction's navigation layout, normalized wetness and ordered formation geometry match. In the two measured battles, executed AI route searches fell from 1,651 to 609 and their node expansions fell from 164,133 to 29,347. In the two alternating comparisons, rainy Gate tick CPU p95 moved from 11.00 to 9.00 ms and from 13.81 to 11.00 ms. At Ford it moved from 8.99 to 6.00 ms and from 9.00 to 6.00 ms. All four paired battle traces matched exactly. [AI route counts and timings](benchmarks/m4-ai-route-reuse-qualification.json).

The integrated six-fixture run reproduced all six Preview 12 traces byte for byte. Four fixtures met the 10 ms p95 target. Daylight Gate measured 10.71 ms and rainy Gate measured 11.53 ms. All six p99 measurements were within the 33.3 ms tick budget. [Integrated timing matrix](benchmarks/m4-ai-route-reuse-qualification.json).

A separate Preview 18 headless run reproduced all six reference traces byte for byte. Simulation thread CPU p95 ranged from 10.64 to 12.54 ms, above the 10 ms target in all six fixtures. Thread CPU p99 ranged from 13.49 to 25.37 ms, within the 33.3 ms budget. The one-minute host load rose from 16.27 to 24.08 over the run. [Preview 18 tick repeat](benchmarks/m4-preview-18-tick-repeat.json).

A trial skipped the water or slope multiplier calculation when the input was zero. It reproduced 4,096 sampled sweeps per fixture and both full traces exactly. Median sampled sweep CPU fell from 0.391 to 0.324 µs at rainy Gate and from 0.549 to 0.426 µs at daylight Ford. Full-battle tick p95 stayed at about 7.00 and 6.00 ms respectively in that paired run. The trial stays isolated given the flat battle timings. [Zero-depth and zero-gradient trial](benchmarks/m4-dry-flat-sweep-trial.json).

An instancing trial reduced draw submissions for stowed shields and sidearms by about 190 per sampled frame on both renderers. Six fixed views per renderer matched exactly on WebGL 2 and differed by at most one RGB level across up to 23 pixels on WebGPU. All 16 timed battles matched the published terminal observation and retired 40 Workers. Whole-battle frame p95 rose on both renderers in the first pair and fell in the reverse pair as host load varied. The trial stays isolated given the inconsistent timings. [Stowed gear instance trial](benchmarks/m4-stowed-gear-instance-trial.json).

A route probe measured the remaining opportunity to reuse partial formation sweeps after an early cutoff. In rainy Gate, a bounded prefix cache could skip 11,119 of 1,212,385 route member sweeps. It could skip 8,666 of 1,084,357 sweeps in the 180 slowest ticks from the earlier CPU profile. The instrumented battle reproduced the Preview 18 trace byte for byte. The measured savings stayed below 1% in both samples, so the prefix cache stays isolated. [Route prefix recurrence trial](benchmarks/m4-route-prefix-recurrence-trial.json).

Faction observations now copy each enemy contact's nested fields in the whole-observation clone. In four alternating comparisons, mean observation thread CPU fell by 13–16%. Rainy Gate tick CPU p95 fell from 10.51 to 9.99 ms and from 10.00 to 9.03 ms. All eight battle traces matched their published references. A regression mutates a visible enemy's position and bow equipment in one public observation, then checks that the next observation returns independent values. [Contact publication timings](benchmarks/m4-contact-publication-qualification.json).

A sight frame now computes each observer's direction components once for its facing checks. In a separate pair of rainy Gate repeats, tick CPU p95 fell from 9.67 to 9.00 ms and from 8.26 to 7.96 ms. Foggy Meadow mean tick CPU fell in both repeats, and its p95 rose from 6.60 to 6.76 ms before measuring 6.00 ms for both variants in the reverse repeat. Both fixtures matched the published traces and sampled intermediate observations. [Sight heading timings](benchmarks/m4-contact-publication-qualification.json).

With both changes enabled, mean observation CPU fell from 1.60 to 1.38 ms at rainy Gate and from 1.26 to 1.15 ms at foggy Meadow. Tick CPU p95 measured about 9.00 ms for both rainy Gate variants and fell from 8.52 to 8.01 ms at foggy Meadow. The matching traces and intermediate observations cover the exact implementation that passed all 572 container tests. [Combined timings](benchmarks/m4-contact-publication-qualification.json).

The integrated Linux arm64 matrix matched all six published traces byte for byte. Simulation thread CPU p95 ranged from 7.37 to 10.00 ms and p99 from 11.90 to 20.18 ms. All six met the CPU targets in this run. Wall-clock tick p95 remained above 10 ms in daylight Ford, moonlit Ford and rainy Gate. [Integrated matrix](benchmarks/m4-contact-publication-qualification.json).

The Preview 19 archive reached sustained 4× frame p95 of 34.2 ms on WebGL 2 and 34.7 ms on WebGPU in the first native Mac pair. The reverse-order repeat at lower host load measured 25.5 and 33.3 ms. All eight final observations matched and 20 Workers retired. Foggy Meadow and rainy Gate also matched Preview 18 byte for byte within Linux x86-64. Final x86-64 and arm64 outcomes agreed, with numeric field differences up to 2.49 × 10⁻¹⁴. [Preview 19 native and platform evidence](benchmarks/m4-preview-19-native-qualification.json).

The remaining five Preview 19 fixtures completed 20 battles across native WebGL 2 and WebGPU at full shadow detail. All four final observations matched within each fixture, and Chrome retired 50 Workers. The 1× overview and close samples met the 33.3 ms frame p95 target throughout. Seven of ten sustained 4× samples met it. Dry Gate reached 33.7 ms on WebGL 2 and 34.1 ms on WebGPU, and daylight Meadow reached 33.4 ms on WebGPU. The two fog or night fixtures measured 10.3–17.6 ms at sustained 4×. [Preview 19 full-strength Mac fixtures](benchmarks/m4-preview-19-mac-fixtures.json).

#### Faction sight range

Tick-aligned profiles from three exact Preview 19 replays found formation routing on 46.1% of sampled stacks in the slowest 36 rainy Gate ticks and 36.0% at daylight Ford. At moonlit Ford, one call site under faction contact collection accounted for 26.1% of samples across the full battle and 20.1% in its slowest 180 ticks.

A faction sight query can now skip an enemy when even the nearest point in the box enclosing its conscious observers is beyond ambient sight range. Every possible contact still uses individual facing and line-of-sight checks. Firelight and smoke use the existing per-observer path. The regression checks an enemy at the exact range limit, a farther enemy beside an incapacitated observer, and sight extended by firelight.

Moonlit Ford tick CPU p95 fell from 6.00 to 4.00 ms and from 6.79 to 4.00 ms in the two paired runs. Rainy Gate fell from 5.95 to 5.81 ms and from 6.74 to 6.11 ms. Daylight Meadow improved by up to 0.37 ms. Daylight Ford rose by 0.03 ms in the first pair and fell by 0.47 ms in the reverse pair. Each complete trace and both factions' sampled observations matched. [Tick profiles and paired comparisons](benchmarks/m4-faction-sight-range-qualification.json).

The unprofiled integration run reproduced all six Preview 19 traces byte for byte. All six met the thread CPU budgets, with p95 at or below 9.94 ms and p99 at or below 22.43 ms to two decimal places. Daylight Meadow, dry Gate and rainy Gate still exceeded the 10 ms wall-clock tick p95 target.

### Preview 12 sustained rainy Gate repeat

Native Mac Chrome completed two 100-versus-100 battles on WebGL 2 and two on WebGPU from the extracted Preview 12 archive. Final faction observations matched the published native results byte for byte after removing per-run battle and command IDs. Chrome retired all ten Workers. At 1244 × 892, the second battle on each renderer held almost 4× from tick 0 through 3,600. Whole-battle frame p95 exceeded the provisional 33.3 ms target on both renderers in this repeat. The one-minute host load ranged from 9.00 to 20.08.

| Renderer | Achieved rate | Sustained frame p95 | Sustained frame p99 |
| --- | ---: | ---: | ---: |
| WebGL 2 | 3.97× | 41.8 ms | 50.6 ms |
| WebGPU | 3.99× | 58.4 ms | 75.1 ms |

The 1× overview and close-inspection windows also exceeded 33.3 ms on both renderers. [Native repeat measurements](benchmarks/m4-route-search-work.json).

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

All six traces from the published preview replayed byte for byte with the updated simulation. Container verification passed all 440 headless tests, and the four focused browser checks passed, including dense paused reselection and fog of war. The SwiftShader retest completed all five windows, the draw at tick 2,371 and three restarts after moving the paused sweep ahead of acceleration. [Raw SwiftShader retest](benchmarks/m4-full-field-swiftshader.json).

A fresh six-case headless run on the updated engine reached 117.5–162.6 ticks per wall-clock second and reproduced all six release traces byte for byte. Tick p95 ranged from 11.1 ms at moonlit Reedwater Ford to 26.3 ms at rainy Timber Gate. Rainy Timber Gate also had the highest p99 at 101.8 ms, so it remains the first case to investigate for simulation stalls. [Raw follow-up matrix](benchmarks/m4-full-field-headless-follow-up.json).

A separate tick-aligned rainy Gate profile attributed 76% of sampled CPU time in the slowest 36 ticks to AI terrain routing, mostly advance feasibility. A boolean reachability shortcut preserved the tested Gate and Ford traces but was discarded after the benchmarks. Gate throughput moved from 149.1 to 138.8 ticks per second on the first pair and 149.0 to 114.6 on repeat. Ford moved from 126.7 to 102.3 ticks per second. Gate p95 improved from 16.66 to 13.95 ms on the first pair and rose from 17.02 to 19.47 ms on repeat.

### Routing work and tick tails

The AI now skips an advance route query when its tactical state makes advance infeasible, including when a group can already engage. Weighted routing still runs for eligible advances. Separate instrumented full-strength runs recorded 2,356 → 1,965 route queries and 166,562 → 108,368 expanded nodes at rainy Timber Gate. Daylight Ford recorded 1,811 → 1,287 queries and 72,262 → 39,491 expanded nodes. Both traces matched the published bytes.

The terrain model precomputes the maximum triangle grade and water depth. It can skip enumerating the swept footprint when the entire heightfield is within both limits of the current traversal profile. Maps with unsafe triangles, including Ford for infantry, still check the actual footprint and shoreline. Both paths integrate the same slope, water, surface, vegetation and wetness costs.

An isolated cost-only terrain variant also preserved the rainy Gate trace. Its throughput gains failed to repeat, moving from 85.6 to 108.6 ticks per wall-clock second in one pair and 151.0 to 137.3 in reverse order. The preview keeps the shared sweep calculation for navigation and movement.

The combined AI and terrain checks were measured against the release code with Node 24 in the same arm64 tools image. The probe recorded time spent on the simulation thread as well as elapsed time. The median cost of publishing the unchanged Reed observation was 1.00 ms of thread CPU across all four runs. Shared-host load still affected elapsed timings. All four generated traces matched the published bytes. [First control](benchmarks/m4-gate-routing-one-baseline.json) · [First combined run](benchmarks/m4-gate-routing-one-combined.json) · [Repeat combined run](benchmarks/m4-gate-routing-two-combined.json) · [Repeat control](benchmarks/m4-gate-routing-two-baseline.json).

| Rainy Gate | Tick p95 thread CPU | Tick p99 thread CPU | Ticks per wall-clock second |
| --- | ---: | ---: | ---: |
| First pair, base → combined | 16.61 → 14.92 ms | 51.53 → 45.59 ms | 148.6 → 146.7 |
| Reverse order, base → combined | 20.70 → 15.81 ms | 57.23 → 47.44 ms | 122.1 → 150.3 |

Tick p95 and p99 thread time fell in both comparisons. Wall-clock throughput was mixed, and the p99 results still exceed the provisional 33.3 ms tick budget. All six full-strength preview traces replayed byte for byte with the combined changes. Container verification passed 445 headless tests and six focused browser checks for CPU battles, terrain routes and structures.

### Routing follow-up after Preview 3

In a new rainy Gate profile, the 36 highest thread CPU ticks accounted for 41.7% of all lattice cache misses. The run evaluated zero gate-mouth edges. Keeping the most recently used formation footprints within the existing 12-entry cache reduced lattice misses from 165,725 to 142,925 and footprint evictions from 247 to 222. Ground wetness changes clear the cache.

Terrain sweeps now share an endpoint bounds check with terrain sampling and skip sorting fractions that are already ordered and deduplicated. The sweep still samples the same points and integrates the same costs. Paired measurements combine the cache policy and these sweep changes and retain the published Gate and Ford traces byte for byte. [Routing counters and timing report](benchmarks/m4-cache-sweep-timing.json).

| Fixture and run order | Tick p95 thread CPU | Tick p99 thread CPU | Ticks per wall-clock second |
| --- | ---: | ---: | ---: |
| Rainy Gate, first pair | 14.00 → 13.17 ms | 47.42 → 34.91 ms | 151.4 → 158.1 |
| Rainy Gate, reverse order | 16.92 → 12.98 ms | 51.59 → 36.64 ms | 137.8 → 156.8 |
| Daylight Ford, candidate first | 21.00 → 20.00 ms | 57.05 → 32.85 ms | 131.9 → 143.1 |

Each row shows Preview 3 followed by the updated code. Tick p99 fell by 26–29% in rainy Gate and 42% in daylight Ford. Rainy Gate still exceeds the provisional 33.3 ms p99 target and both fixtures exceed the 10 ms p95 target. All six full-strength traces replayed byte for byte. The integrated build passed 462 headless tests and seven focused browser checks. The headless qualifier accepts `--thread-cpu` to report per-tick simulation and observation CPU time alongside elapsed time and exact replay verification.

```sh
docker compose run --build --rm -T tools node --expose-gc --import tsx \
  scripts/qualification/headless.ts --case gate-wet --thread-cpu
```

A fresh instrumented rainy Gate run found AI routing on 65% of sampled stacks in the 36 highest thread CPU ticks, and terrain sweeps on 57%. A prototype inserted a lone diagonal fraction directly into the sorted two-endpoint interval. Both pairs matched the published trace byte for byte. Tick p99 rose from 33.91 to 37.94 ms in the first pair and from 34.90 to 38.46 ms in reverse order, so the prototype was discarded.

The terrain model now stores two height differences alongside each existing triangle gradient. It retains the same diagonal tolerance and arithmetic order. A ground-segment split can use the triangle height directly, saving the surface, water and vegetation sample allocation at each endpoint. The largest supported grid adds 16,384 numbers, or 128 KiB of numeric payload before engine object overhead. [Paired thread CPU measurements](benchmarks/m4-terrain-coefficient-timing.json).

| Case and order | Tick p95 thread CPU | Tick p99 thread CPU | Ticks per wall-clock second |
| --- | ---: | ---: | ---: |
| Rainy Gate, baseline first | 12.93 → 11.97 ms | 33.73 → 29.56 ms | 173.0 → 175.4 |
| Rainy Gate, candidate first | 11.99 → 11.65 ms | 33.88 → 29.75 ms | 170.5 → 176.2 |
| Daylight Ford, baseline first | 16.98 → 14.88 ms | 26.87 → 21.74 ms | 168.1 → 179.1 |
| Daylight Ford, candidate first | 16.97 → 14.79 ms | 25.98 → 21.85 ms | 167.9 → 178.5 |

Both rainy Gate pairs reached the provisional 33.3 ms p99 thread CPU budget. Both fixtures still exceed the 10 ms p95 budget. All eight timed runs produced byte-identical copies of the published traces. The integrated build passed the full container verification and seven focused browser tests, and all six full-strength battles replayed byte for byte.

An additional prototype cached lattice centers and ordered neighbor lists. The rainy Gate traces stayed exact in both pairs, but tick p95 thread time moved from 10.99 to 11.00 ms and from 11.00 to 11.88 ms, with little throughput change. The prototype was discarded.

#### Sweep midpoint cost

On Preview 5, AI decisions ran on 34 of rainy Gate's 36 slowest ticks and 35 of daylight Ford's. Routing appeared on 71% of rainy Gate's sampled stacks in those ticks and 62% of Ford's. A prototype that reused route endpoint costs would have skipped 51 terrain sweeps in the whole rainy Gate battle and zero in its slowest 36 ticks. Ford had 1,041 repeated sweeps, including 654 in its slowest ticks. The endpoint cache was set aside before timing.

The sweep now reads the cell directly at each midpoint and calculates height only where the cell has water. It uses the same height, shoreline and movement calculations. The old and new implementations returned identical results for 8,000 sampled requests from each fixture. Across two isolated runs, mean thread CPU time fell by 12–13% in rainy Gate and 39–43% in Ford.

| Case and order                    | Tick p95 thread CPU | Tick p99 thread CPU | Ticks per wall-clock second |
| --------------------------------- | ------------------: | ------------------: | --------------------------: |
| Rainy Gate, baseline first        |    12.37 → 11.01 ms |    30.89 → 29.86 ms |               164.5 → 169.3 |
| Rainy Gate, midpoint first        |    17.93 → 15.94 ms |    47.55 → 38.61 ms |                 92.5 → 83.6 |
| Daylight Ford, baseline first     |    20.85 → 25.34 ms |    41.88 → 39.41 ms |                 79.8 → 47.2 |
| Daylight Ford, midpoint first     |    26.94 → 18.94 ms |    43.26 → 33.83 ms |                 46.4 → 66.0 |

The table shows Preview 5 followed by the midpoint change. All eight timed runs matched the published traces byte for byte. Rainy Gate p95 fell by 11% in both orders. Ford p95 and overall throughput varied with run order, and neither fixture consistently reached the tick budgets. [Profiles and timing samples](benchmarks/m4-midpoint-sweep-timing.json).

The integrated six-case matrix reproduced all published traces byte for byte. Its thread CPU p99 ranged from 8.39 to 31.38 ms and met the provisional 33.3 ms budget in this run. Four cases exceeded the 10 ms p95 budget. Rainy Gate recorded 11.00 ms p95 and 28.95 ms p99. The optional profile aligned 8,851 samples to its 3,600 tick windows. Meadow produced 2,371 windows with CPU fields omitted when thread timing was disabled. [Integrated timings](benchmarks/m4-midpoint-sweep-timing.json).

Container verification passed 481 headless tests and nine focused browser tests covering CPU skirmishes, terrain, weather, perception and destructible structures.

#### Sight snapshots and route work

The sight frame now copies the observed contact fields as it builds each snapshot. Positions, equipment and weapon states remain detached and frozen, including the nested ranged loadout. This saves the extra generic deep clone of every contact and keeps last-seen memory and the faction observation boundary intact.

About 96% of the rainy Gate terrain sorts had six values or fewer. Stable insertion sort handles these short lists, with the established order and tolerance for deduplication. At daylight Ford, only 1.9% of the footprint candidates exceeded the gradient or depth limit of the current traversal profile. The sweep skips rectangle intersection checks for cells whose two triangles are within both limits. Potentially unsafe cells still receive the same exact footprint clipping.

| Candidate and fixture                    | Metric                        | First run         | Reversed order    |
| ---------------------------------------- | ----------------------------- | ----------------: | ----------------: |
| Short sort, rainy Gate                   | Tick p95 thread CPU           | 11.93 → 10.95 ms  | 12.00 → 11.00 ms  |
| Footprint prefilter, daylight Ford       | Tick p95 thread CPU           | 14.93 → 13.95 ms  | 15.64 → 14.60 ms  |
| Sight snapshot, rainy Gate               | Mean ordinary tick thread CPU |   3.60 → 2.94 ms  |   4.97 → 4.01 ms  |
| Sight snapshot, daylight Ford            | Mean ordinary tick thread CPU |   3.48 → 2.86 ms  |   4.63 → 3.88 ms  |

Each row shows Preview 5 followed by one change. The two sessions advanced in alternating order at every tick and exercised the opposite order schedule on the repeat. Both sessions in every comparison reproduced the published traces byte for byte. The independent qualification matrix times a single session at a time. [Sweep counts and battle timings](benchmarks/m4-sight-and-route-timing.json).

Using the 12-footprint cache as the baseline, larger simulated capacities reduced rainy Gate's lattice sweep count by at most 0.7% across the battle and saved zero in its 36 slowest ticks. At Ford the best capacity saved 1.6% of the lattice sweeps in those ticks. The probe reproduced both published traces.

A separate probe counted exact member sweeps that different formation footprints could share. Its larger simulated cache peaked at about 220,000 entries at rainy Gate and covered 3.0% of lattice sweeps in the slowest 36 ticks. Ford covered 0.4% of those sweeps. The measured reuse was too small to justify the extra cache lookup and storage.

Two follow-up trials streamed sweep points and copied flat projectile start positions directly. Each preserved the compared replays byte for byte. Thread CPU p95 fell slightly, while mean and tail timings varied across the fixtures. Both trials were set aside.

The combined build passed container verification with 482 headless tests and 14 focused browser tests, including ranged combat, fire and fog of war. It reproduced all six published traces. In its independent matrix, simulation thread CPU p99 ranged from 8.00 to 28.42 ms. Foggy Meadow, daylight Ford and rainy Gate exceeded the provisional 10 ms p95 budget at 10.19, 11.94 and 10.96 ms respectively.

#### Morale update costs

The battle now reuses the current tick's morale projection when every warrior finishes the update with the same effective morale status. A status transition still triggers a fresh projection, including the influence change when a leader becomes shaken. Companion checks stop after two eligible nearby allies. Threat and routing pressure stop accumulating once their existing limits are reached, and the routing check uses the previous routing roster.

| Candidate                  | Ordinary tick mean thread CPU, rainy Gate | Ordinary tick mean thread CPU, daylight Meadow |
| -------------------------- | -----------------------------------------: | ----------------------------------------------: |
| Same-tick projection reuse |       5.83 → 5.24 ms and 5.17 → 4.75 ms     |            4.70 → 4.45 ms and 5.53 → 5.18 ms     |
| Companion support          |                          5.54 → 4.98 ms    |                               4.90 → 4.58 ms    |
| Threat and rout pressure   |                          5.35 → 4.85 ms    |                               4.75 → 4.39 ms    |

These are separate interleaved comparisons against Preview 5, with a second order schedule for projection reuse. All 16 full-strength runs reproduced the published traces, and the legacy melee morale scenario also matched its control. Tick p95 improved in each comparison. Rainy Gate p99 rose slightly in both projection reuse runs, while fewer ticks exceeded 33.3 ms. [Morale timings](benchmarks/m4-morale-timing.json).

The combined build passed 488 headless tests and ten focused browser tests, and matched the legacy morale replay and all six full-strength traces. In its independent matrix, four cases met the provisional 10 ms p95 budget. Daylight Ford and rainy Gate recorded 11.88 and 11.62 ms. All six p99 measurements were within 33.3 ms, with rainy Gate the highest at 32.70 ms.

#### Constant-height terrain

Rainy Gate has 729 identical height samples. On that terrain a sweep can read the validated constant height at contained points while keeping the same grid crossings, arithmetic and footing checks. The change reproduced all captured sweep outputs and battle traces. Rainy Gate p95 fell from 14.98 to 13.99 ms and from 15.71 to 13.89 ms in the two interleaved comparisons. Daylight Ford p95 moved from 14.93 to 14.73 ms. [Sweep and battle timings](benchmarks/m4-uniform-height-sweep-timing.json).

Against Preview 6, the two interleaved rainy Gate pairs recorded p95 of 17.92 → 16.85 ms and 11.88 → 10.98 ms. The candidate reached the 33.3 ms p99 target in both pairs. Daylight Ford p95 was within 0.09 ms of its control in each pair. The separate six-case run reproduced all six published traces and measured 10.78–18.00 ms p95. Rainy Gate was the only case above the 33.3 ms p99 target in that matrix, at 44.30 ms.

Tick-aligned profiles in the same build put terrain sweeps on 40.4% of sampled stacks in the slowest 180 rainy Gate ticks. In daylight Ford, ground contact appears on 17.0% of those stacks and terrain sweeps on 25.5%. These profiles were captured separately from the benchmark.

#### Ground contact and pressure distances

Ground-contact rays now use the terrain triangle height directly. The captured 12,000 rays in each fixture returned identical contacts. Daylight Ford's p95 improved from 10.87 to 8.94 ms and from 11.86 to 9.28 ms in the two interleaved pairs. Rainy Gate p95 improved from 13.46 to 12.86 ms and from 14.20 to 13.64 ms.

Flat movement spans use their horizontal distance for travel and effort. The two rainy Gate pairs recorded p99 of 25.94 → 23.87 ms and 22.66 → 20.93 ms. The candidate matched 8,000 recorded sweeps per fixture. A separate morale change checks the coordinate differences before calculating Euclidean distance. Mean simulation thread time on ticks without an AI decision fell 10–13% across its four pairs. Morale still uses exact circular range and individual sight. All 12 paired comparisons reproduced the published traces. [Contact and distance timings](benchmarks/m4-contact-and-distance-timing.json).

The combined container run passed 494 headless tests and 14 focused browser tests and reproduced all six full-strength traces. Five fixtures reached the 10 ms p95 target, including daylight Ford at 9.00 ms. Rainy Gate measured 14.23 ms p95 and 36.20 ms p99. Its AI decision ticks accounted for 210 of the 223 ticks above 10 ms and 40 of the 42 above 33.3 ms.

A follow-up skipped unit-valued grade and wading factors on level, dry spans. It matched every captured sweep and all four battle comparisons. Tick p95 moved by less than 0.1 ms in each pair, so the change was set aside. [Level and dry footing trial](benchmarks/m4-contact-and-distance-timing.json).

#### Route cost cutoff

The terrain search skips evaluating an edge when the neighbor already has a route that would beat even a zero-cost edge. This avoids unnecessary terrain sweeps while preserving route costs and tie handling. The interleaved rainy Gate pairs recorded p99 of 22.99 → 20.94 ms and 19.60 → 17.93 ms. Daylight Ford p95 moved from 8.89 to 8.00 ms and from 8.00 to 7.98 ms. All four battles reproduced the published traces and 42 focused terrain and AI tests passed. [Route cost timings](benchmarks/m4-route-cost-cutoff.json).

The first integrated run met both tick targets in all six cases while reproducing every published replay. Tick p95 ranged from 5.98 to 8.98 ms and p99 from 10.16 to 22.93 ms. Rainy Gate measured 8.84 ms p95 and 22.93 ms p99 in that run. Two isolated rainy Gate repeats stayed exact and recorded p95 of 10.98 and 7.93 ms, with p99 of 23.95 and 17.33 ms. The combined checkout passed 500 headless and eight focused browser tests.

#### Formation edge cutoff

The route search uses the largest terrain cost across a formation's member sweeps. During search relaxation, the largest cost seen so far is enough to reject an edge once it cannot improve the neighbor's current route. Endpoint checks, direct routes and smoothing still use complete edge costs. The cache stores complete results, including confirmed impassable edges.

A shadow run counted 1.53 million potentially avoidable member sweeps in rainy Gate and 313,000 in daylight Ford, before accounting for later exact cache lookups. The four interleaved pairs below all reproduced the Preview 8 traces byte for byte.

| Fixture and run order | Tick p95 wall time | Tick p99 thread CPU |
| --- | ---: | ---: |
| Rainy Gate, first pair | 7.32 → 7.39 ms | 15.99 → 11.69 ms |
| Rainy Gate, reverse order | 7.47 → 7.13 ms | 16.48 → 11.92 ms |
| Daylight Ford, first pair | 7.52 → 7.80 ms | 10.08 → 9.99 ms |
| Daylight Ford, reverse order | 7.62 → 7.84 ms | 10.97 → 10.00 ms |

Rainy Gate tick p99 thread CPU fell about 27–28%. Daylight Ford tick p95 increased by 0.22–0.28 ms wall time and stayed below 10 ms in both orders. The cache regression ties the incumbent during one route, then confirms a later route still checks the impassable member. Deliberately caching the incomplete cost makes the regression fail. [Formation edge timings](benchmarks/m4-route-member-cutoff.json).

All six integrated fixtures matched the published replay bytes and met both wall-clock tick targets. The matrix reached a maximum of 8.59 ms p95 and 15.14 ms p99. Two isolated rainy Gate repeats stayed exact at 7.24 ms p95, with p99 of 12.93 and 12.09 ms. All 505 headless tests and nine focused browser tests passed. [Integrated measurements](benchmarks/m4-route-member-cutoff.json).

### Mac production run

Chrome 159 on the Apple M5 Max completed the 200-warrior Meadow twice, using the default WebGPU path and forced WebGL 2. Both used the same 1920 × 1080 viewport, 1244 × 892 battlefield canvas, qualification sequence and production game commit `23a29a0`. Both executed the three opening orders, reached the expected draw at tick 2,371, restarted three times and executed the opening orders after restart. The sweep held the paused tick at 891 on WebGL 2 and 908 on WebGPU. [Raw WebGL 2 report](benchmarks/m4-full-field-mac-webgl.json) · [Raw WebGPU report](benchmarks/m4-full-field-mac-webgpu.json).

| Sample | Achieved rate on both | WebGL 2 FPS | WebGPU FPS | Frame p95, WebGL 2 / WebGPU |
| --- | ---: | ---: | ---: | ---: |
| Whole field | 1.00× | 50.0 | 30.4 | 25.1 / 41.6 ms |
| Close combat | 1.00× | 58.2 | 38.2 | 25.0 / 33.4 ms |
| Paused camera sweep | 0× | 59.9 | 36.4 | 24.9 / 33.4 ms |
| Accelerated field | 2.00× | 42.0 | 27.3 | 25.9 / 41.7 ms |
| Maximum requested rate | 4.00× | 39.1 | 25.6 | 33.3 / 41.8 ms |

Both close-combat samples used 24 high-detail and 176 low-detail warriors. The collected page JavaScript heap across the three restarts was 141.27–141.34 MB for WebGL 2 and 154.03–154.16 MB for WebGPU. WebGL 2 exceeded 30 FPS on average in every sample. WebGPU fell below 30 FPS at 2× and 4×. The pair covers Chrome on this Mac at the recorded canvas size, and the restart readings cover the page heap alone.

### Rainy Timber Gate on Mac

The current terrain build also completed a 200-warrior Timber Gate draw at tick 3,600 in Chrome 159 on the M5 Max, once on each backend with a 1244 × 892 canvas. The paused opening had 72 rain streaks, 100 observed enemies and zero pickable enemy figures at both overview and close inspection. The camera sweeps held their respective paused ticks, 520 on WebGPU and 484 on WebGL 2, while one enemy was out of sight. All three opening orders executed, including after three restarts on each backend. [WebGPU report](benchmarks/m4-mac-rainy-gate-webgpu.json) · [WebGL 2 report](benchmarks/m4-mac-rainy-gate-webgl.json).

| Sample | Achieved rate, WebGPU / WebGL 2 | WebGPU FPS | WebGL 2 FPS | Frame p95, WebGPU / WebGL 2 |
| --- | ---: | ---: | ---: | ---: |
| Whole field at 1× | 0.76× / 0.87× | 8.9 | 14.2 | 158.4 / 107.9 ms |
| Close inspection at 1× | 1.00× / 0.98× | 10.2 | 15.6 | 149.7 / 100.1 ms |
| Paused camera sweep | 0× / 0× | 11.8 | 17.9 | 100.0 / 66.6 ms |
| Accelerated field at 2× | 2.08× / 2.00× | 22.9 | 49.9 | 141.8 / 25.1 ms |
| Maximum requested rate at 4× | 4.00× / 4.00× | 29.8 | 44.4 | 41.7 / 25.1 ms |

These are short windows within one battle per backend. The 1× overview ran below the requested speed in both. The close sample shows selected-warrior detail during early movement. WebGL 2 met the provisional 30 FPS floor in the later 2× and 4× samples.

### Preview 8 Mac renderer comparison

Native Chrome on the M5 Max ran two full 100-versus-100 battles per fixture on each renderer using the exact Preview 8 archive. The first battle on each renderer measured overview and close inspection at 1×, a paused camera sweep and 2× and 4× overview. The repeat ran at 4×. The 1920 × 1080 browser viewport gave each renderer a 1244 × 892 battle canvas. Renderer diagnostics were off.

| Fixture | WebGPU 1× overview | WebGPU 1× close | WebGPU 4× overview | WebGL 2 1× overview | WebGL 2 1× close | WebGL 2 4× overview |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Meadow | 17.8 ms | 17.0 ms | 25.4 ms | 16.9 ms | 9.9 ms | 25.1 ms |
| Foggy Meadow | 9.2 ms | 9.9 ms | 17.0 ms | 8.6 ms | 9.2 ms | 16.8 ms |
| Daylight Ford | 17.8 ms | 10.1 ms | 25.5 ms | 17.0 ms | 9.6 ms | 25.3 ms |
| Moonlit Ford | 9.1 ms | 9.3 ms | 9.3 ms | 9.0 ms | 8.5 ms | 9.0 ms |
| Dry Gate | 24.8 ms | 10.0 ms | 25.9 ms | 17.1 ms | 9.6 ms | 25.6 ms |
| Rainy Gate | 24.9 ms | 24.9 ms | 25.9 ms | 17.8 ms | 16.7 ms | 25.9 ms |

The table gives frame p95 within the sampled windows. Every listed window met the 33.3 ms frame target, and the maximum-rate windows advanced at 3.99×–4.02×. The four final faction observations for each fixture matched across its two runs on each renderer. All 24 battles ended as expected and Chrome retired all 60 simulation Workers across battle replacement, restarts and context teardown. The release evidence contains `benchmarks/m4-preview-8-mac-renderers.json` and the 12 individual reports. [Preview 8 evidence archive](https://github.com/liveweird/shieldwall/releases/download/m4-sandbox-preview-8/shieldwall-sandbox-preview-8-evidence.tar.gz).

### Preview 8 Linux architecture comparison

The exact Preview 8 commit built in Linux arm64 and emulated Linux x86-64 containers on the Mac. The 87 static files produced by the two builds had matching SHA-256 digests. Both Node runtimes replayed all six of their own traces exactly. Across architectures, the terminal outcomes, command streams and retained AI decisions matched in all six fixtures. Three trace files matched byte for byte.

Foggy Meadow, daylight Ford and rainy Gate differed in nine numeric fields across their final observations, including wound severity, morale, position and facing. The largest absolute difference was about 2.6 × 10⁻¹⁴. Strict replay still requires exact data. Physical Windows browser qualification is open. [Architecture comparison](benchmarks/m4-preview-8-linux-platforms.json).

A targeted Foggy Meadow replay traced the wound difference to one projectile launched at tick 3,183. Both architectures used the same binary64 yaw and horizontal speed. Node's `Math.cos` returned values one representable step apart, and the difference reached the impact severity at tick 3,193. The diagnostic runs reproduced their respective reference traces byte for byte. [Projectile reproduction](benchmarks/m4-preview-8-fog-arrow-platform.json).

### Simulation Worker memory

The opt-in Mac WebGPU run measured the same simulation Worker at initial load and at the draw on tick 2,371. The collected Worker JavaScript heap went from 9.193 MB to 12.721 MB. The three restarts each started a new Worker at 9.186–9.195 MB. Reported backing storage was 4.697 MB at all five checkpoints. All four Worker targets disappeared after their replacements or browser-context teardown. The qualifier completed all five performance windows with the body optimization. [Worker and page memory report](benchmarks/m4-mac-worker-memory.json).

Eighteen focused tests cover Worker ownership, response deadlines, malformed replies, redaction and session cleanup. Container verification passed 480 headless tests.

A separate Mac WebGPU run used the same production game and a disposable copy of the qualifier with its restart loop and checkpoint counts raised from three to twenty. It completed all five timing windows and drew again at tick 2,371. The collected Worker heap grew from 9.178 MB to 12.735 MB over the battle. Across all twenty fresh sessions it stayed within 9.186–9.197 MB, with 4.697 MB of backing storage at every checkpoint. The page heap ranged from 144.38 to 144.77 MB across restarts. All twenty-one Worker targets retired, including the final one after context teardown. The run covered one complete battle followed by twenty restarts. Resident process memory, GPU allocations and repeated full battles remain separate qualification items. [Twenty-restart memory report](benchmarks/m4-mac-worker-soak-20.json).

### Render attribution

Set `SHIELDWALL_QUALIFICATION_RENDER_DIAGNOSTICS=1` to collect timing and scene counters alongside the five normal windows and a fixed-camera paused overview at tick zero. Observation timings include pose work, and render timings include projection callbacks. Draw calls are counted for the last measured render. Pose uniqueness counts distinct unblended targets within each observation batch. GPU spans use timestamps that complete during the sample, including delayed results from frames submitted earlier.

At the paused overview, both Mac backends submitted 5,657 draws per render with 200 skeletons and zero pose applications. Mean elapsed time inside `scene.render()` was 16.75 ms on WebGL 2 and 30.28 ms on WebGPU. In the 1× overview windows, pose work took 77 ms on WebGL 2 and 57 ms on WebGPU over about 4.5 seconds per window. [WebGL 2 attribution](benchmarks/m4-mac-webgl-attribution.json) · [WebGPU attribution](benchmarks/m4-mac-webgpu-attribution.json).

In a disposable build, the same tick-zero camera alternated between updating the shadow map each render and keeping its completed map fixed. The probe switched Babylon's shadow-map refresh rate between `1` and `0`, waited 700 ms and sampled for three seconds. Both variants retained the 3,002 registered shadow casters. Freezing the map reduced submissions from 5,657 to 2,855 draws per render. WebGPU rose from 27–31 FPS to 41–42 FPS across the two repeated windows. WebGL 2 rose from 45 FPS to 65 FPS. The experiment isolates repeated shadow-map work in a static view. [Raw static shadow experiment](benchmarks/m4-mac-static-shadow-experiment.json).

The attribution tooling passed 442 headless tests and five focused browser tests covering presentation, warrior art and fog of war. Both physical Mac attribution runs also finished the skirmish, measured all five battle windows plus the paused overview, and restarted three times.

### Shadow refresh

The directional shadow map now redraws when an observation, detail swap, vegetation opacity change, resize or graphics-context restoration affects it. Orbit and projection notifications from the renderer leave the cached map available between those changes. The fixed-camera 200-warrior regression confirms that selecting a different warrior refreshes the map when it changes detail membership, then verifies at least three paused scene renders with zero shadow-map updates.

On the Mac WebGPU follow-up, the paused overview retained all 3,002 casters and submitted 2,855 draws per render, down from 5,657. The shadow map performed zero updates during the measured paused overview. Both 1245 × 893 canvas crops, overview and close inspection, matched the baseline pixel for pixel on each backend at tick zero. [Pixel comparison](benchmarks/m4-mac-shadow-pixel-comparison.json).

| WebGPU sample | Before | With shadow reuse |
| --- | ---: | ---: |
| Paused overview | 30.2 FPS | 51.5 FPS |
| Whole field at 1× | 24.1 FPS | 33.1 FPS |
| Close combat at 1× | 29.7 FPS | 46.6 FPS |

The pair used Chrome 159 on the M5 Max at a 1244 × 892 render canvas with diagnostics enabled. The WebGL 2 follow-up averaged 88.7 FPS paused, 65.0 FPS in the 1× overview and 84.0 FPS in 1× close combat. Both backends completed the full battle at tick 2,371, sampled 1×, 2× and 4× and passed three restarts. [Before report](benchmarks/m4-mac-shadow-refresh-before-webgpu.json) · [WebGPU follow-up](benchmarks/m4-mac-shadow-refresh-webgpu.json) · [WebGL 2 follow-up](benchmarks/m4-mac-shadow-refresh-webgl.json).

### WebGPU draw-bundle experiment

A disposable Mac build compared Babylon's default WebGPU compatibility mode with its draw-bundle reuse mode. All four runs used the same build and started with the same full-strength Meadow setup. Both modes reached the draw at tick 2,371 and passed three restarts on each run. Shared-host load varied during this experiment, so use the paired samples and engine counters for this comparison. [First control](benchmarks/m4-webgpu-bundle-control-first.json) · [First bundle run](benchmarks/m4-webgpu-bundle-enabled-first.json) · [Repeat bundle run](benchmarks/m4-webgpu-bundle-enabled-repeat.json) · [Repeat control](benchmarks/m4-webgpu-bundle-control-repeat.json).

| Sample | First pair, control → bundles | Reverse order, control → bundles |
| --- | ---: | ---: |
| Paused overview | 19.8 → 12.4 FPS | 13.6 → 26.5 FPS |
| Whole field at 1× | 12.2 → 8.3 FPS | 8.6 → 8.4 FPS |
| Close combat at 1× | 14.8 → 13.7 FPS | 22.0 → 18.6 FPS |
| Maximum requested rate | 9.8 → 8.9 FPS | 9.7 → 8.2 FPS |

Both paused bundle runs created 2,750 bundles and reused 105 per engine frame with 2,855 draws per scene render. The live overview and close-combat samples were slower in each pair, so the experiment was discarded.

### Low-detail asset batching experiment

An isolated set of low-detail models merged same-material parts of the shield, bow and quiver. Decoded geometry, skinning, materials and animation samples matched the originals, and all equipment dimensions passed validation. Seven browser checks covered equipment switching, pose continuity, detail selection and fog. Paused WebGPU images were pixel-identical. Both WebGL 2 views differed at 476 of 1,111,785 pixels, with a maximum RGB channel difference of 19 on a 255-point scale.

The paired Mac runs used one production image with the two low-detail files swapped. Both backends went from 2,855 to 2,605 draws per paused overview render. With shadows updating at 4×, the last measured render saved around 500 draws. All eight runs reached the draw at tick 2,371 and passed three restarts. [Frame and pixel report](benchmarks/m4-low-detail-batching-experiment.json).

| Backend and view | First pair, base → batched | Reverse order, base → batched |
| --- | ---: | ---: |
| WebGL 2, live whole field | 9.5 → 15.5 FPS | 18.2 → 19.4 FPS |
| WebGL 2, maximum rate | 34.5 → 28.5 FPS | 36.4 → 30.1 FPS |
| WebGPU, live whole field | 14.2 → 13.6 FPS | 12.6 → 9.4 FPS |
| WebGPU, maximum rate | 23.3 → 25.8 FPS | 16.9 → 22.9 FPS |

Frame rates varied across runs, and the draw reduction failed to deliver consistent gains across views and backends. The batched models were discarded.

### Low-detail body batching

The follow-up combines each low-detail warrior's body into one primitive. Its linear vertex colors preserve faction colors, and a four-texel palette preserves metallic and roughness values within 0.002. Equipment remains independently selectable. Decoded geometry, normals, original UVs, weights, joints and animations match the control. Each low-detail GLB grows by 12,524 bytes. The high-detail binaries match byte for byte.

The Mac comparison used the same production image for eight runs and changed only the two low-detail files. At tick zero, the paused full field dropped from 2,855 to 2,255 draws per render on both backends. At 2× and 4× with shadows refreshing, the last measured render commonly dropped from roughly 5,540 to 4,340 draws. The same fixture completed at tick 2,371 and passed three restarts in all eight runs. Matched close views differed by at most 4 of 255 RGB levels. [Frame and pixel report](benchmarks/m4-low-detail-body-palette.json).

| Backend and view | First pair, base → body batch | Reverse order, base → body batch |
| --- | ---: | ---: |
| WebGL 2, whole field at 1× | 4.6 → 20.4 FPS | 10.7 → 23.3 FPS |
| WebGL 2, close combat at 1× | 38.2 → 53.8 FPS | 13.6 → 17.8 FPS |
| WebGL 2, maximum rate | 29.3 → 38.4 FPS | 36.8 → 44.7 FPS |
| WebGPU, whole field at 1× | 10.4 → 14.6 FPS | 8.2 → 16.6 FPS |
| WebGPU, close combat at 1× | 15.2 → 20.0 FPS | 19.5 → 11.9 FPS |
| WebGPU, maximum rate | 22.8 → 27.7 FPS | 20.6 → 24.0 FPS |

The active overview and maximum-rate samples improved in each pair. The close-combat and paused orbit samples varied. The full-field frame budget remains open. Integration passed 462 headless tests and seven browser checks covering appearance, weapon switching, dense inspection and the removal of hidden enemies and their shadows.

### Distant shadow detail

A production experiment used the skinned body alone to cast shadows for low-detail warriors. It kept the full enabled casters for high-detail figures and the existing terrain casters. The paused 200-warrior Meadow registered 202 casters, down from 2,402. In all four matched pairs on the M5 Max, live 2× and 4× overview windows gained frames. All eight battles drew at tick 2,371 and completed three restarts. [Paired runs and pixel comparisons](benchmarks/m4-distant-shadow-experiment.json).

| Backend | 1× overview FPS | 2× overview FPS | 4× overview FPS |
| --- | ---: | ---: | ---: |
| WebGPU | 8.0–8.6 → 10.7–11.2 | 31.9–32.1 → 42.1–42.6 | 29.8 → 39.8–40.1 |
| WebGL 2 | 13.9–15.4 → 18.4–19.8 | 50.6 → 65.5–66.2 | 45.5–45.8 → 58.9 |

WebGPU close-combat samples slowed in both pairs, from 53.1 to 16.2 FPS and from 19.1 to 15.5 FPS. WebGL 2 close-combat samples rose from 16.5 to 21.9 FPS and from 15.0 to 21.1 FPS, while paused WebGL 2 sweeps slowed. Both backends produced identical tick-zero overview pixels. The two WebGPU close views also matched. The WebGL 2 close crop changed 745 of 1,111,785 pixels by up to 16 out of 255 in one channel. The experiment establishes the fast-forward gain on this Mac while the 1× frame budget remains open.

The optional setting passed the paused 200-warrior browser regression. The test verifies 2,402 full casters, 202 simplified casters including one body for each visible enemy, detailed close shadows, and exact caster counts after orbiting back to overview and restoring full detail. Container verification passed 481 headless tests and eight focused browser tests.

### Directional shadow fit

The four sustained-rain Chrome CPU profiles from Preview 4 recorded 64 transform samples under Babylon’s directional-light caster-bounds fit. Forty-three came from binding materials that receive shadows. The remaining 21 came from rendering the shadow map. The battlefield now fits the light to the current casters when it draws the shadow map and uses the same fit when it samples the map. A replacement render target falls back to Babylon’s automatic fitting.

The Mac A/B ran two pairs in opposite orders on each backend, with full shadow detail and the same 200-warrior rainy Timber Gate setup. All eight matches resolved at tick 3,600 and passed three restarts. A dedicated Chrome session was restarted before the second WebGL 2 control after its debugging endpoint stopped accepting contexts. The timings are short windows on one machine.

| Backend and pair | 1× overview FPS | Close inspection FPS | 4× overview FPS | 4× frame p95 |
| --- | ---: | ---: | ---: | ---: |
| WebGL 2, control first | 53.9 → 57.8 | 51.7 → 69.0 | 11.8 → 41.6 | 158.3 → 25.7 ms |
| WebGL 2, candidate first | 31.7 → 59.0 | 34.1 → 73.7 | 26.5 → 41.0 | 50.0 → 25.7 ms |
| WebGPU, control first | 33.2 → 36.6 | 38.5 → 45.3 | 28.3 → 29.8 | 41.7 → 41.7 ms |
| WebGPU, candidate first | 34.6 → 36.8 | 39.7 → 45.3 | 28.7 → 29.9 | 41.7 → 41.6 ms |

Both WebGL 2 candidate windows achieved 4×. The WebGPU p95 measurements still exceed the 33.3 ms frame budget at 4×.

The final bind and unbind implementation was compared with Preview 4 at ticks 0, 480 and 1,440. The fixed-clock probe used the release Worker and delivered the same sequence of faction observations in both builds. With overlays hidden, the 12 overview and close-inspection captures matched pixel for pixel on WebGL 2 and WebGPU. A thirteenth matched capture followed forced WebGL context recovery at tick 1,440. Recovery refreshed the shadow map while the battle stayed paused.

The final build also finished a live skirmish and three restarts on each backend. Its 4× overview averaged 42.5 FPS on WebGL 2 and 30.2 FPS on WebGPU, with frame p95 of 25.6 and 41.7 ms respectively. Both samples achieved 3.99× at the reported precision. [Raw timing and image comparisons](benchmarks/m4-shadow-fit-experiment.json).

Container verification passed 481 headless tests and 13 focused browser tests. All six full-strength battles replayed byte for byte against the published traces.

### Disabled equipment mesh experiments

After the directional shadow fit change, Babylon’s active-mesh evaluation still accounted for many WebGPU CPU samples. A low-detail kit has 20 mesh candidates including its root. A typical non-leader spear or axe figure disables 12 of them. Three renderer prototypes tried to reduce that work while retaining full shadow detail and the existing equipment silhouettes.

- Filter the active-mesh candidates before Babylon evaluates readiness, using each warrior mesh’s effective enabled state.
- Cache the filtered list and invalidate it when meshes or effective enabled states change.
- Create both detail levels with the equipment the warrior can use, including a bowman’s fallback weapon and shield. Retain the full skin for unknown loadouts.

Each prototype used the same production Worker binary as the control. The live comparison used Chrome 159 on the M5 Max, the same full-strength rainy Timber Gate setup, the 1244 × 892 WebGPU canvas and the usual opening orders. Each prototype ran in two pairs with opposite orders. Lower frame p95 is better. The target for the 4× overview is 33.3 ms.

| Prototype and run order | 1× overview FPS | 4× overview FPS | 4× frame p95 |
| --- | ---: | ---: | ---: |
| Filter each render, control first | 32.9 → 35.8 | 29.6 → 29.8 | 41.7 → 41.7 ms |
| Filter each render, candidate first | 34.5 → 31.4 | 29.3 → 24.8 | 41.7 → 50.0 ms |
| Cache the list, control first | 32.7 → 35.4 | 29.1 → 26.4 | 41.7 → 42.1 ms |
| Cache the list, candidate first | 27.7 → 31.0 | 21.0 → 27.3 | 58.3 → 42.3 ms |
| Omit unused meshes, control first | 34.4 → 34.1 | 26.7 → 20.6 | 42.2 → 66.6 ms |
| Omit unused meshes, candidate first | 35.1 → 33.7 | 27.4 → 28.3 | 41.8 → 41.7 ms |

All 12 battles drew at tick 3,600 and passed three restarts. The cached list gained 1× overview frames in both pairs and added about 1.2–1.3 MB to the average page heap after restart. Its 4× improvement came against the slowest control. All three prototypes lost at least one 4× pair, which ruled them out for S23.

The fixed-clock comparison delivered the same faction observations and camera positions at ticks 0, 480 and 1,440. All six WebGPU captures matched for the per-render filter. For each of the other two prototypes, all 12 overview and close-inspection captures matched across WebGL 2 and WebGPU, as did a thirteenth capture after forced WebGL 2 context recovery. [Timing and pixel comparisons](benchmarks/m4-disabled-equipment-mesh-experiment.json).

The cached and pruned variants each passed type checking and four browser tests covering last-seen contacts, bow switching and finite arrows, the CPU ranged lifecycle, and close inspection of leader, axe and bow silhouettes. The pruned variant also passed the full-strength Meadow test for the 2,402 full-detail shadow casters, the 202 simplified casters and the close-inspection transitions.

### WebGPU CPU and Worker attribution

Two Chrome traces sampled the 4× rainy Timber Gate overview on each backend. The lighter trace measured 4.50 CPU seconds on the WebGPU page thread, 2.99 on its simulation Worker and 1.03 on Chrome’s GPU process main thread over 4.52 seconds of wall time. Page animation callbacks used 3.55 CPU seconds and Worker message handling used another 0.38. The WebGL 2 sample used 4.50, 3.25 and 1.01 CPU seconds on the same thread types. Chrome’s tracing added frame overhead. GPU process CPU time measures submission and service work on the CPU. Per-pass GPU timestamps reported separately averaged 0.82 ms for the main pass and 0.39 ms for the shadow pass in the earlier hardware probe.

The playback probe held the camera at overview and delivered frames at the same 450 battle ticks from 961 through 1,500 in each run. Playback reused observations captured from the production Worker. Generating them live increased WebGPU frame p95 from 58.4 to 108.3 ms in one pair and from 91.8 to 99.9 ms in the reverse order. Playback delivered the series in about 4.5 seconds, and live generation took 6.2–7.1 seconds. This test forced one observation per 10 ms of virtual time, so it measured contention under a heavier publication workload than the ordinary skirmish.

Two prototypes then ran in ordinary full-strength WebGPU skirmishes with the same production Worker binary. All six battles drew at tick 3,600 and passed three restarts. The second control was slower than the first.

| Prototype and run order | 1× overview FPS | 4× overview FPS | 4× frame p95 |
| --- | ---: | ---: | ---: |
| Per-warrior materials, control first | 34.9 → 34.8 | 28.5 → 27.6 | 41.8 → 41.8 ms |
| Per-warrior materials, candidate first | 22.4 → 28.3 | 19.4 → 26.1 | 58.8 → 50.0 ms |
| Early-exit validation, control first | 34.9 → 28.7 | 28.5 → 24.0 | 41.8 → 50.1 ms |
| Early-exit validation, candidate first | 22.4 → 28.4 | 19.4 → 20.3 | 58.8 → 58.4 ms |

Giving each distant warrior its own WebGPU materials increased average restart page heap by about 20.5 MB. Early-exit response validation passed the same schema and cut median thread CPU per response from 0.73 ms to 0.32 ms in a container microbenchmark using 450 captured frames. The live comparison yielded no repeatable 4× improvement for either prototype. [Thread traces, playback and measurements](benchmarks/m4-renderer-worker-attribution.json).

Fresh light traces from the Preview 19 archive sampled the rainy Gate 4× overview. In the 4.52-second WebGPU window, Chrome measured 4.50 CPU seconds on the page thread, 2.44 on the simulation Worker and 0.86 on the GPU process main thread. The 4.51-second WebGL 2 window measured 4.49, 3.22 and 1.05 CPU seconds respectively. Page animation callbacks occupied 3.19 CPU seconds on WebGPU and 3.03 on WebGL 2. A separate WebGPU JavaScript profile identified worker message handling, active-mesh evaluation and world matrix computation among the largest named costs. These profiles attribute work under tracing overhead. [Preview 19 CPU attribution](benchmarks/m4-preview-19-native-cpu-attribution.json).

An alternate Worker transport serialized each observation directly through `postMessage`. On Linux arm64, matched Node MessageChannel runs cut mean observation publication CPU by 56–72% across rainy Gate and moonlit Ford. A native WebGPU trace covered 542 ticks per variant and measured 5.91 ms of Worker CPU per tick on the control and 5.81 ms on the candidate. Both samples achieved roughly 4×.

Across 16 native rainy Gate battles, all terminal observations matched the release reference and 40 Workers retired. At 1×, overview and close-inspection frame p95 rose in all four comparisons. Sustained 4× p95 changed direction on each renderer across the paired runs. The alternate transport stays isolated. The Worker handles a failed ready response by disposing the incomplete battle and accepting initialization again. [Transport comparisons](benchmarks/m4-worker-transport-trial.json).

The JavaScript profile traced 62 samples of material invalidation to creation of short-lived impact markers. A trial shared one material per impact color and removed those samples from the candidate capture. The controlled overlap test first drew an amber marker elsewhere, then placed a hit and a shield block at the same position. The candidate changed 94 pixels on both renderers by drawing the red marker in front. The later expiry views matched pixel for pixel. Material sharing stays isolated to preserve the impact colors. [Impact material trial](benchmarks/m4-impact-material-trial.json).

A second trial kept each impact material separate and left reflection roughness at its default for markers with no reflection texture. The overlap and expiry screenshots were byte identical on both Mac renderers. The candidate profile recorded zero samples of impact material invalidation, and ten timed battles matched their final observations. Sustained frame p95 varied with host load and reached 25.8 ms for the lower-load candidate and 25.3 ms for the preceding control. The whole-battle comparison showed no sustained frame gain, so the trial stays isolated. [Impact roughness trial](benchmarks/m4-impact-roughness-trial.json).

### Fast-forward observation publication experiment

A disposable Worker variant required two advancing ticks between routine unsolicited observations at 4×. The simulation still ran each consecutive tick. Explicit observations, rate controls, observable command completions, clock changes and the battle’s final tick still produced frames.

| WebGPU run order | 4× delivered observations | 4× frame p95 | Achieved battle speed |
| --- | ---: | ---: | ---: |
| Control first | 379 → 225 | 50.1 → 50.3 ms | 4.01× → 4.04× |
| Candidate first | 385 → 202 | 50.7 → 58.7 ms | 3.99× → 4.02× |

All four 200-warrior Gate battles reached tick 3,600 and passed three restarts. The candidate passed the 11 Worker lifecycle and cadence tests. Three equal-tick terrain, weather and structure checks relied on a frame at their target tick and received the next published tick instead. The extra protocol behavior and the frame timings ruled out the variant. [Live samples and compatibility results](benchmarks/m4-fast-forward-publication-experiment.json).

### Observation copy experiment

A disposable session change removed redundant copies during faction observation assembly. The two ordered pairs moved mean observation thread CPU from 0.924 to 0.783 ms and from 1.096 to 0.847 ms in the container. Both factions’ sampled observations serialized identically across all four runs. Sixty focused simulation tests passed.

The follow-up used the production renderer and assets at one origin, swapping the simulation Worker binary at load and on each restart. The four live matches all drew at tick 3,600. WebGPU 4× frame p95 rose from 50.0 to 58.4 ms in the first pair and fell from 66.6 to 58.4 ms in reverse order. Paused overview performance varied from 35.7 to 62.8 FPS while the Worker clock was stopped. The isolated copy savings did not yield a repeatable frame-pacing improvement. [Observation CPU and hardware runs](benchmarks/m4-observation-copy-experiment.json).

### WebGPU bone matrix experiment

A disposable renderer build changed the WebGPU warrior bone palettes from textures to shader uniforms. The Mac comparison used the same Preview 5 Worker and warrior files, a full-detail 1244 × 892 canvas, and the 200-warrior rainy Timber Gate setup. All four battles drew at tick 3,600 and passed three restarts.

At 4×, frame p95 rose from 50.0 to 58.4 ms in the first pair and from 42.1 to 59.3 ms in reverse order. Time inside each scene render rose from 30.6 to 36.0 ms and from 28.4 to 39.8 ms respectively. Close inspection also slowed in both pairs, so the variant was set aside. [Mac timing report](benchmarks/m4-webgpu-bone-palette-experiment.json).

Eleven fixed-tick canvas captures matched pixel for pixel, including WebGL 2 after context recovery. At tick 1,440 the two WebGPU captures differed in three pixels each by at most one RGB level. Visible contacts, rain counts and detail membership matched at every captured view.

### Low-detail shield draw experiment

A WebGPU prototype batches the low-detail handheld shields by faction and primitive. It reuses the warrior geometry and materials and keeps the original meshes for picking and directional shadow fitting. At the paused rainy Gate opening it submitted 1,479 draws per render, down from 2,271, with 2,413 registered shadow casters in both builds.

| Rainy Gate WebGPU pair | 1× overview frame p95 | Close inspection frame p95 | 4× overview frame p95 |
| ---------------------- | --------------------: | --------------------------: | --------------------: |
| Control first          |        50.0 → 33.5 ms |              41.9 → 33.4 ms |        50.8 → 34.4 ms |
| Candidate first        |        51.5 → 26.6 ms |              50.0 → 26.1 ms |        59.8 → 34.0 ms |

Both builds used the same production Worker and warrior files. All four 200-warrior matches drew at tick 3,600 and passed three restarts. Fixed-tick images matched exactly on WebGL 2 and after forced WebGL 2 context recovery. The WebGPU comparisons differed by up to 31 of 1,111,785 pixels per view and up to four RGB levels per channel. Contact counts, detail levels and registered caster counts matched. [Mac timing and image comparisons](benchmarks/m4-webgpu-rigid-shields-experiment.json).

#### WebGPU shield batching

The production implementation batches the four shield primitives for each faction's distant warriors. The original meshes support directional shadow fitting, picking and WebGL 2 rendering. A failed upload restores the source mesh visibility and the previous shadow rendering callback. Batch diagnostics are available through the existing opt-in renderer qualification.

The paired Mac WebGPU matches used identical Worker and warrior files. All four reached the draw at tick 3,600 and passed three restarts. The paused overview retained 2,413 registered casters and dropped from 2,271 to 1,479 draws. At 4× both controls measured 50.1 ms frame p95. The candidate measured 33.7 and 34.2 ms across the two orders. The 33.3 ms frame budget stays open for this workload.

An alternate version refreshed batches only after observation, membership or restore changes. Its 4× windows both measured 50.0 ms p95, against 42.1 and 58.4 ms for its controls. The production implementation refreshes before each render.

The 14 matched views included overview, close inspection and forced recovery on both backends. All seven WebGL 2 views matched exactly. WebGPU changed at most 22 of 1,111,785 pixels per view and by up to seven RGB levels. After Chrome recreated the WebGPU device, the batch mode and counts matched their values before loss. The candidate's recovery image changed 172 pixels by one RGB level at most. [Production shield qualification](benchmarks/m4-webgpu-rigid-shields.json).

A paused full-field Meadow probe selected a warrior by clicking a shield proxy, moved all eight shield batches outside the camera, then returned them to view with the same instance counts. Simplified shadows removed the eight shield batches from the shadow pass. Returning to full detail restored them. A forced upload failure restored all 800 source shield casters and the original picking path. [Native behavior evidence](benchmarks/m4-webgpu-rigid-shields.json).

#### WebGPU spear batching

Distant spears use the right-hand transform shared by the two rigid spear primitives in each owned low-detail warrior asset. The opt-in snapshot includes per-item evidence alongside the original shield counts. Normal picking and directional shadow fitting use source geometry. Simpler distant shadows use the body's caster.

The Mac rainy Gate pairs used the same Worker and warrior files. All four 200-warrior matches finished at tick 3,600 and passed three restarts. At the paused opening, 100 spears batched and draws fell from 1,479 to 1,283.

| WebGPU pair | 1× overview frame p95 | Close inspection frame p95 | 4× overview frame p95 |
| ----------- | --------------------: | --------------------------: | --------------------: |
| Control first | 33.6 → 25.6 ms | 33.4 → 25.0 ms | 34.5 → 33.4 ms |
| Candidate first | 34.6 → 25.1 ms | 34.8 → 26.2 ms | 33.6 → 33.6 ms |

The production build matched all seven WebGL 2 views and changed up to 102 of 1,111,785 pixels by up to five RGB levels in WebGPU. The WebGPU device-recreation test retained the exact active shield and spear batch counts. A paused native probe selected a warrior by clicking its spear, verified both shadow settings, then forced an upload failure that restored all 800 shield and 200 spear source casters. [Spear qualification report](benchmarks/m4-webgpu-spear-qualification.json).

The integrated build passed 504 headless tests and nine focused browser checks. Its six published replay files matched byte for byte. All six headless fixtures met both tick targets in this run, with rainy Gate at 8.93 ms p95 and 22.85 ms p99.

An additional axe and sword batching trial lowered paused draws from 1,283 to 1,091. Its 4× frame p95 moved from 33.4 to 26.4 ms, then from 33.8 to 35.0 ms in the reverse order. The reverse-order p99 also rose from 34.5 to 42.6 ms. The trial stays isolated for further measurement. [Additional equipment trial](benchmarks/m4-webgpu-spear-qualification.json).

The quiver-only prototype batched the three rigid Chest primitives on each distant bowman. At the paused rainy Gate opening it reduced WebGPU draws from 1,258 to 1,114 with identical overview pixels. Across all matched views the largest channel difference was two RGB levels, and device recovery retained the batch counts. The uninstrumented full-battle 4× frame p95 moved from 52.1 to 50.0 ms, then from 83.3 to 83.4 ms in the reverse order as host load rose. All four paired runs matched the same terminal observation digest. Quiver batching stays isolated given the mixed sustained timing. [Quiver qualification report](benchmarks/m4-webgpu-quiver-qualification.json).

#### Leader cloak visibility

Counting WebGPU draws by mesh exposed three cloak primitives rendering on nearly every distant warrior. The cloak wrapper's enabled flag gave the appearance check a count of one friendly cloak while its renderable descendants remained enabled on nine friendly warriors. The renderer now controls visibility and picking on each cloak mesh. Observed leadership and LOD changes update the enabled meshes and the shadow map.

In the rainy Gate 4× sample, the draw probe measured about 2,517 Babylon draws per frame before the fix and 1,394 after it. Cloak draws across the main and shadow passes fell from about 1,151 to six per frame. The overlay reconciled both passes with the scene's draw counter. [Cloak visibility qualification](benchmarks/m4-cloak-visibility-qualification.json).

The uninstrumented builds completed rainy Gate on both Mac renderers. In whole-battle 4× runs, WebGL 2 frame p95 moved from 41.8 ms in Preview 17 to 34.3 ms with the cloak fix. WebGPU moved from 42.3 ms to 34.6 ms. Both held approximately 4× and exceeded the 33.3 ms target. The four final observations matched Preview 17, all ten Workers retired, and the simulation Worker bundle matched the published bytes. [Mac timing and replay evidence](benchmarks/m4-cloak-visibility-qualification.json).

Native Chrome also ran the downloaded Preview 18 archive directly. All four rainy Gate outcomes matched the published digest, and Chrome retired ten Workers. At sustained 4×, frame p95 was 34.8 ms on WebGL 2 and 34.7 ms on WebGPU. The one-minute host load ranged from 13.78 to 19.56. [Extracted archive repeat](benchmarks/m4-preview-18-archive-mac-repeat.json).

### Repeated full battles

The M5 Max ran 12 consecutive 200-warrior rainy Timber Gate battles in the same Chrome tab using WebGPU. Every battle drew at tick 3,600 and matched the normalized final Reed observation digest. Chrome retired all 15 Worker targets across the battles, three additional restarts and context teardown.

Across battles two through twelve, collected page heap ranged from 145.16 to 145.72 MB after load and from 148.68 to 149.09 MB at the outcome. The simulation Worker ranged from 9.389 to 9.396 MB after load and from 12.882 to 12.959 MB at the outcome. Its backing storage stayed at 4.697 MB at all battle checkpoints. The three final restart page heaps were 145.15–145.59 MB. The first run used the normal camera and rate sequence, and the remaining runs used 4×. [Rainy Gate soak measurements](benchmarks/m4-mac-webgpu-gate-soak.json).

The same Mac completed eight full-strength Meadow battles in one Chrome tab using WebGL 2. Each battle drew at tick 2,371 and matched its fixture’s final Reed digest. All 11 Workers retired. Across battles two through eight, collected page heap ranged from 134.10 to 134.38 MB after load and from 139.61 to 139.90 MB at the outcome. Worker heap ranged from 9.195 to 9.208 MB after load and from 12.614 to 12.700 MB at the outcome, with 4.697 MB of backing storage throughout. The three final restart page heaps were 134.04–134.16 MB. [Meadow soak measurements](benchmarks/m4-mac-webgl-meadow-soak.json).

An isolated stalled-teardown probe exercised both close deadlines. The qualifier wrote an incomplete report and exited with an error after 20.1 seconds.

The Preview 8 sustained-rate repeat measured two complete rainy Gate battles per renderer from tick zero through the draw at tick 3,600. At 1244 × 892, WebGPU measured 49.8 and 41.5 ms frame p95. WebGL 2 measured 26.1 and 25.7 ms. Both renderers advanced at approximately 4× and matched the final faction observation on all six battles, including each renderer's first sampled battle. The 33.3 ms WebGPU frame target stays open for this workload. [Sustained 4× measurements](benchmarks/m4-preview-8-mac-sustained-4x.json).

A separate device pixel ratio 2 run used a 2488 × 1784 canvas in the same CSS viewport. One full 4× repeat per renderer measured 25.7 ms frame p95 on WebGPU and 25.3 ms on WebGL 2. All four battles reproduced the expected final observation. These unpaired runs establish that the higher-resolution canvas rendered and finished on both backends. WebGPU timing still varied across the rainy Gate runs. [Higher pixel-density measurements](benchmarks/m4-preview-8-mac-sustained-4x.json).

A visibility change injected into the native Chrome test page stopped the repeat with its specific error within 0.39 seconds of starting that repeat. Both simulation Workers retired. [Visibility failure evidence](benchmarks/m4-preview-8-mac-sustained-4x.json).

### Chrome private footprint

The Preview 6 bundle completed two consecutive 200-warrior rainy Gate battles on Mac WebGPU. Both finished at tick 3,600 with matching final faction observations. Chrome retired all five simulation Workers across battle replacement, three final restarts and context teardown.

The isolated Chrome instance reported 622 MB of private footprint before opening the battle context, 1,441 MB at load, and 1,557 and 1,502 MB after the two outcomes. The four restart readings ranged from 1,425 to 1,480 MB. Closing the context brought the total to 861 MB. These totals describe the Chrome processes in the dedicated instance, including its GPU process. [Process footprint samples](benchmarks/m4-mac-private-footprint.json).

Each checkpoint used its own light memory dump through the browser DevTools connection. The report matches each process total to the requested dump window. Chrome's device allocation and resident-set measurements are separate from this private-footprint counter. [DevTools memory dump method](https://chromedevtools.github.io/devtools-protocol/tot/Tracing/#method-requestMemoryDump).

The Preview 8 repeat completed four 200-warrior rainy Gate battles on Mac WebGPU with matching final observations and all seven Workers retired. Across 13 successful checkpoints, Chrome private footprint measured 629 MB before opening the battle context and 1,415 MB at load. The four outcomes measured 1,462–1,524 MB, the six restarts held within 1,421–1,434 MB, and the total after closing the context was 865 MB. [Preview 8 process footprint](benchmarks/m4-preview-8-mac-private-footprint.json).

### Simpler shadows at rainy Timber Gate

The existing **Simpler distant shadows** option lowered the opening full-field caster count from 2,413 to 213. Close inspection kept the detailed warrior shadows. Four WebGPU runs on the production preview finished at tick 3,600 and passed three restarts. The restarts restored the default full-detail setting.

| Run order | 4× overview FPS, full → simpler | 4× frame p95, full → simpler | Achieved speed, full → simpler |
| --- | ---: | ---: | ---: |
| Full detail first | 18.8 → 37.5 | 66.6 → 33.4 ms | 3.97× → 3.98× |
| Simpler detail first | 30.1 → 37.2 | 41.6 → 33.4 ms | 4.01× → 3.99× |

The simpler setting reached 33.4 ms p95 in both 4× windows, close to the 33.3 ms target on this Mac. The 1× and close-inspection gains from the first pair did not repeat. [Paired rainy Gate runs](benchmarks/m4-mac-rainy-gate-simpler-shadows.json).

The Preview 19 qualifier also measured both settings across complete 4× rainy Gate battles. Frame p95 moved from 33.7 to 33.1 ms in the full-detail-first pair. The reverse-order pair measured 25.3 ms for full detail and 26.0 ms for simpler shadows. All eight final observations matched and 20 Workers retired. Both simpler runs met the frame target. Relative p95 changed direction as host load varied. [Whole-battle shadow comparison](benchmarks/m4-preview-19-shadow-profile.json).

### Retina-scale qualification

The released Preview 20 archive completed eight additional rainy and dry Timber Gate battles in native Mac Chrome at a 2× device scale. The 2488 × 1784 canvas held roughly 4× battle speed, with sustained frame p95 of 25.1–25.4 ms across both renderers. Overview and close-inspection frame p95 at 1× peaked at 18.3 ms. Every terminal observation matched the default-scale run for its fixture, and Chrome retired all 20 Workers. [Preview 20 qualification](benchmarks/m4-preview-20-qualification.json).

A supplemental Moonlit Ford replay on emulated Linux x86-64 matched the Preview 19 x86-64 recording and the Preview 20 arm64 trace byte for byte. [Platform comparison](benchmarks/m4-preview-20-qualification.json).

### Timber Gate repeatability under concurrent load

On 2026-12-27 the released Preview 20 archive ran three 100 versus 100 matches for each combination of dry or rainy Timber Gate and WebGPU or WebGL 2. The reference Mac was an 18-core M5 Max running macOS 27.3.1 and Chrome 159.0.8154.113. The 1244 × 892 canvas used full shadow detail. Each series measured the ordinary camera and speed sequence once, then two matches continuously at 4× from tick 0 through the draw at tick 3,600.

| Timber Gate | Renderer | 1× overview / close p95 | Full-match 4× p95 | Achieved 4× rates |
| --- | --- | ---: | ---: | ---: |
| Dry | WebGPU | 25.1 / 17.0 ms | 38.1 / 34.3 ms | 3.997× / 3.998× |
| Dry | WebGL 2 | 25.1 / 16.7 ms | 33.3 / 33.3 ms | 3.998× / 3.999× |
| Rain | WebGPU | 33.4 / 33.8 ms | 58.6 / 33.7 ms | 3.963× / 3.987× |
| Rain | WebGL 2 | 25.1 / 25.0 ms | 33.4 / 33.6 ms | 3.998× / 3.994× |

All 12 terminal observation digests matched their released reference. All 24 Workers retired across completed matches, restarts and browser-context teardown. The dry WebGL 2 series met the 33.3 ms frame p95 target in both repeats. One-minute host load ranged from 5.34 to 30.43 at series start. During the dry WebGPU series, unrelated containers used about 17 CPU cores in a spot sample. The driver used 0.28% of one core. [Timber Gate repeatability data](benchmarks/m4-preview-20-mac-gate-repeatability.json).

### Timber Gate reference repeat

The four series were repeated on the same Mac, Chrome, resolution, quality tier and Preview 20 archive after the competing load subsided. One-minute load was 3.04–4.18 at series start. OrbStack had become unavailable, so the existing Podman VM rebuilt the browser driver from the exact release tag and served the verified archive. The driver ran in a container and Chrome used the Mac GPU.

| Timber Gate | Renderer | 1× overview / close p95 | Full-match 4× p95 | Achieved 4× rates |
| --- | --- | ---: | ---: | ---: |
| Dry | WebGPU | 16.7 / 9.7 ms | 18.0 / 18.0 ms | 3.999× / 3.999× |
| Dry | WebGL 2 | 16.8 / 9.0 ms | 23.3 / 23.4 ms | 3.998× / 4.000× |
| Rain | WebGPU | 16.7 / 16.8 ms | 25.0 / 25.0 ms | 3.999× / 3.999× |
| Rain | WebGL 2 | 16.7 / 9.4 ms | 24.9 / 23.4 ms | 3.998× / 3.999× |

All eight 1× windows and all eight sustained 4× repeats met the 33.3 ms frame p95 target. All 12 matches reached tick 3,600 with their published terminal observation digests, and all 24 Workers retired. The earlier six-fixture Preview 20 replay matrix matched every Preview 19 trace and measured tick CPU p95 of 5.003–7.285 ms. [Reference repeat data](benchmarks/m4-preview-20-mac-gate-reference-repeat.json) · [Six-fixture qualification](benchmarks/m4-preview-20-qualification.json).

The reference repeat completes the full-strength macOS browser performance check in [S23](../../tasks/todo.md). Preview 20 covers all six fixtures on both native Mac renderers and in the Linux arm64 replay matrix. All 24 overview and close-inspection samples at 1× met the frame p95 target in the original matrix. Dry Timber Gate reached 33.4 ms sustained frame p95 on WebGPU in the original matrix and is covered by the passing reference repeat above. [Preview 20 evidence archive](https://github.com/liveweird/shieldwall/releases/download/m4-sandbox-preview-20/shieldwall-sandbox-preview-20-evidence.tar.gz).

## Deferred work

The owner accepted the revised combat audio for the first sandbox release. Further refinement is tracked under L12. [Combat presentation checkpoint](m4-presentation-checkpoint.md#combat-audio-review-revision).

### Windows GPU qualification

Windows work is deferred under [L11](../../tasks/todo.md#later-milestones). The procedure below is saved for when the owner reopens Windows qualification.

For the pending Windows run, serve the released archive on Windows and start the existing Windows Chrome with a dedicated temporary user data directory and `--remote-debugging-port=0`. Use the direct DevTools setup above with the profile's `DevToolsActivePort` file. Chrome requires the separate profile for remote debugging on current releases. The preview URL must resolve from the Windows browser. [Chrome remote-debugging profile requirements](https://developer.chrome.com/blog/remote-debugging-port).

If the driver cannot reach Chrome over the default Docker Desktop network, test the documented host-network connection with Linux containers. Where host networking is enabled, pass `--network host` to the driver and set `SHIELDWALL_QUALIFICATION_CDP_URL` to `ws://127.0.0.1:<port><browser-path>` using the two lines in `DevToolsActivePort`. Record the actual GPU backend, canvas size, whole-field and close frame times, sustained 4× timing, final observation digest and Worker retirements for both renderers. [Docker Desktop host networking](https://docs.docker.com/engine/network/drivers/host/).

With Docker Desktop host networking enabled, this PowerShell example runs the default-shadow rainy Gate check on WebGPU. Serve the archive on port 4174 and build the browser driver from the release commit first. Point `$portFile` at the temporary Chrome profile after Chrome writes it.

```powershell
$portFile = '<temporary Chrome profile>\DevToolsActivePort'
$port, $browserPath = Get-Content -LiteralPath $portFile
$driver = (docker image inspect --format '{{.Id}}' shieldwall-browser).Trim()
$runArgs = @(
  'run', '--rm', '--init', '--shm-size=1g', '--network', 'host',
  '--env', "SHIELDWALL_QUALIFICATION_CDP_URL=ws://127.0.0.1:${port}${browserPath}",
  '--env', 'SHIELDWALL_QUALIFICATION_BASE_URL=http://127.0.0.1:4174',
  '--env', 'SHIELDWALL_QUALIFICATION_CASE=gate-wet',
  '--env', 'SHIELDWALL_QUALIFICATION_FULL_BATTLE_RUNS=2',
  '--env', 'SHIELDWALL_QUALIFICATION_SOAK_FRAME_TIMING=1',
  '--env', 'SHIELDWALL_QUALIFICATION_RENDERER=auto'
)
$report = & docker @runArgs $driver pnpm exec tsx scripts/qualification/browser.ts
$driverExit = $LASTEXITCODE
$reportPath = Join-Path (Get-Location) 'windows-gate-wet-webgpu.json'
[IO.File]::WriteAllLines($reportPath, [string[]]@($report), [Text.UTF8Encoding]::new($false))
if ($driverExit -ne 0) { throw "Qualification driver exited with code $driverExit." }
if (@($report).Count -eq 0) { throw 'Qualification driver wrote no report.' }
```

For WebGL 2, omit the renderer argument and use a separate report filename. Repeat with each fixture identifier. Keep Chrome visible during timing and preserve the driver image ID with the reports.
