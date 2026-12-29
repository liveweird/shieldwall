# M1 — tactical movement checkpoint

Date: 2026-12-23. S08 is implemented. The 12v12 command sandbox now has an observation-driven 3D battlefield and the first flat movement implementation of S09.

## Playtest

Start the containerized dev server with `docker compose up --build -d dev` and open [the tactical arena](http://localhost:5173/?mode=command) in an existing browser. The simulation initializes paused. Select a group in the roster or a warrior on the battlefield. Right-click ground or enter coordinates to order a move. Hold stops a group. Space toggles pause. The clock and command lifecycle are visible alongside each group's centroid and movement status.

Drag left to orbit the camera, drag right to pan and scroll to zoom. Overlook frames the whole arena, Focus group frames the friendly group and Close inspection frames the selected individual or group. Camera movement during pause is independent of simulation state. Ground and rectangular obstacle meshes participate in camera collisions. On the development Mac, the scene was visually inspected in Firefox with the automatic graphics backend selection. Automated Chromium tests use WebGL 2 for predictable container execution.

Click the battlefield or tab to it for keyboard camera control. **W/A/S/D** pan relative to the view. **Q/E** orbit left and right. The default arrow keys orbit, and Ctrl with the arrow keys pans. Moving focus to another control or switching away from the tab releases held keys.

The keyboard browser check verifies all six key directions, focus on click, release on focus change and a stable paused tick, with no battle commands issued. See `test-results/keyboard-and-formations/browser-final.log`.

The original stylized rigged models, side colors, spears and shields are visible, with directional lighting, shadows and group selection rings. The scene uses actual friendly observations and permitted enemy contacts. The [hidden-contact fixture](http://localhost:5173/?mode=command&vision=hidden) exposes a smaller observed roster. Terrain-, direction- and weather-dependent perception is still planned. The 200-character rendering feasibility test remains a separate M0 fixture, and performance qualification of the authoritative battlefield at that scale is open.

## Movement and replay evidence

The new ruleset uses metres, a fixed 30 Hz tick, a provisional 1.8 m/s group speed, rectangular static obstacles, fixed member offsets and swept character-disc separation. Command execution installs a route or reports a blocking condition. Occupied paths retry as other groups move. The browser and headless runner share the same implementation. See the [battle protocol](../architecture/battle-protocol.md) for precise semantics.

The [600-tick recorded trace](benchmarks/m1-flat-movement-trace.json) includes a 24-character training skirmish with a rectangular wall. Two orders are accepted at tick zero and executed at tick one. The eight-member line reaches (-7, -6) around the wall at tick 316. The four-member reserve reaches (-5, 20) at tick 100. The opposing group holds. The trace includes final observations for both factions.

The new trace and [original command trace](benchmarks/m1-command-trace.json) both replay byte-for-byte through the normal headless entry point. To reproduce the movement fixture, run:

```sh
docker compose run --build --rm tools pnpm verify
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --tactical > battle-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --replay < battle-trace.json
```

Simulation coverage includes obstacle detours, impossible routes, occupied-path recovery, bounded speed, member spacing, initial geometry validation, equal-tick movement across rates, replay tampering and a 200-warrior fixture of independent groups translating through clear lanes with measured separation. Independent review identified initial static clearance and camera penetration concerns, addressed in the validation and camera collision setup.

Containerized `pnpm verify` passed all formatting, lint, dependency, generated contract, asset, type, 49 headless test and production build checks. The production build reports the shared Babylon engine chunk size warning, also present in M0.

All seven browser cases passed across the complete suite and a focused tactical rerun after refining the zoom assertions. The tactical tests check wheel zoom at strategic and close ranges, orbit and pan gestures, static camera clearance, actual mesh selection, real ground picking, unchanged paused positions and ticks, superseded orders, accelerated formation arrival and absence of enemy figures when contacts are withheld. The earlier cases cover the original 200-character rendering fixture, benchmark export, worker command flow and browser visibility transitions.

## Remaining work

S09 continues with formation compression and reformation through chokepoints, dynamic detours, individual movement, route previews and the spatial/physics integration. The current rigid-offset model cannot compress to fit narrower passages or autonomously maneuver around another stalled group. S10 adds changing formation and group membership. Combat, equipment condition, stamina, morale, leadership, AI and terrain-dependent perception remain in subsequent work packages. See the [implementation backlog](../../tasks/todo.md).
