# M1 — formation orders checkpoint

Date: 2026-12-23. S10 is implemented, including explicit formation width and facing, with complex movement recovery tracked in S09.

## Playtest

Open the [tactical sandbox](http://localhost:5173/?mode=command) or [chokepoint training arena](http://localhost:5173/?mode=command&arena=chokepoint). Both use the new `m1-formation-orders-v1` ruleset. Select a friendly group and open **Formation** under the orders panel. Choose Column, Line or a custom number of files per rank. Set facing in degrees (0° along +Z, 90° along +X), then issue **Form formation**. The simulation initializes paused, so advance time to execute the order and observe the group physically reforming at its current centroid. Group details show the preferred width and facing, command lifecycle, movement result and formation phase.

Orders use a provisional one-metre center spacing. This resolves formation movement, with period-specific shieldwall spacing, pace, stance, weapon handling and leadership effects scheduled for subsequent combat and character-condition work. Once a formation completes, subsequent movement uses the assigned offsets and returns to the preferred facing on arrival.

## Reproducible headless scenario

The formation fixture runs the ordinary 12v12 chokepoint arena. The Reed line forms a column, moves through the gate, forms a line, rotates its facing and reforms in three files. The interactive training controls use the same fixed-tick simulation through the browser Worker.

The [recorded 1,400-tick trace](benchmarks/m1-formation-orders-trace.json) finishes the final three-file formation at tick 960, with a centroid of (−7, −9) m and all eight members facing 45°. This is beyond the gate from their original position. It replays byte-for-byte, as do the four previous rulesets' recorded traces.

```sh
docker compose run --build --rm tools pnpm verify
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --formation > battle-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --replay < battle-trace.json
```

## Implementation

The formation planner is independent of the renderer and clock. It calculates centered slots for complete and incomplete ranks, uses deterministic minimum squared-distance assignment and validates simultaneous relative swept character discs. It first plans direct synchronized interpolation, and attempts a single bounded radial expansion when groupmate separation needs extra space. The duration of each phase is derived from its longest member path and fixed per-tick travel limit. The session commits the full batch only when static, same-group and external collision checks all pass, with no partial formation step. See the [battle protocol](../architecture/battle-protocol.md) for precise command, facing, movement and preference semantics.

## Verification

Containerized `pnpm verify` passed all formatting, lint, dependency, generated contract, asset, type, 91 headless test and production build checks. The new planner and session tests cover stable minimum-cost assignment, centered partial ranks, quarter/half turns, tiny exact arrivals, bounded expansion, static rejection, individual speed and swept separation, external occupied-path retry, hold/replacement movement, regroup during reform, explicit column travel through the gate, a 100-warrior formation in open ground, equal-tick rate equivalence, and deterministic replay. Independent review found a mismatch between native and custom facing input precision. The controls now accept fractional degrees and map 360° to 0°, with a browser regression for both.

All eleven containerized browser cases passed before that input adjustment. The formation browser case passed again after it, including the fractional and boundary input regression. The production build continues to report the known Babylon engine chunk size warning.

## Remaining work

Complex obstacle-aware formation planning, crowd detours and navigation/performance qualification remain in S09. The bounded reformation planner can report no route in constrained assembly space. The M1 sandbox uses flat geometric collision checks; Rapier integration and terrain elevation are still planned. The user can issue another formation, move elsewhere, hold, or regroup. Combat, morale, stamina, leadership, historical equipment and perception remain later work packages.

## Row count and wedge

For a selected on-foot group, open **Formation** and enter **Rows** to distribute the warriors across that depth. Editing **Files per rank** returns to width-based layout. **Wedge** chooses a narrow front with wider ranks behind it. Adjust its row count or facing before choosing **Form formation**. The existing formation order moves warriors into the assigned places with the normal collision and movement checks. The group uses those places as its preferred layout for subsequent movement. [Historical design](../design/shieldwall.md#rank-depth-and-the-infantry-wedge)

The browser follows eight warriors into five rows, then into a centered three-rank wedge. It checks that a subsequent directed move keeps the wedge and updates the formation editor’s bearing. Focused simulation and contract tests exercise deterministic placement, exact replay, rejection of mounted groups, and a casualty that leaves the surviving warriors in place. Container verification passed all 1,238 tests across 192 files and built the production bundle. See `test-results/keyboard-and-formations/formation-final.log`, `test-results/exact-formation-focused.log`, and `test-results/keyboard-and-formations/verify.log`.
