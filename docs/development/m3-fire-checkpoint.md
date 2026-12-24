# M3 — fire and heat checkpoint

S19a uses the `m3-fire-v1` ruleset. Fire evolves alongside ambient weather at 30 simulation ticks per second. The [fire design](../design/fire.md) documents the provisional fuel, smoke, and exposure model.

## Playtest

Open [Ember Meadow](http://localhost:5173/?mode=command&arena=fire&fire=dry). Inspect the archers' condition and start the clock. Leaving the archers near the timber heap lets heat accumulate into persistent burns, and the exposed warriors eventually flee. Restart and issue a move to X 0, Z 17 during active pause to move them away from the heap. Zoom between Overlook and Close inspection to compare the fire and smoke silhouettes while the battle is paused.

Use the fire conditions selector to restart the same roster and terrain in [heavy rain](http://localhost:5173/?mode=command&arena=fire&fire=wet) or [moonlight](http://localhost:5173/?mode=command&arena=fire&fire=night). The rain keeps the fuel damp through the inspection window. At night, nearby flames add warm light while smoke and terrain can still block warrior sight. The battlefield draws the fire effects the faction has actually observed.

## Replay

| Drill | Result in the reference recording |
| --- | --- |
| [Dry](benchmarks/m3-fire-trace.json) | Reed wins by breaking Hill at tick 683. Four Reed and six Hill warriors sustain burns. The Hill CPU records eight withdrawal decisions prompted by observed fire. |
| [Wet](benchmarks/m3-fire-wet-trace.json) | Ongoing at tick 1100. No fires are observed, no warriors sustain burns and both lines remain steady. |
| [Night](benchmarks/m3-fire-night-trace.json) | Ongoing at tick 1100. Four Reed and six Hill warriors sustain burns. Both factions finish with zero current enemy contacts. |

```sh
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --fire > fire-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --replay < fire-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/terrainBenchmark.ts fire-200
```

Use `--fire-wet` and `--fire-night` to generate the comparison traces.

## Population workload

The [paired volley measurement](benchmarks/m3-fire-benchmark.json) ran 200 archers for 420 ticks with identical daylight, terrain and initial rosters. Both fixtures authored eight fuel patches. The ignited case reached 16 observed fire effects and 143 visible arrows. The control peaked at 152 visible arrows. Ground-height tiles let the sight query skip rays with proven clearance. Rays that may contact the ground still use the exact terrain triangles.

| Workload | Full tick median | Full tick p95 | Full tick p99 | Observation and JSON p95 |
| --- | ---: | ---: | ---: | ---: |
| Unlit control | 6.80 ms | 11.77 ms | 37.49 ms | 2.98 ms |
| Active fire | 9.45 ms | 14.28 ms | 23.55 ms | 3.07 ms |

The recorded run used the standalone tools image with the browser check finished. Both simulations exceeded the provisional 10 ms p95 target. S23 retains accelerated full-battle timing and GPU qualification on reference hardware.

## Checks

The container quality gate passed with 407 tests across 50 files, including schema generation, strict type checking, lint, asset validation and the production build. All 25 checkpoint recordings re-exported byte for byte. The three dedicated browser cases passed with visual inspection of dry, rain and night states. Controlled tests cover wetting, spread, fuel depletion, single accumulating wounds, panic, CPU danger response, per-ray optical conditions, faction-local effect records, active pause and equal outcomes at 1×, 2× and 4×. The terminal test confirms that fire, weather and wounds freeze with the battle outcome.

Independent review covered propagation, injury, morale, the observation and CPU boundaries, the terrain-ray optimization, replay compatibility and the effect lifecycle. All 30 cases passed in the full browser regression run. The three dedicated fire cases also passed on the final terrain-ray implementation.

The initial hosted browser run exposed a race in the pause test. The test now waits for the renderer to present the acknowledged paused tick before comparing the fire phase across a camera move. All three dedicated fire cases passed against the isolated S19a build with that fix.
