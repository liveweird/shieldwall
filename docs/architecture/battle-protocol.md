# Battle protocol and simulation clock

Status: version 1, command, flat and adaptive movement, dynamic groups, formation orders, static Rapier collision, friendly traffic, equipment/condition and melee sandbox. See the [schema](../../packages/contracts/schema/battle-v1.schema.json) and [generated TypeScript types](../../packages/contracts/src/generated.ts).

## Boundary and ownership

The authoritative `BattleSession` owns the tick, roster, group revisions, pending orders, command outcomes and movement. `WorkerSession` adapts the same session for browser messages and owns a wall-clock scheduler. Headless tools advance the same session by explicit tick counts. The tactical renderer consumes faction observations and submits orders through the worker. The Ford rendering and earlier physics benchmarks remain separate feasibility fixtures. The current tactical ruleset shares a static Rapier adapter between Worker and headless execution.

JSON Schema 2020-12 is the source of truth for scenarios, commands, outcomes, observations, worker messages and replay files. `json-schema-to-typescript` generates the public TypeScript shapes. Ajv validates unknown input at the boundary with strict validation and no coercion or removal of fields. Semantic validation belongs in the session, because it requires scenario and group state. Invalid schema versions and unknown properties are rejected. Regenerate types in a container and verify the checked-in output in CI. [JSON Schema 2020-12](https://json-schema.org/draft/2020-12), [Ajv schema support](https://ajv.js.org/json-schema), [TypeScript generator](https://github.com/bcherny/json-schema-to-typescript).

## Time, space and identity

- One tick is exactly 1/30 simulation second. Tick zero is the initialized world. Each successful step advances the current integer tick by one. Derive time in seconds from tick / 30.
- Positions use metres, right-handed X/Y/Z with Y up. Ground orders use X/Z. Facing is in radians in `[0, 2π)`, with zero toward +Z and positive rotation toward +X. Arena bounds include their edges.
- A battle ID denotes one session. Entity and group IDs are stable within that battle, with independent identity namespaces. Group revision starts at 1 and represents group membership/ownership changes. Issuing orders preserves revision.
- A living entity has a faction, species profile identifier, applicable capabilities, position and facing. The current rulesets accept the human profile. Group-movement-capable individuals belong to exactly one same-faction group. Individuals without that capability cannot be members. Later species, mounts and vehicles will extend profiles and association rules.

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

The browser worker binds the player's faction when the battle is initialized. All subsequent requests are validated under that binding. Headless and AI adapters supply the authorized faction to the same session ingress. Group availability errors are identical for unknown and enemy groups. A move requires an in-bounds finite destination. A hold requires only the group reference. Reachability is evaluated when the move executes under the movement ruleset.

| Outcome | Meaning |
|---|---|
| `accepted` | Valid intent queued with authoritative sequence, acceptance tick and scheduled execution at acceptance tick + 1. |
| `executed` | Intent installed on the group at its scheduled tick. The movement state reports subsequent progress, arrival and blockage. |
| `cancelled` | Previously accepted intent cannot execute, for example a newer valid pending order superseded it. |
| `rejected` | Submit-time validation failed. A previously valid pending order and installed intent are preserved. |

The latest valid pending order for a group supersedes its older pending order. Invalid replacements leave the prior order intact. Commands for different groups execute in authoritative ingress sequence at their due tick. Pause permits order planning without advancing the tick.

Idempotency keys are scoped to battle and bound faction. The `commandId` is supplied by the issuer and persists across retries of that intent. An identical payload returns the existing latest lifecycle outcome even after execution, ignoring object property order. A changed payload reusing a key returns `id-conflict` and preserves the original record. Shape errors raise `ContractError` outside the command lifecycle. Semantic rejections return typed outcomes and do not alter gameplay state. Replay diagnostics retain valid submission attempts and their final lifecycle outcomes.

## Dynamic group membership

The `m1-dynamic-groups-v1` ruleset accepts split and merge commands alongside move and hold. It uses adaptive movement from the preceding ruleset. Earlier rulesets reject regroup commands with `unsupported-order` and retain their prior replay behavior. `CommandOrder` includes structural commands, while the group's installed `activeOrder` describes the ongoing movement, hold or formation intent supported by its ruleset.

The primary `groupId` and `groupRevision` in each command refer to the group whose identity is retained. A split order has `kind: "split"`, nonempty unique `memberIds` forming a proper subset of the primary group's current roster, and `newGroupId`. A merge order has `kind: "merge"`, `sourceGroupId` and `sourceGroupRevision` for a distinct group of the same faction. The source group is absorbed in its entirety.

When a split or merge executes, the retained group's revision increments once. A newly created group begins at revision 1. The source group of a merge is removed. Member order remains stable when partitioning, and a merge appends the absorbed members in their existing order. The affected groups stop on the execution tick, preserve every individual's world state and identity, and record new formation offsets around their actual centroids. Each resulting group has a holding intent and movement state associated with the structural command. No warrior changes position as a direct consequence of regrouping.

Commands reference the authoritative membership and revisions at submission time. Pending orders targeting the same primary group supersede earlier valid primary orders. A merge source is an additional validated reference and does not reserve the source group. At execution, commands are revalidated in acceptance sequence. An earlier structural command may remove a group, change its revision or claim a proposed ID, causing a later accepted order to be cancelled with `stale-group`. Orders already executed earlier in the same tick remain executed, with affected travel stopped by the structural command before movement advances. A new group can receive commands after its creation is observed.

Dynamic group observations expose the faction's `groupCreationPrefix` (`detachment-0-` or `detachment-1-`, according to initial faction order). Clients append a nonempty identifier suffix and submit the full ID. Initial groups in the new ruleset cannot occupy either reserved namespace. Each faction can use its own namespace only. IDs are consumed on successful creation and cannot be reused after absorption. Unknown, opposing-faction and otherwise unavailable creation IDs share the `group-id-unavailable` rejection. Source and primary ownership checks preserve the existing `recipient-unavailable` semantics. This prevents creation requests probing hidden enemy group existence.

Regrouping can produce a formation footprint that spans a static obstacle because regrouping itself has no physical motion. Later move planning still uses swept collision checks, and may report `blocked/no-route` if its adaptive route or assembly space is insufficient. Individual movement across arbitrary crowded or disconnected terrain remains planned.

## Explicit formation orders

The `m1-formation-orders-v1` ruleset adds `form` while retaining the dynamic-group and adaptive movement behaviors. Earlier rulesets reject formation commands with `unsupported-order`. A form order specifies `formation.filesPerRank` (an integer from one through the group's current member count) and `formation.facingRadians` (the established right-handed facing convention). A single file creates a column and the full member count creates one line. Intermediate file counts create multiple ranks. Wider-than-roster requests receive `invalid-formation`.

At execution, a formation order stops the previous travel plan and captures the actual group centroid. The planner uses one-metre center-to-center spacing (provisional), centers incomplete ranks and subtracts the mean of all occupied slots to preserve the centroid. It rotates those slots using the desired forward and lateral vectors. A deterministic minimum squared-distance assignment matches warriors to slots. The original member order and group revision remain intact.

The planner first checks synchronized straight-line interpolation between current positions and assigned slots. If groupmate separation is insufficient, it can attempt one bounded radial expansion followed by interpolation. Each phase is validated against static geometry and simultaneous relative swept-disc separation. Every step uses the existing 30 Hz clock and maximum 1.8 m/s speed for an individual. The session accepts all proposals for a tick atomically after checking static clearance, same-group relative sweeps and the positions and accepted sweeps of other warriors. If an external warrior occupies the required space the group waits, reports occupied blockage, and retries without partial movement.

`ObservedGroup.formation` records the installed preferred formation specification. `activeOrder` identifies the requested form and movement reports `reforming` during the change. The group reaches `arrived` only after all assigned slots are filled, at which point each warrior faces the requested direction. Subsequent travel preserves preferred offsets and restores the preferred facing on arrival. Hold stops the active change and retains the installed preference. A replacement move can reform toward the same assigned offsets from actual positions, including when a prior form was interrupted. Split and merge recapture actual offsets and clear explicit formation preferences for the resulting groups.

If the bounded planner cannot find a collision-safe formation change in the available space, the order executes with `blocked/no-route`, retains the previous preferred formation and leaves the current positions in place. The player can issue a different width, facing or move order. Complex obstacle-aware formation rearrangement remains part of S09.

Under `l15-reorientation-v1`, `reorient` accepts a single `facingRadians` bearing. The authoritative session rotates the actual positions around their centroid and keeps member assignment, current spacing, formation stance and the standing engagement setting. Movement reports `moving`, `blocked` with `no-route` or `occupied`, or `arrived`. The group remains at its last safe bearing until the next clear step or replacement order. `ObservedGroup.formation` carries the committed bearing when a formation is defined, and `activeOrder` carries the target while the order remains active. Earlier rulesets reject `reorient` as `unsupported-order`. The first trial supports infantry on the ground heightfield.

## Formation movement

The `m1-flat-movement-v1` ruleset adds flat ground (Y = 0), arena boundaries and rectangular obstacles with stable IDs and visual heights. Initial arena coordinates are limited to ±10,000 m, with unique obstacle IDs, valid formation footprints, separated warriors and static clearance. The legacy `m1-command-v1` ruleset retains its original intent-only behavior.

Each group moves its centroid at up to 1.8 m/s (0.06 m/tick) while preserving initial member offsets. Routes use a deterministic visibility graph over inflated obstacle bounds. Every proposed step checks individual swept discs of radius 0.32 m, arena bounds and static obstacle clearance (an additional 0.05 m). Groups are evaluated in stable ID order with separation checks against stationary and moving warriors. Unreachable destinations report `blocked` with `no-route`; occupied paths report `blocked` with `occupied` and retry on subsequent ticks. Replacing the order recalculates the route, and hold stops the group.

Friendly group observations expose an optional `movement` with `holding`, `moving`, `arrived` or `blocked`, a `changedTick`, associated command ID and reason where applicable. These states distinguish accepted command execution from arrival.

The `m1-adaptive-movement-v1` ruleset extends this flat geometry with an adaptive passage mode. The group preserves its original member offsets by identity, including across hold and replacement orders during passage. A destination still represents the desired formation centroid. Arrival requires each warrior to reach the original assigned slot at that destination. Movement uses the same fixed tick and per-warrior speed limit, including while feeding into a passage, crossing it and reforming at the far side.

When a rigid route exists and the members occupy their preferred offsets, the adaptive planner uses it. Otherwise it can route individuals directly where static clearance allows, or admit warriors into a shared single-disc path in deterministic feeder-distance and ID order. A lateral fan-out and staged final approach provide room for individual reformation. Every accepted individual sweep checks all other warriors' tick-start positions and accepted sweeps, including groupmates. The 0.75 m entry spacing target and the 0.32 m collision radius are provisional.

An occupied rigid route can switch to individual movement after 30 stalled ticks. Individual feeder and exit movement can try bounded lateral detours around nearby external blockers. A shared passage queues warriors until occupied space clears. Detour evaluation is limited to one recovery search per simulation tick across all groups, and repeated attempts against unchanged blockers are bounded. Movement retries remain subject to normal swept collision checks. Under the earlier adaptive rulesets, opposing groups could stall on a shared centerline. Large formations in insufficient assembly space, automatic formation rotation and generalized traffic negotiation remain open.

The optional movement `phase` reports `compressing`, `traversing` or `reforming` during an adaptive passage. It remains optional for legacy and rigid movement and is cleared on hold or arrival. Blocked movement requires a reason. Static `no-route` blockage has no phase, and `occupied` blockage may retain its phase. Occupied blockage describes a group that has stopped progressing, while a group with members still progressing reports movement. Status, reason and phase changes update `changedTick`. Internal paths and the identities of occupying warriors are private simulation state.

The tactical destination marker represents an accepted pending move or the currently installed move of the selected friendly group. The route preview estimates a rigid formation-width route from current friendly positions and observed static terrain, and may fall back to a single-file centerline. The draft can be previewed while paused. The estimate does not use contact data, other groups, or private routes and can differ from actual occupied-space movement and reformation. It has no navigation or collision authority.

## Static spatial adapter

The `m1-rapier-spatial-v1` ruleset inherits formation orders, dynamic groups and adaptive movement. The session requires an explicitly supplied static spatial factory. Both browser Worker and headless entry points initialize the same Rapier WebAssembly runtime and supply the same adapter. The initialized session owns a static collision world with fixed cuboids matching arena obstacle footprints and heights. The world is freed when the session is disposed. Earlier rulesets retain their original analytical collision behavior and replay identities.

For movement and synchronized reformation, each candidate warrior step must satisfy the existing conservative planar swept-disc clearance rule and pass a Rapier continuous upright capsule cast with endpoint-overlap checks. The capsule uses the provisional 0.32 m radius and 1.8 m height. Zero displacement uses an intersection query. The route graph and the dynamic relative swept-disc separation policy remain analytical. Movement casts are limited to the actual per-tick displacement, up to 0.06 m, and the planar clearance includes the existing 0.05 m safety distance from obstacles. The adapter exposes privileged query counters for headless diagnostics, excluded from observations and replay traces.

The geometry is currently flat ground with immutable rectangular solids. Elevation, water, dynamic structure removal, more complex obstacle geometry and species-specific shapes remain planned.

## Dense passage and friendly traffic

The `m1-crowd-movement-v1` ruleset inherits all Rapier movement and formation behavior. Adaptive movement uses a feeder start up to 0.75 m along the static route and prefers outward final approach lanes for members assigned to the corresponding side. This avoids compression stalls at a densely occupied centroid and reduces obstruction by warriors occupying their final slots. The passage remains a single deterministic spine that can traverse multiple successive openings.

The session recognizes provisional rectangular shared-route openings up to 4 m wide between overlapping obstacle faces. When friendly groups have opposing movement intents through the same recognized opening, it may reserve the opening for a group already occupying the throat, otherwise the closer group, using its stable group ID as the equal-distance tiebreaker. An aligned yielding group can retreat to its approach side, then translate to a pocket outside the crossing group’s destination footprint. The complete staging translation is checked against static terrain and friendly positions. Each actual step also obeys normal Rapier/static and dynamic swept-disc checks. The group retains its original move destination, member offsets and command identity. The winner waits while the loser stages. The loser waits until the winner reaches its original destination, then replans from its actual position while the reservation continues to hold other approaches until the resumed group arrives. Parking never reports arrival. A failed stage or stalled encounter releases the reservation and resumes normal collision-safe movement. If immediate sidesteps are physically blocked, the new ruleset can attempt a bounded backstep, lateral move and statically routed continuation around nearby occupants. Other friendly approaches may wait while the reservation is active.

The reservation is private and keyed to the installed move orders and group identities. Hold, replacement and structural changes remove stale reservations when they execute. The unaffected yielding group replans from actual positions. Planning uses static geometry and friendly positions and intents. Opposing factions do not coordinate this way. Hidden enemies can block actual movement through the authoritative collision policy. The terrain-only route preview remains independent of reservations. The previous six rulesets retain their original behaviors and replay identities.

Complex traffic across interacting openings, groups that meet after losing their alignment, alternative assembly space and higher-order route costs remain scheduled for navigation qualification (S18a).

## Equipment and character condition

The `m2-condition-v1` ruleset inherits Rapier, crowd movement, regrouping and formation orders. The `LivingEntity` contract adds optional `equipment` and `condition` fields for compatibility with prior rulesets. The new ruleset requires both fields and validates profile references against the immutable initial equipment catalogue, including unique wound identifiers per entity. Earlier rulesets reject these fields and retain their historical replay behavior. Catalogue records conform to the `EquipmentCatalog` schema and semantic physical dimension checks. See [initial equipment and condition design](../design/equipment-and-condition.md) for sources and provisional parameters.

The condition includes bounded normalized stamina and persistent wound records (identifier, body region, kind and severity). A tick executes commands, derives each movement allowance from the start-of-movement condition, then executes movement. Rigid translation and traffic staging use the minimum member allowance. Synchronized reformation uses common fractional progress based on each member's stage distance and current allowance; acceptance commits the entire step. Adaptive movement uses each member's limit for travel and recovery proposals. All existing collision checks continue to apply. Once movement resolves, each warrior's stamina changes exactly once using actual accepted distance or time spent stationary. Wounds persist across stationary ticks. The initial right-handed weapon and left-hand shield convention determines localized handling impairment. Rest changes stamina without healing wounds.

Regrouping changes group membership and installed movement, preserving the existing entity loadout and wound state. Friendly observations include exact condition and equipment. Visible enemy contacts include their observed equipment without the authoritative condition. Hidden contacts remain absent under the current hidden policy. The UI derives readiness from friendly data, with movement and handling effects determined by the same domain model used by the session. Condition progression follows battle ticks, independent of render and wall-clock rates.

## Melee combat

`m2-melee-v1` adds `engage` to group orders and allows an authored initial hold or engage order. Prior rulesets reject the new intent. The new ruleset requires `bloodLossFraction` and `incapacitated` with the initial condition, and derives `meleeState` at initialization. The runtime condition supports an expanded persistent wound list; authored conditions retain the 32-wound limit. Incapacitated warriors are ineligible for command groups.

Each advancing tick resolves accepted commands, movement and its stamina change, then combat. Combat evaluates existing bleeding and scheduled impacts, applies simultaneously resolved wounds and latches incapacity. Revisions of groups affected by incapacity advance, surviving members hold, and empty groups are removed from command ownership. Pending strikes belonging to survivors whose engagement was interrupted are cancelled, then eligible standing combatants can commit to their next attack. Entities remain in observations at their last position. Existing group authority, identity and replay requirements apply.

Own entities include exact condition and observed melee phase. Visible enemy contacts may carry the phase without the opposing condition. The all-visible sandbox exposes up to 64 recent melee events with tick, actors, outcome and optional contact region and position. The hidden policy exposes neither opponents nor combat events and acquires no opposing targets. The renderer drives combat animation and transient contact markers from the observation. See the [melee design](../design/melee.md) for the provisional contact and injury model.

## Shieldwall stance and withdrawal

`m2-shieldwall-v1` adds the optional `shieldwall` stance on `FormationSpec` and the optional `style: withdraw` on move orders. By default an authored `GroupDefinition.initialFormation` requires the assigned geometry and bearing to match the starting positions and facings. Legacy rulesets reject the new order fields and initial formation. `shieldBraced` is derived by the session and cannot appear in scenario input. It is included on friendly entities and visible opposing contacts in the new ruleset; older observations omit it.

A group with `initialFormation` can set `initialFormationSpacing` to `authored` to retain irregular starting positions, including a vacancy in a rank. The formation specifies the preferred width, stance and bearing. The engine initializes the actual offsets from member positions and still validates membership, facing, terrain, spacing and obstacle clearance. A subsequent form order uses checked movement to assign regular slots. Existing scenario files omit the field and use the exact slot-alignment check.

The shieldwall planner uses a 0.75 m lateral spacing with the existing 1 m rank pitch and checked slot assignment and reformation. Bracing depends on current guard intent, settled movement state, individual facing, condition and equipment. A braced warrior maintains their bearing during target acquisition. Shield discs are physical per-warrior geometry, and intersecting neighbouring shields can intercept attacks. Withdrawals use the normal destination command lifecycle, routing, collision, passage and traffic handling at half the individual condition-derived travel allowance while retaining the facing held at execution. Brace is suspended while travelling normally, reforming or compressed in passage, and restored when eligible. Interrupted attacks follow the existing cancellation and recovery lifecycle.

A casualty changes an affected group's revision and interrupts engagement. The shieldwall ruleset retains the surviving group's preferred formation and bearing, with offsets rebuilt from actual positions. Explicit form orders close gaps through checked movement. Split and merge still clear formation preference. See the [shieldwall design](../design/shieldwall.md) for the provisional parameters and behavior.

## Leadership and morale

`m2-leadership-morale-v1` requires each authored entity's `leadershipExpertise` and initial `condition.morale`. Optional `leadershipRoleId` supplies historical presentation terminology. The runtime derives `moraleState` with status, transition tick, local leadership influence and companion support. Initial scenarios cannot author runtime morale state. Earlier rulesets reject the new initial data and `rally` order. The new ruleset preserves the previous build identities and observations when historic traces replay.

A group retains `memberIds` as the command ownership roster. Its observed `movementMemberIds` lists the steady/shaken participants in ordered movement, and may be empty. Its `leaderEntityId` identifies the elected eligible leader and `cohesion` gives the derived coordination value. Routing and recovering characters retain ownership membership and exact identity. They are excluded from ordered movement, attack and bracing. Participation changes invalidate affected movement plans and traffic reservations, rebuild actual geometry, and replan the existing active intent without a structural revision change. A group with no movement participants reports `blocked / morale`. Actual casualties and split/merge commands retain their existing revision semantics.

Morale advances after simultaneous melee impacts and casualty reconciliation, before new attack acquisition. The session captures the pre-resolution membership and leaders so shocks are attributable once. Routing during the next movement tick uses singleton routes and shares the normal accepted-sweep, Rapier, speed and stamina checks. Threat inputs come from permitted opposing contacts. The hidden policy supplies none. Rally is a standing order that stops planned group movement and attack intent, improves safe recovery through nearby eligible leaders and leaves active flight to the character. It grants no immediate morale change or position reset.

Friendly observations carry exact morale values, leadership data and participation. Visible opposing contacts may show `moraleStatus` alone. Existing time, replay, group ownership and faction observation requirements apply. See [leadership and morale design](../design/leadership-morale.md) for the provisional coefficients and role evidence.

## Skirmish objectives and AI orders

The `m2-ai-skirmish-v1` ruleset inherits morale and leadership and requires a scenario `skirmish` specification. It lists the AI-controlled factions, the time limit in ticks and the number of consecutive broken ticks required for defeat and the maximum fraction of the starting conscious force that can remain steady while broken. Both factions must have authored group-movement combatants. The authority binds player and AI factions separately and rejects external orders to CPU-controlled factions. AI orders use the ordinary command schema, validation, execution, revision and sequence rules. The internal AI command ID namespace is distinct from external submission attempts, which prevents a rejected external ID from consuming an AI identifier.

On each tick the session applies due orders, advances movement, resolves melee and morale, then evaluates the battle objective. A force is broken when its conscious steady group-movement combatants fall to or below the authored fraction of its initial conscious combatants, rounded down to a whole warrior. Recovering above that threshold resets its accumulated break duration. Immediate incapacity takes priority over sustained break, then the time limit. Two fully incapacitated forces draw; one fully incapacitated force loses. A sustained broken force loses while its opponent remains above the break threshold. Both forces that remain broken for the grace interval draw. Other matches draw at the authored time limit. The resulting `battleOutcome` is exposed in both factions' observations and latched at the resolution tick.

If the battle remains active, CPU decisions run on ticks 1, 11, 21 and so on. They consume the CPU faction's detached observation and bounded previous state and command feedback. AI submissions receive that tick and execute on the next tick. The headless replay regenerates AI orders from the same observation history and compares the recorded command stream. Trace command records identify generated orders with `origin: "ai"`. The trace also includes a ring of the latest 128 utility decisions; neither the ring nor the opposing command stream is published in faction observations. S15 traces require this ring and older rulesets retain their original trace shape.

Once an outcome is latched, new player orders are rejected, cached submission retries retain their lifecycle outcomes, and gameplay remains frozen. Headless replay may advance the tick cursor into recorded post-resolution time. The Worker stops at the exact resolution tick, clears scheduler credit and sets the requested battle rate to zero. Restart creates a new session and reuses the authored scenario seed.

The skirmish ruleset preserves standing engage and rally orders when casualties revise a surviving group. This allows remaining warriors to honor the current combat or recovery intent, subject to individual condition and morale. Travel and formation plans still invalidate on casualty revisions and require a new order. Earlier rulesets retain their original casualty behavior.

## Ranged weapons and projectiles

`m3-ranged-v1` inherits S15's skirmish rules. The optional `EquipmentLoadout.ranged` holds stable bow, arrow and quiver profile references. Ranged-equipped authored characters require an `ammunition` count within the referenced quiver capacity. The runtime derives `weaponState` and `rangedState`; earlier rulesets reject the ranged authored fields, Shoot order and initial Shoot. A standing `{ kind: "shoot" }` order requests bow mode and acquires permitted visible targets. It uses the same command authority, tick scheduling, revision and idempotence as the other orders.

Weapon switching, drawing, aiming, releasing and recovering use fixed simulation ticks. The quiver decrements at release. A cancellation retains ammunition, expended exertion and the recovery deadline. Movement uses total carried mass, including remaining arrows. Melee and shieldwall orders return bow-equipped members to sidearm/shield mode through a timed equipment transition. Depleted quivers also trigger this transition once the final release's recovery finishes.

`ObservedProjectile` contains projectile identity, arrow profile, launch tick, position in metres and velocity in metres per second. It contains no hidden intended target or exact shooter condition. `RangedEvent` has distinct release and impact variants. The bounded observation ring describes first contact, including physical friendly interception and injury. Active projectiles are authoritative and are never dropped to satisfy the event ring or render budget. The current all-visible sandbox exposes them to both factions; the hidden policy suppresses projectile and ranged event arrays. Enemy contacts can include observed weapon/shot phases and public loadout references while exact `ammunition` stays in the owning faction's entities.

The new tick order coordinates one bleeding phase and one combined fresh damage commit for melee strikes and existing arrows. Releases are evaluated before fresh damage and create projectiles that first fly during the next tick. After the combined batch, the session revises each casualty-affected group once, advances morale once, then acquires new attacks. Source-identified damage proposals allocate deterministic wound IDs and cannot be committed twice. The original melee orchestration remains available for earlier behavior identities. See the [S16 ranged design](../design/ranged.md) for calibration, relative sweeps and observation semantics.

In S16, the privileged AI diagnostic candidates can include Shoot. S15 keeps its six historical candidate actions. Both skirmish rulesets regenerate AI commands on replay and retain their own behavior identity. Resolution freezes equipment, ammunition, condition, projectile positions and recent events at the result tick.

## Directional perception

`m3-perception-v1` inherits S16's combat and skirmish behavior and requires the `line-of-sight` contact policy. Earlier rulesets keep their own all-visible or hidden training policies. The new ruleset publishes its identifier with each faction observation.

The session evaluates an immutable individual sight frame after movement and scheduled bleeding for action eligibility and combat witnesses, then evaluates a publication frame after combat and morale. Sight uses character eye height, facing, range and three-dimensional static obstruction. A faction contact union feeds its player and CPU commander. Individual combat and local threat response use the character's own frame. Faction memory retains detached snapshots from actual sightings. `EnemyContact.observedTick` is the last observed simulation tick and `visibility` distinguishes current sight from last-seen intelligence. Hidden movement and camera activity cannot modify the stored contact.

Projectile observations may carry `observedTick` and `firstObservedTick` in place of a private release tick. Faction-local projectile and event identifiers preserve identity across observed flight without exposing unseen shot sequences. New combat event projection uses the action frame's witnesses and captures events before truncating per-faction history. Identifying fields require known actors, and impact coordinates require visible points. The existing public result remains available after completion; the sight and memory state is frozen with the rest of the world. The [perception design](../design/perception.md) defines calibration, memory, event visibility and the future acoustic boundary.

## Terrain and spatial traversal

`m3-terrain-v1` requires the known `terrain` map and `line-of-sight` policy. A terrain map contains a bounded row-major height lattice and equally ordered material cells for footing, water surface and vegetation. The scenario and faction observation share this geometry. The session validates lattice lengths, elevations, water boundaries, grounded obstacles and capability-compatible spawns. Earlier rulesets reject the new terrain fields and retain their prior flat arena execution.

Orders and tactical routes continue to use X/Z coordinates. The authoritative session lifts accepted poses and collision sweeps to the heightfield, using the same facets for sight, melee obstruction, arrow ground contact and rendered terrain. A destination that cannot hold the movement footprint reports `impassable-terrain`. Otherwise the terrain planner may detour through admissible space or report a blocked route. Navigation profiles supply eligibility and cost, with infantry wading defined by the bed-to-water depth. Movement, stamina and formation progress remain fixed-tick. See the [terrain design](../design/terrain.md) for the lattice, capability rules and rendering agreement.

## Coordinated terrain traffic

`m3-terrain-traffic-v1` inherits `m3-terrain-v1` and uses the same scenario, command and observation shapes. All reservations and temporary staging paths are internal. A group retains its submitted destination, command identity and preferred formation while making room. The group reports `blocked / occupied` when it is waiting or its space is unavailable. Faction observations continue to expose friendly movement lifecycle and permitted enemy contacts.

Static gate topology is derived from public obstacle geometry. Terrain route planning can connect through physical openings between lattice centers. Every edge still respects the swept footprint, slope, depth and terrain cost. Scheduling uses friendly positions, prioritizes occupied throats and considers gate entry order. The transaction claims the interacting openings together, including any additional opening used during staging. A vacancy or released reservation can trigger a new arbitration before waiting groups advance. Staging and reformation use the same physical movement checks as normal orders. Replacement orders, group revision changes and participants leaving the movement roster invalidate stale reservations.

## Ambient environment

`m3-weather-v1` inherits coordinated terrain traffic and requires `Scenario.environment`. Its keyframes define public illuminance, meteorological optical range, rainfall, relative humidity and horizontal wind. A timeline begins at tick zero and advances in strict tick order within the battle time limit. The current snapshot is emitted as `FactionObservation.environment`; it contains interpolated forcing, exposed-ground wetness and the upper bound on vision in the ambient conditions. Earlier rulesets reject the authored environment and omit the observed field.

The session advances weather once before due orders and keeps that snapshot for the rest of the tick. Both faction views, terrain movement, route planning, sight and arrow release use consistent conditions. The sight cache retains static ray results and evaluates the ambient range as a separate broad-phase condition. The footing cost cache refreshes at shared effective-wetness boundaries. Reading observations, pausing and camera movement do not advance weather. The environment remains at its last active tick after the battle resolves. See the [weather design](../design/weather.md) for formulas and bounds.

### Formation destination preflight

`m3-weather-v2` inherits `m3-weather-v1` and uses a distinct replay identity. The sandbox builder selects it for new Reedwater Ford battles. Its faction observation includes `moveDestinationOffsetsMeters` on each own group. Each detached X/Z pair gives a desired movement slot relative to the submitted destination. Groups without movement participants report an empty array. The observation schema permits this field for Weather V2 and the Cover Route Trial.

`m4-cover-routing-v1` inherits Weather V2's simulation and projection features. The Cover Route Trial selects it for CPU decisions that compare routes under observed archer threat. The commander submits ordinary move commands and advances its chosen path after each matching movement arrival. Replay regenerates those commands from the same observation history and ruleset identity.

Fresh CPU advances and reconnaissance candidates use the same arena-bound and stationary destination-footprint check as ordinary move ingress. Those checks use public terrain and the group's owned slots. Route search uses offsets derived from current movement members. Commands enter the existing lifecycle and execute on their scheduled tick. Earlier traces replay with the ruleset recorded in their initial scenario. [Ford qualification](../development/m4-sandbox-preview.md#ford-destination-preflight).

## Environmental fire

`m3-fire-v1` inherits ambient weather and requires `Scenario.fire`. Authored patches contain a stable ID, grounded map position, radius and material profile, initial fuel and moisture fractions, and an optional ignition tick. A scenario can contain up to 64 bounded patches. Earlier rulesets reject the new field and retain their original observation shapes.

Fire advances once per active battle tick after ambient weather. Propagation reads the previous patch snapshot and commits simultaneously. Private fuel and heat state drive movement exposure, burn injury, morale and smoke geometry. Environmental damage has no attacker identity. A warrior's fire injuries accumulate in one reserved persistent burn entry. The shared damage phase reconciles fire, melee and projectile injuries before movement participation and battle outcome advance.

`FactionObservation.fireEffects` contains perceived flame and smoke geometry, normalized strength, a faction-local effect identifier and first/current sighting ticks. Raw fire patch IDs, fuel, moisture and ignition schedules stay private. Effects disappear from the observation when sight is lost. An observable fragment of smoke can appear without revealing the location of its hidden emitter. Smoke and firelight enter the same personal sight checks used for enemies, effects, projectiles and targeting. The CPU reasons about fire only from its observation. See the [fire design](../design/fire.md).

## Worker protocol and observation

Each worker request carries schema version, request ID and discriminated payload. Initialize once with a scenario, battle ID, player faction and initial rate. Subsequent payloads submit commands, change rate, set suspension or request the current observation. Responses echo the request ID where available. Unsolicited frames and terminal command notifications have a null request ID. Invalid messages yield a typed error response. Scheduling controls apply immediately and are independent of gameplay ticks.

Observations are detached, faction-scoped snapshots containing friendly entities and group intents, plus permitted enemy contacts. Movement observations also provide static arena bounds and obstacles, friendly movement state, and facing for visible enemy contacts. Earlier training fixtures use `all-visible-sandbox` or `hidden`. S17 uses `line-of-sight` to publish visible and remembered contacts. Enemy command state is excluded from all faction observations. The renderer creates figures from these snapshots and respects contact removal.

`initialize-spectator` takes a scenario with every faction assigned to the CPU, a battle ID, an initial view faction and an initial rate. Spectator sessions reject `submit-command` with `read-only`. `set-view-faction` is available only in these sessions and publishes a frame for the requested faction at the current tick. Clock controls work in either mode.

If publishing ready fails, the Worker disposes the proposed battle and accepts a fresh initialization request.

## Scheduling and overload

The scheduler rounds absolute monotonic wall timestamps to integer microseconds and accumulates integer fractions of a fixed tick. At 1×, 2× and 4× it requests approximately 30, 60 and 120 ticks per wall-clock second when processing keeps up. At 0× no ticks advance. Changing rate or suspension state reanchors the wall clock and discards fractional credit. A long polling gap exceeding 250 milliseconds is treated as suspension, discarding the interval. These are provisional tuning constants.

Each scheduler pulse permits at most eight consecutive ticks. If more are due, whole-step wall-time debt is discarded and overload is reported. The fraction remaining can contribute toward the next tick. There are no skipped gameplay ticks or altered physics time steps. The worker reports requested rate, suspension, pulse step count, elapsed wall time, overload and discontinuity separately from gameplay observations. The eventual tactical UI can aggregate effective elapsed speed from these diagnostics.

## Replay and verification

The replay file includes scenario and ruleset identity, the initial scenario, the seed, simulation behavior revision, tick-stamped submission attempts and lifecycle outcomes, and the final tick. Movement traces include final observations for both factions. These are privileged headless diagnostics. The headless replay adapter validates the schema, verifies metadata and order/tick constraints, resubmits commands through normal session ingress at recorded tick boundaries and compares the resulting trace, including movement observations when present. Wall-clock rate, delays and hardware measurements are excluded. The legacy trace format remains supported.

Exact replay compares numeric fields directly. Preview 8 qualification observed matching commands, AI decisions and outcomes across Linux arm64 and emulated x86-64, with small final-observation differences in three fixtures. Those traces replay exactly on their respective runtimes. [Architecture qualification](../development/m4-sandbox-preview.md#preview-8-linux-architecture-comparison).

Equal-tick tests compare complete faction observations under headless and scheduled operation. Future locomotion, combat, AI and perception tests should use the same path and retain their random seeds and tick-stamped command stream.
## Destructible structures

`m3-structures-v1` extends `m3-fire-v1` with `Scenario.structures`. Each entry references an authored solid and a distinct neighboring timber fuel patch. Its integrity duration specifies how many game seconds of full flame it can withstand. Earlier rulesets reject the structure entries and retain their replay identities.

A faction observation includes remembered `structures` with the original obstacle geometry, visible condition and the tick of the last sighting. The existing `obstacles` field gives that faction's current route-planning solids. It removes a destroyed footprint once a conscious warrior can see the cleared ground. Faction observations carry neither the linked fuel identifier nor a global collapse timestamp. Navigation previews and the CPU use the faction's geometry, while accepted physical steps, projectiles, heat screening and sight use the actual geometry.

### Screened archery

New Timber Gate sandbox battles select `m3-structures-v3`. It adds individual firing lanes to the structures ruleset with the same command and observation shapes. The authored structures drills use `m3-structures-v1`. Replay validates the behavior identity recorded in the initial scenario.

A group Shoot order authorizes each archer to draw when their preferred personally visible target has a clear nominal lane. Target selection skips known static obstacles and public ground or water. An allied body or shield screening the preferred target delays the draw. Each draw or release phase uses one pre-turn allied pose snapshot, and a release projects the archer's aim after that archer turns. A shot cancelled at release preserves its ammunition and release stamina. The usual deterministic dispersion and physical flight resolve actual impacts.

The CPU estimates each archer's personal sight from its faction observation and may choose Shoot when one archer has a clear lane. The authoritative ranged system uses each archer's current personal sight for acquisition and release. A moving warrior or changing visibility can alter the target or lane between the order and the shot.

## Frankish Estate

`l04-frankish-v1` extends the weather and terrain infantry rules with `frankish-spear-v1`, `frankish-sword-v1`, `frankish-round-shield-v1` and the `frankish-retinue-leader` role. Both fictional sides use this kit. Scenario and faction observation validation tie the new fields to this ruleset. The Worker sends the existing observation and command kinds. The browser selects the Frankish figure bundle from the observed `rulesetId` and builds the estate exterior from the observed obstacle bounds.

## Heard footsteps

`l05-footsteps-v1` adds a faction-local `heardSounds` array. Every item names the footstep class, observed and expiry ticks, the listening own warrior and their frozen position, and an eight-sector world bearing starting at north. Sequence assignment, retention and expiry are deterministic. The report carries no source fields and creates no visual contact. An optional `Scenario.listeningPatrol` authors a group and destination in the same version. Its starting move uses the ordinary authoritative scheduler.

## Voice order delivery

`l06-voice-orders-v1` requires `Scenario.commanders`, with an owned singleton group and conscious human commander for each faction. The own `commander` and `orderDeliveries` fields are required for its faction observations. Delivery projections identify the owning commander, frozen receiver, command ID, recipient revision and lifecycle ticks. A projection includes one `speaking` attempt at most and a bounded recent history. Each faction receives projections for its own orders.

The existing accepted `executeTick` is the scheduled speech start for an order to another friendly group. The order remains accepted until the simulation resolves the utterance. A successful `executed` outcome names the installation tick, after casualties and revision checks for that tick. A failed or cancelled attempt leaves the previous recipient order installed. The command ID remains idempotent through its final outcome. The `cancel-delivery` control order addresses the commander's group and names the pending command ID. It uses the same ownership and revision checks as other local control orders.

## Courier order delivery

`l06-courier-orders-v1` adds `Scenario.couriers`, with one conscious owned human singleton per faction and a separate commander. The optional `Command.delivery: "courier"` marks remote tactical group orders in this ruleset. An ordinary remote order still uses voice. Each faction receives its own `courier` association and at most eight `courierDeliveries`, alongside its existing commander and voice records.

Accepted `executeTick` schedules physical handoff. From that tick, the runner uses the normal infantry movement order to a fixed rendezvous with the bound receiver. Voice and courier attempts share the faction's remote-command channel. On receipt the command becomes `executed` and its order installs after current tick movement, casualty and membership processing. Couriers and recipients retain their existing battle identities, and factions observe opposing runners through ordinary contacts.

In `l06-courier-orders-v2`, `rendezvousMeters` reports the latest pursuit destination. The receiving entity, recipient revision, order and deadline stay fixed from handoff. Pursuit periodically replans through the ordinary infantry movement planner using the position of that same friendly receiver. Receipt still requires eligible participants within 2 m and a clear path after the tick's movement and casualties. Older rulesets keep their fixed rendezvous and original replay identities.

`l06-courier-lifecycle-v1` adds a faction-local `courierReturn` for the latest return after a terminal packet. It carries the original command ID, runner and commander identities, current destination, target type, status and lifecycle ticks. A return has its own deadline and never changes the original command outcome. The commander can use `cancel-delivery` on an undelivered own courier packet. That scheduled recall can start a return without changing the commander's local movement. A returning runner remains reserved, and voice orders can start before the runner is available for another physical handoff.

`l06-courier-regroup-v1` accepts structural split and merge payloads through voice and courier delivery. A merge adds the optional `sourceReceiver` record with the second group's ID, revision and receiver entity ID. Courier merges record `targetAcknowledgedTick` at the first group's receipt and continue to the source under the same deadline. A voice merge needs a clear utterance to both receivers. The first receipt installs no order and changes no membership. Both groups and receivers are revalidated before the existing atomic structural operation executes. The commander and runner groups remain outside delayed regrouping.

## Free animals

`m5-free-animals-v1` extends `m3-fire-v1` with neutral, independent horse and dog profiles. It requires `Scenario.animals`, which may be empty, and line-of-sight contacts. Each `AnimalInitialization` has a profile, ID, ground-aligned pose and optional traversable waypoint locations and preferred gait. Human and animal IDs share one namespace. The 200-actor limit includes both collections. Animals are outside human group membership, skirmish objectives and combat targets.

All movement commits on simulation ticks. Infantry resolves first, with animal starting positions treated as occupied. Animals resolve in stable ID order against all tick-start footprints and accepted sweeps. Fire exposure follows each accepted animal path and can change subsequent actions. Each species' provisional profile owns dimensions, gait, terrain clearance, eyesight and condition tuning.

`FactionObservation.animalContacts` carries the observed profile, body, pose, activity, gait and speed. Human observers confer contact. Unhandled animal perception affects the animal's behaviour. When the faction loses sight, its contact retains the last observed data and tick. The diagnostic `ReplayTrace.finalAnimals` verifies private animal state, including condition and pending behaviour. Both fields are required for the free-animal ruleset and omitted on earlier rulesets. The existing Worker transmits the faction observation and uses the same fixed-tick clock.

`l03-dromedary-v1` extends the free-animal rules with the neutral `dromedary-v1` profile. A dromedary initializes with `walk` or `pace` as its preferred gait, and can report `stand`, `walk` or `pace`. Fear-driven flight uses `pace`. Earlier rulesets reject the new profile, and horse and dog retain their existing gait fields. Only the diagnostic trace carries a dromedary's exact stamina, fear and injury.

## Pack dromedary delivery

`l03-pack-delivery-v1` requires `Scenario.packDelivery` with one `dromedary-v1` animal ID, one on-foot handler ID and one world-unique cargo ID. The definition gives both side masses in kilograms and the source and destination bays. Each bay specifies ground points for the camel, handler and pack pair, plus the camel's facing. `routeMeters` lists the intermediate camel waypoints from source to destination. Each pack must weigh more than 0 kg and at most 45 kg. The session requires equal side masses within the 100 kg limit including 10 kg of tack. The pair starts at the source bay.

The scenario script supplies the approach and route intent for the reserved handler. The lead has one handler and one camel. The handler retains a physical on-foot footprint, and the animal retains its own pose and condition. Each accepted movement uses the animal's current load envelope. In the saddle, the two packs share one authoritative cargo location and retain that location if the lead breaks. The unpacked and packed envelopes apply to both planning and swept movement.

Loading and unloading each require 60 consecutive clear ticks at the corresponding bay, with the camel stationary and kneeling and the handler at its service point. A transfer reserves the consignment, the receiving space and the handler until it commits or cancels. An obstruction restarts the dwell after clearance. The session resolves the participants' condition before committing a transfer on the same tick. Exhaustion cancels the transfer while keeping the lead. Panic and loss of either participant cancel the transfer and break the lead. The unload commit ends delivery. [Load and handling design](../design/dromedary.md#nile-water-delivery)

Only this ruleset adds `packGear` to contacts for the working dromedary, carrying its visible `posture` and whether the packs are attached. Working gear follows the camel contact's last-seen rules. `FactionObservation.groundPackContacts` contains at most one independently sighted cargo pose with its observation tick and visibility. Ground memory can be superseded by newer sight, including sight of the empty position. Lead state, cargo mass and pending transfer details are diagnostic data. `ReplayTrace.finalPackDelivery` records the delivery phase, committed cargo location, lead, posture, clear ticks and route index alongside `finalAnimals` and the final faction observations. The new ruleset has its own build identity.

## Mounted combat

`m5-mounted-combat-v1` extends the animal rules with a `mount-horse` capability and two individual orders attached to the rider's group command envelope. `mount` names a rider and horse. `dismount` names the rider. The group must own that rider at submission and scheduled start. The simulation reserves each rider and horse exclusively at the scheduled tick, then completes the action after fixed battle ticks. Completion records `executed`. A lost claim, invalid transition or blocked voluntary landing cancels with `mount-unavailable`. Regrouping after a reservation starts preserves it by identity. The rider's current group supplies subsequent movement and engagement intent.

The animal owns the pair's physical movement. The rider supplies load and follows at seated elevation. The horse keeps its own body clearance, condition and weapon-contact geometry. A mounted rider takes no infantry movement slot. A `move` with `style: "charge"` requests a canter and mounted weapon engagement from an entirely mounted group. Ordinary moves and formations work with mixed groups. Shooting is a foot order for the S25 rider.

`FactionObservation.mounts` is required in S25. Owners receive current association and transition timing, and their horse contact includes stamina, fear and injury. An opponent receives the seated association while both horse and rider are currently seen. Condition and transition timing are private to the owner. Animals still acquire no faction sight. The diagnostic `ReplayTrace.finalMounts` records in-flight transitions as well as seated pairs alongside `finalAnimals`.

`l01-mounted-ford-v1` uses the same scenario, observation and replay fields. Mounted move validation checks each horse's destination slot with its current traversal profile. A move for a mixed infantry and mounted group can be scheduled, but execution blocks the whole group with movement reason `no-route`. Use a scheduled `split` to issue the two moves independently.

`l01-mounted-ford-v2` accepts optional `TerrainCell.waterCurrentMetersPerSecond` with finite `x` and `z` components in [−3, 3]. The cell must declare `waterSurfaceMeters`. Current is static known terrain, appears in faction terrain and in the replay's initial scenario, and has no separate event stream. Scenario validation reserves authored current for this ruleset. An omitted or zero vector yields the same wading eligibility and costs as still water. [Terrain and footing rules](../design/terrain.md#current-and-submerged-footing)

## Draft transport

`m5-draft-transport-v1` extends the mounted rules and requires `Scenario.vehicles`. Each vehicle has a world-unique ID, owning faction, profile, ground-aligned pose and initial cargo mass in kilograms. Vehicles share the 200-actor limit with warriors and animals. The profile supplies body dimensions, empty mass, maximum cargo and traversal limits.

`harness` names a driver, horse and vehicle. The driver's group submits the order, and the driver needs the `drive-vehicle` capability. A timed transition reserves the three participants and excludes concurrent mount or harness claims. `unharness` names the driver, requests a stop and completes at a clear landing. Invalid claims use `harness-unavailable`. The current group provides move and hold intent after attachment. The driver's pose follows the vehicle seat and the horse retains its independent condition. After a forced release with no clear footing, `awaiting-landing` reserves only the driver's place on the stationary vehicle. The horse can move independently, and the driver steps down once space opens.

`FactionObservation.vehicleContacts` carries a current or remembered pose and a visible intact or destroyed state. Vehicle integrity, cargo mass and cargo condition are available to the owning faction. `FactionObservation.harnesses` reports that faction's transitions and currently observed opposing teams. Other factions receive an active association only when all three participants are currently visible. `ReplayTrace.finalVehicles` and `ReplayTrace.finalHarnesses` retain the authoritative end state, including cargo after destruction and any in-flight transitions at the recorded tick. These four transport collections belong to the draft ruleset. [Draft transport design](../design/draft-transport.md).

## War dogs

`m5-war-dogs-v1` extends the free-animal rules. `Scenario.dogHandlers` authors exclusive pairs of a dog and a warrior with `handle-war-dog`. The warrior's faction supplies the dog's affiliation. A dog keeps its own entity, collision, pose and condition and occupies no slot in a group. Unpaired animals retain free-animal behavior.

A `war-dog` order addresses the handler's current group and names both members of the pair. Its action is `follow`, `hold`, `release` or `recall`. The session validates group membership, pair, condition and command distance at receipt and execution. An unavailable pair or command uses `war-dog-unavailable`. Pending orders for the same dog supersede one another. The handler's group order continues independently. Release lets the dog select a personally visible opponent. Recall cancels a committed strike and sends the dog back to follow the handler.

`FactionObservation.warDogs` reports the owning faction's pairs, mode, condition and order availability. Opponents receive ordinary current or last-seen animal contacts. Only human sight contributes enemy contacts to faction intelligence. A melee event obeys the observer's visibility rules for both participants and the contact. `ReplayTrace.finalWarDogs` records handler associations and private pending combat state alongside `finalAnimals`. The scenario, observation and replay collections belong to the war dog ruleset. [War dog design](../design/animals.md#s27-war-dog-drill).

## Combined skirmishes

`m5-combined-skirmish-v1` enables mounted combat, draft transport and war dogs in one battle. The scenario requires the animals, vehicles and dog handler collections. Each collection can be empty. Warriors, animals and vehicles have globally unique IDs and share the 200-actor limit.

The combined observation requires animal contacts, mounts, vehicle contacts, harnesses and war dogs. Initial line of sight includes parked vehicles before the session records contacts or memory. Mount and harness orders compete for the same horse and person reservations at their scheduled tick. Dog orders remain attached to the handler's current group and operate alongside its movement orders. The existing per-faction visibility and condition rules govern all three associations.

The replay requires the final animal, mount, vehicle, harness and war dog collections. Player and CPU orders use the same command envelope and fixed-tick sequencing. The combined ruleset has its own replay build identity.

## Ferry shuttle

`l02-ferry-v1` extends the terrain rules with `Scenario.waterTransport`. The first profile uses one faction-owned vessel and two landings joined by a straight corridor. Each landing specifies a water-surface berth pose and numbered receiving slots on traversable shore. The vessel references a profile, corridor and initial landing. The ruleset uses the existing skirmish, line-of-sight and fixed-tick Worker contracts.

`board-ferry`, `cross-ferry`, `disembark-ferry` and `cancel-ferry` name the vessel in the standard group command envelope. Crossing also names the destination landing. The group supplies the entire boarding party and retains its member IDs. A reserved group holds on the shore while boarding. On completion the manifest attaches the whole group to fixed deck slots. Disembarking remains pending while the path or shore slots are occupied. Cancellation releases a boarding reservation or keeps every disembarking passenger aboard. An invalid or lost claim reports `ferry-unavailable`.

`FactionObservation.ferryLandings` and `ferryCorridors` expose the authored map. `ferryContacts` carries the hull pose and observation tick. Only the owner receives the current manifest, landing, destination and transfer status. `ReplayTrace.finalFerries` retains the full authoritative vessel and manifest, including pending transfer timing. These fields are required by the ferry rulesets. [Water transport design](../design/water-transport.md).

`l02-ferry-cargo-v1` extends the ferry boundary with a single `Scenario.ferryCargo` definition. It gives the crate a world-unique ID, faction and weight, and specifies one cargo slot at each landing. `load-ferry-cargo` and `unload-ferry-cargo` name the vessel and crate. The existing command envelope supplies the controlling passenger group and revision. `cancel-ferry` releases an active cargo transfer. A cargo transfer occupies the ferry's order slot until the crate moves atomically, cancellation supersedes it, or the battle ends.

`FactionObservation.ferryCargoContacts` gives the owner the crate's location and current transfer. Other factions receive its observed pose and tick. `ReplayTrace.finalFerryCargo` records the crate in exactly one location with any pending transfer. Cargo fields appear in rulesets that support cargo.

`l02-ferry-route-v1` extends the cargo boundary with `FerryCorridor.waypointsMeters`. The authored interior points are ordered from the first landing toward the second. `cross-ferry` still names the destination landing. The ferry reverses the order on a return trip. Its one-based `routeLegIndex` identifies the next target in the directed route and appears in current owned state and replay diagnostics while crossing or blocked. Turning has zero translational speed. Docking and the terminal crossing outcome follow alignment to the destination berth. [Reed Shoal channel](../design/water-transport.md#reed-shoal-channel).

`l02-ferry-fire-v1` combines the straight-corridor cargo rules with the shared environment and fire. The scenario requires a moored vessel and its starting integrity. The owner and replay receive the mooring flag, hull integrity and intact or destroyed status. A visible or remembered hull contact exposes the coarse status at its observation tick. The wreck remains docked at zero integrity and zero speed. A fire-caused loss cancels reservations before due commands and keeps attached passengers in `awaiting-landing` until automatic evacuation can commit. [Dockside damage and evacuation](../design/water-transport.md#dockside-damage-and-evacuation).

`l02-ferry-rescue-v1` adds two vessels, separate shore berths, and `Scenario.waterTransport.rescue`. The rescue definition names both vessels and specifies the wreck station, the alongside pose, optional approach waypoints, and the optional tick that arms loss at the station. Loss resolves before due commands and preserves the last legal pose and attached crew. The crossing receives one `ferry-unavailable` cancellation. The disabled hull has zero speed and no destination. Cargo remains attached to it.

The operator orders `approach-ferry-rescue` and `return-ferry-rescue`. The stranded group orders `transfer-ferry-rescue`, which names the source and relief vessels. A pending transfer reserves both hulls, holds the stranded group under its source manifest, and advances only on clear ticks. After 30 clear ticks, the entire group changes vessels and receives disjoint deck slots under `rescuedManifest`. The operator keeps its own manifest. The rescued group issues its own disembark order, which waits for all receiving slots to clear. `cancel-ferry` at the source releases a pending rescue. [Underway rescue design](../design/ferry-underway-loss.md).

The owning faction receives the authored rescue route without the loss trigger and can inspect the reservation and both manifests. Other factions receive coarse hull status at its observation tick without manifest or reservation data. Replay retains the full authored trigger, attached groups, deck slots and pending clear-tick progress. The earlier ferry rulesets keep their existing vessel bounds and serialization.

`l02-ferry-contested-v1` uses the same ferry commands, rescue geometry, manifest observations and replay fields. It requires `Scenario.ferryContested` to name distinct shuttle and relief groups belonging to the owner of the authored rescue hulls. The relief group has one assigned operator. Only the owner receives `FactionObservation.ferryContested`. The CPU uses that assignment, ordinary observations and command feedback to stage the two groups and order rescue through the normal command envelope.

The contested ruleset enables shore melee, condition and morale. Embarked warriors retain condition and count for incapacity. Only steady combatants ashore count toward resisting sustained break. The session evaluates the outcome after transfers, combat and morale. Loss of relief authority cancels pending rescue work under the existing `ferry-unavailable` reason, keeping the last committed hull poses and manifests. The battle deadline applies to both ferry and shore orders. [Contested crossing](../design/ferry-contested-crossing.md).

## Custom skirmish setup

The [sandbox setup schema](../../packages/contracts/schema/sandbox-v1.schema.json) defines portable version 1 setup files. Each file names an arena, environment, seed, duration and two rosters. Both rosters must contain between one and 100 warriors. The setup parser validates JSON types and totals, then the scenario factory derives complete terrain, groups, grounded positions, equipment and CPU control. A browser match sends the resulting `Scenario` through the usual Worker initialization contract. Headless `--sandbox-settings` accepts the same setup document.
