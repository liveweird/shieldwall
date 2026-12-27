# M5 combined skirmishes

The M5 gate is closed on the reference Mac evidence. The final paired runs met the 200-actor 4× frame budget on WebGPU and WebGL 2, and all three archived populations replayed exactly. [Final reference qualification](#200-actor-4-reference-qualification).

Open the [combined skirmish](http://127.0.0.1:5173/?mode=command&arena=combined-skirmish) and choose 24, 80 or 200 actors. The three populations use the same layout. Reed commands a mounted reserve, a cargo cart, a dog handler, spear infantry and bowmen. Hill's CPU fields a carriage in place of the cart. The western lanes give the horse and both draft teams room to move. A screen on the eastern flank blocks direct sight.

Select the rider to mount, charge or dismount. Select the cart driver to harness, drive, stop or unharness. Select the handler to issue Follow, Hold, Release or Recall while giving the handler separate movement orders. Select the visible animal in the inspector to follow its condition and activity. Pause keeps the controls and camera available.

The 200-actor setup starts with **Simpler distant shadows** enabled. The battlefield settings let the player switch shadow detail during play.

## Historical role review

- Coppergate riding fittings support the presence of horse equipment in Anglo-Scandinavian York. The specialist rider represents an occasional Norse-inspired mounted role. Mounted charge and weapon parameters are provisional gameplay calibration. [Coppergate excavation report](https://www.collections.yorkarchaeologicaltrust.co.uk/files/original/74503/GB2837-PUB-AY-17-14-Anglo-Scandinavian_Finds_A-Mainman_N-Rogers.pdf#page=120) · [Historical Museum horse exhibition](https://www.historiskmuseum.no/utstillinger/utstillingsarkiv/horsepower/oldtidshesten-i-myter-kult-og-krig/).
- The Oseberg wagon supports wooden bodies, spoked wheels and horse-drawn transport. The museum considers the preserved wagon likely to have used two horses. Reed's single-horse cart and Hill's single-horse carriage are provisional cargo profiles. [Museum of the Viking Age](https://www.vikingtidsmuseet.no/english/viking-age/design-and-craft/the-oseberg-wagon-the-only-of-its-kind.html).
- Late Iron Age dog burials document roles that include hunting and companionship. Trained dog combat is a hypothetical role in this scenario, with provisional handling and injury values. [Prästgården study](https://doi.org/10.1017/eaa.2023.40) · [Luistari study](https://doi.org/10.1002/oa.3419).

## Controls and visual review

The player and CPU issue the same scheduled mount, harness and dog commands. The CPU matches currently observed horses and its own vehicles by hitch geometry, moves attached teams to a nearby position, and orders its dog based on visible pressure and the dog's condition. The handler remains a foot combatant with independent orders. Focused regressions cover shared-horse claims, first-observation carriage cover, observation and replay schema differences, a dog bite alongside attached teams, and equal ticks after pause, 1×, 2× and 4×.

On the reference Mac, both graphics backends showed the mounted rider, horse and cart as distinct silhouettes at close inspection. At overview scale the separate infantry lines, mounted pair and draft teams remained recognizable. The dog is small at overview distance. **Inspect animal** centers its observed model. Camera sweeps held the paused tick, and the restart control reset the battle to tick zero.

## Native frame measurements

Chrome 159.0.8154.113 ran the production preview on the Apple M5 Max with a 1920 × 1080 viewport and a 1244 × 892 battle canvas. Each frame sample lasted 3.6 seconds after 0.8 seconds of settling. The table shows frame p95 in milliseconds from the full-vs-simpler shadow comparison. Observed battle rates were within about 0.1× of their settings.

| Actors | Renderer | Distant shadows | Paused close | Paused sweep | 1× overview | 2× overview | 4× overview |
| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: |
| 24 | WebGL 2 | Full | 9.1 | 8.7 | 8.6 | 8.5 | 8.4 |
| 24 | WebGPU | Full | 8.9 | 9.3 | 8.5 | 8.5 | 8.6 |
| 200 | WebGL 2 | Full | 8.4 | 17.1 | 33.4 | 41.6 | 50.0 |
| 200 | WebGPU | Full | 8.7 | 25.1 | 41.7 | 41.7 | 58.4 |
| 200 | WebGL 2 | Simpler | 9.8 | 17.4 | 25.0 | 25.4 | 33.9 |
| 200 | WebGPU | Simpler | 8.8 | 16.8 | 25.7 | 33.4 | 50.0 |

Both renderers returned to the provisional 33.3 ms frame budget at 1× with simpler shadows in this comparison. Full-detail 200-actor play and 4× overview still crossed it. The raw reports include p50, p99, slow-frame counts, achieved rates and the comparison captures in `test-results/m5-combined/native-full.json` and `test-results/m5-combined/native-simpler.json`.

A WebGPU repeat on the final preview used each population's default. The 80-actor battle reached defeat at tick 3,089 and its 4× overview sample measured 25.9 ms frame p95. The 200-actor battle drew at tick 3,600 and reached 41.7 ms at 1× and 50.3 ms at 4×, with higher shared host load than in the shadow comparison. After the frame windows, the battles finished at measured rates of 3.89× and 3.95×. Both restarted at tick zero with no page errors. The 200-actor frame budget remains open. See `test-results/m5-combined/final/native.json`.

## Headless scale results

The final Linux arm64 container runs used Node 24.24.0 on the reference Mac. All three reached the time-limit draw at tick 3,600 and replayed byte-for-byte, including both factions' final observations and the private association state. Each match sampled 3,540 ticks after the opening warm-up. Observation timing measures one Reed snapshot per tick. The runner samples Hill every ten ticks for its movement and association evidence.

| Actors | Warriors / animals / vehicles | Seed | Tick p95 | Tick p99 | Reed observation p95 | Cart / carriage displacement |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 24 | 16 / 6 / 2 | 150524 | 9.39 ms | 15.90 ms | 8.53 ms | 26.98 / 19.75 m |
| 80 | 72 / 6 / 2 | 150580 | 6.46 ms | 10.17 ms | 2.78 ms | 35.53 / 21.79 m |
| 200 | 192 / 6 / 2 | 150700 | 12.31 ms | 19.39 ms | 3.15 ms | 35.53 / 20.87 m |

Hill completed Mount, Harness and Release at every size. Reed completed its mounted and draft transitions. Its dog reached attack wind-up in the 24-actor battle, where enemy weapons injured it before it landed a bite. The focused combined contact fixture verifies a landed bite with both mounted and draft teams attached.

The 200-actor CPU profile found redundant snapshot copying. The final session copies scalar start positions directly and detaches each faction observation in a single clone. The initial 200-actor run measured 15.53 ms tick p95 with a different host load and Hill diagnostic sampling cadence. Its complete trace stayed byte-identical across the change. The final 12.31 ms result remains above the 10 ms p95 target, while p99 stayed below the 33.3 ms tick interval. The benchmark reports and traces are in `test-results/m5-combined/final/`.

## 200-actor performance follow-up

The follow-up verified the downloaded `ca7c1d5` preview against its published SHA-256 manifest. The same Apple M5 Max ran the Linux arm64 headless fixture with Node 24.24.0 and the extracted static bundle in native Chrome 159.0.8154.113. The browser kept the 1244 × 892 canvas and the default simpler distant shadows. Each comparison ran one workload at a time and sampled host load every five seconds.

The first WebGPU repeat measured 33.4 ms frame p95 at 1× and 50.1 ms at 4×. The separate page CPU profiles attributed 56% of the 1× sample and 47% of the 4× sample to Babylon's scene render, including active-mesh evaluation and world matrices. Worker message handling rose to 19% at 4×. The 4× renderer diagnostics recorded about 1,117 draws in the final sampled frame and 22.8 ms mean CPU time inside each scene render.

Impact marker material creation accounted for about 3% of the 4× page profile through Babylon's submesh invalidation. An isolated trial shared the two marker materials and used the byte-identical published Worker. The short 4× overview p95 fell from 100.0 to 42.2 ms in the first pair and from 75.0 to 41.7 ms in reverse order. Frame p95 from the end of that window until battle finish rose from 42.3 to 57.8 ms and from 50.0 to 50.1 ms. The trial was dropped after the sustained results.

The published headless profile measured 12.08 ms elapsed tick p95 and 11.43 ms simulation thread CPU p95. In the slowest 5% of ticks by thread CPU, observation assembly for AI decisions accounted for about 16% of inclusive samples, mostly in the observation clone. The internal AI now reads the faction-filtered projection synchronously. Public observations still receive a detached copy.

| Headless pair | Published wall / thread CPU p95 | Updated wall / thread CPU p95 |
| --- | ---: | ---: |
| Published first | 32.23 / 17.16 ms | 13.23 / 10.77 ms |
| Updated first | 14.97 / 13.42 ms | 18.08 / 11.38 ms |

The median excess thread CPU of an AI decision tick over its two adjacent ticks fell from 7.18 to 4.10 ms and from 6.25 to 4.10 ms. Shared host load varied substantially, and the wall-clock results changed direction. All four traces matched the published 200-actor file byte for byte. Raw measurements, profiles and pairing logs are in `test-results/m5-performance-gate/`.

In the lighter unprofiled repeat, both builds passed the 10 ms p95 and 33.3 ms p99 simulation targets. The published build measured 4.82 ms p95 and 6.37 ms p99 at one-minute load 10.21–13.15. The updated build measured 4.53 ms p95 and 6.05 ms p99 at load 8.12–10.21. Both ran the exact 3,540-tick sample and matched the published trace.

The first native checks of the updated simulation used the original impact markers. Both renderers held the paused tick through the camera sweep, drew at tick 3,600, restarted at tick zero and reported no page errors. The sustained window starts after the short 4× sample and ends at the draw.

| Renderer | Host one-minute load | 1× overview p95 | 4× overview p95 | Sustained 4× p95 | Sustained rate |
| --- | ---: | ---: | ---: | ---: | ---: |
| WebGPU | 17.78–26.85 | 16.8 ms | 50.0 ms | 34.1 ms | 3.98× |
| WebGL 2 | 15.69–26.85 | 16.7 ms | 25.0 ms | 25.0 ms | 3.99× |

Both 1× runs and the WebGL 2 4× run met the 33.3 ms frame target. WebGPU stayed above budget at 4× in this pair. The final code replayed all three published combined traces and 13 earlier S24–S27 traces byte for byte.

Two WebGPU pairs at lower host load tested the published archive and the updated build in opposite orders.

| Run order | Build | Host one-minute load | 1× overview p95 | 4× overview p95 | Sustained 4× p95 |
| --- | --- | ---: | ---: | ---: | ---: |
| Published first | Published | 7.89–9.80 | 17.2 ms | 41.6 ms | 25.5 ms |
| Published first | Updated | 7.72–9.30 | 17.1 ms | 25.1 ms | 25.5 ms |
| Updated first | Updated | 9.11–14.63 | 25.1 ms | 41.6 ms | 33.4 ms |
| Updated first | Published | 10.58–14.63 | 16.8 ms | 24.6 ms | 25.3 ms |

Every run drew at tick 3,600 and restarted at tick zero without page errors. The 4× WebGPU budget was met in one pair member per order. The updated build's 33.4 ms sustained repeat and 41.6 ms short repeat leave the WebGPU 4× gate open.

A second WebGL 2 run at host load 11.64–14.72 measured 25.1 ms p95 at 1× and 33.4 ms in both 4× windows. It reached the draw at 3.99× and restarted at tick zero without page errors. The 4× frame budget remains open for consistent pacing across both renderers.

The separate WebGL 2 4× profile attributed 54% of page samples to Babylon scene rendering, including 23% to active-mesh evaluation. Worker message handling accounted for 16%. The render diagnostics measured 19.4 ms mean CPU time per scene render and 1.15 ms mean GPU time across 59 completed GPU timestamps. The final sampled frame recorded 2,153 draws. The next unprofiled headless run measured 9.64 ms tick p95 at load 21.12–24.84 and again matched the published trace. The unprofiled WebGL 2 recheck drew and restarted successfully, with 25.2 ms p95 at 1×, 25.6 ms in the short 4× window and 33.2 ms through the draw at 3.98×.

Container verification passed 662 tests in 90 files and built the production bundle. The eight focused browser regressions passed. The follow-up logs are in `test-results/m5-performance-gate/final/verify.log` and `test-results/m5-performance-gate/final/browser.log`.

## 200-actor 4× reference qualification

Babylon's active-mesh evaluation accounted for 20% of WebGPU and 23% of WebGL 2 page CPU samples in the earlier 4× profiles. Before testing visibility, Babylon checks candidate readiness and enabled state, then updates eligible world matrices. The trial computed final position, facing and fall pitch once per observed warrior and skipped root transform writes when those values already matched. This let Babylon reuse cached descendant matrices for stationary warriors on render paths that use the matrix cache.

The paired control was the published performance preview at `fb7fbeb`. Both downloaded archives matched the release manifest. The trial used the same Worker bytes. Native Chrome 159.0.8154.113 ran on the Apple M5 Max with simpler distant shadows, a 1920 × 1080 viewport and a 1244 × 892 canvas. Each renderer ran one pair with the published preview first and one pair in reverse order. The short overview window sampled 3.6 seconds after 0.8 seconds of settling. The sustained window continued at 4× through the draw. [Published performance preview](https://github.com/liveweird/shieldwall/releases/tag/m5-combined-skirmish-performance).

| Renderer | Run order | Host one-minute load, published / trial | 1× p95, published / trial | Short 4× p95, published / trial | Sustained 4× p95, published / trial |
| --- | --- | --- | ---: | ---: | ---: |
| WebGPU | Published first | 5.47–9.19 / 8.73–11.46 | 16.7 / 17.0 ms | 17.5 / 25.1 ms | 24.9 / 25.0 ms |
| WebGPU | Trial first | 6.62–8.28 / 8.26–10.89 | 16.7 / 16.8 ms | 17.3 / 25.0 ms | 25.1 / 24.2 ms |
| WebGL 2 | Published first | 7.35–12.44 / 8.45–11.15 | 16.7 / 16.8 ms | 25.0 / 25.0 ms | 25.0 / 25.1 ms |
| WebGL 2 | Trial first | 5.90–7.12 / 6.14–7.36 | 17.2 / 16.7 ms | 25.1 / 17.5 ms | 24.9 / 17.6 ms |

All eight runs met the 33.3 ms frame p95 budget at 1× and in both 4× windows. They sustained 3.986×–3.992×, drew at tick 3,600 and restarted at tick zero with no page errors. The sustained p95 moved in opposite directions between orders on both renderers, so the trial was dropped. These repeat runs qualify the published preview for 200-actor 4× pacing under the measured reference Mac load. The paired reports, host-load samples, and trial patch are in `test-results/m5-frame-pacing/`.

The Linux arm64 exact replays of the published 24-, 80- and 200-actor combined skirmishes matched their archives byte for byte. The comparison includes both factions' final observations and the private association state. See `test-results/m5-frame-pacing/replay.log`.

## Regression results

Container verification passed 662 tests in 90 files and built the production bundle. The final code replayed 13 archived S24–S27 traces byte-for-byte. The logs are in `test-results/m5-combined/final/verify.log` and `test-results/m5-combined/final/legacy-replays.log`.

All eight focused browser tests passed. They exercised the mixed battle, the older mounted, draft and war dog drills, and battlefield detail and effects controls. The mixed battle test also toggled the new 200-actor shadow default. See `test-results/m5-combined/final/browser.log`.

## Repeat the headless qualification

Use a writable evidence directory to retain the complete traces and report.

```sh
mkdir -p test-results/m5-combined
docker compose run --build --rm -T \
  -v "$PWD/test-results/m5-combined:/evidence" \
  tools pnpm --silent exec tsx scripts/qualification/combinedSkirmish.ts 24 /evidence \
  > test-results/m5-combined/headless-24.log 2>&1
```

Repeat with 80 and 200 to compare scale, or omit both arguments to run all three and keep the traces in the container's temporary directory. Each match records both factions' end state, the sampled simulation and observation costs, and the maximum displacement of each vehicle. The runner parses and replays each saved trace before comparing its serialized bytes.
