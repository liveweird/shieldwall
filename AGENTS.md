# Shieldwall repository guidance

Follow the owner's global development and delegation workflow.

## Project sources

- [Feature register](tasks/features.md) records all owner-proposed requirements and ideas by stable identifier.
- [Development plan](tasks/plan.md) describes game design, architecture, stack, roadmap and verification.
- [Implementation backlog](tasks/todo.md) tracks pending and completed tasks, acceptance criteria and dependencies.
- [Tactical AI design](docs/design/ai.md) describes the proposed CPU opponent.
- [Combat specification review](docs/design/combat-spec-review.md) records the current fit, candidate register and agreed exclusions for follow-on infantry combat.
- [M0 feasibility evidence](docs/development/m0-feasibility.md) records the first prototype measurements.
- [ADR 001](docs/development/adr-001-browser-stack.md) selects the browser stack provisionally for the command sandbox.
- [Battle protocol](docs/architecture/battle-protocol.md) specifies contract versions, units, ordering, idempotency, scheduling and observation boundaries.
- [M1 checkpoint](docs/development/m1-command-checkpoint.md) records the first command preview and verification evidence.
- [M1 tactical checkpoint](docs/development/m1-tactical-checkpoint.md) records the observation-driven 3D arena and flat formation movement.
- [Adaptive movement checkpoint](docs/development/m1-adaptive-movement-checkpoint.md) records single-file passage, reformation and occupied-path recovery.
- [Dynamic groups checkpoint](docs/development/m1-dynamic-groups-checkpoint.md) records atomic regrouping, revision invalidation and destination markers.
- [Formation orders checkpoint](docs/development/m1-formation-orders-checkpoint.md) records explicit formation widths, facing and synchronized reformation.
- [Spatial movement checkpoint](docs/development/m1-spatial-checkpoint.md) records Rapier capsule queries, observation-safe terrain previews and authoritative tick measurements.
- [Crowd movement checkpoint](docs/development/m1-crowd-movement-checkpoint.md) records dense passage recovery, friendly gate reservations and the playable exchange drill.
- [Equipment and condition design](docs/design/equipment-and-condition.md) records initial profile evidence, provisional parameters and S11 condition semantics.
- [M2 condition checkpoint](docs/development/m2-condition-checkpoint.md) records the first equipment/condition drill and verification.
- [Melee design](docs/design/melee.md) describes the initial strike geometry, timing and injury lifecycle.
- [M2 melee checkpoint](docs/development/m2-melee-checkpoint.md) records the first duel and verification.
- [Shieldwall design](docs/design/shieldwall.md) records formation stance, physical protection and withdrawal.
- [M2 shieldwall checkpoint](docs/development/m2-shieldwall-checkpoint.md) records the first group combat drill and verification.
- [Leadership and morale design](docs/design/leadership-morale.md) records roles, individual agency, routing and recovery.
- [M2 morale checkpoint](docs/development/m2-morale-checkpoint.md) records the first morale drill and benchmark.
- [M2 AI skirmish checkpoint](docs/development/m2-ai-skirmish-checkpoint.md) records full 12v12 and 40v40 battles, outcomes and CPU verification.
- [Ranged design](docs/design/ranged.md) records historical bow profiles, ammunition, weapon switching, flight and shared damage.
- [M3 ranged checkpoint](docs/development/m3-ranged-checkpoint.md) records the first archery drill and mixed CPU match.
- [Perception design](docs/design/perception.md) defines individual sight, faction intelligence, event projection and the future acoustic boundary.
- [Listening Yard checkpoint](docs/development/l05-listening-yard-checkpoint.md) records movement-derived footstep reports, masked rain and closer-listener trials.
- [Reference-footstep checkpoint](docs/development/l05-reference-footsteps-checkpoint.md) records observation-safe hearing coverage, pause checks and the group rendering workload.
- [M3 perception checkpoint](docs/development/m3-perception-checkpoint.md) records the sight drill, fog skirmish and scale benchmark.
- [Voice Yard checkpoint](docs/development/l06-voice-yard-checkpoint.md) records delayed orders, masked speech and commander repositioning.
- [Messenger Gate checkpoint](docs/development/l06-messenger-gate-checkpoint.md) records physical delivery, melee interception and the paired voice/courier exercise.
- [Messenger Succession checkpoint](docs/development/l06-messenger-succession-checkpoint.md) records the battlefield transfer of command and the courier's delivery, return and reassignment.
- [CPU Messenger checkpoint](docs/development/l06-cpu-messenger-checkpoint.md) records matched CPU voice and couriers, command succession and observation checks.
- [Reed March checkpoint](docs/development/l07-reed-march-checkpoint.md) records campaign branches, exact terminal outcomes and durable journal checks.
- [Shallow Crossing checkpoint](docs/development/l08-shallow-crossing-checkpoint.md) records terrain-derived gate discovery, friendly reservations and matched river crossings.
- [Single lane checkpoint](docs/development/l08-single-lane-checkpoint.md) records infantry clearance on a one-person ford and the matched profile and traffic results.
- [Natural gate qualification](docs/development/l08-natural-gate-qualification.md) records two interacting shaped passages, legal infantry sweeps and the 200-warrior workload.
- [Terrain design](docs/design/terrain.md) identifies the shared heightfield, traversal and water-depth rules.
- [Water transport design](docs/design/water-transport.md) scopes the first proposed ferry drill and its passenger transfer rules.
- [M3 terrain checkpoint](docs/development/m3-terrain-checkpoint.md) records the ford and sight drills, exact replays and terrain benchmark.
- [M3 terrain traffic checkpoint](docs/development/m3-terrain-traffic-checkpoint.md) records coordinated movement through multiple gates and the population-cap workload.
- [Weather design](docs/design/weather.md) describes the fixed-tick ambient timeline and its simulation inputs.
- [Winter Meadow checkpoint](docs/development/l09-winter-meadow-checkpoint.md) records dry and snowy marches, sight and arrow dispersion, and tick-driven presentation.
- [Raised Deck checkpoint](docs/development/l10-raised-deck-checkpoint.md) records overlapping infantry destinations, stair reservations, and physical floor occlusion.
- [Watchtower companies checkpoint](docs/development/l10-watchtower-companies-checkpoint.md) records the ground entrance, stair clearance, occupied deck slots and formation combat across supports.
- [Clearance Trial checkpoint](docs/development/l13-clearance-trial-checkpoint.md) records matched weapon contacts, side posts and the population-cap workload.
- [M3 weather checkpoint](docs/development/m3-weather-checkpoint.md) records the meadow, weather ford, replay and 200-warrior stress evidence.
- [Fire design](docs/design/fire.md) covers tick-driven fuel, smoke, exposure and faction observation.
- [M3 fire checkpoint](docs/development/m3-fire-checkpoint.md) records the Ember Meadow drills and the scale workload.
- [Destructible structures design](docs/design/structures.md) documents the two geometry views and the conditions for confirming an opening.
- [M3 Timber Gate checkpoint](docs/development/m3-structures-checkpoint.md) records two complete skirmishes, route recovery and the population-cap collapse workload.
- [M4 scenario builder checkpoint](docs/development/m4-sandbox-checkpoint.md) documents portable setup files and the custom-scenario workflow.
- [M4 Norse kit and arena checkpoint](docs/development/m4-assets-checkpoint.md) records the historical art references, measured equipment, arena geometry and browser captures.
- [M4 combat presentation checkpoint](docs/development/m4-presentation-checkpoint.md) covers battle-time poses, tactical detail and reduced effects.
- [M4 sandbox preview](docs/development/m4-sandbox-preview.md) records what shipped and how to repeat the scale checks.
- [S24 free animals checkpoint](docs/development/m5-free-animals-checkpoint.md) records the yard and fire drills, mixed clearance and observation checks.
- [L03 Dromedary Yard checkpoint](docs/development/l03-dromedary-checkpoint.md) records matched gate routes, pace, sight, and mixed-species performance.
- [M4 Cliff Hamlet checkpoint](docs/development/m4-cliff-hamlet-checkpoint.md) covers the courtyard climb, exterior landmarks, revised Norse kit and camera workload.
- [L04 Frankish Estate design](docs/design/frankish-estate.md) records the first cultural expansion, historical references and measured equipment.
- [L04 Frankish Estate Archers checkpoint](docs/development/l04-frankish-archers-checkpoint.md) records the Carolingian foot archer trial, matched CPU doctrine and replay checks.
- [M4 Barricade Trial checkpoint](docs/development/m4-barricade-trial-checkpoint.md) covers matched infantry detours, sight and arrow interception.
- [M4 tactical flanking trial](docs/development/m4-flanking-trial-checkpoint.md) records matched open and sheltered advances, cover geometry, CPU behavior and replays.
- [M4 CPU cover route trial](docs/development/m4-cover-route-checkpoint.md) records observed-threat route comparisons and exact replays.
- [M4 Ridge and Fence checkpoint](docs/development/m4-ridge-fence-checkpoint.md) records matched formation, elevation and cover trials in the playable drill.
- [L01 Mounted Ford checkpoint](docs/development/l01-mounted-ford-checkpoint.md) records matched current variants, exact replays and the 200-warrior workload.
- [L02 Passenger Ferry checkpoint](docs/development/l02-ferry-checkpoint.md) records the round trip, occupied landing and replay checks.
- [L02 Ferry Cargo checkpoint](docs/development/l02-ferry-cargo-checkpoint.md) records the crate delivery trials, combined capacity and cargo replay checks.
- [L02 Reed Shoal checkpoint](docs/development/l02-ferry-route-checkpoint.md) records the loaded channel round trip and turn-clearance checks.
- [L02 Quay Fire checkpoint](docs/development/l02-ferry-fire-checkpoint.md) records hull destruction, atomic evacuation, and retained cargo on the wreck.

