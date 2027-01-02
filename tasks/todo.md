# Shieldwall — initial implementation backlog

This file is the authoritative implementation backlog. The Nagare Shieldwall board mirrors it for tracking and feedback. See the [backlog workflow](../AGENTS.md#backlog-and-nagare).

Draft backlog for [the game and engineering plan](plan.md). The [feature register](features.md) maps all owner-proposed features to tasks and milestones. Initial implementation is underway. Checked tasks have completed their specified feasibility work; the M0 gate is still open. See [M0 checkpoint and evidence](../docs/development/m0-feasibility.md).

Start by validating feasibility using a narrow stylized 3D prototype with readable units, convincing physics and meaningful performance measurements. Each task is an independently verifiable increment. When implementing a multi-system task, create smaller tickets for its constituent slices. Update this backlog as evidence changes the plan.

## M0 — feasibility

- [x] **S01 — Minimal container toolchain**
  - Scope: `Dockerfile`, `compose.yaml`, initial workspace manifests, developer commands and README.
  - Acceptance: build on the available Mac container runtime, run a minimal TypeScript check and serve a page to the existing browser. Dependencies and artifacts stay within the workspace or containers. Record runtime architecture and pinned versions.
  - Verify: clean-volume container build, browser page load, containerized test smoke.
  - Dependencies: none.
  - Evidence: pinned arm64 Node/pnpm images build, development site loads in Firefox, strict typecheck and containerized headless/Playwright checks pass. No host dependency installation.

- [ ] **S02 — Representative art and camera spike**
  - Scope: temporary prototype scene, one licensed/owned shared character rig, distinct spear/shield, melee and archer silhouettes, stylized ground, foliage, light and camera.
  - Acceptance: continuous orbit/pan/zoom between whole-arena overview and close inspection of a pair of warriors at an oblique angle. Validate scale, coherent art, recognizable roles and sides, readable contact and equipment, and camera clearance from terrain. Record asset provenance.
  - Verify: reference still images, playback capture, GLB validation, WebGPU and WebGL 2 boot on the Mac.
  - Dependencies: S01.
  - Progress: original procedural and imported skinned characters, two faction variants, modular equipment, animation clips and two LODs implemented. All four GLBs pass Khronos validation with zero errors and warnings. Overview and close views inspected on Mac Firefox WebGPU and native WebGL 2. Art direction review, distant faction readability, foot placement and animation/contact refinement remain.

- [ ] **S03 — Crowd rendering benchmark**
  - Scope: prototype scene, benchmark fixtures and report.
  - Acceptance: 200 visible independently animated combatants with weapons/shields, shadows and representative movement; record renderer, quality tier, CPU/GPU, resolution, memory and frame times. Capture a comparable smaller baseline.
  - Verify: timed whole-arena overview, close melee and continuous zoom sweep on macOS after warm-up. Inspect frame pacing, LOD transitions, unit/side recognition, movement and terrain readability.
  - Dependencies: S02.
  - Earlier benchmark: the 24/80/200 procedural and skinned fixtures include a repeatable six-phase benchmark at 24/200. On Mac WebGPU at 3024 × 1418, the shared-pose configuration with individual distant shadows reached 51.7–52.7 FPS at 200. Direct independent rigs reached 29–35 FPS. Native WebGL 2 booted and rendered both views.
  - At a controlled 1920 × 1080, the geometry fix reached 20.1–22.6 ms frame p95 with 200 figures across both native renderers and all three views. WebGL 2 and WebGPU restored the crowd and fresh measurements after simulated loss. Hardware GPU memory and broader shadow optimization remain open. [Native 1080p follow-up](../docs/development/m0-feasibility.md#native-1080p-and-webgl-recovery-follow-up).

- [x] **S04 — Headless physics and formation risk spike**
  - Scope: temporary simulation fixture, Rapier/spatial queries and group/individual movement prototype.
  - Acceptance: agents route around an obstacle and through a narrow ford, test high-speed projectile sweeps, profile dense 200-person movement. Compare same-seed repeated runs.
  - Verify: headless integration check with actual physics, record timing, overlap, congestion/recovery and outcomes.
  - Dependencies: S01. Independent of S02/S03.
  - Evidence: 200-agent static Rapier collision fixture, projectile sweep and identical repeated trajectory checksums. The wide formation finishes with 195/200 and 5 stalled, while a separately preordered column fixture achieves 200/200 with zero overlap or static intersections. Formation compression and recovery remain explicit S09/S10 targets. See the M0 checkpoint and raw benchmark records.

- [ ] **M0 gate — Stack decision**
  - Review S03 and S04, stylized tactical readability, simulation and Mac GPU performance. Agree supported browser/backend and reference hardware. Commit the stack ADR and retain benchmark records, then remove or isolate disposable spike code.
  - Decision: [ADR 001](../docs/development/adr-001-browser-stack.md) accepts the browser-native stack provisionally for M1 implementation. The remaining M0 evidence stays open in S02/S03 and S23.
  - If the browser fails the agreed gameplay, readability or performance bar after targeted optimization, review native engine alternatives and necessary container/GPU workflow with the owner before changing stack.

## M1 — command

- [x] **S05 — Reproducible project and CI baseline**
  - Scope: workspace, development/test/release container workflows, CI, repository guidance and first ADR.
  - Acceptance: one command runs typecheck, lint, formatting, unit tests and build. GitHub Actions runs the same containerized checks against changes targeting `master`. Add the test-runner and report conventions, pinned tools and AGENTS.md.
  - Verify: clean-checkout build and smoke using documented commands.
  - Dependencies: provisional M0 stack decision (recorded in ADR 001), with pending hardware/art qualification tracked separately.
  - Evidence: pinned containerized formatting, lint, dependency, generated contract, asset, type, tests and build gates. GitHub Actions workflow targets `master`, runs the local container commands and retains browser failure artifacts. Separate static production image and development/format services. The [first hosted CI run](https://github.com/liveweird/shieldwall/actions/runs/51429555452) passed on `master`.

- [x] **S06 — Core simulation contracts**
  - Scope: `packages/contracts`, command and observation schema/examples, docs, initial contract tests.
  - Acceptance: explicit units, fixed tick, adjustable time-rate and stable entity identity semantics. Define accepted/executed/cancelled/rejected outcomes and schema versioning. Keep species and applicable capabilities compatible with future non-human entities. Invalid payloads and references have documented behavior.
  - Verify: schema validation, generated-type drift and valid/invalid boundary fixtures.
  - Dependencies: S05.
  - Evidence: [version 1 battle protocol](../docs/architecture/battle-protocol.md), JSON Schema 2020-12 and checked-in generated types, Ajv runtime validation, scenario references, faction observations, worker messages, headless run/replay schemas and boundary tests.

- [x] **S07 — Battle clock and headless runner**
  - Scope: authoritative simulation clock and rate scheduler, roster/world state, command ingress, worker/Node shared entry point and tests.
  - Acceptance: seeded reproducibility within the same supported build, ordered command processing, rejected-command atomicity, fixed ticks and idempotent submission. Support pause, normal speed, faster rates (initially 2×/4× candidates) and rate changes without altering the fixed step. Headless runs can advance explicit tick counts and produce a machine-readable trace.
  - Verify: unit/property scenarios covering duplicate and invalid commands, pause/no catch-up, rate transitions, background suspension, capped overload behavior, and identical tick-stamped outcomes across rates and repeated seeded runs.
  - Dependencies: S06.
  - Evidence: authoritative 30 Hz `BattleSession`, monotonic fixed-tick scheduler, pause and 1×/2×/4× rates, bounded catch-up, validated idempotent next-tick orders, terminal outcomes and deterministic headless replay. Actual browser Worker and headless state agree at equal ticks. Group intent is installed; physics-driven movement starts in S09. See [M1 checkpoint](../docs/development/m1-command-checkpoint.md).

- [x] **S08 — Camera, selection and time controls**
  - Scope: web application input, worker bridge, renderer, HUD and browser tests.
  - Acceptance: smooth pan/orbit/continuous zoom from full battlefield to nearby individual fighters. The focused battlefield supports WASD for pan and Q/E for orbit. Keep selection stable, focus the map or selected warriors, avoid camera penetration and maintain order planning and camera control during pause. Player can set and observe time rate, return to 1× and see effective slowdown under overload. Browser behavior on visibility/background changes is explicit.
  - Verify: Playwright end-to-end zoom/focus, selection, orders, pause, resume and fast-forward with the normal worker. Verify stable selection and unchanged battle state during paused camera movement. Test command order independently of frame rate. Real-browser camera/input review.
  - Dependencies: S07.
  - Evidence: the authoritative 12v12 Worker drives the 3D arena, with observed warriors, roster and mesh selection, right-click move orders, continuous camera controls, three camera presets, static camera collision, and active pause/time controls. Verified with the real browser and containerized browser tests. See the [M1 tactical checkpoint](../docs/development/m1-tactical-checkpoint.md).
  - Pointer follow-up: verified friendly hover and selection, right-click ground targeting after orbit and resize, and raised deck targeting at 2× pixel density. [Battlefield picking checkpoint](../docs/development/s09a-battlefield-orders-checkpoint.md).
  - Keyboard follow-up: verified WASD pan and Q/E orbit during pause, camera focus and release on blur, and no movement while an order field has focus. [M1 tactical checkpoint](../docs/development/m1-tactical-checkpoint.md).

- [x] **S09 — Group movement**
  - Scope: spatial adapter, group route/facing and individual movement systems, order previews.
  - Acceptance: a selected group travels to a valid destination, maintains or reforms spacing after obstacles and reports blocked paths. Address M0 crowd overlap, bottleneck stalls and recovery with measurable collision/separation and completion criteria. Collision/terrain affects actual movement.
  - Verify: engine-backed obstacle/chokepoint scenarios, generated movement invariants and an interactive group move.
  - Dependencies: S06, S07, S04.
  - Evidence: fixed-tick formation translation, deterministic static routing, Rapier capsule and relative swept collision checks, explicit arrival/blocked states, adaptive compression and original-slot reformation. Friendly route estimates use observed terrain. The current crowd ruleset advances dense feeders and assigns outward exit lanes, negotiates opposing friendly transits through a shared rectangular opening, and preserves original orders through yielding and cancellation. Verified 2/4/8-warrior dense lines, successive offset gates, friendly exchanges through 1.1–3 m gates, a 16-warrior passage in a 200-warrior roster, 200 independent moving warriors, static and dynamic blockage, deterministic replay and the interactive training arenas. Generalized navigation and terrain-aware crowd qualification are tracked in S18a. See the [crowd movement checkpoint](../docs/development/m1-crowd-movement-checkpoint.md) and [spatial checkpoint](../docs/development/m1-spatial-checkpoint.md).

- [x] **S09a — Ordered ground waypoints**
  - Scope: directly queued ground stops and editable battlefield route plans for a selected on-foot group, with up to eight stops and optional facing at each stop or at a single move destination.
  - Acceptance: Move and Queue waypoints use primary clicks to place stops and primary drags to set facing. Click a marked stop to remove it from a draft or directly controlled route, including in Select after issuing a route or leaving the waypoint tool. Direct orders start or edit the route on the next advancing tick and wait while paused. A future stop can be removed without disturbing current movement. Removing the active stop advances to the following stop or holds if the route is empty. The explicit planner previews editable routes before issuing them, including for voice or courier delivery.
  - Verify: modifier-free aiming and removal at high display density, deletion in Select after Issue route, ordered draft and live edits, paused batching, current and future deletion, exact replay, and legacy quick movement.
  - Dependencies: S08, S09.
  - Evidence: paused browser drafting and one-command execution, exact headless replay, blocked and rejected stops, order replacement, and forward and reverse two-gate continuations. [Waypoints checkpoint](../docs/development/s09a-battlefield-orders-checkpoint.md).
  - Browser follow-up: verified Shift–left-click and Ctrl–right-drag on an open route at 2× pixel density. [Waypoints checkpoint](../docs/development/s09a-battlefield-orders-checkpoint.md).
  - Live queue follow-up: verified movement starts during play and a paused queue runs on resume through the normal Worker. [Waypoints checkpoint](../docs/development/s09a-battlefield-orders-checkpoint.md#queue-a-stop-during-play).
  - Blocked stop follow-up: identify the first unreachable waypoint in the route feedback. Verify three clear stops and a matched route whose third stop has an open center but an obstructed formation footprint. [Waypoints checkpoint](../docs/development/s09a-battlefield-orders-checkpoint.md#queue-a-stop-during-play).
  - Order tools follow-up: verified modifier-free aiming and removal in draft and live routes, including head and suffix deletion in an occupied passage and exact replay. [Waypoints checkpoint](../docs/development/s09a-battlefield-orders-checkpoint.md#battlefield-order-tools).
  - Select follow-up: verified clicking a waypoint after issuing a route, clicking the last stop after reselecting its group, and clicking the yellow flag after leaving Queue waypoints. [Waypoints checkpoint](../docs/development/s09a-battlefield-orders-checkpoint.md#battlefield-order-tools).

- [x] **S09b — Selection-based battlefield controls**
  - Scope: replace the Select, Move and Queue waypoints buttons for ordinary battlefield commands. Add an empty selection and rectangle selection of friendly groups. [Control proposal](plan.md#proposed-battlefield-controls).
  - Acceptance: with no group selected, left-click a friendly warrior to select its group, drag a selection rectangle, or Shift–left-drag to rotate the camera. With a selection, click a friendly to switch groups, press Esc to clear selection, click ground to queue a stop, Shift–left-drag from ground to set a stop and its facing, or click a marked stop to remove it. Route geometry shows any automatic detour to the chosen stop. A selection of several groups keeps their group memberships and can receive movement orders while paused or during play. Use distinct hover feedback. Preserve WASD/Q/E and voice and courier delivery rules.
  - Verify: empty selection persists across snapshots, box selection at multiple zoom levels, each pointer gesture at 2× pixel density in Chromium and Firefox, waypoint editing during play and pause, and several groups moving to distinct destinations around an obstacle.
  - Dependencies: S08, S09a.
  - Evidence: Chromium and Firefox verified two-zoom box selection, distinct routes beyond a wall, facing and waypoint edits. Chromium also verified cleared selection, camera traversal, and explicit voice delivery of an ordered route. [Controls checkpoint](../docs/development/s09a-battlefield-orders-checkpoint.md#selection-based-controls).

- [x] **S10 — Split/join and formation orders**
  - Scope: group lifecycle and formation contracts, domain implementation, HUD controls and tests.
  - Acceptance: split and merge selected same-side individuals atomically, maintain stable character identity and state. Stale group orders are explicitly invalidated. Form line/column, set an exact row count or wedge for infantry, and change facing/width.
  - Verify: property tests across generated regroup sequences, UI split/join and movement through a bottleneck. Verify exact row counts, centered wedge geometry, physical reformation, subsequent travel and replay.
  - Dependencies: S08, S09.
  - Evidence: atomic split and merge commands, current-tick membership/revision validation and next-tick execution, non-reusable group identity, stopped affected movement and regenerated preferred offsets without altering warrior state, and friendly group-management UI. Explicit line, column, custom files per rank and facing orders use deterministic slot assignment and synchronized swept character movement. Verified physical reformation, occupied retry, interrupted orders, 100-warrior formation, explicit column travel through the chokepoint, replay and browser controls. See the [dynamic groups checkpoint](../docs/development/m1-dynamic-groups-checkpoint.md) and [formation orders checkpoint](../docs/development/m1-formation-orders-checkpoint.md). Further complex obstacle-aware formation movement is tracked in S18a.
  - Formation follow-up: verified exact rows and wedge through the Worker, checked slot movement, mixed mounted rejection, casualty gaps and exact replay. [Historical formation design](../docs/design/shieldwall.md#rank-depth-and-the-infantry-wedge)

- [x] **M1 gate — Command sandbox**
  - 12 vs 12 in a basic arena, camera, pause, speed controls, orders and dynamic groups all work via normal play. Benchmark accelerated travel and compare equal-tick outcomes at supported rates. Reproduce a seeded scenario headlessly and review all contract and container checks.
  - Evidence: three interactive 12v12 training arenas, observation-safe movement previews, explicit formations and dynamic groups through the normal Worker. Headless traces and rate-equivalent tests cover movement, dense and opposing friendly passage, regrouping and formation orders. The 200-warrior clear-lane benchmark passed the provisional tick budget. Generalized crowd and terrain navigation qualification is tracked in S18a. See the [crowd movement checkpoint](../docs/development/m1-crowd-movement-checkpoint.md).

## M2 — first battle

- [x] **S11 — Equipment and character condition**
  - Scope: initial ruleset and schemas, physical equipment, stamina and wound state, visible readiness.
  - Acceptance: validated spear/shield, axe/sword/shield profiles and provisional evidence ranges. Movement consumes stamina; rest recovers it. Wounds persist and affect appropriate capabilities.
  - Verify: unit/property transition tests, scenario data validation, rendered readiness change.
  - Dependencies: S07.
  - Evidence: strict catalog and loadout contracts, historically grounded representative Norse spear, sword, axe and round-shield profiles, normalized individual stamina with load-dependent expenditure and stationary recovery, persistent localized wounds and derived movement/weapon/shield readiness. All movement modes honor individual per-tick budgets. Verified condition conservation across regrouping, equal-tick Worker/replay, observation restrictions, a 200-warrior condition-aware benchmark and normal browser readiness and equipment inspection. See the [S11 checkpoint](../docs/development/m2-condition-checkpoint.md) and [historical equipment and condition design](../docs/design/equipment-and-condition.md).

- [x] **S12 — Melee duel**
  - Scope: reach/arc, wind-up and recovery, body/shield zones, injury resolution, attack presentation.
  - Acceptance: eligible melee strikes reach through geometry, simultaneous impacts resolve without iteration-order bias, blocked/missed/connected attacks have visible feedback. Incapacitated warriors stop fighting.
  - Verify: mirrored duels, invariant tests across seeds, impact timing across render rates and simulation speeds, visual contact review.
  - Dependencies: S09, S11.
  - Evidence: fixed-tick weapon phases, physical reach and facing, anatomical and shield contact, ally/static obstruction, simultaneous damage resolution, persistent wounds, blood loss and incapacity with command group revision changes. The seeded playable duel demonstrates hit, block and miss feedback, individual readiness and close camera inspection. See the [S12 checkpoint](../docs/development/m2-melee-checkpoint.md) and [melee design](../docs/design/melee.md).

- [x] **S12a — Targeted attacks in waypoint routes**
  - Scope: queue an attack on a clicked visible enemy for a selected group, using the same ordered route as ground stops. [Control proposal](plan.md#proposed-battlefield-controls).
  - Acceptance: left-click a target the group can legally attack to add an identifiable attack stop. Earlier route stops execute first. Resolve the attack with the group's normal movement, weapon and perception rules. An attack stop can be removed like a ground stop. Resolve targets lost or defeated before execution without exposing hidden positions.
  - Verify: mixed ground and attack stops execute in issue order, then resume the route after the attack resolves. Check target movement, lost visibility, defeated targets, rejected targets, removal, pause and exact replay through the ordinary Worker.
  - Dependencies: S12 for the engine. Battlefield integration uses S09b.
  - Evidence: Chromium and Firefox queued a visible enemy between ground stops and observed the attack become active in order. Seven simulation tests cover melee and bow contact, stable removal references, filtering invalid targets, target and weapon loss, ally-spotted contacts, and exact replay. [Controls checkpoint](../docs/development/s09a-battlefield-orders-checkpoint.md#selection-based-controls).

- [x] **S13 — Shieldwall combat**
  - Scope: formation-specific stance and spacing, shield coverage, hold/engage/disengage behavior.
  - Acceptance: shieldwall moves and reforms with credible limits; frontal coverage depends on physical positions and stance. Gaps/flanks and withdrawal have observable tactical consequences.
  - Verify: small groups and matched frontal/flanking trials with real spatial adapters. Inspect movement and animation.
  - Dependencies: S10, S12.
  - Evidence: stance-specific checked slots, a finite guarded shield disc and local neighbour interception, braced acquisition constrained to the weapon strike arc, half-pace withdrawal preserving actual bearings across rigid travel, reformation, adaptive passage and friendly gate coordination, and persistent casualty gaps with explicit reformation. Matched seeded frontal/flank trials demonstrate geometry-dependent outcomes. The 12v12 browser drill presents original standing, marching and attacking guard poses, formation controls and observed brace state. See the [S13 checkpoint](../docs/development/m2-shieldwall-checkpoint.md) and [shieldwall design](../docs/design/shieldwall.md).

- [x] **S14 — Leadership and morale**
  - Scope: character leadership expertise, proximity/condition, cohesion/fear, rout/withdrawal and rally.
  - Acceptance: experienced leaders improve formation response and recovery. Threat/casualty/leader-loss situations affect individuals and nearby groups. Routing characters seek safety and may recover under defined conditions.
  - Verify: controlled comparisons with and without leaders, loss of a leader, chain panic, recovery and no instant reset through regrouping.
  - Dependencies: S11, S13.
  - Evidence: character-owned leadership expertise and local support, persistent individual morale, once-only injury and local casualty/leader-loss shocks, cross-group panic and hysteretic recovery. Routers retain ownership while leaving ordered movement, follow checked independent escape routes, and can recover through nearby leadership and rally. Tests exercise leadership formation tempo, active attack cancellation, routing through obstacles, panic during passage and friendly traffic, regroup conservation, hidden scenarios and equal-tick Worker/replay. The playable 12v12 drill shows leader/routing markers and gradual rally; the 200-warrior workload was profiled. See the [S14 checkpoint](../docs/development/m2-morale-checkpoint.md) and [leadership and morale design](../docs/design/leadership-morale.md).

- [x] **S15 — AI opponent and first battle outcome**
  - Scope: commander goal and group utility decision logic, individual behavior from shared domain rules, initial observation contract, victory/defeat and restart. See [AI design](../docs/design/ai.md).
  - Acceptance: AI selects feasible tactical plans and group orders, holds/advances/engages/withdraws using shared commands, retains commitments until goals or conditions change, and respects faction observations. Battles reach defined outcomes through retreat/incapacity or scenario goals. A player can complete/restart a seeded fight.
  - Verify: headless complete battles with legal commands, utility scoring, action commitment and deterministic same-observation decisions. Normal rendered match, inspect AI decision traces.
  - Dependencies: S13, S14.
  - Evidence: observation-only commander and local utility actions, reserve release, actual melee reach and known-route checks, committed orders, safe withdrawal/rally, command provenance and deterministic AI regeneration. Authored sustained morale-break, incapacity and time-limit objectives latch a result, stop the Worker at its exact tick and permit inspection and restart. See the [S15 checkpoint](../docs/development/m2-ai-skirmish-checkpoint.md) and [AI design](../docs/design/ai.md).
  - [x] Add watch-only 12v12 and 40v40 CPU-versus-CPU skirmishes with switching between faction observations, camera and clock controls, and seeded restarts (SW-051). [Spectator skirmishes](../docs/design/ai.md#spectator-skirmishes).

- [x] **M2 gate — First battle**
  - Play a full 12 versus 12 and a larger 40 versus 40 match. Verify credibility of movement, wounds, fatigue, leadership, morale and AI. Review scenario distributions and revise the roadmap from the practical result.
  - Evidence: both browser arenas run full battles against Hill with the ordinary command Worker and renderer, pause, inspect, resolve and restart. The eight-run seeded headless sample contains six victories and two draws, including CPU victories against passive Reed and player victories with engagement. Both populations incur persistent wounds and fatigue, and morale-breaking results resolve without requiring the entire opposing roster to be incapacitated. Further terrain, perception and tactical calibration remain on the M3/M4 roadmap. See the [checkpoint and seed matrix](../docs/development/m2-ai-skirmish-checkpoint.md).

## M3 — battlefield

- [x] **S16 — Ranged weapon lifecycle**
  - Scope: bow/quiver rules and command, aim and release, projectile physics, contact resolution, animation feedback.
  - Acceptance: finite ammunition, timed draw/release/recovery, range and directional dispersion, swept flight and terrain/body/shield interception. Friendly interception follows the agreed rule.
  - Verify: ammunition exactly-once and exhaustion tests, geometry hits and occlusion, range/dispersion distributions, arrow presentation.
  - Dependencies: S11, S12.
  - Evidence: finite individual quivers and carried mass, timed switching/draw/aim/recovery, seeded dispersion, swept gravity-driven arrows intersecting moving bodies, held and stowed shields, and static geometry. Shared melee/projectile injury resolution, CPU Shoot orders, physical bow feedback and runnable drill/mixed skirmish. See the [S16 checkpoint](../docs/development/m3-ranged-checkpoint.md) and [ranged design](../docs/design/ranged.md).

- [x] **S17 — Perception and intelligence**
  - Scope: spatial visibility, faction observations, last-seen contacts, visibility-aware AI and UI/audio. Design the observation contract to accommodate later acoustic contacts.
  - Acceptance: friendly eye-height observations reveal opponents; cover and facing/range occlude. Lost contacts are timestamped, targeting and feedback follow visibility rules, AI uses faction observations. Camera position, rotation, zoom and foliage fading cannot reveal unobserved enemies or update last-seen records.
  - Verify: hidden target tests through AI and rendered selection, obstacle/occlusion fixtures, minimap/audio/shadow/effect review. Test camera sweep from overview to near ground, around a ridge and through forest, including active pause; no hidden entity or targeting leak.
  - Dependencies: S09, S15. Can proceed alongside S16 with shared contract coordination.
  - Evidence: conscious eye-height directional sight, current faction visibility and frozen last-seen contacts, personal melee/bow targeting and witnessed morale events, fog-aware CPU reconnaissance, faction-local projectile/event projection and actual browser mesh/shadow/picking cleanup. The sight drill and CPU fog skirmish use the versioned policy. See the [S17 checkpoint](../docs/development/m3-perception-checkpoint.md) and [perception design](../docs/design/perception.md). S18 supplied the ridge and woodland terrain qualification. L05 retains acoustic contact and hearing overlay work.

- [x] **S18 — Meaningful terrain**
  - Scope: terrain metadata, collision/navigation, surface/slope/water-depth modifiers, terrain display. Support capability-dependent traversability and cost in the spatial contract.
  - Acceptance: steepness and difficult footing affect route and speed; authored water depth controls infantry wading limits, speed and stamina, with impassable depths rejected. Visual ford geometry matches authoritative water geometry, and vegetation and terrain afford concealment where configured.
  - Verify: matched terrain traversals, water-depth boundary and fatigue comparisons, blocked passage checks, perception integration and a playable ford scenario. Repeat the S17 camera sweep and last-seen qualification around actual ridge and forest geometry.
  - Dependencies: S09, S17.
  - Evidence: shared terrain triangles for ground elevation, water depth, lifted collision, movement, projectile impacts, sight and rendering. Weighted routing and stamina account for surface, signed slope and wading. The CPU ford and ridge-and-grove drill have exact replays and browser verification. See the [S18 checkpoint](../docs/development/m3-terrain-checkpoint.md) and [terrain design](../docs/design/terrain.md).

- [x] **S18a — Complex navigation and crowd qualification**
  - Scope: extend S09's bounded flat-arena movement to interacting bottlenecks, multiple simultaneous and already interleaved groups, alternative assembly spaces, automatic formation orientation where appropriate, and terrain-aware crowd navigation.
  - Acceptance: representative complex routes and crowded opposing friendly flows with sufficient passing or staging space complete without persistent stalls, overlaps or speed violations. Physically incompatible or occupied paths report blockage and recover when space clears. Hostile contact, injuries and panic interact safely with movement and observation rules.
  - Verify: multi-gate traffic, late orders during passage, the confirmed four-group case with two additional opposing waiters released together, crowded assembly areas, changing occupancy, 200-warrior stress tests and replay at all camera/time rates. Record completion, separation, blocked duration and tick budgets. Retain the existing S09 fixtures.
  - Dependencies: S09, S12–S14, S18.
  - Evidence: controlled handoffs for four groups, shared reservations through offset gates, unaligned staging, off-lattice route connectors, interruption and occupancy recovery. The [S18a checkpoint](../docs/development/m3-terrain-traffic-checkpoint.md) records the playable exercise, exact replay and 100-versus-100 workload. L08 retains natural bottleneck discovery and denser interwoven formations.

- [x] **S19 — Weather and night**
  - Scope: validated environmental presets, condition modifiers, lighting/fog/rain and later snow.
  - Acceptance: environment affects gameplay through declared inputs to movement, stamina, aiming and perception. The visual representation communicates the conditions. Active pause freezes simulation weather progression; faster rates accelerate it in the same game-time proportion.
  - Verify: controlled wet/dry, light/dark and clear/fog seed comparisons, visual capture and no hidden info exposure.
  - Dependencies: S16, S17, S18.
  - Evidence: fixed-tick ambient timeline, daylight and moonlight, rain accumulation and drying, wet footing, weather-scaled dispersion, and sight-limited storm front. The meadow and CPU ford have deterministic replays. See the [weather checkpoint](../docs/development/m3-weather-checkpoint.md). L09 retains snow and winter footing.

- [x] **S19a — Fire and heat exposure**
  - Scope: validated combustible material/fuel and ignition data, spatial fire propagation and smoke, heat/burn injury, danger-related morale and movement behavior and visual effects.
  - Acceptance: scenario-authored fire spreads and extinguishes according to fuel, separation, weather and moisture; heat injures exposed warriors, known danger changes decisions and may trigger panic. Smoke/firelight affect authoritative perception.
  - Verify: seeded propagation, fuel depletion, weather and exposure comparisons, fear/avoidance tests, observation leakage and equal-tick pause/speed invariants.
  - Dependencies: S11, S14, S17–S19.
  - Evidence: fixed-tick fuel and wind-driven smoke, terrain-screened heat, persistent burns, fire-induced panic and observation-bound CPU withdrawals. Ember Meadow has dry, wet and night traces, browser coverage and a paired 200-warrior workload. See the [S19a checkpoint](../docs/development/m3-fire-checkpoint.md) and [fire design](../docs/design/fire.md).

- [x] **S19b — Burning and destroyed structures**
  - Scope: combustible timber structure data and condition, bounded structural destruction states, spatial and rendering integration.
  - Acceptance: fire damages and can destroy a structure; resulting cover, collision geometry, visibility and traversability update consistently. AI and formation routing respond to altered paths and observed danger.
  - Verify: intact/burning/destroyed scenario, navigation and line-of-sight regression, matching visible geometry, no duplicate damage, deterministic outcome across simulation rates.
  - Dependencies: S19a, S09, S17, S18.
  - Evidence: Timber Gate has dry and wet skirmishes, an authoritative collider rebuild, separate faction route knowledge and safe recovery of four queued formations. See the [S19b checkpoint](../docs/development/m3-structures-checkpoint.md) and [structures design](../docs/design/structures.md).

- [x] **M3 gate — Battlefield**
  - Run the open terrain and ford scenarios with ranged weapons, weather, perception and realistic terrain interactions, plus a burning-structure scenario. Verify seeded AI play, friendly-fire behavior, injury/panic, destruction, speed invariance and victory conditions.
  - Evidence: [M3 battlefield gate](../docs/development/m3-battlefield-gate.md).

## M4 — sandbox and polish

- [x] **S20 — Scenario builder**
  - Scope: web scenario setup, roster and map selection, environmental controls, seeds, local import/export.
  - Acceptance: owner can create, load, validate, play, export and restart custom configurations. Invalid or incompatible files produce actionable errors.
  - Verify: schema/semantic validation, round-trip property tests and browser end-to-end custom scenario workflow.
  - Dependencies: M3.
  - Evidence: browser setup at `?mode=setup`, three arenas, five environment presets, validated rosters up to 100 per side and portable JSON. The [S20 checkpoint](../docs/development/m4-sandbox-checkpoint.md) includes an importable Moonlit Ford setup and its exact replay.

- [x] **S21 — Historical asset kit and arenas**
  - Scope: shared stylized character rig and distinctive modular gear, period- and region-specific research, optimized cohesive visual materials, arena data.
  - Acceptance: three distinct tactical environments, coherent style and physical scale/rig/lighting, recognizable unit and leader silhouettes, historically documented equipment and terminology, optimized assets with provenance. Visible terrain, gear and their collision representation agree.
  - Verify: asset validation and reference images, playable maps and collision/nav geometry correspondence, visual review.
  - Dependencies: M2, M3; research and asset experiments can start during S01–S04.
  - Evidence: the [Norse kit and arena checkpoint](../docs/development/m4-assets-checkpoint.md) records exact equipment dimensions, compatible rig levels, provenance, close-up and overview reference views, and real Worker checks.

- [x] **S22 — Animation, audio and feedback polish**
  - Scope: locomotion/combat transitions, hit/fall animation, spatial sound and tactical readability.
  - Acceptance: motion communicates intent, condition and formation changes at overview and close-combat zoom. Near inspection shows coherent weapon, shield and foot contacts, smooth LOD transitions, and appropriate HUD detail. Sound and effects respect visibility; player can understand why orders fail and fights resolve.
  - Verify: reference playthroughs and animation/contact review, browser regression, reduced-effects configuration.
  - Dependencies: S19, S21.
  - Evidence: the [combat presentation checkpoint](../docs/development/m4-presentation-checkpoint.md) records observed-tick poses, tactical detail levels, reduced effects and opt-in spatial combat foley backed by observed events. Mac playback capture and automated checks passed.
  - The owner accepted the revised event sounds and overview mix for the first sandbox release. Further refinement is scheduled under L12. [Audio revision](../docs/development/m4-presentation-checkpoint.md#combat-audio-review-revision).
  - The compact tactical HUD groups movement and combat orders by warband, gives the battlefield most of the viewport, and makes scenarios and display settings available on demand. Verify the title menu, scenario switching, essential battle controls and narrow layout through the browser suite.

- [x] **S22a — Irregular terrain and character art pass**
  - Start immediately after the S23 CPU route-choice trial, before the infantry barricade trial.
  - Scope: one reference arena with a small hamlet below a cliffside tower, pronounced relief and a narrow uphill approach. Upgrade the stylized spear/shield, axe/shield and archer silhouettes, with visible leader cues and shared equipment and rig assets. Use Voxel Strike's layered relief and authored landmarks as a terrain reference.
  - Acceptance: the terrain reads at both camera scales and changes route choice, line of sight and where ranks can hold. Characters, equipment and sides read at overview and close inspection. The terrain, visible props and gear agree with movement, sight and collision. Verify before extending the look to other arenas and profiles.
  - Verify: paired overview and close inspection captures, single-file movement up the path and reformation above it, blocked cliff faces, crest and hollow sightlines, asset provenance and validation, and 200-warrior frame timings at both camera scales. Qualify tower interiors and overlapping walkable levels under L10.
  - Evidence: Cliff Hamlet adds a 12 versus 12 CPU skirmish, an 8 m climb and the revised Norse kit. The controlled ascent and CPU skirmish replay exactly. The checkpoint records the terrain and roof geometry checks, paired browser captures, and full-strength camera measurements. [Cliff Hamlet checkpoint](../docs/development/m4-cliff-hamlet-checkpoint.md).

<a id="s22b-warrior-model-redesign"></a>

- [ ] **S22b — Warrior model redesign**
  - Status: In progress. Red Pike and Red Axe are committed locally, and Red Bow is fitted for visual review. Commit `980a852` is the implemented baseline. Review replacement models as they arrive. For each changed role, check the silhouette and colors at both camera distances, equipment fit, poses and weapon changes. Keep earlier verification as evidence for unchanged models and repeat shared checks when the rig, renderer or asset pipeline changes. Owner visual acceptance remains pending.
  - Green Pike follow-up uses the owner’s `green_pike.glb` for Reed Norse spear-and-shield infantry. Check the [in-game comparison](../docs/design/warrior-redesign.md#green-pike), grip seams, leader clasp and equipment fallback.
  - The owner noticed mismatched hair and beard colors on Green Pike. Fill the gaps in the recolor mask so hair and beard share a coherent shade on each pikeman at both detail levels. Preserve variation across the line and protect the face and collar from tint. Compare the gray, russet and blond profiles in close and formation views.
  - Green Axe uses the owner’s `green_axe.glb` for Reed Norse axemen with shields. Restore the eyes and knee fabric, fit the axe and Reed shield to the hands and check the [guard, swing and close views](../docs/design/warrior-redesign.md#green-axe).
  - Green Bow uses the owner’s `green_bow.glb` for Reed Norse archers with bows drawn or carried. Fit the quiver, string and stowed kit. Verify the [carry and draw](../docs/design/warrior-redesign.md#green-bow), release, zoom transitions and return to the melee kit.
  - Green Sword uses the owner’s `green_sword.glb` for Reed Norse sword-and-shield infantry. Restore the damaged materials against the [concept and in-game views](../docs/design/warrior-redesign.md#green-sword). Check the swing, shield, weapon changes and both camera distances.
  - Red Pike uses the owner’s `red_pike.glb` for Hill Norse spear-and-shield infantry on foot. Compare the helmet, face, cloak and shield with the [concept and in-game views](../docs/design/warrior-redesign.md#red-pike). Check the grip, block, thrust and both camera distances from the two factions.
  - Red Axe uses the owner’s `red_axe.glb` for Hill Norse axe-and-shield infantry on foot. Restore the eyes and cloak against the [concept and in-game views](../docs/design/warrior-redesign.md#red-axe). Fit the Hill shield, check both swings, block and inspect at both camera distances.
  - Red Bow uses the owner’s `red_bow.glb` for Hill Norse archers on foot while holding the bow. Compare the cap, face, tunic, trousers and quiver with the [concept and in-game views](../docs/design/warrior-redesign.md#red-bow). Check the grip, draw, release, weapon switch and both camera distances.
  - Red Sword uses the owner’s `red_sword.glb` for Hill Norse sword-and-shield infantry on foot. Check the cap, face, clasp, mantle and stepped cross against the [concept and in-game views](../docs/design/warrior-redesign.md#red-sword). Verify both grips, the block, regular and guarded swings and both camera distances.
  - The owner requires the imported Green models to retain their silhouette, colors and role equipment at formation distance. Derive a reduced variant of each fitted model, preserve the detail limits, and check both camera directions and the modular fallback on equipment changes or missing assets. See the [distance variants](../docs/design/warrior-redesign.md#distance-variants).
  - Scope: an original stylized Norse and Frankish roster with grounded anatomy, layered period clothes, distinct weapon silhouettes and visibly different leaders and factions. Use Northgard and Age of Empires IV as broad visual references.
  - Acceptance: the owner can recognize spear, axe, bow and leader silhouettes at tactical distance, and see distinct garment, face and equipment details on inspection. Both cultures and factions have high- and low-detail models and maintain measured equipment spans, shared rig, and animation clips.
  - Verify: before/after battle captures at both camera distances, asset validation, browser rendering and cloak selection tests, and visual review of the revised roster. See the [warrior art direction](../docs/design/warrior-redesign.md).
  - The owner requested the full roster after inspecting the Norse spearman. Apply his wiry proportions, angular face, layered clothes, wrapped fingers and planted stance to both cultures and factions. Keep the Frankish helmet visibly metallic at both distances, with a segmented crown and open face. Use the concept sheet as the starting point for each role. Keep faces, hair and beards varied within a formation and consistent across detail changes and weapon switches. Compare the archer’s low one-handed carry, bent elbows, cheek anchor and release with the concept sheet in front and side views. Final visual review is pending.
  - Evidence: the [in-game views](../docs/design/warrior-redesign.md#roster-inspection) show the revised models at close range and in formation. The [appearance tests](../tests/battlefield/warriorAppearance.test.ts) check twelve profiles and both detail levels. The isolated spearman view remains available for checking grip, face, side, rear and marching poses.
  - Coverage check: the redesign's recorded 941-test verification and production build passed. A fresh container run passed all six focused roster, Frankish Estate and spearman checks in `test-results/s22b-coverage-browser.log`.
  - Green Pike verification at `9bbddd0` passed 1,282 headless tests, seven model browser tests and the production build. Close inspection in Mounted Horses also applies Green Pike to the mounted Reed rider. The infantry-only eligibility remains open. See `test-results/green-pike-rebuild/verify.log`, `model-browser.log` and `mounted-loopback.log`.
  - Green Axe verification at `9d53252` passed 21 focused asset, appearance, pose and rig tests with an extended timeout. The Green Axe browser test passed. The rebuilt Cliff Hamlet preview switched between Green Axe up close and stock art at Overlook. The production retry also verified Green Pike inspection and spear transfer after two browser cases timed out. Full headless verification had 1,261 passes and 23 timeouts. See the verification and production logs in `test-results/green-axe-rebuild/`. Owner visual acceptance remains pending.
  - The fitted Green formation variants contain 2,548–4,141 triangles each. All four passed glTF validation and retain the original skeleton and animation samples. The 68 battlefield tests, Pike/Axe/Bow distance and failure browser cases, Sword production distance check, and production build passed. See the logs under `test-results/imported-warrior-lods/`, `test-results/imported-warrior-lod/` and `test-results/imported-warrior-distance-final/`.
  - The 200-warrior SwiftShader browser case kept the close-detail cap at 24, including the selected warrior, and passed the shadow toggling and paused camera checks. The diagnostic measured 27.3 seconds for the final close transition from the start of the browser action after restoring full shadows. The case passed in 1.1 minutes on rerun with a longer software-rendering timeout. See `test-results/imported-warrior-distance-final/dense-diagnostic.log` and `dense-budget.log`.
  - Green Sword verification at `5872f14` passed all 1,293 headless tests and four focused browser checks. Both Sword models passed glTF validation and retained the same 12 clips. The rebuilt skirmish served the committed assets and rendered Green Sword on the Reed reserve leader through both camera transitions. See `test-results/green-sword-rebuild/verify.log`, `asset.log`, `browser.log` and `production-browser.log`.

- [x] **S23 — Qualification and release**
  - Scope: performance fixture, calibration suite and AI tactical tuning, content/contract validation, browser production build, development and play documentation.
  - Acceptance: 100 versus 100 complete skirmishes with agreed frame/tick budgets in the browser on the reference Mac, seed-based replay diagnostics, stable restart and memory, all critical checks pass. Production container serves a verified build.
  - Verify: native macOS browser tests on WebGPU and WebGL 2, whole-battle and close-combat frame budgets, measured fast-forward rates, time-speed invariance, continuous zoom and fog-of-war regression, containerized replay diagnostics, long-running headless and rendered battles, CPU opponent scenario matrix and same-observation fairness checks, unit/terrain readability, coherent style and historical simulation/content review, clean-container release.
  - Dependencies: S20–S22.
  - [x] Run matched infantry trials for SW-010 and SW-047. Replay each seeded case, review both camera scales and check that the CPU evaluates terrain from its faction observation.
    - Compare an intact line with wounded, depleted and reforming lines on uneven ground. Check that actual gaps and shield coverage affect combat and that reforming takes space and time. [Shieldwall design](../docs/design/shieldwall.md#formation-under-pressure).
    - Compare uphill and downhill engagements and covered versus exposed archers. Use trees, buildings, fences and barricades to check that sight, shots and blocked routes follow their geometry. [Terrain design](../docs/design/terrain.md#tactical-ground-and-cover).
    - Evidence: Ridge and Fence covers the three line openings, physical reformation, a matched spear engagement in each direction on the same slope, arrow interception by the fence, and an AI reserve's observed firing opportunity. Three fixed-seed full battles replay exactly. [Ridge and Fence checkpoint](../docs/development/m4-ridge-fence-checkpoint.md).
    - Evidence: Flanking Trial compares two matched advances past open ground, a solid tree trunk and a building corner. It measures the wounded march, faction sight exposure, projectile contacts and the Hill CPU's responses to observed movement. [Flanking Trial checkpoint](../docs/development/m4-flanking-trial-checkpoint.md).
    - Evidence: Cover Route Trial compares the original and screened-route CPU policies with common objectives and visible, hidden and absent archers. Both fixed seeds use the west side under a visible threat and preserve the original east approach when the archers are hidden or absent. [Cover Route Trial checkpoint](../docs/development/m4-cover-route-checkpoint.md).
    - Evidence: Barricade Trial compares matched open and blocked approaches for the same player order and the ordinary Hill CPU. The solid timber barrier redirects both groups, preserves eye-level sight and intercepts low arrows. [Barricade Trial checkpoint](../docs/development/m4-barricade-trial-checkpoint.md).
    - Acoustic cover and mounted barriers remain tracked under L05 and S25.
  - Slow-tick profiles, exact battle results and the remaining tick budget are documented in the simulation evidence. [Sweep midpoints](../docs/development/m4-sandbox-preview.md#sweep-midpoint-cost) · [Sight and routing](../docs/development/m4-sandbox-preview.md#sight-snapshots-and-route-work) · [Morale updates](../docs/development/m4-sandbox-preview.md#morale-update-costs) · [Constant-height terrain](../docs/development/m4-sandbox-preview.md#constant-height-terrain) · [Contact and distance](../docs/development/m4-sandbox-preview.md#ground-contact-and-pressure-distances).
  - Process-level Mac memory measurements in Preview 8 cover four full battles, six restarts and browser-context teardown. All seven Workers retired. [Chrome private footprint runs](../docs/development/m4-sandbox-preview.md#chrome-private-footprint).
  - WebGPU shield batching has full-strength timing, matched views, forced device recovery and native picking, culling, shadow and fallback checks. [Production shield qualification](../docs/development/m4-sandbox-preview.md#webgpu-shield-batching).
  - WebGPU spear batching improves 1× overview and inspection in the paired rainy Gate test. Native picking, shadow toggles, fallback and real device recreation passed. [Spear qualification](../docs/development/m4-sandbox-preview.md#webgpu-spear-batching).
  - The Mac WebGPU browser qualifier completes all six full-strength fixtures with checked openings, outcomes and restarts. [Six-case browser report](../docs/development/benchmarks/m4-mac-six-case-browser.json).
  - The archive qualifier rebuilds a chosen commit in containers and passed five tests against the extracted Preview 7 bundle. [Archive rebuild](../docs/development/m4-sandbox-preview.md#rebuild-a-release-archive).
  - The first route-cutoff matrix met both tick targets for every fixture and reproduced all six replays. [Route cost timings](../docs/development/benchmarks/m4-route-cost-cutoff.json).
  - The formation edge cutoff lowered rainy Gate tick p99 thread CPU by about 27–28% in both interleaved comparisons. Rainy Gate and Ford reproduced the Preview 8 traces in both orders. The cache regression catches reuse of a partial edge cost. [Formation edge measurements](../docs/development/m4-sandbox-preview.md#formation-edge-cutoff).
  - Preview 9 passed hosted verification, native Mac testing and five tests against the extracted web archive. All eight native Ford and rainy Gate outcomes matched Preview 8, and Chrome retired 20 Workers. [Preview 9 release](https://github.com/liveweird/shieldwall/releases/tag/m4-sandbox-preview-9).
  - Preview 8 passed hosted checks and five tests against the extracted static archive. Mac native Chrome finished 24 full-strength battles across WebGPU and WebGL 2, matched all four final observations within each fixture, and retired all 60 Workers. All sampled 1× and 4× frame p95 values met the 33.3 ms target on that canvas. [Mac renderer comparison](../docs/development/m4-sandbox-preview.md#preview-8-mac-renderer-comparison).
  - Two sustained 4× rainy Gate repeats per renderer held approximately 4× simulation speed. Frame p95 measured 41.5–49.8 ms on WebGPU and 25.7–26.1 ms on WebGL 2. A separate 2488 × 1784 canvas run completed on both renderers with matching outcomes. [Sustained 4× measurements](../docs/development/benchmarks/m4-preview-8-mac-sustained-4x.json).
  - The Linux arm64 and emulated x86-64 Preview 8 builds matched all 87 static files. Command streams, retained AI decisions and outcomes matched in all six cases. Three full traces matched byte for byte. The other three had nine final-observation numeric differences of at most about 2.6 × 10⁻¹⁴. Each architecture replayed all six of its own traces exactly. [Architecture comparison](../docs/development/benchmarks/m4-preview-8-linux-platforms.json).
  - The six full-strength CPU matchups replayed exactly with 418 executed CPU orders. The matrix exposed unused CPU archery in all six scenarios and eight rejected movement orders in the Ford player opening. Use these cases to calibrate dense-formation shooting and route choices. [CPU matchup evidence](../docs/development/m4-sandbox-preview.md#full-strength-cpu-matchups).
  - The AI diagnosis identifies a friendly-lane veto after an earlier clear candidate lane in 303 bow group decisions and a stored-versus-current formation mismatch in all eight Ford rejections. Exercise the earlier clear lanes when tuning dense-formation fire. [AI diagnosis](../docs/development/benchmarks/m4-sandbox-ai-diagnostics.json).
  - New Timber Gate sandbox battles use a screened archery ruleset. Wide and deep openings in daylight and rain gave the Hill CPU 148–236 releases per case and zero friendly body hits in the four screened matches. All eight matches replayed exactly, including their legacy controls. [Dense-formation shooting](../docs/design/ai.md#dense-formation-shooting) · [Timber Gate qualification](../docs/development/m4-sandbox-preview.md#timber-gate-screened-archery).
  - Preview 11 passed hosted verification, all five extracted-archive tests and eight native Gate battles. Both renderers matched final observations within each fixture, and Chrome retired 20 Workers. The six archived Preview 10 traces replayed byte for byte. [Preview 11 release](https://github.com/liveweird/shieldwall/releases/tag/m4-sandbox-preview-11).
  - Cached archer target distances improved the paired daylight, rain and archer-heavy Timber Gate timings with exact replays. The rainy Gate CPU profile attributed formation route search to 45.9% of inclusive samples in its 36 slowest ticks. Use this workload to qualify the remaining tick tails. [Target selection qualification](../docs/development/m4-sandbox-preview.md#screened-archery-target-selection-cost).
  - Preview 12 passed hosted verification, all five extracted-archive checks and eight native Gate battles. The Mac observations and both Linux x86-64 Gate traces matched Preview 11. The route diagnostic then counted 1,651 AI formation route calls in rainy Gate and daylight Ford, with zero identical queries within a decision. Successful advances accounted for more than 99% of measured lattice expansions in both fixtures. [Preview 12 release](https://github.com/liveweird/shieldwall/releases/tag/m4-sandbox-preview-12).
  - Formation route probes counted more than one million evaluated AI member sweeps per fixture. Exact paired traces and timing comparisons cover queue pruning, heuristic reuse and temporary sweep reuse. Sweep reuse changed wall-clock p99 in opposite directions between the two run orders on each map at lower host load. The candidate stayed isolated. Shadow checks found limited savings in member order and route smoothing. [Route search evidence](../docs/development/m4-sandbox-preview.md#formation-route-search-work).
  - The six Preview 12 fixtures reproduced their published traces in a single-session timing matrix. All six missed the 10 ms p95 target under the recorded host load. The AI formation-route stack accounted for 44.0% of inclusive samples in the slowest profiled daylight Timber Gate ticks and 39.2% in daylight Ford. Terrain sweep inspection had the highest self sample count in both. [Preview 12 tick budgets](../docs/development/m4-sandbox-preview.md#preview-12-tick-budget-repeat).
  - An exact daylight geometry probe found that fewer than 1% of AI search sweeps stayed inside one terrain triangle with its conservative margin. Neighboring cells on one grid axis account for 26–33%. Use those crossing shapes for the next sweep kernel comparison. [Sweep geometry counts](../docs/development/benchmarks/m4-route-search-work.json).
  - Streaming breakpoint elevations during sweep costing reduced interleaved rainy Gate and Ford tick CPU p95 by about 6% and preserved exact traces. The CPU p95 and full-detail WebGPU frame budgets remain open. [Sweep point qualification](../docs/development/benchmarks/m4-streamed-sweep-points-qualification.json) · [Quiver trial](../docs/development/benchmarks/m4-webgpu-quiver-qualification.json).
  - Preview 16 packages Barricade Trial and streamed terrain sweeps. Hosted checks passed, the extracted bundle passed eight browser checks, and all eight Barricade Trial traces and six archived full-strength traces replayed byte for byte. [Preview 16 release](https://github.com/liveweird/shieldwall/releases/tag/m4-sandbox-preview-16).
  - Scalar terrain route costing improved tick CPU p95 in both paired repeats at rainy Gate and daylight Ford and preserved every trace. The detailed movement inspection uses the same sweep kernel. [Scalar sweep qualification](../docs/development/benchmarks/m4-scalar-sweep-cost-qualification.json).
  - Reusing exact routes from a faction's preceding AI decision reduced p95 in both paired Gate and Ford runs. The integrated matrix matched the six published traces and met the tick p95 target in four scenarios. Both Gate conditions remain above that target. [AI route reuse qualification](../docs/development/benchmarks/m4-ai-route-reuse-qualification.json).
  - Preview 17 packages the Barricade terrain polish and route-reuse changes. Hosted checks and eight extracted-archive tests passed. Native Chrome completed two rainy Gate battles per renderer, with identical terminal observations and ten retired Workers. [Preview 17 release](https://github.com/liveweird/shieldwall/releases/tag/m4-sandbox-preview-17).
  - The cloak visibility fix reduced Babylon submissions from about 2,517 to 1,394 per sampled 4× rainy Gate frame. Whole-battle Mac frame p95 reached 34.3 ms on WebGL 2 and 34.6 ms on WebGPU. The wardrobe regression covers low and high detail and an observed leadership change. [Cloak draw qualification](../docs/development/benchmarks/m4-cloak-visibility-qualification.json).
  - Preview 18 ships the cloak visibility fix. Hosted checks and ten extracted-archive browser checks passed. All 87 tested application files matched the native performance build. [Preview 18 release](https://github.com/liveweird/shieldwall/releases/tag/m4-sandbox-preview-18).
  - The downloaded Preview 18 archive repeated four full-strength rainy Gate battles on native Mac Chrome with matching terminal observations and ten retired Workers. The six headless traces matched byte for byte. Mac frame p95 remained above 33.3 ms and headless simulation thread CPU p95 remained above 10 ms in these repeats. [Native repeat](../docs/development/benchmarks/m4-preview-18-archive-mac-repeat.json) · [Headless repeat](../docs/development/benchmarks/m4-preview-18-tick-repeat.json).
  - The contact publication trial reduced average observation thread CPU by 13–16%. Reusing each observer's direction within the sight frame improved rainy Gate tick p95 in both standalone comparisons. The trials matched the published traces and sampled intermediate observations. [Observation and sight qualification](../docs/development/benchmarks/m4-contact-publication-qualification.json).
  - The combined build passed 572 container tests and matched all six archived full-strength traces. All six met simulation thread CPU p95 and p99 targets in the integrated Linux arm64 run. Three still exceeded 10 ms wall-clock tick p95. [Integrated matrix](../docs/development/benchmarks/m4-contact-publication-qualification.json).
  - Preview 19 passed hosted checks and 12 extracted-archive browser checks. Both archives and the checksum manifest were verified after download. Native Mac Chrome completed eight exact rainy Gate battles and retired 20 Workers. Lower-load frame p95 met the provisional target to the recorded precision, while the first pair exceeded it. [Preview 19 release](https://github.com/liveweird/shieldwall/releases/tag/m4-sandbox-preview-19) · [Native and platform evidence](../docs/development/benchmarks/m4-preview-19-native-qualification.json).
  - The native browser qualifier now records the selected shadow profile for every report and checks reset to full detail after a restart. Eight rainy Gate WebGPU battles matched across both modes and retired 20 Workers. The simpler option met the target in both repeats and the p95 comparison changed direction when the run order reversed. [Shadow profile qualification](../docs/development/benchmarks/m4-preview-19-shadow-profile.json).
  - The remaining five Preview 19 Mac fixtures completed 20 full-detail battles across both renderers with exact outcomes and 50 retired Workers. All 1× overview and close samples and seven of ten sustained 4× samples met the frame p95 target. Both dry Gate renderers and WebGPU daylight Meadow remained above it. [Mac fixture matrix](../docs/development/benchmarks/m4-preview-19-mac-fixtures.json).
  - The Preview 19 rainy Gate traces attribute roughly 3.0–3.2 CPU seconds in a 4.5-second overview window to page animation callbacks. The JavaScript profile identifies worker messages, active mesh evaluation and world matrix computation among the largest named costs. [Chromium CPU attribution](../docs/development/benchmarks/m4-preview-19-native-cpu-attribution.json).
  - The native qualifier exposes opt-in Chrome tracing and page CPU profiling for the ordinary 4× sample. Both write a report-side artifact and leave ordinary qualification available for frame timing. [Native profiling instructions](../docs/development/m4-sandbox-preview.md#repeat-the-scale-checks).
  - Faction sight now skips enemies beyond ambient range of every conscious observer in the faction. Moonlit Ford tick CPU p95 fell from 6.00–6.79 ms to about 4.00 ms in paired comparisons. Both factions' sampled observations and every compared trace matched. [Faction sight qualification](../docs/development/benchmarks/m4-faction-sight-range-qualification.json).
  - The browser Worker recovers from a failed ready response and releases the interrupted battle. The alternate observation transport stays isolated after mixed native 4× timings and slower 1× samples in all four comparisons. [Worker transport trial](../docs/development/benchmarks/m4-worker-transport-trial.json).
  - Preview 20 passed hosted Verify and Browser smoke, 12 extracted-archive browser checks and six exact Linux arm64 replays. Three emulated x86-64 fixtures reproduced their prior same-architecture traces. Moonlit Ford also matched across arm64 and x86-64. Native Mac Chrome completed 24 matches on both renderers with exact terminal observations and 60 retired Workers. Eleven of 12 sustained 4× samples met the frame p95 target. Eight further 2× device-scale matches passed at rainy and dry Timber Gate. [Preview 20 release](https://github.com/liveweird/shieldwall/releases/tag/m4-sandbox-preview-20) · [Qualification results](../docs/development/benchmarks/m4-preview-20-qualification.json).
  - The native Preview 12 rainy Gate repeat matched all four published normalized terminal observations and retired ten Workers. Both renderers sustained close to 4× across a whole battle. Frame p95 reached 41.8 ms on WebGL 2 and 58.4 ms on WebGPU in this repeat, leaving the 33.3 ms frame budget open. [Native repeat](../docs/development/m4-sandbox-preview.md#preview-12-sustained-rainy-gate-repeat).
  - Preview 13 ships Ridge and Fence. Hosted Verify and Browser smoke passed, and the extracted archive passed seven browser checks. Four drill replays matched byte for byte, including the winning crest opening. The six archived Preview 12 traces still replay exactly. [Preview 13 release](https://github.com/liveweird/shieldwall/releases/tag/m4-sandbox-preview-13).
  - New Reedwater Ford sandbox battles use a versioned destination preflight for CPU advance and reconnaissance orders. In the measured daylight match it replaced the first invalid advance with an executed formation order and reduced rejected CPU orders from eight to zero. The six published legacy traces still replay byte for byte. [Ford qualification](../docs/development/m4-sandbox-preview.md#ford-destination-preflight).
  - Preview 10 passed hosted verification, all five extracted-archive tests and eight native full-strength Ford battles. Its revised Ford traces matched between Linux arm64 and emulated x86-64, and all 20 Workers retired in the Mac runs. [Preview 10 release](https://github.com/liveweird/shieldwall/releases/tag/m4-sandbox-preview-10).
  - Foggy Meadow's traced wound difference begins in `Math.cos` during launch dispersion with identical inputs. The instrumented battle reproduced each architecture's exact reference. [Platform diagnosis](../docs/development/benchmarks/m4-preview-8-fog-arrow-platform.json).
  - Evidence: the [sandbox preview](../docs/development/m4-sandbox-preview.md) includes the full-strength setup, dense close-inspection regression, paired perception and routing benchmarks, complete Mac Chrome Meadow and rainy Timber Gate runs on WebGL 2 and WebGPU, paired directional shadow-fit timings with fixed-tick pixel checks and context recovery, paired low-detail draw measurements, and Mac Worker heap and retirement checks through twenty restarts. [WebGPU attribution](../docs/development/m4-sandbox-preview.md#webgpu-cpu-and-worker-attribution) records thread traces, controlled playback and the measured renderer and Worker prototypes. The [repeated-battle soaks](../docs/development/m4-sandbox-preview.md#repeated-full-battles) cover 20 completed battles, matching final faction observations within each fixture, and 26 retired Workers. Windows qualification is deferred to L11.
  - The Preview 20 Timber Gate repeat completed 12 exact-outcome Mac matches and retired 24 Workers. The eight full-match repeats held 3.963×–3.999×. Six exceeded the 33.3 ms frame p95 target during a batch with substantial host contention. [Measurements](../docs/development/benchmarks/m4-preview-20-mac-gate-repeatability.json).
  - [x] Confirm full-strength Mac frame pacing in repeated dry and rainy Timber Gate battles. The lighter-load run met the 33.3 ms frame p95 budget in all eight 1× windows and all eight sustained 4× repeats, with exact terminal observations for all 12 matches and 24 retired Workers. The six-fixture tick CPU budget and replay evidence are already recorded for Preview 20. [Reference repeat](../docs/development/benchmarks/m4-preview-20-mac-gate-reference-repeat.json).
  - The exact `m4-sandbox` release source `686b96b` passed hosted Verify and Browser smoke, 13 extracted-archive browser checks and six byte-exact full-strength replays against Preview 20. Both release archives passed checksum verification after download. [Published release](https://github.com/liveweird/shieldwall/releases/tag/m4-sandbox).

- [x] **M4 gate — First sandbox release**
  - Three arenas, initial Norse-inspired roster, custom scenarios, single-player AI, full tactical loop, active pause and adjustable battle speed. Verify stable release artifact, documentation, resolved high-priority defects and accepted macOS browser quality evidence.
  - Published `m4-sandbox` on 2026-12-27. The owner accepted the initial audio mix and the reference Mac check met the full-strength frame budget. [Release notes and verification](../docs/development/m4-sandbox-preview.md).

## M5 — Animals and transport

Plan this milestone after the infantry sandbox has established movement, combat and spatial contracts. Validate the historical period-specific roles and performance requirements during design.

- [x] **S24 — Animal profiles and independent behavior**
  - Scope: validated species profiles, horse/dog body, movement, condition, perception, fear and neutral command eligibility. Training and handler-specific eligibility are tracked in S27.
  - Acceptance: animals have stable individual identity and species-aware physical capabilities. Free horses and dogs move, perceive, become injured and react to hazards with independent condition.
  - Verify: profile validation, species movement/collision and terrain checks, injury and fear transitions, fog-of-war and time invariance.
  - Dependencies: M4. Core identity and command contracts originate in S06–S07.
  - The [free animals design](../docs/design/animals.md) records provisional horse and dog size and gait references, four acceptance fixtures, separate neutral occupancy, replay coverage for hidden animal state, and the first model requirements.
  - The yard and fire drills passed container verification, exact replay and the reference Mac browser checks. [Implementation and evidence](../docs/development/m5-free-animals-checkpoint.md).

- [x] **S25 — Horses, mounting and mounted combat**
  - Scope: mount/dismount contracts, association state, mounted locomotion, charge/weapon contact, rider/horse rendering.
  - Acceptance: only eligible individuals establish an exclusive mount relationship, horse and rider have separate condition and hit geometry, mounted motion accounts for load and gait; casualty or panic resolves attachment and command ownership consistently.
  - Verify: generated mount/dismount and regroup sequences, charge/contact, terrain and obstacle trials, rider or horse loss, animation and replay.
  - Compare a running mount on an open approach with the same approach blocked by a solid barricade. Check that planning can choose a feasible detour and that continuous collision stops a mount that reaches an impassable barrier at speed. Exercise stopping room, approach angle and the horse's condition.
  - Dependencies: S24.
  - Verified timed claims and regrouping, loaded movement and both casualties, separate hit geometry, fog projection, mounted browser controls and exact replays of the matched approaches. [Implementation and evidence](../docs/development/m5-mounted-checkpoint.md).

- [x] **S26 — Horse-drawn carts and carriages**
  - Scope: physical vehicle and load data, harness attachment, coupled steering and vehicle/cargo condition.
  - Acceptance: attached horses pull, turn and stop the vehicle according to traction, terrain, load and stamina. Attachment states exclude conflicting commands, loss/injury of horse or destruction of vehicle reconciles control, cargo, collision and pathing.
  - Verify: valid/invalid harness transitions, loaded and unloaded route trials, slope and width, attachment loss and collision/visibility update, equal-tick outcomes at varying speeds.
  - Dependencies: S25.
  - Verified the one-horse cart and carriage in matched load, grade, gate and fire trials. Container verification passed 639 tests, the browser suite passed all 52 cases, and seven draft plus four archived animal and mounted traces replayed byte-for-byte. [Implementation and evidence](../docs/development/m5-draft-transport-checkpoint.md).

- [x] **S27 — War dog commands and combat**
  - Scope: handler association, follow/hold/release/recall orders, attack profiles, species behavior and rendering.
  - Acceptance: handlers command trained dogs within the agreed rules. Dogs detect, pursue and attack observable threats and respond to fear, injury, stamina or handler loss. Attack contacts use authoritative gameplay geometry and injury resolution.
  - Verify: command legality, detection/targeting, attack and recall, injury and rout, handler-loss scenario, no hidden target leak and animation review.
  - Dependencies: S24; can proceed independently of S25–S26 once shared contracts are stable.
  - The open and screened trials exercise one dog per handler. Release uses the dog's own sight, and Recall interrupts a committed bite. [Implementation and evidence](../docs/development/m5-war-dogs-checkpoint.md).

- [x] **M5 gate — Combined skirmishes**
  - Qualify mounted and dismounted warriors, horses drawing carts/carriages and dog-supported units in representative scenarios. Review historical role evidence, handling usability, mixed-population performance (humans, animals and vehicles), close and overview visual readability, and regression tests.
  - Add a combined ruleset that enables all three associations and preserves earlier observation and replay contracts. Verify competing claims, association changes and both factions' filtered state in the same battle.
  - Run the playable mixed-force scenario through the Worker and qualify complete seeded battles at 24, 80 and 200 actors. Record tick, observation and frame costs, replay results and the historical basis for each role.
  - The combined arena is playable and all three scales replay exactly. Simpler distant shadows improve 200-actor frame pacing. The initial runs left the tick p95 and sustained frame budgets open. [Qualification checkpoint](../docs/development/m5-combined-skirmish-checkpoint.md).
  - The `ca7c1d5` follow-up reduced thread CPU spent on AI decision ticks and matched 16 published or archived traces byte for byte. Under lighter load, both headless builds passed the simulation budget and all native repeats met the 1× frame budget. Each renderer had a 4× pass and a miss, leaving repeatable 4× pacing open. [200-actor performance follow-up](../docs/development/m5-combined-skirmish-checkpoint.md#200-actor-performance-follow-up).
  - [x] Qualify 200-actor 4× frame pacing on the reference Mac. The published `fb7fbeb` preview met the 33.3 ms frame p95 budget in both run orders on WebGPU and WebGL 2. The warrior transform trial yielded no repeatable gain and was dropped. [4× reference qualification](../docs/development/m5-combined-skirmish-checkpoint.md#200-actor-4-reference-qualification).
  - Gate closed on the reference Mac evidence. The 200-actor headless repeat met the tick budgets, and the 24-, 80- and 200-actor traces matched their archives byte for byte. [Qualified preview and evidence](https://github.com/liveweird/shieldwall/releases/tag/m5-combined-skirmish-frame-pacing).

## Later milestones

- [x] **L01 — Advanced water traversal: mounted crossings**
  - Scope: species- and load-dependent depth limits, currents and footing, mounted route eligibility, mixed-group navigation and crossing previews.
  - Acceptance: infantry detours from depths beyond its wading capability; appropriate mounted warriors can cross where the mount's load, condition, depth and other physical constraints allow. Deep water remains inaccessible to unsupported movement types. Mixed groups receive an explicit blocked route or can deliberately split.
  - Verify: boundary depths, shallow wading fatigue, mounted vs on-foot eligibility, mixed-group routing, current/footing impact and equal-tick outcomes across speeds.
  - Dependencies: S18, S24, S25; draft vehicle eligibility may be extended with S26.
  - [x] Publish the depth-based drill. Infantry detours west, a qualifying horse crosses the deeper shelf, and the player must split a mixed group to send it across. The release evidence includes 666 passing tests, four focused browser checks and seven exact replay comparisons. [Drill and evidence](https://github.com/liveweird/shieldwall/releases/tag/l01-mounted-ford).
  - [x] Verify shared current and footing rules, continuous footprint and stationary eligibility, directional costs, and stationary or retreat behavior after a mounted capability change.
  - [x] Play the matched current variants through the Worker. The mounted pair crosses the shelf in moderate flow and detours in strong flow. Preview, executed moves and the already-mounted CPU planning fixture use the same eligibility.
  - [x] Qualify equal-tick outcomes across speeds, exact new and archived replays, the browser and reference Mac playthroughs, and matched 200-warrior marches. [Qualification checkpoint](../docs/development/l01-mounted-ford-checkpoint.md).
- [ ] **L02 — Water transport: boats and ferries**
  - Scope: vessel profiles, shoreline access, water movement/collision, boarding and passenger/cargo associations, capacity, transport orders.
  - Acceptance: eligible units board at supported shore locations within capacity, cross deep water via suitable vessel, and disembark onto traversable terrain. No duplicated passengers, cargo or conflicting movement authority.
  - Verify: capacity and occupancy invariants, boarding and disembark limits, vessel route and collision, unavailable transport, damage/loss behavior and fog/time invariance.
  - Dependencies: advanced water traversal and association/transport contracts from M5.
  - The proposed first drill uses one ferry to shuttle one infantry group between two authored landings. Prove exclusive movement authority, capacity and blocked-landing behavior before broadening the vessel and cargo profiles.
  - [x] Scope the first playable ferry drill, including capacity reservations, a fixed-tick round trip, and the behavior of an occupied landing. [Ferry design proposal](../docs/design/water-transport.md).
  - [x] Define the versioned vessel, landing, manifest and transfer contracts. Invalid fixtures are rejected and older archives replay exactly. [Ferry protocol](../docs/architecture/battle-protocol.md#ferry-shuttle).
  - [x] Qualify the authoritative round trip and occupied-landing recovery. Capacity, passenger identity and equal-tick Worker outcomes passed, including browser playthroughs and exact archive comparisons. [Passenger ferry checkpoint](../docs/development/l02-ferry-checkpoint.md).
  - [x] Shuttle one identified crate between the landings. Verified exclusive cargo location, deck occupancy, shared capacity, cancellation and occupied-slot recovery. [Ferry cargo checkpoint](../docs/development/l02-ferry-cargo-checkpoint.md).
  - [x] Qualify the loaded Reed Shoal detour. The direct crossing fails clearance, the marked channel clears both ways, and an occupied turn resumes without detaching passengers or cargo. [Reed Shoal checkpoint](../docs/development/l02-ferry-route-checkpoint.md).
  - [x] Qualify dockside damage and evacuation. The moored wreck cancels its pending operations, retains cargo and waits for room to evacuate the whole crew. [Quay Fire checkpoint](../docs/development/l02-ferry-fire-checkpoint.md).
  - [x] Propose the rules for a disabled hull, whole-group rescue and its interaction with future skirmishes. [Underway rescue proposal](../docs/design/ferry-underway-loss.md).
  - [x] Review the underway rescue proposal and scope the intact, disabled and occupied-landing drills.
  - [x] Qualify the matched underway rescue drills before introducing contested crossings. The shipped transport traces and all three rescue variants replay exactly. The occupied landing passed on the reference Mac with WebGL 2 and WebGPU. [Midchannel Rescue checkpoint](../docs/development/l02-ferry-rescue-checkpoint.md).
  - [x] Scope the contested crossing with provisional stranded crew actions, observation-driven CPU rescue and skirmish outcome rules. [Contested crossing](../docs/design/ferry-contested-crossing.md).
  - [x] Implement the opt-in contested crossing with shore combat, player and CPU rescue, and attachment-aware steady force counts. [Ferry protocol](../docs/architecture/battle-protocol.md#ferry-shuttle).
  - [x] Qualify the matched intact, rescued, blocked and unavailable cases. Terminal ordering, observation boundaries, exact new and archived replays and the player run through the Worker passed. [Contested Crossing checkpoint](../docs/development/l02-contested-crossing-checkpoint.md).
- [ ] **L03 — Additional animal species**
  - Scope: camels, elephants and other species appropriate to the culture, period and region.
  - Acceptance: validated profiles and historically supported roles with species-specific size, locomotion, load, fear, condition and command behavior.
  - Verify: profile, collision, movement, role and mixed-entity combat scenarios.
  - Dependencies: M5.
  - [x] Qualify the neutral Dromedary Yard with matched clearance, walk and pace, condition and observation. [Dromedary Yard checkpoint](../docs/development/l03-dromedary-checkpoint.md).
  - [x] Scope one historically grounded working role and define its load and handling rules. [Nile water delivery design](../docs/design/dromedary.md#nile-water-delivery).
  - [x] Define the versioned pack and lead contract and qualify the scripted delivery drill. The checks cover matched empty and loaded movement, blocked and interrupted transfers, sight and exact replays. [Battle protocol](../docs/architecture/battle-protocol.md#pack-dromedary-delivery), [Nile Water Delivery checkpoint](../docs/development/l03-water-delivery-checkpoint.md).
  - [ ] Scope further working roles and any command or combat behavior as regional evidence and qualified mechanics permit.
- [ ] **L04 — Additional cultures, arenas and tactical doctrines**
  - Scope: Slavs, Byzantines, Moors, Arabs, Franks and Normans, sequenced by region and period. Expand historical units, weapons, armor, titles, maps, tactics and plausible commander behavior.
  - Acceptance: content and tactics have period-specific evidence and appropriate capabilities, are distinguishable in the interface and follow common engine rules.
  - Verify: ruleset/content validation, faction-specific assets/scenarios and matched AI doctrine comparisons.
  - Dependencies: M4; dependent animal content uses M5/L03 as appropriate.
  - [x] Qualify the 12v12 Frankish Estate skirmish with original regional art, a retinue leader and infantry kit, two approaches, and the shared observation-bound CPU. [Frankish Estate checkpoint](../docs/development/l04-frankish-estate-checkpoint.md).
  - [ ] Define evidence-supported doctrine and additional cultural rosters, including ranged and mounted roles, as source material and related mechanics permit.
  - [x] Qualify Frankish Estate Archers with Carolingian foot archers, three matched bow-support comparisons, exact replays and a browser playthrough. [Frankish Estate Archers checkpoint](../docs/development/l04-frankish-archers-checkpoint.md).
- [ ] **L05 — Optional sensing overlays and acoustic perception**
  - Scope: directional sight and hearing coverage for selected friendly warriors/groups, acoustic propagation and uncertain heard contacts, togglable tactical overlay UI.
  - Acceptance: visualize terrain/obstacle-, orientation- and weather-dependent sight and estimated hearing for a chosen sound class. Distinct unit/group overlays remain useful at different zoom levels and obey fog of war. Heard contacts expose only simulated detection information.
  - Verify: facing and rear/peripheral response, matched open, ridge, tree, building and fence paths for the sight and sound rules, sound strength and environmental masking, group coverage, active pause and camera sweeps, hidden-enemy/unknown-obstacle leak regressions.
  - Dependencies: S17–S19 and stable camera/observation contracts.
  - [x] Qualify the observation-derived sight estimate for an owned warrior or group, including active pause, bounded rendering effort and hidden-world independence. [Estimated sight checkpoint](../docs/development/l05-estimated-sight-checkpoint.md).
  - [x] Qualify the quiet and rain Listening Yard drill with movement-derived footstep reports, hidden-source privacy and deterministic expiry. [Listening Yard checkpoint](../docs/development/l05-listening-yard-checkpoint.md).
  - [x] Qualify observation-derived reference-footstep coverage for selected warriors and groups, using the authoritative weather and obstruction rules. [Reference-footstep checkpoint](../docs/development/l05-reference-footsteps-checkpoint.md).
  - [ ] Extend acoustic behavior, additional sound classes and CPU responses.
- [x] **L06 — Optional commander character and delayed orders**
  - Scope: commander position, voice-based order range, localized orders, messengers, delivery and recipient lifecycle.
  - Acceptance: commander can give direct orders within effective voice conditions or send a messenger to a distant group. Messengers require actual travel and may be intercepted or killed, causing a failed delivery. Explicit pending/delivered/failed states and group-regroup policy. CPU opponent uses the same constraints if enabled.
  - Verify: audible/intelligible range, terrain/weather effects, delayed delivery and cancellation, messenger interception/death, leader loss, stale recipients, pause and speed invariance.
  - Dependencies: S06–S10, S14, S17–S19 and L05 acoustic rules.
  - [x] Qualify direct voiced orders with fixed-tick speech, clear/rain/screen comparisons, cancellation and ownership. [Voice Yard checkpoint](../docs/development/l06-voice-yard-checkpoint.md).
  - [x] Qualify messenger handoff, physical travel, receipt, and ordinary melee interception in the same ruleset as voiced orders. [Messenger Gate checkpoint](../docs/development/l06-messenger-gate-checkpoint.md).
  - [x] Qualify moving-recipient pursuit under a separate ruleset, including the preserved previous order, fixed deadline, route recovery and exact replay. [Messenger Pursuit checkpoint](../docs/development/l06-messenger-pursuit-checkpoint.md).
  - [x] Qualify automatic return, recall and reassignment through a fresh physical handoff. [Messenger Return checkpoint](../docs/development/l06-messenger-return-checkpoint.md).
  - [x] Deliver split and merge orders through the delayed command channel, preserving revision checks and atomic execution. [Messenger Regroup checkpoint](../docs/development/l06-messenger-regroup-checkpoint.md).
  - [x] Qualify commander succession and the treatment of pending speech, unhanded packets and orders already with the runner. [Messenger Succession checkpoint](../docs/development/l06-messenger-succession-checkpoint.md).
  - [x] Exercise CPU planning through the same voice, courier, return and succession rules. [CPU Messenger checkpoint](../docs/development/l06-cpu-messenger-checkpoint.md).
- [ ] **L07 — Campaign**
  - Scope: persistent strategic progression and linked skirmishes, with design and historical setting to be specified after the sandbox.
  - Acceptance: agreed campaign scenario sequence uses the qualified battle simulation and preserves the relevant outcomes between battles.
  - Verify: versioned campaign state, scenario transitions, battle outcome integration, save compatibility and end-to-end progression.
  - Dependencies: M4 and any culture or communication features selected for the campaign.
  - [x] Qualify the two-battle Reed March with outcome-dependent chapter selection and durable checkpoint saves. [Reed March checkpoint](../docs/development/l07-reed-march-checkpoint.md).
  - [ ] Design broader campaign progression, roster continuity and additional authored campaigns.

- [x] **L08 — General terrain bottlenecks and dense interleaving**
  - Status: terrain-only and changing passages, dense infantry traffic and the paired mounted crossing are qualified. The mounted slice uses two singleton groups with clear waiting space.
  - Scope: discover natural bottlenecks from capability-specific traversability, coordinate higher-throughput lane sharing, and recover physically interwoven formations that need sequential member reshuffling.
  - Verify: opposing multi-group ford and ridge passages, tight corners, independent formation preferences, changing hazards, release fairness and 200-warrior stress.
  - Dependencies: S18a, S19b and supported locomotion profiles.
  - [x] Qualify terrain-only infantry bottleneck discovery with matched narrow and wide ford exchanges and existing reservations. [Shallow Crossing checkpoint](../docs/development/l08-shallow-crossing-checkpoint.md).
  - [x] Qualify a continuous one-person ford with broader bank approaches and compare infantry, horse and dromedary clearance. [Single lane checkpoint](../docs/development/l08-single-lane-checkpoint.md).
  - [x] Discover a shifting terrain neck, compare profile clearance, and qualify physical tail release and two-group convoy admission. [Shifting Crossing](../docs/development/l08-shifting-crossing-checkpoint.md) · [Shifting Traffic](../docs/development/l08-shifting-traffic-checkpoint.md) · [Shifting Convoy](../docs/development/l08-shifting-convoy-checkpoint.md).
  - [x] Qualify two aligned interacting natural necks and a 200-warrior workload with a clear landing. [Natural gate qualification](../docs/development/l08-natural-gate-qualification.md).
  - [x] Recover a stalled formation into the occupied landing's original slots, qualify a reservation during changing rain footing, and compare healthy and injured mounted traversal. [Landing recovery checkpoint](../docs/development/l08-landing-recovery-checkpoint.md).
  - [x] Qualify routes returning to the same bank through a second neck, in both orders of arrival. [Return Crossing checkpoint](../docs/development/l08-return-crossing-checkpoint.md).
  - [x] Qualify a physical change that opens a passage as another neck remains occupied. [Timber Ford checkpoint](../docs/development/l08-timber-ford-checkpoint.md).
  - [x] Qualify mounted reservations, both arrival orders, an occupied Hold and replacement, and matched clearance limits. [Mounted Passage checkpoint](../docs/development/l08-mounted-passage-checkpoint.md).

- [x] **L09 — Snow and winter footing**
  - Scope: snow accumulation, winter surface cover, reduced traction, snowfall visibility and the weather presentation for cold conditions.
  - Verify: dry and snow-covered traversals, sight and accuracy in snowfall, presentation at both camera scales and equal-tick time controls.
  - Dependencies: S19, S20 and terrain traversal profiles.
  - Evidence: matched marches, distant contact memory, first-arrow dispersion, and fixed-tick winter presentation. [Winter Meadow checkpoint](../docs/development/l09-winter-meadow-checkpoint.md).

- [x] **L10 — Walkable 3D structures and overlapping surfaces**
  - Scope: enterable towers and strongholds, stair and ramp connections, elevated walkways and platforms sharing a horizontal position with walkable ground below them.
  - Acceptance: movement and orders identify the intended surface. Warriors use supported connections, retain the correct elevation, and wait or adapt formations in narrow passages. Floors, walls and openings affect sight and projectile trajectories. Targeting, picking and camera inspection resolve the same surfaces.
  - Verify: a tower with a ground entrance, a climb and a fighting platform, plus an overlapping walkway and ground route. Check route selection, contact across elevations, projectile and sight obstruction, browser selection and deterministic replay.
  - Dependencies: S18, S19b and the S22a cliff approach.
  - [x] Qualify a singleton movement drill with a supported stair, shared horizontal destinations on both levels, and a floor that physically blocks sight. [Raised Deck checkpoint](../docs/development/l10-raised-deck-checkpoint.md).
  - [x] Qualify formations moving and holding on ground, deck and shared stairs. [Raised Deck formations](../docs/development/l10-raised-deck-groups-checkpoint.md).
  - [x] Verify melee and arrow contacts around the slab and stairs, and qualify a watchtower with a ground entrance and a fighting deck. [Raised Deck combat](../docs/development/l10-raised-deck-combat-checkpoint.md) · [Watchtower](../docs/development/l10-watchtower-checkpoint.md).
  - [x] Exercise company combat and casualty recovery on connected levels with support-aware morale. [Watchtower companies](../docs/development/l10-watchtower-companies-checkpoint.md).
  - [x] Qualify ramp connections with continuous sloped support, clearance and shared occlusion. [Raised Deck ramp checkpoint](../docs/development/l10-raised-deck-ramp-checkpoint.md).

- [ ] **L11 — Windows browser qualification (deferred)**
  - Scope: Windows-specific playtesting, compatibility work and native GPU qualification. Resume when the owner reopens Windows work.
  - Verify: run the reference skirmishes in the Windows browser on WebGPU and WebGL 2. Compare frame pacing, sustained 4× timing, outcomes and Worker retirement with the macOS evidence. [Saved qualification procedure](../docs/development/m4-sandbox-preview.md#windows-gpu-qualification).

- [ ] **L12 — Further combat audio polish**
  - Scope: refine the shield, impact and bow sounds, and tune the balance across camera distances and battle speeds after more playtesting.
  - Verify: compare close duel, archery and mixed-fight excerpts at normal speed and 4×. Confirm the cues remain distinguishable and the overview remains audible. Preserve faction observation limits and repeat pause, mute and restart checks.
  - [x] Record the approved mix across both camera scales and battle rates, with stereo captures and counts for each cue. [Combat audio baseline](../docs/development/l12-foley-baseline.md).

- [x] **L13 — Follow-on infantry combat proposals**
  - Scope: retain and prioritize the candidate equipment, combat, terrain, formation and command refinements in the [combat specification review](../docs/design/combat-spec-review.md#candidate-register). That register is self-contained and records calibration questions, deferrals and explicit exclusions.
  - The first slice qualified weapon-specific reach and clearance. L13a–L13j record the matched playable trials and their verification. Armor layer coverage and other candidates remain in the design register.
  - Verify matched trials at equal ticks and across time rates, preserve replay and faction-observation rules, and check the new behavior at 100 versus 100 before broad rollout.
  - [x] Qualify the initial staged sword and axe clearance model in the matched 12-versus-12 layouts and measure 100 paired encounters. [Clearance Trial checkpoint](../docs/development/l13-clearance-trial-checkpoint.md).

- [x] **L13a — Local movement in formation melee**
  - Give warriors room for short local adjustments after contact. Allow individual exchanges, several warriors contesting the same space, uneven fronts and gaps while cohesive sections hold. Test local withdrawal and whether a tired or wounded warrior can be relieved when there is time and room.
  - Let the player choose **Preserve formation** or **Engage at will** for directly controlled on-foot melee groups. Preserve keeps the ranks in their current positions. At will lets individuals approach nearby perceived opponents during **Engage nearby**. Hold, movement orders and morale retain priority. The policy is independent of attack initiative and formation shape.
  - Verify a matched open battle and a constrained frontage. Check that real spacing, collision, shield coverage, casualties and command intent govern local movement and reformation. [Formation contact design](../docs/design/shieldwall.md#local-fighting-after-contact).
  - Evidence: playable local steps, open and blocked rank relief, order interruption and 200-warrior simulation comparison. [Formation Contact checkpoint](../docs/development/l13a-formation-contact-checkpoint.md).
  - Combat preference follow-up: verified the mode through the Frankish Estate Worker, a reserve spearman sidestepping a friendly obstruction and landing a strike, and replay and command-priority checks. [Formation Contact checkpoint](../docs/development/l13a-formation-contact-checkpoint.md#player-controlled-combat-formation).

- [x] **L13b — Engagement stances and automatic self-defense**
  - Add three proposed group stances that govern individual attack initiation. **Attack on sight** can initiate against a threat the warrior detects. **Attack when engaged** reacts to a perceived immediate attack or direct threat, including before the first hit. **Remain passive** suppresses attack initiation and retaliation. A held shield still intercepts contact through its physical coverage.
  - Keep engagement stance independent of formation stance and movement orders. A Hold order keeps the group in place even in Attack on sight. Withdrawal remains authoritative. An explicit attack order can override the stance for that order. Consider Attack when engaged as the provisional default. Calibrate response and pursuit limits in playtests.
  - Verify matched approaches under all three stances, including an unseen attacker, idle defense, Hold, withdrawal, an explicit attack order, a depleted archer, and shaken or routing warriors. Check that target detection, suitable equipment, reach, space and morale still govern each reaction.
  - Evidence: playable stance comparison, a response before the first hit, a passive shield interception, independent stance and withdrawal orders, and legacy observation compatibility. [Engagement Stances checkpoint](../docs/development/l13b-engagement-stance-checkpoint.md).

- [x] **L13c — Flank and rear protection**
  - Extend the existing facing and shield geometry with local reactions to perceived threats from the side or rear. Evaluate nearby allies covering different directions. Turning can expose the original frontage, and a stowed shield retains only its physical coverage.
  - Verify matched front, side and rear contacts against a lone warrior and a line. Include an unseen approach and a case where an ally observes the threat. Depend on L13b for the local reaction and order rules.
  - Evidence: playable frontal, flank, unseen rear and locally warned rear comparisons, with complementary guard directions and physical shield facing. [Guard Trial checkpoint](../docs/development/l13c-local-guard-checkpoint.md).

- [x] **L13d — Active shield defense and weapon parries**
  - Test a wider shield-side interception against a narrower, timed weapon parry. Use actual equipment contact, reach, orientation, readiness and clear space to resolve both actions. Calibrate their relative effectiveness in a matched duel.
  - Verify early and late reactions, both attack sides, impaired arms and crowded spacing. Tie the visible defense to the same contact and timing used in simulation.
  - Evidence: playable shield-side and weapon-side trials with timed physical interception, arm impairment during setup, crowding and bearing-aware poses. [Active Defense checkpoint](../docs/development/l13d-active-defense-checkpoint.md).

- [x] **L13e — Evasive footwork under load**
  - Evaluate short steps, turns and leans that physically move the body clear of a strike. Calibrate available movement and recovery against room, footing, armor and carried load, fatigue, and leg wounds. Retain the ability of a well-conditioned armored warrior to move when space permits.
  - Verify matched light and loaded trials on level, poor and obstructed footing. Check collision, exertion and whether the body actually clears the attack path.
  - Evidence: playable light, armored, mud, obstructed and stationary comparisons. The same committed strike can miss after a legal step or hit when footing or clearance limits it. [Evasion Trial checkpoint](../docs/development/l13e-evasive-footwork-checkpoint.md).

- [x] **L13f — Infantry charges**
  - Add a scoped on-foot charge trial with acceleration, commitment, stamina cost and recovery. Evaluate speed at contact, effective mass and warrior strength or readiness separately. Preserve the effects of terrain, formation spacing, shields and a prepared defender.
  - Verify matched walk-in, rested charge, fatigued charge, and interrupted or blocked approach. A wound still requires valid weapon contact. Calibrate any stagger separately.
  - Evidence: playable walk, charge, fatigue, mud, shield, obstruction and interrupted comparisons with contact-derived severity. [Infantry Charge checkpoint](../docs/development/l13f-infantry-charge-checkpoint.md).

- [x] **L13g — Mounted charge impact calibration**
  - Extend S25's existing speed-and-alignment bonus trial to assess effective mass and rider handling or strength at contact. Preserve the load-related trade-offs in acceleration, stopping room and horse stamina. Keep a qualified S25 run as the comparison.
  - Verify matched speed and load variants on clear and blocked approaches, with shield interception and separate rider and horse condition.
  - Evidence: playable mounted load and control comparisons, matched-speed braking, early contact, barrier and shield interception, and exact S25 comparisons. [Mounted Charge checkpoint](../docs/development/l13g-mounted-charge-checkpoint.md).

- [x] **L13h — Weapon loss and disarming**
  - Scope weapon loss from a failed grip, injury or disarm, plus the same drop transition for a deliberate release. Track the weapon as a single persistent object at its drop location and update the warrior's available equipment.
  - Verify possession before and after the drop, timing, repeat commands and constrained placement. Check fallback to a carried weapon where one exists. Keep field pickup in L13i.
  - Evidence: playable grip failure and deliberate release, spare draw, ground placement and equipment mass. [Weapon Loss checkpoint](../docs/development/l13h-weapon-loss-checkpoint.md).

- [x] **L13i — Recover dropped weapons**
  - Let an eligible warrior reach and equip an accessible, compatible weapon left by a friendly or opposing warrior. Preserve its identity, condition and load. Include the time to pick it up and resolve competing claims.
  - Verify a successful pickup, an interruption, an inaccessible weapon and two warriors trying to claim the same object. Depends on L13h.
  - Evidence: playable recovery, friendly and opposing weapons, contested claims, blocked hand reach, movement interruption and exact replay. [Weapon Recovery checkpoint](../docs/development/l13i-weapon-pickup-checkpoint.md).

- [x] **L13j — Dagger or knife sidearms**
  - Scope a period- and roster-appropriate dagger or knife as an alternative carried sidearm. Give it its own close-range reach, timing and appearance. Preserve the existing sword-and-shield fallback for standard bowmen.
  - Verify a bowman finishing the last shot and switching to the authored sidearm, then following the current melee order rules. Check short reach and visible equipment at both camera distances.
  - Evidence: matched Last Arrow drills, exact release and switch ticks, weapon reach and contact, and the skinned knife at both detail levels. [Last Arrow checkpoint](../docs/development/l13j-last-arrow-checkpoint.md).

- [x] **L14 — Rugged terrain skirmishes**
  - Scope: battlefields with cliffs, ravines, hills, dense forests, high banks, gorges and dry valleys that support ambushes and outnumbered defenses. Start with one playable wooded gorge with a dry floor and a longer ridge approach. Use the existing heightfield and explicit solid obstacles.
  - Acceptance: at tactical zoom the routes, steep barriers and playable ground are readable. The two approaches differ in travel, formation width and exposure. The player and CPU use faction observations. Woodland cover and solid trunks remain distinct, and routes, sight and projectiles agree with visible geometry.
  - Verify: compare both approaches with matched forces and seeds, then play an outnumbered defense. Check route legality, compression and reformation, sight at the crest and through woodland, projectile interception, camera clearance, exact replays and a dense-map simulation and browser workload before scaling up.
  - Sequence: the arena builds on S18, S22a, and the implemented S22b roster. The owner’s visual review remains open in S22b. Keep L13a formation combat available for a follow-on playtest. [Terrain design](../docs/design/terrain.md#rugged-terrain-skirmishes).
  - Evidence: playable floor and ridge routes, an outnumbered defense, faction-limited CPU decisions and exact replays. The 200-warrior simulation finished its orders while exceeding the real-time tick budget. [Wooded Gorge checkpoint](../docs/development/l14-wooded-gorge-checkpoint.md).

- [x] **L14a — Overhangs and cave approaches**
  - Scope a later arena trial with a rock overhang or cave entrance where it improves play. Give overhead rock actual sight and projectile geometry. A traversable upper path or interior needs explicit 3D surfaces and connections wherever it overlaps lower ground.
  - Verify route selection, picking, camera clearance, sight and projectile interception beneath the rock and from above. Build on L14 terrain and use L10 support where paths overlap.
  - Evidence: playable covered and open lower routes, traversable upper shelf, shared rock occlusion, and browser picking and camera checks. [Split Rock Shelter checkpoint](../docs/development/l14a-split-rock-shelter-checkpoint.md).

- [x] **L15 — Reorient a formation in place**
  - Add a facing-only order to turn the selected group about its current center. Preserve the group's formation stance, files, spacing, existing gaps and each warrior's relative place in the formation.
  - Use synchronized, physically checked movement. Report a blocked turn when terrain, other warriors or obstacles leave insufficient room. Preserve the existing Form formation order for changing the layout.
  - Verify quarter and half turns in an open shieldwall and a partly filled formation, a blocked turn near an obstacle or steep edge, and the browser command through the Worker. [Shieldwall design](../docs/design/shieldwall.md#reorientation).
  - Evidence: Turning Yard, a retained formation gap, post and terrain blockage, recovery when occupancy clears, and exact authoritative replay. [Turning Yard checkpoint](../docs/development/l15-turning-yard-checkpoint.md).

- [x] **L16 — Distribute archer targets**
  - For Shoot visible targets, reduce redundant shots at the same opponent when several targets offer similarly good shots. Consider other archers already drawing or aiming at that target. Keep each archer's available sight, range and shot geometry as eligibility checks.
  - Allow a volley to converge when one enemy is the only viable target. Keep viable shots stable through draw and aim, and let already released arrows continue on their physical paths.
  - Verify multiple equally exposed enemies, one clear target, different cover per archer, target loss and equal-tick replays. Use the same acquisition rules for player and CPU archers. [Ranged design](../docs/design/ranged.md#distributing-targets).
  - Evidence: playable shot distribution, one viable target, individual cover and late loss comparisons, player and CPU checks, and 200-archer qualification. [Volley Yard checkpoint](../docs/development/l16-volley-yard-checkpoint.md).

- [x] **L17 — Vary melee timing within a formation**
  - Stagger individual attack commitments and subsequent exchanges in standing formations. Use bounded variation in authoritative battle time, with each warrior's readiness, weapon and available opening still governing an attack. Preserve the possibility of simultaneous strikes when they arise naturally.
  - Drive animation and contact feedback from the resulting individual phases. Keep visible weapon contact aligned with each simulation impact.
  - Verify a matched shieldwall clash with equally equipped warriors, including the first attack and repeated exchanges. Check close and tactical views, timing at pause and across speeds, and replay compatibility. [Melee design](../docs/design/melee.md#timing-within-a-formation).
  - Evidence: playable fixed and varied lines, repeated contacts, an equal-tick rate check, close and tactical poses, and a 200-warrior workload. [Melee Timing checkpoint](../docs/development/l17-melee-cadence-checkpoint.md).

- [ ] **L18 — Qualify arrow effectiveness in combat**
  - Status: Feedback. Four seeded Combined Skirmishes produced 166 draw starts and 72 releases, with two draws or aims still active at the cutoff. Shields stopped 36 arrows, 19 hit bodies and caused wounds, and 17 missed. One warrior with arrow wounds and no other recorded wounds became incapacitated 200 ticks after the first arrow wound.
  - The owner reports that arrows feel ineffective in combat. Reproduce the report in a mixed battle and use matched exposed and shielded targets to distinguish poor firing opportunities, misses, interceptions and limited effect after a body hit.
  - Record shots released, contact outcomes, wounds and time to incapacity across fixed seeds. Use those results to decide whether aiming, firing opportunities, damage or feedback needs a follow-up. Preserve exact replay behavior for existing rulesets. [Ranged design](../docs/design/ranged.md#arrow-effectiveness-in-combat).
  - Eight paired shots at 24 m produced two body hits against front-facing shields and five against rear-facing shields. CPU groups replaced Shoot on the same tick as every measured cancellation. Rally accounted for 68 in seed `13116`, then Move for 14 and Hold for 10 across the four runs. All 21 traces replayed byte for byte with and without diagnostics. [Qualification](../docs/development/hamlet-yard-and-arrow-effectiveness.md#arrow-effectiveness).
  - The opt-in **Finish viable draws** rule raised releases from 32 to 72 and body hits from 8 to 16 in seed `13116`. Routine Rally cancellations fell from 68 to zero, with the same six Move and Hold cancellations. The other three seeds gave the same battle results. All 25 cases replayed exactly and the browser selector preserved the seed. [Matched comparison](../docs/development/hamlet-yard-and-arrow-effectiveness.md#finish-viable-draws).
  - Sixteen paired 24-warrior runs raised releases 399→565 and body hits 104→155. Rally cancellations fell 348→14. Seed `13126` changed from a draw to a Hill victory. Six 80-warrior pairs released no arrows. In `13120`, one newly blocked lane led to a Move that cancelled all eight draws. All 44 traces replayed exactly. [Wider qualification](../docs/development/hamlet-yard-and-arrow-effectiveness.md#wider-bow-commitment-qualification).
  - The separate bow-lane experiment recovered eight shots in the blocked 80-warrior opening. Across the paired 24-warrior matches, friendly body hits rose from one to eight. The experimental rule stays on its branch. [Bow-lane experiment](https://github.com/liveweird/shieldwall/blob/bed5545/docs/development/l18-bow-lanes-experiment.md).
  - The six-seed 80-warrior opening probe recorded 968 friendly-lane vetoes in 1,080 group evaluations. In 314 vetoes another eligible archer in the same group had a clear nearest nominal lane. Only seed 13120 started a draw, and the sample released no arrows. All six instrumented traces matched the controls byte for byte. [Opening probe](../docs/development/hamlet-yard-and-arrow-effectiveness.md#six-matched-80-warrior-openings).

<a id="l19-wound-effects-and-visible-bleeding"></a>

- [ ] **L19 — Wound effects and visible bleeding**
  - Status: In progress. Observed cuts and punctures show on the injured body region of the active faction. Body marks follow the rig and ground spots use the authoritative foot positions and bleeding rates. Both persist through pause and reset with the battle. The moving trail and two body mark cases passed browser tests. Full wound consequence qualification remains open. [Wound checkpoint](../docs/development/l19-wound-marks-checkpoint.md).
  - [ ] Extend the existing individual wounds from S11 and S12. Distinguish immediate death from incapacity and account for critical internal injuries, physical shock, pain and ongoing bleeding.
  - [ ] Give disabling wounds consequences for movement, weapon and shield control, action coordination and morale. Extend the L13h grip-loss behavior to cover the affected hand and its weapon or shield. Keep persistent equipment identity when an item drops.
  - [x] Show wound marks and active bleeding on the injured body region. Bleeding warriors leave blood marks on dry ground and level platforms while standing or moving. Mark intensity reflects the existing severity-dependent bleeding rate. Only the active faction’s observations drive the marks. Pause and replay preserve them.
  - [ ] Verify matched fatal and nonfatal impacts, bleeding progression, arm and leg impairment, morale and grip changes, and faint and heavy trails. Compare exposed melee and arrow hits through the same wound rules. L18 can supply the ranged baseline. [Wound design](../docs/design/equipment-and-condition.md#wound-effects-and-visible-bleeding).
  - Wound Timing compares the identical torso cut at tick 9 against two prior bruises. The heavier bruise produces immediate incapacity. The lighter bruise leaves its first ground spot at tick 12 and incapacitates the defender at tick 27. Both drop the same persistent spear. Two browser checks and both replays passed. [Matched drill](../docs/development/l19-wound-marks-checkpoint.md#wound-timing-drill).
  - Shield Grip adds opt-in brace loss for a wounded shield arm below 40% control. The warrior retains the shield and can still block a centered strike. In the matched comparison, the healthy and injured legacy defenders blocked at tick 9, while the injured opt-in defender was hit. All three modes passed browser and replay checks. Shield drop and pickup remain open. [Shield Grip drill](../docs/development/l19-wound-marks-checkpoint.md#shield-grip-drill).
  - The matched ranged test produces the same torso puncture at tick 96. The heavier earlier bruise incapacitates on impact. The lighter one leaves an own-faction mark at 102 and incapacitates at 124 while the original spear remains equipped until incapacity. Both replay exactly. [Matched arrow puncture](../docs/development/l19-wound-marks-checkpoint.md#matched-arrow-puncture).
  - The separate Critical Impact experiment compares two fresh punctures on either side of the current game threshold. The same spear drops at tick 11 in all three modes. Only the rested experimental strike records a private fatal classification. [Critical Impact checkpoint](https://github.com/liveweird/shieldwall/blob/0bf6d0f/docs/development/l19-critical-impact-checkpoint.md).

<a id="l20-arena-worldbuilding"></a>

- [ ] **L20 — Arena worldbuilding**
  - Status: In progress. A shared playtest includes the hamlet, inn, raised crossing, tower, marsh, ruins, cemetery, village, port and firelight drills. The individual slices carry their route and review evidence below. [World and Combat Playtest](../docs/development/world-combat-playtest-2027-01-01.md).
  - Author lived-in places with uneven relief, connected paths, believable clutter, diverse vegetation, dry and wet ground, and defensive structures appropriate to the site. [Arena design](../docs/design/terrain.md#arena-worldbuilding).
  - Qualify playable routes, obstacles, sight, projectile cover and camera readability. Keep the existing replay layouts stable. Verify performance and inspect each site at formation and close camera scales.
  - The [World and Combat Playtest prerelease](https://github.com/liveweird/shieldwall/releases/tag/world-combat-playtest-2027-01-01) shipped from `3e23514`. The two published downloads matched their checksums. The archive passed ten standard browser cases and thirteen additional play checks. Native Chrome completed 200 full-strength battles across rain, fog and moonlight with matching terminal observations on both renderers.

- [x] **L20a — Tiny hamlet**
  - Cliff Hamlet Hillside offers an open west switchback and a shorter screened east climb to the same tower courtyard. All six Reed warriors kept their rank through both routes. Hamlet Yard adds the first fenced working yard, a covered well and a 2.8 m gate in a separate playable layout. The six-warrior rank arrived at tick 171 via open ground and tick 435 via the yard. Both routes and the original Cliff Hamlet trace replayed exactly. Browser checks verified both orders and camera distances. [Hamlet Yard checkpoint](../docs/development/hamlet-yard-and-arrow-effectiveness.md#hamlet-yard).
  - [x] Dress the existing Cliff Hamlet cottages, tower, cart tracks and landscape at both camera scales. The first pass shipped at `417a400` and passed the browser ascent check. [Cliff Hamlet prerelease](https://github.com/liveweird/shieldwall/releases/tag/cliff-hamlet-art).
  - [x] Extend the settlement with a well, working yards and fences in a playable layout whose physical cover and routes match the art. Hamlet Yard shipped in the [World and Combat Playtest](https://github.com/liveweird/shieldwall/releases/tag/world-combat-playtest-2027-01-01).
  - [x] Create a hillside variant with the tower on the hill and two tactically distinct approaches from the hamlet. The west switchback averaged at most 25% grade per waypoint leg. The shorter east climb reached 42% and reduced observed mid-ascent exposure. Both routes and both camera distances passed in the browser, and the original Cliff Hamlet replay remained exact. [Hillside checkpoint](../docs/development/l20a-cliff-hamlet-hillside-checkpoint.md).
  - The [Cliff Hamlet Hillside prerelease](https://github.com/liveweird/shieldwall/releases/tag/cliff-hamlet-hillside) shipped at `ffdd886`. The two independent builds and all 139 game files on the local preview matched. Hosted Verify passed 1,528 tests on the same game sources. Twelve browser cases passed against the extracted archive, including both climbs. Both published archives matched their checksums. The environment art upgrade is deferred to L20l.

- [ ] **L20b — Knight’s tower**
  - Status: Feedback. Knight’s Tower surrounds the Watchtower companies’ fighting deck with a fortified yard, a 3.2 m gateway, a storehouse and a covered well. A two-person company crossed the gateway, entered the tower, climbed to the 3 m deck and reformed in the courtyard. The four-stage route replayed exactly and passed both camera distances in the browser. [Knight’s Tower checkpoint](../docs/development/l20-knights-tower-checkpoint.md).
  - Build a fortified tower with grounds, a defensible gateway and believable service buildings. Provide an accessible upper position, a constrained entrance and room to contest the grounds. Build on L10 walkable structures.

- [ ] **L20c — Inn at the crossroads**
  - Status: Feedback. The playable junction pairs an exposed main road with a screened stable yard. All six Reed warriors passed both stone entrances and reformed at the junction at tick 1449 in the controlled yard run. Both CPU-enabled traces replayed exactly. Both browser route cases passed with the yard checked at close and formation views. [Crossroads Inn checkpoint](../docs/development/l20-crossroads-inn-checkpoint.md).
  - Build a roadside inn, stables, a yard and a well where distinct routes meet. Give the inn approach and the yard exit different frontage, concealment and room to form up.

- [x] **L20d — Bridge and shallow river pass**
  - Raised Bridge pairs a suspended deck with a shallow ford. The matched walker reached the north bank at tick 495 after two ramp orders, or tick 747 via the ford with up to 0.32 m of water. Both routes replayed byte for byte. Browser checks exercised the deck pick, both ramps and water depth. The original walker drill uses one ramp per order. [Raised Bridge checkpoint](../docs/development/l20-raised-bridge-checkpoint.md).
  - Causeway and Ford preserves the matched two-warrior exercise over a dry timber embankment and ford. The same rank reached the north bank in 566 and 616 ticks, respectively, and each warrior waded through up to 0.32 m of water. [Causeway and Ford checkpoint](../docs/development/l20-causeway-and-ford-checkpoint.md).
  - Offer a bridge and a ford on the same reach. Use wet banks, sandbars and approach tracks to make the two crossings legible and tactically distinct. Build on L08 shallow crossings and L10 connected supports.
  - The Raised Bridge formation drill sends a two-warrior rank across both ramps with one Move order. The pair re-forms at the far bank, supports Hold and resume, and waits for an occupied receiving slot. The northbound Rapier run arrived at tick 779. Larger groups remain open. [Formation crossing](../docs/development/l20-raised-bridge-checkpoint.md#formation-crossing).
  - [x] Verify ordinary battlefield Move on both routes. Click the deck and then the far bank for the single walker, or click the far bank directly for the ford. The two-warrior rank crosses and reforms after one Move. Causeway and Ford use ordinary ground waypoints.
  - The [Bridge and Ford prerelease](https://github.com/liveweird/shieldwall/releases/tag/bridge-and-ford) shipped at `c92a255`. Fifteen archive browser checks and 1,528 headless tests passed. All five crossing replays matched exactly. The two published archives matched their checksums. The local preview served all 139 game files with matching hashes.

- [ ] **L20e — Marsh and morass**
  - Status: Feedback. Marsh Basin compares a dry, scrub-screened ridge and a shallow, exposed mud route. The same two-warrior line reached the far bank at ticks 568 and 717, respectively. On the mud route each warrior waded through up to 0.32 m of water. The ridge stayed hidden from the sentry at mid-basin, while the sentry observed the mud lane. Both simulation traces replayed exactly and both browser routes passed. [Marsh Basin checkpoint](../docs/development/l20-marsh-basin-checkpoint.md).
  - Author a wetland basin with firm rises, mud, pools, reeds and scrub. Provide a narrow dry route and a slower, more exposed wet approach with readable wading limits.

- [ ] **L20f — Abandoned village**
  - Status: Feedback. Abandoned Village pairs an exposed lane with a screened route through two ruin openings. The same two-warrior rank reached the green at tick 372 by the lane and 744 through the yard. The sentry saw the lane crossing and lost sight of the yard. Both routes passed browser and exact replay checks. [Abandoned Village checkpoint](../docs/development/l20-abandoned-village-checkpoint.md).
  - Use collapsed buildings, regrowth, ruined fences and overgrown lanes to change cover and create gaps. Keep intact walls, rubble, apertures and accessible yards consistent with the physical layout.

- [ ] **L20g — Old cemetery**
  - Build a chapel and churchyard with graves, a wall, trees and paths. Keep the main approaches readable and qualify when the wall, gate and denser grave rows change movement and cover.
  - Status: Feedback. Both two-warrior routes enter the same 2.8 m gate and reach the same point. The chapel path took 631 ticks and screened the line from Hill at all 22 sampled midway ticks. The grave aisle took 541 ticks and exposed the line at all 21 sampled ticks. Eight grave slabs impede feet and low arrows while standing sight clears. Both routes passed browser and exact replay checks. [Old Cemetery checkpoint](../docs/development/l20-old-cemetery-checkpoint.md).

- [ ] **L20h — Inhabited village**
  - Combine a working square, chapel, wells, homes, utility buildings and fenced plots. Arrange lanes, gates and open yards for distinct approaches with room for larger formations.
  - Status: Feedback. The 24-warrior village has a paved square, closed chapel, homes, storage buildings, two wells and fenced plots. All six from the same Reed line cross the south gate together and arrive at tick 433. The west lane screens the line and admits one warrior at a time, arriving at tick 1,312. Both end in the same six-file rank and pass browser and exact replay checks. [Inhabited Village checkpoint](../docs/development/l20-inhabited-village-checkpoint.md).

- [ ] **L20i — Riverbank and port**
  - Build a waterfront with a landing, tracks, storage buildings and approaches along the banks. Distinguish quays, sand, mud and water limits. Connect to L02 transport where the layout supports it.
  - Status: Feedback. Riverbank Port uses the existing L02 cargo shuttle, two dry timber aprons and two closed warehouses. Both layouts deliver 96 kg to the north landing. In Occupied the crate stays aboard until the guard clears the slot. The warehouse footprints stop infantry, screen eye-height sight and intercept downward arrows at roof height. The deposit and return trials retain the original ferry route and replay exactly. [Riverbank Port checkpoint](../docs/development/l20-riverbank-port-checkpoint.md).

- [ ] **L20j — Battlefield shadows**
  - Qualify readable, consistent terrain shadows from warriors, buildings and varied vegetation. Compare clear, overcast and low-light arenas at close and formation views. Check contact grounding, fog-of-war visibility and frame cost with dense scenes.
  - Status: Feedback. The same 24-warrior Gate setup retained fitted bodies, gate boards and scrub in its shadow list across daylight, heavy rain and moonlight. Under moonlight none of the hidden Hill figures cast a shadow. Both paused camera views reused the cached map. Native 200-warrior comparisons covered six renderer or condition settings. In the 30-battle rain soak, all battles ended at tick 3,600 with identical terminal observations and all 33 monitored Workers retired. [Shadow checkpoint](../docs/development/l20-battlefield-shadows-checkpoint.md).
  - The wet Gate WebGPU follow-up compared eight battles per distant-shadow setting. Simpler distant shadows lowered median frame p95 from 33.30 ms to 25.80 ms across the continuous 4× recordings. All six simpler recordings stayed within the 33.3 ms target. All 16 battles produced the same terminal observation. [WebGPU follow-up](../docs/development/l20-battlefield-shadows-checkpoint.md#wet-gate-webgpu-follow-up).

- [ ] **L20k — Fire and battlefield lighting**
  - Build on S19a fire and S19b structures. Show localized light from burning buildings, objects and vegetation on nearby ground and warriors. Tie intensity, smoke and extinguishing to the visible fire state. Verify overlapping fires and day, dusk and night scenes.
  - Status: Feedback. Firelight at Timber Gate uses two observed flames in matched daylight, dusk and moonlight. Warm light reaches the fitted crossing rank and nearby terrain. The stubble flame expires at tick 71 while its smoke persists until 118. The gate falls at 139. Observed flame and smoke meshes keep rendering under the two-light cap. All three traces replay exactly. [Firelight checkpoint](../docs/development/l20-firelight-checkpoint.md).
  - The renderer reuses departing point lights during source handoffs. In 128 alternating handoffs, additions fell from 130 to two and removals from 128 to zero before cleanup, with two active lights at peak in both runs. Rendered frame timing under frequent handoffs and wall occlusion remain open. [Handoff checks](../docs/development/l20-firelight-checkpoint.md#light-source-handoffs).

- [ ] **L20l — Environmental detail and materials**
  - Status: In progress. Start with reusable timber barriers, an estate building and yard pass, and richer woodland and scrub. Use observed footprints for solid props and keep decorative vegetation outside traversability and sight calculations.
  - Defer the Cliff Hamlet Hillside environment art upgrade to this pass. Improve the scene at both camera distances and retain the qualified west switchback, east woodland climb and their cover geometry. [Hillside design](../docs/design/terrain.md#cliff-hamlet-hillside-variant).
  - Hamlet Yard reuses the timber barrier and well kit. A flush plank cover on the well agrees with the collider, and the gate posts leave a physical opening. The yard used the [hamlet assembly study](../docs/design/reference/environment/layouts/hamlet-fieldstone-24x20m-plan.png) as a placement reference. [Hamlet Yard checkpoint](../docs/development/hamlet-yard-and-arrow-effectiveness.md#hamlet-yard).
  - Crossroads Inn adds reusable fieldstone segments and piers. Five mesh tests verified the obstacle bounds, joins and geometry budgets. Four piers frame physically open yard gates. The 24-warrior browser run captured the inn and stable at both camera distances. [Crossroads Inn checkpoint](../docs/development/l20-crossroads-inn-checkpoint.md).
  - Old Cemetery and Inhabited Village reuse closed stone and timber construction with rendered faces inside measured footprints. The village uses a 2,600-triangle building batch and 3,880 triangles for the perimeter. Both gates stay clear in pick tests. [Village art and routes](../docs/development/l20-inhabited-village-checkpoint.md).
  - Start the next model pass from the [environment concept sheets and assembly plans](../docs/design/reference/environment/README.md). Build small hamlets, villages and strongholds from interchangeable parts. Check wall joins, corners, towers, gates, buttresses, breaches, bastions, keep and courtyard pieces at both camera distances. Use broad, overlapping tree and shrub volumes with painted detail. Measure overhead coverage, exported vertices and frame cost in dense scenes. Include varied rock formations. The concept set includes three provisional 2D plans with 83 paired perimeter joins. Mesh fitting and in-game checks remain open.
  - Raise the arena detail standard substantially. Author varied building and plant silhouettes, layered ground materials, weathered timber and masonry, and clutter that explains how the site is used. Compare reference captures at close and formation distances and check physical cover and frame cost.
  - First pass implemented. Frankish Estate has a dressed hall, barn and storehouse. Ridge and Fence and Barricade Trial use the timber prop kit. Frankish Estate and Wooded Gorge use varied woodland and scrub. The stone well and closed gate kits are available for authored placements.
  - The production build passed. Across the qualification run and retries, 1,314 headless tests and 11 focused browser cases passed. The browser cases covered the estate, gorge, barricade and both Ridge and Fence variants, archers and the 200-warrior camera cycle. The final Ridge and Fence retry exercised the intact and wounded layouts without screenshot capture. Local evidence is under `test-results/art-overhaul-first-pass/`.
  - Split Rock Shelter uses layered limestone for the four existing abutments and scree obstacles. The bounded rock faces, lower passage, exact covered and exposed replays, and upper shelf climb passed qualification. Compare both camera distances in the [rock shelter materials checkpoint](../docs/development/l20-rock-shelter-materials-checkpoint.md).

- [x] **L21 — Frankish infantry art**
  - Refresh the existing shared Frankish kit for spear infantry and archers on both sides at both detail levels. Compare headgear, garments, trim, faction colors and role silhouettes in Frankish Estate. Keep the rig, clips, measured equipment and current movement and combat behavior.
  - Published as the [Frankish Estate Infantry prerelease](https://github.com/liveweird/shieldwall/releases/tag/frankish-estate-infantry) from `aeb5831`. The two builds reproduced the static files. Compared with the published Norse archer prerelease, four Frankish models changed. All 1,339 headless tests and 12 archive browser cases passed across the original runs and retries. The last silhouette retry kept all 14 screenshots and used a longer test deadline. Both published downloads match their SHA-256 checksums.
  - Both factions have new woven panels, helmet and cap silhouettes and shield paint. All nine base assets passed validation and 17 targeted tests passed. A comparison with the previous GLBs confirmed matching rigs, animations and equipment geometry. Local evidence is under `test-results/frankish-roster-pass/`.
  - The L21 Frankish roster used the earlier shared body and rig with revised headwear, tunic panels and shield paint. The eight replacement sculpts under S22b are the four Norse weapon roles for Reed and Hill. The four Frankish files served at kit acceptance matched the Frankish Estate inspection build byte for byte. The release tag preserves that historical kit.
  - The accepted-kit checkout passed both Frankish Estate browser cases and produced close and formation views. See `test-results/l21-frankish-current/browser.log` and `live-assets.log`.
  - The production preview serves all four revised Frankish GLBs. The Frankish Estate formation and inspection case and the Frankish archer command and CPU restart case passed. The former passed on a single-worker retry with reduced render scale. Local evidence is in `test-results/art-overhaul-first-pass/`.
  - The owner accepted this kit pass for now. L24 tracks replacing and retiring the older bodies.

- [x] **L22 — Norse archer weapon continuity**
  - Keep each fitted Red and Green archer's face, clothing and quiver when switching between bow and sword. Fit the held sword and shield on the same rig. Preserve the stowed kit, bow string and weapon-loss visibility and compare both detail levels.
  - The owner flagged the sword grip. Seat the hilt in the curled right hand, place the guard beyond the fingers and keep the blade clear of the forearm. Compare ready and swing poses for Red and Green at both detail levels and recheck the bow draw after switching back. [Warrior design](../docs/design/warrior-redesign.md#archer-stance).
  - The fitted Green and Red Bow rigs now carry the held sword and shield as well as their stowed variants. The regenerated formation models use 3,880 and 3,853 triangles respectively, within the 4,500-triangle budget. Local build evidence is under `test-results/art-overhaul-first-pass/`.
  - The four bow GLBs passed validation with zero errors or warnings. The production browser cases passed for Green and Red draw and release at both distances, Green's return to the sword, the delayed high-detail load and missing-asset fallback. Local evidence is in `gltf.log` and `warrior-browser.log`.
  - The grip follow-up fitted each hilt across the sculpted right hand, cleared the shield in ready and guard poses, and adjusted the sword arm in regular and guarded swings. Both detail levels share the corrected contact pose. Local evidence is under `test-results/l22-sword-grip/`.
  - All 20 imported-warrior tests passed, including grip, shield clearance and strike contact at both detail levels. All four GLBs validated with zero errors or warnings and match the files served by the local game. The bow tracks and stowed meshes match the prior build. See `qualification-final.log`, `final-model-evidence.log` and `live-assets.log` in the same directory.
  - Both ready-pose browser checks passed with the final assets and produced fresh Red and Green captures. The two bow-switch browser cases passed before the final ready and guard adjustment. See `ready-browser.log` and `browser-final.log`.
  - The [Norse Archer Weapon Continuity prerelease](https://github.com/liveweird/shieldwall/releases/tag/norse-archer-weapon-continuity) published the isolated L22 commit `27168ae`, based on `287b033`. All 1,339 headless tests and 10 extracted-archive browser checks passed across the initial runs and isolated retries of one mounted-ford timeout and one screenshot timeout. Both downloaded archives matched the published checksum manifest. Local evidence is under `test-results/l22-release/`.

- [x] **L23 — Mounted horse, rider and tack art**
  - The fitted horse, rider, saddle, reins and draft harness passed the mounted contact and graded turn checks. Gait, hoof placement, reins, mounted approaches and crossings, and formation-level readability were checked in the mounted and draft drills. [Mounted art brief and assets](../docs/development/mounted-art-handoff.md).
  - The fitted bare horse landed in `e97810a` for free, ridden and draft roles at both detail levels. The production rebuild and 6 browser cases passed, including detail switches while paused, missing-asset fallback, mounting, charging, fording and pulling a loaded cart. Both GLBs validated with zero errors or warnings. All 99 focused headless tests passed across the initial run and an isolated retry of the mounted current case. Logs are under `test-results/horse-e97810a-rebuild/`.
  - `813e972` adds the fitted riding saddle, bridle, reins, paired stirrups and seated rider poses. Compare the close and formation assets in the mounted approach drill. [Riding tack and test scenes](../docs/development/mounted-art-handoff.md#riding-tack).
  - The saddle production rebuild passed, and both tack GLBs validated with zero errors or warnings. Eight browser cases passed, covering pause and detail changes, mounting and dismounting, procedural fallback, free and draft role separation, charges and fording. The 40 focused headless tests passed across the initial run and an isolated retry of one mounted simulation timeout. Logs are under `test-results/riding-tack-813e972-rebuild/`.
  - `09ec00a`, `6cf772b` and `287b033` add the fitted draft harness, two-wheeled cart and four-wheeled carriage at both camera distances. Verify fitted hitches, seated drivers and reins, rolling wheels, cargo, damage and procedural fallback. [Draft assets and playtests](../docs/development/mounted-art-handoff.md#draft-harness).
  - The production rebuild served all six new GLBs byte-for-byte, and all six validated with zero errors or warnings. Six production browser cases and six instrumented browser cases against the matching development source passed. Together they covered harness role changes, both camera distances, hitch alignment, seated drivers and reins, two and four rolling wheels, missing-asset fallback, and visible destruction with retained cargo. The 43 focused headless tests passed across the initial run and an isolated retry of one wagon-routing timeout. Logs are under `test-results/draft-models-287b033-rebuild/`.
  - The horse, riding tack, draft harness, cart and carriage shipped in the [Mounted and Draft Models prerelease](https://github.com/liveweird/shieldwall/releases/tag/mounted-draft-models) at `287b033`. The exact archive passed 12 browser checks across initial and isolated runs. [Hosted Verify](https://github.com/liveweird/shieldwall/actions/runs/52854941515) passed 1,335 headless tests. Hosted Browser smoke recorded a screenshot timeout and a canceled shard. The release includes the web archive, qualification evidence and checksums.
  - The fitted pike riders and their infantry fallbacks passed both detail levels and the mounted pose checks. Missing seated models had left the reins detached by up to 5.4 cm in the steady browser pose. Their rein pivots now stay within 5 mm of the hand. The emergency Green swordsman substitute holds the reins but its generic boots still miss the treads.
  - Fitted horses now sample the grade at each hoof. The loaded cart and carriage tests reduced sole-center penetration from 14.9 cm to under 1 mm during uphill turns. Both shafts stay aligned, including after a delayed horse load while paused. The planted hooves stayed within 1 mm through the loaded cart and carriage turns at both detail levels, down from 32 and 41 cm of measured slide. The mixed-group stationary pivot also held within 1 mm while the lone-rider Form in Mounted Approach retains its heading in the simulation. [Contact qualification](../docs/development/mounted-art-handoff.md#contact-qualification).
  - The owner reported hidden mount and harness commands and blocked ordinary moves. The controls now appear below Warband, with a shortcut to select the relevant group. The carriage driver starts clear of the parked vehicle, mounted route estimates use the horse's clearance, and mixed movement orders reach both groups. [Playtest checks](../docs/development/mounted-art-handoff.md#playtest-controls-and-ordinary-moves).
  - CPU spectator mode shows the selected rider or carriage team's status. The Hill carriage browser test verifies the harness status and seated driver.
  - The [Mounted Playtest Controls prerelease](https://github.com/liveweird/shieldwall/releases/tag/mounted-playtest-controls) shipped at `30761d6`. Sixteen browser cases passed against the extracted archive and ten passed against the matching development source, including the Hill carriage and spectator checks. Independent builds produced identical files, and both published archives match the checksum manifest. Local evidence is under `test-results/l23-mounted-playtest-release/`.

<a id="l24-retire-the-shared-frankish-warrior-models"></a>

- [x] **L24 — Retire the shared Frankish warrior models**
  - Use the existing Green and Red infantry, mounted, handler and seated driver models across both cultures. Retire the eight procedural roster files and the spearman preview from active packaging, including renderer fallbacks and the skinned crowd benchmark. [Frankish replacement design](../docs/design/frankish-estate.md#replacement-warrior-models).
  - [x] Identify the active roles and reuse the existing fitted sculpts for both factions, including spear infantry, sword-armed leaders and archers.
  - [x] Fit inspection and formation assets to the shared rig and measured Frankish kit. Verify faces, faction and leader silhouettes, shield grips, bow draw, and the archer's bow-to-spear transition.
  - [x] Switch asset selection and provide a qualified replacement fallback for delayed or missing assets. Check both scenarios and both camera distances in the production browser, including both archer doctrines and preserved replay outcomes.
  - [x] Remove the previous shared GLBs from active packaging after every role and fallback loads its replacement. Check asset validation, archive contents and full-strength rendering budgets. Keep prior releases reproducible from their original commits.
  - All nine retired models are absent from the production package. All 30 fitted warrior GLBs validated, and all 15 formation variants regenerated byte for byte. The [Fitted Warrior Roster prerelease](https://github.com/liveweird/shieldwall/releases/tag/fitted-warrior-roster) retained 200 figures throughout the 1080p WebGL 2 benchmark. Frame p95 stayed below 12 ms in all three views on the reference Mac. [Verification and under-load results](../docs/design/frankish-estate.md#replacement-verification).

<a id="l25-shared-battlefield-command-interface"></a>

- [ ] **L25 — Shared battlefield command interface**
  - Status: In progress. Build on S09b selection and S12a targeted waypoints. [Control design](plan.md#proposed-battlefield-controls).
  - The first slice adds icons and keyboard-accessible disabled reasons for Move, Hold, Engage, Rally, Shoot and riding actions on the Warband rail. Move and Hold apply to both groups in a mixed infantry and rider selection. The Mount/Dismount slot follows the observed rider state. A group with multiple riders must split before Dismount because the simulation schedules one such order per group.
  - The first slice shipped in the [Shared Command Rail prerelease](https://github.com/liveweird/shieldwall/releases/tag/shared-command-rail). Disabled reasons stay anchored without shifting the controls below them.
  - The [Contextual Combat Orders prerelease](https://github.com/liveweird/shieldwall/releases/tag/contextual-combat-orders) adds single-click Attack and double-click Charge for eligible groups. The simulation verifies the enemy is still visible when Charge executes.
  - The [Contextual Mount prerelease](https://github.com/liveweird/shieldwall/releases/tag/contextual-mount) lets an eligible rider mount the exact visible horse clicked. The command rail shares its eligibility checks and targets the nearest eligible horse.
  - The [Engagement Modes prerelease](https://github.com/liveweird/shieldwall/releases/tag/engagement-modes) adds the three persistent modes and a mixed-state control for eligible groups in Guard Trial. Applying a mode preserves queued orders.
  - The [Raised Bridge Waypoints prerelease](https://github.com/liveweird/shieldwall/releases/tag/raised-bridge-waypoints) supports queued ground and deck stops for the walker, with elevated markers and route checks before edits.
  - The [Raised Bridge Company Waypoints prerelease](https://github.com/liveweird/shieldwall/releases/tag/raised-bridge-company-waypoints) supports queued ground and deck stops for the two-warrior formation. Both warriors settle before the next leg. Route checks reject stops that would block the partner on a ramp exit.
  - The [Targeted Command Icons prerelease](https://github.com/liveweird/shieldwall/releases/tag/targeted-command-icons) adds explicit Attack and Charge to the rail. All selected groups must be able to act. A pending mounting, dismounting, or harness transition disables Attack for the whole selection.
  - The [Skirmish Foot Charge prerelease](https://github.com/liveweird/shieldwall/releases/tag/skirmish-foot-charge) adds targeted Charge to the standard 12v12 skirmish, with a visibility check at execution, physical run-up and recovery. Twelve archive browser checks and 1,554 hosted headless tests passed.
  - The [Mounted Target Attack prerelease](https://github.com/liveweird/shieldwall/releases/tag/mounted-target-attack) adds targeted Attack from the saddle through the rail and a single battlefield click. The rider approaches at a trot, attacks using ordinary weapon reach, and stops pursuing once sight is lost. Eleven archive browser checks and 1,560 hosted headless tests passed.
  - The [Fog Skirmish Engagement Modes prerelease](https://github.com/liveweird/shieldwall/releases/tag/fog-engagement-modes) extends the three persistent modes to the 12v12 fog skirmish. Warriors use their own sight, and reactive archers can answer a visible threat without interrupting earlier movement orders. Twelve archive browser checks and 1,572 containerized headless tests passed.
  - [ ] Use a shared icon rail for generic commands and unit-capability commands. Show only commands supported by the entire selection, with labels and reasons why common commands are greyed out. Show stateful actions such as Mount and Dismount in the appropriate state.
  - [ ] Use the same command rules for the rail and contextual clicks. Ground queues Move waypoints. Single-clicking a visible enemy issues Attack, double-clicking the same enemy issues one Charge, and clicking a suitable mount issues Mount when available to the selection.
  - [ ] Show Engage at will, Engage when attacked and Preserve formation in a separate persistent mode control. Show mixed settings for groups with different modes.
  - [ ] Verify ordinary bridge movement, queued waypoints on connected walkable surfaces, multi-selection, changing eligibility, mounted and dismounted states, gesture dispatch without duplicate orders, and mode persistence across orders. Recheck direct orders during pause and when targets become unavailable.
