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

## Second checkpoint — imported rig and repeatable rendering benchmark

S02 now has four original generated GLBs, a shared 20-joint skeleton, independent body/equipment nodes and Idle, March, Melee and Bow clips. The high detail variant has an embedded procedural texture and 3,016 triangles including all equipment; the low detail variant has 1,050 triangles and a simplified flat-material set. [Asset provenance and loader contract](../../public/assets/README.md).

The new benchmark captures six phases at normal playback speed: overview, close combat and an eight-second continuous sweep at 24 and 200 figures. Each phase has a 1.5-second warm-up, then at least four seconds of stationary-camera samples or eight seconds of sweep. The report retains rendered population and high/low LOD counts, sample duration, CPU and optional GPU timings, camera extrema, and environment metadata. Backgrounding or resizing cancels the comparison.

### Unbatched imported-rig baseline

[Raw six-phase export](benchmarks/m0-skinned-webgpu-unbatched.json). Host Firefox 162, M5 Max, WebGPU, 3024 × 1418, 2026-12-23. This is the initial direct independent-skeleton approach, before shared low-detail batching. GPU span and browser memory hints were unavailable.

| Figures | View | FPS | CPU submit/update mean (ms) | p95 frame interval (ms) | Max high-detail count |
|---:|---|---:|---:|---:|---:|
| 24 | overview | 120.0 | 3.02 | 9 | 0 |
| 24 | close | 120.0 | 2.84 | 9 | 24 |
| 24 | sweep | 119.7 | 3.35 | 9 | 24 |
| 200 | overview | 29.2 | 34.18 | 38 | 0 |
| 200 | close | 34.9 | 28.54 | 31 | 134 |
| 200 | sweep | 29.7 | 33.54 | 38 | 132 |

Compared with the procedural instance baseline, this demonstrates that independent skinned mesh and animation submission is the immediate rendering bottleneck for the intended battle scale. Sharing distant animation poses/instances and limiting the near-detail radius is the next optimization. Do not select the final engine stack based exclusively on the procedural baseline or the smaller 24-agent fixture.

### Preordered column movement experiment

The original wide-layout fixture remains the default. A separate `--layout column` fixture starts with five preordered lanes and uses deterministic front-to-back queue spacing along hand-authored routes with Rapier static shape sweeps. Both layouts were measured with 200 agents, seed 404, 2,400 ticks at 60 Hz and 60 warm-up ticks. Two repetitions of each produced identical trajectory fingerprints.

| Measure | Wide layout | Preordered column |
|---|---:|---:|
| Agents reaching destination | 195/200 | 200/200 |
| Stalled at end | 5 | 0 |
| Peak overlap pairs | 576 | 0 |
| Peak penetration | 0.588 m | 0 m |
| Static intersections | 0 | 0 |
| Mean measured tick | 0.355 ms | 0.402 ms |
| p95 measured tick | 0.634 ms | 0.685 ms |

[Wide fixture export](benchmarks/m0-physics-wide.json) · [Column fixture export](benchmarks/m0-physics-column.json). These measurements were captured in parallel containers and are indicative CPU measurements. The column experiment demonstrates safe passage for an already ordered column along a predefined clear route. It recorded zero blocked casts. The retained wide fixture exercises actual static collision response (2,646 blocked casts). Automatic compression of a broad formation into a column, recovery after route blockage, and re-forming on the far bank remain S09/S10 work.

### Shared distant poses

The optimized crowd uses hardware mesh instances for distant warriors, grouping them into at most 32 animated skeleton banks by faction, weapon role and one of four animation phases. High-detail characters use individual skeletons, with a 12 m activation and 16 m deactivation threshold. Both details use the same phase to reduce animation discontinuities during transitions.

The first batched pass achieved 68.8, 72.7 and 73.0 FPS at 200 characters on the Mac at overview, close and sweep respectively. [Intermediate export](benchmarks/m0-skinned-webgpu-batched-pre-shadow.json). Manual inspection detected incomplete far-character shadow casting, so the final configuration additionally registers hardware instances as shadow casters. The intermediate measurements precede that change and phase alignment.

Native Firefox WebGL 2 booted and rendered the 200-character overview and close views. The intermediate overview observation was about 88 FPS at 3024 × 1418. Both browser graphics backends are now demonstrated on the Mac. Windows, actual device-loss recovery and browser/device-specific memory and GPU timing remain unverified. Stylized art readability, especially distant faction colors, equipment silhouettes and foot contact, requires additional refinement and owner review.

### Final batch and shadow configuration

[Raw six-phase export](benchmarks/m0-skinned-webgpu-batched.json). Same Mac Firefox WebGPU and 3024 × 1418 canvas.

