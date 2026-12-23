# M1 — adaptive formation movement checkpoint

Date: 2026-12-23. S09 now includes adaptive formation compression, single-file passage, original-slot reformation and bounded recovery around other warriors. The original intent-only and flat movement rulesets remain replayable.

## Playable training arena

Open the [chokepoint training arena](http://localhost:5173/?mode=command&arena=chokepoint), or navigate there from the tactical sandbox. The Reed side has an eight-warrior line facing a wall with a 1.9 m opening centered at X −7. Select that line, issue a move to X −7, Z −6 and set the battle rate to 4×. The group initially spans 14 m. It feeds into the passage as individual warriors, crosses the opening and reforms on its original offsets on the far side. The HUD shows movement state and formation phase. The regular training arena also uses the adaptive ruleset.

The engine keeps the 30 Hz fixed step and the 1.8 m/s provisional travel speed. Movement constraints apply to each warrior, including while changing formation. The simulation owns the routes and progress, and the renderer represents observations. The [battle protocol](../architecture/battle-protocol.md) specifies the ruleset and observation contract.

## Headless verification

The new fixture is reproducible with the containerized runner:

```sh
docker compose run --build --rm tools pnpm verify
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --chokepoint > battle-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --replay < battle-trace.json
```

The [recorded 3,000-tick trace](benchmarks/m1-adaptive-movement-trace.json) reaches all eight assigned slots at tick 1,000 (33.33 simulation seconds). It replays byte-for-byte, as do the prior [intent-only trace](benchmarks/m1-command-trace.json) and [flat movement trace](benchmarks/m1-flat-movement-trace.json).

The tests verify passage through 1.8 m and perpendicular openings, restoration of exact member slots, per-tick displacement, swept separation and static clearance, rejection of a too-narrow opening, equal-tick state at 1×/2×/4×, stationary warrior detour, stable waiting and resumption when an occupied passage clears, and hold followed by return to the original formation. The 100-versus-100 roster fixture moves a sixteen-warrior two-rank group through the opening while the other warriors hold. It complements the existing independent clear-lane fixture with 200 moving warriors. Independent review identified a blocked preferred reformation lane, prematurely blocked group state and contradictory observation states. Regression checks now cover alternative lanes, aggregate movement during recovery and conditional contract validation.

Containerized `pnpm verify` passed all formatting, lint, dependency, generated contract, asset, type, 58 headless test and production build checks. The full eight-case browser suite passed before the review fixes, and all five game/Worker browser tests passed again after them. The browser test for the chokepoint arena exercises the real Worker, accelerated travel and observed formation phase.

## Remaining work

S09 remains open for broader crowd recovery in complex arrangements, order previews and the spatial/physics adapter. The flat ruleset uses geometric checks. Rapier-backed terrain and physical interaction, elevation, mud and water are subsequent work. The adaptive planner can remain blocked in a crowded approach or on insufficient reformation space, and the CPU commander has yet to coordinate group routes. Individual feeder and exit routes are planned at order execution, so large groups with many static obstacles require additional performance qualification. Formation orders and dynamic group membership are S10.
