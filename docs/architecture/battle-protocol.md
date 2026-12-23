# Battle protocol and simulation clock

Status: version 1, command sandbox. See the [schema](../../packages/contracts/schema/battle-v1.schema.json) and [generated TypeScript types](../../packages/contracts/src/generated.ts).

## Boundary and ownership

The authoritative `BattleSession` owns the tick, roster, group revisions, pending orders and command outcomes. `WorkerSession` adapts the same session for browser messages and owns a wall-clock scheduler. Headless tools advance the same session by explicit tick counts. The existing Ford rendering and Rapier experiments remain separate feasibility fixtures. This increment applies group intent. Navigation, character movement and combat are later systems.

JSON Schema 2020-12 is the source of truth for scenarios, commands, outcomes, observations, worker messages and replay files. `json-schema-to-typescript` generates the public TypeScript shapes. Ajv validates unknown input at the boundary with strict validation and no coercion or removal of fields. Semantic validation belongs in the session, because it requires scenario and group state. Invalid schema versions and unknown properties are rejected. Regenerate types in a container and verify the checked-in output in CI. [JSON Schema 2020-12](https://json-schema.org/draft/2020-12), [Ajv schema support](https://ajv.js.org/json-schema), [TypeScript generator](https://github.com/bcherny/json-schema-to-typescript).

## Time, space and identity

- One tick is exactly 1/30 simulation second. Tick zero is the initialized world. Each successful step advances the current integer tick by one. Derive time in seconds from tick / 30.
- Positions use metres, right-handed X/Y/Z with Y up. Ground orders use X/Z. Facing is in radians in `[0, 2π)`, with zero toward +Z and positive rotation toward +X. Arena bounds include their edges.
- A battle ID denotes one session. Entity and group IDs are stable within that battle, with independent identity namespaces. Group revision starts at 1 and represents group membership/ownership changes. Issuing orders preserves revision.
- A living entity has a faction, species profile identifier, applicable capabilities, position and facing. The current `m1-command-v1` ruleset accepts the human profile. Group-movement-capable individuals belong to exactly one same-faction group. Individuals without that capability cannot be members. Later species, mounts and vehicles will extend profiles and association rules.

## Commands

Example move intent against an existing friendly group:

```json
{
  "schemaVersion": 1,
  "battleId": "battle-1",
  "commandId": "order-1",
  "issuerFactionId": "reed",
  "groupId": "reed-line",
  "groupRevision": 1,
  "order": { "kind": "move", "destinationMeters": { "x": 8, "z": 2 } }
}
```

The browser worker binds the player's faction when the battle is initialized. All subsequent requests are validated under that binding. Headless and future AI adapters supply the authorized faction to the same session ingress. Group availability errors are identical for unknown and enemy groups. A move requires an in-bounds finite destination. A hold requires only the group reference. Destination reachability will be validated by the movement system.

| Outcome | Meaning |
|---|---|
| `accepted` | Valid intent queued with authoritative sequence, acceptance tick and scheduled execution at acceptance tick + 1. |
| `executed` | Intent installed on the group at its scheduled tick. Travel and tactical completion are separate future outcomes. |
| `cancelled` | Previously accepted intent cannot execute, for example a newer valid pending order superseded it. |
| `rejected` | Submit-time validation failed. A previously valid pending order and installed intent are preserved. |

The latest valid pending order for a group supersedes its older pending order. Invalid replacements leave the prior order intact. Commands for different groups execute in authoritative ingress sequence at their due tick. Pause permits order planning without advancing the tick.

Idempotency keys are scoped to battle and bound faction. The `commandId` is supplied by the issuer and persists across retries of that intent. An identical payload returns the existing latest lifecycle outcome even after execution, ignoring object property order. A changed payload reusing a key returns `id-conflict` and preserves the original record. Shape errors raise `ContractError` outside the command lifecycle. Semantic rejections return typed outcomes and do not alter gameplay state. Replay diagnostics retain valid submission attempts and their final lifecycle outcomes.

## Worker protocol and observation

Each worker request carries schema version, request ID and discriminated payload. Initialize once with a scenario, battle ID, player faction and initial rate. Subsequent payloads submit commands, change rate, set suspension or request the current observation. Responses echo the request ID where available. Unsolicited frames and terminal command notifications have a null request ID. Invalid messages yield a typed error response. Scheduling controls apply immediately and are independent of gameplay ticks.

Observations are detached, faction-scoped snapshots containing friendly entities and group intents, plus permitted enemy contacts. The initial scenario explicitly uses `all-visible-sandbox` for its training fixture. The `hidden` policy supplies no enemy contacts. These are temporary policies pending terrain- and orientation-aware perception. Enemy command state is excluded from all faction observations.

## Scheduling and overload

The scheduler rounds absolute monotonic wall timestamps to integer microseconds and accumulates integer fractions of a fixed tick. At 1×, 2× and 4× it requests approximately 30, 60 and 120 ticks per wall-clock second when processing keeps up. At 0× no ticks advance. Changing rate or suspension state reanchors the wall clock and discards fractional credit. A long polling gap exceeding 250 milliseconds is treated as suspension, discarding the interval. These are provisional tuning constants.

Each scheduler pulse permits at most eight consecutive ticks. If more are due, whole-step wall-time debt is discarded and overload is reported. The fraction remaining can contribute toward the next tick. There are no skipped gameplay ticks or altered physics time steps. The worker reports requested rate, suspension, pulse step count, elapsed wall time, overload and discontinuity separately from gameplay observations. The eventual tactical UI can aggregate effective elapsed speed from these diagnostics.

## Replay and verification

The replay file includes scenario and ruleset identity, the initial scenario, the seed, simulation behavior revision, tick-stamped submission attempts and lifecycle outcomes, and the final tick. The headless replay adapter validates the schema, verifies metadata and order/tick constraints, resubmits commands through normal session ingress at recorded tick boundaries and compares the resulting trace. Wall-clock rate, delays and hardware measurements are excluded. The initial intent-only session resolves orders deterministically and retains the seed for later simulation mechanics.

Equal-tick tests compare complete faction observations under headless and scheduled operation. Future locomotion, combat, AI and perception tests should use the same path and retain their random seeds and tick-stamped command stream.
