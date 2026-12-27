# M5 combined skirmishes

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
