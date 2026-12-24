# M3 — weather and night checkpoint

Date 2026-12-24. S19 introduces `m3-weather-v1`. A public [weather timeline](../design/weather.md) drives scenery, atmosphere, footing, aiming dispersion and the upper range of personal sight at the same fixed tick for both factions.

## Playtest

Open the [moving-front meadow](http://localhost:5173/?mode=command&arena=weather&weather=front). Start the battle and watch six stationary Hill warriors disappear into fog just before tick 72. Their last-seen markers retain their previous ticks. At 4× you can watch the front clear by tick 660. Try pausing midway, then switching between Overlook and Close inspection. The camera remains free while the terrain conditions and falling rain stay at the paused tick.

The [daylight meadow](http://localhost:5173/?mode=command&arena=weather&weather=daylight) and [moonlit meadow](http://localhost:5173/?mode=command&arena=weather&weather=night) use the same positions and equipment. At night, move the archers closer to reacquire the line. In the [wet CPU ford](http://localhost:5173/?mode=command&arena=weather-ford&weather=front), move Reed wall to X −8, Z −11 and order Reed reserve to shoot. The rain shifts toward clearer skies during the battle. Mud, wading, wet exposed footing and range-dependent contact all remain active.

## Replay and performance

The [weather meadow trace](benchmarks/m3-weather-trace.json) records the fog front and its aftermath through tick 1100. Reed released all twelve arrows as personal sight permitted. At the final tick, six enemies were visible again, rainfall had eased to 8.57 mm/h and exposed-ground wetness reached 46.35%. The [CPU ford trace](benchmarks/m3-weather-ford-trace.json) ends with Hill breaking Reed at tick 1708 (56.9 s). The CPU executed 39 ordinary movement, formation, Shoot and Engage orders. Reed incurred 38 wounds and Hill incurred 16. The wetness reading freezes at the outcome while the headless export advances to its requested final tick.

```sh
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --weather > weather-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --weather-ford > weather-ford-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --replay < weather-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/terrainBenchmark.ts weather-200
```

The [weather stress measurement](benchmarks/m3-weather-benchmark.json) includes a 200-warrior wet march and a 200-warrior volley during the front. The march ran a fixed 640-tick workload and made ten weighted route searches. The volley ran 720 ticks through loss and return of visibility, with 46 observable arrows at peak.

| Workload | Full tick p95 | Full tick p99 | Maximum tick |
| --- | ---: | ---: | ---: |
| Wet march | 8.10 ms | 9.40 ms | 205.77 ms |
| Rain and fog volley | 7.55 ms | 13.12 ms | 122.02 ms |

Both measured p95 values fit the provisional 10 ms budget. The maximums preserve the startup routing and volley spikes for later profiling. One faction observation and JSON publication took 1.74 ms p95 on the march and 1.88 ms during the volley. The results characterize these simulation workloads. Rendering and reference-hardware qualification remain in S23.

## Checks

Controlled sessions vary wetness, ambient light, fog and rain independently. Tests cover timeline boundaries, wetting and drying, mixed shoreline accounting, warm route cost changes, equal-distance pace and fatigue, identical release ticks with increased seeded angular error, stationary sight loss and reacquisition, personal archer eligibility and faction-local projectile projection. Worker runs at 1×, 2× and 4× agree with headless state at equal ticks, including active pause. Battle resolution latches the last active environmental conditions.

The complete container quality gate passed with 385 headless tests across 47 files, including schema generation, lint, asset validation, strict type checking and the production build. All 27 browser cases passed. Both focused weather cases also passed on the final renderer, with overhead, close, paused-front and moonlit views inspected. All 22 prior and current traces re-exported exactly. Independent review covered the timeline, movement, fog authority, CPU behavior, ranged dispersion and rendering.