| Figures | View | FPS | CPU submit/update mean (ms) | p95 frame interval (ms) | Max high-detail count |
|---:|---|---:|---:|---:|---:|
| 24 | overview | 120.0 | 3.16 | 9 | 0 |
| 24 | close | 120.0 | 3.44 | 9 | 11 |
| 24 | sweep | 120.0 | 3.60 | 9 | 12 |
| 200 | overview | 51.7 | 19.22 | 22 | 0 |
| 200 | close | 52.7 | 18.89 | 22 | 20 |
| 200 | sweep | 51.7 | 19.19 | 23 | 30 |

Full distant shadows have a measurable CPU cost. The final configuration improves overview CPU submit/update time by about 44% compared with the direct independent rigs and exceeds the provisional 30 FPS minimum at this resolution. It remains short of the desired 60 FPS target at the observed canvas size, and a controlled 1080p run is pending. Revisit shadow distance/budget, distant animation submission and memory retained after population shrink during production rendering work. The view and physics fixtures are still independent; no full battle performance claim is made.

The [browser stack decision](adr-001-browser-stack.md) is provisional for M1, permitting the authoritative command sandbox to begin while remaining rendering and Windows qualification stays tracked.

Second checkpoint verification:

- `docker compose run --build --rm tools pnpm verify` passed all four GLB validations with zero errors/warnings, strict type checking, 10 headless tests and production build. The initial Babylon bundle remains approximately 7.56 MB minified (1.69 MB gzip), with a separate lazy glTF loader chunk. Size optimization remains open.
- `docker compose run --build --rm browser pnpm test:browser` passed all three software-WebGL browser tests, including imported figure counts and changed battlefield pixels, camera/time controls, and a complete exported six-phase benchmark. Individual low-LOD skin deformation and pose continuity are not isolated by the screenshot tests.
- Independent review findings on LOD phase alignment, benchmark sampling, asset skin/texture validation and retained collision coverage were addressed. Further art, performance and cross-platform qualification remains tracked in the backlog.

## Native 1080p and WebGL recovery follow-up

Chrome `159.0.8154.113` on the Apple M5 Max ran the rigged GLB prototype at a fixed 1920 × 1080 drawing buffer and 1× animation speed. The six-phase control uses 24 and 200 figures in the overlook, close camera and continuous camera sweep. The figure counts include both skinned detail levels and the distant shadows. The native driver records the browser's hardware and heap hints where available. Those hints approximate browser memory and leave GPU memory unmeasured.

| Renderer at 200 figures | Overlook p95 | Close p95 | Sweep p95 |
| --- | ---: | ---: | ---: |
| WebGL 2 baseline | 48.8 ms | 28.7 ms | 33.6 ms |
| WebGL 2 geometry fix | 20.1 ms | 21.9 ms | 21.6 ms |
| WebGPU baseline | 35.5 ms | 31.2 ms | 35.0 ms |
| WebGPU geometry fix | 21.8 ms | 21.9 ms | 22.6 ms |

Each renderer ran once per version. The baseline ran WebGL 2 first and the geometry fix ran WebGPU first. The 24-figure controls ranged from 9.0 to 9.9 ms p95. The 200-figure sweeps passed from about 100 m to 9.5 m, kept at least 4.81 m of camera clearance and activated up to 29 high-detail figures. The fixed WebGL 2 and WebGPU exports recorded JS heap hints of 245 and 259 MB. The paused WebGL 2 image comparison found a summed absolute RGB difference above 30 in 0.054% of overlook pixels and 0.151% of close pixels. The baseline WebGPU report exported all six samples before the optional paused screenshot timed out. [Raw timing export](benchmarks/m0-native-1080-crowd.json)

In the recovery trial, Chrome lost the WebGL context through `WEBGL_lose_context`, restored it and reached a fresh close-camera measurement at 200 figures. The baseline reported 256 stale GPU query errors before Chrome capped reporting. After the fix, the same trial reported zero. Frame interval and CPU measurements resume after a fresh warm-up. GPU query timing stays unavailable for the recovered context until the renderer is initialized again. A separate prototype change keeps geometryless GLB nodes in the transform hierarchy and instances only meshes with geometry. The existing crowd browser test now checks for the original Babylon warning at 200 figures.

The final version confines the timer suspension to WebGL 2. In an isolated Chrome profile, destroying the current WebGPU `GPUDevice` caused Babylon to request a fresh device and resume close-camera measurements at 200 figures. GPU frame spans were unavailable through the browser's WebGPU instrumentation in this trial. Hardware device-failure behavior remains unmeasured.

The final build also passed 80-figure spot checks at the same resolution. WebGL 2 measured 9.4 ms frame p95 in the overlook and 9.1 ms close up. WebGPU measured 9.0 and 8.6 ms. See `test-results/s03-native-1080/middle-report.json`.

The focused WebGL recovery and skinned-crowd browser checks passed. Containerized verification passed 887 tests across 140 files, followed by the static build. The final WebGL-scoped build also passed the six checks on the extracted static archive. See `test-results/s03-native-1080/verify.log`, `recovery-browser.log`, `recovery-final-report.json` and `webgpu-loss-report.json` in the same evidence directory.
