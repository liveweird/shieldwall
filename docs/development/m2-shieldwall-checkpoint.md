# M2 — shieldwall combat checkpoint

Date: 2026-12-24. S13 introduces the `m2-shieldwall-v1` ruleset.

## Playtest

Open the [shieldwall drill](http://localhost:5173/?mode=command&arena=shieldwall). Both 12-warrior factions have an eight-warrior spear shieldwall and a four-warrior reserve. The Hill line starts engaging, and the Reed line is holding. Issue Engage nearby to fight, then use Hold position to halt new attacks. To withdraw while retaining the Hill-facing bearing, enter destination X 0, Z 3.5 and choose Withdraw facing held. Use Focus group or Close inspection to examine braced shields, combat impacts and formation spacing. To form the reserve into its own wall, select Reed reserve, expand Formation, choose the Shieldwall preset and issue Form formation.

Braced shields are indicated in the selected-group count and the rendered guard pose. The individual readiness panel reports the selected warrior's brace, condition and wound state. The combat log gives observed hit, block, miss and obstruction feedback. Restart shieldwall drill starts a fresh seeded match. All-visible contacts and an authored opposing engagement order are used in this training arena.

## Simulation

The new contract carries the optional shieldwall formation stance, validated initial formation, a withdrawal style on move orders, and the derived brace observation. The stance-specific slots use a 0.75 m lateral pitch. Each shield is still an individual finite physical disc. The braced pose moves it forward and to the shield side, and the weapon arc is anchored to the formation bearing. A neighbour can intercept a strike's physical path. Guarded withdrawal uses existing checked movement with the individual condition-based allowance halved, preserving each member's facing during every accepted move. The line can compress through a narrow passage, with bracing restored after it settles. A casualty leaves an actual gap and interrupts the affected group's combat intent. The surviving group may reform with a new command. See the [shieldwall design](../design/shieldwall.md) for precise behavior and parameters.

## Reproducible evidence

The [240-tick trace](benchmarks/m2-shieldwall-trace.json) starts engagement of the Reed wall and a reserve formation change at tick 1. The reserve settles into shieldwall spacing at tick 7. The Reed wall begins withdrawing at tick 31 and reaches Z 3.5 at tick 141 with facing held. The recent event stream contains 22 shield blocks, six misses and four obstructions. All three commands execute. The earlier duel remains independently replayable.

```sh
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --shieldwall > battle-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --replay < battle-trace.json
```

## Verification

Domain and integrated tests cover physical contact with front, flank, empty gap and neighbouring shield, bracing eligibility, anchored targeting, stance-specific formation spacing, order validation, checked reformation, guarded and normal movement, withdrawal cancellation, casualties and gap closure, and hidden-contact and equal-tick Worker/replay behavior. The opposing friendly gate exchange exercises half-pace and preserved bearings through traffic staging, adaptive passage and reformation with real Rapier queries.

Containerized `pnpm verify` passed all formatting, lint, dependency, generated contract, asset, strict type, 190 headless tests and production build checks. The complete 16-case browser suite passed, and the shieldwall browser case passed again after the independent-review targeting correction. All ten recorded battle traces reproduced byte-for-byte; the corrected targeting rule produced the same S13 trace. Independent review identified a braced warrior choosing a nearer out-of-strike-arc flank contact ahead of a reachable frontal opponent. The acquisition filter now excludes that flank contact before distance ordering, with a specific regression and independent follow-up review. Visual inspection confirmed the adjacent raised shields and guarded withdrawal poses. The existing Babylon chunk-size build warning remains.

## Remaining work

S14 adds leadership and the morale lifecycle. S15 adds commander-level AI, tactical pursuit and disengagement decisions and battle outcome. The guard pose and strike model remain representative analytical approximations, and historical formation parameters require calibration with larger matches. Directional visibility, armour and more detailed contact animation follow the existing backlog.
