# L13a Formation Contact checkpoint

Open [Formation Contact](http://127.0.0.1:5173/?mode=command&arena=formation-contact). Compare open and constrained frontage with **Local steps** and **Fixed places**. For the relief trial, choose **Wounded flank**, issue **Engage nearby** and inspect the two warriors on that file. **Wounded flank with blocked relief** uses the same group with a post beside it.

Formation Contact uses a separate battle ruleset, `l13-formation-contact-v1`. Its Engage orders allow each warrior to take short steps from an assigned anchor in response to opponents that warrior can see. Footwork uses 43% of the warrior's current movement allowance and stays within 0.7 m of the anchor. Hold ends the footwork. Move uses the actual formation positions at the order boundary.

A pressured shieldwall front warrior can rotate out when stamina falls below 0.34 or a leg wound reaches severity 0.23. A steady reserve with at least 0.65 stamina must occupy the same file behind the front. The pair waits for any committed strike to resolve. If a bypass is clear, the front warrior steps sideways, the reserve fills the frontage, and the original front warrior moves to the reserve's anchor. The 0.76 m bypass, 80% pace allowance, and 300-tick deadline are provisional.

Each step uses terrain clearance, swept capsule separation and condition-based pace. Neither warrior starts a new strike during the exchange. A completed exchange swaps the two anchors. Incapacitation, rout or a deadline rebases the engaged pair on their actual positions. Hold or Move clears the exchange and leaves the next order in control of the positions already occupied.

## Matched trials

The `open` and `posts` layouts measure bounded footwork with and without constrained frontage. Pass `fixed` to run a stationary control. The `relief` layout gives Reed's outside front warrior a leg wound and a fresh reserve. The reserve reached the front at tick 44 and the anchors swapped at tick 91, when the wounded warrior reached the rear anchor at z = −1.02 m. By tick 240 the fresh warrior was fighting from the new frontage. The `relief-blocked` layout uses the same pair with a post in the outside bypass and an occupied inside file. The reserve remained at z = −1.02 m.

Pass `interrupt` after the `relief` layout to submit Hold at tick 20. Both positions remain where the interrupted order left them. The focused tests also verify a Move interruption and the rout, incapacity and deadline boundaries.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --formation-contact relief </dev/null
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --formation-contact relief-blocked </dev/null
docker compose run --build --rm -T tools pnpm --silent exec tsx packages/simulation/src/headless.ts --formation-contact relief interrupt </dev/null
```

All three trial traces matched across export and replay. A Clearance Trial trace from the checkout's parent commit also matched the current engine byte for byte. The replay logs are in `test-results/l13a-relief*-replay.log` and the compatibility runs are in `test-results/l13a-legacy-*.log`.

## Dense qualification

The matched dense exercises process 200 warriors for 360 authoritative ticks. The measurement times `advanceTicks(1)` and keeps replay verification outside the timing sample. Both full traces passed exact replay.

| Ruleset behavior | Mean tick | p95 tick | Maximum tick |
| --- | ---: | ---: | ---: |
| Fixed control | 4.20 ms | 6.04 ms | 26.77 ms |
| Local contact and relief | 10.40 ms | 18.12 ms | 33.40 ms |

These samples cover the containerized simulation. Browser pacing and sustained 4× pacing require their own measurements.

```sh
docker compose run --build --rm -T tools pnpm --silent exec tsx scripts/qualification/formationContact.ts </dev/null
```

The timing records are in `test-results/l13a-dense-measurement.ndjson`. The focused test log is in `test-results/l13a-relief-final-focused.log`.

## Player-controlled combat formation

During **Engage nearby**, directly controlled infantry may **Preserve formation** or **Engage at will**. At will permits local steps and sidesteps toward personally perceived opponents, using the same fixed-tick movement checks and melee rules. The first tuning limits the approach to 2.4 m from the warrior’s position at the start of the engagement or policy change. Ability to engage, weapon readiness, terrain and nearby bodies still govern the movement. Preserve and Hold stop this footwork at the current positions. An explicit formation order is needed to assemble the group again. [Combat formation design](../design/shieldwall.md#combat-formation-preference)

A matched reserve spearman stayed in rank and inflicted no wounds with Preserve. With Engage at will, the spearman took checked steps around the ally ahead and wounded the opponent. Other focused cases verify a nearby target behind an opaque screen, choosing an open opponent when low cover blocks the nearer one, and exact replay. The browser check changes the policy during an existing Engage order in Frankish Estate Archers. Full container verification passed 1,262 tests and built the production bundle. See `test-results/combat-formation-current.log`, `test-results/combat-formation/browser-final.log`, and `test-results/combat-formation/verify.log`.