Whenever the owner adds or changes a game idea or constraint, update the register and relevant design/backlog entries in the same turn. Preserve deferred ideas and stable identifiers. Record which decisions are provisional and maintain verification evidence when implementing a feature.

## Backlog and Nagare

- [The Markdown backlog](tasks/todo.md) is authoritative. The Nagare project `shieldwall` mirrors its implementation tasks and gates. The feature register and design documents live in Git.
- Match cards by their stable external IDs. Use the Markdown task ID for regular tasks and the milestone ID (`M0` through `M5`) for gates. Copy the milestone heading into the lane. Mirror checked tasks as Done, explicitly deferred tasks as On hold, and other listed open tasks as Accepted unless Markdown records a more specific state. Accepted means the item is recorded for tracking.
- Review relevant Nagare comments and activity when working on the backlog. Record agreed changes in Markdown first, then reconcile the affected cards in the same turn. Use current card versions, preserve comments and activity, and verify the resulting cards. Report any mismatch that remains, including when Nagare access is unavailable.
- Preserve checklist order and checkmarks. Use short checklist labels and link back to full evidence in Git when Nagare's field limits apply. Keep qualified or conditional dependencies in the description and use blocking links for clear prerequisites.

## Development constraints

- The default Git branch is `master`. GitHub repository: `liveweird/shieldwall`.
- Use containers for dependencies, compilation, development servers, asset processing and automated tests. The owner's existing browser is permitted for interactive game rendering and browser-based editing. Obtain explicit approval before installing additional standalone native software.
- Use macOS with the existing desktop browser for interactive play and GPU qualification. Windows work is deferred in [L11](tasks/todo.md#later-milestones).
- Build vertical slices with contract-first APIs and an authoritative simulation. Keep game time, physics, condition, ownership and observation rules consistent. Maintain targeted tests, independent review for substantive changes, and readable documentation.
- Edit `packages/contracts/schema/battle-v1.schema.json` before changing the versioned boundary. Regenerate `packages/contracts/src/generated.ts` with the containerized command in the README. Keep core session and clock modules platform-independent. UI and AI consume faction observations. Node-only diagnostics and replay stay behind their own entry points.
- Initial target is the single-player skirmish sandbox. Follow the milestone dependencies and keep deferred features in the backlog until scheduled.

## Build, test, and CI output

- Save full build, test, and CI logs to files under the ignored `test-results/` directory. When reporting a check, include its outcome, test counts when available, and the log path.
- On failure, return the relevant assertion or error excerpt. Read more of the log when needed to diagnose the failure.
- Use one watcher per CI run. Keep the required checks and their scope while limiting the output returned to the conversation.

## Current verification

- `docker compose run --build --rm tools pnpm verify` runs format, lint, dependency lock, schema drift, asset validation, strict typecheck, the headless suite and build.
- `docker compose --profile format run --build --rm format` applies the configured formatter to the checkout.
- `docker compose run --build --rm browser pnpm test:browser` runs the automated browser suite. The GitHub Actions workflow uses these same two container commands on `master` and retains browser failure artifacts.
- Keep unit, property, schema, session, and integration tests under `tests/`. Use `tests/browser/` for the focused UI/Worker and rendering paths. Use fixed seeds and actual tick-stamped commands for reproducible simulation regressions.
- `docker compose run --build --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts < /dev/null` exports the built-in scenario trace. Use `--tactical` for flat movement, `--chokepoint` for adaptive passage, `--regroup` for structural commands, `--formation` for explicit formation orders, `--spatial` for Rapier movement, `--traffic` for the friendly gate exchange, `--condition` for the equipment and condition drill, `--duel` for the initial melee fixture, `--shieldwall` for group combat and withdrawal, `--morale` for routing and rally, `--skirmish` for the CPU 12v12 battle, `--skirmish-large` for 40v40, `--ranged` for the archery drill, `--ranged-skirmish` for the mixed CPU match, `--perception` for the sight drill, `--perception-skirmish` for the CPU fog skirmish, `--ford` for the terrain CPU battle, `--terrain-sight` for the ridge and woodland drill, `--terrain-traffic` for the two-gate exercise, `--weather` for the rain front, `--weather-ford` for the CPU weather ford, and `--replay` to replay a trace supplied on standard input.
- `docker compose run --build --rm tools pnpm exec tsx packages/simulation/src/skirmishBenchmark.ts` measures complete 12v12 and 40v40 battles over fixed seeds and strategies.
- `docker compose run --build --rm -T tools pnpm exec tsx scripts/qualification/aiMatrix.ts` runs six 100v100 CPU matchups with pairwise fixed seeds, terminal order and force metrics, and exact replay verification. Use `--case gate-cpu` to isolate one match.
- `docker compose run --build --rm tools pnpm exec tsx packages/simulation/src/rangedBenchmark.ts` measures simultaneous volleys at 24/80/200 warriors and the fixed-seed ranged accuracy stations.
- `docker compose run --build --rm tools pnpm exec tsx packages/simulation/src/perceptionBenchmark.ts` measures sight frames, faction memory, full ticks and observation serialization at 24/80/200 warriors with open and covered bow volleys.
- `docker compose run --build --rm tools pnpm exec tsx packages/simulation/src/terrainBenchmark.ts` measures the terrain CPU ford, 80/200-warrior marches and 200-warrior volley. Pass one workload name to isolate it. Pass `weather-200` for the wet march and rainy volley.
- Pass `--fire`, `--fire-wet` or `--fire-night` to the headless runner to export the Ember Meadow drills. Pass `fire-200` to the terrain benchmark to measure a 200-warrior volley with and without active fire.
- Pass `--structures` or `--structures-wet` to record the dry and wet Timber Gate matches. Pass `structures-200` to measure the collider rebuild during a 200-warrior volley.
- Pass `--free-animals` or `--free-animals-hazard` to record the S24 drills with diagnostic animal state. Run `docker compose run --build --rm -T tools pnpm exec tsx scripts/qualification/freeAnimals.ts` to measure the 24-, 80- and 200-actor workloads.
- Pass `--dromedary narrow` or `--dromedary wide` to record Dromedary Yard. Add `--dromedary` to the free-animal qualification command for mixed-species workloads.
- Pass `--listening-yard quiet listen`, `--listening-yard rain approach` or `--listening-yard quiet investigate` to record the first acoustic drill.
- Pass `--sandbox-settings` to the headless runner and pipe in an exported builder setup to record the resulting seeded match.
- Pass `--cliff-hamlet` to the headless runner to record the column ascent and courtyard reformation, or `--cliff-hamlet-skirmish` to record the opening against Hill's CPU.
- Pass `--frankish-estate opening` or `--frankish-estate skirmish` to record the two approaches to the estate or the full CPU battle. Supply an optional seed after the mode.
- Pass `--frankish-archers shared` or `--frankish-archers bow-support` with an optional seed to record the matched Frankish archer skirmishes.
- Pass `--flanking-trial open` or `--flanking-trial sheltered` to the headless runner for the matched flanking trials. Run `docker compose run --build --rm -T tools pnpm --silent exec tsx scripts/qualification/flanking.ts` to sample both openings tick by tick.
- Pass `--cover-route visible`, `--cover-route hidden` or `--cover-route absent` and an optional seed to export the CPU route trial. Run `docker compose run --build --rm -T tools pnpm --silent exec tsx scripts/qualification/coverRoutes.ts` with an optional seed for the matched comparison.
- Pass `--voice-yard clear attempt`, `--voice-yard rain approach`, `--voice-yard screen attempt`, `--voice-yard clear cancel` or `--voice-yard clear interrupt` to record matched Voice Yard exercises.
- Pass `--messenger-gate clear courier`, `--messenger-gate clear compare` or `--messenger-gate guarded courier` to record physical order delivery or interception.
- Pass `--shallow-crossing narrow`, `--shallow-crossing wide`, or `--shallow-crossing single` to record terrain-derived friendly traffic through the ford.
- Pass `--winter-meadow dry`, `--winter-meadow snow`, or `--winter-meadow falling` to record the matched winter drills.
- Pass `--raised-deck` to record the matched ground and platform destinations.
- Pass `--clearance-trial open`, `--clearance-trial posts`, or `--clearance-trial gap` to compare weapon clearance in the matched layouts.
- Pass `--ridge-fence intact`, `--ridge-fence wounded` or `--ridge-fence gap` to record the Ridge and Fence tactical drill.
- Pass `--ferry clear` or `--ferry occupied` to record the passenger ferry round trip, including the guard's move in the occupied-landing case.
- Pass `--ferry-cargo clear` or `--ferry-cargo occupied` to record the cargo delivery and its state through shore and deck transfers.
- Pass `--ferry-route` to record the loaded Reed Shoal round trip around both channel waypoints.
- Pass `--ferry-fire clear` or `--ferry-fire occupied` to record the moored ferry's destruction and evacuation.
- `docker compose run --build --rm tools pnpm exec tsx packages/simulation/src/terrainTrafficBenchmark.ts` measures two interacting gate exchanges and concurrent wing traffic with 200 warriors.
- `docker compose run --build --rm tools pnpm benchmark:physics` runs the wide headless feasibility fixture. Add `--layout column` for the preordered column fixture.
- `docker compose run --build --rm assets pnpm assets:generate` regenerates the owned GLBs in `public/assets`.
- `docker compose up --build -d dev` starts the local preview on port 5173.
- `docker compose --profile preview up --build preview` serves the production bundle at port 4173.
- `bash scripts/qualification/package-static-web.sh <local-commit> <new-output-directory>` builds and verifies a static archive from that commit. [Archive rebuild](docs/development/m4-sandbox-preview.md#rebuild-a-release-archive).
