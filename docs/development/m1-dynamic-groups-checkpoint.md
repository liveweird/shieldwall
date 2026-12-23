# M1 — dynamic group membership checkpoint

Date: 2026-12-23. S10 now includes atomic split and merge, and S09 includes the first destination preview.

## Playtest

Open the [tactical sandbox](http://localhost:5173/?mode=command) or [chokepoint training arena](http://localhost:5173/?mode=command&arena=chokepoint). Both use the new `m1-dynamic-groups-v1` ruleset. Choose a friendly group, open Manage groups, select a subset of its warriors and issue the split command with a new group name. The group count and revisions change when the battle advances to the execution tick. To merge, select the group to retain and choose another same-faction group as the source. Both operations are available during active pause, with the accepted command visible in the command lifecycle.

The new groups keep their warriors' identities, positions and facing. They hold when regrouped. Movement orders issued afterward use their current membership and newly established preferred formation offsets. The 3D battlefield also marks the selected group's move destination. That marker is driven by the accepted order or authoritative observation and follows the selected group.

## Engine and contracts

The new ruleset uses the existing adaptive movement behavior and adds atomic split and merge commands. The schema distinguishes `CommandOrder` (including structural commands) from the group's active move or hold intent. Source and recipient revisions are revalidated before execution. The retained revision increments exactly once, new groups begin at revision 1, and absorbed IDs cannot be reused. New group IDs use faction-owned creation namespaces so a hidden enemy group cannot be discovered through a creation request. See the [battle protocol](../architecture/battle-protocol.md) for precise command and observation semantics.

## Reproducible headless scenario

Run the new sequence inside the tools container:

```sh
docker compose run --build --rm tools pnpm verify
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --regroup > battle-trace.json
docker compose run --rm -T tools pnpm exec tsx packages/simulation/src/headless.ts --replay < battle-trace.json
```

In the [recorded 12v12 fixture](benchmarks/m1-dynamic-groups-trace.json), the Reed line travels through the gate while two warriors detach from the reserve, advance independently and rejoin it. The split executes at tick 1, detachment movement starts at tick 2, the merge executes at tick 121 and a pending order targeting the absorbed detachment is cancelled as stale at that same tick. The reserve retains its identity at revision 3 and the Reed line completes its passage at tick 1,000. The trace and all three previous rulesets' recorded traces replay byte-for-byte.

## Verification

Containerized `pnpm verify` passed all formatting, lint, dependency, generated contract, asset, type, 71 headless test and production build checks. The new regroup tests verify faction namespaces and ownership, proper membership partitions, idempotency, absorbed-ID tombstones, rejected replacement behavior, mid-passage split, simultaneous commands and stale references, post-regroup movement, wall-spanning merge, fixed-seed generated partition/replay sequences, equal-tick rate equivalence, and rejection under the earlier rulesets. Independent review found no actionable defects in the engine, contract or UI changes. The existing Babylon bundle-size warning remains in the production build output.

All ten containerized Chromium WebGL browser cases passed, including splitting and merging during active pause, authoritative selection and revision changes, stable physical positions, and visible move-marker replacement, group switching, hold and arrival.

## Remaining work

Manual formation commands and changing formation width and facing remain in S10. General group traffic negotiation, path preview and the terrain/physics adapter remain in S09. Group reassignment is virtual and the existing geometric movement planner may report an unreachable destination when a newly merged formation spans an obstacle. The player can detach warriors again or issue a different order. The M1 milestone remains open.
