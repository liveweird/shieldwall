# M0 feasibility — first implementation checkpoint

Date: 2026-12-23. Status: initial procedural rendering and physics measurements available; stack sign-off pending.

The rendering demonstrator and the headless physics fixture are separate experiments. The 3D scene is an animation and camera preview; the headless fixture uses actual Rapier static collision queries and a simplified deterministic crowd model. They do not yet share an authoritative game state.

## Environment

- MacBook Pro, Apple M5 Max (18 CPU cores, 40 GPU cores, 128 GB memory).
- Existing OrbStack, Docker 29.8.2 and Compose 5.5.0, Linux arm64 containers.
- Node 24.24.0, pnpm 12.30.1, TypeScript 5.9.3, Babylon 9.40.0, Rapier 3D compat 0.21.0, React 19.3.1, Vite 8.4.5, Vitest 5.1.2 and Playwright 1.66.0. The official Playwright image includes its own compatible Node runtime and browser binaries.
- Base image digests and complete package resolutions are pinned in the project configuration and lockfile. Both base indexes include arm64 and amd64 manifests.
- Development port is exposed only on localhost. No project dependencies were installed on macOS.

## Rendering baseline (S02 and S03, partial)

The Ford of the Reed scene renders original procedural terrain, river, ford, rocks, trees and modular animated figures in two colors, with spear/shield, sword/axe and bow silhouettes. Thin instances share mesh geometry and materials. The camera has normal free orbit/pan/zoom and overview, formation and close combat presets. The demonstration supports 24, 80 and 200 figures, animation pause and accelerated playback.

Assets are original programmatic primitives created for this project. The rig uses jointed transforms and thin-instance body components. A representative imported, skinned GLB with texture, animation clips and distance LODs is still an M0 requirement. There are no external visual assets in this checkpoint.

Manual host Firefox samples on the M5 Max, WebGPU, 3024 × 1418 render resolution, procedural baseline, normal animation speed:

| Fixture | Camera distance | Mean frame interval | Approx. displayed FPS | CPU submit/update mean | p95 frame interval | p99 frame interval |
|---|---:|---:|---:|---:|---:|---:|
| 24 figures | 100 m | 8.3 ms | 120 | 1.7 ms | 9.0 ms | 10.0 ms |
| 200 figures | 100 m | 8.4 ms | 120 | 2.7 ms | 9.0 ms | 10.0 ms |
| 200 figures | 9.5 m | 8.3 ms | 120 | 2.7 ms | 9.0 ms | 10.0 ms |

These are interactive observations from the warmed-up rolling window, not a standardized GPU-capacity test. The browser appears refresh-limited at approximately 120 FPS. CPU submit/update is a wall-clock duration for animation, camera and the render call; GPU execution time is unavailable in the observed Firefox session. RAM/GPU memory usage and sustained continuous sweep timing still require representative asset testing. The browser export includes fixture, quality, actual population and configuration, canvas resolution, frame statistics, warm-up and sample duration, camera distance and clearance, CPU timing, and optional GPU frame-span timing where the engine exposes a supported timer. GPU span measures timestamp distance rather than GPU busy time.

Automated Chromium in a Playwright Linux container using software WebGL 2 passed a smoke test with real canvas initialization, camera distance, speed/pause, population and measurement download assertions. Manual host Firefox WebGPU works. Attempting to inspect the separate host WebGL 2 switch through the computer-control connection timed out; host WebGL 2 and Windows GPU performance are unverified. Avoid treating the procedural figures or software-rendered test as representative art or GPU performance sign-off.

## Headless physics benchmark (S04)

Command:

```sh
docker compose run --build --rm tools pnpm benchmark:physics --agents 200 --ticks 2400 --seed 404 --warmup-ticks 60
```

The stress fixture deliberately runs at 60 Hz to exercise twice the initially proposed 30 Hz battle clock frequency. It has 200 kinematic disk/capsule-cross-section agents in XZ, a hard Rapier central obstacle and two blockers representing banks around a narrow ford. The first 60 ticks are excluded from timing. Two repeats use the same seed. A separate high-speed projectile sweeps through a thin wall.

| Measurement | Result |
|---|---:|
| Simulated duration | 40 s |
| Agents clearing central obstacle | 200/200 |
| Agents clearing ford and reaching destination | 195/200 |
| Stalled agents at final tick | 5 |
| Persistent congestion recovered | No |
| Static collider intersections | 0 |
| Blocked/total movement shape casts | 2,646/231,987 |
| Peak agent-pair overlap count | 576 |
| Final agent-pair overlap count | 44 |
| Final peak agent-pair penetration | 0.213 m |
| Peak agent-pair penetration at any tick | 0.588 m |
| Mean / p95 / p99 measured tick | 0.252 / 0.402 / 0.556 ms |
| Sampled ticks | 2,340 |
| High-speed projectile sweep | Hit at 4.86 m in a 15 m step |
| Same-seed trajectory checksums | Identical on two runs |

The checksum hashes exact agent state on each tick with SHA-256; measured wall-clock timing is excluded. Fixture controls confirm the central obstacle and both banks block sweeps while the ford allows passage.

This partial success is informative. Static collisions and repeated simulation are feasible, but the prototype's soft agent separation allows excessive overlap and five agents are stuck. It uses hand-authored waypoints and no production path planner, full-body physics, actual depth or injury/stamina. Resolve representative crowd spacing, local stalls and recovery in S09/S10 with stricter movement invariants before combat. The fixture's low measured tick times do not include rendering, full AI, perception or full combat.

## Verification

- `docker compose config --quiet` — passed.
- `docker compose run --build --rm tools pnpm verify` — passed strict TypeScript, five headless tests (three files), production build. Vite reports a large initial bundle from Babylon aggregate imports (about 7.53 MB minified, 1.69 MB gzip); modular loading/imports remain a follow-up.
- `docker compose run --build --rm browser pnpm test:browser` — passed one automated WebGL 2 browser test, including captured report assertions.
- Independent physics and graphics review identified collision initialization, congestion and trajectory metrics, camera clearance/camera preset behavior and benchmark methodology issues. Fixes and updated tests are incorporated. The representative-asset and full benchmark limitations remain open.

## Remaining M0 work

1. Produce or license an original representative skinned GLB and animations, validate imports, add modular equipment, authored materials and distance LODs, retain the procedural batching baseline. Verify terrain clearance and meaningful near camera composition.
2. Run a fixed-duration camera sweep with 24/80/200 figures, capture actual CPU/GPU availability, memory where available and camera transitions on target hardware. Verify native browser WebGL 2 and context-switch/device-loss behavior, and obtain Windows evidence when the machine is available.
3. Review the measurements and visual readability with the owner before recording the stack ADR. The browser stack remains the leading candidate based on preliminary evidence.
4. Proceed to S05–S10 for the authoritative engine and command sandbox. Keep the 200-agent movement failures as regression targets.
