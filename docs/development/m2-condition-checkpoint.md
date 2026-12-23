# M2 — equipment and character condition checkpoint

Date: 2026-12-24. This increment introduces S11 and the `m2-condition-v1` ruleset.

## Playtest

Open the [condition training sandbox](http://localhost:5173/?mode=command). Both 12-warrior factions carry a mix of one-handed spears, swords and axes and round shields. The Reed reserve contains four initially tired warriors, including one with a leg wound and one with an arm wound. Select the reserve, inspect the readiness panel and issue a move of several metres. The group travels at the pace its members can sustain. Stamina decreases during movement and recovers when the warriors rest. The wounds and resulting impairments persist. The separate chokepoint and traffic training arenas retain their M1 movement rules for those navigation drills.

Weapon meshes follow the observed loadout, using the existing original stylized asset kit. The selected friendly group's readiness includes stamina, wounded members and pace. Individual inspection shows equipment, stamina, wound location and severity, movement and handling.

## Simulation

The new contract carries weapon and shield profile references and individual condition. The initial catalogue uses historical artefact evidence for dimensions and records reconstruction and gameplay assumptions, with physical units and validation. See [equipment and condition design](../design/equipment-and-condition.md).

The authoritative fixed-tick session derives each warrior's movement budget before moving anyone. Rigid translation and staged yielding use the slowest group member's available pace. Adaptive passage and recovery respect individual pace. Synchronized formation changes share a progress fraction limited by each warrior's path distance and movement budget. Actual accepted travel determines stamina expenditure, followed by stationary recovery when appropriate. The condition model uses persistent wound records with body region, type and normalized severity. Weapon and shield handling factors provide the foundation for S12 contact mechanics. Exact condition remains a friendly observation. Visible enemy equipment follows contact visibility.

## Reproducible evidence

The [500-tick trace](benchmarks/m2-condition-trace.json) advances the Reed line and reserve, then holds the reserve at tick 251. All eight line warriors expend stamina on travel. At tick 500 reserve warrior Reed-9 has recovered from 0.58 initial stamina to approximately 0.67 after movement and rest, with the original leg wound unchanged. The Reed line remains in motion at that snapshot.

```sh
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --condition > battle-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --replay < battle-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/spatialBenchmark.ts --condition
```

The condition-aware clear-lane benchmark equips 200 independently grouped warriors with a representative mix of weapons and shields. It advances each 12 m over 300 ticks, including recovery after arrival. One warm-up run is followed by 900 measured ticks across three runs. All 200 arrive, minimum final spacing is 0.75 m, and the final run records 44,602 Rapier casts and 89,204 endpoint-overlap checks. The container measured mean 2.80 ms, p50 3.51 ms, p95 4.29 ms, p99 5.15 ms and maximum 9.02 ms. This measurement covers the condition-aware movement workload.

## Verification

Containerized `pnpm verify` passed formatting, lint, dependency, generated contract, asset, strict type, 153 headless tests and production build checks. The new domain and session tests cover catalogue validation, monotonic fatigue/load/wound effects, bounded recovery, persistent localized wounds, individual movement budgets, atomic synchronized reformation and occupied retry, dense passage and friendly traffic under differing condition, regroup preservation, visible equipment and hidden condition, and equal-tick Worker/replay at 1×/2×/4×. All eight recorded battle traces reproduced byte-for-byte.

The 14 browser cases passed across the final command suite and the unchanged rendering prototype suite. The condition drill checks real Worker exertion, rest, persistent wounds, acknowledged pause and individual equipment. Visual inspection of the condition drill confirmed the observed equipment silhouettes and readiness panel. The desktop sidebar now scrolls independently to keep the battlefield available while inspecting readiness and issuing orders. The existing camera, selection and navigation behaviors were retained. Independent review found no substantive core blockers. The build retains the existing Babylon chunk-size warning.

## Remaining work

S12 introduces weapon contact, shield interaction, strike timing and generation of wounds from actual impacts. Bleeding progression and inability to fight or move due to critical injury require the combat-condition lifecycle. Load and fatigue coefficients, weapon reach and handling, armour and animation contact require continued calibration. The current stylized modular meshes will need contact-geometry alignment with the physical weapon and shield profiles during melee and asset refinement. The initial ruleset retains a positive reduced movement pace at zero stamina. Critical trauma behavior is part of S12. Later work adapts the condition model to terrain, weather, leadership and morale, along with historical asset refinement.
