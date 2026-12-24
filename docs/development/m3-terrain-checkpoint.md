# M3 — terrain, fords and concealment checkpoint

Date 2026-12-24. S18 introduces `m3-terrain-v1` with a shared heightfield for locomotion, contact, sight and presentation. The [terrain design](../design/terrain.md) records the provisional infantry thresholds and surface coefficients.

## Playtest

Open [Reedwater Ford](http://localhost:5173/?mode=command&arena=ford). Select Reed wall and preview a move to X −8, Z −11. The route bends to the raised ford. Try X −12, Z 0 to see a deep-water destination rejected. Issue the crossing order and follow a warrior in close inspection. The terrain readout shows surface material, riverbed elevation and depth while wading. Reed reserve can shoot across the channel while Hill uses the same perception, terrain and traversal as Reed.

In [Ridge and Grove](http://localhost:5173/?mode=command&arena=terrain-sight), the 3.9 m ridge and woodland initially conceal six Hill warriors. Move the four Reed archers to X −15, Z −7, then form facing 180°. Once enemies are sighted, turn back to 0° to leave last-seen markers. The camera can orbit across the ridge and through the grove from overview to near ground, including during active pause. Its foliage fade is independent of faction visibility.

## Replay and scale

The [ford battle trace](benchmarks/m3-terrain-ford-trace.json) records Hill breaking Reed at tick 1525 (50.8 s). The terminal Reed observation has two live contacts and ten remembered ones. The CPU issued ordinary route, formation, Shoot, Hold and Engage commands. The [ridge and grove trace](benchmarks/m3-terrain-sight-trace.json) records the scout move, facing, firing and turning away, finishing at tick 900 with five remembered Reed contacts.

```sh
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --ford > ford-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --terrain-sight > terrain-sight-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --replay < ford-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/terrainBenchmark.ts
```

The [terrain benchmark](benchmarks/m3-terrain-benchmark.json) records full authoritative ticks, separate faction observation and JSON publication, terrain search diagnostics and maximum bytes. Marches exercise repeatedly advancing formations on varied ground over a fixed 520-tick window. The volley uses ridge, woodland and repeated bow acquisition at high population.

| Workload | Warriors | Full tick p95 | Full tick p99 | Maximum tick |
| --- | ---: | ---: | ---: | ---: |
| CPU ford | 24 | 6.91 ms | 11.21 ms | 50.24 ms |
| Terrain march | 80 | 3.32 ms | 4.53 ms | 75.13 ms |
| Terrain march | 200 | 7.90 ms | 8.61 ms | 175.30 ms |
| Ridge and woodland volley | 200 | 8.66 ms | 28.19 ms | 116.54 ms |

The measured 200-warrior p95 values fit the provisional 10 ms tick budget. Initial multi-group routing produced the 175 ms march spike. The volley had 48 observed arrows at peak and 1.84 ms p95 to publish and serialize one faction observation. The stationary-pose terrain sight cache reuses geometry and rechecks facing, range and condition. Archer target acquisition checks individual sight in distance order within the faction-visible candidate set. S18a qualifies sustained crowded passage and later sandbox qualification covers combined high-population combat and rendering.

## Verification

Focused tests cover height interpolation and boundaries, swept steepness and depth, speed and effort on matched traversals, water and ground arrow contact, ridge and woodland sight, grounded obstacles, terrain-aware formations and withdrawal, route choice, CPU movement and equal ticks under active pause and 1×/2×/4× scheduling. Playwright verifies ford preview and wading at bed height and checks live meshes, shadows, picking and last-seen information through a paused ridge-and-woodland camera sweep. The complete container quality gate passed with 353 headless tests across 42 files, including schema generation, lint, asset validation, strict type checking and the production build. The full Playwright suite passed all 24 cases, including the two new terrain drills. All 19 trace exports reproduced byte-for-byte.

Independent review found that flooded vegetation contributed authoritative cover while the renderer skipped its foliage. The renderer now anchors those meshes to the same riverbed as dry vegetation, and an integration test checks the authored combination through the terrain and Babylon mesh code.

The GitHub Actions verification and browser jobs passed for the terrain commit. [Hosted run](https://github.com/liveweird/shieldwall/actions/runs/51497646486).
